import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());
if (process.env.DIRECT_DEMO !== "1" || process.env.DATABASE_URL)
  throw new Error(
    "Sample seeding is restricted to the local embedded database.",
  );
const { getDb } = await import("../src/lib/db/index");
await getDb();
console.log("Local sample database is ready.");
process.exit(0);
