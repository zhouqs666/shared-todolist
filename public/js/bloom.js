/**
 * 你们的花 —— 生长视觉（2026-12-15，测试通道验证版）
 *
 * 现状与边界（改之前先读）：
 *   · 本文件只负责「画」：一株由单一生长参数 g（0→1）驱动的玫瑰，
 *     从种子到盛放全程连续形变，不是五张图切换。
 *   · **玩法未定**：种子 / 浇水 / 花肥 / 花期 / 剪下送 ta 都还没做，
 *     所以这里没有数据源，g 由演示时间轴提供（打开后 13 秒从种子播到盛放）。
 *     玩法定稿后，g 应改为由真实数据算出（生长天数 / 花肥），届时把 DEMO 段换掉即可，
 *     画法与渲染一行都不用动。
 *   · 成就（F-21）已整体从测试环境摘除（接入点注释保留在各文件里），
 *     本模块**不依赖** achievements.js / achievement-rules.js，可独立存在。
 *
 * 画法（沿用 2026-12-14 定的「三渲二 + 风动」，参考原神植被的做法）：
 *   · 色阶着色：明暗交界是一条硬边，整朵花按一个球面受光（不是物理光照）
 *   · 反面外扩描边：每个形状先垫一层加粗深色副本，non-scaling-stroke 保证缩放时等宽
 *   · 逆光透射：花心厚而深、瓣缘薄而亮（径向硬边渐变）
 *   · 风动（2026-12-15 重做，去「僵直位移」）：
 *     - 茎的弯力按高度延迟传播（WAVE=0.22s）：根部先动、梢部滞后跟上，是柔软的拖尾
 *     - 慢摆/细颤分开：茎干只吃 5s 一个来回的慢风（0.2Hz 为主 + 很轻 0.6Hz），
 *       叶尖/小叶/瓣尖才叠加小幅 0.8/1.4Hz 细颤 —— 高频不进茎干，整株不再抖
 *     - 叶节固定在株高 n.frac 处：茎尖长过哪节哪节才冒叶，冒出来就不再往上滑
 *     - 叶柄从茎边缘抽出并带弯曲（petioleArc），叶梢滞后于叶基，三片小叶再各自迟一拍、
 *       带一点 skew 弯折；所有叶柄垫在叶片下面，不会压到旁边叶子上
 *     - 花头角度比茎切线晚 0.10s 且只跟 0.82：微微跟一下再回正、保持朝上不甩头；
 *       花瓣逐瓣延迟 + 径向呼吸 + 瓣尖 shear
 *     - 生长：叶柄先伸长、小叶再从贴轴（±8°）张开到 ±42°，不是整片缩放平移
 *     - 阵风节奏保留；所有频率仍是 1/5 Hz 的整数倍，延迟取常数 ⇒ 循环首尾无跳变
 *   · 弹性：花开用带回弹的缓动；点植株是阻尼弹簧的挤压拉伸
 *
 * 降级（与 reveal-card / achievements 同一原则）：
 *   isFxEnabled() 为假（E2E 默认 __e2e_fx_off=1、用户关动效、reduce-motion）时
 *   不跑 rAF、不自动播放，静态停在当前 g —— 画法不变，只是不动。
 *
 * 性能（2026-12-15，排查真机反馈时发现并顺手修掉）：
 *   窗光 / 光柱的高斯模糊原本在植株 SVG 内逐帧平移，
 *   手机 WebView 每帧都要重跑整屏模糊（桌面 4x 降频下栅格 21ms/帧）。
 *   现拆为三张独立合成层（.bloom-stage__ambient），内容静态只栅格化一次，
 *   逐帧只改层的 transform / opacity（GPU 合成，不重绘）⇒ 栅格降至约 2ms/帧。
 *   改回同一 SVG 或往环境层里挂动态内容，卡顿会复发。
 *
 * 测试环境陷阱（3.10.8 真机事故）：测试包会给 <html> 挂 .e2e-stable，它的全局
 * `transition-duration: 1ms` 规则叠上默认 transition-property: all，会把这里每帧
 * 设的 SVG transform / d 属性拖进 CSS transition —— 相机、茎、花头全冻结在首帧
 * （真机表现：花没有茎、抽叶出屏、动效僵硬）。style.css 已加 .bloom-stage 例外
 * 关掉过渡；别删那条规则，回归用例 scripts/test_bloom_stage.py。
 *
 * 顶栏入口（2026-12-15 改造）：
 *   · 不再常驻写死的盛放玫瑰：按生长参数 g 落入 4 个离散形态
 *     （种子 g<0.16 / 苗 0.16≤g<0.55 / 苞 0.55≤g<0.80 / 花 g≥0.80），
 *     阈值集中在 ENTRY_STAGE_THRESHOLDS。
 *   · 名称、aria 文案与 4 张 46×46 迷你 SVG 收进 SPECIES 花种注册表（当前仅 rose）；
 *     花房头部文案也从注册表取。顶栏由 renderBloomEntry(speciesId, stageKey) 生成，
 *     以后真实玩法数据接入只需调用 updateBloomEntry({ species, stageKey })。
 *   · 常驻动画只保留 CSS 5s 轻摆，且只有「苞 / 花」形态挂 sway；
 *     形态跨阈值变化时 ~180ms 交叉淡入 + 轻微放大回弹；prefers-reduced-motion 与
 *     测试环境 html.e2e-stable 下自动静止；顶栏不跑 rAF / setInterval 常驻循环。
 *
 * 配色刻意**不引用** App 的 semantic token：界面是樱粉，花也是樱粉会糊在一起。
 * 这里用中性米白底 + 香槟金强调，让粉花成为画面里唯一的暖色。
 */

import { isFxEnabled } from './theme.js';

/* ───────────────────────── 常量 ───────────────────────── */

const NS = 'http://www.w3.org/2000/svg';
const TAU = Math.PI * 2;
/** 风循环周期（秒）。所有风频率都是 1/LOOP 的整数倍，保证首尾相接 */
const LOOP = 5;
/** 茎基（=土面）与长成后的株顶，SVG 用户坐标 */
const SOIL = 212;
const TOP = 64;
const H = SOIL - TOP;
/** 植株在 viewBox 里的水平中心 */
const BX = 195;
/** 演示播放时长（毫秒）。正式版由真实时间驱动，不用这个值 */
const PLAY_MS = 13000;

/** 顶栏迷你图标 4 形态阈值（按生长参数 g 划分；集中定义，方便以后调） */
export const ENTRY_STAGE_THRESHOLDS = Object.freeze({
  sprout: 0.16, // 种子 → 苗
  bud: 0.55,    // 苗 → 苞
  bloom: 0.80,  // 苞 → 花（沿用现有盛放玫瑰图形）
});

/** 生长参数 g → 顶栏形态 key（'seed' | 'sprout' | 'bud' | 'bloom'） */
export function entryStageOfG(g) {
  if (g >= ENTRY_STAGE_THRESHOLDS.bloom) return 'bloom';
  if (g >= ENTRY_STAGE_THRESHOLDS.bud) return 'bud';
  if (g >= ENTRY_STAGE_THRESHOLDS.sprout) return 'sprout';
  return 'seed';
}

const STAGES = [
  { at: 0.0, name: '种子', copy: '埋在土里，还没醒' },
  { at: 0.22, name: '发芽', copy: '顶出土了，先伸出两片子叶探探' },
  { at: 0.48, name: '抽叶', copy: '真叶一片片舒开，子叶慢慢退场' },
  { at: 0.72, name: '花苞', copy: '收得紧紧的，还看不出开成什么颜色' },
  { at: 0.96, name: '盛放', copy: '开得正好，就今天' },
];

/* ───────────────────────── 工具 ───────────────────────── */

const mk = (n, at = {}) => {
  const e = document.createElementNS(NS, n);
  for (const k in at) e.setAttribute(k, at[k]);
  return e;
};
const clamp01 = (u) => (u < 0 ? 0 : u > 1 ? 1 : u);
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (u) => 1 - Math.pow(1 - clamp01(u), 2.4);
const backOut = (u, c = 1.15) => {
  u = clamp01(u);
  const v = u - 1;
  return 1 + (c + 1) * v * v * v + c * v * v;
};
const ioCubic = (u) => {
  u = clamp01(u);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
};
const mix = (a, b, u) => {
  const p = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const A = p(a);
  const B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * u).toString(16).padStart(2, '0')).join('');
};

