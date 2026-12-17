#!/usr/bin/env node
/**
 * 夜间全量回归 4 周统计单测 + 离线 CLI 测试（scripts/nightly-stats.mjs）。
 *
 * 覆盖：
 *   · parseJunitSummary：区分 flaky / failure / error / skipped（QUARANTINE），executed 不含 skipped
 *   · summarizeRuns：只收窗口内 completed 运行；通过率、flaky 率、缺 JUnit 计数、目标达标判断
 *   · CLI --runs-json --junit-dir：输出汇总与目标判定；未知参数 / 非法 days exit 2
 *
 * 用法：node scripts/test_nightly_stats.mjs
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJunitSummary, summarizeRuns } from './nightly-stats.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'scripts', 'nightly-stats.mjs');
const NOW = new Date('2026-12-17T12:00:00Z');

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites tests="4" failures="2" errors="0" skipped="1">
  <testsuite name="web-e2e-full" tests="4" failures="2" errors="0" skipped="1">
    <testcase classname="scripts" name="test_pin.py" time="1"></testcase>
    <testcase classname="scripts" name="test_reminder.py" time="1"><failure type="flaky" message="首次失败、重试通过（不算通过）">x</failure></testcase>
    <testcase classname="scripts" name="test_note_ceremony.py" time="1"><failure type="failure" message="两次尝试均失败">y</failure></testcase>
    <testcase classname="scripts" name="test_env_switch.py" time="1"><skipped message="quarantine：reason" /></testcase>
  </testsuite>
</testsuites>`;

{
  const j = parseJunitSummary(XML);
  check('JUnit：total=4 / executed=3 / skipped=1', j.total === 4 && j.executed === 3 && j.skipped === 1, JSON.stringify(j));
  check('JUnit：flaky=1 / failed=1 / errors=0', j.flaky === 1 && j.failed === 1 && j.errors === 0, JSON.stringify(j));
}

const XML_OK = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites tests="3" failures="0" errors="0" skipped="0">
  <testsuite name="web-e2e-full" tests="3" failures="0" errors="0" skipped="0">
    <testcase classname="scripts" name="test_pin.py" time="1"></testcase>
    <testcase classname="scripts" name="test_reminder.py" time="1"></testcase>
    <testcase classname="scripts" name="test_note_ceremony.py" time="1"></testcase>
  </testsuite>
</testsuites>`;

const runs = [
  { databaseId: 1, createdAt: '2026-11-01T12:12:00Z', status: 'completed', conclusion: 'success' }, // 窗口外（>28 天）
  { databaseId: 2, createdAt: '2026-12-10T12:12:00Z', status: 'completed', conclusion: 'success' },
  { databaseId: 3, createdAt: '2026-12-11T12:12:00Z', status: 'completed', conclusion: 'failure' },
  { databaseId: 4, createdAt: '2026-12-12T12:12:00Z', status: 'in_progress', conclusion: '' }, // 未结束不计
];
{
  const s = summarizeRuns(runs, {
    2: parseJunitSummary(XML),
    3: null,
  }, { now: NOW, days: 28 });
  check('窗口过滤：只收 2 次 completed（排除 28 天外与进行中）', s.totalRuns === 2 && s.passedRuns === 1 && s.failedRuns === 1, JSON.stringify(s));
  check('通过率 50%', Math.abs(s.passRate - 0.5) < 1e-9);
  check('flaky 率 = 1/3（executed 不含 skipped）', s.executedCases === 3 && s.flakyCases === 1 && s.failedCases === 1 && Math.abs(s.flakyRate - 1 / 3) < 1e-9, JSON.stringify(s));
  check('目标判定：通过率未达标 / flaky 未达标', s.passTargetMet === false && s.flakyTargetMet === false);
  check('缺失 JUnit 计数 = 1（run 3 无 artifact）', s.missingJunit === 1, JSON.stringify(s));
}
{
  const s = summarizeRuns([], {}, { now: NOW, days: 28 });
  check('空样本：通过率/flaky 率为 null 且不判达标',
    s.totalRuns === 0 && s.passRate === null && s.flakyRate === null && s.passTargetMet === false && s.flakyTargetMet === false);
}

// ===== CLI 离线 =====
const DIR = mkdtempSync(join(tmpdir(), 'nightly-stats-'));
try {
  const runsFile = join(DIR, 'runs.json');
  writeFileSync(runsFile, JSON.stringify([
    { databaseId: 10, createdAt: '2026-12-10T12:12:00Z', status: 'completed', conclusion: 'success' },
    { databaseId: 11, createdAt: '2026-12-11T12:12:00Z', status: 'completed', conclusion: 'success' },
  ]));
  writeFileSync(join(DIR, '10.xml'), XML);
  writeFileSync(join(DIR, '11.xml'), XML_OK);
  const r = spawnSync(process.execPath, [SCRIPT, '--runs-json', runsFile, '--junit-dir', DIR, '--now', NOW.toISOString()], {
    cwd: ROOT, encoding: 'utf8', timeout: 20000,
  });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  check('CLI 离线：exit 0 且输出运行与用例汇总',
    r.status === 0 && out.includes('运行：2 次') && out.includes('通过率 100.0%'), JSON.stringify(out));
  check('CLI 离线：flaky 率 = 1/6 = 16.7%（未达标）', out.includes('16.7%') && out.includes('未达标'), out);

  const badArg = spawnSync(process.execPath, [SCRIPT, '--bogus'], { cwd: ROOT, encoding: 'utf8' });
  check('CLI 未知参数 → exit 2', badArg.status === 2);
  const badDays = spawnSync(process.execPath, [SCRIPT, '--days', '0'], { cwd: ROOT, encoding: 'utf8' });
  check('CLI --days 0 → exit 2', badDays.status === 2);
} finally {
  rmSync(DIR, { recursive: true, force: true });
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
