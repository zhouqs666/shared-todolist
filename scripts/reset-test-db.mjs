/**
 * 测试库归零（E2E 前置：保证每次从干净初态起跑）
 *
 * 为什么需要：
 *   1. 「测完清理」是假象 —— 测试调 deleteTodo() 走的是软删除（deleted_at 打时间戳），
 *      行永远留在表里。看似清干净，实际测试库越跑越脏。
 *   2. stickers 表对 sticker_key 有 UNIQUE 约束，解锁幂等。一旦 epic_1/legendary_1
 *      在测试库被解锁，之后再也无法验证「首次解锁」那条路径（开奖弹窗/庆祝动画/图鉴+1）
 *      —— 盲盒功能的核心卖点在测试环境里变得不可测。
 *
 * 安全设计（铁律一）：
 *   - 硬闸一：只认 app-e2e/.env.test 的测试库；URL 等于 .env 的生产库则拒绝执行
 *   - 硬闸二：先 SELECT 列出待删 id 清单并打印，再按**显式 id** 删除（不用 LIKE 一把梭）
 *   - 只删 web 通道的 E2E- 前缀待办（含回收站）与图鉴贴纸；发现非 E2E 待办只报告不删
 *   - **APP 通道（`E2E-APP-`）的数据一律不碰**：那个前缀也以 `E2E-` 开头，按前缀一刀切
 *     会删掉正在跑的 Appium 用例的夹具（2026-09-14 批次 C 发现两通道命名空间重叠）
 *
 * 用法：node scripts/reset-test-db.mjs [--dry-run]
 */

import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';

const DRY_RUN = process.argv.includes('--dry-run');
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));

function loadDotenv(p) {
  if (!fs.existsSync(p)) return {};
  const out = {};
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq < 0) continue;
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, eq).trim()] = v;
  }
  return out;
}

// 生产 URL：本地读 .env，CI 用环境变量注入（与 serve-test.mjs / check-test-env.mjs 同一条约定）。
// 拿不到就 fail-closed（下面的硬闸一），「必须证明隔离」这条没有放松。
const prodUrl = process.env.SUPABASE_URL || loadDotenv(path.join(ROOT, '.env')).SUPABASE_URL;
const testEnv = loadDotenv(path.join(ROOT, 'app-e2e', '.env.test'));
const testUrl = testEnv.E2E_SUPABASE_URL;
const testKey = testEnv.E2E_SUPABASE_SERVICE_ROLE_KEY;

// ===== 硬闸一：必须是隔离的测试库 =====
function abort(msg) {
  console.error('\n✗ 拒绝执行（铁律一）\n');
  console.error(`  ${msg}\n`);
  process.exit(1);
}
if (!testUrl || !testKey) abort('app-e2e/.env.test 缺少 E2E_SUPABASE_URL / E2E_SUPABASE_SERVICE_ROLE_KEY');
if (!prodUrl) abort('读不到 .env 的 SUPABASE_URL，无法确认隔离性（fail-closed）');
if (testUrl === prodUrl) abort(`测试库 URL 与生产库相同：${testUrl}`);

const sb = createClient(testUrl, testKey);
const E2E_PREFIX = 'E2E-';
// APP 通道（app-e2e / Appium）用 `E2E-APP-` 前缀。**它同样以 `E2E-` 开头**，
// 所以按 `E2E-` 过滤会连它一起删 —— 正在跑的 Appium 用例会因此丢夹具而失败
// （2026-09-14 批次 C 发现：两个通道的命名空间其实是重叠的）。
// 跨通道只读不删：这是铁律一「不要删不属于你的数据」在测试库内部的对应要求。
const APP_PREFIX = 'E2E-APP-';
const isWebE2E = (t) => Boolean(t.text) && t.text.startsWith(E2E_PREFIX) && !t.text.startsWith(APP_PREFIX);
const isAppE2E = (t) => Boolean(t.text) && t.text.startsWith(APP_PREFIX);

console.log('\n=== 测试库归零 ===');
console.log(`  目标库：${testUrl}`);
console.log(`  生产库：${prodUrl}  ← 绝不触碰`);
console.log(`  模式：${DRY_RUN ? 'DRY-RUN（只报告不删）' : '实际执行'}\n`);

