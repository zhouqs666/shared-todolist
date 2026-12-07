import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';

/**
 * 使用分析（行为埋点阶段 1）
 *
 * 数据源：`events` 表（阶段 0 建，阶段 1 补齐到 17 个事件）。
 * 权限：本页依赖当前登录账号是「看板账号」（app_metadata.role = 'admin'）——
 *   普通账号的 SELECT 会被 RLS 过滤成 0 行，页面会明确提示，而不是显示一张空表。
 *
 * 口径：
 *   · 时间窗按 **server_ts**（客户端时钟可能漂，看板排序/分桶一律用服务端时间）
 *   · 本期 = 最近 7 天；上期 = 再往前 7 天（环比 = (本期-上期)/上期）
 *   · 一次拉 14 天原始行在前端聚合：两人 × 每天几十条 = 千级规模，
 *     比在 PostgREST 上拼多次聚合查询简单得多，也不会有多次往返的时序差
 */

const DAY_MS = 24 * 3600 * 1000;
const WEEK_MS = 7 * DAY_MS;

/**
 * 事件清单（与任务书逐字一致）。
 * 用途只有两个：给「零事件功能」判定提供全集；给表格一个稳定的展示顺序。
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
  'comment_added',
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
  'reminder_fired',
  'update_applied',
  'ui_click',
];

const EVENT_LABELS = {
  app_opened: '打开 App',
  session_end: '结束一次使用',
  todo_created: '新建待办',
  todo_completed: '完成待办',
  todo_uncompleted: '取消完成',
  todo_edited: '编辑待办',
  todo_deleted: '删除待办',
  comment_added: '发留言',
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
  reminder_fired: '提醒弹出',
  update_applied: '热更生效',
  ui_click: '点击入口',
};

const pct = (cur, prev) => {
  if (!prev) return cur ? '新增' : '—';
  const d = ((cur - prev) / prev) * 100;
  return `${d >= 0 ? '+' : ''}${d.toFixed(0)}%`;
};

export default function Analytics() {
  const [rows, setRows] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [emptyHint, setEmptyHint] = useState('');

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError('');
      const since = new Date(Date.now() - 14 * DAY_MS).toISOString();

      const { data: events, error: evErr } = await supabase
        .from('events')
        .select('name, user_id, app_version, platform, env, server_ts, props')
        .gte('server_ts', since)
        .order('server_ts', { ascending: false })
        .limit(5000);

      if (evErr) {
        // 42501 / 权限不足 = 当前账号不是看板账号（或 RLS 还没应用）
        setError(
          /permission|policy|42501/i.test(evErr.message)
            ? '当前账号没有读取埋点数据的权限（需要 app_metadata.role = admin 的看板账号）'
            : `加载失败：${evErr.message}`
        );
        setLoading(false);
        return;
      }

      setRows(events ?? []);
      if (!events || events.length === 0) {
        setEmptyHint('最近 14 天没有任何事件。可能原因：账号无权限（被 RLS 过滤成 0 行）、或 App 尚未产生埋点。');
      }

      const { data: ps } = await supabase.from('profiles').select('id, username, display_name');
      const map = {};
      for (const p of ps ?? []) {
        map[p.id] = p.display_name || p.username || String(p.id).slice(0, 8);
      }
      setProfiles(map);
      setLoading(false);
    })();
  }, []);

  const stats = useMemo(() => {
    const now = Date.now();
    const inThis = (r) => now - new Date(r.server_ts).getTime() <= WEEK_MS;
    const inPrev = (r) => {
      const age = now - new Date(r.server_ts).getTime();
      return age > WEEK_MS && age <= 2 * WEEK_MS;
    };

    const thisCounts = {};
    const prevCounts = {};
    for (const r of rows) {
      if (inThis(r)) thisCounts[r.name] = (thisCounts[r.name] || 0) + 1;
      else if (inPrev(r)) prevCounts[r.name] = (prevCounts[r.name] || 0) + 1;
    }

    // 1. Top 20（按本期次数；上期同口径用于环比）
    const top = Object.entries(thisCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([name, cur]) => ({ name, cur, prev: prevCounts[name] || 0 }));

    // 2. 两人对比：name × user_id
    const userIds = Array.from(
      new Set(rows.filter(inThis).map((r) => r.user_id))
    ).slice(0, 2);
    const matrix = {};
    for (const r of rows) {
      if (!inThis(r)) continue;
      if (!matrix[r.name]) matrix[r.name] = {};
      matrix[r.name][r.user_id] = (matrix[r.name][r.user_id] || 0) + 1;
    }
    const compareRows = KNOWN_EVENTS.filter((e) => matrix[e]).map((e) => ({
      name: e,
      counts: userIds.map((u) => matrix[e][u] || 0),
    }));

    // 3. 按版本
    const byVersion = {};
    for (const r of rows) {
      if (!inThis(r)) continue;
      const v = r.app_version || '(未知)';
      byVersion[v] = (byVersion[v] || 0) + 1;
    }
    const versions = Object.entries(byVersion).sort((a, b) => b[1] - a[1]);

    // 4. 零事件功能
    const zero = KNOWN_EVENTS.filter((e) => !thisCounts[e]);

    return { thisCounts, prevCounts, top, userIds, compareRows, versions, zero };
  }, [rows]);

  const totalThis = Object.values(stats.thisCounts).reduce((a, b) => a + b, 0);
  const nameOf = (id) => profiles[id] || String(id).slice(0, 8);

  if (loading) return <div className="analytics-hint">加载中…</div>;

  return (
    <div className="analytics" data-testid="analytics">
      {error && <div className="analytics-error">{error}</div>}
      {emptyHint && !error && <div className="analytics-hint">{emptyHint}</div>}

      <p className="analytics-meta">
        数据窗口：最近 14 天（本期 7 天 / 上期 7 天）｜ 本期事件总数 <strong>{totalThis}</strong> 条
        ｜ 时间口径以服务端时间为准
      </p>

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
                <tr key={r.name}>
                  <td>
                    <code>{r.name}</code>
                    <span className="analytics-label">{EVENT_LABELS[r.name] || ''}</span>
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
                <tr key={r.name}>
                  <td>
                    <code>{r.name}</code>
                    <span className="analytics-label">{EVENT_LABELS[r.name] || ''}</span>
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

      {/* ===== 3. 按版本 ===== */}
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

      {/* ===== 4. 零事件功能 ===== */}
      <section className="analytics-section">
        <h2>零事件功能（本期一条都没有）</h2>
        {stats.zero.length === 0 ? (
          <p className="analytics-hint">17 个事件本期都有数据。</p>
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
