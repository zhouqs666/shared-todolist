#!/usr/bin/env node
/**
 * 花房 FX 通道 / 花谱赏花 / 土屑一次性特效 / empty_pool 兜底 + 测试重置 / 未盛开剪影 /
 * 养分 1→30 全量逐档 sweep 组件测试（夜间 E2E 分层 P1 后续轮，PR 门禁 Node 回归）。
 *
 * 背景：
 *   夜间 test_bloom_stage.py §13 的测试包真实动效通道（保留 html.e2e-stable 仅开 FX）、
 *   水滴/花肥 Canvas FX inventory 与顶栏/进度同步、赏花自动播放与重播、土屑一次性特效、
 *   empty_pool 兜底，以及 §14 的测试重置 DOM、未盛开剪影 4 档与 30 档逐档画面指标/连续性/
 *   分段演进，均为 public/js/bloom.js + bloom-canvas-fx.js + style.css 的确定性组件行为。
 *   本文件通过 scripts/bloom_harness.mjs 静态台架加载真实产品模块与 style.css，仅把数据层
 *   db.js / supabase.js 替换为内存 stub（零网络、零数据库、零登录，挂 guardReadOnly），
 *   用 Playwright page.clock 假时钟推进弹簧/赏花/土屑，断言与 E2E 同口径：
 *     · FX 通道（fxOff=false）：e2e-stable 下 motion/rAF 风动；白名单 CSS 过渡（stage/copy/
 *       progressFill/book/seedbag breathe）与非白名单静止；水滴 15→16 跨阶段 Canvas FX
 *       inventory（drop/splash/ripple/glow、锚点、画布尺寸与覆盖属性）、g 多帧单调弹簧
 *       0.65–1.15s、文案/进度/顶栏同步且无叠化；同阶段 16→17 水滴无 glow；花肥 17→20
 *       金色主粒+6 金粒+2 金环+6 星点、弹簧 0.95–1.55s；20→23 跨阶段 glow/开瓣壳实色；
 *       花谱 30 张已盛开卡；赏花自动播放（多帧→1.000）与「再看一次盛开」两次重播+轻摆；
 *       土屑 4 块实色短弧上升/旋转/落回/缩没/约 1.2–1.5s 隐藏（4→5 跨阈值）、刷新与高养分
 *       重开不重复；empty_pool 直接落 done 不播摇袋/开袋/落土；
 *     · 降级通道（fxOff=true）：测试重置按钮/hint/stub 落库映射；未盛开剪影 1→seed /
 *       8→sprout / 22→bud / 30→bud；真实点击水滴 30 次逐档核对文案/进度条（文本、aria、
 *       填充比例）/顶栏形态/画面指标（种子、裂缝、茎、顶芽、子叶、花头、花苞壳、花心、
 *       光尘）；0→30 连续性无死区；分段演进（裂缝/土隆/顶芽/种壳/子叶/茎/花/光尘/外瓣/
 *       花心/镜头）；30 养分光尘定型可复现；终点 30/30 与主按钮；再次重置可反复。
 *   E2E 仍保留：真实库重置与 ledger 幂等、种子袋真实抽中与 FX 演出、入谱落库、
 *   双账号 Realtime 与花礼全链路（§14 后半、§15）。
 *
 * 用法：node scripts/test_bloom_fx_sweep_component.mjs
 */
import {
  startBloomHarness, openStage, closeStage, refreshBloom, openBook, closeBook,
  closeShowcase, installViewObserver, viewLog, resetHints, hints,
  stageSnap, viewSnap, entrySnap, sweepMetrics,
} from './bloom_harness.mjs';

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
const fmt = (v) => { try { return typeof v === 'string' ? v : JSON.stringify(v); } catch (_e) { return String(v); } };

const SPECIES_ORDER = [
  'rose', 'tulip', 'lily', 'sunflower', 'bellflower',
  'cherry_blossom', 'peony', 'hydrangea', 'carnation', 'daisy',
  'lavender', 'lily_of_the_valley', 'hyacinth', 'iris', 'calla_lily',
  'camellia', 'gardenia', 'jasmine', 'peach_blossom', 'plum_blossom',
  'osmanthus', 'kapok', 'poppy', 'cosmos', 'dahlia',
  'pansy', 'forget_me_not', 'baby_breath', 'hibiscus', 'violet',
];
const STAGE_LABELS = { seed: '种子', sprout: '幼苗', bud: '花苞', bloom: '盛放' };
const STAGE_COPY = [
  '埋在土里，还没醒',
  '顶出土了，先伸出两片子叶探探',
  '真叶一片片舒开，子叶守在茎基',
  '枝头结出小花苞，还紧紧地合着',
  '花瓣慢慢舒开，就快开好了',
  '开得正好，就今天',
];
const STAGE_BY_N = [0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5];
const ENTRY_BY_N = [
  ...Array(5).fill('seed'),
  ...Array(11).fill('sprout'),
  ...Array(11).fill('bud'),
  ...Array(4).fill('bloom'),
];
const expectedAria = (stage) => `你们的花：玫瑰 · ${STAGE_LABELS[stage]}`;
const strictInc = (vals, eps = 1e-9) => vals.every((v, i) => i === 0 || v > vals[i - 1] + eps);
const strictDec = (vals, eps = 1e-9) => vals.every((v, i) => i === 0 || v < vals[i - 1] - eps);
function fillPctStyleOk(style, n) {
  const got = parseFloat(String(style || '').trim().replace(/%$/, ''));
  if (!Number.isFinite(got)) return false;
  return Math.abs(got - Math.min(1, n / 30) * 100) <= 0.05;
}

/* ---------------- 假时钟/观察器辅助 ---------------- */

async function advanceStage(page, pred, opts = {}) {
  const { step = 32, maxMs = 3000 } = opts;
  let elapsed = 0;
  let snap = await page.evaluate(stageSnap);
  while (elapsed < maxMs) {
    if (snap && pred(snap)) return snap;
    await page.clock.runFor(step);
    elapsed += step;
    snap = await page.evaluate(stageSnap);
  }
  return (snap && pred(snap)) ? snap : false;
}

async function ensureG(page, target, opts = {}) {
  const { step = 100, maxMs = 2000 } = opts;
  let elapsed = 0;
  let snap = await page.evaluate(stageSnap);
  while (snap && snap.g !== target && elapsed < maxMs) {
    await page.clock.runFor(step);
    elapsed += step;
    snap = await page.evaluate(stageSnap);
  }
  return snap;
}

async function waitView(page, pred, opts = {}) {
  const { step = 40, maxMs = 1500 } = opts;
  let elapsed = 0;
  let v = await page.evaluate(viewSnap);
  while (elapsed < maxMs) {
    if (v && pred(v)) return v;
    await page.clock.runFor(step);
    elapsed += step;
    v = await page.evaluate(viewSnap);
  }
  return (v && pred(v)) ? v : false;
}

async function waitHintFake(page, text, opts = {}) {
  const { step = 32, maxMs = 1500 } = opts;
  let elapsed = 0;
  while (elapsed < maxMs) {
    if ((await hints(page)).includes(text)) return true;
    await page.clock.runFor(step);
    elapsed += step;
  }
  return (await hints(page)).includes(text);
}

async function resetFxLog(page) {
  await page.evaluate(() => {
    window.__fxLog = [];
    const fx = window.__bloomCanvasFx;
    if (fx && typeof fx.resetFxLog === 'function') fx.resetFxLog();
  });
}

async function fxLog(page) {
  return page.evaluate(() => {
    const fx = window.__bloomCanvasFx;
    const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
    const log = d && d.fx && Array.isArray(d.fx.log) ? d.fx.log : [];
    return log.map((k) => 'bloom-fx--' + k);
  });
}

async function installGObserver(page) {
  await page.evaluate(() => {
    const stage = document.querySelector('.bloom-stage');
    window.__gLog = [];
    if (window.__gObs) window.__gObs.disconnect();
    window.__gObs = new MutationObserver(() => {
      const v = stage.dataset.g || '';
      const log = window.__gLog;
      if (!log.length || log[log.length - 1] !== v) log.push(v);
    });
    window.__gObs.observe(stage, { attributes: true, attributeFilter: ['data-g'] });
  });
}

async function installGTimer(page) {
  await page.evaluate(() => {
    const stage = document.querySelector('.bloom-stage');
    window.__gTimes = [];
    if (!stage) return;
    const push = () => window.__gTimes.push([performance.now(), stage.dataset.g || '']);
    push();
    if (window.__gTimeObs) window.__gTimeObs.disconnect();
    window.__gTimeObs = new MutationObserver(push);
    window.__gTimeObs.observe(stage, { attributes: true, attributeFilter: ['data-g'] });
  });
}

const getGLog = (page) => page.evaluate(() => (window.__gLog || []).slice());
const getGTimes = (page) => page.evaluate(() => (window.__gTimes || []).slice());
function springDuration(times) {
  if (!times || times.length < 3) return [null, (times || []).length];
  return [(times[times.length - 1][0] - times[1][0]) / 1000, times.length];
}

async function installFlowObserver(page) {
  await page.evaluate(() => {
    const stage = document.querySelector('.bloom-stage');
    window.__flowLog = [];
    if (!stage) return;
    if (window.__flowObs) window.__flowObs.disconnect();
    const snapFlow = () => {
      const st = document.querySelector('.bloom-stage');
      if (!st) return null;
      const fly = st.querySelector('[data-role="flycard"]');
      const note = st.querySelector('[data-role="archiveNote"]');
      const reveal = st.querySelector('[data-role="seedReveal"]');
      const seedfly = st.querySelector('.bloom-stage__seedflight');
      const book = st.querySelector('.bloom-stage__book');
      const bagBtn = st.querySelector('.bloom-stage__seedbag-btn');
      const visible = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none';
      const bookHit = !!(book && book.classList.contains('bloom-stage__book--hit'));
      return {
        archiveState: st.dataset.archiveState || 'idle',
        seedbagDraw: st.dataset.seedbagDraw || 'idle',
        flycard: !!fly,
        flycardOpacity: fly ? parseFloat(getComputedStyle(fly).opacity) : null,
        bookHit,
        bookHitAnim: bookHit ? getComputedStyle(book).animationName : '',
        noteVisible: visible(note),
        noteAnim: visible(note) ? getComputedStyle(note).animationName : '',
        stamp: !!(note && note.querySelector('[data-role="noteStamp"]')),
        revealVisible: visible(reveal),
        seedfly: !!seedfly,
        seedflyOpacity: seedfly ? parseFloat(getComputedStyle(seedfly).opacity) : null,
        bagShaking: !!(bagBtn && bagBtn.classList.contains('is-shaking')),
        bagOpening: !!(bagBtn && bagBtn.classList.contains('is-opening')),
      };
    };
    let last = '';
    const tick = () => {
      const s = snapFlow();
      if (!s) return;
      const key = JSON.stringify(s);
      if (key === last) return;
      last = key;
      window.__flowLog.push({ t: Math.round(performance.now()), ...s });
    };
    window.__flowObs = new MutationObserver(tick);
    window.__flowObs.observe(stage, {
      attributes: true, subtree: true, childList: true,
      attributeFilter: ['class', 'hidden', 'data-archive-state', 'data-seedbag-draw', 'style', 'data-role'],
    });
    tick();
  });
}
const getFlowLog = (page) => page.evaluate(() => (window.__flowLog || []).slice());

