#!/usr/bin/env node
/**
 * 花房四时场景 / 来访者 / 余温 / 降级通道组件测试（夜间 E2E 分层 P1 后续轮，PR 门禁 Node 回归）。
 *
 * 背景：
 *   夜间 test_bloom_stage.py §15.2/§15.4/§15.6 依赖真实双账号与测试库验证来访者放走、
 *   Realtime 余温流转；而四时场景（Canvas 风场粒子 / 天光 / 云带 / 星月 / 氛围光点）、
 *   蝴蝶/寒雀/萤火虫的 DOM+Canvas 表现与放走动画、星星彩蛋文案轮换、余温 DOM 与轻提示、
 *   降级通道（e2e-stable + __e2e_fx_off=1）静态表现，都是 public/js/bloom.js +
 *   bloom-canvas-fx.js + style.css 的确定性组件行为，不应只靠夜间登录才能拦住。
 *
 *   本文件通过 scripts/bloom_harness.mjs 静态台架直接加载产品真实模块与 style.css，
 *   仅把数据层 db.js / supabase.js 替换为内存 stub（零网络、零数据库、零登录，挂 guardReadOnly），
 *   用 Playwright page.clock 假时钟推进入场/悬停/飞走/浮粒清理，断言与 E2E 同口径：
 *     · 花房结构（M 动效）：motion、16 星、氛围/余温层、4 张常驻 Canvas、无 DOM 粒子
 *     · 春清晨 / 夏白天 / 秋黄昏 / 冬白天 / 冬夜晚 / 夏夜晚 六组场景：粒子数量与远近层、
 *       画布尺寸=容器×DPR、Canvas 两帧像素不同、天光尺寸/坐标/配色、云带分组 opacity、
 *       环境光滤镜、星层与弯月、夏夜氛围光点周期/相位/漂移、天空变量
 *     · 蝴蝶：DOM 命中区 38×32 + Canvas 待机 + 入场（侧边外 26px / 1.6–4.6s）→ 悬停 → 落点；
 *       点击放走 is-fly + Canvas 2050ms + 提示 + 飞走后节点移除/画布像素清零/不重生
 *     · 寒雀：DOM 64×58 + 带雪枯枝 + 常驻画布；入场复用飞走渲染器画外飞入 2000ms（t=0.86≈1720ms
 *       落枝 .is-landing + 3 粒枝雪浮粒，结束后回待机静止基线）；入场中点击从当前姿态无缝转飞走
 *       （首帧 dx/dy ±1px、无落枝浮粒/晃枝）；正常点击 is-canvas-fly + 11 粒浮粒（9 雪 2 金、
 *       无羽毛/冷蓝边）+ 枯枝抖动 + Canvas 1850ms 四帧绘制 + 飞走后清理/不重生；起飞中途关房重开不重建
 *     · 萤火虫：时段不匹配静默不显示（冬夜 / 夏白天）、夏夜真访客 + 4 氛围光点漂移与呼吸变量、
 *       访客/氛围统一 anni-firefly.webp bokeh 贴图（18px 较亮 / 14px 偏淡无 box-shadow）、
 *       点击起爆 --fx-x/y + 4 金光 + 620ms 后移除 + 4 氛围光点保留
 *     · 自然彩蛋·星星：is-pop + bloom-star-pop 0.7s + 3 金色浮粒 + 前两句提示轮换 + 浮粒清理
 *     · 余温：DOM/aria/40×40/进场动画 + 进场轻提示一次 + 同舞台刷新去重 + 轻点 is-pop 与
 *       带放走人名字的文案 + 重开花房再次提示
 *     · 降级通道：夏夜静态（无 motion / 画布隐藏 / 无动画）、点星无浮粒、萤火虫与寒雀即时移除、
 *       常驻空画布保留、无飞行钩子、仍出提示、不重生
 *   E2E 仍保留：双账号真实库 + Realtime 同步、测试置位 RPC、余温跨端流转与花礼全链路。
 *
 * 用法：node scripts/test_bloom_scene_component.mjs
 * 依赖 Playwright Chromium（CI 在 Node Regression 之前已安装）；仅服务本地 public/ 只读文件。
 */
import {
  startBloomHarness, openStage, closeStage, refreshBloom, setScene,
  resetHints, hints, waitHint, waitFn, canvasSig, stageSnap, sceneSnap,
} from './bloom_harness.mjs';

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
const opOne = (v) => Number(v) >= 0.99;
const opZero = (v) => Number(v) <= 0.01;
const fmt = (v) => { try { return typeof v === 'string' ? v : JSON.stringify(v); } catch (_e) { return String(v); } };

async function advanceUntil(page, pred, arg, maxMs = 12000, step = 200) {
  let elapsed = 0;
  while (elapsed < maxMs) {
    await page.clock.runFor(step);
    elapsed += step;
    if (await page.evaluate(pred, arg)) return true;
  }
  return false;
}

async function setVisitor(page, kind, opts = null) {
  return page.evaluate(({ kind, opts }) => {
    const r = window.__bloomStub.visitorTestSet(kind, opts);
    return r;
  }, { kind, opts });
}

async function sceneAt(page, season, time, waitMs = 700) {
  const ok = await setScene(page, season, time);
  if (!ok) return null;
  await page.waitForTimeout(waitMs);
  return page.evaluate(sceneSnap);
}

