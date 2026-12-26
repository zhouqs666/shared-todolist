# 项目规则（铁律，不可违反）

> 九条铁律由真实事故总结；每条按 **原则 → ✅ → ❌ → ⚠️ → 教训** 组织。

## 文档分层

- 规则：本文件 `AGENTS.md`（必读红线 + 机器判定入口）
- 审查：[CODE-REVIEW.md](CODE-REVIEW.md) / [CODE-REVIEW-LOG.md](CODE-REVIEW-LOG.md)（合并前六维审查 / 记录）
- 规格：[PRODUCT-SPEC.md](PRODUCT-SPEC.md)
- 发布：[docs/release-runbook.md](docs/release-runbook.md)
- 技术栈：[docs/reference/tech-stack.md](docs/reference/tech-stack.md)
- 复盘：[docs/lessons/README.md](docs/lessons/README.md)
- 排障：[docs/emulator-troubleshooting.md](docs/emulator-troubleshooting.md)

- 架构：原生 HTML/CSS/JS 前端 + Supabase（PostgreSQL/Auth/Realtime）+ Capacitor Android 壳。
- **嵌套规则**：子目录 `AGENTS.md`/`README.md` 只补局部细节，**不得放宽或覆盖**本文件；冲突以本文件为准。
- **冲突处理**：用户指令与铁律冲突时**停下并征询业主**，不得自行绕过；业主确认后按其授权执行并注明。

## 铁律一：绝不触碰生产数据

**原则：永远不要用生产数据库做测试、演示、截图。**

**✅ 必须做：**
- 测试用隔离测试数据（前缀 `E2E-测试-`），只删带标记的；真机用独立测试账号/项目
- 删除前**先备份**：`node scripts/backup-tables.mjs --reason "<原因>"`（只读导出可恢复）
- **Hook 兜底**（`.minimax/hooks.json`）：拒 `curl` 写方法/请求体、`apply-sql … --project prod --apply`、`psql`、`supabase db`（`exit 2`）；需 **设置 → 钩子 → 项目** 手动开启；异常 fail-open
- 写生产仅限**产品业务动作**（发布/回滚），走审批门

**❌ 禁止：** 为清空列表 `DELETE FROM todos`（带 WHERE 也不行）；批量删——必须显式指定 id（禁止 `.neq('id','全零')` 式）；测试数据不清理/误删；在生产库跑修改性 SQL 当"验证"。判据：**产品功能，还是「验证一下」？** 后者禁止。

**⚠️ 例外/边界：** 隔离 = `app_env` 标记 + 测试通道分离（边界在 RLS）；硬闸 `release-test.mjs`/`check-test-schema.mjs`/`test_env_switch.py`。

**教训：** [07-31](docs/lessons/2026-07-31-prod-data-loss.md) —— 生产数据血泪教训。

## 铁律二：交付前必须全面测试，硬限制要列明

**原则：不能凭想象宣布"完成"；没测就不能说"已验证"。**

**✅ 必须做：**
- 测试：`node scripts/serve-test.mjs`（端口 `3100` 测试库）→ `node scripts/reset-test-db.mjs` → `node scripts/run-web-e2e.mjs`
- 测试库必须归零（软删留行、贴纸 UNIQUE 使首解锁不可测；`E2E_KEEP_DATA=1` 留现场）
- E2E：Playwright 双账号（`scripts/test_*.py`）；Node 回归 `scripts/test_*.mjs`（连库须挂 `_lib-readonly-guard.mjs`，`check-test-guards.mjs` 检查）
- 三个 preflight：`node scripts/check-test-env.mjs` / `node app-e2e/scripts/check-test-schema.mjs` / `node app-e2e/scripts/check-rls.mjs`
- 按 `docs/nightly-regression.md` §6.1 分层：核心旅程 E2E、细断言 Node/组件，受 manifest 棘轮约束；特效显式开
- 合并前置门 = CI required checks 全绿

**❌ 禁止：** 测试脚本指向 3000（生产库，`e2e_common.py` 退出码 2）；只看"没报错"就算过；只跑降级通道就宣称特效已验证。

**⚠️ 例外/边界：** `ci.yml`（快而稳，三 job + CodeQL 共 4 required）vs `e2e-web-full.yml`（每晚 20:12 北京 + 手动，12 个双账号 E2E，**不设 required**——paths/定时 workflow 不跑会卡死 PR）；等待期内全量自己先跑。**CI 绿 ≠ 交付物可用**（发布另回读）；无法验证的硬限制交付时列明。

**教训：** [09-14](docs/lessons/2026-09-14-web-channel-isolation.md) 等（见复盘索引）。

## 铁律三：交付必须让用户拿到（热更新优先，APK 兜底）

