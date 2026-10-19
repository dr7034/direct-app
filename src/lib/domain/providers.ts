import type { CaseRecord } from "../db/records";
import { and, eq, desc, inArray, ne } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { demoMode, type QueryDb } from "../db";
import * as t from "../db/schema";
import { member } from "./access";
import { demand } from "./errors";
import { deliveryForCase } from "./delivery";
import {
  CASE_ID,
  type Actor,
  type DomainCommand,
  type ServiceJobDetails,
} from "./types";
import { londonInstant } from "./service";

const text = z.string().trim().min(8).max(3000);
const identifier = z.string().min(1).max(100);
export const serviceBrief = {
  service: "Photography & floorplan",
  scope:
    "Edited property photographs, a measured floorplan and an exportable media licence.",
  area: "Edinburgh",
  requirements:
    "Quote the complete price including VAT and travel. The seller confirms the appointment.",
};

export async function ownProvider(
  db: QueryDb,
  identity: Actor,
  caseId = CASE_ID,
) {
  const actor = await member(db, identity, caseId);
  demand(actor.role === "provider", "Provider access required.", 403);
  const [provider] = await db
    .select()
    .from(t.providers)
    .where(eq(t.providers.userId, actor.id));
  demand(provider, "Provider profile not found.", 404);
  return provider;
}
export async function serviceWork(
  db: QueryDb,
  identity: Actor,
  caseId = CASE_ID,
) {
  const actor = await member(db, identity, caseId);
  demand(
    ["seller", "operations", "provider"].includes(actor.role),
    "This work is private to the seller, assigned provider and case team.",
    403,
  );
  const provider =
    actor.role === "provider" ? await ownProvider(db, actor, caseId) : null;
  const rows = await db
    .select({
      job: t.serviceJobs,
      order: t.orders,
      property: t.properties,
    })
    .from(t.serviceJobs)
    .innerJoin(t.orders, eq(t.orders.id, t.serviceJobs.orderId))
    .innerJoin(t.cases, eq(t.cases.id, t.serviceJobs.caseId))
    .innerJoin(t.properties, eq(t.properties.id, t.cases.propertyId))
    .where(
      and(
        eq(t.serviceJobs.caseId, caseId),
        provider ? eq(t.serviceJobs.providerId, provider.id) : undefined,
      ),
    )
    .orderBy(desc(t.serviceJobs.updatedAt));
  const ids = rows.map((r) => r.job.orderId);
  const updates = ids.length
    ? await db
        .select()
        .from(t.jobUpdates)
        .where(inArray(t.jobUpdates.orderId, ids))
        .orderBy(desc(t.jobUpdates.createdAt))
    : [];
  const files = ids.length
    ? await db.select().from(t.jobFiles).where(inArray(t.jobFiles.orderId, ids))
    : [];
  return rows.map(({ job, order, property }) => ({
    ...job,
    status: order.status,
    providerName: order.provider,
    service: order.service,
    amount: order.amount,
    paid: order.paid,
    address: property.address,
    area: property.area,
    postcode: property.postcode,
    updates: updates.filter((u) => u.orderId === job.orderId),
    files: files.filter(
      (f) =>
        f.orderId === job.orderId &&
        (actor.role === "provider" ||
          job.details.deliveries.some((d) => d.fileIds.includes(f.id))),
    ),
  }));
}
export type ServiceWork = Awaited<ReturnType<typeof serviceWork>>;
export async function providerSnapshot(
  db: QueryDb,
  identity: Actor,
  caseId = CASE_ID,
) {
  const actor = await member(db, identity, caseId),
    provider = await ownProvider(db, actor, caseId);
  const [c] = await db
    .select({ version: t.cases.version })
    .from(t.cases)
    .where(eq(t.cases.id, caseId));
  return {
    actor,
    provider,
    caseVersion: c.version,
    brief: serviceBrief,
    jobs: await serviceWork(db, actor, caseId),
    quotes: await db
      .select()
      .from(t.quotes)
      .where(
        and(eq(t.quotes.providerId, provider.id), eq(t.quotes.caseId, caseId)),
      ),
    notifications: await db
      .select()
      .from(t.notifications)
      .where(
        and(
          eq(t.notifications.recipientId, actor.id),
          eq(t.notifications.caseId, caseId),
        ),
      )
      .orderBy(desc(t.notifications.createdAt))
      .limit(50),
  };
}
export type ProviderSnapshot = Awaited<ReturnType<typeof providerSnapshot>>;
type Context = {
  tx: QueryDb;
  actor: Actor;
  c: CaseRecord;
  command: DomainCommand;
  updateCase: () => Promise<void>;
  event: (
    type: string,
    detail: string,
    audience?: string,
    before?: unknown,
    after?: unknown,
    notify?: boolean,
  ) => Promise<void>;
};
const approved = (p: typeof t.providers.$inferSelect) =>
  demand(
    p.status === "approved" &&
      Date.parse(p.details.insuranceExpiry + "T23:59:59Z") > Date.now(),
    "An approved provider profile and current insurance are required.",
  );

