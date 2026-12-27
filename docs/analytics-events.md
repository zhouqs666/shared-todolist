# 行为埋点：事件清单与手动触发清单

> 阶段 0（链路）与阶段 1（补齐事件 + 看板）的落地记录。
> 写这份文档的原因：事件名改了就是历史数据断层，看板上的数字也就失去意义。
> **加事件只往后追加，不改名、不删名**。

---

## 怎么查

```bash
# 测试库（service_role 读，必要时先起测试服务器）
cd app-e2e && node --input-type=module -e "
import { createTestClient } from './utils/test-data.js';
const c = createTestClient();
const { data } = await c.from('events').select('name, props, app_version, platform, env, server_ts')
  .order('server_ts', { ascending: false }).limit(20);
console.table(data);
"

# 生产库：admin 站点用「看板账号」登录 → 使用分析；或 service_role 直查
```

`reset-test-db.mjs` 每次归零会**连 events 一起清**（不清理会让「这一轮产生了什么」不可信）。

---

## 38 个事件

| 事件 | 触发点 | props | 手动怎么触发 | 期望落库 |
|---|---|---|---|---|
| `app_opened` | 主界面 init 完成（`data-app-ready=1` 之后） | `from: 'cold_start'` | 冷启动 App / 刷新主界面 | 进主界面后 1 次 |
| `session_end` | 页面转入后台（`visibilitychange=hidden`） | `duration_ms` | 切到后台 / 切走标签页 | 与 `app_opened` 成对，`duration_ms` ≈ 停留时长 |
| `todo_created` | `db.createTodo` 成功后 | `from`（`fab` / `empty_state` / `offline_replay`） | 点 ＋ → 输入 → 提交 | 1 条 |
| `todo_completed` | `db.setCompleted(true)` 成功后 | — | 点待办左侧圆圈 | 1 条 |
| `todo_uncompleted` | `db.setCompleted(false)` 成功后 | `via`（`card` / `toast` / `menu`） | 再点一次圆圈 / 完成 toast 上点「撤销」/ 长按菜单选「标为未完成」 | 1 条，`via` 反映入口 |
| `todo_edited` | `db.updateTodoText` 成功后 | — | 长按卡片 → 编辑 → 保存 | 1 条 |
| `todo_deleted` | `db.deleteTodo`（软删）成功后 | — | 长按卡片 → 删除 | 1 条 |
| `todo_pinned` | `db.togglePin(true)` 成功后 | — | 长按卡片 → 置顶 | 1 条 |
| `todo_unpinned` | `db.togglePin(false)` 成功后 | — | 长按已置顶的卡片 → 取消置顶 | 1 条 |
| `comment_added` | `db.createComment` 成功后 | — | 卡片气泡 → 输入留言 → 发送 | 1 条 |
| `comment_liked` | `db.addCommentLike` 真写入后 | — | 留言右侧的爱心 | 1 条（已贴过返回 null，不重复计） |
| `reaction_added` | `db.addReaction` 成功后 | `type`（emoji 本身） | 长按卡片 → 贴表情 | 1 条（取消不记） |
| `image_attached` | 图片上传 + `setImagePaths` 成功后 | `count`（张数） | ＋ 面板点图片图标 → 选图 → 提交 | 1 条，`count` = 本次张数 |
| `blindbox_opened` | 命中隐藏款（`isHidden(rarity)`） | `rarity` | 靠概率，测试用 `localStorage.__e2e_force_rarity=<rarity>` 钉死 | 仅隐藏款才记 |
| `sticker_unlocked` | `db.unlockSticker` 成功且拿到新贴纸 | `series` | 开出隐藏款后自动解锁；或图鉴里触发 | 1 条 |
| `reveal_card_viewed` | 图鉴里点开一张已解锁的卡（`playReview`） | `rarity` | 图鉴 → 点任意贴纸 → 复看卡 | 1 条 |
| `memorial_card_viewed` | `showMemorialCard` 且确实有已解锁贴纸 | — | 图鉴 → 点「纪念卡」按钮 / 集齐自动弹 | 1 条 |
| `note_compose_opened` | `openWriteMode()` —— 写作面板打开 | — | 点顶栏桃心 → 纪念日面板 → 「留一句心里话」 | 每次打开 1 条 |
| `note_draft_started` | 打开后**首次把输入框写成非空**（不计草稿回填） | — | 同上，然后开始打字 | 每次打开最多 1 条 |
| `note_sent` | `db.sendNote` 落库成功后 | — | 写完点「悄悄送达」 | 1 条 |
| `note_read` | `openReadMode()` —— 对方点铃铛打开阅读 | — | 用另一个账号发一条，本账号点顶栏铃铛 | 每条 1 次 |
| `reminder_set` | `db.setReminder` 成功后 | `scope`（`both` / `self` / `partner`） | 长按卡片 → 提醒 → 选时间与范围 → 确定 | 1 条，改期也算 |
| `reminder_fired` | 本地通知在前台弹出（`localNotificationReceived`） | — | 给待办设 1 分钟后提醒，留在前台等 | 见「已知限制」 |
| `update_applied` | 热更生效后首次启动（`hot` 且本 bundle 未记过） | `from_version` / `to_version` | 发一个热更 → 冷启动一次 | 每个新 bundle 首次启动 1 条 |
| `ui_click` | 全局捕获器命中 `[data-track]` | `element_id` | 点下面 6 个入口中任意一个 | 每次点击 1 条 |
| `bloom_opened` | `openBloomStage` 实际打开花房舞台（stage 原本不存在） | `phase`（`planted` / `seedbag` / `done`，缺失回退 `planted`）；`species`（当前品种 id，无效回退 `rose`） | 点顶栏「你们的花」打开花房 | 每次打开 1 条 |
| `bloom_closed` | `closeBloomStage` 关闭舞台 | `dwell_ms`（打开到关闭的四舍五入毫秒数，≥0） | 花房点关闭 / 返回 / ESC | 每次关闭 1 条 |
| `bloom_fed` | `onFeedClick(kind)` 中 `bloomFeed` 返回 `data.ok === true` 后 | `type`（`water` / `fertilizer`）；`grew`（是否跨生长阶段布尔） | 花房点水滴 / 花肥 | 成功 1 条（ok=false/失败不记） |
| `bloom_archived` | `triggerArchive` 中 `bloomArchive` 返回 `data.ok === true` 后 | `species`（入谱品种 id，await 前捕获） | 满 30 养分点「收进花谱」或点花 | 每个成功动作 1 条（动效/降级均覆盖；失败不记） |
| `bloom_seedbag_opened` | `onSeedbagOpen` 拿到 `data.ok === true && data.drawn` | `species`（抽中品种 id） | 种子袋阶段点开种子袋 | 成功 1 条（动效/降级/empty_pool 兜底均不重复；empty_pool/失败不记） |
| `bloom_book_opened` | `openBook` 实际打开花谱（`bookOpen` 守卫后） | `count`（当前花谱已解锁条数）；`via`（`icon` 花谱图标 / `bubble` 入口气泡 / `done` 终局主按钮） | 花房点左上书本 / 入口气泡 / 终局主按钮「去花谱赏花」 | 每次打开 1 条，`via` 反映入口 |
| `bloom_showcase_viewed` | `openShowcase` 通过校验打开赏花大图 | `species`（品种 id） | 花谱点已盛开卡片 | 每次打开 1 条（未盛开不可点不记） |
| `bloom_showcase_replayed` | `onViewReplay` 通过前置校验后（降级/reduced-motion 路径也记，分支前记一次） | `species`（当前 `view.speciesId`） | 赏花弹层点「再看一次盛开」 | 每次点击 1 条 |
| `bloom_gift_sheet_opened` | `openGiftSheet` 实际打开送花面板（`bloom-sheet--show` 后） | `species`（品种 id）；`via`（`showcase` 赏花页 / `gift_reveal` 收花卡回送）；`reason`（打开当下拦截状态：`ok` / `not_bloomed` / `daily_limit` / `unopened` / `no_partner` / `unavailable`，来自 `giftBlockCode()` 固定枚举） | 赏花弹层点「送一朵花」/ 收花卡点「也送 ta 一朵」 | 每次打开 1 条 |
| `bloom_gift_sent` | `submitGiftSheet` 中 `bloomSendGift` 返回 `data.ok === true` 后 | `species`（品种 id）；`via`（`showcase` / `gift_reveal`，提交前面板记录的入口） | 送花面板点「送出去」 | 成功 1 条（失败/网络异常/`ok=false` 不记） |
| `bloom_gift_viewed` | `openGiftReveal` 实际打开收花卡 | `species`（品种 id，无效回退 `rose`） | 有未拆花礼时点顶栏心意图标（小花信封） | 每次看到收花卡 1 条 |
| `bloom_gift_accepted` | `acceptGift` 中 `data.ok === true` 成功分支内 | `species`（品种 id，无效回退 `rose`）；`via`（`accept` 收下 / `again` 回送） | 收花卡点「收 下」/ 点「也送 ta 一朵」（先收下再开送花面板） | 成功收下 1 条（`already_accepted`/`not_found` 也返回 true，但**不记**） |
| `bloom_egg_clicked` | `onEggClick` 点中当日真访客（`visitor.present` 且处于合适时段：蝴蝶/萤火虫/寒雀）、`onStarClick` 点中夜星、`onWarmthClick` 轻点余温；`trackEggClick` 按 `s.eggClickedTypes` 去重 | `type`（`star` / `butterfly` / `firefly` / `sparrow` / `warmth`） | 花房点夜晚星星 / 点当日访客（春·夏非夜蝴蝶、夏·秋夜萤火虫、冬·白天寒雀） / 轻点余温痕迹 | 每次打开花房每种只记 1 条（连点不重复）；氛围萤火光点不可点不记；被放走/无访客时不记 |

