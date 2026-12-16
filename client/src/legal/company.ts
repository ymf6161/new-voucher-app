/**
 * Everything the legal pages say about the business running VoucherFlow.
 * Fill in every [bracketed] value before launch: while any are left, the
 * legal pages show a "draft" warning to every visitor.
 *
 * These pages are a careful starting point written for a UK business, not
 * legal advice. Have them reviewed by a solicitor before you rely on them.
 */
export const LEGAL = {
  product: "VoucherFlow",
  /** The legal entity that runs the service, e.g. "Example Software Ltd". */
  companyName: "[Company name] Ltd",
  companyNumber: "[Company number]",
  registeredAddress: "[Registered office address]",
  /** Where people send privacy requests (access, erasure, ...). */
  privacyEmail: "[privacy@your-domain]",
  supportEmail: "[support@your-domain]",
  /** UK businesses that process personal data must pay the ICO data protection fee. */
  icoRegistration: "[ICO registration number]",
  /** Date these versions take effect; change it with TERMS_VERSION. */
  effectiveDate: "[1 January 2027]",
  /** Where the database is hosted (Supabase project region). */
  dataLocation: "the European Economic Area (Ireland)",
  /** Price shown on the landing page and in the terms. */
  pricing: "free during early access",
  /** Companies that process data for us (UK GDPR Article 28). */
  subProcessors: [
    { name: "Supabase Inc.", purpose: "Database, sign-in and backups", location: "EEA (Ireland); company in the USA (EU-US Data Privacy Framework and UK extension)" },
    { name: "Netlify Inc.", purpose: "Hosting the web app", location: "Global edge network; company in the USA (EU-US Data Privacy Framework and UK extension)" },
  ],
};

/**
 * Bump when the terms or privacy notice change materially: everyone is
 * asked to accept the new version the next time they sign in.
 */
export const TERMS_VERSION = "2026-12";

/** True while any [bracketed] placeholder is still in LEGAL. */
export const LEGAL_IS_DRAFT = JSON.stringify(LEGAL).includes("[");
