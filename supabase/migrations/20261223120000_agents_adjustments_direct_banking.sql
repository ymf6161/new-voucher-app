/*
  # Agents, extra/missing vouchers and direct banking

  Run this BEFORE deploying the new version of the app. Safe to run more than
  once. Nothing is deleted.

  1. Agents. A company that takes vouchers from the charity, pays it out
     (usually less a fee) and claims from the voucher companies itself.
     Agents live in voucher_companies with kind = 'agent' and an optional usual
     fee. batches.agent_id and deposits.agent_id replace the people
     (recipient_name_id) that vouchers used to be "posted to"; everyone already
     used that way is copied to the companies table as an agent, and the old
     links and people are left as they were.
  2. deposits.fee_amount: what the agent kept.
  3. vouchers.entry_type:
       received    entered and posted in the normal way
       adjustment  found extra (+ quantity) or missing (- quantity) when banking
       direct      paid straight into the bank by a voucher company
     Adjustment and direct lines are only written by the deposit functions.
     If their deposit is undone they are marked cancelled, not deleted.
  4. The difference on a deposit is worked out here:
       banked = vouchers - fee + adjustment, and an adjustment needs a reason.
*/

-- 1. Columns -------------------------------------------------------------------
ALTER TABLE public.voucher_companies ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'voucher_company';
ALTER TABLE public.voucher_companies ADD COLUMN IF NOT EXISTS fee_percent numeric(5, 2);
ALTER TABLE public.batches ADD COLUMN IF NOT EXISTS agent_id varchar REFERENCES public.voucher_companies(id);
ALTER TABLE public.deposits ADD COLUMN IF NOT EXISTS agent_id varchar REFERENCES public.voucher_companies(id);
ALTER TABLE public.deposits ADD COLUMN IF NOT EXISTS fee_amount numeric(10, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.vouchers ADD COLUMN IF NOT EXISTS entry_type text NOT NULL DEFAULT 'received';
CREATE INDEX IF NOT EXISTS idx_batches_agent_id ON public.batches(agent_id);
CREATE INDEX IF NOT EXISTS idx_deposits_agent_id ON public.deposits(agent_id);

ALTER TABLE public.voucher_companies DROP CONSTRAINT IF EXISTS voucher_companies_kind_check;
ALTER TABLE public.voucher_companies ADD CONSTRAINT voucher_companies_kind_check
  CHECK (kind IN ('voucher_company', 'agent') AND (fee_percent IS NULL OR fee_percent BETWEEN 0 AND 100));
ALTER TABLE public.batches DROP CONSTRAINT IF EXISTS batches_company_or_recipient;
ALTER TABLE public.batches ADD CONSTRAINT batches_company_or_recipient
  CHECK (voucher_company_id IS NOT NULL OR recipient_name_id IS NOT NULL OR agent_id IS NOT NULL);
ALTER TABLE public.deposits DROP CONSTRAINT IF EXISTS deposits_company_or_recipient;
ALTER TABLE public.deposits ADD CONSTRAINT deposits_company_or_recipient
  CHECK (voucher_company_id IS NOT NULL OR recipient_name_id IS NOT NULL OR agent_id IS NOT NULL);
ALTER TABLE public.deposits DROP CONSTRAINT IF EXISTS deposits_fee_sane;
ALTER TABLE public.deposits ADD CONSTRAINT deposits_fee_sane CHECK (fee_amount >= 0 AND fee_amount < 100000000);
ALTER TABLE public.vouchers DROP CONSTRAINT IF EXISTS vouchers_entry_type_check;
ALTER TABLE public.vouchers ADD CONSTRAINT vouchers_entry_type_check CHECK (entry_type IN ('received', 'adjustment', 'direct'));
-- Only an adjustment line may have a minus quantity.
ALTER TABLE public.vouchers DROP CONSTRAINT IF EXISTS vouchers_quantity_positive;
ALTER TABLE public.vouchers ADD CONSTRAINT vouchers_quantity_positive
  CHECK (quantity BETWEEN 1 AND 100000 OR (entry_type = 'adjustment' AND quantity BETWEEN -100000 AND -1)) NOT VALID;

-- 2. Links stay inside the account and point at the right kind of company -------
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
        RAISE EXCEPTION 'That company is not an agent' USING ERRCODE = '23514';
      ELSIF link.col = 'voucher_company_id' AND company_kind <> 'voucher_company' THEN
        RAISE EXCEPTION 'An agent cannot be used as the voucher company' USING ERRCODE = '23514';
      END IF;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.vf_guard_company_kind()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.kind IS DISTINCT FROM OLD.kind AND (
       EXISTS (SELECT 1 FROM vouchers WHERE voucher_company_id = OLD.id)
    OR EXISTS (SELECT 1 FROM batches WHERE voucher_company_id = OLD.id OR agent_id = OLD.id)
    OR EXISTS (SELECT 1 FROM deposits WHERE voucher_company_id = OLD.id OR agent_id = OLD.id)) THEN
    RAISE EXCEPTION 'This company is already in use, so its type cannot be changed. Add a new one instead.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.vf_guard_company_kind() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS vf_guard_company_kind ON public.voucher_companies;
CREATE TRIGGER vf_guard_company_kind BEFORE UPDATE OF kind ON public.voucher_companies
  FOR EACH ROW EXECUTE FUNCTION public.vf_guard_company_kind();

-- 3. Copy people vouchers were posted to into the companies table ----------------
-- Returns the agent with that person's name, adding it if needed.
CREATE OR REPLACE FUNCTION public.vf_agent_for_name(p_account_id uuid, p_name_id text)
RETURNS text
LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  n names%ROWTYPE;
  agent text;
BEGIN
  SELECT * INTO n FROM names WHERE id = p_name_id AND account_id = p_account_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'recipient_name_id does not belong to this account' USING ERRCODE = '23503';
  END IF;
  SELECT id INTO agent FROM voucher_companies
  WHERE account_id = p_account_id AND kind = 'agent' AND lower(trim(name)) = lower(trim(n.name))
  ORDER BY is_archived, id LIMIT 1;
  IF agent IS NULL THEN
    INSERT INTO voucher_companies (account_id, name, address, phone, email, kind, is_archived, archived_at)
    VALUES (p_account_id, n.name, n.address, n.phone, n.email, 'agent', n.is_archived, n.archived_at)
    RETURNING id INTO agent;
  END IF;
  RETURN agent;
END;
$$;
REVOKE ALL ON FUNCTION public.vf_agent_for_name(uuid, text) FROM PUBLIC, anon, authenticated;

UPDATE public.batches SET agent_id = public.vf_agent_for_name(account_id, recipient_name_id)
WHERE agent_id IS NULL AND recipient_name_id IS NOT NULL;
UPDATE public.deposits SET agent_id = public.vf_agent_for_name(account_id, recipient_name_id)
WHERE agent_id IS NULL AND recipient_name_id IS NOT NULL;

-- 4. Direct writes to vouchers ----------------------------------------------------
CREATE OR REPLACE FUNCTION public.vf_guard_voucher_writes()
RETURNS trigger
LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  -- Fields that may change on any voucher, posted or not.
  free_fields text[] := ARRAY['received_from_id', 'reference_id', 'notes'];
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP IN ('UPDATE', 'DELETE')
     AND NOT (OLD.entry_type = 'received' AND OLD.status IN ('unposted', 'cancelled', 'completed')
              AND OLD.batch_id IS NULL AND OLD.deposit_id IS NULL) THEN
    IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - free_fields) = (to_jsonb(OLD) - free_fields) THEN
      RETURN NEW;
    END IF;
    IF OLD.entry_type <> 'received' THEN
      RAISE EXCEPTION 'This line was recorded when banking: only Received from, Reference and Notes can be changed'
        USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'This voucher is posted or banked: only Received from, Reference and Notes can be changed'
      USING ERRCODE = '42501', HINT = 'Remove it from its batch or deposit to change anything else.';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF NEW.entry_type <> 'received' THEN
    RAISE EXCEPTION 'Extra, missing and direct vouchers are recorded when banking' USING ERRCODE = '42501';
  END IF;
  IF NEW.status NOT IN ('unposted', 'cancelled', 'completed') OR NEW.batch_id IS NOT NULL OR NEW.deposit_id IS NOT NULL THEN
    RAISE EXCEPTION 'Vouchers are posted and banked through batches and deposits'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.vf_guard_voucher_writes() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bulk_update_vouchers(p_account_id uuid, p_ids text[], p_changes jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public
AS $$
DECLARE
  updated_ids text[];
  bad_key text;
  -- Only who/reference/notes change: posted and banked vouchers can take that.
  details_only boolean := NOT EXISTS (
    SELECT 1 FROM jsonb_object_keys(coalesce(p_changes, '{}')) k
    WHERE k NOT IN ('received_from_id', 'reference_id', 'notes')
  );
BEGIN
  PERFORM vf_require_member(p_account_id);

  SELECT k INTO bad_key FROM jsonb_object_keys(coalesce(p_changes, '{}')) k
  WHERE k NOT IN ('date_received', 'voucher_company_id', 'received_from_id', 'reference_id', 'type', 'status', 'notes')
  LIMIT 1;
  IF bad_key IS NOT NULL THEN
    RAISE EXCEPTION 'Field % cannot be bulk edited', bad_key;
  END IF;
  IF p_changes ? 'status' AND p_changes->>'status' NOT IN ('unposted', 'cancelled', 'completed') THEN
    RAISE EXCEPTION 'Bulk edit can set status to unposted, cancelled or completed only';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each_text(p_changes) e
             WHERE e.key IN ('date_received', 'voucher_company_id', 'type', 'status') AND nullif(e.value, '') IS NULL) THEN
    RAISE EXCEPTION 'Date, company, type and status cannot be empty';
  END IF;

  WITH changed AS (
    UPDATE vouchers v SET
      date_received = CASE WHEN p_changes ? 'date_received' THEN (p_changes->>'date_received')::timestamptz ELSE v.date_received END,
      voucher_company_id = CASE WHEN p_changes ? 'voucher_company_id' THEN p_changes->>'voucher_company_id' ELSE v.voucher_company_id END,
      received_from_id = CASE WHEN p_changes ? 'received_from_id' THEN nullif(p_changes->>'received_from_id', '') ELSE v.received_from_id END,
      reference_id = CASE WHEN p_changes ? 'reference_id' THEN nullif(p_changes->>'reference_id', '') ELSE v.reference_id END,
      type = CASE WHEN p_changes ? 'type' THEN p_changes->>'type' ELSE v.type END,
      status = CASE WHEN p_changes ? 'status' THEN p_changes->>'status' ELSE v.status END,
      notes = CASE WHEN p_changes ? 'notes' THEN nullif(p_changes->>'notes', '') ELSE v.notes END
    WHERE v.account_id = p_account_id AND v.id = ANY(p_ids)
      AND (details_only
           OR (v.entry_type = 'received' AND v.status IN ('unposted', 'cancelled', 'completed')
               AND v.batch_id IS NULL AND v.deposit_id IS NULL))
    RETURNING v.id
  )
  SELECT coalesce(array_agg(id), '{}') INTO updated_ids FROM changed;

  RETURN jsonb_build_object(
    'updated', coalesce(array_length(updated_ids, 1), 0),
    'skipped', to_jsonb(ARRAY(SELECT DISTINCT x FROM unnest(p_ids) x WHERE NOT (x = ANY(updated_ids))))
  );
