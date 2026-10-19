import { createCanvas } from "@napi-rs/canvas";
import { readFile, writeFile } from "node:fs/promises";
import { demand } from "../domain/errors";
import { pdfResources } from "./pdf";
import { readReportFile, reportPath } from "./reports";

// Call only after checking report membership. Originals are immutable, so their
// raster previews can be reused without ever making the private directory public.
export async function reportPagePreview(id: string, pageNumber: number) {
  demand(
    Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= 80,
    "Invalid page.",
    404,
  );
  const cached = `${reportPath(id)}.page-${pageNumber}.png`;
  try {
    return await readFile(cached);
  } catch {
    /* Generate the first preview. */
  }
  const bytes = await renderPdfPage(await readReportFile(id), pageNumber);
  await writeFile(cached, bytes, { mode: 0o600 });
  return bytes;
}

export async function renderPdfPage(bytes: Uint8Array, pageNumber: number) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(bytes),
    ...pdfResources(),
    useSystemFonts: false,
  });
  try {
    const pdf = await task.promise;
    demand(pageNumber <= pdf.numPages, "Page not found.", 404);
    const page = await pdf.getPage(pageNumber);
    const original = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({
      scale: Math.min(1600 / original.width, 2200 / original.height, 2.5),
    });
    const canvas = createCanvas(
      Math.ceil(viewport.width),
      Math.ceil(viewport.height),
    );
    // PDF.js accepts a compatible Node canvas, although its public type uses DOM canvas.
    await page.render({
      canvas: canvas as unknown as HTMLCanvasElement,
      viewport,
    }).promise;
    return canvas.toBuffer("image/png");
  } finally {
    await task.destroy();
  }
}
