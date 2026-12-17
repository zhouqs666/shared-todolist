#!/usr/bin/env node
/**
 * 夜间全量回归 watchdog（CI/CD P0-3，2026-12-17）
 *
 * 为什么要有它：e2e-web-full.yml 已有「失败自动开 issue」，但那条链路的前提是
 * **工作流真的跑了**。以下情况不会产生任何失败通知，红灯会变成彻底没有信号：
 *   · cron 被改坏 / 工作流被改名或删除 / YAML 解析失败
 *   · GitHub 调度器异常或仓库 60 天无活动后 schedule 被自动停用
 *   · 默认分支保护/权限变更导致 schedule 事件不触发
 * 所以 watchdog 不看「跑得成不成功」，只看「最近有没有 schedule 触发的运行」：
 * 连续 2 个自然日（UTC）没有 schedule 运行 → 创建或追加 GitHub Issue。
 *
 * 凭据：只用仓库自带的 GITHUB_TOKEN（workflow 声明 actions: read + issues: write），
 * 不引入外部 Webhook / 第三方凭据（业主 2026-12-17 决策 D）。
 *
 * 用法：
 *   node scripts/nightly-watchdog.mjs                 # CI 用：查 gh run list，必要时开/追加 issue
 *   node scripts/nightly-watchdog.mjs --dry-run       # 只打印判定，不写 issue
 *   node scripts/nightly-watchdog.mjs --dry-run --runs-json fixture.json [--now ISO]
 *                                                     # 离线复现/单测（不调 gh）
 *
 * 退出码：0 = 检查完成（含触发告警并成功开/追加 issue）；1 = 查询或写 issue 失败；
 *         2 = 参数/输入错误。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORKFLOW_FILE = 'e2e-web-full.yml';
export const ISSUE_TITLE_PREFIX = '夜间全量回归未按时运行';
/** 连续多少个自然日（UTC）没有 schedule 运行就告警 */
export const ALERT_DAYS = 2;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** ISO 时间 → UTC 自然日序号（天） */
function utcDayNumber(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86400000);
}

/**
 * 纯函数：根据 schedule 运行记录判断是否告警。
 * 「连续 2 天没有 schedule 运行」= 今天（UTC）与最近一次 schedule 运行的 UTC 日期相差 ≥ 2 天。
 * 例：夜间 12:12 UTC 跑、watchdog 每天 12:45 UTC 查：
 *   - 昨天跑过（今日-最近 = 1）→ 正常（今天的可能刚在排队）；
 *   - 昨天与今天都没跑（今日-最近 = 2）→ 告警。
 *
 * @param {Array<{createdAt:string, databaseId?:number, status?:string, conclusion?:string, url?:string}>} runs
 * @param {Date} [now]
 */
export function evaluateScheduleRuns(runs, now = new Date()) {
  const today = utcDayNumber(now.toISOString());
  const valid = (Array.isArray(runs) ? runs : [])
    .filter((r) => r && typeof r.createdAt === 'string' && r.createdAt.trim())
    .map((r) => ({ ...r, day: utcDayNumber(r.createdAt) }))
    .filter((r) => r.day !== null);
  if (valid.length === 0) {
    return {
      shouldAlert: true,
      daysWithout: null,
      latest: null,
      checkedAt: now.toISOString(),
      reason: `没有任何由 schedule 触发的 ${WORKFLOW_FILE} 运行记录（cron 未生效/被停用/工作流缺失？）`,
    };
  }
  valid.sort((a, b) => b.day - a.day || String(b.createdAt).localeCompare(String(a.createdAt)));
  const latest = valid[0];
  const daysWithout = today - latest.day;
  const shouldAlert = daysWithout >= ALERT_DAYS;
  return {
    shouldAlert,
    daysWithout,
    latest: {
      createdAt: latest.createdAt,
      databaseId: latest.databaseId ?? null,
      status: latest.status ?? null,
      conclusion: latest.conclusion ?? null,
      url: latest.url ?? null,
    },
    checkedAt: now.toISOString(),
    reason: shouldAlert
      ? `最近一次 schedule 运行在 ${latest.createdAt}（距检查日 ${daysWithout} 天），已连续 ${ALERT_DAYS} 天没有新的 schedule 触发`
      : `最近一次 schedule 运行在 ${latest.createdAt}（距检查日 ${daysWithout} 天），在正常窗口内`,
  };
}

