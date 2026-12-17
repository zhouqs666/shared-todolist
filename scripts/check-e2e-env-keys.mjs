/**
 * E2E 凭证键「结构性」检查（P1-7 收敛：单一 schema 派生四方一致）
 *
 * 为什么需要（2026-09-14 批次 C 踩过一次真的）：
 *   4 个双账号 Playwright E2E（scripts/test_*.py）要进 CI 时才发现 —— **CI 生成的
 *   `app-e2e/.env.test` 里没有 E2E_TEST_USERNAME**（只有 E2E_TEST_EMAIL）。而 App 的登录框
 *   收的是**用户名**，python 侧直接读 E2E_TEST_USERNAME → 在 CI 上必然拿不到凭证。
 *   这类「本地能过、CI 挂」的最常见成因就是**环境键少了一个**。
 *
 * 单一事实来源：`scripts/_lib-e2e-env-schema.mjs` 的 `E2E_ENV_SCHEMA`。
 * 检查四方是否与 schema 一致：
 *   A. 被读取方：app-e2e/utils/* 与 scripts/test_*.py、scripts/e2e_common.py 等出现的键
 *      → 必须与 schema 键集合**双向相等**（代码读了未登记的、或 schema 登记了没人读的 → 非零退出）
 *   B. 模板：app-e2e/.env.test.example → 必须与 `renderExampleFile()` **逐字一致**
 *      （由 `node scripts/generate-e2e-env.mjs --example app-e2e/.env.test.example` 生成）
 *   C. 生成方：.github/workflows/e2e-web-full.yml → 必须调用
 *      `node scripts/generate-e2e-env.mjs --out app-e2e/.env.test`，且 env 中每个键都映射了
 *      `${{ secrets.<同名键> }}`
 *
 * ⚠️ 2026-09-17 起生成方只剩一个（`e2e-web-full.yml`）—— `e2e-app.yml` 已从 CI 移除
 *    （模拟器套件改按需手动跑）。若将来恢复设备测试的自动触发，把它的路径加回列表。
 *
 * 用法：node scripts/check-e2e-env-keys.mjs [--root <repo>]
 * 退出码：0 = 一致；1 = 不一致；2 = 用法错误。
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  E2E_ENV_EXAMPLE_PATH,
  E2E_ENV_KEYS,
  renderExampleFile,
} from './_lib-e2e-env-schema.mjs';

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KEY_RE = /E2E_(?:SUPABASE|TEST)_[A-Z0-9_]+/g;
const KEYS = (text) => new Set(text.match(KEY_RE) || []);

function parseArgs(argv) {
  let root = DEFAULT_ROOT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) root = resolve(argv[++i]);
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log('用法：node scripts/check-e2e-env-keys.mjs [--root <repo>]');
      process.exit(0);
    } else {
      console.error(`✗ 未知或缺少值的参数：${argv[i]}`);
      process.exit(2);
    }
  }
  return { root };
}

const { root } = parseArgs(process.argv.slice(2));

/**
 * 只认**赋值/映射行**里的键（整行注释直接跳过）。
 * 第一版用全文匹配时，删掉模板里的键仍被注释满足 → 负向用例漏判。
 */
const ASSIGNED_KEYS = (text) => {
  const out = new Set();
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    for (const k of KEYS(t)) out.add(k);
  }
  return out;
};

// ---------- A. 代码要读的键（读取方）----------
const utilsDir = join(root, 'app-e2e', 'utils');
const readers = [
  'scripts/e2e_common.py',
  ...(existsSync(join(root, 'scripts'))
    ? readdirSync(join(root, 'scripts')).filter((f) => /^test_.*\.py$/.test(f)).map((f) => `scripts/${f}`)
    : []),
  ...(existsSync(utilsDir) ? readdirSync(utilsDir).map((f) => `app-e2e/utils/${f}`) : []),
  'scripts/serve-test.mjs',
  'scripts/reset-test-db.mjs',
];

const used = new Map(); // key -> 第一个读到它的文件
for (const rel of readers) {
  const abs = join(root, rel);
  if (!existsSync(abs)) continue;
  for (const k of KEYS(readFileSync(abs, 'utf8'))) {
    if (!used.has(k)) used.set(k, rel);
  }
}

const schemaKeys = new Set(E2E_ENV_KEYS);

// ---------- B. 模板（scheme 生成物，逐字比对）----------
const examplePath = join(root, E2E_ENV_EXAMPLE_PATH);
const example = existsSync(examplePath) ? readFileSync(examplePath, 'utf8') : null;
const declared = example === null ? new Set() : ASSIGNED_KEYS(example);

