-- ============================================================
-- 迁移：「你们的花」真实养花玩法 + 花谱（生产/测试通用；3.10.13 起，3.10.19 上线生产）
--
-- 把 13 秒自动演示的玫瑰演示花房，改造成由真实待办数据驱动的双人共享养花：
--   1. bloom_species  花种目录（抽奖池 = 目录中尚未解锁的品种，不写死「只有 5 种」）
--   2. bloom_wallet   共享钱包（两人共用的水滴/化肥余额 + 花谱已看时间）
--   3. bloom_state    当前植株状态（阶段 / 品种 / 已投入养分 0~30 / 下一株余粮 / 是否开始养）
--   4. bloom_book     花谱（已解锁品种、首次入谱日期、盛开次数）
--   5. bloom_ledger   每日入账明细（登录 / 新建 / 完成；幂等 + 每人每日上限）
--
-- 规则（服务端保证，前端只负责展示）：
--   · 每株花需 30 点养分：水滴 1 滴 = +1，化肥 1 份 = +3；g = min(1, 养分/30)
--   · 每日登录：每账号每天 +1 水滴（每人每天一次，入共享钱包）
--   · 新建待办：每个待办首次创建 +1 化肥；每账号每天前 3 个新建计入
--   · 完成待办：每个待办首次完成 +2 化肥；取消后再完成不重复计入；每账号每天前 3 个完成计入
--   · 差 1~2 点满 30 时仍可喂化肥：立刻盛放，超出部分记入下一株余粮（1~2 点，下一株继承）
--   · 入谱后：还有未解锁品种 → 待开种子袋（随机抽未解锁品种、不重复不落空、直接落土）；
--     全部解锁后 → 自选已解锁品种直接种下
--
-- 安全模型（与仓库现有 RLS 风格一致）：
--   · 所有表开启 RLS，仅给 authenticated 开放 SELECT（共享语义：两人是一对用户）
--   · 不给任何直接 INSERT/UPDATE/DELETE 策略 ⇒ 所有写操作只能走下面 8 个
--     SECURITY DEFINER 原子 RPC（内部用 auth.uid() 校验身份、行锁 + 唯一索引保证幂等与上限）
--   · 每个 RPC 都 REVOKE ... FROM PUBLIC, anon 后 GRANT 给 authenticated / service_role
--     （只 revoke anon 是空动作 —— 默认 EXECUTE 来自 PUBLIC，见 migration-rpc-execute-hardening.sql）
--
-- 时区：每日上限按 Asia/Shanghai 的自然日切分（产品面向中文用户；与服务器 UTC 无关）
--
-- 幂等：可重复执行（IF NOT EXISTS / DROP POLICY IF EXISTS / CREATE OR REPLACE /
--       ON CONFLICT DO NOTHING）
-- 执行（先测试库验证，再生产库；生产写入需 --confirm 逐字文件路径）：
--   node scripts/apply-sql.mjs supabase/migration-bloom-gameplay.sql --project test --apply
--   node scripts/apply-sql.mjs supabase/migration-bloom-gameplay.sql --project prod --apply --confirm migration-bloom-gameplay.sql
-- ============================================================

