#!/usr/bin/env node
/**
 * 成就判定引擎回归（F-21，**零凭据、零 DOM、零网络**，进 CI 的 Node 回归）
 *
 * 为什么值得单独钉：成就的错法几乎都不是报错，而是
 *   · 时区写错 → 23:59 完成被算到第二天（清道夫永远差一条）
 *   · 回填写宽 → 上线第一天 9 条成就同时点亮，"惊喜"一次性透支
 *   · 回填写窄 → 「第一件事」对新用户永远拿不到
 *   · 合体写成合计 → "一个人做了 100 条"也合体，违背"各自独立满足"
 *   · 人称没按视角 → 对方看到"你完成了…"，把 ta 的功劳写成自己的
 * 这些在浏览器里都只是"文案有点怪"，没有断言就永远发现不了。
 *
 * 运行：node scripts/test_achievement_rules.mjs
 */

import {
  ACHIEVEMENTS_START_AT,
  ACHIEVEMENT_KEYS,
  ONE_BY_ONE_STAGES,
  FREQUENT_VISIT_STAGES,
  judgeNightOwl,
  judgeEarlyBird,
  judgeFirstThing,
  judgeOneByOne,
  judgeFrequentVisit,
  judgeProcrastinator,
  judgeCleaner,
  judgeTelepathy,
  judgeHeartSync,
  judgeRememberForThem,
  judgeTenLetters,
  judgeNightOwlMerge,
  judgeOneByOneMerge,
  judgeProcrastinatorMerge,
  judgeMerges,
  resolvePerson,
  momentText,
  localDateKey,
  formatMonthDayTime,
  shanghaiParts,
  stageFor,
  evaluateAchievements,
  ACHIEVEMENTS,
  MORE_COMING_TEXT,
  TITLE_KEYS,
  FERTILIZER_KEYS,
  COMPLETION_TEXT_MAX,
  levelOf,
  titleOf,
  fertilizerCount,
  flowerOf,
  completionText,
} from '../public/js/achievement-rules.js';

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}
function eq(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(name, a === e, `期望 ${e}，实际 ${a}`);
}

const ME = '11111111-1111-4111-8111-111111111111';
const TA = '22222222-2222-4222-8222-222222222222';
const NOW = '2026-12-29T12:00:00+08:00';

let seq = 0;
/** 造一条待办：默认是 ME 在 start_at 之后创建、未完成、未删除 */
const todo = (over = {}) => ({
  id: over.id || `t-${++seq}`,
  text: over.text || `第 ${seq} 条`,
  createdBy: over.createdBy || ME,
  createdAt: over.createdAt || '2026-12-15T10:00:00+08:00',
  completedBy: over.completedBy || null,
  completedAt: over.completedAt || null,
  deletedAt: over.deletedAt || null,
});

/** 造 n 条已完成待办（默认 ME、12-17 完成） */
const completions = (n, over = {}) => Array.from({ length: n }, (_, i) => todo({
  completedBy: over.completedBy || ME,
  completedAt: over.completedAt
    ? new Date(Date.parse(over.completedAt) + i * 1000).toISOString()
    : `2026-12-17T10:${String(i % 60).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}+08:00`,
  createdAt: over.createdAt || '2026-12-15T10:00:00+08:00',
}));

console.log('\n== 0. 常量与时间工具（Asia/Shanghai）==');
eq('起算常量', ACHIEVEMENTS_START_AT, '2026-12-14T00:00:00.000+08:00');
eq('11 条 key', ACHIEVEMENT_KEYS.length, 11);
eq('23:59 本地仍是当天', localDateKey('2026-12-15T15:59:00Z'), '2026-12-15');
eq('16:00Z = 次日 00:00 本地', localDateKey('2026-12-15T16:00:00Z'), '2026-12-16');
eq('UTC 17:47 = 本地次日 01:47', formatMonthDayTime('2026-12-10T17:47:00Z'), '12-11 01:47');
eq('本地分钟数', shanghaiParts('2026-12-15T01:59:00+08:00').minutesOfDay, 119);
eq('阈值边界：等于即达成', stageFor(10, ONE_BY_ONE_STAGES), 1);
eq('阈值边界：差一条不达成', stageFor(9, ONE_BY_ONE_STAGES), 0);
eq('四档阈值', stageFor(1000, FREQUENT_VISIT_STAGES), 4);