// ===== 1. 收集待删对象（显式 id）=====
// 读阶段全部彼此独立：并发发出（测试库 RTT 高时 12 次串行要 ~10s，并发 ~1.8s），
// 错误判定与告警文案保持逐表原样（哪个表失败就报哪个表）。
//
// 表可能尚未在测试库建（迁移刚合入、还没应用的窗口期）：此时**跳过并警告**，
// 不能让"没有这张表"把整套 E2E 卡死 —— schema 漂移的判据是 check-test-schema.mjs
// （契约检查器，会把缺表判红），留言 E2E 自己也会因为功能不可用而红，两道闸都不缺。
const missingTable = (err) =>
  err.code === 'PGRST205' || err.code === '42P01' || /schema cache|does not exist/i.test(err.message || '');

/** 读一张表；表不存在（迁移未应用）→ 返回 null 并警告 */
async function readTable(table, select) {
  const { data, error } = await sb.from(table).select(select);
  if (error) {
    if (missingTable(error)) {
      console.log(`\n⚠️ ${table} 不在测试库（迁移未应用？）—— 本轮跳过对它的清理与校验；相关 E2E 断言本轮不可验证`);
      return null;
    }
    abort(`读取 ${table} 失败：${error.message}`);
  }
  return data || [];
}

/** 读 profiles 的成就相关列；列不存在（迁移未应用）→ 跳过归零并警告 */
async function readAchievementProfiles() {
  const { data, error } = await sb.from('profiles').select('id, total_open_count, equipped_title');
  if (error) {
    if (missingTable(error)) {
      console.log('\n⚠️ profiles 缺 total_open_count / equipped_title（成就迁移未应用？）—— 本轮跳过打开计数归零');
      return [];
    }
    abort(`读取 profiles 失败：${error.message}`);
  }
  return data || [];
}

// daily_notes（心里话）全清：阅后即焚数据在测试库纯属残留，且**残留会改变被测行为**——
// 2026-10-02 实证：库里多一条未读，「长按珍藏」就变成「下一条」翻页，珍藏仪式根本测不到。
//
// 待办留言（todo_comments）全清：与心里话同理 —— 残留会改变被测行为。
// 实证场景：库里已有留言 → 卡片上气泡已亮、未读圆点已消、留言板非空态，
// 于是「首次留言 / 未读提示 / 空态」这三条路径根本测不到（和贴纸一个道理）。
// 关联 comment_likes 由 comment_id 的 ON DELETE CASCADE 处理。
//
// 行为埋点事件（2026-12-07 阶段 0）：全清。
// 理由同贴纸/留言 —— 残留会让「这一轮跑出了哪些事件」的统计口径不可信，
// 而且事件表只增不删（铁律九的只增语义），不主动清就会无限堆积。
// 它只装埋点，不含任何用户内容，删掉没有信息损失。
//
// 成就（2026-12-14，F-21）：账本与高水位全清，profiles 打开计数归零。
// 理由：成就行是**只增**的，残留会让「首次解锁 / 首次全屏卡」永远测不到；
// total_open_count 又会在反复冷启动中越过 5/50 阈值，让「常来看看」的门槛不可验证。
// 只动测试库（本文件有铁律一硬闸），生产库的只增语义不受影响。
//
// 你们的花（2026-12-15，测试通道 3.10.13）：共享钱包 / 植株状态 / 花谱 / 入账账本归零。
// 理由与贴纸同理：入账账本按「每账号每天登录一次 / 每个待办入账一次」幂等，
// 残留会让「首次登录入账 / 取消再完成不重复 / 每日上限 3 个」测不出来；
// 花谱与植株残留会让「首次盛放 / 入谱 / 种子袋抽奖 / 留白卡轮换」不可测。
// 保留 bloom_species 目录（静态 30 行种子：现有 5 种 + migration-bloom-species-expand.sql 新增 25 种）。
// 2026-12-24 花房改版：bloom_state.care_events 归 []（不伪造照料历史）、bloom_gifts 全清
// （每日 1 朵 / 对方未拆不可叠送 / 花谱「X 送的」小标残留会让这些路径测不出来）。
// 2026-12-27 花房来访到达日志：bloom_visitor_arrivals 全清（按显式 day 删除；残留会让
// 花房来访统计的「累计/最近来访」口径不可信，也让 reset 后状态与日志不一致）。
const [
  rTodos, rStickers, rNotes,
  allCommentsRaw, allEventsRaw, allAchievementsRaw, allAchievementProgressRaw, achievementProfiles,
  bloomLedger, bloomBook, bloomState, bloomWallet, bloomGifts, bloomArrivals,
] = await Promise.all([
  sb.from('todos').select('id, text, deleted_at'),
  sb.from('stickers').select('id, sticker_key, unlocked_at'),
  sb.from('daily_notes').select('id, content, deleted_at'),
  readTable('todo_comments', 'id, todo_id, content, parent_id, deleted_at'),
  readTable('events', 'id, name, client_ts'),
  readTable('achievements', 'id, key'),
  readTable('achievement_progress', 'id, achievement_key'),
  readAchievementProfiles(),
  readTable('bloom_ledger', 'id, reason, day_key'),
  readTable('bloom_book', 'species, unlocked_at, first_bloom_at, last_bloom_at, bloom_count'),
  readTable('bloom_state', 'id, phase, species, nutrients, overflow, fed, care_events'),
  readTable('bloom_wallet', 'id, water, fertilizer'),
  readTable('bloom_gifts', 'id, species, sender_id, recipient_id, day_key, accepted_at'),
  readTable('bloom_visitor_arrivals', 'day, kind'),
]);

