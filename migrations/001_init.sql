create table if not exists schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);

create table if not exists app_secrets (
  name text primary key,
  value text not null
);

create table if not exists accounts (
  id text primary key,
  email text not null unique,
  display_name text not null,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists gmail_tokens (
  account_id text primary key references accounts(id),
  encrypted_access_token text not null,
  encrypted_refresh_token text,
  expiry timestamptz,
  scope text,
  updated_at timestamptz not null default now()
);

create table if not exists workspace_settings (
  key text primary key,
  value text not null
);

create table if not exists threads (
  id text primary key,
  account_id text not null references accounts(id),
  gmail_thread_id text,
  subject text not null,
  snippet text not null,
  from_name text not null,
  from_email text not null,
  from_org text,
  category text not null,
  folder text not null default 'inbox',
  is_read boolean not null default false,
  is_starred boolean not null default false,
  needs_reply boolean not null default false,
  action_priority text not null,
  lead_temperature text not null,
  last_message_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists threads_account_folder_idx on threads (account_id, folder);
create index if not exists threads_account_priority_idx on threads (account_id, action_priority);
create index if not exists threads_account_lead_idx on threads (account_id, lead_temperature);

create table if not exists messages (
  id text primary key,
  thread_id text not null references threads(id),
  account_id text not null references accounts(id),
  from_name text not null,
  from_email text not null,
  to_email text not null,
  body text not null,
  sent_at timestamptz not null,
  is_outbound boolean not null default false
);

create index if not exists messages_thread_idx on messages (thread_id, sent_at);

create table if not exists intelligence (
  thread_id text primary key references threads(id),
  account_id text not null references accounts(id),
  sender_org text,
  category text,
  lead_temperature text,
  action_priority text,
  main_purpose text,
  requirements text,
  questions text,
  commitments text,
  deadlines text,
  commercial text,
  risks text,
  next_action text,
  quick_summary text,
  business_summary text,
  executive_summary text
);

create table if not exists drafts (
  id text primary key,
  account_id text not null references accounts(id),
  thread_id text references threads(id),
  option_key text,
  tone text,
  subject text,
  body text not null,
  status text not null default 'draft',
  kind text not null default 'reply',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists drafts_account_idx on drafts (account_id, status);

create table if not exists clients (
  id text primary key,
  account_id text not null references accounts(id),
  name text not null,
  org text not null,
  email text not null,
  projects text,
  quotations text,
  pending_decisions text,
  commitments text,
  last_contact timestamptz,
  next_follow_up timestamptz,
  status text not null
);

create table if not exists radar_items (
  id text primary key,
  account_id text not null references accounts(id),
  kind text not null,
  title text not null,
  detail text,
  client_id text,
  thread_id text,
  due_at timestamptz,
  severity text not null default 'medium'
);

create table if not exists top_actions (
  id text primary key,
  account_id text not null references accounts(id),
  title text not null,
  detail text,
  thread_id text,
  done boolean not null default false,
  sort_order integer not null
);

create table if not exists automation_rules (
  id text primary key,
  account_id text not null references accounts(id),
  name text not null,
  description text,
  enabled boolean not null default true
);

create table if not exists automation_runs (
  id text primary key,
  account_id text not null references accounts(id),
  job text not null,
  status text not null,
  summary text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists oauth_states (
  state text primary key,
  account_hint text,
  created_at timestamptz not null default now()
);