/* ───────────────────────── 风 ───────────────────────── */

/** 主风（慢摆）：5s 一个来回的 0.2Hz 大摆 + 很轻的 0.6Hz 余波。
 *  茎干只吃这一种信号——高频只允许出现在叶尖/瓣尖（FLUT），否则整株会抖得像筛糠。 */
const W = (t, ph = 0) => 0.84 * Math.sin(TAU * 0.2 * t + ph * 0.9 + 0.5)
  + 0.16 * Math.sin(TAU * 0.6 * t + ph * 1.7 + 1.9);
/** 叶尖/花瓣细颤：只挂在末端（叶梢、小叶、瓣尖），不参与茎干；频率与幅度都压低 */
const FLUT = (t, ph) => 0.66 * Math.sin(TAU * 0.8 * t + ph * 2.7 + 0.4) + 0.34 * Math.sin(TAU * 1.4 * t + ph * 1.9);
/** 阵风包络：静止 → 缓慢起风 → 回落（1.5s 起、1.6s 落）：拂过的感觉，不是突袭 */
const GUST = (t) => 0.18 + 0.82 * ioCubic(seg(t, 0.7, 2.2)) * (1 - ioCubic(seg(t, 3.1, 4.7)));

/** 弯力从根部向梢部传播的延迟（秒）：梢部迟 0.22s 跟上（慢摆下刚好是柔软的拖尾，不会反相抖动） */
const WAVE = 0.22;

/** hAbs：相对「长成后的株高」的高度（0~1）；矮的时候弯得少 */
function stemPoint(hAbs, t) {
  const E = GUST(t);
  const tt = t - hAbs * WAVE; // 越高取越早时刻的风 ⇒ 根部先响应、梢部滞后跟上
  const bend = Math.pow(hAbs, 1.85) * (E * (7.2 + 3.0 * W(tt, 0.3)) + 1.0 * W(tt, 0.3));
  return [150 + Math.sin(hAbs * 2.5) * 2.0 * (1 - 0.35 * hAbs) + bend, SOIL - H * hAbs];
}
function stemAngle(hAbs, t) {
  const e = 0.02;
  const a = stemPoint(Math.max(0, hAbs - e), t);
  const b = stemPoint(Math.min(1, hAbs + e), t);
  return Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI;
}

/**
 * 叶柄的弯曲：弧长 L、梢端相对根部转角 d（弧度）的二次贝塞尔近似。
 * 返回梢端位置 (p2x,p2y) 与控制点 (qx,0)——控制点在根部切线上，所以叶柄从基部起是顺的。
 */
function petioleArc(L, d) {
  if (Math.abs(d) < 1e-4) return { p2x: L, p2y: 0, qx: L * 0.5 };
  const p2x = L * Math.sin(d) / d;
  const p2y = L * (1 - Math.cos(d)) / d;
  return { p2x, p2y, qx: p2x - p2y * Math.cos(d) / Math.sin(d) };
}
const clampN = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ───────────────────────── 底座（土堆） ───────────────────────── */

const EARTH_LINE = '#553628';
const EARTH = '#8f6551';
const EARTH_HI = '#ad826b';
const EARTH_LO = '#70493a';
const CRUMB = '#5e3f30';
const STONE_LINE = '#6c645b';
const STONE = '#d8d1c4';
const STONE_HI = '#eee8de';
const STONE_LO = '#b5ac9e';

function toon(parent, d, fill, line, sw) {
  parent.appendChild(mk('path', {
    d, fill: line, stroke: line, 'stroke-width': sw || 2.4,
    'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke',
  }));
  parent.appendChild(mk('path', { d, fill }));
}
const dots = (parent, list, fill) => list.forEach(([x, y, r]) => parent.appendChild(mk('circle', { cx: x, cy: y, r, fill })));
const stroke = (parent, d, color, w) => parent.appendChild(mk('path', {
  d, fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linecap': 'round',
  'vector-effect': 'non-scaling-stroke',
}));

function stone(parent, cx, cy, rx, ry) {
  toon(parent, `M${cx - rx},${cy} C${cx - rx},${cy - ry * 1.3} ${cx + rx},${cy - ry * 1.3} ${cx + rx},${cy} C${cx + rx},${cy + ry * 0.9} ${cx - rx},${cy + ry * 0.9} ${cx - rx},${cy} Z`, STONE, STONE_LINE, 2.2);
  stroke(parent, `M${cx - rx * 0.62},${cy + ry * 0.22} C${cx - rx * 0.2},${cy + ry * 0.62} ${cx + rx * 0.4},${cy + ry * 0.62} ${cx + rx * 0.78},${cy + ry * 0.18}`, STONE_LO, 2.2);
  stroke(parent, `M${cx - rx * 0.5},${cy - ry * 0.42} C${cx - rx * 0.15},${cy - ry * 0.76} ${cx + rx * 0.25},${cy - ry * 0.72} ${cx + rx * 0.45},${cy - ry * 0.42}`, STONE_HI, 1.6);
}

/** 一小堆松土（三块明暗 + 碎土粒），前面压一颗小石子 */
function buildBase(front) {
  toon(front, 'M101,231 C100,224 107,217 118,212.5 C127,209 137,206.5 150,206.5 C163,206.5 173,209.5 181,213.5 C192,219 200,224.5 199,231 C198.5,234 196,235 192,235 L108,235 C104,235 101.5,234 101,231 Z', EARTH, EARTH_LINE, 2.6);
  front.appendChild(mk('path', { d: 'M108,227 C110,220 119,214.5 130,211.5 C138,209.5 145,208.5 151,208.5 C143,213 137,220 135,229 C126,231 115,231 108,227 Z', fill: EARTH_HI }));
  front.appendChild(mk('path', { d: 'M153,208.5 C163,208.8 173,210.5 181,214 C191,219.5 198,225 197.5,231 C197,233.5 195,234.5 192,234.5 L166,234.5 C170,227 165,215 153,208.5 Z', fill: EARTH_LO }));
  dots(front, [[122, 222, 1.5], [134, 216, 1.2], [146, 214, 1.4], [161, 217, 1.3], [174, 223, 1.5], [186, 229, 1.2], [141, 226, 1.1], [158, 228, 1.2]], CRUMB);
  dots(front, [[128, 219, 1.0], [150, 220, 1.0], [169, 220, 1.0]], EARTH_HI);
  // 发芽时土面裂开的缝
  const cracks = mk('g', { fill: 'none', stroke: '#3a241d', 'stroke-linecap': 'round' });
  cracks.appendChild(mk('path', {
    d: 'M150,207 L142.5,203.5M150,207 L158,204M150,208 L145,212M150,208 L156,212.5',
    'stroke-width': 1.6, 'vector-effect': 'non-scaling-stroke',
  }));
  front.appendChild(cracks);
  stone(front, 112, 236.5, 7.5, 5);
  dots(front, [[92, 238, 1.1], [99, 240.5, 0.8], [204, 238.5, 1.2], [211, 241, 0.8], [126, 240, 0.9], [178, 240.5, 1.0]], CRUMB);
  return cracks;
}

/* ───────────────────────── SVG 骨架 ───────────────────────── */

