#!/usr/bin/env node
/**
 * 三屏视觉定版组件测试（PR 门禁 Node 回归，**不连库、不登录、零网络**）。
 *
 * 覆盖 2026-12-30「3D 童话风」定版（设计真值 .probe/bloom-prototype/style-lab）：
 *   ① 登录页（真实 public/login.html + login.css + login.js 模块加载）：
 *      - 任务板背景图加载、品牌徽章/标题/副标题、真实表单 id（#loginForm/#username/
 *        #password/#errorMsg/#submitBtn）与提交文案「进入我们的小世界」保留
 *      - 无原型「样板模式」提示文案
 *      - 定版 computed style：天空蓝底、暖白毛玻璃卡片、暖奶油输入框、3D 果冻主按钮
 *      - 真实登录逻辑：空提交提示「请输入用户名和密码」，输入时清空错误
 *   ② 纪念日面板（真实 public/index.html 的 #anniPanel 片段 + style.css + 真实 anniversary.js）：
 *      - 结构：概念 A 第二版「手账明信片」定稿（12-31）—— scrim / 封面双层 img / ✕ / 玫瑰纸页 /
 *        无白圈纯桃心封缄 / 在一起天数 / 点状引导线三行倒计时 / 描边轻胶囊写入口
 *      - hero 环境动效层（v60 定稿）：.anni__fx 三时段叠加层（清晨大柔光+日核+原图心形气球抠图 sprite 轻晃（已去 9 光尘）/
 *        中午 3 只原图蝴蝶抠图 sprite 原位轻飞+轻扇翅（无 CSS 假蝴蝶/花瓣）/
 *        晚上月晕+灯晕+7 冷星+1 暖星（W2）+树上 11 颗真实灯泡微闪+4 只柔光斑萤火虫）、13 组 keyframes、
 *        z1/pointer-events none/cqw 舞台、reduced-motion 与 html.e2e-stable 下全部静止、#anniHero[data-slot] 驱动生效 FX slot
 *      - slotByHour 边界（05–11 清晨 / 11–17 中午 / 17–05 晚上）与 ANNI_SLOTS 三张图映射（清晨/中午为干净底图）
 *      - 固定本地时间 08 / 13 / 20 打开：立即显示对应时段图（active src / alt / data-slot）、
 *        面板显示、天数/三行倒计时从 0 开始滚动并在 1.5s/0.9s 后到达目标、三行错峰入场
 *      - 跨时段：定版「按时间换图」在时段变化时双层 img 交叉淡入切到新图，hero data-slot 与 FX 同步切换
 *      - 关闭/切换 API、reduced-motion 下数字直达终值且无入场动画、e2e-stable 下 FX 静止
 *      - app.js 接线（scrim / ✕ / ESC → closeAnniversaryPanel）
 *   ③ 空状态（app.js 源码 + style.css 真实 CSS）：
 *      - 空篮子插画 / 文案 / 单 CTA「＋ 加一条」→ openAddPanel('empty_state')，无旧心 SVG/双按钮
 *      - 定版 computed style：插画 196、multiply + 径向遮罩、overline 暖棕、果冻 CTA
 *   ④ 资源与缓存：定版素材落盘（含清晨干净底图 + 气球 sprite + 柔光斑萤火虫 + 中午干净底图 + 3 只蝴蝶 sprite）、sw.js 预缓存登记
 *
 * 用法：node scripts/test_theme_screens_component.mjs
 */
import { chromium } from 'playwright';
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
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
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

const indexHtml = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
const appJs = readFileSync(join(PUBLIC, 'js/app.js'), 'utf8');
const anniJs = readFileSync(join(PUBLIC, 'js/anniversary.js'), 'utf8');
const anniToolsJs = readFileSync(join(PUBLIC, 'js/anniversary-test-tools.js'), 'utf8');
const envSwitchJs = readFileSync(join(PUBLIC, 'js/env-switch.js'), 'utf8');
const swJs = readFileSync(join(PUBLIC, 'sw.js'), 'utf8');
const styleCss = readFileSync(join(PUBLIC, 'css/style.css'), 'utf8');

/** 按 id 从真实 index.html 抽取一个元素（按同名标签嵌套计数找到闭合），保证台架 DOM 与线上一致 */
function extractById(html, id) {
  const open = new RegExp(`<([a-zA-Z0-9]+)[^>]*\\bid="${id}"[^>]*>`);
  const m = open.exec(html);
  if (!m) return '';
  const tag = m[1];
  const re = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'g');
  re.lastIndex = m.index;
  let depth = 0;
  let mm;
  while ((mm = re.exec(html))) {
    if (mm[0].startsWith('</')) depth--;
    else depth++;
    if (depth === 0) return html.slice(m.index, re.lastIndex);
  }
  return '';
}

const anniMarkup = extractById(indexHtml, 'anniPanel');
const ANNI_HARNESS_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>anni harness</title>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="/css/style.css">
<style>body { margin: 0; background: #fdfbf9; font-family: -apple-system, "PingFang SC", sans-serif; }</style>
</head><body>
${anniMarkup}
<script type="module">
import * as anni from '/js/anniversary.js';
window.__anni = anni;
window.__anniReady = true;
</script>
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
    if (u.pathname === '/__anni_harness.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : ANNI_HARNESS_HTML);
      return;
    }
    const file = safeStaticPath(u.pathname);
    if (!file || !existsSync(file) || !statSync(file).isFile()) {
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

const pageErrors = [];
const externalRequests = [];
const guard = guardReadOnly();
let browser = null;

async function openPage({ reducedMotion = 'no-preference', fixedTime = null } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion });
  const page = await context.newPage();
  guard.attach(page);
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  // 允许本地静态资源与 /rest/v1/（交给只读守卫拦截写入），其余外网一律 abort 并记账
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(BASE + '/') || url.includes('/rest/v1/')) return route.fallback();
    externalRequests.push(url);
    return route.abort();
  });
  if (fixedTime) await page.clock.setFixedTime(fixedTime);
  return { context, page };
}

