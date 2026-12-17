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
| `test_pin.py` | 早期问题（绝对计数 vs 测试库真机人工数据、Realtime 订阅窗口）已在 2026-10-06 与既有提交修复为增量断言 + 4000ms 窗口 | 本批无需改动，保持观察 |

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
