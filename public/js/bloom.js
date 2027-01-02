/**
 * 你们的花 —— 真实养花玩法 + 花谱（2026-12-16，测试通道 3.10.16 版）
 *
 * 2026-12-16 花种扩容至 30 种（migration-bloom-species-expand.sql，仅新增 bloom_species 25 行）：
 *   · 原有 5 种（玫瑰/郁金香/百合/向日葵/桔梗）内建保留、行为与 DOM 钩子零回归；新增 25 种拆到
 *     bloom-species-{blossom,garden,wild,cluster,elegant}.js 五个模块（共用 bloom-species-kit.js），
 *     bloom.js 按 SQL sort_order（1..30）合并进 SPECIES 与 SHOWCASE_CAM；
 *   · 新花模块只 import kit，纯色填充（不引用渐变 id / 不自定义 DOM id）、实体不写 opacity、
 *     无定时器与随机数（动画只由 rAF 驱动，固定风时间下可复现）；
 *   · 扩容后的界面口径：去掉种子袋信息区的未解锁余数行（旧节点与样式一并删除），花谱只列已解锁卡 +
 *     末尾一张留白；浇灌提示按当前养分/阶段给下一步（feedHintFor）；「花肥」命名统一；
 *   · 种子袋演出期间花园高度锁保持到揭晓收起（dismissSeedReveal 才 unlockGardenHeight + 重算 ambScale），
 *     避免揭晓前后信息区高度差让土堆屏幕坐标漂移（去掉余量行后约 13px）；
 *   · 赏花镜头：30 种均校到花头底边与花名间距 ≥10px（新 25 种 showcaseCam 在各自模块）；
 *   · createBloomProbe(speciesId) 导出测试探针（把指定品种挂进当前页面采样，仅测试/视觉自检用）。
 *
 * 3.10.16 后续体验打磨（不另起版本号，随本通道合入）：
 *   · 30 种花写实分层开瓣（新增 25 种共用同一骨架，绘制工具箱见 bloom-species-kit.js）：花瓣周向角固定 + 原位外翻（无风车旋转），外层先内层后错峰，
 *     花苞壳/花萼/气球苞先实色包住再实体 display 交接，花心/花蕊最后露出；
 *   · 一步入谱 + 成功后花笺：满 30 底部主按钮「收进花谱」（唯一入谱入口、无确认弹窗），
 *     动效通道收束轻颤 → 花卡飞向左上花谱 → 书本反馈 → 花笺（印章仅 ok=true 后动态生成）；
 *   · 种子袋贴土静置 + 摇袋 → 开袋暖光 → 种子沿抛物线落土（真实土堆坐标）→ 回弹/涟漪/土屑 →
 *     新种子落点出现 + 揭晓「种子袋开出「X」」；降级/静帧/reduced-motion 瞬时到位；
 *   · 花谱卡与赏花弹层日期统一为「盛开于 YYYY.MM.DD」；入谱/抽种演出至揭晓收起期间锁花园区高度
 *     （dismissSeedReveal 解锁并重算环境缩放），避免 info 区显隐经 flex 改 garden 高度导致土堆屏幕坐标漂移。
 *   三处交互细节见下方「一、玩法」「二、画法」「三、降级与测试环境动效」。
 *
 * 3.10.16 视觉收尾（六项）：
 *   · 裂缝贴土堆表面并加土堆 clipPath；土屑改为「顶破土面」一次性的实色短弧特效
 *     （升 10–16px → 落回土面 → 沉入缩到 0 隐藏；降级通道不显示、加载/重绘不重复触发）；
 *     种壳两瓣 5–8 下落全程实色（不下调 opacity），沉入土堆被遮挡后再 display:none。
 *   · 光尘只出现在花期末段（n 22.5→30，23 起可见、27–30 渐强），9 粒围绕花头一圈（半径约 35–48），
 *     早/中期零可见光尘；降级/静帧模式固定风时间下确定性可复现。
 *   · 双子叶子叶永久保留为茎基两片小绿叶（嫩绿→成熟绿、不黄不落、随生长缩到约 65% 并向茎基靠拢）；
 *     删除飘落小叶 DOM 与渲染；单子叶（郁金香/百合）仍无子叶。
 *   · 叶片去掉 gloss 高光描边与多段侧脉：改为 outline/base/lo/light/midrib 五层——
 *     light 为无描边的柔和白渐变提亮上半叶（静态 shading），midrib 为极淡主脉（实色低对比）。
 *   · 实体部件（叶/叶柄/刺/花托/花/花苞壳/花萼/花瓣/花蕊/种壳/子叶/裂缝/土屑）任何一帧
 *     只允许完整实色可见或 display:none，不做 opacity 0↔1 的淡入淡出；透明度只留给光效
 *     （halo / 光尘 / 环境光 / 浇灌施肥 FX / UI 弹层）与静态明暗渐变。
 *   · 茎身顶端逐渐收窄到中下部约 52% 并以贝塞尔圆头封口（无平切横线，高光不出圆顶）；
 *     实色顶芽/卷叶尖从出苗后一直贴在茎顶（n 5→15），花苞出现即实体交接（顶芽直接隐藏）。
 *   3.10.15 既有：生长 0–30 关键帧连续映射、自适应弹簧与施肥新特效、花谱剪影卡与赏花重播。
 *
 * 一、玩法（由真实待办数据驱动，双人共享一个花房钱包 + 同一株花）
 *   · 每株花需 30 点养分：水滴 1 滴 = +1，花肥 1 份 = +3；g = min(1, 养分 / 30)
 *   · 每日登录（每账号每天 +1 水滴）、新建待办（每个首次 +1 花肥，每天前 3 个）、
 *     完成待办（每个首次 +2 花肥，取消后再完成不重复；每天前 3 个）—— 全部由
 *     服务端原子 RPC 入账（supabase/migration-bloom-gameplay.sql），前端只展示轻提示。
 *   · 手动浇灌：花名上方两枚资源按钮（水滴 ×N / 花肥 ×N），数量常驻；
 *     0 时置灰并轻提示，养分满 30（盛放）后按钮置灰防误消耗。
 *   · 差 1~2 点满 30 时仍可喂花肥：立刻盛放，超出 1~2 点记为「下一株余粮」，
 *     下一株落土时继承为初始养分（继承不改变「待盛开」状态 —— 是否开始养看 fed）。
 *   · 一步入谱：养分满 30 时底部信息区出现固定主按钮「收进花谱」（仅按钮入谱；植株不再响应触摸）；
 *     不弹确认，点击即调 bloom_archive()（busy 守卫只调一次）。
 *     动效通道：花朵轻颤/收束 → 花卡飞向左上花谱按钮（约 400ms，不阻塞 RPC）→ 书本按钮轻弹反馈
 *     → 成功后出现花笺（花名 / 花语 / YYYY.MM.DD /「已入谱」印章），约 1.8s 自动收起或点一下提前收起；
 *     印章只在 bloom_archive() 返回 ok=true 后才创建进 DOM。失败不盖章不出花笺并重新按快照同步。
 *     降级/reduced-motion/fx-off 不播飞行与花笺动效，直接完成并进入 seedbag/done。
 *     不点就一直盛放：不催促、不自动重置、不枯萎。
 *   · 种子袋：入谱后若仍有未解锁品种 → 袋子静置在真实土堆顶面（底部贴土面，不居中悬浮）；
 *     信息区提示「点开种子袋，看看下一朵是什么花」。
 *     点开随机抽 1 个未解锁品种（不花钱、不重复、不落空）：动效通道播「摇袋 → 开袋暖光 →
 *     种子沿小抛物线落到 SVG 土面顶点的屏幕坐标（getScreenCTM 映射）→ 落地回弹/涟漪/土屑 →
 *     新种子在落点出现」并揭晓「种子袋开出「X」」+ 花语；演出期间 hold 舞台，不提前让新植株上台；
 *     降级通道瞬时落土 + 结果文案可断言。全部 30 种解锁并入谱后进入终局态 done：
 *     空土堆 + 花名「花谱已齐」+「这一批花都开好了，更多新花正在来的路上」+ 主按钮「去花谱赏花」；
 *     后续扩充新花种使 done 仍有未解锁品种时改为「新花到了 · 种下新花」再开种子袋。
 *   · 花谱：左上纯图标书本按钮（无文字胶囊）；有新花待赏时图标轻亮暖色圆底并在下方出现可点击的
 *     入口气泡（单朵「你们的X开好啦 · 去赏花 ›」/多朵合并「你们的花开好啦 · 去赏花 ›」），
 *     按人 × 按花一次性（本机 localStorage `youai_bloom_hints_v1`，按 userId 分开，首次建记录时
 *     把当时已盛开花一次性记为已见）。只列已解锁卡片 + 末尾一张留白卡（四句文案轮换）：
 *     已盛开卡片 = 彩色盛开 mini SVG + 花名 / 花语 /「已盛开」+「盛开于 YYYY.MM.DD」+ 右侧「赏花 ›」，
 *     首次打开含未见新花的花谱会把第一张未见卡滚入可见区并金边轻亮一次（不弹气泡）；
 *     点击打开赏花弹层（打开默认从花苞→盛开播一遍 2.2s，可点花图跳到终态；
 *     花名 / 花语 / 盛开于日期 /「再看一次盛开」重播）；未盛开卡片 = 当前生长形态的淡色剪影
 *     （不提前泄露颜色形态）+ 花名 / 花语 /「正在生长」或「待盛开」，不可点击。
 *     `bloom_book` 字段与 RPC 返回不变。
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
 *   · 五种内建花：玫瑰（原画法/配色保留，接入连续曲线与 27–30 再舒展）、郁金香（珊瑚橙红杯状）、
 *     百合（奶白 + 香槟金六出星形）、向日葵（暖黄舌状花瓣 + 深棕花盘）、
 *     桔梗（蓝紫五裂星形，闭合期是气球状花苞）。
 *   · 新增 25 种（按 SQL sort_order 6..30，模块见文件顶部注释）：
 *     樱花/桃花/梅花/山茶/栀子（blossom）· 牡丹/绣球/康乃馨/雏菊/木槿（garden）·
 *     虞美人/波斯菊/大丽花/三色堇/紫罗兰（wild）· 薰衣草/铃兰/风信子/茉莉/桂花（cluster）·
 *     鸢尾/马蹄莲/木棉/勿忘我/满天星（elegant）。
 *   · 写实分层开瓣：花瓣周向角固定（不再用 rotate(a×open) 风车旋转），开放只驱动
 *     外翻角（内扣→直立→外展）、径向距离（近→远）、瓣长/瓣宽（收→展）；外层先、内层后连续错峰；
 *     花苞壳/花萼/气球苞先实色包住花瓣，待花瓣接住轮廓后实体 display 切换；花心/花蕊最后露出。
 *     玫瑰外 5→中 5→内 4；向日葵总苞/苞壳先松 + 外 14 射线 + 内 12 紧随 + 花盘连续长大；
 *     百合 6 片固定 0/60/120/180/240/300° 外轮略先内轮略后；郁金香保持杯形外瓣先倾内瓣随后；
 *     桔梗 5 瓣固定 72° 从收拢星形翻开。降级/静帧/reduced-motion 固定风时间下可复现。
 *   · 弹性：点植株/浇灌用阻尼弹簧的挤压拉伸。
 *
 * 三、降级与测试环境动效（与 reveal-card / achievements 同一原则）
 *   · isFxEnabled() 为假（E2E 默认 __e2e_fx_off=1）或 prefers-reduced-motion 时：
 *     不跑 rAF、不做过渡/特效 —— 静态停在当前真实 g，浇灌/入谱/抽奖全部瞬时完成
 *     （功能完全不变，只是不动；赏花打开直接盛开终态、入口气泡静止）。
 *   · 测试环境会给 <html> 挂 .e2e-stable（Appium idle 依赖顶栏常驻动画静止），
 *     但它**不再关闭花房动效**：人工测试包同样需要流畅生长与浇灌反馈。
 *     花房实例在允许动效时挂 `.bloom-stage--motion`，style.css 只放行花房内明确列出的
 *     过渡/一次性特效（含花笺/飞卡/书本反馈/种子袋摇袋开袋呼吸与落土 FX）；
 *     顶栏常驻动画与形态叠化仍保持静止（自动化 E2E 走 __e2e_fx_off=1 降级）。
 *   · 顶栏入口常驻动画仍只靠 CSS（5s 轻摆，仅苞/花挂 sway）；
 *     形态切换叠化 ~180ms 只在动效开且非 e2e-stable / 非 reduced-motion 时启用。
 *   · 顶栏不跑 rAF / setInterval 常驻循环；updateBloomEntry 只依据真实品种与真实 g。
 *   · 生长过渡：临界阻尼弹簧自适应步长（+1 约 0.8–1s、+3 约 1.1–1.3s），每次浇灌都
 *     播放轻量特效（水滴+涟漪，或金色主颗粒领落 + 6 颗小金粒 + 金环涟漪 + 星点 +
 *     植株轻弹），跨阶段时花头再叠一层柔光并保留 glow；进度条/「养分 n / 30」按真实养分即时更新。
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
 *   bloomOpenSeedbag 全部返回同一份状态快照：
 *     { wallet:{water,fertilizer}, state:{phase: planted|seedbag|done,species,nutrients,overflow,fed},
 *       book:[{species,unlockedAt,firstBloomAt,lastBloomAt,bloomCount,status}],
 *       lockedCount }
 *   测试渠道包的测试环境另有 bloomTestReset（supabase/test-only/bloom-test-reset.sql，仅测试库）：
 *   重置为初始玫瑰 0 养分、花谱仅玫瑰、水滴/花肥各 60，返回同构快照。
 *   测试重置属于测试专用工具：生产渠道包（主默认=生产库）不渲染测试重置按钮，
 *   即使经「切换环境」连到测试库也不出现；测试环境角标与 e2e-stable 跟随 CURRENT_ENV（不限渠道）。
 *   Realtime 订阅 bloom_wallet / bloom_state / bloom_book 三表，收到变更即刷新快照；
 *   回前台（visibilitychange）也会补拉一次 —— 双账号共享数据实时/刷新后一致。
 *
 * 配色刻意**不引用** App 的 semantic token：界面是樱粉，花也是樱粉会糊在一起。
 * 这里用中性米白底 + 香槟金强调，让花成为画面里唯一的暖色。
 */

import { isFxEnabled } from './theme.js';
import { isTestEnv, isTestChannel } from './env-switch.js';
import { db } from './db.js';
import { supabase } from './supabase.js';
import { track } from './track.js';
import { flyToHeart } from './heart-flight.js';
import { createBloomCanvasFxKit, SPARROW_FLY_MS, SPARROW_ENTRY_LAND_MS } from './bloom-canvas-fx.js';
import { setGiftBell } from './messages.js';
import {
  VISITOR_KINDS, VISITOR_LEAVE_LINES, visitorPresentKind, visitorWarmthOf,
  visitorWarmthAria, visitorWarmthLine, visitorReleaseHint, visitorTraceLine,
} from './bloom-visitor.js';
// [测试渠道专用·花房测试工具] 发布生产前注释本行即可停用场景/访客切换面板（勿删除，后续测试仍需复用）
import { readTestSceneOverride, readTestDayOverride, mountBloomTestTools } from './bloom-test-tools.js';
import {
  foliage as blossomFoliage, leafShapes as blossomLeafShapes, flowers as blossomFlowers,
  species as blossomSpecies, showcaseCam as blossomCam,
} from './bloom-species-blossom.js';
import {
  foliage as gardenFoliage, leafShapes as gardenLeafShapes, flowers as gardenFlowers,
  species as gardenSpecies, showcaseCam as gardenCam,
} from './bloom-species-garden.js';
import {
  foliage as wildFoliage, leafShapes as wildLeafShapes, flowers as wildFlowers,
  species as wildSpecies, showcaseCam as wildCam,
} from './bloom-species-wild.js';
import {
  foliage as clusterFoliage, leafShapes as clusterLeafShapes, flowers as clusterFlowers,
  species as clusterSpecies, showcaseCam as clusterCam,
} from './bloom-species-cluster.js';
import {
  foliage as elegantFoliage, leafShapes as elegantLeafShapes, flowers as elegantFlowers,
  species as elegantSpecies, showcaseCam as elegantCam,
} from './bloom-species-elegant.js';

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
 *  8–15  真叶舒展、子叶守在茎基（画面：复叶长成，两片子叶保留为茎基小绿叶）
 *  16–22 结出花苞、紧闭（画面：花苞出现并长大，花瓣尚未展开）
 *  23–26 花瓣慢慢舒开（画面：花瓣从合拢到接近全开）
 *  27–30 开得正好（画面：完全盛开并继续舒展：花头 94%→100%、外瓣再张、镜头轻推 3–5%）
 * 文案阈值与 growthAt 的关键帧（0/5/8/16/23/27/30）一一对应，
 * 且不写「看不出颜色」这类与花苞美术（花苞阶段已带本品种花色）矛盾的描述。
 */
