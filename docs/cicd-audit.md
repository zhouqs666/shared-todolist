# CICD 运行现状复核与差距清单

> 复核时间：2026-12-10　复核对象：`zhouqs666/shared-todolist`（有爱 Todo）
> 数据来源：GitHub Actions 运行记录与失败日志、`app_versions` / `app_native_versions` 表、git 历史、仓库设置 API、失败截图 artifact
> 配套文档：`docs/cicd-map.md`（流程全图与文件对照）、`docs/release-runbook.md`（发版手册）

> **进度（2026-12-10 19:20 更新）**：12 项里**已完成 5 项**（P0-2、P1-4 机制、P1-5、P1-6、P2-10），
> **部分完成 1 项**（P0-1 的 2a / 2b 已做，2c 待做），其余未动。
> ✅ 所有改动已合并进 main（19 个 PR）；依赖漏洞 critical / low 清零（49 → 23），开放 PR 归零；
> 热更 **3.10.2** 已发布（含 supabase-js 2.120，回读校验通过）。
> 当晚的夜间回归跑的就是这份代码。
> 交接细节、复核命令、下一步顺序见文末 **[七、交接记录](#七交接记录任何工具从这里接手)**——
> 不要只看本节的状态标记，状态是可以被声称的，复核命令才是证据。

## 结论

1. **PR 门禁是健康的**：近 40 次 CI 39 绿 1 红，唯一一次红在 PR 上被拦下，3 分钟后同分支转绿。
2. **CD 侧基本空转**：`release-web` 最后一次运行是 2026-09-17，5 次运行里只有 1 次真写生产（9-14，且是链路验证 + 回滚演练）；`release-apk` 3 次全是守卫验证预演，从未成功；9-14 之后 56 次发版全部走本地脚本，审批门 90 天只用过 1 次（自审）。
3. **夜间全量回归长期红**：run 级 26/40 绿（65%），但 26 次绿里有 15 次含 flaky，**全部套件首次即通过的只有 11 次（27.5%）**；12-07 之后仓库无提交，红灯无人处理。

一句话概括：**防提交的门是好的，防发布的门是空的。**

**（2026-12-10 当日进展）** 上面前三条是复核时刻的历史快照，不改写。当天补掉了 4 项：
本地发布强制回读（P0-2）、夜间失败自动开 issue + 隔离名单 + `test_reminder` 两条断言改轮询（P1-4）、
JUnit 结构化报告 + 30 天留存 + 崩溃路径截图（P1-5）、文档实测数字修正（P2-10）。
验证方式是真跑：全量回归 **12/12 一次通过（533.3s，0 flaky）**，`test_reminder` 46.1s 通过。

但两点必须同时记住：
1. **CD 空转与审批门可绕过（P0-1）没有动** —— "防发布的门是空的"这个判断仍然成立。
2. **这批改动还没合并** —— 夜间回归只跑默认分支，未合并等于未生效。

---

## 一、实测运行数据

| 维度 | 实测 | 判定 |
|---|---|---|
| PR 门禁 CI（`ci.yml`） | 近 40 次 39 绿 1 红；单次 0.9–2.3 分钟（中位 1.6 分钟）；唯一红是 `Node Regression + Version Check` 里 `test_sticker_key.mjs` 导入 `public/js/track.js` 抛 `document.addEventListener is not a function`，3 分钟后同分支转绿 | 健康 |
| 夜间全量回归（`e2e-web-full.yml`） | 近 40 次全部由 schedule 触发；run 级 26 success / 14 failure（65%），但 26 次绿里 15 次含 flaky，**全部套件首次即通过只有 11 次（27.5%）**；单次 7.7–12.8 分钟（中位 8.9 分钟） | 退化 |
| CD · Web（`release-web.yml`） | 历史 5 次运行（9-14 四次、9-17 一次），run 全 success，但**只有 1 次真写生产**（9-14 08:44，version=2.7.65，notes「CD 首跑验证：内容与 2.7.64 一致，仅验证发布链路（随后回滚演练）」）；其余 4 次的 `正式发布（写生产）` job 被 skip（dry_run=true）；之后再无运行 | 停用 |
| CD · 壳（`release-apk.yml`） | 历史 3 次（全在 9-15），全 failure；3 次都是**刻意验证守卫**的预演（VERSION=2.1.29，notes「守卫验证」/「守卫验证（不写生产）」/「CI 预演验证（未写生产）」），被 build.gradle 守卫拦下（versionName 不一致 + versionCode 32 < 历史 33） | 从未成功 |
| 实际发版量（90 天） | 60 次（55 热更 + 5 壳）；其中 1 次走 CD（2.7.65），**其余 59 次全部本地执行**；9-14 那次 CD 之后 56 次（51 热更 + 5 壳）全部本地 | 双轨变单轨 |
| 线上版本 | 热更 3.10.1（2026-12-07 08:23 UTC）；壳 2.8.5 / versionCode 38（2026-12-05） | — |
| 发布审批（`production` 环境门） | 90 天内**用过 1 次**（2026-09-14，审批人 zhouqs666 自审，审批意见「批次 A 授权：验证 CD 审批门与 发布/回滚 链路」）；环境仅 1 位审批人、`prevent_self_review=false`、**`can_admins_bypass=true`** | 名存实亡 |
| DORA | 4.7 次/周，前置时间中位 43 秒，失败率 0.0%；1 次下线未归类（native/2.8.1） | 失真 |
| CodeQL | 300+ 次分析记录（API 可查到的全部，最早 2026-09-17）；4 条告警全部已处置（3 fixed + 1 dismissed），0 条开放 | 健康 |
| 依赖更新 | 16 个 Dependabot PR 开放，最老 2026-10-12 | 积压 |

口径说明：90 天窗口自 2026-09-11T03:52Z 起（即 `dora-metrics.mjs --days 90` 的窗口）。按自然日算，9-17 之后是 45 次（40 热更 + 5 壳）；按"最后一次 CD 运行"算，9-14 之后是 56 次。两个数都对，差别只在切点。

---

## 二、夜间失败归因

近 40 次运行、445 个套件实例（35 次跑 11 个套件，12-05 起加入 `test_achievements` 变 12 个）。日期为 run 创建日（UTC）；11-03、11-10、11-12、11-21、11-28 各有两次运行，同日两次会分别落在不同行（例：11-12 的两次里一次 `test_reminder` flaky、一次硬失败）：

| 套件 | 硬失败 | flaky | 失败形态 |
|---|---|---|---|
| `test_reminder.py` | 9（11-04、11-07、11-08、11-12、11-19、11-28 两次、12-06、12-07） | 9（11-01、11-12、11-17、11-21、11-22、11-24、11-26、11-30、12-01） | 两条断言交替挂：`FAIL 对账 stub 已调度该提醒 实际 scheduled=[]` 与 `FAIL 对账记录了取消 实际 canceled=[…]`；首次判定恒为 37 通过 / 1 失败（11-19 重试时两条同挂，36 / 2） |
| `test_note_ceremony.py` | 4（12-05、12-06、12-07、12-09） | 1（11-14） | 12-05/06/07 与 11-14 是**异常崩溃**：`send_note()` 里 `wait_for_selector("#noteInput", state="visible", timeout=8000)` 超时 ⇒ 留言面板根本没打开。12-09（3.10.1 之后）前 3 段全 OK，卡在第 4 段多条翻页：`B 收到两条未读（Realtime）`／`多条时按钮文案为「下一条」`／`点按翻页到第二条`／`两条均焚毁：铃铛熄灭`（仅首次），以及第 5 段 `降级路径立即关闭弹窗`（两次都挂）；首次 22 通过 / 5 失败，重试 23 / 4 |
| `test_pin.py` | 2（11-27、12-05） | 5（10-29、11-25、11-28 两次、12-02） | `冷启动后置顶章仍在页首` + `冷启动后甲仍在置顶章内`；12-05 是 `唯一一条被置顶后，该天章头不再渲染` |
| `test_todo_comments.py` | 2（10-29、11-25） | 4（11-03、11-12、11-27、12-09） | `冷启动后徽标仍是 1 条` + `对方端看到徽标 1 条` + `首次运行播种：对方端不给升级前的历史留言亮未读`；11-25 是 `对方端不刷新看到新内容 + 已编辑（Realtime UPDATE）`；12-09 是 `卡片出现气泡徽标：条数 1` + `自己的留言不产生未读圆点` |
| `test_blindbox.py` | 1（11-25） | 1（12-09） | `守卫全部未过时顺延到候选耗尽并给「已满星」兜底提示` 实际 `todoMissing: True`；12-09 是 `（fx off）NEW 角标立显` |
| `test_trash.py` | 0 | 3（11-08、11-25、12-01） | `撤销后待办恢复` / `回收站可见已删待办` |
| `test_env_switch.py` | 0 | 2（11-24、11-28） | `对生产库的请求全部被拦截出网` 拦截 0 条 —— 用例自己提示「0 条说明流程没走到网络层，隔离未被真正考验」 |
| `test_achievements.py` | 0 | 2（12-07、12-08） | `两次切换期间没有任何 PostgREST 请求` 实际抓到 `rpc/consume_login_count` |
| `test_undo_complete.py` | 0 | 2（10-30、11-15） | 超时异常 |
| `test_edit_todo.py` | 0 | 1（12-09） | 超时异常 |
| `test_camera_image.py` / `test_offline.py` | 0 | 0 | 40 次全绿 |

判断：

- `test_reminder` 是头号红灯：40 次里 18 次非 PASS（9 次硬失败），两条断言交替、恒定 37/1，形态像**测试桩 / 对账时序竞态**而不是功能坏了；但 9 次硬失败说明重试也救不回来，不能只靠重试兜底。
- `test_note_ceremony` 的 12-05/06/07 崩溃（面板打不开）与 3.10.1 说明里的「冷启动后几秒内点留言入口没反应」是同一处；3.10.1 之后（12-09）面板能打开了，但**第二条未读经 Realtime 到达**仍失败 —— 这是另一层问题，不是同一个。
- 失败截图**是有的**：`web-e2e-screenshots` 每次失败都上传（12-05 有 22 张、12-06 有 20 张、12-09 有 31 张）。但**异常崩溃不产生截图**（Playwright 异常不走 `e2e_common` 的超时截图钩子），只有断言级失败才截 —— 所以 note_ceremony 那三天没有截图可看，12-09 有。
- 按 run 级算绿灯率 65%，按"全部套件首次即通过"算只有 27.5%。flaky 被脚本明确标为"不算通过"，把它算进绿灯会美化数字。

---

## 三、能力覆盖矩阵

| 能力 | 状态 | 证据 |
|---|---|---|
| 提交即触发 CI | 有 | `.github/workflows/ci.yml` |
| PR 必需检查 | 有 | 3 个 required check + strict，禁强推 |
| 人工 code review | **无** | `required_approving_review_count=0` |
| 换壳自动化发布 | 定义有，实际停用 | `release-apk.yml` 自 9-15 零运行 |
| 发布审批（环境门） | 配置有，90 天用过 1 次（自审） | `production`：1 位审批人、`prevent_self_review=false`、`can_admins_bypass=true` |
| 发布后回读校验 | CD 强制，本地不强制 | `release-web.yml` 正式发布作业里 `verify-release.mjs` 是必经步骤（失败即红）；`release.mjs` 上传前另有包内 meta 回读；本地 `release.mjs` 结束**不**跑 `verify-release.mjs` |
| 预发环境 | **无** | `public/js/env-switch.js` 只有 `prod` / `test` |
| 灰度放量 | **无** | `app_versions` 无 rollout 列，`public/js/update.js` 无比例控制 |
| 夜间回归 | 有，长期红 | `e2e-web-full.yml`，近 40 次 14 红 |
| 失败报告归档 | 部分 | Admin E2E 有 Allure 报告；夜间回归有失败截图 + 服务日志（`retention-days: 7`），但**无 JUnit XML / 结构化报告** |
| 依赖自动更新 | 有，积压 | `.github/dependabot.yml`（5 个 group 已配，**无 auto-merge**）；16 个 PR 开放 |
| 代码扫描 | 有 | CodeQL，0 条开放告警 |
| 供应链固定 | 有 | 所有 `uses:` 固定到完整 commit SHA（`check-actions-pinned.mjs`） |
| 凭据扫描 | 有 | secret scanning + push protection 已开 |
| iOS 构建 | **无** | 无 `ios/` 目录、无 Xcode 工程 |
| 应用商店发布 | **无** | 自建 Supabase Storage 分发 |
| 灾备 / 回滚 | 部分 | 热更有回读与下线脚本；APK 因 versionCode 单调递增无法降版本覆盖 |

---

## 四、优先级清单

排序依据：是否已造成实际损失 > 是否让门禁失效 > 是否属于规模扩展问题。

### P0　已经出过事，或出事时没人拦

**1. 换壳发布绕过 CD，审批门可自审、可绕过**

**状态：🟡 部分完成（2026-12-10）**——2a / 2b 已做，2c / 2d 未做

> ✅ **2b 已完成**：`can_admins_bypass` 已改为 `false`（PUT 保留审批人与 `prevent_self_review=false`）。
> 当前口径：这是**确认门**，不是审批门——单人项目不存在制衡，防的是手滑，不防判断失误。
> ✅ **2a 已完成**：`release-apk.yml` 的 dry_run 预演跑通（run 48497182156，4m13s）——
> keystore 可解码、凭据完整、`apksigner verify` 通过（`CN=LoveTodo, O=LoveTodo, L=Beijing, C=CN`，
> 证书 SHA-256 `6817faae…5b02c2aa`）、三重守卫全过、包内 `shell-version == 2.8.6`。
> ⚠️ **第一次预演失败**（run 48496921125）：`maven.aliyun.com` 返回 502，19 个依赖解析失败，
> gradle 把整个仓库标记为 disabled。**重跑即成功** ⇒ 偶发，不是代码问题。
> 但这是个真实风险：`android/build.gradle` 把阿里云镜像排在官方源前面，CI 跑在 GitHub runner 上
> 本不需要它。下次动这个文件时，建议把 `google()` / `mavenCentral()` 提到阿里云之前。
> ⬜ **2c 未做**：把"换壳只能走 CD"写进 `AGENTS.md` 铁律三——**改铁律前须问用户**。
> ⬜ **2d 未做**：审批人补不上第二位，口径上已按"记录门"处理（见 2b 说明）。

> ⚠️ 下面「动作①」有个坑：版本守卫在 `cap sync` / gradle **之前**就 exit，
> 所以"跑一次预演验证 keystore"必须先升 versionCode 并合并，会**永久消耗一个号**。
> 真实成本与准确命令见 7.3 的 2a，别照抄「动作①」的原话。

- 现状：`release-apk.yml` 自 9-15 后零运行（3 次都是守卫验证预演）；2.8.1（2026-10-01T16:28Z，北京时间 10-02 00:28）是本地直发，而它正是"待办完全不加载"事故版本；production 环境审批人只有本人、`prevent_self_review=false`，**且 `can_admins_bypass=true`（管理员可完全绕过审批门）**。
- 主流：不可逆产物（换壳、改 versionCode）必须走受保护流水线，且至少一名**他人**审批。
- 动作：① 用**已有**的 `dry_run=true` 输入跑一次 `release-apk.yml` 预演，确认 Secrets / keystore 仍有效（输入已存在，不需要新增）；② 把"换壳只能走 CD"写进 `AGENTS.md` 铁律三；③ 关掉 `can_admins_bypass`；④ 审批人补不上第二位，就明确降级为"记录门"，不要对外称审批。

**2. 本地发布路径没有强制回读校验**

**状态：✅ 已完成（2026-12-10）**

- 现状：CD 侧 `verify-release.mjs` 是正式发布作业的必经步骤；`release.mjs` 上传前只校验**包内** meta，**上传后**不回读。59 次本地发版没有一条强制回读记录。
- 主流："发出去 → 回读校验 → 失败即阻断或回滚"是一个原子动作，不依赖人的记忆。
- 动作：把 `verify-release.mjs` / `verify-apk-release.mjs` 并入 `scripts/release.mjs` / `release-apk.mjs` 尾部，校验失败非 0 退出。这一条就能覆盖 2.8.1 那类问题。
- **落地**：`scripts/release.mjs` 在写表之后 `spawnSync` 调 `verify-release.mjs`（带 `--min-app`），
  失败置 `verifyFailed`，跳过"发布成功"提示并在 `finally` 清理后 `exit 1`（不直接 `process.exit`，
  否则 `.release-tmp/` 会留下几十 MB 快照）；`scripts/release-apk.mjs` 同理，额外传 `--expect-sha256`。
  `--dry-run` 在回读之前就 `return`，CD 的 preflight 预演不会假红。
- **验证**：`node scripts/verify-release.mjs 3.10.1` 五项全过（enabled / 对象可下载 / 包内 meta / checksum / 结论），
  证明调用形式与参数可用。真实发布路径**未跑**（不能为了验证而发版，铁律一/三）。

**3. 没有预发环境，也没有灰度放量**

**状态：⬜ 未开始**

- 现状：环境枚举只有 `prod` / `test`，任何热更新直达全部用户。
- 主流：staging → 内测渠道 → 5% 灰度 → 全量。
- 动作：`app_versions` 加一个 rollout 比例字段，客户端按用户 id 哈希取模决定是否升级。改动小，把"全量爆炸"变成"5% 爆炸"。

### P1　门禁还在，但信号已经不可信

**4. 夜间全量回归长期红，且无 triage**

**状态：🟡 部分完成（2026-12-10）**——机制已落地，效果待观察

- 现状：run 级 65% 绿，全绿只有 27.5%；`test_reminder` 40 次里 18 次非 PASS（9 次硬失败）；12-07 之后无提交，红灯挂着。
- 主流：连续 3 次失败自动 quarantine（打标签跳过并开单）；红灯 24 小时内必须归因。长期红等于没有红灯。
- 动作：夜间 job 失败时自动开 issue 并给用例打 `quarantine`；`test_reminder` 的**两条**对账断言（`对账 stub 已调度该提醒` / `对账记录了取消`）都要改成轮询等待 —— 只改一条不够，重试也救不回来。
- **落地**：
  - `e2e-web-full.yml` 加 `issues: write` + 「失败自动开 issue」步骤：**同标题 open issue 存在就追加评论**，不每晚刷一个新 issue；正文列出失败/flaky 用例、run 链接、两个 artifact、三步归因法。
  - `scripts/run-web-e2e.mjs` 加 `QUARANTINE` 名单：显式、**理由必填**、拼错/重复/缺理由直接 `exit 2`；被隔离的记为 `QUARANTINE`（**绝不计 PASS**、不影响退出码）；`--files` 点名时一律照跑（验证修复时必须能跑到）。
  - `scripts/test_reminder.py` 两条断言由"取一次快照"改为 `wait_until` 轮询。
  - 刻意**不做**自动 quarantine：自动跳过会把真 bug 藏起来。隔离是走 PR 评审的显式决定。
- **验证**：全量 12/12 PASS（533.3s，0 flaky），`test_reminder` **46.1s 一次通过**（改前 40 次里 18 次非 PASS）；
  `QUARANTINE` 三条守卫实测均 `exit 2`；JUnit 解析脚本三条路径（正常/缺文件/缺参数）单测通过。
- **剩余**：① 「连续 3 次失败自动隔离」未做，且按上面的理由不打算做；② 需观察 2–3 晚真实夜间运行，
  确认 issue 去重与归因链路有效——**本地全绿不等于夜间绿**，调度器延迟、测试库状态都可能不同；
  ③ 12-09 之前的历史红灯不追溯，只看合并后的新数据。

**5. 夜间回归缺结构化报告，产物只留 7 天**

**状态：✅ 已完成（2026-12-10）**

- 现状：失败截图 + 服务日志已上传（`if: failure()` / `if: always()`），但没有 JUnit XML；`retention-days: 7`，一周后现场就没了；异常崩溃（Playwright TimeoutError）不产生截图。
- 主流：每次运行产出 JUnit XML + 失败截图作为 artifact，保留 30 天。
- 动作：给 `run-web-e2e.mjs` 加 `--junitxml` 输出并上传，retention 提到 30 天；给 `e2e_common` 的异常路径补一张截图。这是做第 4 条的前提。
- **落地**：
  - `run-web-e2e.mjs` 加 `--junitxml <path>`：flaky 显式记为 `<failure type="flaky">`（记成 pass 就等于把它洗绿）；
    未执行与隔离跳过的用例都写进报告（缺行会被读成"它通过了"）。
  - `e2e-web-full.yml` 上传 `web-e2e-junit` artifact（`if: always()`，全绿也留报告，否则趋势断档）；
    截图与服务日志的 `retention-days` 由 7 提到 30。
  - `e2e_common.py` 挂两个钩子：包装 `Browser.new_page` / `BrowserContext.new_page` 记录所有 page，
    包装 `PlaywrightContextManager.__exit__` 在异常传播时先截图再放行。**钩 `__exit__` 而不是 `sys.excepthook`**：
    后者触发时 `with` 块已退完、浏览器已关，截不到图。
- **验证**：故意在 `with` 块内抛异常 → 产出真实截图 11,947 bytes、原始异常正常传播；
  `sys.exit()` 收尾路径 0 张噪音截图；三个被 patch 的 Playwright API 均确认存在；
  JUnit 全绿（`tests=12 failures=0 errors=0 skipped=0`）与全红（`failures=5 errors=1 skipped=6`）两种形态
  均被标准 XML 解析器解析通过。
- **边界**：崩溃截图只能截到"还在开着的 page"。若崩溃发生在 `browser.close()` 之后，仍然没有图。

**6. Dependabot 16 个 PR 积压两个月**

**状态：🟢 基本完成（2026-12-10）**——critical / low 清零，总量 49 → 23，开放 PR 归零

> **做了什么**：13 个 PR，按"能否验证"分四批。
> 1. 直接合并 8 个：cross-spawn ×2、undici、actions、serialize-javascript、minimatch+rimraf、glob+rimraf
> 2. 自建 #189：`tar` 7.5.22 → 7.5.24（`@capacitor/cli` 传递依赖，只改 lockfile 三行）
> 3. 三个 group PR 拆开做：#163（app-e2e，devDep）、#164（admin，独立部署）直接合；
>    #180 里的 supabase-js 走**运行时依赖流程**——#193 升级 + 重新 esbuild 打包 vendor，
>    全量 E2E 12/12 通过后**已发版 3.10.2**（回读校验通过）；其余 pglite/playwright/sharp 由 #195 处理
> 4. major 升级：#192（admin vite 6→8 + plugin-react 4→6，构建 + Admin E2E 6/6 通过）、
>    #196（app-e2e wdio 9→10，真机 2/2 通过）
>
> **结果**：critical **2 → 0**；high 30 → 17；medium 15 → 6；low 2 → **0**；总计 **49 → 23**；开放 PR **16 → 0**。
>
> **顺带发现并修复的真问题**：`app-e2e/tests/login.spec.js` 传的是 wdio 的 `browser`，
> 而 Page 对象的方法属于 `CdpDriver` —— `browser.waitFor` 在 webdriverio **9 与 10 里都不存在**
> （下载 v9.32.0 验证过）。这两个用例自 CDP 架构迁移后就跑不通，只是 09-17 从 CI 移除后没人跑过。
> 已按 `todo.spec.js` 的写法统一为纯 CDP。
>
> **为什么还剩 23 条（两条硬约束，都是上游没提供兼容版本）**：
> 1. **`tar` 17 条**：部分 advisory 的 `first_patched_version` 是 `8.0.0`，而 `@capacitor/cli`
>    的约束是 `^7.5.3`。强升会破坏 semver，且换壳流程刚验证可用。**等 `@capacitor/cli` 升级**。
> 2. **app-e2e 的 6 条**（minimatch / glob / css-what）：`mocha` 已是 12.0.3（最新）却仍锁
>    `minimatch 10.2.6` / `glob 13.0.7`；`css-what` 受 `cheerio-select` / `css-select` 约束。
>    只能 `overrides` 强升，会破坏刚验证通过的测试框架。
>
> **下一步**：① 等 `@capacitor/cli` 升级自动消解 tar；② mocha / cheerio 上游更新后重跑；
> ③ 开 auto-merge 前先把运行时依赖排除规则写进 `dependabot.yml`（注释已有，但没落到配置）。
> **复核**：`gh api repos/zhouqs666/shared-todolist/dependabot/alerts?state=open --jq 'length'`

- 现状：全部为 Dependabot，最老 10-12；`dependabot.yml` **已配 5 个 group**（minor/patch 合组），但没有 auto-merge。
- 主流：分组更新 + patch 级自动合并，每周例行清理。积压的代价是安全补丁进不来，且一次性升级时爆炸半径变大。
- 动作：给 patch 级 PR 开 auto-merge（required checks 全绿即合），每周固定清理一次。注意 `dependabot.yml` 注释已写明：随产品分发的运行时依赖（`@supabase/supabase-js` / `@capacitor/*` / `@capgo/capacitor-updater`）不能当 chore 自动合 —— auto-merge 要限定在纯开发工具依赖上。

**7. 合并门禁要求 0 个人工 review**

**状态：⬜ 未开始**（配置未改；"这是自我门禁"的边界已写进本文件，汇报时按此口径）

- 现状：3 个 required check + strict + 禁强推都很规范，唯独不要求 review。
- 主流：至少 1 人 approve。单人项目难做到，但要清楚现状是"自我门禁"——防手滑，不防判断失误。
- 动作：配置可暂不改，但文档要写明这条边界，汇报时不要说成"有 code review"。

### P2　当前规模可接受，扩大会变成问题

**8. 定时任务实际启动漂移 1.3–21 小时，且有一天被整日跳过**

**状态：⬜ 未开始**

- 现状：cron 定 18:17 UTC，40 次运行覆盖 41 个调度日（10-29 → 12-08），延迟 1.35–20.88 小时；**12-02 那次没有产生任何 run**（既非延迟也非取消）。
  （2026-12-11：cron 已改为 `0 12 * * *` = 北京 20:00，理由是原 02:17 在实际延迟下早上看不到结果。）
- 主流：夜间批处理不依赖精确时刻，跑完推送结果；对时刻敏感的才用专用调度器。
- 动作：把"早上看结果"改成"跑完发通知"，漂移就不再是问题。先别换调度器；但要加一条"连续两天没有 run 就告警"，否则跳过那天没人知道。

**9. DORA 指标失真：2.8.1 下线未归类**

**状态：⬜ 未开始**

- 现状：失败率显示 0.0%，但 2026-10-01T16:28Z（北京时间 10-02 00:28）那次是事实上的失败发布，未标 `--incident`。
- 主流：度量口径要覆盖回滚与事故，否则数字会自我美化。
- 动作：补登那一次。注意 `rollback.mjs` 对**已下线**的行会直接 `✓ 已经是 enabled=false，无需操作` 退出，补标不了；`--restore` 再下线会覆盖 `disabled_at`。只能走 SQL 更新 `app_native_versions.disabled_is_incident`（按铁律三走 `apply-sql.mjs --project prod --apply --confirm <文件名>`）。

**10. 流程文档里的实测数字已过期**

**状态：✅ 已完成（2026-12-10，`dependabot.yml` 除外）**

- 现状：`docs/cicd-map.md` 已按实测更新（CI 1.5–2 分钟 / 夜间 12 个用例、8–13 分钟），但 `AGENTS.md` 铁律五表格与附二仍写「约 70 秒」「约 4–7 分钟」「10 个双账号 E2E」，`e2e-web-full.yml` 头注释仍写「5 个双账号 Playwright E2E」，`dependabot.yml` 注释仍写「约 70 秒」。实际 `run-web-e2e.mjs` 的 `ALL_FILES` 是 **12 个**（12-05 起加入 `test_achievements`，此前 11 个）。
- 动作：把这四处改成实测口径。写死的数字会过期 —— 要么改成不变量（如"跑完为准"），要么注明复核日期。
- **落地**：
  - `AGENTS.md` 三处：铁律二例外段「10 个」→「12 个」并补 `achievements`（原列表实际只有 11 个）；
    铁律五表格「约 70 秒」→「约 1.5–2 分钟」、「约 4–7 分钟」→「约 8–13 分钟」、「10 个」→「12 个」；
    附二「10 个」→「12 个」。表格下加了一行**复核日期注脚**（2026-12-10 + 中位值口径），
    并写明"别拿本表当基准，看本文实测章节"。
  - `e2e-web-full.yml` 头注释「5 个」→「12 个」，覆盖列表按 `ALL_FILES` 重写（原注释列了 6 项却说 5 个，本身矛盾）。
  - `run-web-e2e.mjs` 头注释的「6 个」已在上一步随功能改动同步为 12。
- **未做**：`.github/dependabot.yml` 注释里的「约 70 秒」**没改**。它说的是 CI 耗时、与本次改动无关；
  且改动它会让 Dependabot 的 group 配置产生一次无意义 diff。留给下一次动这个文件的 PR 顺手改。
- **验证**：`grep -rn "5 个双账号\|10 个双账号\|约 70 秒\|4–7 分钟"` 在 `AGENTS.md` / `e2e-web-full.yml` / `cicd-map.md` 中已无命中。

**11. iOS 完全空白**

**状态：⬜ 产品决策，不需要动作**（真要做，先有 iOS 工程再谈流水线）

- 现状：无 `ios/` 目录、无 Xcode 工程、无 TestFlight。
- 主流：双端共用一套 CD，iOS 走 macOS runner + fastlane match 管签名。
- 说明：这是产品决策而非缺陷。真要做，顺序是先有 iOS 工程，再谈流水线，别反过来。

**12. 分发只有自建通道，无应用商店经验**

**状态：⬜ 产品决策，当前规模不需要动作**

- 现状：APK 放 Supabase Storage 自更新，无 Google Play、无国内商店。
- 主流：至少开一个 Google Play internal testing track 作为第二通道。
- 说明：自建分发对"自己用 + 小范围"是合理选择，成本也低。规模上来后会踩安装权限、Play Protect 警告、无法回滚旧版本三个坑。现在不用动。

---

## 五、未验证项

以下结论没有证据支撑，按"未知"处理，不当成缺陷：

1. **CD 通道现在还能不能跑通**：`release-apk.yml` 近三个月零真实运行，Secrets 里的 service_role key 与 keystore 是否仍有效，只有真跑一次 `dry_run=true` 才知道。`release-web.yml` 那条链路 9-14 跑通过一次（含审批 + 回读校验），但之后同样三个月没再跑。
2. **定时任务延迟与 12-02 整日跳过的原因**：只观察到现象。18:17 UTC 这个点本身就避开整点高峰，解释不了 21 小时的偏差，也解释不了整日跳过。
3. **`test_note_ceremony` 12-05/06/07 的崩溃是产品 bug 还是用例问题**：日志只有 `#noteInput` 8 秒超时，且异常路径没有截图。12-09 有截图（`e2e-timeout-两条未读` / `下一条文案` / `翻页` / `铃铛熄灭` / `弹窗关闭`），但还没人看过。
4. **`test_reminder` 的两条对账断言为什么交替挂**：没有复现记录。
5. **Supabase 备份策略**：未查。

---

## 六、复现命令

```bash
# CD 是否真的停用
gh run list --workflow=release-web.yml --limit 50
gh run list --workflow=release-apk.yml  --limit 50

# 工作流是否被禁用（active 才说明是"没触发"而不是"被关掉"）
gh api repos/zhouqs666/shared-todolist/actions/workflows

# 某次运行到底有没有写生产（正式发布 job 是否被 skip）
gh run view <run_id> --json jobs --jq '.jobs[] | {name, conclusion}'

# 审批门用过几次、谁批的
gh api repos/zhouqs666/shared-todolist/deployments
gh api repos/zhouqs666/shared-todolist/actions/runs/<run_id>/approvals

# 夜间绿灯率
gh run list --workflow=e2e-web-full.yml --limit 40

# PR 门禁健康度
gh run list --workflow=ci.yml --limit 40

# 分支保护与审批人
gh api repos/zhouqs666/shared-todolist/branches/main/protection
gh api repos/zhouqs666/shared-todolist/environments

# 依赖积压
gh pr list --state open --limit 50

# 发版量与指标
node scripts/dora-metrics.mjs --days 90
```

---

## 七、交接记录（任何工具从这里接手）

> 本节写给**下一个接手的人或 AI**。上面各章是分析与历史数据，本节是**当前状态与下一步**。
> 状态是可以被声称的，复核命令才是证据——每条都给了怎么验。

### 7.1 工作区现状（2026-12-10 19:20）

- **所有改动已合并进 main**，开放 PR 为 0。本次共 19 个 PR：
  - CI/CD 与发布：#186（回读 + 自动开 issue + JUnit）、#188（壳版本 2.8.6 / code 39）、
    #189（tar 7.5.24）、#191（本文档状态）、#192（admin vite 8）、#193（supabase-js + vendor，已发版 3.10.2）、
    #195（pglite / playwright / sharp）、#196（wdio 10 + login.spec.js 修复）
  - 依赖升级：#141 / #143 / #144 / #163 / #164 / #166 / #167 / #168 / #187 / #135
- 工作区应只剩 1 个未跟踪文件：`admin/scripts/reset-admin-password.mjs`——
  **与本任务无关，不要顺手提交**。
- 后台进程应已停止。复核：`pgrep -fl "serve-test|serve.mjs|qemu-system|appium"` 应为空。
- 若本文件显示为 modified，说明正在提交"状态更新"这次改动，属正常。

### 7.2 已完成项与复核方式

| 审计项 | 主要改动文件 | 复核命令 | 通过标准 |
|---|---|---|---|
| P0-2 本地发布强制回读 | `release.mjs`、`release-apk.mjs` | `node scripts/verify-release.mjs 3.10.1` | 五项 ✓，退出码 0 |
| P1-4 失败开 issue + 隔离名单 | `e2e-web-full.yml`、`run-web-e2e.mjs`、`test_reminder.py` | 见下方完整复核 | 12/12 PASS |
| P1-5 JUnit + 30 天 + 崩溃截图 | 同上 + `e2e_common.py`、`junit-failures.mjs` | 见下方完整复核 | XML 合法，`tests=12` |
| P2-10 文档数字 | `AGENTS.md`、`e2e-web-full.yml` | `grep -rn "10 个双账号\|约 70 秒" AGENTS.md .github/workflows/` | 无命中 |

P1-4 / P1-5 的完整复核（约 9 分钟，会写测试库但只写 `E2E-` 标记数据）：

```bash
node scripts/serve-test.mjs          # 先起 3100；必须看到"测试库 ≠ 生产库"那两行
node scripts/run-web-e2e.mjs --junitxml /tmp/web-e2e-junit.xml
```

⚠️ **绝对不要并发跑两个 E2E**。它们共用同一个 Supabase 测试库，会互相归零、互相踩数据，
表现为大量莫名其妙的失败加「测试库归零失败」。2026-12-10 已踩过一次，第一次全量结果因此作废。

### 7.3 下一步执行顺序

**第 0 步（阻塞项）：合并这批改动。** ✅ **已完成（2026-12-10，PR #186）**
未合并 = 夜间跑的仍是 main 上的旧代码 = 本次所有改进不生效。

```bash
git add .github/workflows/e2e-web-full.yml AGENTS.md scripts/ docs/cicd-audit.md docs/cicd-map.md
git commit -m "chore(cicd): 本地发布强制回读 + 夜间失败自动开 issue + JUnit 报告"
git push -u origin chore/cicd-hardening
gh pr create --fill
gh pr merge --squash --delete-branch
```

合并前置：三个 required check 全绿（`Node Regression + Version Check` / `Workflow Lint (actionlint)` /
`Admin E2E`）。本地已预跑 actionlint（退出码 0）与 5 个静态守卫（全绿），但 CI 才是判定方。

**第 1 步：合并后观察 2–3 晚**（不要当晚就下结论）

```bash
gh run list --workflow=e2e-web-full.yml --limit 5
gh issue list --state open --search 'in:title "夜间全量回归失败"'
```

通过标准：红灯时**确实自动开了 issue**；同一红灯只追加评论不刷屏；`test_reminder` 不再出现。

**第 2 步：P0-1 —— 2a / 2b 已完成（2026-12-10），只剩 2c。**
理由：2.8.1 事故正是本地直发换壳造成的，而审批门现在仍可自审、且 `can_admins_bypass=true`。

- 2a. **先决条件（这条决定了成本，别跳过）**：`release-apk.mjs` 的版本守卫在 `cap sync` / gradle
  **之前**执行（守卫在第 125 行，cap sync 在 216 行），versionName 不一致或 versionCode 不递增会直接 exit，
  **根本到不了签名那一步**。所以「跑一次 dry_run 就能验证 keystore 是否有效」这句话**不成立**——
  必须先做一次真实的版本号提升：改 `android/app/build.gradle` 的 `versionName`（如 2.8.6）
  与 `versionCode`（> 38；当前线上 2.8.5 / code 38），走 PR 合并。
  **这个号会被永久用掉**（Android 不允许同码覆盖安装），这就是验证 Secrets/keystore 的真实成本，
  也是这条 P0 三个月没人动的真正原因。合并后再跑：
  `gh workflow run release-apk.yml -f version=2.8.6 -f dry_run=true`
  （`version` 是 **x.y.z 版本号**、不是 versionCode；`dry_run` 的默认值本来就是 true）。
  该步骤不写生产，但会消耗一个 versionCode。
- 2b. 关掉 `can_admins_bypass`。**必须用 `PUT` 而不是 `PATCH`**，且要带上完整配置——
  PUT 是整体替换，漏了 `reviewers` 会把审批人清空：

  ```bash
  gh api -X PUT repos/zhouqs666/shared-todolist/environments/production --input - <<'JSON'
  {
    "can_admins_bypass": false,
    "prevent_self_review": false,
    "reviewers": [{ "type": "User", "id": 18181244 }],
    "deployment_branch_policy": null
  }
  JSON
  ```

  `prevent_self_review` **刻意保持 false**：环境里只有 `zhouqs666` 一位审批人，设成 true 会变成
  「自己不能批自己、又没有别人能批」——发布直接卡死。要改成 true，前提是先加第二位审批人。
  （`id 18181244` 是 `zhouqs666` 的数值 id，来自 `gh api .../environments/production`，不是猜的。）
- 2c. 把"换壳只能走 CD"写进 `AGENTS.md` 铁律三。**改铁律前先问用户**——他明确反感大改。
- 2d. 审批人补不上第二位，就把它降级为"记录门"，别对外称审批。

**第 3 步：P1-6 Dependabot 清理** ✅ **基本完成（critical / low 清零，49 → 23，开放 PR 归零）**，剩余与约束见 P1-6 条目
16 个 PR 积压，最老 10-12。先按 group 分批合，再考虑 auto-merge。
注意：随产品分发的运行时依赖（`@supabase/*` / `@capacitor/*` / `@capgo/*`）**不能**自动合。

**暂不建议做**：P0-3（灰度）、P1-7（强制 review）、P2-8/9/11/12。
P0-3 要同时改表结构与客户端选版逻辑，是独立的一轮工作；P1-7 单人项目做不到；
其余是规模问题或产品决策，现在做属于过度设计。

### 7.4 接手时必须知道的约束

1. **铁律一**：任何"验证一下"的写生产动作都禁止。7.2 的复核命令全部只读。
2. **不要并发跑 E2E**（见 7.2 的警告）。
3. **`QUARANTINE` 只能通过 PR 修改**。不要在 CI 里加自动写入——自动跳过会把真 bug 藏起来。
4. **崩溃截图是 monkey-patch**：Playwright 升级若改变 `PlaywrightContextManager` 结构，
   `install_crash_screenshot()` 会打印警告并返回 false，**不会**让用例起不来。
   看到那行警告要修钩子，但不必回滚改动。
5. 「一、实测运行数据」是 **2026-12-10 的历史快照**，不要拿它当当前状态；
   判断"现在怎么样"用第 6 节的只读命令重新采一次。

---

## 附：三份文档的分工

| 文档 | 回答什么问题 |
|---|---|
| `docs/cicd-map.md` | 这套流程**是什么**，每个节点对应哪个文件 |
| `docs/release-runbook.md` | 一次发版**怎么做**，按步骤执行 |
| `docs/cicd-audit.md`（本文） | 现在**跑得怎么样**，和主流差在哪，先补什么 |
