import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import nextEnv from "@next/env";
import { verifyMigrationHistory } from "../src/lib/db/migrations";
import * as schema from "../src/lib/db/schema";
nextEnv.loadEnvConfig(process.cwd());
const connectionString = process.env.MIGRATION_DATABASE_URL;
if (!connectionString)
  throw new Error(
    "Set MIGRATION_DATABASE_URL explicitly. Local sample migrations run automatically.",
  );
const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 10000,
});
try {
  const client = await pool.connect();
  try {
    // A dedicated connection holds the session lock throughout validation and DDL.
    // Fail immediately when another deploy owns it; retry the deployment later.
    const lock = await client.query<{ locked: boolean }>(
      "select pg_try_advisory_lock(73421, 3009) as locked",
    );
    if (!lock.rows[0]?.locked)
      throw new Error("Another Direct migration is running.");
    try {
      await client.query("set lock_timeout = '10s'");
      const db = drizzle(client, { schema });
      await verifyMigrationHistory(db, "./migrations");
      await migrate(db, { migrationsFolder: "./migrations" });
      console.log("Database migrations applied.");
    } finally {
      await client.query("select pg_advisory_unlock(73421, 3009)");
    }
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
