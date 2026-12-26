#!/usr/bin/env node
/**
 * 你们的花 · 来访者玩法迁移回归（PGlite 真 Postgres，**不连库、不需要凭据**，可进 PR 门禁）
 *
 * 被测文件：supabase/migration-bloom-visitors.sql（以及仅测试库的 bloom_visitor_test_set 语义自检）
 *
 * 覆盖：
 *   ① 迁移幂等（连跑两遍不报错）与权限：anon 不可执行 bloom_get_state / bloom_visitor_plan /
 *      bloom_release_visitor，authenticated / service_role 可执行
 *   ② bloom_visitor_plan 纯函数：
 *        · 每日骰：同一天恒定、落在 [0,1)、不同日期不同；365 天均值接近 0.5
 *        · 概率：基础 0.35 / 照料每次 +0.02 最多 3 次 / 养分 floor(n/3)*0.01 最多 +0.10 → [0.35, 0.51]
 *        · 客人种类：春=蝴蝶、夏=夜萤火虫/日蝴蝶、秋=萤火虫、冬=寒雀；夜界 20:00 / 05:00
 *        · 月度保底：剩余天数恰好只够补满 10 位时必来（含边界日）；未到边界不强制
 *        · 月度封顶：count>=15 当月不再来；14 时可来且 nextCount=15
 *        · 整月模拟（2026 年 12 个月 × 最低档 35% / 最高档 51%）：每月落点必在 [10,15]
 *   ③ bloom_get_state：懒初始化 + 快照含 visitor（present/releasedAt/warmth/monthCount/day/kind）；
 *        今日已评估后再次读取不写库（updated_at 不变，不触发 Realtime 回声）；
 *        未到达日不落 visitor_day；到达判定与 plan 一致；跨月归零
 *   ④ bloom_release_visitor：首次放走 ok=true（写 released_by/at，快照 present=false）；
 *        他人再点 already_released 且 releasedBy=先放走的人；无访客 no_visitor；
 *        余温只在 24h 内、且对非放走者可见（放走者自己 warmth=null）；超 24h 消失；
 *        下一位客人到达时清空 released_*（替换余温）
 *
 * 用法：node scripts/test_bloom_visitor_migration.mjs
 * 退出码：0 = 全绿；1 = 有断言失败
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATION = readFileSync(join(ROOT, 'supabase', 'migration-bloom-visitors.sql'), 'utf8');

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
const near = (a, b, eps = 1e-9) => Math.abs(Number(a) - Number(b)) <= eps;

const UID_A = '11111111-1111-4111-8111-111111111111';
const UID_B = '22222222-2222-4222-8222-222222222222';

const db = new PGlite();
const q = async (sql, params) => {
  const r = await db.query(sql, params);
  return r.rows;
};
const one = async (sql, params) => (await q(sql, params))[0];

async function setUid(uid) {
  await q("SELECT set_config('test.uid', $1, false)", [uid || '']);
}

/* ───────────── 最小同形 schema（只造新迁移引用的对象）───────────── */
await db.exec(`
  CREATE ROLE anon;
  CREATE ROLE authenticated;
  CREATE ROLE service_role;

  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id UUID PRIMARY KEY);
  CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('test.uid', true), '')::UUID
  $$;

  CREATE TABLE bloom_species (
    species_key TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE bloom_wallet (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    water INT NOT NULL DEFAULT 0,
    fertilizer INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE bloom_state (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    phase TEXT NOT NULL DEFAULT 'planted',
    species TEXT NOT NULL DEFAULT 'rose',
    nutrients INT NOT NULL DEFAULT 0,
    overflow INT NOT NULL DEFAULT 0,
    fed BOOLEAN NOT NULL DEFAULT false,
    care_events JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE bloom_book (
    species TEXT PRIMARY KEY,
    unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    first_bloom_at TIMESTAMPTZ,
    last_bloom_at TIMESTAMPTZ,
    bloom_count INT NOT NULL DEFAULT 0
  );
  CREATE TABLE bloom_gifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_id UUID NOT NULL,
    recipient_id UUID NOT NULL,
    species TEXT NOT NULL,
    day_key DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    accepted_at TIMESTAMPTZ
  );

  INSERT INTO auth.users (id) VALUES ('${UID_A}'), ('${UID_B}');
  INSERT INTO bloom_species (species_key, display_name, sort_order) VALUES
    ('rose', '玫瑰', 1), ('tulip', '郁金香', 2);
  INSERT INTO bloom_wallet (id, water, fertilizer) VALUES (1, 10, 10);
  INSERT INTO bloom_state (id) VALUES (1);
  INSERT INTO bloom_book (species, unlocked_at) VALUES ('rose', now());
`);

