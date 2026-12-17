#!/usr/bin/env node
/**
 * 静态把关：文档同步漂移（铁律四）。代码和文档脱节 = 事故温床。
 *
 * 基于 `git diff`（相对 base 的变更集）判定，规则表：
 *
 *   规则 A（数据库迁移 → 产品规格的数据模型）
 *     触发：变更集中出现 `supabase/migration-*.sql`
 *     要求：`PRODUCT-SPEC.md` 的「数据模型」章节也被改动
 *           （章节 = `## …数据模型` 标题行起，到下一个 `## ` 一级标题之前；动态按标题边界解析，
 *            新增/修改/删除只要 hunk 与新文件或 base 文件的该章节行范围相交即算命中）
 *
 *   规则 B（发布通道 / 原生构建 → 发布文档）
 *     触发：变更集中出现 `scripts/release*.mjs`、`capacitor.config.json`、
 *           或路径以 `AndroidManifest.xml` 结尾的任意文件
 *     要求：同时改动以下文档之一：
 *           `docs/release-runbook.md`、`AGENTS.md`、`docs/reference/tech-stack.md`
 *
 *   豁免 marker：`doc-drift-exempt: <原因≥10字>`
 *     **仅认 diff 新增行**（未改动上下文行里的旧 marker 不算；新文件按全部行计新增）。
 *     原因去掉注释结尾（--> / *\/ / -- / 表格 |）后不足 10 字视为无效。
 *     任一处有效 marker → 本次检查整次豁免（评审可见）。
 *
 * base 解析顺序：
 *   1. `--base <ref>`（显式指定；解析失败 exit 2）
 *   2. 环境变量 `GITHUB_EVENT_PATH` 指向的事件 JSON：
 *        · pull_request → `pull_request.base.sha`
 *        · push → `before`（全 0 除外）
 *   3. `origin/main` → `main`
 *   4. CI（GITHUB_ACTIONS=true）且以上皆不可用（如 workflow_dispatch）→ 无 base，按无变更放行
 *   CI 浅克隆（fetch-depth: 1）下 base 对象不在本地时，自动 `git fetch --depth=1 --no-tags origin <sha>`。
 *
 * 模式（P1-7 收敛）：
 *   · 默认 **warning 模式**：发现违规只打印告警（CI 额外输出 `::warning` annotation），
 *     退出码 0，不阻断合并 —— 规则是启发式的，避免误报挡住正常变更；
 *   · `--strict`：违规时退出码 1（本地/发版前自查或规则确认后收紧时使用）。
 *
 * 用法：node scripts/check-doc-drift.mjs [--root <repo>] [--base <ref>] [--strict]
 * 退出码：0 = 通过 / warning 模式告警（含未触发）；1 = --strict 下有违规；2 = 用法 / base 解析 / git 故障。
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  let root = DEFAULT_ROOT;
  let base = null;
  let strict = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) root = path.resolve(argv[++i]);
    else if (argv[i] === '--base' && argv[i + 1]) base = argv[++i];
    else if (argv[i] === '--strict') strict = true;
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log('用法：node scripts/check-doc-drift.mjs [--root <repo>] [--base <ref>] [--strict]');
      console.log('  默认 warning 模式（违规仅告警，退出码 0）；--strict 违规退出码 1。');
      process.exit(0);
    } else {
      console.error(`✗ 未知或缺少值的参数：${argv[i]}`);
      process.exit(2);
    }
  }
  return { root, base, strict };
}

function git(root, args, opts = {}) {
  return execFileSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: opts.timeout ?? 20000,
    maxBuffer: 64 * 1024 * 1024,
  });
}

function tryGit(root, args, opts = {}) {
  try {
    return git(root, args, opts);
  } catch {
    return null;
  }
}

function revParse(root, ref) {
  try {
    return git(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).trim();
  } catch {
    return null;
  }
}

function ensureCommit(root, ref, env) {
  const direct = revParse(root, ref);
  if (direct) return direct;
  // CI 浅克隆：base 对象不在本地 → 拉取该提交（actions/checkout 默认保留 token，contents: read 足够）
  if (env.GITHUB_ACTIONS === 'true' && /^[0-9a-f]{7,40}$/i.test(ref)) {
    tryGit(root, ['fetch', '--depth=1', '--no-tags', 'origin', ref], { timeout: 60000 });
    return revParse(root, ref);
  }
  return null;
}

function readEvent(env) {
  if (!env.GITHUB_EVENT_PATH) return null;
  try {
    return JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  } catch {
    return null;
  }
}

function resolveBase(root, explicitBase, env) {
  if (explicitBase) {
    const sha = ensureCommit(root, explicitBase, env);
    if (!sha) return { error: `无法解析 --base ${explicitBase}（ref 不存在；CI 浅克隆会尝试自动 fetch）` };
    return { sha, source: `--base ${explicitBase}` };
  }
  const ev = readEvent(env);
  const prBase = ev?.pull_request?.base?.sha;
  if (typeof prBase === 'string' && /^[0-9a-f]{40}$/i.test(prBase)) {
    const sha = ensureCommit(root, prBase, env);
    if (!sha) return { error: `无法解析 PR base sha ${prBase}（对象不在本地且自动 fetch 失败）` };
    return { sha, source: 'GITHUB_EVENT_PATH pull_request.base.sha' };
  }
  const before = ev?.before;
  if (typeof before === 'string' && /^[0-9a-f]{40}$/i.test(before) && !/^0+$/.test(before)) {
    const sha = ensureCommit(root, before, env);
    if (!sha) return { error: `无法解析 push before ${before}（对象不在本地且自动 fetch 失败）` };
    return { sha, source: 'GITHUB_EVENT_PATH before' };
  }
  for (const ref of ['origin/main', 'main']) {
    const sha = revParse(root, ref);
    if (sha) return { sha, source: ref };
  }
  if (env.GITHUB_ACTIONS === 'true') return { sha: null, source: 'workflow_dispatch（无 base）' };
  return { error: '无法确定 diff base：请传 --base <ref>（仓库中也没有 origin/main 或 main）' };
}

/** 「数据模型」章节标题：`## 6. 数据模型`（编号可变） */
const DATA_MODEL_HEADING_RE = /^##\s+(?:\d+\.?\s*)?数据模型\s*$/;

