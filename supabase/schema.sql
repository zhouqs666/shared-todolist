-- ============================================================
-- 双人共享待办清单 — Supabase schema（V2 / PWA + Auth 版）
--
-- 这是当前生产环境的 schema 副本，仅作参考。
-- schema 已在 Dashboard SQL Editor 中应用，无需再次运行。
-- 如需在新项目重置，按下面顺序执行即可。
-- ============================================================

-- ===== 0. 清理（如重置） =====
-- DROP TABLE IF EXISTS todos CASCADE;
-- DROP TABLE IF EXISTS profiles CASCADE;
-- DROP FUNCTION IF EXISTS handle_new_user() CASCADE;
-- DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

-- ===== 1. profiles 表：userId → username / display_name =====
CREATE TABLE IF NOT EXISTS profiles (
  id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username     TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- ⚠️ 2026-09-16 收紧：原策略是 `profiles_select_all ... FOR SELECT USING (true)`——
--    没写 `TO ...` 等于对 PUBLIC（含未登录的 anon）开放，而 anon key 是公开的
--    （硬编码在 public/js/supabase.js，随 APK/网页分发）⇒ 任何人可列举两人的
--    用户名/显示名/最后在线时间/打开计数。现统一限定为 authenticated。
--    已上线的项目需执行 supabase/migration-rls-hardening.sql 才会生效（这里只是权威定义）。
DROP POLICY IF EXISTS "profiles_select_all" ON profiles;
DROP POLICY IF EXISTS "profiles_select_auth" ON profiles;
CREATE POLICY "profiles_select_auth" ON profiles FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "profiles_insert_self" ON profiles;
CREATE POLICY "profiles_insert_self" ON profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "profiles_update_self" ON profiles;
CREATE POLICY "profiles_update_self" ON profiles FOR UPDATE TO authenticated USING (auth.uid() = id);
-- 刻意不建 DELETE 策略：手机端没有"删档案"功能，只有 service_role 能删

-- 注册时自动填充 profiles（trigger）
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, username, display_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1))
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ⚠️ 函数权限（2026-09-16 补）：PostgreSQL 默认把函数的 EXECUTE 授予 **PUBLIC**，
--    所以上面这个 SECURITY DEFINER 函数默认是「拿到公开 anon key 的任何人可调用」。
--    它 RETURNS trigger ⇒ 无法被直接调用（实测 0A000 trigger functions can only be
--    called as triggers），故不是漏洞；这里收回只是为了「anon 可执行」这一列恒为 false
--    （以后审计时凡出现 true 就一定是问题，不需要每次重新判断）。
--    必须带 `public`：只 `revoke ... from anon` 是空动作（anon 是通过 PUBLIC 拿到的）。
--    计数 RPC（increment_login_count / consume_login_count）的同类收紧见
--    supabase/migration-rpc-execute-hardening.sql。
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM public, anon;

-- ===== 2. todos 表（V2：created_by / completed_by 是 UUID 引用 auth.users）=====
CREATE TABLE IF NOT EXISTS todos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  text          TEXT NOT NULL CHECK (char_length(text) <= 200),
  completed     BOOLEAN NOT NULL DEFAULT FALSE,
  created_by    UUID NOT NULL REFERENCES auth.users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_by  UUID REFERENCES auth.users(id),
  completed_at  TIMESTAMPTZ,
  -- 轻轻提醒标记：标记人的 user id（NULL=未标记）。克制提醒对方"这条我很关注"
  nudge_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  -- 图片附件：Storage 对象的完整 public URL（NULL=无图）。一条待办最多一张图。
  image_path    TEXT,
  -- 完成备注：完成后的可选交代/收尾说明（如"蚊子已打死"）。NULL=无备注
  completed_note TEXT,
  -- 软删除标记：NULL=正常，非NULL=已删除（回收站保留，防误删）
  deleted_at    TIMESTAMPTZ,

  CONSTRAINT completed_consistent CHECK (
    (completed = FALSE AND completed_by IS NULL AND completed_at IS NULL)
    OR (completed = TRUE AND completed_by IS NOT NULL AND completed_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_todos_completed_created
  ON todos (completed, created_at DESC);
ALTER TABLE todos ENABLE ROW LEVEL SECURITY;

-- 双人共享模式：所有已登录用户都能读写所有 todos
-- （安全前提：只有 2 个固定账号能注册，无公开注册入口）
DROP POLICY IF EXISTS "todos_select_auth" ON todos;
CREATE POLICY "todos_select_auth" ON todos
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "todos_insert_auth" ON todos;
CREATE POLICY "todos_insert_auth" ON todos
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
DROP POLICY IF EXISTS "todos_update_auth" ON todos;
CREATE POLICY "todos_update_auth" ON todos
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "todos_delete_auth" ON todos;
CREATE POLICY "todos_delete_auth" ON todos
  FOR DELETE TO authenticated USING (true);

-- ===== 3. 启用 Realtime 推送（INSERT/UPDATE/DELETE 全事件）=====
-- 幂等写法：表已在 publication 里时跳过，避免重复执行报 already member
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'todos') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE todos;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'profiles') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE profiles;
  END IF;
