"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  ActionPriority,
  ClientProfile,
  Draft,
  Intelligence,
  LeadTemperature,
  Message,
  RadarItem,
  ThreadFilter,
  ThreadSummary,
  WorkspacePayload,
} from "@/lib/types";

type View = "briefing" | "inbox" | "clients" | "radar" | "compose" | "connect";

const FILTERS: { id: ThreadFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "high", label: "High (P0/P1)" },
  { id: "medium", label: "Medium (P2)" },
  { id: "low", label: "Low (P3)" },
  { id: "leads", label: "Hot/Warm Leads" },
  { id: "needs_reply", label: "Needs Reply" },
  { id: "support", label: "Customer Support" },
  { id: "drafts", label: "Drafts" },
  { id: "archived", label: "Archived" },
  { id: "spam", label: "Spam" },
];

const PRIORITIES: ActionPriority[] = ["P0", "P1", "P2", "P3"];
const LEADS: LeadTemperature[] = ["HOT", "WARM", "MEDIUM", "COLD", "NOT_A_LEAD"];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function leadLabel(value: LeadTemperature) {
  return value.replaceAll("_", " ");
}

export function Dashboard() {
  const [view, setView] = useState<View>("briefing");
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [filter, setFilter] = useState<ThreadFilter>("all");
  const [query, setQuery] = useState("");
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    thread: ThreadSummary;
    messages: Message[];
    intelligence: Intelligence | null;
    drafts: Draft[];
  } | null>(null);
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [radar, setRadar] = useState<RadarItem[]>([]);
  const [composeDrafts, setComposeDrafts] = useState<Draft[]>([]);
  const [compose, setCompose] = useState({ toName: "", toEmail: "", purpose: "", kind: "outreach" as "outreach" | "support" });
  const [status, setStatus] = useState<string>("");
  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(""), 6000);
    return () => window.clearTimeout(timer);
  }, [status]);
  const [confirmDraft, setConfirmDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshWorkspace = useCallback(async () => {
    setWorkspace(await api<WorkspacePayload>("/api/workspace"));
  }, []);

  const refreshThreads = useCallback(async () => {
    const data = await api<{ threads: ThreadSummary[] }>(
      `/api/threads?filter=${filter}&q=${encodeURIComponent(query)}`,
    );
    setThreads(data.threads);
  }, [filter, query]);

  const openThread = useCallback(async (id: string) => {
    setSelectedId(id);
    setDetail(await api(`/api/threads/${id}`));
    await refreshWorkspace();
    await refreshThreads();
  }, [refreshThreads, refreshWorkspace]);

  useEffect(() => {
    refreshWorkspace().catch((error: Error) => setStatus(error.message));
  }, [refreshWorkspace]);

  useEffect(() => {
    if (view === "inbox") refreshThreads().catch((error: Error) => setStatus(error.message));
    if (view === "clients") api<{ clients: ClientProfile[] }>("/api/clients").then((d) => setClients(d.clients));
    if (view === "radar") api<{ items: RadarItem[] }>("/api/radar").then((d) => setRadar(d.items));
  }, [view, refreshThreads]);

  const kpis = workspace?.kpis;

  const runJob = async (job: string) => {
    setBusy(true);
    try {
      const result = await api<{ summary: string }>("/api/automation", {
        method: "POST",
        body: JSON.stringify({ job }),
      });
      setStatus(result.summary);
      await refreshWorkspace();
      if (view === "inbox") await refreshThreads();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Automation failed");
    } finally {
      setBusy(false);
    }
  };

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    if (!selectedId) return;
    setBusy(true);
    try {
      await api(`/api/threads/${selectedId}/actions`, {
        method: "POST",
        body: JSON.stringify({ action, ...extra }),
      });
      if (action === "delete" || action === "archive" || action === "spam" || action === "restore") {
        setSelectedId(null);
        setDetail(null);
        setStatus(
          action === "restore"
            ? "Thread restored to the inbox."
            : action === "spam"
              ? "Thread moved to spam."
              : action === "archive"
                ? "Thread archived."
                : "Thread deleted permanently.",
        );
      } else {
        await openThread(selectedId);
      }
      await refreshThreads();
      await refreshWorkspace();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  const generateDrafts = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      const data = await api<{ drafts: Draft[] }>(`/api/threads/${selectedId}/drafts`, { method: "POST" });
      setDetail((current) => (current ? { ...current, drafts: data.drafts } : current));
    } finally {
      setBusy(false);
    }
  };

  const saveDraftBody = async (draft: Draft, body: string) => {
    await api(`/api/drafts/${draft.id}`, { method: "PATCH", body: JSON.stringify({ body, subject: draft.subject }) });
    setStatus("Draft saved");
  };

  const sendConfirmed = async () => {
    if (!confirmDraft) return;
    setBusy(true);
    try {
      const result = await api<{ delivery: { sent: boolean; reason?: string } }>(`/api/drafts/${confirmDraft.id}`, {
        method: "POST",
        body: JSON.stringify({ confirm: true }),
      });
      setConfirmDraft(null);
      setComposeDrafts((current) =>
        current.map((draft) => (draft.id === confirmDraft.id ? { ...draft, status: "sent" } : draft)),
      );
      setStatus(
        result.delivery.sent
          ? "Email sent through Gmail after explicit approval."
          : "Approved and stored locally. Connect Gmail to deliver externally.",
      );
      if (selectedId) await openThread(selectedId);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Send failed");
    } finally {
      setBusy(false);
    }
  };

  const kpiCards = useMemo(
    () =>
      kpis
        ? [
            ["Total Emails", kpis.total],
            ["Unread", kpis.unread],
            ["High Priority", kpis.high],
            ["Medium Priority", kpis.medium],
            ["Low Priority", kpis.low],
            ["Hot Leads", kpis.hotLeads],
            ["Warm Leads", kpis.warmLeads],
            ["Pending Replies", kpis.pendingReplies],
            ["Spam / Noise", kpis.spam],
          ]
        : [],
    [kpis],
  );

  if (!workspace) {
    return <div className="main"><p>Loading GmailIQ…</p></div>;
  }

  return (
    <div className="app">
      <aside className="rail">
        <div className="brand">
          <strong>GmailIQ</strong>
          <span>Email intelligence & operations</span>
        </div>
        <nav className="nav">
          {(
            [
              ["briefing", "Command Centre"],
              ["inbox", "Triage Inbox"],
              ["clients", "Client Profiles"],
              ["radar", "Follow-Up Radar"],
              ["compose", "AI Composer"],
              ["connect", "Connect Gmail"],
            ] as [View, string][]
          ).map(([id, label]) => (
            <button key={id} className={view === id ? "active" : ""} onClick={() => setView(id)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="account-card">
          <small>Active workspace</small>
          <strong>{workspace.account.email}</strong>
          <span className={workspace.sampleMode ? "sample-pill" : "pill"}>
            {workspace.sampleMode ? "Sample data" : workspace.account.connected ? "Gmail connected" : "Isolated workspace"}
          </span>
          <select
            value={workspace.account.id}
            onChange={async (event) => {
              await api("/api/workspace", { method: "POST", body: JSON.stringify({ accountId: event.target.value }) });
              setSelectedId(null);
              setDetail(null);
              await refreshWorkspace();
              if (view === "inbox") await refreshThreads();
            }}
          >
            {workspace.accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.email}
              </option>
            ))}
          </select>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <div>
            <h1>
              {view === "briefing" && "Executive Briefing"}
              {view === "inbox" && "Priority & Lead Triage"}
              {view === "clients" && "Client Relationship Profiles"}
              {view === "radar" && "Follow-Up Radar"}
              {view === "compose" && "Outbound & Support Composer"}
              {view === "connect" && "Gmail Connection"}
            </h1>
            <p>
              Action priority and lead temperature stay independent on every thread.
              {workspace.llmConfigured ? ` Live LLM: ${workspace.llmProvider}.` : " Built-in intelligence engine is active."}
            </p>
          </div>
        </div>

        {workspace.sampleMode && (
          <div className="banner">
            Sample workspace for {workspace.account.email}. Every control works now; Connect Gmail after OAuth credentials are set.
          </div>
        )}
        {status && (
          <div className="banner">
            <span>{status}</span>
            <button className="ghost" onClick={() => setStatus("")}>Dismiss</button>
          </div>
        )}

        {view === "briefing" && (
          <>
            <section className="kpis">
              {kpiCards.map(([label, value]) => (
                <article className="kpi" key={String(label)}>
                  <span>{label}</span>
                  <b>{value}</b>
                </article>
              ))}
            </section>
            <section className="panel">
              <h2>Automation Control Bar</h2>
              <div className="toolbar">
                <button className="primary" disabled={busy} onClick={() => runJob("triage_sweep")}>Run Triage Sweep</button>
                <button className="ghost" disabled={busy} onClick={() => runJob("classify")}>Auto-Classify Inbox</button>
                <button className="ghost" disabled={busy} onClick={() => runJob("briefing")}>Generate Executive Briefing</button>
                <button className="ghost" disabled={busy} onClick={() => runJob("spam_clean")}>Scan & Clean Spam</button>
                <button className="ghost" disabled={busy} onClick={() => runJob("gmail_sync")}>Sync Gmail</button>
              </div>
            </section>
            <section className="grid-2">
              <article className="panel">
                <h2>Top 5 Most Important Actions</h2>
                <div className="actions">
                  {workspace.actions.map((action) => (
                    <label className={`action-row ${action.done ? "done" : ""}`} key={action.id}>
                      <input
                        type="checkbox"
                        checked={action.done}
                        onChange={async (event) => {
                          await api("/api/workspace", {
                            method: "POST",
                            body: JSON.stringify({ actionId: action.id, done: event.target.checked }),
                          });
                          await refreshWorkspace();
                        }}
                      />
                      <div>
                        <strong>{action.title}</strong>
                        <div className="muted">{action.detail}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </article>
              <article className="panel">
                <h2>Rules Engine</h2>
                <div className="actions">
                  {workspace.rules.map((rule) => (
                    <label className="action-row" key={rule.id}>
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={async (event) => {
                          await api("/api/automation", {
                            method: "POST",
                            body: JSON.stringify({ ruleId: rule.id, enabled: event.target.checked }),
                          });
                          await refreshWorkspace();
                        }}
                      />
                      <div>
                        <strong>{rule.name}</strong>
                        <div className="muted">{rule.description}</div>
                      </div>
                    </label>
                  ))}
                </div>
                <h3 style={{ marginTop: 16 }}>Live run log</h3>
                <div className="log">
                  {workspace.runs.map((run) => (
                    <div key={run.id}>
                      <strong>{run.job}</strong> · {run.status}
                      <div className="muted">{run.summary}</div>
                    </div>
                  ))}
                </div>
              </article>
            </section>
          </>
        )}

        {view === "inbox" && (
          <>
            <div className="filters">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  className={`chip ${filter === item.id ? "active" : ""}`}
                  onClick={() => {
                    setFilter(item.id);
                    setSelectedId(null);
                    setDetail(null);
                  }}
                >
                  {item.label}
                </button>
              ))}
              <input
                className="search"
                placeholder="Search threads"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {filter === "spam" && (
                <button
                  className="danger"
                  onClick={async () => {
                    const result = await api<{ deleted: number }>("/api/threads/bulk", {
                      method: "POST",
                      body: JSON.stringify({ action: "delete_spam" }),
                    });
                    setStatus(`Deleted ${result.deleted} spam threads permanently.`);
                    setDetail(null);
                    await refreshThreads();
                    await refreshWorkspace();
                  }}
                >
                  Bulk Delete All Spam
                </button>
              )}
            </div>
            <section className="inbox">
              <div className="thread-list">
                {threads.map((thread) => (
                  <button
                    key={thread.id}
                    className={`thread ${selectedId === thread.id ? "active" : ""} ${thread.isRead ? "" : "unread"}`}
                    onClick={() => openThread(thread.id)}
                  >
                    <header>
                      <strong>{thread.fromName}</strong>
                      <span className={`priority-${thread.actionPriority}`}>{thread.actionPriority}</span>
                    </header>
                    <div>{thread.subject}</div>
                    <p>{thread.snippet}</p>
                    <div className="toolbar">
                      <span className={`pill lead-${thread.leadTemperature}`}>{leadLabel(thread.leadTemperature)}</span>
                      {thread.needsReply && <span className="pill">Needs reply</span>}
                      {thread.isStarred && <span className="pill">Starred</span>}
                    </div>
                  </button>
                ))}
                {!threads.length && <p className="muted">No threads in this slice.</p>}
              </div>
              <div className="detail">
                {!detail && <div className="panel"><p className="muted">Select a thread to open intelligence, summaries, and drafts.</p></div>}
                {detail && (
                  <>
                    <article className="panel">
                      <h2>{detail.thread.subject}</h2>
                      <div className="row-actions">
                        {detail.thread.folder !== "archived" && (
                          <button className="ghost" onClick={() => act("archive")}>Archive</button>
                        )}
                        {detail.thread.folder !== "spam" ? (
                          <button className="ghost" onClick={() => act("spam")}>Move to Spam</button>
                        ) : (
                          <button className="ghost" onClick={() => act("restore")}>Restore from Spam</button>
                        )}
                        <button className="danger" onClick={() => act("delete")}>Delete Permanently</button>
                        <button className="ghost" onClick={() => act(detail.thread.isRead ? "unread" : "read")}>
                          {detail.thread.isRead ? "Mark Unread" : "Mark Read"}
                        </button>
                        <button className="ghost" onClick={() => act("star")}>{detail.thread.isStarred ? "Unstar" : "Star"}</button>
                      </div>
                      <div className="reclass toolbar" style={{ marginTop: 10 }}>
                        <select
                          value={detail.thread.actionPriority}
                          onChange={(event) => act("reclassify", { actionPriority: event.target.value })}
                        >
                          {PRIORITIES.map((priority) => (
                            <option key={priority} value={priority}>{priority}</option>
                          ))}
                        </select>
                        <select
                          value={detail.thread.leadTemperature}
                          onChange={(event) => act("reclassify", { leadTemperature: event.target.value })}
                        >
                          {LEADS.map((lead) => (
                            <option key={lead} value={lead}>{leadLabel(lead)}</option>
                          ))}
                        </select>
                      </div>
                    </article>
                    <article className="panel conversation">
                      <h3>Conversation</h3>
                      {detail.messages.map((message) => (
                        <div className={`bubble ${message.isOutbound ? "outbound" : ""}`} key={message.id}>
                          <strong>{message.fromName}</strong>
                          <div className="muted">{message.fromEmail}</div>
                          <p>{message.body}</p>
                        </div>
                      ))}
                    </article>
                    {detail.intelligence && (
                      <article className="panel">
                        <h3>Email Intelligence</h3>
                        <div className="intel-grid">
                          <div><span>Sender & Org</span>{detail.intelligence.senderOrg}</div>
                          <div><span>Category</span>{detail.intelligence.category}</div>
                          <div><span>Lead Temp</span>{leadLabel(detail.intelligence.leadTemperature)}</div>
                          <div><span>Action Priority</span>{detail.intelligence.actionPriority}</div>
                          <div><span>Main Purpose</span>{detail.intelligence.mainPurpose}</div>
                          <div><span>Commercial / Financial</span>{detail.intelligence.commercial}</div>
                          <div><span>Requirements</span>{detail.intelligence.requirements.join(" ")}</div>
                          <div><span>Questions to Answer</span>{detail.intelligence.questions.join(" ")}</div>
                          <div><span>Commitments</span>{detail.intelligence.commitments.join(" ")}</div>
                          <div><span>Deadlines</span>{detail.intelligence.deadlines.join(" ")}</div>
                          <div><span>Risks</span>{detail.intelligence.risks.join(" ")}</div>
                          <div><span>Recommended Next Action</span>{detail.intelligence.nextAction}</div>
                        </div>
                        <h3 style={{ marginTop: 16 }}>3-Level Summaries</h3>
                        <p><strong>Quick Summary.</strong> {detail.intelligence.quickSummary}</p>
                        <p><strong>Business Summary.</strong> {detail.intelligence.businessSummary}</p>
                        <p><strong>Executive Summary.</strong> {detail.intelligence.executiveSummary}</p>
                      </article>
                    )}
                    <article className="panel">
                      <div className="toolbar">
                        <h3 style={{ margin: 0, flex: 1 }}>3-Option AI Draft Studio</h3>
                        <button className="primary" onClick={generateDrafts}>Generate Professional / Friendly / Strategic</button>
                      </div>
                      <div className="drafts" style={{ marginTop: 12 }}>
                        {detail.drafts.filter((d) => (d.kind === "reply" || d.threadId) && d.status !== "sent").map((draft) => (
                          <DraftEditor
                            key={draft.id}
                            draft={draft}
                            onSave={saveDraftBody}
                            onApprove={() => setConfirmDraft(draft)}
                          />
                        ))}
                        {detail.drafts.some((d) => d.status === "sent") && (
                          <p className="muted">A reply was approved and stored. Generate drafts again to prepare another response.</p>
                        )}
                      </div>
                    </article>
                  </>
                )}
              </div>
            </section>
          </>
        )}

        {view === "clients" && (
          <section className="clients">
            {clients.map((client) => (
              <article className="client" key={client.id}>
                <h3>{client.name}</h3>
                <div className="muted">{client.org} · {client.email}</div>
                <p><strong>Status:</strong> {client.status}</p>
                <p><strong>Projects:</strong> {client.projects.join(", ") || "—"}</p>
                <p><strong>Quotations / Negotiations:</strong> {client.quotations.join(", ") || "—"}</p>
                <p><strong>Pending Decisions:</strong> {client.pendingDecisions.join(", ") || "—"}</p>
                <p><strong>Commitments:</strong> {client.commitments.join(", ") || "—"}</p>
                <p><strong>Last Contact:</strong> {client.lastContact ? new Date(client.lastContact).toLocaleString() : "—"}</p>
                <p><strong>Next Follow-Up:</strong> {client.nextFollowUp ? new Date(client.nextFollowUp).toLocaleString() : "—"}</p>
              </article>
            ))}
          </section>
        )}

        {view === "radar" && (
          <section className="radar">
            {radar.map((item) => (
              <article className="radar-item" key={item.id}>
                <span className="pill">{item.kind.replaceAll("_", " ")}</span>
                <h3>{item.title}</h3>
                <p className="muted">{item.detail}</p>
                <p>Due {item.dueAt ? new Date(item.dueAt).toLocaleString() : "—"} · {item.severity}</p>
                {item.threadId && (
                  <button className="ghost" onClick={() => { setView("inbox"); openThread(item.threadId!); }}>
                    Open thread
                  </button>
                )}
              </article>
            ))}
          </section>
        )}

        {view === "compose" && (
          <section className="panel composer">
            <h2>Customer Support & Outbound AI Composer</h2>
            <div className="intel-grid">
              <input placeholder="Recipient name" value={compose.toName} onChange={(e) => setCompose({ ...compose, toName: e.target.value })} />
              <input placeholder="Recipient email" value={compose.toEmail} onChange={(e) => setCompose({ ...compose, toEmail: e.target.value })} />
              <select value={compose.kind} onChange={(e) => setCompose({ ...compose, kind: e.target.value as "outreach" | "support" })}>
                <option value="outreach">Outbound outreach</option>
                <option value="support">Customer support / escalation</option>
              </select>
              <input placeholder="Purpose or ticket summary" value={compose.purpose} onChange={(e) => setCompose({ ...compose, purpose: e.target.value })} />
            </div>
            <button
              className="primary"
              style={{ marginTop: 12 }}
              onClick={async () => {
                const data = await api<{ drafts: Draft[] }>("/api/compose", {
                  method: "POST",
                  body: JSON.stringify(compose),
                });
                setComposeDrafts(data.drafts);
              }}
            >
              Generate 3 drafts
            </button>
            <div className="drafts" style={{ marginTop: 14 }}>
              {composeDrafts.filter((draft) => draft.status !== "sent").map((draft) => (
                <DraftEditor key={draft.id} draft={draft} onSave={saveDraftBody} onApprove={() => setConfirmDraft(draft)} />
              ))}
            </div>
          </section>
        )}

        {view === "connect" && (
          <section className="panel">
            <h2>Connect Gmail</h2>
            <p>
              Sign in with Google as <strong>videshthota889@gmail.com</strong> after `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET` are set.
              Additional accounts stay isolated by tenant-scoped storage and encrypted tokens.
            </p>
            <p className="muted">
              OAuth {workspace.oauthConfigured ? "credentials detected" : "credentials are not set yet"}.
              Redirect URI: `/api/auth/gmail/callback`.
            </p>
            <div className="toolbar">
              <a className="primary" href="/api/auth/gmail/start?email=videshthota889@gmail.com" style={{ textDecoration: "none", padding: "8px 11px", borderRadius: 10 }}>
                Connect Gmail
              </a>
              <button className="ghost" onClick={() => runJob("gmail_sync")}>Sync Gmail</button>
            </div>
            <form
              className="composer"
              style={{ marginTop: 18 }}
              onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const email = (form.elements.namedItem("email") as HTMLInputElement).value;
                const displayName = (form.elements.namedItem("displayName") as HTMLInputElement).value;
                await api("/api/accounts", { method: "POST", body: JSON.stringify({ email, displayName }) });
                setStatus(`Created isolated workspace for ${email}`);
                await refreshWorkspace();
              }}
            >
              <h3>Add isolated workspace</h3>
              <input name="email" placeholder="client-ops@company.com" required />
              <input name="displayName" placeholder="Display name" />
              <button className="ghost" type="submit">Create isolated account</button>
            </form>
          </section>
        )}
      </main>

      {confirmDraft && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3>Approve & Send</h3>
            <p>This will send the edited draft only after you confirm. GmailIQ never auto-sends external email.</p>
            <div className="toolbar">
              <button className="ok" onClick={sendConfirmed}>Confirm send</button>
              <button className="ghost" onClick={() => setConfirmDraft(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DraftEditor({
  draft,
  onSave,
  onApprove,
}: {
  draft: Draft;
  onSave: (draft: Draft, body: string) => Promise<void>;
  onApprove: () => void;
}) {
  const [body, setBody] = useState(draft.body);
  useEffect(() => setBody(draft.body), [draft.body]);
  const label = draft.optionKey === "A" ? "Option A — Professional" : draft.optionKey === "B" ? "Option B — Friendly" : draft.optionKey === "C" ? "Option C — Strategic" : "Draft";
  return (
    <article className="draft-card">
      <strong>{label}</strong>
      <textarea value={body} onChange={(event) => setBody(event.target.value)} />
      <div className="toolbar">
        <button className="ghost" onClick={() => onSave(draft, body)}>Save Draft</button>
        <button className="primary" onClick={onApprove}>Approve & Send</button>
      </div>
    </article>
  );
}