END;
$$;
REVOKE ALL ON FUNCTION public.bulk_update_vouchers(uuid, text[], jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bulk_update_vouchers(uuid, text[], jsonb) TO authenticated;

-- 5. Batches go to a voucher company or an agent ------------------------------------
CREATE OR REPLACE FUNCTION public.save_batch(
  p_account_id uuid,
  p_batch_id text,
  p_batch jsonb,
  p_voucher_ids text[]
)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  b batches%ROWTYPE;
  ids text[] := ARRAY(SELECT DISTINCT unnest(coalesce(p_voucher_ids, '{}')));
  usable int;
  v_company text;
  v_agent text;
BEGIN
  PERFORM vf_require_member(p_account_id);
  IF coalesce(array_length(ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Choose at least one voucher for the batch';
  END IF;

  IF p_batch_id IS NOT NULL THEN
    SELECT * INTO b FROM batches WHERE id = p_batch_id AND account_id = p_account_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Batch not found' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM vouchers WHERE batch_id = b.id AND (status = 'deposited' OR deposit_id IS NOT NULL)) THEN
      RAISE EXCEPTION 'This batch has banked vouchers and can no longer be edited';
    END IF;
  END IF;

  v_company := CASE WHEN p_batch ? 'voucher_company_id' THEN nullif(p_batch->>'voucher_company_id', '') ELSE b.voucher_company_id END;
  v_agent := CASE
    WHEN p_batch ? 'agent_id' THEN nullif(p_batch->>'agent_id', '')
    -- The previous version of the app still sends a person until it is updated.
    WHEN p_batch ? 'recipient_name_id' THEN
      CASE WHEN nullif(p_batch->>'recipient_name_id', '') IS NULL THEN NULL
           ELSE vf_agent_for_name(p_account_id, p_batch->>'recipient_name_id') END
    ELSE b.agent_id END;
  IF v_company IS NULL AND v_agent IS NULL THEN
    RAISE EXCEPTION 'A batch goes to a voucher company or an agent';
  END IF;

  -- Lock the vouchers, then check every one can go in this batch.
  PERFORM 1 FROM vouchers WHERE id = ANY(ids) AND account_id = p_account_id FOR UPDATE;
  SELECT count(*) INTO usable FROM vouchers v
  WHERE v.id = ANY(ids) AND v.account_id = p_account_id AND v.deposit_id IS NULL
    AND ((p_batch_id IS NOT NULL AND v.batch_id = p_batch_id)
         OR (v.batch_id IS NULL AND v.status = 'unposted'))
    AND (v_agent IS NOT NULL OR v.voucher_company_id = v_company);
  IF usable <> array_length(ids, 1) THEN
    RAISE EXCEPTION 'Some vouchers are no longer available for this batch. Refresh and try again.';
  END IF;

  IF p_batch_id IS NULL THEN
    INSERT INTO batches (account_id, reference, voucher_company_id, agent_id, recipient_name_id, bank_id,
                         batch_date, date_sent, notes, status, amount_sent)
    VALUES (
      p_account_id,
      coalesce(nullif(trim(p_batch->>'reference'), ''), vf_next_batch_reference(p_account_id)),
      v_company,
      v_agent,
      nullif(p_batch->>'recipient_name_id', ''),
      nullif(p_batch->>'bank_id', ''),
      coalesce(nullif(p_batch->>'batch_date', '')::date, CURRENT_DATE),
      coalesce(nullif(p_batch->>'date_sent', '')::timestamptz, now()),
      nullif(p_batch->>'notes', ''),
      'pending',
      0
    )
    RETURNING * INTO b;
  ELSE
    UPDATE batches SET
      reference = CASE WHEN p_batch ? 'reference' THEN coalesce(nullif(trim(p_batch->>'reference'), ''), reference) ELSE reference END,
      voucher_company_id = v_company,
      agent_id = v_agent,
      recipient_name_id = CASE
        WHEN p_batch ? 'recipient_name_id' THEN nullif(p_batch->>'recipient_name_id', '')
        WHEN v_agent IS DISTINCT FROM agent_id THEN NULL
        ELSE recipient_name_id END,
      bank_id = CASE WHEN p_batch ? 'bank_id' THEN nullif(p_batch->>'bank_id', '') ELSE bank_id END,
      batch_date = CASE WHEN p_batch ? 'batch_date' THEN coalesce(nullif(p_batch->>'batch_date', '')::date, batch_date) ELSE batch_date END,
      notes = CASE WHEN p_batch ? 'notes' THEN nullif(p_batch->>'notes', '') ELSE notes END
    WHERE id = b.id
    RETURNING * INTO b;

    UPDATE vouchers SET batch_id = NULL, status = 'unposted'
    WHERE batch_id = b.id AND NOT (id = ANY(ids));
  END IF;

  UPDATE vouchers SET batch_id = b.id, status = 'posted'
  WHERE id = ANY(ids) AND account_id = p_account_id;

  UPDATE batches SET amount_sent = (
    SELECT coalesce(sum(amount * quantity), 0) FROM vouchers WHERE batch_id = b.id
  ) WHERE id = b.id;

  RETURN b.id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_batch(uuid, text, jsonb, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_batch(uuid, text, jsonb, text[]) TO authenticated;

-- 6. Deposits -------------------------------------------------------------------------
-- Vouchers handed to an agent are banked from the agent, not from the voucher
-- company, so they can't be banked twice under two names.
CREATE OR REPLACE FUNCTION public.vf_attach_deposit_vouchers(d deposits, p_voucher_ids text[])
RETURNS void
LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  ids text[] := ARRAY(SELECT DISTINCT unnest(coalesce(p_voucher_ids, '{}')));
  usable int;
BEGIN
  IF coalesce(array_length(ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Choose at least one voucher to bank';
  END IF;
  PERFORM 1 FROM vouchers WHERE id = ANY(ids) AND account_id = d.account_id FOR UPDATE;
  SELECT count(*) INTO usable FROM vouchers v
  JOIN batches bt ON bt.id = v.batch_id
  WHERE v.id = ANY(ids) AND v.account_id = d.account_id
    AND v.status = 'posted' AND v.deposit_id IS NULL
    AND (CASE WHEN d.agent_id IS NOT NULL THEN bt.agent_id = d.agent_id
              ELSE bt.agent_id IS NULL AND v.voucher_company_id = d.voucher_company_id END);
  IF usable <> array_length(ids, 1) THEN
    RAISE EXCEPTION 'Some vouchers are no longer available to bank. Refresh and try again.';
  END IF;
  UPDATE vouchers SET deposit_id = d.id, status = 'deposited' WHERE id = ANY(ids) AND account_id = d.account_id;
END;
$$;
REVOKE ALL ON FUNCTION public.vf_attach_deposit_vouchers(deposits, text[]) FROM PUBLIC, anon, authenticated;

-- Writes extra (+), missing (-) or direct voucher lines straight into a deposit.
-- p_lines: [{voucher_company_id, type, amount, quantity, received_from_id, reference_id, notes}]
CREATE OR REPLACE FUNCTION public.vf_add_deposit_lines(d deposits, p_lines jsonb, p_entry_type text)
RETURNS void
LANGUAGE plpgsql SET search_path = public
AS $$
DECLARE
  l jsonb;
  qty int;
  company text;
BEGIN
  IF jsonb_typeof(coalesce(p_lines, '[]')) <> 'array' OR jsonb_array_length(coalesce(p_lines, '[]')) > 500 THEN
    RAISE EXCEPTION 'Add up to 500 lines at a time';
  END IF;
  FOR l IN SELECT * FROM jsonb_array_elements(coalesce(p_lines, '[]'))
  LOOP
    qty := coalesce(nullif(l->>'quantity', '')::int, 1);
    company := coalesce(nullif(l->>'voucher_company_id', ''), d.voucher_company_id);
    IF company IS NULL THEN
      RAISE EXCEPTION 'Choose the voucher company for each line';
    END IF;
    IF d.agent_id IS NULL AND company IS DISTINCT FROM d.voucher_company_id THEN
      RAISE EXCEPTION 'Every line must be from the company that paid this deposit';
    END IF;
    IF nullif(l->>'amount', '') IS NULL THEN
      RAISE EXCEPTION 'Enter the amount of each line';
    END IF;
    IF qty = 0 OR (p_entry_type = 'direct' AND qty < 1) THEN
      RAISE EXCEPTION 'Enter how many vouchers each line is for';
    END IF;
    IF coalesce(nullif(l->>'type', ''), 'PPV') NOT IN ('PPV', 'ACC') THEN
      RAISE EXCEPTION 'Type must be PPV or ACC';
    END IF;
    INSERT INTO vouchers (account_id, date_received, voucher_company_id, type, voucher_number, amount, quantity,
                          received_from_id, reference_id, notes, status, deposit_id, entry_type)
    VALUES (
      d.account_id, d.date_deposited, company, coalesce(nullif(l->>'type', ''), 'PPV'), nullif(l->>'voucher_number', ''),
      (l->>'amount')::numeric, qty, nullif(l->>'received_from_id', ''), nullif(l->>'reference_id', ''),
      nullif(l->>'notes', ''), 'deposited', d.id, p_entry_type
    );
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.vf_add_deposit_lines(deposits, jsonb, text) FROM PUBLIC, anon, authenticated;

-- Checks a deposit adds up and stores the difference that is left.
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
    adjustment_reason = CASE WHEN difference = 0 THEN NULL ELSE adjustment_reason END
  WHERE id = d.id;
END;
$$;
REVOKE ALL ON FUNCTION public.vf_settle_deposit(text, boolean) FROM PUBLIC, anon, authenticated;

-- p_direct_lines: money paid straight in by a voucher company (no posting).
-- p_adjustment_lines: vouchers found extra or missing.
DROP FUNCTION IF EXISTS public.create_deposit(uuid, jsonb, text[], jsonb);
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
                        reference, notes, date_deposited, adjustment_reason)
  VALUES (
    p_account_id,
    p_deposit->>'bank_id',
    nullif(p_deposit->>'voucher_company_id', ''),
    v_agent,
    nullif(p_deposit->>'recipient_name_id', ''),
    (p_deposit->>'amount_banked')::numeric,
    coalesce(nullif(p_deposit->>'fee_amount', '')::numeric, 0),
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

CREATE OR REPLACE FUNCTION public.add_deposit_vouchers(
  p_deposit_id text,
  p_voucher_ids text[],
  p_quantities jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  d deposits%ROWTYPE;
BEGIN
  SELECT * INTO d FROM deposits WHERE id = p_deposit_id FOR UPDATE;
  PERFORM vf_require_member(d.account_id);
  PERFORM vf_attach_deposit_vouchers(d, vf_split_for_deposit(d.account_id, p_voucher_ids, p_quantities));
  PERFORM vf_settle_deposit(d.id, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.add_deposit_adjustments(p_deposit_id text, p_lines jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  d deposits%ROWTYPE;
BEGIN
  SELECT * INTO d FROM deposits WHERE id = p_deposit_id FOR UPDATE;
  PERFORM vf_require_member(d.account_id);
  PERFORM vf_add_deposit_lines(d, p_lines, 'adjustment');
  PERFORM vf_settle_deposit(d.id, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_deposit_voucher(p_deposit_id text, p_voucher_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  d deposits%ROWTYPE;
BEGIN
  SELECT * INTO d FROM deposits WHERE id = p_deposit_id FOR UPDATE;
  PERFORM vf_require_member(d.account_id);
  UPDATE vouchers SET deposit_id = NULL, status = CASE WHEN entry_type = 'received' THEN 'posted' ELSE 'cancelled' END
  WHERE id = p_voucher_id AND deposit_id = d.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That voucher is not in this deposit';
  END IF;
  PERFORM vf_settle_deposit(d.id, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_deposit(p_deposit_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  d deposits%ROWTYPE;
BEGIN
  SELECT * INTO d FROM deposits WHERE id = p_deposit_id FOR UPDATE;
  PERFORM vf_require_member(d.account_id);
  UPDATE vouchers SET deposit_id = NULL, status = CASE WHEN entry_type = 'received' THEN 'posted' ELSE 'cancelled' END
  WHERE deposit_id = d.id;
  DELETE FROM deposits WHERE id = d.id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_deposit(uuid, jsonb, text[], jsonb, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_deposit(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_deposit_vouchers(text, text[], jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_deposit_adjustments(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_deposit_voucher(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_deposit(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_deposit(uuid, jsonb, text[], jsonb, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_deposit(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_deposit_vouchers(text, text[], jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_deposit_adjustments(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_deposit_voucher(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_deposit(text) TO authenticated;

-- Make the API pick up the changed functions and columns straight away.
NOTIFY pgrst, 'reload schema';
