import { caseColumns, factColumns } from "./records";
import { eq, and, isNull } from "drizzle-orm";
import type { Database, QueryDb } from "./index";
import { deliverInApp } from "../domain/delivery";
import { seedAccount } from "../domain/accounts";
import * as t from "./schema";
import fixture from "./demo-fixture.json";
import {
  CASE_ID,
  DEMO_ACTORS,
  type CaseDetails,
  type PropertyDetails,
  type FactSource,
} from "../domain/types";
export async function seedDemo(db: Database) {
  await db.transaction(async (tx) => {
    for (const actor of DEMO_ACTORS)
      await seedAccount(
        tx,
        actor,
        actor.role === "seller"
          ? {
              address: fixture.property[0].address,
              postcode: fixture.property[0].postcode,
              propertyType: "Flat",
              relationship: "Joint owner",
              sellingWhen: "As soon as possible",
              notes: "Fictional sample property.",
            }
          : actor.role === "buyer"
            ? {
                locations: "Edinburgh",
                bedrooms: 2,
                movingWhen: "Within 3 months",
              }
            : {},
      );
    const existing = await tx
      .select()
      .from(t.cases)
      .where(eq(t.cases.id, CASE_ID));
    if (existing.length) {
      await tx
        .insert(t.memberships)
        .values(
          DEMO_ACTORS.map((a) => ({
            caseId: CASE_ID,
            userId: a.id,
            role: a.role,
            name: a.name,
          })),
        )
        .onConflictDoNothing();
      await tx
        .insert(t.profiles)
        .values({
          userId: "household-evans",
          maxBudget: 42000000,
          privateNotes: "",
          chain: "No chain",
          funding: "Mortgage",
          readiness: "Funding checks in progress",
          readinessDate: new Date().toISOString().slice(0, 10),
          shared: false,
        })
        .onConflictDoNothing();
      await seedProviders(tx);
      return;
    }
    const p = fixture.property[0];
    await tx.insert(t.properties).values(p);
    const c = fixture.case[0];
    const details: CaseDetails = {
      owners: c.owners,
      stage: c.stage,
      priceType: c.priceType,
      listing: c.listing,
      portal: c.portal,
      mandate: {
        ...c.mandate,
        expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
      },
      closing: null,
      transaction: null,
    };
    await tx.insert(t.cases).values({
      id: CASE_ID,
      propertyId: p.id,
      version: 1,
      price: c.price,
      ...caseColumns(details),
    });
    await tx.insert(t.memberships).values(
      DEMO_ACTORS.map((a) => ({
        caseId: CASE_ID,
        userId: a.id,
        role: a.role,
        name: a.name,
      })),
    );
    await tx
      .insert(t.caseOwners)
      .values(c.owners.map((actorId) => ({ caseId: CASE_ID, actorId })));
    await tx.insert(t.documents).values(
      fixture.documents.map((d) => ({
        id: d.id,
        propertyId: p.id,
        name: d.name,
        version: d.version,
        sourceDate: d.date,
        description: d.description,
        approvedPublic: true,
      })),
    );
    await tx.insert(t.facts).values(
      fixture.facts.map((f) => {
        const d = fixture.documents.find((d) => d.id === f.docId)!;
        return {
          id: f.id,
          propertyId: p.id,
          label: f.label,
          value: f.value,
          group: f.group,
          status: f.status,
          review: f.review,
          version: f.version,
          reviewedBy: f.reviewedBy,
          ...factColumns({
            documentId: d.id,
            documentName: d.name,
            version: d.version,
            page: f.page,
            date: d.date,
            kind: d.kind,
            excerpt: f.excerpt,
          } as FactSource),
        };
      }),
    );
    await tx
      .insert(t.profiles)
      .values(
        fixture.profiles.map(({ id, name, saved, ...p }) => ({
          userId: id,
          ...p,
        })),
      );
    await tx.insert(t.profiles).values({
      userId: "household-evans",
      maxBudget: 42000000,
      privateNotes: "",
      chain: "No chain",
      funding: "Mortgage",
      readiness: "Funding checks in progress",
      readinessDate: new Date().toISOString().slice(0, 10),
      shared: false,
    });
    await tx
      .insert(t.savedHomes)
      .values([
        ...fixture.profiles
          .filter((p) => p.saved)
          .map((p) => ({ buyerId: p.id, propertyId: fixture.property[0].id })),
        { buyerId: "household-evans", propertyId: fixture.property[0].id },
      ])
      .onConflictDoNothing();
    const start = new Date();
    start.setUTCDate(start.getUTCDate() + 1);
    start.setUTCHours(9, 0, 0, 0);
    await tx.insert(t.slots).values(
      fixture.slots.map((s, i) => ({
        id: s.id,
        caseId: CASE_ID,
        start: new Date(
          start.getTime() + Math.floor(i / 3) * 86400000 + (i % 3) * 3600000,
        ).toISOString(),
        duration: s.duration,
        host: s.host,
        active: true,
      })),
    );
    await tx
      .insert(t.bookings)
      .values(fixture.bookings.map((b) => ({ ...b, caseId: CASE_ID })));
    await tx.insert(t.offers).values(
      fixture.offers.map(
        ({
          id,
          buyerId,
          amount,
          kind,
          status,
          version,
          receivedAt,
          ...details
        }) => ({
          id,
          caseId: CASE_ID,
          buyerId,
          amount,
          kind,
          status,
          version,
          receivedAt,
          details,
        }),
      ),
    );
    await tx.insert(t.quotes).values(
      fixture.quotes.map(({ id, provider, service, amount, ...details }) => ({
        id,
        caseId: CASE_ID,
        provider,
        service,
        amount,
        details,
      })),
    );
    await tx
      .insert(t.orders)
      .values(fixture.orders.map((o) => ({ ...o, caseId: CASE_ID })));
    await tx
      .insert(t.tasks)
      .values(
        fixture.tasks.map(({ due, ...task }) => ({ ...task, caseId: CASE_ID })),
      );
    await tx.insert(t.events).values([
      {
        id: "event-1",
        caseId: CASE_ID,
        actorId: "operations",
        actorName: "Case team",
        type: "evidence.updated",
        detail:
          "Two updated property facts need review before the listing update can be approved.",
        audience: "seller",
        mandateVersion: 1,
        correlationId: "sample",
      },
      {
        id: "event-2",
        caseId: CASE_ID,
        actorId: "operations",
        actorName: "Case team",
        type: "offer.received",
        detail: "A sample formal offer for £402,000 is ready for comparison.",
        audience: "seller",
        mandateVersion: 1,
        correlationId: "sample",
      },
      {
        id: "event-3",
        caseId: CASE_ID,
        actorId: "operations",
        actorName: "Case team",
        type: "report.ready",
        detail: "The Home Report source passages are available to buyers.",
        audience: "seller",
        mandateVersion: 1,
        correlationId: "sample",
      },
    ]);
    await seedProviders(tx);
  });
}

