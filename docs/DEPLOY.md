# Deploying NERGY (Vercel + Neon)

The demo runs on Vercel with a Neon Postgres database. These are the exact steps; run
the commands from the project folder on your machine.

## 1. Create the database (Neon)

1. Sign up at neon.tech and create a project (region: the one closest to your users,
   e.g. AWS eu-central-1 or eu-west-2 for Nigeria).
2. On the project dashboard, open **Connect**, tick **Connection pooling**, and copy the
   connection string. It looks like
   `postgresql://USER:PASSWORD@ep-xxx-pooler.REGION.aws.neon.tech/neondb?sslmode=require`.

## 2. Prepare `.env` for the production database

Copy `.env` to keep your local settings, then edit `.env`:

| Variable | Value |
|---|---|
| `DATABASE_URL` | the Neon pooled connection string |
| `DATABASE_POOL_MAX` | **delete this line** (it is only for the local database) |
| `SEED_DEMO_PASSWORD` | the password every seeded account will have |
| `DEMO_MODE` | `"true"` |
| `DEMO_TODAY` | `"2026-07-17"` |

## 3. Create the tables and seed the demo

```bash
npm run db:migrate
```

```bash
SEED_ALLOW=true npm run seed
```

The seed takes a few minutes. It ends by saving the **demo snapshot** (the
`demo_snapshot` schema) that "Reset demo data" and the nightly reset restore from.
`SEED_ALLOW=true` is only required when `NODE_ENV=production`; it does no harm here.

When it finishes, put your local `DATABASE_URL` and `DATABASE_POOL_MAX` back in `.env`.

## 4. Create the Vercel project

```bash
npx vercel login
```

```bash
npx vercel link
```

Answer the prompts: your scope, "link to existing project?" No, project name `nergy`,
directory `./`. Vercel detects Next.js; keep the default build settings
(`npm run build` runs `prisma generate` first).

## 5. Set the environment variables (Production)

Add each one; the CLI asks for the value:

```bash
npx vercel env add DATABASE_URL production
```

| Variable | Value | Notes |
|---|---|---|
| `DATABASE_URL` | the Neon pooled connection string | required |
| `AUTH_SECRET` | output of `npx auth secret` | required; a new one, not your local one |
| `DEMO_MODE` | `true` | one-click demo accounts, banner, reset |
| `DEMO_TODAY` | `2026-07-17` | keeps the seeded term mid-processing |
| `CRON_SECRET` | output of `npx auth secret` (a second, different value) | lets the nightly reset run |
| `ANTHROPIC_API_KEY` | your key | optional; without it AI features show labelled fallbacks |
| `AI_MODEL` | `claude-sonnet-5-5` | optional |

Do **not** set `DATABASE_POOL_MAX` or `SEED_DEMO_PASSWORD` on Vercel.

## 6. Deploy

```bash
npx vercel --prod
```

The output ends with the production URL. The live demo is https://nergy-pi.vercel.app.

If the command stops with `fetch failed` mid-build, the build usually carries on at
Vercel: check with `npx vercel ls nergy` before deploying again.

## 7. Check the live site

1. Open the URL: the landing page loads, with the yellow "Demo" banner.
2. **Try the demo** → sign in with each one-click account (Principal, School Admin,
   Head of Department, Teacher, Student, Parent). Each lands on its dashboard or portal.
3. As the Parent, download a Second Term report card (PDF opens; scan the QR code and
   the verify page says "Genuine").
4. As the Principal, open Broadsheets → any class → **PDF**, and Approvals → a class →
   the report-card zip on its class page (Second Term).
5. Sign in as `superadmin@greenfield.demo` with `SEED_DEMO_PASSWORD` → School settings →
   **Reset demo data**: a toast reports the rows restored.

## Nightly reset

`vercel.json` schedules `GET /api/cron/reset-demo` at 01:00 UTC (02:00 in Lagos).
Vercel sends `Authorization: Bearer $CRON_SECRET`; without the secret the route refuses.
Check runs under **Project → Settings → Cron Jobs**. To trigger it by hand:

```bash
curl -H "Authorization: Bearer YOUR_CRON_SECRET" https://YOUR-URL/api/cron/reset-demo
```

## Updating the demo later

- Code: commit, then `npx vercel --prod`.
- Schema change: run `npm run db:migrate` against Neon (step 2–3 with the Neon URL),
  then re-run the seed so the snapshot matches the new columns. "Reset demo data" tells
  you if the snapshot is out of date.
