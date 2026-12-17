-- ============================================================
-- 迁移：分析看板专用角色（阶段 1）—— 允许 admin 账号读 events
--
-- 背景（阶段 0 留下的缺口）：
--   events 的 SELECT 只给 service_role。admin/ 是纯静态站点（Vite SPA），
--   service_role key 绝不能进前端 bundle —— 那等于把整个数据库的读写权贴在公网。
--
-- 做法：用 Supabase Auth 的 app_metadata 做角色判定。
--   · app_metadata 只有服务端（service_role / Admin API）能写，用户自己改不了
--   · RLS 在数据库层判定，不依赖页面逻辑，也不新增任何后端服务
--
-- 为什么不用 service_role 后端代理：本项目没有常驻后端（云服务器已不续费），
--   Edge Function 能跑但要多一套部署链路；而这里只需要「一个账号能读一张表」，
--   JWT claim + RLS 已经足够，且判定发生在数据库层。
--
-- 为什么不给现有两个账号加 claim：那等于让其中一个人能看另一个人的行为数据，
--   而 events 表「两人互不可见」正是阶段 0 刻意立起来的边界（见 §6.4）。
--   看板账号必须是第三个账号。
--
-- 本迁移幂等（可重复执行）：DROP POLICY IF EXISTS + CREATE。
--
-- 使用方法：
--   node scripts/apply-sql.mjs supabase/migration-analytics-admin-role.sql --project test --apply
--   （写生产需 --project prod --apply --confirm migration-analytics-admin-role.sql）
--
-- 配套：admin/scripts/init-admin-user.mjs 创建 admin@todo.local 并写入 -- credential-scan-exempt: 看板管理员功能账号伪域名标识，非真实凭据
--       app_metadata.role = 'admin'（没有这个账号，本策略等于没有主体）
-- ============================================================

-- ===== 策略：admin 能读全部事件 =====
--
-- auth.jwt() 返回当前请求 JWT 的 claims（jsonb）。
-- app_metadata 是 Supabase Auth 里**只允许服务端写**的那部分，用户改不了 —— 这是
-- 用它的原因，而不是 user_metadata（后者用户可以自己改，拿来当角色就是自授权）。
DROP POLICY IF EXISTS "events_select_admin" ON events;
CREATE POLICY "events_select_admin" ON events
  FOR SELECT TO authenticated
  USING ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- 说明：不新增 UPDATE / DELETE 策略 —— 看板只读，事件表依然只增不改。
-- 说明：不动的既有策略（events_insert_self / events_select_service）保持原样。

COMMENT ON POLICY "events_select_admin" ON events IS
  '分析看板专用：app_metadata.role = admin 的账号可读全部事件（普通账号仍读不到）';

-- ===== 验证（执行后手工跑，确认行为）=====
-- ① 用 admin 账号的 access_token 查（应返回行）：
--    select count(*) from events;
-- ② 用普通账号的 access_token 查（应返回 0 行，因为没有任何一条 SELECT 策略命中）：
--    select count(*) from events;
-- ③ 确认 app_metadata 只有服务端能写：
--    select id, email, raw_app_meta_data from auth.users where email = 'admin@todo.local'; -- credential-scan-exempt: 看板管理员功能账号伪域名标识，非真实凭据
