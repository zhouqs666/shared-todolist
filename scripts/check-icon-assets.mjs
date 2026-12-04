#!/usr/bin/env node
/**
 * 图标资源一致性检查（纯静态，秒级，零依赖）
 *
 * 为什么要有这个文件（2026-12-04 换图标时引入）：
 *   图标的**源**是 `scripts/icon-source/*.svg`，**产物**是三十几个 PNG + favicon.svg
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
 *   1. 四个图标源都在；**心形路径四源一致**、**三个主源的心形图层逐字相同**；
 *      favicon 产物与它的源逐字相同
 *   2. **lock 文件**（icon-assets.lock.json）里的源 hash 与产物 hash 都与磁盘一致
 *      —— 这是"改了源有没有重跑"的唯一判据（见下）
 *   3. 旧的 adaptive 专用源文件没有被带回来
 *   4. **没有 adaptive icon 定义与前景/背景资源**（那层粉色圆底就是它带来的）
 *   5. Android legacy 图标：尺寸对、**四角 alpha=0（透明底）**、**中心 alpha=255（实心）**、
 *      **形状是心形**（不透明占比 / 包围盒 / 边中点 / 描边最暗像素）
 *   6. PWA / apple-touch / maskable 图标：尺寸对、不透明、形状是心形
 *   7. 启动图全套变体：尺寸对、**满版不透明**（透明角会露出黑块）、形状是心形
 *   8. manifest 引用的图标文件都存在，且 maskable 指向满版方块
 *
 * ⚠️ 两条踩过坑的断言设计（2026-12-04 独立审查实测）：
 *
 *   ① **只看 alpha 采样点分不出"心形"与"别的东西"**：
 *      "四角透明 + 中心不透明"对**粉色实心圆**（业主投诉的那个本体）、
 *      **裸心**、**纯粉方块**一律放行 —— 所以必须加**形状**断言
 *      （不透明占比 / 包围盒 / 四条边中点 / 穿过心形中心的最暗像素）。
 *
 *   ② **像素再对也不能证明"这张图是当前源生成的"**：
 *      改了 SVG 但没重跑 ⇒ 产物还是旧的 ⇒ 像素全对 ⇒ 检查全绿。
 *      所以要有 **lock 文件**（源与产物的 sha256）—— 它才是"改了源有没有重跑"的判据。
 *
 * 运行：node scripts/check-icon-assets.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alphaSamples, decodePng, shapeStats } from './_lib-png.mjs';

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

/** 解码 + 取 alpha 采样点与形状指标；解码失败一律当作"不可解码"返回 */
function pngInspect(file) {
  try {
    const img = decodePng(file);
    return { img, alpha: alphaSamples(img), shape: shapeStats(img) };
  } catch (err) {
    return { error: err.message };
  }
}

/**
 * 去注释但**保留行结构**（否则行号会整体偏移，报错定位不准）。
 *
 * ⚠️ 这一步不是洁癖：SVG 的注释里如果出现 `<path id="heart" d="...">` 字面量，
 * 用正则匹配"第一个 id=heart 的 path"就会**匹配到注释里的假路径** ⇒
 * "四个源的心形路径一致"这条断言变成永远通过（假绿）。
 */
function stripComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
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
  const svg = stripComments(readFileSync(f, 'utf8'));
  return (svg.match(/<path id="heart" d="([^"]+)"/) || [])[1] || null;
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
  const svg = stripComments(readFileSync(f, 'utf8'));
  const m = svg.match(/<g transform="translate\(256 262\)[\s\S]*?\n  <\/g>/);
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

// ── 2. lock 文件：源 ↔ 产物 ────────────────────────────────
console.log('\n== 2. lock 文件（改了源有没有重跑）==');
const LOCK_PATH = join(ROOT, 'scripts', 'icon-assets.lock.json');
if (!existsSync(LOCK_PATH)) {
  check('icon-assets.lock.json 存在', false, '文件缺失 —— 跑一次 generate-icon-assets.mjs');
} else {
  let lock = null;
  try { lock = JSON.parse(readFileSync(LOCK_PATH, 'utf8')); }
  catch (err) { check('icon-assets.lock.json 是合法 JSON', false, err.message); }
  if (lock) {
    const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
    const srcMap = {
      heart: 'app-icon.svg', opaque: 'app-icon-opaque.svg',
      square: 'app-icon-square.svg', favicon: FAVICON_SOURCE,
    };
    for (const [k, name] of Object.entries(srcMap)) {
      const rec = lock.sources && lock.sources[k];
      const f = join(ROOT, 'scripts', 'icon-source', name);
      if (!rec) { check(`lock 记录了源 ${k}`, false, 'lock 里缺这条'); continue; }
      check(`lock 里的源 ${k} 与磁盘一致（改了源必须重跑生成脚本）`,
        existsSync(f) && rec.sha256 === sha(f),
        existsSync(f) ? `lock=${rec.sha256.slice(0, 12)} 实际=${sha(f).slice(0, 12)}` : '源文件缺失');
    }
    // 产物：lock 里列出的每一个都要在磁盘上存在且 hash 一致
    const products = lock.products || {};
    for (const [rel, hash] of Object.entries(products)) {
      const f = join(ROOT, rel);
      if (!existsSync(f)) { check(`lock 里的产物存在：${rel}`, false, '文件缺失'); continue; }
      check(`lock 里的产物未被手改：${rel}`, sha(f) === hash,
        `lock=${hash.slice(0, 12)} 实际=${sha(f).slice(0, 12)}`);
    }
    check('lock 记录了全部产物（数量 > 30）', Object.keys(products).length > 30,
      `实际 ${Object.keys(products).length} 个`);
  }
}

// ── 3. 旧的自适应图标专用源没有复活 ────────────────────────
console.log('\n== 3. 旧的 adaptive 专用源没有被带回来==');
for (const s of ['app-icon-round.svg', 'app-icon-foreground.svg', 'app-icon-background.svg']) {
  check(`源不存在：${s}`, !existsSync(join(ROOT, 'scripts', 'icon-source', s)));
}

// ── 4. 没有 adaptive icon 定义与资源 ────────────────────────
console.log('\n== 4. adaptive icon 定义与前景/背景资源都已删除==');
for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  check(`mipmap-anydpi-v26/${name} 不存在`,
    !existsSync(join(RES, 'mipmap-anydpi-v26', name)));
}
for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  for (const name of ['ic_launcher_foreground.png', 'ic_launcher_background.png']) {
    check(`mipmap-${d}/${name} 不存在`, !existsSync(join(RES, `mipmap-${d}`, name)));
  }
}
// ⚠️ 孤儿矢量也要删：旧的 Capacitor 模板前景（Android robot）。
// 它唯一的引用者（mipmap-anydpi-v26/ic_launcher.xml）已删，但它仍会被 aapt 编译进 APK。
check('drawable-v24/ic_launcher_foreground.xml 不存在（孤儿矢量）',
  !existsSync(join(RES, 'drawable-v24', 'ic_launcher_foreground.xml')));
check('values/ic_launcher_background.xml 不存在（旧的 @color 底）',
  !existsSync(join(RES, 'values', 'ic_launcher_background.xml')));
check('drawable/ic_launcher_background.xml 不存在（旧的矢量底）',
  !existsSync(join(RES, 'drawable', 'ic_launcher_background.xml')));

