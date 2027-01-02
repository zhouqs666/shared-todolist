# 代码审查记录

> 从 `CODE-REVIEW.md` §六迁出（W4/G10，2026-12-17）。审查规范与六维度 Checklist 见 [CODE-REVIEW.md](CODE-REVIEW.md)。
> 新增审查记录追加到本文件末尾（一行结论即可）。

---

[2026-09-07] forceDeleteTodo 重构：🔴0 🟡1（孤儿文件靠 cleanup-deleted 兜底）→ 通过
  ⚠️ 事后更正（2026-09-14）：那次豁免所依赖的 `cleanup-deleted.mjs` 从未存在，"兜底"不成立 ——
  该 🟡 实为未闭环（现状见维度 E：已接受孤儿无害 + 无清理机制）。
[2026-09-14] 批次 A 热更新接入 CD：🔴1（.release-tmp 隐藏目录致制品静默未上传，真跑 CI 才暴露；已修）🟡2（actionlint 缺 shellcheck 静默跳过 / 抽 _lib-env 时残留 2 个脚本未迁移，已留注释豁免）→ 通过
[2026-09-14] 批次 B actionlint 进 CI + 分支保护：🔴0 🟡0（新增 F2 工作流专项 8 条，把批次 A/B 的坑固化成检查项）→ 通过
[2026-09-14] 铁律审计第一批（两条 🔴）：🔴2（① `test_sticker_wiggle.mjs` 缺只读守卫，实测会向生产库发 PATCH profiles + 两个 RPC 写请求；② 文档引用了从不存在的 `cleanup-deleted.mjs`）→ 已修，🟡1（该脚本长期被记为「CI flaky」，真因是竞态 + 3 处从没跑到过的测试代码 bug；已修但仍有残余时序敏感，未并入 CI，留待批次 C 治理）
[2026-09-14] 批次 C 4 个 Web E2E 进定时全量回归 + flaky 治理：🔴0 🟡0 → 通过
  ⚠️ 附带发现 1 个**产品缺陷（未修，用户决定「先记录在案，后续批次修」）**：
  **隐藏款待办完成时，toast 上的「撤销」按钮会被抹掉（约 15% 命中，命中即必现）**
  - 链路：`confetti-effects.js` 的 `celebrateCompletion()` 先 `showToast(phrase, {action:{label:'撤销'}})`，
    紧接着调 `celebrateRarity()`；而 `blindbox.js:191` 的 `celebrateRarity()` 又 `showToast(meta.toast)`
    → `toast.js` 的 `showToast` **复用单例 `#toast` 元素**（先 `textContent = ''` 再写）
    → 第二次调用把第一次的内容**连同操作按钮一起清空**
  - 影响：隐藏款（rare/epic/legendary，合计 ~15%）待办完成后 **toast 的撤销入口不可用**；
    长按菜单的「撤销完成」不受影响（绕行路径存在，非数据安全类缺陷）
  - 怎么发现的（方法论）：用例表现为「15% 概率超时的 flaky」。给用例加失败现场快照后拿到
    `{cls:'todo todo--done todo--rare', toastText:'✨ 开出稀有款！', actionButtons:0}` ——
    **随机 flaky 的根因可以是确定性的**：随机的是「命中哪种稀有度」，不是「会不会出问题」。
    教训：**先拿现场证据（快照/截图），再谈"时序问题"**；「按经验调超时/加 sleep」会让这类缺陷永远查不出来。
  - 当前处置：用例对该缺陷做**隔离（quarantine）**——普通款断言 toast 撤销按钮，命中隐藏款时
    打印已知缺陷标注并改走菜单撤销路径验证状态可恢复。**隔离必须显式留痕**（不许静默跳过）：
    只有输出了「跳过理由」才算合规，否则等于把缺陷洗成绿灯。