const h = await startBloomHarness();
try {
  const page = await h.newPage({ fxOff: false });
  await page.evaluate(() => {
    window.__bloomStub.state.nutrients = 10;
    window.__bloomStub.wallet = { water: 10, fertilizer: 10 };
  });
  await refreshBloom(page);
  const opened = await openStage(page);
  const openedStage = await waitFn(page, () => {
    const st = document.querySelector('.bloom-stage');
    return !!st && st.classList.contains('bloom-stage--motion') && st.dataset.g === '0.333';
  }, null, 5000, 'M 花房打开 g=0.333');
  check('花房组件测试台架：真实 bloom.js 打开花房，e2e-stable + 动效通道挂 bloom-stage--motion', opened && openedStage, fmt(await page.evaluate(stageSnap)));

  // ===== 1. 花房结构 =====
  let sc = await page.evaluate(sceneSnap);
  check(
    '花房结构（M 动效）：e2e-stable 下挂 bloom-stage--motion；场景层/星星层（16 颗）/彩蛋层/氛围光点层（z4、pointer-events none）/余温层（z7、pointer-events none）/照料行/署名节点/三层环境光齐全',
    sc && sc.motion === true && sc.stable === true && sc.stars === 16
      && sc.care !== null && sc.sig !== null && sc.orb !== null
      && sc.ambientCount === 3
      && sc.ambient.layer === true && sc.ambient.layerZ === '4' && sc.ambient.layerPe === 'none'
      && sc.warmth.layer === true && sc.warmth.layerZ === '7' && sc.warmth.layerPe === 'none'
      && sc.fx.motion === true
      && ['particles', 'eggs', 'sparrow', 'fx'].every((k) => sc.canvasLayers[k] !== null)
      && sc.particles.domCount === 0
      && sc.canvasLayers.particles.display === 'block',
    fmt({ time: sc.time, season: sc.season, stars: sc.stars, ambientCount: sc.ambientCount, warmth: sc.warmth, canvasLayers: sc.canvasLayers })
  );

  // ===== 2. 春 · 清晨 =====
  sc = await sceneAt(page, 'spring', 'dawn', 700);
  const starOff = await waitFn(page, () => {
    const l = document.querySelector('.bloom-star-layer');
    return !!l && parseFloat(getComputedStyle(l).opacity) < 0.01;
  }, null, 2500, '清晨星星层淡出');
  const sig1 = await canvasSig(page, '.bloom-particles-canvas');
  await page.clock.runFor(120);
  const sig2 = await canvasSig(page, '.bloom-particles-canvas');
  const sp = sc.particles;
  check(
    '四时场景·春清晨（今日无访客）：data-time=dawn/season=spring；Canvas 环境风场 6 片花瓣（4 远 +2 近）无雪/叶/光尘/柔光、DOM 无 .bloom-particle、画布可见且两帧采样像素不同、像素尺寸=容器×DPR（容器占舞台约 72%）；无彩蛋无氛围光点无余温；天光 330×176@18.5%/61% + 云带仅 dawn 组 opacity 1（orb→clouds→hills 顺序、0.6s 过渡）；环境光 sepia(0.14) brightness(1.02)；星星层隐藏且星点 pointer-events none',
    sc && starOff && sc.time === 'dawn' && sc.season === 'spring'
      && sp.total === 6 && sp.petal === 6 && sp.far === 4 && sp.near === 2
      && sp.leaf === 0 && sp.snow === 0 && sp.dust === 0 && sp.gold === 0
      && sp.canvas === true && sp.domCount === 0 && sp.canvasDisplay === 'block'
      && sp.canvasAria === 'true' && sp.canvasPe === 'none' && sp.canvasPos === 'absolute'
      && Math.abs(sp.canvasW - sp.envW * sp.dpr) <= 1
      && Math.abs(sp.canvasH - sp.envH * sp.dpr) <= 1
      && Math.abs(sp.canvasCssW - sp.envW) <= 1 && Math.abs(sp.canvasCssH - sp.envH) <= 1
      && sp.hostRatio >= 0.69 && sp.hostRatio <= 0.75
      && sig1 && sig1.a > 8 && sig2 && sig2.a > 8 && sig1.sum !== sig2.sum
      && sc.eggs.total === 0 && sc.eggs.butterfly === 0 && sc.eggs.firefly === 0 && sc.eggs.sparrow === 0
      && sc.canvasLayers.eggs && sc.canvasLayers.eggs.display === 'block'
      && sc.canvasLayers.sparrow && sc.canvasLayers.sparrow.display === 'block'
      && sc.ambient.count === 0 && sc.warmth.count === 0
      && sc.orb.w === '330px' && sc.orb.h === '176px'
      && Math.abs(sc.orbGeo.cx - 18.5) <= 0.4 && Math.abs(sc.orbGeo.cy - 61) <= 0.4
      && String(sc.orb.boxShadow || 'none').trim() === 'none'
      && String(sc.orb.bg || '').includes('255, 236, 212') && String(sc.orb.bg || '').includes('255, 214, 190')
      && sc.orbGeo.transDur === '0.6s'
      && sc.clouds.exists && sc.clouds.groups === 3 && sc.clouds.paths === 6
      && opOne(sc.clouds.dawn) && opZero(sc.clouds.day) && opZero(sc.clouds.dusk)
      && sc.clouds.transDur === '0.6s'
      && sc.clouds.order.slice(0, 5).join(',') === 'bloom-scene__sky,bloom-scene__glow,bloom-scene__orb,bloom-scene__clouds,bloom-scene__hills'
      && sc.vars.orbSize === '' && sc.vars.orbX === ''
      && String(sc.ambientFilter || '').trim() === 'sepia(0.14) brightness(1.02)'
      && sc.stars === 16 && sc.star.pe === 'none' && sc.star.anim === 'bloom-twinkle'
      && opZero(sc.starLayer.opacity)
      && sc.starLayer.transProp === 'opacity' && sc.starLayer.transDur === '0.6s',
    fmt({ time: sc.time, season: sc.season, sp, orb: sc.orb, geo: sc.orbGeo, clouds: sc.clouds, amb: sc.ambientFilter, sig1, sig2 })
  );

  // ===== 3. 蝴蝶访客（共享一只，合适时段出现） =====
  const vRes = await setVisitor(page, 'butterfly');
  await refreshBloom(page);
  const bflyWait = await waitFn(page, () => {
    const b = document.querySelector('.bloom-egg--butterfly');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!b && !b.classList.contains('is-leaving') && !!(d && d.bfly && d.bfly.mode === 'idle');
  }, null, 4000, '蝴蝶 DOM + Canvas 待机');
  sc = await page.evaluate(sceneSnap);
  const sv = sc.eggs;
  const svAnim = sv.butterflyAnim;
  check(
    '来访者·春清晨蝴蝶（共享一只）：测试置位 butterfly + 刷新快照 → 蝴蝶 1 只（38×32 透明命中区、aria=蝴蝶、可点），DOM 内层/翅膀/按钮动画全 none；无萤火虫/寒雀/氛围光点/余温；快照 visitor.present=true/kind=butterfly/day=今日',
    vRes && vRes.ok === true && vRes.visitor && vRes.visitor.present === true
      && vRes.visitor.kind === 'butterfly' && vRes.visitor.day === '2026-04-15'
      && bflyWait && sc.time === 'dawn' && sc.season === 'spring'
      && sv.total === 1 && sv.butterfly === 1 && sv.firefly === 0 && sv.sparrow === 0
      && svAnim && svAnim.innerVis === 'hidden'
      && svAnim.innerAnim === 'none' && svAnim.wingsAnim === 'none' && svAnim.bflyAnim === 'none'
      && svAnim.pe === 'auto' && svAnim.aria === '蝴蝶'
      && svAnim.rect[2] === 38 && svAnim.rect[3] === 32
      && sc.canvasLayers.eggs && sc.canvasLayers.eggs.display === 'block'
      && sc.ambient.count === 0 && sc.warmth.count === 0,
    fmt({ vRes: vRes && vRes.visitor, wait: bflyWait, sv, svAnim, ambient: sc.ambient, warmth: sc.warmth })
  );

  // 入场 → 悬停 → 落点（假时钟推进）
  const entrySeen = await advanceUntil(page, () => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!(d && d.bfly && d.bfly.mode === 'idle' && d.bfly.entry === true);
  }, null, 4000, 150);
  const entryState = await page.evaluate(() => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return d ? d.bfly : null;
  }) || {};
  const hoverSeen = await advanceUntil(page, () => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!(d && d.bfly && d.bfly.mode === 'idle' && d.bfly.entry === false && d.bfly.air === true);
  }, null, 9000, 200);
  const eSig1 = await canvasSig(page, '.bloom-eggs-canvas');
  await page.clock.runFor(120);
  const eSig2 = await canvasSig(page, '.bloom-eggs-canvas');
  const landedSeen = await advanceUntil(page, () => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const b = d && d.bfly;
    return !!(b && b.mode === 'idle' && b.entry === false && b.air === false && (b.wander === true || b.perch !== ''));
  }, null, 9000, 200);
  check(
    '蝴蝶首次入场：从离悬停点最近的屏幕侧边外 15–20px/s 慢速飞入（起点在画布外 26px、时长 1.6–4.6s、落点空中悬停 → 悬停后飞向花/叶落点）；Canvas 悬停待机帧有像素且两帧不同',
    entrySeen && hoverSeen && landedSeen
      && entryState.mode === 'idle' && entryState.placed === true && entryState.entry === true
      && entryState.entryDur >= 1600 && entryState.entryDur <= 4600
      && (entryState.entryFromX <= -20 || entryState.entryFromX >= entryState.stageW + 20)
      && entryState.entryToX > 0 && entryState.entryToY > 0
      && eSig1 && eSig1.a > 20 && eSig2 && eSig2.a > 20 && eSig1.sum !== eSig2.sum,
    fmt({ entrySeen, hoverSeen, landedSeen, entryState, eSig1, eSig2 })
  );

  // ===== 4. 夏 · 白天 =====
  sc = await sceneAt(page, 'summer', 'day', 700);
  const sSig1 = await canvasSig(page, '.bloom-particles-canvas');
  await page.clock.runFor(120);
  const sSig2 = await canvasSig(page, '.bloom-particles-canvas');
  const spSum = sc.particles;
  check(
    '四时场景·夏白天：Canvas 风场 2 片叶 + 2 光尘（均远层，画布可见、两帧像素不同）；今日访客蝴蝶仍 1 只；无氛围光点/余温；白天晴光 212×212@76%/15% + 云带仅 day 组 opacity 1；星星层 opacity 0 且星点不可点',
    sc && sc.time === 'day' && sc.season === 'summer'
      && spSum.total === 4 && spSum.leaf === 2 && spSum.dust === 2 && spSum.far === 4 && spSum.near === 0
      && spSum.petal === 0 && spSum.snow === 0 && spSum.gold === 0
      && spSum.canvas === true && spSum.domCount === 0 && spSum.canvasDisplay === 'block'
      && Math.abs(spSum.canvasW - spSum.envW * spSum.dpr) <= 1
      && Math.abs(spSum.canvasH - spSum.envH * spSum.dpr) <= 1
      && sSig1 && sSig1.a > 8 && sSig2 && sSig2.a > 8 && sSig1.sum !== sSig2.sum
      && sc.eggs.butterfly === 1 && sc.eggs.firefly === 0
      && sc.fx.bfly && sc.fx.bfly.mode === 'idle'
      && sc.ambient.count === 0 && sc.warmth.count === 0
      && sc.orb.w === '212px' && sc.orb.h === '212px'
      && Math.abs(sc.orbGeo.cx - 76) <= 0.4 && Math.abs(sc.orbGeo.cy - 15) <= 0.4
      && String(sc.orb.boxShadow || 'none').trim() === 'none'
      && String(sc.orb.bg || '').includes('255, 248, 221')
      && opZero(sc.clouds.dawn) && opOne(sc.clouds.day) && opZero(sc.clouds.dusk)
      && sc.star.pe === 'none' && opZero(sc.starLayer.opacity),
    fmt({ time: sc.time, season: sc.season, spSum, orb: sc.orb, geo: sc.orbGeo, clouds: sc.clouds, eggs: sc.eggs, sSig1, sSig2 })
  );

  // 蝴蝶放走（动效 + 先点先得 + 不重生）
  await resetHints(page);
  const bflyBox = await page.locator('.bloom-egg--butterfly').boundingBox();
  await page.locator('.bloom-egg--butterfly').click({ force: true });
  await page.waitForTimeout(20);
  const bflySeen = await waitFn(page, () => {
    const b = document.querySelector('.bloom-egg--butterfly');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!b && b.classList.contains('is-fly') && !!(d && d.bfly && d.bfly.mode === 'fly' && d.bfly.hasOnDone === true);
  }, null, 2000, '蝴蝶飞走');
  const bflyAfter = await page.evaluate(() => {
    const b = document.querySelector('.bloom-egg--butterfly');
    if (!b) return null;
    const cs = getComputedStyle(b);
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const bf = d && d.bfly ? d.bfly : null;
    return {
      cls: [...b.classList], anim: cs.animationName, dur: cs.animationDuration, pe: cs.pointerEvents,
      floats: document.querySelectorAll('.bloom-float').length,
      petalFloats: document.querySelectorAll('.bloom-float--petal').length,
      state: bf ? { mode: bf.mode, hasOnDone: bf.hasOnDone, flyDur: bf.flyDur, placed: bf.placed } : null,
    };
  });
  const bflyHint = await waitHint(page, '蝴蝶扇了扇翅膀，飞走了。');
  const bflyRel = await page.evaluate(() => {
    const v = window.__bloomStub.visitor;
    return { present: v.present, kind: v.kind, releasedBy: v.releasedBy, releasedAt: v.releasedAt, warmth: v.warmth };
  });
  const bflyGone = await advanceUntil(page, () => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return document.querySelectorAll('.bloom-egg').length === 0
      && document.querySelectorAll('.bloom-egg-prop--branch').length === 0
      && document.querySelectorAll('.bloom-eggs-canvas').length === 1
      && !!d && d.bfly === null;
  }, null, 4000, 200);
  await advanceUntil(page, () => true, null, 2000, 500);
  sc = await page.evaluate(sceneSnap);
  const bflyCvEnd = await canvasSig(page, '.bloom-eggs-canvas');
  check(
    '来访者·蝴蝶放走（动效，先点先得）：点击 38×32 命中区后加 is-fly + is-leaving（pointer-events none、无 CSS 飞走动画）+ Canvas 2.05s 飞走弧线（mode=fly/flyDur=2050/hasOnDone）、无浮粒、轻提示「蝴蝶扇了扇翅膀，飞走了。」且不弹 toast；服务端快照 present=false/releasedBy=本人/warmth=null；飞走结束后移除节点/画布像素清零/不重生（0 彩蛋/0 枯枝、常驻画布保留）',
    bflyBox && bflyBox.width > 0 && bflyBox.height > 0
      && bflySeen && bflyHint && bflyAfter
      && bflyAfter.cls.includes('is-fly') && bflyAfter.cls.includes('is-leaving')
      && bflyAfter.anim === 'none' && bflyAfter.dur === '0s' && bflyAfter.pe === 'none'
      && bflyAfter.state && bflyAfter.state.mode === 'fly'
      && bflyAfter.state.hasOnDone === true && bflyAfter.state.flyDur === 2050
      && bflyAfter.floats === 0 && bflyAfter.petalFloats === 0
      && bflyHint && !(await page.evaluate(() => !!document.querySelector('.toast--show')))
      && bflyRel.present === false && bflyRel.kind === 'butterfly'
      && bflyRel.releasedBy === 'u-alpha' && bflyRel.warmth === null
      && bflyGone && sc
      && sc.eggs.total === 0 && sc.eggs.butterfly === 0
      && sc.eggs.sparrowCanvas === 1 && sc.fx.bfly === null
      && bflyCvEnd && bflyCvEnd.a === 0
      && sc.ambient.count === 0 && sc.warmth.count === 0,
    fmt({ bflyBox, bflySeen, bflyHint, bflyAfter, bflyRel, bflyGone, eggs: sc && sc.eggs, end: bflyCvEnd, warmth: sc && sc.warmth })
  );

  // ===== 5. 秋 · 黄昏 =====
  sc = await sceneAt(page, 'autumn', 'dusk', 700);
  const spDusk = sc.particles;
  check(
    '四时场景·秋黄昏：data-time=dusk/season=autumn；Canvas 风场 4 片落叶（3 远 +1 近，画布可见、尺寸=容器×DPR）；无彩蛋；黄昏余晖 350×184@18%/61.5% + 云带仅 dusk 组 opacity 1；环境光 sepia(0.25) saturate(1.05)',
    sc && sc.time === 'dusk' && sc.season === 'autumn'
      && spDusk.total === 4 && spDusk.leaf === 4 && spDusk.far === 3 && spDusk.near === 1
      && spDusk.petal === 0 && spDusk.snow === 0 && spDusk.dust === 0 && spDusk.gold === 0
      && spDusk.canvas === true && spDusk.domCount === 0 && spDusk.canvasDisplay === 'block'
      && Math.abs(spDusk.canvasW - spDusk.envW * spDusk.dpr) <= 1
      && Math.abs(spDusk.canvasH - spDusk.envH * spDusk.dpr) <= 1
      && sc.eggs.total === 0
      && sc.orb.w === '350px' && sc.orb.h === '184px'
      && Math.abs(sc.orbGeo.cx - 18) <= 0.4 && Math.abs(sc.orbGeo.cy - 61.5) <= 0.4
      && String(sc.orb.boxShadow || 'none').trim() === 'none'
      && String(sc.orb.bg || '').includes('255, 192, 132') && String(sc.orb.bg || '').includes('255, 176, 114')
      && sc.vars.orbSize === '' && sc.vars.orbX === '' && sc.vars.orbY === ''
      && opZero(sc.clouds.dawn) && opZero(sc.clouds.day) && opOne(sc.clouds.dusk)
      && String(sc.ambientFilter || '').trim() === 'sepia(0.25) saturate(1.05)'
      && sc.star.pe === 'none',
    fmt({ time: sc.time, season: sc.season, spDusk, orb: sc.orb, geo: sc.orbGeo, clouds: sc.clouds, amb: sc.ambientFilter })
  );

  // ===== 6. 冬 · 白天 + 寒雀访客 =====
  await setScene(page, 'winter', 'day');
  const vWday = await setVisitor(page, 'sparrow');
  await refreshBloom(page);
  const sparrowWait = await waitFn(page, () => {
    const b = document.querySelector('.bloom-egg--sparrow');
    const br = document.querySelector('.bloom-egg-prop--branch');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!b && !!br && !b.classList.contains('is-leaving')
      && !!(d && d.sparrow && d.sparrow.mode === 'idle' && d.sparrow.entering === true && d.sparrow.pose);
  }, null, 4000, '寒雀 DOM + 枯枝 + Canvas 画外飞入');
  await page.waitForTimeout(80);
  const spEntryEarly = await page.evaluate(() => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const br = document.querySelector('.bloom-egg-prop--branch');
    return {
      dbg: d ? d.sparrow : null,
      floats: document.querySelectorAll('.bloom-float').length,
      branchCls: br ? [...br.classList] : [],
    };
  });
  // 入场前段仍在画外右侧/上方（尚未进入画布），快进到 entryT≈0.35 再采样场景快照与两帧像素
  await page.clock.runFor(Math.max(0, Math.round((0.35 - (spEntryEarly.dbg ? spEntryEarly.dbg.entryT : 0)) * 2000)));
  sc = await page.evaluate(sceneSnap);
  const spW = sc.particles;
  const seW = sc.eggs;
  const spa = seW.sparrowAnim;
  const spCv = sc.canvasLayers.sparrow;
  const spEntryFloats = await page.evaluate(() => {
    const fl = [...document.querySelectorAll('.bloom-float')];
    return { total: fl.length, snow: fl.filter((e) => e.classList.contains('bloom-float--snow')).length };
  });
  const spSig1 = await canvasSig(page, '.bloom-sparrow-canvas');
  await page.clock.runFor(120);
  const spSig2 = await canvasSig(page, '.bloom-sparrow-canvas');
  check(
    '四时场景·冬白天（置入寒雀访客）：Canvas 风场 5 个雪节点（4 远 +1 近）；寒雀 1 只（64×58、aria=寒雀、可点）+ 带雪枯枝 1 根；常驻 .bloom-sparrow-canvas 位于 .bloom-egg-layer 内（absolute / z2 / pointer-events none / aria-hidden，像素尺寸=舞台×DPR），入场中两帧像素不同；DOM 内层/尾羽/眨眼动画全 none、飞行翼 opacity 0；雪帽 2 路径 + 枯枝雪 3 路径（无动画 opacity 1）；入场 2000ms 画外飞入（起帧在画外右侧/上方：pose.dx>20 且 dy<-10，entering=true/landing=false；尚未落枝无 is-landing 无浮粒）；无 flight 持久态；无余温；环境光 none；星星不可点',
    vWday && vWday.ok === true && sparrowWait && sc.time === 'day' && sc.season === 'winter'
      && spEntryEarly && spEntryEarly.dbg && spEntryEarly.dbg.entering === true
      && spEntryEarly.dbg.entryT > 0 && spEntryEarly.dbg.entryT < 0.5
      && spEntryEarly.dbg.landing === false
      && spEntryEarly.dbg.pose && spEntryEarly.dbg.pose.dx > 20 && spEntryEarly.dbg.pose.dy < -10
      && spEntryEarly.dbg.pose.opacity === 1 && spEntryEarly.dbg.pose.wingAlpha > 0.5
      && spEntryEarly.floats === 0
      && !spEntryEarly.branchCls.includes('is-landing') && !spEntryEarly.branchCls.includes('is-shake')
      && sc.fx.sparrow && sc.fx.sparrow.mode === 'idle' && sc.fx.sparrow.fx === false
      && sc.fx.sparrow.entering === true && sc.fx.sparrow.landing === false
      && sc.fx.sparrow.pose && Math.abs(sc.fx.sparrow.pose.dx) > 5
      && spEntryFloats.total === 0
      && spW.total === 5 && spW.snow === 5 && spW.far === 4 && spW.near === 1
      && spW.petal === 0 && spW.leaf === 0 && spW.dust === 0 && spW.gold === 0
      && spW.canvas === true && spW.domCount === 0 && spW.canvasDisplay === 'block'
      && Math.abs(spW.canvasW - spW.envW * spW.dpr) <= 1
      && Math.abs(spW.canvasH - spW.envH * spW.dpr) <= 1
      && seW.total === 1 && seW.sparrow === 1 && seW.branch === 1
      && seW.sparrowCanvas === 1 && seW.sparrowFxActive === false
      && spCv && spCv.parentCls.includes('bloom-egg-layer')
      && spCv.pos === 'absolute' && spCv.z === '2' && spCv.display === 'block'
      && spCv.pe === 'none' && spCv.aria === 'true'
      && Math.abs(spCv.w - spCv.cssW * spCv.dpr) <= 1
      && Math.abs(spCv.h - spCv.cssH * spCv.dpr) <= 1
      && Math.abs(spCv.cssW - spCv.stageW) <= 2 && Math.abs(spCv.cssH - spCv.stageH) <= 2
      && spSig1 && spSig1.a > 30 && spSig2 && spSig2.a > 30 && spSig1.sum !== spSig2.sum
      && spa && spa.innerVis === 'hidden' && spa.innerAnim === 'none'
      && spa.tailAnim === 'none' && spa.eyeAnim === 'none'
      && spa.snowAnim === 'none' && spa.snowOpacity === '1' && spa.snowPaths === 2
      && spa.branchSnowAnim === 'none' && spa.branchSnowOpacity === '1' && spa.branchSnowPaths === 3
      && spa.leaving === false && spa.canvasFly === false && spa.fly === false
      && spa.wingsOpacity === '0' && spa.pe === 'auto' && spa.aria === '寒雀'
      && spa.branchPe === 'none' && spa.rect[2] === 64 && spa.rect[3] === 58
      && sc.ambient.count === 0 && sc.warmth.count === 0
      && String(sc.ambientFilter || 'none').trim() === 'none'
      && sc.star.pe === 'none',
    fmt({ vWday: vWday && vWday.visitor, sparrowWait, spEntryEarly, spEntryFloats, spW, seW, spa, spCv, spSig1, spSig2, fxSparrow: sc.fx.sparrow, amb: sc.ambientFilter })
  );

  // 画外飞入落枝瞬间（t=0.86 ≈1720ms）：独立 is-landing 晃枝 + 3 粒枝雪浮粒；2000ms 入场结束后回纯待机静止基线
  const spEntryNow = await page.evaluate(() => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return d && d.sparrow ? d.sparrow.entryT : 1;
  });
  await page.clock.runFor(Math.max(0, Math.round((0.875 - spEntryNow) * 2000)));
  const spLandHit = await page.evaluate(() => {
    const br = document.querySelector('.bloom-egg-prop--branch');
    const fl = [...document.querySelectorAll('.bloom-float')];
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return {
      cls: br ? [...br.classList] : [],
      anim: br ? getComputedStyle(br).animationName : '',
      dur: br ? getComputedStyle(br).animationDuration : '',
      floats: fl.length,
      snow: fl.filter((e) => e.classList.contains('bloom-float--snow')).length,
      floatAnim: fl[0] ? getComputedStyle(fl[0]).animationName : '',
      floatDurs: fl.map((e) => parseFloat(getComputedStyle(e).animationDuration)),
      dbg: d ? d.sparrow : null,
    };
  });
  // 收翼为几何收拢而非大翅膀原地淡出：落枝后中段双翼仍不透明但翼已明显缩小/下扫/扫回体侧，远翼更早；
  // 轮廓贴合后才进入短窗透明度切换（约 66ms）
  const spFoldNow = await page.evaluate(() => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return d && d.sparrow ? d.sparrow.entryT : 1;
  });
  await page.clock.runFor(Math.max(0, Math.round((0.935 - spFoldNow) * 2000)));
  const spFoldMid = await page.evaluate(() => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return { dbg: d ? d.sparrow : null };
  });
  const spSwapNow = await page.evaluate(() => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return d && d.sparrow ? d.sparrow.entryT : 1;
  });
  await page.clock.runFor(Math.max(0, Math.round((0.961 - spSwapNow) * 2000)));
  const spFoldSwap = await page.evaluate(() => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return { dbg: d ? d.sparrow : null };
  });
  await page.clock.runFor(1400);
  const spLandDone = await page.evaluate(() => {
    const br = document.querySelector('.bloom-egg-prop--branch');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return {
      cls: br ? [...br.classList] : [],
      anim: br ? getComputedStyle(br).animationName : '',
      floats: document.querySelectorAll('.bloom-float').length,
      dbg: d ? d.sparrow : null,
    };
  });
  check(
    '寒雀画外飞入入场（仅动效·2000ms）：Canvas 渲染器从画外右侧上方滑入（8 拍扑翼→t 0.70–0.84 展翼制动→t 0.86–0.97 两翼几何收拢贴合收拢翼轮廓，远翼提前 30ms→0.945–0.978 轮廓重合后短窗切收拢翼），t=0.86（1720ms）落枝瞬间枯枝加独立类 is-landing（bloom-branch-land 0.6s，不混入 is-shake）并从枝上两团雪位置飘 3 粒雪浮粒（bloom-float-fall 0.95s）；调试 entering=true/landing=true、entryT≥0.86、pose 回到枝位（|dx|<2，展翼收拢、落枝 settle dy 有限）；收翼中段 wingAlpha 仍≈1 而近翼 span/angle/ox 已明显下扫收缩、远翼更小（非大翅膀原地淡出），短窗内 wingAlpha 与 foldAlpha 交叉且翼姿态已贴合约目标；约 2.4s 后 is-landing 移除且浮粒清理，入场结束后 entering=false/landing=false、pose 严格回归待机静止基线（dx=dy=0、pitch=0、sx=sy=1、wingAlpha=0、foldAlpha=1）',
    spLandHit.cls.includes('is-landing') && !spLandHit.cls.includes('is-shake')
      && spLandHit.anim === 'bloom-branch-land' && spLandHit.dur === '0.6s'
      && spLandHit.dbg && spLandHit.dbg.entering === true && spLandHit.dbg.landing === true
      && spLandHit.dbg.entryT >= 0.86 && spLandHit.dbg.entryT < 0.99
      && spLandHit.dbg.pose && Math.abs(spLandHit.dbg.pose.dx) < 2
      && typeof spLandHit.dbg.pose.dy === 'number'
      && spLandHit.dbg.pose.wingAlpha > 0.1 && spLandHit.dbg.pose.foldAlpha >= 0 && spLandHit.dbg.pose.foldAlpha < 0.95
      && spLandHit.floats === 3 && spLandHit.snow === 3
      && spLandHit.floatAnim === 'bloom-float-fall'
      && spLandHit.floatDurs.length === 3 && spLandHit.floatDurs.every((d) => d >= 0.89 && d <= 1.01)
      && spFoldMid.dbg && spFoldMid.dbg.entryT >= 0.90 && spFoldMid.dbg.entryT < 0.96
      && spFoldMid.dbg.pose && spFoldMid.dbg.pose.wingAlpha > 0.95 && spFoldMid.dbg.pose.foldAlpha < 0.05
      && spFoldMid.dbg.pose.nearWing && spFoldMid.dbg.pose.farWing
      && spFoldMid.dbg.pose.nearWing.span > 0.58 && spFoldMid.dbg.pose.nearWing.span < 0.82
      && spFoldMid.dbg.pose.nearWing.angle > -5 && spFoldMid.dbg.pose.nearWing.ox < -4
      && spFoldMid.dbg.pose.farWing.span < spFoldMid.dbg.pose.nearWing.span
      && spFoldSwap.dbg && spFoldSwap.dbg.entryT >= 0.945 && spFoldSwap.dbg.entryT < 0.985
      && spFoldSwap.dbg.pose && spFoldSwap.dbg.pose.wingAlpha > 0.02 && spFoldSwap.dbg.pose.wingAlpha < 0.98
      && spFoldSwap.dbg.pose.foldAlpha > 0.02 && spFoldSwap.dbg.pose.foldAlpha < 0.98
      && spFoldSwap.dbg.pose.nearWing && spFoldSwap.dbg.pose.farWing
      && spFoldSwap.dbg.pose.nearWing.angle > 25 && spFoldSwap.dbg.pose.nearWing.span < 0.62
      && spFoldSwap.dbg.pose.nearWing.chord < 0.68
      && spFoldSwap.dbg.pose.nearWing.ox <= -6.8 && spFoldSwap.dbg.pose.nearWing.oy <= -1.7
      && !spLandDone.cls.includes('is-landing') && !spLandDone.cls.includes('is-shake')
      && spLandDone.anim === 'none'
      && spLandDone.floats === 0
      && spLandDone.dbg && spLandDone.dbg.entering === false && spLandDone.dbg.landing === false
      && spLandDone.dbg.pose
      && Math.abs(spLandDone.dbg.pose.dx) < 0.01 && Math.abs(spLandDone.dbg.pose.dy) < 0.01
      && Math.abs(spLandDone.dbg.pose.pitch) < 0.01
      && Math.abs(spLandDone.dbg.pose.sx - 1) < 0.001 && Math.abs(spLandDone.dbg.pose.sy - 1) < 0.001
      && spLandDone.dbg.pose.wingAlpha === 0 && spLandDone.dbg.pose.foldAlpha === 1,
    fmt({ early: spEntryEarly && spEntryEarly.dbg, spLandHit, spFoldMid, spFoldSwap, spLandDone })
  );

  // 放走失败回滚：服务端拒绝时取消退场并恢复有雪枝，不出现空枝（空枝只在收到放走回执后出现）
  await page.evaluate(() => { window.__bloomStub.releaseFail = true; });
  await resetHints(page);
  await page.locator('.bloom-egg--sparrow').click();
  const rbHint = await waitHint(page, '没放走成功，再试一次吧', 4000);
  const rbOk = await waitFn(page, () => {
    const b = document.querySelector('.bloom-egg--sparrow');
    const br = document.querySelector('.bloom-egg-prop--branch');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!b && !b.classList.contains('is-leaving') && !b.classList.contains('is-canvas-fly')
      && !!br && !br.classList.contains('is-bare') && !br.classList.contains('is-shake')
      && br.querySelectorAll('.bloom-branch__snow path').length === 3
      && !!(d && d.sparrow && d.sparrow.mode === 'idle');
  }, null, 4000, '放走失败回滚恢复有雪枝与寒雀');
  await page.evaluate(() => { window.__bloomStub.releaseFail = false; });
  const rbSnap = await page.evaluate(sceneSnap);
  const rbToast = await page.evaluate(() => !!document.querySelector('.toast--show'));
  check(
    '寒雀放走失败回滚：服务端返回失败后取消本端退场并按快照重建寒雀与有雪枯枝（1 只寒雀 + 1 根未 is-bare/未 is-shake 的枯枝、枝雪 3 路径、雪 opacity 1、Canvas 回待机），轻提示「没放走成功，再试一次吧」、不弹全局 toast，不残留空枝',
    rbHint && rbOk && rbSnap && rbToast === false
      && rbSnap.eggs.sparrow === 1 && rbSnap.eggs.branch === 1
      && rbSnap.eggs.branchBare === false && rbSnap.eggs.branchCls.includes('is-bare') === false
      && rbSnap.eggs.branchCls.includes('is-shake') === false
      && rbSnap.eggs.branchSnowPaths === 3 && rbSnap.eggs.branchSnowOpacity === '1'
      && rbSnap.fx.sparrow && rbSnap.fx.sparrow.mode === 'idle'
      && rbSnap.warmth.count === 0,
    fmt({ rbHint, rbOk, rbToast, eggs: rbSnap && rbSnap.eggs, fx: rbSnap && rbSnap.fx.sparrow })
  );
  // 回滚会按快照重建寒雀并重播 2000ms 画外飞入：等落枝晃动与 3 粒枝雪浮粒演完再测正常放走（否则点击会命中入场中分支）
  const rbEntryDone = await advanceUntil(page, () => {
    const br = document.querySelector('.bloom-egg-prop--branch');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!(d && d.sparrow && d.sparrow.mode === 'idle' && !d.sparrow.entering && !d.sparrow.landing)
      && !(br && br.classList.contains('is-landing'))
      && document.querySelectorAll('.bloom-float').length === 0;
  }, null, 5000, 200);

  // 寒雀放走（Canvas 2D 飞走 + 浮粒 + 不重生）
  await resetHints(page);
  await waitFn(page, () => document.querySelectorAll('.bloom-float').length === 0, null, 3000, '浮粒清场');
  const sparrowBox = await page.locator('.bloom-egg--sparrow').boundingBox();
  await page.locator('.bloom-egg--sparrow').click();
  await page.waitForTimeout(20);
  const sparrowSeen = await waitFn(page, () => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!document.querySelector('.bloom-egg--sparrow.is-canvas-fly')
      && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
      && !!window.__bloomSparrowFx
      && !!(d && d.sparrow && d.sparrow.mode === 'fly');
  }, null, 2500, '寒雀进入 Canvas 飞行');
  const sparrowAfter = await page.evaluate(() => {
    const b = document.querySelector('.bloom-egg--sparrow');
    const br = document.querySelector('.bloom-egg-prop--branch');
    const cv = document.querySelector('.bloom-sparrow-canvas');
    const fl = [...document.querySelectorAll('.bloom-float')];
    const fx = window.__bloomSparrowFx;
    if (!b) return null;
    const bs = getComputedStyle(b);
    const cc = cv ? getComputedStyle(cv) : null;
    const fcs = fl[0] ? getComputedStyle(fl[0]) : null;
    const stage = document.querySelector('.bloom-stage');
    const sr = stage ? stage.getBoundingClientRect() : { width: 0, height: 0 };
    const snow = b.querySelector('.bloom-sparrow__snow');
    const bsnow = br ? br.querySelector('.bloom-branch__snow') : null;
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return {
      cls: [...b.classList], pe: bs.pointerEvents,
      svgVis: getComputedStyle(b.querySelector('svg')).visibility,
      innerAnim: getComputedStyle(b.querySelector('.bloom-egg__inner')).animationName,
      snowAnim: snow ? getComputedStyle(snow).animationName : '',
      dpr: Math.min(2.5, window.devicePixelRatio || 1),
      branchCls: br ? [...br.classList] : [],
      branchAnim: br ? getComputedStyle(br).animationName : '',
      branchDur: br ? getComputedStyle(br).animationDuration : '',
      branchSnowAnim: bsnow ? getComputedStyle(bsnow).animationName : '',
      branchSnowDur: bsnow ? getComputedStyle(bsnow).animationDuration : '',
      canvas: cv ? {
        parentCls: cv.parentElement ? String(cv.parentElement.className || '') : '',
        w: cv.width, h: cv.height,
        cssW: cc ? parseFloat(cc.width) : 0, cssH: cc ? parseFloat(cc.height) : 0,
        stageW: sr.width, stageH: sr.height,
        pos: cc ? cc.position : '', z: cc ? cc.zIndex : '', pe: cc ? cc.pointerEvents : '',
        display: cc ? cc.display : '', aria: cv.getAttribute('aria-hidden'),
      } : null,
      fxDbg: d ? d.sparrow : null,
      fx: fx ? {
        duration: fx.duration,
        s0: fx.sample(0), s25: fx.sample(0.25), s50: fx.sample(0.5), s75: fx.sample(0.75), s100: fx.sample(1),
      } : null,
      floats: fl.length,
      floatAnim: fcs ? fcs.animationName : '',
      floatDurs: fl.map((e) => parseFloat(getComputedStyle(e).animationDuration)),
      snowFloats: fl.filter((e) => (getComputedStyle(e).backgroundImage || '').includes('223, 233, 243')).length,
      goldFloats: fl.filter((e) => (getComputedStyle(e).backgroundImage || '').includes('239, 196, 99')).length,
      featherFloats: fl.filter((e) => e.classList.contains('bloom-float--feather')).length,
      snowRim: fl.filter((e) => e.classList.contains('bloom-float--snow') && (getComputedStyle(e).boxShadow || '').includes('122, 152, 186')).length,
      snowWhite: fl.filter((e) => e.classList.contains('bloom-float--snow') && (getComputedStyle(e).boxShadow || '').includes('255, 255, 255') && getComputedStyle(e).width === '6px').length,
      featherBorder: fl.filter((e) => e.classList.contains('bloom-float--feather') && (getComputedStyle(e).borderTopColor || '').includes('141, 101, 66')).length,
    };
  });
  const sparrowDraw = await page.evaluate(() => {
    const fx = window.__bloomSparrowFx;
    const cv = fx && fx.canvas;
    if (!fx || !cv) return null;
    const ctx = cv.getContext('2d');
    const sigAt = (t) => {
      fx.pause(t);
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
      let a = 0;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 8) { a++; sum += d[i] + d[i + 1] + d[i + 2] + d[i + 3]; }
      }
      return { a, sum };
    };
    const f0 = sigAt(0.05);
    const f1 = sigAt(0.2);
    const f2 = sigAt(0.5);
    const f3 = sigAt(0.85);
    const mid = fx.sample(0.5);
    const paused = fx.paused === true;
    fx.resume();
    return { frames: [f0, f1, f2, f3], paused, mid, duration: fx.duration, canvasCount: document.querySelectorAll('.bloom-sparrow-canvas').length };
  });
  const hintSparrow = await waitHint(page, '它把冬天叫醒了。');
  const sa = sparrowAfter || {};
  const saCv = sa.canvas || {};
  const saFx = sa.fx || {};
  const saFx0 = saFx.s0 || {};
  const saFx25 = saFx.s25 || {};
  const saFx50 = saFx.s50 || {};
  const saFx75 = saFx.s75 || {};
  const saFx100 = saFx.s100 || {};
  const saDurs = sa.floatDurs || [];
  const scd = sparrowDraw || {};
  const scdFrames = scd.frames || [{}, {}, {}, {}];
  check(
    '来访者·寒雀放走（动效·Canvas 2D，先点先得）：点击 64×58 命中区后加 is-canvas-fly + is-leaving（pe none、SVG hidden、待机动画 none，mode=fly/fx=true）；常驻画布 absolute/z2/pe none/aria-hidden、像素=舞台×DPR；枯枝 is-shake + bloom-branch-shake 0.6s 且枝雪 bloom-branch-snow 0.6s；11 粒浮粒（9 雪原版白晕无冷蓝 rim + 2 金，无羽毛浮粒，bloom-float-fall，9 粒 0.98–1.17s / 2 粒 1.35s）；轨迹 s0→s50→s100 单调且 dx/dy/pitch/glideMix/opacity 正确；轻提示轮换到第 2 句「它把冬天叫醒了。」不弹 toast',
    sparrowBox && sparrowBox.width > 0 && sparrowBox.height > 0 && rbEntryDone
      && sparrowSeen && hintSparrow && sparrowAfter
      && sa.cls.includes('is-canvas-fly') && sa.cls.includes('is-leaving') && !sa.cls.includes('is-fly')
      && sa.pe === 'none' && sa.svgVis === 'hidden'
      && sa.innerAnim === 'none' && sa.snowAnim === 'none'
      && sa.branchCls.includes('is-shake')
      && sa.branchAnim === 'bloom-branch-shake' && sa.branchDur === '0.6s'
      && sa.branchSnowAnim === 'bloom-branch-snow' && sa.branchSnowDur === '0.6s'
      && saCv.parentCls.includes('bloom-egg-layer')
      && Math.abs(saCv.w - saCv.stageW * sa.dpr) <= 1
      && Math.abs(saCv.h - saCv.stageH * sa.dpr) <= 1
      && Math.abs(saCv.cssW - saCv.stageW) <= 2 && Math.abs(saCv.cssH - saCv.stageH) <= 2
      && saCv.pos === 'absolute' && saCv.z === '2' && saCv.pe === 'none'
      && saCv.display === 'block' && saCv.aria === 'true'
      && sa.fxDbg && sa.fxDbg.mode === 'fly' && sa.fxDbg.fx === true
      && sa.floats === 11 && sa.snowFloats === 9 && sa.goldFloats === 2
      && sa.featherFloats === 0 && sa.snowRim === 0 && sa.snowWhite === 9 && sa.featherBorder === 0
      && sa.floatAnim === 'bloom-float-fall'
      && saDurs.length === 11
      && saDurs.filter((d) => d >= 0.98 && d <= 1.17).length >= 9
      && saDurs.filter((d) => Math.abs(d - 1.35) <= 0.01).length === 2
      && saFx.duration === 1850
      && typeof saFx0.dx === 'number' && Math.abs(saFx0.dx) < 0.01
      && typeof saFx0.dy === 'number' && Math.abs(saFx0.dy) < 0.01
      && typeof saFx0.pitch === 'number' && Math.abs(saFx0.pitch) < 0.01 && saFx0.opacity === 1
      && saFx0.progress === 0 && saFx0.glideMix === 0
      && saFx25.progress > 0 && saFx25.dx < 0 && saFx25.dy < 0
      && saFx25.glideMix === 0 && saFx25.opacity === 1
      && saFx50.progress > saFx25.progress
      && saFx50.dx < saFx25.dx && saFx50.dy < -30
      && saFx50.pitch > 10 && saFx50.glideMix === 0 && saFx50.opacity === 1
      && saFx75.progress > saFx50.progress
      && saFx75.glideMix > 0 && saFx75.glideMix < 1 && saFx75.opacity > 0 && saFx75.opacity < 1
      && saFx75.sx < saFx50.sx
      && saFx100.opacity === 0 && saFx100.glideMix === 1
      && Math.abs(saFx100.progress - 1) < 1e-9
      && Math.abs(saFx100.dx + 152) < 0.01 && Math.abs(saFx100.dy + 82) < 0.01
      && hintSparrow && !(await page.evaluate(() => !!document.querySelector('.toast--show'))),
    fmt({ box: sparrowBox, seen: sparrowSeen, hint: hintSparrow, cls: sa.cls, pe: sa.pe, svgVis: sa.svgVis, innerAnim: sa.innerAnim, snowAnim: sa.snowAnim, branchCls: sa.branchCls, branchAnim: sa.branchAnim, branchDur: sa.branchDur, branchSnowAnim: sa.branchSnowAnim, branchSnowDur: sa.branchSnowDur, canvas: sa.canvas, dpr: sa.dpr, floats: sa.floats, floatAnim: sa.floatAnim, snowFloats: sa.snowFloats, goldFloats: sa.goldFloats, featherFloats: sa.featherFloats, snowRim: sa.snowRim, snowWhite: sa.snowWhite, featherBorder: sa.featherBorder, durs: saDurs, fxDbg: sa.fxDbg, fx: sa.fx })
  );
  check(
    '寒雀 Canvas 2D 实际绘制多帧：pause(0.05/0.2/0.5/0.85) 后画布像素非空（每帧 alpha 像素 >20）且四帧像素签名互不相同；调试钩子 duration=1850、pause/seek/resume/sample 可用',
    sparrowDraw && scd.paused === true && scd.duration === 1850 && scd.canvasCount === 1
      && scdFrames.every((f) => f.a > 20 && f.sum > 0)
      && scdFrames[0].sum !== scdFrames[1].sum
      && scdFrames[1].sum !== scdFrames[2].sum
      && scdFrames[2].sum !== scdFrames[3].sum
      && scd.mid && scd.mid.progress > 0,
    fmt(scd)
  );
  const sparrowGone = await advanceUntil(page, () => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return document.querySelectorAll('.bloom-egg--sparrow').length === 0
      && document.querySelectorAll('.bloom-egg-prop--branch.is-bare').length === 1
      && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
      && !window.__bloomSparrowFx
      && !!d && d.sparrow === null;
  }, null, 4000, 200);
  await advanceUntil(page, () => true, null, 1500, 500);
  sc = await page.evaluate(sceneSnap);
  const spCvEnd = await canvasSig(page, '.bloom-sparrow-canvas');
  const spRel = await page.evaluate(() => {
    const v = window.__bloomStub.visitor;
    return { present: v.present, kind: v.kind, releasedBy: v.releasedBy, warmth: v.warmth };
  });
  check(
    '来访者·寒雀飞走后不重生、空枝留到自然日结束：约 1.85s Canvas 飞走结束移除寒雀、清空画布帧并清 __bloomSparrowFx，枯枝保留为 1 根 is-bare 空枝（积雪隐藏）；继续等待仍 0 寒雀/1 根空枝、常驻 .bloom-sparrow-canvas 保留且像素清零（sparrow=null，无 18s 重生）；服务端 present=false/kind=sparrow/releasedBy=本人/warmth=null，放走者无余温',
    sparrowGone && sc && spRel.present === false && spRel.kind === 'sparrow'
      && spRel.releasedBy === 'u-alpha' && spRel.warmth === null
      && sc.eggs.total === 0 && sc.eggs.sparrow === 0 && sc.eggs.branch === 1
      && sc.eggs.branchBare === true && sc.eggs.branchCls.includes('is-bare')
      && sc.eggs.branchSnowPaths === 3
      && sc.eggs.sparrowCanvas === 1 && sc.eggs.sparrowFxActive === false
      && sc.fx.sparrow === null
      && spCvEnd && spCvEnd.a === 0 && sc.warmth.count === 0,
    fmt({ sparrowGone, spRel, eggs: sc && sc.eggs, fx: sc && sc.fx.sparrow, sig: spCvEnd, warmth: sc && sc.warmth })
  );

  // 入场中点击无缝转飞走（采样点击前后首帧姿态）＋ 起飞中途关闭花房 → 重开不重建
  const vSp2 = await setVisitor(page, 'sparrow');
  await refreshBloom(page);
  const ready2 = await waitFn(page, () => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!document.querySelector('.bloom-egg--sparrow')
      && !!(d && d.sparrow && d.sparrow.mode === 'idle' && d.sparrow.entering === true && d.sparrow.pose);
  }, null, 4000, '寒雀二次入场');
  const et2 = await page.evaluate(() => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return d && d.sparrow ? d.sparrow.entryT : 0;
  });
  await page.clock.runFor(Math.max(0, Math.round((0.35 - et2) * 2000)));
  // 按画布视觉坐标真实鼠标点击（不调 el.click()）：命中区须随入场姿态平移，否则飞行中的寒雀点不到
  const midBefore = await page.evaluate(() => {
    const dBefore = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const spBefore = dBefore && dBefore.sparrow ? dBefore.sparrow : null;
    const el = document.querySelector('.bloom-egg--sparrow');
    if (!spBefore || !spBefore.pose || !el) return null;
    const sr = document.querySelector('.bloom-stage').getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const baseX = sr.left + sr.width * 0.70 + 32;
    const baseY = sr.top + sr.height * 0.107 + 29;
    const target = { x: baseX + spBefore.pose.dx, y: baseY + spBefore.pose.dy };
    const hit = document.elementFromPoint(target.x, target.y);
    const pick = (p) => (p ? {
      dx: p.dx, dy: p.dy, pitch: p.pitch, wingAlpha: p.wingAlpha, foldAlpha: p.foldAlpha, tuck: p.tuck,
    } : null);
    return {
      entering: spBefore.entering, landing: spBefore.landing, entryT: spBefore.entryT,
      pose: pick(spBefore.pose),
      target,
      hitCenter: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
      hitIsSparrow: !!(hit && (hit === el || el.contains(hit))),
      hitTag: hit ? hit.tagName : null,
      transform: el.style.transform,
    };
  });
  const meB = midBefore || {};
  const meBP = meB.pose || {};
  await page.mouse.click((midBefore && midBefore.target.x) || 0, (midBefore && midBefore.target.y) || 0);
  const midEntryClick = await page.evaluate(() => {
    const dAfter = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const spAfter = dAfter && dAfter.sparrow ? dAfter.sparrow : null;
    const el = document.querySelector('.bloom-egg--sparrow');
    const br = document.querySelector('.bloom-egg-prop--branch');
    const fx = window.__bloomSparrowFx;
    const pick = (p) => (p ? {
      dx: p.dx, dy: p.dy, pitch: p.pitch, wingAlpha: p.wingAlpha, foldAlpha: p.foldAlpha, tuck: p.tuck,
    } : null);
    return {
      after: spAfter ? {
        mode: spAfter.mode, entering: spAfter.entering, landing: spAfter.landing, fx: spAfter.fx, pose: pick(spAfter.pose),
      } : null,
      fxExists: !!fx,
      fromPose: fx && fx.fromPose ? pick(fx.fromPose) : null,
      firstPose: fx && fx.lastPose ? pick(fx.lastPose) : null,
      floats: document.querySelectorAll('.bloom-float').length,
      branchCls: br ? [...br.classList] : [],
      cls: el ? [...el.classList] : [],
      transform: el ? el.style.transform : null,
    };
  });
  const seen2 = await waitFn(page, () => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!document.querySelector('.bloom-egg--sparrow.is-canvas-fly')
      && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
      && !!window.__bloomSparrowFx
      && !!(d && d.sparrow && d.sparrow.mode === 'fly');
  }, null, 2000, '寒雀入场中点击转飞行');
  const me = midEntryClick || {};
  const meA = me.after || {};
  const meAP = meA.pose || {};
  const meFrom = me.fromPose || {};
  const meFirst = me.firstPose || {};
  check(
    '寒雀入场中点击（仅动效）：entryT≈0.35 画外飞入途中，透明命中区随 Canvas 姿态平移（命中区中心≈画布视觉中心、elementFromPoint 命中寒雀按钮）→ 按画布视觉坐标真实鼠标点击生效：立即 is-canvas-fly/is-leaving、命中区位移清回原枝位、mode=fly/fx=true、entering/landing=false；首帧位置/俯仰/翼姿态与点击前最后绘制帧一致（dx/dy ±1px、pitch ±1°、wingAlpha/foldAlpha 连续，fromPose=before），无落枝浮粒、无枯枝 .is-shake/.is-landing；随后正常飞行',
    meB.entering === true && meB.landing === false && meB.entryT >= 0.2 && meB.entryT < 0.7
      && Math.abs(meBP.dx) > 12 && meBP.dy < -4 && meBP.wingAlpha > 0.5
      && meB.hitIsSparrow === true
      && Math.abs(meB.hitCenter.x - meB.target.x) <= 2 && Math.abs(meB.hitCenter.y - meB.target.y) <= 2
      && String(meB.transform || '').includes('translate')
      && me.fxExists === true && me.after && meA.mode === 'fly' && meA.fx === true
      && meA.entering === false && meA.landing === false
      && me.cls && me.cls.includes('is-canvas-fly') && me.cls.includes('is-leaving')
      && (me.transform == null || me.transform === '')
      && typeof meAP.dx === 'number'
      // 真实鼠标点击跨约 1 个 rAF 帧：before(debug) 与点击时最后绘制帧允许一帧位移漂移（~2px），首帧仍严格接续 fromPose
      && Math.abs(meAP.dx - meBP.dx) <= 4 && Math.abs(meAP.dy - meBP.dy) <= 4
      && Math.abs(meAP.pitch - meBP.pitch) <= 3
      && Math.abs(meAP.wingAlpha - meBP.wingAlpha) <= 0.05
      && Math.abs(meAP.foldAlpha - meBP.foldAlpha) <= 0.05
      && Math.abs(meFrom.dx - meBP.dx) <= 4 && Math.abs(meFrom.dy - meBP.dy) <= 4
      && Math.abs(meFrom.pitch - meBP.pitch) <= 3
      && Math.abs(meFrom.wingAlpha - meBP.wingAlpha) <= 0.05
      && Math.abs(meFrom.foldAlpha - meBP.foldAlpha) <= 0.05
      && Math.abs(meFirst.dx - meFrom.dx) <= 0.02 && Math.abs(meFirst.dy - meFrom.dy) <= 0.02
      && Math.abs(meFirst.wingAlpha - meFrom.wingAlpha) <= 0.02
      && Math.abs(meFirst.foldAlpha - meFrom.foldAlpha) <= 0.02
      && Math.abs(meAP.dx - meFrom.dx) <= 0.02 && Math.abs(meAP.dy - meFrom.dy) <= 0.02
      && me.floats === 0
      && !me.branchCls.includes('is-shake') && !me.branchCls.includes('is-landing')
      && seen2,
    fmt({ midBefore, midEntryClick })
  );
  await closeStage(page);
  const closeState = await page.evaluate(() => ({
    stage: !!document.querySelector('.bloom-stage'),
    canvas: document.querySelectorAll('.bloom-sparrow-canvas').length,
    fx: !!window.__bloomSparrowFx,
    hook: window.__bloomCanvasFx === null,
  }));
  await page.clock.runFor(200);
  const rel2 = await page.evaluate(() => {
    const v = window.__bloomStub.visitor;
    return { present: v.present, kind: v.kind, releasedBy: v.releasedBy };
  });
  await openStage(page);
  const rebuilt = await page.evaluate(sceneSnap);
  const spSigEnd2 = await canvasSig(page, '.bloom-sparrow-canvas');
  check(
    '来访者·寒雀起飞中途关闭花房：二次置位后画外飞入途中（entryT≈0.35）点击转飞（is-canvas-fly + 常驻 Canvas + __bloomSparrowFx + mode=fly）→ 关闭花房随舞台移除画布并清空 __bloomSparrowFx / window.__bloomCanvasFx（入场落枝定时器已取消）；重开花房（冬·白天重建）该访客已放走不重建寒雀：0 彩蛋、保留 1 根今日 is-bare 空枝（积雪隐藏、animate none）、常驻空画布保留（sparrow=null、像素清零）、无飞行钩子、放走者无余温',
    vSp2 && vSp2.ok === true && ready2 && seen2
      && closeState.stage === false && closeState.canvas === 0
      && closeState.fx === false && closeState.hook === true
      && rel2.present === false && rel2.kind === 'sparrow' && rel2.releasedBy === 'u-alpha'
      && rebuilt && rebuilt.time === 'day' && rebuilt.season === 'winter'
      && rebuilt.eggs.total === 0 && rebuilt.eggs.sparrow === 0 && rebuilt.eggs.branch === 1
      && rebuilt.eggs.branchBare === true && rebuilt.eggs.branchCls.includes('is-bare')
      && rebuilt.eggs.branchAnim === 'none' && rebuilt.eggs.branchSnowOpacity === '0'
      && rebuilt.eggs.sparrowCanvas === 1 && rebuilt.eggs.sparrowFxActive === false
      && rebuilt.fx.sparrow === null
      && spSigEnd2 && spSigEnd2.a === 0 && rebuilt.warmth.count === 0,
    fmt({ vSp2, ready2, seen2, closeState, rel2, time: rebuilt && rebuilt.time, season: rebuilt && rebuilt.season, eggs: rebuilt && rebuilt.eggs, sig: spSigEnd2 })
  );

  // ===== 7. 冬 · 夜晚（星星 / 弯月） =====
  sc = await sceneAt(page, 'winter', 'night', 700);
  const starOn = await waitFn(page, () => {
    const l = document.querySelector('.bloom-star-layer');
    return !!l && parseFloat(getComputedStyle(l).opacity) > 0.99;
  }, null, 2500, '冬夜星星层淡入');
  check(
    '四时场景·冬夜晚：Canvas 风场 4 个雪节点（全远层）；无彩蛋（常驻空画布保留、无飞行钩子）；今日放走的寒雀空枝留到自然日结束（入夜仍保留 1 根 is-bare、雪隐藏）；无氛围光点无余温；16 颗星（pointer-events auto、bloom-twinkle、星层 opacity 1 + 过渡 0.6s）；弯月 58px mask（43px 19px / 29px→31px）+ drop-shadow；云带三组全隐；天空 --sky-top=#34405f；环境光 brightness(0.72) saturate(0.7) hue-rotate(188deg)',
    sc && starOn && sc.time === 'night' && sc.season === 'winter'
      && sc.particles.total === 4 && sc.particles.snow === 4 && sc.particles.far === 4 && sc.particles.near === 0
      && sc.particles.canvas === true && sc.particles.domCount === 0 && sc.particles.canvasDisplay === 'block'
      && Math.abs(sc.particles.canvasW - sc.particles.envW * sc.particles.dpr) <= 1
      && Math.abs(sc.particles.canvasH - sc.particles.envH * sc.particles.dpr) <= 1
      && sc.eggs.total === 0 && sc.eggs.branch === 1 && sc.eggs.branchBare === true
      && sc.eggs.branchSnowOpacity === '0'
      && sc.eggs.sparrowCanvas === 1 && sc.eggs.sparrowFxActive === false
      && sc.fx.sparrow === null
      && sc.ambient.count === 0 && sc.warmth.count === 0
      && sc.stars === 16 && sc.star.pe === 'auto' && sc.star.anim === 'bloom-twinkle'
      && sc.star.dur.endsWith('s') && parseFloat(sc.star.dur) > 1
      && opOne(sc.starLayer.opacity)
      && sc.starLayer.transProp === 'opacity' && sc.starLayer.transDur === '0.6s'
      && sc.vars.skyTop.toLowerCase() === '#34405f'
      && sc.vars.orbSize === '58px' && sc.vars.orbX === '73%' && sc.vars.orbY === '14%'
      && opZero(sc.clouds.dawn) && opZero(sc.clouds.day) && opZero(sc.clouds.dusk)
      && sc.orb.w === '58px' && sc.orb.h === '58px'
      && String(sc.orb.boxShadow || 'none').trim() === 'none'
      && String(sc.orb.mask || '').includes('radial-gradient')
      && String(sc.orb.mask || '').includes('43px 19px')
      && String(sc.orb.mask || '').includes('29px') && String(sc.orb.mask || '').includes('31px')
      && String(sc.orb.webkitMask || '').includes('43px 19px')
      && String(sc.orb.filter || '').includes('drop-shadow')
      && String(sc.ambientFilter || '').trim() === 'brightness(0.72) saturate(0.7) hue-rotate(188deg)',
    fmt({ time: sc.time, season: sc.season, p: sc.particles, eggs: sc.eggs, star: sc.star, layer: sc.starLayer, vars: sc.vars, clouds: sc.clouds, orb: sc.orb, amb: sc.ambientFilter })
  );

  // ===== 8. 萤火虫时段不匹配（冬夜 / 夏白天） =====
  const vFire = await setVisitor(page, 'firefly');
  await refreshBloom(page);
  await page.clock.runFor(100);
  const scWinterMis = await page.evaluate(sceneSnap);
  const vFireSnap = await page.evaluate(() => {
    const v = window.__bloomStub.visitor;
    return { present: v.present, kind: v.kind };
  });
  await setScene(page, 'summer', 'day');
  await page.clock.runFor(700);
  const scDayMis = await page.evaluate(sceneSnap);
  check(
    '来访者·时段不匹配静默不显示：测试置位今日访客=萤火虫后，冬夜（非合适时段）与夏白天（命中种类但非夜间）均不渲染彩蛋/氛围光点/余温/不提示；快照 visitor.present=true/kind=firefly 保留（等夏夜才出场）',
    vFire && vFire.ok === true && vFireSnap.present === true && vFireSnap.kind === 'firefly'
      && scWinterMis && scWinterMis.eggs.total === 0 && scWinterMis.ambient.count === 0 && scWinterMis.warmth.count === 0
      && scDayMis && scDayMis.time === 'day' && scDayMis.season === 'summer'
      && scDayMis.eggs.total === 0 && scDayMis.ambient.count === 0 && scDayMis.warmth.count === 0,
    fmt({ vFire: vFireSnap, w: scWinterMis && { eggs: scWinterMis.eggs, amb: scWinterMis.ambient.count }, d: scDayMis && { eggs: scDayMis.eggs, amb: scDayMis.ambient.count } })
  );

  // ===== 9. 夏 · 夜晚（真访客萤火虫在场：氛围让位 + 独立落点 + 绕花半圈入场） =====
  sc = await sceneAt(page, 'summer', 'night', 700);
  const ffWait = await waitFn(page, () => {
    const f = document.querySelector('.bloom-egg--firefly');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const fs = d && Array.isArray(d.fireflies) ? d.fireflies : [];
    return !!f && !f.classList.contains('is-leaving')
      && fs.some((x) => x.role === 'visitor' && x.entering === true)
      && (f.style.transform || '').indexOf('translate3d(') === 0;
  }, null, 4000, '夏夜萤火虫入场');
  sc = await page.evaluate(sceneSnap);
  const sn1 = sc;
  const snSp = sn1.particles;
  const snSe = sn1.eggs;
  const ffAnim = snSe.fireflyAnim;
  const sam = sn1.ambient;
  const snFfDebug = sn1.fx.fireflies;
  const snFfRoles = snFfDebug.map((x) => x.role || '');
  const ffEntryStart = {
    dx: snFfDebug[0] ? snFfDebug[0].dx : 0,
    dy: snFfDebug[0] ? snFfDebug[0].dy : 0,
    tr: ffAnim ? ffAnim.transform : '',
  };
  await page.clock.runFor(450);
  const ffMid = await page.evaluate(() => {
    const f = document.querySelector('.bloom-egg--firefly');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const fs = d && Array.isArray(d.fireflies) ? d.fireflies : [];
    const v = fs.find((x) => x.role === 'visitor');
    return { entering: !!(v && v.entering), dx: v ? v.dx : 0, dy: v ? v.dy : 0, tr: f ? f.style.transform : '' };
  });
  const ffEnterDone = await advanceUntil(page, () => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const v = d && Array.isArray(d.fireflies) ? d.fireflies.find((x) => x.role === 'visitor') : null;
    return !!v && v.entering === false;
  }, null, 2500, 150);
  await page.clock.runFor(750);
  const sn2 = await page.evaluate(sceneSnap);
  const ffEnd = sn2.fx.fireflies.find((x) => x.role === 'visitor') || null;
  const snFfMoving = !!ffEnd && (
    Math.abs(ffEnd.dx - ffEntryStart.dx) > 0.5 || Math.abs(ffEnd.dy - ffEntryStart.dy) > 0.5
  );
  check(
    '四时场景·夏夜晚（真访客萤火虫在场）：Canvas 风场 2 个柔光节点（全远层）；4 个氛围光点让位（0 个、调试无 ambient）；今日真访客萤火虫 1 只（独立花头落点 data-spot=visitor、aria=萤火虫、可点、呼吸变量 2.2–2.7s）；入场绕花半圈 1.2–1.6s（初始自花对称侧偏移 >20px、450ms 中途仍在入场且位移变化、结束后 entering=false 并回落到花头附近）；入场后恢复漂移（位移继续变化）；无余温；16 星可见；夏夜天空 --sky-top=#27335a；环境光 brightness(0.72) saturate(0.7) hue-rotate(188deg)',
    sc && ffWait && sc.time === 'night' && sc.season === 'summer'
      && snSp.total === 2 && snSp.gold === 2 && snSp.far === 2 && snSp.near === 0 && snSp.leaf === 0
      && snSp.petal === 0 && snSp.snow === 0 && snSp.dust === 0
      && snSp.canvas === true && snSp.domCount === 0 && snSp.canvasDisplay === 'block'
      && Math.abs(snSp.canvasW - snSp.envW * snSp.dpr) <= 1
      && Math.abs(snSp.canvasH - snSp.envH * snSp.dpr) <= 1
      && sam.count === 0 && sam.transforms.length === 0 && sam.dotAnims.length === 0
      && sam.layerPe === 'none'
      && snSe.total === 1 && snSe.firefly === 1 && snSe.butterfly === 0 && snSe.fireflyVisible === 1
      && snSe.branch === 0
      && ffAnim && ffAnim.anim === 'none' && ffAnim.pe === 'auto'
      && ffAnim.spot === 'visitor'
      && ffAnim.dotAnim === 'bloom-firefly-glow'
      && ffAnim.dotBg.includes('/images/anni-firefly.webp')
      && ffAnim.dotW === '18px' && ffAnim.dotH === '18px'
      && ffAnim.dotShadow === 'none' && ffAnim.dotGlowMax === '0.98'
      && parseFloat(ffAnim.glowDur) >= 2.2 && parseFloat(ffAnim.glowDur) <= 2.71
      && parseFloat(ffAnim.glowDelay) <= 0 && parseFloat(ffAnim.glowDelay) >= -1.51
      && ffAnim.dotDur === ffAnim.glowDur && ffAnim.dotDelay === ffAnim.glowDelay
      && ffAnim.transform.startsWith('translate3d(')
      && Math.hypot(ffEntryStart.dx, ffEntryStart.dy) > 20
      && snFfDebug.length === 1 && snFfRoles[0] === 'visitor' && snFfDebug[0].entering === true
      && ffMid.entering === true && ffMid.tr.startsWith('translate3d(')
      && (Math.abs(ffMid.dx - ffEntryStart.dx) > 1 || Math.abs(ffMid.dy - ffEntryStart.dy) > 1)
      && ffEnterDone && ffEnd && ffEnd.entering === false
      && Math.hypot(ffEnd.dx, ffEnd.dy) < 30
      && snFfMoving
      && sc.warmth.count === 0 && sc.stars === 16 && sc.star.pe === 'auto'
      && sc.vars.skyTop.toLowerCase() === '#27335a'
      && String(sc.ambientFilter || '').trim() === 'brightness(0.72) saturate(0.7) hue-rotate(188deg)',
    fmt({ time: sc.time, season: sc.season, sp: snSp, eggs: snSe, ffAnim, ambient: sam, entry: { start: ffEntryStart, mid: ffMid, done: ffEnterDone, end: ffEnd }, dbg: snFfDebug, star: sc.star, vars: sc.vars, amb: sc.ambientFilter })
  );

  // ===== 10. 自然彩蛋 · 星星 =====
  await resetHints(page);
  const starCountBefore = await page.evaluate(() => document.querySelectorAll('.bloom-float').length);
  await page.locator('.bloom-star').first().click();
  const starPop = await waitFn(page, () => !!document.querySelector('.bloom-star.is-pop'), null, 2000, '星星 is-pop');
  const starAfter = await page.evaluate(() => {
    const s = document.querySelector('.bloom-star');
    if (!s) return null;
    const b = getComputedStyle(s, '::before');
    const fl = [...document.querySelectorAll('.bloom-float')];
    return {
      cls: [...s.classList], anim: b.animationName, dur: b.animationDuration,
      floats: fl.length,
      floatAnim: fl[0] ? getComputedStyle(fl[0]).animationName : '',
      floatDur: fl[0] ? getComputedStyle(fl[0]).animationDuration : '',
    };
  });
  const starHint1 = await waitHint(page, '星星眨了下眼。');
  await page.locator('.bloom-star').first().click();
  const starHint2 = await waitHint(page, '今晚的月亮也在听。');
  const starHints = await hints(page);
  const floatsClear = await advanceUntil(page, () => document.querySelectorAll('.bloom-float').length === 0, null, 4000, 200);
  check(
    '自然彩蛋·星星（动效）：点击加 is-pop（::before bloom-star-pop 0.7s 白名单动画）+ 3 粒金色浮粒 bloom-float-fall；彩蛋提示按 4 句轮换（首次「星星眨了下眼。」、再次「今晚的月亮也在听。」）；浮粒自动清理；不弹全局 toast',
    starPop && starHint1 && starHint2 && starAfter
      && starAfter.cls.includes('is-pop') && starAfter.anim === 'bloom-star-pop'
      && starAfter.dur === '0.7s'
      && starAfter.floats === starCountBefore + 3
      && starAfter.floatAnim === 'bloom-float-fall'
      && starAfter.floatDur.endsWith('s') && parseFloat(starAfter.floatDur) >= 0.9
      && starHints.includes('星星眨了下眼。') && starHints.includes('今晚的月亮也在听。')
      && floatsClear && !(await page.evaluate(() => !!document.querySelector('.toast--show'))),
    fmt({ starPop, starHint1, starHint2, starAfter, starCountBefore, hints: starHints, floatsClear })
  );

  // ===== 11. 萤火虫放走 =====
  await page.evaluate(() => {
    const f = document.querySelector('.bloom-egg--firefly');
    if (f) f.click();
  });
  const ffBurst = await waitFn(page, () => {
    const f = document.querySelector('.bloom-egg--firefly');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const fs = d && Array.isArray(d.fireflies) ? d.fireflies : [];
    return !!f && f.classList.contains('is-burst') && fs.some((x) => x.role === 'visitor' && x.burst === true);
  }, null, 2000, '萤火虫 is-burst');
  const ffAfter = await page.evaluate(() => {
    const f = document.querySelector('.bloom-egg--firefly');
    if (!f) return null;
    const cs = getComputedStyle(f);
    const dot = f.querySelector('.bloom-egg__dot');
    const dcs = dot ? getComputedStyle(dot) : null;
    const fl = [...document.querySelectorAll('.bloom-float')];
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const ffs = d && Array.isArray(d.fireflies) ? d.fireflies : [];
    const bf = ffs.find((x) => x.burst) || null;
    return {
      cls: [...f.classList], anim: cs.animationName, dur: cs.animationDuration, pe: cs.pointerEvents,
      fxX: f.style.getPropertyValue('--fx-x'), fxY: f.style.getPropertyValue('--fx-y'),
      transform: f.style.transform || '',
      floats: fl.length, floatAnim: fl[0] ? getComputedStyle(fl[0]).animationName : '',
      burst: bf ? { dx: bf.dx, dy: bf.dy, role: bf.role } : null,
      ffRoles: ffs.map((x) => x.role),
    };
  });
  const ffHint = await waitHint(page, '萤火虫亮了一下，像一句没说出口的话。');
  const ffGone = await advanceUntil(page, () => document.querySelectorAll('.bloom-egg--firefly').length === 0, null, 2500, 100);
  const ffRel = await page.evaluate(() => {
    const v = window.__bloomStub.visitor;
    return { present: v.present, kind: v.kind, releasedBy: v.releasedBy, warmth: v.warmth };
  });
  await advanceUntil(page, () => true, null, 1500, 500);
  const scFfAfter = await page.evaluate(sceneSnap);
  const ffBurstState = (ffAfter && ffAfter.burst) || {};
  check(
    '来访者·萤火虫放走（动效，先点先得）：点击今日真访客加 is-burst + is-leaving（bloom-firefly-burst 0.6s、pointer-events none），从当前漂移偏移处起爆（--fx-x/--fx-y 与调试快照 dx/dy 一致且清空内联 transform）+ 4 粒金光浮粒 + 轻提示「萤火虫亮了一下，像一句没说出口的话。」；约 620ms 后节点移除；服务端 present=false/releasedBy=本人/warmth=null；等待不重生且 4 个氛围光点保留（不可点、不计次）；不弹 toast',
    ffBurst && ffGone && ffHint && ffAfter
      && ffAfter.cls.includes('is-burst') && ffAfter.cls.includes('is-leaving')
      && ffAfter.anim === 'bloom-firefly-burst'
      && ffAfter.dur === '0.6s' && ffAfter.pe === 'none'
      && ffAfter.fxX.endsWith('px') && ffAfter.fxY.endsWith('px')
      && ffAfter.transform === ''
      && ffBurstState.role === 'visitor'
      && Math.abs(parseFloat(ffAfter.fxX) - ffBurstState.dx) < 0.05
      && Math.abs(parseFloat(ffAfter.fxY) - ffBurstState.dy) < 0.05
      && ffAfter.floats === 4 && ffAfter.floatAnim === 'bloom-float-fall'
      && ffAfter.ffRoles.filter((r) => r === 'visitor').length === 1
      && !(await page.evaluate(() => !!document.querySelector('.toast--show')))
      && ffRel.present === false && ffRel.kind === 'firefly'
      && ffRel.releasedBy === 'u-alpha' && ffRel.warmth === null
      && scFfAfter
      && scFfAfter.eggs.total === 0 && scFfAfter.eggs.firefly === 0
      && scFfAfter.ambient.count === 4 && scFfAfter.warmth.count === 0
      && scFfAfter.fx.fireflies.length === 4
      && scFfAfter.fx.fireflies.every((x) => x.role === 'ambient')
      && scFfAfter.ambient.transforms.every((t) => String(t).startsWith('translate3d(')),
    fmt({ ffBurst, ffHint, ffGone, ffAfter, ffRel, sc: { eggs: scFfAfter && scFfAfter.eggs, amb: scFfAfter && scFfAfter.ambient.count, warmth: scFfAfter && scFfAfter.warmth } })
  );

  // ===== 12. 余温 =====
  await sceneAt(page, 'spring', 'dawn', 700);
  const vWarm = await setVisitor(page, 'sparrow', { releasedBy: 'u-beta', releasedAt: new Date(2026, 0, 15, 23, 0, 0).toISOString() });
  await resetHints(page);
  await refreshBloom(page);
  const warmSeen = await waitFn(page, () => {
    const w = document.querySelector('.bloom-warmth--sparrow');
    return !!w && (window.__bloomHints || []).includes('E2E-Beta 放走了寒雀');
  }, null, 4000, '余温出现 + 进场提示');
  await page.clock.runFor(100);
  sc = await page.evaluate(sceneSnap);
  const warmRect = sc.warmth.rect;
  check(
    '来访者·余温：另一伴放走寒雀后花房出现 .bloom-warmth--sparrow（aria=寒雀留下的羽毛、40×40 命中区、pointer-events auto、进场动画/轻摆）并轻提示「E2E-Beta 放走了寒雀」；春·清晨也保留今日寒雀空枝 1 根（is-bare 雪隐藏，证明空枝不依赖冬季场景）；0 彩蛋/0 氛围光点，4 张常驻画布保留（粒子可见、无 DOM 粒子），调试 sparrow/bfly=null，不弹 toast',
    vWarm && vWarm.ok === true && warmSeen && sc && sc.warmth.count === 1
      && sc.warmth.kind === 'sparrow' && sc.warmth.aria === '寒雀留下的羽毛'
      && sc.warmth.pe === 'auto' && sc.warmth.svgAnim === 'bloom-warmth-sway'
      && warmRect && warmRect.w >= 40 && warmRect.h >= 40
      && sc.eggs.total === 0 && sc.eggs.branch === 1 && sc.eggs.branchBare === true
      && sc.eggs.branchCls.includes('is-bare') && sc.eggs.branchSnowOpacity === '0'
      && sc.eggs.sparrowCanvas === 1
      && sc.fx.sparrow === null && sc.fx.bfly === null && sc.fx.motion === true && sc.fx.active === 0
      && sc.canvasLayers.particles && sc.canvasLayers.particles.display === 'block'
      && sc.canvasLayers.eggs && sc.canvasLayers.fx && sc.particles.domCount === 0
      && sc.ambient.count === 0
      && !(await page.evaluate(() => !!document.querySelector('.toast--show'))),
    fmt({ vWarmOk: vWarm && vWarm.ok, vWarm: vWarm && vWarm.visitor, warmSeen, warmth: sc && sc.warmth, warmRect, eggs: sc && sc.eggs, particles: sc && sc.particles.domCount, layers: sc && sc.canvasLayers, ambient: sc && sc.ambient.count, fx: sc && { motion: sc.fx.motion, sparrow: sc.fx.sparrow, bfly: sc.fx.bfly, active: sc.fx.active } })
  );
  await resetHints(page);
  await refreshBloom(page);
  await page.clock.runFor(300);
  const warmDupHints = await hints(page);
  check(
    '来访者·余温提示去重：同一舞台刷新快照不会重复轻提示同一余温（按 kind|by|at 去重）',
    !warmDupHints.includes('E2E-Beta 放走了寒雀'),
    fmt(warmDupHints)
  );
  await resetHints(page);
  await page.locator('.bloom-warmth--sparrow').click({ force: true });
  const warmPop = await waitFn(page, () => !!document.querySelector('.bloom-warmth.is-pop'), null, 1500, '余温 is-pop');
  const warmLine = await waitHint(page, 'E2E-Beta 放走了寒雀，一根羽毛留在枝头。');
  check(
    '来访者·余温轻点：加 is-pop（bloom-warmth-pop 0.65s）并出带放走人名字的文案「E2E-Beta 放走了寒雀，一根羽毛留在枝头。」；不弹全局 toast',
    warmPop && warmLine
      && (await hints(page)).includes('E2E-Beta 放走了寒雀，一根羽毛留在枝头。')
      && !(await page.evaluate(() => !!document.querySelector('.toast--show'))),
    fmt(await hints(page))
  );
  // 每次进房轻提示一次
  await closeStage(page);
  await resetHints(page);
  await openStage(page);
  const warmReenter = await waitFn(page, () => (window.__bloomHints || []).includes('E2E-Beta 放走了寒雀'), null, 3000, '重开花房余温再次提示');
  check('来访者·余温每次进房轻提示一次：关闭再进花房，余温仍在且再次轻提示「E2E-Beta 放走了寒雀」', warmReenter, fmt(await hints(page)));
  await closeStage(page);

  // ===== 13. 降级通道（e2e-stable + __e2e_fx_off=1） =====
  const pageB = await h.newPage({ fxOff: true });
  await pageB.evaluate(() => { window.__bloomStub.state.nutrients = 10; });
  await refreshBloom(pageB);
  await openStage(pageB);
  await setScene(pageB, 'summer', 'night');
  await setVisitor(pageB, 'firefly');
  await refreshBloom(pageB);
  await pageB.waitForTimeout(80);
  sc = await pageB.evaluate(sceneSnap);
  const degP = sc.particles;
  const degAmb = sc.ambient;
  const degEgg = sc.eggs;
  check(
    '降级通道·夏夜场景（置入萤火虫访客）：舞台无 bloom-stage--motion；环境粒子 Canvas display none（2 个金光节点只存在于风场数据）；彩蛋/寒雀画布常驻、特效画布 display none；云带无过渡；16 颗星无动画（opacity 0.9）且可点；真访客在场时 4 个氛围光点让位（0 个）；今日真访客萤火虫 1 只（data-spot=visitor）静态无动画、无入场（entering=false）、无漂移且可点；无余温；星层无过渡 opacity 1',
    sc && sc.motion === false && sc.fx.motion === false
      && degP.total === 2 && degP.gold === 2 && degP.far === 2 && degP.canvasDisplay === 'none'
      && degP.domCount === 0 && degP.canvasCssW === 0
      && sc.canvasLayers.particles.display === 'none'
      && sc.canvasLayers.eggs.display === 'block' && sc.canvasLayers.sparrow.display === 'block'
      && sc.canvasLayers.fx.display === 'none'
      && sc.clouds.transDur === '0s'
      && sc.star.anim === 'none' && sc.star.opacity === '0.9' && sc.star.pe === 'auto'
      && degAmb.count === 0 && degAmb.transforms.length === 0
      && degAmb.layerPe === 'none'
      && degEgg.total === 1 && degEgg.firefly === 1 && degEgg.fireflyVisible === 1
      && degEgg.fireflyAnim && degEgg.fireflyAnim.anim === 'none'
      && degEgg.fireflyAnim.spot === 'visitor'
      && parseFloat(degEgg.fireflyAnim.glowDur) >= 2.2 && parseFloat(degEgg.fireflyAnim.glowDur) <= 2.71
      && degEgg.fireflyAnim.transform === '' && degEgg.fireflyAnim.pe === 'auto'
      && degEgg.fireflyAnim.dotAnim === 'none'
      && degEgg.fireflyAnim.dotOpacity === '0.9'
      && degEgg.fireflyAnim.dotBg.includes('/images/anni-firefly.webp')
      && degEgg.fireflyAnim.dotW === '18px' && degEgg.fireflyAnim.dotH === '18px'
      && degEgg.fireflyAnim.dotShadow === 'none' && degEgg.fireflyAnim.dotGlowMax === '0.98'
      && sc.fx.fireflies.length === 1
      && sc.fx.fireflies[0].role === 'visitor' && sc.fx.fireflies[0].entering === false
      && sc.fx.fireflies[0].dx === 0 && sc.fx.fireflies[0].dy === 0
      && sc.warmth.count === 0
      && sc.starLayer.opacity === '1' && sc.starLayer.transProp === 'none' && sc.starLayer.transDur === '0s'
      && sc.orbGeo.transDur === '0s',
    fmt({ motion: sc.motion, p: degP, layers: sc.canvasLayers, ambient: degAmb, eggs: degEgg, fires: sc.fx.fireflies, star: sc.star, starLayer: sc.starLayer, clouds: sc.clouds })
  );
  await resetHints(pageB);
  await pageB.evaluate(() => document.querySelector('.bloom-star').click());
  await pageB.waitForTimeout(30);
  const degStar = await pageB.evaluate(() => {
    const s = document.querySelector('.bloom-star');
    return {
      cls: s ? [...s.classList] : [], anim: s ? getComputedStyle(s, '::before').animationName : '',
      floats: document.querySelectorAll('.bloom-float').length,
      hints: (window.__bloomHints || []).slice(),
      toast: !!document.querySelector('.toast--show'),
    };
  });
  await pageB.evaluate(() => document.querySelector('.bloom-egg--firefly').click());
  await pageB.waitForTimeout(40);
  sc = await pageB.evaluate(sceneSnap);
  const degFfHints = await hints(pageB);
  const degFfRel = await pageB.evaluate(() => {
    const v = window.__bloomStub.visitor;
    return { present: v.present, releasedBy: v.releasedBy, warmth: v.warmth };
  });
  await pageB.clock.runFor(1200);
  const scDegFfAfter = await pageB.evaluate(sceneSnap);
  check(
    '降级通道·彩蛋与放走：点星仍出提示且无浮粒、星星 ::before 无动画；点今日真访客萤火虫即时移除（无 .bloom-float 浮粒、无 is-burst 持久态、无起爆变量、常驻寒雀画布保留且无飞行钩子）、仍出提示「萤火虫亮了一下，像一句没说出口的话。」且不弹全局 toast；服务端 present=false/releasedBy=本人/warmth=null；等待不重生、4 个氛围光点保留（调试仅 4 只 ambient 且 dx/dy=0、内联 transform 空）、放走者无余温',
    degStar.cls.includes('is-pop') && degStar.anim === 'none' && degStar.floats === 0
      && degStar.hints.includes('星星眨了下眼。') && !degStar.toast
      && degFfHints.includes('萤火虫亮了一下，像一句没说出口的话。')
      && sc.eggs.total === 0 && sc.eggs.firefly === 0 && sc.eggs.sparrowCanvas === 1
      && degFfRel.present === false && degFfRel.releasedBy === 'u-alpha' && degFfRel.warmth === null
      && !(await pageB.evaluate(() => !!document.querySelector('.toast--show')))
      && scDegFfAfter.eggs.total === 0 && scDegFfAfter.ambient.count === 4
      && scDegFfAfter.ambient.dotBg.includes('/images/anni-firefly.webp')
      && scDegFfAfter.ambient.dotW === '14px' && scDegFfAfter.ambient.dotH === '14px'
      && scDegFfAfter.ambient.dotShadow === 'none' && scDegFfAfter.ambient.dotOpacity === '0.72'
      && scDegFfAfter.ambient.dotGlowMax === '0.68'
      && scDegFfAfter.warmth.count === 0
      && scDegFfAfter.fx.fireflies.length === 4
      && scDegFfAfter.fx.fireflies.every((x) => x.role === 'ambient' && (x.dx || 0) === 0 && (x.dy || 0) === 0)
      && scDegFfAfter.ambient.transforms.every((t) => t === '')
      && !(await pageB.evaluate(() => !!document.querySelector('.bloom-float'))),
    fmt({ degStar, degFfHints, degFfRel, sc: scDegFfAfter && { eggs: scDegFfAfter.eggs, amb: scDegFfAfter.ambient.count, fires: scDegFfAfter.fx.fireflies } })
  );

  // 降级 · 冬白天寒雀
  await setScene(pageB, 'winter', 'day');
  await setVisitor(pageB, 'sparrow');
  await refreshBloom(pageB);
  const degSpWait = await waitFn(pageB, () => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!document.querySelector('.bloom-egg--sparrow')
      && !!(d && d.sparrow && d.sparrow.mode === 'idle' && d.sparrow.fx === false);
  }, null, 4000, '降级寒雀待机');
  await pageB.waitForTimeout(80);
  sc = await pageB.evaluate(sceneSnap);
  const degSpSig = await canvasSig(pageB, '.bloom-sparrow-canvas');
  check(
    '降级通道·冬白天寒雀（置入寒雀访客）：舞台无 bloom-stage--motion；寒雀 1 只 + 带雪枯枝 1 根；常驻 .bloom-sparrow-canvas 位于 .bloom-egg-layer 内（absolute / z2 / display block / pe none / aria-hidden，像素尺寸=舞台×DPR）且静态待机帧有像素（调试 mode=idle/fx=false、entering=false/landing=false 无入场、无 is-landing/浮粒）；DOM 内层隐藏且待机/尾羽/眨眼均无动画、飞行翼 opacity 0、枯枝 pe none；雪帽 2 路径与枯枝雪 3 路径无动画 opacity 1；无飞行钩子；粒子/特效画布 display none；无余温；环境光无滤镜',
    sc && sc.motion === false && degSpWait
      && sc.eggs.total === 1 && sc.eggs.sparrow === 1 && sc.eggs.branch === 1
      && sc.eggs.sparrowCanvas === 1 && sc.eggs.sparrowFxActive === false
      && sc.fx.sparrow && sc.fx.sparrow.mode === 'idle' && sc.fx.sparrow.fx === false
      && sc.fx.sparrow.entering === false && sc.fx.sparrow.landing === false
      && sc.fx.sparrow.entryT === 1
      && sc.eggs.branchLanding === false
      && !(await pageB.evaluate(() => !!document.querySelector('.bloom-float')))
      && sc.canvasLayers.sparrow && sc.canvasLayers.sparrow.parentCls.includes('bloom-egg-layer')
      && sc.canvasLayers.sparrow.pos === 'absolute' && sc.canvasLayers.sparrow.z === '2'
      && sc.canvasLayers.sparrow.display === 'block' && sc.canvasLayers.sparrow.pe === 'none'
      && sc.canvasLayers.sparrow.aria === 'true'
      && Math.abs(sc.canvasLayers.sparrow.w - sc.canvasLayers.sparrow.stageW * sc.canvasLayers.sparrow.dpr) <= 1
      && Math.abs(sc.canvasLayers.sparrow.h - sc.canvasLayers.sparrow.stageH * sc.canvasLayers.sparrow.dpr) <= 1
      && degSpSig && degSpSig.a > 30
      && sc.eggs.sparrowAnim && sc.eggs.sparrowAnim.innerVis === 'hidden'
      && sc.eggs.sparrowAnim.innerAnim === 'none'
      && sc.eggs.sparrowAnim.tailAnim === 'none' && sc.eggs.sparrowAnim.eyeAnim === 'none'
      && sc.eggs.sparrowAnim.wingsOpacity === '0' && sc.eggs.sparrowAnim.pe === 'auto'
      && sc.eggs.sparrowAnim.branchPe === 'none'
      && sc.eggs.sparrowAnim.snowAnim === 'none' && sc.eggs.sparrowAnim.snowOpacity === '1'
      && sc.eggs.sparrowAnim.snowPaths === 2
      && sc.eggs.sparrowAnim.branchSnowAnim === 'none' && sc.eggs.sparrowAnim.branchSnowOpacity === '1'
      && sc.eggs.sparrowAnim.branchSnowPaths === 3
      && sc.particles.canvasDisplay === 'none' && sc.canvasLayers.fx.display === 'none'
      && sc.warmth.count === 0
      && String(sc.ambientFilter || 'none').trim() === 'none',
    fmt({ degSpWait, eggs: sc && sc.eggs, cv: sc && sc.canvasLayers.sparrow, sparrow: sc && sc.fx.sparrow, sig: degSpSig, p: sc && sc.particles, fx: sc && sc.fx })
  );
  await resetHints(pageB);
  await pageB.evaluate(() => document.querySelector('.bloom-egg--sparrow').click());
  await pageB.waitForTimeout(40);
  sc = await pageB.evaluate(sceneSnap);
  const degSpHints = await hints(pageB);
  const degSpRel = await pageB.evaluate(() => {
    const v = window.__bloomStub.visitor;
    return { present: v.present, releasedBy: v.releasedBy, warmth: v.warmth };
  });
  const degSpFloats = await pageB.evaluate(() => document.querySelectorAll('.bloom-float').length);
  const degSpFxHook = await pageB.evaluate(() => !!window.__bloomSparrowFx);
  const degSpSigEnd = await canvasSig(pageB, '.bloom-sparrow-canvas');
  await pageB.clock.runFor(1200);
  const scDegSpAfter = await pageB.evaluate(sceneSnap);
  check(
    '降级通道·寒雀放走：点击即时移除寒雀、留 1 根 is-bare 空枝（无浮粒、无 is-shake/is-canvas-fly/is-respawn 持久态；常驻 .bloom-sparrow-canvas 保留并清空帧 a=0、无飞行钩子 __bloomSparrowFx、调试 sparrow=null）、仍出提示「寒雀抖了抖翅膀，飞走了。」、不弹全局 toast；服务端 present=false/releasedBy=本人/warmth=null；等待不重生寒雀、空枝仍在、放走者本人无余温',
    degSpHints.includes('寒雀抖了抖翅膀，飞走了。') && degSpFloats === 0
      && degSpFxHook === false
      && degSpSigEnd && degSpSigEnd.a === 0
      && sc.eggs.total === 0 && sc.eggs.sparrow === 0 && sc.eggs.branch === 1
      && sc.eggs.branchBare === true && sc.eggs.branchCls.includes('is-bare')
      && sc.eggs.branchCls.includes('is-shake') === false
      && sc.eggs.branchAnim === 'none' && sc.eggs.branchSnowOpacity === '0'
      && sc.eggs.sparrowCanvas === 1 && sc.eggs.sparrowFxActive === false
      && sc.fx.sparrow === null
      && degSpRel.present === false && degSpRel.releasedBy === 'u-alpha' && degSpRel.warmth === null
      && !(await pageB.evaluate(() => !!document.querySelector('.toast--show')))
      && scDegSpAfter.eggs.total === 0 && scDegSpAfter.eggs.sparrow === 0
      && scDegSpAfter.eggs.branch === 1 && scDegSpAfter.eggs.branchBare === true
      && scDegSpAfter.warmth.count === 0,
    fmt({ degSpHints, degSpFloats, degSpFxHook, degSpSigEnd, eggs: sc && sc.eggs, fx: sc && sc.fx.sparrow, rel: degSpRel, after: scDegSpAfter && scDegSpAfter.eggs })
  );

  const closed = await h.close();
  check('全程零页面错误 + 只读守卫通过（零网络、未发起任何 Supabase 写请求）',
    closed.clean === true && closed.pageErrors.length === 0,
    fmt({ clean: closed.clean, errors: closed.pageErrors.slice(0, 5) }));
} catch (err) {
  failed++;
  failures.push('运行异常：' + String(err && err.stack ? err.stack : err));
  console.error('  FAIL 运行异常：', err);
  try { await h.close(); } catch (_e) { /* ignore */ }
}

console.log(`\n== 花房场景/来访者/余温/降级组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error('  - ' + f);
  process.exit(1);
}
