# CICD 全链路地图：关键节点 ↔ 文件对照

> 这份文档解决的问题：**这套流水线是别人（AI）搭的，我知道它在跑，但不知道每一段是谁在干什么、代码在哪。**
> 读法：先看第 1 节的总图建立骨架，再用第 3 节按节点对照文件，最后用第 5 节动手把门禁弄红一次。
> 本文只描述**已经存在**的东西，不写计划。规则本体在 `AGENTS.md`，发布操作细节在 `docs/release-runbook.md`。

---

## 0. 先认清三个前提

**第一，这个 App 是"壳 + 网页"。** `capacitor.config.json` 里 `webDir: "public"`，Android 原生壳只做三件事：装 WebView、提供原生能力（通知/安装器）、装一份网页资源。所以"发版"天然分成两种，这是全文的主轴：

| 通道 | 改了什么 | 执行体 | 产物 | 用户怎么拿到 |
|---|---|---|---|---|
| A 热更新 | 只改 `public/`（HTML/CSS/JS/图片） | `scripts/release.mjs` | 一个 zip | App 冷启动自动下载，秒级生效 |
| B 换壳 | 动了原生层（插件、`capacitor.config.json`、`AndroidManifest.xml`、权限） | `scripts/release-apk.mjs` | 一个 apk | App 弹更新面板，用户手动点安装 |

**第二，版本号不由代码决定，由发布命令决定。** `public/index.html` 里的版本 meta 恒为占位 `0.0.0`，真实号在**打包时注入**（`scripts/_lib-release-meta.mjs`）。线上到底是多少，唯一的权威是 Supabase 的 `app_versions` / `app_native_versions` 两张表，不是仓库里任何文件。

**第三，所有"写生产"的动作都要过人工审批门。** CI 是只读的、可以全自动；CD 是写生产库 + 推给用户手机，必须人按最后一下。这条边界是整个设计的中心（`docs/release-runbook.md` 开头就写了）。

---

## 1. 总图：一次改动怎么走到用户手机上

```
① 本地改代码
      │  git switch -c feat/xxx → commit（Conventional Commits）
      ▼
② push 功能分支 → 开 PR
      │  触发 ci.yml（3 个 job，实测 1.5–2 分钟）
      │  ├─ Node 回归 19 个脚本 + 5 个静态守卫
      │  ├─ admin 后台 E2E（Playwright 6 用例 + Allure）
      │  └─ actionlint 校验 workflow 本身
      ▼
③ required checks 全绿 → squash merge 进 main
      │  （分支保护：红灯合不进去，GH013 拒直推）
      ▼
④ 每晚 20:00 定时全量回归（e2e-web-full.yml）
      │  12 个双账号 .py 用例 + 3 项预检，慢而全，不卡合并
      ▼
⑤ 人工决定发版 → GitHub Actions 手动触发 CD
      │  ├─ 预演 job（永远执行，只读）：查线上版本 → 真打包 → 校验 → 出报告
      │  └─ 正式 job（需审批）：写 Storage + 写版本表 → 回读校验
      ▼
⑥ Supabase Storage 上的产物 + 版本表里的一行
      ▼
⑦ 用户手机：update.js / apk-update.js 冷启动检查 → 下载 → 校验 → 生效
      ▼
⑧ 出问题：rollback.mjs 下线止损，或发一个更高的修复版本
```

对应到文件，就是这 8 个环节，第 3 节逐条展开。

---

## 2. 一页速查表

