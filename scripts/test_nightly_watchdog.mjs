#!/usr/bin/env node
/**
 * 夜间回归 watchdog 单测 + 离线 CLI 测试（scripts/nightly-watchdog.mjs）。
 *
 * 覆盖：
 *   · evaluateScheduleRuns：无记录 → 告警；今天/昨天有 schedule → 正常；
 *     相差 ≥2 天 → 告警；乱序取最新；非法 createdAt 被过滤；边界（UTC 跨日）
 *   · buildIssueBody：包含判定原因、最近运行链接、排查步骤
 *   · CLI --dry-run --runs-json：正常/告警输出标记与退出码；未知参数/坏 fixture exit 2
 *
 * 用法：node scripts/test_nightly_watchdog.mjs
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateScheduleRuns, buildIssueBody } from './nightly-watchdog.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'scripts', 'nightly-watchdog.mjs');
const NOW = new Date('2026-12-17T12:45:00Z');

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

// ===== 纯函数 =====
{
  const r = evaluateScheduleRuns([], NOW);
  check('无记录 → 告警', r.shouldAlert === true && r.latest === null && r.daysWithout === null, JSON.stringify(r));
}
{
  const r = evaluateScheduleRuns([{ createdAt: '2026-12-17T12:12:00Z', conclusion: 'success' }], NOW);
  check('今天跑过 → 正常', r.shouldAlert === false && r.daysWithout === 0, JSON.stringify(r));
}
{
  const r = evaluateScheduleRuns([{ createdAt: '2026-12-16T23:59:59Z', conclusion: 'failure' }], NOW);
  check('昨天跑过（即使失败也算「有运行」）→ 正常', r.shouldAlert === false && r.daysWithout === 1, JSON.stringify(r));
}
{
  const r = evaluateScheduleRuns([{ createdAt: '2026-12-15T12:12:00Z', conclusion: 'success' }], NOW);
  check('相差 2 天 → 告警', r.shouldAlert === true && r.daysWithout === 2, JSON.stringify(r));
}
{
  const runs = [
    { createdAt: '2026-12-10T12:12:00Z', databaseId: 1 },
    { createdAt: '2026-12-16T12:12:00Z', databaseId: 3, conclusion: 'success', url: 'https://example.invalid/run/3' },
    { createdAt: '2026-12-14T12:12:00Z', databaseId: 2 },
  ];
  const r = evaluateScheduleRuns(runs, NOW);
  check('乱序取最新（12-16）→ 正常且 latest 正确',
    r.shouldAlert === false && r.latest.databaseId === 3, JSON.stringify(r));
}
{
  const r = evaluateScheduleRuns([{ createdAt: 'not-a-date' }, { createdAt: null }], NOW);
  check('非法 createdAt 被过滤 → 视为无记录告警', r.shouldAlert === true && r.latest === null, JSON.stringify(r));
}
{
  const r = evaluateScheduleRuns([{ createdAt: '2026-12-16T12:00:00Z', url: 'https://example.invalid/x' }], NOW);
  const body = buildIssueBody(r, { repo: 'o/r', workflowUrl: 'https://github.com/o/r/actions/workflows/e2e-web-full.yml' });
  // 注意：不要用 body.includes(完整 URL) 断言 —— CodeQL 会把它判成
  // js/incomplete-url-substring-sanitization（URL 子串校验）误报。这里断言 URL 尾部与时间戳。
  check('Issue 正文含判定与最近运行链接',
    body.includes(r.reason) && body.includes('2026-12-16T12:00:00Z') && body.includes('/x）'));
  check('Issue 正文含排查步骤与工作流链接',
    body.includes('排查顺序') && body.includes('e2e-web-full.yml'));
}

// ===== CLI（离线，不调 gh）=====
const DIR = mkdtempSync(join(tmpdir(), 'nightly-watchdog-'));
function runCli(args) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 20000 });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
try {
  const okFixture = join(DIR, 'ok.json');
  writeFileSync(okFixture, JSON.stringify([{ createdAt: '2026-12-17T12:12:00Z', conclusion: 'success' }]));
  const ok = runCli(['--dry-run', '--runs-json', okFixture, '--now', NOW.toISOString()]);
  check('CLI 正常：exit 0 且无 WATCHDOG_ALERT',
    ok.code === 0 && ok.out.includes('watchdog 正常') && !ok.out.includes('WATCHDOG_ALERT'), JSON.stringify(ok));

  const alertFixture = join(DIR, 'alert.json');
  writeFileSync(alertFixture, JSON.stringify([{ createdAt: '2026-12-14T12:12:00Z', conclusion: 'success' }]));
  const alert = runCli(['--dry-run', '--runs-json', alertFixture, '--now', NOW.toISOString()]);
  check('CLI 告警：exit 0 且输出 WATCHDOG_ALERT 与正文',
    alert.code === 0 && alert.out.includes('WATCHDOG_ALERT') && alert.out.includes('排查顺序'), JSON.stringify(alert));
  check('CLI 告警：dry-run 不写 issue（输出不含「已创建」）', !alert.out.includes('已创建'));

  const bad = runCli(['--dry-run', '--runs-json', join(DIR, 'missing.json')]);
  check('CLI 缺 fixture → exit 2', bad.code === 2, JSON.stringify(bad));
  const unknown = runCli(['--bogus']);
  check('CLI 未知参数 → exit 2', unknown.code === 2, JSON.stringify(unknown));
} finally {
  rmSync(DIR, { recursive: true, force: true });
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
