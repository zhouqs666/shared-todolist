-- ============================================================
-- 仅测试库：「你们的花」测试重置 RPC（2026-12-15，3.10.14）
--
-- ⚠️ 本文件位于 supabase/test-only/，**不要应用到生产项目**，也不要移进 supabase/ 根目录
--    （根目录 *.sql 会被 app-e2e/scripts/check-test-schema.mjs 当作生产契约解析）。
--    apply-sql.mjs 只允许显式 --project test；写生产需要 --project prod --confirm <文件名>，
--    本文件不在任何发布/迁移路径里。
--
-- 作用：把养花状态重置为可反复测试的起点，并补足足以支撑两朵花开放的水肥：
--   · bloom_state   → phase='planted', species='rose', nutrients=0, overflow=0, fed=false
--   · bloom_book    → 仅保留玫瑰一行（解锁时间=book_seen_at，未入谱、次数 0）
--   · bloom_wallet  → water=60, fertilizer=60（60 水滴 = 2 朵花；60 化肥 = 6 朵花），
--                      book_seen_at=now()（无新解锁金点）
--   · bloom_ledger  → **刻意保留**：每日登录 / 待办入账的幂等与每日上限账本不被重置破坏
--                     （因此重置后再登录也不会白送 +1 水滴，余额稳定在 60/60）
--   · 返回与 bloom_get_state 同构的快照 + ok/reset/supply 字段
--
-- 安全：SECURITY DEFINER + auth.uid() 非空校验；REVOKE PUBLIC/anon 后只授予
--       authenticated / service_role（与 supabase/migration-bloom-gameplay.sql 的 8 个 RPC 同规）。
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
  v_result JSONB;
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
        book_seen_at = v_now,
        updated_at = v_now
    WHERE id = 1;

  UPDATE bloom_state
    SET phase = 'planted',
        species = 'rose',
        nutrients = 0,
        overflow = 0,
        fed = false,
        updated_at = v_now
    WHERE id = 1;

  -- 花谱只留初始玫瑰（已解锁、未入谱、0 次；unlocked_at = book_seen_at ⇒ newUnlock=false）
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

  SELECT jsonb_build_object(
    'wallet', jsonb_build_object('water', w.water, 'fertilizer', w.fertilizer),
    'state', jsonb_build_object(
      'phase', st.phase, 'species', st.species, 'nutrients', st.nutrients,
      'overflow', st.overflow, 'fed', st.fed),
    'book', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'species', b.species,
        'unlockedAt', b.unlocked_at,
        'firstBloomAt', b.first_bloom_at,
        'lastBloomAt', b.last_bloom_at,
        'bloomCount', b.bloom_count,
        'status', CASE
          WHEN b.bloom_count > 0 THEN 'bloomed'
          WHEN st.phase = 'planted' AND st.species = b.species AND st.fed THEN 'growing'
          ELSE 'waiting' END
      ) ORDER BY b.unlocked_at ASC, b.species ASC)
      FROM bloom_book b
    ), '[]'::jsonb),
    'newUnlock', EXISTS (SELECT 1 FROM bloom_book b WHERE b.unlocked_at > w.book_seen_at),
    'lockedCount', (SELECT count(*)::int FROM bloom_species sp
                    WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key))
  ) INTO v_result
  FROM bloom_wallet w, bloom_state st
  WHERE w.id = 1 AND st.id = 1;

  RETURN v_result || jsonb_build_object(
    'ok', true,
    'reset', true,
    'supply', jsonb_build_object('water', 60, 'fertilizer', 60));
END;
$$;

REVOKE ALL ON FUNCTION bloom_test_reset() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bloom_test_reset() TO authenticated, service_role;

-- 验证（可选）：
-- SELECT bloom_test_reset();
