import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { documents, facts, cases, memberships } from "@/lib/db/schema";
import { documentUrl } from "@/lib/integrations/storage";
import { apiError, json } from "@/lib/http";
import { getActor } from "@/lib/auth/session";
import { readReportFile } from "@/lib/evidence/reports";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const db = await getDb();
    const [doc] = await db.select().from(documents).where(eq(documents.id, id));
    if (!doc) return json({ error: "Document is not available." }, 404);
    if (!doc.approvedPublic) {
      const identity = await getActor();
      if (!identity) return json({ error: "Document is not available." }, 404);
      const access = await db
        .select({ role: memberships.role })
        .from(memberships)
        .innerJoin(cases, eq(cases.id, memberships.caseId))
        .where(
          and(
            eq(cases.propertyId, doc.propertyId),
            eq(memberships.userId, identity.id),
          ),
        );
      if (
        !access.some((m) =>
          ["seller", "operations", "solicitor"].includes(m.role),
        )
      )
        return json({ error: "Document is not available." }, 404);
    }
    if (doc.storageKey?.startsWith("local:"))
      return new Response(await readReportFile(id), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="home-report.pdf"',
          "Cache-Control": "no-store",
          "X-Frame-Options": "SAMEORIGIN",
          "Content-Security-Policy": "sandbox; default-src 'none'",
        },
      });
    if (doc.storageKey)
      return Response.redirect(await documentUrl(doc.storageKey), 302);
    const passages = (
      await db.select().from(facts).where(eq(facts.propertyId, doc.propertyId))
    ).filter((f) => f.documentId === id);
    const text =
      `DIRECT — SAMPLE DOCUMENT\n${doc.name}, version ${doc.version}\nSource date: ${doc.sourceDate}\n\n${doc.description}\n\n` +
      passages
        .map(
          (f) =>
            `Page ${f.page} · ${f.label}\n${f.excerpt}\nReview: ${f.review}\n`,
        )
        .join("\n");
    return new Response(text, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `inline; filename="${id}-sample.txt"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