async function openAnniHarness(opts = {}) {
  const { context, page } = await openPage(opts);
  await page.goto(`${BASE}/__anni_harness.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__anniReady === true, null, { timeout: 5000 });
  return { context, page };
}

/** 与 anniversary.js 相同的期望值计算（使用页面内固定后的本地时间） */
function expectedNumbersInPage() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayMs = 24 * 60 * 60 * 1000;
  const days = Math.round((today - new Date(2019, 11, 12)) / dayMs);
  const next = (m, d) => {
    let t = new Date(now.getFullYear(), m - 1, d);
    if (t < today) t = new Date(now.getFullYear() + 1, m - 1, d);
    return Math.round((t - today) / dayMs);
  };
  return { days, counts: [next(5, 27), next(4, 19), next(4, 11)] };
}

try {
  browser = await chromium.launch();

  /* ───────────── ① 登录页 ───────────── */
  console.log('=== ① 登录页：3D 童话定版 + 真实登录逻辑 ===');
  {
    const { context, page } = await openPage();
    await page.goto(`${BASE}/login.html`, { waitUntil: 'load' });
    await page.waitForSelector('.login__card', { timeout: 10000 });
    // 等 login.js 异步 init（auth.getCurrentUser）完成后再做表单交互
    await page.waitForTimeout(700);

    const info = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const bg = q('.login__bg');
      const card = q('.login__card');
      const login = q('.login');
      const submit = q('#submitBtn');
      const input = q('#username');
      const pass = q('#password');
      const autoFocused = document.activeElement === input;
      // 非测试环境 login.js 会自动聚焦用户名（聚焦态描边 #ffb19a，0.18s 过渡到基础描边）
      // 先关过渡 + 失焦，量完基础态后恢复
      if (autoFocused) input.style.transition = 'none';
      if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
      const csCard = getComputedStyle(card);
      const csInput = getComputedStyle(input);
      const csSubmit = getComputedStyle(submit);
      const result = {
        formId: q('form')?.id,
        formClass: q('form')?.className,
        hasUser: !!input,
        hasPass: !!pass,
        userPlaceholder: input?.getAttribute('placeholder'),
        passPlaceholder: pass?.getAttribute('placeholder'),
        hasError: !!q('#errorMsg'),
        submitText: submit?.textContent.trim(),
        bgSrc: bg?.getAttribute('src'),
        bgComplete: bg?.complete,
        bgW: bg?.naturalWidth,
        bgFit: bg ? getComputedStyle(bg).objectFit : null,
        title: q('.login__title')?.textContent,
        subtitle: q('.login__subtitle')?.textContent,
        hasBadge: !!q('.login__badge'),
        envBadge: q('.login__env')?.getAttribute('data-env-badge'),
        hintExists: !!q('.login__hint'),
        bodyText: document.body.innerText || '',
        loginBgColor: getComputedStyle(login).backgroundColor,
        cardRadius: csCard.borderRadius,
        cardDisplay: csCard.display,
        cardBackdrop: csCard.backdropFilter || csCard.webkitBackdropFilter || '',
        cardBorder: csCard.borderTopColor,
        inputHeight: csInput.height,
        inputBorderWidth: csInput.borderTopWidth,
        inputBorderColor: csInput.borderTopColor,
        inputBg: csInput.backgroundImage,
        inputPlaceholderColor: getComputedStyle(input, '::placeholder').color,
        submitHeight: csSubmit.height,
        submitBg: csSubmit.backgroundImage,
        submitShadow: csSubmit.boxShadow,
        submitRadius: csSubmit.borderRadius,
        autoFocused,
      };
      if (autoFocused) input.style.transition = '';
      return result;
    });

    check('login 真实表单结构保留：#loginForm.form.login__card / #username / #password / #errorMsg / #submitBtn',
      info.formId === 'loginForm' && /\blogin__card\b/.test(info.formClass || '')
      && info.hasUser && info.hasPass && info.hasError
      && info.userPlaceholder === '大宝贝 / 小宝宝' && info.passPlaceholder === '输入密码'
      && info.submitText === '进入我们的小世界',
      JSON.stringify(info));
    check('login 品牌区：徽章 + 标题「爱的清单」+ 副标题「一起消灭琐碎事项」+ 环境角标挂载点',
      info.hasBadge && info.title === '爱的清单' && info.subtitle === '一起消灭琐碎事项'
      && info.envBadge === '测试环境',
      JSON.stringify({ hasBadge: info.hasBadge, title: info.title, subtitle: info.subtitle, envBadge: info.envBadge }));
    check('login 任务板背景插画已加载（/images/login-bg-taskboard.webp，cover 铺满）',
      info.bgSrc === '/images/login-bg-taskboard.webp' && info.bgComplete && info.bgW > 0
      && info.bgFit === 'cover',
      JSON.stringify({ src: info.bgSrc, complete: info.bgComplete, w: info.bgW, fit: info.bgFit }));
    check('login 无原型「样板模式」提示（样板文案不搬进正式页）',
      info.hintExists === false && !/样板/.test(info.bodyText),
      JSON.stringify({ hintExists: info.hintExists }));
    check('login 定版样式：天空蓝底 #bfe9ff / 暖白卡片 radius 30 / backdrop blur / 暖奶油输入框 48px',
      info.loginBgColor === 'rgb(191, 233, 255)'
      && info.cardRadius === '30px' && info.cardDisplay === 'flex' && /blur\(14px\)/.test(info.cardBackdrop)
      && /255,\s*255,\s*255/.test(info.cardBorder)
      && info.inputHeight === '48px' && info.inputBorderWidth === '2px'
      && /255,\s*227,\s*207/.test(info.inputBorderColor)
      && /255,\s*249,\s*240/.test(info.inputBg)
      && /195,\s*180,\s*162/.test(info.inputPlaceholderColor),
      JSON.stringify({
        loginBgColor: info.loginBgColor, cardRadius: info.cardRadius, cardBackdrop: info.cardBackdrop,
        cardBorder: info.cardBorder, inputHeight: info.inputHeight, inputBorderColor: info.inputBorderColor,
        inputBg: info.inputBg, placeholder: info.inputPlaceholderColor,
      }));
    check('login 3D 果冻主按钮：暖色渐变 #ff9a7c→#ff6f6f→#f25a6a + 5px 立体底边 + 52px 高',
      /255,\s*154,\s*124/.test(info.submitBg) && /255,\s*111,\s*111/.test(info.submitBg)
      && /242,\s*90,\s*106/.test(info.submitBg) && /201,\s*74,\s*94/.test(info.submitShadow)
      && info.submitHeight === '52px' && info.submitRadius === '999px',
      JSON.stringify({ bg: info.submitBg, shadow: info.submitShadow, h: info.submitHeight, r: info.submitRadius }));

    // 真实登录逻辑：空提交 → 错误提示；输入 → 清空错误
    await page.click('#submitBtn');
    await page.waitForFunction(() => {
      const el = document.getElementById('errorMsg');
      return el && !el.hidden && el.textContent.trim().length > 0;
    }, null, { timeout: 4000 });
    const errText = await page.evaluate(() => document.getElementById('errorMsg').textContent.trim());
    check('login 真实表单校验保留：空提交提示「请输入用户名和密码」',
      errText === '请输入用户名和密码', `got ${errText}`);
    await page.fill('#username', 'smoke-test');
    const errHidden = await page.evaluate(() => document.getElementById('errorMsg').hidden);
    check('login 真实登录逻辑：输入时清空错误提示', errHidden === true, `hidden=${errHidden}`);
    await context.close();
  }

  /* ───────────── ② 纪念日面板：结构与时段逻辑 ───────────── */
  console.log('=== ② 纪念日面板：概念 A 第二版手账明信片 / 三时段图 / 选 A 动效 ===');
  {
    check('index.html #anniPanel 概念 A 第二版结构齐全（scrim / 封面双层 img / ✕ / 纸页 / 封缄 / 天数 / 三行倒计时 / 写入口）',
      ['id="anniScrim"', 'id="anniClose"', 'id="anniHero"', 'id="anniHeroImgA"', 'id="anniHeroImgB"',
        'id="anniPanelDays"', 'id="anniPanelWedding"', 'id="anniPanelBirthday1"', 'id="anniPanelBirthday2"',
        'id="writeNoteBtn"'].every((s) => anniMarkup.includes(s))
      && /aria-label="纪念日"/.test(anniMarkup) && / aria-modal="true"/.test(anniMarkup),
      `anniMarkup ${anniMarkup.length} chars`);
    const panelOrder = {
      heroAt: anniMarkup.indexOf('id="anniHero"'),
      closeAt: anniMarkup.indexOf('id="anniClose"'),
      paperAt: anniMarkup.indexOf('class="anni-panel__paper"'),
      sealAt: anniMarkup.indexOf('class="anni-panel__seal"'),
      sealGradAt: anniMarkup.indexOf('id="anniSealGrad"'),
      daysAt: anniMarkup.indexOf('id="anniPanelDays"'),
      listAt: anniMarkup.indexOf('class="anni-panel__list"'),
      writeAt: anniMarkup.indexOf('id="writeNoteBtn"'),
    };
    check('index.html 纪念日面板为新版层级（封面含 ✕ → 玫瑰纸页含封缄/天数/倒计时/写入口；封缄=无白圈玫瑰桃心，三行点状引导线，写入口=铅笔 SVG 轻胶囊）',
      panelOrder.heroAt >= 0 && panelOrder.closeAt > panelOrder.heroAt && panelOrder.paperAt > panelOrder.closeAt
      && panelOrder.sealAt > panelOrder.paperAt && panelOrder.sealGradAt > panelOrder.sealAt
      && panelOrder.daysAt > panelOrder.sealAt && panelOrder.listAt > panelOrder.daysAt
      && panelOrder.writeAt > panelOrder.listAt
      && anniMarkup.includes('stop-color="#ffb0ca"') && anniMarkup.includes('stop-color="#e85d8d"')
      && (anniMarkup.match(/class="anni-panel__leader"/g) || []).length === 3
      && (anniMarkup.match(/class="anni-panel__label"/g) || []).length === 3
      && /class="anni-panel__writenote"[\s\S]*?<svg[\s\S]*?留一句心里话/.test(anniMarkup),
      JSON.stringify(panelOrder));
    check('index.html 纪念日面板已移除旧结构（无旧粉心/渐变 id/旧主区/旧 hero-text/emoji 图标）',
      !/anni-panel__heart|anniHeartGrad|anni-panel__main|anni-panel__hero-text|anni-panel__ico/.test(anniMarkup));
    check('app.js 纪念日关闭接线齐全（scrim / ✕ / ESC → closeAnniversaryPanel）',
      appJs.includes("closeAnniversaryPanel") && appJs.includes("'anniScrim'")
      && appJs.includes("'anniClose'") && appJs.includes("e.key !== 'Escape'"));
    check('anniversary.js 三时段图映射（清晨/中午为干净底图 anni-morning-clean.webp / anni-noon-clean.webp）与 30s 跨时段巡检 / 1.5s + 0.9s 动效节奏常量',
      ['/images/anni-morning-clean.webp', '/images/anni-noon-clean.webp', '/images/anni-night.webp'].every((s) => anniJs.includes(s))
      && !anniJs.includes('/images/anni-morning.webp')
      && !anniJs.includes('/images/anni-noon.webp')
      && /SLOT_WATCH_MS\s*=\s*30000/.test(anniJs)
      && /DAYS_ROLL_MS\s*=\s*1500/.test(anniJs) && /COUNT_ROLL_MS\s*=\s*900/.test(anniJs));
    check('测试环境动效例外与时段切换器接线：env-switch 写 data-app-env / anniversary 按 isFxEnabled 挂 .anni-panel--motion / 切换器仅 data-app-env=test 启用且无 innerHTML',
      envSwitchJs.includes('document.documentElement.classList.toggle(STABLE_CLASS, test)')
      && envSwitchJs.includes("document.documentElement.dataset.appEnv = test ? 'test' : 'prod';")
      && anniJs.includes("import { isFxEnabled } from './theme.js';")
      && anniJs.includes("from './anniversary-test-tools.js'")
      && anniJs.includes("panel.classList.toggle('anni-panel--motion', isFxEnabled() && !prefersReducedMotion())")
      && anniJs.includes('readTestSlotOverride() || slotByHour(new Date().getHours())')
      && anniJs.includes('mountAnniversarySlotSwitch(document.getElementById(\'anniHero\'), handleTestSlotSelect)')
      && anniToolsJs.includes("document.documentElement.dataset.appEnv === 'test'")
      && anniToolsJs.includes("export const TEST_SLOT_STORAGE_KEY = 'anni_test_slot'")
      && ['真实', '清晨', '中午', '晚上'].every((l) => anniToolsJs.includes(`label: '${l}'`))
      && anniToolsJs.includes('document.createElement')
      && !/innerHTML/.test(anniToolsJs)
      && !/anni-test-switch/.test(anniMarkup),
      JSON.stringify({
        env: envSwitchJs.includes('dataset.appEnv = test'),
        motion: /syncAnniMotionClass[\s\S]{0,120}anni-panel--motion/.test(anniJs),
        gate: anniToolsJs.includes("dataset.appEnv === 'test'"),
      }));

    // ===== ②-a hero 环境动效层（方案①定版）：HTML 结构 / CSS 规则与关键帧 / JS data-slot 同步 =====
    const fxStart = anniMarkup.indexOf('<div class="anni__fx"');
    const fxEnd = anniMarkup.indexOf('<button id="anniClose"', fxStart);
    const fxMarkup = fxStart >= 0 && fxEnd > fxStart ? anniMarkup.slice(fxStart, fxEnd) : '';
    const fxCount = (re) => (fxMarkup.match(re) || []).length;
    const fxHtml = {
      heroInitialSlot: /id="anniHero"[^>]*data-slot="noon"/.test(anniMarkup),
      fxDiv: fxCount(/<div class="anni__fx" aria-hidden="true">/g),
      slots: {
        morning: fxCount(/class="anni__fx-slot" data-fx-slot="morning"/g),
        noon: fxCount(/class="anni__fx-slot" data-fx-slot="noon"/g),
        evening: fxCount(/class="anni__fx-slot" data-fx-slot="evening"/g),
      },
      stage: fxCount(/class="anni__fx-stage"/g),
      sun: fxCount(/class="anni__sun-glow"/g),
      sunCore: fxCount(/class="anni__sun-core"/g),
      mote: fxCount(/class="anni__mote"/g),
      balloon: fxCount(/class="anni__balloon"/g),
      balloonImg: fxCount(/class="anni__balloon"><img src="\/images\/anni-balloon\.webp"[^>]*width="121" height="121"/g),
      bfly: fxCount(/class="anni__bfly anni__bfly--(?:top|right|left)"/g),
      bflyWing: fxCount(/class="anni__bfly-wing"/g),
      bflyImg: fxCount(/class="anni__bfly-wing"><img src="\/images\/anni-bfly-(?:top|right|left)\.webp"/g),
      oldFake: fxCount(/anni__wing|anni__bfly-fly|anni__bfly-body|anni__petal/g),
      moon: fxCount(/class="anni__moon-glow"/g),
      lantern: fxCount(/class="anni__lantern-glow"/g),
      twinkle: fxCount(/class="anni__twinkle"/g),
      twinkleWarm: fxCount(/class="anni__twinkle anni__twinkle--warm"/g),
      warmCoords: [...fxMarkup.matchAll(/anni__twinkle--warm" style="--x:([\d.]+)%;--y:([\d.]+)%/g)].map((m) => `${m[1]},${m[2]}`),
      staleWarmCoords: fxCount(/--x:51\.8%;--y:37\.2%|--x:86\.1%;--y:40\.7%/g),
      bulb: fxCount(/class="anni__bulb"/g),
      firefly: fxCount(/class="anni__firefly"/g),
      fireflyInner: fxCount(/<i><\/i><\/span>/g),
      debugControls: /slot-row|data-anni-slot|persp-btn|data-motion/.test(fxMarkup),
    };
    check('index.html #anniHero 含 .anni__fx 环境动效层（位于 ✕ 之前、aria-hidden，无原型调试控件，hero 初始 data-slot="noon"）',
      fxStart >= 0 && fxEnd > fxStart && fxHtml.fxDiv === 1 && fxHtml.heroInitialSlot
      && fxHtml.slots.morning === 1 && fxHtml.slots.noon === 1 && fxHtml.slots.evening === 1
      && fxHtml.stage === 3 && !fxHtml.debugControls,
      JSON.stringify(fxHtml));
    check('index.html 环境动效元素齐全（清晨 sun-glow+sun-core+1 气球 sprite（无 mote）/ 中午 3 只原图蝴蝶 sprite（无 CSS 假蝴蝶/花瓣）/ 晚上 moon+lantern+7 冷星+1 暖星（W2，无 W1/W3）+11 树上灯泡+4 firefly）',
      fxHtml.sun === 1 && fxHtml.sunCore === 1 && fxHtml.mote === 0
      && fxHtml.balloon === 1 && fxHtml.balloonImg === 1
      && fxHtml.bfly === 3 && fxHtml.bflyWing === 3 && fxHtml.bflyImg === 3 && fxHtml.oldFake === 0
      && fxHtml.moon === 1 && fxHtml.lantern === 1
      && fxHtml.twinkle === 7 && fxHtml.twinkleWarm === 1
      && JSON.stringify(fxHtml.warmCoords) === JSON.stringify(['66.8,36.1']) && fxHtml.staleWarmCoords === 0
      && fxHtml.bulb === 11
      && fxHtml.firefly === 4 && fxHtml.fireflyInner === 4,
      JSON.stringify(fxHtml));

    const fxKeyframes = [
      'anni-sun-breath', 'anni-sun-core-breath', 'anni-balloon-bob',
      'anni-bfly-top-flight', 'anni-bfly-right-flight', 'anni-bfly-left-flight', 'anni-bfly-flap',
      'anni-moon-breath', 'anni-lantern-breath', 'anni-twinkle', 'anni-bulb-twinkle', 'anni-firefly-drift', 'anni-firefly-blink',
    ];
    const fxRetiredKeyframes = [
      'anni-wing-l', 'anni-wing-r', 'anni-bfly-fly-a', 'anni-bfly-fly-b', 'anni-bfly-fly-c', 'anni-petal-fall', 'anni-mote-float',
    ];
    const fxCssChecks = {
      missingKeyframes: fxKeyframes.filter((k) => !new RegExp(`@keyframes\\s+${k}\\b`).test(styleCss)),
      retiredKeyframes: fxRetiredKeyframes.filter((k) => new RegExp(`@keyframes\\s+${k}\\b`).test(styleCss)),
      retiredSelectors: (styleCss.match(/\.anni__petal|\.anni__bfly-fly|\.anni__wing\b|\.anni__bfly-body|\.anni-panel__hero-text|\.anni-panel__ico\b|\.anni-panel__hero::after|\.anni__mote\b/g) || []),
      selectors: [
        '.anni__fx { position: absolute; inset: 0; z-index: 1; pointer-events: none; }',
        '.anni__fx-slot { position: absolute; inset: 0; opacity: 0; transition: opacity 0.55s ease; }',
        '.anni-panel__hero[data-slot="morning"] .anni__fx-slot[data-fx-slot="morning"]',
        '.anni-panel__hero[data-slot="noon"] .anni__fx-slot[data-fx-slot="noon"]',
        '.anni-panel__hero[data-slot="evening"] .anni__fx-slot[data-fx-slot="evening"]',
        'aspect-ratio: 1280 / 806',
        'container-type: inline-size',
        'mix-blend-mode: screen',
      ].filter((s) => !styleCss.includes(s)),
      stageRule: /\.anni__fx-stage \{[^}]*height: 100%;[^}]*aspect-ratio: 1280 \/ 806;[^}]*container-type: inline-size;/.test(styleCss),
      stageWidthGone: !/\.anni__fx-stage \{[^}]*width: 100%;/.test(styleCss),
      conceptA: [
        'max-width: 378px;',
        'border-radius: 28px;',
        'height: 238px;',
        'margin-top: -22px;',
        'border-radius: 26px 26px 0 0;',
        'font-size: 58px;',
        'width: 46px;',
        'margin-left: -23px;',
        'rgba(207, 95, 139, 0.38)',
        'background-size: 7px 2px;',
        'width: 68cqw;',
        'width: 22cqw;',
        'calc(347 / 1280 * 100%)',
        'calc(196 / 806 * 100%)',
        'calc(121 / 1280 * 100%)',
        'transform-origin: 66.12% 97.52%;',
        'animation: anni-balloon-bob 5.6s ease-in-out infinite;',
        'width: calc(4.4cqw * var(--s, 1));',
        'rgba(255, 250, 232, 0.9) 0%',
        'rgba(255, 236, 180, 0.58) 30%',
        'rgba(255, 214, 130, 0.2) 58%',
        'rgba(255, 200, 110, 0) 80%',
        "url('/images/anni-firefly.webp') center / contain no-repeat",
        'width: 5.8cqw;',
        'calc(715 / 1280 * 100%)',
        'calc(927 / 1280 * 100%)',
        'calc(141 / 1280 * 100%)',
      ].filter((s) => !styleCss.includes(s)),
      reduced: /@media \(prefers-reduced-motion: reduce\) \{\s*\.anni__fx \*, \.anni__fx \*::before, \.anni__fx \*::after \{ animation: none !important; \}/.test(styleCss),
      stable: /html\.e2e-stable \.anni__fx,\s*html\.e2e-stable \.anni__fx \*,\s*html\.e2e-stable \.anni__fx \*::before,\s*html\.e2e-stable \.anni__fx \*::after \{\s*animation: none !important;\s*transition: none !important;\s*\}/.test(styleCss),
    };
    check('产品 CSS 含概念 A 第二版样式（378 卡片/28 圆角/238 封面/-22 纸页/58 天数/46 封缄/描边胶囊）与环境动效层规则（z1/0.55s/三时段 data-slot/height:100% 同坐标系 cqw 舞台/screen 光晕/13 组 keyframes（v60：去 anni-mote-float，增 anni-balloon-bob / anni-bulb-twinkle）/清晨气球 sprite 原位+绕结 pivot/灯泡暖黄径向渐变/萤火虫柔光斑 webp，旧假蝴蝶与花瓣 6 组 keyframes/选择器与 .anni__mote 已清零，reduced-motion 与 e2e-stable 静止）',
      fxCssChecks.missingKeyframes.length === 0 && fxCssChecks.retiredKeyframes.length === 0
      && fxCssChecks.retiredSelectors.length === 0 && fxCssChecks.selectors.length === 0
      && fxCssChecks.stageRule && fxCssChecks.stageWidthGone && fxCssChecks.conceptA.length === 0
      && fxCssChecks.reduced && fxCssChecks.stable,
      JSON.stringify(fxCssChecks));

    const whitelistAnimations = [
      ['anni__sun-glow', 'anni-sun-breath 6s ease-in-out -3s infinite'],
      ['anni__sun-core', 'anni-sun-core-breath 6s ease-in-out -3s infinite'],
      ['anni__balloon', 'anni-balloon-bob 5.6s ease-in-out infinite'],
      ['anni__bfly--top', 'anni-bfly-top-flight 7.5s ease-in-out -1.2s infinite'],
      ['anni__bfly--right', 'anni-bfly-right-flight 9s ease-in-out -2.5s infinite'],
      ['anni__bfly--left', 'anni-bfly-left-flight 8.2s ease-in-out -3.6s infinite'],
      ['anni__bfly-wing', 'anni-bfly-flap var(--flap, 0.42s) ease-in-out var(--flap-delay, 0s) infinite'],
      ['anni__moon-glow', 'anni-moon-breath 6.5s ease-in-out infinite'],
      ['anni__lantern-glow', 'anni-lantern-breath 3.8s ease-in-out infinite'],
      ['anni__twinkle', 'anni-twinkle var(--d, 3s) ease-in-out var(--dl, 0s) infinite'],
      ['anni__bulb', 'anni-bulb-twinkle var(--d, 3.2s) ease-in-out var(--dl, 0s) infinite'],
      ['anni__firefly', 'anni-firefly-drift var(--dur, 10s) ease-in-out var(--delay, 0s) infinite'],
      ['anni__firefly i', 'anni-firefly-blink var(--blink, 2.6s) ease-in-out infinite'],
    ];
    const missingMotionWhitelist = whitelistAnimations.filter(([sel, anim]) =>
      !styleCss.includes(`html.e2e-stable .anni-panel--motion .anni__fx .${sel}`)
      || !styleCss.includes(`animation: ${anim} !important;`));
    const motionCssOk = styleCss.includes('@media (prefers-reduced-motion: no-preference) {')
      && styleCss.includes('html.e2e-stable .anni-panel--motion .anni-panel__card')
      && styleCss.includes('anniPopIn 0.42s cubic-bezier(0.2, 1.5, 0.35, 1) both !important;')
      && styleCss.includes('html.e2e-stable .anni-panel--motion .anni-panel__seal')
      && styleCss.includes('anni-seal-beat 1.8s ease-in-out infinite !important;')
      && styleCss.includes('html.e2e-stable .anni-panel--motion .anni-panel__item')
      && styleCss.includes('anniItemIn 0.44s cubic-bezier(0.2, 1.2, 0.35, 1) both !important;')
      && styleCss.includes('html.e2e-stable .anni-panel--motion .anni-panel__item:nth-child(1) { animation-delay: 120ms !important; }')
      && styleCss.includes('html.e2e-stable .anni-panel--motion .anni-panel__item:nth-child(2) { animation-delay: 210ms !important; }')
      && styleCss.includes('html.e2e-stable .anni-panel--motion .anni-panel__item:nth-child(3) { animation-delay: 300ms !important; }')
      && styleCss.includes('html.e2e-stable .anni-panel--motion .anni-panel__hero-img,')
      && styleCss.includes('html.e2e-stable .anni-panel--motion .anni__fx-slot')
      && styleCss.includes('transition: opacity 0.55s ease !important;');
    const switchCssOk = ['/* 测试环境专用：时段切换条', '.anni-test-switch {', 'left: 12px;', 'top: 12px;', 'z-index: 7;',
      '.anni-test-switch__btn {', '.anni-test-switch__btn.is-active {', 'background: #cf5f8b;'].every((s) => styleCss.includes(s));
    check('CSS 补测试环境人工验收动效白名单（no-preference 下恢复卡片/封缄/三行/0.55s 换图过渡 + 13 组 FX：v60 去 mote，气球/灯泡进出白名单）与测试环境切换条样式（hero 左上 z7）',
      missingMotionWhitelist.length === 0 && motionCssOk && switchCssOk,
      JSON.stringify({ missingMotionWhitelist, motionCssOk, switchCssOk }));

    const heroSyncAt = anniJs.indexOf("getElementById('anniHero')");
    const heroSlotAssignAt = heroSyncAt >= 0 ? anniJs.indexOf('dataset.slot = slot', heroSyncAt) : -1;
    check('anniversary.js applyAnniHero 校验时段后同步 #anniHero.dataset.slot（驱动 FX 层切换）',
      heroSyncAt > anniJs.indexOf('function applyAnniHero')
      && heroSlotAssignAt > heroSyncAt
      && heroSlotAssignAt - heroSyncAt < 200,
      JSON.stringify({ heroSyncAt, heroSlotAssignAt }));

    const { context, page } = await openAnniHarness();
    const initialHidden = await page.evaluate(() => document.getElementById('anniPanel').hidden);
    check('纪念日面板初始 hidden（不拦截页面）', initialHidden === true);

    const slotMap = await page.evaluate(() => {
      const out = {};
      for (const h of [0, 4, 5, 10, 11, 16, 17, 23]) out[h] = window.__anni.slotByHour(h);
      return out;
    });
    const wantMap = { 0: 'evening', 4: 'evening', 5: 'morning', 10: 'morning', 11: 'noon', 16: 'noon', 17: 'evening', 23: 'evening' };
    check('slotByHour 边界正确：清晨 05–11 / 中午 11–17 / 晚上 17–05',
      JSON.stringify(slotMap) === JSON.stringify(wantMap), JSON.stringify(slotMap));

    const slots = await page.evaluate(() => window.__anni.ANNI_SLOTS);
    check('ANNI_SLOTS 三张时段图映射正确（清晨/中午/晚上 → 对应 webp 与 alt）',
      slots.morning && slots.morning.label === '清晨' && slots.morning.src === '/images/anni-morning-clean.webp'
      && slots.noon && slots.noon.label === '中午' && slots.noon.src === '/images/anni-noon-clean.webp'
      && slots.evening && slots.evening.label === '晚上' && slots.evening.src === '/images/anni-night.webp'
      && [slots.morning.alt, slots.noon.alt, slots.evening.alt].every((a) => typeof a === 'string' && a.length > 4),
      JSON.stringify(slots));
    await context.close();
  }

  /* ───────────── ②-b 三个本地时间打开：图 / 数字滚动 / 错峰入场 ───────────── */
  const slotCases = [
    { hour: 8, slot: 'morning', src: '/images/anni-morning-clean.webp', alt: '清晨 · 小兔一家在晨光山坡看日出' },
    { hour: 13, slot: 'noon', src: '/images/anni-noon-clean.webp', alt: '中午 · 小兔一家在花坡野餐' },
    { hour: 20, slot: 'evening', src: '/images/anni-night.webp', alt: '晚上 · 小兔一家在星光下露营' },
  ];
  let hour8Page = null;
  let hour8Expected = null;
  for (const { hour, slot, src, alt } of slotCases) {
    const { context, page } = await openAnniHarness({ fixedTime: new Date(2026, 5, 15, hour, 30, 0) });
    const openInfo = await page.evaluate(() => {
      window.__anni.openAnniversaryPanel();
      const panel = document.getElementById('anniPanel');
      const active = document.querySelector('.anni-panel__hero-img.is-active');
      const other = document.querySelector('.anni-panel__hero-img:not(.is-active)');
      const nums = [...document.querySelectorAll('.anni-panel__count-num')];
      const items = [...document.querySelectorAll('.anni-panel__item')];
      return {
        hour: new Date().getHours(),
        hidden: panel.hidden,
        daysText: document.getElementById('anniPanelDays').textContent,
        numsText: nums.map((n) => n.textContent),
        numsCount: nums.length,
        heroSlot: document.getElementById('anniHero')?.dataset.slot,
        activeSlot: active?.dataset.slot,
        activeSrc: active?.getAttribute('src'),
        activeAlt: active?.getAttribute('alt'),
        activeAriaHidden: active?.getAttribute('aria-hidden'),
        otherActive: other?.classList.contains('is-active'),
        otherAlt: other?.getAttribute('alt'),
        otherAriaHidden: other?.getAttribute('aria-hidden'),
        items: items.map((el) => {
          const cs = getComputedStyle(el);
          return { name: cs.animationName, delay: parseFloat(cs.animationDelay), dur: parseFloat(cs.animationDuration) };
        }),
      };
    });
    check(`本地时间 ${hour} 点：打开即显示${slot === 'morning' ? '清晨' : slot === 'noon' ? '中午' : '晚上'}图（src/alt/data-slot），双层 img 只有一层 active`,
      openInfo.hour === hour && openInfo.hidden === false
      && openInfo.activeSlot === slot && openInfo.activeSrc === src && openInfo.activeAlt === alt
      && openInfo.activeAriaHidden === null && openInfo.otherActive === false
      && openInfo.otherAlt === '' && openInfo.otherAriaHidden === 'true',
      JSON.stringify(openInfo));
    check(`本地时间 ${hour} 点：天数与三行倒计时起始为 0（选 A：0→目标滚动）`,
      openInfo.daysText === '0' && openInfo.numsCount === 3 && openInfo.numsText.every((t) => t === '0'),
      JSON.stringify({ days: openInfo.daysText, nums: openInfo.numsText, n: openInfo.numsCount }));
    check(`本地时间 ${hour} 点：三行错峰上浮入场（anniItemIn，延迟 120/210/300ms，时长 0.44s）`,
      openInfo.items.length === 3
      && openInfo.items.every((it) => it.name === 'anniItemIn' && Math.abs(it.dur - 0.44) < 0.02)
      && Math.abs(openInfo.items[0].delay - 0.12) < 0.02
      && Math.abs(openInfo.items[1].delay - 0.21) < 0.02
      && Math.abs(openInfo.items[2].delay - 0.3) < 0.02,
      JSON.stringify(openInfo.items));

    await page.waitForFunction(() => {
      const img = document.querySelector('.anni-panel__hero-img.is-active');
      return img && img.complete && img.naturalWidth > 0;
    }, null, { timeout: 3000 });
    await page.waitForTimeout(80);
    const showAndLayout = await page.evaluate(() => {
      const panel = document.getElementById('anniPanel');
      const card = document.querySelector('.anni-panel__card');
      const hero = document.querySelector('.anni-panel__hero');
      const scrim = document.querySelector('.anni-panel__scrim');
      const close = document.querySelector('.anni-panel__close');
      const active = document.querySelector('.anni-panel__hero-img.is-active');
      const other = document.querySelector('.anni-panel__hero-img:not(.is-active)');
      const paper = document.querySelector('.anni-panel__paper');
      const seal = document.querySelector('.anni-panel__seal');
      const daysStrong = document.querySelector('.anni-panel__days strong');
      const label = document.querySelector('.anni-panel__label');
      const leader = document.querySelector('.anni-panel__leader');
      const count = document.querySelector('.anni-panel__count');
      const item = document.querySelector('.anni-panel__item');
      const write = document.getElementById('writeNoteBtn');
      const csClose = getComputedStyle(close);
      const csCard = getComputedStyle(card);
      const csHero = getComputedStyle(hero);
      const csPaper = getComputedStyle(paper);
      const csSeal = getComputedStyle(seal);
      const csStrong = getComputedStyle(daysStrong);
      const csLabel = getComputedStyle(label);
      const csLeader = getComputedStyle(leader);
      const csCount = getComputedStyle(count);
      const csItem = getComputedStyle(item);
      const csWrite = getComputedStyle(write);
      return {
        show: panel.classList.contains('anni-panel--show'),
        cardRadius: csCard.borderRadius,
        cardMaxWidth: csCard.maxWidth,
        cardBg: csCard.backgroundImage,
        cardShadow: csCard.boxShadow,
        heroHeight: csHero.height,
        scrimBg: getComputedStyle(scrim).backgroundColor,
        scrimBackdrop: getComputedStyle(scrim).backdropFilter || '',
        closeSize: `${parseFloat(csClose.width)}x${parseFloat(csClose.height)}`,
        closeColor: csClose.color,
        activeOpacity: getComputedStyle(active).opacity,
        otherOpacity: getComputedStyle(other).opacity,
        paperMarginTop: csPaper.marginTop,
        paperRadius: csPaper.borderRadius,
        paperZ: csPaper.zIndex,
        sealSize: `${parseFloat(csSeal.width)}x${parseFloat(csSeal.height)}`,
        sealAnim: csSeal.animationName,
        daysSize: csStrong.fontSize,
        daysColor: csStrong.color,
        daysWeight: csStrong.fontWeight,
        labelFont: csLabel.fontFamily,
        labelColor: csLabel.color,
        leaderBg: csLeader.backgroundImage,
        leaderBgSize: csLeader.backgroundSize,
        countColor: csCount.color,
        countSize: csCount.fontSize,
        countWeight: csCount.fontWeight,
        itemBorderColor: csItem.borderBottomColor,
        writeText: write.textContent.trim(),
        writeBg: csWrite.backgroundColor,
        writeBorder: csWrite.borderColor,
        writeColor: csWrite.color,
        writeRadius: csWrite.borderRadius,
        writeShadow: csWrite.boxShadow,
        writeHasSvg: !!write.querySelector('svg'),
      };
    });
    check(`本地时间 ${hour} 点：概念 A 第二版定版样式（卡片 28 圆角/378 宽/玫瑰纸色 + 238 封面 + -22 纸页/26 圆角 + 46 封缄心跳 + 58 天数/文楷标签/点状引导线 + 描边轻胶囊写入口 + 圆形 ✕ + 激活图 opacity 1）`,
      showAndLayout.show && showAndLayout.cardRadius === '28px' && showAndLayout.cardMaxWidth === '378px'
      && /255,\s*251,\s*253/.test(showAndLayout.cardBg) && /255,\s*243,\s*247/.test(showAndLayout.cardBg)
      && /44,\s*26,\s*38/.test(showAndLayout.cardShadow)
      && showAndLayout.heroHeight === '238px'
      && /26,\s*46,\s*58/.test(showAndLayout.scrimBg) && /blur\(3px\)/.test(showAndLayout.scrimBackdrop)
      && showAndLayout.closeSize === '32x32' && /162,\s*74,\s*107/.test(showAndLayout.closeColor)
      && showAndLayout.activeOpacity === '1' && showAndLayout.otherOpacity === '0'
      && showAndLayout.paperMarginTop === '-22px' && showAndLayout.paperRadius === '26px 26px 0px 0px'
      && showAndLayout.sealSize === '46x46' && showAndLayout.sealAnim === 'anni-seal-beat'
      && showAndLayout.daysSize === '58px' && /207,\s*95,\s*139/.test(showAndLayout.daysColor)
      && showAndLayout.daysWeight === '800'
      && /LXGW WenKai/.test(showAndLayout.labelFont) && /143,\s*83,\s*107/.test(showAndLayout.labelColor)
      && /radial-gradient/.test(showAndLayout.leaderBg) && showAndLayout.leaderBgSize === '7px 2px'
      && /200,\s*90,\s*131/.test(showAndLayout.countColor) && showAndLayout.countSize === '14.5px'
      && showAndLayout.countWeight === '700'
      && /207,\s*95,\s*139/.test(showAndLayout.itemBorderColor)
      && showAndLayout.writeText === '留一句心里话'
      && /255,\s*248,\s*251/.test(showAndLayout.writeBg)
      && /207,\s*95,\s*139/.test(showAndLayout.writeBorder)
      && /168,\s*69,\s*108/.test(showAndLayout.writeColor)
      && showAndLayout.writeRadius === '999px' && showAndLayout.writeShadow === 'none'
      && showAndLayout.writeHasSvg,
      JSON.stringify(showAndLayout));

    await page.waitForFunction((s) => {
      const hero = document.getElementById('anniHero');
      const slotEls = [...document.querySelectorAll('.anni__fx-slot')];
      return hero?.dataset.slot === s && slotEls.length === 3 && slotEls.every((el) => {
        const o = getComputedStyle(el).opacity;
        return el.dataset.fxSlot === s ? o === '1' : o === '0';
      });
    }, slot, { timeout: 3000 });
    const fxRuntime = await page.evaluate(() => {
      const slotEls = [...document.querySelectorAll('.anni__fx-slot')];
      return {
        heroSlot: document.getElementById('anniHero')?.dataset.slot,
        opacityBySlot: Object.fromEntries(slotEls.map((el) => [el.dataset.fxSlot, getComputedStyle(el).opacity])),
      };
    });
    check(`本地时间 ${hour} 点：#anniHero[data-slot="${slot}"] 与生效 FX slot 对应（该时段 opacity 1，其余两套 0）`,
      openInfo.heroSlot === slot && fxRuntime.heroSlot === slot
      && fxRuntime.opacityBySlot[slot] === '1'
      && ['morning', 'noon', 'evening'].filter((s) => s !== slot).every((s) => fxRuntime.opacityBySlot[s] === '0'),
      JSON.stringify({ openHeroSlot: openInfo.heroSlot, ...fxRuntime }));

    if (hour === 8) {
      await page.waitForFunction(() => {
        const im = document.querySelector('.anni__balloon img');
        return im && im.complete && im.naturalWidth > 0;
      }, null, { timeout: 3000 });
      const fxStyle = await page.evaluate(() => {
        const q = (s) => document.querySelector(s);
        const cs = (s) => getComputedStyle(q(s));
        const stage = q('.anni__fx-stage');
        const hero = q('.anni-panel__hero');
        const card = q('.anni-panel__card');
        const prevCardAnim = card.style.animation;
        card.style.animation = 'none'; // 展开动画未结束时先冻结卡片，量未缩放的舞台坐标
        const sr = stage.getBoundingClientRect();
        const hr = hero.getBoundingClientRect();
        const balloon = q('.anni__balloon');
        const balloonImg = q('.anni__balloon img');
        const prevBalloonAnim = balloon.style.animation;
        balloon.style.animation = 'none';
        const br = balloon.getBoundingClientRect();
        const originPx = getComputedStyle(balloon).transformOrigin.split(' ').map(parseFloat);
        const balloonBox = {
          dl: +(br.left - sr.left - 347 / 1280 * sr.width).toFixed(2),
          dt: +(br.top - sr.top - 196 / 806 * sr.height).toFixed(2),
          dw: +(br.width - 121 / 1280 * sr.width).toFixed(2),
          dh: +(br.height - 121 / 806 * sr.height).toFixed(2),
        };
        const originRatio = [+(originPx[0] / br.width).toFixed(4), +(originPx[1] / br.height).toFixed(4)];
        balloon.style.animation = prevBalloonAnim;
        card.style.animation = prevCardAnim;
        const balloonPlay = balloon.getAnimations().map((a) => a.playState);
        return {
          fxPos: cs('.anni__fx').position, fxZ: cs('.anni__fx').zIndex, fxPe: cs('.anni__fx').pointerEvents,
          slotTransition: cs('.anni__fx-slot').transitionDuration,
          stageAspect: cs('.anni__fx-stage').aspectRatio, stageContainer: cs('.anni__fx-stage').containerType,
          stageRect: { w: +sr.width.toFixed(2), h: +sr.height.toFixed(2) },
          heroRect: { w: +hr.width.toFixed(2), h: +hr.height.toFixed(2) },
          stageMatchesHero: Math.abs(sr.height - hr.height) < 0.6 && Math.abs(sr.width - sr.height * 1280 / 806) < 1.0
            && Math.abs((sr.left + sr.width / 2) - (hr.left + hr.width / 2)) < 0.6,
          blends: {
            sun: cs('.anni__sun-glow').mixBlendMode,
            sunCore: cs('.anni__sun-core').mixBlendMode,
            moon: cs('.anni__moon-glow').mixBlendMode,
            lantern: cs('.anni__lantern-glow').mixBlendMode,
            bulb: cs('.anni__bulb').mixBlendMode,
          },
          sunGlowBg: cs('.anni__sun-glow').backgroundImage,
          motes: document.querySelectorAll('.anni__mote').length,
          balloonBox,
          originRatio,
          balloonImg: {
            src: balloonImg.getAttribute('src'), alt: balloonImg.getAttribute('alt'),
            nw: balloonImg.naturalWidth, nh: balloonImg.naturalHeight,
          },
          balloonPlay,
          fireflyBg: cs('.anni__firefly i').backgroundImage,
          fireflyShadow: cs('.anni__firefly i').boxShadow,
          anims: {
            sun: cs('.anni__sun-glow').animationName,
            sunCore: cs('.anni__sun-core').animationName,
            balloon: cs('.anni__balloon').animationName,
            bflyTop: cs('.anni__bfly--top').animationName,
            bflyRight: cs('.anni__bfly--right').animationName,
            bflyLeft: cs('.anni__bfly--left').animationName,
            bflyFlap: cs('.anni__bfly-wing').animationName,
            moon: cs('.anni__moon-glow').animationName,
            lantern: cs('.anni__lantern-glow').animationName,
            twinkle: cs('.anni__twinkle').animationName,
            bulb: cs('.anni__bulb').animationName,
            firefly: cs('.anni__firefly').animationName,
            fireflyBlink: cs('.anni__firefly i').animationName,
          },
        };
      });
      const wantAnims = {
        sun: 'anni-sun-breath', sunCore: 'anni-sun-core-breath', balloon: 'anni-balloon-bob',
        bflyTop: 'anni-bfly-top-flight', bflyRight: 'anni-bfly-right-flight', bflyLeft: 'anni-bfly-left-flight',
        bflyFlap: 'anni-bfly-flap',
        moon: 'anni-moon-breath', lantern: 'anni-lantern-breath', twinkle: 'anni-twinkle',
        bulb: 'anni-bulb-twinkle',
        firefly: 'anni-firefly-drift', fireflyBlink: 'anni-firefly-blink',
      };
      check('环境动效层真实 CSS：absolute z1/pointer-events none/0.55s 过渡/1280:806 cqw 舞台与封面同高同中线/清晨（68cqw 柔光+日核，screen）/晚上灯泡 screen 混色与柔光斑萤火虫（无 box-shadow）/13 组动画生效',
        fxStyle.fxPos === 'absolute' && fxStyle.fxZ === '1' && fxStyle.fxPe === 'none'
        && /0\.55s/.test(fxStyle.slotTransition)
        && /1280\s*\/\s*806/.test(fxStyle.stageAspect) && fxStyle.stageContainer === 'inline-size'
        && fxStyle.stageMatchesHero
        && fxStyle.blends.sun === 'screen' && fxStyle.blends.sunCore === 'screen'
        && fxStyle.blends.moon === 'screen' && fxStyle.blends.lantern === 'screen' && fxStyle.blends.bulb === 'screen'
        && /255,\s*247,\s*214/.test(fxStyle.sunGlowBg)
        && /anni-firefly\.webp/.test(fxStyle.fireflyBg) && fxStyle.fireflyShadow === 'none'
        && Object.entries(wantAnims).every(([k, v]) => fxStyle.anims[k] === v),
        JSON.stringify(fxStyle));
      const balloonBoxOk = ['dl', 'dt', 'dw', 'dh'].every((k) => Math.abs(fxStyle.balloonBox[k]) < 0.6);
      check('清晨 v60：无 .anni__mote 光尘节点；原图心形气球 sprite 加载 121×121（alt 空）且未动画时按原图包围盒 347,196–468,317 原位对齐舞台（偏差 < 0.6px），绕结 pivot 66.12%/97.52%，anni-balloon-bob 轻晃 running',
        fxStyle.motes === 0
        && fxStyle.balloonImg.src === '/images/anni-balloon.webp' && fxStyle.balloonImg.alt === ''
        && fxStyle.balloonImg.nw === 121 && fxStyle.balloonImg.nh === 121
        && balloonBoxOk
        && Math.abs(fxStyle.originRatio[0] - 0.6612) < 0.002 && Math.abs(fxStyle.originRatio[1] - 0.9752) < 0.002
        && fxStyle.balloonPlay.includes('running'),
        JSON.stringify({ motes: fxStyle.motes, balloonBox: fxStyle.balloonBox, originRatio: fxStyle.originRatio, balloonImg: fxStyle.balloonImg, balloonPlay: fxStyle.balloonPlay }));
    }

    if (hour === 13) {
      await page.waitForFunction(() => [...document.querySelectorAll('.anni__bfly img')]
        .every((im) => im.complete && im.naturalWidth > 0), null, { timeout: 3000 });
      const noonB = await page.evaluate(() => {
        const want = {
          top: { l: 715, t: 50, w: 122, h: 112 },
          right: { l: 927, t: 154, w: 87, h: 67 },
          left: { l: 141, t: 231, w: 90, h: 86 },
        };
        const stage = document.querySelector('.anni__fx-stage');
        const card = document.querySelector('.anni-panel__card');
        const prevCardAnim = card.style.animation;
        card.style.animation = 'none'; // 展开动画（scale）未结束时先冻结卡片，量未缩放的舞台尺寸
        const sr = stage.getBoundingClientRect();
        const imgs = [...document.querySelectorAll('.anni__bfly img')];
        const boxes = {};
        for (const key of Object.keys(want)) {
          const el = document.querySelector(`.anni__bfly--${key}`);
          const wing = el.querySelector('.anni__bfly-wing');
          const prevOuter = el.style.animation;
          const prevWing = wing.style.animation;
          el.style.animation = 'none';
          wing.style.animation = 'none';
          const r = el.getBoundingClientRect();
          el.style.animation = prevOuter;
          wing.style.animation = prevWing;
          const w = want[key];
          boxes[key] = {
            dl: +(r.left - sr.left - w.l / 1280 * sr.width).toFixed(2),
            dt: +(r.top - sr.top - w.t / 806 * sr.height).toFixed(2),
            dw: +(r.width - w.w / 1280 * sr.width).toFixed(2),
            dh: +(r.height - w.h / 806 * sr.height).toFixed(2),
          };
        }
        card.style.animation = prevCardAnim;
        return {
          stageW: +sr.width.toFixed(2), stageH: +sr.height.toFixed(2),
          sprites: imgs.map((im) => ({
            src: im.getAttribute('src'), alt: im.getAttribute('alt'),
            nw: im.naturalWidth, nh: im.naturalHeight,
          })),
          boxes,
          oldFakeCount: document.querySelectorAll('.anni__petal, .anni__wing, .anni__bfly-fly, .anni__bfly-body').length,
        };
      });
      const spriteOk = [
        ['/images/anni-bfly-top.webp', 122, 112],
        ['/images/anni-bfly-right.webp', 87, 67],
        ['/images/anni-bfly-left.webp', 90, 86],
      ].every(([wantSrc, nw, nh], i) => noonB.sprites[i]
        && noonB.sprites[i].src === wantSrc && noonB.sprites[i].alt === ''
        && noonB.sprites[i].nw === nw && noonB.sprites[i].nh === nh);
      const boxesOk = Object.values(noonB.boxes).every((b) =>
        Math.abs(b.dl) < 0.6 && Math.abs(b.dt) < 0.6 && Math.abs(b.dw) < 0.6 && Math.abs(b.dh) < 0.6);
      check('中午方案 B：3 只原图蝴蝶 sprite 加载完整（webp 122×112 / 87×67 / 90×86、alt 空）且按原图包围盒原位对齐舞台（偏差 < 0.6px），无旧 CSS 假蝴蝶/花瓣节点',
        spriteOk && boxesOk && noonB.sprites.length === 3 && noonB.oldFakeCount === 0
        && Math.abs(noonB.stageH - 238) < 0.6,
        JSON.stringify(noonB));
    }

    if (hour === 20) {
      const eveningV60 = await page.evaluate(async () => {
        const q = (s) => document.querySelector(s);
        const qa = (s) => [...document.querySelectorAll(s)];
        const stage = q('.anni__fx-stage');
        const card = q('.anni-panel__card');
        const prevCardAnim = card.style.animation;
        card.style.animation = 'none';
        const sr = stage.getBoundingClientRect();
        const bulbs = qa('.anni__bulb');
        const want = [
          [48.09, 33.82], [47.91, 35.66], [49.85, 36.17], [52.46, 36.91], [57.13, 35.86],
          [79.59, 40.56], [82.30, 40.73], [85.77, 40.06], [88.38, 39.24], [89.66, 37.63], [90.73, 35.04],
        ];
        const prevAnims = bulbs.map((el) => el.style.animation);
        bulbs.forEach((el) => { el.style.animation = 'none'; });
        const boxes = bulbs.map((el, i) => {
          const r = el.getBoundingClientRect();
          return {
            dx: +((r.left + r.width / 2) - sr.left - want[i][0] / 100 * sr.width).toFixed(2),
            dy: +((r.top + r.height / 2) - sr.top - want[i][1] / 100 * sr.height).toFixed(2),
          };
        });
        bulbs.forEach((el, i) => { el.style.animation = prevAnims[i]; });
        card.style.animation = prevCardAnim;
        const warm = qa('.anni__twinkle--warm');
        const cold = qa('.anni__twinkle:not(.anni__twinkle--warm)');
        const twinkleCoords = qa('.anni__twinkle').map((el) => `${el.style.getPropertyValue('--x')},${el.style.getPropertyValue('--y')}`);
        const fireflyI = q('.anni__firefly i');
        const sprite = await new Promise((resolve) => {
          const im = new Image();
          im.onload = () => resolve({ nw: im.naturalWidth, nh: im.naturalHeight });
          im.onerror = () => resolve(null);
          im.src = '/images/anni-firefly.webp';
        });
        return {
          bulbCount: bulbs.length,
          boxes,
          bulbAnims: bulbs.map((el) => getComputedStyle(el).animationName),
          bulbPlays: bulbs.map((el) => el.getAnimations().map((a) => a.playState)),
          bulbBlend: bulbs.every((el) => getComputedStyle(el).mixBlendMode === 'screen'),
          bulbOpacity: bulbs.map((el) => getComputedStyle(el).opacity),
          warmCount: warm.length,
          warmX: warm[0]?.style.getPropertyValue('--x'), warmY: warm[0]?.style.getPropertyValue('--y'),
          warmAnim: warm[0] ? getComputedStyle(warm[0]).animationName : '',
          coldCount: cold.length,
          twinkleCount: twinkleCoords.length,
          staleCoords: twinkleCoords.filter((c) => c === '51.8%,37.2%' || c === '86.1%,40.7%'),
          fireflyCount: qa('.anni__firefly').length,
          fireflyBg: getComputedStyle(fireflyI).backgroundImage,
          fireflyShadow: getComputedStyle(fireflyI).boxShadow,
          fireflyAnim: getComputedStyle(fireflyI).animationName,
          fireflySizePx: parseFloat(getComputedStyle(fireflyI).width),
          sprite,
        };
      });
      await page.waitForTimeout(450);
      const bulbLater = await page.evaluate(() => [...document.querySelectorAll('.anni__bulb')].map((el) => getComputedStyle(el).opacity));
      const changed = bulbLater.filter((o, i) => o !== eveningV60.bulbOpacity[i]).length;
      const bulbBoxOk = eveningV60.boxes.every((b) => Math.abs(b.dx) < 0.6 && Math.abs(b.dy) < 0.6);
      check('晚上 v60：7 冷星 + 1 暖星（W2 位于 66.8%,36.1%，anni-twinkle；W1/W3 坐标不在 DOM）；树 11 颗真实灯泡按底图坐标原位对齐舞台（偏差 < 0.6px）、anni-bulb-twinkle running、screen 混色且 450ms 后 opacity 真实变化',
        eveningV60.warmCount === 1 && eveningV60.warmX === '66.8%' && eveningV60.warmY === '36.1%'
        && eveningV60.warmAnim === 'anni-twinkle'
        && eveningV60.coldCount === 7 && eveningV60.twinkleCount === 8 && eveningV60.staleCoords.length === 0
        && eveningV60.bulbCount === 11 && bulbBoxOk
        && eveningV60.bulbAnims.every((n) => n === 'anni-bulb-twinkle')
        && eveningV60.bulbPlays.every((p) => p.includes('running'))
        && eveningV60.bulbBlend && changed >= 6,
        JSON.stringify({ ...eveningV60, bulbLater, changed }));
      check('晚上 v60：萤火虫改柔光斑 sprite（i 背景 anni-firefly.webp 112×112、无 box-shadow、5.8cqw、4 只、anni-firefly-blink）',
        eveningV60.fireflyCount === 4 && /anni-firefly\.webp/.test(eveningV60.fireflyBg)
        && eveningV60.fireflyShadow === 'none' && eveningV60.fireflyAnim === 'anni-firefly-blink'
        && eveningV60.sprite && eveningV60.sprite.nw === 112 && eveningV60.sprite.nh === 112
        && eveningV60.fireflySizePx > 20 && eveningV60.fireflySizePx < 24,
        JSON.stringify({ bg: eveningV60.fireflyBg, shadow: eveningV60.fireflyShadow, anim: eveningV60.fireflyAnim, size: eveningV60.fireflySizePx, sprite: eveningV60.sprite }));
    }

    const expected = await page.evaluate(expectedNumbersInPage);
    if (hour === 8) {
      // 选 A：1.5s 天数滚动（中段采样验证不是瞬间直达）
      await page.waitForTimeout(120);
      const mid = await page.evaluate(() => ({
        days: Number(document.getElementById('anniPanelDays').textContent),
      }));
      check('选 A 天数滚动中：打开约 0.4s 时处于 0 < 当前 < 目标（1.5s ease-out 滚动）',
        mid.days > 0 && mid.days < expected.days, JSON.stringify({ mid: mid.days, target: expected.days }));
      hour8Page = { context, page };
      hour8Expected = expected;
    }
    await page.waitForFunction((exp) => {
      const days = document.getElementById('anniPanelDays').textContent;
      const nums = [...document.querySelectorAll('.anni-panel__count-num')].map((n) => n.textContent);
      return days === String(exp.days) && nums.length === exp.counts.length
        && nums.every((v, i) => v === String(exp.counts[i]));
    }, expected, { timeout: 4000 });
    const finalNums = await page.evaluate(() => {
      const counts = [...document.querySelectorAll('.anni-panel__count')];
      return {
        texts: counts.map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
        allHaveNumSpan: counts.every((el) => !!el.querySelector('.anni-panel__count-num')),
        itemOpacity: [...document.querySelectorAll('.anni-panel__item')].map((el) => getComputedStyle(el).opacity),
        days: document.getElementById('anniPanelDays').textContent,
      };
    });
    const wantTexts = expected.counts.map((n) => `还有 ${n} 天`);
    check(`本地时间 ${hour} 点：1.5s 天数 + 0.9s 错峰倒计时滚动到目标值（${expected.days} 天 / ${wantTexts.join('，')}）`,
      finalNums.days === String(expected.days) && JSON.stringify(finalNums.texts) === JSON.stringify(wantTexts)
      && finalNums.allHaveNumSpan && finalNums.itemOpacity.every((o) => o === '1'),
      JSON.stringify({ days: finalNums.days, texts: finalNums.texts, wantTexts, op: finalNums.itemOpacity }));

    if (hour !== 8) await context.close();
  }

  /* ───────────── ②-c 跨时段交叉淡入 + 关闭 API（复用 8 点页面） ───────────── */
  {
    const { context, page } = hour8Page;
    // 8 点页面已跑完滚动；把时间推到 13 点并触发时段同步（面板打开期间 30s 定时器调用的同一函数）
    await page.clock.setFixedTime(new Date(2026, 5, 15, 13, 5, 0));
    await page.evaluate(() => window.__anni.syncAnniversarySlot());
    await page.waitForFunction(() => {
      const actives = [...document.querySelectorAll('.anni-panel__hero-img.is-active')];
      return actives.length === 1 && actives[0].dataset.slot === 'noon'
        && actives[0].getAttribute('src') === '/images/anni-noon-clean.webp'
        && actives[0].complete && actives[0].naturalWidth > 0;
    }, null, { timeout: 4000 });
    const noon = await page.evaluate(() => {
      const imgs = [...document.querySelectorAll('.anni-panel__hero-img')];
      const active = imgs.find((i) => i.classList.contains('is-active'));
      const inactive = imgs.find((i) => !i.classList.contains('is-active'));
      return {
        count: imgs.length,
        activeId: active?.id, activeAlt: active?.getAttribute('alt'),
        activeAriaHidden: active?.getAttribute('aria-hidden'),
        inactiveId: inactive?.id, inactiveAlt: inactive?.getAttribute('alt'),
        inactiveAriaHidden: inactive?.getAttribute('aria-hidden'),
        transition: getComputedStyle(active).transitionDuration,
      };
    });
    check('跨时段同步：08→13 点双层 img 交叉淡入切到中午图（0.55s opacity 过渡，唯一 active + aria/alt 正确）',
      noon.count === 2 && noon.activeId === 'anniHeroImgB' && noon.activeAlt === '中午 · 小兔一家在花坡野餐'
      && noon.activeAriaHidden === null && noon.inactiveId === 'anniHeroImgA'
      && noon.inactiveAlt === '' && noon.inactiveAriaHidden === 'true'
      && /0\.55s/.test(noon.transition),
      JSON.stringify(noon));

    await page.waitForFunction(() => {
      const hero = document.getElementById('anniHero');
      const slotEls = [...document.querySelectorAll('.anni__fx-slot')];
      const target = slotEls.find((el) => el.dataset.fxSlot === 'noon');
      return hero?.dataset.slot === 'noon' && target && getComputedStyle(target).opacity === '1'
        && slotEls.filter((el) => el !== target).every((el) => getComputedStyle(el).opacity === '0');
    }, null, { timeout: 3000 });
    const noonFx = await page.evaluate(() => ({
      heroSlot: document.getElementById('anniHero')?.dataset.slot,
      op: Object.fromEntries([...document.querySelectorAll('.anni__fx-slot')].map((el) => [el.dataset.fxSlot, getComputedStyle(el).opacity])),
    }));
    check('跨时段同步：08→13 点 #anniHero[data-slot] 切到 noon，FX 仅 noon 层显示（0.55s 过渡完成）',
      noonFx.heroSlot === 'noon' && noonFx.op.noon === '1'
      && noonFx.op.morning === '0' && noonFx.op.evening === '0',
      JSON.stringify(noonFx));

    await page.clock.setFixedTime(new Date(2026, 5, 15, 20, 5, 0));
    await page.evaluate(() => window.__anni.syncAnniversarySlot());
    await page.waitForFunction(() => {
      const actives = [...document.querySelectorAll('.anni-panel__hero-img.is-active')];
      return actives.length === 1 && actives[0].dataset.slot === 'evening'
        && actives[0].getAttribute('src') === '/images/anni-night.webp'
        && actives[0].complete && actives[0].naturalWidth > 0;
    }, null, { timeout: 4000 });
    const evening = await page.evaluate(() => {
      const active = document.querySelector('.anni-panel__hero-img.is-active');
      return { id: active?.id, slot: active?.dataset.slot, alt: active?.getAttribute('alt') };
    });
    check('跨时段同步：13→20 点切到晚上图 anni-night.webp（回到第一层 active）',
      evening.id === 'anniHeroImgA' && evening.slot === 'evening'
      && evening.alt === '晚上 · 小兔一家在星光下露营', JSON.stringify(evening));

    await page.waitForFunction(() => {
      const hero = document.getElementById('anniHero');
      const slotEls = [...document.querySelectorAll('.anni__fx-slot')];
      const target = slotEls.find((el) => el.dataset.fxSlot === 'evening');
      return hero?.dataset.slot === 'evening' && target && getComputedStyle(target).opacity === '1'
        && slotEls.filter((el) => el !== target).every((el) => getComputedStyle(el).opacity === '0');
    }, null, { timeout: 3000 });
    const eveningFx = await page.evaluate(() => ({
      heroSlot: document.getElementById('anniHero')?.dataset.slot,
      op: Object.fromEntries([...document.querySelectorAll('.anni__fx-slot')].map((el) => [el.dataset.fxSlot, getComputedStyle(el).opacity])),
    }));
    check('跨时段同步：13→20 点 #anniHero[data-slot] 切到 evening，FX 仅 evening 层显示（0.55s 过渡完成）',
      eveningFx.heroSlot === 'evening' && eveningFx.op.evening === '1'
      && eveningFx.op.morning === '0' && eveningFx.op.noon === '0',
      JSON.stringify(eveningFx));

    const lifecycle = await page.evaluate(() => {
      const panel = document.getElementById('anniPanel');
      const out = {};
      out.open = { hidden: panel.hidden, show: panel.classList.contains('anni-panel--show') };
      window.__anni.closeAnniversaryPanel();
      out.closed = { hidden: panel.hidden, show: panel.classList.contains('anni-panel--show') };
      window.__anni.toggleAnniversaryPanel();
      out.toggledOpen = panel.hidden === false;
      window.__anni.toggleAnniversaryPanel();
      out.toggledClose = panel.hidden === true;
      return out;
    });
    check('面板关闭/切换 API：close 立即 hidden 且移除 show 类；toggle 开→关',
      lifecycle.open.hidden === false && lifecycle.open.show === true
      && lifecycle.closed.hidden === true && lifecycle.closed.show === false
      && lifecycle.toggledOpen === true && lifecycle.toggledClose === true,
      JSON.stringify(lifecycle));
    await context.close();
  }

  /* ───────────── ②-d reduced-motion：数字直达终值 + 无入场动画 ───────────── */
  {
    const { context, page } = await openAnniHarness({
      reducedMotion: 'reduce',
      fixedTime: new Date(2026, 5, 15, 13, 0, 0),
    });
    const rm = await page.evaluate(() => {
      window.__anni.openAnniversaryPanel();
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const dayMs = 24 * 60 * 60 * 1000;
      const next = (m, d) => {
        let t = new Date(now.getFullYear(), m - 1, d);
        if (t < today) t = new Date(now.getFullYear() + 1, m - 1, d);
        return Math.round((t - today) / dayMs);
      };
      const expected = {
        days: Math.round((today - new Date(2019, 11, 12)) / dayMs),
        counts: [next(5, 27), next(4, 19), next(4, 11)],
      };
      const card = document.querySelector('.anni-panel__card');
      const seal = document.querySelector('.anni-panel__seal');
      const items = [...document.querySelectorAll('.anni-panel__item')];
      return {
        expected,
        days: document.getElementById('anniPanelDays').textContent,
        nums: [...document.querySelectorAll('.anni-panel__count-num')].map((n) => n.textContent),
        cardAnim: getComputedStyle(card).animationName,
        sealAnim: getComputedStyle(seal).animationName,
        motionClass: document.getElementById('anniPanel').classList.contains('anni-panel--motion'),
        itemAnims: items.map((el) => getComputedStyle(el).animationName),
        itemOpacities: items.map((el) => getComputedStyle(el).opacity),
        itemTransforms: items.map((el) => getComputedStyle(el).transform),
        fxAnims: [...document.querySelectorAll('.anni__fx, .anni__fx *')].map((el) => getComputedStyle(el).animationName),
      };
    });
    check('reduced-motion：打开即直达天数/倒计时终值（无滚动），卡片/封缄/三行无动画且完全可见（不挂 .anni-panel--motion）',
      rm.days === String(rm.expected.days)
      && JSON.stringify(rm.nums) === JSON.stringify(rm.expected.counts.map(String))
      && rm.cardAnim === 'none' && rm.sealAnim === 'none' && rm.itemAnims.every((a) => a === 'none')
      && rm.motionClass === false
      && rm.itemOpacities.every((o) => o === '1')
      && rm.itemTransforms.every((t) => t === 'none'),
      JSON.stringify(rm));
    check('reduced-motion：环境动效层全部动画停止（.anni__fx 及全部后代 animationName none，无循环动效）',
      rm.fxAnims.length > 20 && rm.fxAnims.every((a) => a === 'none'),
      JSON.stringify({ n: rm.fxAnims.length, nonNone: [...new Set(rm.fxAnims.filter((a) => a !== 'none'))] }));
    await context.close();
  }

  /* ───────────── ②-e 测试环境自动化降级（e2e-stable + __e2e_fx_off=1）：FX 完全静止 ───────────── */
  {
    const { context, page } = await openAnniHarness({ fixedTime: new Date(2026, 5, 15, 20, 0, 0) });
    const stable = await page.evaluate(() => {
      localStorage.setItem('__e2e_fx_off', '1');
      document.documentElement.classList.add('e2e-stable');
      document.documentElement.dataset.appEnv = 'test';
      window.__anni.openAnniversaryPanel();
      const panel = document.getElementById('anniPanel');
      const slotEls = [...document.querySelectorAll('.anni__fx-slot')];
      return {
        heroSlot: document.getElementById('anniHero')?.dataset.slot,
        motionClass: panel.classList.contains('anni-panel--motion'),
        switchCount: document.querySelectorAll('.anni-test-switch').length,
        fxAnims: [...document.querySelectorAll('.anni__fx, .anni__fx *')].map((el) => getComputedStyle(el).animationName),
        slotTransition: getComputedStyle(slotEls[0]).transitionDuration,
        eveningOpacity: getComputedStyle(slotEls.find((el) => el.dataset.fxSlot === 'evening')).opacity,
      };
    });
    check('e2e-stable + __e2e_fx_off=1（自动化 E2E 降级）：不挂 .anni-panel--motion，环境动效层 animation none / transition 0s（无循环动画，slot 立即显示；测试环境仍挂时段切换条）',
      stable.heroSlot === 'evening' && stable.motionClass === false && stable.switchCount === 1
      && stable.fxAnims.length > 20
      && stable.fxAnims.every((a) => a === 'none')
      && /^0s/.test(stable.slotTransition) && stable.eveningOpacity === '1',
      JSON.stringify({ heroSlot: stable.heroSlot, motionClass: stable.motionClass, switchCount: stable.switchCount, n: stable.fxAnims.length, nonNone: [...new Set(stable.fxAnims.filter((a) => a !== 'none'))], slotTransition: stable.slotTransition, eveningOpacity: stable.eveningOpacity }));
    await context.close();
  }

  /* ───────────── ②-f 测试环境人工验收（e2e-stable + 无 __e2e_fx_off）：动效白名单恢复 ───────────── */
  {
    const { context, page } = await openAnniHarness({ fixedTime: new Date(2026, 5, 15, 13, 0, 0) });
    const manual = await page.evaluate(() => {
      document.documentElement.classList.add('e2e-stable');
      document.documentElement.dataset.appEnv = 'test';
      window.__anni.openAnniversaryPanel();
      const panel = document.getElementById('anniPanel');
      const card = document.querySelector('.anni-panel__card');
      const seal = document.querySelector('.anni-panel__seal');
      const items = [...document.querySelectorAll('.anni-panel__item')];
      const top = document.querySelector('.anni__bfly--top');
      const wing = document.querySelector('.anni__bfly-wing');
      const fxEls = [...document.querySelectorAll('.anni__fx, .anni__fx *')];
      const animatedNames = [...new Set(fxEls.map((el) => getComputedStyle(el).animationName).filter((n) => n !== 'none'))];
      return {
        motionClass: panel.classList.contains('anni-panel--motion'),
        heroSlot: document.getElementById('anniHero')?.dataset.slot,
        cardAnim: getComputedStyle(card).animationName,
        cardDur: getComputedStyle(card).animationDuration,
        sealAnim: getComputedStyle(seal).animationName,
        sealIter: getComputedStyle(seal).animationIterationCount,
        itemAnims: items.map((el) => ({
          name: getComputedStyle(el).animationName,
          delay: getComputedStyle(el).animationDelay,
          dur: getComputedStyle(el).animationDuration,
        })),
        fxNames: animatedNames,
        topAnim: getComputedStyle(top).animationName,
        topDur: getComputedStyle(top).animationDuration,
        topIter: getComputedStyle(top).animationIterationCount,
        topPlay: top.getAnimations().map((a) => a.playState),
        wingAnim: getComputedStyle(wing).animationName,
        wingIter: getComputedStyle(wing).animationIterationCount,
        wingPlay: wing.getAnimations().map((a) => a.playState),
        slotTransition: getComputedStyle(document.querySelector('.anni__fx-slot')).transitionDuration,
        imgTransition: getComputedStyle(document.querySelector('.anni-panel__hero-img')).transitionDuration,
        topTransform: getComputedStyle(top).transform,
        wingTransform: getComputedStyle(wing).transform,
        balloonTransform: getComputedStyle(document.querySelector('.anni__balloon')).transform,
        bulbOpacity: getComputedStyle(document.querySelector('.anni__bulb')).opacity,
        bulbTransform: getComputedStyle(document.querySelector('.anni__bulb')).transform,
      };
    });
    await page.waitForTimeout(500);
    const later = await page.evaluate(() => ({
      topTransform: getComputedStyle(document.querySelector('.anni__bfly--top')).transform,
      wingTransform: getComputedStyle(document.querySelector('.anni__bfly-wing')).transform,
      balloonTransform: getComputedStyle(document.querySelector('.anni__balloon')).transform,
      bulbOpacity: getComputedStyle(document.querySelector('.anni__bulb')).opacity,
      bulbTransform: getComputedStyle(document.querySelector('.anni__bulb')).transform,
    }));
    const wantFxNames = ['anni-sun-breath', 'anni-sun-core-breath', 'anni-balloon-bob',
      'anni-bfly-top-flight', 'anni-bfly-right-flight', 'anni-bfly-left-flight', 'anni-bfly-flap',
      'anni-moon-breath', 'anni-lantern-breath', 'anni-twinkle', 'anni-bulb-twinkle', 'anni-firefly-drift', 'anni-firefly-blink'];
    const missingFx = wantFxNames.filter((n) => !manual.fxNames.includes(n));
    check('测试环境人工验收（e2e-stable + 非 reduced + 无 __e2e_fx_off）：挂 .anni-panel--motion，卡片/封缄/三行与 13 组 FX 动画恢复（无限循环、running）且换图过渡 0.55s',
      manual.motionClass === true && manual.heroSlot === 'noon'
      && manual.cardAnim === 'anniPopIn' && Math.abs(parseFloat(manual.cardDur) - 0.42) < 0.02
      && manual.sealAnim === 'anni-seal-beat' && manual.sealIter === 'infinite'
      && manual.itemAnims.length === 3 && manual.itemAnims.every((it) => it.name === 'anniItemIn' && Math.abs(parseFloat(it.dur) - 0.44) < 0.02)
      && Math.abs(parseFloat(manual.itemAnims[0].delay) - 0.12) < 0.02
      && Math.abs(parseFloat(manual.itemAnims[1].delay) - 0.21) < 0.02
      && Math.abs(parseFloat(manual.itemAnims[2].delay) - 0.3) < 0.02
      && missingFx.length === 0
      && manual.topAnim === 'anni-bfly-top-flight' && Math.abs(parseFloat(manual.topDur) - 7.5) < 0.05 && manual.topIter === 'infinite'
      && manual.topPlay.includes('running')
      && manual.wingAnim === 'anni-bfly-flap' && manual.wingIter === 'infinite' && manual.wingPlay.includes('running')
      && /^0\.55s/.test(manual.slotTransition) && /^0\.55s/.test(manual.imgTransition),
      JSON.stringify({ motionClass: manual.motionClass, cardAnim: manual.cardAnim, sealAnim: manual.sealAnim, itemAnims: manual.itemAnims, missingFx, topAnim: manual.topAnim, topDur: manual.topDur, topPlay: manual.topPlay, wingAnim: manual.wingAnim, wingPlay: manual.wingPlay, slotTransition: manual.slotTransition, imgTransition: manual.imgTransition }));
    check('测试环境人工验收：中午蝴蝶外层轻飞 + 内层扇翅 transform 真实随时间变化（不是仅挂动画名）',
      manual.topTransform !== later.topTransform && manual.wingTransform !== later.wingTransform,
      JSON.stringify({ topBefore: manual.topTransform, topAfter: later.topTransform, wingBefore: manual.wingTransform, wingAfter: later.wingTransform }));
    check('测试环境人工验收：清晨气球轻晃（transform 变化）+ 晚上树上灯泡微闪（opacity/transform 变化）真实随时间变化',
      manual.balloonTransform !== later.balloonTransform
      && manual.bulbOpacity !== later.bulbOpacity && manual.bulbTransform !== later.bulbTransform,
      JSON.stringify({ balloonBefore: manual.balloonTransform, balloonAfter: later.balloonTransform, bulbOpBefore: manual.bulbOpacity, bulbOpAfter: later.bulbOpacity, bulbTrBefore: manual.bulbTransform, bulbTrAfter: later.bulbTransform }));
    await context.close();
  }

  /* ───────────── ②-g 测试环境时段切换器：真实 + 三张图切换 + 覆盖持久化 + 30s 巡检不抢切 ───────────── */
  {
    const { context, page } = await openAnniHarness({ fixedTime: new Date(2026, 5, 15, 13, 0, 0) });
    const readState = () => page.evaluate(() => {
      const active = document.querySelector('.anni-panel__hero-img.is-active');
      const btns = [...document.querySelectorAll('.anni-test-switch__btn')];
      return {
        heroSlot: document.getElementById('anniHero')?.dataset.slot,
        activeSlot: active?.dataset.slot,
        activeSrc: active?.getAttribute('src'),
        activeAlt: active?.getAttribute('alt'),
        labels: btns.map((b) => b.textContent),
        pressed: btns.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.testSlot),
        stored: localStorage.getItem('anni_test_slot'),
        fxOpacity: Object.fromEntries([...document.querySelectorAll('.anni__fx-slot')].map((el) => [el.dataset.fxSlot, getComputedStyle(el).opacity])),
      };
    });
    await page.evaluate(() => {
      localStorage.setItem('__e2e_fx_off', '1');
      document.documentElement.classList.add('e2e-stable');
      document.documentElement.dataset.appEnv = 'test';
      window.__anni.openAnniversaryPanel();
    });
    await page.waitForFunction(() => {
      const a = document.querySelector('.anni-panel__hero-img.is-active');
      return a && a.complete && a.naturalWidth > 0;
    }, null, { timeout: 3000 });
    const initial = await readState();
    check('测试环境切换器：仅 data-app-env=test 时挂载（真实/清晨/中午/晚上 4 项，默认选中「真实」并显示当前 13 点中午图）',
      JSON.stringify(initial.labels) === JSON.stringify(['真实', '清晨', '中午', '晚上'])
      && JSON.stringify(initial.pressed) === JSON.stringify(['auto'])
      && initial.heroSlot === 'noon' && initial.activeSlot === 'noon'
      && initial.activeSrc === '/images/anni-noon-clean.webp' && initial.stored === null,
      JSON.stringify(initial));
    await page.click('.anni-test-switch__btn[data-test-slot="morning"]');
    await page.waitForFunction(() => {
      const a = document.querySelector('.anni-panel__hero-img.is-active');
      const m = [...document.querySelectorAll('.anni__fx-slot')].find((el) => el.dataset.fxSlot === 'morning');
      return document.getElementById('anniHero')?.dataset.slot === 'morning'
        && a?.dataset.slot === 'morning' && a?.getAttribute('src') === '/images/anni-morning-clean.webp'
        && a.complete && a.naturalWidth > 0 && m && getComputedStyle(m).opacity === '1';
    }, null, { timeout: 4000 });
    const morning = await readState();
    check('测试环境切换器：点「清晨」→ 立即切到清晨图（anni-morning-clean.webp）+ FX 层切 morning + 覆盖写入 anni_test_slot + 选中态更新',
      morning.heroSlot === 'morning' && morning.activeSlot === 'morning'
      && morning.activeSrc === '/images/anni-morning-clean.webp' && morning.activeAlt === '清晨 · 小兔一家在晨光山坡看日出'
      && JSON.stringify(morning.pressed) === JSON.stringify(['morning']) && morning.stored === 'morning'
      && morning.fxOpacity.morning === '1' && morning.fxOpacity.noon === '0' && morning.fxOpacity.evening === '0',
      JSON.stringify(morning));
    const afterSync = await (async () => {
      await page.evaluate(() => window.__anni.syncAnniversarySlot());
      return readState();
    })();
    check('测试环境切换器：覆盖存在时 30s 巡检同步不抢切（13 点真实时段为中午，面板仍保持清晨覆盖）',
      afterSync.heroSlot === 'morning' && afterSync.activeSlot === 'morning'
      && afterSync.activeSrc === '/images/anni-morning-clean.webp' && afterSync.stored === 'morning',
      JSON.stringify({ heroSlot: afterSync.heroSlot, activeSrc: afterSync.activeSrc, stored: afterSync.stored }));
    await page.click('.anni-test-switch__btn[data-test-slot="evening"]');
    await page.waitForFunction(() => {
      const a = document.querySelector('.anni-panel__hero-img.is-active');
      const e = [...document.querySelectorAll('.anni__fx-slot')].find((el) => el.dataset.fxSlot === 'evening');
      return document.getElementById('anniHero')?.dataset.slot === 'evening'
        && a?.dataset.slot === 'evening' && a?.getAttribute('src') === '/images/anni-night.webp'
        && a.complete && a.naturalWidth > 0 && e && getComputedStyle(e).opacity === '1';
    }, null, { timeout: 4000 });
    const evening = await readState();
    check('测试环境切换器：点「晚上」→ 切到晚上图（anni-night.webp）+ FX 层切 evening + 覆盖更新为 evening',
      evening.heroSlot === 'evening' && evening.activeSrc === '/images/anni-night.webp'
      && evening.activeAlt === '晚上 · 小兔一家在星光下露营'
      && JSON.stringify(evening.pressed) === JSON.stringify(['evening']) && evening.stored === 'evening'
      && evening.fxOpacity.evening === '1',
      JSON.stringify(evening));
    await page.evaluate(() => { window.__anni.closeAnniversaryPanel(); window.__anni.openAnniversaryPanel(); });
    await page.waitForFunction(() => {
      const a = document.querySelector('.anni-panel__hero-img.is-active');
      return a && a.dataset.slot === 'evening' && a.complete && a.naturalWidth > 0;
    }, null, { timeout: 3000 });
    const reopened = await readState();
    check('测试环境切换器：关闭重开面板覆盖仍生效（保持晚上图与 evening 选中态）',
      reopened.heroSlot === 'evening' && reopened.activeSrc === '/images/anni-night.webp'
      && JSON.stringify(reopened.pressed) === JSON.stringify(['evening']) && reopened.stored === 'evening',
      JSON.stringify(reopened));
    await page.click('.anni-test-switch__btn[data-test-slot="auto"]');
    await page.waitForFunction(() => {
      const a = document.querySelector('.anni-panel__hero-img.is-active');
      const n = [...document.querySelectorAll('.anni__fx-slot')].find((el) => el.dataset.fxSlot === 'noon');
      return document.getElementById('anniHero')?.dataset.slot === 'noon'
        && a?.dataset.slot === 'noon' && a?.getAttribute('src') === '/images/anni-noon-clean.webp'
        && a.complete && a.naturalWidth > 0 && n && getComputedStyle(n).opacity === '1';
    }, null, { timeout: 4000 });
    const auto = await readState();
    check('测试环境切换器：点「真实」→ 清空覆盖与 localStorage，按当前 13 点真实时段回到中午图 + 选中态回到「真实」',
      auto.heroSlot === 'noon' && auto.activeSlot === 'noon'
      && auto.activeSrc === '/images/anni-noon-clean.webp'
      && JSON.stringify(auto.pressed) === JSON.stringify(['auto']) && auto.stored === null
      && auto.fxOpacity.noon === '1',
      JSON.stringify(auto));
    await context.close();
  }

  /* ───────────── ②-h 生产环境：无切换条、忽略残留覆盖 ───────────── */
  {
    const { context, page } = await openAnniHarness({ fixedTime: new Date(2026, 5, 15, 13, 0, 0) });
    const prod = await page.evaluate(() => {
      localStorage.setItem('anni_test_slot', 'evening');
      document.documentElement.dataset.appEnv = 'prod';
      window.__anni.openAnniversaryPanel();
      const active = document.querySelector('.anni-panel__hero-img.is-active');
      return {
        switchCount: document.querySelectorAll('.anni-test-switch').length,
        heroSlot: document.getElementById('anniHero')?.dataset.slot,
        activeSlot: active?.dataset.slot,
        activeSrc: active?.getAttribute('src'),
        stored: localStorage.getItem('anni_test_slot'),
      };
    });
    check('生产环境（data-app-env=prod）：不渲染时段切换条、忽略残留 anni_test_slot 覆盖，按真实本地时间 13 点显示中午图',
      prod.switchCount === 0 && prod.heroSlot === 'noon' && prod.activeSlot === 'noon'
      && prod.activeSrc === '/images/anni-noon-clean.webp',
      JSON.stringify(prod));
    await context.close();
  }

  /* ───────────── ③ 空状态：源码契约 + 真实 CSS ───────────── */
  console.log('=== ③ 空状态：定版文案 / 单 CTA / 真实 CSS ===');
  {
    const emptySourceChecks = [
      ["art.src = '/images/empty-illus.webp'", '插画路径'],
      ["art.className = 'todo-list__empty-art'", '插画类'],
      ["overline.textContent = '清单空空的'", 'overline 文案'],
      ["text.textContent = '今天想和 ta 一起做点什么？'", '标题文案'],
      ["sub.textContent = '哪怕是「买一盒牛奶」这样的小事'", '副文案'],
      ["cta.textContent = '＋ 加一条'", 'CTA 文案'],
      ["openAddPanel('empty_state')", '真实加一条逻辑'],
    ];
    const missing = emptySourceChecks.filter(([needle]) => !appJs.includes(needle)).map(([, name]) => name);
    check('app.js 空状态定版源码契约齐全（插画/三段文案/单 CTA/openAddPanel(\'empty_state\')）',
      missing.length === 0, `缺失：${missing.join('、')}`);
    const oldTokens = ['EMPTY · TODAY', 'todo-list__empty-heart', "'写第一条'", "'看看图鉴'", 'emptyHeartGrad'];
    const stale = oldTokens.filter((t) => appJs.includes(t));
    check('app.js 空状态旧实现已清除（无旧 overline/心 SVG/双按钮/图鉴入口）',
      stale.length === 0, `残留：${stale.join('、')}`);

    const { context, page } = await openAnniHarness();
    const emptyStyle = await page.evaluate(async () => {
      const ul = document.createElement('ul');
      ul.className = 'todo-list';
      ul.style.width = '280px';
      const li = document.createElement('li');
      li.className = 'todo-list__empty';
      const art = document.createElement('img');
      art.className = 'todo-list__empty-art';
      art.src = '/images/empty-illus.webp';
      art.alt = '';
      const overline = document.createElement('p');
      overline.className = 'todo-list__empty-overline';
      overline.textContent = '清单空空的';
      const text = document.createElement('p');
      text.className = 'todo-list__empty-text';
      text.textContent = '今天想和 ta 一起做点什么？';
      const sub = document.createElement('p');
      sub.className = 'todo-list__empty-sub';
      sub.textContent = '哪怕是「买一盒牛奶」这样的小事';
      const cta = document.createElement('button');
      cta.type = 'button';
      cta.className = 'todo-list__empty-cta';
      cta.textContent = '＋ 加一条';
      li.append(art, overline, text, sub, cta);
      ul.appendChild(li);
      document.body.appendChild(ul);
      await new Promise((res) => {
        if (art.complete && art.naturalWidth > 0) return res();
        art.addEventListener('load', res, { once: true });
        art.addEventListener('error', res, { once: true });
        setTimeout(res, 2500);
      });
      const cs = (el) => getComputedStyle(el);
      return {
        artLoaded: art.complete && art.naturalWidth > 0,
        art: {
          w: cs(art).width, h: cs(art).height, fit: cs(art).objectFit,
          blend: cs(art).mixBlendMode, mask: cs(art).maskImage || cs(art).webkitMaskImage || '',
        },
        li: { display: cs(li).display, dir: cs(li).flexDirection, align: cs(li).alignItems, anim: cs(li).animationName },
        overline: { color: cs(overline).color, size: cs(overline).fontSize, spacing: cs(overline).letterSpacing },
        text: { color: cs(text).color, size: cs(text).fontSize },
        sub: { color: cs(sub).color, size: cs(sub).fontSize, marginBottom: cs(sub).marginBottom },
        cta: {
          bg: cs(cta).backgroundImage, radius: cs(cta).borderRadius, shadow: cs(cta).boxShadow,
          padding: cs(cta).padding, fontSize: cs(cta).fontSize,
        },
      };
    });
    check('空状态定版样式：插画 196×196 加载成功 + multiply 融底 + 径向遮罩',
      emptyStyle.artLoaded && emptyStyle.art.w === '196px' && emptyStyle.art.h === '196px'
      && emptyStyle.art.fit === 'contain' && emptyStyle.art.blend === 'multiply'
      && /radial-gradient/.test(emptyStyle.art.mask),
      JSON.stringify(emptyStyle.art));
    check('空状态排版：居中纵向 + 入场动画 emptyCardPop / overline #d18a5a / 标题 19px / 副文案 #60737c',
      emptyStyle.li.display === 'flex' && emptyStyle.li.dir === 'column' && emptyStyle.li.align === 'center'
      && emptyStyle.li.anim === 'emptyCardPop'
      && emptyStyle.overline.color === 'rgb(209, 138, 90)' && emptyStyle.overline.size === '11.5px'
      && emptyStyle.text.color === 'rgb(44, 62, 70)' && emptyStyle.text.size === '19px'
      && emptyStyle.sub.color === 'rgb(96, 115, 124)' && emptyStyle.sub.size === '13px'
      && emptyStyle.sub.marginBottom === '18px',
      JSON.stringify({ li: emptyStyle.li, overline: emptyStyle.overline, text: emptyStyle.text, sub: emptyStyle.sub }));
    check('空状态 3D 果冻 CTA：暖色渐变 + 立体底边 + 全圆角 + padding 12×24',
      /255,\s*154,\s*124/.test(emptyStyle.cta.bg) && /255,\s*111,\s*111/.test(emptyStyle.cta.bg)
      && /242,\s*90,\s*106/.test(emptyStyle.cta.bg) && /201,\s*74,\s*94/.test(emptyStyle.cta.shadow)
      && emptyStyle.cta.radius === '999px' && emptyStyle.cta.padding === '12px 24px'
      && emptyStyle.cta.fontSize === '15.5px',
      JSON.stringify(emptyStyle.cta));
    await context.close();
  }

  /* ───────────── ④ 静态资源与 SW 预缓存 ───────────── */
  console.log('=== ④ 新素材落盘与 sw.js 预缓存 ===');
  {
    const assets = [
      'anni-morning.webp', 'anni-morning-clean.webp', 'anni-balloon.webp', 'anni-firefly.webp',
      'anni-noon.webp', 'anni-noon-clean.webp',
      'anni-bfly-top.webp', 'anni-bfly-right.webp', 'anni-bfly-left.webp',
      'anni-night.webp', 'empty-illus.webp', 'login-bg-taskboard.webp',
    ];
    const missing = assets.filter((name) => {
      const f = join(PUBLIC, 'images', name);
      return !existsSync(f) || statSync(f).size === 0;
    });
    check('public/images 定版素材已落盘且非空（含清晨干净底图 anni-morning-clean + 气球 sprite + 柔光斑萤火虫 + 中午干净底图 anni-noon-clean + 3 只蝴蝶 sprite；原 anni-morning.webp / anni-noon.webp 保留为设计母本）',
      missing.length === 0, `缺失：${missing.join('、')}`);
    const pre = [
      '/js/anniversary.js', '/js/anniversary-test-tools.js',
      '/images/login-bg-taskboard.webp', '/images/empty-illus.webp',
      '/images/anni-morning-clean.webp', '/images/anni-balloon.webp',
      '/images/anni-noon-clean.webp',
      '/images/anni-bfly-top.webp', '/images/anni-bfly-right.webp', '/images/anni-bfly-left.webp',
      '/images/anni-night.webp', '/images/anni-firefly.webp',
    ];
    const preMissing = pre.filter((u) => !swJs.includes(`'${u}'`));
    const preRetired = ["'/images/anni-morning.webp'", "'/images/anni-noon.webp'"].filter((u) => swJs.includes(u));
    check('sw.js PRECACHE_URLS 已登记 anniversary.js / 测试环境切换器模块 / 清晨干净底图+气球 sprite+柔光斑萤火虫 / 中午干净底图+3 只蝴蝶 sprite / 晚上底图，旧 anni-morning.webp 与 anni-noon.webp 不再预缓存',
      preMissing.length === 0 && preRetired.length === 0,
      `缺失：${preMissing.join('、')} 残留：${preRetired.join('、')}`);
    check('sw.js VERSION 已升到 v60（样式/脚本/新模块/新素材均在预缓存）', /const VERSION = 'v60';/.test(swJs));
  }

  const cleanErrors = pageErrors.filter((e) => !/favicon/i.test(e));
  check('页面加载/执行零 pageerror', cleanErrors.length === 0, cleanErrors.slice(0, 3).join(' | '));
  check('零外网请求（本地台架 + 只读守卫，未出网）', externalRequests.length === 0,
    externalRequests.slice(0, 3).join(' | '));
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

console.log(`\n== 三屏定版组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
