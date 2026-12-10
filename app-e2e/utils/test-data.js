import { config } from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

// Load .env.test from app-e2e directory
const __dirname = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(__dirname, '../.env.test') });

/**
 * APP E2E 测试数据夹具：复用阶段2的独立测试库（物理隔离生产库）。
 * 通过 service_role key 绕过 RLS，仅用于测试准备与清理，绝不进 APK。
 */

const URL = process.env.E2E_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;

export const E2E_PREFIX = 'E2E-APP-';

// 邮箱→用户名反向映射（CI 的 E2E_TEST_EMAIL 可能是邮箱，需要转回用户名）
// 测试账号已改为 ASCII 命名（e2e-alpha / e2e-beta），与生产账号刻意不同名，避免排查时看错对象。
// 未列出的邮箱仍走下方兜底（`取 @ 前面部分`），所以新增测试账号无需改这里。
const EMAIL_TO_USERNAME = {
  'e2e-alpha@todo.local': 'e2e-alpha',
  'e2e-beta@todo.local': 'e2e-beta',
};
function emailToUsername(email) {
  if (!email) return undefined;
  return EMAIL_TO_USERNAME[email] || email.split('@')[0];
}

// 支持两种命名：本地用 E2E_TEST_USERNAME（中文），CI 用 E2E_TEST_EMAIL（邮箱）
const TEST_USERNAME = process.env.E2E_TEST_USERNAME || emailToUsername(process.env.E2E_TEST_EMAIL);
const TEST_PASSWORD = process.env.E2E_TEST_PASSWORD;

// 与 public/js/auth.js 的 usernameToEmail 保持一致（ASCII 用户名直接拼伪邮箱即可）
const USERNAME_TO_EMAIL = {
  'e2e-alpha': 'e2e-alpha@todo.local',
  'e2e-beta': 'e2e-beta@todo.local',
};

function usernameToEmail(username) {
  return USERNAME_TO_EMAIL[username] || `${username.toLowerCase()}@todo.local`;
}

export function createTestClient() {
  if (!URL || !SERVICE_ROLE_KEY) {
    throw new Error(
      '缺少 E2E_SUPABASE_URL / E2E_SUPABASE_SERVICE_ROLE_KEY' +
        '（复制 app-e2e/.env.test.example 为 .env.test 并填入测试项目值）'
    );
  }
  return createClient(URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * 网络瞬时错误重试（只针对 fetch 类故障，不吞业务错误/断言失败）。
 * 依据：2026-12-03 本机到测试库的网络存在间歇性 ConnectTimeout
 * （一天内复现 3 次，curl/node 都可能中招，重试即恢复）。
 */
const TRANSIENT_NET_ERR =
  /fetch failed|ConnectTimeout|ECONNRESET|ECONNREFUSED|UND_ERR|AuthRetryableFetchError|socket hang up|terminated|other side closed/i;

export async function withNetworkRetry(fn, tries = 8, delayMs = 5000) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      const msg = `${e?.message || ''} ${(e?.cause?.message || '')} ${(e?.code || '')}`;
      if (!TRANSIENT_NET_ERR.test(msg) || i === tries - 1) throw e;
      lastErr = e;
      console.warn(`[test-data] 网络瞬时错误（第 ${i + 1}/${tries} 次尝试）：${msg.trim().slice(0, 120)}，${delayMs}ms 后重试`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

/**
 * 获取测试账号的 user id
 */
export async function getTestUserId(client, username) {
  const email = usernameToEmail(username);
  const { data, error } = await withNetworkRetry(() => client.auth.admin.listUsers());
  if (error) throw error;
  const user = data.users.find((u) => u.email === email);
  if (!user) {
    throw new Error(
      `测试账号不存在：${email}，请先在 admin/ 下运行 npm run init:test-env`
    );
  }
  return user.id;
}

/**
 * 造一条待办（text 加 E2E-APP- 前缀标记，与 web E2E 区分）
 */
export async function seedTodo(client, { userId, text, completed = false }) {
  const row = {
    text: `${E2E_PREFIX}${text}`,
    completed,
    created_by: userId,
  };
  if (completed) {
    row.completed_by = userId;
    row.completed_at = new Date().toISOString();
  }
  const { data, error } = await withNetworkRetry(() =>
    client.from('todos').insert(row).select('id, text, completed').single()
  );
  if (error) throw error;
  return data;
}

/**
 * 按 text 精确查待办
 */
export async function findTodosByText(client, text) {
  const { data, error } = await withNetworkRetry(() =>
    client.from('todos').select('id, text, completed').eq('text', text)
  );
  if (error) throw error;
  return data;
}

/**
 * 轮询等待某条待办达到期望的 completed 状态
 * （UI 点击 → Supabase 写入有网络延迟，不能点击后立刻查库）
 */
export async function waitForTodoCompleted(client, text, expected, timeout = 10000) {
  const deadline = Date.now() + timeout;
  let last = null;
  while (Date.now() < deadline) {
    const rows = await findTodosByText(client, text);
    last = rows[0] ?? null;
    if (last && last.completed === expected) return last;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(
    `等待超时：待办「${text}」completed 未变为 ${expected}（当前：${JSON.stringify(last)}）`
  );
}

/**
 * 清理所有 E2E-APP- 前缀的测试数据（只删带标记的，铁律一）
 */
export async function cleanupE2EData(client) {
  const { data, error } = await withNetworkRetry(() =>
    client.from('todos').delete().like('text', `${E2E_PREFIX}%`).select('id')
  );
  if (error) throw error;
  return data ?? [];
}

/**
 * 获取测试账号凭证
 */
export function getTestCredentials() {
  if (!TEST_USERNAME || !TEST_PASSWORD) {
    throw new Error(
      '缺少 E2E_TEST_USERNAME / E2E_TEST_PASSWORD（配置 app-e2e/.env.test）'
    );
  }
  return { username: TEST_USERNAME, password: TEST_PASSWORD };
}
