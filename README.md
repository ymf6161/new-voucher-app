# VoucherFlow

Charity vouchers from the door to the bank. Organisations record the vouchers
they receive (keyboard-first, one at a time or a whole stack), post them in
batches to voucher companies or to a voucher processor that pays them out
(usually less a fee), record the deposits when the money arrives, including money paid straight
in, and report on all of it.

**Receive → Post → Bank → Report**, for many organisations (tenants), each with
its own team.

## How it is built

- **Frontend:** React + Vite + Tailwind (`client/`), deployed as a static site
  on Netlify (`client/public/_redirects`, `client/public/_headers`).
- **Backend:** Supabase only. There is no server of our own: the browser talks
  to Supabase with the public anon key and the user's login, through
  `client/src/lib/supabase-api.ts`. **Every rule that matters is enforced in
  the database** (row-level security, triggers and functions in
  `supabase/migrations/`), because anything checked only in the browser can be
  bypassed. See [docs/SECURITY.md](docs/SECURITY.md).

## Run it locally

```bash
cp .env.example .env      # then fill in your Supabase project URL and anon key
npm install
npm run dev               # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run check` | Type check |
| `npm test` | Unit tests (report maths, CSV safety) |
| `npm run build` | Production build into `dist/` |
| `supabase/tests/run.sh` | Database security tests on a throwaway local Postgres |
| `supabase/tests/attack/run.sh` | Attack demo: a stranger, an insider and a signed-out visitor try 40 attacks through Supabase's API server |

The two database scripts need `psql` and a Postgres you can create databases
in (`PGHOST`, `PGUSER`, ...). CI runs everything on every pull request
(`.github/workflows/checks.yml`).

## Database changes

Migrations live in `supabase/migrations/` and only ever **add** (tables,
columns, functions, rules): nothing in them deletes data. Apply new ones in
the Supabase SQL editor (or ask Bolt to run them unchanged) **before**
deploying the app code that needs them. Files named
`2026…_2026…_*.sql.sql` are Bolt's records of migrations it has applied;
they repeat the SQL of the file named after them and are safe to re-run.

## Where things are

| Path | What |
| --- | --- |
| `client/src/pages/` | Screens: landing, legal, Today, Receive, Post, Bank, Reports, settings |
| `client/src/lib/navigation.ts` | Every page, action and keyboard shortcut |
| `client/src/lib/supabase-api.ts` | All reads and writes to Supabase |
| `client/src/legal/company.ts` | Business details shown on the legal pages: **fill in before launch** |
| `supabase/migrations/` | Database schema, security rules and functions |
| `supabase/tests/` | Database security tests and the attack demo |
| `docs/SECURITY.md` | What is enforced where, and the attack results |
| `docs/LAUNCH.md` | What has to happen before real customers sign up |

## Keyboard

`Ctrl/Cmd+K` or `/` search and commands · `N` new voucher · `E` batch entry ·
`P` post · `D` record a deposit · `g` then `t r p b o` to jump to Today,
Receive, Post, Bank, Reports · `?` all shortcuts.
