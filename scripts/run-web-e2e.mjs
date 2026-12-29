/**
 * Web 通道全量回归运行器（12 个双账号 Playwright E2E）
 *
 * 为什么要有这个脚本，而不是在工作流里写个 for 循环：
 *   1. **逐文件独立的干净初态**：每个文件跑之前先归零测试库（硬删 E2E- 待办 + 贴纸）。
 *      跑 E2E 的通病是「上一个用例留下的数据污染下一个用例」；文件之间不该有隐含依赖。
 *   2. **flaky 治理要显式**：失败自动重试一次，但重试通过**不算通过** —— 记为 FLAKY 并
 *      打 ::warning:: 标注。行业做法是「重试是兜底、不是解药」（学习方案 §3.6）：
 *      静默重试会把真 bug 洗成绿灯，所以这里一定要留下痕迹，并把 flake 数写进 Run Summary。
 *   3. **一份能读懂的结果**：每个文件的耗时与结论汇总成表，CI 日志里一眼能看出
 *      「是哪个用例挂了、挂了多久」，而不是 2000 行滚动输出。
 *
 * 铁律一：只允许打在**测试库**上。连不上、或对方自证不是测试库 → 拒绝运行（fail-closed）。
 *   被测服务器 = `node scripts/serve-test.mjs`（端口 3100，改写 supabase.js 指向测试库）；
 *   本脚本绝不启动端口 3000 的那个（托管生产库）。
 *
 * 用法：
 *   node scripts/serve-test.mjs &            # 先起测试服务器（本脚本不会替你起，隔离必须显式）
 *   node scripts/run-web-e2e.mjs             # 跑全部 12 个
 *   node scripts/run-web-e2e.mjs --files test_trash,test_offline
 *   node scripts/run-web-e2e.mjs --keep-data # 失败现场保留（E2E_KEEP_DATA=1，不归零）
 *   node scripts/run-web-e2e.mjs --no-retry  # 关闭重试（排查 flaky 时用，看清楚第一次到底怎么挂的）
 *   node scripts/run-web-e2e.mjs --fail-on-flaky  # 有 flaky 也判失败（想要「零容忍」时开）
 *   node scripts/run-web-e2e.mjs --enforce-budget # 超时长预算判失败（P2 硬约束；默认只报告；夜间 workflow 显式启用）
 *   node scripts/run-web-e2e.mjs --junitxml /tmp/web-e2e-junit.xml   # 额外产出结构化报告（CI 归档用）
 *
 * 隔离（quarantine）：见下方 QUARANTINE —— 长期红且短期修不掉的用例显式跳过，
 *   记为 QUARANTINE（不计 PASS、不影响退出码），理由必填；`--files` 点名时一律照跑。
 *
 * 退出码：0 = 全部通过（含「第 1 次失败、重试通过」的 FLAKY，除非 --fail-on-flaky；未开 --enforce-budget 时时长超限只告警）；
 *         1 = 有文件重试后仍失败，或开启 --enforce-budget 且有时长超限；2 = 隔离校验不通过 / 参数用法错误（不碰任何测试）。
 */

import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateQuarantine } from './_lib-quarantine.mjs';
import { collectDurationOverruns, shouldFailForBudget } from './_lib-e2e-budget.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = join(ROOT, 'scripts');
const BASE = process.env.E2E_BASE || 'http://localhost:3100';
const PYTHON = process.env.PYTHON || 'python3';

/** 全量清单（顺序刻意稳定：先不写库的完成撤销，再回收站，再离线，再置顶章节，再盲盒，再提醒，图片/相机，留言板，编辑待办，最后心里话仪式、环境切换、成就骨架）
 *  【2026-12-17 P1-5：测试分层冻结 12 条】夜间清单不再增长：纯逻辑/数值/动画时序/布局细断言
 *  下沉到 PR Node/组件测试（见 docs/nightly-regression.md §6）。要新增/恢复 E2E 必须同时改
 *  scripts/test_e2e_layering.mjs 的冻结清单并走 PR 评审（否则 PR 门禁红）。
 *  【成就 F-21 · 2026-12-15 暂停接入】test_achievements 注释保留：成就入口已从测试包摘除，
 *  这个用例跑起来必然红。恢复成就时把它加回清单末尾（并同步冻结清单）。 */
