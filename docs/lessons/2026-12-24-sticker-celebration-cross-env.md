# 2026-12-24 · 图鉴集齐纪念卡跨环境重弹：测试环境删掉了生产的「已庆祝」标记

> 一句话：**测试库与生产库是两套图鉴进度，却共用同一份 WebView 源（`https://localhost`）的 localStorage**；
> `stickerBookCelebrated` / `seenStickerKeys` 未按环境分键 —— 测试库被归零（贴纸 0 张）时打开图鉴，
> 「该册不完整 ⇒ 清除已庆祝标记」分支把**生产**的标记删了；切回生产打开图鉴（12/12 且标记为空）
> 又被判为首次集齐、重弹纪念卡。而且「拉取失败沿用本地缓存」时同样会误删。

- 发现时间：2026-12-24（业主真机反馈：先更新测试环境，生产未更新；长按头像切回生产后打开图鉴，纪念卡又弹一次）
- 影响范围：在**测试环境打开过图鉴**、再切回**生产**的用户（生产图鉴已集齐者）—— 每次往返循环都会重弹一次
- 关联规则：铁律一（环境隔离 / 绝不触碰生产数据）、铁律二（测试覆盖）、铁律四（文档同步）、
  铁律六（维度 A · 双环境隔离 / 维度 B · 正确性 / 维度 F · 测试）

---

## 1. 发生了什么

业主描述链路：测试环境先更新（生产还没更新）→ 在测试环境长按头像切换到生产环境 → 打开图鉴，
「12 张贴纸全部集齐」纪念卡重新弹出一次；每次都这样。

在**隔离测试环境**复现了完整链路（`node scripts/serve-test.mjs` 起 `:3100`，`/__dbinfo` 自证
`project: test, isolated: true`；只用测试账号，未访问生产库）：

1. 当时测试库 `stickers` 表为 **0 行**（`reset-test-db.mjs` 归零后的常态）。
2. 在测试环境页面预置共享 localStorage：`stickerBookCelebrated = '1'`（模拟生产已庆祝过的存量状态）。
3. 在测试环境打开图鉴（0 / 12）→ 打开后该键变为 **`null`**（被删）。
4. 同一 context（同源 localStorage）切到生产环境，仅用 `page.route` 把 `**/rest/v1/stickers**`
   拦成生产形态的 12 行返回（不碰生产库）→ 打开图鉴，「12 张贴纸全部集齐」纪念卡**再次弹出**，
   并把 `stickerBookCelebrated` 写回 `'1'`。

## 2. 根因

### 2.1 切环境只换库，不换 localStorage

- `public/js/env-switch.js` 的 `doEnvSwitch()` 只做两件事：写 `localStorage['app_env']` +
  `location.reload()`；`public/js/supabase.js` 按 `CURRENT_ENV` 选测试/生产 URL。
- Capacitor WebView 的页面源始终是 `https://localhost`（`capacitor.config.json` 的
  `androidScheme: "https"` + 默认 `hostname: localhost`）；Capgo 切热更 bundle 只替换本地资源目录
  （`hostFiles(path)` / `setServerBasePath(path)`），**不换 origin、不清 localStorage**
  （Capgo 插件自己在 reload 前写 localStorage 并期望它跨重载存活，见 `syncKeepUrlPathFlag`）。
- 于是同一台设备上，测试库与生产库共用同一份 localStorage。

### 2.2 图鉴标记不分环境 + 不完整就清标记

`public/js/sticker-book.js`（修复前）：

```js
const SEEN_KEY = 'seenStickerKeys';
const CELEBRATED_KEY = 'stickerBookCelebrated';
function celebratedKeyFor(series) {
  return series === BASE_SERIES ? CELEBRATED_KEY : `${CELEBRATED_KEY}_${series}`;
}
// renderStickerBook()：
} else if (!complete && collectedCelebrated) {
  collectedCelebrated = false;
  localStorage.removeItem(celebratedKeyFor(activeSeries)); // ← 测试库 0 张也会走到这里
}
```

两个问题叠加：

1. **键不分环境**：在测试环境（贴纸归零 / 残缺）打开图鉴，删的是生产也在用的
   `stickerBookCelebrated` / `stickerBookCelebrated_story`。测试环境只要打开一次图鉴，生产的「已庆祝」状态就没了。
2. **清标记没有「本次数据拉取成功」前提**：`openStickerBook()` 先 `db.listStickers()`，失败则沿用本地缓存；
   若缓存为空/过期 + 标记已存在，失败渲染同样会进入 `!complete && collectedCelebrated` 删掉标记
   —— 网络抖动也会让下次打开重弹。

`seenStickerKeys` 属于同一类跨环境状态污染（测试环境关闭图鉴会改共享的已看集合，影响生产红点/「新」角标），
一并按环境分键。

### 2.3 旧归因修正（2026-11-25 复盘）

