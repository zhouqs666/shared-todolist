/**
 * 构建「测试专用 APK」（仅供 app-e2e / Appium 本地与 CI 测试，绝不发布）
 *
 * 背景（铁律一）：正式 APK 内置的 supabase.js 硬编码生产库 URL。
 * 用它跑 APP 自动化 = 拿生产库做测试。本脚本产出指向【独立测试库】的 APK，
 * 与 app-e2e/.env.test（E2E_SUPABASE_URL）同库，实现物理隔离。
 *
 * 流程：
 *   1. 读取 app-e2e/.env.test 的 E2E_SUPABASE_URL / E2E_SUPABASE_ANON_KEY
 *      （只注入 anon key——它本来就是设计公开的，service_role 绝不进 APK）
 *   2. npx cap sync android（public/ → android assets）
 *   3. 替换 android assets 里 supabase.js 的 URL + anon key 为测试库
 *      （并打开 assets 的 WebView 调试开关，正式包不含；见 enableWebViewDebuggingInAssets）
 *   4. gradlew assembleRelease
 *   5. 校验 APK 内的 supabase.js 确实指向测试库（unzip 抽查）
 *   6. 重新 cap sync 还原 assets 为生产配置（防止后续 release-apk 把测试配置打进正式包）
 *
 * 产出：android/app/build/outputs/apk/release/app-release.apk（测试专用）
 * 安全：不写任何线上版本表、不上传 Storage、不拷贝到桌面（桌面只有正式 有爱.apk）
 */

import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { transform as esbuildTransform } from 'esbuild';
import { assertNewerThanLatest } from './_lib-version-check.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const APK_PATH = join(ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const ASSETS_SUPABASE = join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'public', 'js', 'supabase.js');
const ASSETS_INDEX = join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'public', 'index.html');

function loadDotenv(filePath) {
  if (!existsSync(filePath)) return {};
  const out = {};
  for (const line of readFileSync(filePath, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq < 0) continue;
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, eq).trim()] = v;
  }
  return out;
}

// 正式包的生产 URL（根 .env），测试 APK 绝不能等于它
const prodUrl = loadDotenv(join(ROOT, '.env')).SUPABASE_URL;

const testEnv = loadDotenv(join(ROOT, 'app-e2e', '.env.test'));
const TEST_URL = testEnv.E2E_SUPABASE_URL;
const TEST_ANON_KEY = testEnv.E2E_SUPABASE_ANON_KEY;
const TEST_SERVICE_KEY = testEnv.E2E_SUPABASE_SERVICE_ROLE_KEY;

// --publish：构建成功后把 APK 作为「壳更新」发布到测试项目
// （app_native_versions 行 + APK 上传到测试项目 app_updates bucket，service_role 写，
//  与生产 release-apk 同构）。真机测试包冷启动后 apk-update.js 发现新壳 → 弹面板
//  → 下载 → 校验 sha256 → 安装。前置：build.gradle 的 versionName 必须 > 测试项目
//  已有最高版本（否则设备判定无更新）。测试库缺表先跑：
//  node scripts/apply-sql.mjs supabase/migration-test-release-channel.sql --project test --apply
const PUBLISH = process.argv.includes('--publish');

if (!TEST_URL || !TEST_ANON_KEY) {
  console.error('✗ app-e2e/.env.test 缺少 E2E_SUPABASE_URL / E2E_SUPABASE_ANON_KEY');
  process.exit(1);
}
if (TEST_URL === prodUrl) {
  console.error('✗ 测试库 URL 与生产库相同，拒绝构建（铁律一：测试必须物理隔离）');
  process.exit(1);
}

console.log(`\n🧪 构建测试专用 APK（Supabase → 独立测试库）${process.argv.includes('--publish') ? ' + 发布壳更新' : ''}\n`);

function run(cmd, args, opts = {}) {
  console.log(`  → ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32', ...opts });
  if (r.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} 失败（exit ${r.status}）`);
  }
}

function capSync() {
  run('npx', ['cap', 'sync', 'android'], { cwd: ROOT });
}

