# Project memory

## Product intent & audience

- Multi-tenant B2B app (company/organisation accounts) on Vite + React frontend with Supabase (Postgres, auth, RLS).
- Core domain: companies, business settings, references, banks; UK-oriented (UK GDPR compliance is an explicit requirement — right to erasure via account closure).
- Audience: organisations whose owners/admins manage a team of users; team members invited by email.

## Brand personality & voice

- User-facing error/validation messages are plain, friendly English (e.g. "That person is already a member", "Give the organisation a name (2 to 200 characters)") — keep this tone in UI copy.

## Visual design & UX direction

- No explicit design system captured yet; no UI screens referenced in this turn (work so far is database/migration layer).

## Decisions, constraints & rationale

- Multi-tenancy: `accounts` (owner/admin/user roles via `account_users`), per-user `current_account_id`, `company_settings` seeded on account creation.
- Security posture is strict:
  - RLS everywhere; SECURITY DEFINER functions check `auth.uid()` and role helpers (`is_account_admin`, `is_account_owner`) server-side.
  - Invitation tokens stored as SHA-256 hashes (`vf_token_hash`); raw token returned once by `create_invitation`. Invitation table's token_hash column excluded from SELECT grants.
  - Uniform error on invalid/accepted/revoked/expired invitation links to prevent probing; invitation email must match the accepting user's auth email.
  - Transactions wrapped in migration DO blocks; note: the migration tool applies each migration atomically — transaction wrappers were dropped in the applied version.
- Dec 2026 release features (all applied, not yet wired into UI):
  - Data protection: no hard deletes of companies/names/references/banks/settings — archive only; sanity limits on values (no negative amounts, zero quantities, oversized text).
  - Append-only audit trail (who/what changed) readable by owners/admins, tamper-proof via app.
  - Terms acceptance tracking (version + timestamp) on users.
  - Owner-only account closure with typed-name confirmation; closed accounts fully unreachable; satisfying UK GDPR erasure.
  - Email invitations: admin/user roles (owner invites admins only), 7-day expiry, one-time tokens, replacing prior open invitation per email, rate limits (50/day/account), max 5 owned orgs per user; new sign-ups via invitation join the existing account.
- Keep authentication requirements and references to secure storage; never store or echo tokens, hashes, or secrets in app memory.

## Open questions & assumptions

- UI screens for invitations, account closure, terms acceptance, and audit log still need to be built/wired to these functions.
- No `.bolt/prompt` present; no brand/design direction captured yet.
- Exact audit-log schema and UI access patterns not yet observed (referenced only in release summary).