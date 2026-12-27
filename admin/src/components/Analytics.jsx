import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../auth/AuthContext.jsx';
import {
  BLOOM_CLICK_RANGES,
  BLOOM_KIND_LABELS,
  BLOOM_VISITOR_KINDS,
  buildArrivalSummary,
  buildBloomClickSummary,
} from '../lib/bloom-analytics.js';

/**
 * 使用分析（行为埋点）
 *
 * 数据源：`events` 表。
 * 权限：本页依赖当前登录账号是「看板账号」（app_metadata.role = 'admin'）——
 *   普通账号的 SELECT 会被 RLS 过滤成 0 行，页面会明确提示，而不是显示一张空表。
 *
 * 口径：
 *   · 时间窗按 **server_ts**（客户端时钟可能漂，看板排序/分桶一律用服务端时间）
 *   · 本期 = 最近 7 天；上期 = 再往前 7 天（环比 = (本期-上期)/上期）
 *   · 一次拉 14 天原始行在前端聚合：两人 × 每天几十条 = 千级规模，
 *     比在 PostgREST 上拼多次聚合查询简单得多，也不会有多次往返的时序差
 *
 * 为什么按「维度」拆行（2026-12-07）：
 *   原来所有 `ui_click` 聚成一行「点击入口 N」—— `element_id` 这个维度整个丢了，
 *   看板上分不出「加待办」还是「开图鉴」。数据其实是全的，问题只出在聚合方式。
 *   现在对枚举小、能改变判断的 props 键拆行（见 EVENT_DIMENSION），
 *   行显示成「点击入口 · 点击添加待办按钮（＋）」。
 */

const DAY_MS = 24 * 3600 * 1000;
const WEEK_MS = 7 * DAY_MS;
const ANALYTICS_PAGE_SIZE = 1000;
const ANALYTICS_MAX_PAGES = 50;

/**
 * 分页拉取全部行（PostgREST 默认单次最多 1000 行）。
 * 用于「累计」口径的点击明细与到达日志；按实际返回行数推进游标，
 * 即使服务端 max_rows 配得更小也不会漏行。超过 50 页（5 万行）返回 truncated。
 */
async function fetchAllPaged(makeQuery) {
  const rows = [];
  let from = 0;
  for (let page = 0; page < ANALYTICS_MAX_PAGES; page++) {
    const { data, error } = await makeQuery().range(from, from + ANALYTICS_PAGE_SIZE - 1);
    if (error) return { rows, error, truncated: false };
    const batch = data ?? [];
    if (batch.length === 0) return { rows, error: null, truncated: false };
    rows.push(...batch);
    from += batch.length;
  }
  return { rows, error: null, truncated: true };
}

/**
 * 事件清单。
 * 用途只有两个：给「零事件功能」判定提供全集；给「两人对比」一个稳定的展示顺序。
 * 新事件只往后加，不改名（改名 = 历史数据断层）。
 */
const KNOWN_EVENTS = [
  'app_opened',
  'session_end',
  'todo_created',
  'todo_completed',
  'todo_uncompleted',
  'todo_edited',
  'todo_deleted',
  'todo_pinned',
  'todo_unpinned',
  'comment_added',
  'comment_liked',
  'reaction_added',
  'image_attached',
  'blindbox_opened',
  'sticker_unlocked',
  'reveal_card_viewed',
  'memorial_card_viewed',
  'note_compose_opened',
  'note_draft_started',
  'note_sent',
  'note_read',
  'reminder_set',
  'reminder_fired',
  'update_applied',
  'ui_click',
  'bloom_opened',
  'bloom_closed',
  'bloom_fed',
  'bloom_archived',
  'bloom_seedbag_opened',
  'bloom_book_opened',
  'bloom_showcase_viewed',
  'bloom_showcase_replayed',
  'bloom_gift_sheet_opened',
  'bloom_gift_sent',
  'bloom_gift_viewed',
  'bloom_gift_accepted',
  'bloom_egg_clicked',
];

