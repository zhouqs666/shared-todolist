# 夜间全量回归：调度、告警与 flaky 治理

> CI/CD P0-3（2026-12-17）。本文件记录夜间回归（`.github/workflows/e2e-web-full.yml`）的
> 调度口径、两级告警、隔离规则、4 周统计方法与当前基线。改动相关 workflow/脚本时同步更新。

## 1. 调度

| 项 | 值 |
|---|---|
| 工作流 | `.github/workflows/e2e-web-full.yml` |
| cron | `12 12 * * *`（UTC）= 北京 20:12（**非整点**，避开 GitHub 调度器整点高峰；改自原 `0 12 * * *`） |
| 手动触发 | `workflow_dispatch`（inputs：`files` / `keep_data` / `fail_on_flaky`） |
| 并发组 | `e2e-test-db`（`cancel-in-progress: false`）—— 与 `ci.yml` 的 `Admin E2E` 共用，保护共享测试库 |
| 脚本 | `scripts/run-web-e2e.mjs`（逐文件归零 + 失败重试一次 + JUnit XML + Run Summary） |
| 运行时长 | 实测约 8–13 分钟（2026-12-17 全绿 run 577.3s） |

## 2. 两级告警（均走 GitHub Issue，不引入外部 Webhook）

1. **失败告警**（工作流内，`if: failure()`）：自动创建/追加 `夜间全量回归失败（日期）`
   同标题 issue（去重搜索 `in:title "夜间全量回归失败"`），正文含 run 链接、JUnit artifact、
   `scripts/junit-failures.mjs` 解析出的失败/flaky 用例清单与处置步骤。
2. **未运行告警（watchdog）**：`.github/workflows/e2e-watchdog.yml` + `scripts/nightly-watchdog.mjs`
   - 每天 `45 12 * * *`（UTC）= 北京 20:45，在夜间回归启动之后检查；
   - 只读查询 `e2e-web-full.yml` 最近 30 次 `event=schedule` 运行记录；
   - **连续 2 个自然日（UTC）没有 schedule 运行**（含从未有记录）→ 创建/追加
     `夜间全量回归未按时运行（watchdog）` issue；
   - 只用仓库自带 `GITHUB_TOKEN`（`actions: read` + `issues: write`）；
   - 单测：`node scripts/test_nightly_watchdog.mjs`（纯函数 + 离线 CLI 夹具）。
   - 手动验证：`gh workflow run e2e-watchdog.yml` 后看 run 日志是否输出 `watchdog 正常`。

判据说明：watchdog 只看「有没有 schedule 触发」，不看成功失败（后者由失败告警负责）。
昨天失败今天还没跑不影响 watchdog（距离 1 天属正常窗口）；昨天和今天都没跑（距离 ≥2 天）才告警。

## 3. 隔离名单（QUARANTINE）

`scripts/run-web-e2e.mjs` 的 `QUARANTINE` 是**唯一**跳过用例的机制（刻意不做 CI 自动隔离——
自动跳过会把真 bug 藏起来）。每条必填四字段，由 `scripts/_lib-quarantine.mjs` 校验，
任一不满足 `exit 2`（不跑任何用例）：

| 字段 | 含义 |
|---|---|
| `reason` | 为什么隔离（现象 + 已知根因线索） |
| `owner` | 谁负责跟进 |
| `expires` | 复核截止日 `YYYY-MM-DD`；**过期仍留在名单里 → `exit 2`**，逼一次显式复核 |
| `reintroduce` | 什么条件放回（例如「改为按通知 id 断言且连续 3 晚通过后放回」） |

被隔离用例记为 `QUARANTINE`（不计 PASS、不影响退出码），并写入 JUnit `<skipped>`；
`--files` 点名时一律照跑。单测：`node scripts/test_quarantine_guard.mjs`。
当前 `QUARANTINE` 为空（无隔离中用例）。

## 4. Flaky 治理（2026-12-17 批次）

| 用例 | 已知失败形态 | 处置 |
|---|---|---|
| `test_reminder.py` | H5「对账记录了取消」超时：清除发生在 300ms 防抖对账之前，stub 里没有待取消项；旧断言只看 `canceled` 长度、且拿 UUID 去匹配整数通知 id（H6/H8 同款假绿） | 清除前等待 `pendingIds` 出现乙的通知 id；H5/H6/H8 全部改为按 `notificationIdFor` 派生 id 精确断言 canceled/pendingIds |
| `test_note_ceremony.py` | 第 4 节 B 端只收到两条留言中的一条 → 「两条未读 / 下一条 / 翻页」连锁失败（12-13 夜跑两次复现）：B reload 后 Realtime `SUBSCRIBED` 仍需 ~2-3 秒才真正推送，第一条落进补拉之后/推送就绪之前的空窗 | reload 后加订阅生效窗口（4500ms，与 `test_pin` / `test_reminder` 既有口径一致），再连发两条 |
| `test_pin.py` | 冷启动步骤反复挂「冷启动后置顶章仍在页首 / 冷启动后甲仍在置顶章内」（审计：硬失败 2 + flaky 5）：① 置顶是乐观更新，旧代码在 UI 一变就 reload，PATCH 未落库就被页面卸载截断；② `login()` 只等 `data-app-ready`（早于首屏列表拉取），登录后立刻添加会被迟到的启动基线旧快照整份替换（2026-12-17 手动全量重试时甲刚添加即被抹掉） | 置顶/取消置顶后等「已置顶 / 已取消置顶」写库确认 toast 再继续（步骤 3 加显式断言）；`app.js` 首屏基线落地且事件重放后设 `body[data-list-ready]`，`login()` 与冷启动 reload 都等它；早期绝对计数/Realtime 窗口修复保留 |

