# NERGY

**Accurate results, faster approvals, and AI insight for every student.**

NERGY is a result management system for Nigerian secondary schools. Teachers enter
continuous-assessment and exam scores in a spreadsheet-style grid; results move through
a head-of-department review and the Principal's approval before the admin publishes
them; parents and students see results and download terminal report cards on their
phones. Broadsheets, dashboards and an AI layer (comment suggestions, student
summaries, anomaly flags and a plain-English analytics assistant) sit on top, and AI
only ever suggests: people make every decision.

**Live demo: https://nergy-pi.vercel.app** (one-click demo accounts on the sign-in page).

This repository is a working **client demo** seeded with a fictional school,
Greenfield Model College, Abuja (2025/2026 session, 300 students).

- **Product and rules:** [CLAUDE.md](CLAUDE.md) (the source of truth for decisions)
- **Specification:** [docs/spec.pdf](docs/spec.pdf)
- **Progress:** [docs/PROGRESS.md](docs/PROGRESS.md)
- **Demo walkthrough:** [docs/DEMO-SCRIPT.md](docs/DEMO-SCRIPT.md)
- **Deployment:** [docs/DEPLOY.md](docs/DEPLOY.md)

## Demo accounts

With `DEMO_MODE=true` the login page has one-click buttons for these accounts. Every
seeded account's password is `SEED_DEMO_PASSWORD` from `.env` (never committed).

| Account | Email | What to try |
|---|---|---|
| Principal | principal@greenfield.demo | Approvals, school dashboard, Ask NERGY, broadsheets |
| School Admin | admin@greenfield.demo | Publish JSS1A, report-card zip, audit log, setup |
| Head of Department | ibrahim.musa@greenfield.demo | Review Sciences sheets, settle anomaly flags |
| Teacher | ngozi.okafor@greenfield.demo | Score entry, comments, traits & skills (class teacher of SS2A) |
| Student | chiamaka.eze@student.greenfield.demo | Own results and report cards |
| Parent | emeka.eze@parent.greenfield.demo | Two children's results and report cards |
| Super Admin | superadmin@greenfield.demo | Password sign-in only: School settings → **Reset demo data** |

In demo mode a banner marks the data as fictional, the data resets every night, and
changes that would spoil the demo for others (renaming the school, taking classes
away from the demo accounts) are refused.

## What it does

| Role | Main screens |
|---|---|
| Teacher | Spreadsheet-style score entry with autosave, validation and paste from Excel; subject and class-teacher comments |
| Head of Department | Reviews department sheets; settles anomaly flags first |
| Principal | Approves sheets, decides corrections, school dashboard, Ask NERGY |
| School Admin | Academic setup, grading scheme, publishing, closing the term, audit log |
| Parent / Student | Published results, attendance, report card PDF |
| Class teacher | Affective and psychomotor ratings; class broadsheet |

Results move **Draft → Submitted → Reviewed → Approved → Published → Locked**. Every
score change and decision is written to an append-only audit log. Scores, totals,
grades and positions are always computed by the app; AI only drafts comments,
summaries and answers, and staff accept or edit what it suggests.

Without an `ANTHROPIC_API_KEY`, each AI feature runs a clearly labelled rule-based
fallback, so the demo works fully offline from AI.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui ·
Prisma 7 on PostgreSQL · Auth.js 5 · Anthropic SDK · @react-pdf/renderer · Recharts ·
Vitest · Playwright.

## Run it locally

Needs Node.js 24.

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in `.env`: generate `AUTH_SECRET` with `npx auth secret`, and set
`SEED_DEMO_PASSWORD` to any password for the seeded accounts. Then start the local
database, create the tables and seed them:

```bash
npm run db:dev
```

```bash
npm run db:migrate
```

```bash
npm run seed
```

The seed takes several minutes on the local database. Then start the app:

```bash
npx next dev --port 3100
```

Open http://localhost:3100 and use the **Demo accounts** buttons on the login page.

### Local database caveats