console.log('\n== 1. 夜猫子（00:00–02:00，上线后）==');
const owl = judgeNightOwl([
  todo({ createdAt: '2026-12-15T01:59:00+08:00', createdBy: TA }),
], { now: NOW });
eq('01:59 计入', owl.achieved, true);
eq('解锁时刻', formatMonthDayTime(owl.at), '12-15 01:59');
eq('署名', owl.triggeredBy, TA);
eq('02:00 不计入', judgeNightOwl([todo({ createdAt: '2026-12-15T02:00:00+08:00' })], { now: NOW }).achieved, false);
eq('上线前的夜不计入（不回填）', judgeNightOwl([todo({ createdAt: '2026-12-13T01:00:00+08:00' })], { now: NOW }).achieved, false);
const owlMulti = judgeNightOwl([
  todo({ createdAt: '2026-12-15T01:30:00+08:00' }),
  todo({ createdAt: '2026-12-16T00:10:00+08:00' }),
], { now: NOW });
eq('同一人多晚只取最早', formatMonthDayTime(owlMulti.at), '12-15 01:30');

console.log('\n== 2. 早鸟（05:00–07:00）==');
eq('05:00 计入', judgeEarlyBird([todo({ createdAt: '2026-12-16T05:00:00+08:00' })], { now: NOW }).achieved, true);
eq('07:00 不计入', judgeEarlyBird([todo({ createdAt: '2026-12-16T07:00:00+08:00' })], { now: NOW }).achieved, false);
eq('04:59 不计入', judgeEarlyBird([todo({ createdAt: '2026-12-16T04:59:00+08:00' })], { now: NOW }).achieved, false);
eq('上线前清晨不计入', judgeEarlyBird([todo({ createdAt: '2026-12-10T06:00:00+08:00' })], { now: NOW }).achieved, false);
eq('清晨文案（视角=你）', momentText('early_bird', judgeEarlyBird([todo({ createdAt: '2026-12-16T06:12:00+08:00' })], { now: NOW }), { viewerId: ME }), '12-16 06:12，你在清晨加了一条');

console.log('\n== 3. 第一件事（允许回填）==');
const first = judgeFirstThing([
  todo({ text: '买牛奶', completedBy: TA, completedAt: '2026-11-20T09:00:00+08:00' }),
  todo({ text: '后来的', completedAt: '2026-12-18T09:00:00+08:00' }),
]);
eq('上线前完成的也算（回填）', first.achieved, true);
eq('取最早完成', first.meta.text, '买牛奶');
eq('署名 = 完成者', first.triggeredBy, TA);
eq('无主体文案不带人称', momentText('first_thing', first, { viewerId: ME }), '完成的第一条，是「买牛奶」');
eq('没有完成记录不解锁', judgeFirstThing([todo()]).achieved, false);

console.log('\n== 4. 一件一件（10/100/365，回填 + 高水位）==');
eq('9 条不解锁', judgeOneByOne(completions(9), { now: NOW }).stage, 0);
const obo10 = judgeOneByOne(completions(10), { now: NOW });
eq('10 条 = ★', obo10.stage, 1);
eq('对外数字', obo10.count, 10);
eq('100 条 = ★★', judgeOneByOne(completions(100), { now: NOW }).stage, 2);
eq('365 条 = ★★★', judgeOneByOne(completions(365), { now: NOW }).stage, 3);
eq('回填：上线前完成也计入', judgeOneByOne(completions(10, { completedAt: '2026-11-01T10:00:00+08:00' }), { now: NOW }).stage, 1);
eq('软删的不计入 live', judgeOneByOne([
  ...completions(9),
  todo({ completedAt: '2026-12-17T11:00:00+08:00', deletedAt: '2026-12-18T11:00:00+08:00' }),
], { now: NOW }).stage, 0);
eq('高水位：撤销后档位不回退', judgeOneByOne(completions(9), { now: NOW, progress: { one_by_one: 100 } }).stage, 2);

console.log('\n== 5. 常来看看（5/50/100/1000，合计）==');
eq('4 次不解锁', judgeFrequentVisit(4).stage, 0);
eq('5 次 = ★', judgeFrequentVisit(5).stage, 1);
eq('50 次 = ★★', judgeFrequentVisit(50).stage, 2);
eq('99 次仍 ★★', judgeFrequentVisit(99).stage, 2);
eq('100 次 = ★★★', judgeFrequentVisit(100).stage, 3);
eq('999 次仍 ★★★', judgeFrequentVisit(999).stage, 3);
eq('1000 次 = ★★★★', judgeFrequentVisit(1000).stage, 4);
eq('不对外显示数字', judgeFrequentVisit(50).count, null);