const ALL_FILES = ['test_undo_complete', 'test_trash', 'test_offline', 'test_pin', 'test_blindbox', 'test_reminder', 'test_camera_image', 'test_todo_comments', 'test_edit_todo', 'test_bloom_stage', 'test_note_ceremony', 'test_env_switch' /* , 'test_achievements' */];

/**
 * 隔离名单（quarantine）：长期红、且已确认「短期内修不掉」的用例放这里。
 *
 * 行业做法是「连续失败自动 quarantine：打标签 + 跳过 + 开单」——不隔离，长期红会被无视，
 * 等于没有红灯。但**跳过必须是显式、可评审的决定**：
 * 自动跳过会把真 bug 藏起来，所以这里由人改、由 PR 评审，不在 CI 里自动写入。
 *
 * 被隔离的用例：不跑、在汇总表与 JUnit 里显式记为 QUARANTINE（**绝不计为 PASS**），
 * 也不影响退出码。每条必须写清四个字段（校验见 _lib-quarantine.mjs，过期仍留在名单里会
 * 直接 exit 2 逼一次显式复核）：
 *   - reason      为什么隔离（现象与根因线索）
 *   - owner       谁负责跟进
 *   - expires     复核截止日（YYYY-MM-DD，过了这天校验失败）
 *   - reintroduce 什么条件放回（如「改为按通知 id 断言后连续 3 晚通过」）
 *
 * 例：{ file: 'test_reminder', reason: '对账时序竞态', owner: 'zhouqs666',
 *       expires: '2026-12-31', reintroduce: '改为按通知 id 断言且连续 3 晚通过后放回' }
 */
const QUARANTINE = [
];

/**
 * 夜间时长预算：读 scripts/e2e-nightly-manifest.json 的 maxDurationSec / totalMaxDurationSec。
 * P0 阶段 0 只报告；P2（2026-12-28）增加 --enforce-budget：显式传 flag 时超限判失败（退出码 1），
 * 默认仍只报告；--files 子集不比较总时长（见 _lib-e2e-budget.mjs）。
 */
function loadDurationBudgets() {
  try {
    const m = JSON.parse(readFileSync(join(SCRIPTS, 'e2e-nightly-manifest.json'), 'utf8'));
    const perFile = new Map((m.files || []).map((f) => [f.file, f.maxDurationSec]));
    return { perFile, totalMax: typeof m.totalMaxDurationSec === 'number' ? m.totalMaxDurationSec : null };
  } catch (e) {
    console.log(`  ⚠️ 未读取到 e2e-nightly-manifest.json 时长预算（仅跳过预算报告）：${e.message}`);
    return { perFile: new Map(), totalMax: null };
  }
}

const argv = process.argv.slice(2);
const hasFlag = (f) => argv.includes(f);
const argValue = (f) => {
  const i = argv.indexOf(f);
  return i >= 0 ? argv[i + 1] : undefined;
};

const KEEP_DATA = hasFlag('--keep-data');
const RETRY = !hasFlag('--no-retry');
const FAIL_ON_FLAKY = hasFlag('--fail-on-flaky');
const ENFORCE_BUDGET = hasFlag('--enforce-budget');
const JUNIT_PATH = argValue('--junitxml');
// 传了 flag 却没给路径 = 用法写错，直接退出而不是静默不产出报告
if (hasFlag('--junitxml') && !JUNIT_PATH) {
  console.error('✗ --junitxml 需要跟一个输出路径（如 /tmp/web-e2e-junit.xml）');
  process.exit(2);
}

const requested = argValue('--files');
const files = requested ? requested.split(',').map((s) => s.trim()).filter(Boolean) : ALL_FILES;