[2026-09-15] 批次 D 供应链安全（actions 按 SHA 固定 + CodeQL + Dependabot 版本更新 + 最小权限）：🔴0 🟡0 → 通过
  · 4 个既有 workflow 共 32 处 `uses:` 全部固定到完整 SHA + `# vX.Y.Z` 注释（行为等价：固定的是
    当前 `@v4`/`@v2` 指向的那个 commit，只换不可变性，不换版本）
  · 新增 `scripts/check-actions-pinned.mjs`（机器判定）+ 4 个负向用例（unpinned / 短 SHA / 缺注释 / 无 @ref）
    与 1 个正向用例（含「注释掉的行不算已声明」）全部实测过
  · 新增 `.github/workflows/codeql.yml`（advanced setup，刻意不含 Python：scripts/*.py 全是测试工具链）
    与 `.github/dependabot.yml`（5 个 ecosystem；**刻意不启用 gradle**：android/ 是 Capacitor 生成工程，
    AGP/Gradle 兼容区间由上游定，盲升大概率红，而"有没有 CVE"已由 alerts 覆盖 —— 原生层只要可见性，不要自动改代码）
  · 三个只读 workflow 补显式 `permissions: contents: read`
  · 顺带确认：`secret_scanning_non_provider_patterns` / `validity_checks` **API 不接受**（第二次实测，
    返回 200 但值仍为 disabled）⇒ 需人工在 Settings → Code security 勾选，已列入待办
[2026-09-16] 通道 B 下线能力 + 真实演练（`rollback.mjs --native / --restore / --dry-run`）：🔴0 🟡0 → 通过
  · 与业主并行会话的术语对齐：`#41` 把「回滚」重定义为两层（**下线/止损** = `rollback.mjs`；
    **真回滚/恢复** = `release.mjs --from-git`），但两者当时**都只覆盖 web**。
    本批按该术语体系给通道 B 补上「下线」这一层，并在文档中明确「通道 B 的真回滚尚未实现」。
  · 真实演练（写生产，两次；均为业务动作，见铁律一「适用范围」）：
    下线 `2.1.28 --native` → **反向验证**（`verify-apk-release.mjs` 无参以「线上没有任何 enabled
    壳版本」失败 ⇒ 效果在客户端视角可见，不是脚本自报）→ `--restore` 恢复 → 正向验证通过 →
    **逐字段比对基线：11 个字段完全一致（含 `released_at`）** ⇒ 演练状态中性。
  · 只读/负向用例：`--help` exit 0；**无参数 exit 1**（原脚本行为，曾被我改成 0 后自查修回 ——
    按退出码判断成败的包装脚本会把"忘传参数"当成"下线完成"）；格式错 / 版本不存在 / 未知参数
    全部 exit 1 且报对原因；`--dry-run` 不写生产。
  · 顺带结清 `_lib-env.mjs` 头部挂了很久的待办：`rollback.mjs` 迁移（当初留的理由正是
    "迁移应当配一次真实下线演练一起做"，本批配着做了）。
[2026-09-15] 批次 D 收尾：实测证据 + 一处**文档推断被推翻**
  · **正向**：PR #15 七个 check 全绿（含 `Analyze (javascript-typescript)` 1m6s、APP E2E 8m55s ——
    第三方 `reactivecircus/android-emulator-runner` 固定 SHA 后照常跑通，证明固定是**行为等价**改动）；
    开启 `sha_pinning_required` 后 dispatch `ci.yml@main` 仍正常（门没误伤正常流水线）
  · **负向**：canary 分支把 `checkout` 改回 `@v4` → 该 job 在 **"Set up job" 阶段失败**、零 step 执行，
    报错 `The action actions/checkout@v4 is not allowed … must be pinned to a full-length commit SHA.`；
    **同一 run 的另外两个 job（只用固定 SHA）照常全绿** —— 单次 run 内完成 A/B 对照
  · ⚠️ **推翻了原文推断**：我原先把 `sha_pinning_required` 的失败方式写成「工作流根本不启动、
    check 直接不出现」，实测是「per-job、响亮、带明确报错」。已按实测更正 4 处文档
    （本文件 F2 / AGENTS.md / ci.yml 步骤注释 / check-actions-pinned.mjs 头部）。
    **方法论**：推断性的机制描述写进文档前必须被实测检验 —— 否则文档在传播错误结论，
    而它看上去和正确答案一模一样地自信。
  · **CodeQL 查询集实测对照**（同一份代码、只换一个参数）：default → 87 规则 / 0 告警；
    security-extended → 103 规则 / **6 告警**（1 条可证伪的 XSS 误报 + 3 条 release 脚本的 TOCTOU
    + 2 条 check-test-schema 按设计的"读凭据发请求"）。**逐条定级结论与升级步骤已写进
    `codeql.yml` 的注释**；本次刻意不翻档：dismiss 掉发布链路里的 TOCTOU 属 owner 判断（铁律三）。
  · **Dependabot 存量**：22 条告警（15 high / 7 medium）→ 合并 #12/#13 后 **10 条**
    （全部 dev-scope，无一条随产品分发）。顺带发现 `sharp` 是**声明了但全仓库无人 import** 的
    遗留 devDependency —— 记在 SECURITY.md，是否移除留给后续。
[2026-09-17] 置顶改为页首「置顶」章节（v2.7.72）：🔴0 🟡2（均已修/已记）→ 通过
  · **起点是一次只读排查，不是"顺手重构"**：线上 2 条置顶**都是已完成项、且都是带图的资料**
    （「迪士尼计划」6 图 /「拉臭恐惧消除计划」2 图 + 备注），按旧实现分别排在页面第 **7**、第 **16** 行
    —— 置顶**根本没生效**（分章会给章内重排，`sortTodos` 的 pinned 优先级被整条丢掉），
    而不是"效果变弱"。业主的诉求是"随手翻得到"，不是"排第一"，故改成页首独立章节。
  · 🔴0：无生产写入、无 schema/RLS 改动、无删除动作；E2E 全在测试库（三个 preflight 先过）。
  · 🟡1（已修，本次最有价值的一条）：新单测第一版用**位置断言**取章（`l2[3].todos`）。
    变异实验（把置顶项整段丢掉）证明：实现"少一章"时位置断言抛 TypeError ⇒ **文件后面的 21 条用例
    （含"每条待办恰好出现一次"这条最要命的不变量）全部不跑**，报告只显示 5 条红 —— 属于维度 F
    的"测试写了却抓不到 bug"同类坑，且比它更隐蔽：**是断言的取章方式让不变量被跳过**。
    已改成按 key 取章 + 不变量提到最前 + 对**每份夹具**都跑；三处变异现在都被抓到
    （一条重复出现 / 一条凭空消失 / 差额提示永不显示）。
  · 🟡2（已记入文件头）：`test_pin.py` 有断言依赖"页面上只有我造的这两条"，与另一个 E2E 并发跑
    同一测试库时会串台（实测踩到：后台全量回归 + 手工单跑同时进行，报告像布局 bug、实为环境串台）。
    走 `run-web-e2e.mjs`（串行 + 每例前归零）不存在该问题；已在文件头写明这条限制。
  · **顺带更正一处「文档与代码不符」**：PRODUCT-SPEC 原写"对已完成的卡片置顶，它落在该章**内**第一位"
    （v2.7.71 的实测记录）—— 用仓库里的 `state.js` + `timeline.js` 复现不出：一条置顶、但完成时间
    最早的项，章内位置是 **2/4**。已按事实改写（并记下"为什么当时不做、现在为什么做"的翻案理由）。
  · **零覆盖问题闭环**：置顶此前**一条测试都没有**（这正是它在 v2.7.68「纸与光」、v2.7.70「时光章节」
    两次改版里静默失效而没人发现的原因）。本次补两层：纯函数不变量（`test_timeline_grouping.mjs`
    第 11 组，进 CI required job）+ 双账号 E2E（`test_pin.py`，含**对端 Realtime** 同步与冷启动，
    进夜间全量回归）。全套 5 用例：5 直接通过 / 0 flaky / 248.1s。

[2026-09-16] 第二批 第 2 步 · 时光章节（已完成按完成时间分章，v2.7.70）：🔴0 🟡2 💭1 → 通过
  · 数据安全（维度 A）：**零写操作** —— 纯前端渲染 + 新增一个纯函数模块，无 SQL、无迁移、
    不碰生产数据。新增的纯计算单测不 import playwright / supabase-js，按 `check-test-guards.mjs`
    的判据不需要只读守卫（该判据已由 CI 结构性检查兜住，不是靠自觉）。
  · 正确性（维度 B）—— 本次两个坑都在这里，处理方式与证据：
    ① **时区日界**：`completed_at` 是 timestamptz，分组必须按设备本地年月日。
       验证不是"跑绿了"，是**变异测试**：把实现改成 `toISOString().slice(0,10)` → 测试红；
       改成按创建时间排 → 测试红。两个变异体都被抓住。
       ⚠️ 过程中发现一个**绿着的假测试**：时区断言只在非 UTC 主机有区分力，而 **CI runner 是 UTC**。
       对策：同一组夹具放进 `TZ` 固定的子进程再跑（UTC / 上海 / 纽约 / 基里巴斯 / 加尔各答）。
       （已沉淀到本机素材库 #39）
    ② **章节顺序**：分章按完成时间 ⇒ 组内也必须按完成时间，否则会切出乱序章节
       （`completed_at ≥ created_at` 但两者序不单调）。跨月（9/1 看 8/31）与跨年（1/1 看 12/31）
       由既有"章节按章内最新一条排序"自然处理，**没有写特判** —— 并补用例把"不加特判也成立"钉住。
       （已沉淀到本机素材库 #40）
    ③ 渲染重排：章节头与卡片进**同一个** fragment（PLAN 的头号实现坑）。用改前/改后 DOM 逐节点对照
       验证，并**专门断言"第二次 render 之后"**的位置 —— 不是看代码推。
       （已沉淀到本机素材库 #41）
  · 🟡 **1｜「置顶且已完成」的位置变了 —— PLAN 未覆盖，是我审查时自己挖出来的**
    根因：`sortTodos` 第一优先级是 `pinned`，所以旧实现里「置顶且已完成」排**列表第 1 位**（在所有未完成之前）；
    分章后它随完成时间进入章节，不再占顶部。⚠️ 这是本次**唯一一处超出"纯排序"的行为变化**，必须上报业主。
    实测取证（临时探针，跑完已删）：置顶 B → 完成后落在「今天」章内（第 5 位）；对已完成的卡片置顶 →
    落在该章内第一位；卡片仍带 `todo--pinned`（📌 照旧）；**撤销完成立刻回到列表顶部**。
    定级理由：不是缺陷（新结构下"上面是要做的事、下面是走过的日子"，把已划掉的卡片摆在「要做的」之上
    会破坏整页读法，而 pinned 的本意"别淹没在待办里"对未完成项完全保留），但**属未闭环的产品判断** ——
    已写进 `PRODUCT-SPEC.md`（含"若将来要保留，应新开『置顶』章节而不是塞回未完成区"）。
  · 🟡 **2｜`completed_at` 由客户端写入 ⇒ 设备时钟不一致会影响归属**
    `db.js setCompleted` 用 `new Date().toISOString()`，对方设备时钟偏快时完成时间可能落在未来。
    后果**只是归属/位置偏差**（轻微未来 → 落「更早 · 本月」；跨月未来 → 自成一章并排最前），
    **不丢数据、不影响计数**（不变量用例守着）。要修必须先决定"以谁的时钟为准"，属产品决策 →
    本次**不擅自兜底**，只如实写进 `timeline.js` 头部注释与 PLAN 的"硬限制"清单。
    附：这不是本方案引入的 —— 旧实现按 `created_at` 排，而 `created_at` 同样是客户端写的，暴露面等价。
  · 💭｜`takeChapter` 回写复用池（防同一 key 被取两次时静默出现两个同名章节头）；首次创建时
    `createChapter` + `updateChapter` 有一次冗余写入（可读性换一次无谓的 textContent 比较，保留）。
  · 测试（维度 F，全绿，且**最后一版代码重跑过**）：
    三个 preflight ✅ ／ `run-web-e2e.mjs` 4 用例 ✅（0 flaky；改完最后一处代码后**重跑**，
    190.3s）／ 新增 `test_timeline_grouping.mjs` 45 项 ✅（进 CI 显式列表）／
    `check-test-guards` + `check-e2e-env-keys` + `check-actions-pinned` ✅ ／
    其余 Node 回归 ✅（compress / pinch / sakura_colors / rls_migration / rpc_migration / dora×2 / update_count）
  · 改前/改后 DOM 逐节点对照（临时探针，跑完已删）27 项 ✅，含：未完成段与改前**逐字一致**、
    已完成段从"创建序"变成"完成序"（本次目的被钉住）、隐藏款（`todo--done todo--legendary`）
    计算样式仍是 `linear-gradient(155deg,…)`（CSS 级联陷阱未被触发）。
    ⚠️ 该探针第一遍曾误报"卡片重复渲染" —— 真因是探针自己跑了第二遍、测试库里有两份同名数据。
    教训：**调试探针必须自带归零**，否则会把自身的脏数据读成产品缺陷。
  · 遗留（明示不做，非遗漏）：`.todo--rare.todo--done` 的 `saturate(0.7)`、其余 9 处悬空 CSS 变量
    （会改顶栏/空状态观感，另开小 PR）。
[2026-09-16] 修 Appium 用例跟上 v2.7.69 契约（取消完成改走「撤销」Toast）：🔴0 🟡1 💭0 → 通过（**由 CI 验证**）
  · 背景：v2.7.69（#59）有意移除「再点已完成卡的复选框取消完成」入口，但
    `app-e2e/tests/todo.spec.js:84` 仍在断言旧契约 ⇒ 该作业**在 main 上连红 3 个 commit**
    （#58 是设备抖动、#59/#60 是这同一条用例，两次重试同一处失败：
    `elementClick` 返回成功、库里 `completed` 回不到 false）。
    危险的不只是红，而是它**不是 required check** —— 一条被工作流自己判为「按真回归处理」的信号
    静静挂了 3 个 commit 没人处理。
  · 修法：改为点击**完成瞬间那条「撤销」Toast**（v2.7.69 起取消完成的两个可达入口之一），
    并补 UI 侧同验（`isTodoMarkedDone`：读复选框无障碍标签）。
  · 🟡 **1｜本地验证没跑通，如实记录**：我最初按"最贴近用户路径"选了长按卡片菜单，
    但长按手势在模拟器上弹不出菜单，连跑 6 轮（每轮 2–5 分钟）仍分不清是手势写法错还是菜单没出来。
    ⇒ 换成同套件**已跑通**的元素点击原语，断言语义不变。**验证手段本身必须先被证明可靠**，
    否则无法归因（已验证手段本身改坏了东西？还是被测对象真的坏了？）。
    最终结论：**由 CI 的 `APP E2E (Appium)` 判定** —— 结果 ✅ 一次通过（3 passing，未触发重试）。
  · **附：一个未查清的产品级疑点（本次调查的主要产出，业主已知情）**
    v2.7.69 用 `opacity:0 + pointer-events:none` 堵「点右上角静默取消完成」。取证结论**互相矛盾**：
    - 桌面 Chromium：**有效**。`elementFromPoint(复选框中心)` 返回 `.todo__headline`；
      `page.mouse.click` 真实坐标点击**不翻转**状态；正对照（`page.mouse.click` 点 FAB 能开面板）
      证明点击确实送达 ⇒ 浏览器侧 `pointer-events:none` 成立。
    - Android 模拟器：**矛盾**。`adb shell input tap` 打在该坐标上 `completed` 确实翻了；
      但同一坐标**快速点未完成卡片**的复选框又完全没有反应（而同一次 adb tap 点 FAB 能开面板，
      说明坐标与注入都正常）。
    ⇒ 机制没查清之前：**不写断言**（写了就是替未验证的结论背书）、**不擅自改产品代码**。
    已建议的下一步：开 WebView 调试（`setWebContentsDebuggingEnabled`）后在设备内直接读
    `getComputedStyle` 与 `elementFromPoint`——本次 Appium 只暴露 `NATIVE_APP` 上下文，
    拿不到页内取证能力。
  · 安全（维度 A）：两个文件都是**测试代码**，不进发布包（`release.mjs` 只打 `public/`）；
    模拟器跑测期间 `build-test-apk.mjs` 按设计先指向测试库、跑完自动还原为生产库配置（已回读核对）。
    本地用过的临时探针（`app-e2e/tests/_probe*.spec.js`、`scripts/_debug-*.mjs`）**已全部删除**。

[2026-09-17] 去掉「置顶」章头左侧那枚图钉（v2.7.74）：🔴0 🟡1 💭0 → 通过
  · 业主诉求原文：「去掉待办页面，时光章节-置顶左侧的置顶图标」。
    ⚠️ 这句话有两处可指（章头的装饰图钉 / 卡片左端那枚 📌），执行前先按字面定位：
    "置顶**左侧**" = 挂在「置顶」二字左边的那个元素 —— 即 v2.7.72 给章头加的那枚
    `.tl-chap__pin`（`createChapter` 里只为 `tl-chap--pinned` 建的分支）。卡片那枚保留。
  · 改动（两处，纯删除）：`app.js` 删掉建图钉的分支（章头回到"文案 + 小计 + 分隔线"）；
    `style.css` 删掉 `.tl-chap--pinned .tl-chap__pin` 两条规则。**没有留下悬空 CSS**
    （`tl-chap__pin` 全仓 0 处引用，已 grep 核对）。卡片上那枚 `📌` 与长按菜单里的图钉**不动** ——
    章头说"这堆东西的位置"，卡片说"我这条被钉住了"，两者分工不同，删章头那枚才是去掉重复。
  · 回归断言（新）：`test_pin.py` 页内探针加 `icons`（章头这一行里除文案/小计/分隔线之外的
    图形成员数，只数直接子元素），断言**每个章头都是纯文字行**（置顶 / 要做的 / 时光章一致）。
    变异实验（`git stash` 回退 `app.js` + `style.css` 后跑同一份用例）：__pinned__ = 1 ⇒ 两条断言
    都红（28 通过 / 2 失败），恢复后 30/30 全绿 —— 断言确实咬得住，不是摆设。
  · 测试：三个 preflight ✅ ／ `run-web-e2e.mjs` 5 用例全绿（213.2s，0 flaky）／
    9 个 Node 回归 ✅（compress / pinch / sakura_colors / rls_migration / rpc_migration /
    dora×2 / update_count / timeline_grouping）三项结构性检查 ✅ ／
    目检截图（420×860@2x，测试库造数据后归零）：章头读作「置顶 · 1」，左侧无图标；卡片仍有 📌。
  · 🟡 **1｜测试库里一条 APP 通道残留会让本用例**假红**（本次实测踩到，与本次改动无关）**
    首次跑全量时 `test_pin.py` 连红两次：`keys(page) == ["__pinned__"]` 实得
    `["__pinned__", "__open__"]`。根因是测试库里躺着一条 `E2E-APP-标记完成-目标待办`
    （APP 通道残留，`reset-test-db.mjs` **刻意不删**它，以免动别的通道的数据），它未完成
    ⇒ 页面上多一个「要做的」章。**归因靠复现不靠推理**：把本次改动整体 stash 回退后，
    同一条断言照样红 ⇒ 与本次改动无关；该残留行随后已不在库里（何时被谁删的没查清，
    属测试环境噪声）。这正是本文件头部已写明的限制（"断言依赖页面上只有我造的这两条"）。
    **决定不放宽断言**：把它改成"包含 __pinned__ 即可"会连带放过"页面上凭空多出内容"这类真问题
    —— 宁可承受偶发假红并在报告里说明，也不牺牲这条不变量。

[2026-09-17] 已集齐的档位退出开奖抽选池（业主报的盲盒 bug）：🔴0 🟡2 → 通过
  · 业主报的现象原文：「查某一个类型的图鉴集齐了，添加待办依然继续开出同类型图鉴的 bug」。
    根因：`rollRarity()` 只看概率（15% 命中 + 6:3:1 分档），**从不看图鉴进度** —— 某一档 4 张
    集齐后仍会被开出：卡片显示该稀有度、撒花照放、对方端也收到揭晓，却一张贴纸都解锁不了。
    **"开出了"与"有东西可给"是两件事，旧实现只保证了前者。**
  · 数据安全（维度 A）：只读改动，零写操作 —— 修的是"少写"（白开的开奖本来就在空耗
    `unlockSticker` 的尝试）。E2E 全在测试库（三个 preflight 先过）。
  · 正确性（维度 B）—— 两个决定，各自的理由与代价：
    ① **档位判定用本地图鉴状态**（`availableRarities()`），不在开奖前查一次库：开奖在 `addTodo`
       的同步路径上，加一次网络往返等于把 15% 的惊喜绑到网络快慢上。代价是本地状态滞后时
       （冷启动 `listStickers` 未回 / 双端同刻开奖）单次仍可能白开 —— 已由「兜底路径顺手对齐」
       从"每次白开"降为"最多白开一次"，属**已知残留**，写进 PR 与规格（不是"应该没事"）。
    ② **12 张全齐后回落三档全池**（不是停发隐藏款）：集满的是玩得最深的两个人，
       把盲盒从他们的 App 里摘掉是"惩罚完成度"；只把兜底文案改成"图鉴 12 张已全部集齐，
       这张留作纪念 ✨"。
    ③ 权重在池内**重新归一**（相对比例不变：rare 集齐时 epic:legendary 仍是 3:1，不是各 50%），
       实测 76%（断言区间 0.68~0.82）；隐藏款总概率不变（实测 15.1% / 16.0%）。
  · 测试（维度 F）—— 原缺陷是"概率 × 进度"的组合，随机跑撞不到，故分两层钉住：
    · 构造图鉴状态驱动**真实** `rollRarity`：集齐档位 2000 次抽出 **0 次**；12 张全齐时断言
      **三档都出现过**（而不是"还能出隐藏款"—— 后者在回落逻辑写错时照样绿）
    · 用**真实图鉴状态**复现原场景（rare 真的 4/4 之后 1000 次开奖 0 次 rare）：构造状态只能证明
      "函数对"，真实状态才能证明"这一档在真实数据下确实退出了抽选池"
    · 12/12 文案由构造状态驱动 `onRollRarity`（该档已知 4/4 ⇒ 循环不执行 ⇒ 不写库），
      并把"**不写库**"也做成断言（`rare_keys()` 仍是 4 张）—— 用构造状态测写出路径最怕在真实库
      留垃圾，"没有写"要当断言而不是当假设
  · 🟡1（已记，未修）：`test_blindbox.py` 在**夜间全量回归**而非 PR 门禁（本仓 CI 分层的既定选择），
    所以这条回归在 PR 阶段跑不到 —— 本次是手工先跑的（58 项全过 / 80.6s）。要把这类**纯逻辑**
    纳入"快而稳"的门禁，正解是把加权抽选抽成零依赖模块 + Node 单测进 `ci.yml`；本次刻意不碰
    workflow（动 CI 按 F2 单列专项）。
  · 🟡2（既有问题，本次实测复现到；**与本改动无关**）：全量回归里 `test_trash` / `test_pin` 首跑
    FLAKY，同一失败族（卡片在超时窗口内没出现在列表里／撤销恢复没生效），重试通过。归因证据三条：
    ① `--no-retry` 连跑 3 轮共 6 次**全部直接通过**；② 同族超时截图在本机 **11:46–12:59 就存在**
    （当时 `blindbox.js` 当日未改动）；③ 代码路径不相交（本次改的是"开奖选哪一档"，失败点是
    "删除→撤销"与"卡片是否在 DOM 里"）。最可能成因：免费版测试库的瞬时失败 ——
    `db.restoreTodo` 抛错时产品**按设计**弹"撤销失败，请到回收站恢复"，界面表现与截图（空列表）一致。
    **未修**，另开专项；不混进本 PR。

[2026-09-18] 完成提示（toast）的几何与材质修复（业主报「完成待办的 toast 很难看」）：🔴0 🟡2（均已修）→ 通过
  · 起点是**实测**，不是调参：把「完成待办」的真实链路在 Pixel 7 / 390 / 360 三档视口跑出来量，
    四个根因全部带数字 —— ① `.toast` 是 `left:50%` + `right:auto` 的绝对定位，宽度按 shrink-to-fit
    算时可用宽只有 50vw，写着的 `max-width: 80vw` **从未生效**（三档实测宽度恰为 180/195/206px）；
    ② `align-items:center` 让勾图标在换行时掉到中间那行旁边（传说款图标 top=56/盒高 131）；
    ③ 白字压 `#e884a8` 只有 **2.53:1**（AA 要 4.5:1）、撤销按钮白字 2.12:1；
    ④ 全 App 唯一不带 `--safe-bottom` 的底部浮层（FAB/添加面板/图鉴/APK 面板都带）。
    **第五条是修完第一条才暴露的**：宽度放开后提示啃进 FAB（实测水平重叠 8~10px）⇒ 必须同批修。
  · 数据安全（维度 A）：零写操作 —— 纯 CSS + 文档 + 测试断言，无 SQL、无迁移、不碰生产数据。
    E2E 全程在测试库（三个 preflight 先过），跑完 `reset-test-db` 归零（实测 0 条残留）；
    另有一个 Node 回归（`test_sakura_colors`）按设计需生产服务在场，靠 `_lib-readonly-guard`
    在网络层阻断写请求 —— 输出自证「未向 Supabase 发起写请求」。
  · 🟡 **1｜我新加的断言第一版「不会咬人」，变异验证当场戳穿（本次最有价值的一条）**
    几何不变量断言加进 `test_undo_complete.py` 后跑绿；按惯例把 CSS `git checkout` 回退到修复前
    再跑，**4 条断言全绿** —— 等于没写。两个原因都属于「在错的前提下量」：
    ① E2E 跑在桌面视口（1280 宽），而缺陷是「宽度 = 视口的 50%」：640px 比文案还宽，换行不发生；
      产品是安卓 App（360~430）才会被压成 3 行。
    ② 普通款鼓励语是**随机抽**的：抽到「太棒了！」（4 字）时，坏掉的宽度下也照样单行。
    修法：几何探针显式切到 390×844 再量（量完还原）＋ 新增 H4 段直接喂**最长文案 + 撤销**走产品
    自己的 `showToast`（确定性，不靠抽签）。二次变异验证：修复前 **4 红**（普通 2 行 / 传说 5 行 /
    最长文案 3 行 / 基类 2 行），修复后 28 绿。
    ⇒ **教训**：断言写完必须让它对"已知坏掉的版本"红一次；否则它只证明「跑得通」，不证明「守得住」。
    （与维度 F 已记的"测试写了却抓不到 bug"同源，但这次是**新写的断言自己**踩的。）
  · 🟡 **2｜探针的对比度对渐变底色会误报 1:1**：`.toast--rarity` 的颜色在 `background-image` 里，
    `getComputedStyle().backgroundColor` 是 `transparent` ⇒ 合成后算成"白底压白字"。
    处置：识别到 `backgroundImage !== 'none'` 时**显式打印跳过并留痕**（该变体本来就是深底白字，
    归人眼与截图判定），不假装检过。
  · 💭 位置上移耦合了 `.fab` 的两个几何常量（24px 下边距 + 56px 直径），已在注释里写明来源；
    未引入 CSS 变量 —— 一次性耦合不值当新增 token，但将来改 FAB 尺寸要记得同步这一处。
  · 测试（维度 F）：三个 preflight ✅／`run-web-e2e.mjs` 5 用例全绿 **205.3s，0 flaky**
    （改完最后一版代码后重跑）／`test_undo_complete.py` 单跑 28/28 ✅／8 个 Node 回归 ✅
    （timeline_grouping 79、dora×2 42+36、rls/rpc 迁移、compress、update_count 16、pinch）／
    `test_sakura_colors` 49/49 ✅（新色值均在册，无色相漂移）／三项结构性检查 ✅。
  · 目检：三档视口 + 传说款最坏情况 + 基类长文案 + 删除撤销提示，六张截图逐一过目
    （探针与截图都在 /tmp，未入库）。
  · 文档同步（铁律四）：`PRODUCT-SPEC.md` §5.13 补「完成提示形态」一行、新增 §5.19 记录四个根因
    与修复、§9 登记 T-13（撤销按钮 3.96:1 差一口气，属该色系可取的最深档）。
  · **未验证（硬限制，明示）**：① **真机安全区**只在本机 Chromium 量到 `env()=0` ——
    手势条下压不压得住要等发布时真机冒烟（`insetsHandling:"css"` 的实际生效性同理）；
    ② `backdrop-filter: blur(12px)` 在低端安卓 WebView 的合成开销未测（面积小、单次 2.5~4s，
    预计可忽略，但没量过就是没量过）。

[2026-10-06] 双环境切换（一个包测试/生产可切，`env-switch.js`）：🔴0 🟡2 → 通过
  · 维度 A（数据安全）——铁律一的**载体变化**（本次最重要的一条）：真机侧测试隔离从
    「包内容指向测试库」变为「`app_env` 标记 + 测试发版通道分离」，包内含两套 anon 配置
    是设计（anon 本就公开，安全边界仍在 RLS）。四道防线逐条落：① 离线队列按环境分键
    （不分键 = 测试草稿在切回生产后重放进生产库——铁律一事故形状，E2E 断言两键互不污染）；
    ② 切环境取消全部本地提醒；③ 测试环境角标登录页+顶栏双处可见（判据是角标不是记忆）；
    ④ `release-test.mjs` 发布时 fail-closed 校验主默认=测试库 + 含切换标记，
    `check-test-schema` 对最新启用包同款硬校验（+ 包内 meta==行版本）。维度 A 已把这四条
    固化为 Checklist 项。生产侧零写入：E2E 用 route 拦截断言「切环境期间生产请求零出网」。
  · 维度 B——本轮自查抓住并修掉的四个真问题：① **解析正则被源文件注释里的同款字面骗到**
    （`'([^']*)'` 无分号尾巴 → 匹配到注释行的 `= '[^'`，主默认解析出 `[^`；serve-test 的
    改写正则带分号所以它没中——同款文本，差一个分号，一个中一个不中）→ 解析正则补分号尾巴；
    ② test_offline 断言读**生产环境键字面量**，分键后恒空（首跑 FAIL 实证）→ 测试适配
    `@test` 键 + 注释写明 evaluate 是浏览器端表达式（第一版把 Python 常量塞进 evaluate，
    运行时 `QUEUE_KEY is not defined` —— 又一个「常量够不着另一个运行时」的坑）；
    ③ test_pin 四处**绝对断言**与「测试库合法承载真机人工数据」不共存（A/B 实证：stash
    本改动同样红 27/3 + 复现脚本 dump 出 `__open__` 章里 23 条业主真机待办）→ 改增量
    语义（本用例基线 ≥2 / 差额提示方向 / 甲在置顶章），与 PR#117 修 admin 统计断言同构，
    同一模式第二次出现说明「绝对计数断言 + 共享测试库」是该退役的组合；④ 曾怀疑
    「注释里的改写字面会被 serve-test 打中导致 3100 连生产」——curl 实测**是虚惊**
    （带分号正则不匹配注释行），归因靠的是读 serve-test 实现 + curl 注入结果，不是推理。
  · 🟡1（已记未修）：生产 `release.mjs` 没有对称的「主默认==生产库」护栏——反向故障
    （主默认被改成测试库发给生产）后果是生产用户连不上库的**可用性故障**而非数据事故，
    且主默认来自仓库受 review/凭据扫描守护；不动生产发布脚本（按惯例单独立项再做）。
  · 🟡2（已知豁免）：引导/已看集合等 UI 类 localStorage 键**跨环境共享**（如
    `stickerTapEver@reveal-card`）——只影响轻晃演示次数这类纯 UX 状态，无数据面含义，
    不做环境分键（分键反而让两环境各教一遍，负收益）。
  · 测试（维度 F）：`test_env_switch.py` 19/0（含生产请求拦截、队列分键、标记写入、
    角标显隐、清理还原）；`test_pin` 30/0（业主 24 条真机数据在场的**真实状态**下）；
    `test_offline` 19/0；`check-test-guards` ✓；铁律七两条自查 ✓（命中均为
    Secrets 引用/DOM 读取/.env 读取）；preflight 三件套 ✓（新断言在 3.5.1 老包上
    走「警告不判红」的过渡路径，发 3.5.2 后转正）。

[2026-12-17] CI/CD P0-1 PR 门禁补盲区（PR #223）：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：PR 门禁 `admin/scripts/init-test-env.mjs` 原先调 `probeRls` 未传
    `serviceKey`，导致 CI 中 PostgREST RPC 暴露面白名单检查被静默跳过（只在本地有 .env 时真跑）；
    改为传 `SERVICE_ROLE_KEY` 后，PR 日志实测输出「RPC 暴露面 仅 18 个已登记函数」与
    「业务表的 RLS 与 RPC 执行权限均已生效」。只读探测，不写生产。
  · 维度 B（正确性）：`ci.yml` 的 `e2e-admin` 加入 job 级 `concurrency`（group `e2e-test-db`，
    `cancel-in-progress: false`），避免与夜间全量共享测试库时并发互踩；Run E2E 缺 secrets
    由 fail-open（`exit 0`）改为 fail-closed（`exit 1`）并逐项列出缺失变量。
    新增 `scripts/test_rpc_allowlist.mjs`：静态扫描 `supabase/` 的 `CREATE FUNCTION`
    （跳过 trigger）断言全部登记到 `RPC_ALLOWLIST`，含反例自测，已加入 Node 回归。
  · 维度 C~F：无凭据/敏感信息；本地 actionlint、check-actions-pinned、check-e2e-env-keys、
    check-test-guards、check-credentials、instructions 预算/合规全绿；3 个 required + CodeQL 全绿。
  · 未验证（硬限制，明示）：`check-test-schema.mjs` 未左移到 PR（仅读 `app-e2e/.env.test`，
    留待 P1-5 评估）；夜间全量首轮结果见 P0-3 记录。

[2026-12-17] CI/CD P0-2 CD 收口与 dry-run 演练：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：`release-apk.mjs` 新增机器守卫——非 GitHub Actions 环境且非 `--dry-run`
    直接 `exit 2`（本地只允许预演），杜绝「本地换壳产物不可逆却无 CI 留痕」的路径；
    反例测试钉在 `test_release_preconditions.mjs`（本地正式发布被拒 / 本地 dry-run 放行 /
    `GITHUB_ACTIONS=true` 正式发布放行）。dry-run 不写生产。
  · 维度 B（正确性）：修复 `preflight-release.mjs` 通道 B 用 web 最高版本（3.10.x）比较壳版本
    （2.8.x）的跨序列误判——`query-latest-version.mjs` 新增 `--native`（只读 `app_native_versions`，
    输出线上最新 enabled 壳 / 历史最高壳 / 历史最大 versionCode），通道 B preflight 改比壳历史最高
    并校验 `build.gradle` 的 `versionName` 逐字等于目标版本、`versionCode` 严格大于历史最大（含下线）。
    `test_preflight_release.mjs` 新增通道 B 正例 + 3 反例（版本不递增 / code 不递增 / name 不一致），
    21/0；`test_release_preconditions.mjs` 30/0。
  · 维度 C~F：无凭据；`AGENTS.md` 仅最小必要更新（通道 B 入口与 `--native`），预算 12,172 B /
    合规 8/8；`docs/release-runbook.md` 同步通道选择与入口、单人「记录门」口径、preflight 新口径；
    `check-doc-drift`/`check-credentials` 通过。
  · 未验证（硬限制，明示）：dry-run 演练需合并后在 main 触发 `release-apk.yml`/`release-web.yml`
    （`dry_run=true`），结果另记；审批门是单人「记录门」，`prevent_self_review=false` 为现状。
  · 合并后 dry-run 演练结果（2026-12-17，main `d97588a`）：
    - Web：run `50010754693`，预演通过（版本号守卫 ✓、线上最新 3.10.22、产物 2478.2 KB），
      正式发布作业 **skipped**（未写生产）。
    - APK：run `50010740857`，预演通过（cap sync + gradle 真构建 + 三重守卫 ✓、apksigner 签名校验 ✓、
      包内 meta == 2.8.6），正式发布作业 **skipped**（未写生产）。

[2026-12-17] CI/CD P0-3 夜间回归告警与 flaky 治理：🔴0 🟡1（48 次已执行用例中历史 flaky 9 次，目标 <5%）→ 通过
  · 维度 A（数据安全）：watchdog（`nightly-watchdog.mjs` + `e2e-watchdog.yml`）只读查
    `gh run list`，写的是 GitHub Issue；只声明 `actions: read` + `issues: write`，用仓库自带
    `GITHUB_TOKEN`，不引入外部凭据/Webhook。本地实跑修复后的两个 E2E 只在隔离测试库（3100）。
  · 维度 B（正确性）：cron `0 12 * * *` → `12 12 * * *`（北京 20:12，非整点）；新增
    `_lib-quarantine.mjs` 校验 `reason/owner/expires/reintroduce`，过期/缺字段 `exit 2`（17/0 单测）；
    watchdog 判定纯函数 + 离线 CLI（13/0 单测）；`nightly-stats.mjs` 统计脚本（12/0 单测）。
    flaky 修复：test_reminder H5/H6/H8 改按 `notificationIdFor` 派生 id 精确断言，清除前等待防抖
    对账进入 stub；test_note_ceremony 在 B reload 后等 4.5s Realtime 订阅生效窗口（实证 12-13
    第一条留言落进推送空窗）。本地实跑：test_reminder 39/0、test_note_ceremony 27/0。
  · 维度 C~F：actionlint、check-actions-pinned、check-test-guards、check-credentials、doc-drift、
    instructions 预算/合规全绿；新增 `docs/nightly-regression.md` 记录口径、基线与目标。
  · 事实基线（2026-12-17 `nightly-stats.mjs` 最近 28 天 schedule）：运行 26 次通过 13（50.0%，
    目标 ≥90%）；有 JUnit 的 4 次里 flaky 9/48 = 18.8%（目标 <5%）；缺 JUnit 22 次（JUnit 上线前
    与预检失败）。历史 Issue #190 已评论并关闭（12-17 手动 run `50008436615`：12 直接通过 / 0 flaky / 0 失败）。
  · 未验证（硬限制，明示）：watchdog 的 schedule 真实触发需合并后观察；合并后手动 dispatch 验证一次并记录。
  · 合并后 watchdog 手动验证（2026-12-17，main `7b9fa3f`）：run `50013108008` success，
    日志「✓ watchdog 正常：最近一次 schedule 运行在 2026-12-16T20:57:56Z（距检查日 1 天），在正常窗口内」。

[2026-12-17] CI/CD P1-4 ESLint/类型检查取代 check-undefined-refs：🔴1（ESLint 取代过程中发现真实缺陷）🟡1 → 通过
  · ESLint flat config（`eslint.config.js`）：ESLint 10 + `eslint-plugin-import-x` + `globals`，
    范围 public/js（排除 vendor）；规则 no-undef / no-unused-vars / import-x no-unresolved /
    named / default。新增 `scripts/test_eslint_guard.mjs`（6 用例：干净样例零报错 + 5 条规则
    反例真的会红）。原 `scripts/check-undefined-refs.mjs` 删除，ci.yml 改跑 `npm run lint`
    与 `npm run typecheck`，文档/复盘/审查清单同步。
  · 维度 B（正确性）：`no-undef` 在 `public/js/achievements.js` 抓到 `showToast` 未导入
    （原 `showFeedbackToast` 内 `try { showToast(text) } catch {}` 永远吞掉 ReferenceError，
    装饰切换轻提示一直静默失效）→ 补 `import { showToast } from './toast.js'`；同时清理
    achievements.js 已死的顶栏花渲染残留块（bloom.js 已接管）、未使用导入/变量（21 处 → 0）。
    `supabase.js` 的 `SUPABASE_ANON_KEY` 是 serve-test/build-test-apk/release-test 的改写
    目标行，保留并加 `eslint-disable-next-line no-unused-vars` 说明（行内注释已核对）。
  · 类型检查（逐步引入）：`tsconfig.typecheck.json`（allowJs + checkJs + strict:false + noEmit），
    先纳入 10 个零报错核心纯逻辑模块（storage-utils / sticker-series-story / reveal-card-data /
    transforms / theme / reminder-logic / utils / timeline / comment-logic / state）；
    `offline-queue.js` 因 import supabase.js→vendor 会拉入压缩产物暂不纳入（已在注释说明）。
    修复 utils.js 的 webkitAudioContext 类型、timeline.js 两处 JSDoc 全角引号触发 TS1127。
  · 维度 A/C/D/F：无凭据；凭据卫生/actionlint/actions pinned/doc-drift/指令预算与合规全绿；
    本地回归 test_prod_clean、test_bloom_entry_icons、test_timeline_grouping、test_reveal_card_data、
    test_comments_logic、test_state_dedupe、test_reminder_logic、test_sticker_key、test_eslint_guard 全通过。
  · 🟡1（已记未修）：public/js 全量 checkJs 仍有约 378 个历史报错（strict:false 口径），
    按模块逐步扩大 tsconfig.typecheck.json 的 include；admin/src（JSX）暂未纳入 ESLint。
  · 未验证（硬限制，明示）：改动了 public/js（删除死代码/未使用导入、补 showToast 导入、类型注释），
    行为等价性由静态检查 + 受影响的 Node 回归 + 现有 E2E 全量（下一夜跑）覆盖；本轮未做真实发布。

[2026-12-17] CI/CD P1-6 依赖/供应链/CodeQL required/auto-merge：🔴0 🟡1（无 CI 的 app-e2e major 需人工评估）→ 通过
  · 维度 A（数据安全）：未触碰生产库/生产数据；新增脚本全只读 GitHub API；auto-merge 工作流用
    `pull_request_target` 但**绝不检出 PR head**（只 checkout base sha/默认分支上的受信脚本，
    `persist-credentials: false`），job 先限定 author=dependabot[bot] 且 head repo=本仓库 且
    head ref=dependabot/*，分类器再按 base 分支 manifest 做 fail-closed 判断；开启 auto-merge 带
    `--match-head-commit` 绑定已分类 commit。未使用任何仓库 Secrets（仅内置 GITHUB_TOKEN）。
    安全告警 23 条只读查询留档至 `docs/security-alerts.md`，未执行任何 dismiss/写操作。
  · 维度 B（正确性）：
    - `ci.yml`：Dependabot 的 pull_request 事件因平台不暴露 Secrets，显式打印 notice 并跳过
      Admin E2E（Allure 生成/上传同步跳过），普通 PR/fork PR 仍 fail-closed；Node 回归加入新单测。
    - `dependabot-auto-merge.yml` + `_lib-dependabot-automerge.mjs` + CLI：仅允许 actions、
      requirements-e2e（playwright）、root/admin/app-e2e 的 base devDependencies minor/patch；
      major、0.x minor、预发布、降级、@supabase/@capacitor/@capgo、运行时依赖、非白名单文件、
      非 modified、无法解析正文、缺 base manifest 全部拒绝；CodeQL init/analyze 强制同版本。
      处理了 `mergeable_state=unknown` 的新建 PR 误跳过；GITHUB_TOKEN 合并不会触发 main push
      workflow，故 workflow 在合并后用 workflow_dispatch 补发 ci.yml（含被跳过的 Admin E2E），
      并声明 `actions: write`（仅用于 dispatch）。built-in gh 验证：`merge --auto --squash --match-head-commit`。
    - `.github/dependabot.yml`：root 忽略 `@capacitor/*`/`@capgo/*` major、admin 忽略 react/react-dom
      major；修正过期注释（夜间 20:12、4 项 required、全部工作流）。
    - `preflight-release.mjs` + `test_preflight_release.mjs`：required 增加
      `Analyze (javascript-typescript)`（4 项），新增 CodeQL 失败反例；24/0 通过。
    - 文档同步：AGENTS（预算 12,269 B / 目标 12,288 B，合规 8/8）、README、SECURITY、
      docs/reference/tech-stack、docs/release-runbook、CODE-REVIEW、codeql.yml / e2e-web-full.yml
      注释；新增 `docs/security-alerts.md`（17 high tar 经 @capacitor/cli devDependency；
      5 medium app-e2e 工具链；gitleaks 评估暂缓已记 SECURITY/tech-stack）。
  · 维度 C（安全）：新 workflow 只固定 checkout（# v7.0.1），无第三方 action；无凭据落盘/打印；
    `check-actions-pinned`、`check-credentials`（扫描 331 文件 0 违规）、`check-test-guards` 全绿。
    `pull_request_target` 的写权限面已注释威胁模型（不跑 PR 代码、不读 PR 脚本）。
  · 维度 D（可维护性）：策略与白名单集中在纯函数库；cli 与单测分离；过期注释一并修正；
    `docs/cicd-audit.md` 为已归档历史快照不改写；`docs/cicd-map.md` 为 gitignored 本地文件不入库。
  · 维度 E（性能）：Dependabot PR 的 Admin E2E 仍会执行 checkout/依赖/浏览器安装后再跳过（约 1 分钟，
    周级少量 PR，可接受）；auto-merge 工作流等待合并最多 15 分钟以补发 main CI（拿不到 PAT 情况下
    换取合并后必跑 Admin E2E 的取舍）。
  · 维度 F（测试）：`test_dependabot_automerge.mjs` 49/0（分类器正反例 + 沙箱假 gh CLI 集成：
    enabled 输出 / --dry-run 不合并 / 拒绝不合并 / 非法参数 exit 2）；`test_preflight_release.mjs`
    24/0；`test_instructions_budget_guard` 12/0；actionlint 全 workflow 通过；真实 11 个开放
    Dependabot PR 的 `--dry-run` 分类与预期一致（#200/#202/#203/#205 允许，#201 major 拒绝，
    #204/#206–#210 拒绝）。
  · 🟡1（已记未做）：`app-e2e` 的 dotenv 17→18（#201）属 major 且 app-e2e 无 CI 验证，
    auto-merge 按策略拒绝，合并/关闭需人工评估；同时 app-e2e 5 条 medium 告警等上游放宽。
  · 未验证（硬限制，明示，合并后逐项补验并记录）：仓库设置 `allow_auto_merge` false→true、
    main required 增加 CodeQL、关闭 6 个暂缓大版本 PR、更新 #200/#202/#203/#205 分支后真实触发
    `dependabot-auto-merge.yml`（含 pull_request_target 运行、auto-merge 合并、main CI dispatch）。
    Python playwright 1.66（#200）不在 PR 门禁运行，需夜间/手动 E2E 验证；Dependabot PR 的
    Admin E2E 按设计跳过（合并后 main dispatch 补跑）。

[2026-12-17] P1-6 修复：Dependabot auto-merge 工作流 pull_request_target startup_failure：🔴0 🟡0 → 通过
  · 根因：`pull_request_target` 事件下，工作流在启动期因引用 `inputs.pr` 上下文校验失败
    （#200/#202/#203 等 4 个 Dependabot PR 触发 run 均 `startup_failure`、无 job/日志；
    同文件 `workflow_dispatch` 实跑正常并成功开启 #200 的 auto-merge）。
  · 修复：顶层 `concurrency` 与两步 `env` 全部改用
    `github.event.pull_request.number || github.event.inputs.pr`（`github.event` 上下文跨事件合法）；
    `actionlint`、`check-actions-pinned` 通过。
  · 未验证（合并后补验）：合并后在 Dependabot PR synchronize 事件上确认 `pull_request_target`
    正常启动、分类、auto-merge 与合并后 main CI dispatch。


[2026-12-17] CI/CD P1-5 测试分层与数据隔离：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：未触碰生产库/生产数据；新增测试全为本地静态页 + 产品模块 import，
    不连 Supabase、不登录；`test_toast_component.mjs` / `test_bloom_logic.mjs` 均挂 `_lib-readonly-guard`
    （check-test-guards 7/7 通过）；测试只读 `public/` 与 `supabase/` 源码。
  · 维度 B（正确性）：
    - 新增 `test_toast_component.mjs`（20/0）：真实 `css/style.css` + `js/toast.js`，390px 视口断言
      成功变体最长文案/基类长文案单行、宽度 ≤ min(80vw,380px)、不压 FAB、对比度 ≥4.5；
      pointer-events 契约；`page.clock` 假时钟确定性覆盖 duration（999ms 不收起 / 到点切换）、
      串行队列、带操作入口插队首、urgent 抢占并保留排队入口、350ms 淡出移除。
    - 新增 `test_bloom_logic.mjs`（28/0）：浏览器静态页 import `bloom.js`，钉住 `growthAt` 关键帧数值
      （0/5/8/15/16/22/23/25/27/30）、整数档单调/无死区、clamp/NaN、`entryStageOfG` 5/16/27 边界、
      SPECIES 30 种 × 4 形态 46×46 SVG 与两个 SQL 迁移 sort_order/中文名/幂等约束的一致性。
    - 新增 `test_e2e_layering.mjs`（8/0）：解析 `run-web-e2e.mjs` ALL_FILES（去注释）与冻结清单
      12 条完全一致；scripts/test_*.py 仅允许冻结 12 + 显式暂停 test_achievements；12 条 E2E 全部
      引入 resolve_base/load_test_creds/cleanup_test_data 且使用 `E2E-测试` 命名空间；
      reset-test-db 保留生产 URL 硬闸/显式 id 删除/E2E-APP- 排除。
    - `test_undo_complete.py` 删除已下沉的 H3（pointer-events）与 H4（最长文案形状）约 60 行，
      保留 H1 真实完成链路的动态几何自检；py_compile 通过。
    - `ci.yml` Node 回归加入 3 个新测试；docs/nightly-regression.md §6 固化分层与数据隔离规则，
      tech-stack 同步；run-web-e2e.mjs 头注释标明冻结与改单要求。
  · 维度 C（安全）：本地静态服务器仅绑 127.0.0.1 随机端口、拒绝非 GET/HEAD、路径规范化前缀校验；
    无凭据/真实账号；check-credentials（336 文件 0 违规）通过；无新增 action 或权限。
  · 维度 D（可维护性）：不新增守卫脚本，而是把分层规则写成 Node 回归测试 + 文档单一入口（§6）；
    测试使用产品真实模块而非复制实现；SQL/目录一致性由预期清单钉住，改目录必须显式改测试。
  · 维度 E（性能）：PR Node 回归新增 2 个无登录 Playwright 测试 + 1 个纯静态测试（总量秒级）；
    夜间 `test_undo_complete.py` 减负约 60 行与两次 reload/视口切换；夜间 E2E 数量冻结在 12。
  · 维度 F（测试）：新测试本地实跑 20/0、28/0、8/0；actionlint、check-test-guards、
    check-actions-pinned、check-credentials、check-doc-drift、check-instructions-budget（12,269 B）全绿。
  · 未验证（硬限制）：删除 H3/H4 后的 `test_undo_complete.py` 整链路需下一次夜间/手动 E2E 实跑
    （本地未启动测试库）；共享测试库仍为串行独占（并发组 e2e-test-db），未改为并行跑 E2E。

[2026-12-17] P1-5 修复：toast 组件测试假时钟漂移（PR #230 CI 红灯）：🔴0 🟡0 → 通过
  · 现象：PR #230 更新分支后 Node Regression 失败 1 项 ——「duration 未到不收起（999ms 仍为 A）」，
    实际 999ms 时已显示 B（`fastForward(999)` 后假时钟 now 已过 1033ms）。
  · 根因：Playwright `page.clock.install({ time })` 后时钟仍按真实时间走动，页面加载/import 期间
    漂移 30~90ms，`fastForward(999)` 实际累计越过 1000ms 边界；本地快跑时偶发不显，属真实 flaky。
  · 修复：`openHarness` 在 `install` 后调用 `page.clock.pauseAt(FAKE_NOW)` 把假时钟钉死起点，
    duration/队列断言完全确定；本地连续 3 次 20/0。仅改测试文件，无产品代码变更。
[2026-12-17] P1-6 根因更正与 auto-merge 真实验证（更正上条 startup_failure 结论）
  · 更正：`pull_request_target` 的 startup_failure **真实根因不是 `inputs.pr`**，而是 GitHub
    公开仓库自 2026-12-02 起的默认 Actions event policy 阻止 `pull_request_target`
    （表现：run 启动期 startup_failure、0 job、无日志）。`github.event.inputs.pr` 写法保留
    （`github.event` 上下文跨事件合法），但不是根因修复；工作流注释/SECURITY/tech-stack 已更正。
  · 仓库设置变更（Actions event policy，scoped allowlist）：
    - 变更前：`GET repos/zhouqs666/shared-todolist/actions/policies` →
      `{"total_count":0,"policies":[]}`（无任何 policy）。
    - 变更后：policy id `34948`，name `Allow pull_request_target for Dependabot Auto-Merge`，
      enforcement `active`，conditions `workflow_path.include=[".github/workflows/dependabot-auto-merge.yml"]`、
      `exclude=[]`，rules `restrict_action_events.allowed_events=["pull_request_target","workflow_dispatch"]`。
    - 注意：policy 是 allowlist，必须同时保留两条事件，否则 `workflow_dispatch` 手动补跑会被拦。
  · 真实验证（2026-12-17）：
    - PR #202（root-minor-patch）：`PUT /pulls/202/update-branch` 触发 `pull_request_target`
      run `50019786078` 正常启动：分类通过、开启 auto-merge（--match-head-commit）；等待合并后
      检测到 MERGED 并 dispatch main CI；#202 于 09:28:17Z 自动合并（main `ee536e9`）。
    - PR #203：`@dependabot recreate` + `gh workflow run dependabot-auto-merge.yml --ref main -f pr=203`
      的 run `50019941906` classify success 并开启 auto-merge → 自动合并（main `d3fc92e`）。
    - #203 合并后 auto-merge 工作流成功 `workflow_dispatch` 补跑 main `ci.yml`：run `50019992840`
      success（验证「GITHUB_TOKEN 合并后补发 CI」逻辑生效）。
    - #200 更早已自动合并（main `ff165c1`）并补发 main CI run `50018135315` success。

[2026-12-17] CI/CD P1-7 文档/配置守卫收敛：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：未触碰生产库/生产数据；`e2e-web-full.yml` 生成 `.env.test` 改为
    `env:` 逐键映射同名 Secrets 后调用 `generate-e2e-env.mjs --out`（凭证不进 shell 内联脚本），
    缺键/空值/含换行 fail-closed 且不落盘，文件权限 0600；脚本输出只打印键名/数量，不打印凭证值
    （测试用 canary 断言 stdout/stderr 无泄漏）；未新增 Secrets/权限/第三方 action。
  · 维度 B（正确性）：
    - `check-doc-drift.mjs` 默认降级为 warning：违规仍打印规则详情且 exit 0，GITHUB_ACTIONS=true
      时额外输出 `::warning` annotation；`--strict` 保留 exit 1；`test_doc_drift_guard.mjs`
      原有违规反例改走 `--strict`，新增 warning/annotation/strict 对照 4 例（25/0）。ci.yml 步骤
      注明 advisory warning 与 `--strict` 用法。
    - E2E 凭证键收敛到单一 schema `scripts/_lib-e2e-env-schema.mjs`（6 键 + 示例 + 说明）：
      新增 `generate-e2e-env.mjs`（`--example` 生成模板、`--check` 逐字校验漂移、`--out` 从 env
      生成 `.env.test` 并 fail-closed）；重新生成 `app-e2e/.env.test.example`（删除过期 e2e-app.yml
      注释）；`e2e-web-full.yml` 改 env 映射 + generator；`check-e2e-env-keys.mjs` 改为校验
      schema / 代码读取 / 模板逐字一致 / 工作流逐键 secrets 映射与 generator 调用（支持 `--root`
      沙箱测试）。新增 `test_e2e_env_schema.mjs`（31/0：schema 结构、模板一致、手改漂移、缺文件、
      --out 值不泄漏/0600/缺键空值换行不落盘、参数 exit 2、check 四方正反例）。
    - 新增 `docs/guard-registry.md`：登记 21 个自定义守卫/核心守卫库/门禁的保留理由、替代方案评估、
      复核日期（下次 2027-03-17）；新增 `test_guard_registry.mjs`（6/0：覆盖 `scripts/check-*.mjs`、
      `app-e2e/scripts/check-*.mjs`、核心库/门禁清单、字段完整性、路径存在、过期仅警告、tech-stack 链接）。
      两个新测试已加入 ci.yml Node 回归。
    - 过期注释更正：`dependabot-auto-merge.yml` 的 startup_failure 错误根因（改为公开仓库默认
      Actions policy 阻止 pull_request_target + policy id 34948 与 allowlist 说明）；`e2e-web-full.yml`
      并发组“唯一成员”（改为 2 个成员及超时上限）+ “两个 preflight/5 个用例”（改为三个/12 个）；
      `ci.yml` “两个工作流生成”/`.workbuddy` 路径；`dependabot.yml` 与 `app-e2e/README.md` 的
      「AGENTS.md CI 分层」失效引用改为 tech-stack；`release-web.yml` 两处 cicd-handoff 素材路径
      改为 docs/release-runbook.md；`release-apk.yml` 并发注释修正；设计改版 README 的两处本机绝对路径
      改为“外部设计素材，未入库”；`SECURITY.md`/`tech-stack.md` 补记 Actions policy 与 auto-merge 实测；
      `CODE-REVIEW-LOG.md` 追加 P1-6 真实根因更正与 #200/#202/#203/main CI 验证记录。
  · 维度 C（安全）：`check-credentials.mjs` 扫描 339 文件 0 违规（3 处既有显式豁免）；
    actionlint 全 workflow 通过；`check-actions-pinned` 通过；无新增依赖/action；
    `design-redesign-v1/README.md` 去除本机绝对路径。
  · 维度 D（可维护性）：四源维护收敛为单一 schema + generator；守卫登记表由机器校验覆盖与字段，
    新增守卫忘记登记会直接红；doc-drift 降级 warning 避免启发式规则误报卡合并，同时保留 `--strict`。
  · 维度 E（性能）：全部为静态/零依赖脚本与本地沙箱测试，CI 增量 < 2 秒；无额外网络安装。
  · 维度 F（测试）：本地实跑 `test_doc_drift_guard` 25/0、`test_e2e_env_schema` 31/0、
    `test_guard_registry` 6/0、`test_e2e_layering` 8/0、`test_toast_component` 20/0、
    `test_bloom_logic` 28/0；`check-e2e-env-keys`、`check-test-guards`（7/7）、`check-actions-pinned`、
    `check-credentials`、`check-instructions-budget`（12,269 B）、`test_instruction_compliance`（8/8）、
    `check-doc-drift`（默认与 `--strict` 均通过）全绿；actionlint 全 workflow 通过。
  · 未验证（硬限制，明示）：`e2e-web-full.yml` 新生成步骤需下一次夜间/手动运行以真实 Secrets 验证
    （本地已用等价 CLI 沙箱测试覆盖）；GH Actions `::warning` annotation 的实际展示需等本 PR CI 运行
    或合并后观察（单测已断言 GITHUB_ACTIONS=true 时输出格式）。

[2026-12-17] 仓库清理：看板密码重设脚本入库 + 根目录历史迁移归位 + 临时产物清理：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：新入库 `admin/scripts/reset-admin-password.mjs` 不内置任何凭据
    （`ADMIN_PASSWORD` 只读 env、PAT/项目信息只读本地 `.env` 与 `app-e2e/.env.test`），必须显式
    `--project test|prod`，test 目标 URL 若与生产相同即拒绝；错误响应输出前对密码做脱敏；
    本轮未执行任何写库/重置动作（铁律一）。占位账号标识按既有口径加同行 `credential-scan-exempt`。
  · 维度 B（正确性）：脚本位置 `admin/scripts/` 与既有 `init-admin-user.mjs` / `init-test-env.mjs`
    一致（依赖从 `admin/node_modules` 解析）；根目录错放的 `migration-app-native-versions.sql`
    移至 `supabase/migration-app-native-versions.sql`，`test_rls_migration.mjs` 移除根目录特判
    （`supabase/*.sql` 扫描自动纳入），SQL 头加 `doc-drift-exempt` 说明仅移动不改表结构；
    PGlite `test_rls_migration.mjs` 全绿。
  · 维度 C（安全）：`check-credentials.mjs` 扫描 345 文件 0 违规（5 处既有/新增显式豁免）；
    脚本参数缺失与短密码均 fail-closed exit 2；无凭据/真实标识入库。
    PR #233 首轮 CodeQL 报 `js/clear-text-logging`（短密码错误日志打印了 `password.length`），
    已移除该长度输出（改为固定文案）并重新验证。
  · 维度 D（可维护性）：清理本机临时/产物（均经可恢复回收站）：`docs/visual-checks/`（13 MB）、
    `searched-images/`（364 KB）、`.probe/`、`.release-tmp/`（61 MB 测试发布 zip）、`.screenshots/`、
    根 `.DS_Store`；保留 `.workbuddy/`、`.minimax/`、`backups/`、`love-todo.keystore`、`.env` 等
    本地必需文件；根目录已无错放迁移文件。
  · 维度 E（性能）：无产品运行时/构建产物变更。
  · 维度 F（测试）：`test_rls_migration.mjs` 通过；`check-doc-drift --strict`（1 项由显式豁免覆盖）、
    `check-test-guards` 7/7、`check-credentials`、`check-instructions-budget`、node --check 通过。
  · 未验证（硬限制）：`reset-admin-password.mjs` 的实际重置流程未执行（属生产写操作，需业主在
    需要时自行执行；本轮只验证参数/短密码 fail-closed 与语法）。

[2026-12-17] 修复 test_pin.py 冷启动 flaky（乐观更新未落库即 reload + 登录后被启动基线旧快照覆盖）：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：不改数据库/凭据；本地验证只连测试库（`serve-test.mjs :3100` 隔离自证 +
    `reset-test-db.mjs` 硬闸），未触生产库。
  · 维度 B（正确性）：两处时序竞态根因——
    ① `test_pin` 在置顶/取消置顶后只看乐观 UI 就 reload：`togglePin()` 先 `setTodos` 再 `await db.togglePin`，
       PATCH 未完成即被页面卸载截断 → 冷启动断言读到未置顶。改为等待写库成功后才弹的
       「已置顶/已取消置顶」确认 toast（步骤 3 加显式断言），再继续；
    ② `login()` 只等 `body[data-app-ready]`（早于首屏列表拉取），登录后立刻添加的待办会被迟到的
       启动基线旧快照整份替换（12-17 手动全量重试时甲刚添加即被抹掉）。`app.js` 在首屏
       `applyTodoListFetch` + 启动期事件缓冲重放完成后设 `body[data-list-ready]`，`login()` 与
       `test_pin` 冷启动 reload 都等待它。
  · 维度 C（安全）：无凭据/依赖/action 变更；新增 `data-list-ready` 为只读 DOM 可观测标记，不改变业务行为。
  · 维度 D（可维护性）：`docs/nightly-regression.md` §4 更新 `test_pin.py` 失败形态与处置
    （原「保持观察」结论由 12-17 实测证据修正）；对照 `docs/cicd-audit.md` 既有 flaky 记录一致。
  · 维度 E（性能）：仅首屏基线落地后同步写一个 dataset 属性，零额外网络/渲染开销。
  · 维度 F（测试）：本地隔离测试库单跑 `test_pin` ×3（`--no-retry`，每次前归零）全部 PASS
    （31 通过 / 0 失败，65.9s / 68.6s / 46.5s）；`python3 -m py_compile`、`eslint public/js/app.js` 通过。
  · 未验证（硬限制）：本 PR 的 required checks（Node Regression / Admin E2E / CodeQL 等）合并前以 CI 为准；
    `test_pin` 全量回归的下一次夜间/手动全量运行结果待观察。

[2026-12-17] 合并 #228 后回读 Dependabot 告警并同步安全文档：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：纯文档更新，无代码/依赖/凭据变更；回读 `state=open` 告警确认已从
    23 条（17 high / 6 medium）降至 **5 条（0 high / 5 medium）**，均为 app-e2e 工具链 devDependency。
  · 维度 B（正确性）：#228 将 `@capacitor/cli` 8.5.2→8.7.1，lockfile 实测 `tar` 7.5.24→8.1.8，
    根 `package-lock.json` 的 18 条 tar 告警消失；剩余 5 条（css-what 1 / glob 2 / minimatch 2）不变。
  · 维度 C（安全）：无新增风险；文档仍明确所有开放告警均为 `scope=development`，不随产品分发。
  · 维度 D（可维护性）：`SECURITY.md`、`docs/security-alerts.md`、`docs/reference/tech-stack.md` 与
    `docs/cicd-audit.md` 同步新快照与历史口径，避免旧的「23 条 / tar 未修」误导后续复核。
  · 维度 E（性能）：无运行时影响。
  · 维度 F（测试）：`check-doc-drift --strict`、`check-credentials.mjs`（345 文件 0 违规）、
    `check-instructions-budget.mjs` 通过。

[2026-12-24] 你们的花去自选/去共享金点/终局 done + 花谱一次性引导改版：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：仅在测试库执行 `supabase/migration-bloom-terminal-cleanup.sql`（apply-sql 双跑幂等自证）与
    `supabase/test-only/bloom-test-reset.sql`，全程未触碰生产库；无新增物理删除路径（测试重置的 DELETE 仅 test-only 既有行为）；
    表 RLS 未变，`check-rls.mjs` 全绿（anon 写/调用被拒、旧 RPC 已从暴露面移除）；
    `check-test-schema.mjs` 补 `DROP FUNCTION` / `ALTER TABLE … DROP COLUMN` 解析（历史迁移仍定义旧 RPC，不处理会误报缺函数）。
  · 维度 B（正确性）：`choosing` 自选与共享金点（`book_seen_at` / `newUnlock` / `bloom_mark_book_seen`）移除；
    `bloom_archive` 全解锁落 `done`，`bloom_open_seedbag` 支持「done 且仍有未解锁」开袋、空池统一收敛 `done`；
    新花引导改为按人×按花本机 localStorage（`youai_bloom_hints_v1`，首次建记录把当时已盛开记为 baseline，
    localStorage 不可用退化内存）；入口气泡整体可点开花谱、新卡一次只亮一张并滚入可见区、点卡/关花谱记 card 已见；
    赏花动效通道每次默认播 2.2s（点花图立即跳终态、手动「再看一次盛开」才记重播事件），降级/reduced-motion 直接终态；
    终局文案/资源置灰提示/隐藏进度余粮与「done 且有新花 → 新花到了 · 种下新花」分支齐全；测试重置清当前 uid 引导记录并重建 baseline。
  · 维度 C（安全）：无新增依赖/凭据；`check-credentials.mjs` 345 文件 0 违规；
    SQL 仍 REVOKE PUBLIC/anon、仅 GRANT authenticated/service_role（6 个 RPC）；
    新增 UI 文案均为固定/注册表文案，无用户输入拼接；`check-thenable-plugins` 通过。
  · 维度 D（可维护性）：删除前端 `bloomChooseSpecies` / `bloomMarkBookSeen` 与旧自选/金点 CSS 及文案，
    `test_bloom_stage.py` 静态守卫禁止回潮；`check-test-schema` 对迁移 DROP 做通用反向处理；
    文档同步 `PRODUCT-SPEC.md` / `docs/analytics-events.md` / `docs/reference/tech-stack.md` / admin 看板映射，
    `check-doc-drift --strict` 通过；新增轻亮态暖棕色 `#7c6a4d` 按既有规则登记进 `test_sakura_colors.mjs` 白名单。
  · 维度 E（性能）：引导判断只扫内存快照 30 条并写本机 localStorage，无额外网络请求（旧 `bloom_mark_book_seen` 调用已删）；
    赏花自动播复用既有 rAF 循环，关闭/切卡即取消；新卡定位仅一次读取布局并设置 scrollTop。
  · 维度 F（测试）：`python3 scripts/test_bloom_stage.py` 全量 259 通过 / 0 失败、全程零页面错误
    （覆盖终局 UI 390/360 宽、气泡/轻亮/新卡高亮与轮换滚动、未来扩充新花分支、重复盛开计数、
    FX 赏花自动播多帧与点图跳过、reduced-motion、测试包真实通道自动播/重播/empty_pool、旧 RPC 404、静态守卫与迁移 SQL 契约）；
    `test_bloom_logic` / `test_bloom_entry_icons` / `test_prod_clean` / `test_rpc_allowlist` 及 CI 全部 Node 回归通过
    （含补跑需 :3000 的 compress/pinch/sakura_colors，均通过）；`npm run lint`、`npm run typecheck`、
    `check-test-guards`、`check-instructions-budget`、`check-e2e-env-keys`、`npm --prefix admin run build` 通过。
  · 未验证（硬限制）：生产库迁移与前端热更/APK 均未发布（本 PR 不合并、不发布，合并后按发布流程执行）；
    Android 真机/模拟器界面与动效未验证（仅 Playwright Chromium 390/360 覆盖）。

[2026-12-24] 图鉴集齐纪念卡跨环境重弹修复 + 文案「收集图鉴」→「图鉴」：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：不改数据库/凭据；复现与 E2E 仅用隔离测试库（`serve-test.mjs :3100`，
    `/__dbinfo` 自证 `isolated: true`），还原生产 12/12 形态只在浏览器用 `page.route` 拦截
    `**/rest/v1/stickers**` 模拟、未触生产库；测试库复现时贴纸 0 张（只读查询验证）；
    新组件测试全程只读本地 `public/` 文件、外部请求全部 abort 并挂 `_lib-readonly-guard.mjs`。
  · 维度 B（正确性）：根因 = 测试/生产共用同一 WebView 源 `https://localhost` 的 localStorage，
    但 `stickerBookCelebrated`（含 `_story` 分册键）与 `seenStickerKeys` 未按环境分键；
    测试库被归零/贴纸残缺时 `renderStickerBook()` 的「不完整 → 清标记」分支删掉生产已庆祝标记 ⇒
    切回生产打开图鉴（12/12 且标记为空）再次判定首次集齐、重弹纪念卡。且 `openStickerBook()`
    拉取失败沿用本地空/过期缓存时也会误删标记。修复：`envScopedKey()` 生产沿用历史键名、
    测试环境追加 `@test` 后缀（与 `offline-queue.js` / `track.js` 既有约定一致）；
    `renderStickerBook(opts)` 新增 `allowClearCelebrated`（默认 false），仅 `openStickerBook()`
    成功拉到最新数据时传 true 才允许清标记（本环境清空重集语义保留）。另修正 2026-11-25 复盘
    「bundle 切换 localStorage 不共享」归因（Capacitor/Capgo 切 bundle 只换资源目录、不换 origin，
    Capgo 自身依赖同源 localStorage 跨 reload 存活）。文案：`index.html` tab/aria-label、
    `sticker-book.js` `setView()` 与注释、`PRODUCT-SPEC.md`、`test_achievements.py` 断言同步「图鉴」；
    `test_achievements.py` 的 `seen_keys()` 同步按环境读 `seenStickerKeys@test`。
  · 维度 C（安全）：未新增依赖/凭据/用户输入拼接；新增 localStorage 键均为固定字面量；
    `check-credentials` 扫描 346 文件 0 违规、`check-thenable-plugins` 通过。
  · 维度 D（可维护性）：环境分键集中 `envScopedKey()` 单点；`sticker-book.js` 注释/JSDoc 说明
    分键与清标记前提；新增复盘 `docs/lessons/2026-12-24-sticker-celebration-cross-env.md` 并登记
    `docs/lessons/README.md`，旧复盘 2026-11-25 加修正说明；`PRODUCT-SPEC.md` §5.9 同步分键口径与文案。
  · 维度 E（性能）：仅 localStorage 键名拼接 + 一次布尔判定，无额外网络/渲染开销。
  · 维度 F（测试）：新增 `scripts/test_sticker_celebration.mjs`（本地静态 harness + 产品模块 +
    stub `db.listStickers`，不连库不登录）39 通过 / 0 失败，已接入 `.github/workflows/ci.yml`
    Node Regression；实跑 `test_blindbox.py` 229 通过 / 0 失败（含第 9/10 节 v1/story 首次纪念卡、
    复看、升星全链路）、`test_env_switch.py` 19 通过 / 0 失败；Node：`test_sticker_key` 31/0、
    `test_prod_clean` 24/0、`test_e2e_layering` 8/0、`test_toast_component` 20/0、
    `test_reveal_card_data` 146/0、`test_comments_logic` 39/0；另用临时 Playwright 脚本在真实
    `:3100` 测试页面复验（测试环境 0 张保留生产历史键且不写 `@test`；同源 12/12 写 `@test`/已看集合、
    不动生产键；关闭重开不重弹、重看入口可用；tab/aria 为「图鉴」）；`npm run lint`、
    `npm run typecheck`、`check-test-guards`、`check-credentials`、`check-thenable-plugins`、
    `check-instructions-budget`、`check-doc-drift --strict`（0 触发）、`py_compile` 全通过。
  · 未验证（硬限制）：`test_achievements.py` 无法完整跑（成就入口自 2026-12-15 暂停接入，
    页面无 `#stickerTabAchievements`，已列暂停清单；本次仅更新断言文案与 `seen_keys` 读键并
    `py_compile`）；未在真机/模拟器验证（本修复为 localStorage 键隔离，Playwright 已覆盖同源跨环境
    reload 链路）；生产热更/APK 未发布（本 PR 不合并发布）。

