#!/usr/bin/env node
/**
 * 你们的花 · 30 种注册表 / FOLIAGE 叶形 / 生长曲线 / 顶栏 30×4 渲染 / 离屏探针组件测试
 * （PR 门禁 Node 回归，**不连库、不登录**）。
 *
 * 背景（2026-12-17 夜间 E2E 分层 P1）：
 *   原 scripts/test_bloom_stage.py 第 9 节里「注册表 × 4 形态 / FOLIAGE 配置 / growthAt 曲线 /
 *   顶栏 120 形态渲染 / 新增 25 种离屏 probe」都是纯模块求值 + 离屏 DOM，不依赖数据库与真实舞台，
 *   却要等夜间 10 分钟 E2E 跑到第 9 节才验。这里用 Playwright 浏览器静态台架直接 import('/js/bloom.js')，
 *   加载真实 style.css（e2e-stable 冻帧 + 30×30 顶栏画布）与最小 DOM（#bloomEntry/#bloomEntryArt），
 *   把这份覆盖钉在 PR 阶段。
 *
 * 覆盖（对应原 E2E 第 9 节迁移出的 14 项 + 叶形分化拆出项）：
 *   ① 四形态阈值常量 5/30、16/30、27/30 与边界落点
 *   ② 30 种 FOLIAGE 叶形配置（现有 5 种特征 + 新增 25 种独立配置/单双子叶/鞘/kind 互异）
 *   ③ growthAt 导出 cotylMature、旧字段移除、FOLIAGE 无 gloss/veins
 *   ④ growthAt 曲线关键帧 0/5/8/16/23/27/30 落点、分段单调、末端舒展
 *   ⑤ 0→30 连续无死区（每档镜头 G 都变、单步 ≤0.12）
 *   ⑥ growthAt 各段单步变化有界（无突然跳变）
 *   ⑦ 留白卡四句互异
 *   ⑧ SPECIES 注册表 30 种名称/花语/顺序/entryLabel
 *   ⑨ 每种花 4 形态 viewBox/data-form/label/sway 齐全
 *   ⑩ 新增 25 种顶栏 4 形态纯色无 id/无 url(#、盛放含 miniFlower 花苞不含
 *   ⑪ 30×4=120 顶栏渲染：aria/形态/sway/30×30 画布全部正确
 *   ⑫ 新增 25 种离屏 probe（0/5/8/15/16/22–25/27/30 帧）：Sig 无死区、花头/苞壳/花心交接、
 *      固定周向角/层序错峰、叶数与路径数/花瓣与小花数、单双子叶分化、无半透明/无 id/不越界/dispose 清理
 *   ⑬ 30 种叶形路径组合两两互异（现有 5 种取 probe n=16 叶形 d，新 25 种同源）
 *
 * 说明：原第 9 节「30×4 顶栏迷你图标几何审计」已由 scripts/test_bloom_entry_icons.mjs 同口径覆盖
 * （CI Node Regression 已跑），本脚本不重复断言。
 *
 * 用法：node scripts/test_bloom_registry.mjs
 * 依赖 Playwright Chromium（CI 在 Node Regression 之前已安装）；只读本地 public/。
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
const strictInc = (vals, eps = 1e-9) => vals.every((v, i) => i === 0 || v > vals[i - 1] + eps);
const strictDec = (vals, eps = 1e-9) => vals.every((v, i) => i === 0 || v < vals[i - 1] - eps);

/* 花种目录（30 种）：前 5 为初始 5 行，后 25 与 migration-bloom-species-expand.sql 的 sort_order 6..30 一致 */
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
const EXISTING_SPECIES = SPECIES_ORDER.slice(0, 5);
const NEW_SPECIES = SPECIES_ORDER.slice(5);
const NEW_SPECIES_SET = new Set(NEW_SPECIES);
const NEW_MONOCOTS = new Set(['lily_of_the_valley', 'hyacinth', 'iris', 'calla_lily']);
const NEW_SHEATH = new Set(['hyacinth', 'iris']);
const NEW_LEAF_COUNTS = {
  cherry_blossom: 5, peony: 4, hydrangea: 8, carnation: 8, daisy: 3,
  lavender: 8, lily_of_the_valley: 2, hyacinth: 4, iris: 5, calla_lily: 3,
  camellia: 5, gardenia: 8, jasmine: 8, peach_blossom: 5, plum_blossom: 4,
  osmanthus: 8, kapok: 4, poppy: 4, cosmos: 6, dahlia: 8,
  pansy: 4, forget_me_not: 5, baby_breath: 8, hibiscus: 4, violet: 4,
};
const NEW_PETAL_COUNTS = {
  cherry_blossom: 10, peony: 22, hydrangea: 120, carnation: 22, daisy: 26,
  lavender: 104, lily_of_the_valley: 50, hyacinth: 276, iris: 6, calla_lily: 2,
  camellia: 17, gardenia: 17, jasmine: 55, peach_blossom: 10, plum_blossom: 10,
  osmanthus: 64, kapok: 15, poppy: 8, cosmos: 14, dahlia: 36,
  pansy: 8, forget_me_not: 100, baby_breath: 121, hibiscus: 15, violet: 8,
};
const NEW_FLORET_COUNTS = {
  hydrangea: 15, lavender: 13, lily_of_the_valley: 5, hyacinth: 23,
  jasmine: 5, osmanthus: 8, forget_me_not: 10, baby_breath: 11,
};
const STAGE_KEYS = ['seed', 'sprout', 'bud', 'bloom'];
const STAGE_LABELS = { seed: '种子', sprout: '幼苗', bud: '花苞', bloom: '盛放' };
const STAGE_SWAY = { seed: false, sprout: false, bud: true, bloom: true };
const expectedAria = (species, stage) => `你们的花：${SPECIES_META[species][0]} · ${STAGE_LABELS[stage]}`;

