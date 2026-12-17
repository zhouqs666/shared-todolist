# 发布 Runbook（铁律三的操作细节）

> 铁律三只保留规则、命令与守卫；本文是**按需细节**——发布操作进行中、或版本操作出问题时来这里查。
> 结构：通道选择 → 通道 A（热更新）→ 下线≠回滚 → 通道 B（APK）→ APK 自更新机制。

## 通道选择与入口（2026-12-17 收口口径）

- 只改 `public/`（HTML/CSS/JS、图片等）→ **通道 A 热更新**：官方唯一入口 = 本地
  `node scripts/release.mjs <版本> --notes "..."`（先合并 main + 工作区干净 + 回读校验）。
  `release-web.yml` 保留用于 GitHub CD 预演/演练（`dry_run=true` 只读），不作日常发版入口。
- 动了 Capacitor 插件、`capacitor.config.json`、`AndroidManifest.xml`、原生权限等 → **通道 B APK**
  （热更覆盖不到）：**强制走 GitHub Actions CD `release-apk.yml`**，本地只能 `--dry-run` 预演
  （`release-apk.mjs` 在非 GitHub Actions 环境且非 dry-run 时直接 exit 2，机器守卫 + 反例测试）。
- 要让**真机测试包**收到（不经生产、不重装 APK）→ **测试通道**（见下方「测试发版通道」）

### 审批门口径：单人开发现实 = 「记录门」

`production` environment 的现状：审批人仅 `zhouqs666` 一人、`prevent_self_review=false`、
`can_admins_bypass=false`。因此它不是独立制衡的「审批门」，而是**确认 + 留痕的记录门**：
`workflow_dispatch` 手动触发 → `confirm` 逐字确认版本号 → 预演报告 → 人在 `production` 卡点点确认
→ 写入后回读校验；每次运行在 Actions/deployments 留记录，防手滑，不防判断失误。

## 发布前自检（只读，本地手动）

`node scripts/preflight-release.mjs <版本号> [--channel web|apk] [--apk <路径>]`

编排铁律三 7 步中的 ①②③⑤⑦：main + 工作区干净、版本号检查、CI required checks 全绿
（4 项：Node Regression + Version Check、Workflow Lint (actionlint)、Admin E2E (Playwright + Allure)、
CodeQL `Analyze (javascript-typescript)`）、
通道 B 的 apksigner/入包校验（web 标 N/A）、回读脚本就绪并打印发布后命令；
同时打印 ④ SQL 交付提醒与 ⑥ 设备侧人工冒烟待办。只读、不发布、不改任何文件；有缺失项退出码 1。
版本号检查按通道分表（2026-12-17 修复）：通道 A 比 `app_versions` 历史最高；
通道 B 比 `app_native_versions` 历史最高壳版本，并校验 `build.gradle` 的 `versionName` 逐字等于版本号、
`versionCode` 严格大于历史最大（含已下线行）。

## 发布前置守卫（`release.mjs` / `release-apk.mjs` 内置，exit 2）

两个**生产**发布脚本在读取 `.env`、查线上版本、打包或写库**之前**强制检查（`--dry-run` 同样拦）：

- 当前 git 分支必须是 `main`（detached HEAD 也拒）。`release.mjs --from-git <ref>` 回退模式**只豁免分支检查**
  （包内容取自旧 ref，不是当前工作树新写的代码），发布范围干净仍须满足。
- 发布范围无未提交改动 / 未跟踪文件：通道 A 查 `public/`；通道 B 查 `public/` + `android/`。
  范围外的本机未跟踪文件（如 `docs/` 草稿）不阻塞。
- 不满足 → 打印原因并 `exit 2`（版本号/凭据类错误仍是 `exit 1`）。
- CI（`GITHUB_ACTIONS=true`）跳过干净检查：`release-apk.yml` 在调用脚本前会改
  `android/gradle.properties`（CI 的 JAVA_HOME），runner 每次全新 checkout；分支检查仍生效，
  workflow 另有 main 门 + 输入校验 + 环境审批门。
- 测试通道 `release-test.mjs` **不设此门**（发的是独立测试项目，无审批门）。