/**
 * 注入版本 meta 到 android assets 的 index.html（**只写 assets 副本**；仓库的 public/index.html
 * 恒为占位 0.0.0 —— 仓库不持有版本真相，见 public/index.html 顶部注释）。
 *
 *   · app-version   = 测试通道**最新启用的 web 版本**（查不到就退回壳版本）
 *   · shell-version = build.gradle 的 versionName（壳版本）
 *
 * 为什么测试包也要注入（2026-12-07 埋点阶段 0 引入）：
 *   ① 不注入的话 assets 里的 app-version 恒是 0.0.0 ⇒ App 认定自己是全宇宙最旧 ⇒
 *      冷启动立刻去下载测试通道上那个**旧** bundle（3.5.2），下完 reload ⇒
 *      刚打进 APK 的本地新代码被整体覆盖 —— 测的就不是这个包了。
 *      盖成与测试通道最新版本相同 ⇒ compareVersions == 0 ⇒ 不下载、不覆盖。
 *   ② 埋点要按版本分组（events.app_version 列），0.0.0 没有区分度。
 *
 * 方向安全性：盖成**与线上相同**（而不是更高）⇒ 只会「不更新」，
 * 不会落到「本地偏高 → 永远收不到更新」那个危险侧。
 *
 * 只影响本地测试 APK（不发布到任何通道）；生产通道的口径见 release-apk.mjs / release.mjs。
 */
async function injectVersionMeta() {
  const gradle = readFileSync(join(ROOT, 'android', 'app', 'build.gradle'), 'utf8');
  const shellVersion = (gradle.match(/versionName\s+"([^"]+)"/) || [])[1];
  if (!shellVersion) throw new Error('build.gradle 里读不到 versionName，无法注入 shell-version');

  let webVersion = shellVersion;
  try {
    if (!TEST_SERVICE_KEY) throw new Error('app-e2e/.env.test 没有 service_role key');
    const sb = createClient(TEST_URL, TEST_SERVICE_KEY, { auth: { persistSession: false } });
    const { data, error } = await sb
      .from('app_versions')
      .select('version')
      .eq('enabled', true)
      .order('released_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data && data.version) webVersion = data.version;
  } catch (e) {
    console.warn(`  ⚠️ 查测试通道最新版本失败（${e.message}）→ app-version 退回壳版本 ${shellVersion}`);
  }

  if (!existsSync(ASSETS_INDEX)) throw new Error(`未找到 ${ASSETS_INDEX}（cap sync 没产出？）`);
  const META_RE = /<meta name="app-version" content="[^"]*" \/>/;
  const SHELL_META_RE = /<meta name="shell-version" content="[^"]*" \/>/;
  let html = readFileSync(ASSETS_INDEX, 'utf8');
  if (!META_RE.test(html) || !SHELL_META_RE.test(html)) {
    throw new Error('assets index.html 缺少 app-version / shell-version meta，无法注入');
  }
  html = html
    .replace(META_RE, `<meta name="app-version" content="${webVersion}" />`)
    .replace(SHELL_META_RE, `<meta name="shell-version" content="${shellVersion}" />`);
  writeFileSync(ASSETS_INDEX, html);
  console.log(`  ✓ assets meta：app-version=${webVersion}（测试通道最新）· shell-version=${shellVersion}（壳版本）`);
  return { webVersion, shellVersion };
}

/**
 * 把 assets 里的全部 JS 转译为 Chromium 62 兼容语法（esbuild 只降语法、不动 DOM 逻辑）。
 *
 * 背景（2026-12-03，Smartisan DE106 / Android 8.1）：该机的 com.android.webview
 * versionName 报 "4.4"，实际是定制 Chromium 62（V8 6.2，DevTools 自报
 * Chrome/62.0.3202.84）。62 支持 ES Module（61+）所以界面能渲染，但解析不了
 * ES2020 可选链 `?.`/空值合并 `??`（Chrome 80+）——实测 app.js 一处 `err?.code`
 * 即 SyntaxError，主模块图整棵失败，App 永久卡在骨架屏（CDP 抓到
 * `Uncaught SyntaxError: Unexpected token .`）。全库共 254 处（含 vendor 的
 * supabase-js / capacitor），手改不现实，构建期统一转译。
 * 只影响测试 APK（assets 打包前替换、finally 阶段 cap sync 还原），源码不动。
 */