console.log('\n== 6. 拖延大师（上线后创建 + 满 14 天未完成）==');
const proc14 = judgeProcrastinator([todo({ createdAt: '2026-12-15T12:00:00+08:00' })], { now: NOW });
eq('整整 14 天解锁', proc14.achieved, true);
eq('天数', proc14.meta.days, 14);
eq('差 1 秒不解锁', judgeProcrastinator([todo({ createdAt: '2026-12-15T12:00:01+08:00' })], { now: NOW }).achieved, false);
eq('上线前创建的不算（老待办不计入）', judgeProcrastinator([todo({ createdAt: '2026-12-01T12:00:00+08:00' })], { now: NOW }).achieved, false);
eq('已完成的不算', judgeProcrastinator([todo({ createdAt: '2026-12-15T12:00:00+08:00', completedAt: '2026-12-16T12:00:00+08:00' })], { now: NOW }).achieved, false);
eq('已删除的不算', judgeProcrastinator([todo({ createdAt: '2026-12-15T12:00:00+08:00', deletedAt: '2026-12-16T12:00:00+08:00' })], { now: NOW }).achieved, false);
eq('不点名文案', momentText('procrastinator', proc14, { viewerId: ME }), '有一条从 12-15 放到今天，整 14 天没动');

console.log('\n== 7. 清道夫（按本地日期分组，10 条/天）==');
const cleaner10 = judgeCleaner(
  Array.from({ length: 10 }, (_, i) => todo({
    completedAt: `2026-12-15T${String(8 + i).padStart(2, '0')}:00:00+08:00`,
  })),
  { now: NOW }
);
eq('同一天 10 条解锁', cleaner10.achieved, true);
eq('日期键', cleaner10.meta.dateKey, '2026-12-15');
eq('9 条不解锁', judgeCleaner(
  Array.from({ length: 9 }, (_, i) => todo({ completedAt: `2026-12-15T${String(8 + i).padStart(2, '0')}:00:00+08:00` })),
  { now: NOW }
).achieved, false);
// 本地 23:59 完成 9 条 + 次日 00:00 完成 1 条 → 跨天，不能凑成 10
eq('跨本地日期不能凑数', judgeCleaner([
  ...Array.from({ length: 9 }, () => todo({ completedAt: '2026-12-15T23:59:00+08:00' })),
  todo({ completedAt: '2026-12-16T00:00:00+08:00' }),
], { now: NOW }).achieved, false);
// UTC 同一天但本地跨天：15:59Z = 23:59 本地，16:00Z = 次日 00:00
eq('UTC 日期相同但本地跨天也不凑数', judgeCleaner([
  ...Array.from({ length: 9 }, () => todo({ completedAt: '2026-12-15T15:59:00Z' })),
  todo({ completedAt: '2026-12-15T16:00:00Z' }),
], { now: NOW }).achieved, false);
eq('上线前完成不计入', judgeCleaner(
  Array.from({ length: 10 }, (_, i) => todo({ completedAt: `2026-12-13T${String(8 + i).padStart(2, '0')}:00:00+08:00` })),
  { now: NOW }
).achieved, false);

console.log('\n== 8. 神同步（2 分钟内各创建 1 条）==');
const tele = judgeTelepathy([
  todo({ createdBy: ME, createdAt: '2026-12-15T21:03:00+08:00' }),
  todo({ createdBy: TA, createdAt: '2026-12-15T21:05:00+08:00' }),
], { now: NOW });
eq('相差正好 2 分钟解锁', tele.achieved, true);
eq('解锁时刻 = 较晚那条', formatMonthDayTime(tele.at), '12-15 21:05');
eq('超过 2 分钟不解锁', judgeTelepathy([
  todo({ createdBy: ME, createdAt: '2026-12-15T21:03:00+08:00' }),
  todo({ createdBy: TA, createdAt: '2026-12-15T21:05:01+08:00' }),
], { now: NOW }).achieved, false);
eq('同一人两条不算', judgeTelepathy([
  todo({ createdBy: ME, createdAt: '2026-12-15T21:03:00+08:00' }),
  todo({ createdBy: ME, createdAt: '2026-12-15T21:04:00+08:00' }),
], { now: NOW }).achieved, false);
eq('上线前不算', judgeTelepathy([
  todo({ createdBy: ME, createdAt: '2026-12-13T21:03:00+08:00' }),
  todo({ createdBy: TA, createdAt: '2026-12-13T21:04:00+08:00' }),
], { now: NOW }).achieved, false);

