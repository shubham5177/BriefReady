# BriefReady – Evidence-First Project Intelligence
Team Tech Titans · Shubham Madane · PCCOER, Pune

Paste a client's chat/email request. BriefReady splits it into **Confirmed / Unclear / Missing**, links every item to the
exact original wording, flags vague words and conflicts, and generates an editable brief, a deliverables checklist and
prioritised clarification questions.

## Run locally
```bash
npm install
cp .env.example .env.local      # then put your Gemini key in GEMINI_API_KEY
npm run dev                     # http://localhost:3000
npm test                        # validation tests
```
Without `GEMINI_API_KEY` the app runs in **demo mode** (rule-based, no AI) so it always works.
Get a key at https://aistudio.google.com/apikey. Model can be changed with `GEMINI_MODEL`.

## Saved briefs and Turso
BriefReady saves the original request, verified analysis and editable brief. Each browser gets a private session cookie;
its history is not shown to other browser sessions. Saved entries can be reopened, edited, and deleted from the app.
Clearing browser cookies also clears access to that browser session's saved history.
Use **Export PDF** to open the browser print dialog and choose **Save as PDF**. You can also create a view-only,
unlisted share link for a saved brief; links expire after 30 days, can be revoked, and show the saved brief (not the
original client request). Anyone with an active link can view its content, so only share it with intended recipients.
Use **Export DOCX** to download the current editable brief as a Word document. Analysis output can match the request
language automatically or be directed to English, Hindi, or Marathi. Explicit output-language selection applies to
Gemini analysis; the offline rule-based demo remains English.

Analysis requests are limited to five per ten-minute window per client IP (or browser session when no IP header is
available). The counter is stored in the configured SQLite/Turso database so it works across application instances.
When deploying behind a proxy, configure it to set a trustworthy `x-real-ip` or `x-forwarded-for` header.

By default, local development uses SQLite at `data/briefready.db` (ignored by Git). To use a hosted Turso database:

1. Create a Turso database and an access token:
   ```bash
   turso auth login
   turso db create briefready
   turso db show --url briefready
   turso db tokens create briefready
   ```
2. Set both values in `.env.local`:
   ```env
   TURSO_DATABASE_URL=libsql://your-database-name-your-org.turso.io
   TURSO_AUTH_TOKEN=your-database-token
   ```
3. Restart the app. It creates the required table and index automatically.

For Vercel, add `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` under **Project → Settings → Environment Variables**.
Set both for Production (and Preview if preview deployments need persistent history), then redeploy. Add
`GEMINI_API_KEY` there as well if you want AI analysis. Do not expose any of these secrets with a `NEXT_PUBLIC_` prefix.
Vercel deployments intentionally require Turso because serverless local files are not durable.

## Deploy (Vercel)
Push to GitHub → import on vercel.com → add `GEMINI_API_KEY`, `TURSO_DATABASE_URL`, and `TURSO_AUTH_TOKEN`
(and optionally `GEMINI_MODEL`) under Environment Variables → Deploy.

## How the evidence guarantee works
1. `lib/gemini.ts` asks Gemini for strict JSON; every item must carry a **verbatim quote**. Output is parsed with Zod (one retry if invalid).
2. `lib/validate.ts` checks each quote really exists in the pasted text (case/whitespace tolerant).
   - Quote not found → item downgraded to **Unclear / To be confirmed**.
   - "Confirmed" item whose quote contains vague words (modern, ASAP, around…) → downgraded to **Unclear**.
   - Conflicts with invented quotes are dropped.
3. `lib/brief.ts` builds the brief and checklist from **confirmed items only**.
The Gemini and Turso credentials stay on the server. Request text, analysis JSON and editable briefs are stored in the
database (`app/api/analyze/route.ts`, `app/api/history/route.ts`). Session ownership is kept in an HTTP-only cookie.

## Structure
```
app/page.tsx            UI: input, side-by-side view, tabs, brief, checklist, questions
app/api/analyze/route.ts  server route (Gemini or demo)
app/api/export/docx/route.ts Word document export
app/api/history/route.ts saved brief history (list, load, edit, delete)
lib/schema.ts           Zod schemas + types
lib/storage.ts          Turso/local SQLite storage and browser-session ownership
lib/validate.ts         evidence validation (core rule)
lib/vague.ts            vague-word detector
lib/demo.ts             offline rule-based analyser
lib/gemini.ts           Gemini REST call + prompt
lib/brief.ts            brief + checklist generator
tests/validate.test.ts  tests (npm test)
```

DOCX export, shared rate limiting, and multilingual Gemini prompts are implemented.