## 测试发版通道（2026-10-05 新增）

**受众**：`build-test-apk.mjs` 产出的测试包（指向独立测试项目）。生产包与它零交集。

| 场景 | 命令 | 说明 |
|---|---|---|
| web 层改动要真机验证 | `node scripts/release-test.mjs <x.y.z> --notes "..."` | 打包 public/（暂存副本注入版本号 + **supabase.js 改写指向测试库**）→ 上传测试项目 bucket + 写 `app_versions`；真机测试包下次冷启动自动下载 |
| 原生层改动要真机验证 | `node scripts/build-test-apk.mjs --publish` | 构建（assets 改写指向测试库）→ 上传 APK + 写 `app_native_versions`；真机弹壳更新面板 |
| 内容不在当前工作树 | 两个脚本都支持/注意 | `release-test.mjs --from-git <ref>`；`build-test-apk` 永远打当前工作树——共享工作树上停着别的分支时先确认 `git branch --show-current` |

**硬约束（脚本内置 fail-closed）**：
- 目标 URL ≠ 生产库（铁律一物理隔离，启动即校验）
- zip 内 supabase.js 主默认 URL 必须 == 测试库、且必须含 `app_env` 切换标记
  （2026-10-06 双环境切换后的新语义：包内含两套 anon 配置是设计，隔离载体 = 环境标记 +
  通道分离；主默认 = 清过数据/无标记设备的默认去向；老式单环境包上设备切环境无效 = 坏包）
- 版本号在**测试项目的表内**唯一且语义化递增（含已下线；与生产版本序列相互独立，建议与"打算发的生产版本号"对齐）
- 壳更新：versionName / versionCode 都必须 > 测试项目历史最高（改 `android/app/build.gradle` 后再跑）
- 发布后回读：版本行 enabled + 签名 URL 下载 + 内容/SHA-256 校验（写成功 ≠ 客户端拿得到）

**基线迁移**（新测试项目一次性执行）：
`node scripts/apply-sql.mjs supabase/migration-test-release-channel.sql --project test --apply`
—— 建 `app_versions` / `app_native_versions` / `app_updates` bucket。**严禁在生产项目执行**（生产写入走 service_role 的 release.mjs，不需要也不应该有这些表以外的通道）。

**配套守卫**：`check-test-schema.mjs` 对**最新启用包**校验「主默认 URL == 测试库」+「包内 meta == 行版本」（硬，发布脚本同款校验的兜底，防手工塞行）；「含 app_env 切换标记」为警告项（老式包不判红，重发转正）。

**环境切换与发版的关系**：设备端「长按头像 → 切换环境」决定它查哪张版本表——
env=test 查测试通道（`release-test.mjs` 发的），env=prod 查生产通道。
测试通道发的包无标记设备（清过数据）默认也进测试库（包主默认=测试库）。

**⚠️ 跨通道版本号（2026-12-14 实测事故，守卫已加）**：
Capgo 的 bundle 是**跨环境共享**的，切环境只换查询的版本表，不重置本地 bundle。
客户端判定是「服务端版本 <= 本地版本 → 无更新」，所以**测试版本必须大于生产通道最高版本**，
否则切到测试环境后恒判定无更新：角标变了、库连对了、功能一条都不会来。

- 判据：测试通道的号要按**生产序列**取（生产最高 3.10.2 → 测试发 3.10.3），不是接着测试库的旧号发
- `release-test.mjs` 已内建 fail-closed 守卫（查生产 `app_versions` 最高版本，低了直接中止）
- 装过测试包后，设备本地 bundle 版本高于生产：**切回生产环境仍跑该 pack**（连生产库）。
  要回生产包，生产必须发一个**更高**的号（同号不会覆盖：`<=` 即判定无更新）

## 通道 A：热更新

### 命令与自动步骤

```bash
node scripts/release.mjs <版本号> --notes "<说明>"
```
自动：注入版本号 → 打包 public/ 为 zip → 上传 Supabase Storage `app_updates` bucket → 写 `app_versions` 表。

