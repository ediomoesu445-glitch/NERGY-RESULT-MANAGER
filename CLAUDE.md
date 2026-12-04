# NERGY — AI-Powered School Result Management (Client Demo)

@AGENTS.md

NERGY is a result management system for Nigerian secondary schools. This repo is a
**polished, working client demo**, not the full production platform. Build it so it can
grow into the production build later, but only build what is in scope below.

Full specification: `docs/spec.pdf` (30 sections). Schema draft: `docs/schema-draft.prisma`.
Progress: `docs/PROGRESS.md`.

## Core principle (spec §27, §30)

**The database is the source of truth. AI only suggests, analyses and flags, and a
human can always review what it produces.**

- AI never writes a score, grade, status or published comment directly. AI output is
  stored in `AiOutput` as a *suggestion*. A human accepts, edits, rejects or regenerates
  it, and only then is it copied into a real record (such as `Comment`).
- Deterministic checks (score above max, negative, missing, duplicate, identical-score
  runs, large deviation from previous terms) run in plain TypeScript. AI may *explain*
  or *summarise* a flag but does not decide whether it exists.
- Flags and risk indicators use neutral wording ("needs review", "may benefit from
  support"). They never accuse a teacher or student or predict a student's future (§7, §10).
- AI never queries the database freely. "Ask NERGY" calls a fixed set of typed,
  permission-checked query functions (§16), and the model only picks a function and
  phrases the answer.
- Every AI call is logged (`AiOutput`: kind, model, prompt version, input facts, output,
  requester, reviewer).

## Demo scope (build these)

1. **Login** with email + password, plus one-click demo accounts (Principal, Admin,
   HOD, Teacher, Student, Parent) when `DEMO_MODE=true`. Roles: Super Admin, School
   Admin, Principal, HOD, Class Teacher, Subject Teacher, Student, Parent. A user can
   hold several roles (`UserRole`); *what* a teacher role covers comes from data:
   `TeacherAssignment` rows (class teacher / subject teacher per arm) and
   `Department.hodTeacherId`. In the single-school demo, Super Admin has every School
   Admin permission plus user and role management.
2. **One school** with academic sessions, terms, classes, class arms and subjects.
3. **Student and teacher lists** that you can search and filter.
4. **Spreadsheet-style score entry** with keyboard navigation, auto-save, validation,
   paste from Excel and error highlighting.
5. **Automatic grading** from a configurable scheme: total, grade, remark, subject and
   class averages, student average and position (when the school setting allows it).
6. **Approval workflow** per result sheet (class arm × subject × term):
   `DRAFT → SUBMITTED → REVIEWED → APPROVED → PUBLISHED → LOCKED`
   | Transition | Who |
   |---|---|
   | DRAFT → SUBMITTED | Subject teacher assigned to that arm and subject |
   | SUBMITTED → REVIEWED | HOD of the subject's department. The Principal reviews when the department has no HOD or the HOD teaches that sheet (nobody reviews their own sheet). Every open anomaly flag must be confirmed or dismissed (with a note) first. |
   | REVIEWED → APPROVED | Principal |
   | APPROVED → PUBLISHED | School Admin. When an arm's last sheet for the term is published, its students and parents get one in-app notification. |
   | PUBLISHED → LOCKED | School Admin, by **closing the term** (only once every sheet in it is published) |
   | SUBMITTED / REVIEWED / APPROVED → DRAFT | Whoever's step it is returns it; a note is required |
   Scores are editable only in DRAFT. PUBLISHED results change only through a
   **correction request**: the subject teacher, HOD or Admin asks (score, new value,
   reason), the Principal approves or rejects (a note is required to reject), and the
   approved change writes an audit entry with the old value, new value, user, time and
   reason (§14). Totals and positions recompute automatically because they are never
   stored. **LOCKED is final**: no edits and no corrections. A correction does not change
   the sheet's status. There is **no unpublish**. Result sheets are never deleted.
   Every transition writes a `StatusHistory` row with the actor and timestamp (§13).
   **Comments follow the same lock.** A subject-teacher comment is editable only while
   its sheet is DRAFT. Class-teacher and principal comments are editable until every
   sheet for that student's arm and term is PUBLISHED; after that they are locked (the
   demo has no comment-correction path). Accepting an AI suggestion goes through the
   same service function and the same checks as a manual edit.
