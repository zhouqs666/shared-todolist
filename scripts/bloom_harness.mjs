/**
 * 花房舞台组件测试共享台架（夜间 E2E 分层 P1 后续轮，PR 门禁 Node 回归）。
 *
 * 静态台架直接加载产品真实模块（/js/bloom.js 及其真实依赖链：bloom-canvas-fx.js /
 * bloom-visitor.js / bloom-test-tools.js / heart-flight.js / style.css 等），仅把数据层
 * /js/db.js 与 /js/supabase.js 替换为内存 stub（零网络、零数据库、零登录）。
 * 用于承接夜间 test_bloom_stage.py 中四时场景 / Canvas 粒子与彩蛋 / 照料轮播 /
 * 送花面板 / 测试工具面板 / 降级通道 / 白名单 CSS / 浇灌 FX 等组件层断言。
 * 页面通过 guardReadOnly() 走只读守卫（任何误发的 Supabase 写请求都会被阻断）。
 */
import { chromium } from 'playwright';
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardReadOnly } from './_lib-readonly-guard.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');

const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

const DB_STUB = String.raw`
const S = () => window.__bloomStub;
const withOk = (extra) => Object.assign(S().snapshot(), { ok: true }, extra || {});
export const db = {
  async bloomDailyLogin() { const d = S().snapshot(); d.granted = false; return d; },
  async bloomGetState() { return S().snapshot(); },
  async bloomTodoReward() { return S().snapshot(); },
  async bloomFeed(kind) {
    const r = S().feed(kind);
    return Object.assign(S().snapshot(), r || {});
  },
  async bloomArchive() { return S().archive(); },
  async bloomOpenSeedbag() { return S().openSeedbag(); },
  async bloomTestReset() { return S().testReset(); },
  async bloomReleaseVisitor() { return S().releaseVisitor(); },
  async bloomSendGift(speciesId) { return S().sendGift(speciesId); },
  async bloomAcceptGift(giftId) { return S().acceptGift(giftId); },
  async bloomVisitorTestSet(kind, opts) { return S().visitorTestSet(kind, opts); },
  async listProfiles() { return S().profiles(); },
  async listNotes() { return []; },
  async markNoteRead() { return {}; },
  async deleteNote() {},
};
`;

const SB_STUB = String.raw`
export const CURRENT_ENV = 'test';
export const ENV_OVERRIDE_KEY = 'app_env';
export const IS_TEST_CHANNEL = true;
const chans = [];
export const supabase = {
  getChannels() { return chans.slice(); },
  channel(name) {
    const ch = {
      topic: 'realtime:' + name,
      name,
      handlers: [],
      on(evt, filter, cb) { this.handlers.push({ evt, filter, cb }); return this; },
      subscribe() { this.subscribed = true; if (window.__bloomStub) window.__bloomStub.channels.push(this); return this; },
    };
    chans.push(ch);
    return ch;
  },
  removeChannel(ch) { const i = chans.indexOf(ch); if (i >= 0) chans.splice(i, 1); },
  from() {
    const res = { data: [], error: null };
    return {
      select: () => Promise.resolve(res),
      insert: () => Promise.resolve({ data: null, error: null }),
      update: () => ({ eq: () => Promise.resolve({ error: null }) }),
      delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
    };
  },
  auth: { getSession: async () => ({ data: { session: { user: { id: 'u-alpha' } } } }) },
  rpc: async () => ({ data: null, error: null }),
};
`;

