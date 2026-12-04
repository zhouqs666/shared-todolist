/**
 * 从 scripts/icon-source/*.svg 生成全部图标 PNG 资源
 *
 * 用法：node scripts/generate-icon-assets.mjs
 *
 * 为什么需要它（2026-12-04 换图标时引入）：
 *   · 图标源是 SVG，但要落到几十个 PNG 上（Android 各密度 legacy/adaptive、
 *     PWA 图标、apple-touch-icon、启动图）。手工导出容易出现「某个密度忘了换」
 *     的漂移——改一次图标，桌面上还是旧的。
 *   · 玻璃拟态质感依赖 feGaussianBlur 等 SVG 滤镜，Android VectorDrawable
 *     **不支持 filter**，所以 adaptive icon 的前景层只能是 PNG（背景层同理）。
 *
 * 渲染器用本机 Chrome（headless 截图）：唯一能正确跑 SVG filter + clipPath 的
 * 无依赖方案。找不到 Chrome 时直接报错退出，不产出半成品。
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

/**
 * 把 SVG 渲染成 PNG。
 * @param {string} svgPath 源 SVG
 * @param {string} outPath 输出 PNG
 * @param {number} size 目标边长（正方形）
 */
function render(svgPath, outPath, size) {
  const svg = readFileSync(svgPath, 'utf8')
    // 根元素尺寸改成目标边长（viewBox 不变 → 内容等比缩放到目标尺寸）
    .replace(/width="\d+"/, `width="${size}"`)
    .replace(/height="\d+"/, `height="${size}"`);

  const tmpSvg = join(tmpdir(), `icon-render-${process.pid}-${size}.svg`);
  writeFileSync(tmpSvg, svg);
  try {
    execFileSync(CHROME, [
      '--headless',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      // 必须显式给透明背景：Chrome 截图默认把透明区域填成**白色**并写进 PNG，
      // 那样圆角/圆形图标的四角会变成白方块（真机上就是白角）
      '--default-background-color=00000000',
      `--window-size=${size},${size}`,
      `--screenshot=${outPath}`,
      `file://${tmpSvg}`,
    ], { stdio: 'ignore', timeout: 60000 });
  } finally {
    rmSync(tmpSvg, { force: true });
  }
}

// ── 目标清单 ────────────────────────────────────────────────
// Android 密度 → legacy 图标边长 / adaptive 图标边长（108dp 基准）
const DENSITIES = [
  { dir: 'mdpi', legacy: 48, adaptive: 108 },
  { dir: 'hdpi', legacy: 72, adaptive: 162 },
  { dir: 'xhdpi', legacy: 96, adaptive: 216 },
  { dir: 'xxhdpi', legacy: 144, adaptive: 324 },
  { dir: 'xxxhdpi', legacy: 192, adaptive: 432 },
];

const CHROME = findChrome();
if (!CHROME) {
  console.error('✗ 找不到 Chrome/Chromium，无法渲染 SVG 图标。');
  console.error('  请安装 Chrome，或手工按 scripts/icon-source/ 的源导出同名 PNG。');
  process.exit(1);
}

const SRC = {
  full: join(SRC_DIR, 'app-icon.svg'),
  square: join(SRC_DIR, 'app-icon-square.svg'),
  round: join(SRC_DIR, 'app-icon-round.svg'),
  foreground: join(SRC_DIR, 'app-icon-foreground.svg'),
  background: join(SRC_DIR, 'app-icon-background.svg'),
};
for (const [k, p] of Object.entries(SRC)) {
  if (!existsSync(p)) {
    console.error(`✗ 缺少图标源：${k} → ${p}`);
    process.exit(1);
  }
}

const jobs = [];

// Android legacy 图标（完整图：圆角 / 圆形）
for (const d of DENSITIES) {
  jobs.push(
    { src: SRC.full, out: join(RES_DIR, `mipmap-${d.dir}`, 'ic_launcher.png'), size: d.legacy },
    { src: SRC.round, out: join(RES_DIR, `mipmap-${d.dir}`, 'ic_launcher_round.png'), size: d.legacy },
  );
}

// Android adaptive icon：前景（透明）+ 背景（满版）
for (const d of DENSITIES) {
  jobs.push(
    { src: SRC.foreground, out: join(RES_DIR, `mipmap-${d.dir}`, 'ic_launcher_foreground.png'), size: d.adaptive },
    { src: SRC.background, out: join(RES_DIR, `mipmap-${d.dir}`, 'ic_launcher_background.png'), size: d.adaptive },
  );
}

// PWA 图标 + apple-touch-icon
//   icon-192  → 圆角版（any purpose，允许透明角）
//   icon-512  → 满版方形：manifest 里它同时标了 "maskable"，而 maskable 要求
//               背景满版（系统裁成任意形状），圆角版会被裁出白角
//   apple-touch-icon → 满版方形（iOS 自己切圆角）
jobs.push(
  { src: SRC.full, out: join(ROOT, 'public', 'icons', 'icon-192.png'), size: 192 },
  { src: SRC.square, out: join(ROOT, 'public', 'icons', 'icon-512.png'), size: 512 },
  { src: SRC.square, out: join(ROOT, 'public', 'icons', 'apple-touch-icon.png'), size: 180 },
);

// 启动图（沿用旧版形态：640×640 圆角方块图标）
jobs.push(
  { src: SRC.full, out: join(RES_DIR, 'drawable', 'splash.png'), size: 640 },
);

let ok = 0;
const failed = [];
for (const job of jobs) {
  mkdirSync(dirname(job.out), { recursive: true });
  try {
    render(job.src, job.out, job.size);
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
