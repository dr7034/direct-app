import { requireActor } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getSnapshot } from "@/lib/domain/service";
import { providerSnapshot } from "@/lib/domain/providers";
import { apiError } from "@/lib/http";
export async function GET() {
  try {
    const actor = await requireActor();
    const snapshot =
      actor.role === "provider"
        ? await providerSnapshot(await getDb(), actor)
        : await getSnapshot(await getDb(), actor);
    return new Response(
      JSON.stringify(
        { exportedAt: new Date().toISOString(), ...snapshot },
        null,
        2,
      ),
      {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition":
            'attachment; filename="direct-case-export.json"',
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (e) {
    return apiError(e);
  }
}
