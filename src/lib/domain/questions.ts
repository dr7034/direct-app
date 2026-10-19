import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Database, QueryDb } from "../db";
import { cases, tasks, propertyQuestions } from "../db/schema";
import { CASE_ID, type Actor } from "./types";
import { member } from "./access";
import { searchEvidence } from "../evidence/search";
import { deliveryForCase } from "./delivery";
export async function answerQuestion(
  db: Database,
  question: string,
  identity: Actor | null,
  caseId = CASE_ID,
) {
  const deliverInApp = deliveryForCase(caseId);
  const actor = identity ? await member(db, identity, caseId) : null;
  const result = await searchEvidence(db, question, caseId);
  if (result.answer) return { ...result, taskId: null };
  let taskId: string | null = null;
  if (actor)
    taskId = await db.transaction(async (tx) => {
      await tx.select().from(cases).where(eq(cases.id, caseId)).for("update");
      const [existing] = await tx
        .select()
        .from(propertyQuestions)
        .where(
          and(
            eq(propertyQuestions.caseId, caseId),
            eq(propertyQuestions.askedBy, actor.id),
            eq(propertyQuestions.question, question),
            eq(propertyQuestions.status, "open"),
          ),
        );
      if (existing) return existing.id;
      const id = randomUUID();
      await tx.insert(tasks).values({
        id,
        caseId: caseId,
        title: "Property question needs an answer",
        detail: question,
        owner: "Property evidence team",
        severity: "Question",
        status: "open",
        audience: actor.id,
      });
      await tx.insert(propertyQuestions).values({
        id,
        caseId: caseId,
        askedBy: actor.id,
        question,
        dueAt: new Date(Date.now() + 24 * 3600000).toISOString(),
      });
      await deliverInApp(
        tx,
        "operations",
        `question:${id}`,
        "A buyer needs a sourced answer",
        question,
        "/workspace/work",
      );
      return id;
    });
  return {
    answer:
      "The published evidence does not yet establish a reviewed answer to this question." +
      (taskId
        ? " Direct has assigned it to the property evidence team, due within 24 hours. We will deliver the answer to your inbox when it is ready."
        : " Sign in to ask the case team for an answer."),
    sources: result.sources,
    taskId,
  };
}
export async function reconcileQuestions(db: QueryDb, caseId = CASE_ID) {
  const deliverInApp = deliveryForCase(caseId);
  const open = await db
    .select()
    .from(propertyQuestions)
    .where(
      and(
        eq(propertyQuestions.caseId, caseId),
        eq(propertyQuestions.status, "open"),
      ),
    );
  let answered = 0;
  for (const question of open) {
    const result = await searchEvidence(db, question.question, caseId);
    if (!result.answer) continue;
    await db
      .update(propertyQuestions)
      .set({
        status: "answered",
        answer: result.answer,
        sources: result.sources,
        answeredAt: new Date().toISOString(),
      })
      .where(eq(propertyQuestions.id, question.id));
    await db
      .update(tasks)
      .set({ status: "resolved" })
      .where(eq(tasks.id, question.id));
    await deliverInApp(
      db,
      question.askedBy,
      `answer:${question.id}`,
      "Your property question has an answer",
      result.answer,
      "/workspace/work",
    );
    answered++;
  }
  return answered;
}
