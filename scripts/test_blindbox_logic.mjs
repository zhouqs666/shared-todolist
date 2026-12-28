#!/usr/bin/env node
/**
 * 盲盒 / 图鉴 · 纯前端逻辑组件测试（PR 门禁 Node 回归，**不连库、不登录**）。
 *
 * 背景（2026-12-28 夜间 E2E 分层 P1）：
 *   原 scripts/test_blindbox.py 第 4 节（rollRarity 概率分布 / applyRarity class /
 *   key 系列化 / 档位选择性）与第 11.1 节（升星口径构造状态）都在 E2E 登录后用
 *   page.evaluate 构造假 state 验证纯函数 —— 既不写库也不依赖真实页面，却要等夜间
 *   2.5 分钟 E2E 才跑。这里用 Playwright 静态页直接 import('/js/blindbox.js') 与
 *   '/js/state.js'（真实模块求值，不启动 app.js、不调用任何 RPC），把这份覆盖钉在 PR 阶段。
 *
 * 覆盖：
 *   ① rollRarity：85/15 分布（隐藏款约 15%、rare≈60%、legendary≈10%）与 isHidden 映射
 *   ② applyRarity：common/rare/epic/legendary 的 todo--* class
 *   ③ key 系列化：story 前缀解析/构造往返、v1 历史格式零变化、按册图标与短句、两册注册与空图鉴开启册
 *   ④ 档位选择性：已集齐档退出抽选池、权重重新归一、12 张全齐后开启册自动切 story、全齐仍可开隐藏款
 *   ⑤ 升星口径（构造状态）：注册顺序切册（第一册满星→story）、满星档退出升星期抽选池
 *      （全部状态均在 finally 还原）
 *
 * 用法：node scripts/test_blindbox_logic.mjs
 * 依赖 Playwright Chromium（CI 在 Node Regression 之前已安装）；只读本地 public/。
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

const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const HARNESS_HTML = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>blindbox logic harness</title></head><body></body></html>';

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
    if (u.pathname === '/__blindbox_harness.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : HARNESS_HTML);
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
    res.end(String(err && err.message ? err.message : err));
  }
});
await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const { port } = server.address();
const ORIGIN = `http://127.0.0.1:${port}`;

let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const guard = guardReadOnly(page);
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await page.route('**/*', (route) => {
    try {
      const u = new URL(route.request().url());
      if (u.origin === ORIGIN) return route.continue();
      return route.abort();
    } catch {
      return route.abort();
    }
  });
  await page.goto(`${ORIGIN}/__blindbox_harness.html`, { waitUntil: 'load' });

  /* ───────────── ① rollRarity 分布 + applyRarity + ③ key 系列化 ───────────── */
  console.log('=== ① rollRarity 分布 / isHidden / applyRarity / key 系列化 ===');
  const basic = await page.evaluate(async () => {
    const bb = await import('/js/blindbox.js');
    try { localStorage.removeItem('__e2e_force_rarity'); } catch (_e) { /* ignore */ }
    const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
    const N = 5000;
    for (let i = 0; i < N; i++) counts[bb.rollRarity()]++;
    const rarityClasses = {};
    for (const rarity of ['common', 'rare', 'epic', 'legendary']) {
      const li = document.createElement('li');
      li.className = 'todo';
      bb.applyRarity(li, { rarity });
      rarityClasses[rarity] = li.className;
    }
    const round = (k) => { const p = bb.parseStickerKey(k); return p && bb.makeStickerKey(p.series, p.rarity, p.index); };
    return {
      counts, N,
      rarityClasses,
      isHidden: {
        common: Boolean(bb.isHidden('common')), rare: Boolean(bb.isHidden('rare')),
        epic: Boolean(bb.isHidden('epic')), legendary: Boolean(bb.isHidden('legendary')),
        empty: Boolean(bb.isHidden('')), unknown: Boolean(bb.isHidden('nope')),
      },
      keys: {
        storyParsed: bb.parseStickerKey('story_rare_1'),
        storyRound: round('story_rare_1'),
        v1Round: round('epic_3'),
        storyIconIsSvg: bb.getStickerIcon('story_legendary_1').includes('<svg'),
        storyFlavor: bb.getStickerFlavor('story_rare_1'),
        v1Flavor: bb.getStickerFlavor('rare_1'),
        targetWhenEmpty: bb.getRollTargetSeries(),
        seriesIds: bb.getSeriesIds(),
      },
    };
  });
  const c = basic.counts;
  const n = basic.N;
  const hiddenRate = (c.rare + c.epic + c.legendary) / n;
  const hiddenTotal = Math.max(1, c.rare + c.epic + c.legendary);
  const rareShare = c.rare / hiddenTotal;
  const epicShare = c.epic / hiddenTotal;
  const legendaryShare = c.legendary / hiddenTotal;
  check('隐藏款概率约 15%', hiddenRate > 0.12 && hiddenRate < 0.18, `实际 ${(hiddenRate * 100).toFixed(1)}%`);
  check('隐藏款内 rare 占比约 60%', rareShare > 0.52 && rareShare < 0.68, `实际 ${(rareShare * 100).toFixed(0)}%`);
  check('隐藏款内 legendary 占比约 10%', legendaryShare > 0.05 && legendaryShare < 0.16, `实际 ${(legendaryShare * 100).toFixed(0)}%`);
  check('隐藏款内 epic 占比约 30%（6:3:1）', epicShare > 0.22 && epicShare < 0.38, `实际 ${(epicShare * 100).toFixed(0)}%`);
  check('isHidden：仅 rare/epic/legendary 为真，common/空/未知为假',
    basic.isHidden.common === false && basic.isHidden.rare === true
    && basic.isHidden.epic === true && basic.isHidden.legendary === true
    && basic.isHidden.empty === false && basic.isHidden.unknown === false,
    JSON.stringify(basic.isHidden));
  const rc = basic.rarityClasses;
  check('applyRarity：common 无稀有度 class',
    !rc.common.includes('todo--rare') && !rc.common.includes('todo--epic') && !rc.common.includes('todo--legendary'),
    rc.common);
  check('applyRarity：rare/epic/legendary 分别打 todo--rare/epic/legendary',
    rc.rare.includes('todo--rare') && rc.epic.includes('todo--epic') && rc.legendary.includes('todo--legendary'),
    JSON.stringify(rc));
  const k = basic.keys;
  check('story 前缀 key 解析正确', JSON.stringify(k.storyParsed) === JSON.stringify({ series: 'story', rarity: 'rare', index: 1 }),
    JSON.stringify(k.storyParsed));
  check('story key 构造往返一致；v1 无前缀 key 往返不变', k.storyRound === 'story_rare_1' && k.v1Round === 'epic_3',
    `${k.storyRound} / ${k.v1Round}`);
  check('story 贴纸有专属图标与短句（按册分派）',
    k.storyIconIsSvg && !!k.storyFlavor && k.storyFlavor !== k.v1Flavor,
    `${String(k.storyFlavor).slice(0, 24)} / ${String(k.v1Flavor).slice(0, 24)}`);
  check('两册已注册且空图鉴时开启册为第一册',
    JSON.stringify(k.seriesIds) === JSON.stringify(['v1', 'story']) && k.targetWhenEmpty === 'v1',
    `${JSON.stringify(k.seriesIds)} / ${k.targetWhenEmpty}`);

  /* ───────────── ④ 档位选择性 + ⑤ 升星口径（构造假图鉴状态 → finally 还原） ───────────── */
  console.log('=== ④ 档位选择性（已集齐退出抽选池）===');
  const select = await page.evaluate(async () => {
    const state = await import('/js/state.js');
    const bb = await import('/js/blindbox.js');
    try { localStorage.removeItem('__e2e_force_rarity'); } catch (_e) { /* ignore */ }
    const real = state.getStickers();
    const realJson = JSON.stringify(real);
    const fake = (rarity, cnt) => Array.from({ length: cnt }, (_, i) => ({
      id: `${rarity}_${i + 1}`, stickerKey: `${rarity}_${i + 1}`, rarity,
      unlockedBy: null, todoId: null, unlockedAt: new Date().toISOString(),
    }));
    const run = (cnt) => {
      const out = { common: 0, rare: 0, epic: 0, legendary: 0 };
      for (let i = 0; i < cnt; i++) out[bb.rollRarity()]++;
      return out;
    };
    let out;
    try {
      state.setStickers(fake('rare', 4));
      const afterRare = run(2000);
      out = {
        realJson,
        afterRare,
        availAfterRare: bb.availableRarities(),
        bookDoneAfterRare: bb.isBookComplete(),
      };
      state.setStickers([...fake('rare', 4), ...fake('epic', 4), ...fake('legendary', 4)]);
      out.allDone = run(2000);
      out.availAll = bb.availableRarities();
      out.bookDoneAll = bb.isBookComplete();
      out.targetAll = bb.getRollTargetSeries();
    } finally {
      state.setStickers(real);
    }
    out.restoredJson = JSON.stringify(state.getStickers());
    return out;
  });
  const ar = select.afterRare;
  const hiddenRare = ar.rare + ar.epic + ar.legendary;
  const allDoneHidden = select.allDone.rare + select.allDone.epic + select.allDone.legendary;
  check('稀有集齐后 availableRarities 只剩 epic/legendary',
    JSON.stringify(select.availAfterRare) === JSON.stringify(['epic', 'legendary']), JSON.stringify(select.availAfterRare));
  check('稀有集齐但其余未齐时不算全书集齐', select.bookDoneAfterRare === false);
  check('稀有集齐后 2000 次开奖不再开出稀有（旧实现照开 = 白开）', ar.rare === 0, JSON.stringify(ar));
  check('隐藏款总概率不受影响（仍约 15%）', hiddenRare / 2000 > 0.12 && hiddenRare / 2000 < 0.18,
    `${(hiddenRare / 2000 * 100).toFixed(1)}%`);
  check('剩余档位权重重新归一（epic 占比约 75%，不是各 50%）',
    ar.epic / Math.max(1, hiddenRare) > 0.68 && ar.epic / Math.max(1, hiddenRare) < 0.82,
    `${(ar.epic / Math.max(1, hiddenRare) * 100).toFixed(0)}%`);
  check('12 张全齐后 availableRarities 为空、isBookComplete 为真',
    Array.isArray(select.availAll) && select.availAll.length === 0 && select.bookDoneAll === true,
    `${JSON.stringify(select.availAll)} / ${select.bookDoneAll}`);
  check('第一册集齐后开启册自动切到 story（批次 3 开启机制）', select.targetAll === 'story', select.targetAll);
  check('12 张全齐后仍能开出隐藏款，且三档都在池里（此时池已属于 story 册）',
    allDoneHidden > 0 && ['rare', 'epic', 'legendary'].every((r) => select.allDone[r] > 0),
    JSON.stringify(select.allDone));
  check('构造用的假图鉴已还原（真实 stickers 未被污染）',
    select.restoredJson === select.realJson, `${select.restoredJson} != ${select.realJson}`);

  console.log('=== ⑤ 升星口径（构造状态）：注册顺序切册 + 满星档退出抽选池 ===');
  const starPool = await page.evaluate(async () => {
    const state = await import('/js/state.js');
    const bb = await import('/js/blindbox.js');
    try { localStorage.removeItem('__e2e_force_rarity'); } catch (_e) { /* ignore */ }
    const real = state.getStickers();
    const realJson = JSON.stringify(real);
    const fake = (series, rarity, cnt, star) => Array.from({ length: cnt }, (_, i) => {
      const key = `${series === 'v1' ? '' : series + '_'}${rarity}_${i + 1}`;
      return { id: `${series}_${rarity}_${i + 1}`, stickerKey: key, rarity, starLevel: star,
        unlockedBy: null, todoId: null, unlockedAt: new Date().toISOString() };
    });
    const book = (series, star) => [...fake(series, 'rare', 4, star), ...fake(series, 'epic', 4, star), ...fake(series, 'legendary', 4, star)];
    let out;
    try {
      state.setStickers([...book('v1', 2), ...book('story', 0)]);
      out = {
        afterV1Maxed: { starTarget: bb.getStarTargetSeries(), upgradable: bb.upgradableRarities('story') },
        realJson,
      };
      state.setStickers([
        ...fake('v1', 'rare', 4, 2), ...fake('v1', 'epic', 4, 0), ...fake('v1', 'legendary', 4, 0),
        ...book('story', 0),
      ]);
      const counts = { common: 0, rare: 0, epic: 0, legendary: 0 };
      for (let i = 0; i < 2000; i++) counts[bb.rollRarity()]++;
      out.counts = counts;
      out.upgradableV1 = bb.upgradableRarities('v1');
    } finally {
      state.setStickers(real);
    }
    out.restoredJson = JSON.stringify(state.getStickers());
    return out;
  });
  check('第一册升满后升星目标切到 story（注册顺序，与「合上第一本翻开第二本」一致）',
    starPool.afterV1Maxed.starTarget === 'story'
    && JSON.stringify(starPool.afterV1Maxed.upgradable) === JSON.stringify(['rare', 'epic', 'legendary']),
    JSON.stringify(starPool.afterV1Maxed));
  check('稀有档满星后升星期抽选池剔除 rare（2000 次不开出稀有）',
    JSON.stringify(starPool.upgradableV1) === JSON.stringify(['epic', 'legendary']) && starPool.counts.rare === 0,
    `${JSON.stringify(starPool.upgradableV1)} / ${JSON.stringify(starPool.counts)}`);
  check('构造用假状态已还原（真实图鉴未被污染）',
    starPool.restoredJson === starPool.realJson, `${starPool.restoredJson} != ${starPool.realJson}`);

  const cleanPageErrors = pageErrors.filter((e) => !/favicon/i.test(e));
  check('页面加载/执行零 pageerror', cleanPageErrors.length === 0, cleanPageErrors.slice(0, 5).join(' | '));
  if (!guard.assertClean()) {
    failed++;
    failures.push('只读守卫拦截了写请求');
    console.error('  FAIL 只读守卫拦截了 /rest/v1 写请求');
  }
  await context.close();
} catch (err) {
  failed++;
  failures.push(`组件测试异常：${err && err.stack ? err.stack : err}`);
  console.error('  FAIL 组件测试异常：', err);
} finally {
  if (browser) await browser.close();
  server.close();
}

console.log(`\n== 盲盒纯逻辑组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