| # | 环节 | 触发方式 | 主文件 | 结果在哪看 |
|---|---|---|---|---|
| ① | 分支与提交纪律 | 人工 | `AGENTS.md` 铁律五 | — |
| ② | PR 门禁 | push / PR 到 main | `.github/workflows/ci.yml` | PR 页面的 checks、Actions run |
| ③ | 夜间全量回归 | cron `0 12 * * *`（UTC = 北京 20:00） | `.github/workflows/e2e-web-full.yml` | Actions run + 失败截图 artifact |
| ④ | 测试隔离基建 | 被 ②③ 调用 | `scripts/serve-test.mjs`、`reset-test-db.mjs`、`check-test-*.mjs` | CI 日志的 preflight 段 |
| ⑤ | 自动化打包 | `release-*.yml` 里调用 | `scripts/release.mjs`、`scripts/release-apk.mjs` | run 的 artifact、Run Summary |
| ⑥ | 发布审批四道门 | `workflow_dispatch` | `.github/workflows/release-web.yml` / `release-apk.yml` | "Waiting for review" 卡点 |
| ⑦ | 分发与客户端拉取 | App 冷启动 | `public/js/update.js`、`public/js/apk-update.js` | App 内更新面板、Supabase 表 |
| ⑧ | 发布后验证与止损 | 人工 / 发布流水线尾部 | `verify-release.mjs`、`verify-apk-release.mjs`、`rollback.mjs` | 脚本退出码 |
| ⑨ | 供应链与安全 | 定时 + 每次 push | `codeql.yml`、`check-actions-pinned.mjs`、`.github/dependabot.yml` | Security 页面 |

---

## 3. 逐节点对照

### ① 提交与分支：为什么不能直接推 main

**文件**：`AGENTS.md` 铁律五

关键事实：
- `main` 开了分支保护，直推会被 GitHub 拒（GH013）。标准动作是 `git switch -c` → commit → push → `gh pr create` → `gh pr merge --squash --delete-branch`。
- required checks 只包含 `ci.yml` 的三个 job。**这是让 CI 真正有约束力的唯一机制**——门禁不进 required，CI 再红也拦不住合并。
- 一个反直觉的坑写在同一条里：`release-web.yml` 这类手动触发的工作流**绝不能设成 required**。它不会在普通 PR 上运行，check 会永远停在 "Expected"，把 PR 永久卡死。

**学习要点**：CI 的价值 = 「红灯能不能阻止合并」。只跑不拦，等于没有。

---

### ② PR 门禁：三个 job 各管什么

**文件**：`.github/workflows/ci.yml`

| job | 干什么 | 为什么放这里 |
|---|---|---|
| `ci`（Node Regression + Version Check） | 5 个静态守卫 → `npm ci` → 起服务 → 19 个 Node 回归脚本 → semver 格式校验 | 快而稳，实测 1.5–2 分钟给结论 |
| `workflow-lint` | 下载固定版本 actionlint，lint 所有 workflow | 流水线自己的语法错误，在 PR 阶段拦住 |
| `e2e-admin` | 后台 `admin/` 的 Playwright 6 用例 + Allure 报告 + 失败 trace | 后台是被测对象之一，与 App 无关 |

**五个静态守卫**，都是"零依赖、秒级、纯静态扫描"，值得单独记：

| 脚本 | 防的是什么真实事故 |
|---|---|
| `scripts/check-test-guards.mjs` | 连数据库的测试脚本漏挂只读守卫 → 测试会把写请求打到生产库 |
| `scripts/check-e2e-env-keys.mjs` | 代码要读的键 / 模板 / 工作流生成的三方不一致 → "本地绿、CI 红" |
| `scripts/check-actions-pinned.mjs` | action 没用 commit SHA 固定 → 供应链投毒面；顺带查 `# vX.Y.Z` 注释（Dependabot 靠它判断版本） |
| `scripts/check-undefined-refs.mjs` | 删了函数定义忘了删调用点 → `ReferenceError` 抛出在 `try` 外 → 功能静默失效（2026-10-29 线上跑了 6 天） |
| `scripts/check-icon-assets.mjs` | 改了图标 SVG 忘了重跑生成脚本 → 按密度挑资源，不同 DPI 显示两个图标 |

**学习要点**：这五个脚本的共同点是——**它们防的都是"人不会报错、机器一查就中"的错**。这是把团队记忆固化成程序，也是这套流水线里最值得抄的部分。

---

### ③ 夜间全量回归：慢而全的那一层

**文件**：`.github/workflows/e2e-web-full.yml`、`scripts/run-web-e2e.mjs`

- 单个 job「Web 全量回归 (Playwright + Python)」，跑 `scripts/test_*.py` 共 **12 个双账号用例**：完成撤销、回收站、离线补发、置顶章节、盲盒、提醒、相机图片、留言板、编辑待办、心里话仪式、环境切换、成就。
- 跑之前有 **3 项预检**，任何一项不过就直接失败，不浪费后面几分钟：
  - `scripts/check-test-env.mjs` —— 测试库 ≠ 生产库（物理隔离）
  - `app-e2e/scripts/check-test-schema.mjs` —— schema 契约，缺列/缺表就打印修复 SQL
  - `app-e2e/scripts/check-rls.mjs` —— RLS 和函数权限真的生效（anon 视角探针）