## 5. 4 周统计口径与目标

```bash
node scripts/nightly-stats.mjs          # 最近 28 天 schedule 运行（只读 gh + 下载 JUnit artifact）
node scripts/nightly-stats.mjs --days 14
```

- **运行通过率** = `conclusion=success` 的已结束 schedule 运行数 / 窗口内已结束 schedule 运行数；目标 **≥ 90%**。
- **flaky 率** = JUnit 中 `type="flaky"` 的用例数 / 已执行用例数（不含 QUARANTINE 跳过）；目标 **< 5%**。
- 缺 JUnit 的运行不计入用例口径（预检阶段失败或 artifact 已过期，独立计数提示）。

### 基线（2026-12-17 采集，窗口 2026-11-19 ~ 2026-12-17）

| 指标 | 值 | 目标 | 达标 |
|---|---|---|---|
| schedule 运行次数 | 26 | — | — |
| 运行通过率 | 13/26 = **50.0%** | ≥ 90% | 未达标 |
| 有 JUnit 的运行 | 4 次（12-10 起才有 JUnit 上传；12-15/12-16 预检失败无 JUnit） | — | — |
| flaky 率 | 9/48 = **18.8%** | < 5% | 未达标 |
| 缺 JUnit | 22 次（历史运行 + 预检失败） | — | 仅作口径提示 |

说明：
- 通过率偏低的主因：12-15、12-16 连续两次在 `check-rls` 预检失败（RPC 白名单未随迁移登记，
  已于 P0-1/#223 修复）；更早失败含重试仍失败的用例与预检问题，JUnit 上线前无结构化明细。
- flaky 率样本仅覆盖 4 次有 JUnit 的运行（12-10/12/13/14），偏高且样本小；2026-12-17 全绿
  run（12 直接通过 / 0 flaky）与上述两处 flaky 修复后，未来 4 周继续用 `nightly-stats.mjs`
  按周复核，目标为 4 周通过率 ≥ 90%、flaky < 5%。

## 6. 测试分层与数据隔离（P1-5，2026-12-17）

**分层规则**（`scripts/test_e2e_layering.mjs` 在 PR Node 回归里机器校验第 1、3 条）：

1. **PR / main 门禁（快速、确定性）**：纯逻辑 / 数值 / 动画时序 / 布局细断言一律写 Node 或组件测试
   （`scripts/test_*.mjs`，进 `ci.yml` Node Regression）：
   - 纯函数直接用浏览器静态页 `import` 产品模块（`test_bloom_entry_icons.mjs`、`test_bloom_logic.mjs`），
     不登录、不连库；
   - 时序用 Playwright `page.clock` 假时钟推进（`test_toast_component.mjs` 覆盖 duration / 串行队列 /
     操作入口插队 / urgent 抢占 / 淡出移除），不靠真实时间 sleep；
   - 布局不变量加载真实 `css/style.css` + `js/toast.js`（文案行数、宽度上限、不压 FAB、对比度、
     pointer-events 契约），曾在夜间 `test_undo_complete.py` 里的 H3/H4 已下沉到这里；
   - 静态源码/目录一致性（30 种花 × 4 形态 × SQL 种子）同样进 PR。
2. **夜间 Web E2E（冻结在 12 条）**：只保留「跨页 + 真实测试库 + Realtime 双账号」的端到端用户旅程。
   `scripts/run-web-e2e.mjs` 的 `ALL_FILES` 与 `scripts/test_e2e_layering.mjs` 的
   `EXPECTED_NIGHT_FILES` 必须完全一致；新增交互先考虑下沉到第 1 层，确有全链路必要才显式改两处清单
   （走 PR 评审）。暂停项（目前仅 `test_achievements`）在 `PAUSED_E2E` 显式登记，禁止出现未登记的新
   `scripts/test_*.py`。
