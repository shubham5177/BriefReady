# BriefReady – Evidence-First Project Intelligence
Team Tech Titans · Shubham Madane · PCCOER, Pune

Paste a client's chat/email request. BriefReady splits it into **Confirmed / Unclear / Missing**, links every item to the
exact original wording, flags vague words and conflicts, and generates an editable brief, a deliverables checklist and
prioritised clarification questions.

## Run locally
```bash
npm install
npm run dev                     # http://localhost:3000
npm test
npm run build
```
Copy `.env.example` to `.env.local` if you want to configure Gemini or Turso. In PowerShell, run
`Copy-Item .env.example .env.local`; in macOS/Linux shells, run `cp .env.example .env.local`.
Add a Gemini key to `GEMINI_API_KEY` for AI analysis. The app works without it in offline demo mode.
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

## Features
- Analyse pasted client messages into confirmed, unclear, and missing requirements.
- Link supported findings to verified wording in the source; downgrade unsupported or vague evidence.
- Flag likely conflicts and suggest prioritised questions for the client.
- Generate an editable brief and checklist from confirmed details, then save and reopen the brief.
- Keep saved history scoped to a private, HTTP-only browser session; edit or delete saved entries.
- Export the brief through the browser print dialog as PDF or download it as DOCX.
- Create, copy, and revoke unlisted view-only share links that expire after 30 days.
- Choose automatic language matching or English, Hindi, or Marathi for Gemini analysis.
- Run a rule-based demo without an AI key; temporarily fall back to it when Gemini is rate-limited,
  unavailable, or times out.
- Enforce a shared limit of five analysis requests per ten-minute window using SQLite or Turso.

## Technical architecture and implementation
- **Web app:** Next.js 14 App Router and React. `app/page.tsx` provides the single-page workflow;
  `app/share/[token]/page.tsx` renders view-only shared briefs.
- **Analysis API:** `app/api/analyze/route.ts` validates request size and output language, applies the
  shared rate limit, chooses Gemini or the offline analyser, verifies evidence, and saves the result.
- **AI integration:** `lib/gemini.ts` calls Gemini from the server with a structured JSON prompt,
  output-language instructions, one schema-repair retry, and a 20-second request deadline.
- **Evidence validation:** `lib/schema.ts`, `lib/validate.ts`, and `lib/vague.ts` validate the response,
  locate quoted evidence in the source, and downgrade unsupported or vague confirmations.
- **Persistence and sharing:** `lib/storage.ts` uses local SQLite for development or Turso when configured.
  It stores session-owned analyses, share-token hashes, and shared rate-limit state.
- **Exports:** `lib/brief.ts` builds the editable brief; `app/api/export/docx/route.ts` and `lib/docx.ts`
  generate Word files. The PDF action uses the browser's print-to-PDF workflow.

### How the product works
1. A user pastes a client message in the browser and chooses an output language. The UI accepts requests
   from 20 to 8,000 characters.
2. The browser sends the request to `POST /api/analyze`. The server validates the input and consumes one
   rate-limit attempt (five requests per ten-minute window for the detected IP or browser session).
3. If `GEMINI_API_KEY` is configured, the server asks Gemini to return structured JSON. The request has a
   20-second deadline; malformed output can be retried once. Without a key, the rule-based demo analyser
   runs instead. Temporary Gemini rate limits, server errors, and timeouts use the demo analyser with a
   visible warning.
4. Zod validates the response. The evidence validator checks quoted text against the original request,
   downgrades unsupported or vague "confirmed" items to "unclear", and drops conflicts without verified
   evidence.
5. The server generates a brief from confirmed items and saves the original request, analysis, and brief
   under a private session ID in SQLite or Turso. The browser receives a session cookie and displays the
   source, findings, questions, brief, and checklist.
6. Users can edit and save the brief, reopen or delete it from history, copy it, export DOCX, or use the
   browser print dialog for PDF. A saved brief can also be shared through an unlisted, revocable link that
   expires after 30 days.

### API reference
| Method and path | Purpose |
| --- | --- |
| `POST /api/analyze` | Analyse and save request text. JSON body: `{ "text": "...", "language": "auto\|en\|hi\|mr" }`. |
| `GET /api/history` | List saved briefs for the current browser session. |
| `GET /api/history?id=<id>` | Load one saved brief owned by the current session. |
| `PATCH /api/history?id=<id>` | Save edits. JSON body: `{ "briefText": "..." }`. |
| `DELETE /api/history?id=<id>` | Delete the saved brief and its share links. |
| `POST /api/history/share` | Create a share link. JSON body: `{ "analysisId": "..." }`. |
| `DELETE /api/history/share` | Revoke the share link for an analysis. JSON body: `{ "analysisId": "..." }`. |
| `POST /api/export/docx` | Generate a DOCX. JSON body: `{ "briefText": "..." }`. |
| `GET /share/<token>` | Display an active shared brief without exposing the original request. |