console.log('\n== 9. 心有灵犀（同时在线，5 分钟闸）==');
const sess = (userId, startedAt, endedAt = null) => ({ userId, startedAt, endedAt });
eq('一方在线、另一方没上线 → 0', judgeHeartSync([
  sess(ME, '2026-12-16T10:00:00+08:00', '2026-12-16T10:30:00+08:00'),
], { now: NOW }).stage, 0);
eq('同时在线 1 次 = ★', judgeHeartSync([
  sess(ME, '2026-12-16T10:00:00+08:00', '2026-12-16T10:30:00+08:00'),
  sess(TA, '2026-12-16T10:00:00+08:00', '2026-12-16T10:01:00+08:00'),
], { now: NOW }).stage, 1);
eq('连续挂机 30 分钟只算 1 次', judgeHeartSync([
  sess(ME, '2026-12-16T10:00:00+08:00', '2026-12-16T10:30:00+08:00'),
  sess(TA, '2026-12-16T10:00:00+08:00', '2026-12-16T10:30:00+08:00'),
], { now: NOW }).meta.count, 1);
// 1 分钟内重连：被 5 分钟闸吸收
eq('1 分钟内重连不重复计', judgeHeartSync([
  sess(ME, '2026-12-16T10:00:00+08:00', '2026-12-16T10:40:00+08:00'),
  sess(TA, '2026-12-16T10:00:00+08:00', '2026-12-16T10:01:00+08:00'),
  sess(TA, '2026-12-16T10:02:00+08:00', '2026-12-16T10:03:00+08:00'),
], { now: NOW }).meta.count, 1);
// 4 分 59 秒 → 1 次；5 分整 → 2 次
eq('4:59 间隔仍算 1 次', judgeHeartSync([
  sess(ME, '2026-12-16T10:00:00+08:00', '2026-12-16T10:40:00+08:00'),
  sess(TA, '2026-12-16T10:00:00+08:00', '2026-12-16T10:01:00+08:00'),
  sess(TA, '2026-12-16T10:04:59+08:00', '2026-12-16T10:05:30+08:00'),
], { now: NOW }).meta.count, 1);
eq('5:00 间隔算 2 次', judgeHeartSync([
  sess(ME, '2026-12-16T10:00:00+08:00', '2026-12-16T10:40:00+08:00'),
  sess(TA, '2026-12-16T10:00:00+08:00', '2026-12-16T10:01:00+08:00'),
  sess(TA, '2026-12-16T10:05:00+08:00', '2026-12-16T10:05:30+08:00'),
], { now: NOW }).meta.count, 2);
eq('3 次 = ★★', judgeHeartSync([
  sess(ME, '2026-12-16T10:00:00+08:00', '2026-12-16T10:40:00+08:00'),
  sess(TA, '2026-12-16T10:00:00+08:00', '2026-12-16T10:01:00+08:00'),
  sess(TA, '2026-12-16T10:06:00+08:00', '2026-12-16T10:07:00+08:00'),
  sess(TA, '2026-12-16T10:12:00+08:00', '2026-12-16T10:13:00+08:00'),
], { now: NOW }).stage, 2);
eq('服务端水位吸收：lastCountedAt 之后 1 分钟不算', judgeHeartSync([
  sess(ME, '2026-12-16T10:00:00+08:00', '2026-12-16T10:40:00+08:00'),
  sess(TA, '2026-12-16T10:06:00+08:00', '2026-12-16T10:07:00+08:00'),
], { now: NOW, lastCountedAt: '2026-12-16T10:05:00+08:00' }).meta?.count || 0, 0);
eq('高水位：关 App 后历史次数不清零', judgeHeartSync([], { now: NOW, progress: { heart_sync: 3 } }).stage, 2);