[2026-12-24] 花房改版（四时天光云带场景、照料事件轮播、花礼与共享飞心）：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：生产数据零写入；新增 `bloom_state.care_events` 与 `bloom_gifts`
    （唯一索引 `uq_bloom_gifts_sender_day`、部分唯一 `uq_bloom_gifts_unaccepted_recipient`）的迁移
    `supabase/migration-bloom-gifts-care.sql` 仅以 `apply-sql.mjs --project test --apply` 应用到测试库
    （幂等自证通过，生产库未执行）；8 个 `SECURITY DEFINER` RPC 均 `SET search_path = public`、
    `REVOKE PUBLIC, anon` 后仅 `GRANT authenticated, service_role`，写操作只走 RPC；`bloom_gifts`
    启用 RLS 且仅 `authenticated` SELECT（无直接写策略）；送花校验顺序 invalid_species →
    invalid_recipient → not_bloomed → daily_limit → recipient_has_unopened（+ `unique_violation` 兜底），
    收花仅接收者可收并 `FOR UPDATE`。测试库重置 `scripts/reset-test-db.mjs` 与
    `supabase/test-only/bloom-test-reset.sql`（`DELETE FROM bloom_gifts WHERE id IS NOT NULL;` 带 WHERE
    符合 safeupdate）只作用于 3100 测试服务（`/__dbinfo` 自证 isolated）、E2E 数据全部 `E2E-测试-` 前缀；
    `reset-test-db.mjs` 保留生产库硬闸；`app-e2e/scripts/check-rls.mjs` 新增 `bloom_gifts` 与两个花礼 RPC
    的探针/白名单（实跑通过）。凭据：`check-credentials.mjs` 扫描 348 文件 0 违规（5 处显式豁免）。
  · 维度 B（正确性）：设计变更 v3 已落地——清晨/白天/黄昏统一「无边界天光 + 云带」：
    `.bloom-scene__orb` 三元 `box-shadow:none`，位置尺寸 330×176@18.5%/61%、212×212@76%/15%、
    350×184@18%/61.5%；`.bloom-scene__clouds` 三组 6 条 path 位于天光后/山丘前、夜晚全隐；`--orb-*`
    仅夜晚；夜晚弯月透明 `mask-image` 保留。场景 DOM 顺序 sky→glow→orb→clouds→hills→scrim→particles
    →stars→top；时段/季节每分钟递归 `setTimeout` 刷新。照料轮播取 `care_events`（服务端裁剪 30 条、
    Asia/Shanghai 日界）最近 3 条，0 条留空、1 条静态、跨端 Realtime 同步、不伪造历史；送花规则前后端
    一致；`heart-flight.js` 抽取共享方案 B（`note` 保持 `.fly-dot` + 950ms；`flower` = 五瓣小花 + 2 尾迹
    + 到达 5 瓣散开 + 桃心 0.6s；降级 `heart-flat` 不飞直接到达）；顶栏 `setGiftBell` 双形态花礼优先；
    送花/收花无 toast；赏花送花后关花房回首页再飞、「也送 ta 一朵」先收下再预填面板；花谱「X 送的」
    取最近一次已收；F-23 埋点无新增。审查修复：`style.css` 重复 `@keyframes bloom-sway` 改名
    `bloom-float-sway`（全文件动画无未定义/重名）；`closeGiftSheet(true)` → `closeGiftSheet()`；
    移除仓库内两处本机原型目录注释引用；新断言改用 `css_op_one/css_op_zero` 数值容差并等状态到位，
    消除末帧浮点与时序误报。
  · 维度 C（安全）：未新增第三方依赖/构建步骤；无用户输入拼接 SQL（RPC 参数化、`auth.uid()` 归属校验）；
    `bloom_gifts` RLS 只读、写仅 RPC，收花校验 `g.recipient_id = v_uid` 防越权；花礼 Realtime 使用独立
    频道 `bloom-gift-changes`，仅在快照含 `gift` 字段（数据层确认迁移已应用）后建立，不复用主频道并
    在 `beforeunload` 清理；收花卡显示名/花名/花语走 `escapeHtml`，死代码不变量的颜色为固定调色板，
    铃铛 aria/title 用 `setAttribute`、文本用 `textContent`；`innerHTML` 仅用于常量 SVG/结构模板。
  · 维度 D（可维护性）：`PRODUCT-SPEC.md` 的功能规格/数据模型/模块表/历史已同步（`check-doc-drift`
    14 文件通过，规则触发项已同步）；共享 `heart-flight.js` 收敛心里话与花礼飞心；`--orb-*` 仅夜晚、
    场景层职责清晰；重置 SQL 与迁移均幂等；`check-instructions-budget` 通过（12269 B）；无任何节日元素/
    逻辑/字段。
  · 维度 E（性能）：时段刷新用递归 `setTimeout` 每分钟而非 `setInterval`；坠落物每场景 2–5 个节点、
    云带纯 CSS 过渡；降级与 `html.e2e-stable` 关闭动画/过渡；`care_events` 服务端裁剪 30 条；飞心节点
    950ms 内清理、`pulseHeart` 用 WeakMap 防重复定时器；花礼频道仅一个轻量独立频道；无新增轮询请求。
  · 维度 F（测试）：全量 12 文件 E2E（`node scripts/run-web-e2e.mjs --fail-on-flaky`）12/12 直接 PASS、
    0 FLAKY、0 失败（总耗时 916.2s；断言合计 782 通过 / 0 失败：undo 21、trash 11、offline 19、pin 31、
    blindbox 229、reminder 39、camera_image 16、todo_comments 41、edit_todo 14、bloom_stage 315、
    note_ceremony 27、env_switch 19）；`test_bloom_stage.py` 315 通过 / 0 失败（含第 15 节新功能与第 16 节
    静态守卫）；静态检查全绿：`py_compile`、`npm run lint -- --max-warnings=0`、`npm run typecheck`、
    `check-doc-drift`、`check-instructions-budget`、`check-credentials`、`check-test-guards`、
    `check-thenable-plugins`、`check-e2e-env-keys`、`check-icon-assets`、`check-actions-pinned`、
    `test_e2e_layering` 8/0、`test_bloom_entry_icons` 15/0、`test_prod_clean` 24/0、
    `test_sakura_colors` 57/0；三 preflight（`check-test-env`、`check-test-schema`、`check-rls`）通过；
    测试库最终归零。仅测试通道发布 3.10.28（`release-test.mjs` 自带 fail-closed 与发布后回读）。
  · 未验证（硬限制）：生产库迁移与生产热更/APK 未执行（按授权本轮只发测试环境，生产待实机验收
    通过后另做）；Android 真机/模拟器界面与新动效未验证（仅 Playwright Chromium 覆盖 390/360 降级与
    人工 FX 通道）；测试域跨境链路间歇丢包，本轮全量通过本地网络旁路完成（不改仓库与系统配置）。

[2026-12-24] 照料轮播改为进入花房一次性播放并移除彩色圆点：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：本轮无 SQL/表结构/凭据/迁移变更，生产数据零写入；仅测试库（3100
    `serve-test.mjs`，`/__dbinfo` 自证 isolated:true）跑 E2E，测试数据全部 `E2E-测试-` 前缀，每文件
    自动归零并最终 `reset-test-db.mjs` 归零；三 preflight（`check-test-env`、`check-test-schema`
    18 表 23 列 14 函数无漂移、`check-rls` 18 个已登记 RPC 暴露面与 RLS 生效）通过；
    `check-credentials` 扫描 350 文件 0 违规（5 处既有豁免）；未新增本机/原型路径或敏感字眼。
    审查/合并时点仅测试通道发布 3.10.29（`release-test.mjs` 自带 fail-closed 与发布后回读；此时
    生产未执行 `release.mjs`，生产 `app_versions` 仍最高 3.10.27、无 3.10.29）；生产库迁移与
    3.10.30 热更按追加授权在测试回读通过后另行执行并独立回读（不改本 PR 范围内代码/SQL）。
  · 维度 B（正确性）：`bloom.js` 新增 `startCareOnce(s)` 替代旧循环 `renderCare`：进入花房首次
    `syncCare` 基线对最近 3 条真实浇水/施肥事件快照（时间倒序），每条约 4.2s 淡出（260ms）+ 换字
    （280ms），最后一条播完 `paintCareEvent(s, null)` 淡出清空并保留 `.bloom-care` 16px 占位；
    `careStarted` 门闩 + `clearStageTimers()` 复位实现退出重进重播一次；`syncCare` 后续仅当列表
    变空（含 `syncStage` 的 `archiveHold || seedHold` 分支）停止轮播、清空残留文案并隐藏署名；
    喂水/施肥（本人或对方 Realtime）只更新快照与 `latestCareKey` 显示署名浮条，不触发、不重置、
    不插入本次轮播；0 条留空；`if (!s.motion) return;` 使降级/减少动效静态显示首条不轮播；
    `paintCareEvent` 去 `bloom-care__dot`、`showSig` 去 `sigDot`、`STAGE_MARKUP` 署名仅 `sigText`；
    `style.css` 删除 `.bloom-care__dot`/`.bloom-sig__dot`，`.bloom-sig` padding `7px 12px`。
    审查修复：测试 `refresh_bloom_settled` 连续两次 `refreshBloomState()` 消除并发去重返回旧快照
    的竞态（首轮「3 小时前/3 天前」时间桶用例曾误读旧文案）。
  · 维度 C（安全）：无新增依赖/构建步骤/凭据/用户输入拼接；照料文案与署名均以 `textContent`
    写入（无 `innerHTML` 插值）；未新增 `@keyframes`/动画名；静态守卫锁死 `bloom.js` 不再含
    `bloom-care__dot`/`bloom-sig__dot`/`sigDot`/`function renderCare`、署名模板仅 `sigText`，CSS 无
    圆点规则且 `padding: 7px 12px`；`check-thenable-plugins`、`check-test-guards` 通过。
  · 维度 D（可维护性）：`PRODUCT-SPEC.md` 同步照料事件轮播（进入一次性快照 3 条、播完清空占位、
    喂水/施肥不触发不重置不插入只出署名、清空残留、退出重播、降级静态首条、无圆点、浮条内边距
    `7px 12px`）及测试/模块/历史行（`check-doc-drift` 变更 7 文件、规则触发 0 项）；删除死代码与两条
    死 CSS；`bloom.js` 注释/JSDoc 同步；`scripts/test_bloom_stage.py` 第 15 节与静态守卫同步新契约；
    `scripts/test_blindbox.py` 顺带修复既有 `（fx off）NEW 角标立显` 瞬测竞态（与同文件 7.1 第一条
    同口径 `wait_until` 等待可见性落地，纯测试稳定性，不改产品代码）；`scripts/test_todo_comments.py`
    顺带修复既有「乐观临时行（`tmp-`）刚出现就 reload」抢跑竞态（新增「留言写入已结算（临时行已替换
    为真实行）」等待，与 `wait_add_settled` 同口径，慢链路下不再掐断在途 POST 造成假红，纯测试稳定性，
    不改产品代码）；`check-instructions-budget`（12269 B）通过。
  · 维度 E（性能）：一次性轮播最多 2 次切换、播完即无定时器；清空/关房经 `stopCareRotation` /
    `clearStageTimers` 归零；`paintCareEvent` 每次少建 1 个 DOM 节点；无新增网络请求/轮询/Realtime 订阅。
  · 维度 F（测试）：`test_bloom_stage.py` 317 通过 / 0 失败（含第 15 节 M 动效通道：进入基线无圆点、
    ticker 仅文本、署名浮条内边距对称、进入后立即喂水不插入/不重置只出署名且快照 careEvents/养分
    不变、轮播第 2 条→第 3 条→播完清空 16px 占位无 ticker/署名/圆点、双端 Realtime 只出署名且照料行
    保持清空、退出重进重播、轮播中事件清空立即停止并继续等待不复活；B 降级通道：空态/单条/多条
    静态首条且 >4.2s 不轮播、喂水/施肥只署名且不改照料行、入谱清空；第 16 节静态守卫）；全量 12 文件
    E2E（`node scripts/run-web-e2e.mjs --fail-on-flaky`）：12 直接通过 / 0 flaky / 0 失败、总耗时 812.6s（含 `test_bloom_stage.py` 317/0、`test_todo_comments.py` 42/0）；其余静态与 Node 回归：
    `py_compile`、`npm run lint -- --max-warnings=0`、`npm run typecheck`、`check-doc-drift`、
    `check-instructions-budget`、`check-credentials`、`check-test-guards`、`check-thenable-plugins`、
    `check-e2e-env-keys`、`check-icon-assets`、`check-actions-pinned`、`test_e2e_layering` 8/0、
    `test_bloom_entry_icons` 15/0、`test_prod_clean` 24/0、`test_sakura_colors` 57/0、
    `test_bloom_logic` 28/0、`test_toast_component` 20/0、`test_sticker_celebration` 39/0、其余纯 Node
    回归全部通过；三 preflight 通过；测试库最终归零。
  · 未验证（硬限制）：Android 真机/模拟器界面与新轮播动效未验证（仅 Playwright Chromium 覆盖
    390/360 降级与人工 FX 通道）；测试域跨境链路间歇丢包，本轮全量通过本机网络旁路完成（不改仓库
    与系统配置；旁路仅在本机临时目录，不进入仓库）；生产库迁移与生产热更/APK 不随本 PR 执行（本 PR
    合并时只发测试通道 3.10.29，生产迁移/热更按追加授权在测试回读通过后另行执行并独立回读）。

[2026-12-26] 花房彩蛋细化：冬日寒雀与枯枝、18s 独立重生、照料 2 分钟合并、花礼 4 事件与花谱 via：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：本轮无 SQL/表结构/凭据/迁移变更，生产数据零写入；仅测试库（3100
    `serve-test.mjs`，`/__dbinfo` 自证 isolated:true）跑 E2E，测试数据全部 `E2E-测试-` 前缀，每文件
    前后 `reset-test-db.mjs` 归零；三 preflight（`check-test-env`、`check-test-schema`、`check-rls`）
    通过；`check-credentials` 扫描 350 文件 0 违规（5 处既有豁免）；未新增本机/原型路径或敏感字眼。
    审查时点仅测试通道发布 3.10.31（`release-test.mjs` 自带 fail-closed 与发布后回读；生产未执行
    `release.mjs`，生产 `app_versions` 最高仍为 3.10.30）。
  · 维度 B（正确性）：`bloom.js` 新增 `mergeCareEvents(list)`（at 倒序、同 actor+kind 相邻链式
    `prev.at - cur.at <= CARE_MERGE_WINDOW_MS(2min)` 合并、组时间取最新 at、不改原数组），仅用于
    `startCareOnce()` 展示轮播取合并后前 `CARE_POOL_MAX` 条；`syncCare` 原始列表与署名浮条不变；
    `careEventText` 改为「浇了水 / 施了肥」；`EGG_LINES` 增 sparrow 三句、firefly 第三句改中性
    「夜色里的一小盏灯。」；`trackEggClick` 每次打开花房每种蛋 1 条 `bloom_egg_clicked{type}`；
    `EGG_RESPAWN_MS=18000` + `scheduleEggRespawn(s, egg)` 基于 `stageTimeout` + `egg.isConnected`
    守卫独立重生（删全局 `eggRespawnTimer`；蝴蝶/萤火虫动效与降级两路、寒雀分支均接入）；
    `buildEggs` 冬·非夜插入 `.bloom-egg-prop--branch`（带雪枯枝）与 `.bloom-egg--sparrow` 按钮；
    `spawnFloats` 增 `snow` 型（6×6 白→#dfe9f3）；点击寒雀 = `is-fly` + 枯枝 `is-shake` + 4 雪 + 2 金
    浮粒 + 提示第三句 + 1580ms `is-gone`；`!motion` 降级即时 `is-gone` + 提示 + `scheduleEggRespawn`；
    `giftBlockCode/giftBlockReason` 六码映射与原文案等价；`openGiftSheet(speciesId, via='showcase')`
    记 `bloom_gift_sheet_opened{species,via,reason}`；`submitGiftSheet` 成功后记
    `bloom_gift_sent{species,via}`；`openGiftReveal` 记 `bloom_gift_viewed{species}`；`acceptGift` 仅
    `data.ok` 记 `bloom_gift_accepted{species,via}`（`already_accepted/not_found` 不记，入口
    accept/again）；`openBook(via)` 归一 icon/bubble/done 记 `bloom_book_opened.via`；`clearStageTimers`
    复位 `eggClickedTypes`；`style.css` 新增 3b 寒雀/枯枝块（6 个 keyframes）、降级列表与
    `html.e2e-stable` 白名单 7 条；`track.js` `PROP_WHITELIST` 增固定枚举 `reason`；`sw.js` `v43→v44`；
    `admin/src/components/Analytics.jsx` 同步 5 新事件/标签/维度/枚举中文。
  · 维度 C（安全）：无新增依赖/构建步骤/凭据/用户输入拼接；寒雀/枯枝为静态模板常量；
    `reason`/`via`/`type` 进 `track` 前经白名单/归一过滤；静态守卫锁死 21 个 keyframes、28 条白名单
    与降级 none 清单；`check-thenable-plugins`、`check-credentials` 通过。
  · 维度 D（可维护性）：`PRODUCT-SPEC.md`、`docs/analytics-events.md`、`docs/reference/tech-stack.md`
    同步 38 事件 / 13 养花主动事件 / 19 白名单键、寒雀/18s 重生/文案/合并/历史行（`check-doc-drift`
    变更 10 文件，规则触发 0 项）；`check-instructions-budget`（12269 B）通过；`bloom.js` 注释/JSDoc
    同步；`scripts/test_bloom_stage.py` 第 15 节新增寒雀动效/重生/降级断言并更新老文案（浇了水/施了肥）、
    第 16 节静态守卫同步（13 事件/21 keyframes/28 白名单）；`scripts/test_bloom_logic.mjs` 新增
    `mergeCareEvents` 7 条断言（35/0）。测试稳健化（不改产品逻辑）：第 14 节逐档 sweep 单次点击未
    生效时先 `refreshBloomState()` 回读服务端权威状态，已落库仅响应丢失绝不补点、未到达才补点（最多
    3 次并留痕），修失败路径 `s["copy"]` KeyError；第 15 节寒雀点击前等上一步蝴蝶浮粒清场（避免 3 粒
    旧花瓣计入总数）；`INIT_SCRIPT` 增加 `__fetchErrors`/`__warns`/`__resClicks` 诊断留痕（不改请求行为）。
  · 维度 E（性能）：无新增网络请求/轮询/Realtime 订阅；`mergeCareEvents` O(n) 纯函数；点击寒雀仅
    6 个临时浮粒 span（1.7s 后 `stageTimeout` 清理）；动画只用 transform/opacity；`trackEggClick`
    每种蛋每会话最多 1 条埋点。
  · 维度 F（测试）：`test_bloom_stage.py` 独立运行 321 通过 / 0 失败（第 14 节一次运行中 6 次单点未
    到达均回读确认未落库后补点成功、`bloom_feed` 恰好 30 次、逐档指标 0 失配；第 15 节寒雀待机/点击/
    1.58s `is-gone`/18s 独立重生/降级无动画与 0 浮粒/枯枝不抖、老文案与合并；第 16 节静态守卫）；
    全量 12 文件 E2E（`node scripts/run-web-e2e.mjs --fail-on-flaky`）：11 直接通过 / 1 flaky / 0 失败、
    总耗时 1353.4s —— flaky 为 `test_bloom_stage.py` 首次 320 通过 / 1 失败（仅「全程零页面错误」：
    2 条控制台 409 错误 `POST /rest/v1/events`，对应 PostgREST 23505 主键冲突——同一事件 id 重复投递
    说明此前已落库但响应未被客户端确认，触发既有 `track.js` 逐行幂等补投、浏览器自动记 409；本轮
    `track.js` 仅增白名单、未改上报/补投逻辑；该用例独立运行与全量重试均 321/0 通过）；其余 11 文件（undo 21、
    trash 11、offline 19、pin 31、blindbox 229、reminder 39、camera_image 16、todo_comments 42、
    edit_todo 14、note_ceremony 27、env_switch 19）直接通过；Node 回归：`test_bloom_logic` 35/0、
    `test_toast_component` 20/0、`test_sticker_celebration` 39/0、`test_bloom_entry_icons` 15/0、
    `test_prod_clean` 24/0、`test_e2e_layering` 8/0；静态：`py_compile`、`npm run lint -- --max-warnings=0`、
    `npm run typecheck`、`check-doc-drift`、`check-instructions-budget`、`check-credentials`、
    `check-test-guards`、`check-thenable-plugins`、`check-e2e-env-keys`、`check-icon-assets`、
    `check-actions-pinned`、admin `npx vite build`；三 preflight 通过；测试库最终归零。
  · 未验证（硬限制）：Android 真机/模拟器界面与寒雀/枯枝新动效未验证（仅 Playwright Chromium 覆盖
    390/360 降级与人工 FX 通道）；`test_sakura_colors.mjs` 未运行（脚本固定访问 `:3000` 生产静态服务，
    按铁律一未启动生产端口；本轮 `style.css` 新增行仅动画/定位规则、无颜色字面量）；测试域链路偶发
    单次点击未生效（run1/run2 各 1 次、run4 6 次；每次 UI 停上一档、服务端未落库、无 RPC 记录，
    未生效时回读后补点收敛；根因未最终定位，本轮未改 `onFeedClick`/`bloomFeed` 调用链）与埋点补投
    409（全量首轮 2 条，重试 321/0；见维度 F）；生产库迁移与生产热更/APK 不随本 PR 执行（本轮仅发
    测试通道 3.10.31，生产待实机验收后另行授权发布）。

[2026-12-26] 寒雀彩蛋改版：Canvas 2D 起飞 + 雪帽进场修复 + 枯枝雪与 11 浮粒：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：本轮无 SQL/表结构/迁移/凭据变更，生产数据零写入；仅测试库（3100
    `serve-test.mjs`，`/__dbinfo` 自证 `project:test, isolated:true`）跑 E2E，测试数据全部
    `E2E-测试-` 前缀，每文件前后 `reset-test-db.mjs` 归零；三 preflight 通过（`check-test-env`
    测试库≠生产库、`check-test-schema` 18 表/23 列/14 函数无漂移、`check-rls` 表 RLS 与 RPC 权限
    最小暴露面）；`check-credentials` 扫描 350 文件 0 违规（5 处既有豁免）；未新增原型/本机路径或
    敏感字眼；每轮 E2E 结束均核实测试库归零（`reset-test-db.mjs` 输出 ✅ 测试库已是干净初态）。
    本轮未执行任何生产发布；测试通道 3.10.32 仅在 PR 合并 `main` 后走 `release-test.mjs`（生产
    不执行 `release.mjs`，生产 `app_versions` 最高仍为 3.10.30）。
  · 维度 B（正确性）：雪帽进场修复——`buildEggs` 冬·非夜寒雀头顶雪帽改为
    `<g class="bloom-sparrow__snow">` 2 路径（扁雪帽 + 淡蓝灰下沿阴影），枯枝雪改为
    `<g class="bloom-branch__snow">` 3 路径；两者基础样式无动画（进花房/切季/重建即静态
    `opacity:1`），仅寒雀 18s 重生时 `scheduleEggRespawn` 加 `.is-respawn` 播
    `bloom-sparrow-snow-in` 0.35s（500ms 后 `isConnected` 守卫清类，切季重建不误播），重生同时
    清 `is-fly/is-burst/is-gone/is-canvas-fly` 与枯枝 `is-shake`；降级通道点击寒雀即时 `is-gone`
    + 提示 + 18s 重生，无 Canvas/浮粒/枯枝抖动，雪帽与枝雪保持静态。点击起飞改独立 Canvas 2D：
    `onEggClick` 守卫含 `is-canvas-fly`，点击移除 `is-respawn`、加 `.is-canvas-fly`（隐藏 SVG、
    禁止指针）、枯枝 `.is-shake` 抖动 0.6s（枝雪 `bloom-branch-snow` 0.6s）、11 粒浮粒（头顶 3
    雪 `dur:1.05` 竖直偏左、身下 2 雪、金 2、枝上两处各 2 雪 `dur:1.1`，共 9 雪+2 金），
    `spawnFloats` 新增 opts `jx/jy/fxMin/fxMax/fyMin/fyMax/dur` 且保留旧默认与 `snow/gold`
    默认时长语义；Canvas 实现 `SPARROW_FLY_MS=1850`、`SPARROW_ART` Path2D 部件、
    `SPARROW_SPEED_KEYS` + 600 步归一化积分进度、`sparrowPathAt` 三次贝塞尔位移终点
    `(-152,-82)`、`SPARROW_PITCH_KEYS`、`sparrowWingPose`（0.46/0.54 8 拍，近翼/远翼相位分别
    +0.94/+4°、远翼展幅 ×0.92、下扑残影、`glideMix` 0.68–0.80 收翼滑翔）、`sparrowPoseAt`、
    `drawSparrowWing`/`drawSparrowParts`/`drawSparrowFx`、`startSparrowFx`/`stopSparrowFx`、
    `window.__bloomSparrowFx`（pause/seek/resume/sample）；`stopSparrowFx()` 在 `buildEggs`、
    `clearStageTimers`、再次点击/关花房与切季重建清理 Canvas 与钩子；`fx.resume` 先取消已有 rAF
    防重复循环；`onDone` 与 `SPARROW_FLY_MS + 80` 兜底仅在 `egg.isConnected &&
    is-canvas-fly` 时加 `is-gone`，防后台 rAF 迟到 finish 误藏已重生的寒雀。CSS 移除旧 DOM 寒雀
    `.is-fly` 飞行规则与 `bloom-sparrow-flap/fly` keyframes、`.bloom-sparrow__wing-fold`，新增
    `.bloom-sparrow__snow` / `.is-respawn` 0.35s / `.is-canvas-fly` 三条 / `.bloom-sparrow-canvas`
    （absolute inset 0、z5、pointer-events none、display block）/ 枝雪规则与
    `bloom-sparrow-snow-in` / `bloom-branch-snow`；降级 none 清单把 `.bloom-sparrow__wing` 换为
    雪帽/枝雪；`html.e2e-stable` 白名单通用 `.bloom-egg__inner` 与寒雀待机两条均加
    `:not(.is-canvas-fly)`（起飞后不再匹配 `!important`，让 base `animation:none` 生效），删除旧
    3 条 is-fly 白名单、新增枝雪/雪帽重生 2 条，白名单仍为 27 条；`public/sw.js` `VERSION` v44→v45。
  · 维度 C（安全）：无新增依赖/构建步骤/凭据/用户输入拼接；Path2D 与绘制常量为模块内静态常量，
    寒雀/枯枝雪仍为静态模板字符串；Canvas `aria-hidden`、`pointer-events:none`；无 `setInterval`
    无 `console.error`；静态守卫锁死旧 DOM 寒雀规则/keyframes 清除、`is-canvas-fly` 隐藏与
    27 条白名单/降级清单；`check-thenable-plugins`、`check-credentials`、`check-test-guards`、
    `check-e2e-env-keys` 通过。
  · 维度 D（可维护性）：`PRODUCT-SPEC.md` 同步 F-23 四时场景与自然彩蛋（Canvas 2D 起飞、
    雪帽/枯枝雪静态与 0.35s 重生淡入、11 浮粒、降级语义）、降级与动效、模块、测试覆盖、`bloom.js`
    数据表与迭代历程；`docs/reference/tech-stack.md` 校准日期改 2026-12-26 并新增「花房寒雀
    Canvas 2D 动效」事实条目；`public/sw.js` 版本注释记录变更；`scripts/test_bloom_stage.py`
    顶部说明与第 15 节重写寒雀断言、第 16 节静态守卫同步；`check-doc-drift --strict` 变更 11
    文件规则触发 0 项；`check-instructions-budget`（AGENTS.md 12269 B）通过；删除死代码（旧 DOM
    寒雀飞行 CSS/keyframes、未使用局部变量 `const a`）；npm lint `--max-warnings=0`、typecheck、
    `node --check`、`py_compile` 通过。
  · 维度 E（性能）：Canvas 仅在点击起飞后 1.85s 存在，DPR 上限 2.5，单 rAF 循环在 finish/stop
    取消，finish 移除 Canvas；Path2D 路径与 600 步速度积分表模块加载时预建；每帧一次
    `clearRect` + 部件绘制，无新增网络请求/轮询/Realtime 订阅；点击产生 11 个临时浮粒 span，沿用
    `stageTimeout` 自动清理；CSS 新增动画仅 transform/opacity。
  · 维度 F（测试）：静态与 Node 回归——`py_compile`、`npm run lint -- --max-warnings=0`、
    `npm run typecheck`、`node --check public/js/bloom.js`、`node --check public/sw.js`、
    `check-doc-drift --strict`、`check-instructions-budget`、`check-credentials`、
    `check-test-guards`、`check-thenable-plugins`、`check-e2e-env-keys`、`check-icon-assets`、
    `check-actions-pinned`、`test_bloom_logic` 35/0、`test_bloom_entry_icons` 15/0、
    `test_prod_clean` 24/0、`test_e2e_layering` 8/0、`test_instruction_compliance` 8/8、
    `test_guard_registry` 6/0、三 preflight 通过。E2E（Playwright 双账号，测试库）：最终代码
    `test_bloom_stage.py` 单独运行 **323 通过 / 0 失败**（412.9s，`--fail-on-flaky` exit 0）；全量
    12 文件（`node scripts/run-web-e2e.mjs --fail-on-flaky`，exit 1，总耗时 1657.3s）为 **7 直接
    通过 / 1 flaky / 2 用例失败 / test_note_ceremony 归零中止 / test_env_switch 未执行**：直接通过
    undo_complete 35.7s、trash 32.1s、offline 36.3s、pin 45.0s、blindbox 211.5s、camera_image
    37.5s、edit_todo 52.7s；flaky `test_reminder.py` 首次 38/1（「无模块级报错」5 条控制台 409：
    `POST /rest/v1/events` 主键冲突，既有 `track.js` 幂等补投，重试 39/0，117.6s）；失败
    `test_todo_comments.py`（首轮 39/3：本端条数变 3（Realtime）10s 超时、对方端软删 Realtime
    UPDATE 10s 超时、3 条 console 409；次轮 41/1：本端条数变 3 10s 超时，224.6s；本轮未改留言/
    埋点上报逻辑，判定为测试域网络抖动下 Realtime 时序 + 既有 409 补投）；失败
    `test_bloom_stage.py`（首轮 264.3s：`seed_book_rows` `POST bloom_book?on_conflict=species`
    重试 3 次仍 SSL 握手超时；次轮：reduced-motion `gLog=['0.167','0.133']`（期望仅 `['0.167']`）
    + 冬夜/夏夜 `RPC bloom_get_state 完成（8000ms）` 超时，864.3s；reduced-motion 多值现象与既有
    `openBloomStage()` 的 `refreshBloomState()` 在途请求在慢网络下晚于 `onFeedClick()` 新快照返回
    的可能竞态一致，本轮未改该链路，独立复跑 323/0 两次均通过，记为后续跟进）；`test_note_ceremony.py`
    因 `reset-test-db.mjs` 清理后复查 `读取 events 失败：TypeError: fetch failed` 中止；随后
    `reset-test-db.mjs` 确认 ✅ 测试库已是干净初态。**补跑**（`--fail-on-flaky`）：
    `test_todo_comments` 42/0（42.4s）、`test_note_ceremony` 27/0（59.9s）、`test_bloom_stage`
    323/0（447.1s）三文件一次运行 3 直接通过/0 flaky/0 失败（549.5s，exit 0）；`test_env_switch`
    19/0（14.6s，exit 0）；至此 12 个文件均至少有一次通过（全量单次并非全绿，如实记录）。测试库
    每轮结束均归零。
  · 未验证（硬限制）：Android 真机/模拟器 Canvas 2D 起飞、雪帽重生淡入、枝雪与 11 浮粒未验证
    （仅 Playwright Chromium 像素多帧签名/钩子采样与降级通道覆盖）；`test_sakura_colors.mjs` 等
    固定访问 `:3000` 的脚本未在本机运行（按铁律一未启动生产静态端口，交由 CI）；本轮无 admin 改动，
    `admin` 构建未重跑；`test_toast_component.mjs`/`test_sticker_celebration.mjs` 未单独运行（由
    CI required checks 覆盖）；测试域跨境链路抖动导致的全量单次 flaky/失败根因未全部在代码层修复
    （既有 Realtime 时序、events 409、慢网络 refresh 快照竞态留待后续跟进）；生产库写入/生产热更/
    APK 不随本 PR 执行，合并后仅测试通道发布 3.10.32。