if (rTodos.error) abort(`读取 todos 失败：${rTodos.error.message}`);
if (rStickers.error) abort(`读取 stickers 失败：${rStickers.error.message}`);
if (rNotes.error) abort(`读取 daily_notes 失败：${rNotes.error.message}`);
const allTodos = rTodos.data;
const allStickers = rStickers.data;
const allNotes = rNotes.data;
const targets = allTodos.filter(isWebE2E);
const appData = allTodos.filter(isAppE2E);
const others = allTodos.filter((t) => !isWebE2E(t) && !isAppE2E(t));
const allComments = allCommentsRaw || [];
const allEvents = allEventsRaw || [];
const allAchievements = allAchievementsRaw || [];
const allAchievementProgress = allAchievementProgressRaw || [];
const needsProfileReset = achievementProfiles.some(
  (p) => (p.total_open_count || 0) > 0 || Boolean(p.equipped_title)
);
const bloomTablesPresent = bloomLedger !== null && bloomBook !== null && bloomState !== null && bloomWallet !== null;
const bloomLedgerRows = bloomLedger || [];
const bloomBookRows = bloomBook || [];
// 「初始玫瑰」懒建行：没有任何盛开历史（未入谱、0 次）。
// 每个 RPC 都会懒补建这一行（含页面仍开着时 Realtime 回声触发的刷新）——不能把它当残留，
// 否则归零「验证」会和仍连接的页面赛跑：删掉 → 页面立刻重插 → 误报仍有残留。
// （2026-12-24 起共享金点 book_seen_at 已移除，不再用它判断初始行。）
const bloomBookIsInitialRose = (b) => b.species === 'rose'
  && Number(b.bloom_count) === 0 && !b.first_bloom_at && !b.last_bloom_at;
const bloomBookToDelete = bloomBookRows.filter((b) => !bloomBookIsInitialRose(b));
const bloomCareEventsEmpty = (v) => Array.isArray(v) && v.length === 0;
const bloomStateBaseDefault = !!bloomState && bloomState.length === 1 && bloomState[0].id === 1
  && bloomState[0].phase === 'planted' && bloomState[0].species === 'rose'
  && Number(bloomState[0].nutrients) === 0 && Number(bloomState[0].overflow) === 0
  && bloomState[0].fed === false;
/* 旧 schema（未应用 2026-12-24 迁移）没有 care_events 列时按「已归零」处理，不阻断其余清理 */
const bloomStateDefault = bloomStateBaseDefault
  && (bloomState[0].care_events === undefined || bloomCareEventsEmpty(bloomState[0].care_events));
