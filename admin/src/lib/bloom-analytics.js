/**
 * 花房使用分析聚合（纯函数，无 React / 无网络依赖，便于 Node 回归测试）
 *
 * 两类数据：
 *   1. 花房互动点击：来自 events 表的 `bloom_egg_clicked`（客户端埋点，props.type）
 *      · 每次打开花房每种互动只记 1 次（客户端 trackEggClick 去重）
 *      · 精确到人：按 user_id 分列统计；时间范围支持近 7 天 / 近 30 天 / 累计
 *      · 展示「最近一次点击」的时间与点击者；核心四种固定展示（星星/蝴蝶/萤火虫/寒雀），
 *        其余历史/测试类型（如 warmth 余温）仅在有记录时追加展示
 *   2. 花房来访到达：来自 bloom_visitor_arrivals（服务端 bloom_get_state 判定到达时落库）
 *      · 一天最多 1 行（day 主键），共享房间事件、不归因到个人
 *      · 按种类 / 月份 / 累计汇总，并给出最近来访与最近明细
 */

export const BLOOM_DAY_MS = 24 * 3600 * 1000;

export const BLOOM_EGG_TYPES = [
  { type: 'star', label: '星星' },
  { type: 'butterfly', label: '蝴蝶' },
  { type: 'firefly', label: '萤火虫' },
  { type: 'sparrow', label: '寒雀' },
];

export const BLOOM_EGG_EXTRA_LABELS = {
  warmth: '余温（测试/历史）',
};

export const BLOOM_CLICK_RANGES = [
  { key: '7d', label: '近 7 天', ms: 7 * BLOOM_DAY_MS },
  { key: '30d', label: '近 30 天', ms: 30 * BLOOM_DAY_MS },
  { key: 'all', label: '累计', ms: null },
];

export const BLOOM_VISITOR_KINDS = [
  { kind: 'butterfly', label: '蝴蝶' },
  { kind: 'firefly', label: '萤火虫' },
  { kind: 'sparrow', label: '寒雀' },
];

export const BLOOM_KIND_LABELS = Object.fromEntries(
  BLOOM_VISITOR_KINDS.map((k) => [k.kind, k.label]),
);

/** 时间范围起点（毫秒）；all 返回 null */
export function clickRangeStart(rangeKey, now = Date.now()) {
  const def = BLOOM_CLICK_RANGES.find((r) => r.key === rangeKey);
  if (!def || def.ms === null) return null;
  return now - def.ms;
}

/**
 * 汇总花房互动点击。
 * @param {Array<{user_id?: string, server_ts?: string, props?: {type?: string}}>} clicks
 * @param {string[]} userIds 固定列顺序（profiles 里的两个账号，已排除看板账号自己）
 * @param {'7d'|'30d'|'all'} rangeKey
 * @param {number} [now]
 */
export function buildBloomClickSummary(clicks, userIds, rangeKey, now = Date.now()) {
  const users = Array.isArray(userIds) ? userIds : [];
  const start = clickRangeStart(rangeKey, now);
  const allowedUsers = new Set(users);
  const found = new Map();

  for (const click of clicks || []) {
    if (!click) continue;
    const type = click.props && click.props.type ? String(click.props.type) : '';
    if (!type) continue;
    const uid = click.user_id;
    if (!uid || !allowedUsers.has(uid)) continue;
    const ts = new Date(click.server_ts).getTime();
    if (Number.isNaN(ts)) continue;
    if (start !== null && ts < start) continue;

    if (!found.has(type)) {
      const counts = {};
      for (const u of users) counts[u] = 0;
      found.set(type, { counts, total: 0, last: null });
    }
    const entry = found.get(type);
    entry.counts[uid] += 1;
    entry.total += 1;
    if (!entry.last || ts > entry.last.ts) {
      entry.last = { ts, userId: uid };
    }
  }

  const coreTypes = BLOOM_EGG_TYPES.map((t) => t.type);
  const ordered = [
    ...coreTypes,
    ...Array.from(found.keys()).filter((t) => !coreTypes.includes(t)).sort(),
  ];
  const rows = ordered.map((type) => {
    const core = BLOOM_EGG_TYPES.find((t) => t.type === type);
    const entry = found.get(type);
    return {
      type,
      label: core ? core.label : (BLOOM_EGG_EXTRA_LABELS[type] || type),
      counts: users.map((u) => (entry ? entry.counts[u] : 0)),
      total: entry ? entry.total : 0,
      last: entry ? entry.last : null,
    };
  });

  return {
    rows,
    total: rows.reduce((sum, r) => sum + r.total, 0),
    rangeStart: start,
  };
}

/**
 * 汇总花房来访到达日志。
 * @param {Array<{day?: string, kind?: string, arrived_at?: string, month_key?: string}>} arrivals
 */
export function buildArrivalSummary(arrivals) {
  const kindStats = new Map(
    BLOOM_VISITOR_KINDS.map((k) => [k.kind, {
      kind: k.kind,
      label: k.label,
      total: 0,
      last: null,
    }]),
  );
  const months = new Map();
  const recent = [];
  let total = 0;
  let last = null;

  for (const row of arrivals || []) {
    if (!row || !row.day) continue;
    const day = String(row.day).slice(0, 10);
    const kind = row.kind;
    if (!kindStats.has(kind)) continue;
    const month = String(row.month_key || day).slice(0, 7);
    const normalized = { day, kind, arrived_at: row.arrived_at || null, month };

    total += 1;
    const ks = kindStats.get(kind);
    ks.total += 1;
    if (!ks.last || day > ks.last.day) ks.last = normalized;

    if (!months.has(month)) {
      months.set(month, {
        month,
        counts: Object.fromEntries(BLOOM_VISITOR_KINDS.map((k) => [k.kind, 0])),
        total: 0,
      });
    }
    const m = months.get(month);
    m.counts[kind] += 1;
    m.total += 1;

    recent.push(normalized);
    if (!last || day > last.day) last = normalized;
  }

  const kindRows = BLOOM_VISITOR_KINDS.map((k) => kindStats.get(k.kind));
  const monthRows = Array.from(months.values()).sort((a, b) => b.month.localeCompare(a.month));
  recent.sort((a, b) => b.day.localeCompare(a.day));

  return {
    total,
    kindRows,
    last,
    months: monthRows,
    recent: recent.slice(0, 30),
  };
}
