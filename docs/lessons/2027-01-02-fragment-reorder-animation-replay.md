# 2027-01-02 · 回前台「闪两下」：render() 经 DocumentFragment 重排 ⇒ 整列入场动画从头重播

> 一句话：切后台再回前台时屏幕闪两下，**不是**窗口/WebView 底色不一致，而是回前台
> `reconcileRemoteState()` 触发两次 `render()`；`render()` 把全部卡片/章节头经
> DocumentFragment 移出再插回 DOM，Chromium 会让无条件挂着的 CSS 入场动画
> （`.todo` 的 `todo-enter` / `.tl-chap` 的 `tlChapIn`，起点 `opacity: 0`）从头重播
> ⇒ 整列瞬间变白、再按 `animationDelay` 自上而下淡回。**先录屏逐帧取证，再修**。

- 发现时间：2027-01-02（业主真机反馈；当日录屏取证、当日修复）
- 影响范围：切后台再回前台（hot resume）的所有客户端；按同一机制，任何触发 `render()`
  整表重排的动作（完成/取消、置顶、远端变更等）也会重播同一套入场动画
- 关联规则：铁律二（真机取证 / 先证伪再修）、铁律四（文档同步）、铁律六（维度 B · E · F）

---

## 1. 发生了什么

业主描述：应用切到后台再切回来，屏幕「闪两下」。

第一轮仅靠读代码给出的归因（**后来被录屏推翻**）：窗口/DecorView 背景 `#FFE4E6`
（`styles.xml` / `MainActivity.java`）、Capacitor WebView 未配 `android.backgroundColor`
默认白、页面正文 `#FFFBFc` 三套全屏底色不一致，怀疑是回前台重绘时先露底色。

业主录屏（30fps / 576×1280 / 4.6s）逐帧抽帧（`.probe/flicker/`）后的实际画面：

1. 1.53s 从最近任务点开「有爱」；1.83–1.90s 页面完整正常。
2. **1.933–1.967s 第一次闪**：顶栏（桃心、头像等）和右下角悬浮加号**保持不动**，
   下方列表**整片变白**；随后 2.00→2.25s 从顶部开始一张张淡回来。
3. **2.400–2.467s 第二次闪**：同样变白→自上而下淡回，2.60s 后完全恢复。
4. 两次间隔约 0.47s；闪出来的颜色是近白/纯白，**不是**窗口的粉色 `#FFE4E6`
   ⇒ 底色说不成立（那个不一致本身仍在，只是不是这两下闪的元凶）。

Chromium 最小复现（Playwright，把已播完动画的节点经 DocumentFragment 移出再插回）：
`getAnimations()` 显示全部从 `t=0` running、计算 `opacity` 全为 0；60ms 后依次
0.31 / 0.45 / 0.18 / 0.01 / 0 / 0 / 0 —— 与录屏逐帧吻合。

## 2. 根因

### 2.1 回前台恰好触发两次 `render()`

`public/js/app.js` `handleAppVisibility`（visibilitychange → visible）→
`reconcileRemoteState()`：

1. `refreshTodoList()` → `applyServerTodoList()` → `setTodos()` → dispatch → `render()`
   （待办请求返回时，≈1.93s 第一下）
2. `await refreshNotes(); await refreshReactions(); await refreshComments();` 之后
   `render(getTodos())`（≈2.40s 第二下；中间 ~0.47s 正是三次补拉的耗时）

### 2.2 `render()` 的「增量复用」实际上仍把全部节点移出再插回

`render()` 虽然复用已有 `.todo[data-id]` / `.tl-chap[data-chap-key]` 节点，但最后仍是：

```js
frag.appendChild(el);          // 对每个卡片/章节头：移出 DOM
...
todoListEl.appendChild(frag);  // 再插回
```

而 CSS 里 `.todo { animation: todo-enter 0.25s var(--ease) backwards; }`、
`.tl-chap { animation: tlChapIn 0.32s var(--ease) both; }` **无条件**挂在元素上，
关键帧起点是 `opacity: 0; transform: translateY(-4px)`（`public/css/style.css`）。
节点重新插入 DOM ⇒ Chromium 重新开始 CSS 动画 ⇒ 整列瞬间回到 `opacity: 0`（白），
再按首屏新建时写在 inline style 的 `animationDelay`（0/30/…/210ms）自上而下渐显。

### 2.3 为什么一直没有被发现

`renderedIds` 的注释（`app.js`）与 `.tl-chap` 的 CSS 注释都写着「复用（重排）不会重播」——
但 `renderedIds` 只是记录集合、没有任何地方用它拦动画，CSS 也没有对应规则。
「以为不会重播」未经实测。

## 3. 修复与防回归

- `app.js` `render()`：
  - 复用（已存在）的卡片打 `.todo--entered`、复用的章节头打 `.tl-chap--entered` 标记；
  - 先按 `buildTodoLayout` 收集本轮顺序 `ordered`（不再边遍历边 `appendChild` 到 fragment），
    与当前 `todoListEl.children` 完全一致（`sameOrder`）时**不搬移 DOM**；
    只有新增/删除/顺序变化才经 DocumentFragment 重排。
- `style.css`：`.todo.todo--entered { animation: none; }`、`.tl-chap.tl-chap--entered { animation: none; }`；
  稀有款 `rare/epic/legendary` 在被标记后只保留循环动效 `rar-circulate`（不误杀），
  `prefers-reduced-motion: reduce` 下这些循环也照旧被停掉。
- 测试：新增 `scripts/test_todo_render_animation_component.mjs`（进 `ci.yml` Node Regression）——
  静态契约 + 真实 `style.css` 在 Chromium 中的行为断言（新建仍播入场动画 / 复用不重播 /
  稀有款保留 rar-circulate）+ **反例对照**（未打标记的节点搬移后 `todo-enter` 必从 t≈0 重播，
  证明测试能变红）+ 顶栏「在一起 N 天」清理契约。
- 文档：`PRODUCT-SPEC.md` §1.3 / §5.11、`docs/reference/tech-stack.md`、`public/sw.js` v65。
- 同一批次的产品改动：顶栏去掉「在一起 N 天」常驻文字（`#anniDays` / `.topbar__anni` /
  `renderAnniversary` 删除；纪念日面板 `#anniPanelDays` 保留）。

## 4. 关联规则

- **铁律二**：先真机录屏逐帧取证再下结论；第一轮「底色不一致」归因未经验证就被推翻——
  桌面 Chromium 复现 + 真机录屏对照是这次能一次修对的关键（与 2026-11-25 真机闪屏教训同源：
  模拟器/桌面不能替代真机取证）。
- **铁律四**：产品规格、技术栈记录、SW 版本、复盘同步更新。
- **铁律六**：维度 B（正确性：动画重播机制）、E（性能：整列无用重排）、F（测试：反例对照）。
