#!/usr/bin/env node
/**
 * 生产渠道纯净性守卫（进 CI Node Regression）。
 *
 * 背景（2026-12-16 上线生产前要求；2026-12-17 新契约）：
 *   「切换环境」是通用能力（生产包与测试包都有），不再属于要移除的测试工具；
 *   需要按渠道移除的只是「测试专用工具」——花房「测试重置」（bloom_test_reset RPC）：
 *   生产渠道包无论当前连生产还是切到测试环境，都不渲染测试重置按钮，
 *   db.bloomTestReset() 也在发请求前拒绝。
 *
 *   环境解析口径（supabase.js）：
 *     · localStorage['app_env'] 标记优先（合法值 'test' | 'prod'）；
 *     · 缺省跟随渠道身份：生产渠道默认 'prod'，测试渠道默认 'test'；
 *     · 生产包默认连生产库，可经「切换环境」确认后写 app_env + reload 连测试库。
 *   测试环境角标与 html.e2e-stable 跟随 CURRENT_ENV（当前连测试库即生效，不限渠道）。
 *
 * 本脚本同时守住「生产包」与「测试包」两侧：
 *   ① 生产渠道（主默认=生产库，无 app_env）：
 *        · CURRENT_ENV='prod'、isTestChannel()=false、isTestEnv()=false、无测试角标、无 html.e2e-stable
 *        · 账号菜单有「切换环境」
 *        · 花房不渲染 [data-role="testReset"]（DOM 里根本没有该元素）
 *        · db.bloomTestReset() 在发请求前直接拒绝（不出网）
 *   ② 生产渠道但 localStorage.app_env='test'（模拟确认切换后 reload）：
 *        · CURRENT_ENV='test'、测试角标显示、html.e2e-stable 挂上
 *        · 账号菜单仍有「切换环境」
 *        · 花房仍不渲染 [data-role="testReset"]
 *        · db.bloomTestReset() 仍拒绝且不出网
 *   ③ 测试渠道（模拟 release-test 把主默认改写为测试库）：
 *        · 保留「切换环境」入口与「测试重置」按钮（当前环境=test 可见），原测试能力不回归
 *   ④ 静态契约：
 *        · supabase.js 主默认 == production URL 常量；resolveEnv 为 app_env 优先 + 缺省跟随渠道身份
 *        · app.js 始终注入 onSwitchEnv: requestEnvSwitch（所有渠道包均有切换环境）
 *        · bloom.js 只在 isTestChannel() 时渲染测试重置按钮
 *        · db.js 的 bloomTestReset 有 IS_TEST_CHANNEL 兜底
 *        · supabase/test-only/ 里的重置 SQL 不在生产迁移契约里；apply-sql 拒绝把 test-only 写生产
 *        · release.mjs 有生产包护栏（主默认=生产库 + 新契约 + 测试重置仅测试渠道）；
 *          verify-release.mjs 回读包内库指向与门禁标记
 *
 * 用法：
 *   node scripts/test_prod_clean.mjs                 # 校验仓库 public/
 *   node scripts/test_prod_clean.mjs <解压后的目录>    # 校验实际发布产物（如线上回读包）
 * 只读：静态文件 + Playwright 本地页面（所有非本机请求一律 route.abort，绝不真的出网）。
 * 仍挂只读守卫 _lib-readonly-guard（脚本涉及浏览器时 check-test-guards 要求）。
 */
import { chromium } from 'playwright';
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardReadOnly } from './_lib-readonly-guard.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argRoot = process.argv.slice(2).find((a) => !a.startsWith('-'));
const ROOT_DIR = argRoot ? resolve(process.cwd(), argRoot) : join(REPO_ROOT, 'public');

let passed = 0;
let failed = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`  OK ${name}`);
  } else {
    failed++;
    failures.push(`${name}${detail ? ` —— ${detail}` : ''}`);
    console.error(`  FAIL ${name}${detail ? ` —— ${detail}` : ''}`);
  }
}
function read(rel) {
  return readFileSync(join(ROOT_DIR, rel), 'utf8');
}

