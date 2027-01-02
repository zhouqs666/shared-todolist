#!/usr/bin/env node
/**
 * 花房静态源码/SQL/CSS 守卫（PR 门禁 Node 回归，P1 分层下沉自 hashes 夜间 test_bloom_stage.py §16）。
 *
 * 背景（2026-12-28 P1 分层）：夜间 `test_bloom_stage.py` 的 §16 是纯静态读文件 + 字符串/正则断言
 * （约 1000 行 / 33 checks），不依赖登录、测试库、浏览器或 Realtime。按 docs/nightly-regression.md
 * §6.1 决策树第 1 层「纯逻辑 / 静态一致性 → Node 测试」，全部下沉到本文件（原覆盖逐条保留），
 * 夜间 E2E 只保留跨页 + 真实测试库 + 双账号 Realtime 的核心旅程。
 *
 * 覆盖：
 *   ① bloom.js / 新增花种模块 / kit 静态守卫（无定时器、无 console.error/Math.random、五组导出、开瓣固定角、
 *      迷你图标定位、顶栏入口无计时器、文案新旧取舍、写实开瓣/裂缝/土堆/五层叶片/土屑）
 *   ② style.css 守卫（e2e-stable 冻帧、新/旧选择器与 keyframes、旧 FX 清理、四时/云带/天光/环境光/寒雀/蝴蝶/
 *      萤火虫/余温/浮粒、降级静态、reduced-motion、白名单 39 条与动画名）
 *   ③ 迁移 SQL 守卫（花种目录两迁移 30 行一致性、终局清理、花礼与照料、来访者、测试置位、测试重置 + RLS 探针）
 *   ④ 来访者纯逻辑、测试工具面板、埋点事件、归心弧线、Canvas 动效运行时、心意双形态静态守卫
 *
 * 用法：node scripts/test_bloom_static_guards.mjs
 * 纯只读静态文件（不启动浏览器/不连库/不出网）。
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let passed = 0;
let failed = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`  OK ${name}`);
  } else {
    failed++;
    failures.push(`${name}${detail ? ` —— ${detail}` : ''}`);
    console.error(`  FAIL ${name}${detail ? ` —— ${detail}` : ''}`);
  }
}
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const hasAll = (src, arr) => arr.every((t) => src.includes(t));
const hasNone = (src, arr) => arr.every((t) => !src.includes(t));
const countOcc = (src, sub) => src.split(sub).length - 1;
const stripSqlComments = (src) => src.replace(/--[^\n]*/g, '');

const SPECIES_ORDER = [
  'rose', 'tulip', 'lily', 'sunflower', 'bellflower',
  'cherry_blossom', 'peony', 'hydrangea', 'carnation', 'daisy',
  'lavender', 'lily_of_the_valley', 'hyacinth', 'iris', 'calla_lily',
  'camellia', 'gardenia', 'jasmine', 'peach_blossom', 'plum_blossom',
  'osmanthus', 'kapok', 'poppy', 'cosmos', 'dahlia',
  'pansy', 'forget_me_not', 'baby_breath', 'hibiscus', 'violet',
];
const SPECIES_META = {
  rose: ['玫瑰', '偏爱 · 爱'],
  tulip: ['郁金香', '温柔且热烈'],
  lily: ['百合', '长久顺遂'],
  sunflower: ['向日葵', '向着你'],
  bellflower: ['桔梗', '真诚永恒'],
  cherry_blossom: ['樱花', '希望 · 纯真'],
  peony: ['牡丹', '圆满 · 富贵'],
  hydrangea: ['绣球', '团聚 · 希望'],
  carnation: ['康乃馨', '温暖 · 牵挂'],
  daisy: ['雏菊', '藏在心底的爱'],
  lavender: ['薰衣草', '静候 · 等待爱情'],
  lily_of_the_valley: ['铃兰', '幸福归来'],
  hyacinth: ['风信子', '重生的爱'],
  iris: ['鸢尾', '想念你'],
  calla_lily: ['马蹄莲', '纯洁无瑕'],
  camellia: ['山茶', '谦逊 · 理想的爱'],
  gardenia: ['栀子', '永恒的爱 · 约定'],
  jasmine: ['茉莉', '清芬 · 忠贞'],
  peach_blossom: ['桃花', '爱情的俘虏'],
  plum_blossom: ['梅花', '坚强 · 高洁'],
  osmanthus: ['桂花', '收获 · 吉祥'],
  kapok: ['木棉', '珍惜身边的人'],
  poppy: ['虞美人', '安慰 · 遗忘'],
  cosmos: ['波斯菊', '少女的纯情'],
  dahlia: ['大丽花', '华丽 · 大吉大利'],
  pansy: ['三色堇', '思念 · 快乐'],
  forget_me_not: ['勿忘我', '永恒的记忆'],
  baby_breath: ['满天星', '清纯 · 关怀'],
  hibiscus: ['木槿', '温柔的坚持'],
  violet: ['紫罗兰', '永恒的美与爱'],
};
const NEW_SPECIES = SPECIES_ORDER.slice(5);

console.log('\n=== 花房静态源码/SQL/CSS 守卫（原 test_bloom_stage.py §16 下沉）===\n');