3. **数据隔离与准备**：
   - Web 通道测试数据统一 `E2E-测试-` 前缀；APP 通道用 `E2E-APP-`。`scripts/reset-test-db.mjs`
     fail-closed（比对生产 URL）、只按显式 id 删除、只删 Web 前缀并排除 APP 前缀，非测试数据只报告不删；
     读/删彼此独立的表已并发执行（`Promise.all`）。
   - 每条 E2E 必须从 `e2e_common` 引入 `resolve_base`（`/__dbinfo` 自证测试库）、`load_test_creds`
     （只读 `.env.test` 测试账号）与 `cleanup_test_data`，由 `test_e2e_layering.mjs` 静态检查。
   - 共享测试库仍是串行独占：`e2e-web-full.yml` 与 `ci.yml` 的 Admin E2E 共用仓库级 concurrency 组
     `e2e-test-db`（`cancel-in-progress: false`）；数据准备能合并的走批量请求（如花谱 25 行一次
     upsert），不再新增并发写同一测试库的作业。
4. **PR/main 稳定 smoke**：第 1 层的组件/契约测试即作为 PR 门禁的稳定 smoke（不依赖 Secrets/测试库），
   不把整套 Python E2E 搬进 PR；三个 preflight 左移已在 P0-1 完成。

### 6.1 夜间 E2E 场景登记与预算棘轮（P0，2026-12-27；P1/P2 收口 2026-12-28；P3 预算重校 2026-12-30）

> 背景：P1-5 只冻结了「12 个文件名」；新功能把场景追加进已有文件（`test_bloom_stage.py` 冻结时 5,551 行 →
> 2026-12-27 #247 合并后达 10,307 行）即可绕开，守卫只比对文件名所以仍全绿。P0 把「场景 + 预算」一起机器化。

- **唯一权威清单**：`scripts/e2e-nightly-manifest.json` 登记 12 个夜间文件的场景（`scenarios`）与预算
  `maxLines` / `maxChecks` / `maxDurationSec`，以及 `totalMaxDurationSec`；文件顺序与 `ALL_FILES` /
  `EXPECTED_NIGHT_FILES` 一致。
- **预算棘轮（硬，PR 门禁红）**：`scripts/test_e2e_layering.mjs` 静态计量每个 `test_*.py` 的行数与行首
  `check(` 调用数，超过 manifest 上限即失败。**上限只降不升**：确需新增核心场景必须显式改 manifest 并走
  PR 评审（说明为何不能下沉），不得往已有文件静默追加章节；行数/`check(` 数下降时顺手下调上限。
- **时长预算（P2 起可硬约束）**：`scripts/run-web-e2e.mjs` 把实测每文件耗时与全量总耗时对照 manifest
  的 `maxDurationSec` / `totalMaxDurationSec`；**默认仅报告**（汇总与 Actions Run Summary 打 ⚠️，不参与
  退出码），**显式 `--enforce-budget` 时超限判失败**（退出码 1 + `::error`；`--files` 子集只比较单文件
  预算、不比较总时长；`shouldFailForBudget` 纯函数由 `test_e2e_layering.mjs` 负例自证）。夜间 workflow
  `e2e-web-full.yml` 已显式传 `--enforce-budget`。**预算校准（2026-12-28 收口）**：旧 574.8s 基线来自
  2026-12-25 run 51830751681（逐文件上限 28.8/21.6/22.3/29.9/158.2/28.8/10.3/17.0/9.9/207.6/36.4/4.0）；
  2026-12-27 夜跑 run 52148906876 失败后曾临时上调为 664.1s（PR #258）。P1 12 文件下沉收尾 + 固定开销压缩后，
  以 2026-12-28 六轮 CI 全量实测（run 52237012506 首次运行耗时——其中 reminder 首次在末步因埋点幂等补投
  409 噪声判红但已跑完全部步骤，按 24.9s 计并已修复为按 response 实锤精确抵扣；run 52283910114 12/12
  直接通过 0 flaky、总耗时 277.0s；run 52286259723 12/12 直接通过 0 flaky、总耗时 276.6s，仅 undo 9.5s
  超初版 9.0s 预算 1 项；run 52288002179 慢环境窗口各文件较正常慢 30–70%，且 `test_trash.py` 在删除→
  撤销后遇迟到 Realtime 删除回声竞态失败，已改为等撤销/恢复 PATCH 后刷新验真落库并清回声；run 52290336438
  11 直接通过/1 失败：`test_trash.py` 修复生效 PASS 8.1s，`test_bloom_stage.py` 因 P1 压缩的蝴蝶提前点击
  缺陷失败（已改为等停驻花/叶后点击），camera 10.8s 略超旧基线封顶 10.3s；run 52293205764 10 直接通过/
  2 flaky/0 失败、总 468.0s（含重试）：`test_blindbox.py` 首次 87.4s 仅「常驻可点提示」瞬态失败（已改为
  与格子同轮等待可见收口）、`test_env_switch.py` 首次 3.8s 因离线草稿入队早于 app 启动末尾补发队列被
  当成待联网重放清空 `@test` 键（已改为入队前等 `data-list-ready`），camera 10.9s 封顶 10.3；run 52297603054
  （458fdfb，预算 451.7s）11 直接通过/1 失败、总 387.3s（含重试）：仅 `test_bloom_stage.py` 两次在末步
  「零页面错误」因 2 条 track.js 幂等补投 `/rest/v1/events` 409 网络层 console 噪声失败——已接入与 reminder
  相同的 response 实锤条数精确抵扣、未改预算；首次尝试 103.9s 在预算内，其余 11 文件直接通过且均在预算内，
  合计 179.9s）逐文件较慢值
  为锚，×1.15（约 15% 抖动余量）向上取整到 0.1s，且逐项不超过旧基线（trash 21.5<21.6、reminder
  28.7<28.8、camera 封顶 10.3、env 封顶 4.0）：`totalMaxDurationSec = 451.7s`（< 旧基线 574.8s，逐文件
  预算之和，较旧基线 -21.4%），单文件上限见 manifest（bloom 169.9s / blindbox 100.6s / note_ceremony 35.8s /
  reminder 28.7s / trash 21.5s / pin 22.2s / offline 19.1s / todo_comments 16.1s / undo 14.0s /
  camera_image 10.3s / edit_todo 9.5s / env_switch 4.0s）。
  预算锚定 CI 夜跑；本机全量实测耗时约为 CI 的 1.3–2.2×（本地网络/测试库链路慢），本地默认报告模式可能
  显示超预算但不判失败，以 CI 夜跑为准。
