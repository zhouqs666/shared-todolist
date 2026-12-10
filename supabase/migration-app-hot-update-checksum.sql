-- ============================================================
-- app_versions 增加 checksum 列（Capgo ≥8.52 自建模式强制要求 bundle 校验和）
-- ============================================================
-- 背景（2026-12-04 真机事故）：
--   @capgo/capacitor-updater ≥ 8.52 在自建模式下**无条件**要求 download() 带 checksum，
--   源码 requireBundleChecksum()：checksum 为空即抛 IOException("Checksum required")。
--   客户端 update.js 的 catch 把失败**静默吞掉** ⇒ App 界面毫无异常，版本永远停在旧的。
--   现场只有一行日志 "Checksum required"，没有任何用户可见提示。
--   （≤8.51 的插件只在配了 publicKey 时才校验；本项目没配公钥，所以老壳不受影响。）
--
-- 修复：发布时把 zip 的 sha256（hex 小写）写进这一列，客户端 download() 时带上它。
--   客户端侧还有一层兼容：带 checksum 失败且错误与 checksum 有关时，
--   自动回退为不带 checksum 重试一次（照顾 ≤8.51 的老插件）。
--
-- 幂等：可重复执行，不报错
-- 执行位置：Dashboard → SQL Editor 粘贴全选 → Run
--   （或 node scripts/apply-sql.mjs supabase/migration-app-hot-update-checksum.sql --project prod --apply
--    --confirm migration-app-hot-update-checksum.sql）
-- ============================================================

alter table public.app_versions
  add column if not exists checksum text;

comment on column public.app_versions.checksum is
  'zip 的 sha256（hex 小写，64 位）。CapacitorUpdater ≥8.52 自建模式下 download() 强制要求它，缺失即静默下载失败；release.mjs 发布时写入。';
