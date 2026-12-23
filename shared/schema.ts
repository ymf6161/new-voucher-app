export type User = {
  id: string;
  email: string | null;
  firstName?: string | null;
  lastName?: string | null;
  profileImageUrl?: string | null;
  role: string;
  created_at?: string;
};

export type VoucherCompany = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  postcode: string | null;
  phone: string | null;
  email: string | null;
  /** An "agent" is shown as a voucher processor: it takes vouchers off you, pays out (usually less a fee) and claims from the voucher companies itself. */
  kind?: "voucher_company" | "agent";
  /** The fee a voucher processor usually takes, as a percentage. */
  feePercent?: number | string | null;
};

export type Name = {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
};

export type Reference = {
  id: string;
  reference: string;
  notes: string | null;
  contact: string | null;
};

export type Bank = {
  id: string;
  name: string;
  accountNumber: string | null;
  sortCode: string | null;
  isArchived: boolean;
  archivedAt: Date | null;
};

export type VoucherStatus = "unposted" | "posted" | "deposited" | "cancelled" | "completed";

/**
 * How a voucher line came about: received and posted as usual, added or
 * deducted while banking (a minus quantity means missing), or paid straight
 * into the bank by the voucher company.
 */
export type VoucherEntryType = "received" | "adjustment" | "direct";

export type Voucher = {
  id: string;
  dateReceived: Date;
  receivedFromId: string | null;
  referenceId: string | null;
  voucherCompanyId: string;
  type: string;
  accountNumber: string | null;
  voucherNumber: string | null;
  amount: string;
  quantity: number;
  notes: string | null;
  status: string;
  batchId: string | null;
  depositId: string | null;
  entryType?: VoucherEntryType;
};

export type VoucherWithRelations = Voucher & {
  receivedFrom?: Name;
  reference?: Reference;
  voucherCompany: VoucherCompany;
};

export type BatchStatus = "pending" | "sent" | "cancelled";

export type Batch = {
  id: string;
  dateSent: Date;
  batchDate: Date;
  reference: string;
  /** Null when the batch goes to an agent and spans several companies. */
  voucherCompanyId: string | null;
  agentId?: string | null;
  amountSent: string;
  status: string;
  notes: string | null;
  bankId: string | null;
};

export type BatchWithRelations = Batch & {
  voucherCompany: VoucherCompany | null;
  /** The voucher processor it went to, if not straight to a voucher company. */
  recipient?: VoucherCompany | null;
  companyNames?: string[];
  bank?: Bank | null;
  vouchers: Voucher[];
};

export type Deposit = {
  id: string;
  dateDeposited: Date;
  bankId: string;
  voucherCompanyId: string | null;
  agentId?: string | null;
  amountBanked: string;
  /** What the agent or company kept as its fee. */
  feeAmount?: string | null;
  /** Optional: whose balance the fee counts against. Left empty it is a separate cost. */
  feeReceivedFromId?: string | null;
  feeReferenceId?: string | null;
  /** Any difference left after the vouchers and the fee (worked out by the database), with its reason. */
  adjustmentAmount?: string | null;
  adjustmentReason?: string | null;
  reference: string | null;
  notes: string | null;
};

export type DepositWithRelations = Deposit & {
  bank: Bank;
  feeReceivedFrom?: Name | null;
  feeReference?: Reference | null;
  voucherCompany: VoucherCompany | null;
  /** The voucher processor it went to, if not straight to a voucher company. */
  recipient?: VoucherCompany | null;
  vouchers: Voucher[];
};

export type CompanySettings = {
  id: string;
  businessName: string;
  address: string | null;
  city: string | null;
  postcode: string | null;
  phone: string | null;
  email: string | null;
  logoUrl: string | null;
  charityNumber: string | null;
};

export type DashboardStats = {
  totalUnposted: number;
  totalUnpostedAmount: string;
  totalPosted: number;
  totalPostedAmount: string;
  totalDeposited: number;
  totalDepositedAmount: string;
  byStatus: Record<"unposted" | "posted" | "deposited", StatsBucket>;
  thisMonth: StatsBucket;
  /** Last six months of vouchers received (excluding cancelled), oldest first; month = "YYYY-MM". */
  monthly: (StatsBucket & { month: string })[];
  recentVouchers: VoucherWithRelations[];
  pendingBatches: BatchWithRelations[];
};

export type StatsBucket = { count: number; quantity: number; value: number };
