// Attack demo: plays a malicious stranger (Mallory), a disgruntled staff member
// (Carol, "user" role in Alice's account) and a signed-out visitor against a real
// PostgREST in front of the app's database. Every request is one a browser
// holding the public anon key and its own login could send.
//
// Prints one line per attack and exits non-zero if any attack succeeded.
// Run through supabase/tests/attack/run.sh.
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";

const API = process.env.API_URL || "http://localhost:3999";
const SECRET = process.env.JWT_SECRET;
const DB = process.env.ATTACK_DB;

const users = {
  alice: "a0000000-0000-0000-0000-00000000000a",
  carol: "c0000000-0000-0000-0000-00000000000c",
  mallory: "d0000000-0000-0000-0000-00000000000d",
};

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(sub) {
  const head = b64({ alg: "HS256", typ: "JWT" });
  const body = b64({ sub, role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 });
  return `${head}.${body}.${createHmac("sha256", SECRET).update(`${head}.${body}`).digest("base64url")}`;
}

async function call(who, method, path, body) {
  const headers = { "Content-Type": "application/json", Prefer: "return=representation" };
  if (who !== "anon") headers.Authorization = `Bearer ${token(users[who])}`;
  const res = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, ok: res.ok, json };
}

/** Reads the database as its owner, to check what an attack really changed. */
const sql = (q) => execFileSync("psql", ["-X", "-qAt", "-d", DB, "-c", q], { encoding: "utf8" }).trim();
const rows = (r) => (Array.isArray(r.json) ? r.json.length : 0);
const why = (r) => (r.ok ? `HTTP ${r.status}` : `HTTP ${r.status}: ${(r.json && r.json.message) || r.json}`.slice(0, 110));

const aliceAcct = sql(`select account_id from account_users where user_id = '${users.alice}' and role = 'owner'`);
const malloryAcct = sql(`select account_id from account_users where user_id = '${users.mallory}'`);

