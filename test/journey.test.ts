import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { createLocalDb, type Database } from "../src/lib/db";
import { seedDemo } from "../src/lib/db/seed";
import {
  parseReportPdf,
  readingOrder,
  type ParsedReport,
} from "../src/lib/evidence/pdf";
import { renderPdfPage } from "../src/lib/evidence/preview";
import { storeParsedReport, getReport } from "../src/lib/evidence/reports";
import { answerQuestion } from "../src/lib/domain/questions";
import { executeCommand, getSnapshot } from "../src/lib/domain/service";
import { DEMO_ACTORS, CASE_ID } from "../src/lib/domain/types";
import * as t from "../src/lib/db/schema";
const actor = (id: string) => DEMO_ACTORS.find((a) => a.id === id)!;
const clients: Array<{ close: () => Promise<void> }> = [];
afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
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
  key = randomUUID(),
) {
  const s = await getSnapshot(db, actor(user));
  return executeCommand(db, actor(user), {
    type,
    payload,
    idempotencyKey: key,
    expectedVersion: s.case.version,
  });
}
async function report(db: Database, parsed?: ParsedReport) {
  const data =
    parsed ??
    (await parseReportPdf(
      await readFile("output/pdf/example-home-report.pdf"),
    ));
  return storeParsedReport(db, actor("seller"), {
    id: randomUUID(),
    originalName: "Test Home Report.pdf",
    sourceDate: "2026-10-10",
    parsed: data,
  });
}
async function reviewAll(db: Database, id: string) {
  let r = await getReport(db, actor("operations"), id);
  for (const f of r.findings) {
    await command(db, "operations", "review_report_finding", {
      reportId: id,
      version: r.version,
      findingId: f.id,
      decision: "approved",
      label: f.label,
      value: f.value,
      note: "",
    });
    r = await getReport(db, actor("operations"), id);
  }
  for (const p of r.pages) {
    await command(db, "operations", "review_report_page", {
      reportId: id,
      version: r.version,
      page: p.number,
      confirmed: true,
      visualNote:
        p.text.length < 45
          ? "Cover illustration; no property text."
          : undefined,
    });
    r = await getReport(db, actor("operations"), id);
  }
  return r;
}
test("PDF parsing keeps page references, repair category and limitations", async () => {
  const p = await parseReportPdf(
    await readFile("output/pdf/example-home-report.pdf"),
  );
  assert.equal(p.pages.length, 3);
  assert.equal(p.needsOcr, false);
  const roof = p.findings.find((f) => /slipped slates/.test(f.excerpt))!;
  assert.equal(roof.page, 2);
  assert.equal(roof.adverse, true);
  assert.equal(roof.limitation, true);
  assert.match(roof.excerpt, /Category 2/);
  assert.match(roof.excerpt, /No repair cost has been estimated/);
  assert.ok(p.findings.some((f) => f.label === "Market valuation"));
  assert.ok(p.findings.some((f) => f.label === "Reinstatement cost"));
  await assert.rejects(
    parseReportPdf(Buffer.from("Not a PDF document with enough bytes")),
    /not a PDF/,
  );
});
test("Original PDF pages render as bounded PNG previews", async () => {
  const bytes = await readFile("output/pdf/example-home-report.pdf");
  const png = await renderPdfPage(bytes, 2);
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.ok(png.readUInt32BE(16) <= 1600);
  assert.ok(png.readUInt32BE(20) <= 2200);
  assert.ok(png.length > 10000);
  await assert.rejects(renderPdfPage(bytes, 4), /Page not found/);
});
test("PDF reading order joins values to labels even when drawn later in the file", () => {
  const item = (str: string, x: number, y: number) => ({
    str,
    transform: [1, 0, 0, 1, x, y],
    height: 12,
  });
  const text = readingOrder([
    item("Market value", 20, 200),
    item("Insurance reinstatement", 20, 170),
    item("380000", 250, 170),
    item("265000", 250, 200),
  ]);
  assert.match(text, /Market value 265000/);
  assert.match(text, /Insurance reinstatement 380000/);
});
test("Upload → review → publish → answer delivers a waiting question once and keeps drafts private", async () => {
  const db = await setup();
  const question = await answerQuestion(
    db,
    "What does the report say about the roof?",
    actor("buyer"),
  );
  assert.ok(question.taskId);
  const r = await report(db);
  await assert.rejects(getReport(db, actor("buyer"), r.id), /restricted/);
  assert.equal(
    (await getSnapshot(db, null)).documents.some((d) => d.id === r.id),
    false,
  );
  await assert.rejects(
    command(db, "seller", "publish_report", {
      reportId: r.id,
      version: 1,
      confirmProperty: true,
      confirmPublic: true,
    }),
    /review every original page/,
  );
  const reviewed = await reviewAll(db, r.id);
  await command(db, "seller", "publish_report", {
    reportId: r.id,
    version: reviewed.version,
    confirmProperty: true,
    confirmPublic: true,
  });
  const buyer = await getSnapshot(db, actor("buyer"));
  const publicState = await getSnapshot(db, null);
  assert.ok(publicState.documents.some((d) => d.id === r.id));
  assert.ok(publicState.facts.every((f) => f.source.documentId === r.id));
  assert.equal(buyer.questions[0].status, "answered");
  assert.match(buyer.questions[0].answer!, /ground level only/);
  assert.equal(
    buyer.notifications.filter(
      (n) => n.dedupeKey === `answer:${question.taskId}`,
    ).length,
    1,
  );
  assert.equal((await getSnapshot(db, actor("buyer2"))).questions.length, 0);
  assert.equal((await getSnapshot(db, actor("seller"))).questions.length, 0);
  await assert.rejects(
    command(db, "operations", "review_report_page", {
      reportId: r.id,
      version: reviewed.version + 1,
      page: 1,
      confirmed: true,
    }),
    /immutable/,
  );
});
test("Wrong-property reports remain private and cannot be published", async () => {
  const db = await setup();
  const parsed = await parseReportPdf(
    await readFile("output/pdf/example-home-report.pdf"),
  );
  parsed.pages = parsed.pages.map((p) => ({
    ...p,
    text: p.text.replaceAll("18/2 Learmonth Gardens", "19/2 Learmonth Gardens"),
  }));
  const r = await report(db, parsed);
  const reviewed = await reviewAll(db, r.id);
  await assert.rejects(
    command(db, "seller", "publish_report", {
      reportId: r.id,
      version: reviewed.version,
      confirmProperty: true,
      confirmPublic: true,
    }),
    /different property/,
  );
  assert.equal(
    (await getSnapshot(db, null)).documents.some((d) => d.id === r.id),
    false,
  );
});
test("Unreadable pages need explicit visual review; missing text cannot silently pass", async () => {
  const db = await setup();
  const parsed = await parseReportPdf(
    await readFile("output/pdf/example-home-report.pdf"),
  );
  parsed.pages.push({ number: 4, text: "", reviewed: false });
  parsed.needsOcr = true;
  const r = await report(db, parsed);
  await assert.rejects(
    command(db, "operations", "review_report_page", {
      reportId: r.id,
      version: 1,
      page: 4,
      confirmed: true,
    }),
    /contains no material text/,
  );
  assert.equal(
    (await getReport(db, actor("operations"), r.id)).status,
    "needs_ocr",
  );
});
test("Confirmed viewing → attendance → feedback → seller response is delivered privately and idempotently", async () => {
  const db = await setup();
  const state = await getSnapshot(db, actor("buyer"));
  const slot = state.slots.find((s) => s.available)!;
  const key = randomUUID();
  const booked = await command(
    db,
    "buyer",
    "book_viewing",
    { slotId: slot.id },
    key,
  );
  await command(db, "buyer", "book_viewing", { slotId: slot.id }, key);
  let buyer = await getSnapshot(db, actor("buyer"));
  assert.equal(buyer.notifications.length, 1);
  assert.match(buyer.notifications[0].body, /confirmed for/);
  await assert.rejects(
    command(db, "buyer2", "read_notification", {
      id: buyer.notifications[0].id,
    }),
    /not found/,
  );
  await command(db, "buyer", "read_notification", {
    id: buyer.notifications[0].id,
  });
  await db
    .update(t.slots)
    .set({ start: new Date(Date.now() - 7200000).toISOString() })
    .where(eq(t.slots.id, slot.id));
  await command(db, "seller", "complete_viewing", {
    id: booked.id,
    note: "The buyer attended the appointment.",
  });
  await assert.rejects(
    command(db, "buyer2", "submit_feedback", {
      bookingId: booked.id,
      interest: "interested",
      positives: "Good light",
      concerns: "Roof repairs",
      followUp: true,
      shareWithSeller: true,
    }),
    /your attended/,
  );
  await command(db, "buyer", "submit_feedback", {
    bookingId: booked.id,
    interest: "interested",
    positives: "Good light",
    concerns: "Roof repairs",
    followUp: true,
    shareWithSeller: true,
  });
  const seller = await getSnapshot(db, actor("seller"));
  assert.equal(seller.feedback.length, 1);
  assert.ok(
    seller.notifications.some((n) =>
      n.title.includes("shared viewing feedback"),
    ),
  );
  await command(db, "seller", "respond_feedback", {
    bookingId: booked.id,
    response: "We will arrange a roofing quotation and share it with you.",
  });
  buyer = await getSnapshot(db, actor("buyer"));
  assert.equal(buyer.feedback[0].status, "responded");
  assert.ok(buyer.notifications.some((n) => n.title.includes("responded")));
  assert.equal((await getSnapshot(db, actor("buyer2"))).feedback.length, 0);
});
test("Selected buyer receives their purchase timeline and actions without solicitor-private evidence", async () => {
  const db = await setup();
  const seller = await getSnapshot(db, actor("seller"));
  const formal = seller.offers.find((o) => o.kind === "formal")!;
  const proposed = await command(db, "seller", "propose_decision", {
    kind: "preferred",
    offerId: formal.id,
  });
  await command(db, "coowner", "vote", {
    id: proposed.id,
    decision: "approved",
  });
  const buyer = await getSnapshot(db, actor("household-evans"));
  assert.equal(buyer.case.transaction?.offerId, formal.id);
  assert.equal(buyer.purchaseActions.length, 2);
  assert.equal(
    (await getSnapshot(db, actor("buyer"))).case.transaction,
    undefined,
  );
  assert.equal((await getSnapshot(db, null)).case.transaction, undefined);
  await assert.rejects(
    command(db, "buyer", "complete_purchase_action", {
      id: buyer.purchaseActions[0].id,
      confirmed: true,
    }),
    /not found/,
  );
  await command(db, "household-evans", "complete_purchase_action", {
    id: buyer.purchaseActions[0].id,
    confirmed: true,
  });
  await command(db, "solicitor", "confirm_milestone", {
    stage: "missives_concluded",
    evidence: "Private legal evidence reference for solicitor review.",
  });
  const refreshed = await getSnapshot(db, actor("household-evans"));
  assert.equal(refreshed.case.transaction?.stage, "missives_concluded");
  assert.doesNotMatch(
    JSON.stringify(refreshed),
    /Private legal evidence reference/,
  );
});
