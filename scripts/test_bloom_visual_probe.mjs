#!/usr/bin/env node
/**
 * 花房舞台视觉细节组件测试（PR 门禁 Node 回归，**不连库、不登录、零网络**）。
 *
 * 背景（夜间 E2E 分层 P1）：
 *   原 scripts/test_bloom_stage.py 第 9 节用真实登录 + 真实测试库逐档 PATCH 状态（69 次往返），
 *   在真实舞台上扫「5 种花养分档位不溢出 / 新增 25 种满 30 养分 390·360 宽不溢出 /
 *   写实分层开瓣关键帧 / 现有 5 种叶形 DOM 分化 + 叶片五层钩子」。这些都是布局/视觉/几何细断言
 *   （分层决策树第 2 层：组件测试），却占夜间 E2E 约 65s。
 *   这里直接用产品导出的 `createBloomProbe(speciesId)`（真实 bloom.js 的 assemble + renderPlant，
 *   离屏 390×560 host + 真实 style.css），逐帧采样同一套 DOM 指标，不依赖数据库与真实登录：
 *     · 30 种 × 关键养分档：植株/花头不越出 SVG、实体无 0<opacity<1、花头隐藏时无 flowerBox、
 *       花内无重复 id、叶片五层钩子完整；新增 25 种另验 360 宽；
 *     · 写实分层开瓣：玫瑰 14 瓣 / 百合外内轮 / 向日葵总苞+射线+花盘 / 桔梗星形翻开 / 郁金香杯形，
 *       固定周向角、外层先内层后错峰、苞壳/花萼/气球苞/花蕊/花心 display 交接；
 *     · 现有 5 种叶形分化（羽状复叶+刺 / 宽带抱茎叶 6 路径无叶柄 / 螺旋细长叶 / 互生 5 叶 / 近对生 7 叶）、
 *       五层（outline/base/lo/light/midrib）稳定钩子、light 无描边 url(#bl-leafHiG)、midrib 单条 Q 曲线 fill=none。
 *   真实舞台的整合层（滚动/信息区/资源栏/主按钮/无预置印章）仍由夜间 E2E 的玫瑰 1→30 逐档 sweep
 *   与新增花种抽样覆盖（舞台通用 UI 与花种无关，species 特有几何已全部在探针层覆盖）。
 *
 * 用法：node scripts/test_bloom_visual_probe.mjs
 * 依赖 Playwright Chromium（CI 在 Node Regression 之前已安装）；仅服务本地 public/ 只读文件。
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

const SPECIES_ORDER = [
  'rose', 'tulip', 'lily', 'sunflower', 'bellflower',
  'cherry_blossom', 'peony', 'hydrangea', 'carnation', 'daisy',
  'lavender', 'lily_of_the_valley', 'hyacinth', 'iris', 'calla_lily',
  'camellia', 'gardenia', 'jasmine', 'peach_blossom', 'plum_blossom',
  'osmanthus', 'kapok', 'poppy', 'cosmos', 'dahlia',
  'pansy', 'forget_me_not', 'baby_breath', 'hibiscus', 'violet',
];
const EXISTING_SPECIES = SPECIES_ORDER.slice(0, 5);
const NEW_SPECIES = SPECIES_ORDER.slice(5);
const SPECIES_NAME = {
  rose: '玫瑰', tulip: '郁金香', lily: '百合', sunflower: '向日葵', bellflower: '桔梗',
  cherry_blossom: '樱花', peony: '牡丹', hydrangea: '绣球', carnation: '康乃馨', daisy: '雏菊',
  lavender: '薰衣草', lily_of_the_valley: '铃兰', hyacinth: '风信子', iris: '鸢尾', calla_lily: '马蹄莲',
  camellia: '山茶', gardenia: '栀子', jasmine: '茉莉', peach_blossom: '桃花', plum_blossom: '梅花',
  osmanthus: '桂花', kapok: '木棉', poppy: '虞美人', cosmos: '波斯菊', dahlia: '大丽花',
  pansy: '三色堇', forget_me_not: '勿忘我', baby_breath: '满天星', hibiscus: '木槿', violet: '紫罗兰',
};
const SWEEP_KEYS = {
  rose: [5, 16, 22, 23, 24, 25, 26, 27, 30],
  tulip: [5, 15, 16, 22, 23, 25, 27, 30],
  sunflower: [5, 15, 16, 22, 23, 25, 27, 30],
  lily: [5, 15, 16, 22, 23, 25, 26, 27, 30],
  bellflower: [5, 15, 16, 22, 23, 24, 25, 27, 30],
};
const DETAIL_KEYS = {
  rose: [22, 23, 24, 25, 26, 27, 30],
  lily: [22, 23, 25, 26, 27, 30],
  sunflower: [22, 23, 25, 27, 30],
  bellflower: [22, 23, 24, 25, 27, 30],
  tulip: [22, 23, 25, 27, 30],
};
const PROF_KEYS = [5, 15, 16, 23];
const NEW_PROBE_KEYS = [0, 5, 16, 27, 30];

/* 与 test_bloom_stage.py §9 同口径的 DOM 观测函数（对着探针 host 执行，结构同真实舞台） */
const PROF_JS = `function prof() {
  const stage = document.querySelector('.bloom-stage');
  const svg = stage && stage.querySelector('.bloom-stage__svg');
  if (!svg) return null;
  const q = (s) => svg.querySelector(s);
  const disp = (id) => { const el = q('#' + id); return el ? (el.getAttribute('display') || '') : null; };
  const leaves = [...svg.querySelectorAll('#bl-leaves .bl-leaf, #bl-leaves .bl-leaflet')];
  const firstDs = [...new Set(leaves.map((l) => { const p = l.querySelector('path'); return p ? (p.getAttribute('d') || '') : ''; }))];
  const leafPaths = leaves.map((l) => l.querySelectorAll('path').length);
  const petGroup = q('#bl-petioles');
  const layerCls = ['bl-leaf__outline', 'bl-leaf__base', 'bl-leaf__lo', 'bl-leaf__light', 'bl-leaf__midrib'];
  const layerBad = [];
  for (const l of leaves) {
    const kids = [...l.children];
    for (const cls of layerCls) {
      const els = kids.filter((c) => (c.getAttribute('class') || '') === cls);
      if (els.length !== 1) layerBad.push(cls + '=' + els.length);
      else if ((els[0].getAttribute('data-layer') || '') !== cls.replace('bl-leaf__', '')) layerBad.push(cls + ':layer');
    }
    if (kids.some((c) => (c.getAttribute('class') || '').indexOf('bl-leaf__') === 0 && !layerCls.includes(c.getAttribute('class')))) layerBad.push('extra');
  }
  const l0 = leaves[0] || null;
  const lightEl = l0 ? l0.querySelector('.bl-leaf__light') : null;
  const midEl = l0 ? l0.querySelector('.bl-leaf__midrib') : null;
  return {
    hasCotyl: !!q('#bl-cotyl'),
    cotylDisplay: disp('bl-cotyl'),
    hasTip: !!q('#bl-tip'),
    tipDisplay: disp('bl-tip'),
    hasSpear: !!q('#bl-spear'),
    spearDisplay: disp('bl-spear'),
    flowerDisplay: disp('bl-flower'),
    leafClass: leaves.length ? (leaves[0].getAttribute('class') || '') : '',
    leafCount: leaves.length,
    leafletCount: svg.querySelectorAll('#bl-leaves .bl-leaflet').length,
    leafShapeDs: firstDs,
    leafPathCounts: [...new Set(leafPaths)],
    leafHostCount: leaves.length,
    layerBad,
    lightFill: lightEl ? lightEl.getAttribute('fill') : null,
    lightStroke: lightEl ? lightEl.getAttribute('stroke') : null,
    midFill: midEl ? midEl.getAttribute('fill') : null,
    midD: midEl ? (midEl.getAttribute('d') || '') : '',
    hasOldVein: l0 ? !!l0.querySelector('.bl-leaf__veins, .bl-leaf__vein, .bl-leaf__gloss') : false,
    petioleNodes: petGroup ? petGroup.children.length : 0,
    petiolePaths: svg.querySelectorAll('#bl-petioles path').length,
    thorns: svg.querySelectorAll('#bl-thorns .bl-thorn').length,
    thornsShown: [...svg.querySelectorAll('#bl-thorns .bl-thorn')].filter((g) => (g.getAttribute('display') || '') !== 'none').length,
  };
}`;