- 失败重试一次，但**重试通过记为 FLAKY 并打 warning**，不洗成绿灯；`--fail-on-flaky` 可以升级成零容忍。结果汇总成表写进 Run Summary。
- cron 写的是 `0 12 * * *`（UTC）= 北京 20:00。注意 GitHub 调度器不保证准点，实测延迟 1.3–20.9 小时。

**为什么不进 PR 门禁**：12 个用例（实测 8–13 分钟），加上时序敏感，放 PR 上会拖慢合并、让人开始无视红灯。这是主动分层，理由和代价都写在 `docs/lessons/2026-09-17-device-ci-removal.md`。

---

### ④ 测试隔离基建：让"测试"碰不到"生产"

这是最容易讲不清、但最不能少的一段。**它不是一条流水线，而是流水线脚下的地基。**

| 文件 | 作用 |
|---|---|
| `scripts/serve-test.mjs` | 起测试服务器（端口 **3100**），运行时改写 `supabase.js` 指向测试库 |
| `scripts/serve.mjs` | 生产服务器（端口 **3000**），跑的是生产库 —— 测试**绝不允许**指向它 |
| `scripts/reset-test-db.mjs` | 测试库归零（硬删 `E2E-` 标记数据 + 贴纸），每个用例前跑一次 |
| `scripts/_lib-readonly-guard.mjs` | 在网络层阻断写请求 —— 不是靠自觉，是让写请求根本发不出去 |
| `scripts/check-test-env.mjs` | fail-closed 比对：目标 URL 必须 ≠ 生产库 |
| `app-e2e/scripts/check-test-schema.mjs` | 从 `supabase/*.sql` 推导期望结构，与测试库实测比对 |
| `app-e2e/scripts/check-rls.mjs` | 用 anon key 探针验证 RLS 没被手工关掉 |
| `scripts/build-test-apk.mjs` | 构建指向测试库的测试 APK（改 assets → 打包 → 校验 → 还原） |
| `scripts/e2e_common.py` | Python 侧公共层：连 3000 直接退出码 2 |

**两套"隔离"要分清**：
- **数据隔离**（测试库 vs 生产库）—— 上面这些脚本在管。
- **包隔离**（测试 APK vs 正式 APK）—— `build-test-apk.mjs` 管；`release-apk.mjs` 反向校验，防止把指向测试库的包发出去。

**学习要点**：行业里最常见的失败是"我们有个测试环境"，但没人保证它真的被用上。这里的做法是——**每一层都机器判定，而且失败要 fail-closed（拦下来），不是 warn 一句继续跑**。

---

### ⑤ 自动化打包：两个脚本，两条通道

**通道 A：`scripts/release.mjs`**

干的事（顺序即代码顺序）：
1. 校验凭据（`scripts/_lib-env.mjs`：本地读 `.env`，CI 回落到环境变量）
2. `assertNewerThanLatest()` 版本守卫（`scripts/_lib-version-check.mjs`）—— 与「历史最高」比，不只与「最新启用」比
3. 探测 `app_versions.checksum` 列是否存在，**缺列直接中止**（Capgo ≥8.52 强制 checksum，缺了客户端静默装不上）
4. 把 `public/` 复制到暂存目录，在**副本**里注入版本 meta（对工作区零改动）
5. 打包 zip、算 sha256
6. 上传 Supabase Storage `app_updates` bucket
7. 写 `app_versions` 一行：`version` / `notes` / `min_app_version` / `checksum` / commit 溯源字段
8. 本地跑时顺便留档

**通道 B：`scripts/release-apk.mjs`**

