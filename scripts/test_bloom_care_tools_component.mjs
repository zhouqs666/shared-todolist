#!/usr/bin/env node
/**
 * 花房照料行（轮播 / 时间桶 / 署名浮条 / 入谱清空）与测试工具面板组件测试
 * （夜间 E2E 分层 P1 后续轮，PR 门禁 Node 回归）。
 *
 * 背景：
 *   夜间 test_bloom_stage.py §15.4/§15.6 用真实时间等待验证照料轮播（约 13.4s）、
 *   降级时间桶 5 组重开、无轮播 4.6s 静止、签名浮条、入谱清空，以及测试工具面板
 *   的全部 chip 映射与状态保持。这些是 public/js/bloom.js + bloom-test-tools.js +
 *   style.css 的确定性组件行为，不应只靠夜间真实等待才能拦住。
 *
 *   本文件通过 scripts/bloom_harness.mjs 静态台架加载真实产品模块与 style.css，
 *   仅把数据层 db.js / supabase.js 替换为内存 stub（零网络、零数据库、零登录，挂 guardReadOnly）；
 *   M 通道用 Playwright page.clock 假时钟推进轮播/署名收起（不真实等待 13.4s）。
 * 与 E2E 同口径覆盖：
 *   · M 照料轮播：进入快照最新一条 + 无圆点 + ticker 白名单过渡 0.26s + 行高 16px +
 *     浮条内边距 7px 12px；喂水只出署名「E2E-Alpha 给花喂了 1 滴水」（bloom-sig-in 2.4s、
 *     不插入/不重置轮播）→ 2.4s 后收起；轮播 3 条 4.2s/条 + 0.26s 过渡后清空（保留 16px 占位）；
 *     退出重进重新播放一次；轮播中事件清空立即停止且不复活
 *   · B 降级：空态占位；5 组时间桶（刚刚 / 5 分钟前 / 3 小时前 / 昨天 / 3 天前）重开静态显示最新一条、
 *     ticker 无过渡 0s、行高 16px、无圆点、浮条内边距 7px 12px；2 条事件不轮播（runFor 4.6s 不动、
 *     无 is-switching）；真实喂水/施肥只出署名（opacity 1 / animation none）且照料行停在进入快照；
 *     入谱清空照料行与署名
 *   · 测试工具面板（测试渠道 + 测试环境）：基线按钮/chips 顺序文案默认按下/提示/重置按钮/
 *     2026-12-26 14:00 冬·白天 5 雪（4 远 1 近）；展开几何（z-index 12、位于顶栏下方不重叠、不溢出）；
 *     4 组季节/时段映射（localStorage 精确值、pressed 状态、风场粒子数量）；访客 蝴蝶/萤火虫/寒雀
 *     置入→清空（含夏夜 4 氛围光点保留）；余温行 3 种模拟（另一伴 E2E-Beta 放走、DOM/轻提示/轻点文案）；
 *     余温清除；选中保持与「真实」清覆盖；关闭重开保持覆盖 + 全部恢复真实 + 面板重新挂载收起；
 *     「场景测试」控件整块可拖（toggle 作把手 + 面板同步位移、clamp 舞台内、bloom_test_panel_pos 记忆、
 *     轻点仍同步开合、双击复位且不反复开合）
 *  E2E 仍保留：双账号真实库 + Realtime 跨端照料署名 + 入谱落库 + 花房真实 RPC 链路。
 *
 * 用法：node scripts/test_bloom_care_tools_component.mjs
 */
