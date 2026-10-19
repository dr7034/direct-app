import { and, asc, eq } from "drizzle-orm";
import type { QueryDb } from "./index";
import * as t from "./schema";
import type {
  CaseDetails,
  FactSource,
  PropertyDetails,
  ReportPage,
} from "../domain/types";
import { demand } from "../domain/errors";

// Domain projections keep workflow code independent of the storage layout.
export function caseColumns(details: CaseDetails) {
  return {
    stage: details.stage,
    priceType: details.priceType,
    listing: details.listing,
    portal: details.portal,
    mandateVersion: details.mandate.version,
    mandateEnabled: details.mandate.enabled,
    mandateCounters: details.mandate.counters,
    minCounter: details.mandate.minCounter,
    spendCap: details.mandate.spendCap,
    mandateExpiresAt: details.mandate.expiresAt,
    closingAt: details.closing?.at ?? null,
    closingLocalTime: details.closing?.localTime ?? null,
    closingApprovedAt: details.closing?.approvedAt ?? null,
    selectedOfferId: details.transaction?.offerId ?? null,
    transactionBuyerName: details.transaction?.buyerName ?? null,
    transactionStage: details.transaction?.stage ?? null,
    transactionAt: details.transaction?.at ?? null,
    transactionEvidence: details.transaction?.evidence ?? null,
    publishedReportId: details.publishedReportId ?? null,
    updatedAt: new Date().toISOString(),
  };
}
export async function readCase(db: QueryDb, caseId: string, lock = false) {
  const query = db.select().from(t.cases).where(eq(t.cases.id, caseId));
  const [row] = await (lock ? query.for("update") : query);
  demand(row, "This case is not available.", 404);
  const owners = await db
    .select()
    .from(t.caseOwners)
    .where(eq(t.caseOwners.caseId, caseId))
    .orderBy(asc(t.caseOwners.actorId));
  const details: CaseDetails = {
    owners: owners.map((o) => o.actorId),
    stage: row.stage,
    priceType: row.priceType,
    listing: row.listing,
    portal: row.portal,
    mandate: {
      version: row.mandateVersion,
      enabled: row.mandateEnabled,
      counters: row.mandateCounters,
      minCounter: row.minCounter,
      spendCap: row.spendCap,
      expiresAt: new Date(row.mandateExpiresAt).toISOString(),
    },
    closing: row.closingAt
      ? {
          at: new Date(row.closingAt).toISOString(),
          localTime: row.closingLocalTime!,
          approvedAt: new Date(row.closingApprovedAt!).toISOString(),
          timezone: "Europe/London",
        }
      : null,
    transaction: row.selectedOfferId
      ? {
          offerId: row.selectedOfferId,
          buyerName: row.transactionBuyerName!,
          stage: row.transactionStage!,
          at: new Date(row.transactionAt!).toISOString(),
          ...(row.transactionEvidence
            ? { evidence: row.transactionEvidence }
            : {}),
        }
      : null,
    ...(row.publishedReportId
      ? { publishedReportId: row.publishedReportId }
      : {}),
  };
  return {
    id: row.id,
    propertyId: row.propertyId,
    version: row.version,
    price: row.price,
    details,
  };
}
export type CaseRecord = Awaited<ReturnType<typeof readCase>>;
export async function saveCase(db: QueryDb, c: CaseRecord) {
  await db
    .update(t.cases)
    .set({ version: c.version, price: c.price, ...caseColumns(c.details) })
    .where(eq(t.cases.id, c.id));
}
export function propertyRecord(row: typeof t.properties.$inferSelect) {
  const { id, createdAt, updatedAt, ...fields } = row;
  const details: PropertyDetails = {
    ...fields,
    inspectionDate: fields.inspectionDate ?? "",
    reportDate: fields.reportDate ?? "",
  };
  return { id, details };
}
export function factColumns(source: FactSource) {
  return {
    documentId: source.documentId,
    documentName: source.documentName,
    sourceVersion: source.version,
    page: source.page,
    sourceDate: source.date,
    sourceKind: source.kind,
    excerpt: source.excerpt,
    originalPdf: source.originalPdf ?? false,
  };
}
export function factRecord(row: typeof t.facts.$inferSelect) {
  const {
    documentId,
    documentName,
    sourceVersion,
    page,
    sourceDate,
    sourceKind,
    excerpt,
    originalPdf,
    ...fact
  } = row;
  const source: FactSource = {
    documentId,
    documentName,
    version: sourceVersion,
    page,
    date: sourceDate,
    kind: sourceKind,
    excerpt,
    ...(originalPdf ? { originalPdf: true } : {}),
  };
  return { ...fact, source };
}
export async function readReport(db: QueryDb, caseId: string, id: string) {
  const [report] = await db
    .select()
    .from(t.reports)
    .where(and(eq(t.reports.id, id), eq(t.reports.caseId, caseId)));
  demand(report, "Report not found.", 404);
  const rows = await db
    .select()
    .from(t.reportPages)
    .where(eq(t.reportPages.reportId, id))
    .orderBy(asc(t.reportPages.number));
  const pages: ReportPage[] = rows.map(
    ({ reportId, reviewedBy, visualNote, ...p }) => ({
      ...p,
      ...(reviewedBy !== null ? { reviewedBy } : {}),
      ...(visualNote !== null ? { visualNote } : {}),
    }),
  );
  return { ...report, pages };
}
export async function readBuyerProfile(
  db: QueryDb,
  buyerId: string,
  propertyId: string,
) {
  const [profile] = await db
    .select()
    .from(t.profiles)
    .where(eq(t.profiles.userId, buyerId));
  if (!profile) return null;
  const [saved] = await db
    .select()
    .from(t.savedHomes)
    .where(
      and(
        eq(t.savedHomes.buyerId, buyerId),
        eq(t.savedHomes.propertyId, propertyId),
      ),
    );
  return { ...profile, saved: !!saved };
}
