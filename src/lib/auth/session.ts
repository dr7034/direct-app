import { cookies, headers } from "next/headers";
import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import { demoMode, getDb } from "../db";
import { accounts } from "../db/schema";
import { DEMO_ACTORS, type Actor } from "../domain/types";
import { DomainError } from "../domain/service";
import { getNeonAuth } from "./neon";
import { accountActor, type Identity } from "../domain/accounts";
const cookieName = "direct-demo-session";
async function secret() {
  await mkdir(".data", { recursive: true });
  try {
    return await readFile(".data/session-secret", "utf8");
  } catch {
    const value = randomBytes(32).toString("hex");
    try {
      await writeFile(".data/session-secret", value, {
        flag: "wx",
        mode: 0o600,
      });
      return value;
    } catch {
      return readFile(".data/session-secret", "utf8");
    }
  }
}
const sign = async (value: string) =>
  createHmac("sha256", await secret())
    .update(value)
    .digest("hex");
export async function isLocalDemo() {
  if (!demoMode()) return false;
  const h = await headers();
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(h.get("host") ?? "");
}
export async function getIdentity(): Promise<Identity | null> {
  if (await isLocalDemo()) {
    const value = (await cookies()).get(cookieName)?.value;
    if (!value) return null;
    const [id, expiry, signature] = value.split(".");
    if (!id || !expiry || !signature || Number(expiry) < Date.now())
      return null;
    const expected = await sign(`${id}.${expiry}`);
    if (
      signature.length !== expected.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
    )
      return null;
    const sample = DEMO_ACTORS.find((a) => a.id === id);
    if (sample)
      return {
        id: sample.id,
        name: sample.name,
        email: `${sample.id}@sample.direct.invalid`,
        kind: "sample",
      };
    const [account] = await (
      await getDb()
    )
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, id), eq(accounts.authKind, "local")));
    return account
      ? {
          id: account.id,
          name: account.name,
          email: account.email,
          kind: "local",
        }
      : null;
  }
  if (!process.env.NEON_AUTH_BASE_URL) return null;
  const { data: session } = await getNeonAuth().getSession();
  if (!session?.user) return null;
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    kind: "neon",
  };
}
export async function getActor(): Promise<Actor | null> {
  const identity = await getIdentity();
  return identity ? accountActor(await getDb(), identity) : null;
}
export async function requireIdentity() {
  const identity = await getIdentity();
  if (!identity)
    throw new DomainError(
      "Sign in or create a local profile to continue.",
      401,
    );
  return identity;
}
export async function requireActor() {
  const actor = await getActor();
  if (!actor) throw new DomainError("Sign in to continue.", 401);
  return actor;
}
export async function switchDemoActor(id: string) {
  if (!(await isLocalDemo()))
    throw new DomainError(
      "Sample personas are available only on localhost.",
      403,
    );
  const actor = DEMO_ACTORS.find((a) => a.id === id);
  if (!actor) throw new DomainError("Unknown sample persona.");
  await (
    await getDb()
  )
    .update(accounts)
    .set({
      activeRole: ["seller", "buyer", "provider"].includes(actor.role)
        ? (actor.role as "seller" | "buyer" | "provider")
        : null,
    })
    .where(eq(accounts.id, id));
  await startLocalSession(actor.id);
  return actor;
}
export async function startLocalSession(id: string) {
  if (!(await isLocalDemo()))
    throw new DomainError(
      "Local profiles are available only on localhost.",
      403,
    );
  const [account] = await (
    await getDb()
  )
    .select()
    .from(accounts)
    .where(eq(accounts.id, id));
  if (!account || account.authKind === "neon")
    throw new DomainError("Local profile not found.", 404);
  const value = `${id}.${Date.now() + 8 * 3600000}`;
  (await cookies()).set(cookieName, `${value}.${await sign(value)}`, {
    httpOnly: true,
    sameSite: "strict",
    path: "/",
    maxAge: 8 * 3600,
  });
}
export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  // Next may normalise request.url to localhost; the incoming Host retains the browser origin.
  const expected =
    process.env.APP_ORIGIN ??
    `${new URL(request.url).protocol}//${request.headers.get("host") ?? new URL(request.url).host}`;
  if (!origin || origin !== expected)
    throw new DomainError("This action must come from the Direct app.", 403);
}
