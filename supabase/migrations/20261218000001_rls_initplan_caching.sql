-- Migration: 20261218000001_rls_initplan_caching.sql
-- Issue: #299 — Wrap RLS auth/helper function calls in scalar subselects so
-- PostgreSQL evaluates them once per query (InitPlan) instead of per row.
--
-- Replay safe and idempotent.

BEGIN;

-- 1. transactions RLS policies
DROP POLICY IF EXISTS "transactions_select_participant" ON transactions;
CREATE POLICY "transactions_select_participant" ON transactions
  FOR SELECT
  USING (
    (SELECT auth.uid()) IS NOT NULL AND (
      from_address = (SELECT current_wallet_address())
      OR to_address = (SELECT current_wallet_address())
    )
  );

DROP POLICY IF EXISTS "transactions_service_all" ON transactions;
CREATE POLICY "transactions_service_all" ON transactions
  FOR ALL
  USING (((SELECT auth.jwt()) ->> 'role') = 'service_role')
  WITH CHECK (((SELECT auth.jwt()) ->> 'role') = 'service_role');

-- 2. users RLS policies
DROP POLICY IF EXISTS "users_select_own" ON users;
CREATE POLICY "users_select_own" ON users
  FOR SELECT
  USING ((SELECT auth.uid()) IS NOT NULL AND auth_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "users_insert_own" ON users;
CREATE POLICY "users_insert_own" ON users
  FOR INSERT
  WITH CHECK (
    (SELECT auth.uid()) IS NOT NULL
    AND (auth_user_id IS NULL OR auth_user_id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "users_update_own" ON users;
CREATE POLICY "users_update_own" ON users
  FOR UPDATE
  USING ((SELECT auth.uid()) IS NOT NULL AND auth_user_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND auth_user_id = (SELECT auth.uid()));

-- 3. wallet_bindings RLS policy
DROP POLICY IF EXISTS "wallet_bindings_select_own" ON wallet_bindings;
CREATE POLICY "wallet_bindings_select_own" ON wallet_bindings
  FOR SELECT
  USING ((SELECT auth.uid()) IS NOT NULL AND auth_user_id = (SELECT auth.uid()));

-- 4. wallet_backups RLS policies
DROP POLICY IF EXISTS "wallet_backups_select_own" ON wallet_backups;
CREATE POLICY "wallet_backups_select_own" ON wallet_backups
  FOR SELECT
  USING ((SELECT auth.uid()) IS NOT NULL AND auth_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "wallet_backups_insert_own" ON wallet_backups;
CREATE POLICY "wallet_backups_insert_own" ON wallet_backups
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND auth_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "wallet_backups_update_own" ON wallet_backups;
CREATE POLICY "wallet_backups_update_own" ON wallet_backups
  FOR UPDATE
  USING ((SELECT auth.uid()) IS NOT NULL AND auth_user_id = (SELECT auth.uid()))
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND auth_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "wallet_backups_delete_own" ON wallet_backups;
CREATE POLICY "wallet_backups_delete_own" ON wallet_backups
  FOR DELETE
  USING ((SELECT auth.uid()) IS NOT NULL AND auth_user_id = (SELECT auth.uid()));

-- 5. service-only tables RLS policies
DROP POLICY IF EXISTS "payment_records_service_all" ON payment_records;
CREATE POLICY "payment_records_service_all" ON payment_records
  FOR ALL
  USING (((SELECT auth.jwt()) ->> 'role') = 'service_role')
  WITH CHECK (((SELECT auth.jwt()) ->> 'role') = 'service_role');

DROP POLICY IF EXISTS "ingest_state_service_all" ON ingest_state;
CREATE POLICY "ingest_state_service_all" ON ingest_state
  FOR ALL
  USING (((SELECT auth.jwt()) ->> 'role') = 'service_role')
  WITH CHECK (((SELECT auth.jwt()) ->> 'role') = 'service_role');

COMMIT;
