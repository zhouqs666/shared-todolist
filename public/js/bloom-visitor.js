/**
 * 你们的花 · 来访者玩法纯逻辑（2026-12-26）
 *
 * 职责边界（与 Canvas 动效层约定）：
 *   · 本模块只放「纯函数 + 文案 + 出场时段判定」，不读 DOM、不发请求、不依赖 bloom.js；
 *   · 玩法层（bloom.js）是访客生命周期与持久化的唯一决策者：今天有没有客人（服务端快照
 *     visitor.present）、谁先放走（bloom_release_visitor 原子占用）、余温（服务端按 24h 过滤）。
 *   · 动效层只做无状态表现：出现 / 播退场并回调 / 强制移除 / 静态重绘 —— 见 bloom.js 的
 *     setBloomVisitorFx(adapter) 钩子协议；动效层不自动重生、不决定是否再来。
 *
 * 服务端口径（supabase/migration-bloom-visitors.sql）：
 *   P = 35% + 今日照料次数(≤3)×2% + floor(养分/3)×1% → 35%–51%
 *   共享月度保底 10 / 封顶 15；每日骰按 (房间, 日期) 固定；先点先得；余温保留最近 1 条约 24h。
 */

/** 客人种类（与 SQL bloom_state.visitor_kind CHECK 一致） */
export const VISITOR_KINDS = Object.freeze(['butterfly', 'firefly', 'sparrow']);

export const VISITOR_NAMES = Object.freeze({
  butterfly: '蝴蝶',
  firefly: '萤火虫',
  sparrow: '寒雀',
});

export function visitorName(kind) {
  return VISITOR_NAMES[kind] || '';
}

/**
 * 该类访客在当前四时场景是否处于「合适时段」（与 bloom.js 的 autoTime/autoSeason 同口径）。
 *   蝴蝶：春/夏 非夜（清晨/白天/黄昏）
 *   萤火虫：夏/秋 夜晚（秋天的命中日因此在夜里出场）
 *   寒雀：冬 非夜
 *   scene = { time: 'dawn'|'day'|'dusk'|'night', season: 'spring'|'summer'|'autumn'|'winter' }
 */
export function visitorSlotVisible(kind, scene) {
  const time = scene && scene.time;
  const season = scene && scene.season;
  if (!time || !season) return false;
  const night = time === 'night';
  if (kind === 'butterfly') return (season === 'spring' || season === 'summer') && !night;
  if (kind === 'firefly') return (season === 'summer' || season === 'autumn') && night;
  if (kind === 'sparrow') return season === 'winter' && !night;
  return false;
}

/** 放走时给放走者的一句轻文案（沿用原彩蛋三句轮换；不含百分比/计数） */
export const VISITOR_LEAVE_LINES = Object.freeze({
  butterfly: Object.freeze([
    '蝴蝶扇了扇翅膀，飞走了。',
    '嘘，它去别处报信了。',
    '春天停在指尖，又轻轻飞走。',
  ]),
  firefly: Object.freeze([
    '萤火虫亮了一下，像一句没说出口的话。',
    '抓不住也没关系，它记得你。',
    '夜色里的一小盏灯。',
  ]),
  sparrow: Object.freeze([
    '寒雀抖了抖翅膀，飞走了。',
    '它把冬天叫醒了。',
    '啾的一声，雪从枝头落下。',
  ]),
});

export function visitorLeaveLine(kind, index) {
  const arr = VISITOR_LEAVE_LINES[kind];
  if (!arr || !arr.length) return '';
  const n = Number.isFinite(Number(index)) ? Math.floor(Number(index)) : 0;
  return arr[((n % arr.length) + arr.length) % arr.length];
}

/** 余温小痕迹：蝴蝶留花瓣、萤火虫留未熄金光、寒雀留羽毛（DOM 元素，不画进 Canvas） */
export function visitorWarmthAria(kind) {
  if (kind === 'butterfly') return '蝴蝶留下的花瓣';
  if (kind === 'firefly') return '萤火虫留下的微光';
  if (kind === 'sparrow') return '寒雀留下的羽毛';
  return '访客留下的余温';
}

/** 轻点余温读到的一句温柔话（带放走人的名字） */
export function visitorWarmthLine(kind, name) {
  const n = name || 'ta';
  if (kind === 'butterfly') return `${n} 放走了蝴蝶，一片花瓣还落在风里。`;
  if (kind === 'firefly') return `${n} 放走了萤火虫，那一点金光还没熄。`;
  if (kind === 'sparrow') return `${n} 放走了寒雀，一根羽毛留在枝头。`;
  return `${n} 来过花房。`;
}

/** 两人同框时另一伴看到的轻提示：XX 放走了蝴蝶 */
export function visitorReleaseHint(kind, name) {
  const n = name || 'ta';
  const k = visitorName(kind);
  return k ? `${n} 放走了${k}` : `${n} 来过花房`;
}

/** 对方进花房看到余温时的一次轻提示（带放走人名字） */
export function visitorWarmthHint(kind, name) {
  const base = visitorReleaseHint(kind, name);
  return base.endsWith('。') ? base : `${base}。`;
}

/** 从服务端快照的 visitor 字段判断当前是否应显示可点访客（只做纯判定，DOM 由 bloom.js 管） */
export function visitorPresentKind(visitor, scene) {
  if (!visitor || typeof visitor !== 'object') return '';
  if (!visitor.present || !VISITOR_KINDS.includes(visitor.kind)) return '';
  return visitorSlotVisible(visitor.kind, scene) ? visitor.kind : '';
}

/** 余温结构规范化：{ kind, by, at } 或 null */
export function visitorWarmthOf(visitor) {
  const w = visitor && visitor.warmth;
  if (!w || typeof w !== 'object') return null;
  if (!VISITOR_KINDS.includes(w.kind) || !w.by) return null;
  const at = Number(w.at);
  return Number.isFinite(at) && at > 0 ? { kind: w.kind, by: String(w.by), at } : null;
}

/**
 * 照料轮播里的访客痕迹文案（含蓄留白，每种 3 句；第 0 句为原句，三句顺序固定）。
 * 只在服务端 visitor.warmth 非空（另一伴放走且 24h 内）时由 bloom.js 取用；不写人名/时间/指令。
 */
export const VISITOR_TRACE_LINES = Object.freeze({
  butterfly: Object.freeze([
    '花瓣上好像还留着一点风',
    '叶尖好像还轻轻晃着',
    '花蕊上好像还留着一点甜',
  ]),
  firefly: Object.freeze([
    '夜里好像多亮过一小盏灯',
    '草叶间好像还留着一点光',
    '夜色好像比刚才软了一点',
  ]),
  sparrow: Object.freeze([
    '枝头的雪好像被谁踩过',
    '枝桠好像还轻轻弹着',
    '枝上好像还留着一点暖',
  ]),
});

/** FNV-1a：与 bloom.js 的 hashStr 同口径，按 kind + '|' + releasedAt 确定性取句 */
function traceHash(str) {
  let h = 2166136261;
  const s = String(str == null ? '' : str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** 同一条痕迹（kind + releasedAt）确定性取一句；未知种类返回空串 */
export function visitorTraceLine(kind, at) {
  const arr = VISITOR_TRACE_LINES[kind];
  if (!arr || !arr.length) return '';
  const n = Number(at);
  const seed = `${kind}|${Number.isFinite(n) ? Math.floor(n) : 0}`;
  return arr[traceHash(seed) % arr.length];
}
