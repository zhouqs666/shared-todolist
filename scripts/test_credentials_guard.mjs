#!/usr/bin/env node
/**
 * 凭据卫生守卫（G2 / 铁律七）的反例测试 —— 证明 check-credentials.mjs 真的会红。
 *
 * 反例（假凭据全部运行时字符串拼接生成，不在仓库落静态字面量）：
 *   1. JS 代码里硬编码凭据字面量
 *   2. .example 文件里裸值假密码
 *   3. 文档里出现具体 @todo.local 账号标识
 *   4. SQL 注释里出现具体 @todo.local 账号标识
 *   5. 豁免 marker 原因不足 10 字仍算违规
 *   6. 令牌指纹（sbp_ 形态）出现即违规
 * 合法对照（必须 exit 0）：
 *   · 占位符 / process.env / ${{ secrets.* }} / ${VAR} / 运行时表达式
 *   · 登录映射路径 public/js/auth.js 的 @todo.local
 *   · e2e- 测试账号任意文件允许
 *   · 合法豁免 marker（同行、原因 ≥10 字）
 *
 * 另验证现网（当前仓库）扫描 0 违规。
 * 用法：node scripts/test_credentials_guard.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = join(ROOT, 'scripts', 'check-credentials.mjs');
const SANDBOX = mkdtempSync(join(tmpdir(), 'cred-guard-'));
const AT = '@todo.' + 'local';

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

function run(args) {
  try {
    const out = execFileSync('node', [CHECK, ...args], { encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, out };
  } catch (err) {
    return { code: err.status ?? 1, out: `${err.stdout || ''}${err.stderr || ''}` };
  }
}

function scanFixture(name, files) {
  const dir = join(SANDBOX, name);
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return run(['--root', dir]);
}

try {
  // 现网基线
  const base = run([]);
  check('当前仓库基线扫描通过（0 违规）', base.code === 0 && /0 处违规/.test(base.out),
    `code=${base.code}\n${base.out.slice(0, 400)}`);

  const fakeKey = 'pass' + 'word';
  const fakeVal = ['Sup3r', 'S3cret', '!', '987'].join('');
  const fakeEmail = 'real' + 'user' + AT;
  const patSample = 'sbp_' + 'a1b2c3d4e5f6g7h8i9j0k1l2';

  // 1. JS 硬编码字面量
  {
    const content = `const ${fakeKey} = '${fakeVal}';\n`;
    const r = scanFixture('bad1-js-literal', { 'public/js/leak.js': content });
    check('bad1 JS 硬编码凭据字面量 —— 变红', r.code === 1, `code=${r.code}`);
    check('bad1 —— 报的是硬编码字面量', r.out.includes('硬编码字面量'), r.out.slice(0, 300));
  }

  // 2. .example 裸值
  {
    const r = scanFixture('bad2-env-example', { 'app-e2e/.env.test.example': `E2E_TEST_PASSWORD=${fakeVal}\n` });
    check('bad2 .example 裸值假密码 —— 变红', r.code === 1, `code=${r.code}`);
    check('bad2 —— 报的是疑似硬编码值', r.out.includes('疑似硬编码值'), r.out.slice(0, 300));
  }

  // 3. 文档里具体 @todo.local 账号
  {
    const r = scanFixture('bad3-doc-email', { 'PRODUCT-SPEC.md': `| 账号 | ${fakeEmail} |\n` });
    check('bad3 文档里具体 @todo.local 账号 —— 变红', r.code === 1, `code=${r.code}`);
    check('bad3 —— 报的是账号标识不允许的位置', r.out.includes('账号标识'), r.out.slice(0, 300));
  }

  // 4. SQL 注释里具体账号 + 短原因 marker 仍红
  {
    const r1 = scanFixture('bad4-sql-email', { 'supabase/migration-x.sql': `-- 账号 ${fakeEmail}\n` });
    check('bad4a SQL 注释里具体 @todo.local 账号 —— 变红', r1.code === 1, `code=${r1.code}`);
    const r2 = scanFixture('bad4b-short-marker', {
      'supabase/migration-x.sql': `-- 账号 ${fakeEmail} -- credential-scan-exempt: 太短\n`,
    });
    check('bad4b marker 原因不足 10 字仍算违规 —— 变红', r2.code === 1, `code=${r2.code}`);
  }

  // 5. 合法豁免 marker
  {
    const r = scanFixture('legal-marker', {
      'supabase/migration-x.sql': `-- 账号 ${fakeEmail} -- credential-scan-exempt: 功能账号占位说明非真实凭据\n`,
    });
    check('legal 合法豁免 marker（≥10 字）—— 通过', r.code === 0, `code=${r.code}\n${r.out.slice(0, 300)}`);
    check('legal —— 打印了显式豁免警告', r.out.includes('显式豁免'), r.out.slice(0, 300));
  }

  // 6. 令牌指纹
  {
    const r = scanFixture('bad5-token', { 'docs/note.md': `令牌：${patSample}\n` });
    check('bad5 令牌指纹 sbp_ —— 变红', r.code === 1, `code=${r.code}`);
    check('bad5 —— 报的是令牌指纹', r.out.includes('令牌指纹'), r.out.slice(0, 300));
  }

  // 合法对照：占位符 / 环境变量 / 运行时表达式
  {
    const r = scanFixture('legal-placeholders', {
      '.env.example': [
        `SUPABASE_ACCESS_TOKEN=sbp_your-scoped-access-token`,
        `E2E_TEST_PASSWORD=your-test-password`,
        `API_KEY=<your-api-key>`,
        `SECRET=...`,
        `TOKEN=\${{ secrets.TOKEN }}`,
      ].join('\n') + '\n',
      '.github/workflows/x.yml': [
        `env:`,
        `  KEY_PASSWORD: \${{ secrets.KEY_PASSWORD }}`,
        `  KEYSTORE_PASSWORD: \${{ secrets.KEYSTORE_PASSWORD }}`,
      ].join('\n') + '\n',
      'scripts/ok.mjs': [
        `const password = process.env.E2E_TEST_PASSWORD;`,
        `const token = await getToken();`,
        `const apiKey = config.apiKey;`,
        `const creds = loadCreds();`,
      ].join('\n') + '\n',
    });
    check('legal 占位符 / env 读取 / 运行时表达式 —— 通过', r.code === 0, `code=${r.code}\n${r.out.slice(0, 400)}`);
  }

  // 合法对照：登录映射路径 + e2e 测试账号任意文件
  {
    const r = scanFixture('legal-allowed-emails', {
      'public/js/auth.js': `const MAP = { 小宝宝: 'xiaobaobao${AT}' };\n`,
      'README.md': `测试账号 e2e-alpha${AT} 可登录测试环境\n`,
    });
    check('legal 登录映射 + e2e 测试账号 —— 通过', r.code === 0, `code=${r.code}\n${r.out.slice(0, 400)}`);
  }

  // 合法对照：形状占位 `<拼音>@todo.local` 不误报
  {
    const r = scanFixture('legal-shape-placeholder', {
      'PRODUCT-SPEC.md': `登录标识用伪域名邮箱（形状 \`<拼音>${AT}\`，不是真邮箱）\n`,
    });
    check('legal 形状占位 <拼音>@todo.local —— 通过', r.code === 0, `code=${r.code}\n${r.out.slice(0, 400)}`);
  }
} finally {
  rmSync(SANDBOX, { recursive: true, force: true });
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
if (fail > 0) process.exit(1);
