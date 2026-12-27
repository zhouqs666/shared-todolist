-- ============================================================
-- 仅测试库：「你们的花」测试重置 RPC（2026-12-15，3.10.14；2026-12-24 去共享金点）
--
-- ⚠️ 本文件位于 supabase/test-only/，**不要应用到生产项目**，也不要移进 supabase/ 根目录
--    （根目录 *.sql 会被 app-e2e/scripts/check-test-schema.mjs 当作生产契约解析）。
--    apply-sql.mjs 只允许显式 --project test；写生产需要 --project prod --confirm <文件名>，
--    本文件不在任何发布/迁移路径里。
--
-- 作用：把养花状态重置为可反复测试的起点，并补足足以支撑两朵花开放的水肥：
--   · bloom_state   → phase='planted', species='rose', nutrients=0, overflow=0, fed=false,
--                     care_events='[]'（照料事件轮播不伪造历史）
--   · bloom_book    → 仅保留玫瑰一行（解锁时间=now，未入谱、次数 0）
--   · bloom_wallet  → water=60, fertilizer=60（60 水滴 = 2 朵花；60 化肥 = 6 朵花）
--   · bloom_gifts   → 全清（花礼每日 1 朵 / 对方未拆不可叠送 / 已收小标，残留会让每日限制测不出来）
--   · bloom_visitor_arrivals → 全清（到达日志仅测试库清理；生产只增不删；reset-test-db 也会按显式 day 清）
--   · bloom_ledger  → **刻意保留**：每日登录 / 待办入账的幂等与每日上限账本不被重置破坏
--                     （因此重置后再登录也不会白送 +1 水滴，余额稳定在 60/60）
--   · 返回 bloom_get_state() 同构快照（wallet / state(含 careEvents) / book / lockedCount / gift）
--     + ok/reset/supply 字段（2026-12-24 起复用 bloom_get_state，避免字段漂移）
--
-- 安全：SECURITY DEFINER + auth.uid() 非空校验；REVOKE PUBLIC/anon 后只授予
--       authenticated / service_role（与 supabase/migration-bloom-gameplay.sql 的 6 个 RPC 同规）。
--
-- 幂等：CREATE OR REPLACE / ON CONFLICT，可重复执行两遍（apply-sql 自动自证）。
-- 执行（仅测试库）：
--   node scripts/apply-sql.mjs supabase/test-only/bloom-test-reset.sql --project test --apply
-- ============================================================

CREATE OR REPLACE FUNCTION bloom_test_reset()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := now();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  -- 懒初始化（测试库归零后第一次调用也能直接重置）
  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;
  PERFORM 1 FROM bloom_state WHERE id = 1 FOR UPDATE;

  UPDATE bloom_wallet
    SET water = 60,
        fertilizer = 60,
        updated_at = v_now
    WHERE id = 1;

  UPDATE bloom_state
    SET phase = 'planted',
        species = 'rose',
        nutrients = 0,
        overflow = 0,
        fed = false,
        care_events = '[]'::jsonb,
        visitor_day = NULL,
        visitor_kind = NULL,
        visitor_arrived_at = NULL,
        visitor_released_at = NULL,
        visitor_released_by = NULL,
        visitor_month = NULL,
        visitor_month_count = 0,
        updated_at = v_now
    WHERE id = 1;

  -- 花谱只留初始玫瑰（已解锁、未入谱、0 次）
  DELETE FROM bloom_book WHERE species <> 'rose';
  UPDATE bloom_book
    SET unlocked_at = v_now,
        first_bloom_at = NULL,
        last_bloom_at = NULL,
        bloom_count = 0
    WHERE species = 'rose';
  IF NOT FOUND THEN
    INSERT INTO bloom_book (species, unlocked_at) VALUES ('rose', v_now);
  END IF;

  -- 花礼全清（未拆可叠送唯一索引 / 每日 1 朵限制 / 花谱「X 送的」小标都要可反复验证）
  -- 注意：测试库启用了 safeupdate，DELETE 必须带 WHERE（无 WHERE 会 21000 拒绝）
  DELETE FROM bloom_gifts WHERE id IS NOT NULL;

  -- 来访到达日志全清（测试重置只服务于可反复测试；生产只增不删）
  DELETE FROM bloom_visitor_arrivals WHERE day IS NOT NULL;

  -- 快照统一复用 bloom_get_state()（含 careEvents / gift），避免两处字段漂移
  RETURN bloom_get_state() || jsonb_build_object(
    'ok', true,
    'reset', true,
    'supply', jsonb_build_object('water', 60, 'fertilizer', 60));
END;
$$;

REVOKE ALL ON FUNCTION bloom_test_reset() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bloom_test_reset() TO authenticated, service_role;

-- 验证（可选）：
-- SELECT bloom_test_reset();
