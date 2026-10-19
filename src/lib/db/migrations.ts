import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import type { QueryDb } from "./index";

// Drizzle applies pending migrations by timestamp. Check the entire applied
// prefix first so an edited, missing or divergent migration cannot be skipped.
export async function verifyMigrationHistory(
  db: QueryDb,
  migrationsFolder: string,
) {
  const files = readMigrationFiles({ migrationsFolder });
  for (let i = 1; i < files.length; i++) {
    if (files[i].folderMillis <= files[i - 1].folderMillis)
      throw new Error("Migration timestamps must be strictly increasing.");
  }
  const exists = await db.execute<{ name: string | null }>(
    sql`select to_regclass('drizzle.__drizzle_migrations')::text as name`,
  );
  if (!exists.rows[0]?.name) return;
  const applied = await db.execute<{ hash: string; created_at: string }>(
    sql`select hash, created_at from drizzle.__drizzle_migrations order by created_at, id`,
  );
  for (const [index, row] of applied.rows.entries()) {
    const expected = files[index];
    if (
      !expected ||
      Number(row.created_at) !== expected.folderMillis ||
      row.hash !== expected.hash
    )
      throw new Error(
        `Migration history differs at entry ${index + 1}. Restore the original migration files before proceeding.`,
      );
  }
}
