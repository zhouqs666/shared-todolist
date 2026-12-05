#!/usr/bin/env node
/**
 * `scripts/_lib-png.mjs` 的单元测试 —— 把"必须拒绝的格式"钉成用例。
 *
 * 为什么需要它（2026-12-04 独立审查抓出 R3 之后）：
 *   解码器是**像素守卫的底座**。它一旦"猜"出一个 alpha，
 *   上层所有断言（四角必须透明 / 中心必须实心）全部变成假绿。
 *   审查实测：截断的 PNG 被"缺的部分当 0"悄悄解出来，
 *   与合法图标给出**完全相同**的采样点 ⇒ 守卫全绿。
 *
 *   所以这里把「哪些输入必须抛错」写成用例，而不是靠"实现里写了 throw"来相信。
 *
 * 判据：**必须抛错**才算通过；能解出来就是失败。
 *
 * 用法：node scripts/test_png_lib.mjs
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alphaAt, alphaSamples, decodePng, inkComponents, shapeStats } from './_lib-png.mjs';
import { makePng } from './_lib-png-build.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = mkdtempSync(join(tmpdir(), 'png-lib-test-'));

let fail = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`  OK ${name}`);
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

/** 断言：解码这段字节必须抛错 */
function mustThrow(name, buf, expectMsg) {
  const f = join(TMP, `t-${name.replace(/[^\w]/g, '_')}.png`);
  writeFileSync(f, buf);
  try {
    decodePng(f);
    check(name, false, '**没有抛错** —— 解码器接受了这个本该拒绝的输入');
  } catch (err) {
    check(name, true);
    if (expectMsg) {
      check(`${name} —— 报错信息说人话`, err.message.includes(expectMsg),
        `实际：${err.message}`);
    }
  }
}

/** 断言：解码这段字节必须成功 */
function mustDecode(name, buf) {
  const f = join(TMP, `ok-${name.replace(/[^\w]/g, '_')}.png`);
  writeFileSync(f, buf);
  try {
    const img = decodePng(f);
    check(name, true);
    return img;
  } catch (err) {
    check(name, false, `本该能解码却抛了：${err.message}`);
    return null;
  }
}

// ── 1. 正常路径 ────────────────────────────────────────────
console.log('\n== 1. 正常解码==');
{
  const img = mustDecode('RGBA 图', makePng(8, 8, (x, y) => (x === 0 && y === 0) ? [255, 0, 0, 0] : [10, 20, 30, 255]));
  if (img) {
    check('尺寸读对了', img.width === 8 && img.height === 8, `实际 ${img.width}×${img.height}`);
    check('channels = 4', img.channels === 4);
    check('alphaAt 读到 0', alphaAt(img, 0, 0) === 0, `实际 ${alphaAt(img, 0, 0)}`);
    check('alphaAt 读到 255', alphaAt(img, 3, 3) === 255, `实际 ${alphaAt(img, 3, 3)}`);
    const s = alphaSamples(img);
    check('alphaSamples 四角 = 0/255/255/255', JSON.stringify(s.corners) === JSON.stringify([0, 255, 255, 255]),
      JSON.stringify(s.corners));
    check('shapeStats 不透明占比 = 63/64', Math.abs(shapeStats(img).opaqueFrac - 63 / 64) < 0.01);
  }
}

// RGB（无 alpha 通道）⇒ alpha 一律 255（满版不透明）
{
  const img = mustDecode('RGB 图（无 alpha 通道）', makePng(4, 4, () => [200, 100, 50], { colorType: 2 }));
  if (img) {
    check('RGB 图的 alphaSamples 中心 = 255', alphaSamples(img).center === 255);
    check('RGB 图的 shapeStats 不透明占比 = 1', Math.abs(shapeStats(img).opaqueFrac - 1) < 0.001);
  }
}

// 灰度 + alpha（colorType 4）⇒ alpha 在第 2 个通道
{
  const img = mustDecode('灰度+alpha 图', makePng(4, 4, () => [128, 77], { colorType: 4 }));
  if (img) {
    check('灰度+alpha 的 alphaAt 读到 77', alphaAt(img, 1, 1) === 77, `实际 ${alphaAt(img, 1, 1)}`);
  }
}

