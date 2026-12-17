-- 回滚 supabase/migration-purge-todo-guard.sql（撤掉 todos 直删守卫触发器）
-- 幂等：全部 DROP ... IF EXISTS，可重复执行。
DROP TRIGGER IF EXISTS trg_todos_guard_delete ON public.todos;
DROP TRIGGER IF EXISTS trg_todos_guard_truncate ON public.todos;
DROP FUNCTION IF EXISTS public.guard_todos_delete();
