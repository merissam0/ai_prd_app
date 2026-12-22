# PRD Helper (ai_prd_app)

Stress-test a PRD before it goes to review. A signed-in product manager pastes a mostly complete PRD (or uploads it as a PDF) and **chats with an AI reviewer** that finds the gaps first, then answers follow-up questions. Each PRD and its whole conversation are saved per user.

The AI feature exists to help one kind of user (a PM about to share a near-final PRD) do one job (find the holes before reviewers do).

## What you can do

![PRD Helper showing an AI review of a sample PRD: numbered gaps with severity pills, a quoted passage, why it matters and a suggested fix](docs/images/ai-review.png)

*The opening review of a sample PRD (made-up content, run on the development project). The reviewer is `anthropic/claude-sonnet-5.5`; every reply shows its model and token counts.*

![A follow-up message with an attached mockup of a sign-up and invoice screen, and the reviewer's reply listing what the mockup misses against the PRD, with the documents it consulted, the model, token counts and cost](docs/images/image-input.png)

*Image input, one real run on the development project with made-up content: the made-up "Parcelo Pro" PRD (`tests/fixtures/rag/parcelo-pro-prd.md`), two made-up product documents, and a made-up mockup of its sign-up and invoice screens (`tests/fixtures/rag/parcelo-signup-mockup.png`, drawn to cover only one of the PRD's three features). The reply compares the picture with the PRD: it notices what the mockup shows (the GBP default, the "Converted from EUR at the daily rate" note, no tax line) and what it leaves out (driver sign-in, invoice editing, payouts). The model's output differs from run to run.*

- **Sign up, sign in, sign out, reset a forgotten password.** Email and password through Supabase Auth, with a show/hide eye on password fields.
- **Add a PRD** by pasting text or choosing a PDF. A PDF's text is extracted in the browser and shown for you to check and edit; the PDF itself is not uploaded or stored. The PRD itself is read as **text only** (no images, designs or tables); images can be attached to follow-up messages (next item).
- **Pick a reviewer lens** when you add the PRD: Skeptical CTO, Customer, or Engineer.
- **Get an opening review**, written onto the page as the model produces it (streaming): the biggest gaps first (each with a severity pill, the quoted PRD passage, why it matters and a suggested fix), then questions to answer before sharing, then what is solid.
- **Attach an image to a follow-up** (PNG, JPEG or WebP): the browser shrinks it (longest side 1568 px, an unverified assumption about what the model needs), it is stored privately for you only, shown in the thread, and sent with the question to the vision model, which can describe or critique it (for example a mockup). The newest four images in the recent thread (the new one included) are sent each time; older ones within the last 20 messages become a text note, and ones before that are not part of the request at all. The image is sent to the AI provider. Limits: one image per message, 4 MB after shrinking, 100 images per user (checked before the model is called, with a clear message); a model without vision support gets its own error message.
- **Keep talking**: three starter prompts appear after the review; follow-up replies stream in too and are rendered as formatted Markdown. Every reply shows the model (as a readable name such as "Claude Sonnet 5.5 (Anthropic)", with the raw OpenRouter slug on hover) and its token counts.
- **Navigation:** header tabs (PRDs: your list at `/prds`; Product documents; a menu button on phones). The logo leads to the dashboard at `/`: two cards (review a PRD, add product documents) above the same list. A new PRD page hints at documents while your library is empty.
- **Product documents** (`/knowledge`): add documents about your existing product (paste text or choose a PDF; text only). The reviewer searches them and uses the passages that match your PRD, so it can spot conflicts with how the product works today. When passages matched, the reply ends with "Documents consulted: …". Your library is private to you and applies to all your PRDs.
- **Delete a PRD** and its conversation (hard delete, behind a confirmation).
- **Light and dark theme** with a header toggle; a signed-out landing page at `/`.

## How the AI feature works

- The model is called **only on the server** (`src/lib/openrouter.ts`, which imports `server-only` so it cannot be bundled for the browser). The key is `OPENROUTER_API_KEY` in `.env.local`; the model is chosen by `OPENROUTER_MODEL` (this project uses `anthropic/claude-sonnet-5.5`).
- `src/lib/chat.ts` builds each request: a system prompt (the reviewer lens and the latest PRD inside `<prd>` tags), the opening review (always kept), the last 20 saved messages, and the new message.
- **Streaming.** Replies come from one endpoint, `POST /api/prds/[id]/reply` (a Route Handler, because Server Actions cannot stream). **Everything is checked, and the daily reply reserved, before the stream starts**: signed in (a dead session gets a 401, not a redirect), input validated, the PRD is yours, an opening review does not already exist, then the daily slot. Then OpenRouter's server-sent events are read by a small parser (`src/lib/sse.ts`, no AI SDK) and sent to the browser as one JSON event per line (`src/lib/reply-events.ts`). The browser (`src/components/use-reply-stream.ts`) shows the text through the same safe Markdown renderer, at most once per animation frame. **A reply is saved only if the model finishes normally** (one insert, with the model and token counts); a mid-reply failure, an empty reply, or a stream that ends before the model's end marker (a dropped connection, not the token limit), or a reader who closes the tab before the model has finished saves nothing and the reserved slot stays used (the tab-close case was checked against a local production build; it is not checked on Vercel). If the reply finished but could not be saved, the user is told so. An opening review is saved only if the thread is still empty at that moment, so two tabs cannot leave two reviews (the later one is thrown away, but its slot is still used).
- The PRD is untrusted text. `<prd` / `</prd` inside it are neutralised and the prompt tells the model to treat it as data. That is a mitigation, not a guarantee.
- Replies are rendered with `react-markdown` + `remark-gfm` with safe settings: raw HTML is skipped, **images are removed** and **links are shown as plain text**, so a prompt-injected PRD cannot make the browser load a model-chosen URL or show a clickable phishing link.
- **Product documents (classic RAG).** A document is split into passages (`chunkText`), each is turned into a vector with OpenRouter's embeddings API (`openai/text-embedding-3-small`, 1536 numbers) and stored in Postgres with `pgvector` (`knowledge_docs`, `knowledge_chunks`, owner-scoped Row Level Security). When the reviewer replies, `prepareReply` first reserves the daily reply, **then** searches: the opening review splits the PRD into at most 8 sections (`splitSections`), embeds them in one call and searches the user's library once per section; a follow-up searches with the question (plus the PRD title). The SQL function `match_knowledge_chunks` (security invoker, cosine distance, no vector index because each library is small) returns the closest passages; weak matches are dropped (`MIN_SIMILARITY`), the rest are merged and added to the system prompt inside `<product_context>` tags as **untrusted reference data**. The titles of the documents used are saved with the reply (`messages.sources`) and shown as "Documents consulted". Search has an 8-second deadline; if it fails the review still runs without documents and says so. A user with no documents costs nothing extra (no embedding call). Limits (in the database, so the API cannot bypass them): 20 documents, 400 passages, 60,000 characters per document and 20 additions per day per user.
- **Privacy of documents:** the text of a document is sent to OpenRouter (and the provider behind it) to be embedded and to be part of replies. Embedding requests ask OpenRouter to use only providers that do not keep the data (`data_collection: "deny"`); the request was accepted, but whether every provider honours it is not verified. The page says this in a note under the add form.
- **Cost guards:** at most 40 reviewer replies per user per UTC day, enforced atomically in the database function `public.reserve_ai_reply` (the cap cannot be reset by deleting a PRD); PRDs up to 40,000 characters; messages up to 4,000; at most 50 PRDs per user; replies capped at 2,000 tokens. A failed AI call still uses up a reservation.

## Tech stack

Next.js 16 (App Router, Cache Components on), TypeScript, Tailwind CSS 4, Supabase (Auth and Postgres with Row Level Security) through `@supabase/ssr`, OpenRouter for the model, zod for validation, `unpdf` for PDF text.

## Run it locally

You need Node.js, a Supabase project, and an OpenRouter API key.

1. **Install:** `npm install`
2. **Environment:** copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Supabase > Project Settings > API Keys; the publishable key is meant for the browser)
   - `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` (server-only; never prefix them with `NEXT_PUBLIC_`)
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is optional (a public Cloudflare Turnstile site key); leave it unset locally and the sign-in/sign-up CAPTCHA is simply not shown

   The Supabase `service_role` key is never used by this app. Do not commit `.env.local`.
3. **Database:** run the migrations in `supabase/migrations/` **in order** in the Supabase SQL Editor. A fresh project needs only these eight: `20261215000000_init`, `20261215010000_ai_usage`, `20261215020000_reserve_ai_reply`, `20261219000000_db_limits`, `20261220000000_explicit_grants`, `20261221000000_knowledge` (product documents: it enables the `vector` extension), `20261222000000_message_cost` (the cost column; run it BEFORE the code that writes `cost_usd`) and `20261222010000_message_images` (the image columns, the private `message-images` bucket and its policies; run it BEFORE the image code, which selects `image_path` on every message). **The knowledge migration must be applied to an environment before this version of the code runs there**: every reply now writes the new `messages.sources` column. The four attachment migrations (`20261216…` to `20261218…`) create things that the last of them removes again, so skip them on a new project (an existing project already ran them). `supabase/verify_rls.sql` has queries to confirm RLS is on for every table.
4. **Supabase dashboard settings:**
   - Authentication > Providers > Email: turn **Confirm email off** for development (the built-in email sender is very limited).
   - Authentication > URL Configuration: set **Site URL** to the address you run on (for example `http://localhost:3200`), because password-reset links are built from it.
   - Authentication > Email Templates > Reset Password: link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`.
5. **Start:** `npm run dev -- -p 3200` and open http://localhost:3200

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Develop, build, serve |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | Type check |
| `npm test` | Unit tests (Node's built-in runner): Markdown safety (renders real Markdown), PDF import rules, auth link rules, route access, theme script, theme contrast, severity parsing |
| `npm run test:integration` | Live cross-user privacy check against your Supabase project (see below) |
| `npm run test:e2e` | Browser tests with Playwright (see below) |

### Browser tests (Playwright)

`npm run test:e2e` builds the app, serves it on port 3210 and drives a real browser (`tests/e2e/`). One-time setup: `npx playwright install chromium`.
- **Signed-out access** (`protected-pages.spec.ts`, free, no account): `/prds/new`, a direct PRD URL and `/reset-password` redirect a signed-out visitor to `/login`; the reply endpoint redirects too and sends no stream; the home page is the landing page, not a PRD list.
- **AI review** (`ai-review.spec.ts`): signs up a throwaway user, submits a made-up PRD, checks that the review **really streams** (it samples the growing text and needs at least two different lengths before the saved reply appears; one run saw 37, from 63 to 3,180 characters), that the reply is saved with the model's token counts (which only exist if the model answered) and is still there after a reload, that the endpoint refuses an unknown PRD (404), an empty message (400) and a second opening review (409) without calling the model, and that a follow-up streams and is saved too. Then a visitor with no session opens that PRD's exact URL and is sent to `/login` without seeing it, and cannot call the endpoint. It makes **two real AI calls per run** and leaves its `att-e2e-*@mailinator.com` user and PRD in the development project (it cannot delete them; remove them now and then). `E2E_SKIP_AI=1 npm run test:e2e` skips it.
- **Navigation** (`navigation.spec.ts`, free): no tabs when signed out; tabs mark the current page; home cards lead to both uploads; the empty-library hint; the phone menu opens, navigates and closes.
- **Product documents** (`rag.spec.ts`): signs up a throwaway user, reviews a made-up PRD with no documents (no "Documents consulted" line), adds a relevant and an unrelated made-up document at `/knowledge`, reviews the same PRD again and checks that the saved reply lists the relevant document and not the unrelated one (that line comes from the search results, so it is deterministic), that it survives a reload, that deleting a document removes it, and that a signed-out visitor cannot open `/knowledge`. Two real model replies and a few embedding calls per run. A negative control (cut-off set to 0.99) made it fail on the sources line, as it should.
- **Safety checks before anything runs** (`playwright.config.ts`, `tests/e2e/target-guard.ts`, unit tested): the base URL must be localhost; `NEXT_PUBLIC_SUPABASE_URL`, read the way `next build` reads it (shell variables, `.env.production.local`, `.env.local`...), must not be the production Supabase project (a denylist of one address: update it if production moves); and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` must be unset (a CAPTCHA widget would block the throwaway sign-up). Otherwise the run stops with a message saying why. It never reuses a server already running on port 3210. It uses the **development** Supabase project and AI key from `.env.local`; the guard cannot tell a development project from some other non-production one, so keep `.env.local` pointed at development.

### Cross-user privacy test

`tests/integration/cross-user-isolation.test.mjs` signs up two throwaway users against the live project and checks that user B cannot read, change or delete user A's data, and cannot attach their own rows to A's PRDs. It needs `.env.local`, all migrations applied, and **Confirm email off**. Run it alone (its tests share state and depend on order). It creates `att-*@mailinator.com` users and insert-only usage rows that it cannot remove; delete those users in Supabase now and then.

## Security model

- **Row Level Security on every table** (`prds`, `prd_versions`, `messages`, `user_settings`, `ai_usage`), with owner-scoped policies `to authenticated` using `(select auth.uid()) = user_id` and an index on `user_id`. Child tables use composite foreign keys `(parent_id, user_id)`, so a row can only point at a parent the same user owns.
- **Signed-out visitors** are redirected to `/login` by `src/proxy.ts`, but that is a convenience, not the lock: every data function and Server Action calls `requireUser()` (which uses `getUser()`), and RLS is the final lock. Only the landing page and the sign-in, sign-up, password and email-link pages are open.
- All database access goes through one server-only layer, `src/lib/data.ts`, as the signed-in user. There is no Supabase client in the browser, only the session cookie.
- Server Actions validate input with zod. Auth errors are logged by code on the server; users see generic messages (and the forgot-password answer never says whether an email has an account).
- Email links (password reset, sign-up confirmation) land on a page with a **Continue button**, and only the button spends the one-time token, because email security scanners open links before people do. Only `recovery` and `email` link types are accepted, with fixed destinations.
- **Sign-up bot protection (Cloudflare Turnstile).** The sign-in, sign-up, forgot-password and resend-confirmation forms include a Turnstile widget. It runs a non-interactive check in the browser (the user sees "Verifying", then "Success") and puts a one-time token in the form. The server passes the token to Supabase, which verifies it with Cloudflare; the Turnstile **secret key lives only in the Supabase dashboard**, never in this app. Why: every account gets 40 AI replies a day, so scripted throwaway accounts would multiply the AI bill. It makes scripted mass sign-ups harder; it does not verify email addresses or stop a determined attacker (the daily cap and the AI key's credit limit are the backstops). It is switched on by `NEXT_PUBLIC_TURNSTILE_SITE_KEY`; unset, no widget is shown (local development).
- Secrets live only in `.env.local` (and, in production, the hosting provider's environment variables). The only variables the browser sees are the Supabase URL, the Supabase publishable key and the public Turnstile site key.

More detail, and the reasoning behind each choice, is in `AGENTS.md` and `docs/PLAN.md`.

## Project layout

```
src/app/            pages, Server Actions and the streaming reply endpoint (login, signup, forgot/reset password, auth/confirm, prds/..., api/prds/[id]/reply)
src/components/     forms, Markdown message, landing page, theme toggle
src/lib/            data layer (data.ts), chat/prompt building, OpenRouter client, limits, schemas, theme, UI tokens
supabase/           migrations and RLS verification queries
tests/              unit tests and the live cross-user test
docs/               PLAN.md, design docs (docs/superpowers), review reports (docs/reviews)
```

## Submission (Sprint 3 project)

Where each handed-in item lives:

| Item | Where |
|---|---|
| Repository | this repository |
| Live app (incognito check) | https://ai-prd-app.vercel.app. Signed out, any `/prds/...` URL (including a direct link to a PRD) redirects to `/login`; only the landing, sign-in, sign-up and password pages are open. |
| Merged pull requests with `ai-code-reviewer` reports | The development happened in a separate repository; see [all merged pull requests](https://github.com/merissam0/ai_prd_app/pulls?q=is%3Apr+is%3Amerged) (private; reviewer needs access). The reports are saved in [`docs/reviews/`](docs/reviews/), for example PR #14 (sign-up CAPTCHA), #15 (explicit table grants) and #17 (Content-Security-Policy), each also posted as a comment on its PR. The reviewer agent itself is defined in [`.claude/agents/`](.claude/agents/). |
| `AGENTS.md` | [`AGENTS.md`](AGENTS.md): the generated Next.js notes plus app-specific rules |
| README | this file: what it does, live URL, running locally and environment variables, limits |
| Screenshot of the AI feature | [`docs/images/ai-review.png`](docs/images/ai-review.png), also shown at the top of "What you can do" |

### Merged pull requests in the development repository

Titles and dates come from the repository's merged pull requests (32 at the time of writing). The last column links the `ai-code-reviewer` (or, for #13, security scan) report saved in this repository; "none recorded" means no report file exists for that PR (for #2, the fixes answered the PR #1 reports; #20 only merged histories and a screenshot).

| PR | Title | Merged | Review report |
|---|---|---|---|
| [#1](https://github.com/merissam0/ai_prd_app/pull/1) | feat: auth, PRD chat with OpenRouter, saved history (vertical slice) | 2026-12-15 | [1](docs/reviews/2026-12-15-pr1-ai-code-review.md), [2](docs/reviews/2026-12-15-pr1-ai-code-review-2.md), [3](docs/reviews/2026-12-15-pr1-ai-code-review-3.md) |
| [#2](https://github.com/merissam0/ai_prd_app/pull/2) | fix: address ai-code-reviewer findings from PR 1 (atomic cap, guards, docs) | 2026-12-16 | none recorded |
| [#3](https://github.com/merissam0/ai_prd_app/pull/3) | feat: image attachments | 2026-12-16 | [report](docs/reviews/2026-12-16-pr3-image-attachments-review.md) |
| [#4](https://github.com/merissam0/ai_prd_app/pull/4) | feat: PDF attachments | 2026-12-16 | [report](docs/reviews/2026-12-16-pr4-pdf-attachments-review.md) |
| [#5](https://github.com/merissam0/ai_prd_app/pull/5) | feat: upload a PDF as the PRD (text only) | 2026-12-16 | [report](docs/reviews/2026-12-16-pr5-pdf-as-prd-review.md) |
| [#6](https://github.com/merissam0/ai_prd_app/pull/6) | chore: remove image and PDF attachments (text only) | 2026-12-16 | [report](docs/reviews/2026-12-16-pr6-remove-attachments-review.md) |
| [#7](https://github.com/merissam0/ai_prd_app/pull/7) | test: cross-user privacy check (bonus) | 2026-12-16 | [report](docs/reviews/2026-12-16-pr7-cross-user-isolation-review.md) |
| [#8](https://github.com/merissam0/ai_prd_app/pull/8) | feat: forgot password, show/hide password, sign-up email confirmation (toggle off) | 2026-12-16 | [report](docs/reviews/2026-12-16-pr8-password-reset-review.md) |
| [#9](https://github.com/merissam0/ai_prd_app/pull/9) | feat: conversational wording, Markdown-rendered replies, structured review, starter prompts | 2026-12-16 | [report](docs/reviews/2026-12-16-pr9-conversation-and-markdown-review.md) |
| [#10](https://github.com/merissam0/ai_prd_app/pull/10) | feat: Modern SaaS redesign, light/dark toggle, landing page, severity pills | 2026-12-17 | [report](docs/reviews/2026-12-16-pr10-redesign-review.md) |
| [#11](https://github.com/merissam0/ai_prd_app/pull/11) | docs: write the README | 2026-12-17 | none recorded |
| [#12](https://github.com/merissam0/ai_prd_app/pull/12) | chore: deploy prep (security headers, maxDuration for the reviewer call) | 2026-12-17 | none recorded |
| [#13](https://github.com/merissam0/ai_prd_app/pull/13) | fix: findings from the Supabase, Next.js and Vercel security scans | 2026-12-17 | [report](docs/reviews/2026-12-17-security-scans.md) |
| [#14](https://github.com/merissam0/ai_prd_app/pull/14) | feat: Cloudflare Turnstile CAPTCHA on the auth forms | 2026-12-17 | [report](docs/reviews/2026-12-17-pr14-turnstile-review.md) |
| [#15](https://github.com/merissam0/ai_prd_app/pull/15) | fix: explicit table privileges for the signed-in role; go-live lessons | 2026-12-17 | [report](docs/reviews/2026-12-17-pr15-explicit-grants-review.md) |
| [#16](https://github.com/merissam0/ai_prd_app/pull/16) | docs: README states the unverified-email and reset-email limits of the production setup | 2026-12-17 | none recorded |
| [#17](https://github.com/merissam0/ai_prd_app/pull/17) | feat: Content-Security-Policy in Report-Only mode | 2026-12-17 | [report](docs/reviews/2026-12-17-pr17-csp-report-only-review.md) |
| [#18](https://github.com/merissam0/ai_prd_app/pull/18) | feat: PRD Helper name and app icon | 2026-12-18 | [report](docs/reviews/2026-12-18-pr18-name-and-icon-review.md) |
| [#19](https://github.com/merissam0/ai_prd_app/pull/19) | docs: explain the sign-up CAPTCHA in the README | 2026-12-19 | none recorded |
| [#20](https://github.com/merissam0/ai_prd_app/pull/20) | chore: sync with the course repository | 2026-12-19 | none recorded |
| [#21](https://github.com/merissam0/ai_prd_app/pull/21) | feat: show a readable model name on each reply | 2026-12-19 | [report](docs/reviews/2026-12-18-pr21-readable-model-name-review.md) |
| [#22](https://github.com/merissam0/ai_prd_app/pull/22) | test: Playwright browser tests for signed-out access and the AI review | 2026-12-19 | [report](docs/reviews/2026-12-18-pr22-playwright-tests-review.md) |
| [#23](https://github.com/merissam0/ai_prd_app/pull/23) | docs: refresh the merged pull request table to 22 PRs | 2026-12-19 | none recorded |
| [#24](https://github.com/merissam0/ai_prd_app/pull/24) | feat: stream AI replies | 2026-12-19 | [report](docs/reviews/2026-12-19-streaming-review.md) |
| [#25](https://github.com/merissam0/ai_prd_app/pull/25) | docs: add PRs #23 and #24 to the merged pull request table | 2026-12-19 | none recorded |
| [#26](https://github.com/merissam0/ai_prd_app/pull/26) | feat: product documents (classic RAG) | 2026-12-21 | [report](docs/reviews/2026-12-21-rag-review.md) |
| [#27](https://github.com/merissam0/ai_prd_app/pull/27) | docs: add PRs #25 and #26 to the merged pull request table | 2026-12-21 | none recorded |
| [#28](https://github.com/merissam0/ai_prd_app/pull/28) | feat: header tabs, home cards and hints for product documents | 2026-12-21 | [report](docs/reviews/2026-12-21-nav-review.md) |
| [#29](https://github.com/merissam0/ai_prd_app/pull/29) | docs: add PRs #27 to #29 to the merged pull request table | 2026-12-21 | none recorded |
| [#30](https://github.com/merissam0/ai_prd_app/pull/30) | feat: redesign the product documents page | 2026-12-21 | none recorded (see #31) |
| [#31](https://github.com/merissam0/ai_prd_app/pull/31) | fix: apply the review of the documents page; clearer upload copy | 2026-12-21 | [report](docs/reviews/2026-12-21-knowledge-page-review.md) |
| [#32](https://github.com/merissam0/ai_prd_app/pull/32) | feat: a PRDs page, and the logo opens the dashboard | 2026-12-21 | none recorded |
| [#33](https://github.com/merissam0/ai_prd_app/pull/33) | feat: show the cost OpenRouter reports for each reply | 2026-12-21 | `docs/reviews/2026-12-22-cost-review.md` |
| [#34](https://github.com/merissam0/ai_prd_app/pull/34) | feat: attach an image to a follow-up message | 2026-12-22 | `docs/reviews/2026-12-22-images-review.md` |
| [#35](https://github.com/merissam0/ai_prd_app/pull/35) | feat: hint on the new-PRD page that images can be attached to follow-ups | 2026-12-22 | none recorded (one-line text change) |
| [#36](https://github.com/merissam0/ai_prd_app/pull/36) | docs: screenshot of image input in the README | 2026-12-22 | none recorded (docs only) |
| [#37](https://github.com/merissam0/ai_prd_app/pull/37) | docs: a realistic image example in the README | 2026-12-22 | none recorded (docs and a test fixture only) |
| [#38](https://github.com/merissam0/ai_prd_app/pull/38) | fix: say so when a reply is cut off at the token limit | 2026-12-22 | `docs/reviews/2026-12-22-truncated-replies-review.md` |
| [#39](https://github.com/merissam0/ai_prd_app/pull/39) | fix: hidden reasoning no longer eats the reply token cap | 2026-12-22 | none recorded (small fix, checked live) |

Optional tasks done: **model shown per reply** (each reply shows a readable model name and its token counts when they were recorded), **cost per reply** (the cost OpenRouter reports for that call, shown next to the token counts, e.g. `$0.0123`; stored in `messages.cost_usd`; it is OpenRouter's number, not a calculation, replies saved before this feature show tokens only, the small document-search call is not included, and failed or interrupted replies are never saved, so what they cost is not shown; a reply cut off by the token limit is saved with its cost), **streaming replies** (see "How the AI feature works"), **deployed to Vercel** (the live URL above), **Playwright tests** (`npm run test:e2e`, see "Browser tests"), **classic RAG over the user's product documents** (see "How the AI feature works"), and the **cross-user privacy tests** (`tests/integration/`, now also covering the documents). Not done: a remaining-replies indicator or a running total (the daily cap itself is enforced in the database), agentic RAG. Image attachments (multimodal input) were built and then removed on purpose (see "Not built, and known limits").

## How it was built

Each feature went on its own branch and merged through a pull request (39 merged in total at the time of writing). **Click through the pull request history here:** [merged pull requests in the development repository](https://github.com/merissam0/ai_prd_app/pulls?q=is%3Apr+is%3Amerged) (a public repository). The pull requests themselves exist only in that repository; this repository has the same commits. Before each PR an `ai-code-reviewer` pass ran, and most later PRs also had a security review; the reports are recorded in `docs/reviews/`, along with what was fixed and what was deliberately left. `AGENTS.md` keeps the generated Next.js notes and adds app-specific rules for future work.

## Not built, and known limits

- **Not built:** a Stop button and resuming a reply after a reload, a custom reviewer rubric, switching the lens mid-conversation, and PRD revisions (version 2 of the same PRD). The database has tables and columns for some of these (`user_settings`, `prd_versions`), but the app does not use them yet. Per-PRD image and PDF *attachments* were built and then removed on purpose; images now exist only as one optional image on a follow-up message.
- **Images limits:** the model may misread an image; an image goes to OpenRouter and its provider; a file with a valid image header but broken content is only caught by the provider, after the reply slot is spent; direct calls to the storage API can store files with no message (the per-user cap counts messages, not files), and a failed cleanup, a crash between upload and save, or deleting a user can leave unreferenced files in the private bucket (accepted gap, like the usage tables; a periodic sweep would close it); a model without vision support makes any thread that contains images fail with a message saying so.
- **Reviewer output is a request, not a guarantee:** the model usually follows the review layout, but the renderer works with any Markdown.
- **Content-Security-Policy is Report-Only: today it protects nothing.** It only logs what it would block (in each visitor's browser console); the framing and sniffing protection currently comes from the separate security headers. Once enforced it would limit framing, plugins, form targets and where the page can connect or load images from, but not script injection: scripts must allow `'unsafe-inline'` because Next.js's nonce approach is incompatible with this app's Cache Components. Details, what to test first, and the one-line switch are in `AGENTS.md`.
- **Email addresses are not verified (current production setup).** The live site uses Supabase's built-in email sender because there is no domain yet to send from. That sender only delivers to members of the Supabase organization, so **"Confirm email" is switched off**: anyone can create an account with any address, without proving they own it, and a mistyped address can never be recovered. For the same reason **password-reset emails only reach organization members**. Everyone else who forgets a password is locked out (the form still says "if that email has an account, we've sent a link", on purpose, so it cannot be used to find out who has an account). This is fine for a class project with a few known users and not for real users. The fix is a domain, a custom SMTP provider, and turning Confirm email back on (ordered steps in `AGENTS.md`, "Deploy checklist"). Abuse protection meanwhile: a Cloudflare Turnstile CAPTCHA on sign-in, sign-up and password reset, a per-user daily reply cap, and a credit limit on the production AI key. None of these verify email ownership.
- **Deployment:** live on Vercel (https://ai-prd-app.vercel.app) with its own Supabase project and AI key, separate from development; every merge to `main` deploys to production automatically. A new Supabase project needs the five migrations above, the last of which grants table privileges explicitly (a new project grants none by default, and every signed-in query fails without it); `AGENTS.md` has the go-live lessons.
- **Product documents limits:** retrieval is similarity search, so it can miss a relevant passage or return a loosely related one, and the model may still misread or ignore what it is given. "Documents consulted" lists the passages that were **given to the model**, not proof that it relied on them. The similarity cut-off (0.40) was measured once, on made-up documents about a fictional product, not on real ones. Text only (images, diagrams and tables in a PDF are lost). The whole library applies to every PRD (no per-PRD choice). Changing the embedding model would need every passage re-embedded (not built). A vague follow-up ("what about the second one?") searches poorly. A search that fails or times out is shown as a notice and the reply runs without documents.
- **Long replies:** a reply is limited to 4,000 output tokens (the model's hidden reasoning counts toward them, so it is asked to reason briefly). If the model hits the limit the reply is still saved, with a note at the end saying it was cut off and inviting you to ask it to continue (the limit was not raised: longer replies risk the 50-second model budget, after which nothing is saved).
- **Streaming limits:** a reply interrupted by a closed tab, a lost connection or the 50-second limit is not saved, and its daily slot stays used. Reloading the page while the very first review is being written starts it again and can use a second slot. Whether the model stops billing when the browser leaves depends on the provider (OpenRouter's documentation lists Anthropic as supported, others are not). Half-written Markdown can look odd for a moment. The 60-second function limit also ends a very slow stream.
- **Other trade-offs:** the password-reset page works for any signed-in session without asking for the current password; two tabs that start the same first review within seconds can each use a daily slot (only one review is kept). See `docs/PLAN.md` and the review reports for the rest.
