/**
 * 从 scripts/icon-source/*.svg 生成全部图标 PNG 资源
 *
 * 用法：node scripts/generate-icon-assets.mjs
 *
 * 为什么需要它（2026-12-04 换图标时引入）：
 *   图标的**源**是 `scripts/icon-source/*.svg`，**产物**是几十个 PNG
 *   （Android 各密度 legacy 图标、PWA 图标、apple-touch-icon、启动图全套变体）。
 *   手工导出容易出现「某个密度忘了换」的漂移——改一次图标，桌面上还是旧的，
 *   而这类漂移**不报错、不崩溃**，只表现为"某个地方图标不对劲"，靠人眼极难查全。
 *
 * 渲染器用本机 Chrome（headless 截图）：唯一能正确跑 SVG filter + clipPath + <use>
 * 的无依赖方案。找不到 Chrome 时直接报错退出，不产出半成品。
 *
 * 幂等：可重复运行，每次覆盖同名输出。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = join(ROOT, 'scripts', 'icon-source');
const RES_DIR = join(ROOT, 'android', 'app', 'src', 'main', 'res');

// ── 渲染器探测 ──────────────────────────────────────────────
const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome-stable',
];

function findChrome() {
  for (const p of CHROME_CANDIDATES) if (existsSync(p)) return p;
  return null;
}

const CHROME = findChrome();
if (!CHROME) {
  console.error('✗ 找不到 Chrome/Chromium，无法渲染 SVG 图标。');
  console.error('  请安装 Chrome，或手工按 scripts/icon-source/ 的源导出同名 PNG。');
  process.exit(1);
}

/**
 * 把 SVG 的画布尺寸改成目标边长。
 *
 * ⚠️ 必须只改 <svg> 根标签上的 width/height：
 * 直接用 /width="\d+"/ 去 replace 全文件，**第一个命中的是根标签**（现在的顺序），
 * 但一旦根标签顺序变了，命中就会变成 `stroke-width="26"` ⇒ 描边宽度被静默改写。
 * 所以这里显式锁定 <svg ...> 标签。
 */
function withSvgSize(svg, size) {
  return svg.replace(/<svg([^>]*)>/, (_m, attrs) =>
    '<svg' +
    attrs.replace(/\swidth="[^"]*"/, ` width="${size}"`)
         .replace(/\sheight="[^"]*"/, ` height="${size}"`) +
    '>'
  );
}

function chromeScreenshot(args) {
  execFileSync(CHROME, [
    '--headless',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    // 必须显式给透明背景：Chrome 截图默认把透明区域填成**白色**并写进 PNG，
    // 那样透明底图标的四角会变成白方块（真机上就是白角）
    '--default-background-color=00000000',
    ...args,
  ], { stdio: 'ignore', timeout: 120000 });
}

/** 渲染 SVG 为正方形 PNG（viewBox 不变 → 内容等比缩放到目标尺寸） */
function render(svgPath, outPath, size) {
  const tmpSvg = join(tmpdir(), `icon-render-${process.pid}-${size}.svg`);
  writeFileSync(tmpSvg, withSvgSize(readFileSync(svgPath, 'utf8'), size));
  try {
    chromeScreenshot([
      `--window-size=${size},${size}`,
      `--screenshot=${outPath}`,
      `file://${tmpSvg}`,
    ]);
  } finally {
    rmSync(tmpSvg, { force: true });
  }
}

/**
 * 渲染启动图 PNG：纯色底 + 居中的透明底心形。
 *
 * 为什么不用一张现成的 PNG：启动图有 17 个变体（密度 × 方形/竖屏/横屏），
 * 比例各不相同，靠"一张图拉伸"必然变形。这里用一个 HTML 外壳把心形按
 * min(宽,高) 的比例居中放在纯色底上，再整页截图 ⇒ 任何比例都自然。
 *
 * 背景色沿用启动主题的 #FFE4E6（styles.xml 的 splash_background），
 * 避免启动图与启动背景之间闪一下别的颜色。
 */
function renderSplash(svgPath, outPath, w, h, opts = {}) {
  const bg = opts.bg || '#FFE4E6';
  const heartRatio = opts.heartRatio ?? 0.66;
  const side = Math.round(Math.min(w, h) * heartRatio);
  const svg = readFileSync(svgPath, 'utf8');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;background:${bg};overflow:hidden}
.page{position:absolute;inset:0;width:${w}px;height:${h}px;background:${bg}}
.heart{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:${side}px;height:${side}px}
.heart svg{width:100%;height:100%;display:block}
</style></head><body><div class="page"><div class="heart">${svg}</div></div></body></html>`;

  const tmpHtml = join(tmpdir(), `splash-render-${process.pid}-${w}x${h}.html`);
  writeFileSync(tmpHtml, html);
  try {
    chromeScreenshot([
      `--window-size=${w},${h}`,
      `--screenshot=${outPath}`,
      `file://${tmpHtml}`,
    ]);
  } finally {
    rmSync(tmpHtml, { force: true });
  }
}

// ── 目标清单 ────────────────────────────────────────────────
// Android 密度 → legacy 图标边长
//   （2026-12-04 起**不再有 adaptive icon**：业主看到桌面图标是「粉色圆底 + 心」，
//    那个外层圆形就是 adaptive 背景层被启动器裁出来的 ⇒ 删掉 mipmap-anydpi-v26 的
//    adaptive 定义，只留透明底 legacy PNG，启动器就不该再叠任何底色。）
const DENSITIES = [
  { dir: 'mdpi', legacy: 48 },
  { dir: 'hdpi', legacy: 72 },
  { dir: 'xhdpi', legacy: 96 },
  { dir: 'xxhdpi', legacy: 144 },
  { dir: 'xxxhdpi', legacy: 192 },
];

