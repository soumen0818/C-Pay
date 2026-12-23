BEGIN;
-- Disable replacement without restoring the unauthenticated ownership path.
DROP FUNCTION IF EXISTS public.replace_own_wallet_binding(text);
DO $$
BEGIN
  IF to_regprocedure('public.apply_wallet_binding_proof(uuid,text,text,uuid,integer)') IS NOT NULL THEN
    ALTER TABLE public.wallet_binding_challenges DROP CONSTRAINT wallet_binding_challenges_mode_check;
    DELETE FROM public.wallet_binding_challenges WHERE mode IN ('replace', 'restore');
    ALTER TABLE public.wallet_binding_challenges ADD CONSTRAINT wallet_binding_challenges_mode_check
      CHECK (mode = 'register');
  END IF;
END;
$$;
COMMIT;