const bloomWalletDefault = !!bloomWallet && bloomWallet.length === 1 && bloomWallet[0].id === 1
  && Number(bloomWallet[0].water) === 0 && Number(bloomWallet[0].fertilizer) === 0;
const bloomGiftRows = bloomGifts || [];
const bloomGiftIds = bloomGiftRows.map((g) => g.id);
const bloomArrivalRows = bloomArrivals || [];
const bloomArrivalDays = bloomArrivalRows.map((a) => a.day);
const needsBloomReset = (bloomTablesPresent && (
  bloomLedgerRows.length > 0 || bloomBookToDelete.length > 0 || !bloomStateDefault || !bloomWalletDefault
  || bloomGiftRows.length > 0
)) || bloomArrivalRows.length > 0;

console.log(`待删待办：${targets.length} 条（web 通道，${E2E_PREFIX} 前缀且非 ${APP_PREFIX}）`);
targets.forEach((t) => console.log(`   ${t.deleted_at ? '[回收站]' : '[活跃  ]'} "${t.text}"  ${t.id}`));

console.log(`\n待删贴纸：${allStickers.length} 张（图鉴归零，让「首次解锁」路径重新可测）`);
allStickers.forEach((s) => console.log(`   ${s.sticker_key}  ${s.id}`));

console.log(`\n待删心里话：${allNotes.length} 条（daily_notes 全清，阅后即焚残留无保留价值）`);
allNotes.forEach((n) => console.log(`   ${n.deleted_at ? '[已焚]' : '[活跃]'} "${String(n.content).slice(0, 18)}"  ${n.id}`));

console.log(`\n待删留言：${allComments.length} 条（todo_comments 全清，残留会让"未读/空态"路径测不到）`);
allComments.forEach((c) =>
  console.log(`   ${c.deleted_at ? '[已删]' : '[活跃]'}${c.parent_id ? '[回复]' : '      '} "${String(c.content).slice(0, 18)}"  ${c.id}`)
);

console.log(`\n待删埋点事件：${allEvents.length} 条（events 全清，让本轮事件统计口径干净）`);
allEvents.forEach((ev) => console.log(`   ${ev.name}  ${ev.id}`));

console.log(`\n待删成就：${allAchievements.length} 条（账本全清，让「首次解锁」路径重新可测）`);
allAchievements.forEach((a) => console.log(`   ${a.key}  ${a.id}`));
console.log(`待删成就计数：${allAchievementProgress.length} 条（两人高水位全清）`);
allAchievementProgress.forEach((p) => console.log(`   ${p.achievement_key}  ${p.id}`));
if (needsProfileReset) {
  console.log(`\n打开计数归零：${achievementProfiles.length} 个测试账号（total_open_count / equipped_title）`);
}

if (needsBloomReset) {
  console.log(`\n待清零养花数据（你们的花）：入账账本 ${bloomLedgerRows.length} 条 / 花谱 ${bloomBookToDelete.length} 种需清（初始玫瑰保留） / 植株${bloomStateDefault ? '已是初态' : '需归位'} / 钱包${bloomWalletDefault ? '已是初态' : '需归零'} / 花礼 ${bloomGiftRows.length} 条 / 来访到达日志 ${bloomArrivalRows.length} 条`);
  bloomLedgerRows.forEach((r) => console.log(`   账本[${r.reason}] ${r.day_key}  ${r.id}`));
  bloomBookToDelete.forEach((b) => console.log(`   花谱 ${b.species}（盛开 ${b.bloom_count} 次）`));
  bloomGiftRows.forEach((g) => console.log(`   花礼 ${g.species}（${g.accepted_at ? '已收' : '未拆'}）  ${g.id}`));
  bloomArrivalRows.forEach((a) => console.log(`   来访日志 ${a.day}（${a.kind}）`));
}

if (appData.length) {
  console.log(`\nℹ️ APP 通道待办 ${appData.length} 条（${APP_PREFIX}）—— 不属于本通道，刻意不删：`);
  appData.forEach((t) => console.log(`   "${t.text}"  ${t.id}`));
}