History and share endpoints enforce session ownership. Share tokens are random and only their hashes are
stored. The DOCX endpoint accepts non-empty briefs up to 100,000 characters. The browser's PDF action is
client-side and opens the print dialog; it is not a server API endpoint.

### Source map
| Path | Responsibility |
| --- | --- |
| `app/page.tsx` | Main analyzer, saved history, editable brief, checklist, export and share actions. |
| `app/share/[token]/page.tsx` | Public, view-only page for active share tokens. |
| `app/api/analyze/route.ts` | Input validation, rate limiting, analysis selection, evidence validation, and saving. |
| `app/api/history/route.ts` | Session-scoped history listing, loading, editing, and deletion. |
| `app/api/history/share/route.ts` | Share-link creation and revocation. |
| `app/api/export/docx/route.ts` | DOCX request validation and response headers. |
| `lib/schema.ts` | Zod schemas and shared TypeScript types. |
| `lib/storage.ts` | SQLite/Turso schema, session ownership, saved analyses, shares, and rate limits. |
| `lib/gemini.ts` | Gemini prompt, API request, timeout, and response parsing. |
| `lib/demo.ts` | Offline rule-based analysis. |
| `lib/validate.ts`, `lib/vague.ts` | Evidence matching, vague-language checks, and safe downgrades. |
| `lib/brief.ts`, `lib/docx.ts` | Brief/checklist generation and Word document generation. |
| `tests/` | Node tests for analysis, validation, storage, rate limits, and exports. |

The browser sends request text to this app's server. With Gemini configured, the server also sends it to
Google's Gemini API for analysis. Saved request text, analysis JSON, and edited briefs are stored in the
configured database. Keep API credentials server-side and only share a brief link with intended recipients.

## Improvements committed at Round 2
These are the three Round 2 improvements, now included in the project:
1. **DOCX export:** Download the current editable brief as a Word document; malformed and empty exports
   are rejected by the API.
2. **Shared rate limiting:** Enforce five analyses per ten-minute window with a database-backed counter
   so the quota is shared between application instances.
3. **Multilingual Gemini prompts:** Support automatic request-language matching and explicit English,
   Hindi, or Marathi output while preserving source evidence verbatim. The rule-based demo is English-only
   and explains this when another output language is selected.

Round 3 reliability work also bounds each Gemini request to 20 seconds and explicitly switches to the
rule-based analyser on timeout. Brief editing, saving, analysis, and history actions are disabled while a
save is pending so an in-flight save cannot silently mark newer work as saved.

## Testing
Run `npm test` for the Node test suite and `npm run build` for the production build. Tests cover:
- evidence location, fabricated evidence, vague wording, and demo analysis (`tests/validate.test.ts`);
- prompt language rules and Gemini timeout handling (`tests/gemini.test.ts`);
- session-scoped save/load/edit/delete, share-link lifecycle, atomic rate limiting, and the 429 response
  (`tests/storage.test.ts`);
- DOCX response format and invalid export requests (`tests/export.test.ts`).

Before a release, manually verify the browser journey: paste the sample request, analyse it, review source
evidence and open questions, edit and save the brief, refresh and reopen it from history, export DOCX/PDF,
create and revoke a share link, and confirm invalid or too-short input gets a clear message.

## Roadmap
1. Add automated browser-level tests for the full create/edit/refresh/export/share journey and responsive layouts.
2. Persist checklist completion state alongside the saved brief so checked deliverables survive a refresh.
3. Add configurable retention and a user-facing way to clear all saved session data.
4. Evaluate additional analysis languages and improve offline analysis coverage using user-tested examples.

The roadmap is future work, not a claim that these items are already implemented. The app's **Export PDF**
button exports a generated project brief. The separate [Round 3 product submission PDF](./docs/BriefReady-Round-3-Submission.pdf)
covers the product, architecture, Round 2 commitments, testing, and roadmap.

- **Live product:** https://briefready-plum-one.vercel.app
- **Source repository:** https://github.com/shubham5177/BriefReady