console.log('\n== 10. 替 ta 记着（给对方设提醒 10 次）==');
const reminderEvents = (n, over = {}) => Array.from({ length: n }, (_, i) => ({
  userId: over.userId || ME,
  todoId: `r-${i}`,
  scope: over.scope || 'both',
  at: `2026-12-15T${String(8 + (i % 12)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00+08:00`,
}));
const remember10 = judgeRememberForThem(reminderEvents(10), { now: NOW, userIds: [ME, TA] });
eq('10 次解锁', remember10.achieved, true);
eq('署名 = 设置者', remember10.triggeredBy, ME);
eq('9 次不解锁', judgeRememberForThem(reminderEvents(9), { now: NOW }).achieved, false);
eq('同一待办重复设只计一次', judgeRememberForThem(
  Array.from({ length: 12 }, () => ({ userId: ME, todoId: 'same-todo', scope: 'partner', at: '2026-12-15T10:00:00+08:00' })),
  { now: NOW }
).achieved, false);
eq('scope=self 不算', judgeRememberForThem(reminderEvents(10, { scope: 'self' }), { now: NOW }).achieved, false);
eq('scope=partner 算', judgeRememberForThem(reminderEvents(10, { scope: 'partner' }), { now: NOW }).achieved, true);
eq('上线前设置不算', judgeRememberForThem(
  Array.from({ length: 10 }, (_, i) => ({ userId: ME, todoId: `old-${i}`, scope: 'both', at: '2026-12-13T10:00:00+08:00' })),
  { now: NOW }
).achieved, false);
eq('按设置者取最大：TA 达 10 次', judgeRememberForThem([
  ...reminderEvents(9),
  ...Array.from({ length: 10 }, (_, i) => ({ userId: TA, todoId: `ta-${i}`, scope: 'both', at: '2026-12-16T10:00:00+08:00' })),
], { now: NOW, userIds: [ME, TA] }).triggeredBy, TA);

console.log('\n== 11. 十封信（收到并读过 10 条）==');
const note = (over = {}) => ({
  id: over.id || `n-${++seq}`,
  authorId: over.authorId || TA,
  readBy: over.readBy === undefined ? ME : over.readBy,
  createdAt: over.createdAt || '2026-12-16T10:00:00+08:00',
  deletedAt: over.deletedAt || null,
});
const letters10 = judgeTenLetters(Array.from({ length: 10 }, () => note()), { now: NOW, userIds: [ME, TA] });
eq('10 条解锁', letters10.achieved, true);
eq('署名 = 收件人', letters10.triggeredBy, ME);
eq('9 条不解锁', judgeTenLetters(Array.from({ length: 9 }, () => note()), { now: NOW }).achieved, false);
eq('只写不读不算', judgeTenLetters(Array.from({ length: 10 }, () => note({ readBy: null })), { now: NOW }).achieved, false);
eq('已焚毁（软删）仍计入', judgeTenLetters(
  Array.from({ length: 10 }, () => note({ deletedAt: '2026-12-17T10:00:00+08:00' })),
  { now: NOW }
).achieved, true);
eq('自己写给自己不算', judgeTenLetters(Array.from({ length: 10 }, () => note({ authorId: ME })), { now: NOW }).achieved, false);
eq('上线前收到不算', judgeTenLetters(
  Array.from({ length: 10 }, () => note({ createdAt: '2026-12-10T10:00:00+08:00' })),
  { now: NOW }
).achieved, false);

console.log('\n== 12. 合体（两人各自独立满足）==');
const owlMerge = judgeNightOwlMerge([
  todo({ createdBy: ME, createdAt: '2026-12-15T01:00:00+08:00' }),
  todo({ createdBy: TA, createdAt: '2026-12-16T00:30:00+08:00' }),
], { now: NOW, userIds: [ME, TA] });
eq('夜猫子合体成立', owlMerge.merged, true);
eq('合体时刻取较晚', formatMonthDayTime(owlMerge.at), '12-16 00:30');
eq('只有一人熬夜 → 不合体', judgeNightOwlMerge([
  todo({ createdBy: ME, createdAt: '2026-12-15T01:00:00+08:00' }),
], { now: NOW, userIds: [ME, TA] }).merged, false);
eq('单人 100 条不合体', judgeOneByOneMerge(completions(100), { now: NOW, userIds: [ME, TA] }).merged, false);
const oboMerge = judgeOneByOneMerge([
  ...completions(50, { completedBy: ME, completedAt: '2026-12-17T10:00:00+08:00' }),
  ...completions(50, { completedBy: TA, completedAt: '2026-12-18T10:00:00+08:00' }),
], { now: NOW, userIds: [ME, TA] });
eq('两人各 50 条 → 合体', oboMerge.merged, true);
eq('合体用回填计数（上线前完成也算）', judgeOneByOneMerge([
  ...completions(50, { completedBy: ME, completedAt: '2026-11-17T10:00:00+08:00' }),
  ...completions(50, { completedBy: TA, completedAt: '2026-11-18T10:00:00+08:00' }),
], { now: NOW, userIds: [ME, TA] }).merged, true);
eq('一人 49 条 → 不合体', judgeOneByOneMerge([
  ...completions(50, { completedBy: ME }),
  ...completions(49, { completedBy: TA }),
], { now: NOW, userIds: [ME, TA] }).merged, false);
const procMerge = judgeProcrastinatorMerge([
  todo({ createdBy: ME, createdAt: '2026-12-15T12:00:00+08:00' }),
  todo({ createdBy: TA, createdAt: '2026-12-14T12:00:00+08:00' }),
], { now: NOW, userIds: [ME, TA] });
eq('两人各有一条 14 天未完成 → 合体', procMerge.merged, true);

