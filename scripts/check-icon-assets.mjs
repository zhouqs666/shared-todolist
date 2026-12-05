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
 *   1. 四个图标源都在、**目录里没有多出来的源**、**心形路径四源一致**、
 *      **两个 tile 源的心形图层逐字相同**、**每个源的渐变引用都在本文件内定义**
 *      （悬空 url(#x) 会渲染成黑块）；favicon 产物与它的源逐字相同
 *   2. **lock 文件**（icon-assets.lock.json）里的源 hash 与产物 hash 都与磁盘一致
 *      —— 这是"改了源有没有重跑"的唯一判据（见下）
 *   3. icon-source 目录里没有多出来的图标源
 *   4. **自适应图标定义存在，且背景层是全透明**
 *      （桌面图标外圈那个白圈的根因，见下）
 *   5. Android adaptive 前景：尺寸对、**四角 alpha=0**、**中心 alpha=255**、
 *      **最远墨迹落在 66dp 安全圆内**、形状是心形
 *   6. Android legacy 图标：尺寸对、透明底、实心、形状是心形
 *   7. PWA / apple-touch / maskable 图标：尺寸对、不透明、形状是心形
 *   8. 启动图全套变体：尺寸对、**满版不透明**（透明角会露出黑块）、形状是心形
 *   9. manifest 引用的图标文件都存在，且 maskable 指向满版方块
 *
 * ⚠️ **白圈的根因（2026-12-04 事故 → 2026-12-05 修正）**：
 *   业主在真机看到「白圈 + 桃心」，那层白圈**不是我们画的** ——
 *   那是 Android 8.0+ 给「传统图标(legacy)」自动套的固定白底。
 *   2026-12-04 那版把自适应图标整个删掉（想"只要心"）⇒ 退回 legacy ⇒ 白圈出现。
 *   ⇒ 唯一能去掉外圈的办法：**adaptive 存在 + 背景层全透明**（启动器只裁形状、不加底色）。
 *   这条断言就是为了防止有人再把 adaptive 删掉、或把背景层改回有颜色。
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
 *   ③ **几何硬约束也要机器判定**（2026-12-05 新增）：
 *      自适应前景的心超出 66dp 安全圆 ⇒ 被启动器圆形遮罩裁掉一截，
 *      而"被裁掉一截"在缩略图上几乎看不出来 ⇒ 用 maxRadiusFrac 判定。
 *
 * 运行：node scripts/check-icon-assets.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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

// 心形图层（<g id="heartFill">…</g>）必须在**两个 tile 源**之间逐字相同：
// opaque（圆角方块）与 square（满版方形）是同一套设计、只是底不同 ——
// 各写一遍心形，迟早有人只改一个 ⇒ 同一个 App 在不同平台长得不一样。
//
// ⚠️ 2026-12-05 起**主源 app-icon.svg 的心体与 tile 源刻意不同**：
//   主源 = 柔光 3D 粉心（桌面浮在壁纸上，要体积感）；
//   tile 源 = 奶白实心心（网页图标要小尺寸下的最高辨识度）。
//   所以"三个主源心体逐字相同"这条老断言改成"两个 tile 源逐字相同"+
//   "心形路径四源逐字一致"（下面那条）——形状永远一致，质感按场景各自最优。
const heartBlocks = SOURCES.map(s => {
  const f = join(ROOT, 'scripts', 'icon-source', s);
  if (!existsSync(f)) return null;
  const svg = stripComments(readFileSync(f, 'utf8'));
  const m = svg.match(/<g id="heartFill">[\s\S]*?\n {4}<\/g>/);
  return m ? m[0] : null;
});
for (let i = 0; i < SOURCES.length; i++) {
  check(`${SOURCES[i]} 含心形图层`, !!heartBlocks[i], '找不到 <g id="heartFill"> 块');
}
const opaqueIdx = SOURCES.indexOf('app-icon-opaque.svg');
const squareIdx = SOURCES.indexOf('app-icon-square.svg');
if (heartBlocks[opaqueIdx] && heartBlocks[squareIdx]) {
  check('两个 tile 源的心形图层逐字相同（圆角方块 vs 满版方形）',
    heartBlocks[opaqueIdx] === heartBlocks[squareIdx],
    '心形图层在 opaque 与 square 之间不一致（改一个忘了改另一个）');
}

// 每个源里心体填充引用的渐变**必须在该源自己的 <defs> 里定义**：
// 悬空引用（url(#clay) 但 defs 里没有 clay）会渲染成黑色/空白 ——
// 这是复制粘贴图标源时最容易犯、也最难用眼睛发现的错。
for (const s of ALL_SOURCES) {
  const f = join(ROOT, 'scripts', 'icon-source', s);
  if (!existsSync(f)) continue;
  const svg = stripComments(readFileSync(f, 'utf8'));
  const refs = [...svg.matchAll(/fill="url\(#([^)]+)\)"/g)].map(m => m[1]);
  const defined = new Set([...svg.matchAll(/<(?:linear|radial)Gradient[^>]*id="([^"]+)"/g)].map(m => m[1]));
  const missing = [...new Set(refs)].filter(id => !defined.has(id));
  check(`${s} 的渐变引用都在本文件内定义（悬空引用会渲染成黑块）`,
    missing.length === 0, `未定义：${missing.join('/')}`);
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

// ── 3. 图标源目录里没有多出来的源 ──────────────────────────
console.log('\n== 3. icon-source 目录里只有这 4 个源==');
{
  const dir = join(ROOT, 'scripts', 'icon-source');
  const extra = readdirSync(dir).filter(n => n.endsWith('.svg') && !ALL_SOURCES.includes(n));
  check('没有多余的图标源（多一个源就多一处会漂移的地方）',
    extra.length === 0, `多出来：${extra.join('/')}`);
}

// ── 4. 自适应图标定义：必须在，且背景层必须全透明 ──────────
console.log('\n== 4. adaptive icon 定义存在，且背景层全透明==');
//
// ⚠️ 2026-12-05 改回 adaptive 的原因（**不要再去删它**）：
//   桌面图标上那层**白色圆圈不是我们画的** —— 是 Android 8.0+ 给「传统图标(legacy)」
//   自动套的固定白底。2026-12-04 那版把 adaptive 定义整个删掉 ⇒ 退回 legacy ⇒ 白圈出现。
//   ⇒ 唯一能去掉外圈的办法：adaptive 存在 + **背景层全透明**（启动器只裁形状、不加底色）。
const ADAPTIVE_XML = ['ic_launcher.xml', 'ic_launcher_round.xml'];

/**
 * 判断一个颜色字面量是不是**全透明**（AA = 00）。
 *
 * ⚠️ **fail-closed**：认不出来的一律判"不透明"。
 *   这条判据守的是"外圈"的来源 —— 宁可误报（红）也不能放过一个不透明底。
 */
function isTransparentColor(value) {
  const v = String(value || '').trim();
  if (/^transparent$/i.test(v)) return true;
  if (/^#[0-9a-fA-F]{8}$/.test(v)) return v.slice(1, 3) === '00';  // #AARRGGBB，AA 必须 00
  return false;   // #RRGGBB / #RGB / 名字 / 渐变 / 认不出来 ⇒ 都不算透明
}

/**
 * 解析 `@color/xxx`（本仓库自己的颜色）→ 该颜色的值；找不到返回 null。
 */
function resolveLocalColor(name) {
  const valuesDir = join(RES, 'values');
  if (!existsSync(valuesDir)) return null;
  for (const file of readdirSync(valuesDir)) {
    if (!file.endsWith('.xml')) continue;
    const body = stripComments(readFileSync(join(valuesDir, file), 'utf8'));
    const m = body.match(new RegExp(`<color\\s+name="${name}"[^>]*>([^<]*)</color>`));
    if (m) return m[1].trim();
  }
  return null;
}

/**
 * 解析 `@drawable/xxx` → 该 drawable 里**每一个** `<solid android:color>` 的值。
 *
 * ⚠️ 只认 `<solid>`：渐变/位图/矢量背景的透明度无法用文本判定 ⇒ 一律判"不透明"。
 * ⚠️ 只要有**一个** solid 不是全透明 ⇒ 整层判不透明（不做"整体出现一次 transparent"那种宽松匹配）。
 */
function resolveDrawableColors(name) {
  const file = join(RES, 'drawable', name + '.xml');
  if (!existsSync(file)) return null;
  const body = stripComments(readFileSync(file, 'utf8'));
  const solids = [...body.matchAll(/<solid[^>]*android:color="([^"]+)"/g)].map(m => m[1]);
  if (!solids.length) return [];   // 没有 solid ⇒ 无法证明透明 ⇒ 交给调用方判红
  return solids;
}

for (const name of ADAPTIVE_XML) {
  const f = join(RES, 'mipmap-anydpi-v26', name);
  if (!existsSync(f)) { check(`mipmap-anydpi-v26/${name} 存在`, false, '文件缺失 —— 退回 legacy ⇒ 桌面图标会套系统白圈'); continue; }
  check(`mipmap-anydpi-v26/${name} 存在`, true);

  // ⚠️ **必须去注释**（2026-12-05 独立审查 Y-1）：XML 注释里放一条假的
  //    `<background android:drawable="@android:color/transparent" />`，
  //    而真实 background 指向不透明色 ⇒ 不去注释的正则会先命中注释里的假值 ⇒ **守卫假绿**。
  //    （同一个坑在 SVG 心形路径上已经踩过一次，见 stripComments 的注释。）
  const xml = stripComments(readFileSync(f, 'utf8'));

  // 根标签必须是 <adaptive-icon>：写错了 aapt **照样编译通过**（实测 aapt2 compile/link EXIT=0），
  // 但设备上启动器找不到 adaptive 图标 ⇒ 退回 legacy ⇒ 白圈回来（Y-3）。
  const rootTag = (xml.match(/<([a-zA-Z][\w.-]*)\b/) || [])[1];
  check(`${name} 根标签是 <adaptive-icon>`,
    rootTag === 'adaptive-icon',
    rootTag ? `实际是 <${rootTag}>` : '找不到根标签');

  // background / foreground 各恰好一个（多一个也会让 aapt 行为变得不可预期）
  const bgCount = (xml.match(/<background\b/g) || []).length;
  const fgCount = (xml.match(/<foreground\b/g) || []).length;
  check(`${name} 恰好一个 <background> 与一个 <foreground>`,
    bgCount === 1 && fgCount === 1,
    `background ${bgCount} 个 · foreground ${fgCount} 个`);

  const fg = xml.match(/<foreground[^>]*android:drawable="([^"]+)"/);
  check(`${name} 指向自适应前景 @mipmap/ic_launcher_foreground`,
    !!fg && fg[1] === '@mipmap/ic_launcher_foreground',
    fg ? `实际指向 ${fg[1]}` : '没有 <foreground> 元素');

  // 背景层必须透明（fail-closed：只放行能**证明**透明的情形）
  const bg = xml.match(/<background[^>]*android:drawable="([^"]+)"/);
  let bgOk = false;
  let bgWhy = '没有 <background> 元素';
  if (bg) {
    const ref = bg[1];
    if (/^@(?:android:)?color\/transparent$/.test(ref)) {
      bgOk = true;
    } else if (/^@color\/(.+)$/.test(ref)) {
      const local = /^color\/transparent$/.test(ref.slice(7)) ? 'transparent' : resolveLocalColor(ref.slice(7));
      bgOk = local !== null && isTransparentColor(local);
      bgWhy = local === null ? `引用的颜色 ${ref} 找不到` : `引用的颜色是 ${local}`;
    } else if (/^@drawable\/(.+)$/.test(ref)) {
      const solids = resolveDrawableColors(ref.slice(9));
      if (solids === null) bgWhy = `引用的 drawable 不存在：${ref}`;
      else if (!solids.length) bgWhy = `引用的 drawable 里没有 <solid>，无法证明透明：${ref}`;
      else {
        const bad = solids.filter(v => !isTransparentColor(v));
        bgOk = bad.length === 0;
        bgWhy = bad.length ? `drawable 里有不透明色：${bad.join('/')}` : '';
      }
    } else {
      bgWhy = `背景层指向了 ${ref}（无法证明透明）`;
    }
  }
  check(`${name} 背景层是全透明（这一层就是"外圈"的来源）`, bgOk, bgWhy);
}

// 旧的矢量/颜色底仍然不许存在（它们是上一版"粉色圆底"的残留）
check('drawable/ic_launcher_background.xml 不存在（旧的矢量底）',
  !existsSync(join(RES, 'drawable', 'ic_launcher_background.xml')));
check('values/ic_launcher_background.xml 不存在（旧的 @color 底）',
  !existsSync(join(RES, 'values', 'ic_launcher_background.xml')));
check('drawable-v24/ic_launcher_foreground.xml 不存在（孤儿矢量）',
  !existsSync(join(RES, 'drawable-v24', 'ic_launcher_foreground.xml')));

// ── 形状断言的判定阈值 ─────────────────────────────────────
// 实测基准（**2026-12-05 第四版图标**的真实产物上量出来的，不是估的；
// 五个密度**逐个**量过 —— 不同密度的抗锯齿会让最暗/对比值有 ±15 的浮动，
// 只看两个密度就写基准会让人把正常波动当成异常）：
//   adaptive 前景（108dp 画布）：
//     不透明占比 0.161–0.162，包围盒宽 0.481、高 0.472–0.475，四条边中点 alpha 全 0，
//     最远墨迹 29.6–29.9dp，心轴最暗 77–101、最亮 172–173、对比 72–96
//   legacy 图标（48dp 画布）：
//     不透明占比 0.213，包围盒宽 0.542–0.563、高 0.53–0.55，四条边中点 alpha 全 0，
//     最远墨迹 15.1–15.3dp，心轴最暗 81–106、最亮 173、对比 66–90
//   PWA any（圆角方块）：不透明占比 0.957，心轴最暗 122、最亮 250、对比 128
//   满版方块 / 启动图：不透明占比 1.0，心轴最暗 105–122、对比 128–132
//
// 对照组（要能被判红）：
//   粉色实心圆（业主投诉的那个）：不透明占比 ≈ 0.60 ⇒ 超出心形区间
//   裸心（用错源）：不透明占比 ≈ 0.16，但 PWA any 要求 ≥ 0.85 ⇒ 红
//   纯粉方块（删了 viewBox）：不透明占比 1.0 达标，但心轴上只有背景亮度 ⇒ 红
//   心画太大（超出安全圆）：最远墨迹 > 33dp ⇒ **只有新的安全圆断言能抓住**
//     （上一版没这项指标，手绘的心画到 34.1dp 也测不出来，启动器会裁掉一截）
//
// ⚠️ **两条规则都要留，不能二选一**（复核实测）：
//   · 绝对阈值（心轴最暗像素 < 160）能抓住"亮色低跨度渐变"（灰阶 200→250，无心形）
//   · 相对对比度（最亮 − 最暗 ≥ 30）能抓住"深色实心"（深玫红方块亮度 105，绝对阈值会放行）
//   曾经把绝对阈值**替换**成对比度 ⇒ 丢了前者那一类覆盖。真实产物两条都远在阈值之内
//   （最暗 77–106 < 160；对比 66–96 ≥ 30），同时保留不会误伤。
const HEART_SHAPE = {
  opaqueFrac: [0.12, 0.30],
  edgeMidAllZero: true,
  maxAxisLum: 160,
  minAxisContrast: 30,
};
// adaptive 前景：心必须完整落在 66dp 安全圆（半径 33dp）内 —— 108dp 画布
const FOREGROUND_SHAPE = {
  ...HEART_SHAPE,
  bboxW: [0.42, 0.56],
  bboxH: [0.41, 0.55],
  maxRadiusFrac: 33 / 108,   // 0.3056
};
// legacy 图标：整幅画布可见，取景窗口收窄 ⇒ 占比比前景大
const LEGACY_SHAPE = {
  ...HEART_SHAPE,
  bboxW: [0.48, 0.62],
  bboxH: [0.47, 0.60],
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
    check(`${label} 心轴上有足够暗的像素（最暗 < ${rule.maxAxisLum}）`,
      shape.minAxisLum < rule.maxAxisLum,
      `实际 ${Math.round(shape.minAxisLum)}`);
  }
  if (rule.maxRadiusFrac !== undefined) {
    // 安全圆断言：自适应前景的最远墨迹必须落在 66dp 安全圆（半径 33dp / 画布 108dp）内。
    // 这条是**几何硬约束** —— 超了会被启动器的圆形遮罩裁掉一截，肉眼很难发现。
    check(`${label} 最远墨迹在安全圆内（≤ ${(rule.maxRadiusFrac * 108).toFixed(1)}dp / 画布）`,
      shape.maxRadiusFrac <= rule.maxRadiusFrac,
      `实际 ${(shape.maxRadiusFrac * 108).toFixed(1)}dp`);
  }
  if (rule.minAxisContrast !== undefined) {
    // 相对对比度（亮部 − 暗部），不是绝对亮度阈值：
    // 绝对阈值在背景变深时会**静默失效**（深玫红实心方块亮度 105 < 160 ⇒ 旧规则放行）。
    check(`${label} 心轴上明暗对比 ≥ ${rule.minAxisContrast}（心体渐变有明暗层次）`,
      shape.axisContrast >= rule.minAxisContrast,
      `实际 ${Math.round(shape.axisContrast)}（最暗 ${Math.round(shape.minAxisLum)} / 最亮 ${Math.round(shape.maxAxisLum)}）`);
  }
}

// ── 5. Android adaptive 前景（桌面图标真正用的那张）────────
console.log('\n== 5. Android adaptive 前景：心在安全圆内 + 透明底==');
const ADAPTIVE_DENSITIES = [
  { dir: 'mdpi', px: 108 },
  { dir: 'hdpi', px: 162 },
  { dir: 'xhdpi', px: 216 },
  { dir: 'xxhdpi', px: 324 },
  { dir: 'xxxhdpi', px: 432 },
];
for (const d of ADAPTIVE_DENSITIES) {
  const f = join(RES, `mipmap-${d.dir}`, 'ic_launcher_foreground.png');
  const label = `mipmap-${d.dir}/ic_launcher_foreground.png`;
  if (!existsSync(f)) { check(`${label} 存在`, false, '文件缺失'); continue; }
  const s = pngSize(f);
  check(`${label} = ${d.px}×${d.px}`,
    s && s.width === d.px && s.height === d.px,
    s ? `实际 ${s.width}×${s.height}` : '不是合法 PNG');

  const r = pngInspect(f);
  if (r.error) { check(`${label} 可解码`, false, r.error); continue; }
  check(`${label} 四角透明（alpha=0）`,
    r.alpha.corners.every(v => v === 0), `实际 ${r.alpha.corners.join('/')}`);
  check(`${label} 心心实心（alpha=255）`,
    r.alpha.center === 255, `实际 ${r.alpha.center}`);
  checkShape(label, r.shape, FOREGROUND_SHAPE);
}

// ── 6. Android legacy 图标 ──────────────────────────────────
console.log('\n== 6. Android legacy 图标：透明底 + 实心心形==');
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
    checkShape(label, r.shape, LEGACY_SHAPE);
  }
}

// ── 7. PWA / apple-touch / maskable 图标 ───────────────────
console.log('\n== 7. PWA / apple-touch / maskable 图标==');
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

// ── 8. 启动图全套变体 ──────────────────────────────────────
console.log('\n== 8. 启动图全套变体（满版不透明 + 尺寸正确）==');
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

// ── 9. manifest 与实际文件一致 ─────────────────────────────
console.log('\n== 9. manifest 引用的图标文件都存在==');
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