// ── 形状断言的判定阈值 ─────────────────────────────────────
// 实测基准（真实产物量出来的，不是估的）：
//   Android legacy 心形：不透明占比 0.236–0.242，包围盒 0.604–0.625 × 0.531–0.542，
//                         四条边中点 alpha 全 0，穿心轴最暗 92–102（深玫红描边）
//   PWA any（圆角方块）：不透明占比 0.958–0.959，穿心轴最暗 92–93
//   满版方块 / 启动图：不透明占比 1.0，穿心轴最暗 92
//   **明暗对比**（最亮 − 最暗）：四种产物都是 151–163 ⇒ 阈值取 30，余量 4–5 倍
// 对照组（要能被判红）：
//   粉色实心圆（业主投诉的那个）：不透明占比 ≈ 0.78 ⇒ 超出心形区间
//   裸心（用错源）：不透明占比 ≈ 0.24，但 PWA any 要求 ≥ 0.85 ⇒ 红
//   纯粉方块（删了 viewBox）：不透明占比 1.0 达标，但穿心轴最暗 = 背景亮度 182–236 ⇒ 红
// ⚠️ **两条规则都要留，不能二选一**（复核实测）：
//   · 绝对阈值（心轴最暗像素 < 160）能抓住"亮色低跨度渐变"（灰阶 200→250，无心形）
//   · 相对对比度（最亮 − 最暗 ≥ 30）能抓住"深色实心"（深玫红方块亮度 105，绝对阈值会放行）
//   曾经把绝对阈值**替换**成对比度 ⇒ 丢了前者那一类覆盖。真实产物两条都远在阈值之内
//   （最暗 92–102 < 160；对比度 151–163 ≥ 30），同时保留不会误伤。
const HEART_SHAPE = {
  opaqueFrac: [0.16, 0.38],
  bboxW: [0.52, 0.70],
  bboxH: [0.45, 0.64],
  edgeMidAllZero: true,
  maxAxisLum: 160,
  minAxisContrast: 30,
};
const BG_SHAPE = {
  opaqueFracMin: 0.85,
  maxAxisLum: 160,
  minAxisContrast: 30,
};
const FULLBLEED_SHAPE = {
  opaqueFracMin: 0.97,
  maxAxisLum: 160,
  minAxisContrast: 30,
};

/** 形状断言：把"这是一张心形图"变成可判定的事 */
function checkShape(label, shape, rule) {
  if (!shape) { check(`${label} 形状可判定`, false, '缺少形状指标'); return; }
  if (rule.opaqueFrac) {
    const [lo, hi] = rule.opaqueFrac;
    check(`${label} 不透明占比 ∈ [${lo}, ${hi}]`,
      shape.opaqueFrac >= lo && shape.opaqueFrac <= hi,
      `实际 ${shape.opaqueFrac.toFixed(3)}`);
  }
  if (rule.opaqueFracMin !== undefined) {
    check(`${label} 不透明占比 ≥ ${rule.opaqueFracMin}`,
      shape.opaqueFrac >= rule.opaqueFracMin,
      `实际 ${shape.opaqueFrac.toFixed(3)}`);
  }
  if (rule.bboxW) {
    const [lo, hi] = rule.bboxW;
    check(`${label} 不透明包围盒宽 ∈ [${lo}, ${hi}]`,
      shape.bboxW >= lo && shape.bboxW <= hi,
      `实际 ${shape.bboxW.toFixed(3)}`);
  }
  if (rule.bboxH) {
    const [lo, hi] = rule.bboxH;
    check(`${label} 不透明包围盒高 ∈ [${lo}, ${hi}]`,
      shape.bboxH >= lo && shape.bboxH <= hi,
      `实际 ${shape.bboxH.toFixed(3)}`);
  }
  if (rule.edgeMidAllZero) {
    check(`${label} 四条边中点都透明（心形不会碰到画布边缘）`,
      shape.edgeMid.every(v => v === 0),
      `实际 ${shape.edgeMid.join('/')}`);
  }
  if (rule.maxAxisLum !== undefined) {
    check(`${label} 心轴上有深色描边（最暗像素 < ${rule.maxAxisLum}）`,
      shape.minAxisLum < rule.maxAxisLum,
      `实际 ${Math.round(shape.minAxisLum)}`);
  }
  if (rule.minAxisContrast !== undefined) {
    // 相对对比度（亮部 − 暗部），不是绝对亮度阈值：
    // 绝对阈值在背景变深时会**静默失效**（深玫红实心方块亮度 105 < 160 ⇒ 旧规则放行）。
    check(`${label} 心轴上明暗对比 ≥ ${rule.minAxisContrast}（心体 + 深玫红描边都在）`,
      shape.axisContrast >= rule.minAxisContrast,
      `实际 ${Math.round(shape.axisContrast)}（最暗 ${Math.round(shape.minAxisLum)} / 最亮 ${Math.round(shape.maxAxisLum)}）`);
  }
}

