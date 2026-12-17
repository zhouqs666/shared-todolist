#!/usr/bin/env node
/**
 * 文档同步漂移检查（G6 / 铁律四）反例 + 集成测试。
 *
 * 沙箱：临时 git 仓库（base 提交固定一份最小仓库，复制被测脚本），每个用例从 base 重置、
 *       造变更并提交，再以 `--base <baseSha>`（或 GITHUB_EVENT_PATH）运行真实脚本。
 * 断言：
 *   · 无变更 / 非触发文件（preflight-release.mjs、supabase/other.sql、仅改 PRODUCT-SPEC）→ 绿
 *   · 规则 A 反例红：只加 supabase/migration-*.sql → 红且指向规则 A / PRODUCT-SPEC 数据模型；
 *     改了 PRODUCT-SPEC.md 但只动「功能规格」章节 → 仍红（章节范围判定）
 *   · 规则 A 正例绿：迁移 + 改数据模型章节内一行；纯删除章节内一行也算命中
 *   · 规则 B 反例红：只改 scripts/release.mjs / capacitor.config.json / AndroidManifest.xml →
 *     红且列出三个文档目标
 *   · 规则 B 正例绿：分别同步 runbook / AGENTS.md / docs/reference/tech-stack.md → 绿
 *   · 豁免 marker：新增行 ≥10 字有效；短原因无效仍红；未改动上下文行里的旧 marker 不算
 *   · 事件 JSON（GITHUB_EVENT_PATH 的 pull_request.base.sha）可解析 base
 *   · 显式 --base 不存在 / 未知参数 → exit 2（与违规 exit 1 区分）
 *   · P1-7 模式：默认 warning（违规 exit 0 + 告警输出 + GITHUB_ACTIONS 下 ::warning annotation）；
 *     --strict 仍 exit 1（上面所有违规反例都走 --strict）
 *
 * 用法：node scripts/test_doc_drift_guard.mjs
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SANDBOX = mkdtempSync(join(tmpdir(), 'doc-drift-guard-'));
const SCRIPT = join(SANDBOX, 'scripts', 'check-doc-drift.mjs');
const EVENT_FILE = join(tmpdir(), `doc-drift-event-${process.pid}-${Date.now()}.json`);

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

const baseEnv = { ...process.env };
delete baseEnv.GITHUB_ACTIONS;
delete baseEnv.GITHUB_EVENT_PATH;

function runRaw(args, envExtra = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: SANDBOX,
    env: { ...baseEnv, ...envExtra },
    encoding: 'utf8',
    timeout: 20000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { code: r.status === null ? -1 : r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

const g = (args) => execFileSync('git', args, { cwd: SANDBOX, stdio: 'pipe', encoding: 'utf8' }).trim();
let BASE = '';

function runCase(envExtra = {}) {
  return runRaw(['--base', BASE, '--strict'], envExtra);
}
function runCaseWarn(envExtra = {}) {
  return runRaw(['--base', BASE], envExtra);
}
function resetBase() {
  g(['reset', '--hard', '-q', BASE]);
  g(['clean', '-qfd']);
}
function commitAll(msg) {
  g(['add', '-A']);
  g(['commit', '-q', '-m', msg]);
}
function write(rel, content) {
  const abs = join(SANDBOX, rel);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content);
}
function append(rel, extra) {
  const abs = join(SANDBOX, rel);
  const old = readFileSync(abs, 'utf8');
  write(rel, old + extra);
}

const BASE_PRODUCT_SPEC = [
  '# 产品规格',
  '## 5. 功能规格',
  '- 功能一条',
  '## 6. 数据模型',
  '### 6.1 表清单',
  '- todos',
  '## 7. 技术架构',
  '- 架构说明',
  '',
].join('\n');

try {
  // ── 沙箱 base 仓库 ──
  mkdirSync(join(SANDBOX, 'scripts'), { recursive: true });
  cpSync(join(ROOT, 'scripts', 'check-doc-drift.mjs'), SCRIPT);

  write('PRODUCT-SPEC.md', BASE_PRODUCT_SPEC);
  write('docs/release-runbook.md', '# 发布 Runbook\n旧说明\n');
  write('AGENTS.md', '# Rules\n旧规则\n');
  write('docs/reference/tech-stack.md', '# Tech\n旧技术栈\n');
  write('scripts/release.mjs', '// release\n');
  write('scripts/preflight-release.mjs', '// not a trigger\n');
  write('capacitor.config.json', '{"appId":"x"}\n');
  write('android/app/src/main/AndroidManifest.xml', '<manifest/>\n');
  write('supabase/migration-base.sql',
    '-- base migration\n-- doc-drift-exempt: 基线里的豁免说明文字超过十个字\nCREATE TABLE base();\n');
  write('supabase/other.sql', '-- other\n');

  g(['init', '-q']);
  g(['checkout', '-q', '-b', 'main']);
  g(['config', 'user.email', 'sandbox@example.com']);
  g(['config', 'user.name', 'sandbox']);
  commitAll('init');
  BASE = g(['rev-parse', 'HEAD']);

  // ── 1. 无变更 → 绿 ──
  {
    const r = runCase();
    check('无变更 → exit 0 且提示未触发', r.code === 0 && r.out.includes('文档同步检查通过') && r.out.includes('规则触发 0 项'),
      `code=${r.code}\n${r.out.slice(0, 500)}`);
  }

  // ── 2. 规则 A 反例红：只加迁移文件 ──
  {
    write('supabase/migration-g6-a.sql', 'CREATE TABLE a();\n');
    commitAll('migration only');
    const r = runCase();
    check('规则 A：只加迁移文件 → exit 1', r.code === 1, `code=${r.code}\n${r.out.slice(0, 500)}`);
    check('规则 A：报错指向规则 A + PRODUCT-SPEC 数据模型',
      r.out.includes('【规则 A】') && r.out.includes('PRODUCT-SPEC.md') && r.out.includes('数据模型'),
      r.out.slice(0, 700));
    resetBase();
  }

  // ── 3. 规则 A：改 PRODUCT-SPEC 但不在数据模型章节 → 仍红 ──
  {
    write('supabase/migration-g6-b.sql', 'CREATE TABLE b();\n');
    write('PRODUCT-SPEC.md', BASE_PRODUCT_SPEC.replace('- 功能一条', '- 功能一条（改）'));
    commitAll('migration + wrong section');
    const r = runCase();
    check('规则 A：迁移 + 只改「功能规格」章节 → exit 1',
      r.code === 1 && r.out.includes('【规则 A】') && r.out.includes('未涉及「数据模型」章节'),
      `code=${r.code}\n${r.out.slice(0, 700)}`);
    resetBase();
  }

  // ── 4. 规则 A 正例绿：迁移 + 改数据模型章节内一行 ──
  {
    write('supabase/migration-g6-c.sql', 'CREATE TABLE c();\n');
    write('PRODUCT-SPEC.md', BASE_PRODUCT_SPEC.replace('- todos', '- todos + 新表 c'));
    commitAll('migration + data model');
    const r = runCase();
    check('规则 A：迁移 + 改数据模型章节 → exit 0 且输出已同步',
      r.code === 0 && r.out.includes('规则 A') && r.out.includes('已同步 PRODUCT-SPEC.md「数据模型」章节'),
      `code=${r.code}\n${r.out.slice(0, 700)}`);
    resetBase();
  }

  // ── 5. 规则 A：纯删除数据模型章节内一行也算命中 ──
  {
    write('supabase/migration-g6-d.sql', 'CREATE TABLE d();\n');
    write('PRODUCT-SPEC.md', BASE_PRODUCT_SPEC.replace('- todos\n', ''));
    commitAll('migration + delete line in data model');
    const r = runCase();
    check('规则 A：迁移 + 删除数据模型内一行 → exit 0',
      r.code === 0 && r.out.includes('规则 A') && r.out.includes('已同步'),
      `code=${r.code}\n${r.out.slice(0, 700)}`);
    resetBase();
  }

  // ── 6. 规则 B 反例红：三个触发源分别单独改 ──
  {
    for (const [file, suffix] of [
      ['scripts/release.mjs', '\n// change\n'],
      ['capacitor.config.json', '\n'],
      ['android/app/src/main/AndroidManifest.xml', '\n'],
    ]) {
      if (file === 'capacitor.config.json') write(file, '{"appId":"x","changed":true}\n');
      else if (file.endsWith('AndroidManifest.xml')) write(file, '<manifest><application/></manifest>\n');
      else append(file, suffix);
      commitAll(`release trigger ${file}`);
      const r = runCase();
      check(`规则 B：只改 ${file} → exit 1 且列出三个文档目标`,
        r.code === 1 && r.out.includes('【规则 B】')
          && r.out.includes('docs/release-runbook.md') && r.out.includes('AGENTS.md') && r.out.includes('docs/reference/tech-stack.md'),
        `code=${r.code}\n${r.out.slice(0, 700)}`);
      resetBase();
    }
  }

  // ── 7. 规则 B 正例绿：分别同步三个文档之一 ──
  {
    for (const doc of ['docs/release-runbook.md', 'AGENTS.md', 'docs/reference/tech-stack.md']) {
      append('scripts/release.mjs', '\n// change\n');
      append(doc, '\n新增说明。\n');
      commitAll(`release + ${doc}`);
      const r = runCase();
      check(`规则 B：release.mjs + 同步 ${doc} → exit 0`,
        r.code === 0 && r.out.includes('规则 B') && r.out.includes(doc) && r.out.includes('已同步'),
        `code=${r.code}\n${r.out.slice(0, 700)}`);
      resetBase();
    }
  }

  // ── 8. 非触发文件 → 绿 ──
  {
    append('scripts/preflight-release.mjs', '\n// change\n');
    commitAll('non-trigger preflight');
    let r = runCase();
    check('只改 preflight-release.mjs → exit 0 未触发', r.code === 0 && r.out.includes('规则触发 0 项'),
      `code=${r.code}\n${r.out.slice(0, 500)}`);
    resetBase();

    append('supabase/other.sql', '-- change\n');
    commitAll('non-trigger sql');
    r = runCase();
    check('只改 supabase/other.sql（非 migration-*）→ exit 0 未触发', r.code === 0 && r.out.includes('规则触发 0 项'),
      `code=${r.code}\n${r.out.slice(0, 500)}`);
    resetBase();

    write('PRODUCT-SPEC.md', BASE_PRODUCT_SPEC.replace('- todos', '- todos + 文档自改'));
    commitAll('doc only');
    r = runCase();
    check('只改 PRODUCT-SPEC.md 数据模型 → exit 0 未触发', r.code === 0 && r.out.includes('规则触发 0 项'),
      `code=${r.code}\n${r.out.slice(0, 500)}`);
    resetBase();
  }

  // ── 9. 豁免 marker：≥10 字有效；短原因无效；上下文旧 marker 不算 ──
  {
    write('supabase/migration-g6-ex.sql',
      '-- doc-drift-exempt: 仅补充迁移文件注释不涉及表结构\nCREATE TABLE ex();\n');
    commitAll('migration with valid exemption');
    let r = runCase();
    check('豁免 marker：新增行 ≥10 字原因 → exit 0 且提示显式豁免',
      r.code === 0 && r.out.includes('显式豁免') && r.out.includes('仅补充迁移文件注释不涉及表结构'),
      `code=${r.code}\n${r.out.slice(0, 600)}`);
    resetBase();

    write('supabase/migration-g6-short.sql', '-- doc-drift-exempt: 临时\nCREATE TABLE s();\n');
    commitAll('migration with short exemption');
    r = runCase();
    check('豁免 marker：原因不足 10 字 → 无效仍 exit 1',
      r.code === 1 && r.out.includes('【规则 A】') && r.out.includes('原因不足 10 字'),
      `code=${r.code}\n${r.out.slice(0, 700)}`);
    resetBase();

    // base 文件的 marker 行未被改动（上下文行），diff 新增行里没有 marker → 不应豁免
    write('supabase/migration-base.sql',
      '-- base migration\n-- doc-drift-exempt: 基线里的豁免说明文字超过十个字\nCREATE TABLE base(id int);\n');
    commitAll('modify base migration but marker is context');
    r = runCase();
    check('豁免 marker：上下文行里的旧 marker 不算（仅认新增行） → exit 1',
      r.code === 1 && r.out.includes('【规则 A】') && !r.out.includes('显式豁免'),
      `code=${r.code}\n${r.out.slice(0, 700)}`);
    resetBase();
  }

  // ── 10. GITHUB_EVENT_PATH 的 pull_request.base.sha 解析 base ──
  {
    writeFileSync(EVENT_FILE, JSON.stringify({ pull_request: { base: { sha: BASE } } }));
    append('scripts/release.mjs', '\n// event base\n');
    append('docs/release-runbook.md', '\n说明。\n');
    commitAll('event base green');
    const r = runRaw([], { GITHUB_EVENT_PATH: EVENT_FILE });
    check('事件 JSON（pull_request.base.sha）→ 解析 base 并 exit 0',
      r.code === 0 && r.out.includes('规则 B') && r.out.includes('已同步'),
      `code=${r.code}\n${r.out.slice(0, 600)}`);
    resetBase();
  }

  // ── 11. 显式 --base 不存在 / 未知参数 → exit 2 ──
  {
    const r = runRaw(['--base', 'refs/heads/does-not-exist-xyz']);
    check('--base 不存在 → exit 2 且提示无法解析', r.code === 2 && r.out.includes('无法解析 --base'),
      `code=${r.code}\n${r.out.slice(0, 400)}`);
    const u = runRaw(['--bogus']);
    check('未知参数 → exit 2', u.code === 2 && u.out.includes('未知或缺少值的参数'),
      `code=${u.code}\n${u.out.slice(0, 400)}`);
  }

  // ── 12. P1-7：默认 warning 模式（不阻断）vs --strict ──
  {
    write('supabase/migration-g6-warn.sql', 'CREATE TABLE warn_only();\n');
    commitAll('migration only (warning mode)');
    const w = runCaseWarn();
    check('warning 模式：只加迁移文件 → exit 0 且输出告警与规则 A 详情',
      w.code === 0 && w.out.includes('告警') && w.out.includes('【规则 A】') && w.out.includes('--strict'),
      `code=${w.code}\n${w.out.slice(0, 700)}`);
    check('warning 模式：无 GITHUB_ACTIONS 时不输出 ::warning annotation',
      !w.out.includes('::warning'),
      w.out.slice(0, 700));
    const wCi = runCaseWarn({ GITHUB_ACTIONS: 'true' });
    check('warning 模式：GITHUB_ACTIONS=true → 输出 ::warning annotation 且仍 exit 0',
      wCi.code === 0 && wCi.out.includes('::warning title=文档同步检查（warning 模式）::'),
      `code=${wCi.code}\n${wCi.out.slice(0, 900)}`);
    const s = runCase();
    check('--strict：同一变更 → exit 1 且输出「--strict」失败标题',
      s.code === 1 && s.out.includes('--strict'),
      `code=${s.code}\n${s.out.slice(0, 600)}`);
    resetBase();
  }
} finally {
  try { rmSync(EVENT_FILE, { force: true }); } catch {}
  rmSync(SANDBOX, { recursive: true, force: true });
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
if (fail > 0) process.exit(1);
