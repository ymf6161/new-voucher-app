/*
  # Optional name or reference on a processor's fee

  Run this AFTER 20261223120000_agents_adjustments_direct_banking.sql and BEFORE
  deploying the new version of the app. Safe to run more than once. Nothing is
  deleted.

  1. A deposit's fee can be counted against a person and/or a reference
     (deposits.fee_received_from_id, fee_reference_id). Both are optional: left
     empty, the fee stays a separate cost.
  2. Companies that take vouchers and pay them out are called "voucher
     processors" in messages. They are still stored as kind = 'agent'.
*/

ALTER TABLE public.deposits ADD COLUMN IF NOT EXISTS fee_received_from_id varchar REFERENCES public.names(id);
ALTER TABLE public.deposits ADD COLUMN IF NOT EXISTS fee_reference_id varchar REFERENCES public."references"(id);

-- The fee's links must belong to the same account, like every other link.
CREATE OR REPLACE FUNCTION public.vf_check_links()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  new_row jsonb := to_jsonb(NEW);
  old_row jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
  link record;
  found boolean;
  company_kind text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.account_id IS DISTINCT FROM OLD.account_id THEN
    RAISE EXCEPTION 'Records cannot be moved to another account' USING ERRCODE = '42501';
  END IF;

  FOR link IN
    SELECT * FROM (VALUES
      ('voucher_company_id', 'voucher_companies'),
      ('agent_id', 'voucher_companies'),
      ('received_from_id', 'names'),
      ('recipient_name_id', 'names'),
      ('reference_id', 'references'),
      ('fee_received_from_id', 'names'),
      ('fee_reference_id', 'references'),
      ('bank_id', 'banks'),
      ('batch_id', 'batches'),
      ('deposit_id', 'deposits')
    ) AS l(col, tbl)
  LOOP
    CONTINUE WHEN NOT new_row ? link.col OR new_row->>link.col IS NULL;
    CONTINUE WHEN new_row->>link.col IS NOT DISTINCT FROM old_row->>link.col;
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE id = $1 AND account_id = $2)', link.tbl)
      INTO found USING new_row->>link.col, NEW.account_id;
    IF NOT found THEN
      RAISE EXCEPTION '% does not belong to this account', link.col USING ERRCODE = '23503';
    END IF;
    IF link.tbl = 'voucher_companies' THEN
      SELECT kind INTO company_kind FROM voucher_companies WHERE id = new_row->>link.col;
      IF link.col = 'agent_id' AND company_kind <> 'agent' THEN
        RAISE EXCEPTION 'That company is not a voucher processor' USING ERRCODE = '23514';
      ELSIF link.col = 'voucher_company_id' AND company_kind <> 'voucher_company' THEN
        RAISE EXCEPTION 'A voucher processor cannot be used as the voucher company' USING ERRCODE = '23514';
      END IF;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.vf_settle_deposit(p_deposit_id text, p_need_reason boolean)
RETURNS void
LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  d deposits%ROWTYPE;
  vouchers_total numeric;
  difference numeric;
