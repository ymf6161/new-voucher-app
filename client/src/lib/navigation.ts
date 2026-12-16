import {
  Activity,
  Building2,
  CreditCard,
  Database,
  FileBarChart2,
  Inbox,
  Landmark,
  Send,
  Settings,
  Sun,
  Tag,
  Upload,
  Users,
  UserRound,
  Rows3,
  Plus,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  title: string;
  url: string;
  icon: LucideIcon;
  /** Two-key shortcut, e.g. "g r" (press g, then r). */
  keys?: string;
  /** Shown to owners and admins only. */
  adminOnly?: boolean;
  description?: string;
}

/** The voucher journey, in order. */
export const WORKFLOW: NavItem[] = [
  { title: "Today", url: "/dashboard", icon: Sun, keys: "g t", description: "What needs doing and where the money is" },
  { title: "Receive", url: "/vouchers", icon: Inbox, keys: "g r", description: "Record vouchers as they come in" },
  { title: "Post", url: "/batches", icon: Send, keys: "g p", description: "Send vouchers in batches, with remittances" },
  { title: "Bank", url: "/deposits", icon: Landmark, keys: "g b", description: "Record money paid into the bank" },
  { title: "Reports", url: "/reports", icon: FileBarChart2, keys: "g o", description: "Every voucher, from any angle" },
];

export const LISTS: NavItem[] = [
  { title: "Voucher companies", url: "/settings/companies", icon: Building2, keys: "g c" },
  { title: "Names", url: "/settings/names", icon: UserRound, keys: "g n" },
  { title: "References", url: "/settings/references", icon: Tag },
  { title: "Banks", url: "/settings/banks", icon: CreditCard },
];

export const ORGANISATION: NavItem[] = [
  { title: "Business details", url: "/settings/business", icon: Settings },
  { title: "Team", url: "/settings/users", icon: Users, keys: "g u" },
  { title: "Activity", url: "/settings/activity", icon: Activity, adminOnly: true },
  { title: "Your data", url: "/settings/data", icon: Database, adminOnly: true },
];

export interface QuickAction {
  title: string;
  /** Where the action happens; pages read `?do=` (see app-actions.ts). */
  url: string;
  icon: LucideIcon;
  keys?: string;
}

export const QUICK_ACTIONS: QuickAction[] = [
  { title: "New voucher", url: "/vouchers?do=new", icon: Plus, keys: "n" },
  { title: "Batch entry (many vouchers)", url: "/vouchers?do=batch", icon: Rows3, keys: "e" },
  { title: "Import vouchers from a spreadsheet", url: "/vouchers?do=import", icon: Upload },
  { title: "Post vouchers", url: "/batches?do=new", icon: Send, keys: "p" },
  { title: "Record a deposit", url: "/deposits?do=new", icon: Landmark, keys: "d" },
];

export const OTHER_SHORTCUTS: { keys: string; title: string }[] = [
  { keys: "mod+k", title: "Search and commands" },
  { keys: "/", title: "Search and commands" },
  { keys: "?", title: "Show keyboard shortcuts" },
  { keys: "Enter / Tab", title: "Next field when entering vouchers" },
  { keys: "Esc", title: "Close a dialog" },
];