- **分层归属决策树（新增断言先选层）**：
  1. 纯逻辑 / 数值 / 概率 / 内容表 / 静态一致性 → Node 测试（`scripts/test_*.mjs`，import 真实产品模块，PR 门禁）；
  2. 组件行为 / 动画时序 / 布局细断言 / 视觉 → 组件测试（真实 `css/style.css` + `page.clock` 假时钟 + 显式开特效 + 视觉快照，PR 门禁）；
  3. API / DB 语义 / RLS / RPC / 迁移 → PGlite 迁移测试或测试库 API 集成测试（无浏览器）；
  4. 只有「跨页 + 真实测试库 + Realtime 双账号」用户旅程 → 夜间 E2E；
  5. GPU 合成 / Capacitor 原生桥 → 真机人工验收（交付时列明未验证项）。
- **E2E 只断言**：用户可见结果 + 回读持久化数据（DB/API）+ 双账号 Realtime 同步；数值曲线、关键帧、
  画布尺寸、style 变更次数、CSS 细断言不得新增进 `scripts/test_*.py`。
- **初始基线（2026-12-27，`481e7ac`）**：`test_bloom_stage` 上限 = 合并 #247 后的 `origin/main` 实测值
  （10,307 行 / 322 checks）；其余 11 个文件同 main 基线。**显式上调（同日 PR #250）**：测试渠道专用
  「余温」模拟在 `test_bloom_stage.py` 15.6 节新增 3 个 check（真实测试库 RPC + profiles 另一伴 + DOM
  快照链路，静态部分已由 `test_prod_clean.mjs` 覆盖，不可下沉至 Node 层），经 PR 评审后
  `test_bloom_stage` 上限调整为 10,470 行 / 325 checks；其余 11 个文件不变。**显式上调（同日可见性打磨）**：
  坠落物/余温可见性打磨仅扩展既有断言（未新增 `check(`，325 不变；面板选中保持、浮粒样式、余温 40px+halo），
  经 PR 评审将 `test_bloom_stage` 行数上限调整为 10,520 行 / 325 checks；P1 迁移下沉后逐级下调
  （方向：总耗时 ≤ 300s、单文件 ≤ 90s 过渡 / 60s 终态）。
