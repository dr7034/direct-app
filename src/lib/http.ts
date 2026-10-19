import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DomainError } from "./domain/service";
export const json = (value: unknown, status = 200) =>
  NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
export function apiError(error: unknown) {
  if (error instanceof DomainError)
    return json({ error: error.message }, error.status);
  if (error instanceof ZodError)
    return json(
      { error: error.issues[0]?.message ?? "Check the submitted values." },
      400,
    );
  // Do not expose queries, connection strings or private input in logs or HTTP responses.
  console.error(
    "Direct request failed:",
    error instanceof Error ? error.name : "UnknownError",
  );
  return json(
    {
      error:
        "The request could not be completed. Try again or check the local setup.",
    },
    500,
  );
}
export async function body(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 16000)
    throw new DomainError("This request is too large.", 413);
  const value = await request.text();
  if (value.length > 16000)
    throw new DomainError("This request is too large.", 413);
  try {
    return JSON.parse(value);
  } catch {
    throw new DomainError("Invalid JSON request.");
  }
}
