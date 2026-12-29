#!/usr/bin/env node
/**
 * 心里话 · 珍藏仪式 v3 动画契约组件测试（夜间 E2E 分层 P1 后续轮，PR 门禁 Node 回归，
 * **不连库、不登录、零网络**）。
 *
 * 背景：
 *   test_note_ceremony.py 保留双账号真库 + Realtime 铃声/翻页/阅后即焚旅程；而
 *   public/js/text-to-heart.js 的动画状态机（阶段回调顺序 / 暗场交接先后 / 逐字熄灭 /
 *   canvas 与舞台层生命周期 / reduced-motion 与空文本降级 / 清理收尾）是纯客户端确定性行为，
 *   且是「收点被弹窗淡出吞掉」「弹窗提前关闪白」「done 不达导致留言不焚毁」这类事故的源头。
 *   这里用本地静态台架 + 真实产品模块 text-to-heart.js + 真实 style.css，在真实时序下驱动：
 *     · reduced-motion（context reducedMotion=reduce）：同步走 onStageArrive → onArrive → done，
 *       不创建 canvas/舞台层、不加仪式 class
 *     · textEl 缺失 / 文本为空：同样立即收尾（不卡死）
 *     · 正常动画（1× 真实时序约 5.4s，一次性验证）：
 *       - 同步起始：全屏 canvas（fixed / inset 0 / pointer-events none / z-index 300 / dpr 尺寸）、
 *         .cherish-stage 舞台层、.note-read__content--erode 与父级 .note-read--ceremony
 *       - 纯文本节点自动拆分为 .note-read__char 字符 span（兜底自拆路径）
 *       - 回调顺序严格为 onStageArrive → onModalFade → onArrive → done，各只触发一次
 *       - 第一收点（onStageArrive）时：弹窗仍可见、全部字符已熄灭（opacity=0）
 *       - 暗场交接（onModalFade）时：.cherish-stage 已落位（opacity=1）+ body.cherish-stage-on
 *         （舞台先落位再放弹窗淡出，反序会闪白）
 *       - 第二收点（onArrive）时：3 个 .mini-heart 已挂到 body
 *       - done 后：canvas 移除、文字 class 清理、字符 opacity 复原；舞台层随后淡出并摘除
 *   真实 E2E 仍保留：发送路径两段收点、铃铛首亮入场 class、阅读态、长按逐字点亮样式、
 *   印章接收 class、弹窗真实隐藏、顶栏 heart--receive、阅后即焚（重载铃铛熄灭）与多条翻页。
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
};
const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>note ceremony harness</title>
<link rel="stylesheet" href="/css/style.css">
<style>
  body { margin: 0; background: #fdfbf9; font-family: -apple-system, "PingFang SC", sans-serif; }
  #noteModal { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(20, 16, 24, .35); }
  #noteModal[hidden] { display: none; }
  .note-read { width: 340px; }
  .note-read__content { width: 300px; margin: 200px auto 0; font-size: 18px; line-height: 32px; }
  .note-read__dismiss { position: fixed; left: 170px; top: 560px; width: 44px; height: 44px; }
  .topbar__heart { position: fixed; right: 16px; top: 16px; width: 36px; height: 36px; }
  .cherish-stage { position: fixed; inset: 0; z-index: 290; pointer-events: none; background: #2a1420; opacity: 0; transition: opacity .25s; }
</style>
</head><body>
<div id="noteModal">
  <div class="note-read" id="noteRead">
    <div class="note-read__content" id="noteContent">心里话</div>
    <button class="note-read__dismiss" id="noteDismiss" type="button"></button>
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
    window.__tth = await import('/js/text-to-heart.js');
  });
  return { context, page };
}

const pageErrors = [];
let browser;
try {
  browser = await chromium.launch();
  const guard = guardReadOnly();

  /* ───────────── ① reduced-motion 降级 ───────────── */
  console.log('=== ① reduced-motion：同步收尾（onStageArrive → onArrive → done），不建动画节点 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors, { reducedMotion: 'reduce' });
    const out = await page.evaluate(() => {
      const events = [];
      window.__tth.textToHeart({
        textEl: document.getElementById('noteContent'),
        stageEl: document.getElementById('noteDismiss'),
        heartEl: document.getElementById('anniHeart'),
        onStageArrive: () => events.push('stageArrive'),
        onModalFade: () => events.push('modalFade'),
        onArrive: () => events.push('arrive'),
        done: () => events.push('done'),
      });
      return {
        reduceMatches: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        events,
        canvas: document.querySelectorAll('canvas').length,
        stage: document.querySelectorAll('.cherish-stage').length,
        ceremony: document.getElementById('noteRead').classList.contains('note-read--ceremony'),
        erode: document.getElementById('noteContent').classList.contains('note-read__content--erode'),
      };
    });
    check('reduced-motion 命中', out.reduceMatches === true, JSON.stringify(out));
    check('降级路径同步完成：仅 onStageArrive → onArrive → done（无 onModalFade）',
      JSON.stringify(out.events) === JSON.stringify(['stageArrive', 'arrive', 'done']), JSON.stringify(out.events));
    check('降级路径不创建 canvas / 舞台层，不加仪式 class（不卡死、不残留）',
      out.canvas === 0 && out.stage === 0 && out.ceremony === false && out.erode === false,
      JSON.stringify(out));
    await context.close();
  }

  /* ───────────── ② textEl 缺失 / 空文本降级 ───────────── */
  console.log('=== ② textEl 缺失 / 空文本：立即回调收尾（done 必达，避免 ceremonyRunning 卡死）===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    const out = await page.evaluate(() => {
      const run = (opts) => {
        const events = [];
        window.__tth.textToHeart({
          stageEl: document.getElementById('noteDismiss'),
          heartEl: document.getElementById('anniHeart'),
          onStageArrive: () => events.push('stageArrive'),
          onModalFade: () => events.push('modalFade'),
          onArrive: () => events.push('arrive'),
          done: () => events.push('done'),
          ...opts,
        });
        return events;
      };
      const missing = run({ textEl: null });
      const blankEl = document.createElement('div');
      blankEl.textContent = '   ';
      const blank = run({ textEl: blankEl });
      return { missing, blank, nodes: document.querySelectorAll('.cherish-stage, canvas').length };
    });
    check('textEl 缺失走降级：onStageArrive → onArrive → done，无动画节点',
      JSON.stringify(out.missing) === JSON.stringify(['stageArrive', 'arrive', 'done']) && out.nodes === 0,
      JSON.stringify(out));
    check('文本为空走降级：同样立即收尾、不进入 5s 动画',
      JSON.stringify(out.blank) === JSON.stringify(['stageArrive', 'arrive', 'done']), JSON.stringify(out.blank));
    await context.close();
  }

  /* ───────────── ③ 正常动画状态机（真实 1× 时序约 5.4s）───────────── */
  console.log('=== ③ 正常仪式：节点/回调顺序/暗场交接/熄灭/清理（真实时序）===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    const start = await page.evaluate(() => {
      const modal = document.getElementById('noteModal');
      const textEl = document.getElementById('noteContent');
      const stageEl = document.getElementById('noteDismiss');
      const heartEl = document.getElementById('anniHeart');
      window.__ev = { events: [], samples: {}, errors: [] };
      const t0 = performance.now();
      const record = (name) => {
        window.__ev.events.push(name);
        window.__ev.samples[name] = Math.round(performance.now() - t0);
      };
      window.__tth.textToHeart({
        textEl,
        stageEl,
        heartEl,
        onStageArrive: () => {
          record('stageArrive');
          const chars = [...textEl.querySelectorAll('.note-read__char')];
          window.__ev.samples.atStage = {
            modalVisible: !modal.hidden,
            charCount: chars.length,
            charsAllFaded: chars.length > 0 && chars.every((c) => c.style.opacity === '0'),
          };
        },
        onModalFade: () => {
          record('modalFade');
          const stage = document.querySelector('.cherish-stage');
          window.__ev.samples.atFade = {
            modalVisible: !modal.hidden,
            stageExists: !!stage,
            stageOpacity: stage ? stage.style.opacity : null,
            bodyStageOn: document.body.classList.contains('cherish-stage-on'),
          };
          modal.hidden = true;
        },
        onArrive: () => {
          record('arrive');
        },
        done: () => {
          record('done');
          const canvas = document.querySelector('canvas');
          window.__ev.samples.atDone = {
            canvasExists: !!canvas,
            erode: textEl.classList.contains('note-read__content--erode'),
            ceremony: document.getElementById('noteRead').classList.contains('note-read--ceremony'),
            charsAllReset: [...textEl.querySelectorAll('.note-read__char')]
              .every((c) => c.style.opacity === ''),
            bodyStageOn: document.body.classList.contains('cherish-stage-on'),
            stageOpacity: document.querySelector('.cherish-stage')?.style.opacity || null,
            miniHearts: document.querySelectorAll('.mini-heart').length,
          };
        },
      });
      const canvas = document.body.querySelector('canvas');
      const stage = document.querySelector('.cherish-stage');
      const cs = canvas ? getComputedStyle(canvas) : null;
      return {
        charSpansImmediate: textEl.querySelectorAll('.note-read__char').length,
        canvasCount: document.querySelectorAll('canvas').length,
        canvasStyle: canvas ? {
          position: cs.position,
          zIndex: cs.zIndex,
          pointerEvents: cs.pointerEvents,
          left: cs.left,
          top: cs.top,
          width: canvas.width,
          height: canvas.height,
        } : null,
        expectedCanvas: { width: innerWidth * Math.min(devicePixelRatio || 1, 2), height: innerHeight * Math.min(devicePixelRatio || 1, 2) },
        stageExists: !!stage,
        erodeImmediate: textEl.classList.contains('note-read__content--erode'),
        ceremonyImmediate: document.getElementById('noteRead').classList.contains('note-read--ceremony'),
        bodyStageImmediate: document.body.classList.contains('cherish-stage-on'),
      };
    });
    check('起始即拆分纯文本为 3 个 .note-read__char 字符 span（兜底自拆路径）',
      start.charSpansImmediate === 3, JSON.stringify(start));
    check('起始创建全屏 canvas：fixed / z-index 300 / pointer-events none / inset 0 / 尺寸=视口×dpr',
      start.canvasCount === 1 && start.canvasStyle
      && start.canvasStyle.position === 'fixed' && start.canvasStyle.zIndex === '300'
      && start.canvasStyle.pointerEvents === 'none' && start.canvasStyle.left === '0px'
      && start.canvasStyle.top === '0px'
      && start.canvasStyle.width === start.expectedCanvas.width
      && start.canvasStyle.height === start.expectedCanvas.height,
      JSON.stringify(start.canvasStyle));
    check('起始挂载 .cherish-stage 舞台层，加 erode 与父级 ceremony class，暗场尚未落位',
      start.stageExists === true && start.erodeImmediate === true
      && start.ceremonyImmediate === true && start.bodyStageImmediate === false,
      JSON.stringify(start));

    await page.waitForFunction(() => window.__ev.events.includes('done'), null, { timeout: 15000 });
    const after = await page.evaluate(() => ({
      events: window.__ev.events,
      samples: window.__ev.samples,
      errors: window.__ev.errors,
    }));
    check('回调顺序严格唯一：onStageArrive → onModalFade → onArrive → done（各一次）',
      JSON.stringify(after.events) === JSON.stringify(['stageArrive', 'modalFade', 'arrive', 'done']),
      JSON.stringify(after.events));
    check('第一收点（onStageArrive）：弹窗仍可见（收点可见不被淡出吞掉）+ 逐字已全部熄灭',
      after.samples.atStage && after.samples.atStage.modalVisible === true
      && after.samples.atStage.charCount === 3 && after.samples.atStage.charsAllFaded === true,
      JSON.stringify(after.samples.atStage));
    check('暗场交接（onModalFade）：舞台层已存在且 opacity=1、body 挂 cherish-stage-on（先落位再关弹窗）',
      after.samples.atFade && after.samples.atFade.stageExists === true
      && after.samples.atFade.stageOpacity === '1' && after.samples.atFade.bodyStageOn === true,
      JSON.stringify(after.samples.atFade));
    check('第二收点（onArrive）触发的 3 个 .mini-heart 已挂到 body（done 时仍在场）',
      after.samples.atDone && after.samples.atDone.miniHearts === 3,
      JSON.stringify(after.samples.atDone));
    check('done 收尾：canvas 已移除、erode/ceremony class 清理、字符 opacity 复原、body 舞台态移除且舞台 opacity=0',
      after.samples.atDone && after.samples.atDone.canvasExists === false
      && after.samples.atDone.erode === false && after.samples.atDone.ceremony === false
      && after.samples.atDone.charsAllReset === true && after.samples.atDone.bodyStageOn === false
      && after.samples.atDone.stageOpacity === '0',
      JSON.stringify(after.samples.atDone));
    const timingsOk = after.samples.stageArrive > 2500 && after.samples.modalFade > after.samples.stageArrive
      && after.samples.arrive > after.samples.modalFade && after.samples.done > after.samples.arrive;
    check('阶段时序单调递增（第一收点早于弹窗淡出、早于第二收点、done 最后）',
      timingsOk, JSON.stringify(after.samples));

    // 舞台层在 endStage 的 750ms 定时器后从 DOM 摘除（另加 .mini-heart 1300ms 摘除）
    await page.waitForFunction(() => !document.querySelector('.cherish-stage'), null, { timeout: 3000 });
    await page.waitForFunction(() => document.querySelectorAll('.mini-heart').length === 0, null, { timeout: 3000 });
    const cleaned = await page.evaluate(() => ({
      stage: document.querySelectorAll('.cherish-stage').length,
      miniHearts: document.querySelectorAll('.mini-heart').length,
      canvas: document.querySelectorAll('canvas').length,
    }));
    check('动画结束后舞台层/迷你心/canvas 全部从 DOM 摘除（无视觉残留）',
      cleaned.stage === 0 && cleaned.miniHearts === 0 && cleaned.canvas === 0, JSON.stringify(cleaned));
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

console.log(`\n== 珍藏仪式动画组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