- **P1 下沉（2026-12-28）**：夜间 E2E 只保留真实旅程，纯逻辑/视觉细节下沉 PR 门禁 Node/组件测试（全部只读
  静态页或真实模块，挂 `guardReadOnly`，零网络、不登录不连库）：
  - `test_bloom_stage.py`：§16 静态守卫 33 项 → `test_bloom_static_guards.mjs`；§9 注册表/曲线/顶栏渲染/
    25 种离屏 probe → `test_bloom_registry.mjs`；§9 30 种视觉不溢出/写实开瓣/叶形 DOM →
    `test_bloom_visual_probe.mjs`（复用产品 `createBloomProbe`）；E2E §9 仅留绣球 + 铃兰 2 种真实舞台整合
    抽样。上限经收尾轮降至 5,744 行 / 211 checks（见下），`maxDurationSec = 169.9`。
  - `test_blindbox.py`：§4 纯逻辑 + §11.1 升星口径 → `test_blindbox_logic.mjs`（24 项）；上限 1,298→1,101 行 /
    184→159 checks，`maxDurationSec = 100.6`（预算第二高项，下一步继续下沉其等待步骤）。
  - `test_undo_complete.py`：H1 toast 动态几何 → 既有 `test_toast_component.mjs`（新增鼓励语池最长句同步
    守卫）；上限 275→199 行 / 16→11 checks。
  - `test_camera_image.py`：图源二级选择 + `capture=environment` content attribute 契约 →
    `test_image_source_contract.mjs`；上限 214→208 行 / 16→12 checks；E2E 保留真实 file chooser 上传/
    压缩/多图/徽标链路。
  - `test_env_switch.py`：离线队列分键纯模块断言 → `test_offline_queue_env.mjs`；上限 207→196 行 /
    19→17 checks；E2E 保留真实切换后草稿不串键与零生产出网硬闸。
  - **P1 后续轮（2026-12-28）其余 7 个夜间文件下沉**：E2E 保留真实 DB/Realtime/双账号旅程，组件/契约细节
    全部下沉 PR 门禁 Node 测试（挂 `guardReadOnly`，零网络、不登录不连库）：
    - `test_trash.py`：回收站弹层 UI 契约（空态/加载失败/元信息/恢复与失败回滚/两段式删除 3s 自动解除/
      关闭 250ms 摘除）→ `test_trash_component.mjs`（18 项）；上限 138→137 行 / 11→10 checks。
    - `test_reminder.py`：`?e2e_reminder=1` 钩子、stub 调度/取消、300ms 防抖对账与多退少补 →
      `test_reminder_component.mjs`（21 项）；上限 434→426 行 / 39→34 checks。
    - `test_todo_comments.py`：留言板 DOM 契约（徽标/未读水位/弹层结构/回复前缀含软删父昵称/编辑态/
      两段式删除/爱心/关闭摘除）→ `test_comments_component.mjs`（27 项）；上限 380→361 行 / 42→35 checks。
    - `test_note_ceremony.py`：珍藏仪式 v3 动画状态机（回调顺序/暗场交接/逐字熄灭/canvas 生命周期/
      reduced-motion 与空文本降级）→ `test_note_ceremony_component.mjs`（16 项）；上限 231→227 行 / 27→23 checks。
    - `test_edit_todo.py`：保存链路契约（`closeNotePanel` 定义、独立 try/catch 关面板、成功/失败文案时序、
      面板单实例/ESC 摘除/`db.updateTodoText` 外部形状）→ `test_edit_todo_contract.mjs`（15 项，纯静态）；
      上限 194→177 行 / 15→11 checks。
    - `test_pin.py`：置顶章头无图标/卡片唯一 `.todo--pinned` 信号/菜单入口/乐观更新与落库 toast 时序 →
      `test_pin_contract.mjs`（15 项，纯静态）；上限 324→266 行 / 31→29 checks。
    - `test_offline.py`：离线队列按环境分键与损坏 JSON/`removeOfflineOp`/`isOfflineError` →
      `test_offline_queue_env.mjs` §④（扩至 20 项）；上限 208→186 行 / 19→17 checks。
    - 其余（undo/blindbox/camera/env 等）同步按本轮实测收紧行数/check 上限；6 个新 Node 测试加入
      `ci.yml` Node Regression（PR 门禁）；新断言不得回流 E2E。
    - **P1 收尾轮（2026-12-28）bloom §13–§15 下沉**：新增 `scripts/bloom_harness.mjs`（本地静态服务加载真实
      `public/js` + `/css`，仅把 `db.js`/`supabase.js` 替换为内存 stub，零网络/零登录，挂 `guardReadOnly`）；
      `test_bloom_stage.py` §13 整段（测试包真实动效通道/白名单 CSS/水滴与花肥 FX/弹簧/赏花重播/土屑/
      empty_pool）与 §14 剪影/30 档 sweep → `test_bloom_fx_sweep_component.mjs`（35 项）；§15.2/§15.4/§15.6
      四时场景/粒子/彩蛋/余温 DOM/降级静态 → `test_bloom_scene_component.mjs`（27 项）；照料轮播 13.4s/时间桶
      5 组/署名/无轮播 4.6s/测试工具面板 4 组映射与选中保持 → `test_bloom_care_tools_component.mjs`（22 项）；
      E2E 保留真实库重置与 ledger 幂等、种子袋 FX、来访者放走/双端 Realtime 余温、花礼全链路、测试面板真实
      RPC；上限 8,511→5,744 行 / 274→211 checks（同步清理 13 个不再引用的 helper）；§11 花卡 rAF 采样改 15s
      时间窗 + 显式停止；§15.2 蝴蝶命中区改等入场/悬停/飞向落点全部结束并停驻花/叶视口内再点击（`placed && !entry && !air && !wander` + 视口检查），修复 P1 压缩仅等 `mode=idle` 时可能点在入场路径/视口外导致 `Element is outside of the viewport` 的缺陷。
    - **短用例固定开销压缩（2026-12-28）**：`run-web-e2e.mjs` 注入 `E2E_RUNNER=1`，12 个文件跑批模式跳过
      每文件重复的收尾 `cleanup_test_data()`（单跑仍兜底，跑批器逐文件前已归零；`cleanup_test_data` 符号
      保留满足隔离契约）；`test_trash.py` 软删改等 PATCH `deleted_at` 响应并移清理到 `browser.close()` 后；
      `test_todo_comments.py`/`test_note_ceremony.py` 用 `wait_realtime_joined`（频道 `state=joined` +
      3s 推送就绪缓冲）替代 4s/4.5s 固定等待；`test_env_switch.py` 登录跳过列表就绪等待、去 600ms 空等；
      上限同步收紧（trash 137→134、bloom 8,511→5,744）；`test_trash.py` 撤销/恢复后刷新验真落库并清迟到 Realtime 删除回声（行数 135→134、checks 不变）。
    - **轮询与等待开销再压缩（2026-12-28）**：`wait_until` 默认轮询 80→30ms；`login()` 去掉被
      `fill`/`click` 与 `data-app-ready`/`data-list-ready` 蕴含的显式选择器等待（`wait_list=False`
      如 env_switch 只等 app-ready）；`wait_realtime_joined` 的 3s 推送就绪缓冲保留并导出
      `REALTIME_SETTLE_MS`，comments 用例把该 3s 与另一端冷启动/首登检查重叠、发送第二条前补足；
      camera Storage 计数改被动 response 监听（去掉 `page.route` continue 绕行）并改用 Playwright
      原生 `wait_for_selector` 等预览/徽标/toast；edit/env/note 复用 helper/直接 click 自动等待、
      reload 改 `commit` 后等既有就绪信号；note 3 次登录不读待办列表、改 `wait_list=False` 只等 app-ready
      （铃铛/弹窗就绪由后续显式等待兜住；本机 profiler 47.7→43.0s）；reminder/bloom/env 对 `track.js` 幂等补投（reload 打断批量上报后
      23505 逐行恢复）产生的 `/rest/v1/events` 409 网络层 console 噪声按 response 实锤条数精确抵扣，
      其余报错/页面异常仍判红；上限同步收紧（camera 190→162、edit 176→171、env 181→178）。
      慢环境实测再修两处测试侧竞态：`test_env_switch.py` 离线草稿入队前等 `data-list-ready`（app init 末尾
      同一同步段会补发已有离线队列，抢先入队会被当成待联网重放清空 `@test` 键）；`test_blindbox.py`
      图鉴常驻提示与格子同轮等待可见收口（8s）防慢环境首帧瞬态；`test_bloom_stage.py` 末步「零页面错误」
      也接入 `page.on("response")` 实锤 `/rest/v1/events` 409 条数精确抵扣（仅等量抵扣 console 409，其它
      报错/页面异常照红；行数上限 5,747→5,744）。run 52304983354（e2c67a2）中 `test_note_ceremony.py`
      两次在「留言内容正确且单条按钮文案为『长按珍藏』」失败（实际空串）：`--show` 已让
      `visibility:visible`（`is_visible` 为真）但淡入首帧 `opacity` 仍为 0，Chromium 该帧 `innerText`
      返回空串；`wait_list=False` 后 B 启动负载使该帧在 CI 稳定被撞上（本地 CPU 4× 复现、DOM
      `textContent` 完整）。已把该文件 `#noteContent` / `.note-read__dismiss-text` 读取由 `inner_text`
      改 `text_content`（行数 227/checks 23 不变，断言等价，弹窗可见性仍由「阅读态打开」校验；CPU 4×
      三连 23/0）。run 52310051241（a01fe3d）12/12 直接通过、0 flaky、总 321.0s（note 27.7s 修复生效），
      仅 camera 10.6>10.3 超旧基线封顶 0.3s → 曾把 camera 登录改 `wait_list=False` 只等 app-ready，但 CI 分步计时
      （临时基准分支）证明更慢，且只等 app-ready 时启动基线可能在首条待办建好后整份替换列表（app.js 已知边界），
      已回退为等首屏基线落地（单跑 9.7s vs 10.3s）。run 52312737521
      （3b4fcba）11 直接通过/1 flaky/0 失败、总 357.1s（含重试）：`test_env_switch.py` 首次仅末步「全程无
      页面 JS 错误」收到 1 条 track.js 幂等补投 `/rest/v1/events` 409 网络层 console 噪声失败（3.6s，14/1）、
      重试 3.9s 通过（合计 7.5>4.0）；camera 11.1>10.3 为慢环境窗口（其余文件普遍慢 10–25%）→ 已为
      env_switch 接入同一 response 实锤精确抵扣（行数 178/checks 15 不变，本机单跑 15/0），camera 不抬预算
      （旧基线封顶 10.3）。run 52408379056（6664e75）12/12 直接通过、0 flaky、总 295.4s，camera 回退等首屏基线后 9.6s≤10.3s（wait_list=False 时实测 10.3–11.5s：启动基线可能在首条待办建好后整份替换列表），--enforce-budget 通过。
