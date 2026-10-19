import type { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { isDeepStrictEqual } from "node:util";
import type { Database } from "../../src/lib/db";
import * as t from "../../src/lib/db/schema";
import {
  factRecord,
  propertyRecord,
  readCase,
  readReport,
} from "../../src/lib/db/records";

type Row = Record<string, unknown>;
export type LegacySnapshot = Record<string, Row[]>;
const quoted = (identifier: string) =>
  '"' + identifier.replaceAll('"', '""') + '"';
async function rows(client: PGlite, table: string) {
  return (
    await client.query<{ row: Row }>(
      `select to_jsonb(r) as row from public.${quoted(table)} r`,
    )
  ).rows.map((r) => r.row);
}
export async function captureLegacyData(
  client: PGlite,
): Promise<LegacySnapshot> {
  const tables = await client.query<{ tablename: string }>(
    "select tablename from pg_tables where schemaname='public' order by tablename",
  );
  const result: LegacySnapshot = {};
  for (const { tablename } of tables.rows)
    result[tablename] = await rows(client, tablename);
  if (
    !result.properties?.every((r) => r.details) ||
    !result.cases?.every((r) => r.details)
  )
    throw new Error(
      "This verification requires the populated schema before migration 0004.",
    );
  return result;
}
function canonical(value: unknown, key = ""): unknown {
  if (Array.isArray(value)) {
    const items = value.map((v) => canonical(v));
    return key === "owners" ? items.sort() : items;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k, v]) => !(k === "originalPdf" && v === false))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v, k)]),
    );
  }
  if (
    typeof value === "string" &&
    ["at", "approvedAt", "expiresAt"].includes(key)
  )
    return new Date(value).toISOString();
  return value;
}
const sorted = (values: unknown[]) =>
  values.map((v) => JSON.stringify(canonical(v))).sort();

// Reconstruct the legacy shape from relational records and compare every original
// value, including untouched JSON snapshots. Do not log document text or identities.
export async function verifyRelationalData(
  client: PGlite,
  db: Database,
  before: LegacySnapshot,
) {
  const counts: Record<string, number> = {};
  for (const [table, original] of Object.entries(before)) {
    const current = await rows(client, table);
    if (current.length !== original.length)
      throw new Error(`Row count changed in ${table}.`);
    counts[table] = current.length;
    if (!original.length) continue;
    const columns = Object.keys(original[0]);
    const projected: Row[] = [];
    for (const row of current) {
      const legacy = Object.fromEntries(columns.map((c) => [c, row[c]]));
      if (table === "properties") {
        const [p] = await db
          .select()
          .from(t.properties)
          .where(eq(t.properties.id, String(row.id)));
        const old = original.find((r) => r.id === row.id)?.details as Row;
        legacy.details = {
          ...(Object.hasOwn(old, "id") ? { id: row.id } : {}),
          ...propertyRecord(p).details,
        };
      } else if (table === "cases") {
        legacy.details = (await readCase(db, String(row.id))).details;
      } else if (table === "facts") {
        const [f] = await db
          .select()
          .from(t.facts)
          .where(eq(t.facts.id, String(row.id)));
        legacy.source = factRecord(f).source;
      } else if (table === "reports") {
        legacy.pages = (
          await readReport(db, String(row.case_id), String(row.id))
        ).pages;
      } else if (table === "buyer_profiles") {
        legacy.saved =
          (
            await db
              .select()
              .from(t.savedHomes)
              .where(eq(t.savedHomes.buyerId, String(row.user_id)))
          ).length > 0;
      }
      projected.push(legacy);
    }
    if (!isDeepStrictEqual(sorted(original), sorted(projected)))
      throw new Error(
        `Record values changed in ${table}. Original data remains available in the backup.`,
      );
  }
  // Verify the additional references carry the meaning previously held in JSON.
  const saved = await db.select().from(t.savedHomes);
  if (saved.length !== before.buyer_profiles.filter((r) => r.saved).length)
    throw new Error("Saved-home backfill count differs.");
  const pages = await db.select().from(t.reportPages);
  if (
    pages.length !==
    before.reports.reduce((sum, r) => sum + (r.pages as unknown[]).length, 0)
  )
    throw new Error("Report-page backfill count differs.");
  const receipts = await db.select().from(t.commandReceipts);
  for (const r of receipts) {
    const candidates = before.audit_events.filter(
      (e) => e.actor_id === r.actorId && e.correlation_id === r.key,
    );
    const caseIds = new Set(candidates.map((e) => e.case_id));
    if (caseIds.size === 1 && !caseIds.has(r.caseId))
      throw new Error("Receipt scope differs from its event.");
  }
  return {
    originalTables: Object.keys(counts).length,
    originalRows: Object.values(counts).reduce((a, b) => a + b, 0),
    reportPages: pages.length,
    savedHomes: saved.length,
    counts,
  };
}