1. 前置守卫（**一次性报出全部不一致**）：`build.gradle` 的 `versionName` 必须逐字等于发布号；`versionCode` 必须严格大于**历史上用过的最大值**（含已下线行）
2. `cap sync` → 注入 assets 的 `app-version`（= 线上最新 web 版本）与 `shell-version`（= 本次壳版本）
3. gradle 构建 → 拆包校验 meta 是否真的进包了
4. 算 sha256 → 上传 Storage → 写 `app_native_versions`（`version_name` / `version_code` / `apk_sha256` / `notes` / `enabled`）
5. 本地跑时覆盖 `~/Desktop/有爱.apk` 并**比对 sha256**（不做就是"桌面留着旧包"的事故，2026-12-05 修）

**签名怎么进 CI**：keystore 以 base64 存 GitHub Secrets（`KEYSTORE_BASE64` / `KEYSTORE_PASSWORD` / `KEY_ALIAS` / `KEY_PASSWORD`），工作流里解码成文件、写 `android/keystore.properties`，打完用 `apksigner verify --print-certs` 独立确认。缺任何一个 Secret 就 fail-closed，**不接受 unsigned 包**。

**学习要点**：打包脚本不是"能出包就行"，它同时是**校验器**——版本号、包内 meta、签名、sha256 四道自检都长在脚本里，因为 CI 和人都可能忘。

---

### ⑥ 发布审批：四道门怎么落到文件

**文件**：`.github/workflows/release-web.yml`、`.github/workflows/release-apk.yml`

两个文件结构刻意同构（注释里写明了原因：防的是同一类风险——写生产不可逆），差别只在执行体。

| 门 | 落在哪 | 防什么 |
|---|---|---|
| 1. 只能手动触发 | `on: workflow_dispatch`（无 push 触发器） | 合并代码 ≠ 上线 |
| 2. 逐字确认版本号 | `inputs.confirm` 必须等于 `inputs.version` | 本想 dry-run 却点了正式发 |
| 3. 版本/构建守卫 | 脚本内置（见 ⑤） | 发了个比线上旧、或发了个旧包 |
| 4. 环境审批人 | `environment: production` + required reviewers | 最后一下必须是人 |

**两个 job 的顺序设计**（这是最容易看漏的一处）：

```
preflight（永远执行，只读）
   → 查线上版本 → 真打包（--dry-run --build）→ 三重守卫 → 出 Run Summary 报告
publish（dry_run=false 才存在）
   → needs: preflight（预演失败就根本不会去叫人审批）
   → environment: production（停在这里等人点 Approve）
   → 正式写入 → verify-* 回读 → DORA 快照
```

预演为什么要**真构建**：不真跑 gradle 就没有 APK，而"包内 meta == 本次版本"这条必须拆开真实产物才验得了。代价是预演和发布各构建一次，注释里明确说"刻意不复用产物"——避免"验的是 A、发的是 B"。

`concurrency: cancel-in-progress: false` 也是刻意的：发布被打断可能停在"已上传 Storage、未写版本表"的中间态。

**学习要点**：所谓"审批流"不是一个按钮，而是**四道独立的门 + 一个只读预演**。预演的价值是让审批人看到报告再签字，而不是签完字才看报告。

---

### ⑦ 分发与客户端拉取：包发出去之后发生什么

这里没有用蒲公英、fir 这类第三方平台，而是**自建分发**，三个部件：

| 部件 | 文件 / 位置 | 作用 |
|---|---|---|
| 产物存储 | Supabase Storage `app_updates` bucket | 存 zip 和 apk |
| 版本台账 | `app_versions` / `app_native_versions` 两张表 | 哪版启用、备注、checksum / sha256 |
| 客户端检查 | `public/js/update.js` | 热更新：查表 → 比版本 → 下载（带 checksum）→ 同会话内 reload |
| | `public/js/apk-update.js` | 换壳：`App.getInfo()` 读真实 versionName → 弹面板 → 下载 → **校验 sha256** → 唤起系统安装器 |

几个设计细节值得记：
- `update.js` 的本地版本来自 **meta 注入**，不是 `Updater.getBuiltinVersion()`。后者在某些状态下抛异常，会 fallback 成默认值 → 永远小于服务端 → 无限下载 reload（注释里写着"2026-09-05 血泪教训"）。
- 占位值 `0.0.0` 是 fail-safe：漏注入最多让 App 多重启一次，不会变成"本地偏高 → 永远收不到更新"。
- `apk-update.js` 在唤起安装器**之前**比对 sha256，对不上就拒绝安装——用户侧表现是"下载完成毫无反应"，服务端却全绿。这就是为什么必须有回读校验。
- 强制更新：`is_force_update=true` 或本地 < `min_supported_version` 时，更新面板不可关闭。

