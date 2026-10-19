import {
  requireActor,
  requireSameOrigin,
  isLocalDemo,
} from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { checkJobUpload, saveJobFile } from "@/lib/domain/provider-files";
import { demand } from "@/lib/domain/errors";
import { apiError, json } from "@/lib/http";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const actor = await requireActor();
    demand(
      await isLocalDemo(),
      "File uploads need production storage and scanning before live use.",
      503,
    );
    const orderId = request.headers.get("x-job-id") ?? "",
      db = await getDb();
    await checkJobUpload(db, actor, orderId);
    const reader = request.body?.getReader();
    demand(reader, "Choose a file.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 15 * 1024 * 1024) {
        await reader.cancel();
        demand(false, "Choose a file up to 15 MB.", 413);
      }
      chunks.push(value);
    }
    return json(
      await saveJobFile(
        db,
        actor,
        orderId,
        decodeURIComponent(request.headers.get("x-filename") ?? "Deliverable"),
        Buffer.concat(chunks),
      ),
    );
  } catch (error) {
    return apiError(error);
  }
}
