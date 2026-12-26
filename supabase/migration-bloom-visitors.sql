-- ============================================================
-- 迁移：「你们的花」来访者玩法（概率 / 月度保底封顶 / 共享先点先得 / 余温）
-- 接在 supabase/migration-bloom-gifts-care.sql 之后（2026-12-26）
--
-- 规则（服务端权威，前端只负责展示）：
--   · 日界：Asia/Shanghai 自然日（与既有 RPC 的每日账本一致）；月份按自然月。
--   · 今日概率 P = 0.35 + 照料加成 + 成熟度加成
--       照料：今日（Asia/Shanghai 00:00 起）两人合计 water/fertilizer 次数，每次 +0.02，
--             最多算 3 次（+0.06）；次日自然清零（按 care_events 的 at 过滤）
--       成熟度：当前养分每满 3 点 +0.01（30 点 +0.10）；非 planted 阶段按 0 计
--       ⇒ P ∈ [0.35, 0.51]
--   · 每日骰：roll = md5('bloom-visitor-v1:' || day_key) 前 4 字节 / 2^32 ∈ [0,1)，同一天恒定，
--       反复进出花房/双端结果一致（不重掷）
--   · 月度总量（两人共享的房间总量，按「来访日」计数）：
--       cap：visitor_month_count >= 15 → 当月不再来客
--       forced：count < 10 且「当月剩余天数（含今天）<= 10 - count」→ 今天必来
--       到达：!cap 且 (forced 或 roll < P)。到达即 sticky（visitor_day = 今天），一天最多一位；
--       未到达不落库（每次读取按当前 P 重评，照料/成熟度把 P 推过门槛可当场来客）。
--   · 客人种类（按到达时刻 Asia/Shanghai 的月/小时；夜 = hour < 5 或 hour >= 20）：
--       春(3-5) 蝴蝶；夏(6-8) 夜萤火虫 / 非夜蝴蝶；秋(9-11) 萤火虫（白天命中夜里出场）；冬(12-2) 寒雀
--   · 先点先得：bloom_release_visitor() 原子占用（visitor_day = 今天 且未放走 → 写 released_at/by），
--       后到返回 already_released 并带回先放走的人
--   · 余温：released_at 在 24h 内且 released_by 不是当前查看者 → 快照 visitor.warmth 非空；
--       单记录覆盖（下一位客人到达时清空 released_*），只保留最近 1 条
--
-- 变更：
--   1. bloom_state 新增来访列：visitor_day / visitor_kind / visitor_arrived_at /
--        visitor_released_at / visitor_released_by / visitor_month / visitor_month_count
--   2. 新增纯函数 bloom_visitor_plan(...)（方案计算，IMMUTABLE，便于回归测试与双端一致）
--   3. 重建 bloom_get_state()：懒评估当日来访（仅状态变化时 UPDATE，避免 Realtime 回声循环）+ 快照加 visitor
--   4. 新增 RPC bloom_release_visitor()：首次放走成功；已放走/无访客返回 ok=false
--   5. 权限：REVOKE PUBLIC, anon；GRANT authenticated, service_role
--
-- 兼容性：旧客户端忽略快照新增的 visitor 字段仍可运行；未执行本迁移时新前端拿不到 visitor →
--   不显示访客与余温（其余养花/花礼照常）。生产升级请与前端发布同批：先迁移、后前端发布。
--
-- 幂等：ADD COLUMN IF NOT EXISTS / 约束 DO 块 / CREATE OR REPLACE / REVOKE/GRANT，可重复执行（apply-sql 会自证）。
-- 执行（先测试库验证，再生产库；生产写入需 --confirm 逐字文件名）：
--   node scripts/apply-sql.mjs supabase/migration-bloom-visitors.sql --project test --apply
--   node scripts/apply-sql.mjs supabase/migration-bloom-visitors.sql --project prod --apply --confirm migration-bloom-visitors.sql
-- ============================================================