BEGIN
  SELECT * INTO d FROM deposits WHERE id = p_deposit_id;
  IF EXISTS (SELECT 1 FROM vouchers WHERE deposit_id = d.id
             GROUP BY voucher_company_id, amount
             HAVING sum(quantity) < 0) THEN
    RAISE EXCEPTION 'More vouchers are marked missing than are in this deposit';
  END IF;
  SELECT coalesce(sum(amount * quantity), 0) INTO vouchers_total FROM vouchers WHERE deposit_id = d.id;
  difference := d.amount_banked - (vouchers_total - d.fee_amount);
  IF difference <> 0 AND p_need_reason AND nullif(trim(coalesce(d.adjustment_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Give a reason for the difference of %', to_char(difference, 'FM999999990.00');
  END IF;
  UPDATE deposits SET
    adjustment_amount = nullif(difference, 0),
    adjustment_reason = CASE WHEN difference = 0 THEN NULL ELSE adjustment_reason END,
    -- Without a fee there is nothing to count against anyone.
    fee_received_from_id = CASE WHEN fee_amount = 0 THEN NULL ELSE fee_received_from_id END,
    fee_reference_id = CASE WHEN fee_amount = 0 THEN NULL ELSE fee_reference_id END
  WHERE id = d.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_deposit(
  p_account_id uuid,
  p_deposit jsonb,
  p_voucher_ids text[],
  p_quantities jsonb DEFAULT '{}'::jsonb,
  p_adjustment_lines jsonb DEFAULT '[]'::jsonb,
  p_direct_lines jsonb DEFAULT '[]'::jsonb
)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  d deposits%ROWTYPE;
  v_agent text;
  is_direct boolean := jsonb_array_length(coalesce(p_direct_lines, '[]')) > 0;
BEGIN
  PERFORM vf_require_member(p_account_id);
  IF nullif(p_deposit->>'bank_id', '') IS NULL THEN
    RAISE EXCEPTION 'Choose the bank account';
  END IF;
  IF nullif(p_deposit->>'amount_banked', '') IS NULL THEN
    RAISE EXCEPTION 'Enter the amount banked';
  END IF;
  v_agent := nullif(p_deposit->>'agent_id', '');
  -- The previous version of the app still sends a person until it is updated.
  IF v_agent IS NULL AND nullif(p_deposit->>'recipient_name_id', '') IS NOT NULL THEN
    v_agent := vf_agent_for_name(p_account_id, p_deposit->>'recipient_name_id');
  END IF;
  IF is_direct AND (v_agent IS NOT NULL OR coalesce(array_length(p_voucher_ids, 1), 0) > 0) THEN
    RAISE EXCEPTION 'Record direct banking separately from posted vouchers';
  END IF;

  INSERT INTO deposits (account_id, bank_id, voucher_company_id, agent_id, recipient_name_id, amount_banked, fee_amount,
                        fee_received_from_id, fee_reference_id, reference, notes, date_deposited, adjustment_reason)
  VALUES (
    p_account_id,
    p_deposit->>'bank_id',
    nullif(p_deposit->>'voucher_company_id', ''),
    v_agent,
    nullif(p_deposit->>'recipient_name_id', ''),
    (p_deposit->>'amount_banked')::numeric,
    coalesce(nullif(p_deposit->>'fee_amount', '')::numeric, 0),
    nullif(p_deposit->>'fee_received_from_id', ''),
    nullif(p_deposit->>'fee_reference_id', ''),
    nullif(p_deposit->>'reference', ''),
    nullif(p_deposit->>'notes', ''),
    coalesce(nullif(p_deposit->>'date_deposited', '')::timestamptz, now()),
    nullif(p_deposit->>'adjustment_reason', '')
  )
  RETURNING * INTO d;
  IF is_direct THEN
    PERFORM vf_add_deposit_lines(d, p_direct_lines, 'direct');
  ELSE
    PERFORM vf_attach_deposit_vouchers(d, vf_split_for_deposit(p_account_id, p_voucher_ids, p_quantities));
  END IF;
  PERFORM vf_add_deposit_lines(d, p_adjustment_lines, 'adjustment');
  PERFORM vf_settle_deposit(d.id, true);
  RETURN d.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_deposit(p_deposit_id text, p_deposit jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  d deposits%ROWTYPE;
BEGIN
  SELECT * INTO d FROM deposits WHERE id = p_deposit_id FOR UPDATE;
  PERFORM vf_require_member(d.account_id);
  UPDATE deposits SET
    amount_banked = CASE WHEN p_deposit ? 'amount_banked' THEN (p_deposit->>'amount_banked')::numeric ELSE amount_banked END,
    fee_amount = CASE WHEN p_deposit ? 'fee_amount' THEN coalesce(nullif(p_deposit->>'fee_amount', '')::numeric, 0) ELSE fee_amount END,
    fee_received_from_id = CASE WHEN p_deposit ? 'fee_received_from_id' THEN nullif(p_deposit->>'fee_received_from_id', '') ELSE fee_received_from_id END,
    fee_reference_id = CASE WHEN p_deposit ? 'fee_reference_id' THEN nullif(p_deposit->>'fee_reference_id', '') ELSE fee_reference_id END,
    bank_id = CASE WHEN p_deposit ? 'bank_id' THEN p_deposit->>'bank_id' ELSE bank_id END,
    date_deposited = CASE WHEN p_deposit ? 'date_deposited' THEN (p_deposit->>'date_deposited')::timestamptz ELSE date_deposited END,
    reference = CASE WHEN p_deposit ? 'reference' THEN nullif(p_deposit->>'reference', '') ELSE reference END,
    notes = CASE WHEN p_deposit ? 'notes' THEN nullif(p_deposit->>'notes', '') ELSE notes END,
    adjustment_reason = CASE WHEN p_deposit ? 'adjustment_reason' THEN nullif(p_deposit->>'adjustment_reason', '') ELSE adjustment_reason END
  WHERE id = d.id;
  -- Only money changes can need a new reason; notes on old deposits still save.
  PERFORM vf_settle_deposit(d.id, p_deposit ?| ARRAY['amount_banked', 'fee_amount', 'adjustment_reason']);
END;
$$;

-- CREATE OR REPLACE keeps existing permissions; stated again so this file is safe on its own.
REVOKE ALL ON FUNCTION public.vf_settle_deposit(text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_deposit(uuid, jsonb, text[], jsonb, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_deposit(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_deposit(uuid, jsonb, text[], jsonb, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_deposit(text, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