/* ───────────── ① bloom.js / 花种模块 / kit ───────────── */
const bloomSrc = read('public/js/bloom.js');
const entryMarker = '/* ───────────────────────── 顶栏入口';
const entryIdx = bloomSrc.lastIndexOf(entryMarker);
const entrySrc = entryIdx >= 0 ? bloomSrc.slice(entryIdx) : '';
check('bloom.js 无 setInterval 调用', !/\bsetInterval\s*\(/.test(bloomSrc));
check('bloom.js 无 console.error 调用（入账/同步失败只 warn 或静默）', !bloomSrc.includes('console.error'));

const moduleFiles = ['bloom-species-kit.js', 'bloom-species-blossom.js', 'bloom-species-garden.js',
  'bloom-species-wild.js', 'bloom-species-cluster.js', 'bloom-species-elegant.js'];
const moduleSrcs = {};
for (const fn of moduleFiles) moduleSrcs[fn] = read(`public/js/${fn}`);
const speciesModuleSrcs = Object.fromEntries(Object.entries(moduleSrcs).filter(([fn]) => fn !== 'bloom-species-kit.js'));
const modBad = [];
for (const [fn, src] of Object.entries(moduleSrcs)) {
  if (/\bsetInterval\s*\(/.test(src)) modBad.push(`${fn}:setInterval`);
  if (src.includes('console.error')) modBad.push(`${fn}:console.error`);
  if (/\bMath\.random\s*\(/.test(src)) modBad.push(`${fn}:Math.random`);
  if (fn !== 'bloom-species-kit.js') {
    if (src.includes('opacity=')) modBad.push(`${fn}:opacity=`);
    if (src.includes('id="')) modBad.push(`${fn}:id="`);
    if (src.includes('url(#')) modBad.push(`${fn}:url(#`);
  }
}
check('新增 25 种模块与 kit 静态守卫：无 setInterval / console.error / Math.random 调用；5 个花种模块无 opacity= 实体透明、无 id="…"（赏花 bv- 可安全替换）、无 url(# 渐变引用（纯色填充）',
  modBad.length === 0, modBad.join('; '));

const exportBad = [];
for (const [fn, src] of Object.entries(speciesModuleSrcs)) {
  for (const name of ['foliage', 'leafShapes', 'flowers', 'species', 'showcaseCam']) {
    if (!src.includes(`export const ${name} =`)) exportBad.push(`${fn}:${name}`);
  }
}
check('5 个新花种模块（blossom/garden/wild/cluster/elegant）均导出 foliage / leafShapes / flowers / species / showcaseCam 五组配置，供 bloom.js 按 SQL sort_order 合并',
  exportBad.length === 0 && Object.keys(speciesModuleSrcs).length === 5, JSON.stringify(exportBad));

const kitSrc = moduleSrcs['bloom-species-kit.js'];
check('新增花种开瓣静态守卫（kit）：花瓣 transform 第一段固定 rotate(${p.a.toFixed(2)})（径向+穗状两处）、无 rotate(…×open) 风车旋转；花瓣/壳/花心/花萼带 data-part / data-layer / data-angle 钩子',
  !/rotate\([^)]*\*\s*open/.test(kitSrc)
  && countOcc(kitSrc, 'rotate(${p.a.toFixed(2)})') >= 2
  && countOcc(kitSrc, 'data-angle') >= 4
  && ['petal', 'shell', 'core', 'calyx-piece'].every((part) => kitSrc.includes(`'data-part': '${part}'`) || kitSrc.includes(`data-part="${part}"`)),
  `fixedRot=${countOcc(kitSrc, 'rotate(${p.a.toFixed(2)})')}`);

const kitBudA = kitSrc.indexOf('export function miniBudMarkup');
const kitBloomA = kitSrc.indexOf('export function miniBloomMarkup');
const kitBuildA = kitSrc.indexOf('export function buildEntryArt');
const kitBudSeg = kitBudA >= 0 && kitBudA < kitBloomA ? kitSrc.slice(kitBudA, kitBloomA) : '';
const kitBloomSeg = kitBloomA >= 0 && kitBloomA < kitBuildA ? kitSrc.slice(kitBloomA, kitBuildA) : '';
const kitBuildSeg = kitBuildA >= 0 ? kitSrc.slice(kitBuildA) : '';
const absMiniRe = /translate\(\s*23\s*,/;
check('顶栏迷你图标静态守卫（kit）：miniBudMarkup / miniBloomMarkup 内不得出现绝对坐标 translate(23,…)；定位只由 buildEntryArt 统一施加（axisX + miniBud/miniFlower）',
  kitBudSeg.length > 0 && kitBloomSeg.length > 0
  && !absMiniRe.test(kitBudSeg) && !absMiniRe.test(kitBloomSeg)
  && kitBuildSeg.includes('MINI_ENTRY.axisX')
  && kitBuildSeg.includes('data-role="miniBud"')
  && kitBuildSeg.includes('data-role="miniFlower"')
  && kitBuildSeg.includes('scale(${bloomS})'),
  `budSeg=${kitBudSeg.length} bloomSeg=${kitBloomSeg.length}`);

check('顶栏迷你图标静态守卫（kit）：径向花头按 miniRadialSpan 等比归一到统一半径 + 描边对比度保底 miniLine；穗状/簇生由 flowerCfg.tiers 同源生成',
  kitBloomSeg.includes('miniRadialSpan(')
  && kitBloomSeg.includes('scale(${k.toFixed(4)})')
  && kitSrc.includes('miniLine(') && kitSrc.includes('export function miniLine(')
  && kitBloomSeg.includes('miniSpikeSeeds(flowerCfg)')
  && kitBloomSeg.includes('miniClusterSeeds(flowerCfg)')
  && kitSrc.includes('function miniTierFlorets('),
  '缺失归一化/对比度/花序同源守卫关键字');

const timerRes = [/\brequestAnimationFrame\s*\(/, /\bsetInterval\s*\(/, /\bsetTimeout\s*\(/];
check('顶栏入口段无 rAF / setInterval / setTimeout 调用',
  entrySrc.length > 0 && timerRes.every((re) => !re.test(entrySrc)),
  JSON.stringify(timerRes.filter((re) => entrySrc && re.test(entrySrc)).map(String)));

const cssSrc = read('public/css/style.css');
check('bloom.js 新文案/旧结构守卫：有「盛开于」「收进花谱」「已入谱」「种子袋开出「」「点开种子袋，看看下一朵是什么花」「noteStamp」「正在生长」「再看一次盛开」及终局/气泡/赏花/新卡新文案；无「尚未入谱」「首次盛开」「轻触花朵，收进花谱」「盛开 ${…} 次」模板、无 bloomhint/旧入谱卡/次数 DOM；无 choosing/chooser/bookDot/自选「种这株」/「去花谱挑一株」/newUnlock/book_seen_at/旧选种与金点方法/seedfall 残留',
  !bloomSrc.includes('尚未入谱') && !bloomSrc.includes('首次盛开')
  && !bloomSrc.includes('bloom-book__count') && !bloomSrc.includes('bloomhint')
  && !bloomSrc.includes('轻触花朵，收进花谱') && !bloomSrc.includes('第 1 次入谱')
  && !bloomSrc.includes('bloom-archive') && !bloomSrc.includes('data-role="archive"')
  && !/盛开\s*\$\{[^}]*\}\s*次/.test(bloomSrc)
  && !bloomSrc.includes('choosing') && !bloomSrc.includes('chooser')
  && !bloomSrc.includes('bookDot') && !bloomSrc.includes('bloom-stage__chooser')
  && !bloomSrc.includes('bloom-book__pick') && !bloomSrc.includes('种这株')
  && !bloomSrc.includes('去花谱挑一株') && !bloomSrc.includes('花开好了，去花谱挑一株，种下下一朵吧')
  && !bloomSrc.includes('newUnlock') && !bloomSrc.includes('book_seen_at')
  && !bloomSrc.includes('bloomChooseSpecies') && !bloomSrc.includes('bloomMarkBookSeen')
  && !bloomSrc.includes('seedfall') && !bloomSrc.includes('bloom-fx--seedfall')
  && hasAll(bloomSrc, [
    '盛开于', '收进花谱', '已入谱', '种子袋开出「',
    '点开种子袋，看看下一朵是什么花', 'noteStamp', '正在生长', '再看一次盛开',
    '花谱已齐', '这一批花都开好了，更多新花正在来的路上', '去花谱赏花',
    '新花还在路上，先歇一歇吧', '先种下新花吧', '新花到了',
    '新的花种到啦，种下这一朵吧', '新花到了 · 种下新花', '花谱已经齐啦',
    '你们的花开好啦 · 去赏花 ›', '开好啦 · 去赏花 ›', '赏花 ›',
    'youai_bloom_hints_v1', 'bloom-book__card--new', 'bloom-stage__book-tip',
    'data-role="bookTip"', 'data-role="doneAction"', 'bloom-stage__book--lit',
    'bloom-book__go',
  ]),
  `oldText=${bloomSrc.includes('尚未入谱')} first=${bloomSrc.includes('首次盛开')} hint=${bloomSrc.includes('轻触花朵，收进花谱')} `
  + `choosing=${bloomSrc.includes('choosing')} chooser=${bloomSrc.includes('chooser')} bookDot=${bloomSrc.includes('bookDot')} `
  + `pick=${bloomSrc.includes('bloom-book__pick')} newUnlock=${bloomSrc.includes('newUnlock')} seen=${bloomSrc.includes('book_seen_at')} `
  + `seedfall=${bloomSrc.includes('seedfall')}`);

check('30 种 + 提示优化文案守卫：可见文案统一「花肥」无「化肥」；无旧「去花谱挑一株」自选文案/旧「还有 N 种未解锁」/bagMeta/旧提示；新提示文案与「你们的花」新品化齐全；bloom.js 导出 createBloomProbe 测试探针',
  !bloomSrc.includes('化肥')
  && !bloomSrc.includes('种未解锁') && !bloomSrc.includes('bagMeta') && !bloomSrc.includes('还有 ')
  && !bloomSrc.includes('今天登录就有 1 滴水啦') && !bloomSrc.includes('新建或完成待办可以攒化肥')
  && !bloomSrc.includes('去花谱挑一株，种下下一朵花')
  && hasAll(bloomSrc, [
    '今天的水滴用光啦，明天登录还会有一滴～',
    '新建或完成待办，都能攒下更多花肥哦',
    '还没种花呢，先种下一朵吧',
    '花开好了，先收进花谱吧',
    '点开种子袋，看看下一朵是什么花',
    '花谱已经齐啦',
    'export function createBloomProbe',
    'NEW_SPECIES_IDS',
  ]),
  `化肥=${bloomSrc.includes('化肥')} bagMeta=${bloomSrc.includes('bagMeta')} 种未解锁=${bloomSrc.includes('种未解锁')}`);

check('写实分层开瓣静态守卫（bloom.js 现有 5 种）：花瓣周向角固定（rotate(${p.a.toFixed(2)}) 四处以上）、无 rotate(…×open) 风车式旋转；花瓣带 data-part/data-angle 标记',
  !/rotate\([^)]*\*\s*open/.test(bloomSrc)
  && countOcc(bloomSrc, 'rotate(${p.a.toFixed(2)})') >= 4
  && countOcc(bloomSrc, 'data-angle') >= 4
  && bloomSrc.includes("'data-part': 'petal'") && bloomSrc.includes("'data-part': 'tepal'")
  && bloomSrc.includes("'data-part': 'ray'") && bloomSrc.includes('data-whorl'),
  `fixedRot=${countOcc(bloomSrc, 'rotate(${p.a.toFixed(2)})')}`);

check('bloom.js 裂缝为弧形分叉路径（无旧直线 X 路径 M150,207 L142.5,203.5），土堆 clipPath 共用 MOUND_D 且裂缝组挂 clip-path，导出 FOLIAGE_PROFILES 与 growthAt',
  !bloomSrc.includes('M150,207 L142.5,203.5')
  && bloomSrc.includes('CRACK_PATHS') && bloomSrc.includes('M145.5,211.6 C')
  && bloomSrc.includes('id="bl-moundClip"') && bloomSrc.includes('url(#bl-moundClip)')
  && bloomSrc.includes('export function growthAt') && bloomSrc.includes('export const FOLIAGE_PROFILES'),
  'crack/moundClip/foliage/growthAt');

const opLines = bloomSrc.split('\n').filter((ln) => ln.includes("setAttribute('opacity'")).map((ln) => ln.trim());
check('3.10.16 视觉收尾静态守卫：无旧 SOIL_CRUMBS/cotylFall/cotylDroop/cotylYellow/flowerAppear/gloss/veins；土屑 4 块实色一次性（CRUMB_TRIGGER_N=4.4/CRUMB_FX_DUR=1.42）；五层叶片钩子与 bl-leafHiG；文案「子叶守在茎基」；setAttribute(\'opacity\') 只用于光效（halo/motes）',
  !bloomSrc.includes('SOIL_CRUMBS')
  && bloomSrc.includes('CRUMB_TRIGGER_N = 4.4') && bloomSrc.includes('CRUMB_FX_DUR = 1.42')
  && bloomSrc.includes("class: 'bl-crumb'")
  && !bloomSrc.includes('cotylFall') && !bloomSrc.includes('cotylDroop')
  && !bloomSrc.includes('cotylYellow') && !bloomSrc.includes('flowerAppear')
  && !bloomSrc.includes('prof.gloss') && !/\bgloss\s*:/.test(bloomSrc)
  && !bloomSrc.includes('prof.veins') && !/\bveins\s*:/.test(bloomSrc)
  && hasAll(bloomSrc, ['bl-leaf__outline', 'bl-leaf__base', 'bl-leaf__lo', 'bl-leaf__light', 'bl-leaf__midrib'])
  && bloomSrc.includes('url(#bl-leafHiG)') && bloomSrc.includes('data-layer')
  && bloomSrc.includes('子叶守在茎基') && !bloomSrc.includes('子叶慢慢退场')
  && opLines.length >= 3 && opLines.every((ln) => ln.includes('halo') || ln.includes('m.el')),
  `opLines=${JSON.stringify(opLines)}`);

const freezeOk = /html\.e2e-stable\s+\.bloom-stage,\s*html\.e2e-stable\s+\.bloom-stage\s*\*,[\s\S]{0,200}?transition-property:\s*none\s*!important;[\s\S]{0,120}?transition-duration:\s*0s\s*!important;/.test(cssSrc);
const oldFxKeyframes = [
  '@keyframes bloom-fx-goldmain', '@keyframes bloom-fx-goldring',
  '@keyframes bloom-fx-bagglow', '@keyframes bloom-fx-bagspark',
  '@keyframes bloom-fx-soilripple', '@keyframes bloom-fx-soilcrumb',
];
check('style.css 守卫：保留 html.e2e-stable .bloom-stage 冻帧规则（transition-property none / duration 0s）、花谱剪影滤镜、赏花弹层、4 张常驻 Canvas（粒子/FX/彩蛋寒雀/归心）与 .bloom-heart-canvas z13305、reduced-motion 静止规则；旧 .bloom-fx-* 键帧全部移除',
  freezeOk
  && cssSrc.includes('.bloom-book__art--silhouette svg') && cssSrc.includes('grayscale(1)')
  && cssSrc.includes('.bloom-view__card')
  && cssSrc.includes('.bloom-particles-canvas') && cssSrc.includes('.bloom-fx-canvas')
  && cssSrc.includes('.bloom-eggs-canvas') && cssSrc.includes('.bloom-sparrow-canvas')
  && cssSrc.includes('.bloom-heart-canvas')
  && /\.bloom-heart-canvas\s*\{[^}]*position:\s*fixed;[\s\S]{0,220}?z-index:\s*13305;/.test(cssSrc)
  && !cssSrc.includes('@keyframes bloom-fx-')
  && hasNone(cssSrc, oldFxKeyframes)
  && cssSrc.includes('html.e2e-stable .bloom-stage--motion .bloom-view')
  && cssSrc.includes('prefers-reduced-motion: reduce'),
  `freeze=${freezeOk}`);

check('style.css 守卫（入谱/种子袋/花笺/终局/气泡/新卡/赏花）：无旧 bloomhint/bloom-archive/bloom-seedbag-float/book-dot/chooser/pick/seedfall 样式；无旧 FX 类与键帧（bloom-fx-- / @keyframes bloom-fx- 均已清除）；新样式/keyframes 齐全（贴土种子袋/呼吸/摇袋/袋口、花笺印章、飞卡、书本金环/轻亮/气泡/终局按钮、赏花常驻「赏花 ›」、新卡金边、揭晓、气泡呼吸与卡片轻亮）；白名单放行花笺/书本/种子袋/FX 池/气泡/新卡',
  !cssSrc.includes('bloomhint') && !cssSrc.includes('bloom-archive') && !cssSrc.includes('bloom-seedbag-float')
  && !cssSrc.includes('.bloom-stage__book-dot') && !cssSrc.includes('.bloom-stage__chooser')
  && !cssSrc.includes('.bloom-book__pick') && !cssSrc.includes('bloom-fx--seedfall')
  && !cssSrc.includes('bloom-fx-seedfall')
  && !cssSrc.includes('bloom-fx--') && !cssSrc.includes('@keyframes bloom-fx-')
  && cssSrc.includes('.bloom-stage__reveal') && cssSrc.includes('cursor: pointer')
  && hasAll(cssSrc, [
    '.bloom-stage__seedbag-btn', '.bloom-stage__archivebtn', '.bloom-stage__note',
    '.bloom-stage__flycard', '.bloom-stage__seedflight', '.bloom-note__stamp',
    '.bloom-stage__book--hit', '.bloom-stage__donebtn',
    '.bloom-stage__book--lit', '.bloom-stage__book-tip',
    '.bloom-book__go', '.bloom-book__card--new',
  ])
  && hasAll(cssSrc, [
    '@keyframes bloom-seedbag-breathe', '@keyframes bloom-seedbag-shake', '@keyframes bloom-seedbag-mouth',
    '@keyframes bloom-note-in', '@keyframes bloom-book-hit', '@keyframes bloom-book-ring',
    '@keyframes bloom-book-tip-breathe', '@keyframes bloom-book-new',
  ])
  && hasAll(cssSrc, [
    'html.e2e-stable .bloom-stage--motion .bloom-stage__note--show',
    'html.e2e-stable .bloom-stage--motion .bloom-stage__book--hit',
    'html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn.is-shaking .bloom-seedbag__bag',
    'html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn.is-opening .bloom-seedbag__mouth',
    'html.e2e-stable .bloom-stage--motion .bloom-stage__book-tip--in',
    'html.e2e-stable .bloom-stage--motion .bloom-book__card--new',
  ])
  && cssSrc.includes('html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn:not(.is-shaking):not(.is-opening) .bloom-seedbag__bag'),
  'css new selectors/keyframes/whitelist');

const baseSql = read('supabase/migration-bloom-gameplay.sql');
const expandSql = read('supabase/migration-bloom-species-expand.sql');
const sqlRows = {};
for (const sqlSrcRaw of [baseSql, expandSql]) {
  for (const m of sqlSrcRaw.matchAll(/\('([a-z0-9_]+)',\s*'([^']+)',\s*(\d+)\)/g)) {
    sqlRows[m[1]] = [m[2], Number(m[3])];
  }
}
const expandCode = stripSqlComments(expandSql);
const expandKeys = [...expandCode.matchAll(/\('([a-z0-9_]+)',\s*'[^']+',\s*(\d+)\)/g)].map((m) => [m[1], m[2]]);
const sqlSorted = Object.entries(sqlRows).sort((a, b) => a[1][1] - b[1][1]);
const sqlExpected = SPECIES_ORDER.map((s, i) => [s, [SPECIES_META[s][0], i + 1]]);
check('SQL 花种目录一致性：两个迁移合计 30 行（初始 5 行 sort_order 1..5 + 扩充 25 行 sort_order 6..30），species_key 顺序与 SPECIES_ORDER 一致、中文名与 SPECIES_META 一致；扩充文件只含 INSERT + ON CONFLICT DO NOTHING（幂等、不改表结构/RPC、不改现有 5 行）',
  Object.keys(sqlRows).length === 30
  && JSON.stringify(sqlSorted) === JSON.stringify(sqlExpected)
  && countOcc(expandCode, 'INSERT INTO bloom_species') === 1
  && expandCode.includes('ON CONFLICT (species_key) DO NOTHING')
  && expandKeys.length === 25
  && JSON.stringify(expandKeys) === JSON.stringify(NEW_SPECIES.map((s, i) => [s, String(i + 6)]))
  && !/\b(CREATE|ALTER|DROP|DELETE|UPDATE|TRUNCATE|REPLACE)\b/.test(expandCode),
  `sqlRows=${Object.keys(sqlRows).length} expand=${expandKeys.length} extra=${JSON.stringify(Object.keys(sqlRows).filter((s) => !SPECIES_META[s]))}`);

const cleanupSql = read('supabase/migration-bloom-terminal-cleanup.sql');
const cleanupCode = stripSqlComments(cleanupSql);
const cleanupRpcs = [...cleanupCode.matchAll(/CREATE OR REPLACE FUNCTION\s+(bloom_[a-z_]+)\s*\(/g)].map((m) => m[1]);
const cleanupFuncPos = cleanupCode.indexOf('CREATE OR REPLACE FUNCTION');
const cleanupRpcCode = cleanupFuncPos >= 0 ? cleanupCode.slice(cleanupFuncPos) : '';
const cleanupRpcsExpect = ['bloom_get_state', 'bloom_daily_login', 'bloom_todo_reward', 'bloom_feed', 'bloom_archive', 'bloom_open_seedbag'];
check('终局清理迁移 SQL 守卫：DROP 旧 RPC bloom_choose_species(TEXT)/bloom_mark_book_seen()、删 bloom_wallet.book_seen_at、choosing→done 并重建 phase check(\'planted\',\'seedbag\',\'done\')、重建 6 个 RPC、仅 GRANT 这 6 个；6 个 RPC 代码体（去注释）无 choosing/newUnlock/book_seen_at 残留，含 empty_pool 与 book 排序',
  cleanupCode.includes('DROP FUNCTION IF EXISTS bloom_choose_species(TEXT);')
  && cleanupCode.includes('DROP FUNCTION IF EXISTS bloom_mark_book_seen();')
  && cleanupCode.includes('ALTER TABLE bloom_wallet DROP COLUMN IF EXISTS book_seen_at;')
  && cleanupCode.includes("UPDATE bloom_state SET phase = 'done' WHERE phase = 'choosing';")
  && cleanupCode.includes("CHECK (phase IN ('planted', 'seedbag', 'done'))")
  && JSON.stringify([...cleanupRpcs].sort()) === JSON.stringify([...cleanupRpcsExpect].sort())
  && countOcc(cleanupCode, 'GRANT EXECUTE ON FUNCTION bloom_') === 6
  && cleanupCode.includes('REVOKE ALL ON FUNCTION bloom_')
  && cleanupRpcCode.length > 0
  && !cleanupRpcCode.includes('choosing')
  && !cleanupRpcCode.includes('newUnlock')
  && !cleanupRpcCode.includes('book_seen_at')
  && cleanupRpcCode.includes('empty_pool')
  && cleanupRpcCode.includes('ORDER BY b.unlocked_at ASC, b.species ASC'),
  `rpcs=${JSON.stringify(cleanupRpcs)} grants=${countOcc(cleanupCode, 'GRANT EXECUTE ON FUNCTION bloom_')} `
  + `residualChoosing=${cleanupRpcCode.includes('choosing')} residualNewUnlock=${cleanupRpcCode.includes('newUnlock')} `
  + `residualSeen=${cleanupRpcCode.includes('book_seen_at')}`);

/* ───────────── ② 花房改版静态守卫（2026-12-24）───────────── */
const heartSrc = read('public/js/heart-flight.js');
const canvasFxSrc = read('public/js/bloom-canvas-fx.js');
const msgSrc = read('public/js/messages.js');
const dbSrc = read('public/js/db.js');
const visitorSrc = read('public/js/bloom-visitor.js');
const testToolsSrc = read('public/js/bloom-test-tools.js');
const htmlSrc = read('public/index.html');

const redesignTokens = [
  "'bloom-changes'", "'bloom-gift-changes'", "'bloom_gifts'",
  'careEvents', 'outgoingUnopened', 'sentToday', 'incoming', 'received',
  'bloomSendGift', 'bloomAcceptGift', 'bloom-book__gifted', ' 送的',
  'escapeHtml(from.name)', '送 ta 一朵', '收 下', '也送 ta 一朵',
  '送一朵花', '再想想', '送出去', '今天还可送 1 朵', '现在送不了',
  '没有这朵花', '这朵花还没盛开呢', '今天已经送过一朵啦，明天再来',
  'ta 还有一朵没拆，等 ta 拆开这朵再送吧',
  '给花喂了 1 滴水', '给花施了 1 份花肥', '浇了水', '施了肥',
  'careTimeLabel', 'mergeCareEvents', 'CARE_MERGE_WINDOW_MS',
  '刚刚', '分钟前', '小时前', '昨天', '天前',
  '星星眨了下眼。', 'trackEggClick',
  'bloom-egg--sparrow', 'bloom-egg-prop', 'bloom-egg-prop--branch', '寒雀',
  'bloom-sparrow__tail', 'bloom-sparrow__wing-fold', 'bloom-sparrow__wings', 'bloom-sparrow__snow',
  'bloom-sparrow-canvas', 'bloom-branch__snow', 'is-canvas-fly',
  './bloom-canvas-fx.js', 'createBloomCanvasFxKit', 'SPARROW_FLY_MS',
  'setMotion(motion)', 's.fx.tick(', 's.fx.playFeed(', 's.fx.playGlow(', 's.fx.playSeedBagOpen(',
  's.fx.buildParticles(', 's.fx.resetAll(', 's.fx.clearFx(', 'window.__bloomCanvasFx',
  'particlesCanvas', 'eggsCanvas', 'sparrowCanvas', 'fxCanvas',
  'makeCanvasVisitorFx', 'setBloomVisitorFx(makeCanvasVisitorFx(s))', 's.closing',
  'SPARROW_ENTRY_LAND_MS', 'cancelSparrowEntryFx', 'sparrowEntryTimers',
  './bloom-visitor.js', 'export function setBloomVisitorFx', 'DEFAULT_VISITOR_FX', 'visitorFxCall',
  'VISITOR_KINDS', 'VISITOR_LEAVE_LINES', 'visitorPresentKind', 'visitorWarmthOf',
  'visitorWarmthAria', 'visitorWarmthLine', 'visitorReleaseHint', 'visitorTraceLine',
  'visitorTodayKind', 'syncSparrowBranch', 'is-bare', 'is-landing',
  'VISITOR_FIREFLY_SPOTS', 'buildAmbientFireflies', 'bloom-ambient-layer', 'bloom-ambient-firefly',
  'bloom-warmth-layer', 'bloom-warmth--', 'bloom-warmth__glow', 'buildWarmthEl', 'syncWarmth',
  'if (!(isTestChannel() && isTestEnv())) return;',
  'is-arrive', 'BFLY_FLOAT_OPTS', 'SPARROW_FEATHER_OPTS', 'bloom-float--', 'feather',
  '暂时注释（待恢复，2026-12-27 业主决定）',
  'startVisitorLeave', 'releaseVisitorOnServer', 'onWarmthClick', 'bloomReleaseVisitor',
  'is-leaving', "trackEggClick(s, 'warmth')",
  'giftBlockCode', "'not_bloomed'", "'daily_limit'", "'unopened'", "'no_partner'", "'unavailable'",
  'bloom_gift_sheet_opened', 'bloom_gift_sent', 'bloom_gift_viewed', 'bloom_gift_accepted',
  'bloom_egg_clicked', "'gift_reveal'", "'showcase'", 'eggClickedTypes',
  'STAR_SEED = 20261224', 'Math.abs(x - 73) < 10 && Math.abs(y - 14) < 9',
  'bloom-scene', 'bloom-scene__orb', 'bloom-scene__clouds', 'bloom-scene__scrim', 'bloom-star',
  'bloom-clouds__g--dawn', 'bloom-clouds__g--day', 'bloom-clouds__g--dusk', 'data-role="clouds"',
  'bloom-particles-canvas', 'bloom-eggs-canvas', 'bloom-fx-canvas',
  'bloom-egg', 'bloom-care__ticker', 'bloom-sig',
  'bloom-float', 'bloom-sheet', 'bloom-gift', 'bloom-floats',
  'bloom-motion', 'bloom-egg--butterfly', 'bloom-egg--firefly', "type === 'snow'",
  'prefers-reduced-motion',
];
const redesignAbsent = ['bindSvgPointer', 'sv -= 7.5', '节日', '天气', '节气', '碰一碰',
  'bloom-festival', 'bloom-weather', 'bloom-sparrow-fly', 'bloom-sparrow-flap',
  'EGG_RESPAWN_MS', 'scheduleEggRespawn', 'is-respawn',
  'bloom-sparrow-snow-in',
  'startSparrowFx', 'stopSparrowFx', 'bloom-flyer', 'bloom-fly-petal',
  'bloom-heart-petal', 'fly-dot', 'bloom-particle--', 'bloom-fx--'];
const redesignMissing = redesignTokens.filter((t) => !bloomSrc.includes(t));
const redesignFound = redesignAbsent.filter((t) => bloomSrc.includes(t));
check('花房改版静态守卫（bloom.js）：无节日/实时天气/节气/「碰一碰」/旧拖动痕迹（无 bindSvgPointer、无 sv -= 7.5、无旧 DOM 寒雀 bloom-sparrow-fly/flap）；无 18 秒重生残留（EGG_RESPAWN_MS/scheduleEggRespawn/is-respawn/bloom-sparrow-snow-in）；无旧飞心 DOM（bloom-flyer/bloom-fly-petal/bloom-heart-petal/fly-dot）；无旧 DOM 粒子/FX 类（bloom-particle--/bloom-fx--）；四时场景/来访者（setBloomVisitorFx 钩子、DEFAULT_VISITOR_FX、visitorFxCall、VISITOR_LEAVE_LINES/visitorPresentKind/visitorWarmthOf/visitorWarmthLine/visitorReleaseHint、氛围光点层与余温层、syncWarmth/startVisitorLeave/releaseVisitorOnServer/onWarmthClick、is-leaving、warmth 埋点）/照料轮播与署名（浇了水/施了肥 + 展示层合并 mergeCareEvents）/送花面板/收花卡/花谱礼物标/双频道/降级关键字齐全；Canvas 动效已迁至 bloom-canvas-fx.js 并在 bloom.js 接入（./bloom-canvas-fx.js、createBloomCanvasFxKit、SPARROW_FLY_MS、4 张常驻画布 particlesCanvas/eggsCanvas/sparrowCanvas/fxCanvas、setMotion(motion)、s.fx.tick/playFeed/playGlow/playSeedBagOpen/buildParticles/resetAll/clearFx、window.__bloomCanvasFx、makeCanvasVisitorFx、s.closing）；含送花拦截文案与 reason 枚举、花礼 4 事件与彩蛋点击埋点、5 个时间桶、STAR_SEED 与顶栏避让坐标，所有显示名走 escapeHtml(from.name)；花瓣/羽毛浮粒调用与 BFLY_FLOAT_OPTS/SPARROW_FEATHER_OPTS 已暂时注释（待恢复，2026-12-27 业主决定），spawnFloats 的 petal/feather 分支保留；余温交互/图标仅测试渠道 + 测试环境保留（syncWarmth 首行 isTestChannel() && isTestEnv() 门禁，生产渠道/生产环境关闭）',
  redesignMissing.length === 0 && redesignFound.length === 0
  && !/^\s*spawnFloats\([^\n]*(?:'petal'|'feather')/m.test(bloomSrc),
  `missing=${JSON.stringify(redesignMissing)} found=${JSON.stringify(redesignFound)}`);

const visitorTokens = [
  'export const VISITOR_KINDS', "'butterfly', 'firefly', 'sparrow'",
  'export const VISITOR_NAMES', 'export function visitorName',
  'export function visitorSlotVisible', 'export const VISITOR_LEAVE_LINES', 'export function visitorLeaveLine',
  'export function visitorWarmthAria', 'export function visitorWarmthLine',
  'export function visitorReleaseHint', 'export function visitorWarmthHint',
  'export function visitorPresentKind', 'export function visitorWarmthOf',
  'export const VISITOR_TRACE_LINES', 'export function visitorTraceLine',
  "'蝴蝶扇了扇翅膀，飞走了。'", "'萤火虫亮了一下，像一句没说出口的话。'", "'夜色里的一小盏灯。'",
  "'寒雀抖了抖翅膀，飞走了。'", "'它把冬天叫醒了。'", "'啾的一声，雪从枝头落下。'",
  "'花瓣上好像还留着一点风'", "'叶尖好像还轻轻晃着'", "'花蕊上好像还留着一点甜'",
  "'夜里好像多亮过一小盏灯'", "'草叶间好像还留着一点光'", "'夜色好像比刚才软了一点'",
  "'枝头的雪好像被谁踩过'", "'枝桠好像还轻轻弹着'", "'枝上好像还留着一点暖'",
  '蝴蝶留下的花瓣', '萤火虫留下的微光', '寒雀留下的羽毛',
];
const visitorAbsent = ['document.', 'window.', 'fetch(', 'XMLHttpRequest', 'setTimeout(', 'setInterval(',
  'requestAnimationFrame(', 'Math.random', 'console.', 'localStorage', 'import ', 'export default'];
const visitorMissing = visitorTokens.filter((t) => !visitorSrc.includes(t));
const visitorFound = visitorAbsent.filter((t) => visitorSrc.includes(t));
check('来访者纯逻辑静态守卫（bloom-visitor.js）：导出 VISITOR_KINDS/VISITOR_NAMES/visitorName/visitorSlotVisible/VISITOR_LEAVE_LINES（三句×三种：蝴蝶/萤火虫/寒雀）/visitorLeaveLine/visitorWarmthAria/visitorWarmthLine/visitorReleaseHint/visitorWarmthHint/visitorPresentKind/visitorWarmthOf；不读 DOM/不访问 window/不发请求/无计时器/Math.random/console/localStorage/import',
  visitorMissing.length === 0 && visitorFound.length === 0,
  `missing=${JSON.stringify(visitorMissing)} found=${JSON.stringify(visitorFound)}`);

const careOnceMissing = ['function startCareOnce', 'careStarted', 'startCareOnce(s)'].filter((t) => !bloomSrc.includes(t));
const careDotResidual = ['bloom-care__dot', 'bloom-sig__dot', 'data-role="sigDot"', 'sigDot', 'function renderCare'].filter((t) => bloomSrc.includes(t));
check('照料一次性轮播与无圆点静态守卫（bloom.js）：存在 startCareOnce 与 careStarted 一次性门闩；已无 renderCare 循环、已不再引用 bloom-care__dot/bloom-sig__dot/sigDot；署名浮条模板仅余 sigText',
  careOnceMissing.length === 0 && careDotResidual.length === 0
  && bloomSrc.includes('data-role="sig" aria-live="polite"><span data-role="sigText"></span></div>')
  && bloomSrc.includes('if (s.careIdx >= list.length - 1)')
  && bloomSrc.includes('paintCareEvent(s, null)'),
  `missing=${JSON.stringify(careOnceMissing)} residual=${JSON.stringify(careDotResidual)}`);

const testresetExpr = 'isTestChannel() ? \'<button class="bloom-stage__testreset" data-role="testReset"';
check('花房改版静态守卫（测试重置按钮）：保留精确表达式 isTestChannel() ? \'<button class="bloom-stage__testreset" data-role="testReset"（测试渠道专用，非测试渠道不渲染）',
  bloomSrc.includes(testresetExpr), `has=${bloomSrc.includes(testresetExpr)}`);

const testToolsRequired = [
  "export const TEST_SCENE_STORAGE_KEY = 'bloom_test_scene'",
  "export const TEST_DAY_STORAGE_KEY = 'bloom_test_day'",
  'export function readTestSceneOverride',
  'export function readTestDayOverride',
  'export function resetTestSceneOverride',
  'export function mountBloomTestTools',
  'isTestChannel() && isTestEnv()',
  'db.bloomVisitorTestSet',
  'testSceneToggle',
  'testPanel',
  'data-test-kind',
  'data-test-day',
  'data-test-act',
  "replayChip.dataset.testAct = 'replayCare'",
  '重播轮播',
  'aria-pressed',
  '发布生产前',
  '勿删除',
  '蝴蝶 春夏非夜 / 萤火虫 夏秋夜 / 寒雀 冬非夜',
  'const WARMTH_ITEMS',
  "['余温', 'warmth', WARMTH_ITEMS]",
  '模拟另一伴放走${item.label}',
  '余温行模拟另一伴放走（点舞台余温读带名字的话）',
  'function resolvePartnerId',
  'releasedBy: partnerId',
  'releasedAt: new Date().toISOString()',
  '模拟另一伴放走失败，请重试',
  '未找到另一伴账号，无法模拟',
  "next[kind] = val === 'auto' ? '' : val;",
  "export const TEST_PANEL_POS_STORAGE_KEY = 'bloom_test_panel_pos'",
  'export function readTestPanelPos',
  'function saveTestPanelPos(pos)',
  'if (!testToolsActive()) return null;',
  'sanitizePanelPos',
  'function clampPanelPos',
  'function applyPanelPos',
  'function resetPanelPos',
  'function measureLayout',
  "toggle.setAttribute('title', '拖动移动整块测试面板 · 双击复位')",
  '拖动「场景测试」按钮移动整块面板，双击按钮复位位置',
  "toggle.addEventListener('pointerdown', onDragStart)",
  "window.addEventListener('pointermove', onDragMove, { passive: false })",
  "window.addEventListener('pointerup', endDrag)",
  "window.addEventListener('pointercancel', endDrag)",
  "toggle.addEventListener('dblclick'",
  'is-dragging',
  'suppressClickUntil',
];
const testToolsAbsent = ['setInterval(', 'console.error', 'fetch(', 'XMLHttpRequest', 'Math.random'];
const testToolsMissing = testToolsRequired.filter((t) => !testToolsSrc.includes(t));
const testToolsFound = testToolsAbsent.filter((t) => testToolsSrc.includes(t));
const bloomToolsRequired = [
  "from './bloom-test-tools.js'",
  "typeof readTestSceneOverride === 'function'",
  "typeof readTestDayOverride === 'function'",
  "typeof mountBloomTestTools === 'function'",
  'applyTestVisitorSnapshot',
  'replayCare: () =>',
  '[测试渠道专用·花房测试工具]',
  'getPartnerId: () =>',
  'getUserId: () =>',
  "typeof getBloomPartnerId === 'function'",
  "typeof getBloomUserId === 'function'",
];
const bloomToolsMissing = bloomToolsRequired.filter((t) => !bloomSrc.includes(t));
const dbToolsRequired = [
  'async bloomVisitorTestSet(kind = null, opts = {})',
  "if (!IS_TEST_CHANNEL) throw new Error('测试访客切换仅在测试通道可用');",
  'bloom_visitor_test_set',
  'p_released_by: releasedBy',
  'p_released_at: releasedAt',
  'opts.releasedBy / opts.releasedAt',
];
const dbToolsMissing = dbToolsRequired.filter((t) => !dbSrc.includes(t));
const cssToolsRequired = [
  '[测试渠道专用·花房测试工具]',
  '.bloom-testctl__toggle',
  '.bloom-testctl[hidden]',
  '.bloom-testctl__chip[aria-pressed="true"]',
  '发布生产前注释本区块即可，勿删除',
  'cursor: grab;',
  'touch-action: none;',
  '.bloom-testctl__toggle.is-dragging { cursor: grabbing; }',
  '.bloom-testctl.is-dragging { user-select: none; -webkit-user-select: none; }',
];
const cssToolsMissing = cssToolsRequired.filter((t) => !cssSrc.includes(t));
check('测试渠道专用花房测试工具静态守卫（bloom-test-tools.js / bloom.js / db.js / style.css）：双重门禁 isTestChannel() && isTestEnv()；导出 TEST_SCENE_STORAGE_KEY=\'bloom_test_scene\'/readTestSceneOverride/resetTestSceneOverride/mountBloomTestTools + TEST_PANEL_POS_STORAGE_KEY=\'bloom_test_panel_pos\'/readTestPanelPos/saveTestPanelPos（读写均经 testToolsActive() 门禁，生产返回 null）；整块可拖（toggle pointerdown 起拖 + window pointermove/pointerup/pointercancel + is-dragging + suppressClickUntil 防误触、clampPanelPos 保舞台内、measureLayout/applyPanelPos、dblclick 复位 resetPanelPos，title 与说明提示齐全）；访客 chip 走 db.bloomVisitorTestSet（db.js 有 IS_TEST_CHANNEL 兜底 + bloom_visitor_test_set，生产包发请求前拒绝）；新增余温行（蝴蝶/萤火虫/寒雀 模拟另一伴放走：resolvePartnerId + getPartnerId/getUserId + db.bloomVisitorTestSet(kind, { releasedBy, releasedAt }) → p_released_by/p_released_at）；面板角色 testSceneToggle/testPanel/data-test-kind/aria-pressed 与访客条件/余温提示齐全；无 setInterval/console.error/fetch/XHR/Math.random；bloom.js 以 typeof 兜底并保留 [测试渠道专用·花房测试工具] 标记块（注释 import 即可停用）；style.css 带标记块与样式（hidden/aria-pressed/toggle grab+touch-action none/拖动中 grabbing 与禁选）；注释声明发布生产前注释且勿删除',
  testToolsMissing.length === 0 && testToolsFound.length === 0 && bloomToolsMissing.length === 0
  && dbToolsMissing.length === 0 && cssToolsMissing.length === 0,
  `toolsMissing=${JSON.stringify(testToolsMissing)} toolsFound=${JSON.stringify(testToolsFound)} `
  + `bloomMissing=${JSON.stringify(bloomToolsMissing)} dbMissing=${JSON.stringify(dbToolsMissing)} `
  + `cssMissing=${JSON.stringify(cssToolsMissing)}`);

const tracksFound = [...bloomSrc.matchAll(/track\('([a-z0-9_]+)'/g)].map((m) => m[1]);
const tracksExpect = [
  'bloom_opened', 'bloom_closed', 'bloom_fed', 'bloom_archived',
  'bloom_seedbag_opened', 'bloom_book_opened', 'bloom_showcase_viewed',
  'bloom_showcase_replayed', 'bloom_gift_sheet_opened', 'bloom_gift_sent',
  'bloom_gift_viewed', 'bloom_gift_accepted', 'bloom_egg_clicked',
].sort();
check('F-23 养花埋点静态守卫：bloom.js 仅 13 个养花主动事件（opened/closed/fed/archived/seedbag_opened/book_opened/showcase_viewed/showcase_replayed + 花礼 4 事件 gift_sheet_opened/gift_sent/gift_viewed/gift_accepted + egg_clicked），无其它 track',
  JSON.stringify([...new Set(tracksFound)].sort()) === JSON.stringify(tracksExpect),
  `tracks=${JSON.stringify([...new Set(tracksFound)].sort())}`);

const heartRequired = [
  'export function flyToHeart', 'export function pulseHeart',
  'export function prefersReducedMotion',
  'FLIGHT_MS = 950', 'TRAIL_MS = 780', 'BURST_MS = 760', 'PULSE_MS = 600', 'DPR_MAX = 2.5',
  'FLOWER_PATH', 'makeCubicBezierEase', 'function makeArc',
  "'bloom-heart-canvas'", 'function ensureLayer', 'fitLayer',
  'function drawFlight', 'function drawSparks', 'function spawnHeartBurst', 'function stepLayer',
  'Path2D(', 'const count = 5;', 'delay: 72 + i * 80',
  "'heart-motion'", "'heart-flat'",
  "pulseHeart(f.heart, f.kind === 'flower' ? 'motion' : undefined)",
  "pulseHeart(heart, kind === 'flower' ? 'flat' : undefined)",
  'window.__bloomHeartFlight', 'reducedSkips', 'lastBurst',
];
const heartAbsent = ['bloom-flyer', 'bloom-fly-petal', 'bloom-heart-petal', 'fly-dot'];
const heartMissing = heartRequired.filter((t) => !heartSrc.includes(t));
const heartFound = heartAbsent.filter((t) => heartSrc.includes(t));
check('归心弧线 Canvas 覆盖层 heart-flight.js：导出 flyToHeart/pulseHeart/prefersReducedMotion；单张 fixed 全视口 .bloom-heart-canvas（body 直挂、pointer-events none、z13305，仅飞行/散瓣时跑单时钟 rAF 并结束清屏）；0.95s 三次贝塞尔飞行（FLIGHT_MS=950）+ 2 片尾迹（TRAIL_MS=780、延迟 72/152ms）+ 到达 5 瓣散开（BURST_MS=760、count=5）+ 0.6s 心跳（PULSE_MS=600）；花礼=Path2D 五瓣小花 + heart-motion，note=柔光点；降级 heart-flat 不建飞心（reducedSkips）/ 中途关动效立即到达；旧 DOM 飞心类（bloom-flyer/bloom-fly-petal/bloom-heart-petal/fly-dot）已清除；无 setInterval/console.error',
  heartMissing.length === 0 && heartFound.length === 0
  && !/\bsetInterval\s*\(/.test(heartSrc)
  && !heartSrc.includes('console.error'),
  `missing=${JSON.stringify(heartMissing)} found=${JSON.stringify(heartFound)}`);

const canvasFxRequired = [
  'export function createBloomCanvasFxKit',
  'SPARROW_FLY_MS = 1850', 'SPARROW_ART', 'SPARROW_COLORS', 'SPARROW_SPEED_KEYS',
  'sparrowProgressAt', 'sparrowWingPose', 'sparrowPoseAt', 'drawSparrowParts',
  'SPARROW_IDLE_ROT_KEYS', 'SPARROW_IDLE_TAIL_KEYS', 'SPARROW_BLINK_KEYS',
  'SPARROW_ENTRY_MS = 2000', 'SPARROW_ENTRY_TOUCHDOWN = 0.86', 'SPARROW_ENTRY_LAND_MS',
  'SPARROW_ENTRY_PITCH_KEYS', 'SPARROW_ENTRY_SETTLE_DY_KEYS', 'SPARROW_ENTRY_SETTLE_PITCH_KEYS',
  'SPARROW_ENTRY_BRAKE', 'SPARROW_ENTRY_FOLD', 'closeMix', 'farCloseMix', 'swapMix',
  'sparrowEntryPose', 'sparrowCapturePose', 'sparrowBlendWing', 'fromPose', 'lastPose', 'entryStart',
  'syncSparrowHit', 'ox: fold.ox * close', 'oy: fold.oy * close',
  'ox: sparrowLerp(A.ox || 0, B.ox || 0, u)', 'oy: sparrowLerp(A.oy || 0, B.oy || 0, u)',
  'Path2D(', '__bloomSparrowFx',
  'buildParticles', 'envPool', 'drawEnvParticle', 'tickEnv',
  'snow: { far: [3.8, 3.8, 0.36], near: [6.6, 6.6, 0.62] }', 'ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.1)', "g.addColorStop(0.56, 'rgba(223,233,243,0.56)')",
  'BFLY_FLY_MS = 2050', 'butterflyAppear', 'butterflyLeave',
  'bflyAirPoint', 'bflyCollectPerches', 'sampleSolidSpots', 'bflyStartWander',
  'fireflyApplyDrift', 'fireflyBurst', 'fireflyClearAmbient', 'fireflySettleStatic',
  'fireflyOrbitOf', 'entryDur', '--fx-x', '--fx-y',
  'playFeed', 'playGlow', 'playSeedBagOpen',
  'drawWaterDrop', 'drawWaterSplash', 'drawRipple',
  'drawGoldMain', 'drawGoldGrain', 'drawGoldRing', 'drawGoldSpark',
  'drawBagGlow', 'drawBagSpark', 'drawSoilRipple', 'drawSoilCrumb',
  'function debug()', 'paintEggsStatic', 'resetAll', 'eggForceGone',
  'sparrowAppear', 'sparrowLeave', 'sparrowForceRemove',
  'fireflyAdd', 'fireflyRemove', 'setMotion',
  'lastFeed', 'lastSeedbag', 'publicFxItem', 'resetFxLog',
];
const canvasFxAbsent = [
  'setInterval(', 'console.error', 'document.createElement', 'localStorage',
  'fetch(', 'XMLHttpRequest', 'innerHTML',
  'EGG_RESPAWN_MS', 'scheduleEggRespawn', 'is-respawn', 'import ',
  'SPARROW_LAND_MS', 'SPARROW_LAND_DY_KEYS',
  'foldMix', 'sparrowLerp(wp.span, 1.14, brakeMix)',
  'rgba(86, 120, 160, 0.98)', 'rgba(134,164,198,', 'snow: { far: [5.4, 5.4, 0.66]',
];
const canvasFxMissing = canvasFxRequired.filter((t) => !canvasFxSrc.includes(t));
const canvasFxFound = canvasFxAbsent.filter((t) => canvasFxSrc.includes(t));
check('Canvas 动效运行时静态守卫（bloom-canvas-fx.js）：导出 createBloomCanvasFxKit；环境粒子风场（buildParticles/envPool/drawEnvParticle/tickEnv；春 6 花瓣不变，冬雪按业主反馈恢复 #250 原版：远 [3.8,3.8,0.36]/近 [6.6,6.6,0.62]、createRadialGradient(0,0,0,0,0,r*2.1) 白芯渐变，无冷蓝描边/冷色晕）；蝴蝶（BFLY_FLY_MS=2050、butterflyAppear/Leave、bflyAirPoint、bflyCollectPerches/sampleSolidSpots/bflyStartWander）；萤火虫 DOM+CSS 光点共享帧漂移（fireflyApplyDrift）、点击从当前偏移起爆（--fx-x/--fx-y、fireflyBurst）、环境光点静态化（fireflySettleStatic/fireflyClearAmbient）；寒雀统一 Canvas（SPARROW_FLY_MS=1850、Path2D、SPARROW_ART/COLORS/SPEED_KEYS、sparrowProgressAt/WingPose/PoseAt/drawSparrowParts、待机/尾羽/眨眼键、画外飞入入场 2000ms（SPARROW_ENTRY_MS/TOUCHDOWN=0.86/LAND_MS/PITCH_KEYS/SETTLE_DY_KEYS/SETTLE_PITCH_KEYS、SPARROW_ENTRY_BRAKE/FOLD、closeMix/farCloseMix/swapMix、sparrowEntryPose、entryStart、lastPose）且落枝收翼为几何收拢贴合收拢翼轮廓（ox/oy 翼根扫回体侧，轮廓重合后短窗切换，无旧 foldMix 淡出/1.14 大展翼）、命中区随姿态平移（syncSparrowHit）、入场中点击从 fromPose 混合无缝转飞（sparrowCapturePose/sparrowBlendWing）、sparrowAppear/Leave/ForceRemove、__bloomSparrowFx；无旧短促落枝常量 SPARROW_LAND_MS/SPARROW_LAND_DY_KEYS）；花房 FX 池（playFeed/playGlow/playSeedBagOpen 与各自绘制函数、lastFeed/lastSeedbag/publicFxItem/resetFxLog）；静态降级帧（paintEggsStatic/resetAll/eggForceGone）；无 setInterval/console.error/DOM 创建/localStorage/网络/innerHTML/18s 重生/ES import（Math.random 仅用于表现层抖动）',
  canvasFxMissing.length === 0 && canvasFxFound.length === 0,
  `missing=${JSON.stringify(canvasFxMissing)} found=${JSON.stringify(canvasFxFound)}`);

const msgRequired = [
  "from './heart-flight.js'", "from './note-motion.js'",
  'runNoteSend', 'runNoteCherish', 'createChargeFx',
  'pulseHeart(heartEl, \'flat\')', "onArrived: () => pulseHeart(heartEl, 'motion')",
  'export function setGiftBell',
  "giftBell && typeof giftBell.onOpen === 'function'",
  "bellEl.dataset.kind = hasGift ? 'flower' : 'note'",
  '`收到${fromName}送的一朵${spName}`',
  '`ta 给你留了 ${incoming.length} 条话`',
];
const msgAbsent = ['textToHeart', 'flyToHeartShared', 'moodForNote', 'noteEcho', 'cherishMood', 'note-read--dawn'];
const msgMissing = msgRequired.filter((t) => !msgSrc.includes(t));
const msgFound = msgAbsent.filter((t) => msgSrc.includes(t));
const htmlOk = hasAll(htmlSrc, ['note-bell__heart-shape', 'note-bell__flower-shape', 'id="noteBell"']);
const dbRequired = ['bloomSendGift', 'bloomAcceptGift', 'bloom_send_gift', 'bloom_accept_gift',
  'p_species', 'p_recipient_id', 'p_gift_id'];
const dbMissing = dbRequired.filter((t) => !dbSrc.includes(t));
check('心意双形态与 3D 动效静态守卫：messages.js 接入 note-motion.js（runNoteSend/runNoteCherish/createChargeFx）并保留 heart-flight.js 的 pulseHeart 降级（flat/motion）、花礼优先（giftBell.onOpen）、data-kind=flower/note、aria 文案含花名/条数；无旧 textToHeart/echo/时段 mood 残留；index.html 双 shape；db.js 新增 bloomSendGift/bloomAcceptGift RPC 封装',
  msgMissing.length === 0 && msgFound.length === 0 && htmlOk && dbMissing.length === 0,
  `msgMissing=${JSON.stringify(msgMissing)} msgFound=${JSON.stringify(msgFound)} htmlOk=${htmlOk} dbMissing=${JSON.stringify(dbMissing)}`);

/* ───────────── ③ style.css 花房改版守卫 ───────────── */
const rmNewA = cssSrc.indexOf('@media (prefers-reduced-motion: reduce) {\n  .bloom-sheet,');
const rmNewSeg = rmNewA >= 0 ? cssSrc.slice(rmNewA) : '';
const heartCanvasBlock = '.bloom-heart-canvas {\n'
  + '  position: fixed;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n'
  + '  display: block;\n  margin: 0;\n  pointer-events: none;\n  z-index: 13305;\n}';
const particlesCanvasBlock = '.bloom-particles-canvas {\n'
  + '  position: absolute;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n'
  + '  display: block;\n  pointer-events: none;\n}';
const fxFxCanvasBlock = '.bloom-fx-canvas {\n'
  + '  position: absolute;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n'
  + '  display: block;\n  pointer-events: none;\n  z-index: 3;\n}';
const eggsSparrowCanvasBlock = '.bloom-eggs-canvas,\n.bloom-sparrow-canvas {\n'
  + '  position: absolute;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n'
  + '  display: block;\n  pointer-events: none;\n}';
const fireflyBurstA = cssSrc.indexOf('@keyframes bloom-firefly-burst');
const fireflyBurstB = cssSrc.indexOf('@keyframes bloom-branch-shake', fireflyBurstA);
const fireflyBurstSeg = fireflyBurstA >= 0 && fireflyBurstA < fireflyBurstB ? cssSrc.slice(fireflyBurstA, fireflyBurstB) : '';
const fireflyDotMatch = cssSrc.match(/\.bloom-egg--firefly \.bloom-egg__dot \{([^}]*)\}/);
const fireflyDotCss = fireflyDotMatch ? fireflyDotMatch[1] : '';
const ambientFireflyMatch = cssSrc.match(/\.bloom-ambient-firefly > i \{([^}]*)\}/);
const ambientFireflyCss = ambientFireflyMatch ? ambientFireflyMatch[1] : '';
const fireflyGlowA = cssSrc.indexOf('@keyframes bloom-firefly-glow');
const fireflyGlowB = cssSrc.indexOf('@keyframes bloom-firefly-burst', fireflyGlowA);
const fireflyGlowSeg = fireflyGlowA >= 0 && fireflyGlowA < fireflyGlowB ? cssSrc.slice(fireflyGlowA, fireflyGlowB) : '';
const cssSceneChecks = [
  ['top-z9', /\.bloom-stage__top\s*\{[^}]*z-index:\s*9\b/.test(cssSrc)],
  ['garden-z2', /\.bloom-stage__garden\s*\{[^}]*z-index:\s*2\b/.test(cssSrc)],
  ['info-z6-pad22', /\.bloom-stage__info\s*\{[^}]*z-index:\s*6\b[^}]*padding-left:\s*22px/.test(cssSrc)],
  ['svg-cursor-default', /\.bloom-stage\s+\.bloom-stage__svg\s*\{[^}]*cursor:\s*default/.test(cssSrc)],
  ['scene-z0', /\.bloom-scene\s*\{[^}]*z-index:\s*0\b/.test(cssSrc)],
  ['star-z4', /\.bloom-star-layer\s*\{[^}]*z-index:\s*4\b/.test(cssSrc)],
  ['egg-z5', /\.bloom-egg-layer\s*\{[^}]*z-index:\s*5\b/.test(cssSrc)],
  ['particles-72%', /\.bloom-particles\s*\{[^}]*height:\s*72%/.test(cssSrc)],
  ['sheet-z13100', /\.bloom-sheet\s*\{[^}]*z-index:\s*13100\b/.test(cssSrc)],
  ['gift-z13200', /\.bloom-gift\s*\{[^}]*z-index:\s*13200\b/.test(cssSrc)],
  ['heart-canvas', cssSrc.includes(heartCanvasBlock)],
  ['particles-canvas', cssSrc.includes(particlesCanvasBlock)],
  ['fx-canvas', cssSrc.includes(fxFxCanvasBlock)],
  ['eggs-sparrow-canvas', cssSrc.includes(eggsSparrowCanvasBlock)
    && cssSrc.includes('.bloom-eggs-canvas { z-index: 1; }')
    && cssSrc.includes('.bloom-egg-layer .bloom-egg-prop { z-index: 1; }')
    && cssSrc.includes('.bloom-egg-layer .bloom-sparrow-canvas { z-index: 2; }')
    && cssSrc.includes('.bloom-egg-layer .bloom-egg { z-index: 3; }')],
  ['sun-glow-dawn', /\.bloom-stage\[data-time="dawn"\] \.bloom-scene__orb\s*\{[^}]*left:\s*18\.5%;[^}]*top:\s*61%;[^}]*width:\s*330px;[^}]*height:\s*176px;[^}]*box-shadow:\s*none;/.test(cssSrc)],
  ['sun-glow-day', /\.bloom-stage\[data-time="day"\] \.bloom-scene__orb\s*\{[^}]*left:\s*76%;[^}]*top:\s*15%;[^}]*width:\s*212px;[^}]*height:\s*212px;[^}]*box-shadow:\s*none;/.test(cssSrc)],
  ['sun-glow-dusk', /\.bloom-stage\[data-time="dusk"\] \.bloom-scene__orb\s*\{[^}]*left:\s*18%;[^}]*top:\s*61\.5%;[^}]*width:\s*350px;[^}]*height:\s*184px;[^}]*box-shadow:\s*none;/.test(cssSrc)],
  ['no-sun-disk-shadow', !cssSrc.includes('rgba(255, 174, 112, 0.78)') && !cssSrc.includes('255, 171, 108')
    && /\.bloom-stage\[data-time="night"\] \.bloom-scene__orb\s*\{[^}]*box-shadow:\s*none;/.test(cssSrc)],
  ['no-daypart-orb-vars', !/\.bloom-stage\[data-time="(?:dawn|day|dusk)"\]\s*\{[^}]*--orb-/.test(cssSrc)],
  ['night-orb-vars', /\.bloom-stage\[data-time="night"\]\s*\{[^}]*--orb-x:\s*73%;[^}]*--orb-y:\s*14%;[^}]*--orb-size:\s*58px;/.test(cssSrc)],
  ['clouds-css', hasAll(cssSrc, [
    '.bloom-scene__clouds {\n  position: absolute;\n  inset: 0;\n}',
    '.bloom-clouds__g { opacity: 0; transition: opacity 0.6s ease; }',
    '.bloom-stage[data-time="dawn"] .bloom-clouds__g--dawn,',
    '.bloom-stage[data-time="day"] .bloom-clouds__g--day,',
    '.bloom-stage[data-time="dusk"] .bloom-clouds__g--dusk { opacity: 1; }',
  ])],
  ['clouds-degrade', cssSrc.includes('.bloom-stage:not(.bloom-stage--motion) .bloom-clouds__g,')],
  ['night-moon-mask', countOcc(cssSrc, 'radial-gradient(circle at 43px 19px, transparent 0, transparent 29px, #000 31px)') >= 2],
  ['ambient-dawn', cssSrc.includes('.bloom-stage[data-time="dawn"] .bloom-stage__ambient { filter: sepia(0.14) brightness(1.02); }')],
  ['ambient-dusk', cssSrc.includes('.bloom-stage[data-time="dusk"] .bloom-stage__ambient { filter: sepia(0.25) saturate(1.05); }')],
  ['ambient-night', cssSrc.includes('.bloom-stage[data-time="night"] .bloom-stage__ambient { filter: brightness(0.72) saturate(0.7) hue-rotate(188deg); }')],
  ['night-summer-sky', cssSrc.includes('--sky-top: #27335a;')],
  ['night-winter-sky', cssSrc.includes('--sky-top: #34405f;')],
  ['season-spring', cssSrc.includes('[data-season="spring"]')],
  ['season-summer', cssSrc.includes('[data-season="summer"]')],
  ['season-autumn', cssSrc.includes('[data-season="autumn"]')],
  ['season-winter', cssSrc.includes('[data-season="winter"]')],
  ['egg-prop-abs', /\.bloom-egg-prop\s*\{[^}]*position:\s*absolute;[^}]*pointer-events:\s*none;/.test(cssSrc)],
  ['branch-pos', /\.bloom-egg-prop--branch\s*\{[^}]*right:\s*0;[^}]*top:\s*12\.6%;[^}]*width:\s*174px;[^}]*height:\s*66px;[^}]*transform-origin:\s*100% 50%;/.test(cssSrc)],
  ['branch-shake', cssSrc.includes('.bloom-egg-prop--branch.is-shake { animation: bloom-branch-shake 0.6s ease-out both; }')],
  ['branch-snow', cssSrc.includes('.bloom-egg-prop--branch.is-shake .bloom-branch__snow {\n  animation: bloom-branch-snow 0.6s ease-in both;\n}')],
  ['branch-landing-bare', cssSrc.includes('.bloom-egg-prop--branch.is-landing { animation: bloom-branch-land 0.6s ease-out; }')
    && cssSrc.includes('.bloom-egg-prop--branch.is-bare .bloom-branch__snow { opacity: 0; }')],
  ['sparrow-size', /\.bloom-egg--sparrow\s*\{[^}]*width:\s*64px;[^}]*height:\s*58px;/.test(cssSrc)],
  ['sparrow-dom-hidden', cssSrc.includes('.bloom-egg--butterfly .bloom-egg__inner,\n.bloom-egg--sparrow .bloom-egg__inner {\n  visibility: hidden;\n  animation: none;\n}')],
  ['sparrow-wings-hidden', cssSrc.includes('.bloom-sparrow__wings { opacity: 0; }')],
  ['sparrow-snow-base', cssSrc.includes('.bloom-sparrow__snow {\n  transform-box: fill-box;\n  transform-origin: 50% 60%;\n}')],
  ['sparrow-snow-no-respawn', !cssSrc.includes('.is-respawn') && !cssSrc.includes('bloom-sparrow-snow-in')],
  ['sparrow-old-dom-gone', hasNone(cssSrc, [
    '.bloom-sparrow__tail', '.bloom-sparrow__eye',
    '@keyframes bloom-sparrow-idle', '@keyframes bloom-sparrow-tail', '@keyframes bloom-blink',
  ]) && !/\.bloom-egg--sparrow \.bloom-egg__inner\s*\{[^}]*animation:\s*bloom-sparrow-idle/.test(cssSrc)],
  ['sparrow-canvas-fly', hasAll(cssSrc, [
    '.bloom-egg--sparrow.is-canvas-fly { pointer-events: none; }',
    '.bloom-egg--sparrow.is-canvas-fly svg { visibility: hidden; }',
  ]) && !cssSrc.includes('.bloom-egg--sparrow.is-canvas-fly .bloom-egg__inner')],
  ['sparrow-gone', cssSrc.includes('.bloom-egg--sparrow.is-gone { display: none; }')],
  ['sparrow-old-fly-gone', hasNone(cssSrc, [
    '@keyframes bloom-sparrow-fly', '@keyframes bloom-sparrow-flap',
    '.bloom-egg--sparrow.is-fly', '.bloom-sparrow__wing-fold',
  ])],
  ['butterfly-dom', hasAll(cssSrc, [
    '.bloom-egg--butterfly { width: 38px; height: 32px; animation: none; }',
    '.bloom-egg--butterfly.is-fly {\n  animation: none;\n  pointer-events: none;\n}',
    '.bloom-egg--butterfly.is-gone { display: none; }',
  ])],
  ['butterfly-old-gone', hasNone(cssSrc, [
    '@keyframes bloom-bfly-flap', '@keyframes bloom-bfly-away', '@keyframes bloom-hover',
  ])],
  ['firefly-rules', hasAll(cssSrc, [
    '.bloom-egg--firefly { width: 18px; height: 18px; }',
    '.bloom-egg--firefly.is-burst { animation: bloom-firefly-burst 0.6s ease-out both; pointer-events: none; }',
    '.bloom-egg--firefly.is-gone { display: none; }',
  ]) && fireflyDotCss.length > 0
    && fireflyDotCss.includes('width: 18px;')
    && fireflyDotCss.includes('height: 18px;')
    && fireflyDotCss.includes("background: url('/images/anni-firefly.webp') center / contain no-repeat;")
    && fireflyDotCss.includes('--glow-op-min: 0.32;')
    && fireflyDotCss.includes('--glow-op-mid: 0.62;')
    && fireflyDotCss.includes('--glow-op-max: 0.98;')
    && fireflyDotCss.includes('animation: bloom-firefly-glow var(--glow-dur, 2.4s) ease-in-out var(--glow-delay, 0s) infinite;')
    && !fireflyDotCss.includes('box-shadow')
    && !fireflyDotCss.includes('radial-gradient')
    && fireflyGlowSeg.includes('opacity: var(--glow-op-min, 0.28);')
    && fireflyGlowSeg.includes('opacity: var(--glow-op-max, 0.98);')
    && fireflyGlowSeg.includes('opacity: var(--glow-op-mid, 0.58);')],
  ['float-visibility', hasAll(cssSrc, [
    '.bloom-float--petal {',
    '.bloom-float--snow {\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: radial-gradient(circle at 35% 35%, #ffffff, #dfe9f3);\n  box-shadow: 0 0 5px 1px rgba(255, 255, 255, 0.72);\n}',
    '.bloom-float--feather {',
    'border: 1px solid rgba(141, 101, 66, 0.82)',
    'width: 40px;\n  height: 40px;\n  margin: -4px 0 0 -4px;',
    '.bloom-warmth svg { display: block; width: 20px; height: 20px; overflow: visible; }',
  ]) && !cssSrc.includes('rgba(122, 152, 186, 0.65)')],
  ['firefly-burst-vars', fireflyBurstSeg.length > 0
    && fireflyBurstSeg.includes('translate(var(--fx-x, 0px), var(--fx-y, 0px))')
    && fireflyBurstSeg.includes('calc(var(--fx-y, 0px) - 10px)')],
  ['ambient-firefly', cssSrc.includes('.bloom-ambient-firefly {\n  position: absolute;\n  width: 18px;\n  height: 18px;\n}')
    && ambientFireflyCss.length > 0
    && ambientFireflyCss.includes('width: 14px;')
    && ambientFireflyCss.includes('height: 14px;')
    && ambientFireflyCss.includes('margin: 2px;')
    && ambientFireflyCss.includes("background: url('/images/anni-firefly.webp') center / contain no-repeat;")
    && ambientFireflyCss.includes('animation: bloom-firefly-glow var(--glow-dur, 2.4s) ease-in-out var(--glow-delay, 0s) infinite;')
    && ambientFireflyCss.includes('opacity: 0.72;')
    && ambientFireflyCss.includes('--glow-op-min: 0.18;')
    && ambientFireflyCss.includes('--glow-op-mid: 0.38;')
    && ambientFireflyCss.includes('--glow-op-max: 0.68;')
    && !ambientFireflyCss.includes('box-shadow')
    && !ambientFireflyCss.includes('radial-gradient')
    && !/\.bloom-ambient-firefly\s*\{[^}]*animation:\s*bloom-wander/.test(cssSrc)],
  ['egg-leaving', cssSrc.includes('.bloom-egg.is-leaving { pointer-events: none; }')],
  ['ambient-layer', /\.bloom-ambient-layer\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;[^}]*z-index:\s*4;[^}]*pointer-events:\s*none;/.test(cssSrc)],
  ['warmth-layer', /\.bloom-warmth-layer\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;[^}]*z-index:\s*7;[^}]*pointer-events:\s*none;/.test(cssSrc)],
  ['warmth-pos', hasAll(cssSrc, [
    '.bloom-warmth--butterfly { left: 24%; top: 38%; }',
    '.bloom-warmth--firefly { left: 84%; top: 48%; }',
    '.bloom-warmth--sparrow { left: 30%; top: 52%; }',
  ])],
  ['warmth-anim', hasAll(cssSrc, [
    'animation: bloom-warmth-sway 5.6s ease-in-out infinite;',
    'animation: bloom-warmth-glow 3.2s ease-in-out infinite;',
    '.bloom-warmth.is-pop svg,\n.bloom-warmth.is-pop .bloom-warmth__glow {\n  animation: bloom-warmth-pop 0.65s ease-out both;\n}',
    '.bloom-stage--motion .bloom-warmth.is-arrive::before {\n  animation: bloom-warmth-halo 0.95s ease-out both;\n}',
  ])],
  ['degrade-canvases', cssSrc.includes('.bloom-stage:not(.bloom-stage--motion) .bloom-particles-canvas,\n.bloom-stage:not(.bloom-stage--motion) .bloom-fx-canvas { display: none; }')],
  ['degrade-firefly-warmth', hasAll(cssSrc, [
    '.bloom-stage:not(.bloom-stage--motion) .bloom-star::before,\n.bloom-stage:not(.bloom-stage--motion) .bloom-egg--firefly .bloom-egg__dot,\n.bloom-stage:not(.bloom-stage--motion) .bloom-branch__snow,\n.bloom-stage:not(.bloom-stage--motion) .bloom-egg-prop--branch,\n.bloom-stage:not(.bloom-stage--motion) .bloom-ambient-firefly > i,\n.bloom-stage:not(.bloom-stage--motion) .bloom-warmth svg,\n.bloom-stage:not(.bloom-stage--motion) .bloom-warmth__glow,\n.bloom-stage:not(.bloom-stage--motion) .bloom-sig.is-show,\n.bloom-stage:not(.bloom-stage--motion) .bloom-float {\n  animation: none !important;\n}',
    '.bloom-stage:not(.bloom-stage--motion) .bloom-star::before { opacity: 0.9; }',
    '.bloom-stage:not(.bloom-stage--motion) .bloom-egg--firefly .bloom-egg__dot { opacity: 0.9; }',
    '.bloom-stage:not(.bloom-stage--motion) .bloom-ambient-firefly > i { opacity: 0.72; }',
    '.bloom-stage:not(.bloom-stage--motion) .bloom-warmth__glow { opacity: 0.95; }',
    '.bloom-stage:not(.bloom-stage--motion) .bloom-egg--firefly.is-burst { animation: none !important; }',
    '.bloom-stage:not(.bloom-stage--motion) .bloom-sig.is-show {\n  opacity: 1;\n  transform: translate(-50%, 0);\n}',
  ]) && !cssSrc.includes('.bloom-stage:not(.bloom-stage--motion) .bloom-egg--sparrow')],
];
const cssSceneMissing = cssSceneChecks.filter(([, ok]) => !ok).map(([label]) => label);
check('style.css 花房改版守卫（层叠/四时/环境光/粒子/Canvas 层/寒雀/蝴蝶/萤火虫/来访者）：top9 > info6 > garden2，scene0/star4/egg5/info6，ambient(z4)/warmth(z7) 与 info6 分层，sheet13100/gift13200/heart13305；植株 SVG cursor default；粒子容器 height 72%；归心 Canvas fixed 全视口 z13305；4 张常驻 Canvas（.bloom-particles-canvas、.bloom-fx-canvas z3、.bloom-eggs-canvas z1 + .bloom-sparrow-canvas z2 + 彩蛋 z3）；蝴蝶/寒雀 DOM 内层 visibility hidden 无动画、.is-fly 仅 pointer-events none（无旧 keyframes/hover）；萤火虫 DOM 光点统一用纪念日 bokeh 贴图 /images/anni-firefly.webp（访客 18px 满命中区 + --glow-op-min/mid/max 0.32/0.62/0.98 较亮，氛围 14px 居中 + opacity 0.72 + 0.18/0.38/0.68 偏淡），无旧径向渐变/box-shadow，呼吸用变量 --glow-dur/--glow-delay 与三点 opacity 变量（bloom-firefly-glow）、起爆用 --fx-x/--fx-y 且从当前偏移亮起、环境光点无 bloom-wander 漂移；旧 DOM 寒雀待机/尾羽/眨眼/飞走规则与 keyframes 已移除，.is-canvas-fly 隐藏 SVG；降级隐藏粒子/FX 画布并停萤火虫/枝雪/氛围光点/余温/署名/浮粒动画（含 firefly burst 停动画），寒雀无降级专条（默认静态/无动画）；清晨/白天/黄昏统一无边界天光（330×176@18.5%/61%、212×212@76%/15%、350×184@18%/61.5%，三时与夜晚均 box-shadow none，旧落日暖橙值已移除，--orb-* 仅夜晚）；云带层 3 组随时段 opacity 1 淡入淡出 + 降级无过渡；夜晚弯月 -webkit-mask/mask 透明挖空；dawn/dusk/night 三层环境光 filter 与四季/夜夏/夜冬配色；寒雀雪帽基础无动画（移除 .is-respawn 0.35s 淡入与 bloom-sparrow-snow-in）、枯枝 .is-shake 驱动枝雪 0.6s、.bloom-egg.is-leaving 禁点、.bloom-ambient-layer z4/pointer-events none + .bloom-warmth-layer z7/pointer-events none + 三种余温定位与 bloom-warmth-sway/glow/pop/halo 动画；浮粒修饰类（花瓣深粉描边/羽毛米白棕描边保留但暂未调用；雪粒恢复 #250 原版 6px 白晕、无冷蓝 rim）与余温 40px 命中区/20px 图标',
  cssSceneMissing.length === 0, `missing=${JSON.stringify(cssSceneMissing)}`);

