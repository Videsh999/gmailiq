import { sql } from "./db";
import { buildIntelligence } from "./engine";
import type { ActionPriority, LeadTemperature } from "./types";

const PRIMARY_ID = "acct_videsh";
const PRIMARY_EMAIL = "videshthota889@gmail.com";
const CLIENT_WS_ID = "acct_northstar";
const CLIENT_WS_EMAIL = "ops@northstar-client.example";

type SeedThread = {
  id: string;
  accountId: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  fromOrg: string;
  category: string;
  folder: string;
  isRead: boolean;
  isStarred: boolean;
  needsReply: boolean;
  actionPriority: ActionPriority;
  leadTemperature: LeadTemperature;
  hoursAgo: number;
  messages: { fromName: string; fromEmail: string; toEmail: string; body: string; hoursAgo: number; outbound?: boolean }[];
};

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}

const primaryThreads: SeedThread[] = [
  {
    id: "thr_p0_outage",
    accountId: PRIMARY_ID,
    subject: "SEV-1: Production checkout outage — customers cannot pay",
    fromName: "Ananya Rao",
    fromEmail: "ananya.rao@helixretail.com",
    fromOrg: "Helix Retail",
    category: "support",
    folder: "inbox",
    isRead: false,
    isStarred: true,
    needsReply: true,
    actionPriority: "P0",
    leadTemperature: "NOT_A_LEAD",
    hoursAgo: 1,
    messages: [
      {
        fromName: "Ananya Rao",
        fromEmail: "ananya.rao@helixretail.com",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 1,
        body: "Videsh, checkout is down in production. Payments fail with 502s and the storefront is losing orders. This is a SEV-1 outage. We need a containment update in the next 30 minutes and a named owner. Can you join the bridge now?",
      },
    ],
  },
  {
    id: "thr_p0_nda",
    accountId: PRIMARY_ID,
    subject: "Board meeting tomorrow — signed NDA required today",
    fromName: "Marcus Chen",
    fromEmail: "marcus.chen@northstar.vc",
    fromOrg: "Northstar Ventures",
    category: "operations",
    folder: "inbox",
    isRead: false,
    isStarred: true,
    needsReply: true,
    actionPriority: "P0",
    leadTemperature: "WARM",
    hoursAgo: 3,
    messages: [
      {
        fromName: "Marcus Chen",
        fromEmail: "marcus.chen@northstar.vc",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 3,
        body: "The board packet goes out tonight. We still need the signed NDA today so legal can release the data room. Please confirm you can return the executed copy by EOD. This is blocking tomorrow's board meeting.",
      },
    ],
  },
  {
    id: "thr_p1_contract",
    accountId: PRIMARY_ID,
    subject: "MSA redlines — need your decision this week",
    fromName: "Priya Shah",
    fromEmail: "priya.shah@lumenworks.io",
    fromOrg: "LumenWorks",
    category: "commercial",
    folder: "inbox",
    isRead: false,
    isStarred: false,
    needsReply: true,
    actionPriority: "P1",
    leadTemperature: "HOT",
    hoursAgo: 6,
    messages: [
      {
        fromName: "Priya Shah",
        fromEmail: "priya.shah@lumenworks.io",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 6,
        body: "Legal sent MSA redlines. Budget is approved and we are ready to sign if indemnity stays mutual. Can you confirm the $48,000 annual fee and a January kickoff? We would like to close this week.",
      },
    ],
  },
  {
    id: "thr_p1_invoice",
    accountId: PRIMARY_ID,
    subject: "Invoice INV-2041 is overdue — please advise",
    fromName: "Accounts Payable",
    fromEmail: "ap@cobaltfin.com",
    fromOrg: "Cobalt Financial",
    category: "commercial",
    folder: "inbox",
    isRead: true,
    isStarred: false,
    needsReply: true,
    actionPriority: "P1",
    leadTemperature: "NOT_A_LEAD",
    hoursAgo: 20,
    messages: [
      {
        fromName: "Accounts Payable",
        fromEmail: "ap@cobaltfin.com",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 20,
        body: "Invoice INV-2041 for $12,400 is overdue. Please confirm payment date today so we can keep the engagement active. Reply with remittance advice or a revised schedule.",
      },
    ],
  },
  {
    id: "thr_hot_demo",
    accountId: PRIMARY_ID,
    subject: "Ready to proceed after Thursday's demo",
    fromName: "Elena Voss",
    fromEmail: "elena.voss@brightpath.ai",
    fromOrg: "BrightPath AI",
    category: "sales",
    folder: "inbox",
    isRead: false,
    isStarred: true,
    needsReply: true,
    actionPriority: "P1",
    leadTemperature: "HOT",
    hoursAgo: 8,
    messages: [
      {
        fromName: "Elena Voss",
        fromEmail: "elena.voss@brightpath.ai",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 8,
        body: "The demo landed well with our COO. Budget is approved for a 12-seat pilot. Please send the contract and proposed kickoff next week. We are ready to buy if security review can start Monday.",
      },
    ],
  },
  {
    id: "thr_warm_pricing",
    accountId: PRIMARY_ID,
    subject: "Pricing for the analytics workspace pilot",
    fromName: "Jonah Blake",
    fromEmail: "jonah.blake@fieldnote.co",
    fromOrg: "Fieldnote",
    category: "sales",
    folder: "inbox",
    isRead: false,
    isStarred: false,
    needsReply: true,
    actionPriority: "P2",
    leadTemperature: "WARM",
    hoursAgo: 14,
    messages: [
      {
        fromName: "Jonah Blake",
        fromEmail: "jonah.blake@fieldnote.co",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 14,
        body: "Thanks for the intro call. We are interested in a pilot and would like pricing for 8 users plus onboarding. Could you send a proposal and next steps this week?",
      },
    ],
  },
  {
    id: "thr_p2_status",
    accountId: PRIMARY_ID,
    subject: "Weekly project status — Atlas migration",
    fromName: "Samir Patel",
    fromEmail: "samir.patel@helixretail.com",
    fromOrg: "Helix Retail",
    category: "operations",
    folder: "inbox",
    isRead: true,
    isStarred: false,
    needsReply: true,
    actionPriority: "P2",
    leadTemperature: "NOT_A_LEAD",
    hoursAgo: 26,
    messages: [
      {
        fromName: "Samir Patel",
        fromEmail: "samir.patel@helixretail.com",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 26,
        body: "Sharing the weekly status for Atlas migration. Cutover is planned for next Friday. Please confirm the rollback owner and whether the staging sign-off is still on track.",
      },
    ],
  },
  {
    id: "thr_p2_meeting",
    accountId: PRIMARY_ID,
    subject: "Can we meet Tuesday to review the Q1 roadmap?",
    fromName: "Leah Okonkwo",
    fromEmail: "leah.okonkwo@lumenworks.io",
    fromOrg: "LumenWorks",
    category: "operations",
    folder: "inbox",
    isRead: true,
    isStarred: false,
    needsReply: true,
    actionPriority: "P2",
    leadTemperature: "MEDIUM",
    hoursAgo: 30,
    messages: [
      {
        fromName: "Leah Okonkwo",
        fromEmail: "leah.okonkwo@lumenworks.io",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 30,
        body: "Could you do Tuesday afternoon to review the Q1 roadmap? I will bring the revised scope and open questions on reporting. Looking forward to your confirmation.",
      },
    ],
  },
  {
    id: "thr_support_login",
    accountId: PRIMARY_ID,
    subject: "Ticket 8841: Admin users cannot log in",
    fromName: "Help Desk",
    fromEmail: "support@cobaltfin.com",
    fromOrg: "Cobalt Financial",
    category: "support",
    folder: "inbox",
    isRead: false,
    isStarred: false,
    needsReply: true,
    actionPriority: "P1",
    leadTemperature: "NOT_A_LEAD",
    hoursAgo: 4,
    messages: [
      {
        fromName: "Help Desk",
        fromEmail: "support@cobaltfin.com",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 4,
        body: "Escalating ticket 8841. Three admin users cannot log in after this morning's SSO change. This is blocking finance close. Please advise on a workaround and ETA.",
      },
    ],
  },
  {
    id: "thr_support_billing",
    accountId: PRIMARY_ID,
    subject: "Customer support: duplicate charge on December invoice",
    fromName: "Riley Nguyen",
    fromEmail: "riley.nguyen@brightpath.ai",
    fromOrg: "BrightPath AI",
    category: "support",
    folder: "inbox",
    isRead: true,
    isStarred: false,
    needsReply: true,
    actionPriority: "P2",
    leadTemperature: "WARM",
    hoursAgo: 18,
    messages: [
      {
        fromName: "Riley Nguyen",
        fromEmail: "riley.nguyen@brightpath.ai",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 18,
        body: "We were charged twice for the December invoice. Please investigate and confirm the refund timeline. Happy to send the bank statement if needed.",
      },
    ],
  },
  {
    id: "thr_cold_lead",
    accountId: PRIMARY_ID,
    subject: "Maybe later — circling back next quarter",
    fromName: "Owen Hart",
    fromEmail: "owen.hart@quietmill.com",
    fromOrg: "Quiet Mill",
    category: "sales",
    folder: "inbox",
    isRead: true,
    isStarred: false,
    needsReply: false,
    actionPriority: "P3",
    leadTemperature: "COLD",
    hoursAgo: 72,
    messages: [
      {
        fromName: "Owen Hart",
        fromEmail: "owen.hart@quietmill.com",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 72,
        body: "Appreciate the overview. We have no budget this quarter and this is not a priority. Let's circle back next quarter if the roadmap still fits.",
      },
    ],
  },
  {
    id: "thr_p3_fyi",
    accountId: PRIMARY_ID,
    subject: "FYI: office closed Friday — no action needed",
    fromName: "People Ops",
    fromEmail: "people@lumenworks.io",
    fromOrg: "LumenWorks",
    category: "operations",
    folder: "inbox",
    isRead: true,
    isStarred: false,
    needsReply: false,
    actionPriority: "P3",
    leadTemperature: "NOT_A_LEAD",
    hoursAgo: 40,
    messages: [
      {
        fromName: "People Ops",
        fromEmail: "people@lumenworks.io",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 40,
        body: "FYI only: the studio is closed Friday for the holiday. No action needed. Calendar holds can stay as-is.",
      },
    ],
  },
  {
    id: "thr_p3_news",
    accountId: PRIMARY_ID,
    subject: "Weekly digest: product notes and optional reading",
    fromName: "Fieldnote Weekly",
    fromEmail: "digest@fieldnote.co",
    fromOrg: "Fieldnote",
    category: "promo",
    folder: "inbox",
    isRead: true,
    isStarred: false,
    needsReply: false,
    actionPriority: "P3",
    leadTemperature: "NOT_A_LEAD",
    hoursAgo: 50,
    messages: [
      {
        fromName: "Fieldnote Weekly",
        fromEmail: "digest@fieldnote.co",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 50,
        body: "Your weekly digest and newsletter. Optional reading only. Unsubscribe anytime.",
      },
    ],
  },
  {
    id: "thr_draft_reply",
    accountId: PRIMARY_ID,
    subject: "Draft: follow-up on Fieldnote proposal",
    fromName: "Videsh Thota",
    fromEmail: PRIMARY_EMAIL,
    fromOrg: "GmailIQ",
    category: "sales",
    folder: "drafts",
    isRead: true,
    isStarred: false,
    needsReply: false,
    actionPriority: "P2",
    leadTemperature: "WARM",
    hoursAgo: 10,
    messages: [
      {
        fromName: "Videsh Thota",
        fromEmail: PRIMARY_EMAIL,
        toEmail: "jonah.blake@fieldnote.co",
        hoursAgo: 10,
        outbound: true,
        body: "Jonah — drafting the 8-user pilot proposal with onboarding. Will send pricing once finance confirms the discount band.",
      },
    ],
  },
  {
    id: "thr_archived",
    accountId: PRIMARY_ID,
    subject: "Atlas discovery workshop notes (closed)",
    fromName: "Samir Patel",
    fromEmail: "samir.patel@helixretail.com",
    fromOrg: "Helix Retail",
    category: "operations",
    folder: "archived",
    isRead: true,
    isStarred: false,
    needsReply: false,
    actionPriority: "P3",
    leadTemperature: "NOT_A_LEAD",
    hoursAgo: 120,
    messages: [
      {
        fromName: "Samir Patel",
        fromEmail: "samir.patel@helixretail.com",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 120,
        body: "Workshop notes attached in the previous thread. Discovery is complete and this item is closed.",
      },
    ],
  },
  {
    id: "thr_spam_crypto",
    accountId: PRIMARY_ID,
    subject: "You are a lottery winner — claim your prize in bitcoin",
    fromName: "Prize Desk",
    fromEmail: "claims@fastcash.xyz",
    fromOrg: "Unknown",
    category: "spam",
    folder: "spam",
    isRead: false,
    isStarred: false,
    needsReply: false,
    actionPriority: "P3",
    leadTemperature: "NOT_A_LEAD",
    hoursAgo: 5,
    messages: [
      {
        fromName: "Prize Desk",
        fromEmail: "claims@fastcash.xyz",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 5,
        body: "Congratulations, you are a lottery winner. Claim your prize in bitcoin. Act now and click here to unlock the transfer.",
      },
    ],
  },
  {
    id: "thr_spam_phish",
    accountId: PRIMARY_ID,
    subject: "Verify your account immediately or lose access",
    fromName: "Account Security",
    fromEmail: "noreply@promo-secure.top",
    fromOrg: "Unknown",
    category: "spam",
    folder: "spam",
    isRead: false,
    isStarred: false,
    needsReply: false,
    actionPriority: "P3",
    leadTemperature: "NOT_A_LEAD",
    hoursAgo: 9,
    messages: [
      {
        fromName: "Account Security",
        fromEmail: "noreply@promo-secure.top",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 9,
        body: "Verify your account immediately. Urgent wire instructions attached. Click here to unlock your mailbox.",
      },
    ],
  },
  {
    id: "thr_spam_promo",
    accountId: PRIMARY_ID,
    subject: "100% free growth kit — limited time offer",
    fromName: "Growth Blast",
    fromEmail: "offers@mailer-daemon-fake.example",
    fromOrg: "Unknown",
    category: "spam",
    folder: "spam",
    isRead: true,
    isStarred: false,
    needsReply: false,
    actionPriority: "P3",
    leadTemperature: "NOT_A_LEAD",
    hoursAgo: 16,
    messages: [
      {
        fromName: "Growth Blast",
        fromEmail: "offers@mailer-daemon-fake.example",
        toEmail: PRIMARY_EMAIL,
        hoursAgo: 16,
        body: "Limited time offer: 100% free growth kit. Make $500 daily. Unsubscribe from all lists after you buy.",
      },
    ],
  },
];

