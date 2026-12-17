#!/usr/bin/env node
/**
 * E2E 凭证键单一 schema 契约测试（P1-7）。
 *
 * 覆盖：
 *   · schema 结构：6 个凭证键齐全、example/description 非空，renderExampleFile 确定性
 *   · 真实仓库模板 app-e2e/.env.test.example 与 schema 逐字一致（--example --check）
 *   · generate-e2e-env.mjs --example / --check：生成、逐字校验、手改漂移 exit 1、缺文件 exit 1
 *   · generate-e2e-env.mjs --out：全键写文件（0600、精确 KEY=value）、不打印凭证值；
 *     缺键 / 空值 / 含换行一律 exit 1 且不落盘
 *   · 参数校验：无参数 / 冲突参数 / 未知参数 / --check 配 --out → exit 2
 *   · check-e2e-env-keys.mjs（沙箱 --root）四方一致正例 + 反例：
 *     代码读未登记键 / 模板缺键或手改漂移 / 工作流缺键或未用 generator → exit 1
 *   · 真实仓库 check-e2e-env-keys.mjs 通过
 *
 * 用法：node scripts/test_e2e_env_schema.mjs
 */
import { spawnSync } from 'node:child_process';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const GEN = join(ROOT, 'scripts', 'generate-e2e-env.mjs');
const CHECK = join(ROOT, 'scripts', 'check-e2e-env-keys.mjs');
const SANDBOX = mkdtempSync(join(tmpdir(), 'e2e-env-schema-'));

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