7. **Audit log** for score changes, status transitions, AI accept/reject, logins and
   settings changes. Admins can filter it. **Every score write** (create, update, clear
   or absent toggle, in any status) writes one `AuditLog` row per changed cell with
   `before`/`after`, in the same transaction. Auto-save is debounced and only sends
   cells that changed, so one save produces one row per changed cell. The audit log is
   append-only: no code path updates or deletes `AuditLog` rows.
8. **PDF report cards** (`@react-pdf/renderer`) laid out as a traditional Nigerian
   "terminal result sheet" (decision R1, modelled on a sample card the client supplied;
   layout only, never that school's identity): crest, school name, address and motto;
   an underlined info block (admission no., name, gender, position, session, term,
   class, number in class, total obtainable/obtained, student and class average); a
   cognitive-domain table with rotated headers (each component, total, grade, subject
   position, remark, a blank teacher's-signature column) with a "mark obtainable" row
   and grand total; grade analysis (subjects per grade); the grade scale; subject
   teachers' remarks (G3); class teacher's comment, principal's remarks, printed names,
   signature lines and a school-stamp box; next term begins/ends; and, on the right,
   attendance summary, affective and psychomotor ratings (ticks under A–E) and the
   keys to rating. Positions are left out when the school hides them. Promotion status
   (Third Term only) and a QR code to `/verify/{token}` (§12) stay. Single PDF or a
   whole arm as a zip. Only when every sheet for the arm and term is PUBLISHED or LOCKED.
   **Promotion** = session average ≥ `School.promotionMinAverage` (50) and a pass grade
   (A–E) in every `Subject.requiredForPromotion` subject (English, Mathematics), judged
   on that subject's session average.
   **Trait ratings** (decision R2): the arm's class teacher rates every student A–E on 14
   affective and 7 psychomotor traits per term on the Traits & skills page
   (`ratings.classTeacher`, `lib/services/ratings.ts`). They lock with class-teacher
   comments, and each save writes one audit row listing the changed traits.
9. **Class broadsheets** (decision B1): one page per arm and term (Broadsheets in the
   sidebar) with every student × every subject (each component, total, grade), then
   the student's total, average, position and passes, and each subject's class
   average, highest and lowest. Built from every sheet in its current state, marked
   **Provisional** until all are published (**Final** after). Leadership and HODs see
   any arm, the arm's class teacher sees their own (`broadsheets.view`). An HOD sees
   only their department's subjects, and then no overall figures (a subset would
   mislead). Figures come from the same helpers as the report card
   (`lib/broadsheet.ts`). Landscape A4 PDF with a column key and signature lines.
10. **Dashboards**: school (§11), class arm and student, with bar, line and distribution
   charts and a subject heatmap.
11. **AI features**:
    - AI teacher comments: the AI suggests a comment, and the teacher accepts, edits,
      rejects or regenerates it (§9).
    - AI performance summary per student: strong, weak, improving, declining and
      inconsistent subjects compared with previous terms. Every claim links to the
      numbers behind it (§8).
    - Anomaly flags on result sheets (§7): rules in `lib/anomalies.ts`, run on submit
      and in the seed, stored as `Flag` rows. Flags never block submitting; reviewers
      must settle them before marking a sheet reviewed (decision G6).
    - At-risk indicators with suggested interventions (§10): rules in `lib/risk.ts`,
      computed live, staff only.
    - "Ask NERGY": a natural-language analytics assistant for school leadership
      (Principal, Admin, Super Admin; decision G5), backed by typed tools over
      `lib/analytics` (§16), for example "What percentage of SS3 students failed
      Mathematics?" Each tool runs with the caller's permissions (so opening it to
      teachers later only needs the `ai.ask` grant). The UI draws tables and charts
      from tool results, never from the model's text. Quick questions run the same
      tools without AI.
    - Subject-teacher remarks (written or AI-suggested on a sheet's Comments tab) print
      under each subject on the report card (decision G3).
12. **Student/parent portal**: published results, report-card download, trends,
    attendance and in-app notifications.

## Out of scope for the demo

Multi-school tenancy (keep the `schoolId` columns so it can be added later), real
SMS/email/push sending (in-app notifications only), payments, exam management (§19),
external integrations (§25), biometric attendance, 2FA, Excel/CSV import (paste into
the grid instead), a promotion rules engine beyond the one rule above, and editing the
trait list (it is seeded; the ratings themselves are in scope).

## Stack

- Single **Next.js 16 App Router** app, **TypeScript strict** (`"strict": true`, no `any`
  without a comment explaining why). Next 16 differs from older versions: read
  `AGENTS.md` and `node_modules/next/dist/docs/`. Notably `proxy.ts` replaces
  `middleware.ts`, and `params`, `searchParams`, `cookies()` and `headers()` are async.
- **Tailwind CSS 4 + shadcn/ui** (Radix base). **Recharts** for charts.
- **Prisma 7 + PostgreSQL** with the `@prisma/adapter-pg` driver adapter. The client is
  generated to `generated/prisma` (git-ignored; `postinstall` regenerates it). Import
  from `@/generated/prisma/client`. Use `Decimal` for all scores.
- **Auth.js (`next-auth` 5 beta, pinned)** credentials provider, JWT sessions, bcryptjs
  hashes. The JWT carries only the user id; roles and assignments are loaded from the
  database on every request (`lib/current-user.ts`), so changes apply at once.
- **@react-pdf/renderer** for report cards, generated in a route handler.
- **Anthropic API** only through `lib/ai.ts` (`import "server-only"`, official
  `@anthropic-ai/sdk`). Model from `AI_MODEL` (default `claude-sonnet-5-5`, decision G1),
  `effort: "low"`, server-side refusal fallback on (`fallbacks: "default"` with the
  `server-side-fallback-2026-07-01` beta). Structured output via `betaZodOutputFormat`;
  the Ask NERGY tool loop uses `tool_choice: auto` (forced tool use is rejected on
  current models). Every call is logged to `AiOutput`. If `ANTHROPIC_API_KEY` is
  missing, the feature is switched off in School settings, or a call fails, each
  feature shows a clearly labelled rule-based fallback so the demo never breaks.
- **Vitest** for unit tests (grading, workflow transitions, permissions, anomaly rules).
- **zod** to validate every server-action and route input.
- Deploy target: **Vercel** with a managed Postgres (Neon or Vercel Postgres).

### Layout

```
app/page.tsx, components/landing/*     public landing page (static previews, fictional data)
app/start                              post-sign-in redirect by role
app/(auth)/login                       sign-in + demo accounts
app/(app)/...                          staff shell: dashboard, results/[sheetId], approvals,
                                       corrections, comments, audit, students, teachers, setup/*
app/(portal)/portal                    student/parent portal
app/verify/[token]                     public report-card check (the only public page)
app/api/report-cards/...               PDF and zip route handlers
app/api/broadsheets/[armId]/[termId]   class broadsheet PDF
app/(app)/broadsheets, ratings         broadsheet page, trait ratings page
app/actions/session.ts                 sign-out, term switcher, notifications
lib/permissions.ts, lib/scope.ts       can() and list filters (pure, unit-tested)
lib/action.ts, lib/route.ts            the wrappers every action and route must use
lib/grading.ts, lib/results.ts,        pure rules (unit-tested)
lib/workflow.ts
lib/services/*                         DB services; take the caller's transaction
lib/audit.ts, lib/notify.ts            audit rows and in-app notifications
lib/report-card.ts                     report-card data (PDF, portal, verify)
lib/broadsheet.ts                      class broadsheet data (page and PDF)
lib/analytics/*                        every dashboard / Ask NERGY figure (SQL + Decimal)
lib/anomalies.ts, lib/risk.ts          rule-based flags and at-risk scoring (pure)
lib/flag-scan.ts                       runs the anomaly rules for a sheet (also used by the seed)
lib/ai.ts                              the only module that talks to Anthropic
lib/ai/comments.ts, summary.ts, ask.ts AI features, their prompts and fallbacks
components/charts/*                    chart components (dataviz conventions)
prisma/schema.prisma, prisma/seed.ts, prisma/seed/*
tests/                                 unit tests + integration tests on the seeded DB
```

### Commands

```
npm run db:dev       start the local Prisma dev Postgres (no install needed)
npm run db:migrate   apply migrations (prisma migrate deploy)
npm run seed         reset and reseed the demo data (idempotent; ~7 min on db:dev)
npm run dev          start the app on http://localhost:3000
npm run lint && npm run typecheck && npm test
npm run test:e2e     Playwright demo story (starts the dev server; resets the demo before/after)
```

**Demo mode** (`DEMO_MODE=true`, decision S4-2): a "fictional data" banner on every page;
the seed ends by copying every table into the `demo_snapshot` schema
(`lib/demo-data.ts`), and "Reset demo data" (Super Admin, School settings) or the
nightly Vercel Cron (`/api/cron/reset-demo`, `CRON_SECRET`) restores it in seconds.
`lib/demo-guard.ts` refuses changes that would spoil the shared demo (renaming the
school, creating a session or changing the school's current term, taking assignments
or headships away from demo accounts). After a schema
change, re-run the seed so the snapshot has the new columns.

The local `prisma dev` server answers every database name with the same database, so
`prisma migrate dev` (which needs a shadow database) doesn't work against it. To add a
migration: create `prisma/migrations/<timestamp>_<name>/migration.sql` from
`npm run db:diff`, then `npm run db:migrate`. Against a real Postgres (Neon),
`prisma migrate dev` works normally. Integration tests (`tests/integration.test.ts`)
need the seeded database and skip themselves when it isn't reachable.

The local server also handles **one connection at a time**: `.env` sets
`DATABASE_POOL_MAX=1`, and while `npm run dev` is running, tests, the seed and other
scripts can't connect, so stop the dev server first. If it stops answering, run
`npx prisma dev stop nergy` then `npx prisma dev start nergy` (data persists). The
browser preview tool in this desktop session is bound to another project, so run
`npx next dev --port 3100` and open http://localhost:3100. If every route suddenly
returns 404 in dev, the Turbopack cache on the OneDrive disk is corrupt: stop the
server, delete `.next`, start again.

## Rules

- **Check permissions on the server in every server action and route handler.** Build
  server actions with `action({ permission, input, resource }, handler)` and route
  handlers with `route(...)`: they load the user, validate input with zod and call
  `can(user, permission, resource)` first. `tests/wrappers.test.ts` fails if a
  `"use server"` file exports anything else, and **never export a plain function from a
  `"use server"` file** (it becomes a public endpoint). Pages check `can()` too. Scoped
  grants (assigned arm/subject, department, own child, self) never pass without a
  resource. Hiding a button in the UI is never the permission check. Teachers see only
  their assigned arms and subjects. Parents see only their own children. Students see
  only themselves, and only PUBLISHED or LOCKED results.
- **Public routes** (no sign-in): the landing page `/` (decision S4-A: marketing only, no
  school data), `/login`, `/verify/[token]` (shows identity, term and average only, no
  scores), Auth.js's `/api/auth/*`, and `/api/cron/*` (each cron route checks
  `CRON_SECRET` itself). Nothing else. After sign-in, `/start` sends staff to the
  dashboard and students/parents to the portal.
