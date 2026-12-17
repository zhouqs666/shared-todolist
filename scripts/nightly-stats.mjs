#!/usr/bin/env node
/**
 * 夜间全量回归 4 周统计（CI/CD P0-3，2026-12-17）
 *
 * 为什么需要：目标写得再清楚（4 周通过率 ≥ 90%、flaky < 5%），没有口径一致的数字就无法
 * 判断是否达标。本脚本只读聚合最近 N 天（默认 28）由 schedule 触发的 e2e-web-full 运行：
 *   · 运行通过率 = conclusion=success 的运行数 / 已结束的 schedule 运行数
 *   · flaky 率    = JUnit 里 type="flaky" 的用例数 / 已执行用例数（不含 QUARANTINE 跳过）
 * 数据源：`gh run list` + 每次运行的 `web-e2e-junit` artifact（只读下载到临时目录，用完删）。
 *
 * 用法：
 *   node scripts/nightly-stats.mjs [--days 28]
 *   node scripts/nightly-stats.mjs --runs-json runs.json --junit-dir dir [--now ISO]
 *     （离线复现/单测：runs.json 同 gh run list 输出；dir/<runId>.xml 为对应 JUnit）
 *
 * 退出码：0 = 统计完成（无论是否达标）；1 = 查询失败；2 = 参数/输入错误。
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORKFLOW_FILE = 'e2e-web-full.yml';
export const TARGET_PASS_RATE = 0.9;
export const TARGET_FLAKY_RATE = 0.05;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * 解析 JUnit XML（只读本仓库 run-web-e2e.mjs 产出的形状），返回计数。
 * flaky 显式记为 <failure type="flaky"> —— 不算通过。
 * @param {string} xml
 */
export function parseJunitSummary(xml) {
  const text = String(xml || '');
  const count = (re) => (text.match(re) || []).length;
  const total = count(/<testcase\b/g);
  const flaky = count(/<failure\b[^>]*type="flaky"/g);
  const failed = count(/<failure\b(?![^>]*type="flaky")/g);
  const errors = count(/<error\b/g);
  const skipped = count(/<skipped\b/g);
  const executed = total - skipped;
  return { total, executed, flaky, failed, errors, skipped };
}

/**
 * 纯函数：聚合窗口内 schedule 运行的通过率与 flaky 率。
 * @param {Array<{databaseId:number, createdAt:string, status?:string, conclusion?:string, url?:string}>} runs
 * @param {Object<string, ReturnType<typeof parseJunitSummary>|null>} junitById
 * @param {{now?:Date, days?:number}} [opts]
 */
export function summarizeRuns(runs, junitById = {}, { now = new Date(), days = 28 } = {}) {
  const cutoff = now.getTime() - days * 86400000;
  const inWindow = (Array.isArray(runs) ? runs : [])
    .filter((r) => r && r.status === 'completed' && Number.isFinite(new Date(r.createdAt).getTime()))
    .filter((r) => new Date(r.createdAt).getTime() >= cutoff)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));

  const counts = { pass: 0, fail: 0 };
  let executed = 0;
  let flaky = 0;
  let failedCases = 0;
  let missingJunit = 0;
  const rows = [];

  for (const run of inWindow) {
    const passed = run.conclusion === 'success';
    if (passed) counts.pass++;
    else counts.fail++;
    const j = junitById[run.databaseId] || null;
    if (!j) missingJunit++;
    else {
      executed += j.executed;
      flaky += j.flaky;
      failedCases += j.failed + j.errors;
    }
    rows.push({
      id: run.databaseId,
      createdAt: run.createdAt,
      conclusion: run.conclusion,
      junit: j,
      url: run.url || '',
    });
  }

  const totalRuns = inWindow.length;
  const passRate = totalRuns ? counts.pass / totalRuns : null;
  const flakyRate = executed ? flaky / executed : null;
  return {
    days,
    from: new Date(cutoff).toISOString(),
    to: now.toISOString(),
    totalRuns,
    passedRuns: counts.pass,
    failedRuns: counts.fail,
    passRate,
    executedCases: executed,
    flakyCases: flaky,
    failedCases,
    flakyRate,
    missingJunit,
    rows,
    passTargetMet: totalRuns > 0 && passRate >= TARGET_PASS_RATE,
    flakyTargetMet: executed > 0 && flakyRate < TARGET_FLAKY_RATE,
  };
}

