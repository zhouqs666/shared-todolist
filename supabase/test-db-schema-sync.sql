-- ============================================
-- 测试库 schema 补齐（幂等，可重复执行）
--
-- 背景（2026-09-14 血泪教训）：
--   测试库 schema 落后于迁移 → App 的 listTodos() 查询带 .order('pinned')，
--   而测试库 todos 没有 pinned 列 → PostgREST 报 42703（column does not exist）
--   → 整个列表请求失败 → 界面静默显示「空列表」。
--   E2E 侧表现为「元素找不到 / 期望 true 收到 false」，极易误判成元素定位或
--   时序问题（实际排查烧了好几轮 CI）。
--
-- 执行位置：测试项目 Supabase Dashboard → SQL Editor → 粘贴全部 → Run
-- 对应生产迁移：migration-pin.sql / migration-blindbox-stickers.sql /
--              migration-multi-images.sql / migration-add-last-seen.sql /
--              migration-login-count-glow.sql / migration-achievements.sql
-- 校验：cd app-e2e && node scripts/check-test-schema.mjs（应输出 ✅ 无漂移）
-- ============================================

-- ===== 1. todos 缺列（App 查询/写入依赖）=====

-- pinned：置顶。缺失会让 listTodos 的 ORDER BY 整体报错（本次故障根因）
ALTER TABLE todos ADD COLUMN IF NOT EXISTS pinned BOOLEAN DEFAULT false;
COMMENT ON COLUMN todos.pinned IS '是否置顶，置顶项显示在列表最上方';

-- rarity / rarity_seen：盲盒隐藏款
ALTER TABLE todos ADD COLUMN IF NOT EXISTS rarity TEXT;
ALTER TABLE todos ADD COLUMN IF NOT EXISTS rarity_seen BOOLEAN NOT NULL DEFAULT true;
COMMENT ON COLUMN todos.rarity IS '稀有度：common(普通)/rare(稀有)/epic(史诗)/legendary(传说)。隐藏款盲盒功能';

-- image_paths：多图附件（image_path 单图列测试库已存在）
ALTER TABLE todos ADD COLUMN IF NOT EXISTS image_paths JSONB;

-- ===== 2. pinned 复合索引（与生产一致）=====
CREATE INDEX IF NOT EXISTS idx_todos_pinned_completed_created
  ON todos (pinned DESC, completed ASC, created_at DESC);

-- ===== 3. profiles 缺列 =====
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS login_count_for_partner INT NOT NULL DEFAULT 0;

-- ===== 4. stickers 表：收集图鉴（两人共享）=====
CREATE TABLE IF NOT EXISTS stickers (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sticker_key TEXT NOT NULL,
  rarity      TEXT NOT NULL CHECK (rarity IN ('rare','epic','legendary')),
  unlocked_by UUID NOT NULL REFERENCES auth.users(id),
  todo_id     UUID REFERENCES todos(id) ON DELETE SET NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sticker_key)
);

CREATE INDEX IF NOT EXISTS idx_stickers_rarity ON stickers (rarity);

ALTER TABLE stickers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "stickers_select_auth" ON stickers;
CREATE POLICY "stickers_select_auth" ON stickers
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "stickers_insert_auth" ON stickers;
CREATE POLICY "stickers_insert_auth" ON stickers
  FOR INSERT TO authenticated WITH CHECK (unlocked_by = auth.uid());
DROP POLICY IF EXISTS "stickers_update_auth" ON stickers;
CREATE POLICY "stickers_update_auth" ON stickers
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "stickers_delete_auth" ON stickers;
CREATE POLICY "stickers_delete_auth" ON stickers
  FOR DELETE TO authenticated USING (true);

-- ===== 5. 启用 Realtime（幂等写法，重复执行不报错）=====
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'stickers'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE stickers;
  END IF;
END $$;