-- ===== 1. 花种目录 =====
-- 抽奖池 = bloom_species 中尚未出现在 bloom_book 里的品种；
-- 以后扩充花种只要往这里 INSERT 一行（前端 SPECIES 注册表同步加视觉即可），
-- RPC 的「是否还有未解锁品种」按目录动态计算，不写死 5 种。
CREATE TABLE IF NOT EXISTS bloom_species (
  species_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  sort_order   INT NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO bloom_species (species_key, display_name, sort_order) VALUES
  ('rose', '玫瑰', 1),
  ('tulip', '郁金香', 2),
  ('lily', '百合', 3),
  ('sunflower', '向日葵', 4),
  ('bellflower', '桔梗', 5)
ON CONFLICT (species_key) DO NOTHING;

-- ===== 2. 共享钱包（单行 id = 1）=====
CREATE TABLE IF NOT EXISTS bloom_wallet (
  id          SMALLINT PRIMARY KEY CHECK (id = 1),
  water       INT NOT NULL DEFAULT 0 CHECK (water >= 0),
  fertilizer  INT NOT NULL DEFAULT 0 CHECK (fertilizer >= 0),
  -- 花谱已看时间：有新解锁（bloom_book.unlocked_at > book_seen_at）时书本按钮亮金点
  book_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== 3. 当前植株状态（单行 id = 1）=====
-- phase:
--   planted  —— 土里有植株（nutrients 0~30；到 30 即完全盛放、等待入谱）
--   seedbag  —— 刚完成入谱、仍有未解锁品种：等待开种子袋
--   choosing —— 刚完成入谱、品种已全部解锁：等待去花谱自选下一株
CREATE TABLE IF NOT EXISTS bloom_state (
  id          SMALLINT PRIMARY KEY CHECK (id = 1),
  phase       TEXT NOT NULL DEFAULT 'planted' CHECK (phase IN ('planted', 'seedbag', 'choosing')),
  species     TEXT NOT NULL DEFAULT 'rose' REFERENCES bloom_species(species_key),
  nutrients   INT NOT NULL DEFAULT 0 CHECK (nutrients BETWEEN 0 AND 30),
  -- 下一株余粮：只允许 0~2（差 1~2 点满 30 时喂化肥的溢出量）；下一株种下时继承为初始养分并清零
  overflow    INT NOT NULL DEFAULT 0 CHECK (overflow BETWEEN 0 AND 2),
  -- 本株是否已经开始养（玩家手动浇灌过）：花谱状态「待盛开 → 正在养」的判据。
  -- 不能只看 nutrients > 0：继承余粮的新株一落土就带 1~2 点养分，但此时仍应显示「待盛开」。
  fed         BOOLEAN NOT NULL DEFAULT false,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== 4. 花谱（已解锁品种）=====
-- 只存「已解锁」的品种：未解锁品种在库里连行都没有 ⇒ 不会泄露花名/数量
CREATE TABLE IF NOT EXISTS bloom_book (
  species        TEXT PRIMARY KEY REFERENCES bloom_species(species_key),
  unlocked_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_bloom_at TIMESTAMPTZ,                -- 首次入谱时间（NULL = 尚未入谱）
  last_bloom_at  TIMESTAMPTZ,
  bloom_count    INT NOT NULL DEFAULT 0 CHECK (bloom_count >= 0)
);

-- ===== 5. 每日入账明细（幂等 + 每日上限的账本）=====
CREATE TABLE IF NOT EXISTS bloom_ledger (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day_key    DATE NOT NULL,
  reason     TEXT NOT NULL CHECK (reason IN ('login', 'create', 'complete')),
  ref_id     TEXT NOT NULL,                  -- login: 'login'；create/complete: 待办 id
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- 登录：同一账号同一天只入账一次
CREATE UNIQUE INDEX IF NOT EXISTS uq_bloom_ledger_login
  ON bloom_ledger (user_id, day_key) WHERE reason = 'login';
-- 新建 / 完成：每个待办只入账一次（取消后再完成不重复计入；跨账号也只算一次）
CREATE UNIQUE INDEX IF NOT EXISTS uq_bloom_ledger_todo
  ON bloom_ledger (reason, ref_id) WHERE reason IN ('create', 'complete');
-- 每日上限计数（每账号每天每类最多 3 条）
CREATE INDEX IF NOT EXISTS idx_bloom_ledger_daily
  ON bloom_ledger (user_id, day_key, reason);

-- ===== 6. RLS：仅登录用户可读；写只走 RPC =====
ALTER TABLE bloom_species ENABLE ROW LEVEL SECURITY;
ALTER TABLE bloom_wallet ENABLE ROW LEVEL SECURITY;
ALTER TABLE bloom_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE bloom_book ENABLE ROW LEVEL SECURITY;
ALTER TABLE bloom_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bloom_species_select_auth" ON bloom_species;
CREATE POLICY "bloom_species_select_auth" ON bloom_species
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "bloom_wallet_select_auth" ON bloom_wallet;
CREATE POLICY "bloom_wallet_select_auth" ON bloom_wallet
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "bloom_state_select_auth" ON bloom_state;
CREATE POLICY "bloom_state_select_auth" ON bloom_state
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "bloom_book_select_auth" ON bloom_book;
CREATE POLICY "bloom_book_select_auth" ON bloom_book
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "bloom_ledger_select_auth" ON bloom_ledger;
CREATE POLICY "bloom_ledger_select_auth" ON bloom_ledger
  FOR SELECT TO authenticated USING (true);
-- 刻意不建 INSERT/UPDATE/DELETE 策略：anon 与 authenticated 都不能直接改表，
-- 入账 / 扣减 / 入谱 / 抽奖 / 选种全部由下面 SECURITY DEFINER RPC 原子完成。

-- ===== 7. Realtime：共享数据双端同步 =====
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'bloom_wallet') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE bloom_wallet;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'bloom_state') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE bloom_state;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'bloom_book') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE bloom_book;
  END IF;
END $$;

-- ===== 8. 初始状态（懒初始化：每个 RPC 也会补建，避免测试库归零后必须手工补行）=====
INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
INSERT INTO bloom_book (species, unlocked_at)
  SELECT st.species, w.book_seen_at FROM bloom_wallet w, bloom_state st
  WHERE w.id = 1 AND st.id = 1
  ON CONFLICT (species) DO NOTHING;

-- ============================================================
-- RPC 1：读取完整状态快照
--   返回 { wallet:{water,fertilizer}, state:{phase,species,nutrients,overflow,fed},
--          book:[{species,unlockedAt,firstBloomAt,lastBloomAt,bloomCount,status}],
--          newUnlock, lockedCount }
--   status: 'bloomed'（已盛开，bloom_count>0） / 'growing'（当前在养且已开始养） / 'waiting'（待盛开）
-- ============================================================
CREATE OR REPLACE FUNCTION bloom_get_state()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  -- 懒初始化（归零后的第一次调用 / 迁移后第一人登录）
  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_book (species, unlocked_at)
    SELECT st.species, w.book_seen_at FROM bloom_wallet w, bloom_state st
    WHERE w.id = 1 AND st.id = 1
    ON CONFLICT (species) DO NOTHING;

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

  RETURN v_result;
END;
$$;

-- ============================================================
-- RPC 2：每日登录入账（+1 水滴，每账号每天一次，幂等）
-- ============================================================
CREATE OR REPLACE FUNCTION bloom_daily_login()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_day DATE := (now() AT TIME ZONE 'Asia/Shanghai')::date;
  v_granted BOOLEAN := false;
  v_rows INT := 0;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_book (species, unlocked_at)
    SELECT st.species, w.book_seen_at FROM bloom_wallet w, bloom_state st
    WHERE w.id = 1 AND st.id = 1
    ON CONFLICT (species) DO NOTHING;

  -- 锁共享钱包行：所有入账/扣减串行化，避免并发下越过每日上限
  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;

  INSERT INTO bloom_ledger (user_id, day_key, reason, ref_id)
    VALUES (v_uid, v_day, 'login', 'login')
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows > 0 THEN
    UPDATE bloom_wallet SET water = water + 1, updated_at = now() WHERE id = 1;
    v_granted := true;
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

  RETURN v_result || jsonb_build_object('granted', v_granted);
END;
$$;

-- ============================================================
-- RPC 3：待办入账（p_kind = 'create' → +1 化肥；'complete' → +2 化肥）
--   服务端校验：
--     create   —— 待办存在且 created_by = 当前账号
--     complete —— 待办存在、completed = true 且 completed_by = 当前账号
--   幂等：每个待办每种行为只入账一次（取消后再完成不重复）
--   上限：每账号每天前 3 个新建 / 前 3 个完成计入（超出静默不计，不报错）
-- ============================================================
CREATE OR REPLACE FUNCTION bloom_todo_reward(p_todo_id UUID, p_kind TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_day DATE := (now() AT TIME ZONE 'Asia/Shanghai')::date;
  v_ok BOOLEAN := false;
  v_reason TEXT := NULL;
  v_reward INT := 0;
  v_count INT := 0;
  v_rows INT := 0;
  v_todo RECORD;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('create', 'complete') THEN
    RAISE EXCEPTION 'invalid reward kind: %', p_kind USING ERRCODE = '22023';
  END IF;

  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_book (species, unlocked_at)
    SELECT st.species, w.book_seen_at FROM bloom_wallet w, bloom_state st
    WHERE w.id = 1 AND st.id = 1
    ON CONFLICT (species) DO NOTHING;

  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;

  IF p_todo_id IS NULL THEN
    v_reason := 'invalid';
  ELSIF p_kind = 'create' THEN
    SELECT t.id, t.created_by INTO v_todo FROM todos t WHERE t.id = p_todo_id;
    IF NOT FOUND THEN
      v_reason := 'not_found';
    ELSIF v_todo.created_by IS DISTINCT FROM v_uid THEN
      v_reason := 'not_owner';
    ELSE
      v_reward := 1;
    END IF;
  ELSE
    SELECT t.id, t.completed, t.completed_by INTO v_todo FROM todos t WHERE t.id = p_todo_id;
    IF NOT FOUND THEN
      v_reason := 'not_found';
    ELSIF v_todo.completed IS NOT TRUE OR v_todo.completed_by IS DISTINCT FROM v_uid THEN
      v_reason := 'not_completed_by_me';
    ELSE
      v_reward := 2;
    END IF;
  END IF;

  IF v_reward > 0 THEN
    -- 每账号每天每类前 3 个计入
    SELECT count(*)::int INTO v_count FROM bloom_ledger l
      WHERE l.user_id = v_uid AND l.day_key = v_day AND l.reason = p_kind;
    IF v_count >= 3 THEN
      v_reason := 'daily_limit';
    ELSE
      INSERT INTO bloom_ledger (user_id, day_key, reason, ref_id)
        VALUES (v_uid, v_day, p_kind, p_todo_id::text)
        ON CONFLICT DO NOTHING;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      IF v_rows > 0 THEN
        UPDATE bloom_wallet SET fertilizer = fertilizer + v_reward, updated_at = now() WHERE id = 1;
        v_ok := true;
      ELSE
        v_reason := 'already_rewarded';
      END IF;
    END IF;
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

  RETURN v_result || jsonb_build_object('ok', v_ok, 'reason', v_reason, 'reward', v_reward, 'kind', p_kind);
END;
$$;

-- ============================================================
-- RPC 4：手动浇灌（p_kind = 'water' → -1 水滴 / +1 养分；'fertilizer' → -1 化肥 / +3 养分）
--   · 必须 phase = planted 且 nutrients < 30（盛放后按钮置灰，服务端同样拒绝）
--   · 扣减与加养分在同一事务；余额不足返回 ok=false reason='no_resource'（不扣）
--   · 差 1~2 点满 30 时喂化肥：养分封顶 30，超出 1~2 点记入 overflow（下一株余粮）
--   · 首次浇灌把 fed 置 true（花谱「正在养」判据）
-- ============================================================
CREATE OR REPLACE FUNCTION bloom_feed(p_kind TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ok BOOLEAN := false;
  v_reason TEXT := NULL;
  v_add INT := 0;
  v_wallet bloom_wallet%ROWTYPE;
  v_state bloom_state%ROWTYPE;
  v_next INT := 0;
  v_new_nutrients INT := 0;
  v_new_overflow INT := 0;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('water', 'fertilizer') THEN
    RAISE EXCEPTION 'invalid feed kind: %', p_kind USING ERRCODE = '22023';
  END IF;
  v_add := CASE p_kind WHEN 'water' THEN 1 ELSE 3 END;

  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_book (species, unlocked_at)
    SELECT st.species, w.book_seen_at FROM bloom_wallet w, bloom_state st
    WHERE w.id = 1 AND st.id = 1
    ON CONFLICT (species) DO NOTHING;

  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;
  SELECT * INTO v_wallet FROM bloom_wallet WHERE id = 1;
  SELECT * INTO v_state FROM bloom_state WHERE id = 1 FOR UPDATE;

  IF v_state.phase <> 'planted' THEN
    v_reason := 'no_plant';
  ELSIF v_state.nutrients >= 30 THEN
    v_reason := 'full';
  ELSIF (p_kind = 'water' AND v_wallet.water < 1) THEN
    v_reason := 'no_resource';
  ELSIF (p_kind = 'fertilizer' AND v_wallet.fertilizer < 1) THEN
    v_reason := 'no_resource';
  ELSE
    v_next := v_state.nutrients + v_add;
    v_new_nutrients := LEAST(30, v_next);
    v_new_overflow := GREATEST(0, v_next - 30);

    IF p_kind = 'water' THEN
      UPDATE bloom_wallet SET water = water - 1, updated_at = now() WHERE id = 1;
    ELSE
      UPDATE bloom_wallet SET fertilizer = fertilizer - 1, updated_at = now() WHERE id = 1;
    END IF;
    UPDATE bloom_state
      SET nutrients = v_new_nutrients,
          overflow = GREATEST(v_state.overflow, v_new_overflow),
          fed = true,
          updated_at = now()
      WHERE id = 1;
    v_ok := true;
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

  RETURN v_result || jsonb_build_object('ok', v_ok, 'reason', v_reason, 'kind', p_kind, 'gained', v_add);
END;
$$;

-- ============================================================
-- RPC 5：入谱（养分满 30 的植株收进花谱）
--   · 首次入谱写 first_bloom_at；盛开次数 +1；last_bloom_at = now()
--   · 之后：还有未解锁品种 → phase='seedbag'；全部解锁 → phase='choosing'
--   · nutrients 清零；overflow 保留（下一株继承）；species 保留为刚入谱的品种
-- ============================================================
CREATE OR REPLACE FUNCTION bloom_archive()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ok BOOLEAN := false;
  v_reason TEXT := NULL;
  v_state bloom_state%ROWTYPE;
  v_locked INT := 0;
  v_archived TEXT := NULL;
  v_next_count INT := NULL;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_book (species, unlocked_at)
    SELECT st.species, w.book_seen_at FROM bloom_wallet w, bloom_state st
    WHERE w.id = 1 AND st.id = 1
    ON CONFLICT (species) DO NOTHING;

  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;
  SELECT * INTO v_state FROM bloom_state WHERE id = 1 FOR UPDATE;

  IF v_state.phase <> 'planted' THEN
    v_reason := 'no_plant';
  ELSIF v_state.nutrients < 30 THEN
    v_reason := 'not_bloomed';
  ELSE
    v_archived := v_state.species;
    UPDATE bloom_book
      SET bloom_count = bloom_count + 1,
          first_bloom_at = COALESCE(first_bloom_at, now()),
          last_bloom_at = now()
      WHERE species = v_archived;
    IF NOT FOUND THEN
      INSERT INTO bloom_book (species, unlocked_at, first_bloom_at, last_bloom_at, bloom_count)
        VALUES (v_archived, now(), now(), now(), 1);
    END IF;
    SELECT bloom_count INTO v_next_count FROM bloom_book WHERE species = v_archived;

    SELECT count(*)::int INTO v_locked FROM bloom_species sp
      WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key);

    UPDATE bloom_state
      SET phase = CASE WHEN v_locked > 0 THEN 'seedbag' ELSE 'choosing' END,
          nutrients = 0,
          fed = false,
          updated_at = now()
      WHERE id = 1;
    v_ok := true;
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
    'ok', v_ok, 'reason', v_reason, 'archived', v_archived, 'bloomCount', v_next_count);
END;
$$;

-- ============================================================
-- RPC 6：开种子袋（phase='seedbag' 才可开）
--   · 从 bloom_species 中尚未解锁（不在 bloom_book）的品种里随机抽 1 种
--   · 不花钱、不重复、不落空（没有可抽时退化为 choosing，不下发任何奖励）
--   · 抽到后直接落土：species=抽中品种、nutrients=继承余粮、overflow 清零、fed=false
--   · 入谱即解锁：INSERT bloom_book（unlocked_at=now() > book_seen_at ⇒ 花谱金点亮起）
-- ============================================================
CREATE OR REPLACE FUNCTION bloom_open_seedbag()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ok BOOLEAN := false;
  v_reason TEXT := NULL;
  v_state bloom_state%ROWTYPE;
  v_drawn TEXT := NULL;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_book (species, unlocked_at)
    SELECT st.species, w.book_seen_at FROM bloom_wallet w, bloom_state st
    WHERE w.id = 1 AND st.id = 1
    ON CONFLICT (species) DO NOTHING;

  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;
  SELECT * INTO v_state FROM bloom_state WHERE id = 1 FOR UPDATE;

  IF v_state.phase <> 'seedbag' THEN
    v_reason := 'no_seedbag';
  ELSE
    SELECT sp.species_key INTO v_drawn
      FROM bloom_species sp
      WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key)
      ORDER BY random()
      LIMIT 1;
    IF v_drawn IS NULL THEN
      -- 不落空：没有可抽品种时直接切到自选阶段
      UPDATE bloom_state SET phase = 'choosing', updated_at = now() WHERE id = 1;
      v_reason := 'empty_pool';
    ELSE
      INSERT INTO bloom_book (species, unlocked_at)
        VALUES (v_drawn, now())
        ON CONFLICT (species) DO NOTHING;
      UPDATE bloom_state
        SET phase = 'planted',
            species = v_drawn,
            nutrients = v_state.overflow,
            overflow = 0,
            fed = false,
            updated_at = now()
        WHERE id = 1;
      v_ok := true;
    END IF;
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

  RETURN v_result || jsonb_build_object('ok', v_ok, 'reason', v_reason, 'drawn', v_drawn);