console.log('\n=== ① 迁移幂等与权限 ===');
await db.exec(MIGRATION);
let secondRunErr = null;
try {
  await db.exec(MIGRATION);
} catch (e) {
  secondRunErr = String(e && e.message ? e.message : e);
}
check('迁移连续执行两遍不报错（幂等）', secondRunErr === null, secondRunErr || '');
const cols = (await q(`
  SELECT column_name FROM information_schema.columns
  WHERE table_name = 'bloom_state' AND column_name LIKE 'visitor_%'
`)).map((r) => r.column_name).sort();
check(
  'bloom_state 新增 7 个 visitor_* 列',
  JSON.stringify(cols) === JSON.stringify([
    'visitor_arrived_at', 'visitor_day', 'visitor_kind', 'visitor_month',
    'visitor_month_count', 'visitor_released_at', 'visitor_released_by',
  ]),
  JSON.stringify(cols),
);

const fnPriv = {};
for (const role of ['anon', 'authenticated', 'service_role']) {
  fnPriv[role] = {};
  for (const sig of [
    'bloom_get_state()',
    'bloom_visitor_plan(date,integer,integer,integer,integer,integer)',
    'bloom_release_visitor()',
  ]) {
    fnPriv[role][sig] = (await one(`SELECT has_function_privilege($1, $2, 'execute') AS ok`, [role, `public.${sig}`])).ok;
  }
}
check(
  'anon 三个函数全部不可执行（REVOKE PUBLIC, anon 生效）',
  Object.values(fnPriv.anon).every((v) => v === false),
  JSON.stringify(fnPriv.anon),
);
check(
  'authenticated 与 service_role 三个函数均可执行',
  Object.values(fnPriv.authenticated).every(Boolean) && Object.values(fnPriv.service_role).every(Boolean),
  JSON.stringify({ a: fnPriv.authenticated, s: fnPriv.service_role }),
);

/* ───────────── ② bloom_visitor_plan 纯函数 ───────────── */
console.log('\n=== ② bloom_visitor_plan：每日骰 / 概率 / 种类 / 保底封顶 ===');
const plan = async (day, hour, month, count, care, nut) => {
  const row = await one(
    'SELECT bloom_visitor_plan($1::date, $2::int, $3::int, $4::int, $5::int, $6::int) AS p',
    [day, hour, month, count, care, nut],
  );
  return row.p;
};

const r1 = await plan('2026-12-26', 12, 12, 0, 0, 0);
const r2 = await plan('2026-12-26', 23, 6, 4, 3, 30);
const r3 = await plan('2026-12-27', 12, 12, 0, 0, 0);
check('每日骰同一天恒定（与小时/月/计数/照料/养分入参无关）', near(r1.roll, r2.roll), `${r1.roll} vs ${r2.roll}`);
check('每日骰落在 [0,1) 且不同日期不同', r1.roll >= 0 && r1.roll < 1 && r3.roll !== r1.roll, `${r1.roll} / ${r3.roll}`);

let rollSum = 0;
let rollMin = 1;
let rollMax = 0;
const seenRolls = new Set();
for (let i = 0; i < 365; i++) {
  const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
  const p = await plan(d, 12, 6, 0, 0, 0);
  rollSum += p.roll;
  rollMin = Math.min(rollMin, p.roll);
  rollMax = Math.max(rollMax, p.roll);
  seenRolls.add(p.roll);
}
check(
  '365 天骰面：无重复、范围 [0,1)、均值≈0.5（±0.05）',
  seenRolls.size === 365 && rollMin >= 0 && rollMax < 1 && Math.abs(rollSum / 365 - 0.5) < 0.05,
  `mean=${rollSum / 365} min=${rollMin} max=${rollMax} unique=${seenRolls.size}`,
);