### ⚠️ checksum 列是发布前置（2026-12-04 起，fail-closed）

`app_versions.checksum` 列必须存在，否则 `release.mjs` / `release-test.mjs` **在打包前就中止**。

- **为什么**：CapacitorUpdater ≥ 8.52 自建模式下**无条件**要求 `download()` 带 sha256 校验和，
  缺了就抛 `Checksum required`，而客户端把失败静默吞掉 ⇒ 发出去的版本**在所有新壳设备上装不上，
  且界面毫无异常**（完整复盘见 [lessons/2026-12-04](lessons/2026-12-04-capgo-checksum-hot-update.md)）。
- **列从哪来**：`supabase/migration-app-hot-update-checksum.sql`（幂等）。
  **生产库和测试库是两个项目，两边都要执行**：

  ```bash
  # 测试库（先做，验证迁移本身没问题）
  node scripts/apply-sql.mjs supabase/migration-app-hot-update-checksum.sql --project test --apply
  # 生产库（写生产需逐字确认）
  node scripts/apply-sql.mjs supabase/migration-app-hot-update-checksum.sql --project prod --apply \
      --confirm migration-app-hot-update-checksum.sql
  ```

  PAT 无 Database write 权限时，走 Dashboard → SQL Editor 粘贴该文件内容执行（内容是幂等的）。
- ⚠️ **PAT 会过期**（2026-12-04 实测）：`.env` 里的 `SUPABASE_ACCESS_TOKEN` 是 2026-10-09 配的，
  到 12 月初就返回 `401 Invalid access token` —— **token 本身失效**，不是作用域不足。
  ⇒ `apply-sql.mjs` 一旦报 401，先去 Dashboard → Account → Personal Access Tokens 重新签一个，
  写回 `.env`（**别贴进聊天**，那是真实凭据）；或者直接走上面那条 Dashboard SQL Editor 兜底路。
- **顺序：先加列，再发版**。客户端 `update.js` 的查询会带 `checksum` 列，库还没加这一列时
  PostgREST 直接报错 ⇒ 客户端降级重查（退回不带 checksum 的老协议，老壳仍能收更新），
  但新壳会因插件要求 checksum 而下载失败。**所以顺序不能反**：加列 → 发 web 版本 → 再打壳。
- **不要**把 `checksum` 塞进 `upsertWithOptionalColumns` 的"可选列"列表 —— 那套是给 `commit_sha`
  这类"缺了只是溯源缺失"的字段用的；checksum 缺了必须**中止发布**，不能降级写入。
- 发布后 `verify-release.mjs` 会核对「表里的 checksum == 线上 zip 实际 sha256」，不一致即红。
- 3.8.1 之前发布的历史版本行**没有** checksum：它们在 ≤8.51 的壳上正常，在 ≥8.52 的壳上装不上
  （壳内置版本不受影响，因为不需要下载）。

### 生产包纯净护栏（2026-12-16 起，2026-12-17 新口径，fail-closed）

- 渠道身份由 `public/js/supabase.js` 主默认 URL 决定（`IS_TEST_CHANNEL`），只用于区分「测试专用工具」；
  环境解析为 `localStorage['app_env']` 标记优先（合法值 `test` / `prod`），缺省跟随渠道身份
  （生产包默认生产库、测试包默认测试库）。**所有渠道包（包括生产包）** 都保留账号菜单「切换环境」
  （确认条 → 写 `app_env` → reload）：生产包默认连生产库，也可经确认切换到测试库。
- 测试环境角标与 `html.e2e-stable` 跟随 `CURRENT_ENV`（当前连测试库即生效，不限渠道）。
- 唯一按渠道保留的差异：**测试重置仅测试渠道**——花房「测试重置」按钮只在 `isTestChannel()` 时渲染，
  生产渠道包即便切到测试环境 DOM 里也没有该元素；`db.bloomTestReset()` 凭 `IS_TEST_CHANNEL` 在发请求前
  拒绝（生产库也没有该 RPC）。
