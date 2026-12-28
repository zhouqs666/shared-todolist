#!/usr/bin/env node
/**
 * 图片图源选择 / capture 契约组件测试（PR 门禁 Node 回归，**不连库、不登录、零网络**）。
 *
 * 背景（夜间 E2E 分层 P1）：
 *   原 scripts/test_camera_image.py 的「二级选择出现两个来源」与三条 capture 契约断言
 *   （拍照 input 带 content attribute capture=environment、相册 input 不带 capture、accept=image/*）
 *   是纯 DOM/模块行为，却要等夜间 E2E 登录 + 真实上传后才验，PR 阶段拦不住回归：
 *   Capacitor WebView 的 onShowFileChooser 读 content attribute，若有人改成 IDL 赋值
 *   `input.capture = 'environment'`，Chromium 不反映到属性上，真机会静默退化为普通选图。
 *   这里用本地静态台架直接 import('/js/action-sheet.js') 与 '/js/image-utils.js'：
 *     · 图源选择二级菜单：两个来源（拍照 / 从相册选）、回调路由、选中后关闭；
 *     · pickImageFromCamera / pickImage / pickImages 动态 <input type=file> 的
 *       content attribute：capture=environment（仅相机）/ 不带 capture（相册）/ accept=image/* / multiple。
 *   真实文件上传、预览缩略图、图片徽标与多图提示仍留在夜间 E2E（跨 Storage + DB 链路）。
 *
 * 用法：node scripts/test_image_source_contract.mjs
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

const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};
const HARNESS_HTML = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>image source harness</title></head><body></body></html>';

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
    if (u.pathname === '/__image_source_harness.html') {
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
const BASE = `http://127.0.0.1:${port}`;

let browser;
try {
  browser = await chromium.launch();
  const guard = guardReadOnly();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  guard.attach(page);
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  // 外部网络一律阻断：本测试只读取本地静态文件；任何 Supabase 请求都不得出网。
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(BASE + '/')) return route.continue();
    return route.abort();
  });
  await page.goto(`${BASE}/__image_source_harness.html`, { waitUntil: 'load' });

  console.log('=== ① 图源二级选择：拍照 / 从相册选 + 回调路由 ===');
  const menu = await page.evaluate(async () => {
    const m = await import('/js/action-sheet.js');
    window.__picked = [];
    window.__as = m;
    m.showImageSourceChooser({
      onCamera: () => window.__picked.push('camera'),
      onGallery: () => window.__picked.push('gallery'),
    });
    const items = [...document.querySelectorAll('.img-src-menu__item')].map((el) => el.textContent.trim());
    return { items, aria: document.querySelector('.action-sheet[role="menu"]')?.getAttribute('aria-label') || '' };
  });
  check('二级选择出现两个来源：拍照 / 从相册选',
    menu.items.length === 2 && menu.items[0].includes('拍照') && menu.items[1].includes('从相册选'),
    JSON.stringify(menu));
  await page.locator('.img-src-menu__item', { hasText: '拍照' }).click();
  await page.waitForTimeout(300);
  const afterCam = await page.evaluate(() => ({
    picked: window.__picked,
    overlay: document.querySelectorAll('.action-sheet__overlay').length,
  }));
  check('点「拍照」触发 onCamera 并关闭二级选择',
    JSON.stringify(afterCam.picked) === JSON.stringify(['camera']) && afterCam.overlay === 0,
    JSON.stringify(afterCam));

  await page.evaluate(() => {
    window.__as.showImageSourceChooser({
      onCamera: () => window.__picked.push('camera2'),
      onGallery: () => window.__picked.push('gallery'),
    });
  });
  await page.locator('.img-src-menu__item', { hasText: '从相册选' }).click();
  await page.waitForTimeout(300);
  const afterGallery = await page.evaluate(() => ({
    picked: window.__picked,
    overlay: document.querySelectorAll('.action-sheet__overlay').length,
  }));
  check('点「从相册选」触发 onGallery 并关闭二级选择',
    JSON.stringify(afterGallery.picked) === JSON.stringify(['camera', 'gallery']) && afterGallery.overlay === 0,
    JSON.stringify(afterGallery));

  console.log('=== ② 动态 file input 的 content attribute 契约 ===');
  // pickImageFromCamera：capture 必须是 content attribute（WebView 读属性，不读 IDL 字段）
  const [fcCam] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.evaluate(() => {
      window.__pickCam = import('/js/image-utils.js').then((m) => m.pickImageFromCamera());
    }),
  ]);
  const camAttrs = await fcCam.element().evaluate((el) => ({
    type: el.getAttribute('type'),
    accept: el.getAttribute('accept'),
    captureAttr: el.getAttribute('capture'),
    hasCaptureAttr: el.hasAttribute('capture'),
    multiple: el.hasAttribute('multiple'),
  }));
  check('进入相机：动态 input 带 content attribute capture=environment 与 accept=image/*',
    camAttrs.type === 'file' && camAttrs.accept === 'image/*' && camAttrs.captureAttr === 'environment'
    && camAttrs.hasCaptureAttr === true && camAttrs.multiple === false,
    JSON.stringify(camAttrs));

  // pickImage：相册路径不得带 capture（否则会拉起相机）
  const [fcAlbum] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.evaluate(() => {
      window.__pickAlbum = import('/js/image-utils.js').then((m) => m.pickImage());
    }),
  ]);
  const albumAttrs = await fcAlbum.element().evaluate((el) => ({
    type: el.getAttribute('type'),
    accept: el.getAttribute('accept'),
    captureAttr: el.getAttribute('capture'),
    hasCaptureAttr: el.hasAttribute('capture'),
    multiple: el.hasAttribute('multiple'),
  }));
  check('从相册单图：动态 input 不带 capture 且 accept=image/*',
    albumAttrs.type === 'file' && albumAttrs.accept === 'image/*'
    && albumAttrs.captureAttr === null && albumAttrs.hasCaptureAttr === false && albumAttrs.multiple === false,
    JSON.stringify(albumAttrs));

  // pickImages：多图路径不带 capture 且支持 multiple
  const [fcMulti] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.evaluate(() => {
      window.__pickMulti = import('/js/image-utils.js').then((m) => m.pickImages());
    }),
  ]);
  const multiAttrs = await fcMulti.element().evaluate((el) => ({
    accept: el.getAttribute('accept'),
    hasCaptureAttr: el.hasAttribute('capture'),
    multiple: el.hasAttribute('multiple'),
  }));
  check('从相册多图：accept=image/*、multiple、不带 capture',
    multiAttrs.accept === 'image/*' && multiAttrs.multiple === true && multiAttrs.hasCaptureAttr === false,
    JSON.stringify(multiAttrs));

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

console.log(`\n== 图片图源/capture 契约组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
