/**
 * 你们的花 —— 真实养花玩法 + 花谱（2026-12-15，测试通道 3.10.13 版）
 *
 * 一、玩法（由真实待办数据驱动，双人共享一个花房钱包 + 同一株花）
 *   · 每株花需 30 点养分：水滴 1 滴 = +1，化肥 1 份 = +3；g = min(1, 养分 / 30)
 *   · 每日登录（每账号每天 +1 水滴）、新建待办（每个首次 +1 化肥，每天前 3 个）、
 *     完成待办（每个首次 +2 化肥，取消后再完成不重复；每天前 3 个）—— 全部由
 *     服务端原子 RPC 入账（supabase/migration-bloom-gameplay.sql），前端只展示轻提示。
 *   · 手动浇灌：花名上方两枚资源按钮（水滴 ×N / 化肥 ×N），数量常驻；
 *     0 时置灰并轻提示，养分满 30（盛放）后按钮置灰防误消耗。
 *   · 差 1~2 点满 30 时仍可喂化肥：立刻盛放，超出 1~2 点记为「下一株余粮」，
 *     下一株落土时继承为初始养分（继承不改变「待盛开」状态 —— 是否开始养看 fed）。
 *   · 盛放入谱：养分满 30 出现「轻触花朵，收进花谱」→ 点花出小卡片
 *     （花名 · 第 N 次入谱 / 花语 / 日期 / 已入谱印章）→ 点「收进花谱」飞进左上书本按钮。
 *     不点就一直盛放：不催促、不自动重置、不枯萎。
 *   · 种子袋：入谱后若仍有未解锁品种 → 出现种子袋；点开随机抽 1 个未解锁品种
 *     （不花钱、不重复、不落空）直接落土，花谱立即出现该品种卡片。
 *     全部解锁后不再出现种子袋 → 引导去花谱从已解锁品种自选下一株，选中即种下。
 *   · 花谱：左上书本按钮（有新解锁时亮金点）；只列已解锁卡片（迷你盛放图标、花名、
 *     花语、状态 待盛开/正在养/已盛开、首次入谱日期、盛开次数）+ 末尾一张留白卡
 *     （四句文案轮换）；不固定格数、不显示 x/5、不露未解锁信息。
 *   · 彻底移除「第几天」与 13 秒自动演示时间轴（旧演示控件/文案不得复活）。
 *
 * 二、画法（沿用 2026-12-14 定的「三渲二 + 风动」，参考原神植被的做法）
 *   · 色阶着色：明暗交界是一条硬边，整朵花按一个球面受光（不是物理光照）
 *   · 反面外扩描边：每个形状先垫一层加粗深色副本，non-scaling-stroke 保证缩放时等宽
 *   · 逆光透射：花心厚而深、瓣缘薄而亮（径向硬边渐变）
 *   · 风动（2026-12-15 重做，去「僵直位移」）：
 *     - 茎的弯力按高度延迟传播（WAVE=0.22s）：根部先动、梢部滞后跟上
 *     - 慢摆/细颤分开：茎干只吃 5s 一个来回的慢风（0.2Hz 为主 + 很轻 0.6Hz），
 *       叶尖/小叶/瓣尖才叠加小幅 0.8/1.4Hz 细颤 —— 高频不进茎干，整株不再抖
 *     - 叶节固定在株高 n.frac 处；叶柄从茎边缘抽出并带弯曲；花头角度比茎切线晚 0.10s
 *       且只跟 0.82（保持朝上不甩头）；花瓣逐瓣延迟
 *   · 五朵花：玫瑰（原画法原参数逐字保留，外观不走样）、郁金香（珊瑚橙红杯状）、
 *     百合（奶白 + 香槟金六出星形）、向日葵（暖黄舌状花瓣 + 深棕花盘）、
 *     桔梗（蓝紫五裂星形，闭合期是气球状花苞）。
 *   · 弹性：点植株/浇灌用阻尼弹簧的挤压拉伸。
 *
 * 三、降级与测试环境动效（与 reveal-card / achievements 同一原则）
 *   · isFxEnabled() 为假（E2E 默认 __e2e_fx_off=1）或 prefers-reduced-motion 时：
 *     不跑 rAF、不做过渡/特效 —— 静态停在当前真实 g，浇灌/入谱/抽奖/选种全部瞬时完成
 *     （功能完全不变，只是不动）。
 *   · 测试环境会给 <html> 挂 .e2e-stable（Appium idle 依赖顶栏常驻动画静止），
 *     但它**不再关闭花房动效**：人工测试包同样需要流畅生长与浇灌反馈。
 *     花房实例在允许动效时挂 `.bloom-stage--motion`，style.css 只放行花房内明确列出的
 *     过渡/一次性特效；顶栏常驻动画与形态叠化仍保持静止（自动化 E2E 走 __e2e_fx_off=1 降级）。
 *   · 顶栏入口常驻动画仍只靠 CSS（5s 轻摆，仅苞/花挂 sway）；
 *     形态切换叠化 ~180ms 只在动效开且非 e2e-stable / 非 reduced-motion 时启用。
 *   · 顶栏不跑 rAF / setInterval 常驻循环；updateBloomEntry 只依据真实品种与真实 g。
 *   · 生长过渡：临界阻尼弹簧（K=49, C=14），每次浇灌都播放轻量特效（水滴/涟漪 或
 *     化肥颗粒/星光），跨阶段时再叠一层柔光；进度条/「养分 n / 30」按真实养分即时更新。
 *
 * 四、性能（2026-12-15 排查真机反馈时发现并修掉）
 *   窗光 / 光柱的高斯模糊原本在植株 SVG 内逐帧平移，手机 WebView 每帧重跑整屏模糊。
 *   现拆为三张独立合成层（.bloom-stage__ambient），内容静态只栅格化一次，
 *   逐帧只改层的 transform / opacity（GPU 合成，不重绘）⇒ 栅格降至约 2ms/帧。
 *
 * 五、测试环境陷阱（3.10.8 真机事故）
 *   测试包会给 <html> 挂 .e2e-stable，其全局 transition-duration: 1ms 规则叠上默认
 *   transition-property: all，会把每帧设的 SVG transform / d 属性拖进 CSS transition；
 *   style.css 已加 .bloom-stage 例外关掉过渡；别删那条规则。
 *   `.bloom-stage--motion` 的细分例外只恢复白名单里的 UI 过渡与一次性 FX 动画，
 *   绝不对 `.bloom-stage *` 全体放开 transition。
 *
 * 六、数据层契约
 *   db.js 的 bloomGetState / bloomDailyLogin / bloomTodoReward / bloomFeed / bloomArchive /
 *   bloomOpenSeedbag / bloomChooseSpecies / bloomMarkBookSeen 全部返回同一份状态快照：
 *     { wallet:{water,fertilizer}, state:{phase,species,nutrients,overflow,fed},
 *       book:[{species,unlockedAt,firstBloomAt,lastBloomAt,bloomCount,status}],
 *       newUnlock, lockedCount }
 *   测试环境另有 bloomTestReset（supabase/test-only/bloom-test-reset.sql，仅测试库）：
 *   重置为初始玫瑰 0 养分、花谱仅玫瑰、水滴/化肥各 60，返回同构快照。
 *   Realtime 订阅 bloom_wallet / bloom_state / bloom_book 三表，收到变更即刷新快照；
 *   回前台（visibilitychange）也会补拉一次 —— 双账号共享数据实时/刷新后一致。
 *
 * 配色刻意**不引用** App 的 semantic token：界面是樱粉，花也是樱粉会糊在一起。
 * 这里用中性米白底 + 香槟金强调，让花成为画面里唯一的暖色。
 */

import { isFxEnabled } from './theme.js';
import { isTestEnv } from './env-switch.js';
import { db } from './db.js';
import { supabase } from './supabase.js';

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

/** 每株花所需养分（满 30 盛放） */
export const NUTRIENT_MAX = 30;
/** 单个资源：水滴 +1 养分 / 1 滴；化肥 +3 养分 / 1 份 */
const FEED_GAIN = Object.freeze({ water: 1, fertilizer: 3 });

/** 顶栏迷你图标 4 形态阈值（按真实养分节点对齐：5 子叶破土 / 16 结出花苞 / 27 完全盛开） */
export const ENTRY_STAGE_THRESHOLDS = Object.freeze({
  sprout: 5 / NUTRIENT_MAX,
  bud: 16 / NUTRIENT_MAX,
  bloom: 27 / NUTRIENT_MAX,
});

/** 生长参数 g → 顶栏形态 key（'seed' | 'sprout' | 'bud' | 'bloom'） */
export function entryStageOfG(g) {
  if (g >= ENTRY_STAGE_THRESHOLDS.bloom) return 'bloom';
  if (g >= ENTRY_STAGE_THRESHOLDS.bud) return 'bud';
  if (g >= ENTRY_STAGE_THRESHOLDS.sprout) return 'sprout';
  return 'seed';
}

/**
 * 花房阶段文案：**按画面真实变化节点划分**（单位 = 养分点，1 点 = g 1/30）
 *  0–4   埋在土里（画面：土里只有种子）
 *  5–7   子叶破土（画面：细茎顶出两片圆子叶）
 *  8–15  真叶舒展、子叶渐退（画面：复叶长成，子叶淡出）
 *  16–22 结出花苞、紧闭（画面：花苞出现并长大，花瓣尚未展开）
 *  23–26 花瓣慢慢舒开（画面：花瓣从合拢到接近全开）
 *  27–30 开得正好（画面：完全盛开）
 * 文案阈值与 renderPlant 的真实动画窗口（0.13/0.15/0.29/0.50/0.76/0.99）一一对应，
 * 且不写「看不出颜色」这类与花苞美术（花苞阶段已带本品种花色）矛盾的描述。
 */
const STAGES = [
  { min: 0, copy: '埋在土里，还没醒' },
  { min: 5, copy: '顶出土了，先伸出两片子叶探探' },
  { min: 8, copy: '真叶一片片舒开，子叶慢慢退场' },
  { min: 16, copy: '枝头结出小花苞，还紧紧地合着' },
  { min: 23, copy: '花瓣慢慢舒开，就快开好了' },
  { min: 27, copy: '开得正好，就今天' },
];

/** 花谱末尾留白卡的四句轮换文案 */
export const BLANK_CARD_LINES = Object.freeze([
  '这里还空着，等一朵花来住。',
  '土已经松好了，种子还在路上。',
  '别急，下一朵花也在挑好日子。',
  '空花盆一只，先晒晒太阳。',
]);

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
const clampN = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ───────────────────────── 风 ───────────────────────── */

/** 主风（慢摆）：5s 一个来回的 0.2Hz 大摆 + 很轻的 0.6Hz 余波。
 *  茎干只吃这一种信号——高频只允许出现在叶尖/瓣尖（FLUT），否则整株会抖得像筛糠。 */
const W = (t, ph = 0) => 0.84 * Math.sin(TAU * 0.2 * t + ph * 0.9 + 0.5)
  + 0.16 * Math.sin(TAU * 0.6 * t + ph * 1.7 + 1.9);
/** 叶尖/花瓣细颤：只挂在末端（叶梢、小叶、瓣尖），不参与茎干；频率与幅度都压低 */
const FLUT = (t, ph) => 0.66 * Math.sin(TAU * 0.8 * t + ph * 2.7 + 0.4) + 0.34 * Math.sin(TAU * 1.4 * t + ph * 1.9);
/** 阵风包络：静止 → 缓慢起风 → 回落（1.5s 起、1.6s 落）：拂过的感觉，不是突袭 */
const GUST = (t) => 0.18 + 0.82 * ioCubic(seg(t, 0.7, 2.2)) * (1 - ioCubic(seg(t, 3.1, 4.7)));

/** 弯力从根部向梢部传播的延迟（秒）：梢部迟 0.22s 跟上 */
const WAVE = 0.22;

