/**
 * Service Worker — App Shell 缓存（仅 PWA 浏览器模式生效）
 *
 * ⚠️ 重要：Capacitor 原生 App 不依赖此 SW（WebView 加载的是 APK 内 assets），
 *    且热更新（@capgo/capacitor-updater）替换资源后，若 SW 仍缓存旧版本
 *    会导致前端拿到陈旧代码。因此 SW 内部对原生环境直接放行（不拦截）。
 *
 * 策略（仅浏览器 PWA）：
 *   - install：预缓存核心静态资源
 *   - fetch：导航请求网络优先；静态资源缓存优先回退网络
 *   - activate：清理旧缓存
 *   - 跨域请求（Supabase API/Realtime/Storage）一律走网络，绝不缓存
 */

const VERSION = 'v65'; // 热更新上线后递增，强制清理旧缓存（v65：**回前台闪两下修复 + 顶栏去掉「在一起 N 天」** —— render() 复用卡片/章节头打 .todo--entered/.tl-chap--entered 压掉入场动画重播（回前台 reconcileRemoteState 两次 render() 经 DocumentFragment 重排会重播 todo-enter/tlChapIn，整列闪白；稀有款保留 rar-circulate），顺序未变时不再搬移 DOM；顶栏移除 #anniDays/.topbar__anni 及 renderAnniversary，纪念日面板 #anniPanelDays 保留；index.html/style.css/app.js/anniversary.js 均在预缓存故必须 bump；v64：**寒雀入场收翼改为几何收拢** —— `bloom-canvas-fx.js` 制动展翼略收（span 1.0），落枝后双翼按几何轨迹旋转/缩小/翼根扫回体侧贴合收拢翼轮廓（`SPARROW_ENTRY_BRAKE`/`SPARROW_ENTRY_FOLD`、`ox/oy`、近翼 0.86–0.97、远翼提前 30ms），仅在轮廓重合后 0.945–0.978 约 66ms 短窗切换 wingAlpha/foldAlpha，不再从大翅膀原地淡出到小翅膀；飞走共用 `sparrowPoseAt` 不变、`sparrowCapturePose`/`sparrowBlendWing` 纳入 ox/oy 保持入场中点击无缝；`debug().sparrow.pose` 增 nearWing/farWing；`bloom-canvas-fx.js` 首访后按需入缓存故必须 bump；v63：**寒雀入场中点击命中区跟随** —— `bloom-canvas-fx.js` 新增 `syncSparrowHit`：入场期间透明命中区随 Canvas 姿态 `translate(dx,dy)` 平移，飞行中的寒雀可按画布视觉位置真实点击；`sparrowLeave`/`sparrowDetach`/`sparrowSetup` 清回原枝位锚点，起飞仍按 `fromPose` 首帧无缝接续；组件测试改为按画布视觉坐标真实鼠标点击断言（含命中区中心与 `elementFromPoint` 校验）；`bloom-canvas-fx.js` 首访后按需入缓存故必须 bump；v62：**花房三项体验调整** —— 测试环境「场景测试」控件整块可拖（toggle 作把手+面板同步位移，位置按 {dx,dy} 存 bloom_test_panel_pos 仅测试渠道读写，展开时整块约束在舞台内，双击按钮复位，拖动后抑制误触、轻点仍同步开合）；寒雀入场复用飞走 Canvas 渲染器重做——2000ms 画外右侧飞入（贝塞尔滑入+8 拍扑翼+展翼制动+收翼落枝 t=0.86=1720ms 触发落枝晃动与枝雪浮粒），入场中点击立即从当前姿态无缝转飞走（从 lastPose 混合、不触发落枝晃动/浮粒），降级/reduced-motion 仍静态；花房访客/氛围萤火虫统一改用纪念日 bokeh 贴图 /images/anni-firefly.webp（访客 18px 较亮，氛围 14px 偏淡，保留 JS 漂移/绕花半圈入场/点击起爆与 bloom-firefly-glow 白名单）；bloom-test-tools.js / bloom-canvas-fx.js / bloom.js / style.css 变化，style.css 在预缓存故必须 bump；v61：**花房来访者痕迹与今日寒雀枝** —— 寒雀短促落枝入场一拍（Canvas 下落 8px 回弹+轻扇一下翅、独立 .is-landing 晃枝+2–3 粒雪，不复用 .is-shake）、萤火虫真访客独立花头落点+绕花半圈 1.2–1.6s 入场且夏秋夜在场时氛围光点让位（签名含真访客，放走后恢复）、枯枝升级为场景元素由快照派生（放走保留空枝至自然日 00:00，.is-bare 隐藏积雪，跨日 ≤60s 收掉，回滚恢复有雪枝）、照料轮播首条承载服务端 visitor.warmth 访客痕迹文案（9 句定稿，hash(kind|releasedAt) 取句，固定第一+最多 2 条照料，不写 care_events）；测试渠道专用面板新增跨日（data-test-day 覆盖 bloom_test_day）/重播轮播/重复点访客 chip 强制重建入场；bloom.js / bloom-visitor.js / bloom-test-tools.js / bloom-canvas-fx.js / style.css 变化，style.css 在预缓存故必须 bump；v60：**纪念日三时段环境动效精修** —— 清晨去掉 9 粒光尘（删 .anni__mote/anni-mote-float），新增原图心形气球抠图 sprite `anni-balloon.webp`（121×121）+ 底图 `anni-morning-clean.webp`（气球/结已补天空，细绳保留底图），anniversary.js 清晨 src 改 clean 底图，气球绕结 `anni-balloon-bob` 5.6s 轻晃；保留太阳柔光/日核；中午不变；晚上去掉与树重叠的 2 颗暖星（W1/W3），保留 7 冷星 + 1 暖星（W2，天空悬浮光点处），新增左右树 11 颗真实灯泡原位 `.anni__bulb`（`anni-bulb-twinkle` 弱微闪、screen 混合、各自错相），萤火虫改柔光斑 sprite `anni-firefly.webp`（112×112 bokeh，`anni-firefly-blink` 更轻柔）；style.css 测试环境白名单同步（去 mote 增 balloon/bulb）；sw 预缓存改 `/images/anni-morning-clean.webp` + 新增 `anni-balloon.webp`/`anni-firefly.webp`（原 `anni-morning.webp` 保留设计母本不再预缓存）；index.html/style.css/anniversary.js/新素材在预缓存故必须 bump；v59：**纪念日测试环境动效例外 + 测试环境时段切换器** —— env-switch.js applyStabilityMode 写 html data-app-env=test|prod（与 e2e-stable 同源）；anniversary.js 打开面板按 isFxEnabled() && !prefers-reduced-motion 挂 .anni-panel--motion（自动化 E2E 注入 __e2e_fx_off=1 时不挂仍静止；真机测试环境人工验收由 style.css 白名单恢复面板入场/封缄心跳/换图过渡与三时段 12 组 FX）；新增 js/anniversary-test-tools.js（仅 data-app-env=test 时在 hero 左上挂「真实/清晨/中午/晚上」切换条，localStorage 键 anni_test_slot 覆盖当前时段并持久化，生产环境不创建 DOM/不读写存储；已加入预缓存）；env-switch.js / anniversary.js / anniversary-test-tools.js / style.css 变化故必须 bump；v58：**纪念日面板概念 A 第二版「手账明信片」定稿 + 方案①环境动效** —— index.html `#anniPanel` 按 12-31 定稿重做（封面 238px 时段图 + 玫瑰纸页 -22px 叠压 + 无白圈纯桃心封缄 `#anniSealGrad` + 文楷「在一起」/58px Inter 天数 + 手账点状引导线三行倒计时 + 描边轻胶囊写入口 `#writeNoteBtn`，移除旧 hero-text/emoji 图标/果冻按钮）；中午换干净底图 `anni-noon-clean.webp` + 3 只原图蝴蝶抠图 sprite `anni-bfly-{top,right,left}.webp` 原位轻飞 + 轻扇翅（删 CSS 假蝴蝶/飘花瓣及 anni-wing-l/r、anni-bfly-fly-a/b/c、anni-petal-fall 六组旧 keyframes）；清晨增强（68cqw 大柔光 + 22cqw 日核 + 9 颗 1.9cqw 光尘，anni-sun-core-breath 新增）；晚上沿用；.anni__fx-stage 改 height:100% + aspect-ratio 1280/806 与封面图同坐标系；style.css / anniversary.js / index.html 与新素材均在预缓存故必须 bump；v57：**纪念日面板最终版——hero 环境动效叠加层移植** —— index.html `#anniHero` 内新增 `.anni__fx` 三时段叠加层（清晨=日出柔光呼吸+6 光尘 / 中午=3 只蝴蝶绕花飞+2 飘花瓣 / 晚上=月晕+灯晕+7 冷星+3 暖星+4 萤火虫，坐标/时长/延迟照 style-lab 方案 A 原样）；style.css 补 `.anni__fx`/`.anni__fx-slot`/`.anni__fx-stage`（cqw 舞台）与 11 组 keyframes、reduced-motion 关动画、e2e-stable 静止；anniversary.js `applyAnniHero` 同步 `#anniHero.dataset.slot` 驱动 FX 时段切换；`PRODUCT-SPEC.md` §5.11 / `docs/reference/tech-stack.md` / `scripts/test_theme_screens_component.mjs` 同步；index.html / style.css / anniversary.js 均在预缓存故必须 bump；v56：**心里话 W1/R2 定稿移植** —— 写入态改玫瑰手账信纸（W1：描边磨砂关闭、桃心封缄、同一行提示/计数、描边轻胶囊发送按钮）；阅读态改云朵信箱封窗 + 叠放玫瑰纸页（R2：44px 桃心封缄、玫瑰描边胶囊按钮、背景原图虚化）；**阅读态彻底移除关闭入口**（无 X / 无点空白 / 无文字链，ESC 也不关闭；只能点「下一条」或长按 600ms「珍藏」退出，两者均消费当前留言）；长文自适应 `fitReadLetter`（默认 → fit-compact → fit-tight → 纸内滚动 + 底部渐隐）；珍藏光爆起点改取封缄桃心中心（`readRoot.closest('.note-read')` 挂仪式类）；index.html / note-motion.css 在预缓存故必须 bump；v55：**心里话精简 + 登录页/纪念日面板/空状态 3D 童话定版** —— 心里话阅读态去掉顶部白圈粉心 `.note-read__seal` 与仪式接收图案（第一收点改为原印章位置的纯光爆 + 波纹环 + 小云朵，二段飞行轨迹/时长不变），长按充能只留紧贴按钮的进度环（去掉 warmring/glow/外晕/is-charging，保留逐字点亮与 chargeFx 光珠），提示文案收紧为「轻轻阅过，珍藏于心」/「轻点『下一条』阅下一篇」，去掉珍藏完成 toast（发送失败错误提示保留）；登录页按 style-lab 定版重做（任务板背景图 + 徽章品牌 + 毛玻璃卡片 + 3D 果冻主按钮，保留真实 `#loginForm/#username/#password/#errorMsg/#submitBtn` 与 Supabase Auth 逻辑）；纪念日面板定版（scrim + 圆形关闭 + 三时段背景图 清晨 05–11/中午 11–17/晚上 17–05 交叉淡入 + 选 A 动效：天数 1.5s 滚动 + 三行错峰上浮/数字 0.9s 滚动 + 3D 果冻写入口）；空状态定版（空篮子插画 + 单 CTA「＋ 加一条」保留 `openAddPanel('empty_state')`）；新增 `public/images/` 5 张 webp，style.css / login.css / app.js / anniversary.js / messages.js 变化；style.css、login.css、note-motion.css、app.js 在预缓存故必须 bump；v54：**心里话 3D 玩具 / 弹簧果冻动效落地** —— 新增 `public/css/note-motion.css`（在 style.css 之后加载，心里话唯一 CSS 来源）与 `public/js/note-motion.js`（DOM/CSS/sprite 无 canvas；fixed 视口坐标、珍藏舞台挂 body、异常强制收尾）与 `public/keyframe-assets/` 4 张 webp（note-read-cozy-bg + sprites/heart·cloud·star）；`messages.js` 改接 runNoteSend/runNoteCherish/createChargeFx（保留 600ms 长按、多条翻页、最后一条长按珍藏、ESCAPE/遮罩/关闭不消费、阅后即焚、失败回滚、埋点、草稿、铃铛与花礼优先级、reduced-motion 同步降级；移除时段 mood/echo/旧飞心）；`index.html` 阅读态新增 `#noteReadClose`/`#noteAction`/`#noteHint` 并移除 `#noteEcho`；`style.css` 移除旧心里话整段；删除 `public/js/text-to-heart.js`；style.css 与 index.html 在预缓存里故必须 bump；v53：**第二册「我们的故事」史诗款三张卡面重做（初遇/深夜/和好）** —— `docs/design-todo-v2/reveal-card-lab.html` SETS2 的 5/6/7 号卡场景 scene + 主视觉 hero 重画（初遇：大型商场玻璃穹顶 + 两层店铺 + 扶手电梯 + 两小人招手 + 对话气泡；深夜：倾斜手机 + 聊天气泡 + 弯月星空；和好：两小人拥抱 + 彩虹 + 爱心），`public/js/sticker-series-story.js` 三枚图鉴格子剪影图标同步换新意象（渐变 id 仍为 story5a/b、story6a/b、story7a/b）；`public/js/reveal-card-data.js`（在 PRECACHE_URLS）由 `extract-reveal-card-story.mjs` 重新提取，故必须 bump；文案/卡名/序号/rarity/共享档位参数与「小心」(08) 未动；v52：**余温交互/图标仅测试渠道+测试环境保留（生产环境关闭）** —— `bloom.js` `syncWarmth` 首行加 `if (!(isTestChannel() && isTestEnv())) return;`（暂时关闭，待恢复，2026-12-27 业主决定）：生产渠道/生产环境不创建余温 DOM、不弹余温进场轻提示、不可点击，放走访客/余温服务端字段与代码保留；测试渠道 + 测试环境调试行为不变；春 6 花瓣、冬雪原版、余温图标/点击（测试渠道）、面板选中保持、寒雀文案等不变；bloom.js 变化，不在 PRECACHE_URLS 但首访后按需入缓存故必须 bump；v51：**冬雪回退原版 + 暂时注释放走花瓣/羽毛浮粒（业主真机反馈）** —— 冬雪恢复 #250 原版：`bloom-canvas-fx.js` `PARTICLE_SHAPES.snow` 远 `[3.8,3.8,0.36]` / 近 `[6.6,6.6,0.62]`、`drawEnvParticle` 雪分支恢复 `createRadialGradient(0,0,0,0,0,r*2.1)` 白芯渐变（删冷蓝描边/冷色晕）；`style.css` `.bloom-float--snow` 恢复 6×6 白晕 `box-shadow: 0 0 5px 1px rgba(255,255,255,0.72)`（无冷蓝 rim）；`bloom.js` 暂时注释蝴蝶/寒雀放走时的花瓣/羽毛浮粒调用与 `BFLY_FLOAT_OPTS`/`SPARROW_FEATHER_OPTS`（待恢复，2026-12-27 业主决定；蝴蝶 0 浮粒、寒雀剩余 9 雪 + 2 金；`.bloom-float--petal/--feather` CSS 与 `spawnFloats` 分支保留）；春 6 花瓣/余温 40px+halo/面板选中保持/寒雀文案不变；bloom-canvas-fx.js / bloom.js / style.css 变化，style.css 在预缓存故必须 bump；v50：**花房坠落物与余温可见性打磨** —— 环境粒子春 6 花瓣（4 远+2 近、深粉描边）/冬雪冷蓝描边+放大提亮；蝴蝶放走 6 片花瓣浮粒（12×9、1.3–1.6s、深粉描边投影）；寒雀放走 14 粒浮粒（9 雪冷蓝 rim + 2 金 + 3 米白棕描边羽毛）；余温 40×40 命中区/20×20 图标/进场 bloom-warmth-halo（e2e-stable 白名单 39 条）；测试面板已选 chip 再点保持（仅「真实」清覆盖）；寒雀放走文案改「寒雀抖了抖翅膀，飞走了。」；bloom-canvas-fx.js / bloom.js / bloom-visitor.js / bloom-test-tools.js / style.css 变化，style.css 在预缓存故必须 bump；v49：**测试渠道专用场景测试面板新增「余温」行** —— 可模拟另一伴放走（蝴蝶/萤火虫/寒雀；复用测试库专用 RPC bloom_visitor_test_set 的 p_released_by/p_released_at，单账号即可看到余温 DOM 与轻提示并轻点读到带另一伴名字的话）；bloom-test-tools.js / bloom.js / db.js 变化，均带 [测试渠道专用·花房测试工具] 标记，发布生产前注释 bloom.js 顶部 import 停用勿删除；v48：**测试渠道专用花房「季节/时段/访客」切换面板** —— 新增 public/js/bloom-test-tools.js（仅测试渠道包 + 测试环境挂载，生产不渲染不读取；「场景测试」入口可切春/夏/秋/冬、清晨/白天/黄昏/夜晚（localStorage `bloom_test_scene`，每行「真实」恢复跟随真实日期时间）与今日访客 无/蝴蝶/萤火虫/寒雀（调用测试库专用 RPC bloom_visitor_test_set）；bloom.js effectiveScene 覆盖 + 挂载块、db.js bloomVisitorTestSet、style.css .bloom-testctl 区块均带 [测试渠道专用·花房测试工具] 标记，发布生产前注释 bloom.js 顶部 import 即可停用，勿删除）；v47：**花房 Canvas 2D 动效定稿整合** —— 新增 public/js/bloom-canvas-fx.js（4 张常驻 Canvas：环境粒子风场/彩蛋蝴蝶+寒雀统一渲染/花房 FX 池；萤火虫 DOM+CSS 共享帧漂移与 --fx-x/--fx-y 起爆；静态降级帧；无 18s 重生）；heart-flight.js 改 Canvas 覆盖层（body 直挂 .bloom-heart-canvas z13305，三次贝塞尔飞行+2 尾迹+到达 5 瓣散开，保留 flyToHeart/pulseHeart 与 heart-motion/heart-flat）；bloom.js 通过 setBloomVisitorFx(makeCanvasVisitorFx(s)) 接入 s.fx.* 与 window.__bloomCanvasFx，清理旧 DOM 飞心/粒子/FX/寒雀飞行实现；style.css 4 画布分层/蝴蝶寒雀 DOM 隐藏/萤火虫变量起爆/降级/e2e-stable 38 条白名单并清理旧 DOM 动效 keyframes 与 bloom-fx--*；来访者玩法（共享一只、先点先得、余温、不重生）保持不变。bloom.js / heart-flight.js / bloom-canvas-fx.js 不在 PRECACHE_URLS 里（首访后按需入缓存），但 style.css 在预缓存里，不 bump 会让 PWA 继续用旧缓存里的 style.css。v46：**花房来访者玩法落地（玩法先行，Canvas 动效按钩子后接）** —— 新增 public/js/bloom-visitor.js（纯判定/文案/出场时段）与 supabase/migration-bloom-visitors.sql（bloom_state 7 个 visitor_* 列、bloom_visitor_plan 概率/保底封顶/种类、bloom_release_visitor 先点先得、bloom_get_state 快照加 visitor）；bloom.js 移除 18 秒原地重生（EGG_RESPAWN_MS/scheduleEggRespawn/is-respawn）与按季节无条件生成彩蛋，访客只由快照+时段驱动：共享一只、先点先得、远端放走同框飞走并轻提示、余温 DOM（花瓣/羽毛/金光，24h 只留最近 1 条、轻点读带名字的话）、降级通道同样放走+余温+不重生，导出 setBloomVisitorFx 钩子供 Canvas 动效层接入；夏秋夜 4 光点拆为不可点氛围层（不计次数）；style.css 增 ambient/warmth 层与降级/e2e-stable 白名单并移除 is-respawn/雪帽淡入；db.js 加 bloomReleaseVisitor。bloom.js 不在 PRECACHE_URLS 里（首访后按需入缓存），不 bump 会让 PWA 继续用旧缓存里的 bloom.js / style.css。v45：**寒雀 Canvas 2D 起飞 + 雪帽进场/重生淡入** —— bloom.js 寒雀点击改由独立 canvas 绘制（SPARROW_FLY_MS=1850、Path2D 预置路径、SPARROW_SPEED_KEYS 速度积分、8 拍扑翼 + 远翼滞后 + 下扑残影 + 收翼滑翔，window.__bloomSparrowFx 调试钩子，buildEggs/clearStageTimers 清理），DOM 寒雀加 is-canvas-fly 隐藏 SVG；雪帽基础样式不再带动画，仅 18s 重生 .is-respawn 淡入 0.35s、500ms 后清类；枯枝 .is-shake 驱动 .bloom-branch__snow 滑落 0.6s；11 粒浮粒（3 头顶雪 + 2 身下雪 + 2 金 + 4 枝雪）；style.css 增 canvas/雪帽/枯枝雪规则并移除旧 DOM is-fly 寒雀飞行规则，同步降级与 e2e-stable 白名单。bloom.js 不在 PRECACHE_URLS 里（首访后按需入缓存），不 bump 会让 PWA 继续用旧缓存里的 bloom.js / style.css。v44：**养花彩蛋改版 + 花礼/彩蛋埋点 + 照料轮播文案** —— bloom.js 冬·寒雀彩蛋（非夜）与 18 秒独立重生、照料轮播同人同动作≤2 分钟合并并改为「浇了水 / 施了肥」；track.js 白名单加 reason，新增 bloom_gift_sheet_opened / bloom_gift_sent / bloom_gift_viewed / bloom_gift_accepted / bloom_egg_clicked 与 bloom_book_opened.via；style.css 增寒雀/枯枝样式与降级/白名单。bloom.js 不在 PRECACHE_URLS 里（首访后按需入缓存），不 bump 会让 PWA 继续用旧缓存里的 bloom.js / track.js / style.css。v43：**埋点口径修正** —— index.html 去掉对勾按钮 #addBtn 的 data-track（add.submit 停记），加号入口 add.fab 改名为 add.intent（看板显示「点击添加待办按钮（＋）」）；index.html 被预缓存，不 bump 会让 PWA 继续用旧页面。v42：**补 4 个事件 + 去掉复选框的重复点击埋点** —— 新增 todo_pinned / todo_unpinned / reminder_set / comment_liked；app.js / comments.js / track.js 都变了，不 bump 会让 PWA 继续用旧脚本（没有这四个事件）。v41：**心里话漏斗埋点 + 留言面板三处竞态修复** —— messages.js 新增 note_compose_opened / note_draft_started / note_sent / note_read 四个事件，并修「关闭/发送的延时收尾覆盖重开」「入口绑定晚于 appReady」；app.js 把 initMessages 提到 appReady 之前、订阅完成时补拉留言。不 bump 会让 PWA 继续用缓存里的旧 app.js / messages.js（既没有四个事件，也仍会丢留言推送）。v40：**行为埋点阶段 1** —— 事件清单补齐到 17 个 + ui_click 捕获器 + 关键入口 data-track；不 bump 会让 PWA 继续用缓存里的旧 app.js（没有新事件）。v39：**行为埋点阶段 0** —— 新增 /js/track.js 并被 app.js 引用；这一版必须 bump：SW 对静态资源是 cache-first，不 bump 版本号就会一直返回缓存里的旧 app.js（里面没有 track 的 import）→ 页面白屏。v38：**图标第四版** —— 桌面图标恢复自适应图标 + 背景层全透明（去掉 Android 给 legacy 图标套的白色圆圈），心形改为「柔光 3D 玫瑰粉 + 双层柔影」，无描边无柔光无玻璃态；PWA/标签页图标同步换新。v37：**图标改版** —— 桌面/PWA/标签页图标全部换成「只要桃心」的第三版。⚠️ 这一步不能省：图标是被 SW 的 cache-first 策略缓存过的，不 bump 版本号 ⇒ 旧图一直从 v36 的缓存里被返回，浏览器里图标永远不变。v36：**全息流光按原设计恢复** —— 修 #rvHolo 1×1、复看重新渲染、倾斜共享量化、glint 降频；临时 holo-diag 开关；移除版本号显示。v35：Toast 隐藏层修复；v34：Toast 诊断；v33：书架行内隐藏 + 版本可见；v32：复看卡闪烁修复；v31：诊断面板新增图鉴层/纪念卡层；v30：临时诊断面板；v29：复看态摘掉 WebGL 全息层；v28：回滚到 3.7.3 内容；v22 及更早：霞鹜文楷 web font 落地新增 fonts/ 预缓存等。原生 App 不注册 SW，不受此影响)
const CACHE = 'todo-shell-' + VERSION;

