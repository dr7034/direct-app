import { factRecord } from "../db/records";
import { eq } from "drizzle-orm";
import type { QueryDb } from "../db";
import { cases, facts } from "../db/schema";
import { CASE_ID } from "../domain/types";
const stop = new Set(
  "a an and are as at be by can could did do does for from has have how i in is it me my of on or please property report say tell that the their there this to was were what when which with would you your about".split(
    " ",
  ),
);
const synonyms: Record<string, string[]> = {
  roof: ["roof", "slate", "flashing", "rainwater"],
  repair: ["repair", "defect", "category"],
  energy: ["energy", "epc", "rating"],
  insurance: ["insurance", "reinstatement", "rebuild"],
  worth: ["valuation", "market"],
  size: ["area", "floor", "metres"],
  shared: ["shared", "common", "liability"],
  boiler: ["boiler", "heating"],
  damp: ["damp", "moisture"],
  cost: ["cost", "price", "valuation"],
};
function tokens(value: string) {
  return (
    value
      .toLowerCase()
      .match(/[a-z0-9]{3,}/g)
      ?.filter((t) => !stop.has(t))
      .map((t) => t.replace(/(ings|ing|s)$/, "")) ?? []
  );
}
export async function activeFacts(db: QueryDb, caseId = CASE_ID) {
  const [c] = await db.select().from(cases).where(eq(cases.id, caseId));
  const all = await db
    .select()
    .from(facts)
    .where(eq(facts.propertyId, c.propertyId));
  return all
    .map(factRecord)
    .filter(
      (f) =>
        !c.publishedReportId || f.source.documentId === c.publishedReportId,
    );
}
export async function searchEvidence(
  db: QueryDb,
  question: string,
  caseId = CASE_ID,
) {
  const all = await activeFacts(db, caseId);
  const input = tokens(question);
  const query = new Set(input.flatMap((t) => synonyms[t] ?? [t]));
  if (!query.size) return { answer: null, sources: [] };
  const ranked = all
    .map((f) => {
      const title = new Set(tokens(f.label));
      const words = new Set(tokens(`${f.value} ${f.source.excerpt}`));
      const matched = [...query].filter((q) => words.has(q) || title.has(q));
      return {
        f,
        score: matched.reduce((n, q) => n + (title.has(q) ? 3 : 1), 0),
        matched: matched.length,
      };
    })
    .filter((r) => r.score >= 2 || (r.matched >= 1 && input.length <= 2))
    .sort((a, b) => b.score - a.score);
  const best = ranked.slice(0, 5);
  // A pending finding on the same topic must not be hidden by a related approved one.
  if (!best.length || best.some((r) => r.f.review !== "approved"))
    return {
      answer: null,
      sources: best.map(({ f }) => ({ id: f.id, label: f.label, ...f.source })),
    };
  return {
    answer: best
      .map(
        ({ f }) =>
          `${f.label}: ${f.value}${f.value === f.source.excerpt.replace(/\s+/g, " ") ? "" : `\n${f.source.excerpt}`}`,
      )
      .join("\n\n"),
    sources: best.map(({ f }) => ({ id: f.id, label: f.label, ...f.source })),
  };
}
