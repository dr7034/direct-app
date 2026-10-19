import { createHash } from "node:crypto";
import path from "node:path";
import { DomainError, demand } from "../domain/errors";
import type { ReportPage } from "../domain/types";
export type ExtractedFinding = {
  page: number;
  label: string;
  value: string;
  group: string;
  excerpt: string;
  adverse: boolean;
  limitation: boolean;
};
export type ParsedReport = {
  checksum: string;
  pages: ReportPage[];
  findings: ExtractedFinding[];
  warnings: string[];
  needsOcr: boolean;
};
export const pdfResources = () => ({
  standardFontDataUrl:
    path.join(process.cwd(), "node_modules/pdfjs-dist/standard_fonts") +
    path.sep,
  cMapUrl: path.join(process.cwd(), "node_modules/pdfjs-dist/cmaps") + path.sep,
  cMapPacked: true,
  wasmUrl: path.join(process.cwd(), "node_modules/pdfjs-dist/wasm") + path.sep,
});
export function readingOrder(
  items: Array<{ str: string; transform: number[]; height: number }>,
) {
  const rows: Array<{
    y: number;
    height: number;
    items: Array<{ x: number; text: string }>;
  }> = [];
  for (const item of items) {
    if (!item.str.trim()) continue;
    const y = item.transform[5],
      x = item.transform[4];
    let row = rows.find((r) => Math.abs(r.y - y) < 3);
    if (!row) {
      row = { y, height: item.height || 12, items: [] };
      rows.push(row);
    }
    row.items.push({ x, text: item.str });
    row.height = Math.max(row.height, item.height || 12);
  }
  rows.sort((a, b) => b.y - a.y);
  let text = "";
  rows.forEach((row, i) => {
    if (i)
      text +=
        rows[i - 1].y - row.y > Math.max(row.height, rows[i - 1].height) * 1.7
          ? "\n\n"
          : "\n";
    text += row.items
      .sort((a, b) => a.x - b.x)
      .map((i) => i.text)
      .join(" ");
  });
  return text.trim();
}
const topics: [RegExp, string, string][] = [
  [/reinstatement|rebuilding cost/i, "Reinstatement cost", "Valuation"],
  [/market value|market valuation/i, "Market valuation", "Valuation"],
  [/roof|rainwater|slates|flashings/i, "Roof and rainwater goods", "Condition"],
  [/damp|moisture|rot\b/i, "Dampness and timber", "Condition"],
  [/energy|\bepc\b/i, "Energy performance", "Energy"],
  [/floor area|square metres|\bm²/i, "Floor area", "Accommodation"],
  [
    /shared|common repair|title|liabilit/i,
    "Shared responsibilities",
    "Ownership",
  ],
  [/heating|boiler/i, "Heating", "Services"],
  [/garden/i, "Garden", "Outside space"],
  [/cellar|underfloor/i, "Underfloor space", "Condition"],
];
export function extractFindings(pages: ReportPage[]): ExtractedFinding[] {
  const findings: ExtractedFinding[] = [];
  let terms = false;
  for (const page of pages) {
    if (/TERMS AND CONDITIONS/.test(page.text)) terms = true;
    if (
      /INFORMATION AND SCOPE OF INSPECTION|PROPERTY DESCRIPTION/i.test(
        page.text,
      )
    )
      terms = false;
    if (terms) continue;
    // Keep full source passages, including negatives and inspection limitations.
    // These are review candidates, never automatically accepted assertions.
    const rawBlocks = page.text
      .split(/\n\s*\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const blocks: string[] = [];
    for (let i = 0; i < rawBlocks.length; i++) {
      let block = rawBlocks[i];
      if (
        /FICTIONAL TEST DOCUMENT|Sample facts for software testing|Report date:.*Inspection date:/is.test(
          block,
        )
      )
        continue;
      if (
        block.length < 110 &&
        !/[.!?]$/.test(block) &&
        (!/\d/.test(block) || /category/i.test(block)) &&
        i + 1 < rawBlocks.length
      )
        block += "\n" + rawBlocks[++i];
      if (
        block.length > 45 ||
        (block.length > 20 &&
          /\d/.test(block) &&
          topics.some(([pattern]) => pattern.test(block)))
      )
        blocks.push(block);
    }
    const evidenceBlocks = blocks.flatMap((block) =>
      /Market value[\s\S]*Insurance reinstatement/i.test(block)
        ? block.split(
            /\n(?=(?:Market value|Insurance reinstatement|Retention required))/i,
          )
        : [block],
    );
    for (const block of evidenceBlocks) {
      const chunks = block.match(/[\s\S]{1,1400}(?:\s|$)/g) ?? [block];
      for (const raw of chunks) {
        const excerpt = raw.trim();
        if (excerpt.length < 20) continue;
        const heading = excerpt.split("\n")[0];
        const topic =
          topics.find(([pattern]) => pattern.test(heading)) ??
          topics.find(([pattern]) => pattern.test(excerpt));
        const label =
          topic?.[1] ??
          (heading.length < 90 ? heading : `Page ${page.number} finding`);
        findings.push({
          page: page.number,
          label,
          value: excerpt.replace(/\s+/g, " "),
          group: topic?.[2] ?? "Report evidence",
          excerpt,
          adverse:
            /category\s*:?\s*[23]|urgent|repairs? (?:are |is )?(?:advised|required)|further investigation|damage|damp staining|rot\b|asbestos|crack|worn|removed|end of (?:their|its) life|gaps/i.test(
              excerpt,
            ),
          limitation:
            /not inspect|not access|limited|unknown|not establish|not estimated|no .*estimated|ground level|confirmation|could not/i.test(
              excerpt,
            ),
        });
      }
    }
  }
  return findings;
}
export async function parseReportPdf(bytes: Uint8Array): Promise<ParsedReport> {
  demand(
    bytes.byteLength > 20 && bytes.byteLength <= 10 * 1024 * 1024,
    "Upload a PDF smaller than 10 MB.",
    413,
  );
  demand(
    Buffer.from(bytes.subarray(0, 5)).toString() === "%PDF-",
    "This file is not a PDF.",
  );
  const checksum = createHash("sha256").update(bytes).digest("hex");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({
    data: new Uint8Array(bytes),
    ...pdfResources(),
    disableFontFace: true,
    useSystemFonts: false,
    stopAtErrors: true,
  });
  try {
    const pdf = await task.promise;
    demand(pdf.numPages <= 80, "This review supports reports up to 80 pages.");
    const pages: ReportPage[] = [];
    let total = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      let text = readingOrder(
        content.items.filter(
          (item): item is Extract<typeof item, { str: string }> =>
            "str" in item,
        ),
      );
      text = text
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      total += text.length;
      demand(
        total <= 600000,
        "The report contains too much text for this review.",
      );
      pages.push({ number: n, text, reviewed: false });
      page.cleanup();
    }
    const blank = pages.filter((p) => p.text.length < 45).map((p) => p.number);
    const findings = extractFindings(pages);
    demand(
      findings.length <= 1000,
      "This report needs manual preparation: more than 1,000 source passages were found.",
    );
    return {
      checksum,
      pages,
      findings,
      needsOcr: blank.length > 0,
      warnings: [
        ...(blank.length
          ? [
              `Pages ${blank.join(", ")} have insufficient readable text. The case team must inspect the original: scanned text needs an OCR copy; a cover or photograph can be documented as containing no material text.`,
            ]
          : []),
        "Extraction proposes verbatim passages. Check every page for missed findings, personal information and limitations before publication.",
      ],
    };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError(
      "This PDF could not be read. Remove password protection or upload a valid searchable PDF.",
    );
  } finally {
    await task.destroy();
  }
}
