-- ============================================================
-- 迁移：行为埋点 events 表（阶段 0 —— 只建表与安全策略，不接看板）
--
-- 用途：
--   App 端的「行为埋点」统一落库表。全项目只有一个上报入口（public/js/track.js），
--   写入的每一行都经过 props 白名单过滤（不含待办正文 / 评论内容 / 图片 URL /
--   用户名邮箱 / 任何 token）。
--
-- 为什么独立建表而不是复用 todos：
--   ① 语义不同（事件 ≠ 业务数据），混在一起会让「按功能统计」变成全表扫描；
--   ② 安全模型不同 —— 见下面 RLS 段：两个人**不能互相看对方的行为数据**；
--   ③ 写入路径不同（客户端 fire-and-forget 批量写，允许失败重发，不阻塞主流程）。
--
-- 使用方法：
--   node scripts/apply-sql.mjs supabase/migration-analytics-events.sql --project test --apply
--   （写生产需 --project prod --apply --confirm supabase/migration-analytics-events.sql）
--
-- 本迁移幂等（可重复执行）：
--   表用 CREATE TABLE IF NOT EXISTS，索引用 CREATE INDEX IF NOT EXISTS，
--   策略先 DROP POLICY IF EXISTS 再 CREATE。
-- ============================================================

-- ===== 1. events 表 =====

CREATE TABLE IF NOT EXISTS events (
  id          UUID PRIMARY KEY,                            -- 客户端生成（crypto.randomUUID），天然幂等：重发不产生重复行
  user_id     UUID NOT NULL,                               -- 谁触发的（= auth.uid()，RLS 强制只写自己）
  session_id  UUID NOT NULL,                               -- 一次「会话」（冷启动即新会话），用于算会话数
  name        TEXT NOT NULL,                               -- 事件名：对象_动作，全小写蛇形（只加不改）
  props       JSONB NOT NULL DEFAULT '{}'::jsonb,          -- 事件属性（白名单过滤后的结果）
  app_version TEXT,                                        -- 上报时客户端的 app-version（index.html 的 meta）
  platform    TEXT,                                        -- 'android' | 'web'
  env         TEXT,                                        -- 'test' | 'prod'（双环境）
  client_ts   TIMESTAMPTZ NOT NULL,                        -- 客户端时间
  server_ts   TIMESTAMPTZ NOT NULL DEFAULT now()           -- 服务端时间（看板排序以它为准，客户端时钟可能漂）
);

-- user_id → auth.users(id)：与 todos.created_by 同一范式（见 supabase/schema.sql）。
-- 除了挡住孤儿行，它还有第二个作用：**让 RLS 探针能用统一判据**。
-- app-e2e/scripts/check-rls.mjs 的探针原理是「用一个必然违反外键的 INSERT 去问策略拦不拦」：
-- 策略生效 ⇒ 42501；策略没生效 ⇒ 请求穿过策略层撞在外键上（23503）⇒ 判定「RLS 未生效」。
-- events 若没有外键，这条路径就变成「策略没生效 ⇒ 直接写进库」，探针就有真写入风险。
-- DROP IF EXISTS + ADD = 幂等（与本文件下文的策略写法同款）。
ALTER TABLE events DROP CONSTRAINT IF EXISTS events_user_id_fkey;
ALTER TABLE events
  ADD CONSTRAINT events_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id);

CREATE INDEX IF NOT EXISTS idx_events_name_ts    ON events (name, server_ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_user_ts    ON events (user_id, server_ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_version    ON events (app_version, server_ts DESC);

COMMENT ON TABLE events IS '行为埋点事件流（双人私密应用：两人互相不可见，只给 service_role 读）';
COMMENT ON COLUMN events.id IS '客户端生成的 UUID（主键幂等：离线补发不会产生重复行）';
COMMENT ON COLUMN events.user_id IS '触发者（= auth.uid()；RLS 只允许写自己）';
COMMENT ON COLUMN events.session_id IS '会话 ID（冷启动即新会话）';
COMMENT ON COLUMN events.name IS '事件名（对象_动作，全小写蛇形，只加不改）';
COMMENT ON COLUMN events.props IS '事件属性（白名单过滤后；不含任何用户内容）';
COMMENT ON COLUMN events.env IS '上报环境：test | prod';

-- ===== 2. RLS：这是本表最要紧的一段 =====
--
-- 这是双人私密应用（只有两个账号），行为数据比业务数据更敏感：
--   两个人**不能互相看对方的行为数据**（对方几点开 App、点了哪些功能）。
-- 所以：
--   · insert：只允许「以自己的身份写」（auth.uid() = user_id）
--   · select：**不给 anon / authenticated**，只给 service_role（admin 端用服务密钥读）
--   · 刻意不建 update / delete 策略 —— 事件一旦写入就是历史，客户端改不了也删不了
--     （铁律九：只增不改、不物理删除）
--
-- ⚠️ anon key 是设计公开的（硬编码在 public/js/supabase.js 里随 APK 分发），
--    所以「select 不给 anon」是这张表的安全底线，绝不能图省事写成
--    `FOR SELECT TO authenticated USING (true)`（那等于把两人的行为数据互相公开）。

ALTER TABLE events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "events_insert_self" ON events;
CREATE POLICY "events_insert_self" ON events
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "events_select_service" ON events;
CREATE POLICY "events_select_service" ON events
  FOR SELECT TO service_role USING (true);

-- ===== 3. 不加入 Realtime publication =====
-- 事件是「只增的流水」，不需要实时推送（看板按需查询即可）。

-- ===== 4. 验证（可选，执行后应看到相关行）=====
-- SELECT count(*) FROM events;
-- SELECT name, count(*) FROM events GROUP BY name ORDER BY 2 DESC;
-- SELECT * FROM pg_policies WHERE tablename = 'events';