END;
$$;

-- ============================================================
-- RPC 7：自选下一株（phase='choosing' 且全部品种已解锁时才可调用）
--   · 选中即直接种下：species=p_species、nutrients=继承余粮、overflow 清零、fed=false
-- ============================================================
CREATE OR REPLACE FUNCTION bloom_choose_species(p_species TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ok BOOLEAN := false;
  v_reason TEXT := NULL;
  v_state bloom_state%ROWTYPE;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_book (species, unlocked_at)
    SELECT st.species, w.book_seen_at FROM bloom_wallet w, bloom_state st
    WHERE w.id = 1 AND st.id = 1
    ON CONFLICT (species) DO NOTHING;

  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;
  SELECT * INTO v_state FROM bloom_state WHERE id = 1 FOR UPDATE;

  IF v_state.phase <> 'choosing' THEN
    v_reason := 'not_choosing';
  ELSIF p_species IS NULL OR NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = p_species) THEN
    v_reason := 'locked';
  ELSE
    UPDATE bloom_state
      SET phase = 'planted',
          species = p_species,
          nutrients = v_state.overflow,
          overflow = 0,
          fed = false,
          updated_at = now()
      WHERE id = 1;
    v_ok := true;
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

  RETURN v_result || jsonb_build_object('ok', v_ok, 'reason', v_reason, 'planted', p_species);
