import { requireActor } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { getJobFile } from "@/lib/domain/provider-files";
import { apiError } from "@/lib/http";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const file = await getJobFile(
      await getDb(),
      await requireActor(),
      (await params).id,
    );
    return new Response(new Uint8Array(file.bytes), {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