function run(script, args, { cwd = SANDBOX, env = {} } = {}) {
  const r = spawnSync(process.execPath, [script, ...args], {
    cwd,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: 20000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { code: r.status === null ? -1 : r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

const ALL_KEYS = [
  'E2E_SUPABASE_URL',
  'E2E_SUPABASE_ANON_KEY',
  'E2E_SUPABASE_SERVICE_ROLE_KEY',
  'E2E_TEST_USERNAME',
  'E2E_TEST_EMAIL',
  'E2E_TEST_PASSWORD',
];
const FULL_ENV = {
  E2E_SUPABASE_URL: 'https://sandbox-project.supabase.co',
  E2E_SUPABASE_ANON_KEY: 'sandbox-anon-key',
  E2E_SUPABASE_SERVICE_ROLE_KEY: 'sandbox-service-role-key',
  E2E_TEST_USERNAME: 'sandbox-user',
  E2E_TEST_EMAIL: 'sandbox-user@example.com',
  E2E_TEST_PASSWORD: 'CANARY-PASSWORD-VALUE-9f2a',
};

try {
  // ── 1. schema 结构 ──
  const lib = await import(pathToFileURL(join(ROOT, 'scripts', '_lib-e2e-env-schema.mjs')).href);
  const schema = lib.E2E_ENV_SCHEMA;
  check('schema 恰好 6 个凭证键且无重复',
    schema.length === 6 && new Set(schema.map((i) => i.key)).size === 6,
    JSON.stringify(schema.map((i) => i.key)));
  check('schema 键集合等于约定的 6 个键',
    ALL_KEYS.every((k) => schema.some((i) => i.key === k)),
    JSON.stringify(schema.map((i) => i.key)));
  check('schema 每项都有非空 example/description',
    schema.every((i) => i.example.trim() && i.description.trim()));
  const expectedExample = lib.renderExampleFile();
  check('renderExampleFile 确定性且包含全部键的示例赋值行',
    expectedExample === lib.renderExampleFile()
      && schema.every((i) => expectedExample.includes(`\n${i.key}=${i.example}\n`)));
  check('真实仓库 app-e2e/.env.test.example 与 schema 渲染逐字一致',
    readFileSync(join(ROOT, 'app-e2e/.env.test.example'), 'utf8') === expectedExample);
  const realCheck = run(GEN, ['--example', '--check'], { cwd: SANDBOX });
  check('generate-e2e-env.mjs --example --check（默认路径）→ exit 0',
    realCheck.code === 0 && realCheck.out.includes('与 schema 一致'),
    `code=${realCheck.code}\n${realCheck.out}`);

  // ── 2. --example / --check 沙箱行为 ──
  const genDir = join(SANDBOX, 'gen');
  mkdirSync(genDir, { recursive: true });
  const ex1 = join(genDir, 'custom.env.example');
  let r = run(GEN, ['--example', ex1]);
  check('--example <path> 生成文件且内容等于 schema 渲染',
    r.code === 0 && readFileSync(ex1, 'utf8') === expectedExample,
    `code=${r.code}\n${r.out}`);
  r = run(GEN, ['--example', ex1, '--check']);
  check('--example <path> --check → exit 0', r.code === 0 && r.out.includes('一致'), r.out);
  writeFileSync(ex1, expectedExample + '# hand edit\n');
  r = run(GEN, ['--example', ex1, '--check']);
  check('模板被手改 → --check exit 1 且提示重新生成',
    r.code === 1 && r.out.includes('不一致') && r.out.includes('--example'),
    `code=${r.code}\n${r.out}`);
  r = run(GEN, ['--example', join(genDir, 'missing.env.example'), '--check']);
  check('模板不存在 → --check exit 1 且提示找不到', r.code === 1 && r.out.includes('找不到'), r.out);

  // ── 3. --out：凭证值只进文件、不进日志；缺键 fail-closed ──
  const outDir = join(SANDBOX, 'out');
  const outFile = join(outDir, 'nested', '.env.test');
  r = run(GEN, ['--out', outFile], { env: FULL_ENV });
  const written = existsSync(outFile) ? readFileSync(outFile, 'utf8') : '';
  const expectedOut = ALL_KEYS.map((k) => `${k}=${FULL_ENV[k]}`).join('\n') + '\n';
  check('--out 全键 → exit 0 且文件内容精确匹配 KEY=value 行', r.code === 0 && written === expectedOut,
    `code=${r.code}\n${r.out}\n${written}`);
  check('--out 文件权限 0600', existsSync(outFile) && (statSync(outFile).mode & 0o777) === 0o600,
    existsSync(outFile) ? (statSync(outFile).mode & 0o777).toString(8) : 'missing');
  check('--out 输出与错误均不含凭证值（canary 不打印）',
    !r.out.includes(FULL_ENV.E2E_TEST_PASSWORD) && !r.out.includes(FULL_ENV.E2E_SUPABASE_SERVICE_ROLE_KEY),
    r.out);

  const partialEnv = { ...FULL_ENV };
  delete partialEnv.E2E_TEST_PASSWORD;
  const outMissing = join(SANDBOX, 'out-missing', '.env.test');
  r = run(GEN, ['--out', outMissing], { env: partialEnv });
  check('--out 缺键 → exit 1、列出缺失键名、不落盘',
    r.code === 1 && r.out.includes('E2E_TEST_PASSWORD') && r.out.includes('缺少') && !existsSync(outMissing),
    `code=${r.code}\n${r.out}\nexists=${existsSync(outMissing)}`);
  check('--out 缺键输出不泄漏其他已提供凭证值', !r.out.includes(FULL_ENV.E2E_SUPABASE_ANON_KEY));

  const emptyEnv = { ...FULL_ENV, E2E_TEST_USERNAME: '   ' };
  const outEmpty = join(SANDBOX, 'out-empty', '.env.test');
  r = run(GEN, ['--out', outEmpty], { env: emptyEnv });
  check('--out 空值 → exit 1、列出键名、不落盘',
    r.code === 1 && r.out.includes('E2E_TEST_USERNAME') && !existsSync(outEmpty),
    `code=${r.code}\n${r.out}`);

  const nlEnv = { ...FULL_ENV, E2E_TEST_EMAIL: 'user@example.com\nE2E_INJECTED=1' };
  const outNl = join(SANDBOX, 'out-nl', '.env.test');
  r = run(GEN, ['--out', outNl], { env: nlEnv });
  check('--out 值含换行 → exit 1、列出键名、不落盘',
    r.code === 1 && r.out.includes('E2E_TEST_EMAIL') && r.out.includes('换行') && !existsSync(outNl),
    `code=${r.code}\n${r.out}`);

  // ── 4. 参数校验 → exit 2 ──
  for (const [name, args] of [
    ['无参数', []],
    ['--example 与 --out 同用', ['--example', ex1, '--out', join(outDir, 'x')]],
    ['--out 缺路径', ['--out']],
    ['未知参数', ['--bogus']],
    ['--check 配 --out', ['--out', join(outDir, 'x'), '--check']],
  ]) {
    r = run(GEN, args);
    check(`参数错误（${name}）→ exit 2`, r.code === 2, `code=${r.code}\n${r.out}`);
  }

  // ── 5. check-e2e-env-keys.mjs 沙箱正反例 ──
  const repo = join(SANDBOX, 'repo');
  mkdirSync(join(repo, 'scripts'), { recursive: true });
  mkdirSync(join(repo, 'app-e2e', 'utils'), { recursive: true });
  mkdirSync(join(repo, '.github', 'workflows'), { recursive: true });
  writeFileSync(join(repo, 'scripts', 'e2e_common.py'),
    ALL_KEYS.map((k) => `${k} = os.environ['${k}']`).join('\n') + '\n');
  writeFileSync(join(repo, 'app-e2e', 'utils', 'test-data.js'), '// reader fixture\n');
  writeFileSync(join(repo, 'app-e2e', '.env.test.example'), expectedExample);
  cpSync(join(ROOT, '.github', 'workflows', 'e2e-web-full.yml'), join(repo, '.github', 'workflows', 'e2e-web-full.yml'));

  r = run(CHECK, ['--root', repo]);
  check('check-e2e-env-keys 沙箱正例 → exit 0 且四方一致', r.code === 0 && r.out.includes('四方'),
    `code=${r.code}\n${r.out}`);

  // 反例 A：代码读取未登记的键
  writeFileSync(join(repo, 'scripts', 'e2e_common.py'),
    ALL_KEYS.map((k) => `${k} = os.environ['${k}']`).join('\n') + '\nE2E_TEST_UNKNOWN_KEY = 1\n');
  r = run(CHECK, ['--root', repo]);
  check('反例：代码新增未登记键 → exit 1 且点名 E2E_TEST_UNKNOWN_KEY',
    r.code === 1 && r.out.includes('E2E_TEST_UNKNOWN_KEY') && r.out.includes('未登记'),
    `code=${r.code}\n${r.out}`);
  writeFileSync(join(repo, 'scripts', 'e2e_common.py'),
    ALL_KEYS.map((k) => `${k} = os.environ['${k}']`).join('\n') + '\n');
  r = run(CHECK, ['--root', repo]);
  check('恢复代码读取后 → exit 0', r.code === 0, r.out);

  // 反例 B：模板缺键 / 手改
  const tplPath = join(repo, 'app-e2e', '.env.test.example');
  writeFileSync(tplPath, expectedExample.replace('E2E_TEST_EMAIL=test-user@example.com\n', ''));
  r = run(CHECK, ['--root', repo]);
  check('反例：模板缺键 → exit 1 且点名 E2E_TEST_EMAIL', r.code === 1 && r.out.includes('E2E_TEST_EMAIL'),
    `code=${r.code}\n${r.out}`);
  writeFileSync(tplPath, expectedExample + '# drift\n');
  r = run(CHECK, ['--root', repo]);
  check('反例：模板被手改注释 → exit 1 且提示重新生成',
    r.code === 1 && r.out.includes('不一致') && r.out.includes('generate-e2e-env.mjs --example'),
    `code=${r.code}\n${r.out}`);
  writeFileSync(tplPath, expectedExample);

  // 反例 C：工作流缺 env 映射 / 未调用 generator
  const wfPath = join(repo, '.github', 'workflows', 'e2e-web-full.yml');
  const wfOriginal = readFileSync(wfPath, 'utf8');
  writeFileSync(wfPath, wfOriginal.replace(/^\s*E2E_TEST_USERNAME:.*\n/m, ''));
  r = run(CHECK, ['--root', repo]);
  check('反例：工作流缺 E2E_TEST_USERNAME 映射 → exit 1 且点名该键',
    r.code === 1 && r.out.includes('E2E_TEST_USERNAME'), `code=${r.code}\n${r.out}`);
  writeFileSync(wfPath, wfOriginal.replace(
    'run: node scripts/generate-e2e-env.mjs --out app-e2e/.env.test',
    'run: printf x > app-e2e/.env.test',
  ));
  r = run(CHECK, ['--root', repo]);
  check('反例：工作流未用 generate-e2e-env.mjs → exit 1 且提示未调用',
    r.code === 1 && r.out.includes('未调用'), `code=${r.code}\n${r.out}`);
  writeFileSync(wfPath, wfOriginal);
  r = run(CHECK, ['--root', repo]);
  check('恢复工作流后 → exit 0', r.code === 0, r.out);

  // ── 6. 真实仓库检查 ──
  r = run(CHECK, [], { cwd: ROOT });
  check('真实仓库 check-e2e-env-keys.mjs → exit 0', r.code === 0 && r.out.includes('四方'),
    `code=${r.code}\n${r.out}`);
} finally {
  rmSync(SANDBOX, { recursive: true, force: true });
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
if (fail > 0) process.exit(1);
