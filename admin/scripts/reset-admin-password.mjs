/**
 * 重设「分析看板」账号（admin@todo.local）的密码。 credential-scan-exempt: 看板管理员功能账号伪域名标识，非真实凭据
 *
 * 为什么不用 Dashboard 的「Send password recovery」：
 *   该账号邮箱是占位域名 todo.local，**永远收不到邮件**；而且 Auth 的邮件发送有速率
 *   限制（点几次就 `email rate limit exceeded`）。这条路结构上不通，不是配置问题。
 *
 * 为什么不用 Admin API 的 `updateUserById({ password })`：
 *   本项目的生产库 GoTrue 建用户接口一直 500（2026-12-07 排查：auth.users / identities
 *   的每条插入路径都在事务里验证通过，坏的是 Auth 服务本身）。改密码同样经过 GoTrue，
 *   风险相同。所以绕开它。
 *
 * 实际做法：直接写 `auth.users.encrypted_password`（bcrypt），然后用 anon key
 * **真实登录自证** —— 与建号时走的是同一条已验证路径（当时登录返回 HTTP 200）。
 *
 * 用法：
 *   ADMIN_PASSWORD='<新强密码>' node admin/scripts/reset-admin-password.mjs --project test
 *   ADMIN_PASSWORD='<新强密码>' node admin/scripts/reset-admin-password.mjs --project prod
 *
 * 密码**只从 env 读**：不生成、不回显、不落盘 —— 回显即进终端历史 / CI 日志 / 会话记录。
 * 这与 init-admin-user.mjs 的口径一致（CodeQL 的 js/clear-text-logging 就是这条）。
 *
 * 已登录的浏览器会话不会因此失效（JWT 未撤销）。要踢掉旧会话，在 Dashboard 里
 * 对该用户执行 Sign out / 或等他自然过期。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ADMIN_ROOT = resolve(__dirname, '..');
const REPO_ROOT = resolve(ADMIN_ROOT, '..');
const EMAIL = 'admin@todo.local'; // credential-scan-exempt: 看板管理员功能账号伪域名标识，非真实凭据
const API = 'https://api.supabase.com';

const argv = process.argv.slice(2);
const projectArg = argv.includes('--project') ? argv[argv.indexOf('--project') + 1] : null;
if (projectArg !== 'test' && projectArg !== 'prod') {
  console.error('✗ 必须显式指定 --project test|prod（不设默认目标 —— 写错库 = 改错账号）');
  process.exit(2);
}

function readEnvFile(p) {
  const out = {};
  if (!existsSync(p)) return out;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const password = process.env.ADMIN_PASSWORD;
if (!password) {
  console.error('✗ 必须通过 ADMIN_PASSWORD 传入新密码（脚本不生成、不回显）');
  console.error("   例：ADMIN_PASSWORD='<你自己定的强密码>' node admin/scripts/reset-admin-password.mjs --project prod");
  process.exit(2);
}
if (password.length < 12) {
  console.error('✗ 密码太短（至少 12 位）。这是能读全库埋点数据的看板账号。');
  process.exit(2);
}

// 凭据：PAT 恒从仓库根 .env 读（两个项目共用同一个 PAT）；目标项目的 URL / anon key 分项目取
const rootEnv = readEnvFile(join(REPO_ROOT, '.env'));
const token = rootEnv.SUPABASE_ACCESS_TOKEN;

let url;
let anonKey;
let label;
if (projectArg === 'test') {
  const env = readEnvFile(join(REPO_ROOT, 'app-e2e', '.env.test'));
  url = env.E2E_SUPABASE_URL;
  anonKey = env.E2E_SUPABASE_ANON_KEY;
  label = '测试库';
} else {
  url = rootEnv.SUPABASE_URL;
  anonKey = rootEnv.SUPABASE_ANON_KEY;
  label = '生产库';
}

if (!token) {
  console.error('✗ .env 缺少 SUPABASE_ACCESS_TOKEN（Management API 的 PAT）');
  process.exit(2);
}
if (!url || !anonKey) {
  console.error(`✗ ${label}缺少 URL / anon key`);
  process.exit(2);
}

// 铁律一自证：test 目标不得等于生产 URL
if (projectArg === 'test') {
  const prodUrl = rootEnv.SUPABASE_URL;
  if (prodUrl && url === prodUrl) {
    console.error('✗ 隔离校验失败：测试目标 URL 与生产相同，拒绝执行');
    process.exit(2);
  }
}

const ref = url.replace(/^https?:\/\//, '').split('.')[0];
if (!/^[a-z]{20}$/.test(ref)) {
  console.error(`✗ 无法从 URL 解析项目 ref：${url}`);
  process.exit(2);
}

/** SQL 单引号字面量转义：标准做法是双写（不用 E''，避免反斜杠语义） */
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

async function runSql(sql, labelText) {
  const res = await fetch(`${API}/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql, read_only: false }),
    signal: AbortSignal.timeout(60_000),
  });
  const raw = await res.text();
  if (!res.ok) {
    // 错误体可能回显 SQL（含待写入的密码字面量）——输出前脱敏，绝不把密码写进日志
    const safeRaw = raw.split(password).join('***').slice(0, 500);
    console.error(`✗ ${labelText}失败 HTTP ${res.status}：${safeRaw}`);
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

console.log(`\n目标：${label}（ref=${ref}）  账号：${EMAIL}\n`);

// 先确认账号存在且是预期的那一个（避免改到别的账号）
const check = await runSql(
  `select id, email, (raw_app_meta_data->>'role') as role from auth.users where email = ${lit(EMAIL)};`,
  '查询账号'
);
if (!Array.isArray(check) || check.length !== 1) {
  console.error(`✗ 期望恰好 1 个 ${EMAIL}，实际 ${Array.isArray(check) ? check.length : '未知'} 个 —— 中止`);
  process.exit(1);
}
console.log(`  ✓ 账号存在：id=${check[0].id}  role=${check[0].role ?? '(无)'}`);

// 写 bcrypt。updated_at 一并更新，便于在 Dashboard 的 Logs 里对上这次操作。
const updated = await runSql(
  `update auth.users
      set encrypted_password = crypt(${lit(password)}, gen_salt('bf')),
          updated_at = now()
    where email = ${lit(EMAIL)}
  returning id, email;`,
  '重设密码'
);
if (!Array.isArray(updated) || updated.length !== 1) {
  console.error(`✗ 期望更新 1 行，实际 ${Array.isArray(updated) ? updated.length : '未知'} 行 —— 密码可能没改成功`);
  process.exit(1);
}
console.log('  ✓ 已写入 encrypted_password（bcrypt）');

// 自证：用 anon key 真实走一次登录（这才证明 GoTrue 认这个密码）
const sb = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
const { data, error } = await sb.auth.signInWithPassword({ email: EMAIL, password });
if (error) {
  console.error(`✗ 登录自证失败：${error.message}`);
  console.error('  密码已写入库但 GoTrue 不认 —— 先别用旧密码登录，检查 auth.users 的 encrypted_password 是否为 $2a$/$2b$ 开头');
  process.exit(1);
}
await sb.auth.signOut().catch(() => {});
console.log(`  ✓ 登录自证通过（user_id=${data.user.id}，role=${data.user.app_metadata?.role ?? '(无)'}）`);

console.log('\n✅ 完成。密码未回显。');
console.log('   已登录的浏览器会话仍然有效（JWT 未撤销）；要看板强制下线，在 Dashboard 里 Sign out 该用户。\n');
