/**
 * 把测试库的成就账本灌成「全部解锁」——**仅供业主在真机上验收成就页形态**。
 *
 * 为什么需要它：成就页的状态是规则引擎实时算的（todos / notes / reminders），
 * 但 `buildSnapshot` 用 `stage = max(live, 账本)` —— **账本行是权威下限**。
 * 所以不必伪造几十条待办，直接写账本即可让 11 条全部亮起、三组合体、三张满星、
 * 养花到盛放、等级到 Lv.6。
 *
 * 安全（铁律一）：
 *   - **fail-closed 定目标**：URL 必须来自 `app-e2e/.env.test`，且必须 != 根 `.env` 的生产 URL；
 *   - 只 upsert 这 11 条 key（key 有 UNIQUE），不删表、不碰其它行；
 *   - 不写生产库、不发版。回滚：`node scripts/reset-test-db.mjs`（E2E 归零会清成就账本）。
 *
 * 用法：node scripts/seed-achievements-test.mjs
 */

import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadDotenv(file) {
  const p = join(ROOT, file);
  if (!existsSync(p)) return {};
  const out = {};
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const eq = t.indexOf('=');
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, eq).trim()] = v;
  }
  return out;
}

const testEnv = loadDotenv('app-e2e/.env.test');
const prodEnv = loadDotenv('.env');
const URL_TEST = testEnv.E2E_SUPABASE_URL;
const KEY_TEST = testEnv.E2E_SUPABASE_SERVICE_ROLE_KEY;
const URL_PROD = prodEnv.SUPABASE_URL;

if (!URL_TEST || !KEY_TEST) {
  console.error('✗ app-e2e/.env.test 缺 E2E_SUPABASE_URL / E2E_SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
if (!URL_PROD) {
  console.error('✗ 根 .env 读不到 SUPABASE_URL，无法做隔离比对（fail-closed 中止）');
  process.exit(1);
}
if (URL_TEST === URL_PROD) {
  console.error('✗ 测试库 URL 与生产库相同，拒绝执行（铁律一）');
  process.exit(1);
}

const sb = createClient(URL_TEST, KEY_TEST, { auth: { persistSession: false } });

// 东八区 → UTC ISO（项目所有日期文案按 Asia/Shanghai 展示）
const cst = (s) => new Date(`${s}+08:00`).toISOString();
const NOW = Date.now();
const fresh = new Date(NOW - 120 * 1000).toISOString(); // 2 分钟前：落在"新鲜窗口"里，冷启动会弹解锁卡

/** 11 条账本行：stage = 最终档；merged_at 仅三组合体；progress 塞 momentText 需要的 meta */
function rows(by) {
  const base = (key, at, extra = {}) => ({
    key,
    stage: 1,
    triggered_by: by,
    unlocked_at: at,
    upgraded_at: null,
    merged_at: null,
    last_counted_at: null,
    progress: {},
    ...extra,
  });
  return [
    base('night_owl', cst('2026-12-12T01:47:00'), {
      merged_at: cst('2026-12-13T01:20:00'), progress: { count: 1 },
    }),
    base('early_bird', cst('2026-12-03T06:12:00'), { progress: { count: 1 } }),
    base('first_thing', cst('2026-10-12T21:40:00'), { progress: { text: '买牛奶', count: 1 } }),
    base('one_by_one', cst('2026-09-20T22:05:00'), {
      stage: 3,
      upgraded_at: cst('2026-11-30T21:10:00'),
      merged_at: cst('2026-11-30T21:10:00'),
      progress: { count: 365, days: 412 },
    }),
    base('frequent_visit', cst('2026-11-29T20:15:00'), {
      stage: 4, upgraded_at: cst('2026-12-10T19:05:00'), progress: { count: 1000 },
    }),
    base('procrastinator', cst('2026-12-08T09:30:00'), {
      merged_at: cst('2026-12-12T10:02:00'),
      progress: { createdAt: cst('2026-11-24T09:30:00'), days: 14 },
    }),
    base('cleaner', cst('2026-12-03T22:10:00'), {
      progress: { dateKey: '2026-12-03', count: 10 },
    }),
    base('telepathy', cst('2026-12-08T21:03:00'), { progress: { count: 1 } }),
    base('heart_sync', cst('2026-12-13T19:22:00'), {
      stage: 3, upgraded_at: cst('2026-12-13T19:44:00'), progress: { count: 10 },
    }),
    base('remember_for_them', cst('2026-11-15T08:40:00'), { progress: { count: 10 } }),
    // 新鲜：让冷启动能实拍一次「全屏解锁卡」
    base('ten_letters', fresh, { progress: { count: 10 } }),
  ];
}

async function main() {
  console.log(`\n🌱 灌测试库成就账本（只写测试库：${URL_TEST}）\n`);

  const { data: profiles, error: pErr } = await sb
    .from('profiles').select('id, display_name, created_at').order('created_at', { ascending: true }).limit(5);
  if (pErr) throw new Error(`读 profiles 失败：${pErr.message}`);
  if (!profiles || profiles.length < 1) throw new Error('测试库没有 profile，无法确定触发者（先登录一次）');
  const me = profiles[0];
  const partner = profiles[1] || profiles[0];
  console.log(`  触发者：${me.display_name || me.id}（${me.id.slice(0, 8)}）`);
  console.log(`  另一位：${partner.display_name || partner.id}（${partner.id.slice(0, 8)}）`);

  const { error: upErr } = await sb.from('achievements').upsert(rows(me.id), { onConflict: 'key' });
  if (upErr) throw new Error(`写 achievements 失败：${upErr.message}`);
  console.log('  ✓ 11 条账本行已写入（stage 到位；3 条带 merged_at；3 条多档满星）');

  // 两人各自的独立计数：合体实时判定的原料（1 次/220 条/1 天 → 三组都能成立）
  const prog = [
    { achievement_key: 'night_owl', user_id: me.id, value: 1 },
    { achievement_key: 'night_owl', user_id: partner.id, value: 1 },
    { achievement_key: 'one_by_one', user_id: me.id, value: 220 },
    { achievement_key: 'one_by_one', user_id: partner.id, value: 180 },
    { achievement_key: 'procrastinator', user_id: me.id, value: 1 },
    { achievement_key: 'procrastinator', user_id: partner.id, value: 1 },
  ];
  const { error: progErr } = await sb
    .from('achievement_progress').upsert(prog, { onConflict: 'achievement_key,user_id' });
  if (progErr) throw new Error(`写 achievement_progress 失败：${progErr.message}`);
  console.log('  ✓ 两人独立计数已写入（合体判定的原料）');

  const { error: tErr } = await sb.from('profiles')
    .update({ equipped_title: '夜猫子' }).in('id', [me.id, partner.id]);
  if (tErr) throw new Error(`写 equipped_title 失败：${tErr.message}`);
  console.log('  ✓ 两人称号已佩戴为「夜猫子」（完成待办的提示里会出现）');

  console.log(`
✅ 完成。真机上冷启动一次（切测试环境 + 杀进程重开）即可看到：
   · 11/11 已解锁、3 组合体（金边 + 双头像）、3 张满星、Lv.6、养花盛放
   · 「十封信」是 2 分钟前解锁的 ⇒ 冷启动会弹一次全屏解锁卡（看卡面结构）
   · 列表按月份分组：10 月 / 11 月 / 12 月
回滚：node scripts/reset-test-db.mjs（E2E 归零会清账本）
`);
}

main().catch((e) => { console.error(`\n✗ ${e.message}`); process.exit(1); });
