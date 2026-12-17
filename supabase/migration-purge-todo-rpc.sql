-- ============================================================
-- 铁律九 · W5 阶段①：回收站「永久删除」改走单行 RPC（additive，不改策略）
--
-- 背景（2026-07-31 生产数据事故复盘 + docs/refactor-guardrails-plan.md G11）：
--   铁律九要求「删除只软删、物理删除仅经回收站显式操作」。目前客户端
--   forceDeleteTodo 直接对 todos 发 DELETE，无法在数据库层区分「单条回收站彻底删除」
--   与「批量/误删 SQL」。本迁移先添加 RPC，客户端改调它（阶段①）；
--   等旧客户端全部升级后，阶段②才启用触发器拦截一切直接 DELETE。
--
-- 语义：
--   · 只接受单条、且必须已软删除（deleted_at IS NOT NULL）的 todos；
--   · 活跃待办 ⇒ RAISE 'TODO_NOT_SOFT_DELETED'（防绕过回收站直接物理删）；
--   · 不存在 ⇒ 返回 false（幂等）；删除成功 ⇒ 返回 true。
--   · 预先设置事务本地标记 app.allow_todo_purge='on'（阶段②触发器只放行此入口）。
--   · 权限：REVOKE PUBLIC/anon，仅授 authenticated / service_role（service_role 供测试归零脚本）。
--
-- 幂等：CREATE OR REPLACE + REVOKE/GRANT 可重复执行。
-- 回滚：supabase/down/migration-purge-todo-rpc.sql（先回滚客户端再跑）。
-- ============================================================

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
