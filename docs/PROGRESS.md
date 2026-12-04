# NERGY Demo — Progress

Update this at the end of every session. See `CLAUDE.md` for scope and rules.
Legend: [x] done and verified · [~] built and unit/integration-tested, browser check pending · [ ] not started

## Step 1 — Foundation + seed data

- [x] `git init`, `.gitignore`, `.gitattributes` (LF), planning docs committed
- [x] Next.js 16 App Router + TypeScript strict, ESLint, Prettier
- [x] Tailwind 4 + shadcn/ui (Radix), `--brand` CSS variable, light/dark tokens
- [x] Scripts: `lint`, `typecheck`, `test`, `db:dev`, `db:migrate`, `db:diff`, `seed`
- [x] `.env.example` (DATABASE_URL, AUTH_SECRET, ANTHROPIC_API_KEY, AI_MODEL, DEMO_MODE, DEMO_TODAY, SEED_DEMO_PASSWORD)
- [x] Prisma 7 schema + first migration (append-only AuditLog trigger), local `prisma dev` database
- [x] `can(user, permission, resource)` + scoping filters + unit tests (teacher arm/subject, HOD department, parent children, student self)
- [x] `action()` / `route()` wrappers; test fails if any server action or route skips them
- [x] Audit helper: transaction-only `writeAudit()`, no update/delete, DB trigger
- [x] Seed: Greenfield Model College, 2025/2026 (First/Second published, Third in progress), JSS1–SS3 × A/B, 25 students/arm, 9 subjects/arm, 15 teachers, parents, attendance, planted cases; deterministic
- [x] Auth.js credentials login, demo-accounts panel (`DEMO_MODE`), proxy redirect to `/login`
- [x] App shell: role-aware sidebar, top bar with school name, term switcher, notifications, theme toggle, user menu, mobile drawer
- [x] Academic setup: sessions/terms, classes/arms, subjects/departments/HODs, teacher assignments, grading scheme editor (live validation), school settings
- [x] Student directory (search, class/gender filters, phone cards), student profile (restricted DOB/guardian contacts), teacher directory

## Step 2 — Results workflow

- [x] `lib/results.ts`: totals, grades, averages, ties (1, 2, 2, 4), promotion rule, cell parsing + tests
- [x] `lib/workflow.ts`: transitions, permissions per step, no self-review, no unpublish + tests
- [x] Lock tests (integration): every non-DRAFT status rejects score edits; unassigned teacher rejected; LOCKED rejects corrections; no move out of PUBLISHED
- [x] Audit tests (integration): one row per changed cell, `score.rejected` for 105, none when refused, correction records old/new/user/reason, DB rejects UPDATE/DELETE
- [x] Illegal transition tests (integration): approve before review, wrong role, HOD reviewing own sheet, return without note, submit with missing scores
- [x] Privacy tests (integration): parent can't reach another child's report card; report cards refuse unpublished terms
- [x] Score entry grid: keyboard nav, paste from Excel, debounced auto-save + indicator, red cells with tooltip, live totals/grades/positions, summary bar, sticky name column on phones
- [x] Sheet page: workflow stepper, action bar (submit/review/approve/publish/return), history, correction requests
- [x] Approvals queue per role, completion % per class, bulk approve/publish per arm, Close term
- [x] Corrections: request (teacher/HOD/admin) → Principal approves/rejects
- [x] Audit log page with filters (text, action type, user, dates) and before/after details
- [x] Report comments (class teacher, principal), locked on publication
- [x] PDF report card + arm zip + QR → public verify page (Genuine / Superseded)
- [x] Portal: children switcher, published results by term, attendance, trend chart, report-card download, notifications

## Step 3 — Dashboards + AI

- [x] Analytics layer (`lib/analytics`): SQL totals per student/subject, Decimal aggregation, scoped by `resultSheetWhere` + tests on fixtures and against an independent count
- [x] Dashboard: KPIs (students, teachers, published %, average, pass rate, attendance) with change vs last term, subject bars, term trend, class comparison, needs-attention panel; teachers see their own scope
- [x] Class dashboard (`/classes/[armId]`): KPIs, histogram per subject, student × subject heatmap, support indicators
- [x] Student page insights: summary, trend, strongest/weakest with change, attendance, support indicators
- [x] Every chart has a skeleton (Suspense) and an empty state; checked at 375px
- [x] `lib/anomalies.ts` rules + tests; all three planted cases caught (identical sheet, 41-point jump, refused 105); flags on submit, in the seed, on the sheet's Flags tab and in the approvals queue; confirm / dismiss with note; review blocked while flags are open (G6)
- [x] `lib/risk.ts` at-risk scoring + interventions + tests
- [x] `lib/ai.ts`: server-only, structured output, tool loop, data wrapping, server-side refusal fallback, AiOutput logging, rule-based fallbacks; mocked tests
- [x] AI teacher comments: per student and whole class, tone, accept / edit / reject / regenerate, saved via the comment service (locks + audit); on the sheet's Comments tab and the Report comments page; subject remarks print on report cards
- [x] AI performance summary (on request, cached while facts are unchanged)
- [x] Ask NERGY (leadership): typed tools, tables/charts from tool results, quick questions without AI, history
- [x] Per-feature AI switches in School settings
- [ ] **Live AI check (deferred by the user, 2026-10-01)**: proceed without a key; the AI features run in their labelled rule-based fallback mode. When a key is added to `.env`: whole-class suggestions on a draft sheet, a student summary, three Ask NERGY questions.

