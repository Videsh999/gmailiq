import { decryptSecret, encryptSecret } from "./crypto";
import { sql } from "./db";

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

export function gmailOAuthConfigured(): boolean {
  return Boolean(process.env.GMAIL_CLIENT_ID?.trim() && process.env.GMAIL_CLIENT_SECRET?.trim());
}

export function gmailAuthUrl(state: string, redirectUri: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GMAIL_CLIENT_ID!.trim(),
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function resolveRedirectUri(origin: string): string {
  return process.env.GMAIL_REDIRECT_URI?.trim() || `${origin}/api/auth/gmail/callback`;
}

export async function exchangeCode(code: string, redirectUri: string) {
  const body = new URLSearchParams({
    code,
    client_id: process.env.GMAIL_CLIENT_ID!.trim(),
    client_secret: process.env.GMAIL_CLIENT_SECRET!.trim(),
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) throw new Error("Gmail token exchange failed");
  return (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };
}

export async function fetchGoogleEmail(accessToken: string): Promise<string> {
  const response = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error("Unable to read Google account email");
  const data = (await response.json()) as { email?: string };
  if (!data.email) throw new Error("Google account email missing");
  return data.email.toLowerCase();
}

export async function saveTokens(
  accountId: string,
  tokens: { access_token: string; refresh_token?: string; expires_in?: number; scope?: string },
) {
  const encryptedAccess = await encryptSecret(tokens.access_token);
  const encryptedRefresh = tokens.refresh_token ? await encryptSecret(tokens.refresh_token) : null;
  const expiry = tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000).toISOString() : null;
  await sql(
    `insert into gmail_tokens (account_id, encrypted_access_token, encrypted_refresh_token, expiry, scope, updated_at)
     values ($1, $2, $3, $4, $5, now())
     on conflict (account_id) do update set
       encrypted_access_token = excluded.encrypted_access_token,
       encrypted_refresh_token = coalesce(excluded.encrypted_refresh_token, gmail_tokens.encrypted_refresh_token),
       expiry = excluded.expiry,
       scope = excluded.scope,
       updated_at = now()`,
    [accountId, encryptedAccess, encryptedRefresh, expiry, tokens.scope ?? null],
  );
}

async function refreshAccessToken(accountId: string, refreshToken: string): Promise<string> {
  const body = new URLSearchParams({
    client_id: process.env.GMAIL_CLIENT_ID!.trim(),
    client_secret: process.env.GMAIL_CLIENT_SECRET!.trim(),
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) throw new Error("Gmail token refresh failed");
  const tokens = (await response.json()) as { access_token: string; expires_in?: number; scope?: string };
  await saveTokens(accountId, { ...tokens, refresh_token: refreshToken });
  return tokens.access_token;
}

export async function getAccessToken(accountId: string): Promise<string | null> {
  const rows = await sql<{
    encrypted_access_token: string;
    encrypted_refresh_token: string | null;
    expiry: string | null;
  }>("select encrypted_access_token, encrypted_refresh_token, expiry from gmail_tokens where account_id = $1", [
    accountId,
  ]);
  const row = rows[0];
  if (!row) return null;
  const expired = row.expiry ? new Date(row.expiry).getTime() < Date.now() + 30_000 : false;
  if (expired && row.encrypted_refresh_token && gmailOAuthConfigured()) {
    const refresh = await decryptSecret(row.encrypted_refresh_token);
    return refreshAccessToken(accountId, refresh);
  }
  return decryptSecret(row.encrypted_access_token);
}

type GmailThreadList = { threads?: { id: string }[] };
type GmailThread = {
  id: string;
  messages?: {
    id: string;
    snippet?: string;
    payload?: {
      headers?: { name: string; value: string }[];
      body?: { data?: string };
      parts?: { mimeType?: string; body?: { data?: string } }[];
    };
    internalDate?: string;
  }[];
};

function header(headers: { name: string; value: string }[] | undefined, name: string): string {
  return headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function decodeBody(data?: string): string {
  if (!data) return "";
  return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
}

function extractBody(payload: GmailThread["messages"] extends (infer M)[] | undefined ? M : never): string {
  const message = payload as NonNullable<GmailThread["messages"]>[number];
  const direct = decodeBody(message.payload?.body?.data);
  if (direct) return direct;
  const part = message.payload?.parts?.find((p) => p.mimeType === "text/plain") ?? message.payload?.parts?.[0];
  return decodeBody(part?.body?.data) || message.snippet || "";
}

function parseFrom(raw: string): { name: string; email: string } {
  const match = raw.match(/^(.*)<([^>]+)>$/);
  if (match) return { name: match[1].replaceAll('"', "").trim() || match[2], email: match[2].trim().toLowerCase() };
  return { name: raw, email: raw.toLowerCase() };
}

export async function syncGmailInbox(accountId: string, accountEmail: string) {
  const token = await getAccessToken(accountId);
  if (!token) throw new Error("Gmail is not connected for this account");

  const listResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/threads?maxResults=25&q=in:inbox", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!listResponse.ok) throw new Error("Gmail inbox sync failed");
  const list = (await listResponse.json()) as GmailThreadList;
  const { classifyWithFallback, intelligenceWithFallback } = await import("./llm");
  let imported = 0;

  for (const item of list.threads ?? []) {
    const threadResponse = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(item.id)}?format=full`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!threadResponse.ok) continue;
    const thread = (await threadResponse.json()) as GmailThread;
    const messages = thread.messages ?? [];
    if (!messages.length) continue;
    const last = messages[messages.length - 1];
    const first = messages[0];
    const subject = header(first.payload?.headers, "Subject") || "(no subject)";
    const from = parseFrom(header(last.payload?.headers, "From"));
    const body = messages.map((m) => extractBody(m)).join("\n\n");
    const classified = await classifyWithFallback({
      subject,
      body,
      fromEmail: from.email,
    });
    const threadId = `gmail-${accountId}-${thread.id}`;
    const lastAt = last.internalDate ? new Date(Number(last.internalDate)).toISOString() : new Date().toISOString();

    await sql(
      `insert into threads (
        id, account_id, gmail_thread_id, subject, snippet, from_name, from_email, from_org, category, folder,
        is_read, is_starred, needs_reply, action_priority, lead_temperature, last_message_at
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
      on conflict (id) do update set
        snippet = excluded.snippet,
        last_message_at = excluded.last_message_at,
        action_priority = excluded.action_priority,
        lead_temperature = excluded.lead_temperature,
        category = excluded.category,
        needs_reply = excluded.needs_reply,
        folder = excluded.folder`,
      [
        threadId,
        accountId,
        thread.id,
        subject,
        last.snippet ?? body.slice(0, 140),
        from.name,
        from.email,
        from.email.split("@")[1] ?? null,
        classified.category,
        classified.isSpam ? "spam" : "inbox",
        false,
        false,
        classified.needsReply,
        classified.actionPriority,
        classified.leadTemperature,
        lastAt,
      ],
    );

    await sql("delete from messages where thread_id = $1 and account_id = $2", [threadId, accountId]);
    for (const message of messages) {
      const sender = parseFrom(header(message.payload?.headers, "From"));
      const to = header(message.payload?.headers, "To") || accountEmail;
      await sql(
        `insert into messages (id, thread_id, account_id, from_name, from_email, to_email, body, sent_at, is_outbound)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          `gmail-msg-${accountId}-${message.id}`,
          threadId,
          accountId,
          sender.name,
          sender.email,
          to,
          extractBody(message),
          message.internalDate ? new Date(Number(message.internalDate)).toISOString() : lastAt,
          sender.email === accountEmail.toLowerCase(),
        ],
      );
    }

    const intel = await intelligenceWithFallback({
      subject,
      fromName: from.name,
      fromEmail: from.email,
      fromOrg: from.email.split("@")[1] ?? null,
      category: classified.category,
      actionPriority: classified.actionPriority,
      leadTemperature: classified.leadTemperature,
      body,
    });
    await sql(
      `insert into intelligence (
        thread_id, account_id, sender_org, category, lead_temperature, action_priority, main_purpose,
        requirements, questions, commitments, deadlines, commercial, risks, next_action,
        quick_summary, business_summary, executive_summary
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
      on conflict (thread_id) do update set
        sender_org = excluded.sender_org,
        category = excluded.category,
        lead_temperature = excluded.lead_temperature,
        action_priority = excluded.action_priority,
        main_purpose = excluded.main_purpose,
        requirements = excluded.requirements,
        questions = excluded.questions,
        commitments = excluded.commitments,
        deadlines = excluded.deadlines,
        commercial = excluded.commercial,
        risks = excluded.risks,
        next_action = excluded.next_action,
        quick_summary = excluded.quick_summary,
        business_summary = excluded.business_summary,
        executive_summary = excluded.executive_summary`,
      [
        threadId,
        accountId,
        intel.senderOrg,
        intel.category,
        intel.leadTemperature,
        intel.actionPriority,
        intel.mainPurpose,
        JSON.stringify(intel.requirements),
        JSON.stringify(intel.questions),
        JSON.stringify(intel.commitments),
        JSON.stringify(intel.deadlines),
        intel.commercial,
        JSON.stringify(intel.risks),
        intel.nextAction,
        intel.quickSummary,
        intel.businessSummary,
        intel.executiveSummary,
      ],
    );
    imported += 1;
  }

  return { imported };
}

export async function sendGmailMessage(accountId: string, to: string, subject: string, body: string) {
  const token = await getAccessToken(accountId);
  if (!token) return { sent: false, reason: "gmail_not_connected" as const };
  const raw = Buffer.from(
    [`To: ${to}`, `Subject: ${subject}`, "Content-Type: text/plain; charset=utf-8", "", body].join("\r\n"),
  )
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
  });
  if (!response.ok) throw new Error("Gmail send failed");
  return { sent: true as const };
}