import {
  startBloomHarness, openStage, closeStage, refreshBloom, waitFn,
  sceneSnap, stageSnap, testPanelSnap, clickChip, resetHints, hints, waitHint, stubEval,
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
const fmt = (v) => { try { return typeof v === 'string' ? v : JSON.stringify(v); } catch (_e) { return String(v); } };
const allZeroSec = (v) => String(v || '').split(',').every((x) => x.trim() === '0s');

async function seedCare(page, specs) {
  await page.evaluate((list) => {
    const now = Date.now();
    window.__bloomStub.state.careEvents = list.map(([actor, kind, ago]) => ({
      actor, kind, at: now - ago,
    }));
  }, specs);
}
async function clearCare(page) {
  await page.evaluate(() => { window.__bloomStub.state.careEvents = []; });
}
async function waitCareText(page, text, timeout = 3000) {
  return waitFn(page, (t) => {
    const x = document.querySelector('.bloom-care .bloom-care__text');
    return !!x && x.textContent === t;
  }, text, timeout, '照料文案「' + text + '」');
}
/** 推进假时钟直到 predicate 为真，返回累计推进的毫秒数；超时返回 null */
async function advanceUntil(page, predFn, arg, maxMs, step = 100) {
  let elapsed = 0;
  while (elapsed < maxMs) {
    await page.clock.runFor(step);
    elapsed += step;
    if (await page.evaluate(predFn, arg)) return elapsed;
  }
  return null;
}

const ALPHA = 'E2E-Alpha';
const BETA = 'E2E-Beta';

const h = await startBloomHarness();
try {
  /* ===================== A. M 动效通道照料轮播 ===================== */
  const pageM = await h.newPage({ fxOff: false });
  await pageM.evaluate(() => {
    window.__bloomStub.state.nutrients = 10;
    window.__bloomStub.state.phase = 'planted';
    window.__bloomStub.state.species = 'rose';
    window.__bloomStub.wallet = { water: 10, fertilizer: 10 };
  });
  await seedCare(pageM, [
    ['u-beta', 'water', 8000],
    ['u-alpha', 'water', 5 * 60 * 1000],
    ['u-beta', 'fertilizer', 3 * 3600 * 1000],
  ]);
  await refreshBloom(pageM);
  await openStage(pageM);
  await waitFn(pageM, () => {
    const st = document.querySelector('.bloom-stage');
    return !!st && st.classList.contains('bloom-stage--motion') && st.dataset.g === '0.333';
  }, null, 5000, 'M 照料花房打开 g=0.333');
  const careText0 = `${BETA} · 刚刚浇了水`;
  const careText2 = `${ALPHA} · 5 分钟前浇了水`;
  const careText3 = `${BETA} · 3 小时前施了肥`;
  const care0Ok = await waitCareText(pageM, careText0);
  await pageM.waitForTimeout(180);
  let sc = await pageM.evaluate(sceneSnap);
  const care0Durs = String((sc && sc.care && sc.care.transDur) || '').split(',').map((x) => x.trim());
  check(
    `照料轮播基线与无圆点（M 动效）：进入花房按进入瞬间快照显示最新一条「${BETA} · 刚刚浇了水」，无 .bloom-care__dot/.bloom-sig__dot/[data-role=sigDot]（ticker 仅文本子节点，全舞台 colorDots=0）；不显示署名浮条；ticker 白名单过渡 opacity/transform 0.26s；照料行高 16px；署名浮条内边距对称 7px 12px`,
    care0Ok && sc && sc.care
      && sc.care.text === careText0
      && sc.colorDots === 0 && sc.care.dots === 0 && sc.sig.dots === 0
      && sc.care.tickerChildCount === 1
      && sc.care.transProp === 'opacity, transform'
      && (care0Durs.length === 1 || care0Durs.length === 2) && care0Durs.every((d) => d === '0.26s')
      && sc.care.height === '16px'
      && sc.sig.show === false && sc.sig.text === ''
      && sc.sig.padding === '7px 12px',
    fmt({ care0Ok, care: sc && sc.care, sig: sc && sc.sig, colorDots: sc && sc.colorDots })
  );

  // 进入后立即喂水：只出现署名浮条，不触发/不重置/不插入本次轮播
  await pageM.evaluate(() => {
    const care = document.querySelector('.bloom-care');
    window.__careLog = [];
    if (!care) return;
    const rec = () => {
      const ticker = care.querySelector('.bloom-care__ticker');
      window.__careLog.push({
        switching: care.classList.contains('is-switching'),
        text: ticker ? ticker.textContent : '',
      });
    };
    rec();
    if (window.__careObs) window.__careObs.disconnect();
    window.__careObs = new MutationObserver(rec);
    window.__careObs.observe(care, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true, characterData: true });
  });
  const feedCalls0 = await pageM.evaluate(() => window.__bloomStub.calls.feed.length);
  await pageM.locator('.bloom-stage__resbtn[data-res="water"]').click();
  const sigShowOk = await waitFn(pageM, (a) => {
    const s = document.querySelector('.bloom-sig');
    const x = document.querySelector('.bloom-care .bloom-care__text');
    return !!s && s.classList.contains('is-show')
      && (document.querySelector('[data-role="sigText"]') || {}).textContent === a.sig
      && !!x
      && s.querySelectorAll('.bloom-sig__dot').length === 0
      && document.querySelectorAll('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length === 0;
  }, { sig: `${ALPHA} 给花喂了 1 滴水` }, 4000, '喂水后署名浮条出现且无圆点');
  const feedSnap = await pageM.evaluate(() => {
    const s = window.__bloomStub;
    return {
      calls: s.calls.feed.slice(),
      nutrients: s.state.nutrients,
      evLen: s.state.careEvents.length,
      newest: s.state.careEvents[0],
    };
  });
  sc = await pageM.evaluate(sceneSnap);
  const feedCareText = sc && sc.care ? sc.care.text : '';
  const sigRect = sc && sc.sig ? sc.sig.rect : null;
  check(
    `喂水成功（M 动效）：快照 careEvents 追加 1 条（actor=本人/kind=water），但不触发/不重置/不插入本次轮播（轮播文案仍为进入快照中的一条，绝不出现刚喂的「${ALPHA} · 刚刚浇了水」）；署名浮条「${ALPHA} 给花喂了 1 滴水」无圆点、内边距 7px 12px、bloom-sig-in 2.4s 白名单动画、位于视口内不溢出`,
    feedSnap.calls.length === feedCalls0 + 1 && feedSnap.calls[feedSnap.calls.length - 1] === 'water'
      && sigShowOk && feedSnap.nutrients === 11 && feedSnap.evLen === 4
      && feedSnap.newest && feedSnap.newest.kind === 'water' && feedSnap.newest.actor === 'u-alpha'
      && [careText0, careText2, careText3].includes(feedCareText)
      && feedCareText !== `${ALPHA} · 刚刚浇了水`
      && sc && sc.sig.show === true && sc.sig.text === `${ALPHA} 给花喂了 1 滴水`
      && sc.sig.padding === '7px 12px'
      && sc.sig.dots === 0 && sc.care.dots === 0 && sc.colorDots === 0
      && sc.sig.anim === 'bloom-sig-in' && sc.sig.dur === '2.4s'
      && sigRect && sigRect.l >= -0.5 && sigRect.r <= 390.5,
    fmt({ feedCalls0, feedSnap, sc: sc && { sig: sc.sig, care: sc.care } })
  );

  // 署名约 2.4s 后自动收起（假时钟推进 2600ms）
  await pageM.clock.runFor(2600);
  const sigHidden = await waitFn(pageM, () => {
    const s = document.querySelector('.bloom-sig');
    return !!s && !s.classList.contains('is-show');
  }, null, 1500, '署名浮条自动收起');
  check('署名浮条展示约 2.4s 后自动收起（is-show 移除）', sigHidden, 'sig still is-show');

  // 轮播按进入快照继续：第 2 条 → 第 3 条 → 淡出清空
  let elapsed = 2600;
  const dt2 = await advanceUntil(pageM, (t) => {
    const x = document.querySelector('.bloom-care .bloom-care__text');
    return !!x && x.textContent === t;
  }, careText2, 5000, 100);
  const rot2dt = dt2 == null ? null : elapsed + dt2;
  elapsed = rot2dt == null ? elapsed : rot2dt;
  const dt3 = await advanceUntil(pageM, (t) => {
    const x = document.querySelector('.bloom-care .bloom-care__text');
    return !!x && x.textContent === t;
  }, careText3, 7000, 100);
  const rot3dt = dt3 == null ? null : elapsed + dt3;
  elapsed = rot3dt == null ? elapsed : rot3dt;
  const dtClear = await advanceUntil(pageM, () => {
    const c = document.querySelector('.bloom-care');
    return !!c && c.children.length === 0;
  }, null, 7000, 100);
  const clearDt = dtClear == null ? null : elapsed + dtClear;
  const scAfterRot = await pageM.evaluate(sceneSnap);
  const careLog = await pageM.evaluate(() => (window.__careLog || []).slice());
  const swSeen = careLog.some((e) => e.switching);
  const feedTextSeen = careLog.some((e) => e.text === `${ALPHA} · 刚刚浇了水`);
  const seenTexts = careLog.filter((e) => !e.switching && e.text).map((e) => e.text);
  check(
    '照料轮播一次性播完清空（M 动效）：进入快照 3 条按时间倒序各展示约 4.2s（第 2 条约 4.5s、第 3 条约 9s、播完清空约 13.4s 淡出：is-switching + 0.26s 过渡），喂水不重置节奏且日志中从未出现刚喂的文案；清空后保留 .bloom-care 16px 固定占位、无 ticker、无署名、无圆点',
    dt2 != null && dt3 != null && dtClear != null
      && rot2dt >= 2600 && rot2dt <= 7500
      && rot3dt >= 6800 && rot3dt <= 12500
      && clearDt >= 10800 && clearDt <= 18000
      && swSeen && !feedTextSeen
      && seenTexts.includes(careText0) && seenTexts.includes(careText2) && seenTexts.includes(careText3)
      && scAfterRot && scAfterRot.care.text === '' && scAfterRot.care.height === '16px'
      && scAfterRot.care.childCount === 0 && scAfterRot.care.switching === false
      && scAfterRot.sig.show === false && scAfterRot.colorDots === 0,
    fmt({ dt2, rot2dt, dt3, rot3dt, dtClear, clearDt, swSeen, feedTextSeen, seenTexts, care: scAfterRot && scAfterRot.care, sig: scAfterRot && scAfterRot.sig, log: careLog.slice(0, 16) })
  );

  // 退出再进入：重新播放一次（从最新一条开始）；轮播中事件被清空 → 停止并清空残留
  await closeStage(pageM);
  await seedCare(pageM, [
    ['u-beta', 'fertilizer', 3 * 3600 * 1000],
    ['u-alpha', 'water', 5 * 60 * 1000],
    ['u-beta', 'water', 8000],
  ]);
  await refreshBloom(pageM);
  await openStage(pageM);
  await waitFn(pageM, () => {
    const st = document.querySelector('.bloom-stage');
    return !!st && st.classList.contains('bloom-stage--motion');
  }, null, 5000, '重进 M 花房打开');
  const reopenFirst = await waitCareText(pageM, `${BETA} · 刚刚浇了水`, 2500);
  const scReopen0 = await pageM.evaluate(sceneSnap);
  const reopenDt2 = await advanceUntil(pageM, (t) => {
    const x = document.querySelector('.bloom-care .bloom-care__text');
    return !!x && x.textContent === t;
  }, careText2, 7000, 100);
  const reopenRot = reopenDt2 != null;
  await clearCare(pageM);
  await refreshBloom(pageM);
  const clearedMid = await waitFn(pageM, () => {
    const c = document.querySelector('.bloom-care');
    return !!c && c.children.length === 0 && !c.classList.contains('is-switching');
  }, null, 4000, '轮播中事件清空 → 停止并清空残留');
  await pageM.clock.runFor(4700);
  const scClearedMid = await pageM.evaluate(sceneSnap);
  check(
    `退出重进与清空残留（M 动效）：退出再进入花房重新播放一次（立即显示最新「${BETA} · 刚刚浇了水」、无署名、无圆点，并轮播到第 2 条）；轮播中事件被清空（换花/入谱/重置）→ 立即停止并清空残留，继续等待 >4.2s 也不复活（仍空、16px 占位、无 switching、无署名、无圆点）`,
    reopenFirst && reopenRot && clearedMid
      && scReopen0 && scReopen0.sig.show === false && scReopen0.colorDots === 0
      && scClearedMid && scClearedMid.care.text === '' && scClearedMid.care.childCount === 0
      && scClearedMid.care.height === '16px' && scClearedMid.care.switching === false
      && scClearedMid.sig.show === false && scClearedMid.colorDots === 0,
    fmt({ reopenFirst, reopenRot, clearedMid, care: scClearedMid && scClearedMid.care, sig: scClearedMid && scClearedMid.sig })
  );
  await closeStage(pageM);

  /* ===================== B. 降级通道照料 ===================== */
  const pageB = await h.newPage({ fxOff: true, viewer: 'u-beta' });
  await pageB.evaluate(() => {
    window.__bloomStub.state.nutrients = 10;
    window.__bloomStub.state.phase = 'planted';
    window.__bloomStub.state.species = 'rose';
    window.__bloomStub.wallet = { water: 10, fertilizer: 10 };
  });

  // 空态
  await clearCare(pageB);
  await openStage(pageB);
  await waitFn(pageB, () => {
    const st = document.querySelector('.bloom-stage');
    return !!st && !st.classList.contains('bloom-stage--motion');
  }, null, 5000, 'B 降级花房打开');
  const careClearOk = await waitFn(pageB, () => {
    const c = document.querySelector('[data-role="care"]');
    return !!c && c.children.length === 0;
  }, null, 4000, 'B 降级空态照料到位');
  sc = await pageB.evaluate(sceneSnap);
  check(
    '照料轮播空态（B 降级）：0 条真实事件时留空占位（高度 16px、无 ticker、无署名浮条、无圆点，浮条内边距 7px 12px），不伪造历史',
    careClearOk && sc && sc.motion === false
      && sc.care.text === '' && sc.care.height === '16px'
      && sc.care.childCount === 0 && sc.sig.show === false && sc.sig.text === ''
      && sc.care.dots === 0 && sc.sig.dots === 0 && sc.colorDots === 0
      && sc.sig.padding === '7px 12px',
    fmt({ careClearOk, sc: sc && { motion: sc.motion, care: sc.care, sig: sc.sig } })
  );
  await closeStage(pageB);

  // 时间桶 5 组（每例重开花房取进入快照）
  const bucketCases = [
    ['刚刚', ['u-alpha', 'water', 5000], `${ALPHA} · 刚刚浇了水`],
    ['5 分钟前', ['u-alpha', 'water', 305000], `${ALPHA} · 5 分钟前浇了水`],
    ['3 小时前', ['u-beta', 'fertilizer', (3 * 3600 + 120) * 1000], `${BETA} · 3 小时前施了肥`],
    ['昨天', ['u-beta', 'water', 26 * 3600 * 1000], `${BETA} · 昨天浇了水`],
    ['3 天前', ['u-alpha', 'fertilizer', (3 * 86400 + 7200) * 1000], `${ALPHA} · 3 天前施了肥`],
  ];
  const bucketFail = [];
  const bucketSeen = [];
  for (const [label, ev, expCare] of bucketCases) {
    await closeStage(pageB);
    await seedCare(pageB, [ev]);
    await refreshBloom(pageB);
    await openStage(pageB);
    const okCare = await waitCareText(pageB, expCare, 3000);
    const sb = await pageB.evaluate(sceneSnap);
    const okStyle = !!(sb && sb.care.text === expCare && sb.care.height === '16px'
      && sb.care.dots === 0 && sb.sig.dots === 0 && sb.colorDots === 0
      && sb.care.tickerChildCount === 1
      && sb.sig.show === false && sb.sig.padding === '7px 12px'
      && allZeroSec(sb.care.transDur));
    bucketSeen.push([label, sb && sb.care.text, sb && sb.sig.show]);
    if (!(okCare && okStyle)) bucketFail.push([label, okCare, sb && sb.care, sb && sb.sig]);
  }
  check(
    '照料时间桶（B 降级，进入花房静态显示最新一条、不轮播、无署名、无圆点）：刚刚（<60s）/ N 分钟前 / N 小时前 / 昨天 / N 天前；浇水「浇了水」、施肥「施了肥」；每例重开花房取进入快照，ticker 无过渡（0s）、行高 16px、浮条内边距 7px 12px',
    bucketFail.length === 0 && bucketSeen.length === 5,
    fmt({ bucketFail, bucketSeen })
  );

  // 降级通道无轮播（静态首条，runFor 4.6s 不动）
  await closeStage(pageB);
  await seedCare(pageB, [
    ['u-beta', 'fertilizer', 3 * 3600 * 1000],
    ['u-alpha', 'water', 5000],
  ]);
  await refreshBloom(pageB);
  await openStage(pageB);
  await waitCareText(pageB, `${ALPHA} · 刚刚浇了水`, 3000);
  await pageB.evaluate(() => {
    window.__careSwitchingSeen = false;
    const c = document.querySelector('.bloom-care');
    if (!c) return;
    if (window.__careDegObs) window.__careDegObs.disconnect();
    window.__careDegObs = new MutationObserver(() => {
      if (c.classList.contains('is-switching')) window.__careSwitchingSeen = true;
    });
    window.__careDegObs.observe(c, { attributes: true, attributeFilter: ['class'] });
  });
  await pageB.clock.runFor(4600);
  const scBStatic = await pageB.evaluate(sceneSnap);
  const swSeenDeg = await pageB.evaluate(() => !!window.__careSwitchingSeen);
  check(
    `降级通道无轮播（静态首条）：进入花房有 2 条事件也只静止展示最新一条「${ALPHA} · 刚刚浇了水」——等待 >4.2s 仍不动、无 is-switching、ticker 无过渡；进入不带署名；无圆点且浮条内边距 7px 12px`,
    scBStatic && scBStatic.care.text === `${ALPHA} · 刚刚浇了水`
      && scBStatic.care.height === '16px'
      && swSeenDeg === false && scBStatic.care.switching === false
      && allZeroSec(scBStatic.care.transDur)
      && scBStatic.sig.show === false
      && scBStatic.care.dots === 0 && scBStatic.sig.dots === 0
      && scBStatic.colorDots === 0 && scBStatic.sig.padding === '7px 12px',
    fmt({ care: scBStatic && scBStatic.care, sw: swSeenDeg, sig: scBStatic && scBStatic.sig })
  );

  // 降级通道真实喂水/施肥（B 视角）：只出署名、照料行保持进入快照
  await pageB.locator('.bloom-stage__resbtn[data-res="water"]').click();
  const bwSigOk = await waitFn(pageB, (a) => {
    const s = document.querySelector('.bloom-sig');
    const x = document.querySelector('.bloom-care .bloom-care__text');
    return !!s && s.classList.contains('is-show')
      && (document.querySelector('[data-role="sigText"]') || {}).textContent === a.sig
      && !!x && x.textContent === a.care
      && s.querySelectorAll('.bloom-sig__dot').length === 0
      && document.querySelectorAll('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length === 0;
  }, { sig: `${BETA} 给花喂了 1 滴水`, care: `${ALPHA} · 刚刚浇了水` }, 4000, 'B 降级喂水只出署名');
  const scBWater = await pageB.evaluate(sceneSnap);
  await pageB.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click();
  const bfSigOk = await waitFn(pageB, (a) => {
    const s = document.querySelector('.bloom-sig');
    const x = document.querySelector('.bloom-care .bloom-care__text');
    return !!s && s.classList.contains('is-show')
      && (document.querySelector('[data-role="sigText"]') || {}).textContent === a.sig
      && !!x && x.textContent === a.care
      && s.querySelectorAll('.bloom-sig__dot').length === 0
      && document.querySelectorAll('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length === 0;
  }, { sig: `${BETA} 给花施了 1 份花肥`, care: `${ALPHA} · 刚刚浇了水` }, 4000, 'B 降级施肥只出署名');
  const scBFert = await pageB.evaluate(sceneSnap);
  const snapBAfter = await pageB.evaluate(() => window.__bloomStub.snapshot());
  const bEvents = snapBAfter.state.careEvents || [];
  check(
    `降级通道真实喂水/施肥（B）：RPC 成功、快照 careEvents 追加本人两条（water + fertilizer）；不触发/不更新照料行（仍静态停在进入快照「${ALPHA} · 刚刚浇了水」），只依次显示署名浮条「${BETA} 给花喂了 1 滴水」「${BETA} 给花施了 1 份花肥」（无圆点、内边距 7px 12px）；署名静态 opacity 1、animation none；ticker 无过渡（0s）`,
    bwSigOk && bfSigOk
      && scBWater && scBWater.sig.show === true && scBWater.sig.text === `${BETA} 给花喂了 1 滴水`
      && scBWater.sig.opacity === '1' && scBWater.sig.anim === 'none'
      && scBWater.sig.padding === '7px 12px'
      && scBWater.sig.dots === 0 && scBWater.colorDots === 0
      && scBWater.care.text === `${ALPHA} · 刚刚浇了水`
      && scBFert && scBFert.sig.show === true && scBFert.sig.text === `${BETA} 给花施了 1 份花肥`
      && scBFert.sig.opacity === '1' && scBFert.sig.anim === 'none'
      && scBFert.sig.padding === '7px 12px'
      && scBFert.sig.dots === 0 && scBFert.colorDots === 0
      && scBFert.care.text === `${ALPHA} · 刚刚浇了水`
      && allZeroSec(scBWater.care.transDur) && allZeroSec(scBFert.care.transDur)
      && bEvents.length === 4
      && bEvents[0].actor === 'u-beta' && bEvents[0].kind === 'fertilizer'
      && bEvents[1].actor === 'u-beta' && bEvents[1].kind === 'water',
    fmt({ bwSigOk, bfSigOk, water: scBWater && { sig: scBWater.sig, care: scBWater.care }, fert: scBFert && { sig: scBFert.sig, care: scBFert.care }, bEvents })
  );

  // 入谱清空照料（B 降级）：满 30 点收进花谱 → phase=seedbag / careEvents=[] → 照料行清空、署名隐藏
  await seedCare(pageB, [['u-beta', 'water', 5000]]);
  await pageB.evaluate(() => {
    window.__bloomStub.state.nutrients = 30;
    window.__bloomStub.state.fed = true;
    window.__bloomStub.state.phase = 'planted';
  });
  await refreshBloom(pageB);
  await waitFn(pageB, () => {
    const st = document.querySelector('.bloom-stage');
    const aa = document.querySelector('.bloom-stage [data-role="archiveAction"]');
    return !!st && st.dataset.phase === 'planted' && st.dataset.g === '1.000'
      && !!aa && !aa.hidden && aa.getBoundingClientRect().width > 0;
  }, null, 5000, 'B 降级满 30 主按钮就绪');
  await pageB.locator('[data-role="archiveAction"]').click();
  const archSnap = await waitFn(pageB, () => {
    const st = document.querySelector('.bloom-stage');
    const c = document.querySelector('.bloom-care');
    return !!st && st.dataset.phase === 'seedbag'
      && !!c && c.children.length === 0 && !c.classList.contains('is-switching')
      && !document.querySelector('.bloom-sig').classList.contains('is-show');
  }, null, 5000, 'B 入谱进入种子袋并清空照料');
  sc = await pageB.evaluate(sceneSnap);
  const archStub = await pageB.evaluate(() => ({
    calls: window.__bloomStub.calls.archive,
    careEvents: window.__bloomStub.state.careEvents,
    phase: window.__bloomStub.state.phase,
  }));
  check(
    '入谱清空照料（B 降级）：满 30 点「收进花谱」→ phase=seedbag、快照与库 care_events=[]；舞台照料行清空（无 ticker、高度 16px）且署名不显示、无圆点',
    archSnap && archStub.calls === 1 && archStub.phase === 'seedbag'
      && Array.isArray(archStub.careEvents) && archStub.careEvents.length === 0
      && sc && sc.care.text === '' && sc.care.height === '16px'
      && sc.care.childCount === 0 && sc.colorDots === 0 && sc.sig.show === false,
    fmt({ archSnap, archStub, care: sc && sc.care, sig: sc && sc.sig })
  );
  await closeStage(pageB);

  /* ===================== C. 测试工具面板（M 动效 + 测试渠道/环境） ===================== */
  // 固定到与 E2E 同口径的 2026-12-26 14:00（冬·白天）
  await pageM.clock.setFixedTime(new Date(2026, 11, 26, 14, 0, 0));
  await pageM.evaluate(async () => {
    window.__bloomStub.visitorTestSet(null);
    window.__bloomStub.state.nutrients = 10;
    window.__bloomStub.state.phase = 'planted';
    window.__bloomStub.state.species = 'rose';
    window.__bloomStub.state.careEvents = [];
    try { localStorage.removeItem('bloom_test_scene'); } catch (_e) { /* ignore */ }
    const m = await import('/js/bloom.js');
    await m.refreshBloomState();
    await m.refreshBloomState();
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const waitScene = (s, t, n, kinds = {}) => waitFn(pageM, (a) => {
    const st = document.querySelector('.bloom-stage');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    if (!st || st.dataset.season !== a.s || st.dataset.time !== a.t) return false;
    if (!d || !d.env || d.env.season !== a.s || d.env.time !== a.t || d.env.total !== a.n) return false;
    const k = d.env.kinds || {};
    for (const key of Object.keys(a.k)) {
      if ((k[key] || 0) !== a.k[key]) return false;
    }
    return true;
  }, { s, t, n, k: kinds }, 4000, `场景 ${s}/${t}`);
  await openStage(pageM);
  await waitFn(pageM, () => {
    const st = document.querySelector('.bloom-stage');
    return !!st && st.classList.contains('bloom-stage--motion');
  }, null, 5000, '15.6 花房打开（动效通道）');
  const baseSceneOk = await waitScene('winter', 'day', 5, { snow: 5 });
  let scReal = await pageM.evaluate(sceneSnap);
  let panel0 = await pageM.evaluate(testPanelSnap);
  const chipsExpect = [
    ['season', 'auto', '真实', 'true'],
    ['season', 'spring', '春', 'false'],
    ['season', 'summer', '夏', 'false'],
    ['season', 'autumn', '秋', 'false'],
    ['season', 'winter', '冬', 'false'],
    ['time', 'auto', '真实', 'true'],
    ['time', 'dawn', '清晨', 'false'],
    ['time', 'day', '白天', 'false'],
    ['time', 'dusk', '黄昏', 'false'],
    ['time', 'night', '夜晚', 'false'],
    ['visitor', 'none', '无', 'true'],
    ['visitor', 'butterfly', '蝴蝶', 'false'],
    ['visitor', 'firefly', '萤火虫', 'false'],
    ['visitor', 'sparrow', '寒雀', 'false'],
    ['warmth', 'butterfly', '蝴蝶', 'false'],
    ['warmth', 'firefly', '萤火虫', 'false'],
    ['warmth', 'sparrow', '寒雀', 'false'],
  ];
  const panelChips = panel0 ? panel0.chips.map((c) => [c.kind, c.val, c.label, c.pressed]) : [];
  check(
    `测试工具·场景面板基线（测试渠道 + 测试环境）：顶栏出现「场景测试」按钮（aria-label=测试工具：切换季节、时段与访客，aria-expanded=false，不与关闭/测试重置重叠）；面板默认 hidden；四行 chips 顺序/文案/默认按下正确（季节 真实/春/夏/秋/冬，时段 真实/清晨/白天/黄昏/夜晚，访客 无/蝴蝶/萤火虫/寒雀，余温 蝴蝶/萤火虫/寒雀 模拟另一伴放走）；提示含访客体感条件与余温说明；测试重置按钮仍可见；固定 2026-12-26 14:00 基线为 冬·白天（Canvas 5 雪/4 远 1 近、无访客/无余温）`,
    baseSceneOk && scReal && panel0
      && scReal.season === 'winter' && scReal.time === 'day'
      && scReal.particles.total === 5 && scReal.particles.snow === 5
      && scReal.particles.far === 4 && scReal.particles.near === 1
      && scReal.eggs.total === 0 && scReal.warmth.count === 0
      && panel0.hasToggle && panel0.hasPanel && panel0.toggleVisible
      && panel0.toggleCount === 1 && panel0.panelCount === 1
      && panel0.toggleText === '场景测试'
      && panel0.toggleAria === '测试工具：切换季节、时段与访客'
      && panel0.expanded === 'false' && panel0.togglePos === 'absolute'
      && panel0.panelHidden === true && panel0.panelVisible === false
      && panel0.toggleRect && panel0.toggleRect.w > 0 && panel0.toggleRect.h > 0
      && panel0.toggleOverlapClose === false && panel0.toggleOverlapReset === false
      && panel0.testResetVisible === true
      && JSON.stringify(panelChips) === JSON.stringify(chipsExpect)
      && panel0.note.includes('仅测试环境可见')
      && panel0.note.includes('蝴蝶 春夏非夜 / 萤火虫 夏秋夜 / 寒雀 冬非夜')
      && panel0.note.includes('余温行模拟另一伴放走（点舞台余温读带名字的话）'),
    fmt({ baseSceneOk, sc: scReal && { season: scReal.season, time: scReal.time, p: scReal.particles, eggs: scReal.eggs.total, warmth: scReal.warmth.count }, panel0, panelChips })
  );

  await pageM.locator('[data-role="testSceneToggle"]').click({ timeout: 5000 });
  const panelOpen = await waitFn(pageM, () => {
    const t = document.querySelector('[data-role="testSceneToggle"]');
    const p = document.querySelector('[data-role="testPanel"]');
    if (!t || !p) return false;
    const cs = getComputedStyle(p);
    const r = p.getBoundingClientRect();
    return p.hidden === false && t.getAttribute('aria-expanded') === 'true'
      && cs.display !== 'none' && r.width > 100 && r.height > 80;
  }, null, 2500, '场景测试面板展开');
  const panel1 = await pageM.evaluate(testPanelSnap);
  check(
    '测试工具·面板展开：点「场景测试」→ aria-expanded=true、面板可见（hidden=false、display 非 none、宽高>0）、面板/按钮 z-index=12、位于顶栏下方不与按钮重叠、宽度在舞台内不溢出（Mobile 390 竖屏）',
    panelOpen && panel1 && panel1.expanded === 'true'
      && panel1.panelHidden === false && panel1.panelVisible === true
      && panel1.panelDisplay !== 'none'
      && panel1.panelZ === '12' && panel1.toggleZ === '12'
      && panel1.panelRect.w > 100 && panel1.panelRect.h > 80
      && panel1.panelOverlapToggle === false
      && panel1.panelRect.top >= panel1.toggleRect.bottom
      && panel1.panelRect.left >= panel1.stageRect.left - 0.5
      && panel1.panelRect.right <= panel1.stageRect.right + 0.5
      && panel1.toggleOverlapClose === false,
    fmt({ panelOpen, panel1 })
  );

  const sceneCombos = [
    ['spring', 'day', { petal: 6, leaf: 0, snow: 0, dust: 0, gold: 0 }, 6, 4, 2],
    ['summer', 'night', { petal: 0, leaf: 0, snow: 0, dust: 0, gold: 2 }, 2, 2, 0],
    ['autumn', 'dusk', { petal: 0, leaf: 4, snow: 0, dust: 0, gold: 0 }, 4, 3, 1],
    ['winter', 'dawn', { petal: 0, leaf: 0, snow: 5, dust: 0, gold: 0 }, 5, 4, 1],
  ];
  let comboOk = true;
  const comboDetail = [];
  for (const [seasonVal, timeVal, kindsExp, totalExp, farExp, nearExp] of sceneCombos) {
    await clickChip(pageM, 'season', seasonVal);
    await clickChip(pageM, 'time', timeVal);
    const sceneOk = await waitScene(seasonVal, timeVal, totalExp, kindsExp);
    const scC = await pageM.evaluate(sceneSnap);
    const pnC = await pageM.evaluate(testPanelSnap);
    const storedC = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
    const pressed = {};
    for (const c of (pnC ? pnC.chips : [])) pressed[`${c.kind}/${c.val}`] = c.pressed;
    const seasonPressedOk = pressed['season/spring'] !== undefined
      && pressed[`season/${seasonVal}`] === 'true'
      && pressed['season/auto'] === 'false'
      && ['spring', 'summer', 'autumn', 'winter'].every((o) => o === seasonVal || pressed[`season/${o}`] === 'false');
    const timePressedOk = pressed[`time/${timeVal}`] === 'true'
      && pressed['time/auto'] === 'false'
      && ['dawn', 'day', 'dusk', 'night'].every((o) => o === timeVal || pressed[`time/${o}`] === 'false');
    const expJson = JSON.stringify({ season: seasonVal, time: timeVal });
    const p = (scC && scC.particles) || {};
    const okC = !!(sceneOk && scC && pnC
      && scC.season === seasonVal && scC.time === timeVal
      && p.envSeason === seasonVal && p.envTime === timeVal
      && p.total === totalExp && p.far === farExp && p.near === nearExp
      && Object.entries(kindsExp).every(([k, v]) => p[k] === v)
      && storedC === expJson
      && pressed['visitor/none'] === 'true'
      && seasonPressedOk && timePressedOk
      && pnC.panelHidden === false);
    comboOk = comboOk && okC;
    comboDetail.push(`${seasonVal}/${timeVal} ok=${okC} stored=${storedC} pressed=${seasonPressedOk && timePressedOk}`);
  }
  check(
    '测试工具·季节/时段切换全映射（4 组）：点 chip 即写 localStorage bloom_test_scene、对应 chip aria-pressed=true/其余 false（含 auto=false），舞台 data-season/data-time 与 Canvas 风场环境同步重建：春·白天 6 花瓣(4远2近)/夏·夜晚 2 金光(2远)/秋·黄昏 4 落叶(3远1近)/冬·清晨 5 雪(4远1近)',
    comboOk,
    comboDetail.join(' | ')
  );

  // 访客 1：蝴蝶（春·白天）→ 无
  await clickChip(pageM, 'season', 'spring');
  await clickChip(pageM, 'time', 'day');
  const bflySceneOk = await waitScene('spring', 'day', 6, { petal: 6 });
  const callsBeforeB = await pageM.evaluate(() => window.__bloomStub.calls.visitorTestSet.length);
  await clickChip(pageM, 'visitor', 'butterfly');
  const bflyDom = await waitFn(pageM, () => {
    const p = document.querySelector('[data-role="testPanel"]');
    const egg = document.querySelector('.bloom-egg--butterfly');
    const fx = window.__bloomCanvasFx;
    const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
    const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="butterfly"]');
    const none = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
    return !!egg && !!p && p.hidden === false
      && !!d && d.bfly !== null
      && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false
      && !!none && none.getAttribute('aria-pressed') === 'false';
  }, null, 3000, '面板置入蝴蝶：.bloom-egg--butterfly 出现、Canvas bfly 就绪、访客 chip 高亮');
  const bflyStub = await pageM.evaluate((n) => {
    const s = window.__bloomStub;
    return {
      calls: s.calls.visitorTestSet.slice(n),
      visitor: JSON.parse(JSON.stringify(s.visitor)),
    };
  }, callsBeforeB);
  const scBfly = await pageM.evaluate(sceneSnap);
  const callsBeforeBN = await pageM.evaluate(() => window.__bloomStub.calls.visitorTestSet.length);
  await clickChip(pageM, 'visitor', 'none');
  const bflyNoneDom = await waitFn(pageM, () => {
    const fx = window.__bloomCanvasFx;
    const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
    const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
    const bfly = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="butterfly"]');
    const p = document.querySelector('[data-role="testPanel"]');
    return document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch').length === 0
      && !!d && d.bfly === null
      && !!p && p.hidden === false
      && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false
      && !!bfly && bfly.getAttribute('aria-pressed') === 'false';
  }, null, 3000, '面板置无访客：访客 DOM 与 Canvas 清空');
  const bflyNoneStub = await pageM.evaluate((n) => {
    const s = window.__bloomStub;
    return {
      calls: s.calls.visitorTestSet.slice(n),
      visitor: JSON.parse(JSON.stringify(s.visitor)),
    };
  }, callsBeforeBN);
  const storedBfly = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  check(
    '测试工具·访客切换（蝴蝶 → 无）：春·白天点「蝴蝶」→ 调 bloom_visitor_test_set（快照 present=true/kind=butterfly），舞台出现 .bloom-egg--butterfly 且 Canvas 适配器 d.bfly 非空（eggs.butterfly=1/total=1）；面板保持展开、蝴蝶 chip aria-pressed=true/无 chip=false 且禁用解除；点「无」→ 再次 RPC 置空，服务端 present=false/kind=null，访客 DOM 全清（0 个 .bloom-egg/枯枝）且 d.bfly=null，面板保持展开、无 chip=true/蝴蝶=false；本地覆盖仍为 spring/day',
    bflySceneOk && bflyDom && scBfly && bflyStub.visitor.present === true && bflyStub.visitor.kind === 'butterfly'
      && bflyStub.calls.length === 1 && bflyStub.calls[0].kind === 'butterfly' && bflyStub.calls[0].opts === null
      && scBfly.eggs.butterfly === 1 && scBfly.eggs.total === 1 && scBfly.fx.bfly !== null
      && bflyNoneDom && bflyNoneStub.visitor.present === false && bflyNoneStub.visitor.kind === null
      && bflyNoneStub.calls.length === 1 && bflyNoneStub.calls[0].kind === null
      && storedBfly === '{"season":"spring","time":"day"}',
    fmt({ bflySceneOk, bflyDom, scBfly: scBfly && { eggs: scBfly.eggs, bfly: scBfly.fx.bfly }, bflyStub, bflyNoneDom, bflyNoneStub, storedBfly })
  );

  // 访客 2：萤火虫（夏·夜晚）→ 无（保留 4 氛围光点）
  await clickChip(pageM, 'season', 'summer');
  await clickChip(pageM, 'time', 'night');
  const ffSceneOk = await waitScene('summer', 'night', 2, { gold: 2 });
  const callsBeforeFf = await pageM.evaluate(() => window.__bloomStub.calls.visitorTestSet.length);
  await clickChip(pageM, 'visitor', 'firefly');
  const ffDom = await waitFn(pageM, () => {
    const eggs = document.querySelectorAll('.bloom-egg--firefly');
    const p = document.querySelector('[data-role="testPanel"]');
    const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="firefly"]');
    const none = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
    const st = document.querySelector('.bloom-stage');
    return !!st && st.dataset.season === 'summer' && st.dataset.time === 'night'
      && eggs.length === 1
      && !!p && p.hidden === false
      && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false
      && !!none && none.getAttribute('aria-pressed') === 'false';
  }, null, 3000, '面板置入萤火虫：夏·夜晚出现 1 只 .bloom-egg--firefly');
  const ffStub = await pageM.evaluate((n) => {
    const s = window.__bloomStub;
    return { calls: s.calls.visitorTestSet.slice(n), visitor: JSON.parse(JSON.stringify(s.visitor)) };
  }, callsBeforeFf);
  const scFf = await pageM.evaluate(sceneSnap);
  const callsBeforeFfN = await pageM.evaluate(() => window.__bloomStub.calls.visitorTestSet.length);
  await clickChip(pageM, 'visitor', 'none');
  const ffNoneDom = await waitFn(pageM, () => {
    const p = document.querySelector('[data-role="testPanel"]');
    const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
    return document.querySelectorAll('.bloom-egg').length === 0
      && !!p && p.hidden === false
      && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false;
  }, null, 3000, '面板置无访客：萤火虫节点清空（保留 4 个氛围光点）');
  const ffNoneStub = await pageM.evaluate((n) => {
    const s = window.__bloomStub;
    return { calls: s.calls.visitorTestSet.slice(n), visitor: JSON.parse(JSON.stringify(s.visitor)) };
  }, callsBeforeFfN);
  const scFfNone = await pageM.evaluate(sceneSnap);
  const storedFf = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  check(
    '测试工具·访客切换（萤火虫 → 无）：夏·夜晚点「萤火虫」→ 调 bloom_visitor_test_set（present=true/kind=firefly），舞台 1 只 .bloom-egg--firefly 可见（eggs.firefly=1/fireflyVisible=1/total=1、data-spot=visitor）且真访客在场时 4 个不可点氛围光点让位（ambient.count=0，调试仅 1 只 visitor）；面板保持展开、萤火虫 chip=true/无=false 且禁用解除；点「无」→ RPC 置空，服务端 present=false/kind=null，真实访客节点清零（eggs.total=0/firefly=0）而 4 氛围光点恢复（ambient.count=4）；本地覆盖仍为 summer/night',
    ffSceneOk && ffDom && scFf && ffStub.visitor.present === true && ffStub.visitor.kind === 'firefly'
      && ffStub.calls.length === 1 && ffStub.calls[0].kind === 'firefly'
      && scFf.eggs.firefly === 1 && scFf.eggs.fireflyVisible === 1
      && scFf.eggs.total === 1 && scFf.eggs.butterfly === 0 && scFf.ambient.count === 0
      && scFf.eggs.fireflyAnim && scFf.eggs.fireflyAnim.spot === 'visitor'
      && scFf.fx.fireflies.length === 1 && scFf.fx.fireflies[0].role === 'visitor'
      && ffNoneDom && ffNoneStub.visitor.present === false && ffNoneStub.visitor.kind === null
      && scFfNone && scFfNone.eggs.total === 0 && scFfNone.eggs.firefly === 0 && scFfNone.ambient.count === 4
      && storedFf === '{"season":"summer","time":"night"}',
    fmt({ ffSceneOk, ffDom, ffStub, eggs: scFf && scFf.eggs, amb: scFf && scFf.ambient.count, fires: scFf && scFf.fx.fireflies, ffNoneDom, none: { eggs: scFfNone && scFfNone.eggs, amb: scFfNone && scFfNone.ambient.count }, storedFf })
  );

  // 访客 3：寒雀（冬·白天）→ 无
  await clickChip(pageM, 'season', 'winter');
  await clickChip(pageM, 'time', 'day');
  const spSceneOk = await waitScene('winter', 'day', 5, { snow: 5 });
  const callsBeforeSp = await pageM.evaluate(() => window.__bloomStub.calls.visitorTestSet.length);
  await clickChip(pageM, 'visitor', 'sparrow');
  const spDom = await waitFn(pageM, () => {
    const sp = document.querySelectorAll('.bloom-egg--sparrow');
    const br = document.querySelectorAll('.bloom-egg-prop--branch');
    const p = document.querySelector('[data-role="testPanel"]');
    const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="sparrow"]');
    const none = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
    const st = document.querySelector('.bloom-stage');
    return !!st && st.dataset.season === 'winter' && st.dataset.time === 'day'
      && sp.length === 1 && br.length === 1
      && !!p && p.hidden === false
      && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false
      && !!none && none.getAttribute('aria-pressed') === 'false';
  }, null, 3000, '面板置入寒雀：冬·白天出现寒雀 + 带雪枯枝');
  const spStub = await pageM.evaluate((n) => {
    const s = window.__bloomStub;
    return { calls: s.calls.visitorTestSet.slice(n), visitor: JSON.parse(JSON.stringify(s.visitor)) };
  }, callsBeforeSp);
  const scSp = await pageM.evaluate(sceneSnap);
  const callsBeforeSpN = await pageM.evaluate(() => window.__bloomStub.calls.visitorTestSet.length);
  await clickChip(pageM, 'visitor', 'none');
  const spNoneDom = await waitFn(pageM, () => {
    const p = document.querySelector('[data-role="testPanel"]');
    const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
    return document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch').length === 0
      && !!p && p.hidden === false
      && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false;
  }, null, 3000, '面板置无访客：寒雀与枯枝清空');
  const spNoneStub = await pageM.evaluate((n) => {
    const s = window.__bloomStub;
    return { calls: s.calls.visitorTestSet.slice(n), visitor: JSON.parse(JSON.stringify(s.visitor)) };
  }, callsBeforeSpN);
  const storedSp = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  check(
    '测试工具·访客切换（寒雀 → 无）：冬·白天点「寒雀」→ 调 bloom_visitor_test_set（present=true/kind=sparrow），舞台出现 1 只 .bloom-egg--sparrow + 1 个 .bloom-egg-prop--branch 带雪枯枝（eggs.sparrow=1/branch=1）；面板保持展开、寒雀 chip=true/无=false 且禁用解除；点「无」→ RPC 置空，服务端 present=false/kind=null，寒雀与枯枝节点清空；本地覆盖仍为 winter/day',
    spSceneOk && spDom && scSp && spStub.visitor.present === true && spStub.visitor.kind === 'sparrow'
      && spStub.calls.length === 1 && spStub.calls[0].kind === 'sparrow'
      && scSp.eggs.sparrow === 1 && scSp.eggs.branch === 1 && scSp.eggs.total === 1
      && spNoneDom && spNoneStub.visitor.present === false && spNoneStub.visitor.kind === null
      && storedSp === '{"season":"winter","time":"day"}',
    fmt({ spSceneOk, spDom, spStub, eggs: scSp && scSp.eggs, spNoneDom, spNoneStub, storedSp })
  );

  // 余温模拟（寒雀）
  await resetHints(pageM);
  const callsBeforeWs = await pageM.evaluate(() => window.__bloomStub.calls.visitorTestSet.length);
  await clickChip(pageM, 'warmth', 'sparrow');
  const wsDom = await waitFn(pageM, () => {
    const w = document.querySelector('.bloom-warmth');
    const p = document.querySelector('[data-role="testPanel"]');
    const pn = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
    const spEgg = document.querySelectorAll('.bloom-egg');
    const spBranch = document.querySelectorAll('.bloom-egg-prop--branch');
    const wchips = [...document.querySelectorAll('[data-role="testPanel"] [data-test-kind="warmth"]')];
    if (!w || !p) return false;
    const r = w.getBoundingClientRect();
    const cs = getComputedStyle(w);
    return w.classList.contains('bloom-warmth--sparrow')
      && w.dataset.warmth === 'sparrow'
      && w.getAttribute('aria-label') === '寒雀留下的羽毛'
      && r.width >= 40 && r.height >= 40
      && cs.display !== 'none' && cs.visibility !== 'hidden'
      && spEgg.length === 0
      && spBranch.length === 1 && spBranch[0].classList.contains('is-bare')
      && p.hidden === false
      && !!pn && pn.getAttribute('aria-pressed') === 'true' && pn.disabled === false
      && wchips.length === 3
      && wchips.every((c) => c.getAttribute('aria-pressed') === 'false' && c.disabled === false);
  }, null, 3000, '余温模拟（寒雀）：舞台出现寒雀余温节点、访客清空');
  const wsStub = await pageM.evaluate((n) => {
    const s = window.__bloomStub;
    return { calls: s.calls.visitorTestSet.slice(n), visitor: JSON.parse(JSON.stringify(s.visitor)) };
  }, callsBeforeWs);
  const wsHint = await waitHint(pageM, `${BETA} 放走了寒雀`, 4000);
  const wsHints = await hints(pageM);
  const scWs = await pageM.evaluate(sceneSnap);
  await pageM.locator('.bloom-warmth--sparrow').click({ timeout: 5000 });
  const wsTapHint = await waitHint(pageM, `${BETA} 放走了寒雀，一根羽毛留在枝头。`, 4000);
  const wsToast = await pageM.evaluate(() => !!document.querySelector('.toast--show'));
  const wsCall = wsStub.calls[0] || {};
  const wsOpts = wsCall.opts || {};
  check(
    `测试工具·余温模拟（寒雀）：点余温行「寒雀」→ 调 bloom_visitor_test_set（另一伴 ${BETA} 放走），服务端 present=false/kind=sparrow/releasedBy=${BETA}/warmth={kind:sparrow,by:${BETA}}；舞台出现 1 个 .bloom-warmth--sparrow（40×40 命中区、aria=寒雀留下的羽毛、无寒雀，保留 1 根今日 is-bare 空枝）；进房轻提示「${BETA} 放走了寒雀」；面板保持展开、访客行「无」按下、3 个余温 chip 恢复可点且未按下；轻点余温 → 轻提示「${BETA} 放走了寒雀，一根羽毛留在枝头。」；无全局 toast`,
    wsStub.calls.length === 1 && wsCall.kind === 'sparrow'
      && wsOpts.releasedBy === 'u-beta' && typeof wsOpts.releasedAt === 'string' && Number.isFinite(Date.parse(wsOpts.releasedAt))
      && wsStub.visitor.present === false && wsStub.visitor.kind === 'sparrow'
      && wsStub.visitor.releasedBy === 'u-beta'
      && wsStub.visitor.warmth && wsStub.visitor.warmth.kind === 'sparrow' && wsStub.visitor.warmth.by === 'u-beta'
      && wsDom && scWs && scWs.warmth.count === 1 && scWs.warmth.kind === 'sparrow'
      && scWs.warmth.aria === '寒雀留下的羽毛'
      && scWs.eggs.total === 0 && scWs.eggs.sparrow === 0
      && scWs.eggs.branch === 1 && scWs.eggs.branchBare === true
      && scWs.eggs.branchSnowOpacity === '0'
      && wsHint && wsHints.includes(`${BETA} 放走了寒雀`)
      && wsTapHint && (await hints(pageM)).includes(`${BETA} 放走了寒雀，一根羽毛留在枝头。`)
      && wsToast === false,
    fmt({ wsStub, wsDom, scWs: scWs && { warmth: scWs.warmth, eggs: scWs.eggs }, wsHints, wsTapHint, wsToast })
  );

  // 余温模拟（蝴蝶 / 萤火虫）
  let warmOtherOk = true;
  const warmOtherDetail = [];
  for (const [wk, wlabel, waria, wline] of [
    ['butterfly', '蝴蝶', '蝴蝶留下的花瓣', '一片花瓣还落在风里。'],
    ['firefly', '萤火虫', '萤火虫留下的微光', '那一点金光还没熄。'],
  ]) {
    await resetHints(pageM);
    const n0 = await pageM.evaluate(() => window.__bloomStub.calls.visitorTestSet.length);
    await clickChip(pageM, 'warmth', wk);
    const kDom = await waitFn(pageM, (a) => {
      const w = document.querySelector('.bloom-warmth');
      const p = document.querySelector('[data-role="testPanel"]');
      const pn = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
      const wchips = [...document.querySelectorAll('[data-role="testPanel"] [data-test-kind="warmth"]')];
      if (!w || !p) return false;
      const r = w.getBoundingClientRect();
      return w.classList.contains('bloom-warmth--' + a.k)
        && w.getAttribute('aria-label') === a.aria
        && r.width >= 40 && r.height >= 40
        && document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch').length === 0
        && p.hidden === false
        && !!pn && pn.getAttribute('aria-pressed') === 'true' && pn.disabled === false
        && wchips.every((c) => c.disabled === false);
    }, { k: wk, aria: waria }, 3000, `余温模拟（${wlabel}）：余温节点与面板状态`);
    const kStub = await pageM.evaluate((n) => {
      const s = window.__bloomStub;
      return { calls: s.calls.visitorTestSet.slice(n), visitor: JSON.parse(JSON.stringify(s.visitor)) };
    }, n0);
    const kHint = await waitHint(pageM, `${BETA} 放走了${wlabel}`, 4000);
    await pageM.locator(`.bloom-warmth--${wk}`).click({ timeout: 5000 });
    const kTap = await waitHint(pageM, `${BETA} 放走了${wlabel}，${wline}`, 4000);
    const kCall = kStub.calls[0] || {};
    const kOpts = kCall.opts || {};
    const okK = !!(kStub.calls.length === 1 && kCall.kind === wk && kOpts.releasedBy === 'u-beta'
      && kStub.visitor.present === false && kStub.visitor.kind === wk
      && kStub.visitor.releasedBy === 'u-beta'
      && kStub.visitor.warmth && kStub.visitor.warmth.kind === wk && kStub.visitor.warmth.by === 'u-beta'
      && kDom && kHint && kTap);
    warmOtherOk = warmOtherOk && okK;
    warmOtherDetail.push(`${wk}:${okK}/rpc=${kStub.calls.length}/st=${kStub.visitor.kind}/dom=${kDom}/hint=${kHint}/tap=${kTap}`);
  }
  check(
    `测试工具·余温模拟（蝴蝶 / 萤火虫）：分别点余温行「蝴蝶」「萤火虫」→ 服务端 present=false、releasedBy=${BETA}、warmth.by=${BETA} 且 kind 对应；舞台出现 .bloom-warmth--butterfly（aria=蝴蝶留下的花瓣）/ .bloom-warmth--firefly（aria=萤火虫留下的微光）；进场轻提示与轻点文案分别为「${BETA} 放走了蝴蝶」→「${BETA} 放走了蝴蝶，一片花瓣还落在风里。」、「${BETA} 放走了萤火虫」→「${BETA} 放走了萤火虫，那一点金光还没熄。」`,
    warmOtherOk,
    warmOtherDetail.join(' | ')
  );

  // 余温清除：点访客行「无」
  await resetHints(pageM);
  const callsBeforeWc = await pageM.evaluate(() => window.__bloomStub.calls.visitorTestSet.length);
  await clickChip(pageM, 'visitor', 'none');
  const wsClearDom = await waitFn(pageM, () => {
    const p = document.querySelector('[data-role="testPanel"]');
    const pn = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
    const pv = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="sparrow"]');
    const wchips = [...document.querySelectorAll('[data-role="testPanel"] [data-test-kind="warmth"]')];
    return document.querySelectorAll('.bloom-warmth').length === 0
      && document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch').length === 0
      && !!p && p.hidden === false
      && !!pn && pn.getAttribute('aria-pressed') === 'true' && pn.disabled === false
      && !!pv && pv.getAttribute('aria-pressed') === 'false' && pv.disabled === false
      && wchips.length === 3
      && wchips.every((c) => c.getAttribute('aria-pressed') === 'false' && c.disabled === false);
  }, null, 3000, '余温模拟后清除：余温节点清空、面板可点');
  const wsClearStub = await pageM.evaluate((n) => {
    const s = window.__bloomStub;
    return { calls: s.calls.visitorTestSet.slice(n), visitor: JSON.parse(JSON.stringify(s.visitor)) };
  }, callsBeforeWc);
  const wsClearStored = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  check(
    '测试工具·余温清除：点访客行「无」→ 服务端 present=false/kind=null/warmth=null，舞台 .bloom-warmth 节点清空（无访客/枯枝），面板保持展开、访客行「无」按下、余温 chip 3 个均未按下且恢复可点；本地覆盖仍为 winter/day',
    wsClearDom && wsClearStub.visitor.present === false && wsClearStub.visitor.kind === null
      && wsClearStub.visitor.warmth === null
      && wsClearStub.calls.length === 1 && wsClearStub.calls[0].kind === null
      && wsClearStored === '{"season":"winter","time":"day"}',
    fmt({ wsClearDom, wsClearStub, wsClearStored })
  );

  // 选中保持 + 覆盖清除
  await clickChip(pageM, 'season', 'spring');
  const sSpring = await waitScene('spring', 'day', 6, { petal: 6 });
  const storedSpring = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  await clickChip(pageM, 'season', 'spring');
  await pageM.waitForTimeout(150);
  const sKept = await waitScene('spring', 'day', 6, { petal: 6 });
  const storedKept = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  const keptPanel = await pageM.evaluate(testPanelSnap);
  const kp = {};
  for (const c of (keptPanel ? keptPanel.chips : [])) kp[`${c.kind}/${c.val}`] = c.pressed;
  await clickChip(pageM, 'season', 'auto');
  const sSeasonAuto = await waitScene('winter', 'day', 5, { snow: 5 });
  const storedSeasonAuto = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  await clickChip(pageM, 'time', 'night');
  const sWn = await waitScene('winter', 'night', 4, { snow: 4 });
  const storedWn = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  await clickChip(pageM, 'time', 'night');
  await pageM.waitForTimeout(150);
  const sWnKept = await waitScene('winter', 'night', 4, { snow: 4 });
  const storedWnKept = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  await clickChip(pageM, 'time', 'auto');
  const sCleared = await waitScene('winter', 'day', 5, { snow: 5 });
  const storedCleared = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  const clearedPanel = await pageM.evaluate(testPanelSnap);
  const cp = {};
  for (const c of (clearedPanel ? clearedPanel.chips : [])) cp[`${c.kind}/${c.val}`] = c.pressed;
  check(
    '测试工具·选中保持与覆盖清除：已选中的季节/时段 chip 再次点击保持选中（春保持 6 花瓣、冬夜保持 4 雪，storage 不变，不再回退真实时间）；点季节「真实」→ 清季节覆盖（storage {"season":"","time":"day"}，回到冬·白天 5 雪）；点时段「夜晚」→ 冬·夜晚 4 雪（storage {"season":"","time":"night"}）、再次点击夜晚仍保持；点时段「真实」→ 清除时段覆盖并移除 storage 键（null），回到冬·白天 5 雪，季节/时段 auto 按下、其余 false',
    sSpring && storedSpring === '{"season":"spring","time":"day"}'
      && sKept && storedKept === '{"season":"spring","time":"day"}'
      && kp['season/auto'] === 'false' && kp['season/spring'] === 'true'
      && sSeasonAuto && storedSeasonAuto === '{"season":"","time":"day"}'
      && sWn && storedWn === '{"season":"","time":"night"}'
      && sWnKept && storedWnKept === '{"season":"","time":"night"}'
      && sCleared && storedCleared === null
      && cp['time/auto'] === 'true' && cp['time/night'] === 'false' && cp['time/day'] === 'false'
      && cp['season/auto'] === 'true' && cp['season/spring'] === 'false',
    fmt({ sSpring, storedSpring, sKept, storedKept, kp, sSeasonAuto, storedSeasonAuto, sWn, storedWn, sWnKept, storedWnKept, sCleared, storedCleared, cp })
  );

  // 关闭重开保持覆盖 + 全部恢复真实并收起
  await clickChip(pageM, 'season', 'summer');
  await clickChip(pageM, 'time', 'night');
  const sSummerBefore = await waitScene('summer', 'night', 2, { gold: 2 });
  const storedBefore = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  await closeStage(pageM);
  await openStage(pageM);
  await waitFn(pageM, () => {
    const st = document.querySelector('.bloom-stage');
    return !!st && st.classList.contains('bloom-stage--motion');
  }, null, 5000, '15.6 重开花房（动效通道）');
  const sReopen = await waitScene('summer', 'night', 2, { gold: 2 });
  const pnReopen = await pageM.evaluate(testPanelSnap);
  const storedReopen = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  const rp = {};
  for (const c of (pnReopen ? pnReopen.chips : [])) rp[`${c.kind}/${c.val}`] = c.pressed;
  const reopenOk = !!(sSummerBefore && sReopen
    && storedBefore === '{"season":"summer","time":"night"}'
    && storedReopen === storedBefore
    && pnReopen && pnReopen.hasToggle && pnReopen.hasPanel
    && pnReopen.toggleCount === 1 && pnReopen.panelCount === 1
    && pnReopen.panelHidden === true && pnReopen.expanded === 'false'
    && rp['season/summer'] === 'true' && rp['season/auto'] === 'false'
    && rp['time/night'] === 'true' && rp['time/auto'] === 'false'
    && rp['visitor/none'] === 'true');
  await pageM.locator('[data-role="testSceneToggle"]').click({ timeout: 5000 });
  const reopenPanelOpen = await waitFn(pageM, () => {
    const p = document.querySelector('[data-role="testPanel"]');
    return !!p && p.hidden === false;
  }, null, 2500, '重开后展开场景测试面板');
  await clickChip(pageM, 'season', 'auto');
  await clickChip(pageM, 'time', 'auto');
  const sAfterAuto = await waitScene('winter', 'day', 5, { snow: 5 });
  const storedAfterAuto = await pageM.evaluate(() => localStorage.getItem('bloom_test_scene'));
  const pnAfterAuto = await pageM.evaluate(testPanelSnap);
  const ap = {};
  for (const c of (pnAfterAuto ? pnAfterAuto.chips : [])) ap[`${c.kind}/${c.val}`] = c.pressed;
  await pageM.waitForTimeout(360); // 与上一次单击拉开 >330ms，避免触发双击复位
  await pageM.locator('[data-role="testSceneToggle"]').click({ timeout: 5000 });
  const panelCollapsed = await waitFn(pageM, () => {
    const t = document.querySelector('[data-role="testSceneToggle"]');
    const p = document.querySelector('[data-role="testPanel"]');
    return !!t && t.getAttribute('aria-expanded') === 'false' && !!p && p.hidden === true;
  }, null, 2500, '再次点击场景测试收起面板');
  const hintsEnd = await hints(pageM);
  const toastEnd = await pageM.evaluate(() => !!document.querySelector('.toast--show'));
  check(
    '测试工具·关闭重开保持覆盖 + 全部恢复真实：关花房前选夏·夜晚（storage {"season":"summer","time":"night"}，2 金光）；重开花房仍为夏·夜晚且面板重新挂载（仅 1 份、默认收起、夏/夜晚 chip 仍按下、访客=无）；展开后点季节「真实」与时段「真实」→ 舞台回到替身真实冬·白天（5 雪）、storage 键移除（null）、季节/时段 auto 重新按下；再点顶栏按钮收起面板（aria-expanded=false/hidden=true）；全程无轻提示/无全局 toast',
    reopenOk && reopenPanelOpen && sAfterAuto && storedAfterAuto === null
      && pnAfterAuto && pnAfterAuto.panelHidden === false
      && ap['season/auto'] === 'true' && ap['season/summer'] === 'false'
      && ap['time/auto'] === 'true' && ap['time/night'] === 'false'
      && panelCollapsed
      && toastEnd === false && hintsEnd.length === 0,
    fmt({ reopenOk, reopenPanelOpen, sAfterAuto, storedAfterAuto, ap, panelCollapsed, hintsEnd, toastEnd })
  );

  // 测试工具·面板整块可拖（按钮+面板同步位移）+ 位置记忆 + 轻点仍开合 + 双击复位
  const dragBase = await pageM.evaluate(testPanelSnap);
  const dragPosBefore = await pageM.evaluate(() => localStorage.getItem('bloom_test_panel_pos'));
  await pageM.waitForTimeout(360); // 与上方收起单击拉开 >330ms，保证这是一次正常单击展开
  await pageM.locator('[data-role="testSceneToggle"]').click({ timeout: 5000 });
  const dragOpenOk = await waitFn(pageM, () => {
    const t = document.querySelector('[data-role="testSceneToggle"]');
    const p = document.querySelector('[data-role="testPanel"]');
    return !!t && !!p && t.getAttribute('aria-expanded') === 'true' && p.hidden === false;
  }, null, 2500, '拖动前展开场景测试面板');
  const dragOpenBefore = await pageM.evaluate(testPanelSnap);
  await pageM.waitForTimeout(360);
  const dragBy = { dx: -20, dy: 120 };
  const tc = dragOpenBefore
    ? { x: dragOpenBefore.toggleRect.left + dragOpenBefore.toggleRect.w / 2, y: dragOpenBefore.toggleRect.top + dragOpenBefore.toggleRect.h / 2 }
    : { x: 0, y: 0 };
  await pageM.mouse.move(tc.x, tc.y);
  await pageM.mouse.down();
  await pageM.mouse.move(tc.x + dragBy.dx, tc.y + dragBy.dy, { steps: 6 });
  const dragMid = await pageM.evaluate(() => {
    const t = document.querySelector('[data-role="testSceneToggle"]');
    const p = document.querySelector('[data-role="testPanel"]');
    return {
      toggleDragging: !!t && t.classList.contains('is-dragging'),
      panelDragging: !!p && p.classList.contains('is-dragging'),
    };
  });
  await pageM.mouse.up();
  await pageM.waitForTimeout(170);
  const dragAfter = await pageM.evaluate(testPanelSnap);
  const dragStored = await pageM.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('bloom_test_panel_pos') || 'null'); } catch (_e) { return null; }
  });
  const dragDelta = {
    toggleX: dragAfter && dragOpenBefore ? dragAfter.toggleRect.left - dragOpenBefore.toggleRect.left : 999,
    toggleY: dragAfter && dragOpenBefore ? dragAfter.toggleRect.top - dragOpenBefore.toggleRect.top : 999,
    panelX: dragAfter && dragOpenBefore ? dragAfter.panelRect.left - dragOpenBefore.panelRect.left : 999,
    panelY: dragAfter && dragOpenBefore ? dragAfter.panelRect.top - dragOpenBefore.panelRect.top : 999,
  };
  check(
    '测试工具·面板整块可拖（按钮+面板同步移动、位置记忆）：展开状态用鼠标按住「场景测试」按钮拖动（-20px, +120px）→ 拖动中 toggle/panel 均带 is-dragging、结束移除；按钮与面板 rect 同步等量位移（Δdx/Δdy 一致，差 ≤1px），整块仍在舞台 [4px] 内且宽度不溢出；bloom_test_panel_pos 记下 {dx,dy} 与位移一致；拖动不误触开合（aria-expanded 仍 true、面板保持展开）；自定义位置写内联 left/top 且面板 transform:none；默认基线无内联样式、无存储',
    dragPosBefore === null && dragBase && dragBase.expanded === 'false'
      && dragBase.toggleInlineLeft === '' && dragBase.toggleInlineTop === ''
      && dragBase.panelInlineLeft === '' && dragBase.panelInlineTop === '' && dragBase.panelInlineTransform === ''
      && dragOpenOk && dragOpenBefore && dragOpenBefore.panelHidden === false
      && dragMid.toggleDragging === true && dragMid.panelDragging === true
      && dragAfter && dragAfter.expanded === 'true' && dragAfter.panelHidden === false && dragAfter.panelVisible === true
      && dragStored && typeof dragStored.dx === 'number' && typeof dragStored.dy === 'number'
      && Math.abs(dragStored.dx - dragBy.dx) <= 1.6 && Math.abs(dragStored.dy - dragBy.dy) <= 1.6
      && Math.abs(dragDelta.toggleX - dragStored.dx) <= 1.2 && Math.abs(dragDelta.toggleY - dragStored.dy) <= 1.2
      && Math.abs(dragDelta.panelX - dragStored.dx) <= 1.2 && Math.abs(dragDelta.panelY - dragStored.dy) <= 1.2
      && Math.abs(dragDelta.toggleX - dragDelta.panelX) <= 1.2
      && Math.abs(dragDelta.toggleY - dragDelta.panelY) <= 1.2
      && dragAfter.toggleRect.left >= dragAfter.stageRect.left + 3.5
      && dragAfter.toggleRect.right <= dragAfter.stageRect.right + 0.5
      && dragAfter.toggleRect.top >= dragAfter.stageRect.top + 3.5
      && dragAfter.panelRect.left >= dragAfter.stageRect.left + 3.5
      && dragAfter.panelRect.right <= dragAfter.stageRect.right - 3.5
      && dragAfter.panelRect.bottom <= dragAfter.stageRect.bottom - 3.5
      && dragAfter.toggleInlineLeft !== '' && dragAfter.toggleInlineTop !== ''
      && dragAfter.panelInlineLeft !== '' && dragAfter.panelInlineTop !== ''
      && dragAfter.panelInlineTransform === 'none',
    fmt({ dragBy, dragMid, dragStored, dragDelta, before: dragOpenBefore && { t: dragOpenBefore.toggleRect, p: dragOpenBefore.panelRect, s: dragOpenBefore.stageRect }, after: dragAfter && { t: dragAfter.toggleRect, p: dragAfter.panelRect, e: dragAfter.expanded, h: dragAfter.panelHidden, il: dragAfter.toggleInlineLeft, it: dragAfter.toggleInlineTop, pl: dragAfter.panelInlineLeft, pt: dragAfter.panelInlineTop, tf: dragAfter.panelInlineTransform } })
  );

  // 收起再展开仍保持拖动后的位置
  await pageM.locator('[data-role="testSceneToggle"]').click({ timeout: 5000 });
  const dragCollapsed = await waitFn(pageM, () => {
    const t = document.querySelector('[data-role="testSceneToggle"]');
    const p = document.querySelector('[data-role="testPanel"]');
    return !!t && t.getAttribute('aria-expanded') === 'false' && !!p && p.hidden === true;
  }, null, 2500, '拖动后轻点收起面板');
  const dragCollapsedSnap = await pageM.evaluate(testPanelSnap);
  await pageM.waitForTimeout(360);
  await pageM.locator('[data-role="testSceneToggle"]').click({ timeout: 5000 });
  const dragReopenOk = await waitFn(pageM, () => {
    const t = document.querySelector('[data-role="testSceneToggle"]');
    const p = document.querySelector('[data-role="testPanel"]');
    return !!t && t.getAttribute('aria-expanded') === 'true' && !!p && p.hidden === false;
  }, null, 2500, '拖动后再次轻点展开面板');
  const dragReopen = await pageM.evaluate(testPanelSnap);
  const dragStored2 = await pageM.evaluate(() => localStorage.getItem('bloom_test_panel_pos'));
  check(
    '测试工具·面板位置记忆：拖动后轻点按钮仍正常收起/展开（位置不丢、存储不变），收起时按钮留在拖动位置；再次展开时面板与按钮仍按原位移同步呈现，仍在舞台内',
    dragCollapsed && dragCollapsedSnap && dragCollapsedSnap.expanded === 'false'
      && dragCollapsedSnap.panelHidden === true
      && Math.abs(dragCollapsedSnap.toggleRect.left - dragAfter.toggleRect.left) <= 1
      && Math.abs(dragCollapsedSnap.toggleRect.top - dragAfter.toggleRect.top) <= 1
      && dragReopenOk && dragReopen && dragReopen.panelHidden === false
      && Math.abs(dragReopen.toggleRect.left - dragAfter.toggleRect.left) <= 1
      && Math.abs(dragReopen.toggleRect.top - dragAfter.toggleRect.top) <= 1
      && Math.abs(dragReopen.panelRect.left - dragAfter.panelRect.left) <= 1
      && Math.abs(dragReopen.panelRect.top - dragAfter.panelRect.top) <= 1
      && dragReopen.panelRect.right <= dragReopen.stageRect.right - 3.5
      && dragStored2 === JSON.stringify(dragStored),
    fmt({ dragCollapsed, dragCollapsedSnap: dragCollapsedSnap && { e: dragCollapsedSnap.expanded, h: dragCollapsedSnap.panelHidden, t: dragCollapsedSnap.toggleRect }, dragReopenOk, reopen: dragReopen && { t: dragReopen.toggleRect, p: dragReopen.panelRect }, dragStored2 })
  );

  // 双击复位：回到默认位置、删除存储、开合状态保持不变（快速双击两次 click 不来回开合）
  await pageM.waitForTimeout(360);
  await pageM.locator('[data-role="testSceneToggle"]').dblclick({ timeout: 5000 });
  await pageM.waitForTimeout(80);
  const dblAfter = await pageM.evaluate(testPanelSnap);
  const dblStored = await pageM.evaluate(() => localStorage.getItem('bloom_test_panel_pos'));
  check(
    '测试工具·双击复位：展开状态下双击「场景测试」按钮 → 位置复位到默认（按钮与面板 rect 回到基线 ≤1px）、bloom_test_panel_pos 删除、内联 left/top/transform 清空（恢复默认样式）；开合状态保持展开（快速双击的两次 click 不来回开合、不产生重复切换），随后仍可正常单击收起',
    dblAfter && dblAfter.expanded === 'true' && dblAfter.panelHidden === false
      && dblStored === null
      && dblAfter.toggleInlineLeft === '' && dblAfter.toggleInlineTop === ''
      && dblAfter.panelInlineLeft === '' && dblAfter.panelInlineTop === '' && dblAfter.panelInlineTransform === ''
      && Math.abs(dblAfter.toggleRect.left - dragOpenBefore.toggleRect.left) <= 1
      && Math.abs(dblAfter.toggleRect.top - dragOpenBefore.toggleRect.top) <= 1
      && Math.abs(dblAfter.panelRect.left - dragOpenBefore.panelRect.left) <= 1
      && Math.abs(dblAfter.panelRect.top - dragOpenBefore.panelRect.top) <= 1
      && dblAfter.toggleOverlapClose === false && dblAfter.toggleOverlapReset === false,
    fmt({ dblAfter: dblAfter && { e: dblAfter.expanded, h: dblAfter.panelHidden, t: dblAfter.toggleRect, p: dblAfter.panelRect, il: dblAfter.toggleInlineLeft, pl: dblAfter.panelInlineLeft, lt: dblAfter.panelInlineTransform }, dblStored, base: { t: dragOpenBefore && dragOpenBefore.toggleRect, p: dragOpenBefore && dragOpenBefore.panelRect } })
  );
  await pageM.locator('[data-role="testSceneToggle"]').click({ timeout: 5000 });
  const dblThenCollapse = await waitFn(pageM, () => {
    const t = document.querySelector('[data-role="testSceneToggle"]');
    const p = document.querySelector('[data-role="testPanel"]');
    return !!t && t.getAttribute('aria-expanded') === 'false' && !!p && p.hidden === true;
  }, null, 2500, '复位后单击收起面板');
  check('测试工具·复位后单击仍开合：双击复位后等过点击抑制窗口再单击按钮，面板正常收起（aria-expanded=false/hidden=true）',
    dblThenCollapse === true, fmt({ dblThenCollapse }));
  await closeStage(pageM);

  /* ===================== D. 访客痕迹轮播 + 跨日/重播测试能力 ===================== */
  // D1. M 动效：服务端 visitor.warmth 有效 → 痕迹文案固定第一 + 最多 2 条照料（≤3），播完清空；不写 care_events
  const pageT = await h.newPage({ fxOff: false });
  await pageT.evaluate(() => {
    window.__bloomStub.state.nutrients = 10;
    window.__bloomStub.wallet = { water: 10, fertilizer: 10 };
  });
  const traceAt = await pageT.evaluate(() => Date.now() - 3600000);
  await pageT.evaluate((at) => {
    const S = window.__bloomStub;
    const now = Date.now();
    S.state.careEvents = [
      { actor: 'u-alpha', kind: 'water', at: now - 5 * 60000 },
      { actor: 'u-beta', kind: 'fertilizer', at: now - 3 * 3600000 },
      { actor: 'u-alpha', kind: 'water', at: now - 26 * 3600000 },
    ];
    S.visitor = {
      day: S.day, kind: 'sparrow', present: false,
      releasedBy: 'u-beta', releasedAt: new Date(at).toISOString(),
      warmth: { kind: 'sparrow', by: 'u-beta', at }, monthCount: 0,
    };
  }, traceAt);
  const traceLine = await pageT.evaluate(async (at) => {
    const v = await import('/js/bloom-visitor.js');
    return v.visitorTraceLine('sparrow', at);
  }, traceAt);
  await refreshBloom(pageT);
  await openStage(pageT);
  await waitFn(pageT, () => {
    const st = document.querySelector('.bloom-stage');
    return !!st && st.classList.contains('bloom-stage--motion');
  }, null, 5000, 'D1 花房打开');
  await pageT.evaluate(() => {
    const care = document.querySelector('.bloom-care');
    window.__traceCareLog = [];
    if (!care) return;
    const rec = () => {
      const x = care.querySelector('.bloom-care__text');
      const t = x ? x.textContent : '';
      const log = window.__traceCareLog;
      if (!log.length || log[log.length - 1] !== t) log.push(t);
    };
    rec();
    window.__traceCareObs = new MutationObserver(rec);
    window.__traceCareObs.observe(care, { childList: true, subtree: true, characterData: true });
  });
  const traceFirstOk = await waitCareText(pageT, traceLine, 3000);
  const traceCare1 = `${ALPHA} · 5 分钟前浇了水`;
  const traceCare2 = `${BETA} · 3 小时前施了肥`;
  const traceCareOld = `${ALPHA} · 昨天浇了水`;
  let traceDt = await advanceUntil(pageT, (t) => {
    const x = document.querySelector('.bloom-care .bloom-care__text');
    return !!x && x.textContent === t;
  }, traceCare1, 5200, 100);
  const traceRot1 = traceDt;
  traceDt = await advanceUntil(pageT, (t) => {
    const x = document.querySelector('.bloom-care .bloom-care__text');
    return !!x && x.textContent === t;
  }, traceCare2, 5200, 100);
  const traceRot2 = traceDt;
  const traceEnded = await advanceUntil(pageT, () => {
    const care = document.querySelector('.bloom-care');
    return !!care && !care.querySelector('.bloom-care__text');
  }, null, 5200, 100);
  await pageT.clock.runFor(5200);
  const traceEndSnap = await pageT.evaluate(sceneSnap);
  const traceLog = await pageT.evaluate(() => window.__traceCareLog.slice());
  const traceStubCare = await pageT.evaluate(() => ({
    len: window.__bloomStub.state.careEvents.length,
    calls: window.__bloomStub.calls.feed.length + '/' + window.__bloomStub.calls.visitorTestSet.length,
    warmth: JSON.parse(JSON.stringify(window.__bloomStub.visitor.warmth)),
  }));
  check(
    `访客痕迹轮播（M 动效）：服务端 visitor.warmth 有效时痕迹文案固定排第一（${traceLine}，含蓄留白不含人名/时间/放走字样），后跟最近 2 条照料（≤3 条、第 3 条旧事件不再播），播完清空且等待 5.2s 不复活；不写 care_events、不触发 RPC`,
    traceFirstOk && traceRot1 != null && traceRot2 != null && traceEnded != null
      && traceLog[0] === traceLine
      && traceLog.includes(traceCare1) && traceLog.includes(traceCare2)
      && !traceLog.includes(traceCareOld)
      && traceLog.filter((t) => t === traceLine).length === 1
      && traceEndSnap && traceEndSnap.care.text === '' && traceEndSnap.care.height === '16px'
      && traceStubCare.len === 3 && traceStubCare.calls === '0/0'
      && traceStubCare.warmth && traceStubCare.warmth.kind === 'sparrow'
      && traceLine.length > 0 && !/放走|E2E|Alpha|Beta|分钟|小时|昨天/.test(traceLine),
    fmt({ traceFirstOk, traceRot1, traceRot2, traceEnded, traceLog, care: traceEndSnap && traceEndSnap.care, traceStubCare })
  );

  // 重播轮播（test panel 轮播行）→ 清空后再次从痕迹文案开始，不写 care_events / 不发 RPC
  await pageT.locator('[data-role="testSceneToggle"]').click({ timeout: 5000 });
  const replayBtnOk = await waitFn(pageT, () => {
    const p = document.querySelector('[data-role="testPanel"]');
    const b = document.querySelector('[data-test-act="replayCare"]');
    return !!p && p.hidden === false && !!b && b.textContent === '重播轮播';
  }, null, 2500, '展开面板出现重播轮播按钮');
  await pageT.locator('[data-test-act="replayCare"]').click({ timeout: 5000 });
  const replayFirst = await waitCareText(pageT, traceLine, 2500);
  const replayState = await pageT.evaluate(() => ({
    len: window.__bloomStub.state.careEvents.length,
    calls: window.__bloomStub.calls.feed.length + '/' + window.__bloomStub.calls.visitorTestSet.length,
    text: (document.querySelector('.bloom-care .bloom-care__text') || {}).textContent || '',
  }));
  const replayRotOk = await advanceUntil(pageT, (t) => {
    const x = document.querySelector('.bloom-care .bloom-care__text');
    return !!x && x.textContent === t;
  }, traceCare1, 5200, 100);
  check(
    '重播轮播（测试环境）：轮播播完清空后点面板「重播轮播」→ 立即重新从痕迹文案开始并继续播第 2 条照料；只重播展示，不写 care_events、不触发 RPC',
    replayBtnOk && replayFirst && replayState.text === traceLine
      && replayState.len === 3 && replayState.calls === '0/0'
      && replayRotOk != null,
    fmt({ replayBtnOk, replayFirst, replayState, replayRotOk })
  );

  // 边界：releasedBy/releasedAt 有值但服务端 warmth=null → 不自行合成痕迹（放走者视角/超 24h）
  await closeStage(pageT);
  await pageT.evaluate((at) => {
    const S = window.__bloomStub;
    S.visitor = {
      day: S.day, kind: 'sparrow', present: false,
      releasedBy: 'u-beta', releasedAt: new Date(at).toISOString(),
      warmth: null, monthCount: 0,
    };
  }, traceAt);
  await refreshBloom(pageT);
  await openStage(pageT);
  await waitFn(pageT, () => {
    const st = document.querySelector('.bloom-stage');
    return !!st && st.classList.contains('bloom-stage--motion');
  }, null, 5000, 'D1b 花房打开');
  const noTraceFirst = await waitCareText(pageT, traceCare1, 3000);
  const noTraceSnap = await pageT.evaluate(sceneSnap);
  check(
    '访客痕迹边界（只读服务端 visitor.warmth，不读 releasedBy/releasedAt 自行判断）：warmth=null 时即使快照带另一伴 releasedBy/releasedAt 也不合成痕迹，轮播仍以最近一条照料开头；今日已放走寒雀仍保留空枝',
    noTraceFirst && noTraceSnap && noTraceSnap.care.text === traceCare1
      && noTraceSnap.eggs.branch === 1 && noTraceSnap.eggs.branchBare === true
      && noTraceSnap.eggs.branchSnowOpacity === '0'
      && noTraceSnap.warmth.count === 0,
    fmt({ noTraceFirst, care: noTraceSnap && noTraceSnap.care, eggs: noTraceSnap && noTraceSnap.eggs, warmth: noTraceSnap && noTraceSnap.warmth })
  );
  await closeStage(pageT);

  // B 降级：痕迹文案静态首条直接可见（不轮播、无署名）
  const pageTD = await h.newPage({ fxOff: true });
  await pageTD.evaluate(() => {
    window.__bloomStub.state.nutrients = 10;
    window.__bloomStub.wallet = { water: 10, fertilizer: 10 };
  });
  await pageTD.evaluate((at) => {
    const S = window.__bloomStub;
    const now = Date.now();
    S.state.careEvents = [
      { actor: 'u-alpha', kind: 'water', at: now - 5 * 60000 },
      { actor: 'u-beta', kind: 'fertilizer', at: now - 3 * 3600000 },
    ];
    S.visitor = {
      day: S.day, kind: 'firefly', present: false,
      releasedBy: 'u-beta', releasedAt: new Date(at).toISOString(),
      warmth: { kind: 'firefly', by: 'u-beta', at }, monthCount: 0,
    };
  }, traceAt);
  const traceLineFf = await pageTD.evaluate(async (at) => {
    const v = await import('/js/bloom-visitor.js');
    return v.visitorTraceLine('firefly', at);
  }, traceAt);
  await refreshBloom(pageTD);
  await openStage(pageTD);
  const degTraceFirst = await waitCareText(pageTD, traceLineFf, 3000);
  await pageTD.evaluate(() => {
    window.__degTraceSwitch = false;
    const care = document.querySelector('.bloom-care');
    if (!care) return;
    window.__degTraceObs = new MutationObserver(() => {
      if (care.classList.contains('is-switching')) window.__degTraceSwitch = true;
    });
    window.__degTraceObs.observe(care, { attributes: true, attributeFilter: ['class'] });
  });
  await pageTD.clock.runFor(4600);
  const degTraceSnap = await pageTD.evaluate(sceneSnap);
  const degTraceSwitch = await pageTD.evaluate(() => !!window.__degTraceSwitch);
  check(
    `访客痕迹轮播（B 降级）：静态首条直接显示痕迹文案「${traceLineFf}」（固定第一），不轮播（等待 4.6s 不动、无 is-switching、ticker 无过渡 0s）、无署名浮条；萤火虫余温节点照常显示`,
    degTraceFirst && degTraceSnap && degTraceSnap.care.text === traceLineFf
      && degTraceSwitch === false && degTraceSnap.care.switching === false
      && allZeroSec(degTraceSnap.care.transDur)
      && degTraceSnap.sig.show === false
      && degTraceSnap.warmth.count === 1 && degTraceSnap.warmth.kind === 'firefly'
      && degTraceSnap.eggs.total === 0,
    fmt({ degTraceFirst, care: degTraceSnap && degTraceSnap.care, sig: degTraceSnap && degTraceSnap.sig, warmth: degTraceSnap && degTraceSnap.warmth, degTraceSwitch })
  );
  await closeStage(pageTD);

  // D2. 跨日 chip / 60s 场景 tick 收空枝 / 重复点访客 chip 重播入场
  const pageD = await h.newPage({ fxOff: false });
  await pageD.clock.setFixedTime(new Date(2026, 11, 26, 14, 0, 0));
  await pageD.evaluate(() => {
    window.__bloomStub.state.nutrients = 10;
    window.__bloomStub.wallet = { water: 10, fertilizer: 10 };
  });
  await refreshBloom(pageD);
  await openStage(pageD);
  await waitFn(pageD, () => {
    const st = document.querySelector('.bloom-stage');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!st && st.classList.contains('bloom-stage--motion')
      && st.dataset.season === 'winter' && st.dataset.time === 'day'
      && !!d && d.env && d.env.season === 'winter' && d.env.time === 'day' && d.env.total === 5;
  }, null, 5000, 'D2 冬·白天花房打开');
  await pageD.locator('[data-role="testSceneToggle"]').click({ timeout: 5000 });
  const panelD = await pageD.evaluate(testPanelSnap);
  const dayChips = panelD ? panelD.dayChips : [];
  const actChips = panelD ? panelD.actChips : [];
  check(
    '测试工具·跨日与重播控件（面板契约）：新增「跨日」行 3 个 chip（今日/明日/后天，data-test-day 0/1/2，默认今日 aria-pressed=true）与「轮播」行「重播轮播」按钮（data-test-act=replayCare），不进入 [data-test-kind] 17-chip 契约；提示补充跨日与重播说明',
    panelD && panelD.panelHidden === false && panelD.chips.length === 17
      && JSON.stringify(dayChips.map((c) => [c.val, c.label, c.pressed]))
        === JSON.stringify([['0', '今日', 'true'], ['1', '明日', 'false'], ['2', '后天', 'false']])
      && JSON.stringify(actChips.map((c) => [c.act, c.label]))
        === JSON.stringify([['replayCare', '重播轮播']])
      && panelD.note.includes('跨日行模拟自然日（明日/后天看 00:00 收空枝）；重播轮播重播照料与访客痕迹；重复点访客 chip 重播入场'),
    fmt({ dayChips, actChips, note: panelD && panelD.note, chipsLen: panelD && panelD.chips.length })
  );

  // 重复点同一访客 chip（寒雀）：重建 DOM + 重播 2000ms 画外飞入（t=0.86≈1720ms 落枝一拍）
  await clickChip(pageD, 'visitor', 'sparrow');
  const spEntered = await advanceUntil(pageD, () => {
    const sp = document.querySelector('.bloom-egg--sparrow');
    const br = document.querySelector('.bloom-egg-prop--branch');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!sp && !!br && br.classList.contains('is-landing') && !br.classList.contains('is-bare')
      && !!(d && d.sparrow && d.sparrow.mode === 'idle' && d.sparrow.entering === true && d.sparrow.landing === true);
  }, null, 3200, 100);
  const spLandCleared = await advanceUntil(pageD, () => {
    const br = document.querySelector('.bloom-egg-prop--branch');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!br && !br.classList.contains('is-landing')
      && document.querySelectorAll('.bloom-float').length === 0
      && !!(d && d.sparrow && d.sparrow.landing === false && d.sparrow.entering === false);
  }, null, 3000, 100);
  await pageD.evaluate(() => { window.__oldSparrowNode = document.querySelector('.bloom-egg--sparrow'); });
  await clickChip(pageD, 'visitor', 'sparrow');
  const spReplayed = await advanceUntil(pageD, () => {
    const sp = document.querySelector('.bloom-egg--sparrow');
    const br = document.querySelector('.bloom-egg-prop--branch');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    return !!sp && sp !== window.__oldSparrowNode && !!br && br.classList.contains('is-landing')
      && !!(d && d.sparrow && d.sparrow.mode === 'idle' && d.sparrow.entering === true && d.sparrow.landing === true);
  }, null, 3200, 100);
  const spReplayInfo = await pageD.evaluate(() => {
    const S = window.__bloomStub;
    return {
      calls: S.calls.visitorTestSet.map((c) => c.kind),
      visitor: JSON.parse(JSON.stringify(S.visitor)),
      day: S.day,
    };
  });
  check(
    '重复点同一访客 chip：相同寒雀 chip 连点两次 → 每次都调用 bloom_visitor_test_set 并强制拆除旧节点重建（新 DOM 节点），枯枝重新播 2000ms 画外飞入并在 1720ms 落枝时加 .is-landing（entering=true/landing=true），约 2.4s 移除类、浮粒清空、入场结束',
    spEntered && spLandCleared && spReplayed
      && JSON.stringify(spReplayInfo.calls) === JSON.stringify(['sparrow', 'sparrow'])
      && spReplayInfo.visitor.present === true && spReplayInfo.visitor.kind === 'sparrow'
      && spReplayInfo.visitor.day === '2026-12-26',
    fmt({ spEntered, spLandCleared, spReplayed, spReplayInfo })
  );

  // 跨日 chip：明日 → 收访客/带雪枝；今日 → 移除覆盖恢复；后天 → 值；resetTestSceneOverride 清日覆盖
  await pageD.locator('[data-test-day="1"]').click({ timeout: 5000 });
  const tomorrowState = await waitFn(pageD, () => {
    const p = document.querySelector('[data-role="testPanel"]');
    const c0 = document.querySelector('[data-test-day="0"]');
    const c1 = document.querySelector('[data-test-day="1"]');
    return document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch').length === 0
      && !!p && p.hidden === false
      && !!c0 && c0.getAttribute('aria-pressed') === 'false'
      && !!c1 && c1.getAttribute('aria-pressed') === 'true'
      && localStorage.getItem('bloom_test_day') === '2026-12-27';
  }, null, 3000, 'D2 跨日到明日：访客与带雪枝收起、day chip 切换');
  const tomorrowStub = await pageD.evaluate(() => ({
    stored: localStorage.getItem('bloom_test_day'),
    scene: localStorage.getItem('bloom_test_scene'),
    visitor: JSON.parse(JSON.stringify(window.__bloomStub.visitor)),
  }));
  await pageD.locator('[data-test-day="0"]').click({ timeout: 5000 });
  const todayBack = await waitFn(pageD, () => {
    const sp = document.querySelector('.bloom-egg--sparrow');
    const br = document.querySelector('.bloom-egg-prop--branch');
    const c0 = document.querySelector('[data-test-day="0"]');
    return !!sp && !!br && !br.classList.contains('is-bare')
      && !!c0 && c0.getAttribute('aria-pressed') === 'true'
      && localStorage.getItem('bloom_test_day') === null;
  }, null, 3000, 'D2 跨回今日：访客与带雪枝按快照恢复');
  await pageD.locator('[data-test-day="2"]').click({ timeout: 5000 });
  const day2 = await pageD.evaluate(() => ({
    stored: localStorage.getItem('bloom_test_day'),
    pressed: (document.querySelector('[data-test-day="2"]') || {}).getAttribute('aria-pressed'),
    gone: document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch').length,
  }));
  await pageD.evaluate(async () => {
    const t = await import('/js/bloom-test-tools.js');
    t.resetTestSceneOverride();
  });
  const resetDay = await pageD.evaluate(() => ({
    day: localStorage.getItem('bloom_test_day'),
    scene: localStorage.getItem('bloom_test_scene'),
  }));
  await pageD.locator('[data-test-day="0"]').click({ timeout: 5000 });
  const todayBack2 = await waitFn(pageD, () => {
    const sp = document.querySelector('.bloom-egg--sparrow');
    const br = document.querySelector('.bloom-egg-prop--branch');
    return !!sp && !!br && !br.classList.contains('is-bare');
  }, null, 3000, 'D2 重置覆盖后回今日恢复');

  // 今日放走的寒雀空枝 → 写入次日覆盖（模拟 00:00）→ 等 60s 场景 tick 自动收枝 → 跨回今日恢复
  await clickChip(pageD, 'warmth', 'sparrow');
  const bareState = await waitFn(pageD, () => {
    const br = document.querySelector('.bloom-egg-prop--branch');
    const w = document.querySelector('.bloom-warmth--sparrow');
    return document.querySelectorAll('.bloom-egg--sparrow').length === 0
      && !!br && br.classList.contains('is-bare')
      && !!w;
  }, null, 3000, 'D2 寒雀空枝就位');
  await pageD.evaluate(() => { localStorage.setItem('bloom_test_day', '2026-12-27'); });
  await pageD.clock.runFor(61000);
  const tickCleared = await waitFn(pageD, () => document.querySelectorAll('.bloom-egg-prop--branch').length === 0, null, 2500, 'D2 场景 tick 跨日收空枝');
  const tickSnapClear = await pageD.evaluate(sceneSnap);
  await pageD.evaluate(() => { localStorage.removeItem('bloom_test_day'); });
  await pageD.clock.runFor(61000);
  const tickBack = await waitFn(pageD, () => {
    const br = document.querySelector('.bloom-egg-prop--branch');
    return !!br && br.classList.contains('is-bare');
  }, null, 2500, 'D2 场景 tick 跨回今日恢复空枝');
  const tickSnapBack = await pageD.evaluate(sceneSnap);
  await pageD.locator('[data-test-day="0"]').click({ timeout: 5000 });
  check(
    '跨日 chips 与 00:00 场景 tick：点「明日」写 bloom_test_day=2026-12-27（快照 present 保留）并即时收掉今日寒雀与带雪枝，点「今日」移除覆盖恢复；点「后天」写 2026-12-28；resetTestSceneOverride 同时清日/场景覆盖；今日放走的空枝在写入次日覆盖后由 60s 场景 tick（不点任何控件）自动收掉，跨回今日按快照恢复空枝',
    spEntered && spLandCleared && spReplayed && tomorrowState && todayBack
      && tomorrowStub.stored === '2026-12-27' && tomorrowStub.scene === null
      && tomorrowStub.visitor.present === true && tomorrowStub.visitor.kind === 'sparrow'
      && day2.stored === '2026-12-28' && day2.pressed === 'true' && day2.gone === 0
      && resetDay.day === null && resetDay.scene === null && todayBack2
      && bareState && tickCleared && tickSnapClear
      && tickSnapClear.eggs.branch === 0 && tickSnapClear.eggs.sparrow === 0
      && tickBack && tickSnapBack
      && tickSnapBack.eggs.branch === 1 && tickSnapBack.eggs.branchBare === true
      && tickSnapBack.eggs.sparrow === 0
      && tickSnapBack.warmth.count === 1,
    fmt({ tomorrowState, tomorrowStub, todayBack, day2, resetDay, todayBack2, bareState, tickCleared, clear: tickSnapClear && tickSnapClear.eggs, tickBack, back: tickSnapBack && { eggs: tickSnapBack.eggs, warmth: tickSnapBack.warmth.count } })
  );

  // 重复点同一访客 chip（萤火虫）：重建并重播绕花入场（entering 重新为 true）
  await clickChip(pageD, 'season', 'summer');
  await clickChip(pageD, 'time', 'night');
  const summerNightOk = await waitFn(pageD, () => {
    const st = document.querySelector('.bloom-stage');
    return !!st && st.dataset.season === 'summer' && st.dataset.time === 'night';
  }, null, 3000, 'D2 切夏·夜晚');
  await clickChip(pageD, 'visitor', 'firefly');
  const ffEnter1 = await waitFn(pageD, () => {
    const f = document.querySelector('.bloom-egg--firefly');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const fs = d && Array.isArray(d.fireflies) ? d.fireflies : [];
    return !!f && f.dataset.spot === 'visitor' && fs.length === 1
      && fs[0].role === 'visitor' && fs[0].entering === true
      && document.querySelectorAll('.bloom-ambient-firefly').length === 0;
  }, null, 3000, 'D2 置入萤火虫绕花入场');
  await pageD.clock.runFor(1900);
  const ffEnterDone = await waitFn(pageD, () => {
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const fs = d && Array.isArray(d.fireflies) ? d.fireflies : [];
    return fs.length === 1 && fs[0].role === 'visitor' && fs[0].entering === false;
  }, null, 2000, 'D2 萤火虫入场结束');
  await pageD.evaluate(() => { window.__oldFfNode = document.querySelector('.bloom-egg--firefly'); });
  await clickChip(pageD, 'visitor', 'firefly');
  const ffEnter2 = await waitFn(pageD, () => {
    const f = document.querySelector('.bloom-egg--firefly');
    const d = window.__bloomCanvasFx && window.__bloomCanvasFx.debug();
    const fs = d && Array.isArray(d.fireflies) ? d.fireflies : [];
    return !!f && f !== window.__oldFfNode && fs.length === 1
      && fs[0].role === 'visitor' && fs[0].entering === true;
  }, null, 3000, 'D2 重复点萤火虫 chip 重播入场');
  const ffRepeatInfo = await pageD.evaluate(() => ({
    calls: window.__bloomStub.calls.visitorTestSet.map((c) => c.kind),
    amb: document.querySelectorAll('.bloom-ambient-firefly').length,
  }));
  check(
    '重复点同一访客 chip（萤火虫）：夏·夜晚置入后绕花入场 1.2–1.6s 结束（entering=false）；再次点同一「萤火虫」chip → 重建新萤火虫节点并重播入场（entering 重新为 true），全程真实访客在场时氛围光点保持让位（0）',
    summerNightOk && ffEnter1 && ffEnterDone && ffEnter2
      && ffRepeatInfo.calls.slice(-2).join(',') === 'firefly,firefly'
      && ffRepeatInfo.amb === 0,
    fmt({ summerNightOk, ffEnter1, ffEnterDone, ffEnter2, ffRepeatInfo })
  );
  await closeStage(pageD);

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

console.log(`\n== 花房照料/降级时间桶/测试工具组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error('  - ' + f);
  process.exit(1);
}
