-- ============================================================
-- 迁移：花房来访到达日志（服务端判定到达时落库，供使用分析统计）
-- 接在 supabase/migration-bloom-visitors.sql 之后（2026-12-27）
--
-- 背景：
--   来访者玩法是「服务端懒评估」——只有客户端调用 bloom_get_state()
--   （登录/回前台/打开花房/操作花房等会刷新状态）时，才按当日骰面与
--   月度保底封顶判断今天是否来客。bloom_state 只保存最近一位访客，
--   无法回答「蝴蝶/萤火虫/寒雀累计到底来了多少次、哪个月来了几次」。
--
-- 口径（唯一权威，避免埋点归因混乱）：
--   · 本表由 bloom_get_state() 在「今日首次到达」分支内直接写入
--     （bloom_state.visitor_day IS DISTINCT FROM 今天且 plan.arrive=true）。
--     ON CONFLICT (day) DO NOTHING：一天最多 1 位访客/1 行，重复读取不重复记。
--   · 不归因到个人：来访属于两人共享的花房，triggered_by 仅记录
--     「是哪位登录用户触发了这次服务端评估」备查，不代表访客属于这个人。
--   · 不用触发器：测试库的 bloom_visitor_test_set 会直接 UPDATE bloom_state
--     置位今日访客（不掷骰），触发器会把模拟数据误记成真实到达；直接写在
--     bloom_get_state 的到达分支里，语义只覆盖真实评估路径。
--   · 不写 events 表：来访是共享房间事件、一天最多一条，且由服务端判定；
--     写 events 会需要伪造 user_id/归因、还可能双端重复或离线丢失。
--
-- 变更：
--   1. 新建 bloom_visitor_arrivals 表（day 主键 = Asia/Shanghai 自然日，
--      kind 限定 butterfly/firefly/sparrow，arrived_at，month_key，triggered_by）
--   2. 回填 bloom_state 当前最近一位访客（如存在），保留迁移前已到达的当天记录
--   3. 重建 bloom_get_state()：在原有到达分支内追加 INSERT ... ON CONFLICT DO NOTHING
--      （函数其余行为与 migration-bloom-visitors.sql 完全一致）
--   4. RLS：仅看板账号（app_metadata.role='admin'）与 service_role 可 SELECT；
--      无任何 INSERT/UPDATE/DELETE 策略；写只来自 SECURITY DEFINER 的 bloom_get_state；
--      并回收 anon/authenticated 的写权限（表级 defense-in-depth）
--
-- 幂等：CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS /
--       INSERT ... ON CONFLICT DO NOTHING / CREATE OR REPLACE FUNCTION /
--       DROP POLICY IF EXISTS + CREATE POLICY / REVOKE + GRANT，可重复执行。
--
-- 执行（先测试库验证，再生产库；生产写入需 --confirm 逐字文件名）：
--   node scripts/apply-sql.mjs supabase/migration-bloom-visitor-arrivals.sql --project test --apply
--   node scripts/apply-sql.mjs supabase/migration-bloom-visitor-arrivals.sql --project prod --apply --confirm migration-bloom-visitor-arrivals.sql
-- ============================================================

-- ===== 1. 到达日志表 =====
CREATE TABLE IF NOT EXISTS bloom_visitor_arrivals (
  day           DATE PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('butterfly', 'firefly', 'sparrow')),
  arrived_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  month_key     DATE NOT NULL,
  triggered_by  UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_bloom_visitor_arrivals_month
  ON bloom_visitor_arrivals (month_key, day);
CREATE INDEX IF NOT EXISTS idx_bloom_visitor_arrivals_kind
  ON bloom_visitor_arrivals (kind, day DESC);

COMMENT ON TABLE bloom_visitor_arrivals IS
  '花房来访到达日志：bloom_get_state() 判定当天新到达时写入，一天一行；共享房间事件，不归因到个人';
COMMENT ON COLUMN bloom_visitor_arrivals.day IS
  '到达日（Asia/Shanghai 自然日，主键保证一天最多一位访客）';
COMMENT ON COLUMN bloom_visitor_arrivals.kind IS
  '访客种类 butterfly | firefly | sparrow';
COMMENT ON COLUMN bloom_visitor_arrivals.arrived_at IS
  '服务端判定到达的时间（now()）';
COMMENT ON COLUMN bloom_visitor_arrivals.month_key IS
  '到达日所属自然月（当月 1 日，便于按月统计）';
COMMENT ON COLUMN bloom_visitor_arrivals.triggered_by IS
  '触发本次服务端评估的登录用户 auth.uid()；仅备查，不代表访客属于该用户';

-- ===== 2. 回填当前已到达的访客（迁移前只有 bloom_state 最新一条）=====
INSERT INTO bloom_visitor_arrivals (day, kind, arrived_at, month_key, triggered_by)
SELECT st.visitor_day,
       st.visitor_kind,
       COALESCE(st.visitor_arrived_at, now()),
       date_trunc('month', st.visitor_day)::date,
       NULL
FROM bloom_state st
WHERE st.id = 1
  AND st.visitor_day IS NOT NULL
  AND st.visitor_kind IN ('butterfly', 'firefly', 'sparrow')