// 预缓存的核心资源（与实际 public/ 目录对齐）
const PRECACHE_URLS = [
  '/',
  '/login.html',
  '/css/style.css',
  '/css/note-motion.css',
  '/css/login.css',
  '/js/app.js',
  '/js/anniversary.js',
  '/js/anniversary-test-tools.js',
  '/js/login.js',
  '/js/db.js',
  '/js/realtime.js',
  '/js/comments.js',
  '/js/comment-logic.js',
  '/js/state.js',
  '/js/timeline.js',
  '/js/theme.js',
  '/js/utils.js',
  '/js/update.js',
  '/js/reveal-card.js',
  '/js/reveal-card-data.js',
  '/js/track.js',
  '/js/vendor/supabase-js.esm.js',
  '/js/vendor/canvas-confetti.esm.min.js',
  '/images/login-bg-taskboard.webp',
  '/images/empty-illus.webp',
  '/images/anni-morning-clean.webp',
  '/images/anni-balloon.webp',
  '/images/anni-noon-clean.webp',
  '/images/anni-bfly-top.webp',
  '/images/anni-bfly-right.webp',
  '/images/anni-bfly-left.webp',
  '/images/anni-night.webp',
  '/images/anni-firefly.webp',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/fonts/lxgw-wenkai-regular.woff2', // 正文主字体：预缓存保证 PWA 离线首屏即文楷
];

// 检测是否运行在 Capacitor 原生 WebView 内
// 原生环境下 origin 是 https://localhost，且不走 SW 缓存
function isCapacitorNative() {
  return self.location && self.location.hostname === 'localhost' && self.location.protocol === 'https:';
}

self.addEventListener('install', (event) => {
  // 原生环境：跳过预缓存，直接 skipWaiting
  if (isCapacitorNative()) {
    self.skipWaiting();
    return;
  }
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(url).catch((err) => console.warn('[sw] 预缓存失败:', url, err.message))
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // 原生环境：完全不拦截，让请求直达（assets 本来就是本地文件，无需缓存）
  if (isCapacitorNative()) return;

  // 跨域请求（Supabase API/Realtime/Storage）一律走网络
  if (url.origin !== self.location.origin) return;

  // 只处理 GET
  if (req.method !== 'GET') return;

  // 导航请求（HTML 页面）：网络优先，失败时回退到缓存的 index
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/index.html').then((r) => r || caches.match('/')))
    );
    return;
  }

  // 静态资源：缓存优先，回退网络
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((resp) => {
        if (resp.ok && resp.type === 'basic') {
          const copy = resp.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return resp;
      });
    })
  );
});