const STAGES = [
  { min: 0, copy: '埋在土里，还没醒' },
  { min: 5, copy: '顶出土了，先伸出两片子叶探探' },
  { min: 8, copy: '真叶一片片舒开，子叶守在茎基' },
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
const smooth01 = (u) => {
  u = clamp01(u);
  return u * u * (3 - 2 * u);
};

/* ───────────────────────── 生长关键帧曲线（0 / 5 / 8 / 16 / 23 / 27 / 30） ───────────────────────── */

/**
 * 分段关键帧插值：pts = [[养分点, 值, 进入该点的缓动?], ...]（单位 = 养分 0..30）
 * 缓动：'lin' 线性 / 'smooth' smoothstep / 'in' / 'in3' / 'out'；缺省 smooth。
 * 全部曲线在相邻整数养分之间都保持变化（不提前饱和），与阶段文案阈值 0/5/8/16/23/27 对齐。
 */
function keyed(n, pts) {
  if (n <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [b, vb, easeKind] = pts[i];
    if (n <= b) {
      const [a, va] = pts[i - 1];
      let u = (n - a) / (b - a);
      if (easeKind === 'lin') { /* 线性 */ }
      else if (easeKind === 'in') u = u * u;
      else if (easeKind === 'in3') u = u * u * u;
      else if (easeKind === 'out') u = 1 - (1 - u) * (1 - u);
      else u = u * u * (3 - 2 * u);
      return va + (vb - va) * u;
    }
  }
  return pts[pts.length - 1][1];
}

/** 关键帧表提为模块常量：growthAt 每帧被 renderPlant 调用，避免 60fps 下重复分配数组 */
const GROW_KEYS = {
  stem: [[0, 0, 'lin'], [5, 0.12, 'in3'], [8, 0.30, 'smooth'], [16, 0.62, 'smooth'], [23, 0.86, 'smooth'], [27, 0.955, 'smooth'], [30, 1.0, 'smooth']],
  leaf: [[0, 0, 'lin'], [5, 0.14, 'smooth'], [8, 0.34, 'smooth'], [16, 0.64, 'smooth'], [23, 0.88, 'smooth'], [27, 0.96, 'smooth'], [30, 1.0, 'smooth']],
  // 花苞/花头：n≤15 完全不存在（display:none，不做透明度淡入），15→16 以实色小芽长大到 0.45
  headScale: [[0, 0, 'lin'], [15, 0, 'lin'], [16, 0.45, 'smooth'], [23, 0.82, 'smooth'], [27, 0.94, 'smooth'], [30, 1.0, 'smooth']],
  // 开瓣度：22 前紧闭；23 起连续放量（23=0.08 / 25=0.38 / 27=0.76 / 30=1），整数档位无死区
  open: [[0, 0, 'lin'], [5, 0, 'lin'], [8, 0, 'lin'], [22, 0, 'lin'], [23, 0.08, 'smooth'], [25, 0.38, 'smooth'], [27, 0.76, 'smooth'], [30, 1.0, 'smooth']],
  tension: [[0, 0.25, 'lin'], [5, 0.30, 'smooth'], [8, 0.38, 'smooth'], [16, 0.46, 'smooth'], [23, 0.62, 'smooth'], [27, 0.86, 'smooth'], [30, 1.0, 'smooth']],
  coreFull: [[0, 0.5, 'lin'], [5, 0.5, 'smooth'], [8, 0.55, 'smooth'], [16, 0.60, 'smooth'], [23, 0.68, 'smooth'], [27, 0.75, 'smooth'], [30, 1.0, 'smooth']],
  cam: [[0, 0, 'lin'], [5, 0.13, 'smooth'], [8, 0.26, 'smooth'], [16, 0.54, 'smooth'], [23, 0.80, 'smooth'], [27, 0.955, 'smooth'], [30, 0.918, 'smooth']],
  light: [[0, 0.25, 'lin'], [5, 0.36, 'smooth'], [8, 0.46, 'smooth'], [16, 0.60, 'smooth'], [23, 0.76, 'smooth'], [27, 0.86, 'smooth'], [30, 1.0, 'smooth']],
  // 光尘：只在花期末段出现（22.5 前恒 0，23 起可见，27–30 渐强到 1）
  motes: [[0, 0, 'lin'], [22.5, 0, 'lin'], [23, 0.45, 'smooth'], [27, 0.80, 'smooth'], [30, 1.0, 'smooth']],
  glow: [[0, 0, 'lin'], [5, 0, 'smooth'], [8, 0.02, 'smooth'], [16, 0.10, 'smooth'], [23, 0.30, 'smooth'], [27, 0.55, 'smooth'], [30, 0.95, 'smooth']],
  seedSplit: [[0, 0, 'lin'], [4.4, 1, 'smooth'], [30, 1, 'lin']],
  seedDrop: [[0, 0, 'lin'], [5, 0, 'lin'], [8, 1, 'out'], [30, 1, 'lin']],
  mound: [[0, 0, 'lin'], [5, 1, 'out'], [8, 0.35, 'smooth'], [16, 0.25, 'smooth'], [23, 0.20, 'smooth'], [27, 0.18, 'smooth'], [30, 0.15, 'smooth']],
  crackGrow: [[0, 0, 'lin'], [4.6, 1, 'smooth'], [30, 1, 'lin']],
  crackClose: [[0, 0, 'lin'], [5, 0, 'lin'], [8.2, 1, 'smooth'], [30, 1, 'lin']],
  // 子叶成熟度：8→27 从 0 到 1（只驱动变绿/缩小/靠拢茎基，不再变黄、下垂、脱落）
  cotylMature: [[0, 0, 'lin'], [8, 0, 'lin'], [27, 1, 'smooth'], [30, 1, 'lin']],
};

/**
 * 生长参数 g（0..1）→ 画面连续指标。
 * 关键帧 0 / 5 / 8 / 16 / 23 / 27 / 30 对应养分整数点：
 *   0–4  种子鼓胀、土面微隆、种壳裂开、芽尖探头
 *   5–7  子叶/尖芽出土并展开（子叶实色，无透明度渐隐）
 *   8–15 真叶舒展、子叶守在茎基（嫩绿→成熟绿、缩到约 65%、靠拢茎基）
 *   16–22 花苞出现并长大、紧闭（n≤15 不存在 → 16 起实色）
 *   23–26 花瓣慢慢舒开（花苞壳/花萼实体隐藏或保留实色）
 *   27–30 继续舒展：花头 94%→100%、外瓣再张、花心更饱满、柔光/光尘渐强、镜头轻推约 4%
 * 光尘只在 22.5→30 出现（23 起可见）；子叶成熟度 cotylMature 8→27 递增到 1。
 * 纯函数（导出供 E2E 直接验证曲线单调性 / 无饱和 / 无跳变）。
 */
export function growthAt(g) {
  const gc = clamp01(Number(g) || 0);
  const n = gc * NUTRIENT_MAX;
  const K = GROW_KEYS;
  const stem = keyed(n, K.stem);
  const leaf = keyed(n, K.leaf);
  const headScale = keyed(n, K.headScale);
  const open = keyed(n, K.open);
  const tension = keyed(n, K.tension);
  const coreFull = keyed(n, K.coreFull);
  const cam = keyed(n, K.cam);
  const light = keyed(n, K.light);
  const motes = keyed(n, K.motes);
  const glow = keyed(n, K.glow);
  const seedSplit = keyed(n, K.seedSplit);
  const seedDrop = keyed(n, K.seedDrop);
  const mound = keyed(n, K.mound);
  const crackGrow = keyed(n, K.crackGrow);
  const crackClose = keyed(n, K.crackClose);
  const cotylEmerge = smooth01(seg(n, 4.2, 5.2));
  const cotylMature = keyed(n, K.cotylMature);
  const late = smooth01(seg(n, 27, 30));
  const G = 3.30 - 1.75 * cam;
  const BY = 408 + 60 * cam;
  return {
    g: gc, n, stem, leaf, headScale, budScale: headScale, open, tension, coreFull,
    cam, G, BY, light, motes, glow, seedSplit, seedDrop, mound, crackGrow, crackClose,
    cotylEmerge, cotylMature, late,
  };
}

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

/** 土堆轮廓（裂缝 clipPath 与土堆共用同一条 d：裂缝永远只画在土堆表面上） */
const MOUND_D = 'M101,231 C100,224 107,217 118,212.5 C127,209 137,206.5 150,206.5 C163,206.5 173,209.5 181,213.5 C192,219 200,224.5 199,231 C198.5,234 196,235 192,235 L108,235 C104,235 101.5,234 101,231 Z';

/** 弧形裂纹：从种子两侧沿土面延伸 + 分叉（坐标全部落在土堆顶部弧线以内，叠加土堆 clipPath 防缩放溢出） */
const CRACK_PATHS = [
  { d: 'M145.5,211.6 C140,212.4 134.6,214.1 129.4,216.6 C124.6,218.9 120.2,221.4 116.2,224.2', w: 1.8, main: true },
  { d: 'M131.2,215.8 C127.6,217.4 124.2,219.6 121.4,222.2', w: 1.3, main: false },
  { d: 'M154.5,211.6 C160,212.4 165.4,214.1 170.6,216.6 C175.4,218.9 179.8,221.4 183.8,224.2', w: 1.8, main: true },
  { d: 'M168.8,215.8 C172.4,217.4 175.8,219.6 178.6,222.2', w: 1.3, main: false },
];

/**
 * 土屑一次性特效（顶破土面那一次才播放）：4 块实色土屑从土面位置被顶起 →
 * 短弧线升约 12–15px（画面像素；小角度旋转 ≤45°，全程实色）→ 受重力落回土堆表面 →
 * 贴土面沉入并缩到 0 后隐藏。动画状态由 stage 的 crumbStart 时间戳驱动（见 renderPlant），
 * 任何静止/降级/重绘状态 crumbs 都是 display:none，绝不留下停在空中的土屑。
 */
const CRUMB_TRIGGER_N = 4.4;
const CRUMB_FX_DUR = 1.42;
// 土屑位于 baseFront（随 plantWrap 缩放 ≈3.1 倍）：局部 4.0–4.8 在世界画面里约 12–15px
const CRUMB_G = 42;
const CRUMB_SINK = 0.32;
const CRUMB_SPECS = [
  { x: 120.5, y: 213.0, r: -10, dx: -5.2, apex: 4.2, rot: -32, delay: 0.00, d: 'M-2.2,0.9 L0.4,-1.8 L2.4,-0.5 L1.6,1.5 L-1.1,1.7 Z' },
  { x: 134.0, y: 209.0, r: 6, dx: -3.4, apex: 4.8, rot: 28, delay: 0.05, d: 'M-2.0,0.8 L0.2,-1.9 L2.5,-0.6 L1.7,1.4 L-1.0,1.8 Z' },
  { x: 166.0, y: 209.0, r: -7, dx: 3.6, apex: 4.5, rot: -26, delay: 0.03, d: 'M-1.7,0.7 L0.3,-1.5 L1.9,-0.4 L1.2,1.2 L-0.8,1.4 Z' },
  { x: 179.5, y: 213.8, r: 12, dx: 5.0, apex: 4.0, rot: 34, delay: 0.08, d: 'M-1.8,0.6 L0.2,-1.6 L2.0,-0.4 L1.3,1.3 L-0.9,1.4 Z' },
];

/** 一小堆松土（三块明暗 + 碎土粒），前面压一颗小石子 */
function buildBase(front) {
  // 土屑画在土堆填充之下：飞行时在土面之上可见，落回/沉入后被土堆轮廓自然遮挡
  const crumbsG = mk('g', { id: 'bl-crumbs' });
  front.appendChild(crumbsG);
  const crumbs = CRUMB_SPECS.map((c, i) => {
    const v0 = Math.sqrt(2 * CRUMB_G * c.apex);
    const T = 2 * v0 / CRUMB_G;
    const g = mk('g', { class: 'bl-crumb', 'data-crumb': String(i), display: 'none' });
    g.appendChild(mk('path', {
      d: c.d, fill: CRUMB, stroke: '#3a241d', 'stroke-width': 1, 'stroke-linejoin': 'round',
      'vector-effect': 'non-scaling-stroke',
    }));
    crumbsG.appendChild(g);
    return { g, x: c.x, y: c.y, r: c.r, dx: c.dx, rotDelta: c.rot, delay: c.delay, v0, T };
  });

  toon(front, MOUND_D, EARTH, EARTH_LINE, 2.6);
  front.appendChild(mk('path', { d: 'M108,227 C110,220 119,214.5 130,211.5 C138,209.5 145,208.5 151,208.5 C143,213 137,220 135,229 C126,231 115,231 108,227 Z', fill: EARTH_HI }));
  front.appendChild(mk('path', { d: 'M153,208.5 C163,208.8 173,210.5 181,214 C191,219.5 198,225 197.5,231 C197,233.5 195,234.5 192,234.5 L166,234.5 C170,227 165,215 153,208.5 Z', fill: EARTH_LO }));
  dots(front, [[122, 222, 1.5], [134, 216, 1.2], [146, 214, 1.4], [161, 217, 1.3], [174, 223, 1.5], [186, 229, 1.2], [141, 226, 1.1], [158, 228, 1.2]], CRUMB);
  dots(front, [[128, 219, 1.0], [150, 220, 1.0], [169, 220, 1.0]], EARTH_HI);
  // 发芽时土面裂开的弧形缝（pathLength=1 ⇒ 用 stroke-dashoffset 控制生长/合拢；clip 在土堆轮廓内）
  const crack = mk('g', {
    id: 'bl-crack', fill: 'none', stroke: '#3a241d', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'clip-path': 'url(#bl-moundClip)', display: 'none',
  });
  const crackPaths = CRACK_PATHS.map((c) => {
    const el = mk('path', {
      d: c.d, 'stroke-width': c.w, 'vector-effect': 'non-scaling-stroke',
      'data-main': c.main ? '1' : '0',
    });
    crack.appendChild(el);
    let len = 0;
    try { len = el.getTotalLength(); } catch (_e) { len = 0; }
    if (len > 0) {
      el.setAttribute('stroke-dasharray', `${len.toFixed(2)} ${len.toFixed(2)}`);
      el.setAttribute('stroke-dashoffset', len.toFixed(2));
      return { el, main: c.main, len };
    }
    el.setAttribute('pathLength', '1');
    el.setAttribute('stroke-dasharray', '1 1');
    el.setAttribute('stroke-dashoffset', '1');
    return { el, main: c.main, len: 1 };
  });
  front.appendChild(crack);
  stone(front, 112, 236.5, 7.5, 5);
  dots(front, [[92, 238, 1.1], [99, 240.5, 0.8], [204, 238.5, 1.2], [211, 241, 0.8], [126, 240, 0.9], [178, 240.5, 1.0]], CRUMB);
  return { crack, crackPaths, crumbs };
}

/* ───────────────────────── 叶片形状库 & 品种叶形配置（5 种花共享骨架，各用各的叶） ───────────────────────── */

/** 开放 Catmull-Rom → 三次贝塞尔（不含起点 M，供拼接） */
function catmullOpen(pts) {
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  return d;
}

/**
 * 生成一片叶子的轮廓与下半叶遮罩：
 * - 叶基在 (0,0)，叶尖在 (L,0)，上下对称
 * - teeth>0 时用折线锯齿（谷/峰交替）；否则用 Catmull-Rom 平滑曲线
 * - alpha 控制最宽处位置（小=靠叶基，披针/宽带；大=靠中后段，卵形），q 控制叶尖胖瘦
 * - heart 让叶基更宽（心形/卵形粗叶）
 */
function leafProfileD(L, W, opts = {}) {
  const { teeth = 0, depth = 0.16, alpha = 0.8, q = 0.7, heart = 0, samples = 12 } = opts;
  const halfAt = (u, peak) => {
    const base = Math.pow(Math.sin(Math.PI * Math.pow(u, alpha)), q) * (W / 2);
    let w = base;
    if (heart) w *= 1 + heart * Math.exp(-Math.pow((u - 0.2) / 0.18, 2));
    if (teeth > 0) {
      const env = 0.42 + 0.58 * Math.sin(Math.PI * clamp01(u));
      if (peak === true) w = base * (1 + depth * env);
      else if (peak === false) w = base * (1 - depth * 0.38 * env);
    }
    return w;
  };
  const upper = [[0, 0]];
  if (teeth > 0) {
    upper.push([0.03 * L, halfAt(0.03, true) * 0.9]);
    const n = teeth * 2;
    const u0 = 0.06, u1 = 0.965;
    for (let i = 0; i <= n; i++) {
      const u = u0 + (u1 - u0) * (i / n);
      upper.push([u * L, halfAt(u, i % 2 === 1)]);
    }
    upper.push([L, 0]);
  } else {
    for (let i = 1; i < samples; i++) {
      const u = i / samples;
      upper.push([u * L, halfAt(u, null)]);
    }
    upper.push([L, 0]);
  }
  const lowerRev = upper.slice().reverse().map(([x, y]) => [x, -y]); // 叶尖 → 叶基
  let d = `M${upper[0][0]},${upper[0][1]}`;
  if (teeth > 0) {
    for (let i = 1; i < upper.length; i++) d += ` L${upper[i][0].toFixed(2)},${upper[i][1].toFixed(2)}`;
    for (let i = 1; i < lowerRev.length; i++) d += ` L${lowerRev[i][0].toFixed(2)},${lowerRev[i][1].toFixed(2)}`;
  } else {
    d += catmullOpen(upper);
    d += catmullOpen(lowerRev);
  }
  d += ' Z';
  let lo = `M0,0 Q${(L * 0.5).toFixed(2)},${(-W * 0.03).toFixed(2)} ${L},0`;
  if (teeth > 0) {
    for (let i = 1; i < lowerRev.length; i++) lo += ` L${lowerRev[i][0].toFixed(2)},${lowerRev[i][1].toFixed(2)}`;
  } else {
    lo += catmullOpen(lowerRev);
  }
  lo += ' Z';
  // 主脉只有一条：叶基 → 叶尖的极淡弧线（不再有侧脉多段线）
  const mid = `M${(L * 0.06).toFixed(2)},0 Q${(L * 0.52).toFixed(2)},${(-W * 0.035).toFixed(2)} ${(L * 0.93).toFixed(2)},0`;
  return { d, lo, mid };
}

const LEAF_SHAPES = {
  rose: leafProfileD(38, 19.5, { teeth: 7, depth: 0.22, alpha: 0.82, q: 0.68 }),
  tulip: leafProfileD(48, 14.5, { alpha: 0.58, q: 0.86, samples: 14 }),
  lily: leafProfileD(30, 8.8, { alpha: 0.62, q: 0.98, samples: 12 }),
  sunflower: leafProfileD(30, 23, { teeth: 4, depth: 0.34, alpha: 0.76, q: 0.6, heart: 0.28 }),
  bellflower: leafProfileD(24, 16.5, { teeth: 5, depth: 0.2, alpha: 0.8, q: 0.72 }),
};

/**
 * 五种花各自的叶形配置（共享同一套叶片装配/风动/展开骨架）：
 * - budType：dicot 双子叶（保留两片子叶）/ monocot 单子叶（尖芽卷叶尖，无子叶）
 * - kind：pinnate 羽状复叶 / strap 宽带形基生叶 / spiral 细长披针螺旋 / alternate 宽心形粗叶互生 / opposite 近对生带锯齿
 * - nodes：叶节（frac = 相对长成株高位置、side 朝向、size 大小、ph 风相位）
 * - elev(frac)：叶柄/叶基的仰角；closedDeg→restDeg：叶片随展开从合拢到舒展的局部旋转
 */
const FOLIAGE = {
  rose: {
    id: 'rose', budType: 'dicot', kind: 'pinnate',
    nodes: [
      { frac: 0.24, side: 1, size: 0.80, ph: 0.4 },
      { frac: 0.37, side: -1, size: 0.94, ph: 2.1 },
      { frac: 0.50, side: 1, size: 1.00, ph: 1.0 },
      { frac: 0.62, side: -1, size: 0.94, ph: 3.4 },
      { frac: 0.72, side: 1, size: 0.80, ph: 4.8 },
    ],
    elev: (f) => 30 - 8 * f,
    petiole: { len: 11, wOut: 4.2, wIn: 1.9, line: '#34533a', inner: '#5f9f63' },
    leaflet: true,
    thorns: true,
    line: '#34533a',
    vein: '#2b4d33',
    base: ['#3f7a4a', '#5d9a5f'],
    lo: ['#2e6040', '#447a4a'],
    hi: ['#a8d8a0', '#c9ebba'],
  },
  tulip: {
    id: 'tulip', budType: 'monocot', kind: 'strap',
    nodes: [
      { frac: 0.13, side: 1, size: 0.94, ph: 0.7 },
      { frac: 0.20, side: -1, size: 1.00, ph: 2.3 },
      { frac: 0.27, side: 1, size: 0.88, ph: 3.9 },
    ],
    elev: (f) => 64 - 12 * f,
    petiole: { len: 0, wOut: 0, wIn: 0, line: '#356155', inner: '#82b5a1' },
    leaflet: false,
    thorns: false,
    sheath: true,
    closedDeg: -16,
    restDeg: 7,
    line: '#356155',
    vein: '#4a7f71',
    base: ['#5d9684', '#7fb3a0'],
    lo: ['#467d70', '#649a8c'],
    hi: ['#c8e8da', '#e0f5ec'],
  },
  lily: {
    id: 'lily', budType: 'monocot', kind: 'spiral',
    nodes: [
      { frac: 0.16, side: 1, size: 0.86, ph: 0.2 },
      { frac: 0.25, side: -1, size: 0.94, ph: 1.7 },
      { frac: 0.34, side: 1, size: 1.00, ph: 3.0 },
      { frac: 0.43, side: -1, size: 0.96, ph: 4.4 },
      { frac: 0.52, side: 1, size: 0.92, ph: 1.1 },
      { frac: 0.61, side: -1, size: 0.86, ph: 2.6 },
      { frac: 0.70, side: 1, size: 0.78, ph: 3.8 },
      { frac: 0.77, side: -1, size: 0.70, ph: 0.7 },
    ],
    elev: (f) => 48 - 10 * f,
    petiole: { len: 4.5, wOut: 2.6, wIn: 1.3, line: '#2f5b3c', inner: '#7ab370' },
    leaflet: false,
    thorns: false,
    closedDeg: -24,
    restDeg: 11,
    line: '#2f5b3c',
    vein: '#3c7348',
    base: ['#4f8f56', '#6fa968'],
    lo: ['#3c7649', '#55905c'],
    hi: ['#c9e9b8', '#e2f5d3'],
  },
  sunflower: {
    id: 'sunflower', budType: 'dicot', kind: 'alternate',
    nodes: [
      { frac: 0.22, side: 1, size: 1.00, ph: 0.3 },
      { frac: 0.36, side: -1, size: 0.98, ph: 2.2 },
      { frac: 0.50, side: 1, size: 0.88, ph: 1.1 },
      { frac: 0.62, side: -1, size: 0.76, ph: 3.6 },
      { frac: 0.72, side: 1, size: 0.64, ph: 4.9 },
    ],
    elev: (f) => 24 - 6 * f,
    petiole: { len: 14, wOut: 5.0, wIn: 2.1, line: '#2d5434', inner: '#6fa85f' },
    leaflet: false,
    thorns: false,
    closedDeg: -30,
    restDeg: 10,
    line: '#2d5434',
    vein: '#2a5831',
    base: ['#4a8a4b', '#68a85e'],
    lo: ['#3a7244', '#4f8854'],
    hi: ['#b6dd9a', '#d0edb8'],
  },
  bellflower: {
    id: 'bellflower', budType: 'dicot', kind: 'opposite',
    nodes: [
      { frac: 0.22, side: 1, size: 0.86, ph: 0.2 },
      { frac: 0.235, side: -1, size: 0.86, ph: 2.6 },
      { frac: 0.38, side: 1, size: 0.96, ph: 1.4 },
      { frac: 0.395, side: -1, size: 0.96, ph: 3.8 },
      { frac: 0.54, side: 1, size: 0.90, ph: 0.9 },
      { frac: 0.66, side: -1, size: 0.82, ph: 2.9 },
      { frac: 0.75, side: 1, size: 0.72, ph: 4.5 },
    ],
    elev: (f) => 28 - 8 * f,
    petiole: { len: 6, wOut: 3.0, wIn: 1.4, line: '#2f574c', inner: '#7db09c' },
    leaflet: false,
    thorns: false,
    closedDeg: -34,
    restDeg: 2,
    line: '#2f574c',
    vein: '#37675a',
    base: ['#568b77', '#70a68f'],
    lo: ['#447869', '#588d7c'],
    hi: ['#bfe4d6', '#d5f1e6'],
  },
};
/** 导出供 E2E 断言 5 种叶形配置各不相同（只读） */
export const FOLIAGE_PROFILES = FOLIAGE;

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
    <clipPath id="bl-moundClip"><path d="${MOUND_D}"/></clipPath>
    <!-- 叶片柔和提亮（上半叶由亮到透，无描边；静态明暗渐变允许低透明度） -->
    <linearGradient id="bl-leafHiG" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".36"/>
      <stop offset=".42" stop-color="#ffffff" stop-opacity=".10"/>
      <stop offset=".58" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="bl-haloG" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#ffe9c4" stop-opacity=".78"/>
      <stop offset=".52" stop-color="#ffe2b8" stop-opacity=".34"/>
      <stop offset="1" stop-color="#ffe2b8" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="bl-seedClipL">
      <path d="M128,198 L150,198 L150,210.5 L151.7,213.4 L149.1,216.2 L151.3,219.2 L148.7,222.2 L150.5,225.2 L150,229 L150,242 L128,242 Z"/>
    </clipPath>
    <clipPath id="bl-seedClipR">
      <path d="M172,198 L150,198 L150,210.5 L151.7,213.4 L149.1,216.2 L151.3,219.2 L148.7,222.2 L150.5,225.2 L150,229 L150,242 L172,242 Z"/>
    </clipPath>
  </defs>

  <g id="bl-plantWrap">
    <ellipse cx="150" cy="238" rx="108" ry="13" fill="url(#bl-gndG)"/>
    <ellipse id="bl-ground" cx="150" cy="236" rx="50" ry="5" fill="#6f655c" opacity=".20"/>

    <g id="bl-seedG" transform="translate(0,-14)">
      <g id="bl-seed">
        <g id="bl-seedL" clip-path="url(#bl-seedClipL)">
          <path d="M150,210.5 C158.5,212.5 161,221 150,227.5 C139,221 141.5,212.5 150,210.5 Z" fill="#6e4f38" stroke="#6e4f38" stroke-width="2.2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
          <path d="M150,210.5 C158.5,212.5 161,221 150,227.5 C139,221 141.5,212.5 150,210.5 Z" fill="#cfa67c"/>
          <path d="M150,210.5 C158.5,212.5 161,221 150,227.5 Z" fill="#a9825c"/>
          <path d="M145.5,216.5 C146.5,214.6 148,213.6 149.6,213.2" fill="none" stroke="#f3dec4" stroke-width="1.8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
          <path d="M150,210.5 L151.7,213.4 L149.1,216.2 L151.3,219.2 L148.7,222.2 L150.5,225.2 L150,227.5" fill="none" stroke="#6e4f38" stroke-width="1" stroke-opacity=".45" vector-effect="non-scaling-stroke"/>
        </g>
        <g id="bl-seedR" clip-path="url(#bl-seedClipR)">
          <path d="M150,210.5 C158.5,212.5 161,221 150,227.5 C139,221 141.5,212.5 150,210.5 Z" fill="#6e4f38" stroke="#6e4f38" stroke-width="2.2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
          <path d="M150,210.5 C158.5,212.5 161,221 150,227.5 C139,221 141.5,212.5 150,210.5 Z" fill="#cfa67c"/>
          <path d="M150,210.5 C158.5,212.5 161,221 150,227.5 Z" fill="#a9825c"/>
          <path d="M145.5,216.5 C146.5,214.6 148,213.6 149.6,213.2" fill="none" stroke="#f3dec4" stroke-width="1.8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
          <path d="M150,210.5 L151.7,213.4 L149.1,216.2 L151.3,219.2 L148.7,222.2 L150.5,225.2 L150,227.5" fill="none" stroke="#6e4f38" stroke-width="1" stroke-opacity=".45" vector-effect="non-scaling-stroke"/>
        </g>
      </g>
    </g>

    <g id="bl-plant">
      <path id="bl-stemHull" fill="#3d5c40" stroke="#3d5c40" stroke-linejoin="round" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
      <path id="bl-stemFill" fill="#6f9e66"/>
      <path id="bl-stemHi" fill="none" stroke="#a6cf95" stroke-linecap="round" stroke-opacity=".85"/>
      <g id="bl-thorns"></g>
      <g id="bl-petioles"></g>
      <g id="bl-leaves"></g>
      <g id="bl-halo" opacity="0"><circle r="46" fill="url(#bl-haloG)"/></g>
      <g id="bl-flower"></g>
    </g>

    <g id="bl-baseFront"></g>
  </g>

  <!-- 光尘（光效）：画在植株之上，围绕花头一小圈清晰可见；早/中期全部隐藏 -->
  <g id="bl-motes"></g>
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
const SEPAL = 'M0,0 C-3.4,-4 -3,-10 0,-13.5 C3,-10 3.4,-4 0,0 Z';
const PETAL = 'M0,0 C-9,-2 -16,-10 -17,-19 C-17,-24 -13,-27 -9,-26 C-6,-25 -4,-27 -1,-28 C2,-27 4,-25 7,-26 C12,-27 16,-24 16,-19 C15,-10 8,-2 0,0 Z';
const PLINE = '#7a2f47';
// 三层花瓣：外 5 → 中 5 → 内 4；delay/span 控制连续错峰（外层先开、内层后开）。
// 周向角 a 全程固定，开放只驱动外翻角 / 径向距离 / 瓣长瓣宽（见 render）。
const LAYERS = [
  { n: 5, off: 0, delay: 0.00, span: 0.56, r: 20, sx: 1.22, sy: 1.00, tilt: 14, tiltClosed: -50, fill: '#f3a3bd' },
  { n: 5, off: 36, delay: 0.16, span: 0.60, r: 11, sx: 1.00, sy: 0.98, tilt: 5, tiltClosed: -58, fill: '#e883a4' },
  { n: 4, off: 22, delay: 0.32, span: 0.68, r: 4, sx: 0.66, sy: 0.96, tilt: -8, tiltClosed: -66, fill: '#d8698d' },
];
/** 花瓣周向角固定；开放进度 → 内扣→直立→外展 的外翻角与径向/长宽插值 */
const ROSE_SHELL_HIDE_OPEN = 0.20;
const ROSE_CORE_OPEN = 0.26;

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
  /* ===== 玫瑰：原画法/结构/配色保留，接入连续生长曲线与 27–30 末段再舒展 ===== */
  rose: {
    markup: ROSE_FLOWER_MARKUP,
    build(flowerEl, $) {
      const sepalsG = $('bl-sepals');
      const sepals = [];
      for (let i = 0; i < 5; i++) {
        const g = mk('g', { 'data-part': 'sepal', 'data-angle': String(i * 72) });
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
          const a = L.off + i * 360 / L.n;
          const g = mk('g', { 'data-part': 'petal', 'data-layer': String(li), 'data-angle': String(Number(a.toFixed(2))) });
          g.appendChild(mk('path', { d: PETAL, fill: PLINE, stroke: PLINE, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
          g.appendChild(mk('path', { d: PETAL, fill: L.fill }));
          g.appendChild(mk('path', {
            d: 'M0,-3 C-6,-11 -8,-19 -6,-25M0,-3 C-1,-12 -1,-20 0,-26M0,-3 C5,-11 8,-19 6,-25',
            fill: 'none', stroke: '#b8486f', 'stroke-width': '.9', 'stroke-opacity': '.30',
            'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke',
          }));
          petalsG.appendChild(g);
          const clip = mk('path', { d: PETAL, 'data-clip-layer': String(li) });
          fc.appendChild(clip);
          petals.push({
            g, clip, a, L, li,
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
      const { t, amp, open, lx, G, late = 0, tension = 1, coreFull = 0.75 } = env;
      P.petals.forEach((p) => {
        // 外层先开、内层后开：每层有独立 delay/span，连续错峰
        const lo = ease(seg(open, p.L.delay, Math.min(1, p.L.delay + p.L.span)));
        const lag = 0.06 + 0.07 * p.li + (p.a / 360) * 0.05;
        const tp = t - lag;
        const fl = (W(tp, p.ph) * 1.0 + FLUT(tp, p.ph) * 0.5) * amp * lo;
        const breath = 1 + 0.012 * Math.sin(TAU * 0.6 * tp + p.ph * 1.7) * lo;
        // 27→30：外/中瓣再张开一点（外瓣最明显）、花瓣张力更足、花心更饱满
        const outerW = p.li === 0 ? 1 : p.li === 1 ? 0.55 : 0.22;
        const lt = late * outerW;
        const kBase = (0.95 + 0.05 * tension) * (1 + 0.03 * lt)
          * p.jit * (1 + 0.12 * (-Math.cos(p.a * Math.PI / 180))) * breath;
        // 开放只驱动：外翻角（内扣→外展）、径向距离（近→远）、瓣长/瓣宽（收→展）
        const sxK = 0.34 + 0.66 * lo;
        const syK = 0.40 + 0.60 * lo;
        const sk = clampN(fl * 0.8, -3, 3);
        const rOut = p.L.r * (0.10 + 0.90 * lo + lt * 0.07);
        const tiltOut = p.L.tiltClosed * (1 - lo) + p.L.tilt * lo + late * 4.5 * outerW;
        // 第一段 rotate(a) 固定周向角（风摆只放在第二段 rotate，不参与周向角）
        const tr = `rotate(${p.a.toFixed(2)}) translate(0,${(-rOut).toFixed(2)}) rotate(${(tiltOut + fl).toFixed(2)}) skewX(${sk.toFixed(2)}) scale(${(kBase * sxK * p.L.sx).toFixed(3)},${(kBase * syK * p.L.sy).toFixed(3)})`;
        p.g.setAttribute('transform', tr);
        p.clip.setAttribute('transform', tr);
      });
      const oc = clamp01(open);
      P.under.setAttribute('transform', `scale(${(0.55 + 0.45 * oc).toFixed(3)})`);
      P.back.setAttribute('transform', `scale(${(0.55 + 0.45 * oc).toFixed(3)})`);
      // 花心最后露出：开瓣中段后才出现，实体缩放长大（无透明度淡入）
      const coreIn = ease(seg(open, 0.55, 0.98));
      const coreShow = open >= ROSE_CORE_OPEN;
      P.core.setAttribute('display', coreShow ? 'inline' : 'none');
      if (coreShow) {
        P.core.setAttribute('transform', `scale(${((0.26 + 0.74 * coreIn) * (0.82 + 0.18 * coreFull) * (1 + 0.08 * late)).toFixed(3)})`);
      }
      // 花苞壳：先实色包住花瓣；松开到花瓣形态接住轮廓后直接实体 display 切换（不做透明度淡出）
      const shellT = ease(seg(open, 0, ROSE_SHELL_HIDE_OPEN));
      const shellShow = open < ROSE_SHELL_HIDE_OPEN - 1e-6;
      P.shell.setAttribute('display', shellShow ? 'inline' : 'none');
      P.shellHi.setAttribute('display', shellShow ? 'inline' : 'none');
      if (shellShow) {
        const st = `translate(0,${(5 * shellT).toFixed(2)}) scale(${(0.86 + 0.30 * shellT).toFixed(3)},${(1 - 0.28 * shellT).toFixed(3)})`;
        P.shell.setAttribute('transform', st);
        P.shellHi.setAttribute('transform', st);
      }
      // 花萼：全程实色，先包住花瓣再实色外展/缩小（终态与旧版一致）
      const sepOpen = ease(seg(open, 0, 0.18));
      P.sepals.forEach(({ g: sg2, a }) => {
        sg2.setAttribute('transform', `rotate(${(a * (0.72 + 0.28 * sepOpen)).toFixed(2)}) translate(0,${(-2 + 2 * (1 - sepOpen)).toFixed(2)}) scale(${(1.04 - 0.29 * oc).toFixed(3)})`);
      });
      P.toonLight.setAttribute('gradientTransform', `translate(${((lx - 4) * 0.9 / G).toFixed(2)},0)`);
      // 明暗提亮层只由静态渐变（bl-toonLight / bl-toonRim 的 stop-opacity）提供，元素本身恒实色
    },
  },

  /* ===== 郁金香：珊瑚橙红杯状（三瓣重叠成苞，开放时左右两瓣向外转开） ===== */
  tulip: {
    markup: `
      <path d="M-2,6 C-12,8 -17,2 -15,-6 C-9,-5 -4,0 -2,6 Z" fill="#6f9e66" stroke="#34533a" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <path d="M2,6 C12,8 17,2 15,-6 C9,-5 4,0 2,6 Z" fill="#6f9e66" stroke="#34533a" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <g data-part="back" data-whorl="inner"></g>
      <g data-part="left" data-whorl="outer"></g>
      <g data-part="right" data-whorl="outer"></g>
      <g data-part="center" data-whorl="inner"></g>`,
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
      const { t, amp, open, late = 0 } = env;
      // 保持杯形：外瓣（left/right）先向外倾开，内瓣（center/back）随后展开（连续错峰）
      const eO = ease(seg(open, 0, 0.62));
      const eI = ease(seg(open, 0.16, 0.90));
      const flO = (W(t - 0.08, 1.1) * 1.3 + FLUT(t - 0.08, 1.1) * 0.7) * amp * eO;
      const flI = (W(t - 0.12, 1.5) * 1.1 + FLUT(t - 0.12, 1.5) * 0.6) * amp * eI;
      // 闭态收束（收窄、沉入杯内）→ 开态回到原终态
      P.back.setAttribute('transform',
        `translate(0,${(4 + 2.2 * (1 - eI)).toFixed(2)}) rotate(${(flI * 0.5).toFixed(2)}) scale(${((0.80 + 0.20 * eI) * (1.06 + 0.03 * late)).toFixed(3)},${((0.96 + 0.04 * eI) * (1.05 + 0.02 * late)).toFixed(3)})`);
      const outerSx = (0.80 + 0.20 * eO).toFixed(3);
      const outerSy = (0.94 + 0.06 * eO).toFixed(3);
      P.left.setAttribute('transform',
        `translate(${(-0.4 - 0.6 * eO).toFixed(2)},4) rotate(${(-17 * eO - 3.2 * late + flO * 0.8).toFixed(2)}) scale(${outerSx},${outerSy})`);
      P.right.setAttribute('transform',
        `translate(${(0.4 + 0.6 * eO).toFixed(2)},4) rotate(${(17 * eO + 3.2 * late + flO * 0.8).toFixed(2)}) scale(${outerSx},${outerSy})`);
      P.center.setAttribute('transform',
        `translate(0,${(4 + 2.0 * (1 - eI)).toFixed(2)}) rotate(${(flI * 0.35).toFixed(2)}) scale(${((0.82 + 0.18 * eI) * (0.9 + 0.08 * late)).toFixed(3)},${((0.92 + 0.08 * eI) * (1 + 0.03 * late)).toFixed(3)})`);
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
        const g = mk('g', { 'data-part': 'tepal', 'data-angle': String(a), 'data-whorl': outer ? 'outer' : 'inner' });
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
        const g = mk('g', { 'data-part': 'stamen', 'data-angle': String(-44 + i * 22) });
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
      const { t, amp, open, late = 0 } = env;
      // 6 片 tepals 固定 0/60/120/180/240/300°；外轮略先、内轮略后（连续错峰）
      P.tepals.forEach((p, idx) => {
        const delay = p.outer ? 0 : 0.16;
        const span = p.outer ? 0.68 : 0.84;
        const lo = ease(seg(open, delay, Math.min(1, delay + span)));
        const tp = t - 0.04 - idx * 0.012;
        const fl = (W(tp, p.i * 0.9 + 0.6) * 1.1 + FLUT(tp, p.i * 0.9 + 1.3) * 0.6) * amp * lo;
        // 闭态收束：窄、短、内扣在中心；开态回到原终态
        const kBase = (0.82 + 0.18 * lo) * (1 + 0.025 * late);
        const sxK = 0.30 + 0.70 * lo;
        const syK = 0.58 + 0.42 * lo;
        const rOut = 0.8 + 4.2 * lo + 2.5 * late;
        const tiltClosed = p.outer ? -54 : -46;
        const tilt = tiltClosed * (1 - lo) + (p.outer ? (-4 * lo - 2.4 * late) : (4 * lo + 2.4 * late));
        const tr = `rotate(${p.a.toFixed(2)}) translate(0,${(-rOut).toFixed(2)}) rotate(${(tilt + fl).toFixed(2)}) scale(${(kBase * sxK * (p.outer ? 1.05 : 0.94)).toFixed(3)},${(kBase * syK).toFixed(3)})`;
        p.g.setAttribute('transform', tr);
      });
      // 花蕊/雌蕊：等花瓣分开后伸出（固定角度，实色缩放生长，无透明度淡入；降级/静帧可复现）
      const so = ease(seg(open, 0.42, 0.92));
      const stShow = so > 0.0005;
      const sk = (0.30 + 0.70 * so) * (1 + 0.06 * late);
      P.stamens.forEach((st) => {
        st.g.setAttribute('display', stShow ? 'inline' : 'none');
        if (stShow) st.g.setAttribute('transform', `rotate(${st.a.toFixed(2)}) scale(${sk.toFixed(3)})`);
      });
      P.pistil.setAttribute('display', stShow ? 'inline' : 'none');
      if (stShow) P.pistil.setAttribute('transform', `scale(${sk.toFixed(3)})`);
    },
  },

  /* ===== 向日葵：暖黄舌状花瓣（两层放射）+ 深棕花盘；闭合期是绿色花苞壳 ===== */
  sunflower: {
    markup: `
      <g data-part="calyx"></g>
      <g data-part="ray1"></g>
      <g data-part="ray2"></g>
      <g data-part="disc"></g>
      <g data-part="shell"></g>`,
    build(flowerEl) {
      const part = (n) => flowerEl.querySelector(`[data-part="${n}"]`);
      // 花萼：基部一圈绿萼片（闭合时收拢，开放时先松开）
      const calyx = part('calyx');
      const calyxList = [];
      [-50, -25, 0, 25, 50].forEach((deg) => {
        const g = mk('g', { 'data-part': 'calyx-piece', transform: `translate(0,6) rotate(${deg})` });
        g.appendChild(mk('path', { d: 'M0,0 C-6,-3 -8,-10 0,-17 C8,-10 6,-3 0,0 Z', fill: '#3d5c40', stroke: '#3d5c40', 'stroke-width': 2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
        g.appendChild(mk('path', { d: 'M0,0 C-6,-3 -8,-10 0,-17 C8,-10 6,-3 0,0 Z', fill: '#6f9e66' }));
        calyx.appendChild(g);
        calyxList.push({ g, deg });
      });
      // 闭合花苞壳（绿色）—— 先包住花瓣，松开后实体隐藏
      const shell = part('shell');
      const shellD = 'M0,6 C-13,4 -18,-10 -13,-24 C-9,-34 -3,-36 0,-40 C3,-36 9,-34 13,-24 C18,-10 13,4 0,6 Z';
      shell.appendChild(mk('path', { d: shellD, fill: '#3d5c40', stroke: '#3d5c40', 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
      shell.appendChild(mk('path', { d: shellD, fill: '#7f9c5f' }));
      shell.appendChild(mk('path', { d: 'M-4,-8 C-7,-18 -5,-28 -1,-36', fill: 'none', stroke: '#b6d39a', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-opacity': '.8', 'vector-effect': 'non-scaling-stroke' }));
      // 舌状花瓣两层
      const ray1 = [];
      const ray2 = [];
      const petalD = 'M0,-10 C-6.5,-16 -7,-29 0,-40 C7,-29 6.5,-16 0,-10 Z';
      const mkRay = (parent, list, n, off, fill, line, sc, renderOrder, layerKey) => {
        for (let i = 0; i < n; i++) {
          const a = off + i * 360 / n;
          const g = mk('g', { 'data-part': 'ray', 'data-angle': String(Number(a.toFixed(2))), 'data-layer': layerKey });
          g.appendChild(mk('path', { d: petalD, fill: line, stroke: line, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
          g.appendChild(mk('path', { d: petalD, fill }));
          g.appendChild(mk('path', { d: 'M-2,-18 C-3,-24 -2,-30 0,-35', fill: 'none', stroke: '#fff0b8', 'stroke-width': 1.4, 'stroke-linecap': 'round', 'stroke-opacity': '.75', 'vector-effect': 'non-scaling-stroke' }));
          parent.appendChild(g);
          list.push({ g, a, sc, ph: (i * 0.61 + renderOrder) % 2.1 });
        }
      };
      mkRay(part('ray1'), ray1, 14, 0, '#f7c948', '#b2741a', 1.0, 0, 'outer');
      mkRay(part('ray2'), ray2, 12, 15, '#f2b233', '#a46812', 0.82, 1.2, 'inner');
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
            r: ring === 0 ? 1.15 : 0.95, fill: ring === 1 ? '#442a19' : '#875832',
          }));
        }
      });
      return { calyxList, shell, ray1, ray2, disc };
    },
    render(P, env) {
      const { t, amp, open, late = 0, coreFull = 0.75 } = env;
      // 总苞先松开：从收拢角（0.72×）外展到原角
      const calyxOpen = ease(seg(open, 0, 0.28));
      P.calyxList.forEach(({ g, deg }) => {
        g.setAttribute('transform', `translate(0,6) rotate(${(deg * (0.72 + 0.28 * calyxOpen)).toFixed(2)})`);
      });
      // 两层射线固定周向角：外 14 先伸长，内 12 紧随（连续错峰）
      const place = (p, i, offset, layerDelay, layerSpan) => {
        const lo = ease(seg(open, layerDelay, Math.min(1, layerDelay + layerSpan)));
        const tp = t - 0.05 - (i % 5) * 0.02 - offset;
        const fl = (W(tp, p.ph) * 1.1 + FLUT(tp, p.ph * 1.3) * 0.6) * amp * lo;
        const kAmp = (0.78 + 0.22 * lo) * (1 + 0.02 * late) * p.sc * (1 + 0.02 * Math.sin(TAU * 0.6 * tp + p.ph * 2));
        const sxK = 0.34 + 0.66 * lo;
        const syK = 0.22 + 0.78 * lo;
        const rOut = 0.2 + 2.8 * lo + 2.2 * late;
        const tilt = -64 * (1 - lo);
        p.g.setAttribute('transform',
          `rotate(${p.a.toFixed(2)}) translate(0,${(-rOut).toFixed(2)}) rotate(${(tilt + fl).toFixed(2)}) scale(${(kAmp * 1.04 * sxK).toFixed(3)},${(kAmp * syK).toFixed(3)})`);
      };
      P.ray1.forEach((p, i) => place(p, i, 0, 0.02, 0.62));
      P.ray2.forEach((p, i) => place(p, i, 0.08, 0.16, 0.68));
      // 花苞壳：闭合时实色包住花瓣；松开到 0.20 后直接实体隐藏（无透明度淡出）
      const shellT = ease(seg(open, 0, 0.20));
      const shellShow = open < 0.20 - 1e-6;
      P.shell.setAttribute('display', shellShow ? 'inline' : 'none');
      if (shellShow) {
        P.shell.setAttribute('transform',
          `translate(0,${(4 * shellT).toFixed(2)}) scale(${(0.90 + 0.25 * shellT).toFixed(3)},${(1 - 0.30 * shellT).toFixed(3)})`);
      }
      // 花盘：全程实色，随开瓣进度连续由小到大（花心最后饱满）
      const discProgress = ease(clamp01(open));
      const dk = (0.12 + 0.88 * discProgress) * (0.88 + 0.12 * coreFull) * (1 + 0.05 * late);
      P.disc.setAttribute('display', 'inline');
      P.disc.setAttribute('transform', `scale(${dk.toFixed(3)})`);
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
        const a = i * 72;
        const g = mk('g', { 'data-part': 'petal', 'data-angle': String(a) });
        g.appendChild(mk('path', { d: petD, fill: '#463b8f', stroke: '#463b8f', 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
        g.appendChild(mk('path', { d: petD, fill: i % 2 === 0 ? '#9289e3' : '#7d73d4' }));
        g.appendChild(mk('path', { d: 'M-2,-8 C-5,-15 -4,-24 0,-31', fill: 'none', stroke: '#c9c3ff', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-opacity': '.7', 'vector-effect': 'non-scaling-stroke' }));
        petalsHost.appendChild(g);
        petals.push({ g, a, ph: i * 0.9 });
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
      const { t, amp, open, late = 0, coreFull = 0.75 } = env;
      // 气球苞先松开（实色位移/缩放压扁），待 5 瓣星形接住轮廓后实体隐藏
      const shellT = ease(seg(open, 0, 0.32));
      const balloonShow = open < 0.32 - 1e-6;
      P.balloon.setAttribute('display', balloonShow ? 'inline' : 'none');
      if (balloonShow) {
        P.balloon.setAttribute('transform',
          `translate(0,${(3 * shellT).toFixed(2)}) scale(${(0.92 + 0.14 * shellT).toFixed(3)},${(0.92 - 0.36 * shellT).toFixed(3)})`);
      }
      // 5 瓣固定 72° 周向角：开放只驱动外翻角、径向距离与长宽（收拢星形 → 舒展）
      const lo = ease(seg(open, 0, 0.86));
      P.petals.forEach((p, i) => {
        const tp = t - 0.05 - i * 0.015;
        const fl = (W(tp, p.ph) * 1.1 + FLUT(tp, p.ph * 1.2) * 0.6) * amp * lo;
        const kBase = 0.62 + 0.38 * lo + 0.02 * late;
        const sxK = 0.34 + 0.66 * lo;
        const syK = 0.24 + 0.76 * lo;
        const rOut = 0.4 + 3.6 * lo + 2 * late;
        const tilt = -66 * (1 - lo);
        p.g.setAttribute('transform',
          `rotate(${p.a.toFixed(2)}) translate(0,${(-rOut).toFixed(2)}) rotate(${(tilt + fl).toFixed(2)}) scale(${(kBase * sxK).toFixed(3)},${(kBase * syK).toFixed(3)})`);
      });
      // 花心最后露出：实色缩放出现（无透明度淡入）
      const co = ease(seg(open, 0.52, 0.95));
      const coreShow = co > 0.0005;
      P.core.setAttribute('display', coreShow ? 'inline' : 'none');
      if (coreShow) {
        P.core.setAttribute('transform', `scale(${((0.25 + 0.75 * co) * (0.85 + 0.15 * coreFull) * (1 + 0.04 * late)).toFixed(3)})`);
      }
    },
  },
};

/* ───────────────────────── 扩种：新增 25 种花合并（顺序 = SQL sort_order） ─────────────────────────
 * 25 种新花拆在 5 个 bloom-species-*.js 模块（每个模块导出一套 foliage/leafShapes/flowers/
 * species/showcaseCam），此处按 bloom_species.sort_order 合并进 5 张既有注册表。
 * 新花只追加、不覆盖既有 5 种（既有 5 种零回归）。
 */
const NEW_SPECIES_MODS = [
  { foliage: blossomFoliage, leafShapes: blossomLeafShapes, flowers: blossomFlowers, species: blossomSpecies, cam: blossomCam },
  { foliage: gardenFoliage, leafShapes: gardenLeafShapes, flowers: gardenFlowers, species: gardenSpecies, cam: gardenCam },
  { foliage: wildFoliage, leafShapes: wildLeafShapes, flowers: wildFlowers, species: wildSpecies, cam: wildCam },
  { foliage: clusterFoliage, leafShapes: clusterLeafShapes, flowers: clusterFlowers, species: clusterSpecies, cam: clusterCam },
  { foliage: elegantFoliage, leafShapes: elegantLeafShapes, flowers: elegantFlowers, species: elegantSpecies, cam: elegantCam },
];
const NEW_SPECIES_IDS = Object.freeze([
  'cherry_blossom', 'peony', 'hydrangea', 'carnation', 'daisy',
  'lavender', 'lily_of_the_valley', 'hyacinth', 'iris', 'calla_lily',
  'camellia', 'gardenia', 'jasmine', 'peach_blossom', 'plum_blossom',
  'osmanthus', 'kapok', 'poppy', 'cosmos', 'dahlia',
  'pansy', 'forget_me_not', 'baby_breath', 'hibiscus', 'violet',
]);
const NEW_SPECIES_META = {};
const NEW_SPECIES_CAMS = {};
NEW_SPECIES_IDS.forEach((id) => {
  const mod = NEW_SPECIES_MODS.find((m) => m.species && m.species[id]);
  if (!mod) return;
  if (mod.foliage && mod.foliage[id]) FOLIAGE[id] = mod.foliage[id];
  if (mod.leafShapes && mod.leafShapes[id]) LEAF_SHAPES[id] = mod.leafShapes[id];
  if (mod.flowers && mod.flowers[id]) FLOWER_BUILDERS[id] = mod.flowers[id];
  if (mod.species && mod.species[id]) NEW_SPECIES_META[id] = mod.species[id];
  if (mod.cam && mod.cam[id]) NEW_SPECIES_CAMS[id] = mod.cam[id];
});

/* ───────────────────────── 植株装配 ───────────────────────── */

/** 把 SVG 骨架挂到 host，并装配茎/叶/花。返回渲染所需的全部节点句柄。 */
function assemble(host, species) {
  host.innerHTML = SVG_MARKUP;
  const svgEl = host.querySelector('svg');
  svgEl.setAttribute('aria-label', `一株正在生长的${species.name}`);
  const $ = (id) => host.querySelector('#' + id);

  const base = buildBase($('bl-baseFront'));
  const prof = FOLIAGE[species.id] || FOLIAGE.rose;
  const shape = LEAF_SHAPES[prof.id] || LEAF_SHAPES.rose;

  // 光尘（光效，允许透明度）：9 粒围绕花头周围一小圈（半径约 35–48，世界坐标见 renderPlant），
  // 早/中期全部 display:none；相位避开 0/1 让降级静帧（t=0）在末段也有确定性可见点
  const motesG = $('bl-motes');
  const MOTE_N = 9;
  const motes = Array.from({ length: MOTE_N }, (_, i) => {
    const m = {
      angle: (i * TAU) / MOTE_N + 0.35,
      rad: 35 + ((i * 11 + 3) % 8) * 1.85,
      r: 0.95 + ((i * 7) % 5) * 0.26,
      ph: 0.18 + ((i * 0.173) % 0.64),
    };
    m.el = mk('circle', { r: m.r, fill: '#fff', display: 'none', opacity: '0', 'data-mote': String(i) });
    motesG.appendChild(m.el);
    return m;
  });

  // 叶片分层装配（无描边高光、无多段侧脉）：
  // outline（深色外轮廓）→ base（底色）→ lo（下半叶暗部）→ light（无描边柔和渐变提亮上半叶）
  // → midrib（极淡单条主脉，实色低对比）
  const addLeafLayers = (host, prof, shape, baseC, loC, sw) => {
    host.appendChild(mk('path', {
      class: 'bl-leaf__outline', 'data-layer': 'outline', d: shape.d, fill: prof.line, stroke: prof.line,
      'stroke-width': sw, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke',
    }));
    host.appendChild(mk('path', { class: 'bl-leaf__base', 'data-layer': 'base', d: shape.d, fill: baseC }));
    host.appendChild(mk('path', { class: 'bl-leaf__lo', 'data-layer': 'lo', d: shape.lo, fill: loC }));
    host.appendChild(mk('path', { class: 'bl-leaf__light', 'data-layer': 'light', d: shape.d, fill: 'url(#bl-leafHiG)' }));
    host.appendChild(mk('path', {
      class: 'bl-leaf__midrib', 'data-layer': 'midrib', d: shape.mid, fill: 'none',
      stroke: mix(baseC, prof.vein, 0.35), 'stroke-width': 0.75, 'stroke-linecap': 'round',
      'vector-effect': 'non-scaling-stroke',
    }));
  };

  // 叶：叶柄单独一层（所有叶柄都在所有叶片之下），叶片一层
  const petG = $('bl-petioles');
  const leavesG = $('bl-leaves');
  const nodes = prof.nodes.map((nd) => {
    const pg = mk('g', {});
    let petOut = null;
    let petIn = null;
    if (prof.petiole.wOut > 0) {
      petOut = mk('path', { fill: 'none', stroke: prof.petiole.line, 'stroke-width': prof.petiole.wOut, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' });
      petIn = mk('path', { fill: 'none', stroke: prof.petiole.inner, 'stroke-width': prof.petiole.wIn, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' });
      pg.appendChild(petOut);
      pg.appendChild(petIn);
    }
    petG.appendChild(pg);

    const baseC = mix(prof.base[0], prof.base[1], nd.frac);
    const loC = mix(prof.lo[0], prof.lo[1], nd.frac);
    const fg = mk('g', {});
    let parts;
    if (prof.leaflet) {
      const mkLeaflet = () => {
        const wrap = mk('g', { class: 'bl-leaflet bl-leaflet--' + prof.id });
        addLeafLayers(wrap, prof, shape, baseC, loC, 2.2);
        return wrap;
      };
      const term = mkLeaflet();
      const l1 = mkLeaflet();
      const l2 = mkLeaflet();
      fg.appendChild(l2);
      fg.appendChild(l1);
      fg.appendChild(term);
      parts = { term, l1, l2 };
    } else {
      const leaf = mk('g', { class: 'bl-leaf bl-leaf--' + prof.id });
      addLeafLayers(leaf, prof, shape, baseC, loC, 2.1);
      if (prof.sheath) {
        // 单子叶基生叶抱茎的小鞘
        leaf.appendChild(mk('path', {
          d: 'M-1.5,-3.6 C2.6,-2.2 2.6,2.2 -1.5,3.6 C0.6,1.6 0.6,-1.6 -1.5,-3.6 Z',
          fill: mix(baseC, loC, 0.45), stroke: prof.line, 'stroke-width': 1.2, 'stroke-linejoin': 'round',
          'vector-effect': 'non-scaling-stroke',
        }));
      }
      fg.appendChild(leaf);
      parts = { leaf };
    }
    leavesG.appendChild(fg);
    return { pg, fg, petOut, petIn, n: nd, ...parts };
  });

  // 玫瑰茎上的小刺
  const thornsG = $('bl-thorns');
  const thorns = [];
  if (prof.thorns) {
    const THORN_D = 'M0,-1.7 C1.8,-2.6 3.8,-3.3 5.8,-3.0 C4.6,-2.0 3.6,-0.9 2.8,0.6 C1.9,-0.5 1.0,-1.2 0,-1.7 Z';
    [[0.28, 1], [0.41, -1], [0.55, 1], [0.68, -1]].forEach(([frac, side]) => {
      const g = mk('g', { class: 'bl-thorn', display: 'none' });
      g.appendChild(mk('path', { d: THORN_D, fill: '#3d5c40', stroke: '#34533a', 'stroke-width': 1.3, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
      g.appendChild(mk('path', { d: THORN_D, fill: '#7a9c68' }));
      thornsG.appendChild(g);
      thorns.push({ g, frac, side });
    });
  }

  // 花托
  const receptacle = mk('g', {});
  receptacle.appendChild(mk('path', { d: 'M0,-6 C4,-4 5,2 0,6 C-5,2 -4,-4 0,-6 Z', fill: '#6f9e66', stroke: LEAF_LINE, 'stroke-width': 2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
  leavesG.appendChild(receptacle);

  // 子叶（双子叶，永久保留在茎基的两片小绿叶）或卷叶尖（单子叶）
  let cotyl = null;
  let cotyls = [];
  let tip = null;
  let spear = null;
  if (prof.budType === 'dicot') {
    cotyl = mk('g', { id: 'bl-cotyl', class: 'bl-cotyl', display: 'none' });
    cotyls = [-58, 58].map((a) => {
      const g = mk('g', { class: 'bl-cotyl__leaf' });
      const outline = mk('ellipse', { class: 'bl-cotyl__outline', cx: 0, cy: -9, rx: 5.4, ry: 9, fill: LEAF_LINE, stroke: LEAF_LINE, 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' });
      const fillEl = mk('ellipse', { class: 'bl-cotyl__fill', cx: 0, cy: -9, rx: 5.4, ry: 9, fill: '#8fb37c' });
      const stemLine = mk('path', { class: 'bl-cotyl__stem', d: 'M0,-2 L0,-15', stroke: '#6f9e66', 'stroke-width': '.9', 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' });
      const hiLine = mk('path', { class: 'bl-cotyl__hi', d: 'M-2.2,-12 C-2.6,-9 -2.2,-6 -1.2,-3.5', fill: 'none', stroke: '#c3e0ae', 'stroke-width': 1.2, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' });
      g.appendChild(outline);
      g.appendChild(fillEl);
      g.appendChild(stemLine);
      g.appendChild(hiLine);
      cotyl.appendChild(g);
      return { g, a, outline, fillEl, stemLine, hiLine };
    });
    leavesG.appendChild(cotyl);

    tip = mk('g', { id: 'bl-tip', class: 'bl-tip', display: 'none' });
    const tipD = 'M0,1 C-3.0,-3.0 -2.6,-9.4 0,-14.8 C2.6,-9.4 3.0,-3.0 0,1 Z';
    tip.appendChild(mk('path', { d: tipD, fill: '#3d5c40', stroke: '#34533a', 'stroke-width': 1.8, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
    tip.appendChild(mk('path', { d: tipD, fill: '#8fb37c' }));
    tip.appendChild(mk('path', { d: 'M0,0 L0,-11.4', fill: 'none', stroke: '#c3e0ae', 'stroke-width': 1, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
    leavesG.appendChild(tip);
  } else {
    spear = mk('g', { id: 'bl-spear', class: 'bl-spear', display: 'none' });
    const spearD = 'M0,1 C-3.2,-2.4 -3.5,-8.8 -0.6,-15.2 C-0.2,-10.2 1.4,-7.6 2.8,-4.6 C4.0,-2.0 3.2,0.3 0,1 Z';
    spear.appendChild(mk('path', { d: spearD, fill: prof.line, stroke: prof.line, 'stroke-width': 1.9, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }));
    spear.appendChild(mk('path', { d: spearD, fill: mix(prof.base[0], prof.hi[0], 0.22) }));
    spear.appendChild(mk('path', { d: 'M-0.6,-13.2 C-1.6,-8.8 -1.2,-4.6 -0.4,-1.4', fill: 'none', stroke: mix(prof.hi[1], prof.base[0], 0.25), 'stroke-width': 1.15, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke' }));
    leavesG.appendChild(spear);
  }

  // 花头：按花种装配进 #bl-flower
  const flowerEl = $('bl-flower');
  const fb = FLOWER_BUILDERS[species.id] || FLOWER_BUILDERS.rose;
  flowerEl.innerHTML = fb.markup;
  const flowerParts = fb.build(flowerEl, $);

  return {
    svg: svgEl,
    profile: prof,
    crack: base.crack, crackPaths: base.crackPaths, crumbs: base.crumbs,
    motes, nodes, receptacle, thorns, cotyl, cotyls, tip, spear,
    stemHull: $('bl-stemHull'), stemFill: $('bl-stemFill'), stemHi: $('bl-stemHi'),
    flower: flowerEl, plant: $('bl-plant'), halo: $('bl-halo'),
    flowerDraw: (env) => fb.render(flowerParts, env),
    flowerParts,
    plantWrap: $('bl-plantWrap'), ground: $('bl-ground'),
    baseFront: $('bl-baseFront'), seed: $('bl-seed'), seedL: $('bl-seedL'), seedR: $('bl-seedR'),
    amb: buildAmbient(host), ambScale: readAmbScale(host),
  };
}

/**
 * 茎的轮廓：按当前高度采样成左右两条边；顶端逐渐收窄到中下部约 52%，
 * 再用三次贝塞尔圆头封口（顶部不再有平切横线）；高光沿茎身偏左、止于圆顶之下，
 * 不会穿出圆顶。返回顶芽/花头的贴合锚点（圆顶顶点 topX/topY）与顶端/中下部半宽。
 */
function stemGeom(t, hFrac) {
  const L = [];
  const R = [];
  const HI = [];
  const N = 24;
  const TAPER = 0.48;
  let wTop = 0;
  let wMid = 0;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const h = u * hFrac;
    const [x, y] = stemPoint(h, t);
    const a = stemAngle(h, t) * Math.PI / 180;
    const nx = Math.cos(a);
    const ny = Math.sin(a);
    const w = (3.0 * (0.42 + 0.58 * hFrac)) * (1 - TAPER * Math.pow(u, 1.7));
    if (i === N) wTop = w;
    if (i === Math.round(N * 0.3)) wMid = w;
    L.push([x - nx * w, y - ny * w]);
    R.push([x + nx * w, y + ny * w]);
    if (i >= 1 && i < N) HI.push([x - nx * w * 0.55, y - ny * w * 0.55]);
  }
  const [tx, ty] = stemPoint(hFrac, t);
  const aTop = stemAngle(hFrac, t) * Math.PI / 180;
  const ux = Math.sin(aTop);
  const uy = -Math.cos(aTop);
  const capK = 1.2 * wTop;
  const c1 = [L[N][0] + ux * capK, L[N][1] + uy * capK];
  const c2 = [R[N][0] + ux * capK, R[N][1] + uy * capK];
  const f = (p) => p[0].toFixed(2) + ',' + p[1].toFixed(2);
  return {
    d: 'M' + L.map(f).join('L')
      + `C${f(c1)} ${f(c2)} ${f(R[N])}`
      + 'L' + R.slice(0, N).reverse().map(f).join('L')
      + 'Z',
    hi: 'M' + HI.map(f).join('L'),
    topX: tx + ux * 0.9 * wTop,
    topY: ty + uy * 0.9 * wTop,
    wTop,
    wMid,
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
 * @param {number} crumbAge 土屑一次性特效已进行的秒数（-1 = 不在播放；降级/静帧恒为 -1）
 */
function renderPlant(P, g, t, sp, empty, lift = 0, crumbAge = -1, gather = 0, quiver = 0) {
  const E = GUST(t);
  const M = growthAt(g);
  const hFrac = M.stem;
  const len = H * hFrac;
  const n = M.n;
  const prof = P.profile;

  /* 窗光：缓慢左右移动 + 呼吸；整体亮度随生长/27→30 渐亮 */
  const lx = 14 * Math.sin(TAU * 0.2 * t);
  const lum = 0.5 + 0.5 * Math.sin(TAU * 0.4 * t + 0.6);
  const sc = P.ambScale;
  const lightK = 0.58 + 0.42 * M.light;
  P.amb.sun.style.opacity = ((0.26 + 0.10 * lum) * lightK).toFixed(3);
  P.amb.shaft.style.transform = `translate3d(${(lx * 1.4 * sc).toFixed(2)}px,0,0)`;
  P.amb.shaft.style.opacity = ((0.12 + 0.08 * lum) * lightK).toFixed(3);
  P.amb.win.style.transform = `translate3d(${(lx * sc).toFixed(2)}px,0,0)`;
  P.amb.win.style.opacity = ((0.46 + 0.16 * lum) * lightK).toFixed(3);

  /* 镜头：随生长从微距拉远回近景；27→30 轻推约 4% */
  const G = M.G;
  const BY = M.BY;
  const s = clampN(sp, -1.4, 1.4);
  const sx = G * (1 + 0.045 * s);
  const sy = G * (1 - 0.045 * s);

  /* 无植株（种子袋 / 选种）：只保留土堆（display:none，不改 opacity） */
  P.plant.setAttribute('display', empty ? 'none' : 'inline');

  /* 种子：0–4 鼓胀 + 裂成两瓣；5–8 两瓣实色下落（opacity 恒 1）——
   * 增大下落深度让种壳沉入土堆后方被土堆遮挡后再 display:none，绝不出现半透明种壳 */
  const ss = empty ? 0 : M.seedSplit;
  const sd = empty ? 1 : M.seedDrop;
  const seedVisible = !empty && sd < 0.999;
  P.seed.setAttribute('display', seedVisible ? 'inline' : 'none');
  if (seedVisible) {
    const sw = 1 + 0.10 * ss;
    const sh = 1 + 0.065 * ss;
    P.seed.setAttribute('transform',
      `translate(0,${(-1.5 * M.mound).toFixed(2)}) translate(150,227.5) scale(${sw.toFixed(3)},${sh.toFixed(3)}) translate(-150,-227.5)`);
    const gap = 2.5 * ss + 2.3 * sd;
    const dropY = 16.5 * sd;
    const rot = 17 * ss + 15 * sd;
    P.seedL.setAttribute('transform', `translate(${(-gap).toFixed(2)},${(0.7 * ss + dropY).toFixed(2)}) rotate(${(-rot).toFixed(2)} 150 219)`);
    P.seedR.setAttribute('transform', `translate(${gap.toFixed(2)},${(0.7 * ss + dropY).toFixed(2)}) rotate(${rot.toFixed(2)} 150 219)`);
  }

  /* 土面微隆（0–5 顶起，随后回落） */
  const mo = empty ? 0 : M.mound;
  P.baseFront.setAttribute('transform',
    `translate(0,${(-2.0 * mo).toFixed(2)}) translate(150,235) scale(${(1 + 0.025 * mo).toFixed(4)},${(1 + 0.05 * mo).toFixed(4)}) translate(-150,-235)`);

  /* 弧形裂缝：只用 stroke-dashoffset 生长/合拢，收起完成直接 display:none（无 opacity 淡出） */
  const cg = empty ? 0 : M.crackGrow;
  const cc = empty ? 1 : M.crackClose;
  const crackVisible = !empty && cg > 0 && cc < 0.999;
  P.crack.setAttribute('display', crackVisible ? 'inline' : 'none');
  P.crackPaths.forEach(({ el, main, len }) => {
    const draw = main ? cg : clamp01((cg - 0.25) / 0.75);
    el.setAttribute('stroke-dashoffset', (len * clamp01(1 - draw + cc)).toFixed(3));
  });

  /* 土屑：只在「顶破土面」那一次动画里一次性出现（crumbAge≥0 才画）——
   * 实色短弧上升 → 重力落回土面 → 沉入并缩到 0 后隐藏；其余时刻一律 display:none */
  P.crumbs.forEach((c) => {
    let show = false;
    if (!empty && crumbAge >= 0) {
      const tau = crumbAge - c.delay;
      if (tau >= 0 && tau < c.T + CRUMB_SINK) {
        let x, y, rot, sc;
        if (tau <= c.T) {
          const u = tau / c.T;
          x = c.x + c.dx * u;
          y = c.y - c.v0 * tau + 0.5 * CRUMB_G * tau * tau;
          rot = c.r + c.rotDelta * u;
          sc = 1;
        } else {
          const us = smooth01((tau - c.T) / CRUMB_SINK);
          x = c.x + c.dx;
          y = c.y + 2.4 * us;
          rot = c.r + c.rotDelta;
          sc = 1 - us;
        }
        if (sc >= 0.02) {
          show = true;
          c.g.setAttribute('transform', `translate(${x.toFixed(2)},${y.toFixed(2)}) rotate(${rot.toFixed(1)}) scale(${sc.toFixed(3)})`);
        }
      }
    }
    c.g.setAttribute('display', show ? 'inline' : 'none');
  });

  /* 茎：连续抽高 + 圆头封口；显示/隐藏只用 display，不做 opacity 渐显 */
  const sg = stemGeom(t, hFrac);
  P.stemHull.setAttribute('d', sg.d);
  P.stemFill.setAttribute('d', sg.d);
  P.stemHi.setAttribute('d', sg.hi);
  const stemShow = len > 1.5;
  P.stemHull.setAttribute('display', stemShow ? 'inline' : 'none');
  P.stemFill.setAttribute('display', stemShow ? 'inline' : 'none');
  P.stemHi.setAttribute('display', stemShow ? 'inline' : 'none');

  const [ax, ay] = stemPoint(hFrac, t);

  /* 子叶（双子叶）：4.2–5.2 出土即实色展开并永久保留为茎基两片小绿叶（n 到 30 都在）：
   * 颜色始终嫩绿→成熟绿（不再变黄/褐）、不向两侧分开、不脱落；随生长缩到约 65% 并向茎基靠拢。 */
  if (P.cotyl) {
    const em = M.cotylEmerge;
    const mature = M.cotylMature;
    const show = !empty && em > 0.001;
    P.cotyl.setAttribute('display', show ? 'inline' : 'none');
    if (show) {
      const cotAbs = Math.max(0.02, Math.min(0.13, hFrac) - 0.045 * mature);
      const [cx, cy] = stemPoint(cotAbs, t);
      P.cotyl.setAttribute('transform', `translate(${cx.toFixed(2)},${(cy + 2 - 0.8 * mature).toFixed(2)})`);
      const cFill = mix('#8fb37c', '#6f9e66', mature);
      const cLine = mix('#34533a', '#2e5638', mature);
      const cGloss = mix('#c3e0ae', '#a6cf95', mature);
      const cStem = mix('#6f9e66', '#5f9158', mature);
      const k = (0.30 + 0.70 * em) * (1 - 0.35 * mature);
      P.cotyls.forEach((c) => {
        const ang = c.a * (0.26 + 0.74 * em) * (1 - 0.28 * mature);
        c.g.setAttribute('transform', `rotate(${ang.toFixed(2)}) scale(${k.toFixed(3)})`);
        c.fillEl.setAttribute('fill', cFill);
        c.outline.setAttribute('fill', cLine);
        c.outline.setAttribute('stroke', cLine);
        c.hiLine.setAttribute('stroke', cGloss);
        c.stemLine.setAttribute('stroke', cStem);
      });
    }
  }
  /* 顶芽 / 卷叶尖：实色贴合圆顶（锚点为圆顶顶点下移 0.7px，芽基再向下 1px ⇒ 与茎顶重叠约 1.7px）；
   * 出苗后一直留在茎顶到花苞接管前（n 5→15），花苞出现（budScale>0）即直接实体隐藏完成交接。 */
  const budScale = M.headScale;
  const budOn = budScale > 0.0005;
  if (P.spear) {
    const inK = smooth01(seg(n, 0.3, 4.4));
    const show = !empty && inK > 0.001 && !budOn;
    P.spear.setAttribute('display', show ? 'inline' : 'none');
    if (show) {
      const ang = stemAngle(hFrac, t) * 0.72;
      const k = (0.22 + 0.78 * inK) * (0.80 + 0.38 * M.stem);
      P.spear.setAttribute('transform',
        `translate(${sg.topX.toFixed(2)},${(sg.topY + 0.7).toFixed(2)}) rotate(${ang.toFixed(2)}) scale(${k.toFixed(3)})`);
    }
  }
  if (P.tip) {
    const tIn = smooth01(seg(n, 0.5, 3.6));
    const show = !empty && tIn > 0.001 && !budOn;
    P.tip.setAttribute('display', show ? 'inline' : 'none');
    if (show) {
      const ang = stemAngle(hFrac, t) * 0.8;
      const k = (0.32 + 0.68 * tIn) * (0.80 + 0.38 * M.stem);
      P.tip.setAttribute('transform', `translate(${sg.topX.toFixed(2)},${(sg.topY + 0.7).toFixed(2)}) rotate(${ang.toFixed(2)}) scale(${k.toFixed(3)})`);
    }
  }

  /* 真叶：茎尖长到哪一节、那一节才冒叶；叶节固定在株高 n.frac 处 */
  const amp = 0.22 + 0.78 * E;
  P.nodes.forEach(({ pg, fg, petOut, petIn, n: nd, term, l1, l2, leaf }) => {
    const hAbs = nd.frac;
    const [x, y] = stemPoint(hAbs, t);
    const ang = stemAngle(hAbs, t);
    const tt = t - hAbs * WAVE;
    const oPet = ease(seg(hFrac, hAbs, hAbs + 0.08));
    const oLeaf = ease(seg(hFrac, hAbs + 0.02, hAbs + 0.14));
    // 实体显示规则：茎长到该叶节才 display:inline（不做 opacity 淡入）；
    // 出现后用实色几何生长：叶柄由短到长、叶片由很小缩放到 1
    const shown = !empty && hFrac > hAbs + 0.0005;
    pg.setAttribute('display', shown ? 'inline' : 'none');
    fg.setAttribute('display', shown ? 'inline' : 'none');
    if (!shown) return;

    const elev = prof.elev(hAbs);
    const sway = (W(tt, nd.ph) * 2.2 + FLUT(tt, nd.ph) * 0.7) * amp * (0.35 + 0.65 * hAbs);
    const baseDeg = nd.side > 0 ? (-elev + ang + sway) : (elev + ang + sway);

    const bendRad = (2 + 6 * amp + (W(tt - 0.12, nd.ph + 0.8) * 2.6 + FLUT(tt - 0.12, nd.ph + 1.6) * 0.9) * amp * (0.4 + 0.6 * hAbs)) * Math.PI / 180;
    const sz = nd.size * (0.50 + 0.50 * M.leaf);
    const ox = (3.0 - 1.5 * hAbs) * (0.42 + 0.58 * hFrac) * 0.9 / sz;
    const petLen = prof.petiole.len;
    const L = petLen * (0.10 + 0.90 * oPet) - ox;
    const arc = petLen > 0 ? petioleArc(Math.max(0.8, L), bendRad) : { p2x: 0, p2y: 0, qx: 0 };
    if (petOut) {
      const dStr = `M${ox.toFixed(2)},0 Q${(ox + arc.qx).toFixed(2)},0 ${(ox + arc.p2x).toFixed(2)},${arc.p2y.toFixed(2)}`;
      petOut.setAttribute('d', dStr);
      petIn.setAttribute('d', dStr);
    }

    const outT = `translate(${x.toFixed(2)},${y.toFixed(2)}) rotate(${baseDeg.toFixed(2)}) scale(${(nd.side * sz).toFixed(3)},${sz.toFixed(3)})`;
    pg.setAttribute('transform', outT);
    fg.setAttribute('transform', outT);

    const bendDeg = bendRad * 180 / Math.PI;
    const midDeg = Math.atan2(arc.p2y, arc.p2x) * 180 / Math.PI;
    const mx = ox + 0.5 * arc.qx + 0.25 * arc.p2x;
    const my = 0.25 * arc.p2y;
    const kB = 0.06 + 0.94 * oLeaf;
    const liftDeg = lift * 5.5;
    const f = (k, dly) => (W(tt - dly, nd.ph + k) * 1.7 + FLUT(tt - dly, nd.ph + k * 2.3) * 1.1) * amp * (0.35 + 0.65 * hAbs);
    if (prof.leaflet) {
      const openDeg = 8 + 34 * oLeaf;
      const setLeaflet = (el, px, py, rotDeg, k, dly) => {
        const fl = f(k, dly);
        el.setAttribute('transform',
          `translate(${px.toFixed(2)},${py.toFixed(2)}) rotate(${(rotDeg + fl - liftDeg).toFixed(2)}) skewY(${clampN(fl * 0.4, -2.8, 2.8).toFixed(2)}) scale(${kB.toFixed(3)})`);
      };
      setLeaflet(l1, mx, my, -openDeg + midDeg, 1.9, 0.10);
      setLeaflet(l2, mx, my, openDeg + midDeg, 3.1, 0.15);
      setLeaflet(term, ox + arc.p2x, arc.p2y, bendDeg, 0.6, 0.04);
    } else if (leaf) {
      const rest = prof.closedDeg + (prof.restDeg - prof.closedDeg) * oLeaf;
      const fl = f(1.4, 0.08);
      const kT = kB * (0.94 + 0.06 * M.tension);
      leaf.setAttribute('transform',
        `translate(${(ox + arc.p2x).toFixed(2)},${arc.p2y.toFixed(2)}) rotate(${(midDeg + rest + fl - liftDeg).toFixed(2)}) skewY(${clampN(fl * 0.4, -2.8, 2.8).toFixed(2)}) scale(${kT.toFixed(3)})`);
    }
  });

  /* 茎上的小刺（玫瑰）：茎长到该高度才出现，出现后实色长大（不做 opacity 淡入） */
  P.thorns.forEach((th) => {
    const shown = !empty && hFrac > th.frac;
    th.g.setAttribute('display', shown ? 'inline' : 'none');
    if (shown) {
      const [x, y] = stemPoint(th.frac, t);
      const ang = stemAngle(th.frac, t);
      const grow = 0.55 + 0.45 * ease(seg(hFrac, th.frac, th.frac + 0.06));
      const sz = (0.85 + 0.25 * M.leaf) * grow;
      th.g.setAttribute('transform',
        `translate(${(x + th.side * 1.7).toFixed(2)},${y.toFixed(2)}) rotate(${(ang - th.side * 30).toFixed(2)}) scale(${(th.side * sz).toFixed(3)},${sz.toFixed(3)})`);
    }
  });

  /* 花：花托 → 花苞 → 逐层开瓣（各花种自己的画法由 flowerDraw 负责）。
   * 花与花托都是实体部件：n≤15 不存在（display:none），16 起完整实色可见（无透明度淡入）。 */
  const open = M.open;
  const flowerShow = !empty && budOn;
  P.receptacle.setAttribute('display', flowerShow ? 'inline' : 'none');
  if (flowerShow) {
    P.receptacle.setAttribute('transform', `translate(${ax.toFixed(2)},${(ay + 7).toFixed(2)}) scale(${(0.4 + 0.6 * budScale).toFixed(3)})`);
  }

  const headLag = 0.10;
  const headAng = stemAngle(hFrac, t - headLag) * 0.82
    + (W(t - headLag, 1.4) * 1.1 + FLUT(t - headLag, 1.4) * 0.25) * amp + sp * 5;
  P.flower.setAttribute('display', flowerShow ? 'inline' : 'none');
  if (flowerShow) {
    // 入谱收束：花朵轻颤/收束（gather 0→1，quiver 为小幅颤动），实体缩放不改透明度
    const gk = clamp01(gather);
    const fx = 1.04 * budScale * (1 - 0.12 * gk);
    const fy = 1.04 * budScale * 0.88 * (1 - 0.08 * gk);
    P.flower.setAttribute('transform',
      `translate(${ax.toFixed(2)},${(ay + 2.0 * gk).toFixed(2)}) rotate(${(headAng + quiver).toFixed(2)}) scale(${fx.toFixed(3)},${fy.toFixed(3)})`);
    P.flowerDraw({
      g, n, t, amp, open, budScale, headScale: budScale, late: M.late, tension: M.tension,
      coreFull: M.coreFull, glow: M.glow, ax, ay, headAng, lx, lum, sp, G,
    });
  }

  /* 花头柔光（光效，允许 opacity；27→30 渐强） */
  if (P.halo) {
    const hOp = flowerShow ? clamp01(M.glow * (0.86 + 0.14 * lum)) : 0;
    P.halo.setAttribute('opacity', hOp.toFixed(3));
    if (hOp > 0.002) {
      P.halo.setAttribute('display', 'inline');
      P.halo.setAttribute('transform',
        `translate(${ax.toFixed(2)},${ay.toFixed(2)}) scale(${(budScale * (0.86 + 0.26 * M.glow)).toFixed(3)})`);
    } else {
      P.halo.setAttribute('display', 'none');
    }
  }

  /* 光尘（光效，允许 opacity）：只在花期末段（n 22.5→30）围绕花头一小圈出现（半径约 35–48，
   * 世界坐标已叠加 plantWrap 的平移/缩放/弹性挤压）；早/中期全部隐藏（0 个可见白点） */
  const moteWorldX = BX + sx * (ax - 150);
  const moteWorldY = BY + sy * (ay - SOIL);
  const moteStrength = empty ? 0 : M.motes;
  const moteVis = moteStrength > 0.0005 ? Math.min(P.motes.length, Math.ceil(moteStrength * P.motes.length - 1e-9)) : 0;
  P.motes.forEach((m, i) => {
    if (i >= moteVis) {
      m.el.setAttribute('display', 'none');
      m.el.setAttribute('opacity', '0');
      m.el.setAttribute('r', m.r.toFixed(3));
      return;
    }
    const u = (t / LOOP + m.ph) % 1;
    const orbit = m.angle + 0.14 * Math.sin(TAU * u + i * 1.3);
    const rad = m.rad + 2.4 * u;
    m.el.setAttribute('display', 'inline');
    m.el.setAttribute('cx', (moteWorldX + Math.cos(orbit) * rad).toFixed(2));
    m.el.setAttribute('cy', (moteWorldY + Math.sin(orbit) * rad - 5.0 * u).toFixed(2));
    m.el.setAttribute('r', (m.r * (0.72 + 0.42 * moteStrength)).toFixed(3));
    m.el.setAttribute('opacity', clamp01(Math.pow(Math.sin(Math.PI * u), 0.8) * (0.55 + 0.35 * lum) * (0.45 + 0.55 * moteStrength)).toFixed(3));
  });

  /* 整体：镜头 + 弹性（挤压拉伸） */
  P.plantWrap.setAttribute('transform',
    `translate(${BX},${BY.toFixed(2)}) scale(${sx.toFixed(4)},${sy.toFixed(4)}) translate(-150,${-SOIL})`);
  P.ground.setAttribute('cx', (150 + (ax - 150) * 0.12).toFixed(2));
}

/**
 * 离屏渲染探针（仅自动化校验用）：在屏幕外 390×560 的 host 里真实装配指定花种，
 * 按养分档位 n 与风时间 t 调用同一套 renderPlant，采集可序列化的画面指标。
 * · 不改动真实舞台/真实状态/不发起任何网络请求；
 * · 用完必须 dispose()（移除 host），否则页面会残留重复 #bl-* id；
 * · 采样时保证花房关闭（或至少调用方自行隔离）。
 */
export function createBloomProbe(speciesId = 'rose') {
  const sp = SPECIES[speciesId];
  if (!sp) throw new Error('unknown species: ' + speciesId);
  const host = document.createElement('div');
  // 挂 .bloom-stage 类：让测试环境 e2e-stable 的花房过渡例外同样覆盖探针 host
  // （否则全局 transition-property:all 会把每帧 SVG transform 拖进 1ms transition，采样读到滞后帧）
  host.className = 'bloom-stage';
  host.setAttribute('data-bloom-probe', speciesId);
  host.style.cssText = 'position:fixed;inset:auto;left:-9999px;top:0;width:390px;height:560px;display:block;opacity:0;pointer-events:none;z-index:auto;';
  document.body.appendChild(host);
  const P = assemble(host, sp);
  const svg = P.svg;
  const nums = (s) => (String(s || '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const sample = (n = 30, t = 0) => {
    const g = Math.max(0, Math.min(1, (Number(n) || 0) / NUTRIENT_MAX));
    renderPlant(P, g, t, 0, false);
    const flower = P.flower;
    const petals = [...flower.querySelectorAll('[data-part="petal"]')].map((el) => {
      const flGroup = el.closest('[data-floret]');
      return {
        layer: el.getAttribute('data-layer') || '',
        angle: el.getAttribute('data-angle') || '',
        transform: el.getAttribute('transform') || '',
        open: el.getAttribute('data-open') || '',
        nums: nums(el.getAttribute('transform') || ''),
        floret: flGroup ? flGroup.getAttribute('data-floret') : '',
      };
    });
    const shell = flower.querySelector('[data-part="shell"]');
    const core = flower.querySelector('[data-part="core"]');
    const calyx = [...flower.querySelectorAll('[data-part="calyx-piece"]')].map((el) => ({
      angle: el.getAttribute('data-angle') || '', transform: el.getAttribute('transform') || '',
    }));
    const solidOpacityBad = [];
    for (const el of svg.querySelectorAll('#bl-plantWrap [opacity], #bl-plantWrap [style*="opacity"]')) {
      if (el.id === 'bl-ground' || el.id === 'bl-halo') continue;
      if (el.closest && el.closest('#bl-halo')) continue;
      const a = el.getAttribute('opacity');
      const so = el.style ? el.style.opacity : '';
      const v1 = a !== null ? parseFloat(a) : null;
      const v2 = so !== '' ? parseFloat(so) : null;
      const bad = (v1 !== null && Number.isFinite(v1) && v1 < 0.999) ? v1
        : ((v2 !== null && Number.isFinite(v2) && v2 < 0.999) ? v2 : null);
      if (bad !== null) solidOpacityBad.push((el.id || el.getAttribute('class') || el.tagName) + ':' + bad);
    }
    const leaves = [...svg.querySelectorAll('#bl-leaves .bl-leaf, #bl-leaves .bl-leaflet')];
    const layerCls = ['bl-leaf__outline', 'bl-leaf__base', 'bl-leaf__lo', 'bl-leaf__light', 'bl-leaf__midrib'];
    const layerBad = [];
    for (const l of leaves) {
      const kids = [...l.children];
      for (const cls of layerCls) {
        const els = kids.filter((c) => (c.getAttribute('class') || '') === cls);
        if (els.length !== 1) layerBad.push(cls + '=' + els.length);
        else if ((els[0].getAttribute('data-layer') || '') !== cls.replace('bl-leaf__', '')) layerBad.push(cls + ':layer');
      }
      if (kids.some((c) => (c.getAttribute('class') || '').indexOf('bl-leaf__') === 0 && !layerCls.includes(c.getAttribute('class')))) layerBad.push('extra');
    }
    const sr = svg.getBoundingClientRect();
    const pr = P.plant.getBoundingClientRect();
    const plantEmpty = pr.width < 1 && pr.height < 1;
    const overflow = plantEmpty ? null : {
      l: Math.round(sr.left - pr.left),
      r: Math.round(pr.right - sr.right),
      t: Math.round(sr.top - pr.top),
      b: Math.round(pr.bottom - sr.bottom),
    };
    const fRect = flower.getBoundingClientRect();
    const flowerBox = (flower.getAttribute('display') === 'none' || fRect.width < 1)
      ? null
      : {
          l: Math.round(fRect.left - sr.left), r: Math.round(sr.right - fRect.right),
          t: Math.round(fRect.top - sr.top), b: Math.round(sr.bottom - fRect.bottom),
          w: Math.round(fRect.width), h: Math.round(fRect.height),
        };
    let flowerSig = '';
    {
      const fp = [flower.getAttribute('display') || '', flower.getAttribute('transform') || ''];
      for (const el of flower.querySelectorAll('*')) {
        fp.push(el.getAttribute('transform') || '', el.getAttribute('display') || '', el.getAttribute('data-open') || '');
      }
      flowerSig = fp.join('|');
    }
    let plantSig = '';
    {
      const pp = [];
      for (const el of svg.querySelectorAll('#bl-plant *')) {
        pp.push(el.getAttribute('transform') || '', el.getAttribute('d') || '', el.getAttribute('display') || '',
          el.getAttribute('data-open') || '', el.getAttribute('fill') || '', el.getAttribute('cx') || '', el.getAttribute('cy') || '');
      }
      plantSig = pp.join('|');
    }
    return {
      n, t, g,
      flowerDisplay: flower.getAttribute('display') || '',
      flowerTransform: flower.getAttribute('transform') || '',
      petals,
      shellDisplay: shell ? (shell.getAttribute('display') || '') : null,
      shellTransform: shell ? (shell.getAttribute('transform') || '') : '',
      shellNums: nums(shell && shell.getAttribute('transform')),
      coreDisplay: core ? (core.getAttribute('display') || '') : null,
      coreTransform: core ? (core.getAttribute('transform') || '') : '',
      coreNums: nums(core && core.getAttribute('transform')),
      calyx,
      solidOpacityBad,
      overflow, flowerBox,
      leafLayerBad: layerBad,
      leafCount: leaves.length,
      leafDs: leaves.map((l) => { const p = l.querySelector('path'); return p ? (p.getAttribute('d') || '') : ''; }),
      leafPathCounts: [...new Set(leaves.map((l) => l.querySelectorAll('path').length))],
      leafClass: leaves.length ? (leaves[0].getAttribute('class') || '') : '',
      hasCotyl: !!svg.querySelector('#bl-cotyl'),
      cotylDisplay: P.cotyl ? (P.cotyl.getAttribute('display') || '') : '',
      hasTip: !!svg.querySelector('#bl-tip'),
      tipDisplay: P.tip ? (P.tip.getAttribute('display') || '') : '',
      hasSpear: !!svg.querySelector('#bl-spear'),
      spearDisplay: P.spear ? (P.spear.getAttribute('display') || '') : '',
      petalCount: flower.querySelectorAll('[data-part="petal"]').length,
      floretCount: flower.querySelectorAll('[data-floret]').length,
      calyxCount: flower.querySelectorAll('[data-part="calyx-piece"]').length,
      idCount: flower.querySelectorAll('[id]').length,
      flowerSig,
      plantSig,
    };
  };
  const dispose = () => {
    if (host.parentNode) host.parentNode.removeChild(host);
  };
  return { species: speciesId, sample, dispose, host };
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
    <g transform="translate(23,16.8) scale(0.7)">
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
    <g transform="translate(23,16.8) scale(0.72)">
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
// 扩种 25 种：按 SQL sort_order 追加（每个新花种携带自己的 bud/bloom 迷你图标内层）
NEW_SPECIES_IDS.forEach((id) => {
  const meta = NEW_SPECIES_META[id];
  if (!meta) return;
  SPECIES[id] = {
    id,
    name: meta.name,
    language: meta.language,
    entryLabel: '你们的花',
    accent: meta.accent,
    stages: stageSet(meta.budInner, meta.bloomInner),
  };
});

/* ───────────────────────── 状态快照与轻提示 ───────────────────────── */

/** 最新服务端状态快照（null = 尚未加载） */
let snap = null;
let refreshInFlight = null;
let refreshQueued = false;
let rtTimer = 0;
let bloomChannel = null;
let giftChannel = null;
let bloomInited = false;
let getBloomUserId = null;
let getBloomPartnerId = null;
let displayOfUser = null;

/* ────────────────── 新花一次性引导（按人 × 按花；本机 localStorage） ────────────────── */
const BLOOM_HINTS_KEY = 'youai_bloom_hints_v1';
let hintsStore = null;

function loadHintsStore() {
  if (hintsStore) return hintsStore;
  let parsed = null;
  try {
    const raw = typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem(BLOOM_HINTS_KEY) : null;
    if (raw) parsed = JSON.parse(raw);
  } catch (_e) { parsed = null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) parsed = {};
  hintsStore = parsed;
  return hintsStore;
}

function saveHintsStore() {
  if (!hintsStore) return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(BLOOM_HINTS_KEY, JSON.stringify(hintsStore));
    }
  } catch (_e) { /* localStorage 不可用：本次会话退化为内存（hintsStore 仍保留） */ }
}

function currentHintUid() {
  try {
    const uid = getBloomUserId ? getBloomUserId() : null;
    return uid ? String(uid) : null;
  } catch (_e) { return null; }
}

function hintRecordOf(uid) {
  const store = loadHintsStore();
  let rec = store[uid];
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
    rec = { init: false, entry: [], card: [] };
    store[uid] = rec;
  }
  if (!Array.isArray(rec.entry)) rec.entry = [];
  if (!Array.isArray(rec.card)) rec.card = [];
  return rec;
}

/** 每位用户首次建立记录时，把当时已盛开的花一次性记为已见（上线时老花不打扰） */
function ensureHintBaseline() {
  const uid = currentHintUid();
  if (!uid || !snap) return;
  const rec = hintRecordOf(uid);
  if (rec.init) return;
  const bloomed = (snap.book || [])
    .filter((r) => (r.status || 'waiting') === 'bloomed')
    .map((r) => r.species);
  rec.entry = Array.from(new Set([...rec.entry, ...bloomed]));
  rec.card = Array.from(new Set([...rec.card, ...bloomed]));
  rec.init = true;
  saveHintsStore();
}

/** 尚未看过入口气泡的盛开花朵（按 book 顺序 unlocked_at ASC） */
function pendingEntrySpecies() {
  ensureHintBaseline();
  const uid = currentHintUid();
  if (!uid || !snap) return [];
  const rec = hintRecordOf(uid);
  if (!rec.init) return [];
  const seen = new Set(rec.entry);
  return (snap.book || [])
    .filter((r) => (r.status || 'waiting') === 'bloomed' && SPECIES[r.species] && !seen.has(r.species))
    .map((r) => r.species);
}

/** 尚未看过新卡高亮的盛开花朵（按 book 顺序 unlocked_at ASC） */
function pendingCardSpecies() {
  ensureHintBaseline();
  const uid = currentHintUid();
  if (!uid || !snap) return [];
  const rec = hintRecordOf(uid);
  if (!rec.init) return [];
  const seen = new Set(rec.card);
  return (snap.book || [])
    .filter((r) => (r.status || 'waiting') === 'bloomed' && SPECIES[r.species] && !seen.has(r.species))
    .map((r) => r.species);
}

function markEntryHintsSeen(speciesList) {
  const uid = currentHintUid();
  if (!uid || !Array.isArray(speciesList) || !speciesList.length) return;
  const rec = hintRecordOf(uid);
  let changed = false;
  speciesList.forEach((sp) => {
    if (sp && !rec.entry.includes(sp)) {
      rec.entry.push(sp);
      changed = true;
    }
  });
  if (changed) saveHintsStore();
}

function markCardHintSeen(species) {
  const uid = currentHintUid();
  if (!uid || !species) return;
  const rec = hintRecordOf(uid);
  if (!rec.card.includes(species)) {
    rec.card.push(species);
    saveHintsStore();
  }
}

function resetHintRecord() {
  const uid = currentHintUid();
  if (!uid) return;
  const store = loadHintsStore();
  if (store[uid]) {
    delete store[uid];
    saveHintsStore();
  }
}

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
  ensureHintBaseline();
  const v = entryViewOf(snap);
  if (stage) stage.snapshotView = v;
  // 顶栏入口：按真实品种 + 真实 g 落形态（幂等；同形态不改 DOM）
  updateBloomEntry({ species: v.species, g: v.g });
  // 花礼：快照含 gift 字段（数据层确认迁移已应用、bloom_gifts 可读）才建立独立频道
  if (snap.gift && typeof snap.gift === 'object') subscribeGiftRealtime();
  refreshGiftBell();
  if (stage) {
    const eff = effectiveScene();
    syncSparrowBranch(stage, eff);
    buildAmbientFireflies(stage, eff);
    applyVisitorState(stage, eff);
    syncStage();
  }
}

/** 轻提示：独立于全局 #toast（不弹窗、不与撤销/开奖提示抢通道） */
let hintEl = null;
let hintTimer = 0;
/**
 * 资源缺口的统一轻提示（前端零余额早退与服务端 no_resource 竞态拒绝共用同一份文案）。
 * 内部字段/RPC 参数仍是 fertilizer，用户可见文案统一叫「花肥」。
 */
function feedHintFor(kind) {
  return kind === 'water'
    ? '今天的水滴用光啦，明天登录还会有一滴～'
    : '新建或完成待办，都能攒下更多花肥哦';
}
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
      if (data.ok) showBloomHint('新建待办 · 花肥 +1');
    })
    .catch((e) => console.warn('[bloom] 新建入账失败（已忽略）:', e && e.message));
}

export function bloomOnTodoCompleted(todoId) {
  if (!todoId) return;
  db.bloomTodoReward(todoId, 'complete')
    .then((data) => {
      if (!data) return;
      applySnapshot(data);
      if (data.ok) showBloomHint('完成待办 · 花肥 +2');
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

/**
 * 花礼独立频道：只在快照含 gift 字段（数据层确认 bloom_gifts 表可读）后建立。
 * 不与主频道合并：部署窗口（迁移未执行）时新表不存在，合并会让整条频道静默失效、
 * 连钱包/植株/花谱同步一起丢；拆开后最坏只是花礼暂不实时。
 */
function subscribeGiftRealtime() {
  try {
    if (giftChannel) return;
    if (!supabase || typeof supabase.channel !== 'function') return;
    giftChannel = supabase.channel('bloom-gift-changes');
    giftChannel.on('postgres_changes', { event: '*', schema: 'public', table: 'bloom_gifts' }, () => {
      scheduleRefreshFromRemote();
    });
    giftChannel.subscribe();
  } catch (e) {
    console.warn('[bloom] 花礼 Realtime 订阅失败（已忽略）:', e && e.message);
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

/* ───────────────────────── 花房小工具（转义 / 随机 / 四时 / 人名） ───────────────────────── */

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function hashStr(str) {
  let h = 2166136261;
  const s = String(str == null ? '' : str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 四时：清晨 / 白天 / 黄昏 / 夜晚（真实本地时间，按边界自动切换） */
function autoTime(d = new Date()) {
  const h = d.getHours();
  if (h >= 5 && h < 9) return 'dawn';
  if (h >= 9 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'dusk';
  return 'night';
}

/** 四季：春 / 夏 / 秋 / 冬（真实本地月份） */
function autoSeason(d = new Date()) {
  const m = d.getMonth() + 1;
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

function effectiveScene() {
  const d = new Date();
  // [测试渠道专用·花房测试工具] 季节/时段覆盖（仅测试渠道 + 测试环境生效；发布生产前注释本区块即可）
  const ov = typeof readTestSceneOverride === 'function' ? readTestSceneOverride() : null;
  if (ov) return { time: ov.time || autoTime(d), season: ov.season || autoSeason(d) };
  // [/测试渠道专用·花房测试工具]
  return { time: autoTime(d), season: autoSeason(d) };
}

/** Asia/Shanghai 自然日 YYYY-MM-DD（访客日界：只用于今日访客/寒雀枝/跨日比较，不挪作照料时间文案） */
function shanghaiDayKey(ms = Date.now()) {
  return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 访客日界口径：测试渠道 + 测试环境可用 bloom_test_day 覆盖模拟跨日，生产恒取真实 Asia/Shanghai 今日 */
function visitorDayKey() {
  // [测试渠道专用·花房测试工具] 跨日覆盖（仅测试渠道 + 测试环境生效；发布生产前注释本区块即可）
  const day = typeof readTestDayOverride === 'function' ? readTestDayOverride() : null;
  if (day) return day;
  // [/测试渠道专用·花房测试工具]
  return shanghaiDayKey();
}

/** 快照里的访客是否属于今天（visitor.day 与 Asia/Shanghai 今日一致；跨日旧快照不算今日访客） */
function visitorIsToday(v) {
  return !!(v && v.day && String(v.day) === visitorDayKey());
}

/** 今日且当前时段合适才显示的访客种类（在纯函数 visitorPresentKind 之上加自然日校验） */
function visitorTodayKind(v, scene) {
  if (!visitorIsToday(v)) return '';
  return visitorPresentKind(v, scene);
}

/** 人物信息：名字来自真实 profiles 显示名（不回退写死人名），颜色按 uid 稳定取色 */
const CARE_ACTOR_COLORS = ['#e884a8', '#6c9fd6', '#c9953f', '#6aa88f'];
function actorInfo(userId) {
  let name = '';
  try {
    if (displayOfUser) {
      const info = displayOfUser(userId);
      if (info && info.name && info.name !== '?') name = String(info.name);
    }
  } catch (_e) { name = ''; }
  if (!name) name = 'ta';
  const id = userId ? String(userId) : '';
  return { id, name, color: CARE_ACTOR_COLORS[hashStr(id) % CARE_ACTOR_COLORS.length] };
}

/** 当前登录用户显示名（送花拦截文案里用） */
function myName() {
  try {
    const uid = getBloomUserId ? getBloomUserId() : null;
    if (uid && displayOfUser) {
      const info = displayOfUser(uid);
      if (info && info.name && info.name !== '?') return String(info.name);
    }
  } catch (_e) { /* ignore */ }
  return '你';
}

function partnerId() {
  try {
    if (getBloomPartnerId) return getBloomPartnerId() || null;
  } catch (_e) { /* ignore */ }
  return null;
}

/* ───────────────────────── 照料事件轮播（最近 3 条真实浇水/施肥） ───────────────────────── */

const CARE_POOL_MAX = 3;
const CARE_ROTATE_MS = 4200;
const CARE_FADE_MS = 280;
// 同一人、同一动作、相邻两条间隔 ≤2 分钟时合并成一条（仅轮播展示层，不写份数）
const CARE_MERGE_WINDOW_MS = 2 * 60 * 1000;

function normalizeCareEvents(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const ev of list) {
    if (!ev || typeof ev !== 'object') continue;
    const kindRaw = ev.kind;
    const kind = kindRaw === 'water' ? 'water' : (kindRaw === 'fert' || kindRaw === 'fertilizer') ? 'fert' : null;
    if (!kind) continue;
    const at = Number(ev.at);
    if (!Number.isFinite(at)) continue;
    out.push({ actor: ev.actor ? String(ev.actor) : '', kind, at });
  }
  out.sort((a, b) => b.at - a.at);
  return out;
}

function careEventsOf() {
  return normalizeCareEvents(snap && snap.state && snap.state.careEvents);
}

function careTimeLabel(at, now = Date.now()) {
  const d = Math.max(0, now - Number(at || 0));
  if (d < 60000) return '刚刚';
  const min = Math.floor(d / 60000);
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(d / 3600000);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(d / 86400000);
  if (day === 1) return '昨天';
  return `${day} 天前`;
}

/**
 * 轮播展示层合并：按 at 倒序，同一人、同一动作、相邻两条间隔 ≤2 分钟合成一条。
 * 组内展示时间取最新一条的 at；中间夹了别人或另一类动作不合并。
 * 只在 startCareOnce() 取轮播列表时使用；syncCare() 仍按原始事件判定最新一条与署名浮条。
 */
export function mergeCareEvents(list) {
  const src = Array.isArray(list) ? list : [];
  const out = [];
  let i = 0;
  while (i < src.length) {
    const first = src[i];
    let j = i + 1;
    while (j < src.length) {
      const prev = src[j - 1];
      const cur = src[j];
      if (cur.actor !== first.actor || cur.kind !== first.kind) break;
      if (prev.at - cur.at > CARE_MERGE_WINDOW_MS) break;
      j += 1;
    }
    out.push({ actor: first.actor, kind: first.kind, at: first.at });
    i = j;
  }
  return out;
}

function careEventText(ev) {
  // 访客痕迹合成项：文案只读服务端 visitor.warmth（非放走者 + 24h 内），固定排第一，不写 care_events
  if (ev && ev.trace) return visitorTraceLine(ev.kind, ev.at);
  const actor = actorInfo(ev.actor);
  const action = ev.kind === 'water' ? '浇了水' : '施了肥';
  return `${actor.name} · ${careTimeLabel(ev.at)}${action}`;
}

function paintCareEvent(s, ev) {
  const wrap = s && s.ui && s.ui.care;
  if (!wrap) return;
  if (!ev) {
    wrap.replaceChildren();
    return;
  }
  const ticker = document.createElement('span');
  ticker.className = 'bloom-care__ticker';
  const text = document.createElement('span');
  text.className = 'bloom-care__text';
  text.textContent = careEventText(ev);
  ticker.appendChild(text);
  wrap.replaceChildren(ticker);
}

function stopCareRotation(s) {
  if (!s) return;
  cancelStageTimer(s, s.careRotateTimer);
  cancelStageTimer(s, s.careSwapTimer);
  s.careRotateTimer = 0;
  s.careSwapTimer = 0;
  if (s.ui && s.ui.care) s.ui.care.classList.remove('is-switching');
}

/**
 * 轮播展示列表：有效访客痕迹固定排第一，后面最多跟 2 条最近照料（总数仍 ≤3）；
 * 无痕迹保持现状（最近 3 条照料）。只改展示列表，不写 care_events、不影响合并/署名/syncCare。
 */
function careDisplayList() {
  const careList = mergeCareEvents(careEventsOf()).slice(0, CARE_POOL_MAX);
  const v = visitorFromSnap();
  const w = v ? visitorWarmthOf(v) : null;
  if (!w) return careList;
  return [{ trace: true, kind: w.kind, by: w.by, at: w.at }, ...careList].slice(0, CARE_POOL_MAX);
}

/** 进入花房时只轮播一次最近 3 条（进入瞬间快照，先按同人同动作≤2 分钟合并），播完即清空消失；喂水/施肥不触发也不重置 */
function startCareOnce(s) {
  if (!s || !s.ui || !s.ui.care) return;
  stopCareRotation(s);
  s.careIdx = 0;
  const list = careDisplayList();
  if (!list.length) {
    paintCareEvent(s, null);
    return;
  }
  paintCareEvent(s, list[0]);
  // 降低动效 / 动效关闭：只静态展示最新一条，不轮播（既有降级通道）
  if (!s.motion) return;
  const step = () => {
    s.careRotateTimer = stageTimeout(s, () => {
      s.careRotateTimer = 0;
      if (!stage || stage !== s) return;
      s.ui.care.classList.add('is-switching');
      s.careSwapTimer = stageTimeout(s, () => {
        s.careSwapTimer = 0;
        if (!stage || stage !== s) return;
        s.ui.care.classList.remove('is-switching');
        if (s.careIdx >= list.length - 1) {
          paintCareEvent(s, null);
          return;
        }
        s.careIdx += 1;
        paintCareEvent(s, list[s.careIdx]);
        step();
      }, CARE_FADE_MS);
    }, CARE_ROTATE_MS);
  };
  step();
}

function showSig(s, ev) {
  if (!s || !ev || !s.ui || !s.ui.sig || !s.ui.sigText) return;
  const actor = actorInfo(ev.actor);
  s.ui.sigText.textContent = ev.kind === 'water'
    ? `${actor.name} 给花喂了 1 滴水`
    : `${actor.name} 给花施了 1 份花肥`;
  s.ui.sig.classList.remove('is-show');
  void s.ui.sig.offsetWidth;
  s.ui.sig.classList.add('is-show');
  cancelStageTimer(s, s.sigTimer);
  s.sigTimer = stageTimeout(s, () => {
    s.sigTimer = 0;
    if (s.ui && s.ui.sig) s.ui.sig.classList.remove('is-show');
  }, 2500);
}

function hideSig(s) {
  if (!s) return;
  cancelStageTimer(s, s.sigTimer);
  s.sigTimer = 0;
  if (s.ui && s.ui.sig) s.ui.sig.classList.remove('is-show');
}

/**
 * 与快照同步照料事件（含 Realtime 跨端）：
 *   - 首次同步只取基线并启动本轮进入的一次性轮播（进入瞬间快照，播完清空）；
 *   - 喂水/施肥（本人/对方）只显示署名浮条，不触发、不重置、不插入本次轮播；
 *   - 列表清空（换花/入谱/开袋/重置）→ 停止轮播并清空残留文案/隐藏署名。
 */
function syncCare(s) {
  if (!s || !s.ui || !s.ui.care) return;
  // 首份快照未到位时不置位 careReady，避免 careStarted 提前锁死导致访客痕迹/照料轮播错过
  if (!snap) return;
  const list = careEventsOf().slice(0, CARE_POOL_MAX);
  const latest = list[0] || null;
  const latestKey = latest ? `${latest.at}|${latest.actor}|${latest.kind}` : '';
  const key = list.map((e) => `${e.at}|${e.actor}|${e.kind}`).join(',');
  if (!s.careReady) {
    s.careReady = true;
    s.careKey = key;
    s.latestCareKey = latestKey;
    if (!s.careStarted) {
      s.careStarted = true;
      startCareOnce(s);
    }
    return;
  }
  if (key !== s.careKey) {
    s.careKey = key;
    if (!list.length) {
      stopCareRotation(s);
      paintCareEvent(s, null);
      s.latestCareKey = '';
      hideSig(s);
      return;
    }
  }
  if (!latest) {
    s.latestCareKey = '';
    hideSig(s);
    return;
  }
  if (latestKey !== s.latestCareKey) {
    s.latestCareKey = latestKey;
    showSig(s, latest);
  }
}

/* ───────────────────────── 花房四时场景：星星 / 坠落物 / 自然彩蛋 ───────────────────────── */

const EGG_LINES = {
  star: ['星星眨了下眼。', '今晚的月亮也在听。', '许个小愿望吧。', '夜色很轻，花睡得很香。'],
};

/** 轻文案轮换：星星用本文件的 4 句；访客用 bloom-visitor.js 的 VISITOR_LEAVE_LINES */
function pickEggLine(s, kind) {
  const arr = kind === 'star' ? EGG_LINES.star : (VISITOR_LEAVE_LINES[kind] || ['']);
  const seen = (s && s.eggSeen) || { star: 0, butterfly: 0, firefly: 0, sparrow: 0 };
  const n = Number(seen[kind]) || 0;
  if (s && s.eggSeen) s.eggSeen[kind] = n + 1;
  return arr[n % arr.length] || '';
}

/** 彩蛋点击埋点：每次打开花房每种彩蛋只记 1 次（星星可无限连点，全记会刷量） */
function trackEggClick(s, kind) {
  if (!s || !kind) return;
  if (!s.eggClickedTypes) s.eggClickedTypes = new Set();
  if (s.eggClickedTypes.has(kind)) return;
  s.eggClickedTypes.add(kind);
  track('bloom_egg_clicked', { type: kind });
}

const STAR_SEED = 20261224;
function buildStars(s) {
  const host = s && s.ui && s.ui.stars;
  if (!host) return;
  const rng = mulberry32(STAR_SEED);
  const placed = [];
  let html = '';
  let made = 0;
  let guard = 0;
  while (made < 16 && guard < 800) {
    guard += 1;
    const x = 7 + rng() * 86;
    const y = 10 + rng() * 28;
    // 避开右上方弯月（73%, 14%）
    if (Math.abs(x - 73) < 10 && Math.abs(y - 14) < 9) continue;
    // 星间距 ≥34px（按 390×844 舞台折算），避免 32px 命中区互相遮挡
    const tooClose = placed.some(([px, py]) => {
      const dx = (x - px) * 3.9;
      const dy = (y - py) * 8.44;
      return Math.hypot(dx, dy) < 34;
    });
    if (tooClose) continue;
    placed.push([x, y]);
    const size = (2.2 + rng() * 2.2).toFixed(1);
    const dur = (2.4 + rng() * 2.8).toFixed(1);
    const delay = (-rng() * 5).toFixed(1);
    html += `<button type="button" class="bloom-star" data-role="star" aria-label="星星" style="--x:${x.toFixed(1)}%;--y:${y.toFixed(1)}%;--s:${size}px;--dur:${dur}s;--delay:${delay}s"></button>`;
    made += 1;
  }
  host.innerHTML = html;
}

/* 环境粒子：改由 Canvas 2D 风场绘制（public/js/bloom-canvas-fx.js），
 * 这里只把当前季节/时段交给动效池；不再向 DOM 注入 .bloom-particle 节点。 */
function buildParticles(s, eff) {
  if (!s) return;
  if (s.fx) s.fx.buildParticles(eff);
}

/* ───────────────────────── 来访者玩法层（2026-12-26 定稿） ─────────────────────────
 * 规则权威在服务端（supabase/migration-bloom-visitors.sql）：
 *   · 每日一次概率 P ∈ [35%, 51%]（基础 35% + 今日照料≤3 次×2% + 养分每 3 点 +1%）
 *   · 两人共享月度保底 10 / 封顶 15；每日骰按（房间, 日期）固定，同一天不重掷
 *   · 共享一只、先点先得；先点者放走并消耗当日访客；余温只保留最近 1 条、约 24h、被下一位替换
 *   · 没人点则待到时段结束自行离开，不留痕、不提示错过；不自动重生
 *
 * 前端只做「表现 + 放走」：
 *   · 今天有没有访客、什么种类 → snap.visitor（present / kind / day / warmth）
 *   · 是否处于该种类的合适时段 → visitorSlotVisible（bloom-visitor.js）
 *   · 放走 → db.bloomReleaseVisitor()（服务端原子占用；already_released 时以权威快照对账）
 *   · 降级通道（关动效 / reduced-motion）同样走共享放走 + 余温 + 不重生
 *
 * 动效钩子（setBloomVisitorFx）：动效层只做无状态表现，不决定有没有访客、不持久化、
 * 不自动重生；不注册适配器时使用下面内建 DOM 实现。
 */

let visitorFxAdapter = null;

/**
 * 注入访客动效适配器（供 Canvas 动效层按钩子接入；不传 / null 恢复内建 DOM 实现）。
 * adapter 的四个方法都可选（缺省回落内建 DOM 实现）：
 *   appear(el, kind, ctx)              // 访客节点已挂上舞台：可播出现动画 / 同步 Canvas 位置
 *   playLeave(el, kind, onDone, ctx)   // 播放退场：动画结束（或兜底定时器）后必须且只调用一次 onDone
 *   forceRemove(el, kind, ctx)         // 立即移除（切时段 / 远端已放走 / 关闭舞台 / 回滚）
 *   paintStatic(el, kind, ctx)         // 降级通道（关动效 / reduced-motion）静态呈现
 * ctx = { stage, motion }；适配器必须把访客节点视为只读视图，不得自行创建/重生访客，
 * 也不得改写状态；是否出现、何时移除只由本文件的玩法层决定。
 */
export function setBloomVisitorFx(adapter) {
  if (adapter == null) { visitorFxAdapter = null; return; }
  if (typeof adapter !== 'object') return;
  visitorFxAdapter = adapter;
}

function visitorFxCall(name, ...args) {
  const adapter = visitorFxAdapter;
  if (adapter && typeof adapter[name] === 'function') {
    try {
      return adapter[name](...args);
    } catch (e) {
      // 动效适配器是外部边界：异常不能卡死玩法生命周期（否则访客会停在 is-leaving 永不收尾）
      console.warn(`[bloom] visitorFx.${name} 异常（回落内建实现）:`, e && e.message);
      if (name === 'playLeave') {
        // 退场回调必须且只调用一次：直接收尾，不再让内建动画在可能已损坏的节点上重播
        const onDone = args[2];
        if (typeof onDone === 'function') onDone();
        return undefined;
      }
    }
  }
  const fn = DEFAULT_VISITOR_FX[name];
  return typeof fn === 'function' ? fn(...args) : undefined;
}

function makeVisitorCtx(s) {
  return { stage: s || null, motion: !!(s && s.motion) };
}

/* 内建 DOM 实现：原有蝴蝶飞走 / 萤火虫爆闪 / 寒雀 Canvas 起飞，全部走同一套生命周期。 */
const DEFAULT_VISITOR_FX = {
  appear(el, kind, ctx) {
    // 内建 DOM 实现直接显示（CSS 待机动画自带）；钩子留给 Canvas 适配器同步位置/播出现
    if (!el) return;
    if (ctx && ctx.motion) el.classList.remove('is-leaving');
  },
  playLeave(el, kind, onDone, ctx) {
    const s = ctx && ctx.stage;
    const motion = !!(ctx && ctx.motion);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (typeof onDone === 'function') onDone();
    };
    if (!el || !s || !motion) { finish(); return; }
    const sr = s.el.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2 - sr.left;
    const cy = r.top + r.height / 2 - sr.top;
    if (kind === 'butterfly') {
      el.classList.add('is-fly');
      // 暂时注释（待恢复，2026-12-27 业主决定）：放走蝴蝶不再掉花瓣浮粒
      // spawnFloats(s, cx, cy, 'petal', 6, BFLY_FLOAT_OPTS);
      stageTimeout(s, finish, 1600);
      return;
    }
    if (kind === 'firefly') {
      el.classList.add('is-burst');
      spawnFloats(s, cx, cy, 'gold', 4);
      stageTimeout(s, finish, 620);
      return;
    }
    if (kind === 'sparrow') {
      // 内建兜底（未注册 Canvas 适配器时）：无画布可画，直接收起并留雪帽/金点浮粒
      el.classList.add('is-canvas-fly', 'is-gone');
      spawnFloats(s, cx, cy - 4, 'snow', 3);
      spawnFloats(s, cx, cy - 4, 'gold', 2);
      // 暂时注释（待恢复，2026-12-27 业主决定）：放走寒雀不再掉羽毛浮粒
      // spawnFloats(s, cx, cy - 4, 'feather', 3, SPARROW_FEATHER_OPTS);
      stageTimeout(s, finish, 260);
      return;
    }
    finish();
  },
  forceRemove(el, kind, ctx) {
    // 枯枝是场景元素（由快照派生，见 syncSparrowBranch）：forceRemove 只移鸟，不删枝
    if (el && el.parentNode) el.parentNode.removeChild(el);
  },
  paintStatic(el, kind, ctx) {
    if (!el) return;
    el.classList.remove('is-fly', 'is-burst', 'is-canvas-fly', 'is-gone');
  },
};

/* 氛围萤火虫落点池：只用于夏/秋夜氛围光点（真访客萤火虫另有花头独立落点，不共用此池） */
const VISITOR_FIREFLY_SPOTS = [
  { x: 22, y: 54, wx: 26, wy: -18, dur: 9, delay: -2, gdur: 2.4, gdelay: -0.4 },
  { x: 70, y: 48, wx: -22, wy: 16, dur: 10.5, delay: -5, gdur: 2.72, gdelay: -1.38 },
  { x: 36, y: 62, wx: 18, wy: -14, dur: 8.4, delay: -1, gdur: 2.18, gdelay: -1.95 },
  { x: 80, y: 58, wx: -26, wy: -12, dur: 11, delay: -7, gdur: 2.95, gdelay: -0.82 },
];

/** 今晚是否有真访客萤火虫在场（今日 + 夏秋夜）：在场时氛围光点让位，放走后恢复 */
function visitorFireflyHere(v, eff) {
  if (!v || v.kind !== 'firefly') return false;
  return visitorTodayKind(v, eff) === 'firefly';
}

/** 氛围：夏 / 秋夜晚的萤火光点只是布景（不可点、不计次数、不写入任何状态）；真访客在场时当晚不画 */
function buildAmbientFireflies(s, eff) {
  const host = s && s.ui && s.ui.ambient;
  if (!host) return;
  const visitorHere = visitorFireflyHere(visitorFromSnap(), eff);
  // 签名包含真访客在场：访客中途到达 / 离场 / 跨日都会重建氛围层
  const sig = `${eff.time}|${eff.season}|${visitorHere ? 'visitor' : ''}`;
  if (s.ambientSig === sig) return;
  s.ambientSig = sig;
  if (s.fx) s.fx.fireflyClearAmbient();
  host.innerHTML = '';
  if (!visitorHere && eff.time === 'night' && (eff.season === 'summer' || eff.season === 'autumn')) {
    let html = '';
    VISITOR_FIREFLY_SPOTS.forEach((spot, idx) => {
      html += `<span class="bloom-ambient-firefly" data-spot="${idx}" aria-hidden="true" style="left:${spot.x}%;top:${spot.y}%;--glow-dur:${spot.gdur}s;--glow-delay:${spot.gdelay}s"><i></i></span>`;
    });
    host.innerHTML = html;
    // 漂移由共享时钟连续多频正弦驱动（bloom-canvas-fx.js），呼吸周期/相位逐只错开
    if (s.fx) [...host.children].forEach((node, idx) => s.fx.fireflyAdd(node, VISITOR_FIREFLY_SPOTS[idx], idx, 'ambient'));
  }
}

/* ── 今日寒雀枝（场景元素，由快照派生；独立于访客生命周期） ── */
const SPARROW_BRANCH_MARKUP = `<svg viewBox="0 0 174 66" xmlns="${NS}" aria-hidden="true">
          <ellipse cx="92" cy="39" rx="19" ry="3.6" fill="#5f4630" opacity=".13"/>
          <path d="M112,40 C106,30 100,22 92,14" fill="none" stroke="#7b5a41" stroke-width="3" stroke-linecap="round"/>
          <circle cx="92" cy="13" r="2.1" fill="#9b7a59"/>
          <path d="M158,34 C150,28 142,25 133,24" fill="none" stroke="#7b5a41" stroke-width="2.4" stroke-linecap="round"/>
          <circle cx="132" cy="24" r="1.9" fill="#9b7a59"/>
          <path d="M174,20 C148,20 126,26 104,33 C78,41 50,46 12,51 C7,52 5,55 9,57.5 C14,60 22,59 30,57.5 C62,54 92,49 116,43 C138,38 156,35 174,34 Z" fill="#7b5a41"/>
          <path d="M170,24 C146,24 124,30 102,37 C78,44 52,49 20,54" fill="none" stroke="#a58462" stroke-width="1.5" stroke-linecap="round" opacity=".62"/>
          <g class="bloom-branch__snow">
            <path d="M160,19.5 C150,13.5 136,14.5 124,20.5 C118,23.5 122,26.5 131,25.5 C141,24.5 152,25.5 160,23.5 Z" fill="#ffffff" opacity=".94"/>
            <path d="M96,34.5 C86,29.5 70,32.5 58,38.5 C64,41.5 76,40.5 86,39.5 C90,38.5 94,37.5 96,34.5 Z" fill="#ffffff" opacity=".92"/>
            <path d="M136,24.5 C132,27 132,29 136,29.5" fill="none" stroke="#d7e5f1" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>
          </g>
        </svg>`;

function buildSparrowBranchEl() {
  const el = document.createElement('div');
  el.className = 'bloom-egg-prop bloom-egg-prop--branch';
  el.dataset.prop = 'branch';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = SPARROW_BRANCH_MARKUP;
  return el;
}

/**
 * 寒雀枝状态（只由快照 + 自然日派生，不加冬季场景条件）：
 *   ''     → 无枝：非寒雀日 / 跨自然日 / 已换下一位访客 / 在场但时段结束（入夜）静默离开
 *   'snow' → 有雪枝 + 寒雀停在枝上（今日寒雀日且当前时段在场：冬·非夜）
 *   'bare' → 空枝（今日已被放走，releasedBy/releasedAt 存在）：留到当天结束、入夜也保留
 */
function sparrowBranchState(v, scene) {
  if (!v || typeof v !== 'object' || v.kind !== 'sparrow' || !visitorIsToday(v)) return '';
  if (visitorPresentKind(v, scene) === 'sparrow') return 'snow';
  if (v.present === false && (v.releasedBy || v.releasedAt)) return 'bare';
  return '';
}

/** 同步寒雀枝 DOM（幂等；applyScene / applySnapshot / applyVisitorState 无条件调用，不依赖访客早退分支） */
function syncSparrowBranch(s, eff) {
  if (!s || !s.branch || !s.ui || !s.ui.eggs) return;
  const host = s.ui.eggs;
  const scene = eff || effectiveScene();
  const want = sparrowBranchState(visitorFromSnap(), scene);
  let el = s.branch.el && s.branch.el.parentNode ? s.branch.el : host.querySelector('.bloom-egg-prop--branch');
  if (!want) {
    if (el && el.parentNode) el.parentNode.removeChild(el);
    s.branch.el = null;
    s.branch.state = '';
    return;
  }
  if (!el) {
    el = buildSparrowBranchEl();
    host.insertBefore(el, host.firstChild);
    s.branch.el = el;
    s.branch.state = '';
  }
  if (want === 'snow') {
    // 回滚 / 测试重设回在场：恢复有雪枝（放走退场/等待回执期间保留 .is-shake 动画）
    el.classList.remove('is-bare');
    if (!(s.visitor && (s.visitor.phase === 'leaving' || s.visitor.localReleased))) {
      el.classList.remove('is-shake');
    }
  } else {
    // 放走保留空枝：is-bare 隐藏积雪（.is-shake 播完两者皆透明；重进不带 is-shake 直接隐藏）
    el.classList.add('is-bare');
  }
  s.branch.state = want;
}

/** 真访客萤火虫独立落点：停在花头附近（不再与氛围光点共用落点池）；rng 决定左右侧与呼吸/入场参数 */
function visitorFireflyPos(s, rng) {
  const sr = s && s.el ? s.el.getBoundingClientRect() : null;
  const gdur = (2.2 + rng() * 0.5).toFixed(2);
  const gdelay = (-rng() * 1.5).toFixed(2);
  const entryDur = Number((1.2 + rng() * 0.4).toFixed(2));
  if (!sr || sr.width < 2 || sr.height < 2) {
    const side = rng() < 0.5 ? -1 : 1;
    return { x: 50 + side * 6, y: 36, gdur, gdelay, entryDur };
  }
  const flower = s.el.querySelector('#bl-flower');
  const fr = flower ? flower.getBoundingClientRect() : null;
  let fcx = sr.width * 0.5;
  let fcy = sr.height * 0.42;
  let rad = Math.min(sr.width, sr.height) * 0.16;
  if (fr && fr.width > 4 && fr.height > 4) {
    fcx = fr.left + fr.width / 2 - sr.left;
    fcy = fr.top + fr.height / 2 - sr.top;
    rad = Math.max(12, Math.min(fr.width, fr.height) * 0.5);
  }
  const side = rng() < 0.5 ? -1 : 1;
  const ax = Math.min(sr.width - 14, Math.max(14, fcx + side * rad * 0.62));
  const ay = Math.min(sr.height - 196, Math.max(72, fcy - rad * 0.42));
  return {
    x: Math.round((((ax - 9) / sr.width) * 100) * 10) / 10,
    y: Math.round((((ay - 9) / sr.height) * 100) * 10) / 10,
    gdur, gdelay, entryDur,
  };
}

/** 按种类构造访客 DOM（只构造节点，不 append；append/移除由玩法层统一管） */
function buildVisitorEl(kind, eff, s) {
  const day = snap && snap.visitor && snap.visitor.day ? String(snap.visitor.day) : '';
  const rng = mulberry32(hashStr(`visitor|${kind}|${eff.season}|${eff.time}|${day}`));
  if (kind === 'butterfly') {
    const bx = (eff.season === 'spring' ? 58 : 64) + Math.round(rng() * 8);
    const by = (eff.season === 'spring' ? 33 : 29) + Math.round(rng() * 6);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bloom-egg bloom-egg--butterfly';
    b.style.left = `${bx}%`;
    b.style.top = `${by}%`;
    b.setAttribute('aria-label', '蝴蝶');
    b.dataset.egg = 'butterfly';
    b.innerHTML = `<span class="bloom-egg__inner"><svg viewBox="0 0 40 34" width="38" height="32" xmlns="${NS}" aria-hidden="true">
      <g class="bloom-bfly__wings">
        <path d="M20 17 C13 4 2 4 3 13 C4 20 12 21 19 18 Z" fill="#f7b7cd" stroke="#b9547a" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M20 17 C27 4 38 4 37 13 C36 20 28 21 21 18 Z" fill="#f7b7cd" stroke="#b9547a" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M20 18 C14 23 8 28 10 31 C13 33 18 27 20 20 Z" fill="#fbd3df" stroke="#b9547a" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M20 18 C26 23 32 28 30 31 C27 33 22 27 20 20 Z" fill="#fbd3df" stroke="#b9547a" stroke-width="1.1" stroke-linejoin="round"/>
        <circle cx="8" cy="12" r="2" fill="#fff" opacity=".6"/><circle cx="32" cy="12" r="2" fill="#fff" opacity=".6"/>
      </g>
      <ellipse cx="20" cy="17" rx="1.8" ry="6" fill="#6b4a3a"/>
      <path d="M19 11 C17 8 15 7 14 6 M21 11 C23 8 25 7 26 6" stroke="#6b4a3a" stroke-width="1" fill="none" stroke-linecap="round"/>
    </svg></span>`;
    return { el: b, prop: null };
  }
  if (kind === 'firefly') {
    const pos = visitorFireflyPos(s, rng);
    const f = document.createElement('button');
    f.type = 'button';
    f.className = 'bloom-egg bloom-egg--firefly';
    f.style.cssText = `left:${pos.x}%;top:${pos.y}%;--glow-dur:${pos.gdur}s;--glow-delay:${pos.gdelay}s`;
    f.setAttribute('aria-label', '萤火虫');
    f.dataset.egg = 'firefly';
    f.dataset.spot = 'visitor';
    f.dataset.entryDur = String(pos.entryDur);
    f.innerHTML = '<span class="bloom-egg__dot"></span>';
    return { el: f, prop: null };
  }
  if (kind === 'sparrow') {
    // 寒雀：冬 · 白天停在今日寒雀枝上；枯枝由 syncSparrowBranch 作为场景元素独立维护（不再作为访客 prop）
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bloom-egg bloom-egg--sparrow';
    b.dataset.egg = 'sparrow';
    b.setAttribute('aria-label', '寒雀');
    b.style.cssText = 'left:70%;top:10.7%;';
    b.innerHTML = `<span class="bloom-egg__inner">
          <svg viewBox="0 0 64 58" xmlns="${NS}" aria-hidden="true">
            <!-- 尾巴 -->
            <g class="bloom-sparrow__tail">
              <path d="M40,37 C48,38 55,41 61,46 C59,48 57,50 56,51.5 C50,47.5 44,45 38,43 Z" fill="#7c5a3d" stroke="#5e422b" stroke-width="1.5" stroke-linejoin="round"/>
            </g>
            <!-- 小爪 -->
            <g stroke="#9a6239" stroke-width="1.8" stroke-linecap="round" fill="none">
              <path d="M26,47.5 L25,52 M25,52 L21,53.6 M25,52 L28,53.6"/>
              <path d="M32,47.5 L32,52 M32,52 L28.6,53.4 M32,52 L35.4,53.4"/>
            </g>
            <!-- 身体 -->
            <path d="M11.5,22 C13.5,13.5 20,8 28,8 C39,8 48,16.5 50,29 C52,40.5 44.5,50 31.5,50 C20.5,50 13.5,44 11.5,35 C10.4,30 10.4,25.5 11.5,22 Z" fill="#c99a6c" stroke="#6b4c33" stroke-width="2" stroke-linejoin="round"/>
            <!-- 奶白肚皮 -->
            <path d="M12.8,33 C16.5,28.5 22.5,28 27.5,31 C33,34.5 39,37 40,43.5 C38.5,48 33.5,49.6 28.5,49 C19.5,48 14,41.5 12.8,33 Z" fill="#f7ead3"/>
            <!-- 深棕头顶与背 -->
            <path d="M11.8,22 C13.6,13.8 20,8.2 28,8.2 C36.5,8.2 43.5,12.4 47.2,19.5 C42.5,15.8 36.6,14.6 30.5,15.6 C24,16.7 17.5,18.2 13.4,24 Z" fill="#8d6542"/>
            <!-- 脸颊奶白斑 -->
            <path d="M12.2,25.5 C14.5,21.5 20.5,20.5 24,23.5 C26.8,26 26.6,31 23.5,33.5 C19.5,36 14,33.5 12.2,29.5 Z" fill="#f7ead3"/>
            <!-- 颊斑与腮红 -->
            <ellipse cx="20.3" cy="28.4" rx="2.1" ry="1.7" fill="#4c3a2e" transform="rotate(-14 20.3 28.4)"/>
            <ellipse cx="14.3" cy="29.8" rx="2.7" ry="1.8" fill="#e88f7e" opacity=".32"/>
            <!-- 小尖喙 -->
            <path d="M11.8,23.6 C8.4,24 5.4,25.8 3.6,27.8 C6.2,28.6 9.4,28.5 12,27.6 Z" fill="#5f4b3b" stroke="#3f3227" stroke-width="1.1" stroke-linejoin="round"/>
            <!-- 眼睛 -->
            <g class="bloom-sparrow__eye">
              <circle cx="16.4" cy="22.2" r="2.1" fill="#2f231c"/>
              <circle cx="15.7" cy="21.5" r="0.72" fill="#fff"/>
            </g>
            <!-- 收拢的翅膀 -->
            <g class="bloom-sparrow__wing-fold">
              <path d="M30.5,26.5 C38.5,25.5 45.5,30.5 46.5,38.5 C41.5,40.5 35.5,39.5 31.5,36.5 C28.5,33.5 27.8,29.5 30.5,26.5 Z" fill="#9a6f47" stroke="#6b4c33" stroke-width="1.6" stroke-linejoin="round"/>
              <path d="M32,31.4 C36,32.5 40,34.5 43,37.4" fill="none" stroke="#edddc2" stroke-width="1.5" stroke-linecap="round" opacity=".85"/>
            </g>
            <!-- 飞行时展开的双翼（待机隐藏，画在最上层，扑翅更清楚） -->
            <g class="bloom-sparrow__wings">
              <path class="bloom-sparrow__wing" d="M34,30 C30,19 26,10 20,4 C27,4 35,11 40,23 Z" fill="#b98a5c" stroke="#6b4c33" stroke-width="1.6" stroke-linejoin="round"/>
              <path class="bloom-sparrow__wing" d="M36,30 C43,19 51,11 61,7 C59,15 53,25 43,34 Z" fill="#a87b50" stroke="#6b4c33" stroke-width="1.6" stroke-linejoin="round"/>
            </g>
            <!-- 头顶积雪：扁而贴头的雪帽 + 淡蓝灰下沿阴影（读得出是雪） -->
            <g class="bloom-sparrow__snow">
              <path d="M17.6,11.2 C18.4,8.4 21.2,6.4 24.6,5.8 C26.2,4.2 29.6,3.8 32,5.2 C34.4,5.8 36.2,7.6 37,10.4 C33,8.9 28.4,8.6 24.2,9.3 C21.4,9.8 19.2,10.6 17.6,11.2 Z" fill="#ffffff" opacity=".97"/>
              <path d="M19.2,10.9 C23.2,9.5 29,9.3 35.6,10.9" fill="none" stroke="#c7d7e6" stroke-width="1.7" stroke-linecap="round" opacity=".95"/>
            </g>
          </svg>
        </span>`;
    return { el: b, prop: null };
  }
  return null;
}

/* ── 余温痕迹（DOM，不画进 Canvas）：只保留最近 1 条、约 24h、被下一位替换 ── */

function warmthKeyOf(w) {
  return w ? `${w.kind}|${w.by}|${w.at}` : '';
}

function buildWarmthEl(w) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `bloom-warmth bloom-warmth--${w.kind}`;
  btn.dataset.warmth = w.kind;
  btn.setAttribute('aria-label', visitorWarmthAria(w.kind));
  if (w.kind === 'butterfly') {
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" xmlns="${NS}" aria-hidden="true">
      <path d="M12 21 C5.5 16 3 10.5 6.8 6.6 C9.6 4 12 7 12 9 C12 7 14.4 4 17.2 6.6 C21 10.5 18.5 16 12 21 Z" fill="#f7b7cd" stroke="#c9708f" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M12 9 C12 13 12 17 12 20" fill="none" stroke="#d98aa3" stroke-width="0.9" stroke-linecap="round" opacity=".7"/>
    </svg>`;
  } else if (w.kind === 'firefly') {
    btn.innerHTML = '<span class="bloom-warmth__glow" aria-hidden="true"></span>';
  } else if (w.kind === 'sparrow') {
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" xmlns="${NS}" aria-hidden="true">
      <path d="M19 4 C12 5 6.5 10 5 19 C10 17 12 14 13 11 C14 14 17 15 20 13 C18 11 18 7 19 4 Z" fill="#f7ead3" stroke="#8d6542" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="M19 4 C15 8 11 12 6 18" fill="none" stroke="#b08a63" stroke-width="0.9" stroke-linecap="round"/>
    </svg>`;
  }
  return btn;
}

function syncWarmth(s) {
  if (!s || !s.ui || !s.ui.warmthLayer || !s.warmth) return;
  // 暂时关闭（待恢复，2026-12-27 业主决定）：余温交互/图标仅测试渠道 + 测试环境保留调试，
  // 生产渠道/生产环境不创建余温 DOM、不弹余温轻提示、不可点击（代码保留，取消本行即可恢复）。
  if (!(isTestChannel() && isTestEnv())) return;
  const v = visitorFromSnap();
  // 24h 窗口由服务端 bloom_get_state 按 now() 过滤（warmth 为 null 即已淡去或被下一位替换）
  const w = v ? visitorWarmthOf(v) : null;
  const key = warmthKeyOf(w);
  if (key !== s.warmth.key) {
    if (s.warmth.el && s.warmth.el.parentNode) s.warmth.el.parentNode.removeChild(s.warmth.el);
    s.warmth.el = null;
    s.warmth.key = key;
    if (w) {
      const el = buildWarmthEl(w);
      // 进场一次轻 halo（0.95s，仅动效开启时由 CSS 播放；fill both 结束后保持透明，类无需移除）
      el.classList.add('is-arrive');
      s.ui.warmthLayer.appendChild(el);
      s.warmth.el = el;
    }
  }
  // 对方进房 / 同框看到余温：每次进花房对同一条余温只轻提示一次（不重复提示）
  if (w && s.warmth.hintedKey !== key) {
    s.warmth.hintedKey = key;
    showBloomHint(visitorReleaseHint(w.kind, actorInfo(w.by).name));
  }
}

/* ── 访客生命周期（唯一决策者）：快照 + 时段 → 出现 / 退场 / 静默移除 ── */

function visitorFromSnap() {
  return snap && snap.visitor && typeof snap.visitor === 'object' ? snap.visitor : null;
}

function clearVisitorDom(s) {
  if (!s || !s.visitor) return;
  if (s.visitor.prop && s.visitor.prop.parentNode) s.visitor.prop.parentNode.removeChild(s.visitor.prop);
  s.visitor.prop = null;
  s.visitor.el = null;
  s.visitor.kind = '';
  s.visitor.phase = 'idle';
  s.visitor.leaveKind = '';
}

function createVisitor(s, kind, eff) {
  const host = s && s.ui && s.ui.eggs;
  if (!host) return;
  const built = buildVisitorEl(kind, eff, s);
  if (!built) return;
  if (built.prop) host.appendChild(built.prop);
  host.appendChild(built.el);
  s.visitor.kind = kind;
  s.visitor.el = built.el;
  s.visitor.prop = built.prop || null;
  s.visitor.phase = 'idle';
  s.visitor.leaveKind = '';
  const ctx = makeVisitorCtx(s);
  visitorFxCall('appear', built.el, kind, ctx);
  if (!s.motion) visitorFxCall('paintStatic', built.el, kind, ctx);
}

function removeVisitorNow(s, kind) {
  if (!s || !s.visitor) return;
  const el = s.visitor.el;
  const k = kind || s.visitor.kind || '';
  if (el) visitorFxCall('forceRemove', el, k, makeVisitorCtx(s));
  clearVisitorDom(s);
}

/**
 * 播放访客离场（本端点击 / 远端先手放走共用）。
 * 动画由 visitorFx 适配器表现，结束后才移除 DOM 并重新按快照对账；
 * opts.local=true 表示本端发起放走：动画期间立刻锁点击，等放走回执确认前不重建。
 */
function startVisitorLeave(s, kind, opts) {
  if (!s || !s.visitor || !s.visitor.el || s.visitor.phase === 'leaving') return;
  const o = opts || {};
  const el = s.visitor.el;
  const v = visitorFromSnap();
  s.visitor.phase = 'leaving';
  s.visitor.leaveKind = kind;
  if (o.local) {
    s.visitor.localReleased = true;
    s.visitor.localKind = kind;
    s.visitor.localDay = v && v.day ? v.day : null;
  }
  el.classList.add('is-leaving');
  el.setAttribute('aria-disabled', 'true');
  const ctx = makeVisitorCtx(s);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    if (stage !== s || s.closing) return;
    // 放走请求可能先失败并已回滚（移除旧节点、按快照重建了新访客）：
    // 这次退场的收尾定时器迟到时必须无操作，否则会清掉/误删重建后的新访客。
    if (s.visitor.el !== el || s.visitor.phase !== 'leaving') return;
    visitorFxCall('forceRemove', el, kind, ctx);
    clearVisitorDom(s);
    applyVisitorState(s, effectiveScene());
  };
  visitorFxCall('playLeave', el, kind, finish, ctx);
}

function applyVisitorState(s, eff) {
  if (!s || !s.el || !s.visitor) return;
  const scene = eff || effectiveScene();
  const v = visitorFromSnap();
  // 枯枝是场景元素（不随访客早退分支跳过）；氛围萤火虫签名含真访客在场，这里同步让位/恢复
  syncSparrowBranch(s, scene);
  buildAmbientFireflies(s, scene);
  const desired = visitorTodayKind(v, scene);
  const st = s.visitor;
  st.desired = desired;
  if (st.phase === 'leaving') {
    syncWarmth(s);
    return;
  }
  if (st.localReleased) {
    // 等放走回执期间：旧快照/Realtime 回声里的同一只访客不得重建（不自动重生）
    const same = v && v.present === true && v.kind === st.localKind && v.day === st.localDay;
    if (same) {
      syncWarmth(s);
      return;
    }
    st.localReleased = false;
    st.localKind = '';
    st.localDay = null;
  }
  if (st.kind && !desired) {
    // 远端先手放走：present=false 且带 releasedBy → 两人同框一起看它飞走；
    // 时段结束 / 切场景 / 跨自然日 / 今日无访客 → 静默移除（不留痕、不提示错过）
    const released = v && v.present === false && v.kind === st.kind && !!v.releasedBy && visitorIsToday(v);
    if (released) startVisitorLeave(s, st.kind, {});
    else removeVisitorNow(s, st.kind);
    syncWarmth(s);
    return;
  }
  if (!st.kind && desired) {
    createVisitor(s, desired, scene);
    syncWarmth(s);
    return;
  }
  if (st.kind && desired && st.kind !== desired) {
    removeVisitorNow(s, st.kind);
    createVisitor(s, desired, scene);
    syncWarmth(s);
    return;
  }
  syncWarmth(s);
}

function rollbackVisitorRelease(s, kind) {
  if (!s || !s.visitor) return;
  s.visitor.localReleased = false;
  s.visitor.localKind = '';
  s.visitor.localDay = null;
  if (s.visitor.phase === 'leaving' && s.visitor.el) {
    // 请求失败：取消本地退场，按服务端快照恢复（这是回滚未成功的放走，不是“重生”）
    removeVisitorNow(s, kind);
  }
  applyVisitorState(s, effectiveScene());
}

function releaseVisitorOnServer(s, kind) {
  db.bloomReleaseVisitor()
    .then((data) => {
      if (!s || stage !== s) {
        // 舞台已关闭（或已重开为新 stage）：仍用权威快照对账，避免旧快照在重开时
        // 短暂重建刚被放走的访客 / 再次播放离场动画。
        if (data && typeof data === 'object'
            && (data.ok || data.reason === 'already_released' || data.reason === 'no_visitor')) {
          applySnapshot(data);
        }
        return;
      }
      if (!data || typeof data !== 'object') {
        rollbackVisitorRelease(s, kind);
        showBloomHint('没放走成功，再试一次吧');
        return;
      }
      if (data.ok) {
        applySnapshot(data);
        return;
      }
      // already_released：对方先手 / 另一标签页已放走；no_visitor：跨天或已重置
      // 一律以服务端权威快照为准：余温与轻提示由 syncWarmth 统一去重
      if (data.reason === 'already_released' || data.reason === 'no_visitor') {
        s.visitor.localReleased = false;
        s.visitor.localKind = '';
        s.visitor.localDay = null;
        applySnapshot(data);
        applyVisitorState(s, effectiveScene());
        return;
      }
      rollbackVisitorRelease(s, kind);
    })
    .catch((e) => {
      console.warn('[bloom] 放走访客失败（已忽略）:', e && e.message);
      if (stage === s) {
        rollbackVisitorRelease(s, kind);
        showBloomHint('没放走成功，再试一次吧');
      }
    });
}

function onWarmthClick(e) {
  const s = stage;
  if (!s || !s.warmth || !s.warmth.el) return;
  const el = e.target && e.target.closest ? e.target.closest('.bloom-warmth') : null;
  if (!el || el !== s.warmth.el) return;
  const v = visitorFromSnap();
  const w = v ? visitorWarmthOf(v) : null;
  if (!w) return;
  trackEggClick(s, 'warmth');
  el.classList.remove('is-pop');
  void el.offsetWidth;
  el.classList.add('is-pop');
  stageTimeout(s, () => el.classList.remove('is-pop'), 700);
  showBloomHint(visitorWarmthLine(w.kind, actorInfo(w.by).name));
}

function applyScene(s, force = false) {
  if (!s || !s.el) return;
  const eff = effectiveScene();
  const sig = `${eff.time}|${eff.season}`;
  s.el.dataset.time = eff.time;
  s.el.dataset.season = eff.season;
  if (sig !== s.sceneSig || force) {
    s.sceneSig = sig;
    buildParticles(s, eff);
    s.ambientSig = '';
  }
  // 枯枝场景元素无条件同步（跨自然日 00:00 由 sceneTick ≤60s 收掉）；氛围光点签名含真访客在场
  syncSparrowBranch(s, eff);
  buildAmbientFireflies(s, eff);
  applyVisitorState(s, eff);
}

/** 停留期间每 60s 按真实时间刷新时段/季节（递归 setTimeout，不用 setInterval） */
function scheduleSceneTick(s) {
  if (!s) return;
  s.sceneTimer = stageTimeout(s, () => {
    s.sceneTimer = 0;
    if (!stage || stage !== s) return;
    applyScene(s, false);
    scheduleSceneTick(s);
  }, 60000);
}

/* 2026-12-27 坠落物可见性：雪浮粒样式回 #250 原版（见 style.css `.bloom-float--snow`）。
 * 暂时注释（待恢复，2026-12-27 业主决定）：放走访客暂不掉落花瓣/羽毛浮粒——下方常量与
 * playLeave 内对应 spawnFloats 调用已注释，恢复时取消注释即可（CSS 修饰类与 spawnFloats
 * 的 petal/feather 分支保留）。 */
// const BFLY_FLOAT_OPTS = { dur: 1.45, jx: 22, jy: 16, fxMin: -42, fxMax: 42, fyMin: 34, fyMax: 78 };
// const SPARROW_FEATHER_OPTS = { jx: 10, jy: 8, fxMin: -18, fxMax: 18, fyMin: 30, fyMax: 56 };

function spawnFloats(s, x, y, type, n, opts) {
  if (!s || !s.motion) return;
  const host = s.ui && s.ui.floats;
  if (!host) return;
  const o = opts || {};
  const spreadX = o.jx != null ? o.jx : 16;
  const spreadY = o.jy != null ? o.jy : 12;
  const fxMin = o.fxMin != null ? o.fxMin : -34;
  const fxMax = o.fxMax != null ? o.fxMax : 34;
  const fyMin = o.fyMin != null ? o.fyMin : 34;
  const fyMax = o.fyMax != null ? o.fyMax : 68;
  for (let i = 0; i < n; i++) {
    const el = document.createElement('span');
    el.className = `bloom-float bloom-float--${type}`;
    el.dataset.float = type;
    el.setAttribute('aria-hidden', 'true');
    const jx = (Math.random() * 2 - 1) * spreadX;
    const jy = (Math.random() * 2 - 1) * spreadY;
    el.style.left = `${(x + jx).toFixed(1)}px`;
    el.style.top = `${(y + jy).toFixed(1)}px`;
    const fx = (fxMin + Math.random() * (fxMax - fxMin)).toFixed(0);
    const fy = (fyMin + Math.random() * (fyMax - fyMin)).toFixed(0);
    const rot = (100 + Math.random() * 220).toFixed(0);
    let dur = o.dur != null ? o.dur + (Math.random() * 2 - 1) * 0.06 : 0.95 + Math.random() * 0.4;
    const delay = (Math.random() * 0.12).toFixed(2);
    if (type === 'leaf') {
      el.style.width = '11px'; el.style.height = '7px';
      el.style.borderRadius = '0 72% 0 72%';
      el.style.background = 'linear-gradient(135deg, #d6ecc0, #8fbf78)';
    } else if (type === 'gold') {
      el.style.width = '6px'; el.style.height = '6px';
      el.style.borderRadius = '50%';
      el.style.background = 'radial-gradient(circle, #fff6cf, #efc463)';
      el.style.boxShadow = '0 0 6px 1px rgba(240, 200, 105, 0.7)';
      if (o.dur == null) dur = 1.35;
    } else if (type === 'snow') {
      if (o.dur == null) dur = 1.15;
    } else if (type === 'feather') {
      if (o.dur == null) dur = 1.35;
    } else if (type === 'petal') {
      el.style.background = 'linear-gradient(135deg, #fde4eb, #e97fa9)';
    } else {
      el.style.width = '6px'; el.style.height = '6px';
      el.style.borderRadius = '50%';
      el.style.background = 'radial-gradient(circle at 35% 35%, #fff4d6, #dfb463)';
    }
    el.style.setProperty('--fx', `${fx}px`);
    el.style.setProperty('--fy', `${fy}px`);
    el.style.setProperty('--rot', `${rot}deg`);
    el.style.setProperty('--fd', `${dur.toFixed(2)}s`);
    el.style.setProperty('--fdelay', `${delay}s`);
    host.appendChild(el);
    stageTimeout(s, () => el.remove(), Math.ceil((dur + Number(delay)) * 1000) + 180 + i * 30);
  }
}

/** 取消寒雀入场落枝相关定时器并移除枯枝 .is-landing（入场中点击 / 强制移除 / 关舞台） */
function cancelSparrowEntryFx(s) {
  if (!s) return;
  if (s.sparrowEntryTimers && s.sparrowEntryTimers.length) {
    s.sparrowEntryTimers.forEach((id) => {
      clearTimeout(id);
      if (s.timers) s.timers.delete(id);
    });
  }
  s.sparrowEntryTimers = [];
  const branch = (s.branch && s.branch.el)
    || (s.ui && s.ui.eggs ? s.ui.eggs.querySelector('.bloom-egg-prop--branch') : null);
  if (branch) branch.classList.remove('is-landing');
}

/* ───────────────────────── Canvas 访客动效适配器 ─────────────────────────
 * 把玩法层的访客生命周期（appear / playLeave / forceRemove / paintStatic）委托给
 * public/js/bloom-canvas-fx.js：蝴蝶与寒雀画进常驻 Canvas，萤火虫保持 DOM + CSS 光点。
 * 适配器只做表现：不创建访客节点、不决定出现或移除、不自动重生；onDone 恰好调用一次。 */
function makeCanvasVisitorFx(s) {
  const fx = s.fx;
  return {
    appear(el, kind, ctx) {
      if (!el || !fx) return;
      if (kind === 'butterfly') {
        fx.butterflyAppear(el);
      } else if (kind === 'firefly') {
        // 真访客独立落点（花头附近）+ 入场绕花半圈；不与氛围光点共用落点池
        const dur = Number(el.dataset ? el.dataset.entryDur : 1.4);
        const spot = { wx: 9, wy: 5.5, dur: 8.5, delay: -0.8, entryDur: Number.isFinite(dur) ? dur : 1.4 };
        fx.fireflyAdd(el, spot, 0, 'visitor');
      } else if (kind === 'sparrow') {
        fx.sparrowAppear(el);
        const motion = !!(ctx && ctx.motion);
        if (motion) {
          // 画外飞入（约 2s，Canvas 渲染）：落枝瞬间（约 1.72s）枯枝晃一下 + 飘 3 粒雪（独立类 is-landing，
          // 不混入 .is-shake；620ms 后移除）；入场中点击/移除时由 cancelSparrowEntryFx 取消
          cancelSparrowEntryFx(s);
          let landTimer = 0;
          landTimer = stageTimeout(s, () => {
            s.sparrowEntryTimers = (s.sparrowEntryTimers || []).filter((id) => id !== landTimer);
            if (stage !== s || s.closing) return;
            if (!s.visitor || s.visitor.kind !== 'sparrow' || s.visitor.el !== el) return;
            if (s.visitor.phase === 'leaving' || s.visitor.localReleased) return;
            const branch = (s.branch && s.branch.el)
              || (s.ui && s.ui.eggs ? s.ui.eggs.querySelector('.bloom-egg-prop--branch') : null);
            if (!branch || !branch.parentNode) return;
            branch.classList.remove('is-landing');
            void branch.offsetWidth;
            branch.classList.add('is-landing');
            const sr = s.el.getBoundingClientRect();
            const br = branch.getBoundingClientRect();
            if (br.width > 2 && br.height > 2) {
              const bx = br.left - sr.left;
              const by = br.top - sr.top;
              spawnFloats(s, bx + br.width * (142 / 174), by + br.height * (20 / 66), 'snow', 2, { jx: 4, jy: 2, fxMin: -5, fxMax: 2, fyMin: 14, fyMax: 24, dur: 0.95 });
              spawnFloats(s, bx + br.width * (78 / 174), by + br.height * (36 / 66), 'snow', 1, { jx: 4, jy: 2, fxMin: -4, fxMax: 2, fyMin: 14, fyMax: 24, dur: 0.95 });
            }
            let clearTimer = 0;
            clearTimer = stageTimeout(s, () => {
              s.sparrowEntryTimers = (s.sparrowEntryTimers || []).filter((id) => id !== clearTimer);
              if (branch.parentNode) branch.classList.remove('is-landing');
            }, 620);
            (s.sparrowEntryTimers || (s.sparrowEntryTimers = [])).push(clearTimer);
          }, SPARROW_ENTRY_LAND_MS);
          (s.sparrowEntryTimers || (s.sparrowEntryTimers = [])).push(landTimer);
        }
      }
    },
    playLeave(el, kind, onDone, ctx) {
      const motion = !!(ctx && ctx.motion);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (typeof onDone === 'function') onDone();
      };
      if (!el || !fx || !motion) { finish(); return; }
      const sr = s.el.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2 - sr.left;
      const cy = r.top + r.height / 2 - sr.top;
      if (kind === 'butterfly') {
        el.classList.add('is-fly');
        // 暂时注释（待恢复，2026-12-27 业主决定）：放走蝴蝶不再掉花瓣浮粒
        // spawnFloats(s, cx, cy, 'petal', 6, BFLY_FLOAT_OPTS);
        if (!fx.butterflyLeave(el, finish)) {
          fx.eggForceGone(el);
          finish();
        }
        return;
      }
      if (kind === 'firefly') {
        // 点击起爆：从当前漂移偏移 --fx-x/--fx-y 亮起（不瞬移回基点），随后 620ms 收尾
        const off = fx.fireflyBurst(el);
        el.classList.remove('is-burst');
        void el.offsetWidth;
        el.classList.add('is-burst');
        spawnFloats(s, cx + off.dx, cy + off.dy, 'gold', 4);
        stageTimeout(s, finish, 620);
        return;
      }
      if (kind === 'sparrow') {
        cancelSparrowEntryFx(s);
        const spDbg = typeof fx.debug === 'function' ? (fx.debug().sparrow || null) : null;
        const midEntry = !!(spDbg && spDbg.entering);
        el.classList.add('is-canvas-fly');
        if (!midEntry) {
          const branch = s.ui && s.ui.eggs ? s.ui.eggs.querySelector('.bloom-egg-prop--branch') : null;
          if (branch) {
            branch.classList.remove('is-shake');
            void branch.offsetWidth;
            branch.classList.add('is-shake');
          }
          // 头顶雪帽被抖散：3 粒从头顶位置竖直下落（略偏左）；鸟身下方的雪粒减到 2 粒
          const headX = r.left - sr.left + r.width * (27.5 / 64);
          const headY = r.top - sr.top + r.height * (7.5 / 58);
          spawnFloats(s, headX, headY, 'snow', 3, { jx: 4, jy: 2, fxMin: -9, fxMax: -1, fyMin: 20, fyMax: 30, dur: 1.05 });
          spawnFloats(s, cx - 4, cy + 24, 'snow', 2);
          spawnFloats(s, cx, cy - 4, 'gold', 2);
          // 暂时注释（待恢复，2026-12-27 业主决定）：放走寒雀不再掉羽毛浮粒
          // spawnFloats(s, cx + 2, cy - 2, 'feather', 3, SPARROW_FEATHER_OPTS);
          // 枯枝两团积雪被震落：4 粒从枝上雪团位置下落（枝从右缘伸出，略偏左）
          if (branch) {
            const br = branch.getBoundingClientRect();
            const bx = br.left - sr.left;
            const by = br.top - sr.top;
            spawnFloats(s, bx + br.width * (142 / 174), by + br.height * (20 / 66), 'snow', 2, { jx: 5, jy: 2, fxMin: -7, fxMax: 1, fyMin: 22, fyMax: 34, dur: 1.1 });
            spawnFloats(s, bx + br.width * (78 / 174), by + br.height * (36 / 66), 'snow', 2, { jx: 5, jy: 2, fxMin: -6, fxMax: 2, fyMin: 22, fyMax: 34, dur: 1.1 });
          }
        }
        // 待机轻晃 / 尾羽 / 眨眼 / 入场与点击起飞共用常驻 sparrowCanvas 同一渲染器（无切换跳变；
        // 入场中点击由 Canvas 从当前姿态无缝转入飞走，落枝浮粒与枯枝晃动不再补播）
        if (!fx.sparrowLeave(el, finish)) finish();
        // 兜底：标签页切后台 rAF 暂停时也按时收尾
        stageTimeout(s, finish, SPARROW_FLY_MS + 80);
        return;
      }
      finish();
    },
    forceRemove(el, kind, ctx) {
      // 枯枝是场景元素（由 syncSparrowBranch 派生）：只移鸟，不删枝
      if (fx) {
        if (kind === 'butterfly') fx.eggForceGone(el);
        else if (kind === 'firefly') fx.fireflyRemove(el);
        else if (kind === 'sparrow') {
          cancelSparrowEntryFx(s);
          fx.sparrowForceRemove();
        }
      }
      if (el && el.parentNode) el.parentNode.removeChild(el);
    },
    paintStatic(el, kind, ctx) {
      if (!el || !fx) return;
      el.classList.remove('is-fly', 'is-burst', 'is-canvas-fly', 'is-gone');
      if (kind === 'sparrow') {
        cancelSparrowEntryFx(s);
        fx.sparrowPaintStatic();
      } else if (kind === 'butterfly') fx.paintEggsStatic();
    },
  };
}

function onStarClick(e) {
  const s = stage;
  if (!s) return;
  const star = e.target && e.target.closest ? e.target.closest('.bloom-star') : null;
  if (!star) return;
  const eff = effectiveScene();
  if (eff.time !== 'night') return;
  trackEggClick(s, 'star');
  star.classList.remove('is-pop');
  void star.offsetWidth;
  star.classList.add('is-pop');
  stageTimeout(s, () => star.classList.remove('is-pop'), 750);
  const sr = s.el.getBoundingClientRect();
  const r = star.getBoundingClientRect();
  spawnFloats(s, r.left + r.width / 2 - sr.left, r.top + r.height / 2 - sr.top, 'gold', 3);
  showBloomHint(pickEggLine(s, 'star'));
}

function onEggClick(e) {
  const s = stage;
  if (!s || !s.visitor) return;
  const egg = e.target && e.target.closest ? e.target.closest('.bloom-egg') : null;
  if (!egg) return;
  const kind = egg.dataset.egg;
  if (!VISITOR_KINDS.includes(kind)) return;
  // 只认快照里当前在场的这只真访客（氛围光点不可点、不计次；旧节点/已放走一律忽略）
  if (s.visitor.kind !== kind || s.visitor.el !== egg) return;
  if (s.visitor.phase === 'leaving' || s.visitor.localReleased) return;
  if (egg.classList.contains('is-gone')) return;
  const v = visitorFromSnap();
  if (!v || v.present !== true || v.kind !== kind) return;
  trackEggClick(s, kind);
  showBloomHint(pickEggLine(s, kind));
  // 先点先得：本地乐观退场 + 服务端原子占用并行；回执以快照为准（见 releaseVisitorOnServer）
  startVisitorLeave(s, kind, { local: true });
  releaseVisitorOnServer(s, kind);
}

/* ───────────────────────── 花礼（送花面板 / 收花卡 / 心意图标） ───────────────────────── */

let giftSheetEl = null;
let giftSheetUI = null;
let giftSheet = null; // { speciesId, busy } | null
let giftRevealEl = null;
let giftReveal = null; // { gift, busy } | null

function giftReady() {
  return !!(snap && snap.gift && typeof snap.gift === 'object');
}

/** 最近一次已收花礼（花谱卡「X 送的」小标，按品种取最新） */
function giftReceivedFor(species) {
  const g = snap && snap.gift;
  const list = g && Array.isArray(g.received) ? g.received : [];
  const pid = partnerId();
  for (const item of list) {
    if (!item || item.species !== species) continue;
    if (pid && item.senderId && String(item.senderId) !== String(pid)) continue;
    return item;
  }
  return null;
}

/** 送花拦截原因码（固定枚举，用于埋点 reason 维度；ok 表示可送） */
function giftBlockCode(speciesId) {
  if (!SPECIES[speciesId] || !giftReady()) return 'unavailable';
  const row = Array.isArray(snap.book) ? snap.book.find((r) => r.species === speciesId) : null;
  if (!row || (row.status || 'waiting') !== 'bloomed') return 'not_bloomed';
  const g = snap.gift;
  if (g.sentToday) return 'daily_limit';
  if (g.outgoingUnopened) return 'unopened';
  if (!partnerId()) return 'no_partner';
  return 'ok';
}

/** 送花拦截原因（与迁移 SQL 校验同序；返回空串表示可送） */
function giftBlockReason(speciesId) {
  switch (giftBlockCode(speciesId)) {
    case 'unavailable': return SPECIES[speciesId] ? '现在送不了' : '没有这朵花';
    case 'not_bloomed': return '这朵花还没盛开呢';
    case 'daily_limit': return `${myName()}今天已经送过一朵啦，明天再来`;
    case 'unopened': return 'ta 还有一朵没拆，等 ta 拆开这朵再送吧';
    case 'no_partner': return '现在送不了';
    default: return '';
  }
}

function giftReasonText(reason, speciesId) {
  switch (reason) {
    case 'invalid_species': return '没有这朵花';
    case 'not_bloomed': return '这朵花还没盛开呢';
    case 'daily_limit': return `${myName()}今天已经送过一朵啦，明天再来`;
    case 'recipient_has_unopened': return 'ta 还有一朵没拆，等 ta 拆开这朵再送吧';
    case 'invalid_recipient': return '现在送不了';
    default: return giftBlockReason(speciesId) || '现在送不了';
  }
}

function refreshGiftBell() {
  const inc = snap && snap.gift && snap.gift.incoming;
  if (!inc || !inc.id || !inc.species) {
    setGiftBell(null);
    return;
  }
  const sp = SPECIES[inc.species] || SPECIES.rose;
  setGiftBell({
    senderName: actorInfo(inc.senderId).name,
    speciesName: sp.name,
    onOpen: () => openGiftReveal(inc),
  });
}

function ensureGiftSheet() {
  if (giftSheetEl) return giftSheetEl;
  const el = document.createElement('div');
  el.className = 'bloom-sheet';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', '送一朵花');
  el.innerHTML = `
    <div class="bloom-sheet__card">
      <div class="bloom-sheet__grab" aria-hidden="true"></div>
      <div class="bloom-sheet__title">送 ta 一朵</div>
      <div class="bloom-sheet__flower">
        <div class="bloom-book__art bloom-book__art--bloom" data-role="sheetArt" aria-hidden="true"></div>
        <div>
          <div class="bloom-sheet__flower-name" data-role="sheetName"></div>
          <div class="bloom-sheet__flower-lang" data-role="sheetLang"></div>
        </div>
      </div>
      <div class="bloom-sheet__quota" data-role="sheetQuota"></div>
      <div class="bloom-sheet__notice" data-role="sheetNotice" hidden></div>
      <div class="bloom-sheet__btns">
        <button class="bloom-pill bloom-pill--ghost" type="button" data-act="sheet-cancel">再想想</button>
        <button class="bloom-pill" type="button" data-act="sheet-send" data-role="sheetSend">送出去</button>
      </div>
    </div>`;
  el.addEventListener('click', (e) => {
    if (e.target === el) { closeGiftSheet(); return; }
    const btn = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!btn) return;
    if (btn.dataset.act === 'sheet-cancel') closeGiftSheet();
    else if (btn.dataset.act === 'sheet-send') submitGiftSheet();
  });
  document.body.appendChild(el);
  giftSheetEl = el;
  giftSheetUI = {
    art: el.querySelector('[data-role="sheetArt"]'),
    name: el.querySelector('[data-role="sheetName"]'),
    lang: el.querySelector('[data-role="sheetLang"]'),
    quota: el.querySelector('[data-role="sheetQuota"]'),
    notice: el.querySelector('[data-role="sheetNotice"]'),
    send: el.querySelector('[data-role="sheetSend"]'),
    cancel: el.querySelector('[data-act="sheet-cancel"]'),
  };
  return el;
}

function paintGiftSheetState() {
  if (!giftSheetEl || !giftSheet || !giftSheetUI) return;
  const speciesId = giftSheet.speciesId;
  const sp = SPECIES[speciesId] || SPECIES.rose;
  const reason = giftBlockReason(speciesId);
  if (giftSheetUI.art) giftSheetUI.art.innerHTML = sp.stages.bloom.svg;
  if (giftSheetUI.name) giftSheetUI.name.textContent = sp.name;
  if (giftSheetUI.lang) giftSheetUI.lang.textContent = `花语 · ${sp.language}`;
  if (giftSheetUI.notice) {
    if (reason) {
      giftSheetUI.notice.hidden = false;
      giftSheetUI.notice.textContent = reason;
    } else {
      giftSheetUI.notice.hidden = true;
      giftSheetUI.notice.textContent = '';
    }
  }
  if (giftSheetUI.quota) giftSheetUI.quota.textContent = reason ? '现在送不了' : '今天还可送 1 朵';
  if (giftSheetUI.send) giftSheetUI.send.disabled = !!reason || !!giftSheet.busy;
}

function openGiftSheet(speciesId, via = 'showcase') {
  const sp = SPECIES[speciesId];
  if (!sp) return;
  ensureGiftSheet();
  giftSheet = { speciesId, busy: false, via: via === 'gift_reveal' ? 'gift_reveal' : 'showcase' };
  giftSheetEl.classList.toggle('bloom-motion', motionAllowed());
  paintGiftSheetState();
  giftSheetEl.hidden = false;
  giftSheetEl.classList.remove('bloom-sheet--show');
  void giftSheetEl.offsetWidth;
  giftSheetEl.classList.add('bloom-sheet--show');
  track('bloom_gift_sheet_opened', { species: speciesId, via: giftSheet.via, reason: giftBlockCode(speciesId) });
  if (giftSheetUI && giftSheetUI.cancel) {
    try { giftSheetUI.cancel.focus({ preventScroll: true }); } catch (_e) { /* ignore */ }
  }
}

function closeGiftSheet() {
  if (!giftSheetEl || giftSheetEl.hidden) {
    giftSheet = null;
    return;
  }
  giftSheetEl.classList.remove('bloom-sheet--show');
  giftSheetEl.hidden = true;
  giftSheet = null;
}

async function submitGiftSheet() {
  if (!giftSheet || giftSheet.busy) return;
  const speciesId = giftSheet.speciesId;
  const via = giftSheet.via === 'gift_reveal' ? 'gift_reveal' : 'showcase';
  const reason = giftBlockReason(speciesId);
  if (reason) {
    paintGiftSheetState();
    return;
  }
  const recipient = partnerId();
  if (!recipient) {
    paintGiftSheetState();
    return;
  }
  const sendEl = giftSheetUI && giftSheetUI.send;
  let fromPoint = null;
  if (sendEl && sendEl.getBoundingClientRect) {
    const r = sendEl.getBoundingClientRect();
    if (r.width || r.height) fromPoint = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  const wasInRoom = !!stage;
  giftSheet.busy = true;
  paintGiftSheetState();
  let data = null;
  try {
    data = await db.bloomSendGift(speciesId, recipient);
  } catch (e) {
    console.warn('[bloom] 送花失败（已忽略）:', e && e.message);
    data = null;
  }
  if (giftSheet && giftSheet.speciesId === speciesId) giftSheet.busy = false;
  if (!data) {
    // 网络异常：保留面板允许重试
    if (giftSheetUI && giftSheetUI.notice) {
      giftSheetUI.notice.hidden = false;
      giftSheetUI.notice.textContent = '现在送不了';
    }
    if (giftSheetUI && giftSheetUI.send) giftSheetUI.send.disabled = false;
    if (giftSheetUI && giftSheetUI.quota) giftSheetUI.quota.textContent = '今天还可送 1 朵';
    return;
  }
  if (!data.ok) {
    applySnapshot(data);
    if (!giftSheet || giftSheet.speciesId !== speciesId) return;
    const text = giftReasonText(data.reason, speciesId);
    if (giftSheetUI && giftSheetUI.notice) {
      giftSheetUI.notice.hidden = false;
      giftSheetUI.notice.textContent = text;
    }
    if (giftSheetUI && giftSheetUI.quota) giftSheetUI.quota.textContent = '现在送不了';
    if (giftSheetUI && giftSheetUI.send) giftSheetUI.send.disabled = true;
    return;
  }
  applySnapshot(data);
  closeGiftSheet();
  track('bloom_gift_sent', { species: speciesId, via });
  if (giftReveal) hideGiftReveal();
  // 花房（赏花）里送出：自动关闭花房回首页，再让小花飞向顶栏桃心
  if (wasInRoom) closeBloomStage();
  flyToHeart(sendEl, { kind: 'flower', fromPoint, motion: motionAllowed() });
}

/** 赏花大图 / 收花卡静态盛开图（240×250 画布终态） */
function makeBigArt(sp, haloOpacity = 0.85) {
  const art = buildShowcaseArt(sp);
  art.halo.setAttribute('opacity', String(haloOpacity));
  art.draw({
    g: 1, n: NUTRIENT_MAX, t: 0, amp: 0, open: 1, budScale: 1, headScale: 1,
    late: 1, tension: 1, coreFull: 1, glow: 1, lx: 0, lum: 0.5, sp: 0, G: 1,
  });
  return art;
}

function ensureGiftReveal() {
  if (giftRevealEl) return giftRevealEl;
  const el = document.createElement('div');
  el.className = 'bloom-gift';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', '收到一朵花');
  el.innerHTML = '<div class="bloom-gift__card" data-role="giftCard"></div>';
  el.addEventListener('click', (e) => {
    if (e.target === el) { hideGiftReveal(); return; }
    const btn = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!btn) return;
    const cur = giftReveal;
    if (!cur) { hideGiftReveal(); return; }
    if (btn.dataset.act === 'gift-accept') onGiftAcceptClick(btn, cur);
    else if (btn.dataset.act === 'gift-again') onGiftAgainClick(btn, cur);
  });
  document.body.appendChild(el);
  giftRevealEl = el;
  return el;
}

function openGiftReveal(gift) {
  if (!gift || !gift.id) return;
  const sp = SPECIES[gift.species] || SPECIES.rose;
  const from = actorInfo(gift.senderId);
  ensureGiftReveal();
  giftRevealEl.classList.toggle('bloom-motion', motionAllowed());
  const card = giftRevealEl.querySelector('[data-role="giftCard"]');
  card.innerHTML = `
    <svg class="bloom-gift__bow" viewBox="0 0 46 34" xmlns="${NS}" aria-hidden="true">
      <path d="M23 17 C15 5 4 6 5 15 C6 22 16 21 23 18 Z" fill="#f3a3bd" stroke="#b9547a" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M23 17 C31 5 42 6 41 15 C40 22 30 21 23 18 Z" fill="#f3a3bd" stroke="#b9547a" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M20 20 L13 32 M26 20 L33 32" stroke="#b9547a" stroke-width="2" stroke-linecap="round"/>
      <circle cx="23" cy="17.5" r="4" fill="#f7c3d4" stroke="#b9547a" stroke-width="1.6"/>
    </svg>
    <div class="bloom-gift__eyebrow"><b style="--who-c:${from.color}">${escapeHtml(from.name)}</b> 送你一朵</div>
    <div class="bloom-gift__art" data-role="giftArt" aria-hidden="true"></div>
    <div class="bloom-gift__name">${escapeHtml(sp.name)}</div>
    <div class="bloom-gift__lang">花语 · ${escapeHtml(sp.language)}</div>
    <div class="bloom-gift__date">${escapeHtml(fmtDate(gift.createdAt))} · 来自 ${escapeHtml(from.name)} 的心意</div>
    <button class="bloom-gift__accept" type="button" data-act="gift-accept">收 下</button>
    <button class="bloom-gift__again" type="button" data-act="gift-again">也送 ta 一朵</button>`;
  const artHost = card.querySelector('[data-role="giftArt"]');
  if (artHost) {
    const art = makeBigArt(sp, 0.85);
    artHost.appendChild(art.svg);
  }
  giftReveal = { gift, busy: false };
  giftRevealEl.hidden = false;
  giftRevealEl.classList.remove('bloom-gift--show');
  void giftRevealEl.offsetWidth;
  giftRevealEl.classList.add('bloom-gift--show');
  track('bloom_gift_viewed', { species: sp.id });
  const acceptBtn = card.querySelector('[data-act="gift-accept"]');
  if (acceptBtn) {
    try { acceptBtn.focus({ preventScroll: true }); } catch (_e) { /* ignore */ }
  }
}

function hideGiftReveal() {
  if (!giftRevealEl || giftRevealEl.hidden) {
    giftReveal = null;
    return;
  }
  giftRevealEl.classList.remove('bloom-gift--show');
  giftRevealEl.hidden = true;
  giftReveal = null;
}

async function acceptGift(gift, fromEl, via = 'accept') {
  if (!gift || !gift.id) return false;
  try {
    const data = await db.bloomAcceptGift(gift.id);
    if (!data) return false;
    applySnapshot(data);
    if (data.ok) {
      track('bloom_gift_accepted', { species: SPECIES[gift.species] ? gift.species : 'rose', via });
      flyToHeart(fromEl, { kind: 'flower', motion: motionAllowed() });
      return true;
    }
    if (data.reason === 'already_accepted' || data.reason === 'not_found') return true;
    return false;
  } catch (e) {
    console.warn('[bloom] 收下花礼失败（已忽略）:', e && e.message);
    return false;
  }
}

async function onGiftAcceptClick(btn, reveal) {
  if (!reveal || reveal.busy) return;
  reveal.busy = true;
  const ok = await acceptGift(reveal.gift, btn, 'accept');
  if (giftReveal === reveal) reveal.busy = false;
  if (ok) hideGiftReveal();
}

async function onGiftAgainClick(btn, reveal) {
  if (!reveal || reveal.busy) return;
  const speciesId = reveal.gift && reveal.gift.species;
  reveal.busy = true;
  const ok = await acceptGift(reveal.gift, btn, 'again');
  if (giftReveal === reveal) reveal.busy = false;
  if (!ok) return;
  hideGiftReveal();
  if (speciesId) openGiftSheet(speciesId, 'gift_reveal');
}

/** 捕获阶段拦截 Escape：只关送花面板/收花卡，不连带关掉花房/花谱/赏花 */
function onGiftOverlayKey(e) {
  if (e.key !== 'Escape') return;
  if (giftSheet) {
    e.preventDefault();
    e.stopPropagation();
    closeGiftSheet();
    return;
  }
  if (giftReveal) {
    e.preventDefault();
    e.stopPropagation();
    if (!giftReveal.busy) hideGiftReveal();
  }
}

const STAGE_MARKUP = (sp) => `
  <div class="bloom-scene" data-role="scene" aria-hidden="true">
    <div class="bloom-scene__sky"></div>
    <div class="bloom-scene__glow"></div>
    <div class="bloom-scene__orb"></div>
    <div class="bloom-scene__clouds" data-role="clouds" aria-hidden="true">
      <svg viewBox="0 0 390 844" preserveAspectRatio="none" xmlns="${NS}" aria-hidden="true">
        <g class="bloom-clouds__g bloom-clouds__g--dawn">
          <path d="M12,342 C44,326 78,332 110,340 C142,326 176,332 210,344 C230,350 238,360 230,366 C196,374 156,366 116,368 C82,372 44,370 12,358 Z" fill="#ffe4e6" opacity=".68"/>
          <path d="M34,438 C66,424 98,430 128,438 C150,432 170,438 180,446 C162,456 132,452 96,454 C68,458 46,452 34,438 Z" fill="#fff0e4" opacity=".7"/>
        </g>
        <g class="bloom-clouds__g bloom-clouds__g--day">
          <path d="M150,300 C182,286 220,290 250,298 C276,290 300,296 320,306 C300,316 262,312 228,314 C198,318 170,314 150,300 Z" fill="#fffaf0" opacity=".55"/>
          <path d="M44,414 C72,402 102,406 128,414 C146,408 164,414 174,422 C158,432 130,428 98,430 C74,434 54,428 44,414 Z" fill="#fffaf0" opacity=".45"/>
        </g>
        <g class="bloom-clouds__g bloom-clouds__g--dusk">
          <path d="M8,334 C40,318 74,324 104,332 C136,318 170,324 204,336 C224,342 232,352 224,358 C192,366 152,358 112,360 C78,364 40,362 8,350 Z" fill="#ffe4ca" opacity=".62"/>
          <path d="M20,438 C58,422 94,428 124,436 C150,428 172,434 186,444 C168,456 134,452 96,452 C64,456 36,452 20,438 Z" fill="#ffd2ac" opacity=".58"/>
        </g>
      </svg>
    </div>
    <div class="bloom-scene__hills">
      <svg viewBox="0 0 390 844" preserveAspectRatio="none" xmlns="${NS}" aria-hidden="true">
        <path class="hill-far" d="M0,548 C64,514 118,532 178,552 C246,574 306,522 390,542 L390,844 L0,844 Z"/>
        <path class="hill-near" d="M0,640 C78,606 148,652 226,634 C298,618 340,644 390,626 L390,844 L0,844 Z"/>
      </svg>
    </div>
    <div class="bloom-scene__scrim"></div>
    <div class="bloom-particles" data-role="particles"><canvas class="bloom-particles-canvas" data-role="particlesCanvas" aria-hidden="true"></canvas></div>
  </div>
  <div class="bloom-star-layer" data-role="stars" aria-label="夜空星星"></div>
  <div class="bloom-stage__top">
    <button class="bloom-stage__book" type="button" aria-label="花谱">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5V5.5z"/>
        <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H19v3H6.5A2.5 2.5 0 0 1 4 20.5z"/>
        <path d="M9 7.5h6M9 11h4"/>
      </svg>
    </button>
    <button class="bloom-stage__close" type="button" aria-label="关闭">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </button>
    ${isTestChannel() ? '<button class="bloom-stage__testreset" data-role="testReset" type="button" aria-label="测试重置：清空当前养花进度并补满测试资源" hidden>测试重置</button>' : ''}
  </div>
  <button class="bloom-stage__book-tip" data-role="bookTip" type="button" hidden></button>
  <div class="bloom-stage__garden">
    <div class="bloom-stage__plant" data-role="plant"></div>
    <div class="bloom-sig" data-role="sig" aria-live="polite"><span data-role="sigText"></span></div>
    <div class="bloom-stage__seedbag" data-role="seedbag" hidden>
      <button class="bloom-stage__seedbag-btn" type="button" aria-label="点开种子袋">
        <svg class="bloom-stage__seedbag-svg" viewBox="0 0 140 146" width="112" height="117" xmlns="${NS}" aria-hidden="true">
          <ellipse class="bloom-seedbag__shadow" cx="70" cy="139" rx="42" ry="6" fill="#6f655c" opacity=".18"/>
          <g class="bloom-seedbag__bag">
            <path d="M34,50 C34,38 48,31 70,31 C92,31 106,38 106,50 L110,121 C110,131 100,137 70,137 C40,137 30,131 30,121 Z" fill="#d9b98c" stroke="#8d6a44" stroke-width="3" stroke-linejoin="round"/>
            <path d="M62,78 C58,74 50,74 50,82 C50,90 62,96 62,96 C62,96 74,90 74,82 C74,74 66,74 62,78 Z" fill="#f3a3bd" stroke="#a8432a" stroke-width="2.4" stroke-linejoin="round"/>
            <path d="M62,104 C58,100 50,100 50,108 C50,116 62,122 62,122 C62,122 74,116 74,108 C74,100 66,100 62,104 Z" fill="#f7c948" stroke="#a86a12" stroke-width="2.4" stroke-linejoin="round"/>
            <path d="M56,74 C60,70 80,70 86,76" fill="none" stroke="#c7a170" stroke-width="2.2" stroke-linecap="round"/>
            <ellipse class="bloom-seedbag__throat" cx="70" cy="46" rx="26" ry="7.5" fill="#5e4026"/>
            <ellipse class="bloom-seedbag__throat-hi" cx="70" cy="44.5" rx="19" ry="4.2" fill="#7d5733"/>
            <g class="bloom-seedbag__mouth">
              <path d="M36,50 C36,38 50,29 70,29 C90,29 104,38 104,50 C96,57 86,60 70,60 C54,60 44,57 36,50 Z" fill="#c7a170" stroke="#8d6a44" stroke-width="3" stroke-linejoin="round"/>
              <path d="M36,53 C22,49 18,35 28,29 C36,25 48,33 48,47" fill="none" stroke="#8d6a44" stroke-width="4" stroke-linecap="round"/>
              <path d="M104,53 C118,49 122,35 112,29 C104,25 92,33 92,47" fill="none" stroke="#8d6a44" stroke-width="4" stroke-linecap="round"/>
              <path d="M56,40 C60,34 80,34 84,40" fill="none" stroke="#f1dcc0" stroke-width="2.4" stroke-linecap="round"/>
              <path d="M59,45 C62,41 78,41 81,45" fill="none" stroke="#8d6a44" stroke-width="2" stroke-linecap="round"/>
            </g>
          </g>
        </svg>
      </button>
    </div>
    <div class="bloom-stage__note" data-role="archiveNote" hidden>
      <div class="bloom-note__title" data-role="noteTitle"></div>
      <div class="bloom-note__lang" data-role="noteLang"></div>
      <div class="bloom-note__date" data-role="noteDate"></div>
    </div>
    <div class="bloom-stage__reveal" data-role="seedReveal" hidden>
      <div class="bloom-reveal__title" data-role="seedRevealTitle"></div>
      <div class="bloom-reveal__lang" data-role="seedRevealLang"></div>
    </div>
  </div>
  <div class="bloom-ambient-layer" data-role="ambient" aria-hidden="true"></div>
  <div class="bloom-egg-layer" data-role="eggs">
    <canvas class="bloom-eggs-canvas" data-role="eggsCanvas" aria-hidden="true"></canvas>
    <canvas class="bloom-sparrow-canvas" data-role="sparrowCanvas" aria-hidden="true"></canvas>
  </div>
  <canvas class="bloom-fx-canvas" data-role="fxCanvas" aria-hidden="true"></canvas>
  <div class="bloom-warmth-layer" data-role="warmthLayer"></div>
  <div class="bloom-stage__info">
    <div class="bloom-stage__res" role="group" aria-label="花房资源">
      <button class="bloom-stage__resbtn" data-res="water" type="button">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" aria-hidden="true"><path d="M12 3.5C12 3.5 6.2 10 6.2 14.4C6.2 17.7 8.8 20.3 12 20.3C15.2 20.3 17.8 17.7 17.8 14.4C17.8 10 12 3.5 12 3.5Z" fill="#9ccbe8" stroke="#5d93b5" stroke-width="1.5" stroke-linejoin="round"/><path d="M9.2 14.6C9.2 16.2 10.2 17.4 11.6 17.8" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".8"/></svg>
        <span class="bloom-stage__reslabel">水滴 ×<span data-role="water">0</span></span>
      </button>
      <button class="bloom-stage__resbtn" data-res="fertilizer" type="button">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" aria-hidden="true"><path d="M12 3L13.7 9.3L20 11L13.7 12.7L12 19L10.3 12.7L4 11L10.3 9.3L12 3Z" fill="#f0c869" stroke="#b08a3a" stroke-width="1.4" stroke-linejoin="round"/><circle cx="18.5" cy="17.5" r="1.5" fill="#f0c869"/><circle cx="6" cy="18" r="1.1" fill="#e8bd58"/></svg>
        <span class="bloom-stage__reslabel">花肥 ×<span data-role="fertilizer">0</span></span>
      </button>
    </div>
    <div class="bloom-stage__overflow" data-role="overflow" hidden></div>
    <div class="bloom-stage__name" data-role="name">${sp.name}</div>
    <div class="bloom-stage__progress" data-role="progress" role="progressbar" aria-label="生长养分" aria-valuemin="0" aria-valuemax="${NUTRIENT_MAX}" aria-valuenow="0">
      <div class="bloom-stage__progress-track"><div class="bloom-stage__progress-fill" data-role="progressFill"></div></div>
      <div class="bloom-stage__progress-label" data-role="progressLabel">养分 0 / ${NUTRIENT_MAX}</div>
    </div>
    <div class="bloom-care" data-role="care" aria-label="最近的照料记录"></div>
    <div class="bloom-stage__copy"><span data-role="copyA">埋在土里，还没醒</span><span data-role="copyB" class="off"></span></div>
    <button class="bloom-stage__archivebtn" data-role="archiveAction" type="button" hidden>收进花谱</button>
    <button class="bloom-stage__donebtn" data-role="doneAction" type="button" hidden>去花谱赏花</button>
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
  </div>
  <div class="bloom-view" data-role="view" hidden>
    <div class="bloom-view__card" data-role="viewCard" role="dialog" aria-modal="true" aria-label="赏花">
      <button class="bloom-view__close" type="button" aria-label="关闭赏花">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
      <div class="bloom-view__art" data-role="viewArt" aria-hidden="true"></div>
      <div class="bloom-view__name" data-role="viewName"></div>
      <div class="bloom-view__lang" data-role="viewLang"></div>
      <div class="bloom-view__date" data-role="viewDate"></div>
      <button class="bloom-view__replay" data-role="viewReplay" type="button">再看一次盛开</button>
      <div class="bloom-view__actions" data-role="viewActions">
        <button class="bloom-pill bloom-pill--rose" type="button" data-act="open-send">
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><g fill="currentColor" opacity=".92"><ellipse cx="8" cy="4.6" rx="2.4" ry="3"/><ellipse cx="8" cy="11.4" rx="2.4" ry="3"/><ellipse cx="4.6" cy="8" rx="3" ry="2.4"/><ellipse cx="11.4" cy="8" rx="3" ry="2.4"/></g><circle cx="8" cy="8" r="1.8" fill="#fff6e0"/></svg>
          送一朵花
        </button>
      </div>
    </div>
  </div>
  <div class="bloom-floats" data-role="floats" aria-hidden="true"></div>`;

function buildStage(speciesId) {
  const sp = SPECIES[speciesId] || SPECIES.rose;
  const el = document.createElement('div');
  el.className = 'bloom-stage';
  el.dataset.phase = 'planted';
  // 首帧前就写入时段/季节：append 后 assemble 的 readAmbScale 会强制首次样式计算，
  // 若此时还没有 data-time/season，orb/云带/星层会从默认态触发入场过渡动画。
  const initScene = effectiveScene();
  el.dataset.time = initScene.time;
  el.dataset.season = initScene.season;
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
    springW: 7, lift: 0, lv: 0,
    crumbArmed: false, crumbStart: 0,
    copyFlip: false, copyText: STAGES[0].copy, raf: 0,
    nutrients: 0,
    motion,
    fx: null,
    closing: false,
    busy: false,
    renderedEmpty: false,
    archiveState: 'idle', // idle | gathering | flying | note
    archiveT0: 0,
    archiveGather: 0,
    archiveQuiver: 0,
    archivePending: null,
    archiveNoteTimer: 0,
    archiveNoteInfo: null,
    flycard: null,
    flyAnim: null,
    bookHitTimer: 0,
    seedbagDraw: null, // null | shaking | opening | falling | landed | reveal
    seedbagStart: 0,
    seedbagTimer: 0,
    seedbagMouthPoint: null,
    seedbagSoilPoint: null,
    bagTrackG: null,
    seedFallRaf: 0,
    seedFlyEl: null,
    seedbagLandedDone: false,
    pendingSeedData: null,
    revealTimer: 0,
    gardenLock: 0,
    bagPosKey: '',
    bookOpen: false, bookOpenCount: 0, bookBlankIdx: 0, bookNewSpecies: null,
    view: null,
    openedAt: 0,
    progressShown: -1,
    careReady: false, careStarted: false, careKey: '', latestCareKey: '', careIdx: 0,
    careRotateTimer: 0, careSwapTimer: 0, sigTimer: 0,
    sceneSig: '', sceneTimer: 0, ambientSig: '',
    eggSeen: { star: 0, butterfly: 0, firefly: 0, sparrow: 0 },
    eggClickedTypes: null,
    // 来访者玩法层状态（DOM/动画仅作表现；是否出现/移除由快照+时段决定）
    visitor: {
      kind: '', el: null, prop: null, phase: 'idle', leaveKind: '', desired: '',
      localReleased: false, localKind: '', localDay: null,
    },
    // 今日寒雀枝（场景元素，由快照派生；state: '' | 'snow' | 'bare'）
    branch: { el: null, state: '' },
    warmth: { key: '', el: null, hintedKey: '' },
    timers: new Set(),
    ui: {
      close: q('.bloom-stage__close'),
      testReset: q('[data-role="testReset"]'),
      bookBtn: q('.bloom-stage__book'),
      bookTip: q('[data-role="bookTip"]'),
      scene: q('[data-role="scene"]'),
      stars: q('[data-role="stars"]'),
      particles: q('[data-role="particles"]'),
      particlesCanvas: q('[data-role="particlesCanvas"]'),
      ambient: q('[data-role="ambient"]'),
      eggs: q('[data-role="eggs"]'),
      eggsCanvas: q('[data-role="eggsCanvas"]'),
      sparrowCanvas: q('[data-role="sparrowCanvas"]'),
      fxCanvas: q('[data-role="fxCanvas"]'),
      warmthLayer: q('[data-role="warmthLayer"]'),
      care: q('[data-role="care"]'),
      sig: q('[data-role="sig"]'),
      sigText: q('[data-role="sigText"]'),
      floats: q('[data-role="floats"]'),
      seedbag: q('[data-role="seedbag"]'),
      seedbagBtn: q('.bloom-stage__seedbag-btn'),
      seedbagSvg: q('.bloom-stage__seedbag-svg'),
      seedbagMouth: q('.bloom-seedbag__mouth'),
      archiveAction: q('[data-role="archiveAction"]'),
      doneAction: q('[data-role="doneAction"]'),
      note: q('[data-role="archiveNote"]'),
      noteTitle: q('[data-role="noteTitle"]'),
      noteLang: q('[data-role="noteLang"]'),
      noteDate: q('[data-role="noteDate"]'),
      reveal: q('[data-role="seedReveal"]'),
      revealTitle: q('[data-role="seedRevealTitle"]'),
      revealLang: q('[data-role="seedRevealLang"]'),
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
      view: q('[data-role="view"]'),
      viewCard: q('[data-role="viewCard"]'),
      viewClose: q('.bloom-view__close'),
      viewArt: q('[data-role="viewArt"]'),
      viewName: q('[data-role="viewName"]'),
      viewLang: q('[data-role="viewLang"]'),
      viewDate: q('[data-role="viewDate"]'),
      viewReplay: q('[data-role="viewReplay"]'),
      viewActions: q('[data-role="viewActions"]'),
    },
  };
  // Canvas 2D 动效池 + 玩法访客适配器（画布常驻，节点由玩法层创建/移除）
  s.fx = createBloomCanvasFxKit({
    stageEl: el,
    particlesCanvas: s.ui.particlesCanvas,
    eggsCanvas: s.ui.eggsCanvas,
    sparrowCanvas: s.ui.sparrowCanvas,
    fxCanvas: s.ui.fxCanvas,
  });
  s.fx.setMotion(motion);
  if (typeof window !== 'undefined') window.__bloomCanvasFx = s.fx;
  setBloomVisitorFx(makeCanvasVisitorFx(s));
  // 动效开关类：测试环境 html.e2e-stable 下只放行花房内动效（见 CSS 同名区块）
  el.classList.toggle('bloom-stage--motion', motion);
  el.dataset.archiveState = 'idle';
  el.dataset.seedbagDraw = 'idle';
  // 测试重置仅测试渠道包渲染；按钮显隐跟随当前环境（测试渠道包连生产库时也隐藏）
  if (s.ui.testReset) s.ui.testReset.hidden = !isTestEnv();
  buildStars(s);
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
  s.closing = true;
  if (s.fx) s.fx.resetAll();
  s.timers.forEach((id) => clearTimeout(id));
  s.timers.clear();
  if (s.seedFallRaf) {
    cancelAnimationFrame(s.seedFallRaf);
    s.seedFallRaf = 0;
  }
  if (s.seedFlyEl && s.seedFlyEl.parentNode) s.seedFlyEl.parentNode.removeChild(s.seedFlyEl);
  s.seedFlyEl = null;
  if (s.flyAnim) {
    try { s.flyAnim.cancel(); } catch (_e) { /* ignore */ }
    s.flyAnim = null;
  }
  if (s.flycard && s.flycard.parentNode) s.flycard.parentNode.removeChild(s.flycard);
  s.flycard = null;
  s.seedbagDraw = null;
  s.seedbagTimer = 0;
  s.seedbagLandedDone = false;
  s.pendingSeedData = null;
  s.archiveState = 'idle';
  s.archiveNoteTimer = 0;
  s.bookHitTimer = 0;
  s.revealTimer = 0;
  if (s.ui && s.ui.seedbagBtn) s.ui.seedbagBtn.classList.remove('is-shaking', 'is-opening');
  if (s.ui && s.ui.bookBtn) s.ui.bookBtn.classList.remove('bloom-stage__book--hit', 'bloom-stage__book--lit');
  if (s.ui && s.ui.bookTip) {
    s.ui.bookTip.hidden = true;
    s.ui.bookTip.classList.remove('bloom-stage__book-tip--in');
  }
  if (s.ui && s.ui.note) {
    s.ui.note.hidden = true;
    s.ui.note.classList.remove('bloom-stage__note--show');
    const stamp = s.ui.note.querySelector('[data-role="noteStamp"]');
    if (stamp) stamp.remove();
  }
  if (s.ui && s.ui.reveal) {
    s.ui.reveal.hidden = true;
    s.ui.revealTitle.textContent = '';
    s.ui.revealLang.textContent = '';
  }
  // 照料/署名/四时/彩蛋计时与状态复位（下次进花房重新取基线并重播一次轮播）
  s.careReady = false;
  s.careStarted = false;
  s.careKey = '';
  s.latestCareKey = '';
  s.careIdx = 0;
  s.careRotateTimer = 0;
  s.careSwapTimer = 0;
  s.sigTimer = 0;
  s.sceneTimer = 0;
  s.sceneSig = '';
  s.eggClickedTypes = null;
  // 来访者：停止退场/移除节点与余温（下次进花房重新按最新快照评估；这里不触发重生）
  if (s.visitor) {
    if (s.visitor.el) visitorFxCall('forceRemove', s.visitor.el, s.visitor.kind || s.visitor.leaveKind || '', makeVisitorCtx(s));
    clearVisitorDom(s);
    s.visitor.desired = '';
    s.visitor.localReleased = false;
    s.visitor.localKind = '';
    s.visitor.localDay = null;
  }
  // 只清访客/枯枝节点，常驻 Canvas（eggsCanvas / sparrowCanvas）必须保留（关闭舞台清全节点，重进重新派生）
  s.sparrowEntryTimers = [];
  if (s.ui && s.ui.eggs) s.ui.eggs.querySelectorAll('.bloom-egg, .bloom-egg-prop').forEach((n) => n.remove());
  if (s.branch) { s.branch.el = null; s.branch.state = ''; }
  if (s.warmth) {
    if (s.warmth.el && s.warmth.el.parentNode) s.warmth.el.parentNode.removeChild(s.warmth.el);
    s.warmth.el = null;
    s.warmth.key = '';
    s.warmth.hintedKey = '';
  }
  if (s.ui && s.ui.warmthLayer) s.ui.warmthLayer.innerHTML = '';
  if (s.ui && s.ui.ambient) s.ui.ambient.innerHTML = '';
  s.ambientSig = '';
  if (s.ui && s.ui.care) s.ui.care.classList.remove('is-switching');
  if (s.ui && s.ui.sig) s.ui.sig.classList.remove('is-show');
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
  s.springW = 7;
  s.lift = 0;
  s.lv = 0;
  s.crumbArmed = false;
  s.crumbStart = 0;
  s.lastStage = -1;
  s.lastEntryStage = null;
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
  const now = s.motion ? performance.now() : 0;
  const t = s.motion ? (((now / 1000) % LOOP + LOOP) % LOOP) : 0;
  // 土屑一次性特效：只有动效通道、且帧循环里确实跨过破土阈值才置位 crumbStart；降级/静帧恒 -1
  let crumbAge = -1;
  if (s.motion && s.crumbStart > 0) {
    crumbAge = (now - s.crumbStart) / 1000;
    if (crumbAge >= CRUMB_FX_DUR) {
      s.crumbStart = 0;
      crumbAge = -1;
    }
  }
  // 入谱收束：花朵轻颤 → 收束（实体缩放/小幅晃动，无透明度变化）
  let gather = 0;
  let quiver = 0;
  if (s.motion && s.archiveState !== 'idle') {
    if (s.archiveState === 'gathering') {
      const elp = Math.max(0, now - s.archiveT0);
      gather = ease(seg(elp, 0, 200));
      const q = Math.sin(elp / 18) * 2.2 * (1 - 0.5 * seg(elp, 0, 200));
      quiver = q;
    } else {
      gather = s.archiveState === 'note' ? 0.85 : 1;
    }
  }
  renderPlant(s.P, s.g, t, s.sp, s.renderedEmpty, s.lift, crumbAge, gather, quiver);
  // 降级静态帧：花形更新后同步重绘蝴蝶落点（Canvas 静态帧，不播动画）
  if (!s.motion && s.fx) s.fx.paintEggsStatic();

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
  // Canvas 2D 动效池（环境粒子 / 蝴蝶 / 花房 FX）+ 寒雀常驻画布 + 萤火虫漂移：与植株共用同一时钟
  if (s.fx) s.fx.tick(now, dt, { hidden: s.bookOpen || !!s.view });
  // 阻尼弹簧（点击/浇灌回弹）
  s.sv += (-190 * s.sp - 13 * s.sv) * dt;
  s.sp += s.sv * dt;
  // 长势平滑到新 g：临界阻尼弹簧（ζ=1），角频率按单次增量自适应：
  // 浇水 +1 用 ω=7（约 0.85s），花肥 +3 用 ω=6（约 1.2s）；接近目标时精确吸附到 gTarget
  // （保证降级/等待断言拿到精确的 data-g 字符串）。
  const w = s.springW || 7;
  const dg = s.gTarget - s.g;
  s.gv += (w * w * dg - 2 * w * s.gv) * dt;
  s.g += s.gv * dt;
  if (s.g < 0) { s.g = 0; if (s.gv < 0) s.gv = 0; }
  if (s.g > 1) { s.g = 1; if (s.gv > 0) s.gv = 0; }
  if (Math.abs(s.gTarget - s.g) < 0.0005 && Math.abs(s.gv) < 0.004 && Math.abs(s.lv) < 0.02) {
    s.g = s.gTarget;
    s.gv = 0;
  }
  // 顶破土面那一次：弹簧长势真正跨过破土阈值（≈n 4.4）时启动一次土屑特效
  if (s.crumbArmed && s.crumbStart === 0 && s.g * NUTRIENT_MAX >= CRUMB_TRIGGER_N) {
    s.crumbArmed = false;
    s.crumbStart = now;
  }
  // 叶片轻抬：独立的欠阻尼弹簧（施肥时给一个脉冲，缓缓回落）
  if (s.lift !== 0 || s.lv !== 0) {
    s.lv += (-95 * s.lift - 12 * s.lv) * dt;
    s.lift += s.lv * dt;
    if (Math.abs(s.lift) < 0.0008 && Math.abs(s.lv) < 0.004) { s.lift = 0; s.lv = 0; }
  }
  // 花谱/赏花弹层打开时主画面被遮住（赏花有自己的 rAF），跳过主植物渲染省电
  if (!s.bookOpen && !s.view) {
    paintStage();
    // 动效通道：入谱后镜头从满 30 推近回退到 0 的弹簧过渡期间，种子袋始终贴住实时土堆顶面
    if (s.el.dataset.phase === 'seedbag' && !s.ui.seedbag.hidden && s.bagTrackG !== s.g) {
      s.bagTrackG = s.g;
      positionSeedbag(s);
    }
  }
  s.raf = requestAnimationFrame(frame);
}

/* ----- 小花房特效：统一走 Canvas FX 池（public/js/bloom-canvas-fx.js） -----
 * 锚点坐标统一为「舞台内坐标」（fxCanvas 覆盖整个舞台）；关闭动效时池内 motion=false 直接跳过。 */

/** 特效锚点（相对 .bloom-stage 的 px）：土壤取土堆中心，花头取花心 */
function feedAnchors(s) {
  const stageRect = s.el.getBoundingClientRect();
  const w = stageRect.width;
  const h = stageRect.height;
  const rel = (el, fallback) => {
    if (!el || !el.getBoundingClientRect) return fallback;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return fallback;
    return { x: r.left + r.width / 2 - stageRect.left, y: r.top + r.height / 2 - stageRect.top };
  };
  const cx = w / 2;
  const cy = h * 0.62;
  const soil = rel(s.P ? s.P.baseFront : null, { x: cx, y: cy });
  const head = rel(s.P ? s.P.flower : null, soil);
  return {
    soil: {
      x: clampN(soil.x, 16, Math.max(16, w - 16)),
      y: clampN(soil.y - 2, 24, Math.max(24, h - 24)),
    },
    head: {
      x: clampN(head.x, 24, Math.max(24, w - 24)),
      y: clampN(head.y - 4, 24, Math.max(24, h - 24)),
    },
  };
}

/**
 * 浇灌/施肥特效（Canvas 池）：每次成功浇灌都有轻量反馈（花有没有跨阶段都会播）。
 * grew=true（文案/形态跨阶段）时额外在花头叠一层柔光。
 */
function playFeedFx(s, kind, grew) {
  if (!s || !s.motion || !s.fx) return;
  s.fx.playFeed(kind, grew, feedAnchors(s));
}

function playBloomRitualFx(s) {
  if (!s || !s.motion || !s.fx) return;
  const a = feedAnchors(s);
  s.fx.playGlow(a.head, 200, 80);
}

/* ----- 舞台与快照同步 ----- */

/** 真实土堆顶面在 garden 内的像素坐标（用 SVG getScreenCTM 映射，非 bbox 近似） */
function soilTopPoint(s) {
  if (!s || !s.P || !s.P.baseFront) return null;
  try {
    const garden = s.garden.getBoundingClientRect();
    const ctm = s.P.baseFront.getScreenCTM();
    if (!ctm) return null;
    const pt = s.P.svg.createSVGPoint();
    pt.x = 150;
    pt.y = 206.5;
    const q = pt.matrixTransform(ctm);
    return { x: q.x - garden.left, y: q.y - garden.top };
  } catch (_e) {
    return null;
  }
}

/**
 * 演出期间锁住花园区高度：入谱隐藏主按钮、种子袋 hold 隐藏余量行/进度条时，
 * 信息区高度变化会经 flex 重新分配 garden 高度 ⇒ SVG 内土堆屏幕坐标漂移
 *（实测 13px+），落土目标与揭晓后新种子就会错位。锁住后土堆坐标全程稳定。
 */
function lockGardenHeight(s) {
  if (!s || !s.garden || s.gardenLock > 0) return;
  const h = s.garden.getBoundingClientRect().height;
  if (!(h > 0)) return;
  s.gardenLock = h;
  s.garden.style.flex = '0 0 auto';
  s.garden.style.height = `${h.toFixed(2)}px`;
}

function unlockGardenHeight(s) {
  if (!s || !s.garden || !s.gardenLock) return;
  s.gardenLock = 0;
  s.garden.style.flex = '';
  s.garden.style.height = '';
}

function relockGardenHeight(s) {
  if (!s || !s.garden || !s.gardenLock) return;
  s.garden.style.flex = '';
  s.garden.style.height = '';
  const h = s.garden.getBoundingClientRect().height;
  if (h > 0) {
    s.gardenLock = h;
    s.garden.style.flex = '0 0 auto';
    s.garden.style.height = `${h.toFixed(2)}px`;
  }
}

/** 把种子袋底座对齐到真实土堆顶面（屏幕坐标 → garden 像素） */
function positionSeedbag(s) {
  if (!s || !s.ui.seedbag) return;
  const garden = s.garden.getBoundingClientRect();
  let pt = soilTopPoint(s);
  if (!pt) pt = { x: garden.width / 2, y: garden.height * 0.78 };
  const key = `${Math.round(pt.x)}:${Math.round(pt.y)}:${Math.round(garden.width)}:${Math.round(garden.height)}`;
  s.seedbagSoilPoint = pt;
  if (key === s.bagPosKey) return;
  s.bagPosKey = key;
  s.ui.seedbag.style.left = `${pt.x.toFixed(1)}px`;
  s.ui.seedbag.style.top = `${pt.y.toFixed(1)}px`;
}

/** 入口气泡与书本图标轻亮：有新花待赏时出现，随气泡消失（按人 × 按花一次性） */
function updateBookTip(s) {
  if (!s || !s.ui || !s.ui.bookTip) return;
  const tip = s.ui.bookTip;
  const hold = s.archiveState !== 'idle' || (!!s.seedbagDraw && s.seedbagDraw !== 'reveal');
  const pending = (hold || s.bookOpen) ? [] : pendingEntrySpecies();
  if (!pending.length) {
    tip.hidden = true;
    tip.classList.remove('bloom-stage__book-tip--in');
    if (s.ui.bookBtn) s.ui.bookBtn.classList.remove('bloom-stage__book--lit');
    return;
  }
  const single = pending.length === 1 ? SPECIES[pending[0]] : null;
  const text = single ? `你们的${single.name}开好啦 · 去赏花 ›` : '你们的花开好啦 · 去赏花 ›';
  if (tip.textContent !== text) tip.textContent = text;
  const wasHidden = tip.hidden;
  tip.hidden = false;
  if (s.ui.bookBtn) s.ui.bookBtn.classList.add('bloom-stage__book--lit');
  if (wasHidden) {
    tip.classList.remove('bloom-stage__book-tip--in');
    void tip.offsetWidth;
    tip.classList.add('bloom-stage__book-tip--in');
  }
}

function syncStage() {
  if (!stage || !snap) return;
  const s = stage;
  const st = snap.state || {};
  const wallet = snap.wallet || { water: 0, fertilizer: 0 };
  const water = Number(wallet.water) || 0;
  const fertilizer = Number(wallet.fertilizer) || 0;
  const archiveHold = s.archiveState !== 'idle';
  const seedHold = !!s.seedbagDraw && s.seedbagDraw !== 'reveal';

  // 入谱飞行/花笺、抽种演出期间：快照照常更新（Realtime 回声也不会抢画面），
  // 但舞台视觉保持当前旧画面，等演出结束再按最新快照同步。
  if (archiveHold || seedHold) {
    s.ui.waterCount.textContent = String(water);
    s.ui.fertCount.textContent = String(fertilizer);
    s.ui.waterBtn.classList.add('is-disabled');
    s.ui.fertBtn.classList.add('is-disabled');
    s.ui.waterBtn.setAttribute('aria-disabled', 'true');
    s.ui.fertBtn.setAttribute('aria-disabled', 'true');
    s.ui.archiveAction.hidden = true;
    s.ui.doneAction.hidden = true;
    if (archiveHold) {
      s.ui.seedbag.hidden = true;
    } else {
      // seedHold：保持种子袋在土面上，新植株/引导不得提前上台
      s.ui.seedbag.hidden = false;
      s.renderedEmpty = true;
      s.ui.progress.hidden = true;
    }
    // 演出期间快照照常更新：若入谱/开袋/换花已清空照料事件，立即停止轮播并清掉残留文案
    syncCare(s);
    updateBookTip(s);
    if (s.bookOpen) renderBook();
    return;
  }

  const rawPhase = st.phase;
  const phase = (rawPhase === 'planted' || rawPhase === 'seedbag' || rawPhase === 'done') ? rawPhase : 'planted';
  const lockedCount = Number(snap.lockedCount) || 0;
  const speciesId = SPECIES[st.species] ? st.species : 'rose';
  const empty = phase !== 'planted';
  const nutrients = Number(st.nutrients) || 0;
  const targetG = empty ? 0 : Math.min(1, nutrients / NUTRIENT_MAX);

  const rebuilt = speciesId !== s.species;
  if (rebuilt) rebuildPlant(s, speciesId);
  s.renderedEmpty = empty;
  s.el.dataset.phase = phase;

  if (empty) {
    s.gTarget = 0;
    s.gv = 0;
    s.crumbArmed = false;
    s.crumbStart = 0;
    if (!s.motion) s.g = 0;
  } else {
    const prevTarget = s.gTarget;
    const dn = Math.round(Math.abs(targetG - prevTarget) * NUTRIENT_MAX);
    if (dn > 0) s.springW = 7 - clampN((dn - 1) / 2, 0, 1) * 1.0;
    s.gTarget = targetG;
    // 土屑仅在「目标养分从阈值下跨到阈值上」时武装；打开花房/重建植株/重绘/Realtime 回声/已达高养分都不武装
    if (s.motion && !rebuilt && targetG > prevTarget + 1e-9) {
      if (prevTarget * NUTRIENT_MAX < CRUMB_TRIGGER_N && targetG * NUTRIENT_MAX >= CRUMB_TRIGGER_N) {
        s.crumbArmed = true;
      }
    } else if (targetG < prevTarget - 1e-9) {
      s.crumbArmed = false;
      s.crumbStart = 0;
    }
    if (!s.motion) {
      s.g = targetG;
      s.gv = 0;
      s.lift = 0;
      s.lv = 0;
    }
  }
  s.nutrients = empty ? 0 : nutrients;
  paintProgress(s);
  syncCare(s);

  // 资源按钮：数量常驻；0 / 盛放 / 无植株时置灰（保留可点击以给出轻提示）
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

  // 下一株余粮：仅有余粮且非终局时显示（终局隐藏进度条与余粮）
  const ov = Number(st.overflow) || 0;
  if (phase !== 'done' && ov > 0) {
    s.ui.overflow.textContent = `下一株余粮 +${ov}`;
    s.ui.overflow.hidden = false;
  } else {
    s.ui.overflow.textContent = '';
    s.ui.overflow.hidden = true;
  }

  // 花名 / 阶段文案
  const sp = SPECIES[speciesId];
  if (empty) {
    if (phase === 'done') {
      const hasNewSpecies = lockedCount > 0;
      s.ui.name.textContent = hasNewSpecies ? '新花到了' : '花谱已齐';
      setStageCopy(s, hasNewSpecies ? '新的花种到啦，种下这一朵吧' : '这一批花都开好了，更多新花正在来的路上');
    } else {
      s.ui.name.textContent = '种子袋';
      setStageCopy(s, '点开种子袋，看看下一朵是什么花');
    }
    s.lastStage = -1;
  } else {
    s.ui.name.textContent = sp.name;
    const idx = stageIndexOf(s.g);
    s.lastStage = idx;
    setStageCopy(s, STAGES[idx].copy);
  }

  // 满 30 时信息区固定主按钮（唯一入谱入口，仅底部按钮可触发；入谱流程中隐藏）
  const bloomed = !empty && nutrients >= NUTRIENT_MAX;
  s.ui.archiveAction.hidden = !(bloomed && s.archiveState === 'idle');

  // 终局主按钮：去花谱赏花；后续新增花种且仍有未解锁品种时改为种下新花
  const showDoneAction = phase === 'done';
  s.ui.doneAction.hidden = !showDoneAction;
  if (showDoneAction) {
    s.ui.doneAction.textContent = lockedCount > 0 ? '新花到了 · 种下新花' : '去花谱赏花';
  }

  // 种子袋阶段：袋子贴土面（信息区只保留「点开种子袋，看看下一朵是什么花」+ 余粮）
  s.ui.seedbag.hidden = !(phase === 'seedbag');

  // 入口气泡 / 书本图标轻亮（按人 × 按花一次性）
  updateBookTip(s);

  // 花谱打开中：数据变了即时重绘
  if (s.bookOpen) renderBook();

  // 降级通道无 rAF：立即按新 g 重画一次
  if (!s.motion) paintStage();
  // 必须在 paintStage 之后定位：soilTopPoint 走 getScreenCTM，上一帧镜头变换（满 30 推近）会偏移土堆屏幕坐标
  if (phase === 'seedbag') positionSeedbag(s);
}

/* ----- 入谱小仪式（一步入谱 + 成功后花笺）----- */

const ARCHIVE_GATHER_MS = 200;
const ARCHIVE_FLY_MS = 400;
const ARCHIVE_NOTE_MS = 1800;
const ARCHIVE_BOOK_HIT_MS = 360;

function cancelStageTimer(s, id) {
  if (!id) return;
  clearTimeout(id);
  s.timers.delete(id);
}

function setArchiveState(s, state) {
  s.archiveState = state;
  if (s.el) s.el.dataset.archiveState = state;
}

function removeFlycard(s) {
  if (s.flyAnim) {
    try { s.flyAnim.cancel(); } catch (_e) { /* ignore */ }
    s.flyAnim = null;
  }
  if (s.flycard && s.flycard.parentNode) s.flycard.parentNode.removeChild(s.flycard);
  s.flycard = null;
}

function clearArchiveVisual(s) {
  cancelStageTimer(s, s.archiveNoteTimer);
  s.archiveNoteTimer = 0;
  cancelStageTimer(s, s.bookHitTimer);
  s.bookHitTimer = 0;
  if (s.ui.bookBtn) s.ui.bookBtn.classList.remove('bloom-stage__book--hit');
  removeFlycard(s);
  unlockGardenHeight(s);
  if (s.ui.note) {
    s.ui.note.hidden = true;
    s.ui.note.classList.remove('bloom-stage__note--show');
    s.ui.noteTitle.textContent = '';
    s.ui.noteLang.textContent = '';
    s.ui.noteDate.textContent = '';
    const oldStamp = s.ui.note.querySelector('[data-role="noteStamp"]');
    if (oldStamp) oldStamp.remove();
  }
  s.archiveNoteInfo = null;
}

function flashBookHit(s) {
  const btn = s.ui.bookBtn;
  if (!btn) return;
  btn.classList.remove('bloom-stage__book--hit');
  void btn.offsetWidth;
  btn.classList.add('bloom-stage__book--hit');
  cancelStageTimer(s, s.bookHitTimer);
  s.bookHitTimer = stageTimeout(s, () => {
    s.bookHitTimer = 0;
    btn.classList.remove('bloom-stage__book--hit');
  }, ARCHIVE_BOOK_HIT_MS);
}

function showArchiveNote(s, sp, dateStr) {
  setArchiveState(s, 'note');
  s.ui.noteTitle.textContent = sp.name;
  s.ui.noteLang.textContent = `花语 · ${sp.language}`;
  s.ui.noteDate.textContent = dateStr;
  // 印章只在 bloomArchive() 返回 ok=true 后才创建进 DOM（点击前不预渲染）
  const stamp = document.createElement('div');
  stamp.className = 'bloom-note__stamp';
  stamp.dataset.role = 'noteStamp';
  stamp.setAttribute('aria-hidden', 'true');
  stamp.textContent = '已入谱';
  s.ui.note.appendChild(stamp);
  s.archiveNoteInfo = { species: sp.id, dateStr };
  s.ui.note.hidden = false;
  s.ui.note.classList.remove('bloom-stage__note--show');
  void s.ui.note.offsetWidth;
  s.ui.note.classList.add('bloom-stage__note--show');
  cancelStageTimer(s, s.archiveNoteTimer);
  s.archiveNoteTimer = stageTimeout(s, () => {
    s.archiveNoteTimer = 0;
    if (stage === s && s.archiveState === 'note') finishArchiveNote(s);
  }, ARCHIVE_NOTE_MS);
}

/** 花笺收起：清空内容/移除印章，恢复 idle 并按最新快照进入种子袋/终局态 */
function finishArchiveNote(s) {
  if (!s) return;
  cancelStageTimer(s, s.archiveNoteTimer);
  s.archiveNoteTimer = 0;
  s.ui.note.hidden = true;
  s.ui.note.classList.remove('bloom-stage__note--show');
  s.ui.noteTitle.textContent = '';
  s.ui.noteLang.textContent = '';
  s.ui.noteDate.textContent = '';
  const stamp = s.ui.note.querySelector('[data-role="noteStamp"]');
  if (stamp) stamp.remove();
  s.archiveNoteInfo = null;
  setArchiveState(s, 'idle');
  s.busy = false;
  unlockGardenHeight(s);
  syncStage();
}

/** 仅「收进花谱」按钮入口：一步入谱，成功后飞卡 → 书本反馈 → 花笺 */
async function triggerArchive() {
  const s = stage;
  if (!s || !snap) return;
  const st = snap.state || {};
  if (s.busy || s.archiveState !== 'idle') return;
  if (st.phase !== 'planted' || (Number(st.nutrients) || 0) < NUTRIENT_MAX) return;
  const sp = SPECIES[st.species] || SPECIES.rose;
  const archivedSpecies = sp.id; // await 前先捕获，避免异步期间状态变化影响埋点
  const dateStr = fmtDate(new Date());
  s.busy = true;
  if (s.motion) lockGardenHeight(s);
  if (s.ui.archiveAction) s.ui.archiveAction.hidden = true;

  // 降级 / reduced-motion / fx-off：不播飞行动画、不出花笺/印章，瞬时完成并直接进入 seedbag/done
  if (!s.motion) {
    try {
      const data = await db.bloomArchive();
      if (data && data.ok) track('bloom_archived', { species: archivedSpecies });
      if (stage !== s) return;
      s.busy = false;
      if (!data) { syncStage(); return; }
      applySnapshot(data);
    } catch (e) {
      console.warn('[bloom] 入谱失败（已忽略）:', e && e.message);
      if (stage === s) {
        s.busy = false;
        syncStage();
        refreshBloomState();
      }
    }
    return;
  }

  // 动效通道：先收束轻颤，RPC 并发进行（不阻塞网络）
  setArchiveState(s, 'gathering');
  s.archiveT0 = performance.now();
  s.archiveGather = 0;
  s.archiveQuiver = 0;
  s.sv -= 4.2;
  playBloomRitualFx(s);
  const headEl = s.P.flower;
  let headFrom = null;
  try {
    const hr = headEl.getBoundingClientRect();
    if (hr.width) headFrom = { x: hr.left + hr.width / 2, y: hr.top + hr.height / 2 };
  } catch (_e) { headFrom = null; }

  let data = null;
  try {
    data = await db.bloomArchive();
    if (data && data.ok) track('bloom_archived', { species: archivedSpecies });
  } catch (e) {
    console.warn('[bloom] 入谱失败（已忽略）:', e && e.message);
    if (stage === s) {
      clearArchiveVisual(s);
      setArchiveState(s, 'idle');
      s.busy = false;
      syncStage();
      refreshBloomState();
    }
    return;
  }
  if (stage !== s) return;
  if (!data) {
    clearArchiveVisual(s);
    setArchiveState(s, 'idle');
    s.busy = false;
    syncStage();
    return;
  }
  if (!data.ok) {
    // 失败（ok=false）：不盖章不出花笺，关闭过渡状态并按快照重新同步
    clearArchiveVisual(s);
    setArchiveState(s, 'idle');
    s.busy = false;
    applySnapshot(data);
    return;
  }

  // ok=true：先按最新快照更新全局状态（archiveState 非 idle 时 syncStage 会 hold 旧画面）
  applySnapshot(data);
  if (stage !== s) return;

  const beginFlight = () => {
    if (stage !== s || s.archiveState !== 'gathering') return;
    setArchiveState(s, 'flying');
    const stageRect = s.el.getBoundingClientRect();
    const br = s.ui.bookBtn.getBoundingClientRect();
    const from = headFrom
      ? { x: headFrom.x - stageRect.left, y: headFrom.y - stageRect.top }
      : { x: stageRect.width / 2, y: stageRect.height * 0.58 };
    const to = { x: br.left + br.width / 2 - stageRect.left, y: br.top + br.height / 2 - stageRect.top };
    const card = document.createElement('div');
    card.className = 'bloom-stage__flycard';
    card.dataset.role = 'flycard';
    card.setAttribute('aria-hidden', 'true');
    card.innerHTML = `<span class="bloom-stage__flycard-art">${sp.stages.bloom.svg}</span>`;
    const SIZE = 46;
    card.style.left = `${(from.x - SIZE / 2).toFixed(1)}px`;
    card.style.top = `${(from.y - SIZE / 2).toFixed(1)}px`;
    s.el.appendChild(card);
    s.flycard = card;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    if (typeof card.animate === 'function') {
      try {
        s.flyAnim = card.animate([
          { transform: 'translate(0px, 0px) scale(1)' },
          { transform: `translate(${(dx * 0.55).toFixed(1)}px, ${(dy * 0.55 - 18).toFixed(1)}px) scale(0.72)`, offset: 0.55 },
          { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(0.26)` },
        ], { duration: ARCHIVE_FLY_MS, easing: 'cubic-bezier(0.5, 0.05, 0.4, 1)', fill: 'forwards' });
      } catch (_e) {
        card.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(0.26)`;
      }
    } else {
      card.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(0.26)`;
    }
    stageTimeout(s, () => {
      if (stage !== s || s.archiveState !== 'flying') return;
      removeFlycard(s);
      flashBookHit(s);
      showArchiveNote(s, sp, dateStr);
    }, ARCHIVE_FLY_MS);
  };

  const elapsed = performance.now() - s.archiveT0;
  const wait = Math.max(0, ARCHIVE_GATHER_MS - elapsed);
  if (wait > 0) stageTimeout(s, beginFlight, wait);
  else beginFlight();
}

/* ----- 花谱 ----- */

/** 赏花大图：各品种在 240×250 画布里的摆放（放大盛开图居中） */
const SHOWCASE_CAM = {
  rose: { scale: 1.66, cy: 141 },
  tulip: { scale: 2.6, cy: 202 },
  lily: { scale: 1.85, cy: 153 },
  sunflower: { scale: 1.85, cy: 156 },
  bellflower: { scale: 1.9, cy: 152 },
};
Object.assign(SHOWCASE_CAM, NEW_SPECIES_CAMS);
/** 「再看一次盛开」重播时长（ms） */
const SHOWCASE_REPLAY_MS = 2200;

/** 构建赏花用的独立大号盛开 SVG（id 前缀 bv-，避免与花房 SVG 的 bl- 重复） */
function buildShowcaseArt(sp) {
  const fb = FLOWER_BUILDERS[sp.id] || FLOWER_BUILDERS.rose;
  const markup = fb.markup.replace(/bl-/g, 'bv-');
  const cam = SHOWCASE_CAM[sp.id] || SHOWCASE_CAM.rose;
  const wrap = document.createElement('div');
  wrap.innerHTML = `<svg class="bloom-view__svg" viewBox="0 0 240 250" xmlns="${NS}" data-species="${sp.id}" aria-hidden="true">
    <defs>
      <radialGradient id="bv-haloG" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="#ffe9c4" stop-opacity=".88"/>
        <stop offset=".5" stop-color="#ffe2b8" stop-opacity=".4"/>
        <stop offset="1" stop-color="#ffe2b8" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="bv-toonShade" gradientUnits="userSpaceOnUse" x1="-34" y1="-40" x2="30" y2="30">
        <stop offset="0" stop-color="#8e2f52" stop-opacity="0"/><stop offset=".50" stop-color="#8e2f52" stop-opacity="0"/><stop offset=".515" stop-color="#8e2f52" stop-opacity=".34"/><stop offset="1" stop-color="#7a2545" stop-opacity=".46"/>
      </linearGradient>
      <linearGradient id="bv-toonLight" gradientUnits="userSpaceOnUse" x1="-36" y1="-42" x2="26" y2="26">
        <stop offset="0" stop-color="#fff3f7" stop-opacity=".66"/><stop offset=".30" stop-color="#fff3f7" stop-opacity=".66"/><stop offset=".315" stop-color="#fff3f7" stop-opacity="0"/><stop offset="1" stop-color="#fff3f7" stop-opacity="0"/>
      </linearGradient>
      <radialGradient id="bv-toonRim" gradientUnits="userSpaceOnUse" cx="5" cy="6" r="45">
        <stop offset="0" stop-color="#ffe1ea" stop-opacity="0"/><stop offset=".60" stop-color="#ffe1ea" stop-opacity="0"/><stop offset=".63" stop-color="#ffe4ec" stop-opacity=".30"/><stop offset="1" stop-color="#fff0f4" stop-opacity=".58"/>
      </radialGradient>
      <clipPath id="bv-fc"></clipPath>
    </defs>
    <circle class="bloom-view__halo" cx="120" cy="${(cam.cy - 26).toFixed(1)}" r="104" fill="url(#bv-haloG)" opacity="0"/>
    <g class="bloom-view__head" transform="translate(120,${cam.cy}) scale(${cam.scale})">${markup}</g>
  </svg>`;
  const svg = wrap.firstElementChild;
  const $ = (id) => svg.querySelector('#' + id.replace(/^bl-/, 'bv-'));
  const parts = fb.build(svg, $);
  return {
    svg,
    head: svg.querySelector('.bloom-view__head'),
    halo: svg.querySelector('.bloom-view__halo'),
    scale: cam.scale,
    cy: cam.cy,
    draw: (env) => fb.render(parts, env),
  };
}

/** 把赏花弹层当前状态画出来（无 rAF 的降级通道也走这里，直接落终态） */
function paintShowcase(s, now) {
  const v = s && s.view;
  if (!v) return;
  const sec = now / 1000;
  const t = s.motion ? (((sec % LOOP) + LOOP) % LOOP) : 0;
  const open = clamp01(v.openVal);
  const sway = s.motion ? 2.0 * Math.sin(TAU * 0.2 * sec + 0.5) * (0.4 + 0.6 * open) : 0;
  v.art.head.setAttribute('transform',
    `translate(120,${v.art.cy}) rotate(${sway.toFixed(2)}) scale(${v.art.scale})`);
  const breath = s.motion ? (0.9 + 0.1 * Math.sin(TAU * 0.4 * sec)) : 0.95;
  v.art.halo.setAttribute('opacity', ((0.30 + 0.55 * open) * breath).toFixed(3));
  v.art.draw({
    g: 1, n: NUTRIENT_MAX, t, amp: s.motion ? 1 : 0, open, budScale: 1, headScale: 1,
    late: 1, tension: 1, coreFull: 1, glow: 1, lx: 0, lum: 0.5, sp: 0, G: 1,
  });
  s.ui.view.dataset.open = open.toFixed(3);
  s.ui.view.dataset.replayState = v.playing ? 'playing' : (open >= 0.999 ? 'bloom' : (v.state || 'idle'));
}

/** 打开赏花弹层（只允许已盛开卡片） */
function openShowcase(speciesId) {
  const s = stage;
  if (!s || !snap) return;
  const sp = SPECIES[speciesId];
  const row = (snap.book || []).find((r) => r.species === speciesId);
  if (!sp || !row || (row.status || 'waiting') !== 'bloomed') return;
  if (s.view) closeShowcase();
  track('bloom_showcase_viewed', { species: sp.id });
  // 点开该卡即记新卡高亮已见，并清掉该卡金边
  markCardHintSeen(sp.id);
  if (s.bookNewSpecies === sp.id) {
    s.bookNewSpecies = null;
    const card = s.ui.bookList.querySelector(`.bloom-book__card[data-species="${sp.id}"]`);
    if (card) card.classList.remove('bloom-book__card--new');
  }
  const art = buildShowcaseArt(sp);
  s.ui.viewArt.innerHTML = '';
  s.ui.viewArt.appendChild(art.svg);
  s.ui.viewName.textContent = sp.name;
  s.ui.viewLang.textContent = `花语 · ${sp.language}`;
  s.ui.viewDate.textContent = row.firstBloomAt ? `盛开于 ${fmtDate(row.firstBloomAt)}` : '盛开于';
  // 动效通道每次打开默认从花苞→盛开播一遍（播完停在盛开；点花图可立即跳到终态）；
  // 降级 / reduced-motion / 特效关闭直接落盛开终态
  const autoPlay = s.motion;
  const openedAt = performance.now();
  const v = {
    open: true, speciesId: sp.id, sp, art,
    openVal: autoPlay ? 0 : 1,
    playing: autoPlay,
    playStart: autoPlay ? openedAt : 0,
    raf: 0,
    state: autoPlay ? 'playing' : 'bloom',
    openedAt,
    trigger: document.activeElement && document.activeElement.closest
      ? document.activeElement.closest('.bloom-book__card[data-status="bloomed"]') : null,
  };
  s.view = v;
  s.ui.view.hidden = false;
  s.ui.view.classList.remove('bloom-view--show');
  void s.ui.view.offsetWidth;
  s.ui.view.classList.add('bloom-view--show');
  // 送花入口仅在快照含 gift 字段（迁移已应用、数据层可读）时显示
  s.ui.viewActions.hidden = !giftReady();
  s.ui.viewClose.focus({ preventScroll: true });
  paintShowcase(s, s.motion ? performance.now() : 0);
  if (s.motion) {
    const loop = (now) => {
      if (!stage || stage !== s || s.view !== v || !v.open) return;
      if (v.playing) {
        const p = clamp01((now - v.playStart) / SHOWCASE_REPLAY_MS);
        v.openVal = 1 - Math.pow(1 - p, 2.6);
        if (p >= 1) {
          v.openVal = 1;
          v.playing = false;
          v.state = 'bloom';
        }
      }
      paintShowcase(s, now);
      v.raf = requestAnimationFrame(loop);
    };
    v.raf = requestAnimationFrame(loop);
  }
}

function closeShowcase() {
  const s = stage;
  if (!s || !s.view) return;
  const v = s.view;
  v.open = false;
  if (v.raf) cancelAnimationFrame(v.raf);
  s.view = null;
  s.ui.view.hidden = true;
  s.ui.view.classList.remove('bloom-view--show');
  s.ui.viewArt.innerHTML = '';
  delete s.ui.view.dataset.open;
  delete s.ui.view.dataset.replayState;
  if (s.ui.viewActions) s.ui.viewActions.hidden = false;
  if (v.trigger && v.trigger.isConnected && s.bookOpen) v.trigger.focus({ preventScroll: true });
}

/** 「再看一次盛开」：动效通道重播花苞→盛开；降级/reduced-motion 直接终态不播动画 */
function onViewReplay() {
  const s = stage;
  if (!s || !s.view) return;
  const v = s.view;
  // 重播：降级/reduced-motion 路径也记一次（分支前记录，不重复）
  track('bloom_showcase_replayed', { species: v.speciesId });
  if (!s.motion) {
    v.openVal = 1;
    v.playing = false;
    v.state = 'bloom';
    paintShowcase(s, 0);
    return;
  }
  v.openVal = 0;
  v.playing = true;
  v.state = 'playing';
  v.playStart = performance.now();
  paintShowcase(s, v.playStart);
}

function renderBook() {
  const s = stage;
  if (!s || !snap) return;
  const book = snap.book || [];
  const st = snap.state || {};
  const phase = st.phase || 'planted';
  const statusText = { waiting: '待盛开', growing: '正在生长', bloomed: '已盛开' };
  const curSpecies = phase === 'planted' && SPECIES[st.species] ? st.species : null;
  const curG = Math.min(1, (Number(st.nutrients) || 0) / NUTRIENT_MAX);
  let html = '';
  for (const row of book) {
    const sp = SPECIES[row.species];
    if (!sp) continue;
    const status = row.status || 'waiting';
    if (status === 'bloomed') {
      const dateLine = row.firstBloomAt ? `盛开于 ${fmtDate(row.firstBloomAt)}` : '盛开于';
      const isNew = s.bookNewSpecies === sp.id;
      const gift = giftReceivedFor(sp.id);
      const giftChip = gift
        ? `<span class="bloom-book__gifted">${escapeHtml(actorInfo(gift.senderId).name)} 送的</span>`
        : '';
      html += `<div class="bloom-book__card bloom-book__card--bloomed${isNew ? ' bloom-book__card--new' : ''}" data-species="${sp.id}" data-status="bloomed" data-art-form="bloom" role="button" tabindex="0" aria-label="赏花：${sp.name}">
        <div class="bloom-book__art bloom-book__art--bloom" aria-hidden="true">${sp.stages.bloom.svg}</div>
        <div class="bloom-book__meta">
          <div class="bloom-book__name">${sp.name}${giftChip}</div>
          <div class="bloom-book__lang">花语 · ${sp.language}</div>
          <div class="bloom-book__info">
            <span class="bloom-book__status">${statusText.bloomed}</span>
            <span class="bloom-book__date">${dateLine}</span>
          </div>
        </div>
        <span class="bloom-book__go" aria-hidden="true">赏花 ›</span>
      </div>`;
    } else {
      // 未盛开：不提前展示颜色形态 —— 只用当前生长形态的淡色剪影（当前植株按真实养分取形态）
      let form = 'seed';
      if (curSpecies === sp.id) {
        form = entryStageOfG(curG);
        if (form === 'bloom') form = 'bud';
      }
      const art = (sp.stages[form] || sp.stages.seed).svg;
      html += `<div class="bloom-book__card bloom-book__card--unopened" data-species="${sp.id}" data-status="${status}" data-art-form="${form}">
        <div class="bloom-book__art bloom-book__art--silhouette" aria-hidden="true">${art}</div>
        <div class="bloom-book__meta">
          <div class="bloom-book__name">${sp.name}</div>
          <div class="bloom-book__lang">花语 · ${sp.language}</div>
          <div class="bloom-book__info">
            <span class="bloom-book__status">${statusText[status] || statusText.waiting}</span>
          </div>
        </div>
      </div>`;
    }
  }
  // 列表末尾固定且仅有一张留白卡（四句文案轮换）
  html += `<div class="bloom-book__card bloom-book__card--blank"><p class="bloom-book__blank-text">${BLANK_CARD_LINES[s.bookBlankIdx]}</p></div>`;
  s.ui.bookList.innerHTML = html;
}

/** 把新卡滚到花谱列表可见区（瞬时滚动，不依赖动效通道） */
function scrollBookCardIntoView(s, species) {
  const list = s && s.ui && s.ui.bookList;
  if (!list) return;
  const card = list.querySelector(`.bloom-book__card[data-species="${species}"]`);
  if (!card) return;
  const lr = list.getBoundingClientRect();
  const cr = card.getBoundingClientRect();
  if (!lr.height || !cr.height) return;
  const pad = 12;
  if (cr.top < lr.top + pad) {
    list.scrollTop = Math.max(0, list.scrollTop - (lr.top + pad - cr.top));
  } else if (cr.bottom > lr.bottom - pad) {
    list.scrollTop += cr.bottom - (lr.bottom - pad);
  }
}

function openBook(via = 'icon') {
  const s = stage;
  if (!s || s.bookOpen) return;
  if (s.archiveState !== 'idle') return;
  if (s.seedbagDraw && s.seedbagDraw !== 'reveal') return;
  dismissSeedReveal(s);
  if (s.view) closeShowcase();
  const viaKey = via === 'bubble' || via === 'done' ? via : 'icon';
  // 打开花谱：该用户全部待看盛开花朵的入口气泡记为已见（气泡消失、图标取消轻亮）
  const pendingEntry = pendingEntrySpecies();
  if (pendingEntry.length) markEntryHintsSeen(pendingEntry);
  s.bookOpen = true;
  s.bookBlankIdx = s.bookOpenCount % BLANK_CARD_LINES.length;
  s.bookOpenCount += 1;
  // 新卡定位高亮：按 book 顺序取第一张未见已盛开卡（一次只高亮一张）
  const pendingCards = pendingCardSpecies();
  s.bookNewSpecies = pendingCards.length ? pendingCards[0] : null;
  s.ui.bookOverlay.hidden = false;
  s.ui.bookOverlay.classList.add('bloom-book--show');
  updateBookTip(s);
  renderBook();
  if (s.bookNewSpecies) scrollBookCardIntoView(s, s.bookNewSpecies);
  track('bloom_book_opened', { count: Array.isArray(snap && snap.book) ? snap.book.length : 0, via: viaKey });
}

function closeBook() {
  const s = stage;
  if (!s) return;
  if (s.view) closeShowcase();
  // 关闭花谱仍未点开高亮卡：记为已见（多张未见下次打开轮下一张）
  if (s.bookNewSpecies) {
    markCardHintSeen(s.bookNewSpecies);
    s.bookNewSpecies = null;
  }
  s.bookOpen = false;
  s.ui.bookOverlay.hidden = true;
  s.ui.bookOverlay.classList.remove('bloom-book--show');
  updateBookTip(s);
}

/* ----- 种子袋（土面摇袋 → 开袋 → 落土 → 揭晓）----- */

const SEEDBAG_SHAKE_MS = 480;
const SEEDBAG_OPEN_MS = 200;
const SEEDBAG_FALL_MS = 400;
const SEEDBAG_BOUNCE_MS = 140;
const SEED_REVEAL_MS = 1800;

function setSeedbagDraw(s, state) {
  s.seedbagDraw = state;
  if (s.el) s.el.dataset.seedbagDraw = state || 'idle';
}

function dismissSeedReveal(s) {
  if (!s) return;
  cancelStageTimer(s, s.revealTimer);
  s.revealTimer = 0;
  if (s.ui.reveal) {
    s.ui.reveal.hidden = true;
    s.ui.revealTitle.textContent = '';
    s.ui.revealLang.textContent = '';
  }
  if (s.seedbagDraw === 'reveal') {
    setSeedbagDraw(s, null);
    // 高度锁保持到揭晓收起：落土→揭晓期间土堆/新种子坐标全程一致（去掉未解锁余量行后，
    // 种子袋静置与揭晓后的信息区高度差约 13px，若揭晓时就解锁，落点与新种子会错位）。
    unlockGardenHeight(s);
    if (s.P) s.P.ambScale = readAmbScale(s.plantHost);
  }
}

function showSeedReveal(s, sp) {
  setSeedbagDraw(s, 'reveal');
  s.ui.revealTitle.textContent = `种子袋开出「${sp.name}」`;
  s.ui.revealLang.textContent = `花语 · ${sp.language}`;
  s.ui.reveal.hidden = false;
  cancelStageTimer(s, s.revealTimer);
  s.revealTimer = stageTimeout(s, () => {
    s.revealTimer = 0;
    if (stage === s) dismissSeedReveal(s);
  }, SEED_REVEAL_MS);
}

function bagMouthPoint(s) {
  const svg = s.ui.seedbagSvg;
  const gr = s.garden.getBoundingClientRect();
  try {
    const ctm = svg.getScreenCTM();
    if (ctm) {
      const pt = svg.createSVGPoint();
      pt.x = 70;
      pt.y = 44;
      const q = pt.matrixTransform(ctm);
      return { x: q.x - gr.left, y: q.y - gr.top };
    }
  } catch (_e) { /* fallthrough */ }
  const r = svg.getBoundingClientRect();
  return { x: r.left + r.width / 2 - gr.left, y: r.top + r.height * 0.3 - gr.top };
}

/** 袋口舞台内坐标（给 Canvas FX 池用；种子袋动画本身用 garden 内坐标） */
function bagMouthStagePoint(s) {
  const pt = bagMouthPoint(s);
  const gr = s.garden.getBoundingClientRect();
  const sr = s.el.getBoundingClientRect();
  return { x: pt.x + (gr.left - sr.left), y: pt.y + (gr.top - sr.top) };
}

function clearSeedbagShow(s) {
  if (!s) return;
  unlockGardenHeight(s);
  cancelStageTimer(s, s.seedbagTimer);
  s.seedbagTimer = 0;
  if (s.seedFallRaf) {
    cancelAnimationFrame(s.seedFallRaf);
    s.seedFallRaf = 0;
  }
  if (s.seedFlyEl && s.seedFlyEl.parentNode) s.seedFlyEl.parentNode.removeChild(s.seedFlyEl);
  s.seedFlyEl = null;
  s.seedbagLandedDone = false;
  s.pendingSeedData = null;
  if (s.ui.seedbagBtn) s.ui.seedbagBtn.classList.remove('is-shaking', 'is-opening');
  if (s.fx) s.fx.clearFx();
  setSeedbagDraw(s, null);
}

function finalizeSeedbagShow(s, data) {
  if (stage !== s) return;
  const sp = SPECIES[data.drawn] || SPECIES.rose;
  cancelStageTimer(s, s.seedbagTimer);
  s.seedbagTimer = 0;
  if (s.seedFlyEl && s.seedFlyEl.parentNode) s.seedFlyEl.parentNode.removeChild(s.seedFlyEl);
  s.seedFlyEl = null;
  s.seedbagLandedDone = false;
  s.pendingSeedData = null;
  s.ui.seedbagBtn.classList.remove('is-shaking', 'is-opening');
  s.busy = false;
  // 先切到 reveal（不 hold 舞台），再按最新快照同步出土新种子/植株并显示揭晓
  // 花区高度锁保持到揭晓收起（dismissSeedReveal / clearSeedbagShow），揭晓期间土堆坐标不漂移
  showSeedReveal(s, sp);
  syncStage();
}

function tryFinishSeedbagShow(s) {
  if (stage !== s || !s.seedbagLandedDone) return;
  const data = s.pendingSeedData;
  if (!data || !data.ok || !data.drawn) return;
  finalizeSeedbagShow(s, data);
}

function enterSeedbagOpening(s) {
  if (stage !== s || s.seedbagDraw !== 'shaking') return;
  setSeedbagDraw(s, 'opening');
  s.ui.seedbagBtn.classList.remove('is-shaking');
  s.ui.seedbagBtn.classList.add('is-opening');
  const mouth = bagMouthPoint(s);
  s.seedbagMouthPoint = mouth;
  if (s.fx) {
    const anchors = feedAnchors(s);
    anchors.mouth = bagMouthStagePoint(s);
    // 开袋 200ms + 种子下落 400ms 后落地：土面涟漪 / 土屑推迟到落地时刻（与种子袋动画同拍）
    s.fx.playSeedBagOpen(anchors, { landDelayMs: SEEDBAG_OPEN_MS + SEEDBAG_FALL_MS });
  }
  s.seedbagTimer = stageTimeout(s, () => enterSeedbagFalling(s), SEEDBAG_OPEN_MS);
}

function enterSeedbagFalling(s) {
  if (stage !== s || s.seedbagDraw !== 'opening') return;
  setSeedbagDraw(s, 'falling');
  const from = bagMouthPoint(s);
  const to = soilTopPoint(s) || s.seedbagSoilPoint || { x: from.x, y: from.y + 80 };
  s.seedbagMouthPoint = from;
  s.seedbagSoilPoint = to;
  const el = document.createElement('div');
  el.className = 'bloom-stage__seedflight';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<svg viewBox="0 0 16 20" xmlns="${NS}" aria-hidden="true">
    <path d="M8,1.5 C12.8,3.2 14.6,10 8,17.2 C1.4,10 3.2,3.2 8,1.5 Z" fill="#6e4f38" stroke="#6e4f38" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M8,1.5 C12.8,3.2 14.6,10 8,17.2 C1.4,10 3.2,3.2 8,1.5 Z" fill="#cfa67c"/>
    <path d="M8,1.5 C12.8,3.2 14.6,10 8,17.2 Z" fill="#a9825c"/>
    <path d="M5.4,6.2 C6.2,4.6 7.2,3.6 8,3.2" fill="none" stroke="#f3dec4" stroke-width="1.4" stroke-linecap="round"/>
  </svg>`;
  el.style.transform = `translate(${from.x.toFixed(1)}px, ${from.y.toFixed(1)}px) translate(-50%, -50%) rotate(0deg)`;
  s.garden.appendChild(el);
  s.seedFlyEl = el;
  const start = performance.now();
  const DUR = SEEDBAG_FALL_MS;
  const BOUNCE = SEEDBAG_BOUNCE_MS;
  const dx = to.x - from.x;
  const arc = clampN(Math.abs(dx) * 0.35 + 34, 26, 72);
  const step = (now) => {
    if (stage !== s || (s.seedbagDraw !== 'falling' && s.seedbagDraw !== 'landed')) {
      s.seedFallRaf = 0;
      return;
    }
    const elapsed = now - start;
    if (elapsed < DUR) {
      const u = clamp01(elapsed / DUR);
      const x = from.x + dx * u;
      const y = from.y + (to.y - from.y) * u - arc * 4 * u * (1 - u);
      const rot = 14 + 320 * u;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${rot.toFixed(1)}deg)`;
      s.seedFallRaf = requestAnimationFrame(step);
      return;
    }
    if (s.seedbagDraw === 'falling') {
      setSeedbagDraw(s, 'landed');
    }
    const tb = elapsed - DUR;
    if (tb < BOUNCE) {
      const v = clamp01(tb / BOUNCE);
      const bounce = -4.2 * Math.sin(Math.PI * v) * (1 - v * 0.35);
      const sx = 1 - 0.14 * Math.sin(Math.PI * v);
      el.style.transform = `translate(${to.x.toFixed(1)}px, ${(to.y + bounce).toFixed(1)}px) translate(-50%, -50%) rotate(14deg) scale(${sx.toFixed(3)},${(1 / sx).toFixed(3)})`;
      s.seedFallRaf = requestAnimationFrame(step);
      return;
    }
    s.seedFallRaf = 0;
    el.style.transform = `translate(${to.x.toFixed(1)}px, ${to.y.toFixed(1)}px) translate(-50%, -50%) rotate(14deg)`;
    s.seedbagLandedDone = true;
    tryFinishSeedbagShow(s);
  };
  s.seedFallRaf = requestAnimationFrame(step);
}

async function onSeedbagOpen(options = {}) {
  const s = stage;
  if (!s || s.busy || !snap) return;
  const fromDone = !!(options && options.fromDone);
  const st0 = snap.state || {};
  if (s.archiveState !== 'idle') return;
  if (s.seedbagDraw && s.seedbagDraw !== 'reveal') return;
  if (fromDone) {
    // 终局态后续新增花种：由「新花到了 · 种下新花」触发（首页种子袋不可见）
    if (st0.phase !== 'done' || (Number(snap.lockedCount) || 0) <= 0) return;
  } else if (st0.phase !== 'seedbag' || s.seedbagDraw) {
    return;
  }
  dismissSeedReveal(s);
  s.busy = true;

  // 降级通道 / 终局后再开新花（种子袋不可见）/ 已无未解锁品种的边界态：
  // 不播摇袋/抛物线，直接走 RPC，瞬时落到新植株或终局 + 结果文案
  if (!s.motion || fromDone || (Number(snap.lockedCount) || 0) <= 0) {
    try {
      const data = await db.bloomOpenSeedbag();
      if (data && data.ok && data.drawn) track('bloom_seedbag_opened', { species: data.drawn });
      if (stage !== s) return;
      s.busy = false;
      if (!data) { syncStage(); return; }
      applySnapshot(data);
      if (stage !== s) return;
      if (data.ok && data.drawn) {
        const sp = SPECIES[data.drawn] || SPECIES.rose;
        showSeedReveal(s, sp);
      } else if (data.reason === 'empty_pool') {
        showBloomHint('花谱已经齐啦');
      }
    } catch (e) {
      console.warn('[bloom] 打开种子袋失败（已忽略）:', e && e.message);
      if (stage === s) {
        s.busy = false;
        syncStage();
        refreshBloomState();
      }
    }
    return;
  }

  // 动效通道：立即开始摇袋（不等 RPC）；期间 applySnapshot 只更新全局快照、不提前让新植株上台
  lockGardenHeight(s);
  setSeedbagDraw(s, 'shaking');
  s.seedbagStart = performance.now();
  s.seedbagLandedDone = false;
  s.pendingSeedData = null;
  positionSeedbag(s);
  s.ui.seedbagBtn.classList.remove('is-opening');
  s.ui.seedbagBtn.classList.add('is-shaking');
  s.seedbagTimer = stageTimeout(s, () => enterSeedbagOpening(s), SEEDBAG_SHAKE_MS);

  let data = null;
  try {
    data = await db.bloomOpenSeedbag();
  } catch (e) {
    console.warn('[bloom] 打开种子袋失败（已忽略）:', e && e.message);
    if (stage === s) {
      clearSeedbagShow(s);
      s.busy = false;
      syncStage();
      refreshBloomState();
    }
    return;
  }
  if (data && data.ok && data.drawn) track('bloom_seedbag_opened', { species: data.drawn });
  if (stage !== s) return;
  if (!data) {
    clearSeedbagShow(s);
    s.busy = false;
    syncStage();
    return;
  }
  applySnapshot(data);
  if (stage !== s) return;
  if (!data.ok) {
    const reason = data.reason;
    clearSeedbagShow(s);
    s.busy = false;
    syncStage();
    if (reason === 'empty_pool') showBloomHint('花谱已经齐啦');
    return;
  }
  if (!data.drawn) {
    clearSeedbagShow(s);
    s.busy = false;
    syncStage();
    return;
  }
  s.pendingSeedData = data;
  tryFinishSeedbagShow(s);
}

/* ----- 手动浇灌 ----- */

async function onFeedClick(kind) {
  const s = stage;
  if (!s || s.busy || !snap) return;
  if (s.archiveState !== 'idle') return;
  if (s.seedbagDraw && s.seedbagDraw !== 'reveal') return;
  dismissSeedReveal(s);
  const st = snap.state || {};
  const wallet = snap.wallet || { water: 0, fertilizer: 0 };
  const bal = kind === 'water' ? Number(wallet.water) || 0 : Number(wallet.fertilizer) || 0;
  if (st.phase !== 'planted') {
    // 无植株：置灰按钮仍可点，只给提示不调 RPC
    if (st.phase === 'done') {
      const hasNewSpecies = (Number(snap.lockedCount) || 0) > 0;
      showBloomHint(hasNewSpecies ? '先种下新花吧' : '新花还在路上，先歇一歇吧');
    } else {
      showBloomHint('还没种花呢，先种下一朵吧');
    }
    return;
  }
  if ((Number(st.nutrients) || 0) >= NUTRIENT_MAX) {
    showBloomHint('花开好了，先收进花谱吧');
    return;
  }
  if (bal <= 0) {
    showBloomHint(feedHintFor(kind));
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
        // 双端竞态：服务端拒绝时与前端零余额早退复用同一 helper，不维护第二份文案
        showBloomHint(feedHintFor(kind));
      }
      return;
    }
    track('bloom_fed', { type: kind, grew });
    if (s.motion) {
      // 有没有跨阶段都播浇灌/施肥轻特效；跨阶段额外叠花头柔光
      playFeedFx(s, kind, grew);
      if (kind === 'water') s.sv -= 5.5; // 水滴：植株轻弹
      else {
        s.sv -= 3.6; // 花肥：植株轻弹 + 叶片轻抬（独立弹簧）
        s.lv += 15;
      }
      if (grew) s.sv -= 3.0;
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
  if (!s || s.busy) return;
  if (s.archiveState !== 'idle') return;
  if (s.seedbagDraw && s.seedbagDraw !== 'reveal') return;
  dismissSeedReveal(s);
  s.busy = true;
  try {
    const data = await db.bloomTestReset();
    if (!data) return;
    // 测试重置同时清掉当前账号的本机新花引导记录，让新花提示可重复验证
    resetHintRecord();
    applySnapshot(data);
    if (stage === s) {
      showBloomHint('已重置：养分清零，水滴/花肥各 60');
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
  if (giftSheet) {
    closeGiftSheet();
    return;
  }
  if (giftReveal) {
    if (!giftReveal.busy) hideGiftReveal();
    return;
  }
  if (!stage) return;
  if (stage.view) {
    closeShowcase();
    return;
  }
  if (stage.archiveState === 'note') {
    finishArchiveNote(stage);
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
  if (stage.gardenLock) relockGardenHeight(stage);
  if (stage.ui.seedbag && !stage.ui.seedbag.hidden) positionSeedbag(stage);
}

export function openBloomStage(speciesId = 'rose') {
  if (stage) return;
  const fallback = snap && snap.state && SPECIES[snap.state.species] ? snap.state.species : (SPECIES[speciesId] ? speciesId : 'rose');
  stage = buildStage(fallback);
  const s = stage;
  s.openedAt = Date.now();
  const stNow = (snap && snap.state) || {};
  const openPhase = (stNow.phase === 'planted' || stNow.phase === 'seedbag' || stNow.phase === 'done')
    ? stNow.phase : 'planted';
  track('bloom_opened', { phase: openPhase, species: SPECIES[stNow.species] ? stNow.species : 'rose' });
  const view = snap ? entryViewOf(snap) : { species: fallback, g: 0 };
  s.g = view.g;
  s.gTarget = view.g;
  s.gv = 0;
  document.body.style.overflow = 'hidden';

  s.ui.close.addEventListener('click', closeBloomStage);
  if (s.ui.testReset) s.ui.testReset.addEventListener('click', onTestReset);
  // [测试渠道专用·花房测试工具] 挂载季节/时段/访客切换面板（注释顶部 import 后自动失效；发布生产前注释本区块即可）
  if (typeof mountBloomTestTools === 'function') {
    s.testTools = mountBloomTestTools(s.el, {
      getVisitorKind: () => (snap && snap.visitor && snap.visitor.present ? snap.visitor.kind : ''),
      getPartnerId: () => {
        try { return typeof getBloomPartnerId === 'function' ? getBloomPartnerId() : null; } catch (_e) { return null; }
      },
      getUserId: () => {
        try { return typeof getBloomUserId === 'function' ? getBloomUserId() : null; } catch (_e) { return null; }
      },
      onSceneChange: () => { if (stage === s) applyScene(s, true); },
      applyTestVisitorSnapshot: (data) => {
        if (!data) return;
        // 强制置位后清掉本地「已放走」屏蔽与进行中的离场，并无条件拆除旧访客节点：
        // 同一访客重复点 chip 也重建并重播入场一拍（便于反复验收），枯枝由 syncSparrowBranch 维持
        s.visitor.localReleased = false;
        s.visitor.localKind = '';
        s.visitor.localDay = null;
        if (s.visitor.el) removeVisitorNow(s, s.visitor.kind || s.visitor.leaveKind);
        else clearVisitorDom(s);
        applySnapshot(data);
        if (stage === s) applyScene(s, true);
      },
      replayCare: () => { if (stage === s) startCareOnce(s); },
      showHint: showBloomHint,
    });
  }
  // [/测试渠道专用·花房测试工具]
  s.ui.bookBtn.addEventListener('click', () => { if (stage && !stage.bookOpen) openBook('icon'); });
  s.ui.bookTip.addEventListener('click', () => { if (stage && !stage.bookOpen) openBook('bubble'); });
  s.ui.bookBack.addEventListener('click', () => { if (stage) closeBook(); });
  s.ui.seedbagBtn.addEventListener('click', () => onSeedbagOpen());
  s.ui.archiveAction.addEventListener('click', triggerArchive);
  s.ui.doneAction.addEventListener('click', () => {
    if (!stage || stage.busy) return;
    if (stage.archiveState !== 'idle') return;
    if (stage.seedbagDraw && stage.seedbagDraw !== 'reveal') return;
    if (snap && snap.state && snap.state.phase === 'done' && (Number(snap.lockedCount) || 0) > 0) {
      onSeedbagOpen({ fromDone: true });
    } else {
      openBook('done');
    }
  });
  s.ui.note.addEventListener('click', () => {
    if (stage === s && s.archiveState === 'note') finishArchiveNote(s);
  });
  s.ui.reveal.addEventListener('click', () => {
    if (stage === s) dismissSeedReveal(s);
  });
  s.ui.waterBtn.addEventListener('click', () => onFeedClick('water'));
  s.ui.fertBtn.addEventListener('click', () => onFeedClick('fertilizer'));
  s.ui.bookList.addEventListener('click', (e) => {
    const tgt = e.target;
    const card = tgt && tgt.closest ? tgt.closest('.bloom-book__card[data-status="bloomed"]') : null;
    if (card && card.dataset.species) openShowcase(card.dataset.species);
  });
  s.ui.bookList.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target && e.target.closest ? e.target.closest('.bloom-book__card[data-status="bloomed"]') : null;
    if (card && e.target === card && card.dataset.species) {
      e.preventDefault();
      openShowcase(card.dataset.species);
    }
  });
  s.ui.viewClose.addEventListener('click', () => { if (stage) closeShowcase(); });
  s.ui.viewReplay.addEventListener('click', onViewReplay);
  // 盛开播放中点花图可立即跳到终态
  s.ui.viewArt.addEventListener('click', () => {
    const v = stage && stage.view;
    if (!v || !v.playing) return;
    v.openVal = 1;
    v.playing = false;
    v.state = 'bloom';
    v.playStart = 0;
    paintShowcase(stage, stage.motion ? performance.now() : 0);
  });
  s.ui.view.addEventListener('click', (e) => {
    // 双击已盛开卡的落点可能落在刚出现的背板上：打开后 320ms 内忽略背板点击防误关
    if (e.target === s.ui.view && stage && stage.view
        && performance.now() - stage.view.openedAt >= 320) closeShowcase();
  });
  // 赏花「送一朵花」→ 送花小面板（预填当前赏花品种）
  s.ui.viewActions.addEventListener('click', (e) => {
    const tgt = e.target;
    const btn = tgt && tgt.closest ? tgt.closest('[data-act="open-send"]') : null;
    if (!btn) return;
    const v = stage && stage.view;
    if (!v) return;
    openGiftSheet(v.speciesId, 'showcase');
  });
  // 四时场景：星星（氛围彩蛋）/ 访客（共享一只，先点先得）/ 余温痕迹（DOM 轻点读一句）
  s.ui.stars.addEventListener('click', onStarClick);
  s.ui.eggs.addEventListener('click', onEggClick);
  s.ui.warmthLayer.addEventListener('click', onWarmthClick);
  applyScene(s, true);
  scheduleSceneTick(s);

  document.addEventListener('keydown', onStageKey);
  window.addEventListener('resize', onStageResize);
  requestAnimationFrame(() => {
    if (!stage) return;
    stage.el.classList.add('bloom-stage--show');
    if (!stage.ui.seedbag.hidden) positionSeedbag(stage);
  });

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
  closeGiftSheet();
  hideGiftReveal();
  track('bloom_closed', { dwell_ms: Math.max(0, Math.round(Date.now() - (s.openedAt || Date.now()))) });
  if (s.raf) cancelAnimationFrame(s.raf);
  if (s.view && s.view.raf) cancelAnimationFrame(s.view.raf);
  if (s.view) s.view.open = false;
  // 关闭舞台时若还有未处理的新卡高亮，也记为已见
  if (s.bookNewSpecies) {
    markCardHintSeen(s.bookNewSpecies);
    s.bookNewSpecies = null;
  }
  clearStageTimers(s);
  document.removeEventListener('keydown', onStageKey);
  window.removeEventListener('resize', onStageResize);
  document.body.style.overflow = '';
  stage = null;
  if (typeof window !== 'undefined' && window.__bloomCanvasFx === s.fx) window.__bloomCanvasFx = null;
  setBloomVisitorFx(null);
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
export function initBloom(options = {}) {
  if (options && typeof options.getCurrentUserId === 'function') {
    getBloomUserId = options.getCurrentUserId;
  }
  if (options && typeof options.getPartnerId === 'function') {
    getBloomPartnerId = options.getPartnerId;
  }
  if (options && typeof options.displayOf === 'function') {
    displayOfUser = options.displayOf;
  }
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
  // 送花面板/收花卡的 Escape 拦截（捕获阶段，优先于花房自己的 onStageKey）
  document.addEventListener('keydown', onGiftOverlayKey, true);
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
    if (document.visibilityState === 'visible') {
      refreshBloomState();
      if (stage) applyScene(stage, false);
    }
  });
  window.addEventListener('beforeunload', () => {
    try {
      if (bloomChannel) supabase.removeChannel(bloomChannel);
      if (giftChannel) supabase.removeChannel(giftChannel);
    } catch (_e) { /* cleanup 失败不应阻塞卸载 */ }
    if (rtTimer) clearTimeout(rtTimer);
  });
}