const CRUMB_SAMPLER_JS = `(maxMs) => {
  window.__crumbSamples = [];
  window.__crumbRun = true;
  window.__crumbSeen = false;
  const t0 = performance.now();
  const tick = () => {
    const now = performance.now();
    const pw = document.querySelector('#bl-plantWrap');
    const pm = (pw && (pw.getAttribute('transform') || '').match(/-?\\d+(?:\\.\\d+)?/g)) || [];
    const gScale = pm.length >= 3 ? +pm[2] : 0;
    const gs = [...document.querySelectorAll('#bl-crumbs .bl-crumb')];
    const row = { t: Math.round(now - t0), g: gScale, c: [] };
    let any = false;
    for (const el of gs) {
      const d = el.getAttribute('display') || '';
      const tr = el.getAttribute('transform') || '';
      const m = tr.match(/-?\\d+(?:\\.\\d+)?/g) || [];
      const p = el.querySelector('path');
      if (d !== 'none') any = true;
      row.c.push({
        d,
        x: m.length > 0 ? +m[0] : null, y: m.length > 1 ? +m[1] : null,
        rot: m.length > 2 ? +m[2] : null, sc: m.length > 3 ? +m[3] : null,
        op: el.getAttribute('opacity'), pop: p ? p.getAttribute('opacity') : null,
        fill: p ? (p.getAttribute('fill') || '') : '',
      });
    }
    row.any = any;
    if (any) window.__crumbSeen = true;
    window.__crumbSamples.push(row);
    const elapsed = now - t0;
    if (elapsed > maxMs || (window.__crumbSeen && !any && elapsed > 250)) {
      window.__crumbRun = false;
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}`;

async function startCrumbSampler(page, maxMs) {
  await page.evaluate(`(${CRUMB_SAMPLER_JS})(${Number(maxMs)})`);
}

async function runCrumbSampler(page, maxMs, clickWater) {
  await startCrumbSampler(page, maxMs);
  if (clickWater) await page.locator('.bloom-stage__resbtn[data-res="water"]').click();
  let ended = false;
  const maxSteps = Math.ceil((maxMs + 1200) / 16);
  for (let i = 0; i < maxSteps; i++) {
    await page.clock.runFor(16);
    if (!(await page.evaluate(() => window.__crumbRun))) { ended = true; break; }
  }
  return {
    ended,
    samples: await page.evaluate(() => window.__crumbSamples.slice()),
  };
}

async function stageAndMetrics(page) {
  const expr = `(() => {
    const snapFn = ${stageSnap.toString()};
    const metricsFn = ${sweepMetrics.toString()};
    return { snap: snapFn(), metrics: metricsFn() };
  })()`;
  return page.evaluate(expr);
}