// 启动图变体（文件名与尺寸沿用 Capacitor 模板原有的那套，别自创一套）
const SPLASH_SQUARE = [
  { dir: 'drawable-ldpi', w: 240, h: 240 },
  { dir: 'drawable-mdpi', w: 320, h: 320 },
  { dir: 'drawable-hdpi', w: 480, h: 480 },
  { dir: 'drawable-xhdpi', w: 640, h: 640 },
  { dir: 'drawable-xxhdpi', w: 960, h: 960 },
  { dir: 'drawable-xxxhdpi', w: 1280, h: 1280 },
];
const SPLASH_PORT = [
  { dir: 'drawable-port-mdpi', w: 320, h: 480 },
  { dir: 'drawable-port-hdpi', w: 480, h: 800 },
  { dir: 'drawable-port-xhdpi', w: 720, h: 1280 },
  { dir: 'drawable-port-xxhdpi', w: 960, h: 1600 },
  { dir: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
];
const SPLASH_LAND = [
  { dir: 'drawable-land-mdpi', w: 480, h: 320 },
  { dir: 'drawable-land-hdpi', w: 800, h: 480 },
  { dir: 'drawable-land-xhdpi', w: 1280, h: 720 },
  { dir: 'drawable-land-xxhdpi', w: 1600, h: 960 },
  { dir: 'drawable-land-xxxhdpi', w: 1920, h: 1280 },
];

// ── 图标源 ──────────────────────────────────────────────────
const SRC = {
  // 透明底心形 —— Android legacy 图标 + 启动图
  //   （业主 2026-12-04 定："不要外层的圆形，只要里面的桃心"）
  heart: join(SRC_DIR, 'app-icon.svg'),
  // 不透明底（圆角方块）—— PWA 图标 purpose=any
  opaque: join(SRC_DIR, 'app-icon-opaque.svg'),
  // 不透明底（满版方形）—— apple-touch-icon + PWA 图标 purpose=maskable
  square: join(SRC_DIR, 'app-icon-square.svg'),
  // 浏览器标签页图标（16–32px 生效，做了简化：粉底 + 实心奶白心）
  favicon: join(SRC_DIR, 'app-icon-favicon.svg'),
};
for (const [k, p] of Object.entries(SRC)) {
  if (!existsSync(p)) {
    console.error(`✗ 缺少图标源：${k} → ${p}`);
    process.exit(1);
  }
}

// ── 任务清单 ────────────────────────────────────────────────
const jobs = [];

// Android 图标：透明底心形（**不再有 adaptive icon**）
for (const d of DENSITIES) {
  jobs.push(
    { kind: 'icon', src: SRC.heart, out: join(RES_DIR, `mipmap-${d.dir}`, 'ic_launcher.png'), size: d.legacy },
    { kind: 'icon', src: SRC.heart, out: join(RES_DIR, `mipmap-${d.dir}`, 'ic_launcher_round.png'), size: d.legacy },
  );
}

// PWA 图标 + apple-touch-icon + maskable
//   icon-192/512（purpose=any）：圆角方块，圆角外透明
//   icon-maskable-512（purpose=maskable）：满版方形（平台要求满版不透明）
//   apple-touch-icon：满版方形（iOS 透明角会变黑底）
jobs.push(
  { kind: 'icon', src: SRC.opaque, out: join(ROOT, 'public', 'icons', 'icon-192.png'), size: 192 },
  { kind: 'icon', src: SRC.opaque, out: join(ROOT, 'public', 'icons', 'icon-512.png'), size: 512 },
  { kind: 'icon', src: SRC.square, out: join(ROOT, 'public', 'icons', 'icon-maskable-512.png'), size: 512 },
  { kind: 'icon', src: SRC.square, out: join(ROOT, 'public', 'icons', 'apple-touch-icon.png'), size: 180 },
);

// 浏览器标签页图标：SVG 直接拷过去（不需要渲染，浏览器自己缩放）
//   ⚠️ 它以前是手工维护的独立文件 —— 换图标时忘了改，标签页就一直显示旧图标。
//   收进生成脚本就是为了让它跟其它图标资产同生共死。
jobs.push({ kind: 'copy', src: SRC.favicon, out: join(ROOT, 'public', 'favicon.svg') });

// 启动图全套变体：纯粉底 + 居中心形（背景色同启动主题 #FFE4E6）
for (const s of [...SPLASH_SQUARE, ...SPLASH_PORT, ...SPLASH_LAND]) {
  jobs.push({ kind: 'splash', src: SRC.heart, out: join(RES_DIR, s.dir, 'splash.png'), w: s.w, h: s.h });
}
// 无密度限定时的兜底（Capacitor 模板里就是 640×640）
jobs.push({ kind: 'splash', src: SRC.heart, out: join(RES_DIR, 'drawable', 'splash.png'), w: 640, h: 640 });

let ok = 0;
const failed = [];
for (const job of jobs) {
  mkdirSync(dirname(job.out), { recursive: true });
  try {
    if (job.kind === 'splash') renderSplash(job.src, job.out, job.w, job.h);
    else if (job.kind === 'copy') writeFileSync(job.out, readFileSync(job.src));
    else render(job.src, job.out, job.size);
    ok++;
  } catch (err) {
    failed.push({ out: job.out, err: err.message });
  }
}

console.log(`✓ 生成 ${ok}/${jobs.length} 个图标资源`);
if (failed.length) {
  console.error(`✗ 失败 ${failed.length} 个：`);
  for (const f of failed) console.error(`  ${f.out} —— ${f.err}`);
  process.exit(1);
}
