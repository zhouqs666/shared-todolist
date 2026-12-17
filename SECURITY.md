# 安全策略

## 报告漏洞

**请通过 GitHub 的私密漏洞上报通道提交，不要开公开 issue。**

👉 [Report a vulnerability](https://github.com/zhouqs666/shared-todolist/security/advisories/new)

（仓库已开启 Private vulnerability reporting，见 Settings → Code security。走这条通道的讨论是私密的，
只有仓库维护者能看到；公开 issue 会把「哪里有问题、怎么利用」直接摊在互联网上。）

**请不要在报告里附带真实的第三方个人数据。** 这是一个双人私密待办应用，仓库里的代码是公开的，
但用户数据不是 —— 如果你在测试过程中碰到了任何真实数据，请只描述**访问路径**，不要粘贴内容。

## 适用范围

本仓库 = 一个双人共享待办 App 的全部代码：

| 目录 | 内容 | 是否随产品分发 |
|---|---|---|
| `public/` | 主应用前端（原生 HTML/CSS/JS）+ Supabase 客户端 | ✅ 随 APK 与热更新分发 |
| `android/` | Capacitor 生成的 Android 壳工程 | ✅ 打进 APK |
| `admin/` | web 管理后台（React + Vite） | ❌ 仅本地/CI 使用 |
| `scripts/` / `app-e2e/` | 测试与发布脚本 | ❌ 仅开发/CI 使用 |

后端是 Supabase 托管（PostgreSQL + Auth + Realtime + Storage）。**Supabase 平台本身的漏洞不归本仓库**，
请直接报给 Supabase。

## 已知的、**已接受**的风险（有意不修，别重复上报）

### 1. 依赖告警集中在开发工具链（`scope=development`）

Dependabot 的告警里，**没有任何一条属于随产品分发或生产运行的代码**。
**2026-12-17 复核（合并 #228 后）**：开放告警 **5 条（0 high / 5 medium）**，明细、父依赖路径与复核触发见
[docs/security-alerts.md](docs/security-alerts.md)。摘要：

- 根 `package-lock.json`：**0 条**。#228 将 `@capacitor/cli` 从 8.5.2 升到 8.7.1，传递依赖
  `tar` 从 `7.5.24` 升到 `8.1.8`，原有的 17 high + 1 medium `tar` 告警已全部消除（不随 APK/热更新分发）。
- `app-e2e/package-lock.json`：`css-what@6.2.2`（1 medium）、`glob@13.0.7`（2 medium）、
  `minimatch@10.2.6`（2 medium）。`app-e2e` 是已移出 CI 的 Appium/WebdriverIO 测试工程，
  修复受上游 `mocha` / `archiver` / `cheerio` 版本范围限制。

处置方式：全部登记为**已接受并持续跟踪**（不是忽略）。告警进入 `scope=runtime`、随产品分发，
或出现可实际利用的高危时立即评估处理。每周随 Dependabot PR 顺带复核。

### 2. `sharp` 是未被引用的遗留 devDependency（已无告警）

`package.json` 里声明了 `sharp`，但**全仓库没有任何地方 import 它**
（`grep -rn "\bsharp\b"` 只命中 `package.json` 自己与 `release-web.yml` 里一句解释性注释；
`npm ls sharp` 也只有一条直接边、没有传递使用者）。
它是历史遗留 —— 原先带着 2 条告警，2026-09-15 由 Dependabot 升到 0.35.4 后告警已清零。
**留着不影响安全**（dev-only 且从不执行），移除它纯属清理，留待后续：
修掉告警的正规路径是让 Dependabot 升版本，而不是顺手改 `package.json`（那会污染依赖 PR 的可读性）。

### 3. 有意**暂不升级**的大版本（2026-12-17 复核，别重复上报）

下面 6 个 PR 不是"没人管"，是**评估过、且 CI 已给出结论：直接升会坏**。
升它们属于「功能工作」（要连代码一起改 + 专门的验证条件），不属于依赖维护。
**2026-12-17 已全部关闭**，并在 `.github/dependabot.yml` 中加入 `ignore: version-update:semver-major`
（`react` / `react-dom`、`@capacitor/*`、`@capgo/*`），防止每周重复开出同一批红灯 PR。

| PR | 包 | 从 → 到 | 暂缓的理由 | 何时重做 |
|---|---|---|---|---|
| #204 / #206 | `react` / `react-dom`（admin） | 18.3.1 → 19.3.1 | admin 是内部 E2E 面板，React 19 有 breaking change；CI 的 **Admin E2E 红** | 与 vite / `@vitejs/plugin-react` 成套做「admin 工具链升级」并改 harness |
| #207 | `@capgo/capacitor-updater` | 8.52.1 → 9.1.x | **热更新原生插件**大版本；调用契约可能变化，需核对 checksum 调用 + 通道 B 重打 APK 真机验证 | 下次 Capacitor 原生迁移窗口 |
| #208 | `@capacitor/core` | 8.5.2 → 9.1.x | Capacitor 9 原生层大版本；**Node 回归因 peer 冲突失败**，需插件成套升级 | 同上 |
| #209 | `@capacitor/local-notifications` | 8.3.1 → 9.0.0 | 同上（原生插件大版本） | 同上 |
| #210 | `@capacitor/android` | 8.5.2 → 9.1.x | 同上（Android 壳工程依赖） | 同上 |

**判据（可复核）**：这 6 个 PR 关闭时 required check 是红的
（#204/#206 挂在 `Admin E2E`；#207–#210 挂在 `Node Regression`）。
其余纯开发工具依赖的 minor/patch PR（#200/#202/#203/#205）由 Dependabot auto-merge 在 required
全绿后合并；auto-merge 分类器 fail-closed，**不会**碰上述大版本与 `@supabase/*`、`@capacitor/*`、`@capgo/*`。

⚠️ 与之相对：`admin/` 下 react/react-dom/vite/plugin-react 是**耦合的一组**，
单独升任何一个都会让内部面板跑不起来 —— 别一个一个试，要一次性成套升级并改 harness 代码。

## 已知的安全设计（先看这里，避免重复上报）

- **`public/js/supabase.js` 里的 `anon` key 是公开的，这不是泄露。** Supabase 的 anon key 设计上就随客户端分发，
  它是「匿名身份」而非凭据；真正的边界是数据库的 RLS 策略与 `service_role` key。
- **`service_role` key 从不进前端代码**，只存在于本地 `.env*`（已 gitignore）与 GitHub Secrets（仅发布链路使用）。
- **仓库已开启**：secret scanning + push protection（阻止误提交密钥）、Dependabot alerts / security updates、
  CodeQL 静态扫描（`Analyze (javascript-typescript)` 已列 main required check）、
  Actions 必须固定到完整 commit SHA。配置见 `.github/workflows/codeql.yml`、
  `.github/dependabot.yml`、`scripts/check-actions-pinned.mjs`。
- **Dependabot auto-merge 只给纯开发工具依赖的 minor/patch**：分类器
  `scripts/_lib-dependabot-automerge.mjs`（fail-closed）只放行 GitHub Actions、requirements-e2e（playwright）、
  root/admin/app-e2e 的 base `devDependencies` 更新，且排除 `@supabase/*`、`@capacitor/*`、`@capgo/*`；
  major 与运行时依赖不会自动合并。工作流 `.github/workflows/dependabot-auto-merge.yml` 用
  `pull_request_target` 仅执行 base 分支上的受信脚本（不检出 PR 代码），开启时带 `--match-head-commit`。
  仓库已配置 scoped Actions event policy（id 34948，仅作用域该工作流，允许
  `pull_request_target` + `workflow_dispatch`）——公开仓库默认策略会阻止 `pull_request_target`
  （run `startup_failure`、0 job）；该 policy 是 allowlist，两条事件都必须保留。
  2026-12-17 实测 #202/#203 自动合并并在合并后 `workflow_dispatch` 补发 main CI 成功。
- **gitleaks 暂缓（2026-12-17 评估）**：仓库已开 secret scanning + push protection，并有
  `scripts/check-credentials.mjs` 覆盖本项目特有规则（凭据赋值字面量、`@todo.local` 账号标识、令牌指纹）。
  引入 gitleaks 的增量收益主要是通用熵检测，与现有能力重叠且会增加第三方 action/误报维护成本，暂不引入。

## 如果你在报告「凭据泄露」

本仓库是 **public**。任何进过 git 的凭据都要按「已经泄露」处理。正确的处置顺序是：

1. **先轮换**（改密码 / 撤销 key，让泄露值当场失效）—— 这一步不能等，也不依赖代码修好
2. 再清理文件
3. 复核历史提交里是否还有（`git log --all -S "<泄露值>"`）
4. 确认 secret scanning / push protection 已开

删掉文件**不等于**修好：历史提交里仍然有，且可能已被克隆。

> 本项目在 2026-09-15 真的经历过一次：`.env.test.example` 里写着真实账号邮箱与密码，
> 在公开仓库里躺了一周。**凭据卫生的失效不会报错、不会报警**，只会以「莫名其妙的数据/登录」的形式出现 ——
> 详见 `AGENTS.md` 铁律七（凭据卫生）。
