import { Link } from "wouter";
import { AlertTriangle } from "lucide-react";
import { SiteLayout } from "@/components/site-layout";
import { useAuth } from "@/hooks/use-auth";
import { LEGAL, LEGAL_IS_DRAFT, TERMS_VERSION } from "@/legal/company";

// Plain-English legal pages for a UK business under the UK GDPR, the Data
// Protection Act 2018 and PECR. A starting point, not legal advice: every
// company detail comes from client/src/legal/company.ts.

function Doc({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  return (
    <SiteLayout signedIn={isAuthenticated}>
      <article className="mx-auto max-w-3xl px-5 py-12">
        {LEGAL_IS_DRAFT && (
          <div role="note" className="mb-8 flex gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
            <p>Draft: the business details in [brackets] have not been filled in yet.</p>
          </div>
        )}
        <p className="text-sm text-muted-foreground">Version {TERMS_VERSION} · effective {LEGAL.effectiveDate}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-4 text-lg text-muted-foreground">{intro}</p>
        <div className="mt-10 space-y-8 text-[15px] leading-7 [&_a]:text-primary [&_a]:underline [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p+p]:mt-3 [&_table]:w-full [&_table]:text-sm [&_td]:border-b [&_td]:py-2 [&_td]:pr-4 [&_td]:align-top [&_th]:border-b [&_th]:py-2 [&_th]:pr-4 [&_th]:text-left [&_ul]:space-y-1">
          {children}
        </div>
      </article>
    </SiteLayout>
  );
}

const Who = () => (
  <>
    {LEGAL.product} is run by {LEGAL.companyName} (company number {LEGAL.companyNumber}), {LEGAL.registeredAddress}.
    We are registered with the Information Commissioner's Office ({LEGAL.icoRegistration}).
  </>
);

export function PrivacyPage() {
  return (
    <Doc title="Privacy notice" intro="What personal information VoucherFlow holds, why, and the rights you have over it.">
      <section>
        <h2>Who we are</h2>
        <p><Who /> Write to <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a> about anything in this notice.</p>
      </section>
      <section>
        <h2>Our two roles</h2>
        <p><strong>For your login and your organisation's account</strong> we are the <em>controller</em>: we decide why and how that information is used. This notice covers that.</p>
        <p><strong>For the records your organisation keeps in VoucherFlow</strong> (vouchers, the names of people who give them, references, bank details) your organisation is the controller and we are its <em>processor</em>: we only handle that information to run the service, under the <Link href="/dpa">data processing terms</Link>. People whose details an organisation has entered should contact that organisation first.</p>
      </section>
      <section>
        <h2>What we hold about you, and why</h2>
        <table>
          <thead><tr><th>Information</th><th>Why we use it</th><th>Lawful basis</th></tr></thead>
          <tbody>
            <tr><td>Name, email address, password (stored only as a secure hash)</td><td>To create your login and let you sign in</td><td>Contract</td></tr>
            <tr><td>Your organisation's name, address and charity number, your role, who invited you</td><td>To run the account and control who can see what</td><td>Contract</td></tr>
            <tr><td>A log of changes made to records (who, what, when)</td><td>Security, and so your organisation can see who changed its records</td><td>Legitimate interests</td></tr>
            <tr><td>Technical data: IP address, browser, times of sign-in (kept by our hosting providers)</td><td>Security and to stop abuse</td><td>Legitimate interests</td></tr>
            <tr><td>Which version of these terms you agreed to, and when</td><td>To show what we agreed</td><td>Legal obligation and contract</td></tr>
            <tr><td>Messages you send us</td><td>To answer you</td><td>Legitimate interests</td></tr>
          </tbody>
        </table>
        <p>We do not sell personal information, use it for advertising, track you across other sites, or make automated decisions about you.</p>
      </section>
      <section>
        <h2>Where it is kept, and who helps us</h2>
        <p>The database is hosted in {LEGAL.dataLocation}. These companies process data for us under contract:</p>
        <table>
          <thead><tr><th>Company</th><th>What for</th><th>Where</th></tr></thead>
          <tbody>{LEGAL.subProcessors.map((s) => <tr key={s.name}><td>{s.name}</td><td>{s.purpose}</td><td>{s.location}</td></tr>)}</tbody>
        </table>
        <p>Where information can be reached from outside the UK, it is protected by UK adequacy regulations or the UK International Data Transfer Addendum.</p>
      </section>
      <section>
        <h2>How long we keep it</h2>
        <ul>
          <li>While your account is open, we keep your information so the service works.</li>
          <li>When an organisation closes its account, nobody can reach its records any more. Financial records are then kept for up to 6 years after the end of the financial year they relate to, because organisations and we may have to produce them for tax and charity law, and are then erased.</li>
          <li>Backups are overwritten within 30 days.</li>
        </ul>
      </section>
      <section>
        <h2>How we protect it</h2>
        <p>Everything is sent over encrypted connections and stored encrypted by our database provider. Each organisation's records are walled off from every other's inside the database itself, roles limit who can change what, and every change is logged. We test this with automated attacks on every change to the code.</p>
      </section>
      <section>
        <h2>Your rights</h2>
        <p>You can ask us to: give you a copy of your information; correct it; erase it; restrict or object to how we use it; or send it to you or another provider in a machine-readable form. Owners can download all of their organisation's records at any time from <em>Your data</em> in the app, and close the account there. Email <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>; we reply within one month and it is free.</p>
        <p>If you are unhappy with how we handle your information, you can complain to the Information Commissioner's Office at <a href="https://ico.org.uk/make-a-complaint/" rel="noreferrer">ico.org.uk</a> or on 0303 123 1113. We would like the chance to put things right first.</p>
      </section>
      <section>
        <h2>Cookies and storage</h2>
        <p>We only store what keeps you signed in and remembers your display choices. See <Link href="/cookies">cookies and storage</Link>.</p>
      </section>
      <section>
        <h2>Changes</h2>
        <p>If we change this notice in a way that matters, we will ask you to read and accept the new version the next time you sign in.</p>
      </section>
    </Doc>
  );
}

export function TermsPage() {
  return (
    <Doc title="Terms of service" intro="The agreement between your organisation and us when you use VoucherFlow.">
      <section>
        <h2>1. Who these terms are between</h2>
        <p><Who /> These terms are between us and the organisation that opens an account ("you"). The person who signs up confirms they are allowed to agree to them for that organisation.</p>
      </section>
      <section>
        <h2>2. The service</h2>
        <p>VoucherFlow lets you record charity vouchers, post them in batches, record bank deposits and produce reports. We keep improving it and may change features; we will not remove a core feature you rely on without reasonable notice.</p>
        <p>VoucherFlow is a record-keeping tool. It is not financial, tax or legal advice, and it does not claim Gift Aid or file anything with HMRC or the Charity Commission for you. You remain responsible for your own accounts.</p>
      </section>
      <section>
        <h2>3. Price</h2>
        <p>VoucherFlow is {LEGAL.pricing}. We will give you at least 30 days' notice by email before we start charging, and you can download your data and close your account before then.</p>
      </section>
      <section>
        <h2>4. Your account</h2>
        <ul>
          <li>Keep passwords to yourselves. Each person should have their own login.</li>
          <li>Owners decide who joins and what role they have, and are responsible for what their team does in the account.</li>
          <li>Tell us straight away at <a href={`mailto:${LEGAL.supportEmail}`}>{LEGAL.supportEmail}</a> if you think someone has got into your account.</li>
        </ul>
      </section>
      <section>
        <h2>5. Your data</h2>
        <p>Everything you put into VoucherFlow stays yours. You can download it at any time. We handle it only to run the service, as set out in the <Link href="/dpa">data processing terms</Link>, which form part of these terms. You are responsible for having a lawful reason to record the people whose details you enter, and for telling them about it in your own privacy notice.</p>
      </section>
      <section>
        <h2>6. Fair use</h2>
        <p>Do not use VoucherFlow to break the law, to store information you have no right to hold, to try to reach other organisations' data, to overload or attack the service, or to resell it without our agreement.</p>
      </section>
      <section>
        <h2>7. Availability and support</h2>
        <p>We work to keep VoucherFlow available and your data safe, and back it up daily, but during early access we cannot promise it will always be available or free of errors. Keep your own exports of anything you cannot afford to lose.</p>
      </section>
      <section>
        <h2>8. Ending</h2>
        <p>You can close your account at any time from <em>Your data</em>. We may suspend or close an account that breaks these terms, or end the service with at least 60 days' notice; you will be able to download your data first. What happens to the data afterwards is set out in the <Link href="/privacy">privacy notice</Link>.</p>
      </section>
      <section>
        <h2>9. Liability</h2>
        <p>Nothing in these terms limits liability for death or personal injury caused by negligence, for fraud, or for anything else that cannot be limited by law. Apart from that, we are not liable for indirect or consequential loss or for loss of profit, and our total liability in any 12 months is limited to the greater of the fees you paid us in that period and £100.</p>
      </section>
      <section>
        <h2>10. Changes and law</h2>
        <p>If we change these terms in a way that matters, we will ask you to accept the new version when you next sign in. These terms are governed by the law of England and Wales, and the courts of England and Wales have jurisdiction.</p>
      </section>
    </Doc>
  );
}

export function DpaPage() {
  return (
    <Doc title="Data processing terms" intro="How we handle the personal information your organisation keeps in VoucherFlow, as UK GDPR Article 28 requires.">
      <section>
        <h2>1. Roles</h2>
        <p>For the records you keep in VoucherFlow, you are the controller and we ({LEGAL.companyName}) are your processor. These terms form part of the <Link href="/terms">terms of service</Link>.</p>
      </section>
      <section>
        <h2>2. What we process</h2>
        <table>
          <tbody>
            <tr><th>Subject matter</th><td>Running VoucherFlow for you</td></tr>
            <tr><th>Duration</th><td>While your account is open, then as set out in section 8</td></tr>
            <tr><th>Nature and purpose</th><td>Storing, showing, organising, exporting and backing up your records</td></tr>
            <tr><th>Types of personal data</th><td>Names, addresses, phone numbers and email addresses of people who give or receive vouchers; amounts and dates; references and notes; your team's names and email addresses</td></tr>
            <tr><th>Data subjects</th><td>Donors and other people your organisation deals with; your staff and volunteers</td></tr>
          </tbody>
        </table>
        <p>Please do not enter special category data (for example health or religious belief beyond what a donation itself implies) in free-text notes.</p>
      </section>
      <section>
        <h2>3. What we promise</h2>
        <ul>
          <li>We only process the data on your documented instructions: using VoucherFlow as designed counts as your instructions.</li>
          <li>Everyone at our end who can reach the data is bound to keep it confidential.</li>
          <li>We keep the security measures in section 6 in place.</li>
          <li>We help you answer requests from people exercising their rights, and with data protection impact assessments, where we reasonably can.</li>
          <li>We tell you without undue delay, and within 48 hours, after we become aware of a personal data breach affecting your data.</li>
          <li>We give you the information you need to show these terms are kept, and allow reasonable audits on 30 days' notice.</li>
        </ul>
      </section>
      <section>
        <h2>4. Sub-processors</h2>
        <p>You authorise us to use these sub-processors. We will tell you at least 30 days before adding or replacing one, so you can object or close your account.</p>
        <table>
          <thead><tr><th>Company</th><th>What for</th><th>Where</th></tr></thead>
          <tbody>{LEGAL.subProcessors.map((s) => <tr key={s.name}><td>{s.name}</td><td>{s.purpose}</td><td>{s.location}</td></tr>)}</tbody>
        </table>
      </section>
      <section>
        <h2>5. International transfers</h2>
        <p>The database is hosted in {LEGAL.dataLocation}. Any transfer outside the UK relies on UK adequacy regulations or the UK International Data Transfer Addendum.</p>
      </section>
      <section>
        <h2>6. Security measures</h2>
        <ul>
          <li>Encryption in transit (TLS) and at rest (by our database provider).</li>
          <li>Each organisation's data is separated inside the database by row-level security, so one organisation cannot reach another's even through the API.</li>
          <li>Roles (owner, admin, user) limit who can change bank details, settings and the team.</li>
          <li>Posted and banked records cannot be altered or deleted; every change is written to an audit log that nobody can edit.</li>
          <li>Daily backups; automated security tests, including simulated attacks, on every change.</li>
        </ul>
      </section>
      <section>
        <h2>7. Your instructions</h2>
        <p>If we think an instruction breaks data protection law, we will tell you.</p>
      </section>
      <section>
        <h2>8. At the end</h2>
        <p>Before closing your account you can download all your data. After closure it cannot be reached by anyone, is kept only as long as the law requires for financial records, then erased, as described in the <Link href="/privacy">privacy notice</Link>. If you want it erased sooner and no law requires us to keep it, email <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>.</p>
      </section>
    </Doc>
  );
}

export function CookiesPage() {
  return (
    <Doc title="Cookies and storage" intro="VoucherFlow keeps a few small items in your browser. None of them track you.">
      <section>
        <table>
          <thead><tr><th>Name</th><th>Type</th><th>What it does</th><th>How long</th></tr></thead>
          <tbody>
            <tr><td>sb-…-auth-token</td><td>Local storage</td><td>Keeps you signed in (strictly necessary)</td><td>Until you sign out</td></tr>
            <tr><td>voucherflow-theme</td><td>Local storage</td><td>Remembers light or dark theme, which you chose</td><td>Until you clear it</td></tr>
            <tr><td>sidebar_state</td><td>Cookie</td><td>Remembers whether you opened or closed the side menu</td><td>7 days</td></tr>
            <tr><td>voucherflow-storage-notice</td><td>Local storage</td><td>Remembers that you have seen the notice about this page</td><td>Until you clear it</td></tr>
          </tbody>
        </table>
      </section>
      <section>
        <h2>No tracking</h2>
        <p>There are no analytics, advertising or social media cookies, and nothing is loaded from other companies' servers: even the fonts are part of the app. Because everything here is either strictly necessary or remembers a choice you made, we do not ask for consent, as the Privacy and Electronic Communications Regulations allow. You can clear all of it in your browser at any time; you will just need to sign in again.</p>
      </section>
    </Doc>
  );
}