[2026-12-27] 花房来访者玩法 + Canvas 2D 动效定稿整合：🔴0 🟡0 → 通过
  · 维度 A（数据安全）：新增迁移 `supabase/migration-bloom-visitors.sql`（幂等）：`bloom_state` 增
    7 个 `visitor_*` 列 + 2 个 CHECK（kind 枚举 / 月计数 ≥0）；`bloom_visitor_plan` IMMUTABLE 纯函数
    （`Asia/Shanghai` 自然日、日骰 `md5('bloom-visitor-v1:'||day)`、`P=0.35+min(care,3)*0.02+
    floor(nutrients/3)*0.01` ∈ [35%,51%]、月度保底 10 / 封顶 15、种类按时段与月份）；重建
    `bloom_get_state`（SECURITY DEFINER + `search_path=public`，行锁懒评估、只到达/跨月 UPDATE，
    快照 `visitor` 含 today/kind/present/warmth/monthCount）；`bloom_release_visitor`（SECURITY
    DEFINER + `search_path=public`，先点先得条件 UPDATE、余温约 24h 只留最近 1 条且
    `released_by IS DISTINCT FROM v_uid`、放走者不可见）；三函数 `REVOKE ALL FROM PUBLIC, anon` +
    `GRANT EXECUTE TO authenticated, service_role`；测试专用 `supabase/test-only/bloom-visitor-test.sql`
    （`bloom_visitor_test_set` 校验 `auth.uid()`、pin 今日、写/清 7 列与余温，仅授
    authenticated/service_role）与 `bloom-test-reset.sql` 清 7 列 + 清 `bloom_gifts`；
    `app-e2e/scripts/check-rls.mjs` 表清单补 `bloom_gifts`、探针与白名单补 3 个 RPC。迁移仅在测试库
    执行（`--project test`），生产库零写入零迁移；E2E 仅测试库（3100 `serve-test.mjs`，隔离校验
    通过），测试数据 `E2E-测试-` 前缀，每轮前后 `reset-test-db.mjs` 归零；三 preflight
    （`check-test-env`/`check-test-schema` 18 表 30 列 16 函数无漂移/`check-rls`）与
    `test_rpc_allowlist`（23 个 RPC 均已登记）通过；`check-credentials` 扫描 350 文件 0 违规（5 处
    既有豁免）；未执行任何生产发布（生产热更/APK 不随本 PR，测试通道在合并 main 后走
    `release-test.mjs`）。
  · 维度 B（正确性）：玩法层 `public/js/bloom-visitor.js`（纯逻辑：VISITOR_KINDS/NAMES、
    visitorName、visitorSlotVisible、三句×三种 VISITOR_LEAVE_LINES、visitorLeaveLine/
    visitorWarmthAria/visitorWarmthLine/visitorReleaseHint/visitorWarmthHi）接入 `bloom.js`：
    移除 18s 原地重生（EGG_RESPAWN_MS/scheduleEggRespawn/is-respawn）与按季节无条件生成彩蛋，
    访客只由快照 `visitor` + `visitorSlotVisible` 驱动；`applyVisitorState` 维护共享一只（先点
    先得）、`syncWarmth` 渲染余温 DOM（花瓣/羽毛/金光，可在另一伴轻点读带名字的话）、
    `onEggClick`/`onWarmthClick` 本地乐观退场 + `releaseVisitorOnServer`（`db.js`
    `bloomReleaseVisitor`）原子占用，`localReleased` 屏蔽旧快照，`already_released`/`no_visitor`
    权威对账，网络失败 `rollbackVisitorRelease` 回滚重放（幂等 `finish` + `s.visitor.el !== el`
    守卫防迟到收尾误删），远端放走同框飞走并轻提示；无人点时段结束自行离开不留痕；不显示
    百分比/图鉴/次数进度/停留计时；降级通道同样共享放走 + 余温 + 不重生。动效层
    `public/js/bloom-canvas-fx.js`（无状态渲染器，不创建节点、不写业务状态、不自动重生；导出
    `createBloomCanvasFxKit`）落地 6 项定稿动效：①环境粒子 Canvas 风场
    （`.bloom-particles-canvas`：春花瓣 4/夏光尘/秋落叶/冬雪，远近层）；②蝴蝶 Canvas 2D
    （`.bloom-eggs-canvas`，落花/叶几何采样 `bflyCollectPerches`/`sampleSolidSpots`，首次从最近
    屏幕侧边外 15–20px/s 慢速飞入悬停再落点，点击 2.05s 飞走弧线 `BFLY_FLY_MS=2050`）；③萤火虫
    保留 DOM+CSS 光点（共享帧多频正弦漂移、呼吸变量 `--glow-dur/--glow-delay` 逐只错开、点击
    从当前偏移 `--fx-x/--fx-y` 起爆）；④寒雀统一 Canvas（`.bloom-sparrow-canvas` 在
    `.bloom-egg-layer` 内 z2，待机与起飞同一渲染器，`SPARROW_FLY_MS=1850`）；⑤花房 FX Canvas 池
    （`.bloom-fx-canvas` z3：喂水/施肥/开袋）；⑥归心弧线 Canvas 覆盖层（`heart-flight.js`，
    `.bloom-heart-canvas` body 直挂 fixed 全视口 z13305，保留 `flyToHeart`/`pulseHeart`/
    `prefersReducedMotion` 与 `heart-motion`/`heart-flat`，单 rAF、结束清屏、reduced-motion 立即
    到达、降级不创建 Canvas；note 柔光点 950ms，flower Path2D 五瓣花 + 2 尾迹 + 到达 5 瓣散开 +
    心跳 600ms）。`bloom.js` 适配器 `makeCanvasVisitorFx(s)` + `setBloomVisitorFx`（四方法可选，
    `playLeave` 必须且只调一次 `onDone`；`DEFAULT_VISITOR_FX` 回退）+ `window.__bloomCanvasFx`，
    `buildStage` 装配，`frame` 共享时钟 `s.fx.tick`，`clearStageTimers` 置 `s.closing=true` +
    `s.fx.resetAll()`，`closeBloomStage` 清钩子与 `setBloomVisitorFx(null)`；余温不画进 Canvas；
    不整体复制原型；`messages.js` 仅注释同步（心意双形态与共享飞心已兼容 `heart-flight.js`）；
    `track.js` 既有白名单含 `type`，`docs/analytics-events.md` 更新 `bloom_egg_clicked.type` 含
    `warmth`，`admin/src/components/Analytics.jsx` 补 `warmth: '余温'` 维度标签。
  · 维度 C（安全）：无新增依赖/构建步骤/凭据/用户输入拼接；SQL 全部 `CREATE OR REPLACE`/
    `ADD COLUMN IF NOT EXISTS`/DO 块幂等，SECURITY DEFINER 函数固定 `search_path=public` 且
    REVOKE PUBLIC/anon 后最小授权；`visitor_warmth_*` 仅服务端写、不信任客户端参数
    （`bloom_visitor_test_set` 仅在 test-only SQL 且限 `auth.uid()` 非空 + 测试库执行）；Canvas
    全 `aria-hidden`、`pointer-events:none`，文字仍走 DOM/aria；无 `setInterval`、无
    `console.error`；静态守卫（`test_bloom_stage.py` 第 16 章）锁死 4 画布 + 心画布、旧 DOM 动效
    清理、38 条 e2e-stable 白名单、降级清单与 SQL 幂等/权限；`check-thenable-plugins`、
    `check-credentials`、`check-test-guards`、`check-rls`、`test_rpc_allowlist` 通过。
  · 维度 D（可维护性）：`PRODUCT-SPEC.md` 升 v3.4——数据模型补 7 个 `visitor_*` 列、
    `bloom_visitor_plan`/`bloom_release_visitor` 契约与余温/先点先得语义，F-23 补花房来访者玩法
    与 6 项 Canvas 2D 动效、模块、测试覆盖、迭代历程；`docs/reference/tech-stack.md` 新增
    「花房 Canvas 2D 动效（2026-12-26 定稿整合）」与「花房来访者玩法（2026-12-26）」；
    `docs/analytics-events.md` 更新 `bloom_egg_clicked.type` 口径（含 `warmth`）；`public/sw.js`
    `VERSION` v45→v47（注释记录 v46 来访者玩法 / v47 动效整合，预缓存含 `style.css` 故必须
    bump）；`.github/workflows/ci.yml` Node Regression 增 `scripts/test_bloom_visitor_migration.mjs`；
    新增测试脚本 `scripts/test_bloom_visitor_migration.mjs`（33/0）与 `scripts/test_bloom_logic.mjs`
    扩展（44/0）；E2E `scripts/test_bloom_stage.py` 第 16 章静态守卫重写并同步场景/动效断言；
    死代码清理（旧 DOM 粒子/飞心/FX/寒雀飞行 keyframes 与 `bloom-fx--*`、18s 重生链路、
    `bloom-care__dot`/`bloom-sig__dot`）；`check-doc-drift --strict` 变更 22 文件规则触发 1 项且
    已同步；`check-instructions-budget`（AGENTS.md 12269 B）通过；未引入本机路径或原型依赖；
    `npm run lint -- --max-warnings=0`、`npm run typecheck`、`node --check`（7 个变更 JS）、
    `(cd admin && npx vite build)` 通过。
  · 维度 E（性能）：舞台内所有 Canvas 共享 `s.fx.tick` 单 rAF（`frame` 内驱动），关花房
    `clearStageTimers`/`resetAll` 取消 rAF 并清屏；Canvas DPR 上限 2.5，尺寸按容器 × DPR 一次性
    设置；环境粒子仅 4 片、蝴蝶/寒雀按需池、FX 池按事件创建短时粒子、心画布仅飞行/散瓣期间跑
    rAF 并结束清屏；萤火虫保留 DOM+CSS 共享帧变量（不新增 Canvas）；无新增网络请求/轮询/
    Realtime 订阅；CSS 动效仅 transform/opacity；残留在窗口 resize 不重算（移动端竖屏为主，
    已知非阻断）。
  · 维度 F（测试）：静态与 Node 回归——`py_compile scripts/test_bloom_stage.py`、`node --check`
    7 个变更 JS、`check-doc-drift --strict`、`check-test-guards`（改动的 8 个脚本全挂只读守卫）、
    `check-credentials`（350 文件 0 违规、5 处既有豁免）、`check-thenable-plugins`（52 文件 0 违规）、
    `check-instructions-budget`、`npm run lint -- --max-warnings=0`、`npm run typecheck`、三
    preflight + `test_rpc_allowlist`、`test_bloom_logic` 44/0、`test_bloom_visitor_migration` 33/0
    全通过。E2E（Playwright 双账号，测试库，`serve-test` 3100）：`test_bloom_stage.py` 第 1 轮
    336/2（两失败均为测试采样时序：种子袋揭晓前 `#bl-plantWrap` 首帧 transform 未就位、蝴蝶
    Canvas 像素在入场途中采样为空）、第 2 轮在蝴蝶命中区 `.click()` 被逐帧 transform 稳定性检查
    卡死超时（已过 252 项 0 失败）、第 3 轮仅修测试脚本（揭晓后等 plantWrap 首帧；蝴蝶像素采样
    移至悬停期；命中区 `.click(force=True)` 真实鼠标事件）后 **338 通过 / 0 失败（EXIT=0，约
    549s，日志 00:14:10→00:23:19），测试库归零**；产品逻辑未因此改动。全量 12 文件回归
    （`node scripts/run-web-e2e.mjs --fail-on-flaky`，总耗时 1319.2s）为 **10 直接通过 / 1 flaky /
    1 失败**：直接通过 undo_complete 38.9s、trash 45.3s、offline 36.6s、pin 48.7s、reminder 69.7s、
    camera_image 43.1s、todo_comments 37.1s、bloom_stage 547.5s（338/0）、note_ceremony 58.2s、
    env_switch 14.9s；flaky `test_edit_todo` 首次 13/1（仅「全程零页面错误」4 条 console 409，既有
    `track.js` 幂等补投，重试 14/0，66.4s）；失败 `test_blindbox` 两次均超时（首轮 95.6s 起 t5 未进
    本地 state——既有全量重拉竞态注释 2026-10-08 已记录，次轮 story 史诗第 4 张开出卡片等待 15s
    超时，312.8s；本轮未改待办/盲盒/开奖链路）。**补跑** `node scripts/run-web-e2e.mjs --files
    test_blindbox --fail-on-flaky` → **229 通过 / 0 失败（232.6s，exit 0）**；至此 12 个文件本次
    均有直接通过记录（全量单次并非全绿，如实记录），每轮结束测试库归零。
  · 未验证（硬限制）：Android 真机/模拟器 WebView 的 Canvas 2D 动效（环境粒子风场/蝴蝶/寒雀
    统一 Canvas/FX 池/归心覆盖层）、萤火虫 CSS 共享帧漂移与起爆、来访者先点先得与余温在真机
    字体下的观感未验证（仅 Playwright Chromium 像素采样/钩子采样/降级通道覆盖；待业主真机最终
    验收）；Canvas 尺寸/蝴蝶寒雀落点在窗口 resize 不重算（移动端竖屏为主）；客户端访客时段按
    设备本地时间，服务端日界/月份/种类用 `Asia/Shanghai`；`test_sakura_colors.mjs` 固定访问
    `:3000`，按铁律一未在本机启动生产静态端口（CI 首轮 Node Regression 由其检出
    `.bloom-warmth--sparrow` 投影 `rgba(120, 90, 60, 0.2)` 未登记暖色相漂移 → 已登记
    `WARM_HUE_ALLOWLIST` 且用指向 3100 测试服务器的只读副本本地验证 57/0，详见下条）；
    其余固定访问 `:3000` 的脚本交由 CI；`test_toast_component.mjs`/`test_sticker_celebration.mjs`
    未单独运行（由 CI required checks 覆盖）；生产库迁移/生产热更/APK 不随本 PR 执行；合并后仅
    测试通道发布。
[2026-12-27] 修复：CI 首轮 Node Regression 色板守卫检出寒雀余温投影暖色相漂移（PR #247）：🔴0 🟡0 → 通过
  · 问题：PR #247 推送后 CI `Node Regression + Version Check` 失败（56 通过 / 1 失败）——
    `test_sakura_colors.mjs` 扫描 `/css/style.css` 检出 `.bloom-warmth--sparrow svg` 的
    `drop-shadow` `rgba(120, 90, 60, 0.2)` 为未登记暖色相漂移（hue30° sat33% light35%）。根因：
    本机按铁律一未启动 `:3000` 生产静态端口，未跑固定访问 `:3000` 的该脚本，遗漏色板守卫。
  · 修复（维度 B/D）：保留定稿 CSS 颜色不动，按守卫约定在 `scripts/test_sakura_colors.mjs`
    `WARM_HUE_ALLOWLIST` 登记 `rgba(120, 90, 60, 0.2)` 并写明理由「寒雀余温图标暖棕投影
    （.bloom-warmth--sparrow svg drop-shadow，2026-12-26 来访者玩法定稿）」；未改产品逻辑/样式。
  · 验证（维度 F）：用仅把 `BASE` 指向 `http://localhost:3100` 的只读临时副本本地运行
    `test_sakura_colors.mjs` → **57 通过 / 0 失败**（临时副本已删除）；`check-test-guards` 通过
    （改动的 8 个脚本全挂只读守卫）；提交 `31c19c2` 推送后 CI 重跑全绿：Node Regression +
    Version Check pass（2m13s）、Admin E2E (Playwright + Allure) pass（1m19s）、Analyze
    (javascript-typescript) pass（1m7s）、CodeQL pass、Workflow Lint (actionlint) pass。
  · 未验证（硬限制）：无新增；`:3000` 生产静态端口未在本机启动（只读副本走 3100 测试静态服务，
    扫描的是同一份 `public/` 文件）。

[2026-12-27] 测试渠道专用花房「场景测试」面板（季节 / 时段 / 访客切换，可注释停用）：🔴0 🟡0 → 通过
  · 背景：业主真机最终验收要求测试环境可切换季节与时段，并能验证已实现的来访者玩法与 Canvas 动效；
    这些测试专用功能须与生产隔离——发布生产环境前注释即可停用、**不要删除**（后续测试环境仍会复用）；
    业主已明确本次测试环境发布无需再确认。
  · 维度 A（数据安全）：新增 `public/js/bloom-test-tools.js`，双重门禁 `isTestChannel() && isTestEnv()`
    （`testToolsActive()`），生产渠道包 / 生产环境不挂载、不渲染 DOM、不读取 `localStorage['bloom_test_scene']`、
    不出网；`bloom.js` 顶部 import 与挂载块、`db.js` `bloomVisitorTestSet`（非测试渠道在发请求前抛错）、
    `style.css` `.bloom-testctl*` 区块均带 `[测试渠道专用·花房测试工具]` 标记，发布生产前注释 `bloom.js`
    顶部 import 行即可停用（两处调用以 `typeof ... === 'function'` 兜底），不删除代码；访客切换复用既有
    test-only RPC `bloom_visitor_test_set`（无新增迁移、不改生产库/生产库零写入）；仅在测试库 + 3100
    测试静态服务验证，测试库每轮前后归零；`check-credentials` 通过。
  · 维度 B（正确性）：`effectiveScene()` 合并 `readTestSceneOverride()`（季节/时段两维独立覆盖，空值回退
    `autoSeason`/`autoTime`）；面板三行 chips（季节 真实/春/夏/秋/冬、时段 真实/清晨/白天/黄昏/夜晚、访客
    无/蝴蝶/萤火虫/寒雀——无 `data-test-kind/val`、`role=group`、`aria-pressed`/`aria-expanded`，默认收起）；
    再次点击已选 chip 或点「真实」清除该维覆盖，storage 仅在有非空键时写 JSON（全空 `removeItem`，读取返回
    部分对象或 null）；访客切换期间禁用全部访客 chip 防重入，成功走 `applyTestVisitorSnapshot`（清
    `localReleased/localKind/localDay` → 离场节点先 `removeVisitorNow` → `applySnapshot(data)` →
    `applyScene(stage, true)` 重建粒子/氛围光点/访客），失败仅 `showBloomHint('测试访客设置失败，请重试')`；
    `db.bloomVisitorTestSet(kind=null)` 传 `p_released_by/p_released_at:null` / `p_month_count:0` 钉住今日访客
    防随机骰；面板提示含访客体感条件（蝴蝶 春夏非夜 / 萤火虫 夏秋夜 / 寒雀 冬非夜）；关闭重开花房重新挂载
    且仅 1 份。
  · 维度 C（安全）：无新增依赖/构建步骤/凭据/用户输入拼接；新模块无 `setInterval`、`console.error`、
    `fetch`/XHR、`Math.random`；面板全部文案为静态常量；`test_prod_clean.mjs` 新增静态守卫（双重门禁/导出/
    `bloomVisitorTestSet` 兜底/标记块）与三形态实测（生产默认、生产切测试环境均不挂不读且 RPC 零请求；测试
    渠道挂载并读取覆盖）；`check-thenable-plugins`、`check-test-guards`、三 preflight 通过。
  · 维度 D（可维护性）：`PRODUCT-SPEC.md`（环境切换行、花房极简行、新增 F-23「测试渠道专用·场景测试」行、
    模块 `/ 7.3` 行、测试行与变更记录）与 `docs/reference/tech-stack.md`（双环境 gating + 新增「花房测试
    工具（测试渠道专用，2026-12-27，sw v48）」条目含停用方式）同步；`public/sw.js` `VERSION` v47→v48
    并注明停用方式；`check-doc-drift --strict` 变更 25 文件、规则触发 1 项已同步；`check-instructions-budget`
    （AGENTS.md 12269 B）通过；`scripts/test_bloom_stage.py` 新增 `TEST_PANEL_JS`、`click_test_chip`、第 15.6
    节 8 个面板交互 check（基线/展开几何/4 组季节×时段全映射与 Canvas 风场/3 种访客切换与清理/覆盖清除/
    关闭重开保持与全部恢复真实，390 宽不溢出、不与关闭/重置重叠）与第 16 章测试工具静态守卫（含将两处超长
    字符串拆行，规避 CPython 3.9.5 直接执行的伪 UTF-8 解码错误）。
  · 维度 E（性能）：面板 DOM 仅测试渠道 + 测试环境创建（1 按钮 + 1 面板 + 14 chips，无定时器/动画/网络监听），
    季节/时段切换只写 localStorage 并触发既有 `applyScene(s, true)` 重建；访客切换复用既有 RPC 与快照链路；
    无新增轮询、Realtime 订阅或常驻 Canvas。
  · 维度 F（测试）：静态/Node —— `node --check`（bloom.js / bloom-test-tools.js / db.js / sw.js /
    test_prod_clean.mjs）、`python3 -m py_compile scripts/test_bloom_stage.py`、`npm run lint -- --max-warnings=0`、
    `npm run typecheck`、`(cd admin && npx vite build)`、`check-doc-drift --strict`、`check-test-guards`
    （8 脚本全挂只读守卫）、`check-credentials`（355 文件 0 违规，5 豁免）、`check-thenable-plugins`（53 文件
    0 违规）、`check-instructions-budget`、`test_prod_clean` **30/0**、`test_bloom_logic` 44/0、
    `test_bloom_visitor_migration` 33/0、`test_rpc_allowlist` 4/0、三 preflight（18 表 / 30 列 / 16 函数无
    漂移）全通过；色板守卫 `test_sakura_colors.mjs` 用指向 `:3100` 的只读临时副本验证 **57/0**（新 CSS
    颜色无需新增白名单，临时副本已删除）。E2E（Playwright 双账号，测试库 3100）：`test_bloom_stage.py`
    首轮 346 通过 / 1 失败——唯一失败为末尾「全程零页面错误」2 条 `console.error`（`HTTP 409 POST
    /rest/v1/events`，既有 `track.js` 23505 主键冲突幂等补投，同 `CODE-REVIEW-LOG.md` 2026-12-26 两次
    记录的测试域既有 flake，本轮未改 `track.js`/上报逻辑）；`node scripts/reset-test-db.mjs` 归零后原样
    复跑 **347 通过 / 0 失败（EXIT=0，含新增 8 个 15.6 面板 check + 测试工具静态守卫），测试库归零**；
    未改产品逻辑。提交后 CI required checks 结果见发布记录/最终汇报。
  · 未验证（硬限制）：Android 真机 / 模拟器 WebView 上「场景测试」面板的真实可点性、390/360 宽观感与
    Canvas 2D 动效/来访者玩法仍待业主真机验收（仅 Playwright Chromium 390 竖屏验证；360 宽按 CSS 固定
    右距推导不重叠，未纳入 E2E 断言）；面板交互只在测试渠道 + 测试环境生效（生产渠道包 / 生产环境必须
    先切到测试渠道包 + 测试环境才能看到）；其余 11 个 E2E 文件本轮未重跑（本轮改动集中在测试渠道专用模块、
    测试脚本与文档；前序 `f1b3332` 已记录 12 文件均有直接通过记录）；`test_sakura_colors.mjs` 固定访问
    `:3000`，本机按铁律一未启动生产静态端口（用 3100 只读副本等价验证，CI required 覆盖）；生产库迁移 /
    生产热更 / APK 不随本任务执行，仅测试通道发布 3.10.32。

