import { type CaseRecord, factColumns, readReport } from "../db/records";
import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { demoMode, type QueryDb } from "../db";
import * as t from "../db/schema";
import { CASE_ID, type Actor, type DomainCommand } from "./types";
import { demand } from "./errors";
import { deliveryForCase } from "./delivery";
import { reconcileQuestions } from "./questions";
import { activeFacts } from "../evidence/search";
type Audit = (
  type: string,
  detail: string,
  audience?: string,
  before?: unknown,
  after?: unknown,
  notify?: boolean,
) => Promise<void>;
type Context = {
  tx: QueryDb;
  actor: Actor;
  c: CaseRecord;
  command: DomainCommand;
  event: Audit;
  updateCase: () => Promise<void>;
};
const id = z.string().min(1).max(100);
export async function journeyCommand({
  tx,
  actor,
  c,
  command,
  event,
  updateCase,
}: Context): Promise<{ message: string; id?: string } | null> {
  const caseId = c.id;
  const deliverInApp = deliveryForCase(caseId);
  const only = (...roles: string[]) =>
    demand(
      roles.includes(actor.role),
      "Your role cannot perform this action.",
      403,
    );
  const type = command.type;
  if (
    [
      "review_report_finding",
      "review_report_page",
      "add_report_finding",
      "publish_report",
    ].includes(type)
  ) {
    const p = z
      .object({ reportId: id, version: z.number().int() })
      .parse(command.payload);
    const report = await readReport(tx, caseId, p.reportId);
    demand(report, "Report not found.", 404);
    demand(
      report.version === p.version,
      "This report changed. Reload and review the latest version.",
      409,
    );
    demand(
      report.status !== "published",
      "Published reports are immutable. Upload a new version.",
    );
    demand(
      type !== "publish_report" || report.status !== "needs_ocr",
      "Check the pages without readable text before publication.",
    );
    if (type === "publish_report") {
      only("seller");
      demand(
        !report.warnings.some((w) => w.startsWith("Property mismatch:")),
        "This report belongs to a different property. Create the matching property case before publishing it.",
      );
      const confirm = z
        .object({
          confirmProperty: z.literal(true),
          confirmPublic: z.literal(true),
        })
        .parse(command.payload);
      const findings = await tx
        .select()
        .from(t.reportFindings)
        .where(eq(t.reportFindings.reportId, report.id));
      demand(
        report.pages.every((p) => p.reviewed),
        "The case team must review every original page before publication.",
      );
      demand(
        findings.length > 0 &&
          findings.every((f) => f.review !== "pending") &&
          findings.some((f) => f.review === "approved"),
        "Review every candidate finding before publishing.",
      );
      const [document] = await tx
        .select()
        .from(t.documents)
        .where(eq(t.documents.id, report.id));
      for (const f of findings.filter((f) => f.review === "approved"))
        await tx.insert(t.facts).values({
          id: f.id,
          propertyId: c.propertyId,
          label: f.label,
          value: f.value,
          group: f.group,
          status: f.adverse
            ? "Adverse finding"
            : f.limitation
              ? "Limitation"
              : "Professional finding",
          review: "approved",
          ...factColumns({
            documentId: report.id,
            documentName: document.name,
            version: document.version,
            page: f.page,
            date: document.sourceDate,
            kind: "Professional finding",
            excerpt: f.excerpt,
            originalPdf: true,
          }),
          reviewedBy: f.reviewedBy,
        });
      await tx
        .update(t.documents)
        .set({ approvedPublic: true })
        .where(eq(t.documents.id, report.id));
      await tx
        .update(t.reports)
        .set({
          status: "published",
          publishedAt: new Date().toISOString(),
          version: report.version + 1,
        })
        .where(eq(t.reports.id, report.id));
      c.details.publishedReportId = report.id;
      c.details.listing = "approved_preview";
      await updateCase();
      await tx
        .update(t.properties)
        .set({
          reportDate: document.sourceDate,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(t.properties.id, c.propertyId));
      await event(
        "report.published",
        `${findings.filter((f) => f.review === "approved").length} reviewed findings and the original PDF published.`,
        "seller",
        null,
        { reportId: report.id, ...confirm },
        true,
      );
      const count = await reconcileQuestions(tx, caseId);
      return {
        message: `Evidence published. ${count} waiting question${count === 1 ? "" : "s"} answered and delivered.`,
      };
    }
    only("operations");
    if (type === "review_report_page") {
      const data = z
        .object({
          page: z.number().int().positive(),
          confirmed: z.literal(true),
          visualNote: z.string().max(1000).optional(),
        })
        .parse(command.payload);
      demand(
        report.pages.some((p) => p.number === data.page),
        "Page not found.",
      );
      const original = report.pages.find((p) => p.number === data.page)!;
      demand(
        original.text.length >= 45 ||
          (data.visualNote?.trim().length ?? 0) >= 12,
        "Inspect the original page and explain why it contains no material text. If it contains scanned text, upload an OCR copy.",
      );
      report.pages = report.pages.map((p) =>
        p.number === data.page
          ? {
              ...p,
              reviewed: true,
              reviewedBy: actor.id,
              visualNote: data.visualNote,
            }
          : p,
      );
    } else if (type === "add_report_finding") {
      const data = z
        .object({
          page: z.number().int().positive(),
          label: z.string().min(3).max(120),
          excerpt: z.string().min(20).max(1400),
          value: z.string().min(10).max(2000),
        })
        .parse(command.payload);
      const page = report.pages.find((p) => p.number === data.page);
      demand(page, "Page not found.");
      const normalise = (s: string) => s.replace(/\s+/g, " ").trim();
      demand(
        normalise(page.text).includes(normalise(data.excerpt)),
        "The source passage must be copied from this page.",
      );
      await tx.insert(t.reportFindings).values({
        id: randomUUID(),
        reportId: report.id,
        ...data,
        group: "Report evidence",
        adverse: /repair|defect|category\s*[23]|damp|damage/i.test(
          data.excerpt,
        ),
        limitation: /not inspect|not access|limited|unknown/i.test(
          data.excerpt,
        ),
      });
    } else {
      const data = z
        .object({
          findingId: id,
          decision: z.enum(["approved", "rejected"]),
          label: z.string().min(3).max(120),
          value: z.string().min(3).max(2000),
          note: z.string().max(1000).default(""),
        })
        .parse(command.payload);
      const [finding] = await tx
        .select()
        .from(t.reportFindings)
        .where(
          and(
            eq(t.reportFindings.id, data.findingId),
            eq(t.reportFindings.reportId, report.id),
          ),
        );
      demand(finding, "Finding not found.", 404);
      demand(
        data.decision !== "rejected" || data.note.trim().length >= 12,
        "Explain why this source passage should not become a published finding.",
      );
      await tx
        .update(t.reportFindings)
        .set({
          label: data.label,
          value: data.value,
          review: data.decision,
          reviewNote: data.note,
          reviewedBy: actor.id,
          version: finding.version + 1,
        })
        .where(eq(t.reportFindings.id, finding.id));
    }
    for (const page of report.pages)
      await tx
        .update(t.reportPages)
        .set({
          reviewed: page.reviewed,
          reviewedBy: page.reviewedBy ?? null,
          visualNote: page.visualNote ?? null,
        })
        .where(
          and(
            eq(t.reportPages.reportId, report.id),
            eq(t.reportPages.number, page.number),
          ),
        );
    await tx
      .update(t.reports)
      .set({
        version: report.version + 1,
        status: report.pages.some((p) => p.text.length < 45 && !p.reviewed)
          ? "needs_ocr"
          : "in_review",
      })
      .where(eq(t.reports.id, report.id));
    await event(
      "report.reviewed",
      `${type === "review_report_page" ? "Original page" : "Extracted finding"} reviewed.`,
      "seller",
      null,
      { reportId: report.id },
    );
    return { message: "Review saved. The original source is preserved." };
  }
  if (type === "read_notification") {
    const p = z.object({ id }).parse(command.payload);
    const result = await tx
      .update(t.notifications)
      .set({ readAt: new Date().toISOString() })
      .where(
        and(
          eq(t.notifications.id, p.id),
          eq(t.notifications.caseId, caseId),
          eq(t.notifications.recipientId, actor.id),
        ),
      )
      .returning();
    demand(result.length, "Message not found.", 404);
    return { message: "Message marked as read." };
  }
  if (type === "complete_viewing") {
    only("seller", "operations");
    const p = z
      .object({
        id,
        note: z.string().trim().min(8).max(1000),
        sample: z.boolean().default(false),
      })
      .parse(command.payload);
    const [b] = await tx
      .select()
      .from(t.bookings)
      .where(and(eq(t.bookings.id, p.id), eq(t.bookings.caseId, caseId)));
    demand(
      b?.status === "confirmed",
      "Only a confirmed viewing can be recorded as attended.",
    );
    const [slot] = await tx
      .select()
      .from(t.slots)
      .where(eq(t.slots.id, b.slotId));
    demand(
      Date.parse(slot.start) + slot.duration * 60000 <= Date.now() ||
        (p.sample && demoMode()),
      "Wait until the viewing ends before recording attendance.",
    );
    await tx
      .update(t.bookings)
      .set({ status: "attended", version: b.version + 1 })
      .where(eq(t.bookings.id, b.id));
    await deliverInApp(
      tx,
      b.buyerId,
      `feedback-request:${b.id}`,
      "How was your viewing?",
      "Your viewing is recorded as attended. Share your feedback with the seller and tell Direct whether you need a follow-up.",
      "/workspace/viewings",
    );
    await event(
      "viewing.attended",
      `${b.buyerName}'s viewing attended. Direct requested feedback in their inbox.`,
      "seller",
      null,
      { bookingId: b.id, note: p.note },
      true,
    );
    return {
      message: "Attendance recorded. Feedback request delivered to the buyer.",
    };
  }
  if (type === "submit_feedback") {
    only("buyer");
    const p = z
      .object({
        bookingId: id,
        interest: z.enum(["interested", "considering", "not_for_me"]),
        positives: z.string().trim().max(2000),
        concerns: z.string().trim().max(2000),
        followUp: z.boolean(),
        shareWithSeller: z.literal(true),
      })
      .parse(command.payload);
    const [b] = await tx
      .select()
      .from(t.bookings)
      .where(
        and(
          eq(t.bookings.id, p.bookingId),
          eq(t.bookings.caseId, caseId),
          eq(t.bookings.buyerId, actor.id),
        ),
      );
    demand(
      b?.status === "attended",
      "Feedback is available after your attended viewing.",
    );
    const [existing] = await tx
      .select()
      .from(t.viewingFeedback)
      .where(eq(t.viewingFeedback.bookingId, b.id));
    demand(!existing, "Your feedback has already been shared.", 409);
    await tx.insert(t.viewingFeedback).values({
      bookingId: b.id,
      buyerId: actor.id,
      interest: p.interest,
      positives: p.positives,
      concerns: p.concerns,
      followUp: p.followUp,
    });
    await deliverInApp(
      tx,
      "seller",
      `feedback:${b.id}`,
      `${actor.name} shared viewing feedback`,
      `Interest: ${p.interest.replaceAll("_", " ")}. ${p.positives} ${p.concerns}${p.followUp ? " A follow-up is requested." : ""}`,
      "/workspace/viewings",
    );
    await deliverInApp(
      tx,
      actor.id,
      `feedback-receipt:${b.id}`,
      "Your feedback is with the seller",
      "Direct delivered your viewing feedback to both owners. You can track their response here.",
      "/workspace/viewings",
    );
    await event(
      "viewing.feedback",
      `${actor.name} shared feedback. ${p.followUp ? "Seller follow-up requested." : "Ready for the seller to review."}`,
    );
    return { message: "Feedback delivered to the seller." };
  }
  if (type === "respond_feedback") {
    only("seller");
    const p = z
      .object({ bookingId: id, response: z.string().trim().min(8).max(2000) })
      .parse(command.payload);
    const [b] = await tx
      .select()
      .from(t.bookings)
      .where(
        and(eq(t.bookings.id, p.bookingId), eq(t.bookings.caseId, caseId)),
      );
    demand(b, "Viewing not found.", 404);
    const [feedback] = await tx
      .select()
      .from(t.viewingFeedback)
      .where(eq(t.viewingFeedback.bookingId, b.id));
    demand(
      feedback && feedback.status === "shared",
      "Feedback has already been handled or is unavailable.",
    );
    await tx
      .update(t.viewingFeedback)
      .set({ status: "responded", sellerResponse: p.response })
      .where(eq(t.viewingFeedback.bookingId, b.id));
    await deliverInApp(
      tx,
      b.buyerId,
      `feedback-response:${b.id}`,
      "The seller responded to your feedback",
      p.response,
      "/workspace/viewings",
    );
    await event("viewing.followup", "Seller response delivered to the buyer.");
    return { message: "Response delivered. Viewing follow-up completed." };
  }
  if (type === "complete_purchase_action") {
    only("buyer");
    const p = z
      .object({ id, confirmed: z.literal(true) })
      .parse(command.payload);
    const [action] = await tx
      .select()
      .from(t.purchaseActions)
      .where(
        and(
          eq(t.purchaseActions.id, p.id),
          eq(t.purchaseActions.buyerId, actor.id),
          eq(t.purchaseActions.caseId, caseId),
        ),
      );
    demand(
      action && action.offerId === c.details.transaction?.offerId,
      "Purchase action not found.",
      404,
    );
    demand(!action.completedAt, "This action is already complete.");
    await tx
      .update(t.purchaseActions)
      .set({ completedAt: new Date().toISOString() })
      .where(eq(t.purchaseActions.id, action.id));
    await event(
      "purchase.action",
      `${actor.name} confirmed: ${action.title}.`,
      "seller",
      null,
      null,
      true,
    );
    return {
      message:
        "Your confirmation is recorded. Legal milestones still require your solicitor.",
    };
  }
  if (type === "answer_property_question") {
    only("operations");
    const p = z
      .object({ id, factIds: z.array(id).min(1).max(3) })
      .parse(command.payload);
    const [question] = await tx
      .select()
      .from(t.propertyQuestions)
      .where(
        and(
          eq(t.propertyQuestions.id, p.id),
          eq(t.propertyQuestions.caseId, caseId),
        ),
      );
    demand(
      question?.status === "open",
      "Question is already answered or unavailable.",
    );
    const selected = (await activeFacts(tx, caseId)).filter(
      (f) => p.factIds.includes(f.id) && f.review === "approved",
    );
    demand(
      selected.length === p.factIds.length,
      "Choose current published and reviewed evidence.",
    );
    const answer = selected
      .map((f) => `${f.label}: ${f.source.excerpt}`)
      .join("\n\n");
    const sources = selected.map((f) => ({
      id: f.id,
      label: f.label,
      ...f.source,
    }));
    await tx
      .update(t.propertyQuestions)
      .set({
        status: "answered",
        answer,
        sources,
        answeredAt: new Date().toISOString(),
      })
      .where(eq(t.propertyQuestions.id, p.id));
    await tx
      .update(t.tasks)
      .set({ status: "resolved" })
      .where(eq(t.tasks.id, p.id));
    await deliverInApp(
      tx,
      question.askedBy,
      `answer:${question.id}`,
      "Your property question has an answer",
      answer,
      "/workspace/work",
    );
    await event(
      "question.answered",
      "A sourced answer was delivered to the person who asked.",
      question.askedBy,
    );
    return { message: "Sourced answer delivered to the questioner." };
  }
  return null;
}