/** 全部 id 加 bl- 前缀：与页面其它 SVG 的 defs 不撞 */
const SVG_MARKUP = `
<svg class="bloom-stage__svg" viewBox="0 0 390 560" preserveAspectRatio="xMidYMax meet" xmlns="${NS}" role="img" aria-label="">
  <defs>
    <radialGradient id="bl-gndG" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#7d7468" stop-opacity=".26"/><stop offset=".55" stop-color="#7d7468" stop-opacity=".13"/>
      <stop offset="1" stop-color="#7d7468" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="bl-toonShade" gradientUnits="userSpaceOnUse" x1="-34" y1="-40" x2="30" y2="30">
      <stop offset="0" stop-color="#8e2f52" stop-opacity="0"/>
      <stop offset=".50" stop-color="#8e2f52" stop-opacity="0"/>
      <stop offset=".515" stop-color="#8e2f52" stop-opacity=".34"/>
      <stop offset="1" stop-color="#7a2545" stop-opacity=".46"/>
    </linearGradient>
    <linearGradient id="bl-toonLight" gradientUnits="userSpaceOnUse" x1="-36" y1="-42" x2="26" y2="26">
      <stop offset="0" stop-color="#fff3f7" stop-opacity=".66"/>
      <stop offset=".30" stop-color="#fff3f7" stop-opacity=".66"/>
      <stop offset=".315" stop-color="#fff3f7" stop-opacity="0"/>
      <stop offset="1" stop-color="#fff3f7" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="bl-toonRim" gradientUnits="userSpaceOnUse" cx="5" cy="6" r="45">
      <stop offset="0" stop-color="#ffe1ea" stop-opacity="0"/>
      <stop offset=".60" stop-color="#ffe1ea" stop-opacity="0"/>
      <stop offset=".63" stop-color="#ffe4ec" stop-opacity=".30"/>
      <stop offset="1" stop-color="#fff0f4" stop-opacity=".58"/>
    </radialGradient>
    <clipPath id="bl-fc"></clipPath>
  </defs>

  <g id="bl-motes"></g>

  <g id="bl-plantWrap">
    <ellipse cx="150" cy="238" rx="108" ry="13" fill="url(#bl-gndG)"/>
    <ellipse id="bl-ground" cx="150" cy="236" rx="50" ry="5" fill="#6f655c" opacity=".20"/>

    <g id="bl-seedG" transform="translate(0,-14)">
      <g id="bl-seed">
        <path d="M150,210.5 C158.5,212.5 161,221 150,227.5 C139,221 141.5,212.5 150,210.5 Z" fill="#6e4f38" stroke="#6e4f38" stroke-width="2.2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        <path d="M150,210.5 C158.5,212.5 161,221 150,227.5 C139,221 141.5,212.5 150,210.5 Z" fill="#cfa67c"/>
        <path d="M150,210.5 C158.5,212.5 161,221 150,227.5 Z" fill="#a9825c"/>
        <path d="M145.5,216.5 C146.5,214.6 148,213.6 149.6,213.2" fill="none" stroke="#f3dec4" stroke-width="1.8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      </g>
    </g>

    <g id="bl-plant">
      <path id="bl-stemHull" fill="#3d5c40" stroke="#3d5c40" stroke-linejoin="round" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
      <path id="bl-stemFill" fill="#6f9e66"/>
      <path id="bl-stemHi" fill="none" stroke="#a6cf95" stroke-linecap="round" stroke-opacity=".85"/>
      <g id="bl-petioles"></g>
      <g id="bl-leaves"></g>
      <g id="bl-flower">
        <g id="bl-sepals"></g>
        <ellipse id="bl-under" cx="0" cy="2" rx="33" ry="23" fill="#b9526f" stroke="#7a2f47" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
        <ellipse id="bl-back" cx="0" cy="-3" rx="25" ry="20" fill="#d97393"/>
        <g id="bl-petals"></g>
        <ellipse id="bl-core" cx="0" cy="-5" rx="10" ry="9" fill="#a03f5e"/>
        <g clip-path="url(#bl-fc)">
          <rect x="-70" y="-80" width="140" height="140" fill="url(#bl-toonShade)"/>
          <rect id="bl-rimRect" x="-70" y="-80" width="140" height="140" fill="url(#bl-toonRim)"/>
          <rect id="bl-lightRect" x="-70" y="-80" width="140" height="140" fill="url(#bl-toonLight)"/>
        </g>
        <path id="bl-shell" d="M0,-33 C9,-27 12,-9 6,5 C3,10 -3,10 -6,5 C-12,-9 -9,-27 0,-33 Z" fill="#c9607f" stroke="#7a2f47" stroke-width="2.2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        <path id="bl-shellHi" d="M-4,-24 C-6,-16 -6,-8 -4,0" fill="none" stroke="#f7b9cd" stroke-width="2.4" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      </g>
    </g>

    <g id="bl-baseFront"></g>
  </g>
</svg>`;

/* ───────────────────────── 环境光（独立合成层） ─────────────────────────
 * 为什么拆开：窗光与光柱带高斯模糊（stdDeviation 6 / 22），原本和植株在同
 * 一个 SVG 里、每帧改 transform 移动。真机 WebView 因此每帧都要重跑整屏模糊，
 * 实测占八成栅格耗时（桌面 4x 降频下 21ms/帧，拆出后约 2ms/帧）⇒ 卡顿。
 * 拆成三张独立 HTML 层后：内容静态、只栅格化一次，逐帧只改层的
 * transform / opacity，由 GPU 合成，不触发重绘。视觉与原来逐像素一致。
 */
const AMBIENT_LAYERS = [
  {
    key: 'sun',
    html: `<svg viewBox="0 0 390 560" preserveAspectRatio="xMidYMax meet" xmlns="${NS}" aria-hidden="true">
      <defs><radialGradient id="bl-sunG" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
      <ellipse cx="60" cy="150" rx="230" ry="210" fill="url(#bl-sunG)"/>
    </svg>`,
  },
  {
    key: 'shaft',
    html: `<svg viewBox="0 0 390 560" preserveAspectRatio="xMidYMax meet" xmlns="${NS}" aria-hidden="true">
      <defs><filter id="bl-softShaft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="22"/></filter></defs>
      <g filter="url(#bl-softShaft)"><path d="M40,0 L150,0 L330,560 L180,560 Z" fill="#fff"/></g>
    </svg>`,
  },
  {
    key: 'win',
    html: `<svg viewBox="0 0 390 560" preserveAspectRatio="xMidYMax meet" xmlns="${NS}" aria-hidden="true">
      <defs><filter id="bl-softWin" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter></defs>
      <g filter="url(#bl-softWin)"><g transform="translate(96,96) skewX(-15)">
        <rect x="0"   y="0"   width="142" height="176" fill="#fff"/>
        <rect x="158" y="0"   width="142" height="176" fill="#fff"/>
        <rect x="0"   y="192" width="142" height="176" fill="#fff"/>
        <rect x="158" y="192" width="142" height="176" fill="#fff"/>
      </g></g>
    </svg>`,
  },
];

/** 插入三层环境光（在植株 SVG 之下），返回各层句柄 */
function buildAmbient(garden) {
  const svg = garden.querySelector('svg');
  const layers = {};
  for (const { key, html } of AMBIENT_LAYERS) {
    const el = document.createElement('div');
    el.className = 'bloom-stage__ambient bloom-stage__ambient--' + key;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = html;
    garden.insertBefore(el, svg);
    layers[key] = el;
  }
  return layers;
}

/** viewBox(390×560) 到 CSS 像素的缩放：环境层位移用 px 写在合成层上 */
const readAmbScale = (garden) => {
  const r = garden.getBoundingClientRect();
  return Math.min(r.width / 390, r.height / 560) || 1;
};

/* ───────────────────────── 植株装配 ───────────────────────── */

const LEAF_LINE = '#34533a';
const LEAFLET = 'M0,0 C3,-8 12,-12 22,-10 C29,-8 35,-4 39,0 C35,3 29,7 22,9 C12,11 3,7 0,0 Z';
const LEAFLET_LO = 'M0,0 C12,-1 26,-2 39,0 C35,3 29,7 22,9 C12,11 3,7 0,0 Z';
const NODES = [
  { frac: 0.24, side: 1, size: 0.80, ph: 0.4 },
  { frac: 0.37, side: -1, size: 0.94, ph: 2.1 },
  { frac: 0.50, side: 1, size: 1.00, ph: 1.0 },
  { frac: 0.62, side: -1, size: 0.94, ph: 3.4 },
  { frac: 0.72, side: 1, size: 0.80, ph: 4.8 },
];
const SEPAL = 'M0,0 C-3.4,-4 -3,-10 0,-13.5 C3,-10 3.4,-4 0,0 Z';
const PETAL = 'M0,0 C-9,-2 -16,-10 -17,-19 C-17,-24 -13,-27 -9,-26 C-6,-25 -4,-27 -1,-28 C2,-27 4,-25 7,-26 C12,-27 16,-24 16,-19 C15,-10 8,-2 0,0 Z';
const PLINE = '#7a2f47';
const LAYERS = [
  { n: 5, off: 0, delay: 0.00, r: 20, sx: 1.22, sy: 1.00, tilt: 14, fill: '#f3a3bd' },
  { n: 5, off: 36, delay: 0.17, r: 11, sx: 1.00, sy: 0.98, tilt: 5, fill: '#e883a4' },
  { n: 4, off: 22, delay: 0.42, r: 4, sx: 0.66, sy: 0.96, tilt: -8, fill: '#d8698d' },
];

