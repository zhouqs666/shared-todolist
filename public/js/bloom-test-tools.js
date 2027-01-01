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
 *   · 拖动：「场景测试」按钮为拖拽把手，按住拖动整块控件（按钮 + 面板一起移动，clamp 在舞台内），
 *     位移存 localStorage['bloom_test_panel_pos']（仅测试渠道 + 测试环境读写，关闭重开保持）；
 *     轻点仍开合面板（拖动结束抑制一次 click）；双击按钮复位到默认位置且不改变开合状态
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
export const TEST_PANEL_POS_STORAGE_KEY = 'bloom_test_panel_pos';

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

function sanitizePanelPos(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const dx = Number(raw.dx);
  const dy = Number(raw.dy);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return null;
  return {
    dx: Math.round(dx * 10) / 10,
    dy: Math.round(dy * 10) / 10,
  };
}

/**
 * 读取场景测试控件拖拽位移（相对默认位置的 dx/dy 像素；仅测试渠道 + 测试环境生效，
 * 非测试渠道/环境不读 localStorage 恒返回 null）。
 */
export function readTestPanelPos() {
  if (!testToolsActive()) return null;
  try {
    const raw = localStorage.getItem(TEST_PANEL_POS_STORAGE_KEY);
    return raw ? sanitizePanelPos(JSON.parse(raw)) : null;
  } catch (_e) {
    return null;
  }
}

