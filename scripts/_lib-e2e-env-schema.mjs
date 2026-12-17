/**
 * E2E 凭证键的**单一事实来源**（P1-7 守卫收敛）。
 *
 * 为什么存在：
 *   2026-09-14 批次 C 踩过一次真的 —— CI 生成的 `app-e2e/.env.test` 缺 `E2E_TEST_USERNAME`
 *   （只有 `E2E_TEST_EMAIL`），而 Web 通道 python 侧靠用户名登录 →「本地绿 / CI 红」。
 *   P1-7 之前键位散落在四处（代码读取 / 模板 / 工作流 printf / 检查脚本），改一处漏三处。
 *   现在统一由本清单派生：
 *     · 模板：`scripts/generate-e2e-env.mjs --example app-e2e/.env.test.example`
 *     · CI 注入：`scripts/generate-e2e-env.mjs --out app-e2e/.env.test`（e2e-web-full.yml）
 *     · 一致性校验：`scripts/check-e2e-env-keys.mjs`（代码读取 ⊆/＝ schema、模板与 schema 逐字一致、
 *       工作流 env 映射覆盖全部键且走 generator）
 *
 * 只放**凭证类键**（前缀 `E2E_SUPABASE_` / `E2E_TEST_`）；`E2E_BASE` / `E2E_KEEP_DATA`
 * 是运行期开关（不是凭证、不进 .env.test），拉进来只会制造误报。
 *
 * 新增/删除凭证键时只改本文件，然后运行：
 *   node scripts/generate-e2e-env.mjs --example app-e2e/.env.test.example
 *   node scripts/check-e2e-env-keys.mjs
 *   node scripts/test_e2e_env_schema.mjs
 */

export const E2E_ENV_SCHEMA = Object.freeze([
  Object.freeze({
    key: 'E2E_SUPABASE_URL',
    example: 'https://your-test-project.supabase.co',
    description: '独立测试项目 Supabase URL（serve-test / reset-test-db / check-test-env 拿它做与生产库的 fail-closed 比对）',
  }),
  Object.freeze({
    key: 'E2E_SUPABASE_ANON_KEY',
    example: 'your-anon-key',
    description: '独立测试项目 anon key（Web/APP 双通道客户端用）',
  }),
  Object.freeze({
    key: 'E2E_SUPABASE_SERVICE_ROLE_KEY',
    example: 'your-service-role-key',
    description: '独立测试项目 service_role key（仅测试夹具造数/清数用，绝不进生产链路）',
  }),
  Object.freeze({
    key: 'E2E_TEST_USERNAME',
    example: 'test-user',
    description: 'Web 通道登录用户名（App 登录框收用户名，scripts/e2e_common.py 的 login() 直接填入 #username）',
  }),
  Object.freeze({
    key: 'E2E_TEST_EMAIL',
    example: 'test-user@example.com',
    description: 'APP 通道测试账号邮箱（app-e2e/utils/test-data.js 按邮箱反查用户名）',
  }),
  Object.freeze({
    key: 'E2E_TEST_PASSWORD',
    example: 'your-test-password',
    description: '测试账号密码（Web/APP 双通道共用）',
  }),
]);

export const E2E_ENV_KEYS = Object.freeze(E2E_ENV_SCHEMA.map((item) => item.key));

export const E2E_ENV_EXAMPLE_PATH = 'app-e2e/.env.test.example';

/**
 * 渲染 `app-e2e/.env.test.example` 的完整内容（确定性输出，--check 逐字比对）。
 * @returns {string}
 */
export function renderExampleFile() {
  const lines = [
    '# E2E 测试环境变量（复制为 .env.test 并填入真实值；该文件已 gitignore）',
    '#',
    '# ⚠️ 本文件由 `node scripts/generate-e2e-env.mjs --example app-e2e/.env.test.example` 生成，',
    '#   键位与说明的唯一事实来源是 `scripts/_lib-e2e-env-schema.mjs`。',
    '#   手改本文件会被 `scripts/check-e2e-env-keys.mjs` 判为漂移；请改 schema 后重新生成。',
    '#',
    '# 用途：**APP 通道（app-e2e / Appium，Node）与 Web 通道（scripts/test_*.py，Playwright）',
    '# 共用这一个文件** —— 两者连的是同一个独立 Supabase 测试项目（物理隔离生产库，铁律一）。',
    '#',
    '# 键位说明（少一个就可能「本地能过、CI 挂」，2026-09-14 批次 C 踩过）：',
    '#   E2E_TEST_USERNAME  Web 通道用：App 的登录框收的是**用户名**（如「小宝宝」），',
    '#                      scripts/e2e_common.py 的 login() 直接把它填进 #username。',
    '#   E2E_TEST_EMAIL     APP 通道用：app-e2e/utils/test-data.js 按邮箱反查用户名。',
    '#                      两个键都留：删掉哪个都会让某一条通道在 CI 上拿不到凭证。',
    '#   CI 侧：`.github/workflows/e2e-web-full.yml` 用 `node scripts/generate-e2e-env.mjs',
    '#   --out app-e2e/.env.test` 从 GitHub Secrets 按同一份 schema 生成 .env.test。',
    '',
  ];
  for (const item of E2E_ENV_SCHEMA) {
    lines.push(`# ${item.key}：${item.description}`);
  }
  lines.push('');
  for (const item of E2E_ENV_SCHEMA) {
    lines.push(`${item.key}=${item.example}`);
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * 从给定 env 对象渲染 `.env.test` 内容；缺键/空值/含换行一律 fail-closed。
 * @param {Record<string, string | undefined>} env
 * @returns {{ok: true, content: string} | {ok: false, missing: string[], invalid: string[]}}
 */
export function renderEnvFile(env) {
  const missing = [];
  const invalid = [];
  const values = {};
  for (const { key } of E2E_ENV_SCHEMA) {
    const value = env[key];
    if (typeof value !== 'string' || value.trim() === '') {
      missing.push(key);
      continue;
    }
    if (/[\r\n]/.test(value)) {
      invalid.push(key);
      continue;
    }
    values[key] = value;
  }
  if (missing.length > 0 || invalid.length > 0) return { ok: false, missing, invalid };
  const content = E2E_ENV_SCHEMA.map(({ key }) => `${key}=${values[key]}`).join('\n') + '\n';
  return { ok: true, content };
}
