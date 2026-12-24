#!/usr/bin/env node
/**
 * 图鉴集齐庆祝组件测试（PR 门禁 Node 回归）：**不连数据库、不登录应用、不触生产库**。
 *
 * 背景（2026-12-24 真机反馈）：
 *   测试库与生产库共用同一份 localStorage（切环境只写 app_env + reload，同一 WebView 源）。
 *   图鉴的「已庆祝」标记原本不分环境：在测试库（贴纸归零/残缺）打开图鉴时，
 *   renderStickerBook 的「不完整 → 清除标记」分支把生产的已庆祝标记删掉 ⇒
 *   切回生产打开图鉴（12/12 且标记为空）再次弹出集齐纪念卡，每次循环都重弹。
 *
 * 本测试在本地静态服务器上加载**产品自己的** index.html 同构 DOM 片段与
 * `js/sticker-book.js` / `js/memorial-card.js`，把 `db.listStickers` 直接 stub 成
 * 测试场景数据（不产生任何网络请求，外部请求全部 abort）：
 *   ① 测试环境（0 张）打开图鉴不得清生产历史键 `stickerBookCelebrated`；
 *      切到生产（12/12）打开图鉴不得重弹（原 bug 断言）
 *   ② 测试环境自己集齐：写 `stickerBookCelebrated@test` / `seenStickerKeys@test`，
 *      不污染生产历史键；同环境再打开不重弹
 *   ③ 生产环境老用户兼容：无标记首次集齐写历史键 `stickerBookCelebrated` 并弹一次；
 *      同环境数据清空后（拉取成功且不完整）仍保留「清空重集重新庆祝」语义
 *   ④ 拉取失败（网络抖动）沿用本地缓存，不得误删已庆祝标记
 *   ⑤ 第二册 story 的标记同样按环境隔离（测试库第二册不完整不清生产 story 标记）
 *   ⑥ 文案：标题行 tab / aria-label 由「收集图鉴」改为「图鉴」
 *
 * 用法：node scripts/test_sticker_celebration.mjs
 * 依赖 Playwright Chromium（CI 在 Node Regression 之前已安装）；只读本地 public/ 静态文件。
 * 仍挂只读守卫 _lib-readonly-guard.mjs（check-test-guards 对使用 playwright 的 test_*.mjs 硬性要求）。
 */
import { chromium } from 'playwright';
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardReadOnly } from './_lib-readonly-guard.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');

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

/* ───────────────────── 静态服务器（只读 public/）───────────────────── */
const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

// 与 public/index.html 中图鉴/纪念卡相关结构同构的最小 DOM（id/class/role/文案一致）
const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>sticker celebration harness</title>
<style>.hidden { display: none !important; }</style>
</head><body>
<button id="stickerEntry" type="button" aria-label="图鉴">图鉴</button>
<span id="stickerBadge" class="hidden"></span>
<div id="stickerModal" class="sticker-modal hidden" role="dialog" aria-label="图鉴" aria-modal="true">
  <div class="sticker-modal__panel">
    <div class="sticker-modal__header">
      <div class="sticker-modal__heading">
        <div class="sticker-modal__tabs" role="tablist" aria-label="图鉴">
          <button id="stickerTabBook" class="sticker-modal__tab sticker-modal__tab--active" type="button" role="tab" aria-selected="true" aria-controls="stickerBookView">图鉴</button>
        </div>
        <span id="stickerCompleteChip" class="sticker-modal__complete-chip hidden">✨ 已集齐</span>
      </div>
      <button id="stickerModalClose" class="sticker-modal__close" type="button" aria-label="关闭">×</button>
    </div>
    <div id="stickerBookView" class="sticker-modal__view" role="tabpanel" aria-labelledby="stickerTabBook">
      <div id="stickerLegend" class="sticker-legend"></div>
      <p id="stickerHint" class="sticker-modal__hint"></p>
      <div id="stickerGrid" class="sticker-grid"></div>
      <button id="stickerMemorialBtn" class="sticker-modal__memorial-btn hidden" type="button">📖 重看集齐纪念卡</button>
      <div id="stickerFlavor" class="sticker-modal__flavor" aria-live="polite"></div>
      <div class="sticker-modal__progress">
        <div class="sticker-modal__progress-bar"><span id="stickerProgressBar" class="sticker-modal__progress-fill"></span></div>
        <span id="stickerProgress" class="sticker-modal__progress-text">0 / 12</span>
      </div>
      <p id="stickerTapHint" class="sticker-modal__tap-hint hidden"></p>
    </div>
  </div>
