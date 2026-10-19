import { readReport } from "../db/records";
import { and, eq, desc } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import type { Database, QueryDb } from "../db";
import * as t from "../db/schema";
import { member } from "../domain/access";
import { demand } from "../domain/errors";
import { CASE_ID, type Actor } from "../domain/types";
import { parseReportPdf, type ParsedReport } from "./pdf";
import { deliveryForCase } from "../domain/delivery";
export function reportPath(id: string) {
  demand(/^[a-f0-9-]{36}$/.test(id), "Invalid document identifier.");
  return path.join(process.cwd(), ".data", "reports", `${id}.pdf`);
}
export const readReportFile = (id: string) => readFile(reportPath(id));
export async function storeParsedReport(
  db: Database,
  identity: Actor,
  input: {
    id: string;
    originalName: string;
    sourceDate: string;
    parsed: ParsedReport;
  },
  caseId = CASE_ID,
) {
  const deliverInApp = deliveryForCase(caseId);
  return db.transaction(async (tx) => {
    const [c] = await tx
      .select()
      .from(t.cases)
      .where(eq(t.cases.id, caseId))
      .for("update");
    const actor = await member(tx, identity, caseId);
    demand(
      ["seller", "operations"].includes(actor.role),
      "Only an owner or the case team can upload reports.",
      403,
    );
    const [existing] = await tx
      .select()
      .from(t.reports)
      .where(
        and(
          eq(t.reports.caseId, caseId),
          eq(t.reports.checksum, input.parsed.checksum),
        ),
      );
    if (existing) return { id: existing.id, duplicate: true };
    const { id, originalName, sourceDate, parsed } = input;
    const [property] = await tx
      .select()
      .from(t.properties)
      .where(eq(t.properties.id, c.propertyId));
    const addressText = (value: string) =>
      value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    const addressKey = ` ${addressText(property.address)} `;
    const matchesProperty = parsed.pages.some((page) =>
      ` ${addressText(page.text)} `.includes(addressKey),
    );
    if (!matchesProperty)
      parsed.warnings.push(
        `Property mismatch: this report has not been matched to ${property.address}. It is available for private extraction review only; publication is blocked.`,
      );
    await tx.insert(t.documents).values({
      id,
      propertyId: c.propertyId,
      name: originalName,
      version: 1,
      sourceDate,
      description:
        "Uploaded Home Report. Original PDF retained with page references.",
      storageKey: `local:${id}`,
      approvedPublic: false,
    });
    await tx.insert(t.reports).values({
      id,
      caseId: caseId,
      checksum: parsed.checksum,
      originalName,
      uploadedBy: actor.id,
      status: parsed.needsOcr ? "needs_ocr" : "in_review",
      propertyId: c.propertyId,
      warnings: parsed.warnings,
    });
    await tx
      .insert(t.reportPages)
      .values(parsed.pages.map((page) => ({ ...page, reportId: id })));
    if (parsed.findings.length)
      await tx.insert(t.reportFindings).values(
        parsed.findings.map((f) => ({
          ...f,
          id: randomUUID(),
          reportId: id,
        })),
      );
    await tx.insert(t.events).values({
      id: randomUUID(),
      caseId: caseId,
      actorId: actor.id,
      actorName: actor.name,
      type: "report.uploaded",
      detail: `${originalName}: ${parsed.pages.length} pages extracted; review required.`,
      audience: "seller",
      mandateVersion: c.mandateVersion,
      correlationId: id,
    });
    await deliverInApp(
      tx,
      "operations",
      `report:${id}`,
      "Home Report ready to review",
      `${originalName}: check ${parsed.pages.length} pages and ${parsed.findings.length} candidate findings.`,
      "/workspace/reports",
    );
    return { id, duplicate: false };
  });
}
export async function uploadReport(
  db: Database,
  actor: Actor,
  file: File,
  sourceDate: string,
  caseId = CASE_ID,
) {
  const verified = await member(db, actor, caseId);
  demand(
    ["seller", "operations"].includes(verified.role),
    "Only an owner or the case team can upload reports.",
    403,
  );
  demand(
    file.size <= 10 * 1024 * 1024,
    "Upload a PDF smaller than 10 MB.",
    413,
  );
  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = await parseReportPdf(bytes);
  const id = randomUUID();
  await mkdir(path.dirname(reportPath(id)), { recursive: true });
  await writeFile(reportPath(id), bytes, { flag: "wx", mode: 0o600 });
  try {
    const result = await storeParsedReport(
      db,
      verified,
      {
        id,
        originalName: file.name.replace(/[\r\n<>]/g, "").slice(0, 180),
        sourceDate,
        parsed,
      },
      caseId,
    );
    if (result.duplicate) await unlink(reportPath(id));
    return result;
  } catch (error) {
    await unlink(reportPath(id)).catch(() => undefined);
    throw error;
  }
}
export async function getReport(
  db: QueryDb,
  actor: Actor,
  id: string,
  caseId = CASE_ID,
) {
  const verified = await member(db, actor, caseId);
  demand(
    ["seller", "operations", "solicitor"].includes(verified.role),
    "Report review is restricted to the case team and owners.",
    403,
  );
  const report = await readReport(db, caseId, id);
  demand(report, "Report not found.", 404);
  const findings = await db
    .select()
    .from(t.reportFindings)
    .where(eq(t.reportFindings.reportId, id))
    .orderBy(t.reportFindings.page);
  findings.sort(
    (a, b) =>
      a.page - b.page ||
      (report.pages
        .find((p) => p.number === a.page)
        ?.text.replace(/\s+/g, " ")
        .indexOf(a.excerpt.replace(/\s+/g, " ")) ?? 0) -
        (report.pages
          .find((p) => p.number === b.page)
          ?.text.replace(/\s+/g, " ")
          .indexOf(b.excerpt.replace(/\s+/g, " ")) ?? 0),
  );
  return { ...report, findings };
}
export async function listReports(db: QueryDb, actor: Actor, caseId = CASE_ID) {
  const verified = await member(db, actor, caseId);
  demand(
    ["seller", "operations", "solicitor"].includes(verified.role),
    "Report review is restricted to the case team and owners.",
    403,
  );
  return db
    .select({
      id: t.reports.id,
      originalName: t.reports.originalName,
      status: t.reports.status,
      version: t.reports.version,
      createdAt: t.reports.createdAt,
      publishedAt: t.reports.publishedAt,
    })
    .from(t.reports)
    .where(eq(t.reports.caseId, caseId))
    .orderBy(desc(t.reports.createdAt));
}