/** hAbs：相对「长成后的株高」的高度（0~1）；矮的时候弯得少 */
function stemPoint(hAbs, t) {
  const E = GUST(t);
  const tt = t - hAbs * WAVE;
  const bend = Math.pow(hAbs, 1.85) * (E * (7.2 + 3.0 * W(tt, 0.3)) + 1.0 * W(tt, 0.3));
  return [150 + Math.sin(hAbs * 2.5) * 2.0 * (1 - 0.35 * hAbs) + bend, SOIL - H * hAbs];
}
function stemAngle(hAbs, t) {
  const e = 0.02;
  const a = stemPoint(Math.max(0, hAbs - e), t);
  const b = stemPoint(Math.min(1, hAbs + e), t);
  return Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI;
}

/** 叶柄的弯曲：弧长 L、梢端相对根部转角 d（弧度）的二次贝塞尔近似 */
function petioleArc(L, d) {
  if (Math.abs(d) < 1e-4) return { p2x: L, p2y: 0, qx: L * 0.5 };
  const p2x = L * Math.sin(d) / d;
  const p2y = L * (1 - Math.cos(d)) / d;
  return { p2x, p2y, qx: p2x - p2y * Math.cos(d) / Math.sin(d) };
}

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

/* ───────────────────────── SVG 骨架（花头由各花种自己装配进 #bl-flower） ───────────────────────── */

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
      <g id="bl-flower"></g>
    </g>

    <g id="bl-baseFront"></g>
  </g>
</svg>`;

/* ───────────────────────── 环境光（独立合成层） ───────────────────────── */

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
function buildAmbient(host) {
  const svg = host.querySelector('svg');
  const layers = {};
  for (const { key, html } of AMBIENT_LAYERS) {
    const el = document.createElement('div');
    el.className = 'bloom-stage__ambient bloom-stage__ambient--' + key;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = html;
    host.insertBefore(el, svg);
    layers[key] = el;
  }
  return layers;
}

/** viewBox(390×560) 到 CSS 像素的缩放：环境层位移用 px 写在合成层上 */
const readAmbScale = (host) => {
  const r = host.getBoundingClientRect();
  return Math.min(r.width / 390, r.height / 560) || 1;
};

/* ───────────────────────── 花头：五种花各一套画法 ─────────────────────────
 * 公共部分（茎、复叶、子叶、花托、种子、土堆）由 assemble 装配；
 * 各花种只负责 #bl-flower 内部的 markup / build / render。
 * 玫瑰的 markup、构建与 render 公式与原实现逐字一致（外观不走样）。
 */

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

const ROSE_FLOWER_MARKUP = `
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
  <path id="bl-shellHi" d="M-4,-24 C-6,-16 -6,-8 -4,0" fill="none" stroke="#f7b9cd" stroke-width="2.4" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;