const mainLocked = {
  night_owl: { achieved: false }, one_by_one: { achieved: false }, procrastinator: { achieved: false },
};
eq('主成就未解锁时合体不成立', judgeMerges([
  todo({ createdBy: ME, createdAt: '2026-12-15T01:00:00+08:00' }),
  todo({ createdBy: TA, createdAt: '2026-12-16T00:30:00+08:00' }),
], { now: NOW, userIds: [ME, TA] }, mainLocked).night_owl.merged, false);

console.log('\n== 13. 人称（按视角切换）==');
eq('单人：我看自己', resolvePerson('night_owl', ME, ME), 'you');
eq('单人：我看对方', resolvePerson('night_owl', TA, ME), 'partner');
eq('共同事件：永远你们', resolvePerson('cleaner', null, ME), 'group');
eq('无主体：拖延大师不点名', resolvePerson('procrastinator', ME, ME), 'none');
const owlResult = judgeNightOwl([todo({ createdAt: '2026-12-15T01:47:00+08:00', createdBy: TA })], { now: NOW });
const owlTextMe = momentText('night_owl', owlResult, { viewerId: ME });
const owlTextTa = momentText('night_owl', owlResult, { viewerId: TA });
eq('对方触发 → 我看到 ta', owlTextMe, '12-15 01:47，ta 在凌晨加了一条待办');
eq('自己触发 → 我看到你', owlTextTa, '12-15 01:47，你在凌晨加了一条待办');
check('两种视角只差人称词', owlTextMe.replace('ta ', '你') === owlTextTa, `${owlTextMe} / ${owlTextTa}`);
eq('共同文案用你们', momentText('cleaner', cleaner10, { viewerId: ME }), '12-15，你们一天完成了 10 条');
eq('心有灵犀用你们', momentText('heart_sync', judgeHeartSync([
  sess(ME, '2026-12-16T10:00:00+08:00', '2026-12-16T10:30:00+08:00'),
  sess(TA, '2026-12-16T10:00:00+08:00', '2026-12-16T10:30:00+08:00'),
], { now: NOW }), { viewerId: TA }), '12-16 10:00，你们同时在线');
check('拖延大师文案无你/ta', !/你|ta/.test(momentText('procrastinator', proc14, { viewerId: ME })), momentText('procrastinator', proc14, { viewerId: ME }));
eq('提醒：我是设置者', momentText('remember_for_them', remember10, { viewerId: ME }), '你为 ta 设过 10 次提醒');
eq('提醒：我是被提醒者', momentText('remember_for_them', remember10, { viewerId: TA }), 'ta 为你设过 10 次提醒');
eq('十封信：我是收件人', momentText('ten_letters', letters10, { viewerId: ME }), '你收到了第 10 封心里话');
eq('十封信：我是写信人', momentText('ten_letters', letters10, { viewerId: TA }), 'ta 收到了第 10 封');