END $$;

-- ===== 5. daily_notes 表：悄悄留言（阅后即焚）=====
CREATE TABLE IF NOT EXISTS daily_notes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  day_key     DATE NOT NULL DEFAULT CURRENT_DATE,
  author_id   UUID NOT NULL REFERENCES auth.users(id),
  content     TEXT NOT NULL CHECK (char_length(content) <= 200),
  read_by     UUID REFERENCES auth.users(id),   -- 谁已读过（NULL=未读）
  deleted_at  TIMESTAMPTZ,                       -- 软删除标记（阅后即焚：NULL=正常）
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_daily_notes_day
  ON daily_notes (day_key DESC, created_at);
ALTER TABLE daily_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "daily_notes_select_auth" ON daily_notes;
CREATE POLICY "daily_notes_select_auth" ON daily_notes
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "daily_notes_insert_auth" ON daily_notes;
CREATE POLICY "daily_notes_insert_auth" ON daily_notes
  FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());
DROP POLICY IF EXISTS "daily_notes_delete_auth" ON daily_notes;
CREATE POLICY "daily_notes_delete_auth" ON daily_notes
  FOR DELETE TO authenticated USING (true);
DROP POLICY IF EXISTS "daily_notes_update_auth" ON daily_notes;
CREATE POLICY "daily_notes_update_auth" ON daily_notes
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- ===== 6. reactions 表：任务表情反应（仅完成后可贴，前端控制） =====
CREATE TABLE IF NOT EXISTS reactions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  todo_id    UUID NOT NULL REFERENCES todos(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES auth.users(id),
  emoji      TEXT NOT NULL CHECK (char_length(emoji) <= 10),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- 同一人对同一条同一表情只存一次（toggle 语义）
  UNIQUE (todo_id, user_id, emoji)
);
CREATE INDEX IF NOT EXISTS idx_reactions_todo ON reactions (todo_id);
ALTER TABLE reactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "reactions_select_auth" ON reactions;
CREATE POLICY "reactions_select_auth" ON reactions
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "reactions_insert_auth" ON reactions;
CREATE POLICY "reactions_insert_auth" ON reactions
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "reactions_delete_auth" ON reactions;
CREATE POLICY "reactions_delete_auth" ON reactions
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- ===== 7. 启用新表的 Realtime 推送 =====
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'daily_notes') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE daily_notes;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'reactions') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE reactions;
  END IF;
END $$;

-- ===== 8. 待办留言板：todo_comments（平铺 + 回复引用）+ comment_likes（留言爱心）=====
-- 交付件是 supabase/migration-add-todo-comments.sql（含历史 completed_note 搬迁）；
-- 这里只是权威定义副本。要点：写操作 RLS 收紧到 author_id/user_id = auth.uid()（只能动自己的）。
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

-- 启用 Realtime（幂等；REPLICA IDENTITY FULL 让 DELETE 事件带完整旧行）
ALTER TABLE todo_comments REPLICA IDENTITY FULL;
ALTER TABLE comment_likes REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'todo_comments') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE todo_comments;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'comment_likes') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE comment_likes;
  END IF;
END $$;

-- ===== 3c. 回收站永久删除 RPC（铁律九 · W5 阶段①）=====
-- 见 supabase/migration-purge-todo-rpc.sql：客户端 forceDeleteTodo 只能经此单行 RPC 物理删。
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

COMMENT ON FUNCTION public.purge_todo(UUID) IS
  '铁律九：回收站单条永久删除（仅软删行；阶段②触发器只放行带事务本地标记的此入口）';

-- ===== 3d. todos 直删守卫触发器（铁律九 · W5 阶段②）=====
-- 见 supabase/migration-purge-todo-guard.sql：拒绝一切直接 DELETE/TRUNCATE，
-- 只放行 purge_todo RPC（事务本地标记）与 service_role（测试清理）。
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

-- ===== 4. 账号创建参考（不在此处运行）=====
-- 两个固定账号在 Supabase Auth 侧创建；登录标识用伪域名邮箱（形状 `<拼音>@todo.local`，
-- 真实映射见客户端登录代码 public/js/auth.js —— 按凭据卫生规则，文档与 SQL 只写形状不写真值），
-- 显示名用中文。创建后触发上面的 trigger 自动建 profile。
--
-- ⚠️ 安全前提：必须保持「无公开注册入口」（Auth 设置 disable_signup = true）。
--    本文件所有策略都是 TO authenticated USING (true)，区分不了「伴侣」与「任何一个注册账号」——
--    一旦开放注册，拿到公开 anon key 的任何人注册后即可读写全部数据。开放注册前必须推翻重做策略。