const DETAIL_JS = `function detail() {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const svg = stage.querySelector('.bloom-stage__svg');
  if (!svg) return null;
  const flower = svg.querySelector('#bl-flower');
  if (!flower) return null;
  const $ = (id) => svg.querySelector('#' + id);
  const A = (el, n) => (el ? (el.getAttribute(n) || '') : '');
  const nn = (s) => (String(s || '').match(/-?\\d+(?:\\.\\d+)?/g) || []).map(Number);
  const petals = [...flower.querySelectorAll('[data-part="petal"], [data-part="tepal"], [data-part="ray"]')].map((g) => ({
    part: A(g, 'data-part'), layer: A(g, 'data-layer'), whorl: A(g, 'data-whorl'),
    angle: A(g, 'data-angle'), display: A(g, 'display'), transform: A(g, 'transform'), nums: nn(A(g, 'transform')),
  }));
  const sepals = [...svg.querySelectorAll('#bl-sepals > g')].map((g) => A(g, 'transform'));
  const calyx = [...flower.querySelectorAll('[data-part="calyx"] > g')].map((g) => A(g, 'transform'));
  const tulip = {};
  for (const k of ['left', 'right', 'back', 'center']) {
    const host = flower.querySelector('[data-part="' + k + '"]');
    const g = host ? (host.firstElementChild || host) : null;
    tulip[k] = g ? A(g, 'transform') : '';
  }
  const stamens = [...flower.querySelectorAll('[data-part="stamen"]')].map((g) => ({
    angle: A(g, 'data-angle'), display: A(g, 'display'), transform: A(g, 'transform'), nums: nn(A(g, 'transform')),
  }));
  const pistil = flower.querySelector('[data-part="stamens"] > g:not([data-part])');
  const shellRose = $('bl-shell');
  const shellRoseHi = $('bl-shellHi');
  const coreRose = $('bl-core');
  const sunShell = flower.querySelector('[data-part="shell"]');
  const sunDisc = flower.querySelector('[data-part="disc"]');
  const bellBalloon = flower.querySelector('[data-part="balloon"]');
  const bellCore = flower.querySelector('[data-part="core"]');
  return {
    flowerDisplay: A(flower, 'display'),
    flowerTransform: A(flower, 'transform'),
    petals, sepals, calyx, tulip, stamens,
    whorlAttrs: [...flower.querySelectorAll('[data-whorl]')].map((g) => A(g, 'data-whorl')),
    pistilDisplay: pistil ? A(pistil, 'display') : null,
    pistilTransform: pistil ? A(pistil, 'transform') : '',
    roseShell: shellRose ? { display: A(shellRose, 'display'), transform: A(shellRose, 'transform') } : null,
    roseShellHiDisplay: shellRoseHi ? A(shellRoseHi, 'display') : null,
    roseCore: coreRose ? { display: A(coreRose, 'display'), transform: A(coreRose, 'transform'), nums: nn(A(coreRose, 'transform')) } : null,
    sunShell: sunShell ? { display: A(sunShell, 'display'), transform: A(sunShell, 'transform') } : null,
    sunDisc: sunDisc ? { display: A(sunDisc, 'display'), transform: A(sunDisc, 'transform'), nums: nn(A(sunDisc, 'transform')) } : null,
    bellBalloon: bellBalloon ? { display: A(bellBalloon, 'display'), transform: A(bellBalloon, 'transform') } : null,
    bellCore: bellCore ? { display: A(bellCore, 'display'), transform: A(bellCore, 'transform'), nums: nn(A(bellCore, 'transform')) } : null,
  };
}`;

