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
 *   1. 六个图标源都在、**目录里没有多出来的源**、**心形路径五源一致**、
 *      **两个 tile 源的心形图层逐字相同**、**每个源的渐变引用都在本文件内定义**
 *      （悬空 url(#x) 会渲染成黑块）；favicon 产物与它的源逐字相同
 *   2. **lock 文件**（icon-assets.lock.json）里的源 hash 与产物 hash 都与磁盘一致
 *      —— 这是"改了源有没有重跑"的唯一判据（见下）
 *   3. icon-source 目录里没有多出来的图标源
 *   4. **自适应图标定义存在，且背景层指向满幅不透明的位图**
 *      （桌面图标外圈那块黑的根因，见下）
 *   5. Android adaptive 背景层：五个密度尺寸对、**四角 alpha=255**、**不透明占比 ≥ 0.97**
 *   6. Android adaptive 前景（奶白手写字标 l♥ve）：尺寸对、**四角 alpha=0**、
 *      **字标居中**、**最远墨迹落在 66dp 安全圆内**、**墨迹够亮**、**连通块 ≥ 3**
 *   7. Android legacy 图标（背景+前景合成）：尺寸对、**满幅不透明**、**轴上明暗对比 ≥ 90**
 *   8. PWA / apple-touch / maskable 图标：尺寸对、不透明、形状是心形
 *   9. 启动图全套变体：尺寸对、**满版不透明**（透明角会露出黑块）、形状是心形
 *  10. manifest 引用的图标文件都存在，且 maskable 指向满版方块
 *
 * ⚠️ **黑圆盘的根因（2026-12-05 事故 → 第五版修正）**：
 *   业主在真机看到桌面图标是「纯黑圆盘 + 看不见的字」，那层黑**不是我们画的** ——
 *   Android 8.0 的 `AdaptiveIconDrawable.draw()` 会**先把整块画布 `drawColor(Color.BLACK)`
 *   铺成不透明黑**，再画背景层与前景层。背景层写"透明色" = 在黑底上画透明色
 *   = 什么都没画 ⇒ **黑底原样露出**，再被启动器遮罩裁成图标形状。
 *   ⇒ **自适应图标的背景层在原理上不可能是透明的**。
 *   ⇒ 桌面图标的设计从「透明底 + 一颗心」改成「**不透明粉底 + 奶白字标 l♥ve**」。
 *
 * ⚠️ **这条教训比规则本身更重要**：
 *   第四版守卫断言的是"背景层必须透明"—— 它**忠实地检查了 XML 的正确性**，
 *   却把一条**在真机上产出黑圆盘**的规则固化成了铁律（独立审查当时只查 XML、
 *   没查平台渲染，漏掉了）。⇒ **守卫要断言"平台最终会画出什么"，
 *   不是"我们声明了什么"。** 本文件第 4/5 节现在逐密度查背景位图的**像素**，
 *   就是这条教训的落地。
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
 *      自适应前景的字标超出 66dp 安全圆 ⇒ 被启动器圆形遮罩裁掉一截，
 *      而"被裁掉一截"在缩略图上几乎看不出来 ⇒ 用 maxRadiusFrac 判定。
 *
 *   ④ **"是一张字标"也要机器判定**（2026-12-05 第五版新增）：
 *      "够亮、在安全圆内、不透明占比达标"都能被**一坨白色实心方块**满足
 *      ⇒ 用**墨迹连通块数 ≥ 3**（l / 心 / v / e 四个互不相连的字形）判定。
 *
 * 运行：node scripts/check-icon-assets.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alphaSamples, decodePng, shapeStats, inkComponents } from './_lib-png.mjs';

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
    return {
      img,
      alpha: alphaSamples(img),
      shape: { ...shapeStats(img), components: inkComponents(img) },
    };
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
// 五个源（+ favicon = 六个）：
//   app-icon.svg        = 桌面自适应**前景**（奶白手写字标 l♥ve，透明底）
//   app-icon-bg.svg     = 桌面自适应**背景**（满幅不透明粉底）
//   app-icon-heart.svg  = 透明底心形（**启动图**专用；桌面图标已改成字标）
//   app-icon-opaque.svg = PWA any（圆角方块 + 奶白心）
//   app-icon-square.svg = maskable / apple-touch（满版方形 + 奶白心）
const SOURCES = [
  'app-icon.svg', 'app-icon-bg.svg', 'app-icon-heart.svg',
  'app-icon-opaque.svg', 'app-icon-square.svg',
];
const FAVICON_SOURCE = 'app-icon-favicon.svg';
// 没有心形的源（纯底色）—— 不参与"心形路径逐字一致"那条断言
const NO_HEART_SOURCES = ['app-icon-bg.svg'];
// favicon 是**第六个**源：浏览器标签页图标（16–32px）用的是简化版（粉底 + 实心奶白心，
// 描边/斜面/高光在这个尺寸下全是噪点），所以它的图层块与其它几个**故意不同** ——
// 但心形路径必须仍是同一条。
const ALL_SOURCES = [...SOURCES, FAVICON_SOURCE];
for (const s of ALL_SOURCES) {
  check(`源存在：${s}`, existsSync(join(ROOT, 'scripts', 'icon-source', s)));
}