async function seedProviders(tx: QueryDb) {
  for (const actor of DEMO_ACTORS.filter((a) => a.role === "provider")) {
    await tx
      .insert(t.providers)
      .values({
        id: actor.id,
        userId: actor.id,
        name: actor.name,
        status: actor.id === "provider-new" ? "draft" : "approved",
        details: {
          description:
            actor.id === "provider-new"
              ? ""
              : "Property photography and measured floorplans for Edinburgh homes.",
          coverage: "Edinburgh and the Lothians",
          contactEmail: "studio@example.invalid",
          credentialReference:
            actor.id === "provider-new"
              ? ""
              : "SAMPLE-PI-2026 — fictional insurance evidence",
          insuranceExpiry: new Date(Date.now() + 365 * 86400000)
            .toISOString()
            .slice(0, 10),
        },
        reviewNote:
          actor.id === "provider-new"
            ? ""
            : "Fictional provider approved for local workflow testing only.",
        reviewedBy: actor.id === "provider-new" ? null : "Sample case team",
      })
      .onConflictDoNothing();
    await tx
      .update(t.quotes)
      .set({ providerId: actor.id })
      .where(
        and(eq(t.quotes.provider, actor.name), isNull(t.quotes.providerId)),
      );
  }
  const existingOrders = await tx
    .select()
    .from(t.orders)
    .where(eq(t.orders.caseId, CASE_ID));
  for (const order of existingOrders) {
    if (!order.quoteId || order.status !== "authorised") continue;
    const [quote] = await tx
      .select()
      .from(t.quotes)
      .where(eq(t.quotes.id, order.quoteId));
    if (!quote?.providerId) continue;
    await tx
      .update(t.orders)
      .set({ providerId: quote.providerId })
      .where(eq(t.orders.id, order.id));
    const inserted = await tx
      .insert(t.serviceJobs)
      .values({
        orderId: order.id,
        providerId: quote.providerId,
        caseId: CASE_ID,
        details: { terms: quote.details, deliveries: [] },
      })
      .onConflictDoNothing()
      .returning();
    if (inserted.length)
      await deliverInApp(
        tx,
        quote.providerId,
        `job:${order.id}:requested`,
        "New work request",
        `${order.service} authorised for ${order.amount / 100} GBP. Review the brief and accept or decline.`,
        "/provider",
      );
  }
}
