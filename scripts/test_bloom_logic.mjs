#!/usr/bin/env node
/**
 * 你们的花 · 纯逻辑/数值/目录一致性组件测试（PR 门禁 Node 回归，**不连库、不登录**）。
 *
 * 背景（2026-12-17 CI/CD P1-5 测试分层）：
 *   生长曲线 `growthAt` / 顶栏形态阈值 `entryStageOfG` / 30 种花目录与 SQL 种子一致性
 *   都属于「纯函数 + 静态目录」，跑在夜间 10 分钟 E2E 里发现回归太晚、也太贵。
 *   这里用 Playwright 浏览器静态页直接 `import('/js/bloom.js')`（浏览器里模块求值正常，
 *   不启动 app.js / 不调用任何 DB RPC），把数值关键帧、单调性、边界与 SQL 目录钉死在 PR 阶段。
 *
 * 覆盖：
 *   ① growthAt：关键帧（0/5/8/15/16/22/23/25/27/30）精确值、0..30 整数档单调/无死区、
 *      阶段物理边界（headScale 15 前为 0、open 22 前为 0、motes 22.5 前为 0、cotylMature 8→27）、
 *      入参 clamp/NaN
 *   ② entryStageOfG + ENTRY_STAGE_THRESHOLDS：5/16/27 边界与四形态 key 顺序
 *   ③ SPECIES 目录 30 种：4 形态齐备且 SVG viewBox 一律 0 0 46 46；
 *      与 supabase 两个迁移 SQL 的 species_key / 中文名 / sort_order 1..30 严格一致，
 *      扩充迁移只含 INSERT + ON CONFLICT DO NOTHING（幂等、不改表结构/旧数据）
 *   ④ mergeCareEvents（照料轮播展示层合并）：同人同动作相邻 ≤2 分钟合成一条、
 *      组时间取最新一条；超窗/夹别人/夹另一动作不合并；不修改原数组
 *
 * 用法：node scripts/test_bloom_logic.mjs
 * 依赖 Playwright Chromium（CI 在 Node Regression 之前已安装）；只读本地 public/ 与 supabase/。
 * 仍挂只读守卫 _lib-readonly-guard.mjs（check-test-guards 对使用 playwright 的 test_*.mjs 硬性要求）。
 */
import { chromium } from 'playwright';
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardReadOnly } from './_lib-readonly-guard.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');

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
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

/* ───────────────────── 只读静态服务器（public/）───────────────────── */
const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const HARNESS_HTML = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>bloom logic harness</title></head><body></body></html>';

function safeStaticPath(urlPath) {
  const rel = decodeURIComponent(urlPath);
  const file = normalize(join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + sep)) return null;
  return file;
}
const server = http.createServer((req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('method not allowed');
      return;
    }
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/__bloom_harness.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : HARNESS_HTML);
      return;
    }
    if (!u.pathname.startsWith('/js/')) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const file = safeStaticPath(u.pathname);
    if (!file || !existsSync(file)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
    if (req.method === 'HEAD') res.end();
    else res.end(readFileSync(file));
  } catch (err) {
    res.writeHead(500);
    res.end(String(err && err.message ? err.message : err));
  }
});
await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;

