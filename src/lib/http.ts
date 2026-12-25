import { NextResponse } from "next/server";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export function badRequest(message: string) {
  return json({ error: message }, 400);
}

export function notFound(message = "Not found") {
  return json({ error: message }, 404);
}

export function serverError(error: unknown) {
  const message = error instanceof Error ? error.message : "Unexpected error";
  return json({ error: message }, 500);
}

export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  return url.origin;
}
