import {
  readCase,
  saveCase,
  propertyRecord,
  factRecord,
  readBuyerProfile,
} from "../db/records";
import { and, desc, eq, sql } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Database, QueryDb } from "../db";
import * as t from "../db/schema";
import { DomainError, demand } from "./errors";
export { DomainError } from "./errors";
import { member } from "./access";
export { member } from "./access";
import { journeyCommand } from "./journey";
import { providerCommand, serviceWork } from "./providers";
import { deliveryForCase, eventDestination } from "./delivery";
import { activeFacts } from "../evidence/search";
import {
  CASE_ID,
  type Actor,
  type DomainCommand,
  type ApprovalDetails,
  type ApprovalPayload,
} from "./types";
const uid = (): string => randomUUID();
const money = z.number().int().positive().max(10_000_000_000);
const identifier = z.string().min(1).max(100);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export function londonInstant(value: string) {
  demand(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value),
    "Enter a valid London date and time.",
  );
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const base = Date.parse(value + "Z");
  const candidates = [base, base - 3600000].filter(
    (time) =>
      Number.isFinite(time) &&
      formatter.format(new Date(time)).replace(" ", "T") === value,
  );
  demand(
    candidates.length === 1,
    "That London time is ambiguous or does not exist during the clock change. Choose another time.",
  );
  return new Date(candidates[0]).toISOString();
}
export async function getSnapshot(
  db: Database,
  identity: Actor | null,
  caseId = CASE_ID,
) {
  const actor = identity ? await member(db, identity, caseId) : null;
  demand(
    actor?.role !== "provider",
    "Use your provider workspace to access assigned work.",
    403,
  );
  const c = await readCase(db, caseId);
  demand(c, "This case is not available.", 404);
  const [propertyRow] = await db
    .select()
    .from(t.properties)
    .where(eq(t.properties.id, c.propertyId));
  const property = propertyRecord(propertyRow);
  const staff = actor?.role === "operations";
  const seller = actor?.role === "seller" || staff;
  const buyer = actor?.role === "buyer";
  const legal = actor?.role === "solicitor";
  const allSlots = await db
    .select()
    .from(t.slots)
    .where(eq(t.slots.caseId, caseId))
    .orderBy(t.slots.start);
  const allBookings = await db
    .select()
    .from(t.bookings)
    .where(eq(t.bookings.caseId, caseId));
  const visibleBookings = seller
    ? allBookings
    : allBookings.filter((b) => b.buyerId === actor?.id);
  const bookings = visibleBookings.map((b) => ({
    ...b,
    slot: allSlots.find((s) => s.id === b.slotId)!,
  }));
  const availableSlots = allSlots.map((s) => ({
    ...s,
    available:
      s.active &&
      new Date(s.start).getTime() > Date.now() &&
      !allBookings.some((b) => b.slotId === s.id && b.status === "confirmed"),
  }));
  const visibleOffers =
    seller || legal
      ? await db
          .select()
          .from(t.offers)
          .where(eq(t.offers.caseId, caseId))
          .orderBy(desc(t.offers.receivedAt))
      : buyer
        ? await db
            .select()
            .from(t.offers)
            .where(
              and(eq(t.offers.caseId, caseId), eq(t.offers.buyerId, actor!.id)),
            )
        : [];
  const profile = buyer
    ? await readBuyerProfile(db, actor!.id, c.propertyId)
    : null;
  const events = actor
    ? await db
        .select({
          id: t.events.id,
          type: t.events.type,
          detail: t.events.detail,
          actorName: t.events.actorName,
          createdAt: t.events.createdAt,
        })
        .from(t.events)
        .where(
          and(
            eq(t.events.caseId, caseId),
            seller
              ? eq(t.events.audience, "seller")
              : eq(t.events.audience, actor.id),
          ),
        )
        .orderBy(desc(t.events.createdAt))
        .limit(30)
    : [];
  const allTasks = actor
    ? await db.select().from(t.tasks).where(eq(t.tasks.caseId, caseId))
    : [];
  const visibleTasks = allTasks.filter(
    (task) =>
      staff ||
      (seller && task.audience === "seller") ||
      task.audience === actor?.id,
  );
  const publicCase = {
    id: c.id,
    version: c.version,
    price: c.price,
    priceType: c.details.priceType,
    stage: c.details.stage,
    listing: c.details.listing,
    closing: c.details.closing,
    transaction:
      seller || legal
        ? c.details.transaction
        : buyer &&
            visibleOffers.some(
              (o) => o.id === c.details.transaction?.offerId,
            ) &&
            c.details.transaction
          ? {
              offerId: c.details.transaction.offerId,
              buyerName: actor!.name,
              stage: c.details.transaction.stage,
              at: c.details.transaction.at,
            }
          : undefined,
  };
  return {
    actor,
    property: { id: property.id, ...property.details },
    case: publicCase,
    mandate: seller ? c.details.mandate : null,
    facts: await activeFacts(db, caseId),
    notifications: actor
      ? await db
          .select()
          .from(t.notifications)
          .where(
            and(
              eq(t.notifications.caseId, caseId),
              eq(t.notifications.recipientId, actor.id),
            ),
          )
          .orderBy(desc(t.notifications.createdAt))
          .limit(50)
      : [],
    feedback: actor
      ? (
          await db
            .select({ feedback: t.viewingFeedback })
            .from(t.viewingFeedback)
            .innerJoin(
              t.bookings,
              eq(t.bookings.id, t.viewingFeedback.bookingId),
            )
            .where(eq(t.bookings.caseId, caseId))
        )
          .map((r) => r.feedback)
          .filter((f) => visibleBookings.some((b) => b.id === f.bookingId))
      : [],
    purchaseActions: actor
      ? (
          await db
            .select()
            .from(t.purchaseActions)
            .where(eq(t.purchaseActions.caseId, caseId))
        ).filter(
          (a) =>
            a.offerId === c.details.transaction?.offerId &&
            (seller || legal || a.buyerId === actor.id),
        )
      : [],
    questions: actor
      ? (
          await db
            .select()
            .from(t.propertyQuestions)
            .where(eq(t.propertyQuestions.caseId, caseId))
        ).filter((q) => staff || q.askedBy === actor.id)
      : [],
    reports:
      seller || legal
        ? await db
            .select({
              id: t.reports.id,
              name: t.reports.originalName,
              status: t.reports.status,
              publishedAt: t.reports.publishedAt,
            })
            .from(t.reports)
            .where(eq(t.reports.caseId, caseId))
        : [],
    documents: await db
      .select({
        id: t.documents.id,
        name: t.documents.name,
        version: t.documents.version,
        sourceDate: t.documents.sourceDate,
        description: t.documents.description,
        hasFile: sql<boolean>`${t.documents.storageKey} IS NOT NULL`,
      })
      .from(t.documents)
      .where(
        and(
          eq(t.documents.propertyId, c.propertyId),
          eq(t.documents.approvedPublic, true),
        ),
      ),
    slots: availableSlots.filter((s) => seller || s.active),
    bookings,
    offers: visibleOffers,
    profile: profile ?? null,
    serviceWork: seller && actor ? await serviceWork(db, actor, caseId) : [],
    providerApplications: staff
      ? await db.select().from(t.providers).orderBy(t.providers.name)
      : [],
    approvedProviders: seller
      ? await db
          .select({
            id: t.providers.id,
            name: t.providers.name,
            insuranceExpiry: sql<string>`${t.providers.details}->>'insuranceExpiry'`,
          })
          .from(t.providers)
          .where(eq(t.providers.status, "approved"))
      : [],
    quotes: seller
      ? await db.select().from(t.quotes).where(eq(t.quotes.caseId, caseId))
      : [],
    orders: seller
      ? await db.select().from(t.orders).where(eq(t.orders.caseId, caseId))
      : [],
    approvals:
      seller || legal
        ? await db
            .select()
            .from(t.approvals)
            .where(eq(t.approvals.caseId, caseId))
            .orderBy(desc(t.approvals.createdAt))
        : [],
    counters: seller
      ? await db.select().from(t.counters).where(eq(t.counters.caseId, caseId))
      : [],
    events,
    tasks: visibleTasks,
    owners: seller
      ? await db
          .select({ id: t.memberships.userId, name: t.memberships.name })
          .from(t.caseOwners)
          .innerJoin(
            t.memberships,
            and(
              eq(t.memberships.caseId, t.caseOwners.caseId),
              eq(t.memberships.userId, t.caseOwners.actorId),
            ),
          )
          .where(and(eq(t.caseOwners.caseId, caseId)))
      : [],
    portal: seller ? c.details.portal : null,
    pendingDeliveries: staff
      ? (
          await db
            .select()
            .from(t.outbox)
            .innerJoin(t.events, eq(t.events.id, t.outbox.eventId))
            .where(
              and(
                eq(t.events.caseId, caseId),
                eq(t.outbox.status, "awaiting_integration"),
              ),
            )
        ).length
      : undefined,
  };
}
export type Snapshot = Awaited<ReturnType<typeof getSnapshot>>;
export async function executeCommand(
  db: Database,
  identity: Actor,
  input: DomainCommand,
  caseId = CASE_ID,
) {
  const deliverInApp = deliveryForCase(caseId);
  const command = z
    .object({
      type: z.string(),
      expectedVersion: z.number().int().optional(),
      idempotencyKey: z.string().min(8).max(100),
      payload: z.record(z.string(), z.unknown()),
    })
    .parse(input);
  const digest = createHash("sha256")
    .update(
      JSON.stringify({
        type: command.type,
        expectedVersion: command.expectedVersion,
        payload: command.payload,
      }),
    )
    .digest("hex");
  return db.transaction(async (tx) => {
    // All case mutations lock the case first: one ordering avoids booking and approval races.
    const c = await readCase(tx, caseId, true);
    demand(c, "Case not found.", 404);
    const actor = await member(tx, identity, caseId);
    const [receipt] = await tx
      .select()
      .from(t.commandReceipts)
      .where(
        and(
          eq(t.commandReceipts.caseId, caseId),
          eq(t.commandReceipts.actorId, actor.id),
          eq(t.commandReceipts.key, command.idempotencyKey),
        ),
      );
    if (receipt) {
      demand(
        receipt.digest === digest,
        "This request key was already used for a different action.",
        409,
      );
      return receipt.result;
    }
    const isSeller = actor.role === "seller";
    const only = (...roles: string[]) =>
      demand(
        roles.includes(actor.role),
        "Your role cannot perform this action.",
        403,
      );
    const current = () =>
      demand(
        command.expectedVersion === c.version,
        "The case changed. Refresh and review the current version.",
        409,
      );
    const updateCase = async () => {
      c.version++;
      await saveCase(tx, c);
    };
    const event = async (
      type: string,
      detail: string,
      audience = "seller",
      before: unknown = null,
      after: unknown = null,
      notify = false,
    ) => {
      const id = uid();
      await tx.insert(t.events).values({
        id,
        caseId: caseId,
        actorId: actor.id,
        actorName: actor.name,
        type,
        detail,
        audience,
        before,
        after,
        mandateVersion: c.details.mandate.version,
        correlationId: command.idempotencyKey,
      });
      if (notify) {
        const delivered = await deliverInApp(
          tx,
          audience,
          id,
          type
            .split(".")
            .map((s) => s[0].toUpperCase() + s.slice(1))
            .join(" "),
          detail,
          eventDestination(type),
        );
        await tx.insert(t.outbox).values({
          id: uid(),
          eventId: id,
          recipient: audience,
          status: delivered ? "delivered_in_app" : "awaiting_integration",
        });
      }
    };
    const payload = command.payload;
    let result: { message: string; id?: string } = { message: "Saved." };
    const providerResult = await providerCommand({
      tx,
      actor,
      c,
      command,
      event,
      updateCase,
    });
    const journeyResult =
      providerResult ??
      (await journeyCommand({
        tx,
        actor,
        c,
        command,
        event,
        updateCase,
      }));
    if (journeyResult) {
      result = journeyResult;
    } else if (command.type === "review_fact") {
      only("operations");
      const p = z
        .object({
          id: identifier,
          version: z.number().int(),
          decision: z.enum(["approved", "needs_correction"]),
        })
        .parse(payload);
      const [f] = await tx
        .select()
        .from(t.facts)
        .where(and(eq(t.facts.id, p.id), eq(t.facts.propertyId, c.propertyId)));
      demand(f, "Fact not found.", 404);
      demand(
        f.version === p.version,
        "This fact has changed. Review its current source.",
        409,
      );
      await tx
        .update(t.facts)
        .set({
          review: p.decision,
          reviewedBy: actor.name,
          version: f.version + 1,
        })
        .where(eq(t.facts.id, f.id));
      await event(
        "fact.reviewed",
        `${f.label}: ${p.decision === "approved" ? "extraction approved" : "correction requested"}.`,
        "seller",
        { review: f.review },
        { review: p.decision, source: factRecord(f).source },
      );
      if (p.decision === "approved" && f.id === "roof")
        await tx
          .update(t.tasks)
          .set({ status: "resolved" })
          .where(
            and(eq(t.tasks.id, "task-review"), eq(t.tasks.caseId, caseId)),
          );
      result = {
        message:
          p.decision === "approved"
            ? "Extraction approved. Original source preserved."
            : "Marked for correction.",
      };
    } else if (command.type === "approve_listing") {
      only("seller");
      current();
      const pending = await tx
        .select()
        .from(t.facts)
        .where(eq(t.facts.propertyId, c.propertyId));
      demand(
        pending.every((f) => f.review === "approved"),
        "Resolve all material evidence reviews before approving the listing.",
      );
      c.details.listing = "approved_preview";
      await updateCase();
      await event(
        "listing.approved",
        "The updated listing was approved for the local property page. Portal publishing remains unconnected.",
      );
      result = { message: "Listing approved for the local property page." };
    } else if (command.type === "mandate") {
      only("seller");
      current();
      const p = z
        .object({
          enabled: z.boolean(),
          counters: z.boolean(),
          minCounter: money,
          spendCap: money,
          expiresAt: z.iso.datetime(),
        })
        .parse(payload);
      demand(
        Date.parse(p.expiresAt) > Date.now(),
        "Set a future mandate expiry.",
      );
      const before = c.details.mandate;
      c.details.mandate = { ...p, version: before.version + 1 };
      await updateCase();
      await event(
        "mandate.updated",
        p.enabled
          ? "Seller authority updated. Queued actions will recheck this version."
          : "Outgoing agency actions paused.",
        "seller",
        before,
        c.details.mandate,
      );
      result = {
        message: p.enabled ? "Mandate saved." : "Agency actions paused.",
      };
    } else if (command.type === "propose_decision") {
      only("seller");
      current();
      const p = z
        .object({
          kind: z.enum(["price", "preferred", "closing"]),
          amount: money.optional(),
          offerId: identifier.optional(),
          localTime: z.string().optional(),
        })
        .parse(payload);
      const decision: ApprovalPayload = {};
      if (p.kind === "price") {
        demand(p.amount, "Enter an asking price.");
        decision.amount = p.amount;
      }
      if (p.kind === "preferred") {
        demand(p.offerId, "Choose an offer.");
        demand(
          !c.details.transaction,
          "There is already an active preferred transaction.",
        );
        const [o] = await tx
          .select()
          .from(t.offers)
          .where(and(eq(t.offers.id, p.offerId), eq(t.offers.caseId, caseId)));
        demand(
          o && !["withdrawn", "declined", "superseded"].includes(o.status),
          "This offer is no longer available.",
        );
        demand(
          o.kind === "formal",
          "Request a formal solicitor offer before selecting a preferred buyer.",
        );
        decision.offerId = o.id;
        decision.offerVersion = o.version;
      }
      if (p.kind === "closing") {
        demand(p.localTime, "Choose a closing date.");
        demand(
          !c.details.transaction,
          "A preferred transaction already exists.",
        );
        decision.at = londonInstant(p.localTime);
        decision.localTime = p.localTime;
        demand(
          Date.parse(decision.at) > Date.now() + 3600000,
          "The closing date must be at least one hour from now.",
        );
      }
      const id = uid();
      await tx.insert(t.approvals).values({
        id,
        caseId: caseId,
        status: "awaiting_owners",
        caseVersion: c.version,
        details: {
          kind: p.kind,
          payload: decision,
          votes: { [actor.id]: "approved" },
        },
      });
      await event(
        "approval.requested",
        `${p.kind === "price" ? "Asking price change" : p.kind === "closing" ? "Closing date" : "Preferred offer"} proposed. Co-owner approval is required.`,
      );
      result = {
        message: "Your approval is recorded. Waiting for the other owner.",
        id,
      };
    } else if (command.type === "vote") {
      only("seller");
      const p = z
        .object({ id: identifier, decision: z.enum(["approved", "declined"]) })
        .parse(payload);
      const [approval] = await tx
        .select()
        .from(t.approvals)
        .where(and(eq(t.approvals.id, p.id), eq(t.approvals.caseId, caseId)));
      demand(
        approval && approval.status === "awaiting_owners",
        "This decision is no longer awaiting owner approval.",
        409,
      );
      demand(
        approval.caseVersion === c.version,
        "The case changed since this proposal. Make a new proposal.",
        409,
      );
      demand(
        c.details.owners.includes(actor.id),
        "Only an owner can approve this decision.",
        403,
      );
      const details: ApprovalDetails = {
        ...approval.details,
        votes: { ...approval.details.votes, [actor.id]: p.decision },
      };
      let status = p.decision === "declined" ? "declined" : "awaiting_owners";
      const unanimous = c.details.owners.every(
        (owner) => details.votes[owner] === "approved",
      );
      if (unanimous) {
        status =
          details.kind === "closing" ? "awaiting_professional" : "completed";
        if (details.kind === "price") {
          const before = c.price;
          c.price = details.payload.amount!;
          c.details.listing = "update_pending";
          await updateCase();
          await event(
            "price.changed",
            "Both owners approved the new asking price. Listing approval is required.",
            "seller",
            { price: before },
            { price: c.price },
          );
        }
        if (details.kind === "preferred") {
          demand(
            !c.details.transaction,
            "Another offer is already preferred.",
            409,
          );
          const [o] = await tx
            .select()
            .from(t.offers)
            .where(eq(t.offers.id, details.payload.offerId!));
          demand(
            o &&
              o.version === details.payload.offerVersion &&
              !["withdrawn", "superseded", "declined"].includes(o.status),
            "This offer changed. Review and propose its current version.",
            409,
          );
          c.details.transaction = {
            offerId: o.id,
            buyerName: o.details.buyerName,
            stage: "preferred",
            at: new Date().toISOString(),
          };
          c.details.stage = "Solicitor work";
          await tx
            .update(t.offers)
            .set({ status: "preferred", version: o.version + 1 })
            .where(eq(t.offers.id, o.id));
          await updateCase();
          await event(
            "offer.preferred",
            "Both owners chose a preferred offer. Missives remain outstanding.",
            "seller",
            null,
            { offerId: o.id },
            true,
          );
          await tx.insert(t.purchaseActions).values([
            {
              id: uid(),
              caseId: caseId,
              offerId: o.id,
              buyerId: o.buyerId,
              title: "Instruct your solicitor",
              description:
                "Confirm that your solicitor has received the preferred offer details and is instructed to progress the purchase.",
            },
            {
              id: uid(),
              caseId: caseId,
              offerId: o.id,
              buyerId: o.buyerId,
              title: "Arrange your funding checks",
              description:
                "Confirm you have asked your lender or adviser to progress the funding checks needed for this purchase. This does not confirm mortgage approval.",
            },
          ]);
          await event(
            "offer.preferred",
            "Your offer is preferred. Solicitor work and missives remain outstanding.",
            o.buyerId,
            null,
            null,
            true,
          );
        }
      }
      await tx
        .update(t.approvals)
        .set({ details, status })
        .where(eq(t.approvals.id, p.id));
      await event(
        "approval.voted",
        `${actor.name} ${p.decision} the ${details.kind} proposal.`,
      );
      result = {
        message:
          status === "declined"
            ? "Decision declined. No change was made."
            : status === "completed"
              ? "All owners approved. Decision applied."
              : status === "awaiting_professional"
                ? "Owner approvals complete. Awaiting solicitor process review."
                : "Approval recorded.",
      };
    } else if (command.type === "confirm_closing") {
      only("solicitor");
      const p = z
        .object({
          id: identifier,
          evidence: z.string().trim().min(8).max(1000),
        })
        .parse(payload);
      const [a] = await tx
        .select()
        .from(t.approvals)
        .where(and(eq(t.approvals.id, p.id), eq(t.approvals.caseId, caseId)));
      demand(
        a?.status === "awaiting_professional" && a.details.kind === "closing",
        "Closing date is not ready for professional review.",
      );
      demand(
        a.caseVersion === c.version,
        "The case changed. Obtain new owner approvals.",
        409,
      );
      demand(
        Date.parse(a.details.payload.at!) > Date.now(),
        "The proposed deadline has passed.",
      );
      c.details.closing = {
        at: a.details.payload.at!,
        localTime: a.details.payload.localTime!,
        timezone: "Europe/London",
        approvedAt: new Date().toISOString(),
      };
      await updateCase();
      await tx
        .update(t.approvals)
        .set({ status: "completed" })
        .where(eq(t.approvals.id, a.id));
      await event(
        "closing.approved",
        "Closing date approved in the sample case. Notices await a connected delivery service.",
        "seller",
        null,
        { ...c.details.closing, evidence: p.evidence },
        true,
      );
      result = {
        message: "Closing date recorded. External notices have not been sent.",
      };
    } else if (command.type === "authorise_quote") {
      only("seller");
      current();
      const p = z.object({ id: identifier }).parse(payload);
      const [q] = await tx
        .select()
        .from(t.quotes)
        .where(and(eq(t.quotes.id, p.id), eq(t.quotes.caseId, caseId)));
      demand(q, "Quote not found.", 404);
      demand(
        q.providerId,
        "This provider needs onboarding before a work request can be sent.",
      );
      const [provider] = await tx
        .select()
        .from(t.providers)
        .where(eq(t.providers.id, q.providerId));
      demand(
        provider?.status === "approved" &&
          Date.parse(provider.details.insuranceExpiry + "T23:59:59Z") >
            Date.now(),
        "This provider needs approval and current insurance before receiving new work.",
      );
      demand(
        c.details.mandate.enabled &&
          Date.parse(c.details.mandate.expiresAt) > Date.now(),
        "Renew the agency instructions before authorising new work.",
      );
      const existing = await tx
        .select()
        .from(t.orders)
        .where(eq(t.orders.caseId, caseId));
      demand(
        !existing.some((o) => o.quoteId === q.id),
        "This quote is already authorised.",
        409,
      );
      demand(
        !existing.some(
          (o) => o.service === q.service && o.status !== "cancelled",
        ),
        "This service already has an authorised provider.",
        409,
      );
      demand(
        existing
          .filter((o) => o.status !== "cancelled")
          .reduce((sum, o) => sum + o.amount, 0) +
          q.amount <=
          c.details.mandate.spendCap,
        "This exceeds the total approved spending limit. Update the mandate before committing.",
      );
      const id = uid();
      await tx.insert(t.orders).values({
        id,
        caseId: caseId,
        quoteId: q.id,
        providerId: q.providerId,
        provider: q.provider,
        service: q.service,
        amount: q.amount,
        paid: 0,
        status: "authorised",
      });
      await tx.insert(t.serviceJobs).values({
        orderId: id,
        providerId: provider.id,
        caseId: caseId,
        details: { terms: q.details, deliveries: [] },
      });
      await tx.insert(t.jobUpdates).values({
        id: uid(),
        orderId: id,
        actorName: actor.name,
        kind: "requested",
        body: `Seller authorised ${q.service} at GBP ${(q.amount / 100).toFixed(2)}. ${q.details.scope}`,
      });
      await deliverInApp(
        tx,
        provider.userId,
        `job:${id}:requested`,
        "New work request",
        `${q.service} authorised at GBP ${(q.amount / 100).toFixed(2)}. Review the brief and accept or decline.`,
        "/provider",
      );
      await event(
        "supplier.authorised",
        `${q.provider} authorised and the work request delivered to their inbox. Appointment and payment are not confirmed.`,
        "seller",
        null,
        { quoteId: q.id, amount: q.amount },
        true,
      );
      result = {
        message: "Work request delivered. Awaiting provider acceptance.",
        id,
      };
    } else if (
      command.type === "book_viewing" ||
      command.type === "reschedule_viewing"
    ) {
      only("buyer");
      const p = z
        .object({ slotId: identifier, bookingId: identifier.optional() })
        .parse(payload);
      const [slot] = await tx
        .select()
        .from(t.slots)
        .where(and(eq(t.slots.id, p.slotId), eq(t.slots.caseId, caseId)));
      demand(
        slot?.active && Date.parse(slot.start) > Date.now() + 3600000,
        "This slot is no longer available. Choose another.",
        409,
      );
      demand(
        !c.details.transaction,
        "Viewings are paused while the preferred transaction progresses.",
      );
      const [occupied] = await tx
        .select()
        .from(t.bookings)
        .where(
          and(
            eq(t.bookings.slotId, p.slotId),
            eq(t.bookings.status, "confirmed"),
          ),
        );
      demand(
        !occupied,
        "Another buyer has booked this time. Choose an alternative.",
        409,
      );
      const active = await tx
        .select()
        .from(t.bookings)
        .where(
          and(
            eq(t.bookings.buyerId, actor.id),
            eq(t.bookings.caseId, caseId),
            eq(t.bookings.status, "confirmed"),
          ),
        );
      let id = uid();
      if (command.type === "reschedule_viewing") {
        const old = active.find((b) => b.id === p.bookingId);
        demand(old, "Your original booking was not found.", 404);
        id = old.id;
        await tx
          .update(t.bookings)
          .set({ slotId: slot.id, version: old.version + 1 })
          .where(eq(t.bookings.id, id));
      } else {
        demand(
          active.length === 0,
          "You already have a viewing. Use reschedule to change its time.",
        );
        await tx.insert(t.bookings).values({
          id,
          caseId: caseId,
          buyerId: actor.id,
          buyerName: actor.name,
          slotId: slot.id,
          status: "confirmed",
        });
      }
      await event(
        "viewing.confirmed",
        `${actor.name} ${command.type === "reschedule_viewing" ? "rescheduled" : "booked"} a viewing.`,
        "seller",
        null,
        { slotId: slot.id },
        true,
      );
      await event(
        "viewing.confirmed",
        `Your viewing is confirmed for ${new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", dateStyle: "full", timeStyle: "short" }).format(new Date(slot.start))} (London time). ${slot.duration} minutes, ${slot.host.toLowerCase()}. Manage the appointment in Viewings.`,
        actor.id,
        null,
        { slotId: slot.id },
        true,
      );
      result = {
        message:
          command.type === "reschedule_viewing"
            ? "Viewing rescheduled."
            : "Viewing confirmed.",
        id,
      };
    } else if (command.type === "cancel_viewing") {
      only("buyer", "seller");
      const p = z.object({ id: identifier }).parse(payload);
      const [b] = await tx
        .select()
        .from(t.bookings)
        .where(and(eq(t.bookings.id, p.id), eq(t.bookings.caseId, caseId)));
      demand(
        b && (isSeller || b.buyerId === actor.id),
        "Booking not found.",
        404,
      );
      demand(
        b.status === "confirmed",
        "This viewing is already cancelled.",
        409,
      );
      await tx
        .update(t.bookings)
        .set({ status: "cancelled", version: b.version + 1 })
        .where(eq(t.bookings.id, b.id));
      await event(
        "viewing.cancelled",
        "Viewing cancelled. The slot has been released.",
        "seller",
        null,
        { bookingId: b.id },
        true,
      );
      await event(
        "viewing.cancelled",
        "Your viewing has been cancelled.",
        b.buyerId,
        null,
        null,
        true,
      );
      result = { message: "Viewing cancelled." };
    } else if (command.type === "toggle_slot") {
      only("seller");
      const p = z
        .object({ id: identifier, active: z.boolean() })
        .parse(payload);
      const [s] = await tx
        .select()
        .from(t.slots)
        .where(and(eq(t.slots.id, p.id), eq(t.slots.caseId, caseId)));
      demand(s, "Slot not found.", 404);
      await tx
        .update(t.slots)
        .set({ active: p.active })
        .where(eq(t.slots.id, s.id));
      await event(
        "availability.updated",
        p.active
          ? "Viewing window opened."
          : "Viewing window closed to new bookings. Existing bookings are preserved.",
      );
      result = {
        message: p.active
          ? "Window opened."
          : "Window closed. Existing bookings are unchanged.",
      };
    } else if (command.type === "add_slot") {
      only("seller");
      const p = z
        .object({
          localTime: z.string(),
          duration: z.number().int().min(15).max(120),
        })
        .parse(payload);
      const start = londonInstant(p.localTime);
      demand(
        Date.parse(start) > Date.now() + 3600000,
        "Allow at least one hour before a viewing.",
      );
      const existing = await tx
        .select()
        .from(t.slots)
        .where(eq(t.slots.caseId, caseId));
      demand(
        existing.every(
          (s) =>
            Date.parse(start) + p.duration * 60000 + 15 * 60000 <=
              Date.parse(s.start) ||
            Date.parse(start) >=
              Date.parse(s.start) + (s.duration + 15) * 60000,
        ),
        "This overlaps an existing slot or its 15-minute buffer.",
      );
      const id = uid();
      await tx.insert(t.slots).values({
        id,
        caseId: caseId,
        start,
        duration: p.duration,
        host: "Seller hosted",
        active: true,
      });
      await event(
        "availability.added",
        "A new seller-hosted viewing window was added.",
      );
      result = { message: "Viewing window added.", id };
    } else if (command.type === "save_profile") {
      only("buyer");
      const p = z
        .object({
          maxBudget: money,
          privateNotes: z.string().max(3000),
          chain: z.enum([
            "No chain",
            "Property to sell",
            "Property under offer",
          ]),
          funding: z.enum(["Mortgage", "Cash", "Cash and mortgage"]),
          shared: z.boolean(),
          saved: z.boolean(),
          version: z.number().int(),
        })
        .parse(payload);
      const [old] = await tx
        .select()
        .from(t.profiles)
        .where(eq(t.profiles.userId, actor.id))
        .for("update");
      demand(
        old && old.version === p.version,
        "Your profile changed. Refresh before saving.",
        409,
      );
      const { version, saved, ...update } = p;
      await tx
        .update(t.profiles)
        .set({ ...update, version: version + 1 })
        .where(eq(t.profiles.userId, actor.id));
      if (saved)
        await tx
          .insert(t.savedHomes)
          .values({ buyerId: actor.id, propertyId: c.propertyId })
          .onConflictDoNothing();
      else
        await tx
          .delete(t.savedHomes)
          .where(
            and(
              eq(t.savedHomes.buyerId, actor.id),
              eq(t.savedHomes.propertyId, c.propertyId),
            ),
          );
      await event(
        "profile.updated",
        "Your private profile was updated.",
        actor.id,
      );
      result = { message: "Private profile saved." };
    } else if (command.type === "submit_proposal") {
      only("buyer");
      const p = z
        .object({
          amount: money,
          entryDate: day,
          conditions: z.string().trim().max(2000),
        })
        .parse(payload);
      demand(
        Date.parse(p.entryDate + "T23:59:59Z") > Date.now(),
        "Choose a future proposed entry date.",
      );
      const [profile] = await tx
        .select()
        .from(t.profiles)
        .where(eq(t.profiles.userId, actor.id));
      demand(profile, "Complete your buyer profile.");
      const id = uid();
      const late =
        !!c.details.closing && Date.now() > Date.parse(c.details.closing.at);
      await tx.insert(t.offers).values({
        id,
        caseId: caseId,
        buyerId: actor.id,
        amount: p.amount,
        kind: "informal",
        status: "received",
        details: {
          buyerName: actor.name,
          entryDate: p.entryDate,
          chain: profile.shared ? profile.chain : "Not shared",
          readiness: profile.shared ? profile.readiness : "Not shared",
          conditions: p.conditions,
          solicitor: null,
          late,
          source: "Buyer informal proposal",
        },
      });
      await event(
        "proposal.received",
        `An informal proposal from ${actor.name} was received${late ? " after the closing deadline" : ""}.`,
        "seller",
        null,
        { offerId: id },
        true,
      );
      await event(
        "proposal.received",
        "Your informal proposal has been stored. A formal offer must come through your solicitor.",
        actor.id,
        null,
        { offerId: id },
        true,
      );
      if (late)
        await tx.insert(t.tasks).values({
          id: uid(),
          caseId: caseId,
          title: "Review late proposal",
          detail: `Proposal ${id} was received after the closing deadline and retained.`,
          owner: "Duty case team",
          severity: "Urgent",
          status: "open",
          audience: "seller",
        });
      result = { message: "Informal proposal received and recorded.", id };
    } else if (command.type === "withdraw_proposal") {
      only("buyer");
      const p = z
        .object({ id: identifier, version: z.number().int() })
        .parse(payload);
      const [o] = await tx
        .select()
        .from(t.offers)
        .where(
          and(
            eq(t.offers.id, p.id),
            eq(t.offers.buyerId, actor.id),
            eq(t.offers.caseId, caseId),
          ),
        );
      demand(o, "Proposal not found.", 404);
      demand(
        o.kind === "informal" && o.status !== "withdrawn",
        "This submission needs solicitor handling.",
      );
      demand(o.version === p.version, "This proposal changed.", 409);
      await tx
        .update(t.offers)
        .set({ status: "withdrawn", version: o.version + 1 })
        .where(eq(t.offers.id, o.id));
      await event(
        "proposal.withdrawn",
        `${actor.name} withdrew an informal proposal.`,
        "seller",
        null,
        { offerId: o.id },
        true,
      );
      result = { message: "Proposal withdrawn. Its history is retained." };
    } else if (command.type === "queue_counter") {
      only("seller");
      current();
      const p = z.object({ offerId: identifier, amount: money }).parse(payload);
      const [o] = await tx
        .select()
        .from(t.offers)
        .where(and(eq(t.offers.id, p.offerId), eq(t.offers.caseId, caseId)));
      demand(o, "Offer not found.", 404);
      const m = c.details.mandate;
      demand(
        m.enabled && m.counters,
        "Enable counter authority in the mandate first.",
      );
      demand(
        p.amount >= m.minCounter,
        "The counter is below the authorised minimum.",
      );
      demand(
        !c.details.closing,
        "Automated counters are paused while a closing date is active.",
      );
      const id = uid();
      await tx.insert(t.counters).values({
        id,
        caseId: caseId,
        offerId: o.id,
        offerVersion: o.version,
        mandateVersion: m.version,
        amount: p.amount,
        status: "queued",
      });
      await event(
        "counter.queued",
        "A commercial counter is queued for an authority check.",
      );
      result = { message: "Counter queued. No message has been sent.", id };
    } else if (command.type === "execute_counter") {
      only("seller", "operations");
      const p = z.object({ id: identifier }).parse(payload);
      const [a] = await tx
        .select()
        .from(t.counters)
        .where(and(eq(t.counters.id, p.id), eq(t.counters.caseId, caseId)));
      demand(a?.status === "queued", "This counter is not queued.", 409);
      const [o] = await tx
        .select()
        .from(t.offers)
        .where(eq(t.offers.id, a.offerId));
      const m = c.details.mandate;
      const reason = !m.enabled
        ? "Agency actions are paused."
        : !m.counters
          ? "Counter authority was revoked."
          : a.mandateVersion !== m.version
            ? "The mandate changed."
            : Date.parse(m.expiresAt) <= Date.now()
              ? "The mandate expired."
              : a.amount < m.minCounter
                ? "The amount is outside authority."
                : c.details.closing
                  ? "A closing date is active."
                  : c.details.transaction
                    ? "A preferred transaction exists."
                    : !o ||
                        o.version !== a.offerVersion ||
                        [
                          "withdrawn",
                          "preferred",
                          "declined",
                          "superseded",
                        ].includes(o.status)
                      ? "The offer changed or is no longer active."
                      : null;
      await tx
        .update(t.counters)
        .set({ status: reason ? "blocked" : "awaiting_delivery", reason })
        .where(eq(t.counters.id, a.id));
      await event(
        "counter.checked",
        reason
          ? `Counter blocked: ${reason}`
          : "Counter passed its authority check. Delivery is not connected.",
        "seller",
        null,
        { counterId: a.id },
        !reason,
      );
      result = {
        message: reason
          ? `Counter blocked: ${reason}`
          : "Authority checked. Awaiting a connected delivery service.",
      };
    } else if (command.type === "confirm_milestone") {
      only("solicitor");
      current();
      const p = z
        .object({
          stage: z.enum(["missives_concluded", "settled"]),
          evidence: z.string().trim().min(12).max(2000),
        })
        .parse(payload);
      const transaction = c.details.transaction;
      demand(transaction, "Select a preferred offer first.");
      demand(
        p.stage === "missives_concluded"
          ? transaction.stage === "preferred"
          : transaction.stage === "missives_concluded",
        "Confirm milestones in the correct order.",
      );
      const before = { ...transaction };
      transaction.stage = p.stage;
      transaction.evidence = p.evidence;
      transaction.at = new Date().toISOString();
      c.details.stage =
        p.stage === "settled" ? "Settled" : "Missives concluded";
      await updateCase();
      await event(
        "transaction.milestone",
        p.stage === "settled"
          ? "Solicitor recorded settlement evidence."
          : "Solicitor recorded concluded missives evidence.",
        "seller",
        before,
        transaction,
        true,
      );
      const [preferred] = await tx
        .select()
        .from(t.offers)
        .where(eq(t.offers.id, transaction.offerId));
      if (preferred)
        await event(
          "transaction.milestone",
          p.stage === "settled"
            ? "Your solicitor has confirmed settlement."
            : "Your solicitor has confirmed concluded missives.",
          preferred.buyerId,
          null,
          null,
          true,
        );
      result = { message: "Solicitor milestone and evidence recorded." };
    } else if (command.type === "resolve_task") {
      only("operations");
      const p = z
        .object({ id: identifier, note: z.string().trim().min(8).max(1000) })
        .parse(payload);
      const [task] = await tx
        .select()
        .from(t.tasks)
        .where(and(eq(t.tasks.id, p.id), eq(t.tasks.caseId, caseId)));
      demand(task, "Task not found.", 404);
      const [question] = await tx
        .select()
        .from(t.propertyQuestions)
        .where(eq(t.propertyQuestions.id, p.id));
      demand(
        !question,
        "Answer this question with published evidence in Direct at work so the reply reaches the person who asked.",
      );
      demand(
        task.id !== "task-portal",
        "Portal approval is an external launch gate; it cannot be completed in sample mode.",
      );
      await tx
        .update(t.tasks)
        .set({
          status: "resolved",
          detail: task.detail + "\nResolution: " + p.note,
        })
        .where(eq(t.tasks.id, p.id));
      await event("task.resolved", `${task.title} resolved: ${p.note}`);
      result = { message: "Task resolved with a recorded explanation." };
    } else {
      throw new DomainError("Unknown action.");
    }
    await tx.insert(t.commandReceipts).values({
      caseId: caseId,
      actorId: actor.id,
      key: command.idempotencyKey,
      digest,
      result,
    });
    return result;
  });
}
