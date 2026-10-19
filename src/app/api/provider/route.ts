import { requireActor, isLocalDemo } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { providerSnapshot } from "@/lib/domain/providers";
import { apiError, json } from "@/lib/http";
export async function GET() {
  try {
    return json({
      ...(await providerSnapshot(await getDb(), await requireActor())),
      demo: await isLocalDemo(),
    });
  } catch (error) {
    return apiError(error);
  }
}