/** 构造 Issue 正文 */
export function buildIssueBody(result, { repo = '', workflowUrl = '' } = {}) {
  const lines = [];
  lines.push('夜间全量回归 watchdog 告警：**连续 2 天没有 schedule 触发的运行**。');
  lines.push('');
  lines.push(`- 检查时间（UTC）：${result.checkedAt}`);
  lines.push(`- 判定：${result.reason}`);
  if (result.latest) {
    const link = result.latest.url ? `（${result.latest.url}）` : '';
    lines.push(`- 最近一次 schedule 运行：${result.latest.createdAt}，结论 ${result.latest.conclusion ?? '未知'}${link}`);
  } else {
    lines.push('- 最近一次 schedule 运行：无记录');
  }
  if (workflowUrl) lines.push(`- 工作流：${workflowUrl}`);
  lines.push('');
  lines.push('### 可能原因与排查顺序');
  lines.push('');
  lines.push('1. 打开 Actions 页看 `e2e-web-full.yml` 是否还有定时触发记录（`event=schedule`）；');
  lines.push('2. 检查 `.github/workflows/e2e-web-full.yml` 的 `on.schedule.cron` 是否被改错、YAML 是否解析失败；');
  lines.push('3. 若仓库长期无提交，GitHub 会在 60 天后自动停用 schedule —— 在 Actions 页重新启用工作流；');
  lines.push('4. 手动触发一次验证链路：`gh workflow run e2e-web-full.yml`。');
  lines.push('');
  lines.push('### 处置后');
  lines.push('');
  lines.push('恢复每夜正常触发后，在本 issue 评论确认并关闭；若只是偶发调度延迟，请说明原因。');
  return lines.join('\n');
}

function gh(args, { input } = {}) {
  return execFileSync('gh', args, {
    cwd: ROOT,
    encoding: 'utf8',
    input,
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 60000,
  }).trim();
}

function parseArgs(argv) {
  const out = { dryRun: false, runsJson: null, now: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--runs-json') out.runsJson = argv[++i];
    else if (a === '--now') out.now = argv[++i];
    else {
      console.error(`✗ 未知参数：${a}`);
      process.exit(2);
    }
  }
  if (out.now !== null && Number.isNaN(new Date(out.now).getTime())) {
    console.error(`✗ --now 不是合法时间：${out.now}`);
    process.exit(2);
  }
  return out;
}

function main() {
  const { dryRun, runsJson, now } = parseArgs(process.argv.slice(2));
  const nowDate = now ? new Date(now) : new Date();

  let runs;
  if (runsJson) {
    try {
      runs = JSON.parse(readFileSync(runsJson, 'utf8'));
    } catch (e) {
      console.error(`✗ 读取 --runs-json 失败：${e.message}`);
      process.exit(2);
    }
  } else {
    try {
      // --event schedule 只取定时触发：手动 workflow_dispatch 不能证明「自动化还在跑」
      const raw = gh([
        'run', 'list',
        `--workflow=${WORKFLOW_FILE}`,
        '--event=schedule',
        '--limit=30',
        '--json=databaseId,createdAt,status,conclusion,url',
      ]);
      runs = JSON.parse(raw || '[]');
    } catch (e) {
      console.error(`✗ 查询 schedule 运行记录失败：${e.message}`);
      process.exit(1);
    }
  }

  const result = evaluateScheduleRuns(runs, nowDate);
  const repo = process.env.GITHUB_REPOSITORY || '';
  const server = process.env.GITHUB_SERVER_URL || 'https://github.com';
  const workflowUrl = repo ? `${server}/${repo}/actions/workflows/${WORKFLOW_FILE}` : '';
  const body = buildIssueBody(result, { repo, workflowUrl });

  if (!result.shouldAlert) {
    console.log(`✓ watchdog 正常：${result.reason}`);
    process.exit(0);
  }

  console.log(`::warning title=nightly watchdog::${result.reason}`);
  if (dryRun) {
    console.log('WATCHDOG_ALERT');
    console.log(body);
    process.exit(0);
  }

  try {
    const existing = gh([
      'issue', 'list', '--state', 'open',
      '--search', `in:title "${ISSUE_TITLE_PREFIX}"`,
      '--json', 'number', '--jq', '.[0].number',
    ]);
    if (existing && existing !== 'null') {
      const bodyFile = join(tmpdir(), `nightly-watchdog-${process.pid}-${Date.now()}.md`);
      writeFileSync(bodyFile, body, 'utf8');
      try {
        gh(['issue', 'comment', existing, '--body-file', bodyFile]);
      } finally {
        try { unlinkSync(bodyFile); } catch { /* 清理失败不影响结果 */ }
      }
      console.log(`✓ 已在 issue #${existing} 追加 watchdog 告警`);
    } else {
      const created = gh([
        'issue', 'create',
        '--title', `${ISSUE_TITLE_PREFIX}（watchdog）`,
        '--body', body,
      ]);
      console.log(`✓ 已创建 watchdog issue：${created}`);
    }
  } catch (e) {
    console.error(`✗ 写入 watchdog issue 失败：${e.message}`);
    process.exit(1);
  }
  process.exit(0);
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) main();