if (others.length) {
  console.log(`\n⚠️ 非测试前缀待办 ${others.length} 条 —— 不在清理范围内，仅报告：`);
  others.forEach((t) => console.log(`   "${t.text}"  ${t.id}`));
}

if (!targets.length && !allStickers.length && !allNotes.length && !allComments.length && !allEvents.length
  && !allAchievements.length && !allAchievementProgress.length && !needsProfileReset && !needsBloomReset) {
  console.log('\n✅ 测试库已是干净初态，无需清理。\n');
  process.exit(0);
}

if (DRY_RUN) {
  console.log('\n（DRY-RUN 结束，未做任何删除）\n');
  process.exit(0);
}

// ===== 2. 按显式 id 删除 =====
// 彼此独立的分组并发执行（测试库 RTT 高时，串行 7+ 次删除会白白多花数秒）；
// 有父子级联关系的保持严格顺序：留言 → 待办、成就 → 成就计数。
// 每一条仍然只按**显式 id 列表**删（铁律一），日志在全部完成后按固定顺序输出。
const todoIds = targets.map((t) => t.id);
const stickerIds = allStickers.map((s) => s.id);
const noteIds = allNotes.map((n) => n.id);
const commentIds = allComments.map((c) => c.id);
const eventIds = allEvents.map((e) => e.id);