-- ===== 6. RPC 函数（migration-login-count-glow.sql）=====
-- 遗漏后果：App 冷启动调用 increment_login_count 拿到 404，爱心光晕计数失效。
-- 契约检查器原先只校验表/列，漏了这个（假绿），现已补上函数维度。
CREATE OR REPLACE FUNCTION increment_login_count(target_uid UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE profiles SET login_count_for_partner = login_count_for_partner + 1
    WHERE id = target_uid;
END;
$$;

CREATE OR REPLACE FUNCTION consume_login_count(target_uid UUID)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  consumed INT;
BEGIN
  SELECT login_count_for_partner INTO consumed
    FROM profiles WHERE id = target_uid;
  IF consumed IS NULL THEN
    RETURN 0;
  END IF;
  UPDATE profiles SET login_count_for_partner = 0 WHERE id = target_uid;
  RETURN consumed;
END;
$$;

-- ⚠️ 只有 GRANT 是不够的：函数 EXECUTE 默认授予 PUBLIC，必须**先收回 PUBLIC/anon**
--    再显式授予目标角色（只 revoke anon 是空动作 —— 实测过）。
--    2026-09-16 之前这里只有下面两行 GRANT，看着像加固，实际 anon 仍可调用（未登录可写 profiles）。
REVOKE EXECUTE ON FUNCTION increment_login_count(UUID) FROM public, anon;
REVOKE EXECUTE ON FUNCTION consume_login_count(UUID) FROM public, anon;
GRANT EXECUTE ON FUNCTION increment_login_count(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION consume_login_count(UUID) TO authenticated, service_role;

-- ===== 8. 待办留言板（migration-add-todo-comments.sql）=====
-- 遗漏后果：新版前端读不到两张表 → 留言功能整体不可见（拉取静默降级，其余功能不受影响）。
-- 注意：本段只建表，**不含**历史 completed_note 搬迁（搬迁是生产数据动作，
--       测试库没有历史备注，需要时用 apply-sql.mjs 跑完整迁移即可）。
CREATE TABLE IF NOT EXISTS todo_comments (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  todo_id    UUID NOT NULL REFERENCES todos(id) ON DELETE CASCADE,
  author_id  UUID NOT NULL REFERENCES auth.users(id),
  parent_id  UUID REFERENCES todo_comments(id) ON DELETE SET NULL,
  content    TEXT NOT NULL CHECK (char_length(content) <= 100),
  edited_at  TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_todo_comments_todo
  ON todo_comments (todo_id, created_at);

ALTER TABLE todo_comments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "todo_comments_select_auth" ON todo_comments;
CREATE POLICY "todo_comments_select_auth" ON todo_comments
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "todo_comments_insert_auth" ON todo_comments;
CREATE POLICY "todo_comments_insert_auth" ON todo_comments
  FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());
DROP POLICY IF EXISTS "todo_comments_update_auth" ON todo_comments;
CREATE POLICY "todo_comments_update_auth" ON todo_comments
  FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());
DROP POLICY IF EXISTS "todo_comments_delete_auth" ON todo_comments;
CREATE POLICY "todo_comments_delete_auth" ON todo_comments
  FOR DELETE TO authenticated USING (author_id = auth.uid());

CREATE TABLE IF NOT EXISTS comment_likes (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id UUID NOT NULL REFERENCES todo_comments(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (comment_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_comment_likes_comment ON comment_likes (comment_id);

ALTER TABLE comment_likes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "comment_likes_select_auth" ON comment_likes;
CREATE POLICY "comment_likes_select_auth" ON comment_likes
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "comment_likes_insert_auth" ON comment_likes;
CREATE POLICY "comment_likes_insert_auth" ON comment_likes
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "comment_likes_delete_auth" ON comment_likes;
CREATE POLICY "comment_likes_delete_auth" ON comment_likes
  FOR DELETE TO authenticated USING (user_id = auth.uid());

ALTER TABLE todo_comments REPLICA IDENTITY FULL;
ALTER TABLE comment_likes REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'todo_comments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE todo_comments;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'comment_likes'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE comment_likes;
  END IF;
END $$;

-- ===== 9. 成就（migration-achievements.sql，F-21）=====
-- 遗漏后果：成就视图/判定整体不可用（db.listAchievements 静默降级为空，其余功能正常）。
-- ⚠️ 函数体**不在此重复定义**（六个 RPC 见 migration-achievements.sql，避免两份真相）：
--    需要补齐函数时直接执行
--    node scripts/apply-sql.mjs supabase/migration-achievements.sql --project test --apply
CREATE TABLE IF NOT EXISTS achievements (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key             TEXT NOT NULL,
  stage           SMALLINT NOT NULL DEFAULT 0,
  triggered_by    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  unlocked_at     TIMESTAMPTZ,
  upgraded_at     TIMESTAMPTZ,
  merged_at       TIMESTAMPTZ,
  last_counted_at TIMESTAMPTZ,
  progress        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (key)
);

CREATE TABLE IF NOT EXISTS achievement_progress (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  achievement_key TEXT NOT NULL,
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  value           INT NOT NULL DEFAULT 0,
  observed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (achievement_key, user_id)
);

CREATE INDEX IF NOT EXISTS idx_achievement_progress_key ON achievement_progress (achievement_key);

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS total_open_count INT NOT NULL DEFAULT 0;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS equipped_title TEXT;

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

ALTER TABLE achievements REPLICA IDENTITY FULL;
ALTER TABLE achievement_progress REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'achievements'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE achievements;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'achievement_progress'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE achievement_progress;
  END IF;
END $$;

-- ===== 6b. 回收站永久删除 RPC（migration-purge-todo-rpc.sql，铁律九 · W5 阶段①）=====
-- 遗漏后果：新版 App 在回收站点「彻底删除」调用 /rpc/purge_todo → 404，永久删除失效。
-- 与 supabase/migration-purge-todo-rpc.sql 逐字一致（test_purge_todo_migration.mjs 校验）。
CREATE OR REPLACE FUNCTION public.purge_todo(p_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  deleted_count INT;
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'PURGE_TODO_INVALID_ID' USING ERRCODE = '22004';
  END IF;

  IF EXISTS (SELECT 1 FROM public.todos WHERE id = p_id AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'TODO_NOT_SOFT_DELETED' USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('app.allow_todo_purge', 'on', true);
  DELETE FROM public.todos WHERE id = p_id AND deleted_at IS NOT NULL;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  PERFORM set_config('app.allow_todo_purge', '', true);

  RETURN deleted_count > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_todo(UUID) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.purge_todo(UUID) TO authenticated, service_role;

-- ===== 6c. todos 直删守卫触发器（migration-purge-todo-guard.sql，铁律九 · W5 阶段②）=====
-- 遗漏后果：测试库缺少直删守卫触发器，阶段②反例（直接 DELETE 被拒）在测试库失真。
-- 与 supabase/migration-purge-todo-guard.sql 逐字一致（test_purge_todo_guard_migration.mjs 校验）。
CREATE OR REPLACE FUNCTION public.guard_todos_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF current_user::text = 'service_role'
     OR coalesce(current_setting('app.allow_todo_purge', true), '') = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NULL;
  END IF;

  RAISE EXCEPTION 'TODO_DIRECT_DELETE_BLOCKED: 铁律九只允许软删除，物理删除仅经回收站（purge_todo RPC）'
    USING ERRCODE = 'P0001';
END;
$$;

DROP TRIGGER IF EXISTS trg_todos_guard_delete ON public.todos;
CREATE TRIGGER trg_todos_guard_delete
  BEFORE DELETE ON public.todos
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_todos_delete();

DROP TRIGGER IF EXISTS trg_todos_guard_truncate ON public.todos;
CREATE TRIGGER trg_todos_guard_truncate
  BEFORE TRUNCATE ON public.todos
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.guard_todos_delete();

COMMENT ON FUNCTION public.guard_todos_delete() IS
  '铁律九 W5 阶段②：拦截 todos 直接 DELETE/TRUNCATE，只放行 purge_todo RPC（事务本地标记）与 service_role（测试清理）';

-- ===== 7. 验证 =====
-- SELECT column_name, data_type FROM information_schema.columns
--   WHERE table_name = 'todos'
--     AND column_name IN ('pinned','rarity','rarity_seen','image_paths');
-- 函数是否就位：看 PostgREST OpenAPI 的 /rpc/* 路径清单
--   curl -s "$E2E_SUPABASE_URL/rest/v1/" -H "apikey: $E2E_SUPABASE_ANON_KEY" | grep -o '/rpc/[a-z_]*'
