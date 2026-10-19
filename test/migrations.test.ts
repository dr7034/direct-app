import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  copyFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { verifyMigrationHistory } from "../src/lib/db/migrations";
import * as schema from "../src/lib/db/schema";
import fixture from "../src/lib/db/demo-fixture.json";
import {
  captureLegacyData,
  verifyRelationalData,
} from "../scripts/lib/verify-relational-data";

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const fn of cleanup.splice(0).reverse()) await fn();
});
async function legacy() {
  const directory = await mkdtemp(path.join(tmpdir(), "direct-migration-"));
  cleanup.push(() => rm(directory, { recursive: true, force: true }));
  const migrationsFolder = path.join(directory, "migrations");
  await mkdir(path.join(migrationsFolder, "meta"), { recursive: true });
  const journal = JSON.parse(
    await readFile("migrations/meta/_journal.json", "utf8"),
  );
  journal.entries = journal.entries.slice(0, 4);
  await writeFile(
    path.join(migrationsFolder, "meta/_journal.json"),
    JSON.stringify(journal),
  );
  for (const entry of journal.entries)
    await copyFile(
      `migrations/${entry.tag}.sql`,
      path.join(migrationsFolder, `${entry.tag}.sql`),
    );
  const client = new PGlite();
  cleanup.push(() => client.close());
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder });
  const q = (sql: string, args?: unknown[]) => client.query(sql, args);
  await q(
    "insert into accounts(id,name,email,auth_kind,active_role) values ('account','Three roles','three@example.test','local','buyer'),('staff','Case team','staff@example.test','sample',null),('pending','Pending seller','pending@example.test','local','seller')",
  );
  await q(
    "insert into account_registrations(account_id,role,actor_id,status) values ('account','seller','seller','active'),('account','buyer','buyer','active'),('account','provider','provider','active'),('pending','seller',null,'ownership_review')",
  );
  const p = fixture.property[0];
  await q("insert into properties(id,details) values ($1,$2)", [
    p.id,
    JSON.stringify(p),
  ]);
  const c = fixture.case[0];
  const details = {
    owners: ["seller"],
    stage: c.stage,
    priceType: c.priceType,
    listing: c.listing,
    portal: c.portal,
    mandate: c.mandate,
    closing: {
      at: "2026-11-02T12:00:00.000Z",
      localTime: "2026-11-02T12:00",
      approvedAt: "2026-10-16T12:00:00.000Z",
      timezone: "Europe/London",
    },
    transaction: {
      offerId: "offer",
      buyerName: "Buyer snapshot",
      stage: "preferred",
      at: "2026-10-16T12:00:00.000Z",
      evidence: "Solicitor evidence snapshot",
    },
    publishedReportId: "report",
  };
  await q(
    "insert into cases(id,property_id,price_pence,details) values ('case',$1,$2,$3)",
    [p.id, c.price, JSON.stringify(details)],
  );
  for (const [id, role] of [
    ["seller", "seller"],
    ["buyer", "buyer"],
    ["provider", "provider"],
    ["staff", "operations"],
  ])
    await q(
      "insert into memberships(case_id,user_id,role,name) values ('case',$1,$2,$1)",
      [id, role],
    );
  await q(
    "insert into buyer_profiles(user_id,max_budget_pence,private_notes,chain,funding,readiness,readiness_date,saved) values ('buyer',50000000,'Private notes','No chain','Mortgage','Unverified','2026-10-16',true)",
  );
  await q(
    "insert into offers(id,case_id,buyer_id,amount_pence,kind,status,details) values ('offer','case','buyer',40000000,'formal','preferred',$1)",
    [
      JSON.stringify({
        buyerName: "Buyer snapshot",
        entryDate: "2026-12-01",
        conditions: "Subject to contract",
        solicitor: "Solicitor reference",
      }),
    ],
  );
  await q(
    "insert into documents(id,property_id,name,version,source_date,description) values ('report',$1,'Synthetic report',2,'2026-10-16','Migration test')",
    [p.id],
  );
  const pages = [
    {
      number: 1,
      text: "Source text retained exactly. Roof repairs required.",
      reviewed: true,
      reviewedBy: "staff",
      visualNote: "",
    },
    {
      number: 2,
      text: "",
      reviewed: true,
      reviewedBy: "staff",
      visualNote: "Inspected drawing",
    },
  ];
  await q(
    "insert into reports(id,case_id,checksum,original_name,uploaded_by,status,pages,warnings,published_at) values ('report','case','checksum','Synthetic report.pdf','seller','published',$1,$2,'2026-10-16T12:00:00Z')",
    [JSON.stringify(pages), JSON.stringify(["Scope limitation retained"])],
  );
  await q(
    "insert into report_findings(id,report_id,page,label,value,\"group\",excerpt,review,reviewed_by) values ('finding','report',1,'Roof','Repairs','Condition','Roof repairs required.','approved','Case team')",
  );
  const source = {
    documentId: "report",
    documentName: "Synthetic report",
    version: 2,
    page: 1,
    date: "2026-10-16",
    kind: "Professional finding",
    excerpt: "Roof repairs required.",
    originalPdf: true,
  };
  await q(
    "insert into facts(id,property_id,label,value,\"group\",status,review,source) values ('fact',$1,'Roof','Repairs','Condition','attention','needs_correction',$2)",
    [p.id, JSON.stringify(source)],
  );
  await q(
    "insert into providers(id,user_id,name,status,details) values ('business','provider','Example provider','approved',$1)",
    [
      JSON.stringify({
        companyName: "Example provider",
        insuranceReference: "Evidence reference",
      }),
    ],
  );
  await q(
    "insert into quotes(id,case_id,provider,provider_id,service,amount_pence,details) values ('quote','case','Example provider','business','Photography',10000,$1)",
    [
      JSON.stringify({
        deliverables: ["Ten photographs"],
        terms: "Agreed scope",
      }),
    ],
  );
  await q(
    "insert into orders(id,case_id,quote_id,provider,service,amount_pence,status) values ('order','case','quote','Example provider','Photography',10000,'authorised')",
  );
  await q(
    "insert into service_jobs(order_id,case_id,provider_id,details) values ('order','case','business',$1)",
    [
      JSON.stringify({
        terms: { amount: 10000 },
        deliveries: [
          { version: 1, files: ["file"], licence: "Listing use only" },
        ],
        invoice: { amount: 10000, status: "approved" },
      }),
    ],
  );
  await q(
    "insert into job_files(id,order_id,uploaded_by,name,mime_type,size) values ('file','order','provider','Synthetic.pdf','application/pdf',100)",
  );
  await q(
    "insert into approvals(id,case_id,status,case_version,details) values ('approval','case','approved',2,$1)",
    [
      JSON.stringify({
        type: "preferred_offer",
        offerId: "offer",
        votes: { seller: { decision: "approved" } },
      }),
    ],
  );
  await q(
    "insert into audit_events(id,case_id,actor_id,actor_name,type,detail,audience,mandate_version,correlation_id) values ('event','case','buyer','Buyer snapshot','test','Recorded action','buyer',1,'receipt')",
  );
  await q(
    "insert into command_receipts(actor_id,key,digest,result) values ('buyer','receipt','digest','{\"message\":\"Recorded\"}'),('seller','no-event','digest','{\"message\":\"Fallback scope\"}')",
  );
  return { client, db };
}
test("Populated legacy data migrates without losing values, pages, decisions, profiles or job history", async () => {
  const { client, db } = await legacy();
  const before = await captureLegacyData(client);
  await verifyMigrationHistory(db, "migrations");
  await migrate(db, { migrationsFolder: "migrations" });
  const result = await verifyRelationalData(client, db, before);
  assert.equal(result.reportPages, 2);
  assert.equal(result.savedHomes, 1);
  assert.equal((await db.select().from(schema.actors)).length, 4);
  assert.equal(
    (await db.select().from(schema.orders))[0].providerId,
    "business",
  );
  await migrate(db, { migrationsFolder: "migrations" });
  await verifyRelationalData(client, db, before);
  await verifyMigrationHistory(db, "migrations");
  await client.query(
    "update drizzle.__drizzle_migrations set hash='edited' where id=1",
  );
  await assert.rejects(
    verifyMigrationHistory(db, "migrations"),
    /Migration history differs at entry 1/,
  );
});
test("Ambiguous legacy favourites abort the upgrade and roll back every pending schema change", async () => {
  const { client, db } = await legacy();
  await client.query(
    "insert into properties(id,details) select 'other-property',details from properties",
  );
  await client.query(
    "insert into cases(id,property_id,price_pence,details) select 'other-case','other-property',price_pence,details from cases",
  );
  await client.query(
    "insert into memberships(case_id,user_id,role,name) select 'other-case',user_id,role,name from memberships",
  );
  const before = await captureLegacyData(client);
  await assert.rejects(
    migrate(db, { migrationsFolder: "migrations" }),
    (error: unknown) => {
      assert.match(
        String((error as { cause?: Error }).cause?.message),
        /Ambiguous legacy saved home/,
      );
      return true;
    },
  );
  assert.deepEqual(await captureLegacyData(client), before);
  assert.equal(
    (
      await client.query<{ n: number }>(
        "select count(*)::int n from drizzle.__drizzle_migrations",
      )
    ).rows[0].n,
    4,
  );
  assert.equal(
    (
      await client.query<{ name: string | null }>(
        "select to_regclass('public.actors')::text as name",
      )
    ).rows[0].name,
    null,
  );
});