if (Object.keys(NEW_LEAF_COUNTS).length !== NEW_SPECIES.length || !NEW_SPECIES.every((s) => NEW_LEAF_COUNTS[s] > 0 && NEW_PETAL_COUNTS[s] > 0)) {
  console.error('测试数据表与 SPECIES_ORDER 不一致');
  process.exit(1);
}
if (Object.keys(NEW_LEAF_COUNTS).some((s) => !NEW_SPECIES_SET.has(s)) || Object.keys(NEW_PETAL_COUNTS).some((s) => !NEW_SPECIES_SET.has(s))) {
  console.error('测试数据表包含未知花种');
  process.exit(1);
}
if (SPECIES_ORDER.length !== 30 || new Set(SPECIES_ORDER).size !== 30 || Object.keys(SPECIES_META).join() !== SPECIES_ORDER.join()) {
  console.error('SPECIES_ORDER/SPECIES_META 自检失败');
  process.exit(1);
}

/* ───────────────────── 只读静态服务器（public/ + harness）───────────────────── */
const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN" class="e2e-stable"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>bloom registry harness</title>
<link rel="stylesheet" href="/css/style.css">
</head><body>
<button id="bloomEntry" class="bloom-entry" type="button" aria-label="你们的花" hidden>
  <span id="bloomEntryArt" class="bloom-entry__art" aria-hidden="true"></span>
</button>
</body></html>`;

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
    if (u.pathname === '/__bloom_registry.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : HARNESS_HTML);
      return;
    }
    if (!u.pathname.startsWith('/js/') && !u.pathname.startsWith('/css/')) {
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
const ORIGIN = `http://127.0.0.1:${port}`;

