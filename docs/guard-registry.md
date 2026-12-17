# 自定义守卫登记表

> CI/CD P1-7（2026-12-17）。本仓库的自定义守卫（`check-*` 脚本、只读/隔离守卫库、发布前置门与
> 结构性契约测试）都在此登记：**保留理由 / 替代方案评估 / 复核日期**。
>
> 机器校验：`node scripts/test_guard_registry.mjs`（已加入 CI Node 回归）——
> - `scripts/check-*.mjs`、`app-e2e/scripts/check-*.mjs` 与下方「核心守卫库/门禁」清单必须**全部登记**；
> - 每行必须有非空的保留理由、替代方案评估与 `YYYY-MM-DD` 复核日期；登记的路径必须真实存在；
> - 复核日期已过期时打印警告（不阻断 CI，避免无人值守的仓库突然恒红），提醒下次迭代复核。
>
> 复核周期：**每季度**（登记日 2026-12-17，下次复核 2027-03-17）。新增守卫时请同步补一行并跑测试。

## 核心守卫库 / 门禁（同样要求登记）

`scripts/_lib-readonly-guard.mjs`、`scripts/_lib-quarantine.mjs`、`scripts/_lib-release-preconditions.mjs`、
`scripts/_lib-dependabot-automerge.mjs`、`scripts/_lib-e2e-env-schema.mjs`、`scripts/preflight-release.mjs`、
`scripts/test_instruction_compliance.mjs`、`scripts/test_e2e_layering.mjs`、`scripts/test_toast_component.mjs`、
`scripts/test_bloom_logic.mjs`。

## 登记表