export async function providerCommand({
  tx,
  actor,
  c,
  command,
  event,
  updateCase,
}: Context): Promise<{ message: string; id?: string } | null> {
  const caseId = c.id;
  const deliverInApp = deliveryForCase(caseId);
  const type = command.type,
    payload = command.payload;
  if (!type.startsWith("provider_") && !type.startsWith("job_")) return null;
  const only = (...roles: string[]) =>
    demand(
      roles.includes(actor.role),
      "Your role cannot perform this action.",
      403,
    );
  const authority = () =>
    demand(
      c.details.mandate.enabled &&
        Date.parse(c.details.mandate.expiresAt) > Date.now(),
      "The agency instructions are paused or expired. The seller must renew them before new work is committed.",
    );
  if (type.startsWith("provider_")) {
    if (type === "provider_review") {
      only("operations");
      const p = z
        .object({
          id: identifier,
          version: z.number().int(),
          decision: z.enum(["approved", "changes_required", "suspended"]),
          note: text,
        })
        .parse(payload);
      const [profile] = await tx
        .select()
        .from(t.providers)
        .where(eq(t.providers.id, p.id));
      demand(profile, "Provider not found.", 404);
      demand(
        profile.version === p.version,
        "The provider profile changed. Refresh before reviewing.",
        409,
      );
      demand(
        p.decision === "suspended" || profile.status === "submitted",
        "Only a submitted application can be reviewed.",
      );
      if (p.decision === "approved")
        demand(
          Date.parse(profile.details.insuranceExpiry + "T23:59:59Z") >
            Date.now(),
          "Insurance has expired.",
        );
      await tx
        .update(t.providers)
        .set({
          status: p.decision,
          reviewNote: p.note,
          reviewedBy: actor.name,
          version: profile.version + 1,
        })
        .where(eq(t.providers.id, p.id));
      await deliverInApp(
        tx,
        profile.userId,
        command.idempotencyKey,
        "Provider application updated",
        p.note,
        "/provider",
      );
      await event(
        "supplier.profile_reviewed",
        `${profile.name}: ${p.decision}.`,
        "operations",
        null,
        { providerId: p.id },
      );
      await updateCase();
      return { message: "Provider review recorded and delivered." };
    }
    only("provider");
    const profile = await ownProvider(tx, actor, caseId);
    if (type === "provider_submit_profile") {
      const p = z
        .object({
          version: z.number().int(),
          name: z.string().trim().min(3).max(120),
          description: text,
          coverage: z.string().trim().min(3).max(200),
          contactEmail: z.email().max(200),
          credentialReference: text,
          insuranceExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          confirmed: z.literal(true),
        })
        .parse(payload);
      demand(
        p.version === profile.version,
        "The provider profile changed. Refresh and try again.",
        409,
      );
      demand(
        Date.parse(p.insuranceExpiry + "T23:59:59Z") > Date.now(),
        "Enter a future insurance expiry date.",
      );
      await tx
        .update(t.providers)
        .set({
          name: p.name,
          status: "submitted",
          version: profile.version + 1,
          reviewNote: "",
          reviewedBy: null,
          details: {
            description: p.description,
            coverage: p.coverage,
            contactEmail: p.contactEmail,
            credentialReference: p.credentialReference,
            insuranceExpiry: p.insuranceExpiry,
          },
        })
        .where(eq(t.providers.id, profile.id));
      await deliverInApp(
        tx,
        "operations",
        command.idempotencyKey,
        "Provider application to review",
        `${p.name} submitted their business details and evidence reference.`,
        "/workspace/operations",
      );
      await event(
        "supplier.profile_submitted",
        `${p.name} submitted a provider application.`,
        "operations",
      );
      await updateCase();
      return {
        message:
          "Application sent to the case team. Approval is required before accepting work.",
      };
    }
    if (type === "provider_save_quote") {
      approved(profile);
      demand(
        command.expectedVersion === c.version,
        "The brief changed. Refresh before saving your quote.",
        409,
      );
      const p = z
        .object({
          amount: z.number().int().positive().max(10000000),
          scope: text,
          delivery: text,
          cancellation: text,
        })
        .parse(payload);
      const [existing] = await tx
        .select()
        .from(t.quotes)
        .where(
          and(eq(t.quotes.providerId, profile.id), eq(t.quotes.caseId, caseId)),
        );
      if (existing) {
        const [order] = await tx
          .select()
          .from(t.orders)
          .where(eq(t.orders.quoteId, existing.id));
        demand(
          !order,
          "This quote has been instructed. Request a scope change on the job instead.",
        );
      }
      const quote = {
        caseId: caseId,
        providerId: profile.id,
        provider: profile.name,
        service: serviceBrief.service,
        amount: p.amount,
        details: {
          initials: actor.initials,
          scope: p.scope,
          delivery: p.delivery,
          cancellation: p.cancellation,
          availability: "Appointment to be agreed",
          credentials: "Provider application approved by the case team",
          referral: existing?.details.referral ?? 0,
          recommended: false,
        },
      };
      const quoteId = existing?.id ?? randomUUID();
      if (existing)
        await tx
          .update(t.quotes)
          .set(quote)
          .where(eq(t.quotes.id, existing.id));
      else await tx.insert(t.quotes).values({ id: quoteId, ...quote });
      await event(
        "supplier.quote_received",
        `${profile.name} submitted an itemised quote for ${serviceBrief.service}.`,
        "seller",
        null,
        { quoteId },
        true,
      );
      await updateCase();
      return {
        message: "Quote is available for the seller to compare.",
        id: quoteId,
      };
    }
    demand(false, "Unknown provider action.");
  }

  const p = z
    .object({ id: identifier, version: z.number().int() })
    .parse(payload);
  const [job] = await tx
    .select()
    .from(t.serviceJobs)
    .where(
      and(eq(t.serviceJobs.orderId, p.id), eq(t.serviceJobs.caseId, caseId)),
    );
  demand(job, "Job not found.", 404);
  const [profile] = await tx
    .select()
    .from(t.providers)
    .where(eq(t.providers.id, job.providerId))
    .for("update");
  only("provider", "seller", "operations");
  demand(
    actor.role !== "provider" || profile.userId === actor.id,
    "This job is assigned to another provider.",
    403,
  );
  demand(
    job.version === p.version,
    "This job changed. Refresh before taking the next action.",
    409,
  );
  const [order] = await tx
    .select()
    .from(t.orders)
    .where(eq(t.orders.id, job.orderId));
  let status = order.status,
    amount = order.amount;
  const d: ServiceJobDetails = structuredClone(job.details);
  let message = "Job updated.",
    detail = "";
  const state = (...states: string[]) =>
    demand(
      states.includes(status),
      "This action is not available at the current job stage.",
      409,
    );
  const clear = () =>
    demand(
      !d.cancellation && !d.change,
      "Resolve the pending cancellation or scope change before continuing.",
    );
  const providerAction = () => {
    only("provider");
    approved(profile);
  };

  if (type === "job_accept") {
    providerAction();
    state("authorised");
    authority();
    status = "accepted";
    detail = `${profile.name} accepted the agreed scope and total. Appointment proposal is next.`;
    message = "Job accepted. Propose an appointment next.";
  } else if (type === "job_decline") {
    only("provider");
    state("authorised");
    const { reason } = z.object({ reason: text }).parse(payload);
    status = "cancelled";
    detail = `Provider declined before acceptance: ${reason}`;
    message = "Request declined. The seller can choose another provider.";
  } else if (type === "job_propose_appointment") {
    providerAction();
    state("accepted", "appointment_proposed", "scheduled");
    clear();
    authority();
    const a = z
      .object({
        localTime: z.string(),
        duration: z.number().int().min(15).max(480),
        dueLocal: z.string(),
        note: text,
      })
      .parse(payload);
    const start = londonInstant(a.localTime),
      dueAt = londonInstant(a.dueLocal);
    demand(
      Date.parse(start) > Date.now() + 3600000,
      "Propose an appointment at least an hour ahead.",
    );
    demand(
      Date.parse(dueAt) >= Date.parse(start) + a.duration * 60000 &&
        Date.parse(dueAt) < Date.parse(start) + 90 * 86400000,
      "Set a delivery deadline after the appointment and within 90 days.",
    );
    d.proposal = { start, dueAt, duration: a.duration, note: a.note };
    if (!d.appointment) status = "appointment_proposed";
    detail = `Appointment proposed for ${new Date(start).toLocaleString("en-GB", { timeZone: "Europe/London" })} (London time), ${a.duration} minutes. ${a.note}`;
    message = "Proposal delivered. The seller must confirm the appointment.";
  } else if (
    type === "job_confirm_appointment" ||
    type === "job_reject_appointment"
  ) {
    only("seller");
    demand(d.proposal, "There is no appointment proposal to decide.");
    clear();
    if (type === "job_confirm_appointment") {
      authority();
      approved(profile);
      demand(
        Date.parse(d.proposal.start) > Date.now(),
        "This proposed time has passed. Request a new appointment.",
      );
      const others = await tx
        .select({ job: t.serviceJobs, status: t.orders.status })
        .from(t.serviceJobs)
        .innerJoin(t.orders, eq(t.orders.id, t.serviceJobs.orderId))
        .where(
          and(
            eq(t.serviceJobs.providerId, profile.id),
            ne(t.serviceJobs.orderId, job.orderId),
          ),
        );
      const start = Date.parse(d.proposal.start),
        end = start + d.proposal.duration * 60000;
      demand(
        !others.some(
          ({ job: j, status: s }) =>
            s !== "cancelled" &&
            j.details.appointment &&
            start <
              Date.parse(j.details.appointment.start) +
                j.details.appointment.duration * 60000 &&
            end > Date.parse(j.details.appointment.start),
        ),
        "The provider already has a confirmed job during that time. Ask for another appointment.",
        409,
      );
      d.appointment = d.proposal;
      status = "scheduled";
      detail = `Seller confirmed the appointment for ${new Date(d.proposal.start).toLocaleString("en-GB", { timeZone: "Europe/London" })} (London time). Delivery deadline: ${new Date(d.proposal.dueAt).toLocaleString("en-GB", { timeZone: "Europe/London" })}.`;
      message = "Appointment confirmed and delivered to the provider.";
    } else {
      const { reason } = z.object({ reason: text }).parse(payload);
      status = d.appointment ? "scheduled" : "accepted";
      detail = `Appointment proposal declined: ${reason}. ${d.appointment ? "The existing appointment remains confirmed." : "Provider to propose another time."}`;
      message = "Provider asked for a different time.";
    }
    delete d.proposal;
  } else if (type === "job_request_change") {
    providerAction();
    state("accepted", "scheduled", "revision_requested");
    clear();
    const change = z
      .object({
        amount: z.number().int().positive().max(10000000),
        scope: text,
        reason: text,
      })
      .parse(payload);
    demand(
      change.amount > order.amount,
      "Enter a revised total greater than the current total.",
    );
    d.change = change;
    detail = `Extra work requested: ${change.reason}. Proposed total GBP ${(change.amount / 100).toFixed(2)}. Existing price remains unchanged until the seller approves.`;
    message = "Change request sent for seller approval.";
  } else if (type === "job_review_change") {
    only("seller");
    demand(d.change, "No scope change is awaiting approval.");
    const decision = z.enum(["approve", "decline"]).parse(payload.decision);
    if (decision === "approve") {
      demand(
        !d.cancellation,
        "Resolve the cancellation before approving extra work.",
      );
      approved(profile);
      authority();
      const orders = await tx
        .select()
        .from(t.orders)
        .where(eq(t.orders.caseId, caseId));
      demand(
        orders
          .filter((o) => o.id !== order.id && o.status !== "cancelled")
          .reduce((sum, o) => sum + o.amount, 0) +
          d.change.amount <=
          c.details.mandate.spendCap,
        "This exceeds the total approved spending limit. Update the mandate before approving.",
      );
      amount = d.change.amount;
      d.terms.scope = d.change.scope;
      detail = `Seller approved revised total GBP ${(amount / 100).toFixed(2)} and scope: ${d.change.scope}`;
    } else {
      detail = `Seller declined extra work: ${text.parse(payload.reason)}. Original scope and price remain in force.`;
    }
    delete d.change;
    message = "Scope decision recorded and delivered.";
  } else if (type === "job_deliver") {
    providerAction();
    state("scheduled", "revision_requested");
    clear();
    demand(
      !d.proposal,
      "Resolve the appointment proposal before delivering work.",
    );
    const delivery = z
      .object({
        summary: text,
        licence: text,
        link: z.string().trim().max(1000).default(""),
        fileIds: z.array(identifier).max(10).default([]),
        sample: z.boolean().optional(),
      })
      .parse(payload);
    demand(
      d.appointment &&
        (Date.now() >=
          Date.parse(d.appointment.start) + d.appointment.duration * 60000 ||
          (demoMode() && delivery.sample === true)),
      "The appointment must have ended before delivery.",
    );
    if (delivery.link) {
      let url: URL;
      try {
        url = new URL(delivery.link);
      } catch {
        demand(false, "Enter a valid HTTPS delivery link.");
      }
      demand(
        url!.protocol === "https:" && !url!.username && !url!.password,
        "Use an HTTPS delivery link without credentials.",
      );
    }
    demand(
      delivery.link || delivery.fileIds.length,
      "Attach at least one deliverable or an HTTPS delivery link.",
    );
    const files = delivery.fileIds.length
      ? await tx
          .select()
          .from(t.jobFiles)
          .where(inArray(t.jobFiles.id, delivery.fileIds))
      : [];
    demand(
      new Set(delivery.fileIds).size === delivery.fileIds.length &&
        files.length === delivery.fileIds.length &&
        files.every(
          (f) => f.orderId === job.orderId && f.uploadedBy === actor.id,
        ),
      "A delivery can include only your files for this job.",
      403,
    );
    d.deliveries.push({
      revision: d.deliveries.length + 1,
      summary: delivery.summary,
      licence: delivery.licence,
      link: delivery.link,
      fileIds: delivery.fileIds,
      at: new Date().toISOString(),
    });
    status = "delivered";
    delete d.revisionNote;
    detail = `Delivery ${d.deliveries.length} submitted: ${delivery.summary}. Seller review is required.`;
    message = "Work delivered to the seller for review.";
  } else if (type === "job_review_delivery") {
    only("seller");
    state("delivered");
    clear();
    const decision = z.enum(["accept", "revision"]).parse(payload.decision);
    if (decision === "accept") {
      status = "completed";
      d.completedAt = new Date().toISOString();
      detail =
        "Seller accepted the delivered work. The provider can submit the agreed invoice.";
      message = "Work accepted. Invoice can now be submitted.";
    } else {
      d.revisionNote = text.parse(payload.reason);
      status = "revision_requested";
      detail = `Revision requested: ${d.revisionNote}`;
      message = "Revision request delivered to the provider.";
    }
  } else if (type === "job_submit_invoice") {
    only("provider");
    state("completed");
    clear();
    demand(
      !d.invoice || d.invoice.status === "disputed",
      "An invoice has already been submitted.",
    );
    const invoice = z
      .object({
        reference: z.string().trim().min(3).max(100),
        amount: z.number().int().positive(),
      })
      .parse(payload);
    demand(
      invoice.amount === order.amount,
      "The invoice must match the seller-approved total. Extra charges require prior approval.",
    );
    d.invoice = {
      ...invoice,
      status: "submitted",
      at: new Date().toISOString(),
    };
    detail = `Invoice ${invoice.reference} submitted for GBP ${(invoice.amount / 100).toFixed(2)}. Awaiting seller approval.`;
    message = "Invoice submitted. No payment has been taken.";
  } else if (type === "job_review_invoice") {
    only("seller");
    state("completed");
    demand(d.invoice?.status === "submitted", "No invoice is awaiting review.");
    const decision = z.enum(["approve", "dispute"]).parse(payload.decision);
    d.invoice!.status = decision === "approve" ? "approved" : "disputed";
    if (decision === "dispute") d.invoice!.note = text.parse(payload.reason);
    detail =
      decision === "approve"
        ? "Seller approved the invoice. Payment is pending; the payment service is not connected."
        : `Invoice disputed: ${d.invoice!.note}`;
    message =
      decision === "approve"
        ? "Invoice approved. Payment remains pending."
        : "Invoice query delivered to the provider.";
  } else if (type === "job_cancel") {
    only("seller", "provider");
    state(
      "authorised",
      "accepted",
      "appointment_proposed",
      "scheduled",
      "revision_requested",
    );
    demand(!d.cancellation, "Cancellation is already awaiting a decision.");
    const reason = text.parse(payload.reason);
    if (status === "authorised") {
      status = "cancelled";
      detail = `Unaccepted request cancelled: ${reason}. No work or payment was committed.`;
      message = "Request cancelled.";
    } else {
      d.cancellation = { reason, requestedBy: actor.id };
      detail = `Cancellation requested: ${reason}. Work is paused while the case team checks any charges.`;
      message = "Cancellation sent to the case team. Work is paused.";
      await deliverInApp(
        tx,
        "operations",
        command.idempotencyKey,
        "Cancellation needs review",
        `${order.provider}: ${reason}`,
        "/workspace/suppliers",
      );
    }
  } else if (type === "job_resolve_cancellation") {
    only("operations");
    demand(d.cancellation, "No cancellation is awaiting review.");
    const reason = text.parse(payload.reason),
      decision = z.enum(["cancel", "resume"]).parse(payload.decision);
    if (decision === "cancel") {
      demand(
        payload.noFees === true && order.paid === 0 && !d.invoice,
        "Confirm with both parties that no fees are due before closing this unpaid job.",
      );
      status = "cancelled";
      detail = `Case team confirmed cancellation with no fees due: ${reason}`;
    } else detail = `Case team resumed the job: ${reason}`;
    delete d.cancellation;
    delete d.proposal;
    delete d.change;
    if (status === "appointment_proposed")
      status = d.appointment ? "scheduled" : "accepted";
    message = "Cancellation decision recorded and delivered.";
  } else if (type === "job_message") {
    detail = text.parse(payload.message);
    message = "Message delivered to the job participants.";
  } else demand(false, "Unknown job action.");

  await tx
    .update(t.serviceJobs)
    .set({
      details: d,
      version: job.version + 1,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(t.serviceJobs.orderId, job.orderId));
  await tx
    .update(t.orders)
    .set({ status, amount })
    .where(eq(t.orders.id, order.id));
  await tx.insert(t.jobUpdates).values({
    id: randomUUID(),
    orderId: job.orderId,
    actorName: actor.name,
    kind: type,
    body: detail,
  });
  await event(
    `supplier.${type.slice(4)}`,
    `${order.provider}: ${detail}`,
    "seller",
    { status: order.status, amount: order.amount },
    { orderId: order.id, status, amount },
    actor.role !== "seller",
  );
  if (actor.role !== "provider")
    await deliverInApp(
      tx,
      profile.userId,
      command.idempotencyKey,
      "Your job has an update",
      detail,
      "/provider",
    );
  await updateCase();
  return { message, id: job.orderId };
}