// ── 5. Android legacy 图标 ──────────────────────────────────
console.log('\n== 5. Android legacy 图标：透明底 + 实心心形==');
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
    const label = `mipmap-${d.dir}/${name}`;
    if (!existsSync(f)) { check(`${label} 存在`, false, '文件缺失'); continue; }
    const s = pngSize(f);
    check(`${label} = ${d.legacy}×${d.legacy}`,
      s && s.width === d.legacy && s.height === d.legacy,
      s ? `实际 ${s.width}×${s.height}` : '不是合法 PNG');

    const r = pngInspect(f);
    if (r.error) { check(`${label} 可解码`, false, r.error); continue; }
    check(`${label} 四角透明（alpha=0）`,
      r.alpha.corners.every(v => v === 0), `实际 ${r.alpha.corners.join('/')}`);
    check(`${label} 心心实心（alpha=255）`,
      r.alpha.center === 255, `实际 ${r.alpha.center}（半透明玻璃心在小图上会发虚）`);
    checkShape(label, r.shape, HEART_SHAPE);
  }
}

// ── 6. PWA / apple-touch / maskable 图标 ───────────────────
console.log('\n== 6. PWA / apple-touch / maskable 图标==');
const WEB_ICONS = [
  // [文件, 边长, 形状规则, 说明]
  [join(ROOT, 'public', 'icons', 'icon-192.png'), 192, BG_SHAPE, 'PWA any（圆角方块，圆角外透明）'],
  [join(ROOT, 'public', 'icons', 'icon-512.png'), 512, BG_SHAPE, 'PWA any（圆角方块，圆角外透明）'],
  [join(ROOT, 'public', 'icons', 'icon-maskable-512.png'), 512, FULLBLEED_SHAPE, 'PWA maskable（平台要求满版不透明）'],
  [join(ROOT, 'public', 'icons', 'apple-touch-icon.png'), 180, FULLBLEED_SHAPE, 'apple-touch-icon（iOS 透明角会变黑底）'],
];
for (const [f, size, rule, desc] of WEB_ICONS) {
  const label = f.replace(ROOT + '/', '');
  if (!existsSync(f)) { check(`${label} 存在`, false, '文件缺失'); continue; }
  const s = pngSize(f);
  check(`${label} = ${size}×${size}`,
    s && s.width === size && s.height === size,
    s ? `实际 ${s.width}×${s.height}` : '不是合法 PNG');

  const r = pngInspect(f);
  if (r.error) { check(`${label} 可解码`, false, r.error); continue; }
  check(`${label} 中心不透明（alpha=255）`, r.alpha.center === 255, `实际 ${r.alpha.center}`);
  if (rule === BG_SHAPE) {
    check(`${label} 四角透明（${desc}）`, r.alpha.corners.every(v => v === 0), `实际 ${r.alpha.corners.join('/')}`);
  } else {
    check(`${label} 四角不透明（${desc}）`, r.alpha.corners.every(v => v === 255), `实际 ${r.alpha.corners.join('/')}`);
  }
  checkShape(label, r.shape, rule);
}

// ── 7. 启动图全套变体 ──────────────────────────────────────
console.log('\n== 7. 启动图全套变体（满版不透明 + 尺寸正确）==');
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
  const r = pngInspect(f);
  if (r.error) { check(`${label} 可解码`, false, r.error); continue; }
  check(`${label} 满版不透明`, r.alpha.corners.every(v => v === 255) && r.alpha.center === 255,
    `四角 ${r.alpha.corners.join('/')} · 中心 ${r.alpha.center}`);
  checkShape(label, r.shape, FULLBLEED_SHAPE);
}

// ── 8. manifest 与实际文件一致 ─────────────────────────────
console.log('\n== 8. manifest 引用的图标文件都存在==');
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
console.error('  修法：node scripts/generate-icon-assets.mjs（重新派生全部产物 + 更新 lock）');
process.exit(1);