[2026-11-25-reveal-card-flicker.md](2026-11-25-reveal-card-flicker.md) 曾把「每次热更后第一次开图鉴都重播纪念卡」
归因于「热更（bundle 切换）时 localStorage 不共享」。按 Capacitor/Capgo 源码核对，**这个前提不成立**：
切 bundle 不换 origin（见 2.1），Capgo 自身也依赖同源 localStorage 跨重载存活。
真正可解释「标记丢失 ⇒ 重弹」的是本复盘 2.1 + 2.2 的缺陷：**测试/生产共用标记键，测试库归零时把生产标记删掉**。
（注：2026-11-25 复盘中关于彩带全局画布残留的修复本身仍然成立；这里只修正归因前提。）

**存量影响**：若某用户此前已因该 bug 在测试环境被删过生产标记，本次修复上线后切回生产会**再正常庆祝一次**
（标记确实缺失，属一次性补弹），随后写回标记；之后测试/生产互不影响。

## 3. 修复与防回归

### 3.1 代码修复（`public/js/sticker-book.js`）

- 新增 `envScopedKey(baseKey)`：**生产沿用历史键名**（`stickerBookCelebrated`、
  `stickerBookCelebrated_<series>`、`seenStickerKeys`，线上存量状态不改名、不重弹），
  **测试环境追加 `@test` 后缀**（如 `stickerBookCelebrated@test`、`stickerBookCelebrated_story@test`、
  `seenStickerKeys@test`）—— 沿用 `offline-queue.js` / `track.js` 已有的环境分键约定。
- `celebratedKeyFor(series)` 与 `seenStickerKeys` 读写全部经 `envScopedKey()`。
- `renderStickerBook(opts)` 新增 `allowClearCelebrated`（默认 `false`）；`openStickerBook()` 仅在
  `db.listStickers()` 成功时传 `allowClearCelebrated: true`，失败沿用缓存时不允许清标记。
- 保留同环境语义：**本环境**成功拉到最新数据且该册变得不完整 → 清本环境的标记，下次在本环境重新集齐再庆祝。
- 顺手清理测试环境遗留：测试环境的 `@test` 键首次使用为空，测试账号可能再看到一次「新」角标 / 本环境重集庆祝；
  生产键完全不受影响。

### 3.2 文案更名：收集图鉴 → 图鉴

- `public/index.html`：弹层 `aria-label`、tablist `aria-label`、`#stickerTabBook` 按钮文案改为「图鉴」。
- `public/js/sticker-book.js`：`setView()` 的 `aria-label` 切回「图鉴」；注释同步。
- `public/js/achievements.js`、`public/js/holo-diag.js`、`public/css/style.css`：注释同步「图鉴」。
- `PRODUCT-SPEC.md`：5.9 标题与 UI 描述、视图切换、红点提示口径同步（历史更名说明保留）。
- `scripts/test_achievements.py`：断言文案同步（成就 E2E 自 2026-12-15 起在暂停清单，待恢复时生效）。

### 3.3 防回归

- 新增 `scripts/test_sticker_celebration.mjs`（已接入 `.github/workflows/ci.yml` 的 Node Regression）：
  本地静态服务器 + 产品自身模块 + stub `db.listStickers`，不连库不登录、外部请求全部 abort、
  挂只读守卫 `_lib-readonly-guard.mjs`。覆盖：
  1. 测试环境 0 张不清生产历史键，切生产（v1 12/12 且历史标记仍在）不重弹；
  2. 测试环境自身集齐只写 `@test` 键（庆祝 + 已看集合），不污染生产键，同环境再开不重弹；
  3. 生产老用户兼容：历史键不变，首次集齐写 `stickerBookCelebrated` 并弹一次；
     同环境成功拉到 0 张后清标记、重集再庆祝；
  4. 拉取失败（缓存为空）不误删已庆祝标记；
  5. 第二册 story 的标记同样按环境隔离；
  6. 文案静态守卫（`index.html` / `sticker-book.js` 不再含「收集图鉴」，tab/aria-label 为「图鉴」）。
- `scripts/test_achievements.py` 的 `seen_keys()` 同步按环境读键（`html.e2e-stable` 判测试环境读 `seenStickerKeys@test`）。

## 4. 关联规则与教训

- **双环境隔离不只管数据库请求与离线队列，「影响产品状态的本地持久化键」都要逐项过一遍**
  （铁律一 / 维度 A 第 ①② 条的同源扩展）：本项目的 `app_env` 隔离载体是运行时切换的，
  任何与数据环境绑定的 localStorage / 提醒 / 缓存键都必须按环境分键。
- **「render 时顺手清理状态」要有数据权威性前提**：只有本次真正拉到最新数据才可判定状态应清除；
  失败降级路径只能展示，不能改持久化状态。否则网络抖动会伪装成「数据被清空」。
- **旧归因也要能被证伪**：注释/复盘写下的机制（如「bundle 切换 localStorage 不共享」）要拿源码核对；
  错误前提会遮住真正的缺陷。
- **可测性**：把跨环境场景做成不连库的组件级回归（同 context 共享 localStorage + 切换 `app_env` 重载），
  才能在 PR 门禁拦住这类只在「测试→生产往返」出现的 bug。
