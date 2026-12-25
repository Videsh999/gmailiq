import { ensureReady, sql } from "./db";
import { kpisFromThreads } from "./engine";
import { newId } from "./ids";
import { classifyWithFallback, intelligenceWithFallback, llmStatus, repliesWithFallback } from "./llm";
import { gmailOAuthConfigured, sendGmailMessage, syncGmailInbox } from "./gmail";
import type {
  Account,
  ActionPriority,
  AutomationRule,
  AutomationRun,
  ClientProfile,
  Draft,
  Folder,
  Intelligence,
  LeadTemperature,
  Message,
  RadarItem,
  ThreadFilter,
  ThreadSummary,
  TopAction,
  WorkspacePayload,
} from "./types";

type ThreadRow = {
  id: string;
  account_id: string;
  subject: string;
  snippet: string;
  from_name: string;
  from_email: string;
  from_org: string | null;
  category: string;
  folder: Folder;
  is_read: boolean;
  is_starred: boolean;
  needs_reply: boolean;
  action_priority: ActionPriority;
  lead_temperature: LeadTemperature;
  last_message_at: string | Date;
};

function asIso(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function parseJsonArray(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function mapThread(row: ThreadRow): ThreadSummary {
  return {
    id: row.id,
    accountId: row.account_id,
    subject: row.subject,
    snippet: row.snippet,
    fromName: row.from_name,
    fromEmail: row.from_email,
    fromOrg: row.from_org,
    category: row.category,
    folder: row.folder,
    isRead: Boolean(row.is_read),
    isStarred: Boolean(row.is_starred),
    needsReply: Boolean(row.needs_reply),
    actionPriority: row.action_priority,
    leadTemperature: row.lead_temperature,
    lastMessageAt: asIso(row.last_message_at) ?? new Date().toISOString(),
  };
}

export async function getActiveAccountId(): Promise<string> {
  await ensureReady();
  const rows = await sql<{ value: string }>("select value from workspace_settings where key = $1", [
    "active_account_id",
  ]);
  if (rows[0]?.value) return rows[0].value;
  const accounts = await sql<{ id: string }>("select id from accounts order by created_at asc limit 1");
  return accounts[0]?.id ?? "acct_videsh";
}

export async function setActiveAccountId(accountId: string): Promise<void> {
  await ensureReady();
  const found = await sql("select id from accounts where id = $1", [accountId]);
  if (!found[0]) throw new Error("Unknown account");
  await sql(
    `insert into workspace_settings (key, value) values ('active_account_id', $1)
     on conflict (key) do update set value = excluded.value`,
    [accountId],
  );
}

async function listAccounts(): Promise<Account[]> {
  const rows = await sql<{
    id: string;
    email: string;
    display_name: string;
    is_sample: boolean;
    connected: boolean;
  }>(
    `select a.id, a.email, a.display_name, a.is_sample,
            exists(select 1 from gmail_tokens t where t.account_id = a.id) as connected
     from accounts a
     order by a.created_at asc`,
  );
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    isSample: Boolean(row.is_sample),
    connected: Boolean(row.connected),
  }));
}