const h = await startBloomHarness();
try {
  /* ================= A. FX 通道（e2e-stable + 移除 __e2e_fx_off） ================= */
  const page = await h.newPage({ fxOff: false });
  await page.evaluate(() => {
    window.__bloomStub.state.nutrients = 15;
    window.__bloomStub.wallet = { water: 3, fertilizer: 3 };
  });
  await refreshBloom(page);
  await page.evaluate(() => {
    const art = document.getElementById('bloomEntryArt');
    window.__entryLayerMax = 0;
    if (window.__entryObs) window.__entryObs.disconnect();
    window.__entryObs = new MutationObserver(() => {
      const n = art.querySelectorAll('.bloom-entry__layer').length;
      if (n > window.__entryLayerMax) window.__entryLayerMax = n;
    });
    window.__entryObs.observe(art, { childList: true, subtree: true, attributes: true });
  });
  await openStage(page);
  await page.clock.runFor(100);

  const teEnv = await page.evaluate(() => ({
    stable: document.documentElement.classList.contains('e2e-stable'),
    fxOff: localStorage.getItem('__e2e_fx_off'),
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    stageShown: !!document.querySelector('.bloom-stage.bloom-stage--show'),
  }));
  const teSt0 = await page.evaluate(stageSnap);
  check(
    '测试包真实前置：html.e2e-stable 仍在（测试包固有），__e2e_fx_off 已移除，非 reduced-motion；花房打开且 g=0.500、motion',
    teEnv.stable === true && teEnv.fxOff === null && teEnv.reduced === false
      && teEnv.stageShown === true && teSt0 && teSt0.motion === true && teSt0.g === '0.500',
    fmt({ env: teEnv, g: teSt0 && teSt0.g, motion: teSt0 && teSt0.motion }),
  );

  const tw1 = await page.evaluate(() => document.querySelector('#bl-stemFill').getAttribute('d'));
  await page.clock.runFor(350);
  const tw2 = await page.evaluate(() => document.querySelector('#bl-stemFill').getAttribute('d'));
  check(
    'e2e-stable 下花房仍挂 bloom-stage--motion、rAF 风动在跑（茎路径两次采样不同）',
    teSt0.motion === true && tw1 !== null && tw2 !== null && tw1 !== tw2,
    fmt({ motion: teSt0.motion, a: String(tw1).slice(0, 40), b: String(tw2).slice(0, 40) }),
  );

  const teCss = await page.evaluate(() => {
    const cs = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return { missing: true };
      const s = getComputedStyle(el);
      return {
        anim: s.animationName,
        dur: s.animationDuration,
        count: s.animationIterationCount,
        transProp: s.transitionProperty,
        transDur: s.transitionDuration,
      };
    };
    return {
      stage: cs('.bloom-stage'),
      copy: cs('.bloom-stage__copy span'),
      progressFill: cs('.bloom-stage__progress-fill'),
      seedbagBag: cs('.bloom-seedbag__bag'),
      seedbagMouth: cs('.bloom-seedbag__mouth'),
      note: cs('.bloom-stage__note'),
      reveal: cs('.bloom-stage__reveal'),
      book: cs('.bloom-book'),
      entry: cs('#bloomEntry'),
      entryArt: cs('#bloomEntryArt'),
      switcher: cs('.bloom-stage__testreset'),
    };
  });
  check(
    '测试包白名单过渡已放行（stage opacity 0.22s / copy opacity 0.4s / 进度条 width 0.32s / 花谱 opacity 0.2s）',
    teCss.stage.transProp === 'opacity' && teCss.stage.transDur === '0.22s'
      && teCss.copy.transProp === 'opacity' && teCss.copy.transDur === '0.4s'
      && teCss.progressFill.transProp === 'width' && teCss.progressFill.transDur === '0.32s'
      && teCss.book.transProp === 'opacity' && teCss.book.transDur === '0.2s',
    fmt({ stage: teCss.stage, copy: teCss.copy, progressFill: teCss.progressFill, book: teCss.book }),
  );
  check(
    '白名单种子袋呼吸动画生效（bloom-seedbag-breathe 3.4s infinite）；顶栏常驻动画、花笺/揭晓/测试重置仍静止（Appium idle 前提不变）',
    teCss.seedbagBag.anim === 'bloom-seedbag-breathe'
      && teCss.seedbagBag.dur === '3.4s' && teCss.seedbagBag.count === 'infinite'
      && teCss.entry.anim === 'none' && teCss.entryArt.anim === 'none'
      && teCss.note.anim === 'none' && teCss.reveal.anim === 'none'
      && teCss.switcher.anim === 'none',
    fmt({ seedbagBag: teCss.seedbagBag, entry: teCss.entry, entryArt: teCss.entryArt, note: teCss.note, reveal: teCss.reveal, switcher: teCss.switcher }),
  );

  /* ---- 浇 1 滴（15→16，跨文案阶段 2→3 + 顶栏幼苗→花苞） ---- */
  await installGObserver(page);
  await installGTimer(page);
  await page.locator('.bloom-stage__resbtn[data-res="water"]').click();
  await page.clock.runFor(400);
  const liveWater = await page.evaluate(() => {
    const fx = window.__bloomCanvasFx;
    const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
    const k = (d && d.fx && d.fx.activeKinds) || {};
    const cv = document.querySelector('.bloom-fx-canvas');
    let px = 0;
    if (cv) {
      try {
        const data = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 8) { px += 1; if (px > 20) break; }
      } catch (_e) { /* ignore */ }
    }
    return { active: k, px };
  });
  const fxCss = await page.evaluate(() => {
    const fx = window.__bloomCanvasFx;
    const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
    const feed = d && d.fx ? d.fx.lastFeed : null;
    const cv = document.querySelector('.bloom-fx-canvas');
    const stage = document.querySelector('.bloom-stage');
    if (!cv || !stage) return null;
    const cr = cv.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const s = getComputedStyle(cv);
    return {
      feed,
      canvas: {
        parentSigned: cv.parentElement === stage,
        w: cv.width, h: cv.height,
        cssW: Math.round(cr.width), cssH: Math.round(cr.height),
        stageW: Math.round(sr.width), stageH: Math.round(sr.height),
        dpr: Math.min(2.5, window.devicePixelRatio || 1),
        pos: s.position, z: s.zIndex, pe: s.pointerEvents, display: s.display,
        aria: cv.getAttribute('aria-hidden') || '',
      },
    };
  });
  const fc = (fxCss || {}).feed || {};
  const fcItems = fc.items || [];
  const fcDrop = fcItems.find((it) => it.kind === 'drop');
  const fcRipple = fcItems.find((it) => it.kind === 'ripple');
  const fcSoil = ((fc.anchors || {}).soil) || {};
  const fcCv = (fxCss || {}).canvas || {};
  const liveWaterOk = (liveWater.active.drop || 0) >= 1 && (liveWater.active.ripple || 0) >= 1 && liveWater.px > 20;
  check(
    '水滴在 Canvas FX 池真实绘制（drop 0.62s + ripple 0.76s 延迟 0.35s 涟漪 23×7，锚点=舞台内真实土壤坐标）；Canvas 覆盖舞台（absolute z3、pointer-events none、aria-hidden、像素尺寸=舞台×DPR）',
    liveWaterOk && fxCss !== null && fc.kind === 'water'
      && fcDrop && fcDrop.dur === 620
      && fcRipple && fcRipple.delay === 350 && fcRipple.dur === 760
      && fcRipple.rx === 23 && fcRipple.ry === 7
      && Math.abs(fcDrop.x - fcSoil.x) <= 1
      && Math.abs(fcDrop.y - fcSoil.y) <= 1
      && fcSoil.x >= 16 && fcSoil.x <= fcCv.stageW - 16
      && fcSoil.y >= 24 && fcSoil.y <= fcCv.stageH - 24
      && fcCv.parentSigned === true
      && Math.abs(fcCv.w - fcCv.stageW * fcCv.dpr) <= 1
      && Math.abs(fcCv.h - fcCv.stageH * fcCv.dpr) <= 1
      && Math.abs(fcCv.cssW - fcCv.stageW) <= 1
      && Math.abs(fcCv.cssH - fcCv.stageH) <= 1
      && fcCv.pos === 'absolute' && fcCv.z === '3'
      && fcCv.pe === 'none' && fcCv.display === 'block'
      && fcCv.aria === 'true',
    fmt({ liveWaterOk, liveWater, feed: fc, canvas: fcCv }),
  );

  const teFx16 = await fxLog(page);
  await page.clock.runFor(1800);
  const teSt16 = await ensureG(page, '0.533');
  const teEn16 = await page.evaluate(entrySnap);
  const teGl16 = await getGLog(page);
  const teNums16 = teGl16.map((v) => parseFloat(v));
  const teMono16 = teNums16.every((v, i) => i === 0 || v >= teNums16[i - 1] - 1e-9);
  const [spring1, n1] = springDuration(await getGTimes(page));
  const state16 = await page.evaluate(() => window.__bloomStub.snapshot());
  const entryLayerMax = await page.evaluate(() => window.__entryLayerMax || 0);
  check(
    '浇灌有平滑中间帧（g_log 多值且单调）、跨阶段出 glow、文案/进度同步、顶栏直接换形态不做叠化',
    teGl16.length >= 3 && teGl16[teGl16.length - 1] === '0.533' && teMono16
      && teFx16.includes('bloom-fx--glow') && teSt16.copy === STAGE_COPY[3]
      && teSt16.progressLabel === '养分 16 / 30' && teSt16.progressNow === '16'
      && teEn16 && teEn16.stage === 'bud' && teEn16.layers === 0 && entryLayerMax === 0
      && state16.state.nutrients === 16 && state16.wallet.water === 2,
    fmt({ gLog: teGl16.slice(0, 10), fx: teFx16.slice(0, 12), copy: teSt16.copy, entry: teEn16, layerMax: entryLayerMax, state: state16.state, wallet: state16.wallet }),
  );
  check(
    '浇水 +1 自适应弹簧过渡约 0.8–1.0s（实测 0.65–1.15s 窗口、采样充足）',
    spring1 !== null && spring1 >= 0.65 && spring1 <= 1.15 && n1 >= 6,
    fmt({ spring: spring1, samples: n1 }),
  );

  /* ---- 同一阶段再浇 1 滴（16→17）：无阶段变化也要有轻量水滴动效（且无 glow） ---- */
  await resetFxLog(page);
  await page.locator('.bloom-stage__resbtn[data-res="water"]').click();
  await page.clock.runFor(1900);
  const teSt17 = await ensureG(page, '0.567');
  const teFx17 = await fxLog(page);
  const state17 = await page.evaluate(() => window.__bloomStub.snapshot());
  check(
    '花没有跨阶段（16→17）也有 drop/ripple 轻量动效、无 glow，进度即时 17/30',
    teFx17.includes('bloom-fx--drop') && teFx17.includes('bloom-fx--ripple') && !teFx17.includes('bloom-fx--glow')
      && teSt17.copy === STAGE_COPY[3] && teSt17.progressLabel === '养分 17 / 30'
      && teSt17.progressNow === '17' && teSt17.motion === true
      && state17.state.nutrients === 17 && state17.wallet.water === 1,
    fmt({ fx: teFx17.slice(0, 10), copy: teSt17.copy, p: teSt17.progressLabel, state: state17.state }),
  );

  /* ---- 花肥 17→20（同阶段）：金色主颗粒 + 6 金粒 + 2 金环 + 6 星点，无 glow；+3 弹簧约 1.1–1.3s ---- */
  await resetFxLog(page);
  await installGObserver(page);
  await installGTimer(page);
  await page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click();
  await page.clock.runFor(400);
  const liveFert = await page.evaluate(() => {
    const fx = window.__bloomCanvasFx;
    const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
    const k = (d && d.fx && d.fx.activeKinds) || {};
    const cv = document.querySelector('.bloom-fx-canvas');
    let px = 0;
    if (cv) {
      try {
        const data = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 8) { px += 1; if (px > 20) break; }
      } catch (_e) { /* ignore */ }
    }
    return { active: k, px };
  });
  const fertInfo = await page.evaluate(() => {
    const fx = window.__bloomCanvasFx;
    const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
    const feed = d && d.fx ? d.fx.lastFeed : null;
    const log = d && d.fx && Array.isArray(d.fx.log) ? d.fx.log.slice() : [];
    return { feed, log };
  });
  const fertFeed = fertInfo.feed || {};
  const fertItems = fertFeed.items || [];
  const fertSoil = ((fertFeed.anchors || {}).soil) || {};
  const fertLog = fertInfo.log || [];
  const fMain = fertItems.find((it) => it.kind === 'goldmain');
  const fGrains = fertItems.filter((it) => it.kind === 'grain');
  const fRings = fertItems.filter((it) => it.kind === 'goldring');
  const fSparks = fertItems.filter((it) => it.kind === 'spark');
  const fGlows = fertItems.filter((it) => it.kind === 'glow');
  const mainOk = fMain && fMain.dur === 760
    && Math.abs(fMain.x - fertSoil.x) <= 1.5 && Math.abs(fMain.y - (fertSoil.y - 1)) <= 1.5;
  const grainsOk = fGrains.length === 6
    && new Set(fGrains.map((g) => g.w)).size >= 4
    && new Set(fGrains.map((g) => g.delay)).size >= 4
    && new Set(fGrains.map((g) => `${g.srcX},${g.srcY}`)).size === 6
    && new Set(fGrains.map((g) => `${g.mx},${g.my}`)).size >= 4
    && fGrains.every((g) => g.srcY < -80 && Math.abs(g.srcX) > 10 && g.dur >= 780 && g.dur <= 850);
  const ringsOk = fRings.length === 2
    && fRings[0].rx !== fRings[1].rx && fRings[0].delay !== fRings[1].delay && fRings[0].dur !== fRings[1].dur;
  const sparksOk = fSparks.length === 6
    && new Set(fSparks.map((s) => s.dx)).size === 6
    && new Set(fSparks.map((s) => s.w)).size === 6
    && new Set(fSparks.map((s) => s.delay)).size === 6
    && fSparks.every((s) => Math.abs(s.x - fertSoil.x) <= 3.5);
  const countLog = (arr, key) => arr.filter((x) => x === key).length;
  check(
    '施肥 FX inventory＝1 颗金色主粒（0.76s，锚点=土壤）+ 6 颗金粒（大小/延迟/起点弧线各异，非横排）+ 2 个金环（大小/延迟/时长不同）+ 6 星点；同阶段无 glow',
    (liveFert.active.goldmain || 0) >= 1 && liveFert.px > 20
      && fertFeed.kind === 'fertilizer' && fertFeed.grew === false
      && fGlows.length === 0 && !fertLog.includes('glow')
      && mainOk && grainsOk && ringsOk && sparksOk
      && countLog(fertLog, 'goldmain') === 1 && countLog(fertLog, 'grain') === 6
      && countLog(fertLog, 'goldring') === 2 && countLog(fertLog, 'spark') === 6,
    fmt({ liveFert, feed: fertFeed, log: fertLog }),
  );
  await page.clock.runFor(1800);
  const teSt20 = await ensureG(page, '0.667');
  const teGl20 = await getGLog(page);
  const teNums20 = teGl20.map((v) => parseFloat(v));
  const teMono20 = teNums20.every((v, i) => i === 0 || v >= teNums20[i - 1] - 1e-9);
  const [spring3, n3] = springDuration(await getGTimes(page));
  const teFx20 = await fxLog(page);
  const state20 = await page.evaluate(() => window.__bloomStub.snapshot());
  check(
    '花肥 +3 自适应弹簧过渡约 1.1–1.3s（实测 0.95–1.55s 窗口、多帧单调）、同阶段无 glow',
    spring3 !== null && spring3 >= 0.95 && spring3 <= 1.55 && n3 >= 10 && teMono20
      && teGl20[teGl20.length - 1] === '0.667' && !teFx20.includes('bloom-fx--glow')
      && teSt20.progressLabel === '养分 20 / 30' && teSt20.progressNow === '20'
      && state20.state.nutrients === 20 && state20.wallet.fertilizer === 2,
    fmt({ spring: spring3, samples: n3, mono: teMono20, gLog: teGl20.slice(0, 8), fx: teFx20.slice(0, 8), p: teSt20.progressLabel }),
  );

  /* ---- 花肥 20→23 跨阶段（16–22 → 23–26 文案/开瓣）：金色主颗粒 + 跨阶段 glow 保留 ---- */
  await resetFxLog(page);
  await page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click();
  await page.clock.runFor(400);
  const crossFxEarly = await fxLog(page);
  await page.clock.runFor(1800);
  const teSt23 = await ensureG(page, '0.767');
  const crossFx = crossFxEarly.concat(await fxLog(page));
  const m23 = await page.evaluate(sweepMetrics);
  const state23 = await page.evaluate(() => window.__bloomStub.snapshot());
  check(
    '施肥 20→23 跨阶段保留花头 glow，金色主颗粒仍在，开瓣启动（花苞壳实色松开可见、无半透明残影、文案切「花瓣慢慢舒开」）',
    crossFx.includes('bloom-fx--goldmain') && crossFx.includes('bloom-fx--glow')
      && m23 && m23.shellDisplay === 'inline' && m23.shellOpacity === null && m23.solidOpacityBad.length === 0
      && m23.flowerDisplay !== 'none'
      && teSt23.copy === STAGE_COPY[4]
      && teSt23.progressLabel === '养分 23 / 30' && teSt23.progressNow === '23'
      && state23.state.nutrients === 23 && state23.wallet.fertilizer === 1,
    fmt({ fx: crossFx.slice(0, 20), shell: m23 && [m23.shellDisplay, m23.shellOpacity], copy: teSt23.copy, state: state23.state }),
  );

  /* ---- 花谱 30 张已盛开卡 + 赏花白名单过渡 + 自动播放/重播/轻摆 ---- */
  const speciesList = await page.evaluate(async () => {
    const m = await import('/js/bloom.js');
    return Object.keys(m.SPECIES);
  });
  await page.evaluate((species) => {
    window.__bloomStub.book = species.map((s) => ({
      species: s, status: 'bloomed', bloomCount: 1, firstBloomAt: '2026-04-01T00:00:00Z',
    }));
    window.__bloomStub.lockedCount = 0;
  }, speciesList);
  await refreshBloom(page);
  const bookTe = await openBook(page);
  const bloomedCards = (bookTe.cards || []).filter((c) => c.status === 'bloomed'
    && c.artBloom === true && c.statusText === '已盛开'
    && String(c.date).startsWith('盛开于 ') && c.goText === '赏花 ›'
    && c.pickExists === false);
  check(
    '花谱 30 张已盛开卡（彩色盛开图 + 已盛开 + 盛开于日期 + 常驻「赏花 ›」）',
    bookTe.open === true && speciesList.length === 30 && SPECIES_ORDER.every((sp) => speciesList.includes(sp))
      && bloomedCards.length === 30,
    fmt({ open: bookTe.open, species: speciesList.length, bloomed: bloomedCards.length, first: (bookTe.cards || [])[0] }),
  );

  await installViewObserver(page);
  await page.locator('.bloom-book__card[data-species="rose"] .bloom-book__art').click();
  const vTePlay = await waitView(page, (v) => v.shown === true && v.state === 'playing', { maxMs: 1500, step: 40 });
  const teViewCss = await page.evaluate(() => {
    const g = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const s = getComputedStyle(el);
      return { prop: s.transitionProperty, dur: s.transitionDuration, anim: s.animationName };
    };
    return { view: g('.bloom-view'), card: g('.bloom-view__card'), back: g('.bloom-book__back'), book: g('.bloom-book') };
  });
  check(
    '赏花弹层白名单过渡放行（.bloom-view opacity 0.2s / .bloom-view__card transform+opacity 0.28s,0.22s）；非白名单元素仍冻帧（transition none / animation none）',
    teViewCss.view && teViewCss.view.prop === 'opacity' && teViewCss.view.dur === '0.2s'
      && teViewCss.card && teViewCss.card.prop === 'transform, opacity'
      && teViewCss.card.dur === '0.28s, 0.22s'
      && teViewCss.book && teViewCss.book.prop === 'opacity' && teViewCss.book.dur === '0.2s'
      && teViewCss.back && teViewCss.back.prop === 'none' && teViewCss.back.anim === 'none',
    fmt(teViewCss),
  );
  const vAutoEnd = await waitView(page, (v) => v.state === 'bloom' && v.open === '1.000', { maxMs: 6500, step: 80 });
  const autoLog = await viewLog(page);
  const autoPlay = autoLog.filter((e) => e.state === 'playing');
  const autoOpens = autoPlay.map((e) => parseFloat(e.open));
  check(
    '赏花打开默认自动播一遍（花苞→多帧递增→盛开终态 1.000）；终态含玫瑰/花语/盛开于/不重叠/bv- 独立 id 无冲突',
    vTePlay && vTePlay.state === 'playing'
      && vAutoEnd && vAutoEnd.shown === true && vAutoEnd.species === 'rose' && vAutoEnd.name === '玫瑰'
      && vAutoEnd.lang === '花语 · 偏爱 · 爱' && String(vAutoEnd.date).startsWith('盛开于 ')
      && vAutoEnd.replayText === '再看一次盛开' && vAutoEnd.noOverlap === true && vAutoEnd.cardWithin === true
      && vAutoEnd.open === '1.000' && vAutoEnd.state === 'bloom'
      && vAutoEnd.nonBvIdCount === 0 && vAutoEnd.dupIdCount === 0
      && vAutoEnd.haloOpacity !== null && vAutoEnd.haloOpacity > 0.3
      && new Set(autoPlay.map((e) => e.open)).size >= 6
      && autoOpens.some((x) => x < 0.2) && autoOpens.some((x) => x > 0.3 && x < 0.95)
      && autoLog.length > 0 && autoLog[autoLog.length - 1].state === 'bloom' && autoLog[autoLog.length - 1].open === '1.000',
    fmt({ vPlay: vTePlay, vEnd: vAutoEnd, playFrames: autoPlay.length, opens: autoOpens.slice(0, 5), log: autoLog.slice(0, 4) }),
  );

  await installViewObserver(page);
  await page.locator('[data-role="viewReplay"]').click();
  const earlyV = await waitView(page, (v) => v.state === 'playing' && parseFloat(v.open || '1') < 0.5, { maxMs: 1500, step: 30 });
  const midV = await waitView(page, (v) => v.state === 'playing' && parseFloat(v.open) >= 0.25 && parseFloat(v.open) <= 0.98, { maxMs: 2500, step: 40 });
  const vReplayEnd = await waitView(page, (v) => v.state === 'bloom' && v.open === '1.000', { maxMs: 6500, step: 80 });
  const sway1 = (await page.evaluate(viewSnap)).headTransform;
  await page.clock.runFor(240);
  const sway2 = (await page.evaluate(viewSnap)).headTransform;
  const log1 = await viewLog(page);
  const play1 = log1.filter((e) => e.state === 'playing');
  const opens1 = play1.map((e) => parseFloat(e.open));
  check(
    '赏花「再看一次盛开」多帧重播（花苞 open<0.2 → 多帧递增 → 1.000；playing → bloom；轻摆/柔光在动）',
    earlyV && new Set(play1.map((e) => e.open)).size >= 6
      && opens1.some((v) => v < 0.2) && opens1.some((v) => v > 0.3 && v < 0.95)
      && log1.length > 0 && log1[0].state === 'bloom' && log1.some((e) => e.state === 'playing')
      && log1[log1.length - 1].state === 'bloom' && log1[log1.length - 1].open === '1.000'
      && midV && midV.shown === true && parseFloat(midV.open || '1') < 1.0
      && vReplayEnd && sway1 !== sway2,
    fmt({ playFrames: play1.length, opens: opens1.slice(0, 6), log1: log1.slice(0, 5), mid: midV && midV.open, sway1, sway2 }),
  );

  await installViewObserver(page);
  await page.locator('[data-role="viewReplay"]').click();
  const earlyV2 = await waitView(page, (v) => v.state === 'playing' && parseFloat(v.open || '1') < 0.5, { maxMs: 1500, step: 30 });
  const vReplayEnd2 = await waitView(page, (v) => v.state === 'bloom' && v.open === '1.000', { maxMs: 6500, step: 80 });
  const log2 = await viewLog(page);
  const play2 = log2.filter((e) => e.state === 'playing');
  check(
    '赏花「再看一次盛开」可反复播放（第二次仍多帧 playing → bloom → 1.000）',
    earlyV2 && new Set(play2.map((e) => e.open)).size >= 6
      && log2.length > 0 && log2[log2.length - 1].state === 'bloom' && log2[log2.length - 1].open === '1.000'
      && vReplayEnd2 !== false,
    fmt({ playFrames: play2.length, log2: log2.slice(0, 4) }),
  );

  await closeShowcase(page);
  await closeBook(page);

  /* ---- 土屑一次性特效（4→5 跨过破土阈值 n≈4.4） ---- */
  await page.evaluate(() => {
    const S = window.__bloomStub;
    S.state.nutrients = 4;
    S.state.phase = 'planted';
    S.state.species = 'rose';
    S.state.overflow = 0;
    S.wallet = { water: 3, fertilizer: 3 };
  });
  await refreshBloom(page);
  const stCrumbPre = await advanceStage(page, (s) => s.g === '0.133' && s.motion === true, { step: 64, maxMs: 5000 });
  const preCrumbs = await page.evaluate(() => [...document.querySelectorAll('#bl-crumbs .bl-crumb')].map((g) => {
    const p = g.querySelector('path');
    return {
      d: g.getAttribute('display') || '',
      tr: g.getAttribute('transform') || '',
      op: g.getAttribute('opacity'),
      pop: p ? p.getAttribute('opacity') : null,
    };
  }));
  check(
    '土屑前置：4 个 .bl-crumb 全部 display:none、无 opacity 属性（降级/静态/重绘不显示土屑）',
    !!stCrumbPre && preCrumbs.length === 4
      && preCrumbs.every((c) => c.d === 'none' && c.op === null && c.pop === null),
    fmt({ reached: !!stCrumbPre, preCrumbs }),
  );

  const crumbRun = await runCrumbSampler(page, 4600, true);
  const cs = crumbRun.samples;
  const crumbBad = [];
  const visRows = cs.filter((r) => r.any);
  if (cs.length < 10 || !visRows.length) {
    crumbBad.push(`无任何土屑可见帧 samples=${cs.length}`);
  } else {
    const maxSimul = Math.max(...cs.map((r) => r.c.filter((c) => c.d !== 'none').length));
    if (maxSimul !== 4) crumbBad.push('4 块土屑未同时可见');
    if (cs.some((r) => r.c.some((c) => c.op !== null || c.pop !== null))) {
      crumbBad.push('土屑带 opacity 属性（应全程实色）');
    }
    const visCells = cs.flatMap((r) => r.c.filter((c) => c.d !== 'none'));
    if (visCells.some((c) => c.fill === '' || c.fill === 'none' || c.fill.startsWith('url('))) {
      crumbBad.push('土屑填充非实色');
    }
    const Gc = visRows[0].g || 3.0;
    for (let i = 0; i < 4; i++) {
      const vs = cs.filter((r) => r.c[i] && r.c[i].d !== 'none');
      if (vs.length < 3) { crumbBad.push(`crumb${i} 可见帧过少 ${vs.length}`); continue; }
      const ys = vs.map((r) => r.c[i].y);
      const rots = vs.map((r) => r.c[i].rot);
      const scs = vs.map((r) => r.c[i].sc);
      const y0 = ys[0], ymin = Math.min(...ys), ylast = ys[ys.length - 1];
      const lift = y0 - ymin;
      const screenLift = lift * Gc;
      if (!(lift >= 3.2 && lift <= 5.6 && screenLift >= 10.0 && screenLift <= 17.0)) {
        crumbBad.push(`crumb${i} 上升幅度 local=${lift.toFixed(2)} screen=${screenLift.toFixed(2)}`);
      }
      const rotSpan = Math.max(...rots) - Math.min(...rots);
      if (!(rotSpan >= 5.0 && rotSpan <= 45.5)) {
        crumbBad.push(`crumb${i} 旋转 ${rotSpan.toFixed(1)}° 应 >0 且 ≤45°`);
      }
      if (!(ylast - y0 >= 1.2 && Math.max(...ys) - ymin >= 2.5)) {
        crumbBad.push(`crumb${i} 未落回贴土面 y0=${y0} ymin=${ymin} ylast=${ylast} max=${Math.max(...ys)}`);
      }
      if (!(Math.max(...scs) >= 0.95 && Math.max(...scs) <= 1.001 && scs[scs.length - 1] <= 0.2)) {
        crumbBad.push(`crumb${i} 缩放应 1→0 缩没 max=${Math.max(...scs)} last=${scs[scs.length - 1]}`);
      }
    }
    const visDur = (visRows[visRows.length - 1].t - visRows[0].t) / 1000;
    if (!(visDur >= 1.1 && visDur <= 1.5)) crumbBad.push(`土屑总时长应约 1.2–1.5s 实测 ${visDur.toFixed(2)}s`);
    const lastRow = cs[cs.length - 1];
    if (lastRow.any || lastRow.c.some((c) => c.d !== 'none')) crumbBad.push('采样结束时仍有土屑');
  }
  const stateCrumb = await page.evaluate(() => window.__bloomStub.snapshot());
  check(
    '土屑一次性特效（浇水 4→5 跨过 n≈4.4）：4 块实色土屑短弧上升约 10–16 画面 px、旋转 ≤45°、落回贴土面沉入缩到 0 后隐藏，全程无 opacity 属性，约 1.2–1.5s 后全部 display:none',
    crumbRun.ended && crumbBad.length === 0
      && stateCrumb.state.nutrients === 5 && stateCrumb.wallet.water === 2,
    `${crumbBad.slice(0, 8).join('; ')} samples=${cs.length} vis=${visRows.length} ended=${crumbRun.ended} state=${fmt(stateCrumb.state)}`,
  );

  /* ---- 重绘不重复触发：同养分 refresh 后 600ms 内不得出现土屑 ---- */
  await startCrumbSampler(page, 600);
  await refreshBloom(page);
  let crumbReEnded = false;
  for (let i = 0; i < 120; i++) {
    await page.clock.runFor(16);
    if (!(await page.evaluate(() => window.__crumbRun))) { crumbReEnded = true; break; }
  }
  const csRe = await page.evaluate(() => window.__crumbSamples.slice());
  check(
    '土屑不重复触发：5 养分重绘/刷新（refreshBloomState）后 600ms 内无任何土屑显示',
    crumbReEnded && csRe.length >= 5 && !csRe.some((r) => r.any),
    fmt({ samples: csRe.length, ended: crumbReEnded, any: csRe.filter((r) => r.any).length }),
  );

  /* ---- 已达高养分重新打开花房不触发 ---- */
  await closeStage(page);
  await page.evaluate(() => {
    const S = window.__bloomStub;
    S.state.nutrients = 12;
    S.state.species = 'rose';
    S.state.phase = 'planted';
    S.state.overflow = 0;
    S.wallet = { water: 3, fertilizer: 3 };
  });
  await refreshBloom(page);
  await openStage(page);
  const stHi = await advanceStage(page, (s) => s.g === '0.400' && s.motion === true, { step: 64, maxMs: 5000 });
  await startCrumbSampler(page, 700);
  let crumbHiEnded = false;
  for (let i = 0; i < 130; i++) {
    await page.clock.runFor(16);
    if (!(await page.evaluate(() => window.__crumbRun))) { crumbHiEnded = true; break; }
  }
  const csHi = await page.evaluate(() => window.__crumbSamples.slice());
  check(
    '土屑不重复触发：12 养分重新打开花房（已达破土阈值）动效通道 700ms 内无任何土屑显示',
    !!stHi && crumbHiEnded && csHi.length >= 5 && !csHi.some((r) => r.any),
    fmt({ reached: !!stHi, samples: csHi.length, ended: crumbHiEnded, any: csHi.filter((r) => r.any).length }),
  );

  /* ---- empty_pool 兜底（动效通道·已无未解锁品种的边界态）：不播摇袋/抽种动画，直接落 done + 轻提示 ---- */
  await page.evaluate(() => {
    const S = window.__bloomStub;
    S.state.phase = 'seedbag';
    S.state.species = 'rose';
    S.state.nutrients = 0;
    S.state.overflow = 0;
    S.state.fed = false;
    S.lockedCount = 0;
  });
  await refreshBloom(page);
  const stSeedbagPre = await advanceStage(
    page,
    (s) => s.phase === 'seedbag' && s.seedbagVisible === true && s.seedbagBtnVisible === true
      && s.seedbagState === 'idle' && s.motion === true,
    { step: 32, maxMs: 2500 },
  );
  await installFlowObserver(page);
  await resetFxLog(page);
  await resetHints(page);
  await page.evaluate(() => { window.__bloomStub.calls.openSeedbag = 0; });
  await page.locator('.bloom-stage__seedbag-btn').click();
  const stEp = await advanceStage(
    page,
    (s) => s.phase === 'done' && s.doneActionVisible === true && s.seedbagVisible === false
      && s.seedRevealVisible === false && s.seedbagState === 'idle',
    { step: 32, maxMs: 2500 },
  );
  await page.clock.runFor(80);
  const epFlow = await getFlowLog(page);
  const epFx = await fxLog(page);
  const epHints = await hints(page);
  const epCall = await page.evaluate(() => ({
    openSeedbag: window.__bloomStub.calls.openSeedbag,
    phase: window.__bloomStub.snapshot().state.phase,
  }));
  const epStage = stEp || await page.evaluate(stageSnap);
  check(
    'empty_pool 兜底（动效通道）：点种子袋不播摇袋/开袋/落土动画、不弹揭晓；提示「花谱已经齐啦」并直接落终局态 done（花谱已齐 / 去花谱赏花）',
    !!stSeedbagPre && epCall.openSeedbag === 1
      && epFlow.every((e) => e.seedbagDraw === 'idle' && !e.seedfly && !e.bagShaking && !e.bagOpening && !e.revealVisible)
      && !epFx.some((x) => /bagglow|bagspark|soilripple|soilcrumb/.test(x))
      && epHints.includes('花谱已经齐啦')
      && epStage.phase === 'done' && epStage.doneActionText === '去花谱赏花'
      && epStage.name === '花谱已齐'
      && epStage.copy === '这一批花都开好了，更多新花正在来的路上'
      && epStage.seedRevealVisible === false && epStage.seedbagState === 'idle'
      && epCall.phase === 'done',
    fmt({ pre: !!stSeedbagPre, flow: epFlow.slice(0, 6), fx: epFx.slice(0, 10), hints: epHints, stage: { phase: epStage.phase, name: epStage.name, copy: epStage.copy, done: epStage.doneActionText }, calls: epCall }),
  );

  /* ================= B. 降级通道：测试重置 / 剪影 / 30 档 sweep ================= */
  const pageD = await h.newPage();
  await openStage(pageD);
  await pageD.clock.runFor(80);
  await resetHints(pageD);
  await pageD.evaluate(() => { window.__bloomStub.calls.testReset = 0; });
  await pageD.locator('.bloom-stage__testreset').click();
  const resetHintOk = await waitHintFake(pageD, '已重置：养分清零，水滴/花肥各 60');
  const rs = await pageD.evaluate(stageSnap);
  const snapRs = await pageD.evaluate(() => window.__bloomStub.snapshot());
  const rsCall = await pageD.evaluate(() => window.__bloomStub.calls.testReset);
  const hintRs = await pageD.evaluate(() => {
    try {
      const store = JSON.parse(localStorage.getItem('youai_bloom_hints_v1') || 'null') || {};
      const keys = Object.keys(store);
      if (!keys.length) return null;
      return { uid: keys[0], count: keys.length, rec: store[keys[0]] };
    } catch (_e) { return null; }
  });
  check(
    '测试重置「测试重置」按钮：重置为玫瑰 0 养分、水滴/花肥各 60、进度 0/30、提示「已重置」',
    rs && rs.phase === 'planted' && rs.name === '玫瑰' && rs.g === '0.000'
      && rs.copy === STAGE_COPY[0] && rs.water === '60' && rs.fertilizer === '60'
      && rs.progressHidden === false && rs.progressLabel === '养分 0 / 30'
      && rs.progressNow === '0' && fillPctStyleOk(rs.progressFillStyleWidth, 0)
      && rs.waterDisabled === false && rs.fertDisabled === false
      && resetHintOk && rsCall === 1,
    fmt({ rs, hints: await hints(pageD), resetHintOk, rsCall }),
  );
  check(
    '测试重置落库映射：wallet 60/60、state planted/rose/0/0/false、花谱仅玫瑰（未入谱 0 次）、lockedCount=29、无 newUnlock/book_seen_at；本机引导记录清空重建 baseline',
    snapRs.wallet.water === 60 && snapRs.wallet.fertilizer === 60
      && snapRs.state.phase === 'planted' && snapRs.state.species === 'rose'
      && snapRs.state.nutrients === 0 && snapRs.state.overflow === 0 && snapRs.state.fed === false
      && snapRs.book.length === 1 && snapRs.book[0].species === 'rose'
      && snapRs.book[0].status === 'waiting' && snapRs.book[0].bloomCount === 0
      && snapRs.book[0].firstBloomAt === null
      && snapRs.lockedCount === 29
      && !('newUnlock' in snapRs) && !('book_seen_at' in snapRs.wallet)
      && rs.bookTipVisible === false && rs.bookLit === false
      && hintRs && hintRs.rec && hintRs.rec.init === true
      && Array.isArray(hintRs.rec.entry) && hintRs.rec.entry.length === 0
      && Array.isArray(hintRs.rec.card) && hintRs.rec.card.length === 0,
    fmt({ wallet: snapRs.wallet, state: snapRs.state, book: snapRs.book, locked: snapRs.lockedCount, hintRs }),
  );

  /* ---- 未盛开剪影随当前植株真实养分取形态（seed / sprout / bud；30 映射 bud） ---- */
  const silBad = [];
  for (const [nSil, wantForm] of [[1, 'seed'], [8, 'sprout'], [22, 'bud'], [30, 'bud']]) {
    await pageD.evaluate((n) => {
      const S = window.__bloomStub;
      S.state = Object.assign({}, S.state, { phase: 'planted', species: 'rose', nutrients: n, fed: true, overflow: 0 });
      S.book = [{ species: 'rose', status: 'growing', bloomCount: 0, firstBloomAt: null }];
    }, nSil);
    await refreshBloom(pageD);
    const targetG = (nSil / 30).toFixed(3);
    await advanceStage(pageD, (s) => s.g === targetG, { step: 64, maxMs: 3000 });
    const bSil = await openBook(pageD);
    const cardsSil = (bSil.cards || []).filter((c) => !c.blank);
    const rcSil = cardsSil.find((c) => c.species === 'rose');
    const artOp = rcSil ? Number(rcSil.artOpacity || '1') : 0;
    const ok = cardsSil.length === 1 && rcSil
      && rcSil.status === 'growing' && rcSil.statusText === '正在生长'
      && rcSil.unopened === true && rcSil.bloomed === false
      && rcSil.artSilhouette === true && rcSil.artBloom === false
      && rcSil.artForm === wantForm && rcSil.artSvgForm === wantForm
      && rcSil.artSvgCount === 1 && String(rcSil.artFilter).includes('grayscale(1)')
      && artOp > 0 && artOp <= 0.7
      && rcSil.date === '' && rcSil.count === ''
      && rcSil.goText === '' && rcSil.goExists === false
      && rcSil.pickExists === false && rcSil.isNew === false
      && rcSil.role === '';
    if (!ok) silBad.push(`n=${nSil} want=${wantForm} got=${fmt(rcSil)}`);
    await closeBook(pageD);
  }
  check(
    '未盛开花谱剪影随真实养分（未入谱但已施肥）：1→seed / 8→sprout / 22→bud / 30→bud（不提前显示彩色盛开图），状态「正在生长」，不可点',
    silBad.length === 0,
    silBad.join('; '),
  );

  /* ---- 恢复 0 养分进入逐档点击，并采集 0 养分基准画面指标 ---- */
  await pageD.evaluate(() => {
    const S = window.__bloomStub;
    S.state = Object.assign({}, S.state, { phase: 'planted', species: 'rose', nutrients: 0, fed: false, overflow: 0 });
    S.book = [{ species: 'rose', status: 'waiting', bloomCount: 0, firstBloomAt: null }];
    S.wallet = { water: 60, fertilizer: 60 };
    S.calls.feed = [];
  });
  await refreshBloom(pageD);
  const zeroSt = await advanceStage(
    pageD,
    (s) => s.g === '0.000' && s.progressLabel === '养分 0 / 30' && s.water === '60',
    { step: 32, maxMs: 3000 },
  );
  const m0 = await pageD.evaluate(sweepMetrics);
  const sweep = [];
  for (let n = 1; n <= 30; n++) {
    await pageD.locator('.bloom-stage__resbtn[data-res="water"]').click();
    const targetG = Math.min(1, n / 30).toFixed(3);
    const reached = await advanceStage(
      pageD,
      (s) => s.g === targetG && s.water === String(60 - n)
        && s.progressNow === String(n) && s.progressLabel === `养分 ${n} / 30`,
      { step: 32, maxMs: 3000 },
    );
    if (reached) {
      const pair = await stageAndMetrics(pageD);
      sweep.push({ n, ok: true, snap: pair.snap, metrics: pair.metrics });
    } else {
      const curSnap = await pageD.evaluate(stageSnap);
      const curMetrics = await pageD.evaluate(sweepMetrics);
      sweep.push({ n, ok: false, snap: curSnap || {}, metrics: curMetrics });
    }
  }
  const feedCalls = await pageD.evaluate(() => window.__bloomStub.calls.feed.slice());
  check(
    '逐档点击水滴 30 次全部到达（每档 g/水位/进度同步；bloom_feed 恰好 30 次）',
    !!zeroSt && sweep.length === 30 && sweep.every((r) => r.ok)
      && feedCalls.length === 30 && feedCalls.every((k) => k === 'water'),
    fmt({ zero: !!zeroSt, bad: sweep.filter((r) => !r.ok).map((r) => r.n), feed: feedCalls.length }),
  );

  const copyBad = [], progBad = [], entryBad = [], visualBad = [];
  for (const r of sweep) {
    const n = r.n, s = r.snap, m = r.metrics;
    const wantCopy = STAGE_COPY[STAGE_BY_N[n]];
    if (!s || !s.g) {
      copyBad.push(`n=${n} 未到达（无快照）`);
      progBad.push(`n=${n} 未到达（无快照）`);
      entryBad.push(`n=${n} 未到达（无快照）`);
      visualBad.push(`n=${n} 未到达（无画面指标）`);
      continue;
    }
    if (s.copy !== wantCopy) copyBad.push(`n=${n} copy=${fmt(s.copy)} want=${fmt(wantCopy)}`);
    const ratio = s.progressFillRatio;
    if (!(s.progressHidden === false && s.progressRole === 'progressbar'
      && s.progressMax === '30' && s.progressNow === String(n)
      && s.progressLabel === `养分 ${n} / 30`
      && fillPctStyleOk(s.progressFillStyleWidth, n)
      && ratio !== null && Math.abs(ratio - n / 30) <= 0.02)) {
      progBad.push(`n=${n} label=${s.progressLabel} now=${s.progressNow} width=${s.progressFillStyleWidth} ratio=${ratio}`);
    }
    const wantEntry = ENTRY_BY_N[n];
    if (!(s.entry && s.entry.stage === wantEntry && s.entry.species === 'rose'
      && s.entry.aria === expectedAria(wantEntry)
      && s.name === '玫瑰' && s.plantAria === '一株正在生长的玫瑰')) {
      entryBad.push(`n=${n} entry=${fmt(s.entry)} name=${s.name} aria=${s.plantAria}`);
    }
    if (!m) { visualBad.push(`n=${n} metrics=None`); continue; }
    if (m.plantDisplay === 'none') visualBad.push(`n=${n} 植株不应隐藏`);
    if (m.solidOpacityBad && m.solidOpacityBad.length) visualBad.push(`n=${n} 实体部件出现 0<opacity<1 ${fmt(m.solidOpacityBad)}`);
    if (m.crumbsShown !== 0) visualBad.push(`n=${n} 降级/静帧土屑应隐藏 crumbs=${m.crumbsShown}`);
    if (m.cotylFallExists) visualBad.push(`n=${n} 旧 cotylFall DOM 仍存在`);
    // 种子
    if (n <= 7) {
      if (!(m.seedDisplay !== 'none' && m.seedOpacity === null)) {
        visualBad.push(`n=${n} 种子应实色可见 seed=${m.seedDisplay}/${m.seedOpacity}`);
      }
      if (n <= 4) {
        const sl = m.seedLNums || [], sr = m.seedRNums || [];
        if (!(sl.length >= 3 && sr.length >= 3 && sl[0] < -0.1 && sr[0] > 0.1 && sl[2] < -0.5 && sr[2] > 0.5)) {
          visualBad.push(`n=${n} 裂壳两瓣应分开 seedL=${fmt(sl)} seedR=${fmt(sr)}`);
        }
      } else {
        if (!(m.seedLNums && m.seedLNums.length >= 2 && m.seedRNums && m.seedRNums.length >= 2)) {
          visualBad.push(`n=${n} 种壳位移缺失`);
        } else if (n === 7 && !(m.seedLNums[1] >= 12.0 && m.seedRNums[1] >= 12.0)) {
          visualBad.push(`n=7 种壳应已下落入土堆 y=${m.seedLNums[1]}/${m.seedRNums[1]}`);
        }
      }
    } else if (m.seedDisplay !== 'none') {
      visualBad.push(`n=${n} 种子应已退场 seed=${m.seedDisplay}`);
    }
    // 弧形裂缝
    if (m.crackClip !== 'url(#bl-moundClip)' || m.crackInside !== true) {
      visualBad.push(`n=${n} 裂缝应落在土堆 clip 内 clip=${m.crackClip} inside=${m.crackInside}`);
    }
    if (m.crackOpacity !== null) visualBad.push(`n=${n} 裂缝不应带 opacity=${m.crackOpacity}`);
    if (n === 0 || n >= 9) {
      if (m.crackDisplay !== 'none') visualBad.push(`n=${n} 裂缝应隐藏 crack=${m.crackDisplay}`);
    } else if (m.crackDisplay !== 'inline') {
      visualBad.push(`n=${n} 裂缝应可见 crack=${m.crackDisplay}`);
    }
    // 茎
    if (n <= 2) {
      if (m.stemDisplay !== 'none') visualBad.push(`n=${n} 茎尚未抽出 stem=${m.stemDisplay}`);
    } else if (m.stemDisplay === 'none') {
      visualBad.push(`n=${n} 茎应可见`);
    }
    if (m.stemOpacity !== null) visualBad.push(`n=${n} 茎不应带 opacity=${m.stemOpacity}`);
    if (!(m.stemHasCap === true && m.stemRatio !== null && m.stemRatio >= 0.45 && m.stemRatio <= 0.60)) {
      visualBad.push(`n=${n} 茎顶应圆头封顶且顶端/中下宽 45–60% cap=${m.stemHasCap} ratio=${m.stemRatio}`);
    }
    if (n >= 3) {
      if (m.stemHiInside !== true) {
        visualBad.push(`n=${n} 茎高光应完全在茎体内（不穿出圆顶）`);
      } else if (!(m.stemHiTopY !== null && m.stemYTop !== null && m.stemHiTopY > m.stemYTop + 0.05)) {
        visualBad.push(`n=${n} 茎高光顶端应低于圆顶 stemHiTop=${m.stemHiTopY} stemTop=${m.stemYTop}`);
      }
    }
    // 顶芽/卷叶尖
    if (n >= 1 && n <= 15) {
      if (!(m.tipDisplay !== 'none' && m.tipOpacity === null)) {
        visualBad.push(`n=${n} 顶芽应实色可见 tip=${m.tipDisplay}/${m.tipOpacity}`);
      }
      const tn = m.tipNums || [];
      if (tn.length >= 4 && m.stemDisplay !== 'none') {
        const dy = tn[1] - (m.stemYTop || 0);
        if (!(dy >= 0.0 && dy <= 3.5)) visualBad.push(`n=${n} 顶芽基座应贴茎顶 dy=${dy.toFixed(2)}`);
      }
    } else if (m.tipDisplay !== 'none') {
      visualBad.push(`n=${n} 花苞接手后顶芽应隐藏 tip=${m.tipDisplay}`);
    }
    if (m.spearDisplay !== '' && m.spearDisplay !== 'none') {
      visualBad.push(`n=${n} 玫瑰不应出现单子叶卷叶尖 spear=${m.spearDisplay}`);
    }
    // 双子叶子叶
    if (n <= 4) {
      if (m.cotylDisplay !== 'none') visualBad.push(`n=${n} 子叶尚未出土 cotyl=${m.cotylDisplay}`);
    } else {
      if (!(m.cotylDisplay !== 'none' && m.cotylOpacity === null)) {
        visualBad.push(`n=${n} 子叶应实色常驻 cotyl=${m.cotylDisplay}/${m.cotylOpacity}`);
      }
      const fill = m.cotylFill || '';
      if (n <= 8 && fill !== '#8fb37c') visualBad.push(`n=${n} 子叶应嫩绿 fill=${fill}`);
      else if (n >= 27 && fill !== '#6f9e66') visualBad.push(`n=${n} 子叶应成熟绿 fill=${fill}`);
      if (fill.length === 7 && fill.startsWith('#')) {
        const r0 = parseInt(fill.slice(1, 3), 16), g0 = parseInt(fill.slice(3, 5), 16), b0 = parseInt(fill.slice(5, 7), 16);
        if (!(g0 > r0 && g0 > b0)) visualBad.push(`n=${n} 子叶应保持绿色（不黄不褐） fill=${fill}`);
      }
    }
    if (n >= 12 && m.leafNodesShown < 1) visualBad.push(`n=${n} 真叶应已萌发 leafNodesShown=${m.leafNodesShown}`);
    // 花头/花托
    if (n <= 15) {
      if (m.flowerDisplay !== 'none') visualBad.push(`n=${n} 花头不应出现 flowerDisplay=${m.flowerDisplay}`);
      if (m.flowerOpacity !== null) visualBad.push(`n=${n} 花头不应带 opacity=${m.flowerOpacity}`);
      if (m.haloDisplay !== 'none') visualBad.push(`n=${n} 柔光不应出现 haloDisplay=${m.haloDisplay}`);
    } else {
      if (!(m.flowerDisplay !== 'none' && m.flowerOpacity === null)) {
        visualBad.push(`n=${n} 花头应实色可见 flower=${m.flowerDisplay}/${m.flowerOpacity}`);
      }
      if (m.haloDisplay === 'none' || !(m.haloOpacity && m.haloOpacity > 0)) {
        visualBad.push(`n=${n} 柔光未出现 halo=${m.haloDisplay}/${m.haloOpacity}`);
      }
    }
    // 花苞壳
    if (m.shellOpacity !== null) visualBad.push(`n=${n} 花苞壳不应带 opacity=${m.shellOpacity}`);
    if (n >= 16 && n <= 23 && m.shellDisplay !== 'inline') {
      visualBad.push(`n=${n} 闭合/松开花苞壳应实色显示 shell=${m.shellDisplay}`);
    }
    if (n >= 24 && m.shellDisplay !== 'none') {
      visualBad.push(`n=${n} 开瓣后花苞壳应实体隐藏 shell=${m.shellDisplay}`);
    }
    // 花心
    if (n >= 16 && n <= 24) {
      if (m.coreDisplay !== 'none') visualBad.push(`n=${n} 花心尚未露出 core=${m.coreDisplay}`);
    } else if (n >= 25 && m.flowerDisplay !== 'none' && m.coreDisplay !== 'inline') {
      visualBad.push(`n=${n} 花心应实色露出 core=${m.coreDisplay}`);
    }
    // 光尘
    if (m.moteTotal !== 9) visualBad.push(`n=${n} 光尘总数应 9 实测 ${m.moteTotal}`);
    if (n <= 22) {
      if (!(m.moteShown === 0 && m.moteCount === 0)) {
        visualBad.push(`n=${n} 光尘应完全不可见 shown=${m.moteShown} vis=${m.moteCount}`);
      }
    } else {
      if (!(m.moteCount >= 4 && m.moteCount <= 10 && m.moteShown === m.moteCount)) {
        visualBad.push(`n=${n} 光尘应实显 4–10 粒 shown=${m.moteShown} vis=${m.moteCount}`);
      }
      if (!(m.moteMinDist !== null && m.moteMinDist >= 28 && m.moteMaxDist <= 58)) {
        visualBad.push(`n=${n} 光尘应围绕花头 28–58 实测 ${m.moteMinDist}/${m.moteMaxDist}`);
      }
      if (!(m.moteOpMin !== null && m.moteOpMin > 0.05 && m.moteOpMax <= 1.0)) {
        visualBad.push(`n=${n} 光尘透明度异常 ${m.moteOpMin}/${m.moteOpMax}`);
      }
    }
  }
  check('1→30 逐档文案与画面一致（6 段 0/5/8/16/23/27 全部命中）', copyBad.length === 0, copyBad.slice(0, 6).join('; '));
  check('1→30 逐档进度条：文本 / aria-valuenow / 填充宽度比例全部随养分变化', progBad.length === 0, progBad.slice(0, 6).join('; '));
  check('1→30 逐档顶栏形态与阈值 5/16/27 对齐（seed/sprout/bud/bloom）', entryBad.length === 0, entryBad.slice(0, 6).join('; '));
  check(
    '1→30 逐档画面指标：种子实色→裂壳弧形裂缝(clip 内)+顶芽→种壳实色沉土→子叶常驻绿/缩小→顶芽贴茎顶到 15→16 花苞实体接手→闭合壳实色→23 壳实色松开→24 壳实体隐藏/25 花心实色出现→开瓣/光尘→全程实体无 0<opacity<1、茎圆头高光内嵌，与阶段文案真实同步',
    visualBad.length === 0,
    visualBad.slice(0, 12).join('; '),
  );

  /* ---- 连续性 / 分段演进（真实 DOM 指标：0 养分基准 + 1..30 sweep） ---- */
  const M = { 0: m0 };
  for (const r of sweep) if (r.metrics) M[r.n] = r.metrics;
  const contBad = [];
  const sigKeys = [
    'seedDisplay', 'seedTransform', 'seedLTransform', 'seedRTransform', 'moundTransform',
    'crackDisplay', 'crackDash', 'crumbsShown', 'stemDisplay', 'stemD', 'stemHiTopY',
    'cotylDisplay', 'cotylTransform', 'cotylLeafTransform', 'cotylLeafRot', 'cotylLeafScale', 'cotylFill',
    'tipDisplay', 'tipTransform', 'leafSig', 'petDisplay', 'thornsShown', 'thornSig',
    'flowerDisplay', 'flowerScale', 'shellDisplay', 'shellOpacity',
    'petalSig', 'coreDisplay', 'coreScale', 'haloOpacity', 'haloDisplay',
    'moteShown', 'moteCount', 'moteR', 'moteOpMin', 'G', 'sunOpacity',
  ];
  for (let n = 0; n < 30; n++) {
    const a = M[n], b = M[n + 1];
    if (!a || !b) { contBad.push(`n=${n} 缺指标`); continue; }
    const same = sigKeys.every((k) => fmt(a[k]) === fmt(b[k]));
    if (same) contBad.push(`n=${n}→${n + 1} 画面零变化`);
  }
  check('0→30 全程无死区：每一对相邻整数养分的画面指标至少一项变化（真实 DOM 指标）', contBad.length === 0, contBad.slice(0, 10).join('; '));

  const segBad = [];
  const crackDash = Array.from({ length: 10 }, (_, n) => (M[n] && M[n].crackDash && M[n].crackDash.length ? M[n].crackDash[0] : null));
  const cdFirst = crackDash.slice(0, 6);
  if (!(cdFirst.every((v) => v !== null) && strictDec(cdFirst))) segBad.push(`弧形裂缝 0→5 应逐档生长（dashoffset 递减）${fmt(cdFirst)}`);
  const cdRest = crackDash.slice(5, 10);
  if (!(cdRest.every((v) => v !== null) && strictInc(cdRest))) segBad.push(`裂缝 5→9 应逐档合拢（dashoffset 递增）${fmt(cdRest)}`);
  const moundY = Array.from({ length: 9 }, (_, n) => (M[n] && M[n].moundNums ? M[n].moundNums[1] : null));
  const moundFirst = moundY.slice(0, 6);
  if (!(moundFirst.every((v) => v !== null) && strictDec(moundFirst))) segBad.push(`土面 0→5 应逐档隆起 ${fmt(moundFirst)}`);
  const tipK = Array.from({ length: 15 }, (_, i) => {
    const n = i + 1;
    return M[n] && M[n].tipNums && M[n].tipNums.length >= 4 ? M[n].tipNums[3] : null;
  });
  if (!(tipK.every((v) => v !== null) && strictInc(tipK) && strictInc(tipK.slice(4)))) {
    segBad.push(`顶芽 1→15 应逐档放大（5→15 持续递增）${fmt(tipK)}`);
  }
  const seedY = [5, 6, 7].map((n) => (M[n] && M[n].seedLNums && M[n].seedLNums.length >= 2 ? M[n].seedLNums[1] : null));
  if (!(seedY.every((v) => v !== null) && strictInc(seedY) && seedY[seedY.length - 1] >= 12.0)) {
    segBad.push(`种壳 5→7 应实色下沉（y 递增到 ≥12）${fmt(seedY)}`);
  }
  if (!(M[5].cotylLeafScale < M[6].cotylLeafScale
    && Math.abs(M[6].cotylLeafScale - 1.0) < 1e-6 && Math.abs(M[7].cotylLeafScale - 1.0) < 1e-6
    && Math.abs(M[8].cotylLeafScale - 1.0) < 1e-6)) {
    segBad.push(`子叶 5→6 展开到满、6–8 保持展开 ${fmt([5, 6, 7, 8].map((n) => M[n].cotylLeafScale))}`);
  }
  const cotScale = Array.from({ length: 20 }, (_, i) => M[i + 8].cotylLeafScale);
  if (!strictDec(cotScale)) segBad.push(`子叶 8→27 应逐档缩小 ${fmt(cotScale)}`);
  if (!([27, 28, 29, 30].every((n) => Math.abs(M[n].cotylLeafScale - 0.65) < 1e-6)) || !(M[30].cotylLeafScale >= 0.60 && M[30].cotylLeafScale <= 0.70)) {
    segBad.push(`子叶 27→30 应稳定在约 65%（60–70%）${fmt([27, 28, 29, 30].map((n) => M[n].cotylLeafScale))}`);
  }
  const cotRot = Array.from({ length: 26 }, (_, i) => M[i + 5].cotylLeafRot);
  if (!(cotRot.every((v) => v < 0) && Math.abs(M[5].cotylLeafRot) < Math.abs(M[6].cotylLeafRot) - 0.5)) {
    segBad.push(`子叶应全程同向实色展开（5→6 展开）${fmt(cotRot.slice(0, 3))}`);
  }
  const cotRotAbs = Array.from({ length: 20 }, (_, i) => Math.abs(M[i + 8].cotylLeafRot));
  if (!(strictDec(cotRotAbs) && Math.abs(M[27].cotylLeafRot) <= Math.abs(M[6].cotylLeafRot) * 0.78
    && [27, 28, 29, 30].every((n) => Math.abs(Math.abs(M[n].cotylLeafRot) - Math.abs(M[30].cotylLeafRot)) < 1e-6))) {
    segBad.push(`子叶 8→27 应向茎基内收（转角幅值递减约 28%）并稳定到 30 ${fmt(cotRotAbs.slice(0, 3))}..${fmt(cotRotAbs.slice(-2))}`);
  }
  const cotY = Array.from({ length: 31 }, (_, n) => {
    const nums = (String((M[n] && M[n].cotylTransform) || '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    return nums.length >= 2 ? nums[1] : null;
  });
  const cotYSeg = cotY.slice(8, 28);
  if (!(cotYSeg.every((v) => v !== null) && strictInc(cotYSeg) && cotY[30] - cotY[8] >= 2.0)) {
    segBad.push(`子叶 8→27 应逐档向茎基靠拢（y 递增 ≥2）y8=${cotY[8]} y27=${cotY[27]}`);
  }
  const stemTop = Array.from({ length: 31 }, (_, n) => M[n].stemYTop);
  if (!(stemTop.every((v) => v !== null) && strictDec(stemTop))) {
    segBad.push('茎高 0→30 应逐档上升（stemYTop 递减）');
  }
  const stemRatio = Array.from({ length: 31 }, (_, n) => M[n].stemRatio);
  if (!(stemRatio.every((v) => v !== null && v >= 0.45 && v <= 0.60)
    && Math.max(...stemRatio) - Math.min(...stemRatio) < 0.01)) {
    segBad.push(`茎顶端宽/中下宽 0→30 应恒定在 45–60%（极差 <1%）${fmt(stemRatio.slice(0, 3))}..`);
  }
  const fSc = Array.from({ length: 15 }, (_, i) => M[i + 16].flowerScale);
  if (!strictInc(fSc)) segBad.push(`花头 16→30 应逐档长大 ${fmt(fSc)}`);
  const haloOp = Array.from({ length: 15 }, (_, i) => M[i + 16].haloOpacity);
  if (!strictInc(haloOp)) segBad.push(`柔光 16→30 应逐档增强 ${fmt(haloOp)}`);
  const moteRPre = Array.from({ length: 23 }, (_, n) => M[n].moteR);
  if (!moteRPre.every((v) => v !== null && Math.abs(v - 0.95) < 1e-6)) {
    segBad.push(`光尘 0–22 应隐藏且半径保持基线 0.95 ${fmt(moteRPre.slice(0, 3))}..`);
  }
  const moteR = Array.from({ length: 8 }, (_, i) => M[i + 23].moteR);
  if (!strictInc(moteR)) segBad.push(`光尘 23→30 应逐档变大 ${fmt(moteR)}`);
  const moteCounts = Array.from({ length: 8 }, (_, i) => M[i + 23].moteCount);
  if (!(moteCounts[0] >= 4 && moteCounts[moteCounts.length - 1] === 9
    && moteCounts.every((v, i) => i === 0 || v >= moteCounts[i - 1]))) {
    segBad.push(`光尘 23→30 可见粒数应增至 9 且不回落 ${fmt(moteCounts)}`);
  }
  if (!(M[30].moteOpMin > M[23].moteOpMin)) {
    segBad.push(`光尘 27→30 应渐强 opMin=${M[23].moteOpMin}→${M[30].moteOpMin}`);
  }
  const openK = Array.from({ length: 8 }, (_, i) => M[i + 23].outerAvgK);
  const openT = Array.from({ length: 8 }, (_, i) => M[i + 23].outerAvgTilt);
  if (!strictInc(openK)) segBad.push(`外瓣 23→30 应逐档张开（scale 递增）${fmt(openK)}`);
  if (!(strictInc(openT.slice(0, 4)) && openT[3] <= openT[4] + 1e-9
    && openT.every((v, i) => i === 0 || v >= openT[i - 1] - 1e-9)
    && strictInc(openT.slice(4)))) {
    segBad.push(`外瓣 23→30 倾角应逐档外展（26→27 持平、27→30 再外展）${fmt(openT)}`);
  }
  if (!(M[22].shellDisplay === 'inline' && M[23].shellDisplay === 'inline'
    && M[24].shellDisplay === 'none' && M[22].shellTransform !== M[23].shellTransform)) {
    segBad.push(`花苞壳 22/23 实色松开 → 24 实体隐藏异常 22=${M[22].shellDisplay} 23=${M[23].shellDisplay}/${M[23].shellTransform} 24=${M[24].shellDisplay}`);
  }
  const coreDisp = Array.from({ length: 9 }, (_, i) => M[i + 22].coreDisplay);
  if (!(coreDisp.slice(0, 3).every((d) => d === 'none') && coreDisp.slice(3).every((d) => d === 'inline'))) {
    segBad.push(`花心 22–24 隐藏、25 起实色出现异常 ${fmt(coreDisp)}`);
  }
  const coreSc = Array.from({ length: 6 }, (_, i) => M[i + 25].coreScale);
  if (!(coreSc.every((v) => v !== null) && strictInc(coreSc))) {
    segBad.push(`花心 25→30 应逐档饱满 ${fmt(coreSc)}`);
  }
  const Gs = Array.from({ length: 31 }, (_, n) => M[n].G);
  if (!(strictDec(Gs.slice(0, 28)) && strictInc(Gs.slice(27)))) {
    segBad.push(`镜头 0→27 拉远、27→30 轻推 ${Gs[0]}..${Gs[27]}..${Gs[30]}`);
  }
  if (!(Gs[30] / Gs[27] >= 1.03 && Gs[30] / Gs[27] <= 1.05)) {
    segBad.push(`27→30 镜头推近幅度应 3–5% 实测 ${((Gs[30] / Gs[27] - 1) * 100).toFixed(2)}%`);
  }
  check(
    '分段演进连续：0→4 裂缝/土隆/顶芽 · 5→7 种壳实色沉土+子叶展开 · 8→15 子叶常驻绿/内收缩小+真叶 · 1→15 顶芽随株高放大 · 16→22 花苞闭合长大 · 22→23 苞壳实色松开/24 实体隐藏 · 25→30 花心露出/外瓣逐档外展/柔光/光尘/花头逐档增长 · 27→30 镜头推近 3–5%',
    segBad.length === 0,
    segBad.join('; '),
  );

  const m30a = await pageD.evaluate(sweepMetrics);
  const m30b = await pageD.evaluate(sweepMetrics);
  check(
    '30 养分光尘定型可复现：降级/静帧通道重复采样完全一致，9 粒全部可见且无实体半透明',
    m30a && m30b && M[30]
      && m30a.moteSig === m30b.moteSig && m30a.moteSig === M[30].moteSig
      && m30a.moteCount === 9 && m30a.moteShown === 9 && m30a.solidOpacityBad.length === 0,
    fmt({ match: m30a && m30b && m30a.moteSig === m30b.moteSig, count: m30a && m30a.moteCount }),
  );
  const st30 = await pageD.evaluate(stageSnap);
  check(
    '30 养分终点：满进度 30/30（100%）、文案「开得正好，就今天」、信息区主按钮「收进花谱」可见且点击前无印章、资源按钮置灰、水位 30',
    st30 && st30.g === '1.000' && st30.copy === STAGE_COPY[5]
      && st30.progressLabel === '养分 30 / 30' && st30.progressNow === '30'
      && fillPctStyleOk(st30.progressFillStyleWidth, 30)
      && st30.archiveActionVisible === true && st30.archiveActionText === '收进花谱'
      && st30.archiveActionInInfo === true && st30.archiveBelowGarden === true
      && st30.archiveInViewport === true && st30.archiveNoteVisible === false
      && st30.archiveNoteStampExists === false
      && st30.waterDisabled === true && st30.fertDisabled === true
      && st30.water === '30' && st30.entry && st30.entry.stage === 'bloom',
    fmt(st30),
  );

  /* ---- 再次点击重置：可反复测试 ---- */
  await resetHints(pageD);
  await pageD.locator('.bloom-stage__testreset').click();
  const okRe = await advanceStage(
    pageD,
    (s) => s.g === '0.000' && s.water === '60' && s.fertilizer === '60'
      && s.progressLabel === '养分 0 / 30' && s.archiveActionVisible === false && s.archiveActionHidden === true,
    { step: 32, maxMs: 2500 },
  );
  const snapRe = await pageD.evaluate(() => window.__bloomStub.snapshot());
  const callsRe = await pageD.evaluate(() => window.__bloomStub.calls.testReset);
  check(
    '再次点击「测试重置」可反复重置（回到 0 养分 / 60 水 / 60 肥 / 花谱仅玫瑰）',
    !!okRe && callsRe === 2
      && snapRe.wallet.water === 60 && snapRe.wallet.fertilizer === 60
      && snapRe.state.species === 'rose' && snapRe.state.nutrients === 0
      && snapRe.book.length === 1 && snapRe.book[0].species === 'rose',
    fmt({ ok: !!okRe, calls: callsRe, wallet: snapRe.wallet, state: snapRe.state, book: snapRe.book }),
  );

  const closed = await h.close();
  check('全程零页面错误 + 只读守卫通过（零网络、未发起任何 Supabase 写请求）',
    closed.clean === true && closed.pageErrors.length === 0,
    fmt({ clean: closed.clean, errors: closed.pageErrors.slice(0, 5) }));
} catch (err) {
  failed++;
  failures.push('运行异常：' + String(err && err.stack ? err.stack : err));
  console.error('  FAIL 运行异常：', err);
  try { await h.close(); } catch (_e) { /* ignore */ }
}

console.log(`\n== 花房 FX/花谱/土屑/empty_pool + 重置/剪影/30 档 sweep 组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error('  - ' + f);
  process.exit(1);
}
