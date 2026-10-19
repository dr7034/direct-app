import { PGlite } from "@electric-sql/pglite";
import {
  drizzle as localDrizzle,
  type PgliteDatabase,
} from "drizzle-orm/pglite";
import {
  drizzle as remoteDrizzle,
  type NodePgDatabase,
} from "drizzle-orm/node-postgres";
import { migrate as migrateLocal } from "drizzle-orm/pglite/migrator";
import { Pool } from "pg";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import * as schema from "./schema";
import { verifyMigrationHistory } from "./migrations";
export type Database =
  PgliteDatabase<typeof schema> | NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type QueryDb = Database | Transaction;
const globals = globalThis as unknown as {
  directDb?: Promise<Database>;
  directLocal?: PGlite;
  directPool?: Pool;
};
export const demoMode = () =>
  process.env.DIRECT_DEMO === "1" &&
  !process.env.VERCEL &&
  !process.env.DATABASE_URL;
export async function createLocalDb(directory?: string) {
  const client = new PGlite(directory);
  const db = localDrizzle(client, { schema });
  try {
    const migrationsFolder = path.join(process.cwd(), "migrations");
    await verifyMigrationHistory(db, migrationsFolder);
    await migrateLocal(db, { migrationsFolder });
    return { db, client };
  } catch (error) {
    await client.close();
    throw error;
  }
}
export async function getDb(): Promise<Database> {
  if (!globals.directDb)
    globals.directDb = (async () => {
      if (process.env.DATABASE_URL) {
        const pool = new Pool({
          connectionString: process.env.DATABASE_URL,
          max: 5,
          idleTimeoutMillis: 20000,
          connectionTimeoutMillis: 10000,
        });
        globals.directPool = pool;
        return remoteDrizzle(pool, { schema });
      }
      if (!demoMode())
        throw new Error("DATABASE_URL is required outside local sample mode.");
      await mkdir(".data", { recursive: true });
      const { db, client } = await createLocalDb(
        path.join(process.cwd(), ".data", "postgres"),
      );
      globals.directLocal = client;
      const { seedDemo } = await import("./seed");
      await seedDemo(db);
      return db;
    })().catch((error) => {
      globals.directDb = undefined;
      throw error;
    });
  return globals.directDb;
}
