#!/usr/bin/env node
/**
 * 图标资源一致性检查（纯静态，秒级，零依赖）
 *
 * 为什么要有这个文件（2026-12-04 换图标时引入）：
 *   图标的**源**是 `scripts/icon-source/*.svg`，**产物**是几十个 PNG
 *   （Android 各密度 legacy 图标、PWA 图标、apple-touch-icon、启动图全套变体）。
 *   两者靠 `node scripts/generate-icon-assets.mjs` 连接 —— 但那是**手动**步骤，
 *   人只会记得"我改了 SVG"，不会记得"重跑脚本"。一旦漏跑：
 *   · 桌面上的 App 图标还是旧的（用户看到的是旧壳的图标）
 *   · 更隐蔽的是**某个密度漏换了**：Android 会按屏幕密度挑资源，
 *     于是同一台手机在不同 DPI 的启动器上显示两个不同的图标
 *   · 启动图有 17 个变体（密度 × 方形/竖屏/横屏），漏一个就有一个方向的启动图是旧的
 *
 *   这些都不报错、不崩溃，只表现为"某个地方图标不对劲"，靠人眼看非常难查全。
 *   所以把"源 ↔ 产物"的契约变成机器判定。
 *
 * 检查项：
 *   1. 三个图标源都在，且**心形图层逐字相同**（防止三个源各改各的 ⇒ 图标长得不一样）
 *   2. 旧的 adaptive 专用源文件没有被带回来
 *   3. **没有 adaptive icon 定义与前景/背景资源**（那层粉色圆底就是它带来的）
 *   4. Android legacy 图标：尺寸对、**四角 alpha=0（透明底）**、**中心 alpha=255（实心）**
 *   5. PWA / apple-touch / maskable 图标：尺寸对、中心不透明、满版方形的四角不透明
 *   6. 启动图全套变体：尺寸对、**满版不透明**（透明角会露出黑块）
 *   7. manifest 引用的图标文件都存在，且 maskable 指向满版方块
 *
 *   ⚠️ 第 4 项的"中心 alpha=255"是 2026-12-04 实测踩出来的：
 *   纯半透明玻璃心在 48dp 小图上中心 alpha 只有 ~100 ⇒ 桌面上是一团几乎看不见的影子。
 *   这类"看着还行、其实发虚"的缺陷，靠肉眼看 48px 的 PNG 是看不出来的。
 *
 * 运行：node scripts/check-icon-assets.mjs
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alphaSamples, decodePng } from './_lib-png.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RES = join(ROOT, 'android', 'app', 'src', 'main', 'res');

let fail = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`  OK ${name}`);
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

/** 取 PNG 尺寸（不解码像素，快） */
function pngSize(file) {
  try {
    const buf = readFileSync(file);
    if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  } catch { return null; }
}

/** 取 PNG 的 alpha 采样点（解码像素，慢一点，但能判定"透明底/实心"） */
function pngAlpha(file) {
  try {
    return alphaSamples(decodePng(file));
  } catch (err) {
    return { error: err.message };
  }
}

// ── 1. 图标源 ──────────────────────────────────────────────
console.log('\n== 1. 图标源（scripts/icon-source/）==');
const SOURCES = ['app-icon.svg', 'app-icon-opaque.svg', 'app-icon-square.svg'];
const FAVICON_SOURCE = 'app-icon-favicon.svg';
// favicon 是**第四个**源：浏览器标签页图标（16–32px）用的是简化版（粉底 + 实心奶白心，
// 描边/斜面/高光在这个尺寸下全是噪点），所以它的图层块与其它三个**故意不同** ——
// 但心形路径必须仍是同一条。
const ALL_SOURCES = [...SOURCES, FAVICON_SOURCE];
for (const s of ALL_SOURCES) {
  check(`源存在：${s}`, existsSync(join(ROOT, 'scripts', 'icon-source', s)));
}

// 心形路径（<path id="heart" d="...">）必须四个源全部一致 —— 同一个 App 不能在
// 桌面上是一颗心、在标签页上另一颗。
const heartPaths = ALL_SOURCES.map(s => {
  const f = join(ROOT, 'scripts', 'icon-source', s);
  if (!existsSync(f)) return null;
  return (readFileSync(f, 'utf8').match(/<path id="heart" d="([^"]+)"/) || [])[1] || null;
});
for (let i = 0; i < ALL_SOURCES.length; i++) {
  check(`${ALL_SOURCES[i]} 含心形路径 id="heart"`, !!heartPaths[i], '找不到 <path id="heart" d="...">');
}
if (heartPaths.every(Boolean)) {
  check('四个源的心形路径逐字一致', heartPaths.every(p => p === heartPaths[0]),
    '心形路径在源文件之间不一致');
}

