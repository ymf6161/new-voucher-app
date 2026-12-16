/*
  # Terms acceptance, account closure, team invitations

  1. Sign-up names the organisation from the sign-up form, and
     terms: users.terms_version / terms_accepted_at record which version of
     the terms and privacy notice each person agreed to, and when.
     accept_terms(version) records it for the signed-in user; sign-up records
     it from the sign-up form (raw_user_meta_data.terms_version).
  2. Closing an account (UK GDPR right to erasure, subject to the legal duty
     to keep financial records): close_account(account, name) lets an owner
     close their account. Nobody can reach a closed account's data any more;
     the data itself is kept, not deleted, until the retention period ends
     and the operator erases it. accounts.closed_at / closed_by record it.
  3. Team invitations: an owner or admin creates an invitation for an email
     address and gets a one-time link. Only a hash of the secret is stored;
     the link works once, for that email address only, for 7 days.
       create_invitation(account, email, role) -> token (shown once)
       accept_invitation(token)                -> account id
       revoke_invitation(invitation)

  Adds only; nothing is deleted. Safe to run more than once.
*/

-- 1. Terms --------------------------------------------------------------------
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS terms_version text;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

CREATE OR REPLACE FUNCTION public.accept_terms(p_version text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  IF p_version IS NULL OR length(p_version) > 20 THEN
    RAISE EXCEPTION 'Unknown terms version';
  END IF;
  UPDATE users SET terms_version = p_version, terms_accepted_at = now(), updated_at = now()
  WHERE id = auth.uid()::text;
END;
$$;

-- Sign-up also records the terms version ticked on the sign-up form.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  new_account_id uuid;
  account_name text := left(coalesce(nullif(trim(NEW.raw_user_meta_data->>'organisation'), ''),
                                    nullif(split_part(NEW.email, '@', 1), ''), 'My Organisation'), 200);
  terms text := left(nullif(NEW.raw_user_meta_data->>'terms_version', ''), 20);
BEGIN
  INSERT INTO public.users (id, email, role, created_at, updated_at, terms_version, terms_accepted_at)
  VALUES (NEW.id::varchar, NEW.email, 'user', now(), now(), terms, CASE WHEN terms IS NOT NULL THEN now() END)
  ON CONFLICT (id) DO NOTHING;

  -- Someone signing up from an invitation joins that account instead of
  -- getting an empty one of their own (accept_invitation does the joining).
  IF NEW.raw_user_meta_data ? 'invitation' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.accounts (name, slug)
  VALUES (account_name, 'acct-' || replace(NEW.id::text, '-', ''))
  RETURNING id INTO new_account_id;

  INSERT INTO public.account_users (account_id, user_id, role)
  VALUES (new_account_id, NEW.id, 'owner');

  UPDATE public.users SET current_account_id = new_account_id WHERE id = NEW.id::varchar;

  INSERT INTO public.company_settings (account_id, business_name)
  VALUES (new_account_id, account_name);

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 2. Closing an account ----------------------------------------------------------
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS closed_at timestamptz;
ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS closed_by uuid;

-- Membership checks ignore closed accounts, so RLS shuts every table of a
-- closed account at once.
CREATE OR REPLACE FUNCTION public.is_account_member(target uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM account_users au JOIN accounts a ON a.id = au.account_id
    WHERE au.account_id = target AND au.user_id = auth.uid() AND a.closed_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_account_owner(target uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM account_users au JOIN accounts a ON a.id = au.account_id
    WHERE au.account_id = target AND au.user_id = auth.uid() AND au.role = 'owner' AND a.closed_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.is_account_admin(target uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM account_users au JOIN accounts a ON a.id = au.account_id
    WHERE au.account_id = target AND au.user_id = auth.uid() AND au.role IN ('owner', 'admin') AND a.closed_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.close_account(p_account_id uuid, p_confirm_name text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  acct accounts%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT is_account_owner(p_account_id) THEN
    RAISE EXCEPTION 'Only an owner can close the account' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO acct FROM accounts WHERE id = p_account_id FOR UPDATE;
  IF p_confirm_name IS DISTINCT FROM acct.name THEN
    RAISE EXCEPTION 'Type the account name exactly to confirm';
  END IF;
  UPDATE accounts SET closed_at = now(), closed_by = auth.uid(), updated_at = now() WHERE id = p_account_id;
  UPDATE users SET current_account_id = NULL WHERE current_account_id = p_account_id;
END;
$$;

-- 3. Team invitations ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.account_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 320 AND email LIKE '%@%'),
  role text NOT NULL CHECK (role IN ('admin', 'user')),
  token_hash text NOT NULL UNIQUE,
  invited_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_account_invitations_account ON public.account_invitations (account_id);

ALTER TABLE public.account_invitations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins see their account's invitations" ON public.account_invitations;
CREATE POLICY "Admins see their account's invitations" ON public.account_invitations
  FOR SELECT TO authenticated USING (public.is_account_admin(account_id));
REVOKE ALL ON public.account_invitations FROM anon, authenticated;
-- The hash is useless without the secret, but there is no reason to hand it out.
GRANT SELECT (id, account_id, email, role, invited_by, created_at, expires_at, accepted_at, accepted_by, revoked_at)
  ON public.account_invitations TO authenticated;

CREATE OR REPLACE FUNCTION public.vf_token_hash(p_token text)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public
AS $$ SELECT encode(sha256(convert_to(p_token, 'UTF8')), 'hex') $$;
REVOKE ALL ON FUNCTION public.vf_token_hash(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_invitation(p_account_id uuid, p_email text, p_role text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  token text;
  clean_email text := lower(trim(p_email));
BEGIN
  IF auth.uid() IS NULL OR NOT is_account_admin(p_account_id) THEN
    RAISE EXCEPTION 'Only owners and admins can invite people' USING ERRCODE = '42501';
  END IF;
  IF p_role NOT IN ('admin', 'user') THEN
    RAISE EXCEPTION 'Invite someone as an admin or a user';
  END IF;
  IF p_role = 'admin' AND NOT is_account_owner(p_account_id) THEN
    RAISE EXCEPTION 'Only an owner can invite an admin' USING ERRCODE = '42501';
  END IF;
  IF clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address';
  END IF;
  IF (SELECT count(*) FROM account_invitations WHERE account_id = p_account_id AND created_at > now() - interval '1 day') >= 50 THEN
    RAISE EXCEPTION 'Too many invitations today. Try again tomorrow.';
  END IF;
  IF EXISTS (SELECT 1 FROM account_users au JOIN auth.users u ON u.id = au.user_id
             WHERE au.account_id = p_account_id AND lower(u.email) = clean_email) THEN
    RAISE EXCEPTION 'That person is already a member';
  END IF;

  -- Two random UUIDs: 244 random bits, from the core database (no extension).
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  -- A new invitation for the same address replaces any earlier open one.
  UPDATE account_invitations SET revoked_at = now()
  WHERE account_id = p_account_id AND email = clean_email AND accepted_at IS NULL AND revoked_at IS NULL;
  INSERT INTO account_invitations (account_id, email, role, token_hash, invited_by)
  VALUES (p_account_id, clean_email, p_role, vf_token_hash(token), auth.uid());
  RETURN token;
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_invitation(p_token text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  inv account_invitations%ROWTYPE;
  my_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO inv FROM account_invitations WHERE token_hash = vf_token_hash(coalesce(p_token, '')) FOR UPDATE;
  -- One message for every kind of bad link, so links can't be probed.
  IF NOT FOUND OR inv.accepted_at IS NOT NULL OR inv.revoked_at IS NOT NULL OR inv.expires_at < now()
     OR EXISTS (SELECT 1 FROM accounts WHERE id = inv.account_id AND closed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'This invitation link is not valid any more. Ask for a new one.' USING ERRCODE = '42501';
  END IF;
  SELECT lower(email) INTO my_email FROM auth.users WHERE id = auth.uid();
  IF my_email IS DISTINCT FROM inv.email THEN
    RAISE EXCEPTION 'This invitation is for %. Sign in with that email address.', inv.email USING ERRCODE = '42501';
  END IF;

  INSERT INTO account_users (account_id, user_id, role)
  VALUES (inv.account_id, auth.uid(), inv.role)
  ON CONFLICT (account_id, user_id) DO NOTHING;
  UPDATE account_invitations SET accepted_at = now(), accepted_by = auth.uid() WHERE id = inv.id;
  UPDATE users SET current_account_id = inv.account_id WHERE id = auth.uid()::text;
  RETURN inv.account_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_invitation(p_invitation_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  inv account_invitations%ROWTYPE;
BEGIN
  SELECT * INTO inv FROM account_invitations WHERE id = p_invitation_id FOR UPDATE;
  IF NOT FOUND OR auth.uid() IS NULL OR NOT is_account_admin(inv.account_id) THEN
    RAISE EXCEPTION 'Not found or not allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE account_invitations SET revoked_at = coalesce(revoked_at, now()) WHERE id = inv.id AND accepted_at IS NULL;
END;
$$;

-- A person with no organisation (e.g. their invitation expired before they
-- used it) can start their own. Capped to stop mass account creation.
CREATE OR REPLACE FUNCTION public.create_account(p_name text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  new_id uuid;
  clean_name text := trim(coalesce(p_name, ''));
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;
  IF length(clean_name) NOT BETWEEN 2 AND 200 THEN
    RAISE EXCEPTION 'Give the organisation a name (2 to 200 characters)';
  END IF;
  IF (SELECT count(*) FROM account_users au JOIN accounts a ON a.id = au.account_id
      WHERE au.user_id = auth.uid() AND au.role = 'owner' AND a.closed_at IS NULL) >= 5 THEN
    RAISE EXCEPTION 'You already own 5 organisations';
  END IF;
  INSERT INTO accounts (name, slug) VALUES (clean_name, 'acct-' || replace(gen_random_uuid()::text, '-', ''))
  RETURNING id INTO new_id;
  INSERT INTO account_users (account_id, user_id, role) VALUES (new_id, auth.uid(), 'owner');
  INSERT INTO company_settings (account_id, business_name) VALUES (new_id, clean_name);
  UPDATE users SET current_account_id = new_id WHERE id = auth.uid()::text;
  RETURN new_id;
END;
$$;

-- 4. Permissions -----------------------------------------------------------------
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['accept_terms(text)', 'close_account(uuid, text)', 'create_invitation(uuid, text, text)',
                           'accept_invitation(text)', 'revoke_invitation(uuid)', 'create_account(text)']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
