-- ============================================================
-- 迁移：成就系统 F-21（11 条成就 + 合体 + 回填 + 奖励）
--
-- 功能说明：
--   1. achievements：**一份共同账本**（两人共用，不分成两套）。key 唯一；
--      stage 0=未解锁 / 1..4=星阶；unlocked_at 为 NULL 表示"只记了数、还没解锁"
--      （计数类成就创建行与解锁解耦，避免"为了计数先假装解锁"）。
--   2. achievement_progress：(achievement_key, user_id) 复合唯一的高水位计数，
--      用于两人各自计数（合体判定：两人**各自独立**满足）与"只增不减"的计数口径
--      （取消提醒 / 撤销完成 / 阅后即焚 都不允许回退）。
--   3. profiles.total_open_count：累计打开次数（两人合计口径），**不复用**
--      login_count_for_partner（那个是未读式计数，会被对方清零）。
--   4. profiles.equipped_title：佩戴中的称号（取自成就名；只做展示，不做特权）。
--   5. 六个 RPC：打开计数自增 / 计数类原子计数（5 分钟闸）/ 高水位计数 /
--      幂等解锁与升阶 / 合体 / 事件聚合计数（替 ta 记着）。
--
-- 使用方法：
--   主通道：node scripts/apply-sql.mjs supabase/migration-achievements.sql --project test --apply
--           （生产：--project prod --apply --confirm migration-achievements.sql）
--   兜底：Supabase Dashboard → SQL Editor → 粘贴本文件全部内容 → Run
--
-- 本迁移幂等（可重复执行）：建表 IF NOT EXISTS、加列 IF NOT EXISTS、
--   策略先 DROP 再 CREATE、函数 CREATE OR REPLACE、RPC 内部 ON CONFLICT。
-- 时序：必须**先应用本迁移、再发热更**（新客户端会查询这两张表与新列）。
-- ============================================================

-- ===== 1. achievements：成就账本（两人共用一份）=====
CREATE TABLE IF NOT EXISTS achievements (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key             TEXT NOT NULL,                                -- 成就键，如 night_owl / one_by_one
  stage           SMALLINT NOT NULL DEFAULT 0,                   -- 0=未解锁，1..4=星阶（达到第几档）
  triggered_by    UUID REFERENCES auth.users(id) ON DELETE SET NULL, -- 触发者，仅用于署名
  unlocked_at     TIMESTAMPTZ,                                   -- 首次解锁时刻（NULL=只计数未解锁）
  upgraded_at     TIMESTAMPTZ,                                   -- 最近一次升阶时刻（底部胶囊提示用）
  merged_at       TIMESTAMPTZ,                                   -- 合体达成时刻
  last_counted_at TIMESTAMPTZ,                                   -- 计数类成就的上次计数时刻（5 分钟闸）
  progress        JSONB NOT NULL DEFAULT '{}'::jsonb,            -- 计数类附加数据（count / 关键时刻）
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (key)
);

COMMENT ON TABLE achievements IS '成就账本（F-21）：两人共用一份，任一方触发即解锁。unlocked_at 为 NULL = 仅计数未解锁';
COMMENT ON COLUMN achievements.stage IS '星阶：0=未解锁，1..4=已达成的档位（满星=最高档）';
COMMENT ON COLUMN achievements.triggered_by IS '触发者（仅用于署名与"你/ta"人称，不区分所有权）';
COMMENT ON COLUMN achievements.progress IS '计数类成就的附加数据，如 {"count":3}（心有灵犀同时在线次数）';

-- ===== 2. achievement_progress：两人各自的高水位计数（合体判定 + 只增不减）=====
CREATE TABLE IF NOT EXISTS achievement_progress (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  achievement_key TEXT NOT NULL,
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  value           INT NOT NULL DEFAULT 0,
  observed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (achievement_key, user_id)
);

COMMENT ON TABLE achievement_progress IS '成就的两人独立计数（F-21）：复合唯一 + 只增不减（高水位）。合体要求两人各自独立满足';

CREATE INDEX IF NOT EXISTS idx_achievement_progress_key ON achievement_progress (achievement_key);

