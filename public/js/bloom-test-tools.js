/**
 * 你们的花 · 测试渠道专用：花房「季节 / 时段 / 访客」切换面板（2026-12-27）
 *
 * 目的：真机最终验收四时场景、Canvas 动效与来访者玩法时，不必等真实时间 / 随机访客：
 *   · 季节：春 / 夏 / 秋 / 冬（覆盖 bloom.js effectiveScene().season）
 *   · 时段：清晨 / 白天 / 黄昏 / 夜晚（覆盖 effectiveScene().time）
 *   · 访客：无 / 蝴蝶 / 萤火虫 / 寒雀（调用测试库专用 RPC bloom_visitor_test_set 钉死今日访客）
 *   · 每行「真实」清空该维度覆盖，跟随设备真实日期时间
 *
 * 生效范围（双重门禁，生产零影响）：
 *   · 仅测试渠道包（isTestChannel()：测试包主默认连测试库）且当前处于测试环境（isTestEnv()）——
 *     生产渠道包 / 生产环境不挂载、不渲染、不读取 localStorage 覆盖，不发起任何请求；
 *   · 季节/时段覆盖持久化在 localStorage['bloom_test_scene']（仅测试渠道 + 测试环境读写）。
 *
 * 停用方式（发布生产前，勿删除：后续测试环境仍需复用）：
 *   在 public/js/bloom.js 顶部把带 `[测试渠道专用·花房测试工具]` 标记的 import 行注释掉即可
 *   （bloom.js 内两处调用用 `typeof ... === 'function'` 兜底，注释 import 后自动失效）；
 *   public/js/db.js 的 bloomVisitorTestSet 与 public/css/style.css 的 `.bloom-testctl` 区块
 *   可一并注释。
 */

import { isTestChannel, isTestEnv } from './env-switch.js';
import { db } from './db.js';

export const TEST_SCENE_STORAGE_KEY = 'bloom_test_scene';

const SEASON_ITEMS = [
  { id: 'auto', label: '真实' },
  { id: 'spring', label: '春' },
  { id: 'summer', label: '夏' },
  { id: 'autumn', label: '秋' },
  { id: 'winter', label: '冬' },
];

const TIME_ITEMS = [
  { id: 'auto', label: '真实' },
  { id: 'dawn', label: '清晨' },
  { id: 'day', label: '白天' },
  { id: 'dusk', label: '黄昏' },
  { id: 'night', label: '夜晚' },
];

const VISITOR_ITEMS = [
  { id: 'none', label: '无' },
  { id: 'butterfly', label: '蝴蝶' },
  { id: 'firefly', label: '萤火虫' },
  { id: 'sparrow', label: '寒雀' },
];

const SEASON_IDS = SEASON_ITEMS.map((item) => item.id);
const TIME_IDS = TIME_ITEMS.map((item) => item.id);
const VISITOR_IDS = VISITOR_ITEMS.map((item) => item.id);

function testToolsActive() {
  try {
    return !!(isTestChannel() && isTestEnv());
  } catch (_e) {
    return false;
  }
}

function emptyOverride() {
  return { season: '', time: '' };
}

function sanitize(raw) {
  const out = emptyOverride();
  if (!raw || typeof raw !== 'object') return out;
  if (SEASON_IDS.includes(raw.season) && raw.season !== 'auto') out.season = raw.season;
  if (TIME_IDS.includes(raw.time) && raw.time !== 'auto') out.time = raw.time;
  return out;
}

let overrideLoaded = false;
let overrideCache = emptyOverride();

function loadOverride() {
  if (overrideLoaded) return overrideCache;
  overrideLoaded = true;
  try {
    const raw = localStorage.getItem(TEST_SCENE_STORAGE_KEY);
    overrideCache = sanitize(raw ? JSON.parse(raw) : null);
  } catch (_e) {
    overrideCache = emptyOverride();
  }
  return overrideCache;
}

function saveOverride(next) {
  overrideCache = sanitize(next);
  overrideLoaded = true;
  try {
    if (overrideCache.season || overrideCache.time) {
      localStorage.setItem(TEST_SCENE_STORAGE_KEY, JSON.stringify(overrideCache));
    } else {
      localStorage.removeItem(TEST_SCENE_STORAGE_KEY);
    }
  } catch (_e) { /* localStorage 不可用时仅本页内存生效 */ }
  return overrideCache;
}

/** 读取当前测试场景覆盖（供 bloom.js 的 effectiveScene 合并；非测试渠道/环境恒返回 null） */
export function readTestSceneOverride() {
  if (!testToolsActive()) return null;
  const ov = loadOverride();
  if (!ov.season && !ov.time) return null;
  const out = {};
  if (ov.season) out.season = ov.season;
  if (ov.time) out.time = ov.time;
  return out;
}

