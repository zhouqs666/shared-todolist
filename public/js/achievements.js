/**
 * 成就（骨架，2026-12-04）
 *
 * 现在只有**占位视图**：标题「成就」+ 一句「敬请期待」+ 空态占位块。
 * 成就的条目、获取条件、进度、庆祝动效、双端同步都还没有设计 —— 本模块刻意不碰：
 *   · 不建数据库表、不订阅 Realtime、不读/写 localStorage、不发起任何网络请求
 *   · 不预留红点（成就暂无信号源）
 *
 * 入口在图鉴弹层标题行（「收集图鉴」/「成就」并排切换），但**视图状态由 sticker-book.js 持有**：
 * 切换与「关闭弹层时是否把贴纸标记为已看」的口径耦合（成就视图下关闭不能清图鉴红点），
 * 放在同一个模块里才不会把一条规则拆成两份真相。本模块只负责"成就视图里画什么"。
 */

/** 成就视图容器的 id（index.html 里静态存在，初始 hidden） */
export const ACHIEVEMENTS_VIEW_ID = 'achievementView';

/** 空态占位图标：奖牌（描边，跟随 currentColor；纯装饰，读屏跳过） */
const MEDAL_SVG = '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor"'
  + ' stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">'
  + '<circle cx="12" cy="14.5" r="6.5"/>'
  + '<path d="M8.6 9.3 6.5 3h3.6L12 6.2 13.9 3h3.6l-2.1 6.3"/>'
  + '<path d="M12 11.4l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z"/>'
  + '</svg>';

/**
 * 渲染成就占位视图（幂等：整块重绘）。
 * @param {HTMLElement|null} root 成就视图容器；不存在时静默返回（骨架不该影响图鉴）
 */
export function renderAchievementsView(root) {
  if (!root) return;
  root.textContent = '';

  const title = document.createElement('p');
  title.className = 'achievement-view__title';
  title.textContent = '成就';

  const hint = document.createElement('p');
  hint.className = 'achievement-view__hint';
  hint.textContent = '成就系统正在准备中，敬请期待 ✨';

  const empty = document.createElement('div');
  empty.className = 'achievement-view__empty';
  const icon = document.createElement('span');
  icon.className = 'achievement-view__empty-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = MEDAL_SVG;
  const text = document.createElement('span');
  text.className = 'achievement-view__empty-text';
  text.textContent = '成就条目尚未上线';
  empty.appendChild(icon);
  empty.appendChild(text);

  root.appendChild(title);
  root.appendChild(hint);
  root.appendChild(empty);
}