const cloudSegA = bloomSrc.indexOf('bloom-scene__clouds');
const cloudSegB = cloudSegA >= 0 ? bloomSrc.indexOf('bloom-scene__hills', cloudSegA) : -1;
const cloudMarkup = cloudSegA >= 0 && cloudSegA < cloudSegB ? bloomSrc.slice(cloudSegA, cloudSegB) : '';
const orbPos = bloomSrc.indexOf('<div class="bloom-scene__orb"></div>');
check('天光/云带 DOM 顺序与结构守卫（bloom.js）：场景层顺序为 sky→glow→orb→clouds→hills；云带含 3 组（dawn/day/dusk）共 6 条路径；dawn 规则在 day 前、day 在 dusk 前（三时同名结构一致）；无太阳圆盘文案/旧落日 token',
  orbPos >= 0 && cloudSegA >= 0 && orbPos < cloudSegA
  && countOcc(cloudMarkup, 'bloom-clouds__g--') === 3 && countOcc(cloudMarkup, '<path') === 6
  && ['bloom-clouds__g--dawn', 'bloom-clouds__g--day', 'bloom-clouds__g--dusk'].every((g) => cloudMarkup.includes(g)),
  `orb=${orbPos} cloudsA=${cloudSegA} groups=${countOcc(cloudMarkup, 'bloom-clouds__g--')} paths=${countOcc(cloudMarkup, '<path')}`);

