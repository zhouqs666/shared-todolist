-- ============================================================
-- 迁移：「你们的花」去自选品种 / 去共享金点 / 终局态 done（生产/测试通用；2026-12-24）
--
-- 变更（接在 supabase/migration-bloom-gameplay.sql 与 migration-bloom-species-expand.sql 之后）：
--   1. bloom_state.phase：去掉 choosing，新增终局态 done
--        planted —— 土里有植株（nutrients 0~30；到 30 即完全盛放、等待入谱）
--        seedbag —— 刚完成入谱、仍有未解锁品种：等待开种子袋
--        done    —— 全部 30 种已解锁并完成入谱：空土堆终局（等「更多新花」）
--      历史 phase='choosing' 行统一折算为 done。
--   2. bloom_wallet：删除共享金点字段 book_seen_at（新花引导改由前端按人 × 按花记入本机
--      localStorage，不再有共享已看状态）。
--   3. 删除 RPC：bloom_choose_species(TEXT)（自选品种下线）、bloom_mark_book_seen()（金点下线）。
--   4. 重建 6 个 RPC（均去掉快照里的 newUnlock 字段，懒初始化解锁时间改用 now()）：
--        bloom_get_state / bloom_daily_login / bloom_todo_reward /
--        bloom_feed / bloom_archive / bloom_open_seedbag
--      · bloom_archive：全部解锁时进入 done（不再进入 choosing）
--      · bloom_open_seedbag：
--          - 允许 phase='seedbag'，也允许「终局 done 且仍有未解锁品种」时开袋（后续扩充花种用）
--          - 抽到即解锁入谱（unlocked_at = now()）并落土，overflow 继承为初始养分
--          - 没有可抽品种（empty_pool）时不落空，统一落到 done
--      · 快照统一为 { wallet, state, book, lockedCount } + 操作结果（不再返回 newUnlock）
--
-- 兼容性：旧客户端若仍调用 bloom_choose_species / bloom_mark_book_seen 会收到函数不存在错误，
--   前端调用处已同步移除并 catch 静默；生产升级时请与前端发布同批执行。
--
-- 安全模型不变：表 RLS 仅 SELECT；写只走 SECURITY DEFINER RPC；REVOKE PUBLIC/anon，
--   只 GRANT authenticated / service_role。
--
-- 幂等：DROP ... IF EXISTS / CREATE OR REPLACE / IF EXISTS / ON CONFLICT，可重复执行（apply-sql 会自证）。
-- 执行（先测试库验证，再生产库；生产写入需 --confirm 逐字文件名）：
--   node scripts/apply-sql.mjs supabase/migration-bloom-terminal-cleanup.sql --project test --apply
--   node scripts/apply-sql.mjs supabase/migration-bloom-terminal-cleanup.sql --project prod --apply --confirm migration-bloom-terminal-cleanup.sql
-- ============================================================

-- ===== 1. 旧 RPC 下线（先删除，避免后续 DROP COLUMN 留下失效引用）=====
DROP FUNCTION IF EXISTS bloom_choose_species(TEXT);
DROP FUNCTION IF EXISTS bloom_mark_book_seen();

-- ===== 2. phase 约束：choosing → done =====
ALTER TABLE bloom_state DROP CONSTRAINT IF EXISTS bloom_state_phase_check;
UPDATE bloom_state SET phase = 'done' WHERE phase = 'choosing';
ALTER TABLE bloom_state DROP CONSTRAINT IF EXISTS bloom_state_phase_check;
ALTER TABLE bloom_state ADD CONSTRAINT bloom_state_phase_check
  CHECK (phase IN ('planted', 'seedbag', 'done'));

-- ===== 3. 去掉共享金点字段 =====
ALTER TABLE bloom_wallet DROP COLUMN IF EXISTS book_seen_at;

-- ===== 4. 重建 6 个 RPC（不含 newUnlock / book_seen_at）=====

-- RPC 1：读取完整状态快照
--   返回 { wallet:{water,fertilizer}, state:{phase,species,nutrients,overflow,fed},
--          book:[{species,unlockedAt,firstBloomAt,lastBloomAt,bloomCount,status}],
--          lockedCount }
--   status: 'bloomed'（已盛开，bloom_count>0） / 'growing'（当前在养且已开始养） / 'waiting'（待盛开）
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
    SELECT st.species, now() FROM bloom_state st
    WHERE st.id = 1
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
    'lockedCount', (SELECT count(*)::int FROM bloom_species sp
                    WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key))
  ) INTO v_result
  FROM bloom_wallet w, bloom_state st
  WHERE w.id = 1 AND st.id = 1;

  RETURN v_result;
END;
$$;

-- RPC 2：每日登录入账（+1 水滴，每账号每天一次，幂等）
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
    SELECT st.species, now() FROM bloom_state st
    WHERE st.id = 1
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
    'lockedCount', (SELECT count(*)::int FROM bloom_species sp
                    WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key))
  ) INTO v_result
  FROM bloom_wallet w, bloom_state st
  WHERE w.id = 1 AND st.id = 1;

  RETURN v_result || jsonb_build_object('granted', v_granted);
END;
$$;