const EVENT_LABELS = {
  app_opened: '打开 App',
  session_end: '结束一次使用',
  todo_created: '新建待办',
  todo_completed: '完成待办',
  todo_uncompleted: '取消完成',
  todo_edited: '编辑待办',
  todo_deleted: '删除待办',
  todo_pinned: '置顶待办',
  todo_unpinned: '取消置顶',
  comment_added: '发留言',
  comment_liked: '给留言贴爱心',
  reaction_added: '贴表情',
  image_attached: '配图',
  blindbox_opened: '开盲盒',
  sticker_unlocked: '解锁贴纸',
  reveal_card_viewed: '复看卡片',
  memorial_card_viewed: '看纪念卡',
  note_compose_opened: '打开写信面板',
  note_draft_started: '开始写心里话',
  note_sent: '发出心里话',
  note_read: '读到心里话',
  reminder_set: '设置提醒',
  reminder_fired: '提醒弹出',
  update_applied: '热更生效',
  ui_click: '点击入口',
  bloom_opened: '打开花房',
  bloom_closed: '关闭花房',
  bloom_fed: '浇灌/施肥',
  bloom_archived: '收进花谱',
  bloom_seedbag_opened: '开种子袋',
  bloom_species_chosen: '选种（历史）',
  bloom_book_opened: '打开花谱',
  bloom_showcase_viewed: '赏花',
  bloom_showcase_replayed: '重播盛开',
  bloom_gift_sheet_opened: '打开送花面板',
  bloom_gift_sent: '送出花礼',
  bloom_gift_viewed: '看到收花卡',
  bloom_gift_accepted: '收下花礼',
  bloom_egg_clicked: '点彩蛋',
};

/**
 * 维度键：这个事件按 props 里的哪个键拆开看。
 *
 * 只收「枚举小、看了能改变判断」的键。刻意不收的：
 *   · image_attached.count —— 数值型，按它拆会碎成一堆 1/2/3 行，没有信息量
 *   · update_applied.from_version/to_version —— 版本组合多，拆完比事件本身还长
 *   · app_opened.from —— 目前只有 cold_start 一个值，拆了等于没拆
 */
const EVENT_DIMENSION = {
  ui_click: 'element_id',
  todo_created: 'from',
  todo_uncompleted: 'via',
  reaction_added: 'type',
  blindbox_opened: 'rarity',
  sticker_unlocked: 'series',
  reveal_card_viewed: 'rarity',
  reminder_set: 'scope',
  bloom_fed: 'type',
  bloom_opened: 'phase',
  bloom_book_opened: 'via',
  bloom_gift_sheet_opened: 'reason',
  bloom_gift_sent: 'via',
  bloom_gift_accepted: 'via',
  bloom_egg_clicked: 'type',
};

/** 入口 id → 中文名（id 与 public/ 里 data-track 的值一一对应） */
const ELEMENT_LABELS = {
  'auth.submit': '登录提交',
  'sticker.entry': '开图鉴',
  'shell.avatar': '点头像',
  'add.intent': '点击添加待办按钮（＋）',
  'add.fab': '加待办（FAB）（历史）',
  'add.attach': '添加面板配图',
  'add.submit': '添加面板提交（历史）',
  'todo.checkbox': '勾选待办（历史）',
  'env.entry': '切换环境',
};

/**
 * 维度值中文名。缺省时原样显示 —— emoji（reaction_added.type）、
 * 系列名（sticker_unlocked.series）、稀有度（rarity）本身就是可读的。
 */
const DIM_VALUE_LABELS = {
  ui_click: ELEMENT_LABELS,
  todo_created: { fab: 'FAB 添加', offline_replay: '离线补发' },
  todo_uncompleted: { card: '卡片勾选', toast: '撤销 Toast', menu: '长按菜单' },
  reminder_set: { both: '两人都响', self: '只提醒我', partner: '只提醒 ta' },
  bloom_fed: { water: '浇水', fertilizer: '施肥' },
  bloom_opened: { planted: '生长中', seedbag: '待开种子袋', done: '终局' },
  bloom_book_opened: { icon: '花谱图标', bubble: '入口气泡', done: '终局主按钮' },
  bloom_gift_sheet_opened: {
    ok: '可送', not_bloomed: '未盛开', daily_limit: '今日已送',
    unopened: '对方未拆', no_partner: '未绑定伴侣', unavailable: '不可用',
  },
  bloom_gift_sent: { showcase: '赏花页送花', gift_reveal: '收花卡回送' },
  bloom_gift_accepted: { accept: '收下', again: '回送' },
  bloom_egg_clicked: { star: '星星', butterfly: '蝴蝶', firefly: '萤火虫', sparrow: '寒雀', warmth: '余温' },
};

