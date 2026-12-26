-- ============================================================
-- 仅测试库：「你们的花」来访者测试置位 RPC（2026-12-26）
--
-- ⚠️ 本文件位于 supabase/test-only/，**不要应用到生产项目**，也不要移进 supabase/ 根目录
--    （根目录 *.sql 会被 app-e2e/scripts/check-test-schema.mjs 当作生产契约解析）。
--    apply-sql.mjs 只允许显式 --project test；写生产需要 --project prod --confirm <文件名>，
--    本文件不在任何发布/迁移路径里。
--
-- 作用：E2E 需要可控的「今日来访状态」，不能靠当天随机骰（35%–51% / 月度保底封顶）。
--   bloom_visitor_test_set(p_kind, p_released_by, p_released_at, p_month_count)
--     · 把 visitor_day 置为今天（Asia/Shanghai 自然日）→ bloom_get_state 的懒评估看到
--       visitor_day = 今天 就不再掷骰，状态完全由测试决定
--     · p_kind：
--         'butterfly' | 'firefly' | 'sparrow' → 今日在场（present=true）
--         NULL → 今日无访客（present=false，且不会随机到达）
--     · p_released_at / p_released_by：模拟已放走与余温（需传真实用户 UUID，外键 auth.users）
--     · p_month_count：月度已来次数（验证封顶 15 等展示/查询；不显示在界面）
--   · 返回 bloom_get_state() 同构快照 + ok
--   · 仅测试库 + SECURITY DEFINER + auth.uid() 非空校验；REVOKE PUBLIC/anon 后只授予
--     authenticated / service_role（与其它 bloom_* RPC 同规）。
--
-- 幂等：CREATE OR REPLACE，可重复执行两遍（apply-sql 自动自证）。
-- 执行（仅测试库）：
--   node scripts/apply-sql.mjs supabase/test-only/bloom-visitor-test.sql --project test --apply
-- ============================================================

CREATE OR REPLACE FUNCTION bloom_visitor_test_set(
  p_kind TEXT DEFAULT NULL,
  p_released_by UUID DEFAULT NULL,
  p_released_at TIMESTAMPTZ DEFAULT NULL,
  p_month_count INT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := now();
  v_local TIMESTAMP := (now() AT TIME ZONE 'Asia/Shanghai');
  v_day DATE := v_local::date;
  v_month DATE := date_trunc('month', v_local::date)::date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_kind IS NOT NULL AND p_kind NOT IN ('butterfly', 'firefly', 'sparrow') THEN
    RAISE EXCEPTION 'invalid visitor kind: %', p_kind USING ERRCODE = '22023';
  END IF;

  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;
  PERFORM 1 FROM bloom_state WHERE id = 1 FOR UPDATE;

  UPDATE bloom_state
    SET visitor_day = v_day,
        visitor_kind = p_kind,
        visitor_arrived_at = CASE WHEN p_kind IS NOT NULL THEN v_now ELSE NULL END,
        visitor_released_at = p_released_at,
        visitor_released_by = CASE WHEN p_released_at IS NOT NULL THEN p_released_by ELSE NULL END,
        visitor_month = v_month,
        visitor_month_count = GREATEST(COALESCE(p_month_count, 0), 0),
        updated_at = v_now
    WHERE id = 1;

  RETURN bloom_get_state() || jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION bloom_visitor_test_set(TEXT, UUID, TIMESTAMPTZ, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bloom_visitor_test_set(TEXT, UUID, TIMESTAMPTZ, INT) TO authenticated, service_role;

-- 验证（可选）：
-- SELECT bloom_visitor_test_set('butterfly', NULL, NULL, 0);
-- SELECT bloom_visitor_test_set(NULL, NULL, NULL, 0);
