import type { ActionPriority, Intelligence, LeadTemperature, ThreadSummary } from "./types";

const SPAM_PATTERNS = [
  /crypto|bitcoin|forex|viagra|cialis|lottery|winner|claim your prize|nigerian/i,
  /urgent wire|gift card|verify your account immediately|click here to unlock/i,
  /unsubscribe from all|limited time offer|act now|100% free/i,
  /work from home \$|make \$\d+ daily/i,
];

const PROMO_PATTERNS = [/newsletter|weekly digest|% off|sale ends|promo code|unsubscribe/i];

const P0_PATTERNS = [
  /outage|production down|sev[- ]?1|legal hold|breach|ransomware|board meeting tomorrow|sign(ed)? (the )?nda today|wire by eod|lawsuit/i,
];
const P1_PATTERNS = [
  /deadline|asap|today|eod|contract|invoice overdue|escalat|blocked|cannot (log|access)|urgent|this week/i,
];
const P3_PATTERNS = [/fyi|no action|newsletter|digest|calendar hold|optional/i];

const HOT_PATTERNS = [
  /ready to (buy|sign|proceed)|purchase order|send the contract|budget approved|kickoff next week|let'?s close/i,
];
const WARM_PATTERNS = [/pricing|proposal|quote|demo|interested|follow[- ]up|next steps|pilot/i];
const COLD_PATTERNS = [/just browsing|maybe later|not a priority|circle back next quarter|no budget/i];

function firstMatch(text: string, patterns: RegExp[]): boolean {
  return patterns.some((p) => p.test(text));
}

function extractSentences(text: string, patterns: RegExp[], fallback: string[]): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const hits = sentences.filter((s) => patterns.some((p) => p.test(s)));
  return (hits.length ? hits : fallback).slice(0, 4);
}

export function detectSpam(subject: string, body: string, fromEmail: string): boolean {
  const blob = `${subject}\n${body}\n${fromEmail}`;
  if (firstMatch(blob, SPAM_PATTERNS)) return true;
  if (/\.xyz$|\.top$|noreply@promo|mailer-daemon-fake/i.test(fromEmail)) return true;
  return false;
}

export function classifyThread(input: {
  subject: string;
  body: string;
  fromEmail: string;
  fromOrg?: string | null;
  categoryHint?: string;
}): {
  actionPriority: ActionPriority;
  leadTemperature: LeadTemperature;
  category: string;
  needsReply: boolean;
  isSpam: boolean;
} {
  const blob = `${input.subject}\n${input.body}`;
  const isSpam = detectSpam(input.subject, input.body, input.fromEmail);
  if (isSpam) {
    return {
      actionPriority: "P3",
      leadTemperature: "NOT_A_LEAD",
      category: "spam",
      needsReply: false,
      isSpam: true,
    };
  }

  let category = input.categoryHint || "operations";
  if (/support|ticket|cannot log|bug|broken|outage|help desk|duplicate charge/i.test(blob)) category = "support";
  else if (/demo|interested|pilot|lead|intro call|ready to (buy|sign|proceed)/i.test(blob)) category = "sales";
  else if (/invoice|quote|pricing|proposal|contract|po\b|payment/i.test(blob)) category = "commercial";
  else if (firstMatch(blob, PROMO_PATTERNS)) category = "promo";

  let actionPriority: ActionPriority = "P2";
  if (firstMatch(blob, P0_PATTERNS)) {
    actionPriority = "P0";
  } else if (firstMatch(blob, P1_PATTERNS) || /cannot log|finance close/i.test(blob)) {
    actionPriority = "P1";
  } else if (firstMatch(blob, P3_PATTERNS) || firstMatch(blob, COLD_PATTERNS) || category === "promo") {
    actionPriority = "P3";
  }

  let leadTemperature: LeadTemperature = "NOT_A_LEAD";
  const salesLike =
    category === "sales" ||
    /lead|prospect|opportunity|pilot|proposal|pricing|ready to (buy|sign|proceed)|budget approved/i.test(blob);
  if (salesLike && !/invoice inv-|accounts payable|overdue/i.test(blob)) {
    if (firstMatch(blob, HOT_PATTERNS)) leadTemperature = "HOT";
    else if (firstMatch(blob, WARM_PATTERNS)) leadTemperature = "WARM";
    else if (firstMatch(blob, COLD_PATTERNS)) leadTemperature = "COLD";
    else leadTemperature = "MEDIUM";
  }

  const needsReply =
    actionPriority === "P0" ||
    actionPriority === "P1" ||
    /\?|please (confirm|reply|advise|send|investigate)|looking forward to your|can you|could you/i.test(blob);

  return { actionPriority, leadTemperature, category, needsReply, isSpam: false };
}