console.log('\n== 14. 总入口 evaluateAchievements ==');
const empty = evaluateAchievements({ now: NOW });
eq('空数据：11 条都在', Object.keys(empty.achievements).length, 11);
eq('空数据：0 条解锁', empty.unlockedCount, 0);
eq('空数据：合体都不成立', Object.values(empty.merges).every((m) => !m.merged), true);
const allIn = evaluateAchievements({
  now: NOW,
  userIds: [ME, TA],
  totalOpenCount: 50,
  todos: [
    todo({ createdBy: ME, createdAt: '2026-12-15T01:00:00+08:00' }),
    todo({ createdBy: TA, createdAt: '2026-12-16T00:30:00+08:00' }),
    ...completions(10, { completedBy: ME, completedAt: '2026-12-17T10:00:00+08:00' }),
  ],
  notes: [],
  reminderSetEvents: reminderEvents(10),
  presenceSessions: [
    sess(ME, '2026-12-16T10:00:00+08:00', '2026-12-16T10:30:00+08:00'),
    sess(TA, '2026-12-16T10:00:00+08:00', '2026-12-16T10:30:00+08:00'),
  ],
});
// 夜猫子×2 / 第一件事 / 一件一件 / 常来看看 / 拖延大师（两条夜猫子待办已放满 14 天）/ 清道夫 / 心有灵犀 / 替 ta 记着
eq('多事件一起判：解锁条数', allIn.unlockedCount, 8);
eq('夜猫子合体随主成就', allIn.merges.night_owl.merged, true);
eq('一件一件档位', allIn.achievements.one_by_one.stage, 1);

console.log('\n== 15. 奖励：等级 / 称号 / 养花（S6）==');
// 等级只由已解锁数决定，6 级封顶；Lv.7 起才出灰字（本期 11 条不可达）
eq('0 条 = Lv.1', levelOf(0).level, 1);
eq('1 条仍是 Lv.1', levelOf(1).level, 1);
eq('2 条 = Lv.2（头像边框·樱）', [levelOf(2).level, levelOf(2).rewards.length], [2, 1]);
eq('3 条仍 Lv.2', levelOf(3).level, 2);
eq('4 条 = Lv.3（+ 添加按钮·暖光）', [levelOf(4).level, levelOf(4).rewards.length], [3, 2]);
eq('7 条 = Lv.4', levelOf(7).level, 4);
eq('9 条 = Lv.5', levelOf(9).level, 5);
eq('10 条 = Lv.6（称号金框）', [levelOf(10).level, levelOf(10).reward], [6, '称号金框']);
eq('11 条 = Lv.6 封顶', levelOf(11).level, 6);
eq('Lv.6 已获得 5 个装饰（Lv.1 无奖励）', levelOf(11).rewards.length, 5);
eq('Lv.1 没有任何装饰', levelOf(1).rewards.length, 0);
eq('Lv.6 之后不再提示下一级', [levelOf(11).nextAt, levelOf(11).remaining], [null, null]);
eq('差 1 条升 Lv.3', levelOf(3).remaining, 1);
eq('超出 11 条 = Lv.7 + 灰字', [levelOf(12).level, levelOf(12).moreComing], [7, true]);
eq('灰字文案', levelOf(12).moreText, MORE_COMING_TEXT);
eq('等级不降：负值/非法按 0', [levelOf(-3).level, levelOf('x').level], [1, 1]);

// 称号：直接取自成就名，11 条各一个（不另起名字）
eq('11 个称号', TITLE_KEYS.length, 11);
eq('称号 = 成就名', TITLE_KEYS.map((k) => titleOf(k)), ACHIEVEMENT_KEYS.map((k) => ACHIEVEMENTS.find((a) => a.key === k).name));
eq('示例：夜猫子', titleOf('night_owl'), '夜猫子');
eq('示例：替 ta 记着', titleOf('remember_for_them'), '替 ta 记着');
eq('未知 key 无称号', titleOf('nope'), '');

// 花肥：只有 8 条非里程碑成就产出（第一件事 / 一件一件 / 常来看看不产）
eq('花肥来源 8 条', FERTILIZER_KEYS.length, 8);
check('里程碑三条不产花肥', ['first_thing', 'one_by_one', 'frequent_visit']
  .every((k) => !FERTILIZER_KEYS.includes(k)));
eq('全解锁 = 8 份', fertilizerCount(ACHIEVEMENT_KEYS), 8);
eq('只有里程碑解锁 = 0 份', fertilizerCount(['first_thing', 'one_by_one', 'frequent_visit']), 0);
eq('只数花肥来源里的键', fertilizerCount(['night_owl', 'first_thing', 'ten_letters']), 2);
eq('items 形态同口径', fertilizerCount([
  { key: 'night_owl', achieved: true },
  { key: 'cleaner', achieved: false },
  { key: 'heart_sync', achieved: true },
]), 2);
eq('未知/空入参 = 0', [fertilizerCount(null), fertilizerCount([])], [0, 0]);