/** 清除全部场景覆盖（跟随真实日期时间） */
export function resetTestSceneOverride() {
  return saveOverride(emptyOverride());
}

function createEl(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function createChip(kind, item) {
  const chip = createEl('button', 'bloom-testctl__chip', item.label);
  chip.type = 'button';
  chip.dataset.testKind = kind;
  chip.dataset.testVal = item.id;
  chip.setAttribute('aria-pressed', 'false');
  return chip;
}

/**
 * 挂载测试面板（仅测试渠道 + 测试环境；返回句柄或 null）。
 * api: { getVisitorKind, onSceneChange, applyTestVisitorSnapshot, showHint }
 */
export function mountBloomTestTools(stageEl, api) {
  if (!testToolsActive() || !stageEl) return null;
  if (stageEl.querySelector('[data-role="testSceneToggle"]')) return null;
  const top = stageEl.querySelector('.bloom-stage__top') || stageEl;
  const opts = api || {};

  const toggle = createEl('button', 'bloom-testctl__toggle', '场景测试');
  toggle.type = 'button';
  toggle.dataset.role = 'testSceneToggle';
  toggle.setAttribute('aria-label', '测试工具：切换季节、时段与访客');
  toggle.setAttribute('aria-expanded', 'false');

  const panel = createEl('div', 'bloom-testctl');
  panel.dataset.role = 'testPanel';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', '测试场景切换');
  panel.hidden = true;

  const rows = [
    ['季节', 'season', SEASON_ITEMS],
    ['时段', 'time', TIME_ITEMS],
    ['访客', 'visitor', VISITOR_ITEMS],
  ];
  rows.forEach(([label, kind, items]) => {
    const row = createEl('div', 'bloom-testctl__row');
    row.appendChild(createEl('span', 'bloom-testctl__label', label));
    const chips = createEl('div', 'bloom-testctl__chips');
    items.forEach((item) => {
      chips.appendChild(createChip(kind, item));
    });
    row.appendChild(chips);
    panel.appendChild(row);
  });
  panel.appendChild(createEl('div', 'bloom-testctl__note',
    '仅测试环境可见 · 访客需匹配季节/时段：蝴蝶 春夏非夜 / 萤火虫 夏秋夜 / 寒雀 冬非夜'));

  function currentVisitorKind() {
    try {
      if (typeof opts.getVisitorKind === 'function') {
        const k = opts.getVisitorKind();
        if (k && VISITOR_IDS.includes(k)) return k;
      }
    } catch (_e) { /* ignore */ }
    return 'none';
  }

  function refresh() {
    const ov = loadOverride();
    const visitorKind = currentVisitorKind();
    panel.querySelectorAll('[data-test-kind]').forEach((chip) => {
      const kind = chip.dataset.testKind;
      const val = chip.dataset.testVal;
      let on = false;
      if (kind === 'season') on = val === 'auto' ? !ov.season : ov.season === val;
      else if (kind === 'time') on = val === 'auto' ? !ov.time : ov.time === val;
      else if (kind === 'visitor') on = val === visitorKind;
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.classList.toggle('is-on', !!open);
    if (open) refresh();
  }

  toggle.addEventListener('click', () => { setOpen(panel.hidden); });

  panel.addEventListener('click', (e) => {
    const chip = e.target && e.target.closest ? e.target.closest('[data-test-kind]') : null;
    if (!chip || !panel.contains(chip)) return;
    const kind = chip.dataset.testKind;
    const val = chip.dataset.testVal;
    if (kind === 'season' || kind === 'time') {
      const cur = loadOverride();
      const next = { season: cur.season, time: cur.time };
      next[kind] = (val === 'auto' || next[kind] === val) ? '' : val;
      saveOverride(next);
      refresh();
      if (typeof opts.onSceneChange === 'function') opts.onSceneChange();
      return;
    }
    if (kind !== 'visitor') return;
    const visitorChips = [...panel.querySelectorAll('[data-test-kind="visitor"]')];
    if (visitorChips.some((c) => c.disabled)) return;
    visitorChips.forEach((c) => { c.disabled = true; });
    const target = val === 'none' ? null : val;
    db.bloomVisitorTestSet(target)
      .then((data) => {
        if (typeof opts.applyTestVisitorSnapshot === 'function') opts.applyTestVisitorSnapshot(data);
      })
      .catch(() => {
        if (typeof opts.showHint === 'function') opts.showHint('测试访客设置失败，请重试');
      })
      .finally(() => {
        visitorChips.forEach((c) => { c.disabled = false; });
        refresh();
      });
  });

  top.appendChild(toggle);
  stageEl.appendChild(panel);
  refresh();
  return {
    toggle,
    panel,
    refresh,
    destroy() {
      if (toggle.parentNode) toggle.parentNode.removeChild(toggle);
      if (panel.parentNode) panel.parentNode.removeChild(panel);
    },
  };
}
