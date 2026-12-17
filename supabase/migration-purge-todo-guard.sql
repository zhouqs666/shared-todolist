-- ============================================================
-- 铁律九 · W5 阶段②：todos 直删守卫触发器（contract）
--
-- 阶段①（migration-purge-todo-rpc.sql）已让新版客户端改走 purge_todo RPC，
-- 且旧版客户端完成升级后，本迁移在数据库层收紧：
--   · BEFORE DELETE（行级）与 BEFORE TRUNCATE（语句级）拒绝一切对 todos 的直接物理删除；
--   · 仅两条放行通道：
--       1. 事务本地标记 app.allow_todo_purge = 'on'（仅 purge_todo RPC 设置，事务结束自动失效）
--       2. current_user = service_role（测试库归零脚本 reset-test-db.mjs 与 E2E 夹具用 service_role key，必须放行）
--   · 覆盖：authenticated 直删、SQL Editor / Dashboard、批量 SQL、anon 等。
--
-- ⚠️ 部署前提（两阶段 expand-contract）：确认旧版客户端已升级到调用 purge_todo 的版本
--    （3.10.22 起）；否则旧客户端在回收站点「彻底删除」会收到 TODO_DIRECT_DELETE_BLOCKED。
--
-- 函数为 SECURITY INVOKER（默认）：若写成 SECURITY DEFINER，current_user 会变成函数属主，
-- 就区分不出 service_role 与普通调用方了。
--
-- 幂等：CREATE OR REPLACE FUNCTION + DROP TRIGGER IF EXISTS + CREATE TRIGGER。
-- 回滚：supabase/down/migration-purge-todo-guard.sql（DROP TRIGGER ×2 + DROP FUNCTION）。
-- ============================================================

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
