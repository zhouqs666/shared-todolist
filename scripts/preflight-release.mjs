#!/usr/bin/env node
/**
 * 发布前自检编排（只读、手动）—— 铁律三「发布前自检 7 步」的机器可判部分。
 *
 * 编排：① 分支/工作区 → ② 版本号 → ③ CI required checks → ⑤ APK 校验 → ⑦ 回读脚本就绪
 * 打印：④ SQL 交付提醒、⑥ 设备侧人工冒烟待办
 *
 * 各步口径：
 *   ① git 分支必须 main；不能有未提交的已跟踪改动；发布范围（web: public；apk: public+android）
 *     内不能有未提交改动（含未跟踪文件）。范围外的无关未跟踪文件不阻塞（例如本机留档目录）。
 *   ② 版本号 x.y.z；调用只读的 `scripts/query-latest-version.mjs` 线上查询：
 *      · 通道 A：与 app_versions「历史最高版本」比（含已下线，与 release.mjs 一致）
 *      · 通道 B：与 app_native_versions「历史最高壳版本」比，并校验 build.gradle 的
 *        versionName == 版本号、versionCode 严格大于历史最大 versionCode（含已下线行）。
 *   ③ `gh api` 只读查 HEAD 的 check-runs：四个常驻 required check（Node Regression + Version Check /
 *     Workflow Lint (actionlint) / Admin E2E (Playwright + Allure) / Analyze (javascript-typescript)）
 *     必须 completed 且结论绿（success/neutral/skipped）。
 *   ⑤ 通道 A（web）标 N/A；通道 B（apk）检查 apksigner 可用、APK 文件存在并经 apksigner verify，
 *     且 unzip 确认 assets/public/index.html 与 js/supabase.js 入包、包内 shell-version == 版本号。
 *   ⑦ 确认对应的 verify-*.mjs 回读脚本存在并打印发布后要执行的命令（本脚本不执行发布/回读）。
 *
 * 本脚本严格只读：不修改仓库、不写库、不发布、不调用任何写接口。
 * 退出码：0 = 自动检查全过；1 = 有缺失项；2 = 用法/脚本错误。
 *
 * 用法：node scripts/preflight-release.mjs <版本号> [--channel web|apk] [--apk <路径>]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_CHECKS = [
  'Node Regression + Version Check',
  'Workflow Lint (actionlint)',
  'Admin E2E (Playwright + Allure)',
  'Analyze (javascript-typescript)',
];

function usage(exitCode = 2) {
  console.log('用法：node scripts/preflight-release.mjs <x.y.z> [--channel web|apk] [--apk <path>]');
  process.exit(exitCode);
}

function parseArgs(argv) {
  let version = null;
  let channel = 'web';
  let apkPath = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') usage(0);
    else if (a === '--channel') {
      channel = argv[++i];
      if (channel !== 'web' && channel !== 'apk') {
        console.error(`✗ --channel 只能是 web 或 apk（got: ${channel ?? '空'}）`);
        process.exit(2);
      }
    } else if (a === '--apk') {
      apkPath = argv[++i] || null;
      if (!apkPath) { console.error('✗ --apk 需要一个路径'); process.exit(2); }
    } else if (a.startsWith('--')) {
      console.error(`✗ 未知参数：${a}`);
      process.exit(2);
    } else if (!version) {
      version = a;
    } else {
      console.error(`✗ 多余参数：${a}`);
      process.exit(2);
    }
  }
  if (!version) usage(2);
  if (apkPath && channel === 'web') channel = 'apk';
  return { version, channel, apkPath };
}

function compareVersions(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function git(args) {
  return execFileSync('git', args, {
    cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000,
  }).trim();
}

function shortErr(r) {
  return String(r?.error?.message || r?.stderr || r?.stdout || '').trim().split('\n')[0].slice(0, 160);
}

// ── ① 分支 + 工作区 ─────────────────────────────────────────
function checkGit(version, channel) {
  try {
    const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
    const problems = [];
    if (branch !== 'main') problems.push(`当前分支 ${branch || '(detached)'} ≠ main`);
    const tracked = git(['status', '--porcelain', '--untracked-files=no']);
    if (tracked) problems.push(`存在未提交的已跟踪改动（${tracked.split('\n').length} 项）`);
    const scope = channel === 'apk' ? ['public', 'android'] : ['public'];
    const scopeStatus = git(['status', '--porcelain', '--', ...scope]);
    if (scopeStatus) problems.push(`${scope.join('/')} 内有未提交改动`);
    if (problems.length) return { ok: false, detail: problems.join('；') };
    return { ok: true, detail: `main，工作区干净（${scope.join('、')} 无未提交改动）` };
  } catch (e) {
    return { ok: false, detail: `git 检查失败：${shortErr(e)}` };
  }
}

// ── ② 版本号 ─────────────────────────────────────────────────
function checkVersion(version, channel) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    return { ok: false, detail: `版本号格式错误：${version}（应为 x.y.z）` };
  }
  const native = channel === 'apk';
  const queryArgs = [path.join(ROOT, 'scripts', 'query-latest-version.mjs')];
  if (native) queryArgs.push('--native');
  const r = spawnSync(process.execPath, queryArgs, {
    cwd: ROOT, encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (r.status !== 0) {
    return { ok: false, detail: `查询线上版本失败（node scripts/query-latest-version.mjs${native ? ' --native' : ''} 退出码 ${r.status}）：${shortErr(r)}` };
  }
  const out = String(r.stdout || '');
  if (native) {
    const mv = out.match(/历史最高壳版本:\s*(\d+\.\d+\.\d+)/);
    const mc = out.match(/历史最大 versionCode:\s*(\d+)/);
    if (!mv || !mc) {
      return { ok: false, detail: '无法从 query-latest-version.mjs --native 输出解析「历史最高壳版本 / 历史最大 versionCode」' };
    }
    const highest = mv[1];
    const maxCode = parseInt(mc[1], 10);
    if (compareVersions(version, highest) <= 0) {
      return { ok: false, detail: `壳版本 ${version} 不高于线上历史最高壳版本 ${highest}（必须严格大于，含已下线版本）` };
    }
    // versionCode / versionName 的权威来源是 build.gradle（真正被打进 APK 的值）
    let gradle = '';
    try {
      gradle = fs.readFileSync(path.join(ROOT, 'android', 'app', 'build.gradle'), 'utf8');
    } catch (e) {
      return { ok: false, detail: `无法读取 android/app/build.gradle：${shortErr(e)}` };
    }
    const gName = gradle.match(/versionName\s+["']([^"']*)["']/)?.[1];
    const gCodeRaw = gradle.match(/versionCode\s+(\d+)/)?.[1];
    const gCode = gCodeRaw ? parseInt(gCodeRaw, 10) : NaN;
    if (!gName || !Number.isInteger(gCode)) {
      return { ok: false, detail: '无法从 android/app/build.gradle 解析 versionName / versionCode' };
    }
    if (gName !== version) {
      return { ok: false, detail: `build.gradle versionName "${gName}" ≠ 本次版本 ${version}（客户端会无限重装）` };
    }
    if (gCode <= maxCode) {
      return { ok: false, detail: `build.gradle versionCode ${gCode} 未严格大于历史最大 ${maxCode}（Android 不允许同码覆盖，且基准含已下线行）` };
    }
    return { ok: true, detail: `壳版本 ${version} > 线上历史最高壳版本 ${highest}；build.gradle versionName 一致，versionCode ${gCode} > 历史最大 ${maxCode}` };
  }
  const m = out.match(/历史最高版本:\s*(\d+\.\d+\.\d+)/);
  if (!m) {
    return { ok: false, detail: '无法从 query-latest-version.mjs 输出解析「历史最高版本」' };
  }
  const highest = m[1];
  if (compareVersions(version, highest) <= 0) {
    return { ok: false, detail: `版本号 ${version} 不高于线上历史最高 ${highest}（必须严格大于，含已下线版本）` };
  }
  return { ok: true, detail: `版本号 ${version} > 线上历史最高 ${highest}` };
}

// ── ③ CI required checks ────────────────────────────────────
function checkCi() {
  let sha;
  try {
    sha = git(['rev-parse', 'HEAD']);
  } catch (e) {
    return { ok: false, detail: `无法解析 HEAD：${shortErr(e)}` };
  }
  const r = spawnSync('gh', ['api', `repos/:owner/:repo/commits/${sha}/check-runs`], {
    cwd: ROOT, encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (r.status !== 0) {
    return { ok: false, detail: `gh api 查询 check-runs 失败：${shortErr(r)}` };
  }
  let json;
  try {
    json = JSON.parse(r.stdout);
  } catch (e) {
    return { ok: false, detail: `gh api 输出不是合法 JSON：${e.message}` };
  }
  const runs = Array.isArray(json.check_runs) ? json.check_runs : [];
  const byName = new Map();
  for (const run of runs) {
    if (!run || !run.name) continue;
    if (!byName.has(run.name)) byName.set(run.name, []);
    byName.get(run.name).push(run);
  }
  const ACCEPTED = new Set(['success', 'neutral', 'skipped']);
  const bad = [];
  for (const name of REQUIRED_CHECKS) {
    const list = byName.get(name);
    if (!list || !list.length) { bad.push(`${name}（未运行）`); continue; }
    if (list.some((x) => x.status !== 'completed')) {
      bad.push(`${name}（${list.find((x) => x.status !== 'completed').status}）`);
      continue;
    }
    const nonGreen = list.find((x) => !ACCEPTED.has(x.conclusion));
    if (nonGreen) bad.push(`${name}（${nonGreen.conclusion || '无结论'}）`);
  }
  if (bad.length) return { ok: false, detail: `required checks 未全绿：${bad.join('、')}` };
  return { ok: true, detail: `${REQUIRED_CHECKS.length} 个 required checks 全绿（${sha.slice(0, 8)}）` };
}

// ── ⑤ APK 校验（仅通道 B）───────────────────────────────────
function findApksigner() {
  const names = process.platform === 'win32' ? ['apksigner.bat', 'apksigner'] : ['apksigner'];
  const sdks = [
    process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
    path.join(os.homedir(), 'Library', 'Android', 'sdk'),
    path.join(os.homedir(), 'Android', 'Sdk'),
    '/usr/local/lib/android/sdk',
  ].filter(Boolean);
  for (const sdk of sdks) {
    const bt = path.join(sdk, 'build-tools');
    if (!fs.existsSync(bt)) continue;
    let versions = [];
    try { versions = fs.readdirSync(bt).sort().reverse(); } catch { continue; }
    for (const v of versions) {
      for (const n of names) {
        const p = path.join(bt, v, n);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    for (const n of names) {
      const p = path.join(dir, n);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

function checkApk(version, apkPath) {
  const apksigner = findApksigner();
  if (!apksigner) {
    return { ok: false, detail: '找不到 apksigner（需 Android build-tools；设置 ANDROID_HOME 或安装后重试）' };
  }
  const apk = apkPath
    ? path.resolve(process.cwd(), apkPath)
    : path.join(ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
  if (!fs.existsSync(apk)) {
    return { ok: false, detail: `找不到 APK 文件：${apk}（可用 --apk 指定）` };
  }
  const sig = spawnSync(apksigner, ['verify', '--print-certs', apk], {
    encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (sig.status !== 0) {
    return { ok: false, detail: `apksigner verify 失败：${shortErr(sig)}` };
  }
  const listing = spawnSync('unzip', ['-l', apk], {
    encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (listing.status !== 0) {
    return { ok: false, detail: `unzip -l 失败：${shortErr(listing)}` };
  }
  const out = String(listing.stdout || '');
  const mustHave = ['assets/public/index.html', 'assets/public/js/supabase.js'];
  const missing = mustHave.filter((f) => !out.includes(f));
  if (missing.length) {
    return { ok: false, detail: `APK 内缺少入包文件：${missing.join('、')}` };
  }
  const html = spawnSync('unzip', ['-p', apk, 'assets/public/index.html'], {
    encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (html.status !== 0) {
    return { ok: false, detail: `unzip -p 读取 index.html 失败：${shortErr(html)}` };
  }
  if (!String(html.stdout || '').includes(`<meta name="shell-version" content="${version}"`)) {
    return { ok: false, detail: `APK 内 shell-version 与本次版本号 ${version} 不一致（防旧包入包断言失败）` };
  }
  return { ok: true, detail: `apksigner verify 通过；入包含 assets/public 且 shell-version=${version}` };
}

const { version, channel, apkPath } = parseArgs(process.argv.slice(2));

const steps = [];
steps.push({ id: '①', label: '分支与工作区（main + 干净）', ...checkGit(version, channel) });
steps.push({
  id: '②',
  label: channel === 'apk' ? '壳版本 > 线上历史最高且 versionName/versionCode 合规' : '版本号 > 线上历史最高',
  ...checkVersion(version, channel),
});
steps.push({ id: '③', label: 'CI required checks 全绿', ...checkCi() });
steps.push({
  id: '⑤', label: channel === 'apk' ? 'APK 签名与入包校验' : 'APK 校验（通道 A 不适用）',
  ...(channel === 'apk' ? checkApk(version, apkPath)
    : { ok: true, detail: 'N/A（通道 A：只改 public/，无 APK 签名与入包步骤）' }),
});
const verifyScript = channel === 'apk' ? 'scripts/verify-apk-release.mjs' : 'scripts/verify-release.mjs';
const verifyExists = fs.existsSync(path.join(ROOT, verifyScript));
steps.push({
  id: '⑦',
  label: '发布后回读脚本就绪',
  ok: verifyExists,
  detail: verifyExists
    ? `就绪（发布后执行）：node ${verifyScript} ${version}`
    : `回读脚本缺失：${verifyScript}`,
});

console.log(`\n🚦 发布前自检（只读）· 版本 ${version} · 通道 ${channel === 'apk' ? 'B（APK）' : 'A（热更新）'}\n`);
const byId = new Map(steps.map((s) => [s.id, s]));
const printStep = (s) => {
  console.log(`  [${s.id}] ${s.label} —— ${s.ok ? '✓' : '✗'} ${s.detail}`);
};
printStep(byId.get('①'));
printStep(byId.get('②'));
printStep(byId.get('③'));
console.log('  [④] SQL 交付（人工检查，脚本不判定）—— 如本版本包含迁移，按铁律三主通道执行：test → prod --apply --confirm <文件名>');
printStep(byId.get('⑤'));
console.log('  [⑥] 设备侧人工冒烟 1 分钟 —— 待办（脚本不执行）：壳启动 → 登录 → 加待办 → 完成 → 切后台再回；通道 A 至少确认打开 App 看到更新欢迎动画（新 bundle 生效）');
printStep(byId.get('⑦'));

const failed = steps.filter((s) => !s.ok);
if (failed.length) {
  console.error(`\n✗ 发布前自检未通过，缺失项：${failed.map((s) => s.id).join(' ')}`);
  process.exit(1);
}
console.log('\n✓ 发布前自检通过（① ② ③ ⑤ ⑦）；④ ⑥ 为人工步骤（见上）');