async function transpileAssetsForChromium62() {
  const JS_ROOT = join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'public', 'js');
  const files = [];
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith('.js')) files.push(p);
    }
  })(JS_ROOT);
  for (const f of files) {
    const { code } = await esbuildTransform(readFileSync(f, 'utf8'), {
      loader: 'js',
      target: ['chrome62'],
      format: 'esm',
      sourcemap: false,
      logLevel: 'silent',
    });
    // esbuild 只降语法不补 API：Chromium 62 没有 globalThis（Chrome 71 才有），
    // vendor 的 supabase-js 在模块顶层就引用它。每个文件头部注入带守卫的 polyfill
    // 横幅（模块求值顺序不确定，逐文件自带守卫最稳；重复注入幂等）。
    writeFileSync(f, CHROME62_POLYFILL_BANNER + code);
  }
  console.log(`  ✓ ${files.length} 个 JS 已转译为 Chromium 62 兼容语法（target=chrome62 + globalThis polyfill）`);
}

/**
 * 打开测试包的 WebView 调试（app-e2e 走 CDP 直连的前提）。
 *
 * 为什么不在根 capacitor.config.json 里写：Capacitor 取的是
 * `android.webContentsDebuggingEnabled`，缺省值 = isDebug（CapConfig.java:286），
 * 而测试包是 assembleRelease 打的，缺省就是 false。
 * 但写进根配置的话**正式包也会带上**——release APK 一旦可调试，任何人拿到手机
 * adb forward 就能连 WebView，在 Console 里读 localStorage 的 Supabase session。
 * 所以只写 assets 副本：第 6 步 cap sync 会把它冲掉，正式发布链路拿不到这个开关。
 */
function enableWebViewDebuggingInAssets() {
  const p = join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'capacitor.config.json');
  if (!existsSync(p)) throw new Error(`未找到 ${p}，请确认 cap sync 成功`);
  const cfg = JSON.parse(readFileSync(p, 'utf8'));
  cfg.android = cfg.android || {};
  cfg.android.webContentsDebuggingEnabled = true;
  writeFileSync(p, `${JSON.stringify(cfg, null, '\t')}\n`);
  console.log('  ✓ assets capacitor.config.json 已打开 WebView 调试（仅测试包）');
}

// Chromium 62 缺失 API 的最小 polyfill（按需追加：每次 CDP 探针发现新缺失，在这里补）
const CHROME62_POLYFILL_BANNER = `/* e2e-test-polyfill(chrome62): build-test-apk 注入，源码不含此内容 */
if (typeof globalThis === 'undefined') {
  (function () {
    var g = typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : this);
    if (g) { g.globalThis = g; }
  })();
}
`;