// 心形图层（<g transform="translate(256 262)..."> 整块）必须在三个主源之间逐字相同：
// 三个源各写一遍心形，迟早有人只改一个 ⇒ 同一个 App 在不同平台长得不一样。
const heartBlocks = SOURCES.map(s => {
  const f = join(ROOT, 'scripts', 'icon-source', s);
  if (!existsSync(f)) return null;
  const m = readFileSync(f, 'utf8').match(/<g transform="translate\(256 262\)[\s\S]*?\n  <\/g>/);
  return m ? m[0] : null;
});
for (let i = 0; i < SOURCES.length; i++) {
  check(`${SOURCES[i]} 含心形图层`, !!heartBlocks[i], '找不到 <g transform="translate(256 262)..."> 块');
}
if (heartBlocks.every(Boolean)) {
  check('三个主源的心形图层逐字相同', heartBlocks[0] === heartBlocks[1] && heartBlocks[1] === heartBlocks[2],
    '心形图层在源文件之间不一致（改一个忘了改另一个）');
}

// favicon 产物：必须与源逐字相同（它是生成脚本拷过去的，不是手工维护的）
{
  const srcF = join(ROOT, 'scripts', 'icon-source', FAVICON_SOURCE);
  const outF = join(ROOT, 'public', 'favicon.svg');
  if (!existsSync(srcF)) { check('favicon 源可读', false, '源缺失'); }
  else if (!existsSync(outF)) { check('public/favicon.svg 存在', false, '文件缺失'); }
  else {
    check('public/favicon.svg 与源逐字相同（生成脚本产物，不是手工维护）',
      readFileSync(srcF).equals(readFileSync(outF)),
      '两者不一致 —— 标签页图标会显示旧设计');
  }
}

// ── 2. 旧的自适应图标专用源没有复活 ────────────────────────
console.log('\n== 2. 旧的 adaptive 专用源没有被带回来==');
for (const s of ['app-icon-round.svg', 'app-icon-foreground.svg', 'app-icon-background.svg']) {
  check(`源不存在：${s}`, !existsSync(join(ROOT, 'scripts', 'icon-source', s)));
}

// ── 3. 没有 adaptive icon 定义与资源 ────────────────────────
console.log('\n== 3. adaptive icon 定义与前景/背景资源都已删除==');
for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  check(`mipmap-anydpi-v26/${name} 不存在`,
    !existsSync(join(RES, 'mipmap-anydpi-v26', name)));
}
for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  for (const name of ['ic_launcher_foreground.png', 'ic_launcher_background.png']) {
    check(`mipmap-${d}/${name} 不存在`, !existsSync(join(RES, `mipmap-${d}`, name)));
  }
}
check('values/ic_launcher_background.xml 不存在（旧的 @color 底）',
  !existsSync(join(RES, 'values', 'ic_launcher_background.xml')));
check('drawable/ic_launcher_background.xml 不存在（旧的矢量底）',
  !existsSync(join(RES, 'drawable', 'ic_launcher_background.xml')));

// ── 4. Android legacy 图标 ──────────────────────────────────
console.log('\n== 4. Android legacy 图标：透明底 + 实心心形==');
const DENSITIES = [
  { dir: 'mdpi', legacy: 48 },
  { dir: 'hdpi', legacy: 72 },
  { dir: 'xhdpi', legacy: 96 },
  { dir: 'xxhdpi', legacy: 144 },
  { dir: 'xxxhdpi', legacy: 192 },
];
for (const d of DENSITIES) {
  for (const name of ['ic_launcher.png', 'ic_launcher_round.png']) {
    const f = join(RES, `mipmap-${d.dir}`, name);
    if (!existsSync(f)) { check(`mipmap-${d.dir}/${name} 存在`, false, '文件缺失'); continue; }
    const s = pngSize(f);
    check(`mipmap-${d.dir}/${name} = ${d.legacy}×${d.legacy}`,
      s && s.width === d.legacy && s.height === d.legacy,
      s ? `实际 ${s.width}×${s.height}` : '不是合法 PNG');

    const a = pngAlpha(f);
    if (a.error) { check(`mipmap-${d.dir}/${name} 可解码`, false, a.error); continue; }
    check(`mipmap-${d.dir}/${name} 四角透明（alpha=0）`,
      a.corners.every(v => v === 0), `实际 ${a.corners.join('/')}`);
    check(`mipmap-${d.dir}/${name} 心心实心（alpha=255）`,
      a.center === 255, `实际 ${a.center}（半透明玻璃心在小图上会发虚）`);
  }
}

