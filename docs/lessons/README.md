# 事故复盘库（docs/lessons）

AGENTS.md 里每条铁律背后的完整复盘：**发生了什么 / 根因 / 修复与防回归 / 关联规则**。
AGENTS.md 只保留规则本体和一行教训要点，完整叙事在这里。改动对应规则时，建议先读对应复盘。

| 日期 | 文件 | 一句话 | 关联规则 |
|---|---|---|---|
| 2026-07-31 | [2026-07-31-prod-data-loss.md](2026-07-31-prod-data-loss.md) | 谓词批量删清空生产 todos，永久丢失 | 铁律一 |
| 2026-08-07 | [2026-08-07-stale-version-no-update.md](2026-08-07-stale-version-no-update.md) | 版本号低于线上，App 判定无更新 | 铁律三（版本号纪律） |
| 2026-09-04 | [2026-09-04-apk-infinite-reinstall.md](2026-09-04-apk-infinite-reinstall.md) | versionName 与表不一致 ⇒ 无限重装 | 铁律三（通道 B 前置守卫） |
| 2026-09-14 | [2026-09-14-web-channel-isolation.md](2026-09-14-web-channel-isolation.md) | Web 通道无测试库隔离，测试数据进生产 | 铁律二（物理隔离 + 只读守卫） |
| 2026-09-15 | [2026-09-15-credential-leak.md](2026-09-15-credential-leak.md) | 真实凭据躺在公开仓库一周 | 铁律七 |
| 2026-09-16 | [2026-09-16-rls-disabled.md](2026-09-16-rls-disabled.md) | 测试库 RLS 被手工关掉无人发现 | 铁律二（机器判定漂移） |
| 2026-09-16 | [2026-09-16-backup-branches.md](2026-09-16-backup-branches.md) | 本地 backup/* 分支不是备份 | 铁律三（回滚锚点用 tag） |
| 2026-09-17 | [2026-09-17-device-ci-removal.md](2026-09-17-device-ci-removal.md) | 设备侧 E2E 移出 CI 的完整取舍 | 铁律五（CI 分层） |
| 2026-10-02 | [2026-10-02-capacitor-thenable.md](2026-10-02-capacitor-thenable.md) | 插件代理进 Promise 链，2.8.1 壳不可用 | 铁律八 |
| 2026-10-09 | [2026-10-09-partial-table-subscription.md](2026-10-09-partial-table-subscription.md) | 订阅一张不存在的表 ⇒ 整个 Realtime 频道静默失声（开发期抓到） | 铁律二 / 铁律六（维度 B） |
| 2026-10-22 | [2026-10-22-webfont-input-overflow.md](2026-10-22-webfont-input-overflow.md) | web font 撑爆 input 固有宽度 ⇒ Android 上对钩按钮被挤出屏幕，桌面 E2E 全绿也没抓到 | 铁律二 / 铁律六（维度 C） |
| 2026-10-29 | [2026-10-29-edit-todo-save.md](2026-10-29-edit-todo-save.md) | 删定义漏删调用点 ⇒ ReferenceError 抛在 try 之外 ⇒ 编辑待办「无法保存」，线上跑了 6 天 | 铁律二 / 铁律六（维度 B·C） |
| 2026-11-25 | [2026-11-25-reveal-card-flicker.md](2026-11-25-reveal-card-flicker.md) | 真机闪屏 = 合成器吐出的单帧矩形 Tile；连续五版修复均建立在未证伪的归因上 ⇒ 全部回滚（内容回到 3.7.3，而 3.7.3 本身也闪） | 铁律二 / 铁律六（维度 E·F） |
| 2026-12-04 | [2026-12-04-capgo-checksum-hot-update.md](2026-12-04-capgo-checksum-hot-update.md) | Capgo ≥8.52 强制 checksum ⇒ 热更下载静默失败（换了壳的设备再也收不到更新） | 铁律二 / 铁律三 / 铁律六（维度 B·F） |
| 2026-12-04<br>（12-05 补充×2、第五版） | [2026-12-04-android-icon-transparent-background.md](2026-12-04-android-icon-transparent-background.md) | ① 桌面那层"外圈圆"不是我们画的，但**也不是平台给所有图标统一铺的** —— 其它 App 全都没有黑底，只有我们露馅；② 根因分两轮：legacy 路径 = Android 8.0+ 的固定白底；**adaptive 路径 = 框架 `AdaptiveIconDrawable.draw()` 先 `drawColor(BLACK)` 再画背景层** ⇒ 背景层写"透明"等于在黑底上画透明 ⇒ **自适应图标的背景层原理上不可能透明**；③ 透明底 + 半透明玻璃心在 48dp 上 alpha≈100 ⇒ 发虚，肉眼看不出来；④ 自适应前景有 66dp 安全圆硬约束，超了被遮罩裁掉；⑤ 预览取景 ≠ 真机取景（须由真机实测反解，不能按规范推演）；⑥ 标签页图标漏改 + SW 没 bump ⇒ 旧图不消失；⑦ **守卫要断言"平台最终会画出什么"，不是"我们声明了什么"**（"背景层必须透明"当时就是错的断言） | 铁律二 / 铁律四 / 铁律六（维度 A·F） |
| 2026-12-05<br>（图标第五版） | 同上（第五版 + 第二轮审查两节） | 桌面图标最终设计 = **不透明粉底 + 奶白手写「l♥ve」**；守卫口径**反转**（背景层必须不透明、逐密度查像素）+ 新增"墨迹够亮 / 连通块 ≥ 3"两条字标断言；反例 13 → **16** 条，语义随规则一起反转。**第二轮独立审查又打出 3 条假绿**：背景层从不查颜色（纯黑位图全绿 = 12-05 事故原样复发）、anydpi 影子资源顶掉我们的位图、反例 7 自身自欺 ⇒ 补 4 条断言 + 6 条反例（共 **22** 条），心形路径改成**比集合**（去注释失效时不再恒真） | 铁律二 / 铁律四 / 铁律六（维度 A·F） |
| 2026-12-24 | [2026-12-24-sticker-celebration-cross-env.md](2026-12-24-sticker-celebration-cross-env.md) | 测试/生产共用同源 localStorage，测试库归零时删掉生产「已庆祝」标记 ⇒ 切回生产重弹纪念卡；并修正「bundle 切换 localStorage 不共享」旧归因 | 铁律一 / 铁律二 / 铁律四 / 铁律六（维度 A·B·F） |
| 2027-01-02 | [2027-01-02-fragment-reorder-animation-replay.md](2027-01-02-fragment-reorder-animation-replay.md) | 回前台闪两下 = `render()` 经 DocumentFragment 重排让全部卡片/章节头入场动画从头重播（不是底色）；先录屏逐帧取证再修 | 铁律二 / 铁律四 / 铁律六（维度 B · E · F） |

另见：[../emulator-troubleshooting.md](../emulator-troubleshooting.md) —— 本机模拟器黑屏排障手册（2026-10-02）。
