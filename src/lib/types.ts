export type ActionPriority = "P0" | "P1" | "P2" | "P3";
export type LeadTemperature = "HOT" | "WARM" | "MEDIUM" | "COLD" | "NOT_A_LEAD";
export type Folder = "inbox" | "archived" | "spam" | "drafts" | "sent" | "trash";
export type ThreadFilter =
  | "all"
  | "high"
  | "medium"
  | "low"
  | "leads"
  | "needs_reply"
  | "support"
  | "drafts"
  | "archived"
  | "spam";

export type Account = {
  id: string;
  email: string;
  displayName: string;
  isSample: boolean;
  connected: boolean;
};

export type ThreadSummary = {
  id: string;
  accountId: string;
  subject: string;
  snippet: string;
  fromName: string;
  fromEmail: string;
  fromOrg: string | null;
  category: string;
  folder: Folder;
  isRead: boolean;
  isStarred: boolean;
  needsReply: boolean;
  actionPriority: ActionPriority;
  leadTemperature: LeadTemperature;
  lastMessageAt: string;
};

export type Message = {
  id: string;
  threadId: string;
  fromName: string;
  fromEmail: string;
  toEmail: string;
  body: string;
  sentAt: string;
  isOutbound: boolean;
};

export type Intelligence = {
  threadId: string;
  senderOrg: string;
  category: string;
  leadTemperature: LeadTemperature;
  actionPriority: ActionPriority;
  mainPurpose: string;
  requirements: string[];
  questions: string[];
  commitments: string[];
  deadlines: string[];
  commercial: string;
  risks: string[];
  nextAction: string;
  quickSummary: string;
  businessSummary: string;
  executiveSummary: string;
};

export type Draft = {
  id: string;
  accountId: string;
  threadId: string | null;
  optionKey: string | null;
  tone: string | null;
  subject: string | null;
  body: string;
  status: string;
  kind: string;
  updatedAt: string;
};

export type ClientProfile = {
  id: string;
  name: string;
  org: string;
  email: string;
  projects: string[];
  quotations: string[];
  pendingDecisions: string[];
  commitments: string[];
  lastContact: string | null;
  nextFollowUp: string | null;
  status: string;
};

export type RadarItem = {
  id: string;
  kind: string;
  title: string;
  detail: string | null;
  clientId: string | null;
  threadId: string | null;
  dueAt: string | null;
  severity: string;
};

export type TopAction = {
  id: string;
  title: string;
  detail: string | null;
  threadId: string | null;
  done: boolean;
  sortOrder: number;
};

export type AutomationRule = {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
};

export type AutomationRun = {
  id: string;
  job: string;
  status: string;
  summary: string | null;
  startedAt: string;
  finishedAt: string | null;
};

export type Kpis = {
  total: number;
  unread: number;
  high: number;
  medium: number;
  low: number;
  hotLeads: number;
  warmLeads: number;
  pendingReplies: number;
  spam: number;
};

export type WorkspacePayload = {
  account: Account;
  accounts: Account[];
  kpis: Kpis;
  actions: TopAction[];
  rules: AutomationRule[];
  runs: AutomationRun[];
  oauthConfigured: boolean;
  llmConfigured: boolean;
  llmProvider: string | null;
  sampleMode: boolean;
};