function saveTestPanelPos(pos) {
  if (!testToolsActive()) return null;
  const next = sanitizePanelPos(pos);
  try {
    if (next) localStorage.setItem(TEST_PANEL_POS_STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(TEST_PANEL_POS_STORAGE_KEY);
  } catch (_e) { /* localStorage 不可用时仅本页内存生效 */ }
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
  toggle.setAttribute('title', '拖动移动整块测试面板 · 双击复位');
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
    + ' · 跨日行模拟自然日（明日/后天看 00:00 收空枝）；重播轮播重播照料与访客痕迹；重复点访客 chip 重播入场'
    + ' · 拖动「场景测试」按钮移动整块面板，双击按钮复位位置'));

  const EDGE = 4;
  const DRAG_THRESHOLD = 4;
  let pos = readTestPanelPos();
  let metrics = null;
  let drag = null;
  let suppressClickUntil = 0;
  let suppressTimer = 0;
  let lastClick = { at: 0, openBefore: false };
  let dblResetAt = 0;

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

  // 测量默认布局基线（暂时清掉内联位移，同步读回后在调用方立即恢复；同任务内无绘制闪烁）
  function measureLayout() {
    const sr = stageEl.getBoundingClientRect();
    if (sr.width < 2 || sr.height < 2) return null;
    const tLeft = toggle.style.left;
    const tTop = toggle.style.top;
    const tRight = toggle.style.right;
    const pLeft = panel.style.left;
    const pTop = panel.style.top;
    const pTf = panel.style.transform;
    const pVis = panel.style.visibility;
    const wasHidden = panel.hidden;
    toggle.style.left = '';
    toggle.style.top = '';
    toggle.style.right = '';
    panel.style.left = '';
    panel.style.top = '';
    panel.style.transform = '';
    if (wasHidden) {
      panel.style.visibility = 'hidden';
      panel.hidden = false;
    }
    const tr = toggle.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    if (wasHidden) {
      panel.hidden = true;
      panel.style.visibility = pVis;
    }
    toggle.style.left = tLeft;
    toggle.style.top = tTop;
    toggle.style.right = tRight;
    panel.style.left = pLeft;
    panel.style.top = pTop;
    panel.style.transform = pTf;
    metrics = {
      stageW: sr.width,
      stageH: sr.height,
      toggleW: tr.width,
      toggleH: tr.height,
      toggleBaseLeft: tr.left - sr.left,
      toggleBaseTop: tr.top - sr.top,
      panelW: pr.width,
      panelH: pr.height,
      panelBaseLeft: pr.left - sr.left,
      panelBaseTop: pr.top - sr.top,
    };
    return metrics;
  }

  // 位移 clamp：整块（按钮 + 展开时的面板）始终留在舞台内；面板收起时只约束按钮
  function clampPanelPos(dx, dy, includePanel) {
    const m = metrics;
    if (!m) return { dx, dy };
    let minDx = EDGE - m.toggleBaseLeft;
    let maxDx = m.stageW - EDGE - m.toggleW - m.toggleBaseLeft;
    let minDy = EDGE - m.toggleBaseTop;
    let maxDy = m.stageH - EDGE - m.toggleH - m.toggleBaseTop;
    if (includePanel) {
      minDx = Math.max(minDx, EDGE - m.panelBaseLeft);
      maxDx = Math.min(maxDx, m.stageW - EDGE - m.panelW - m.panelBaseLeft);
      minDy = Math.max(minDy, EDGE - m.panelBaseTop);
      maxDy = Math.min(maxDy, m.stageH - EDGE - m.panelH - m.panelBaseTop);
    }
    if (minDx > maxDx) { const mid = (minDx + maxDx) / 2; minDx = mid; maxDx = mid; }
    if (minDy > maxDy) { const mid = (minDy + maxDy) / 2; minDy = mid; maxDy = mid; }
    const cx = dx < minDx ? minDx : dx > maxDx ? maxDx : dx;
    const cy = dy < minDy ? minDy : dy > maxDy ? maxDy : dy;
    return { dx: cx, dy: cy };
  }

  function applyPanelPos() {
    if (!metrics) measureLayout();
    const m = metrics;
    if (!m) return;
    const custom = !!(pos && (Math.abs(pos.dx) > 0.05 || Math.abs(pos.dy) > 0.05));
    if (!custom) {
      toggle.style.left = '';
      toggle.style.top = '';
      toggle.style.right = '';
      panel.style.left = '';
      panel.style.top = '';
      panel.style.transform = '';
      toggle.classList.remove('is-moved');
      panel.classList.remove('is-moved');
      return;
    }
    const p = clampPanelPos(pos.dx, pos.dy, !panel.hidden);
    toggle.style.left = `${(m.toggleBaseLeft + p.dx).toFixed(1)}px`;
    toggle.style.top = `${(m.toggleBaseTop + p.dy).toFixed(1)}px`;
    toggle.style.right = 'auto';
    panel.style.left = `${(m.panelBaseLeft + p.dx).toFixed(1)}px`;
    panel.style.top = `${(m.panelBaseTop + p.dy).toFixed(1)}px`;
    panel.style.transform = 'none';
    toggle.classList.add('is-moved');
    panel.classList.add('is-moved');
    pos = p;
  }

  function resetPanelPos() {
    pos = null;
    saveTestPanelPos(null);
    applyPanelPos();
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.classList.toggle('is-on', !!open);
    if (open) refresh();
    applyPanelPos();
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

  function onDragMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const mx = e.clientX - drag.startX;
    const my = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(mx, my) < DRAG_THRESHOLD) return;
      drag.moved = true;
      toggle.classList.add('is-dragging');
      panel.classList.add('is-dragging');
    }
    if (e.cancelable) e.preventDefault();
    if (!metrics) measureLayout();
    pos = clampPanelPos(drag.baseDx + mx, drag.baseDy + my, !panel.hidden);
    applyPanelPos();
  }

  function endDrag(e) {
    if (!drag) return;
    if (e && e.pointerId != null && e.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = null;
    toggle.classList.remove('is-dragging');
    panel.classList.remove('is-dragging');
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
    if (moved) {
      // 拖动结束后的那次 click 是拖拽副产物：抑制掉，不切换面板开合
      if (suppressTimer) clearTimeout(suppressTimer);
      suppressClickUntil = performance.now() + 120;
      suppressTimer = setTimeout(() => {
        suppressTimer = 0;
        suppressClickUntil = 0;
      }, 120);
      const saved = saveTestPanelPos(pos);
      if (saved) pos = saved;
      else { pos = null; applyPanelPos(); }
    }
  }

  function onDragStart(e) {
    if (e.button != null && e.button !== 0) return;
    if (drag) return;
    if (suppressTimer) {
      clearTimeout(suppressTimer);
      suppressTimer = 0;
    }
    suppressClickUntil = 0;
    drag = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseDx: pos ? pos.dx : 0,
      baseDy: pos ? pos.dy : 0,
      moved: false,
    };
    window.addEventListener('pointermove', onDragMove, { passive: false });
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  }

  function onLayoutResize() {
    if (!stageEl.isConnected) return;
    measureLayout();
    applyPanelPos();
  }

  toggle.addEventListener('pointerdown', onDragStart);
  toggle.addEventListener('click', (e) => {
    const now = performance.now();
    if (suppressClickUntil && now <= suppressClickUntil) {
      suppressClickUntil = 0;
      if (suppressTimer) {
        clearTimeout(suppressTimer);
        suppressTimer = 0;
      }
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (lastClick.at && now - lastClick.at < 330) {
      // 快速双击：第二次 click 还原到双击前的开合状态并复位位置，避免来回开合
      e.preventDefault();
      const openBefore = lastClick.openBefore;
      lastClick.at = 0;
      dblResetAt = now;
      resetPanelPos();
      setOpen(openBefore);
      return;
    }
    lastClick = { at: now, openBefore: !panel.hidden };
    setOpen(panel.hidden);
  });
  toggle.addEventListener('dblclick', (e) => {
    e.preventDefault();
    const now = performance.now();
    if (now - dblResetAt < 500) return;
    // 慢速双击（两次 click 间隔超过阈值）：两次开合已互相抵消，这里只复位位置
    lastClick.at = 0;
    resetPanelPos();
  });

  window.addEventListener('resize', onLayoutResize);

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
  measureLayout();
  applyPanelPos();
  return {
    toggle,
    panel,
    refresh,
    destroy() {
      if (suppressTimer) clearTimeout(suppressTimer);
      window.removeEventListener('resize', onLayoutResize);
      window.removeEventListener('pointermove', onDragMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      if (toggle.parentNode) toggle.parentNode.removeChild(toggle);
      if (panel.parentNode) panel.parentNode.removeChild(panel);
    },
  };
}
