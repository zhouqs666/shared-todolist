#!/usr/bin/env node
/**
 * admin「使用分析」花房专属看板聚合回归（纯函数，不连库、不需要凭据，可进 PR 门禁）
 *
 * 被测文件：admin/src/lib/bloom-analytics.js
 * 覆盖：
 *   ① 花房互动点击 buildBloomClickSummary：
 *        · 固定四种行（star/butterfly/firefly/sparrow）+ 有数据的额外类型（warmth 仅在有记录时出现）
 *        · 按人（user_id）分列、合计、最近点击（时间 + 点击者）
 *        · 7 天 / 30 天 / 累计时间范围过滤正确
 *        · 忽略未知账号（如看板账号自己）、缺 type / 非法时间戳
 *   ② 花房来访统计 buildArrivalSummary：
 *        · 累计总数、按种类累计与最近来访、按月统计降序
 *        · 最近明细最多 30 条且按日期倒序
 *        · 忽略非法 kind / 缺 day 的行
 *
 * 用法：node scripts/test_bloom_analytics.mjs
 */
import {
  BLOOM_CLICK_RANGES,
  BLOOM_EGG_TYPES,
  BLOOM_VISITOR_KINDS,
  buildArrivalSummary,
  buildBloomClickSummary,
  clickRangeStart,
} from '../admin/src/lib/bloom-analytics.js';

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

const DAY = 24 * 3600 * 1000;
const NOW = Date.parse('2026-12-27T12:00:00Z');
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U_ADMIN = '33333333-3333-4333-8333-333333333333';
const iso = (msAgo) => new Date(NOW - msAgo).toISOString();

console.log('\n=== ① 花房互动点击聚合 ===');
check(
  '常量清单：4 种核心互动 + 3 种访客 + 3 档时间范围',
  JSON.stringify(BLOOM_EGG_TYPES.map((t) => t.type)) === JSON.stringify(['star', 'butterfly', 'firefly', 'sparrow'])
  && JSON.stringify(BLOOM_VISITOR_KINDS.map((k) => k.kind)) === JSON.stringify(['butterfly', 'firefly', 'sparrow'])
  && JSON.stringify(BLOOM_CLICK_RANGES.map((r) => r.key)) === JSON.stringify(['7d', '30d', 'all']),
);
check(
  '时间范围起点：7d/30d 以 now 为基准，all 无起点',
  clickRangeStart('7d', NOW) === NOW - 7 * DAY
  && clickRangeStart('30d', NOW) === NOW - 30 * DAY
  && clickRangeStart('all', NOW) === null
  && clickRangeStart('bogus', NOW) === null,
);

const clicks = [
  { user_id: U1, server_ts: iso(1 * DAY), props: { type: 'star' } },
  { user_id: U1, server_ts: iso(2 * DAY), props: { type: 'star' } },
  { user_id: U2, server_ts: iso(3 * DAY), props: { type: 'butterfly' } },
  { user_id: U2, server_ts: iso(10 * DAY), props: { type: 'firefly' } },
  { user_id: U1, server_ts: iso(40 * DAY), props: { type: 'sparrow' } },
  { user_id: U1, server_ts: iso(1 * DAY), props: { type: 'warmth' } },
  // 下列行应被忽略
  { user_id: U_ADMIN, server_ts: iso(1 * DAY), props: { type: 'star' } },
  { user_id: U1, server_ts: iso(1 * DAY), props: {} },
  { user_id: U1, server_ts: 'not-a-date', props: { type: 'star' } },
  null,
];