const probOf = async (care, nut) => (await plan('2026-06-15', 12, 6, 0, care, nut)).prob;
check('P 基础 35%（无照料、养分 0）', near(await probOf(0, 0), 0.35), String(await probOf(0, 0)));
check('P 照料 +2%/次，封顶 3 次（+6%）', near(await probOf(1, 0), 0.37) && near(await probOf(3, 0), 0.41) && near(await probOf(9, 0), 0.41));
check('P 成熟度 floor(养分/3)*1%（2 点 +0、3 点 +1%、29 点 +9%、30 点 +10%）',
  near(await probOf(0, 2), 0.35) && near(await probOf(0, 3), 0.36) && near(await probOf(0, 29), 0.44) && near(await probOf(0, 30), 0.45),
  JSON.stringify([await probOf(0, 2), await probOf(0, 3), await probOf(0, 29), await probOf(0, 30)]));
check('P 组合：2 次照料 + 18 养分 = 45%；3 次照料 + 30 养分 = 51%（上限）；越界入参被夹紧',
  near(await probOf(2, 18), 0.45) && near(await probOf(3, 30), 0.51)
  && near(await probOf(99, 99), 0.51) && near(await probOf(-5, -5), 0.35));

const kindOf = async (month, hour) => (await plan('2026-06-15', hour, month, 0, 0, 0)).kind;
check('种类·春(3–5 月)：白天蝴蝶、夜里还是蝴蝶',
  (await kindOf(3, 12)) === 'butterfly' && (await kindOf(4, 22)) === 'butterfly' && (await kindOf(5, 2)) === 'butterfly');
check('种类·夏(6–8 月)：非夜蝴蝶、夜(20–05)萤火虫',
  (await kindOf(7, 12)) === 'butterfly' && (await kindOf(7, 9)) === 'butterfly'
  && (await kindOf(7, 20)) === 'firefly' && (await kindOf(7, 23)) === 'firefly' && (await kindOf(7, 4)) === 'firefly');
check('种类·秋(9–11 月)：全天萤火虫（白天命中夜里出场）',
  (await kindOf(10, 12)) === 'firefly' && (await kindOf(10, 18)) === 'firefly' && (await kindOf(10, 22)) === 'firefly');
check('种类·冬(12–2 月)：寒雀',
  (await kindOf(12, 12)) === 'sparrow' && (await kindOf(1, 22)) === 'sparrow' && (await kindOf(2, 6)) === 'sparrow');

const monthCountOf = async (day, count, care = 0, nut = 0) => plan(day, 12, 6, count, care, nut);
const m21 = await monthCountOf('2026-04-21', 0); // 30 天月：剩 10 天
const m20 = await monthCountOf('2026-04-20', 0); // 剩 11 天
const m30 = await monthCountOf('2026-04-30', 9); // 剩 1 天，差 1 位
const m30ok = await monthCountOf('2026-04-30', 10); // 已满 10
check('保底边界：30 天月第 21 天 count=0（剩 10 天）→ forced=true 必来',
  m21.forced === true && m21.arrive === true && m21.daysRemaining === 10 && m21.nextCount === 1,
  JSON.stringify(m21));
check('保底边界：第 20 天 count=0（剩 11 天）→ 不强制（forced=false）',
  m20.forced === false && m20.daysRemaining === 11, JSON.stringify(m20));
check('保底边界：月末 count=9 剩 1 天 → forced=true；count=10 → 不强制',
  m30.forced === true && m30.arrive === true && m30ok.forced === false, JSON.stringify({ m30, m30ok }));
check('保底不触发于已满 10：第 30 天 count=10 且骰面走高（构造 prob 0 不可能）→ 仅按概率',
  m30ok.forced === false && typeof m30ok.arrive === 'boolean', JSON.stringify(m30ok));

const capDay = await monthCountOf('2026-04-10', 15, 3, 30);
const nearCap = await monthCountOf('2026-04-10', 14, 3, 30);
check('封顶：count=15 → cap=true、arrive=false、nextCount=15',
  capDay.cap === true && capDay.arrive === false && capDay.nextCount === 15, JSON.stringify(capDay));
check('封顶前一档：count=14 → cap=false；骰面 < 0.51 时到达且 nextCount=15，否则维持 14',
  nearCap.cap === false && (nearCap.roll < 0.51
    ? (nearCap.arrive === true && nearCap.nextCount === 15)
    : (nearCap.arrive === false && nearCap.nextCount === 14)),
  JSON.stringify(nearCap));

