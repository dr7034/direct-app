import { requireActor } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getReport } from "@/lib/evidence/reports";
import { apiError, json } from "@/lib/http";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    return json(
      await getReport(await getDb(), await requireActor(), (await params).id),
    );
  } catch (e) {
    return apiError(e);
  }
}
