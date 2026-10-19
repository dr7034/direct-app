import { and, eq } from "drizzle-orm";
import type { QueryDb } from "../db";
import { memberships } from "../db/schema";
import { CASE_ID, type Actor } from "./types";
import { demand } from "./errors";
export async function member(db: QueryDb, actor: Actor, caseId = CASE_ID) {
  const [m] = await db
    .select()
    .from(memberships)
    .where(
      and(eq(memberships.caseId, caseId), eq(memberships.userId, actor.id)),
    );
  demand(m, "You do not have access to this case.", 403);
  return { ...actor, role: m.role, name: m.name };
}