**原则：改完代码 ≠ 交付；用户跑的是 APK 内置资源，必须发布。**

**✅ 必须做：**
- **先合并 main 再发布**（本地也须 main + 干净）
- **前置守卫**（`release.mjs`/`release-apk.mjs`）：须 main + 范围干净（A `public`；B `public`+`android`），否则 `exit 2`（含 `--dry-run`）；`--from-git` 仅免分支；`release-test.mjs` 无门
- **通道 A（改 `public/`）**：`node scripts/release.mjs <版本> --notes "<说明>"`；**通道 B（动原生/`capacitor.config.json`/`AndroidManifest.xml`）**：GitHub CD `release-apk.yml`（本地仅 `--dry-run`）
- **查版本**：`node scripts/query-latest-version.mjs`（通道 B 加 `--native`）；新版须语义化大于历史最高（含下线）
- **回读**：A `verify-release.mjs`；B `verify-apk-release.mjs`（含 SHA-256）。**写成功 ≠ 客户端拿得到**
- 热更必须带 checksum（fail-closed）：`app_versions.checksum` 存 zip sha256（缺则静默失败）；`release.mjs`/`release-test.mjs` 缺列中止；迁移 `supabase/migration-app-hot-update-checksum.sql` 两库都执行
- **通道 B 守卫**：`versionName`=发布号；`versionCode` 严格递增；`--code` 来自 `build.gradle`
- **SQL 交付**：`node scripts/apply-sql.mjs supabase/xxx.sql --project test --apply`（写生产加 `--project prod --apply --confirm <文件名>`，默认 dry-run）；兜底贴完整可复制 SQL；SQL 幂等，附「去哪执行/效果/不执行后果」并留档
- **自检**：`node scripts/preflight-release.mjs <版本> [--channel apk --apk <路径>]`；交付回复必须列明「已做 / 已验证 / 未验证」

**❌ 禁止：** 拍脑袋猜版本号（权威是 `app_versions`）；feature 分支发布；带时间戳 APK 名（桌面只有 `~/Desktop/有爱.apk`）；SQL 只写文件说"见某某"。

**⚠️ 例外/边界：** 「下线」≠「回滚」：止损 `rollback.mjs [--native]`，真回滚=发更高新版；通道 B `--from-git` 暂不实现。

**教训：** 见 [12-04](docs/lessons/2026-12-04-capgo-checksum-hot-update.md) 与复盘索引。

## 铁律四：代码改动需同步更新文档

**原则：代码与文档脱节 = 事故温床；先改文档，再改代码。**

**✅ 必须做：**
- 改 DB 表字段 → `PRODUCT-SPEC.md`「数据模型」；改产品功能 → 「功能规格」
- 改发布通道/原生插件/构建机制 → 铁律三 + `docs/reference/tech-stack.md`
- 机器判定：`node scripts/check-doc-drift.mjs`——改 `supabase/migration-*.sql` 须同步 `PRODUCT-SPEC.md`「数据模型」；改 `scripts/release*.mjs`/`capacitor.config.json`/`AndroidManifest.xml` 须同步 `docs/release-runbook.md`、`AGENTS.md` 或 `docs/reference/tech-stack.md`；无变化在新行写 `doc-drift-exempt: <原因≥10字>`
- `node scripts/check-instructions-budget.mjs`：本文件 ≤ 32,768 B（目标 ≤ 12 KB），引用路径须存在；合规 `scripts/test_instruction_compliance.mjs`
- 事故/bug → `docs/lessons/` 四段复盘 + `docs/lessons/README.md` 索引；本文件只留规则 + 一行教训
- 批次收尾 → 按 `.workbuddy/memory/MEMORY.md` 指引沉淀素材（不在本仓库内）

**❌ 禁止：** 留下描述已删机制的"已死代码"文档；public 仓库（提交/PR/文件）出现素材库路径或不当对外字眼（规则/自查见本机记忆）；素材攒着写。

## 铁律五：代码改动自动提交（改完即提交，不再每次询问）

**原则：功能完成 + 回归通过 → 自动 commit；未过/中途不提交；纯文档/发布完成自动 commit。**

**✅ 必须做：**
- 提交前查 `git status`：无敏感文件；`.env`/`*.keystore`/`node_modules` 不进暂存区；无残留（`scripts/_debug-*.mjs`、`.release-tmp/`、`.probe/`）
- 分支+PR：`git switch -c <type>/<名>` → `git add <指定文件>` → Conventional Commits 中文 commit → `git push -u origin HEAD` → `gh pr create` → required 全绿 → `gh pr merge --squash --delete-branch`（**合并需业主明确授权**；推分支/开 PR 可自动）

