/*
  # Insider hardening: no hard deletes, sane values, and an audit trail

  Found by supabase/tests/attack: a member of an account (any role) could,
  by calling the API directly,
    - permanently delete voucher companies, names (donors), references,
      banks and business settings, although the app only archives them;
    - record vouchers with negative amounts, zero quantities or megabytes of
      text;
    - change or delete records with no record of who did it.

  1. Master data can no longer be deleted through the API, only archived
     (is_archived), which is all the app does. Vouchers that are not yet
     posted can still be deleted, as before; that is now logged.
  2. CHECK constraints: amounts above zero, whole quantities of 1 or more,
     length limits on every free-text field, and the business logo must be
     an image data URL. Added NOT VALID: they apply to new and changed rows
     and never touch rows already in the database.
  3. audit_log: one row per insert, update or delete on the app's tables,
     with who did it, when, and what changed. Owners and admins can read
     their account's log. Nobody can change or delete it through the API.

  Nothing is deleted or rewritten. Safe to run more than once.
*/

-- 1. Archive, don't delete ----------------------------------------------------
REVOKE DELETE ON public.voucher_companies, public.names, public."references", public.banks,
                 public.company_settings, public.accounts FROM anon, authenticated;

-- 2. Sane values ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION pg_temp.add_check(tbl text, name text, expr text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = name AND conrelid = format('public.%I', tbl)::regclass) THEN
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%s) NOT VALID', tbl, name, expr);
  END IF;
END $$;

SELECT pg_temp.add_check('vouchers', 'vouchers_amount_positive', 'amount > 0 AND amount < 1000000');
SELECT pg_temp.add_check('vouchers', 'vouchers_quantity_positive', 'quantity BETWEEN 1 AND 100000');
SELECT pg_temp.add_check('vouchers', 'vouchers_text_lengths',
  'length(coalesce(notes, '''')) <= 2000 AND length(coalesce(voucher_number, '''')) <= 100
   AND length(coalesce(account_number, '''')) <= 100 AND length(type) <= 20');
SELECT pg_temp.add_check('batches', 'batches_text_lengths',
  'length(reference) <= 100 AND length(coalesce(notes, '''')) <= 2000');
SELECT pg_temp.add_check('deposits', 'deposits_amounts_sane',
  'amount_banked >= 0 AND amount_banked < 100000000 AND coalesce(abs(adjustment_amount), 0) < 100000000');
SELECT pg_temp.add_check('deposits', 'deposits_text_lengths',
  'length(coalesce(reference, '''')) <= 100 AND length(coalesce(notes, '''')) <= 2000
   AND length(coalesce(adjustment_reason, '''')) <= 500');
SELECT pg_temp.add_check('voucher_companies', 'voucher_companies_text_lengths',
  'length(name) <= 200 AND length(coalesce(address, '''')) <= 500 AND length(coalesce(city, '''')) <= 100
   AND length(coalesce(postcode, '''')) <= 20 AND length(coalesce(phone, '''')) <= 50 AND length(coalesce(email, '''')) <= 320');
SELECT pg_temp.add_check('names', 'names_text_lengths',
  'length(name) <= 200 AND length(coalesce(address, '''')) <= 500 AND length(coalesce(phone, '''')) <= 50
   AND length(coalesce(email, '''')) <= 320');
SELECT pg_temp.add_check('references', 'references_text_lengths',
  'length(reference) <= 200 AND length(coalesce(notes, '''')) <= 2000 AND length(coalesce(contact, '''')) <= 200');
SELECT pg_temp.add_check('banks', 'banks_text_lengths',
  'length(name) <= 200 AND length(coalesce(account_number, '''')) <= 50 AND length(coalesce(sort_code, '''')) <= 20');
SELECT pg_temp.add_check('company_settings', 'company_settings_text_lengths',
  'length(business_name) <= 200 AND length(coalesce(address, '''')) <= 500 AND length(coalesce(city, '''')) <= 100
   AND length(coalesce(postcode, '''')) <= 20 AND length(coalesce(phone, '''')) <= 50 AND length(coalesce(email, '''')) <= 320
   AND length(coalesce(charity_number, '''')) <= 50');
-- The logo is shown in every member's browser and printed on remittances: only
-- an embedded image, never a link to somebody else's server.
SELECT pg_temp.add_check('company_settings', 'company_settings_logo_is_image',
  'logo_url IS NULL OR (logo_url ~ ''^data:image/(png|jpeg|gif|webp);base64,'' AND length(logo_url) <= 7000000)');
SELECT pg_temp.add_check('accounts', 'accounts_name_length', 'length(name) <= 200');

-- 3. Audit trail ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_log (
  id bigserial PRIMARY KEY,
  account_id uuid NOT NULL,
  table_name text NOT NULL,
  record_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('insert', 'update', 'delete')),
  actor_id uuid,              -- the signed-in user; null for system changes
  changed_at timestamptz NOT NULL DEFAULT now(),
  old_values jsonb,           -- update: changed fields only; delete: the whole row
  new_values jsonb            -- insert: the whole row; update: changed fields only
);
CREATE INDEX IF NOT EXISTS idx_audit_log_account_time ON public.audit_log (account_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_record ON public.audit_log (table_name, record_id);

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read their account's log" ON public.audit_log;
CREATE POLICY "Admins read their account's log" ON public.audit_log
  FOR SELECT TO authenticated USING (public.is_account_admin(account_id));
REVOKE ALL ON public.audit_log FROM anon, authenticated;
GRANT SELECT ON public.audit_log TO authenticated;
REVOKE ALL ON SEQUENCE public.audit_log_id_seq FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.vf_audit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  old_row jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
  new_row jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
  row_data jsonb := coalesce(new_row, old_row);
  old_diff jsonb;
  new_diff jsonb;
BEGIN
  -- Images are kept out of the log; it records that the logo changed.
  IF old_row ? 'logo_url' THEN old_row := old_row || jsonb_build_object('logo_url', CASE WHEN old_row->>'logo_url' IS NULL THEN NULL ELSE '(image)' END); END IF;
  IF new_row ? 'logo_url' THEN new_row := new_row || jsonb_build_object('logo_url', CASE WHEN new_row->>'logo_url' IS NULL THEN NULL ELSE '(image)' END); END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(key, old_row->key), jsonb_object_agg(key, value)
      INTO old_diff, new_diff
    FROM jsonb_each(new_row)
    WHERE new_row->key IS DISTINCT FROM old_row->key;
    IF new_diff IS NULL THEN
      RETURN NULL;  -- nothing changed
    END IF;
  END IF;

  INSERT INTO audit_log (account_id, table_name, record_id, action, actor_id, old_values, new_values)
  VALUES (
    (row_data->>'account_id')::uuid,
    TG_TABLE_NAME,
    coalesce(row_data->>'id', row_data->>'user_id'),
    lower(TG_OP),
    auth.uid(),
    CASE TG_OP WHEN 'UPDATE' THEN old_diff WHEN 'DELETE' THEN old_row END,
    CASE TG_OP WHEN 'UPDATE' THEN new_diff WHEN 'INSERT' THEN new_row END
  );
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.vf_audit() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['vouchers', 'batches', 'deposits', 'voucher_companies', 'names', 'references',
                           'banks', 'company_settings', 'account_users']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS vf_audit ON public.%I', t);
    EXECUTE format('CREATE TRIGGER vf_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I
                      FOR EACH ROW EXECUTE FUNCTION public.vf_audit()', t);
  END LOOP;
END $$;
