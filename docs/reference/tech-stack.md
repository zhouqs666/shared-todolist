# 技术栈速查（事实清单）

> 事实清单，非行为规则；从 `AGENTS.md` 附二迁出（W4/G10）。规则本体见 [AGENTS.md](../../AGENTS.md)，发布操作见 [docs/release-runbook.md](../release-runbook.md)。
> 校准：2026-12-26（补花房 Canvas 2D 动效定稿整合与来访者事实；前次 2026-12-17 W4 迁移 + 修正 CI 静态检查清单）。

- **前端**：原生 HTML/CSS/JS（无框架），ES Module；**后端**：Supabase（PostgreSQL + Auth + Realtime），无自建服务器
- **打包**：Capacitor → Android APK（`com.love.todo`）；**PWA**：`manifest.webmanifest` + `sw.js`
  （仅浏览器环境生效，原生 bypass；版本号见文件内 `VERSION` 常量）
- **发布通道**：A 热更新（`release.mjs` / `release-web.yml` 审批门）+ B APK（`release-apk.mjs` /
  `release-apk.yml` 审批门）+ App 内自更新（`apk-update.js` + 自研 `ApkInstallerPlugin`）+
  测试通道（`release-test.mjs` 热更 / `build-test-apk.mjs --publish` 壳更新，只发【测试项目】——
  真机测试包自动收到，不经审批门，内容护栏强制包内 supabase.js 指向测试库；详见 release-runbook；
  测试包另做两件事：assets JS 转译 chrome62（老 WebView 测试机）+ **仅测试包**注入
  `webContentsDebuggingEnabled`——根 `capacitor.config.json` 不含该开关，正式包不可调试）；
  回读校验 `verify-release.mjs` / `verify-apk-release.mjs`（只读、可当 CI 门禁）；`release-web.yml` publish 后顺带跑
  `dora-metrics.mjs` 写进 Run Summary（`continue-on-error: true`——观测不该把已成功的发布变成红灯）
- **Capacitor 插件（2026-10-03 核实）**：`@capacitor/app`（`App.getInfo()`）/ `LocalNotifications` /
  `SplashScreen` / `@capgo/capacitor-updater`（热更）/ 自研 `ApkInstallerPlugin`；**状态栏无独立插件**
  （原生 `MainActivity` 的 WindowCompat/InsetsController + `styles.xml` 直接控制）
  ⚠️ **Capgo 版本会改变调用契约**：`@capgo/capacitor-updater` **≥8.52** 自建模式下 `download()`
  无条件要求 `checksum`（sha256），缺了抛 `Checksum required` 且被客户端静默吞掉 ⇒ 升依赖前
  必须核对客户端调用签名（见铁律三）