const FLOWER_BUILDERS = {
  /* ===== 玫瑰：原实现逐字迁移（markup / 变换公式 / 配色一律不动） ===== */
  rose: {
    markup: ROSE_FLOWER_MARKUP,
    build(flowerEl, $) {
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
        sepals, petals,
        under: $('bl-under'), back: $('bl-back'), core: $('bl-core'),
        shell: $('bl-shell'), shellHi: $('bl-shellHi'),
        toonLight: $('bl-toonLight'), lightRect: $('bl-lightRect'), rimRect: $('bl-rimRect'),
      };
    },
    render(P, env) {
      const { t, amp, open, lx, lum, G } = env;
      P.petals.forEach((p) => {
        const lo = ease(seg(open, p.L.delay, 1)) + Math.max(0, open - 1) * 1.5;
        const lag = 0.06 + 0.07 * p.li + (p.a / 360) * 0.05;
        const tp = t - lag;
        const fl = (W(tp, p.ph) * 1.0 + FLUT(tp, p.ph) * 0.5) * amp * lo;
        const breath = 1 + 0.012 * Math.sin(TAU * 0.6 * tp + p.ph * 1.7) * lo;
        const k = (0.5 + 0.5 * lo) * p.jit * (1 + 0.12 * (-Math.cos(p.a * Math.PI / 180))) * breath;
        const sk = clampN(fl * 0.8, -3, 3);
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
      P.toonLight.setAttribute('gradientTransform', `translate(${((lx - 4) * 0.9 / G).toFixed(2)},0)`);
      P.lightRect.setAttribute('opacity', (0.72 + 0.28 * lum).toFixed(3));
      P.rimRect.setAttribute('opacity', (0.80 + 0.20 * lum).toFixed(3));
    },
  },

  /* ===== 郁金香：珊瑚橙红杯状（三瓣重叠成苞，开放时左右两瓣向外转开） ===== */
  tulip: {
    markup: `
      <path d="M-2,6 C-12,8 -17,2 -15,-6 C-9,-5 -4,0 -2,6 Z" fill="#6f9e66" stroke="#34533a" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <path d="M2,6 C12,8 17,2 15,-6 C9,-5 4,0 2,6 Z" fill="#6f9e66" stroke="#34533a" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <g data-part="back"></g>
      <g data-part="left"></g>
      <g data-part="right"></g>
      <g data-part="center"></g>`,
    build(flowerEl) {
      const part = (n) => flowerEl.querySelector(`[data-part="${n}"]`);
      const tpl = 'M0,0 C-8,-4 -11,-16 -8,-28 C-6,-34 -2,-38 0,-40 C2,-38 6,-34 8,-28 C11,-16 8,-4 0,0 Z';
      const addPetal = (parent, fill, line, accent) => {
        const g = mk('g', {});
        g.appendChild(mk('path', { d: tpl, fill: line, stroke: line, 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
        g.appendChild(mk('path', { d: tpl, fill }));
        if (accent) accent(g);
        parent.appendChild(g);
        return g;
      };
      const back = addPetal(part('back'), '#e57650', '#a8432a', (g) => {
        g.appendChild(mk('path', { d: 'M-3,-8 C-5,-16 -4,-26 -1,-34', fill: 'none', stroke: '#ffc9a8', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-opacity': '.55', 'vector-effect': 'non-scaling-stroke' }));
      });
      const left = addPetal(part('left'), '#f29a6e', '#a8432a');
      const right = addPetal(part('right'), '#f29a6e', '#a8432a');
      const center = addPetal(part('center'), '#ef8356', '#a8432a', (g) => {
        g.appendChild(mk('path', { d: 'M-3,-8 C-5,-16 -4,-26 -1,-34', fill: 'none', stroke: '#ffd3b8', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-opacity': '.85', 'vector-effect': 'non-scaling-stroke' }));
        g.appendChild(mk('path', { d: 'M3,-30 C6,-24 7,-14 4,-4 C6,-14 5,-24 3,-30 Z', fill: '#c24e2c', 'fill-opacity': '.35' }));
      });
      return { back, left, right, center };
    },
    render(P, env) {
      const { t, amp, open } = env;
      const e = ease(clamp01(open));
      const fl = (W(t - 0.08, 1.1) * 1.3 + FLUT(t - 0.08, 1.1) * 0.7) * amp * e;
      P.back.setAttribute('transform', `translate(0,4) rotate(${(fl * 0.5).toFixed(2)}) scale(1.06,1.05)`);
      P.left.setAttribute('transform', `translate(-1,4) rotate(${(-17 * e + fl * 0.8).toFixed(2)})`);
      P.right.setAttribute('transform', `translate(1,4) rotate(${(17 * e + fl * 0.8).toFixed(2)})`);
      P.center.setAttribute('transform', `translate(0,4) rotate(${(fl * 0.35).toFixed(2)}) scale(0.9,1)`);
    },
  },

  /* ===== 百合：奶白 + 香槟金，六出星形 tepals + 金色花蕊 ===== */
  lily: {
    markup: `
      <path d="M-2,6 C-12,8 -18,3 -16,-5 C-10,-4 -4,0 -2,6 Z" fill="#6f9e66" stroke="#34533a" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <path d="M2,6 C12,8 18,3 16,-5 C10,-4 4,0 2,6 Z" fill="#6f9e66" stroke="#34533a" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <g data-part="tepals"></g>
      <g data-part="stamens"></g>`,
    build(flowerEl) {
      const tepalsHost = flowerEl.querySelector('[data-part="tepals"]');
      const stamenHost = flowerEl.querySelector('[data-part="stamens"]');
      const outerD = 'M0,0 C-7,-4 -11,-16 -8,-27 C-5,-35 -1,-38 0,-40 C1,-38 5,-35 8,-27 C11,-16 7,-4 0,0 Z';
      const innerD = 'M0,0 C-5,-4 -7,-15 -5,-25 C-3,-33 -1,-36 0,-38 C1,-36 3,-33 5,-25 C7,-15 5,-4 0,0 Z';
      const tepals = [];
      const angles = [0, 60, 120, 180, 240, 300];
      angles.forEach((a, i) => {
        const outer = i % 2 === 0;
        const d = outer ? outerD : innerD;
        const line = outer ? '#b79f74' : '#c4b086';
        const g = mk('g', {});
        g.appendChild(mk('path', { d, fill: line, stroke: line, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
        g.appendChild(mk('path', { d, fill: outer ? '#fffaf0' : '#f8ebd0' }));
        g.appendChild(mk('path', { d: 'M0,-4 C-1.5,-14 -1,-26 0,-34', fill: 'none', stroke: outer ? '#e6c67c' : '#d8b96f', 'stroke-width': 1.1, 'stroke-opacity': '.65', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
        if (outer) {
          g.appendChild(mk('path', { d: 'M-5,-10 C-8,-18 -7,-26 -3,-33', fill: 'none', stroke: '#ffffff', 'stroke-width': 1.6, 'stroke-opacity': '.85', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
        }
        tepalsHost.appendChild(g);
        tepals.push({ g, a, outer, i });
      });
      const stamens = [];
      for (let i = 0; i < 5; i++) {
        const g = mk('g', {});
        g.appendChild(mk('path', { d: 'M0,0 C-1,-6 -1.5,-13 0,-20', fill: 'none', stroke: '#c9a45c', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
        g.appendChild(mk('ellipse', { cx: 0, cy: -22, rx: 2.6, ry: 3.8, fill: '#d9a441', stroke: '#9a6b1e', 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke', transform: 'rotate(24 0 -22)' }));
        stamenHost.appendChild(g);
        stamens.push({ g, a: -44 + i * 22 });
      }
      const pistil = mk('g', {});
      pistil.appendChild(mk('path', { d: 'M0,2 L0,-16', fill: 'none', stroke: '#b8c98e', 'stroke-width': 2, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
      pistil.appendChild(mk('circle', { cx: 0, cy: -17, r: 2.2, fill: '#e7cf8a', stroke: '#a8873c', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }));
      stamenHost.appendChild(pistil);
      return { tepals, stamens, pistil };
    },
    render(P, env) {
      const { t, amp, open } = env;
      const e = ease(clamp01(open));
      P.tepals.forEach((p, idx) => {
        const tp = t - 0.04 - idx * 0.012;
        const fl = (W(tp, p.i * 0.9 + 0.6) * 1.1 + FLUT(tp, p.i * 0.9 + 1.3) * 0.6) * amp * e;
        const k = 0.55 + 0.45 * e;
        const tr = `rotate(${(p.a * e).toFixed(2)}) translate(0,${(-5 * e).toFixed(2)}) rotate(${(p.outer ? -4 * e + fl : 4 * e + fl).toFixed(2)}) scale(${(k * (p.outer ? 1.05 : 0.94)).toFixed(3)},${k.toFixed(3)})`;
        p.g.setAttribute('transform', tr);
      });
      const so = seg(e, 0.4, 0.9);
      P.stamens.forEach((st) => {
        st.g.setAttribute('transform', `rotate(${(st.a * e).toFixed(2)}) scale(${(0.5 + 0.5 * so).toFixed(3)})`);
        st.g.setAttribute('opacity', so.toFixed(3));
      });
      P.pistil.setAttribute('transform', `scale(${(0.5 + 0.5 * so).toFixed(3)})`);
      P.pistil.setAttribute('opacity', so.toFixed(3));
    },
  },

  /* ===== 向日葵：暖黄舌状花瓣（两层放射）+ 深棕花盘；闭合期是绿色花苞壳 ===== */
  sunflower: {
    markup: `
      <g data-part="calyx"></g>
      <g data-part="ray1"></g>
      <g data-part="ray2"></g>
      <g data-part="shell"></g>
      <g data-part="disc"></g>`,
    build(flowerEl) {
      const part = (n) => flowerEl.querySelector(`[data-part="${n}"]`);
      // 花萼：基部一圈绿萼片
      const calyx = part('calyx');
      [-50, -25, 0, 25, 50].forEach((deg) => {
        const g = mk('g', { transform: `translate(0,6) rotate(${deg})` });
        g.appendChild(mk('path', { d: 'M0,0 C-6,-3 -8,-10 0,-17 C8,-10 6,-3 0,0 Z', fill: '#3d5c40', stroke: '#3d5c40', 'stroke-width': 2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
        g.appendChild(mk('path', { d: 'M0,0 C-6,-3 -8,-10 0,-17 C8,-10 6,-3 0,0 Z', fill: '#6f9e66' }));
        calyx.appendChild(g);
      });
      // 闭合花苞壳（绿色）—— 开放时淡出
      const shell = part('shell');
      const shellD = 'M0,6 C-13,4 -18,-10 -13,-24 C-9,-34 -3,-36 0,-40 C3,-36 9,-34 13,-24 C18,-10 13,4 0,6 Z';
      shell.appendChild(mk('path', { d: shellD, fill: '#3d5c40', stroke: '#3d5c40', 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
      shell.appendChild(mk('path', { d: shellD, fill: '#7f9c5f' }));
      shell.appendChild(mk('path', { d: 'M-4,-8 C-7,-18 -5,-28 -1,-36', fill: 'none', stroke: '#b6d39a', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-opacity': '.8', 'vector-effect': 'non-scaling-stroke' }));
      // 舌状花瓣两层
      const ray1 = [];
      const ray2 = [];
      const petalD = 'M0,-10 C-6.5,-16 -7,-29 0,-40 C7,-29 6.5,-16 0,-10 Z';
      const mkRay = (parent, list, n, off, fill, line, sc, renderOrder) => {
        for (let i = 0; i < n; i++) {
          const g = mk('g', {});
          g.appendChild(mk('path', { d: petalD, fill: line, stroke: line, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
          g.appendChild(mk('path', { d: petalD, fill }));
          g.appendChild(mk('path', { d: 'M-2,-18 C-3,-24 -2,-30 0,-35', fill: 'none', stroke: '#fff0b8', 'stroke-width': 1.4, 'stroke-linecap': 'round', 'stroke-opacity': '.75', 'vector-effect': 'non-scaling-stroke' }));
          parent.appendChild(g);
          list.push({ g, a: off + i * 360 / n, sc, ph: (i * 0.61 + renderOrder) % 2.1 });
        }
      };
      mkRay(part('ray1'), ray1, 14, 0, '#f7c948', '#b2741a', 1.0, 0);
      mkRay(part('ray2'), ray2, 12, 15, '#f2b233', '#a46812', 0.82, 1.2);
      // 花盘：深棕 + 同心籽点
      const disc = part('disc');
      disc.appendChild(mk('circle', { cx: 0, cy: 0, r: 15, fill: '#3b2414', stroke: '#3b2414', 'stroke-width': 2.2, 'vector-effect': 'non-scaling-stroke' }));
      disc.appendChild(mk('circle', { cx: 0, cy: 0, r: 13.6, fill: '#5b3a22' }));
      disc.appendChild(mk('circle', { cx: 0, cy: 0, r: 9.5, fill: '#6c4527' }));
      disc.appendChild(mk('circle', { cx: 0, cy: 0, r: 5.2, fill: '#7a4f2c' }));
      const rings = [[11.2, 12], [7.6, 8], [3.8, 5]];
      rings.forEach(([rad, cnt], ring) => {
        for (let i = 0; i < cnt; i++) {
          const a = (i / cnt) * TAU + ring * 0.3;
          disc.appendChild(mk('circle', {
            cx: (Math.cos(a) * rad).toFixed(2), cy: (Math.sin(a) * rad).toFixed(2),
            r: ring === 0 ? 1.15 : 0.95, fill: ring === 1 ? '#3f2717' : '#8a5a33', opacity: '.9',
          }));
        }
      });
      return { shell, ray1, ray2, disc };
    },
    render(P, env) {
      const { t, amp, open } = env;
      const e = ease(clamp01(open));
      const kBase = 0.5 + 0.5 * e;
      const place = (p, i, offset) => {
        const tp = t - 0.05 - (i % 5) * 0.02 - offset;
        const fl = (W(tp, p.ph) * 1.1 + FLUT(tp, p.ph * 1.3) * 0.6) * amp * e;
        const k = kBase * p.sc * (1 + 0.02 * Math.sin(TAU * 0.6 * tp + p.ph * 2));
        p.g.setAttribute('transform', `rotate(${(p.a * e + fl).toFixed(2)}) translate(0,${(-3 * e).toFixed(2)}) scale(${(k * 1.04).toFixed(3)},${k.toFixed(3)})`);
      };
      P.ray1.forEach((p, i) => place(p, i, 0));
      P.ray2.forEach((p, i) => place(p, i, 0.08));
      const shellOp = 1 - seg(e, 0.10, 0.50);
      P.shell.setAttribute('opacity', shellOp.toFixed(3));
      P.shell.setAttribute('transform', `scale(${(0.9 + 0.1 * e).toFixed(3)})`);
      const discOp = seg(e, 0.22, 0.75);
      P.disc.setAttribute('opacity', discOp.toFixed(3));
      P.disc.setAttribute('transform', `scale(${(0.35 + 0.65 * discOp).toFixed(3)})`);
    },
  },

  /* ===== 桔梗：蓝紫五裂星形花；闭合期是气球状花苞（balloon） ===== */
  bellflower: {
    markup: `
      <g data-part="calyx"></g>
      <g data-part="petals"></g>
      <g data-part="balloon"></g>
      <g data-part="core"></g>`,
    build(flowerEl) {
      const part = (n) => flowerEl.querySelector(`[data-part="${n}"]`);
      const calyx = part('calyx');
      for (let i = 0; i < 5; i++) {
        const g = mk('g', { transform: `translate(0,4) rotate(${i * 72})` });
        g.appendChild(mk('path', { d: 'M0,0 C-3,-3 -4,-8 0,-13 C4,-8 3,-3 0,0 Z', fill: '#34533a', stroke: '#34533a', 'stroke-width': 1.8, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
        g.appendChild(mk('path', { d: 'M0,0 C-3,-3 -4,-8 0,-13 C4,-8 3,-3 0,0 Z', fill: '#6f9e66' }));
        calyx.appendChild(g);
      }
      const petalsHost = part('petals');
      const petD = 'M0,0 C-9,-2 -15,-11 -13,-21 C-11,-29 -4,-34 0,-38 C4,-34 11,-29 13,-21 C15,-11 9,-2 0,0 Z';
      const petals = [];
      for (let i = 0; i < 5; i++) {
        const g = mk('g', {});
        g.appendChild(mk('path', { d: petD, fill: '#463b8f', stroke: '#463b8f', 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
        g.appendChild(mk('path', { d: petD, fill: i % 2 === 0 ? '#9289e3' : '#7d73d4' }));
        g.appendChild(mk('path', { d: 'M-2,-8 C-5,-15 -4,-24 0,-31', fill: 'none', stroke: '#c9c3ff', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-opacity': '.7', 'vector-effect': 'non-scaling-stroke' }));
        petalsHost.appendChild(g);
        petals.push({ g, a: i * 72, ph: i * 0.9 });
      }
      const balloon = part('balloon');
      const bD = 'M0,6 C-13,4 -18,-8 -13,-22 C-9,-31 -3,-34 0,-38 C3,-34 9,-31 13,-22 C18,-8 13,4 0,6 Z';
      balloon.appendChild(mk('path', { d: bD, fill: '#463b8f', stroke: '#463b8f', 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
      balloon.appendChild(mk('path', { d: bD, fill: '#a79ff0' }));
      balloon.appendChild(mk('path', { d: 'M-5,-8 C-8,-16 -7,-25 -2,-32', fill: 'none', stroke: '#ddd8ff', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-opacity': '.85', 'vector-effect': 'non-scaling-stroke' }));
      const core = part('core');
      core.appendChild(mk('circle', { cx: 0, cy: 0, r: 7, fill: '#a8842a', stroke: '#a8842a', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }));
      core.appendChild(mk('circle', { cx: 0, cy: 0, r: 5.6, fill: '#f3d66b' }));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        core.appendChild(mk('circle', { cx: (Math.cos(a) * 3).toFixed(2), cy: (Math.sin(a) * 3).toFixed(2), r: 1.1, fill: '#b8902f' }));
      }
      return { balloon, petals, core };
    },
    render(P, env) {
      const { t, amp, open } = env;
      const e = ease(clamp01(open));
      P.balloon.setAttribute('opacity', (1 - seg(e, 0.10, 0.45)).toFixed(3));
      P.balloon.setAttribute('transform', `scale(${(0.92 + 0.08 * e).toFixed(3)})`);
      P.petals.forEach((p, i) => {
        const tp = t - 0.05 - i * 0.015;
        const fl = (W(tp, p.ph) * 1.1 + FLUT(tp, p.ph * 1.2) * 0.6) * amp * e;
        const k = 0.62 + 0.38 * e;
        p.g.setAttribute('transform', `rotate(${(p.a * e + fl).toFixed(2)}) translate(0,${(-4 * e).toFixed(2)}) scale(${k.toFixed(3)},${k.toFixed(3)})`);
      });
      const co = seg(e, 0.35, 0.85);
      P.core.setAttribute('opacity', co.toFixed(3));
      P.core.setAttribute('transform', `scale(${(0.4 + 0.6 * co).toFixed(3)})`);
    },
  },
};

/* ───────────────────────── 植株装配 ───────────────────────── */

/** 把 SVG 骨架挂到 host，并装配茎/叶/花。返回渲染所需的全部节点句柄。 */
function assemble(host, species) {
  host.innerHTML = SVG_MARKUP;
  const svgEl = host.querySelector('svg');
  svgEl.setAttribute('aria-label', `一株正在生长的${species.name}`);
  const $ = (id) => host.querySelector('#' + id);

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

  // 复叶：叶柄单独一层（所有叶柄都在所有叶片之下），叶片一层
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

  // 花头：按花种装配进 #bl-flower
  const flowerEl = $('bl-flower');
  const fb = FLOWER_BUILDERS[species.id] || FLOWER_BUILDERS.rose;
  flowerEl.innerHTML = fb.markup;
  const flowerParts = fb.build(flowerEl, $);

  return {
    svg: svgEl,
    cracks, motes, nodes, receptacle, cotyl, cotyls,
    stemHull: $('bl-stemHull'), stemFill: $('bl-stemFill'), stemHi: $('bl-stemHi'),
    flower: flowerEl, plant: $('bl-plant'),
    flowerDraw: (env) => fb.render(flowerParts, env),
    flowerParts,
    plantWrap: $('bl-plantWrap'), ground: $('bl-ground'),
    baseFront: $('bl-baseFront'), seed: $('bl-seed'),
    amb: buildAmbient(host), ambScale: readAmbScale(host),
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
 * 纯函数式：同一个 (g, t) 永远画出同一帧。
 * @param {ReturnType<typeof assemble>} P
 * @param {number} g 生长参数 0~1（= 养分/30）
 * @param {number} t 风时间（秒），内部按 LOOP 取模
 * @param {number} sp 弹性位移（点击/浇灌回弹），-1.4~1.4
 * @param {boolean} empty 无植株状态（等待开种子袋 / 选下一株）：隐藏种子与植株，只留土堆
 */
function renderPlant(P, g, t, sp, empty) {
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

  /* 无植株（种子袋 / 选种）：只保留土堆 */
  P.plant.setAttribute('opacity', empty ? '0' : '1');

  /* 种子、土堆顶起、裂缝 */
  const crack = seg(g, 0.06, 0.13) * (1 - seg(g, 0.20, 0.34));
  P.seed.setAttribute('opacity', empty ? '0' : (1 - seg(g, 0.11, 0.26)).toFixed(3));
  P.seed.setAttribute('transform', `translate(0,${(1.5 * seg(g, 0.10, 0.22)).toFixed(2)})`);
  const bulge = seg(g, 0.04, 0.14) * (1 - 0.6 * seg(g, 0.24, 0.44));
  P.baseFront.setAttribute('transform', `translate(0,${(-1.8 * bulge).toFixed(2)})`);
  P.cracks.setAttribute('opacity', empty ? '0' : crack.toFixed(3));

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

  /* 真叶：茎尖长到哪一节、那一节才冒叶；叶节固定在株高 n.frac 处 */
  const amp = 0.22 + 0.78 * E;
  P.nodes.forEach(({ pg, fg, petOut, petIn, n, term, l1, l2 }) => {
    const hAbs = n.frac;
    const [x, y] = stemPoint(hAbs, t);
    const ang = stemAngle(hAbs, t);
    const tt = t - hAbs * WAVE;
    const oPet = ease(seg(hFrac, n.frac, n.frac + 0.08));
    const oLeaf = ease(seg(hFrac, n.frac + 0.02, n.frac + 0.14));
    const op = ease(seg(hFrac, n.frac, n.frac + 0.035));

    const elev = 30 - 8 * n.frac;
    const sway = (W(tt, n.ph) * 2.2 + FLUT(tt, n.ph) * 0.7) * amp * (0.35 + 0.65 * n.frac);
    const baseDeg = n.side > 0 ? (-elev + ang + sway) : (elev + ang + sway);

    const bendRad = (2 + 6 * amp + (W(tt - 0.12, n.ph + 0.8) * 2.6 + FLUT(tt - 0.12, n.ph + 1.6) * 0.9) * amp * (0.4 + 0.6 * n.frac)) * Math.PI / 180;
    const sz = n.size * (0.55 + 0.45 * hFrac);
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

    const bendDeg = bendRad * 180 / Math.PI;
    const midDeg = Math.atan2(arc.p2y, arc.p2x) * 180 / Math.PI;
    const mx = ox + 0.5 * arc.qx + 0.25 * arc.p2x;
    const my = 0.25 * arc.p2y;
    const openDeg = 8 + 34 * oLeaf;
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

  /* 花：花托 → 花苞 → 逐层开瓣（各花种自己的画法由 flowerDraw 负责） */
  const budScale = 0.30 + 0.70 * ease(seg(g, 0.50, 0.80));
  const open = backOut(seg(g, 0.76, 0.99), 0.9);
  P.receptacle.setAttribute('transform', `translate(${ax.toFixed(2)},${(ay + 7).toFixed(2)}) scale(${(0.4 + 0.6 * budScale).toFixed(3)})`);
  P.receptacle.setAttribute('opacity', seg(g, 0.50, 0.62).toFixed(3));

  const headLag = 0.10;
  const headAng = stemAngle(hFrac, t - headLag) * 0.82
    + (W(t - headLag, 1.4) * 1.1 + FLUT(t - headLag, 1.4) * 0.25) * amp + sp * 5;
  P.flower.setAttribute('transform',
    `translate(${ax.toFixed(2)},${ay.toFixed(2)}) rotate(${headAng.toFixed(2)}) scale(${(1.04 * budScale).toFixed(3)},${(1.04 * budScale * 0.88).toFixed(3)})`);
  P.flower.setAttribute('opacity', seg(g, 0.50, 0.57).toFixed(3));
  P.flowerDraw({ g, t, amp, open, budScale, ax, ay, headAng, lx, lum, sp, G });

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

/* ───────────────────────── 花种注册表 ─────────────────────────
 * 名称 / 花语 / 入口 aria 文案 / 4 形态（每个形态一张独立 46×46 迷你 SVG）都在这里。
 * 以后加花种：追加一项（+ SQL bloom_species 插入一行即可进抽奖池）；顶栏与花房头部都从注册表取。
 * 迷你图标沿用现有迷你花配色（LEAF_LINE #34533a、花房樱粉/香槟金体系），不引用 App 的 semantic token。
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

/** 苞/花共用的迷你茎叶（与既有玫瑰迷你花同形同色，保证顶栏落点一致） */
const MINI_STEM_BUD = `
    <path d="M23,42.6 C22.3,35 23.4,25 23,15.2" fill="none" stroke="#3d5c40" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M23,42.6 C22.3,35 23.4,25 23,15.2" fill="none" stroke="#6f9e66" stroke-width="1.9" stroke-linecap="round"/>
    ${miniLeaf(23, 38, -26, 0.82)}
    ${miniLeaf(23, 32, -154, 0.78)}`;
const MINI_STEM_BLOOM = `
    <path d="M23,43 C22.4,36 23.3,29 23,21" fill="none" stroke="#3d5c40" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M23,43 C22.4,36 23.3,29 23,21" fill="none" stroke="#6f9e66" stroke-width="1.9" stroke-linecap="round"/>
    ${miniLeaf(23, 40, -26, 0.86)}
    ${miniLeaf(23, 36, -154, 0.92)}`;

/** 玫瑰苞：沿用既有闭合花苞图形 */
const ENTRY_BUD_ROSE = `
  <g class="bloom-entry__sway">
    ${MINI_STEM_BUD}
    <g transform="translate(23,14.2)">
      <path d="M0,-10.2 C3.8,-8 4.8,-1.8 2.4,3.6 C1.3,5.9 -1.3,5.9 -2.4,3.6 C-4.8,-1.8 -3.8,-8 0,-10.2 Z" fill="#c9607f" stroke="${PLINE}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M-1.8,-5.8 C-2.8,-2.6 -2.7,0.8 -1.2,3.8" fill="none" stroke="#f7b9cd" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M-0.7,5.2 C-4,4.6 -6,2.2 -5.6,-0.6 C-3.2,0.8 -1.4,2.8 -0.7,5.2 Z" fill="#6f9e66" stroke="${LEAF_LINE}" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M0.7,5.2 C4,4.6 6,2.2 5.6,-0.6 C3.2,0.8 1.4,2.8 0.7,5.2 Z" fill="#6f9e66" stroke="${LEAF_LINE}" stroke-width="1.4" stroke-linejoin="round"/>
    </g>
  </g>
  ${ENTRY_EARTH}`;

/** 玫瑰盛放：沿用既有盛放玫瑰图形（形状/配色不改，挂 sway） */
const ENTRY_BLOOM_ROSE = `
  <g class="bloom-entry__sway">
    ${MINI_STEM_BLOOM}
    <g transform="translate(23,20) scale(0.62)" data-role="miniFlower">${miniPetalsMarkup()}</g>
  </g>
  ${ENTRY_EARTH}`;

/* ----- 郁金香迷你图标 ----- */
const ENTRY_BUD_TULIP = `
  <g class="bloom-entry__sway">
    ${MINI_STEM_BUD}
    <g transform="translate(23,15) scale(0.72)">
      <path d="M0,6 C-7,4 -9,-3 -6,-10 C-4,-14 -1,-16 0,-18 C1,-16 4,-14 6,-10 C9,-3 7,4 0,6 Z" fill="#f29a6e" stroke="#a8432a" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M0,5 C-3,1 -4,-6 -1,-15 C2,-8 3,-1 0,5 Z" fill="#f7b48c"/>
      <path d="M0,5 C2,2 3,-4 1,-13" fill="none" stroke="#ffd9c2" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M-4,4 C-8,5 -9,1 -8,-3 C-6,-2 -4,1 -4,4 Z" fill="#6f9e66" stroke="${LEAF_LINE}" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M4,4 C8,5 9,1 8,-3 C6,-2 4,1 4,4 Z" fill="#6f9e66" stroke="${LEAF_LINE}" stroke-width="1.2" stroke-linejoin="round"/>
    </g>
  </g>
  ${ENTRY_EARTH}`;
const ENTRY_BLOOM_TULIP = `
  <g class="bloom-entry__sway">
    ${MINI_STEM_BLOOM}
    <g transform="translate(23,20) scale(0.62)" data-role="miniFlower">
      <path d="M0,2 C-10,0 -13,-9 -10,-19 C-8,-24 -3,-25 0,-21 C3,-25 8,-24 10,-19 C13,-9 10,0 0,2 Z" fill="#f29a6e" stroke="#a8432a" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M-1,1 C-6,-3 -8,-11 -5,-19 C-2,-14 0,-7 -1,1 Z" fill="#d9623f"/>
      <path d="M1,1 C6,-3 8,-11 5,-19 C2,-14 0,-7 1,1 Z" fill="#d9623f"/>
      <path d="M0,0 C-4,-4 -4,-12 0,-20 C4,-12 4,-4 0,0 Z" fill="#f7b48c" stroke="#a8432a" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M-2,-7 C-2.5,-11 -1.5,-15 0,-18" fill="none" stroke="#ffe1cc" stroke-width="1.5" stroke-linecap="round"/>
    </g>
  </g>
  ${ENTRY_EARTH}`;

/* ----- 百合迷你图标 ----- */
const ENTRY_BUD_LILY = `
  <g class="bloom-entry__sway">
    ${MINI_STEM_BUD}
    <g transform="translate(23,14) scale(0.72)">
      <path d="M0,7 C-6,3 -7,-5 -3,-13 C-1.5,-16 0,-18 0,-19 C0,-18 1.5,-16 3,-13 C7,-5 6,3 0,7 Z" fill="#fffaf0" stroke="#b79f74" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M0,5 C-1,-1 -1,-9 0,-16" fill="none" stroke="#e2c37a" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M-3,4 C-8,5 -9,0 -7,-4 C-5,-2 -3,1 -3,4 Z" fill="#6f9e66" stroke="${LEAF_LINE}" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M3,4 C8,5 9,0 7,-4 C5,-2 3,1 3,4 Z" fill="#6f9e66" stroke="${LEAF_LINE}" stroke-width="1.2" stroke-linejoin="round"/>
    </g>
  </g>
  ${ENTRY_EARTH}`;
function miniLilyMarkup() {
  const d = 'M0,0 C-3.2,-2.5 -4.4,-7 -3,-11.5 C-2,-14.5 -0.6,-16 0,-17 C0.6,-16 2,-14.5 3,-11.5 C4.4,-7 3.2,-2.5 0,0 Z';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += `<g transform="rotate(${i * 60}) translate(0,-1.5)">`
      + `<path d="${d}" fill="${i % 2 === 0 ? '#fffaf0' : '#f6e6c2'}" stroke="#b79f74" stroke-width="1.9" stroke-linejoin="round"/>`
      + `<path d="M0,-4 L0,-12" stroke="#e2c37a" stroke-width=".9" stroke-linecap="round"/></g>`;
  }
  out += '<circle cx="0" cy="0" r="2.6" fill="#f3d66b" stroke="#a8842a" stroke-width="1.2"/>';
  out += '<circle cx="0" cy="0" r="1" fill="#c99a35"/>';
  return out;
}
const ENTRY_BLOOM_LILY = `
  <g class="bloom-entry__sway">
    ${MINI_STEM_BLOOM}
    <g transform="translate(23,19) scale(0.7)" data-role="miniFlower">${miniLilyMarkup()}</g>
  </g>
  ${ENTRY_EARTH}`;

/* ----- 向日葵迷你图标 ----- */
const ENTRY_BUD_SUNFLOWER = `
  <g class="bloom-entry__sway">
    ${MINI_STEM_BUD}
    <g transform="translate(23,14) scale(0.7)">
      <path d="M0,7 C-8,5 -11,-4 -8,-13 C-6,-18 -2,-20 0,-22 C2,-20 6,-18 8,-13 C11,-4 8,5 0,7 Z" fill="#7f9c5f" stroke="#3d5c40" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M-3,-5 C-5,-11 -4,-17 -1,-21" fill="none" stroke="#b6d39a" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M0,-21 C3,-19 5,-15 5,-11 C2,-14 0,-17 0,-21 Z" fill="#f7c948" stroke="#b2741a" stroke-width="1.2" stroke-linejoin="round"/>
    </g>
  </g>
  ${ENTRY_EARTH}`;
function miniSunflowerMarkup() {
  const d = 'M0,-4 C-2.2,-6 -2.4,-10.5 0,-14 C2.4,-10.5 2.2,-6 0,-4 Z';
  let out = '';
  for (let i = 0; i < 12; i++) {
    out += `<path d="${d}" transform="rotate(${i * 30})" fill="${i % 2 ? '#f2b233' : '#f7c948'}" stroke="#b2741a" stroke-width="1.4" stroke-linejoin="round"/>`;
  }
  out += '<circle cx="0" cy="0" r="5.2" fill="#5b3a22" stroke="#3b2414" stroke-width="1.4"/>';
  out += '<circle cx="0" cy="0" r="2.6" fill="#7a4f2c"/>';
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU;
    out += `<circle cx="${(Math.cos(a) * 3.7).toFixed(1)}" cy="${(Math.sin(a) * 3.7).toFixed(1)}" r=".7" fill="#2f1c0e"/>`;
  }
  return out;
}
const ENTRY_BLOOM_SUNFLOWER = `
  <g class="bloom-entry__sway">
    ${MINI_STEM_BLOOM}
    <g transform="translate(23,20) scale(0.86)" data-role="miniFlower">${miniSunflowerMarkup()}</g>
  </g>
  ${ENTRY_EARTH}`;

/* ----- 桔梗迷你图标 ----- */
const ENTRY_BUD_BELLFLOWER = `
  <g class="bloom-entry__sway">
    ${MINI_STEM_BUD}
    <g transform="translate(23,14) scale(0.72)">
      <path d="M0,7 C-8,5 -11,-3 -8,-11 C-6,-16 -2,-18 0,-21 C2,-18 6,-16 8,-11 C11,-3 8,5 0,7 Z" fill="#a79ff0" stroke="#463b8f" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M-3,-3 C-5,-8 -4,-13 -1,-17" fill="none" stroke="#ddd8ff" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M-3,6 C-8,5 -8,0 -6,-3 C-4,-1 -3,3 -3,6 Z" fill="#6f9e66" stroke="${LEAF_LINE}" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M3,6 C8,5 8,0 6,-3 C4,-1 3,3 3,6 Z" fill="#6f9e66" stroke="${LEAF_LINE}" stroke-width="1.2" stroke-linejoin="round"/>
    </g>
  </g>
  ${ENTRY_EARTH}`;
function miniBellflowerMarkup() {
  const d = 'M0,0 C-5,-1.5 -8.5,-6 -7.5,-11.5 C-6.5,-15.5 -2.5,-18 0,-20 C2.5,-18 6.5,-15.5 7.5,-11.5 C8.5,-6 5,-1.5 0,0 Z';
  let out = '';
  for (let i = 0; i < 5; i++) {
    out += `<g transform="rotate(${i * 72}) translate(0,-1)">`
      + `<path d="${d}" fill="${i % 2 ? '#7d73d4' : '#9289e3'}" stroke="#463b8f" stroke-width="2" stroke-linejoin="round"/>`
      + `<path d="M-1.4,-5 C-3,-9 -2.6,-13 0,-16" fill="none" stroke="#c9c3ff" stroke-width="1.1" stroke-linecap="round"/></g>`;
  }
  out += '<circle cx="0" cy="0" r="2.8" fill="#f3d66b" stroke="#a8842a" stroke-width="1.1"/>';
  return out;
}
const ENTRY_BLOOM_BELLFLOWER = `
  <g class="bloom-entry__sway">
    ${MINI_STEM_BLOOM}
    <g transform="translate(23,20) scale(0.68)" data-role="miniFlower">${miniBellflowerMarkup()}</g>
  </g>
  ${ENTRY_EARTH}`;

const entrySvg = (form, inner) => `<svg viewBox="0 0 46 46" xmlns="${NS}" aria-hidden="true" data-form="${form}">${inner}</svg>`;
const stageSet = (budInner, bloomInner) => ({
  seed: { label: '种子', sway: false, svg: entrySvg('seed', ENTRY_SEED_INNER) },
  sprout: { label: '幼苗', sway: false, svg: entrySvg('sprout', ENTRY_SPROUT_INNER) },
  bud: { label: '花苞', sway: true, svg: entrySvg('bud', budInner) },
  bloom: { label: '盛放', sway: true, svg: entrySvg('bloom', bloomInner) },
});

export const SPECIES = {
  rose: {
    id: 'rose',
    name: '玫瑰',
    language: '偏爱 · 爱',
    entryLabel: '你们的花',
    accent: '#d8698d',
    stages: stageSet(ENTRY_BUD_ROSE, ENTRY_BLOOM_ROSE),
  },
  tulip: {
    id: 'tulip',
    name: '郁金香',
    language: '温柔且热烈',
    entryLabel: '你们的花',
    accent: '#e8734a',
    stages: stageSet(ENTRY_BUD_TULIP, ENTRY_BLOOM_TULIP),
  },
  lily: {
    id: 'lily',
    name: '百合',
    language: '长久顺遂',
    entryLabel: '你们的花',
    accent: '#c9a45c',
    stages: stageSet(ENTRY_BUD_LILY, ENTRY_BLOOM_LILY),
  },
  sunflower: {
    id: 'sunflower',
    name: '向日葵',
    language: '向着你',
    entryLabel: '你们的花',
    accent: '#e6b422',
    stages: stageSet(ENTRY_BUD_SUNFLOWER, ENTRY_BLOOM_SUNFLOWER),
  },
  bellflower: {
    id: 'bellflower',
    name: '桔梗',
    language: '真诚永恒',
    entryLabel: '你们的花',
    accent: '#7b6fd0',
    stages: stageSet(ENTRY_BUD_BELLFLOWER, ENTRY_BLOOM_BELLFLOWER),
  },
};

/* ───────────────────────── 状态快照与轻提示 ───────────────────────── */

/** 最新服务端状态快照（null = 尚未加载） */
let snap = null;
let refreshInFlight = null;
let refreshQueued = false;
let rtTimer = 0;
let bloomChannel = null;
let bloomInited = false;

/** 快照 → 顶栏入口该显示什么（真实品种 + 真实 g） */
function entryViewOf(s) {
  const st = (s && s.state) || { phase: 'planted', species: 'rose', nutrients: 0 };
  const species = SPECIES[st.species] ? st.species : 'rose';
  const g = st.phase === 'planted' ? Math.min(1, (Number(st.nutrients) || 0) / NUTRIENT_MAX) : 0;
  return { species, g };
}

function applySnapshot(data) {
  if (!data || !data.wallet || !data.state) return;
  snap = data;
  const v = entryViewOf(snap);
  if (stage) stage.snapshotView = v;
  // 顶栏入口：按真实品种 + 真实 g 落形态（幂等；同形态不改 DOM）
  updateBloomEntry({ species: v.species, g: v.g });
  if (stage) syncStage();
}

/** 轻提示：独立于全局 #toast（不弹窗、不与撤销/开奖提示抢通道） */
let hintEl = null;
let hintTimer = 0;
function showBloomHint(text) {
  if (!text) return;
  if (!hintEl) {
    hintEl = document.createElement('div');
    hintEl.className = 'bloom-hint';
    hintEl.setAttribute('role', 'status');
    hintEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(hintEl);
  }
  hintEl.textContent = text;
  hintEl.classList.remove('bloom-hint--out');
  hintEl.classList.add('bloom-hint--show');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => {
    if (!hintEl) return;
    hintEl.classList.remove('bloom-hint--show');
    hintEl.classList.add('bloom-hint--out');
  }, 2200);
}

/** 拉取最新状态快照（并发去重；在途期间若又有人要刷新，结束后补拉一次，避免变更被吞） */
export function refreshBloomState() {
  if (refreshInFlight) {
    refreshQueued = true;
    return refreshInFlight;
  }
  refreshInFlight = db.bloomGetState()
    .then((data) => { applySnapshot(data); return data; })
    .catch((e) => { console.warn('[bloom] 读取状态失败（已忽略）:', e && e.message); return null; })
    .finally(() => {
      refreshInFlight = null;
      if (refreshQueued) {
        refreshQueued = false;
        refreshBloomState();
      }
    });
  return refreshInFlight;
}

/* ───────────────────────── 真实路径钩子（app.js 调用） ───────────────────────── */

export function bloomOnTodoCreated(todoId) {
  if (!todoId) return;
  db.bloomTodoReward(todoId, 'create')
    .then((data) => {
      if (!data) return;
      applySnapshot(data);
      if (data.ok) showBloomHint('新建待办 · 化肥 +1');
    })
    .catch((e) => console.warn('[bloom] 新建入账失败（已忽略）:', e && e.message));
}

export function bloomOnTodoCompleted(todoId) {
  if (!todoId) return;
  db.bloomTodoReward(todoId, 'complete')
    .then((data) => {
      if (!data) return;
      applySnapshot(data);
      if (data.ok) showBloomHint('完成待办 · 化肥 +2');
    })
    .catch((e) => console.warn('[bloom] 完成入账失败（已忽略）:', e && e.message));
}

/** Realtime：共享数据变更即刷新（双端一致）；回前台也补拉一次 */
function scheduleRefreshFromRemote() {
  if (rtTimer) clearTimeout(rtTimer);
  rtTimer = setTimeout(() => {
    rtTimer = 0;
    refreshBloomState();
  }, 60);
}

function subscribeBloomRealtime() {
  try {
    if (bloomChannel) return;
    bloomChannel = supabase.channel('bloom-changes');
    const onChange = () => scheduleRefreshFromRemote();
    ['bloom_wallet', 'bloom_state', 'bloom_book'].forEach((table) => {
      bloomChannel.on('postgres_changes', { event: '*', schema: 'public', table }, onChange);
    });
    bloomChannel.subscribe();
  } catch (e) {
    console.warn('[bloom] Realtime 订阅失败（已忽略）:', e && e.message);
  }
}

/* ───────────────────────── 全屏花房 ───────────────────────── */

let stage = null; // { el, P, raf, g, gTarget, motion, ui, ... }

/** 生长参数 g → 阶段序号（按养分点比较：边界落在整数养分点上） */
function stageIndexOf(g) {
  const n = clamp01(g) * NUTRIENT_MAX;
  let idx = 0;
  for (let i = 0; i < STAGES.length; i++) if (n >= STAGES[i].min - 0.05) idx = i;
  return idx;
}

/**
 * 动效是否允许：特效开关开 + 非 prefers-reduced-motion。
 * 注意：**测试环境也会挂 html.e2e-stable**（自动化 Appium 稳定性用），不能把它等同于关动效——
 * 测试包的人工测试同样需要流畅生长与浇灌反馈；自动化 E2E 仍通过 login() 写入
 * `__e2e_fx_off=1` 走降级通道，稳定性不变。e2e-stable 下的 CSS 时钟压制由
 * `.bloom-stage--motion` 细分规则只放行花房内的动效（顶栏常驻动画仍保持静止）。
 */
function motionAllowed() {
  if (!isFxEnabled()) return false;
  try {
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  } catch (_e) { /* 不支持 matchMedia 的环境按允许处理 */ }
  return true;
}

/** 日期展示：YYYY.MM.DD（本地日历日） */
function fmtDate(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

const STAGE_MARKUP = (sp) => `
  <div class="bloom-stage__top">
    <button class="bloom-stage__book" type="button" aria-label="花谱">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5z"/>
        <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H19v3H6.5A2.5 2.5 0 0 1 4 20.5z"/>
        <path d="M9 7.5h6M9 11h4"/>
      </svg>
      <span class="bloom-stage__book-dot" data-role="bookDot" hidden></span>
    </button>
    <button class="bloom-stage__close" type="button" aria-label="关闭">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </button>
    <button class="bloom-stage__testreset" data-role="testReset" type="button" aria-label="测试重置：清空当前养花进度并补满测试资源" hidden>测试重置</button>
  </div>
  <div class="bloom-stage__garden">
    <div class="bloom-stage__plant" data-role="plant"></div>
    <div class="bloom-stage__seedbag" data-role="seedbag" hidden>
      <button class="bloom-stage__seedbag-btn" type="button" aria-label="种子袋">
        <svg viewBox="0 0 140 160" width="140" height="160" xmlns="${NS}" aria-hidden="true">
          <ellipse cx="70" cy="146" rx="44" ry="7" fill="#6f655c" opacity=".16"/>
          <path d="M36,52 C36,38 50,30 70,30 C90,30 104,38 104,52 L108,124 C108,133 100,138 70,138 C40,138 32,133 32,124 Z" fill="#d9b98c" stroke="#8d6a44" stroke-width="3" stroke-linejoin="round"/>
          <path d="M36,52 C36,38 50,30 70,30 C90,30 104,38 104,52 C96,58 86,60 70,60 C54,60 44,58 36,52 Z" fill="#c7a170" stroke="#8d6a44" stroke-width="3" stroke-linejoin="round"/>
          <path d="M36,54 C22,50 18,36 28,30 C36,26 48,34 48,48" fill="none" stroke="#8d6a44" stroke-width="4" stroke-linecap="round"/>
          <path d="M104,54 C118,50 122,36 112,30 C104,26 92,34 92,48" fill="none" stroke="#8d6a44" stroke-width="4" stroke-linecap="round"/>
          <path d="M62,78 C58,74 50,74 50,82 C50,90 62,96 62,96 C62,96 74,90 74,82 C74,74 66,74 62,78 Z" fill="#f3a3bd" stroke="#a8432a" stroke-width="2.4" stroke-linejoin="round"/>
          <path d="M62,104 C58,100 50,100 50,108 C50,116 62,122 62,122 C62,122 74,116 74,108 C74,100 66,100 62,104 Z" fill="#f7c948" stroke="#a86a12" stroke-width="2.4" stroke-linejoin="round"/>
          <path d="M56,40 C60,34 80,34 84,40" fill="none" stroke="#f1dcc0" stroke-width="2.4" stroke-linecap="round"/>
        </svg>
        <span class="bloom-stage__seedbag-txt">种子袋</span>
      </button>
    </div>
    <div class="bloom-stage__chooser" data-role="chooser" hidden>
      <p class="bloom-stage__chooser-txt">花开好了，去花谱挑一株，种下下一朵吧</p>
      <button class="bloom-stage__chooser-btn" type="button">去花谱挑一株</button>
    </div>
    <div class="bloom-stage__bloomhint" data-role="bloomHint" hidden>轻触花朵，收进花谱</div>
    <div class="bloom-stage__archive" data-role="archive" hidden>
      <div class="bloom-archive__card" data-role="archiveCard" role="dialog" aria-modal="true" aria-label="入谱卡片">
        <div class="bloom-archive__title" data-role="archiveTitle"></div>
        <div class="bloom-archive__lang" data-role="archiveLang"></div>
        <div class="bloom-archive__date" data-role="archiveDate"></div>
        <div class="bloom-archive__stamp" aria-hidden="true">已入谱</div>
        <button class="bloom-archive__btn" type="button">收进花谱</button>
      </div>
    </div>
  </div>
  <div class="bloom-stage__info">
    <div class="bloom-stage__res" role="group" aria-label="花房资源">
      <button class="bloom-stage__resbtn" data-res="water" type="button">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" aria-hidden="true"><path d="M12 3.5C12 3.5 6.2 10 6.2 14.4C6.2 17.7 8.8 20.3 12 20.3C15.2 20.3 17.8 17.7 17.8 14.4C17.8 10 12 3.5 12 3.5Z" fill="#9ccbe8" stroke="#5d93b5" stroke-width="1.5" stroke-linejoin="round"/><path d="M9.2 14.6C9.2 16.2 10.2 17.4 11.6 17.8" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".8"/></svg>
        <span class="bloom-stage__reslabel">水滴 ×<span data-role="water">0</span></span>
      </button>
      <button class="bloom-stage__resbtn" data-res="fertilizer" type="button">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" aria-hidden="true"><path d="M12 3L13.7 9.3L20 11L13.7 12.7L12 19L10.3 12.7L4 11L10.3 9.3L12 3Z" fill="#f0c869" stroke="#b08a3a" stroke-width="1.4" stroke-linejoin="round"/><circle cx="18.5" cy="17.5" r="1.5" fill="#f0c869"/><circle cx="6" cy="18" r="1.1" fill="#e8bd58"/></svg>
        <span class="bloom-stage__reslabel">化肥 ×<span data-role="fertilizer">0</span></span>
      </button>
    </div>
    <div class="bloom-stage__overflow" data-role="overflow" hidden></div>
    <div class="bloom-stage__name" data-role="name">${sp.name}</div>
    <div class="bloom-stage__progress" data-role="progress" role="progressbar" aria-label="生长养分" aria-valuemin="0" aria-valuemax="${NUTRIENT_MAX}" aria-valuenow="0">
      <div class="bloom-stage__progress-track"><div class="bloom-stage__progress-fill" data-role="progressFill"></div></div>
      <div class="bloom-stage__progress-label" data-role="progressLabel">养分 0 / ${NUTRIENT_MAX}</div>
    </div>
    <div class="bloom-stage__copy"><span data-role="copyA">埋在土里，还没醒</span><span data-role="copyB" class="off"></span></div>
  </div>
  <div class="bloom-book" data-role="book" hidden>
    <div class="bloom-book__head">
      <button class="bloom-book__back" type="button" aria-label="返回花房">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>
      </button>
      <div class="bloom-book__title">花谱</div>
      <span class="bloom-book__headspacer" aria-hidden="true"></span>
    </div>
    <div class="bloom-book__list" data-role="bookList"></div>
  </div>`;

function buildStage(speciesId) {
  const sp = SPECIES[speciesId] || SPECIES.rose;
  const el = document.createElement('div');
  el.className = 'bloom-stage';
  el.dataset.phase = 'planted';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', sp.entryLabel);
  el.innerHTML = STAGE_MARKUP(sp);
  document.body.appendChild(el);

  const q = (sel) => el.querySelector(sel);
  const garden = q('.bloom-stage__garden');
  const plantHost = q('[data-role="plant"]');
  const P = assemble(plantHost, sp);
  const motion = motionAllowed();

  const s = {
    el, garden, plantHost, P,
    species: sp.id,
    g: 0, gTarget: 0, gv: 0, sp: 0, sv: 0, lastNow: 0, lastStage: -1, lastEntryStage: null,
    copyFlip: false, copyText: STAGES[0].copy, raf: 0,
    nutrients: 0,
    motion,
    busy: false,
    renderedEmpty: false,
    archiveCardOpen: false, archiveFlying: false,
    bookOpen: false, bookOpenCount: 0, bookBlankIdx: 0,
    progressShown: -1,
    timers: new Set(),
    ui: {
      close: q('.bloom-stage__close'),
      testReset: q('[data-role="testReset"]'),
      bookBtn: q('.bloom-stage__book'),
      bookDot: q('[data-role="bookDot"]'),
      seedbag: q('[data-role="seedbag"]'),
      seedbagBtn: q('.bloom-stage__seedbag-btn'),
      chooser: q('[data-role="chooser"]'),
      chooserBtn: q('.bloom-stage__chooser-btn'),
      bloomHint: q('[data-role="bloomHint"]'),
      archive: q('[data-role="archive"]'),
      archiveCard: q('[data-role="archiveCard"]'),
      archiveTitle: q('[data-role="archiveTitle"]'),
      archiveLang: q('[data-role="archiveLang"]'),
      archiveDate: q('[data-role="archiveDate"]'),
      archiveBtn: q('.bloom-archive__btn'),
      waterBtn: q('[data-res="water"]'),
      fertBtn: q('[data-res="fertilizer"]'),
      waterCount: q('[data-role="water"]'),
      fertCount: q('[data-role="fertilizer"]'),
      overflow: q('[data-role="overflow"]'),
      name: q('[data-role="name"]'),
      progress: q('[data-role="progress"]'),
      progressFill: q('[data-role="progressFill"]'),
      progressLabel: q('[data-role="progressLabel"]'),
      copyA: q('[data-role="copyA"]'),
      copyB: q('[data-role="copyB"]'),
      bookOverlay: q('[data-role="book"]'),
      bookList: q('[data-role="bookList"]'),
      bookBack: q('.bloom-book__back'),
    },
  };
  // 动效开关类：测试环境 html.e2e-stable 下只放行花房内动效（见 CSS 同名区块）
  el.classList.toggle('bloom-stage--motion', motion);
  // 测试环境专属重置入口（生产环境 isTestEnv()=false，按钮始终隐藏）
  if (s.ui.testReset) s.ui.testReset.hidden = !isTestEnv();
  return s;
}

function setStageCopy(s, text) {
  if (s.copyText === text) return;
  s.copyText = text;
  s.copyFlip = !s.copyFlip;
  (s.copyFlip ? s.ui.copyB : s.ui.copyA).textContent = text;
  s.ui.copyA.classList.toggle('off', s.copyFlip);
  s.ui.copyB.classList.toggle('off', !s.copyFlip);
}

function stageTimeout(s, fn, ms) {
  const id = setTimeout(() => {
    s.timers.delete(id);
    if (stage === s) fn();
  }, ms);
  s.timers.add(id);
  return id;
}

function clearStageTimers(s) {
  s.timers.forEach((id) => clearTimeout(id));
  s.timers.clear();
  s.garden.querySelectorAll('.bloom-fx').forEach((n) => n.remove());
}

function bindSvgPointer(s) {
  s.P.svg.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!stage || stage !== s) return;
    const st = snap && snap.state;
    if (st && st.phase === 'planted' && (Number(st.nutrients) || 0) >= NUTRIENT_MAX) {
      openArchiveCard();
      return;
    }
    s.sv -= 7.5;
  });
}

/** 给舞台换花种：重建 SVG（花头结构因花种而异） */
function rebuildPlant(s, speciesId) {
  const sp = SPECIES[speciesId] || SPECIES.rose;
  s.species = sp.id;
  s.P = assemble(s.plantHost, sp);
  s.g = 0;
  s.gTarget = 0;
  s.gv = 0;
  s.sp = 0;
  s.sv = 0;
  s.lastStage = -1;
  s.lastEntryStage = null;
  bindSvgPointer(s);
}

/** 进度条 /「养分 n / 30」：按真实养分即时刷新（不从动画中间值取整） */
function paintProgress(s) {
  const hidden = s.renderedEmpty;
  if (s.ui.progress.hidden !== hidden) s.ui.progress.hidden = hidden;
  if (hidden) return;
  const n = Math.max(0, Math.min(NUTRIENT_MAX, Number(s.nutrients) || 0));
  if (s.progressShown === n) return;
  s.progressShown = n;
  s.ui.progressLabel.textContent = `养分 ${n} / ${NUTRIENT_MAX}`;
  s.ui.progressFill.style.width = `${((n / NUTRIENT_MAX) * 100).toFixed(2)}%`;
  s.ui.progress.setAttribute('aria-valuenow', String(n));
}

function paintStage() {
  if (!stage) return;
  const s = stage;
  // 动效关闭（reduced-motion / 特效关）时固定风时间：
  // 否则 Realtime 回声等后续重画会用新的 performance.now() 让静帧「漂移」，降级通道不再静止。
  const t = s.motion ? (((performance.now() / 1000) % LOOP + LOOP) % LOOP) : 0;
  renderPlant(s.P, s.g, t, s.sp, s.renderedEmpty);

  const gStr = s.g.toFixed(3);
  if (s.el.dataset.g !== gStr) s.el.dataset.g = gStr;

  if (!s.renderedEmpty) {
    const idx = stageIndexOf(s.g);
    if (idx !== s.lastStage) {
      s.lastStage = idx;
      setStageCopy(s, STAGES[idx].copy);
    }
    // 顶栏迷你图标：g 跨过阈值才换一次形态
    const entryKey = entryStageOfG(s.g);
    if (entryKey !== s.lastEntryStage) {
      s.lastEntryStage = entryKey;
      updateBloomEntry({ species: s.species, stageKey: entryKey });
    }
  }
}

function frame(now) {
  if (!stage) return;
  const s = stage;
  const dt = Math.min(0.05, (now - s.lastNow) / 1000 || 0);
  s.lastNow = now;
  // 阻尼弹簧（点击/浇灌回弹）
  s.sv += (-190 * s.sp - 13 * s.sv) * dt;
  s.sp += s.sv * dt;
  // 长势平滑到新 g：临界阻尼弹簧（K=49, C=14 ⇒ ω=7, ζ=1），约 0.8~1s 稳稳落位；
  // 接近目标时精确吸附到 gTarget（保证降级/等待断言拿到精确的 data-g 字符串）。
  const dg = s.gTarget - s.g;
  s.gv += (49 * dg - 14 * s.gv) * dt;
  s.g += s.gv * dt;
  if (s.g < 0) { s.g = 0; if (s.gv < 0) s.gv = 0; }
  if (s.g > 1) { s.g = 1; if (s.gv > 0) s.gv = 0; }
  if (Math.abs(s.gTarget - s.g) < 0.0005 && Math.abs(s.gv) < 0.004) {
    s.g = s.gTarget;
    s.gv = 0;
  }
  paintStage();
  s.raf = requestAnimationFrame(frame);
}

/* ----- 小花房里的特效（只在 motionAllowed 时创建；降级时完全跳过） ----- */

function spawnFx(s, cls, ms, vars) {
  const el = document.createElement('div');
  el.className = 'bloom-fx ' + cls;
  el.setAttribute('aria-hidden', 'true');
  if (vars) for (const k in vars) el.style.setProperty(k, vars[k]);
  s.garden.appendChild(el);
  stageTimeout(s, () => el.remove(), ms);
  return el;
}

/** 特效锚点（相对 .bloom-stage__garden 的 px）：土壤取土堆中心，花头取花心 */
function feedAnchors(s) {
  const garden = s.garden.getBoundingClientRect();
  const rel = (el, fallback) => {
    if (!el || !el.getBoundingClientRect) return fallback;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return fallback;
    return { x: r.left + r.width / 2 - garden.left, y: r.top + r.height / 2 - garden.top };
  };
  const cx = garden.width / 2;
  const cy = garden.height * 0.62;
  const soil = rel(s.P.baseFront, { x: cx, y: cy });
  const head = rel(s.P.flower, soil);
  return {
    soil: { x: soil.x, y: soil.y - 2 },
    head: {
      x: clampN(head.x, 24, Math.max(24, garden.width - 24)),
      y: clampN(head.y - 4, 24, Math.max(24, garden.height - 24)),
    },
  };
}

function fxPos(x, y) {
  return { '--fx-x': `${x.toFixed(1)}px`, '--fx-y': `${y.toFixed(1)}px` };
}

/**
 * 浇灌/施肥特效：每次成功浇灌都有轻量反馈（花有没有跨阶段都会播）。
 * grew=true（文案/形态跨阶段）时额外在花头叠一层柔光。
 */
function playFeedFx(s, kind, grew) {
  const a = feedAnchors(s);
  if (kind === 'water') {
    spawnFx(s, 'bloom-fx--drop', 660, fxPos(a.soil.x, a.soil.y));
    spawnFx(s, 'bloom-fx--ripple', 790, fxPos(a.soil.x, a.soil.y + 2));
  } else {
    for (let i = 0; i < 6; i++) {
      const delay = i * 0.035;
      spawnFx(s, 'bloom-fx--grain', 800 + Math.round(delay * 1000), {
        ...fxPos(a.soil.x + (i - 2.5) * 9, a.soil.y),
        '--fx-dx': `${((i - 2.5) * 4).toFixed(1)}px`,
        '--fx-delay': `${delay.toFixed(3)}s`,
      });
    }
    for (let i = 0; i < 4; i++) {
      const delay = 0.06 + i * 0.05;
      spawnFx(s, 'bloom-fx--spark', 820 + Math.round(delay * 1000), {
        ...fxPos(a.soil.x + (i - 1.5) * 16, a.soil.y - 6),
        '--fx-dx': `${((i - 1.5) * 10).toFixed(1)}px`,
        '--fx-dy': `${-22 - (i % 2) * 14}px`,
        '--fx-delay': `${delay.toFixed(3)}s`,
      });
    }
  }
  if (grew) {
    spawnFx(s, 'bloom-fx--glow', 940, {
      ...fxPos(a.head.x, a.head.y),
      '--fx-size': '170px',
      '--fx-delay': '0.08s',
    });
  }
}

function playBloomRitualFx(s) {
  const a = feedAnchors(s);
  spawnFx(s, 'bloom-fx--glow', 940, {
    ...fxPos(a.head.x, a.head.y),
    '--fx-size': '200px',
    '--fx-delay': '0.08s',
  });
}

function playSeedDropFx(s) {
  const a = feedAnchors(s);
  spawnFx(s, 'bloom-fx--seedfall', 660, fxPos(a.soil.x, a.soil.y));
  spawnFx(s, 'bloom-fx--ripple', 790, fxPos(a.soil.x, a.soil.y + 2));
}

/* ----- 舞台与快照同步 ----- */

function syncStage() {
  if (!stage || !snap) return;
  const s = stage;
  const st = snap.state || {};
  const wallet = snap.wallet || { water: 0, fertilizer: 0 };
  const phase = st.phase || 'planted';
  const speciesId = SPECIES[st.species] ? st.species : 'rose';
  const empty = phase !== 'planted';
  const nutrients = Number(st.nutrients) || 0;
  const targetG = empty ? 0 : Math.min(1, nutrients / NUTRIENT_MAX);

  if (speciesId !== s.species) rebuildPlant(s, speciesId);
  s.renderedEmpty = empty;
  s.el.dataset.phase = phase;

  if (empty) {
    s.gTarget = 0;
    s.gv = 0;
    if (!s.motion) s.g = 0;
  } else {
    s.gTarget = targetG;
    if (!s.motion) {
      s.g = targetG;
      s.gv = 0;
    }
  }
  s.nutrients = empty ? 0 : nutrients;
  paintProgress(s);

  // 资源按钮：数量常驻；0 / 盛放 / 无植株时置灰（保留可点击以给出轻提示）
  const water = Number(wallet.water) || 0;
  const fertilizer = Number(wallet.fertilizer) || 0;
  s.ui.waterCount.textContent = String(water);
  s.ui.fertCount.textContent = String(fertilizer);
  const full = !empty && nutrients >= NUTRIENT_MAX;
  const noPlant = empty;
  const wDis = noPlant || full || water <= 0;
  const fDis = noPlant || full || fertilizer <= 0;
  s.ui.waterBtn.classList.toggle('is-disabled', wDis);
  s.ui.fertBtn.classList.toggle('is-disabled', fDis);
  s.ui.waterBtn.setAttribute('aria-disabled', wDis ? 'true' : 'false');
  s.ui.fertBtn.setAttribute('aria-disabled', fDis ? 'true' : 'false');

  // 下一株余粮：仅有余粮时显示
  const ov = Number(st.overflow) || 0;
  if (ov > 0) {
    s.ui.overflow.textContent = `下一株余粮 +${ov}`;
    s.ui.overflow.hidden = false;
  } else {
    s.ui.overflow.textContent = '';
    s.ui.overflow.hidden = true;
  }

  // 花名 / 阶段文案
  const sp = SPECIES[speciesId];
  if (empty) {
    s.ui.name.textContent = phase === 'seedbag' ? '种子袋' : '下一株';
    setStageCopy(s, phase === 'seedbag' ? '点开种子袋，看看下一朵是什么花' : '去花谱挑一株，种下下一朵花');
    s.lastStage = -1;
  } else {
    s.ui.name.textContent = sp.name;
    const idx = stageIndexOf(s.g);
    s.lastStage = idx;
    setStageCopy(s, STAGES[idx].copy);
  }

  // 盛放轻提示 / 入谱卡片
  // 入谱卡片飞行期间（archiveFlying）即使快照已切到 seedbag/choosing 也不立即关卡片：
  // 否则 applySnapshot 后卡片当场 hidden，所谓「飞进书本」只剩一个看不见的 class。
  const bloomed = !empty && nutrients >= NUTRIENT_MAX;
  if (!bloomed && s.archiveCardOpen && !s.archiveFlying) closeArchiveCard(true);
  s.ui.bloomHint.hidden = !bloomed || s.archiveCardOpen;

  // 种子袋 / 选种引导（卡片飞行期间先不显示，等落进书本后再出现）
  const hold = s.archiveFlying;
  s.ui.seedbag.hidden = !(phase === 'seedbag' && !hold);
  s.ui.chooser.hidden = !(phase === 'choosing' && !hold);

  // 花谱金点：有新解锁时亮起
  s.ui.bookDot.hidden = !snap.newUnlock;

  // 花谱打开中：数据变了即时重绘
  if (s.bookOpen) renderBook();

  // 降级通道无 rAF：立即按新 g 重画一次
  if (!s.motion) paintStage();
}

/* ----- 入谱小仪式 ----- */

function openArchiveCard() {
  const s = stage;
  if (!s || !snap) return;
  const st = snap.state || {};
  if (st.phase !== 'planted' || (Number(st.nutrients) || 0) < NUTRIENT_MAX) return;
  if (s.archiveCardOpen || s.archiveFlying) return;
  const sp = SPECIES[st.species] || SPECIES.rose;
  const row = (snap.book || []).find((b) => b.species === sp.id);
  const nextN = (row ? Number(row.bloomCount) || 0 : 0) + 1;
  s.ui.archiveTitle.textContent = `${sp.name} · 第 ${nextN} 次入谱`;
  s.ui.archiveLang.textContent = `花语 · ${sp.language}`;
  s.ui.archiveDate.textContent = fmtDate(new Date());
  s.archiveCardOpen = true;
  s.ui.archive.hidden = false;
  s.ui.archive.classList.remove('bloom-stage__archive--fly');
  s.ui.archiveCard.style.transform = '';
  s.ui.archiveCard.style.opacity = '';
  if (s.motion) {
    s.ui.archive.classList.remove('bloom-stage__archive--show');
    void s.ui.archive.offsetWidth;
    s.ui.archive.classList.add('bloom-stage__archive--show');
    playBloomRitualFx(s);
    s.sv -= 4.2; // 花朵轻颤（阻尼弹簧）
  } else {
    s.ui.archive.classList.add('bloom-stage__archive--show');
  }
  s.ui.bloomHint.hidden = true;
}

function closeArchiveCard(silent) {
  const s = stage;
  if (!s) return;
  s.archiveCardOpen = false;
  s.ui.archive.hidden = true;
  s.ui.archive.classList.remove('bloom-stage__archive--show', 'bloom-stage__archive--fly');
  s.ui.archiveCard.style.transform = '';
  s.ui.archiveCard.style.opacity = '';
  if (!silent) syncStage();
}

function flyArchiveCardToBook(s, done) {
  const card = s.ui.archiveCard;
  const btn = s.ui.bookBtn;
  const cr = card.getBoundingClientRect();
  const br = btn.getBoundingClientRect();
  const dx = (br.left + br.width / 2) - (cr.left + cr.width / 2);
  const dy = (br.top + br.height / 2) - (cr.top + cr.height / 2);
  s.ui.archive.classList.add('bloom-stage__archive--fly');
  void card.offsetWidth;
  card.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(0.12)`;
  card.style.opacity = '0.15';
  stageTimeout(s, done, 420);
}

async function onArchiveConfirm() {
  const s = stage;
  if (!s || s.busy || s.archiveFlying) return;
  s.busy = true;
  try {
    const data = await db.bloomArchive();
    if (!data) return;
    if (!data.ok) {
      applySnapshot(data);
      if (stage === s) closeArchiveCard();
      return;
    }
    if (stage === s && s.motion) {
      s.archiveFlying = true;
      applySnapshot(data); // phase → seedbag / choosing；花谱数据更新
      if (stage === s) {
        flyArchiveCardToBook(s, () => {
          if (stage !== s) return;
          s.archiveFlying = false;
          s.archiveCardOpen = false;
          s.ui.archive.hidden = true;
          s.ui.archive.classList.remove('bloom-stage__archive--show', 'bloom-stage__archive--fly');
          s.ui.archiveCard.style.transform = '';
          s.ui.archiveCard.style.opacity = '';
          syncStage();
        });
      }
    } else {
      s.archiveCardOpen = false;
      s.ui.archive.hidden = true;
      s.ui.archive.classList.remove('bloom-stage__archive--show');
      applySnapshot(data);
    }
  } catch (e) {
    console.warn('[bloom] 入谱失败（已忽略）:', e && e.message);
  } finally {
    if (stage === s) s.busy = false;
  }
}

/* ----- 花谱 ----- */

function renderBook() {
  const s = stage;
  if (!s || !snap) return;
  const book = snap.book || [];
  const phase = (snap.state && snap.state.phase) || 'planted';
  const choosing = phase === 'choosing';
  const statusText = { waiting: '待盛开', growing: '正在养', bloomed: '已盛开' };
  let html = '';
  for (const row of book) {
    const sp = SPECIES[row.species];
    if (!sp) continue;
    const status = row.status || 'waiting';
    const dateLine = row.firstBloomAt ? `首次入谱 ${fmtDate(row.firstBloomAt)}` : '尚未入谱';
    const count = Number(row.bloomCount) || 0;
    html += `<div class="bloom-book__card" data-species="${sp.id}" data-status="${status}">
      <div class="bloom-book__art" aria-hidden="true">${sp.stages.bloom.svg}</div>
      <div class="bloom-book__meta">
        <div class="bloom-book__name">${sp.name}</div>
        <div class="bloom-book__lang">花语 · ${sp.language}</div>
        <div class="bloom-book__info">
          <span class="bloom-book__status">${statusText[status] || statusText.waiting}</span>
          <span class="bloom-book__date">${dateLine}</span>
          <span class="bloom-book__count">盛开 ${count} 次</span>
        </div>
      </div>
      ${choosing ? `<button class="bloom-book__pick" type="button" data-pick="${sp.id}" aria-label="种下${sp.name}">种这株</button>` : ''}
    </div>`;
  }
  // 列表末尾固定且仅有一张留白卡（四句文案轮换）
  html += `<div class="bloom-book__card bloom-book__card--blank"><p class="bloom-book__blank-text">${BLANK_CARD_LINES[s.bookBlankIdx]}</p></div>`;
  s.ui.bookList.innerHTML = html;
}

function openBook() {
  const s = stage;
  if (!s || s.bookOpen) return;
  s.bookOpen = true;
  s.bookBlankIdx = s.bookOpenCount % BLANK_CARD_LINES.length;
  s.bookOpenCount += 1;
  s.ui.bookOverlay.hidden = false;
  s.ui.bookOverlay.classList.add('bloom-book--show');
  renderBook();
  // 告知服务端已看（清掉书本金点）；失败静默
  db.bloomMarkBookSeen()
    .then((data) => { if (data) applySnapshot(data); })
    .catch((e) => console.warn('[bloom] 标记花谱已看失败（已忽略）:', e && e.message));
}

function closeBook() {
  const s = stage;
  if (!s) return;
  s.bookOpen = false;
  s.ui.bookOverlay.hidden = true;
  s.ui.bookOverlay.classList.remove('bloom-book--show');
}

async function onChooseSpecies(speciesId) {
  const s = stage;
  if (!s || s.busy || !speciesId) return;
  const sp = SPECIES[speciesId];
  if (!sp) return;
  s.busy = true;
  try {
    const data = await db.bloomChooseSpecies(speciesId);
    if (!data) return;
    applySnapshot(data);
    if (stage === s && data.ok) {
      closeBook();
      showBloomHint(`种下了「${sp.name}」`);
      if (s.motion) playSeedDropFx(s);
    }
  } catch (e) {
    console.warn('[bloom] 选种失败（已忽略）:', e && e.message);
  } finally {
    if (stage === s) s.busy = false;
  }
}

/* ----- 种子袋 ----- */

async function onSeedbagOpen() {
  const s = stage;
  if (!s || s.busy) return;
  s.busy = true;
  try {
    const data = await db.bloomOpenSeedbag();
    if (!data) return;
    applySnapshot(data);
    if (stage !== s) return;
    if (data.ok && data.drawn) {
      const sp = SPECIES[data.drawn] || SPECIES.rose;
      showBloomHint(`种子袋里是「${sp.name}」`);
      if (s.motion) playSeedDropFx(s);
    } else if (data.reason === 'empty_pool') {
      showBloomHint('花谱已经齐了，挑一株喜欢的种下吧');
    }
  } catch (e) {
    console.warn('[bloom] 打开种子袋失败（已忽略）:', e && e.message);
  } finally {
    if (stage === s) s.busy = false;
  }
}

/* ----- 手动浇灌 ----- */

async function onFeedClick(kind) {
  const s = stage;
  if (!s || s.busy || s.archiveFlying || !snap) return;
  const st = snap.state || {};
  const wallet = snap.wallet || { water: 0, fertilizer: 0 };
  const bal = kind === 'water' ? Number(wallet.water) || 0 : Number(wallet.fertilizer) || 0;
  if (st.phase !== 'planted') return;
  if ((Number(st.nutrients) || 0) >= NUTRIENT_MAX) {
    showBloomHint('花开好了，先收进花谱吧');
    return;
  }
  if (bal <= 0) {
    showBloomHint(kind === 'water' ? '今天登录就有 1 滴水啦' : '新建或完成待办可以攒化肥');
    return;
  }
  s.busy = true;
  try {
    const beforeIdx = stageIndexOf((Number(st.nutrients) || 0) / NUTRIENT_MAX);
    const data = await db.bloomFeed(kind);
    if (!data) return;
    const afterIdx = data.state
      ? stageIndexOf((Number(data.state.nutrients) || 0) / NUTRIENT_MAX)
      : beforeIdx;
    const grew = afterIdx > beforeIdx;
    applySnapshot(data);
    if (stage !== s) return;
    if (!data.ok) {
      if (data.reason === 'no_resource') {
        showBloomHint(kind === 'water' ? '今天登录就有 1 滴水啦' : '新建或完成待办可以攒化肥');
      }
      return;
    }
    if (s.motion) {
      // 有没有跨阶段都播浇灌/施肥轻特效；跨阶段额外叠花头柔光
      playFeedFx(s, kind, grew);
      s.sv += kind === 'water' ? -5.5 : 4.2; // 水滴：植株轻弹；化肥：植株舒展
      if (grew) s.sv -= 3.2;
    }
  } catch (e) {
    console.warn('[bloom] 浇灌失败（已忽略）:', e && e.message);
  } finally {
    if (stage === s) s.busy = false;
  }
}

/* ----- 测试环境重置（仅测试库；生产环境按钮隐藏，RPC 也不存在） ----- */

async function onTestReset() {
  const s = stage;
  if (!s || s.busy || s.archiveFlying) return;
  s.busy = true;
  try {
    const data = await db.bloomTestReset();
    if (!data) return;
    applySnapshot(data);
    if (stage === s) {
      showBloomHint('已重置：养分清零，水滴/化肥各 60');
      if (s.motion) s.sv -= 3.4;
    }
  } catch (e) {
    console.warn('[bloom] 测试重置失败（已忽略）:', e && e.message);
  } finally {
    if (stage === s) s.busy = false;
  }
}

/* ----- 打开 / 关闭 ----- */

function onStageKey(e) {
  if (e.key !== 'Escape') return;
  if (!stage) return;
  if (stage.archiveCardOpen && !stage.archiveFlying) {
    closeArchiveCard();
    return;
  }
  if (stage.bookOpen) {
    closeBook();
    return;
  }
  closeBloomStage();
}

function onStageResize() {
  if (!stage) return;
  stage.P.ambScale = readAmbScale(stage.plantHost);
}

export function openBloomStage(speciesId = 'rose') {
  if (stage) return;
  const fallback = snap && snap.state && SPECIES[snap.state.species] ? snap.state.species : (SPECIES[speciesId] ? speciesId : 'rose');
  stage = buildStage(fallback);
  const s = stage;
  const view = snap ? entryViewOf(snap) : { species: fallback, g: 0 };
  s.g = view.g;
  s.gTarget = view.g;
  s.gv = 0;
  document.body.style.overflow = 'hidden';

  s.ui.close.addEventListener('click', closeBloomStage);
  if (s.ui.testReset) s.ui.testReset.addEventListener('click', onTestReset);
  s.ui.bookBtn.addEventListener('click', () => { if (stage && !stage.bookOpen) openBook(); });
  s.ui.bookBack.addEventListener('click', () => { if (stage) closeBook(); });
  s.ui.chooserBtn.addEventListener('click', () => { if (stage && !stage.bookOpen) openBook(); });
  s.ui.seedbagBtn.addEventListener('click', onSeedbagOpen);
  s.ui.archiveBtn.addEventListener('click', onArchiveConfirm);
  s.ui.archive.addEventListener('pointerdown', (e) => {
    if (e.target === s.ui.archive && stage && stage.archiveCardOpen && !stage.archiveFlying) closeArchiveCard();
  });
  s.ui.waterBtn.addEventListener('click', () => onFeedClick('water'));
  s.ui.fertBtn.addEventListener('click', () => onFeedClick('fertilizer'));
  s.ui.bookList.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-pick]') : null;
    if (btn) onChooseSpecies(btn.dataset.pick);
  });
  bindSvgPointer(s);

  document.addEventListener('keydown', onStageKey);
  window.addEventListener('resize', onStageResize);
  requestAnimationFrame(() => { if (stage) stage.el.classList.add('bloom-stage--show'); });

  if (s.motion) {
    s.lastNow = performance.now();
    s.raf = requestAnimationFrame(frame);
  }
  syncStage();
  if (!s.motion) paintStage();
  // 拉一次最新共享状态（双端/跨页面一致）
  refreshBloomState();
}

export function closeBloomStage() {
  if (!stage) return;
  const s = stage;
  const el = s.el;
  if (s.raf) cancelAnimationFrame(s.raf);
  clearStageTimers(s);
  document.removeEventListener('keydown', onStageKey);
  window.removeEventListener('resize', onStageResize);
  document.body.style.overflow = '';
  stage = null;
  // 关闭后顶栏保留真实状态对应的形态（动画中途关掉也落到目标值）
  if (snap) {
    const v = entryViewOf(snap);
    updateBloomEntry({ species: v.species, g: v.g });
  }
  el.classList.remove('bloom-stage--show');
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
}

/** 花房是否开着（app.js 的卸载/退后台可据此决定要不要收） */
export function isBloomStageOpen() {
  return !!stage;
}

/* ───────────────────────── 顶栏入口 ───────────────────────── */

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
 * 独立更新入口：只依据真实品种与真实 g 落形态。
 * 例：updateBloomEntry({ species: 'rose', stageKey: 'bud' }) / updateBloomEntry({ species: 'rose', g: 0.6 })
 */
export function updateBloomEntry({ species = 'rose', stageKey, g } = {}) {
  const key = stageKey || (typeof g === 'number' ? entryStageOfG(g) : 'seed');
  return renderBloomEntry(species, key);
}

/**
 * 初始化顶栏入口 + 登录入账 + Realtime 订阅。
 * 幂等：重复调用只绑定一次。登录钩子：首次进入（= 每日登录）调用 bloom_daily_login 入账。
 */
export function initBloom() {
  const btn = document.getElementById('bloomEntry');
  const art = document.getElementById('bloomEntryArt');
  if (!btn || !art) return;
  if (btn.dataset.bloomReady === '1') return;
  btn.dataset.bloomReady = '1';
  btn.addEventListener('click', () => openBloomStage());
  renderBloomEntry('rose', 'seed');
  if (bloomInited) return;
  bloomInited = true;
  subscribeBloomRealtime();
  // 每日登录入账（每账号每天 +1 水滴；幂等）+ 首次快照
  db.bloomDailyLogin()
    .then((data) => {
      if (!data) return;
      applySnapshot(data);
      if (data.granted) showBloomHint('今日登录 · 水滴 +1');
    })
    .catch((e) => {
      console.warn('[bloom] 登录入账失败（已忽略）:', e && e.message);
      refreshBloomState();
    });
  // 回前台补拉（双端共享数据；Realtime 不重放历史）
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshBloomState();
  });
  window.addEventListener('beforeunload', () => {
    try {
      if (bloomChannel) supabase.removeChannel(bloomChannel);
    } catch (_e) { /* cleanup 失败不应阻塞卸载 */ }
    if (rtTimer) clearTimeout(rtTimer);
  });
}