-- ===== 1. 来访状态列（单行 id=1，与 bloom_state 同生命周期）=====
ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_day DATE;
ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_kind TEXT;
ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_arrived_at TIMESTAMPTZ;
ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_released_at TIMESTAMPTZ;
ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_released_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_month DATE;
ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_month_count INT NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bloom_state_visitor_kind_check'
  ) THEN
    ALTER TABLE bloom_state ADD CONSTRAINT bloom_state_visitor_kind_check
      CHECK (visitor_kind IS NULL OR visitor_kind IN ('butterfly', 'firefly', 'sparrow'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bloom_state_visitor_month_count_check'
  ) THEN
    ALTER TABLE bloom_state ADD CONSTRAINT bloom_state_visitor_month_count_check
      CHECK (visitor_month_count >= 0);
  END IF;
END $$;

COMMENT ON COLUMN bloom_state.visitor_day IS '最近一次到达的来访日（Asia/Shanghai 自然日）；= 今天且未放走时 present';
COMMENT ON COLUMN bloom_state.visitor_kind IS '最近一次到达的客人种类 butterfly|firefly|sparrow；余温沿用同一记录';
COMMENT ON COLUMN bloom_state.visitor_arrived_at IS '到达时间';
COMMENT ON COLUMN bloom_state.visitor_released_at IS '被放走时间（NULL=尚未被放走；同时是余温起点）';
COMMENT ON COLUMN bloom_state.visitor_released_by IS '放走者 auth.uid()（余温带谁放走了；下一位客人到达时清空）';
COMMENT ON COLUMN bloom_state.visitor_month IS '月度计数所属月份（当月 1 日）';
COMMENT ON COLUMN bloom_state.visitor_month_count IS '当月共享来访次数（到达即 +1；保底 10 / 封顶 15）';

-- ===== 2. 纯方案函数：概率 / 日骰 / 月度保底封顶 / 客人种类 =====
--   全部由入参决定（不读 now()、不读表）→ 双端同一份计算结果，也便于 PGlite 回归。
--   返回 { roll, prob, kind, forced, cap, daysRemaining, arrive, nextCount }
CREATE OR REPLACE FUNCTION bloom_visitor_plan(
  p_day DATE,
  p_hour INT,
  p_month INT,
  p_month_count INT,
  p_care INT,
  p_nutrients INT
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_bytes BYTEA;
  v_roll DOUBLE PRECISION;
  v_care INT;
  v_nutrients INT;
  v_prob NUMERIC;
  v_kind TEXT;
  v_month_count INT := GREATEST(COALESCE(p_month_count, 0), 0);
  v_hour INT := LEAST(GREATEST(COALESCE(p_hour, 0), 0), 23);
  v_month INT := LEAST(GREATEST(COALESCE(p_month, 1), 1), 12);
  v_days INT;
  v_remaining INT;
  v_cap BOOLEAN;
  v_forced BOOLEAN;
  v_arrive BOOLEAN;
BEGIN
  -- 每日骰：md5('bloom-visitor-v1:' || day_key) 前 4 字节 → [0, 1)
  v_bytes := decode(md5('bloom-visitor-v1:' || p_day::text), 'hex');
  v_roll := (
    get_byte(v_bytes, 0)::BIGINT * 16777216
    + get_byte(v_bytes, 1)::BIGINT * 65536
    + get_byte(v_bytes, 2)::BIGINT * 256
    + get_byte(v_bytes, 3)::BIGINT
  )::DOUBLE PRECISION / 4294967296.0;

  v_care := LEAST(GREATEST(COALESCE(p_care, 0), 0), 3);
  v_nutrients := LEAST(GREATEST(COALESCE(p_nutrients, 0), 0), 30);
  -- 0.35 基础 + 照料 0.02/次（≤3 次）+ 成熟度 floor(养分/3) * 0.01
  v_prob := 0.35 + v_care * 0.02 + (v_nutrients / 3) * 0.01;

  v_kind := CASE
    WHEN v_month BETWEEN 3 AND 5 THEN 'butterfly'
    WHEN v_month BETWEEN 6 AND 8 THEN
      CASE WHEN v_hour < 5 OR v_hour >= 20 THEN 'firefly' ELSE 'butterfly' END
    WHEN v_month BETWEEN 9 AND 11 THEN 'firefly'
    ELSE 'sparrow'
  END;

  v_days := EXTRACT(DAY FROM (date_trunc('month', p_day) + INTERVAL '1 month - 1 day'))::INT;
  v_remaining := v_days - EXTRACT(DAY FROM p_day)::INT + 1;
  v_cap := v_month_count >= 15;
  v_forced := (NOT v_cap) AND v_month_count < 10 AND v_remaining <= (10 - v_month_count);
  v_arrive := (NOT v_cap) AND (v_forced OR v_roll < v_prob);

  RETURN jsonb_build_object(
    'roll', v_roll,
    'prob', v_prob,
    'kind', v_kind,
    'forced', v_forced,
    'cap', v_cap,
    'daysRemaining', v_remaining,
    'arrive', v_arrive,
    'nextCount', CASE WHEN v_arrive THEN LEAST(15, v_month_count + 1) ELSE v_month_count END
  );
END;
$$;

-- ===== 3. 重建 bloom_get_state()：懒评估当日来访 + 快照加 visitor =====
--   返回 { wallet, state(含 careEvents), book, lockedCount, gift,
--          visitor:{ day, kind, present, releasedBy, releasedAt, warmth:{kind,by,at}|null, monthCount } }
--   · 只有「到达 / 跨月归零」才会 UPDATE bloom_state（避免每次读都触发 Realtime 回声）
--   · 行锁串行化：双端同时刷新也只会到达一位 / 计数 +1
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

-- ===== 4. 新 RPC：放走今天的访客（先点先得，原子占用）=====
--   · 今天没有访客 → ok=false reason='no_visitor'
--   · 已被放走 → ok=false reason='already_released'（releasedBy 带回先放走的人）
--   · 首次放走 → ok=true，写 released_at/by；返回同构快照 + ok/reason/visitorKind/releasedBy
CREATE OR REPLACE FUNCTION bloom_release_visitor()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := now();
  v_day DATE := (now() AT TIME ZONE 'Asia/Shanghai')::date;
  v_ok BOOLEAN := false;
  v_reason TEXT := NULL;
  v_state bloom_state%ROWTYPE;
  v_rows INT := 0;
  v_released_by UUID := NULL;
  v_kind TEXT := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  -- 先读取评估一次（懒初始化 + 今日到达 + 行锁；同日已评估时无写入）
  PERFORM bloom_get_state();

  SELECT * INTO v_state FROM bloom_state WHERE id = 1 FOR UPDATE;

  IF v_state.visitor_day IS DISTINCT FROM v_day OR v_state.visitor_kind IS NULL THEN
    v_reason := 'no_visitor';
  ELSIF v_state.visitor_released_at IS NOT NULL THEN
    v_reason := 'already_released';
    v_released_by := v_state.visitor_released_by;
    v_kind := v_state.visitor_kind;
  ELSE
    UPDATE bloom_state
      SET visitor_released_at = v_now,
          visitor_released_by = v_uid,
          updated_at = v_now
      WHERE id = 1
        AND visitor_day = v_day
        AND visitor_released_at IS NULL;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows > 0 THEN
      v_ok := true;
      v_released_by := v_uid;
      v_kind := v_state.visitor_kind;
    ELSE
      SELECT * INTO v_state FROM bloom_state WHERE id = 1;
      v_reason := 'already_released';
      v_released_by := v_state.visitor_released_by;
      v_kind := v_state.visitor_kind;
    END IF;
  END IF;

  RETURN bloom_get_state() || jsonb_build_object(
    'ok', v_ok,
    'reason', v_reason,
    'visitorKind', v_kind,
    'releasedBy', v_released_by);
END;
$$;

-- ===== 5. 函数执行权限：只给登录用户与 service_role =====
REVOKE ALL ON FUNCTION bloom_get_state() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_visitor_plan(DATE, INT, INT, INT, INT, INT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_release_visitor() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION bloom_get_state() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_visitor_plan(DATE, INT, INT, INT, INT, INT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_release_visitor() TO authenticated, service_role;

-- ===== 6. 验证（可选）=====
-- SELECT visitor_day, visitor_kind, visitor_released_at, visitor_released_by,
--        visitor_month, visitor_month_count FROM bloom_state WHERE id = 1;
-- SELECT bloom_visitor_plan('2026-12-26'::date, 12, 12, 0, 0, 0);
-- SELECT proname, has_function_privilege('anon', oid, 'EXECUTE') AS anon_exec
--   FROM pg_proc WHERE proname LIKE 'bloom_%' ORDER BY proname;