/** 行分隔符：用不可见字符，避免与事件名/维度值本身冲突 */
const ROW_SEP = '\u0000';

function dimOf(row) {
  const key = EVENT_DIMENSION[row.name];
  if (!key) return '';
  const v = row.props && row.props[key];
  if (v === undefined || v === null || v === '') return '';
  return String(v);
}

function rowKeyOf(row) {
  return `${row.name}${ROW_SEP}${dimOf(row)}`;
}

function splitRowKey(key) {
  const i = key.indexOf(ROW_SEP);
  return { name: key.slice(0, i), dim: key.slice(i + 1) };
}

function labelOf(name, dim) {
  const base = EVENT_LABELS[name] || '';
  if (!dim) return base;
  const zh = (DIM_VALUE_LABELS[name] || {})[dim] || dim;
  return `${base} · ${zh}`;
}

/** 事件列展示：无维度只显示事件名，有维度显示「事件名 · 维度值」 */
function codeOf(name, dim) {
  return dim ? `${name} · ${dim}` : name;
}

const pct = (cur, prev) => {
  if (!prev) return cur ? '新增' : '—';
  const d = ((cur - prev) / prev) * 100;
  return `${d >= 0 ? '+' : ''}${d.toFixed(0)}%`;
};

const pad2 = (n) => String(n).padStart(2, '0');
/** 本地自然日键（YYYY-MM-DD），用于按 server_ts 的自然日分桶 */
function dayKeyOf(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
/** 本地时间展示（YYYY-MM-DD HH:mm） */
function fmtDateTime(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return `${dayKeyOf(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export default function Analytics() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [profileIds, setProfileIds] = useState([]);
  const [dailyEvent, setDailyEvent] = useState('all');
  const [clickRows, setClickRows] = useState([]);
  const [clickRange, setClickRange] = useState('7d');
  const [clickError, setClickError] = useState('');
  const [clickTruncated, setClickTruncated] = useState(false);
  const [arrivalRows, setArrivalRows] = useState([]);
  const [arrivalError, setArrivalError] = useState('');
  const [arrivalTruncated, setArrivalTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [emptyHint, setEmptyHint] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      setClickRows([]);
      setClickError('');
      setClickTruncated(false);
      setArrivalRows([]);
      setArrivalError('');
      setArrivalTruncated(false);
      const since = new Date(Date.now() - 14 * DAY_MS).toISOString();

      const { data: events, error: evErr } = await supabase
        .from('events')
        .select('name, user_id, app_version, platform, env, server_ts, props')
        .gte('server_ts', since)
        .order('server_ts', { ascending: false })
        .limit(5000);

      if (evErr) {
        // 42501 / 权限不足 = 当前账号不是看板账号（或 RLS 还没应用）
        if (cancelled) return;
        setError(
          /permission|policy|42501/i.test(evErr.message)
            ? '当前账号没有读取埋点数据的权限（需要 app_metadata.role = admin 的看板账号）'
            : `加载失败：${evErr.message}`
        );
        setLoading(false);
        return;
      }

      if (cancelled) return;
      setRows(events ?? []);
      if (!events || events.length === 0) {
        setEmptyHint('最近 14 天没有任何事件。可能原因：账号无权限（被 RLS 过滤成 0 行）、或 App 尚未产生埋点。');
      }

      // 顺序固定（created_at 升序 + id 兜底）：两个人列不随当期 events 的 user_id 变化
      const { data: ps } = await supabase
        .from('profiles')
        .select('id, username, display_name, created_at')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true });
      // 排除当前登录的看板账号自己（分析看板）：它只用来读埋点数据，不产生事件，
      // 放进「两个人」的列里只会多出一列永远为 0 的干扰项（2026-12-17）。
      const selfId = user?.id;
      const map = {};
      const ids = [];
      for (const p of ps ?? []) {
        if (selfId && p.id === selfId) continue;
        map[p.id] = p.display_name || p.username || String(p.id).slice(0, 8);
        ids.push(p.id);
      }
      if (cancelled) return;
      setProfiles(map);
      setProfileIds(ids);

      // 花房专属数据：点击明细（全部历史，供 7 天/30 天/累计切换）与到达日志
      // 这两项失败不阻塞主看板（例如迁移尚未应用到当前库时到访表不存在）
      const [clicksRes, arrivalsRes] = await Promise.all([
        fetchAllPaged(() => supabase
          .from('events')
          .select('user_id, server_ts, props')
          .eq('name', 'bloom_egg_clicked')
          .order('server_ts', { ascending: false })
          .order('id', { ascending: false })),
        fetchAllPaged(() => supabase
          .from('bloom_visitor_arrivals')
          .select('day, kind, arrived_at, month_key')
          .order('day', { ascending: false })),
      ]);
      if (cancelled) return;

      if (clicksRes.error) {
        setClickError(
          /permission|policy|42501/i.test(clicksRes.error.message)
            ? '当前账号没有读取花房点击埋点的权限（需要 app_metadata.role = admin 的看板账号）'
            : `加载失败：${clicksRes.error.message}`
        );
      } else {
        setClickRows(clicksRes.rows);
        setClickTruncated(clicksRes.truncated);
      }

      if (arrivalsRes.error) {
        const msg = arrivalsRes.error.message || '';
        setArrivalError(
          /PGRST205|schema cache|does not exist|42P01/i.test(msg)
            ? '来访到达日志表尚未创建：请先在当前数据库执行 supabase/migration-bloom-visitor-arrivals.sql'
            : /permission|policy|42501/i.test(msg)
              ? '当前账号没有读取来访到达日志的权限（需要看板账号，或迁移/RLS 尚未应用）'
              : `加载失败：${msg}`
        );
      } else {
        setArrivalRows(arrivalsRes.rows);
        setArrivalTruncated(arrivalsRes.truncated);
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  const stats = useMemo(() => {
    const now = Date.now();
    const inThis = (r) => now - new Date(r.server_ts).getTime() <= WEEK_MS;
    const inPrev = (r) => {
      const age = now - new Date(r.server_ts).getTime();
      return age > WEEK_MS && age <= 2 * WEEK_MS;
    };

    // 两个口径并行维护：
    //   rowCounts —— 按「事件 + 维度」拆（表格用）
    //   nameCounts —— 只按事件名（零事件判定用，不关心维度）
    const rowCounts = {};
    const prevRowCounts = {};
    const nameCounts = {};
    for (const r of rows) {
      if (inThis(r)) {
        const key = rowKeyOf(r);
        rowCounts[key] = (rowCounts[key] || 0) + 1;
        nameCounts[r.name] = (nameCounts[r.name] || 0) + 1;
      } else if (inPrev(r)) {
        const key = rowKeyOf(r);
        prevRowCounts[key] = (prevRowCounts[key] || 0) + 1;
      }
    }

    // 1. Top 20（按「事件 + 维度」的行计数；上期同口径用于环比）
    const top = Object.entries(rowCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([key, cur]) => {
        const { name, dim } = splitRowKey(key);
        return { key, name, dim, cur, prev: prevRowCounts[key] || 0 };
      });

    // 2. 两人对比：行 × user_id
    // 列固定为 profiles 里的两个账号（顺序稳定）；某人不活跃也保留该列并显示 0
    const userIds = profileIds;
    const matrix = {};
    for (const r of rows) {
      if (!inThis(r)) continue;
      const key = rowKeyOf(r);
      if (!matrix[key]) matrix[key] = {};
      matrix[key][r.user_id] = (matrix[key][r.user_id] || 0) + 1;
    }
    // 顺序：先按事件清单顺序（保证同一功能的维度行挨着），同事件内按总次数降序
    const orderOf = (name) => {
      const i = KNOWN_EVENTS.indexOf(name);
      return i < 0 ? KNOWN_EVENTS.length : i;
    };
    const compareRows = Object.entries(matrix)
      .map(([key, m]) => {
        const { name, dim } = splitRowKey(key);
        const counts = userIds.map((u) => m[u] || 0);
        return { key, name, dim, counts, total: counts.reduce((a, b) => a + b, 0) };
      })
      .sort((a, b) => orderOf(a.name) - orderOf(b.name) || b.total - a.total);

    // 3. 按版本
    const byVersion = {};
    for (const r of rows) {
      if (!inThis(r)) continue;
      const v = r.app_version || '(未知)';
      byVersion[v] = (byVersion[v] || 0) + 1;
    }
    const versions = Object.entries(byVersion).sort((a, b) => b[1] - a[1]);

    // 4. 零事件功能（按事件名判定，不看维度）
    const zero = KNOWN_EVENTS.filter((e) => !nameCounts[e]);

    return { nameCounts, top, userIds, compareRows, versions, zero };
  }, [rows, profileIds]);

  // 5. 按人按天的使用频率（最近 7 个自然日；按 server_ts 分桶；支持事件筛选）
  const daily = useMemo(() => {
    const today = new Date();
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      d.setDate(d.getDate() - i);
      days.push(dayKeyOf(d));
    }
    const daySet = new Set(days);
    const counts = {};
    for (const day of days) {
      counts[day] = {};
      for (const uid of profileIds) counts[day][uid] = 0;
    }
    const summary = {};
    for (const uid of profileIds) {
      summary[uid] = { seenDays: new Set(), total: 0, lastTs: null };
    }
    const filterName = dailyEvent === 'all' ? null : dailyEvent;
    for (const r of rows) {
      if (filterName && r.name !== filterName) continue;
      if (!summary[r.user_id]) continue;
      const d = new Date(r.server_ts);
      if (Number.isNaN(d.getTime())) continue;
      const key = dayKeyOf(d);
      if (!daySet.has(key)) continue;
      counts[key][r.user_id] += 1;
      summary[r.user_id].seenDays.add(key);
      summary[r.user_id].total += 1;
      const t = d.getTime();
      if (summary[r.user_id].lastTs === null || t > summary[r.user_id].lastTs) {
        summary[r.user_id].lastTs = t;
      }
    }
    const summaryRows = profileIds.map((uid) => ({
      id: uid,
      activeDays: summary[uid].seenDays.size,
      total: summary[uid].total,
      lastUsed: summary[uid].lastTs === null ? '—' : fmtDateTime(summary[uid].lastTs),
    }));
    return { days, counts, summaryRows };
  }, [rows, profileIds, dailyEvent]);

  const clickSummary = useMemo(
    () => buildBloomClickSummary(clickRows, profileIds, clickRange),
    [clickRows, profileIds, clickRange],
  );
  const arrivalSummary = useMemo(() => buildArrivalSummary(arrivalRows), [arrivalRows]);
  const clickRangeLabel = (BLOOM_CLICK_RANGES.find((r) => r.key === clickRange) || {}).label || clickRange;

  const totalThis = Object.values(stats.nameCounts).reduce((a, b) => a + b, 0);
  const nameOf = (id) => profiles[id] || String(id).slice(0, 8);

  if (loading) return <div className="analytics-hint">加载中…</div>;

  return (
    <div className="analytics" data-testid="analytics">
      {error && <div className="analytics-error">{error}</div>}
      {emptyHint && !error && <div className="analytics-hint">{emptyHint}</div>}

      <p className="analytics-meta">
        数据窗口：最近 14 天（本期 7 天 / 上期 7 天）｜ 本期事件总数 <strong>{totalThis}</strong> 条
        ｜ 时间口径以服务端时间为准 ｜ 带「·」的行按事件属性拆分
        （花房互动点击可切 7 天 / 30 天 / 累计；花房来访统计为全部历史）
      </p>

      {/* ===== 0a. 花房互动点击（按人 × 类型；数据源 events.bloom_egg_clicked）===== */}
      <section className="analytics-section" data-testid="bloom-egg-clicks">
        <h2>花房互动点击（按人 × 类型）</h2>
        <p className="analytics-note">
          数据源 <code>events.bloom_egg_clicked</code>（<code>props.type</code>）｜口径：每次打开花房每种互动只记 1 次（连点不重复），精确到人；生产渠道余温已关闭，仅测试/历史数据会出现 warmth。
        </p>
        <div className="analytics-tabs" role="tablist" aria-label="花房互动点击时间范围">
          {BLOOM_CLICK_RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              role="tab"
              aria-selected={clickRange === r.key}
              className={`analytics-tab ${clickRange === r.key ? 'is-active' : ''}`}
              data-testid={`bloom-click-range-${r.key}`}
              onClick={() => setClickRange(r.key)}
            >
              {r.label}
            </button>
          ))}
        </div>
        {clickError ? (
          <div className="analytics-warning">{clickError}</div>
        ) : profileIds.length === 0 ? (
          <p className="analytics-hint">未读取到 profiles 账号。</p>
        ) : (
          <>
            <div className="analytics-table-wrap">
              <table className="analytics-table" data-testid="bloom-egg-click-table">
                <thead>
                  <tr>
                    <th>互动元素</th>
                    {profileIds.map((u) => (
                      <th key={u} className="num">{nameOf(u)}</th>
                    ))}
                    <th className="num">合计</th>
                    <th>最近点击</th>
                  </tr>
                </thead>
                <tbody>
                  {clickSummary.rows.map((r) => (
                    <tr key={r.type} data-testid={`bloom-click-row-${r.type}`}>
                      <td>
                        <code>{r.type}</code>
                        <span className="analytics-label">{r.label}</span>
                      </td>
                      {r.counts.map((c, i) => (
                        <td key={i} className="num">{c}</td>
                      ))}
                      <td className="num">{r.total}</td>
                      <td>{r.last ? `${nameOf(r.last.userId)} · ${fmtDateTime(r.last.ts)}` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="analytics-hint" data-testid="bloom-click-summary">
              {clickSummary.total === 0
                ? `所选范围（${clickRangeLabel}）内没有花房互动点击记录：0 表示未点。`
                : `所选范围（${clickRangeLabel}）内共 ${clickSummary.total} 次点击（每次打开花房每种最多 1 次）。`}
            </p>
            {clickTruncated && (
              <div className="analytics-warning">点击事件超过 50,000 条，当前只统计最近拉取的部分。</div>
            )}
          </>
        )}
      </section>

      {/* ===== 0b. 花房来访统计（服务端到达日志）===== */}
      <section className="analytics-section" data-testid="bloom-visitor-arrivals">
        <h2>花房来访统计（服务端判定到达）</h2>
        <p className="analytics-note">
          数据源 <code>bloom_visitor_arrivals</code>｜口径：服务端在登录 / 回前台 / 打开花房等读取养花状态时懒评估当日来访（Asia/Shanghai 自然日），到达才落库；一天最多 1 位、重复读取不重复记；当天没人打开 App / 未触发读取则不评估、不产生记录。来访属于两人共享的花房，不归因到个人。
        </p>
        {arrivalError ? (
          <div className="analytics-warning">{arrivalError}</div>
        ) : (
          <>
            <div className="analytics-cards">
              <div className="analytics-card">
                <div className="analytics-card__label">累计来访</div>
                <div className="analytics-card__value" data-testid="bloom-arrival-total">{arrivalSummary.total}</div>
                <div className="analytics-card__sub">天（一天最多 1 位）</div>
              </div>
              <div className="analytics-card">
                <div className="analytics-card__label">最近来访</div>
                <div className="analytics-card__value analytics-card__value--sm">
                  {arrivalSummary.last
                    ? `${arrivalSummary.last.day} · ${BLOOM_KIND_LABELS[arrivalSummary.last.kind] || arrivalSummary.last.kind}`
                    : '—'}
                </div>
                <div className="analytics-card__sub">
                  {arrivalSummary.last?.arrived_at ? fmtDateTime(arrivalSummary.last.arrived_at) : '暂无到达记录'}
                </div>
              </div>
              <div className="analytics-card">
                <div className="analytics-card__label">覆盖月份</div>
                <div className="analytics-card__value">{arrivalSummary.months.length}</div>
                <div className="analytics-card__sub">
                  {arrivalSummary.months.length
                    ? `${arrivalSummary.months[arrivalSummary.months.length - 1].month} ~ ${arrivalSummary.months[0].month}`
                    : '—'}
                </div>
              </div>
            </div>
            {arrivalSummary.total === 0 ? (
              <p className="analytics-hint" data-testid="bloom-arrival-empty">
                暂无来访到达记录。注意：只有有人打开 App / 花房等触发服务端读取养花状态时才会评估当日来访；未触发的日子不会产生到达日志。
              </p>
            ) : (
              <>
                <h3 className="analytics-subtitle">按种类（累计）</h3>
                <div className="analytics-table-wrap">
                  <table className="analytics-table" data-testid="bloom-arrival-kind-table">
                    <thead>
                      <tr>
                        <th>种类</th>
                        <th className="num">累计次数</th>
                        <th className="num">占比</th>
                        <th>最近来访日期</th>
                      </tr>
                    </thead>
                    <tbody>
                      {arrivalSummary.kindRows.map((k) => (
                        <tr key={k.kind} data-testid={`bloom-arrival-kind-${k.kind}`}>
                          <td>
                            <code>{k.kind}</code>
                            <span className="analytics-label">{k.label}</span>
                          </td>
                          <td className="num">{k.total}</td>
                          <td className="num">
                            {arrivalSummary.total ? `${((k.total / arrivalSummary.total) * 100).toFixed(0)}%` : '—'}
                          </td>
                          <td>
                            {k.last
                              ? `${k.last.day}${k.last.arrived_at ? ` ${fmtDateTime(k.last.arrived_at).slice(-5)}` : ''}`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                      <tr>
                        <td><strong>合计</strong></td>
                        <td className="num"><strong>{arrivalSummary.total}</strong></td>
                        <td className="num">100%</td>
                        <td>{arrivalSummary.last ? arrivalSummary.last.day : '—'}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <h3 className="analytics-subtitle">按月统计</h3>
                <div className="analytics-table-wrap analytics-scroll">
                  <table className="analytics-table" data-testid="bloom-arrival-month-table">
                    <thead>
                      <tr>
                        <th>月份</th>
                        {BLOOM_VISITOR_KINDS.map((k) => (
                          <th key={k.kind} className="num">{k.label}</th>
                        ))}
                        <th className="num">合计</th>
                      </tr>
                    </thead>
                    <tbody>
                      {arrivalSummary.months.map((m) => (
                        <tr key={m.month}>
                          <td><code>{m.month}</code></td>
                          {BLOOM_VISITOR_KINDS.map((k) => (
                            <td key={k.kind} className="num">{m.counts[k.kind]}</td>
                          ))}
                          <td className="num">{m.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <h3 className="analytics-subtitle">最近 30 条到达明细</h3>
                <div className="analytics-table-wrap analytics-scroll">
                  <table className="analytics-table" data-testid="bloom-arrival-recent-table">
                    <thead>
                      <tr>
                        <th>到达日</th>
                        <th>种类</th>
                        <th>服务端到达时间</th>
                      </tr>
                    </thead>
                    <tbody>
                      {arrivalSummary.recent.map((r) => (
                        <tr key={r.day}>
                          <td><code>{r.day}</code></td>
                          <td>{BLOOM_KIND_LABELS[r.kind] || r.kind}</td>
                          <td>{r.arrived_at ? fmtDateTime(r.arrived_at) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {arrivalTruncated && (
                  <div className="analytics-warning">到达日志超过 50,000 条，当前只统计最近拉取的部分。</div>
                )}
              </>
            )}
          </>
        )}
      </section>

      {/* ===== 1. Top 20 ===== */}
      <section className="analytics-section">
        <h2>最近 7 天事件 Top 20（含环比）</h2>
        {stats.top.length === 0 ? (
          <p className="analytics-hint">本期没有事件。</p>
        ) : (
          <table className="analytics-table" data-testid="top-events">
            <thead>
              <tr>
                <th>事件</th>
                <th className="num">本期</th>
                <th className="num">上期</th>
                <th className="num">环比</th>
              </tr>
            </thead>
            <tbody>
              {stats.top.map((r) => (
                <tr key={r.key}>
                  <td>
                    <code>{codeOf(r.name, r.dim)}</code>
                    <span className="analytics-label">{labelOf(r.name, r.dim)}</span>
                  </td>
                  <td className="num">{r.cur}</td>
                  <td className="num">{r.prev}</td>
                  <td className={`num ${pct(r.cur, r.prev).startsWith('-') ? 'down' : 'up'}`}>
                    {pct(r.cur, r.prev)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* ===== 2. 两个人对比（核心诉求）===== */}
      <section className="analytics-section">
        <h2>两个人的功能分布（最近 7 天）</h2>
        {stats.compareRows.length === 0 ? (
          <p className="analytics-hint">本期没有可对比的数据。</p>
        ) : (
          <table className="analytics-table" data-testid="user-compare">
            <thead>
              <tr>
                <th>事件</th>
                {stats.userIds.map((u) => (
                  <th key={u} className="num">{nameOf(u)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stats.compareRows.map((r) => (
                <tr key={r.key}>
                  <td>
                    <code>{codeOf(r.name, r.dim)}</code>
                    <span className="analytics-label">{labelOf(r.name, r.dim)}</span>
                  </td>
                  {r.counts.map((c, i) => (
                    <td key={i} className="num">{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* ===== 3. 按人按天的使用频率（最近 7 天）===== */}
      <section className="analytics-section" data-testid="daily-frequency">
        <h2>按人按天的使用频率（最近 7 天）</h2>
        <div className="analytics-filter">
          <label htmlFor="daily-event-filter">事件筛选：</label>
          <select
            id="daily-event-filter"
            data-testid="daily-event-filter"
            value={dailyEvent}
            onChange={(e) => setDailyEvent(e.target.value)}
          >
            <option value="all">全部事件</option>
            {KNOWN_EVENTS.map((e) => (
              <option key={e} value={e}>
                {EVENT_LABELS[e] || e}（{e}）
              </option>
            ))}
          </select>
        </div>
        {profileIds.length === 0 ? (
          <p className="analytics-hint">未读取到 profiles 账号。</p>
        ) : (
          <>
            <table className="analytics-table" data-testid="daily-summary">
              <thead>
                <tr>
                  <th>账号</th>
                  <th className="num">近 7 天活跃天数</th>
                  <th className="num">事件总数</th>
                  <th>最近一次使用时间</th>
                </tr>
              </thead>
              <tbody>
                {daily.summaryRows.map((r) => (
                  <tr key={r.id}>
                    <td>{nameOf(r.id)}</td>
                    <td className="num">{r.activeDays}</td>
                    <td className="num">{r.total}</td>
                    <td>{r.lastUsed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="analytics-table" data-testid="daily-frequency-table">
              <thead>
                <tr>
                  <th>日期</th>
                  {profileIds.map((u) => (
                    <th key={u} className="num">{nameOf(u)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {daily.days.map((day) => (
                  <tr key={day}>
                    <td><code>{day}</code></td>
                    {profileIds.map((u) => (
                      <td key={u} className="num">{daily.counts[day][u] || 0}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      {/* ===== 4. 按版本 ===== */}
      <section className="analytics-section">
        <h2>按 App 版本的事件量（最近 7 天）</h2>
        {stats.versions.length === 0 ? (
          <p className="analytics-hint">本期没有事件。</p>
        ) : (
          <table className="analytics-table" data-testid="by-version">
            <thead>
              <tr>
                <th>app_version</th>
                <th className="num">事件数</th>
              </tr>
            </thead>
            <tbody>
              {stats.versions.map(([v, c]) => (
                <tr key={v}>
                  <td><code>{v}</code></td>
                  <td className="num">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* ===== 5. 零事件功能 ===== */}
      <section className="analytics-section">
        <h2>零事件功能（本期一条都没有）</h2>
        {stats.zero.length === 0 ? (
          <p className="analytics-hint">{KNOWN_EVENTS.length} 个事件本期都有数据。</p>
        ) : (
          <p className="analytics-zero" data-testid="zero-events">
            {stats.zero.map((e) => (
              <code key={e}>{e}</code>
            ))}
          </p>
        )}
      </section>
    </div>
  );
}