-- RPC 3：待办入账（p_kind = 'create' → +1 花肥；'complete' → +2 花肥）
--   服务端校验：create 需 created_by = 当前账号；complete 需 completed=true 且 completed_by = 当前账号
--   幂等：每个待办每种行为只入账一次；每账号每天前 3 个新建 / 前 3 个完成计入（超出静默不计）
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
    SELECT st.species, now() FROM bloom_state st
    WHERE st.id = 1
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
    'lockedCount', (SELECT count(*)::int FROM bloom_species sp
                    WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key))
  ) INTO v_result
  FROM bloom_wallet w, bloom_state st
  WHERE w.id = 1 AND st.id = 1;

  RETURN v_result || jsonb_build_object('ok', v_ok, 'reason', v_reason, 'reward', v_reward, 'kind', p_kind);
END;
$$;

-- RPC 4：手动浇灌（p_kind = 'water' → -1 水滴 / +1 养分；'fertilizer' → -1 花肥 / +3 养分）
--   · 必须 phase = planted 且 nutrients < 30（盛放后置灰，服务端同样拒绝）
--   · 扣减与加养分在同一事务；余额不足返回 ok=false reason='no_resource'（不扣）
--   · 差 1~2 点满 30 时喂花肥：养分封顶 30，超出 1~2 点记入 overflow（下一株余粮）
--   · 首次浇灌把 fed 置 true（花谱「正在养」判据）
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
    SELECT st.species, now() FROM bloom_state st
    WHERE st.id = 1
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
    'lockedCount', (SELECT count(*)::int FROM bloom_species sp
                    WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key))
  ) INTO v_result
  FROM bloom_wallet w, bloom_state st
  WHERE w.id = 1 AND st.id = 1;

  RETURN v_result || jsonb_build_object('ok', v_ok, 'reason', v_reason, 'kind', p_kind, 'gained', v_add);
END;
$$;

-- RPC 5：入谱（养分满 30 的植株收进花谱）
--   · 首次入谱写 first_bloom_at；盛开次数 +1；last_bloom_at = now()
--   · 之后：还有未解锁品种 → phase='seedbag'；全部解锁 → phase='done'（终局）
--   · nutrients 清零；overflow 保留（下一株继承）；species 保留为刚入谱的品种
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
    SELECT st.species, now() FROM bloom_state st
    WHERE st.id = 1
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
      SET phase = CASE WHEN v_locked > 0 THEN 'seedbag' ELSE 'done' END,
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
    'lockedCount', (SELECT count(*)::int FROM bloom_species sp
                    WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key))
  ) INTO v_result
  FROM bloom_wallet w, bloom_state st
  WHERE w.id = 1 AND st.id = 1;

  RETURN v_result || jsonb_build_object(
    'ok', v_ok, 'reason', v_reason, 'archived', v_archived, 'bloomCount', v_next_count);
END;
$$;

-- RPC 6：开种子袋
--   · 允许 phase='seedbag'；也允许终局 phase='done' 且目录里仍有未解锁品种（后续扩充花种）
--   · 从 bloom_species 中尚未解锁（不在 bloom_book）的品种里随机抽 1 种
--   · 不花钱、不重复、不落空（没有可抽时统一落到 done，不下发任何奖励）
--   · 抽到后直接落土：species=抽中品种、nutrients=继承余粮、overflow 清零、fed=false
--   · 抽到即解锁：INSERT bloom_book（unlocked_at=now()；前端按「盛放入谱」状态判断新花引导）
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
    SELECT st.species, now() FROM bloom_state st
    WHERE st.id = 1
    ON CONFLICT (species) DO NOTHING;

  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;
  SELECT * INTO v_state FROM bloom_state WHERE id = 1 FOR UPDATE;

  IF v_state.phase <> 'seedbag' AND NOT (
    v_state.phase = 'done' AND EXISTS (
      SELECT 1 FROM bloom_species sp
      WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key)
    )
  ) THEN
    v_reason := 'no_seedbag';
  ELSE
    SELECT sp.species_key INTO v_drawn
      FROM bloom_species sp
      WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key)
      ORDER BY random()
      LIMIT 1;
    IF v_drawn IS NULL THEN
      -- 不落空：没有可抽品种时统一落到终局（seedbag 边界态也收敛到 done）
      UPDATE bloom_state SET phase = 'done', updated_at = now() WHERE id = 1;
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
    'lockedCount', (SELECT count(*)::int FROM bloom_species sp
                    WHERE NOT EXISTS (SELECT 1 FROM bloom_book b WHERE b.species = sp.species_key))
  ) INTO v_result
  FROM bloom_wallet w, bloom_state st
  WHERE w.id = 1 AND st.id = 1;

  RETURN v_result || jsonb_build_object('ok', v_ok, 'reason', v_reason, 'drawn', v_drawn);
END;
$$;

-- ===== 5. 函数执行权限：只给登录用户与 service_role =====
-- 必须带 public（默认 EXECUTE 授予 PUBLIC；只 revoke anon 是空动作）
REVOKE ALL ON FUNCTION bloom_get_state() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_daily_login() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_todo_reward(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_feed(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_archive() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_open_seedbag() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION bloom_get_state() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_daily_login() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_todo_reward(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_feed(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_archive() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_open_seedbag() TO authenticated, service_role;

-- ===== 6. 验证（可选）=====
-- SELECT phase, count(*) FROM bloom_state GROUP BY phase;
-- SELECT column_name FROM information_schema.columns WHERE table_name = 'bloom_wallet' ORDER BY ordinal_position;
-- SELECT proname FROM pg_proc WHERE proname LIKE 'bloom_%' ORDER BY proname;
