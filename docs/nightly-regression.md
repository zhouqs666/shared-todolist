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

### 6.1 夜间 E2E 场景登记与预算棘轮（P0，2026-12-27）

> 背景：P1-5 只冻结了「12 个文件名」；新功能把场景追加进已有文件（`test_bloom_stage.py` 冻结时 5,551 行 →
> 2026-12-27 #247 合并后达 10,307 行）即可绕开，守卫只比对文件名所以仍全绿。P0 把「场景 + 预算」一起机器化。

- **唯一权威清单**：`scripts/e2e-nightly-manifest.json` 登记 12 个夜间文件的场景（`scenarios`）与预算
  `maxLines` / `maxChecks` / `maxDurationSec`，以及 `totalMaxDurationSec`；文件顺序与 `ALL_FILES` /
  `EXPECTED_NIGHT_FILES` 一致。
- **预算棘轮（硬，PR 门禁红）**：`scripts/test_e2e_layering.mjs` 静态计量每个 `test_*.py` 的行数与行首
  `check(` 调用数，超过 manifest 上限即失败。**上限只降不升**：确需新增核心场景必须显式改 manifest 并走
  PR 评审（说明为何不能下沉），不得往已有文件静默追加章节；行数/`check(` 数下降时顺手下调上限。
- **时长预算（阶段 0 只报告）**：`scripts/run-web-e2e.mjs` 把实测每文件耗时与全量总耗时对照 manifest
  的 `maxDurationSec` / `totalMaxDurationSec`，超限只在汇总与 Actions Run Summary 打 ⚠️（不参与退出码；
  硬约束留到 P2 迁移完成、预算下调后再开）。基线：2026-12-25 UTC 成功夜跑（run 51830751681，575.0s）。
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