ON CONFLICT (day) DO NOTHING;

-- ===== 3. 重建 bloom_get_state()：到达分支追加落日志 =====
--   其余行为与 supabase/migration-bloom-visitors.sql 完全一致：
--   返回 { wallet, state(含 careEvents), book, lockedCount, gift,
--          visitor:{ day, kind, present, releasedBy, releasedAt, warmth:{kind,by,at}|null, monthCount } }
--   · 只有「到达 / 跨月归零」才会 UPDATE bloom_state（避免每次读都触发 Realtime 回声）
--   · 行锁串行化：双端同时刷新也只会到达一位 / 计数 +1 / 日志一天一行
CREATE OR REPLACE FUNCTION bloom_get_state()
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
  v_hour INT := EXTRACT(HOUR FROM v_local)::INT;
  v_mon INT := EXTRACT(MONTH FROM v_local)::INT;
  v_state bloom_state%ROWTYPE;
  v_count INT := 0;
  v_care INT := 0;
  v_nutrients INT := 0;
  v_day_start_ms BIGINT;
  v_plan JSONB;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  -- 懒初始化（归零后的第一次调用 / 迁移后第一人登录）
  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_book (species, unlocked_at)
    SELECT st.species, now() FROM bloom_state st
    WHERE st.id = 1
    ON CONFLICT (species) DO NOTHING;

  -- 行锁：到达判定与月度计数串行化
  SELECT * INTO v_state FROM bloom_state WHERE id = 1 FOR UPDATE;

  IF v_state.visitor_month IS DISTINCT FROM v_month THEN
    v_count := 0;
  ELSE
    v_count := v_state.visitor_month_count;
  END IF;

  IF v_state.visitor_day IS DISTINCT FROM v_day THEN
    -- 今日照料次数：care_events 中 at >= 今日 00:00（Asia/Shanghai）
    v_day_start_ms := (EXTRACT(EPOCH FROM (v_day::TIMESTAMP AT TIME ZONE 'Asia/Shanghai')) * 1000)::BIGINT;
    SELECT COUNT(*)::INT INTO v_care
      FROM jsonb_array_elements(COALESCE(v_state.care_events, '[]'::jsonb)) e
      WHERE (e->>'kind') IN ('water', 'fertilizer')
        AND COALESCE((e->>'at')::BIGINT, 0) >= v_day_start_ms;
    v_nutrients := CASE WHEN v_state.phase = 'planted' THEN v_state.nutrients ELSE 0 END;

    v_plan := bloom_visitor_plan(v_day, v_hour, v_mon, v_count, v_care, v_nutrients);

    IF COALESCE((v_plan->>'arrive')::BOOLEAN, false) THEN
      v_state.visitor_day := v_day;
      v_state.visitor_kind := v_plan->>'kind';
      v_state.visitor_arrived_at := v_now;
      v_state.visitor_released_at := NULL;
      v_state.visitor_released_by := NULL;
      v_state.visitor_month := v_month;
      v_state.visitor_month_count := LEAST(15, v_count + 1);
      UPDATE bloom_state
        SET visitor_day = v_state.visitor_day,
            visitor_kind = v_state.visitor_kind,
            visitor_arrived_at = v_state.visitor_arrived_at,
            visitor_released_at = NULL,
            visitor_released_by = NULL,
            visitor_month = v_state.visitor_month,
            visitor_month_count = v_state.visitor_month_count,
            updated_at = v_now
        WHERE id = 1;
      -- 到达日志：一天一行；重复评估/回填/测试重置后的同一天到达都不会产生重复行
      INSERT INTO bloom_visitor_arrivals (day, kind, arrived_at, month_key, triggered_by)
      VALUES (v_day, v_state.visitor_kind, v_now, v_month, v_uid)
      ON CONFLICT (day) DO NOTHING;
    ELSIF v_state.visitor_month IS DISTINCT FROM v_month OR v_state.visitor_month_count <> v_count THEN
      v_state.visitor_month := v_month;
      v_state.visitor_month_count := v_count;
      UPDATE bloom_state
        SET visitor_month = v_month,
            visitor_month_count = v_count,
            updated_at = v_now
        WHERE id = 1;
    END IF;
  END IF;

  SELECT jsonb_build_object(
    'wallet', jsonb_build_object('water', w.water, 'fertilizer', w.fertilizer),
    'state', jsonb_build_object(
      'phase', v_state.phase, 'species', v_state.species, 'nutrients', v_state.nutrients,
      'overflow', v_state.overflow, 'fed', v_state.fed,
      'careEvents', COALESCE(v_state.care_events, '[]'::jsonb)),
    'book', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'species', b.species,
        'unlockedAt', b.unlocked_at,
        'firstBloomAt', b.first_bloom_at,
        'lastBloomAt', b.last_bloom_at,
        'bloomCount', b.bloom_count,
        'status', CASE
          WHEN b.bloom_count > 0 THEN 'bloomed'
          WHEN v_state.phase = 'planted' AND v_state.species = b.species AND v_state.fed THEN 'growing'
          ELSE 'waiting' END
      ) ORDER BY b.unlocked_at ASC, b.species ASC)
      FROM bloom_book b
    ), '[]'::jsonb),
    'lockedCount', (SELECT count(*)::int FROM bloom_species sp
                    WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key)),
    'gift', jsonb_build_object(
      'incoming', (
        SELECT jsonb_build_object(
          'id', g.id, 'species', g.species, 'senderId', g.sender_id, 'createdAt', g.created_at)
        FROM bloom_gifts g
        WHERE g.recipient_id = v_uid AND g.accepted_at IS NULL
        ORDER BY g.created_at DESC
        LIMIT 1
      ),
      'outgoingUnopened', EXISTS (
        SELECT 1 FROM bloom_gifts g WHERE g.sender_id = v_uid AND g.accepted_at IS NULL
      ),
      'sentToday', EXISTS (
        SELECT 1 FROM bloom_gifts g WHERE g.sender_id = v_uid AND g.day_key = v_day
      ),
      'received', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'species', t.species, 'senderId', t.sender_id,
          'createdAt', t.created_at, 'acceptedAt', t.accepted_at
        ) ORDER BY t.accepted_at DESC)
        FROM (
          SELECT DISTINCT ON (g.species)
                 g.species, g.sender_id, g.created_at, g.accepted_at
          FROM bloom_gifts g
          WHERE g.recipient_id = v_uid AND g.accepted_at IS NOT NULL
          ORDER BY g.species, g.accepted_at DESC
        ) t
      ), '[]'::jsonb)
    ),
    'visitor', jsonb_build_object(
      'day', v_state.visitor_day,
      'kind', v_state.visitor_kind,
      'present', (
        v_state.visitor_day = v_day
        AND v_state.visitor_kind IS NOT NULL
        AND v_state.visitor_released_at IS NULL
      ),
      'releasedBy', v_state.visitor_released_by,
      'releasedAt', CASE WHEN v_state.visitor_released_at IS NULL THEN NULL
        ELSE (EXTRACT(EPOCH FROM v_state.visitor_released_at) * 1000)::BIGINT END,
      'warmth', CASE
        WHEN v_state.visitor_released_at IS NOT NULL
         AND v_state.visitor_kind IS NOT NULL
         AND v_state.visitor_released_at > v_now - INTERVAL '24 hours'
         AND v_state.visitor_released_by IS NOT NULL
         AND v_state.visitor_released_by IS DISTINCT FROM v_uid
        THEN jsonb_build_object(
          'kind', v_state.visitor_kind,
          'by', v_state.visitor_released_by,
          'at', (EXTRACT(EPOCH FROM v_state.visitor_released_at) * 1000)::BIGINT)
        ELSE NULL END,
      'monthCount', v_state.visitor_month_count
    )
  ) INTO v_result
  FROM bloom_wallet w
  WHERE w.id = 1;

  RETURN v_result;