export async function getWorkspace(): Promise<WorkspacePayload> {
  await ensureReady();
  const accountId = await getActiveAccountId();
  const accounts = await listAccounts();
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const threads = (await sql<ThreadRow>("select * from threads where account_id = $1", [account.id])).map(mapThread);
  const actions = (
    await sql<{
      id: string;
      title: string;
      detail: string | null;
      thread_id: string | null;
      done: boolean;
      sort_order: number;
    }>("select * from top_actions where account_id = $1 order by sort_order asc", [account.id])
  ).map(
    (row): TopAction => ({
      id: row.id,
      title: row.title,
      detail: row.detail,
      threadId: row.thread_id,
      done: Boolean(row.done),
      sortOrder: row.sort_order,
    }),
  );
  const rules = (
    await sql<{ id: string; name: string; description: string | null; enabled: boolean }>(
      "select * from automation_rules where account_id = $1 order by name asc",
      [account.id],
    )
  ).map(
    (row): AutomationRule => ({
      id: row.id,
      name: row.name,
      description: row.description,
      enabled: Boolean(row.enabled),
    }),
  );
  const runs = (
    await sql<{
      id: string;
      job: string;
      status: string;
      summary: string | null;
      started_at: string | Date;
      finished_at: string | Date | null;
    }>("select * from automation_runs where account_id = $1 order by started_at desc limit 20", [account.id])
  ).map(
    (row): AutomationRun => ({
      id: row.id,
      job: row.job,
      status: row.status,
      summary: row.summary,
      startedAt: asIso(row.started_at) ?? new Date().toISOString(),
      finishedAt: asIso(row.finished_at),
    }),
  );
  const llm = llmStatus();
  return {
    account,
    accounts,
    kpis: kpisFromThreads(threads),
    actions,
    rules,
    runs,
    oauthConfigured: gmailOAuthConfigured(),
    llmConfigured: llm.configured,
    llmProvider: llm.provider,
    sampleMode: account.isSample && !account.connected,
  };
}