/* ───────────────────── ① 静态契约 ───────────────────── */
console.log(`=== ① 静态契约（校验目录：${ROOT_DIR}）===`);
const sbSrc = read('js/supabase.js');
const envSrc = read('js/env-switch.js');
const appSrc = read('js/app.js');
const bloomSrc = read('js/bloom.js');
const dbSrc = read('js/db.js');
const toolsSrc = read('js/bloom-test-tools.js');
const anniToolsSrc = read('js/anniversary-test-tools.js');

const lit = (src, name) => {
  const m = src.match(new RegExp(`const ${name} = '([^']*)';`));
  return m ? m[1] : null;
};
const prodUrl = lit(sbSrc, 'SUPABASE_URL_PROD');
const primaryUrl = lit(sbSrc, 'SUPABASE_URL');
const testUrl = lit(sbSrc, 'SUPABASE_URL_TEST');
const resolveEnvBody = (sbSrc.match(/function resolveEnv\(\) \{[\s\S]*?\n\}/) || [''])[0];
check('supabase.js：主默认 URL == 生产 URL 常量（正式包不能指向测试库）',
  !!prodUrl && primaryUrl === prodUrl && primaryUrl !== testUrl,
  `primary=${primaryUrl} prod=${prodUrl} test=${testUrl}`);
check('supabase.js：渠道门禁标记齐全（BUILD_ENV / IS_TEST_CHANNEL / resolveEnv app_env 优先 + 缺省跟随渠道身份）',
  /^const BUILD_ENV = SUPABASE_URL === SUPABASE_URL_TEST \? 'test' : 'prod';$/m.test(sbSrc)
  && /^export const IS_TEST_CHANNEL = BUILD_ENV === 'test';$/m.test(sbSrc)
  && resolveEnvBody.includes("if (m === 'test' || m === 'prod') return m;")
  && resolveEnvBody.includes('return BUILD_ENV;')
  && !/if \(!IS_TEST_CHANNEL\)\s*return\s*'prod'/.test(resolveEnvBody),
  resolveEnvBody.replace(/\s+/g, ' ').slice(0, 160));
check('env-switch.js：导出 isTestChannel()（渠道身份，仅用于区分测试专用工具）',
  envSrc.includes('IS_TEST_CHANNEL') && /export function isTestChannel\(\)/.test(envSrc));
check('env-switch.js：applyStabilityMode 同步写 <html data-app-env=test|prod>（与 e2e-stable 同源，供纯 DOM 模块识别环境）',
  /function applyStabilityMode\(\) \{[\s\S]*?dataset\.appEnv = test \? 'test' : 'prod';[\s\S]*?\n\}/.test(envSrc)
  && envSrc.includes('document.documentElement.classList.toggle(STABLE_CLASS, test)'));
check('anniversary-test-tools.js：纪念日时段切换器仅测试环境 data-app-env=test 启用（生产不建 DOM/不读写 localStorage）+ 标记块保留 + 无 innerHTML',
  anniToolsSrc.includes("document.documentElement.dataset.appEnv === 'test'")
  && anniToolsSrc.includes("export const TEST_SLOT_STORAGE_KEY = 'anni_test_slot'")
  && anniToolsSrc.includes('[测试环境专用·纪念日时段切换]')
  && anniToolsSrc.includes("if (!isAnniversaryTestEnv()) return '';")
  && anniToolsSrc.includes('if (!isAnniversaryTestEnv()) return;')
  && anniToolsSrc.includes("if (!isAnniversaryTestEnv() || !heroEl || typeof onSelect !== 'function') return null;")
  && anniToolsSrc.includes('document.createElement')
  && !/innerHTML/.test(anniToolsSrc));
check('app.js：所有渠道包都向账号菜单注入 onSwitchEnv: requestEnvSwitch（生产包也有「切换环境」）',
  appSrc.includes("import { requestEnvSwitch, applyEnvBadges } from './env-switch.js';")
  && appSrc.includes('onSwitchEnv: requestEnvSwitch,')
  && !appSrc.includes('isTestChannel() ? requestEnvSwitch'));
check('bloom.js：仅测试渠道包渲染「测试重置」按钮（生产包 DOM 无此元素）；余温交互/图标仅测试渠道 + 测试环境保留（生产渠道/生产环境 syncWarmth 提前返回）',
  bloomSrc.includes("${isTestChannel() ? '<button class=\"bloom-stage__testreset\" data-role=\"testReset\"")
  && bloomSrc.includes('if (!(isTestChannel() && isTestEnv())) return;'));
