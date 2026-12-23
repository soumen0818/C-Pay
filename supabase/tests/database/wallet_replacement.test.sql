BEGIN;

SELECT plan(15);

INSERT INTO auth.users (id, email) VALUES
  ('23300000-0000-4000-8000-000000000001', 'wallet-a@example.test'),
  ('23300000-0000-4000-8000-000000000002', 'wallet-b@example.test');

INSERT INTO public.users (auth_user_id, wallet_address)
VALUES ('23300000-0000-4000-8000-000000000001', 'wallet-a');

INSERT INTO public.wallet_bindings (auth_user_id, wallet_address, is_active) VALUES
  ('23300000-0000-4000-8000-000000000001', 'wallet-a', TRUE),
  ('23300000-0000-4000-8000-000000000001', 'wallet-c', FALSE),
  ('23300000-0000-4000-8000-000000000002', 'wallet-c', TRUE);

CREATE TEMP TABLE old_profile AS
SELECT u.cpay_id, b.id AS binding_id FROM public.users u
JOIN public.wallet_bindings b USING (auth_user_id, wallet_address);

SELECT ok(to_regprocedure('public.replace_own_wallet_binding(text)') IS NULL,
  'the old client replacement RPC is removed');
SELECT ok(NOT has_function_privilege('authenticated',
  'public.apply_wallet_binding_proof(uuid,text,text,uuid,integer)', 'EXECUTE'),
  'authenticated clients cannot redeem challenges through the database');

SELECT ok(NOT has_column_privilege('authenticated', 'public.users', 'wallet_address', 'UPDATE'),
  'clients cannot directly update the wallet');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$UPDATE public.users SET wallet_address = 'wallet-b' WHERE wallet_address = 'wallet-a'$$,
  '42501', NULL, 'direct wallet changes are rejected');
RESET ROLE;

SET LOCAL ROLE service_role;

INSERT INTO public.wallet_binding_challenges VALUES
  ('23300000-0000-4000-8000-000000000001', '23300000-0000-4000-8000-000000000011',
   'wallet-b', 'replace', clock_timestamp() + INTERVAL '5 minutes');

SELECT is(public.apply_wallet_binding_proof(
  '23300000-0000-4000-8000-000000000001', 'wallet-b', 'replace',
  '23300000-0000-4000-8000-000000000011', 5)->>'code', 'BOUND',
  'the relayer can replace a wallet with a live challenge');
SELECT is(public.apply_wallet_binding_proof(
  '23300000-0000-4000-8000-000000000001', 'wallet-b', 'replace',
  '23300000-0000-4000-8000-000000000011', 5)->>'code', 'WALLET_CHALLENGE_INVALID',
  'the consumed challenge cannot be replayed');

RESET ROLE;

SELECT is((SELECT cpay_id FROM public.users WHERE wallet_address = 'wallet-b'),
  (SELECT cpay_id FROM old_profile), 'replacement moves the same C-Pay ID to the new wallet');
SELECT is((SELECT is_active FROM public.wallet_bindings WHERE wallet_address = 'wallet-a'),
  FALSE, 'replacement deactivates the old binding');

SET LOCAL ROLE service_role;

INSERT INTO public.wallet_binding_challenges VALUES
  ('23300000-0000-4000-8000-000000000001', '23300000-0000-4000-8000-000000000012',
   'wallet-a', 'restore', clock_timestamp() - INTERVAL '1 second');
SELECT is(public.apply_wallet_binding_proof(
  '23300000-0000-4000-8000-000000000001', 'wallet-a', 'restore',
  '23300000-0000-4000-8000-000000000012', 1)->>'code', 'WALLET_CHALLENGE_INVALID',
  'the database rejects an expired challenge');

UPDATE public.wallet_binding_challenges SET challenge_id = '23300000-0000-4000-8000-000000000013',
  expires_at = clock_timestamp() + INTERVAL '5 minutes';
SELECT is(public.apply_wallet_binding_proof(
  '23300000-0000-4000-8000-000000000002', 'wallet-a', 'restore',
  '23300000-0000-4000-8000-000000000013', 1)->>'code', 'WALLET_CHALLENGE_INVALID',
  'a challenge only works for the user it was issued to');
SELECT is(public.apply_wallet_binding_proof(
  '23300000-0000-4000-8000-000000000001', 'wallet-a', 'restore',
  '23300000-0000-4000-8000-000000000013', 1)->>'code', 'BOUND',
  'the user can return to their earlier wallet at the active-wallet limit');

INSERT INTO public.wallet_binding_challenges VALUES
  ('23300000-0000-4000-8000-000000000001', '23300000-0000-4000-8000-000000000014',
   'wallet-c', 'restore', clock_timestamp() + INTERVAL '5 minutes');
SELECT is(public.apply_wallet_binding_proof(
  '23300000-0000-4000-8000-000000000001', 'wallet-c', 'restore',
  '23300000-0000-4000-8000-000000000014', 1)->>'code', 'WALLET_OWNERSHIP_DENIED',
  'a historical binding cannot take over another user’s active binding');

RESET ROLE;

SELECT is((SELECT id FROM public.wallet_bindings WHERE wallet_address = 'wallet-a' AND is_active),
  (SELECT binding_id FROM old_profile), 'restore reactivates the original binding row');
SELECT is((SELECT cpay_id FROM public.users WHERE wallet_address = 'wallet-a'),
  (SELECT cpay_id FROM old_profile), 'restore moves the same C-Pay ID back to the earlier wallet');
SELECT is((SELECT auth_user_id FROM public.wallet_bindings WHERE wallet_address = 'wallet-c' AND is_active),
  '23300000-0000-4000-8000-000000000002'::UUID, 'the other owner remains active');

SELECT * FROM finish();
ROLLBACK;