// ── 2. 必须拒绝的输入（fail-closed）─────────────────────────
console.log('\n== 2. 必须拒绝的输入（fail-closed）==');
{
  // 截断（文件尾被砍）⇒ inflate 自己就会报错，仍然是 fail-closed
  const full = makePng(16, 16, () => [1, 2, 3, 255]);
  mustThrow('截断的 PNG', full.subarray(0, full.length - 40));

  // 截断（IDAT 本身完整，但解压出来的行不够）⇒ 必须命中解码器**自己**的"数据不足"检查
  mustThrow('行数不足的 PNG', makePng(16, 16, () => [1, 2, 3, 255], { truncateRows: 5 }), '数据不足');

  // 位深 16
  mustThrow('16bit PNG', makePng(4, 4, () => [1000, 1000, 1000, 1000], { bitDepth: 16 }), '位深');

  // 隔行
  mustThrow('隔行 PNG', makePng(4, 4, () => [1, 2, 3, 255], { interlace: 1 }), '隔行');

  // 调色板（colorType 3）—— 本库不实现
  mustThrow('调色板 PNG', makePng(4, 4, () => [0], { colorType: 3 }), 'colorType');

  // tRNS 透明色块 —— 必须拒绝，否则 colorType 2 的图会被当成"完全不透明"
  mustThrow('带 tRNS 的 PNG',
    makePng(4, 4, () => [1, 2, 3], { colorType: 2, extraChunks: [['tRNS', Buffer.from([0, 2, 0, 0, 0])]] }),
    'tRNS');

  // 完全不是 PNG
  mustThrow('不是 PNG 的文件', Buffer.from('hello world, not a png at all'), 'PNG');

  // 只有签名，没有 IHDR
  mustThrow('只有 PNG 签名', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'IHDR');}

  // 缺 IEND（尾部被截断）
  {
    const full = makePng(8, 8, () => [1, 2, 3, 255]);
    const noIend = full.subarray(0, full.length - 12);   // 砍掉 IEND chunk
    mustThrow('缺 IEND 的 PNG', noIend, 'IEND');
  }

  // 尺寸非法（0×0）
  mustThrow('0×0 的 PNG', makePng(0, 0, () => [0]), '尺寸非法');

// ── 3. 仓库里的真实产物能被解码 ────────────────────────────
console.log('\n== 3. 仓库里的真实产物==');
{
  // legacy 图标（2026-12-05 第五版起 = 背景+前景**合成**的满幅不透明位图）
  const real = join(ROOT, 'android', 'app', 'src', 'main', 'res', 'mipmap-xxxhdpi', 'ic_launcher.png');
  const img = mustDecode('真实的 Android 图标', readFileSync(real));
  if (img) {
    const s = shapeStats(img);
    check('真实图标：中心 alpha = 255', alphaSamples(img).center === 255);
    check('真实图标：满幅不透明（不透明占比 ≥ 0.97）', s.opaqueFrac >= 0.97,
      `实际 ${s.opaqueFrac.toFixed(3)}`);
    check('真实图标：轴上明暗对比 ≥ 90（粉底 + 奶白字标都在）',
      s.axisContrast >= 90,
      `实际 ${Math.round(s.axisContrast)}（最暗 ${Math.round(s.minAxisLum)} / 最亮 ${Math.round(s.maxAxisLum)}）`);
  }

  // 自适应前景（奶白手写字标）—— 第五版起桌面图标真正用的是这一张
  const fg = join(ROOT, 'android', 'app', 'src', 'main', 'res', 'mipmap-xxxhdpi', 'ic_launcher_foreground.png');
  const fgImg = mustDecode('真实的 Android 自适应前景', readFileSync(fg));
  if (fgImg) {
    const s = shapeStats(fgImg);
    check('真实前景：四角透明（透明底）', alphaSamples(fgImg).corners.every(v => v === 0),
      `实际 ${alphaSamples(fgImg).corners.join('/')}`);
    check('真实前景：墨迹够亮（奶白，轴上最暗 ≥ 200）', s.minAxisLum >= 200,
      `实际 ${Math.round(s.minAxisLum)}`);
    check('真实前景：四个独立字形（连通块 ≥ 3）', inkComponents(fgImg) >= 3,
      `实际 ${inkComponents(fgImg)} 个连通块`);
  }
}

// ── 汇总 ───────────────────────────────────────────────────
rmSync(TMP, { recursive: true, force: true });
console.log(`\n${'='.repeat(48)}`);
if (fail === 0) {
  console.log('✓ PNG 解码库单元测试全部通过');
  process.exit(0);
}
console.error(`✗ PNG 解码库单元测试失败：${fail} 项`);
process.exit(1);