**已停记**：`bloom_species_chosen`（2026-12-24 随自选品种功能下线停记，旧数据仍保留在 `events` 表；看板保留「选种（历史）」中文映射）。
**养花事件口径**：只记以上 13 个主动动作（含 4 个花礼事件与 `bloom_egg_clicked`；来访者玩法不新增事件，只给 `bloom_egg_clicked.type` 增 `warmth`，访客点击仍按种类记，轻点余温记 `warmth`）；不加 `bloom_daily_granted`（自动入账不是主动使用，回访由 `app_opened` 覆盖），也不记测试重置、失败尝试、资源入账、远端放走/余温出现等 Realtime 侧效果。`track()` 只在用户动作成功点同步调用（fire-and-forget，不 await），**绝不在** `applySnapshot` / `refreshBloomState` / Realtime 回调 / `bloomOnTodoCreated` / `bloomOnTodoCompleted` / 渲染重绘中打点——防止双端回声把对方动作重复记到本机账号上；花礼 4 个事件同样不放 `applySnapshot`，`bloom_gift_accepted` 只在 `data.ok` 成功后记。

---

## 花房专项看板（2026-12-27）

admin「使用分析」在 Top 20 之前新增两个专门区块，分别回答「互动元素有没有被点（精确到人）」与「来访动物到底来了多少次」：