export function buildIntelligence(thread: {
  subject: string;
  fromName: string;
  fromEmail: string;
  fromOrg: string | null;
  category: string;
  actionPriority: ActionPriority;
  leadTemperature: LeadTemperature;
  body: string;
}): Omit<Intelligence, "threadId"> {
  const blob = `${thread.subject}\n${thread.body}`;
  const org = thread.fromOrg || thread.fromEmail.split("@")[1] || "Unknown";
  const requirements = extractSentences(blob, [/need|require|must|please send|looking for/i], [
    "Clarify the requested outcome and owner.",
  ]);
  const questions = extractSentences(blob, [/\?|could you|can you|when|whether/i], [
    "No explicit questions were detected.",
  ]);
  const commitments = extractSentences(blob, [/we will|i will|committed|promise|by friday|we can/i], [
    "No firm commitments captured yet.",
  ]);
  const deadlines = extractSentences(blob, [/today|tomorrow|eod|friday|deadline|by \d|this week|next week/i], [
    "No explicit deadline stated.",
  ]);
  const commercialMatch = blob.match(/\$[\d,]+(?:\.\d+)?|\b\d+%\b|invoice|quote|proposal|budget/i);
  const commercial = commercialMatch
    ? `Commercial signal detected: ${commercialMatch[0]}. Review pricing, terms, and approval path before committing.`
    : "No explicit commercial figures in this thread.";
  const risks = extractSentences(blob, [/risk|delay|blocked|outage|legal|churn|competitor|overdue/i], [
    "Standard delivery and response-time risk if this sits unanswered.",
  ]);

  const nextAction =
    thread.actionPriority === "P0"
      ? "Respond immediately with an owner, timeline, and containment step."
      : thread.leadTemperature === "HOT"
        ? "Send a closing-oriented reply and propose a decision meeting."
        : thread.actionPriority === "P1"
          ? "Reply today with answers to open questions and a dated next step."
          : "Acknowledge, file, and schedule a follow-up if a reply is owed.";

  const quickSummary = `${thread.fromName} (${org}) wrote about “${thread.subject}”. ${nextAction}`;
  const businessSummary = `${thread.fromName} at ${org} raised a ${thread.category} thread classified ${thread.actionPriority} with lead temperature ${thread.leadTemperature.replaceAll("_", " ")}. Purpose: ${thread.subject}. Requirements include ${requirements[0]} Deadlines: ${deadlines[0]}`;
  const executiveSummary = `Executive view: ${thread.actionPriority} / ${thread.leadTemperature.replaceAll("_", " ")} from ${org}. ${quickSummary} Commercial: ${commercial} Recommended next action: ${nextAction}`;

  return {
    senderOrg: `${thread.fromName} · ${org}`,
    category: thread.category,
    leadTemperature: thread.leadTemperature,
    actionPriority: thread.actionPriority,
    mainPurpose: thread.subject,
    requirements,
    questions,
    commitments,
    deadlines,
    commercial,
    risks,
    nextAction,
    quickSummary,
    businessSummary,
    executiveSummary,
  };
}

