import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { ensureReady, sql } from "@/lib/db";
import { gmailAuthUrl, gmailOAuthConfigured, resolveRedirectUri } from "@/lib/gmail";
import { json, requestOrigin } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  await ensureReady();
  if (!gmailOAuthConfigured()) {
    return json(
      {
        error: "Gmail OAuth is not configured",
        hint: "Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET, then retry Connect Gmail.",
      },
      400,
    );
  }
  const state = randomBytes(16).toString("hex");
  const url = new URL(request.url);
  await sql("insert into oauth_states (state, account_hint) values ($1, $2)", [
    state,
    url.searchParams.get("email"),
  ]);
  const redirectUri = resolveRedirectUri(requestOrigin(request));
  return NextResponse.redirect(gmailAuthUrl(state, redirectUri));
}