// 整月模拟：从 1 号逐日调用 plan（假设每天都打开），验证落点必在 [10,15]
async function simulateMonth(year, month, care, nut) {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  let count = 0;
  let forcedDays = 0;
  let arrivals = 0;
  for (let d = 1; d <= days; d++) {
    const day = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const p = await plan(day, 12, month, count, care, nut);
    if (p.forced) forcedDays++;
    if (p.arrive) {
      arrivals++;
      count = p.nextCount;
    }
  }
  return { count, forcedDays, arrivals };
}
let simLowMin = 99;
let simLowMax = 0;
let simHighMin = 99;
let simHighMax = 0;
let simLowSum = 0;
let simHighSum = 0;
let simBad = [];
for (let m = 1; m <= 12; m++) {
  const low = await simulateMonth(2026, m, 0, 0);
  const high = await simulateMonth(2026, m, 3, 30);
  simLowMin = Math.min(simLowMin, low.count);
  simLowMax = Math.max(simLowMax, low.count);
  simHighMin = Math.min(simHighMin, high.count);
  simHighMax = Math.max(simHighMax, high.count);
  simLowSum += low.count;
  simHighSum += high.count;
  if (low.count < 10 || low.count > 15) simBad.push(`low ${m}:${low.count}`);
  if (high.count < 10 || high.count > 15) simBad.push(`high ${m}:${high.count}`);
}
check(
  '2026 全年 12 个月模拟：最低档(35%)每月 ∈ [10,15]、均值 10.5–12.5；最高档(51%)每月 ∈ [10,15]、均值 13–15',
  simBad.length === 0 && simLowMin >= 10 && simLowMax <= 15 && simHighMin >= 10 && simHighMax <= 15
  && simLowSum / 12 >= 10.5 && simLowSum / 12 <= 12.5 && simHighSum / 12 >= 13 && simHighSum / 12 <= 15,
  `low=${simLowMin}..${simLowMax} avg=${(simLowSum / 12).toFixed(2)}; high=${simHighMin}..${simHighMax} avg=${(simHighSum / 12).toFixed(2)}; bad=${simBad.join(',')}`,
);

/* ───────────── ③ bloom_get_state 懒评估 / 快照 / 不回声 ───────────── */
console.log('\n=== ③ bloom_get_state：快照 visitor / 懒评估 / 无回声 ===');
await setUid(UID_A);
const today = (await one("SELECT (now() AT TIME ZONE 'Asia/Shanghai')::date AS d")).d;
const todayStr = typeof today === 'string' ? today.slice(0, 10) : new Date(today).toISOString().slice(0, 10);
const todayPlan = await one(
  `SELECT bloom_visitor_plan((now() AT TIME ZONE 'Asia/Shanghai')::date,
     EXTRACT(HOUR FROM (now() AT TIME ZONE 'Asia/Shanghai'))::int,
     EXTRACT(MONTH FROM (now() AT TIME ZONE 'Asia/Shanghai'))::int, 0, 0, 0) AS p`,
);
const fresh = await one('SELECT bloom_get_state() AS s');
const vs = fresh.s.visitor;
check(
  '首次读取含完整 visitor 字段（day/kind/present/releasedBy/releasedAt/warmth/monthCount）',
  vs && typeof vs === 'object' && 'day' in vs && 'kind' in vs && 'present' in vs
  && 'releasedBy' in vs && 'releasedAt' in vs && 'warmth' in vs && vs.monthCount === (todayPlan.p.arrive ? 1 : 0),
  JSON.stringify(vs),
);
check(
  '新一天按 plan 懒评估：到达则 present=true 且 monthCount=1；未到达则 present=false 且不写 visitor_day',
  (todayPlan.p.arrive && vs.present === true && vs.kind === todayPlan.p.kind && vs.day === todayStr && vs.monthCount === 1)
  || (!todayPlan.p.arrive && vs.present === false && vs.day === null && vs.monthCount === 0),
  JSON.stringify({ plan: todayPlan.p, vs }),
);
check(
  '快照保留既有字段（wallet/state/careEvents/book/lockedCount/gift）',
  fresh.s.wallet && fresh.s.state && Array.isArray(fresh.s.state.careEvents)
  && Array.isArray(fresh.s.book) && typeof fresh.s.lockedCount === 'number' && fresh.s.gift
  && fresh.s.gift.sentToday === false && fresh.s.gift.outgoingUnopened === false,
);