export function generateReplyOptions(input: {
  fromName: string;
  subject: string;
  body: string;
  actionPriority: ActionPriority;
  leadTemperature: LeadTemperature;
  nextAction: string;
}): { optionKey: "A" | "B" | "C"; tone: string; body: string }[] {
  const first = input.fromName.split(" ")[0] || "there";
  const professional = `Hi ${first},

Thank you for your note on “${input.subject}”. I have reviewed the details and I am taking ownership of the next step.

I will send a written update with the owner, timeline, and any decision needed from your side. Please confirm any timing constraints or stakeholders I should include.

Best regards,
Videsh`;

  const friendly = `Hey ${first},

Thanks for sending this over — I read through “${input.subject}” and I am on it.

I will follow up shortly with a clear next step. Happy to jump on a quick call if that is easier.

Talk soon,
Videsh`;

  const strategic = `Hi ${first},

I want to keep “${input.subject}” moving with a clear outcome, owner, and date.

If we confirm those three items in this thread, we can avoid another round of clarification. I will send the proposed plan and timeline today.

Regards,
Videsh`;

  return [
    { optionKey: "A", tone: "professional", body: professional },
    { optionKey: "B", tone: "friendly", body: friendly },
    { optionKey: "C", tone: "strategic", body: strategic },
  ];
}

export function generateComposeOptions(input: {
  toName: string;
  purpose: string;
  kind: "outreach" | "support";
}): { optionKey: "A" | "B" | "C"; tone: string; subject: string; body: string }[] {
  const first = input.toName.split(" ")[0] || "there";
  const subject =
    input.kind === "support" ? `Support escalation: ${input.purpose}` : `Following up: ${input.purpose}`;

  const professional = {
    optionKey: "A" as const,
    tone: "professional",
    subject,
    body: `Hi ${first},

I am writing regarding ${input.purpose}. Please share the current status, any blockers, and the decision you need from us.

I will coordinate internally and confirm next steps in writing.

Best regards,
Videsh`,
  };
  const friendly = {
    optionKey: "B" as const,
    tone: "friendly",
    subject,
    body: `Hey ${first},

Quick note on ${input.purpose}. Wanted to check in, see how things are going, and offer help if anything is stuck.

Happy to hop on a call this week.

Cheers,
Videsh`,
  };
  const strategic = {
    optionKey: "C" as const,
    tone: "strategic",
    subject,
    body: `Hi ${first},

I want to align on ${input.purpose} with a clear outcome, owner, and date. If we confirm those three items, we can keep momentum and avoid rework.

Please reply with your preferred path and I will lock the plan.

Regards,
Videsh`,
  };
  return [professional, friendly, strategic];
}

export function kpisFromThreads(
  threads: Pick<ThreadSummary, "folder" | "isRead" | "actionPriority" | "leadTemperature" | "needsReply">[],
) {
  const inbox = threads.filter((t) => t.folder === "inbox" || t.folder === "drafts");
  return {
    total: threads.filter((t) => t.folder !== "trash").length,
    unread: inbox.filter((t) => !t.isRead && t.folder === "inbox").length,
    high: inbox.filter((t) => t.folder === "inbox" && (t.actionPriority === "P0" || t.actionPriority === "P1")).length,
    medium: inbox.filter((t) => t.folder === "inbox" && t.actionPriority === "P2").length,
    low: inbox.filter((t) => t.folder === "inbox" && t.actionPriority === "P3").length,
    hotLeads: inbox.filter((t) => t.folder === "inbox" && t.leadTemperature === "HOT").length,
    warmLeads: inbox.filter((t) => t.folder === "inbox" && t.leadTemperature === "WARM").length,
    pendingReplies: inbox.filter((t) => t.folder === "inbox" && t.needsReply).length,
    spam: threads.filter((t) => t.folder === "spam").length,
  };
}
