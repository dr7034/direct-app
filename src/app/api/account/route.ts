import {
  getIdentity,
  requireIdentity,
  isLocalDemo,
  requireSameOrigin,
  startLocalSession,
} from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import {
  accountSnapshot,
  createLocalAccount,
  ensureAccount,
  localProfiles,
  registerRole,
  saveAccount,
  saveRegistration,
  selectAccountRole,
} from "@/lib/domain/accounts";
import { demand } from "@/lib/domain/errors";
import { apiError, body, json } from "@/lib/http";
export async function GET() {
  try {
    const demo = await isLocalDemo(),
      identity = await getIdentity();
    const db = await getDb();
    return json({
      demo,
      profile: identity ? await accountSnapshot(db, identity) : null,
      localProfiles: demo ? await localProfiles(db) : [],
    });
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const p = await body(request),
      demo = await isLocalDemo(),
      db = await getDb();
    if (p.action === "create_local") {
      demand(demo, "Use Neon sign-up to create your account.", 403);
      const account = await createLocalAccount(db, p);
      await startLocalSession(account.id);
      return json({ message: "Local profile created.", href: "/profile" });
    }
    if (p.action === "resume_local") {
      demand(demo, "Local profiles are available only on localhost.", 403);
      const saved = await localProfiles(db);
      demand(
        saved.some((a) => a.id === p.id),
        "Local profile not found.",
        404,
      );
      await startLocalSession(p.id);
      return json({ href: "/profile" });
    }
    const identity = await requireIdentity();
    await ensureAccount(db, identity);
    if (p.action === "save_account") await saveAccount(db, identity, p);
    else if (p.action === "register_role")
      await registerRole(db, identity, p, demo);
    else if (p.action === "select_role")
      return json(await selectAccountRole(db, identity, p.role));
    else if (p.action === "save_registration")
      await saveRegistration(db, identity, p);
    else demand(false, "Unknown profile action.");
    return json({
      message:
        p.action === "register_role"
          ? "Your profile is registered."
          : "Profile saved.",
    });
  } catch (e) {
    return apiError(e);
  }
}