// ── 5. PWA / apple-touch / maskable 图标 ───────────────────
console.log('\n== 5. PWA / apple-touch / maskable 图标==');
const WEB_ICONS = [
  // [文件, 边长, 四角是否必须不透明, 说明]
  [join(ROOT, 'public', 'icons', 'icon-192.png'), 192, false, 'PWA any（圆角方块，圆角外透明）'],
  [join(ROOT, 'public', 'icons', 'icon-512.png'), 512, false, 'PWA any（圆角方块，圆角外透明）'],
  [join(ROOT, 'public', 'icons', 'icon-maskable-512.png'), 512, true, 'PWA maskable（平台要求满版不透明）'],
  [join(ROOT, 'public', 'icons', 'apple-touch-icon.png'), 180, true, 'apple-touch-icon（iOS 透明角会变黑底）'],
];
for (const [f, size, opaqueCorners, desc] of WEB_ICONS) {
  const label = f.replace(ROOT + '/', '');
  if (!existsSync(f)) { check(`${label} 存在`, false, '文件缺失'); continue; }
  const s = pngSize(f);
  check(`${label} = ${size}×${size}`,
    s && s.width === size && s.height === size,
    s ? `实际 ${s.width}×${s.height}` : '不是合法 PNG');

  const a = pngAlpha(f);
  if (a.error) { check(`${label} 可解码`, false, a.error); continue; }
  check(`${label} 中心不透明（alpha=255）`, a.center === 255, `实际 ${a.center}`);
  if (opaqueCorners) {
    check(`${label} 四角不透明（${desc}）`, a.corners.every(v => v === 255), `实际 ${a.corners.join('/')}`);
  } else {
    check(`${label} 四角透明（${desc}）`, a.corners.every(v => v === 0), `实际 ${a.corners.join('/')}`);
  }
}

// ── 6. 启动图全套变体 ──────────────────────────────────────
console.log('\n== 6. 启动图全套变体（满版不透明 + 尺寸正确）==');
const SPLASH = [
  ['drawable-ldpi', 240, 240], ['drawable-mdpi', 320, 320], ['drawable-hdpi', 480, 480],
  ['drawable-xhdpi', 640, 640], ['drawable-xxhdpi', 960, 960], ['drawable-xxxhdpi', 1280, 1280],
  ['drawable-port-mdpi', 320, 480], ['drawable-port-hdpi', 480, 800],
  ['drawable-port-xhdpi', 720, 1280], ['drawable-port-xxhdpi', 960, 1600],
  ['drawable-port-xxxhdpi', 1280, 1920],
  ['drawable-land-mdpi', 480, 320], ['drawable-land-hdpi', 800, 480],
  ['drawable-land-xhdpi', 1280, 720], ['drawable-land-xxhdpi', 1600, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
  ['drawable', 640, 640],
];
for (const [dir, w, h] of SPLASH) {
  const f = join(RES, dir, 'splash.png');
  const label = `${dir}/splash.png`;
  if (!existsSync(f)) { check(`${label} 存在`, false, '文件缺失'); continue; }
  const s = pngSize(f);
  check(`${label} = ${w}×${h}`, s && s.width === w && s.height === h,
    s ? `实际 ${s.width}×${s.height}` : '不是合法 PNG');
  const a = pngAlpha(f);
  if (a.error) { check(`${label} 可解码`, false, a.error); continue; }
  check(`${label} 满版不透明`, a.corners.every(v => v === 255) && a.center === 255,
    `四角 ${a.corners.join('/')} · 中心 ${a.center}`);
}

// ── 7. manifest 与实际文件一致 ─────────────────────────────
console.log('\n== 7. manifest 引用的图标文件都存在==');
const manifestPath = join(ROOT, 'public', 'manifest.webmanifest');
if (!existsSync(manifestPath)) {
  check('manifest 存在', false);
} else {
  let manifest = null;
  try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); }
  catch (err) { check('manifest 是合法 JSON', false, err.message); }
  if (manifest) {
    const icons = manifest.icons || [];
    check('manifest 至少声明了 any 与 maskable 两种用途',
      icons.some(i => i.purpose === 'any') && icons.some(i => i.purpose === 'maskable'),
      `实际 purpose：${icons.map(i => i.purpose).join('/') || '无'}`);
    for (const i of icons) {
      const f = join(ROOT, 'public', i.src.replace(/^\//, ''));
      check(`manifest 引用存在：${i.src}`, existsSync(f), '文件缺失');
    }
    const maskable = icons.find(i => i.purpose === 'maskable');
    check('maskable 图标是满版方块', !!maskable && /maskable/.test(maskable.src),
      maskable ? maskable.src : '未声明 maskable');
  }
}

// ── 汇总 ───────────────────────────────────────────────────
console.log(`\n${'='.repeat(48)}`);
if (fail === 0) {
  console.log('✓ 图标资源一致性检查全部通过');
  process.exit(0);
}
console.error(`✗ 图标资源一致性检查失败：${fail} 项`);
console.error('  修法：node scripts/generate-icon-assets.mjs（重新派生全部 PNG 产物）');
process.exit(1);