</div>
<div id="memorialCard" class="memorial-card hidden" role="dialog" aria-label="集齐纪念卡" aria-modal="true">
  <div class="memorial-card__scrim"></div>
  <div class="memorial-card__card">
    <button id="memorialCardClose" class="memorial-card__close" type="button" aria-label="关闭纪念卡">×</button>
    <h2 id="memorialCardTitle" class="memorial-card__title"></h2>
    <p id="memorialCardDates" class="memorial-card__dates"></p>
    <div id="memorialCardGrid" class="memorial-card__grid"></div>
    <p id="memorialCardStats" class="memorial-card__stats"></p>
  </div>
</div>
</body></html>`;

function safeStaticPath(urlPath) {
  const rel = decodeURIComponent(urlPath);
  const file = normalize(join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + sep)) return null;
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
    if (u.pathname === '/__sticker_harness.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : HARNESS_HTML);
      return;
    }
    if (!u.pathname.startsWith('/css/') && !u.pathname.startsWith('/js/')) {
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
    res.end(String(err && err.message ? err.message : err));
  }
});

await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;
/* ───────────────────── 测试数据（camelCase，与 db.listStickers 返回值同形）───────────────────── */
const V1_RARITY = [
  'rare_1', 'rare_2', 'rare_3', 'rare_4',
  'epic_1', 'epic_2', 'epic_3', 'epic_4',
  'legendary_1', 'legendary_2', 'legendary_3', 'legendary_4',
];
const STORY_RARITY = [
  'story_rare_1', 'story_rare_2', 'story_rare_3', 'story_rare_4',
  'story_epic_1', 'story_epic_2', 'story_epic_3', 'story_epic_4',
  'story_legendary_1', 'story_legendary_2', 'story_legendary_3', 'story_legendary_4',
];
function rarityOf(key) {
  const base = key.replace(/^story_/, '');
  return base.split('_')[0];
}
function stickerRows(keys) {
  return keys.map((key, i) => ({
    id: `mock-${key}-${i}`,
    stickerKey: key,
    rarity: rarityOf(key),
    starLevel: 0,
    unlockedBy: 'mock-user',
    todoId: null,
    unlockedAt: '2026-10-01T00:00:00.000Z',
  }));
}
const V1_ALL = stickerRows(V1_RARITY);
const STORY_3 = stickerRows(STORY_RARITY.slice(0, 3));
const STORY_ALL = stickerRows(STORY_RARITY);

/* ───────────────────── 页面启动器 ───────────────────── */
/**
 * 在给定 context 里开新页面（同一 context 的页面共享 localStorage，模拟同源切环境 reload）。
 * 注意：必须在动态 import 产品模块**之前**写好 localStorage（CURRENT_ENV 在模块求值期解析一次）。
 */
async function bootPage(context, guard, { env, set = {}, remove = [], stickers = [], failList = false }) {
  const page = await context.newPage();
  guard.attach(page);
  let externalAttempts = 0;
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(`${BASE}/`)) return route.fallback();
    externalAttempts++;
    return route.abort();
  });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await page.goto(`${BASE}/__sticker_harness.html`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ env, set, remove }) => {
    localStorage.setItem('app_env', env);
    localStorage.setItem('__e2e_fx_off', '1'); // 关彩带/特效，聚焦庆祝标记逻辑
    for (const [k, v] of Object.entries(set)) localStorage.setItem(k, v);
    for (const k of remove) localStorage.removeItem(k);
  }, { env, set, remove });
  await page.evaluate(async ({ stickers, failList }) => {
    window.__listCalls = 0;
    const { db } = await import('/js/db.js');
    db.listStickers = async () => {
      window.__listCalls++;
      if (failList) throw new Error('mock listStickers failure');
      return stickers;
    };
    db.countHiddenReveals = async () => 12;
    db.markRaritySeen = async () => {};
    const stateMod = await import('/js/state.js');
    // 模拟 app.js 冷启动预加载贴纸后用户再点图鉴（真实路径：pickDefaultSeries 读本地状态）
    if (!failList) stateMod.setStickers(stickers);
    const supabaseMod = await import('/js/supabase.js');
    const stickerBook = await import('/js/sticker-book.js');
    window.__env = supabaseMod.CURRENT_ENV;
    stickerBook.initStickerBook({});
  }, { stickers, failList });
  return { page, pageErrors, getExternalAttempts: () => externalAttempts };
}

const isMemorialOpen = (page) => page.evaluate(
  () => !document.getElementById('memorialCard').classList.contains('hidden'));

const ls = (page, key) => page.evaluate((k) => localStorage.getItem(k), key);

/** 打开图鉴并等到首次渲染完成（网格 12 格 + 进度符合预期） */
async function openBook(page, expectedProgress) {
  const before = await page.evaluate(() => window.__listCalls);
  await page.locator('#stickerEntry').click();
  await page.waitForFunction(() => {
    const modal = document.getElementById('stickerModal');
    return modal && !modal.classList.contains('hidden')
      && document.querySelectorAll('#stickerGrid .sticker-cell').length === 12;
  }, null, { timeout: 8000 });
  if (expectedProgress) {
    await page.waitForFunction(
      (want) => (document.getElementById('stickerProgress').textContent || '').trim() === want,
      expectedProgress,
      { timeout: 8000 },
    );
  }
  // 确保 openStickerBook 的 await 后续（含标记分支）已执行完
  await page.waitForFunction((n) => window.__listCalls > n, before, { timeout: 8000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function closeMemorialAndBook(page) {
  if (await isMemorialOpen(page)) {
    await page.locator('#memorialCardClose').click();
    await page.waitForFunction(() => document.getElementById('memorialCard').classList.contains('hidden'));
  }
  await page.locator('#stickerModalClose').click();
  await page.waitForFunction(() => document.getElementById('stickerModal').classList.contains('hidden'));
}

let browser;
try {
  browser = await chromium.launch();
  const guard = guardReadOnly();
  const pageErrors = [];
  let externalRequests = 0;
  const trackPage = (r) => {
    externalRequests += r.getExternalAttempts();
    if (r.pageErrors.length) pageErrors.push(...r.pageErrors);
  };

  /* ───────────── ① 回归主场景：测试环境（0 张）不删生产标记；切生产不重弹 ───────────── */
  console.log('=== ① 跨环境卫生：测试环境残缺不得删生产已庆祝标记，切回生产不重弹 ===');
  {
    const context = await browser.newContext();
    // 先模拟“生产环境此前已集齐并庆祝过”——共享 localStorage 里已有历史键
    const testEnv = await bootPage(context, guard, {
      env: 'test',
      set: { stickerBookCelebrated: '1' },
      stickers: [], // 测试库被 reset 后的真实形态
    });
    trackPage(testEnv);
    check('测试环境 CURRENT_ENV=test', (await testEnv.page.evaluate(() => window.__env)) === 'test');
    await openBook(testEnv.page, '0 / 12');
    check('测试环境（0/12）打开图鉴不弹纪念卡', (await isMemorialOpen(testEnv.page)) === false);
    check('测试环境打开图鉴不再删生产历史键 stickerBookCelebrated',
      (await ls(testEnv.page, 'stickerBookCelebrated')) === '1',
      `实际 ${await ls(testEnv.page, 'stickerBookCelebrated')}`);
    check('测试环境不写生产键的替代键（未集齐无 @test 标记）',
      (await ls(testEnv.page, 'stickerBookCelebrated@test')) === null);
    check('弹层 aria-label 为「图鉴」',
      (await testEnv.page.locator('#stickerModal').getAttribute('aria-label')) === '图鉴');

    // 切到生产环境（同一 context = 同一份 localStorage；新页面 = reload 后模块重建）
    const prodEnv = await bootPage(context, guard, {
      env: 'prod',
      stickers: [...V1_ALL, ...STORY_3], // 生产真实数据：v1 12/12、story 3/12
    });
    trackPage(prodEnv);
    check('生产环境 CURRENT_ENV=prod', (await prodEnv.page.evaluate(() => window.__env)) === 'prod');
    await openBook(prodEnv.page, '3 / 12');
    check('生产环境（v1 12/12 且历史标记仍在）打开图鉴不重弹纪念卡（原 bug 回归）',
      (await isMemorialOpen(prodEnv.page)) === false,
      '纪念卡仍弹出 = 生产标记被测试环境误删');
    check('生产历史键仍为 1', (await ls(prodEnv.page, 'stickerBookCelebrated')) === '1');
    check('测试页无页面异常', testEnv.pageErrors.length === 0, testEnv.pageErrors.join(' | '));
    check('生产页无页面异常', prodEnv.pageErrors.length === 0, prodEnv.pageErrors.join(' | '));
    await context.close();
  }

  /* ───────────── ② 测试环境自己集齐：写 @test 命名空间，不污染生产键 ───────────── */
  console.log('=== ② 测试环境自身集齐：标记/已看集合落到 @test 键，同环境再开不重弹 ===');
  {
    const context = await browser.newContext();
    const r = await bootPage(context, guard, { env: 'test', stickers: V1_ALL });
    trackPage(r);
    await openBook(r.page, '12 / 12');
    await r.page.waitForFunction(() => !document.getElementById('memorialCard').classList.contains('hidden'));
    check('测试环境集齐弹出纪念卡', await isMemorialOpen(r.page));
    check('测试环境写 stickerBookCelebrated@test = 1',
      (await ls(r.page, 'stickerBookCelebrated@test')) === '1');
    check('测试环境不写生产历史键 stickerBookCelebrated',
      (await ls(r.page, 'stickerBookCelebrated')) === null);

    await closeMemorialAndBook(r.page);
    const seenTest = await ls(r.page, 'seenStickerKeys@test');
    check('关闭图鉴后已看集合写入 seenStickerKeys@test', !!seenTest && JSON.parse(seenTest).length === 12);
    check('关闭图鉴后不写生产 seenStickerKeys',
      (await ls(r.page, 'seenStickerKeys')) === null);

    // 同一测试环境再打开一次：v1 已庆祝 → 默认翻到未集齐的 story，不重弹
    await openBook(r.page, '0 / 12');
    check('同一测试环境第二次打开图鉴不重弹', (await isMemorialOpen(r.page)) === false);
    check('测试环境页无页面异常', r.pageErrors.length === 0, r.pageErrors.join(' | '));
    await context.close();
  }

  /* ───────────── ③ 生产老用户兼容 + 同环境清空重集语义保留 ───────────── */
  console.log('=== ③ 生产历史键兼容：首次集齐写历史键弹一次；同环境数据清空后仍可重新庆祝 ===');
  {
    const context = await browser.newContext();
    const first = await bootPage(context, guard, { env: 'prod', stickers: V1_ALL });
    trackPage(first);
    await openBook(first.page, '12 / 12');
    await first.page.waitForFunction(() => !document.getElementById('memorialCard').classList.contains('hidden'));
    check('生产环境老用户首次集齐仍弹纪念卡（历史键行为不变）', await isMemorialOpen(first.page));
    check('生产环境写历史键 stickerBookCelebrated = 1',
      (await ls(first.page, 'stickerBookCelebrated')) === '1');
    check('生产环境不写 @test 键', (await ls(first.page, 'stickerBookCelebrated@test')) === null);

    // 同环境数据被清空（拉取成功且不完整）→ 清历史标记，但只在生产自己身上
    const cleared = await bootPage(context, guard, { env: 'prod', stickers: [] });
    trackPage(cleared);
    await openBook(cleared.page, '0 / 12');
    check('生产环境成功拉到 0 张后清除本环境历史标记（清空重集语义保留）',
      (await ls(cleared.page, 'stickerBookCelebrated')) === null);
    check('清空时未弹纪念卡', (await isMemorialOpen(cleared.page)) === false);

    // 再次集齐 → 重新庆祝并写回标记
    const again = await bootPage(context, guard, { env: 'prod', stickers: V1_ALL });
    trackPage(again);
    await openBook(again.page, '12 / 12');
    await again.page.waitForFunction(() => !document.getElementById('memorialCard').classList.contains('hidden'));
    check('同环境重新集齐后再次弹出纪念卡', await isMemorialOpen(again.page));
    check('重新庆祝后历史标记写回 1', (await ls(again.page, 'stickerBookCelebrated')) === '1');
    await context.close();
  }

  /* ───────────── ④ 拉取失败不得误删已庆祝标记 ───────────── */
  console.log('=== ④ 拉取失败（本地缓存为空/过期）不得当成图鉴被清空 ===');
  {
    const context = await browser.newContext();
    const r = await bootPage(context, guard, {
      env: 'prod',
      set: { stickerBookCelebrated: '1' },
      failList: true,
    });
    trackPage(r);
    await r.page.locator('#stickerEntry').click();
    await r.page.waitForFunction(() => window.__listCalls >= 1
      && document.querySelectorAll('#stickerGrid .sticker-cell').length === 12, null, { timeout: 8000 });
    await r.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
    check('拉取失败仍渲染出缓存（0/12）', (await r.page.locator('#stickerProgress').textContent()).trim() === '0 / 12');
    check('拉取失败不弹纪念卡', (await isMemorialOpen(r.page)) === false);
    check('拉取失败不误删已庆祝标记 stickerBookCelebrated',
      (await ls(r.page, 'stickerBookCelebrated')) === '1',
      `实际 ${await ls(r.page, 'stickerBookCelebrated')}`);
    await context.close();
  }

  /* ───────────── ⑤ 第二册 story 标记同样按环境隔离 ───────────── */
  console.log('=== ⑤ 第二册 story：测试库不完整不清生产 story 标记，切回生产不重弹 ===');
  {
    const context = await browser.newContext();
    // 生产已庆祝 v1 + story；测试库自身也庆祝过（@test），但测试数据 story 只剩 3/12（不完整）
    const testEnv = await bootPage(context, guard, {
      env: 'test',
      set: {
        stickerBookCelebrated: '1',
        stickerBookCelebrated_story: '1',
        'stickerBookCelebrated@test': '1',
        'stickerBookCelebrated_story@test': '1',
      },
      stickers: [...V1_ALL, ...STORY_3],
    });
    trackPage(testEnv);
    await openBook(testEnv.page, '3 / 12');
    check('测试环境默认翻开未集齐的 story 册（3/12）', (await isMemorialOpen(testEnv.page)) === false);
    check('测试环境不完整仅清本环境 story 标记（@test 被清）',
      (await ls(testEnv.page, 'stickerBookCelebrated_story@test')) === null);
    check('测试环境不清生产 story 标记 stickerBookCelebrated_story',
      (await ls(testEnv.page, 'stickerBookCelebrated_story')) === '1',
      `实际 ${await ls(testEnv.page, 'stickerBookCelebrated_story')}`);
    check('测试环境不清生产 v1 标记', (await ls(testEnv.page, 'stickerBookCelebrated')) === '1');

    const prodEnv = await bootPage(context, guard, {
      env: 'prod',
      stickers: [...V1_ALL, ...STORY_ALL], // 生产两册均 12/12
    });
    trackPage(prodEnv);
    await openBook(prodEnv.page, '12 / 12');
    check('生产环境两册已集齐且标记保留：打开图鉴不重弹',
      (await isMemorialOpen(prodEnv.page)) === false);
    check('生产 story 标记保持 1', (await ls(prodEnv.page, 'stickerBookCelebrated_story')) === '1');
    await context.close();
  }

  /* ───────────── ⑥ 文案静态守卫：界面「收集图鉴」全部改「图鉴」───────────── */
  console.log('=== ⑥ 文案：标题行 tab / aria-label 改为「图鉴」 ===');
  {
    const indexHtml = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
    check('index.html 不再含「收集图鉴」', !indexHtml.includes('收集图鉴'));
    check('index.html 标题行 tab 文案为「图鉴」',
      /id="stickerTabBook"[^>]*>图鉴<\/button>/.test(indexHtml));
    check('index.html 弹层/标题行 aria-label 为「图鉴」',
      /id="stickerModal"[^>]*aria-label="图鉴"/.test(indexHtml)
      && /role="tablist" aria-label="图鉴"/.test(indexHtml));
    const stickerBookSrc = readFileSync(join(PUBLIC, 'js/sticker-book.js'), 'utf8');
    check('sticker-book.js 不再含「收集图鉴」', !stickerBookSrc.includes('收集图鉴'));
    check('sticker-book.js aria-label 切回「图鉴」',
      stickerBookSrc.includes("isAch ? '成就' : '图鉴'"));
  }

  /* ───────────── 只读守卫收口 ───────────── */
  check('全程只有本地静态请求（零外部请求尝试，无页面异常）',
    externalRequests === 0 && pageErrors.length === 0,
    `外部请求 ${externalRequests} 次；页面异常：${pageErrors.slice(0, 3).join(' | ')}`);
  const guardOk = guard.assertClean();
  if (!guardOk) {
    failed++;
    failures.push('只读守卫拦截了写请求');
  }
} catch (err) {
  failed++;
  failures.push(`组件测试异常：${err && err.stack ? err.stack : err}`);
  console.error('  FAIL 组件测试异常：', err);
} finally {
  if (browser) await browser.close();
  server.close();
}

console.log(`\n== 图鉴集齐庆祝组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
