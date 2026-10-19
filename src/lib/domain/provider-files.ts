import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import type { Database, QueryDb } from "../db";
import * as t from "../db/schema";
import { member } from "./access";
import { demand } from "./errors";
import { CASE_ID, type Actor } from "./types";
const filePath = (id: string) => {
  demand(/^[0-9a-f-]{36}$/.test(id), "File not found.", 404);
  return path.join(process.cwd(), ".data", "provider-files", id);
};
async function uploadAccess(
  db: QueryDb,
  identity: Actor,
  orderId: string,
  caseId = CASE_ID,
) {
  const actor = await member(db, identity, caseId);
  demand(
    actor.role === "provider",
    "Only the assigned provider can upload deliverables.",
    403,
  );
  const [row] = await db
    .select({
      job: t.serviceJobs,
      provider: t.providers,
      status: t.orders.status,
    })
    .from(t.serviceJobs)
    .innerJoin(t.providers, eq(t.providers.id, t.serviceJobs.providerId))
    .innerJoin(t.orders, eq(t.orders.id, t.serviceJobs.orderId))
    .where(
      and(eq(t.serviceJobs.orderId, orderId), eq(t.serviceJobs.caseId, caseId)),
    );
  demand(row && row.provider.userId === actor.id, "Job not found.", 404);
  demand(
    row.provider.status === "approved" &&
      Date.parse(row.provider.details.insuranceExpiry + "T23:59:59Z") >
        Date.now(),
    "Provider approval and current insurance are required before uploading.",
  );
  demand(
    ["scheduled", "revision_requested"].includes(row.status) &&
      !row.job.details.cancellation &&
      !row.job.details.change,
    "Files can be uploaded once the appointment is confirmed and no changes are awaiting approval.",
  );
  return actor;
}
export const checkJobUpload = uploadAccess;
export async function saveJobFile(
  db: Database,
  identity: Actor,
  orderId: string,
  name: string,
  bytes: Uint8Array,
  caseId = CASE_ID,
) {
  demand(
    bytes.length > 0 && bytes.length <= 15 * 1024 * 1024,
    "Choose a file up to 15 MB.",
    413,
  );
  const b = Buffer.from(bytes);
  const mimeType =
    b.subarray(0, 5).toString() === "%PDF-"
      ? "application/pdf"
      : b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        ? "image/png"
        : b[0] === 255 && b[1] === 216 && b[2] === 255
          ? "image/jpeg"
          : null;
  demand(mimeType, "Upload a PDF, PNG or JPEG file.");
  await uploadAccess(db, identity, orderId, caseId);
  const id = randomUUID(),
    target = filePath(id);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes, { flag: "wx", mode: 0o600 });
  try {
    await db.transaction(async (tx) => {
      await tx
        .select()
        .from(t.cases)
        .where(eq(t.cases.id, caseId))
        .for("update");
      const actor = await uploadAccess(tx, identity, orderId, caseId);
      const existing = await tx
        .select({ id: t.jobFiles.id })
        .from(t.jobFiles)
        .where(eq(t.jobFiles.orderId, orderId));
      demand(
        existing.length < 50,
        "This job already has 50 files. Ask the case team to review the delivery.",
      );
      await tx.insert(t.jobFiles).values({
        id,
        orderId,
        uploadedBy: actor.id,
        name:
          path
            .basename(name)
            .replace(/[\r\n<>]/g, "")
            .slice(0, 180) || "Deliverable",
        mimeType,
        size: bytes.length,
      });
    });
    return { id };
  } catch (error) {
    await unlink(target).catch(() => undefined);
    throw error;
  }
}
export async function getJobFile(
  db: QueryDb,
  identity: Actor,
  id: string,
  caseId = CASE_ID,
) {
  const actor = await member(db, identity, caseId);
  const [row] = await db
    .select({ file: t.jobFiles, job: t.serviceJobs, provider: t.providers })
    .from(t.jobFiles)
    .innerJoin(t.serviceJobs, eq(t.serviceJobs.orderId, t.jobFiles.orderId))
    .innerJoin(t.providers, eq(t.providers.id, t.serviceJobs.providerId))
    .where(and(eq(t.jobFiles.id, id), eq(t.serviceJobs.caseId, caseId)));
  demand(row, "File not found.", 404);
  const assigned =
    actor.role === "provider" && row.provider.userId === actor.id;
  const shared =
    ["seller", "operations"].includes(actor.role) &&
    row.job.details.deliveries.some((d) => d.fileIds.includes(id));
  demand(assigned || shared, "File not found.", 404);
  return { ...row.file, bytes: await readFile(filePath(id)) };
}