### 1. 花房互动点击（按人 × 类型）

- **数据源**：`events` 表的 `bloom_egg_clicked`（`props.type` = `star` / `butterfly` / `firefly` / `sparrow` / `warmth`），**沿用现有埋点口径**：每次打开花房每种互动只记 1 条（`trackEggClick` 按本次打开去重），蝴蝶/萤火虫/寒雀只在点中当日真访客时记，生产渠道余温交互已关闭故生产不再产生 `warmth`（仅测试/历史数据可能出现）。
- **看板口径**：`data-testid="bloom-egg-clicks"`。按 `profiles` 的账号分列（排除当前登录的看板账号自己）+ 合计 + 最近点击（点击者 + 时间）；支持近 7 天 / 近 30 天 / 累计切换（按 `server_ts` 过滤）；固定展示星星/蝴蝶/萤火虫/寒雀四种，额外类型（如 `warmth`）仅在有记录时追加；「0 表示未点」，不伪造数据。
- **实现**：纯函数聚合 `admin/src/lib/bloom-analytics.js`（`buildBloomClickSummary`），由 `scripts/test_bloom_analytics.mjs` 回归并纳入 CI；累计通过分页逐页拉取（每页 1000 行、最多 50 页，超出在区块内显示截断警告）。

### 2. 花房来访统计（服务端判定到达）