const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN" class="e2e-stable"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>bloom scene component harness</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="/css/style.css">
</head><body>
<button id="bloomEntry" type="button" hidden style="position:fixed;top:8px;left:8px;z-index:20"><span id="bloomEntryArt"></span></button>
<div id="anniHeart" class="topbar__heart" style="position:fixed;top:8px;right:8px;width:24px;height:24px"></div>
<script>
(function () {
  var clone = function (v) { return JSON.parse(JSON.stringify(v)); };
  var iso = function (ms) { return new Date(ms).toISOString(); };
  var shDay = function (ms) { return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10); };
  var S = {
    viewer: 'u-alpha',
    // 服务端桩的「今日」= 当前（假时钟）上海自然日；切场景改月份时访客仍算今日
    get day() { return shDay(Date.now()); },
    state: { phase: 'planted', species: 'rose', nutrients: 0, overflow: 0, fed: false, careEvents: [] },
    wallet: { water: 10, fertilizer: 10 },
    book: [{ species: 'rose', status: 'waiting', bloomCount: 0, firstBloomAt: null }],
    lockedCount: 29,
    visitor: { day: shDay(Date.now()), kind: null, present: false, releasedBy: null, releasedAt: null, warmth: null, monthCount: 0 },
    gift: { incoming: null, outgoingUnopened: false, sentToday: false, received: [] },
    profiles: [
      { id: 'u-alpha', username: 'e2e-alpha', display_name: 'E2E-Alpha' },
      { id: 'u-beta', username: 'e2e-beta', display_name: 'E2E-Beta' },
      { id: 'u-admin', username: 'admin', display_name: 'Admin' }
    ],
    channels: [],
    calls: { feed: [], release: [], testReset: 0, archive: 0, openSeedbag: 0, sendGift: [], acceptGift: [], visitorTestSet: [] },
    snapshot: function () {
      return clone({
        wallet: S.wallet,
        state: S.state,
        book: S.book,
        lockedCount: S.lockedCount,
        // 快照返回的访客日始终对齐桩服务端「今日」，避免切场景假时钟跨月把今日访客判成旧日
        visitor: Object.assign({}, S.visitor, { day: S.day }),
        gift: S.gift
      });
    },
    feed: function (kind) {
      S.calls.feed.push(kind);
      var key = kind === 'water' ? 'water' : 'fertilizer';
      if (S.wallet[key] <= 0) return { ok: false, reason: 'no_resource' };
      S.wallet[key] -= 1;
      var delta = kind === 'water' ? 1 : 3;
      S.state.nutrients = Math.min(30, S.state.nutrients + delta);
      S.state.careEvents.unshift({ actor: S.viewer, kind: kind === 'water' ? 'water' : 'fertilizer', at: Date.now() });
      return { ok: true };
    },
    archive: function () {
      S.calls.archive += 1;
      S.state.phase = 'seedbag';
      S.state.careEvents = [];
      return Object.assign(S.snapshot(), { ok: true });
    },
    openSeedbag: function () {
      S.calls.openSeedbag += 1;
      // 与真实 RPC 同口径：无未解锁品种（lockedCount<=0）时不落空，统一收敛到终局 done 并返回 empty_pool
      if (S.lockedCount <= 0) {
        S.state.phase = 'done';
        S.state.careEvents = [];
        return Object.assign(S.snapshot(), { ok: false, reason: 'empty_pool' });
      }
      return Object.assign(S.snapshot(), { ok: true });
    },
    testReset: function () {
      S.calls.testReset += 1;
      S.state = { phase: 'planted', species: 'rose', nutrients: 0, overflow: 0, fed: false, careEvents: [] };
      S.wallet = { water: 60, fertilizer: 60 };
      S.visitor = { day: S.day, kind: null, present: false, releasedBy: null, releasedAt: null, warmth: null, monthCount: 0 };
      S.gift = { incoming: null, outgoingUnopened: false, sentToday: false, received: [] };
      S.book = [{ species: 'rose', status: 'waiting', bloomCount: 0, firstBloomAt: null }];
      S.lockedCount = 29;
      return Object.assign(S.snapshot(), { ok: true });
    },
    releaseVisitor: function () {
      S.calls.release.push(clone(S.visitor));
      // 放走失败回滚用例：置 releaseFail=true 时模拟网络/服务端异常（db.bloomReleaseVisitor 抛出 → 回滚并提示）
      if (S.releaseFail) throw new Error('release_failed');
      if (!S.visitor.present) return Object.assign(S.snapshot(), { ok: false, reason: 'no_visitor' });
      S.visitor.present = false;
      S.visitor.releasedBy = S.viewer;
      S.visitor.releasedAt = iso(Date.now());
      S.visitor.warmth = null;
      return Object.assign(S.snapshot(), { ok: true, visitorKind: S.visitor.kind, releasedBy: S.viewer });
    },
    visitorTestSet: function (kind, opts) {
      S.calls.visitorTestSet.push({ kind: kind, opts: opts ? clone(opts) : null });
      if (kind == null) {
        S.visitor = { day: S.day, kind: null, present: false, releasedBy: null, releasedAt: null, warmth: null, monthCount: 0 };
      } else if (opts && opts.releasedBy) {
        var at = opts.releasedAt ? Date.parse(opts.releasedAt) : Date.now();
        S.visitor = {
          day: S.day, kind: kind, present: false,
          releasedBy: opts.releasedBy,
          releasedAt: opts.releasedAt || iso(at),
          warmth: opts.releasedBy === S.viewer ? null : { kind: kind, by: opts.releasedBy, at: at },
          monthCount: S.visitor.monthCount || 0
        };
      } else {
        S.visitor = { day: S.day, kind: kind, present: true, releasedBy: null, releasedAt: null, warmth: null, monthCount: S.visitor.monthCount || 0 };
      }
      return Object.assign(S.snapshot(), { ok: true });
    },
    sendGift: function (speciesId) {
      S.calls.sendGift.push(speciesId);
      if (S.gift.sentToday) return Object.assign(S.snapshot(), { ok: false, reason: 'daily_limit' });
      var row = S.book.filter(function (b) { return b.species === speciesId; })[0];
      if (!row || row.status !== 'bloomed') return Object.assign(S.snapshot(), { ok: false, reason: 'not_bloomed' });
      S.gift.sentToday = true;
      S.gift.outgoingUnopened = true;
      return Object.assign(S.snapshot(), { ok: true });
    },
    acceptGift: function (giftId) {
      S.calls.acceptGift.push(giftId);
      if (!S.gift.incoming || S.gift.incoming.id !== giftId) return Object.assign(S.snapshot(), { ok: false, reason: 'not_found' });
      var inc = S.gift.incoming;
      S.gift.incoming = null;
      S.gift.received.unshift({ species: inc.species, senderId: inc.senderId, at: Date.now() });
      return Object.assign(S.snapshot(), { ok: true });
    },
    profiles: function () { return clone(S.profiles); }
  };
  window.__bloomStub = S;
})();
</script>
</body></html>`;

const INIT_SCRIPT = `(() => {
  window.__bloomHints = [];
  let hintWasShowing = false;
  const scanHint = () => {
    const el = document.querySelector('.bloom-hint');
    const txt = el ? (el.textContent || '').trim() : '';
    const showing = !!(el && el.classList.contains('bloom-hint--show') && txt);
    if (showing) {
      const log = window.__bloomHints;
      if (!log.length || log[log.length - 1] !== txt || !hintWasShowing) log.push(txt);
      hintWasShowing = true;
    } else {
      hintWasShowing = false;
    }
  };
  const attach = () => {
    new MutationObserver(scanHint).observe(document.documentElement, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['class'],
    });
  };
  if (document.documentElement) attach();
  else document.addEventListener('DOMContentLoaded', attach, { once: true });
})();`;

function safeStaticPath(urlPath) {
  const rel = decodeURIComponent(urlPath);
  const file = normalize(join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + sep)) return null;
  return file;
}

export async function startBloomHarness(options = {}) {
  const clockTime = options.clockTime || new Date(2026, 3, 15, 7, 0, 0);
  const server = http.createServer((req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        res.end('method not allowed');
        return;
      }
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/__bloom_harness.html') {
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        res.end(req.method === 'HEAD' ? '' : HARNESS_HTML);
        return;
      }
      if (u.pathname === '/js/db.js') {
        res.writeHead(200, { 'Content-Type': MIME['.js'] });
        res.end(req.method === 'HEAD' ? '' : DB_STUB);
        return;
      }
      if (u.pathname === '/js/supabase.js') {
        res.writeHead(200, { 'Content-Type': MIME['.js'] });
        res.end(req.method === 'HEAD' ? '' : SB_STUB);
        return;
      }
      if (!u.pathname.startsWith('/js/') && !u.pathname.startsWith('/css/')
        && !u.pathname.startsWith('/fonts/') && !u.pathname.startsWith('/images/')) {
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
  const ORIGIN = 'http://127.0.0.1:' + port;
  const browser = await chromium.launch();
  const guard = guardReadOnly();
  const pages = [];
  const pageErrors = [];

  async function newPage(opts = {}) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    pages.push(page);
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('console', (msg) => { if (msg.type() === 'error') pageErrors.push('[console] ' + msg.text()); });
    await page.route('**/*', (route) => {
      try {
        const u = new URL(route.request().url());
        if (u.origin === ORIGIN) return route.continue();
        return route.abort();
      } catch (_e) {
        return route.abort();
      }
    });
    guard.attach(page);
    await page.clock.install({ time: clockTime });
    await page.addInitScript(INIT_SCRIPT);
    await page.goto(ORIGIN + '/__bloom_harness.html', { waitUntil: 'load' });
    await boot(page, opts);
    return page;
  }

  async function boot(page, opts = {}) {
    const fxOff = opts.fxOff !== false;
    await page.evaluate(async ({ fxOff, viewer, stable }) => {
      if (stable) document.documentElement.classList.add('e2e-stable');
      else document.documentElement.classList.remove('e2e-stable');
      if (fxOff) localStorage.setItem('__e2e_fx_off', '1');
      else localStorage.removeItem('__e2e_fx_off');
      try { localStorage.removeItem('youai_bloom_hints_v1'); } catch (_e) { /* ignore */ }
      try { localStorage.removeItem('bloom_test_scene'); } catch (_e) { /* ignore */ }
      try { localStorage.removeItem('bloom_test_day'); } catch (_e) { /* ignore */ }
      window.__bloomStub.viewer = viewer || 'u-alpha';
      window.__bloomStub.state.careEvents = [];
      window.__bloomStub.state.nutrients = 0;
      window.__bloomStub.state.phase = 'planted';
      window.__bloomStub.state.species = 'rose';
      window.__bloomStub.state.overflow = 0;
      window.__bloomStub.wallet = { water: 10, fertilizer: 10 };
      window.__bloomStub.visitor = { day: window.__bloomStub.day, kind: null, present: false, releasedBy: null, releasedAt: null, warmth: null, monthCount: 0 };
      window.__bloomStub.gift = { incoming: null, outgoingUnopened: false, sentToday: false, received: [] };
      window.__bloomStub.book = [{ species: 'rose', status: 'waiting', bloomCount: 0, firstBloomAt: null }];
      window.__bloomStub.lockedCount = 29;
      const m = await import('/js/bloom.js');
      window.__bloom = m;
      const viewerId = window.__bloomStub.viewer;
      const nameOf = (id) => (id === 'u-alpha' ? 'E2E-Alpha' : id === 'u-beta' ? 'E2E-Beta' : '?');
      m.initBloom({
        getCurrentUserId: () => viewerId,
        getPartnerId: () => (viewerId === 'u-alpha' ? 'u-beta' : 'u-alpha'),
        displayOf: (id) => ({ name: nameOf(id), color: '#e884a8' }),
      });
      await m.refreshBloomState();
      await m.refreshBloomState();
    }, { fxOff, viewer: opts.viewer || 'u-alpha', stable: opts.stable !== false });
  }

  async function close() {
    let clean = true;
    try { clean = guard.assertClean(); } catch (_e) { clean = false; }
    try { await browser.close(); } catch (_e) { /* ignore */ }
    await new Promise((r) => server.close(r));
    return { clean, pageErrors };
  }

  return { browser, newPage, boot, close, guard, pageErrors, origin: ORIGIN };
}

/* ---------------- 通用等待与执行辅助 ---------------- */

export function sleep(page, ms) {
  return page.waitForTimeout(ms);
}

export async function waitFn(page, fn, arg, timeout = 6000, label = '') {
  try {
    await page.waitForFunction(fn, arg, { timeout, polling: 45 });
    return true;
  } catch (_e) {
    if (label) console.error('  [等待超时] ' + label + ' (' + timeout + 'ms)');
    return false;
  }
}

export async function openStage(page) {
  await page.evaluate(async () => {
    const m = await import('/js/bloom.js');
    await m.refreshBloomState();
    m.openBloomStage('rose');
  });
  const ok = await waitFn(page, () => {
    const st = document.querySelector('.bloom-stage');
    return !!st && st.classList.contains('bloom-stage--show');
  }, null, 8000, '花房打开');
  return ok;
}

export async function closeStage(page) {
  await page.evaluate(async () => {
    const m = await import('/js/bloom.js');
    if (m.isBloomStageOpen()) m.closeBloomStage();
  });
  await waitFn(page, () => !document.querySelector('.bloom-stage'), null, 4000, '花房关闭');
}

export async function openBook(page) {
  await page.evaluate(() => { const b = document.querySelector('.bloom-stage__book'); if (b) b.click(); });
  await waitFn(page, () => {
    const bk = document.querySelector('.bloom-book');
    return !!bk && !bk.hidden && bk.classList.contains('bloom-book--show');
  }, null, 6000, '花谱打开');
  return page.evaluate(bookSnap);
}

export async function closeBook(page) {
  await page.locator('.bloom-book__back').click();
  await waitFn(page, () => {
    const bk = document.querySelector('.bloom-book');
    return !bk || bk.hidden || !bk.classList.contains('bloom-book--show');
  }, null, 4000, '花谱关闭');
}

export async function openShowcase(page, species) {
  await page.locator('.bloom-book__card[data-species="' + species + '"] .bloom-book__art').click();
  await waitFn(page, () => {
    const v = document.querySelector('.bloom-view');
    return !!v && v.classList.contains('bloom-view--show');
  }, null, 4000, '赏花弹层打开');
  return page.evaluate(viewSnap);
}

export async function closeShowcase(page) {
  await page.locator('.bloom-view__close').click();
  await waitFn(page, () => {
    const v = document.querySelector('.bloom-view');
    return !v || !v.classList.contains('bloom-view--show');
  }, null, 4000, '赏花弹层关闭');
}

export function installViewObserver(page) {
  return page.evaluate(() => {
    const v = document.querySelector('.bloom-view');
    window.__viewLog = [];
    if (!v) return;
    if (window.__viewObs) window.__viewObs.disconnect();
    const rec = () => {
      const cur = { open: v.dataset.open || '', state: v.dataset.replayState || '' };
      const log = window.__viewLog;
      const last = log[log.length - 1];
      if (!last || last.open !== cur.open || last.state !== cur.state) log.push(cur);
    };
    rec();
    window.__viewObs = new MutationObserver(rec);
    window.__viewObs.observe(v, { attributes: true, attributeFilter: ['data-open', 'data-replay-state'] });
  });
}

export function viewLog(page) {
  return page.evaluate(() => (window.__viewLog || []).slice());
}

export async function refreshBloom(page) {
  await page.evaluate(async () => {
    const m = await import('/js/bloom.js');
    await m.refreshBloomState();
    await m.refreshBloomState();
  });
}

const SCENE_MONTHS = { spring: 4, summer: 7, autumn: 10, winter: 1 };
const SCENE_HOURS = { dawn: 7, day: 12, dusk: 18, night: 23 };

export async function setScene(page, season, time) {
  const cur = await page.evaluate(() => {
    const st = document.querySelector('.bloom-stage');
    return st ? { season: st.dataset.season || '', time: st.dataset.time || '' } : { season: '', time: '' };
  });
  const useSeason = season || cur.season || 'spring';
  const useTime = time || cur.time || 'dawn';
  const month = SCENE_MONTHS[useSeason] || 4;
  const hour = SCENE_HOURS[useTime] == null ? 7 : SCENE_HOURS[useTime];
  const fixed = new Date(2026, month - 1, 15, hour, 0, 0);
  await page.clock.setFixedTime(fixed);
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  const ok = await waitFn(page, (arg) => {
    const st = document.querySelector('.bloom-stage');
    return !!st && st.dataset.season === arg.season && st.dataset.time === arg.time;
  }, { season: useSeason, time: useTime }, 4000, '场景切换 ' + useSeason + '/' + useTime);
  return ok;
}

export async function clearScene(page) {
  await page.clock.setFixedTime(new Date(2026, 3, 15, 7, 0, 0));
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
  await waitFn(page, () => {
    const st = document.querySelector('.bloom-stage');
    return !!st && st.dataset.season === 'spring' && st.dataset.time === 'dawn';
  }, null, 4000, '场景恢复默认真实时间');
}

export async function waitStage(page, pred, arg = null, timeout = 8000, label = '') {
  const fn = '(arg) => { const s = (' + stageSnap.toString() + ')(); '
    + 'if (!(s && (' + pred.toString() + ')(s, arg))) return null; return s; }';
  try {
    const handle = await page.waitForFunction(fn, arg, { timeout, polling: 50 });
    const snap = await handle.jsonValue();
    await handle.dispose();
    return snap;
  } catch (_e) {
    if (label) console.error('  [等待超时] ' + label + '（' + timeout + 'ms）');
    return false;
  }
}

export function resetHints(page) {
  return page.evaluate(() => {
    window.__bloomHints = [];
    const el = document.querySelector('.bloom-hint');
    if (el) {
      el.classList.remove('bloom-hint--show');
      el.classList.add('bloom-hint--out');
    }
  });
}

export function hints(page) {
  return page.evaluate(() => (window.__bloomHints || []).slice());
}

export async function waitHint(page, text, timeout = 4000) {
  return waitFn(page, (t) => (window.__bloomHints || []).indexOf(t) >= 0, text, timeout, '轻提示「' + text + '」');
}

export function canvasSig(page, selector) {
  return page.evaluate((sel) => {
    const c = document.querySelector(sel);
    if (!c) return null;
    try {
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let a = 0;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 8) { a += 1; sum = (sum + d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7 + i) % 1000003; }
      }
      return { w: c.width, h: c.height, a, sum };
    } catch (_e) {
      return { w: c.width, h: c.height, a: -1, sum: 0 };
    }
  }, selector);
}

export async function waitClouds(page, expectOp) {
  return waitFn(page, (op) => {
    const st = document.querySelector('.bloom-stage');
    if (!st) return false;
    const gs = [...st.querySelectorAll('.bloom-clouds__g')];
    if (gs.length !== 3) return false;
    const v = gs.map((g) => parseFloat(getComputedStyle(g).opacity));
    return op.every((want, i) => (want ? v[i] >= 0.99 : v[i] <= 0.01));
  }, expectOp, 3000, '云带过渡到位');
}

export function pressKey(page, key) {
  return page.keyboard.press(key);
}

export async function clickChip(page, kind, val) {
  await page.locator('[data-role="testPanel"] [data-test-kind="' + kind + '"][data-test-val="' + val + '"]').click();
}

export function stubEval(page, fn, arg) {
  return page.evaluate(fn, arg);
}

/* ---------------- 与 E2E 同口径的 DOM 观测函数 ---------------- */

export const sceneSnap = () => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const q = (s) => stage.querySelector(s);
  const qa = (s) => [...stage.querySelectorAll(s)];
  const cs = (el, pseudo) => (el ? getComputedStyle(el, pseudo || null) : null);
  const orb = q('.bloom-scene__orb');
  const clouds = q('.bloom-scene__clouds');
  const cloudGroups = qa('.bloom-clouds__g');
  const scene = q('.bloom-scene');
  const sceneKids = scene ? [...scene.children] : [];
  const orbRect = orb ? orb.getBoundingClientRect() : null;
  const sky = q('.bloom-scene__sky');
  const amb = q('.bloom-stage__ambient');
  const starLayer = q('.bloom-star-layer');
  const part = qa('.bloom-particle');
  const eggs = qa('.bloom-egg');
  const ambLayer = q('.bloom-ambient-layer');
  const ambFireflies = qa('.bloom-ambient-firefly');
  const warmthLayer = q('.bloom-warmth-layer');
  const warmths = qa('.bloom-warmth');
  const st = cs(stage);
  const star = q('.bloom-star');
  const firefly = eggs.find((e) => e.classList.contains('bloom-egg--firefly'));
  const bfly = eggs.find((e) => e.classList.contains('bloom-egg--butterfly'));
  const sparrow = eggs.find((e) => e.classList.contains('bloom-egg--sparrow'));
  const branch = q('.bloom-egg-prop--branch');
  const sparrowSnow = sparrow ? sparrow.querySelector('.bloom-sparrow__snow') : null;
  const branchSnow = branch ? branch.querySelector('.bloom-branch__snow') : null;
  const careWrap = q('.bloom-care');
  const ticker = careWrap ? careWrap.querySelector('.bloom-care__ticker') : null;
  const sig = q('.bloom-sig');
  const particlesHost = q('.bloom-particles');
  const pr = particlesHost ? particlesHost.getBoundingClientRect() : null;
  const sr = stage.getBoundingClientRect();
  const pCanvas = q('.bloom-particles-canvas');
  const eggsCanvasEl = q('.bloom-eggs-canvas');
  const sparrowCanvasEl = q('.bloom-sparrow-canvas');
  const fxCanvasEl = q('.bloom-fx-canvas');
  const fx = window.__bloomCanvasFx || null;
  const fxDbg = fx && typeof fx.debug === 'function' ? fx.debug() : null;
  const env = (fxDbg && fxDbg.env) || { total: 0, kinds: {}, depths: {}, w: 0, h: 0, canvas: null, time: '', season: '' };
  const envK = env.kinds || {};
  const envD = env.depths || {};
  const fxFireflies = (fxDbg && fxDbg.fireflies) || [];
  const fxState = (fxDbg && fxDbg.fx) || { active: 0, activeKinds: {}, log: [], lastFeed: null, lastSeedbag: null, items: [] };
  const dprNow = Math.min(2.5, window.devicePixelRatio || 1);
  const canvasInfo = (c) => {
    if (!c) return null;
    const r = c.getBoundingClientRect();
    const s = cs(c);
    return {
      cls: String(c.className || ''),
      parentCls: c.parentElement ? String(c.parentElement.className || '') : '',
      z: s.zIndex, display: s.display, pos: s.position, pe: s.pointerEvents,
      aria: c.getAttribute('aria-hidden') || '',
      w: c.width, h: c.height,
      cssW: Math.round(r.width), cssH: Math.round(r.height),
      stageW: Math.round(sr.width), stageH: Math.round(sr.height),
      dpr: env.canvas ? env.canvas.dpr : dprNow,
    };
  };
  const vis = (el) => {
    if (!el) return false;
    const s = cs(el);
    if (el.hidden || s.display === 'none' || s.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  return {
    time: stage.dataset.time || '',
    season: stage.dataset.season || '',
    motion: stage.classList.contains('bloom-stage--motion'),
    stable: document.documentElement.classList.contains('e2e-stable'),
    vars: {
      skyTop: st.getPropertyValue('--sky-top').trim(),
      skyMid: st.getPropertyValue('--sky-mid').trim(),
      orbSize: st.getPropertyValue('--orb-size').trim(),
      orbX: st.getPropertyValue('--orb-x').trim(),
      orbY: st.getPropertyValue('--orb-y').trim(),
      wash: st.getPropertyValue('--season-wash').trim(),
    },
    skyBg: sky ? cs(sky).backgroundImage : '',
    orb: orb ? {
      w: cs(orb).width, h: cs(orb).height,
      boxShadow: cs(orb).boxShadow,
      mask: cs(orb).maskImage || cs(orb).webkitMaskImage || '',
      webkitMask: cs(orb).webkitMaskImage || '',
      filter: cs(orb).filter,
      bg: cs(orb).backgroundImage,
    } : null,
    orbGeo: orb && orbRect ? {
      cx: sr.width ? ((orbRect.left + orbRect.width / 2 - sr.left) / sr.width) * 100 : 0,
      cy: sr.height ? ((orbRect.top + orbRect.height / 2 - sr.top) / sr.height) * 100 : 0,
      transDur: cs(orb).transitionDuration,
      transProp: cs(orb).transitionProperty,
    } : null,
    clouds: {
      exists: !!clouds,
      groups: cloudGroups.length,
      dawn: cloudGroups[0] ? cs(cloudGroups[0]).opacity : '',
      day: cloudGroups[1] ? cs(cloudGroups[1]).opacity : '',
      dusk: cloudGroups[2] ? cs(cloudGroups[2]).opacity : '',
      paths: clouds ? clouds.querySelectorAll('path').length : 0,
      transDur: cloudGroups[0] ? cs(cloudGroups[0]).transitionDuration : '',
      order: sceneKids.map((el) => String(el.className || '').split(' ')[0]),
    },
    ambientFilter: amb ? cs(amb).filter : null,
    ambientCount: qa('.bloom-stage__ambient').length,
    canvasLayers: {
      particles: canvasInfo(pCanvas),
      eggs: canvasInfo(eggsCanvasEl),
      sparrow: canvasInfo(sparrowCanvasEl),
      fx: canvasInfo(fxCanvasEl),
    },
    particles: {
      total: env.total || 0,
      petal: envK.petal || 0,
      leaf: envK.leaf || 0,
      snow: envK.snow || 0,
      dust: envK.dust || 0,
      gold: envK.gold || 0,
      far: envD.far || 0,
      near: envD.near || 0,
      envTime: env.time || '',
      envSeason: env.season || '',
      envW: Math.round(env.w || 0),
      envH: Math.round(env.h || 0),
      domCount: part.length,
      canvas: !!pCanvas,
      canvasDisplay: pCanvas ? cs(pCanvas).display : '',
      canvasW: pCanvas ? pCanvas.width : 0,
      canvasH: pCanvas ? pCanvas.height : 0,
      canvasCssW: pCanvas ? Math.round(pCanvas.getBoundingClientRect().width) : 0,
      canvasCssH: pCanvas ? Math.round(pCanvas.getBoundingClientRect().height) : 0,
      canvasAria: pCanvas ? (pCanvas.getAttribute('aria-hidden') || '') : '',
      canvasPe: pCanvas ? cs(pCanvas).pointerEvents : '',
      canvasPos: pCanvas ? cs(pCanvas).position : '',
      dpr: env.canvas ? env.canvas.dpr : dprNow,
      hostRatio: pr && sr.height ? pr.height / sr.height : 0,
      html: particlesHost ? particlesHost.innerHTML.slice(0, 200) : '',
    },
    eggs: {
      total: eggs.length,
      leaving: eggs.filter((e) => e.classList.contains('is-leaving')).length,
      butterfly: eggs.filter((e) => e.classList.contains('bloom-egg--butterfly')).length,
      firefly: eggs.filter((e) => e.classList.contains('bloom-egg--firefly')).length,
      fireflyVisible: eggs.filter((e) => e.classList.contains('bloom-egg--firefly') && vis(e)).length,
      fireflyAnim: firefly ? {
        anim: cs(firefly).animationName,
        dur: cs(firefly).animationDuration,
        pe: cs(firefly).pointerEvents,
        cls: [...firefly.classList],
        spot: firefly.dataset.spot || '',
        transform: firefly.style.transform || '',
        fxX: firefly.style.getPropertyValue('--fx-x'),
        fxY: firefly.style.getPropertyValue('--fx-y'),
        dotAnim: cs(firefly.querySelector('.bloom-egg__dot')).animationName,
        dotDur: cs(firefly.querySelector('.bloom-egg__dot')).animationDuration,
        dotDelay: cs(firefly.querySelector('.bloom-egg__dot')).animationDelay,
        glowDur: firefly.style.getPropertyValue('--glow-dur'),
        glowDelay: firefly.style.getPropertyValue('--glow-delay'),
        dotOpacity: cs(firefly.querySelector('.bloom-egg__dot')).opacity,
        dotBg: (() => { const el = firefly.querySelector('.bloom-egg__dot'); return el ? cs(el).backgroundImage : ''; })(),
        dotW: (() => { const el = firefly.querySelector('.bloom-egg__dot'); return el ? cs(el).width : ''; })(),
        dotH: (() => { const el = firefly.querySelector('.bloom-egg__dot'); return el ? cs(el).height : ''; })(),
        dotShadow: (() => { const el = firefly.querySelector('.bloom-egg__dot'); return el ? cs(el).boxShadow : ''; })(),
        dotGlowMax: (() => { const el = firefly.querySelector('.bloom-egg__dot'); return el ? cs(el).getPropertyValue('--glow-op-max').trim() : ''; })(),
      } : null,
      butterflyAnim: bfly ? {
        innerVis: cs(bfly.querySelector('.bloom-egg__inner')).visibility,
        innerAnim: cs(bfly.querySelector('.bloom-egg__inner')).animationName,
        innerDur: cs(bfly.querySelector('.bloom-egg__inner')).animationDuration,
        wingsAnim: cs(bfly.querySelector('.bloom-bfly__wings')).animationName,
        wingsDur: cs(bfly.querySelector('.bloom-bfly__wings')).animationDuration,
        bflyAnim: cs(bfly).animationName,
        bflyDur: cs(bfly).animationDuration,
        pe: cs(bfly).pointerEvents,
        aria: bfly.getAttribute('aria-label') || '',
        rect: (() => { const r = bfly.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })(),
      } : null,
      sparrow: eggs.filter((e) => e.classList.contains('bloom-egg--sparrow')).length,
      branch: qa('.bloom-egg-prop--branch').length,
      branchCls: branch ? [...branch.classList] : [],
      branchBare: branch ? branch.classList.contains('is-bare') : false,
      branchLanding: branch ? branch.classList.contains('is-landing') : false,
      branchAnim: branch ? cs(branch).animationName : '',
      branchDur: branch ? cs(branch).animationDuration : '',
      branchPe: branch ? cs(branch).pointerEvents : '',
      branchSnowAnim: branchSnow ? cs(branchSnow).animationName : '',
      branchSnowDur: branchSnow ? cs(branchSnow).animationDuration : '',
      branchSnowOpacity: branchSnow ? cs(branchSnow).opacity : '',
      branchSnowPaths: branch ? branch.querySelectorAll('.bloom-branch__snow path').length : 0,
      sparrowCanvas: qa('.bloom-sparrow-canvas').length,
      sparrowFxActive: !!window.__bloomSparrowFx,
      sparrowAnim: sparrow ? {
        innerVis: cs(sparrow.querySelector('.bloom-egg__inner')).visibility,
        innerAnim: cs(sparrow.querySelector('.bloom-egg__inner')).animationName,
        innerDur: cs(sparrow.querySelector('.bloom-egg__inner')).animationDuration,
        tailAnim: cs(sparrow.querySelector('.bloom-sparrow__tail')).animationName,
        tailDur: cs(sparrow.querySelector('.bloom-sparrow__tail')).animationDuration,
        eyeAnim: cs(sparrow.querySelector('.bloom-sparrow__eye')).animationName,
        eyeDur: cs(sparrow.querySelector('.bloom-sparrow__eye')).animationDuration,
        wingsOpacity: cs(sparrow.querySelector('.bloom-sparrow__wings')).opacity,
        snowAnim: sparrowSnow ? cs(sparrowSnow).animationName : '',
        snowDur: sparrowSnow ? cs(sparrowSnow).animationDuration : '',
        snowOpacity: sparrowSnow ? cs(sparrowSnow).opacity : '',
        snowPaths: sparrow.querySelectorAll('.bloom-sparrow__snow path').length,
        pe: cs(sparrow).pointerEvents,
        aria: sparrow.getAttribute('aria-label') || '',
        gone: sparrow.classList.contains('is-gone'),
        fly: sparrow.classList.contains('is-fly'),
        canvasFly: sparrow.classList.contains('is-canvas-fly'),
        leaving: sparrow.classList.contains('is-leaving'),
        rect: (() => { const r = sparrow.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })(),
        branchShakeAnim: branch ? cs(branch).animationName : '',
        branchShakeDur: branch ? cs(branch).animationDuration : '',
        branchPe: branch ? cs(branch).pointerEvents : '',
        branchSnowAnim: branchSnow ? cs(branchSnow).animationName : '',
        branchSnowDur: branchSnow ? cs(branchSnow).animationDuration : '',
        branchSnowOpacity: branchSnow ? cs(branchSnow).opacity : '',
        branchSnowPaths: branch ? branch.querySelectorAll('.bloom-branch__snow path').length : 0,
      } : null,
    },
    fx: {
      motion: fxDbg ? fxDbg.motion : null,
      bfly: fxDbg ? fxDbg.bfly : null,
      sparrow: fxDbg ? fxDbg.sparrow : null,
      fireflies: fxFireflies,
      active: fxState.active || 0,
      activeKinds: fxState.activeKinds || {},
      log: fxState.log || [],
      lastFeed: fxState.lastFeed || null,
      lastSeedbag: fxState.lastSeedbag || null,
      items: fxState.items || [],
    },
    ambient: {
      layer: !!ambLayer,
      layerZ: ambLayer ? cs(ambLayer).zIndex : '',
      layerPe: ambLayer ? cs(ambLayer).pointerEvents : '',
      count: ambFireflies.length,
      anim: ambFireflies[0] ? cs(ambFireflies[0]).animationName : '',
      dur: ambFireflies[0] ? cs(ambFireflies[0]).animationDuration : '',
      dotAnim: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).animationName : '',
      dotDur: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).animationDuration : '',
      dotDelay: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).animationDelay : '',
      dotOpacity: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).opacity : '',
      dotBg: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).backgroundImage : '',
      dotW: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).width : '',
      dotH: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).height : '',
      dotShadow: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).boxShadow : '',
      dotGlowMax: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).getPropertyValue('--glow-op-max').trim() : '',
      dotAnims: ambFireflies.map((e) => (e.firstElementChild ? cs(e.firstElementChild).animationName : '')),
      dotDurs: ambFireflies.map((e) => (e.firstElementChild ? cs(e.firstElementChild).animationDuration : '')),
      dotDelays: ambFireflies.map((e) => (e.firstElementChild ? cs(e.firstElementChild).animationDelay : '')),
      glowVarsDur: ambFireflies.map((e) => e.style.getPropertyValue('--glow-dur')),
      glowVarsDelay: ambFireflies.map((e) => e.style.getPropertyValue('--glow-delay')),
      transforms: ambFireflies.map((e) => e.style.transform || ''),
      spots: ambFireflies.map((e) => e.dataset.spot || ''),
    },
    warmth: {
      layer: !!warmthLayer,
      layerZ: warmthLayer ? cs(warmthLayer).zIndex : '',
      layerPe: warmthLayer ? cs(warmthLayer).pointerEvents : '',
      count: warmths.length,
      kind: warmths[0] ? (warmths[0].dataset.warmth || '') : '',
      aria: warmths[0] ? (warmths[0].getAttribute('aria-label') || '') : '',
      pop: warmths[0] ? warmths[0].classList.contains('is-pop') : false,
      pe: warmths[0] ? cs(warmths[0]).pointerEvents : '',
      svgAnim: warmths[0] && warmths[0].querySelector('svg') ? cs(warmths[0].querySelector('svg')).animationName : '',
      glowAnim: warmths[0] && warmths[0].querySelector('.bloom-warmth__glow') ? cs(warmths[0].querySelector('.bloom-warmth__glow')).animationName : '',
      rect: warmths[0] ? (() => { const r = warmths[0].getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; })() : null,
    },
    starLayer: starLayer ? {
      opacity: cs(starLayer).opacity,
      transProp: cs(starLayer).transitionProperty,
      transDur: cs(starLayer).transitionDuration,
    } : null,
    stars: qa('.bloom-star').length,
    star: star ? {
      pe: cs(star).pointerEvents,
      anim: cs(star, '::before').animationName,
      dur: cs(star, '::before').animationDuration,
      opacity: cs(star, '::before').opacity,
    } : null,
    floats: qa('.bloom-float').length,
    care: careWrap ? {
      text: ticker ? ticker.textContent : '',
      height: cs(careWrap).height,
      switching: careWrap.classList.contains('is-switching'),
      dots: careWrap.querySelectorAll('.bloom-care__dot').length,
      childCount: careWrap.children.length,
      tickerChildCount: ticker ? ticker.children.length : 0,
      transProp: ticker ? cs(ticker).transitionProperty : '',
      transDur: ticker ? cs(ticker).transitionDuration : '',
    } : null,
    sig: sig ? {
      show: sig.classList.contains('is-show'),
      text: (q('[data-role="sigText"]') || {}).textContent || '',
      anim: cs(sig).animationName,
      dur: cs(sig).animationDuration,
      opacity: cs(sig).opacity,
      padding: cs(sig).padding,
      dots: sig.querySelectorAll('.bloom-sig__dot, [data-role="sigDot"]').length,
      rect: (() => { const r = sig.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; })(),
    } : null,
    colorDots: qa('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length,
  };
}


export const stageSnap = () => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const q = (s) => stage.querySelector(s);
  const vis = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const copySpan = [...stage.querySelectorAll('.bloom-stage__copy span')].find((s) => !s.classList.contains('off'));
  const entryBtn = document.getElementById('bloomEntry');
  const entryArt = document.getElementById('bloomEntryArt');
  const names = (sel) => { const el = q(sel); return el ? el.textContent : ''; };
  const svg = q('.bloom-stage__svg');
  const water = q('[data-res="water"]');
  const fert = q('[data-res="fertilizer"]');
  const progress = q('[data-role="progress"]');
  const progressFill = q('[data-role="progressFill"]');
  const progressTrack = q('.bloom-stage__progress-track');
  const pf = progressFill ? progressFill.getBoundingClientRect() : null;
  const pt = progressTrack ? progressTrack.getBoundingClientRect() : null;
  const garden = q('.bloom-stage__garden');
  const gr = garden ? garden.getBoundingClientRect() : null;
  const rel = (el) => {
    if (!el || !gr) return null;
    const r = el.getBoundingClientRect();
    return {
      left: r.left - gr.left, top: r.top - gr.top, right: r.right - gr.left, bottom: r.bottom - gr.top,
      width: r.width, height: r.height, cx: r.left + r.width / 2 - gr.left, cy: r.top + r.height / 2 - gr.top,
    };
  };
  const baseFront = svg ? svg.querySelector('#bl-baseFront') : null;
  let soilTop = null;
  try {
    if (svg && baseFront && gr) {
      const ctm = baseFront.getScreenCTM();
      const sp = svg.createSVGPoint();
      sp.x = 150; sp.y = 206.5;
      const mp = sp.matrixTransform(ctm);
      soilTop = { x: mp.x - gr.left, y: mp.y - gr.top };
    }
  } catch (_e) { soilTop = null; }
  const seedG = svg ? svg.querySelector('#bl-seed') : null;
  const seedRect = seedG && seedG.getAttribute('display') !== 'none' ? rel(seedG) : null;
  const seedbagBtn = q('.bloom-stage__seedbag-btn');
  const archiveAction = q('[data-role="archiveAction"]');
  const flycard = q('[data-role="flycard"]');
  const bookBtn = q('.bloom-stage__book');
  const noteEl = q('[data-role="archiveNote"]');
  const revealEl = q('[data-role="seedReveal"]');
  const archiveRect = archiveAction ? archiveAction.getBoundingClientRect() : null;
  const noteRect = noteEl ? noteEl.getBoundingClientRect() : null;
  const revealRect = revealEl ? revealEl.getBoundingClientRect() : null;
  const seedflyEl = q('.bloom-stage__seedflight');
  return {
    phase: stage.dataset.phase || '',
    g: stage.dataset.g || '',
    motion: stage.classList.contains('bloom-stage--motion'),
    archiveState: stage.dataset.archiveState || 'idle',
    seedbagState: stage.dataset.seedbagDraw || 'idle',
    name: names('[data-role="name"]'),
    copy: copySpan ? copySpan.textContent : '',
    water: names('[data-role="water"]'),
    fertilizer: names('[data-role="fertilizer"]'),
    waterDisabled: water ? water.classList.contains('is-disabled') : null,
    waterAriaDisabled: water ? water.getAttribute('aria-disabled') : null,
    fertDisabled: fert ? fert.classList.contains('is-disabled') : null,
    fertAriaDisabled: fert ? fert.getAttribute('aria-disabled') : null,
    overflowHidden: q('[data-role="overflow"]') ? q('[data-role="overflow"]').hidden : null,
    overflowText: names('[data-role="overflow"]'),
    progressHidden: progress ? progress.hidden : null,
    progressRole: progress ? (progress.getAttribute('role') || '') : '',
    progressNow: progress ? (progress.getAttribute('aria-valuenow') || '') : '',
    progressMax: progress ? (progress.getAttribute('aria-valuemax') || '') : '',
    progressLabel: names('[data-role="progressLabel"]'),
    progressFillRatio: (pf && pt && pt.width > 0) ? (pf.width / pt.width) : null,
    progressFillStyleWidth: progressFill ? (progressFill.style.width || '') : '',
    testResetVisible: vis(q('[data-role="testReset"]')),
    testResetText: names('[data-role="testReset"]'),
    seedbagVisible: (() => {
      const wrap = q('[data-role="seedbag"]');
      return !!(wrap && !wrap.hidden && vis(seedbagBtn));
    })(),
    seedbagBtnVisible: vis(seedbagBtn),
    seedbagRect: rel(seedbagBtn),
    soilTop,
    seedRect,
    bagMetaExists: !!q('[data-role="bagMeta"]'),
    bagMetaVisible: vis(q('[data-role="bagMeta"]')),
    bagMetaText: names('[data-role="bagMeta"]'),
    seedRevealVisible: vis(revealEl),
    seedRevealTitle: names('[data-role="seedRevealTitle"]'),
    seedRevealLang: names('[data-role="seedRevealLang"]'),
    bookTipVisible: vis(q('[data-role="bookTip"]')),
    bookTipText: names('[data-role="bookTip"]'),
    bookTipRect: (() => {
      const el = q('[data-role="bookTip"]');
      if (!vis(el)) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    })(),
    bookLit: !!(bookBtn && bookBtn.classList.contains('bloom-stage__book--lit')),
    bookDotExists: !!q('[data-role="bookDot"]'),
    doneActionVisible: vis(q('[data-role="doneAction"]')),
    doneActionText: names('[data-role="doneAction"]'),
    doneActionHidden: q('[data-role="doneAction"]') ? q('[data-role="doneAction"]').hidden : null,
    doneActionWithin: (() => {
      const el = q('[data-role="doneAction"]');
      if (!vis(el)) return false;
      const r = el.getBoundingClientRect();
      return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1;
    })(),
    archiveActionVisible: vis(archiveAction),
    archiveActionText: names('[data-role="archiveAction"]'),
    archiveActionInInfo: !!(archiveAction && archiveAction.closest && archiveAction.closest('.bloom-stage__info')),
    archiveActionHidden: archiveAction ? archiveAction.hidden : null,
    archiveBelowGarden: !!(archiveRect && gr) && archiveRect.top >= gr.bottom - 1,
    archiveInViewport: !!archiveRect && archiveRect.left >= -1 && archiveRect.right <= innerWidth + 1
      && archiveRect.top >= -1 && archiveRect.bottom <= innerHeight + 1,
    archiveNoteVisible: vis(noteEl),
    archiveNoteTitle: names('[data-role="noteTitle"]'),
    archiveNoteLang: names('[data-role="noteLang"]'),
    archiveNoteDate: names('[data-role="noteDate"]'),
    archiveNoteStamp: names('[data-role="noteStamp"]'),
    archiveNoteStampExists: !!q('[data-role="noteStamp"]'),
    archiveNoteText: noteEl && vis(noteEl) ? (noteEl.innerText || '') : '',
    archiveNoteWithin: !!noteRect && noteRect.left >= -1 && noteRect.right <= innerWidth + 1
      && noteRect.top >= -1 && noteRect.bottom <= innerHeight + 1,
    seedRevealWithin: !!revealRect && revealRect.left >= -1 && revealRect.right <= innerWidth + 1
      && revealRect.top >= -1 && revealRect.bottom <= innerHeight + 1,
    seedRevealText: revealEl && vis(revealEl) ? (revealEl.innerText || '') : '',
    flycardVisible: vis(flycard),
    flycardExists: !!flycard,
    flycardOpacity: flycard ? parseFloat(getComputedStyle(flycard).opacity) : null,
    flycardRect: rel(flycard),
    bookHit: !!(bookBtn && bookBtn.classList.contains('bloom-stage__book--hit')),
    seedbagSvgTransform: q('.bloom-seedbag__bag') ? (getComputedStyle(q('.bloom-seedbag__bag')).transform || '') : '',
    seedbagMouthTransform: q('.bloom-seedbag__mouth') ? (getComputedStyle(q('.bloom-seedbag__mouth')).transform || '') : '',
    seedflyVisible: vis(seedflyEl),
    seedflyRect: rel(seedflyEl),
    seedflyOpacity: seedflyEl ? parseFloat(getComputedStyle(seedflyEl).opacity) : null,
    seedbagBagDisplay: q('.bloom-seedbag__bag') ? getComputedStyle(q('.bloom-seedbag__bag')).display : '',
    seedbagBagAnim: q('.bloom-seedbag__bag') ? getComputedStyle(q('.bloom-seedbag__bag')).animationName : '',
    seedbagMouthAnim: q('.bloom-seedbag__mouth') ? getComputedStyle(q('.bloom-seedbag__mouth')).animationName : '',
    bookOpen: !!(q('.bloom-book') && !q('.bloom-book').hidden && q('.bloom-book').classList.contains('bloom-book--show')),
    bookBtnVisible: vis(bookBtn),
    closeVisible: vis(q('.bloom-stage__close')),
    plantAria: svg ? (svg.getAttribute('aria-label') || '') : '',
    stageHScroll: stage.scrollWidth - stage.clientWidth,
    gardenRect: gr ? { left: gr.left, top: gr.top, width: gr.width, height: gr.height, bottom: gr.bottom, right: gr.right } : null,
    evCounts: {
      day: stage.querySelectorAll('.bloom-stage__day').length,
      eyebrow: stage.querySelectorAll('.bloom-stage__eyebrow').length,
      path: stage.querySelectorAll('.bloom-stage__path, .bloom-node').length,
      demo: stage.querySelectorAll('.bloom-stage__demo, .bloom-stage__play, .bloom-stage__demo-tag').length,
      svg: stage.querySelectorAll('.bloom-stage__svg').length,
    },
    text: stage.innerText || '',
    entry: entryBtn ? {
      species: entryBtn.dataset.bloomSpecies || '',
      stage: entryBtn.dataset.bloomStage || '',
      aria: entryBtn.getAttribute('aria-label') || '',
    } : null,
    entryArtSvgCount: entryArt ? entryArt.querySelectorAll('svg').length : 0,
  };
}


export const entrySnap = () => {
  const btn = document.getElementById('bloomEntry');
  const art = document.getElementById('bloomEntryArt');
  const svgs = art ? [...art.querySelectorAll('svg')] : [];
  return {
    hidden: btn ? btn.hidden : null,
    species: btn ? (btn.dataset.bloomSpecies || '') : '',
    stage: btn ? (btn.dataset.bloomStage || '') : '',
    aria: btn ? (btn.getAttribute('aria-label') || '') : '',
    forms: svgs.map((s) => s.getAttribute('data-form') || ''),
    viewBoxes: svgs.map((s) => s.getAttribute('viewBox') || ''),
    sway: !!(art && art.querySelector('.bloom-entry__sway')),
    layers: art ? art.querySelectorAll('.bloom-entry__layer').length : 0,
    artRect: art ? (() => { const r = art.getBoundingClientRect(); return [r.width, r.height]; })() : null,
    btnRect: btn ? (() => { const r = btn.getBoundingClientRect(); return [r.width, r.height]; })() : null,
    clickable: btn ? !btn.disabled : false,
  };
}


export const bookSnap = () => {
  const book = document.querySelector('.bloom-book');
  if (!book) return null;
  const list = book.querySelector('.bloom-book__list');
  const lr = list ? list.getBoundingClientRect() : null;
  const cards = [...book.querySelectorAll('.bloom-book__card')].map((c) => {
    const art = c.querySelector('.bloom-book__art');
    const svg = art ? art.querySelector('svg') : null;
    let artFilter = '';
    let artOpacity = '';
    if (svg) {
      const cs = getComputedStyle(svg);
      artFilter = cs.filter || '';
      artOpacity = cs.opacity || '';
    }
    const go = c.querySelector('.bloom-book__go');
    const cr = c.getBoundingClientRect();
    return {
      species: c.dataset.species || '',
      status: c.dataset.status || '',
      blank: c.classList.contains('bloom-book__card--blank'),
      unopened: c.classList.contains('bloom-book__card--unopened'),
      bloomed: c.classList.contains('bloom-book__card--bloomed'),
      isNew: c.classList.contains('bloom-book__card--new'),
      inView: !!(lr && lr.height > 0 && cr.top >= lr.top - 1 && cr.bottom <= lr.bottom + 1),
      artForm: c.dataset.artForm || '',
      artSilhouette: !!(art && art.classList.contains('bloom-book__art--silhouette')),
      artBloom: !!(art && art.classList.contains('bloom-book__art--bloom')),
      artSvgForm: svg ? (svg.getAttribute('data-form') || '') : '',
      artSvgCount: art ? art.querySelectorAll('svg').length : 0,
      artFilter,
      artOpacity,
      role: c.getAttribute('role') || '',
      tabindex: c.getAttribute('tabindex') || '',
      aria: c.getAttribute('aria-label') || '',
      name: (c.querySelector('.bloom-book__name') || {}).textContent || '',
      lang: (c.querySelector('.bloom-book__lang') || {}).textContent || '',
      statusText: (c.querySelector('.bloom-book__status') || {}).textContent || '',
      date: (c.querySelector('.bloom-book__date') || {}).textContent || '',
      count: (c.querySelector('.bloom-book__count') || {}).textContent || '',
      blankText: (c.querySelector('.bloom-book__blank-text') || {}).textContent || '',
      goText: go ? (go.textContent || '') : '',
      goExists: !!go,
      pickExists: !!c.querySelector('.bloom-book__pick'),
    };
  });
  return {
    open: !book.hidden && book.classList.contains('bloom-book--show'),
    hidden: book.hidden,
    title: (book.querySelector('.bloom-book__title') || {}).textContent || '',
    scrollTop: list ? list.scrollTop : 0,
    cards,
    text: book.innerText || '',
  };
}


export const viewSnap = () => {
  const v = document.querySelector('.bloom-view');
  if (!v) return null;
  const q = (s) => v.querySelector(s);
  const vis = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const art = q('[data-role="viewArt"]');
  const svg = art ? art.querySelector('svg') : null;
  const head = v.querySelector('.bloom-view__head');
  const name = q('[data-role="viewName"]');
  const card = q('[data-role="viewCard"]');
  const nr = name ? name.getBoundingClientRect() : null;
  const hr = head ? head.getBoundingClientRect() : null;
  const cr = card ? card.getBoundingClientRect() : null;
  const halo = v.querySelector('.bloom-view__halo');
  const ids = svg ? [...svg.querySelectorAll('[id]')].map((e) => e.id) : [];
  const dangling = ids.filter((id) => document.querySelectorAll('#' + CSS.escape(id)).length > 1);
  return {
    exists: true,
    hidden: v.hidden,
    shown: v.classList.contains('bloom-view--show'),
    open: v.dataset.open || '',
    state: v.dataset.replayState || '',
    species: svg ? (svg.getAttribute('data-species') || '') : '',
    svgCount: art ? art.querySelectorAll('svg').length : 0,
    name: name ? name.textContent : '',
    lang: (q('[data-role="viewLang"]') || {}).textContent || '',
    date: (q('[data-role="viewDate"]') || {}).textContent || '',
    replayText: (q('[data-role="viewReplay"]') || {}).textContent ? q('[data-role="viewReplay"]').textContent.trim() : '',
    closeVisible: vis(q('.bloom-view__close')),
    replayVisible: vis(q('[data-role="viewReplay"]')),
    cardWithin: !!cr && cr.left >= -1 && cr.right <= innerWidth + 1 && cr.top >= -1 && cr.bottom <= innerHeight + 1,
    noOverlap: !!(hr && nr) && hr.bottom <= nr.top + 0.5,
    headTransform: head ? (head.getAttribute('transform') || '') : '',
    haloOpacity: halo ? parseFloat(halo.getAttribute('opacity')) : null,
    nonBvIdCount: ids.filter((id) => !id.startsWith('bv-')).length,
    dupIdCount: dangling.length,
  };
}


export const stageMetrics = () => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const svg = stage.querySelector('.bloom-stage__svg');
  const plant = svg ? svg.querySelector('#bl-plant') : null;
  const flower = svg ? svg.querySelector('#bl-flower') : null;
  if (!svg || !plant) return null;
  const sr = svg.getBoundingClientRect();
  const pr = plant.getBoundingClientRect();
  const fr = flower ? flower.getBoundingClientRect() : { width: 0, height: 0 };
  const info = stage.querySelector('.bloom-stage__info');
  const res = stage.querySelector('.bloom-stage__res');
  const ir = info ? info.getBoundingClientRect() : null;
  const rr = res ? res.getBoundingClientRect() : null;
  const A = (el, n) => (el ? (el.getAttribute(n) || '') : null);
  const ALLOW_OPACITY = new Set(['bl-ground', 'bl-halo']);
  const solidOpacityBad = [];
  for (const el of svg.querySelectorAll('#bl-plantWrap [opacity], #bl-plantWrap [style*="opacity"]')) {
    if (ALLOW_OPACITY.has(el.id)) continue;
    if (el.closest && el.closest('#bl-halo')) continue;
    const attr = el.getAttribute('opacity');
    const stRaw = el.style ? el.style.opacity : '';
    const v1 = attr !== null ? parseFloat(attr) : null;
    const v2 = stRaw !== '' ? parseFloat(stRaw) : null;
    const badV = (v1 !== null && Number.isFinite(v1) && v1 < 0.999) ? v1
      : ((v2 !== null && Number.isFinite(v2) && v2 < 0.999) ? v2 : null);
    if (badV !== null) solidOpacityBad.push((el.id || el.getAttribute('class') || el.tagName) + ':' + badV);
  }
  // 3.10.16 实体部件改 display:none 后，n=0 时 #bl-plant 内无可见几何（bbox 退化为 0×0 点），
  // 此时不存在越界实体；非空植株才按包围盒判越界
  const plantEmpty = pr.width < 1 && pr.height < 1;
  const overflow = plantEmpty
    ? { l: -999, r: -999, t: -999, b: -999 }
    : {
        l: Math.round(sr.left - pr.left),
        r: Math.round(pr.right - sr.right),
        t: Math.round(sr.top - pr.top),
        b: Math.round(pr.bottom - sr.bottom),
      };
  return {
    overflow,
    flowerSize: [Math.round(fr.width), Math.round(fr.height)],
    hScroll: stage.scrollWidth - stage.clientWidth,
    infoWithin: !!ir && ir.bottom <= innerHeight + 1 && ir.left >= -1 && ir.right <= innerWidth + 1,
    resWithin: !rr || (rr.left >= -1 && rr.right <= innerWidth + 1),
    solidOpacityBad,
    plantDisplay: A(plant, 'display'),
    flowerDisplay: A(flower, 'display'),
    tipDisplay: A(svg.querySelector('#bl-tip'), 'display'),
    spearDisplay: A(svg.querySelector('#bl-spear'), 'display'),
    cotylDisplay: A(svg.querySelector('#bl-cotyl'), 'display'),
    shellDisplay: A(svg.querySelector('#bl-shell'), 'display'),
  };
}


export const sweepMetrics = () => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const svg = stage.querySelector('.bloom-stage__svg');
  if (!svg) return null;
  const $ = (id) => svg.querySelector('#' + id);
  const A = (el, n) => (el ? (el.getAttribute(n) || '') : '');
  const N = (el, n) => { const v = parseFloat(A(el, n)); return Number.isFinite(v) ? v : null; };
  const nn = (s) => (String(s || '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const seed = $('bl-seed'), seedL = $('bl-seedL'), seedR = $('bl-seedR');
  const mound = $('bl-baseFront');
  const crack = $('bl-crack');
  const crackPaths = crack ? [...crack.querySelectorAll('path')] : [];
  const crumbs = mound ? [...mound.querySelectorAll('.bl-crumb')] : [];
  const crumbPaths = crumbs.map((g) => g.querySelector('path'));
  const stemFill = $('bl-stemFill');
  const stemHi = $('bl-stemHi');
  const stemD = A(stemFill, 'd');
  // 茎轮廓：M+24L（左侧）→ C 三次贝塞尔圆头 → 24L（右侧逆序）→ Z
  const cmds = stemD.match(/[MLCZ][^MLCZ]*/g) || [];
  const cIdx = cmds.findIndex((s) => s[0] === 'C');
  let stemHasCap = cIdx > 0;
  let stemTopW = null, stemMidW = null, stemRatio = null;
  if (cIdx > 0) {
    const left = cmds.slice(0, cIdx).map((s) => { const p = nn(s.slice(1)); return [p[0], p[1]]; });
    const cpts = nn(cmds[cIdx].slice(1));
    // 只取 L 段（排除尾部 Z；否则会多出一个 [undefined, undefined] 让右列错位）
    const right = cmds.slice(cIdx + 1).filter((s) => s[0] === 'L').map((s) => { const p = nn(s.slice(1)); return [p[0], p[1]]; }).reverse();
    if (cpts.length >= 6) right.push([cpts[4], cpts[5]]);
    const dist = (i) => {
      if (!left[i] || !right[i]) return null;
      return Math.hypot(left[i][0] - right[i][0], left[i][1] - right[i][1]);
    };
    stemTopW = dist(left.length - 1);
    stemMidW = dist(Math.round((left.length - 1) * 0.3));
    stemRatio = (stemTopW != null && stemMidW) ? stemTopW / stemMidW : null;
  }
  const hiPts = nn(A(stemHi, 'd'));
  let stemHiInside = hiPts.length >= 2;
  let stemHiTopY = null;
  for (let i = 0; i + 1 < hiPts.length; i += 2) {
    const pt = svg.createSVGPoint(); pt.x = hiPts[i]; pt.y = hiPts[i + 1];
    if (stemHiTopY === null || pt.y < stemHiTopY) stemHiTopY = pt.y;
    try { if (!stemFill.isPointInFill(pt)) stemHiInside = false; } catch (_e) { /* ignore */ }
  }
  // 裂缝所有采样点都落在土堆轮廓内（clipPath 与土堆共用 MOUND_D）
  const moundPath = document.querySelector('#bl-moundClip path');
  const crackClip = A(crack, 'clip-path');
  let crackInside = !!moundPath && crackPaths.length > 0;
  if (moundPath) {
    for (const p of crackPaths) {
      let len = 0;
      try { len = p.getTotalLength(); } catch (_e) { len = 0; }
      for (let k = 0; k <= 12; k++) {
        const q = p.getPointAtLength(len * k / 12);
        const sp = svg.createSVGPoint(); sp.x = q.x; sp.y = q.y;
        try { if (!moundPath.isPointInFill(sp)) crackInside = false; } catch (_e) { /* ignore */ }
      }
    }
  }
  const leavesG = $('bl-leaves');
  const petG = $('bl-petioles');
  const petGroups = petG ? [...petG.children] : [];
  const leafEls = leavesG ? [...leavesG.querySelectorAll('.bl-leaf, .bl-leaflet')] : [];
  const cotyl = $('bl-cotyl');
  const cotylLeaf = cotyl ? cotyl.querySelector('.bl-cotyl__leaf') : null;
  const cotylFillEl = cotyl ? cotyl.querySelector('.bl-cotyl__fill') : null;
  const cotylLeafNums = nn(A(cotylLeaf, 'transform'));
  const tip = $('bl-tip'), spear = $('bl-spear');
  const halo = $('bl-halo');
  const flower = $('bl-flower');
  const fT = nn(A(flower, 'transform'));
  const petals = flower ? [...flower.querySelectorAll('#bl-petals > g')] : [];
  const petalTs = petals.map((g) => nn(A(g, 'transform')));
  const outer = petalTs.slice(0, 5);
  const avg = (arr, ix) => (arr.length ? arr.reduce((a, t) => a + (Number.isFinite(t[ix]) ? t[ix] : 0), 0) / arr.length : null);
  const core = $('bl-core');
  const coreN = nn(A(core, 'transform'));
  const shell = $('bl-shell');
  const motesEls = $('bl-motes') ? [...$('bl-motes').children] : [];
  const motesShown = motesEls.filter((c) => A(c, 'display') !== 'none').length;
  const thorns = svg.querySelectorAll('#bl-thorns .bl-thorn');
  const sun = stage.querySelector('.bloom-stage__ambient--sun');
  const pw = nn(A($('bl-plantWrap'), 'transform'));
  // 花头世界坐标（含 plantWrap 平移/缩放与弹性挤压；SOIL=212）：x = BX + sx*(ax-150), y = BY + sy*(ay-212)
  let headWorld = null;
  if (pw.length >= 4 && fT.length >= 2) headWorld = [pw[0] + pw[2] * (fT[0] - 150), pw[1] + pw[3] * (fT[1] - 212)];
  const motesInfo = motesEls.map((c) => {
    const op = N(c, 'opacity');
    const d = A(c, 'display');
    const cx = N(c, 'cx'), cy = N(c, 'cy');
    const vis = d !== 'none' && op !== null && op > 0.001;
    return { d, op, cx, cy, r: N(c, 'r'), vis };
  });
  const moteVisList = motesInfo.filter((m) => m.vis);
  const moteDists = headWorld ? moteVisList.map((m) => Math.hypot(m.cx - headWorld[0], m.cy - headWorld[1])) : [];
  // 实体部件透明度违规：plantWrap 内除「地面阴影 / 花头柔光」外，任何元素不得带 0<opacity<1 的透明度
  const ALLOW_OPACITY = new Set(['bl-ground', 'bl-halo']);
  const solidOpacityBad = [];
  for (const el of svg.querySelectorAll('#bl-plantWrap [opacity], #bl-plantWrap [style*="opacity"]')) {
    if (ALLOW_OPACITY.has(el.id)) continue;
    if (el.closest && el.closest('#bl-halo')) continue;
    const attr = el.getAttribute('opacity');
    const stRaw = el.style ? el.style.opacity : '';
    const v1 = attr !== null ? parseFloat(attr) : null;
    const v2 = stRaw !== '' ? parseFloat(stRaw) : null;
    const badV = (v1 !== null && Number.isFinite(v1) && v1 < 0.999) ? v1
      : ((v2 !== null && Number.isFinite(v2) && v2 < 0.999) ? v2 : null);
    if (badV !== null) solidOpacityBad.push((el.id || el.getAttribute('class') || el.tagName) + ':' + badV);
  }
  const crumbInfo = crumbs.map((g, i) => ({ d: A(g, 'display'), tr: A(g, 'transform'), op: N(g, 'opacity'), pop: N(crumbPaths[i], 'opacity') }));
  const stemNums = nn(stemD);
  let stemYTop = null;
  for (let i = 1; i < stemNums.length; i += 2) {
    if (stemYTop === null || stemNums[i] < stemYTop) stemYTop = stemNums[i];
  }
  return {
    solidOpacityBad,
    plantDisplay: A($('bl-plant'), 'display'),
    seedDisplay: A(seed, 'display'),
    seedOpacity: N(seed, 'opacity'),
    seedTransform: A(seed, 'transform'),
    seedLTransform: A(seedL, 'transform'),
    seedRTransform: A(seedR, 'transform'),
    seedLNums: nn(A(seedL, 'transform')),
    seedRNums: nn(A(seedR, 'transform')),
    moundTransform: A(mound, 'transform'),
    moundNums: nn(A(mound, 'transform')),
    crackDisplay: A(crack, 'display'),
    crackOpacity: N(crack, 'opacity'),
    crackClip,
    crackInside,
    crackDash: crackPaths.map((p) => N(p, 'stroke-dashoffset')),
    crackDashTotal: crackPaths.map((p) => {
      const da = A(p, 'stroke-dasharray').split(/\s+/).map(Number);
      return Number.isFinite(da[0]) ? da[0] : null;
    }),
    crumbsShown: crumbInfo.filter((c) => c.d !== 'none').length,
    crumbInfo,
    crumbOpacity: crumbInfo.length ? crumbInfo[0].op : null,
    crumbTransform: crumbInfo.length ? crumbInfo[0].tr : '',
    stemDisplay: A(stemFill, 'display'),
    stemOpacity: N(stemFill, 'opacity'),
    stemD,
    stemHasCap,
    stemTopW,
    stemMidW,
    stemRatio,
    stemHiInside,
    stemHiTopY,
    stemYTop,
    cotylExists: !!cotyl,
    cotylFallExists: !!$('bl-cotylFall'),
    cotylDisplay: A(cotyl, 'display'),
    cotylOpacity: N(cotyl, 'opacity'),
    cotylTransform: A(cotyl, 'transform'),
    cotylLeafTransform: A(cotylLeaf, 'transform'),
    cotylLeafRot: cotylLeafNums.length ? cotylLeafNums[0] : null,
    cotylLeafScale: cotylLeafNums.length >= 2 ? cotylLeafNums[1] : null,
    cotylFill: A(cotylFillEl, 'fill'),
    tipDisplay: A(tip, 'display'),
    tipOpacity: N(tip, 'opacity'),
    tipTransform: A(tip, 'transform'),
    tipNums: nn(A(tip, 'transform')),
    spearDisplay: A(spear, 'display'),
    leafNodesShown: petGroups.filter((g) => A(g, 'display') !== 'none').length,
    leafSig: leafEls.map((el) => A(el, 'transform')),
    petDisplay: petGroups.map((g) => A(g, 'display')),
    thornsShown: [...thorns].filter((g) => A(g, 'display') !== 'none').length,
    thornSig: [...thorns].map((g) => A(g, 'transform')),
    flowerDisplay: A(flower, 'display'),
    flowerOpacity: N(flower, 'opacity'),
    flowerTransform: A(flower, 'transform'),
    flowerScale: fT.length >= 5 ? fT[4] : null,
    flowerRot: fT.length >= 3 ? fT[2] : null,
    flowerTranslate: fT.length >= 2 ? [fT[0], fT[1]] : null,
    shellDisplay: A(shell, 'display'),
    shellOpacity: N(shell, 'opacity'),
    shellTransform: A(shell, 'transform'),
    coreDisplay: A(core, 'display'),
    coreScale: coreN.length ? coreN[0] : null,
    petalCount: petals.length,
    petalSig: petals.map((g) => A(g, 'transform')),
    outerAvgK: avg(outer, 5),
    outerAvgTilt: avg(outer, 3),
    haloOpacity: N(halo, 'opacity'),
    haloDisplay: A(halo, 'display'),
    haloTransform: A(halo, 'transform'),
    moteTotal: motesEls.length,
    moteShown: motesShown,
    moteCount: moteVisList.length,
    moteR: motesEls.length ? N(motesEls[0], 'r') : null,
    moteMinDist: moteDists.length ? Math.min(...moteDists) : null,
    moteMaxDist: moteDists.length ? Math.max(...moteDists) : null,
    moteOpMin: moteVisList.length ? Math.min(...moteVisList.map((m) => m.op)) : null,
    moteOpMax: moteVisList.length ? Math.max(...moteVisList.map((m) => m.op)) : null,
    moteBounds: moteVisList.length ? [
      Math.min(...moteVisList.map((m) => m.cx)), Math.max(...moteVisList.map((m) => m.cx)),
      Math.min(...moteVisList.map((m) => m.cy)), Math.max(...moteVisList.map((m) => m.cy)),
    ] : null,
    moteSig: motesInfo.map((m) => (m.vis ? [m.cx, m.cy, m.r, m.op].join(',') : 'off')).join('|'),
    sunOpacity: sun ? parseFloat(sun.style.opacity || '0') : null,
    plantWrap: A($('bl-plantWrap'), 'transform'),
    G: pw.length >= 3 ? pw[2] : null,
    groundCx: N($('bl-ground'), 'cx'),
  };
}


export const testPanelSnap = () => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const q = (s) => stage.querySelector(s);
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
  };
  const overlap = (a, b) => {
    if (!a || !b) return false;
    return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
  };
  const toggle = q('[data-role="testSceneToggle"]');
  const panel = q('[data-role="testPanel"]');
  const closeBtn = q('.bloom-stage__close');
  const resetBtn = q('.bloom-stage__testreset');
  const noteEl = q('.bloom-testctl__note');
  const chips = [...stage.querySelectorAll('[data-test-kind]')].map((c) => ({
    kind: c.dataset.testKind, val: c.dataset.testVal, label: c.textContent,
    pressed: c.getAttribute('aria-pressed'), disabled: c.disabled,
  }));
  const dayChips = [...stage.querySelectorAll('[data-test-day]')].map((c) => ({
    val: c.dataset.testDay, label: c.textContent, pressed: c.getAttribute('aria-pressed'),
  }));
  const actChips = [...stage.querySelectorAll('[data-test-act]')].map((c) => ({
    act: c.dataset.testAct, label: c.textContent,
  }));
  const toggleRect = rect(toggle);
  const resetRect = (resetBtn && !resetBtn.hidden) ? rect(resetBtn) : null;
  const panelRect = rect(panel);
  const stageRect = rect(stage);
  const tcs = toggle ? getComputedStyle(toggle) : null;
  const pcs = panel ? getComputedStyle(panel) : null;
  const panelVisible = !!panel && panel.hidden === false && pcs.display !== 'none'
    && panelRect.w > 0 && panelRect.h > 0;
  return {
    hasToggle: !!toggle, hasPanel: !!panel,
    toggleCount: document.querySelectorAll('[data-role="testSceneToggle"]').length,
    panelCount: document.querySelectorAll('[data-role="testPanel"]').length,
    toggleVisible: !!toggle && toggle.offsetParent !== null && toggleRect.w > 0 && toggleRect.h > 0,
    toggleText: toggle ? toggle.textContent : '',
    toggleAria: toggle ? toggle.getAttribute('aria-label') : '',
    expanded: toggle ? toggle.getAttribute('aria-expanded') : '',
    toggleRect, closeRect: rect(closeBtn), resetRect, panelRect, stageRect,
    toggleOverlapClose: toggle ? overlap(toggleRect, rect(closeBtn)) : null,
    toggleOverlapReset: toggle && resetRect ? overlap(toggleRect, resetRect) : null,
    panelOverlapToggle: panel && toggle ? overlap(panelRect, toggleRect) : null,
    panelHidden: panel ? panel.hidden : null,
    panelDisplay: pcs ? pcs.display : '',
    panelVisible,
    panelZ: pcs ? pcs.zIndex : '',
    toggleZ: tcs ? tcs.zIndex : '',
    togglePos: tcs ? tcs.position : '',
    toggleTitle: toggle ? toggle.getAttribute('title') : '',
    toggleInlineLeft: toggle ? toggle.style.left : '',
    toggleInlineTop: toggle ? toggle.style.top : '',
    panelInlineLeft: panel ? panel.style.left : '',
    panelInlineTop: panel ? panel.style.top : '',
    panelInlineTransform: panel ? panel.style.transform : '',
    chips, dayChips, actChips, note: noteEl ? noteEl.textContent : '',
    testResetVisible: !!resetBtn && !resetBtn.hidden && rect(resetBtn).w > 0,
  };
}


export const giftSheetSnap = () => {
  const el = document.querySelector('.bloom-sheet');
  if (!el) return null;
  const q = (s) => el.querySelector(s);
  const card = q('.bloom-sheet__card');
  const notice = q('[data-role="sheetNotice"]');
  const send = q('[data-role="sheetSend"]');
  const art = q('[data-role="sheetArt"]');
  const cs = (n) => getComputedStyle(n);
  const r = card ? card.getBoundingClientRect() : null;
  return {
    exists: true,
    hidden: el.hidden,
    show: el.classList.contains('bloom-sheet--show'),
    motion: el.classList.contains('bloom-motion'),
    aria: el.getAttribute('aria-label') || '',
    title: (q('.bloom-sheet__title') || {}).textContent || '',
    name: (q('[data-role="sheetName"]') || {}).textContent || '',
    lang: (q('[data-role="sheetLang"]') || {}).textContent || '',
    quota: (q('[data-role="sheetQuota"]') || {}).textContent || '',
    noticeHidden: notice ? notice.hidden : null,
    notice: notice ? notice.textContent : '',
    sendDisabled: send ? send.disabled : null,
    cancelText: (q('[data-act="sheet-cancel"]') || {}).textContent || '',
    sendText: send ? send.textContent : '',
    artSvgCount: art ? art.querySelectorAll('svg').length : 0,
    transitionDur: cs(el).transitionDuration,
    cardTransitionDur: card ? cs(card).transitionDuration : '',
    cardTransform: card ? cs(card).transform : '',
    within: !!r && r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
  };
}


export const cssOpOne = (v) => Number(v) >= 0.99;
export const cssOpZero = (v) => Number(v) <= 0.01;