// ===== 参数校验：只接受已知文件，避免 --files 手滑变成「什么都没跑」的假绿灯 =====
const unknown = files.filter((f) => !ALL_FILES.includes(f));
if (unknown.length) {
  console.error(`✗ 未知用例：${unknown.join(', ')}`);
  console.error(`  可用：${ALL_FILES.join(', ')}`);
  process.exit(2);
}

// 隔离名单校验（文件名必须是已知用例 / 不重复 / reason+owner+expires+reintroduce 齐全 /
// 未过期）：拼错会静默失效，漏字段会让隔离变成「永久不跑且没人负责」—— 一律 fail-closed（exit 2）。
const quarantineErrors = validateQuarantine(QUARANTINE, ALL_FILES);
if (quarantineErrors.length) {
  console.error('✗ QUARANTINE 名单校验失败：');
  for (const e of quarantineErrors) console.error(`   - ${e}`);
  process.exit(2);
}

// ===== quarantine：隔离名单只在「全量跑」时生效 =====
// 显式 --files 点名的用例一律跑 —— 你都点名了，说明就是要验证它（验证修复是否生效时必须能跑到）。
const quarantineMap = new Map(QUARANTINE.map((q) => [q.file, q.reason]));
const quarantined = requested ? [] : files.filter((f) => quarantineMap.has(f));
const runFiles = files.filter((f) => !quarantined.includes(f));

const bar = '='.repeat(64);
console.log(`\n${bar}`);
console.log('Web 通道全量回归（双账号 Playwright E2E）');
console.log(bar);
console.log(`  测试服务器：${BASE}`);
console.log(`  用例：${files.length} 个 → ${files.join(', ')}`);
console.log(`  失败重试：${RETRY ? '开（重试通过记为 FLAKY，不算通过）' : '关'}`);
console.log(`  时长预算：${ENFORCE_BUDGET ? '硬约束（超限判失败，--enforce-budget）' : '仅报告（不判失败；加 --enforce-budget 开启硬约束）'}`);
console.log(`  初态：${KEEP_DATA ? '保留现场（不归零）' : '每个文件前归零测试库'}`);
if (quarantined.length) {
  console.log(`  ⏭ 隔离跳过 ${quarantined.length} 个（记为 QUARANTINE，不计为 PASS）：`);
  for (const f of quarantined) console.log(`     - ${f}.py：${quarantineMap.get(f)}`);
}

// ===== 硬闸：先证明对方是测试库（fail-closed，铁律一）=====
function assertTestServer() {
  const r = spawnSync(
    process.execPath,
    ['-e', `fetch('${BASE}/__dbinfo').then(r=>r.text()).then(t=>process.stdout.write(t)).catch(e=>{console.error(String(e));process.exit(1)})`],
    { encoding: 'utf8', timeout: 10000 }
  );
  if (r.status !== 0) {
    console.error(`\n✗ 连不上测试服务器 ${BASE}`);
    console.error('  请先启动：node scripts/serve-test.mjs   （端口 3100，连测试库）');
    console.error('  注意：绝不能用 npm start（3000，那是生产库）。\n');
    process.exit(2);
  }
  let info;
  try {
    info = JSON.parse(r.stdout);
  } catch {
    console.error(`\n✗ ${BASE}/__dbinfo 未返回合法 JSON，无法自证隔离 → 拒绝运行\n`);
    process.exit(2);
  }
  if (info.project !== 'test' || info.isolated !== true || !info.prodUrl) {
    console.error(`\n✗ 对方自证不是隔离的测试库：${JSON.stringify(info)} → 拒绝运行\n`);
    process.exit(2);
  }
  console.log(`  测试库：${info.supabaseUrl}`);
  console.log(`  生产库：${info.prodUrl}  ← 本次运行绝不触碰`);
}

function runNode(script, { quiet = true } = {}) {
  const r = spawnSync(process.execPath, [join(SCRIPTS, script)], {
    encoding: 'utf8',
    env: { ...process.env, ...(KEEP_DATA ? { E2E_KEEP_DATA: '1' } : {}) },
    timeout: 120000,
  });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  if (!quiet || r.status !== 0) process.stdout.write(out);
  return { ok: r.status === 0, out };
}