const deleteLogs = await Promise.all([
  (async () => {
    if (!stickerIds.length) return [];
    const { error } = await sb.from('stickers').delete().in('id', stickerIds);
    if (error) abort(`删除贴纸失败：${error.message}`);
    return [`\n✓ 已删除贴纸 ${stickerIds.length} 张`];
  })(),
  (async () => {
    if (!noteIds.length) return [];
    const { error } = await sb.from('daily_notes').delete().in('id', noteIds);
    if (error) abort(`删除心里话失败：${error.message}`);
    return [`✓ 已删除心里话 ${noteIds.length} 条`];
  })(),
  (async () => {
    const out = [];
    if (commentIds.length) {
      // 关联 comment_likes 由 comment_id 的 ON DELETE CASCADE 处理
      const { data: deleted, error } = await sb.from('todo_comments').delete().in('id', commentIds).select('id');
      if (error) abort(`删除留言失败：${error.message}`);
      out.push(`✓ 已删除留言 ${deleted.length} 条`);
    }
    if (todoIds.length) {
      // 关联 reactions 由 ON DELETE CASCADE 处理
      const { data: deleted, error } = await sb.from('todos').delete().in('id', todoIds).select('id');
      if (error) abort(`删除待办失败：${error.message}`);
      out.push(`✓ 已删除待办 ${deleted.length} 条`);
    }
    return out;
  })(),
  (async () => {
    if (!eventIds.length) return [];
    // events 表只给 service_role 读，删除同样走 service_role（显式 id，不按谓词一把梭）
    const { data: deleted, error } = await sb.from('events').delete().in('id', eventIds).select('id');
    if (error) abort(`删除埋点事件失败：${error.message}`);
    return [`✓ 已删除埋点事件 ${deleted.length} 条`];
  })(),
  (async () => {
    const out = [];
    if (allAchievements.length) {
      const { data: deleted, error } = await sb.from('achievements').delete().in('id', allAchievements.map((a) => a.id)).select('id');
      if (error) abort(`删除成就失败：${error.message}`);
      out.push(`✓ 已删除成就 ${deleted.length} 条`);
    }
    if (allAchievementProgress.length) {
      const { data: deleted, error } = await sb.from('achievement_progress').delete().in('id', allAchievementProgress.map((p) => p.id)).select('id');
      if (error) abort(`删除成就计数失败：${error.message}`);
      out.push(`✓ 已删除成就计数 ${deleted.length} 条`);
    }
    return out;
  })(),
  (async () => {
    if (!needsProfileReset) return [];
    // 刻意打破"只增不减"：这是测试库的初始态重置，不是业务回退
    const { error } = await sb.from('profiles').update({ total_open_count: 0, equipped_title: null }).not('id', 'is', null);
    if (error) abort(`归零打开计数失败：${error.message}`);
    return ['✓ 打开计数已归零（total_open_count / equipped_title）'];
  })(),
  (async () => {
    if (!needsBloomReset) return [];
    // 六张表各自独立：账本按 id、花礼按 id、来访日志按 day、花谱按 species、植株/钱包按 id=1 upsert，互不依赖
    const [rLedger, rGift, rBook, rState, rWallet, rArrival] = await Promise.all([
      bloomLedgerRows.length
        ? sb.from('bloom_ledger').delete().in('id', bloomLedgerRows.map((r) => r.id)).select('id')
        : Promise.resolve(null),
      bloomGiftIds.length
        ? sb.from('bloom_gifts').delete().in('id', bloomGiftIds).select('id')
        : Promise.resolve(null),
      bloomBookToDelete.length
        ? sb.from('bloom_book').delete().in('species', bloomBookToDelete.map((b) => b.species)).select('species')
        : Promise.resolve(null),
      !bloomStateDefault
        ? sb.from('bloom_state').upsert(
          { id: 1, phase: 'planted', species: 'rose', nutrients: 0, overflow: 0, fed: false, care_events: [] },
          { onConflict: 'id' }
        )
        : Promise.resolve(null),
      (!bloomWalletDefault || bloomBookToDelete.length)
        ? sb.from('bloom_wallet').upsert(
          { id: 1, water: 0, fertilizer: 0 },
          { onConflict: 'id' }
        )
        : Promise.resolve(null),
      bloomArrivalDays.length
        ? sb.from('bloom_visitor_arrivals').delete().in('day', bloomArrivalDays).select('day')
        : Promise.resolve(null),
    ]);
    // 按原顺序逐项报错/记日志（错误文案保持与串行版一致）
    const out = [];
    if (rLedger) {
      if (rLedger.error) abort(`清空养花入账账本失败：${rLedger.error.message}`);
      out.push(`✓ 已清空养花入账账本 ${rLedger.data.length} 条`);
    }
    if (rGift) {
      if (rGift.error) abort(`清空养花花礼失败：${rGift.error.message}`);
      out.push(`✓ 已清空养花花礼 ${rGift.data.length} 条`);
    }
    if (rBook) {
      if (rBook.error) abort(`清空养花花谱失败：${rBook.error.message}`);
      out.push(`✓ 已清空花谱 ${rBook.data.length} 种（初始玫瑰行保留；缺失时下次读取懒重建）`);
    }
    if (rState) {
      if (rState.error) abort(`归位养花植株状态失败：${rState.error.message}`);
      out.push('✓ 养花植株状态已归位（planted / rose / nutrients=0 / overflow=0 / fed=false / care_events=[]）');
    }
    if (rWallet) {
      if (rWallet.error) abort(`归零养花钱包失败：${rWallet.error.message}`);
      out.push('✓ 养花钱包已归零（water=0 / fertilizer=0）');
    }
    if (rArrival) {
      if (rArrival.error) abort(`清空花房来访到达日志失败：${rArrival.error.message}`);
      out.push(`✓ 已清空花房来访到达日志 ${rArrival.data.length} 条`);
    }
    return out;
  })(),
]);
for (const line of deleteLogs.flat()) console.log(line);

