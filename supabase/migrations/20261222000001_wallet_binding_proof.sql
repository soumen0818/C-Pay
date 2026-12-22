BEGIN;

DROP FUNCTION public.replace_own_wallet_binding(TEXT);

REVOKE ALL ON public.wallet_bindings FROM service_role;
GRANT SELECT ON public.wallet_bindings TO service_role;

CREATE TABLE public.wallet_binding_challenges (
  auth_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  challenge_id UUID NOT NULL,
  wallet_address TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('register', 'replace')),
  expires_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE public.wallet_binding_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wallet_binding_challenges FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wallet_binding_challenges TO service_role;

CREATE OR REPLACE FUNCTION public.assign_user_cpay_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.wallet_address IS DISTINCT FROM OLD.wallet_address AND (
      NOT EXISTS (
        SELECT 1 FROM public.wallet_bindings
        WHERE auth_user_id = OLD.auth_user_id AND wallet_address = NEW.wallet_address AND is_active
      ) OR EXISTS (
        SELECT 1 FROM public.wallet_bindings
        WHERE auth_user_id = OLD.auth_user_id AND wallet_address = OLD.wallet_address AND is_active
      )
    ) THEN
      RAISE EXCEPTION 'A user wallet address cannot be changed' USING ERRCODE = 'P0001';
    END IF;

    IF NEW.cpay_id IS DISTINCT FROM OLD.cpay_id THEN
      RAISE EXCEPTION 'A C-Pay ID cannot be changed once assigned' USING ERRCODE = 'P0001';
    END IF;
  ELSE
    NEW.cpay_id := public.allocate_cpay_id();
  END IF;
  RETURN NEW;
END;
$$;

-- The relayer verifies the wallet signature before calling this RPC.
CREATE FUNCTION public.apply_wallet_binding_proof(
  p_auth_user_id UUID,
  p_wallet_address TEXT,
  p_mode TEXT,
  p_challenge_id UUID,
  p_max_accounts INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_released TEXT[] := '{}';
  v_changed BOOLEAN;
BEGIN
  -- Share the profile RPC's lock so profile creation and wallet changes serialize.
  PERFORM pg_advisory_xact_lock(hashtext('upsert_own_profile:' || p_auth_user_id::TEXT));

  DELETE FROM public.wallet_binding_challenges
  WHERE auth_user_id = p_auth_user_id
    AND challenge_id = p_challenge_id
    AND wallet_address = p_wallet_address
    AND mode = p_mode
    AND expires_at > clock_timestamp();
  IF NOT FOUND THEN
    RETURN jsonb_build_object('code', 'WALLET_CHALLENGE_INVALID');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.wallet_bindings
    WHERE wallet_address = p_wallet_address AND is_active AND auth_user_id <> p_auth_user_id
  ) THEN
    RETURN jsonb_build_object('code', 'WALLET_OWNERSHIP_DENIED');
  END IF;

  IF p_mode = 'register'
    AND NOT EXISTS (
      SELECT 1 FROM public.wallet_bindings
      WHERE auth_user_id = p_auth_user_id AND wallet_address = p_wallet_address AND is_active
    )
    AND (
      SELECT count(*) FROM public.wallet_bindings
      WHERE auth_user_id = p_auth_user_id AND is_active
    ) >= p_max_accounts THEN
    RETURN jsonb_build_object('code', 'SPONSORSHIP_LIMIT_EXCEEDED');
  END IF;

  BEGIN
    IF p_mode = 'replace' THEN
      PERFORM 1 FROM public.users WHERE auth_user_id = p_auth_user_id FOR UPDATE;
      IF NOT FOUND THEN
        RETURN jsonb_build_object('code', 'WALLET_PROFILE_REQUIRED');
      END IF;

      WITH released AS (
        UPDATE public.wallet_bindings
        SET is_active = FALSE
        WHERE auth_user_id = p_auth_user_id AND is_active AND wallet_address <> p_wallet_address
        RETURNING wallet_address
      )
      SELECT COALESCE(array_agg(wallet_address), '{}') INTO v_released FROM released;
    END IF;

    INSERT INTO public.wallet_bindings (auth_user_id, wallet_address, is_active)
    VALUES (p_auth_user_id, p_wallet_address, TRUE)
    ON CONFLICT (auth_user_id, wallet_address)
    DO UPDATE SET is_active = TRUE WHERE NOT wallet_bindings.is_active;
    v_changed := FOUND;

    IF p_mode = 'replace' THEN
      UPDATE public.users
      SET wallet_address = p_wallet_address
      WHERE auth_user_id = p_auth_user_id AND wallet_address <> p_wallet_address;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    -- Roll back the profile and binding updates if another user won the wallet.
    RETURN jsonb_build_object('code', 'WALLET_OWNERSHIP_DENIED');
  END;

  RETURN jsonb_build_object('code', 'BOUND', 'changed', v_changed, 'releasedWallets', v_released);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_wallet_binding_proof(UUID, TEXT, TEXT, UUID, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_wallet_binding_proof(UUID, TEXT, TEXT, UUID, INTEGER)
  TO service_role;

COMMIT;