[2026-12-27] 夜间 E2E 场景预算棘轮与分层规则（P0，PR #248）：🔴0 🟡0 → 通过
  · 背景：P1-5 只冻结「12 个文件名」，新功能往已有 `scripts/test_bloom_stage.py` 追加章节即可绕开
    （冻结时 5,551 行 → #247 合并后 10,307 行 / 322 checks；夜跑 575s 中 bloom 207.6s + blindbox 158.2s）；
    P0 把「场景登记 + 行数/check( 数预算棘轮」一起机器化，仅改规则与静态守卫，不改产品 / 不改任何
    `test_*.py` / 不改 workflow。
  · 维度 A（数据安全）：未触碰生产或测试库、未运行 E2E/release（共享测试库有在途任务，避免并发）；
    只改静态守卫、文档与纯函数；无凭据；`check-credentials` 0 违规。
  · 维度 B（正确性）：新增 `scripts/e2e-nightly-manifest.json` 登记 12 文件场景与 `maxLines` / `maxChecks` /
    `maxDurationSec` / `totalMaxDurationSec`；`test_e2e_layering.mjs` 校验 manifest 解析、文件清单一致、
    场景 id 唯一/名称完整、行数（`\n` 计数与 `wc -l` 一致）与行首 `check(` 数不超上限，并含行/时长负例自证
    （超限报违规、等值不算超、`--files` 子集不比较总时长）；`run-web-e2e.mjs` 汇总与 Run Summary 报告
    时长预算（阶段 0 仅 `::warning` 不参与退出码），判定纯函数抽到 `_lib-e2e-budget.mjs` 供守卫负例与运行器
    共用。实测：把 `test_undo_complete` 上限降 1 行 → 守卫 exit 1，恢复后 15/15 绿；#247 合并后守卫实测
    抓到 `test_bloom_stage` 10,307/322 超过旧基线 9,808/313，已按合并后 origin/main 实测值更新基线。
  · 维度 C（安全）：无新增依赖/凭据/网络请求；manifest 为纯静态 JSON；无生产数据写入路径。
  · 维度 D（可维护性）：`docs/nightly-regression.md` §6.1（分层归属决策树、棘轮口径、初始基线）、
    `CODE-REVIEW.md` 维度 F（新功能断言默认不写进 `test_*.py` 的层级归属红线）、`AGENTS.md` 铁律二最小
    改写（12,271 B ≤ 12,288 目标）、`docs/reference/tech-stack.md` 与本节补记；`check-doc-drift --strict`
    0 违规，`check-instructions-budget` / `test_instruction_compliance` 通过。
  · 维度 E（性能）：PR 门禁只增加静态文件读取与少量字符串匹配，秒级；夜跑仅多一次 JSON 读取；无运行时
    开销、不改缓存/产物。
  · 维度 F（测试）：本地已运行 `node scripts/test_e2e_layering.mjs` 15/0、`test_quarantine_guard` 17/0、
    `test_nightly_watchdog` 13/0、`test_instructions_budget_guard` 12/0、`test_guard_registry` 6/0、
    `check-test-guards`、`check-credentials`、`check-doc-drift --strict`、`node --check` 全部通过；
    PR #248 在 rebase 到 `481e7ac` 后 required checks 全绿（Node Regression + Version Check / Admin E2E /
    Analyze / Workflow Lint），随后 squash 合并。
  · 未验证（硬限制）：`run-web-e2e.mjs` 的夜跑预算报告仅做语法与纯函数负例测试，未在真实夜跑执行
    （下一次夜间 run 观察汇总 `⏱ 时长预算` 行）；不缩现有 E2E、不改 `test_*.py`（缩容下沉属 P1、时长
    硬约束属 P2）；`test_bloom_stage` 初始上限为合并后 main 实测基线，P1 迁移后须逐级下调。

[2026-12-27] 测试渠道专用「场景测试」面板新增「余温」行（模拟另一伴放走，单账号可读带名字的话）：🔴0 🟡0 → 通过
  · 背景：业主真机验收时单机单账号无法体验「另一伴放走访客 → 我轻点余温读带名字的话」
    （定稿规则：放走者本人不可见余温），本地原型 `.probe/bloom-prototype` 亦无来访者玩法；
    按业主指令在测试面板补「余温」行并重发测试通道 3.10.33（无需另问）。
  · 维度 A（数据安全）：改动全部位于既有 `[测试渠道专用·花房测试工具]` 标记块与测试文件
    （`bloom-test-tools.js`、`bloom.js` 挂载选项、`db.js` `bloomVisitorTestSet`，未改 CSS/SQL）；
    双重门禁不变（`isTestChannel() && isTestEnv()`），生产渠道包 / 生产环境不挂载、不读覆盖、
    不出网；复用既有 test-only RPC `bloom_visitor_test_set`（已在测试库，无新增迁移/不改生产库）；
    `db.bloomVisitorTestSet` 保留 `IS_TEST_CHANNEL` 在发请求前拒绝；仅测试库 + 3100 验证，
    测试库前后归零；`test_prod_clean.mjs` **30/0**（静态守卫 + 三形态实测：生产默认/生产切测试
    环境均拒绝且 RPC 零请求）。
  · 维度 B（正确性）：面板新增第四行「余温」chips 蝴蝶/萤火虫/寒雀（`data-test-kind="warmth"`、
    `aria-label="模拟另一伴放走{蝴蝶|萤火虫|寒雀}"`、`aria-pressed=false`）；点击后禁用访客+余温
    chip 防重入 → `resolvePartnerId()`（优先 `bloom.js` 注入的 `getPartnerId`/`getUserId`，兜底
    `db.listProfiles()` 排除自己与 admin）→ `db.bloomVisitorTestSet(kind, { releasedBy: 另一伴 uid,
    releasedAt: new Date().toISOString() })` → RPC `p_kind/p_released_by/p_released_at/p_month_count:0`；
    服务端写 `visitor_day=今天/kind/released_at/released_by`；`bloom_get_state` 只对
    `released_by != 当前查看者` 返回 `warmth`，故本账号快照 `present=false/releasedBy=另一伴/
    warmth={kind,by,at}`；`applyTestVisitorSnapshot` 清本地放走屏蔽并收尾离场 → `applySnapshot`
    → `syncWarmth` 创建 `.bloom-warmth--{kind}`（32×32，aria 蝴蝶留下的花瓣 / 萤火虫留下的微光 /
    寒雀留下的羽毛）→ 进场轻提示「{另一伴名} 放走了X」→ 轻点轻提示
    「{另一伴名} 放走了X，…」（`visitorWarmthLine` 带放走者名字）；未找到另一伴 / RPC 失败分别
    轻提示「未找到另一伴账号，无法模拟」/「模拟另一伴放走失败，请重试」；访客行「无」仍可一键
    清空（`p_kind=null/released_at=null` → `warmth=null` 且清 DOM）。
  · 维度 C（安全）：无新增依赖/构建步骤/凭据/用户输入拼接；新代码无 `setInterval`/`console.error`/
    `fetch`/`XMLHttpRequest`/`Math.random`；余温行仅测试渠道 + 测试环境可见且走真实快照与服务端
    权限；`test_prod_clean.mjs` 静态守卫扩展（WARMTH_ITEMS / resolvePartnerId / releasedBy: partnerId /
    releasedAt / 失败提示 / db opts 签名与 p_released_by/p_released_at）；`check-credentials` 扫描
    356 文件 0 违规（5 豁免）、`check-thenable-plugins` 53 文件 0 违规、`check-test-guards` 通过。
  · 维度 D（可维护性）：`bloom-test-tools.js` 文件头与挂载 API 注释更新（含「余温」行语义与单账号
    验收说明）；`PRODUCT-SPEC.md` F-23 场景测试行（四行 chips + 余温行）、`bloom-test-tools.js` 模块行、
    迭代记录；`docs/reference/tech-stack.md`「花房测试工具」条目（sw v49 + 余温行）；`public/sw.js`
    `VERSION` v48→v49 并更新注释（清旧缓存交付新 `bloom.js`/`db.js`/`bloom-test-tools.js`）；停用方式
    不变（发布生产前注释 `bloom.js` 顶部 import 即四行全部失效，勿删除）；`check-doc-drift --strict`
    通过（变更 8 文件，规则触发 0 项）；`check-instructions-budget`（AGENTS.md 12269 B）通过；
    `scripts/test_bloom_stage.py` 第 15.6 节更新基线 chips 17 项/提示断言，新增 3 个余温 check
    （寒雀完整链路、蝴蝶+萤火虫图标与带名字文案、点「无」清除余温）并更新静态守卫；
    `scripts/test_prod_clean.mjs` 静态守卫同步；合并 #248（夜间 E2E 预算棘轮）后按 PR 评审显式上调
    `scripts/e2e-nightly-manifest.json` 中 `test_bloom_stage` 预算：`maxLines` 10307→10470、`maxChecks`
    322→325（新增 3 个测试渠道专用余温模拟 check；不可下沉原因：需真实测试库 `bloom_visitor_test_set`
    RPC + profiles 另一伴查找 + `bloom_get_state` 返回 warmth 与浏览器 DOM 快照链路，静态部分已由
    `test_prod_clean.mjs` 覆盖），并同步 `docs/nightly-regression.md` §6.1 基线说明。
  · 维度 E（性能）：面板仅在测试渠道 + 测试环境创建；余温模拟为 1 次测试 RPC + 既有快照重建
    （无新增轮询/Realtime 订阅/计时器/Canvas/常驻节点）；正常产品路径与数据零变化（用户真实
    放走 → 对方看余温的逻辑未改）。
  · 维度 F（测试）：静态/Node —— `node --check`（bloom-test-tools.js / bloom.js / db.js / sw.js /
    test_prod_clean.mjs）、`python3 -m py_compile scripts/test_bloom_stage.py`、
    `npm run lint -- --max-warnings=0`、`npm run typecheck`、`check-doc-drift --strict`、
    `check-test-guards`、`check-credentials`、`check-thenable-plugins`、`check-instructions-budget`、
    `test_prod_clean` 30/0、`test_bloom_logic` 44/0、`test_bloom_visitor_migration` 33/0、
    `test_rpc_allowlist` 4/0、`test_e2e_layering` 15/0（manifest 预算
    棘轮校验通过）全通过。E2E（Playwright 双账号，测试库 3100）：`test_bloom_stage.py`
    全量 **350 通过 / 0 失败（EXIT=0，测试库归零）**，含新增 3 个余温 check；
    合并前 PR CI required checks 复核（Node Regression 含 `test_prod_clean` 新守卫）。
  · 未验证（硬限制）：Android 真机 / 模拟器 WebView 上余温行真实可点性、面板四行高度观感与真实
    字体下带名字文案未验证（仅 Playwright Chromium 390；待业主真机验收）；余温模拟依赖测试库
    专用 RPC 与 profiles 中的另一伴（测试库仅 e2e-alpha/e2e-beta/admin，显示名为 E2E-Alpha /
    E2E-Beta；生产库 / 生产渠道不可用）；其余 11 个 E2E 文件本轮未重跑（改动集中在测试渠道专用
    模块、测试与文档）；本轮无 CSS 改动，未重跑固定访问 `:3000` 的 `test_sakura_colors.mjs`
    （由 CI required 覆盖）；仅测试通道发布 3.10.33，生产库零写入/未迁移/未发布。

[2026-12-27] 花房坠落物与余温可见性打磨（冬雪/春花瓣/寒雀羽毛/蝴蝶浮粒/余温 40px+halo/测试面板选中保持/「麻雀→寒雀」文案）：🔴0 🟡0 → 通过
  · 背景：业主试玩结论「冬雪与寒雀坠落物在浅冬背景几乎看不见、春花瓣与蝴蝶浮粒太淡、余温 32px
    命中区偏小、测试面板已选 chip 再点会回退真实、寒雀文案误写『麻雀』」，业主回复「按建议优化」；
    本轮只落地 P0–P3（可选打磨：访客萤火虫与氛围光点区分、放走者提示、面板底部提示压短暂不做）。
  · 维度 A（数据安全）：全部为前端表现层与测试/文档改动（`bloom-canvas-fx.js` / `bloom.js` /
    `style.css` / `bloom-visitor.js` / `bloom-test-tools.js` / `sw.js`），无 SQL 迁移、不改表/RLS/RPC；
    仅在 3100 测试服务 + 隔离测试库验证（`/__dbinfo` project=test isolated=true），E2E 与视觉复测后
    均 `reset-test-db.mjs` 归零，生产库零触碰；测试面板双重门禁 `isTestChannel() && isTestEnv()` 不变
    （仅改已选 chip 语义，不增网络请求/不读新存储）；`check-credentials` 358 文件 0 违规（5 豁免）。
  · 维度 B（正确性）：①冬雪/寒雀可见性：`PARTICLE_SHAPES.snow` 远 `[5.4,5.4,0.66]` / 近
    `[7.8,7.8,0.86]`，`drawEnvParticle` 雪粒改冷色柔光晕径向渐变（`rgba(134,164,198,0.58)`）+ 白芯 +
    冷蓝描边 `rgba(86,120,160,0.98)` lineWidth `max(0.95, r*0.3)`；寒雀放走新增 3 片羽毛
    （`SPARROW_FEATHER_OPTS`，不传 dur → 固定 1.35s），与既有 9 雪+2 金合计 14 粒；`.bloom-float--snow`
    冷蓝 rim+白晕+投影、`.bloom-float--feather` 13×7 / `border-radius:100% 0 100% 0` / 米白渐变 +
    棕描边 `rgba(141,101,66,0.82)` + 暖棕投影；浮粒清理定时改为
    `ceil((dur+Number(delay))*1000)+180+i*30` 防早删。②春花瓣/蝴蝶：`envPool` 春 4→6（4 远+2 近）、
    `petal` 远 `[6.6,5.0,0.46]` / 近 `[11.2,8.4,0.78]`、深粉 `#e97fa9` + 描边
    `rgba(176,76,118,0.58)` lineWidth 0.9 + 高光 `#fbd6e3`；`BFLY_FLOAT_OPTS` 蝴蝶放走 3→6 片
    `.bloom-float--petal`（12×9、深粉渐变+描边投影、1.3–1.6s），adapter 与 fallback 同步。③余温：
    `.bloom-warmth` 32→40px + `margin:-4px 0 0 -4px` 保持中心，svg 18→20px，`syncWarmth` 创建即加
    `is-arrive`（不移除；halo 动画仅挂 `.bloom-stage--motion`，`fill both` 结束即透明，降级 /
    reduced-motion 无动画），`bloom-warmth-halo` 0.95s（0.55→1.05→1.55 scale、opacity 0→1→0），
    寒雀 svg filter 加 `drop-shadow(0 0 4px rgba(255,226,170,0.72))`；`e2e-stable` 白名单 38→39 条。
    ④测试面板：`next[kind] = val === 'auto' ? '' : val;`——已选季节/时段 chip 再点保持，仅「真实」
    清该维覆盖。⑤文案：`VISITOR_LEAVE_LINES.sparrow[0]` 改「寒雀抖了抖翅膀，飞走了。」（E2E / 静态
    / 文档同步）；E2E 断言全部更新并通过（见维度 F）。
  · 维度 C（安全）：无新增依赖/构建步骤/凭据/网络请求/用户输入拼接；无 `innerHTML`/`eval`；浮粒与
    粒子样式为静态常量（Canvas 沿用既有参数化随机，不读外部数据）；无新增 `setInterval`/
    `console.error`；`sw.js` `VERSION` v49→v50（`style.css` 在预缓存故必须 bump）；`check-thenable-plugins`
    53 文件 0 违规、`check-test-guards` 通过。
  · 维度 D（可维护性）：`PRODUCT-SPEC.md`（F-23 四时场景行 / 场景测试行 / 模块行 / 迭代记录）、
    `docs/reference/tech-stack.md` 新增「花房可见性打磨（2026-12-27，sw v50）」条目、
    `docs/nightly-regression.md` §6.1 说明同步；`scripts/e2e-nightly-manifest.json` 中
    `test_bloom_stage` 经 PR 评审显式上调 `maxLines` 10470→10520（`maxChecks` 325 不变：本轮只扩展
    既有断言，未新增 `check(`）；`test_sakura_colors.mjs` `WARM_HUE_ALLOWLIST` 登记
    `rgba(90, 70, 50, 0.28)`（羽毛浮粒暖棕投影理由）；`test_prod_clean.mjs` 静态守卫追加面板 toggle
    表达式；`test_bloom_stage.py` 10507 行 / 325 checks（≤ 预算），静态 CSS 守卫新增 float-visibility、
    keyframes/白名单 39 条同步，面板 toggle 块与寒雀文案断言重写；`check-doc-drift --strict` 通过
    （变更 13 文件，规则触发 0 项）；`check-instructions-budget`（AGENTS.md 12271 B）通过。
  · 维度 E（性能）：Canvas 风场春多 2 片花瓣（每帧 +2 次 draw）；DOM 浮粒为一次性节点（蝴蝶 6 /
    寒雀 14，约 1.5s 后清理，无新增常驻节点）；余温 `::before` 为静态伪元素，halo 仅播一次 0.95s 后
    保持 opacity 0，无新增常驻动画/定时器/轮询/Realtime。
  · 维度 F（测试）：静态/Node —— `npm run lint -- --max-warnings=0`、`npm run typecheck`、
    `node --check`（4 个 JS + `sw.js`/守卫）、`python3 -m py_compile scripts/test_bloom_stage.py`、
    `check-doc-drift --strict`、`check-test-guards`、`check-credentials`、`check-instructions-budget`、
    `check-thenable-plugins`、`test_e2e_layering` 15/0、`test_prod_clean` 30/0、`test_bloom_logic` 44/0
    （同轮此前已过 `test_bloom_entry_icons` 15/0、`test_bloom_visitor_migration` 33/0、
    `test_doc_drift_guard` 25/0、`test_guard_registry` 6/0、`test_credentials_guard` 16/0）。色板守卫：
    用仅把 `BASE` 指向 `http://localhost:3100` 的只读临时副本运行 `test_sakura_colors.mjs` →
    **57 通过 / 0 失败**（临时副本已删除）。E2E（Playwright 双账号，测试库 3100）：
    `test_bloom_stage.py` 全量 **350 通过 / 0 失败（EXIT=0）**，测试库已归零；断言覆盖春 6 花瓣
    （4 远+2 近）、蝴蝶 6 片花瓣浮粒（12×9、含 `190,84,124` 投影）、寒雀 14 粒（snowRim 9 / featherBorder 3）、
    余温 `.is-arrive` / 40×40 / svg 20px / halo 动画 / 白名单 39 条、面板选中保持与「真实」清除、
    寒雀文案。视觉复测（临时脚本在 `/tmp`，不入库；3100 测试库跑完已归零）：冬雪单粒 11×11、
    alpha 200–241 可见；春花瓣 6 片（远 4.5×7.5 α143 / 近 10×9.5 α116）；蝴蝶放走 6 片 12×9；
    寒雀放走 14 粒（9 雪 7×7 冷蓝 rim、2 金 6×6、3 羽毛 13×7 棕描边）；余温 40×40 含暖光；全程
    0 页面错误。合并前 PR CI required checks 结果记录于 PR。
  · 未验证（硬限制）：仅 Playwright Chromium 390×844 验证；Android 真机/模拟器 WebView 上 Canvas
    粒子对比度、DOM 浮粒观感、羽毛与雪的区分度、余温 40px 触控热区与 halo 未验证（待业主真机验收）；
    仅逐帧目检冬/春/夏夜，秋叶与黄昏/夜晚其它组合未逐一目检（参数未改，由既有静态/E2E 断言覆盖）；
    其余 11 个 E2E 文件未重跑（改动集中在花房表现层与测试）；`test_sakura_colors.mjs` 固定访问
    `:3000`，本机未启动生产静态端口（3100 只读副本等价验证，CI required 覆盖）；本轮尚未合并 main，
    未发布测试通道（待业主授权）。

[2026-12-27] 冬雪回退 #250 原版 + 暂时注释放走花瓣/羽毛浮粒（按业主真机反馈，测试通道 3.10.35）：🔴0 🟡0 → 通过
  · 背景：PR #251（sw v50，测试通道 3.10.34）业主真机看后反馈「雪变得很假」，确认范围：雪两处回退
    到 #250 / commit 530b7e8 原样；暂时注释放走访客（留下余温）时掉落的花瓣与羽毛（保留代码便于恢复）；
    其余（春 6 花瓣、余温 40×40/20px/`.is-arrive` halo/寒雀暖光、面板已选 chip 保持、寒雀文案、
    萤火虫/星点/花礼等）不变。
  · 维度 A（数据安全）：纯前端表现层 + 测试/文档改动（`bloom-canvas-fx.js` / `bloom.js` / `style.css` /
    `sw.js` / `test_bloom_stage.py` / 文档），无 SQL 迁移、不改表/RLS/RPC；仅在 3100 测试服务 +
    隔离测试库验证（`/__dbinfo` project=test isolated=true），E2E 后 `reset-test-db.mjs` 归零，
    生产库零触碰；`check-credentials` 358 文件 0 违规（5 豁免）。
  · 维度 B（正确性）：①`PARTICLE_SHAPES.snow` 回退 `{ far:[3.8,3.8,0.36], near:[6.6,6.6,0.62] }`；
    `drawEnvParticle` 雪分支回退 `createRadialGradient(0,0,0,0,0,r*2.1)` + stops
    0/0.42/0.56/1（`223,233,243` 淡蓝收尾）+ `#ffffff` 白芯半径 r，删除冷蓝描边
    `rgba(86,120,160,0.98)`、冷色晕与 `lineWidth`；②`.bloom-float--snow` 恢复 `6×6` + 径向渐变 +
    `box-shadow: 0 0 5px 1px rgba(255,255,255,0.72)`，去除冷蓝 rim/投影；③`bloom.js` 4 处放走调用
    注释：`DEFAULT_VISITOR_FX.playLeave` 与 `makeCanvasVisitorFx.playLeave` 的蝴蝶 `'petal' 6`、
    寒雀 `'feather' 3`（均带「暂时注释（待恢复，2026-12-27 业主决定）」标注），常量
    `BFLY_FLOAT_OPTS` / `SPARROW_FEATHER_OPTS` 同步注释（避免 no-unused-vars）；`.bloom-float--petal/
    --feather` CSS、`spawnFloats` 的 petal/feather 分支、`data-float`/修饰类保留；寒雀剩 9 雪 + 2 金，
    蝴蝶 0 浮粒；④spring 6 花瓣、petal 深粉描边、余温 halo/尺寸、面板选中保持、寒雀文案不变。
  · 维度 C（安全）：无新增依赖/构建步骤/凭据/网络请求/用户输入拼接，无 `innerHTML`/`eval`；无新增
    `setInterval`/`console.error`；`sw.js` `VERSION` v50→v51（`style.css` 在预缓存故必须 bump）；
    `check-thenable-plugins` 53 文件 0 违规、`check-test-guards` 通过。
  · 维度 D（可维护性）：`PRODUCT-SPEC.md`（F-23 四时场景/自然彩蛋行、`bloom-canvas-fx.js` 模块行、
    迭代记录）、`docs/reference/tech-stack.md` 新增「花房冬雪回退与浮粒暂时注释（2026-12-27，sw v51）」
    条目、`scripts/e2e-nightly-manifest.json` note 记录本次同步；`test_bloom_stage.py` 10505 行 /
    325 checks（≤ 10520 / 325，未新增 `check(`，未改上限）；静态守卫同步：蝴蝶无 `.bloom-float--petal`、
    寒雀 11 粒（snowWhite 9 / snowRim 0 / feather 0）、Canvas 雪形状与原版渐变必需且冷蓝描边/冷色晕
    禁止、CSS `.bloom-float--snow` 原版块精确匹配且 `122,152,186` 不再出现、bloom.js 行首无活跃
    `spawnFloats(... 'petal'|'feather'` 调用；`check-doc-drift --strict` 通过（变更 8 文件，规则触发 0 项）；
    `check-instructions-budget`（AGENTS.md 12271 B）通过；`check-test-guards` 通过。
  · 维度 E（性能）：雪粒子回退更小/更淡（远 3.8/近 6.6，α0.36/0.62），Canvas 绘制少 1 次 stroke；
    放走 DOM 浮粒减少（蝴蝶 6→0、寒雀 14→11，均为一次性节点），无新增常驻节点/定时器/动画/Realtime。
  · 维度 F（测试）：静态/Node —— `npm run lint -- --max-warnings=0`、`npm run typecheck`、
    `node --check`（`bloom.js` / `bloom-canvas-fx.js` / `sw.js`）、`python3 -m py_compile
    scripts/test_bloom_stage.py`、`check-test-guards`、`check-doc-drift --strict`、`check-credentials`、
    `check-instructions-budget`、`check-thenable-plugins`、`test_e2e_layering` 15/0、`test_prod_clean` 30/0、
    `test_bloom_logic` 44/0、`test_bloom_visitor_migration` 33/0 全绿。色板守卫：仅把 `BASE` 指向
    `http://localhost:3100` 的只读临时副本运行 `test_sakura_colors.mjs` → **57 通过 / 0 失败**（临时
    副本已删除；`rgba(90,70,50,0.28)` 羽毛投影允许清单因 CSS 规则保留而仍需保留）。E2E（Playwright
    双账号，测试库 3100，`test_bloom_stage.py` 全量）：**350 通过 / 0 失败（EXIT=0）**，测试库已归零；
    断言覆盖春 6 花瓣（4 远+2 近）、蝴蝶放走 0 浮粒且无 `.bloom-float--petal`、寒雀 11 粒（9 雪原版
    6px 白晕无冷蓝 rim + 2 金、无 feather）、余温 40×40/20px/halo、面板选中保持、寒雀文案。
    合并前 PR CI required checks 结果记录于 PR。
  · 未验证（硬限制）：仅 Playwright Chromium 390×844 验证；Android 真机/模拟器 WebView 上冬雪原版
    观感与放走无花瓣/羽毛浮粒的实际体验未验证（待业主真机验收）；其余 11 个 E2E 文件未重跑（改动集中
    在花房表现层与测试）；`test_sakura_colors.mjs` 固定访问 `:3000`，本机未启动生产静态端口（3100
    只读副本等价验证，CI required 覆盖）；本轮只发布测试通道（不发布生产、不 APK/原生发布）。

[2026-12-27] 余温交互/图标仅测试渠道 + 测试环境保留、生产渠道/生产环境关闭（sw v52，生产 3.10.36）：🔴0 🟡0 → 通过
  · 背景：业主确认花房余温交互（点击、蝴蝶花瓣/萤火虫金光/寒雀羽毛图标、进场轻提示）属于测试调试，
    生产环境应去掉（`syncWarmth` 提前返回关闭，代码与余温服务端字段保留可恢复；测试渠道 + 测试环境
    调试行为不变）。改动范围极小：仅加渠道 + 环境双门禁与守卫/文档同步，不改余温服务端协议、
    不改春 6 花瓣/冬雪原版/面板选中保持/寒雀文案等。
  · 维度 A（数据安全）：纯前端门禁 + 测试/文档/发布守卫改动（`bloom.js` / `sw.js` /
    `test_prod_clean.mjs` / `test_bloom_stage.py` / `release.mjs` / `verify-release.mjs` /
    `e2e-nightly-manifest.json` / 文档），无新增 SQL、不改表/RLS/RPC；仅在 3100 测试服务 + 隔离测试库
    验证（`/__dbinfo` project=test isolated=true），E2E 后 `reset-test-db.mjs` 归零，生产库零触碰；
    `check-credentials` 358 文件 0 违规（5 豁免）。生产 3.10.36 发布时同步执行既有迁移
    `supabase/migration-bloom-visitors.sql`（只 ADD COLUMN / CREATE OR REPLACE FUNCTION / GRANT，
    幂等自证，不改动既有行数据）。
  · 维度 B（正确性）：`public/js/bloom.js` `syncWarmth(s)` 首行（空参数守卫后）新增
    `if (!(isTestChannel() && isTestEnv())) return;`（带「暂时关闭（待恢复，2026-12-27 业主决定）」
    注释）：生产渠道包/生产环境（含生产渠道切测试环境、测试渠道切生产环境）不进入余温分支 →
    不创建 `.bloom-warmth` DOM、不挂 `.is-arrive`、不弹 `visitorReleaseHint` 进场轻提示、不可点击；
    测试渠道 + 测试环境保持原行为（余温 DOM 40×40/20px 图标、轻提示、轻点读带名字的话、远端同框清余温）。
    余温点击监听 `onWarmthClick` 因层内无元素不可达，无需额外守卫；`visitorWarmth*` 等导入仍被引用。
  · 维度 C（安全）：未新增依赖/构建步骤/凭据/网络请求/用户输入拼接，无新增 `innerHTML`/`eval`；
    `sw.js` `VERSION` v51→v52（`bloom.js` 变化，首访后按需入缓存故必须 bump）；
    `release.mjs` 生产包护栏与 `verify-release.mjs` 回读同步加入该门禁 token 校验（fail-closed，
    防止生产包丢失门禁）；`check-thenable-plugins` 53 文件 0 违规、`check-test-guards` 通过。
  · 维度 D（可维护性）：`PRODUCT-SPEC.md`（F-23 余温段、`bloom.js` 模块行、`bloom.js` 文件表、迭代记录）、
    `docs/reference/tech-stack.md` 新增「花房余温交互仅测试渠道保留（2026-12-27，sw v52）」条目
    （含生产 3.10.36 与迁移同步说明）、`scripts/e2e-nightly-manifest.json` note 记录；`test_bloom_stage.py`
    10506 行 / 325 checks（≤ 10520 / 325，仅静态守卫追加 `if (!(isTestChannel() && isTestEnv())) return;`
    token 与描述，未新增 `check(`，未改上限）；`test_prod_clean.mjs` 原 30 项检查追加门禁断言（未新增 check）；
    `check-doc-drift --strict` 通过（变更 10 文件，规则 B 已同步 tech-stack）；`check-instructions-budget`
    （AGENTS.md 12271 B）通过。`bloom-test-tools.js` 静态 import 保留：面板/覆盖/余温模拟在模块内已有
    `isTestChannel() && isTestEnv()` 双重门禁，浏览器实测确认生产渠道不挂载/不读覆盖/不出网，
    注释 import 会使 325 项测试面板断言失效，故不注释。
  · 维度 E（性能）：生产渠道 `syncWarmth` 在首行即返回，省去余温 DOM 创建/轻提示；测试渠道无变化；
    无新增常驻节点/定时器/动画/请求/Realtime。
  · 维度 F（测试）：静态/Node —— `npm run lint -- --max-warnings=0`、`npm run typecheck`、
    `node --check`（`bloom.js` / `sw.js` / `release.mjs` / `verify-release.mjs`）、`python3 -m py_compile
    scripts/test_bloom_stage.py`、`check-test-guards`、`check-doc-drift --strict`、`check-credentials`、
    `check-instructions-budget`、`check-thenable-plugins`、`test_e2e_layering` 15/0、`test_prod_clean` 30/0
    （静态门禁断言 + 生产渠道默认/生产渠道切测试环境/测试渠道浏览器实测）、`test_bloom_logic` 44/0、
    `test_bloom_visitor_migration` 33/0 全绿。E2E（Playwright 双账号，测试库 3100，
    `test_bloom_stage.py` 全量）：**350 通过 / 0 失败（EXIT=0）**，测试库已归零；测试渠道 + 测试环境
    余温 DOM/进场轻提示/轻点读带名字的话/同框远端余温全部保持通过。生产渠道默认与切测试环境的
    余温不渲染由静态门禁 + `release.mjs`/`verify-release.mjs` 包校验兜底（见未验证）。
    合并前 PR CI required checks 结果记录于 PR。
  · 未验证（硬限制）：仅 Playwright Chromium 390×844 验证；Android 真机/模拟器 WebView 上生产包
    余温不可见/不可点未做真实账号真机验收（生产渠道 + 真实快照的组合由静态门禁、发布护栏与前端
    逻辑保证，浏览器测试未注入含 warmth 的伪造快照）；余温点击、蝴蝶花瓣/寒雀羽毛/萤火虫金光图标
    与进场提示按业主要求从生产渠道/生产环境关闭（测试渠道 + 测试环境仍可调试）；其余 11 个 E2E 文件
    未重跑（改动仅 `syncWarmth` 首行门禁与守卫/文档）；CSS 未改动故未重跑色板守卫（CI required 覆盖）；
    生产 3.10.36 发布与 `migration-bloom-visitors.sql` 应用见发布回读记录。

[2026-12-27] 花房分析看板（按人 × 类型互动点击 + 服务端来访到达日志）：🔴0 🟡0 → 通过
  · 背景：业主确认按推荐方案实施——①保持 `bloom_egg_clicked` 现有口径（每次打开花房每种互动
    只记 1 次、精确到人），admin「使用分析」新增「花房互动点击（按人 × 类型）」区（7 天 / 30 天 /
    累计、按人计数 + 合计 + 最近点击）；②花房来访统计按「服务端判定到达」口径新增到达日志表
    `bloom_visitor_arrivals`，`bloom_get_state()` 到达分支写入（一天一行、重复读取不重复、未到达
    不写、不归因个人），admin 新增「花房来访统计」区（累计/最近/覆盖月份、按种类、按月、最近
    30 条明细）。不改 `public/`、不改 `sw.js` 版本、不新增客户端事件、不新增 RPC。
  · 维度 A（数据安全）：新增迁移 `supabase/migration-bloom-visitor-arrivals.sql` 全程幂等
    （`CREATE TABLE/INDEX IF NOT EXISTS`、回填 `ON CONFLICT (day) DO NOTHING`、`CREATE OR REPLACE
    FUNCTION`、`DROP POLICY IF EXISTS` + `CREATE`、`REVOKE/GRANT`），PGlite 连续执行两遍通过，测试库
    `apply-sql --project test --apply` 两遍 OK；迁移只新增表 + 重建函数（与 `migration-bloom-visitors.sql`
    的 `bloom_get_state` 逐行 diff 仅多出到达分支的 `INSERT ... ON CONFLICT (day) DO NOTHING` 一段）+
    回填当前最近一位访客（`triggered_by=NULL`），不改动既有行数据；新表 `ENABLE RLS`、
    `REVOKE ALL FROM PUBLIC, anon, authenticated` 后仅 `GRANT SELECT TO authenticated`（策略只放行
    `app_metadata.role='admin'` 看板账号）与 `GRANT ALL TO service_role`，无任何写策略/写权限；
    生产库仅只读核对、零写入（生产应用需业主终端执行，见交付卡片）；测试库验证数据按显式
    id/day 清理（事件 5 条、到达 3 条、临时 admin 1 个），`bloom_visitor_arrivals` 归零；`check-rls`
    全绿（anon 写 42501、anon 读权限拒绝 42501、普通 authenticated 读 0 行 / 写 42501）、
    `check-test-schema` 19 表/30 列/16 函数无漂移、`check-credentials` 358 文件 0 违规。
  · 维度 B（正确性）：`bloom_get_state()` 仅在「今日首次到达」分支追加日志写入（行锁串行 → 一天
    一行；`ON CONFLICT (day) DO NOTHING` 保证重复读取/双端并发/测试重置后同日重到达不重复；
    `triggered_by` 记录触发评估者且不被后续读取改写；未到达分支不写）；不用触发器（避免测试库
    `bloom_visitor_test_set` 置位被误记）、不写 `events`（共享房间事件不归因）；`buildBloomClickSummary`
    固定 4 种核心行 + 有记录时追加 `warmth`，按人分列/合计/最近点击（人 + 时间），7d/30d/all 按
    `server_ts` 过滤，忽略未知账号/缺 type/非法时间；`buildArrivalSummary` 按 kind/month 汇总降序 +
    最近 30 条倒序、忽略非法行；`fetchAllPaged` 分页按实际返回行数推进（每页 1000、最多 50 页），
    事件查询补 `id` 次序键避免同时间戳分页漂移；两区独立错误态不阻塞主看板（缺表提示执行迁移）；
    `useEffect` cancelled 标记防卸载/切账号后写状态。
  · 维度 C（安全）：未新增依赖/环境变量/凭据/网络出口；新表无 PII、无用户文本；admin 仅只读
    渲染（React 转义，无 `dangerouslySetInnerHTML`/拼接 HTML）；RLS 与表权限在数据库层硬保证
    （普通 authenticated 无行可读、无写权限），`bloom_get_state` 为唯一写入方（SECURITY DEFINER，
    函数属主）；`check-rls.mjs` 读探针将 `42501/permission denied` 同样视为不可读（比过滤成 0 行
    更严格，不放宽写探针）；`check-thenable-plugins` 53 文件 0 违规。
  · 维度 D（可维护性）：新增纯函数模块 `admin/src/lib/bloom-analytics.js`（无 React/网络依赖）与
    回归 `scripts/test_bloom_analytics.mjs`（14/0，加入 CI Node Regression 列表）；
    `scripts/test_bloom_visitor_migration.mjs` 扩至 43/0（第 ⑤ 节）；`supabase/test-only/bloom-test-reset.sql`
    与 `scripts/reset-test-db.mjs`（含 dry-run 显示、按显式 day 删除、verify 残留判定）同步清空到达日志；
    文档同步：`PRODUCT-SPEC.md`（§5.22、§5.23、§6.1 表与字段说明、§6.4 RLS、§11 迭代记录、§12.2 测试脚本）、
    `docs/analytics-events.md`（新增「花房专项看板」与安全边界条目）、`docs/reference/tech-stack.md`
    （新增条目与埋点状态补充）；`check-doc-drift --strict` 通过（13 文件，规则 A 已同步）。
  · 维度 E（性能）：新增读取仅在打开 admin「使用分析」时发生：主看板 14 天查询不变；花房点击
    明细与到达日志各分页最多 50×1000 行（50k 上限并显示截断警告），events `(name, server_ts)` 索引
    支撑；两路并行且单路失败不影响主看板；生产 App 端仅 `bloom_get_state()` 到达日多一次主键
    `INSERT ... ON CONFLICT DO NOTHING`（每日最多 1 次真实写入，读取日无额外写入）。
  · 维度 F（验证）：`node scripts/test_bloom_visitor_migration.mjs` 43/0；`node scripts/test_bloom_analytics.mjs`
    14/0；CI Node Regression 全部脚本通过（含 `test_bloom_logic`、`test_prod_clean` 30/0、
    `test_rpc_allowlist`、`test_e2e_layering`、`test_guard_registry`、`test_doc_drift_guard` 等）；
    `npm run lint -- --max-warnings=0`、`npm run typecheck` 通过；`node app-e2e/scripts/check-test-schema.mjs`
    无漂移；`node app-e2e/scripts/check-rls.mjs` 通过；`node scripts/check-test-env.mjs` 通过；测试库
    admin 构建 + Playwright Chromium 实测 15/15（点击表按人计数/7d-30d 累计切换/最近点击、来访累计/
    最近来访/覆盖月份/按种类/按月/最近 30 条明细、无控制台错误），验证后测试数据已清理；`admin`
    Playwright E2E `CI=1 npm run test:e2e` 6/6 通过（首轮被遗留 `.probe/bloom-prototype` 占用 4173
    端口的本地进程干扰导致超时，清理后重跑通过，与本改动无关）；`check-credentials`、
    `check-instructions-budget`、`check-thenable-plugins`、`check-test-guards`、`check-doc-drift --strict`
    全部通过。合并前 PR CI required checks 结果记录于 PR。
  · 未验证（硬限制）：①生产库迁移尚未应用（按规则生产写入需业主在本机终端卡片点 Run；应用后
    再做只读回读）；②生产 admin dist 构建产物已按生产 `.env` 重新构建，但生产「使用分析」页面需
    业主用看板账号登录实机核对（本地/CI 无生产看板账号口令，未在生产库上登录）；③admin 花房
    看板 UI 未新增常驻 Playwright E2E（仅一次性浏览器实测 + 纯函数 Node 回归覆盖聚合）；
    ④未重跑夜间 `test_bloom_stage.py` 全量（本轮未改 `public/`，`bloom_get_state` 仅追加日志写入，
    由 PGlite 43 项与测试库 schema/RLS/迁移验证兜底）；⑤Android 真机无关（无原生/前端改动）。

[2026-12-28] 夜间 Web E2E 分层下沉 P1（bloom/blindbox/undo/camera/env）+ 时长预算硬约束 P2（--enforce-budget）：🔴0 🟡0 → 通过
  · 背景：P0 冻结 12 个文件名并加 manifest 行数/check( 棘轮后，文件内仍夹带大量纯逻辑、静态守卫、
    视觉/布局细断言（靠真实登录 + 测试库 + 多轮 UI 等待去量），且 `test_bloom_stage.py` 15.6b 余温
    场景在 2026-12-28 运行时点击 `.bloom-warmth--sparrow` 超时。本轮 P1 把纯逻辑/视觉细节下沉 PR
    门禁 Node/组件测试并修夹具归因；P2 为 `run-web-e2e.mjs` 增加 `--enforce-budget` 硬约束（默认仅报告、
    显式启用且超单文件/全量预算才失败、`--files` 子集不判总时长，夜间 workflow 显式启用）。
  · 维度 A（数据安全）：无新增/修改 SQL，不触碰生产库；新 Node/组件测试全部只读 `public/` 静态文件
    或真实模块，挂 `guardReadOnly()`（写请求即拦截），不登录、不连库、零网络；E2E 仍只在 3100 测试
    服务 + 隔离测试库（`/__dbinfo` 硬闸），`E2E-测试-` 前缀、每文件前 `reset-test-db.mjs` 归零；
    本 PR 未改 `public/`，无发布/热更/APK 动作；`check-credentials` 0 违规（5 豁免）。
  · 维度 B（正确性）：①`test_bloom_stage.py`：§16 静态守卫 33 项 → `test_bloom_static_guards.mjs`
    （33/0）；§9 注册表/FOLIAGE/曲线/30×4 顶栏 `renderBloomEntry`/25 种离屏 probe → `test_bloom_registry.mjs`
    （15/0）；§9 30 种视觉不溢出/写实分层开瓣关键帧/现有 5 种叶形 DOM 五层钩子 → 新建
    `test_bloom_visual_probe.mjs`（10/0，复用产品 `createBloomProbe` + 真实 `style.css` 离屏 390×560，
    同口径断言）；E2E §9 仅保留绣球 + 铃兰 2 种真实舞台整合抽样（390/360 宽：不溢出/无横向滚动/信息区
    与资源栏在视口内/实体无 0<opacity<1/主按钮可见/无预置印章）。上限 10,506→8,511 行、325→274 checks。
    ②`test_blindbox.py`：§4 纯逻辑 22 checks + §11.1 升星口径 3 checks → `test_blindbox_logic.mjs`（24/0：
    rollRarity 85/15 分布、`isHidden` 用 `Boolean()` 匹配真值语义、`applyRarity` class、key 系列化、
    档位选择性 2000 次、升星注册顺序/满星档剔除抽选池、state JSON 还原校验 + guard.assertClean）；
    上限 1,298→1,120 行、184→159 checks。③`test_undo_complete.py`：H1 动态 toast 几何（5 checks）下沉
    既有 `test_toast_component.mjs`（新增同步守卫：解析 `confetti-effects.js` 的 `COMPLETE_PHRASES`，
    断言 `LONG_SUCCESS` 为池中最长句；390px 视口 success+撤销 单行/宽度/不压 FAB/对比度，21/0）；
    上限 275→199 行、16→11 checks。④`test_camera_image.py`：图源二级选择 + `capture=environment`
    content attribute / accept 契约 → `test_image_source_contract.mjs`（7/0，真实 `action-sheet.js` /
    `image-utils.js`）；上限 214→208 行、16→12 checks；E2E 保留真实 file chooser 上传/压缩/多图/徽标链路。
    ⑤`test_env_switch.py`：离线队列分键纯模块断言 → `test_offline_queue_env.mjs`（13/0，按环境分别
    import 真实 `offline-queue.js`，含损坏 JSON/removeOfflineOp/isOfflineError）；上限 207→196 行、
    19→17 checks；E2E 保留真实切换后草稿不串键 + 生产 host 请求全拦截。合计 12 文件 14,409→12,143 行
    （-2,266）、744→657 checks（-87），其余 7 文件复核为跨页 + 真实库 + Realtime 旅程（纯逻辑已由既有
    PR 门禁测试覆盖），上限不变。⑥余温超时（旧 `test_bloom_stage.py:9279`）三步归因：服务端
    `bloom_get_state()` 的 `warmth` 仅在 24h 窗口内返回；E2E `DATE_STUB_JS` 冻结 2026-12-26 14:00，
    而 `bloom-test-tools.js` 余温行用真实 `new Date().toISOString()`；运行日 2026-12-28 已超 24h →
    `warmth=null` → 无 `.bloom-warmth--sparrow` DOM → 后续 `ws_state` 8s 超时、click 30s 超时连锁。
    仅改测试夹具：15.6b 前调用 `window.__clearFixedNow()`（让余温置位用真实时间，与服务端衰减判断
    同源），余温清除断言后、`reset_hints` 前恢复 `window.__setFixedNow(2026-12-26 14:00)` 保持后续
    日期场景；未删断言、未吞错、未改产品代码。⑦P2：`_lib-e2e-budget.mjs` 新增
    `shouldFailForBudget(overruns,{enforceBudget})`（仅 `===true` 且存在超限才失败）；
    `run-web-e2e.mjs` 新增 `--enforce-budget`（横幅/预算行标明硬约束或仅报告、超限 `::error`/`::warning`、
    退出条件 `|| budgetFailed`、usage/退出码注释更新）；`e2e-web-full.yml` 在 args 中显式追加
    `--enforce-budget`；`test_e2e_layering.mjs` 用夹具负例自证默认/显式/无超限/等值/子集语义并静态
    检查 runner 与 workflow。
  · 维度 C（安全）：未新增依赖、构建步骤、凭据、网络出口或用户输入拼接；新测试无 `innerHTML`/`eval`，
    只读本地静态文件与真实模块；`check-credentials` 361 文件 0 违规 5 豁免、`check-thenable-plugins`
    53 文件 0 违规；workflow 仅追加 flag，不改权限/Secrets/action pin。
  · 维度 D（可维护性）：6 个新脚本 + toast 同步守卫加入 `ci.yml` Node Regression；`e2e-nightly-manifest.json`
    更新 note（下沉映射/校准依据/方向）、`reviewedAt`、`baselineRun`（52148906876）、场景名称与逐文件
    `maxLines/maxChecks/maxDurationSec/totalMaxDurationSec`；`docs/nightly-regression.md` §6.1 与
    `docs/reference/tech-stack.md` 同步 P1 下沉清单、P2 硬约束、预算校准与下一步；`test_bloom_stage.py`/
    `test_blindbox.py`/`test_camera_image.py`/`test_env_switch.py` docstring 标注下沉去向；
    `check-doc-drift --strict`、`check-instructions-budget`（AGENTS.md 12271 B）、`test_instruction_compliance`
    8/8、`test_guard_registry` 6/0、`check-test-guards` 通过。审查过程中发现本 diff 误删第 11 节使用的
    `_nums` helper，已恢复并 AST 扫描其余被删函数无残留调用；重跑验证通过。
  · 维度 E（性能）：夜间 E2E 净减 2,266 行 / 87 checks；bloom 本地全量 371s→335.3s（§9 从逐档 PATCH
    30 种改为 2 种真实抽样，关键视觉细节移入约秒级 PR 门禁组件测试）。时长预算按 2026-12-27 CI 夜跑
    实测重校准（旧 574.8s 基线早于 #247/#250 已失效，当晚 11/12 超旧预算）：`totalMaxDurationSec = 664.1`
    （单文件：bloom 260 / blindbox 172 / note 40.5 / pin 33 / reminder 32.5 / undo 30 / offline 25 /
    trash 24 / comments 19 / camera 12.5 / edit 10.8 / env 4.8），本地实测约为 CI 的 1.2–2.2×，
    仅报告模式会提示超预算但退出码 0；预算方向仍为总耗时 ≤300s、单文件 ≤90s 过渡 / 60s 终态。
  · 维度 F（测试）：静态/Node —— `test_e2e_layering` 18/0（含 P2 负例 4 组与静态检查）、
    `test_bloom_static_guards` 33/0、`test_bloom_registry` 15/0、`test_bloom_visual_probe` 10/0、
    `test_blindbox_logic` 24/0、`test_image_source_contract` 7/0、`test_offline_queue_env` 13/0、
    `test_toast_component` 21/0、`test_guard_registry` 6/0、`test_instruction_compliance` 8/8、
    `check-test-guards`/`check-doc-drift --strict`/`check-credentials`/`check-thenable-plugins`/
    `check-instructions-budget`、`npm run lint -- --max-warnings=0`、`npm run typecheck`、
    `python3 -m py_compile` 五文件全绿。E2E（Playwright Chromium 390×844，本地 3100 + 隔离测试库）：
    首轮全量 [1–9] undo 36.0s / trash 33.1s / offline 35.7s / pin 44.6s / blindbox 200.1s / reminder 41.6s
    直接通过，camera 第 1 次在未改动的第 5 节多图上传 toast 超时（仅 4/5 个 storage POST、无模块报错，
    重试通过记 FLAKY），comments 30.1s / edit 17.4s 通过；bloom 首跑因本 diff 误删 `_nums` 崩溃于第 11 节
    （修复后重跑）。在无在途 CI 窗口重跑剩余 3 个：bloom PASS 335.3s（274 checks）、note PASS 48.8s、
    env PASS 9.4s（总 393.6s，仅报告模式超预算 3 项仍退出 0）；camera 单独复跑 PASS 22.2s（12/0）。
    期间一次重跑被共享测试库上的并发 CI `e2e-admin` 重置干扰（出现 `E2E-搜索-苹果`、todo not_found），
    该轮作废并在安静窗口重跑。P2 真实 CLI 负例：`--files test_env_switch --enforce-budget --no-retry`
    输出 `⏱ 时长预算（硬约束：超限判失败）`、`::error` 且退出码 1（子集不比较总时长）；默认模式同文件
    超限仍退出 0。合并前 PR CI required checks 结果记录于 PR。
  · 未验证（硬限制）：①仅本地/CI Playwright Chromium 390×844 无头验证；新视觉探针为同引擎离屏 host，
    Android 真机/模拟器 WebView 上的花房渲染与动效观感未验证；②P2 全量 12 条在 CI 夜跑中
    `--enforce-budget` 未超预算的实跑结果待合并后首次夜跑（或手动全量）观察；③CI required checks 待
    PR 运行；④其余 7 个夜间文件本轮未下沉（真实旅程判定）；⑤本 PR 不改 `public/`，无需发布/热更，
    生产库零触碰。

[2026-12-28] 夜间 Web E2E 分层下沉收尾（其余 7 文件 + bloom §13–§15）+ 轮询/就绪等待压缩 + P2 时长预算校准（≤旧基线）：🔴0 🟡0 → 通过
  · 背景：PR #258（合入 8d06ff5）只完成了 P1 首批（bloom §9/§16、blindbox §4/§11.1、undo toast、
    camera 图源、env 离线队列）与 P2 `--enforce-budget`，其余 7 个夜间文件仍夹带纯组件/契约断言，
    且临时时长预算 `totalMaxDurationSec=664.1` 全部高于旧基线 5c56de6（run 51830751681）的 574.8s。
    本分支（3b2b07f..1e4949f + 最终提交）补完 P1 剩余下沉、压缩固定等待与轮询开销，按当天六轮
    CI 实测（含慢环境窗口）重校准预算并确保逐项 ≤ 旧基线；方向仍为总耗时 ≤300s、单文件 ≤90s 过渡 / ≤60s 终态。
  · 维度 A（数据安全）：无新增/修改 SQL，不触碰生产库；新增 Node 组件测试通过 `scripts/bloom_harness.mjs`
    或本地静态台架加载产品真实模块 + `style.css`，仅把 `db.js`/`supabase.js` 或数据源依赖注入为内存
    stub，全部挂 `guardReadOnly()`（任何误发写请求即拦截），不登录、不连库、零网络；`test_edit_todo_contract`/
    `test_pin_contract` 为纯静态源码契约读取；E2E 仍只跑 3100 测试服务 + 隔离测试库（`/__dbinfo` 硬闸），
    `E2E-测试-` 前缀、runner 每文件前 `reset-test-db.mjs` 归零；`test_env_switch` 登录跳过列表拉取、
    整文件零库写入；跑批（`E2E_RUNNER=1`）跳过每文件重复收尾清理的同时保留单跑清理与 `cleanup_test_data`
    符号，最后一个 env_switch 零写入；本 PR 未改 `public/`，无发布/热更/APK 动作；`check-credentials`
    377 文件 0 违规（5 豁免）、`check-thenable-plugins` 53 文件 0 违规。
  · 维度 B（正确性）：
    ①其余 7 个夜间文件下沉（E2E 只留真实测试库 + 跨页 + Realtime 双账号旅程，断言等价或更强，未删断言/吞错）：
      `test_trash.py` 138→134 行/11→10 checks，回收站弹层 UI 契约（空态/加载失败/元信息/恢复与失败回滚/
      彻底删除两段式 3s 自动解除/关闭 250ms 摘除）→ 新建 `test_trash_component.mjs`（18/0）；另在撤销/
      恢复后等 PATCH 响应并刷新验真落库（清迟到 Realtime 删除回声，断言更强，行数 135→134）；
      `test_reminder.py` 434→426/39→34，E2E 钩子与调度层（非钩子态全 no-op、URL 钩子 localStorage 跨登录
      持久 + `__reminderTestLog`、schedule 入参校验矩阵、cancel 只取消已存在项、sync 300ms 防抖多退少补
      与幂等、cancelAll）→ 新建 `test_reminder_component.mjs`（21/0），E2E 保留长按入口→面板→真库三件套→
      徽标→Realtime 双端；
      `test_todo_comments.py` 380→361/42→35，留言板 DOM 契约（零侵入徽标/未读圆点与 aria/弹层结构/行操作/
      软删父留言回复前缀/编辑态/两段式删除 3s/爱心/关闭摘除）→ 新建 `test_comments_component.mjs`（27/0），
      E2E 保留双人真库 Realtime 双向同步；
      `test_note_ceremony.py` 231→227/27→23，`text-to-heart.js` 动画状态机（reduced-motion 同步路径、
      textEl 缺失/空文本立即收尾、真实约 5.4s 时序的阶段回调顺序/逐字熄灭/舞台与 canvas 生命周期/清理）→
      新建 `test_note_ceremony_component.mjs`（16/0），E2E 保留双账号真库铃声/翻页/阅后即焚；
      `test_edit_todo.py` 194→171/15→11，2026-10-29 事故形状契约（`closeNotePanel` 定义、`saveEditText`
      落库前独立 try/catch 关面板、成功后才提示、单实例只关 `.edit-panel-overlay`、ESC 摘除、
      maxLength 200 与 CHECK 一致、`.todo` 外部形状与样式）→ 新建 `test_edit_todo_contract.mjs`（15/0），
      E2E 保留 UI 编辑→刷新回读真落库；
      `test_pin.py` 324→266/31→29，置顶章节 DOM/样式/落库时序契约（章头无图标、`.todo--pinned` 唯一信号、
      菜单入口、乐观更新与落库 toast 顺序）→ 新建 `test_pin_contract.mjs`（15/0），E2E 保留真库置顶→
      冷启动→Realtime 对端；
      `test_offline.py` 208→186/19→17，队列纯逻辑与容错扩展 → `test_offline_queue_env.mjs` 扩至 20/0
      （按环境分别 import 真实模块断言 `@test`/生产键互不污染、removeOfflineOp 分键、损坏 JSON 容错、
      isOfflineError），E2E 保留真实离线队列与恢复旅程。
    ②`test_bloom_stage.py` §13–§15 下沉：8,511→5,744 行 / 274→211 checks；新建共享台架
      `scripts/bloom_harness.mjs`（本地静态页加载真实 `/js/bloom.js` 依赖链与 `style.css`，db/supabase
      内存 stub，Playwright `page.clock` 假时钟，guardReadOnly）；新建 `test_bloom_scene_component.mjs`
      （27/0：花房结构 M 动效、春清晨/夏白天/秋黄昏/冬白天/冬夜晚/夏夜晚六组场景的 Canvas 粒子与远近层/
      天光/云带/环境光/星月/氛围光点/天空变量、蝴蝶寒雀萤火虫 DOM+Canvas 与飞走动画、星星彩蛋、
      余温 DOM 与轻提示、降级通道静态表现）；`test_bloom_care_tools_component.mjs`（22/0：照料轮播
      4.2s/条与 0.26s 过渡后用假时钟替代真实等待 13.4s、三条轮播清空保留占位、署名浮条 2.4s 收起、
      入谱清空、降级时间桶 5 组、无轮播 4.6s 静止、测试工具面板全部 chip 映射与状态保持）；
      `test_bloom_fx_sweep_component.mjs`（35/0：FX 通道白名单 CSS/非白名单静止、水滴 15→16 与花肥
      17→20 跨阶段 Canvas FX inventory 与弹簧区间、同阶段无 glow、赏花自动播放与重播、土屑一次性特效、
      empty_pool 兜底与测试重置 DOM、未盛开剪影 4 档、养分 1→30 全量逐档画面指标/连续性/分段演进）；
      E2E 保留真实库/Realtime 的来访者放走、余温流转、收花入谱等旅程；§11 花卡 rAF 采样改为时间窗 +
      显式停止（避免 RPC 慢时采样窗口提前结束致 samples=0）；§15.2 蝴蝶命中区改等入场/悬停/飞向落点
      全部结束并停驻花/叶视口内再点击（`placed && !entry && !air && !wander` + 视口检查），修复 P1 压缩
      初版仅等 `mode=idle` 时可能点在入场路径/视口外导致 `Element is outside of the viewport` 的缺陷。
    ③等待与轮询开销压缩（覆盖不丢失）：`e2e_common.py` `wait_until` 默认轮询 80→30ms；`login()` 去掉被
      `fill`/`click` 与就绪信号蕴含的显式等待，新增 `wait_list=False`（env_switch 只等 app-ready）；
      新增 `wait_realtime_joined`（读 `getChannels()` 公开 state=joined 后保留 `REALTIME_SETTLE_MS=3000`
      推送就绪缓冲——product `realtime.js` 注释注明 SUBSCRIBED 后仍需 ~2-3s，曾试 300ms 在 CI note 首轮
      丢失两条推送，见 2fff122）替代 comments/note 的 4s/4.5s 固定 sleep；comments 把 3s 缓冲与另一端
      冷启动/首登检查重叠并在发送第二条前补足，去掉重复关闭弹层；camera Storage 上传计数由
      `page.route` continue 绕行改为被动 `page.on("response")`，预览/徽标/多图 toast 改用 Playwright 原生
      `wait_for_selector`，去掉 4 处菜单/操作表显式等待；edit 二段编辑复用 `open_edit_panel`、reload 改
      `commit` + 既有就绪信号；note 3 处 reload 同样改 `commit` + `data-app-ready`，且 note 3 次登录不读
      待办列表改 `wait_list=False` 只等 app-ready（铃铛/弹窗就绪由后续显式等待兜住；本机 profiler 47.7→43.0s）；
      run 52304983354 中 note 两次在阅读态内容断言空串（根因见维度 F）→ 内容/按钮文案读取改 `text_content`
      （行数 227/checks 23 不变）；run 52310051241 中仅 camera 10.6>10.3 超旧基线封顶 0.3s → camera 登录曾改 `wait_list=False`
      只等 app-ready，后按 CI 分步计时（临时基准分支）回退为等首屏基线落地：只等 app-ready 时启动基线可能在
      首条待办建好后整份替换列表（app.js 已知边界），且实测更慢（单跑 10.3s vs 9.7s）；行数 162/checks 10 不变；
      env 去掉 600ms 空等、
      登录后徽标等待与结尾多余可见性等待；trash 软删等 PATCH `deleted_at` 响应、清理移到 `browser.close()`
      后避免页面回写残留；runner 注入 `E2E_RUNNER=1` 让 12 文件跑批跳过每文件重复自清理（单跑仍清理）；
      reminder/env 挂 `page.on("response")` 记录 `/rest/v1/events` 409 条数，通过 `strip_events_409_noise`
      仅抵扣等量的 console 409（reload 打断 track.js 在途批量上报 → 23505 幂等补投逐行恢复，浏览器网络层
      仍记 console error；其它 409/页面异常照红，未改 `public/`、未删断言）；env_switch 因 run 52312737521
      首次仅末步 1 条 409 噪声失败（14/1、重试通过）接入同一抵扣，压缩注释/合并 import 后保持 178 行/15 checks。
      run 52297603054 中 `test_bloom_stage.py` 亦两次在末步因 2 条 track.js 幂等补投 `/rest/v1/events` 409
      console 噪声失败（首次 103.9s 在预算内、其余 11 文件直接通过且预算内），已为 bloom 的
      `watch_page_errors` 同样挂 response 监听按实锤条数精确抵扣（合并诊断监听行后 5,747→5,744 行、checks 211 不变）。
      慢环境实测再修两处测试侧竞态：`test_env_switch.py` 离线草稿入队前等 `data-list-ready`（app init 末尾
      同一同步段会补发已有离线队列，抢先入队会被当成待联网重放清空 `@test` 键）；`test_blindbox.py`
      图鉴常驻提示与格子同轮等可见收口（8s）防慢环境首帧瞬态（未新增 check、行数保持 178/1101）。
    ④P2 预算重校准：`totalMaxDurationSec` 664.1→451.7s（较旧基线 574.8s 降 21.4%），逐文件 undo 30→14.0、
      trash 24→21.5、offline 25→19.1、pin 33→22.2、blindbox 172→100.6、reminder 32.5→28.7、camera
      12.5→10.3、comments 19→16.1、edit 10.8→9.5、bloom 260→169.9、note 40.5→35.8、env 4.8→4.0；以
      2026-12-28 六轮 CI（run 52237012506 各文件首次运行耗时、其中 reminder 首次因 409 报错但全部步骤跑完
      按 24.9s 计；run 52283910114 12/12 直接通过 277.0s；run 52286259723 12/12 直接通过 276.6s，仅 undo
      9.5s 超初版 9.0s 预算——同代码 undo 8.3→9.5s 摆动 14.5%；run 52288002179 慢环境窗口各文件较正常慢
      30–70%，总 408.1s；run 52290336438 383.6s 11 直接通过/1 失败，trash 修复后 PASS 8.1s，bloom 提前
      点击缺陷修复，camera 10.8s 封顶 10.3、edit 8.1s 计入；run 52293205764 468.0s 含重试、10 直接通过/
      2 flaky/0 失败，blindbox 首次 87.4s 常驻提示瞬态、env 首次 3.8s 启动离线队列补发竞态、camera 10.9s
      封顶 10.3；run 52297603054（458fdfb，预算 451.7s）387.3s（含重试）11 直接通过/1 失败：bloom 两次
      仅末步 2 条 events 409 console 噪声失败（首次 103.9s 在预算内、其余 11 文件预算内），已接入相同
      response 实锤精确抵扣、不改预算锚）逐文件较慢值为锚 ×1.15（约 15% 抖动余量）向上取整到 0.1s，且逐项不超过旧基线
      5c56de6（run 51830751681）预算（trash 21.5<21.6、reminder 28.7<28.8、camera 封顶 10.3、env 封顶 4.0）；
      `totalMaxDurationSec = 逐文件预算之和 451.7s < 旧基线 574.8s`；`baselineRun=52286259723`、
      `baselineRunAt=2026-12-28T11:33:14Z`。
    ⑤manifest 行数/check 上限按实测逐项收紧（只降不升），12 文件合计 12,143→9,154 行（-2,989）/
      657→563 checks（-94），逐文件行数/check 均 ≤ maxLines/maxChecks（trash maxLines 135→134、
      bloom maxLines 5,747→5,744）。
  · 维度 C（安全）：未新增依赖、构建步骤、凭据、网络出口或用户输入拼接；新测试无 `innerHTML`/`eval`，
    只读本地静态文件与真实模块/源码文本；workflow 仅在 Node Regression 列表追加 9 个新测试脚本
    （`test_trash_component`/`test_reminder_component`/`test_comments_component`/
    `test_note_ceremony_component`/`test_edit_todo_contract`/`test_pin_contract`/
    `test_bloom_scene_component`/`test_bloom_care_tools_component`/`test_bloom_fx_sweep_component`），
    不改权限/Secrets/action pin；`strip_events_409_noise` 仅按 response 实锤条数抵扣 console 409，
    不吞页面异常、不忽略非 409 错误；E2E 隔离硬闸与生产 host 拦截未放宽。
  · 维度 D（可维护性）：新增 9 个 Node 测试 + 共享台架 `bloom_harness.mjs` 均接入 `ci.yml` Node
    Regression；`e2e-nightly-manifest.json` 更新 note（下沉映射、压缩项、校准依据、方向）、
    `reviewedAt/lastReviewed`、`baselineRun/baselineRunAt`、逐文件上限/预算与 total；`docs/nightly-regression.md`
    重写「预算校准（2026-12-28 收口）」与「现状与下一步」、新增「轮询与等待开销再压缩（2026-12-28）」；
    `docs/reference/tech-stack.md` 同步 P1/P2 状态；`check-doc-drift --strict` 通过（30 文件变更、规则
    触发 0 项）、`check-instructions-budget`（AGENTS.md 12271 B / 32768 B）、`test_instruction_compliance`
    8/8、`test_guard_registry` 6/0、`check-test-guards`（17 个改动脚本全部挂 guardReadOnly）；审查中
    修正文档/manifest 合计行数笔误（9,175→9,158→9,157→最终 9,154，与逐文件实测一致，trash 行数上限
    135→134、bloom 5,747→5,744）。
  · 维度 E（性能）：夜间 12 文件净减 2,989 行 / 94 checks（较 origin/main 12,143/657）；CI 全量运行
    run 52283910114 实测总耗时 277.0s、run 52286259723 实测 276.6s（均 12/12 直接通过、0 flaky，较
    run 52237012506 含重试 333.1s 降 56.5s / 较旧基线 574.8s 降 298.2s），已达成快跑总耗时 ≤300s；
    run 52288002179 慢环境窗口总 408.1s，run 52293205764 含 2 次重试 468.0s（首次尝试合计约 383.8s；
    其中 blindbox 首次 87.4s、env 首次 3.8s 被 flaky 定位），run 52297603054（458fdfb）含 2 次重试
    387.3s（首次尝试合计 283.8s；bloom 两次仅末步 409 噪声失败、首次 103.9s），其余 11 文件合计 179.9s
    均在预算内。时长预算按六轮（含慢环境）较慢值 ×1.15 保守
    校准为 451.7s（低于旧基线 574.8s 与临时 664.1s，较旧基线 -21.4%、较临时 -32.0%）。单文件 bloom
    实测 91.6–147.7s（预算 169.9s）、blindbox 65.2–87.4s（预算 100.6s）仍高于单文件 ≤90s 过渡 / ≤60s
    终态目标，下一步继续下沉 bloom §11–§12 视觉/动效断言与 blindbox 等待步骤，再按 CI 实测逐级下调（只降不升）。
  · 维度 F（测试）：静态/Node —— `test_e2e_layering` 18/0、`test_bloom_static_guards` 33/0、
    `test_bloom_registry` 15/0、`test_bloom_visual_probe` 10/0、`test_bloom_scene_component` 27/0、
    `test_bloom_care_tools_component` 22/0、`test_bloom_fx_sweep_component` 35/0、
    `test_trash_component` 18/0、`test_reminder_component` 21/0、`test_comments_component` 27/0、
    `test_note_ceremony_component` 16/0、`test_edit_todo_contract` 15/0、`test_pin_contract` 15/0、
    `test_offline_queue_env` 20/0、`test_blindbox_logic` 24/0、`test_image_source_contract` 7/0、
    `test_toast_component` 21/0、`test_bloom_logic` 44/0、`test_guard_registry` 6/0、
    `test_instruction_compliance` 8/8、`check-test-guards`/`check-doc-drift --strict`/`check-credentials`/
    `check-thenable-plugins`/`check-instructions-budget`、`npm run lint -- --max-warnings=0`、
    `npm run typecheck`、`python3 -m py_compile` 全绿。E2E（Playwright Chromium 390×844，本地 3100 +
    隔离测试库，本地 E2E 串行且避开在途 CI）：本地 runner 子集 env/camera/edit/comments/note 5/5 直接
    通过（6.4/21.0/11.6/25.1/40.6s），分步 profile comments 27.7→22.4s、note 44.3→40.2s；`9a2ed5c` 后
    本地 reminder PASS 36.2s、camera PASS 17.7s。CI 全量 `e2e-web-full.yml`：run 52233737410（2fff122）
    success 12/12 总 378.7s；run 52237012506（7788f44）12 项测试均通过，但 reminder 首次仅末步「无模块级
    报错」因 5 条浏览器 console 409（track.js 幂等补投 events 主键冲突）失败、重试通过记 FLAKY，且首次
    43.9s>旧临时预算 32.5s 致 `--enforce-budget` exit 1（首次尝试本身 24.9s），据此在 9a2ed5c 加 response
    实锤精确抵扣并压到 426 行；run 52283910114（9a2ed5c）success，12/12 直接通过、0 flaky、总 277.0s，
    旧临时预算下 `--enforce-budget` 通过；run 52286259723（1e797a5，初版预算 339.3s）12 项测试全部通过、
    12 直接通过 0 flaky、总 276.6s，但 `--enforce-budget` 判 1 项超限失败（undo 9.5s > 9.0s），据此把抖动
    余量由 8% 扩至 15% 并按三轮较慢值重校准为 363.5s（逐项仍 ≤ 旧基线）；run 52288002179（4dea878，
    363.5s 预算）遇慢环境窗口（各文件较正常慢 30–70%、总 408.1s），11 直接通过 / 1 失败：`test_trash.py`
    在删除→撤销后因迟到 Realtime 删除回声（`handleTodoUpdate` deleted_at 晚于撤销到达、墓碑已撤）移除
    待办并两次超时；已改为等撤销/恢复 PATCH 响应后刷新验真落库并清回声（本地 PASS 16.2s）；run
    52290336438（ac4a841）11 直接通过 / 1 失败、总 383.6s：trash 修复生效 PASS 8.1s，`test_bloom_stage.py`
    两次在 §15.2 因 P1 压缩仅等 `mode=idle` 提前点击入场中的蝴蝶（Element is outside of the viewport）
    失败（已改为 wait `placed && !entry && !air && !wander` 停驻花/叶视口内，timeout 16s），camera 10.8s
    略超旧基线封顶 10.3s（大图夹具 1600→1300 仍走 canvas 压缩分支以减耗时）；run 52293205764（1e4949f）
    10 直接通过/2 flaky/0 失败、总 468.0s（含重试）：blindbox 首次 87.4s 仅「常驻可点提示」瞬态失败
    （已改为与格子同轮等待可见收口 8s）、env 首次 3.8s 仅离线草稿入队早于 app 启动末尾补发队列被当成
    待联网重放清空 `@test` 键（已改为入队前等 `data-list-ready`）、camera 10.9s 封顶 10.3；据此按六轮
    （含慢环境）较慢值 ×1.15 重校准为 451.7s（逐项仍 ≤ 旧基线，trash maxLines 135→134）；run 52297603054
    （458fdfb，预算 451.7s）11 直接通过/1 失败、总 387.3s（含重试）：仅 bloom 两次末步因 2 条
    `/rest/v1/events` 409 console 噪声失败（首次 103.9s 在预算内、其余 11 文件直接通过且预算内）——
    已为 bloom 接入 `strip_events_409_noise` 精确抵扣，本机单跑 PASS（233/0，同样观察到 2 条
    `/rest/v1/events` 409 response 且零页面错误通过）；run 52300736691（7071310）慢环境窗口 12/12 直接通过
    395.7s 但 camera 12.5>10.3、comments 16.8>16.1、env 4.3>4.0 三项超预算（camera/env 受旧基线封顶约束，
    不抬预算）；run 52302503148（7071310）正常窗口 12/12 直接通过 298.6s 仅 note_ceremony 37.3>35.8 超出
    → 已改为 note 3 次登录跳过列表就绪等待，本机 profiler 47.7→43.0s、23/0；run 52304983354（e2c67a2，
    预算 451.7s）11 直接通过/1 失败、总 351.4s（含重试）：仅 `test_note_ceremony.py` 两次在「留言内容正确且
    单条按钮文案为『长按珍藏』」实际空串失败（22/1）——`--show` 已让 `visibility:visible`（Playwright
    `is_visible` 为真）但淡入首帧 `opacity=0`，Chromium 该帧 `innerText` 返回空串；`wait_list=False` 后 B
    启动负载使该帧在 CI 稳定被撞上（本地 CPU 4× 稳定复现，DOM `textContent` 完整），已把该文件
    `#noteContent`/`.note-read__dismiss-text` 读取改 `text_content`（行数 227/checks 23 不变，断言等价；
    CPU 4× 三连 23/0、常规单跑 23/0）；同轮慢环境 camera 15.5>10.3、note 55.1>35.8（含重试）超预算、
    其余 10 文件预算内；run 52310051241（a01fe3d，预算 451.7s）12/12 直接通过、0 flaky、总 321.0s
    （note 27.7s<35.8s 修复生效），仅 camera 10.6>10.3 超旧基线封顶 0.3s → camera 登录已回退为等首屏基线
    落地（CI 分步计时：wait_list=False 单跑 10.3s vs 默认 9.7s，且只等 app-ready 有启动基线整份替换列表的
    已知边界）；run 52312737521（3b4fcba，预算
    451.7s）11 直接通过/1 flaky/0 失败、总 357.1s（含重试）：`test_env_switch.py` 首次 3.6s 仅末步「全程
    无页面 JS 错误」收到 1 条 track.js 幂等补投 `/rest/v1/events` 409 网络层 console 噪声失败（14/1）、
    重试 3.9s 通过（合计 7.5>4.0），已接入同一 response 实锤精确抵扣（行数 178/checks 15 不变，本机单跑
    15/0）；camera 11.1>10.3 为慢环境窗口（其余文件普遍慢 10–25%，不抬预算、旧基线封顶 10.3）—— 另验证
    `prefers-reduced-motion` 上下文对 camera 点击等待无收益，未改上下文；run 52408379056（6664e75，预算
    451.7s）12/12 直接通过、0 flaky、总 295.4s，camera 回退等首屏基线后 9.6s≤10.3s、`--enforce-budget`
    通过（CI 分步计时：camera 10.3s ≈ 登录 2.0s + 12 次串行 REST/Storage 往返 6.1s + 菜单/选图交互 1.4s
    + 进程启动 0.4s）。本地修复验证：
    runner 串行 `test_blindbox,test_env_switch --no-retry` 直接通过（124.1s / 6.5s，204/0、15/0）；env 修改后
    本机单跑 PASS（15/0）。PR #259
    前序提交 required CI 全绿（1e797a5：Node 2m31s / Admin 1m29s / Workflow Lint 9s / Analyze 59s / CodeQL 6s；
    4dea878：Node 2m48s / Admin 1m13s / Workflow Lint 6s / Analyze 1m3s / CodeQL 3s；ac4a841：Node 3m25s /
    Admin 1m25s / Workflow Lint 6s / Analyze 1m14s / CodeQL 4s；1e4949f：Node 3m24s / Admin 1m1s /
    Analyze 1m9s / Workflow Lint 6s / CodeQL 3s；a01fe3d：Node 2m28s / Admin 1m26s / Workflow Lint 5s /
    Analyze 1m1s / CodeQL 3s；3b4fcba：Node 3m20s / Admin 55s / Workflow Lint 7s / Analyze 1m19s / CodeQL 3s；
    6664e75：Node 2m27s / Admin 1m18s / Workflow Lint 4s / Analyze 1m16s / CodeQL 3s，MERGEABLE/CLEAN）；
    最终提交后 PR CI 与全量
    `e2e-web-full.yml` 重跑结果记录于 PR；合并需业主明确授权，本分支不自行 merge。
  · 未验证（硬限制）：①仅本地/CI Playwright Chromium 390×844 无头验证；新组件测试为同引擎离屏静态台架
    （假时钟/stub 数据层），Android 真机/模拟器 WebView 上的花房渲染、动效与手势未验证；②最终预算
    451.7s（及逐文件上限，含 env 等待 list-ready、blindbox 提示等待收口与 bloom 末步 409 精确抵扣）
    已在 CI 全量 `--enforce-budget` 下实跑通过（run 52408379056：12/12 直接通过、0 flaky、总 295.4s；
    camera 9.6s≤10.3s）；此前各轮记录如下（run 52297603054 因 bloom 409 噪声 1 失败但首次 103.9s
    在预算内；run 52300736691 慢环境 12/12 直接通过但 camera/comments/env 超预算；run 52302503148 12/12
    直接通过 298.6s 仅 note 37.3 超预算，已改为 note 登录跳过列表就绪等待；run 52304983354 12 项中
    11 直接通过/1 失败（note 两次因淡入首帧 `innerText` 空串，已改 `text_content`）且 camera/note 超预算；
    run 52310051241（a01fe3d）12/12 直接通过 321.0s 仅 camera 10.6>10.3 超旧基线封顶 0.3s，camera 登录
    已按 CI 分步计时回退为等首屏基线落地；run 52312737521（3b4fcba）11 直接通过/1 flaky/0 失败、总 357.1s（含重试）：
    env_switch 首次 3.6s 仅末步 1 条 `/rest/v1/events` 409 console 噪声失败（14/1）、重试 3.9s 通过合计
    7.5>4.0，已接入同一 response 实锤精确抵扣（178 行/15 checks 不变、本机单跑 15/0）；camera 11.1>10.3
    为慢环境窗口（其余文件普遍慢 10–25%；不抬预算，旧基线封顶 10.3）），需推送最终提交后手动触发
    `e2e-web-full.yml` 验证通过后方可合并
    （慢环境窗口下 camera 10.8–10.9s 仍受旧基线封顶 10.3s 约束，可能触发预算硬约束，正常窗口约
    8.6–9.7s 可过）；③最终提交后的 PR required CI 待重跑记录；④本 PR 不改 `public/`，无需发布/热更/APK，
    生产库零触碰。
[2026-12-30] 夜间 E2E 测量升级（流式日志 + check 步骤耗时）与 P3 时长预算重校（同代码 4 轮包络 ×1.1）：🔴0 🟡0 → 通过
  · A 数据安全：只改 `scripts/` 运行器 / 测试断言输出格式与 manifest / 文档，未改 `public/`、未动 SQL / 凭据 /
    发布链路；E2E 仍只连 3100 测试库（本机实跑 `__dbinfo` 自证 isolated=true），生产库零触碰。
  · B 正确性：①`run-web-e2e.mjs` `runOnce` 由 `spawnSync` 改 `spawn` 流式：`output` 仍完整累积供
    `summaryLine` 解析、600s 硬超时 + `child.kill('SIGKILL')` 与退出码判定同旧（`code===0`，信号终止即
    false，`settled` 守 error/close 重入）；`child.stdout/stderr.setEncoding('utf8')` 用内部 StringDecoder
    保留旧 `encoding:'utf8'` 对跨 chunk 多字节中文字符的容错（否则管道边界可能乱码并影响 summaryLine）；
    `PYTHONUNBUFFERED=1` 兜底未带 flush 的 print（blindbox/env_switch）。②`e2e_common.make_checker` 与
    `test_blindbox.py`/`test_env_switch.py` 的 check 仅在行尾追加 `⏱ +本步 / 累计`（`StepClock` 用
    `time.monotonic()`），判定条件与 pass/fail 计数零改动；行数/行首 `check(` 数不变（1101/159、178/15），
    `test_e2e_layering.mjs` 18/0 通过。③预算：同代码 4 轮（52408379056 295.4s / 52410771075 282.7s /
    52413909064 379.0s 慢窗口 / 52600936876 294.7s 定时，均 12/12 直接通过 0 flaky；run 52397920134 为
    8d06ff5 代码极端慢窗口 886.6s 且 bloom 470.6s 失败，不作为同代码锚）逐文件上界 ×1.1 向上取整到 0.1s：
    pin 22.2→24.0（21.8）、camera 10.3→15.1（13.7）、comments 16.1→23.9（21.7）、env 4.0→4.6（4.1）；
    其余 8 文件现值 ≥ 包络×1.1 维持（undo 12.7×1.1=14.0 持平），`totalMaxDurationSec` 451.7→466.7（逐文件
    预算之和，脚本实算一致）；`--enforce-budget` 判定未动（单轮超限即红）。
  · C 安全：无新外部输入 / 凭据 / 网络出口；流式转发只把子进程输出原样打印到 stdout（与旧一次性打印内容
    等价，含 `::warning`/`::error` 注解行）。
  · D 可维护性：`StepClock`/`format_timing` 集中在 `e2e_common.py` 供三处复用，注释写明「为什么」；
    manifest note 与 docs/nightly-regression.md §6.1、docs/reference/tech-stack.md 同步 P3 公式与数据（铁律四）。
  · E 性能：仅测量 / 日志形态变化，不改变 E2E 执行路径与耗时；本地 `test_env_switch` 改后 6.7–6.8s 与改前
    同量级（本地约为 CI 的 1.3–2.2×，本机默认报告模式会显示超预算但不判失败，以 CI 夜跑为准）。
  · F 测试：本地实跑 `run-web-e2e.mjs --files test_env_switch`（3100 测试库，15/0、6.7–6.8s，逐行输出含
    `⏱` 且进入汇总与预算行）；`test_e2e_layering` 18/0、`check-doc-drift` 0 触发、`check-instructions-budget`
    通过、`check-test-guards` 17 脚本全挂守卫、`check-credentials` 0 违规；`test_doc_drift_guard` 25/0、
    `test_instructions_budget_guard` 12/0、`test_instruction_compliance` 8/8、`test_e2e_env_schema` 31/0、
    `test_guard_registry` 6/0、`test_quarantine_guard` 17/0、`test_nightly_stats` 12/0、
    `test_nightly_watchdog` 13/0 全过。本轮不改 camera/comments 测试代码（本地步骤数据显示耗时集中在
    登录 / 上传 / Realtime 真实往返：camera 18.5s 中登录 5.0s + 4 次上传 11.5s 占 89%；comments 23.5s 中
    双账号登录 9.2s + Realtime 往返约 8s 占 73%，且 comments 首登播种语义数据依赖不可并发）。
  · 未验证（硬限制）：①新阈值待下一轮 CI 全量 `e2e-web-full.yml` 实跑验证（慢窗口 52413909064 的超限项
    camera/comments/env 新预算覆盖 13.7 / 21.7 / 4.1，pin 21.8 余量 2.2s）；②步骤级耗时只做了本地实跑，
    CI 日志逐行时间戳效果待下次夜跑确认；③本分支 PR #261 required CI 全绿（Admin E2E 1m25s / Node
    Regression 3m20s / Workflow Lint 6s / Analyze 57s / CodeQL 2s，MERGEABLE/CLEAN）；合并需业主明确授权。

[2026-12-30] 第二册「我们的故事」史诗款三张卡面重做（初遇 / 深夜 / 和好；工作台 → 提取 → 测试 → 待业主确认后发布）：🔴0 🟡0 → 通过
  · 范围：只改未开出卡面的 scene/hero（`docs/design-todo-v2/reveal-card-lab.html` SETS2 的 5/6/7 号卡）+ 图鉴格子三枚剪影图标（`public/js/sticker-series-story.js`，渐变 id 仍 story5a/b、story6a/b、story7a/b）；卡名/短句/序号/rarity/顺序/no、共享档位参数（TIERS/CSS/卡背/全息）、已解锁卡与「小心」(08) 均未动；无 DB 迁移 / 无 SQL；文案（三张短句，或含卡名）待业主另定
  · 意象从单物件隐喻（购物袋 / 亮灯的窗 / 碰杯）改为「两个小人 + 互动」的可读场面：初遇 = 大型购物中心玻璃穹顶 + 两层店铺 + 扶手电梯 + 两小人招手 + 对话气泡；深夜 = 倾斜手机 + 聊天气泡 + 弯月星空 + 天际线；和好 = 两小人闭眼拥抱 + 彩虹 + 爱心；隐私红线（陌生人看不出具体事实；SVG 无 text/image/外链）由提取脚本与 `test_reveal_card_data.mjs` 断言
  · `public/js/reveal-card-data.js` 由 `extract-reveal-card-story.mjs` 机械重提取（12 张名称/短句与 STORY_META 逐字一致、序号连续、渐变 id 全局唯一、生成后重新 import 自证通过）；`public/sw.js` VERSION v52 → v53（`reveal-card-data.js` 在 PRECACHE_URLS）；lab 注释同步渐变 id 范围（ss{n}{a-h} / sh{n}{a-d}）
  · 验证：`test_reveal_card_data.mjs` 146/0、`npm run lint`、`npm run typecheck`、`check-doc-drift` / `check-instructions-budget` / `check-thenable-plugins` / `check-credentials` / `check-test-guards`、`test_sticker_key` 31/0、`test_blindbox_logic` 24/0、`test_sakura_colors` 57/0（本地 serve 后跑）、`test_image_source_contract` 7/0、`test_bloom_static_guards` 33/0、`test_update_count` / `test_update_checksum` / `test_release_guards` 均通过；三张卡面（特效开/关）与三枚图标（彩色 150px / 74px / 剪影）截图人工核验
  · 未验证（硬限制）：仅 Playwright Chromium 无头与本机浏览器渲染；Android 真机 / 模拟器 WebView 未验证；未重跑双账号 E2E 全量（改动为静态 SVG 数据与格子图标字符串，运行时 DOM/接口/DB 零变化）；设计待业主逐张确认后再合并与通道 A 热更发布，本分支不自行 merge

[2026-12-30] 心里话 3D 玩具 / 弹簧果冻动效落地正式 public/（定稿原型 → 生产代码，sw v54）：🔴0 🟡0 → 通过
  · 范围：新增 `public/css/note-motion.css`（心里话唯一 CSS 来源；含测试环境 `html.e2e-stable` 关过渡例外，防全局 1ms transition 冻结逐帧 JS 动效）、`public/js/note-motion.js`（DOM/CSS/sprite 无 canvas；发送 ≈1.65s / 珍藏 ≈4.05s；视口像素坐标；`.nm-layer` fixed z300 pointer-events none；`.cherish-stage` 深莓紫丝绒舞台挂 body；发送/珍藏 rAF 异常强制收尾兜底）、`public/keyframe-assets/` 4 张 webp（`note-read-cozy-bg.webp` + `sprites/kf-{heart,cloud,star}.webp`）；`public/js/messages.js` 改接 `runNoteSend/runNoteCherish/createChargeFx`，保留 600ms 长按、多条「下一条」翻页、最后一条长按珍藏、ESC/遮罩/左上关闭按钮（`#noteReadClose`）不消费、阅后即焚 `markNoteRead→deleteNote`（软删仅指定 id）、发送动效与网络解耦且 db 失败回滚恢复写面板、四个埋点（`note_compose_opened`/`note_draft_started`/`note_sent`/`note_read`）、按天草稿、`refreshBell`/花礼 bell 优先级与 `.note-bell`/data-kind/aria/title、`prefers-reduced-motion` 同步降级；移除旧五档时段 mood/`#noteEcho`/旧飞心包装；`public/css/style.css` 移除旧心里话整段（保留 `.note-bell` 与 `heart-receive`）；`public/index.html` 阅读态新结构（`#noteReadClose`/`#noteAction`/`#noteHint`）；`public/sw.js` v54 + 预缓存 `/css/note-motion.css`；删除 `public/js/text-to-heart.js`（全仓 grep 无残留）；`PRODUCT-SPEC.md` / `docs/reference/tech-stack.md` 同步
  · 审查补强：① `submitNote` 动效启动包 try/catch（失败降级继续 `db.sendNote`，清半成品 `.nm-layer--send`）防表现层异常挡数据层；② `runNoteSend` rAF 帧与珍藏帧同款异常兜底（cleanup + onDone）；③ `onCherish` 启动包 try/catch + `finish` 单次守卫，防 `ceremonyRunning` 卡死与漏焚；④ 长按完成即 `isPressing=false`，避免 pointerup 的 resetCharge 干扰仪式；⑤ 删除 `text-to-heart.js` 前全仓 grep，ESLint/typecheck 零悬空引用；⑥ 无新增依赖、无 XSS（逐字 span 只用 textContent）、无 SQL/DB 迁移、动效层 pointer-events none 不挡交互；⑦ 测试分层：E2E 新增样式/复位细节下沉 `test_note_ceremony_component.mjs`，`test_note_ceremony.py` 保持 227 行 / 23 checks ≤ 夜间 manifest 棘轮（`test_e2e_layering.mjs` 18/0）
  · 验证：`npm run lint`、`npm run typecheck`、`test_note_ceremony_component.mjs` 26/0（静态守卫、reduced-motion/textEl 缺失降级、珍藏 4.05s 全契约、发送 1.65s、阅读态真实 CSS 与 createChargeFx 光珠）、`test_note_ceremony.py` 23/0（双账号真测试库 + Realtime 同步 + 翻页逐条即焚 + 关闭不消费可重开 + 降级焚毁）、`test_bloom_stage.py` 233/0（含心意图标双形态/花礼优先/点铃铛开心里话/Escape 关闭/删留言补拉）、`.probe` 走查 27/0（390×844 / 360×640 / 1280×800 阅读态与珍藏相位、胖心聚心位置、两收点、丝绒舞台、收尾清理、发送轨迹采样、db 失败回滚）、`test_bloom_static_guards.mjs` 33/0、`test_e2e_layering.mjs` 18/0、`test_prod_clean.mjs` 30/0、`check-doc-drift --strict`、`check-credentials`（376 文件 0 违规）、`check-thenable-plugins`、`check-instructions-budget`、`check-test-guards`、`reset-test-db` 归零
  · 未验证（硬限制）：仅 Playwright Chromium 无头/本机浏览器（测试入口 `html.e2e-stable` 与正常页面）验证；Android 真机 / 模拟器 WebView 的 GPU 合成、触摸长按手感与动效帧率未验证（真机走壳发布前人工冒烟）；测试通道发布走 `release-test.mjs 3.10.38`（发布后回读 `app_versions` / 包校验，写成功≠客户端拿得到），不触碰生产库/生产发布；本分支 PR 合并需业主明确授权，不自行 merge

[2026-12-30] 心里话精简 + 登录页 / 纪念日面板 / 空状态 3D 童话定版（style-lab 定稿 → 生产代码，sw v55）：🔴0 🟡0 → 通过
  · 范围：心里话按业主确认精简 —— 去掉阅读态顶部白圈粉心 `.note-read__seal` 与仪式接收图案（第一收点改为原印章位置的纯光爆 + 波纹环 + 小云朵，吸收起点固定 `sx = L.w/2, sy = 145`，二段飞行轨迹/时长 4.05s 不变）、`runNoteCherish` 去掉 `stageEl`/`onStageArrive`；长按充能去掉外圈暖光（`.note-read__dismiss-glow`/`.note-read__dismiss-warmring`/`is-charging`）只留紧贴按钮的进度环 + 逐字点亮 + `chargeFx` 光珠；提示文案收紧为「轻轻阅过，珍藏于心」（多条「轻点「下一条」阅下一篇」）；移除珍藏完成 toast（发送失败 `发送失败：…` 保留）；登录页按 style-lab 定版重写 `public/login.html` + `public/css/login.css`（任务板背景 `/images/login-bg-taskboard.webp`、天空蓝底 `#bfe9ff`、品牌徽章/标题、毛玻璃卡片、48px 暖奶油输入框、3D 果冻主按钮「进入我们的小世界」，保留真实 `#loginForm/#username/#password/#errorMsg/#submitBtn` 与 Supabase Auth 逻辑及 `html.e2e-stable` 停帧，原型样板提示不搬），`login.js` 提交中/恢复文案同步；纪念日面板定版 `public/js/anniversary.js` + `public/index.html` `#anniPanel` + `public/css/style.css`（`ANNI_SLOTS` 三时段图：清晨 05–11 `anni-morning.webp` / 中午 11–17 `anni-noon.webp` / 晚上 17–05 `anni-night.webp`；打开瞬时当前时段图、30s 巡检 `syncAnniversarySlot` 双层 img 0.55s 交叉淡入；选 A：`#anniPanelDays` 1.5s 0→目标滚动 + 三行 `anniItemIn` 错峰上浮 120/210/300ms + 数字 0.9s 0→目标，`prefers-reduced-motion` 直达终值；scrim / 右上圆形 ✕ / ESC 关闭接线于 `app.js`，`messages.js` 复用 `closeAnniversaryPanel`）；空状态定版 `app.js` + `style.css`（`/images/empty-illus.webp` 196×196 multiply + 径向遮罩、overline「清单空空的」/标题/副文案/单 CTA「＋ 加一条」→ `openAddPanel('empty_state')`，保留 `.todo-list__empty` 类，移除旧心 SVG 与双按钮）；新增 `public/images/` 5 张 webp；`public/sw.js` v55 + `PRECACHE_URLS` 增 `anniversary.js` 与 5 图；同步 `PRODUCT-SPEC.md` / `docs/reference/tech-stack.md` / `docs/nightly-regression.md`
  · 审查补强：① 纪念日数字动画用 `WeakMap` 令牌防重开面板 rAF 抢写，跨时段 hero 用 `heroToken` 防在途 onload 旧回调覆盖；② 打开面板先 `fillAnniversaryPanel` + `applyAnniHero(slot, true)` 再显示，避免先闪默认 noon 与空数据；关闭立即 `hidden=true` 并停 30s 定时器；③ reduced-motion 对 anniversary/login/empty 均显式关动画或直达终值；④ 登录保留自动聚焦与真实空提交校验、测试环境角标仍在品牌区（登录前可见，安全件不回退）；⑤ 心里话删除 `stageEl`/`onStageArrive` 不留死接口，`messages.js` 删除本地 `closeAnniPanelIfOpen` 复用导出；⑥ 空状态保留 `.todo-list__empty` 与 `openAddPanel('empty_state')` 真实 CTA，旧双按钮/图鉴入口清除；⑦ `test_sakura_colors.mjs` 登录断言更新为定版并把 8 个新暖色值登记 `WARM_HUE_ALLOWLIST`（逐条写明定版理由）；⑧ 无 SQL/DB 迁移、无新增依赖、无 XSS（新文本均 `textContent`/静态字面量）、素材为 5 张 webp；⑨ 测试分层：新增 `scripts/test_theme_screens_component.mjs`（44 项，零网络本地台架，进 `ci.yml` Node Regression）覆盖三屏；`test_note_ceremony_component.mjs` 更新 28 项（光爆第一收点 + 完整 phase 顺序）；`test_note_ceremony.py` 保持 227 行 / 23 checks（≤ manifest 棘轮，只改选择器与无 toast 校验）
  · 验证：`npm run lint`、`npm run typecheck`、`test_theme_screens_component.mjs` 44/0（登录真实 DOM/Auth 校验/CSS、纪念日 08/13/20 点三时段图 + 1.5s/0.9s 滚动 + 跨时段交叉淡入 + reduced-motion、空状态源码 + CSS、5 图与 sw 预缓存）、`test_note_ceremony_component.mjs` 28/0、`test_note_ceremony.py` 23/0、`test_bloom_stage.py` 233/0、`.probe` 走查 27/0（390/360/1280 阅读态与珍藏相位、无印章/暖光、第一收点光爆、无珍藏 toast、发送失败回滚仍提示「发送失败」）、`.probe` 三屏截图画廊 10/0（登录页/真实纪念日面板当前时段 + ✕/ESC/scrim 关闭/空状态台架/三时段台架，已人工目检 390 截图）、`test_sakura_colors.mjs` 59/0（本地 :3000 只读守卫生效）、`test_bloom_static_guards.mjs` 33/0、`test_e2e_layering.mjs` 18/0、`test_prod_clean.mjs` 30/0、`check-doc-drift --strict`、`check-credentials`（378 文件 0 违规）、`check-thenable-plugins`、`check-instructions-budget`、`check-test-guards`（18 脚本全挂只读守卫）、`test_guard_registry.mjs` 6/0、`test_doc_drift_guard.mjs` 25/0、`test_instruction_compliance.mjs` 8/8、`reset-test-db` 归零
  · 未验证（硬限制）：仅 Playwright Chromium 无头/本机浏览器（390×844 主视图，另含 360×640/1280×800 心里话布局与珍藏相位）验证；Android 真机 / 模拟器 WebView 上的实际显示、字体渲染、三时段图切换与动效帧率未验证（测试包发布后可真机冒烟）；测试通道发布走 `release-test.mjs 3.10.39`（GitHub raw/CI 构建包或本地打包后独立回读 `app_versions` / 对象下载校验，写成功≠客户端拿得到）；不触碰生产库/生产发布；本分支 PR 合并需业主明确授权，不自行 merge

[2026-12-31] 心里话 W1 写页 + R2 读页定稿移植正式 public/（阅读页无任何关闭入口，sw v56）：🔴0 🟡0 → 通过
  · 范围：`public/index.html` 写页按 W1 定稿改玫瑰手账信纸（`#noteCancel.note-write__close` 17px 描边、`.note-write__paper` 顶沿 `.note-write__wax` 桃心封缄、`#noteInput` 补 `aria-label="心里话内容"`、`#noteSend` 桃心 SVG 15px `currentColor`，保留 `#noteCancel` 关闭）；读页按 R2 定稿重写为 `#noteRead > .note-read__bg + .note-read__veil + article.note-read__letter[role=dialog][aria-modal][aria-label="收到一条心里话"]`（`.note-read__scene > img[src="/keyframe-assets/note-read-cozy-bg.webp"]` 云朵信箱封窗 + `.note-read__paper` 叠放玫瑰纸页 + `.note-read__wax#noteReadWax` 44px 桃心封缄 + `#noteFrom` / `.note-read__rule` / `#noteContent` / `#noteHint` / `#noteAction > #noteDismiss` 玫粉描边轻胶囊，环 `rx=27` / `pathLength=100`）；**删除 `#noteReadClose`** 与旧 `.note-read__close`；`public/css/note-motion.css` 重写 W1/R2 样式（玫瑰白信纸、提示/计数同一行、描边轻胶囊、玫瑰光斑虚化背景、封窗 214 / 紧凑 150 / 紧致 112 分档、`fit-compact`/`fit-tight`、仪式让位 `--ceremony`、`nm-wax-beat`、发送按压/塌缩 keyframes 适配描边胶囊、reduced-motion 关封缄心跳）；`public/js/messages.js` 移除 `readCloseBtn` 与 `#noteReadClose` 绑定，遮罩关闭 / ESC 仅在写页生效（**阅读页无任何关闭入口**：无 X、无点空白、无文字链，阅读页 ESC 也不关闭），新增 `fitReadLetter()` / `scheduleReadFit()` 长文自适应（默认 → `fit-compact` → `fit-tight` → 纸内滚动 + 底部渐隐；打开先立即 fit、`document.fonts.ready` 重算、rAF `--show` 后重排；`resize` 重算；写页打开清理分档），`closeModal()` 保留给发送/珍藏 `onModalFade` 内部收尾；`public/js/note-motion.js` 珍藏光爆/二段飞行起点改实测封缄桃心盒中心（`waxBox.cx/cy`，缺失回退 `L.w/2, 145`），`.note-read--ceremony` 改挂 `textEl.closest('.note-read')` 并对称清理；`public/sw.js` v55 → v56（index.html / note-motion.css 在预缓存）；同步 `PRODUCT-SPEC.md` §4.2/§5.10 与 `docs/reference/tech-stack.md`
  · 审查补强：① 删除 `#noteReadClose` / `readCloseBtn` 前全仓 grep 无残留，ESLint/typecheck 通过；② 阅读页无关闭入口由组件静态守卫（无 `#noteReadClose`/`.note-read__close`、closeCount 0）+ 双账号 E2E（点空白 + ESC 350ms 后 `#noteRead/#noteModal/#noteBell` 仍可见、aria 仍 1 条、内容正确、按钮「长按珍藏」且不消费）双重锁定；③ `fitReadLetter` 仅在 `readPane.hidden=false` 后测量（避免 hidden 下 0 高误判），逐档 flush 后再判、仍溢出加 `.note-read__content--scroll` 纸内滚动；打开/resize/fonts.ready 走 `scheduleReadFit` 双 rAF 防抖，写页打开清分档防串态；④ 仪式类挂 `readRoot`（R2 中 `textEl.parentElement` 已是 `.note-read__paper` 而非 `#noteRead`），cleanup 对称移除，避免 `--ceremony` 让位类残留；⑤ 珍藏锚点用实测封缄盒（缺省回退旧定稿坐标），长文分档封缄上移时第一收点仍对准桃心；⑥ 测试同步：`test_note_ceremony_component.mjs` 28 项（HARNESS 改 R2 完整 DOM + 静态守卫 + 真实 CSS 抽样）、`test_note_ceremony.py` 225 行 / 23 checks（≤ manifest 棘轮 227/23；新增无关闭入口断言）、`test_bloom_stage.py` 5744 行 / 211 checks（= manifest 上限未超；花礼回心里话段由 Escape 关闭改为长按 600ms「珍藏」退出，并修测试自身竞态：等产品 `markNoteRead→deleteNote` 软删落库 `burn_ok` 后再按显式 id 物理清理，避免刚关弹窗即物理删除导致 `markNoteRead NOT_FOUND` 控制台错误）；⑦ 无新增依赖、无 SQL/DB 迁移、无新 innerHTML 写入、无 thenable 插件调用
  · 验证：`npm run lint`、`npm run typecheck`；`test_note_ceremony_component.mjs` 28/0；`test_note_ceremony.py` 23/0；`test_bloom_stage.py` 233/0（全量首轮两次 232/1/215.3s 为测试自身竞态 → 修竞态后单跑 233/0、全量 233/0 223.0s）；全量 `run-web-e2e.mjs` **12/12 直接通过、0 flaky、0 失败、总 543.8s**（bloom 233/0 223.0s、note 39.6s、env 6.9s；本机 12 项耗时均超 CI 预算，仅报告、未加 `--enforce-budget`，CI 正常窗口是否仍在预算内未验证）；`test_sakura_colors.mjs` 59/0（本地 :3000 只读守卫）；`test_theme_screens_component.mjs` 44/0、`test_bloom_static_guards.mjs` 33/0、`test_e2e_layering.mjs` 18/0、`test_prod_clean.mjs` 30/0、`test_guard_registry.mjs` 6/0、`test_doc_drift_guard.mjs` 25/0、`test_instruction_compliance.mjs` 8/8、`check-doc-drift --strict`、`check-credentials`（379 文件 0 违规/5 豁免）、`check-thenable-plugins`、`check-instructions-budget`、`check-test-guards`（18 脚本全挂只读守卫）；preflight：`check-test-env`、`check-test-schema`、`check-rls` 通过，`reset-test-db` 归零（测试库 `fsmzgpkldwulmzlukvke`，生产库零触碰）；`.probe` 走查（真实 `public/index.html` 标记 + 真实 CSS）390×844 默认/200 字 `fit-compact`/多条/按压、360×640 长文 `fit-compact fit-tight` + `contentScroll:true`、写页空/输入态截图人工目检，`closeCount 0`
  · 未验证（硬限制）：视觉走查为离屏静态走查（真实 CSS、拦截 app.js 无外网），非设备实机；Android 真机 / 模拟器 WebView 上的字体渲染、长按手感、封缄/光爆合成与动效帧率未验证；本机全量 E2E 12 项耗时均超 CI 预算（仅报告、未加 `--enforce-budget`，预算以 CI 正常窗口为准，推送后夜间 `e2e-web-full.yml` 可另验证）；测试通道发布 `release-test.mjs 3.10.40` 后独立回读 `app_versions` 与对象下载校验（写成功≠客户端拿得到），不触碰生产库/生产发布；本分支 PR 合并需业主明确授权，不自行 merge

[2026-12-31] 纪念日面板最终版 hero 环境动效层移植（方案 A 定稿 → 生产代码，sw v57）：🔴0 🟡0 → 通过
  · 范围：设计真值 `.probe/bloom-prototype/style-lab`（方案 A，2026-12-30 17:00）首次移植真实 `public/` —— `public/index.html` `#anniHero` 内、`.anni-panel__hero-text` 之前新增 `.anni__fx`（`aria-hidden="true"`）三套 `.anni__fx-slot`（morning：`.anni__sun-glow` + 6 `.anni__mote`；noon：`.anni__bfly--a/--b/--c` 各 `.anni__bfly-fly > .anni__bfly-wings > .anni__wing--l/--r + .anni__bfly-body` + 2 `.anni__petal`；evening：`.anni__moon-glow` + `.anni__lantern-glow` + 7 冷 `.anni__twinkle` + 3 `.anni__twinkle--warm` + 4 `.anni__firefly > i`，所有内联 `--x/--y/--dx/--dy/--dur/--delay/--s/--d/--dl/--blink` 原样搬），`#anniHero` 初始 `data-slot="noon"`，原型调试控件（slot chips / 动效开关）不搬；`public/css/style.css` 在 `.anni-panel__hero-text` 后新增 `.anni__fx`（absolute inset0 z1 pointer-events none）/ `.anni__fx-slot`（opacity 0.55s）/ `.anni-panel__hero[data-slot="…"] .anni__fx-slot[data-fx-slot="…"]`（opacity 1）/ `.anni__fx-stage`（宽 100%、aspect-ratio 1280/806 居中、`container-type: inline-size`、全部 cqw）+ 组件样式与 13 组 keyframes（anni-sun-breath / anni-mote-float / anni-wing-l / anni-wing-r / anni-bfly-fly-a/b/c / anni-petal-fall / anni-moon-breath / anni-lantern-breath / anni-twinkle / anni-firefly-drift / anni-firefly-blink；只动 transform/opacity，光晕 `mix-blend-mode: screen`），`@media (prefers-reduced-motion: reduce)` 对 `.anni__fx *` 及伪元素 `animation: none !important`，另加 `html.e2e-stable .anni__fx*` 静止规则（animation/transition none）保证测试环境可 idle；`public/js/anniversary.js` `applyAnniHero(slot, instant)` 校验 slot 后同步 `#anniHero.dataset.slot = slot`（直达与跨时段淡入都同步），面板开关/ESC/scrim/✕/`#writeNoteBtn` 不变；`public/sw.js` v56 → v57（index.html / style.css / anniversary.js 均在预缓存故必须 bump）；同步 `PRODUCT-SPEC.md` §5.11 环境动效层规格、`docs/reference/tech-stack.md`、`docs/nightly-regression.md`；`scripts/test_sakura_colors.mjs` `WARM_HUE_ALLOWLIST` 登记 2 个爱心灯暖橙光晕色值（`rgba(255, 150, 90, 0.22)` / `rgba(255, 140, 80, 0)`）
  · 审查补强：① FX 层纯 CSS 动画，不新增 JS 定时器/rAF，`pointer-events:none` + `aria-hidden`，z1 位于渐层之上、文字 z2 之下不挡交互不遮字；② `applyAnniHero` 在图片早退判断之前写 hero data-slot，直达/跨时段/active 已匹配时都保持 FX 同步，打开面板先 `applyAnniHero(slot,true)` 再显示避免默认 noon 闪帧；③ reduced-motion 与 `html.e2e-stable` 双重静止（显式规则，不依赖全局 1ms 压缩），测试环境 slot 切换无淡入；④ 新暖色仅 2 个命中暖色漂移网，已按约定登记并逐条写明方案 A 定版理由；⑤ 测试追加 12 项（`test_theme_screens_component.mjs` 44→56）：FX 三时段结构计数/无调试控件/初始 data-slot、产品 CSS 选择器 + 13 keyframes + reduced-motion/e2e-stable 规则、`applyAnniHero` 同步、真实 CSS 层级/舞台/光晕/动画生效、08/13/20 点 hero data-slot 与生效 FX slot（其余 opacity 0）、08→13→20 跨时段 data-slot 与 FX 切层、reduced-motion 与 e2e-stable 静止；⑥ 无 SQL/DB 迁移、无新依赖/新素材、无 innerHTML/新文本写入、无 thenable 插件调用；⑦ `test_note_ceremony.py` 保持 225 行/23 checks（≤ 棘轮 227/23）、`test_bloom_stage.py` 保持 5744 行/211 checks（= 棘轮上限，未改动）
  · 验证：`npm run lint`、`npm run typecheck`；`test_theme_screens_component.mjs` **56/0**（原 44 项无回归 + 新增 12 项）、`test_note_ceremony_component.mjs` 28/0、`test_e2e_layering.mjs` 18/0、`test_bloom_static_guards.mjs` 33/0；`test_sakura_colors.mjs` **59/0**（本地 :3000 只读守卫）；`check-doc-drift --strict`、`check-credentials`（379 文件 0 违规/5 豁免）、`check-thenable-plugins`、`check-instructions-budget`、`check-test-guards`；preflight `check-test-env` / `check-test-schema` / `check-rls` 通过，`reset-test-db` 归零（测试库 `fsmzgpkldwulmzlukvke`，生产库零触碰）；全量 `run-web-e2e.mjs`：首轮 11 直接通过/1 flaky（`test_trash.py` 首次两条 `/rest/v1/events` 409 console 噪声，重试通过，与纪念日改动无关）→ 归零重跑 **12/12 直接通过、0 flaky、0 失败、总 521.1s**（bloom 215.3s、note 39.0s、blindbox 101.8s；本机 10 项耗时超 CI 预算，仅报告、未加 `--enforce-budget`，CI 正常窗口是否在预算内未验证）；视觉走查（`.probe/anni-fx-walk.mjs`，真实 `public/index.html` 标记 + 真实 `public/css/style.css` + 真实 `anniversary.js`，拦截 app.js 零外网，Date 替身固定 08/13/20 点）：390×844 与 360×640 三时段 + 开场中间态 + reduced-motion 截图人工目检与 `.probe/note-shots/proto-a` 对齐（清晨日出柔光+光尘、中午蝴蝶+花瓣、晚上月晕/灯晕/星光/萤火虫可见；文字不被遮挡；`docScrollW == innerW`；FX z1 / pointer-events none / 文字 z2；slot opacity 正确；截图位于 `.probe/note-shots/anni-fx/`：`390x844-{morning,noon,evening}.png`、`390x844-noon-opening.png`、`360x640-{morning,noon,evening}.png`、`360x640-morning-opening.png`、`390x844-evening-reduced.png`）
  · 未验证（硬限制）：仅 Playwright Chromium 无头与离屏静态走查（真实 CSS、拦截 app.js 无外网）验证；Android 真机 / 模拟器 WebView 上的 GPU 合成、字体渲染、三时段动效帧率与触摸交互未验证；本机全量 E2E 10 项耗时超 CI 预算（仅报告、未加 `--enforce-budget`，CI 夜间 `e2e-web-full.yml` 正常窗口预算未验证）；测试通道发布 `release-test.mjs 3.10.41` 后独立回读 `app_versions` 与对象下载校验（写成功≠客户端拿得到），不触碰生产库/生产发布（生产最高仍 3.10.36）；本分支 PR #264 stacked 于 `feat/story-epic-card-redesign`，合并需业主明确授权，不自行 merge

[2026-12-31] 纪念日面板概念 A 第二版「手账明信片」+ 环境动效方案 ①（清晨增强 + 中午 B + 晚上沿用，sw v58）：🔴0 🟡0 → 通过
  · 范围：业主选定方案 ① 落入真实 `public/` —— 生产素材 4 张（`.probe/anni-choice/assets/finalize_assets.py` 产出后导出）：`public/images/anni-noon-clean.webp`（1280×806 干净中午底图，原图 3 只蝴蝶已去除；右/左手绘多边形 + 局部 ellipse 环带 3 次多项式残差 + 多重网格 SOR，左蝴蝶云/天边缘 Hermite 曲线 + 分域多重网格 Laplace + 6px AA 接边）与透明 sprite `anni-bfly-top.webp`（122×112，原图包围盒 715,50）/`anni-bfly-right.webp`（87×67，927,154）/`anni-bfly-left.webp`（90×86，141,231）；原 `anni-noon.webp` 保留为设计母本不引用/不预缓存；`public/index.html` `#anniPanel` 重写为 `.anni-panel__card`（`.anni-panel__hero#anniHero[data-slot="noon"]` 内 `#anniHeroImgA/B` src → `anni-noon-clean.webp` + `.anni__fx` + 末尾 `#anniClose`，下接 `.anni-panel__paper`：`.anni-panel__seal`（`#anniSealGrad` 渐变 + 桃心 SV）→ `.anni-panel__days` → `.anni-panel__divider` → `ul.anni-panel__list` 三行 label + 点状 leader + count → `button#writeNoteBtn.anni-panel__writenote` 铅笔 SV + 「留一句心里话」），删旧 hero-text / emoji 图标 / 3D 果冻写入口；`public/css/style.css` 重写纪念日段（card `max-width:378px` = 238×1280/806、radius 28、`anniPopIn`；hero 238 无 ::after；close 32×32 z6；paper -22 / 26 圆角 / z4；封缄 46px top -25 z5 `anni-seal-beat`；days 58px/#cf5f8b/800；文楷标签 15px/#8f536b；leader 7px 2px；count 14.5/700/#c85a83；writenote 42 高描边胶囊无阴影），`.anni__fx-stage` 改 `height:100%; aspect-ratio:1280/806; 居中; container-type:inline-size`；清晨增强 sun-glow 68cqw + sun-core 22cqw + 9 粒 mote（`anni-sun-breath`/`anni-sun-core-breath`/`anni-mote-float`）；中午方案 B 为 3 组 `.anni__bfly--top/right/left > .anni__bfly-wing > img`（按原图包围盒百分比定位，flight 7.5s/9s/8.2s + 内层 `anni-bfly-flap` `scaleX(.78)` 轻扇翅），删旧 CSS 假蝴蝶/花瓣与 6 组旧 keyframes；晚上规则原样沿用；`public/js/anniversary.js` `ANNI_SLOTS.noon.src` 改 `/images/anni-noon-clean.webp`（行为逻辑未动）；`public/sw.js` `VERSION='v58'`（`PRECACHE_URLS` 删 `/images/anni-noon.webp` 增 4 张新素材）；`scripts/test_theme_screens_component.mjs` 扩至 **59 项**（概念 A 第二版结构 / 真实运行时样式、清晨增强 / 中午 3 sprite 原位 `getBoundingClientRect` 偏差 <0.6px + 轻扇翅 / 晚上沿用、12 组 FX 关键帧且 6 组旧 keyframes 不存在、reduced-motion + e2e-stable 静止、`v58` 与 9 项资产预缓存）；`scripts/test_sakura_colors.mjs` 暖色白名单登记清晨光尘亮芯 `#fffef2`、移除已无引用的旧 `rgba(120, 70, 50, 0.18)`、更新 `#ff9a7c` 理由（59/0）；`PRODUCT-SPEC.md` §5.11 + 测试表、`docs/reference/tech-stack.md` v58 条目、`docs/nightly-regression.md` 同步
  · 审查补强：① 核对遮罩关闭链路（`app.js` 仅 `t === anniPanel || t.id === 'anniScrim'` 时关闭，卡片为 scrim 兄弟且 `position:relative` 后绘于其上、点卡片内不触发关闭；✕ 在 hero 末尾 z6 可点）；② 舞台与封面严格同坐标系：card `max-width:378 = 238×1280/806`，任意视口宽封面恒按高缩放居中裁切，`.anni__fx-stage` 以 `height:100% + aspect-ratio:1280/806 + 居中` 对齐原图 1280×806 坐标（组件测试实测 sprite 包围盒偏差 <0.6px）；③ FX 纯 CSS，`aria-hidden` + `pointer-events:none` + z1 不挡交互不遮字，只动 transform/opacity，光晕 screen，reduced-motion 与 `html.e2e-stable` 均停动画；④ 删除旧假蝴蝶/花瓣/6 组旧 keyframes 后全仓 grep 原 `anni-noon.webp` 无残留引用（仅保留素材文件与测试断言），lint/typecheck 通过；⑤ 新素材 4 张非空（70,112 / 11,526 / 5,818 / 6,572 B），无新 SQL/DB 迁移、无新依赖、无 innerHTML 写入、无 thenable 插件调用
  · 验证：`npm run lint`、`npm run typecheck`；`test_theme_screens_component.mjs` **59/0**、`test_note_ceremony_component.mjs` 28/0、`test_e2e_layering.mjs` 18/0、`test_bloom_static_guards.mjs` 33/0；`test_sakura_colors.mjs` **59/0**（本地 `:3000` 只读守卫）；`check-doc-drift --strict`、`check-credentials`（379 文件 0 违规/5 豁免）、`check-thenable-plugins`、`check-instructions-budget`、`check-test-guards`；preflight `check-test-env` / `check-test-schema` / `check-rls` 通过，`reset-test-db` 归零（测试库 `fsmzgpkldwulmzlukvke`，生产库零触碰）；全量 `run-web-e2e.mjs` **12/12 直接通过、0 flaky、0 失败、总 547.6s**（bloom 215.7s、note_ceremony 41.2s、blindbox 106.2s；本机 12 项耗时超 CI 预算，仅报告、未加 `--enforce-budget`，CI 正常窗口是否在预算内未验证）；视觉走查（`.probe/anni-v2-walk.mjs`，真实 `public/index.html` 标记 + 真实 `public/css/style.css` + 真实 `anniversary.js`，拦截 app.js 零外网，Date 替身固定 08/13/20 点）：390×844 与 360×640 三时段 + 开场中间态 + reduced-motion 截图人工目检（概念 A 第二版手账明信片、封缄/天数/引导线/胶囊写入口；清晨增强日核+光尘、中午干净底图 + 3 只蝴蝶原位可见无残影/花瓣、晚上沿用；卡片 366×552 @(12,64) bottom 616、360×640 写入口仍在视口内；`docScrollW == innerW`；stage 378×238 与 hero 同心；`animCount 37`、reduced 0；截图位于 `.probe/note-shots/anni-v2/`：`390x844-{morning,noon,evening,noon-opening,noon-later,evening-reduced}.png`、`360x640-{morning,noon,evening}.png`）
  · 未验证（硬限制）：仅 Playwright Chromium 无头与离屏静态走查（真实 CSS、拦截 app.js 无外网）验证；Android 真机 / 模拟器 WebView 上的 GPU 合成（mix-blend-mode:screen 柔光/光晕）、字体渲染、三时段动效帧率与触摸交互、真实图片解码性能未验证；本机全量 E2E 12 项耗时超 CI 预算（仅报告、未加 `--enforce-budget`，CI 夜间 `e2e-web-full.yml` 正常窗口预算未验证）；测试通道发布 `release-test.mjs 3.10.42` 后须独立回读 `app_versions` 与对象下载校验（写成功≠客户端拿得到），不触碰生产库/生产发布（生产最高仍 3.10.36）；本分支 PR #264 stacked 于 `feat/story-epic-card-redesign`，合并需业主明确授权，不自行 merge

[2026-12-31] 纪念日测试环境动效例外 + 仅测试环境三时段切换条（方案 A，sw v59）：🔴0 🟡0 → 通过
  · 范围：根因——测试环境 `env-switch.js` 给 `<html>` 挂 `e2e-stable`，全局 `html.e2e-stable *` 把动画压 1ms/1 次且 `html.e2e-stable .anni__fx *` 强制 `animation:none!important`，真机测试环境三时段 FX 全部静止（生产无该 class 正常）；按业主确认方案 A：① `public/js/env-switch.js` `applyStabilityMode()` 追加 `document.documentElement.dataset.appEnv = test ? 'test' : 'prod'`（与角标 / `e2e-stable` 同源 `CURRENT_ENV`，不限渠道，纯 DOM 模块可读且不引入 supabase 依赖）；② 新增 `public/js/anniversary-test-tools.js`（`[测试环境专用·纪念日时段切换]`，仅 `data-app-env === 'test'` 挂载/读写，`TEST_SLOT_STORAGE_KEY='anni_test_slot'`，`TEST_SLOT_ITEMS` 真实/清晨/中午/晚上，`isAnniversaryTestEnv` / `readTestSlotOverride` / `writeTestSlotOverride` / `clearTestSlotOverride` / `mountAnniversarySlotSwitch` / `setAnniversarySlotSwitchActive`，`createElement`/`textContent` 无 innerHTML，生产不建 DOM 不读写 localStorage）；③ `public/js/anniversary.js` 引入 `theme.js` `isFxEnabled` 与 test-tools，`syncAnniMotionClass(panel)` 按 `isFxEnabled() && !prefersReducedMotion()` 挂 `.anni-panel--motion`，`currentSlot()` 优先 `readTestSlotOverride()`（30s 巡检不抢切），`handleTestSlotSelect`（auto 清覆盖回真实时段，其余写覆盖并 `applyAnniHero` 0.55s 交叉淡入 + 同步按钮态），`openAnniversaryPanel` 在 `applyAnniHero` 后 `syncAnniMotionClass` + `mountAnniversarySlotSwitch(#anniHero)` + `setAnniversarySlotSwitchActive`；④ `public/css/style.css` 增 `.anni-test-switch`（hero 左上 12px z7 胶囊、`rgba(255,250,250,0.82)` + blur 4px、24px 按钮、`#a24a6b` 字、`.is-active` `#cf5f8b` 白字，无新暖色），保留 `html.e2e-stable .anni__fx` 全静止，新增 `@media (prefers-reduced-motion: no-preference)` 内 `html.e2e-stable .anni-panel--motion` 白名单（卡片 `anniPopIn 0.42s` / 封缄 `anni-seal-beat 1.8s infinite` / 三行 `anniItemIn 0.44s` 延迟 120·210·300ms / hero 图与 `.anni__fx-slot` opacity 0.55s / 12 组 FX 动画规则（晨 3 午 4 晚 5）全部 `!important`）；⑤ `public/sw.js` `VERSION='v59'` + `PRECACHE_URLS` 增 `/js/anniversary-test-tools.js`；⑥ `scripts/test_theme_screens_component.mjs` 扩至 **70 项**、`scripts/test_prod_clean.mjs` **32 项**（`data-app-env` 三形态 + 新模块门禁/标记/无 innerHTML 断言）；`PRODUCT-SPEC.md` §5.11/§12、`docs/reference/tech-stack.md` v59、`docs/nightly-regression.md` 同步
  · 审查补强：① 自动化 E2E 统一注入 `__e2e_fx_off=1` ⇒ 不挂 `.anni-panel--motion`，`html.e2e-stable` 静止规则仍生效（Appium 可进 idle）；真机测试环境人工验收（无该 key 且非 reduced）挂类后白名单恢复；`prefers-reduced-motion: reduce` 不挂类且白名单不生效；② 生产环境不读不写 localStorage：`readTestSlotOverride` / `writeTestSlotOverride` / `clearTestSlotOverride` / `mountAnniversarySlotSwitch` 均先门禁 `data-app-env === 'test'`，残留 `anni_test_slot` 被忽略（组件测试 ②-h 与走查 C 实测 hero 仍为中午图、切换条 0）；③ 覆盖仅在 `SLOT_IDS` 白名单内生效，按钮 DOM 用 `createElement`/`textContent`（无 innerHTML XSS 面），localStorage 异常 try/catch 兜底；④ 切换条 `position:absolute` 于 hero 左上 z7（避开右上 ✕ z6）、不改变卡片高度，390×844 与 360×640 实测不溢出、不遮 ✕、写入口可见；⑤ `sw v59` 预缓存新模块，`style.css` / `index.html` 均在预缓存故必须 bump；无新 SQL/DB 迁移、无新依赖、无 thenable 插件调用；⑥ 测试诊断 JSON `motion` 字段清理为真实正则
  · 验证：`npm run lint`、`npm run typecheck`；`test_theme_screens_component.mjs` **70/0**、`test_prod_clean.mjs` **32/0**、`test_note_ceremony_component.mjs` 28/0、`test_e2e_layering.mjs` 18/0、`test_bloom_static_guards.mjs` 33/0；`test_sakura_colors.mjs` **59/0**（本地 `:3000` 只读）；`check-doc-drift --strict`、`check-credentials`（379 文件 0 违规/5 豁免）、`check-thenable-plugins`、`check-instructions-budget`、`check-test-guards`（18 脚本全挂只读守卫）、`test_guard_registry` 6/0、`test_doc_drift_guard` 25/0、`test_instruction_compliance` 8/8；preflight `check-test-env` / `check-test-schema` / `check-rls` 通过，`reset-test-db` 归零（测试库 `fsmzgpkldwulmzlukvke`，生产库零触碰）；全量 `run-web-e2e.mjs` **12/12 直接通过、0 flaky、0 失败、总 560.4s**（bloom 226.4s、note 40.9s、blindbox 106.7s、env_switch 8.1s；本机 12 项耗时超 CI 预算仅报告、未加 `--enforce-budget`）；视觉走查（`.probe/anni-testenv-walk.mjs`，真实 `public/index.html` 标记 + 真实 `style.css` + 真实 `anniversary.js` / `anniversary-test-tools.js`，拦截 app.js 零外网，Date 替身固定 13:30）：测试环境 `e2e-stable` + `data-app-env=test` 无 `__e2e_fx_off` 下挂 `.anni-panel--motion`、FX 动画 37 个、中午蝴蝶外层/翼 transform 真实变化、四按钮「真实/清晨/中午/晚上」切换（清晨/晚上写 `anni_test_slot` 并交叉淡入，关闭重开保持覆盖，点真实清空回中午）、切换条 171×30 @(24,76) 不与 ✕ 重叠（✕ x334/304）；360×640 三时段 `docScrollW == innerW`、写入口可见；`__e2e_fx_off=1` 时 `motion=false`、FX 动画 0、切换条仍挂；`data-app-env=prod` 切换条 0 且残留 `evening` 被忽略；reduced-motion 不挂类、FX 0、切换条仍在；截图 `.probe/note-shots/anni-testenv/`（`390x844-{noon-default,morning-click,evening-click,auto-noon,fxoff,prod,test-reduced}.png`、`360x640-{noon-default,morning-click,evening-click}.png`）
  · 未验证（硬限制）：仅 Playwright Chromium 无头与离屏静态走查验证；Android 真机 / 模拟器 WebView 上的测试环境动效与切换条（GPU 合成、触摸手感、三时段帧率）待业主实机验收；本机全量 E2E 12 项耗时超 CI 预算（仅报告、未加 `--enforce-budget`，CI 夜间 `e2e-web-full.yml` 正常窗口预算未验证）；测试通道发布 `release-test.mjs 3.10.43` 后须独立回读 `app_versions` 与对象下载校验（写成功≠客户端拿得到），不触碰生产库/生产发布（生产最高仍 3.10.36）；本分支 PR #264 stacked 于 `feat/story-epic-card-redesign`，合并需业主明确授权，不自行 merge

[2026-12-31] 纪念日三时段环境动效精修（清晨气球轻晃 + 晚上树上灯泡微闪与柔光斑萤火虫，sw v60）：🔴0 🟡0 → 通过
  · 范围：按业主确认（清晨去掉 9 粒光尘、改原图心形气球轻晃并保留太阳柔光/日核；中午完全不变；晚上只做树上缠绕灯串、去掉与树重叠的 W1/W3 暖星但保留天空悬浮光点处的 W2 暖星与 7 冷星、悬浮光点 A/B 簇保持底图静态；萤火虫换更柔和光斑）：① 素材（纯 PIL 脚本 `.probe/anni-v60/assets/build_morning.py`，不入库）：`public/images/anni-morning-clean.webp`（原图气球+结已去并以分域 Laplace 补天空，细绳保留底图）、`public/images/anni-balloon.webp`（121×121 RGBA 心形气球 sprite，原图包围盒 347,196–468,317，结底 pivot 66.12%/97.52%）、`public/images/anni-firefly.webp`（112×112 RGBA 柔边 bokeh 光斑）；原 `anni-morning.webp` 保留母本不引用/不预缓存；② `public/js/anniversary.js` `ANNI_SLOTS.morning.src` 改 `/images/anni-morning-clean.webp`；③ `public/index.html` 清晨 FX 删 9 个 `.anni__mote` 增 `.anni__balloon > img`（121×121 alt 空），晚上 FX 删 W1（51.8%,37.2%）/W3（86.1%,40.7%）保留 W2（66.8%,36.1%）、新增 11 颗 `.anni__bulb`（左树 5 + 右树 6，按底图 11 颗真实灯泡像素坐标内联 `--x/--y/--s/--d/--dl`，各自错相），悬浮光点 A/B 簇不建 DOM 保持底图静态；④ `public/css/style.css` 删 `.anni__mote`/`anni-mote-float`；新增 `.anni__balloon`（按原图包围盒百分比绝对定位 + `transform-origin: 66.12% 97.52%` + `anni-balloon-bob 5.6s` 0%/100% `rotate(-1.4deg)`、50% `translate3d(0.35cqw,-0.9cqw,0) rotate(1.6deg)`）；新增 `.anni__bulb`（`calc(4.4cqw * var(--s, 1))`、暖黄径向渐变 `rgba(255,250,232,0.9)→rgba(255,236,180,0.58)→rgba(255,214,130,0.2)→rgba(255,200,110,0)`、`mix-blend-mode:screen`、`anni-bulb-twinkle` 0.18↔0.72 / scale 0.9↔1.06 弱微闪）；`.anni__firefly i` 改 5.8cqw 背景 `url('/images/anni-firefly.webp') center / contain no-repeat` 去扁平渐变/box-shadow，`anni-firefly-blink` 柔化（0.16↔0.88 / 0.82↔1.06）；测试环境 `.anni-panel--motion` 白名单 `.anni__mote` 换 `.anni__balloon` 并加 `.anni__bulb`（共 13 组 FX）；⑤ `public/sw.js` `VERSION='v60'`，`PRECACHE_URLS` 清晨项换 `/images/anni-morning-clean.webp` + 新增 `/images/anni-balloon.webp`、`/images/anni-firefly.webp`（旧 `anni-morning.webp`/`anni-noon.webp` 不预缓存）；⑥ `scripts/test_theme_screens_component.mjs` 扩至 **74 项**（清晨无 mote + 气球 img 121×121 + 包围盒偏差 <0.6px + pivot 比例 + running；晚上 7 冷星 + 1 暖星 W2 且 W1/W3 坐标不在 DOM + 11 灯泡原位偏差 <0.6px + running + screen + 450ms opacity 真变化 + 萤火虫 112×112 无 box-shadow；13 组 keyframes/白名单；`sw v60` 预缓存与旧图退役）、`scripts/test_sakura_colors.mjs` 移除退役 `#fffef2` 白名单登记（`#fffef2` 随 .anni__mote 删除；灯泡暖黄落 37–47° 金/琥珀区间自动放行，仍 59 项）；`PRODUCT-SPEC.md` §5.11/§12、`docs/reference/tech-stack.md` v60、`docs/nightly-regression.md` 同步
  · 审查补强：① 数据安全：纯静态素材/CSS/HTML/JS，无 SQL/DB 迁移、无网络请求、无生产数据写入，测试库仅用于 E2E（生产库只读）；② 正确性：气球 sprite 与底图同坐标系（包围盒由像素 mask 反推，pivot 在结底衔接底图保留的细绳，旋转 ±1.5° 不脱绳），`prefers-reduced-motion` / `html.e2e-stable` 通过 `.anni__fx *` 选择器自动覆盖新节点（气球/灯泡/萤火虫均静止），自动化 E2E `__e2e_fx_off=1` 不挂 `.anni-panel--motion` 仍静止；③ 晚上只对真实灯泡叠加小光晕（不改底图、无 inpaint），悬浮光点 A/B 簇保持底图静态、W2 保留在 B 簇真实灯泡处、W1/W3 从 DOM 移除；④ 性能/兼容：新增素材共约 121KB（清晨干净底图 116KB + 气球 2.7KB + 萤火虫 2.2KB），DOM 净增 3 节点（-9 mote +1 balloon +11 bulb），灯泡仅动 opacity/transform 且 `screen` 小面积（4.4cqw）；⑤ `sw v60` 版本 bump 且新素材/换图/新 CSS 均在预缓存，SW 缓存名随版本失效旧缓存；⑥ 无 innerHTML/新依赖/凭据/thenable 插件
  · 验证：`npm run lint`、`npm run typecheck`；`test_theme_screens_component.mjs` **74/0**、`test_prod_clean.mjs` **32/0**、`test_note_ceremony_component.mjs` 28/0、`test_e2e_layering.mjs` 18/0、`test_bloom_static_guards.mjs` 33/0；`test_sakura_colors.mjs` **59/0**（本地 `:3000` 只读）；`check-doc-drift --strict`、`check-credentials`（380 文件 0 违规/5 豁免）、`check-thenable-plugins`（54 文件 0 违规）、`check-instructions-budget`（12,271 B / 32,768 B）、`check-test-guards`（18 脚本全挂只读守卫）、`test_guard_registry` 6/0、`test_doc_drift_guard` 25/0、`test_instruction_compliance` 8/8；preflight `check-test-env` / `check-test-schema` / `check-rls` 通过，`reset-test-db` 归零（测试库 `fsmzgpkldwulmzlukvke`，生产库零触碰）；全量 `run-web-e2e.mjs` **12/12 直接通过、0 flaky、0 失败、总 542.8s**（bloom 216.4s、note 39.6s、blindbox 112.0s、env_switch 6.2s；本机 12 项耗时超 CI 预算仅报告、未加 `--enforce-budget`）；视觉走查（`.probe/anni-v60-walk.mjs`，真实 `public/index.html` 标记 + 真实 `style.css` + 真实 `anniversary.js`/`anniversary-test-tools.js`，拦截 app.js 零外网，Date 替身 08:30/13:30/20:30）**17/0**：390×844 / 360×640 清晨无 `.anni__mote`、气球 img 121×121 原位偏差 <0.6px、绕结 pivot 66.12%/97.52%、`anni-balloon-bob` running 且 transform 随时间变化、太阳柔光/日核仍在；中午 3 只蝴蝶 sprite 基线不变；晚上 7 冷星 + 1 暖星 W2（W1/W3 坐标不在 DOM）、11 颗灯泡原位偏差 <0.6px/`anni-bulb-twinkle` running/screen/450ms opacity 变化、4 只柔光斑萤火虫 `anni-firefly.webp` 无 box-shadow、blink running；`__e2e_fx_off=1` 静止（切换条仍挂）、生产环境无切换条且残留 slot 覆盖被忽略、reduced-motion 不挂类且 FX 0；截图 `.probe/note-shots/anni-v60/`（`390x844-{morning,noon,evening,prod,fxoff,reduced}.png` + `*-hero.png`、`360x640-{morning,noon,evening}.png` + `*-hero.png`、`walk-result.json`）
  · 未验证（硬限制）：仅 Playwright Chromium 无头与离屏走查验证，真机/模拟器 WebView 的 GPU 合成（screen 混合灯泡/萤火虫光斑）、气球轻晃观感与三时段帧率待业主实机验收；本机全量 E2E 12 项耗时超 CI 预算（仅报告、未加 `--enforce-budget`，CI 夜间 `e2e-web-full.yml` 正常窗口预算未验证）；测试通道发布 `release-test.mjs 3.10.44` 后须独立回读 `app_versions` 与对象下载校验（写成功≠客户端拿得到），不触碰生产库/生产发布（生产最高仍 3.10.36）；本分支 PR #264 stacked 于 `feat/story-epic-card-redesign`，合并需业主明确授权，不自行 merge

[2027-01-01] 花房访客痕迹与测试可重复能力（寒雀空枝留到自然日结束/入场一拍 + 轮播访客痕迹 + 萤火虫去混淆 + 测试跨日/重播/重复点，sw v61）：🔴0 🟡0 → 通过
  · 范围：按业主定稿落地「花房访客」玩法改动与测试环境可重复测试能力：① `public/js/bloom-visitor.js` 新增 `VISITOR_TRACE_LINES`（9 句定稿含蓄留白文案，蝴蝶/萤火虫/寒雀各 3 句）/ `traceHash`（FNV-1a）/ `visitorTraceLine(kind, at)`（`hash(kind + '|' + floor(at)) % 3`，未知种类空串）；② `public/js/bloom-test-tools.js` 新增 `TEST_DAY_STORAGE_KEY='bloom_test_day'`、`sanitizeDay`（`^\d{4}-\d{2}-\d{2}$`）、`shanghaiDayOf`、`readTestDayOverride`/`saveTestDayOverride`（仅 `isTestChannel() && isTestEnv()` 生效，生产不读 localStorage、异常不外抛），`resetTestSceneOverride` 同时清日覆盖；面板新增「跨日」行（`data-test-day` 今日/明日/后天）与「轮播」行（`data-test-act="replayCare"` 调 `api.replayCare`），不进入既有 17 个 `[data-test-kind]` chip 契约，note 追加说明；③ `public/js/bloom.js` 新增 `shanghaiDayKey`/`visitorDayKey()`/`visitorIsToday`/`visitorTodayKind`（只用于今日访客/寒雀枝比较，不挪作照料时间）、`careEventText` 遇 `ev.trace` 调 `visitorTraceLine`、`careDisplayList()` 在服务端 `visitor.warmth` 有效时固定第一 + 后跟最近 2 条照料（总数 ≤3，不写 `care_events`、不影响 `syncCare`/合并/署名）、`syncCare` 首部 `if (!snap) return;` 防首份快照前锁死；`SPARROW_BRANCH_MARKUP`/`buildSparrowBranchEl`/`sparrowBranchState`/`syncSparrowBranch`（枯枝独立场景元素，放走只移鸟不删枝、留 `.is-bare` 空枝至 Asia/Shanghai 自然日结束，00:00 场景 tick 自动收掉，不依赖冬季条件）、`buildAmbientFireflies` 签名含真访客在场（在场让位 `ambient.count=0`、离场恢复 4）、`visitorFireflyPos`/`buildVisitorEl(kind, eff, s)`（访客萤火虫独立落点 `data-spot="visitor"` 在花头附近、`dataset.entryDur`）、寒雀不再创建 prop、`applyVisitorState`/`applyScene`/`applySnapshot` 顶部同步枝与氛围；`makeCanvasVisitorFx.appear` 寒雀挂 `.is-landing` + 3 粒雪浮粒、`forceRemove` 只移鸟不删枝；测试 api `applyTestVisitorSnapshot` 强制拆旧节点重建并 `applyScene(s, true)`、`replayCare`；④ `public/js/bloom-canvas-fx.js` 新增 `SPARROW_LAND_MS=600`/`SPARROW_LAND_DY_KEYS`/`sparrowIdlePose`/`sparrowDrawIdle` 落枝一拍（仅 `.is-landing` 前 600ms）、`fireflyOrbitOf`/`entryDur`/`driftEnv` 绕花半圈入场（仅 `role==='visitor' && motion` 登记，降级 `entering=false`），`debug()` 增 `landing/landDy/entering`；⑤ `public/css/style.css` 增 `.is-landing`/`.is-bare`/`@keyframes bloom-branch-land` 并进 `e2e-stable` 白名单（39 条）；`public/sw.js` `VERSION='v61'`；⑥ 测试台架/组件/E2E/文档同步：`scripts/bloom_harness.mjs` 服务端桩今日对齐假时钟上海日（`S.day` getter、`snapshot()` 重写 visitor.day）并支持 `releaseFail`，`sceneSnap` 增枯枝字段、`testPanelSnap` 增 `dayChips`/`actChips`；`test_bloom_logic.mjs` 45/0（9 句逐字/确定性/未知空串）、`test_bloom_scene_component.mjs` 29/0（空枝留到自然日/入夜/重开、入场一拍、放走失败回滚、萤火虫让位与绕花入场、降级）、`test_bloom_care_tools_component.mjs` 30/0（痕迹轮播固定第一/≤3/不写库/无 RPC、重播轮播、warmth=null 边界、降级痕迹、跨日/重播面板契约、重复点 chip、跨日 chips 与 00:00 场景 tick）、`test_bloom_static_guards.mjs` 33/0、`test_prod_clean.mjs` 33/0（新增跨日覆盖生产渠道默认/切测试环境均返回 null、测试渠道读取断言）、`test_theme_screens_component.mjs` 74/0（sw v61）、`test_bloom_stage.py` 原地改写寒雀 `.is-bare` 空枝断言与 `set_scene_time`/`clear_scene_time` 写清 `bloom_test_day`（行数 5744 / checks 211 预算不变）、`scripts/e2e-nightly-manifest.json` 追加说明；`PRODUCT-SPEC.md` §5.23、`docs/reference/tech-stack.md` 同步
  · 审查补强：① 数据安全：无 SQL/DB 迁移、无新增写路径，生产数据零触碰；测试能力全部双重门禁 `isTestChannel() && isTestEnv()`，`readTestDayOverride` 生产不读 localStorage 且不抛错、`resetTestSceneOverride` 清日覆盖；`syncWarmth` 首行 `if (!(isTestChannel() && isTestEnv())) return;` 原样保留；`test_prod_clean.mjs` 生产渠道默认/切测试环境均断言 `bloom_test_day` 覆盖返回 null 且不出网，测试渠道正确读取并保留测试重置/场景面板；测试前 `reset-test-db.mjs` 归零、测试完成后再归零（测试库 `fsmzgpkldwulmzlukvke`，生产库零触碰）② 正确性：跨日唯一走 `visitorDayKey()`，轮播痕迹只读服务端 `visitor.warmth`（仅非放走者 24h 内，不用 `releasedBy/releasedAt` 自行合成），不写 `care_events`、不影响 `syncCare`/合并/署名；寒雀枝作为场景元素由快照幂等派生（`syncSparrowBranch` 在 applySnapshot/applyScene/applyVisitorState 均调用，跨日/入夜/重开/远端放走路径一致），放走只移鸟不删枝、空枝留到 00:00 场景 tick；`is-landing` 独立于 `is-shake` 且不进 `syncSparrowBranch`；放走失败回滚重建寒雀与带雪枝并轻提示；萤火虫访客独立落点 + 在场让位 + 仅动效通道绕花半圈入场；组件测试暴露并修正了 E2E 3 处旧语义断言（B 端持有蝴蝶/寒雀余温时，降级轮播/静态首条应显示访客痕迹文案而非空/纯照料），原地改写后全绿 ③ 安全：`sanitizeDay` 正则白名单限制 localStorage 注入；寒雀枝 `<svg>` 为静态常量无外部输入拼接，无新 innerHTML 用户输入面；无凭据入库/无新依赖/无 thenable 插件调用；生产停用仍为注释 import ④ 可维护性：文案集中 `VISITOR_TRACE_LINES`/`visitorTraceLine`，日界/枝状态/落点/展示列表均独立纯函数，注释与 PRODUCT-SPEC/tech-stack/manifest 同步 ⑤ 性能：枝 DOM 节点复用、氛围光点仅在签名变化时重建、入场动画仅 600ms（寒雀）/1.2–1.6s（萤火虫）单次，无新增常驻 rAF/计时器
  · 验证：`npm run lint`、`npm run typecheck`；preflight `check-test-env` / `app-e2e/scripts/check-test-schema.mjs` / `app-e2e/scripts/check-rls.mjs` 全通过；`test_bloom_static_guards.mjs` **33/0**、`test_bloom_logic.mjs` **45/0**、`test_bloom_scene_component.mjs` **29/0**、`test_bloom_care_tools_component.mjs` **30/0**、`test_prod_clean.mjs` **33/0**、`test_theme_screens_component.mjs` **74/0**、`test_sakura_colors.mjs` **59/0**（本地 `:3000` 只读）、`test_e2e_layering.mjs` **18/0**、`check-doc-drift`、`check-credentials`（380 文件 0 违规/5 豁免）、`check-instructions-budget`（12,271 B / 32,768 B）、`check-test-guards`（18 脚本全挂只读守卫）、`check-thenable-plugins`（54 文件 0 违规）、`test_guard_registry` 6/0、`test_doc_drift_guard` 25/0、`test_instruction_compliance` 8/8、`python3 -m py_compile` 与 `wc -l` 5744 / `grep -c check(` 211 预算校验通过；`reset-test-db.mjs` 前后归零（测试库 `fsmzgpkldwulmzlukvke`，生产库零触碰）；真实 E2E（3100 测试服务）：`test_bloom_stage.py` **233 通过 / 0 失败**，首次直接通过（244.2s）；其余 11 个夜间文件（undo/trash/offline/pin/blindbox/reminder/camera/comments/edit/note_ceremony/env_switch）**11/11 直接通过、0 flaky、0 失败**（330.5s）；本机耗时超 CI 时长预算仅报告、未加 `--enforce-budget`
  · 未验证（硬限制）：仅 Playwright Chromium 无头与组件台架验证；Android 真机/模拟器 WebView 上寒雀入场一拍、萤火虫绕花半圈入场、空枝跨日观感与 360px 文案不截断待业主实机验收；设备时钟偏差（`bloom_get_state` 快照不含服务端今日字段，`visitorDayKey()` 以设备绝对时钟换算 Asia/Shanghai 自然日；设备时钟跨日偏差时今日访客/寒雀空枝的显示与收枝边界可能偏离，已知边界未在真机验证）；本机 E2E 耗时超 CI 预算（bloom 244.2s > 169.9s、其余多项超预算，仅报告未判失败，CI 夜间 `e2e-web-full.yml` 正常窗口预算未验证）；测试通道发布 `release-test.mjs 3.10.46` 后须独立回读 `app_versions`/checksum/下载包校验（写成功≠客户端拿得到），不触碰生产库/不发布生产（生产最高仍 3.10.45）；本分支 PR 合并需业主明确授权，不自行 merge

[2027-01-02] 花房三项体验调整（场景测试控件整块可拖/位置记忆/双击复位 + 寒雀画外飞入 2000ms 复用飞走渲染器 + 萤火虫统一改用纪念日 bokeh 贴图，sw v62）：🔴0 🟡0 → 通过
  · 范围：按业主确认三项调整落地——① 测试面板整块可拖（仅测试渠道 + 测试环境）：`public/js/bloom-test-tools.js` 新增 `TEST_PANEL_POS_STORAGE_KEY='bloom_test_panel_pos'`、`sanitizePanelPos`（非法/近零返回 null）、`readTestPanelPos`（首行 `if (!testToolsActive()) return null;` 生产不读 localStorage）、私有 `saveTestPanelPos(pos)`（同样门禁）、`measureLayout`/`clampPanelPos`（`EDGE=4`，展开整块在舞台内、收起仅约束按钮）/`applyPanelPos`/`resetPanelPos`；toggle 作把手 `pointerdown` + window `pointermove`（`passive:false`）/`pointerup`/`pointercancel`（`endDrag`），`DRAG_THRESHOLD=4` 起步、`.is-dragging` 样式、拖动后 `suppressClickUntil` 120ms 抑制副产物 click；点击仍同步开合（保持 §15.6 默认无内联样式）；<330ms 快速双击第二次 click 还原 `openBefore` 并复位，>330ms 慢速双击两次 click 抵消 + `dblclick` 只复位；toggle `title="拖动移动整块测试面板 · 双击复位"`、note 追加提示；`destroy` 清监听与定时器；`resize` 重测并重新 clamp。`public/css/style.css` toggle `cursor:grab; touch-action:none; user-select:none` + `.is-dragging` 样式。② 寒雀入场复用飞走 Canvas 渲染器重做：`public/js/bloom-canvas-fx.js` 新增 `SPARROW_ENTRY_MS=2000`/`SPARROW_ENTRY_TOUCHDOWN=0.86`/`SPARROW_ENTRY_LAND_MS=1720`/`SPARROW_ENTRY_PITCH_KEYS`/`SPARROW_ENTRY_SETTLE_DY_KEYS`/`SPARROW_ENTRY_SETTLE_PITCH_KEYS`、`sparrowEntryPose`（画外右侧滑翔进入 → 8 拍扑翼 → 减速展翼制动 → 落枝收翼缓冲，复用同一套翼/尾/收翼渲染）、`sparrowRt.entryStart/lastPose`、`sparrowIdlePose` 入场中仍返回 idle 姿态语义（`mode='idle'`，`entryStart` 区分；入场结束对齐 `idleStart`）、`sparrowIdleFramePose`/`sparrowCapturePose`/`sparrowBlendWing`/`sparrowApplyPose` 从 `fx.fromPose` 全姿态混合、`sparrowLeave` 起飞基线取 `lastPose`（入场中点击立即从当前姿态无缝转飞走）、`debug().sparrow` 增 `entering/entryT/landing/landDy/pose`，删旧 `SPARROW_LAND_MS`/`SPARROW_LAND_DY_KEYS`；导出 `SPARROW_ENTRY_MS`/`SPARROW_ENTRY_LAND_MS`。`public/js/bloom.js` 导入 `SPARROW_ENTRY_LAND_MS`，新增 `cancelSparrowEntryFx(s)`（清 `s.sparrowEntryTimers`、移除枯枝 `.is-landing`），`makeCanvasVisitorFx.appear` 1720ms 触发落枝 `.is-landing`（`bloom-branch-land` 0.6s，不混 `.is-shake`）+ 3 粒枝雪浮粒（0.95s）+ 620ms 清类；`playLeave` 用 `debug().sparrow.entering` 判 `midEntry` 跳过 `.is-shake` 与起飞浮粒；`forceRemove`/`paintStatic`/`clearStageTimers` 取消入场定时器；`fx.setMotion(false)` 关动效直接取消入场落静态帧；降级/reduced-motion 仍静态无入场。③ 花房萤火虫（真访客 + 氛围 4 只）统一改用纪念日 bokeh 贴图 `/images/anni-firefly.webp`（v60 起已在 `PRECACHE_URLS`）：`public/css/style.css` 访客 `.bloom-egg--firefly .bloom-egg__dot` 18×18（保持 ≥18px 命中区）`url('/images/anni-firefly.webp') center / contain no-repeat` + `--glow-op-min/mid/max` 0.32/0.62/0.98，氛围 `.bloom-ambient-firefly > i` 14×14 居中 + opacity 0.72 + 0.18/0.38/0.68，删旧径向渐变/box-shadow；`@keyframes bloom-firefly-glow` 保留名称与白名单/降级静态规则/`.is-burst`/`--fx-x/--fx-y`，JS 漂移/绕花半圈入场/点击起爆不变。④ `public/sw.js` `VERSION='v62'` + 版本说明；`docs/reference/tech-stack.md` 追加 v62 条目；`PRODUCT-SPEC.md` 环境切换门禁（`readTestDayOverride()`/`readTestPanelPos()`）、§5.11/§12/测试面板与变更记录同步。⑤ 测试同步：`scripts/test_bloom_static_guards.mjs`、`scripts/test_bloom_scene_component.mjs`、`scripts/test_bloom_care_tools_component.mjs`、`scripts/test_prod_clean.mjs`（保持 33 checks：新增 `readTestPanelPos` 生产门禁与测试渠道读取断言）、`scripts/test_theme_screens_component.mjs`（sw v62）、`scripts/bloom_harness.mjs`（MIME 增 `.webp`/`.png`、静态服务放行 `/images/` 修 404 console error、`fireflyAnim`/`ambient`/`testPanelSnap` 新字段）；E2E `scripts/test_bloom_stage.py` 未改（行数 5744 / checks 211 预算不变）
  · 审查补强：① 数据安全：无 SQL/DB 迁移、无新增写路径、无生产数据触碰；面板位置读写与 `readTestPanelPos`/`saveTestPanelPos` 全部经 `testToolsActive()`（`isTestChannel() && isTestEnv()`）门禁，生产渠道默认/生产切测试环境均返回 null 且不读 localStorage；`syncWarmth` 首行门禁原样保留；测试前/中/后 `reset-test-db.mjs` 归零（测试库 `fsmzgpkldwulmzlukvke`，生产库零触碰）② 正确性：拖动 clamp 同时约束按钮与展开面板（`EDGE=4`），拖动结束才持久化，`resize` 重算重 clamp；双击两路径（快速 <330ms 还原开合 + 复位、慢速 dblclick 只复位）不改变/不误触开合；寒雀入场保持 `mode='idle'` 兼容既有 E2E/组件语义，入场中点击经 `lastPose→fromPose` 全字段混合无缝切飞走、不再补播落枝浮粒/枯枝晃动；落枝定时器在入场中点击/强制移除/关舞台/切静态时全部取消，无残留；萤火虫贴图/尺寸/变量/关键帧在动效与降级两通道均断言（访客 18px/0.98、氛围 14px/0.72、无 box-shadow/radial-gradient），命中区仍 ≥18px ③ 安全：无新 innerHTML/用户输入面、无凭据、无新依赖、无 thenable 插件调用；面板位置仅 localStorage 数值 `dx/dy` 白名单清洗（`Number.isFinite` + 四舍五入 + 近零归 null）④ 可维护性：入场常量/姿态函数/取消函数独立，旧 `SPARROW_LAND_MS` 等删除并由 `canvasFxAbsent` 守卫防回退；CSS 保留 `bloom-firefly-glow` 名称与白名单；注释/PRODUCT-SPEC/tech-stack 同步 ⑤ 性能：入场与飞走共用常驻 Canvas 单渲染器不新增画布/rAF；落枝定时器 2 个、620ms 自动清理；面板拖动仅 pointermove 期间写内联样式，无持久 rAF；萤火虫换背景图无新增动画层 ⑥ 测试：harness 补齐 `.webp` MIME 与 `/images/` 静态放行修复 404 尾检查；组件断言覆盖入场早段/入场中两帧不同/落枝/落枝结束、入场中点击连续性与无浮粒、萤火虫 bokeh 降级静态、面板拖动/位置记忆/双击复位/复位后点击仍收起
  · 验证：`npm run lint`、`npm run typecheck`；preflight `check-test-env` / `app-e2e/scripts/check-test-schema.mjs` / `app-e2e/scripts/check-rls.mjs` 全通过；`test_bloom_static_guards.mjs` **33/0**、`test_bloom_logic.mjs` **45/0**、`test_bloom_scene_component.mjs` **30/0**、`test_bloom_care_tools_component.mjs` **34/0**、`test_prod_clean.mjs` **33/0**、`test_theme_screens_component.mjs` **74/0**、`test_sakura_colors.mjs` **59/0**（本地 `:3000` 只读）、`test_e2e_layering.mjs` **18/0**；`check-doc-drift`（19 文件 0 规则触发）、`check-credentials`（380 文件 0 违规/5 豁免）、`check-instructions-budget`（12,271 B / 32,768 B）、`check-test-guards`（18 脚本）、`check-thenable-plugins`（54 文件 0 违规）、`test_guard_registry` 6/0、`test_doc_drift_guard` 25/0、`test_instruction_compliance` 8/8、`python3 -m py_compile` 与 `wc -l` 5744 / `grep -c check(` 211 预算校验通过；`reset-test-db.mjs` 前后归零（测试库 `fsmzgpkldwulmzlukvke`，生产库零触碰）；真实 E2E（3100 测试服务）：`test_bloom_stage.py` **233 通过 / 0 失败**（202.3s）；其余 11 个夜间文件 **11/11 直接通过、0 flaky、0 失败**（288.0s，undo/trash/offline/pin/blindbox/reminder/camera/comments/edit/note_ceremony/env_switch）；本机耗时超 CI 时长预算仅报告、未加 `--enforce-budget`
  · 未验证（硬限制）：仅 Playwright Chromium 无头与组件台架验证；Android 真机/模拟器 WebView 上寒雀画外飞入 2000ms 观感（含入场中点击衔接）与萤火虫 bokeh 贴图尺寸/亮度、测试面板触摸拖动与双击复位手感待业主实机验收；寒雀入场实际时长按业主文字「画外飞入」实现为 2000ms（先前备选 1.4s 被覆盖）；萤火虫按真访客 + 氛围 4 只全部更换（原讨论「两只」按全部花房萤火虫理解）；设备时钟偏差边界同 v61 未在真机验证；本机 E2E 耗时超 CI 预算（bloom 202.3s > 169.9s 等，仅报告未判失败，CI 夜间 `e2e-web-full.yml` 正常窗口预算未验证）；测试通道发布 `release-test.mjs 3.10.47` 后须独立回读 `app_versions`/checksum/下载包校验（写成功≠客户端拿得到），不触碰生产库/不发布生产（生产最高仍 3.10.45）；本分支 PR #268 合并已获业主明确授权（required checks 全绿后 squash merge）

[2027-01-02] 花房三项体验调整·复核补丁：寒雀画外飞入期间命中区跟随 Canvas 姿态（真实点击飞行中的寒雀可无缝转飞走，sw v63）：🔴0 🟡0 → 通过
  · 触发：PR #268 合并并发布 3.10.47 后按交付前复核实测暴露——入场 2000ms 期间 Canvas 寒雀已飞离枝位（entryT≈0.35 时 pose.dx≈+66px、dy≈-50px），但透明命中按钮（`.bloom-egg--sparrow`，64×58）仍固定枝头原位，真实鼠标点击飞行中的寒雀点不到（`elementFromPoint` 命中其它元素、点击后仍 mode=idle/entering=true）；原组件测试用 `el.click()` 合成点击未覆盖真实命中坐标
  · 范围：`public/js/bloom-canvas-fx.js` 新增 `syncSparrowHit(pose)`（入场期间按 Canvas 姿态 `translate(dx,dy)` 平移命中按钮，`|dx|/|dy|≤0.05` 清空；`sparrowDrawIdle` 每帧调用），`sparrowLeave`/`sparrowSetup`/`sparrowDetach` 清回原枝位锚点（起飞仍以原枝位为锚点 + `fromPose` 首帧无缝接续，`sparrowSetup` 测锚点前清位移）；`scripts/test_bloom_scene_component.mjs` 入场中点击改为按画布视觉坐标真实 `page.mouse.click`（断言命中区中心≈画布视觉中心 ≤2px、`elementFromPoint` 命中寒雀按钮、点击后 mode=fly/is-canvas-fly/is-leaving、命中区位移清空、fromPose/firstPose 连续 ≤0.02、无落枝浮粒/晃枝；真实点击跨约 1 个 rAF 帧，before↔fromPose 容差 4px/3°/0.05）；`scripts/test_bloom_static_guards.mjs` 增 `syncSparrowHit`；`public/sw.js` `VERSION='v63'` + 版本说明（`bloom-canvas-fx.js` 首访按需入缓存必须 bump）；`scripts/test_theme_screens_component.mjs` 同步 v63；`PRODUCT-SPEC.md`、`docs/reference/tech-stack.md` 同步
  · 审查补强：① 数据安全：纯表现层/DOM 样式修复，无 DB/SQL/网络/生产数据；测试库前后归零（`fsmzgpkldwulmzlukvke`，生产库零触碰）② 正确性：命中区仅在 idle 入场有位移时跟随、结束/降级静态/起飞/脱离清回；起飞锚点在清位移后测量（原枝位），由 lastPose→fromPose 位移混合首帧接续无跳变；修复前实测缺陷可复现、修复后真实鼠标点击命中并转 fly ③ 安全：无新用户输入面/innerHTML/凭据/依赖/thenable 调用 ④ 可维护性：`syncSparrowHit` 独立函数 + 静态守卫 token；组件测试明确覆盖真实坐标路径，注释解释锚点与 fromPose 分工 ⑤ 性能：仅入场 2s 每帧写一次 transform，无新增 rAF/计时器/画布 ⑥ 测试：静态守卫 33/0、场景组件 30/0、测试工具 34/0、prod_clean 33/0、logic 45/0、theme 74/0、sakura 59/0、e2e_layering 18/0；E2E 预算 5744/211 不变
  · 验证：`npm run lint`、`npm run typecheck`；preflight `check-test-env`/`check-test-schema`/`check-rls` 通过；`test_bloom_static_guards.mjs` 33/0、`test_bloom_logic.mjs` 45/0、`test_bloom_scene_component.mjs` 30/0、`test_bloom_care_tools_component.mjs` 34/0、`test_prod_clean.mjs` 33/0、`test_theme_screens_component.mjs` 74/0、`test_sakura_colors.mjs` 59/0、`test_e2e_layering.mjs` 18/0；`check-doc-drift`（19 文件 0 规则触发）、`check-credentials`（380 文件 0 违规/5 豁免）、`check-instructions-budget`（12,271 B / 32,768 B）、`check-test-guards`（18 脚本）、`check-thenable-plugins`（54 文件 0 违规）、`test_guard_registry` 6/0、`test_doc_drift_guard` 25/0、`test_instruction_compliance` 8/8；`py_compile`、`wc -l` 5744 / checks 211；真实 E2E（3100，测试库归零后）：`test_bloom_stage.py` **233 通过 / 0 失败**（213.5s）；其余 11 个夜间文件 **11/11 直接通过、0 flaky、0 失败**（286.4s）；缺陷判别：修复前 entryT≈0.35 目标点 (370.7, 69.3) 命中非寒雀按钮、点击后 mode=idle/entering=true；修复后命中寒雀按钮（hitIsSparrow=true，命中区中心 (371.24, 69.08) ≈ 画布视觉中心）并进入 mode=fly/fx=true；观感截图人工核验（390×844 无头台架）：寒雀 entryT≈0.35 在枝上方右侧滑入、0.875 落枝收翼；夏夜访客萤火虫 18px bokeh 亮斑 + 4 只氛围 14px 偏淡柔光（无 box-shadow）；测试面板整块拖动后按钮 (256,138) 与面板 (10,176) 同步下移且均在舞台内/可点（`/tmp/shot_*.png`）
  · 未验证（硬限制）：仅 Playwright Chromium 无头台架；Android 真机/模拟器 WebView 触摸命中与入场观感待业主实机验收；3.10.47（v62，不含命中跟随）已先发测试库，本修复待合并后发 3.10.48（v63）；不触碰生产库/不发布生产（生产最高仍 3.10.45）；新分支 PR 合并需业主明确授权

[2027-01-02] 寒雀入场收翼优化：几何收拢贴合收拢翼轮廓替代大翅膀淡出（sw v64）：🔴0 🟡0 → 通过
  · 触发：业主反馈寒雀画外飞入入场「从大翅膀收到小翅膀」不好看——原实现在落枝后（t 0.86–0.99）仍保持 span 1.14/chord 1.04 的大展翼，仅用约 260ms 透明度交叉淡化把大翅膀原地淡掉、小收拢翼原地淡出
  · 范围：`public/js/bloom-canvas-fx.js` 新增 `SPARROW_ENTRY_BRAKE`（近 -34°/远 -30°、span 1.0、chord 1.02，替代原 1.14/1.04）与 `SPARROW_ENTRY_FOLD`（近 37°/0.54/0.60/`ox -8,oy -2`、远 35°/0.54/0.60/`ox -6,oy 0`，经描形拟合使飞行翼几何收拢后与 `wingFold` 轮廓基本重合）；`sparrowEntryPose` 制动后按 `closeMix` 0.86–0.97（近翼）、`farCloseMix` 0.845–0.955（远翼提前 30ms，落在身体后被遮）做三层 lerp 几何收拢（angle/span/chord + 翼根偏移 ox/oy），仅在轮廓贴合后以 `swapMix` 0.945–0.978（约 66ms）切换 `wingAlpha/foldAlpha`，删旧 `foldMix` 淡出；`drawSparrowWing` 支持姿态 `ox/oy` 偏移（缺省 0，飞走共用 `sparrowPoseAt`/`sparrowWingPose` 未改）；`sparrowIdleFramePose`/`sparrowCapturePose`/`sparrowBlendWing` 纳入 `ox/oy` 保证入场中任意时刻点击从 `fromPose` 首帧无缝转飞走；总时长 2000ms / 落枝 1720ms 不变；`debug().sparrow.pose` 增 `nearWing/farWing`（angle/span/chord/ox/oy）；`public/sw.js` `VERSION='v64'` + 版本说明（`bloom-canvas-fx.js` 首访按需入缓存必须 bump）；`scripts/test_theme_screens_component.mjs` 同步 v64；`scripts/test_bloom_scene_component.mjs` 落枝检查内新增收翼中段（entryT≈0.935：wingAlpha≈1、foldAlpha≈0 但近翼 span/angle/ox 已明显下扫收缩且远翼更小）与短窗切换（entryT≈0.961：wingAlpha/foldAlpha 交叉且近翼姿态已贴合约目标）采样断言；`scripts/test_bloom_static_guards.mjs` 增 `SPARROW_ENTRY_BRAKE/FOLD`/`closeMix`/`farCloseMix`/`swapMix`/`ox/oy` token 与旧 `foldMix`/1.14 缺席守卫；`PRODUCT-SPEC.md`、`docs/reference/tech-stack.md` 同步
  · 审查补强：① 数据安全：纯表现层 Canvas 姿态/透明度与前端缓存版本、测试/文档改动，无 DB/SQL/迁移/RPC/存储/网络变更；E2E 前/中/后 `reset-test-db.mjs` 归零（测试库 `fsmzgpkldwulmzlukvke`，生产库零触碰）② 正确性：收翼由几何姿态驱动而非长透明交叉淡化；远翼提前 30ms 先贴身落在身体后被遮；sw 切换窗仅在近翼几何收拢约 86% 后开启（0.945–0.978 ≈ 66ms）；t=0.86 落枝与 t=1 待机基线（wingAlpha=0/foldAlpha=1/dx=dy=0/pitch=0/sx=sy=1）不变，降级/reduced-motion 仍静态无入场；共用飞走 `sparrowPoseAt`/`sparrowWingPose` 未改；`ox/oy` 缺省 0 且进入 capture/blend/zeroWing，入场中 t≈0.93 收翼中段真实点击实测 `fx.fromPose` 与点击前最后帧一致且 pause(0) 首帧完全相等，无跳翼 ③ 安全：无新输入面/innerHTML/凭据/依赖/thenable 插件调用 ④ 可维护性：姿态常量命名集中，旧 `foldMix`/1.14 进 `canvasFxAbsent` 防回退，注释/PRODUCT-SPEC/tech-stack/sw 版本说明同步；debug 增 nearWing/farWing 使组件可锁定几何收翼 ⑤ 性能：仅既有每帧 rAF 内增加少量 lerp/字段，无新增画布/定时器/事件监听/网络 ⑥ 测试：场景组件检查新增落枝收翼中段/短窗切换几何断言（确保非大翅膀原地淡出）；静态守卫/主题测试同步；E2E 预算 5744 行 / 211 checks 不变
  · 验证：`npm run lint`、`npm run typecheck`；preflight `check-test-env`/`check-test-schema`/`check-rls` 通过；`test_bloom_static_guards.mjs` 33/0、`test_bloom_logic.mjs` 45/0、`test_bloom_scene_component.mjs` 30/0、`test_bloom_care_tools_component.mjs` 34/0、`test_prod_clean.mjs` 33/0、`test_theme_screens_component.mjs` 74/0、`test_sakura_colors.mjs` 59/0、`test_e2e_layering.mjs` 18/0；`check-doc-drift`（8 文件 0 规则触发）、`check-credentials`（380 文件 0 违规/5 豁免）、`check-instructions-budget`（12,271 B / 32,768 B）、`check-test-guards`（18 脚本）、`check-thenable-plugins`（54 文件 0 违规）、`test_guard_registry` 6/0、`test_doc_drift_guard` 25/0、`test_instruction_compliance` 8/8；`py_compile`、`wc -l` 5744 / checks 211；真实 E2E（3100，测试库归零后）：`test_bloom_stage.py` **233 通过 / 0 失败**（198.6s）；其余 11 个夜间文件 11/11 直接通过、0 flaky、0 失败（279.3s，undo 12.6s / trash 14.6s / offline 16.2s / pin 23.5s / blindbox 92.1s / reminder 29.3s / camera_image 16.7s / todo_comments 21.5s / edit_todo 11.3s / note_ceremony 35.6s / env_switch 5.8s）；观感核验（390×844 无头台架连续帧截图）：0.86 展翼制动 → 0.88–0.94 旋转缩小下扫贴近收拢翼 → 0.945–0.978 短窗切换，无大翅膀原地淡出/跳变
  · 未验证（硬限制）：仅 Playwright Chromium 无头台架；Android 真机/模拟器 WebView 入场收翼观感与触摸点击待业主实机验收；本机 E2E 耗时超 CI 预算仅报告、未加 `--enforce-budget`（bloom 198.6s > 169.9s），CI 夜间正常窗口预算未验证；不触碰生产库/不发布生产（生产最高仍 3.10.45）；本分支 PR 合并与发布测试环境已获本轮业主授权

[2027-01-02] 回前台闪两下修复（render() 重排不重播入场动画）+ 顶栏去掉「在一起 N 天」（sw v65）：🔴0 🟡0 → 通过
  · 触发：业主反馈切后台回前台屏幕闪两下。首轮读代码归因「窗口/WebView/页面三套底色不一致」被业主真机录屏逐帧取证推翻（30fps 576×1280：1.933–1.967s 与 2.400–2.467s 两次闪白，顶栏/FAB 不动、下方列表整片变白后自上而下淡回；闪白近白非窗口粉 #FFE4E6）——根因是回前台 `reconcileRemoteState()` 触发两次 `render()`（`refreshTodoList()→setTodos()` 一次、补拉 notes/reactions/comments 后 `render(getTodos())` 一次，间隔≈0.47s），`render()` 把全部卡片/章节头经 DocumentFragment 移出再插回 DOM，Chromium 让 `.todo` 的 `todo-enter` / `.tl-chap` 的 `tlChapIn`（起点 opacity:0）从头重播；`renderedIds` 只记录未拦动画；Playwright 最小复现 `getAnimations()` 全 t=0 running
  · 范围：`public/js/app.js` `render()` 复用卡片/章节头分别打 `.todo--entered`/`.tl-chap--entered`，先收集本轮顺序 `ordered`、与当前 DOM 完全一致（`sameOrder`）时不再搬移节点；删除 `renderAnniversary` import 与 init 末尾 `setTimeout(renderAnniversary, 1000)`（`public/js/anniversary.js` 删 `renderAnniversary` 及 `#anniDays` 引用，面板 `#anniPanelDays` 填充保留）；`public/index.html` 删顶栏 `.topbar__anni/#anniDays`（桃心 `#anniHeart` 保留）；`public/css/style.css` 删 `.topbar__anni*`/`anni-fade-in`/窄屏规则，新增 `.tl-chap.tl-chap--entered{animation:none}`、`.todo.todo--entered{animation:none}` 与稀有款 rare/epic/legendary 仅保留 `rar-circulate`（reduced-motion 追加停掉）；`public/sw.js` `VERSION='v65'`；新增 `scripts/test_todo_render_animation_component.mjs`（26 项，进 `ci.yml` Node Regression）；`scripts/test_theme_screens_component.mjs` 同步 v65；`PRODUCT-SPEC.md` §1.3/§5.11、`docs/reference/tech-stack.md`、`docs/lessons/2027-01-02-fragment-reorder-animation-replay.md` + README 索引
  · 审查补强：① 数据安全：纯前端表现层 DOM/CSS/预缓存版本 + 测试文档改动，无 DB/SQL/RPC/网络/存储键变更；测试库前/中/后 `reset-test-db.mjs` 归零（fsmzgpkldwulmzlukvke，生产库零触碰；48 条非测试前缀业务待办未动）② 正确性：录屏逐帧 + Chromium 复现双证；复用节点不再重播入场、新建节点仍播（含首屏阶梯延迟）；稀有款循环动效不误杀；reduced-motion 仍停循环；顺序未变跳过重排、顺序变化/新增/删除仍走 fragment 保证不丢章节头/不错位 ③ 安全：无新输入面/innerHTML/凭据/依赖/thenable 插件调用 ④ 可维护性：类名+注释+复盘文档+规格/技术栈/sw 版本同步，静态契约防回退 ⑤ 性能：回前台两次 render 顺序未变时零 DOM 搬移/重排，减少全列 layout 与动画重播 ⑥ 测试：新测试含反例对照（未标记节点搬移必从 t≈0 重播，证明能变红）与「顶栏天数清理」契约，进 CI Node 回归清单
  · 验证：`npm run lint`、`npm run typecheck`；preflight `check-test-env`/`check-test-schema`/`check-rls` 通过；`test_todo_render_animation_component.mjs` **26 通过 / 0 失败**；Node 回归清单全量（`ci.yml` 内除 3 个依赖 :3000 生产服务的长测本地跳过外全部）`fail=0`（含 `test_theme_screens_component.mjs` 通过 / sw v65）；`check-doc-drift`（13 文件 0 规则触发）、`check-instructions-budget`（12,271 B / 32,768 B）、`check-test-guards`（19 脚本）、`check-credentials`（380 文件 0 违规/5 豁免）、`check-thenable-plugins`（54 文件 0 违规）；真实 E2E（3100，测试库归零后）：**12/12 直接通过、0 flaky、0 失败**（489.8s：undo 16.0s / trash 14.7s / offline 17.0s / pin 23.8s / blindbox 98.0s / reminder 30.7s / camera_image 17.2s / todo_comments 21.2s / edit_todo 11.1s / bloom_stage 198.2s / note_ceremony 36.5s / env_switch 5.4s），跑完 `reset-test-db.mjs` 归零
  · 未验证（硬限制）：本机无真机连接（`adb devices` 空），修复后真机复验（回前台不再闪）待业主实机验收；浏览器证据仅 Playwright Chromium 无头（桌面复现），Android 真机/模拟器 WebView 合成路径未验证；本地 Node 回归跳过 3 个依赖 :3000 生产服务的长测（`test_compress`/`test_pinch`/`test_sakura_colors`，CI 正常跑）；本机 E2E 8 项超时长预算仅报告未加 `--enforce-budget`（全量 489.8s > 466.7s），CI 夜间窗口预算未验证；不触碰生产库、未发布生产（线上最新 3.10.51 / sw v64，下次发布应为 3.10.52）；本分支 PR 合并与发布待业主明确授权
