import { NextResponse } from "next/server";
import { ensureReady, sql } from "@/lib/db";
import { exchangeCode, fetchGoogleEmail, gmailOAuthConfigured, resolveRedirectUri, saveTokens } from "@/lib/gmail";
import { requestOrigin } from "@/lib/http";
import { setActiveAccountId, upsertConnectedAccount } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  await ensureReady();
  const url = new URL(request.url);
  const origin = requestOrigin(request);
  if (!gmailOAuthConfigured()) {
    return NextResponse.redirect(`${origin}/?gmail=missing_config`);
  }
  const error = url.searchParams.get("error");
  if (error) return NextResponse.redirect(`${origin}/?gmail=denied`);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return NextResponse.redirect(`${origin}/?gmail=invalid`);

  const stored = await sql<{ state: string }>("select state from oauth_states where state = $1", [state]);
  if (!stored[0]) return NextResponse.redirect(`${origin}/?gmail=invalid_state`);
  await sql("delete from oauth_states where state = $1", [state]);

  try {
    const tokens = await exchangeCode(code, resolveRedirectUri(origin));
    const email = await fetchGoogleEmail(tokens.access_token);
    const accountId = await upsertConnectedAccount(email);
    await saveTokens(accountId, tokens);
    await setActiveAccountId(accountId);
    return NextResponse.redirect(`${origin}/?gmail=connected`);
  } catch {
    return NextResponse.redirect(`${origin}/?gmail=failed`);
  }
}
