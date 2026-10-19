import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { and, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { createLocalDb, type Database } from "../src/lib/db";
import { seedDemo } from "../src/lib/db/seed";
import * as t from "../src/lib/db/schema";
import { CASE_ID, DEMO_ACTORS } from "../src/lib/domain/types";
import { getSnapshot, executeCommand } from "../src/lib/domain/service";
import { deliverInApp } from "../src/lib/domain/delivery";
import { answerQuestion } from "../src/lib/domain/questions";
import { providerSnapshot } from "../src/lib/domain/providers";
import { storeParsedReport } from "../src/lib/evidence/reports";
import { accountActor } from "../src/lib/domain/accounts";
const clients: { close: () => Promise<void> }[] = [];
afterEach(async () => {
  for (const c of clients.splice(0)) await c.close();
});
const actor = (id: string) => DEMO_ACTORS.find((a) => a.id === id)!;
const other = "second-case";
async function setup() {
  const { db, client } = await createLocalDb();
  clients.push(client);
  await seedDemo(db);
  return db;
}
async function secondCase(db: Database) {
  const [p] = await db.select().from(t.properties);
  await db.insert(t.properties).values({
    ...p,
    id: "second-property",
    address: "42 Fictional Road",
    postcode: "EH2 2AA",
  });
  const [c] = await db.select().from(t.cases).where(eq(t.cases.id, CASE_ID));
  await db.insert(t.cases).values({
    ...c,
    id: other,
    propertyId: "second-property",
    selectedOfferId: null,
    publishedReportId: null,
    transactionAt: null,
    transactionBuyerName: null,
    transactionStage: null,
    transactionEvidence: null,
  });
  await db.insert(t.memberships).values(
    ["seller", "buyer", "operations", "provider-northlight"].map((id) => ({
      caseId: other,
      userId: id,
      role: actor(id).role,
      name: actor(id).name,
    })),
  );
  await db.insert(t.caseOwners).values({ caseId: other, actorId: "seller" });
  await db.insert(t.slots).values({
    id: "second-slot",
    caseId: other,
    start: "2027-04-03T10:00:00Z",
    duration: 30,
    host: "Seller hosted",
  });
}
async function rejected(work: PromiseLike<unknown>, constraint: string) {
  await assert.rejects(
    async () => {
      await work;
    },
    (e: unknown) => {
      const cause = (e as { cause?: { constraint?: string } }).cause;
      assert.equal(cause?.constraint, constraint);
      return true;
    },
  );
}
test("Database binds role identities to their account and prevents orphaned or mismatched membership", async () => {
  const db = await setup();
  await rejected(
    db.insert(t.memberships).values({
      caseId: CASE_ID,
      userId: "missing",
      name: "Missing",
      role: "seller",
    }),
    "membership_actor_role_fk",
  );
  await rejected(
    db
      .insert(t.actors)
      .values({ id: "orphan", accountId: "missing", role: "buyer" }),
    "actors_account_id_accounts_id_fk",
  );
  await rejected(
    db.insert(t.registrations).values({
      accountId: "buyer",
      role: "provider",
      actorId: "provider-frame",
      status: "active",
    }),
    "account_registrations_actor_id_unique",
  );
  await rejected(
    db
      .update(t.registrations)
      .set({ actorId: "provider-frame" })
      .where(eq(t.registrations.actorId, "buyer")),
    "account_registrations_actor_id_unique",
  );
  await rejected(
    db
      .update(t.registrations)
      .set({ accountId: "buyer" })
      .where(eq(t.registrations.actorId, "provider-frame")),
    "registration_actor_account_fk",
  );
  await rejected(
    db
      .update(t.memberships)
      .set({ role: "seller" })
      .where(eq(t.memberships.userId, "buyer")),
    "membership_actor_role_fk",
  );
  await rejected(
    db.insert(t.caseOwners).values({ caseId: CASE_ID, actorId: "buyer" }),
    "case_owner_membership_fk",
  );
  await rejected(
    db
      .update(t.profiles)
      .set({ actorRole: "provider" })
      .where(eq(t.profiles.userId, "buyer")),
    "buyer_actor_role",
  );
  await rejected(
    db.delete(t.accounts).where(eq(t.accounts.id, "buyer")),
    "account_registrations_account_id_accounts_id_fk",
  );
});
test("Composite foreign keys reject crossed cases, buyers, slots, offers and provider assignments", async () => {
  const db = await setup();
  await secondCase(db);
  await rejected(
    db.insert(t.bookings).values({
      id: randomUUID(),
      caseId: CASE_ID,
      buyerId: "buyer",
      buyerName: "Buyer",
      slotId: "second-slot",
      status: "confirmed",
    }),
    "booking_slot_case_fk",
  );
  await rejected(
    db.insert(t.offers).values({
      id: randomUUID(),
      caseId: other,
      buyerId: "buyer2",
      amount: 100,
      kind: "informal",
      status: "received",
      details: {
        buyerName: "Wrong case",
        entryDate: "2027-05-01",
        chain: "No chain",
        readiness: "Unknown",
        conditions: "",
        solicitor: null,
        late: false,
        source: "test",
      },
    }),
    "offer_buyer_membership_fk",
  );
  await rejected(
    db
      .update(t.cases)
      .set({
        selectedOfferId: "offer-1",
        transactionBuyerName: "Buyer",
        transactionAt: new Date().toISOString(),
        transactionStage: "preferred",
      })
      .where(eq(t.cases.id, other)),
    "case_selected_offer_scope_fk",
  );
  await rejected(
    db.insert(t.counters).values({
      id: randomUUID(),
      caseId: other,
      offerId: "offer-1",
      offerVersion: 1,
      mandateVersion: 1,
      amount: 100,
      status: "queued",
    }),
    "counter_offer_case_fk",
  );
  await rejected(
    db.insert(t.viewingFeedback).values({
      bookingId: "viewing-1",
      buyerId: "buyer",
      interest: "interested",
      positives: "",
      concerns: "",
      followUp: false,
    }),
    "feedback_booking_buyer_fk",
  );
  const q = (await db.select().from(t.quotes))[0];
  await rejected(
    db.insert(t.orders).values({
      id: randomUUID(),
      caseId: other,
      quoteId: q.id,
      providerId: q.providerId,
      provider: q.provider,
      service: q.service,
      amount: q.amount,
      status: "authorised",
    }),
    "order_quote_case_fk",
  );
  const orderId = randomUUID();
  await db.insert(t.orders).values({
    id: orderId,
    caseId: CASE_ID,
    providerId: "provider-northlight",
    provider: "Northlight Studio",
    service: "Test",
    amount: 100,
    status: "authorised",
  });
  await rejected(
    db.insert(t.serviceJobs).values({
      orderId,
      caseId: CASE_ID,
      providerId: "provider-frame",
      details: { terms: q.details, deliveries: [] },
    }),
    "job_order_provider_fk",
  );
});
test("Evidence requires the correct property and real report page; numeric and date constraints reject invalid data", async () => {
  const db = await setup();
  await secondCase(db);
  const [f] = await db.select().from(t.facts);
  await rejected(
    db
      .insert(t.facts)
      .values({ ...f, id: randomUUID(), propertyId: "second-property" }),
    "fact_document_property_fk",
  );
  const id = randomUUID();
  await db.insert(t.documents).values({
    id,
    propertyId: "second-property",
    name: "Test report",
    version: 1,
    sourceDate: "2026-10-16",
    description: "Test",
  });
  await rejected(
    db.insert(t.reports).values({
      id,
      propertyId: "second-property",
      caseId: CASE_ID,
      checksum: "test",
      originalName: "Test",
      uploadedBy: "seller",
      warnings: [],
    }),
    "report_case_property_fk",
  );
  await db.insert(t.reports).values({
    id,
    propertyId: "second-property",
    caseId: other,
    checksum: "test",
    originalName: "Test",
    uploadedBy: "seller",
    warnings: [],
  });
  await db
    .insert(t.reportPages)
    .values({ reportId: id, number: 1, text: "Test source" });
  await rejected(
    db.insert(t.reportFindings).values({
      id: randomUUID(),
      reportId: id,
      page: 2,
      label: "Missing page",
      value: "Test",
      group: "Report",
      excerpt: "Test",
    }),
    "finding_report_page_fk",
  );
  await rejected(
    db
      .update(t.cases)
      .set({ publishedReportId: id })
      .where(eq(t.cases.id, CASE_ID)),
    "case_published_report_scope_fk",
  );
  await rejected(
    db
      .update(t.slots)
      .set({ duration: 0 })
      .where(eq(t.slots.id, "second-slot")),
    "slot_duration_valid",
  );
  await rejected(
    db
      .update(t.orders)
      .set({ paid: 60000 })
      .where(eq(t.orders.id, "order-survey")),
    "order_amounts_valid",
  );
  await rejected(
    db
      .update(t.cases)
      .set({ price: 9007199254740992 })
      .where(eq(t.cases.id, CASE_ID)),
    "case_price_positive",
  );
  await assert.rejects(
    db.execute(
      sql`update documents set source_date='2026-02-30' where id=${id}`,
    ),
  );
  await rejected(
    db.insert(t.accounts).values({
      id: randomUUID(),
      name: "Duplicate",
      email: " BUYER@SAMPLE.DIRECT.INVALID ",
      authKind: "local",
    }),
    "account_email_normalized_unique",
  );
});
test("Two cases isolate commands, receipts, evidence, inboxes and saved homes for the same buyer", async () => {
  const db = await setup();
  await secondCase(db);
  await assert.rejects(getSnapshot(db, actor("buyer2"), other), /access/);
  const key = randomUUID();
  for (const caseId of [CASE_ID, other]) {
    const s = await getSnapshot(db, actor("buyer"), caseId);
    await executeCommand(
      db,
      actor("buyer"),
      {
        type: "save_profile",
        payload: { ...s.profile!, saved: caseId === other },
        idempotencyKey: key,
      },
      caseId,
    );
    await deliverInApp(
      db,
      "buyer",
      "same-dedupe",
      "Test",
      caseId,
      "/workspace/inbox",
      caseId,
    );
  }
  const a = await getSnapshot(db, actor("buyer"), CASE_ID),
    b = await getSnapshot(db, actor("buyer"), other);
  assert.equal(a.profile?.saved, false);
  assert.equal(b.profile?.saved, true);
  assert.equal(
    a.notifications.filter((n) => n.dedupeKey === "same-dedupe").length,
    1,
  );
  assert.equal(
    b.notifications.filter((n) => n.dedupeKey === "same-dedupe").length,
    1,
  );
  assert.equal(b.facts.length, 0);
  assert.ok(a.facts.length > 0);
  assert.equal(
    (
      await db
        .select()
        .from(t.commandReceipts)
        .where(eq(t.commandReceipts.key, key))
    ).length,
    2,
  );
  await assert.rejects(
    executeCommand(
      db,
      actor("buyer"),
      {
        type: "read_notification",
        payload: { id: b.notifications[0].id },
        idempotencyKey: randomUUID(),
      },
      CASE_ID,
    ),
    /not found/,
  );
  const qa = await answerQuestion(
    db,
    "Are there bats in the loft?",
    actor("buyer"),
    other,
  );
  assert.ok(qa.taskId);
  assert.equal(
    (await getSnapshot(db, actor("operations"), CASE_ID)).questions.some(
      (q) => q.id === qa.taskId,
    ),
    false,
  );
  assert.equal(
    (await getSnapshot(db, actor("operations"), other)).questions.some(
      (q) => q.id === qa.taskId,
    ),
    true,
  );
  assert.equal(
    (await providerSnapshot(db, actor("provider-northlight"), other)).jobs
      .length,
    0,
  );
  // One buyer profile version protects concurrent edits from different cases.
  const profile = (await getSnapshot(db, actor("buyer"), other)).profile!;
  const results = await Promise.allSettled(
    [CASE_ID, other].map((caseId) =>
      executeCommand(
        db,
        actor("buyer"),
        {
          type: "save_profile",
          payload: { ...profile, saved: true },
          idempotencyKey: randomUUID(),
        },
        caseId,
      ),
    ),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
});
test("Reports uploaded to a second case retain that case's evidence and notifications", async () => {
  const db = await setup();
  await secondCase(db);
  const id = randomUUID();
  await storeParsedReport(
    db,
    actor("seller"),
    {
      id,
      originalName: "Second test.pdf",
      sourceDate: "2026-10-16",
      parsed: {
        checksum: "second-report",
        needsOcr: false,
        pages: [
          {
            number: 1,
            text: "42 Fictional Road. This source belongs to the second test property only.",
            reviewed: false,
          },
        ],
        findings: [],
        warnings: [],
      },
    },
    other,
  );
  const [r] = await db.select().from(t.reports).where(eq(t.reports.id, id));
  assert.equal(r.caseId, other);
  assert.equal(r.propertyId, "second-property");
  assert.equal(
    (
      await db
        .select()
        .from(t.reportPages)
        .where(eq(t.reportPages.reportId, id))
    ).length,
    1,
  );
  assert.ok(
    (await getSnapshot(db, actor("operations"), other)).notifications.some(
      (n) => n.body.includes("Second test.pdf"),
    ),
  );
  assert.equal(
    (await getSnapshot(db, actor("operations"), CASE_ID)).notifications.some(
      (n) => n.body.includes("Second test.pdf"),
    ),
    false,
  );
});

test("Audit history cannot be rewritten or removed; corrections remain new events", async () => {
  const db = await setup();
  const initial = await db.select().from(t.events);
  for (const statement of [
    sql`update audit_events set detail='Rewritten'`,
    sql`delete from audit_events`,
    sql`truncate audit_events cascade`,
  ]) {
    await assert.rejects(
      async () => {
        await db.execute(statement);
      },
      (error: unknown) => {
        assert.equal(
          (error as { cause?: { code: string } }).cause?.code,
          "55000",
        );
        return true;
      },
    );
  }
  assert.deepEqual(await db.select().from(t.events), initial);
  const s = await getSnapshot(db, actor("buyer"));
  await executeCommand(db, actor("buyer"), {
    type: "save_profile",
    payload: { ...s.profile!, saved: false },
    idempotencyKey: randomUUID(),
  });
  assert.equal((await db.select().from(t.events)).length, initial.length + 1);
});

test("Fact corrections remain valid and shared-property review cannot resolve another sale's task", async () => {
  const db = await setup();
  await secondCase(db);
  const [first] = await db
    .select()
    .from(t.cases)
    .where(eq(t.cases.id, CASE_ID));
  await db
    .update(t.cases)
    .set({ propertyId: first.propertyId })
    .where(eq(t.cases.id, other));
  const before = (
    await db.select().from(t.tasks).where(eq(t.tasks.id, "task-review"))
  )[0];
  for (const [version, decision] of [
    [1, "needs_correction"],
    [2, "approved"],
  ] as const) {
    await executeCommand(
      db,
      actor("operations"),
      {
        type: "review_fact",
        payload: { id: "roof", version, decision },
        idempotencyKey: randomUUID(),
      },
      other,
    );
    const fact = (
      await db.select().from(t.facts).where(eq(t.facts.id, "roof"))
    )[0];
    assert.equal(fact.review, decision);
  }
  const after = (
    await db.select().from(t.tasks).where(eq(t.tasks.id, "task-review"))
  )[0];
  assert.deepEqual(after, before);
});