// 心形路径（<path id="heart" d="...">）必须**五个**含心形的源全部一致 ——
// 同一个 App 不能在桌面上是一颗心、在标签页上另一颗。
const HEART_SOURCES = ALL_SOURCES.filter(s => !NO_HEART_SOURCES.includes(s));
//
// ⚠️ **比"全部候选"而不是"第一个匹配"**（2026-12-05 第五版，独立审查 M9b 实测）：
//   旧写法取**第一个** `<path id="heart">` 匹配。万一哪天 `stripComments` 坏了
//   （或者有人加了新的注释剥离方式），**注释里的假心形路径会先被命中** ——
//   而那条假路径在所有源里都一样 ⇒ "各源一致"这条断言**恒真** ⇒ 守卫假绿。
//   实测：把 stripComments 改成 no-op 后，旧写法下 5 个源全部匹配到假路径，
//   即使其中一个源的真实心形被改过，断言照样通过。
//   ⇒ 现在收集**每个源里出现的所有心形路径**（去重成集合）再比对集合：
//     · 正常情况：每个源 = {唯一一条真实路径} ⇒ 集合相同 ⇒ 绿
//     · stripComments 坏掉：每个源 = {假路径, 真实路径}；
//       只要有一个源的真实路径不同 ⇒ 集合不同 ⇒ **红** ✓
//     · 真实路径被改：集合不同 ⇒ **红** ✓
const heartPathSets = HEART_SOURCES.map(s => {
  const f = join(ROOT, 'scripts', 'icon-source', s);
  if (!existsSync(f)) return null;
  const svg = stripComments(readFileSync(f, 'utf8'));
  const all = [...svg.matchAll(/<path id="heart" d="([^"]+)"/g)].map(m => m[1]);
  return all.length ? [...new Set(all)] : null;
});
for (let i = 0; i < HEART_SOURCES.length; i++) {
  check(`${HEART_SOURCES[i]} 含心形路径 id="heart"`, !!heartPathSets[i] && heartPathSets[i].length > 0,
    '找不到 <path id="heart" d="...">');
}
if (heartPathSets.every(Boolean)) {
  const same = heartPathSets.every(set =>
    set.length === heartPathSets[0].length && set.every(v => heartPathSets[0].includes(v)));
  check('各源的心形路径逐字一致', same,
    '心形路径在源文件之间不一致（逐源候选：' +
    HEART_SOURCES.map((s, i) => `${s}=${heartPathSets[i].length}条`).join(' / ') + '）');
}