END;
$$;

-- ===== 4. 权限：仅看板账号与 service_role 可读；客户端不可直接写 =====
--   写入只发生在 SECURITY DEFINER 的 bloom_get_state()（函数属主为迁移执行者）。
--   先回收 PUBLIC / anon / authenticated 的全部表权限，再仅授予：
--     · authenticated SELECT（RLS 策略只放行 app_metadata.role='admin' 的看板账号）
--     · service_role ALL（运维/测试只读查询与清理）
ALTER TABLE bloom_visitor_arrivals ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE bloom_visitor_arrivals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE bloom_visitor_arrivals TO authenticated;
GRANT ALL ON TABLE bloom_visitor_arrivals TO service_role;

DROP POLICY IF EXISTS "bloom_visitor_arrivals_select_admin" ON bloom_visitor_arrivals;
CREATE POLICY "bloom_visitor_arrivals_select_admin" ON bloom_visitor_arrivals
  FOR SELECT TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "bloom_visitor_arrivals_select_service" ON bloom_visitor_arrivals;
CREATE POLICY "bloom_visitor_arrivals_select_service" ON bloom_visitor_arrivals
  FOR SELECT TO service_role USING (true);

COMMENT ON POLICY "bloom_visitor_arrivals_select_admin" ON bloom_visitor_arrivals IS
  '分析看板专用：app_metadata.role = admin 的看板账号可读全部到达日志（普通账号读不到）';
COMMENT ON POLICY "bloom_visitor_arrivals_select_service" ON bloom_visitor_arrivals IS
  '运维/测试：service_role 可读全部到达日志（用于只读查询与测试库清理）';

-- 不新增任何 INSERT / UPDATE / DELETE 策略 —— 到达日志只增不删，写入只走 bloom_get_state()。

-- ===== 5. 验证（可选）=====
-- SELECT count(*) FROM bloom_visitor_arrivals;
-- SELECT kind, count(*) FROM bloom_visitor_arrivals GROUP BY kind;
-- SELECT day, kind, arrived_at, month_key, triggered_by
--   FROM bloom_visitor_arrivals ORDER BY day DESC LIMIT 10;
-- SELECT policyname, cmd, roles FROM pg_policies WHERE tablename = 'bloom_visitor_arrivals';
