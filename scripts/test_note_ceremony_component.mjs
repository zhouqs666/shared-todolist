#!/usr/bin/env node
/**
 * 心里话 · 3D 玩具 / 弹簧果冻动效 组件测试（夜间 E2E 分层 P1 后续轮，PR 门禁 Node 回归，
 * **不连库、不登录、零网络**）。
 *
 * 背景：
 *   test_note_ceremony.py 保留双账号真库 + Realtime 铃声/翻页/阅后即焚旅程；而
 *   public/js/note-motion.js 的动画状态机（发送 / 长按充能 / 珍藏四段收点 / 回调顺序 /
 *   暗场交接先后 / 逐字熄灭 / 舞台层生命周期 / reduced-motion 与 textEl 缺失降级 / 清理收尾）
 *   是纯客户端确定性行为，且是「收点被弹窗淡出吞掉」「弹窗提前关闪白」「done 不达导致留言不焚毁」
 *   这类事故的源头。
 *   这里用本地静态台架 + 真实产品模块 note-motion.js + 真实 style.css / note-motion.css，
 *   在真实时序下驱动：
 *     · reduced-motion（context reducedMotion=reduce）：同步走 onArrive → done，
 *       不创建动效层/舞台层、不加仪式 class
 *     · textEl 缺失：同样立即收尾（不卡死）
 *     · 正常珍藏（1× 真实时序约 4.05s，一次性验证）：
 *       - 同步起始：.nm-layer--cherish[data-phase=erode]（fixed 全屏、无 canvas）、
 *         .cherish-stage 挂 body（初始 opacity 0）、.note-read__content--erode 与父级 .note-read--ceremony
 *       - 回调顺序严格为 onModalFade → onArrive → done，各只触发一次
 *       - 第一收点（phase=seal，原印章位置）：弹窗仍可见、光爆/波纹环/小云朵已生成（无印章 DOM）、
 *         全部字符已熄灭（opacity=0）、body 尚未挂舞台态
 *       - 暗场交接（onModalFade）时：.cherish-stage 已落位（opacity=1）+ body.cherish-stage-on
 *         （舞台先落位再放弹窗淡出，反序会闪白）
 *       - 第二收点（onArrive）时：层 phase=arrive、小桃心飘散 sprite 已生成
 *       - done 后：动效层移除、文字 class 清理、字符 opacity 复原；舞台层 opacity=0 随后摘除
 *     · 发送动效（1× 真实时序约 1.65s）：press → pop → flight → receive，onArrived 先于 onDone，
 *       结束后动效层移除、无 canvas
 *   真实 E2E 仍保留：发送路径两段收点、铃铛首亮入场 class、阅读态、长按逐字点亮样式、
 *   弹窗真实隐藏、顶栏 heart--receive、阅后即焚（重载铃铛熄灭）与多条翻页。
 *
 * 用法：node scripts/test_note_ceremony_component.mjs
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
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.webp': 'image/webp',
};
const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>note motion harness</title>
<link rel="stylesheet" href="/css/style.css">
<link rel="stylesheet" href="/css/note-motion.css">
<style>
  body { margin: 0; background: #fdfbf9; font-family: -apple-system, "PingFang SC", sans-serif; }
  .topbar__heart { position: fixed; right: 16px; top: 16px; width: 36px; height: 36px; }
</style>
</head><body>
<div id="noteModal" class="note-modal note-modal--show">
  <div class="note-write" id="noteWrite" hidden>
    <button class="note-write__send" id="noteSend" type="button" style="position: fixed; left: 240px; top: 720px; width: 110px; height: 44px;"><span class="note-write__send-text">悄悄送达</span></button>
  </div>
  <div class="note-read" id="noteRead">
    <div class="note-read__bg" aria-hidden="true"></div>
    <div class="note-read__veil" aria-hidden="true"></div>
    <article class="note-read__letter" role="dialog" aria-modal="true" aria-label="收到一条心里话">
      <div class="note-read__scene"><img src="/keyframe-assets/note-read-cozy-bg.webp" alt="云朵上的爱心信箱" /></div>
      <div class="note-read__paper">
        <div class="note-read__wax" id="noteReadWax" aria-hidden="true"></div>
        <div class="note-read__from" id="noteFrom">ta 悄悄对你说</div>
        <div class="note-read__rule" aria-hidden="true"></div>
        <div class="note-read__content" id="noteContent"><span class="note-read__char">心</span><span class="note-read__char">里</span><span class="note-read__char">话</span></div>
        <p class="note-read__hint" id="noteHint">轻轻阅过，珍藏于心</p>
        <div class="note-read__action" id="noteAction">
          <button class="note-read__dismiss" id="noteDismiss" type="button">
            <svg class="note-read__dismiss-ring" aria-hidden="true"><rect class="note-read__dismiss-ring-rect" x="0" y="0" width="100%" height="100%" rx="27" pathLength="100"/></svg>
            <span class="note-read__dismiss-text">长按珍藏</span>
          </button>
        </div>
      </div>
    </article>
  </div>
</div>
<div class="topbar__heart" id="anniHeart"></div>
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
    if (u.pathname === '/__ceremony_harness.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : HARNESS_HTML);
      return;
    }
    if (
      !u.pathname.startsWith('/css/')
      && !u.pathname.startsWith('/js/')
      && !u.pathname.startsWith('/keyframe-assets/')
    ) {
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

async function openHarness(browser, guard, pageErrors, { reducedMotion = 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion });
  const page = await context.newPage();
  guard.attach(page);
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(BASE + '/')) return route.continue();
    return route.abort();
  });
  await page.goto(`${BASE}/__ceremony_harness.html`, { waitUntil: 'load' });
  await page.evaluate(async () => {
    window.__nm = await import('/js/note-motion.js');
  });
  return { context, page };
}

const pageErrors = [];
let browser;
try {
  browser = await chromium.launch();
  const guard = guardReadOnly();

  /* ───────────── ⓪ 静态守卫：样式/结构/旧模块清理 ───────────── */
  console.log('=== ⓪ 静态守卫：note-motion.css e2e-stable 例外 / style.css 旧心里话清理 / index.html 新结构 ===');
  {
    const nmCss = readFileSync(join(PUBLIC, 'css/note-motion.css'), 'utf8');
    const mainCss = readFileSync(join(PUBLIC, 'css/style.css'), 'utf8');
    const indexHtml = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
    const msgSrc = readFileSync(join(PUBLIC, 'js/messages.js'), 'utf8');
    const nmJs = readFileSync(join(PUBLIC, 'js/note-motion.js'), 'utf8');
    check('note-motion.css 带测试环境 e2e-stable 例外（关掉 .nm-layer/* 与充能环过渡，防逐帧动效被全局 1ms transition 冻结）',
      nmCss.includes('html.e2e-stable .nm-layer')
      && nmCss.includes('html.e2e-stable .note-read__dismiss-ring rect')
      && /html\.e2e-stable \.nm-layer[\s\S]{0,400}transition-property: none !important/.test(nmCss),
      'missing e2e-stable exception');
    check('style.css 已移除旧心里话规则（无旧五档 mood / echo / 旧进度环），保留 .note-bell 与 heart-receive',
      !mainCss.includes('note-read--dawn') && !mainCss.includes('note-write__echo')
      && !mainCss.includes('.note-read__dismiss-ring')
      && mainCss.includes('.note-bell') && mainCss.includes('heart-receive'),
      'style.css leftover');
    const styleIdx = indexHtml.indexOf('/css/style.css');
    const motionIdx = indexHtml.indexOf('/css/note-motion.css');
    check('index.html 在 style.css 之后引入 note-motion.css，阅读态 R2 新结构齐全、无任何关闭入口且无 #noteEcho',
      styleIdx >= 0 && motionIdx > styleIdx
      && !indexHtml.includes('id="noteReadClose"')
      && !indexHtml.includes('note-read__close')
      && indexHtml.includes('id="noteReadWax"')
      && indexHtml.includes('note-read__letter')
      && indexHtml.includes('note-read__scene')
      && indexHtml.includes('id="noteAction"')
      && indexHtml.includes('id="noteHint"')
      && indexHtml.includes('rx="27"')
      && !indexHtml.includes('id="noteEcho"'),
      `styleIdx=${styleIdx} motionIdx=${motionIdx}`);
    check('旧模块 public/js/text-to-heart.js 已删除，messages.js 引用 note-motion.js',
      !existsSync(join(PUBLIC, 'js/text-to-heart.js'))
      && msgSrc.includes("from './note-motion.js'")
      && !msgSrc.includes('text-to-heart'),
      'stale module reference');
    check('messages.js 保留光珠驱动（chargeFx.update）与逐字点亮、阅读态无关闭入口（无 readCloseBtn / 仅写入态可 ESC 或点遮罩关闭）、长文自适应 fitReadLetter、无印章/外圈暖光/is-charging/珍藏 toast、长按完成先于释放冻结',
      msgSrc.includes('chargeFx.update(progress)')
      && !msgSrc.includes('is-charging')
      && !msgSrc.includes('actionEl')
      && !msgSrc.includes('note-read__seal')
      && !msgSrc.includes('note-read__dismiss-glow')
      && !msgSrc.includes('note-read__dismiss-warmring')
      && !msgSrc.includes('阅后即焚 · 这条心里话化作星光啦')
      && !msgSrc.includes('readCloseBtn')
      && !msgSrc.includes('noteReadClose')
      && msgSrc.includes('writePane && !writePane.hidden')
      && msgSrc.includes('function fitReadLetter()')
      && msgSrc.includes('scheduleReadFit()')
      && msgSrc.includes('isPressing = false; // 仪式已接管'),
      'messages.js charge/close/fit contract');
    check('定版精简静态守卫：index.html/note-motion.css 去掉白圈粉心与外圈暖光、无阅读态关闭按钮、仅保留紧贴按钮进度环（rx=27）与 W1/R2 桃心封缄；珍藏起点取封缄桃心中心（closest(.note-read) 挂仪式类）；支持长文分档',
      !indexHtml.includes('note-read__seal')
      && !indexHtml.includes('note-read__dismiss-glow')
      && !indexHtml.includes('note-read__dismiss-warmring')
      && indexHtml.includes('note-read__dismiss-ring')
      && !nmCss.includes('.note-read__seal')
      && !nmCss.includes('.note-read__close')
      && !nmCss.includes('is-charging')
      && !nmCss.includes('note-read__dismiss-glow')
      && !nmCss.includes('note-read__dismiss-warmring')
      && !nmCss.includes('stage-receive')
      && nmCss.includes('.note-read__dismiss-ring')
      && nmCss.includes('.note-read__wax')
      && nmCss.includes('.note-write__wax')
      && nmCss.includes('.note-read__letter.fit-compact')
      && nmCss.includes('.note-read__letter.fit-tight')
      && nmCss.includes('.note-read__content--scroll')
      && nmJs.includes("querySelector('.note-read__wax')")
      && nmJs.includes("textEl.closest('.note-read')")
      && nmJs.includes('const sx = waxBox')
      && nmJs.includes('const sy = waxBox')
      && !nmJs.includes('stageEl'),
      'seal/glow/wax/fit guard');
    check('note-motion.js 发送帧与珍藏帧均有异常兜底（force 收尾），messages.js 发送/珍藏启动均在 try/catch 内',
      nmJs.includes('发送动效异常，强制收尾') && nmJs.includes('珍藏动效异常，强制收尾')
      && /try \{\s*runNoteCherish\(/.test(msgSrc)
      && msgSrc.includes('发送动效启动失败，降级继续发送')
      && msgSrc.includes('珍藏动效启动失败，强制收尾'),
      'error safety net');
  }

  /* ───────────── ① reduced-motion 降级 ───────────── */
  console.log('=== ① reduced-motion：同步收尾（onArrive → done），不建动画节点 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors, { reducedMotion: 'reduce' });
    const out = await page.evaluate(() => {
      const events = [];
      window.__nm.runNoteCherish({
        root: document.body,
        textEl: document.getElementById('noteContent'),
        heartEl: document.getElementById('anniHeart'),
        onModalFade: () => events.push('modalFade'),
        onArrive: () => events.push('arrive'),
        done: () => events.push('done'),
      });
      return {
        reduceMatches: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        events,
        layers: document.querySelectorAll('.nm-layer').length,
        canvas: document.querySelectorAll('canvas').length,
        stage: document.querySelectorAll('.cherish-stage').length,
        ceremony: document.getElementById('noteRead').classList.contains('note-read--ceremony'),
        erode: document.getElementById('noteContent').classList.contains('note-read__content--erode'),
        bodyStageOn: document.body.classList.contains('cherish-stage-on'),
      };
    });
    check('reduced-motion 命中', out.reduceMatches === true, JSON.stringify(out));
    check('降级路径同步完成：仅 onArrive → done（无 onModalFade）',
      JSON.stringify(out.events) === JSON.stringify(['arrive', 'done']), JSON.stringify(out.events));
    check('降级路径不创建动效层/舞台层/canvas，不加仪式 class（不卡死、不残留）',
      out.layers === 0 && out.canvas === 0 && out.stage === 0
      && out.ceremony === false && out.erode === false && out.bodyStageOn === false,
      JSON.stringify(out));
    await context.close();
  }

  /* ───────────── ② textEl 缺失降级 ───────────── */
  console.log('=== ② textEl 缺失：立即回调收尾（done 必达，避免 ceremonyRunning 卡死）===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    const out = await page.evaluate(() => {
      const events = [];
      window.__nm.runNoteCherish({
        root: document.body,
        textEl: null,
        heartEl: document.getElementById('anniHeart'),
        onModalFade: () => events.push('modalFade'),
        onArrive: () => events.push('arrive'),
        done: () => events.push('done'),
      });
      return {
        events,
        nodes: document.querySelectorAll('.nm-layer, .cherish-stage, canvas').length,
      };
    });
    check('textEl 缺失走降级：onArrive → done，无动画节点',
      JSON.stringify(out.events) === JSON.stringify(['arrive', 'done']) && out.nodes === 0,
      JSON.stringify(out));
    await context.close();
  }

  /* ───────────── ③ 正常珍藏动效（真实 1× 时序约 4.05s）───────────── */
  console.log('=== ③ 正常珍藏：节点/回调顺序/暗场交接/熄灭/清理（真实时序）===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    const start = await page.evaluate(() => {
      const modal = document.getElementById('noteModal');
      const textEl = document.getElementById('noteContent');
      const heartEl = document.getElementById('anniHeart');
      window.__ev = { events: [], samples: {}, errors: [], phases: [] };
      const t0 = performance.now();
      const record = (name) => {
        window.__ev.events.push(name);
        window.__ev.samples[name] = Math.round(performance.now() - t0);
      };
      const watch = () => {
        const layer = document.querySelector('.nm-layer--cherish');
        const phase = layer ? layer.dataset.phase : null;
        const last = window.__ev.phases[window.__ev.phases.length - 1];
        if (phase && (!last || last.phase !== phase)) {
          const chars = [...textEl.querySelectorAll('.note-read__char')];
          window.__ev.phases.push({
            phase,
            t: Math.round(performance.now() - t0),
            modalVisible: !modal.hidden && modal.classList.contains('note-modal--show'),
            bodyStageOn: document.body.classList.contains('cherish-stage-on'),
            charsAllFaded: chars.length > 0 && chars.every((c) => c.style.opacity === '0'),
            clouds: layer.querySelectorAll('.nm-sprite--cloud').length,
            rings: layer.querySelectorAll('.nm-ring').length,
            glow: layer.querySelectorAll('.nm-glow').length,
            sealDom: !!document.querySelector('.note-read__seal'),
          });
        }
        if (!document.querySelector('.nm-layer--cherish') && window.__ev.events.includes('done')) return;
        requestAnimationFrame(watch);
      };
      window.__nm.runNoteCherish({
        root: document.body,
        textEl,
        heartEl,
        onModalFade: () => {
          record('modalFade');
          const stage = document.querySelector('.cherish-stage');
          const layer = document.querySelector('.nm-layer--cherish');
          window.__ev.samples.atFade = {
            modalVisible: !modal.hidden && modal.classList.contains('note-modal--show'),
            stageExists: !!stage,
            stageOpacity: stage ? stage.style.opacity : null,
            bodyStageOn: document.body.classList.contains('cherish-stage-on'),
            layerPhase: layer ? layer.dataset.phase : null,
          };
          modal.classList.remove('note-modal--show');
          modal.hidden = true;
        },
        onArrive: () => {
          record('arrive');
          const layer = document.querySelector('.nm-layer--cherish');
          window.__ev.samples.atArrive = {
            layerExists: !!layer,
            layerPhase: layer ? layer.dataset.phase : null,
          };
          requestAnimationFrame(() => {
            window.__ev.samples.afterArrive = {
              heartSoft: document.querySelectorAll('.nm-sprite--heart-soft').length,
              star: document.querySelectorAll('.nm-sprite--star').length,
            };
          });
        },
        done: () => {
          record('done');
          const stage = document.querySelector('.cherish-stage');
          window.__ev.samples.atDone = {
            layerExists: !!document.querySelector('.nm-layer--cherish'),
            canvasExists: !!document.querySelector('canvas'),
            erode: textEl.classList.contains('note-read__content--erode'),
            ceremony: document.getElementById('noteRead').classList.contains('note-read--ceremony'),
            charsAllReset: [...textEl.querySelectorAll('.note-read__char')]
              .every((c) => c.style.opacity === ''),
            bodyStageOn: document.body.classList.contains('cherish-stage-on'),
            stageExists: !!stage,
            stageOpacity: stage ? stage.style.opacity : null,
          };
        },
      });
      requestAnimationFrame(watch);
      const layer = document.querySelector('.nm-layer--cherish');
      const stage = document.querySelector('.cherish-stage');
      const ls = layer ? getComputedStyle(layer) : null;
      const ss = stage ? getComputedStyle(stage) : null;
      return {
        charSpansImmediate: textEl.querySelectorAll('.note-read__char').length,
        sealDomCount: document.querySelectorAll('.note-read__seal').length,
        canvasCount: document.querySelectorAll('canvas').length,
        layerCount: document.querySelectorAll('.nm-layer--cherish').length,
        layerPhase: layer ? layer.dataset.phase : null,
        layerStyle: layer ? {
          position: ls.position,
          zIndex: ls.zIndex,
          pointerEvents: ls.pointerEvents,
          left: ls.left,
          top: ls.top,
          overflow: ls.overflow,
        } : null,
        stageExists: !!stage,
        stageInBody: stage ? stage.parentElement === document.body : false,
        stageOpacity: stage ? stage.style.opacity : null,
        stageComputedOpacity: ss ? ss.opacity : null,
        stageZ: ss ? ss.zIndex : null,
        erodeImmediate: textEl.classList.contains('note-read__content--erode'),
        ceremonyImmediate: document.getElementById('noteRead').classList.contains('note-read--ceremony'),
        bodyStageImmediate: document.body.classList.contains('cherish-stage-on'),
      };
    });
    check('起始为已创建的 3 个 .note-read__char 字符 span，且阅读态无 .note-read__seal 印章 DOM',
      start.charSpansImmediate === 3 && start.sealDomCount === 0, JSON.stringify(start));
    check('起始创建全屏动效层 .nm-layer--cherish：fixed / z-index 300 / pointer-events none / inset 0 / phase=erode / 无 canvas',
      start.layerCount === 1 && start.layerPhase === 'erode' && start.canvasCount === 0 && start.layerStyle
      && start.layerStyle.position === 'fixed' && start.layerStyle.zIndex === '300'
      && start.layerStyle.pointerEvents === 'none' && start.layerStyle.left === '0px'
      && start.layerStyle.top === '0px' && start.layerStyle.overflow === 'hidden',
      JSON.stringify({ layerStyle: start.layerStyle, phase: start.layerPhase, layerCount: start.layerCount }));
    check('起始挂载 .cherish-stage 舞台层到 body（初始 opacity 0、z-index 150），加 erode 与父级 ceremony class，暗场尚未落位',
      start.stageExists === true && start.stageInBody === true
      && start.stageZ === '150' && start.stageComputedOpacity === '0'
      && start.erodeImmediate === true && start.ceremonyImmediate === true
      && start.bodyStageImmediate === false,
      JSON.stringify(start));

    await page.waitForFunction(() => window.__ev.events.includes('done'), null, { timeout: 12000 });
    // 让 afterArrive 的 rAF 采样落定
    await page.waitForFunction(() => !!window.__ev.samples.afterArrive, null, { timeout: 2000 });
    const after = await page.evaluate(() => ({
      events: window.__ev.events,
      samples: window.__ev.samples,
      phases: window.__ev.phases,
    }));
    check('回调顺序严格唯一：onModalFade → onArrive → done（各一次）',
      JSON.stringify(after.events) === JSON.stringify(['modalFade', 'arrive', 'done']),
      JSON.stringify(after.events));
    const sealPhase = after.phases.find((p) => p.phase === 'seal');
    check('第一收点（phase=seal，原印章位置）：弹窗仍可见 + 光爆/波纹环/小云朵已生成 + 无印章 DOM + 逐字已全部熄灭 + 舞台态尚未出现',
      !!sealPhase && sealPhase.modalVisible === true && sealPhase.bodyStageOn === false
      && sealPhase.charsAllFaded === true && sealPhase.sealDom === false
      && sealPhase.clouds >= 5 && sealPhase.rings > 0 && sealPhase.glow > 0,
      JSON.stringify(sealPhase));
    check('暗场交接（onModalFade）：舞台层 opacity=1、body 挂 cherish-stage-on、动效层进入 stage 段（先落位再关弹窗）',
      after.samples.atFade && after.samples.atFade.modalVisible === true
      && after.samples.atFade.stageExists === true
      && after.samples.atFade.stageOpacity === '1' && after.samples.atFade.bodyStageOn === true
      && after.samples.atFade.layerPhase === 'stage',
      JSON.stringify(after.samples.atFade));
    check('第二收点（onArrive）：动效层在场且 phase=arrive，随后生成小桃心/小星飘散 sprite',
      after.samples.atArrive && after.samples.atArrive.layerExists === true
      && after.samples.atArrive.layerPhase === 'arrive'
      && after.samples.afterArrive && after.samples.afterArrive.heartSoft > 0,
      JSON.stringify({ atArrive: after.samples.atArrive, afterArrive: after.samples.afterArrive }));
    check('done 收尾：动效层已移除、无 canvas、erode/ceremony class 清理、字符 opacity 复原、body 舞台态移除且舞台 opacity=0',
      after.samples.atDone && after.samples.atDone.layerExists === false
      && after.samples.atDone.canvasExists === false
      && after.samples.atDone.erode === false && after.samples.atDone.ceremony === false
      && after.samples.atDone.charsAllReset === true && after.samples.atDone.bodyStageOn === false
      && after.samples.atDone.stageOpacity === '0',
      JSON.stringify(after.samples.atDone));
    const phaseSeq = after.phases.map((p) => p.phase);
    const expectedSeq = ['erode', 'form', 'beat', 'absorb', 'seal', 'stage', 'seed', 'arrive', 'out'];
    check('动效 phase 顺序完整：erode → form → beat → absorb → seal → stage → seed → arrive → out',
      JSON.stringify(phaseSeq) === JSON.stringify(expectedSeq), JSON.stringify(phaseSeq));
    const timingsOk = !!sealPhase && sealPhase.t > 2400 && sealPhase.t < 3100
      && after.samples.modalFade > sealPhase.t
      && after.samples.arrive > after.samples.modalFade
      && after.samples.done > after.samples.arrive
      && after.samples.done > 3900 && after.samples.done < 5200;
    check('阶段时序单调递增且符合 4.05s 新节奏（第一收点≈2.6s 早于弹窗淡出≈3.05s、早于第二收点≈3.62s、done≈4.05s）',
      timingsOk, JSON.stringify({ seal: sealPhase && sealPhase.t, samples: after.samples }));

    // 舞台层在 endStage 的 420ms 定时器后从 DOM 摘除
    await page.waitForFunction(() => !document.querySelector('.cherish-stage'), null, { timeout: 3000 });
    const cleaned = await page.evaluate(() => ({
      stage: document.querySelectorAll('.cherish-stage').length,
      layer: document.querySelectorAll('.nm-layer').length,
      canvas: document.querySelectorAll('canvas').length,
    }));
    check('动画结束后舞台层/动效层/canvas 全部从 DOM 摘除（无视觉残留）',
      cleaned.stage === 0 && cleaned.layer === 0 && cleaned.canvas === 0, JSON.stringify(cleaned));
    await context.close();
  }

  /* ───────────── ④ 发送动效（真实 1× 时序约 1.65s）───────────── */
  console.log('=== ④ 发送动效：press → pop → flight → receive，onArrived 先于 onDone ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    const start = await page.evaluate(() => {
      const sendBtn = document.getElementById('noteSend');
      const heartEl = document.getElementById('anniHeart');
      document.getElementById('noteWrite').hidden = false;
      window.__sendEv = [];
      window.__sendSamples = {};
      window.__sendStart = performance.now();
      const handle = window.__nm.runNoteSend({
        root: document.body,
        sendBtn,
        heartEl,
        badgeEl: null,
        onArrived: () => {
          window.__sendEv.push('arrived');
          const layer = document.querySelector('.nm-layer--send');
          window.__sendSamples.atArrived = {
            layerExists: !!layer,
            phase: layer ? layer.dataset.phase : null,
          };
        },
        onDone: () => {
          window.__sendEv.push('done');
          window.__sendSamples.atDone = {
            layerExists: !!document.querySelector('.nm-layer--send'),
            elapsed: Math.round(performance.now() - window.__sendStart),
          };
        },
      });
      const layer = document.querySelector('.nm-layer--send');
      const cs = layer ? getComputedStyle(layer) : null;
      return {
        handleHasCancel: !!(handle && typeof handle.cancel === 'function'),
        layerCount: document.querySelectorAll('.nm-layer--send').length,
        phase: layer ? layer.dataset.phase : null,
        children: layer ? layer.children.length : 0,
        canvas: document.querySelectorAll('canvas').length,
        style: layer ? {
          position: cs.position,
          zIndex: cs.zIndex,
          pointerEvents: cs.pointerEvents,
        } : null,
      };
    });
    check('起始创建 .nm-layer--send：fixed / z-index 300 / pointer-events none / phase=press / 无 canvas / 有蓄力特效节点',
      start.handleHasCancel && start.layerCount === 1 && start.phase === 'press'
      && start.children > 0 && start.canvas === 0 && start.style
      && start.style.position === 'fixed' && start.style.zIndex === '300'
      && start.style.pointerEvents === 'none',
      JSON.stringify(start));

    await page.waitForFunction(() => {
      const l = document.querySelector('.nm-layer--send');
      return l && l.dataset.phase === 'flight';
    }, null, { timeout: 3000 });
    await page.waitForFunction(() => window.__sendEv.includes('done'), null, { timeout: 5000 });
    const after = await page.evaluate(() => ({
      events: window.__sendEv,
      samples: window.__sendSamples,
      layer: document.querySelectorAll('.nm-layer--send').length,
      canvas: document.querySelectorAll('canvas').length,
    }));
    check('发送回调顺序：onArrived → onDone 各一次，到达时为 receive 段',
      JSON.stringify(after.events) === JSON.stringify(['arrived', 'done'])
      && after.samples.atArrived && after.samples.atArrived.layerExists === true
      && after.samples.atArrived.phase === 'receive',
      JSON.stringify({ events: after.events, atArrived: after.samples.atArrived }));
    check('发送结束：动效层移除、无 canvas、总时长符合 ≈1.65s 节奏',
      after.layer === 0 && after.canvas === 0
      && after.samples.atDone && after.samples.atDone.layerExists === false
      && after.samples.atDone.elapsed > 1400 && after.samples.atDone.elapsed < 3200,
      JSON.stringify(after.samples.atDone));
    await context.close();
  }

  /* ───────────── ⑤ 阅读态定稿样式 + 长按充能光珠 ───────────── */
  console.log('=== ⑤ 阅读态奶油玩具样式（真实 CSS）+ createChargeFx 光珠冒头/清理 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    const readStyle = await page.evaluate(() => {
      const read = document.getElementById('noteRead');
      const content = document.getElementById('noteContent');
      const hint = document.getElementById('noteHint');
      const wax = document.getElementById('noteReadWax');
      const ring = document.querySelector('#noteDismiss .note-read__dismiss-ring rect');
      const cs = getComputedStyle(content);
      const bgEl = document.querySelector('.note-read__bg');
      return {
        bg: bgEl ? getComputedStyle(bgEl).backgroundImage : getComputedStyle(read).backgroundImage,
        color: cs.color,
        fontSize: cs.fontSize,
        hint: hint ? hint.textContent : '',
        closeCount: document.querySelectorAll('#noteReadClose, .note-read__close').length,
        waxExists: !!wax,
        waxWidth: wax ? Math.round(wax.getBoundingClientRect().width) : 0,
        sealExists: !!document.querySelector('.note-read__seal'),
        actionFx: !!document.querySelector('#noteAction .note-read__dismiss-glow')
          || !!document.querySelector('#noteAction .note-read__dismiss-warmring'),
        ringExists: !!ring,
        ringRx: ring ? ring.getAttribute('rx') : null,
      };
    });
    check('阅读态 R2 定稿样式：背景 note-read-cozy-bg.webp 虚化封窗信纸、正文 #4b3040/19px、#noteHint 仅「轻轻阅过，珍藏于心」、无任何关闭入口、无印章/外圈暖光、44px 桃心封缄、保留 rx=27 进度环',
      readStyle.bg.includes('note-read-cozy-bg.webp') && readStyle.color === 'rgb(75, 48, 64)'
      && readStyle.fontSize === '19px' && readStyle.hint === '轻轻阅过，珍藏于心'
      && readStyle.closeCount === 0 && readStyle.waxExists === true && readStyle.waxWidth === 44
      && readStyle.sealExists === false && readStyle.actionFx === false && readStyle.ringExists === true
      && readStyle.ringRx === '27',
      JSON.stringify(readStyle));
    const charge = await page.evaluate(() => {
      const fx = window.__nm.createChargeFx({ root: document.body, contentEl: document.getElementById('noteContent') });
      fx.update(0.7);
      const layer = document.querySelector('.nm-layer--charge');
      const out = {
        layerExists: !!layer,
        beads: layer ? layer.querySelectorAll('.nm-bead').length : 0,
        stars: layer ? layer.querySelectorAll('.nm-sprite--star').length : 0,
        risen: layer ? layer.querySelectorAll('.nm-rise').length : 0,
        pointerEvents: layer ? getComputedStyle(layer).pointerEvents : null,
        zIndex: layer ? getComputedStyle(layer).zIndex : null,
      };
      fx.update(1);
      out.afterMore = document.querySelectorAll('.nm-layer--charge .nm-rise').length;
      fx.reset();
      out.afterReset = document.querySelectorAll('.nm-layer--charge').length;
      return out;
    });
    check('长按充能光珠：点亮字面冒头 .nm-bead/.nm-sprite--star（ppm 递增），全屏层 z300 pointer-events none，reset 移除',
      charge.layerExists === true && charge.risen > 0 && charge.beads > 0 && charge.stars > 0
      && charge.pointerEvents === 'none' && charge.zIndex === '300'
      && charge.afterMore >= charge.risen && charge.afterReset === 0,
      JSON.stringify(charge));
    await context.close();
  }

  const cleanErrors = pageErrors.filter((e) => !/favicon/i.test(e));
  check('页面加载/执行零 pageerror', cleanErrors.length === 0, cleanErrors.slice(0, 3).join(' | '));
  if (!guard.assertClean()) {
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

console.log(`\n== 珍藏/发送动效组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