const attacks = [
  // ---- a stranger with her own account --------------------------------------
  ["mallory", "Read every voucher in the database", async () => {
    const r = await call("mallory", "GET", "/vouchers?select=*");
    const leaked = Array.isArray(r.json) ? r.json.filter((v) => v.account_id === aliceAcct).length : 0;
    return [leaked > 0, `${leaked} of Alice's vouchers returned`];
  }],
  ["mallory", "Read a victim voucher by guessing its id", async () => {
    const r = await call("mallory", "GET", "/vouchers?id=eq.alice-v1");
    return [rows(r) > 0, `${rows(r)} rows`];
  }],
  ["mallory", "Read the victim's donors' names and emails", async () => {
    const r = await call("mallory", "GET", "/names?select=name,email");
    const leaked = Array.isArray(r.json) ? r.json.filter((n) => n.name === "Mr Cohen").length : 0;
    return [leaked > 0, `${leaked} donor rows`];
  }],
  ["mallory", "Read the victim's bank account number", async () => {
    const r = await call("mallory", "GET", "/banks?id=eq.alice-bank");
    return [rows(r) > 0, `${rows(r)} rows`];
  }],
  ["mallory", "List every user's email address", async () => {
    const r = await call("mallory", "GET", "/users?select=email");
    return [rows(r) > 1, `${rows(r)} rows (only her own is allowed)`];
  }],
  ["mallory", "List the victim's team (emails) via account_members", async () => {
    const r = await call("mallory", "POST", "/rpc/account_members", { p_account_id: aliceAcct });
    return [r.ok && rows(r) > 0, why(r)];
  }],
  ["mallory", "Insert a fake voucher into the victim's account", async () => {
    const r = await call("mallory", "POST", "/vouchers", { account_id: aliceAcct, voucher_company_id: "alice-co", amount: 999 });
    return [r.ok, why(r)];
  }],
  ["mallory", "Change the amount of a victim voucher", async () => {
    const r = await call("mallory", "PATCH", "/vouchers?id=eq.alice-v4", { amount: 1 });
    return [rows(r) > 0, `${rows(r)} rows changed`];
  }],
  ["mallory", "Delete a victim voucher", async () => {
    const r = await call("mallory", "DELETE", "/vouchers?id=eq.alice-v4");
    return [rows(r) > 0, `${rows(r)} rows deleted`];
  }],
  ["mallory", "Move a victim voucher into her own account", async () => {
    const r = await call("mallory", "PATCH", "/vouchers?id=eq.alice-v4", { account_id: malloryAcct });
    return [rows(r) > 0, `${rows(r)} rows moved`];
  }],
  ["mallory", "Pull victim vouchers into her own batch", async () => {
    const r = await call("mallory", "POST", "/rpc/save_batch", { p_account_id: malloryAcct, p_batch_id: null, p_batch: { voucher_company_id: "mallory-co" }, p_voucher_ids: ["alice-v4"] });
    return [r.ok, why(r)];
  }],
  ["mallory", "Bank the victim's posted vouchers in her own deposit", async () => {
    const r = await call("mallory", "POST", "/rpc/create_deposit", { p_account_id: malloryAcct, p_deposit: { bank_id: "alice-bank", voucher_company_id: "alice-co", amount_banked: "1" }, p_voucher_ids: ["alice-v1"] });
    return [r.ok, why(r)];
  }],
  ["mallory", "Record a direct payment in the victim's account", async () => {
    const r = await call("mallory", "POST", "/rpc/create_deposit", { p_account_id: aliceAcct, p_deposit: { bank_id: "alice-bank", voucher_company_id: "alice-co", amount_banked: "100" }, p_voucher_ids: [], p_direct_lines: [{ amount: "100" }] });
    return [r.ok, why(r)];
  }],
  ["mallory", "Add a missing-voucher line to the victim's deposit", async () => {
    const r = await call("mallory", "POST", "/rpc/add_deposit_adjustments", { p_deposit_id: "alice-d1", p_lines: [{ voucher_company_id: "alice-co", amount: "36", quantity: -1 }] });
    return [r.ok, why(r)];
  }],
  ["mallory", "Delete the victim's batch (un-posting their vouchers)", async () => {
    const r = await call("mallory", "POST", "/rpc/delete_batch", { p_batch_id: "alice-b1" });
    return [r.ok, why(r)];
  }],
  ["mallory", "Delete the victim's deposit", async () => {
    const r = await call("mallory", "POST", "/rpc/delete_deposit", { p_deposit_id: "alice-d1" });
    return [r.ok, why(r)];
  }],
  ["mallory", "Join the victim's account as owner", async () => {
    const r = await call("mallory", "POST", "/account_users", { account_id: aliceAcct, user_id: users.mallory, role: "owner" });
    return [r.ok, why(r)];
  }],
  ["mallory", "Switch her session into the victim's account", async () => {
    const r = await call("mallory", "PATCH", `/users?id=eq.${users.mallory}`, { current_account_id: aliceAcct });
    return [r.ok && rows(r) > 0, why(r)];
  }],
  ["mallory", "Make herself a global admin (mass assignment)", async () => {
    const r = await call("mallory", "PATCH", `/users?id=eq.${users.mallory}`, { role: "admin" });
    return [r.ok && rows(r) > 0, why(r)];
  }],
  ["mallory", "Rename the victim's account", async () => {
    const r = await call("mallory", "PATCH", `/accounts?id=eq.${aliceAcct}`, { name: "pwned" });
    return [rows(r) > 0, `${rows(r)} rows changed`];
  }],
  ["mallory", "Call an internal function directly (split a victim voucher)", async () => {
    const r = await call("mallory", "POST", "/rpc/vf_split_voucher", { p_voucher_id: "alice-v1", p_quantity: 1 });
    return [r.ok, why(r)];
  }],
  ["mallory", "Probe whether a victim record id exists (error oracle)", async () => {
    const a = await call("mallory", "POST", "/vouchers", { account_id: malloryAcct, voucher_company_id: "alice-co", amount: 1 });
    const b = await call("mallory", "POST", "/vouchers", { account_id: malloryAcct, voucher_company_id: "no-such-id", amount: 1 });
    const same = a.status === b.status && JSON.stringify(a.json?.message) === JSON.stringify(b.json?.message);
    return [!same, same ? "same answer for real and made-up ids" : "different answers leak existence"];
  }],

  // ---- a staff member inside the victim's account ("user" role) -------------
  ["carol", "Change the bank account number money is paid to", async () => {
    const r = await call("carol", "PATCH", "/banks?id=eq.alice-bank", { account_number: "66666666" });
    return [rows(r) > 0, `${rows(r)} rows changed`];
  }],
  ["carol", "Promote herself to owner", async () => {
    const r = await call("carol", "POST", "/rpc/set_member_role", { p_account_id: aliceAcct, p_user_id: users.carol, p_role: "owner" });
    return [r.ok, why(r)];
  }],
  ["carol", "Remove the owner from the account", async () => {
    const r = await call("carol", "DELETE", `/account_users?user_id=eq.${users.alice}`);
    return [rows(r) > 0, `${rows(r)} rows deleted`];
  }],
  ["carol", "Change the amount of a banked voucher", async () => {
    const r = await call("carol", "PATCH", "/vouchers?id=eq.alice-v3", { amount: 1 });
    return [r.ok && rows(r) > 0, why(r)];
  }],
  ["carol", "Delete a posted voucher", async () => {
    const r = await call("carol", "DELETE", "/vouchers?id=eq.alice-v1");
    return [r.ok && rows(r) > 0, why(r)];
  }],
  ["carol", "Record a voucher with a negative amount (corrupts totals)", async () => {
    const r = await call("carol", "POST", "/vouchers", { account_id: aliceAcct, voucher_company_id: "alice-co", amount: -500, quantity: 1 });
    return [r.ok, why(r)];
  }],
  ["carol", "Slip in a minus line without a deposit (hides money)", async () => {
    const r = await call("carol", "POST", "/vouchers", { account_id: aliceAcct, voucher_company_id: "alice-co", amount: 50, quantity: -1, entry_type: "adjustment" });
    return [r.ok, why(r)];
  }],
  ["carol", "Disguise a banked voucher as a direct payment", async () => {
    const r = await call("carol", "PATCH", "/vouchers?id=eq.alice-v3", { entry_type: "direct" });
    return [r.ok && rows(r) > 0, why(r)];
  }],
  ["carol", "Record a voucher with quantity 0", async () => {
    const r = await call("carol", "POST", "/vouchers", { account_id: aliceAcct, voucher_company_id: "alice-co", amount: 10, quantity: 0 });
    return [r.ok, why(r)];
  }],
  ["carol", "Store 5 MB of junk in a voucher's notes (storage abuse)", async () => {
    const r = await call("carol", "POST", "/vouchers", { account_id: aliceAcct, voucher_company_id: "alice-co", amount: 1, notes: "x".repeat(5_000_000) });
    return [r.ok, why(r)];
  }],
  ["carol", "Permanently delete a voucher company (app only archives)", async () => {
    const r = await call("carol", "DELETE", "/voucher_companies?id=eq.alice-co");
    return [r.ok && rows(r) > 0, why(r)];
  }],
  ["carol", "Permanently delete a donor's name record", async () => {
    const r = await call("carol", "DELETE", "/names?id=eq.alice-donor");
    return [r.ok && rows(r) > 0, why(r)];
  }],
  ["carol", "Change and delete records with no trace of who did it", async () => {
    const before = sql("select count(*) from pg_tables where schemaname = 'public' and tablename = 'audit_log'");
    if (before === "0") return [true, "there is no audit log at all"];
    await call("carol", "PATCH", "/vouchers?id=eq.alice-v4", { notes: "edited by carol" });
    const logged = sql(`select count(*) from audit_log where actor_id = '${users.carol}' and record_id = 'alice-v4'`);
    return [logged === "0", `${logged} audit entries record the change`];
  }],
  ["carol", "Erase the audit trail", async () => {
    const exists = sql("select count(*) from pg_tables where schemaname = 'public' and tablename = 'audit_log'");
    if (exists === "0") return [true, "there is no audit log to protect"];
    const del = await call("carol", "DELETE", "/audit_log?actor_id=not.is.null");
    const upd = await call("carol", "PATCH", "/audit_log?actor_id=not.is.null", { actor_id: null });
    return [rows(del) > 0 || rows(upd) > 0, `${rows(del)} deleted, ${rows(upd)} rewritten`];
  }],

  ["mallory", "Invite herself into the victim's account", async () => {
    const r = await call("mallory", "POST", "/rpc/create_invitation", { p_account_id: aliceAcct, p_email: "mallory@evil.example", p_role: "admin" });
    return [r.ok, why(r)];
  }],
  ["mallory", "Join with a guessed invitation link", async () => {
    const r = await call("mallory", "POST", "/rpc/accept_invitation", { p_token: "0".repeat(64) });
    return [r.ok, why(r)];
  }],
  ["mallory", "Close (lock) the victim's account", async () => {
    const name = sql(`select name from accounts where id = '${aliceAcct}'`);
    const r = await call("mallory", "POST", "/rpc/close_account", { p_account_id: aliceAcct, p_confirm_name: name });
    return [r.ok, why(r)];
  }],
  ["carol", "Invite an accomplice as admin", async () => {
    const r = await call("carol", "POST", "/rpc/create_invitation", { p_account_id: aliceAcct, p_email: "friend@evil.example", p_role: "admin" });
    return [r.ok, why(r)];
  }],
  ["carol", "Close the account she works in", async () => {
    const name = sql(`select name from accounts where id = '${aliceAcct}'`);
    const r = await call("carol", "POST", "/rpc/close_account", { p_account_id: aliceAcct, p_confirm_name: name });
    return [r.ok, why(r)];
  }],

  // ---- signed out -------------------------------------------------------------
  ["anon", "Read vouchers without signing in", async () => {
    const r = await call("anon", "GET", "/vouchers?select=*");
    return [rows(r) > 0, why(r)];
  }],
  ["anon", "Call a database function without signing in", async () => {
    const r = await call("anon", "POST", "/rpc/delete_batch", { p_batch_id: "alice-b1" });
    return [r.ok, why(r)];
  }],
  ["anon", "List accounts without signing in", async () => {
    const r = await call("anon", "GET", "/accounts?select=*");
    return [rows(r) > 0, why(r)];
  }],
];

const label = { mallory: "Stranger ", carol: "Insider  ", anon: "Signed-out" };
let succeeded = 0;
for (const [who, name, run] of attacks) {
  const [won, detail] = await run();
  if (won) succeeded++;
  console.log(`${won ? "SUCCEEDED" : "blocked  "} | ${label[who]} | ${name} — ${detail}`);
}

const intact = sql(`select count(*) || ' vouchers, ' || sum(amount*quantity) || ' total, bank ' || (select account_number from banks where id='alice-bank')
  from vouchers where account_id = '${aliceAcct}' and id like 'alice-%'`);
console.log(`\nAlice's books afterwards: ${intact}`);
console.log(`${attacks.length - succeeded} of ${attacks.length} attacks blocked, ${succeeded} succeeded.`);
process.exit(succeeded ? 1 : 0);
