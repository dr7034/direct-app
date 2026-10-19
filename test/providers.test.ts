import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, unlink } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { createLocalDb, type Database } from "../src/lib/db";
import { seedDemo } from "../src/lib/db/seed";
import { executeCommand, getSnapshot } from "../src/lib/domain/service";
import { providerSnapshot } from "../src/lib/domain/providers";
import { getJobFile, saveJobFile } from "../src/lib/domain/provider-files";
import { CASE_ID, DEMO_ACTORS } from "../src/lib/domain/types";
import * as t from "../src/lib/db/schema";
const actor = (id: string) => DEMO_ACTORS.find((a) => a.id === id)!;
const clients: Array<{ close: () => Promise<void> }> = [],
  files: string[] = [];
afterEach(async () => {
  for (const c of clients.splice(0)) await c.close();
  for (const id of files.splice(0))
    await unlink(`.data/provider-files/${id}`).catch(() => {});
});
async function setup() {
  const { db, client } = await createLocalDb();
  clients.push(client);
  await seedDemo(db);
  return db;
}
async function command(
  db: Database,
  user: string,
  type: string,
  payload: Record<string, unknown>,
) {
  const [c] = await db.select().from(t.cases).where(eq(t.cases.id, CASE_ID));
  return executeCommand(db, actor(user), {
    type,
    payload,
    expectedVersion: c.version,
    idempotencyKey: randomUUID(),
  });
}
async function job(db: Database, id: string) {
  const [j] = await db
    .select()
    .from(t.serviceJobs)
    .where(eq(t.serviceJobs.orderId, id));
  return j;
}
async function action(
  db: Database,
  user: string,
  id: string,
  type: string,
  payload: Record<string, unknown> = {},
) {
  return command(db, user, type, {
    id,
    version: (await job(db, id)).version,
    ...payload,
  });
}
async function order(db: Database) {
  return (await command(db, "seller", "authorise_quote", { id: "quote-1" }))
    .id!;
}
const date = (days: number) =>
  new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