- **数据源**：`bloom_visitor_arrivals` 表（`supabase/migration-bloom-visitor-arrivals.sql`），**不是** `events` 埋点。
- **口径**：来访者玩法是服务端懒评估——只有客户端调用 `bloom_get_state()`（登录 / 回前台 / 打开花房等刷新养花状态）时才按当日骰面与月度保底/封顶判断今天是否来客；**到达才落库**（`day` 为 Asia/Shanghai 自然日、主键保证一天最多 1 位访客，重复读取/双端并发/同一天再次到达均 `ON CONFLICT (day) DO NOTHING` 一天一行）；**未到达不写**；当天没人打开 App / 未触发读取则不评估、不补记；来访属于两人共享的花房，**不归因到个人**（`triggered_by` 只记录触发这次服务端评估的登录用户备查）；迁移会回填 `bloom_state` 当前最近一位访客（`triggered_by = NULL`）。
- **看板口径**：`data-testid="bloom-visitor-arrivals"`。展示累计来访天数 / 最近来访 / 覆盖月份、按种类累计与占比 + 最近来访日期、按月统计（蝴蝶 / 萤火虫 / 寒雀 / 合计，月份降序）、最近 30 条到达明细（到达日 / 种类 / 服务端到达时间）；不含个人归因。
- **实现**：纯函数聚合 `buildArrivalSummary`（同 `admin/src/lib/bloom-analytics.js`）；读取失败或表尚未创建时只在该区块提示（缺表提示执行迁移），不阻塞主看板。
- **测试库清理**：`scripts/reset-test-db.mjs` 归零与 test-only `bloom_test_reset()` 都会清空到达日志；生产表只增不删。

---

## `ui_click` 的 6 个入口

`element_id` 一律用 `shared/testids.json` 的 key，不另起一套。

| `data-track` | 元素 | 位置 | 备注 |
|---|---|---|---|
| `auth.submit` | 登录按钮 | `login.html` `#submitBtn` | |
| `shell.avatar` | 顶栏头像 | `index.html` `#me` | 打开账号菜单 |
| `add.intent` | 右下角 ＋ | `index.html` `#fabBtn` | **点击添加待办按钮（＋）**（意图信号；是否真的创建成功看 `todo_created`；2026-12-17 由 `add.fab` 改名） |
| `add.attach` | 配图按钮 | `index.html` `#attachBtn` | 面板内 |
| `sticker.entry` | 图鉴入口 | `index.html` `#stickerEntry` | |
| `env.entry` | 环境切换 | `action-sheet.js` 动态加 | 账号菜单「切换环境」入口（所有渠道包） |

**刻意不加**：待办复选框。完成动作已经有 `todo_completed` / `todo_uncompleted`，
再记一条 `ui_click{todo.checkbox}` 只会让「点击入口」虚高，回答不了新问题
（2026-12-07 移除；看板仍保留 `todo.checkbox` 的中文映射，历史数据还能读懂）。
**已停记**：添加面板的对勾提交按钮（`add.submit`）——空输入/校验失败也会被捕获成 `ui_click`，
「想创建但没创建」的意图由加号 `add.intent` 记录，真正创建成功由 `todo_created` 记录
（2026-12-17 移除 `data-track`；看板保留 `add.submit` 的历史映射）。
**已改名**：`add.fab` → `add.intent`（2026-12-17，改名原因：原显示名「加待办（FAB）」容易被误读成
「创建成功」，实际口径是点击加号按钮的意图；看板保留 `add.fab` 的历史映射）。