const s7 = buildBloomClickSummary(clicks, [U1, U2], '7d', NOW);
check(
  '近 7 天：固定 4 行 + 有记录的 warmth 行；忽略未知账号/缺类型/坏时间',
  s7.rows.length === 5
  && s7.rows.slice(0, 4).map((r) => r.type).join(',') === 'star,butterfly,firefly,sparrow'
  && s7.rows[4].type === 'warmth' && s7.rows[4].label === '余温（测试/历史）',
  JSON.stringify(s7.rows.map((r) => r.type)),
);
const s7Star = s7.rows.find((r) => r.type === 'star');
const s7Bfly = s7.rows.find((r) => r.type === 'butterfly');
const s7Firefly = s7.rows.find((r) => r.type === 'firefly');
const s7Sparrow = s7.rows.find((r) => r.type === 'sparrow');
const s7Warmth = s7.rows.find((r) => r.type === 'warmth');
check(
  '近 7 天按人计数与合计正确（星星 A=2/B=0、蝴蝶 A=0/B=1、萤火虫/寒雀 0、余温 A=1）',
  JSON.stringify(s7Star.counts) === JSON.stringify([2, 0]) && s7Star.total === 2
  && JSON.stringify(s7Bfly.counts) === JSON.stringify([0, 1]) && s7Bfly.total === 1
  && s7Firefly.total === 0 && JSON.stringify(s7Firefly.counts) === JSON.stringify([0, 0])
  && s7Sparrow.total === 0 && s7Warmth.total === 1 && s7Warmth.counts[0] === 1,
  JSON.stringify({ star: s7Star, bfly: s7Bfly, warmth: s7Warmth }),
);
check(
  '最近点击精确到人和时间（星星=A、蝴蝶=B、余温=A）',
  s7Star.last && s7Star.last.userId === U1 && s7Star.last.ts === NOW - 1 * DAY
  && s7Bfly.last && s7Bfly.last.userId === U2 && s7Bfly.last.ts === NOW - 3 * DAY
  && s7Warmth.last && s7Warmth.last.userId === U1,
  JSON.stringify({ star: s7Star.last, bfly: s7Bfly.last, warmth: s7Warmth.last }),
);
check('近 7 天总点击 = 4（不含被忽略行与范围外行）', s7.total === 4, String(s7.total));

const s30 = buildBloomClickSummary(clicks, [U1, U2], '30d', NOW);
check(
  '近 30 天：萤火虫出现且 B=1，寒雀（40 天前）仍为 0，总计 5',
  s30.rows.find((r) => r.type === 'firefly').total === 1
  && s30.rows.find((r) => r.type === 'firefly').counts[1] === 1
  && s30.rows.find((r) => r.type === 'sparrow').total === 0
  && s30.total === 5,
  JSON.stringify({ total: s30.total, rows: s30.rows }),
);

const sAll = buildBloomClickSummary(clicks, [U1, U2], 'all', NOW);
check(
  '累计：寒雀出现且 A=1；总点击 6；核心行仍为 4 + warmth = 5 行',
  sAll.rows.find((r) => r.type === 'sparrow').total === 1
  && sAll.rows.find((r) => r.type === 'sparrow').counts[0] === 1
  && sAll.rows.find((r) => r.type === 'sparrow').last.ts === NOW - 40 * DAY
  && sAll.total === 6
  && sAll.rows.length === 5,
  JSON.stringify({ total: sAll.total, sparrow: sAll.rows.find((r) => r.type === 'sparrow') }),
);

const sEmpty = buildBloomClickSummary([], [U1, U2], 'all', NOW);
check(
  '空数据：仍展示 4 种核心行（全 0、最近点击 null），不出现 warmth，总计 0',
  sEmpty.total === 0 && sEmpty.rows.length === 4
  && sEmpty.rows.every((r) => r.total === 0 && r.last === null && r.counts.every((c) => c === 0)),
  JSON.stringify(sEmpty),
);

