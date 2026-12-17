#!/usr/bin/env node
/**
 * 测试分层与数据隔离契约守卫（CI/CD P1-5，纯静态、零依赖、进 PR Node 回归）。
 *
 * 背景：夜间 Web E2E 一度是「什么断言都往里塞」的桶：12 个 Python 文件 1 万行，连 Toast 的
 * CSS 宽度上限、花的生长曲线关键帧都靠登录 + 真实待办 + 随机文案去量。结果是发现晚、跑批贵、
 * flaky 修不完。P1-5 定下的分层规则必须能机器判定，否则下一个人又会顺手加第 13 个 E2E：
 *
 *   1. **夜间 Web E2E 冻结在 12 条**：新增交互优先写 PR 门禁里的 Node / 组件测试
 *      （scripts/test_*.mjs，fake clock / 静态页 / mock Realtime）；只有「跨页 + 真实库 + Realtime」
 *      这类必须全链路的场景才值得进夜间清单，且必须显式改这里的 EXPECTED_NIGHT_FILES 与本文件。
 *   2. **暂停清单显式**：scripts/ 下其余 test_*.py 只允许 PAUSED_E2E 里的条目（目前只有
 *      test_achievements，成就入口自 2026-12-15 起暂停接入），防止悄悄新增文件绕过运行器。
 *   3. **数据隔离契约**：每条启用的 E2E 必须：
 *        · 从 e2e_common 引入 resolve_base（/__dbinfo 自证是测试库，铁律一）
 *        · 从 e2e_common 引入 load_test_creds（只用测试账号，不碰生产密码）
 *        · 调 cleanup_test_data（测试库清理走 reset-test-db 的显式 id 通道）
 *        · 数据文案使用 web 通道命名空间前缀 `E2E-测试`（reset-test-db 只删该前缀且排除 APP 的
 *          `E2E-APP-`；两通道命名空间不能重叠）
 *   4. **运行器契约**：run-web-e2e.mjs 的 ALL_FILES 解析结果与本文件 EXPECTED_NIGHT_FILES 完全一致，
 *      且 QUARANTINE 校验（_lib-quarantine）仍存在、运行器仍以 /__dbinfo 做硬闸。
 *
 * 用法：node scripts/test_e2e_layering.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = join(ROOT, 'scripts');

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

/** 夜间全量回归冻结清单（顺序与 run-web-e2e.mjs 一致；改它必须同时改这里并走 PR 评审） */
const EXPECTED_NIGHT_FILES = [
  'test_undo_complete', 'test_trash', 'test_offline', 'test_pin', 'test_blindbox',
  'test_reminder', 'test_camera_image', 'test_todo_comments', 'test_edit_todo',
  'test_bloom_stage', 'test_note_ceremony', 'test_env_switch',
];
/** 暂停/未接入的 E2E（不参与夜间跑批，只能从 --files 显式点名或刻意恢复时移回） */
const PAUSED_E2E = ['test_achievements'];

console.log('\n=== 测试分层与数据隔离契约 ===\n');

const runnerSrc = readFileSync(join(SCRIPTS, 'run-web-e2e.mjs'), 'utf8');
const allFilesMatch = runnerSrc.match(/const ALL_FILES\s*=\s*\[([\s\S]*?)\];/);
// 去掉块注释/行注释再取字符串字面量：ALL_FILES 里 `/* , 'test_achievements' */` 是暂停标记，不算启用项
const allFilesClean = allFilesMatch
  ? allFilesMatch[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  : '';
const listed = allFilesMatch
  ? [...allFilesClean.matchAll(/['"]([a-z0-9_]+)['"]/g)].map((m) => m[1])
  : [];

check('run-web-e2e.mjs 可解析出 ALL_FILES', listed.length > 0, '未找到 const ALL_FILES = [...]');
check(`夜间 E2E 冻结在 ${EXPECTED_NIGHT_FILES.length} 条且与清单完全一致（顺序也一致）`,
  JSON.stringify(listed) === JSON.stringify(EXPECTED_NIGHT_FILES),
  `实际（${listed.length}）：${listed.join(', ')}`);
check('运行器保留 QUARANTINE 校验（_lib-quarantine）', runnerSrc.includes("from './_lib-quarantine.mjs'")
  && runnerSrc.includes('validateQuarantine(QUARANTINE, ALL_FILES)'));
check('运行器保留 /__dbinfo 隔离硬闸（无法自证测试库即退出）',
  runnerSrc.includes('/__dbinfo') && runnerSrc.includes("info.project !== 'test'") && runnerSrc.includes('info.isolated !== true'));

const pyFiles = readdirSync(SCRIPTS).filter((f) => /^test_.*\.py$/.test(f)).map((f) => f.replace(/\.py$/, '')).sort();
const allowed = new Set([...EXPECTED_NIGHT_FILES, ...PAUSED_E2E]);
const unaccounted = pyFiles.filter((f) => !allowed.has(f));
check('scripts/test_*.py 均在「夜间冻结清单」或显式「暂停清单」内（无黑户新增 E2E）',
  unaccounted.length === 0, `未登记：${unaccounted.join(', ')}`);
check('暂停清单只含预期文件（恢复成就时须显式移回冻结清单）',
  JSON.stringify([...PAUSED_E2E].sort()) === JSON.stringify(pyFiles.filter((f) => !EXPECTED_NIGHT_FILES.includes(f)).sort()),
  `未在夜间清单的文件：${pyFiles.filter((f) => !EXPECTED_NIGHT_FILES.includes(f)).join(', ')}`);

// 数据隔离契约（只检查启用的 12 条；暂停项恢复时也会先移进冻结清单而被本检查覆盖）
const missing = [];
for (const name of EXPECTED_NIGHT_FILES) {
  let src;
  try {
    src = readFileSync(join(SCRIPTS, `${name}.py`), 'utf8');
  } catch {
    missing.push(`${name}:文件不存在`);
    continue;
  }
  if (!/sys\.path\.insert/.test(src)) missing.push(`${name}:sys.path.insert`);
  if (!/from e2e_common import/.test(src)) missing.push(`${name}:from e2e_common import`);
  for (const sym of ['resolve_base', 'load_test_creds', 'cleanup_test_data']) {
    if (!new RegExp(`\\b${sym}\\b`).test(src)) missing.push(`${name}:${sym}`);
  }
  if (!src.includes('E2E-测试')) missing.push(`${name}:E2E-测试 命名空间`);
}
check('12 条 E2E 全部接入隔离硬闸（resolve_base / load_test_creds / cleanup_test_data）与 E2E-测试 命名空间',
  missing.length === 0, missing.slice(0, 12).join(', '));

// reset-test-db 的两通道命名空间隔离（web E2E- 排除 APP E2E-APP-）必须保留
const resetSrc = readFileSync(join(SCRIPTS, 'reset-test-db.mjs'), 'utf8');
check('reset-test-db.mjs 保留 E2E- 前缀 + 排除 E2E-APP- 的跨通道隔离与生产库硬闸',
  resetSrc.includes("const E2E_PREFIX = 'E2E-'")
  && resetSrc.includes("const APP_PREFIX = 'E2E-APP-'")
  && resetSrc.includes('testUrl === prodUrl')
  && resetSrc.includes(".in('id',"));

console.log(`\n== 测试分层契约：${pass} 通过 / ${fail} 失败 ==\n`);
if (fail > 0) process.exit(1);
