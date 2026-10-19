import { readFile } from "node:fs/promises";
import { isLocalDemo } from "@/lib/auth/session";
export async function GET() {
  if (!(await isLocalDemo())) return new Response("Not found", { status: 404 });
  return new Response(await readFile("output/pdf/example-home-report.pdf"), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="example-home-report.pdf"',
      "Cache-Control": "no-store",
    },
  });
}
