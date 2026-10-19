import { getNeonAuth } from "@/lib/auth/neon";
import { json } from "@/lib/http";
import type { NextRequest } from "next/server";
const configured = () =>
  !!process.env.NEON_AUTH_BASE_URL && !!process.env.NEON_AUTH_COOKIE_SECRET;
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  if (!configured())
    return json(
      { error: "Neon Auth is not configured. Use the local sample workspace." },
      503,
    );
  return getNeonAuth().handler().GET(request, context);
}
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  if (!configured())
    return json({ error: "Neon Auth is not configured." }, 503);
  return getNeonAuth().handler().POST(request, context);
}