console.log('\n=== ② 花房来访到达聚合 ===');
const arrivals = [
  { day: '2026-12-27', kind: 'firefly', arrived_at: '2026-12-27T09:00:00+00:00', month_key: '2026-12-01' },
  { day: '2026-12-26', kind: 'sparrow', arrived_at: '2026-12-26T08:00:00+00:00', month_key: '2026-12-01' },
  { day: '2026-12-25', kind: 'firefly', arrived_at: '2026-12-25T07:00:00+00:00', month_key: '2026-12-01' },
  { day: '2026-12-01', kind: 'butterfly', arrived_at: '2026-12-01T06:00:00+00:00', month_key: '2026-12-01' },
  { day: '2026-11-30', kind: 'butterfly', arrived_at: '2026-11-30T05:00:00+00:00', month_key: '2026-11-01' },
  { day: '2026-11-02', kind: 'sparrow', arrived_at: '2026-11-02T04:00:00+00:00', month_key: '2026-11-01' },
  // 非法行应被忽略
  { day: '2026-12-24', kind: 'cat', arrived_at: '2026-12-24T00:00:00+00:00', month_key: '2026-12-01' },
  { kind: 'firefly', arrived_at: '2026-12-24T00:00:00+00:00', month_key: '2026-12-01' },
  null,
];
const genKinds = ['butterfly', 'firefly', 'sparrow'];
for (let i = 0; i < 30; i++) {
  const d = new Date(Date.UTC(2026, 8, 1 + i)); // 2026-09-01 .. 2026-09-30
  const day = d.toISOString().slice(0, 10);
  const kind = genKinds[i % 3];
  arrivals.push({
    day,
    kind,
    arrived_at: `${day}T03:00:00+00:00`,
    month_key: '2026-09-01',
  });
}

const arr = buildArrivalSummary(arrivals);
check(
  '累计总计 36、按种类各 12（生成 30 + 12 月/11 月补齐）',
  arr.total === 36
  && arr.kindRows.map((k) => `${k.kind}:${k.total}`).join(',') === 'butterfly:12,firefly:12,sparrow:12',
  JSON.stringify(arr.kindRows),
);
check(
  '最近来访 = 2026-12-27 firefly；各类型最近日期正确',
  arr.last && arr.last.day === '2026-12-27' && arr.last.kind === 'firefly'
  && arr.kindRows.find((k) => k.kind === 'butterfly').last.day === '2026-12-01'
  && arr.kindRows.find((k) => k.kind === 'sparrow').last.day === '2026-12-26'
  && arr.kindRows.find((k) => k.kind === 'firefly').last.day === '2026-12-27',
  JSON.stringify({ last: arr.last, kinds: arr.kindRows.map((k) => [k.kind, k.last && k.last.day]) }),
);
check(
  '按月统计降序：2026-12（蝴蝶1/萤火虫2/寒雀1/合计4）、2026-11（1/0/1/2）、2026-09（10/10/10/30）',
  arr.months.length === 3
  && arr.months.map((m) => m.month).join(',') === '2026-12,2026-11,2026-09'
  && JSON.stringify(arr.months[0]) === JSON.stringify({
    month: '2026-12', counts: { butterfly: 1, firefly: 2, sparrow: 1 }, total: 4,
  })
  && JSON.stringify(arr.months[1]) === JSON.stringify({
    month: '2026-11', counts: { butterfly: 1, firefly: 0, sparrow: 1 }, total: 2,
  })
  && JSON.stringify(arr.months[2]) === JSON.stringify({
    month: '2026-09', counts: { butterfly: 10, firefly: 10, sparrow: 10 }, total: 30,
  }),
  JSON.stringify(arr.months),
);
check(
  '最近明细最多 30 条、按日期倒序（首条 2026-12-27、末条 2026-09-07，不含非法行）',
  arr.recent.length === 30
  && arr.recent[0].day === '2026-12-27'
  && arr.recent[29].day === '2026-09-07'
  && arr.recent.every((r, i) => i === 0 || arr.recent[i - 1].day > r.day)
  && arr.recent.every((r) => r.kind !== 'cat'),
  JSON.stringify({ len: arr.recent.length, first: arr.recent[0], last: arr.recent[29] }),
);
const arrEmpty = buildArrivalSummary([]);
check(
  '空数据：total=0、三类均 0/last=null、months/recent 为空',
  arrEmpty.total === 0 && arrEmpty.last === null && arrEmpty.months.length === 0 && arrEmpty.recent.length === 0
  && arrEmpty.kindRows.length === 3 && arrEmpty.kindRows.every((k) => k.total === 0 && k.last === null),
  JSON.stringify(arrEmpty),
);

console.log('\n===== 汇总 =====');
console.log(`通过 ${passed} / 失败 ${failed}`);
if (failed) {
  for (const f of failures) console.error(`  - ${f}`);
}
process.exit(failed ? 1 : 0);