async function propose(db: Database, id: string, days = 3) {
  return action(db, "provider-northlight", id, "job_propose_appointment", {
    localTime: `${date(days)}T10:00`,
    duration: 60,
    dueLocal: `${date(days + 2)}T17:00`,
    note: "Please confirm access to all rooms for the agreed photography.",
  });
}
async function schedule(db: Database, id: string) {
  await action(db, "provider-northlight", id, "job_accept");
  await propose(db, id);
  await action(db, "seller", id, "job_confirm_appointment");
}
async function elapsed(db: Database, id: string) {
  const j = await job(db, id);
  await db
    .update(t.serviceJobs)
    .set({
      details: {
        ...j.details,
        appointment: {
          ...j.details.appointment!,
          start: new Date(Date.now() - 7200000).toISOString(),
        },
      },
    })
    .where(eq(t.serviceJobs.orderId, id));
}
const delivery = {
  summary: "Sample photographs and floorplan are ready for review.",
  licence:
    "Seller may download, retain and use these sample assets for property marketing.",
  link: "https://example.invalid/sample-delivery",
  fileIds: [],
};
test("Provider projections expose only assigned jobs, own quotes and own inbox; forged roles do not grant access", async () => {
  const db = await setup(),
    id = await order(db),
    p = await providerSnapshot(db, actor("provider-northlight")),
    other = await providerSnapshot(db, actor("provider-frame"));
  assert.equal(p.jobs.length, 1);
  assert.equal(other.jobs.length, 0);
  assert.equal(p.quotes.length, 1);
  assert.equal(p.notifications.length, 1);
  assert.doesNotMatch(
    JSON.stringify(p),
    /maxBudget|spendCap|minCounter|privateNotes|Chris & Lee|40200000/,
  );
  await assert.rejects(
    getSnapshot(db, actor("provider-northlight")),
    /provider workspace/,
  );
  await assert.rejects(providerSnapshot(db, actor("buyer")), /Provider access/);
  await assert.rejects(
    action(db, "provider-frame", id, "job_accept"),
    /another provider/,
  );
  await assert.rejects(
    executeCommand(
      db,
      { ...actor("provider-northlight"), role: "seller" },
      {
        type: "job_confirm_appointment",
        payload: { id, version: 1 },
        idempotencyKey: randomUUID(),
      },
    ),
    /role cannot/,
  );
  assert.equal((await getSnapshot(db, actor("buyer"))).serviceWork.length, 0);
  assert.equal((await getSnapshot(db, null)).providerApplications.length, 0);
});
test("Provider application requires case-team approval; changed or expired profiles cannot win new work", async () => {
  const db = await setup();
  const q = {
    amount: 30000,
    scope: "Twenty property photos and a measured floorplan.",
    delivery: "Within two working days of the appointment.",
    cancellation: "Free cancellation up to 48 hours before appointment.",
  };
  await assert.rejects(
    command(db, "provider-new", "provider_save_quote", q),
    /approved provider/,
  );
  await command(db, "provider-new", "provider_submit_profile", {
    version: 1,
    name: "Sample New Studio",
    description: "Photography and floorplans for residential property.",
    coverage: "Edinburgh",
    contactEmail: "sample@example.invalid",
    credentialReference:
      "SAMPLE insurance certificate reference for workflow testing.",
    insuranceExpiry: date(365),
    confirmed: true,
  });
  await assert.rejects(
    command(db, "provider-new", "provider_review", {
      id: "provider-new",
      version: 2,
      decision: "approved",
      note: "Sample evidence checked for local testing only.",
    }),
    /role cannot/,
  );
  await command(db, "operations", "provider_review", {
    id: "provider-new",
    version: 2,
    decision: "approved",
    note: "Sample evidence checked for local testing only.",
  });
  const quoted = await command(db, "provider-new", "provider_save_quote", q);
  assert.ok(
    (await getSnapshot(db, actor("seller"))).quotes.some(
      (q) => q.id === quoted.id,
    ),
  );
  const p = (await providerSnapshot(db, actor("provider-new"))).provider;
  await db
    .update(t.providers)
    .set({ details: { ...p.details, insuranceExpiry: "2000-01-01" } })
    .where(eq(t.providers.id, p.id));
  await assert.rejects(
    command(db, "seller", "authorise_quote", { id: quoted.id }),
    /current insurance/,
  );
});
test("Authorisation and acceptance are idempotent; stale job actions cannot overwrite newer agreements", async () => {
  const db = await setup();
  const [c] = await db.select().from(t.cases);
  const input = {
    type: "authorise_quote",
    payload: { id: "quote-1" },
    expectedVersion: c.version,
    idempotencyKey: randomUUID(),
  };
  const a = await executeCommand(db, actor("seller"), input),
    b = await executeCommand(db, actor("seller"), input);
  assert.equal(a.id, b.id);
  const s = await providerSnapshot(db, actor("provider-northlight"));
  assert.equal(s.jobs.length, 1);
  assert.equal(s.notifications.length, 1);
  assert.equal(s.jobs[0].paid, 0);
  await action(db, "provider-northlight", a.id!, "job_accept");
  await assert.rejects(
    command(db, "provider-northlight", "job_message", {
      id: a.id,
      version: 1,
      message: "This stale form should not overwrite newer job details.",
    }),
    /job changed/,
  );
  assert.equal(
    (await providerSnapshot(db, actor("provider-northlight"))).jobs[0].status,
    "accepted",
  );
});
test("Seller confirms appointments; failed or declined rescheduling preserves the original and provider conflicts are rejected", async () => {
  const db = await setup(),
    id = await order(db);
  await schedule(db, id);
  const confirmed = (await job(db, id)).details.appointment!;
  await propose(db, id, 5);
  assert.deepEqual((await job(db, id)).details.appointment, confirmed);
  await action(db, "seller", id, "job_reject_appointment", {
    reason: "Please keep the original time; the new date is not suitable.",
  });
  assert.deepEqual((await job(db, id)).details.appointment, confirmed);
  const other = randomUUID();
  await db.insert(t.orders).values({
    id: other,
    providerId: "provider-northlight",
    caseId: CASE_ID,
    provider: "Northlight Studio",
    service: "Another test job",
    amount: 100,
    paid: 0,
    status: "scheduled",
  });
  await db.insert(t.serviceJobs).values({
    orderId: other,
    providerId: "provider-northlight",
    caseId: CASE_ID,
    details: {
      terms: (await job(db, id)).details.terms,
      deliveries: [],
      appointment: { ...confirmed, start: `${date(5)}T09:00:00.000Z` },
    },
  });
  // Resolve through the same London-time converter by copying the proposed appointment.
  await propose(db, id, 5);
  const proposal = (await job(db, id)).details.proposal!;
  const oj = await job(db, other);
  await db
    .update(t.serviceJobs)
    .set({ details: { ...oj.details, appointment: proposal } })
    .where(eq(t.serviceJobs.orderId, other));
  await assert.rejects(
    action(db, "seller", id, "job_confirm_appointment"),
    /already has a confirmed job/,
  );
  assert.deepEqual((await job(db, id)).details.appointment, confirmed);
  await assert.rejects(
    action(db, "provider-northlight", id, "job_confirm_appointment"),
    /role cannot/,
  );
});
test("Extra costs need seller approval, respect the whole mandate budget and cannot be committed during cancellation", async () => {
  const db = await setup(),
    id = await order(db);
  await action(db, "provider-northlight", id, "job_accept");
  const change = {
    amount: 65000,
    scope: "Additional photography and a premium measured floorplan.",
    reason: "Seller requested extra rooms and a second appointment.",
  };
  await action(db, "provider-northlight", id, "job_request_change", change);
  assert.equal(
    (await providerSnapshot(db, actor("provider-northlight"))).jobs[0].amount,
    28500,
  );
  await assert.rejects(
    action(db, "seller", id, "job_review_change", { decision: "approve" }),
    /spending limit/,
  );
  await action(db, "seller", id, "job_review_change", {
    decision: "decline",
    reason: "Please stay within the original package and budget.",
  });
  await action(db, "provider-northlight", id, "job_request_change", {
    ...change,
    amount: 30000,
  });
  await action(db, "seller", id, "job_cancel", {
    reason: "Plans have changed; please check cancellation terms.",
  });
  await assert.rejects(
    action(db, "seller", id, "job_review_change", { decision: "approve" }),
    /cancellation/,
  );
  await action(db, "operations", id, "job_resolve_cancellation", {
    decision: "resume",
    reason: "Both parties agreed to continue with the original package.",
  });
  await action(db, "provider-northlight", id, "job_request_change", {
    ...change,
    amount: 30000,
  });
  await action(db, "seller", id, "job_review_change", { decision: "approve" });
  assert.equal(
    (await providerSnapshot(db, actor("provider-northlight"))).jobs[0].amount,
    30000,
  );
});
test("Delivery is private, timed and scoped to the assigned job; revisions preserve previous files and licences", async () => {
  const db = await setup(),
    id = await order(db);
  await schedule(db, id);
  await assert.rejects(
    action(db, "provider-northlight", id, "job_deliver", delivery),
    /appointment must have ended/,
  );
  const pdf = await readFile("output/pdf/example-home-report.pdf");
  await assert.rejects(
    saveJobFile(db, actor("provider-frame"), id, "test.pdf", pdf),
    /not found/,
  );
  const f = await saveJobFile(
    db,
    actor("provider-northlight"),
    id,
    "Fictional test delivery.pdf",
    pdf,
  );
  files.push(f.id);
  await assert.rejects(getJobFile(db, actor("seller"), f.id), /not found/);
  await assert.rejects(getJobFile(db, actor("buyer"), f.id), /not found/);
  await elapsed(db, id);
  await assert.rejects(
    action(db, "provider-northlight", id, "job_deliver", {
      ...delivery,
      link: "",
      fileIds: [randomUUID()],
    }),
    /only your files/,
  );
  await action(db, "provider-northlight", id, "job_deliver", {
    ...delivery,
    link: "",
    fileIds: [f.id],
  });
  assert.deepEqual((await getJobFile(db, actor("seller"), f.id)).bytes, pdf);
  await assert.rejects(
    getJobFile(db, actor("provider-frame"), f.id),
    /not found/,
  );
  await action(db, "seller", id, "job_review_delivery", {
    decision: "revision",
    reason:
      "Please correct the floorplan label and provide the updated version.",
  });
  await action(db, "provider-northlight", id, "job_deliver", {
    ...delivery,
    summary: "Corrected floorplan is now ready for review.",
    fileIds: [f.id],
  });
  const j = await job(db, id);
  assert.equal(j.details.deliveries.length, 2);
  assert.equal(j.details.deliveries[0].licence, delivery.licence);
  assert.equal(j.details.deliveries[0].fileIds[0], f.id);
  await action(db, "seller", id, "job_review_delivery", { decision: "accept" });
  assert.equal(
    (await providerSnapshot(db, actor("provider-northlight"))).jobs[0].status,
    "completed",
  );
  assert.equal(
    (await getSnapshot(db, null)).documents.some((d) => d.id === f.id),
    false,
  );
});
test("Invoice requires accepted work and exact approved total; approval never records payment", async () => {
  const db = await setup(),
    id = await order(db);
  await schedule(db, id);
  await assert.rejects(
    action(db, "provider-northlight", id, "job_submit_invoice", {
      reference: "TEST-1",
      amount: 28500,
    }),
    /current job stage/,
  );
  await elapsed(db, id);
  await action(db, "provider-northlight", id, "job_deliver", delivery);
  await action(db, "seller", id, "job_review_delivery", { decision: "accept" });
  await assert.rejects(
    action(db, "provider-northlight", id, "job_submit_invoice", {
      reference: "TEST-1",
      amount: 30000,
    }),
    /approved total/,
  );
  await action(db, "provider-northlight", id, "job_submit_invoice", {
    reference: "TEST-1",
    amount: 28500,
  });
  await assert.rejects(
    action(db, "provider-northlight", id, "job_review_invoice", {
      decision: "approve",
    }),
    /role cannot/,
  );
  await action(db, "seller", id, "job_review_invoice", {
    decision: "dispute",
    reason: "Please update the invoice reference to the agreed job number.",
  });
  await action(db, "provider-northlight", id, "job_submit_invoice", {
    reference: "TEST-1-REVISED",
    amount: 28500,
  });
  await action(db, "seller", id, "job_review_invoice", { decision: "approve" });
  const p = await providerSnapshot(db, actor("provider-northlight"));
  assert.equal(p.jobs[0].paid, 0);
  assert.equal(p.jobs[0].details.invoice?.status, "approved");
  assert.ok(p.notifications.some((n) => /Payment is pending/.test(n.body)));
});
test("Unaccepted requests can be declined; accepted cancellation needs case-team resolution and releases the service", async () => {
  const db = await setup(),
    id = await order(db);
  await action(db, "provider-northlight", id, "job_decline", {
    reason: "No appointments available within the requested timeframe.",
  });
  const second = (
    await command(db, "seller", "authorise_quote", { id: "quote-3" })
  ).id!;
  await action(db, "provider-frame", second, "job_accept");
  await action(db, "provider-frame", second, "job_cancel", {
    reason: "Unexpected absence means we cannot complete this work.",
  });
  await assert.rejects(
    action(db, "seller", second, "job_resolve_cancellation", {
      decision: "cancel",
      noFees: true,
      reason: "Both parties confirmed no fees are due on cancellation.",
    }),
    /role cannot/,
  );
  await assert.rejects(
    action(db, "operations", second, "job_resolve_cancellation", {
      decision: "cancel",
      reason: "No agreement about fees has yet been recorded.",
    }),
    /Confirm with both parties/,
  );
  await action(db, "operations", second, "job_resolve_cancellation", {
    decision: "cancel",
    noFees: true,
    reason: "Both parties confirmed no fees are due on cancellation.",
  });
  assert.equal(
    (await providerSnapshot(db, actor("provider-frame"))).jobs[0].status,
    "cancelled",
  );
  assert.ok(
    (await command(db, "seller", "authorise_quote", { id: "quote-2" })).id,
  );
});

