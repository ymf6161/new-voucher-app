-- Security tests: tenant isolation, voucher status rules, roles.
-- Run with supabase/tests/run.sh against a throwaway database. Every check
-- acts through the "authenticated" role with a user id in the JWT claims,
-- exactly like a browser holding the anon key and a user's token.
\set ON_ERROR_STOP 1
\set QUIET 1

-- Helpers -------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS tests;
GRANT USAGE ON SCHEMA tests TO authenticated, anon;

CREATE OR REPLACE FUNCTION tests.ok(cond boolean, what text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF;
  RAISE NOTICE 'ok: %', what;
END $$;

-- Runs sql and passes only if it raises an error matching pattern.
CREATE OR REPLACE FUNCTION tests.fails(sql text, pattern text, what text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM !~* pattern THEN
      RAISE EXCEPTION 'FAILED: % (wrong error: %)', what, SQLERRM;
    END IF;
    RAISE NOTICE 'ok: % (blocked: %)', what, SQLERRM;
    RETURN;
  END;
  RAISE EXCEPTION 'FAILED: % (was allowed)', what;
END $$;

-- Runs sql and returns how many rows it changed.
CREATE OR REPLACE FUNCTION tests.rows(sql text) RETURNS int
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  EXECUTE sql;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA tests TO authenticated, anon;

-- Fixtures (as the database owner) -----------------------------------------
INSERT INTO auth.users (id, email) VALUES
  ('a0000000-0000-0000-0000-00000000000a', 'alice@example.com'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@example.com'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@example.com');

SELECT account_id AS alice_acct FROM account_users WHERE user_id = 'a0000000-0000-0000-0000-00000000000a' \gset
SELECT account_id AS bob_acct FROM account_users WHERE user_id = 'b0000000-0000-0000-0000-00000000000b' \gset
SELECT account_id AS carol_acct FROM account_users WHERE user_id = 'c0000000-0000-0000-0000-00000000000c' \gset

-- Carol also joins Alice's account with the plain "user" role.
INSERT INTO account_users (account_id, user_id, role)
VALUES (:'alice_acct', 'c0000000-0000-0000-0000-00000000000c', 'user');

SELECT tests.ok((SELECT count(*) FROM company_settings WHERE account_id IN (:'alice_acct', :'bob_acct')) = 2,
                'sign-up creates an account with settings for each user');

-- Alice's data --------------------------------------------------------------
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-00000000000a', false);

INSERT INTO voucher_companies (id, account_id, name) VALUES ('a-co1', :'alice_acct', 'Alice Co 1'), ('a-co2', :'alice_acct', 'Alice Co 2');
INSERT INTO names (id, account_id, name) VALUES ('a-name', :'alice_acct', 'Alice Person');
INSERT INTO banks (id, account_id, name) VALUES ('a-bank', :'alice_acct', 'Alice Bank');
INSERT INTO vouchers (id, account_id, voucher_company_id, amount, quantity, received_from_id) VALUES
  ('a-v1', :'alice_acct', 'a-co1', 10, 2, 'a-name'),
  ('a-v2', :'alice_acct', 'a-co1', 5, 1, NULL),
  ('a-v3', :'alice_acct', 'a-co2', 7, 1, NULL),
  ('a-v4', :'alice_acct', 'a-co1', 1, 1, NULL);

SELECT tests.fails($$INSERT INTO vouchers (account_id, voucher_company_id, amount, status) VALUES ('$$ || :'alice_acct' || $$', 'a-co1', 1, 'posted')$$,
  'posted and banked through', 'a voucher cannot be created already posted');
SELECT tests.fails($$INSERT INTO batches (account_id, reference, voucher_company_id, amount_sent) VALUES ('$$ || :'alice_acct' || $$', 'X', 'a-co1', 0)$$,
  'permission denied', 'batches cannot be inserted directly');

-- Bob cannot see or touch Alice's account ------------------------------------
SELECT set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-00000000000b', false);

INSERT INTO voucher_companies (id, account_id, name) VALUES ('b-co', :'bob_acct', 'Bob Co');
INSERT INTO banks (id, account_id, name) VALUES ('b-bank', :'bob_acct', 'Bob Bank');
INSERT INTO vouchers (id, account_id, voucher_company_id, amount) VALUES ('b-v1', :'bob_acct', 'b-co', 3);

SELECT tests.ok((SELECT count(*) FROM vouchers WHERE account_id = :'alice_acct') = 0, 'Bob sees none of Alice''s vouchers');
SELECT tests.ok((SELECT count(*) FROM voucher_companies WHERE account_id = :'alice_acct') = 0, 'Bob sees none of Alice''s companies');
SELECT tests.ok((SELECT count(*) FROM company_settings WHERE account_id = :'alice_acct') = 0, 'Bob cannot read Alice''s settings');
SELECT tests.ok((SELECT count(*) FROM accounts WHERE id = :'alice_acct') = 0, 'Bob cannot read Alice''s account');
SELECT tests.ok((SELECT count(*) FROM account_users WHERE account_id = :'alice_acct') = 0, 'Bob cannot list Alice''s members');
SELECT tests.ok(tests.rows($$UPDATE vouchers SET notes = 'hacked' WHERE id = 'a-v1'$$) = 0, 'Bob cannot update Alice''s voucher');
SELECT tests.ok(tests.rows($$DELETE FROM vouchers WHERE id = 'a-v2'$$) = 0, 'Bob cannot delete Alice''s voucher');
SELECT tests.fails($$INSERT INTO vouchers (account_id, voucher_company_id, amount) VALUES ('$$ || :'alice_acct' || $$', 'a-co1', 1)$$,
  'row-level security|does not belong', 'Bob cannot insert into Alice''s account');
SELECT tests.fails($$INSERT INTO vouchers (account_id, voucher_company_id, amount) VALUES ('$$ || :'bob_acct' || $$', 'a-co1', 1)$$,
  'does not belong', 'Bob cannot link his voucher to Alice''s company');
SELECT tests.fails($$UPDATE vouchers SET received_from_id = 'a-name' WHERE id = 'b-v1'$$,
  'does not belong', 'Bob cannot link his voucher to Alice''s name');
SELECT tests.fails($$SELECT save_batch('$$ || :'alice_acct' || $$', NULL, '{"voucher_company_id":"a-co1"}', ARRAY['a-v1'])$$,
  'not allowed', 'Bob cannot create a batch in Alice''s account');
SELECT tests.fails($$SELECT save_batch('$$ || :'bob_acct' || $$', NULL, '{"voucher_company_id":"b-co"}', ARRAY['b-v1','a-v1'])$$,
  'no longer available', 'Bob cannot pull Alice''s voucher into his batch');
SELECT tests.fails($$SELECT * FROM account_members('$$ || :'alice_acct' || $$')$$,
  'not allowed', 'Bob cannot list Alice''s members via function');
SELECT tests.fails($$SELECT bulk_update_vouchers('$$ || :'alice_acct' || $$', ARRAY['a-v1'], '{"notes":"x"}')$$,
  'not allowed', 'Bob cannot bulk edit Alice''s vouchers');
SELECT tests.fails($$UPDATE users SET current_account_id = '$$ || :'alice_acct' || $$' WHERE id = 'b0000000-0000-0000-0000-00000000000b'$$,
  'row-level security', 'Bob cannot switch into Alice''s account');
SELECT tests.fails($$INSERT INTO account_users (account_id, user_id, role) VALUES ('$$ || :'alice_acct' || $$', 'b0000000-0000-0000-0000-00000000000b', 'owner')$$,
  'permission denied', 'Bob cannot add himself to Alice''s account');

-- Alice: batches -----------------------------------------------------------
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-00000000000a', false);

SELECT tests.fails($$SELECT save_batch('$$ || :'alice_acct' || $$', NULL, '{"voucher_company_id":"a-co1"}', ARRAY['a-v1','a-v3'])$$,
  'no longer available', 'a company batch only takes that company''s vouchers');

SELECT save_batch(:'alice_acct', NULL, '{"voucher_company_id":"a-co1","reference":"B-500","bank_id":"a-bank"}', ARRAY['a-v1','a-v2']) AS batch1 \gset
SELECT tests.ok((SELECT amount_sent FROM batches WHERE id = :'batch1') = 25, 'batch total is worked out in the database (10x2 + 5)');
SELECT tests.ok((SELECT count(*) FROM vouchers WHERE batch_id = :'batch1' AND status = 'posted') = 2, 'batch vouchers are posted');
SELECT tests.fails($$SELECT save_batch('$$ || :'alice_acct' || $$', NULL, '{"voucher_company_id":"a-co1"}', ARRAY['a-v1'])$$,
  'no longer available', 'a posted voucher cannot go into a second batch');

SELECT tests.fails($$UPDATE vouchers SET amount = 999 WHERE id = 'a-v1'$$, 'posted or banked', 'a posted voucher''s amount cannot be edited');
SELECT tests.fails($$UPDATE vouchers SET voucher_company_id = 'a-co2' WHERE id = 'a-v1'$$, 'posted or banked', 'a posted voucher''s company cannot be edited');
SELECT tests.fails($$UPDATE vouchers SET status = 'unposted', batch_id = NULL WHERE id = 'a-v1'$$, 'posted or banked', 'a posted voucher cannot be unposted directly');
SELECT tests.fails($$DELETE FROM vouchers WHERE id = 'a-v1'$$, 'posted or banked', 'a posted voucher cannot be deleted');
SELECT tests.fails($$UPDATE vouchers SET batch_id = '$$ || :'batch1' || $$', status = 'posted' WHERE id = 'a-v4'$$,
  'posted and banked', 'a voucher cannot be posted by a direct update');

-- Posted vouchers: received from, reference and notes stay editable.
INSERT INTO "references" (id, account_id, reference) VALUES ('a-ref', :'alice_acct', 'Appeal');
INSERT INTO names (id, account_id, name) VALUES ('a-name2', :'alice_acct', 'Second Person');
SELECT tests.ok(tests.rows($$UPDATE vouchers SET received_from_id = 'a-name2', reference_id = 'a-ref', notes = 'fixed' WHERE id = 'a-v1'$$) = 1,
  'a posted voucher''s received from, reference and notes can be changed');
SELECT tests.ok((SELECT received_from_id = 'a-name2' AND reference_id = 'a-ref' AND notes = 'fixed' AND status = 'posted' FROM vouchers WHERE id = 'a-v1'),
  'the change is saved and the voucher stays posted');
SELECT tests.fails($$UPDATE vouchers SET notes = 'x', amount = 1 WHERE id = 'a-v1'$$, 'posted or banked', 'notes plus a locked field is refused as a whole');
UPDATE vouchers SET received_from_id = 'a-name', reference_id = NULL, notes = NULL WHERE id = 'a-v1';
SELECT tests.fails($$UPDATE batches SET amount_sent = 0 WHERE id = '$$ || :'batch1' || $$'$$, 'permission denied', 'batches cannot be updated directly');

-- Edit the batch: swap a-v2 for a-v4.
SELECT save_batch(:'alice_acct', :'batch1', '{"notes":"edited"}', ARRAY['a-v1','a-v4']);
SELECT tests.ok((SELECT status FROM vouchers WHERE id = 'a-v2') = 'unposted' AND (SELECT batch_id FROM vouchers WHERE id = 'a-v2') IS NULL,
  'a voucher removed from a batch is unposted again');
SELECT tests.ok((SELECT amount_sent FROM batches WHERE id = :'batch1') = 21, 'batch total follows the edit');

-- Person batch across companies.
SELECT save_batch(:'alice_acct', NULL, '{"recipient_name_id":"a-name"}', ARRAY['a-v2','a-v3']) AS batch2 \gset
SELECT tests.ok((SELECT count(*) FROM vouchers WHERE batch_id = :'batch2') = 2, 'a person batch can hold several companies');
SELECT set_batch_status(:'batch2', 'sent');
SELECT tests.ok((SELECT status FROM batches WHERE id = :'batch2') = 'sent', 'batch can be marked sent');

-- Bulk edit ---------------------------------------------------------------
INSERT INTO vouchers (id, account_id, voucher_company_id, amount) VALUES ('a-v5', :'alice_acct', 'a-co1', 2);
SELECT bulk_update_vouchers(:'alice_acct', ARRAY['a-v1','a-v5'], '{"notes":"bulk","reference_id":"a-ref"}') AS bulk \gset
SELECT tests.ok((:'bulk'::jsonb)->>'updated' = '2' AND (:'bulk'::jsonb)->'skipped' = '[]', 'bulk edit of notes/reference includes posted vouchers');
SELECT tests.ok((SELECT notes = 'bulk' AND reference_id = 'a-ref' AND status = 'posted' FROM vouchers WHERE id = 'a-v1'), 'posted voucher took the bulk notes and reference');
SELECT bulk_update_vouchers(:'alice_acct', ARRAY['a-v1','a-v5'], '{"type":"ACC","notes":"again"}') AS bulk \gset
SELECT tests.ok((:'bulk'::jsonb)->>'updated' = '1' AND (:'bulk'::jsonb)->'skipped' = '["a-v1"]', 'bulk edit with a locked field reports real count and skips posted vouchers');
SELECT tests.ok((SELECT type = 'PPV' AND notes = 'bulk' FROM vouchers WHERE id = 'a-v1'), 'bulk edit left the posted voucher alone');
SELECT tests.fails($$SELECT bulk_update_vouchers('$$ || :'alice_acct' || $$', ARRAY['a-v5'], '{"status":"posted"}')$$,
  'unposted, cancelled or completed', 'bulk edit cannot set posted');
SELECT tests.fails($$SELECT bulk_update_vouchers('$$ || :'alice_acct' || $$', ARRAY['a-v5'], '{"batch_id":"x"}')$$,
  'cannot be bulk edited', 'bulk edit cannot touch batch_id');

-- Deposits -----------------------------------------------------------------
SELECT tests.fails($$SELECT create_deposit('$$ || :'alice_acct' || $$', '{"bank_id":"a-bank","voucher_company_id":"a-co1","amount_banked":"1"}', ARRAY['a-v5'])$$,
  'no longer available', 'an unposted voucher cannot be banked');
SELECT tests.fails($$SELECT create_deposit('$$ || :'alice_acct' || $$', '{"bank_id":"b-bank","voucher_company_id":"a-co1","amount_banked":"1"}', ARRAY['a-v1'])$$,
  'does not belong', 'a deposit cannot use another account''s bank');

SELECT create_deposit(:'alice_acct', '{"bank_id":"a-bank","voucher_company_id":"a-co1","amount_banked":"21"}', ARRAY['a-v1','a-v4']) AS dep1 \gset
SELECT tests.ok((SELECT count(*) FROM vouchers WHERE deposit_id = :'dep1' AND status = 'deposited') = 2, 'deposit banks its vouchers');
SELECT tests.ok(tests.rows($$UPDATE vouchers SET notes = 'banked note', reference_id = 'a-ref' WHERE id = 'a-v4'$$) = 1, 'a banked voucher''s notes and reference can be changed');
SELECT tests.fails($$UPDATE vouchers SET quantity = 9 WHERE id = 'a-v4'$$, 'posted or banked', 'a banked voucher''s quantity cannot be changed');
SELECT tests.fails($$UPDATE vouchers SET deposit_id = NULL, status = 'posted' WHERE id = 'a-v4'$$, 'posted or banked', 'a banked voucher cannot be un-banked directly');
SELECT tests.fails($$SELECT save_batch('$$ || :'alice_acct' || $$', '$$ || :'batch1' || $$', '{}', ARRAY['a-v1'])$$,
  'banked vouchers', 'a batch with banked vouchers cannot be edited');
SELECT tests.fails($$SELECT delete_batch('$$ || :'batch1' || $$')$$, 'banked vouchers', 'a batch with banked vouchers cannot be deleted');

SELECT create_deposit(:'alice_acct', '{"bank_id":"a-bank","recipient_name_id":"a-name","amount_banked":"12"}', ARRAY['a-v2','a-v3']) AS dep2 \gset
SELECT tests.ok((SELECT count(*) FROM vouchers WHERE deposit_id = :'dep2') = 2, 'a person deposit banks that person''s vouchers');

SELECT update_deposit(:'dep1', '{"amount_banked":"20","adjustment_amount":"-1","adjustment_reason":"Bank fee","notes":"n"}');
SELECT tests.ok((SELECT amount_banked = 20 AND adjustment_amount = -1 AND adjustment_reason = 'Bank fee' FROM deposits WHERE id = :'dep1'),
  'deposit edit stores the adjustment');

SELECT remove_deposit_voucher(:'dep1', 'a-v4');
SELECT tests.ok((SELECT status FROM vouchers WHERE id = 'a-v4') = 'posted', 'a voucher removed from a deposit is posted again');
SELECT add_deposit_vouchers(:'dep1', ARRAY['a-v4']);
SELECT tests.ok((SELECT deposit_id FROM vouchers WHERE id = 'a-v4') = :'dep1', 'vouchers can be added to a deposit');

SELECT set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-00000000000b', false);
SELECT tests.fails($$SELECT delete_deposit('$$ || :'dep1' || $$')$$, 'not allowed', 'Bob cannot delete Alice''s deposit');
SELECT tests.ok(tests.rows($$UPDATE vouchers SET notes = 'hacked' WHERE id = 'a-v4'$$) = 0, 'Bob cannot change notes on Alice''s banked voucher');
SELECT bulk_update_vouchers(:'bob_acct', ARRAY['a-v4'], '{"notes":"hacked"}') AS bobbulk \gset
SELECT tests.ok((:'bobbulk'::jsonb)->>'updated' = '0', 'Bob cannot bulk edit notes on Alice''s voucher from his own account');
SELECT tests.fails($$SELECT update_deposit('$$ || :'dep1' || $$', '{"amount_banked":"0"}')$$, 'not allowed', 'Bob cannot edit Alice''s deposit');
SELECT tests.fails($$SELECT set_batch_status('$$ || :'batch1' || $$', 'sent')$$, 'not allowed', 'Bob cannot change Alice''s batch');
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-00000000000a', false);

SELECT delete_deposit(:'dep1');
SELECT tests.ok((SELECT count(*) FROM vouchers WHERE id IN ('a-v1','a-v4') AND status = 'posted' AND deposit_id IS NULL) = 2,
  'deleting a deposit returns its vouchers to posted');
SELECT delete_batch(:'batch1');
SELECT tests.ok((SELECT count(*) FROM vouchers WHERE id IN ('a-v1','a-v4') AND status = 'unposted' AND batch_id IS NULL) = 2,
  'deleting a batch returns its vouchers to unposted');

-- Banking part of a line ----------------------------------------------------
-- a-v1 is 2 x £10 and a-v4 is 1 x £1, both unposted again at this point.
SELECT save_batch(:'alice_acct', NULL, '{"voucher_company_id":"a-co1"}', ARRAY['a-v1','a-v4']) AS batch3 \gset
SELECT count(*) AS rows_before FROM vouchers WHERE account_id = :'alice_acct' \gset
SELECT tests.fails($$SELECT create_deposit('$$ || :'alice_acct' || $$', '{"bank_id":"a-bank","voucher_company_id":"a-co1","amount_banked":"1"}', ARRAY['a-v1','a-v5'], '{"a-v1":1}')$$,
  'no longer available', 'a deposit with an unpostable voucher is refused');
SELECT tests.ok((SELECT count(*) FROM vouchers WHERE account_id = :'alice_acct') = :rows_before AND (SELECT quantity FROM vouchers WHERE id = 'a-v1') = 2,
  'a refused deposit leaves no split behind');
SELECT tests.fails($$SELECT create_deposit('$$ || :'alice_acct' || $$', '{"bank_id":"a-bank","voucher_company_id":"a-co1","amount_banked":"1"}', ARRAY['a-v1'], '{"a-v1":3}')$$,
  'between 1 and 2', 'cannot bank more vouchers than the line holds');
SELECT tests.fails($$SELECT create_deposit('$$ || :'alice_acct' || $$', '{"bank_id":"a-bank","voucher_company_id":"a-co1","amount_banked":"1"}', ARRAY['a-v1'], '{"a-v1":0}')$$,
  'between 1 and 2', 'cannot bank zero vouchers from a line');

SELECT create_deposit(:'alice_acct',
  '{"bank_id":"a-bank","voucher_company_id":"a-co1","amount_banked":"10.50","date_deposited":"2026-10-30","adjustment_amount":"-0.50","adjustment_reason":"Bank fee"}',
  ARRAY['a-v1','a-v4'], '{"a-v1":1}') AS dep3 \gset
SELECT tests.ok((SELECT quantity = 1 AND status = 'posted' AND deposit_id IS NULL AND batch_id = :'batch3' FROM vouchers WHERE id = 'a-v1'),
  'the rest of a split line stays posted in its batch');
SELECT tests.ok((SELECT count(*) = 2 AND sum(quantity) = 2 AND sum(amount * quantity) = 11 FROM vouchers WHERE deposit_id = :'dep3'),
  'the deposit holds 1 of the 2-voucher line plus the single voucher');
SELECT tests.ok((SELECT count(*) FROM vouchers v JOIN vouchers o ON o.id = 'a-v1'
                 WHERE v.deposit_id = :'dep3' AND v.id <> 'a-v4'
                   AND v.voucher_company_id = o.voucher_company_id AND v.amount = o.amount AND v.batch_id = o.batch_id
                   AND v.received_from_id IS NOT DISTINCT FROM o.received_from_id AND v.type = o.type) = 1,
  'the split-off line keeps every detail of the original');
SELECT tests.ok((SELECT amount_sent FROM batches WHERE id = :'batch3') = 21, 'the batch total is unchanged by the split');
SELECT tests.ok((SELECT date_deposited::date = '2026-10-30' AND adjustment_amount = -0.50 AND adjustment_reason = 'Bank fee' FROM deposits WHERE id = :'dep3'),
  'a deposit can be back-dated and carry an adjustment');
SELECT add_deposit_vouchers(:'dep3', ARRAY['a-v1'], '{"a-v1":1}');
SELECT tests.ok((SELECT deposit_id FROM vouchers WHERE id = 'a-v1') = :'dep3', 'the rest of the line can be banked later');
SELECT tests.fails($$SELECT vf_split_voucher('a-v5', 1)$$, 'permission denied', 'the split helper cannot be called through the API');
SELECT delete_deposit(:'dep3');
SELECT delete_batch(:'batch3');

-- Agents, extra/missing vouchers and direct banking ---------------------------
-- a-v1 is 2 x £10 (a-co1), a-v3 belongs to a-co2; both unposted here.
SELECT tests.ok((SELECT kind = 'agent' AND account_id = :'alice_acct' FROM voucher_companies
                 WHERE id = (SELECT agent_id FROM batches WHERE id = :'batch2')), 'a person sent by the old app is saved as an agent company');
INSERT INTO voucher_companies (id, account_id, name, kind, fee_percent) VALUES ('a-agent', :'alice_acct', 'Quick Post Ltd', 'agent', 5);
SELECT tests.fails($$INSERT INTO vouchers (account_id, voucher_company_id, amount) VALUES ('$$ || :'alice_acct' || $$', 'a-agent', 5)$$,
  'processor cannot be used', 'a voucher cannot be recorded against an agent');
INSERT INTO vouchers (id, account_id, voucher_company_id, amount, quantity, received_from_id, reference_id)
VALUES ('a-t11', :'alice_acct', 'a-co1', 10, 11, 'a-name', 'a-ref');
SELECT tests.fails($$SELECT save_batch('$$ || :'alice_acct' || $$', NULL, '{"agent_id":"a-co1"}', ARRAY['a-t11'])$$,
  'not a voucher processor', 'a voucher company cannot be used as a processor');
SELECT save_batch(:'alice_acct', NULL, '{"agent_id":"a-agent"}', ARRAY['a-t11']) AS agbatch \gset
SELECT tests.fails($$UPDATE voucher_companies SET kind = 'voucher_company' WHERE id = 'a-agent'$$, 'already in use', 'an agent in use cannot change type');
SELECT tests.fails($$SELECT create_deposit('$$ || :'alice_acct' || $$', '{"bank_id":"a-bank","voucher_company_id":"a-co1","amount_banked":"110"}', ARRAY['a-t11'])$$,
  'no longer available', 'vouchers handed to an agent cannot be banked as if the voucher company paid');
SELECT tests.fails($$SELECT create_deposit('$$ || :'alice_acct' || $$', '{"bank_id":"a-bank","agent_id":"a-agent","amount_banked":"95"}', ARRAY['a-t11'])$$,
  'reason for the difference of -15.00', 'an unexplained difference needs a reason');
SELECT tests.fails($$SELECT create_deposit('$$ || :'alice_acct' || $$', '{"bank_id":"a-bank","agent_id":"a-agent","amount_banked":"0"}', ARRAY['a-t11'], '{}',
  '[{"voucher_company_id":"a-co1","amount":"10","quantity":-12}]')$$, 'More vouchers are marked missing', 'cannot mark more missing than were banked');
SELECT tests.fails($$SELECT create_deposit('$$ || :'alice_acct' || $$', '{"bank_id":"a-bank","agent_id":"a-agent","amount_banked":"0"}', ARRAY['a-t11'], '{}',
  '[{"voucher_company_id":"b-co","amount":"10","quantity":1}]')$$, 'does not belong', 'an extra voucher cannot use another account''s company');
-- 11 x £10 sent, one missing, 5% fee on £100: £95 banked and nothing left over.
SELECT create_deposit(:'alice_acct', '{"bank_id":"a-bank","agent_id":"a-agent","amount_banked":"95","fee_amount":"5"}', ARRAY['a-t11'], '{}',
  '[{"voucher_company_id":"a-co1","amount":"10","quantity":-1,"received_from_id":"a-name","reference_id":"a-ref"}]') AS agdep \gset
SELECT tests.ok((SELECT adjustment_amount IS NULL AND fee_amount = 5 FROM deposits WHERE id = :'agdep'), 'fee and missing voucher explain the whole deposit');
SELECT tests.ok((SELECT quantity = -1 AND status = 'deposited' AND received_from_id = 'a-name' AND reference_id = 'a-ref' FROM vouchers
                 WHERE deposit_id = :'agdep' AND entry_type = 'adjustment'), 'the missing voucher is a minus line against the person and reference');
SELECT tests.ok((SELECT sum(amount * quantity) = 100 FROM vouchers WHERE deposit_id = :'agdep'), 'the lines add up to what was really received');
SELECT tests.ok((SELECT fee_reference_id IS NULL AND fee_received_from_id IS NULL FROM deposits WHERE id = :'agdep'), 'a fee does not have to be linked to anyone');
SELECT update_deposit(:'agdep', '{"fee_received_from_id":"a-name","fee_reference_id":"a-ref"}');
SELECT tests.ok((SELECT fee_reference_id = 'a-ref' AND fee_received_from_id = 'a-name' FROM deposits WHERE id = :'agdep'), 'a fee can be linked to a person and a reference');
SELECT tests.fails($$SELECT update_deposit('$$ || :'agdep' || $$', '{"fee_reference_id":"b-ref"}')$$, 'does not belong', 'a fee cannot be linked to another account''s reference');
SELECT id AS minus FROM vouchers WHERE deposit_id = :'agdep' AND entry_type = 'adjustment' \gset
SELECT tests.fails($$UPDATE vouchers SET quantity = -5 WHERE id = '$$ || :'minus' || $$'$$, 'recorded when banking', 'an adjustment line''s quantity is locked');
SELECT tests.ok(tests.rows($$UPDATE vouchers SET notes = 'called them' WHERE id = '$$ || :'minus' || $$'$$) = 1, 'its notes can be changed');
SELECT tests.fails($$INSERT INTO vouchers (account_id, voucher_company_id, amount, quantity) VALUES ('$$ || :'alice_acct' || $$', 'a-co1', 5, -1)$$,
  'vouchers_quantity_positive', 'a normal voucher cannot have a minus quantity');
SELECT tests.fails($$INSERT INTO vouchers (account_id, voucher_company_id, amount, quantity, entry_type) VALUES ('$$ || :'alice_acct' || $$', 'a-co1', 5, -1, 'adjustment')$$,
  'recorded when banking', 'an adjustment line cannot be written outside a deposit');
SELECT add_deposit_adjustments(:'agdep', '[{"voucher_company_id":"a-co2","amount":"20","quantity":1,"reference_id":"a-ref"}]');
SELECT tests.ok((SELECT adjustment_amount = -20 FROM deposits WHERE id = :'agdep'), 'an extra voucher added later updates the difference');
SELECT set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-00000000000b', false);
SELECT tests.fails($$SELECT add_deposit_adjustments('$$ || :'agdep' || $$', '[{"amount":"5"}]')$$, 'not allowed', 'Bob cannot add lines to Alice''s deposit');
SELECT tests.fails($$SELECT create_deposit('$$ || :'alice_acct' || $$', '{"bank_id":"a-bank","voucher_company_id":"a-co1","amount_banked":"5"}', '{}', '{}', '[]', '[{"amount":"5"}]')$$,
  'not allowed', 'Bob cannot record direct banking in Alice''s account');
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-00000000000a', false);
SELECT tests.fails($$SELECT vf_add_deposit_lines(d, '[]', 'direct') FROM deposits d$$, 'permission denied', 'the line helper cannot be called through the API');
SELECT delete_deposit(:'agdep');
SELECT tests.ok((SELECT status = 'cancelled' AND deposit_id IS NULL FROM vouchers WHERE id = :'minus'), 'undoing a deposit cancels its adjustment lines, not deletes them');
SELECT tests.fails($$DELETE FROM vouchers WHERE id = '$$ || :'minus' || $$'$$, 'recorded when banking', 'and they still cannot be deleted');
SELECT tests.ok(((SELECT bulk_update_vouchers(:'alice_acct', ARRAY[:'minus'], '{"status":"unposted"}'))->>'updated') = '0', 'nor brought back by bulk edit');
SELECT delete_batch(:'agbatch');
-- A donor has the voucher company pay £100 straight in.
SELECT create_deposit(:'alice_acct', '{"bank_id":"a-bank","voucher_company_id":"a-co1","amount_banked":"100","date_deposited":"2026-12-01"}', '{}', '{}', '[]',
  '[{"amount":"100","received_from_id":"a-name","reference_id":"a-ref"}]') AS direct \gset
SELECT tests.ok((SELECT entry_type = 'direct' AND status = 'deposited' AND batch_id IS NULL AND voucher_company_id = 'a-co1' AND received_from_id = 'a-name'
                   AND date_received::date = '2026-12-01' FROM vouchers WHERE deposit_id = :'direct'), 'direct banking records a banked line without posting');
SELECT tests.fails($$SELECT create_deposit('$$ || :'alice_acct' || $$', '{"bank_id":"a-bank","voucher_company_id":"a-co1","amount_banked":"100"}', '{}', '{}', '[]', '[{"amount":"90"}]')$$,
  'reason for the difference', 'direct banking must add up too');
SELECT delete_deposit(:'direct');

-- Roles --------------------------------------------------------------------
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-00000000000c', false);
SELECT tests.ok((SELECT count(*) FROM banks WHERE account_id = :'alice_acct') = 1, 'a plain user can read banks');
SELECT tests.ok(tests.rows($$UPDATE banks SET account_number = '666' WHERE id = 'a-bank'$$) = 0, 'a plain user cannot change bank details');
SELECT tests.fails($$INSERT INTO banks (account_id, name) VALUES ('$$ || :'alice_acct' || $$', 'Mine')$$, 'row-level security', 'a plain user cannot add a bank');
SELECT tests.ok(tests.rows($$UPDATE company_settings SET business_name = 'x' WHERE account_id = '$$ || :'alice_acct' || $$'$$) = 0,
  'a plain user cannot change business settings');
SELECT tests.ok((SELECT count(*) FROM account_members(:'alice_acct')) = 2, 'members can list their account''s people');
SELECT tests.fails($$SELECT set_member_role('$$ || :'alice_acct' || $$', 'c0000000-0000-0000-0000-00000000000c', 'owner')$$,
  'only an owner', 'a plain user cannot promote themselves');
INSERT INTO vouchers (id, account_id, voucher_company_id, amount) VALUES ('c-v1', :'alice_acct', 'a-co1', 4);
SELECT tests.ok(true, 'a plain user can record vouchers');

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-00000000000a', false);
SELECT tests.fails($$UPDATE account_users SET role = 'admin' WHERE user_id = 'c0000000-0000-0000-0000-00000000000c'$$,
  'permission denied', 'roles cannot be changed by a direct update');
SELECT tests.fails($$SELECT set_member_role('$$ || :'alice_acct' || $$', 'a0000000-0000-0000-0000-00000000000a', 'admin')$$,
  'at least one owner', 'the last owner cannot be demoted');
SELECT tests.fails($$DELETE FROM account_users WHERE user_id = 'a0000000-0000-0000-0000-00000000000a' AND account_id = '$$ || :'alice_acct' || $$'$$,
  'at least one owner', 'the last owner cannot be removed');
SELECT set_member_role(:'alice_acct', 'c0000000-0000-0000-0000-00000000000c', 'admin');
SELECT tests.ok((SELECT role FROM account_members(:'alice_acct') WHERE id = 'c0000000-0000-0000-0000-00000000000c') = 'admin', 'an owner can change roles');

SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-00000000000c', false);
SELECT tests.ok(tests.rows($$UPDATE banks SET account_number = '123' WHERE id = 'a-bank'$$) = 1, 'an admin can change bank details');
-- Carol belongs to two accounts; rows still cannot be moved between them.
SELECT tests.fails($$UPDATE vouchers SET account_id = '$$ || :'carol_acct' || $$' WHERE id = 'c-v1'$$,
  'another account', 'a voucher cannot be moved to another account');

-- Audit trail ---------------------------------------------------------------
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-00000000000a', false);
SELECT tests.ok((SELECT count(*) FROM audit_log WHERE account_id = :'alice_acct' AND table_name = 'vouchers' AND action = 'insert') >= 4,
  'every voucher insert is in the audit log');
SELECT tests.ok((SELECT count(*) FROM audit_log WHERE record_id = 'a-v1' AND action = 'update'
                 AND actor_id = 'a0000000-0000-0000-0000-00000000000a' AND new_values ? 'status') >= 1,
  'status changes record who made them');
SELECT tests.ok((SELECT bool_and(NOT (new_values ? 'amount') OR action <> 'update') FROM audit_log WHERE record_id = 'a-v1' AND new_values ? 'notes' AND NOT new_values ? 'status'),
  'an update logs only the fields that changed');
SELECT tests.fails($$INSERT INTO audit_log (account_id, table_name, record_id, action) VALUES ('$$ || :'alice_acct' || $$', 'x', 'x', 'insert')$$,
  'permission denied', 'nobody can write fake audit entries');
SELECT tests.fails($$DELETE FROM audit_log$$, 'permission denied', 'not even an owner can delete the audit log');
SELECT tests.fails($$UPDATE audit_log SET actor_id = NULL$$, 'permission denied', 'not even an owner can rewrite the audit log');
SELECT set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-00000000000b', false);
SELECT tests.ok((SELECT count(*) FROM audit_log WHERE account_id = :'alice_acct') = 0, 'another account cannot read the audit log');
SELECT tests.fails($$DELETE FROM names WHERE account_id = '$$ || :'bob_acct' || $$'$$, 'permission denied', 'names are archived, never deleted');
SELECT tests.fails($$INSERT INTO vouchers (account_id, voucher_company_id, amount, quantity) VALUES ('$$ || :'bob_acct' || $$', 'b-co', 0, 1)$$,
  'vouchers_amount_positive', 'a voucher amount must be above zero');
SELECT tests.fails($$UPDATE company_settings SET logo_url = 'https://evil.example/pixel.png' WHERE account_id = '$$ || :'bob_acct' || $$'$$,
  'logo_is_image', 'the logo cannot point at another server');
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-00000000000c', false);
SELECT tests.ok((SELECT count(*) FROM audit_log WHERE account_id = :'alice_acct') = 0 OR
                (SELECT role FROM account_users WHERE account_id = :'alice_acct' AND user_id = 'c0000000-0000-0000-0000-00000000000c') <> 'user',
  'a plain user cannot read the audit log');

-- Invitations, terms, closing an account ---------------------------------------
SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-00000000000a', false);
SELECT create_invitation(:'alice_acct', ' Dave@Example.com ', 'user') AS tok_dave \gset
SELECT tests.ok(length(:'tok_dave') = 64, 'an invitation returns a long random token');
SELECT tests.ok((SELECT count(*) FROM account_invitations WHERE account_id = :'alice_acct' AND email = 'dave@example.com') = 1, 'the owner sees the invitation, email tidied');
SELECT tests.fails($$SELECT token_hash FROM account_invitations$$, 'permission denied', 'the stored token hash is not readable');
SELECT tests.fails($$SELECT create_invitation('$$ || :'alice_acct' || $$', 'not-an-email', 'user')$$, 'valid email', 'invitations need a real email address');
SELECT tests.fails($$SELECT create_invitation('$$ || :'alice_acct' || $$', 'x@example.com', 'owner')$$, 'admin or a user', 'nobody can be invited straight in as owner');
SELECT tests.fails($$INSERT INTO account_invitations (account_id, email, role, token_hash) VALUES ('$$ || :'alice_acct' || $$', 'x@y.z', 'user', 'h')$$,
  'permission denied', 'invitations cannot be written directly');

SELECT set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-00000000000b', false);
SELECT tests.fails($$SELECT create_invitation('$$ || :'alice_acct' || $$', 'bob2@example.com', 'user')$$, 'only owners and admins', 'another account cannot invite people in');
SELECT tests.ok((SELECT count(*) FROM account_invitations WHERE account_id = :'alice_acct') = 0, 'another account cannot see the invitations');
SELECT tests.fails($$SELECT accept_invitation('$$ || :'tok_dave' || $$')$$, 'is for dave@example.com', 'a stolen link does not work for a different email address');
SELECT tests.fails($$SELECT accept_invitation('0000000000000000000000000000000000000000000000000000000000000000')$$, 'not valid any more', 'a guessed link does not work');

RESET ROLE;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
  ('d0000000-0000-0000-0000-00000000000d', 'dave@example.com', '{"invitation": "yes", "terms_version": "2026-12"}');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'd0000000-0000-0000-0000-00000000000d', false);
SELECT tests.ok((SELECT count(*) FROM account_users WHERE user_id = 'd0000000-0000-0000-0000-00000000000d') = 0,
  'signing up from an invitation does not create an empty organisation');
SELECT tests.ok((SELECT terms_version = '2026-12' AND terms_accepted_at IS NOT NULL FROM users WHERE id = 'd0000000-0000-0000-0000-00000000000d'),
  'sign-up records the terms version agreed to');
SELECT tests.ok((SELECT accept_invitation(:'tok_dave')) = :'alice_acct', 'the invited person joins with the link');
SELECT tests.ok((SELECT role FROM account_users WHERE user_id = 'd0000000-0000-0000-0000-00000000000d' AND account_id = :'alice_acct') = 'user',
  'they join with the role they were invited with');
SELECT tests.ok((SELECT count(*) FROM vouchers WHERE account_id = :'alice_acct') > 0, 'and can now see the account''s vouchers');
SELECT tests.fails($$SELECT accept_invitation('$$ || :'tok_dave' || $$')$$, 'not valid any more', 'a link works only once');
SELECT create_account('Dave Separate Org') AS dave_org \gset
SELECT tests.ok((SELECT role FROM account_users WHERE user_id = 'd0000000-0000-0000-0000-00000000000d' AND account_id = :'dave_org') = 'owner',
  'a person can start their own organisation');
SELECT accept_terms('2027-01');
SELECT tests.ok((SELECT terms_version FROM users WHERE id = 'd0000000-0000-0000-0000-00000000000d') = '2027-01', 'accepting updated terms is recorded');

SELECT set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-00000000000a', false);
SELECT create_invitation(:'alice_acct', 'erin@example.com', 'user') AS tok_erin \gset
SELECT revoke_invitation((SELECT id FROM account_invitations WHERE email = 'erin@example.com'));
SELECT create_invitation(:'alice_acct', 'frank@example.com', 'admin') AS tok_frank \gset
RESET ROLE;
UPDATE account_invitations SET expires_at = now() - interval '1 minute' WHERE email = 'frank@example.com';
INSERT INTO auth.users (id, email) VALUES
  ('e0000000-0000-0000-0000-00000000000e', 'erin@example.com'), ('f0000000-0000-0000-0000-00000000000f', 'frank@example.com');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'e0000000-0000-0000-0000-00000000000e', false);
