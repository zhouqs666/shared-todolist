#!/usr/bin/env node
/**
 * 图标资源一致性检查（纯静态，秒级，不依赖任何依赖）
 *
 * 为什么要有这个文件（2026-12-04 换图标时引入）：
 *   图标的**源**是 `scripts/icon-source/*.svg`，**产物**是 24 个 PNG
 *   （Android legacy + adaptive 各密度、PWA 图标、apple-touch-icon、启动图）。
 *   两者靠 `node scripts/generate-icon-assets.mjs` 连接 —— 但那是**手动**步骤，
 *   人只会记得"我改了 SVG"，不会记得"重跑脚本"。一旦漏跑：
 *   · 桌面上的 App 图标还是旧的（用户看到的是旧壳的图标）
 *   · 更隐蔽的是**某个密度漏换了**：Android 会按屏幕密度挑资源，
 *     于是同一台手机在不同 DPI 的启动器上显示两个不同的图标
 *   · adaptive icon 的前景/背景写反了 ⇒ 图标变成"底色盖住图案"
 *
 *   这些都不报错、不崩溃，只表现为"某个地方图标不对劲"，靠人眼看非常难查全。
 *   所以把"源 ↔ 产物"的契约变成机器判定。
 *
 * 检查项：
 *   1. 5 个 SVG 源都在
 *   2. 24 个 PNG 产物都在，且尺寸与密度表一致
 *   3. adaptive 的前景 / 背景是**两个不同**的文件（写反 = 图案被盖住）
 *   4. adaptive icon 的 xml 指向 @mipmap/ic_launcher_background（不是 @color —— 旧的纯色底）
 *   5. 旧的死资源（values/ic_launcher_background.xml）没有被带回来
 *
 * 运行：node scripts/check-icon-assets.mjs
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RES = join(ROOT, 'android', 'app', 'src', 'main', 'res');

let fail = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`  OK ${name}`);
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

function pngSize(file) {
  try {
    const buf = readFileSync(file);
    if (buf.length < 24) return null;
    if (buf.readUInt32BE(0) !== 0x89504e47) return null;   // PNG 签名
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  } catch { return null; }
}

// ── 1. SVG 源 ──────────────────────────────────────────────
console.log('\n== 1. 图标源（scripts/icon-source/）==');
const SOURCES = [
  'app-icon.svg', 'app-icon-square.svg', 'app-icon-round.svg',
  'app-icon-foreground.svg', 'app-icon-background.svg',
];
for (const s of SOURCES) {
  check(`源存在：${s}`, existsSync(join(ROOT, 'scripts', 'icon-source', s)));
}

// ── 2. PNG 产物与尺寸 ──────────────────────────────────────
console.log('\n== 2. PNG 产物齐全且尺寸正确==');
const DENSITIES = [
  { dir: 'mdpi', legacy: 48, adaptive: 108 },
  { dir: 'hdpi', legacy: 72, adaptive: 162 },
  { dir: 'xhdpi', legacy: 96, adaptive: 216 },
  { dir: 'xxhdpi', legacy: 144, adaptive: 324 },
  { dir: 'xxxhdpi', legacy: 192, adaptive: 432 },
];
for (const d of DENSITIES) {
  const dir = join(RES, `mipmap-${d.dir}`);
  const expect = [
    ['ic_launcher.png', d.legacy],
    ['ic_launcher_round.png', d.legacy],
    ['ic_launcher_foreground.png', d.adaptive],
    ['ic_launcher_background.png', d.adaptive],
  ];
  for (const [name, size] of expect) {
    const f = join(dir, name);
    const ok = existsSync(f);
    if (!ok) { check(`${d.dir}/${name} 存在`, false, '文件缺失'); continue; }
    const s = pngSize(f);
    check(`${d.dir}/${name} = ${size}×${size}`,
      s && s.width === size && s.height === size,
      s ? `实际 ${s.width}×${s.height}` : '不是合法 PNG');
  }
}

// PWA 与启动图
const WEB_ICONS = [
  [join(ROOT, 'public', 'icons', 'icon-192.png'), 192],
  [join(ROOT, 'public', 'icons', 'icon-512.png'), 512],
  [join(ROOT, 'public', 'icons', 'apple-touch-icon.png'), 180],
  [join(RES, 'drawable', 'splash.png'), 640],
];
for (const [f, size] of WEB_ICONS) {
  const label = f.replace(ROOT + '/', '');
  if (!existsSync(f)) { check(`${label} 存在`, false, '文件缺失'); continue; }
  const s = pngSize(f);
  check(`${label} = ${size}×${size}`,
    s && s.width === size && s.height === size,
    s ? `实际 ${s.width}×${s.height}` : '不是合法 PNG');
}

// ── 3. adaptive 前景/背景不是同一个文件 ────────────────────
console.log('\n== 3. adaptive 前景 / 背景必须是两个不同的文件==');
for (const d of DENSITIES) {
  const fg = join(RES, `mipmap-${d.dir}`, 'ic_launcher_foreground.png');
  const bg = join(RES, `mipmap-${d.dir}`, 'ic_launcher_background.png');
  if (!existsSync(fg) || !existsSync(bg)) continue;
  const fgBuf = readFileSync(fg);
  const bgBuf = readFileSync(bg);
  check(`${d.dir}: 前景 ≠ 背景（写反 = 图案被底色盖住）`,
    !fgBuf.equals(bgBuf),
    '两个文件内容完全相同');
}

// ── 4. adaptive icon 的 xml 指向新的背景资源 ───────────────
console.log('\n== 4. adaptive icon xml 指向 @mipmap/ic_launcher_background==');
for (const name of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  const f = join(RES, 'mipmap-anydpi-v26', name);
  if (!existsSync(f)) { check(`${name} 存在`, false); continue; }
  const xml = readFileSync(f, 'utf8');
  check(`${name} 的 background 指向 @mipmap/ic_launcher_background`,
    /<background[^>]*android:drawable="@mipmap\/ic_launcher_background"/.test(xml),
    '仍指向旧的 @color/ic_launcher_background');
  check(`${name} 的 foreground 指向 @mipmap/ic_launcher_foreground`,
    /<foreground[^>]*android:drawable="@mipmap\/ic_launcher_foreground"/.test(xml));
}

// ── 5. 旧死资源没有复活 ────────────────────────────────────
console.log('\n== 5. 旧的纯色背景资源没有被带回来==');
check('values/ic_launcher_background.xml 不存在（旧的 @color 底）',
  !existsSync(join(RES, 'values', 'ic_launcher_background.xml')));
check('drawable/ic_launcher_background.xml 不存在（旧的矢量底）',
  !existsSync(join(RES, 'drawable', 'ic_launcher_background.xml')));

// ── 汇总 ───────────────────────────────────────────────────
console.log(`\n${'='.repeat(48)}`);
if (fail === 0) {
  console.log('✓ 图标资源一致性检查全部通过');
  process.exit(0);
}
console.error(`✗ 图标资源一致性检查失败：${fail} 项`);
console.error('  修法：node scripts/generate-icon-assets.mjs（重新派生全部 PNG 产物）');
process.exit(1);