- **三屏定版与心里话精简的 PR 门禁测试（2026-12-30，2026-12-31 补纪念日 FX 与概念 A 第二版）**：新增 `scripts/test_theme_screens_component.mjs`
  （初始 44 项，挂 `guardReadOnly`、零网络、本地静态台架：真实 `login.html`/`login.js`、真实 `index.html` `#anniPanel`
  片段 + `anniversary.js` + `style.css`、空状态源码契约 + 真实 CSS；覆盖 08/13/20 点三时段图、1.5s 天数与
  0.9s 错峰倒计时滚动、跨时段交叉淡入、reduced-motion 直达终值与三屏定版样式；2026-12-31 补纪念日 hero
  环境动效层三时段结构/关键帧/reduced-motion 与 e2e-stable 静止/`#anniHero[data-slot]` 同步断言；同日扩至
  **59 项**覆盖概念 A 第二版「手账明信片」结构/真实 CSS/三时段运行时样式、清晨增强（大柔光 + 日核 + 9 光尘）、
  中午方案 B（干净底图 + 3 只原图蝴蝶 sprite 原位 `getBoundingClientRect` 偏差 <0.6px + 轻扇翅，无旧假蝴蝶/花瓣）、
  晚上沿用、旧 6 组 keyframes 退场、`sw v58` 与 9 项资产预缓存；同日再扩至 **70 项**（sw v59）：测试环境动效例外
  （`env-switch.js` 写 `data-app-env` → `anniversary.js` 按 `isFxEnabled() && !prefers-reduced-motion()` 挂
  `.anni-panel--motion` → `style.css` 12 组白名单恢复面板入场/封缄/三行/0.55s 过渡与三时段 FX；自动化
  `__e2e_fx_off=1` 仍静止、真机测试环境人工验收动效运行且蝴蝶 transform 变化）与测试环境时段切换条
  （`anniversary-test-tools.js` 门禁/无 innerHTML/无静态标记、固定 13:00 四按钮默认真实、切清晨/晚上写
  `anni_test_slot` 并换图、30s 巡检不抢切、关闭重开保持覆盖、点真实清空回中午、生产不挂载且残留覆盖被忽略）；
  同日 v60 再扩至 **74 项**（sw v60）：清晨去 9 光尘改原图心形气球 sprite 原位（包围盒 347,196–468,317 偏差 <0.6px、绕结 pivot 66.12%/97.52%、`anni-balloon-bob` running）、
  晚上 7 冷星 + 1 暖星（W2 保留、W1/W3 坐标不在 DOM）+ 11 颗树上真实灯泡原位对齐与 `anni-bulb-twinkle` 微闪（450ms opacity 真变化）+ 4 只柔光斑萤火虫
  （`anni-firefly.webp` 112×112 无 box-shadow）、13 组 keyframes/白名单与 `sw v60` 预缓存（清晨干净底图 + 气球 + 萤火虫，旧 `anni-morning.webp` 不预缓存）；
  加入 `ci.yml` Node Regression 且不新增夜间 E2E 文件）；
  `test_note_ceremony_component.mjs` 同步更新为 28 项（去印章/外圈暖光/珍藏 toast，
  第一收点改光爆采样 + 完整 phase 顺序）；`test_note_ceremony.py` 仍保持 **227 行 / 23 checks**（≤ manifest
  棘轮，仅更新断言选择器与无 toast 校验）；`test_sakura_colors.mjs` 登录断言改为 3D 童话定版（天空蓝底 +
  任务板图加载 + 暖白卡片 + 暖色果冻按钮）并把新暖色值登记进 `WARM_HUE_ALLOWLIST`（59 项）。