/** 跑一个用例文件一次；返回 { ok, seconds, output }
 *
 * P3（2026-12-30）：由 spawnSync 改为 spawn 流式转发。spawnSync 会把子进程 stdout 全部缓冲到
 * 退出才打印，CI 日志里同一文件的所有行时间戳相同 → 拿不到「哪个步骤吃了时间」（步骤级归因）；
 * 改为逐块按行转发后，行到达即打，Actions 日志时间戳即真实步骤时间（多数脚本 print 已带
 * flush=True，其余由 PYTHONUNBUFFERED=1 兜底）。output 仍完整累积供 summaryLine 解析；
 * 600s 硬超时与退出码判定保持不变。
 */
function runOnce(file) {
  return new Promise((resolve) => {
    const started = Date.now();
    let output = '';
    let pending = '';
    let settled = false;
    let timedOut = false;
    // 单用例硬超时 600s：全链路用例（如 test_bloom_stage：花房视觉/动效/入谱/种子袋/降级/FX/
    // reduced-motion/30 次逐档真实点击）在高 RTT 网络（单次 ~0.5s）下实测 250–313s，300s 只剩
    // 极窄余量，一次网络抖动就会把「断言全过」误杀成超时；2026-12-16 扩到 30 种花后本机实测
    // 343–401s（新增 25 种 probe 全帧 + 真实舞台 390/360 测量），420s 余量不足一分钟，调到 600s；
    // CI 快网下其它用例远早于此完成。
    const child = spawn(PYTHON, [join(SCRIPTS, `${file}.py`)], {
      // PYTHONUNBUFFERED=1：管道模式下 Python 的 print 默认块缓冲（blindbox/env_switch 的 check
      // 没带 flush=True），不设它则整份输出仍在进程退出时才到达，流式就白做了。
      env: { ...process.env, PYTHONUNBUFFERED: '1', E2E_BASE: BASE, E2E_RUNNER: '1', ...(KEEP_DATA ? { E2E_KEEP_DATA: '1' } : {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    // setEncoding('utf8') 用内部 StringDecoder 缓冲跨 chunk 的多字节字符（等同旧 spawnSync 的
    // encoding:'utf8'）；直接 chunk.toString('utf8') 在管道 64KB 边界切到中文半截时会产生乱码，
    // 既污染日志也会让 summaryLine 抓不到「通过: X 失败: Y」。
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    const forward = (chunk) => {
      const s = String(chunk);
      output += s;
      pending += s;
      let nl;
      while ((nl = pending.indexOf('\n')) !== -1) {
        process.stdout.write(pending.slice(0, nl + 1));
        pending = pending.slice(nl + 1);
      }
    };
    child.stdout.on('data', forward);
    child.stderr.on('data', forward);
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 600000);
    const finish = (ok, errorMsg) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (pending) { process.stdout.write(pending); pending = ''; }
      if (timedOut) console.error(`\n✗ ${file}.py 超过 600s 硬超时，已强制结束\n`);
      if (errorMsg) {
        console.error(`\n✗ 无法执行 ${PYTHON}（${errorMsg}）`);
        console.error('  CI 上需要 pip install -r scripts/requirements-e2e.txt 并 playwright install chromium\n');
      }
      resolve({ ok, seconds: (Date.now() - started) / 1000, output });
    };
    child.on('error', (err) => finish(false, err.message));
    child.on('close', (code) => finish(code === 0, null));
  });
}

/** 从输出里抓最后一行「通过: X  失败: Y」，让汇总表能显示断言级结果 */
function summaryLine(output) {
  const lines = (output || '').split('\n').map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/^(通过|Passed)[:：]/.test(lines[i]) || /通过.*失败/.test(lines[i])) return lines[i];
  }
  return '';
}

assertTestServer();

const results = [];
let aborted = false;

for (const [i, file] of runFiles.entries()) {
  console.log(`\n${'-'.repeat(64)}`);
  console.log(`[${i + 1}/${runFiles.length}] ${file}.py`);
  console.log('-'.repeat(64));

  if (!KEEP_DATA) {
    const reset = runNode('reset-test-db.mjs');
    if (!reset.ok) {
      console.error(`✗ 测试库归零失败，无法保证干净初态 → 中止后续用例`);
      results.push({ file, attempt1: 'RESET-FAIL', attempt2: '-', seconds: 0, note: '' });
      aborted = true;
      break;
    }
    console.log('  → 测试库已归零');
  }

  console.log(`  → 第 1 次运行…`);
  const first = await runOnce(file);

  if (first.ok) {
    results.push({ file, attempt1: 'PASS', attempt2: '-', seconds: first.seconds, note: summaryLine(first.output) });
    console.log(`  ✓ PASS（${first.seconds.toFixed(1)}s）`);
    continue;
  }

  const firstSummary = summaryLine(first.output);
  if (!RETRY) {
    results.push({ file, attempt1: 'FAIL', attempt2: '-', seconds: first.seconds, note: firstSummary });
    console.log(`  ✗ FAIL（${first.seconds.toFixed(1)}s）—— 未重试（--no-retry）`);
    continue;
  }

  console.log(`  ✗ 第 1 次失败（${first.seconds.toFixed(1)}s）。重试前再归零一次，排除上次残留的干扰…`);
  if (!KEEP_DATA) runNode('reset-test-db.mjs');
  console.log(`  → 第 2 次运行…`);
  const second = await runOnce(file);

  if (second.ok) {
    results.push({
      file,
      attempt1: 'FAIL',
      attempt2: 'PASS',
      seconds: first.seconds + second.seconds,
      note: firstSummary,
    });
    console.log(`  ⚠️ FLAKY：第 1 次失败、重试通过 —— 这**不算通过**，必须查根因（学习方案 §3.6）`);
    console.log(`::warning title=flaky test::${file}.py 首次失败、重试通过（首次结果：${firstSummary || '见上方日志'}）`);
  } else {
    results.push({
      file,
      attempt1: 'FAIL',
      attempt2: 'FAIL',
      seconds: first.seconds + second.seconds,
      note: firstSummary,
    });
    console.log(`  ✗ FAIL：两次都失败`);
    // 硬失败也要在 Actions 页面留下「是哪个用例」的标注 —— 否则失败邮件/Annotations
    // 只有一句 exit code 1,每次都要进完整日志里翻(2026-09-28 排查夜跑 flaky 时,
    // 6 个失败夜的 Annotations 全是裸的 "Process completed with exit code 1",无法判读)。
    console.log(`::error title=web E2E 失败::${file}.py 两次尝试均失败（首次判定：${firstSummary || '见上方日志'}）`);
  }
}

// ===== 汇总 =====
const pad = (s, n) => String(s).padEnd(n, ' ');
console.log(`\n${bar}`);
console.log('汇总');
console.log(bar);
console.log(`${pad('用例', 24)}${pad('第 1 次', 9)}${pad('第 2 次', 9)}${pad('耗时', 9)}结论`);
console.log('-'.repeat(64));
for (const r of results) {
  const verdict = r.attempt1 === 'PASS' ? 'PASS' : r.attempt2 === 'PASS' ? 'FLAKY' : r.attempt1 === 'RESET-FAIL' ? 'ABORT' : 'FAIL';
  console.log(`${pad(r.file + '.py', 24)}${pad(r.attempt1, 9)}${pad(r.attempt2, 9)}${pad(r.seconds.toFixed(1) + 's', 9)}${verdict}`);
}
for (const f of quarantined) {
  console.log(`${pad(f + '.py', 24)}${pad('-', 9)}${pad('-', 9)}${pad('-', 9)}QUARANTINE`);
}
console.log('-'.repeat(64));

const passed = results.filter((r) => r.attempt1 === 'PASS').length;
const flaky = results.filter((r) => r.attempt1 !== 'PASS' && r.attempt2 === 'PASS').length;
const failed = results.filter((r) => r.attempt1 !== 'PASS' && r.attempt2 !== 'PASS').length;
const totalSeconds = results.reduce((a, r) => a + r.seconds, 0);
// 「未执行」只统计本该跑却没跑的（前置用例 abort 后剩下的）；隔离跳过单独计数，不混在一起
const skipped = runFiles.length - results.length;

console.log(`总耗时 ${totalSeconds.toFixed(1)}s ｜ ${passed} 直接通过 ／ ${flaky} flaky ／ ${failed} 失败`
  + (skipped ? ` ／ ${skipped} 未执行` : '')
  + (quarantined.length ? ` ／ ${quarantined.length} 隔离跳过` : ''));

// ===== 时长预算（默认仅报告；--enforce-budget 硬约束）=====
const budgets = loadDurationBudgets();
const budgetOverruns = collectDurationOverruns(results, budgets, { requested: Boolean(requested), allFiles: ALL_FILES });
const budgetFailed = shouldFailForBudget(budgetOverruns, { enforceBudget: ENFORCE_BUDGET });
const budgetMode = ENFORCE_BUDGET ? '硬约束：超限判失败' : '仅报告，不判失败';
const budgetLine = budgetOverruns.length
  ? `⏱ 时长预算（${budgetMode}）：⚠️ 超出 ${budgetOverruns.length} 项 —— `
    + budgetOverruns.map((o) => `${o.name} ${o.actual.toFixed(1)}s > ${o.limit}s`).join('；')
  : `⏱ 时长预算（${budgetMode}）：✅ 全部在 manifest 预算内`;
console.log(budgetLine);
for (const o of budgetOverruns) {
  const level = budgetFailed ? 'error' : 'warning';
  console.log(`::${level} title=nightly E2E 超时长预算::${o.name} ${o.actual.toFixed(1)}s > 预算 ${o.limit}s（见 scripts/e2e-nightly-manifest.json）`);
}

if (flaky) {
  console.log('\n⚠️ flaky 用例（首次失败、重试通过）：');
  for (const r of results.filter((x) => x.attempt1 !== 'PASS' && x.attempt2 === 'PASS')) {
    console.log(`   - ${r.file}.py ｜ 首次判定：${r.note || '见日志'}`);
  }
  console.log('   重试是兜底不是解药：请按「截图 → 复现原始请求 → 查环境契约」三步定位（见 CODE-REVIEW）。');
}

// ===== Run Summary（GitHub Actions 里渲染成表格，历史趋势就靠它）=====
if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = results.map((r) => {
    const verdict = r.attempt1 === 'PASS' ? '✅ PASS' : r.attempt2 === 'PASS' ? '⚠️ FLAKY' : r.attempt1 === 'RESET-FAIL' ? '⛔ ABORT' : '❌ FAIL';
    return `| ${r.file}.py | ${r.attempt1} | ${r.attempt2} | ${r.seconds.toFixed(1)}s | ${verdict} |`;
  });
  const quarantineRows = quarantined.map(
    (f) => `| ${f}.py | - | - | - | ⏭ QUARANTINE：${quarantineMap.get(f)} |`
  );
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      '## Web 全量回归（双账号 Playwright E2E）',
      '',
      `测试库：\`${BASE}\`（生产库由 \`/__dbinfo\` 自证隔离）`,
      '',
      '| 用例 | 第 1 次 | 第 2 次 | 耗时 | 结论 |',
      '|---|---|---|---|---|',
      ...rows,
      ...quarantineRows,
      '',
      `**${passed} 直接通过 ／ ${flaky} flaky ／ ${failed} 失败**`
        + (quarantined.length ? ` ／ ${quarantined.length} 隔离跳过` : '')
        + `（总耗时 ${totalSeconds.toFixed(1)}s）`,
      '',
      budgetLine,
      '',
      '> FLAKY = 首次失败、重试通过。它**不算通过**：每日全量回归的价值在于发现趋势，',
      '> 每次出现 flaky 都应当按「截图 → 复现被测应用的原始请求 → 查环境契约」三步定位根因。',
      ...(quarantined.length
        ? ['', '> QUARANTINE = 隔离名单里的用例本次没跑。它**同样不算通过**，理由见表格最后一列。']
        : []),
      '',
    ].join('\n')
  );
}

