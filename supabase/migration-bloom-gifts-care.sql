-- ============================================================
-- 迁移：「你们的花」花房改版 —— 照料事件 + 花礼（送花 / 收花）（生产/测试通用；2026-12-24）
--
-- 变更（接在 supabase/migration-bloom-terminal-cleanup.sql 之后）：
--   1. bloom_state.care_events JSONB NOT NULL DEFAULT '[]'::jsonb
--        最近 30 条浇水/施肥事件 [{actor: uuid, kind: 'water'|'fertilizer', at: epoch_ms}]。
--        · bloom_feed 成功时追加（保留最近 30 条，新动作在末尾 → 前端倒序取最近 3 条显示）
--        · bloom_archive / bloom_open_seedbag（换花/开袋/落终局）清空为 []
--        · 老数据默认空数组：**不伪造历史**（前端 0 条即留空占位）
--   2. bloom_gifts 花礼表（送花 / 收花）
--        · 只能送已盛开品种（服务端校验 bloom_book.bloom_count > 0）
--        · 每人每天限送 1 朵：唯一索引 uq_bloom_gifts_sender_day (sender_id, day_key)
--          （day_key 按 Asia/Shanghai 自然日切分）
--        · 对方有未拆花礼时不可叠送：唯一索引 uq_bloom_gifts_unaccepted_recipient
--          (recipient_id) WHERE accepted_at IS NULL
--        · 收下只记 accepted_at（不消耗花谱、不设过期、无留言字段）
--        · RLS 启用，仅 authenticated SELECT；写只走 SECURITY DEFINER RPC
--        · Realtime publication 加入 bloom_gifts；前端在**独立频道**订阅，
--          且仅在快照含 gift 字段（数据层确认表可读）后才建立（防部署窗口整条频道静默失效）
--   3. 重建 6 个既有 RPC + 新增 2 个花礼 RPC，共 8 个生产 RPC：
--        bloom_get_state / bloom_daily_login / bloom_todo_reward / bloom_feed /
--        bloom_archive / bloom_open_seedbag / bloom_send_gift / bloom_accept_gift
--        · 快照统一含 state.careEvents 与 gift:{incoming, outgoingUnopened, sentToday, received}
--        · 其余 RPC 复用 bloom_get_state() 组装同构快照（避免快照字段漂移）
--        · 所有 RPC 维持 REVOKE PUBLIC, anon 后仅 GRANT authenticated / service_role
--
-- 兼容性：旧快照/旧客户端忽略新增字段仍可运行；新前端在未执行本迁移时（快照无 gift 字段）
--   不订阅花礼频道、不显示花礼入口；送花/收花 RPC 不存在时只在面板内提示失败，不弹成功提示。
--   生产升级时请与前端发布同批执行（先迁移、后前端发布）。
--
-- 幂等：ADD COLUMN IF NOT EXISTS / CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS /
--       DROP POLICY IF EXISTS / CREATE OR REPLACE FUNCTION / ON CONFLICT，可重复执行（apply-sql 会自证）。
-- 执行（先测试库验证，再生产库；生产写入需 --confirm 逐字文件名）：
--   node scripts/apply-sql.mjs supabase/migration-bloom-gifts-care.sql --project test --apply
--   node scripts/apply-sql.mjs supabase/migration-bloom-gifts-care.sql --project prod --apply --confirm migration-bloom-gifts-care.sql
-- ============================================================

-- ===== 1. 照料事件列 =====
ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS care_events JSONB NOT NULL DEFAULT '[]'::jsonb;
COMMENT ON COLUMN bloom_state.care_events IS '最近 30 条浇水/施肥照料事件 [{actor, kind, at}]；换花/入谱/开袋/测试重置清空，不伪造历史';

-- ===== 2. 花礼表 =====
CREATE TABLE IF NOT EXISTS bloom_gifts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  species      TEXT NOT NULL REFERENCES bloom_species(species_key),
  day_key      DATE NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at  TIMESTAMPTZ,
  CHECK (sender_id <> recipient_id)
);

-- 每人每天限送 1 朵（发送者维度，Asia/Shanghai 自然日）
CREATE UNIQUE INDEX IF NOT EXISTS uq_bloom_gifts_sender_day
  ON bloom_gifts (sender_id, day_key);
-- 对方有未拆花礼时不可叠送（每位收花人最多 1 朵未拆）
CREATE UNIQUE INDEX IF NOT EXISTS uq_bloom_gifts_unaccepted_recipient
  ON bloom_gifts (recipient_id) WHERE accepted_at IS NULL;
-- 收花人查询已收花礼（花谱「X 送的」小标）
CREATE INDEX IF NOT EXISTS idx_bloom_gifts_recipient_accepted
  ON bloom_gifts (recipient_id, accepted_at DESC);