**学习要点**：自建分发的成本在"台账要人维护"，好处是**整条链路可观测、可回滚、无第三方依赖**。企业里换成蒲公英/AppCenter，结构完全一样：产物存储 + 版本台账 + 客户端检查。

---

### ⑧ 发布后验证与止损：写成功 ≠ 用户拿得到

| 脚本 | 通道 | 校验什么 |
|---|---|---|
| `scripts/verify-release.mjs` | A | 版本行 `enabled` / Storage 对象可下载且非空 / 包内 meta 与版本号一致 |
| `scripts/verify-apk-release.mjs` | B | 上述三项 + **sha256 与表里一致** |
| `scripts/rollback.mjs [--native]` | A / B | 把 `enabled` 置 false（止损），有 `--dry-run` / `--restore` |
| `scripts/query-latest-version.mjs` | — | 打印两个口径：最新启用版本 + 历史最高版本 |
| `scripts/dora-metrics.mjs` | — | 部署频率 / 前置时间 / 变更失败率 / 恢复时间（只读，数据来自两张版本表） |
| `scripts/backup-tables.mjs` | — | 删除/迁移前只读导出到 `backups/` |

**必须分清的一组概念**：
- **下线（rollback）**：只挡"还没更新的设备"。已经装了坏包的设备不会退回去。
- **真回滚**：发一个更高版本号、内容取自旧 ref 的新包（`release.mjs <新号> --from-git <旧ref>`）。包内 meta 必须是新号，否则客户端判定"又有新版"→ 无限重装。
- **自动兜底只有一种**：`resetWhenUpdate: true`（连续崩溃 3 次自动回退），只覆盖崩溃类故障，UI/文案/逻辑问题不触发。

---

### ⑨ 供应链与安全：看不见但一直在跑

| 文件 | 作用 |
|---|---|
| `.github/workflows/codeql.yml` | 每周日 20:00 UTC 静态安全扫描 |
| `scripts/check-actions-pinned.mjs` | 强制所有 `uses:` 固定到 commit SHA，且带 `# vX.Y.Z` 注释 |
| `.github/dependabot.yml` | 依赖更新 PR（npm / GitHub Actions / pip 多生态） |
| `AGENTS.md` 铁律七 | 凭据卫生：真值只进 `.env*`（gitignore）和 GitHub Secrets |
| `docs/lessons/2026-09-15-credential-leak.md` | 真实凭据在公开仓库躺一周的完整复盘 |

仓库是 **public**，所以这条不是洁癖：任何进 git 的凭据都按"已泄露"处理。

---

## 4. 三条读代码路线

**30 分钟版（只想搞懂"为什么"）**
1. `AGENTS.md` 开头的九条铁律标题 + 铁律三全文 → 知道哪些错被真实事故教育过
2. `docs/release-runbook.md` 的「通道选择」表 → 知道两条通道的分界线
3. 本文第 1 节总图

**半天版（想搞懂"怎么跑"）**
1. `.github/workflows/ci.yml` 通读（259 行，注释比代码多）
2. `.github/workflows/release-web.yml` 的 `preflight` job
3. `scripts/release.mjs` 顶部注释 + 主流程
4. `public/js/update.js` 前 80 行
5. 在本地跑一遍只读命令（见第 6 节）

**一天版（想改得动）**
1. 上一档全部
2. `.github/workflows/release-apk.yml` + `scripts/release-apk.mjs`（重点看三重守卫）
3. `scripts/_lib-env.mjs`、`_lib-version-check.mjs`、`_lib-release-meta.mjs` 三个公共层
4. `scripts/run-web-e2e.mjs` + 任意一个 `scripts/test_*.py`（看双账号怎么协作）
5. `docs/lessons/` 任挑三篇：0731 数据丢失、1002 thenable、1204 checksum

---

## 5. 动手实验：把门禁弄红一次（安全，不碰生产）