const wlNew = [
  'html.e2e-stable .bloom-stage.bloom-stage--motion {',
  'html.e2e-stable .bloom-stage--motion .bloom-stage__copy span {',
  'html.e2e-stable .bloom-stage--motion .bloom-stage__progress-fill {',
  'html.e2e-stable .bloom-stage--motion .bloom-stage__resbtn {',
  'html.e2e-stable .bloom-stage--motion .bloom-stage__note--show {',
  'html.e2e-stable .bloom-stage--motion .bloom-stage__book--hit {',
  'html.e2e-stable .bloom-stage--motion .bloom-stage__book--hit::after {',
  'html.e2e-stable .bloom-stage--motion .bloom-stage__book-tip--in {',
  'html.e2e-stable .bloom-stage--motion .bloom-book__card--new {',
  'html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn.is-shaking .bloom-seedbag__bag {',
  'html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn.is-opening .bloom-seedbag__mouth {',
  'html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn:not(.is-shaking):not(.is-opening) .bloom-seedbag__bag {',
  'html.e2e-stable .bloom-stage--motion .bloom-book {',
  'html.e2e-stable .bloom-stage--motion .bloom-view {',
  'html.e2e-stable .bloom-stage--motion .bloom-view__card {',
  'html.e2e-stable .bloom-stage--motion .bloom-star::before {',
  'html.e2e-stable .bloom-stage--motion .bloom-star.is-pop::before {',
  'html.e2e-stable .bloom-stage--motion .bloom-egg--firefly .bloom-egg__dot {',
  'html.e2e-stable .bloom-stage--motion .bloom-egg--firefly.is-burst {',
  'html.e2e-stable .bloom-stage--motion .bloom-ambient-firefly > i {',
  'html.e2e-stable .bloom-stage--motion .bloom-warmth--butterfly svg,',
  'html.e2e-stable .bloom-stage--motion .bloom-warmth--sparrow svg {',
  'html.e2e-stable .bloom-stage--motion .bloom-warmth__glow {',
  'html.e2e-stable .bloom-stage--motion .bloom-warmth.is-pop svg,',
  'html.e2e-stable .bloom-stage--motion .bloom-warmth.is-pop .bloom-warmth__glow {',
  'html.e2e-stable .bloom-stage--motion .bloom-warmth.is-arrive::before {',
  'html.e2e-stable .bloom-stage--motion .bloom-egg-prop--branch.is-shake {',
  'html.e2e-stable .bloom-stage--motion .bloom-egg-prop--branch.is-shake .bloom-branch__snow {',
  'html.e2e-stable .bloom-stage--motion .bloom-egg-prop--branch.is-landing {',
  'html.e2e-stable .bloom-stage--motion .bloom-sig.is-show {',
  'html.e2e-stable .bloom-stage--motion .bloom-float {',
  'html.e2e-stable .bloom-stage--motion .bloom-care__ticker {',
  'html.e2e-stable .bloom-stage--motion .bloom-star-layer {',
  'html.e2e-stable .bloom-stage--motion .bloom-scene__orb {',
  'html.e2e-stable .bloom-stage--motion .bloom-clouds__g {',
  'html.e2e-stable .bloom-sheet.bloom-motion {',
  'html.e2e-stable .bloom-sheet.bloom-motion .bloom-sheet__card {',
  'html.e2e-stable .bloom-gift.bloom-motion {',
  'html.e2e-stable .bloom-gift.bloom-motion .bloom-gift__card {',
  'html.e2e-stable .topbar__heart--receive.heart-motion {',
];
const wlOldAbsent = [
  'html.e2e-stable .bloom-stage--motion .bloom-particle {',
  'html.e2e-stable .bloom-stage--motion .bloom-particle > i {',
  'html.e2e-stable .bloom-stage--motion .bloom-egg--butterfly',
  'html.e2e-stable .bloom-stage--motion .bloom-egg--firefly {',
  'html.e2e-stable .bloom-stage--motion .bloom-ambient-firefly {',
  'html.e2e-stable .bloom-stage--motion .bloom-egg--sparrow',
  'html.e2e-stable .bloom-stage--motion .bloom-sparrow__',
  'html.e2e-stable .bloom-flyer',
  'html.e2e-stable .bloom-fly-petal',
  'html.e2e-stable .bloom-heart-petal',
];
const cssUiChecks = [
  ['care-height', /\.bloom-care\s*\{[^}]*height:\s*16px/.test(cssSrc)],
  ['care-transition', cssSrc.includes('transition: opacity 0.26s ease, transform 0.26s ease;')],
  ['care-no-dot', !cssSrc.includes('.bloom-care__dot') && !cssSrc.includes('.bloom-sig__dot')],
  ['sig-padding-sym', /\.bloom-sig\s*\{[^}]*padding:\s*7px 12px;/.test(cssSrc)],
  ['sig-anim', cssSrc.includes('.bloom-sig.is-show { animation: bloom-sig-in 2.4s ease both; }')],
  ['degrade-particles', cssSrc.includes('.bloom-stage:not(.bloom-stage--motion) .bloom-particles-canvas,\n.bloom-stage:not(.bloom-stage--motion) .bloom-fx-canvas { display: none; }')],
  ['degrade-sig-static', /\.bloom-stage:not\(\.bloom-stage--motion\) \.bloom-sig\.is-show\s*\{\s*opacity:\s*1;\s*transform:\s*translate\(-50%,\s*0\);\s*\}/.test(cssSrc)],
  ['degrade-sheet', cssSrc.includes('.bloom-sheet:not(.bloom-motion) .bloom-sheet__card,')],
  ['degrade-gift', cssSrc.includes('.bloom-gift:not(.bloom-motion) .bloom-gift__card { transform: none !important; }')],
  ['flat-heart', cssSrc.includes('.topbar__heart--receive.heart-flat { animation: none !important; }')],
  ['bell-shapes', hasAll(cssSrc, [
    '.note-bell__flower-shape { display: none; }',
    '.note-bell[data-kind="flower"] .note-bell__heart-shape { display: none; }',
    '.note-bell[data-kind="flower"] .note-bell__flower-shape { display: inline; }',
  ])],
  ['keyframes-new', hasAll(cssSrc, [
    '@keyframes bloom-twinkle', '@keyframes bloom-star-pop', '@keyframes bloom-firefly-glow', '@keyframes bloom-firefly-burst',
    '@keyframes bloom-warmth-sway', '@keyframes bloom-warmth-glow', '@keyframes bloom-warmth-pop', '@keyframes bloom-warmth-halo',
    '@keyframes bloom-branch-shake', '@keyframes bloom-branch-snow', '@keyframes bloom-branch-land',
    '@keyframes bloom-sig-in', '@keyframes bloom-float-fall',
  ]) && hasNone(cssSrc, [
    '@keyframes bloom-fall', '@keyframes bloom-float-sway', '@keyframes bloom-leaf-tumble', '@keyframes bloom-hover',
    '@keyframes bloom-bfly-flap', '@keyframes bloom-bfly-away', '@keyframes bloom-wander',
    '@keyframes bloom-sparrow-idle', '@keyframes bloom-sparrow-tail', '@keyframes bloom-blink',
    '@keyframes fly-to-heart', '@keyframes bloom-flower-spin', '@keyframes bloom-heart-petal',
    '@keyframes bloom-fx-goldmain', '@keyframes bloom-fx-goldring', '@keyframes bloom-fx-bagglow',
    '@keyframes bloom-fx-bagspark', '@keyframes bloom-fx-soilripple', '@keyframes bloom-fx-soilcrumb',
  ])],
  ['reduced-motion-new', rmNewSeg.length > 0
    && rmNewSeg.includes('animation: none !important;')
    && rmNewSeg.includes('transition: none !important;')
    && rmNewSeg.includes('.bloom-heart-canvas { display: none !important; }')
    && hasNone(rmNewSeg, ['.bloom-flyer', '.bloom-fly-petal', '.bloom-heart-petal'])],
  ['whitelist-39', hasAll(cssSrc, wlNew) && hasNone(cssSrc, wlOldAbsent)],
  ['whitelist-motion-names', hasAll(cssSrc, [
    'animation-name: bloom-firefly-glow !important;',
    'animation-name: bloom-firefly-burst !important;',
    'animation-name: bloom-warmth-sway !important;',
    'animation-name: bloom-warmth-glow !important;',
    'animation-name: bloom-warmth-pop !important;',
    'animation-name: bloom-warmth-halo !important;',
    'animation-name: bloom-branch-shake !important;',
    'animation-name: bloom-branch-snow !important;',
    'animation-name: bloom-branch-land !important;',
    'animation-name: bloom-sig-in !important;',
    'animation-name: bloom-float-fall !important;',
    'animation-name: bloom-twinkle !important;',
    'animation-name: bloom-star-pop !important;',
    'animation-name: heart-receive !important;',
  ]) && hasNone(cssSrc, [
    'animation-name: fly-to-heart !important;',
    'animation-name: bloom-flower-spin !important;',
    'animation-name: bloom-heart-petal !important;',
  ])],
];
const cssUiMissing = cssUiChecks.filter(([, ok]) => !ok).map(([label]) => label);
check('style.css 花房改版守卫（照料/花礼/归心/降级/白名单）：照料固定高度 16px 与 0.26s 过渡、已无 bloom-care__dot/.bloom-sig__dot 且署名浮条内边距对称 7px 12px；署名 bloom-sig-in 2.4s 且降级静态 opacity 1/animation none；降级隐藏粒子与 FX 画布、天光/云带无过渡、面板/收花卡 transition none/transform none；心意图标双形态切换规则；保留 12 个新 keyframes（星星、萤火虫呼吸/起爆、余温轻摆/微光/轻点/进场 halo、枯枝抖动/积雪滑落、署名、浮粒），旧 13 个 DOM 动效 keyframes + 6 个 bloom-fx-* keyframes 全部移除；reduced-motion 隐藏归心 Canvas 并停动画、无旧飞心 DOM 选择器；e2e-stable 白名单 39 条（种子袋/花笺/书本/赏花/星星/萤火虫/环境光点/余温/枯枝/枝雪/署名/浮粒/面板/收花卡/桃心心跳），旧粒子/蝴蝶/萤火虫容器/寒雀/飞心 DOM 条目已移除；whitelist-motion-names 只含现存动画名与 heart-receive',
  cssUiMissing.length === 0, `missing=${JSON.stringify(cssUiMissing)}`);