// ===== JUnit XML（结构化报告，机器可读）=====
// 为什么需要它：Run Summary 只在 Actions 页面里看得见、产物一周后就消失；而「红灯必须归因」
// 需要能长期留存、能被趋势分析消费的结构化结果。
// flaky 在这里**显式记为 `<failure type="flaky">`**：它不算通过，记成 pass 就等于把它洗绿了。
function xmlEscape(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function writeJunit(outPath) {
  const executed = new Set(results.map((r) => r.file));
  const cases = [];
  let errors = 0;

  for (const r of results) {
    const name = `${r.file}.py`;
    const time = r.seconds.toFixed(3);
    let body = '';
    if (r.attempt1 === 'RESET-FAIL') {
      errors++;
      body = `<error type="reset-fail" message="测试库归零失败，后续用例已中止">${xmlEscape(r.note)}</error>`;
    } else if (r.attempt1 === 'PASS') {
      body = '';
    } else if (r.attempt2 === 'PASS') {
      body = `<failure type="flaky" message="首次失败、重试通过（不算通过）">首次判定：${xmlEscape(r.note || '见日志')}</failure>`;
    } else {
      body = `<failure type="failure" message="两次尝试均失败">首次判定：${xmlEscape(r.note || '见日志')}</failure>`;
    }
    cases.push(`    <testcase classname="scripts" name="${xmlEscape(name)}" time="${time}">${body}</testcase>`);
  }

  // 未执行的用例（前置用例 abort 后剩下的）也要出现在报告里 —— 缺行会被读成「它通过了」
  for (const f of runFiles) {
    if (executed.has(f)) continue;
    cases.push(`    <testcase classname="scripts" name="${xmlEscape(`${f}.py`)}" time="0"><skipped message="前序用例中止，未执行" /></testcase>`);
  }

  // 隔离跳过的用例同样要出现在报告里，且必须带理由 —— 否则「跳过」与「通过」在报告里长得一样
  for (const f of quarantined) {
    cases.push(`    <testcase classname="scripts" name="${xmlEscape(`${f}.py`)}" time="0"><skipped message="quarantine：${xmlEscape(quarantineMap.get(f))}" /></testcase>`);
  }

  const failures = flaky + failed;
  const skippedTotal = skipped + quarantined.length;
  const time = totalSeconds.toFixed(3);
  const attrs = `tests="${files.length}" failures="${failures}" errors="${errors}" skipped="${skippedTotal}" time="${time}"`;
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="web-e2e-full" ${attrs}>`,
    `  <testsuite name="web-e2e-full" ${attrs}>`,
    ...cases,
    '  </testsuite>',
    '</testsuites>',
    '',
  ].join('\n');

  writeFileSync(outPath, xml, 'utf8');
  console.log(`\n📄 JUnit XML 已写入 ${outPath}（tests=${files.length} failures=${failures} errors=${errors} skipped=${skippedTotal}）`);
}

if (JUNIT_PATH) writeJunit(JUNIT_PATH);

if (aborted || failed > 0 || (FAIL_ON_FLAKY && flaky > 0) || budgetFailed) {
  const reasons = [];
  if (aborted) reasons.push('前序用例中止');
  if (failed > 0) reasons.push(`${failed} 个用例失败`);
  if (FAIL_ON_FLAKY && flaky > 0) reasons.push(`${flaky} 个 flaky 被要求判失败`);
  if (budgetFailed) reasons.push(`时长超出预算（--enforce-budget）`);
  console.log(`\n✗ ${reasons.join('，')}，退出码 1\n`);
  process.exit(1);
}
console.log('\n✅ 全部通过\n');