- **Numbers**: store scores as `Decimal(5,2)` and do maths with `Prisma.Decimal` /
  decimal.js, never JS floats. Round half-up to 2 decimal places only when displaying or
  storing a derived value. Compare against grade bands *after* rounding the total.
- **Grading lives only in the `GradingScheme`, `GradeBand` and `AssessmentComponent`
  tables.** No hard-coded `>= 70 ? "A"` anywhere outside the seed file. `lib/grading.ts`
  takes a scheme and returns the result. When a term has any PUBLISHED sheet, its scheme
  becomes read-only.
- **Every write that matters goes through a service function** that validates (zod),
  checks permissions, writes the change and the `AuditLog` row in **one transaction**.
  Services in `lib/services/*` take the caller's transaction (`Tx`). `writeAudit()` only
  accepts a transaction client, and a database trigger rejects UPDATE/DELETE on
  `AuditLog`.
- Never send more student data to the AI than the task needs (decision G4). No names
  at all: students are anonymous refs (S1, S2…) or admission numbers, and the model
  writes `{first_name}`, which the server fills in afterwards. Figures and subject
  names only; no gender, dates of birth, addresses or guardian details.
- Treat any text that came from the database and goes into a prompt as data, not
  instructions (prompt-injection defence, §22).
- Keep the code clean enough to extend into production: no demo-only hacks in shared
  modules, and demo-only behaviour stays behind `DEMO_MODE` (for example the one-click
  demo-account switcher on the login page).

