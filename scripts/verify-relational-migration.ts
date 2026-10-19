import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import * as schema from "../src/lib/db/schema";
import { verifyMigrationHistory } from "../src/lib/db/migrations";
import {
  captureLegacyData,
  verifyRelationalData,
} from "./lib/verify-relational-data";

const arg = process.argv.find((a) => a.startsWith("--database-dir="));
if (!arg)
  throw new Error(
    "Pass --database-dir=/absolute/path/to/an/offline/copy/postgres. Stop the app first.",
  );
const directory = await realpath(arg.slice("--database-dir=".length));
if (!(await stat(path.join(directory, "PG_VERSION"))).isFile())
  throw new Error("Expected an existing PostgreSQL data directory.");
const original = path.resolve(".data/postgres");
if (directory === original && !process.argv.includes("--apply-to-local"))
  throw new Error(
    "Rehearse on a backup copy first. --apply-to-local explicitly permits the stopped local database.",
  );
const client = new PGlite(directory);
try {
  const db = drizzle(client, { schema });
  await verifyMigrationHistory(db, "./migrations");
  const before = await captureLegacyData(client);
  await migrate(db, { migrationsFolder: "./migrations" });
  const result = await verifyRelationalData(client, db, before);
  await verifyMigrationHistory(db, "./migrations");
  console.log(JSON.stringify({ verified: true, ...result }, null, 2));
} finally {
  await client.close();
}
