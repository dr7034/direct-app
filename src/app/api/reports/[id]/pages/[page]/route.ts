import { requireActor } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getReport } from "@/lib/evidence/reports";
import { reportPagePreview } from "@/lib/evidence/preview";
import { apiError } from "@/lib/http";
export const runtime = "nodejs";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; page: string }> },
) {
  try {
    const { id, page } = await params;
    await getReport(await getDb(), await requireActor(), id);
    return new Response(
      new Uint8Array(await reportPagePreview(id, Number(page))),
      {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  } catch (error) {
    return apiError(error);
  }
}