| 实验 | 怎么做 | 预期 |
|---|---|---|
| 图标守卫 | 改 `scripts/icon-source/*.svg` 里一个颜色，**不跑** `node scripts/generate-icon-assets.mjs` | `check-icon-assets.mjs` 红，指出哪个密度不一致 |
| 未定义引用 | 在 `public/js/` 里删一个函数定义，保留一处调用 | `check-undefined-refs.mjs` 红，打印调用点 |
| action 未固定 | 把某个 `uses: xxx@<sha>` 改成 `uses: xxx@v4` | `check-actions-pinned.mjs` 红，并打印取 SHA 的命令 |
| 只读守卫 | 临时删掉某个 `test_*.mjs` 里的 `_lib-readonly-guard` 引入 | `check-test-guards.mjs` 红 |
| 版本守卫 | `node scripts/release.mjs 1.0.0 --dry-run` | `assertNewerThanLatest` 拒绝（线上已 3.10.1） |
| 通道隔离 | `E2E_BASE=http://localhost:3000 node scripts/run-web-e2e.mjs` | Python 侧直接退出码 2，一条用例都不跑 |

做完把改动 `git checkout -- .` 还原。这六个实验覆盖了这套流水线**最主要的六类失败模式**。

---

## 6. 只读自检清单（随时确认这套流程还活着）

```bash
node scripts/query-latest-version.mjs     # 线上两个版本口径（web / 最新启用 + 历史最高）
node scripts/verify-release.mjs           # 回读：线上包真的能下载、meta 一致
node scripts/dora-metrics.mjs --days 30   # 近 30 天部署频率 / 失败率 / 恢复时间
gh run list --limit 10                    # 最近 10 次流水线结论
gh pr list --state open                   # 有没有卡住的 PR
```

本地跑测试（铁律一：只用 3100）：

```bash
node scripts/reset-test-db.mjs            # 归零测试库
node scripts/serve-test.mjs &             # 起测试服务器 3100
node scripts/run-web-e2e.mjs              # 12 个用例逐个归零后跑
```

---

## 7. 术语对照（看日志时用得上）

| 词 | 在这套系统里具体指什么 |
|---|---|
| workflow / job / step | yml 文件 / 一个跑在 runner 上的任务 / job 里的一步 |
| runner | 执行机器。本项目全部是 GitHub 托管的 `ubuntu-latest` |
| required check | 必须绿才能合并的 job，这里是 `ci.yml` 的三个 |
| environment（`production`） | GitHub 的审批容器，配了 required reviewers 就变成真人卡点 |
| artifact | 流水线产物（zip、apk、Allure 报告、失败截图），run 页面可下载 |
| concurrency | 并发组。发布用 `cancel-in-progress: false`，防止半途被打断 |
| OTA / 热更新 | 不改壳，只换 WebView 里的网页资源 |
| versionName / versionCode | 面向用户和面向安装器的两个号；后者必须严格递增 |
| checksum / sha256 | zip 和 apk 的内容指纹，客户端安装前比对 |
| fail-closed | 校验不过就中止，而不是 warn 一句继续 |

---

## 8. 与"标准企业做法"的差异（知道哪些能迁移）

**通用的、可以直接搬到任何公司**：
- PR 门禁分层（快而稳进 required，慢而全走定时）
- 静态守卫替代人工记忆
- 发布四道门 + 只读预演 + 发布后回读
- 测试库与生产库物理隔离，且隔离本身要被机器验证
- 产物存储 + 版本台账 + 客户端检查的三段式分发

**本项目特有、迁移时要替换的**：
- **热更新**（CapacitorUpdater 自建）——企业里通常没有，或换成 CodePush / 自研灰度
- **APK 自更新面板**——企业走应用商店，这段会整体消失，换成商店 API 提报
- **自建分发台账**——企业多用蒲公英 / Firebase App Distribution / 内测轨道
- **无 iOS**——目前仓库里没有 `ios/` 目录，也没有 Xcode 工程。企业做移动端 CICD，iOS 是绕不开的一半：必须有 macOS runner、签名证书与描述文件、TestFlight，而 iOS 的分发和审核完全没有"热更新"这条退路。这是当前这套体系唯一的结构性空缺。

**一句话总结**：这套流水线在"安卓单端 + 自建分发"的约束下，把**门禁、审批、回读、止损**四件事都做成了机器判定；缺口不在流程思想，而在**覆盖面**（iOS 与商店渠道）。