SELECT tests.fails($$SELECT accept_invitation('$$ || :'tok_erin' || $$')$$, 'not valid any more', 'a revoked link does not work');
SELECT set_config('request.jwt.claim.sub', 'f0000000-0000-0000-0000-00000000000f', false);
SELECT tests.fails($$SELECT accept_invitation('$$ || :'tok_frank' || $$')$$, 'not valid any more', 'an expired link does not work');

-- Closing an account keeps the data but shuts everyone out.
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-00000000000c', false);
SELECT tests.fails($$SELECT close_account('$$ || :'alice_acct' || $$', 'x')$$, 'only an owner', 'only an owner can close an account');
SELECT set_config('request.jwt.claim.sub', 'd0000000-0000-0000-0000-00000000000d', false);
INSERT INTO voucher_companies (id, account_id, name) VALUES ('dave-co', :'dave_org', 'Dave Co');
SELECT tests.fails($$SELECT close_account('$$ || :'dave_org' || $$', 'Wrong name')$$, 'type the account name', 'closing needs the name typed exactly');
SELECT close_account(:'dave_org', 'Dave Separate Org');
SELECT tests.ok((SELECT count(*) FROM voucher_companies WHERE account_id = :'dave_org') = 0, 'a closed account''s data is out of reach');
SELECT tests.fails($$INSERT INTO voucher_companies (account_id, name) VALUES ('$$ || :'dave_org' || $$', 'x')$$, 'row-level security', 'nothing can be added to a closed account');
SELECT tests.ok((SELECT count(*) FROM vouchers WHERE account_id = :'alice_acct') > 0, 'other accounts are unaffected');
RESET ROLE;
SELECT tests.ok((SELECT count(*) FROM voucher_companies WHERE id = 'dave-co') = 1 AND (SELECT closed_at IS NOT NULL FROM accounts WHERE id = :'dave_org'),
  'the closed account''s data is kept, not deleted');
SET ROLE authenticated;

-- Signed-out visitors see nothing ------------------------------------------
RESET ROLE;
SET ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', false);
SELECT tests.fails('SELECT count(*) FROM vouchers', 'permission denied', 'anonymous visitors cannot read vouchers');
SELECT tests.fails($$SELECT save_batch('$$ || :'alice_acct' || $$', NULL, '{}', ARRAY['a-v5'])$$, 'permission denied', 'anonymous visitors cannot call functions');
RESET ROLE;

\echo 'All security tests passed.'
