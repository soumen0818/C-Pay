BEGIN;

ALTER TABLE public.wallet_binding_challenges
  DROP CONSTRAINT wallet_binding_challenges_mode_check,
  ADD CONSTRAINT wallet_binding_challenges_mode_check CHECK (mode IN ('register', 'replace', 'restore'));

-- The relayer verifies the wallet signature before calling this RPC.
CREATE OR REPLACE FUNCTION public.apply_wallet_binding_proof(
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

  IF p_mode = 'restore' AND NOT EXISTS (
    SELECT 1 FROM public.wallet_bindings
    WHERE auth_user_id = p_auth_user_id AND wallet_address = p_wallet_address
  ) THEN
    RETURN jsonb_build_object('code', 'WALLET_RESTORE_DENIED');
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
    IF p_mode IN ('replace', 'restore') THEN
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

    IF p_mode IN ('replace', 'restore') THEN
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

COMMIT;