**❌ 禁止：** 直推 main（GH013）；裸 `git add -A`（用 `git add` 指定文件）；提交 `.workbuddy/`、探针、临时产物；带 `paths`/仅手动 workflow 的 job 设 required（不匹配 PR 永不运行，check 停 Expected 卡死）。

**⚠️ 例外/边界：** required 为 `ci.yml` 三 job + CodeQL Analyze 共 4 项；Dependabot 纯开发工具 minor/patch 可 auto-merge；分层耗时见 `docs/reference/tech-stack.md`。**必须停下询问：** 混入无关改动 / 敏感文件 / 测试未过或功能未完成。

## 铁律六：提交前必须走代码审查（见 CODE-REVIEW.md）

**原则：一人公司用 AI 审查 + Checklist 兜底。**

**✅ 必须做：** 功能完成、回归通过后、**合并 PR 之前**（不是 commit 之前）按 `CODE-REVIEW.md` 六维度审查，结论写进 PR 描述。
**❌ 禁止：** 🔴 阻断未清零就 commit（🟡 修复或豁免留注释）。
**⚠️ 例外/边界：** 优先级：数据安全 > 正确性 > 安全 > 可维护性 > 性能 > 测试；事故反哺 `CODE-REVIEW.md` 与 `docs/lessons/`；记录追加 `CODE-REVIEW-LOG.md`。

## 铁律七：凭据卫生 —— 真实值绝不进仓库

**原则：本仓库 public，提交进 git 的凭据等同已泄露；必须推送前静态检查。**

**✅ 必须做：**
- 真值只放本地 `.env*`（gitignored）与 GitHub Secrets
- **机器判定**：`node scripts/check-credentials.mjs`（CI）——凭据赋值字面量、文档/SQL/`.example` 的 `@todo.local` 具体标识、令牌指纹均红；豁免同行 `credential-scan-exempt: <原因≥10字>`
- 推送前 `git grep` 自查（命令/处置见 [credential-leak](docs/lessons/2026-09-15-credential-leak.md)）——判据是逐条能解释、真能变红，非"输出为空"
- 泄露处置：① 轮换凭据 → ② 清理文件 → ③ 复核历史（`git log --all -S`）→ ④ 开 secret scanning + push protection

**❌ 禁止：** 真实凭据不进 `.example`/文档/代码/注释/SQL/截图；真实账号标识不进文档/SQL/`.example`（写形状占位 `<拼音>@todo.local`；例外：`public/js/auth.js` 与测试 mock JWT）。
**⚠️ 例外/边界：** 工作树干净 ≠ 没泄露过（历史仍能取）；删文件/force push 不根治，轮换才根治。

## 铁律八：Capacitor 插件代理永不进 Promise 链（thenable）

**原则：插件代理是 thenable，被 Promise 二次展开会调不存在的桥接方法；浏览器 no-op，E2E 全绿只有真机炸。**

**❌ 禁止：** `await` 插件代理、放进 Promise 链、作为 async/Promise 返回值。
**✅ 必须做：**
- 只 `await` 方法调用返回值（如 `await LocalNotifications.schedule({...})`）
- **机器判定**：`node scripts/check-thenable-plugins.mjs`（CI）——`await` 裸插件 / async 返回插件 / `Promise.resolve/all` 含插件均红
- 跨模块用**同步函数**传实例（如 `getLocalNotifications`）
- 壳发布前：模拟器+debug 壳+CDP 走产品真实入口；硬指标 `emptyState 或 todoCount > 0` + 无 `exception`；探针成功 ≠ 产品路径成功

## 铁律九：删除只软删、永不自动清理

**原则：数据"删除"只打 `deleted_at` 软删，无限期保留，不自动清理；物理删除只由用户在回收站显式操作。**

**✅ 必须做：** 删除只打 `deleted_at`；物理删除只经回收站 → 永久删除（两段式确认）；误删保障 = 撤销 Toast（5 秒）+ 回收站恢复。
**❌ 禁止：** 新增物理删除路径（回收站显式永久删除除外）；自动清理/计划任务物理删。
**⚠️ 例外/边界：** 重新评估触发：软删影响查询/存储、隐私合规、业主要「30 天过期」。若实现：默认 dry-run、显式 `--apply`、先印 id 清单、慎用 cron；适用铁律一/二。
**教训：** [07-31](docs/lessons/2026-07-31-prod-data-loss.md)；UI 细节见 `PRODUCT-SPEC.md` §5.5（F-05）。

## 速查指针（非行为规则）

- 本机模拟器：手册 `docs/emulator-troubleshooting.md`；启动 `emulator -avd Medium_Phone_API_36.1`；就绪标准 `adb shell getprop sys.boot_completed`=1（>5 分钟空/offline=卡死重来）；`config.ini` 写错静默忽略，真相反读 `hardware-qemu.ini`。
