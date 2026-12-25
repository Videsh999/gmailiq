# GmailIQ

GmailIQ is a full-stack email intelligence, triage, and operations dashboard. The default workspace is seeded for `videshthota889@gmail.com` and is ready to use on sample data before Gmail OAuth or LLM keys are configured.

Action priority (`P0`–`P3`) and lead temperature (`HOT`, `WARM`, `MEDIUM`, `COLD`, `NOT A LEAD`) are independent classifications on every thread.

## Features

- Executive briefing with live KPI cards, a top-5 action checklist, automation controls, toggleable rules, and a run log
- Inbox slices for All, High, Medium, Low, Hot/Warm leads, Needs Reply, Customer Support, Drafts, Archived, and Spam
- Thread actions: archive, spam, restore, delete, bulk-delete spam, read/unread, star, and reclassify
- Email intelligence, 3-level summaries, and a 3-option draft studio (Professional / Friendly / Strategic)
- Explicit **Approve & Send** confirmation; GmailIQ never auto-sends external mail
- Client profiles, follow-up radar, and an outbound / support composer
- Gmail OAuth endpoints and multi-account isolation

## Local setup

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On first request the app migrates local storage and seeds the sample workspace.

Useful scripts:

```bash
npm run typecheck
npm run build
npm start
```

Local development uses PGlite in `.pglite/` when `DATABASE_URL` is unset. Production hosts that set `DATABASE_URL` use Postgres. Run `npm run build` to apply SQL migrations from `migrations/`.

## Environment variables

Copy `.env.example` and fill in only the values you have. Never commit secrets.

| Variable | Purpose |
| --- | --- |
| `GMAIL_CLIENT_ID` | Google OAuth client ID |
| `GMAIL_CLIENT_SECRET` | Google OAuth client secret |
| `GMAIL_REDIRECT_URI` | Optional. Defaults to `{origin}/api/auth/gmail/callback` |
| `OPENAI_API_KEY` | Optional live OpenAI triage and drafting |
| `XAI_API_KEY` | Optional live xAI triage and drafting |
| `DATABASE_URL` | Optional Postgres URL. Unset locally to use PGlite |

When no LLM key is set, GmailIQ uses the built-in classification, summarization, and 3-option draft engine.

## Google Cloud OAuth setup

1. Create a Google Cloud project and enable the Gmail API.
2. Configure the OAuth consent screen.
3. Create an OAuth client of type **Web application**.
4. Add the authorized redirect URI:
   - Local: `http://localhost:3000/api/auth/gmail/callback`
   - Deployed: `https://<your-host>/api/auth/gmail/callback`
5. Set `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET`.
6. Open **Connect Gmail** and sign in as `videshthota889@gmail.com`.

OAuth routes:

- `GET /api/auth/gmail/start` — begins Google sign-in
- `GET /api/auth/gmail/callback` — stores encrypted tokens for the signed-in account
- `POST /api/gmail/sync` — imports recent inbox threads into the active workspace

Tokens are encrypted with AES-256-GCM before they are stored. The encryption key is generated at runtime and persisted in the database unless `TOKEN_ENCRYPTION_KEY` is supplied by the host.

## Multi-account isolation

Each Gmail or client workspace is an `accounts` row. Threads, messages, drafts, clients, radar items, automation rules, and tokens all carry `account_id`. Switching the active workspace changes every query to that tenant. A second sample workspace, `ops@northstar-client.example`, is seeded so isolation can be checked immediately: its kickoff thread never appears in the primary inbox.

Create another isolated workspace from **Connect Gmail**, then connect that mailbox when OAuth credentials are available.

## Sample data

The first run loads realistic threads for high, medium, and low priority; hot, warm, and cold leads; customer support; drafts; archived mail; and spam. Use the triage filters, draft studio, composer, spam deletion, and automation buttons without connecting Gmail.
