/**
 * 你们的花 · 测试渠道专用：花房「季节 / 时段 / 访客」切换面板（2026-12-27）
 *
 * 目的：真机最终验收四时场景、Canvas 动效与来访者玩法时，不必等真实时间 / 随机访客：
 *   · 季节：春 / 夏 / 秋 / 冬（覆盖 bloom.js effectiveScene().season）
 *   · 时段：清晨 / 白天 / 黄昏 / 夜晚（覆盖 effectiveScene().time）
 *   · 访客：无 / 蝴蝶 / 萤火虫 / 寒雀（调用测试库专用 RPC bloom_visitor_test_set 钉死今日访客）
 *   · 余温：蝴蝶 / 萤火虫 / 寒雀（模拟「另一伴放走了它」：复用 bloom_visitor_test_set 的
 *     p_released_by / p_released_at，写入另一伴 uid 与当前时间；服务端只对非放走者返回 warmth，
 *     本账号进花房即看到余温 DOM 与轻提示，轻点余温读到带另一伴名字的话——单机单账号即可验收
 *     「另一伴轻点读带名字的话」）
 *   · 跨日：今日 / 明日 / 后天（写 localStorage['bloom_test_day'] 绝对日期 YYYY-MM-DD，覆盖
 *     bloom.js 的 Asia/Shanghai 自然日判定，用于模拟 00:00 收空枝与跨日不显示；「今日」移除覆盖）
 *   · 轮播：重播轮播（调 api.replayCare 重新播放照料/访客痕迹轮播，便于反复验收)
 *   · 重复点已选中的访客/余温 chip 会重新置位并由 bloom.js 强制重建访客，重播入场一拍
 *   · 每行「真实」清空该维度覆盖，跟随设备真实日期时间；再次点击已选中的季节/时段 chip
 *     保持选中（不清空覆盖）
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
export const TEST_DAY_STORAGE_KEY = 'bloom_test_day';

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

// 余温行：模拟「另一伴放走了 {蝴蝶|萤火虫|寒雀}」，点击即写 released_by=另一伴 + released_at=当前时间
const WARMTH_ITEMS = [
  { id: 'butterfly', label: '蝴蝶' },
  { id: 'firefly', label: '萤火虫' },
  { id: 'sparrow', label: '寒雀' },
];
const WARMTH_IDS = WARMTH_ITEMS.map((item) => item.id);

const DAY_ITEMS = [
  { id: '0', label: '今日' },
  { id: '1', label: '明日' },
  { id: '2', label: '后天' },
];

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
  const out = saveOverride(emptyOverride());
  saveTestDayOverride('');
  return out;
}

function sanitizeDay(raw) {
  const s = String(raw == null ? '' : raw).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

/** Asia/Shanghai 自然日 YYYY-MM-DD（按绝对毫秒取日期） */
function shanghaiDayOf(ms) {
  return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * 读取跨日覆盖（YYYY-MM-DD；仅测试渠道 + 测试环境生效，非测试渠道/环境不读 localStorage 恒返回 null）。
 * 每次实测 localStorage（不缓存），便于 E2E/脚本直接写入 bloom_test_day 后即时生效；异常不外抛。
 */
export function readTestDayOverride() {
  if (!testToolsActive()) return null;
  try {
    const day = sanitizeDay(localStorage.getItem(TEST_DAY_STORAGE_KEY));
    return day || null;
  } catch (_e) {
    return null;
  }
}

function saveTestDayOverride(day) {
  const next = sanitizeDay(day);
  try {
    if (next) localStorage.setItem(TEST_DAY_STORAGE_KEY, next);
    else localStorage.removeItem(TEST_DAY_STORAGE_KEY);
  } catch (_e) { /* localStorage 不可用时仅本次不生效 */ }
  return next;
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
  if (kind === 'warmth') chip.setAttribute('aria-label', `模拟另一伴放走${item.label}`);
  return chip;
}

/**
 * 挂载测试面板（仅测试渠道 + 测试环境；返回句柄或 null）。
 * api: { getVisitorKind, getPartnerId, getUserId, onSceneChange, applyTestVisitorSnapshot, replayCare, showHint }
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
    ['余温', 'warmth', WARMTH_ITEMS],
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
  // 跨日行：用 data-test-day 与访客/余温 chip 区分，保持既有 17 个 [data-test-kind] 契约不变
  const dayRow = createEl('div', 'bloom-testctl__row');
  dayRow.appendChild(createEl('span', 'bloom-testctl__label', '跨日'));
  const dayChips = createEl('div', 'bloom-testctl__chips');
  DAY_ITEMS.forEach((item) => {
    const chip = createEl('button', 'bloom-testctl__chip', item.label);
    chip.type = 'button';
    chip.dataset.testDay = item.id;
    chip.setAttribute('aria-pressed', 'false');
    dayChips.appendChild(chip);
  });
  dayRow.appendChild(dayChips);
  panel.appendChild(dayRow);
  // 轮播行：重播照料/访客痕迹轮播（只重播展示，不写 care_events）
  const actRow = createEl('div', 'bloom-testctl__row');
  actRow.appendChild(createEl('span', 'bloom-testctl__label', '轮播'));
  const actChips = createEl('div', 'bloom-testctl__chips');
  const replayChip = createEl('button', 'bloom-testctl__chip', '重播轮播');
  replayChip.type = 'button';
  replayChip.dataset.testAct = 'replayCare';
  actChips.appendChild(replayChip);
  actRow.appendChild(actChips);
  panel.appendChild(actRow);
  panel.appendChild(createEl('div', 'bloom-testctl__note',
    '仅测试环境可见 · 访客需匹配季节/时段：蝴蝶 春夏非夜 / 萤火虫 夏秋夜 / 寒雀 冬非夜'
    + ' · 余温行模拟另一伴放走（点舞台余温读带名字的话）'
    + ' · 跨日行模拟自然日（明日/后天看 00:00 收空枝）；重播轮播重播照料与访客痕迹；重复点访客 chip 重播入场'));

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
    const dayOv = loadOverrideDay();
    panel.querySelectorAll('[data-test-day]').forEach((chip) => {
      const off = Math.max(0, Math.floor(Number(chip.dataset.testDay) || 0));
      const want = off > 0 ? shanghaiDayOf(Date.now() + off * 86400000) : '';
      chip.setAttribute('aria-pressed', dayOv === want ? 'true' : 'false');
    });
  }

  function loadOverrideDay() {
    try {
      return sanitizeDay(localStorage.getItem(TEST_DAY_STORAGE_KEY));
    } catch (_e) {
      return '';
    }
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.classList.toggle('is-on', !!open);
    if (open) refresh();
  }

  function asyncChips() {
    return [...panel.querySelectorAll('[data-test-kind="visitor"], [data-test-kind="warmth"]')];
  }

  function setAsyncBusy(busy) {
    asyncChips().forEach((c) => { c.disabled = !!busy; });
  }

  async function resolvePartnerId() {
    try {
      if (typeof opts.getPartnerId === 'function') {
        const pid = opts.getPartnerId();
        if (pid) return String(pid);
      }
    } catch (_e) { /* ignore */ }
    // 兜底：profiles 中排除自己与 admin，取另一人（测试库仅 e2e-alpha / e2e-beta / admin）
    try {
      const profs = await db.listProfiles();
      let meId = '';
      try {
        if (typeof opts.getUserId === 'function') meId = String(opts.getUserId() || '');
      } catch (_e) { meId = ''; }
      const other = (profs || []).find((p) => p && p.id
        && String(p.id) !== meId
        && String(p.username || '').toLowerCase() !== 'admin');
      return other ? String(other.id) : '';
    } catch (_e) {
      return '';
    }
  }

  toggle.addEventListener('click', () => { setOpen(panel.hidden); });

  panel.addEventListener('click', (e) => {
    const tgt = e.target;
    const dayChip = tgt && tgt.closest ? tgt.closest('[data-test-day]') : null;
    if (dayChip && panel.contains(dayChip)) {
      const off = Math.max(0, Math.floor(Number(dayChip.dataset.testDay) || 0));
      saveTestDayOverride(off > 0 ? shanghaiDayOf(Date.now() + off * 86400000) : '');
      refresh();
      if (typeof opts.onSceneChange === 'function') opts.onSceneChange();
      return;
    }
    const actChip = tgt && tgt.closest ? tgt.closest('[data-test-act]') : null;
    if (actChip && panel.contains(actChip)) {
      if (actChip.dataset.testAct === 'replayCare' && typeof opts.replayCare === 'function') {
        opts.replayCare();
      }
      return;
    }
    const chip = tgt && tgt.closest ? tgt.closest('[data-test-kind]') : null;
    if (!chip || !panel.contains(chip)) return;
    const kind = chip.dataset.testKind;
    const val = chip.dataset.testVal;
    if (kind === 'season' || kind === 'time') {
      const cur = loadOverride();
      const next = { season: cur.season, time: cur.time };
      next[kind] = val === 'auto' ? '' : val;
      saveOverride(next);
      refresh();
      if (typeof opts.onSceneChange === 'function') opts.onSceneChange();
      return;
    }
    if (kind !== 'visitor' && kind !== 'warmth') return;
    const chips = asyncChips();
    if (chips.some((c) => c.disabled)) return;
    chips.forEach((c) => { c.disabled = true; });
    if (kind === 'visitor') {
      const target = val === 'none' ? null : val;
      db.bloomVisitorTestSet(target)
        .then((data) => {
          if (typeof opts.applyTestVisitorSnapshot === 'function') opts.applyTestVisitorSnapshot(data);
        })
        .catch(() => {
          if (typeof opts.showHint === 'function') opts.showHint('测试访客设置失败，请重试');
        })
        .finally(() => {
          setAsyncBusy(false);
          refresh();
        });
      return;
    }
    if (!WARMTH_IDS.includes(val)) {
      setAsyncBusy(false);
      return;
    }
    // 余温行：模拟「另一伴放走了 {蝴蝶|萤火虫|寒雀}」——写另一伴 uid + 当前时间；
    // 服务端 bloom_get_state 只对非放走者返回 warmth，本账号随即看到余温与带名字的话。
    resolvePartnerId()
      .then((partnerId) => {
        if (!partnerId) {
          if (typeof opts.showHint === 'function') opts.showHint('未找到另一伴账号，无法模拟');
          return null;
        }
        return db.bloomVisitorTestSet(val, {
          releasedBy: partnerId,
          releasedAt: new Date().toISOString(),
        }).then((data) => {
          if (typeof opts.applyTestVisitorSnapshot === 'function') opts.applyTestVisitorSnapshot(data);
        });
      })
      .catch(() => {
        if (typeof opts.showHint === 'function') opts.showHint('模拟另一伴放走失败，请重试');
      })
      .finally(() => {
        setAsyncBusy(false);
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