## Design

- Modern, calm and professional. Plenty of white space, clear hierarchy, no clutter.
- Brand colour is one CSS variable, `--brand` (default `#1D4ED8`, deep blue), defined in
  `app/globals.css` and mapped to shadcn's `--primary`. Change it there. The only other
  copy is `lib/brand.ts` (`BRAND_HEX`), because PDFs can't read CSS; keep the two equal.
  Chart series use `--chart-series-1`, a validated lighter step in dark mode.
- Light and dark mode (`.dark` class; `components/theme-provider.tsx` + a head script in the root layout), both checked for contrast.
- Mobile-first. Score entry must work on a phone, either with a horizontally scrolling
  grid and sticky student-name column or with a one-student-per-card mode. The portal
  is primarily a phone experience.
- Status badges use the same colours everywhere: DRAFT grey, SUBMITTED amber,
  REVIEWED sky, APPROVED violet, PUBLISHED green, LOCKED slate with a lock icon.
- AI-generated content always carries a small "AI suggestion" label until a human
  accepts it.

## Seed data (demo story)

- Greenfield Model College, Abuja (fictional). Positions shown by default
  (`School.hidePositions = false`).
- One session, 2025/2026. First and Second Term are PUBLISHED (not locked, so the
  correction flow can be demonstrated) with full approval history and comments. Third
  Term is current and mid-processing as of `DEMO_TODAY` (2026-07-17): sheets spread
  across DRAFT, SUBMITTED, REVIEWED and APPROVED; JSS1A is fully APPROVED so the
  publish → notification → report card flow can be shown end to end.