/* ───────────── ④ 迁移 SQL / RLS 探针守卫 ───────────── */
const giftsSql = read('supabase/migration-bloom-gifts-care.sql');
const giftsCode = stripSqlComments(giftsSql);
const giftRpcs = [...giftsCode.matchAll(/CREATE OR REPLACE FUNCTION\s+(bloom_[a-z_]+)\s*\(/g)].map((m) => m[1]);
const giftsRequired = [
  "ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS care_events JSONB NOT NULL DEFAULT '[]'::jsonb;",
  'CREATE TABLE IF NOT EXISTS bloom_gifts',
  'CHECK (sender_id <> recipient_id)',
  'uq_bloom_gifts_sender_day',
  'uq_bloom_gifts_unaccepted_recipient',
  'idx_bloom_gifts_recipient_accepted',
  'WHERE accepted_at IS NULL',
  'ENABLE ROW LEVEL SECURITY',
  'CREATE POLICY "bloom_gifts_select_auth" ON bloom_gifts',
  'pg_publication_tables',
  'ALTER PUBLICATION supabase_realtime ADD TABLE bloom_gifts;',
  "'careEvents'",
  "COALESCE(st.care_events, '[]'::jsonb)",
  "'outgoingUnopened'",
  "'sentToday'",
  "'received'",
  "'incoming'",
  'jsonb_array_length(v_events) > 30',
  'LIMIT 30',
  "AT TIME ZONE 'Asia/Shanghai'",
  'unique_violation',
  'invalid_species', 'invalid_recipient', 'not_bloomed', 'daily_limit',
  'recipient_has_unopened', 'already_accepted', 'not_found',
];
const giftsMissing = giftsRequired.filter((t) => !giftsCode.includes(t));
const giftRpcsExpect = ['bloom_get_state', 'bloom_daily_login', 'bloom_todo_reward', 'bloom_feed',
  'bloom_archive', 'bloom_open_seedbag', 'bloom_send_gift', 'bloom_accept_gift'].sort();
check('花礼与照料迁移 SQL 守卫（migration-bloom-gifts-care.sql）：幂等加 bloom_state.care_events 与 bloom_gifts（sender<>recipient、每日每人唯一、未拆唯一部分索引、accepted 索引）；RLS 仅 authenticated SELECT；Realtime publication 幂等加入 bloom_gifts；8 个 RPC（含 send/accept）均 SECURITY DEFINER 且 REVOKE PUBLIC,anon / GRANT authenticated,service_role；快照含 careEvents/outgoingUnopened/sentToday/received/incoming；care_events 裁剪 LIMIT 30、Asia/Shanghai 日键、6 类原因码与 unique_violation 兜底；禁止 bloat 进 bloom_test_reset（根迁移不含测试重置）',
  giftsMissing.length === 0
  && JSON.stringify([...giftRpcs].sort()) === JSON.stringify(giftRpcsExpect)
  && countOcc(giftsCode, 'SECURITY DEFINER') === 8
  && countOcc(giftsCode, 'REVOKE ALL ON FUNCTION bloom_') === 8
  && countOcc(giftsCode, 'FROM PUBLIC, anon;') === 8
  && countOcc(giftsCode, 'GRANT EXECUTE ON FUNCTION bloom_') === 8
  && countOcc(giftsCode, 'TO authenticated, service_role;') === 8
  && countOcc(giftsCode, "care_events = '[]'::jsonb") >= 2
  && !giftsCode.includes('bloom_test_reset'),
  `missing=${JSON.stringify(giftsMissing)} rpcs=${JSON.stringify([...giftRpcs].sort())} `
  + `secdef=${countOcc(giftsCode, 'SECURITY DEFINER')} revoke=${countOcc(giftsCode, 'FROM PUBLIC, anon;')} `
  + `grant=${countOcc(giftsCode, 'TO authenticated, service_role;')}`);

const visitorsSql = read('supabase/migration-bloom-visitors.sql');
const visitorsCode = stripSqlComments(visitorsSql);
const visitorRpcs = [...visitorsCode.matchAll(/CREATE OR REPLACE FUNCTION\s+(bloom_[a-z_]+)\s*\(/g)].map((m) => m[1]);
const visitorsRequired = [
  'ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_day DATE;',
  'ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_kind TEXT;',
  'ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_arrived_at TIMESTAMPTZ;',
  'ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_released_at TIMESTAMPTZ;',
  'ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_released_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;',
  'ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_month DATE;',
  'ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_month_count INT NOT NULL DEFAULT 0;',
  'bloom_state_visitor_kind_check',
  "CHECK (visitor_kind IS NULL OR visitor_kind IN ('butterfly', 'firefly', 'sparrow'))",
  'bloom_state_visitor_month_count_check',
  'CHECK (visitor_month_count >= 0)',
  'CREATE OR REPLACE FUNCTION bloom_visitor_plan(',
  'IMMUTABLE',
  "md5('bloom-visitor-v1:' || p_day::text)",
  'v_prob := 0.35 + v_care * 0.02',
  'v_cap := v_month_count >= 15;',
  'v_forced := (NOT v_cap) AND v_month_count < 10',
  "WHEN v_month BETWEEN 3 AND 5 THEN 'butterfly'",
  'WHEN v_month BETWEEN 6 AND 8 THEN',
  "WHEN v_month BETWEEN 9 AND 11 THEN 'firefly'",
  'CREATE OR REPLACE FUNCTION bloom_get_state()',
  'FOR UPDATE',
  "AT TIME ZONE 'Asia/Shanghai'",
  "'visitor'",
  "'monthCount'",
  "'warmth'",
  "INTERVAL '24 hours'",
  'visitor_released_by IS DISTINCT FROM v_uid',
  'CREATE OR REPLACE FUNCTION bloom_release_visitor()',
  "v_reason := 'no_visitor';",
  "v_reason := 'already_released';",
  'GET DIAGNOSTICS v_rows = ROW_COUNT;',
  "'visitorKind'",
  "'releasedBy'",
  'REVOKE ALL ON FUNCTION bloom_get_state() FROM PUBLIC, anon;',
  'REVOKE ALL ON FUNCTION bloom_visitor_plan(DATE, INT, INT, INT, INT, INT) FROM PUBLIC, anon;',
  'REVOKE ALL ON FUNCTION bloom_release_visitor() FROM PUBLIC, anon;',
  'GRANT EXECUTE ON FUNCTION bloom_get_state() TO authenticated, service_role;',
  'GRANT EXECUTE ON FUNCTION bloom_visitor_plan(DATE, INT, INT, INT, INT, INT) TO authenticated, service_role;',
  'GRANT EXECUTE ON FUNCTION bloom_release_visitor() TO authenticated, service_role;',
];
const visitorsMissing = visitorsRequired.filter((t) => !visitorsCode.includes(t));
const visitorRpcsExpect = ['bloom_visitor_plan', 'bloom_get_state', 'bloom_release_visitor'].sort();
check('来访者迁移 SQL 守卫（migration-bloom-visitors.sql）：幂等新增 7 个 visitor_* 列 + 2 个 CHECK（kind 枚举/月计数≥0）；bloom_visitor_plan IMMUTABLE 纯函数（日骰 md5、P=0.35+照料×0.02+养分步进、保底<10/封顶≥15、种类按月/时段）；重建 bloom_get_state（Asia/Shanghai 日界、FOR UPDATE 懒评估、快照含 visitor.day/kind/present/releasedBy/releasedAt/warmth(24h 且 released_by 非查看者)/monthCount）；bloom_release_visitor 先点先得（no_visitor/already_released/条件 UPDATE 影响行数兜底、返回 visitorKind/releasedBy）；3 个函数 REVOKE PUBLIC,anon / GRANT authenticated,service_role；根迁移不含 bloom_test_reset',
  visitorsMissing.length === 0
  && JSON.stringify([...visitorRpcs].sort()) === JSON.stringify(visitorRpcsExpect)
  && countOcc(visitorsCode, 'SECURITY DEFINER') === 2
  && countOcc(visitorsCode, 'REVOKE ALL ON FUNCTION bloom_') === 3
  && countOcc(visitorsCode, 'FROM PUBLIC, anon;') === 3
  && countOcc(visitorsCode, 'GRANT EXECUTE ON FUNCTION bloom_') === 3
  && countOcc(visitorsCode, 'TO authenticated, service_role;') === 3
  && !visitorsCode.includes('bloom_test_reset'),
  `missing=${JSON.stringify(visitorsMissing)} rpcs=${JSON.stringify([...visitorRpcs].sort())} `
  + `secdef=${countOcc(visitorsCode, 'SECURITY DEFINER')} revoke=${countOcc(visitorsCode, 'REVOKE ALL ON FUNCTION bloom_')} `
  + `grant=${countOcc(visitorsCode, 'GRANT EXECUTE ON FUNCTION bloom_')}`);

const visitorTestSql = read('supabase/test-only/bloom-visitor-test.sql');
const visitorTestCode = stripSqlComments(visitorTestSql);
const visitorTestRequired = [
  'CREATE OR REPLACE FUNCTION bloom_visitor_test_set(',
  'p_kind TEXT DEFAULT NULL',
  'p_released_by UUID DEFAULT NULL',
  'p_released_at TIMESTAMPTZ DEFAULT NULL',
  'p_month_count INT DEFAULT 0',
  'v_uid IS NULL',
  'visitor_day = v_day',
  'visitor_kind = p_kind',
  'visitor_released_at = p_released_at',
  'visitor_released_by = CASE WHEN p_released_at IS NOT NULL THEN p_released_by ELSE NULL END',
  'visitor_month_count = GREATEST(COALESCE(p_month_count, 0), 0)',
  "RETURN bloom_get_state() || jsonb_build_object('ok', true);",
  'REVOKE ALL ON FUNCTION bloom_visitor_test_set(TEXT, UUID, TIMESTAMPTZ, INT) FROM PUBLIC, anon;',
  'GRANT EXECUTE ON FUNCTION bloom_visitor_test_set(TEXT, UUID, TIMESTAMPTZ, INT) TO authenticated, service_role;',
];
const visitorTestMissing = visitorTestRequired.filter((t) => !visitorTestCode.includes(t));
check('来访者测试置位 SQL 守卫（test-only/bloom-visitor-test.sql）：bloom_visitor_test_set(kind/released_by/released_at/month_count) 校验 auth.uid()、把 visitor_day 钉为今日并写/清 7 列与余温、返回同构快照 + ok；REVOKE PUBLIC,anon / GRANT authenticated,service_role；不在根迁移目录',
  visitorTestMissing.length === 0
  && !visitorsCode.includes('bloom_visitor_test_set')
  && !baseSql.includes('bloom_visitor_test_set')
  && !giftsCode.includes('bloom_visitor_test_set'),
  `missing=${JSON.stringify(visitorTestMissing)}`);

const resetSql = read('supabase/test-only/bloom-test-reset.sql');
const resetCode = stripSqlComments(resetSql);
const resetRequired = [
  "care_events = '[]'::jsonb",
  'visitor_day = NULL',
  'visitor_kind = NULL',
  'visitor_arrived_at = NULL',
  'visitor_released_at = NULL',
  'visitor_released_by = NULL',
  'visitor_month = NULL',
  'visitor_month_count = 0',
  'DELETE FROM bloom_gifts WHERE id IS NOT NULL;',
  'RETURN bloom_get_state()',
  'REVOKE ALL ON FUNCTION bloom_test_reset() FROM PUBLIC, anon;',
  'GRANT EXECUTE ON FUNCTION bloom_test_reset() TO authenticated, service_role;',
];
const resetMissing = resetRequired.filter((t) => !resetCode.includes(t));
const rootSqlClean = [baseSql, expandSql, cleanupSql, giftsCode, visitorsCode].every((src) => !src.includes('bloom_test_reset'));
const rlsSrc = read('app-e2e/scripts/check-rls.mjs');
const rlsOk = hasAll(rlsSrc, [
  "table: 'bloom_gifts'",
  "name: 'bloom_send_gift'",
  "name: 'bloom_accept_gift'",
  "['bloom_send_gift',",
  "['bloom_accept_gift',",
  "name: 'bloom_release_visitor'",
  "name: 'bloom_visitor_plan'",
  "name: 'bloom_visitor_test_set'",
  "['bloom_release_visitor',",
  "['bloom_visitor_plan',",
  "['bloom_visitor_test_set',",
]);
check('测试重置与 RLS 探针守卫：test-only/bloom-test-reset.sql 清 care_events=\'[]\' + 7 个 visitor_* 列（visitor_month_count=0）+ DELETE FROM bloom_gifts WHERE id IS NOT NULL（safeupdate 需 WHERE）+ 返回 bloom_get_state() 快照，并 REVOKE PUBLIC,anon / GRANT authenticated,service_role；根目录迁移均不含 bloom_test_reset；check-rls.mjs 已登记 bloom_gifts 表与 bloom_send_gift/bloom_accept_gift/bloom_release_visitor/bloom_visitor_plan/bloom_visitor_test_set 探针与白名单',
  resetMissing.length === 0 && rootSqlClean && rlsOk,
  `resetMissing=${JSON.stringify(resetMissing)} rootClean=${rootSqlClean} rlsOk=${rlsOk}`);

console.log(`\n== 花房静态守卫：${passed} 通过 / ${failed} 失败 ==\n`);
if (failed > 0) {
  console.error('失败项：');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