-- ===== 3. profiles 补列 =====
-- total_open_count：累计打开次数，两人合计口径（只增不减）
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS total_open_count INT NOT NULL DEFAULT 0;
COMMENT ON COLUMN profiles.total_open_count IS '累计打开 App 次数（F-21 常来看看，两人合计口径，只增不减）';

-- equipped_title：佩戴中的称号（取自成就名，同时只能戴 1 个）
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS equipped_title TEXT;
COMMENT ON COLUMN profiles.equipped_title IS '佩戴中的成就称号（F-21 奖励，仅用于完成待办的庆祝文案；不做功能特权）';

-- ===== 4. RLS =====
-- 语义沿用 stickers（双人互信、共享一份）：两人都能读；
-- 写入靠 RPC 或"署名者本人"收紧 —— 但**升阶可能由对方触发**（如合计计数增长），
-- 所以 UPDATE 对 authenticated 放开，INSERT 限定 triggered_by = auth.uid()。
ALTER TABLE achievements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "achievements_select_auth" ON achievements;
CREATE POLICY "achievements_select_auth" ON achievements
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "achievements_insert_auth" ON achievements;
CREATE POLICY "achievements_insert_auth" ON achievements
  FOR INSERT TO authenticated WITH CHECK (triggered_by IS NULL OR triggered_by = auth.uid());
DROP POLICY IF EXISTS "achievements_update_auth" ON achievements;
CREATE POLICY "achievements_update_auth" ON achievements
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
-- 不做 DELETE 策略：成就账本没有删除路径（铁律九）

ALTER TABLE achievement_progress ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "achievement_progress_select_auth" ON achievement_progress;
CREATE POLICY "achievement_progress_select_auth" ON achievement_progress
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "achievement_progress_insert_auth" ON achievement_progress;
CREATE POLICY "achievement_progress_insert_auth" ON achievement_progress
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "achievement_progress_update_auth" ON achievement_progress;
CREATE POLICY "achievement_progress_update_auth" ON achievement_progress
  FOR UPDATE TO authenticated USING (true) WITH CHECK (user_id = auth.uid());

-- ===== 5. RPC =====
-- 5.1 打开计数：自己的 total_open_count +1，返回两人合计（常来看看用合计口径）
CREATE OR REPLACE FUNCTION increment_total_open_count()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  total INT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 0;
  END IF;
  UPDATE profiles
     SET total_open_count = COALESCE(total_open_count, 0) + 1
   WHERE id = auth.uid();
  SELECT COALESCE(SUM(COALESCE(total_open_count, 0)), 0) INTO total FROM profiles;
  RETURN total;
END;
$$;

COMMENT ON FUNCTION increment_total_open_count() IS 'F-21 常来看看：自己打开次数 +1，返回两人合计打开次数';