- `release.mjs` 打包前强制校验暂存包：主默认 URL == 生产库；非 `--from-git` 回退时校验新契约标记
  （supabase.js：`app_env` 标记优先 + 缺省跟随渠道身份；bloom.js：测试重置仅 `isTestChannel()` 渲染；
  db.js：`IS_TEST_CHANNEL` 拒绝；app.js：账号菜单始终注入切换环境），不满足直接中止。
  `verify-release.mjs` 回读下载包，核对包内 `js/supabase.js` 主默认=生产库与新门禁标记
  （默认生产库、可经确认切换环境、测试重置仅测试渠道；历史版本/回退包仅警告不判红）。
- `apply-sql.mjs` 拒绝把 `supabase/test-only/*.sql` 应用到 `--project prod`
  （如 `bloom_test_reset.sql`），测试专用 SQL 只能进测试项目。
- CI：`scripts/test_prod_clean.mjs` 实测三种形态——① 生产渠道默认（无 `app_env`：默认 prod、无角标/
  无 `e2e-stable`、账号菜单有「切换环境」、花房无测试重置且 `bloomTestReset()` 拒绝不出网）；
  ② 生产渠道 `app_env=test`（连测试库、角标/`e2e-stable` 生效、仍无测试重置且拒绝）；③ 测试渠道
  （保留「切换环境」与「测试重置」）。所有外部请求在浏览器层 abort；也可传解压后的发布目录校验实际产物。

### 执行环境

- **官方唯一入口：本地直跑**（前置：在 main 上、工作区干净；脚本尾部强制回读校验）
- `release-web.yml`（GitHub Actions → `CD · Web 热更新发布`）保留用于 **dry-run 预演与 CD 链路演练**：
  先 `dry_run=true` 看预演报告；如确需走 CD，`dry_run=false` + `confirm=<版本号>` →
  在 `production` 记录门点确认才写生产。工作流内有 dev 守卫（非 main 直接失败）。
  **在 feature 分支上发布** = 把没合并的代码发到线上，并让 main 落后于线上
  （制造出「仓库 meta 与线上 bundle 不一致」的隐患）。

### 版本真相与 meta 机制

- **版本真相 = 发布命令传入的版本号（+ `app_versions` 表），仓库不持有它**（2026-09-14 改）
- `public/index.html` 的两个 meta 恒为**占位值 `0.0.0`**，由构建期注入：热更在 `release.mjs` 的
  **暂存副本**上注入（发布对工作区零改动），APK 由 `release-apk.mjs` 在 cap sync 后注入
  （`app-version` = 线上最新 web 版本，`shell-version` = 本次壳版本）
- 占位值是 fail-safe：万一漏注入，App 只会多重启一次，不会「本地偏高 → 永远收不到更新」
  ⇒ **发布后不需要任何 meta 补提交**（旧设计下的「补 PR + 模拟器 CI」已随设计消失）

### 版本号纪律（完整版）

- 发布前必查 `node scripts/query-latest-version.mjs`（只读，打印两个口径：最新 enabled 版本 +
  **历史最高版本**）
- 新版本号必须**语义化大于「历史上出现过的最高版本」**，不只是大于 enabled 的最新的那个
  （2026-09-16 收紧）：已下线的版本号也算"用过"——客户端判定更新是「服务端版本 ≤ 本地版本 → 无更新」，
  而设备本地版本可能是某个曾经下发、后来被下线的版本（回滚演练留下的 2.7.65 就是这种行），
  只跟 enabled 行比会放行那批设备
- `release.mjs` 内置 `assertNewerThanLatest()`，版本号不够高直接拒绝发布——不靠记忆
- 教训：[2026-08-07-stale-version-no-update.md](lessons/2026-08-07-stale-version-no-update.md)
  （没查线上直接发 2.0.1，线上已 2.2.4，用户连开几次都没变化）

### 「打开一次 App」的机制（告知用户用）

`update.js` 是 `download → set → 立即 reload()`，**同一个会话内**就完成切换（重载前原生 SplashScreen
盖住，用户看到「粉色爱心 → 平滑过渡」）；「杀掉重开两次」只在用户于下载完成前就把 App 杀掉时才需要。

### 发布后回读校验