- **P3 预算重校与步骤级测量（2026-12-30）**：旧校准（2026-12-28 六轮较慢值 ×1.15）叠加「逐项不超旧基线
  run 51830751681」把 camera 封顶 10.3（#258 曾临时上调 12.5，#259 又压回 10.3）、env 封顶 4.0，形成零余量锚；
  run 52413909064（279af51，12/12 直接通过、0 flaky、总 379.0s）在慢环境窗口因 camera 13.7>10.3、comments
  21.7>16.1、env 4.1>4.0 三项超预算判红（pin 21.8≤22.2、其余 8 文件在预算内）。同代码 4 轮不同窗口实测
  （均 12/12 直接通过 0 flaky：run 52408379056 295.4s / run 52410771075 282.7s / run 52413909064 379.0s
  慢窗口 / run 52600936876 294.7s 定时）逐文件上界 camera 13.7、comments 21.7、pin 21.8、env 4.1（慢窗口
  相对快跑 1.5–1.9×；另 run 52397920134 为 8d06ff5 代码的极端慢窗口 886.6s 且 bloom 470.6s 失败，不与同代码
  4 轮可比、不纳入锚）。重校规则：同代码 4 轮不同窗口实测上界 ×1.1 向上取整到 0.1s —— pin 22.2→24.0、
  camera 10.3→15.1、comments 16.1→23.9、env 4.0→4.6；其余 8 文件现值已 ≥ 包络×1.1（undo 12.7×1.1=14.0
  持平）维持；`totalMaxDurationSec = 466.7s`（逐文件预算之和）。判定口径不变：仍单轮超限即红、
  `--enforce-budget` 不放松。测量升级：`run-web-e2e.mjs` 由 `spawnSync` 改 `spawn` 流式逐行转发并注入
  `PYTHONUNBUFFERED=1`（CI 日志行时间戳即真实步骤时间）；`e2e_common.make_checker` 与 `test_blindbox.py`/
  `test_env_switch.py` 每个 check 行尾附「⏱ +本步 / 累计」耗时（行数/check 数不变），供时长预算做步骤级
  归因。本轮不改 camera/comments 测试代码：本地步骤数据显示 camera 18.5s 中登录 5.0s + 4 次上传 11.5s 占
  89%、comments 23.5s 中双账号登录 9.2s + Realtime 往返约 8s 占 73%，均为真实链路必需成本（comments
  首登播种语义数据依赖，双账号登录不可并发）。