-- RLS：仅登录用户可读；写只走 RPC
ALTER TABLE bloom_gifts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "bloom_gifts_select_auth" ON bloom_gifts;
CREATE POLICY "bloom_gifts_select_auth" ON bloom_gifts
  FOR SELECT TO authenticated USING (true);

-- Realtime：加入 publication（幂等）
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'bloom_gifts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE bloom_gifts;
  END IF;
END $$;

-- ===== 3. RPC 1：读取完整状态快照（含 careEvents 与 gift）=====
--   返回 { wallet:{water,fertilizer},
--          state:{phase,species,nutrients,overflow,fed,careEvents:[{actor,kind,at}]},
--          book:[{species,unlockedAt,firstBloomAt,lastBloomAt,bloomCount,status}],
--          lockedCount,
--          gift:{ incoming:{id,species,senderId,createdAt}|null,
--                 outgoingUnopened:boolean, sentToday:boolean,
--                 received:[{species,senderId,createdAt,acceptedAt}] } }
CREATE OR REPLACE FUNCTION bloom_get_state()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_day DATE := (now() AT TIME ZONE 'Asia/Shanghai')::date;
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
      'overflow', st.overflow, 'fed', st.fed,
      'careEvents', COALESCE(st.care_events, '[]'::jsonb)),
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
    )
  ) INTO v_result
  FROM bloom_wallet w, bloom_state st
  WHERE w.id = 1 AND st.id = 1;

  RETURN v_result;
END;
$$;

-- ===== 4. RPC 2：每日登录入账（+1 水滴，每账号每天一次，幂等）=====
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

  INSERT INTO bloom_ledger (user_id, day_key, reason, ref_id)
    VALUES (v_uid, v_day, 'login', 'login')
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows > 0 THEN
    UPDATE bloom_wallet SET water = water + 1, updated_at = now() WHERE id = 1;
    v_granted := true;
  END IF;

  RETURN bloom_get_state() || jsonb_build_object('granted', v_granted);
END;
$$;

-- ===== 5. RPC 3：待办入账（create +1 花肥 / complete +2 花肥）=====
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

  RETURN bloom_get_state() || jsonb_build_object(
    'ok', v_ok, 'reason', v_reason, 'reward', v_reward, 'kind', p_kind);
END;
$$;

-- ===== 6. RPC 4：手动浇灌（water -1 水/+1 养分；fertilizer -1 肥/+3 养分）=====
--   · 成功时追加照料事件并把 care_events 裁剪到最近 30 条
--   · 差 1~2 点满 30 时喂花肥：养分封顶 30，超出 1~2 点记入 overflow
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
  v_events JSONB;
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

    -- 照料事件：追加本次喂养并保留最近 30 条（按时间正序，末尾最新）
    v_events := COALESCE(v_state.care_events, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'actor', v_uid,
      'kind', p_kind,
      'at', (extract(epoch FROM now()) * 1000)::bigint
    ));
    IF jsonb_array_length(v_events) > 30 THEN
      SELECT COALESCE(jsonb_agg(e ORDER BY ord), '[]'::jsonb) INTO v_events
      FROM (
        SELECT e, ord
        FROM jsonb_array_elements(v_events) WITH ORDINALITY AS t(e, ord)
        ORDER BY ord DESC
        LIMIT 30
      ) s;
    END IF;

    IF p_kind = 'water' THEN
      UPDATE bloom_wallet SET water = water - 1, updated_at = now() WHERE id = 1;
    ELSE
      UPDATE bloom_wallet SET fertilizer = fertilizer - 1, updated_at = now() WHERE id = 1;
    END IF;
    UPDATE bloom_state
      SET nutrients = v_new_nutrients,
          overflow = GREATEST(v_state.overflow, v_new_overflow),
          fed = true,
          care_events = v_events,
          updated_at = now()
      WHERE id = 1;
    v_ok := true;
  END IF;

  RETURN bloom_get_state() || jsonb_build_object(
    'ok', v_ok, 'reason', v_reason, 'kind', p_kind, 'gained', v_add);
END;
$$;

-- ===== 7. RPC 5：入谱（满 30 的植株收进花谱）=====
--   · 清空 care_events、nutrients 清零、overflow 保留
--   · 还有未解锁品种 → phase='seedbag'；全部解锁 → phase='done'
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
          care_events = '[]'::jsonb,
          updated_at = now()
      WHERE id = 1;
    v_ok := true;
  END IF;

  RETURN bloom_get_state() || jsonb_build_object(
    'ok', v_ok, 'reason', v_reason, 'archived', v_archived, 'bloomCount', v_next_count);
END;
$$;

-- ===== 8. RPC 6：开种子袋（换花并清空照料事件）=====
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
      UPDATE bloom_state
        SET phase = 'done', care_events = '[]'::jsonb, updated_at = now()
        WHERE id = 1;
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
            care_events = '[]'::jsonb,
            updated_at = now()
        WHERE id = 1;
      v_ok := true;
    END IF;
  END IF;

  RETURN bloom_get_state() || jsonb_build_object(
    'ok', v_ok, 'reason', v_reason, 'drawn', v_drawn);