/** 把 SVG 骨架挂到 root，并装配茎/叶/花。返回渲染所需的全部节点句柄。 */
function assemble(root, species) {
  root.innerHTML = SVG_MARKUP;
  const svgEl = root.querySelector('svg');
  svgEl.setAttribute('aria-label', `一株正在生长的${species.name}`);
  const $ = (id) => root.querySelector('#' + id);

  const cracks = buildBase($('bl-baseFront'));

  // 浮尘（只在光里可见，阵风时被吹动）
  const motesG = $('bl-motes');
  const motes = Array.from({ length: 18 }, (_, i) => {
    const m = {
      x: 40 + ((i * 61) % 310), y0: 110 + ((i * 43) % 330),
      r: 0.9 + ((i * 7) % 5) * 0.36, ph: (i * 0.37) % 1, drift: 12 + ((i * 11) % 18),
    };
    m.el = mk('circle', { r: m.r, fill: '#fff' });
    motesG.appendChild(m.el);
    return m;
  });

  // 复叶：叶柄单独一层（所有叶柄都在所有叶片之下，避免一根叶柄压到旁边叶子上），
  // 叶片一层（每片 3 小叶，各自带折叠舒展与小叶级抖动）
  const petG = $('bl-petioles');
  const leavesG = $('bl-leaves');
  const nodes = NODES.map((n) => {
    const pg = mk('g', {});
    const petOut = mk('path', { fill: 'none', stroke: LEAF_LINE, 'stroke-width': 4.2, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' });
    const petIn = mk('path', { fill: 'none', stroke: '#5f8f5c', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' });
    pg.appendChild(petOut);
    pg.appendChild(petIn);
    petG.appendChild(pg);

    const base = mix('#5a8a58', '#86b877', n.frac);
    const lo = mix('#446f47', '#5f9160', n.frac);
    const hi = mix('#86b97c', '#bfe3a6', n.frac);
    const mkLeaflet = () => {
      const wrap = mk('g', {});
      wrap.appendChild(mk('path', { d: LEAFLET, fill: LEAF_LINE, stroke: LEAF_LINE, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
      wrap.appendChild(mk('path', { d: LEAFLET, fill: base }));
      wrap.appendChild(mk('path', { d: LEAFLET_LO, fill: lo }));
      wrap.appendChild(mk('path', { d: 'M2,0 L36,0', stroke: LEAF_LINE, 'stroke-width': '.9', 'stroke-opacity': '.42', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
      wrap.appendChild(mk('path', { d: 'M9,-1 C11,-4 13,-7 15,-9M18,-1 C20,-4 22,-6.5 24,-8.5M12,0 C13,3 15,6 17,8', fill: 'none', stroke: LEAF_LINE, 'stroke-width': '.7', 'stroke-opacity': '.28', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
      wrap.appendChild(mk('path', { d: 'M7,-6.5 C15,-9.5 24,-8.5 31,-4.5', fill: 'none', stroke: hi, 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-opacity': '.85', 'vector-effect': 'non-scaling-stroke' }));
      return wrap;
    };
    const term = mkLeaflet();
    const l1 = mkLeaflet();
    const l2 = mkLeaflet();
    const fg = mk('g', {});
    fg.appendChild(l2);
    fg.appendChild(l1);
    fg.appendChild(term);
    leavesG.appendChild(fg);
    return { pg, fg, petOut, petIn, n, term, l1, l2 };
  });

  // 花托
  const receptacle = mk('g', {});
  receptacle.appendChild(mk('path', { d: 'M0,-6 C4,-4 5,2 0,6 C-5,2 -4,-4 0,-6 Z', fill: '#6f9e66', stroke: LEAF_LINE, 'stroke-width': 2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
  leavesG.appendChild(receptacle);

  // 子叶：两片圆叶，先探出土，真叶舒开后退场
  const cotyl = mk('g', {});
  const cotyls = [-58, 58].map((a) => {
    const g = mk('g', {});
    g.appendChild(mk('ellipse', { cx: 0, cy: -9, rx: 5.4, ry: 9, fill: LEAF_LINE, stroke: LEAF_LINE, 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }));
    g.appendChild(mk('ellipse', { cx: 0, cy: -9, rx: 5.4, ry: 9, fill: '#8fb37c' }));
    g.appendChild(mk('path', { d: 'M0,-2 L0,-15', stroke: '#6f9e66', 'stroke-width': '.9', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
    g.appendChild(mk('path', { d: 'M-2.2,-12 C-2.6,-9 -2.2,-6 -1.2,-3.5', fill: 'none', stroke: '#c3e0ae', 'stroke-width': 1.2, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
    cotyl.appendChild(g);
    return { g, a };
  });
  leavesG.appendChild(cotyl);

  // 萼片
  const sepalsG = $('bl-sepals');
  const sepals = [];
  for (let i = 0; i < 5; i++) {
    const g = mk('g', {});
    g.appendChild(mk('path', { d: SEPAL, fill: LEAF_LINE, stroke: LEAF_LINE, 'stroke-width': 2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
    g.appendChild(mk('path', { d: SEPAL, fill: '#6f9e66' }));
    g.appendChild(mk('path', { d: 'M0,-1.5 L0,-10.5', stroke: '#a6cf95', 'stroke-width': '.9', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
    sepalsG.appendChild(g);
    sepals.push({ g, a: i * 72 });
  }

  // 花瓣：外 5 大瓣 / 中 5 / 内 4 收心，从外到内逐层翻开
  const petalsG = $('bl-petals');
  const fc = $('bl-fc');
  const petals = [];
  LAYERS.forEach((L, li) => {
    for (let i = 0; i < L.n; i++) {
      const g = mk('g', {});
      g.appendChild(mk('path', { d: PETAL, fill: PLINE, stroke: PLINE, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
      g.appendChild(mk('path', { d: PETAL, fill: L.fill }));
      g.appendChild(mk('path', {
        d: 'M0,-3 C-6,-11 -8,-19 -6,-25M0,-3 C-1,-12 -1,-20 0,-26M0,-3 C5,-11 8,-19 6,-25',
        fill: 'none', stroke: '#b8486f', 'stroke-width': '.9', 'stroke-opacity': '.30',
        'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke',
      }));
      petalsG.appendChild(g);
      const clip = mk('path', { d: PETAL });
      fc.appendChild(clip);
      petals.push({
        g, clip, a: L.off + i * 360 / L.n, L, li,
        jit: 0.92 + (((i * 37 + li * 13) % 13) / 13) * 0.16,
        ph: i * 1.3 + li * 2.1,
      });
    }
  });

  return {
    svg: svgEl,
    cracks, motes, nodes, receptacle, cotyl, cotyls, sepals, petals,
    stemHull: $('bl-stemHull'), stemFill: $('bl-stemFill'), stemHi: $('bl-stemHi'),
    flower: $('bl-flower'), under: $('bl-under'), back: $('bl-back'), core: $('bl-core'),
    shell: $('bl-shell'), shellHi: $('bl-shellHi'),
    plantWrap: $('bl-plantWrap'), ground: $('bl-ground'),
    baseFront: $('bl-baseFront'), seed: $('bl-seed'),
    amb: buildAmbient(root), ambScale: readAmbScale(root),
    toonLight: $('bl-toonLight'), lightRect: $('bl-lightRect'), rimRect: $('bl-rimRect'),
  };
}

/** 茎的轮廓：按当前高度采样成左右两条边，返回填充路径与高光路径 */
function stemGeom(t, hFrac) {
  const L = [];
  const R = [];
  const HI = [];
  const N = 24;
  for (let i = 0; i <= N; i++) {
    const h = i / N * hFrac;
    const [x, y] = stemPoint(h, t);
    const a = stemAngle(h, t) * Math.PI / 180;
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    const w = (3.0 - 1.5 * h) * (0.42 + 0.58 * hFrac);
    L.push([x - nx * w, y - ny * w]);
    R.push([x + nx * w, y + ny * w]);
    HI.push([x - nx * (w - 1.3), y - ny * (w - 1.3)]);
  }
  const f = (p) => p[0].toFixed(2) + ',' + p[1].toFixed(2);
  return {
    d: 'M' + L.map(f).join('L') + 'L' + R.reverse().map(f).join('L') + 'Z',
    hi: 'M' + HI.slice(1, N).map(f).join('L'),
  };
}

/* ───────────────────────── 渲染 ───────────────────────── */

/**
 * 把生长参数 g（0→1）与风时间 t（秒）画到植株上。
 * 纯函数式：同一个 (g, t) 永远画出同一帧 —— 演示播放、拖动、跳阶段都走这里。
 * @param {ReturnType<typeof assemble>} P
 * @param {number} g 生长参数 0~1
 * @param {number} t 风时间（秒），内部按 LOOP 取模
 * @param {number} sp 弹性位移（点击回弹），-1.4~1.4
 */
function renderPlant(P, g, t, sp) {
  const E = GUST(t);
  const hFrac = ease(seg(g, 0.13, 0.95));
  const len = H * hFrac;

  /* 窗光：缓慢左右移动 + 呼吸（改合成层 transform/opacity，不触发 SVG 重绘） */
  const lx = 14 * Math.sin(TAU * 0.2 * t);
  const lum = 0.5 + 0.5 * Math.sin(TAU * 0.4 * t + 0.6);
  const sc = P.ambScale;
  P.amb.sun.style.opacity = (0.26 + 0.10 * lum).toFixed(3);
  P.amb.shaft.style.transform = `translate3d(${(lx * 1.4 * sc).toFixed(2)}px,0,0)`;
  P.amb.shaft.style.opacity = (0.12 + 0.08 * lum).toFixed(3);
  P.amb.win.style.transform = `translate3d(${(lx * sc).toFixed(2)}px,0,0)`;
  P.amb.win.style.opacity = (0.46 + 0.16 * lum).toFixed(3);

  /* 镜头：随生长拉远（种子阶段是微距，长成后回到近景） */
  const cam = ease(seg(g, 0.04, 0.86));
  const G = 3.30 - 1.75 * cam;
  const BY = 408 + 60 * cam;

  /* 种子、土堆顶起、裂缝 */
  const crack = seg(g, 0.06, 0.13) * (1 - seg(g, 0.20, 0.34));
  P.seed.setAttribute('opacity', (1 - seg(g, 0.11, 0.26)).toFixed(3));
  P.seed.setAttribute('transform', `translate(0,${(1.5 * seg(g, 0.10, 0.22)).toFixed(2)})`);
  const bulge = seg(g, 0.04, 0.14) * (1 - 0.6 * seg(g, 0.24, 0.44));
  P.baseFront.setAttribute('transform', `translate(0,${(-1.8 * bulge).toFixed(2)})`);
  P.cracks.setAttribute('opacity', crack.toFixed(3));

  /* 茎：连续抽高，中间每一帧都成立 */
  const sg = stemGeom(t, hFrac);
  P.stemHull.setAttribute('d', sg.d);
  P.stemFill.setAttribute('d', sg.d);
  P.stemHi.setAttribute('d', sg.hi);
  const stemOp = len > 1.5 ? 1 : 0;
  P.stemHull.setAttribute('opacity', stemOp);
  P.stemFill.setAttribute('opacity', stemOp);
  P.stemHi.setAttribute('opacity', stemOp);

  /* 子叶：长在茎尖 */
  const co = seg(g, 0.15, 0.29) * (1 - seg(g, 0.44, 0.56));
  const [ax, ay] = stemPoint(hFrac, t);
  P.cotyl.setAttribute('transform', `translate(${ax.toFixed(2)},${(ay + 2).toFixed(2)})`);
  P.cotyl.setAttribute('opacity', co.toFixed(3));
  P.cotyls.forEach(({ g: cg, a }) => {
    cg.setAttribute('transform', `rotate(${(a * (0.40 + 0.60 * co)).toFixed(2)}) scale(${(0.45 + 0.55 * co).toFixed(3)})`);
  });

  /* 真叶：茎尖长到哪一节、那一节才冒叶；叶节此后固定在株高 n.frac 处，
   * 不再随茎长高往上滑（原先 hAbs = frac*hFrac ⇒ 整片叶连同叶柄一路平移，很假）。
   * 叶柄先从茎上抽出，小叶再展开；叶基随茎切线，梢端与小叶各自滞后摆动。 */
  const amp = 0.22 + 0.78 * E;
  P.nodes.forEach(({ pg, fg, petOut, petIn, n, term, l1, l2 }) => {
    const hAbs = n.frac;                      // 固定节位（相对最终株高）
    const [x, y] = stemPoint(hAbs, t);
    const ang = stemAngle(hAbs, t);           // 茎切线
    const tt = t - hAbs * WAVE;               // 该高度的风时刻：下部先动、上部晚到
    const oPet = ease(seg(hFrac, n.frac, n.frac + 0.08));
    const oLeaf = ease(seg(hFrac, n.frac + 0.02, n.frac + 0.14));
    const op = ease(seg(hFrac, n.frac, n.frac + 0.035));

    const elev = 30 - 8 * n.frac;
    const sway = (W(tt, n.ph) * 2.2 + FLUT(tt, n.ph) * 0.7) * amp * (0.35 + 0.65 * n.frac);
    const baseDeg = n.side > 0 ? (-elev + ang + sway) : (elev + ang + sway);

    // 叶柄/叶轴弯曲（正值=向下垂）：静止时略微下垂，阵风里梢端再滞后摆动
    const bendRad = (2 + 6 * amp + (W(tt - 0.12, n.ph + 0.8) * 2.6 + FLUT(tt - 0.12, n.ph + 1.6) * 0.9) * amp * (0.4 + 0.6 * n.frac)) * Math.PI / 180;
    const sz = n.size * (0.55 + 0.45 * hFrac);
    // 叶柄从茎边缘抽出（不是从茎中心线），留有清楚的叶腋，不会像从茎里穿到对侧
    const ox = (3.0 - 1.5 * hAbs) * (0.42 + 0.58 * hFrac) * 0.9 / sz;
    const L = 11 * (0.42 + 0.58 * oPet) - ox;
    const arc = petioleArc(Math.max(2, L), bendRad);
    const dStr = `M${ox.toFixed(2)},0 Q${(ox + arc.qx).toFixed(2)},0 ${(ox + arc.p2x).toFixed(2)},${arc.p2y.toFixed(2)}`;
    petOut.setAttribute('d', dStr);
    petIn.setAttribute('d', dStr);

    const outT = `translate(${x.toFixed(2)},${y.toFixed(2)}) rotate(${baseDeg.toFixed(2)}) scale(${(n.side * sz).toFixed(3)},${sz.toFixed(3)})`;
    pg.setAttribute('transform', outT);
    fg.setAttribute('transform', outT);
    pg.setAttribute('opacity', op.toFixed(3));
    fg.setAttribute('opacity', op.toFixed(3));

    // 三片小叶：叶柄中点各一片（±张开），梢端一片（顺着梢端弯角）
    const bendDeg = bendRad * 180 / Math.PI;
    const midDeg = Math.atan2(arc.p2y, arc.p2x) * 180 / Math.PI;
    const mx = ox + 0.5 * arc.qx + 0.25 * arc.p2x;
    const my = 0.25 * arc.p2y;
    const openDeg = 8 + 34 * oLeaf;                // 未展开时贴轴，长开后 ±42°
    const kB = 0.32 + 0.68 * oLeaf;
    const f = (k, dly) => (W(tt - dly, n.ph + k) * 1.7 + FLUT(tt - dly, n.ph + k * 2.3) * 1.1) * amp * (0.35 + 0.65 * n.frac);
    const setLeaf = (el, px, py, rotDeg, k, dly) => {
      const fl = f(k, dly);
      el.setAttribute('transform',
        `translate(${px.toFixed(2)},${py.toFixed(2)}) rotate(${(rotDeg + fl).toFixed(2)}) skewY(${clampN(fl * 0.4, -2.8, 2.8).toFixed(2)}) scale(${kB.toFixed(3)})`);
    };
    setLeaf(l1, mx, my, -openDeg + midDeg, 1.9, 0.10);
    setLeaf(l2, mx, my, openDeg + midDeg, 3.1, 0.15);
    setLeaf(term, ox + arc.p2x, arc.p2y, bendDeg, 0.6, 0.04);
  });

  /* 花：花托 → 花苞 → 逐层开瓣 */
  const budScale = 0.30 + 0.70 * ease(seg(g, 0.50, 0.80));
  const open = backOut(seg(g, 0.76, 0.99), 0.9);
  P.receptacle.setAttribute('transform', `translate(${ax.toFixed(2)},${(ay + 7).toFixed(2)}) scale(${(0.4 + 0.6 * budScale).toFixed(3)})`);
  P.receptacle.setAttribute('opacity', seg(g, 0.50, 0.62).toFixed(3));

  // 花头：随茎尖走，但角度比茎切线晚 0.10s 且只跟 0.82 —— 花头保持微微朝上，
  // 不是跟着茎一起大幅甩头（甩头就是之前「摇晃很怪异」的主因）
  const headLag = 0.10;
  const headAng = stemAngle(hFrac, t - headLag) * 0.82
    + (W(t - headLag, 1.4) * 1.1 + FLUT(t - headLag, 1.4) * 0.25) * amp + sp * 5;
  P.flower.setAttribute('transform',
    `translate(${ax.toFixed(2)},${ay.toFixed(2)}) rotate(${headAng.toFixed(2)}) scale(${(1.04 * budScale).toFixed(3)},${(1.04 * budScale * 0.88).toFixed(3)})`);
  P.flower.setAttribute('opacity', seg(g, 0.50, 0.57).toFixed(3));

  P.petals.forEach((p) => {
    const lo = ease(seg(open, p.L.delay, 1)) + Math.max(0, open - 1) * 1.5;
    // 逐瓣延迟：外层先动、内层跟上，绕一圈的相位差让花冠起伏而不是整朵一起转
    const lag = 0.06 + 0.07 * p.li + (p.a / 360) * 0.05;
    const tp = t - lag;
    const fl = (W(tp, p.ph) * 1.0 + FLUT(tp, p.ph) * 0.5) * amp * lo;
    const breath = 1 + 0.012 * Math.sin(TAU * 0.6 * tp + p.ph * 1.7) * lo;
    const k = (0.5 + 0.5 * lo) * p.jit * (1 + 0.12 * (-Math.cos(p.a * Math.PI / 180))) * breath;
    const sk = clampN(fl * 0.8, -3, 3); // 瓣尖轻微滞后于瓣根（shear 近似弯曲）
    const tr = `rotate(${(p.a * lo).toFixed(2)}) translate(0,${(-p.L.r * lo).toFixed(2)}) rotate(${(p.L.tilt * lo + fl).toFixed(2)}) skewX(${sk.toFixed(2)}) scale(${(k * p.L.sx).toFixed(3)},${(k * p.L.sy).toFixed(3)})`;
    p.g.setAttribute('transform', tr);
    p.clip.setAttribute('transform', tr);
  });

  const oc = clamp01(open);
  P.under.setAttribute('transform', `scale(${(0.55 + 0.45 * oc).toFixed(3)})`);
  P.back.setAttribute('transform', `scale(${(0.55 + 0.45 * oc).toFixed(3)})`);
  P.core.setAttribute('transform', `scale(${(0.4 + 0.6 * oc).toFixed(3)})`);
  P.shell.setAttribute('opacity', (1 - seg(open, 0.04, 0.46)).toFixed(3));
  P.shell.setAttribute('transform', `scale(${(0.86 + 0.14 * oc).toFixed(3)},${(1 - 0.12 * oc).toFixed(3)})`);
  P.shellHi.setAttribute('opacity', (1 - seg(open, 0.04, 0.40)).toFixed(3));
  P.sepals.forEach(({ g: sg2, a }) => {
    sg2.setAttribute('transform', `rotate(${a}) translate(0,-2) scale(${(1 - 0.25 * oc).toFixed(3)})`);
    sg2.setAttribute('opacity', (1 - 0.80 * oc).toFixed(2));
  });

  /* 花受光跟着窗光走 */
  P.toonLight.setAttribute('gradientTransform', `translate(${((lx - 4) * 0.9 / G).toFixed(2)},0)`);
  P.lightRect.setAttribute('opacity', (0.72 + 0.28 * lum).toFixed(3));
  P.rimRect.setAttribute('opacity', (0.80 + 0.20 * lum).toFixed(3));

  /* 浮尘 */
  P.motes.forEach((m) => {
    const u = (t / LOOP + m.ph) % 1;
    const gx = E * 20 * Math.sin(TAU * 0.2 * t + m.ph * 5);
    m.el.setAttribute('cx', (m.x + Math.sin(TAU * u + m.ph * 9) * m.drift * 0.5 + gx).toFixed(2));
    m.el.setAttribute('cy', (m.y0 - u * 52).toFixed(2));
    m.el.setAttribute('opacity', (Math.sin(Math.PI * u) * (0.45 + 0.45 * lum)).toFixed(3));
  });

  /* 整体：镜头 + 弹性（挤压拉伸） */
  const s = Math.max(-1.4, Math.min(1.4, sp));
  P.plantWrap.setAttribute('transform',
    `translate(${BX},${BY.toFixed(2)}) scale(${(G * (1 + 0.045 * s)).toFixed(4)},${(G * (1 - 0.045 * s)).toFixed(4)}) translate(-150,${-SOIL})`);
  P.ground.setAttribute('cx', (150 + (ax - 150) * 0.12).toFixed(2));
}

/* ───────────────────────── 全屏花房 ───────────────────────── */

let stage = null; // { el, P, raf, g, ... }

/** 生长参数 g → 阶段序号 */
function stageIndexOf(g) {
  let idx = 0;
  for (let i = 0; i < STAGES.length; i++) if (g >= STAGES[i].at - 1e-4) idx = i;
  return idx;
}

function buildStage(speciesId = 'rose') {
  const sp = SPECIES[speciesId] || SPECIES.rose;
  const eyebrow = sp.name.split('').join(' ');
  const el = document.createElement('div');
  el.className = 'bloom-stage';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', sp.entryLabel);
  el.innerHTML = `
    <div class="bloom-stage__top">
      <span class="bloom-stage__eyebrow">${eyebrow} · 第 1 株</span>
      <button class="bloom-stage__close" type="button" aria-label="关闭">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </div>
    <div class="bloom-stage__garden"></div>
    <div class="bloom-stage__info">
      <div class="bloom-stage__day" data-role="day">第 1 天</div>
      <div class="bloom-stage__name">${sp.name}</div>
      <div class="bloom-stage__hair"></div>
      <div class="bloom-stage__copy"><span data-role="copyA">埋在土里，还没醒</span><span data-role="copyB" class="off"></span></div>
      <div class="bloom-stage__path" data-role="path">
        ${STAGES.map((s) => `<button class="bloom-node" type="button"><i class="bloom-node__dot"></i><span class="bloom-node__name">${s.name}</span></button>`).join('')}
      </div>
      <div class="bloom-stage__demo">
        <button class="bloom-stage__play" type="button" aria-label="重播生长">
          <svg viewBox="0 0 10 10" width="10" height="10"><path d="M0 0 L10 5 L0 10 Z" fill="currentColor"/></svg>
        </button>
        <span class="bloom-stage__demo-tag">生 长 演 示 · 正 式 版 隐 藏</span>
      </div>
    </div>`;
  document.body.appendChild(el);

  const garden = el.querySelector('.bloom-stage__garden');
  const P = assemble(garden, sp);
  const nodes = [...el.querySelectorAll('.bloom-node')];

  return {
    el, P, nodes,
    garden,
    species: sp.id,
    dayEl: el.querySelector('[data-role="day"]'),
    copyA: el.querySelector('[data-role="copyA"]'),
    copyB: el.querySelector('[data-role="copyB"]'),
    // 演示态：g 由时间轴提供；玩法定稿后换成真实数据
    g: 0, playing: false, playFrom: 0, playStart: 0, tweenTo: null,
    sp: 0, sv: 0, lastNow: 0, lastStage: -1, lastEntryStage: null, copyFlip: false, raf: 0,
  };
}

function paintStage() {
  if (!stage) return;
  const s = stage;
  const t = ((performance.now() / 1000) % LOOP + LOOP) % LOOP;
  renderPlant(s.P, s.g, t, s.sp);

  // 文案与阶段高亮（阶段变了才动 DOM）
  const idx = stageIndexOf(s.g);
  if (idx !== s.lastStage) {
    const st = STAGES[idx];
    s.copyFlip = !s.copyFlip;
    // 文字写进即将显示的那一层
    (s.copyFlip ? s.copyB : s.copyA).textContent = st.copy;
    s.copyA.classList.toggle('off', s.copyFlip);
    s.copyB.classList.toggle('off', !s.copyFlip);
    s.nodes.forEach((n, i) => {
      n.className = 'bloom-node' + (i < idx ? ' bloom-node--on' : '') + (i === idx ? ' bloom-node--now' : '');
    });
    s.lastStage = idx;
  }
  const day = 1 + Math.round(s.g * 11);
  const dayText = `第 ${day} 天`;
  if (s.dayEl.textContent !== dayText) s.dayEl.textContent = dayText;

  // 顶栏迷你图标：g 跨过阈值才换一次形态（花房关闭后保留最后形态）
  const entryKey = entryStageOfG(s.g);
  if (entryKey !== s.lastEntryStage) {
    s.lastEntryStage = entryKey;
    updateBloomEntry({ species: s.species, stageKey: entryKey });
  }
}

function frame(now) {
  if (!stage) return;
  const s = stage;
  const dt = Math.min(0.05, (now - s.lastNow) / 1000 || 0);
  s.lastNow = now;
  // 阻尼弹簧（点击回弹）
  s.sv += (-190 * s.sp - 13 * s.sv) * dt;
  s.sp += s.sv * dt;
  if (s.playing) {
    const k = Math.min(1, (now - s.playStart) / PLAY_MS);
    const e = k * k * (3 - 2 * k);
    s.g = s.playFrom + (1 - s.playFrom) * e;
    if (k >= 1) { s.g = 1; s.playing = false; }
  }
  if (s.tweenTo) {
    const k = Math.min(1, (now - s.tweenTo.t0) / 620);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    s.g = s.tweenTo.from + (s.tweenTo.to - s.tweenTo.from) * e;
    if (k >= 1) { s.g = s.tweenTo.to; s.tweenTo = null; }
  }
  paintStage();
  s.raf = requestAnimationFrame(frame);
}

function playFrom0() {
  if (!stage) return;
  const s = stage;
  s.tweenTo = null;
  if (s.g > 0.985) s.g = 0;
  s.playFrom = s.g;
  s.playStart = performance.now();
  s.playing = true;
}

function jumpToStage(i) {
  if (!stage) return;
  stage.playing = false;
  stage.tweenTo = { from: stage.g, to: STAGES[i].at, t0: performance.now() };
}

function onStageKey(e) {
  if (e.key === 'Escape') closeBloomStage();
}

/** 视口变化（横竖屏 / 地址栏收放）后重算环境层位移比例 */
function onStageResize() {
  if (!stage) return;
  stage.P.ambScale = readAmbScale(stage.garden);
}

export function openBloomStage(speciesId = 'rose') {
  if (stage) return;
  stage = buildStage(speciesId);
  document.body.style.overflow = 'hidden';
  stage.el.querySelector('.bloom-stage__close').addEventListener('click', closeBloomStage);
  stage.el.querySelector('.bloom-stage__play').addEventListener('click', playFrom0);
  stage.P.svg.addEventListener('pointerdown', (e) => { e.preventDefault(); stage.sv -= 7.5; });
  stage.nodes.forEach((n, i) => n.addEventListener('click', () => jumpToStage(i)));
  document.addEventListener('keydown', onStageKey);
  window.addEventListener('resize', onStageResize);
  requestAnimationFrame(() => stage.el.classList.add('bloom-stage--show'));

  if (isFxEnabled()) {
    // 动效开：自动播一遍，然后停在盛放继续随风
    stage.lastNow = performance.now();
    setTimeout(() => { if (stage) playFrom0(); }, 420);
    stage.raf = requestAnimationFrame(frame);
  } else {
    // 降级：静态停在盛放（画法不变，只是不动）
    stage.g = 1;
    paintStage();
  }
}

export function closeBloomStage() {
  if (!stage) return;
  const el = stage.el;
  if (stage.raf) cancelAnimationFrame(stage.raf);
  document.removeEventListener('keydown', onStageKey);
  window.removeEventListener('resize', onStageResize);
  document.body.style.overflow = '';
  stage = null;
  el.classList.remove('bloom-stage--show');
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
}

/** 花房是否开着（app.js 的卸载/退后台可据此决定要不要收） */
export function isBloomStageOpen() {
  return !!stage;
}

/* ───────────────────────── 顶栏入口 ───────────────────────── */

/*
 * 花种注册表：名称 / 入口 aria 文案 / 4 个形态（每个形态一张独立 46×46 迷你 SVG）。
 * 以后加郁金香、百合等只需在 SPECIES 里追加一项，顶栏与花房头部都从注册表取；
 * 迷你图标沿用现有迷你花配色（LEAF_LINE #34533a、花房樱粉/香槟金体系），
 * 刻意不引用 App 的 semantic token。
 */
const MPETAL = 'M0,0 C-4.5,-1 -7.5,-5.5 -6.6,-10.5 C-5.6,-13 -1.8,-13.6 0,-12 C1.8,-13.6 5.6,-13 6.6,-10.5 C7.5,-5.5 4.5,-1 0,0 Z';
const MINIS = [{ n: 5, off: 0, r: 5.2, fill: '#f3a3bd' }, { n: 3, off: 30, r: 2.6, fill: '#e883a4' }];

function miniPetalsMarkup() {
  let out = '';
  MINIS.forEach((L) => {
    for (let i = 0; i < L.n; i++) {
      out += `<g transform="rotate(${L.off + i * 360 / L.n}) translate(0,${-L.r})">`
        + `<path d="${MPETAL}" fill="${PLINE}" stroke="${PLINE}" stroke-width="2.3" stroke-linejoin="round"/>`
        + `<path d="${MPETAL}" fill="${L.fill}"/></g>`;
    }
  });
  out += '<circle cx="0" cy="-1.5" r="2.1" fill="#a03f5e"/>';
  return out;
}

/** 土堆底座：4 个形态共用，保持顶栏落点一致 */
const ENTRY_EARTH = `<path d="M13.5,44.6 C16.5,40.6 29.5,40.6 32.5,44.6 Z" fill="#8f6551" stroke="#553628" stroke-width="1.3" stroke-linejoin="round"/>`;
const ENTRY_LEAF = 'M0,0 C3,-5.5 10,-8 15,-5.5 C12.5,-.5 6.5,2.5 0,0 Z';

/** 迷你叶片（与既有盛放迷你花里的两片叶同形同色） */
function miniLeaf(tx, ty, rot, scale) {
  return `<g transform="translate(${tx},${ty}) rotate(${rot}) scale(${scale})">`
    + `<path d="${ENTRY_LEAF}" fill="#3d5c40" stroke="#3d5c40" stroke-width="1.5" stroke-linejoin="round"/>`
    + `<path d="${ENTRY_LEAF}" fill="#6f9e66"/></g>`;
}

/** 苗的子叶（圆叶，沿用花房子叶 LEAF_LINE / 嫩绿 / 高光） */
function sproutCotyl(x, rot) {
  return `<g transform="translate(${x},29) rotate(${rot})">`
    + `<ellipse cx="0" cy="-4.6" rx="3" ry="4.8" fill="${LEAF_LINE}" stroke="${LEAF_LINE}" stroke-width="1.8"/>`
    + `<ellipse cx="0" cy="-4.6" rx="2.1" ry="3.9" fill="#8fb37c"/>`
    + `<path d="M-1.1,-6.9 C-1.5,-5.2 -1.4,-3.6 -0.8,-2.3" fill="none" stroke="#c3e0ae" stroke-width="1.2" stroke-linecap="round"/>`
    + `<path d="M0,-1.4 L0,-6.4" stroke="#6f9e66" stroke-width=".9" stroke-linecap="round"/>`
    + '</g>';
}

/** 种子：土面一点种壳（静态，不挂 sway） */
const ENTRY_SEED_INNER = `
  <path d="M23,33.6 C27.8,35 29.8,39.6 23,43.4 C16.2,39.6 18.2,35 23,33.6 Z" fill="#6e4f38" stroke="#6e4f38" stroke-width="2" stroke-linejoin="round"/>
  <path d="M23,33.6 C27.8,35 29.8,39.6 23,43.4 C16.2,39.6 18.2,35 23,33.6 Z" fill="#cfa67c"/>
  <path d="M23,33.6 C27.8,35 29.8,39.6 23,43.4 Z" fill="#a9825c"/>
  <path d="M19.6,38.2 C20.3,36.6 21.3,35.6 22.6,35.1" fill="none" stroke="#f3dec4" stroke-width="1.5" stroke-linecap="round"/>
  ${ENTRY_EARTH}`;

/** 苗：短茎 + 两片子叶 + 一点小真叶（静态，不挂 sway） */
const ENTRY_SPROUT_INNER = `
  <path d="M23,42.6 C22.6,37.4 23.2,32.2 23,27.4" fill="none" stroke="#3d5c40" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M23,42.6 C22.6,37.4 23.2,32.2 23,27.4" fill="none" stroke="#6f9e66" stroke-width="1.8" stroke-linecap="round"/>
  ${sproutCotyl(22.7, -55)}
  ${sproutCotyl(23.3, 55)}
  <path d="M23,28 C25.5,25.5 25.3,22.7 23,20.8 C20.7,22.7 20.5,25.5 23,28 Z" fill="#6f9e66" stroke="${LEAF_LINE}" stroke-width="1.4" stroke-linejoin="round"/>
  <path d="M23,26 L23,22.2" fill="none" stroke="#c3e0ae" stroke-width="1.1" stroke-linecap="round"/>
  ${ENTRY_EARTH}`;

/** 苞：茎叶 + 闭合花苞（挂 sway） */
const ENTRY_BUD_INNER = `
  <g class="bloom-entry__sway">
    <path d="M23,42.6 C22.3,35 23.4,25 23,15.2" fill="none" stroke="#3d5c40" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M23,42.6 C22.3,35 23.4,25 23,15.2" fill="none" stroke="#6f9e66" stroke-width="1.9" stroke-linecap="round"/>
    ${miniLeaf(23, 38, -26, 0.82)}
    ${miniLeaf(23, 32, -154, 0.78)}
    <g transform="translate(23,14.2)">
      <path d="M0,-10.2 C3.8,-8 4.8,-1.8 2.4,3.6 C1.3,5.9 -1.3,5.9 -2.4,3.6 C-4.8,-1.8 -3.8,-8 0,-10.2 Z" fill="#c9607f" stroke="${PLINE}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M-1.8,-5.8 C-2.8,-2.6 -2.7,0.8 -1.2,3.8" fill="none" stroke="#f7b9cd" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M-0.7,5.2 C-4,4.6 -6,2.2 -5.6,-0.6 C-3.2,0.8 -1.4,2.8 -0.7,5.2 Z" fill="#6f9e66" stroke="${LEAF_LINE}" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M0.7,5.2 C4,4.6 6,2.2 5.6,-0.6 C3.2,0.8 1.4,2.8 0.7,5.2 Z" fill="#6f9e66" stroke="${LEAF_LINE}" stroke-width="1.4" stroke-linejoin="round"/>
    </g>
  </g>
  ${ENTRY_EARTH}`;

/** 花：沿用现有盛放玫瑰图形（形状/配色不改，挂 sway） */
const ENTRY_BLOOM_INNER = `
  <g class="bloom-entry__sway">
    <path d="M23,43 C22.4,36 23.3,29 23,21" fill="none" stroke="#3d5c40" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M23,43 C22.4,36 23.3,29 23,21" fill="none" stroke="#6f9e66" stroke-width="1.9" stroke-linecap="round"/>
    ${miniLeaf(23, 40, -26, 0.86)}
    ${miniLeaf(23, 36, -154, 0.92)}
    <g transform="translate(23,20) scale(0.62)" data-role="miniFlower">${miniPetalsMarkup()}</g>
  </g>
  ${ENTRY_EARTH}`;

const entrySvg = (form, inner) => `<svg viewBox="0 0 46 46" xmlns="${NS}" aria-hidden="true" data-form="${form}">${inner}</svg>`;

export const SPECIES = {
  rose: {
    id: 'rose',
    name: '玫瑰',
    entryLabel: '你们的花',
    stages: {
      seed: { label: '种子', sway: false, svg: entrySvg('seed', ENTRY_SEED_INNER) },
      sprout: { label: '幼苗', sway: false, svg: entrySvg('sprout', ENTRY_SPROUT_INNER) },
      bud: { label: '花苞', sway: true, svg: entrySvg('bud', ENTRY_BUD_INNER) },
      bloom: { label: '盛放', sway: true, svg: entrySvg('bloom', ENTRY_BLOOM_INNER) },
    },
  },
};

/** 当前顶栏入口状态：{ species, stage, svg } */
let entryCurrent = null;

/** 形态切换是否允许做 180ms 过渡（e2e-stable / 弱动效 / 关特效时直接换，保持静止） */
function entryMotionAllowed() {
  if (document.documentElement.classList.contains('e2e-stable')) return false;
  if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  return isFxEnabled();
}

/** 换图：允许动效时用两层叠化 + 轻微放大回弹（一次性 CSS 动画，animationend 清旧层，无定时器） */
function replaceEntryArt(art, st) {
  const animate = !!entryCurrent && !!entryCurrent.svg && entryMotionAllowed();
  if (!animate) {
    art.innerHTML = st.svg;
    return;
  }
  const oldLayer = document.createElement('span');
  oldLayer.className = 'bloom-entry__layer bloom-entry__layer--out';
  oldLayer.setAttribute('aria-hidden', 'true');
  oldLayer.innerHTML = entryCurrent.svg;
  const nextLayer = document.createElement('span');
  nextLayer.className = 'bloom-entry__layer bloom-entry__layer--in';
  nextLayer.innerHTML = st.svg;
  art.innerHTML = '';
  art.appendChild(oldLayer);
  art.appendChild(nextLayer);
  const finish = (e) => {
    if (e && e.target !== nextLayer) return;
    nextLayer.removeEventListener('animationend', finish);
    nextLayer.removeEventListener('animationcancel', finish);
    if (oldLayer.parentNode) oldLayer.parentNode.removeChild(oldLayer);
    nextLayer.classList.remove('bloom-entry__layer--in');
  };
  nextLayer.addEventListener('animationend', finish);
  nextLayer.addEventListener('animationcancel', finish);
}

/**
 * 按花种 + 形态生成顶栏入口（名称 / aria / 4 形态迷你 SVG 全部来自 SPECIES）。
 * 幂等：同一 species + stage 且 DOM 已在时不再改 DOM（避免每帧/对账无谓重绘）。
 */
export function renderBloomEntry(speciesId = 'rose', stageKey = 'seed') {
  const btn = document.getElementById('bloomEntry');
  const art = document.getElementById('bloomEntryArt');
  if (!btn || !art) return null;
  const sp = SPECIES[speciesId] || SPECIES.rose;
  const key = sp.stages[stageKey] ? stageKey : 'seed';
  const st = sp.stages[key];
  btn.hidden = false;

  const same = !!entryCurrent && entryCurrent.species === sp.id && entryCurrent.stage === key;
  if (same && art.querySelector('svg')) return { species: sp.id, stage: key };

  btn.dataset.bloomSpecies = sp.id;
  btn.dataset.bloomStage = key;
  btn.setAttribute('aria-label', `${sp.entryLabel}：${sp.name} · ${st.label}`);
  replaceEntryArt(art, st);
  entryCurrent = { species: sp.id, stage: key, svg: st.svg };
  return { species: sp.id, stage: key };
}

/**
 * 独立更新入口：以后真实玩法数据接入只换调用方（传 stageKey，或传 g 自动落形态）。
 * 例：updateBloomEntry({ species: 'rose', stageKey: 'bud' })
 */
export function updateBloomEntry({ species = 'rose', stageKey, g } = {}) {
  const key = stageKey || (typeof g === 'number' ? entryStageOfG(g) : 'seed');
  return renderBloomEntry(species, key);
}

/**
 * 初始化顶栏入口：显示当前形态的迷你花（初始为种子），点击打开全屏花房。
 * 幂等：重复调用只绑定一次。
 */
export function initBloom() {
  const btn = document.getElementById('bloomEntry');
  const art = document.getElementById('bloomEntryArt');
  if (!btn || !art) return;
  if (btn.dataset.bloomReady === '1') return;
  btn.dataset.bloomReady = '1';
  btn.addEventListener('click', () => openBloomStage());
  renderBloomEntry('rose', 'seed');
}