| 守卫 | 位置 / 触发 | 保留理由 | 替代方案评估 | 复核日期 |
|---|---|---|---|---|
| `scripts/check-test-guards.mjs` | `ci.yml` required job 首步 | 结构性保证连库的 `scripts/test_*.mjs` 必须挂 `_lib-readonly-guard.mjs`，防止只读回归把写请求打到生产库（铁律二；2026-09-14 `test_sticker_wiggle.mjs` 实测漏挂） | 考虑过 ESLint 自定义规则/人工审查：只能看静态导入，无法验证运行时拦截；保留零依赖静态扫描（秒级失败） | 2027-03-17 |
| `scripts/_lib-readonly-guard.mjs` | 被 Node 回归脚本运行时引用 | 网络层阻断写请求（fetch 方法白名单 + 拦截），是「只读回归」的物理边界（铁律一/二） | 无更轻替代：依赖脚本自觉不发写请求已被事故证明不可靠；测试库隔离是另一道边界，二者互补 | 2027-03-17 |
| `scripts/check-e2e-env-keys.mjs` | `ci.yml` required job | 防「本地绿 / CI 红」：schema / 代码读取 / 模板 / 工作流 env 映射四方一致（2026-09-14 CI 缺 `E2E_TEST_USERNAME` 事故）；P1-7 已收敛到单一 schema | 运行时 fail-closed 只能等 CI 跑起来才暴露；已用单一 schema + generator 消除四源维护，保留静态检查仍是最低成本 | 2027-03-17 |
| `scripts/_lib-e2e-env-schema.mjs` | 被 `check-e2e-env-keys.mjs` / `generate-e2e-env.mjs` 导入 | E2E 凭证键、示例值与模板渲染的唯一事实来源 | 通用 dotenv 库不表达「哪几个键是契约」；保留轻量常量清单，避免新增依赖 | 2027-03-17 |
| `scripts/check-actions-pinned.mjs` | `ci.yml` required job | 所有 `uses:` 固定完整 commit SHA + `# vX.Y.Z` 注释（供应链安全；注释是 Dependabot 判定当前版本的唯一依据） | GitHub `sha_pinning_required` 已开但只查 SHA 长度、不查注释（缺注释会让安全补丁静默进不来）；无单一替代 | 2027-03-17 |
| `scripts/check-icon-assets.mjs` | `ci.yml` required job | 图标源 SVG ↔ 产物 PNG/favicon 契约（sha256、像素 alpha、形状），防漏跑生成脚本导致 Android 按 DPI 显示不同图标 | 可改构建期生成产物不入库，但 Android 资源需入库且变更需评审；保留静态校验成本更低 | 2027-03-17 |
| `scripts/check-thenable-plugins.mjs` | `ci.yml` required job | 铁律八静态扫描：Capacitor 插件代理（thenable）不得进 Promise 链（2026-10-02 生产事故；浏览器 E2E 拦不住） | 可写 ESLint 自定义规则，但需维护插件且只覆盖 `public/js` AST；独立零依赖扫描可测、秒级，暂不迁移 | 2027-03-17 |
| `scripts/check-credentials.mjs` | `ci.yml` required job | 铁律七凭据卫生：凭据赋值字面量、`@todo.local` 真实标识、令牌指纹（2026-09-15 公开仓库真实泄露） | 评估过 gitleaks（暂缓，见 SECURITY.md）：与 secret scanning + push protection 重叠且缺本项目特有规则；保留自有扫描 | 2027-03-17 |
| `scripts/check-doc-drift.mjs` | `ci.yml` required job（P1-7 起默认 warning，`--strict` 才阻断） | 铁律四文档联动：迁移 SQL → `PRODUCT-SPEC.md` 数据模型；发布脚本/原生配置 → runbook/AGENTS/tech-stack | 评估过自动生成数据模型文档：需 SQL→MD 生成器与大量人工章节映射，投入大收益有限；先降级 warning 避免误报卡合并，保留 `--strict` 收紧通道 | 2027-03-17 |
| `scripts/check-instructions-budget.mjs` | `ci.yml` required job | AGENTS.md 加载预算 32,768 B 硬上限（超限静默截断）+ 目标 12,288 B + 引用仓内路径必须存在 | 无现成工具覆盖本仓库 AGENTS.md 引用语法；零依赖脚本成本低 | 2027-03-17 |
| `scripts/test_instruction_compliance.mjs` | `ci.yml` Node 回归 | AGENTS.md 8 个行为面合规套件，文档瘦身前后的防退化闸 | 人工 checklist 无法进 CI；保留关键词 + 引用文件存在性的机器判定 | 2027-03-17 |
| `scripts/check-test-env.mjs` | `ci.yml` e2e-admin / `e2e-web-full.yml` preflight | 铁律一：fail-closed 比对 `SUPABASE_URL` 与 `E2E_SUPABASE_URL`，证明 Web E2E 连独立测试库而非生产 | 无替代：env 标记/评审无法阻止脚本指向生产 URL，必须运行期硬闸 | 2027-03-17 |
| `app-e2e/scripts/check-test-schema.mjs` | 同上两个工作流 preflight | 测试库 schema 契约：从 `supabase/*.sql` 自动推导表/列并与测试库比对；缺列会让列表静默为空（2026-09-14 教训） | PGlite 迁移测试只验证 SQL 可执行，不验证测试库已实际应用；保留直接探针 | 2027-03-17 |
| `app-e2e/scripts/check-rls.mjs` | 同上两个工作流 preflight | 安全 preflight：anon 视角探针验证表 RLS 与 RPC 暴露面（2026-09-16 测试项目 RLS 被手工关闭事故） | PGlite 回归只覆盖仓库 SQL 定义，不覆盖项目实际配置漂移；互补，保留 | 2027-03-17 |
| `scripts/_lib-quarantine.mjs` | 被 `run-web-e2e.mjs` / `test_quarantine_guard.mjs` 引用 | QUARANTINE 四字段校验（reason/owner/expires/reintroduce）与过期 fail-closed，防用例被无声跳过或过期不复核 | 手写清单更易漂移；保留校验库 + 单测 | 2027-03-17 |
| `scripts/preflight-release.mjs` | `release.mjs` / `release-apk.mjs` 前置（本地 + CI） | 发布前自检：版本高于历史最高、required checks 4 项全绿、通道 B `versionName`/`versionCode` 递增且 manifest 一致（铁律三） | 分支保护只覆盖 PR 门禁，不覆盖本地发版前置；保留统一入口 | 2027-03-17 |
| `scripts/_lib-release-preconditions.mjs` | `release.mjs` / `release-apk.mjs` 前置守卫 | 发布守卫：必须 main + 工作树范围干净（通道 A/B 白名单），否则 exit 2（含 `--dry-run`） | 流程文档/人工检查已证明会出分支发布风险；保留机器硬闸 | 2027-03-17 |
| `scripts/_lib-dependabot-automerge.mjs` | `dependabot-auto-merge.yml` 分类器 | fail-closed 白名单：仅纯开发工具 minor/patch，排除运行时/原生依赖（`@supabase/*`/`@capacitor/*`/`@capgo/*`）与 major（P1-6） | 仓库原生 auto-merge 无法按路径/依赖类型细分；保留分类器 + 49 例单测 | 2027-03-17 |
| `scripts/test_e2e_layering.mjs` | `ci.yml` Node 回归（P1-5） | 锁定测试分层契约：夜间 Web E2E 冻结 12 条、`scripts/test_*.py` 仅允许冻结清单 + 暂停集、12 条均有隔离/清理骨架、`reset-test-db.mjs` 归零硬闸 | 人工评审新增用例时容易漏更新归零/清理；保留静态契约测试 | 2027-03-17 |
| `scripts/test_toast_component.mjs` | `ci.yml` Node 回归（P1-5） | 真实 CSS + `toast.js` 的几何/可访问性/假时钟时序契约（承接原 E2E H3/H4 约 60 行断言，PR 秒级反馈） | 纯单元测试覆盖不了真实样式布局，浏览器 E2E 太慢；保留静态页 + Playwright 组件级测试 | 2027-03-17 |
| `scripts/test_bloom_logic.mjs` | `ci.yml` Node 回归（P1-5） | 养花成长 0..30 全档数值/形态/SQL 迁移/种子清单与产品模块一致性契约，防数值回归与迁移漂移 | E2E 只覆盖 UI 流程不覆盖全档数值；保留纯逻辑 + 静态页 import 测试 | 2027-03-17 |