// 5 阶段：0–1 种子 / 2–3 芽 / 4–5 叶 / 6–7 花 / 8 盛放
eq('0 份 = 种子', [flowerOf(0).stage, flowerOf(0).stageName], [0, '种子']);
eq('1 份仍是种子', flowerOf(1).stage, 0);
eq('2 份 = 芽', [flowerOf(2).stage, flowerOf(2).stageName], [1, '芽']);
eq('3 份仍是芽', flowerOf(3).stage, 1);
eq('4 份 = 叶', [flowerOf(4).stage, flowerOf(4).stageName], [2, '叶']);
eq('6 份 = 花', [flowerOf(6).stage, flowerOf(6).stageName], [3, '花']);
eq('8 份 = 盛放', [flowerOf(8).stage, flowerOf(8).stageName, flowerOf(8).maxed], [4, '盛放', true]);
eq('超出上限不越阶', flowerOf(99).stage, 4);
eq('小字：还差 2 份', flowerOf(6).hint, '还差 2 份花肥');
eq('小字：盛放不提还差', /还差/.test(flowerOf(8).hint), false);
eq('小字：0 份还差 8', flowerOf(0).hint, '还差 8 份花肥');

// 完成待办庆祝文案：佩戴 → {称号, 完成了「正文」}；未佩戴 → null（保持原样）
eq('佩戴称号的文案', completionText('夜猫子', '买牛奶'), { strong: '夜猫子', text: '完成了「买牛奶」' });
eq('未佩戴 = null', completionText('', '买牛奶'), null);
eq('空称号/空白也不算佩戴', [completionText(null, 'x'), completionText('   ', 'x')], [null, null]);
const longText = '一'.repeat(40);
eq('超长正文截断', completionText('早鸟', longText).text, `完成了「${'一'.repeat(COMPLETION_TEXT_MAX)}…」`);
eq('恰好 20 字不截断', completionText('早鸟', '一'.repeat(20)).text, `完成了「${'一'.repeat(20)}」`);
eq('正文为空也成立', completionText('早鸟', '').text, '完成了「」');

console.log('\n== 16. 回填口径（S8 复核：只有两条用历史数据）==');
// 一条"上线前"的历史待办，把所有能想起来的口径都试一遍
const historical = [
  todo({ createdBy: ME, createdAt: '2026-11-20T01:30:00+08:00', completedAt: '2026-11-21T10:00:00+08:00', completedBy: ME }),
  todo({ createdBy: TA, createdAt: '2026-11-20T01:31:00+08:00' }),
  // 上线前已完成的 9 条（合计 10 条 = 一件一件的第一档）
  ...completions(9, { completedAt: '2026-11-21T10:00:00+08:00', createdAt: '2026-11-20T10:00:00+08:00' }),
];
const backfillOut = evaluateAchievements({
  now: NOW,
  userIds: [ME, TA],
  totalOpenCount: 3,
  todos: historical,
  notes: [],
  reminderSetEvents: 0,
  presenceSessions: [],
});
eq('历史数据只点亮两条', ACHIEVEMENT_KEYS.filter((k) => backfillOut.achievements[k].achieved),
  ['first_thing', 'one_by_one']);
eq('夜猫子不因历史凌晨解锁', backfillOut.achievements.night_owl.achieved, false);
eq('早鸟不因历史清晨解锁', backfillOut.achievements.early_bird.achieved, false);
eq('神同步不因历史两条同分钟解锁', backfillOut.achievements.telepathy.achieved, false);
eq('常来看看按真实计数（3 < 5）', backfillOut.achievements.frequent_visit.achieved, false);
eq('清道夫不因历史完成解锁', backfillOut.achievements.cleaner.achieved, false);
eq('合体不因历史数据成立', Object.values(backfillOut.merges).every((m) => !m.merged), true);
// 回填只应用最终档位：历史上已完成 365 条时直接 ★★★，不会先 1 再 2 再 3
const backfill365 = evaluateAchievements({
  now: NOW,
  userIds: [ME, TA],
  todos: completions(365, { completedAt: '2026-10-01T10:00:00+08:00' }),
});
eq('回填 365 条直接满档', backfill365.achievements.one_by_one.stage, 3);
eq('回填不返回任何中间档位', backfill365.achievements.one_by_one.stage, ONE_BY_ONE_STAGES.length);

console.log(`\n${fail ? '✗' : '✅'} 通过 ${pass} 项，失败 ${fail} 项\n`);
process.exit(fail ? 1 : 0);