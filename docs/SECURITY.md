# Security

VoucherFlow has no server of its own. The browser talks to Supabase with the
public anon key and the signed-in user's token, so **the database is the only
place rules can be enforced**. Anything checked only in the React code can be
skipped by calling the Supabase API directly.

## What the database enforces

| Rule | Where |
| --- | --- |
| A user only reaches rows of accounts they belong to | RLS, `20261013130000_harden_tenant_isolation.sql` |
| Signed-out visitors can read nothing | same |
| Rows can't point at another account's company, name, reference, bank, batch or deposit | `vf_check_links` trigger |
| Rows can't be moved to another account | `vf_check_links` trigger |
| Posted or banked vouchers can't be deleted, and only their Received from, Reference and Notes can be edited; vouchers can't be posted or banked by a direct write | `vf_guard_voucher_writes` trigger (`20261102160000_edit_details_of_posted_vouchers.sql`) |
| Batches and deposits change only through functions that run as one transaction and re-check status rules | `save_batch`, `set_batch_status`, `delete_batch`, `create_deposit`, `update_deposit`, `add_deposit_vouchers`, `add_deposit_adjustments`, `remove_deposit_voucher`, `delete_deposit` |
| Extra, missing and direct banking lines exist only as part of a deposit, and are cancelled rather than deleted when it is undone | `vf_guard_voucher_writes`, `vf_add_deposit_lines` |
| A deposit's vouchers, fee and banked amount must add up, or a reason is recorded | `vf_settle_deposit` |
| Only voucher processors (`kind = 'agent'`) can be used as processors, and only voucher companies on vouchers | `vf_check_links`, `vf_guard_company_kind` |
| A batch's total is worked out from its vouchers | `save_batch` |
| Bulk edit changes Received from, Reference and Notes on any voucher; other fields only on vouchers not yet posted or banked | `bulk_update_vouchers` |
| Bank details and business settings (printed on remittances) can be changed by owners and admins only | RLS on `banks`, `company_settings` |
| Only owners change roles; an account always keeps an owner | `set_member_role`, `vf_keep_an_owner` trigger |
| Master data (companies, names, references, banks, settings, accounts) is archived, never deleted, through the API | `20261216120000_insider_hardening.sql` |
| Amounts above zero, quantities 1 or more, length limits on all free text, logo must be an embedded image | CHECK constraints, same migration |
| Every insert, update and delete is written to an audit log that owners and admins can read and nobody can change | `audit_log`, `vf_audit` trigger, same migration |
| Invitations: one-time, 7-day links for one email address; only a hash of the secret is stored; only owners invite admins | `create_invitation`, `accept_invitation`, `20261216130000_legal_and_invites.sql` |
| A closed account cannot be reached by anyone; its data is kept, not deleted | `close_account`, membership helpers, same migration |

The functions and triggers are in
`supabase/migrations/20261014120000_enforce_voucher_rules.sql`. The app calls
them from `client/src/lib/supabase-api.ts`.

### Roles

- **owner**: everything, including changing roles and removing members.
- **admin**: everything except roles and membership.
- **user**: records and posts vouchers, makes batches and deposits; can read
  but not change banks and business settings.

## Browser-side protections

- **Security headers** (`client/public/_headers`): a Content Security Policy
  that only allows the app's own scripts and Supabase, no framing
  (clickjacking), HSTS, nosniff, strict referrer and permissions policies.
- **CSV exports** neutralise spreadsheet formulas: text starting with
  `= + - @` gets a leading apostrophe, so a donor name like `=HYPERLINK(...)`
  can't run in Excel (`csvCell` in `client/src/lib/csv-export.ts`).
- **Fonts are bundled**, so no visitor's IP address is sent to Google.
- Passwords need at least 10 characters (set the same in Supabase, below).
- `npm audit`: 0 known vulnerabilities at the time of writing.

## Attack demo

`supabase/tests/attack/run.sh` sends 40 real attacks through PostgREST
(Supabase's API server) as three people: **Mallory**, a stranger with her own
account; **Carol**, a staff member with the plain "user" role inside the
victim's account; and a signed-out visitor. Before the December 2026
hardening, 7 insider attacks succeeded
([before](security/attack-run-before-fixes.txt)): permanently deleting
companies and donors, recording negative amounts or zero quantities, storing
megabytes of junk, and changing records with no trace. Now all are blocked
([after](security/attack-run-after-fixes.txt)). No stranger or signed-out
attack ever succeeded.

## Tests

`supabase/tests/run.sh` builds a throwaway database from every migration and
runs `security_test.sql`. That script acts as three users (two separate
accounts, plus a plain `user` in one of them), each through the same
`authenticated` role the browser uses. It checks every rule above, both
that the allowed action works and that the blocked one is refused. CI
(`.github/workflows/checks.yml`) runs it on every pull request.

```sh
# needs a local Postgres you can create databases in
PGHOST=localhost PGUSER=postgres supabase/tests/run.sh
```

## Steps to do in the Supabase dashboard

These can't be done from the repository.

1. **Apply the migrations** to the production project (`supabase db push`, or
   paste any not yet applied into the SQL editor, in order). Then check:
   ```sql
   select tablename, policyname, cmd from pg_policies where schemaname = 'public' order by 1;
   select proname from pg_proc where proname in ('save_batch', 'create_deposit', 'bulk_update_vouchers');
   ```
2. **Rotate the old project's service-role key** (it is in Deposit-Tracker's
   git history), or delete that project.
3. **Auth → URL configuration**: set the Site URL to the live domain and add
   `<domain>/invite/**` as well as
   `<domain>/login` and `<domain>/reset-password` as redirect URLs. Remove any
   localhost or old-domain entries.
4. **Auth → Providers → Email**: keep "Confirm email" on.
5. **Auth → Attack protection**: turn on leaked-password protection, and set
   the minimum password length to 10 (the app asks for 10).
6. **Never** put the service-role key in the frontend or in a `VITE_` variable.
   Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` belong there.

## Known gaps

- The business logo is stored as a data URL in `company_settings` (now limited
  to an embedded image of up to about 5 MB, admins only). It should move to
  Supabase Storage with per-account storage policies.
- No two-factor sign-in yet. Supabase Auth supports authenticator-app (TOTP)
  MFA; adding it is the next security feature worth building.
- Sign-up has no CAPTCHA. Supabase rate-limits sign-ups, but turning on its
  CAPTCHA support (hCaptcha or Cloudflare Turnstile) stops bulk fake accounts.
- The Today page and reports load every voucher of the account (page by page)
  and total them in the browser. Correct, but slow for very large accounts;
  SQL views or functions should do the totals.
- Closed accounts are kept, not erased: the operator erases them when the
  retention period ends (see the privacy notice). There is no automatic job.