const clientWorkspaceThreads: SeedThread[] = [
  {
    id: "thr_ns_isolated",
    accountId: CLIENT_WS_ID,
    subject: "Northstar client workspace — isolated kickoff checklist",
    fromName: "Client Ops",
    fromEmail: "ops@northstar-client.example",
    fromOrg: "Northstar Client",
    category: "operations",
    folder: "inbox",
    isRead: false,
    isStarred: false,
    needsReply: true,
    actionPriority: "P2",
    leadTemperature: "NOT_A_LEAD",
    hoursAgo: 12,
    messages: [
      {
        fromName: "Client Ops",
        fromEmail: "ops@northstar-client.example",
        toEmail: CLIENT_WS_EMAIL,
        hoursAgo: 12,
        body: "This thread belongs only to the isolated Northstar client workspace. Please confirm the kickoff checklist. It must never appear in the primary Gmail inbox.",
      },
    ],
  },
];

async function insertThread(thread: SeedThread) {
  const last = thread.messages[thread.messages.length - 1];
  const snippet = last.body.slice(0, 140);
  await sql(
    `insert into threads (
      id, account_id, subject, snippet, from_name, from_email, from_org, category, folder,
      is_read, is_starred, needs_reply, action_priority, lead_temperature, last_message_at
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [
      thread.id,
      thread.accountId,
      thread.subject,
      snippet,
      thread.fromName,
      thread.fromEmail,
      thread.fromOrg,
      thread.category,
      thread.folder,
      thread.isRead,
      thread.isStarred,
      thread.needsReply,
      thread.actionPriority,
      thread.leadTemperature,
      isoHoursAgo(thread.hoursAgo),
    ],
  );

  for (const [index, message] of thread.messages.entries()) {
    await sql(
      `insert into messages (id, thread_id, account_id, from_name, from_email, to_email, body, sent_at, is_outbound)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        `${thread.id}_msg_${index + 1}`,
        thread.id,
        thread.accountId,
        message.fromName,
        message.fromEmail,
        message.toEmail,
        message.body,
        isoHoursAgo(message.hoursAgo),
        Boolean(message.outbound),
      ],
    );
  }

  const intel = buildIntelligence({
    subject: thread.subject,
    fromName: thread.fromName,
    fromEmail: thread.fromEmail,
    fromOrg: thread.fromOrg,
    category: thread.category,
    actionPriority: thread.actionPriority,
    leadTemperature: thread.leadTemperature,
    body: thread.messages.map((m) => m.body).join("\n\n"),
  });

  await sql(
    `insert into intelligence (
      thread_id, account_id, sender_org, category, lead_temperature, action_priority, main_purpose,
      requirements, questions, commitments, deadlines, commercial, risks, next_action,
      quick_summary, business_summary, executive_summary
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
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

export async function seedIfEmpty(): Promise<void> {
  const existing = await sql<{ count: string }>("select count(*)::text as count from accounts");
  if (Number(existing[0]?.count ?? 0) > 0) return;

  await sql(
    `insert into accounts (id, email, display_name, is_sample) values
     ($1, $2, $3, true),
     ($4, $5, $6, true)`,
    [PRIMARY_ID, PRIMARY_EMAIL, "Videsh Thota", CLIENT_WS_ID, CLIENT_WS_EMAIL, "Northstar Client Workspace"],
  );
  await sql(`insert into workspace_settings (key, value) values ('active_account_id', $1)`, [PRIMARY_ID]);

  for (const thread of [...primaryThreads, ...clientWorkspaceThreads]) {
    await insertThread(thread);
  }

  await sql(
    `insert into drafts (id, account_id, thread_id, option_key, tone, subject, body, status, kind)
     values ($1,$2,$3,$4,$5,$6,$7,'draft','reply')`,
    [
      "drf_fieldnote",
      PRIMARY_ID,
      "thr_draft_reply",
      "A",
      "professional",
      "Draft: follow-up on Fieldnote proposal",
      "Jonah — drafting the 8-user pilot proposal with onboarding. Will send pricing once finance confirms the discount band.",
    ],
  );

  const clients = [
    {
      id: "cli_helix",
      name: "Ananya Rao",
      org: "Helix Retail",
      email: "ananya.rao@helixretail.com",
      projects: ["Atlas migration", "Checkout reliability"],
      quotations: ["Support retainer renewal $6,500 / mo"],
      pending: ["Rollback owner for Friday cutover"],
      commitments: ["Join SEV-1 bridge", "Send containment update"],
      last: 1,
      next: -2,
      status: "at_risk",
    },
    {
      id: "cli_lumen",
      name: "Priya Shah",
      org: "LumenWorks",
      email: "priya.shah@lumenworks.io",
      projects: ["MSA close", "Q1 roadmap"],
      quotations: ["$48,000 annual platform fee"],
      pending: ["Mutual indemnity language"],
      commitments: ["Return redlines this week"],
      last: 6,
      next: 24,
      status: "negotiating",
    },
    {
      id: "cli_bright",
      name: "Elena Voss",
      org: "BrightPath AI",
      email: "elena.voss@brightpath.ai",
      projects: ["12-seat pilot"],
      quotations: ["Pilot proposal pending send"],
      pending: ["Security review start date"],
      commitments: ["Send contract after approval"],
      last: 8,
      next: 12,
      status: "hot",
    },
    {
      id: "cli_cobalt",
      name: "Cobalt Financial",
      org: "Cobalt Financial",
      email: "ap@cobaltfin.com",
      projects: ["Finance close support"],
      quotations: ["INV-2041 $12,400"],
      pending: ["Payment date confirmation"],
      commitments: ["SSO login workaround"],
      last: 4,
      next: 6,
      status: "support",
    },
    {
      id: "cli_field",
      name: "Jonah Blake",
      org: "Fieldnote",
      email: "jonah.blake@fieldnote.co",
      projects: ["8-user analytics pilot"],
      quotations: ["Proposal requested"],
      pending: ["Onboarding scope"],
      commitments: ["Send pricing this week"],
      last: 14,
      next: 36,
      status: "warm",
    },
  ];

  for (const client of clients) {
    await sql(
      `insert into clients (
        id, account_id, name, org, email, projects, quotations, pending_decisions, commitments,
        last_contact, next_follow_up, status
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        client.id,
        PRIMARY_ID,
        client.name,
        client.org,
        client.email,
        JSON.stringify(client.projects),
        JSON.stringify(client.quotations),
        JSON.stringify(client.pending),
        JSON.stringify(client.commitments),
        isoHoursAgo(client.last),
        isoHoursAgo(-client.next),
        client.status,
      ],
    );
  }

  await sql(
    `insert into clients (
      id, account_id, name, org, email, projects, quotations, pending_decisions, commitments,
      last_contact, next_follow_up, status
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      "cli_ns",
      CLIENT_WS_ID,
      "Client Ops",
      "Northstar Client",
      "ops@northstar-client.example",
      JSON.stringify(["Isolated kickoff"]),
      JSON.stringify([]),
      JSON.stringify(["Checklist confirmation"]),
      JSON.stringify(["Keep tenant data isolated"]),
      isoHoursAgo(12),
      isoHoursAgo(-24),
      "active",
    ],
  );

  const radar = [
    ["rad_1", "overdue_reply", "Helix SEV-1 still unanswered", "Production checkout outage needs a containment reply.", "cli_helix", "thr_p0_outage", -1, "critical"],
    ["rad_2", "awaiting_response", "Northstar NDA blocking board packet", "Signed NDA due today.", "cli_lumen", "thr_p0_nda", 4, "critical"],
    ["rad_3", "proposal_pending", "BrightPath contract not yet sent", "Hot lead is ready to buy after demo.", "cli_bright", "thr_hot_demo", 12, "high"],
    ["rad_4", "opportunity_risk", "LumenWorks MSA could slip past this week", "Indemnity decision still open.", "cli_lumen", "thr_p1_contract", 48, "high"],
    ["rad_5", "awaiting_response", "Fieldnote waiting on pilot pricing", "Warm lead asked for proposal and next steps.", "cli_field", "thr_warm_pricing", 36, "medium"],
  ] as const;

  for (const item of radar) {
    await sql(
      `insert into radar_items (id, account_id, kind, title, detail, client_id, thread_id, due_at, severity)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [item[0], PRIMARY_ID, item[1], item[2], item[3], item[4], item[5], isoHoursAgo(-item[6]), item[7]],
    );
  }

  const actions = [
    ["act_1", "Join Helix SEV-1 bridge and send containment update", "P0 support outage", "thr_p0_outage", 1],
    ["act_2", "Return signed NDA to Northstar before EOD", "Board packet is blocked", "thr_p0_nda", 2],
    ["act_3", "Send BrightPath contract and kickoff window", "Hot lead ready to buy", "thr_hot_demo", 3],
    ["act_4", "Decide LumenWorks indemnity and fee", "MSA close this week", "thr_p1_contract", 4],
    ["act_5", "Unblock Cobalt admin SSO logins", "Finance close is waiting", "thr_support_login", 5],
  ] as const;

  for (const action of actions) {
    await sql(
      `insert into top_actions (id, account_id, title, detail, thread_id, done, sort_order)
       values ($1,$2,$3,$4,$5,false,$6)`,
      [action[0], PRIMARY_ID, action[1], action[2], action[3], action[4]],
    );
  }

  const rules = [
    ["rule_triage", "Auto-triage new mail", "Classify priority and lead temperature independently on sync."],
    ["rule_spam", "Quarantine spam and promo noise", "Move detected spam out of the executive inbox."],
    ["rule_reply", "Flag threads that need a reply", "Surface unanswered P0/P1 and question threads on the radar."],
    ["rule_brief", "Refresh executive briefing after sweeps", "Rebuild KPIs and top actions after automation runs."],
  ] as const;

  for (const rule of rules) {
    await sql(
      `insert into automation_rules (id, account_id, name, description, enabled) values ($1,$2,$3,$4,true)`,
      [rule[0], PRIMARY_ID, rule[1], rule[2]],
    );
    await sql(
      `insert into automation_rules (id, account_id, name, description, enabled) values ($1,$2,$3,$4,true)`,
      [`${rule[0]}_ns`, CLIENT_WS_ID, rule[1], rule[2]],
    );
  }

  await sql(
    `insert into automation_runs (id, account_id, job, status, summary, started_at, finished_at)
     values ($1,$2,$3,$4,$5, now() - interval '2 hours', now() - interval '2 hours')`,
    ["run_seed", PRIMARY_ID, "seed", "completed", "Sample workspace loaded for videshthota889@gmail.com"],
  );
}
