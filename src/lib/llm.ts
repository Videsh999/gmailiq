import type { ActionPriority, LeadTemperature } from "./types";
import { buildIntelligence, classifyThread, generateComposeOptions, generateReplyOptions } from "./engine";

export function llmStatus(): { configured: boolean; provider: string | null } {
  if (process.env.XAI_API_KEY?.trim()) return { configured: true, provider: "xai" };
  if (process.env.OPENAI_API_KEY?.trim()) return { configured: true, provider: "openai" };
  return { configured: false, provider: null };
}

async function completeJson<T>(prompt: string): Promise<T | null> {
  const status = llmStatus();
  if (!status.configured) return null;

  const isXai = status.provider === "xai";
  const url = isXai ? "https://api.x.ai/v1/chat/completions" : "https://api.openai.com/v1/chat/completions";
  const key = isXai ? process.env.XAI_API_KEY!.trim() : process.env.OPENAI_API_KEY!.trim();
  const model = isXai ? "grok-3-mini" : "gpt-4o-mini";

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are GmailIQ, an email intelligence engine. Return only valid JSON. Never include secrets.",
          },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (!content) return null;
    return JSON.parse(content) as T;
  } catch {
    return null;
  }
}

export async function classifyWithFallback(input: {
  subject: string;
  body: string;
  fromEmail: string;
  fromOrg?: string | null;
  categoryHint?: string;
}) {
  const builtin = classifyThread({
    subject: input.subject,
    body: input.body,
    fromEmail: input.fromEmail,
    fromOrg: input.fromOrg,
    categoryHint: input.categoryHint,
  });
  const llm = await completeJson<{
    actionPriority?: ActionPriority;
    leadTemperature?: LeadTemperature;
    category?: string;
    needsReply?: boolean;
    isSpam?: boolean;
  }>(
    `Classify this email. Keep action priority independent from lead temperature.
Return JSON keys: actionPriority (P0|P1|P2|P3), leadTemperature (HOT|WARM|MEDIUM|COLD|NOT_A_LEAD), category, needsReply, isSpam.
Subject: ${input.subject}
From: ${input.fromEmail}
Body: ${input.body.slice(0, 4000)}`,
  );
  if (!llm) return builtin;
  return {
    actionPriority: llm.actionPriority ?? builtin.actionPriority,
    leadTemperature: llm.leadTemperature ?? builtin.leadTemperature,
    category: llm.category ?? builtin.category,
    needsReply: llm.needsReply ?? builtin.needsReply,
    isSpam: llm.isSpam ?? builtin.isSpam,
  };
}

export async function intelligenceWithFallback(thread: {
  subject: string;
  fromName: string;
  fromEmail: string;
  fromOrg: string | null;
  category: string;
  actionPriority: ActionPriority;
  leadTemperature: LeadTemperature;
  body: string;
}) {
  const builtin = buildIntelligence(thread);
  const llm = await completeJson<Partial<typeof builtin> & { requirements?: string[] }>(
    `Produce email intelligence JSON with keys: senderOrg, category, leadTemperature, actionPriority, mainPurpose, requirements (array), questions (array), commitments (array), deadlines (array), commercial, risks (array), nextAction, quickSummary, businessSummary, executiveSummary.
Keep action priority independent from lead temperature.
Email from ${thread.fromName} <${thread.fromEmail}>
Subject: ${thread.subject}
Body: ${thread.body.slice(0, 5000)}`,
  );
  if (!llm) return builtin;
  return {
    ...builtin,
    ...llm,
    requirements: llm.requirements ?? builtin.requirements,
    questions: llm.questions ?? builtin.questions,
    commitments: llm.commitments ?? builtin.commitments,
    deadlines: llm.deadlines ?? builtin.deadlines,
    risks: llm.risks ?? builtin.risks,
  };
}

export async function repliesWithFallback(input: {
  fromName: string;
  subject: string;
  body: string;
  actionPriority: ActionPriority;
  leadTemperature: LeadTemperature;
  nextAction: string;
}) {
  const builtin = generateReplyOptions(input);
  const llm = await completeJson<{ options?: { optionKey: "A" | "B" | "C"; tone: string; body: string }[] }>(
    `Write three reply drafts as JSON: { "options": [ { "optionKey": "A", "tone": "professional", "body": "..." }, { "optionKey": "B", "tone": "friendly", "body": "..." }, { "optionKey": "C", "tone": "strategic", "body": "..." } ] }
Sign as Videsh. Do not send. Thread from ${input.fromName}, subject ${input.subject}. Body: ${input.body.slice(0, 3000)}`,
  );
  if (!llm?.options || llm.options.length < 3) return builtin;
  return llm.options.slice(0, 3);
}

export async function composeWithFallback(input: { toName: string; purpose: string; kind: "outreach" | "support" }) {
  const builtin = generateComposeOptions(input);
  const llm = await completeJson<{
    options?: { optionKey: "A" | "B" | "C"; tone: string; subject: string; body: string }[];
  }>(
    `Write three ${input.kind} drafts as JSON with options A professional, B friendly, C strategic. Recipient ${input.toName}. Purpose: ${input.purpose}. Sign as Videsh.`,
  );
  if (!llm?.options || llm.options.length < 3) return builtin;
  return llm.options.slice(0, 3);
}
