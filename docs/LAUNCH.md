# Launch checklist

What has to happen outside the code before real organisations sign up. The
code side (security, legal pages, invitations, data export, account closure)
is done; these need you, your accounts or a professional.

## This week

1. **Apply the new database migrations, then deploy.** In the Supabase SQL
   editor run, in order, `20261216120000_insider_hardening.sql` and
   `20261216130000_legal_and_invites.sql` (or ask Bolt to run them exactly as
   written). Then merge the pull request and let Bolt deploy. The current
   live app keeps working with the new database rules, so the order is safe.
2. **Fill in the business details** in `client/src/legal/company.ts`: company
   name and number, registered address, privacy and support email addresses,
   ICO registration number, effective date. Until you do, every legal page
   shows a "Draft" warning.
3. **Register with the ICO** and pay the data protection fee (most small
   businesses: tier 1). A UK business that processes personal data must.
   ico.org.uk/fee
4. **Have a solicitor read the legal pages** (privacy notice, terms, data
   processing terms, cookies). They are a careful starting point written for
   UK law, not legal advice.
5. **Rotate or delete the old Supabase project's service-role key** (it is in
   the old Deposit-Tracker repository's history).

## Before the first customer

6. **Email.** Supabase's built-in email sender only sends a few emails per
   hour and is not meant for production. Set up your own SMTP (e.g. Resend,
   Postmark or Amazon SES) on your own domain under Supabase → Authentication
   → SMTP, and edit the confirm-email and reset-password templates to say
   VoucherFlow.
7. **Supabase Auth settings** (Authentication → URL configuration and
   providers):
   - Site URL: your live domain. Redirect URLs: `<domain>/login`,
     `<domain>/reset-password`, `<domain>/invite/**`.
   - Email confirmation: on. Minimum password length: 10. Leaked-password
     protection: on.
   - CAPTCHA (hCaptcha or Cloudflare Turnstile): on, to stop fake sign-ups.
     If you use one, add its domain to the Content Security Policy in
     `client/public/_headers`.
8. **Backups.** The privacy notice says daily backups. That needs a paid
   Supabase plan (Pro); on the free plan, change the notice or upgrade.
   Point-in-time recovery is worth it once customers rely on you.
9. **Check where the database is hosted.** The legal pages say the EEA
   (Ireland). Supabase → Project settings → General shows the region; if it
   differs, change `dataLocation` in `client/src/legal/company.ts`.
10. **Your own domain** on Netlify, then check the security headers are live:
    `curl -sI https://<domain> | grep -i content-security-policy`.
11. **Turn on GitHub Actions** for the repository so the tests and the attack
    demo run on every pull request.

## Good to have for launch

- **Uptime monitoring** (e.g. Better Stack, UptimeRobot) on the home page.
- **Error reporting** (e.g. Sentry). It sends data to a third party: add it to
  the sub-processors in `client/src/legal/company.ts` and to the CSP.
- **Pricing.** The site says "free during early access" with 30 days' notice
  before charging. Decide the plans before that notice; Stripe Checkout and a
  subscription table are the next build.
- **A test run.** Sign up as a new organisation on the live site, invite a
  second email address, record a stack of vouchers with the keyboard, post a
  batch, bank part of it, run a report, download your data.

## What existing users will notice

- The first time they sign in after the deploy, everyone is asked to accept
  the terms once (so their agreement is on record).
- New look and navigation: Today, Receive, Post, Bank, Reports, with
  `Ctrl/Cmd+K` to find anything and `?` for all keyboard shortcuts.
- Nothing else changes in daily use. Companies, names, references and banks
  can no longer be permanently deleted by anyone through the API; the app
  only ever archived them, and still does.
