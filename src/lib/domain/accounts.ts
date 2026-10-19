import { and, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Database, QueryDb } from "../db";
import * as t from "../db/schema";
import { demand } from "./errors";
import {
  CASE_ID,
  type Actor,
  type AccountRole,
  type RegistrationDetails,
} from "./types";
export type Identity = {
  id: string;
  name: string;
  email: string;
  kind: "sample" | "local" | "neon";
};
const roleSchema = z.enum(["seller", "buyer", "provider"]);
const nameSchema = z.string().trim().min(2).max(120);
const phoneSchema = z
  .string()
  .trim()
  .max(35)
  .refine(
    (v) => !v || /^[+\d\s().-]{6,35}$/.test(v),
    "Enter a valid phone number or leave it blank.",
  );
const shortText = z.string().trim().min(2).max(200);
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
export async function seedAccount(
  tx: QueryDb,
  actor: Actor,
  details: RegistrationDetails = {},
) {
  await tx
    .insert(t.accounts)
    .values({
      id: actor.id,
      name: actor.name,
      email: `${actor.id}@sample.direct.invalid`,
      authKind: "sample",
      activeRole: ["seller", "buyer", "provider"].includes(actor.role)
        ? (actor.role as AccountRole)
        : null,
    })
    .onConflictDoNothing();
  await tx
    .insert(t.actors)
    .values({ id: actor.id, accountId: actor.id, role: actor.role })
    .onConflictDoNothing();
  if (["seller", "buyer", "provider"].includes(actor.role))
    await tx
      .insert(t.registrations)
      .values({
        accountId: actor.id,
        role: actor.role as AccountRole,
        actorId: actor.id,
        status: "active",
        details,
      })
      .onConflictDoNothing();
}
export async function createLocalAccount(db: Database, input: unknown) {
  const p = z
    .object({
      name: nameSchema,
      email: z.email().max(254),
      phone: phoneSchema.default(""),
    })
    .parse(input);
  const email = p.email.trim().toLowerCase();
  const inserted = await db
    .insert(t.accounts)
    .values({
      id: `local-${randomUUID()}`,
      name: p.name,
      email,
      phone: p.phone,
      authKind: "local",
    })
    .onConflictDoNothing()
    .returning();
  demand(
    inserted[0],
    "A local profile already uses that email. Choose it from Saved local profiles to continue.",
    409,
  );
  return inserted[0];
}
export async function ensureAccount(db: Database, identity: Identity) {
  return db.transaction(async (tx) => {
    if (identity.kind === "neon")
      await tx
        .insert(t.accounts)
        .values({
          id: identity.id,
          name: identity.name,
          email: identity.email.trim().toLowerCase(),
          authKind: "neon",
        })
        .onConflictDoNothing();
    const [account] = await tx
      .select()
      .from(t.accounts)
      .where(eq(t.accounts.id, identity.id))
      .for("update");
    demand(
      account,
      identity.kind === "neon"
        ? "This email is already linked to another account. Contact the case team."
        : "Local profile not found. Register a new local profile.",
      409,
    );
    demand(
      account.authKind === identity.kind,
      "This identity is not linked to the account.",
      403,
    );
    if (account.activeRole || identity.kind !== "neon") return account;
    // Only an independently provisioned, account-owned actor can activate a role.
    const [assigned] = await tx
      .select({ id: t.actors.id, role: t.actors.role })
      .from(t.actors)
      .innerJoin(
        t.memberships,
        and(
          eq(t.memberships.userId, t.actors.id),
          eq(t.memberships.caseId, CASE_ID),
        ),
      )
      .where(eq(t.actors.accountId, account.id))
      .orderBy(t.actors.createdAt, t.actors.id);
    if (!assigned || !["seller", "buyer", "provider"].includes(assigned.role))
      return account;
    const role = assigned.role as AccountRole;
    await tx
      .insert(t.registrations)
      .values({
        accountId: account.id,
        role,
        actorId: assigned.id,
        status: "active",
        details: {},
      })
      .onConflictDoNothing();
    const [updated] = await tx
      .update(t.accounts)
      .set({
        activeRole: role,
        version: account.version + 1,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(t.accounts.id, account.id))
      .returning();
    return updated;
  });
}
export async function accountActor(
  db: QueryDb,
  identity: Identity,
  caseId = CASE_ID,
): Promise<Actor | null> {
  const [account] = await db
    .select()
    .from(t.accounts)
    .where(eq(t.accounts.id, identity.id));
  let actorId = identity.id;
  if (account?.activeRole) {
    const [registration] = await db
      .select()
      .from(t.registrations)
      .where(
        and(
          eq(t.registrations.accountId, identity.id),
          eq(t.registrations.role, account.activeRole),
        ),
      );
    if (!registration?.actorId) return null;
    actorId = registration.actorId;
  } else if (identity.kind === "local") return null;
  const [m] = await db
    .select()
    .from(t.memberships)
    .where(
      and(eq(t.memberships.caseId, caseId), eq(t.memberships.userId, actorId)),
    );
  if (!m) return null;
  // A selected profile never turns a different membership into the requested role.
  if (account?.activeRole && m.role !== account.activeRole) return null;
  return {
    id: m.userId,
    name: m.name,
    role: m.role,
    initials: initials(m.name),
  };
}
export async function accountSnapshot(db: Database, identity: Identity) {
  const account = await ensureAccount(db, identity);
  const roles = await db
    .select()
    .from(t.registrations)
    .where(eq(t.registrations.accountId, identity.id));
  const buyer = roles.find((r) => r.role === "buyer"),
    provider = roles.find((r) => r.role === "provider");
  const [buyerProfile] = buyer?.actorId
    ? await db
        .select()
        .from(t.profiles)
        .where(eq(t.profiles.userId, buyer.actorId))
    : [];
  const [providerProfile] = provider?.actorId
    ? await db
        .select()
        .from(t.providers)
        .where(eq(t.providers.userId, provider.actorId))
    : [];
  return {
    account,
    roles,
    buyer: buyerProfile ?? null,
    provider: providerProfile ?? null,
    actor: await accountActor(db, identity),
  };
}
export type AccountSnapshot = Awaited<ReturnType<typeof accountSnapshot>>;
export async function saveAccount(
  db: Database,
  identity: Identity,
  input: unknown,
) {
  const p = z
    .object({ version: z.number().int(), name: nameSchema, phone: phoneSchema })
    .parse(input);
  await db.transaction(async (tx) => {
    const [account] = await tx
      .select()
      .from(t.accounts)
      .where(eq(t.accounts.id, identity.id))
      .for("update");
    demand(account, "Profile not found.", 404);
    demand(
      account.version === p.version,
      "Your profile changed. Refresh before saving.",
      409,
    );
    await tx
      .update(t.accounts)
      .set({
        name: p.name,
        phone: p.phone,
        version: account.version + 1,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(t.accounts.id, identity.id));
    const roles = await tx
      .select()
      .from(t.actors)
      .where(eq(t.actors.accountId, identity.id));
    const ids = roles.map((r) => r.id);
    if (ids.length)
      await tx
        .update(t.memberships)
        .set({ name: p.name })
        .where(inArray(t.memberships.userId, ids));
  });
}
export async function selectAccountRole(
  db: Database,
  identity: Identity,
  role: unknown,
) {
  const selected = roleSchema.parse(role);
  await db.transaction(async (tx) => {
    const [a] = await tx
      .select()
      .from(t.accounts)
      .where(eq(t.accounts.id, identity.id))
      .for("update");
    demand(a, "Account not found.", 404);
    const [r] = await tx
      .select()
      .from(t.registrations)
      .where(
        and(
          eq(t.registrations.accountId, identity.id),
          eq(t.registrations.role, selected),
        ),
      );
    demand(r, "Complete this profile before opening its workspace.", 403);
    await tx
      .update(t.accounts)
      .set({ activeRole: selected, version: a.version + 1 })
      .where(eq(t.accounts.id, a.id));
  });
  const actor = await accountActor(db, identity);
  return {
    href: actor
      ? actor.role === "provider"
        ? "/provider"
        : "/workspace/overview"
      : "/profile",
  };
}
export async function registerRole(
  db: Database,
  identity: Identity,
  input: unknown,
  local: boolean,
) {
  const p = z
    .object({
      role: roleSchema,
      version: z.number().int(),
      details: z.record(z.string(), z.unknown()),
      confirmed: z.literal(true),
    })
    .parse(input);
  await db.transaction(async (tx) => {
    if (local)
      await tx
        .select()
        .from(t.cases)
        .where(eq(t.cases.id, CASE_ID))
        .for("update");
    const [a] = await tx
      .select()
      .from(t.accounts)
      .where(eq(t.accounts.id, identity.id))
      .for("update");
    demand(a, "Create your account first.", 404);
    demand(
      a.version === p.version,
      "Your profile changed. Refresh before registering.",
      409,
    );
    const [existing] = await tx
      .select()
      .from(t.registrations)
      .where(
        and(
          eq(t.registrations.accountId, a.id),
          eq(t.registrations.role, p.role),
        ),
      );
    demand(
      !existing,
      "This profile already exists. Open it to update your details.",
      409,
    );
    const actorId = `member-${randomUUID()}`;
    await tx
      .insert(t.actors)
      .values({ id: actorId, accountId: a.id, role: p.role });
    let details: RegistrationDetails = {};
    if (p.role === "seller") {
      details = z
        .object({
          address: shortText,
          postcode: z.string().trim().min(5).max(12),
          propertyType: z.enum([
            "Flat",
            "Terraced house",
            "Semi-detached house",
            "Detached house",
            "Other",
          ]),
          relationship: z.enum([
            "Sole owner",
            "Joint owner",
            "Authorised representative",
          ]),
          sellingWhen: z.enum([
            "As soon as possible",
            "Within 3 months",
            "Within 6 months",
            "Just exploring",
          ]),
          notes: z.string().trim().max(2000).default(""),
        })
        .parse(p.details);
      details.postcode = details.postcode!.toUpperCase();
    } else if (p.role === "buyer") {
      const b = z
        .object({
          locations: shortText,
          bedrooms: z.number().int().min(0).max(10),
          movingWhen: z.enum([
            "As soon as possible",
            "Within 3 months",
            "Within 6 months",
            "Just exploring",
          ]),
          maxBudget: z.number().int().positive().max(10000000000),
          chain: z.enum([
            "No chain",
            "Property to sell",
            "Property under offer",
          ]),
          funding: z.enum(["Mortgage", "Cash", "Cash and mortgage"]),
        })
        .parse(p.details);
      details = {
        locations: b.locations,
        bedrooms: b.bedrooms,
        movingWhen: b.movingWhen,
      };
      await tx.insert(t.profiles).values({
        userId: actorId!,
        maxBudget: b.maxBudget,
        privateNotes: "",
        chain: b.chain,
        funding: b.funding,
        readiness: "Not yet verified",
        readinessDate: new Date().toISOString().slice(0, 10),
        shared: false,
      });
    } else {
      const b = z
        .object({
          name: nameSchema,
          description: z.string().trim().min(8).max(3000),
          coverage: shortText,
          contactEmail: z.email().max(254),
        })
        .parse(p.details);
      await tx.insert(t.providers).values({
        id: randomUUID(),
        userId: actorId!,
        name: b.name,
        status: "draft",
        details: {
          description: b.description,
          coverage: b.coverage,
          contactEmail: b.contactEmail,
          credentialReference: "",
          insuranceExpiry: "",
        },
      });
    }
    // Choosing seller never grants access to an existing owner's case. Live case membership is provisioned separately.
    if (local && p.role !== "seller")
      await tx.insert(t.memberships).values({
        caseId: CASE_ID,
        userId: actorId,
        role: p.role,
        name: a.name,
      });
    await tx.insert(t.registrations).values({
      accountId: a.id,
      role: p.role,
      actorId,
      status:
        p.role === "seller"
          ? "ownership_review"
          : local
            ? "active"
            : "awaiting_case",
      details,
    });
    await tx
      .update(t.accounts)
      .set({ activeRole: p.role, version: a.version + 1 })
      .where(eq(t.accounts.id, a.id));
  });
}
export async function saveRegistration(
  db: Database,
  identity: Identity,
  input: unknown,
) {
  const p = z
    .object({
      role: z.enum(["seller", "buyer"]),
      version: z.number().int(),
      details: z.record(z.string(), z.unknown()),
    })
    .parse(input);
  const schema =
    p.role === "seller"
      ? z.object({
          address: shortText,
          postcode: z.string().trim().min(5).max(12),
          propertyType: z.enum([
            "Flat",
            "Terraced house",
            "Semi-detached house",
            "Detached house",
            "Other",
          ]),
          relationship: z.enum([
            "Sole owner",
            "Joint owner",
            "Authorised representative",
          ]),
          sellingWhen: z.enum([
            "As soon as possible",
            "Within 3 months",
            "Within 6 months",
            "Just exploring",
          ]),
          notes: z.string().trim().max(2000),
        })
      : z.object({
          locations: shortText,
          bedrooms: z.number().int().min(0).max(10),
          movingWhen: z.enum([
            "As soon as possible",
            "Within 3 months",
            "Within 6 months",
            "Just exploring",
          ]),
        });
  const details = schema.parse(p.details);
  if ("postcode" in details) details.postcode = details.postcode.toUpperCase();
  const saved = await db
    .update(t.registrations)
    .set({ details, version: p.version + 1 })
    .where(
      and(
        eq(t.registrations.accountId, identity.id),
        eq(t.registrations.role, p.role),
        eq(t.registrations.version, p.version),
      ),
    )
    .returning();
  demand(saved.length, "Your profile changed. Refresh before saving.", 409);
}
export async function localProfiles(db: QueryDb) {
  return db
    .select({ id: t.accounts.id, name: t.accounts.name })
    .from(t.accounts)
    .where(eq(t.accounts.authKind, "local"))
    .orderBy(t.accounts.createdAt);
}
