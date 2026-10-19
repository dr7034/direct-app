import {
  requireActor,
  requireSameOrigin,
  isLocalDemo,
} from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { executeCommand, DomainError } from "@/lib/domain/service";
import { apiError, json, body } from "@/lib/http";
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const actor = await requireActor();
    const input = await body(request);
    // Live agency actions need verified authority and MFA, which Neon Auth has not yet supplied.
    if (!(await isLocalDemo()))
      throw new DomainError(
        "Live agency actions are not enabled. Verified authority and staff MFA are required before launch.",
        503,
      );
    return json(await executeCommand(await getDb(), actor, input));
  } catch (e) {
    return apiError(e);
  }
}
