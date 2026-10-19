import {
  requireActor,
  requireSameOrigin,
  isLocalDemo,
} from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { listReports, uploadReport } from "@/lib/evidence/reports";
import { apiError, json } from "@/lib/http";
import { demand } from "@/lib/domain/errors";
export const runtime = "nodejs";
export async function GET() {
  try {
    return json(await listReports(await getDb(), await requireActor()));
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const actor = await requireActor();
    demand(
      await isLocalDemo(),
      "PDF uploads are enabled only in the local workspace until production storage and scanning are connected.",
      503,
    );
    const sourceDate = request.headers.get("x-report-date") ?? "";
    demand(
      /^\d{4}-\d{2}-\d{2}$/.test(sourceDate) &&
        Number.isFinite(Date.parse(sourceDate)),
      "Enter the report date.",
    );
    const filename = decodeURIComponent(
      request.headers.get("x-filename") ?? "Home Report.pdf",
    );
    const reader = request.body?.getReader();
    demand(reader, "Select a PDF to upload.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 10 * 1024 * 1024) {
        await reader.cancel();
        demand(false, "Upload a PDF smaller than 10 MB.", 413);
      }
      chunks.push(value);
    }
    const file = new File([Buffer.concat(chunks)], filename, {
      type: "application/pdf",
    });
    return json(await uploadReport(await getDb(), actor, file, sourceDate));
  } catch (e) {
    return apiError(e);
  }
}