let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage();
  const guard = guardReadOnly(page);
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await page.goto(`${BASE}/__bloom_harness.html`, { waitUntil: 'domcontentloaded' });

  /* 在浏览器里加载产品模块并采集纯函数输出（不调用任何 RPC / Realtime） */
  const data = await page.evaluate(async () => {
    const m = await import('/js/bloom.js');
    const keys = Object.keys(m.SPECIES);
    const species = {};
    for (const k of keys) {
      const sp = m.SPECIES[k];
      const stages = {};
      for (const st of ['seed', 'sprout', 'bud', 'bloom']) {
        const s = sp.stages && sp.stages[st];
        stages[st] = s ? { label: s.label, sway: s.sway, hasSvg: typeof s.svg === 'string' && s.svg.includes('viewBox="0 0 46 46"') } : null;
      }
      species[k] = { name: sp.name, language: sp.language, entryLabel: sp.entryLabel, accent: sp.accent, stages };
    }
    const growth = {};
    for (const n of [0, 1, 4, 5, 7, 8, 15, 16, 22, 23, 25, 27, 29, 30]) {
      growth[n] = m.growthAt(n / 30);
    }
    const series = {};
    for (let n = 0; n <= 30; n++) {
      const g = m.growthAt(n / 30);
      series[n] = {
        stem: g.stem, leaf: g.leaf, headScale: g.headScale, open: g.open, tension: g.tension,
        coreFull: g.coreFull, cam: g.cam, light: g.light, motes: g.motes, glow: g.glow,
        seedSplit: g.seedSplit, seedDrop: g.seedDrop, mound: g.mound,
        crackGrow: g.crackGrow, crackClose: g.crackClose,
        cotylEmerge: g.cotylEmerge, cotylMature: g.cotylMature, late: g.late,
      };
    }
    const stages = {};
    for (const n of [0, 4, 5, 7, 8, 15, 16, 22, 23, 26, 27, 30]) stages[n] = m.entryStageOfG(n / 30);
    const T = 1700000000000;
    const M = 60000;
    const careCases = {
      empty: m.mergeCareEvents([]),
      nonArr: m.mergeCareEvents(null),
      // 同人同动作：T 与 T-2min 恰好 2 分钟 → 合并（组时间取 T）；T-3min 间隔 1 分钟 → 链式并入同组
      chain: m.mergeCareEvents([
        { actor: 'a', kind: 'water', at: T },
        { actor: 'a', kind: 'water', at: T - 2 * M },
        { actor: 'a', kind: 'water', at: T - 3 * M },
      ]),
      // 超窗（120001ms）不合并成 2 条
      overWindow: m.mergeCareEvents([
        { actor: 'a', kind: 'water', at: T },
        { actor: 'a', kind: 'water', at: T - (2 * M + 1) },
      ]),
      // 中间夹另一动作不合并
      otherKind: m.mergeCareEvents([
        { actor: 'a', kind: 'water', at: T },
        { actor: 'a', kind: 'fertilizer', at: T - 1000 },
        { actor: 'a', kind: 'water', at: T - 2000 },
      ]),
      // 中间夹另一人不合并
      otherActor: m.mergeCareEvents([
        { actor: 'a', kind: 'water', at: T },
        { actor: 'b', kind: 'water', at: T - 1000 },
        { actor: 'a', kind: 'water', at: T - 2000 },
      ]),
      // 相邻同人同动作但中间隔了另一人后，后面那组仍可自行合并
      tailGroup: m.mergeCareEvents([
        { actor: 'a', kind: 'water', at: T },
        { actor: 'b', kind: 'water', at: T - 30000 },
        { actor: 'b', kind: 'water', at: T - 90000 },
        { actor: 'a', kind: 'water', at: T - 10 * M },
      ]),
    };
    const src = [
      { actor: 'a', kind: 'water', at: T },
      { actor: 'a', kind: 'water', at: T - 5000 },
    ];
    const before = JSON.stringify(src);
    m.mergeCareEvents(src);
    const mutated = JSON.stringify(src) !== before;
    return {
      NUTRIENT_MAX: m.NUTRIENT_MAX,
      TH: m.ENTRY_STAGE_THRESHOLDS,
      BLANK_CARD_LINES: m.BLANK_CARD_LINES,
      growth, series, stages, species, keys, careCases, mutated,
      gNeg: m.growthAt(-1), gBig: m.growthAt(2), gNaN: m.growthAt(NaN),
    };
  });

  const guardOk = guard.assertClean();
  const cleanPageErrors = pageErrors.filter((e) => !/favicon/i.test(e));

  /* ───────────── ① growthAt ───────────── */
  console.log('=== ① growthAt 关键帧 / 单调性 / 边界 ===');
  check('NUTRIENT_MAX = 30', data.NUTRIENT_MAX === 30);
  check('入口形态阈值：sprout=5/30、bud=16/30、bloom=27/30',
    close(data.TH.sprout, 5 / 30) && close(data.TH.bud, 16 / 30) && close(data.TH.bloom, 27 / 30),
    JSON.stringify(data.TH));

  const g = data.growth;
  check('n=0：全部生长量归零（stem/leaf/headScale/open/motes/glow/cotylMature）',
    g[0].stem === 0 && g[0].leaf === 0 && g[0].headScale === 0 && g[0].open === 0
    && g[0].motes === 0 && g[0].glow === 0 && g[0].cotylMature === 0 && g[0].seedSplit === 0);
  check('n=5 关键帧：stem=0.12 / leaf=0.14 / seedSplit=1 / seedDrop=0',
    close(g[5].stem, 0.12) && close(g[5].leaf, 0.14) && close(g[5].seedSplit, 1) && close(g[5].seedDrop, 0),
    JSON.stringify({ stem: g[5].stem, leaf: g[5].leaf }));
  check('n=8 关键帧：stem=0.30 / leaf=0.34 / seedDrop=1 / cotylMature=0',
    close(g[8].stem, 0.30) && close(g[8].leaf, 0.34) && close(g[8].seedDrop, 1) && close(g[8].cotylMature, 0));
  check('花苞实体边界：n≤15 headScale=0；n=16 headScale=0.45（不做透明度淡入）',
    g[15].headScale === 0 && close(g[16].headScale, 0.45), JSON.stringify({ n15: g[15].headScale, n16: g[16].headScale }));
  check('开瓣边界：n=22 open=0；n=23 open=0.08；n=25 open=0.38；n=27 open=0.76；n=30 open=1',
    g[22].open === 0 && close(g[23].open, 0.08) && close(g[25].open, 0.38) && close(g[27].open, 0.76) && close(g[30].open, 1),
    JSON.stringify({ n22: g[22].open, n23: g[23].open, n25: g[25].open, n27: g[27].open }));
  check('光尘只在末段：n≤22 motes=0；n=23 motes=0.45；n=27 motes=0.80；n=30 motes=1',
    g[22].motes === 0 && close(g[23].motes, 0.45) && close(g[27].motes, 0.80) && close(g[30].motes, 1));
  check('子叶成熟度：n=8 为 0，n=27 到 1（8→27 递增）',
    g[8].cotylMature === 0 && close(g[27].cotylMature, 1));
  check('末端关键帧（n=27）：cam=0.955 / headScale=0.94 / tension=0.86 / coreFull=0.75 / glow=0.55',
    close(g[27].cam, 0.955) && close(g[27].headScale, 0.94) && close(g[27].tension, 0.86)
    && close(g[27].coreFull, 0.75) && close(g[27].glow, 0.55));
  check('n=30：stem/leaf/headScale/open/tension/coreFull/light/motes 全到 1，cam=0.918（末尾轻推回正）',
    g[30].stem === 1 && g[30].leaf === 1 && g[30].headScale === 1 && g[30].open === 1
    && g[30].tension === 1 && g[30].coreFull === 1 && g[30].light === 1 && g[30].motes === 1
    && close(g[30].cam, 0.918), JSON.stringify({ cam: g[30].cam, open: g[30].open }));

  const s = data.series;
  const monotone = (key, from = 0, to = 30, strict = true) => {
    for (let n = from + 1; n <= to; n++) {
      const a = s[n - 1][key];
      const b = s[n][key];
      if (strict ? !(b > a + 1e-12) : !(b >= a - 1e-12)) return false;
    }
    return true;
  };
  check('0..30 整数档严格递增（无死区）：stem / leaf / tension / light',
    ['stem', 'leaf', 'tension', 'light'].every((k) => monotone(k)));
  check('coreFull 0..5 保持 0.5（种子/子叶期花心不发育）、5..30 整数档严格递增',
    s[0].coreFull === 0.5 && s[5].coreFull === 0.5 && monotone('coreFull', 5, 30));
  check('0..30 整数档不提前饱和：stem / leaf 在 n=29→30 仍严格增长',
    s[30].stem > s[29].stem && s[30].leaf > s[29].leaf);
  check('16..30 整数档严格递增：headScale；23..30 整数档严格递增：open',
    monotone('headScale', 16, 30) && monotone('open', 23, 30));
  check('15 前 headScale 恒 0、22 前 open 恒 0、22 前 motes 恒 0',
    Array.from({ length: 16 }, (_, n) => n).every((n) => s[n].headScale === 0)
    && Array.from({ length: 23 }, (_, n) => n).every((n) => s[n].open === 0 && s[n].motes === 0));
  check('cotylMature 8→27 单调递增到 1；cotylEmerge 在 4.2→5.2 之间从 0 到 1',
    monotone('cotylMature', 8, 27) && s[8].cotylMature === 0 && s[27].cotylMature === 1
    && s[4].cotylEmerge === 0 && s[5].cotylEmerge > 0 && s[6].cotylEmerge === 1);
  check('入参越界/NaN 被 clamp：growthAt(-1)=growthAt(0)，growthAt(2)=growthAt(1)，growthAt(NaN)=growthAt(0)',
    close(data.gNeg.stem, s[0].stem) && close(data.gBig.stem, s[30].stem) && close(data.gNaN.stem, s[0].stem));

  /* ───────────── ② entryStageOfG ───────────── */
  console.log('=== ② 顶栏形态入口 entryStageOfG 边界 ===');
  check('0..4 seed / 5..15 sprout / 16..26 bud / 27..30 bloom',
    data.stages[0] === 'seed' && data.stages[4] === 'seed'
    && data.stages[5] === 'sprout' && data.stages[15] === 'sprout'
    && data.stages[16] === 'bud' && data.stages[26] === 'bud'
    && data.stages[27] === 'bloom' && data.stages[30] === 'bloom', JSON.stringify(data.stages));
  check('留白卡文案 4 句（轮换用，不含空串/重复）',
    Array.isArray(data.BLANK_CARD_LINES) && data.BLANK_CARD_LINES.length === 4
    && new Set(data.BLANK_CARD_LINES).size === 4 && data.BLANK_CARD_LINES.every((x) => typeof x === 'string' && x.length > 0));

  /* ───────────── ③ SPECIES 目录 + SQL 一致性 ───────────── */
  console.log('=== ③ SPECIES 30 种目录 × 4 形态 + SQL 种子一致性 ===');
  check('SPECIES 目录 30 种，key 唯一', data.keys.length === 30 && new Set(data.keys).size === 30);
  const badSpecies = [];
  for (const [k, sp] of Object.entries(data.species)) {
    if (!sp.name || !sp.language || sp.entryLabel !== '你们的花' || !/^#[0-9a-fA-F]{6}$/.test(sp.accent || '')) {
      badSpecies.push(`${k}:meta`);
    }
    for (const st of ['seed', 'sprout', 'bud', 'bloom']) {
      const v = sp.stages[st];
      if (!v || !v.label || !v.hasSvg) badSpecies.push(`${k}:${st}`);
    }
  }
  check('每种花：名称/花语/entryLabel/accent + 4 形态标签 + 46×46 SVG 齐备',
    badSpecies.length === 0, badSpecies.slice(0, 8).join(', '));
  check('stage 标签固定：种子/幼苗/花苞/盛放；摇摆仅 bud/bloom',
    Object.values(data.species).every((sp) => sp.stages.seed.label === '种子'
      && sp.stages.sprout.label === '幼苗' && sp.stages.bud.label === '花苞' && sp.stages.bloom.label === '盛放'
      && sp.stages.seed.sway === false && sp.stages.sprout.sway === false
      && sp.stages.bud.sway === true && sp.stages.bloom.sway === true));

  const baseSql = readFileSync(join(ROOT, 'supabase', 'migration-bloom-gameplay.sql'), 'utf8');
  const expandSql = readFileSync(join(ROOT, 'supabase', 'migration-bloom-species-expand.sql'), 'utf8');
  const sqlRows = {};
  for (const src of [baseSql, expandSql]) {
    for (const m of src.matchAll(/\('([a-z0-9_]+)',\s*'([^']+)',\s*(\d+)\)/g)) {
      sqlRows[m[1]] = { name: m[2], order: Number(m[3]) };
    }
  }
  const expandCode = expandSql.replace(/--[^\n]*/g, '');
  const expandKeys = [...expandCode.matchAll(/\('([a-z0-9_]+)',\s*'[^']+',\s*(\d+)\)/g)].map((m) => [m[1], Number(m[2])]);
  const sqlSorted = Object.entries(sqlRows).sort((a, b) => a[1].order - b[1].order);
  check('SQL 目录合计 30 行且 sort_order 连续 1..30',
    Object.keys(sqlRows).length === 30 && sqlSorted.every(([, v], i) => v.order === i + 1),
    `rows=${Object.keys(sqlRows).length}`);
  check('SQL species_key 顺序 = SPECIES 注册表顺序；中文名逐项一致',
    sqlSorted.length === data.keys.length
    && sqlSorted.every(([k, v], i) => k === data.keys[i] && v.name === data.species[k].name),
    sqlSorted.map(([k]) => k).filter((k, i) => k !== data.keys[i]).slice(0, 5).join(','));
  const expandNamesOk = expandKeys.length === 25
    && expandKeys.every(([k, order], i) => order === i + 6 && sqlRows[k] && sqlRows[k].name === data.species[k].name);
  check('扩充 SQL：25 行 sort_order 6..30 与 SPECIES 后 25 种一致',
    expandNamesOk, `expand=${expandKeys.length}`);
  check('扩充 SQL 幂等且只加行：单条 INSERT + ON CONFLICT DO NOTHING，无 CREATE/ALTER/DROP/DELETE/UPDATE/TRUNCATE/REPLACE',
    (expandCode.match(/INSERT INTO bloom_species/g) || []).length === 1
    && expandCode.includes('ON CONFLICT (species_key) DO NOTHING')
    && !/\b(CREATE|ALTER|DROP|DELETE|UPDATE|TRUNCATE|REPLACE)\b/.test(expandCode));

  /* ───────────── ④ mergeCareEvents（照料轮播展示层合并） ───────────── */
  console.log('=== ④ mergeCareEvents 照料轮播展示层合并 ===');
  const cc = data.careCases;
  const T0 = 1700000000000;
  check('空/非数组输入返回空数组', Array.isArray(cc.empty) && cc.empty.length === 0 && Array.isArray(cc.nonArr) && cc.nonArr.length === 0,
    JSON.stringify({ empty: cc.empty, nonArr: cc.nonArr }));
  check('同人同动作相邻 ≤2 分钟合并成 1 条、组时间取最新一条 at（含链式合并）',
    cc.chain.length === 1 && cc.chain[0].actor === 'a' && cc.chain[0].kind === 'water' && cc.chain[0].at === T0,
    JSON.stringify(cc.chain));
  check('同人同动作间隔 2 分钟 + 1ms 不合并（2 条，时间各自保留）',
    cc.overWindow.length === 2 && cc.overWindow[0].at === T0 && cc.overWindow[1].at === T0 - 120001,
    JSON.stringify(cc.overWindow));
  check('中间夹另一动作（浇水→施肥→浇水）不合并（3 条）',
    cc.otherKind.length === 3 && cc.otherKind.map((e) => e.kind).join(',') === 'water,fertilizer,water',
    JSON.stringify(cc.otherKind));
  check('中间夹另一人（A→B→A）不合并（3 条，按原顺序）',
    cc.otherActor.length === 3 && cc.otherActor.map((e) => e.actor).join(',') === 'a,b,a',
    JSON.stringify(cc.otherActor));
  check('跨人分组各自独立：A(1) + B 相邻 60s 合并成 1 + A(1) = 3 条',
    cc.tailGroup.length === 3
    && cc.tailGroup[0].actor === 'a' && cc.tailGroup[0].at === T0
    && cc.tailGroup[1].actor === 'b' && cc.tailGroup[1].at === T0 - 30000
    && cc.tailGroup[2].actor === 'a' && cc.tailGroup[2].at === T0 - 600000,
    JSON.stringify(cc.tailGroup));
  check('纯函数：不修改传入数组', data.mutated === false);

  check('页面加载/执行零 pageerror', cleanPageErrors.length === 0, cleanPageErrors.slice(0, 5).join(' | '));
  if (!guardOk) {
    failed++;
    failures.push('只读守卫拦截了写请求');
  }
  await page.close();
} catch (err) {
  failed++;
  failures.push(`组件测试异常：${err && err.stack ? err.stack : err}`);
  console.error('  FAIL 组件测试异常：', err);
} finally {
  if (browser) await browser.close();
  server.close();
}

console.log(`\n== 你们的花逻辑组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
