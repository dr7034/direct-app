import { getActor, isLocalDemo } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getSnapshot } from "@/lib/domain/service";
import { apiError, json } from "@/lib/http";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    return json({
      ...(await getSnapshot(
        await getDb(),
        new URL(request.url).searchParams.get("public") === "1"
          ? null
          : await getActor(),
      )),
      demo: await isLocalDemo(),
    });
  } catch (e) {
    return apiError(e);
  }
}