## Step 4 — Polish + deploy

- [x] Empty, loading and error states everywhere (`loading.tsx`, `error.tsx`, `not-found.tsx`, `global-error.tsx`)
- [x] Mobile pass on every screen (score entry, dashboards, portal): every page at 375px for all six demo roles, no horizontal page scroll
- [x] Dark mode contrast pass, accessibility pass (keyboard, labels, focus): skip links, focusable `main`, muted text at 4.5:1, reduced motion, an `h1` on every page
- [x] Rate limiting on AI routes and login (database-backed fixed windows, `lib/rate-limit.ts`)
- [x] Demo script (`docs/DEMO-SCRIPT.md`): click path per role, ~10 minutes, with the reset step
- [x] Project README (setup, commands, environment, deploy)
- [x] Security headers (`next.config.ts`); production build (`npm run build`) passes
- [x] Landing page at `/` (decision S4-A): hero, value proposition, five feature sections with live previews, Try the demo; `/start` routes signed-in users
- [x] Demo mode: banner on every page; Super Admin "Reset demo data" restoring the `demo_snapshot` schema (49 s locally, foreign-key checks skipped where allowed); nightly Vercel Cron with `CRON_SECRET`; guards against renaming the school or taking work from demo accounts
- [x] Confirm dialogs: submit, review, approve, publish, publish all, close term (Step 2) and now approving corrections
- [x] Speed: indexes for audit filters and AI suggestion lookups; student/portal results in one query instead of one per term; report card 1.1–1.6 s per student on the local database (target under 3 s)
- [x] Security: login and Ask NERGY (typed and quick questions) rate-limited; every action validates with zod and route params are checked; security headers; production bundle scanned: no keys, secrets, database URL, Anthropic SDK or bcrypt in client code
- [x] Playwright end-to-end test of the demo story (`npm run test:e2e`): passes in 5.7 min locally, resetting the demo before and after
- [x] `docs/DEPLOY.md` (exact steps and env vars) and README (demo accounts, local setup, production roadmap)
- [x] Final lint / typecheck / unit tests green (157), production build passes
- [x] **Deployed** to https://nergy-pi.vercel.app (Vercel project `ediomoesu445-1210/nergy`, Neon us-east-2): 5 migrations, seed with snapshot (about 9 min from here), env vars `DATABASE_URL`, `AUTH_SECRET`, `CRON_SECRET`, `DEMO_MODE`, `DEMO_TODAY`; `.vercelignore` keeps `.env`, scratch files and the root PDFs out of the upload
- [x] **Live smoke test:** landing, login and verify public; `/dashboard` and downloads redirect when signed out; cron 401 without the secret; HSTS and security headers. Every demo account signs in and lands correctly. Principal: dashboard, Ask NERGY quick question, broadsheet PDF (5 s). Admin: approvals, audit, settings, JSS1A report-card zip (25 PDFs, 20 s). HOD: jump flag on SS2A Mathematics. Teacher: grid, comments, traits, broadsheet. Student: own PDF 200, another student's 403. Parent: both children, Tobenna's PDF, QR verify page "Genuine" with no scores. Demo reset on Neon: 17.8 s

## Report card redesign (client sample, 2026-10-02)

- [x] R1: report card rebuilt as a terminal result sheet modelled on the client's sample (layout only; Greenfield identity kept)
- [x] R2: affective (14) and psychomotor (7) trait ratings: schema, class-teacher service with lock and audit, Traits & skills page, seeded ratings
- [x] R3: grading scheme switched to 1st CA / 2nd CA / Note-Assignment / Midterm Project 10 each + Exam 60, bands A/AB/B/C/D/E/F, pass and promotion at 50; seed abilities raised
- [x] `Term.nextTermEnds`, editable in Sessions & terms
- [x] Rendered and inspected: Second Term card (SS2A) and a not-promoted Third Term card with positions hidden and a subject remark (rolled back)
- [x] Traits & skills checked at desktop (dark) and 375px (light): save, reload, audit row

