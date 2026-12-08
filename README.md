# Family HQ

A calm, mobile-first PWA that runs the household:

- **Jobs** — recurring chores, owned by one person or **taking turns** (dishes rotate nightly, cleaning weekly)
- **Shopping** — a shared list anyone in the house can add to
- **Dinner** — who's cooking each night of the week
- **Home** — the dog tracker, bin night, the family calendar, solar and weather
- **Kitchen screen** (`/kitchen`) — all of it on a wall-mounted iPad, updating live

…plus a **Today** dashboard as the home screen.

Built with Next.js 14 (App Router), TypeScript, Tailwind, and Supabase (auth,
Postgres, RLS). Deploys to the Vercel free tier.

---

## Setup (about 10 minutes)

### 1. Create a Supabase project

1. Go to [supabase.com](https://supabase.com) and create a new project.
2. Wait for it to finish provisioning.

### 2. Load the database

1. In the Supabase dashboard, open **SQL Editor**.
2. Open [`supabase/schema.sql`](supabase/schema.sql) from this repo, copy the
   **whole file**, paste it in, and click **Run**. It creates every table, the
   security rules (RLS), and the onboarding functions in one go.

### 3. Turn off email confirmation (so kids can use fake emails)

Kids sign in with made-up addresses like `mia@family.local`, so there's no inbox
to confirm.

- Go to **Authentication → Sign In / Providers → Email**.
- Turn **Confirm email** off.
- (Leave "Enable email provider" on.)

### 4. Add your keys locally

1. In Supabase, go to **Project Settings → API**.
2. Copy the **Project URL** and the **anon public** key.
3. Copy `.env.local.example` to `.env.local` and paste them in:

   ```bash
   cp .env.local.example .env.local
   ```

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   ```

If these are missing the app still builds and runs — it just shows a banner
telling you it isn't connected yet.

### 5. Run it

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## First run

1. **Create an account** (any email + password). With email confirmation off,
   you're straight in.
2. Choose **Start a family** → you become the parent and get a 6-letter join
   code. It's shown on the Today screen any time.
3. Everyone else creates their own account, chooses **Join a family**, enters the
   code, and picks parent or kid.

### Who can do what

| Action                        | Parent | Kid |
| ----------------------------- | :----: | :-: |
| Tick their own jobs off       |   ✅   | ✅  |
| Add / edit / delete jobs      |   ✅   | ❌  |
| Add to the shopping list      |   ✅   | ✅  |
| Tick shopping items off       |   ✅   | ✅  |
| Edit the dinner roster        |   ✅   | ❌  |

Every household is fully isolated by Postgres Row Level Security — nothing ever
crosses between families.

---

## Deploy to Vercel

1. Push this repo to GitHub.
2. Import it at [vercel.com](https://vercel.com).
3. Add the two environment variables (`NEXT_PUBLIC_SUPABASE_URL` and
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`) in the project settings.
4. Deploy.

---

## Updating an existing database

New features come as migration files in `supabase/migrations/`. Paste each one
into the Supabase SQL Editor and run it, oldest first. The latest is
`2026_v6_home_hub.sql` (removes coins; adds turns, the kitchen screen, the dog
tracker, calendars, bins, solar and weather settings).

If you use push reminders, redeploy the Edge Function after v6 so reminders
follow whose turn it is: `supabase functions deploy send-reminders --no-verify-jwt`.

## Kitchen screen

Sign up on the iPad with a made-up email (e.g. `kitchen@family.local`), join
the family with the code, and choose **Kitchen iPad**. It opens straight to
`/kitchen`: it can tick jobs off and log the dog, but can't change settings and
never appears as a person. Add it to the Home Screen and set Auto-Lock to Never.
Between 10pm and 6am it dims to a clock.

## Calendar

Parents add a calendar link in **Home → Settings → Calendars**. For iCloud: in
the Calendar app tap ⓘ next to the shared calendar, turn on **Public Calendar**
and copy the link. The server reads it every 10 minutes; it's read-only.

## Solar

`lib/solar.ts` shows demo numbers. Hooking up the real inverter means writing
one `SolarProvider` for its brand and swapping it in.

## Notes

- **Add to Home Screen** on iOS/Android for a full-screen, app-like experience.
- No coins or points: jobs are just jobs.

## Project structure

```
app/
  (app)/            # signed-in area (Today, Jobs, Shopping, Dinner) + tab bar
  login, signup, onboarding
components/         # UI + the household context provider
lib/
  dates.ts          # the single "is this job due today?" rule, used everywhere
  supabase/         # browser + server clients (safe when env vars are missing)
supabase/schema.sql # paste-and-run database setup
middleware.ts       # session refresh + auth gating
```