`node scripts/verify-release.mjs [版本号]`（只读）：版本行 enabled / Storage 对象可下载 / 包内 meta 一致。
**写成功 ≠ 客户端拿得到**，脚本没报错不等于交付完成。

## 「下线」≠「回滚」（完整语义，别再把前者当后者）

### 下线 / 止损

`node scripts/rollback.mjs <版本号>`（热更新）/ `... <版本号> --native`（APK 壳）——把对应版本表的
`enabled` 置 `false`。另有 `--restore`（撤销误下线）与 `--dry-run`（只看影响不写生产，与真跑共用同一段
后果计算，预演看到的告警与真跑一字不差）。

- 效果：**还没更新的设备 + 新装机**不会再拿到这个版本
- 通道 B 特有：关掉**唯一**的启用壳版本后，**所有设备都不再收到壳更新提示**（脚本会把这个后果先打出来）；
  壳安装是用户手动点的，止损对"已经点了安装的人"无效
- ❌ 它**不能把已经更新的设备退回去**：那些设备本地版本已经更高，服务端"最新"比它低 → 判定无更新 →
  永远停在那儿

### 真回滚 / 恢复（只覆盖通道 A）

`node scripts/release.mjs <新版本号> --from-git <旧 ref>`——内容取自旧 ref 的 `public/`、版本号用更高的
新号、包内 meta 注入**新号**（⚠️ 包内 meta 若是旧号，客户端下完会判定"又有新版本"→ **无限重装**）。

- 任意 git ref 可用（annotated tag 也能直接用——`git rev-parse --verify <ref>^{commit}` 解析）
- 先 `--dry-run` 预演（会打印"本次将回退掉哪些改动"）
- 因为是重发已发布过的旧代码，此模式下「改动必须先合并 main」这条前置不适用

### 回滚锚点用 tag，不要用本地分支（2026-09-16 定型，实测过）

`git tag -a anchor/<版本或日期>-<主题> <sha>` **并 `git push origin <tag>`**，正文写清"为什么留"。
本地 `backup/*` 分支**不是备份**——实测 12 个本地分支 11 个冗余、1 个是某功能唯一副本却只活在硬盘上。
教训：[lessons/2026-09-16-backup-branches.md](lessons/2026-09-16-backup-branches.md)

### 自动兜底只有一种

`resetWhenUpdate:true`（连续启动崩溃 3 次自动回退）——**只覆盖崩溃类故障**。UI / 文案 / 逻辑类问题
（App 照常启动）不会触发它，只能靠上面两条命令。

## 通道 B 的 `--from-git`（退回旧壳）：决定暂不实现

（2026-09-16 决策；2026-10-03 复评**维持结论、理由更新为事实版**）

- 壳已发布多个版本（2.8.0 误发布后已 `enabled=false`、2.8.1 事故壳），「还没发过壳版本、没有真实基线」
  的前提已不存在
- 2.8.1 事故的实际止损 = `rollback --native` 下线 + 热更 2.7.78 修复，坏壳设备拉热更后**自愈**——
  实证了「发一个修好的更高版本」足以止损
- Android 不允许 versionCode 更低的包覆盖安装，"退回旧壳"只能是「旧壳代码 + 更高的 versionCode」，
  实现路径重、易写错，收益未超过成本
- 坏壳止损手段（在它落地之前）：`rollback.mjs <版本号> --native`（停止推送）+ 发一个修好的更高版本——
  ⚠️ 前者救不了已经装了坏包的人
- 重新评估触发条件：出现「新壳启动即崩、旧壳可用」且热更无法覆盖的故障形态

## 通道 B：APK（强制 GitHub CD）

### 入口与命令（机器守卫，2026-12-17 起）

正式发布只能走 GitHub Actions `CD · APK 发布（原生壳）`（`release-apk.yml`）：

```bash
gh workflow run release-apk.yml -f version=<版本号> -f dry_run=true
# 看预演报告（真构建 + 三重守卫 + 签名校验 + 产物 artifact）后：
gh workflow run release-apk.yml -f version=<版本号> -f dry_run=false -f confirm=<版本号>
```