try {
  console.log(`  测试库：${TEST_URL}`);

  // 1. 同步最新 web 资源到 android assets
  capSync();
  if (!existsSync(ASSETS_SUPABASE)) {
    throw new Error(`未找到 ${ASSETS_SUPABASE}，请确认 cap sync 成功`);
  }

  // 2. 替换 assets 内 supabase.js 为测试库配置
  let code = readFileSync(ASSETS_SUPABASE, 'utf8');
  const before = code;
  code = code.replace(/const SUPABASE_URL = '[^']*';/, `const SUPABASE_URL = '${TEST_URL}';`);
  code = code.replace(/const SUPABASE_ANON_KEY = '[^']*';/, `const SUPABASE_ANON_KEY = '${TEST_ANON_KEY}';`);
  if (code === before || !code.includes(TEST_URL)) {
    throw new Error('替换 supabase.js 失败：URL/KEY 字面量未命中，请检查文件结构');
  }
  writeFileSync(ASSETS_SUPABASE, code);
  console.log('  ✓ assets supabase.js 已指向测试库');

  // 2b. 转译 assets JS 为 Chromium 62 兼容语法（老 WebView 测试机必需）
  await transpileAssetsForChromium62();

  // 2c. 打开 WebView 调试（app-e2e CDP 直连前提；只写 assets 副本）
  enableWebViewDebuggingInAssets();

  // 2d. 注入版本 meta（只写 assets 副本）
  const injected = await injectVersionMeta();

  // 3. 打包
  run('./gradlew', ['assembleRelease'], { cwd: join(ROOT, 'android') });
  if (!existsSync(APK_PATH)) throw new Error(`打包完成但未找到 ${APK_PATH}`);

  // 4. 抽查 APK 内 supabase.js 确实是测试库
  const check = spawnSync('unzip', ['-p', APK_PATH, 'assets/public/js/supabase.js'], { encoding: 'utf8' });
  if (check.status !== 0 || !check.stdout.includes(TEST_URL)) {
    throw new Error('APK 内 supabase.js 校验失败：未检出测试库 URL，禁止用于测试');
  }
  // 4b. 抽查 APK 内 index.html 的 meta 是刚注入的值（gradle 打的是不是这份 assets）
  const metaCheck = spawnSync('unzip', ['-p', APK_PATH, 'assets/public/index.html'], { encoding: 'utf8' });
  const apkMeta = metaCheck.status === 0
    ? (metaCheck.stdout.match(/<meta name="app-version" content="([^"]*)"/) || [])[1]
    : null;
  if (apkMeta !== injected.webVersion) {
    throw new Error(`APK 内 app-version meta 是 ${apkMeta ?? '(无)'}，不等于注入值 ${injected.webVersion}`);
  }
  console.log(`  ✓ APK 内 meta：app-version=${apkMeta} · shell-version=${injected.shellVersion}`);

  // 4c. 抽查 APK 内前端 JS 清单与源 public/js **逐个文件**一致
  //
  // 为什么需要（2026-12-07 实测踩过）：cap sync 复制到一半被 WorkBuddy 的安全删除
  // shim 拦下（"批量删除需确认"），assets 只复制了一部分——`supabase.js` / `index.html`
  // 都在，脚本的 4/4b 校验全过，于是**报了"构建完成"**，但 APK 里根本没有刚新增的
  // `track.js`。装上机才发现埋点一条不发。
  // 校验成本几乎为零，漏一次就是"交付的包缺文件"这类事故，所以按清单硬比。
  const srcJs = [];
  (function walk(dir, prefix = '') {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (statSync(p).isDirectory()) walk(p, rel);
      else if (name.endsWith('.js')) srcJs.push(rel);
    }
  })(join(ROOT, 'public', 'js'));
  const listOut = spawnSync('unzip', ['-Z1', APK_PATH], { encoding: 'utf8' });
  if (listOut.status !== 0) throw new Error('无法列出 APK 内容（unzip -Z1 失败）');
  const inApk = new Set(
    listOut.stdout
      .split('\n')
      .filter((l) => l.startsWith('assets/public/js/') && l.endsWith('.js'))
      .map((l) => l.slice('assets/public/js/'.length))
  );
  const missing = srcJs.filter((f) => !inApk.has(f));
  const extra = [...inApk].filter((f) => !srcJs.includes(f));
  if (missing.length || extra.length) {
    throw new Error(
      `APK 内前端 JS 与源不一致：缺 ${missing.length} 个${missing.length ? `（${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ' …' : ''}）` : ''}，` +
      `多 ${extra.length} 个${extra.length ? `（${extra.slice(0, 5).join(', ')}）` : ''}。` +
      '多半是 cap sync 没复制完整（构建机上有删除拦截时会出现）。'
    );
  }
  console.log(`  ✓ APK 内前端 JS 与源一致（${srcJs.length} 个文件）`);

  const sha256 = createHash('sha256').update(readFileSync(APK_PATH)).digest('hex');

  // 5b.（可选）--publish：发布为测试项目的「壳更新」
  if (PUBLISH) {
    if (!TEST_SERVICE_KEY) {
      throw new Error('app-e2e/.env.test 缺少 E2E_SUPABASE_SERVICE_ROLE_KEY，无法发布壳更新');
    }
    // 锚在制品上：versionName/versionCode 读 build.gradle（gradle 打进 APK manifest 的就是它）
    const gradle = readFileSync(join(ROOT, 'android', 'app', 'build.gradle'), 'utf8');
    const vName = (gradle.match(/versionName\s+"([^"]+)"/) || [])[1];
    const vCode = parseInt((gradle.match(/versionCode\s+(\d+)/) || [])[1], 10);
    if (!vName || !vCode) throw new Error('build.gradle 里读不到 versionName/versionCode');

    const sb = createClient(TEST_URL, TEST_SERVICE_KEY, { auth: { persistSession: false } });
    const { error: pingErr } = await sb.from('app_native_versions').select('version_name').limit(1);
    if (pingErr) {
      throw new Error(`测试项目壳版本表不可用（${pingErr.message}）——先跑：node scripts/apply-sql.mjs supabase/migration-test-release-channel.sql --project test --apply`);
    }

    // 版本守卫：version_name 与 version_code 都必须语义化大于测试项目历史最高（含已下线）
    await assertNewerThanLatest(sb, 'app_native_versions', 'version_name', vName,
      '  测试包同样语义：壳版本号不高，apk-update.js 判定无更新。改 android/app/build.gradle 后重跑。');
    const { data: codeRows } = await sb.from('app_native_versions').select('version_code');
    if (codeRows && codeRows.some((r) => r.version_code >= vCode)) {
      throw new Error(`version_code ${vCode} 未大于测试项目历史最高（${Math.max(...codeRows.map((r) => r.version_code))}）—— Android 不允许同码覆盖安装`);
    }

    const storagePath = `apks/youai-${vName}.apk`;
    console.log(`  → 上传 APK 到 app_updates/${storagePath} ...`);
    const apkBuf = readFileSync(APK_PATH);
    const { error: upErr } = await sb.storage
      .from('app_updates')
      .upload(storagePath, apkBuf, { contentType: 'application/octet-stream', upsert: true });
    if (upErr) throw new Error(`APK 上传失败：${upErr.message}（缺 bucket/写策略？见 migration-test-release-channel.sql）`);

    const { error: insErr } = await sb.from('app_native_versions').insert({
      version_name: vName,
      version_code: vCode,
      storage_path: storagePath,
      apk_size_bytes: apkBuf.length,
      apk_sha256: sha256,
      enabled: true,
      notes: `[test] 测试通道壳更新（build-test-apk --publish）`,
    });
    if (insErr) throw new Error(`写 app_native_versions 失败：${insErr.message}`);

    // 回读校验：行 enabled + 下载到的字节 SHA-256 与本地一致（sha256 写错 = 用户装不上）
    const { data: row } = await sb.from('app_native_versions')
      .select('version_name, storage_path, enabled, apk_sha256').eq('version_name', vName).single();
    if (!row || row.enabled !== true) throw new Error('回读失败：壳版本行不是 enabled=true');
    const { data: signed, error: signErr } = await sb.storage
      .from('app_updates').createSignedUrl(storagePath, 60);
    if (signErr || !signed?.signedUrl) throw new Error(`签名 URL 生成失败：${signErr?.message}`);
    const dl = await fetch(signed.signedUrl);
    if (!dl.ok) throw new Error(`回读下载失败：HTTP ${dl.status}`);
    const dlSha = createHash('sha256').update(Buffer.from(await dl.arrayBuffer())).digest('hex');
    if (dlSha !== sha256) throw new Error(`回读 SHA-256 不一致：${dlSha.slice(0, 16)}… ≠ ${sha256.slice(0, 16)}…`);
    console.log(`  ✓ 壳更新已发布：测试项目 app_native_versions ${vName}（code ${vCode}），回读 SHA-256 一致`);
  }

  console.log('\n✅ 测试 APK 构建完成');
  console.log(`   路径：${APK_PATH}`);
  console.log(`   SHA-256：${sha256}`);
  console.log(PUBLISH
    ? '   ⚠️ 仅测试用：已发布到测试项目版本表（不进生产通道）'
    : '   ⚠️ 仅测试用：不发布、不上传版本表、不拷贝到桌面');
} finally {
  // 5. 无论成败都还原 assets 为生产配置，防止后续 release-apk 打进测试配置
  if (existsSync(ASSETS_SUPABASE) && readFileSync(ASSETS_SUPABASE, 'utf8').includes(TEST_URL)) {
    console.log('\n  → 还原 android assets 为生产配置（重新 cap sync）...');
    capSync();
    console.log('  ✓ 已还原为生产库配置');
  }
}
