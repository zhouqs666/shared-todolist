#!/usr/bin/env node
/**
 * 发布前自检脚本（G3 / 铁律三）的反例测试。
 *
 * 沙箱：临时 git 仓库 + 假 query-latest-version.mjs（web 历史最高 3.10.21；--native 壳最高 2.8.5 / code 38）
 *       + 假 gh（输出 check-runs JSON）+ android/app/build.gradle（versionName 2.8.6 / versionCode 39）。
 * 用例：
 *   · 非 main 分支 → 报缺 ①
 *   · main 但 public/ 有未提交改动 → 报缺 ①（拒绝）
 *   · 假版本号（低于线上历史最高）→ 报缺 ②
 *   · 版本号格式错误 → 报缺 ②
 *   · CI required check 失败（Admin E2E / CodeQL）→ 报缺 ③
 *   · main + 干净 + 版本更高 + 4 项 required 全绿 → exit 0，打印 ⑥ 待办与 ⑦ 回读命令
 *   · 通道 B：2.8.6 与壳表 2.8.5/code 38 比较通过（不会误拿 web 3.10.21 比较）
 *   · 通道 B：等于壳历史最高 → 报缺 ②；versionCode 未递增 → 报缺 ②；versionName 不一致 → 报缺 ②
 *   · 严格只读：运行前后 git status 一致、沙箱无新增文件
 *
 * 用法：node scripts/test_preflight_release.mjs
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PREFLIGHT_SRC = join(ROOT, 'scripts', 'preflight-release.mjs');
const SANDBOX = mkdtempSync(join(tmpdir(), 'preflight-release-'));
const SCRIPT = join(SANDBOX, 'scripts', 'preflight-release.mjs');
const BIN = join(SANDBOX, 'bin');

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

function sh(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { encoding: 'utf8', stdio: 'pipe', ...opts });
}

function runPreflight(args, envExtra = {}) {
  const r = sh(process.execPath, [SCRIPT, ...args], {
    cwd: SANDBOX,
    env: { ...process.env, PATH: `${BIN}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}`, ...envExtra },
    timeout: 30000,
  });
  return { code: r.status ?? 1, out: `${r.stdout || ''}${r.stderr || ''}` };
}

try {
  // ── 沙箱搭建 ──
  mkdirSync(join(SANDBOX, 'scripts'), { recursive: true });
  mkdirSync(join(SANDBOX, 'public', 'js'), { recursive: true });
  mkdirSync(join(SANDBOX, 'android', 'app'), { recursive: true });
  mkdirSync(BIN, { recursive: true });
  cpSync(PREFLIGHT_SRC, SCRIPT);

  // 假 query-latest-version.mjs：web 历史最高 3.10.21；--native 壳最高 2.8.5 / 最大 code 38
  writeFileSync(join(SANDBOX, 'scripts', 'query-latest-version.mjs'), [
    `if (process.argv.includes('--native')) {`,
    `  console.log('线上最新 enabled 壳版本: 2.8.5');`,
    `  console.log('历史最高壳版本: 2.8.5');`,
    `  console.log('历史最大 versionCode: 38');`,
    `  process.exit(0);`,
    `}`,
    `console.log('线上最新 enabled 版本: 3.10.21');`,
    `console.log('历史最高版本: 3.10.21');`,
    `console.log('  → 新版本号必须严格大于它');`,
  ].join('\n') + '\n');
  // 通道 B 的 versionName / versionCode 权威来源
  writeFileSync(join(SANDBOX, 'android', 'app', 'build.gradle'),
    'versionCode 39\nversionName "2.8.6"\n');
  // 回读脚本占位（⑦ 只看存在性）
  writeFileSync(join(SANDBOX, 'scripts', 'verify-release.mjs'), '// stub\n');
  writeFileSync(join(SANDBOX, 'scripts', 'verify-apk-release.mjs'), '// stub\n');
  writeFileSync(join(SANDBOX, 'public', 'index.html'), '<!doctype html><title>sandbox</title>\n');
  writeFileSync(join(SANDBOX, 'public', 'js', 'app.js'), '// sandbox\n');

  // 假 gh：输出 check-runs JSON（FAKE_GH_MODE=fail-admin/fail-codeql 时对应 required check 为 failure）
  const gh = join(BIN, 'gh');
  writeFileSync(gh, `#!/bin/sh
if [ "$FAKE_GH_MODE" = "fail-admin" ]; then
cat <<'JSON'
{"check_runs":[
  {"name":"Node Regression + Version Check","status":"completed","conclusion":"success"},
  {"name":"Workflow Lint (actionlint)","status":"completed","conclusion":"success"},
  {"name":"Admin E2E (Playwright + Allure)","status":"completed","conclusion":"failure"},
  {"name":"Analyze (javascript-typescript)","status":"completed","conclusion":"success"}
]}
JSON
elif [ "$FAKE_GH_MODE" = "fail-codeql" ]; then
cat <<'JSON'
{"check_runs":[
  {"name":"Node Regression + Version Check","status":"completed","conclusion":"success"},
  {"name":"Workflow Lint (actionlint)","status":"completed","conclusion":"success"},
  {"name":"Admin E2E (Playwright + Allure)","status":"completed","conclusion":"success"},
  {"name":"Analyze (javascript-typescript)","status":"completed","conclusion":"failure"}
]}
JSON
else
cat <<'JSON'
{"check_runs":[
  {"name":"Node Regression + Version Check","status":"completed","conclusion":"success"},
  {"name":"Workflow Lint (actionlint)","status":"completed","conclusion":"success"},
  {"name":"Admin E2E (Playwright + Allure)","status":"completed","conclusion":"success"},
  {"name":"Analyze (javascript-typescript)","status":"completed","conclusion":"success"}
]}
JSON
fi
`);
  chmodSync(gh, 0o755);

  // 初始化 git 仓库（main 分支）
  const g = (args) => execFileSync('git', args, { cwd: SANDBOX, stdio: 'pipe', encoding: 'utf8' });
  g(['init', '-q']);
  g(['checkout', '-q', '-b', 'main']);
  g(['config', 'user.email', 'sandbox@example.com']);
  g(['config', 'user.name', 'sandbox']);
  g(['add', '.']);
  g(['commit', '-q', '-m', 'init']);

  const listSnapshot = () => execFileSync('git', ['status', '--porcelain'], { cwd: SANDBOX, encoding: 'utf8' });

  // ── 1. 正常通过（main + 干净 + 3.10.22 > 3.10.21 + 4 项 required 全绿）──
  {
    const before = listSnapshot();
    const r = runPreflight(['3.10.22']);
    check('main + 干净 + 版本更高 + CI 绿 → exit 0', r.code === 0, `code=${r.code}\n${r.out.slice(0, 800)}`);
    check('输出确认 4 项 required checks（含 CodeQL Analyze）全绿',
      r.out.includes('4 个 required checks 全绿'), r.out.slice(0, 600));
    check('输出包含 ⑥ 设备冒烟待办', r.out.includes('[⑥]') && r.out.includes('人工冒烟') && r.out.includes('待办'), r.out.slice(0, 600));
    check('输出包含 ⑦ 回读脚本与发布后命令', r.out.includes('[⑦]') && r.out.includes('verify-release.mjs 3.10.22'), r.out.slice(0, 600));
    check('输出包含 ④ SQL 交付提醒', r.out.includes('[④]') && r.out.includes('SQL'), r.out.slice(0, 600));
    check('严格只读：git status 运行前后一致且无新文件', listSnapshot() === before && before === '', `before=${JSON.stringify(before)} after=${JSON.stringify(listSnapshot())}`);
    const rootEntries = readdirSync(SANDBOX).sort().join(',');
    check('沙箱未产生临时/写入文件', !rootEntries.includes('release-tmp') && !rootEntries.includes('.preflight'), rootEntries);
  }

  // ── 2. 非 main 分支 → 报缺 ① ──
  {
    g(['checkout', '-q', '-b', 'feature/x']);
    const r = runPreflight(['3.10.22']);
    check('非 main 分支 → exit 1', r.code === 1, `code=${r.code}`);
    check('非 main 分支 → 报缺 ① 且指出分支名', r.out.includes('缺失项：①') && /≠ main|feature\/x/.test(r.out), r.out.slice(0, 600));
    g(['checkout', '-q', 'main']);
  }

  // ── 3. main 但 public/ 有未提交改动 → 拒 ──
  {
    writeFileSync(join(SANDBOX, 'public', 'js', 'dirty.js'), '// dirty\n');
    const r = runPreflight(['3.10.22']);
    check('public/ 未提交改动 → exit 1', r.code === 1, `code=${r.code}`);
    check('public/ 未提交改动 → 报缺 ① 且提到 public', r.out.includes('缺失项：①') && r.out.includes('public'), r.out.slice(0, 600));
    rmSync(join(SANDBOX, 'public', 'js', 'dirty.js'));
  }

  // ── 4. 假版本号（低于线上历史最高）→ 报缺 ② ──
  {
    const r = runPreflight(['3.10.20']);
    check('假版本号 3.10.20 → exit 1', r.code === 1, `code=${r.code}`);
    check('假版本号 → 报缺 ② 且指出不高于历史最高', r.out.includes('缺失项：②') && r.out.includes('不高于线上历史最高 3.10.21'), r.out.slice(0, 600));
    const eq = runPreflight(['3.10.21']);
    check('与历史最高相等（3.10.21）→ 也报缺 ②', eq.code === 1 && eq.out.includes('缺失项：②'), `code=${eq.code}\n${eq.out.slice(0, 400)}`);
  }

  // ── 5. 版本号格式错误 → 报缺 ② ──
  {
    const r = runPreflight(['v3.10.22']);
    check('版本号格式错误 → exit 1 且报缺 ②', r.code === 1 && r.out.includes('缺失项：②') && r.out.includes('格式错误'), `code=${r.code}\n${r.out.slice(0, 400)}`);
  }

  // ── 6. CI required check 失败 → 报缺 ③ ──
  {
    const r = runPreflight(['3.10.22'], { FAKE_GH_MODE: 'fail-admin' });
    check('CI 失败 → exit 1', r.code === 1, `code=${r.code}`);
    check('CI 失败 → 报缺 ③ 且指出失败 check', r.out.includes('缺失项：③') && r.out.includes('Admin E2E'), r.out.slice(0, 600));
  }

  // ── 6b. CodeQL required check 失败 → 报缺 ③ ──
  {
    const r = runPreflight(['3.10.22'], { FAKE_GH_MODE: 'fail-codeql' });
    check('CodeQL 失败 → exit 1', r.code === 1, `code=${r.code}`);
    check('CodeQL 失败 → 报缺 ③ 且指出 Analyze', r.out.includes('缺失项：③') && r.out.includes('Analyze (javascript-typescript)'), r.out.slice(0, 600));
  }

  // ── 7. 通道 B（APK）：拿壳表而非 web 表比较 ──
  {
    // 2.8.6 < web 3.10.21，但 > 壳历史最高 2.8.5 且 code 39 > 38 ⇒ ② 必须通过
    // （沙箱没有真 APK/apksigner，⑤ 会失败；关键是②不在缺失项里）
    const r = runPreflight(['2.8.6', '--channel', 'apk']);
    check('APK 2.8.6 不与 web 3.10.21 比较（② 通过）',
      r.code === 1 && !r.out.includes('缺失项：②') && r.out.includes('壳版本 2.8.6 > 线上历史最高壳版本 2.8.5'),
      `code=${r.code}\n${r.out.slice(0, 900)}`);
    check('APK 2.8.6 校验 versionCode 39 > 38', r.out.includes('versionCode 39 > 历史最大 38'), r.out.slice(0, 900));
  }

  // ── 8. 通道 B 反例：shell 版本号不高于历史最高 → 报缺 ② ──
  {
    writeFileSync(join(SANDBOX, 'android', 'app', 'build.gradle'),
      'versionCode 40\nversionName "2.8.5"\n');
    const r = runPreflight(['2.8.5', '--channel', 'apk']);
    check('APK 版本号等于壳历史最高 → 报缺 ②', r.code === 1 && /缺失项：[^\n]*②/.test(r.out)
      && r.out.includes('不高于线上历史最高壳版本 2.8.5'), `code=${r.code}\n${r.out.slice(0, 900)}`);
  }

  // ── 9. 通道 B 反例：versionCode 未严格递增 → 报缺 ② ──
  {
    writeFileSync(join(SANDBOX, 'android', 'app', 'build.gradle'),
      'versionCode 38\nversionName "2.8.6"\n');
    const r = runPreflight(['2.8.6', '--channel', 'apk']);
    check('APK versionCode 未大于历史最大 → 报缺 ②', r.code === 1 && /缺失项：[^\n]*②/.test(r.out)
      && r.out.includes('versionCode 38 未严格大于历史最大 38'), `code=${r.code}\n${r.out.slice(0, 900)}`);
  }

  // ── 10. 通道 B 反例：build.gradle versionName ≠ 发布版本 → 报缺 ② ──
  {
    writeFileSync(join(SANDBOX, 'android', 'app', 'build.gradle'),
      'versionCode 39\nversionName "2.8.5"\n');
    const r = runPreflight(['2.8.6', '--channel', 'apk']);
    check('APK build.gradle versionName 不一致 → 报缺 ②', r.code === 1 && /缺失项：[^\n]*②/.test(r.out)
      && r.out.includes('build.gradle versionName "2.8.5" ≠ 本次版本 2.8.6'), `code=${r.code}\n${r.out.slice(0, 900)}`);
    writeFileSync(join(SANDBOX, 'android', 'app', 'build.gradle'),
      'versionCode 39\nversionName "2.8.6"\n');
    g(['checkout', '-q', '--', 'android/app/build.gradle']);
  }
} finally {
  rmSync(SANDBOX, { recursive: true, force: true });
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
if (fail > 0) process.exit(1);
