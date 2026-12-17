# 依赖安全告警跟踪（2026-12-17 快照）

> 口径：GitHub Dependabot alerts（`state=open`）。只读查询命令：
> `gh api 'repos/zhouqs666/shared-todolist/dependabot/alerts?state=open&per_page=100'`
> 相关策略与已接受风险摘要见 [SECURITY.md](../SECURITY.md)。

## 结论

截至 **2026-12-17**，开放告警 **23 条（17 high / 6 medium）**，全部集中在**开发/测试工具链**
（`scope=development`），没有任何一条进入 `public/` 或 `android/` 分发物，也不在生产运行时执行。

| 严重度 | 包 | 条数 | manifest | 引入路径（实测 `npm ls` / lockfile） | 修复版本 | 处置 |
|---|---|---|---|---|---|---|
| high | `tar` | 17 | `package-lock.json` | `@capacitor/cli@8.5.2`（devDependency）→ `tar@7.5.24` | 8.0.0 / 8.0.2 | 接受并跟踪（见下） |
| medium | `tar` | 1 | `package-lock.json` | 同上（`tar >=7.0.0,<8.0.0`） | 8.0.0 | 接受并跟踪 |
| medium | `css-what` | 1 | `app-e2e/package-lock.json` | `webdriverio@10.2.0` → `cheerio@1.2.0` → `cheerio-select@2.1.0` → `css-select@5.2.2` → `css-what@6.2.2` | 8.1.0 | 接受并跟踪 |
| medium | `glob` | 2 | `app-e2e/package-lock.json` | `@wdio/mocha-framework@10.2.0` → `mocha@12.0.3` → `glob@13.0.7` | 14.0.6 | 接受并跟踪 |
| medium | `minimatch` | 2 | `app-e2e/package-lock.json` | `mocha@12.0.3` → `minimatch@10.2.6`；`webdriverio` → `archiver@8.0.0` → `readdir-glob@3.0.0` → `minimatch@10.2.6` | 11.0.1 / 11.0.8 | 接受并跟踪 |

（`tar` 17 条 high 全部命中 `tar < 8.0.0`，其中 1 条要求 `< 8.0.2`；medium 1 条也要求 `< 8.0.0`。
具体 GHSA 列表可在上方 API 输出中复核。）

## 为什么暂不修（可达性评估）

### 1. 根 `package-lock.json` 的 `tar`（18 条）

- `tar@7.5.24` 只由 **devDependency** `@capacitor/cli@8.5.2`（`tar: ^7.5.3`）间接引入。
- 可达路径仅限**本机/CI 执行 `cap sync` 等 Capacitor CLI 构建命令**；`public/js/vendor/supabase-js.esm.js`
  与 `android/` 产物不会打进 `tar`，不随 APK/热更新分发。
- 修复版本 `tar 8.x` 超出 `@capacitor/cli` 的 `^7.5.3` 兼容范围；需要升级到 Capacitor 9
  （与 `@capacitor/*` 运行时插件成套，属原生层改动 ⇒ 走通道 B 重打 APK + 真机验证）。
- 与 React 19 一样，已明确**暂缓大版本**（PR #207–#210 已关闭，并在 `.github/dependabot.yml`
  给 `@capacitor/*`、`@capgo/*` 加 `ignore: version-update:semver-major`）。
- 重新评估触发：做 Capacitor 9 原生迁移时一并处理；或告警进入 `scope=runtime` 时立即评估。

### 2. `app-e2e/package-lock.json` 的工具链传递依赖（5 条）

- `app-e2e/` 是 Appium/WebdriverIO 自动化工程，**自 2026-09-17 起已移出 CI**，
  仅在需要时本地/手动运行（见 `.github/dependabot.yml` 第 4 节与 `app-e2e/README.md`）。
- 三项均受上游父依赖版本范围限制，当前无法在不使用 `overrides` 强行越级的情况下升级：
  - `css-what@6.2.2`：由 `cheerio-select`/`css-select` 链钉住，需上游放宽到 `8.1.0`；
  - `glob@13.0.7`：由 `mocha@12.0.3` 依赖范围钉住，需上游放宽到 `14.0.6`；
  - `minimatch@10.2.6`：分别由 `mocha` 与 `archiver → readdir-glob` 钉住，需上游放宽到 `11.x`。
- 威胁模型：只处理本地测试数据/测试库，不接触生产数据与用户设备；强行 `overrides` 越级会让
  E2E 工具链变成非受支持组合，风险大于收益，故**接受并等待上游**。
- 重新评估触发：下一次 app-e2e 工具链（WebdriverIO/Appium）升级窗口；或这些包进入运行时依赖时立即处理。

## 定期复核

1. 每周一 09:00（北京）Dependabot 版本 PR 到达时，顺带查看 alerts 是否有新增/变化；
2. 做 Capacitor 9 / Capgo 9 / React 19 迁移时同步复核本表；
3. 出现以下任一情况**不再等待**，立即人工评估：
   - 告警出现在 `scope=runtime` 或随 `public/`、`android/` 分发的依赖；
   - 出现可实际利用的高危（非仅依赖特定恶意输入触发 DoS 的研究型公告）；
   - 上游父依赖已放宽范围，可无痛升级。