// 心形图层（<g id="heartFill">…</g>）必须在**两个 tile 源**之间逐字相同：
// opaque（圆角方块）与 square（满版方形）是同一套设计、只是底不同 ——
// 各写一遍心形，迟早有人只改一个 ⇒ 同一个 App 在不同平台长得不一样。
//
// ⚠️ 2026-12-05 起**主源 app-icon.svg 的心体与 tile 源刻意不同**：
//   主源 = 桌面自适应前景那一颗心（现在是字标里的字母 o）；
//   tile 源 = 奶白实心心（网页图标要小尺寸下的最高辨识度）。
//   所以"多个主源心体逐字相同"这条老断言改成"两个 tile 源逐字相同"+
//   "心形路径四源逐字一致"（下面那条）——形状永远一致，质感按场景各自最优。
const TILE_SOURCES = ['app-icon-opaque.svg', 'app-icon-square.svg'];
// ⚠️ 同上：收集**全部** heartFill 块（去重成集合）再比对 ——
//   取"第一个匹配"的话，注释里的假块会先被命中（stripComments 坏了就恒真）。
const heartBlockSets = TILE_SOURCES.map(s => {
  const f = join(ROOT, 'scripts', 'icon-source', s);
  if (!existsSync(f)) return null;
  const svg = stripComments(readFileSync(f, 'utf8'));
  const all = [...svg.matchAll(/<g id="heartFill">[\s\S]*?\n {4}<\/g>/g)].map(m => m[0]);
  return all.length ? [...new Set(all)] : null;
});
for (let i = 0; i < TILE_SOURCES.length; i++) {
  check(`${TILE_SOURCES[i]} 含心形图层`, !!heartBlockSets[i] && heartBlockSets[i].length > 0,
    '找不到 <g id="heartFill"> 块');
}
const opaqueIdx = TILE_SOURCES.indexOf('app-icon-opaque.svg');
const squareIdx = TILE_SOURCES.indexOf('app-icon-square.svg');
if (heartBlockSets[opaqueIdx] && heartBlockSets[squareIdx]) {
  const same = heartBlockSets[opaqueIdx].length === heartBlockSets[squareIdx].length
    && heartBlockSets[opaqueIdx].every(v => heartBlockSets[squareIdx].includes(v));
  check('两个 tile 源的心形图层逐字相同（圆角方块 vs 满版方形）', same,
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
      word: 'app-icon.svg', bg: 'app-icon-bg.svg', heart: 'app-icon-heart.svg',
      opaque: 'app-icon-opaque.svg', square: 'app-icon-square.svg', favicon: FAVICON_SOURCE,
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
console.log('\n== 3. icon-source 目录里只有这 6 个源==');
{
  const dir = join(ROOT, 'scripts', 'icon-source');
  const extra = readdirSync(dir).filter(n => n.endsWith('.svg') && !ALL_SOURCES.includes(n));
  check('没有多余的图标源（多一个源就多一处会漂移的地方）',
    extra.length === 0, `多出来：${extra.join('/')}`);
}

// ── 4. 自适应图标定义：必须在，且背景层必须**不透明** ──────────
console.log('\n== 4. adaptive icon 定义存在，且背景层不透明==');
//
// ⚠️ 2026-12-05 第五版把这条断言**反转**了（12-04 → 12-05 的三轮实证）：
//   ① 桌面那层**白色圆圈不是我们画的** —— 是 Android 8.0+ 给「传统图标(legacy)」
//      自动套的固定白底 ⇒ 别删 adaptive 定义（2026-12-04 那版删了就领来了白圈）。
//   ② 恢复 adaptive 并把背景层写成"透明色" ⇒ 桌面上变成**纯黑圆盘** —— 因为
//      Android 8.0 的 AdaptiveIconDrawable.draw() 会**先把整块画布 drawColor(Color.BLACK)
//      铺成不透明黑**再画背景层；透明色画在黑底上 = 什么都没画 ⇒ 黑底原样露出。
//   ⇒ **自适应图标的背景层在原理上不可能是透明的**。
//   ⇒ 桌面图标的设计改成「**不透明粉底 + 奶白字标**」，底色由我们自己给。
//
// ⚠️ 这条断言是 2026-12-05 那次教训的产物：上一版守卫断言"背景层必须透明"，
//    忠实地检查了 XML，却把一条**会产生黑底**的规则固化成了铁律（独立审查当时
//    只查 XML 正确性、没查平台渲染，漏掉了）。⇒ **守卫要断言"平台最终会画出什么"。**
const ADAPTIVE_XML = ['ic_launcher.xml', 'ic_launcher_round.xml'];

// adaptive 各密度的前景/背景位图边长（前景与背景同尺寸）
const ADAPTIVE_DENSITIES = [
  { dir: 'mdpi', px: 108 },
  { dir: 'hdpi', px: 162 },
  { dir: 'xhdpi', px: 216 },
  { dir: 'xxhdpi', px: 324 },
  { dir: 'xxxhdpi', px: 432 },
];

// ⚠️ 这里**刻意没有**"解析背景层引用 → 判断它透不透明"的辅助函数（第四版有
//    isTransparentColor / resolveLocalColor / resolveDrawableColors 三个，第五版删掉了）：
//   第五版的规则是"背景层必须指向 `@mipmap/ic_launcher_background` 这张**位图**，
//   且那张位图逐密度都是满幅不透明"——
//   只要引用不是那张位图，就**一律判红**（不透明色、@color/xxx、@drawable/xxx 全都不行）。
//   理由：drawable/渐变/矢量的透明度无法用文本可靠判定 ⇒ 解析它只会引入
//   "认不出来就放行"的口子 —— 而这个口子正是第四版"背景层透明"规则的温床。

for (const name of ADAPTIVE_XML) {
  const f = join(RES, 'mipmap-anydpi-v26', name);
  if (!existsSync(f)) { check(`mipmap-anydpi-v26/${name} 存在`, false, '文件缺失 —— 退回 legacy ⇒ 桌面图标会套系统白圈'); continue; }
  check(`mipmap-anydpi-v26/${name} 存在`, true);

  // ⚠️ **必须去注释**（2026-12-05 独立审查 Y-1）：XML 注释里放一条假的
  //    `<background android:drawable="@mipmap/ic_launcher_background" />`，
  //    而真实 background 指向透明色 ⇒ 不去注释的正则会先命中注释里的假值 ⇒ **守卫假绿**。
  //    （第五版把假值换成了"指向背景位图"这一侧 —— 语义反转了，坑没变。）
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

  // 背景层必须**不透明**（fail-closed：判的是"平台最终画出来会不会是黑的"）
  const bg = xml.match(/<background[^>]*android:drawable="([^"]+)"/);
  let bgOk = false;
  let bgWhy = '没有 <background> 元素';
  if (bg) {
    const ref = bg[1];
    if (ref === '@mipmap/ic_launcher_background') {
      // 背景是位图 ⇒ 逐密度判定像素是否**满幅不透明**
      const bad = [];
      for (const d of ADAPTIVE_DENSITIES) {
        const f = join(RES, `mipmap-${d.dir}`, 'ic_launcher_background.png');
        if (!existsSync(f)) { bad.push(`${d.dir}: 文件缺失`); continue; }
        const r = pngInspect(f);
        if (r.error) { bad.push(`${d.dir}: ${r.error}`); continue; }
        if (!r.alpha.corners.every(v => v === 255) || r.shape.opaqueFrac < 0.97) {
          bad.push(`${d.dir}: 四角 ${r.alpha.corners.join('/')} 不透明占比 ${r.shape.opaqueFrac.toFixed(3)}`);
        }
      }
      bgOk = bad.length === 0;
      bgWhy = bad.length ? bad.join('; ') : '';
    } else if (/^@(?:android:)?color\/transparent$/.test(ref)
            || /^@color\/(.+)$/.test(ref)
            || /^@drawable\/(.+)$/.test(ref)) {
      bgWhy = `背景层指向 ${ref}（**透明底 = 框架铺黑**）——必须是不透明位图 @mipmap/ic_launcher_background`;
    } else {
      bgWhy = `背景层指向了 ${ref}（必须是不透明位图 @mipmap/ic_launcher_background）`;
    }
  }
  check(`${name} 背景层是**不透明**的粉底（透明 = 框架铺黑，真机实测）`, bgOk, bgWhy);
}

// 旧的矢量/颜色底仍然不许存在（它们是上一版"粉色圆底"的残留）
check('drawable/ic_launcher_background.xml 不存在（旧的矢量底）',
  !existsSync(join(RES, 'drawable', 'ic_launcher_background.xml')));
check('values/ic_launcher_background.xml 不存在（旧的 @color 底）',
  !existsSync(join(RES, 'values', 'ic_launcher_background.xml')));
check('drawable-v24/ic_launcher_foreground.xml 不存在（孤儿矢量）',
  !existsSync(join(RES, 'drawable-v24', 'ic_launcher_foreground.xml')));

// ⚠️ **影子资源检查**（2026-12-05 第五版，独立审查实测出的一条假绿）：
//   只要有**同名**的 `ic_launcher_background.*` / `ic_launcher_foreground.*` 资源，
//   Android 的资源解析就可能挑到它而不是我们生成的那张 PNG ——
//   而 `anydpi-v26` 目录的优先级**高于所有密度限定目录**（v26 版本限定先于密度匹配）。
//   实测：在 `mipmap-anydpi-v26/` 放一个 `<solid android:color="#00000000"/>` 的 shape
//   ⇒ 真机上背景层解析到它 ⇒ 框架铺的黑原样露出，而**守卫全绿**。
//   ⇒ 规则：这两个名字下**只允许 PNG**（位图），任何 XML/其它格式一律判红。
{
  const SHADOW_NAMES = ['ic_launcher_background', 'ic_launcher_foreground'];
  const offenders = [];
  for (const dir of readdirSync(RES)) {
    const sub = join(RES, dir);
    let entries = [];
    try { entries = readdirSync(sub); } catch { continue; }
    for (const name of entries) {
      const base = name.replace(/\.[^.]+$/, '');
      if (!SHADOW_NAMES.includes(base)) continue;
      if (name.endsWith('.png')) continue;   // 我们自己的位图 ✓
      offenders.push(`${dir}/${name}`);
    }
  }
  check('ic_launcher_background/foreground 下只有 PNG（anydpi 影子资源会顶掉我们的位图）',
    offenders.length === 0, `多出来：${offenders.join('、')}`);
}

// ── 形状断言的判定阈值 ─────────────────────────────────────
// 实测基准（**2026-12-05 第五版图标**的真实产物上量出来的，不是估的；
// 五个密度**逐个**量过 —— 不同密度的抗锯齿会让最暗/对比值有 ±15 的浮动，
// 只看两个密度就写基准会让人把正常波动当成异常）：
//   adaptive 前景 = 奶白手写字标（108dp 画布）：
//     不透明占比 0.0287–0.0296、包围盒宽 0.4815–0.4861 高 0.2068–0.2130、
//     最远墨迹 0.2594 画布（= **28.0dp**，安全圆 33dp ✓）、
//     连通块 **4**、轴上最暗像素亮度 243–246（奶白，不是粉）、中心 alpha = 0
//   adaptive 背景 = 满幅粉底（108dp 画布）：
//     不透明占比 1.0000、**minAlpha 255**、四角 alpha 全 255、
//     平均 RGB ≈ (237, 100, 149)（R−B = 88 ⇒ 是粉不是黑/灰/白）
//   legacy 图标 = 背景+前景合成（48dp 画布）：
//     不透明占比 1.0000、minAlpha 255、平均 RGB ≈ (243, 119, 163)（R−B = 80）、
//     **亮像素占比 0.065–0.068**（奶白字标；自适应前景里是 0.029，取景放大 1.5 倍 ⇒ 面积 ×2.25）、
//     轴上最暗 131（粉底）/ 最亮 251–255（奶白字）、对比 119–124
//   PWA any（圆角方块）：不透明占比 0.957，心轴最暗 122、最亮 250、对比 128
//   满版方块 / 启动图：不透明占比 1.0、minAlpha 255、心轴最暗 105–122、对比 128–132
//
// 对照组（要能被判红）：
//   粉色实心圆（业主投诉的那个）：不透明占比 ≈ 0.60 ⇒ 超出字标区间
//   裸心（用错源）：不透明占比 ≈ 0.16，但 PWA any 要求 ≥ 0.85 ⇒ 红
//   纯粉方块（删了 viewBox）：不透明占比 1.0 达标，但心轴上只有背景亮度 ⇒ 红
//   字标画太大（超出安全圆）：最远墨迹 > 33dp ⇒ **只有安全圆断言能抓住**
//     （上一版没这项指标，手绘的心画到 34.1dp 也测不出来，启动器会裁掉一截）
//   字标被换成上一版的粉心：够亮？不（粉心轴上最暗 ~139 < 200 ⇒ 红）
//   字标被换成一坨白方块：够亮？是、在安全圆内？也是 ⇒ **只有"连通块 ≥ 3"能抓住**
//   背景层被换成纯黑：alpha 全 255、占比 1.0 ⇒ **只有"是品牌粉底"能抓住**
//     （独立审查实测：只查 alpha 的话，纯黑背景位图 exit=0 全绿 —— 那正是 12-05 的事故形状）
//   背景层整体 alpha=200：占比 1.0（alpha≥128 计数）⇒ **只有"minAlpha ≥ 250"能抓住**
//
// ⚠️ **两条规则都要留，不能二选一**（复核实测）：
//   · 绝对阈值（心轴最暗像素 < 160）能抓住"亮色低跨度渐变"（灰阶 200→250，无心形）
//   · 相对对比度（最亮 − 最暗 ≥ 30）能抓住"深色实心"（深玫红方块亮度 105，绝对阈值会放行）
//   曾经把绝对阈值**替换**成对比度 ⇒ 丢了前者那一类覆盖。真实产物两条都远在阈值之内
//   （最暗 77–106 < 160；对比 66–96 ≥ 30），同时保留不会误伤。
//
// ⚠️ 第四版留下的 HEART_SHAPE / FOREGROUND_SHAPE / LEGACY_SHAPE 三套阈值在第五版
//    **已全部废弃并删除**（桌面图标不再是一颗心，阈值换成 WORDMARK_SHAPE / LEGACY_COMPOSITE）。
//    留着的后果是：下一个人以为"形状断言"还在用它们，改阈值时改错对象。
const WORDMARK_SHAPE = {
  opaqueFrac: [0.015, 0.060],
  bboxW: [0.44, 0.54],
  bboxH: [0.17, 0.26],
  edgeMidAllZero: true,
  maxRadiusFrac: 33 / 108,
  minAxisLum: 200,     // 奶白字：轴上最暗像素必须够亮（粉心会掉到 ~100 ⇒ 判红）
  minComponents: 3,    // 四个独立字形；一坨实心块（连通块=1）⇒ 判红
};
// legacy = 背景+前景合成，满幅不透明
//   实测：轴上最暗 131（粉底）/ 最亮 255（奶白字），对比 119–124
//   ⇒ 对比度这条能抓住"字标没画上去"（只剩粉底时对比 ≈ 58 ⇒ 判红）
const LEGACY_COMPOSITE = {
  opaqueFracMin: 0.97,
  minAxisContrast: 90,
};
// ⚠️ **"是粉底"也要判定**（2026-12-05 第五版，独立审查实测出的一条假绿）：
//   守卫原本只查 alpha 与占比 ⇒ 一张**纯黑**背景位图能 exit=0 全绿通过，
//   而那正是 12-05 真机事故的形状（纯黑圆盘）。
//   实测基线（五个密度的背景层）：平均 RGB ≈ (237, 100, 149)，R−B = 88。
//   ⇒ 判据：R 明显大于 B（品牌粉/玫瑰/红橙都过；黑/灰/白/紫不过）+ 整体够亮。
const PINK_BG = {
  minRMinusB: 25,
  minR: 150,
};
// ⚠️ legacy 合成图里**必须有字标**（奶白像素占比）：
//   实测：字标占 legacy 画布 ≈ 0.065（自适应前景里是 0.029，取景放大 1.5 倍 ⇒ 面积 ×2.25）。
//   "只剩粉底" ⇒ ≈ 0（判红）；"粉底 + 一个大白环" ⇒ ≫ 0.15（也判红）。
const LEGACY_WORDMARK = {
  brightFrac: [0.02, 0.15],
};
const BG_SHAPE = {
  opaqueFracMin: 0.85,
  maxAxisLum: 160,
  minAxisContrast: 30,
};
const FULLBLEED_SHAPE = {
  opaqueFracMin: 0.97,
  minAlphaMin: 250,     // 满版图不能有半透明像素（alpha≥128 的占比会骗人）
  maxAxisLum: 160,
  minAxisContrast: 30,
};

/** 形状断言：把"这张图是我们要的那个形状"变成可判定的事 */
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
  if (rule.minAxisLum !== undefined) {
    check(`${label} 墨迹够亮（轴上最暗像素 ≥ ${rule.minAxisLum}）`,
      shape.minAxisLum >= rule.minAxisLum,
      `实际 ${Math.round(shape.minAxisLum)}`);
  }
  if (rule.minAlphaMin !== undefined) {
    // ⚠️ opaqueFrac 用 alpha≥128 计数 ⇒ 整张 alpha=200 的图会被算成"不透明"（假绿）
    check(`${label} 没有半透明像素（minAlpha ≥ ${rule.minAlphaMin}）`,
      shape.minAlpha >= rule.minAlphaMin,
      `实际 ${shape.minAlpha}`);
  }
  if (rule.minComponents !== undefined) {
    check(`${label} 墨迹由 ≥ ${rule.minComponents} 个独立字形组成（不是一坨实心块）`,
      shape.components >= rule.minComponents,
      `实际 ${shape.components} 个连通块`);
  }
  if (rule.minAxisContrast !== undefined) {
    // 相对对比度（亮部 − 暗部），不是绝对亮度阈值：
    // 绝对阈值在背景变深时会**静默失效**（深玫红实心方块亮度 105 < 160 ⇒ 旧规则放行）。
    check(`${label} 轴上明暗对比 ≥ ${rule.minAxisContrast}`,
      shape.axisContrast >= rule.minAxisContrast,
      `实际 ${Math.round(shape.axisContrast)}（最暗 ${Math.round(shape.minAxisLum)} / 最亮 ${Math.round(shape.maxAxisLum)}）`);
  }
}