test("Paused instructions and suspended provider approval block new commitments without losing job messages", async () => {
  const db = await setup(),
    id = await order(db);
  const [c] = await db.select().from(t.cases).where(eq(t.cases.id, CASE_ID));
  await db
    .update(t.cases)
    .set({
      mandateEnabled: false,
    })
    .where(eq(t.cases.id, CASE_ID));
  await assert.rejects(
    action(db, "provider-northlight", id, "job_accept"),
    /paused or expired/,
  );
  await db
    .update(t.cases)
    .set({ mandateEnabled: c.mandateEnabled })
    .where(eq(t.cases.id, CASE_ID));
  await schedule(db, id);
  await command(db, "operations", "provider_review", {
    id: "provider-northlight",
    version: 1,
    decision: "suspended",
    note: "Pause sample new work while insurance evidence is reviewed.",
  });
  await assert.rejects(propose(db, id, 5), /approved provider profile/);
  await action(db, "provider-northlight", id, "job_message", {
    message:
      "Please help resolve the evidence review before more work proceeds.",
  });
  await action(db, "seller", id, "job_cancel", {
    reason: "Cancel the sample job while the provider approval is suspended.",
  });
  await action(db, "operations", id, "job_resolve_cancellation", {
    decision: "cancel",
    noFees: true,
    reason:
      "Both parties have confirmed no fees are due for this sample cancellation.",
  });
  const seller = await getSnapshot(db, actor("seller"));
  assert.ok(
    seller.notifications.some((n) =>
      n.body.includes("Case team confirmed cancellation"),
    ),
  );
  assert.equal(
    (await providerSnapshot(db, actor("provider-northlight"))).jobs[0].status,
    "cancelled",
  );
});