// 今日已评估后：再次读取不得写库（updated_at 不变 → 不触发 Realtime 回声）
await q(`UPDATE bloom_state SET visitor_day = $1::date, visitor_kind = 'butterfly',
  visitor_arrived_at = now(), visitor_released_at = NULL, visitor_released_by = NULL,
  visitor_month = date_trunc('month', $1::date)::date, visitor_month_count = 3,
  updated_at = now() - interval '2 hours' WHERE id = 1`, [todayStr]);
const beforeTs = (await one('SELECT updated_at FROM bloom_state WHERE id = 1')).updated_at;
const s1 = await one('SELECT bloom_get_state() AS s');
const s2 = await one('SELECT bloom_get_state() AS s');
const afterTs = (await one('SELECT updated_at FROM bloom_state WHERE id = 1')).updated_at;
check(
  '今日已到达（未放走）：present=true、保持月度计数 3、两次读取 updated_at 不变（无 Realtime 回声）',
  s1.s.visitor.present === true && s1.s.visitor.kind === 'butterfly' && s1.s.visitor.monthCount === 3
  && s2.s.visitor.present === true && String(beforeTs) === String(afterTs),
  JSON.stringify({ before: beforeTs, after: afterTs, v: s1.s.visitor }),
);

/* ───────────── ④ bloom_release_visitor 先点先得 / 余温 ───────────── */
console.log('\n=== ④ bloom_release_visitor：先点先得 / 余温 24h / 被下一位替换 ===');
const relA = await one('SELECT bloom_release_visitor() AS r');
check(
  'A 首次放走：ok=true、releasedBy=A、快照 present=false、A 自己看不到余温（warmth=null）',
  relA.r.ok === true && relA.r.reason === null && relA.r.releasedBy === UID_A
  && relA.r.visitorKind === 'butterfly'
  && relA.r.visitor.present === false && relA.r.visitor.releasedBy === UID_A
  && typeof relA.r.visitor.releasedAt === 'number' && relA.r.visitor.warmth === null,
  JSON.stringify({ ok: relA.r.ok, reason: relA.r.reason, v: relA.r.visitor }),
);
const relA2 = await one('SELECT bloom_release_visitor() AS r');
check('A 重复放走：ok=false reason=already_released、releasedBy=A、不覆盖 released_at',
  relA2.r.ok === false && relA2.r.reason === 'already_released' && relA2.r.releasedBy === UID_A
  && relA2.r.visitor.releasedAt === relA.r.visitor.releasedAt,
  JSON.stringify({ ok: relA2.r.ok, reason: relA2.r.reason, at1: relA.r.visitor.releasedAt, at2: relA2.r.visitor.releasedAt }),
);
await setUid(UID_B);
const relB = await one('SELECT bloom_release_visitor() AS r');
check(
  'B 晚到放走：ok=false already_released、releasedBy=A（带回先放走的人）；B 看到余温 {kind,by:A,at}',
  relB.r.ok === false && relB.r.reason === 'already_released' && relB.r.releasedBy === UID_A
  && relB.r.visitor.warmth && relB.r.visitor.warmth.kind === 'butterfly'
  && relB.r.visitor.warmth.by === UID_A && relB.r.visitor.warmth.at === relA.r.visitor.releasedAt,
  JSON.stringify({ ok: relB.r.ok, reason: relB.r.reason, releasedBy: relB.r.releasedBy, warmth: relB.r.visitor.warmth }),
);

// 余温 24h 过期
await q(`UPDATE bloom_state SET visitor_released_at = now() - interval '25 hours' WHERE id = 1`);
const expired = await one('SELECT bloom_get_state() AS s');
check('余温超过 24h：warmth=null（痕迹消失）', expired.s.visitor.warmth === null, JSON.stringify(expired.s.visitor));