// ── 5. Android adaptive 背景层（满幅不透明粉底）─────────────
console.log('\n== 5. Android adaptive 背景层：满幅不透明（否则框架铺黑）==');
for (const d of ADAPTIVE_DENSITIES) {
  const f = join(RES, `mipmap-${d.dir}`, 'ic_launcher_background.png');
  const label = `mipmap-${d.dir}/ic_launcher_background.png`;
  if (!existsSync(f)) { check(`${label} 存在`, false, '文件缺失'); continue; }
  const s = pngSize(f);
  check(`${label} = ${d.px}×${d.px}`,
    s && s.width === d.px && s.height === d.px,
    s ? `实际 ${s.width}×${s.height}` : '不是合法 PNG');

  const r = pngInspect(f);
  if (r.error) { check(`${label} 可解码`, false, r.error); continue; }
  check(`${label} 四角不透明（alpha=255）`,
    r.alpha.corners.every(v => v === 255), `实际 ${r.alpha.corners.join('/')}`);
  check(`${label} 满版不透明（不透明占比 ≥ 0.999）`,
    r.shape.opaqueFrac >= 0.999, `实际 ${r.shape.opaqueFrac.toFixed(4)}`);
  // ⚠️ **不能只看"不透明占比"**：opaqueFrac 用 alpha≥128 计数 ⇒ 整张 alpha=200 的图
  //    也会被判成"不透明"（独立审查实测：exit=0 全绿）⇒ 真机上照样透出框架那块黑。
  //    ⇒ 额外要求**全图没有半透明像素**（minAlpha ≥ 250）。
  //    （同理，"不透明占比 ≥ 0.97"还会放过一条 12px 的透明缝 —— 实测 0.9726 全绿。）
  check(`${label} 没有半透明像素（minAlpha ≥ 250）`,
    r.shape.minAlpha >= 250, `实际 ${r.shape.minAlpha}`);
  // ⚠️ **还必须查颜色**：只查 alpha ⇒ 一张**纯黑**背景位图能全绿通过，
  //    而那正是 12-05 真机事故的形状（纯黑圆盘）。独立审查实测 exit=0。
  //    ⇒ 判定"平均色是品牌粉"（R 明显大于 B、整体够亮）：黑/灰/白底都会在这里露馅。
  const m = r.shape.meanRGB;
  check(`${label} 是品牌粉底（平均色 R−B ≥ ${PINK_BG.minRMinusB} 且 R ≥ ${PINK_BG.minR}）`,
    (m.r - m.b) >= PINK_BG.minRMinusB && m.r >= PINK_BG.minR,
    `实际 RGB(${m.r},${m.g},${m.b})`);
}