const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN" class="e2e-stable"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>bloom visual probe harness</title>
<link rel="stylesheet" href="/css/style.css">
</head><body></body></html>`;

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
    if (u.pathname === '/__bloom_visual_probe.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : HARNESS_HTML);
      return;
    }
    if (!u.pathname.startsWith('/js/') && !u.pathname.startsWith('/css/')) {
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

const nums = (txt) => (String(txt || '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
const by = (items, key, val) => items.filter((it) => String(it[key]) === String(val));
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const strictInc = (vals, eps = 1e-9) => vals.every((v, i) => i === 0 || v > vals[i - 1] + eps);
const strictDec = (vals, eps = 1e-9) => vals.every((v, i) => i === 0 || v < vals[i - 1] - eps);
const petalMetrics = (p) => ({
  tilt: p.nums.length > 3 ? p.nums[3] : null,
  y: p.nums.length > 2 ? p.nums[2] : null,
  kx: p.nums[p.nums.length - 2],
  ky: p.nums[p.nums.length - 1],
});

let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const guard = guardReadOnly(page);
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  await page.addInitScript(() => {
    try { localStorage.setItem('__e2e_fx_off', '1'); } catch { /* ignore */ }
  });
  await page.route('**/*', (route) => {
    try {
      const u = new URL(route.request().url());
      if (u.origin === ORIGIN) return route.continue();
      return route.abort();
    } catch {
      return route.abort();
    }
  });
  await page.goto(`${ORIGIN}/__bloom_visual_probe.html`, { waitUntil: 'load' });

  const obs = await page.evaluate(async ({ existingSpecies, newSpecies, sweepKeys, detailKeys, profKeys, newProbeKeys, profSrc, detailSrc }) => {
    const m = await import('/js/bloom.js');
    const profFn = new Function('return (' + profSrc + ')')();
    const detailFn = new Function('return (' + detailSrc + ')')();
    const out = { existing: {}, newSpecies: {}, afterDispose: null };
    for (const sid of existingSpecies) {
      const probe = m.createBloomProbe(sid);
      const frames = {};
      for (const n of sweepKeys[sid]) {
        const s = probe.sample(n, 0);
        frames[n] = {
          n,
          flowerDisplay: s.flowerDisplay,
          flowerBox: s.flowerBox,
          overflow: s.overflow,
          solidOpacityBad: s.solidOpacityBad,
          leafLayerBad: s.leafLayerBad,
          idCount: s.idCount,
          detail: detailKeys[sid].includes(n) ? detailFn() : null,
          prof: profKeys.includes(n) ? profFn() : null,
        };
      }
      out.existing[sid] = frames;
      probe.dispose();
    }
    for (const sid of newSpecies) {
      const probe = m.createBloomProbe(sid);
      const host = document.querySelector(`[data-bloom-probe="${sid}"]`);
      const frames = {};
      for (const n of newProbeKeys) {
        const s = probe.sample(n, 0);
        frames[n] = {
          n, flowerDisplay: s.flowerDisplay, flowerBox: s.flowerBox,
          overflow: s.overflow, solidOpacityBad: s.solidOpacityBad,
          leafLayerBad: s.leafLayerBad, idCount: s.idCount,
        };
      }
      if (host) host.style.width = '360px';
      const s360 = probe.sample(30, 0);
      out.newSpecies[sid] = {
        frames,
        at360: {
          overflow: s360.overflow, solidOpacityBad: s360.solidOpacityBad,
          leafLayerBad: s360.leafLayerBad, idCount: s360.idCount, flowerBox: s360.flowerBox,
          width: host ? Math.round(host.getBoundingClientRect().width) : null,
        },
      };
      probe.dispose();
    }
    out.afterDispose = document.querySelectorAll('#bl-flower, [data-bloom-probe], .bloom-stage').length;
    return out;
  }, {
    existingSpecies: EXISTING_SPECIES, newSpecies: NEW_SPECIES,
    sweepKeys: SWEEP_KEYS, detailKeys: DETAIL_KEYS, profKeys: PROF_KEYS, newProbeKeys: NEW_PROBE_KEYS,
    profSrc: PROF_JS, detailSrc: DETAIL_JS,
  });

  const maxOv = (ov) => (ov ? Math.max(ov.l ?? 99, ov.r ?? 99, ov.t ?? 99, ov.b ?? 99) : 999);

  console.log('=== ① 5 种花养分档位视觉不溢出 / 实体不透明 / 花头隐藏无 box / 五层钩子 ===');
  for (const sid of EXISTING_SPECIES) {
    const name = SPECIES_NAME[sid];
    const frames = obs.existing[sid] || {};
    const bad = [];
    for (const n of SWEEP_KEYS[sid]) {
      const f = frames[n];
      if (!f) { bad.push(`${sid}@${n} missing`); continue; }
      if (maxOv(f.overflow) > 1) bad.push(`${sid}@${n} overflow=${JSON.stringify(f.overflow)}`);
      if ((f.solidOpacityBad || []).length) bad.push(`${sid}@${n} solidOpacityBad=${JSON.stringify(f.solidOpacityBad.slice(0, 2))}`);
      if ((f.leafLayerBad || []).length) bad.push(`${sid}@${n} leafLayerBad=${JSON.stringify(f.leafLayerBad.slice(0, 2))}`);
      if (f.flowerDisplay === 'none') {
        if (f.flowerBox != null) bad.push(`${sid}@${n} 花头隐藏却有 flowerBox=${JSON.stringify(f.flowerBox)}`);
      } else if (f.flowerBox) {
        if (Math.max(-f.flowerBox.l, -f.flowerBox.r, -f.flowerBox.t, -f.flowerBox.b) > 1) {
          bad.push(`${sid}@${n} 花头越出舞台 flowerBox=${JSON.stringify(f.flowerBox)}`);
        }
      }
    }
    check(`${name} 花房视觉：${SWEEP_KEYS[sid].length} 个养分档（${SWEEP_KEYS[sid].join('/')}）均不溢出舞台、实体无 0<opacity<1、花头/叶片钩子完整`,
      bad.length === 0, bad.slice(0, 6).join('; '));
  }

  console.log('=== ② 新增 25 种满 30 养分（390 与 360 宽）不溢出 / 无重复 id / 花头盒在舞台内 ===');
  {
    const bad = [];
    for (const sid of NEW_SPECIES) {
      const entry = obs.newSpecies[sid];
      if (!entry) { bad.push(`${sid} missing`); continue; }
      for (const n of NEW_PROBE_KEYS) {
        const f = entry.frames[n];
        if (!f) { bad.push(`${sid}@${n} missing`); continue; }
        if (n > 0 && maxOv(f.overflow) > 1) bad.push(`${sid}@${n} overflow=${JSON.stringify(f.overflow)}`);
        if ((f.solidOpacityBad || []).length) bad.push(`${sid}@${n} solidOpacityBad=${JSON.stringify(f.solidOpacityBad.slice(0, 2))}`);
        if (f.idCount !== 0) bad.push(`${sid}@${n} idCount=${f.idCount}`);
        if (f.flowerDisplay === 'none') {
          if (f.flowerBox != null) bad.push(`${sid}@${n} 花头隐藏却有 flowerBox=${JSON.stringify(f.flowerBox)}`);
        } else if (f.flowerBox && Math.max(-f.flowerBox.l, -f.flowerBox.r, -f.flowerBox.t, -f.flowerBox.b) > 1) {
          bad.push(`${sid}@${n} 花头越界 ${JSON.stringify(f.flowerBox)}`);
        }
      }
      const a = entry.at360;
      if (!a || maxOv(a.overflow) > 1 || (a.solidOpacityBad || []).length || a.idCount !== 0) {
        bad.push(`${sid}@360 ${JSON.stringify(a)}`);
      } else if (a.flowerBox && Math.max(-a.flowerBox.l, -a.flowerBox.r, -a.flowerBox.t, -a.flowerBox.b) > 1) {
        bad.push(`${sid}@360 花头越界 ${JSON.stringify(a.flowerBox)}`);
      }
    }
    check('新增 25 种满 30 养分（390 与 360 宽）：植株/花头不溢出舞台、实体无 0<opacity<1、花内无重复 id、花头隐藏时无 box',
      bad.length === 0, bad.slice(0, 6).join('; '));
  }

  console.log('=== ③ 写实分层开瓣关键帧（离屏探针同口径） ===');
  {
    const bloomBad = [];
    const detOf = (sid, n) => (obs.existing[sid] || {})[n]?.detail;
    const fixedLayers = (b, label) => {
      const bad = [];
      for (const n of Object.keys(b).map(Number).sort((a, c) => a - c)) {
        const d = b[n];
        if (!d || d.flowerDisplay === 'none') { bad.push(`${label}@${n} 花头未显示`); continue; }
        for (const p of d.petals) {
          const ang = Number(p.angle);
          if (p.display === 'none') bad.push(`${label}@${n} 花瓣 display none angle=${ang}`);
          if (p.nums.length < 4 || Math.abs(p.nums[0] - ang) > 0.012) {
            bad.push(`${label}@${n} 花瓣周向角漂移 data-angle=${ang} rot=${JSON.stringify(p.nums.slice(0, 1))}`);
          }
        }
      }
      return bad;
    };
    const detailMap = (sid) => {
      const m = {};
      for (const n of DETAIL_KEYS[sid]) m[n] = detOf(sid, n);
      return m;
    };

    // 玫瑰
    const roseB = detailMap('rose');
    bloomBad.push(...fixedLayers(roseB, 'rose'));
    const expRose = { '0': [0, 72, 144, 216, 288], '1': [36, 108, 180, 252, 324], '2': [22, 112, 202, 292] };
    for (const li of ['0', '1', '2']) {
      const got = by(roseB[30].petals, 'layer', li).map((p) => Math.round(Number(p.angle)) % 360).sort((a, b) => a - b);
      if (JSON.stringify(got) !== JSON.stringify([...expRose[li]].sort((a, b) => a - b))) bloomBad.push(`rose layer${li} angles=${got}`);
    }
    if (roseB[30].petals.length !== 14) bloomBad.push(`rose petals=${roseB[30].petals.length}`);
    const r23 = {};
    for (const li of ['0', '1', '2']) r23[li] = by(roseB[23].petals, 'layer', li).map(petalMetrics);
    if (!(avg(r23['0'].map((x) => x.tilt)) > avg(r23['1'].map((x) => x.tilt)) + 5
      && Math.abs(avg(r23['1'].map((x) => x.tilt)) + 58) <= 0.05
      && Math.abs(avg(r23['2'].map((x) => x.tilt)) + 66) <= 0.05)) {
      bloomBad.push(`rose@23 外层先开错峰异常 ${JSON.stringify(r23)}`);
    }
    for (const n of [24, 25, 30]) {
      const layers = {};
      for (const li of ['0', '1', '2']) layers[li] = by(roseB[n].petals, 'layer', li).map(petalMetrics);
      const [t0, t1, t2] = ['0', '1', '2'].map((li) => avg(layers[li].map((x) => x.tilt)));
      const [y0, y1, y2] = ['0', '1', '2'].map((li) => avg(layers[li].map((x) => x.y)));
      if (!(t0 > t1 && t1 > t2 && y0 < y1 && y1 < y2)) {
        bloomBad.push(`rose@${n} 外>中>内错峰不成立 tilt=${t0.toFixed(2)}/${t1.toFixed(2)}/${t2.toFixed(2)} y=${y0.toFixed(2)}/${y1.toFixed(2)}/${y2.toFixed(2)}`);
      }
    }
    if (!(roseB[22].roseShell.display === 'inline' && roseB[23].roseShell.display === 'inline'
      && roseB[24].roseShell.display === 'none'
      && [25, 26, 27, 30].every((n) => roseB[n].roseShell.display === 'none')
      && roseB[23].roseShell.transform !== roseB[22].roseShell.transform
      && roseB[23].roseShellHiDisplay === 'inline' && roseB[24].roseShellHiDisplay === 'none')) {
      bloomBad.push(`rose 苞壳交接异常 22=${JSON.stringify(roseB[22].roseShell)} 23=${JSON.stringify(roseB[23].roseShell)} 24=${JSON.stringify(roseB[24].roseShell)}`);
    }
    if (!([22, 23, 24].every((n) => roseB[n].roseCore.display === 'none')
      && [25, 26, 27, 30].every((n) => roseB[n].roseCore.display === 'inline')
      && strictInc([25, 26, 27, 30].map((n) => roseB[n].roseCore.nums[0]))
      && roseB[30].roseCore.nums[0] > 0.9)) {
      bloomBad.push(`rose 花心露出异常 ${JSON.stringify(DETAIL_KEYS.rose.map((n) => [n, roseB[n].roseCore.display, roseB[n].roseCore.nums.slice(0, 1)]))}`);
    }
    const sep22 = nums(roseB[22].sepals[2]);
    const sep23 = nums(roseB[23].sepals[2]);
    const sep30 = nums(roseB[30].sepals[2]);
    if (!(roseB[30].sepals.length === 5 && Math.abs(nums(roseB[30].sepals[0])[0]) < 1e-6
      && Math.abs(sep22[0] - 103.68) < 0.05 && sep23[0] > sep22[0] + 1.0
      && Math.abs(sep30[0] - 144) < 0.05 && Math.abs(sep30[2] + 2) < 0.01 && Math.abs(sep30[3] - 0.75) < 0.01)) {
      bloomBad.push(`rose 花萼实色外展异常 22=${JSON.stringify(sep22)} 23=${JSON.stringify(sep23)} 30=${JSON.stringify(sep30)}`);
    }

    // 百合
    const lilyB = detailMap('lily');
    bloomBad.push(...fixedLayers(lilyB, 'lily'));
    const l30 = lilyB[30].petals;
    const outerL = by(l30, 'whorl', 'outer').map((p) => Math.round(Number(p.angle)) % 360).sort((a, b) => a - b);
    const innerL = by(l30, 'whorl', 'inner').map((p) => Math.round(Number(p.angle)) % 360).sort((a, b) => a - b);
    if (!(l30.length === 6 && JSON.stringify(outerL) === JSON.stringify([0, 120, 240])
      && JSON.stringify(innerL) === JSON.stringify([60, 180, 300]))) {
      bloomBad.push(`lily 外/内轮角度异常 outer=${outerL} inner=${innerL}`);
    }
    for (const n of [23, 25, 26]) {
      const op = by(lilyB[n].petals, 'whorl', 'outer').map(petalMetrics);
      const ip = by(lilyB[n].petals, 'whorl', 'inner').map(petalMetrics);
      const ot = avg(op.map((x) => x.tilt)); const it = avg(ip.map((x) => x.tilt));
      const oy = avg(op.map((x) => x.y)); const iy = avg(ip.map((x) => x.y));
      if (!((n <= 25 && ot > it + 0.5 && oy < iy - 0.2) || (n === 26 && oy < iy - 0.2))) {
        bloomBad.push(`lily@${n} 外轮先于内轮错峰异常 tilt=${ot.toFixed(2)}/${it.toFixed(2)} y=${oy.toFixed(2)}/${iy.toFixed(2)}`);
      }
    }
    const lilyStHide = [22, 23, 25].every((n) => [0, 1, 2, 3, 4].every((i) => lilyB[n].stamens[i].display === 'none'));
    const lilyStShow = [26, 27, 30].every((n) => [0, 1, 2, 3, 4].every((i) => lilyB[n].stamens[i].display !== 'none'));
    const lilyAngOk = [26, 27, 30].every((n) => [0, 1, 2, 3, 4].every((i) => (
      Math.abs(lilyB[n].stamens[i].nums[0] - Number(lilyB[n].stamens[i].angle)) <= 0.012)));
    const lilyScale = DETAIL_KEYS.lily.filter((n) => n >= 26).map((n) => lilyB[n].stamens[0].nums[1]);
    if (!(lilyStHide && lilyStShow && lilyAngOk && strictInc(lilyScale)
      && lilyB[22].pistilDisplay === 'none' && lilyB[26].pistilDisplay !== 'none'
      && lilyB[27].pistilDisplay !== 'none' && lilyB[30].pistilDisplay !== 'none'
      && strictInc(DETAIL_KEYS.lily.filter((n) => n >= 26).map((n) => nums(lilyB[n].pistilTransform)[0])))) {
      bloomBad.push(`lily 花蕊伸出异常 hide=${lilyStHide} show=${lilyStShow} rot=${lilyAngOk} scales=${JSON.stringify(lilyScale)}`);
    }

    // 向日葵
    const sunB = detailMap('sunflower');
    bloomBad.push(...fixedLayers(sunB, 'sunflower'));
    const s30 = sunB[30].petals;
    const expSunOuter = Array.from({ length: 14 }, (_, i) => Math.round((i * 360 / 14) * 100) / 100 % 360).sort((a, b) => a - b);
    const expSunInner = Array.from({ length: 12 }, (_, i) => Math.round((15 + i * 30) * 100) / 100 % 360).sort((a, b) => a - b);
    const gotSunOuter = by(s30, 'layer', 'outer').map((p) => Math.round(Number(p.angle) * 100) / 100 % 360).sort((a, b) => a - b);
    const gotSunInner = by(s30, 'layer', 'inner').map((p) => Math.round(Number(p.angle) * 100) / 100 % 360).sort((a, b) => a - b);
    if (!(s30.length === 26 && JSON.stringify(gotSunOuter) === JSON.stringify(expSunOuter)
      && JSON.stringify(gotSunInner) === JSON.stringify(expSunInner))) {
      bloomBad.push('sunflower 26 射线角度/层数异常');
    }
    for (const n of [23, 25, 27]) {
      const op = by(sunB[n].petals, 'layer', 'outer').map(petalMetrics);
      const ip = by(sunB[n].petals, 'layer', 'inner').map(petalMetrics);
      const ot = avg(op.map((x) => x.tilt)); const it = avg(ip.map((x) => x.tilt));
      const oy = avg(op.map((x) => x.y)); const iy = avg(ip.map((x) => x.y));
      if (!(ot > it + 0.3 && (n === 27 || oy < iy - 0.1))) {
        bloomBad.push(`sunflower@${n} 外/内层错峰异常 tilt=${ot.toFixed(2)}/${it.toFixed(2)} y=${oy.toFixed(2)}/${iy.toFixed(2)}`);
      }
    }
    const cal22 = sunB[22].calyx.map((t) => nums(t)[2]);
    const cal23 = sunB[23].calyx.map((t) => nums(t)[2]);
    const cal30 = sunB[30].calyx.map((t) => nums(t)[2]);
    const calSpread = DETAIL_KEYS.sunflower.map((n) => Math.max(...sunB[n].calyx.map((t) => Math.abs(nums(t)[2]))));
    if (!(cal22.length === 5 && JSON.stringify(cal22) === JSON.stringify([-36, -18, 0, 18, 36])
      && Math.max(...cal23.map(Math.abs)) > 36.5
      && JSON.stringify(cal30) === JSON.stringify([-50, -25, 0, 25, 50])
      && calSpread.every((v, i) => i === 0 || v >= calSpread[i - 1] - 1e-6))) {
      bloomBad.push(`sunflower 总苞松开异常 22=${JSON.stringify(cal22)} 23=${JSON.stringify(cal23)} 30=${JSON.stringify(cal30)} spread=${JSON.stringify(calSpread)}`);
    }
    if (!(sunB[22].sunShell.display === 'inline' && sunB[23].sunShell.display === 'inline'
      && [25, 27, 30].every((n) => sunB[n].sunShell.display === 'none')
      && sunB[23].sunShell.transform !== sunB[22].sunShell.transform)) {
      bloomBad.push(`sunflower 苞壳交接异常 22=${JSON.stringify(sunB[22].sunShell)} 23=${JSON.stringify(sunB[23].sunShell)} 25=${JSON.stringify(sunB[25].sunShell)}`);
    }
    const sunDisc = DETAIL_KEYS.sunflower.map((n) => [n, sunB[n].sunDisc.nums[0]]);
    if (!(DETAIL_KEYS.sunflower.every((n) => sunB[n].sunDisc.display !== 'none')
      && strictInc(sunDisc.map(([, v]) => v)) && sunB[30].sunDisc.nums[0] > 1.0)) {
      bloomBad.push(`sunflower 花盘连续长大异常 ${JSON.stringify(sunDisc)}`);
    }

    // 桔梗
    const bellB = detailMap('bellflower');
    bloomBad.push(...fixedLayers(bellB, 'bellflower'));
    const b30 = bellB[30].petals;
    if (!(b30.length === 5 && JSON.stringify(b30.map((p) => Math.round(Number(p.angle)) % 360).sort((a, b) => a - b)) === JSON.stringify([0, 72, 144, 216, 288]))) {
      bloomBad.push('bellflower 5 瓣角度异常');
    }
    const bellNs = DETAIL_KEYS.bellflower.filter((n) => n >= 23);
    const bt = bellNs.map((n) => avg(bellB[n].petals.map((p) => petalMetrics(p).tilt)));
    const by_ = bellNs.map((n) => avg(bellB[n].petals.map((p) => petalMetrics(p).y)));
    const bk = bellNs.map((n) => avg(bellB[n].petals.map((p) => petalMetrics(p).kx)));
    if (!(strictInc(bt) && strictDec(by_) && strictInc(bk))) {
      bloomBad.push(`bellflower 23→30 翻开异常 tilt=${JSON.stringify(bt)} y=${JSON.stringify(by_)} kx=${JSON.stringify(bk)}`);
    }
    const bb = DETAIL_KEYS.bellflower.map((n) => [n, bellB[n].bellBalloon.display, nums(bellB[n].bellBalloon.transform)]);
    if (!(bellB[22].bellBalloon.display === 'inline' && bellB[23].bellBalloon.display === 'inline'
      && bellB[24].bellBalloon.display === 'inline'
      && [25, 27, 30].every((n) => bellB[n].bellBalloon.display === 'none')
      && bellB[23].bellBalloon.transform !== bellB[22].bellBalloon.transform
      && bellB[24].bellBalloon.transform !== bellB[23].bellBalloon.transform
      && nums(bellB[23].bellBalloon.transform)[3] < nums(bellB[22].bellBalloon.transform)[3] - 0.05
      && nums(bellB[24].bellBalloon.transform)[3] < nums(bellB[23].bellBalloon.transform)[3] - 0.05)) {
      bloomBad.push(`bellflower 气球苞交接异常 ${JSON.stringify(bb)}`);
    }
    if (!([22, 23, 24, 25].every((n) => bellB[n].bellCore.display === 'none')
      && [27, 30].every((n) => bellB[n].bellCore.display === 'inline')
      && strictInc(DETAIL_KEYS.bellflower.filter((n) => n >= 26).map((n) => bellB[n].bellCore.nums[0])))) {
      bloomBad.push(`bellflower 花心露出异常 ${JSON.stringify(DETAIL_KEYS.bellflower.map((n) => [n, bellB[n].bellCore.display, bellB[n].bellCore.nums.slice(0, 1)]))}`);
    }

    // 郁金香
    const tulB = detailMap('tulip');
    const tw = tulB[30] ? tulB[30].whorlAttrs : [];
    if (tw.filter((x) => x === 'outer').length !== 2 || tw.filter((x) => x === 'inner').length !== 2) {
      bloomBad.push(`tulip whorl 标记异常 ${JSON.stringify(tw)}`);
    }
    const tl = (d, k) => {
      const v = nums(d.tulip[k]);
      return { x: v[0], y: v[1], rot: v[2], sx: v[3], sy: v[4] };
    };
    const t22 = {}; const t23 = {}; const t25 = {}; const t30 = {};
    for (const k of ['left', 'right', 'back', 'center']) {
      t22[k] = tl(tulB[22], k); t23[k] = tl(tulB[23], k); t25[k] = tl(tulB[25], k); t30[k] = tl(tulB[30], k);
    }
    if (!(DETAIL_KEYS.tulip.every((n) => tulB[n].flowerDisplay !== 'none')
      && Math.abs(t22.left.rot) < 0.5 && Math.abs(t22.right.rot) < 0.5
      && Math.abs(t22.left.sx - 0.80) < 0.01
      && Math.abs(t22.back.y - 6.2) < 0.01 && Math.abs(t22.center.y - 6.0) < 0.01
      && Math.abs(t22.back.sx - 0.848) < 0.01 && Math.abs(t22.center.sx - 0.738) < 0.01
      && Math.abs(t23.left.rot) > 1.5 && Math.abs(t23.right.rot) > 1.5
      && t23.left.sx > t22.left.sx + 0.02
      && Math.abs(t23.back.y - 6.2) < 0.01 && Math.abs(t23.center.y - 6.0) < 0.01
      && Math.abs(t23.back.sx - 0.848) < 0.01 && Math.abs(t23.center.sx - 0.738) < 0.01
      && Math.abs(t25.left.rot) > Math.abs(t23.left.rot) + 2
      && t25.back.y > 4.5 && t25.back.y < 5.6 && t25.center.y > 4.5 && t25.center.y < 5.6
      && t30.back.y < t25.back.y && t30.back.y < 4.01
      && Math.abs(t30.left.x + 1.0) < 0.01 && Math.abs(t30.right.x - 1.0) < 0.01
      && Math.abs(t30.left.sx - 1.0) < 0.01 && Math.abs(t30.back.sx - 1.09) < 0.015
      && Math.abs(t30.center.sx - 0.98) < 0.01)) {
      bloomBad.push(`tulip 杯形错峰异常 22=${JSON.stringify(t22)} 23=${JSON.stringify(t23)} 25=${JSON.stringify(t25)} 30=${JSON.stringify(t30)}`);
    }
    check(
      '写实分层开瓣：玫瑰 14 瓣（外5/中5/内4）+ 百合 6 瓣外轮略先内轮略后 + 向日葵总苞松开/外14内12射线/花盘连续长大 + 桔梗 5 瓣收拢星形翻开 + 郁金香杯形外瓣先倾内瓣随后；固定周向角恒等于 data-angle、外层先内层后错峰、花苞壳/花萼/气球苞/花蕊/花心实体 display 交接且全程实色',
      bloomBad.length === 0, bloomBad.slice(0, 10).join('; '));
  }

  console.log('=== ④ 现有 5 种叶形 DOM 分化与叶片五层稳定钩子 ===');
  {
    const profOf = (sid, n) => (obs.existing[sid] || {})[n]?.prof;
    const layerOk = (o) => (
      o.layerBad.length === 0 && o.leafHostCount > 0
      && o.lightFill === 'url(#bl-leafHiG)' && o.lightStroke === null
      && o.midFill === 'none' && (o.midD.match(/Q/g) || []).length === 1
      && o.hasOldVein === false
    );
    const prBad = [];
    const r5 = profOf('rose', 5); const r16 = profOf('rose', 16); const r23 = profOf('rose', 23);
    if (!(r16.leafletCount === 15 && r16.leafClass.includes('bl-leaflet--rose')
      && r16.thorns === 4 && r16.thornsShown === 3
      && r16.hasCotyl && r16.hasTip && !r16.hasSpear
      && r5.cotylDisplay === 'inline' && r5.tipDisplay !== 'none' && r5.flowerDisplay === 'none'
      && r16.cotylDisplay === 'inline' && r16.tipDisplay === 'none' && r16.flowerDisplay !== 'none'
      && r23.cotylDisplay === 'inline' && r23.tipDisplay === 'none' && r23.flowerDisplay !== 'none'
      && r16.layerBad.length === 0 && r16.leafHostCount === 15
      && r16.lightFill === 'url(#bl-leafHiG)' && r16.lightStroke === null
      && r16.midFill === 'none' && (r16.midD.match(/Q/g) || []).length === 1 && r16.hasOldVein === false)) {
      prBad.push(`rose5=${JSON.stringify(r5)} rose16=${JSON.stringify(r16)} rose23=${JSON.stringify(r23)}`);
    }
    for (const sid of ['tulip', 'lily']) {
      const o5 = profOf(sid, 5); const o15 = profOf(sid, 15); const o16 = profOf(sid, 16); const o23 = profOf(sid, 23);
      const expNodes = { tulip: 3, lily: 8 }[sid];
      const expPaths = { tulip: 6, lily: 5 }[sid];
      if (!(!o16.hasCotyl && o16.hasSpear && !o16.hasTip
        && ('bl-leaf bl-leaf--' + sid) === o16.leafClass
        && o16.leafCount === expNodes && JSON.stringify(o16.leafPathCounts) === JSON.stringify([expPaths])
        && o16.petioleNodes === expNodes
        && o5.spearDisplay === 'inline' && o5.flowerDisplay === 'none'
        && o15.spearDisplay === 'inline' && o15.flowerDisplay === 'none'
        && o16.spearDisplay === 'none' && o16.flowerDisplay !== 'none'
        && o23.spearDisplay === 'none' && o23.flowerDisplay !== 'none'
        && layerOk(o16)
        && (sid !== 'tulip' || o16.petiolePaths === 0)
        && (sid !== 'lily' || o16.petiolePaths === expNodes * 2))) {
        prBad.push(`${sid}5=${JSON.stringify(o5)} ${sid}15=${JSON.stringify(o15)} ${sid}16=${JSON.stringify(o16)} ${sid}23=${JSON.stringify(o23)}`);
      }
    }
    for (const [sid, nodes] of [['sunflower', 5], ['bellflower', 7]]) {
      const o5 = profOf(sid, 5); const o15 = profOf(sid, 15); const o16 = profOf(sid, 16); const o23 = profOf(sid, 23);
      if (!(o16.hasCotyl && o16.hasTip && !o16.hasSpear
        && ('bl-leaf bl-leaf--' + sid) === o16.leafClass
        && o16.leafCount === nodes && JSON.stringify(o16.leafPathCounts) === JSON.stringify([5])
        && o16.petioleNodes === nodes && o16.petiolePaths === nodes * 2
        && o5.cotylDisplay === 'inline' && o5.tipDisplay !== 'none' && o5.flowerDisplay === 'none'
        && o15.cotylDisplay === 'inline' && o15.tipDisplay !== 'none' && o15.flowerDisplay === 'none'
        && o16.cotylDisplay === 'inline' && o16.tipDisplay === 'none' && o16.flowerDisplay !== 'none'
        && o23.cotylDisplay === 'inline' && o23.tipDisplay === 'none' && o23.flowerDisplay !== 'none'
        && layerOk(o16))) {
        prBad.push(`${sid}5=${JSON.stringify(o5)} ${sid}15=${JSON.stringify(o15)} ${sid}16=${JSON.stringify(o16)} ${sid}23=${JSON.stringify(o23)}`);
      }
    }
    const shapeSets = {};
    for (const sid of EXISTING_SPECIES) shapeSets[sid] = JSON.stringify([...new Set(profOf(sid, 16).leafShapeDs)].sort());
    check(
      '现有 5 种叶形 DOM 分化与叶片五层稳定钩子：玫瑰羽状复叶 5 节×3 小叶+4 刺/郁金香宽带抱茎叶 3 叶 6 路径+无叶柄/百合螺旋细长叶 8 叶/向日葵互生 5 叶/桔梗近对生 7 叶 逐项断言；每片叶 outline/base/lo/light/midrib 各一、light 无描边 url(#bl-leafHiG)、midrib 单条曲线且 fill=none、无旧 gloss/veins；单/双子叶出芽分离且顶芽/卷叶尖 5→15 贴茎顶、16 花苞实体接手、双子叶两片子叶永久保留',
      prBad.length === 0 && new Set(Object.values(shapeSets)).size === 5,
      prBad.slice(0, 4).join('; ') + ' shapes=' + JSON.stringify(Object.fromEntries(Object.entries(shapeSets).map(([k, v]) => [k, JSON.parse(v).length]))));
  }

  check('探针 host 全部清理（无残留 .bloom-stage / #bl-flower）', obs.afterDispose === 0, `afterDispose=${obs.afterDispose}`);
  const cleanErrors = pageErrors.filter((e) => !/favicon/i.test(e));
  check('页面加载/执行零 pageerror', cleanErrors.length === 0, cleanErrors.slice(0, 3).join(' | '));
  if (!guard.assertClean()) {
    failed++;
    failures.push('只读守卫拦截了写请求');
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

console.log(`\n== 花房视觉探针组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