- **现状与下一步**：本轮后 12 个夜间文件合计 9,154 行 / 563 checks（较 8d06ff5 的 12,143/657 再减
  2,989 行 / 94 checks）；P2 时长预算按 2026-12-28 六轮实测（较慢值 ×1.15，逐项不超旧基线）为全量 451.7s
  （bloom 169.9s、blindbox 100.6s），较临时 664.1s 与旧 574.8s 基线分别下降 32.0% 与 21.4%；2026-12-30
  P3 按同代码 4 轮不同窗口实测包络重校为 466.7s（见上，camera/comments/env/pin 四项上调），较临时 664.1s
  与旧 574.8s 分别下降 29.7% 与 18.8%；run 52283910114
  实测总耗时 277.0s、run 52286259723 实测 276.6s 均 12/12 直接通过 0 flaky（后者初版预算下 undo 9.5>9.0
  判 1 项超预算；run 52288002179 慢环境 408.1s 且 trash 竞态失败 → 已补刷新等待并按六轮较慢值重校准；
  run 52290336438 383.6s，trash 修复后 PASS 8.1s，bloom 提前点击缺陷已修复，camera 10.8 略超旧基线
  封顶 10.3；run 52293205764 468.0s（含重试）10 直接通过/2 flaky/0 失败：blindbox 首次 87.4s 常驻提示
  瞬态、env 首次 3.8s 启动离线队列补发竞态 → 已分别改为等待提示可见与入队前等 data-list-ready；
  run 52297603054 387.3s（含重试）11 直接通过/1 失败：bloom 两次仅末步 2 条 `/rest/v1/events` 409
  console 噪声失败，已接入 response 实锤精确抵扣；慢环境窗口 run 52300736691 12/12 直接通过 395.7s
  但 3 项超预算（camera 12.5>10.3、comments 16.8>16.1、env 4.3>4.0，camera/env 受旧基线封顶约束），
  正常窗口 run 52302503148 12/12 直接通过 298.6s 仅 note_ceremony 37.3>35.8 超出 → 已改为 note 3 次
  登录跳过列表就绪等待（本机 profiler 47.7→43.0s、23/0）；run 52304983354（e2c67a2）11 直接通过/1 失败、
  总 351.4s（含重试）：note 两次因 `--show` 淡入首帧 `opacity=0` 时 `innerText` 空串失败（22/1；本地 CPU 4×
  复现、DOM `textContent` 完整）→ 内容/按钮文案读取改 `text_content`（行数 227/checks 23 不变，CPU 4× 三连
  23/0）；同轮慢环境 camera 15.5>10.3、note 55.1>35.8（含重试）超预算、其余 10 文件预算内；run
  52310051241（a01fe3d）12/12 直接通过、0 flaky、总 321.0s（note 27.7s 修复生效），仅 camera 10.6>10.3
  超旧基线封顶 0.3s → camera 登录已回退为等首屏基线落地（CI 分步计时：wait_list=False 单跑 10.3s vs 默认 9.7s，
  且只等 app-ready 有启动基线整份替换列表的已知边界）；
  run 52312737521（3b4fcba）11 直接通过/1 flaky/0 失败、总 357.1s（含重试）：env_switch 首次 409 噪声
  （3.6s 14/1）+ 重试通过 3.9s（合计 7.5>4.0）、camera 11.1>10.3（慢环境窗口）→ 已为 env_switch 接入
  events 409 精确抵扣（行数 178/checks 15 不变、本机 15/0）；run 52408379056（6664e75）12/12 直接通过、
  0 flaky、总 295.4s，camera 9.6s≤10.3s、`--enforce-budget` 通过 → 最终提交重跑确认）。
  方向（总耗时 ≤300s、单文件 ≤90s 过渡 / 60s 终态）：快跑总耗时已达 ≤300s，但预算按含慢环境抖动保守
  校准为 466.7s；bloom 实测 91.6–147.7s（预算 169.9s）与 blindbox 65.2–87.4s（预算 100.6s）仍高于单文件
  90/60s 目标；下一步继续下沉 `test_bloom_stage.py` §11–§12 的视觉/动效断言与 `test_blindbox.py` 的等待类
  步骤，再按 CI 实测逐级下调 manifest 预算（只降不升）。
