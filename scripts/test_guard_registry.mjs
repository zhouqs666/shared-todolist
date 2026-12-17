#!/usr/bin/env node
/**
 * 自定义守卫登记表校验（P1-7）。
 *
 * 规则：
 *   ① 覆盖：scripts/check-*.mjs、app-e2e/scripts/check-*.mjs 与「核心守卫库/门禁」清单
 *      全部必须在 docs/guard-registry.md 登记表中有一行；
 *   ② 字段：每行 5 列（守卫 / 位置 / 保留理由 / 替代方案评估 / 复核日期），
 *      保留理由与替代方案非空，复核日期为合法 YYYY-MM-DD；
 *   ③ 存在性：登记的路径必须在仓库中真实存在（防止文档写已删除的守卫）；
 *   ④ 过期提示：复核日期早于今天时打印警告（不阻断，避免无人值守时 CI 恒红）；
 *   ⑤ 文档交叉链接：docs/reference/tech-stack.md 必须链接本登记表。
 *
 * 用法：node scripts/test_guard_registry.mjs
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REGISTRY = 'docs/guard-registry.md';

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

const registryPath = join(ROOT, REGISTRY);
if (!existsSync(registryPath)) {
  console.error(`✗ 找不到 ${REGISTRY}`);
  process.exit(1);
}
const text = readFileSync(registryPath, 'utf8');

// 期望登记集合
const checkScripts = [
  ...readdirSync(join(ROOT, 'scripts'))
    .filter((f) => /^check-.*\.mjs$/.test(f))
    .map((f) => `scripts/${f}`),
  ...readdirSync(join(ROOT, 'app-e2e', 'scripts'))
    .filter((f) => /^check-.*\.mjs$/.test(f))
    .map((f) => `app-e2e/scripts/${f}`),
];
const REQUIRED_EXTRA = [
  'scripts/_lib-readonly-guard.mjs',
  'scripts/_lib-quarantine.mjs',
  'scripts/_lib-release-preconditions.mjs',
  'scripts/_lib-dependabot-automerge.mjs',
  'scripts/_lib-e2e-env-schema.mjs',
  'scripts/preflight-release.mjs',
  'scripts/test_instruction_compliance.mjs',
  'scripts/test_e2e_layering.mjs',
  'scripts/test_toast_component.mjs',
  'scripts/test_bloom_logic.mjs',
];
const expected = new Set([...checkScripts, ...REQUIRED_EXTRA]);

// 解析登记表：仅取「登记表」章节里的表格行（含反引号路径首列）
const rows = new Map();
const lines = text.split('\n');
let inTableSection = false;
for (const line of lines) {
  if (/^##\s*登记表/.test(line)) { inTableSection = true; continue; }
  if (inTableSection && /^##\s+/.test(line)) { inTableSection = false; continue; }
  if (!inTableSection || !line.trim().startsWith('|')) continue;
  const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  if (cells.length !== 5) continue;
  const m = cells[0].match(/^`([^`]+)`$/);
  if (!m) continue; // 表头/分隔行
  rows.set(m[1], { location: cells[1], reason: cells[2], alternative: cells[3], reviewDate: cells[4] });
}

const missing = [...expected].filter((p) => !rows.has(p)).sort();
check(`覆盖全部守卫（${expected.size} 个：scripts check-* / app-e2e check-* / 核心守卫库与门禁）`,
  missing.length === 0,
  `未登记：${missing.join(', ')}`);

const stale = [...rows.keys()].filter((p) => !existsSync(join(ROOT, p))).sort();
check('登记表没有指向不存在的文件', stale.length === 0, `陈旧登记：${stale.join(', ')}`);

const badFields = [];
const badDates = [];
const expired = [];
const today = new Date().toISOString().slice(0, 10);
for (const [p, info] of rows) {
  if (info.reason.length < 6 || info.alternative.length < 6 || !info.location) badFields.push(p);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(info.reviewDate) || Number.isNaN(Date.parse(info.reviewDate))) {
    badDates.push(`${p}（${info.reviewDate}）`);
  } else if (info.reviewDate < today) {
    expired.push(`${p}（${info.reviewDate}）`);
  }
}
check('每行都有 位置 / 保留理由 / 替代方案评估 / 复核日期 且非空', badFields.length === 0,
  `字段缺失：${badFields.join(', ')}`);
check('复核日期均为合法 YYYY-MM-DD', badDates.length === 0, `格式错误：${badDates.join(', ')}`);
if (expired.length > 0) {
  console.log(`  ⚠️  复核日期已过期（${today}，不阻断 CI，请安排复核）：${expired.join(', ')}`);
} else {
  console.log(`  ✓ 全部复核日期未过期（今天 ${today}）`);
}

check('文档包含「保留理由 / 替代方案 / 复核日期」口径说明',
  /保留理由/.test(text) && /替代方案/.test(text) && /复核日期/.test(text));

const techStack = readFileSync(join(ROOT, 'docs', 'reference', 'tech-stack.md'), 'utf8');
check('docs/reference/tech-stack.md 链接了 guard-registry.md',
  techStack.includes('docs/guard-registry.md'));

console.log(`\n结果：${pass} 通过，${fail} 失败`);
if (fail > 0) process.exit(1);