- **图标资源（2026-12-05 第五版）**：源在 `scripts/icon-source/*.svg`（**6 个变体**：
  `app-icon.svg` 桌面**自适应前景**（奶白手写体字标 `l♥ve`，透明底，字形抽成路径写死 ⇒ 不依赖系统字体）/
  `app-icon-bg.svg` 桌面**自适应背景**（满幅不透明粉底 clay 渐变）/
  `app-icon-heart.svg` 透明底柔光 3D 粉心（**启动图专用**）/
  `app-icon-opaque.svg` 圆角方块底 / `app-icon-square.svg` 满版方形底 / `app-icon-favicon.svg` 标签页图标
  —— **网页端三个源保持原样，仍是桃心**），
  由 `node scripts/generate-icon-assets.mjs` 用本机 Chrome headless 派生**全部 42 个产物**
  （41 个 PNG + `public/favicon.svg`：Android **自适应背景**各密度 + **自适应前景**各密度 +
  legacy 图标各密度 ×2、PWA icon-192/512 + maskable-512、apple-touch-icon、启动图全套 17 变体）。
  **改了图标源必须重跑该脚本**，否则会出现"某个密度忘了换"的漂移。
  `node scripts/check-icon-assets.mjs` 把这条契约变成机器判定，含
  **lock 文件**（`scripts/icon-assets.lock.json`：源与产物的 sha256 —— 像素再对也不能证明
  "这张图是当前源生成的"）、**像素级 alpha 校验**（**桌面背景层必须满幅不透明**
  —— 四角 alpha=255、不透明占比 ≥ 0.97，逐密度查；legacy 合成图同样必须满幅不透明，
  否则平台给 legacy 套的**白底**会从半透明位图里透出来）、
  **字标形状断言**（不透明占比 / 包围盒 / 边中点 / 穿心轴的最暗像素 / **字标居中** /
  **墨迹够亮 ≥200**（奶白字 244–245，换成粉心会掉到 ~139 ⇒ 判红）/
  **墨迹连通块 ≥3**（`l`/心/`v`/`e` 四个独立字形 ⇒ 一坨白方块判红））、
  **自适应前景安全圆断言**（最远墨迹 ≤ 33dp / 108dp 画布 ——
  超出就会被启动器圆形遮罩裁掉一截，肉眼在小图上发现不了）。
  ⚠️ **桌面图标外圈的根因（2026-12-04 → 12-05 的教训，两轮）**：桌面上那层底衬**从来不是我们画的**，
  但**它也不是"启动器给所有图标统一铺的"** —— 12-05 抽屉真机实证：其它 App（音乐/萤石/云服务…）
  一个黑底都没有，只有我们露馅了。
  ① **legacy 路径**：Android 8.0+ 给传统图标套**固定白底**（12-04 真机实证：白圆圈 + 白玻璃心）⇒
     2026-12-04 那版"删掉 adaptive"反而领来了它，**别再去删 adaptive**。
  ② **adaptive 路径**：Android 8.0 的 `AdaptiveIconDrawable.draw()` 会**先把整块画布
     `drawColor(Color.BLACK)` 铺成不透明黑**再画背景层与前景层（[源码出处](https://stackoverflow.com/a/50293279)）
     ⇒ 背景层写"透明色"等于**在黑底上画透明色 = 什么都没画** ⇒ 黑底原样露出、被遮罩裁成图标形状。
     **自适应图标的背景层在原理上就不可能是透明的。**
  ⇒ **别的 App 没黑底，是因为它们位图不透明、把自己的形状整个画出来把底衬盖住了**；
  我们是唯一"底衬之外什么都没有"的图标。**看到别人没底衬 ≠ 平台没铺底衬。**
  ⇒ **第五版的最终解 = 放弃"心浮在壁纸上"，改成「不透明粉底 + 奶白字标」**：
     背景层给满幅不透明品牌粉（`@mipmap/ic_launcher_background`，逐密度查像素），
     底色由我们自己给，启动器只裁形状；legacy 走「背景+前景合成」的满幅不透明位图，
     取景 = 108 画布中央 72dp（与自适应可见区一致 ⇒ 两条路径字标一样大）。
  ⇒ **守卫要断言"平台最终会画出什么"，不是"我们声明了什么"** —— "背景层必须透明"那条断言当时
     就是错的：它把一条**会产生黑底**的规则固化成了铁律（独立审查只查了 XML 正确性，没查平台渲染）。
  ⇒ **给业主看"真机效果"前必须用真机截图反解取景方式**，别按规范推演。
  ⚠️ **「检查脚本全绿」是一句没有信息量的话**：判据是"把产物搞坏之后它真的会红吗"。
  反例已固化成用例进 CI：`scripts/test_icon_guards.mjs`（**22 个反例**：改源没重跑 / 手改产物 /
  截断产物 / 粉色实心圆 / 裸心冒充 PWA 图标 / 圆角图冒充 maskable / 注释里塞假心形路径 /
  渲染器没产出文件 / **adaptive 定义被删** / **背景层改成透明色** / **前景超出安全圆（失败原因唯一）** /
  **adaptive XML 注释里塞假 background** / **背景层指向提到过位图但本身透明的 drawable** /
  **根标签被写成 vector** / **背景位图本身是透明的** / **前景是粉心** / **前景是一坨白方块** /
  **背景位图是纯黑** / **anydpi 目录里塞同名影子资源** / **背景整体半透明** /
  **legacy 只剩粉底** / **legacy 套了个大白环** / **背景中间一条透明缝**）
  + `scripts/test_png_lib.mjs`（PNG 解码库单元测试）。
  ⚠️ **背景层除了"不透明"，还必须查"是不是粉的"**（2026-12-05 独立审查实测出的假绿）：
  只查 alpha ⇒ 一张**纯黑**背景位图 exit=0 全绿 —— 而那正是 12-05 真机事故的形状。
  ⇒ 守卫现在逐密度断言：四角 alpha=255、**minAlpha ≥ 250**（opaqueFrac 用 alpha≥128 计数，
  整张 alpha=200 的图会被算成"不透明"）、**平均色 R−B ≥ 25 且 R ≥ 150**（黑/灰/白/紫都判红）、
  **legacy 合成图里奶白字标必须在（亮像素占比 0.02–0.15）**。
  ⚠️ **anydpi 目录里的同名影子资源会顶掉我们生成的 PNG**（v26 版本限定优先于密度匹配）⇒
  守卫禁止 `ic_launcher_background/foreground` 名下出现任何**非 PNG** 资源。
  ⚠️ **"取第一个匹配"在注释剥离失效时会恒真**：心形路径改成**收集全部候选再比集合**，
  否则 stripComments 一坏，"各源心形一致"就变成永远通过（实测已复现并修掉）。
  ⚠️ **Chrome 的退出码不可信**（目录不存在/只读时它照样 exit 0 但一个字节都没写）⇒
  生成脚本以**产物本身**（存在/非空/是 PNG/尺寸对）为判据。
  ⚠️ **自适应前景的取景 ≠ 预览的取景**：前景画布 108dp，启动器只显示中间 72dp ⇒
  真机上心占可见图标约 72%，比"按整幅 108dp 渲染"的预览大 1.5 倍（预览别当真机）。
  ⚠️ **换图标必须同时 bump `public/sw.js` 的 `VERSION`**：图标被 SW 的 cache-first 策略缓存过，
  不 bump ⇒ 浏览器一直从旧缓存返回旧图（Web 端图标永远不变）。
  复盘见 [docs/lessons/2026-12-04-android-icon-transparent-background.md](../lessons/2026-12-04-android-icon-transparent-background.md)
- **Storage bucket**：`todo-attachments`（图片附件，公开读）/ `app_updates`（热更 zip + APK）
- **CI/CD（7 个 workflow）**：`ci.yml`（Node 回归 + admin Playwright E2E + actionlint + 8 个结构性检查 +
  ESLint + `tsc --noEmit`，见下方清单；`Analyze (javascript-typescript)` 为 CodeQL required check）、
  `dependabot-auto-merge.yml`（Dependabot 纯开发工具 minor/patch 自动开启 auto-merge）、
  `release-web.yml`（仅手动预演/演练，日常发版以本地 `release.mjs` 为唯一入口）、
  `release-apk.yml`（仅手动，通道 B 强制 CD）、`e2e-web-full.yml`（每晚 20:12 北京，12 个双账号 E2E）、
  `e2e-watchdog.yml`（每天 12:45 UTC 检查夜间是否按时运行）、`codeql.yml`（静态扫描，default 查询集）。
  两个写生产的工作流共用 `production` 审批门但**各有 concurrency 组**（`release-web` / `release-apk`），
  写不同的表/对象，互不需串行。
  ⚠️ `schedule` cron **按 UTC 解释**（本项目 `12 12 * * *` = 北京 20:12；`45 12 * * *` = watchdog），
  且定时任务只在**默认分支**运行
- **供应链安全**：所有 `uses:` 固定到完整 commit SHA + `# vX.Y.Z` 注释（注释是 Dependabot 判断当前版本的
  唯一依据，缺了 = 安全补丁静默进不来；"固定 SHA"与"Dependabot 推更新"是一对，缺一不可）；仓库已开
  `sha_pinning_required`、secret scanning + push protection、Dependabot alerts / security updates（版本更新由
  `.github/dependabot.yml` 驱动）、`SECURITY.md` 私密上报；Dependabot **刻意不含 gradle**（`android/` 是生成工程，
  CVE 已由 alerts 覆盖）；取 SHA：`gh api repos/<owner>/<repo>/git/ref/tags/<tag>`（`type=tag` 再解一层）。
  main required checks 共 4 项：`ci.yml` 三个 job + CodeQL `Analyze (javascript-typescript)`；
  Dependabot auto-merge 仅覆盖纯开发工具 minor/patch（`scripts/_lib-dependabot-automerge.mjs` fail-closed，
  排除 `@supabase/*`/`@capacitor/*`/`@capgo/*` 与运行时依赖），已暂缓大版本（React 19 / Capacitor 9 / Capgo 9）
  写入 `ignore: version-update:semver-major`；开放依赖告警 5 条（合并 #228 后，0 high / 5 medium）跟踪见
  [docs/security-alerts.md](../security-alerts.md)；
  gitleaks 评估后暂缓（已有 secret scanning + push protection + `check-credentials.mjs`）。
  ⚠️ `dependabot-auto-merge.yml` 使用 `pull_request_target`，公开仓库默认 Actions 策略会阻止该事件
  （run `startup_failure`、0 job）；仓库已建 scoped Actions event policy（id 34948，仅该工作流，
  allowed_events `pull_request_target` + `workflow_dispatch`）。2026-12-17 实测 #202/#203 自动合并
  并补发 main CI 成功；删改该 policy 会让 auto-merge 再次静默失效。
- **双环境切换（2026-10-06；2026-12-17 所有渠道包均保留）**：一个包测试/生产可切（`env-switch.js`，
  所有渠道包长按头像 → 账号菜单「切换环境」→ 确认 → 写 `app_env` + reload；`resolveEnv` 标记优先、
  缺省跟随渠道身份；测试重置/场景测试等测试专用工具仅测试渠道包可用（场景测试还需当前为测试环境））；测试环境角标在登录页与顶栏；`supabase.js`
  内含两套 anon 配置（主默认 + 显式对）——渠道身份决定无标记设备的默认环境；离线队列
  `@test` 分键、切环境取消提醒（铁律一例外段有完整护栏清单）
- **本地服务**：`serve.mjs`（端口 3000，生产库，仅手动自测）／`serve-test.mjs`（端口 3100，测试库，跑 E2E 必用）
- **测试库维护**：`reset-test-db.mjs`（归零）/ `check-test-env.mjs`（隔离）/ `check-test-schema.mjs`（契约）/
  `check-rls.mjs`（RLS 探针）；**App E2E 走 CDP 直连**（`app-e2e/utils/cdp.js`，mocha 直跑，
  不走 wdio——真机 UIA2 树查询会永久阻塞；命令与证据链见 `app-e2e/README.md`）
- **SQL 自动应用**：`apply-sql.mjs`（铁律三主通道；凭据 = 作用域受限 PAT `.env` 的 `SUPABASE_ACCESS_TOKEN`，
  sbp_fc_ 开头——账号级资产，绝不入库/入日志，怀疑泄露即 Dashboard 撤销重发换 `.env` 一行；
  setup 与安全设计见脚本头部注释；端点官方标注 experimental/Beta）
- **Web E2E 跑批**：`run-web-e2e.mjs`（`--files` / `--keep-data` / `--no-retry` / `--fail-on-flaky` /
  `--enforce-budget`）；依赖钉在 `scripts/requirements-e2e.txt`（CI 与本地同版本）；**夜间清单冻结 12 条**（P1-5）；
  **P0（2026-12-27）加场景登记 + 预算棘轮**：`scripts/e2e-nightly-manifest.json` 登记每文件场景、
  `maxLines` / `maxChecks` / `maxDurationSec` 与 `totalMaxDurationSec`（超行数/`check(` 数即 PR 红）；
  **P1/P2（2026-12-28）收口**：P1 将 bloom §9/§16、blindbox §4+§11.1、undo H1、camera 图源契约、env
  离线分键下沉 PR 门禁 Node/组件测试（`test_bloom_static_guards.mjs` / `test_bloom_registry.mjs` /
  `test_bloom_visual_probe.mjs` / `test_blindbox_logic.mjs` / `test_image_source_contract.mjs` /
  `test_offline_queue_env.mjs` + `test_toast_component.mjs` 同步守卫，均挂 `guardReadOnly` 进 `ci.yml`
  Node Regression；后续轮再下沉 trash/reminder/comments/note_ceremony → `test_trash_component.mjs` /
  `test_reminder_component.mjs` / `test_comments_component.mjs` / `test_note_ceremony_component.mjs`，
  edit/pin 保存与置顶契约 → `test_edit_todo_contract.mjs` / `test_pin_contract.mjs`，`test_offline_queue_env.mjs`
  扩至 20 项；P1 收尾轮再下沉 bloom §13–§15 的四时场景/照料轮播/测试工具面板/FX 通道/30 档 sweep →
  新增 `scripts/bloom_harness.mjs` 台架与 `test_bloom_scene_component.mjs`（29）/ `test_bloom_care_tools_component.mjs`
  （30）/ `test_bloom_fx_sweep_component.mjs`（35）；全部挂 `guardReadOnly` 进 `ci.yml` Node Regression），
  manifest 行数/`check(` 上限逐文件下调（bloom 5,744/211、blindbox 1,101/159、trash 134/10、camera 162/10、
  edit 171/11、env 178/15 等），并压缩固定开销（`E2E_RUNNER=1` 跑批模式跳过重复自清理、Realtime `joined`+3s
  推送就绪缓冲且 comments 与其它检查重叠、`wait_until` 默认 30ms、login/click/reload 去冗余等待、camera
  被动 response 计数与原生等待、note 3 次登录不读待办列表改 wait_list=False 只等 app-ready、camera 登录保持等首屏
  基线落地（wait_list=False 实测更慢，且有启动基线整份替换列表的已知边界）、
  note 内容/按钮文案读取改 text_content（避开 --show 淡入首帧 opacity=0 时 Chromium innerText 空串）、
  reminder/bloom/env 按 response 实锤抵扣 track.js 幂等补投 events 409 噪声；
  env_switch 离线草稿入队前等 `data-list-ready`（防 app init 末尾补发已有离线队列当成待联网重放清空
  `@test` 键）、blindbox 图鉴常驻提示与格子同轮等待可见收口）；
  P2 `run-web-e2e.mjs` 新增 `--enforce-budget` 硬约束（显式传 flag 且超单文件/全量预算 → 退出码 1；
  默认只报告；`--files` 子集不比较总时长；夜间 workflow 显式启用；`shouldFailForBudget` 由守卫负例自证），
  时长预算以 2026-12-28 六轮 CI 实测较慢值 ×1.15 且逐项不超旧基线重新校准（`totalMaxDurationSec = 451.7`，
  bloom 169.9 / blindbox 100.6 等；旧 574.8s 基线 -21.4%），`run 52283910114` 277.0s、`run 52286259723` 276.6s
  均 12/12 直接通过、0 flaky（后者初版预算下 undo 9.5>9.0 判 1 项超预算；`run 52288002179` 慢环境 408.1s
  且 `test_trash.py` 删除→撤销竞态失败 → 已改为刷新验真并清回声，按六轮较慢值重校准；`run 52290336438`
  383.6s，trash 修复后 PASS 8.1s，`test_bloom_stage.py` 蝴蝶提前点击缺陷已修复为等停驻花/叶后点击，
  camera 10.8s 略超旧基线封顶 10.3s；`run 52293205764` 468.0s（含重试）10 直接通过/2 flaky/0 失败：
  blindbox 首次 87.4s 常驻提示瞬态、env 首次 3.8s 启动离线队列补发竞态 → 已分别改为等待提示可见与
  入队前等 data-list-ready；camera 10.9s 仍受旧基线封顶 10.3s；`run 52297603054`（458fdfb，预算 451.7s）
  11 直接通过/1 失败、总 387.3s（含重试）：bloom 两次仅末步 2 条 track.js 幂等补投 `/rest/v1/events`
  409 网络层 console 噪声失败（首次尝试 103.9s 在预算内、其余 11 文件预算内），已接入与 reminder 相同的
  response 实锤精确抵扣；`run 52300736691` 慢环境窗口 12/12 直接通过 395.7s 但 camera/comments/env 3 项
  超预算（camera/env 受旧基线封顶约束），`run 52302503148` 正常窗口 12/12 直接通过 298.6s 仅 note 37.3>35.8
  → 已改为 note 3 次登录跳过列表就绪等待（本机 profiler 47.7→43.0s、23/0）；`run 52304983354`（e2c67a2）
  11 直接通过/1 失败、总 351.4s（含重试）：note 两次因 `--show` 淡入首帧 `opacity=0` 时 `innerText` 空串失败
  （本地 CPU 4× 复现、DOM `textContent` 完整）→ 读取改 `text_content`（行数 227/checks 23 不变，CPU 4× 三连
  23/0），慢环境 camera 15.5>10.3、note 55.1>35.8（含重试）超预算；`run 52310051241`（a01fe3d）12/12 直接通过、
  0 flaky、总 321.0s（note 27.7s 修复生效），仅 camera 10.6>10.3 超旧基线封顶 0.3s → camera 登录已回退为等首屏
  基线落地（CI 分步计时：wait_list=False 单跑 10.3s vs 默认 9.7s，且有启动基线整份替换列表的已知边界）；
  `run 52312737521`（3b4fcba）11 直接通过/1 flaky/0 失败、总 357.1s（含重试）：`test_env_switch.py` 首次仅
  末步 1 条 track.js 幂等补投 `/rest/v1/events` 409 网络层 console 噪声失败（3.6s、14/1），重试 3.9s 通过
  （合计 7.5>4.0）；camera 11.1>10.3 为慢环境窗口 → 已为 env_switch 接入同一 response 实锤精确抵扣
  （行数 178/checks 15 不变、本机单跑 15/0），camera 不抬预算（旧基线封顶 10.3）；`run 52408379056`（6664e75）
  12/12 直接通过、0 flaky、总 295.4s，camera 登录回退等首屏基线后 9.6s≤10.3s（wait_list=False 时实测
  10.3–11.5s：启动基线可能在首条待办建好后整份替换列表），`--enforce-budget` 通过 → 最终提交重跑确认）；2026-12-30 P3 预算重校：旧「逐项不超旧基线」零余量封顶
  （camera 10.3、env 4.0）使慢窗口 run 52413909064（279af51，12/12 直接通过、0 flaky、总 379.0s）三项超预算
  判红（camera 13.7>10.3、comments 21.7>16.1、env 4.1>4.0；pin 21.8≤22.2、其余 8 文件在预算内；另
  run 52397920134 为 8d06ff5 代码极端慢窗口 886.6s 且 bloom 470.6s 失败，不纳入同代码锚）；按同代码
  4 轮不同窗口实测包络上界 ×1.1 向上取整到 0.1s 重校为 pin 24.0 / camera 15.1 / comments 23.9 / env 4.6，
  其余 8 文件现值已 ≥ 包络×1.1 维持，`totalMaxDurationSec = 466.7`（判定口径不变：单轮超限即红、
  `--enforce-budget` 不放松）；同期 `run-web-e2e.mjs` 由 `spawnSync` 改 `spawn` 流式逐行转发并注入
  `PYTHONUNBUFFERED=1`、`e2e_common.make_checker` 与 `test_blindbox.py`/`test_env_switch.py` 每个 check
  行尾输出「⏱ +本步 / 累计」步骤耗时（行数/check 数不变），本轮据此判定不改 camera/comments 测试代码
  （本地步骤数据：camera 登录 5.0s + 4 次上传 11.5s 占 89%、comments 双账号登录 9.2s + Realtime 往返约 8s
  占 73%，均为真实链路必需成本）；上层归属：纯逻辑/数值/时序/
  布局细断言进 PR Node/组件测试（`test_toast_component.mjs` 用 `page.clock`、`test_bloom_logic.mjs` 用
  静态页 import）；分层规则与数据隔离见
  [docs/nightly-regression.md §6](../nightly-regression.md#6-测试分层与数据隔离p1-52026-12-17)
  与 §6.1，由 `test_e2e_layering.mjs` 机器校验（`_lib-e2e-budget.mjs` 供守卫负例与运行器共用）
- **花房 Canvas 2D 动效（2026-12-26 定稿整合）**：新增 `public/js/bloom-canvas-fx.js`（`createBloomCanvasFxKit`，无状态表现层，不创建节点/不写业务状态/不自动重生），`bloom.js` 通过 `setBloomVisitorFx(makeCanvasVisitorFx(s))` 接入，舞台常驻 4 张 Canvas：`.bloom-particles-canvas`（环境粒子风场）；`.bloom-fx-canvas` z3（喂水/施肥/跨阶段柔光/开袋暖光星点涟漪土屑 FX 池，UI 不再创建 `.bloom-fx--*` DOM 节点）；`.bloom-eggs-canvas` z1 + `.bloom-sparrow-canvas` z2（位于 `.bloom-egg-layer` 内，彩蛋按钮 z3；蝴蝶落花/叶几何采样落点 + 侧边 15–20px/s 慢速飞入悬停 + `BFLY_FLY_MS=2050` 飞走；寒雀待机/尾羽/眨眼/起飞统一同一渲染器，`SPARROW_FLY_MS=1850`、`Path2D`、`SPARROW_SPEED_KEYS` 速度积分、约 6.9Hz 8 拍扑翼 + 远翼滞后 + 下扑残影 + 收翼滑翔，`window.__bloomSparrowFx` 调试钩子；蝴蝶/寒雀 DOM 仅无障碍/命中且内层 `visibility: hidden`）；萤火虫保留 DOM+CSS 光点（共享帧多频正弦漂移、`--glow-dur/--glow-delay` 逐只错开、点击从当前偏移写 `--fx-x/--fx-y` 起爆 0.6s）；`heart-flight.js` 改 Canvas 覆盖层（body 直挂 `.bloom-heart-canvas` fixed 全视口 z13305、`FLIGHT_MS=950/TRAIL_MS=780/BURST_MS=760/PULSE_MS=600/DPR_MAX=2.5`、Path2D 五瓣小花 + 2 尾迹 + 到达 5 瓣散开，保留 `flyToHeart/pulseHeart` 与 `heart-motion/heart-flat`；2026-12-30 起仅花礼走此 Canvas，心里话改用 `note-motion.js` 的 DOM/CSS/sprite，顶栏接收仍调用 `pulseHeart`）；`style.css` 同步 4 画布/降级（隐藏粒子与 FX 画布、静态帧/无起爆变量、`reduced-motion` 隐藏归心画布）、38 条 e2e-stable 白名单，清理旧 DOM 动效 keyframes 与 `.bloom-particle`/`.bloom-fx--*` 等；`public/sw.js` `VERSION='v47'`
- **花房来访者玩法（2026-12-26）**：`public/js/bloom-visitor.js`（纯逻辑/文案，无 DOM/请求/计时器）、`bloom_state` 7 个 `visitor_*` 列 + 2 CHECK、`bloom_visitor_plan`（IMMUTABLE 日骰/概率 35%–51%/月度保底 10 封顶 15/种类）、`bloom_get_state` 快照加 `visitor` 与 24h 余温（放走者不可见）、`bloom_release_visitor` 先点先得、`bloom_visitor_test_set`（test-only）；`bloom.js` 只由 `snap.visitor` + `visitorSlotVisible` 驱动（共享一只、不自动重生、移除 18s 重生/is-respawn）；`bloom_egg_clicked.type` 增 `warmth`
- **花房余温交互仅测试渠道保留（2026-12-27，sw v52）**：业主确认余温点击/图标属于测试调试，`public/js/bloom.js` `syncWarmth(s)` 首行加 `if (!(isTestChannel() && isTestEnv())) return;`（暂时关闭，待恢复，2026-12-27 业主决定）——仅测试渠道包 + 测试环境保留余温 DOM（花瓣/金光/羽毛图标）、进场轻提示与轻点读带名字的话；生产渠道包/生产环境不创建余温 DOM、不弹余温进场轻提示、不可点击；余温服务端字段（`supabase/migration-bloom-visitors.sql` 的 `visitor_*`/`bloom_release_visitor`/`warmth`）与 `.bloom-warmth*` CSS/代码保留，取消该行即可恢复；`public/sw.js` `VERSION='v52'`（`bloom.js` 变化，首访后按需入缓存故必须 bump）；`test_prod_clean.mjs` 既有检查追加门禁断言、`release.mjs` 生产包护栏与 `verify-release.mjs` 回读同步校验该门禁 token、`test_bloom_stage.py` 静态守卫追加门禁 token（325 checks 不变）；生产 3.10.36 发布时同步应用 `supabase/migration-bloom-visitors.sql` 到生产库
- **花房分析看板与来访到达日志（2026-12-27）**：新增 `supabase/migration-bloom-visitor-arrivals.sql`——`bloom_visitor_arrivals(day DATE PK, kind CHECK butterfly/firefly/sparrow, arrived_at, month_key, triggered_by)`，回填 `bloom_state` 当前最近访客，重建 `bloom_get_state()` 在今日首次到达分支 `INSERT ... ON CONFLICT (day) DO NOTHING`（一天一行、不用触发器、不写 `events`）；`ENABLE RLS` + 回收 `PUBLIC/anon/authenticated` 全部表权限后仅 `GRANT SELECT TO authenticated`（策略只放行 `app_metadata.role='admin'` 看板账号）与 `GRANT ALL TO service_role`，无写策略/写权限；`app-e2e/scripts/check-rls.mjs` 增表探针（读探针兼容权限拒绝 42501）；`scripts/reset-test-db.mjs` 与 `supabase/test-only/bloom-test-reset.sql` 清空到达日志；`scripts/test_bloom_visitor_migration.mjs` 扩至 43 项（第 ⑤ 节覆盖表结构/回填/RLS/权限/CHECK/落日志/重复读取/未到达）。admin：新增纯函数 `admin/src/lib/bloom-analytics.js`（`buildBloomClickSummary` / `buildArrivalSummary`）与 `scripts/test_bloom_analytics.mjs`（14 项，进 CI Node 回归）；`admin/src/components/Analytics.jsx` 在 Top 20 前新增「花房互动点击（按人 × 类型）」（数据源 `events.bloom_egg_clicked`，7 天/30 天/累计，固定四种 + 有记录时追加 `warmth`，分页拉取每页 1000 行最多 50 页）与「花房来访统计」（累计/最近/覆盖月份、按种类、按月、最近 30 条明细）；两区独立报错不阻塞主看板（缺表提示执行迁移）；`admin/src/styles.css` 增 `.analytics-note/.analytics-tabs/.analytics-table-wrap/.analytics-scroll/.analytics-warning/.analytics-cards/.analytics-card*/.analytics-subtitle`；不改 `public/` 与 `sw.js` 版本
- **花房冬雪回退与浮粒暂时注释（2026-12-27，sw v51）**：业主真机反馈冬雪观感假，`bloom-canvas-fx.js` `PARTICLE_SHAPES.snow` 回退 #250 原版（远 `[3.8,3.8,0.36]` / 近 `[6.6,6.6,0.62]`）、`drawEnvParticle` 雪分支恢复 `createRadialGradient(0,0,0,0,0,r*2.1)` 白芯渐变（删冷蓝描边 `rgba(86,120,160,0.98)` 与冷色柔光晕）；`style.css` `.bloom-float--snow` 恢复 6×6 白晕 `box-shadow: 0 0 5px 1px rgba(255,255,255,0.72)`（去冷蓝 rim/投影）；`bloom.js` 暂时注释放走蝴蝶/寒雀的花瓣/羽毛浮粒调用与 `BFLY_FLOAT_OPTS`/`SPARROW_FEATHER_OPTS`（待恢复，2026-12-27 业主决定；蝴蝶 0 浮粒、寒雀 9 雪 + 2 金；`.bloom-float--petal/--feather` CSS 与 `spawnFloats` 的 `petal`/`feather` 分支/`data-float` 保留）；春 6 花瓣、余温 40px+halo、面板选中保持、寒雀文案等不变；`public/sw.js` `VERSION='v51'`（style.css 在预缓存故必须 bump）；`test_bloom_stage.py` 既有断言同步（325 checks 不变，10505 行 ≤ 10520 预算）
- **花房可见性打磨（2026-12-27，sw v50）**：环境粒子（`bloom-canvas-fx.js`）春·白天 6 花瓣（4 远+2 近，深粉 `#e97fa9` + 深粉描边，远 0.46/近 0.78）、冬雪冷蓝描边 + 冷色柔光晕 + 放大提亮（远 5.4/α0.66、近 7.8/α0.86）；放走浮粒（`bloom.js` `spawnFloats`）蝴蝶 6 片花瓣（12×9、1.3–1.6s、深粉描边投影，`BFLY_FLOAT_OPTS`）、寒雀 14 粒（9 雪冷蓝 rim + 2 金 + 3 米白棕描边羽毛，`SPARROW_FEATHER_OPTS`）+ 文案「寒雀抖了抖翅膀，飞走了。」；`style.css` `.bloom-float--petal/--snow/--feather` 修饰类；余温 40×40 命中区（负外边距保持中心）+ 20×20 图标 + 创建时 `.is-arrive` 播一次 0.95s `bloom-warmth-halo`（寒雀羽毛暖色微光、`e2e-stable` 白名单 39 条）；测试面板已选季节/时段 chip 再点保持选中（仅「真实」清覆盖）；`public/sw.js` `VERSION='v50'`（style.css 在预缓存故必须 bump）
- **花房访客痕迹与测试可重复能力（2027-01-01，sw v61）**：按业主定稿落地「花房访客」玩法改动——① 寒雀枯枝独立留到自然日结束：`bloom.js` 新增 `SPARROW_BRANCH_MARKUP`/`buildSparrowBranchEl`/`sparrowBranchState`/`syncSparrowBranch`（放走只移鸟不删枝，枝留 `.bloom-egg-prop--branch` + `.is-bare` 雪帽/枝雪隐藏，不依赖冬季条件，00:00 场景 tick 收掉；`visitorDayKey()`/`visitorIsToday`/`visitorTodayKind` 按 Asia/Shanghai 自然日判定，不挪作照料时间）；② 寒雀入场一拍（仅动效）：`bloom-canvas-fx.js` `SPARROW_LAND_MS=600`/`SPARROW_LAND_DY_KEYS`/`sparrowIdlePose`/`sparrowDrawIdle` + `bloom.js` `makeCanvasVisitorFx.appear` 挂 `.is-landing` + 3 粒雪浮粒（不混 `is-shake`、`is-landing` 不进 `syncSparrowBranch`）；放走失败回滚重建寒雀与带雪枝并轻提示「没放走成功，再试一次吧」；`style.css` 增 `bloom-branch-land` 与 `.is-bare` 样式并进 `e2e-stable` 白名单（39 条）；③ 照料轮播承载含蓄留白访客文案：`bloom-visitor.js` 新增 `VISITOR_TRACE_LINES`（9 句定稿）/ `traceHash`/`visitorTraceLine(kind, at)`；`bloom.js` `careEventText` 遇 `ev.trace` 调 `visitorTraceLine`、`careDisplayList()` 在 `visitor.warmth` 有效（仅非放走者、24h 内返回）时固定第一 + 后跟最近 2 条照料（总数 ≤3），不写 `care_events`、不影响 `syncCare`/合并/署名；降级静态首条显示痕迹文案；④ 萤火虫去混淆：`buildAmbientFireflies` 接收真访客在场（在场让位 `ambient.count=0`、离场恢复 4）；`visitorFireflyPos`/`buildVisitorEl` 独立落点 `data-spot="visitor"` 在花头附近；`bloom-canvas-fx.js` `fireflyOrbitOf`/`entryDur` 仅 `role==='visitor' && motion` 登记绕花半圈入场（降级 `entering=false`），`debug()` 增 `landing/landDy/entering`；⑤ 测试环境可重复测试能力（仅测试渠道 + 测试环境）：`bloom-test-tools.js` 新增 `TEST_DAY_STORAGE_KEY='bloom_test_day'`/`sanitizeDay`/`shanghaiDayOf`/`readTestDayOverride`/`saveTestDayOverride`（`readTestDayOverride` 生产不读 localStorage 且不抛错，`resetTestSceneOverride` 同时清场景与跨日覆盖）、面板「跨日」行（`data-test-day` 今日/明日/后天）与「轮播」行（`data-test-act="replayCare"` 调 `api.replayCare`）、重复点访客 chip 强制重建并重播入场；两新行不进入 17 个 `[data-test-kind]` 契约；`bloom.js` 测试 api 增 `replayCare`、`applyTestVisitorSnapshot` 强制拆旧节点重建并 `applyScene(s, true)`；⑥ `public/sw.js` `VERSION='v61'`（style.css/sw 等预缓存资源变更必须 bump）；测试同步：`test_bloom_static_guards.mjs` 33/0、`test_bloom_logic.mjs` 45/0（新增 9 句定稿文案逐字/确定性/未知种类空串）、`test_bloom_scene_component.mjs` 29/0（寒雀空枝、入场一拍、放走失败回滚、降级空枝、萤火虫让位与绕花入场）、`test_bloom_care_tools_component.mjs` 30/0（痕迹轮播固定第一/≤3/不写库/无 RPC、重播轮播、warmth=null 边界、降级痕迹、跨日/重播面板契约、重复点 chip、跨日 chips 与 00:00 场景 tick）、`bloom_harness.mjs` 服务端桩今日对齐假时钟上海日（`S.day` getter）并支持 `releaseFail`、`test_bloom_stage.py` 原地改写寒雀 `.is-bare` 空枝断言与 `set_scene_time`/`clear_scene_time` 写清 `bloom_test_day`（行数 5744 / checks 211 预算不变）、`scripts/e2e-nightly-manifest.json` 同步说明；`PRODUCT-SPEC.md` §5.23 同步；无服务端/根迁移 SQL 变更、无新增埋点/教程/红点/图鉴次数进度、无新依赖、无 innerHTML、无 thenable 插件调用
- **回前台闪两下修复 + 顶栏去掉「在一起 N 天」（2027-01-02，sw v65）**：业主真机录屏逐帧定位——切后台再回前台的闪两下**不是**窗口/WebView 底色不一致（粉 `#FFE4E6` / 默认白 / 页面 `#FFFBFc` 的不一致仍在但不是元凶），而是回前台 `reconcileRemoteState()` 触发两次 `render()`（`refreshTodoList()→setTodos()` 一次、补拉 notes/reactions/comments 后 `render(getTodos())` 一次），`render()` 把全部卡片/章节头经 DocumentFragment 移出再插回 DOM，Chromium 让无条件挂着的 CSS 入场动画从头重播（`.todo` 的 `todo-enter` / `.tl-chap` 的 `tlChapIn`，关键帧起点 `opacity: 0`）⇒ 整列瞬间变白、再按 `animationDelay` 自上而下渐显；修复：`render()` 给复用卡片/章节头分别打 `.todo--entered` / `.tl-chap--entered`（`style.css` 对应规则压掉入场动画，稀有款 `rare/epic/legendary` 仅保留 `rar-circulate` 循环动效、reduced-motion 仍 `none`），并先收集本轮顺序、与当前 DOM 一致（`sameOrder`）时不再搬移节点；同时顶栏移除「在一起 N 天」常驻文字（`index.html` 删 `.topbar__anni/#anniDays`、`style.css` 删对应样式与 `anni-fade-in`、`anniversary.js` 删 `renderAnniversary`、`app.js` 删 import 与启动 `setTimeout`），纪念日面板 `#anniPanelDays` 1.5s 滚动保留；`public/sw.js` `VERSION='v65'`（index.html/style.css/app.js/anniversary.js 均在预缓存故必须 bump）；测试：新增 `scripts/test_todo_render_animation_component.mjs`（26 项：静态契约 + 真实 style.css 验证新建仍播/复用不重播/稀有款保留循环/反例对照 + 顶栏天数清理，进 `ci.yml` Node Regression）；`test_theme_screens_component.mjs` 同步 sw v65；`PRODUCT-SPEC.md` §1.3/§5.11、`docs/lessons/2027-01-02-fragment-reorder-animation-replay.md` 同步
- **寒雀入场收翼几何优化（2027-01-02，sw v64）**：业主反馈入场收翼「从大翅膀收到小翅膀」不好看——`bloom-canvas-fx.js` 制动展翼由 span 1.14/chord 1.04 收为 `SPARROW_ENTRY_BRAKE`（近 -34°/远 -30°、span 1.0、chord 1.02）；落枝后双翼改为几何收拢：`SPARROW_ENTRY_FOLD`（近 37°/0.54/0.60/`ox -8,oy -2`、远 35°/0.54/0.60/`ox -6,oy 0`）+ `closeMix` 0.86–0.97 / `farCloseMix` 0.845–0.955（远翼提前 30ms，落在身体后被遮），`drawSparrowWing` 支持姿态 `ox/oy` 偏移（缺省 0，飞走共用 `sparrowPoseAt`/`sparrowWingPose` 不变）；仅在轮廓重合后 `swapMix` 0.945–0.978（约 66ms）切换 `wingAlpha/foldAlpha`，删旧 `foldMix` 大翅膀淡出；`sparrowIdleFramePose`/`sparrowCapturePose`/`sparrowBlendWing` 纳入 `ox/oy` 保持入场中点击无缝转飞；`debug().sparrow.pose` 增 `nearWing/farWing`；`public/sw.js` `VERSION='v64'`（`bloom-canvas-fx.js` 首访按需入缓存必须 bump）；测试：`test_bloom_scene_component.mjs` 30/0（增收翼中段仍不透明但翼已缩小下扫/远翼更早、短窗切换时翼姿态贴合的几何断言）、`test_bloom_static_guards.mjs` 33/0（增 `SPARROW_ENTRY_BRAKE/FOLD`、`closeMix`/`farCloseMix`/`swapMix` token 与旧 `foldMix`/1.14 缺席）、`test_theme_screens_component.mjs` 74/0（sw v64）；`PRODUCT-SPEC.md` 同步
- **花房三项体验调整（2027-01-02，sw v62；当日复核补丁 sw v63：寒雀入场命中区跟随；同日晚间 sw v64：收翼几何优化）**：按业主确认落地——① 测试环境「场景测试」控件整块可拖：`public/js/bloom-test-tools.js` 新增 `TEST_PANEL_POS_STORAGE_KEY='bloom_test_panel_pos'`、`sanitizePanelPos`/`readTestPanelPos`/`saveTestPanelPos`/`measureLayout`/`clampPanelPos`/`applyPanelPos`/`resetPanelPos`，toggle 作把手 `pointerdown` + window `pointermove`/`pointerup`/`pointercancel` 拖动（`EDGE=4`/`DRAG_THRESHOLD=4`，展开整块在舞台 4px 内、收起仅约束按钮，保存相对默认位置 `{dx,dy}`），点击仍同步开合（拖动后 120ms `suppressClickUntil` 防误触），<330ms 快速双击还原 `openBefore` 并复位 + 慢速 `dblclick` 复位，toggle `title="拖动移动整块测试面板 · 双击复位"`；位置读写经 `testToolsActive()` 门禁（生产渠道/生产环境返回 null 不读 localStorage）；`style.css` toggle `cursor:grab/touch-action:none/user-select:none` + `.is-dragging`；② 寒雀入场复用飞走 Canvas 渲染器重做：`bloom-canvas-fx.js` 新增 `SPARROW_ENTRY_MS=2000`/`SPARROW_ENTRY_TOUCHDOWN=0.86`/`SPARROW_ENTRY_LAND_MS=1720`/`SPARROW_ENTRY_PITCH_KEYS`/`SPARROW_ENTRY_SETTLE_DY_KEYS`/`SPARROW_ENTRY_SETTLE_PITCH_KEYS`、`sparrowEntryPose`（画外飞入、落枝后收翼回正）、`sparrowRt.entryStart/lastPose`（`sparrowIdlePose` 入场中仍 `mode='idle'`）、`sparrowCapturePose`/`sparrowBlendWing`/`sparrowApplyPose` 从 `fx.fromPose` 混合、`syncSparrowHit`（入场期间透明命中区随 Canvas 姿态 `translate(dx,dy)` 平移，飞行中可按视觉位置真实点击；`sparrowLeave`/`sparrowDetach`/`sparrowSetup` 清回原枝位锚点）、`sparrowLeave` 起飞基线取 `lastPose`（入场中点击立即从当前姿态无缝转飞走）、`debug().sparrow` 增 `entering/entryT/landing/landDy/pose`（删旧 `SPARROW_LAND_MS/DY_KEYS`）；`bloom.js` 导入 `SPARROW_ENTRY_LAND_MS`，`cancelSparrowEntryFx(s)` + `s.sparrowEntryTimers`，`appear` 1720ms 落枝挂 `.is-landing`（`bloom-branch-land` 0.6s）+ 3 粒枝雪浮粒（0.95s）+ 620ms 清类；`playLeave` 用 `debug().sparrow.entering` 判 `midEntry` 跳过 `.is-shake`/起飞浮粒；`forceRemove`/`paintStatic`/`clearStageTimers` 取消入场定时器；降级/reduced-motion 仍静态无入场；③ 花房萤火虫（真访客 + 氛围 4 只）统一改用纪念日 bokeh 贴图 `/images/anni-firefly.webp`（自 v60 已在 `PRECACHE_URLS`）：`style.css` 访客 `.bloom-egg--firefly .bloom-egg__dot` 18×18 `center / contain no-repeat` + `--glow-op-min/mid/max` 0.32/0.62/0.98，氛围 `.bloom-ambient-firefly > i` 14×14 居中 + opacity 0.72 + 0.18/0.38/0.68，删旧径向渐变/box-shadow，保留 `bloom-firefly-glow` 关键帧名/白名单/`.is-burst`/`--fx-x/--fx-y`/降级静态规则与 JS 漂移/绕花半圈入场/点击起爆；④ `public/sw.js` `VERSION='v62'`；测试同步：`test_bloom_static_guards.mjs` 33/0（面板拖动 token/`canvasFxAbsent`/萤火虫 bokeh 解析断言）、`test_bloom_scene_component.mjs` 30/0（寒雀画外入场采样/落枝/入场中点击无缝转飞走/萤火虫 bokeh 与降级静态）、`test_bloom_care_tools_component.mjs` 34/0（面板整块拖动/位置记忆/双击复位/重复 chip 2000ms 入场）、`test_prod_clean.mjs` 33/0（`readTestPanelPos` 生产门禁）、`test_theme_screens_component.mjs` 74/0（sw v62）；`bloom_harness.mjs` MIME 增 `.webp`/`.png` 并放行 `/images/`；`PRODUCT-SPEC.md` §5.11/§12/变更记录同步
- **心里话 3D 玩具 / 弹簧果冻动效（2026-12-30 定稿落地，sw v54）**：新增 `public/css/note-motion.css`（在 `style.css` 之后由 `index.html` 引入，心里话唯一 CSS 来源：写入/阅读/充能/珍藏/发送动效 + reduced-motion 降级）与 `public/js/note-motion.js`（DOM/CSS/sprite，无 canvas；`NOTE_SEND_TIMING` ≈1.65s、`NOTE_CHERISH_TIMING` ≈4.05s；视口像素坐标、`.nm-layer` fixed 全视口 z300、`.cherish-stage` 深莓紫丝绒舞台挂 `document.body` + `body.cherish-stage-on` 抬高 topbar z170；发送/珍藏 rAF 异常均强制兜底收尾，`messages.js` 启动 try/catch 兜底保证表现层异常不挡发送/焚毁）；新增 `public/keyframe-assets/` 4 张 webp（`note-read-cozy-bg.webp`、`sprites/kf-{heart,cloud,star}.webp`）；`public/js/messages.js` 改接 `runNoteSend`/`runNoteCherish`/`createChargeFx`，保留 600ms 长按、多条翻页、最后一条长按珍藏、ESC/遮罩/关闭不消费、阅后即焚、发送失败回滚、四个漏斗埋点、按天草稿、铃铛与花礼优先级、`prefers-reduced-motion` 同步降级，移除旧五档时段 mood、`#noteEcho` 与旧飞心包装；`public/css/style.css` 移除旧心里话整段；`public/index.html` 阅读态新增 `#noteReadClose`/`#noteAction`/`#noteHint`、移除 `#noteEcho`；删除 `public/js/text-to-heart.js`；`public/sw.js` `VERSION='v54'`（style.css/index.html 在预缓存故必须 bump，`PRECACHE_URLS` 增 `/css/note-motion.css`）
- **纪念日三时段环境动效精修（2026-12-31，sw v60）**：按业主确认（清晨去 9 光尘改原图心形气球轻晃、中午不变、晚上只做树上灯并保留悬浮区暖星/冷星、萤火虫换柔光斑）——素材（纯 PIL 脚本 `.probe/anni-v60/assets/build_morning.py`，不入库）：`public/images/anni-morning-clean.webp`（清晨底图，原图气球+结已去并用分域 Laplace 补天空，细绳保留底图）、`public/images/anni-balloon.webp`（121×121 RGBA 原图心形气球抠图 sprite，原图包围盒 347,196–468,317，结底 pivot 66.12%/97.52%）、`public/images/anni-firefly.webp`（112×112 RGBA 柔边 bokeh 光斑）；原 `anni-morning.webp` 保留为设计母本不引用/不预缓存；`public/js/anniversary.js` `ANNI_SLOTS.morning.src` 改 `/images/anni-morning-clean.webp`；`public/index.html` 清晨 FX 删 9 个 `.anni__mote` 增 `.anni__balloon > img`（121×121）；晚上 FX 删 W1（51.8%,37.2%）/W3（86.1%,40.7%）两颗与树重叠暖星、保留 W2（66.8%,36.1%），新增 11 颗 `.anni__bulb`（左树 5 + 右树 6，按底图真实灯泡像素坐标原位内联 `--x/--y/--s/--d/--dl`），悬浮光点 A/B 簇保持底图静态不建 DOM；`public/css/style.css` 删 `.anni__mote`/`anni-mote-float`，增 `.anni__balloon`（按原图包围盒百分比绝对定位 + `transform-origin: 66.12% 97.52%` + `anni-balloon-bob 5.6s` 约 ±1.5° 轻晃/微提）与 `.anni__bulb`（`calc(4.4cqw * var(--s, 1))`、暖黄径向渐变 `rgba(255,250,232,0.9)→rgba(255,236,180,0.58)→rgba(255,214,130,0.2)→rgba(255,200,110,0)`、`mix-blend-mode:screen`、`anni-bulb-twinkle var(--d,3.2s)` 弱微闪 opacity 0.18↔0.72 / scale 0.9↔1.06），`.anni__firefly i` 改背景 `url('/images/anni-firefly.webp') center / contain` 5.8cqw 去径向渐变/box-shadow，`anni-firefly-blink` 柔化（opacity 0.16↔0.88 / scale 0.82↔1.06）；测试环境白名单 `.anni__mote` 换 `.anni__balloon` 并加 `.anni__bulb`（共 13 组 FX）；`public/sw.js` `VERSION='v60'`，`PRECACHE_URLS` 清晨项换 `/images/anni-morning-clean.webp` + 新增 `/images/anni-balloon.webp`、`/images/anni-firefly.webp`；测试：`test_theme_screens_component.mjs` 扩至 **74 项**（清晨气球 sprite 包围盒/绕结 pivot/`anni-balloon-bob` running/无 mote、晚上 7 冷星+1 暖星（W1/W3 坐标不在 DOM）+11 灯泡原位偏差 <0.6px/`anni-bulb-twinkle` running/screen/450ms opacity 真变化、萤火虫 sprite 112×112 无 box-shadow、13 组 keyframes/白名单、`sw v60` 预缓存与旧图退役）、`test_sakura_colors.mjs` 移除退役 `#fffef2` 登记（灯泡暖黄落金/琥珀区间自动放行）；`PRODUCT-SPEC.md` §5.11/§12、`docs/nightly-regression.md` 同步
- **纪念日测试环境动效例外 + 时段切换条（2026-12-31，sw v59）**：根因——测试环境 `env-switch.js` 给 `<html>` 挂 `e2e-stable`，全局 `html.e2e-stable *` 把动画压 1ms/1 次且 `html.e2e-stable .anni__fx *` 强制 `animation:none!important`，导致真机测试环境清晨/中午/晚上 FX 全部静止（生产无该 class 正常）；按业主确认方案 A 修复并加测试专用切换器：`public/js/env-switch.js` `applyStabilityMode()` 追加 `document.documentElement.dataset.appEnv = test ? 'test' : 'prod'`（供纯 DOM 模块识别环境，与角标/e2e-stable 同源，不引入 supabase 依赖）；新增 `public/js/anniversary-test-tools.js`（`[测试环境专用·纪念日时段切换]`，仅 `data-app-env === 'test'` 启用，`TEST_SLOT_STORAGE_KEY='anni_test_slot'`、`TEST_SLOT_ITEMS` 真实/清晨/中午/晚上、`readTestSlotOverride`/`writeTestSlotOverride`/`clearTestSlotOverride`/`mountAnniversarySlotSwitch`/`setAnniversarySlotSwitchActive`，`createElement`/`textContent` 无 innerHTML，生产不建 DOM 不读写 localStorage）；`public/js/anniversary.js` 新增 `isFxEnabled`（theme.js）与 test-tools 导入，`syncAnniMotionClass(panel)` 按 `isFxEnabled() && !prefersReducedMotion()` 挂 `.anni-panel--motion`（自动化 E2E `e2e_common.py` 统一注入 `__e2e_fx_off=1` ⇒ 不挂类仍静止，Appium 可进 idle），`currentSlot()` 返回 `readTestSlotOverride() || slotByHour(...)`，`handleTestSlotSelect(value)`（auto 清覆盖回真实时段/其余写覆盖并 `applyAnniHero` 0.55s 交叉淡入 + 同步按钮态），`openAnniversaryPanel()` 在 `applyAnniHero` 后 `syncAnniMotionClass` + `mountAnniversarySlotSwitch(#anniHero)` + `setAnniversarySlotSwitchActive`；`public/css/style.css` 增 `.anni-test-switch` 切换条（hero 左上 12px z7 胶囊，背景 `rgba(255,250,250,0.82)` + blur 4px，按钮 24px 高 11.5px `#a24a6b`，`.is-active` `#cf5f8b` 白字；无新暖色），保留原 `html.e2e-stable .anni__fx` 全静止规则并新增 `@media (prefers-reduced-motion: no-preference)` 内 `html.e2e-stable .anni-panel--motion ...` 白名单（卡片 `anniPopIn 0.42s`、封缄 `anni-seal-beat 1.8s infinite`、三行 `anniItemIn 0.44s` 延迟 120/210/300ms、`.anni-panel__hero-img`/`.anni__fx-slot` opacity 0.55s、清晨 3 组/中午 4 组/晚上 5 组共 12 组 FX 动画规则全部 `!important`）；`public/sw.js` `VERSION='v59'` + `PRECACHE_URLS` 增 `/js/anniversary-test-tools.js`；测试：`test_theme_screens_component.mjs` 扩至 70 项（静态门禁/挂类/切图/无静态标记/12 组白名单/切换条样式/sw v59、降级 `__e2e_fx_off=1` 仍静止、测试环境人工验收动效恢复且蝴蝶 transform 变化、固定 13:00 切换条四按钮/持久化/巡检不抢切/重置、生产不挂载且残留覆盖被忽略），`test_prod_clean.mjs` 32 项（`data-app-env` 三形态断言 + `anniversary-test-tools.js` 门禁/标记/无 innerHTML）；`PRODUCT-SPEC.md` §5.11/§12、`docs/nightly-regression.md` 同步
- **纪念日面板概念 A 第二版「手账明信片」+ 环境动效方案 ①（2026-12-31，sw v58）**：业主选定方案 ①（概念 A 第二版 + 清晨增强 + 中午 B + 晚上沿用），设计真值 `.probe/bloom-prototype/concept-a.html` 第二版 —— 生产素材 4 张（`.probe/anni-choice/assets/finalize_assets.py` 产出后导出）：`public/images/anni-noon-clean.webp`（1280×806 干净中午底图，原图 3 只蝴蝶已去除：右/左手绘多边形 + 局部 ellipse 环带 3 次多项式拟合 + 多重网格 SOR 修补，左蝴蝶云/天边缘 Hermite 曲线 + 分域多重网格 Laplace + 6px AA 接边）与 3 只透明 sprite `anni-bfly-top.webp`（122×112，原图包围盒 715,50）/`anni-bfly-right.webp`（87×67，927,154）/`anni-bfly-left.webp`（90×86，141,231），原 `anni-noon.webp` 保留为设计母本但不再引用、不预缓存；`public/index.html` `#anniPanel` 重写为 `.anni-panel__card`（`.anni-panel__hero#anniHero[data-slot="noon"]` 内 `#anniHeroImgA/B` src 改 `anni-noon-clean.webp` + `.anni__fx` + 末尾 `#anniClose`，下接 `.anni-panel__paper`：居中桃心封缄 `.anni-panel__seal`（`#anniSealGrad` 渐变 + 桃心 SV）→ 天数 `.anni-panel__days`（pre/`strong#anniPanelDays`/suf）→ 分隔线 → 三行 `ul.anni-panel__list > .anni-panel__item`（label + 点状 leader + count）→ 胶囊写入口 `button#writeNoteBtn.anni-panel__writenote`（铅笔 SV + 「留一句心里话」）），旧 hero-text / emoji 图标 / 写入口 3D 果冻块删除；`public/css/style.css` 重写纪念日段（card `width:calc(100% - 24px); max-width:378px`（=238×1280/806，与 FX stage 严格同坐标系）、radius 28、`anniPopIn`；hero 238 无 ::after；close 32×32 z6；paper `margin-top:-22px` / 26 圆角 / z4；封缄 46px top -25 z5 `anni-seal-beat`；days 58px/#cf5f8b/800；文楷标签 15px/#8f536b；leader `radial-gradient` 7px 2px；count 14.5/700/#c85a83；writenote 42 高描边胶囊无阴影），FX stage 改 `position:absolute; left:50%; top:50%; height:100%; aspect-ratio:1280/806; transform:translate(-50%,-50%); container-type:inline-size`（删旧 `width:100%`）；清晨增强为 `.anni__sun-glow` 68cqw + `.anni__sun-core` 22cqw + 9 粒 `.anni__mote`（新关键帧 `anni-sun-breath`/`anni-sun-core-breath`/`anni-mote-float`）；中午方案 B 为 3 组 `.anni__bfly--top/right/left > .anni__bfly-wing > img`（绝对定位按原图包围盒百分比，飞行 7.5s/9s/8.2s `anni-bfly-top/right/left-flight` + 内层 `anni-bfly-flap` `scaleX(.78)` 轻扇翅），删除旧 CSS 假蝴蝶/飘花瓣与 6 组旧 keyframes（anni-wing-l/r、anni-bfly-fly-a/b/c、anni-petal-fall）；晚上月晕/灯晕/7 冷星/3 暖星/4 萤火虫原样沿用；`public/js/anniversary.js` `ANNI_SLOTS.noon.src` 改 `/images/anni-noon-clean.webp`（alt 不变，行为逻辑不变）；`public/sw.js` `VERSION='v58'`，`PRECACHE_URLS` 删 `/images/anni-noon.webp` 增 4 张新素材；测试：`scripts/test_theme_screens_component.mjs` 扩至 59 项（概念 A 第二版结构 + 真实运行时样式、清晨增强/中午 3 sprite 原位 `getBoundingClientRect` 偏差 <0.6px 与轻扇翅/晚上沿用、12 组 FX 关键帧且旧 6 组不存在、reduced-motion/seal 与 e2e-stable 静止、v58 与 9 项资产预缓存），`scripts/test_sakura_colors.mjs` 暖色白名单登记清晨光尘亮芯 `#fffef2` 并清理已无引用的旧 `rgba(120, 70, 50, 0.18)` 与 `#ff9a7c` 理由（仍 59 项）；`PRODUCT-SPEC.md` §5.11 同步；无 SQL/DB 迁移、无新增依赖、无 innerHTML 写入、无 thenable 插件调用
- **纪念日面板最终版 hero 环境动效层移植（2026-12-31，sw v57）**：设计真值 `.probe/bloom-prototype/style-lab`（方案 A，2026-12-30 17:00）首次落入真实 `public/` —— `public/index.html` `#anniHero` 内、`.anni-panel__hero-text` 之前新增 `.anni__fx`（`aria-hidden="true"`）三套 `.anni__fx-slot`（morning：`.anni__sun-glow` + 6 粒 `.anni__mote`；noon：`.anni__bfly--a/--b/--c` 各 `.anni__bfly-fly > .anni__bfly-wings > .anni__wing--l/--r + .anni__bfly-body` + 2 片 `.anni__petal`；evening：`.anni__moon-glow` + `.anni__lantern-glow` + 7 冷 `.anni__twinkle` + 3 `.anni__twinkle--warm` + 4 只 `.anni__firefly > i`，所有 `--x/--y/--dx/--dy/--dur/--delay/--s/--d/--dl/--blink` 内联坐标/时长原样搬），原型调试控件（slot chips / 动效开关）不搬，`#anniHero` 初始 `data-slot="noon"`；`public/css/style.css` 在 `.anni-panel__hero-text` 之后新增 `.anni__fx`（absolute inset0 z1 pointer-events none）/ `.anni__fx-slot`（opacity 0.55s 过渡）/ `.anni-panel__hero[data-slot="…"] .anni__fx-slot[data-fx-slot="…"]`（opacity 1）/ `.anni__fx-stage`（宽 100% aspect-ratio 1280/806 居中 + `container-type: inline-size`，全部 cqw）+ 组件样式与 13 组 keyframes（anni-sun-breath / anni-mote-float / anni-wing-l / anni-wing-r / anni-bfly-fly-a / anni-bfly-fly-b / anni-bfly-fly-c / anni-petal-fall / anni-moon-breath / anni-lantern-breath / anni-twinkle / anni-firefly-drift / anni-firefly-blink；只动 transform/opacity，光晕 `mix-blend-mode: screen`），`@media (prefers-reduced-motion: reduce)` 对 `.anni__fx *` 及伪元素 `animation: none !important`，另加 `html.e2e-stable .anni__fx*` 静止规则（`animation: none !important; transition: none !important`）确保测试环境无循环动画；`public/js/anniversary.js` `applyAnniHero(slot, instant)` 在校验 slot 后立即写 `#anniHero.dataset.slot = slot`（直达与跨时段淡入都同步，打开前即设好防默认 noon 闪一下），面板开关/ESC/scrim/✕/`#writeNoteBtn` 行为不变；`public/sw.js` `VERSION='v57'`（index.html / style.css / anniversary.js 都在预缓存故必须 bump）；测试：`scripts/test_theme_screens_component.mjs` 追加 FX 三时段结构/产品 CSS 选择器与关键帧/reduced-motion 与 e2e-stable 静止/08·13·20 点 `#anniHero[data-slot]` 与生效 FX slot/跨时段 data-slot 同步断言（原 44 项保持不回归）；`scripts/test_sakura_colors.mjs` `WARM_HUE_ALLOWLIST` 登记 2 个爱心灯暖橙光晕色值（`rgba(255, 150, 90, 0.22)` / `rgba(255, 140, 80, 0)`）；`PRODUCT-SPEC.md` §5.11 补环境动效层规格；无 SQL/DB 迁移、无新增依赖、无新素材、无 innerHTML 写入、无 thenable 插件调用
- **心里话 W1 / R2 定稿移植（2026-12-31，sw v56）**：按业主确认的概念稿移植真实 `public/` —— 写入态 W1（`public/css/note-motion.css` 重写写入段：玫瑰径向渐变 + 白信纸 `linear-gradient(180deg,#fffdfe,#fff9fb)`/radius 26/描边 `rgba(207,95,139,.15)`、纸页顶沿 30px 纯桃心封缄 `.note-write__wax` 轻心跳、18px WenKai 标题 + 36px 磨砂描边关闭按钮、textarea 19px/36px、提示与计数同一行两端对齐、`min-width:196px` 描边轻胶囊发送按钮；`index.html` 写页补 `noteWriteWaxGrad` 桃心 SVG 与 aria-label）；阅读态 R2（`index.html` 重写 `#noteRead`：背景虚化层 `.note-read__bg` + 薄纱 `.note-read__veil` + `.note-read__letter` 封窗信纸（封窗 `.note-read__scene` 214px + 叠放纸页 `.note-read__paper` margin-top -22 + 44px 桃心封缄 `.note-read__wax#noteReadWax`）+ `#noteFrom`/分隔线/`#noteContent`/`#noteHint`/`#noteAction`/描边轻胶囊 `#noteDismiss` 进度环 `rx=27` 且闲置透明；**彻底移除 `#noteReadClose`**，无 X/点空白/文字链，读页 ESC 不关闭；退出只能「下一条」或长按 600ms「珍藏」，两者都消费当前留言；`messages.js` 删除 `readCloseBtn`/`#noteReadClose` 绑定，遮罩/Esc 关闭限定写入态，新增 `fitReadLetter`/`scheduleReadFit` 长文自适应（默认 → `fit-compact` 封窗 150/正文 18px → `fit-tight` 封窗 112/17px → `note-read__content--scroll` 纸内滚动 + 底部渐隐；显示后/Web 字体就绪/`--show` 后/resize 重算）；`note-motion.js` `runNoteCherish` 仪式类改挂 `textEl.closest('.note-read')`（原 `textEl.parentElement` 变为 `.paper`），吸收/光爆起点改取 `.note-read__wax` 盒中心（缺失回退 `L.w/2, 145`），`note-motion.css` 仪式时封窗/纸页/封缄/`from`/`rule`/`hint`/`action`/背景淡出透明透出 `--nm-velvet`，发送蓄力关键帧改为描边按钮轻阴影配色；`public/sw.js` `VERSION='v56'`（index.html / note-motion.css 在预缓存故必须 bump）；测试同步：`test_note_ceremony_component.mjs` 台架/静态守卫/阅读态样式断言更新为 R2（无关闭入口、`.note-read__wax` 44px、正文 `rgb(75, 48, 64)`/19px、`rx=27`、`fit-compact`/`fit-tight`/`scroll` 与封缄锚点契约）、`test_note_ceremony.py` 第 2 节改为无关闭入口断言（无 `#noteReadClose`、ESC/点空白不关闭不消费，仍 23 checks ≤ manifest）、`test_bloom_stage.py` 花礼优先回落心里话的关闭动作由 ESC 改为长按 600ms「珍藏」焚毁
- **心里话精简 + 三屏 3D 童话定版（2026-12-30，sw v55）**：心里话去顶部白圈粉心 `.note-read__seal` 与仪式接收图案（第一收点改为原印章位置的纯光爆 + 波纹环 + 小云朵，吸收起点固定 `sx = L.w / 2, sy = 145`，二段飞行轨迹/时长不变）、长按充能去外圈暖光（`.note-read__dismiss-glow` / `.note-read__dismiss-warmring` / `is-charging`）只留紧贴按钮的进度环 + 逐字点亮 + `chargeFx` 光珠、提示文案收紧「轻轻阅过，珍藏于心」/「轻点『下一条』阅下一篇」、移除珍藏完成 toast（发送失败 `发送失败：…` 保留）、`runNoteCherish` 去掉 `stageEl`/`onStageArrive`；登录页按 style-lab 定版重写 `public/login.html` + `public/css/login.css`（任务板背景 `/images/login-bg-taskboard.webp`、天空蓝底 `#bfe9ff`、品牌徽章/标题、毛玻璃卡片、暖奶油输入框 48px、3D 果冻主按钮「进入我们的小世界」、保留真实表单 id/Supabase Auth 逻辑与 `html.e2e-stable` 停帧，样板提示不搬），`login.js` 提交中「进入中...」/恢复 `SUBMIT_LABEL`；纪念日面板定版 `public/js/anniversary.js`（`ANNI_SLOTS` 三时段图、`slotByHour` 清晨 05–11 / 中午 11–17 / 晚上 17–05、`syncAnniversarySlot` 30s 巡检双层 img 0.55s 交叉淡入、打开瞬时当前时段图；选 A：`#anniPanelDays` 1.5s ease-out 0→目标滚动 + 三行 `anniItemIn` 错峰上浮 120/210/300ms + 数字 0.9s 0→目标滚动、reduced-motion 直达终值；`openAnniversaryPanel`/`closeAnniversaryPanel`/`toggleAnniversaryPanel`）、`public/index.html` `#anniPanel` 重写（`#anniScrim`/`#anniClose`/`#anniHeroImgA|B`/`#anniPanelDays`/三行倒计时 id/`#writeNoteBtn`）、`public/js/app.js` 接线 scrim/✕/ESC 关闭、`public/js/messages.js` 复用 `closeAnniversaryPanel`；空状态定版 `app.js` + `style.css`（`empty-illus.webp` 196 multiply + 径向遮罩、overline「清单空空的」/标题/副文案/单 CTA「＋ 加一条」`openAddPanel('empty_state')`，无旧心 SVG/双按钮）；新增 `public/images/` 5 张 webp；`public/sw.js` `VERSION='v55'` + `PRECACHE_URLS` 增 `anniversary.js` 与 5 图；测试：新增 `scripts/test_theme_screens_component.mjs`（44 项，进 `ci.yml` Node Regression）、`test_note_ceremony_component.mjs` 28 项、`test_note_ceremony.py` 保持 227 行 / 23 checks、`test_sakura_colors.mjs` 登录断言更新 + 8 个新暖色登记白名单（59 项）
- **花房测试工具（测试渠道专用，2026-12-27，sw v49）**：新增 `public/js/bloom-test-tools.js`（`TEST_SCENE_STORAGE_KEY='bloom_test_scene'`、`readTestSceneOverride`、`resetTestSceneOverride`、`mountBloomTestTools`；双重门禁 `isTestChannel() && isTestEnv()`——生产渠道包/生产环境不挂载、不读取覆盖、不出网，`test_prod_clean.mjs` 静态 + 实测守卫）；顶栏「场景测试」面板可切季节（真实/春/夏/秋/冬）、时段（真实/清晨/白天/黄昏/夜晚）与今日访客（无/蝴蝶/萤火虫/寒雀，`db.bloomVisitorTestSet` → 测试库 RPC `bloom_visitor_test_set`）；新增「余温」行（蝴蝶/萤火虫/寒雀）模拟另一伴放走：`db.bloomVisitorTestSet(kind, { releasedBy, releasedAt })` → `bloom_visitor_test_set` 的 `p_released_by`/`p_released_at`，另一伴 uid 由 `bloom.js` `getPartnerId`（带 `profiles` 兜底）提供，单账号即可看到余温 DOM、进场轻提示并轻点读到带另一伴名字的话；`bloom.js` 的 `effectiveScene()` 合并覆盖与 `openBloomStage` 挂载块、`db.js` 的 `bloomVisitorTestSet`、`style.css` 的 `.bloom-testctl*` 均带 `[测试渠道专用·花房测试工具]` 标记；**发布生产前只须注释 `bloom.js` 顶部 `./bloom-test-tools.js` import 行即可停用（勿删除，后续测试环境复用）**（两处调用以 `typeof ... === 'function'` 兜底）；`public/sw.js` `VERSION='v49'`（新模块首访后按需入缓存，style.css 在预缓存中故必须 bump）

- **静态与环境检查（CI required job 内，纯静态秒级；另加 ESLint + tsc）**：
  ESLint flat config（`eslint.config.js`，`npm run lint`）取代原 `scripts/check-undefined-refs.mjs`
  （public/js 的 no-undef / import-x named/default/unresolved / no-unused-vars，守卫单测
  `test_eslint_guard.mjs`）；`tsc --noEmit --checkJs`（`tsconfig.typecheck.json`，`npm run typecheck`）
  先纳入核心纯逻辑模块并逐步扩大。
  `check-test-guards.mjs`（只读守卫）/
  `check-e2e-env-keys.mjs`（凭证键四方一致：单一 schema `_lib-e2e-env-schema.mjs` / 代码读取 / 模板 / 工作流 env 映射；模板与 CI `.env.test` 由 `generate-e2e-env.mjs` 生成，缺键 fail-closed）/ `check-actions-pinned.mjs`（uses 固定 SHA + 版本注释）/
  `check-icon-assets.mjs`（图标源 ↔ 产物契约）/ `check-thenable-plugins.mjs`（铁律八）/
  `check-credentials.mjs`（铁律七）/ `check-doc-drift.mjs`（铁律四：改迁移 SQL 必须同步 PRODUCT-SPEC 数据模型；改发布脚本等必须同步 runbook/AGENTS/本文档；P1-7 起默认 warning 不阻断，`--strict` 违规 exit 1）/
  `check-instructions-budget.mjs`（铁律四：AGENTS.md ≤ 32,768 B 硬上限、≤ 12 KB 目标、引用路径必须存在）/
  自定义守卫登记表（保留理由/替代方案/复核日期）：[docs/guard-registry.md](../guard-registry.md)（`test_guard_registry.mjs` 机器校验覆盖）
- **安全回归**：`test_rls_migration.mjs` / `test_rpc_migration.mjs`（PGlite 真 Postgres 跑
  `supabase/migration-rls-hardening.sql` / `supabase/migration-rpc-execute-hardening.sql`：
  复现洞 → 修复 → 幂等，进 CI）+
  `check-rls.mjs`（真实测试库 anon 探针，`admin/scripts/init-test-env.mjs` 第 ④ 步也调用）
- **DORA 四指标**：`dora-metrics.mjs`（只读）；口径唯一事实来源在 `scripts/_lib-dora.mjs` 头部，别在别处抄；
  事故与否由人在 `rollback.mjs --incident` 标注，不标留 NULL（不计入失败率，报告单独提醒），**不猜**；
  纯计算由 `test_dora_metrics.mjs` 用合成夹具钉住（无凭据、进 CI），6 列表结构见 `supabase/migration-dora-metrics.sql`
- **埋点状态**：✅ **阶段 0 + 阶段 1 已上线**（2026-12-07）：`events` 表（`supabase/migration-analytics-events.sql`，
  RLS：只写自己 / 只给 `service_role` 与 `app_metadata.role='admin'` 的看板账号读 / 无 update-delete 策略）
  + `public/js/track.js`（**全项目唯一上报入口**，fire-and-forget，调用方不得 await）+ **38 个事件**（含 `ui_click`，6 个关键入口；含 13 个养花主动事件：打开/关闭花房、浇灌施肥、收进花谱、开种子袋、打开花谱（`via`）、赏花、重播盛开、打开送花面板（`via`/`reason`）、送出花礼（`via`）、看到收花卡、收下花礼（`via`）、点彩蛋（`type`）；props 白名单含 `reason` 固定拦截码枚举）
  + admin「使用分析」页（Top 20 环比 / 两人功能分布（固定 profiles 两人列）/ 按人按天使用频率（最近 7 天，可筛选事件）/ 按版本 / 零事件清单，表格按事件属性拆行 ——
  否则 `ui_click` 会聚成一行「点击入口 N」，看不出是加待办还是开图鉴；2026-12-27 起另含花房专项「花房互动点击（按人 × 类型）」与「花房来访统计（`bloom_visitor_arrivals` 服务端到达日志）」两区，见 `docs/analytics-events.md`「花房专项看板」）。事件口径与手动触发步骤见
  `docs/analytics-events.md`；看板账号用 `admin/scripts/init-admin-user.mjs` 创建（**别给现有两个账号加 claim**——
  那等于让其中一个人能看另一个人的行为数据）。
  props 白名单外的键一律丢弃，**待办正文/评论/图片/账号信息一律不许进 props**（北极星 = 双端同日活跃天数，在路线图 P0）