## Class broadsheets (2026-10-02)

- [x] B1: Broadsheets page per arm and term: every component, total and grade per subject; overall total, average, position, passes; subject average/highest/lowest; Provisional/Final
- [x] Access: leadership and HODs any arm, class teacher own arm; HOD sees department subjects only and no overall figures
- [x] Landscape A4 PDF (one page for a 25-student class with 9 subjects × 7 columns), column key, signature lines
- [x] Figures match the report card (integration test); permission unit test
- [x] Checked at desktop (light) and 375px (dark): table scrolls inside its box, name column pinned; PDF 200, other arm 403

## Final status (2026-10-02)

Everything in the demo scope is built and tested locally: Steps 1–4, the client's
report-card layout with trait ratings, broadsheets, the landing page and demo mode.
It is live at https://nergy-pi.vercel.app. What remains: the live AI check once an
`ANTHROPIC_API_KEY` is added (Vercel env var, then redeploy), and confirming the first
nightly reset under Project, Settings, Cron Jobs.

## Step review checklist (run at the end of every step)

- [x] Every server action and route handler goes through `action()` / `route()` (enforced by `tests/wrappers.test.ts`)
- [x] Nothing writes `Score`, `Comment` or `ResultSheet.status` outside `lib/services/*` (and the seed)
- [x] Every score write has a matching AuditLog row (integration tests)
- [x] Every new screen checked at 375px and at desktop width, light and dark mode, with no horizontal page scroll
- [x] `npm run lint`, `npm run typecheck` and `npm test` pass (149 tests)
- [x] Spec sections touched re-read; deviations noted below

## Open items / known gaps

- The re-seed now has 5 open flags, not 3: besides the planted three, two natural 26–27 point rises (JSS1B Basic Technology, SS3B Biology) are flagged. Left in as genuine checker output.
- One Third Term rating (SS2A, GMC/2021/0022 Punctuality) was set during the browser check; re-seed before a client demo.
- **Live AI not yet exercised**: no API key on this machine, so comments, summaries and Ask NERGY were verified in their labelled fallback modes plus mocked tests. Add `ANTHROPIC_API_KEY` to `.env`, restart `npm run dev`, then try: whole-class suggestions on a draft sheet, a student summary, and three Ask NERGY questions.
- Pages are slow on the local `prisma dev` database (3–20 s, first compile included) because it serves one connection at a time (`DATABASE_POOL_MAX=1`). Expect normal speed on Neon. While `npm run dev` runs, tests/seed/scripts can't connect: stop the dev server first. If the database stops answering, `npx prisma dev stop nergy` then `npx prisma dev start nergy` (data persists). If every route 404s in dev, delete `.next` (OneDrive cache corruption).
- At-risk numbers in the seed: 20 high, 46 watch out of 300 (planted 11 at risk plus the declining group). Plausible for a demo; thresholds live in `RISK_RULES` if the client wants them tuned.
- HOD dashboards and class pages show their department's subjects only (scope), labelled as such.
- Live actions are stamped with the real clock while seeded history is dated up to `DEMO_TODAY` (17 Jul 2026).
- The grid blocks an over-maximum value in the browser, so `score.rejected` rows come only from values that reach the server; the planted 105 is seeded and flagged.
- Comments have no correction path after publication (by design for the demo).
- The class zip of report cards renders every PDF in one request (about 50 s for 25 students on the local database). `maxDuration` is 120 s; check the timing on Neon in the smoke test.
- Untracked files in the project root are the user's: the duplicate spec PDF and a downloaded sample report card.

## Session notes

