# Timeclock

A small-team time clock app. Employees clock in/out with location capture per punch;
HR gets a weekly timesheet with editable pay rates, overtime flags, and punch-level detail
including a "fix missed punch" audit trail. Multi-tenant: many businesses, each fully isolated.

Built with React (Vite) + Tailwind CSS on the frontend, Supabase (Postgres, Auth) on the backend.

## Stack

- React 18 + Vite
- Tailwind CSS (light/dark, single accent color)
- React Router v6
- Supabase (`@supabase/supabase-js`) for auth + database
- Tabler icons (`@tabler/icons-react`)
- OpenStreetMap Nominatim for reverse geocoding (no API key required)

## 1. Create a Supabase project

Go to [supabase.com](https://supabase.com), create a new project, and grab from
**Project Settings → API**:

- Project URL
- `anon` public API key

## 2. Configure environment variables

```bash
cp .env.example .env
```

Edit `.env`:

```
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

## 3. Run the database schema

The entire schema is one file: [`0001_schema.sql`](supabase/migrations/0001_schema.sql).

> ⚠️ **It starts by dropping every Timeclock table and deleting every row in `auth.users`.**
> It's written to build a clean database from nothing, not to preserve anything. Export
> anything you care about first. If other apps share this Supabase project, delete the
> `delete from auth.users;` line before running it.

**Option A — Supabase SQL Editor (fastest):** paste the file's contents and run it.

**Option B — Supabase CLI:**

```bash
supabase link --project-ref your-project-ref
supabase db push
```

It creates:

- `organizations` — one row per business
- `employees` — profile, department, hourly rate, role (`employee` | `hr`), `org_id`
- `punches` — clock in/out timestamps, break minutes, GPS + address per punch, matched job site,
  off-site flags, and an edit audit trail (`edited_by`, `edit_reason`, `edited_at`)
- `locations` — job sites (coordinates + radius) per business
- `invitations` — invitation codes, which is how a new account gets attached to an existing business
- `punch_corrections` — employee correction requests with both sides' reasons and the decision
- Row Level Security scoped to the caller's organization on every table

Re-running it is always safe in the sense that it produces the same result — it just wipes
whatever was there first.

## 4. Create your first business

Sign up at `/signup`, choose **New business**, and give it a name. That creates the organization
and makes you its **HR**. From the **Team** page, create an invitation code for each teammate — you set their
name, role, and pay rate, and get back a ten-character code like `KPX7MQ2RTN`.

Hand that code over however you like: text, chat, a note. They enter it at `/signup`, or open
`/signup?code=KPX7MQ2RTN` directly, and land in your business with exactly the role and rate you
chose. Each code is single use.

**A code is the only way to join a team.** Signup asks up front whether you're joining a team or
starting a business, and each path requires its own field — a code, or a business name. The
database enforces the same rule: `handle_new_user` raises rather than inventing an organization
when neither is supplied. Without that, someone who mistyped their code would silently end up as
HR of a private business named after their own email address, which looks like a successful signup
and is very hard to notice.

**Handing out a code sends no email at all**, which is the point — Supabase's built-in mail service
only reliably delivers to your own project team members and is rate-limited to a couple of messages
an hour, so anything email-based fails for real employees until you configure custom SMTP. Signup
sends no email either, provided you turn off email confirmation as described below — which means
onboarding never touches email at all.

Three properties worth knowing, all enforced in the database rather than the UI:

- **A user cannot choose their organization.** `org_id` comes either from an unused invitation
  row (which only HR of that org could have created) or from a brand-new organization. It is never
  read from client-supplied signup metadata.
- **A user cannot choose their role.** Same mechanism — the invitation row, or the hardcoded `hr`
  for whoever creates the business.
- **A code grants only what was written on it.** It's a bearer secret, so treat it like a password:
  10 characters from a 31-character alphabet via `gen_random_bytes` (not `random()`), single use,
  and revocable from the Team page until someone redeems it.

### Required: turn off email confirmation

Under **Authentication → Providers → Email**, uncheck **Confirm email**. Signup then returns a
session immediately and the app signs the person straight in.

This is a deliberate choice, not a shortcut. Email verification would add nothing here — the
invitation code is what actually gates joining a business, and `org_id` and `role` are read off
the invitation row in the database, never from the email address or from signup metadata. Against
that, requiring confirmation makes signup depend on Supabase's built-in mailer, which delivers
reliably only to your own project team members and caps out at a couple of messages an hour. Real
employees would simply never receive the mail.

Two things to know if you turn confirmation back on:

- **The emailed link is a dead end.** It redirects to the project's **Site URL**, `localhost:3000`
  on a fresh project, so anyone confirming from the deployed site lands on nothing. (The account is
  still confirmed — verification happens on Supabase's side *before* the redirect.) Signup
  therefore falls back to a **code** step that calls `verifyOtp`, which works from any origin.
- **The stock template contains no code.** Add `{{ .Token }}` under **Authentication → Email
  Templates → Confirm signup**, or the code step has nothing to verify:

  ```html
  <p style="font-size:24px;letter-spacing:4px"><strong>{{ .Token }}</strong></p>
  ```

  Length comes from **OTP length** in the same Email provider settings; the form accepts 4–10
  digits, so any setting works unchanged. You'll also want custom SMTP, or the rate limit above
  applies. Set **Site URL** to the deployed origin either way — password resets still use a link.

### Optional: emailed invitations

[`supabase/functions/invite-employee`](supabase/functions/invite-employee/index.ts) can email an
invite instead of handing over a code. It is **not required and not currently called by the app** —
codes replaced it. If you want it, configure custom SMTP under **Authentication → Emails**, deploy
with `supabase functions deploy invite-employee`, and wire it back into the Team page.

## 5. Install dependencies and run

```bash
npm install
npm run dev
```

The app runs at `http://localhost:5173`. Employees land on their clock; HR lands on the
dashboard, based on their `employees.role`.

## 6. Build for production

```bash
npm run build
```

Deploy the `dist/` folder to any static host (Vercel, Netlify, Supabase Storage + a CDN, etc.).
Remember to set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build-time environment
variables on whatever platform you deploy to.

## Pages

| Route | Who | What |
|---|---|---|
| `/` | public | Marketing site: features, how it works, monthly pricing, FAQ |
| `/app` | signed in | Sends each role to its own home (`/dashboard` or `/clock`) |
| `/login` | employees | Employee sign-in |
| `/hr/login` | HR | HR sign-in |
| `/clock` | employees | Live timer, clock in/out, breaks |
| `/timecard` | employees | Own punches for any week, past or present |
| `/dashboard` | HR | Weekly Mon–Fri timesheet, rates, pay (employees only) |
| `/dashboard/employee/:id` | HR | Punch detail + fix missed punch |
| `/requests` | HR | Approve or decline correction requests |
| `/team` | HR | Create invitation codes, set roles, deactivate |
| `/sites` | HR | Job sites and their radii |

HR administers people and timesheets and does not clock in, so `/clock` and `/timecard` are
employee-only, the two roles' navigations are mutually exclusive, and HR never appears as a row on
the timesheet.

**The two roles sign in through separate doors.** Supabase has a single user pool, so the split is
enforced after authentication: sign in, check the role on the profile, and sign back out if it
doesn't match the door. An employee account submitted at `/hr/login` is rejected with a link across,
and vice versa — the session is never left open on the wrong side.

## How it works

- **Tenancy**: every table is scoped by `org_id`, enforced in RLS via a `current_org_id()`
  security-definer function. Two businesses in the same database can never see each other's rows.
- **Location capture**: `navigator.geolocation.getCurrentPosition()` is called once at the moment
  of each clock in *and* clock out, then reverse-geocoded via Nominatim. There is no continuous
  tracking. If permission is denied, the punch still goes through, flagged as having no location.
- **Job sites**: each punch is matched to the nearest active site by haversine distance. Inside the
  radius, the site is recorded on the punch. Outside every site, the punch still saves but is
  flagged off-site and shown to HR on the dashboard. A business with no sites configured
  never sees off-site flags — it's opt-in by adding your first site.
- **Breaks**: an employee can start/end an unpaid break while clocked in; break minutes are
  deducted from the shift total.
- **Overtime**: any employee whose Mon–Fri total exceeds 40 hours is flagged on the dashboard.
- **Fix missed punch**: HR can only edit punches missing a `clock_out`. Saving requires a
  reason and stamps `edited_by` / `edit_reason` / `edited_at` for a visible audit trail on the
  punch detail page.
- **Correction requests**: from their timecard an employee can request a fix to a punch, or report
  a shift that was never clocked in at all, always with a written reason. HR approves or
  declines on the Requests page and must give their own reason, which the employee then sees next to
  the decision. Approving rewrites the punch — or creates it, for a never-recorded shift — and
  stamps the same audit trail. Declining changes nothing.

  Approval runs through a single `review_punch_correction()` security-definer function rather than
  client-side writes, for two reasons: editing the punch and closing the request can't come apart
  half-done, and `punch_corrections` has no UPDATE policy at all, so an employee cannot move their
  own request to `approved`.

## Pricing page

The marketing site at `/` advertises three monthly plans. The tiers live in one file,
[`src/lib/pricing.js`](src/lib/pricing.js) — edit the numbers there and the page follows.

The plans are **display-only**. Nothing is wired to a payment processor, and the seat limits
("up to 10 employees") are marketing copy rather than a limit the app enforces. Adding real
billing means a processor, a checkout flow, a webhook to record subscription state, and
enforcement of those seat counts.

## Explicitly out of scope

CSV/export, hard geofencing that blocks punches outright, scheduling, PTO, biometrics, SSO,
and payment processing for the subscription plans described above.