/**
 * 按标题边界定位章节（1-based 行号，含标题行；到下一个 `## ` 之前）。
 * @returns {{start: number, end: number}|null}
 */
function findSectionRange(text, headingRe) {
  if (typeof text !== 'string') return null;
  const lines = text.split('\n');
  let start = null;
  for (let idx = 0; idx < lines.length; idx++) {
    if (headingRe.test(lines[idx])) { start = idx + 1; break; }
  }
  if (start === null) return null;
  let end = lines.length;
  for (let idx = start; idx < lines.length; idx++) { // idx 是 0-based，从标题下一行开始找下一个 H2
    if (/^##\s+/.test(lines[idx])) { end = idx; break; } // 下一标题 1-based = idx+1 → 本章节末行 = idx
  }
  return { start, end };
}

function intersects(a1, a2, b1, b2) {
  return a1 <= b2 && b1 <= a2;
}

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const MARKER_RE = /doc-drift-exempt:\s*(.+)$/;

/**
 * 解析 unified diff 的 hunk 头（不依赖具体内容，只判行范围是否落在章节内）。
 */
function parseHunks(diffText) {
  const hunks = [];
  for (const line of diffText.split('\n')) {
    const m = line.match(HUNK_RE);
    if (!m) continue;
    hunks.push({
      oldStart: parseInt(m[1], 10),
      oldCount: m[2] === undefined ? 1 : parseInt(m[2], 10),
      newStart: parseInt(m[3], 10),
      newCount: m[4] === undefined ? 1 : parseInt(m[4], 10),
    });
  }
  return hunks;
}

function collectAddedLines(root, compareCommit, untracked) {
  const added = [];
  let diff = '';
  try {
    diff = git(root, ['diff', '--unified=0', '--no-color', '--no-ext-diff', compareCommit]);
  } catch {
    diff = '';
  }
  let curFile = null;
  for (const line of diff.split('\n')) {
    const dm = line.match(/^diff --git a\/.* b\/(.*)$/);
    if (dm) { curFile = dm[1]; continue; }
    const pm = line.match(/^\+\+\+ b\/(.*)$/);
    if (pm) { curFile = pm[1]; continue; }
    if (line.startsWith('+') && !line.startsWith('+++')) {
      added.push({ file: curFile || '(unknown)', text: line.slice(1) });
    }
  }
  for (const rel of untracked) {
    let buf;
    try { buf = fs.readFileSync(path.join(root, rel)); } catch { continue; }
    if (buf.includes(0)) continue;
    for (const line of buf.toString('utf8').split(/\r?\n/)) {
      added.push({ file: rel, text: line });
    }
  }
  return added;
}

function cleanMarkerReason(raw) {
  // 不用带嵌套量词的正则（CodeQL：js/polynomial-redos），逐次剥离注释/表格结尾
  let s = String(raw).trim();
  for (;;) {
    const before = s;
    s = s.replace(/(?:-->|\*\/|--|\|)\s*$/, '').trim();
    if (s === before) break;
  }
  return s;
}

function isMigrationFile(rel) {
  return /^supabase\/migration-[^/]+\.sql$/.test(rel);
}

function isReleaseTrigger(rel) {
  return /^scripts\/release[^/]*\.mjs$/.test(rel)
    || rel === 'capacitor.config.json'
    || rel === 'AndroidManifest.xml'
    || rel.endsWith('/AndroidManifest.xml');
}

const RELEASE_DOC_TARGETS = [
  'docs/release-runbook.md',
  'AGENTS.md',
  'docs/reference/tech-stack.md',
];

// ── 主流程 ─────────────────────────────────────────────────────────
const { root, base: explicitBase, strict } = parseArgs(process.argv.slice(2));
const env = process.env;

const base = resolveBase(root, explicitBase, env);
if (base.error) {
  console.error(`✗ ${base.error}`);
  process.exit(2);
}

if (!base.sha) {
  console.log(`ℹ️ ${base.source}：没有可比对的 base，跳过文档漂移检查`);
  process.exit(0);
}

let compareCommit;
try {
  const mb = tryGit(root, ['merge-base', base.sha, 'HEAD']);
  compareCommit = (mb && mb.trim()) || base.sha;
  git(root, ['diff', '--name-only', '-z', compareCommit]);
} catch (e) {
  console.error(`✗ git diff 失败（base ${base.sha.slice(0, 8)}）：${String(e.stderr || e.message || e).trim().split('\n')[0]}`);
  process.exit(2);
}

const diffNames = git(root, ['diff', '--name-only', '-z', compareCommit]).split('\0').filter(Boolean);
const untracked = (tryGit(root, ['ls-files', '--others', '--exclude-standard', '-z']) || '').split('\0').filter(Boolean);
const changed = new Set([...diffNames, ...untracked]);

// 豁免 marker：只认 diff 新增行（含未跟踪新文件）
const addedLines = collectAddedLines(root, compareCommit, untracked);
let exempt = null;
let invalidMarkerCount = 0;
for (const { file, text } of addedLines) {
  const m = text.match(MARKER_RE);
  if (!m) continue;
  const reason = cleanMarkerReason(m[1]);
  if (reason.length >= 10) exempt = { file, reason };
  else invalidMarkerCount++;
}

const violations = [];
const satisfied = [];

// ── 规则 A：数据库迁移 → PRODUCT-SPEC.md 数据模型章节 ──
const migrationTriggers = [...changed].filter(isMigrationFile).sort();
if (migrationTriggers.length > 0) {
  const specChanged = changed.has('PRODUCT-SPEC.md');
  let touched = false;
  let note = '';
  if (specChanged) {
    const oldSpec = tryGit(root, ['show', `${compareCommit}:PRODUCT-SPEC.md`]);
    let newSpec = null;
    try { newSpec = fs.readFileSync(path.join(root, 'PRODUCT-SPEC.md'), 'utf8'); } catch { newSpec = null; }
    const oldRange = findSectionRange(oldSpec, DATA_MODEL_HEADING_RE);
    const newRange = findSectionRange(newSpec, DATA_MODEL_HEADING_RE);
    if (!oldRange && !newRange) {
      note = '无法定位「数据模型」章节（需 ## …数据模型 标题）';
    } else {
      const diff = tryGit(root, ['diff', '--unified=0', '--no-color', '--no-ext-diff', compareCommit, '--', 'PRODUCT-SPEC.md']) || '';
      for (const h of parseHunks(diff)) {
        if (h.oldCount > 0 && oldRange
          && intersects(h.oldStart, h.oldStart + h.oldCount - 1, oldRange.start, oldRange.end)) { touched = true; break; }
        if (h.newCount > 0 && newRange
          && intersects(h.newStart, h.newStart + h.newCount - 1, newRange.start, newRange.end)) { touched = true; break; }
      }
      if (!touched) {
        const ranges = [];
        if (newRange) ranges.push(`当前第 ${newRange.start}–${newRange.end} 行`);
        if (oldRange) ranges.push(`base 第 ${oldRange.start}–${oldRange.end} 行`);
        note = `「数据模型」章节${ranges.length ? `（${ranges.join('；')}）` : ''}未命中任何改动`;
      }
    }
  }
  if (touched) {
    satisfied.push(`规则 A：迁移改动（${migrationTriggers.join('、')}）已同步 PRODUCT-SPEC.md「数据模型」章节`);
  } else {
    violations.push({
      rule: 'A',
      triggers: migrationTriggers,
      detail: specChanged
        ? `PRODUCT-SPEC.md 有改动但未涉及「数据模型」章节（${note}）`
        : '未同步修改 PRODUCT-SPEC.md 的「数据模型」章节',
      fix: '同步更新 PRODUCT-SPEC.md「数据模型」章节（## …数据模型），或在 diff 新增行写 `doc-drift-exempt: <原因≥10字>`',
    });
  }
}

// ── 规则 B：发布脚本 / 原生配置 → runbook / AGENTS.md / tech-stack.md ──
const releaseTriggers = [...changed].filter(isReleaseTrigger).sort();
if (releaseTriggers.length > 0) {
  const docTouched = RELEASE_DOC_TARGETS.filter((d) => changed.has(d));
  if (docTouched.length > 0) {
    satisfied.push(`规则 B：发布/原生改动（${releaseTriggers.join('、')}）已同步文档（${docTouched.join('、')}）`);
  } else {
    violations.push({
      rule: 'B',
      triggers: releaseTriggers,
      detail: `未同步修改任一发布文档（${RELEASE_DOC_TARGETS.join('、')}）`,
      fix: '同步更新 docs/release-runbook.md、AGENTS.md 或 docs/reference/tech-stack.md，或在 diff 新增行写 `doc-drift-exempt: <原因≥10字>`',
    });
  }
}

// ── 输出 ──
if (exempt) console.log(`  ⚠️ 显式豁免：${exempt.file} —— ${exempt.reason}`);

if (violations.length > 0 && exempt) {
  for (const s of satisfied) console.log(`  ✓ ${s}`);
  console.log(`✓ 文档同步检查通过：${violations.length} 项违规已由显式豁免覆盖（${exempt.reason}）`);
  process.exit(0);
}

if (violations.length > 0) {
  if (strict) {
    console.error(`\n✗ 文档同步检查失败（铁律四，--strict）：${violations.length} 项违规\n`);
    for (const v of violations) {
      console.error(`  【规则 ${v.rule}】触发文件：${v.triggers.join('、')}`);
      console.error(`    缺失：${v.detail}`);
      console.error(`    修复：${v.fix}\n`);
    }
    if (invalidMarkerCount > 0) {
      console.error(`  （另有 ${invalidMarkerCount} 处 doc-drift-exempt 原因不足 10 字，视为无效）\n`);
    }
    process.exit(1);
  }

  // 默认 warning 模式（P1-7）：不阻断，但要让人看见
  console.log(`\n⚠️ 文档同步检查告警（铁律四，warning 模式不阻断；加 --strict 可阻断）：${violations.length} 项违规\n`);
  for (const v of violations) {
    console.log(`  【规则 ${v.rule}】触发文件：${v.triggers.join('、')}`);
    console.log(`    缺失：${v.detail}`);
    console.log(`    修复：${v.fix}\n`);
    if (env.GITHUB_ACTIONS === 'true') {
      const msg = `文档同步告警【规则 ${v.rule}】${v.triggers.join('、')}：${v.detail}（修复：${v.fix.replace(/[\r\n]+/g, ' ')}）`;
      console.log(`::warning title=文档同步检查（warning 模式）::${msg.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
    }
  }
  if (invalidMarkerCount > 0) {
    console.log(`  （另有 ${invalidMarkerCount} 处 doc-drift-exempt 原因不足 10 字，视为无效）\n`);
  }
  process.exit(0);
}

for (const s of satisfied) console.log(`  ✓ ${s}`);
console.log(`✓ 文档同步检查通过：变更 ${changed.size} 个文件，规则触发 ${satisfied.length ? `${satisfied.length} 项且已同步` : '0 项'}`);