export async function listThreads(filter: ThreadFilter, query: string): Promise<ThreadSummary[]> {
  await ensureReady();
  const accountId = await getActiveAccountId();
  const rows = (await sql<ThreadRow>("select * from threads where account_id = $1 order by last_message_at desc", [
    accountId,
  ])).map(mapThread);

  const q = query.trim().toLowerCase();
  return rows.filter((thread) => {
    if (q) {
      const hay = `${thread.subject} ${thread.snippet} ${thread.fromName} ${thread.fromEmail} ${thread.fromOrg ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    switch (filter) {
      case "high":
        return thread.folder === "inbox" && (thread.actionPriority === "P0" || thread.actionPriority === "P1");
      case "medium":
        return thread.folder === "inbox" && thread.actionPriority === "P2";
      case "low":
        return thread.folder === "inbox" && thread.actionPriority === "P3";
      case "leads":
        return thread.folder === "inbox" && (thread.leadTemperature === "HOT" || thread.leadTemperature === "WARM");
      case "needs_reply":
        return thread.folder === "inbox" && thread.needsReply;
      case "support":
        return thread.folder === "inbox" && thread.category === "support";
      case "drafts":
        return thread.folder === "drafts";
      case "archived":
        return thread.folder === "archived";
      case "spam":
        return thread.folder === "spam";
      default:
        return thread.folder === "inbox";
    }
  });
}

export async function getThreadDetail(threadId: string) {
  await ensureReady();
  const accountId = await getActiveAccountId();
  const rows = await sql<ThreadRow>("select * from threads where id = $1 and account_id = $2", [threadId, accountId]);
  if (!rows[0]) return null;
  const thread = mapThread(rows[0]);
  const messages = (
    await sql<{
      id: string;
      thread_id: string;
      from_name: string;
      from_email: string;
      to_email: string;
      body: string;
      sent_at: string | Date;
      is_outbound: boolean;
    }>("select * from messages where thread_id = $1 and account_id = $2 order by sent_at asc", [threadId, accountId])
  ).map(
    (row): Message => ({
      id: row.id,
      threadId: row.thread_id,
      fromName: row.from_name,
      fromEmail: row.from_email,
      toEmail: row.to_email,
      body: row.body,
      sentAt: asIso(row.sent_at) ?? new Date().toISOString(),
      isOutbound: Boolean(row.is_outbound),
    }),
  );

  let intelRow = (
    await sql<{
      thread_id: string;
      sender_org: string;
      category: string;
      lead_temperature: LeadTemperature;
      action_priority: ActionPriority;
      main_purpose: string;
      requirements: string;
      questions: string;
      commitments: string;
      deadlines: string;
      commercial: string;
      risks: string;
      next_action: string;
      quick_summary: string;
      business_summary: string;
      executive_summary: string;
    }>("select * from intelligence where thread_id = $1 and account_id = $2", [threadId, accountId])
  )[0];

  if (!intelRow) {
    await refreshIntelligence(thread, messages);
    intelRow = (
      await sql<{
        thread_id: string;
        sender_org: string;
        category: string;
        lead_temperature: LeadTemperature;
        action_priority: ActionPriority;
        main_purpose: string;
        requirements: string;
        questions: string;
        commitments: string;
        deadlines: string;
        commercial: string;
        risks: string;
        next_action: string;
        quick_summary: string;
        business_summary: string;
        executive_summary: string;
      }>("select * from intelligence where thread_id = $1 and account_id = $2", [threadId, accountId])
    )[0];
  }

  if (
    intelRow &&
    (intelRow.action_priority !== thread.actionPriority || intelRow.lead_temperature !== thread.leadTemperature)
  ) {
    await refreshIntelligence(thread, messages);
    intelRow = (
      await sql<{
        thread_id: string;
        sender_org: string;
        category: string;
        lead_temperature: LeadTemperature;
        action_priority: ActionPriority;
        main_purpose: string;
        requirements: string;
        questions: string;
        commitments: string;
        deadlines: string;
        commercial: string;
        risks: string;
        next_action: string;
        quick_summary: string;
        business_summary: string;
        executive_summary: string;
      }>("select * from intelligence where thread_id = $1 and account_id = $2", [threadId, accountId])
    )[0];
  }

  const intelligence: Intelligence | null = intelRow
    ? {
        threadId: intelRow.thread_id,
        senderOrg: intelRow.sender_org,
        category: intelRow.category,
        leadTemperature: intelRow.lead_temperature,
        actionPriority: intelRow.action_priority,
        mainPurpose: intelRow.main_purpose,
        requirements: parseJsonArray(intelRow.requirements),
        questions: parseJsonArray(intelRow.questions),
        commitments: parseJsonArray(intelRow.commitments),
        deadlines: parseJsonArray(intelRow.deadlines),
        commercial: intelRow.commercial,
        risks: parseJsonArray(intelRow.risks),
        nextAction: intelRow.next_action,
        quickSummary: intelRow.quick_summary,
        businessSummary: intelRow.business_summary,
        executiveSummary: intelRow.executive_summary,
      }
    : null;

  const drafts = await listDrafts(threadId);
  if (!thread.isRead) {
    await sql("update threads set is_read = true where id = $1 and account_id = $2", [threadId, accountId]);
    thread.isRead = true;
  }
  return { thread, messages, intelligence, drafts };
}

async function refreshIntelligence(thread: ThreadSummary, messages: Message[]) {
  const body = messages.map((m) => m.body).join("\n\n");
  const intel = await intelligenceWithFallback({
    subject: thread.subject,
    fromName: thread.fromName,
    fromEmail: thread.fromEmail,
    fromOrg: thread.fromOrg,
    category: thread.category,
    actionPriority: thread.actionPriority,
    leadTemperature: thread.leadTemperature,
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
      thread.id,
      thread.accountId,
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
}

export async function applyThreadAction(
  threadId: string,
  action: string,
  payload: Record<string, unknown> = {},
): Promise<ThreadSummary> {
  await ensureReady();
  const accountId = await getActiveAccountId();
  const rows = await sql<ThreadRow>("select * from threads where id = $1 and account_id = $2", [threadId, accountId]);
  if (!rows[0]) throw new Error("Thread not found");

  switch (action) {
    case "archive":
      await sql("update threads set folder = 'archived' where id = $1 and account_id = $2", [threadId, accountId]);
      break;
    case "spam":
      await sql("update threads set folder = 'spam', category = 'spam' where id = $1 and account_id = $2", [
        threadId,
        accountId,
      ]);
      break;
    case "restore":
      await sql("update threads set folder = 'inbox' where id = $1 and account_id = $2", [threadId, accountId]);
      break;
    case "delete":
      await sql("delete from drafts where thread_id = $1 and account_id = $2", [threadId, accountId]);
      await sql("delete from intelligence where thread_id = $1 and account_id = $2", [threadId, accountId]);
      await sql("delete from messages where thread_id = $1 and account_id = $2", [threadId, accountId]);
      await sql("delete from threads where id = $1 and account_id = $2", [threadId, accountId]);
      return mapThread({ ...rows[0], folder: "trash" });
    case "read":
      await sql("update threads set is_read = true where id = $1 and account_id = $2", [threadId, accountId]);
      break;
    case "unread":
      await sql("update threads set is_read = false where id = $1 and account_id = $2", [threadId, accountId]);
      break;
    case "star":
      await sql("update threads set is_starred = not is_starred where id = $1 and account_id = $2", [
        threadId,
        accountId,
      ]);
      break;
    case "reclassify": {
      const priority = payload.actionPriority as ActionPriority | undefined;
      const lead = payload.leadTemperature as LeadTemperature | undefined;
      if (priority) {
        await sql("update threads set action_priority = $1 where id = $2 and account_id = $3", [
          priority,
          threadId,
          accountId,
        ]);
      }
      if (lead) {
        await sql("update threads set lead_temperature = $1 where id = $2 and account_id = $3", [
          lead,
          threadId,
          accountId,
        ]);
      }
      const refreshed = await sql<ThreadRow>("select * from threads where id = $1 and account_id = $2", [
        threadId,
        accountId,
      ]);
      const messages = (
        await sql<{
          id: string;
          thread_id: string;
          from_name: string;
          from_email: string;
          to_email: string;
          body: string;
          sent_at: string | Date;
          is_outbound: boolean;
        }>("select * from messages where thread_id = $1 and account_id = $2 order by sent_at asc", [threadId, accountId])
      ).map(
        (row): Message => ({
          id: row.id,
          threadId: row.thread_id,
          fromName: row.from_name,
          fromEmail: row.from_email,
          toEmail: row.to_email,
          body: row.body,
          sentAt: asIso(row.sent_at) ?? new Date().toISOString(),
          isOutbound: Boolean(row.is_outbound),
        }),
      );
      if (refreshed[0]) await refreshIntelligence(mapThread(refreshed[0]), messages);
      break;
    }
    default:
      throw new Error("Unknown action");
  }

  const updated = await sql<ThreadRow>("select * from threads where id = $1 and account_id = $2", [threadId, accountId]);
  return mapThread(updated[0] ?? rows[0]);
}

export async function bulkDeleteSpam(): Promise<number> {
  await ensureReady();
  const accountId = await getActiveAccountId();
  const spam = await sql<{ id: string }>("select id from threads where account_id = $1 and folder = 'spam'", [accountId]);
  for (const row of spam) {
    await applyThreadAction(row.id, "delete");
  }
  return spam.length;
}

export async function toggleAction(actionId: string, done: boolean): Promise<void> {
  await ensureReady();
  const accountId = await getActiveAccountId();
  await sql("update top_actions set done = $1 where id = $2 and account_id = $3", [done, actionId, accountId]);
}

export async function listDrafts(threadId?: string): Promise<Draft[]> {
  await ensureReady();
  const accountId = await getActiveAccountId();
  const rows = threadId
    ? await sql<{
        id: string;
        account_id: string;
        thread_id: string | null;
        option_key: string | null;
        tone: string | null;
        subject: string | null;
        body: string;
        status: string;
        kind: string;
        updated_at: string | Date;
      }>("select * from drafts where account_id = $1 and thread_id = $2 order by option_key asc, updated_at desc", [
        accountId,
        threadId,
      ])
    : await sql<{
        id: string;
        account_id: string;
        thread_id: string | null;
        option_key: string | null;
        tone: string | null;
        subject: string | null;
        body: string;
        status: string;
        kind: string;
        updated_at: string | Date;
      }>("select * from drafts where account_id = $1 order by updated_at desc", [accountId]);
  return rows.map((row) => ({
    id: row.id,
    accountId: row.account_id,
    threadId: row.thread_id,
    optionKey: row.option_key,
    tone: row.tone,
    subject: row.subject,
    body: row.body,
    status: row.status,
    kind: row.kind,
    updatedAt: asIso(row.updated_at) ?? new Date().toISOString(),
  }));
}

export async function generateThreadDrafts(threadId: string): Promise<Draft[]> {
  const detail = await getThreadDetail(threadId);
  if (!detail) throw new Error("Thread not found");
  const accountId = detail.thread.accountId;
  const body = detail.messages.map((m) => m.body).join("\n\n");
  const options = await repliesWithFallback({
    fromName: detail.thread.fromName,
    subject: detail.thread.subject,
    body,
    actionPriority: detail.thread.actionPriority,
    leadTemperature: detail.thread.leadTemperature,
    nextAction: detail.intelligence?.nextAction ?? "Reply with a clear next step.",
  });
  await sql("delete from drafts where account_id = $1 and thread_id = $2 and kind = 'reply'", [accountId, threadId]);
  for (const option of options) {
    await sql(
      `insert into drafts (id, account_id, thread_id, option_key, tone, subject, body, status, kind)
       values ($1,$2,$3,$4,$5,$6,$7,'draft','reply')`,
      [
        newId("drf"),
        accountId,
        threadId,
        option.optionKey,
        option.tone,
        `Re: ${detail.thread.subject}`,
        option.body,
      ],
    );
  }
  return listDrafts(threadId);
}

export async function saveDraft(draftId: string, body: string, subject?: string): Promise<Draft> {
  await ensureReady();
  const accountId = await getActiveAccountId();
  await sql(
    "update drafts set body = $1, subject = coalesce($2, subject), updated_at = now() where id = $3 and account_id = $4",
    [body, subject ?? null, draftId, accountId],
  );
  const drafts = await listDrafts();
  const draft = drafts.find((d) => d.id === draftId);
  if (!draft) throw new Error("Draft not found");
  return draft;
}

export async function sendDraft(draftId: string, confirmed: boolean) {
  if (!confirmed) throw new Error("Explicit confirmation is required before sending");
  await ensureReady();
  const accountId = await getActiveAccountId();
  const drafts = await listDrafts();
  const draft = drafts.find((d) => d.id === draftId);
  if (!draft) throw new Error("Draft not found");
  const accounts = await listAccounts();
  const account = accounts.find((a) => a.id === accountId)!;
  let to = "";
  if (draft.threadId) {
    const thread = (
      await sql<{ from_email: string }>("select from_email from threads where id = $1 and account_id = $2", [
        draft.threadId,
        accountId,
      ])
    )[0];
    to = thread?.from_email ?? "";
  }
  let delivery: { sent: boolean; reason?: string } = { sent: false, reason: "sample_workspace" };
  if (account.connected && to) {
    delivery = await sendGmailMessage(accountId, to, draft.subject ?? "Re:", draft.body);
  }
  await sql("update drafts set status = 'sent', updated_at = now() where id = $1 and account_id = $2", [
    draftId,
    accountId,
  ]);
  if (draft.threadId) {
    await sql(
      `insert into messages (id, thread_id, account_id, from_name, from_email, to_email, body, sent_at, is_outbound)
       values ($1,$2,$3,$4,$5,$6,$7,now(),true)`,
      [newId("msg"), draft.threadId, accountId, account.displayName, account.email, to, draft.body],
    );
    await sql("update threads set needs_reply = false, is_read = true, last_message_at = now() where id = $1", [
      draft.threadId,
    ]);
  }
  return { draftId, delivery, storedLocally: true };
}

export async function createComposeDrafts(input: {
  toName: string;
  toEmail: string;
  purpose: string;
  kind: "outreach" | "support";
}) {
  await ensureReady();
  const accountId = await getActiveAccountId();
  const { composeWithFallback } = await import("./llm");
  const options = await composeWithFallback({ toName: input.toName, purpose: input.purpose, kind: input.kind });
  const created: Draft[] = [];
  for (const option of options) {
    const id = newId("drf");
    await sql(
      `insert into drafts (id, account_id, thread_id, option_key, tone, subject, body, status, kind)
       values ($1,$2,null,$3,$4,$5,$6,'draft',$7)`,
      [id, accountId, option.optionKey, option.tone, option.subject, option.body, input.kind],
    );
    created.push({
      id,
      accountId,
      threadId: null,
      optionKey: option.optionKey,
      tone: option.tone,
      subject: option.subject,
      body: option.body,
      status: "draft",
      kind: input.kind,
      updatedAt: new Date().toISOString(),
    });
  }
  return created;
}

export async function listClients(): Promise<ClientProfile[]> {
  await ensureReady();
  const accountId = await getActiveAccountId();
  const rows = await sql<{
    id: string;
    name: string;
    org: string;
    email: string;
    projects: string;
    quotations: string;
    pending_decisions: string;
    commitments: string;
    last_contact: string | Date | null;
    next_follow_up: string | Date | null;
    status: string;
  }>("select * from clients where account_id = $1 order by name asc", [accountId]);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    org: row.org,
    email: row.email,
    projects: parseJsonArray(row.projects),
    quotations: parseJsonArray(row.quotations),
    pendingDecisions: parseJsonArray(row.pending_decisions),
    commitments: parseJsonArray(row.commitments),
    lastContact: asIso(row.last_contact),
    nextFollowUp: asIso(row.next_follow_up),
    status: row.status,
  }));
}

export async function listRadar(): Promise<RadarItem[]> {
  await ensureReady();
  const accountId = await getActiveAccountId();
  const rows = await sql<{
    id: string;
    kind: string;
    title: string;
    detail: string | null;
    client_id: string | null;
    thread_id: string | null;
    due_at: string | Date | null;
    severity: string;
  }>("select * from radar_items where account_id = $1 order by due_at asc", [accountId]);
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.title,
    detail: row.detail,
    clientId: row.client_id,
    threadId: row.thread_id,
    dueAt: asIso(row.due_at),
    severity: row.severity,
  }));
}

export async function setRuleEnabled(ruleId: string, enabled: boolean) {
  await ensureReady();
  const accountId = await getActiveAccountId();
  await sql("update automation_rules set enabled = $1 where id = $2 and account_id = $3", [enabled, ruleId, accountId]);
}

async function recordRun(accountId: string, job: string, summary: string) {
  await sql(
    `insert into automation_runs (id, account_id, job, status, summary, started_at, finished_at)
     values ($1,$2,$3,'completed',$4, now(), now())`,
    [newId("run"), accountId, job, summary],
  );
}

export async function runAutomation(job: string) {
  await ensureReady();
  const accountId = await getActiveAccountId();
  const rules = await sql<{ id: string; enabled: boolean }>(
    "select id, enabled from automation_rules where account_id = $1",
    [accountId],
  );
  const enabled = (id: string) => rules.find((r) => r.id === id || r.id.startsWith(id))?.enabled !== false;

  if (job === "gmail_sync") {
    const account = (await listAccounts()).find((a) => a.id === accountId);
    if (!account?.connected) {
      await recordRun(accountId, job, "Gmail is not connected. Sample workspace remains active.");
      return { job, summary: "Gmail is not connected. Sample workspace remains active." };
    }
    const result = await syncGmailInbox(accountId, account.email);
    const summary = `Synced ${result.imported} Gmail threads into this workspace.`;
    await recordRun(accountId, job, summary);
    return { job, summary };
  }

  if (job === "triage_sweep" || job === "classify") {
    if (job === "classify" && !enabled("rule_triage")) {
      await recordRun(accountId, job, "Auto-classify skipped because the triage rule is off.");
      return { job, summary: "Auto-classify skipped because the triage rule is off." };
    }
    const threads = await sql<ThreadRow>("select * from threads where account_id = $1 and folder in ('inbox','spam')", [
      accountId,
    ]);
    let updated = 0;
    for (const thread of threads) {
      const messages = await sql<{ body: string }>("select body from messages where thread_id = $1", [thread.id]);
      const classified = await classifyWithFallback({
        subject: thread.subject,
        body: messages.map((m) => m.body).join("\n\n"),
        fromEmail: thread.from_email,
        fromOrg: thread.from_org,
        categoryHint: thread.category,
      });
      await sql(
        `update threads set action_priority = $1, lead_temperature = $2, category = $3, needs_reply = $4,
         folder = case when $5 then 'spam' else folder end
         where id = $6 and account_id = $7`,
        [
          classified.actionPriority,
          classified.leadTemperature,
          classified.category,
          classified.needsReply,
          classified.isSpam && enabled("rule_spam"),
          thread.id,
          accountId,
        ],
      );
      updated += 1;
    }
    const summary = `${job === "classify" ? "Auto-classified" : "Triage sweep processed"} ${updated} threads. Priority and lead temperature were scored independently.`;
    await recordRun(accountId, job, summary);
    return { job, summary };
  }

  if (job === "briefing") {
    const workspace = await getWorkspace();
    const summary = `Briefing: ${workspace.kpis.high} high-priority, ${workspace.kpis.hotLeads} hot leads, ${workspace.kpis.pendingReplies} pending replies, ${workspace.kpis.spam} spam.`;
    await recordRun(accountId, job, summary);
    return { job, summary, kpis: workspace.kpis };
  }

  if (job === "spam_clean") {
    if (!enabled("rule_spam")) {
      await recordRun(accountId, job, "Spam clean skipped because the spam rule is off.");
      return { job, summary: "Spam clean skipped because the spam rule is off." };
    }
    const inbox = await sql<ThreadRow>("select * from threads where account_id = $1 and folder = 'inbox'", [accountId]);
    let moved = 0;
    for (const thread of inbox) {
      const messages = await sql<{ body: string }>("select body from messages where thread_id = $1", [thread.id]);
      const classified = await classifyWithFallback({
        subject: thread.subject,
        body: messages.map((m) => m.body).join("\n\n"),
        fromEmail: thread.from_email,
      });
      if (classified.isSpam) {
        await sql("update threads set folder = 'spam', category = 'spam' where id = $1 and account_id = $2", [
          thread.id,
          accountId,
        ]);
        moved += 1;
      }
    }
    const summary = `Spam scan moved ${moved} noisy threads out of the inbox.`;
    await recordRun(accountId, job, summary);
    return { job, summary };
  }

  throw new Error("Unknown automation job");
}

export async function createIsolatedAccount(email: string, displayName: string) {
  await ensureReady();
  const id = newId("acct");
  await sql("insert into accounts (id, email, display_name, is_sample) values ($1,$2,$3,false)", [
    id,
    email.toLowerCase(),
    displayName,
  ]);
  const rules = [
    ["rule_triage", "Auto-triage new mail", "Classify priority and lead temperature independently on sync."],
    ["rule_spam", "Quarantine spam and promo noise", "Move detected spam out of the executive inbox."],
    ["rule_reply", "Flag threads that need a reply", "Surface unanswered P0/P1 and question threads on the radar."],
    ["rule_brief", "Refresh executive briefing after sweeps", "Rebuild KPIs and top actions after automation runs."],
  ] as const;
  for (const rule of rules) {
    await sql(
      `insert into automation_rules (id, account_id, name, description, enabled) values ($1,$2,$3,$4,true)`,
      [`${rule[0]}_${id}`, id, rule[1], rule[2]],
    );
  }
  return id;
}

export async function upsertConnectedAccount(email: string) {
  await ensureReady();
  const existing = await sql<{ id: string }>("select id from accounts where email = $1", [email.toLowerCase()]);
  if (existing[0]) {
    await sql("update accounts set is_sample = false where id = $1", [existing[0].id]);
    return existing[0].id;
  }
  return createIsolatedAccount(email, email);
}