check('db.js：bloomTestReset 有生产渠道兜底（非测试包在发请求前拒绝）',
  dbSrc.includes("if (!IS_TEST_CHANNEL) throw new Error('测试重置仅在测试通道可用');"));
check('bloom-test-tools.js：场景测试面板双重门禁（isTestChannel() && isTestEnv()）与导出齐全（存储键/读取/重置/挂载）；含「余温」行模拟另一伴放走',
  toolsSrc.includes('isTestChannel() && isTestEnv()')
  && toolsSrc.includes("export const TEST_SCENE_STORAGE_KEY = 'bloom_test_scene'")
  && toolsSrc.includes('export function readTestSceneOverride')
  && toolsSrc.includes('export function resetTestSceneOverride')
  && toolsSrc.includes('export function mountBloomTestTools')
  && toolsSrc.includes("['余温', 'warmth', WARMTH_ITEMS]")
  && toolsSrc.includes('function resolvePartnerId()')
  && toolsSrc.includes('releasedBy: partnerId')
  && toolsSrc.includes('releasedAt: new Date().toISOString()')
  && toolsSrc.includes('模拟另一伴放走失败，请重试')
  && toolsSrc.includes("next[kind] = val === 'auto' ? '' : val;"));
check('bloom-test-tools.js：跨日覆盖与重播轮播仅测试渠道 + 测试环境（readTestDayOverride 门禁 / bloom_test_day / data-test-day / replayCare 不占 data-test-kind 契约）+ 面板位置读写门禁（readTestPanelPos/saveTestPanelPos 经 testToolsActive / bloom_test_panel_pos）',
  toolsSrc.includes("export const TEST_DAY_STORAGE_KEY = 'bloom_test_day'")
  && toolsSrc.includes('export function readTestDayOverride')
  && /export function readTestDayOverride\(\) \{\s*if \(!testToolsActive\(\)\) return null;/.test(toolsSrc)
  && toolsSrc.includes('chip.dataset.testDay = item.id;')
  && toolsSrc.includes("replayChip.dataset.testAct = 'replayCare';")
  && toolsSrc.includes("actChip.dataset.testAct === 'replayCare'")
  && toolsSrc.includes("dataset.testKind = kind;")
  && toolsSrc.includes("export const TEST_PANEL_POS_STORAGE_KEY = 'bloom_test_panel_pos'")
  && toolsSrc.includes('export function readTestPanelPos')
  && /export function readTestPanelPos\(\) \{\s*if \(!testToolsActive\(\)\) return null;/.test(toolsSrc)
  && /function saveTestPanelPos\(pos\) \{\s*if \(!testToolsActive\(\)\) return null;/.test(toolsSrc)
  && toolsSrc.includes("toggle.setAttribute('title', '拖动移动整块测试面板 · 双击复位')")
  && toolsSrc.includes("toggle.addEventListener('pointerdown', onDragStart)")
  && toolsSrc.includes("toggle.addEventListener('dblclick'"));
check('bloom.js：场景覆盖与面板挂载以 typeof 兜底（注释 import 即停用）+ 测试渠道专用标记块保留',
  bloomSrc.includes("typeof readTestSceneOverride === 'function'")
  && bloomSrc.includes("typeof mountBloomTestTools === 'function'")
  && bloomSrc.includes('[测试渠道专用·花房测试工具]'));
check('db.js：bloomVisitorTestSet 有生产渠道兜底（非测试包在发请求前拒绝）且支持 releasedBy/releasedAt（余温模拟）',
  dbSrc.includes('async bloomVisitorTestSet(kind = null, opts = {})')
  && dbSrc.includes("if (!IS_TEST_CHANNEL) throw new Error('测试访客切换仅在测试通道可用');")
  && dbSrc.includes('bloom_visitor_test_set')
  && dbSrc.includes('p_released_by: releasedBy')
  && dbSrc.includes('p_released_at: releasedAt'));

{
  // 生产契约 supabase/*.sql 不得包含测试专用函数；test-only 文件单独存放
  const { readdirSync } = await import('node:fs');
  const sqlDir = join(REPO_ROOT, 'supabase');
  const prodSqls = readdirSync(sqlDir).filter((f) => f.endsWith('.sql'));
  const leaked = prodSqls.filter((f) => readFileSync(join(sqlDir, f), 'utf8').includes('bloom_test_reset'));
  check('生产迁移契约 supabase/*.sql 不含 bloom_test_reset（测试专用仅存于 test-only/）',
    leaked.length === 0 && existsSync(join(sqlDir, 'test-only', 'bloom-test-reset.sql')),
    leaked.join(','));
  const applySqlSrc = readFileSync(join(REPO_ROOT, 'scripts', 'apply-sql.mjs'), 'utf8');
  check('apply-sql.mjs：拒绝把 supabase/test-only/ 应用到 --project prod',
    applySqlSrc.includes("startsWith('test-only/')") && applySqlSrc.includes('拒绝把测试专用 SQL 应用到生产项目'));
  const releaseSrc = readFileSync(join(REPO_ROOT, 'scripts', 'release.mjs'), 'utf8');
  check('release.mjs：上线前校验包内主默认=生产库 + 新渠道契约（app_env 优先/缺省跟随渠道 + 测试重置仅测试渠道，fail-closed）',
    releaseSrc.includes('包内主默认 URL ≠ 生产库，拒绝发布')
    && releaseSrc.includes('缺少生产渠道纯净门禁')
    && releaseSrc.includes("resolveEnv app_env 标记优先")
    && releaseSrc.includes("resolveEnv 缺省跟随渠道身份")
    && releaseSrc.includes("bloom.js 测试重置仅测试渠道渲染")
    && releaseSrc.includes("bloom.js 余温仅测试渠道+测试环境保留")
    && releaseSrc.includes("db.js 测试重置渠道兜底")
    && releaseSrc.includes("app.js 账号菜单切换环境")
    && !releaseSrc.includes("resolveEnv 生产强制"));
  const verifySrc = readFileSync(join(REPO_ROOT, 'scripts', 'verify-release.mjs'), 'utf8');
  check('verify-release.mjs：回读校验下载包主默认=生产库 + 新契约文案（默认生产库/可切换环境/测试重置仅测试渠道）',
    verifySrc.includes('包内主默认 URL = 生产库')
    && verifySrc.includes('if (!(isTestChannel() && isTestEnv())) return;')
    && verifySrc.includes('默认连生产库（app_env 可经确认切换环境）、测试重置仅测试渠道'));
}

/* ───────────────────── ② 浏览器实测 ───────────────────── */
console.log('=== ② 浏览器实测（生产渠道默认 / 生产渠道切测试环境 / 测试渠道，全部非本机请求 route.abort）===');

const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};
const PAGE_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>prod clean audit</title>
<style>html,body{margin:0;height:100%;font-family:sans-serif}</style></head>
<body><div id="app"></div><span data-env-badge="测试环境" hidden></span></body></html>`;

function safeStaticPath(urlPath) {
  const rel = decodeURIComponent(urlPath);
  if (rel === '/') return null;
  const file = normalize(join(ROOT_DIR, rel));
  if (!file.startsWith(ROOT_DIR + sep)) return false;
  return file;
}

const server = http.createServer((req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('method not allowed');
      return;
    }
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/__prod_clean.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : PAGE_HTML);
      return;
    }
    if (!u.pathname.startsWith('/js/')) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const file = safeStaticPath(u.pathname);
    if (!file || !existsSync(file)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
    if (req.method === 'HEAD') res.end();
    else res.end(readFileSync(file));
  } catch (err) {
    res.writeHead(500);
    res.end(String(err && err.message));
  }
});

await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const port = server.address().port;
const origin = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ headless: true });
const detachedRequests = [];

/** 挂兜底路由：只允许本机 GET 资源；其余一律 abort 并记录（绝不真的出网） */
async function attachIsolation(page, options = {}) {
  const { testChannel = false } = options;
  let sbFulfilled = 0;
  await page.route('**/*', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.origin !== origin) {
      detachedRequests.push(req.url());
      await route.abort('blockedbyclient');
      return;
    }
    if (testChannel && u.pathname === '/js/supabase.js') {
      const src = read('js/supabase.js');
      const testUrlLit = lit(src, 'SUPABASE_URL_TEST');
      const testKeyLit = lit(src, 'SUPABASE_ANON_KEY_TEST');
      const rewritten = src
        .replace(/const SUPABASE_URL = '[^']*';/, `const SUPABASE_URL = '${testUrlLit}';`)
        .replace(/const SUPABASE_ANON_KEY = '[^']*';/, `const SUPABASE_ANON_KEY = '${testKeyLit}';`);
      sbFulfilled++;
      await route.fulfill({ status: 200, contentType: MIME['.js'], body: rewritten });
      return;
    }
    await route.continue();
  });
  return { get sbFulfilled() { return sbFulfilled; } };
}

const guard = guardReadOnly();

/**
 * 页面内探针：验证环境解析、角标/stability、花房测试重置、db.bloomTestReset 兜底与账号菜单。
 * 账号菜单注入方式与 app.js 同构（onSwitchEnv 始终为 requestEnvSwitch）。
 */
async function probePage(page) {
  return page.evaluate(async () => {
    // 预置测试场景覆盖：只有测试渠道 + 测试环境才应读到；生产渠道必须忽略
    try { localStorage.setItem('bloom_test_scene', '{"season":"spring","time":"day"}'); } catch (_e) { /* ignore */ }
    try { localStorage.setItem('bloom_test_day', '2026-12-27'); } catch (_e) { /* ignore */ }
    try { localStorage.setItem('bloom_test_panel_pos', '{"dx":44,"dy":66}'); } catch (_e) { /* ignore */ }
    const sb = await import('/js/supabase.js');
    const env = await import('/js/env-switch.js');
    env.applyEnvBadges();
    const dbMod = await import('/js/db.js');
    let resetErr = '';
    try { await dbMod.db.bloomTestReset(); } catch (e) { resetErr = (e && e.message) || String(e); }
    let visitorErr = 'skipped_test_channel';
    if (!sb.IS_TEST_CHANNEL) {
      try { await dbMod.db.bloomVisitorTestSet('butterfly'); } catch (e) { visitorErr = (e && e.message) || String(e); }
    }
    const tools = await import('/js/bloom-test-tools.js');
    const overrideRead = tools.readTestSceneOverride();
    const dayOverrideRead = tools.readTestDayOverride();
    const panelPosRead = tools.readTestPanelPos();
    const bloom = await import('/js/bloom.js');
    bloom.openBloomStage('rose');
    await new Promise((res) => setTimeout(res, 80));
    const resetEl = document.querySelector('[data-role="testReset"]');
    const toggleEl = document.querySelector('[data-role="testSceneToggle"]');
    const panelEl = document.querySelector('[data-role="testPanel"]');
    const badgeEl = document.querySelector('[data-env-badge]');
    const out = {
      isTestChannel: sb.IS_TEST_CHANNEL,
      currentEnv: sb.CURRENT_ENV,
      storedMarker: localStorage.getItem('app_env'),
      envIsTest: env.isTestEnv(),
      envIsTestChannel: env.isTestChannel(),
      envGet: env.getEnv(),
      badgeHidden: badgeEl ? badgeEl.hidden : null,
      stableClass: document.documentElement.classList.contains('e2e-stable'),
      appEnvAttr: document.documentElement.dataset.appEnv || null,
      stageOpened: !!document.querySelector('.bloom-stage'),
      hasTestReset: !!resetEl,
      testResetVisible: !!resetEl && resetEl.hidden === false,
      resetErr,
      hasTestSceneToggle: !!toggleEl,
      hasTestScenePanel: !!panelEl,
      testScenePanelHidden: panelEl ? panelEl.hidden : null,
      overrideRead,
      dayOverrideRead,
      panelPosRead,
      visitorErr,
    };
    if (bloom.isBloomStageOpen()) bloom.closeBloomStage();
    const sheet = await import('/js/action-sheet.js');
    // 与 app.js 同构：所有渠道包都注入 onSwitchEnv
    sheet.showAccountMenu({
      onOpenTrash() {},
      onSwitchEnv: env.requestEnvSwitch,
      onLogout() {},
    });
    const menu = document.querySelector('[role="menu"]');
    out.menuLabels = menu ? [...menu.querySelectorAll('.account-menu__label')].map((x) => x.textContent) : [];
    out.hasSwitchEnv = !!document.querySelector('[data-testid="switch-env"]');
    sheet.closeAccountMenu();
    return out;
  });
}

// ===== ① 生产渠道默认（无 app_env）：默认生产库、无测试角标/无 e2e-stable、有切换环境、无测试重置 =====
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  guard.attach(page);
  await attachIsolation(page);
  await page.goto(`${origin}/__prod_clean.html`, { waitUntil: 'domcontentloaded' });
  const detachedBefore = detachedRequests.length;
  const r = await probePage(page);
  const resetReqs = detachedRequests.slice(detachedBefore).filter((u) => u.includes('bloom_test_reset'));
  const visitorReqs = detachedRequests.slice(detachedBefore).filter((u) => u.includes('bloom_visitor_test_set'));

  check('生产渠道默认：IS_TEST_CHANNEL=false / CURRENT_ENV=prod / isTestEnv=false / app_env 缺省',
    r.isTestChannel === false && r.currentEnv === 'prod' && r.envGet === 'prod'
    && r.envIsTest === false && r.envIsTestChannel === false && r.storedMarker === null,
    JSON.stringify(r));
  check('生产渠道默认：无测试角标 / 无 html.e2e-stable / data-app-env=prod',
    r.badgeHidden === true && r.stableClass === false && r.appEnvAttr === 'prod', JSON.stringify({ badgeHidden: r.badgeHidden, stableClass: r.stableClass, appEnvAttr: r.appEnvAttr }));
  check('生产渠道默认：花房不渲染「测试重置」按钮（DOM 中不存在 data-role=testReset）',
    r.stageOpened === true && r.hasTestReset === false);
  check('生产渠道默认：db.bloomTestReset() 在发请求前被拒绝且不出网',
    typeof r.resetErr === 'string' && r.resetErr.includes('测试重置仅在测试通道可用') && resetReqs.length === 0,
    `${r.resetErr} resetReqs=${resetReqs.length}`);
  check('生产渠道默认：不挂载场景测试面板、不读取 bloom_test_scene / bloom_test_day / bloom_test_panel_pos；db.bloomVisitorTestSet() 发请求前拒绝且不出网',
    r.hasTestSceneToggle === false && r.hasTestScenePanel === false && r.overrideRead === null && r.dayOverrideRead === null && r.panelPosRead === null
    && typeof r.visitorErr === 'string' && r.visitorErr.includes('测试访客切换仅在测试通道可用')
    && visitorReqs.length === 0,
    `toggle=${r.hasTestSceneToggle} panel=${r.hasTestScenePanel} override=${JSON.stringify(r.overrideRead)} day=${JSON.stringify(r.dayOverrideRead)} pos=${JSON.stringify(r.panelPosRead)} visitorErr=${r.visitorErr} reqs=${visitorReqs.length}`);
  check('生产渠道默认：账号菜单含回收站 / 切换环境 / 退出登录',
    r.hasSwitchEnv === true && r.menuLabels.includes('回收站') && r.menuLabels.includes('切换环境')
    && r.menuLabels.includes('退出登录'), JSON.stringify(r.menuLabels));
  await ctx.close();
}

// ===== ② 生产渠道 + localStorage.app_env=test（模拟确认切换后 reload 连测试库）：可切环境但不能有测试重置 =====
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('app_env', 'test'); } catch (_) { /* ignore */ }
  });
  const page = await ctx.newPage();
  guard.attach(page);
  await attachIsolation(page);
  await page.goto(`${origin}/__prod_clean.html`, { waitUntil: 'domcontentloaded' });
  const detachedBefore = detachedRequests.length;
  const r = await probePage(page);
  const resetReqs = detachedRequests.slice(detachedBefore).filter((u) => u.includes('bloom_test_reset'));
  const visitorReqs = detachedRequests.slice(detachedBefore).filter((u) => u.includes('bloom_visitor_test_set'));

  check('生产渠道切测试环境：app_env=test 生效 → CURRENT_ENV=test / isTestEnv=true，但 isTestChannel=false',
    r.storedMarker === 'test' && r.currentEnv === 'test' && r.envGet === 'test'
    && r.envIsTest === true && r.envIsTestChannel === false && r.isTestChannel === false,
    JSON.stringify(r));
  check('生产渠道切测试环境：测试角标显示 / html.e2e-stable 与 data-app-env=test 按当前环境生效',
    r.badgeHidden === false && r.stableClass === true && r.appEnvAttr === 'test', JSON.stringify({ badgeHidden: r.badgeHidden, stableClass: r.stableClass, appEnvAttr: r.appEnvAttr }));
  check('生产渠道切测试环境：账号菜单仍有「切换环境」入口',
    r.hasSwitchEnv === true && r.menuLabels.includes('切换环境'), JSON.stringify(r.menuLabels));
  check('生产渠道切测试环境：花房仍不渲染「测试重置」按钮（DOM 中不存在 data-role=testReset）',
    r.stageOpened === true && r.hasTestReset === false);
  check('生产渠道切测试环境：db.bloomTestReset() 仍拒绝且不出网',
    typeof r.resetErr === 'string' && r.resetErr.includes('测试重置仅在测试通道可用') && resetReqs.length === 0,
    `${r.resetErr} resetReqs=${resetReqs.length}`);
  check('生产渠道切测试环境：仍不挂载场景测试面板/不读取场景、跨日与面板位置覆盖；db.bloomVisitorTestSet() 仍拒绝且不出网（渠道门禁不随环境切换放开）',
    r.hasTestSceneToggle === false && r.hasTestScenePanel === false && r.overrideRead === null && r.dayOverrideRead === null && r.panelPosRead === null
    && typeof r.visitorErr === 'string' && r.visitorErr.includes('测试访客切换仅在测试通道可用')
    && visitorReqs.length === 0,
    `toggle=${r.hasTestSceneToggle} panel=${r.hasTestScenePanel} override=${JSON.stringify(r.overrideRead)} day=${JSON.stringify(r.dayOverrideRead)} pos=${JSON.stringify(r.panelPosRead)} visitorErr=${r.visitorErr} reqs=${visitorReqs.length}`);
  await ctx.close();
}

// ===== ③ 测试渠道（模拟 release-test 改写主默认指向测试库）：测试工具必须保留 =====
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  guard.attach(page);
  const iso = await attachIsolation(page, { testChannel: true });
  await page.goto(`${origin}/__prod_clean.html`, { waitUntil: 'domcontentloaded' });
  const r = await probePage(page);

  check('测试渠道：主默认=测试库 → IS_TEST_CHANNEL=true / CURRENT_ENV=test / 挂 e2e-stable 与 data-app-env=test 且角标显示',
    r.isTestChannel === true && r.currentEnv === 'test' && r.envIsTest === true
    && r.envIsTestChannel === true && r.stableClass === true && r.appEnvAttr === 'test' && r.badgeHidden === false, JSON.stringify(r));
  check('测试渠道：花房保留「测试重置」按钮且可见（真实测试能力不回归）',
    r.stageOpened === true && r.hasTestReset === true && r.testResetVisible === true, JSON.stringify(r));
  check('测试渠道：花房挂载「场景测试」按钮与默认收起的面板，并读取 bloom_test_scene 覆盖（spring/day）与面板位置 bloom_test_panel_pos',
    r.stageOpened === true && r.hasTestSceneToggle === true && r.hasTestScenePanel === true
    && r.testScenePanelHidden === true
    && !!r.overrideRead && r.overrideRead.season === 'spring' && r.overrideRead.time === 'day'
    && r.dayOverrideRead === '2026-12-27'
    && !!r.panelPosRead && r.panelPosRead.dx === 44 && r.panelPosRead.dy === 66,
    JSON.stringify({ toggle: r.hasTestSceneToggle, panel: r.hasTestScenePanel,
      hidden: r.testScenePanelHidden, override: r.overrideRead, day: r.dayOverrideRead, pos: r.panelPosRead }));
  check('测试渠道：账号菜单保留「切换环境」入口', r.hasSwitchEnv === true);
  check('测试渠道：改写后的 supabase.js 确实被页面加载', iso.sbFulfilled >= 1, `fulfilled=${iso.sbFulfilled}`);
  await ctx.close();
}

await browser.close();
await new Promise((resolveClose) => server.close(resolveClose));

const ok = guard.assertClean();
if (!ok) failed++;

console.log(`\n结果：${passed} 通过，${failed} 失败（外部请求已拦截 ${detachedRequests.length} 个，均在浏览器层 abort 未出网）`);
if (failed > 0) {
  console.error('\n失败项：');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('全部通过：生产渠道默认生产库 + 所有渠道可切换环境 + 测试重置/场景测试仅测试渠道 + 测试渠道测试工具保留 OK');
