# RoomMate

Shared-room finance app: monthly contributions, daily expenses, other income, separate rent tracking, budgets,
monthly closing with carry-forward, reports (PDF/Excel/CSV), notifications and a permanent audit log.
All users share one Supabase database and see each other's changes live.

**Stack:** React 19 + TypeScript + Vite, Material UI, React Router, TanStack Query, React Hook Form + Zod, Recharts,
Supabase (Postgres, Auth, Realtime, Storage), PWA (vite-plugin-pwa), hosted on Vercel.

## 1. Set up Supabase (10 minutes)

1. Create a project at https://supabase.com.
2. **Database:** open *SQL Editor* and run the four files in `supabase/migrations/` **in order** (`...0001` to `...0004`).
   (Or with the CLI: `supabase link --project-ref <ref>` then `supabase db push`.)
3. **Auth > URL Configuration:** set *Site URL* to your Vercel URL and add these *Redirect URLs*:
   `https://YOUR-APP.vercel.app/**`, `http://localhost:5173/**`.
4. **Auth > Providers > Email:** leave enabled. For quick testing you may turn off "Confirm email".
5. **Project Settings > API:** copy the *Project URL* and the *anon / publishable* key.
   Never use the `service_role` key anywhere in this app.
6. **Realtime** is enabled by migration `...0004` (tables are added to the `supabase_realtime` publication).
   The private `receipts` bucket and its policies are also created there.

## 2. Run locally

```bash
cp .env.example .env.local     # fill in the two VITE_ variables
npm install
npm run dev                    # http://localhost:5173
npm run typecheck && npm test && npm run build
```

## 3. Deploy to Vercel

1. Push this folder to a GitHub repository (`.env*` files are git-ignored).
2. In Vercel: *Add New > Project*, import the repository (framework "Vite" is detected; `vercel.json` already contains the SPA rewrite).
3. Add environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Production + Preview), then deploy.
4. Put the final Vercel URL into Supabase *Site URL / Redirect URLs* (step 1.3) and redeploy if it changed.

## 4. First use

1. Register, then **Create a room** (default contribution 800; changeable any time in Settings).
2. Members register and **join with the invite code** (Members > Create invite code).
3. Admin: Monthly closing > *Set opening balance* if the room already holds money. Then record contributions.
4. Anyone: Add expense (large button, or the + button on phones).

## How the money works

`Available balance = opening balance + confirmed contributions + other income − confirmed expenses`

- Calculated in PostgreSQL (`numeric(12,2)`), never in the browser. The browser only formats numbers.
- Every change is written to an append-only `fund_transactions` ledger by database triggers.
- Unpaid dues and member-reported (unconfirmed) payments never count as money.
- Corrections and deletions are *reversals*: the original row is kept, the ledger gets an offsetting entry, and the audit log records old/new values.
- Rent has its own tables and never touches the ledger.
- Closing a month stores a frozen report, locks it, and opens the next month with the carry-forward amount. Reopening needs an admin and a reason.

## Security model

- Row Level Security is enabled on every table. Clients can only `SELECT` rows of rooms they are active members of.
- Clients have **no** INSERT/UPDATE/DELETE rights on financial tables; every write is a `SECURITY DEFINER` function that re-checks `auth.uid()`, room membership, role, month lock, and validates amounts/dates/ids.
- Idempotency: every create call carries a client request id, so double taps and retries cannot duplicate a record.
- Receipts live in a private bucket, scoped by room id folder, signed URLs expire after 5 minutes; images/PDF only, 5 MB max.
- Invitation codes are random, expiring, usage-limited and attempt-rate-limited.

## Tests

```bash
npm test            # unit tests (formatting, dates, amount validation)
npm run test:db     # 74 database tests on a throw-away PostgreSQL: finance maths, RLS isolation, closing, reopen, idempotency
```