// ── 6. Android adaptive 前景：奶白手写字标 l♥ve ─────────────
console.log('\n== 6. Android adaptive 前景：奶白字标（在安全圆内 + 透明底）==');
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
  // ⚠️ "画布中心必须不透明"这条对**字标不成立**（中心正好落在字母之间的空隙里，
  //    实测 432px 前景的中心 alpha = 0）⇒ 改成"字标整体居中"。
  const bcx = (r.shape.bboxMinX + r.shape.bboxMaxX) / 2;
  const bcy = (r.shape.bboxMinY + r.shape.bboxMaxY) / 2;
  check(`${label} 字标居中（包围盒中心与画布中心偏差 ≤ 4%）`,
    Math.abs(bcx - (d.px - 1) / 2) / d.px <= 0.04 && Math.abs(bcy - (d.px - 1) / 2) / d.px <= 0.04,
    `包围盒中心 (${bcx.toFixed(0)},${bcy.toFixed(0)}) 画布中心 (${((d.px - 1) / 2).toFixed(0)},${((d.px - 1) / 2).toFixed(0)})`);
  checkShape(label, r.shape, WORDMARK_SHAPE);
}

// ── 7. Android legacy 图标（背景+前景合成，满幅不透明）──────
console.log('\n== 7. Android legacy 图标：满幅不透明合成图==');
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
    // ⚠️ legacy 路径**必须满幅不透明**：平台会给 legacy 位图套一层白色圆形底衬，
    //    位图要是半透明，那层白底就会透出来（12-04 真机实证）。
    check(`${label} 四角不透明（alpha=255）`,
      r.alpha.corners.every(v => v === 255), `实际 ${r.alpha.corners.join('/')}`);
    check(`${label} 中心不透明（alpha=255）`,
      r.alpha.center === 255, `实际 ${r.alpha.center}`);
    // ⚠️ 同 adaptive 背景层：整张 alpha=200 的图会被 opaqueFrac 算成"不透明" ⇒ 必须查 minAlpha
    check(`${label} 没有半透明像素（minAlpha ≥ 250）`,
      r.shape.minAlpha >= 250, `实际 ${r.shape.minAlpha}`);
    // ⚠️ 同 adaptive 背景层：**纯黑底**必须判红（12-05 真机事故的形状）
    const m = r.shape.meanRGB;
    check(`${label} 是品牌粉底（平均色 R−B ≥ ${PINK_BG.minRMinusB} 且 R ≥ ${PINK_BG.minR}）`,
      (m.r - m.b) >= PINK_BG.minRMinusB && m.r >= PINK_BG.minR,
      `实际 RGB(${m.r},${m.g},${m.b})`);
    // ⚠️ 字标必须**真的画上去了**：只剩粉底 ⇒ 奶白像素占比 ≈ 0；粉底套个大白环 ⇒ ≫ 0.15
    check(`${label} 奶白字标在（亮像素占比 ∈ [${LEGACY_WORDMARK.brightFrac[0]}, ${LEGACY_WORDMARK.brightFrac[1]}])`,
      r.shape.brightFrac >= LEGACY_WORDMARK.brightFrac[0]
      && r.shape.brightFrac <= LEGACY_WORDMARK.brightFrac[1],
      `实际 ${r.shape.brightFrac.toFixed(4)}`);
    checkShape(label, r.shape, LEGACY_COMPOSITE);
  }
}

// ── 7. PWA / apple-touch / maskable 图标 ───────────────────
console.log('\n== 8. PWA / apple-touch / maskable 图标==');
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
console.log('\n== 9. 启动图全套变体（满版不透明 + 尺寸正确）==');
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