**刻意不做**：像素热力图、坐标采集、rrweb 录屏。两个用户的热力图没有统计意义，
数据量与隐私风险却是实打实的。

---

## 已知限制（无法完整验证的部分，写清楚而不是假装覆盖）

1. **`reminder_fired` 只在前台可采**：`localNotificationReceived` 由 Capacitor 插件在
   App 前台时回调；后台/进程被杀时通知由系统直接弹，JS 拿不到。所以「提醒真的响了」
   在后台场景下统计不到 —— 这类提醒会表现为「有 `todo_created` 但没有 `reminder_fired`」。
2. **`update_applied` 依赖 bundle 间 localStorage 隔离**：只有在 CapacitorUpdater
   切换 bundle（localStorage 随之隔离）时才能判定"首次"。同一 bundle 内重复冷启动不会重复记；
   若某天插件改成共享 localStorage，这条会退化成"每个版本只记一次"（仍然正确，只是判定依据变了）。
3. **`session_end` 依赖页面进入 hidden**：直接杀进程（从最近任务划掉）不会触发，
   这条会话就没有 `session_end` —— 因此「会话总数」应以 `app_opened` 为准，`session_end` 只用于算时长。
4. **web 测试环境的 `app_version` 恒为 `0.0.0`**：`public/index.html` 里的 meta 是占位值，
   真实版本号由发布流程注入（热更包 / APK）。所以看板上出现 `0.0.0` 代表"来自本地测试服务器"，
   不是产品版本。
5. **`todo_uncompleted` 的 `via` 是"撤销入口"而非"操作原因"**：卡片 / toast / 长按菜单三个入口，
   记录的是用户从哪儿撤销的。
6. **`note_draft_started` 不认草稿回填**：`openWriteMode` 会把当天草稿填进输入框（昨天写了一半没发的），
   这一步不触发 `input` 事件，所以不算「这次开始写」。只有本次真的敲了键盘、且值非空，才记一条。
   这样漏斗第一段（打开）到第二段（开始写）的比例才有意义；否则「打开看了一眼旧草稿又关掉」会被误算成"写了"。
7. **`note_read` ≠ 读完**：打开阅读弹窗只是"看到了"；中途点遮罩/ESC 关掉不会焚毁，留言还在。
   焚毁（`markNoteRead` + `deleteNote`）发生在「下一条」翻页或长按珍藏里 —— 本轮没有为"焚毁完成"单独埋点。

---

## 安全边界（改这张表之前先读）

- 两人**互相看不到**对方的行为数据：`events` 的 `SELECT` 只给 `service_role`，
  外加一条 `app_metadata.role = 'admin'` 的看板账号策略（`migration-analytics-admin-role.sql`）。
- **花房到达日志**（`bloom_visitor_arrivals`，`migration-bloom-visitor-arrivals.sql`）读取渠道同看板：
  `REVOKE ALL FROM PUBLIC, anon, authenticated` 后仅 `GRANT SELECT TO authenticated`（RLS 只放行
  `app_metadata.role = 'admin'`）与 `GRANT ALL TO service_role`；无 INSERT/UPDATE/DELETE 权限或策略，
  写入只发生在 `SECURITY DEFINER` 的 `bloom_get_state()` 到达分支；表中不含个人信息与待办内容。
- `props` 落库前过白名单：`from / via / count / dwell_ms / element_id / success /
  with_reminder / rarity / series / type / duration_ms / from_version / to_version /
  scope / todo_id / species / phase / grew`。
  白名单外的键一律丢弃；字符串 > 64 字符或含换行也丢弃。
  `species` 只收 `SPECIES` 注册表的品种 id（固定 30 个英文 id），`phase` 只收
  `planted / seedbag / done`，`grew` 为布尔——均为固定枚举/布尔，不放任何用户文本。
- **绝对禁止进 props**：待办正文、评论内容、图片 URL / base64、用户名、邮箱、任何 token。
- 事件表**没有 UPDATE / DELETE 策略**：写入即历史，客户端改不了也删不了。
