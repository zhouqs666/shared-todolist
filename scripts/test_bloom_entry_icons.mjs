#!/usr/bin/env node
/**
 * 顶栏迷你花图标回归守卫（30 种花 × 4 形态，进 CI Node Regression）。
 *
 * 背景（2026-12-16 测试通道 3.10.18 真机截图）：
 *   铃兰顶栏图标花头糊在右下角、白瓣消失只剩黄点。排查 30 种后发现三类结构性缺陷：
 *     ① bloom-species-kit.js 的 spike/cluster 迷你花内部又写了一次 translate(23,…)，
 *        buildEntryArt 外层还有一次 translate(23,bloomY) scale(…) → 二次平移右偏 +14 单位出框；
 *     ② 径向花头直接缩微主花几何、未按目标尺寸归一化 → 新 25 种宽 35–44 越出 46×46；
 *     ③ 茉莉把 spikeFlower 错配成 radial（花头缩到 10.6×11 融进底色），白花描边对比过低。
 *   这个脚本把「以后新增花种也不能再出现同类问题」变成机器判定：
 *     · 静态：miniBudMarkup / miniBloomMarkup 源码内禁止出现绝对坐标 translate(23,…)
 *       （定位只能在 buildEntryArt 统一施加）；径向归一化/对比度保底函数必须存在。
 *     · 浏览器：用 Playwright 渲染 SPECIES 全部 30 种 × 4 形态（92px 实测 getBBox），断言
 *       每个形态都落在 viewBox 0 0 46 46 内；盛放花头只有一个 data-role=miniFlower、
 *       外层 transform 居中、内部无 translate(23,…)，花头宽高/中心/上下沿落在合理区间
 *       （防右偏、防出框、防缩成小点）；kit 生成的花苞同样不得内部绝对定位。
 *
 * 用法：node scripts/test_bloom_entry_icons.mjs
 * 依赖 Playwright Chromium（CI 在 Node Regression 之前已安装）；只读本地 public/ 静态文件，
 * 不连数据库/后端。仍挂只读守卫 _lib-readonly-guard（脚本涉及浏览器时 check-test-guards 要求）。
 */
import { chromium } from 'playwright';
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardReadOnly } from './_lib-readonly-guard.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');
const KIT = join(PUBLIC, 'js', 'bloom-species-kit.js');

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