`npm run db:dev` runs Prisma's local Postgres. It accepts **one connection at a time**,
so keep `DATABASE_POOL_MAX="1"` in `.env`, and stop the dev server before running
the tests or the seed. `prisma migrate dev` doesn't work against it; see
[Database changes](#database-changes).

If every page suddenly returns 404, delete the `.next` folder and restart (OneDrive
sync can corrupt it).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server (use `npx next dev --port 3100` for the usual port) |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm run typecheck` | Route types plus `tsc --noEmit` |
| `npm test` | Vitest: unit tests, plus integration tests when the database is reachable |
| `npm run test:e2e` | Playwright: the demo story end to end (starts the dev server; resets the demo before and after) |
| `npm run seed` | Empty every table and rebuild the demo data |
| `npm run db:dev` | Start the local Prisma Postgres |
| `npm run db:migrate` | Apply migrations (`prisma migrate deploy`) |
| `npm run db:diff` | Print the SQL from the current database to `schema.prisma` |

### Database changes

1. Edit `prisma/schema.prisma`.
2. Create `prisma/migrations/<timestamp>_<name>/migration.sql` from the output of
   `npm run db:diff`.
3. `npm run db:migrate`, then `npm run db:generate`.

## Environment variables

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string |
| `DATABASE_POOL_MAX` | local only | `1` for the local database; leave unset on Neon |
| `AUTH_SECRET` | yes | `npx auth secret` |
| `DEMO_MODE` | no | `true`: one-click demo accounts, banner, reset button, nightly reset |
| `CRON_SECRET` | for the nightly reset | Bearer token Vercel Cron sends to `/api/cron/reset-demo` |
| `DEMO_TODAY` | no | The date the demo treats as today (`2026-07-17`) |
| `SEED_DEMO_PASSWORD` | for seeding | Password for every seeded account |
| `SEED_ALLOW` | production seed | Must be `true` for the seed to run with `NODE_ENV=production` |
| `ANTHROPIC_API_KEY` | no | Turns on the AI features |
| `AI_MODEL` | no | Defaults to `claude-sonnet-5-5` |

## Deploy (Vercel + Neon)

Step-by-step instructions, every environment variable and the post-deploy checks are
in [docs/DEPLOY.md](docs/DEPLOY.md). In short: create a Neon database, run
`npm run db:migrate` and `SEED_ALLOW=true npm run seed` against it, link the project
with `npx vercel link`, add the environment variables, and run `npx vercel --prod`.

## Project layout

```
app/page.tsx      public landing page
app/start         post-sign-in redirect by role
app/(auth)        login
app/(app)         staff area: dashboard, results, approvals, students, setup, ask
app/(portal)      parent and student portal
app/verify        public report card verification
app/api           report card and broadsheet PDFs, class zip, Auth.js, nightly demo reset
lib/              permissions, grading, workflow, services, AI, analytics
lib/services/     database writes; each takes the caller's transaction
prisma/           schema, migrations, seed
tests/            Vitest
e2e/              Playwright
```

Every server action goes through `action()` and every route handler through
`route()` in `lib/`, which check sign-in, permission and scope; `tests/wrappers.test.ts` fails
if one doesn't.

## Production roadmap

The demo covers one school end to end. The full production build adds:

- **Multi-school SaaS:** tenant isolation per school (the `schoolId` columns are already
  in place), school onboarding, subscription billing and a platform admin console.
- **SMS and email:** result-release, absence and fee notices to parents through local
  SMS gateways and email, with delivery tracking.
- **Exam management:** timetables, seating, question banks, script tracking and
  moderation before scores reach the grid.
- **Integrations:** WAEC/NECO candidate exports, Excel/CSV import, school ERP and
  accounting systems, and a public API.
- **NDPA compliance:** Nigeria Data Protection Act 2023 controls: consent records,
  data-subject access and erasure requests, retention schedules, processing records
  and a data-protection officer workflow.
- **Two-factor authentication:** TOTP/SMS codes for staff, enforced for admins and
  principals, plus session management.
- **Backups and recovery:** automated point-in-time backups, tested restores, audit-log
  archiving, and uptime monitoring with alerting.
- **Also planned:** editable trait lists and report-card templates, conduct records,
  offline score entry, and parent payments.