let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const guard = guardReadOnly(page);
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await page.addInitScript(() => {
    try { localStorage.setItem('__e2e_fx_off', '1'); } catch { /* ignore */ }
  });
  await page.route('**/*', (route) => {
    try {
      const u = new URL(route.request().url());
      if (u.origin === ORIGIN) return route.continue();
      return route.abort();
    } catch {
      return route.abort();
    }
  });
  await page.goto(`${ORIGIN}/__bloom_registry.html`, { waitUntil: 'load' });

  /* ───────────── ①–⑦ 静态注册表 + FOLIAGE + 生长曲线 + 顶栏 30×4 渲染 ───────────── */
  console.log('=== ①②③④⑤⑥⑦ 注册表 / FOLIAGE / growthAt 曲线 / 留白卡 ===');
  const api = await page.evaluate(async () => {
    const m = await import('/js/bloom.js');
    const out = {
      T: { ...m.ENTRY_STAGE_THRESHOLDS },
      seq: [0, 5 / 30 - 0.0001, 5 / 30, 16 / 30 - 0.0001, 16 / 30, 27 / 30 - 0.0001, 27 / 30, 1]
        .map((g) => m.entryStageOfG(g)),
      blankLines: m.BLANK_CARD_LINES.slice(),
      foliage: {},
      curve: [],
      growthKeys: [],
      oldGrowthKeys: [],
      species: {},
      renders: [],
    };
    const gm0 = m.growthAt(0);
    out.growthKeys = Object.keys(gm0);
    out.oldGrowthKeys = ['cotylDroop', 'cotylYellow', 'flowerAppear'].filter((k) => k in gm0);
    for (const [id, p] of Object.entries(m.FOLIAGE_PROFILES)) {
      out.foliage[id] = {
        id: p.id, budType: p.budType, kind: p.kind,
        leaflet: !!p.leaflet, thorns: !!p.thorns, sheath: !!p.sheath,
        petioleLen: p.petiole.len, nodeCount: p.nodes.length,
        closedDeg: p.closedDeg === undefined ? null : p.closedDeg,
        restDeg: p.restDeg === undefined ? null : p.restDeg,
        base: p.base.join(','), line: p.line, vein: p.vein,
        hasGloss: 'gloss' in p, hasVeins: 'veins' in p,
      };
    }
    for (let n = 0; n <= 30; n++) {
      const M = m.growthAt(n / 30);
      out.curve.push({
        n,
        stem: M.stem, leaf: M.leaf, headScale: M.headScale, open: M.open, tension: M.tension,
        coreFull: M.coreFull, cam: M.cam, G: M.G, BY: M.BY, light: M.light, motes: M.motes,
        glow: M.glow, seedSplit: M.seedSplit, seedDrop: M.seedDrop, mound: M.mound,
        crackGrow: M.crackGrow, crackClose: M.crackClose, cotylEmerge: M.cotylEmerge,
        cotylMature: M.cotylMature, late: M.late,
      });
    }
    for (const [id, sp] of Object.entries(m.SPECIES)) {
      const stages = {};
      for (const [k, v] of Object.entries(sp.stages)) {
        stages[k] = {
          label: v.label,
          sway: v.sway,
          viewBox: (v.svg.match(/viewBox="([^"]+)"/) || [])[1] || '',
          form: (v.svg.match(/data-form="([^"]+)"/) || [])[1] || '',
          startsSvg: v.svg.indexOf('<svg') === 0,
          len: v.svg.length,
          hasMiniFlower: v.svg.indexOf('data-role="miniFlower"') >= 0,
          hasIdAttr: /id="/.test(v.svg),
          hasGradRef: /url\(#/.test(v.svg),
        };
      }
      out.species[id] = { name: sp.name, language: sp.language, accent: sp.accent, entryLabel: sp.entryLabel, stages };
    }
    for (const id of Object.keys(m.SPECIES)) {
      for (const key of ['seed', 'sprout', 'bud', 'bloom']) {
        const r = m.renderBloomEntry(id, key);
        const btn = document.getElementById('bloomEntry');
        const art = document.getElementById('bloomEntryArt');
        const svgs = art.querySelectorAll('svg');
        const svg = svgs[svgs.length - 1];
        const ar = art.getBoundingClientRect();
        out.renders.push({
          id, key,
          retOk: !!r && r.species === id && r.stage === key,
          species: btn.dataset.bloomSpecies || '',
          stage: btn.dataset.bloomStage || '',
          aria: btn.getAttribute('aria-label') || '',
          viewBox: svg ? svg.getAttribute('viewBox') || '' : '',
          form: svg ? svg.getAttribute('data-form') || '' : '',
          layers: art.querySelectorAll('.bloom-entry__layer').length,
          sway: !!art.querySelector('.bloom-entry__sway'),
          artW: ar.width, artH: ar.height,
        });
      }
    }
    return out;
  });

  check(
    '四形态阈值集中为常量 5/30、16/30、27/30（与画面/文案节点一致），边界落点正确',
    api.T && Math.abs(api.T.sprout - 5 / 30) < 1e-9 && Math.abs(api.T.bud - 16 / 30) < 1e-9
    && Math.abs(api.T.bloom - 27 / 30) < 1e-9
    && JSON.stringify(api.seq) === JSON.stringify(['seed', 'seed', 'sprout', 'sprout', 'bud', 'bud', 'bloom', 'bloom']),
    `${JSON.stringify(api.T)} ${JSON.stringify(api.seq)}`,
  );

  const fol = api.foliage;
  const folKeys = Object.keys(fol);
  const folDistinct = new Set(folKeys.map((k) => JSON.stringify(fol[k]))).size;
  check(
    '30 种花各有独立 FOLIAGE 叶形配置（现有 5 种：玫瑰复叶+刺、郁金香宽带叶+抱茎鞘、百合螺旋细长叶、向日葵互生心形叶、桔梗近对生锯齿叶）；单/双子叶正确',
    JSON.stringify(folKeys) === JSON.stringify(SPECIES_ORDER)
    && fol.rose.budType === 'dicot' && fol.rose.leaflet === true && fol.rose.thorns === true
    && fol.tulip.budType === 'monocot' && fol.tulip.sheath === true
    && fol.tulip.petioleLen === 0 && fol.tulip.nodeCount === 3
    && fol.lily.budType === 'monocot' && fol.lily.kind === 'spiral'
    && fol.lily.nodeCount === 8 && fol.lily.petioleLen > 0
    && fol.sunflower.budType === 'dicot' && fol.sunflower.kind === 'alternate'
    && fol.sunflower.nodeCount === 5 && fol.sunflower.petioleLen > 0
    && fol.bellflower.budType === 'dicot' && fol.bellflower.kind === 'opposite'
    && fol.bellflower.nodeCount === 7 && fol.bellflower.petioleLen > 0
    && ['tulip', 'lily', 'sunflower', 'bellflower'].every((k) => fol[k].closedDeg < fol[k].restDeg)
    && SPECIES_ORDER.every((k) => fol[k].hasGloss === false && fol[k].hasVeins === false)
    && folDistinct === 30,
    `keys=${folKeys.length} distinct=${folDistinct}`,
  );

  const newFolBad = [];
  for (const sid of NEW_SPECIES) {
    const f = fol[sid];
    if (!(f && f.leaflet === false && f.thorns === false
      && f.hasGloss === false && f.hasVeins === false
      && f.closedDeg !== null && f.restDeg !== null
      && f.closedDeg < f.restDeg
      && f.budType === (NEW_MONOCOTS.has(sid) ? 'monocot' : 'dicot')
      && f.sheath === NEW_SHEATH.has(sid))) {
      newFolBad.push(`${sid}=${JSON.stringify(f)}`);
    }
  }
  const monocotNew = NEW_SPECIES.filter((s) => fol[s].budType === 'monocot');
  const kindsOk = (
    fol.peony.kind === 'alternate-biternate-compound' && fol.peony.petioleLen === 10
    && fol.hydrangea.kind === 'opposite-serrate-ovate' && fol.hydrangea.nodeCount === 8
    && fol.carnation.kind === 'opposite-linear-lanceolate-glaucous' && fol.carnation.petioleLen === 3
    && fol.daisy.kind === 'basal-spatulate'
    && fol.lavender.kind === 'opposite-linear-graygreen' && fol.lavender.petioleLen === 0
    && fol.lily_of_the_valley.kind === 'basal-wide-elliptic-parallel' && fol.lily_of_the_valley.nodeCount === 2
    && fol.hyacinth.kind === 'basal-strap' && fol.hyacinth.sheath === true && fol.hyacinth.petioleLen === 0
    && fol.iris.kind === 'basal-ensiform-fan' && fol.iris.sheath === true
    && fol.calla_lily.kind === 'basal-sagittate'
    && fol.pansy.kind === 'alternate-ovate-crenate-stipulate'
    && fol.kapok.kind === 'alternate-palmate-compound' && fol.kapok.petioleLen === 14
    && fol.poppy.kind === 'alternate-pinnatisect'
    && fol.cosmos.kind === 'opposite-pinnatisect-fine'
    && fol.dahlia.kind === 'opposite-pinnate-compound'
    && fol.gardenia.kind === 'opposite-leathery-obovate'
    && fol.osmanthus.kind === 'opposite-leathery-elliptic'
    && fol.violet.kind === 'alternate-ovate-cordate'
  );
  const newKinds = new Set(NEW_SPECIES.map((s) => fol[s].kind));
  check(
    '新增 25 种 FOLIAGE 独立配置：复叶/裂叶/托叶/基生/革质等 25 个 kind 互异、均无 gloss/veins、收拢角<舒展角；仅铃兰/风信子/鸢尾/马蹄莲 4 种单子叶（风信子/鸢尾带抱茎鞘）；牡丹二回三出、木棉掌状复叶、虞美人/波斯菊/大丽花羽状、三色堇托叶、薰衣草/满天星无叶柄、栀子/桂花革质对生',
    newFolBad.length === 0
    && JSON.stringify(monocotNew) === JSON.stringify(['lily_of_the_valley', 'hyacinth', 'iris', 'calla_lily'])
    && kindsOk && newKinds.size === 25,
    `${newFolBad.slice(0, 4).join('; ')} monocot_new=${JSON.stringify(monocotNew)} kinds_ok=${kindsOk} kinds=${newKinds.size}`,
  );

  check(
    'growthAt 导出 cotylMature（子叶成熟度），旧字段 cotylDroop/cotylYellow/flowerAppear 已移除，FOLIAGE 无 gloss/veins 配置',
    api.growthKeys.includes('cotylMature') && api.oldGrowthKeys.length === 0
    && SPECIES_ORDER.every((k) => fol[k].hasGloss === false && fol[k].hasVeins === false),
    `growthKeys=${JSON.stringify(api.growthKeys)} old=${JSON.stringify(api.oldGrowthKeys)}`,
  );

  const cv = api.curve;
  const col = (k) => cv.map((r) => r[k]);
  const cAt = (n) => cv[n];
  const curveBad = [];
  if (!(Math.abs(cAt(0).seedSplit) < 1e-9 && strictInc(col('seedSplit').slice(0, 5))
    && cv.slice(5).every((r) => Math.abs(r.seedSplit - 1) < 1e-9))) {
    curveBad.push('seedSplit 0→4 递增到 1');
  }
  if (!(cv.slice(0, 6).every((r) => Math.abs(r.seedDrop) < 1e-9)
    && strictInc(col('seedDrop').slice(5, 9))
    && cv.slice(8).every((r) => Math.abs(r.seedDrop - 1) < 1e-9))) {
    curveBad.push('seedDrop 5→8 退场到 1');
  }
  if (!(strictInc(col('mound').slice(0, 6)) && strictDec(col('mound').slice(5)))) {
    curveBad.push('mound 0→5 隆起、5→30 回落');
  }
  if (!(strictInc(col('crackGrow').slice(0, 5)) && cv.slice(5).every((r) => Math.abs(r.crackGrow - 1) < 1e-9))) {
    curveBad.push('crackGrow 0→4 裂缝生长');
  }
  if (!(cv.slice(0, 6).every((r) => Math.abs(r.crackClose) < 1e-9)
    && strictInc(col('crackClose').slice(5, 10))
    && cv.slice(9).every((r) => Math.abs(r.crackClose - 1) < 1e-9))) {
    curveBad.push('crackClose 5→8 合拢');
  }
  if (!(strictInc(col('stem')) && strictInc(col('leaf')))) curveBad.push('stem/leaf 0→30 全程递增');
  if (!(cv.slice(0, 16).every((r) => Math.abs(r.headScale) < 1e-9)
    && Math.abs(cAt(16).headScale - 0.45) < 1e-9
    && strictInc(col('headScale').slice(16))
    && Math.abs(cAt(30).headScale - 1) < 1e-9)) {
    curveBad.push('headScale 0–15 不存在、16 起 0.45→30 递增到 1');
  }
  if (!(cv.slice(0, 23).every((r) => Math.abs(r.open) < 1e-9)
    && strictInc(col('open').slice(22))
    && Math.abs(cAt(30).open - 1) < 1e-9)) {
    curveBad.push('open 22 前紧闭、22→30 递增到 1');
  }
  const motes = col('motes');
  if (!(cv.slice(0, 23).every((r) => Math.abs(r.motes) < 1e-9)
    && Math.abs(cAt(23).motes - 0.45) < 1e-9
    && strictInc(motes.slice(22))
    && Math.abs(cAt(30).motes - 1) < 1e-9
    && Math.max(...motes.slice(23, 30).map((v, i) => Math.abs(motes[i + 24] - v))) <= 0.25)) {
    curveBad.push('motes 0–22 恒 0、23 起 0.45→30 渐强到 1（23→30 单步 ≤0.25）');
  }
  if (!(strictInc(col('tension')) && strictInc(col('coreFull').slice(5)) && strictInc(col('light'))
    && cv.slice(0, 6).every((r) => Math.abs(r.glow) < 1e-9) && strictInc(col('glow').slice(5)))) {
    curveBad.push('tension/coreFull/light/glow 递进');
  }
  if (!(cv.slice(0, 5).every((r) => Math.abs(r.cotylEmerge) < 1e-9)
    && strictInc(col('cotylEmerge').slice(4, 7))
    && cv.slice(6).every((r) => Math.abs(r.cotylEmerge - 1) < 1e-9))) {
    curveBad.push('cotylEmerge 4.2→5.2 出土');
  }
  if (!(cv.slice(0, 9).every((r) => Math.abs(r.cotylMature) < 1e-9)
    && strictInc(col('cotylMature').slice(8, 28))
    && cv.slice(27).every((r) => Math.abs(r.cotylMature - 1) < 1e-9))) {
    curveBad.push('cotylMature 8→27 递增到 1（之后恒 1）');
  }
  if (!(cv.slice(0, 28).every((r) => Math.abs(r.late) < 1e-9) && strictInc(col('late').slice(27))
    && Math.abs(cAt(30).late - 1) < 1e-9)) {
    curveBad.push('late 27→30 终端舒展');
  }
  const G = col('G');
  if (!(strictDec(G.slice(0, 28)) && strictInc(G.slice(27)) && Math.abs(G[0] - 3.30) < 1e-6
    && 1.03 <= G[30] / G[27] && G[30] / G[27] <= 1.05)) {
    curveBad.push(`镜头 0→27 拉远、27→30 轻推 3–5%（G0=${G[0]} G27=${G[27]} G30=${G[30]}）`);
  }
  check(
    'growthAt 曲线：关键帧 0/5/8/16/23/27/30 落点正确、分段单调、27→30 末端舒展（开放/张力/花心/柔光/光尘/镜头推近约 4%）',
    curveBad.length === 0,
    curveBad.join('; '),
  );

  const gSteps = G.slice(0, 30).map((v, i) => Math.abs(G[i + 1] - v));
  check(
    '0→30 连续无死区：每个整数养分相邻步进镜头 G 都在变化（无平台期），单步 |ΔG| ≤ 0.12 无跳变',
    gSteps.every((d) => d > 0.004) && Math.max(...gSteps) <= 0.12,
    `minStep=${Math.min(...gSteps).toFixed(4)} maxStep=${Math.max(...gSteps).toFixed(4)}`,
  );

  const jumpBad = [];
  const stepLimits = [['open', 0.25], ['late', 0.50], ['glow', 0.22], ['light', 0.08], ['tension', 0.10], ['coreFull', 0.14]];
  for (const [key, lim] of stepLimits) {
    const vals = col(key);
    const mx = Math.max(...vals.slice(0, 30).map((v, i) => Math.abs(vals[i + 1] - v)));
    if (mx > lim) jumpBad.push(`${key} maxStep=${mx.toFixed(4)}>${lim}`);
  }
  const hsSteps = cv.slice(16, 30).map((r, i) => Math.abs(cv[i + 17].headScale - r.headScale));
  if (Math.max(...hsSteps) > 0.15 || Math.abs(cv[16].headScale - cv[15].headScale - 0.45) > 1e-9) {
    jumpBad.push(`headScale 16 起 0.45 单步接管/后续单步≤0.15 max=${Math.max(...hsSteps).toFixed(4)}`);
  }
  check('growthAt 各段单步变化有界（无突然跳变）', jumpBad.length === 0, jumpBad.join('; '));

  check(
    '留白卡四句导出为 4 条互不相同文案',
    api.blankLines.length === 4 && new Set(api.blankLines).size === 4 && api.blankLines.every((s) => typeof s === 'string' && s.trim()),
    JSON.stringify(api.blankLines),
  );

  /* ───────────── ⑧–⑪ SPECIES 注册表 × 4 形态 + 顶栏渲染 ───────────── */
  console.log('=== ⑧⑨⑩⑪ SPECIES 注册表 30×4 形态与顶栏渲染 ===');
  check(
    'SPECIES 注册表含 30 种花且名称/花语逐项正确（现有 5 种 + 新增 25 种，顺序与 SQL sort_order 一致）',
    JSON.stringify(Object.keys(api.species)) === JSON.stringify(SPECIES_ORDER)
    && SPECIES_ORDER.every((k) => api.species[k].name === SPECIES_META[k][0] && api.species[k].language === SPECIES_META[k][1])
    && SPECIES_ORDER.every((k) => api.species[k].entryLabel === '你们的花'),
    JSON.stringify(Object.fromEntries(SPECIES_ORDER.map((k) => [k, [api.species[k].name, api.species[k].language]]))),
  );

  const stageProblems = [];
  for (const sid of SPECIES_ORDER) {
    const stages = api.species[sid].stages;
    if (JSON.stringify(Object.keys(stages)) !== JSON.stringify(STAGE_KEYS)) {
      stageProblems.push(`${sid} keys=${Object.keys(stages).join(',')}`);
    }
    for (const k of STAGE_KEYS) {
      const st = stages[k] || {};
      if (!(st.startsSvg && st.viewBox === '0 0 46 46' && st.form === k
        && st.label === STAGE_LABELS[k] && st.sway === STAGE_SWAY[k] && st.len > 120)) {
        stageProblems.push(`${sid}.${k} ${JSON.stringify(st)}`);
      }
    }
  }
  check(
    '每种花 4 形态齐全：viewBox=0 0 46 46、data-form 对应、label 正确、sway 仅苞/花',
    stageProblems.length === 0,
    stageProblems.slice(0, 3).join('; '),
  );

  const newStageBad = [];
  for (const sid of NEW_SPECIES) {
    const stages = api.species[sid].stages;
    for (const k of STAGE_KEYS) {
      const st = stages[k];
      if (st.hasIdAttr || st.hasGradRef) newStageBad.push(`${sid}.${k} id/grad`);
    }
    if (stages.bloom.hasMiniFlower !== true) newStageBad.push(`${sid}.bloom 缺 data-role=miniFlower`);
    if (stages.bud.hasMiniFlower === true) newStageBad.push(`${sid}.bud 不应有 miniFlower`);
  }
  check(
    '新增 25 种顶栏 4 形态：全部纯色无 id / 无 url(# 渐变引用（赏花 bv- 命名空间可安全替换），盛放形态含 data-role="miniFlower"、花苞形态不含',
    newStageBad.length === 0,
    newStageBad.slice(0, 6).join('; '),
  );

  const renderProblems = [];
  for (const r of api.renders) {
    if (!(r.retOk && r.species === r.id && r.stage === r.key
      && r.aria === expectedAria(r.id, r.key)
      && r.viewBox === '0 0 46 46' && r.form === r.key
      && r.layers === 0 && r.sway === STAGE_SWAY[r.key]
      && Math.abs(r.artW - 30) <= 0.5 && Math.abs(r.artH - 30) <= 0.5)) {
      renderProblems.push(JSON.stringify(r));
    }
  }
  check(
    '30 种 × 4 形态顶栏渲染：aria/形态/sway/30×30 画布（46×46 viewBox）全部正确',
    api.renders.length === 120 && renderProblems.length === 0,
    renderProblems.slice(0, 2).join('; '),
  );

  /* ───────────── ⑫⑬ 新 25 种离屏 probe + 30 种叶形互异 ───────────── */
  console.log('=== ⑫⑬ 新增 25 种离屏 probe（plantSig/flowerSig/关键帧）+ 30 种叶形互异 ===');
  const probe = await page.evaluate(async (ids) => {
    const m = await import('/js/bloom.js');
    const out = { probes: {}, sigErrors: [], afterDispose: null, existingLeafDs: {} };
    const FRAMES = [0, 5, 8, 15, 16, 22, 23, 24, 25, 27, 30];
    for (const id of ids) {
      const probe = m.createBloomProbe(id);
      try {
        const frames = {};
        for (const n of FRAMES) {
          const s = probe.sample(n, 0);
          frames[n] = {
            flowerDisplay: s.flowerDisplay,
            shellDisplay: s.shellDisplay,
            coreDisplay: s.coreDisplay,
            shellNums: s.shellNums,
            coreNums: s.coreNums,
            solidOpacityBad: s.solidOpacityBad,
            leafLayerBad: s.leafLayerBad,
            overflow: s.overflow,
            flowerBox: s.flowerBox,
            leafDs: s.leafDs,
            leafPathCounts: s.leafPathCounts,
            hasCotyl: s.hasCotyl,
            hasTip: s.hasTip,
            hasSpear: s.hasSpear,
            petalCount: s.petalCount,
            floretCount: s.floretCount,
            calyxCount: s.calyxCount,
            idCount: s.idCount,
            leafCount: s.leafCount,
            leafClass: s.leafClass,
            petals: s.flowerDisplay === 'inline' ? s.petals.map((p) => ({
              layer: p.layer, angle: p.angle, transform: p.transform, open: p.open, floret: p.floret,
            })) : [],
          };
        }
        let prevSig = null;
        let prevFlower = null;
        for (let n = 0; n <= 30; n++) {
          const s = probe.sample(n, 0);
          if (n > 0 && s.plantSig === prevSig) out.sigErrors.push(id + '.plant@' + n);
          prevSig = s.plantSig;
          if (n >= 16) {
            if (n > 16 && s.flowerSig === prevFlower) out.sigErrors.push(id + '.flower@' + n);
            prevFlower = s.flowerSig;
          }
        }
        out.probes[id] = frames;
      } finally {
        probe.dispose();
      }
    }
    for (const id of ['rose', 'tulip', 'lily', 'sunflower', 'bellflower']) {
      const probe = m.createBloomProbe(id);
      try {
        out.existingLeafDs[id] = probe.sample(16, 0).leafDs;
      } finally {
        probe.dispose();
      }
    }
    out.afterDispose = document.querySelectorAll('#bl-flower, [data-bloom-probe]').length;
    return out;
  }, NEW_SPECIES);

  const probeBad = Array.isArray(probe.sigErrors) ? probe.sigErrors.slice() : [];
  if (probe.afterDispose !== 0) probeBad.push(`probe 清理不彻底 afterDispose=${probe.afterDispose}`);
  const probeRaw = probe.probes || {};
  for (const sid of NEW_SPECIES) {
    const fr = probeRaw[sid] || {};
    const mono = NEW_MONOCOTS.has(sid);
    const expLeaf = NEW_LEAF_COUNTS[sid];
    const expPaths = NEW_SHEATH.has(sid) ? [6] : [5];
    for (const n of [0, 5, 8, 15, 16, 22, 23, 24, 25, 27, 30]) {
      const f = fr[n];
      if (!f) {
        probeBad.push(`${sid}@${n} missing`);
        continue;
      }
      if (f.solidOpacityBad && f.solidOpacityBad.length) probeBad.push(`${sid}@${n} solidOpacityBad=${f.solidOpacityBad.slice(0, 2)}`);
      if (f.leafLayerBad && f.leafLayerBad.length) probeBad.push(`${sid}@${n} leafLayerBad=${f.leafLayerBad.slice(0, 2)}`);
      const ov = f.overflow;
      if (n === 30) {
        if (!ov || Math.max(ov.l ?? 99, ov.r ?? 99, ov.t ?? 99, ov.b ?? 99) > 1) probeBad.push(`${sid}@${n} overflow=${JSON.stringify(ov)}`);
      } else if (ov != null && Math.max(ov.l ?? 99, ov.r ?? 99, ov.t ?? 99, ov.b ?? 99) > 1) {
        probeBad.push(`${sid}@${n} overflow=${JSON.stringify(ov)}`);
      }
      const fb = f.flowerBox;
      if (n <= 15) {
        if (fb != null) probeBad.push(`${sid}@${n} 花头隐藏时不应有 flowerBox=${JSON.stringify(fb)}`);
      } else if (fb == null || Math.min(fb.l ?? -999, fb.r ?? -999, fb.t ?? -999, fb.b ?? -999) < -1) {
        probeBad.push(`${sid}@${n} flowerBox=${JSON.stringify(fb)}`);
      }
      if (f.idCount !== 0) probeBad.push(`${sid}@${n} idCount=${f.idCount}`);
      if (f.leafCount !== expLeaf || JSON.stringify(f.leafPathCounts) !== JSON.stringify(expPaths)) {
        probeBad.push(`${sid}@${n} leaf=${f.leafCount}/${JSON.stringify(f.leafPathCounts)} want=${expLeaf}/${JSON.stringify(expPaths)}`);
      }
      if (f.leafClass !== `bl-leaf bl-leaf--${sid}`) probeBad.push(`${sid}@${n} leafClass=${f.leafClass}`);
      if (f.hasCotyl !== !mono || f.hasTip !== !mono || f.hasSpear !== mono) {
        probeBad.push(`${sid}@${n} sprout=${f.hasCotyl}/${f.hasTip}/${f.hasSpear}`);
      }
      if (f.petalCount !== NEW_PETAL_COUNTS[sid]) probeBad.push(`${sid}@${n} petalCount=${f.petalCount}`);
      if (f.floretCount !== (NEW_FLORET_COUNTS[sid] || 0)) probeBad.push(`${sid}@${n} floretCount=${f.floretCount}`);
      const wantDisp = n <= 15 ? 'none' : 'inline';
      if (f.flowerDisplay !== wantDisp) probeBad.push(`${sid}@${n} flowerDisplay=${f.flowerDisplay}`);
      if (f.flowerDisplay === 'inline') {
        for (const pt of f.petals) {
          const mo = String(pt.transform || '').trim().match(/^rotate\((-?\d+(?:\.\d+)?)\)/);
          if (!mo || Math.abs(Number(mo[1]) - Number(pt.angle)) > 0.012) {
            probeBad.push(`${sid}@${n} angle a=${pt.angle} tr=${String(pt.transform).slice(0, 42)}`);
            break;
          }
        }
      }
    }
    const haveShell = [22, 23, 24, 25, 27, 30].every((n) => n in fr);
    if (!(haveShell
      && fr[22].shellDisplay === 'inline' && fr[23].shellDisplay === 'inline'
      && [24, 25, 27, 30].every((n) => fr[n].shellDisplay === 'none')
      && JSON.stringify(fr[22].shellNums) !== JSON.stringify(fr[23].shellNums))) {
      probeBad.push(`${sid} shell ${JSON.stringify([22, 23, 24].map((n) => [n, (fr[n] || {}).shellDisplay, (fr[n] || {}).shellNums]))}`);
    }
    const cn = [25, 27, 30].map((n) => ((fr[n] || {}).coreNums || [null])[0]);
    if (!([16, 22, 23, 24].every((n) => (fr[n] || {}).coreDisplay === 'none')
      && [25, 27, 30].every((n) => (fr[n] || {}).coreDisplay === 'inline')
      && cn.every((v) => v != null) && cn[0] < cn[1] && cn[1] < cn[2])) {
      probeBad.push(`${sid} core disp=${JSON.stringify([24, 25, 27, 30].map((n) => [n, (fr[n] || {}).coreDisplay]))} nums=${JSON.stringify(cn)}`);
    }
    for (const n of [23, 24, 25, 27]) {
      const groups = {};
      for (const pt of ((fr[n] || {}).petals || [])) {
        const gkey = pt.floret || 'single';
        const lay = String(pt.layer);
        const val = Number(pt.open);
        groups[gkey] = groups[gkey] || {};
        groups[gkey][lay] = Math.max(groups[gkey][lay] ?? 0, val);
      }
      for (const [gkey, glays] of Object.entries(groups)) {
        if (!('0' in glays) || !('1' in glays)) {
          probeBad.push(`${sid}@${n} group ${gkey} missing layer ${JSON.stringify(glays)}`);
        } else if (glays['1'] > glays['0'] + 1e-9) {
          probeBad.push(`${sid}@${n} 层序反转 ${gkey} ${JSON.stringify(glays)}`);
        }
      }
      if (n === 25 && !Object.values(groups).some((glays) => (glays['0'] || 0) > (glays['1'] || 0) + 0.01)) {
        probeBad.push(`${sid}@25 无外层先开错峰 ${JSON.stringify(Object.entries(groups).slice(0, 2))}`);
      }
      if (n === 27 && !Object.values(groups).every((glays) => (glays['0'] || 0) >= (glays['1'] || 0) - 1e-9)) {
        probeBad.push(`${sid}@27 外层应>=内层`);
      }
    }
  }
  check(
    '新增 25 种离屏 probe（0/5/8/15/16/22–25/27/30 帧）：0→30 每相邻整数 plantSig 均变、16→30 flowerSig 均变；16 起花头实体出现、22/23 苞壳实色→24 实体隐藏、25 起花心实色并逐档长大；固定周向角=data-angle、外层先开内层后开错峰；叶数/叶路径数（含鞘 6）/叶形类名/花瓣数/小花数与花种配置一致；单子叶只有卷叶尖、双子叶只有顶芽+子叶；全程无实体半透明、无 id、花头与植株在 390×560 探针内不越界；dispose 后无残留',
    probeBad.length === 0,
    probeBad.slice(0, 8).join('; '),
  );

  // 30 种叶形路径组合两两互异（现有 5 种取 probe n=16 叶形 d，新 25 种取上表 frames[16].leafDs）
  const shapeSets = {};
  for (const sid of EXISTING_SPECIES) shapeSets[sid] = [...new Set(probe.existingLeafDs[sid] || [])].sort();
  for (const sid of NEW_SPECIES) shapeSets[sid] = [...new Set(((probeRaw[sid] || {})[16] || {}).leafDs || [])].sort();
  const shapeSigs = Object.values(shapeSets).map((v) => JSON.stringify(v));
  check(
    '30 种叶形路径组合两两互异（现有 5 种 + 新增 25 种，均由 probe n=16 实测 leafDs）',
    Object.keys(shapeSets).length === 30 && new Set(shapeSigs).size === 30 && Object.values(shapeSets).every((v) => v.length >= 1),
    JSON.stringify(Object.fromEntries(Object.entries(shapeSets).map(([k, v]) => [k, v.length]))),
  );

  /* ───────────── 收口：页错误 + 只读守卫 ───────────── */
  const cleanPageErrors = pageErrors.filter((e) => !/favicon/i.test(e));
  check('页面加载/执行零 pageerror（无 favicon 类噪音）', cleanPageErrors.length === 0, cleanPageErrors.slice(0, 5).join(' | '));
  if (!guard.assertClean()) {
    failed++;
    failures.push('只读守卫拦截了写请求');
    console.error('  FAIL 只读守卫拦截了 /rest/v1 写请求');
  }
  await context.close();
} catch (err) {
  failed++;
  failures.push(`组件测试异常：${err && err.stack ? err.stack : err}`);
  console.error('  FAIL 组件测试异常：', err);
} finally {
  if (browser) await browser.close();
  server.close();
}

console.log(`\n== 你们的花注册表组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