- **Presentation class SS2A** (decision P1): every SS2A subject is APPROVED except
  Ngozi Okafor's SS2A Mathematics, which is DRAFT with four exam scores missing
  (stu_ss2a_20–23). The one-click accounts take it Teacher → HOD → Principal → Admin
  ("Publish all 9") → Parent, ending on Chiamaka's Third Term report card with the
  teacher's new scores.
- Classes JSS1–SS3, arms A and B (SS A = Science, SS B = Arts & Commercial), 25
  students per arm (300), 9 subjects per arm, 15 teachers, 3 departments with HODs,
  ~276 parents (some siblings share a parent), attendance for every school day up to
  `DEMO_TODAY`.
- Grading scheme "Standard 2025/2026" (decision R3, replacing D1): 1st CA 10, 2nd CA
  10, Note/Assignment 10, Midterm Project 10, Examination 60 (total 100). Bands A 95–100
  Distinction, AB 85–94 Very Good, B 75–84 Satisfactory, C 65–74 Average, D 55–64 Fair,
  E 50–54 Barely Passing, F 0–49 Fail. Pass mark and promotion average are both 50. A
  band runs from its minimum up to the next band's minimum, so 84.50 is a B (D5 still
  applies: no rounding up to the next band).
- Trait ratings for every student in every term, except that half of SS2A is still to
  be rated in Third Term (work waiting for the class-teacher demo account).
- Idempotent: deterministic RNG and fixed ids; it truncates every table first and
  refuses to run in production unless `SEED_ALLOW=true`.
- The seed does not skip the workflow. Every historical sheet gets the full chain of
  `StatusHistory` rows (with seeded staff as actors and realistic timestamps), and
  seeded scores are written by the assigned teacher.
- Student trajectories: ~75% steady, ~10% improving, ~10% declining, ~5% at risk
  (falling grades, attendance ~70%, occasional missed CAs).
- Planted for the AI layer: a rejected entry of 105 (exam max 60) in SS1A Chemistry,
  recorded as a `score.rejected` audit row; JSS3B Social Studies (Third Term,
  SUBMITTED) where every student has identical scores; and a 41-point jump in one SS2A
  student's Mathematics (41 → 38 → 79). SS2A Mathematics is DRAFT, so that flag is
  raised when the teacher submits, then settled by the HOD.
- Demo accounts are in `lib/demo-accounts.ts`: the Principal, Admin, Ibrahim Musa
  (HOD Sciences), Ngozi Okafor (SS Mathematics, class teacher SS2A), Chiamaka Eze
  (SS2A student) and Emeka Eze (her parent; also parent of Tobenna in JSS2B). Every
  seeded account's password is `SEED_DEMO_PASSWORD` from `.env`, never committed.

## Workflow

1. **Plan first.** At the start of a session, read `docs/PROGRESS.md`, state the plan
   for the session and confirm it before writing code.
2. **Make small commits**, one logical change each, with messages in the imperative
   mood.
3. **Before calling anything done**, run `npm run lint`, `npm run typecheck` and
   `npm test`, and report any failures honestly. Then go through the step review
   checklist in `docs/PROGRESS.md`: permissions on every action and route, no
   bypass of the workflow or lock, an audit row for every score write, and the UI
   checked at 375px and at desktop width in light and dark mode.
4. **Update `docs/PROGRESS.md`** at the end of every session: tick off finished items
   and add notes or new items you found.
