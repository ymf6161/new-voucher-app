-- Victims and attackers for the attack demo. Run as the database owner.
INSERT INTO auth.users (id, email) VALUES
  ('a0000000-0000-0000-0000-00000000000a', 'alice@charity.example'),   -- victim account owner
  ('c0000000-0000-0000-0000-00000000000c', 'carol@charity.example'),   -- staff member in Alice's account ("user" role)
  ('d0000000-0000-0000-0000-00000000000d', 'mallory@evil.example');     -- stranger with her own account

INSERT INTO account_users (account_id, user_id, role)
SELECT account_id, 'c0000000-0000-0000-0000-00000000000c', 'user'
FROM account_users WHERE user_id = 'a0000000-0000-0000-0000-00000000000a';

-- Alice's books: a company, a donor, a bank, vouchers, one posted batch and one deposit.
DO $$
DECLARE acct uuid := (SELECT account_id FROM account_users WHERE user_id = 'a0000000-0000-0000-0000-00000000000a' AND role = 'owner');
BEGIN
  INSERT INTO voucher_companies (id, account_id, name) VALUES ('alice-co', acct, 'Achisomoch');
  INSERT INTO names (id, account_id, name, email) VALUES ('alice-donor', acct, 'Mr Cohen', 'cohen@donor.example');
  INSERT INTO banks (id, account_id, name, account_number, sort_code) VALUES ('alice-bank', acct, 'Barclays', '12345678', '20-00-00');
  INSERT INTO vouchers (id, account_id, voucher_company_id, received_from_id, amount, quantity, voucher_number) VALUES
    ('alice-v1', acct, 'alice-co', 'alice-donor', 50, 2, '1001'),
    ('alice-v2', acct, 'alice-co', 'alice-donor', 18, 1, '1002'),
    ('alice-v3', acct, 'alice-co', 'alice-donor', 36, 1, '1003'),
    ('alice-v4', acct, 'alice-co', NULL, 10, 1, '1004');
  INSERT INTO batches (id, account_id, reference, voucher_company_id, amount_sent, status) VALUES ('alice-b1', acct, 'B-101', 'alice-co', 136, 'sent');
  INSERT INTO deposits (id, account_id, bank_id, voucher_company_id, amount_banked) VALUES ('alice-d1', acct, 'alice-bank', 'alice-co', 36);
  UPDATE vouchers SET batch_id = 'alice-b1', status = 'posted' WHERE id IN ('alice-v1', 'alice-v2', 'alice-v3');
  UPDATE vouchers SET deposit_id = 'alice-d1', status = 'deposited' WHERE id = 'alice-v3';
END $$;

-- Mallory's own (empty) company so her requests look legitimate.
INSERT INTO voucher_companies (id, account_id, name)
SELECT 'mallory-co', account_id, 'Mallory Co' FROM account_users WHERE user_id = 'd0000000-0000-0000-0000-00000000000d';