// ===== 3. 验证 =====
// 验证读取同样彼此独立 → 并发一次取齐（结果字段与逐条 await 完全一致）
const [
  vTodos, vStickers, vNotes,
  vComments, vEvents, vAchievements, vAchievementProgress,
  vBloomLedger, vBloomBook, vBloomState, vBloomWallet, vBloomGifts, vBloomArrivals,
] = await Promise.all([
  sb.from('todos').select('id, text'),
  sb.from('stickers').select('id'),
  sb.from('daily_notes').select('id'),
  readTable('todo_comments', 'id'),
  readTable('events', 'id'),
  readTable('achievements', 'id'),
  readTable('achievement_progress', 'id'),
  readTable('bloom_ledger', 'id'),
  readTable('bloom_book', 'species, unlocked_at, first_bloom_at, last_bloom_at, bloom_count'),
  readTable('bloom_state', 'id, phase, species, nutrients, overflow, fed, care_events'),
  readTable('bloom_wallet', 'id, water, fertilizer'),
  readTable('bloom_gifts', 'id'),
  readTable('bloom_visitor_arrivals', 'day'),
]);
const leftTodos = vTodos.data;
const leftStickers = vStickers.data;
const leftNotes = vNotes.data;
const leftComments = vComments || [];
const leftEvents = vEvents || [];
const leftAchievements = vAchievements || [];
const leftAchievementProgress = vAchievementProgress || [];
const leftBloomLedger = vBloomLedger || [];
const leftBloomBook = vBloomBook || [];
const leftBloomState = vBloomState;
const leftBloomWallet = vBloomWallet;
const leftBloomGifts = vBloomGifts || [];
const leftBloomArrivals = vBloomArrivals || [];
const bloomMissingNow = leftBloomState === null || leftBloomWallet === null;
const leftBloomBookClean = leftBloomBook.length === 0 || (
  leftBloomBook.length === 1 && leftBloomBook[0].species === 'rose'
  && Number(leftBloomBook[0].bloom_count) === 0
  && !leftBloomBook[0].first_bloom_at && !leftBloomBook[0].last_bloom_at
  && leftBloomWallet && leftBloomWallet.length === 1
);
const leftBloomStateClean = leftBloomState && leftBloomState.length === 1 && leftBloomState[0].id === 1
  && leftBloomState[0].phase === 'planted' && leftBloomState[0].species === 'rose'
  && Number(leftBloomState[0].nutrients) === 0 && Number(leftBloomState[0].overflow) === 0
  && leftBloomState[0].fed === false
  && (leftBloomState[0].care_events === undefined
    || (Array.isArray(leftBloomState[0].care_events) && leftBloomState[0].care_events.length === 0));
const leftBloomClean = bloomMissingNow || (
  leftBloomLedger.length === 0 && leftBloomBookClean && leftBloomStateClean
  && leftBloomGifts.length === 0 && leftBloomArrivals.length === 0
  && leftBloomWallet.length === 1 && leftBloomWallet[0].id === 1
  && Number(leftBloomWallet[0].water) === 0 && Number(leftBloomWallet[0].fertilizer) === 0
);
const leftE2E = leftTodos.filter(isWebE2E);
const leftApp = leftTodos.filter(isAppE2E);

console.log('\n--- 验证 ---');
console.log(`  剩余 web 通道待办：${leftE2E.length} 条`);
console.log(`  剩余贴纸：${leftStickers.length} 张`);
console.log(`  剩余心里话：${leftNotes.length} 条`);
console.log(`  剩余留言：${leftComments.length} 条`);
console.log(`  剩余埋点事件：${leftEvents.length} 条`);
console.log(`  剩余成就：${leftAchievements.length} 条 / 计数 ${leftAchievementProgress.length} 条`);
console.log(`  剩余养花：入账 ${leftBloomLedger.length} 条 / 花礼 ${leftBloomGifts.length} 条 / 到达日志 ${leftBloomArrivals.length} 条 / 花谱 ${leftBloomBook.length} 种 / 植株 ${leftBloomState && leftBloomState[0] ? `${leftBloomState[0].phase}·${leftBloomState[0].species}·养分${leftBloomState[0].nutrients}·照料${Array.isArray(leftBloomState[0].care_events) ? leftBloomState[0].care_events.length : '—'}` : '—'} / 钱包 ${leftBloomWallet && leftBloomWallet[0] ? `水${leftBloomWallet[0].water}·肥${leftBloomWallet[0].fertilizer}` : '—'}`);
console.log(`  剩余 APP 通道待办：${leftApp.length} 条（不属于本通道，未动）`);
console.log(`  剩余其它待办：${leftTodos.length - leftE2E.length - leftApp.length} 条（非测试数据，未动）`);

if (leftE2E.length === 0 && leftStickers.length === 0 && leftNotes.length === 0 && leftComments.length === 0 && leftEvents.length === 0
  && leftAchievements.length === 0 && leftAchievementProgress.length === 0 && leftBloomClean) {
  console.log('\n✅ 测试库已归零\n');
} else {
  console.log('\n⚠️ 仍有残留，请检查\n');
  process.exit(1);
}
