import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { QueryDb } from "../db";
import { memberships, notifications } from "../db/schema";
import { CASE_ID } from "./types";
export async function deliverInApp(
  db: QueryDb,
  audience: string,
  dedupeKey: string,
  title: string,
  body: string,
  href: string,
  caseId = CASE_ID,
) {
  const recipients = await db
    .select()
    .from(memberships)
    .where(
      and(
        eq(memberships.caseId, caseId),
        audience === "seller"
          ? eq(memberships.role, "seller")
          : eq(memberships.userId, audience),
      ),
    );
  for (const recipient of recipients)
    await db
      .insert(notifications)
      .values({
        id: randomUUID(),
        caseId: caseId,
        recipientId: recipient.userId,
        dedupeKey,
        title,
        body,
        href,
      })
      .onConflictDoNothing();
  return recipients.length;
}
export function eventDestination(type: string) {
  if (type.startsWith("supplier")) return "/workspace/suppliers";
  if (type.startsWith("viewing")) return "/workspace/viewings";
  if (type.startsWith("offer") || type.startsWith("counter"))
    return "/workspace/offers";
  if (type.startsWith("transaction")) return "/workspace/sale";
  return "/workspace/work";
}

export function deliveryForCase(caseId: string) {
  return (
    db: QueryDb,
    audience: string,
    dedupeKey: string,
    title: string,
    body: string,
    href: string,
  ) => deliverInApp(db, audience, dedupeKey, title, body, href, caseId);
}