-- 5.2 计数类原子计数（心有灵犀）：不足最小间隔不重复计。
--     ON CONFLICT 保证行存在；UPDATE 带 `last_counted_at` 比较，双端同时判定只有一端能计数。
CREATE OR REPLACE FUNCTION record_achievement_count(
  p_key TEXT,
  p_min_interval_seconds INT DEFAULT 0,
  p_triggered_by UUID DEFAULT NULL,
  p_moment TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE (new_count INT, counted BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  updated_count INT;
BEGIN
  INSERT INTO achievements (key, progress)
  VALUES (p_key, '{}'::jsonb)
  ON CONFLICT (key) DO NOTHING;

  UPDATE achievements a
     SET last_counted_at = p_moment,
         triggered_by = COALESCE(a.triggered_by, p_triggered_by, auth.uid()),
         progress = jsonb_set(
           COALESCE(a.progress, '{}'::jsonb),
           '{count}',
           to_jsonb(COALESCE((a.progress ->> 'count')::int, 0) + 1)
         )
   WHERE a.key = p_key
     AND (
       p_min_interval_seconds <= 0
       OR a.last_counted_at IS NULL
       OR a.last_counted_at < p_moment - make_interval(secs => p_min_interval_seconds)
     )
  RETURNING COALESCE((a.progress ->> 'count')::int, 0) INTO updated_count;

  IF updated_count IS NULL THEN
    -- 被闸门拦下：返回当前计数（不写库）
    RETURN QUERY
      SELECT COALESCE((a.progress ->> 'count')::int, 0), FALSE
        FROM achievements a WHERE a.key = p_key;
    RETURN;
  END IF;

  RETURN QUERY SELECT updated_count, TRUE;
END;
$$;

COMMENT ON FUNCTION record_achievement_count(TEXT, INT, UUID, TIMESTAMPTZ) IS 'F-21 计数类成就原子计数：不足最小间隔不重复计（双端同时判定只有一端成功）';

-- 5.3 高水位计数（两人各自计数）：只增不减
CREATE OR REPLACE FUNCTION set_achievement_progress(
  p_key TEXT,
  p_value INT,
  p_user_id UUID DEFAULT NULL
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  target UUID := COALESCE(p_user_id, auth.uid());
  result INT;
BEGIN
  IF target IS NULL THEN
    RETURN 0;
  END IF;
  INSERT INTO achievement_progress (achievement_key, user_id, value, observed_at)
  VALUES (p_key, target, GREATEST(p_value, 0), now())
  ON CONFLICT (achievement_key, user_id) DO UPDATE
    SET value = GREATEST(achievement_progress.value, EXCLUDED.value),
        observed_at = now()
  RETURNING value INTO result;
  RETURN result;
END;
$$;

COMMENT ON FUNCTION set_achievement_progress(TEXT, INT, UUID) IS 'F-21 高水位计数：只增不减（撤销完成/取消提醒/阅后即焚都不回退）';

-- 5.4 幂等解锁 / 升阶：以服务端结果为准（双端同时触发也只有一条记录、档位取最大）
CREATE OR REPLACE FUNCTION unlock_achievement(
  p_key TEXT,
  p_stage INT DEFAULT 1,
  p_moment TIMESTAMPTZ DEFAULT now(),
  p_progress JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (
  key TEXT, stage SMALLINT, triggered_by UUID,
  unlocked_at TIMESTAMPTZ, upgraded_at TIMESTAMPTZ, merged_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  actor UUID := auth.uid();
BEGIN
  INSERT INTO achievements (key, stage, triggered_by, unlocked_at, progress)
  VALUES (p_key, GREATEST(p_stage, 1), actor, p_moment, COALESCE(p_progress, '{}'::jsonb))
  ON CONFLICT (key) DO UPDATE
    SET stage = GREATEST(achievements.stage, EXCLUDED.stage),
        unlocked_at = COALESCE(achievements.unlocked_at, EXCLUDED.unlocked_at),
        triggered_by = COALESCE(achievements.triggered_by, EXCLUDED.triggered_by),
        upgraded_at = CASE
          WHEN achievements.unlocked_at IS NOT NULL
               AND EXCLUDED.stage > achievements.stage THEN p_moment
          ELSE achievements.upgraded_at
        END,
        progress = achievements.progress || EXCLUDED.progress;

  RETURN QUERY
    SELECT a.key, a.stage, a.triggered_by, a.unlocked_at, a.upgraded_at, a.merged_at
      FROM achievements a WHERE a.key = p_key;
END;
$$;

COMMENT ON FUNCTION unlock_achievement(TEXT, INT, TIMESTAMPTZ, JSONB) IS 'F-21 幂等解锁/升阶：双端重复调用只留一条记录，档位取最大';

-- 5.5 合体：二次庆祝（同一条成就的升级态，不是新条目）
CREATE OR REPLACE FUNCTION merge_achievement(p_key TEXT, p_moment TIMESTAMPTZ DEFAULT now())
RETURNS TABLE (key TEXT, merged_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  UPDATE achievements
     SET merged_at = COALESCE(merged_at, p_moment)
   WHERE key = p_key;
  RETURN QUERY SELECT a.key, a.merged_at FROM achievements a WHERE a.key = p_key;
END;
$$;

COMMENT ON FUNCTION merge_achievement(TEXT, TIMESTAMPTZ) IS 'F-21 合体达成（主成就的升级态）：只记录第一次';

-- 5.6 计数「我给对方设过几次提醒」（事件表只给 service_role 读，客户端只能拿这个聚合值）
--     · 只统计自己的事件（user_id = auth.uid()），不泄露对方的行为数据
--     · 按 todo_id 去重：同一待办重复设提醒只计一次（US-10 AC2）
--     · p_since 卡住起算时刻（其余 9 条只统计 achievements_start_at 之后，G-04.2）
--     · 2026-12-14 之前的事件没有 props.todo_id → 各计一次（保守口径，宁可多算不漏）
-- 注意：签名从 2 参改为 3 参，旧重载必须 DROP（否则两份并存、旧的那份没有 p_since 过滤）
DROP FUNCTION IF EXISTS count_achievement_events(TEXT, TEXT[]);
CREATE OR REPLACE FUNCTION count_achievement_events(
  p_name TEXT,
  p_scopes TEXT[] DEFAULT NULL,
  p_since TIMESTAMPTZ DEFAULT NULL
)
RETURNS INT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COUNT(DISTINCT COALESCE(props->>'todo_id', id::text))::int
    FROM events
   WHERE user_id = auth.uid()
     AND name = p_name
     AND (p_scopes IS NULL OR props->>'scope' = ANY(p_scopes))
     AND (p_since IS NULL OR server_ts >= p_since);
$$;

COMMENT ON FUNCTION count_achievement_events(TEXT, TEXT[], TIMESTAMPTZ) IS 'F-21 成就计数：只返回自己在起算时刻之后的去重事件数，不暴露对方行为';

-- 函数权限：撤销 anon / public，仅 authenticated 可执行（与 rpc-execute-hardening 同一口径）
REVOKE ALL ON FUNCTION increment_total_open_count() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION record_achievement_count(TEXT, INT, UUID, TIMESTAMPTZ) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION set_achievement_progress(TEXT, INT, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION unlock_achievement(TEXT, INT, TIMESTAMPTZ, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION merge_achievement(TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION count_achievement_events(TEXT, TEXT[], TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION increment_total_open_count() TO authenticated;
GRANT EXECUTE ON FUNCTION record_achievement_count(TEXT, INT, UUID, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION set_achievement_progress(TEXT, INT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION unlock_achievement(TEXT, INT, TIMESTAMPTZ, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION merge_achievement(TEXT, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION count_achievement_events(TEXT, TEXT[], TIMESTAMPTZ) TO authenticated;
-- service_role 也显式补授（与 rpc-execute-hardening 同口径：运维/后台脚本走服务密钥时能调；
-- anon 仍然拿不到 —— 撤销 PUBLIC 才是关键，只 revoke anon 是空动作）
GRANT EXECUTE ON FUNCTION increment_total_open_count() TO service_role;
GRANT EXECUTE ON FUNCTION record_achievement_count(TEXT, INT, UUID, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION set_achievement_progress(TEXT, INT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION unlock_achievement(TEXT, INT, TIMESTAMPTZ, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION merge_achievement(TEXT, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION count_achievement_events(TEXT, TEXT[], TIMESTAMPTZ) TO service_role;

-- ===== 6. Realtime（双端同步：解锁 / 升阶 / 合体）=====
-- 升级/合体是 UPDATE 事件，DELETE 不需要；设置 REPLICA IDENTITY FULL 让 UPDATE 带完整 old 行
ALTER TABLE achievements REPLICA IDENTITY FULL;
ALTER TABLE achievement_progress REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'achievements'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE achievements;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'achievement_progress'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE achievement_progress;
  END IF;
END;
$$;

-- ===== 7. 验证（可选，执行后应看到两张表 + 3 列 + 5 个函数）=====
-- SELECT table_name FROM information_schema.tables
--   WHERE table_schema = 'public' AND table_name IN ('achievements','achievement_progress');
-- SELECT column_name FROM information_schema.columns
--   WHERE table_name = 'profiles' AND column_name IN ('total_open_count','equipped_title');
-- SELECT proname FROM pg_proc
--   WHERE proname IN ('increment_total_open_count','record_achievement_count',
--                     'set_achievement_progress','unlock_achievement','merge_achievement',
--                     'count_achievement_events');