/* ───────────────────── ① 静态源码守卫 ───────────────────── */
console.log('=== ① 静态源码守卫：迷你图标只在本地原点绘制 ===');
const kitSrc = readFileSync(KIT, 'utf8');
function sliceBetween(text, startMark, endMark) {
  const a = text.indexOf(startMark);
  const b = text.indexOf(endMark, a + startMark.length);
  if (a < 0 || b < 0) return '';
  return text.slice(a, b);
}
const budFnSrc = sliceBetween(kitSrc, 'export function miniBudMarkup', 'export function miniBloomMarkup');
const bloomFnSrc = sliceBetween(kitSrc, 'export function miniBloomMarkup', 'export function buildEntryArt');
const buildFnSrc = sliceBetween(kitSrc, 'export function buildEntryArt', '/* ───────────────────────── 通用小部件');
check('kit 源码可切出 miniBudMarkup / miniBloomMarkup / buildEntryArt 三段', !!budFnSrc && !!bloomFnSrc && !!buildFnSrc);
const absRe = /translate\(\s*23\s*,/;
check('miniBudMarkup 内无绝对坐标 translate(23,…)（定位只能在 buildEntryArt）', !!budFnSrc && !absRe.test(budFnSrc));
check('miniBloomMarkup 内无绝对坐标 translate(23,…)（防二次平移右偏）', !!bloomFnSrc && !absRe.test(bloomFnSrc));
check('buildEntryArt 统一施加轴心/花苞/花头定位与缩放（axisX + bud/bloom 双 data-role）',
  buildFnSrc.includes('MINI_ENTRY.axisX')
  && buildFnSrc.includes('data-role="miniBud"')
  && buildFnSrc.includes('data-role="miniFlower"')
  && buildFnSrc.includes('scale(${bloomS})'));
check('径向花头归一化与描边对比度保底保留（miniRadialSpan + scale(k) + miniLine）',
  bloomFnSrc.includes('miniRadialSpan(')
  && bloomFnSrc.includes('scale(${k.toFixed(4)})')
  && kitSrc.includes('export function miniLine(')
  && kitSrc.includes('contrastMin:'));
check('穗状/簇生迷你花由 flowerCfg.tiers 同源生成（不再用固定点阵）',
  bloomFnSrc.includes('miniSpikeSeeds(flowerCfg)')
  && bloomFnSrc.includes('miniClusterSeeds(flowerCfg)')
  && kitSrc.includes('function miniTierFlorets('));

{
  const kit = await import('../public/js/bloom-species-kit.js');
  const hexRgb = (h) => {
    const s = String(h || '').replace('#', '');
    return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
  };
  const lum = (rgb) => {
    const f = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  };
  const ratio = (a, b) => { const la = lum(hexRgb(a)), lb = lum(hexRgb(b)); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const pale = kit.miniLine('#b3b08c'); // 铃兰/茉莉白花系原描边（浅底对比 ~2.1，过低）
  const dark = kit.miniLine('#7a2f47');
  check('MINI_ENTRY 布局常量存在（46 画布 / 轴心 23 / 统一目标半径 / 对比度下限）',
    kit.MINI_ENTRY && kit.MINI_ENTRY.viewBox === 46 && kit.MINI_ENTRY.axisX === 23
    && kit.MINI_ENTRY.bloomRadius > 0 && kit.MINI_ENTRY.contrastMin >= 2.5);
  check('白花系浅描边经 miniLine 向暖深色混色到对比度保底，深色描边保持原样',
    pale !== '#b3b08c' && ratio(pale, kit.MINI_ENTRY.bg) >= kit.MINI_ENTRY.contrastMin - 0.01
    && dark === '#7a2f47',
    `pale=${pale} ratio=${ratio(pale, kit.MINI_ENTRY.bg).toFixed(2)} dark=${dark}`);
}

/* ───────────────────── ② 浏览器实测 ───────────────────── */
console.log('=== ② 浏览器实测：30 种 × 4 形态（46×46 viewBox / 花头居中不越界）===');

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

const PAGE_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>bloom entry icon audit</title>
<style>
  body { margin: 0; padding: 16px; background: #fdfbf9; }
  #measure-host { display: block; }
  .cell { display: inline-block; width: 92px; height: 92px; vertical-align: top; }
  .cell svg { display: block; width: 92px; height: 92px; }
</style></head><body><div id="measure-host"></div></body></html>`;

function safeStaticPath(urlPath) {
  const rel = decodeURIComponent(urlPath);
  if (rel === '/' || rel === '/__entry_audit.html') return null;
  const file = normalize(join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + sep)) return false;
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
    if (u.pathname === '/__entry_audit.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : PAGE_HTML);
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
    res.end(String(err && err.message));
  }
});

await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const port = server.address().port;
const origin = `http://127.0.0.1:${port}`;

const STAGES = ['seed', 'sprout', 'bud', 'bloom'];
const VIEW = 46;
const EPS = 0.05;
const HEAD_LIMITS = {
  minW: 12, maxW: 32,
  minH: 14, maxH: 31,
  cxTol: 2.5,
  minCy: 11, maxCy: 25,
  minTop: 2, maxTop: 11.8,
  minBottom: 19, maxBottom: 36,
  minX: 4, maxX: 42,
};
const BUD_LIMITS = {
  minX: 2, maxX: 44,
  minY: 1.2, maxY: 32,
  cxTol: 2.5,
};

const MEASURE_JS = `async () => {
  const boom = await import('/js/bloom.js');
  const SPECIES = boom.SPECIES || {};
  const ids = Object.keys(SPECIES);
  const host = document.getElementById('measure-host');
  const cells = {};
  for (const id of ids) {
    const sp = SPECIES[id];
    for (const stage of ['seed', 'sprout', 'bud', 'bloom']) {
      const st = sp.stages && sp.stages[stage];
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.species = id;
      cell.dataset.stage = stage;
      cell.innerHTML = (st && st.svg) || '';
      host.appendChild(cell);
      cells[id + '::' + stage] = cell;
    }
  }
  const bboxInVb = (el, svg) => {
    const bb = el.getBBox();
    const m = svg.getCTM().inverse().multiply(el.getCTM());
    const xs = [], ys = [];
    for (const [x, y] of [[bb.x, bb.y], [bb.x + bb.width, bb.y], [bb.x, bb.y + bb.height], [bb.x + bb.width, bb.y + bb.height]]) {
      xs.push(m.a * x + m.c * y + m.e);
      ys.push(m.b * x + m.d * y + m.f);
    }
    return {
      x: Math.min(...xs), y: Math.min(...ys),
      w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys),
      right: Math.max(...xs), bottom: Math.max(...ys),
      cx: (Math.min(...xs) + Math.max(...xs)) / 2,
      cy: (Math.min(...ys) + Math.max(...ys)) / 2,
    };
  };
  const out = [];
  for (const id of ids) {
    const sp = SPECIES[id];
    for (const stage of ['seed', 'sprout', 'bud', 'bloom']) {
      const cell = cells[id + '::' + stage];
      const svg = cell.querySelector('svg');
      const rec = {
        id, name: sp.name, stage,
        hasSvg: !!svg,
        viewBox: svg ? svg.getAttribute('viewBox') || '' : '',
        svgBox: null,
        miniFlowerCount: 0,
        miniFlowerTransform: '',
        miniFlowerInnerAbs: 0,
        head: null,
        miniBudCount: 0,
        miniBudTransform: '',
        miniBudInnerAbs: 0,
        bud: null,
      };
      if (svg) {
        const sb = svg.getBBox();
        rec.svgBox = { x: sb.x, y: sb.y, w: sb.width, h: sb.height, right: sb.x + sb.width, bottom: sb.y + sb.height };
        const flowers = svg.querySelectorAll('[data-role="miniFlower"]');
        rec.miniFlowerCount = flowers.length;
        if (flowers.length) {
          const fl = flowers[0];
          rec.miniFlowerTransform = fl.getAttribute('transform') || '';
          rec.miniFlowerInnerAbs = (fl.innerHTML.match(/translate\\(\\s*23\\s*,/g) || []).length;
          rec.head = bboxInVb(fl, svg);
        }
        const buds = svg.querySelectorAll('[data-role="miniBud"]');
        rec.miniBudCount = buds.length;
        if (buds.length) {
          const bd = buds[0];
          rec.miniBudTransform = bd.getAttribute('transform') || '';
          rec.miniBudInnerAbs = (bd.innerHTML.match(/translate\\(\\s*23\\s*,/g) || []).length;
          rec.bud = bboxInVb(bd, svg);
        }
      }
      out.push(rec);
    }
  }
  return out;
}`;

let browser = null;
let records = [];
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  // 只读守卫必须在脚本自己的 route 之前挂载（网络层阻断任何 /rest/v1 写请求）
  const guard = guardReadOnly(page);
  await page.route('**/*', (route) => {
    try {
      const u = new URL(route.request().url());
      if (u.origin === origin) return route.continue();
      return route.abort();
    } catch {
      return route.abort();
    }
  });
  await page.goto(`${origin}/__entry_audit.html`, { waitUntil: 'load' });
  records = await page.evaluate(`(${MEASURE_JS})()`);
  // 结尾收口：若模块求值意外向 Supabase 写了什么，守卫会拦下并让脚本失败
  const guardClean = guard.assertClean();
  if (!guardClean) {
    failed++;
    failures.push('只读守卫拦截到 /rest/v1 写请求');
  }
} finally {
  if (browser) await browser.close();
  await new Promise((resolveClose) => server.close(resolveClose));
}

check('浏览器内可导入 /js/bloom.js 并取得 ≥30 种花（当前 30 种）',
  Array.isArray(records) && records.length >= 30 * 4,
  `records=${Array.isArray(records) ? records.length : typeof records}`);
check('返回记录覆盖全部 4 形态', STAGES.every((s) => records.some((r) => r.stage === s)));

const speciesIds = [...new Set(records.map((r) => r.id))];
const idsWithBloom = speciesIds.filter((id) => records.some((r) => r.id === id && r.stage === 'bloom' && r.miniFlowerCount === 1));
check('每种花盛放形态都有 data-role=miniFlower（30/30）',
  idsWithBloom.length === speciesIds.length && speciesIds.length >= 30,
  `withFlower=${idsWithBloom.length}/${speciesIds.length}`);

const stageProblems = [];
const headProblems = [];
const budProblems = [];
for (const r of records) {
  const tag = `${r.id}.${r.stage}`;
  if (!r.hasSvg || r.viewBox !== '0 0 46 46') {
    stageProblems.push(`${tag} svg/viewBox=${r.viewBox}`);
    continue;
  }
  if (!r.svgBox || !(r.svgBox.w > 1) || !(r.svgBox.h > 1)) {
    stageProblems.push(`${tag} 空画布`);
    continue;
  }
  const b = r.svgBox;
  if (b.x < -EPS || b.y < -EPS || b.right > VIEW + EPS || b.bottom > VIEW + EPS) {
    stageProblems.push(`${tag} 越界 (${b.x.toFixed(2)},${b.y.toFixed(2)})..(${b.right.toFixed(2)},${b.bottom.toFixed(2)})`);
  }
  if (r.stage === 'bloom') {
    const p = [];
    if (r.miniFlowerCount !== 1) p.push(`miniFlower×${r.miniFlowerCount}`);
    if (!/^translate\(23(?:\.\d+)?,\s*[\d.]+\)\s+scale\([\d.]+\)$/.test(r.miniFlowerTransform)) {
      p.push(`外定位=${r.miniFlowerTransform}`);
    }
    if (r.miniFlowerInnerAbs > 0) p.push(`内部出现 ${r.miniFlowerInnerAbs} 处 translate(23,…)（二次平移）`);
    if (!r.head) {
      p.push('无花头包围盒');
    } else {
      const h = r.head;
      if (h.w < HEAD_LIMITS.minW || h.w > HEAD_LIMITS.maxW) p.push(`宽=${h.w.toFixed(2)} 超出 ${HEAD_LIMITS.minW}..${HEAD_LIMITS.maxW}`);
      if (h.h < HEAD_LIMITS.minH || h.h > HEAD_LIMITS.maxH) p.push(`高=${h.h.toFixed(2)} 超出 ${HEAD_LIMITS.minH}..${HEAD_LIMITS.maxH}`);
      if (Math.abs(h.cx - 23) > HEAD_LIMITS.cxTol) p.push(`中心 x=${h.cx.toFixed(2)} 偏离 23`);
      if (h.cy < HEAD_LIMITS.minCy || h.cy > HEAD_LIMITS.maxCy) p.push(`中心 y=${h.cy.toFixed(2)} 超出 ${HEAD_LIMITS.minCy}..${HEAD_LIMITS.maxCy}`);
      if (h.y < HEAD_LIMITS.minTop || h.y > HEAD_LIMITS.maxTop) p.push(`顶边 y=${h.y.toFixed(2)} 超出 ${HEAD_LIMITS.minTop}..${HEAD_LIMITS.maxTop}`);
      if (h.bottom < HEAD_LIMITS.minBottom || h.bottom > HEAD_LIMITS.maxBottom) p.push(`底边 y=${h.bottom.toFixed(2)} 超出 ${HEAD_LIMITS.minBottom}..${HEAD_LIMITS.maxBottom}`);
      if (h.x < HEAD_LIMITS.minX || h.right > HEAD_LIMITS.maxX) p.push(`横向 x=${h.x.toFixed(2)}..${h.right.toFixed(2)} 超出 ${HEAD_LIMITS.minX}..${HEAD_LIMITS.maxX}`);
    }
    if (p.length) headProblems.push(`${tag} ${p.join('; ')}`);
  }
  if (r.stage === 'bud') {
    if (r.miniFlowerCount !== 0) budProblems.push(`${tag} 不应含 miniFlower`);
    if (r.miniBudCount > 1) budProblems.push(`${tag} miniBud×${r.miniBudCount}`);
    if (r.miniBudCount === 1) {
      const p = [];
      if (!/^translate\(23(?:\.\d+)?,\s*[\d.]+\)$/.test(r.miniBudTransform)) p.push(`外定位=${r.miniBudTransform}`);
      if (r.miniBudInnerAbs > 0) p.push(`内部出现 ${r.miniBudInnerAbs} 处 translate(23,…)`);
      if (!r.bud) {
        p.push('无花苞包围盒');
      } else {
        const bb = r.bud;
        if (bb.x < BUD_LIMITS.minX || bb.right > BUD_LIMITS.maxX) p.push(`横向 ${bb.x.toFixed(2)}..${bb.right.toFixed(2)}`);
        if (bb.y < BUD_LIMITS.minY || bb.bottom > BUD_LIMITS.maxY) p.push(`纵向 ${bb.y.toFixed(2)}..${bb.bottom.toFixed(2)}`);
        if (Math.abs((bb.x + bb.right) / 2 - 23) > BUD_LIMITS.cxTol) p.push(`中心 x=${((bb.x + bb.right) / 2).toFixed(2)} 偏离 23`);
      }
      if (p.length) budProblems.push(`${tag} ${p.join('; ')}`);
    }
  }
}

check(`全部 ${records.length} 个形态落在 0 0 46 46 viewBox 内（无越界）`, stageProblems.length === 0, stageProblems.slice(0, 6).join(' | '));
check('盛放花头：居中/不偏右/不越界/尺寸归一/贴茎顶、内部无二次平移', headProblems.length === 0, headProblems.slice(0, 6).join(' | '));
check('花苞形态：无 miniFlower，kit 花苞居中且内部无二次平移', budProblems.length === 0, budProblems.slice(0, 6).join(' | '));

const OLD_FIVE = new Set(['rose', 'tulip', 'lily', 'sunflower', 'bellflower']);
const kitBudSpecies = records.filter((r) => r.stage === 'bud' && r.miniBudCount === 1).map((r) => r.id);
const kitBudMissing = speciesIds.filter((id) => !OLD_FIVE.has(id) && !kitBudSpecies.includes(id));
check('新增花种（kit 生成，当前 25 种）花苞均带 data-role=miniBud 并受统一布局约束',
  kitBudSpecies.length >= 25 && kitBudMissing.length === 0,
  `kitBudSpecies=${kitBudSpecies.length} missing=${kitBudMissing.join(',')}`);

console.log(`\n结果：${passed} 通过，${failed} 失败`);
if (failed > 0) {
  console.error('\n失败项：');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('全部通过：30 种顶栏迷你图标 4 形态位置/尺寸/居中/边界守卫 OK');