END;
$$;

-- ============================================================
-- RPC 8：花谱已看（打开花谱时调用 → 清掉书本金点）
-- ============================================================
CREATE OR REPLACE FUNCTION bloom_mark_book_seen()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_book (species, unlocked_at)
    SELECT st.species, w.book_seen_at FROM bloom_wallet w, bloom_state st
    WHERE w.id = 1 AND st.id = 1
    ON CONFLICT (species) DO NOTHING;

  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;
  UPDATE bloom_wallet SET book_seen_at = now(), updated_at = now() WHERE id = 1;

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

  RETURN v_result;
END;
$$;

-- ===== 9. 函数执行权限：只给登录用户与 service_role =====
-- 必须带 public（默认 EXECUTE 授予 PUBLIC；只 revoke anon 是空动作）
REVOKE ALL ON FUNCTION bloom_get_state() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_daily_login() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_todo_reward(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_feed(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_archive() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_open_seedbag() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_choose_species(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_mark_book_seen() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION bloom_get_state() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_daily_login() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_todo_reward(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_feed(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_archive() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_open_seedbag() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_choose_species(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_mark_book_seen() TO authenticated, service_role;

-- ===== 10. 验证（可选，执行后应看到 5 个品种 + 1 行钱包 + 1 行植株 + 玫瑰花谱行）=====
-- SELECT species_key, display_name FROM bloom_species ORDER BY sort_order;
-- SELECT * FROM bloom_wallet;
-- SELECT * FROM bloom_state;
-- SELECT * FROM bloom_book;