// ---------- C. 生成 .env.test 的工作流列表 ----------
const workflows = ['.github/workflows/e2e-web-full.yml'];
const generated = new Map();
for (const rel of workflows) {
  const abs = join(root, rel);
  if (!existsSync(abs)) {
    generated.set(rel, null);
    continue;
  }
  const text = readFileSync(abs, 'utf8');
  const inFile = new Set();
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    if (!/\$\{\{\s*secrets\./.test(t)) continue;
    for (const k of KEYS(t)) inFile.add(k);
  }
  const perKeyMapped = [...schemaKeys].every((k) => {
    const re = new RegExp(`^\\s*${k}:\\s*\\$\\{\\{\\s*secrets\\.${k}\\s*\\}\\}`, 'm');
    return re.test(text);
  });
  const usesGenerator = /node\s+scripts\/generate-e2e-env\.mjs\s+--out\s+app-e2e\/\.env\.test/.test(text);
  generated.set(rel, { inFile, perKeyMapped, usesGenerator });
}

let problems = 0;
const fail = (m) => { problems++; console.log(`  ✗ ${m}`); };
const ok = (m) => console.log(`  ✓ ${m}`);

console.log('\n=== E2E 凭证键一致性检查（单一 schema）===\n');
console.log(`  schema 键（${schemaKeys.size}）：${[...schemaKeys].sort().join(', ')}`);
console.log(`  代码读取的键（${used.size}）：${[...used.keys()].sort().join(', ')}`);

const missingInSchema = [...used.keys()].filter((k) => !schemaKeys.has(k)).sort();
if (missingInSchema.length) {
  fail(`代码读取了未登记到 scripts/_lib-e2e-env-schema.mjs 的键：${missingInSchema.join(', ')}`);
  missingInSchema.forEach((k) => console.log(`        （被 ${used.get(k)} 读取）`));
} else {
  ok('schema 覆盖了代码读取的全部键');
}

const unusedInSchema = [...schemaKeys].filter((k) => !used.has(k)).sort();
if (unusedInSchema.length) {
  fail(`scripts/_lib-e2e-env-schema.mjs 登记了但代码未读取的键（历史残留，确认后删）：${unusedInSchema.join(', ')}`);
} else {
  ok('schema 每个键都被代码读取（无闲置键）');
}

for (const [rel, info] of generated) {
  if (info === null) {
    fail(`找不到工作流 ${rel}`);
    continue;
  }
  if (!info.usesGenerator) {
    fail(`${rel} 未调用 \`node scripts/generate-e2e-env.mjs --out app-e2e/.env.test\` 生成 .env.test`);
  } else {
    ok(`${rel} 通过 generate-e2e-env.mjs 生成 .env.test`);
  }
  const missing = [...schemaKeys].filter((k) => !info.inFile.has(k)).sort();
  if (missing.length) {
    fail(`${rel} 生成的 .env.test 缺少：${missing.join(', ')}`);
    missing.forEach((k) => console.log(`        （被 ${used.get(k) || '?'} 读取 —— CI 上会直接拿不到值）`));
  } else if (!info.perKeyMapped) {
    fail(`${rel} 的 env 映射未逐键写为 \`KEY: \${{ secrets.KEY }}\`（键位需与 schema 同名 secrets）`);
  } else {
    ok(`${rel} 逐键覆盖了全部 ${schemaKeys.size} 个 schema 键`);
  }
}

if (example === null) {
  fail(`找不到模板 ${E2E_ENV_EXAMPLE_PATH}`);
} else {
  const missingInExample = [...schemaKeys].filter((k) => !declared.has(k)).sort();
  if (missingInExample.length) {
    fail(`${E2E_ENV_EXAMPLE_PATH} 缺少：${missingInExample.join(', ')}（新同学照模板填会漏）`);
  } else if (example !== renderExampleFile()) {
    fail(`${E2E_ENV_EXAMPLE_PATH} 与 schema 生成结果不一致（手改或过期）—— 运行 \`node scripts/generate-e2e-env.mjs --example ${E2E_ENV_EXAMPLE_PATH}\` 重新生成`);
  } else {
    ok(`${E2E_ENV_EXAMPLE_PATH} 与 schema 逐字一致`);
  }
}

const unusedInExample = [...declared].filter((k) => !schemaKeys.has(k)).sort();
if (unusedInExample.length) {
  console.log(`  ⚠️  模板里有但 schema 未登记的键：${unusedInExample.join(', ')}`);
}

console.log('');
if (problems) {
  console.log(`✗ 共 ${problems} 处不一致：CI 会在运行到一半时才失败，请先修这里。\n`);
  process.exit(1);
}
console.log('✅ 四方（schema / 代码读取 / 模板 / 工作流生成）凭证键一致\n');
