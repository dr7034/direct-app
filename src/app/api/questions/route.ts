import { z } from "zod";
import { getActor, requireSameOrigin, isLocalDemo } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { answerQuestion } from "@/lib/domain/questions";
import { apiError, json, body } from "@/lib/http";
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const { question } = z
      .object({ question: z.string().trim().min(3).max(1000) })
      .parse(await body(request));
    const actor = (await isLocalDemo()) ? await getActor() : null;
    return json(await answerQuestion(await getDb(), question, actor));
  } catch (e) {
    return apiError(e);
  }
}
