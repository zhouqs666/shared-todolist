/**
 * 创建「分析看板」专用管理员账号：admin@todo.local，app_metadata.role = 'admin'
 *
 * 为什么需要第三个账号（阶段 1 的权限前提）：
 *   `events` 的 SELECT 只给 service_role，而 admin/ 是纯静态站点 —— service_role
 *   key 进前端 bundle 等于把整库读写权贴在公网。改用 app_metadata 做角色判定，
 *   RLS 在数据库层拦，不需要任何后端。
 *
 *   不给现有两个账号加 claim：那等于让其中一个人能看另一个人的行为数据，
 *   而 events 表「两人互不可见」是阶段 0 刻意立起来的边界。
 *
 * 用法：
 *   ADMIN_PASSWORD='<强密码>' node scripts/init-admin-user.mjs --project test
 *   ADMIN_PASSWORD='<强密码>' node scripts/init-admin-user.mjs --project prod
 *   （必须显式传密码：脚本刻意不自动生成、不回显 —— 回显即进日志）
 *
 * 幂等：账号已存在时只补 / 纠正 app_metadata.role，不改密码。
 *
 * 凭据卫生（铁律七）：本脚本只从 env 读 service_role，从不打印它；
 *   密码若自动生成，只在标准输出里出现一次。
 */
import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ADMIN_ROOT = resolve(__dirname, '..');
const REPO_ROOT = resolve(ADMIN_ROOT, '..');
const EMAIL = 'admin@todo.local';

const argv = process.argv.slice(2);
const projectArg = argv.includes('--project') ? argv[argv.indexOf('--project') + 1] : null;
if (projectArg !== 'test' && projectArg !== 'prod') {
  console.error('✗ 必须显式指定 --project test|prod（不设默认目标 —— 写错库=建错账号）');
  process.exit(2);
}

/** 解析 KEY=VALUE 形式的环境文件（不依赖 dotenv 的全局状态，避免两个文件互相污染） */
function readEnvFile(p) {
  const out = {};
  if (!existsSync(p)) return out;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

let url;
let serviceKey;
let label;
if (projectArg === 'test') {
  const env = readEnvFile(join(REPO_ROOT, 'app-e2e', '.env.test'));
  url = env.E2E_SUPABASE_URL;
  serviceKey = env.E2E_SUPABASE_SERVICE_ROLE_KEY;
  label = '测试库';
} else {
  dotenv.config({ path: join(REPO_ROOT, '.env') });
  url = process.env.SUPABASE_URL;
  serviceKey = process.env.SUPABASE_KEY;
  label = '生产库';
}

if (!url || !serviceKey) {
  console.error(`✗ ${label}缺少 URL / service_role key（${projectArg === 'test' ? 'app-e2e/.env.test' : '.env'}）`);
  process.exit(2);
}
// 铁律一自证：test 目标不得等于生产 URL
if (projectArg === 'test') {
  const prodEnv = readEnvFile(join(REPO_ROOT, '.env'));
  if (prodEnv.SUPABASE_URL && prodEnv.SUPABASE_URL === url) {
    console.error('✗ 测试 URL 与生产 URL 相同（铁律一），拒绝执行');
    process.exit(2);
  }
}

// 密码只能由人传进来，脚本**不生成、不打印**：
// 自动生成的密码要回显到终端才拿得到，而终端输出会进 CI 日志 / 会话记录 ——
// CodeQL 的 js/clear-text-logging 命中的正是这一点（2026-12-07 的 alert #14）。
const password = process.env.ADMIN_PASSWORD;
if (!password) {
  console.error('✗ 必须通过 ADMIN_PASSWORD 传入初始密码（脚本不在日志里输出密码）');
  console.error("   例：ADMIN_PASSWORD='<你自己定的强密码>' node scripts/init-admin-user.mjs --project test");
  process.exit(2);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

console.log(`目标：${label}（${url.replace(/^https:\/\/([a-z0-9]{6})[a-z0-9]*\./, 'https://$1…')}）`);

// 先查是否已存在（listUsers 分页，量级只有 2-3 个账号）
const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
if (listErr) {
  console.error(`✗ 列账号失败：${listErr.message}`);
  process.exit(1);
}
const existing = (list?.users || []).find((u) => (u.email || '').toLowerCase() === EMAIL);

let userId = null;

if (existing) {
  const { error } = await admin.auth.admin.updateUserById(existing.id, {
    app_metadata: { ...(existing.app_metadata || {}), role: 'admin' },
  });
  if (error) {
    console.error(`✗ 更新 app_metadata 失败：${error.message}`);
    process.exit(1);
  }
  userId = existing.id;
  console.log(`  ✓ 已存在，已确保 app_metadata.role=admin：${EMAIL} (id=${userId})`);
  console.log('    （密码未改动；如需重置，用 Supabase Dashboard 或 updateUserById）');
} else {
  const { data, error } = await admin.auth.admin.createUser({
    email: EMAIL,
    password,
    email_confirm: true,
    app_metadata: { role: 'admin' },
    user_metadata: { username: 'admin', display_name: '分析看板' },
  });
  if (error) {
    console.error(`✗ 创建失败：${error.message}`);
    process.exit(1);
  }
  userId = data.user.id;
  console.log(`  ✓ 创建成功：${EMAIL} (id=${userId})`);
  console.log('  ✓ 密码取自 ADMIN_PASSWORD（未回显）');
}

// 自检：确认 app_metadata 真的落上了（createUser 的 app_metadata 在某些版本会被忽略）
const { data: check } = await admin.auth.admin.getUserById(userId);
const role = check?.user?.app_metadata?.role;
if (role !== 'admin') {
  console.error(`✗ 自检失败：app_metadata.role = ${role ?? '(空)'}，期望 admin`);
  process.exit(1);
}
console.log('  ✓ 自检：app_metadata.role = admin');