// 无访客日：放走返回 no_visitor；余温保持前一条记录（未到新客替换）
await q(`UPDATE bloom_state SET visitor_day = $1::date, visitor_kind = NULL,
  visitor_released_at = NULL, visitor_released_by = NULL, visitor_arrived_at = NULL,
  visitor_month_count = 0 WHERE id = 1`, [todayStr]);
const noneRel = await one('SELECT bloom_release_visitor() AS r');
check('今日无访客时放走：ok=false reason=no_visitor、present=false',
  noneRel.r.ok === false && noneRel.r.reason === 'no_visitor' && noneRel.r.visitor.present === false,
  JSON.stringify({ ok: noneRel.r.ok, reason: noneRel.r.reason, v: noneRel.r.visitor }));

// 已放走（今日、未到新客）：present=false，但 B 在 24h 内看到余温
await q(`UPDATE bloom_state SET visitor_day = $1::date, visitor_kind = 'butterfly',
  visitor_arrived_at = now() - interval '3 hours', visitor_released_at = now() - interval '2 hours',
  visitor_released_by = $2, visitor_month = date_trunc('month', $1::date)::date,
  visitor_month_count = 5 WHERE id = 1`, [todayStr, UID_A]);
await setUid(UID_B);
const releasedToday = await one('SELECT bloom_get_state() AS s');
check(
  '今日已被 A 放走的蝴蝶：B 看到 present=false 且余温 {kind: butterfly, by: A}，monthCount 保持 5',
  releasedToday.s.visitor.present === false && releasedToday.s.visitor.warmth
  && releasedToday.s.visitor.warmth.kind === 'butterfly'
  && releasedToday.s.visitor.warmth.by === UID_A && releasedToday.s.visitor.monthCount === 5,
  JSON.stringify(releasedToday.s.visitor),
);

// 下一位客人到达时覆盖余温（单记录）：置为「昨天放走的蝴蝶、计数 0」，今日评估结果由当天骰面决定：
// 若今日到达 → 覆盖昨日记录并清空 released_*（余温被替换）；若未到达 → 不覆盖旧记录（余温仍在）。
await q(`UPDATE bloom_state SET visitor_day = $1::date - 1, visitor_kind = 'butterfly',
  visitor_arrived_at = now() - interval '20 hours', visitor_released_at = now() - interval '2 hours',
  visitor_released_by = $2, visitor_month = date_trunc('month', ($1::date - 1))::date,
  visitor_month_count = 0 WHERE id = 1`, [todayStr, UID_A]);
const todayPlan2 = await one(
  `SELECT bloom_visitor_plan((now() AT TIME ZONE 'Asia/Shanghai')::date,
     EXTRACT(HOUR FROM (now() AT TIME ZONE 'Asia/Shanghai'))::int,
     EXTRACT(MONTH FROM (now() AT TIME ZONE 'Asia/Shanghai'))::int, 0, 0, 0) AS p`,
);
const afterToday = await one('SELECT bloom_get_state() AS s');
if (todayPlan2.p.arrive) {
  check(
    '今日新客到达：覆盖昨日记录，present=true、releasedAt/releasedBy 清空、余温被替换（warmth=null）',
    afterToday.s.visitor.present === true && afterToday.s.visitor.day === todayStr
    && afterToday.s.visitor.kind === todayPlan2.p.kind
    && afterToday.s.visitor.releasedAt === null && afterToday.s.visitor.releasedBy === null
    && afterToday.s.visitor.warmth === null && afterToday.s.visitor.monthCount === 1,
    JSON.stringify(afterToday.s.visitor),
  );
} else {
  const keptDay = (await one('SELECT visitor_day::text AS d FROM bloom_state WHERE id = 1')).d;
  check(
    '今日骰面未中：不覆盖昨日记录（present=false、余温仍在、计数不变）',
    afterToday.s.visitor.present === false && afterToday.s.visitor.day === keptDay
    && afterToday.s.visitor.warmth && afterToday.s.visitor.warmth.by === UID_A
    && afterToday.s.visitor.monthCount === 0,
    JSON.stringify(afterToday.s.visitor),
  );
}

/* ───────────── 汇总 ───────────── */
console.log('\n===== 汇总 =====');
console.log(`通过 ${passed} / 失败 ${failed}`);
if (failed) {
  for (const f of failures) console.error(`  - ${f}`);
}
await db.close();
process.exit(failed ? 1 : 0);