本地只允许预演（跳过上传与写库）：

```bash
node scripts/release-apk.mjs <版本号> --dry-run [--build]
```

`release-apk.mjs` 在**非 GitHub Actions 环境且非 `--dry-run`** 时直接 `exit 2`，
由 `scripts/test_release_preconditions.mjs` 反例测试钉住。正式流程：**cap sync** → 注入 assets
版本 meta → gradle 打包 → 校验包内 meta + 签名 → 上传 APK → 写 `app_native_versions` 表 →
回读校验（CI 无桌面目录跳过留档；本地预演可验证，但本地不写生产）。
`production` 环境是**单人「记录门」**（见上方口径）：预演通过后 `dry_run=false` + `confirm=<版本号>`，
在 `production` 卡点确认并留下运行记录。工序与 release-web.yml 同构。

### CI 发布前置（两段式，必须先合再发）

版本号是发布命令传入的，但 **`versionCode` 与 `versionName` 都在 `android/app/build.gradle` 里**——
它们属于代码改动，必须**先走 PR 合并到 main**。`release-apk.mjs` 守卫（**一次性报出全部不一致**）：

- **`versionName` 必须逐字等于本次发布的版本号**：客户端把 APK manifest 里的 versionName 当本地版本
  （`apk-update.js` 用 `App.getInfo().version`）与表里的 `version_name` 比，不等 ⇒ **无限重装**。
  教训：[lessons/2026-09-04-apk-infinite-reinstall.md](lessons/2026-09-04-apk-infinite-reinstall.md)
- **`versionCode` 必须严格递增**，基准是**含已下线行**的历史最大值（Android 不允许同码覆盖安装；
  2.8.0 误发布后已 `enabled=false`，但它的 code 33 已经用掉了）
- `--code` 参数**不允许**与 `build.gradle` 不一致：APK 里真实的 code 永远取自 `build.gradle`，
  用 `--code` 覆盖只会让表里记的号和包里装的不一致

### 打包后验证

构建时间（确认是最新）、签名通过（`apksigner verify`，工作流里有独立步骤）、关键改动已入包
（unzip 检查，脚本第 5b 步）。

### 发布后回读校验

`node scripts/verify-apk-release.mjs [版本号]`（只读）：版本行 `enabled` / Storage 对象可下载且字节数一致 /
**SHA-256 与表里一致** / 包内 meta 一致。

SHA-256 是 APK 通道独有的关键项：`apk-update.js` 在唤起系统安装器**之前**会比对它，对不上就**拒绝安装**，
用户侧表现是"下载完成后毫无反应"（服务端全绿）——和热更通道的 `verify-release.mjs` 是同一个
「写成功 ≠ 客户端拿得到」的道理。

⚠️ **CI 发布不覆盖 `~/Desktop/有爱.apk`**（runner 没有你的桌面）。需要桌面留档时从 run 的 artifact 下载
（正式发布现在只走 CI，桌面文件不再是发布落点）。
⚠️ **2026-12-05 实测**：这条留档**原来脚本根本没做**（而 runbook 却写着"本地跑时覆盖"）⇒
发完 2.8.5，桌面上还是 2.8.4 的包 —— 而用户装的正是桌面上那个文件。
⇒ 现在发布成功后会自动拷贝并**比对 SHA-256**（不一致直接报错退出），
并由 `scripts/test_release_guards.mjs` 机器判定（拷了没有、比对了没有、顺序对不对）。

## APK 自更新机制（App 内提示升级，与"打 APK"区分）

- `public/js/apk-update.js`：冷启动 + 前台切回（60 秒节流）时，用 `App.getInfo()` 读**真实 versionName**
  （非热更新 meta 值），与线上 `app_native_versions` 最新版本比对
- 命中更新 → 原生插件 `ApkInstaller` 下载（**sha256 校验**）→ 唤起系统安装器
- **强制更新**：`is_force_update=true` 或本地 < `min_supported_version` 时，更新面板不可关闭
- **版本号纪律**：`versionCode` 必须**严格递增**（脚本强制校验）
