import {
  getActor,
  getIdentity,
  isLocalDemo,
  switchDemoActor,
  requireSameOrigin,
} from "@/lib/auth/session";
import { DEMO_ACTORS } from "@/lib/domain/types";
import { json, apiError, body } from "@/lib/http";
export async function GET() {
  try {
    const demo = await isLocalDemo();
    return json({
      actor: await getActor(),
      identity: await getIdentity(),
      demo,
      personas: demo ? DEMO_ACTORS : [],
    });
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const { actorId } = await body(request);
    return json({ actor: await switchDemoActor(actorId) });
  } catch (e) {
    return apiError(e);
  }
}