END;
$$;

-- ===== 9. RPC 7：送一朵花（花礼）=====
--   · 只能送已盛开品种；接收者须存在且非本人
--   · 每人每天限送 1 朵；对方有未拆花礼时不可叠送（唯一索引硬保证）
CREATE OR REPLACE FUNCTION bloom_send_gift(p_species TEXT, p_recipient_id UUID)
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
  v_gift_id UUID := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  INSERT INTO bloom_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;

  IF p_species IS NULL OR NOT EXISTS (
    SELECT 1 FROM bloom_species sp WHERE sp.species_key = p_species
  ) THEN
    v_reason := 'invalid_species';
  ELSIF p_recipient_id IS NULL OR p_recipient_id = v_uid OR NOT EXISTS (
    SELECT 1 FROM profiles p WHERE p.id = p_recipient_id
  ) THEN
    v_reason := 'invalid_recipient';
  ELSIF NOT EXISTS (
    SELECT 1 FROM bloom_book b WHERE b.species = p_species AND b.bloom_count > 0
  ) THEN
    v_reason := 'not_bloomed';
  ELSIF EXISTS (
    SELECT 1 FROM bloom_gifts g WHERE g.sender_id = v_uid AND g.day_key = v_day
  ) THEN
    v_reason := 'daily_limit';
  ELSIF EXISTS (
    SELECT 1 FROM bloom_gifts g WHERE g.recipient_id = p_recipient_id AND g.accepted_at IS NULL
  ) THEN
    v_reason := 'recipient_has_unopened';
  ELSE
    BEGIN
      INSERT INTO bloom_gifts (sender_id, recipient_id, species, day_key)
        VALUES (v_uid, p_recipient_id, p_species, v_day)
        RETURNING id INTO v_gift_id;
      v_ok := true;
    EXCEPTION WHEN unique_violation THEN
      v_gift_id := NULL;
      IF EXISTS (
        SELECT 1 FROM bloom_gifts g WHERE g.sender_id = v_uid AND g.day_key = v_day
      ) THEN
        v_reason := 'daily_limit';
      ELSE
        v_reason := 'recipient_has_unopened';
      END IF;
    END;
  END IF;

  RETURN bloom_get_state() || jsonb_build_object(
    'ok', v_ok, 'reason', v_reason, 'giftId', v_gift_id, 'species', p_species);
END;
$$;

-- ===== 10. RPC 8：收下一朵花（花礼）=====
--   · 仅接收者可收；置 accepted_at（不消耗花谱、不设过期）
--   · 已收/不存在返回 ok=false 不重复写（仍返回最新快照）
CREATE OR REPLACE FUNCTION bloom_accept_gift(p_gift_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ok BOOLEAN := false;
  v_reason TEXT := NULL;
  v_gift bloom_gifts%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  INSERT INTO bloom_wallet (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  PERFORM 1 FROM bloom_wallet WHERE id = 1 FOR UPDATE;

  IF p_gift_id IS NULL THEN
    v_reason := 'invalid';
  ELSE
    SELECT * INTO v_gift FROM bloom_gifts g WHERE g.id = p_gift_id FOR UPDATE;
    IF NOT FOUND OR v_gift.recipient_id IS DISTINCT FROM v_uid THEN
      v_reason := 'not_found';
    ELSIF v_gift.accepted_at IS NOT NULL THEN
      v_reason := 'already_accepted';
    ELSE
      UPDATE bloom_gifts SET accepted_at = now() WHERE id = p_gift_id;
      v_ok := true;
    END IF;
  END IF;

  RETURN bloom_get_state() || jsonb_build_object(
    'ok', v_ok, 'reason', v_reason, 'giftId', p_gift_id);
END;
$$;

-- ===== 11. 函数执行权限：只给登录用户与 service_role =====
-- 必须带 public（默认 EXECUTE 授予 PUBLIC；只 revoke anon 是空动作）
REVOKE ALL ON FUNCTION bloom_get_state() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_daily_login() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_todo_reward(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_feed(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_archive() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_open_seedbag() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_send_gift(TEXT, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION bloom_accept_gift(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION bloom_get_state() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_daily_login() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_todo_reward(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_feed(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_archive() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_open_seedbag() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_send_gift(TEXT, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION bloom_accept_gift(UUID) TO authenticated, service_role;

-- ===== 12. 验证（可选）=====
-- SELECT phase, jsonb_array_length(care_events) AS care_count FROM bloom_state;
-- SELECT count(*) FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'bloom_gifts';
-- SELECT proname, has_function_privilege('anon', oid, 'EXECUTE') AS anon_exec
--   FROM pg_proc WHERE proname LIKE 'bloom_%' ORDER BY proname;