function gh(args) {
  return execFileSync('gh', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
}

function downloadJunit(runId, dir) {
  try {
    gh(['run', 'download', String(runId), '-n', 'web-e2e-junit', '-D', join(dir, String(runId))]);
    const sub = join(dir, String(runId));
    const xmlFile = readdirSync(sub).find((f) => f.endsWith('.xml'));
    if (!xmlFile) return null;
    return parseJunitSummary(readFileSync(join(sub, xmlFile), 'utf8'));
  } catch {
    return null; // 预检就失败的 run 可能没有 JUnit artifact
  }
}

const pct = (v) => (v === null ? '—' : `${(v * 100).toFixed(1)}%`);

function main() {
  const argv = process.argv.slice(2);
  const out = { days: 28, runsJson: null, junitDir: null, now: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--days') out.days = parseInt(argv[++i], 10);
    else if (a === '--runs-json') out.runsJson = argv[++i];
    else if (a === '--junit-dir') out.junitDir = argv[++i];
    else if (a === '--now') out.now = argv[++i];
    else { console.error(`✗ 未知参数：${a}`); process.exit(2); }
  }
  if (!Number.isInteger(out.days) || out.days <= 0) { console.error('✗ --days 必须是正整数'); process.exit(2); }
  const now = out.now ? new Date(out.now) : new Date();
  if (Number.isNaN(now.getTime())) { console.error('✗ --now 不是合法时间'); process.exit(2); }

  let runs;
  const junitById = {};
  let tmpDir = null;
  try {
    if (out.runsJson) {
      try { runs = JSON.parse(readFileSync(out.runsJson, 'utf8')); }
      catch (e) { console.error(`✗ 读取 --runs-json 失败：${e.message}`); process.exit(2); }
    } else {
      const raw = gh([
        'run', 'list', `--workflow=${WORKFLOW_FILE}`, '--event=schedule',
        '--limit=60', '--json=databaseId,createdAt,status,conclusion,url',
      ]);
      runs = JSON.parse(raw || '[]');
    }

    const cutoff = now.getTime() - out.days * 86400000;
    const completed = (runs || []).filter((r) => r.status === 'completed'
      && Number.isFinite(new Date(r.createdAt).getTime()) && new Date(r.createdAt).getTime() >= cutoff);

    if (out.junitDir) {
      for (const r of completed) {
        try {
          junitById[r.databaseId] = parseJunitSummary(readFileSync(join(out.junitDir, `${r.databaseId}.xml`), 'utf8'));
        } catch { junitById[r.databaseId] = null; }
      }
    } else {
      tmpDir = mkdtempSync(join(tmpdir(), 'nightly-stats-'));
      for (const r of completed) junitById[r.databaseId] = downloadJunit(r.databaseId, tmpDir);
    }
  } finally {
    if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  }

  const s = summarizeRuns(runs, junitById, { now, days: out.days });
  console.log(`\n夜间全量回归统计（最近 ${s.days} 天，schedule 触发）`);
  console.log(`窗口：${s.from} ~ ${s.to}`);
  console.log('-'.repeat(72));
  for (const r of s.rows) {
    const j = r.junit;
    console.log(`${r.createdAt.slice(0, 10)}  run ${r.id}  ${(r.conclusion || '').padEnd(8)}`
      + (j ? `  用例 ${j.executed}（flaky ${j.flaky} / 失败 ${j.failed + j.errors}）` : '  无 JUnit'));
  }
  console.log('-'.repeat(72));
  console.log(`运行：${s.totalRuns} 次 ｜ 通过 ${s.passedRuns} / 失败 ${s.failedRuns} ｜ 通过率 ${pct(s.passRate)}`
    + `（目标 ≥ ${(TARGET_PASS_RATE * 100).toFixed(0)}%：${s.passTargetMet ? '达标' : '未达标/样本不足'}）`);
  console.log(`用例：执行 ${s.executedCases} ｜ flaky ${s.flakyCases} ｜ 失败 ${s.failedCases} ｜ flaky 率 ${pct(s.flakyRate)}`
    + `（目标 < ${(TARGET_FLAKY_RATE * 100).toFixed(0)}%：${s.flakyTargetMet ? '达标' : '未达标/样本不足'}）`);
  if (s.missingJunit) console.log(`⚠️ ${s.missingJunit} 次运行缺 JUnit（多为预检阶段失败或 artifact 已过期）`);
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) main();