- 2026-10-01: Planning session. Wrote `CLAUDE.md`, this file and `docs/schema-draft.prisma`; copied the spec to `docs/spec.pdf`. No application code yet.
- 2026-10-01: Reviewed docs against the spec and tightened the rules (no unpublish, comment/AI lock, per-cell score audit, append-only audit log, scoped Ask NERGY, Restrict deletes). `git init` done.
- 2026-10-01: Steps 1 and 2 built. Decisions confirmed by the user: D1 components CA1 10 / CA2 10 / Assignment 10 / Exam 70; D2 demo date pinned with `DEMO_TODAY` (set to 2026-07-17, after Third Term exams, rather than the planned 2026-06-19, so sheets can realistically be in every status); D4 local `prisma dev` database; D5 bands run from their minimum (69.50 = B); E1 HOD reviews (Principal when no HOD or the HOD teaches the sheet); E2 admin publishes, closing the term locks, corrections on PUBLISHED only; E3 promotion = session average ≥ 45 + pass (A–E) in English and Mathematics, Third Term only; E4 one "results available" notification per student/parent when an arm's last sheet is published; E5 public verify page shows no scores. Added: HOD demo account on the login panel (needed to show the review step).
- 2026-10-01: Browser pass of Steps 1–2 (dev server on port 3100; the preview tool stays bound to the portfolio project, so the server was started from the shell with the user's OK). Checked as Teacher, HOD, Admin and Parent at 375px and desktop, light and dark: login + demo panel, dashboard, score grid (typing, Enter to move, live totals, red 105, auto-save + audit row), sheet return with note, bulk publish of JSS1A (49 notifications), PDF report card (rendered and inspected), verify page (Genuine / Not recognised), downloads require sign-in, parent can't open another child (ignored in the URL; 403 on the PDF), all setup pages, directories, audit log. Fixed: DB pool for prisma dev, next-themes script warning (own provider), PDF header hyphenation and column widths, grid name column on phones, plural, search placeholders, mobile date range. Re-seeded afterwards so the demo starts clean. 99 tests, lint and typecheck green.
- 2026-10-01: Step 3 built. Decisions: G1 Claude Sonnet 5.5 (`AI_MODEL`), server-side refusal fallback on; G2 key to be added by the user (not yet present, so fallbacks verified); G3 subject remarks in the grid's Comments tab, printed on report cards, plus suggestions for class-teacher/principal comments; G4 no student names to the model ({first_name} placeholder, admission numbers in Ask NERGY); G5 Ask NERGY for leadership only; G6 reviewers settle every open flag before marking reviewed. Browser pass at 375px and desktop, light and dark: dashboards, class page (histogram, heatmap), student insights + rule-based summary, template comment suggestions (whole class, accept), flags tab (teacher read-only; HOD dismiss with note unblocks review), Ask NERGY quick questions. Fixed during the pass: axis labels overlapping (single-line truncation), whole-class suggestion transaction timeout (batched writes), summary list grammar, extra jump flags on the identical sheet (suppressed), a corrupt dev cache (cleared). 149 tests, lint and typecheck green; re-seeded.
- 2026-10-01: Step 4 polish. Rate limits (H3 database-backed), loading/error/not-found states, security headers, a11y fixes. Phone-width sweep of every page for Admin, Principal, HOD, Teacher, Student and Parent plus the public pages; fixed the term switcher label, KPI delta wrapping, audit date filters, Ask NERGY chips and answer tables, the verify page heading. Added the missing UI link to the class report-card zip (class page, once every subject is published; checked 200 `application/zip`, 313 KB for SS2A Second Term). Wrote `docs/DEMO-SCRIPT.md` and the README. 150 tests, lint, typecheck and production build green. Decisions: H1 Neon + Vercel CLI (user creates the accounts), H2 `DEMO_MODE` stays on, H3 rate limits in the database.
- 2026-10-02: Step 4 (final). Decisions: S4-A landing page at `/` is public; E2 kept (Admin publishes, also in the E2E test); Playwright + Chromium installed. Built the landing page, demo mode (banner, snapshot reset, nightly cron, guards), correction confirm dialog, preset rate limit, route param validation, two indexes, one N+1 removed, Playwright demo story, DEPLOY.md and the README roadmap. Found and fixed during E2E runs: the reset took over 4 minutes on the local database (per-table `information_schema` lookups and foreign-key checks); now 49 s. The local `prisma dev` database wedged once when a run was cut off mid-reset; restarting its daemon fixed it (data intact).
- 2026-10-02: Deployed. Neon project linked by the user (their `neon` CLI setup ran on another machine or folder: no `neon.ts` here, so `neon deploy` and the `neon.ts` edit were not done; the app only needs `DATABASE_URL`). Vercel CLI: the deploy command lost its connection mid-build ("fetch failed") but the build finished on Vercel; `vercel ls` showed it Ready. Local `.env` switched back to the local database, Neon URL kept as a comment.
- 2026-10-03: Presentation fixes after the user's first look at the live demo. (1) The School Admin demo account had created a 2026/2027 session and made it current, leaving every visitor in an empty term; reset the live demo and, in demo mode, now refuse creating a session or changing the current term. (2) Score entry was hard to find: added an Enter scores card on the teacher dashboard (draft sheets, missing-score counts, return notes) and an Enter scores sidebar item; subject teachers still enter scores (user's choice). (3) Decision P1: SS2A is the presentation class: every subject approved except SS2A Mathematics (draft, four exams missing), and the refused 105 moved to SS1A Chemistry. Re-seeded locally and on Neon; 159 tests pass. Rehearsed on the live site with the one-click accounts: Teacher filled the four exams and changed Chiamaka's exam to 58, submit raised the 41-point flag, HOD dismissed it and reviewed, Principal approved, Admin published SS2A, Parent saw Mathematics 58 / 92 AB and downloaded the Third Term PDF. Live demo reset afterwards (20 s).
