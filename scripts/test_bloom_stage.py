"""
你们的花（真实养花玩法 + 花谱 + 赏花）E2E —— 测试通道 3.10.16

覆盖（全部在真实测试环境壳里跑，默认 html.e2e-stable + __e2e_fx_off=1 降级通道，
另开 FX 开启 / 测试包真实通道（保留 e2e-stable 仅开 FX）/ prefers-reduced-motion 三个上下文）：
  1. 登录入账（+1 水滴，每账号每天幂等）+ 初始状态（玫瑰种子形态，无入口气泡/无金点）
  2. 顶栏布局 390/360：信封→更新箭头→花→图鉴→头像 顺序、互不相交、不溢出、36×36
  3. 花房极简：无「第几天」/eyebrow/演示控件/生长演示文案；打开不自动播放；
     进度条「养分 0 / 30」可见、测试环境「测试重置」按钮可见、无 bloomhint/旧入谱卡；
     无自选 chooser / 无金点 DOM / 无入口气泡；降级通道无动效（含赏花弹层过渡 none）
  4. 入账：新建 +1 花肥 / 完成 +2 花肥；取消再完成不重复；服务端幂等；
     每日每类前 3 个上限；非本人创建的待办 not_owner
  5. 手动浇灌：水滴 -1/+1、花肥 -1/+3；0/满 30 置灰 + 轻提示；
     差 1~2 点喂花肥溢出为「下一株余粮」+1/+2；满 30 保持盛放不自动重置；
     底部信息区出现主按钮「收进花谱」；降级通道下 g 瞬时到位；阶段文案 6 段（0/5/8/16/23/27）
     与顶栏阈值 5/16/27 同步；进度条文本 / aria-valuenow / 填充比例每步更新
  6. 一步入谱（降级）：仅底部按钮触发（点植株不再入谱）、busy 防重入只调一次 bloom_archive；
     不弹确认、不盖章不出花笺、直接进 seedbag；入口气泡「你们的玫瑰开好啦 · 去赏花 ›」+
     书本图标轻亮（仅本机一次）；点气泡直接打开花谱；花谱卡「已盛开 + 盛开于日期 + 赏花 ›」；
     首张已盛开新卡金边高亮；点卡打开赏花弹层（大号盛开图/花名/花语/盛开于日期/「再看一次盛开」），
     降级通道直接终态不播动画；Esc 先关弹层不关花谱；本地引导记录按用户落盘
  7. 种子袋（降级）：信息区不显示未解锁余量（bagMeta 不存在）、袋子底部贴真实土堆顶面（390/360）、
     点击单次 RPC、瞬时落土 + 结果文案「种子袋开出「X」+花语」可断言、点一下提前收起、
     新种子落在土堆区域内、随机抽未解锁品种、继承余粮（仍显示待盛开→浇灌后正在养）、
     花谱立即出现新卡（淡色剪影、状态「待盛开」、不可点、无「赏花 ›」）、非当前植株剪影固定 seed、
     未盛开花不亮入口气泡/金点/新卡高亮（无 newUnlock/book_seen_at 字段）、重复调用被拒
  8. 30 种全部解锁 → 终局态 done：名称「花谱已齐」/文案「这一批花都开好了，更多新花正在来的路上」/
     主按钮「去花谱赏花」、无植株/无进度/无余粮/资源置灰只提示「新花还在路上，先歇一歇吧」；
     再入谱次数累计仍回 done；前 4 次真实抽袋验证不重复（25 种剩余行以测试库 REST 预置为已盛开），
     主按钮「收进花谱」双点防重入只调一次 RPC；终局花谱 30 张已盛开卡 + 留白卡，每张「赏花 ›」、
     无选种按钮/「种这株」；多朵合并入口气泡；点「去花谱赏花」打开花谱清泡；
     新卡高亮一次只亮一张、关闭后按 book 顺序轮下一张并滚入可见区；
     旧选种 RPC/前端 db 方法已下线；花开全后开袋被拒（no_seedbag）
  9. SPECIES 注册表 30 种 × 4 形态（46×46）；FOLIAGE 30 品种叶形/叶序/单双子叶差异；叶片五层稳定钩子；
     单双子叶顶芽/卷叶尖 5→15 持续贴茎顶、16 花苞实体接手；
     写实分层开瓣：现有 5 种花瓣周向角固定、外层先/内层后错峰、花苞壳/花萼/气球苞/花蕊/花心
     实体 display 交接与实色开合（22–30 关键帧：玫瑰含 24/26、百合另含 26、桔梗另含 24）；
     新 25 种离屏 probe 逐种验证 0→30 相邻 plantSig 变化、16→30 flowerSig 变化、22/23 壳实色/
     24 壳实体隐藏/25 花心露出、固定周向角、外层先内层后错峰、叶形互异、无 id/无半透明/不越界；
     5 种花关键养分档花房视觉不溢出（含进度条）：玫瑰 9 档（5/16/22/23/24/25/26/27/30）、
     郁金香/向日葵 8 档（5/15/16/22/23/25/27/30）、百合 9 档（另含 26）、桔梗 9 档（另含 24）；
     新 25 种满 30 养分真实舞台 390/360 宽均不溢出；玫瑰 0/8 等其余整数档由第 14 节 1→30 逐档点击 sweep 覆盖
 10. 新 context 重登一致性（每日登录不重复入账、快照与库一致；首次建立引导记录把当时 30 种
     已盛开一次性记为已见 baseline，不弹入口气泡/不亮新卡）
 11. FX 开启路径（去掉 __e2e_fx_off 与 e2e-stable）：风动、g 弹簧平滑过渡、浇灌特效、
     施肥特效（金色主颗粒 + 6 金粒 + 2 金环 + 6 星点，同阶段无 glow）、跨阶段柔光、
     顶栏两层叠化；点「收进花谱」花朵收束轻颤 → glow → 花卡飞向左上（约 400ms、实体不透明）
     → 书本按钮 hit 金环 → 花笺（花名/花语/日期/已入谱印章，仅在 ok=true 后出现）→ 点花笺提前收起
     进入终局 done；打开花谱留白第 1 句；赏花默认从花苞→盛开自动播一遍（2.2s，可点花图立即跳终态）
 12. prefers-reduced-motion：移除 fx 关与 e2e-stable 后仍静止（无 rAF/特效/叠化）；
     入谱瞬时完成不出花笺/不盖章直接 done；赏花打开与「再看一次盛开」直接终态、无轻摆
 13. 测试包真实通道（保留 html.e2e-stable 仅去掉 __e2e_fx_off）：花房内动效/过渡/FX 生效
     （计算样式 animationName/duration 非 none/1ms），顶栏常驻动画仍静止；
     白名单含赏花弹层与种子袋呼吸；自适应弹簧时长（+1 约 0.8–1.0s、+3 约 1.1–1.3s）；
     新施肥 FX inventory；跨阶段施肥保留 glow；赏花打开自动播一遍 +「再看一次盛开」多帧重播可反复播放；
     土屑一次性特效：4→5 真实浇水跨过破土阈值 n≈4.4 时触发一次（4 块实色、短弧上升 10–16 画面 px、
     旋转 ≤45°、落回贴土面沉入缩到 0 后隐藏、全程无 opacity 属性），之后重绘/加载/高养分重开不再触发；
     empty_pool 兜底不播动画直接落 done 并提示「花谱已经齐啦」
 14. 测试重置 + 养分 1→30 全量逐档：点「测试重置」→ 钱包 60/60、花谱仅玫瑰、lockedCount=29；
     本机引导记录清空重建 baseline；未盛开剪影随真实养分取 seed/sprout/bud（bloom 映射 bud）；
     真实点水滴 30 次逐档核对文案 / 进度条 / 顶栏形态 /
     31 档画面连续指标（0–4 裂壳弧形裂缝(土堆 clip)+芽尖、5–7 种壳实色沉土+子叶实色展开、8–30 子叶
     常驻嫩绿→成熟绿缩到约 65% 靠拢茎基+真叶、16 花苞实体接手芽尖、16–23 闭合壳实色并于 23 实色
     松开、24–30 壳实体隐藏+分层开瓣/外瓣/花心 25 起出现、23 起光尘围绕花头、27–30 柔光/光尘渐强/
     镜头推近、全程实体无 0<opacity<1、茎圆头且高光不穿顶、连续无死区）；
     30 养分主按钮可见无预置印章；随后开启 FX 通道（预置其余 28 种已解锁，池中仅剩紫罗兰）实测
     种子袋摇袋→开袋暖光→抛物线落土→落地回弹/涟漪/土屑→揭晓自动收起、种子落点与土堆一致、
     新种子在土堆区域、关闭清理 FX
 15. 花房改版（2026-12-24，双账号 Alpha/Beta + 日期替身 + Realtime）+ 来访者玩法（2026-12-26）：
     M 动效通道四时场景（春/夏/秋/冬 + 冬夜/夏夜：时段季节属性、清晨/白天/黄昏统一无边界天光（330×176@18.5%/61%、
     212×212@76%/15%、350×184@18%/61.5%，无圆盘 box-shadow none）+ 云带层（3 组 6 路径随时段淡入淡出、夜晚全隐）/
     弯月 mask/环境光 filter、星星 16 + 顶栏避让、粒子每场景 2–5 个/材质数量、夏秋夜 4 个不可点氛围光点）；
     来访者玩法（快照+时段驱动、共享一只、先点先得：测试置位今日无访客时四时均无彩蛋；置位蝴蝶→春晨/夏白可见、
     点击 is-fly + is-leaving 1.6s 飞走 + 0 浮粒（花瓣浮粒暂时注释待恢复）+ 首句文案、服务端原子占用 present=false/releasedBy=本人/warmth=null、
     移除后不重生；置位寒雀→冬白寒雀+枯枝、点击 Canvas 2D 起飞 + 11 浮粒（9 雪 2 金，羽毛浮粒暂时注释待恢复）+ 多帧像素互异、约 1.85s 移除寒雀/枯枝/
     Canvas/调试钩子、不重生、中途关花房清理且重开不重建；置位萤火虫→冬夜/夏白不匹配时段静默不显示，
     夏夜 4 氛围光点 + 真访客萤火虫 1 只、点击 is-burst + 4 浮粒 + 移除不重生；时段不匹配保留 present 等合适时段）；
     照料轮播（进入花房一次性快照最近 3 条、逐条约 4.2s 淡出淡入、最后一条播完清空且保留 16px 占位；
     喂水/施肥与 B 端 Realtime 不触发/不重置/不插入只出署名浮条、退出重进重播、轮播中事件清空时停止并清空；
     无 .bloom-care__dot/.bloom-sig__dot/sigDot，署名浮条内边距 7px 12px）；
     B 降级（空态 16px、场景静默无粒子/无动画、夏夜 4 氛围光点静态 + 访客萤火虫 1 只无动画可点、点击即时移除不重生、
     5 个时间桶文案静态首条不轮播、喂水/施肥不插入只出署名、满 30 入谱清空 care_events）；
     双端来访者与余温（B 放走萤火虫/寒雀即时移除不重生；A 见 .bloom-warmth--sparrow 轻提示「E2E-Beta 放走了寒雀」、
     同舞台重复刷新不重复提示、轻点 is-pop + 带放走人名字的话；重新置位清余温；A 先点寒雀→B 经 Realtime 同框移除、
     出现余温 + 轻提示「E2E-Alpha 放走了寒雀」+ 轻点读文案）；
     花礼全链路（重置清空 care/gifts、昨日未拆郁金香、铃铛双形态、收花卡文案/按钮/无 toast、
     「也送 ta 一朵」先收下再预填送花面板、花谱「X 送的」小标、赏花「送一朵花」面板与高态/降级、
     送出去→关花房→飞心（五瓣小花+2 尾迹+5 瓣散开+桃心 0.6s 心跳）→今日已送拦截、
     RPC 直调 6 类拒绝、B 端 Realtime 收花卡收下（降级 heart-flat 无飞心）、
     收下后花谱小标、重复收下 already_accepted、双形态优先（花礼 > 心里话）收下后回落桃心信封并打开心里话）；
     寒雀 Canvas 起飞（雪帽基础无动画静态 opacity 1、移除 18s 重生 is-respawn 与雪帽淡入；
     点击 is-canvas-fly + is-leaving + 独立 canvas 附着舞台 DPR 尺寸 + 枯枝 shake 0.6s/枝雪 bloom-branch-snow +
     11 浮粒（9 雪 2 金，自定义时长；羽毛浮粒暂时注释待恢复）+ __bloomSparrowFx 1850ms 采样/多帧真实像素互异；
     飞走移除寒雀/枯枝并清 canvas 与钩子；中途关花房/切季清理且重开不重建；降级无 Canvas/浮粒/枝雪动画即时移除）
 16. 静态源码守卫：bloom.js + bloom-visitor.js + 新 25 种模块/kit 无 setInterval/console.error/Math.random、
     新模块无 opacity 属性/id/url(# 引用、顶栏入口段无 rAF/setTimeout、
     bloom.js 无旧入谱提示/确认卡片/次数文案与旧 X 裂缝、无「还有 N 种未解锁」/旧提示/
     可见文案无「化肥」（统一「花肥」）、无 choosing/chooser/金点/自选/种这株/newUnlock/book_seen_at/seedfall 残留、
     无 18s 重生/is-respawn/scheduleEggRespawn 残留、
     新终局/入口气泡/新卡/赏花自动播/引导存储文案与结构齐全、
     土堆 clipPath/土屑/五层叶片钩子/已删旧字段、动态印章/「盛开于」/固定周向角、
     style.css 保留 e2e-stable 冻帧规则与新动效白名单、无旧 bloomhint/bloom-archive/chooser/pick/seedfall 样式、
     终局清理迁移 SQL 契约（DROP 旧 RPC/删 book_seen_at/phase check/6 个 RPC）、
     两个 SQL 迁移共 30 行花种与 SPECIES_ORDER/中文名严格一致；
     花房改版静态守卫：无节日/天气/节气/碰一碰/旧拖动、F-23 仅 13 个 track、场景/彩蛋/照料/花礼文案与类名、
     bloom-visitor.js 纯逻辑导出/3 句文案/无 DOM 请求与计时器、
     heart-flight.js 共享飞心契约、messages/index/db 双形态与 RPC、style.css 层叠/四时/黄昏/弯月/环境光/
     粒子 72% 与 56% 静默/氛围光点/余温/降级规则/白名单 39 条、
     来访者迁移 SQL 幂等与权限契约、测试置位/重置 SQL 清 7 列、RLS 探针登记
 17. 全程零页面错误

跑法（铁律二：必须连测试库）：
    node scripts/serve-test.mjs
    python3 scripts/test_bloom_stage.py
"""
import http.client
import json
import os
import re
import ssl
import sys
import time
from datetime import datetime, timedelta, timezone
import urllib.error
import urllib.request
import urllib.parse

try:
    import certifi
    _SSL_CTX = ssl.create_default_context(cafile=certifi.where())
except ImportError:  # 极旧环境：退回系统默认
    _SSL_CTX = ssl.create_default_context()

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError

from e2e_common import (
    ROOT,
    resolve_base,
    load_test_creds,
    make_checker,
    cleanup_test_data,
    login,
    add_todo,
    wait_until,
    wait_toast_gone,
)

BASE = resolve_base()
TEST_USER, TEST_PASSWORD = load_test_creds()
errors = []
bad_http = []  # 仅排障诊断（>=400 响应，方法+去参 URL），不参与"零页面错误"判定
_base_check, results = make_checker()


def check(name, cond, detail=""):
    """断言：detail 允许传 lambda（仅失败时才求值）。

    高 RTT 测试库下，断言详情里的状态快照（bloom_snapshot/get_ledger 等）每次约 0.5s；
    成功路径上这些诊断信息没人看，惰性求值避免几十次无谓往返。
    """
    if callable(detail):
        if cond:
            detail = ""
        else:
            try:
                detail = detail()
            except Exception as e:  # 诊断求值失败不能盖掉原始失败
                detail = f"<详情求值失败：{e}>"
    return _base_check(name, cond, detail)

# 花种目录（30 种）：前 5 为初始 5 行，后 25 与 migration-bloom-species-expand.sql 的 sort_order 6..30 一致
SPECIES_ORDER = [
    "rose", "tulip", "lily", "sunflower", "bellflower",
    "cherry_blossom", "peony", "hydrangea", "carnation", "daisy",
    "lavender", "lily_of_the_valley", "hyacinth", "iris", "calla_lily",
    "camellia", "gardenia", "jasmine", "peach_blossom", "plum_blossom",
    "osmanthus", "kapok", "poppy", "cosmos", "dahlia",
    "pansy", "forget_me_not", "baby_breath", "hibiscus", "violet",
]
SPECIES_META = {
    "rose": ("玫瑰", "偏爱 · 爱"),
    "tulip": ("郁金香", "温柔且热烈"),
    "lily": ("百合", "长久顺遂"),
    "sunflower": ("向日葵", "向着你"),
    "bellflower": ("桔梗", "真诚永恒"),
    "cherry_blossom": ("樱花", "希望 · 纯真"),
    "peony": ("牡丹", "圆满 · 富贵"),
    "hydrangea": ("绣球", "团聚 · 希望"),
    "carnation": ("康乃馨", "温暖 · 牵挂"),
    "daisy": ("雏菊", "藏在心底的爱"),
    "lavender": ("薰衣草", "静候 · 等待爱情"),
    "lily_of_the_valley": ("铃兰", "幸福归来"),
    "hyacinth": ("风信子", "重生的爱"),
    "iris": ("鸢尾", "想念你"),
    "calla_lily": ("马蹄莲", "纯洁无瑕"),
    "camellia": ("山茶", "谦逊 · 理想的爱"),
    "gardenia": ("栀子", "永恒的爱 · 约定"),
    "jasmine": ("茉莉", "清芬 · 忠贞"),
    "peach_blossom": ("桃花", "爱情的俘虏"),
    "plum_blossom": ("梅花", "坚强 · 高洁"),
    "osmanthus": ("桂花", "收获 · 吉祥"),
    "kapok": ("木棉", "珍惜身边的人"),
    "poppy": ("虞美人", "安慰 · 遗忘"),
    "cosmos": ("波斯菊", "少女的纯情"),
    "dahlia": ("大丽花", "华丽 · 大吉大利"),
    "pansy": ("三色堇", "思念 · 快乐"),
    "forget_me_not": ("勿忘我", "永恒的记忆"),
    "baby_breath": ("满天星", "清纯 · 关怀"),
    "hibiscus": ("木槿", "温柔的坚持"),
    "violet": ("紫罗兰", "永恒的美与爱"),
}
assert len(SPECIES_ORDER) == 30 and len(set(SPECIES_ORDER)) == 30
assert list(SPECIES_META.keys()) == SPECIES_ORDER
EXISTING_SPECIES = SPECIES_ORDER[:5]
NEW_SPECIES = SPECIES_ORDER[5:]
NEW_SPECIES_SET = set(NEW_SPECIES)
# 新 25 种中的单子叶（其余 21 种为双子叶）；用于出芽/子叶/卷叶尖分化断言
NEW_MONOCOTS = {"lily_of_the_valley", "hyacinth", "iris", "calla_lily"}
# 新 25 种探针实测（2026-12-16）：叶数（1 节 1 叶；对生种 2×节数）、叶路径数（含鞘种 6 否则 5）、
# 花瓣/小花总数、是否为花序（floretCount>0）
NEW_LEAF_COUNTS = {
    "cherry_blossom": 5, "peony": 4, "hydrangea": 8, "carnation": 8, "daisy": 3,
    "lavender": 8, "lily_of_the_valley": 2, "hyacinth": 4, "iris": 5, "calla_lily": 3,
    "camellia": 5, "gardenia": 8, "jasmine": 8, "peach_blossom": 5, "plum_blossom": 4,
    "osmanthus": 8, "kapok": 4, "poppy": 4, "cosmos": 6, "dahlia": 8,
    "pansy": 4, "forget_me_not": 5, "baby_breath": 8, "hibiscus": 4, "violet": 4,
}
NEW_SHEATH = {"hyacinth", "iris"}
NEW_PETAL_COUNTS = {
    "cherry_blossom": 10, "peony": 22, "hydrangea": 120, "carnation": 22, "daisy": 26,
    "lavender": 104, "lily_of_the_valley": 50, "hyacinth": 276, "iris": 6, "calla_lily": 2,
    "camellia": 17, "gardenia": 17, "jasmine": 55, "peach_blossom": 10, "plum_blossom": 10,
    "osmanthus": 64, "kapok": 15, "poppy": 8, "cosmos": 14, "dahlia": 36,
    "pansy": 8, "forget_me_not": 100, "baby_breath": 121, "hibiscus": 15, "violet": 8,
}
NEW_FLORET_COUNTS = {
    "hydrangea": 15, "lavender": 13, "lily_of_the_valley": 5, "hyacinth": 23,
    "jasmine": 5, "osmanthus": 8, "forget_me_not": 10, "baby_breath": 11,
}
assert set(NEW_LEAF_COUNTS) == NEW_SPECIES_SET and set(NEW_PETAL_COUNTS) == NEW_SPECIES_SET
assert all(NEW_PETAL_COUNTS[s] > 0 for s in NEW_SPECIES)
STAGE_KEYS = ["seed", "sprout", "bud", "bloom"]
STAGE_LABELS = {"seed": "种子", "sprout": "幼苗", "bud": "花苞", "bloom": "盛放"}
STAGE_SWAY = {"seed": False, "sprout": False, "bud": True, "bloom": True}
STAGE_COPY = [
    "埋在土里，还没醒",
    "顶出土了，先伸出两片子叶探探",
    "真叶一片片舒开，子叶守在茎基",
    "枝头结出小花苞，还紧紧地合着",
    "花瓣慢慢舒开，就快开好了",
    "开得正好，就今天",
]
# 每档养分（0..30）应对应的阶段文案序号（与 bloom.js STAGES.min = 0/5/8/16/23/27 对齐）
STAGE_BY_N = [0] * 5 + [1] * 3 + [2] * 8 + [3] * 7 + [4] * 4 + [5] * 4
assert len(STAGE_BY_N) == 31
# 每档养分应对应的顶栏形态（阈值 5 / 16 / 27）
ENTRY_BY_N = (
    ["seed"] * 5 + ["sprout"] * 11 + ["bud"] * 11 + ["bloom"] * 4
)
assert len(ENTRY_BY_N) == 31

# ===== 测试库通道（service_role；仅测试库；fail-closed 见下方 _load_dbinfo）=====
def _load_env(path):
    env = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            t = line.strip()
            if t and not t.startswith("#") and "=" in t:
                k, v = t.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    return env


_ENV = _load_env(os.path.join(ROOT, "app-e2e", ".env.test"))
SUPABASE_URL = _ENV["E2E_SUPABASE_URL"]
SERVICE_KEY = _ENV["E2E_SUPABASE_SERVICE_ROLE_KEY"]


def _load_dbinfo():
    """向测试服务器求证隔离，并确保 service_role 只发往它自证的测试库（fail-closed）。"""
    with urllib.request.urlopen(f"{BASE}/__dbinfo", timeout=5) as resp:
        info = json.loads(resp.read().decode("utf-8"))
    if info.get("project") != "test" or info.get("isolated") is not True:
        sys.exit(f"✗ 测试服务器自证不是测试库：{info}")
    if info.get("supabaseUrl") != SUPABASE_URL:
        sys.exit("✗ .env.test 的 E2E_SUPABASE_URL 与测试服务器指向不一致，拒绝使用 service_role")
    if not info.get("prodUrl") or info.get("prodUrl") == SUPABASE_URL:
        sys.exit("✗ 无法证明测试库与生产库不同，拒绝使用 service_role")
    return info


_DBINFO = _load_dbinfo()


_REST_URL = urllib.parse.urlsplit(SUPABASE_URL)
_REST_HOST = _REST_URL.netloc
_REST_CONN = [None]


def _rest_conn():
    """测试库 REST 专用 keep-alive 连接：每次 urllib 都新建 TLS 握手约 1s，本用例几十次
    PATCH/GET 会白等几十秒（runner 单用例硬超时 300s）；复用同一条 HTTPS 连接约 0.45s/次。"""
    c = _REST_CONN[0]
    if c is None:
        c = http.client.HTTPSConnection(_REST_HOST, timeout=15, context=_SSL_CTX)
        _REST_CONN[0] = c
    return c


def _rest_drop_conn():
    c = _REST_CONN[0]
    _REST_CONN[0] = None
    if c is not None:
        try:
            c.close()
        except OSError:
            pass


def rest(method, path, payload=None, prefer=None):
    full_path = f"/rest/v1/{path}"
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {
        "apikey": SERVICE_KEY,
        "Authorization": f"Bearer {SERVICE_KEY}",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    last_err = None
    for attempt in range(3):
        conn = _rest_conn()
        try:
            conn.request(method, full_path, body=data, headers=headers)
            resp = conn.getresponse()
            raw = resp.read().decode("utf-8", "replace")
            if resp.status >= 400:
                raise RuntimeError(f"REST {method} {path} 失败 HTTP {resp.status}: {raw[:200]}")
            return json.loads(raw) if raw.strip() else None
        except RuntimeError:
            raise
        except (http.client.HTTPException, TimeoutError, OSError) as e:
            # 复用连接可能被服务端空闲关闭 / 偶发网络抖动：丢弃重建后重试
            last_err = e
            _rest_drop_conn()
            if attempt < 2:
                time.sleep(0.6 * (attempt + 1))
    raise RuntimeError(f"REST {method} {path} 网络失败（已重试 3 次）：{last_err}")


def patch_state(**fields):
    rows = rest("PATCH", "bloom_state?id=eq.1", fields, prefer="return=representation")
    return rows[0] if rows else None


def patch_wallet(**fields):
    rows = rest("PATCH", "bloom_wallet?id=eq.1", fields, prefer="return=representation")
    return rows[0] if rows else None


def get_wallet():
    rows = rest("GET", "bloom_wallet?select=*&id=eq.1")
    return rows[0] if rows else None


def get_state_row():
    rows = rest("GET", "bloom_state?select=*&id=eq.1")
    return rows[0] if rows else None


def state_core(snapshot):
    """快照 state 的五项旧核心字段（2026-12-24 花房改版起快照另含 careEvents）。"""
    st = (snapshot or {}).get("state") or {}
    return {k: st.get(k) for k in ("phase", "species", "nutrients", "overflow", "fed")}


def get_book():
    return rest("GET", "bloom_book?select=*&order=species.asc") or []


def get_book_row(species):
    rows = rest("GET", f"bloom_book?select=*&species=eq.{species}")
    return rows[0] if rows else None


def seed_book_rows(species_list, bloomed=True):
    """测试库直接预置花谱行（幂等 upsert；仅测试库）。

    bloomed=True：已解锁且已盛开（bloom_count=1 + 首/末次盛开时间）；
    bloomed=False：仅已解锁待盛开（count=0、无盛开时间）。
    """
    if not species_list:
        return []
    now_iso = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())
    rows = [{
        "species": sp,
        "unlocked_at": now_iso,
        "first_bloom_at": now_iso if bloomed else None,
        "last_bloom_at": now_iso if bloomed else None,
        "bloom_count": 1 if bloomed else 0,
    } for sp in species_list]
    return rest(
        "POST", "bloom_book?on_conflict=species", rows,
        prefer="resolution=merge-duplicates,return=representation",
    )


def get_ledger(reason=None):
    q = "bloom_ledger?select=*&order=created_at.asc"
    if reason:
        q += f"&reason=eq.{reason}"
    return rest("GET", q) or []


def set_planted(species="rose", nutrients=0, overflow=0, fed=False, **wallet):
    patch_state(phase="planted", species=species, nutrients=nutrients, overflow=overflow, fed=fed)
    if wallet:
        patch_wallet(**wallet)


# ===== 页面内钩子 =====
INIT_SCRIPT = r"""
(() => {
  // 1. 记录 bloom_* RPC 完成（用于确定性等待，不打扰请求本身）
  //    body 由 clone().json() 异步补写（所有 bloom_* 写 RPC 都返回完整快照 JSON）：
  //    等待服务端状态落地时可直接复用该权威响应，省掉额外一次 bloom_get_state 往返（RTT ~0.5s）。
  window.__rpcLog = [];
  // 1b. 记录被网络层拒绝（fetch reject、无 HTTP 响应）的 bloom_* RPC：跨境链路偶发连接重置/丢包时
  //     这类请求不会进入 __rpcLog，单独留痕供失败现场归因（只诊断，不改变请求行为）。
  window.__fetchErrors = [];
  // 1c. 诊断留痕：bloom.js 静默失败只 console.warn；另记资源按钮的 DOM click 次数，
  //     用于区分「点击事件没送达」与「事件送达但处理函数提前返回/抛错」（不改任何行为）。
  window.__warns = [];
  const origWarn = console.warn ? console.warn.bind(console) : null;
  if (origWarn) {
    console.warn = function () {
      try {
        const parts = [];
        for (let i = 0; i < arguments.length; i++) {
          const a = arguments[i];
          parts.push(typeof a === 'string' ? a : String((a && (a.message || a.name)) || a));
        }
        window.__warns.push(parts.join(' '));
      } catch (_) { /* 忽略诊断失败 */ }
      return origWarn.apply(console, arguments);
    };
  }
  window.__resClicks = [];
  window.addEventListener('click', (ev) => {
    const el = ev.target && ev.target.closest ? ev.target.closest('.bloom-stage__resbtn') : null;
    if (el) window.__resClicks.push({ res: el.dataset.res || '', t: performance.now() });
  }, true);
  const origFetch = window.fetch ? window.fetch.bind(window) : null;
  if (origFetch) {
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : ((input && input.url) || '');
      const t0 = performance.now();
      return origFetch(input, init).then((res) => {
        if (url.indexOf('/rpc/bloom_') >= 0) {
          const name = url.split('/rpc/')[1].split('?')[0];
          const entry = { name, status: res.status, ok: res.ok, t0, t1: performance.now(), body: null };
          window.__rpcLog.push(entry);
          if (res.ok) {
            try {
              res.clone().json().then((b) => { entry.body = b; }).catch(() => {});
            } catch (_) { /* 忽略：clone 失败只影响快照复用，等待会走真实 GET 兜底 */ }
          }
        }
        return res;
      }).catch((err) => {
        if (url.indexOf('/rpc/bloom_') >= 0) {
          const name = url.split('/rpc/')[1].split('?')[0];
          window.__fetchErrors.push({
            name, t0, t1: performance.now(),
            msg: String((err && (err.message || err.name)) || err),
          });
        }
        throw err;
      });
    };
  }
  // 2. 记录独立轻提示的出现（2.2s 自动消失，用观察者抓瞬态文案）
  window.__bloomHints = [];
  let hintWasShowing = false;
  const scanHint = () => {
    const el = document.querySelector('.bloom-hint');
    const txt = el ? (el.textContent || '').trim() : '';
    const showing = !!(el && el.classList.contains('bloom-hint--show') && txt);
    if (showing) {
      const log = window.__bloomHints;
      if (!log.length || log[log.length - 1] !== txt || !hintWasShowing) log.push(txt);
      hintWasShowing = true;
    } else {
      hintWasShowing = false;
    }
  };
  const attach = () => {
    const mo = new MutationObserver(scanHint);
    mo.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['class'],
    });
    window.__bloomHintObserver = mo;
  };
  if (document.documentElement) attach();
  else document.addEventListener('DOMContentLoaded', attach, { once: true });
})();
"""

STAGE_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const q = (s) => stage.querySelector(s);
  const vis = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const copySpan = [...stage.querySelectorAll('.bloom-stage__copy span')].find((s) => !s.classList.contains('off'));
  const entryBtn = document.getElementById('bloomEntry');
  const entryArt = document.getElementById('bloomEntryArt');
  const names = (sel) => { const el = q(sel); return el ? el.textContent : ''; };
  const svg = q('.bloom-stage__svg');
  const water = q('[data-res="water"]');
  const fert = q('[data-res="fertilizer"]');
  const progress = q('[data-role="progress"]');
  const progressFill = q('[data-role="progressFill"]');
  const progressTrack = q('.bloom-stage__progress-track');
  const pf = progressFill ? progressFill.getBoundingClientRect() : null;
  const pt = progressTrack ? progressTrack.getBoundingClientRect() : null;
  const garden = q('.bloom-stage__garden');
  const gr = garden ? garden.getBoundingClientRect() : null;
  const rel = (el) => {
    if (!el || !gr) return null;
    const r = el.getBoundingClientRect();
    return {
      left: r.left - gr.left, top: r.top - gr.top, right: r.right - gr.left, bottom: r.bottom - gr.top,
      width: r.width, height: r.height, cx: r.left + r.width / 2 - gr.left, cy: r.top + r.height / 2 - gr.top,
    };
  };
  const baseFront = svg ? svg.querySelector('#bl-baseFront') : null;
  let soilTop = null;
  try {
    if (svg && baseFront && gr) {
      const ctm = baseFront.getScreenCTM();
      const sp = svg.createSVGPoint();
      sp.x = 150; sp.y = 206.5;
      const mp = sp.matrixTransform(ctm);
      soilTop = { x: mp.x - gr.left, y: mp.y - gr.top };
    }
  } catch (_e) { soilTop = null; }
  const seedG = svg ? svg.querySelector('#bl-seed') : null;
  const seedRect = seedG && seedG.getAttribute('display') !== 'none' ? rel(seedG) : null;
  const seedbagBtn = q('.bloom-stage__seedbag-btn');
  const archiveAction = q('[data-role="archiveAction"]');
  const flycard = q('[data-role="flycard"]');
  const bookBtn = q('.bloom-stage__book');
  const noteEl = q('[data-role="archiveNote"]');
  const revealEl = q('[data-role="seedReveal"]');
  const archiveRect = archiveAction ? archiveAction.getBoundingClientRect() : null;
  const noteRect = noteEl ? noteEl.getBoundingClientRect() : null;
  const revealRect = revealEl ? revealEl.getBoundingClientRect() : null;
  const seedflyEl = q('.bloom-stage__seedflight');
  return {
    phase: stage.dataset.phase || '',
    g: stage.dataset.g || '',
    motion: stage.classList.contains('bloom-stage--motion'),
    archiveState: stage.dataset.archiveState || 'idle',
    seedbagState: stage.dataset.seedbagDraw || 'idle',
    name: names('[data-role="name"]'),
    copy: copySpan ? copySpan.textContent : '',
    water: names('[data-role="water"]'),
    fertilizer: names('[data-role="fertilizer"]'),
    waterDisabled: water ? water.classList.contains('is-disabled') : null,
    waterAriaDisabled: water ? water.getAttribute('aria-disabled') : null,
    fertDisabled: fert ? fert.classList.contains('is-disabled') : null,
    fertAriaDisabled: fert ? fert.getAttribute('aria-disabled') : null,
    overflowHidden: q('[data-role="overflow"]') ? q('[data-role="overflow"]').hidden : null,
    overflowText: names('[data-role="overflow"]'),
    progressHidden: progress ? progress.hidden : null,
    progressRole: progress ? (progress.getAttribute('role') || '') : '',
    progressNow: progress ? (progress.getAttribute('aria-valuenow') || '') : '',
    progressMax: progress ? (progress.getAttribute('aria-valuemax') || '') : '',
    progressLabel: names('[data-role="progressLabel"]'),
    progressFillRatio: (pf && pt && pt.width > 0) ? (pf.width / pt.width) : null,
    progressFillStyleWidth: progressFill ? (progressFill.style.width || '') : '',
    testResetVisible: vis(q('[data-role="testReset"]')),
    testResetText: names('[data-role="testReset"]'),
    seedbagVisible: (() => {
      const wrap = q('[data-role="seedbag"]');
      return !!(wrap && !wrap.hidden && vis(seedbagBtn));
    })(),
    seedbagBtnVisible: vis(seedbagBtn),
    seedbagRect: rel(seedbagBtn),
    soilTop,
    seedRect,
    bagMetaExists: !!q('[data-role="bagMeta"]'),
    bagMetaVisible: vis(q('[data-role="bagMeta"]')),
    bagMetaText: names('[data-role="bagMeta"]'),
    seedRevealVisible: vis(revealEl),
    seedRevealTitle: names('[data-role="seedRevealTitle"]'),
    seedRevealLang: names('[data-role="seedRevealLang"]'),
    bookTipVisible: vis(q('[data-role="bookTip"]')),
    bookTipText: names('[data-role="bookTip"]'),
    bookTipRect: (() => {
      const el = q('[data-role="bookTip"]');
      if (!vis(el)) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    })(),
    bookLit: !!(bookBtn && bookBtn.classList.contains('bloom-stage__book--lit')),
    bookDotExists: !!q('[data-role="bookDot"]'),
    doneActionVisible: vis(q('[data-role="doneAction"]')),
    doneActionText: names('[data-role="doneAction"]'),
    doneActionHidden: q('[data-role="doneAction"]') ? q('[data-role="doneAction"]').hidden : null,
    doneActionWithin: (() => {
      const el = q('[data-role="doneAction"]');
      if (!vis(el)) return false;
      const r = el.getBoundingClientRect();
      return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1;
    })(),
    archiveActionVisible: vis(archiveAction),
    archiveActionText: names('[data-role="archiveAction"]'),
    archiveActionInInfo: !!(archiveAction && archiveAction.closest && archiveAction.closest('.bloom-stage__info')),
    archiveActionHidden: archiveAction ? archiveAction.hidden : null,
    archiveBelowGarden: !!(archiveRect && gr) && archiveRect.top >= gr.bottom - 1,
    archiveInViewport: !!archiveRect && archiveRect.left >= -1 && archiveRect.right <= innerWidth + 1
      && archiveRect.top >= -1 && archiveRect.bottom <= innerHeight + 1,
    archiveNoteVisible: vis(noteEl),
    archiveNoteTitle: names('[data-role="noteTitle"]'),
    archiveNoteLang: names('[data-role="noteLang"]'),
    archiveNoteDate: names('[data-role="noteDate"]'),
    archiveNoteStamp: names('[data-role="noteStamp"]'),
    archiveNoteStampExists: !!q('[data-role="noteStamp"]'),
    archiveNoteText: noteEl && vis(noteEl) ? (noteEl.innerText || '') : '',
    archiveNoteWithin: !!noteRect && noteRect.left >= -1 && noteRect.right <= innerWidth + 1
      && noteRect.top >= -1 && noteRect.bottom <= innerHeight + 1,
    seedRevealWithin: !!revealRect && revealRect.left >= -1 && revealRect.right <= innerWidth + 1
      && revealRect.top >= -1 && revealRect.bottom <= innerHeight + 1,
    seedRevealText: revealEl && vis(revealEl) ? (revealEl.innerText || '') : '',
    flycardVisible: vis(flycard),
    flycardExists: !!flycard,
    flycardOpacity: flycard ? parseFloat(getComputedStyle(flycard).opacity) : null,
    flycardRect: rel(flycard),
    bookHit: !!(bookBtn && bookBtn.classList.contains('bloom-stage__book--hit')),
    seedbagSvgTransform: q('.bloom-seedbag__bag') ? (getComputedStyle(q('.bloom-seedbag__bag')).transform || '') : '',
    seedbagMouthTransform: q('.bloom-seedbag__mouth') ? (getComputedStyle(q('.bloom-seedbag__mouth')).transform || '') : '',
    seedflyVisible: vis(seedflyEl),
    seedflyRect: rel(seedflyEl),
    seedflyOpacity: seedflyEl ? parseFloat(getComputedStyle(seedflyEl).opacity) : null,
    seedbagBagDisplay: q('.bloom-seedbag__bag') ? getComputedStyle(q('.bloom-seedbag__bag')).display : '',
    seedbagBagAnim: q('.bloom-seedbag__bag') ? getComputedStyle(q('.bloom-seedbag__bag')).animationName : '',
    seedbagMouthAnim: q('.bloom-seedbag__mouth') ? getComputedStyle(q('.bloom-seedbag__mouth')).animationName : '',
    bookOpen: !!(q('.bloom-book') && !q('.bloom-book').hidden && q('.bloom-book').classList.contains('bloom-book--show')),
    bookBtnVisible: vis(bookBtn),
    closeVisible: vis(q('.bloom-stage__close')),
    plantAria: svg ? (svg.getAttribute('aria-label') || '') : '',
    stageHScroll: stage.scrollWidth - stage.clientWidth,
    gardenRect: gr ? { left: gr.left, top: gr.top, width: gr.width, height: gr.height, bottom: gr.bottom, right: gr.right } : null,
    evCounts: {
      day: stage.querySelectorAll('.bloom-stage__day').length,
      eyebrow: stage.querySelectorAll('.bloom-stage__eyebrow').length,
      path: stage.querySelectorAll('.bloom-stage__path, .bloom-node').length,
      demo: stage.querySelectorAll('.bloom-stage__demo, .bloom-stage__play, .bloom-stage__demo-tag').length,
      svg: stage.querySelectorAll('.bloom-stage__svg').length,
    },
    text: stage.innerText || '',
    entry: entryBtn ? {
      species: entryBtn.dataset.bloomSpecies || '',
      stage: entryBtn.dataset.bloomStage || '',
      aria: entryBtn.getAttribute('aria-label') || '',
    } : null,
    entryArtSvgCount: entryArt ? entryArt.querySelectorAll('svg').length : 0,
  };
}"""

ENTRY_JS = r"""() => {
  const btn = document.getElementById('bloomEntry');
  const art = document.getElementById('bloomEntryArt');
  const svgs = art ? [...art.querySelectorAll('svg')] : [];
  return {
    hidden: btn ? btn.hidden : null,
    species: btn ? (btn.dataset.bloomSpecies || '') : '',
    stage: btn ? (btn.dataset.bloomStage || '') : '',
    aria: btn ? (btn.getAttribute('aria-label') || '') : '',
    forms: svgs.map((s) => s.getAttribute('data-form') || ''),
    viewBoxes: svgs.map((s) => s.getAttribute('viewBox') || ''),
    sway: !!(art && art.querySelector('.bloom-entry__sway')),
    layers: art ? art.querySelectorAll('.bloom-entry__layer').length : 0,
    artRect: art ? (() => { const r = art.getBoundingClientRect(); return [r.width, r.height]; })() : null,
    btnRect: btn ? (() => { const r = btn.getBoundingClientRect(); return [r.width, r.height]; })() : null,
    clickable: btn ? !btn.disabled : false,
  };
}"""

BOOK_JS = r"""() => {
  const book = document.querySelector('.bloom-book');
  if (!book) return null;
  const list = book.querySelector('.bloom-book__list');
  const lr = list ? list.getBoundingClientRect() : null;
  const cards = [...book.querySelectorAll('.bloom-book__card')].map((c) => {
    const art = c.querySelector('.bloom-book__art');
    const svg = art ? art.querySelector('svg') : null;
    let artFilter = '';
    let artOpacity = '';
    if (svg) {
      const cs = getComputedStyle(svg);
      artFilter = cs.filter || '';
      artOpacity = cs.opacity || '';
    }
    const go = c.querySelector('.bloom-book__go');
    const cr = c.getBoundingClientRect();
    return {
      species: c.dataset.species || '',
      status: c.dataset.status || '',
      blank: c.classList.contains('bloom-book__card--blank'),
      unopened: c.classList.contains('bloom-book__card--unopened'),
      bloomed: c.classList.contains('bloom-book__card--bloomed'),
      isNew: c.classList.contains('bloom-book__card--new'),
      inView: !!(lr && lr.height > 0 && cr.top >= lr.top - 1 && cr.bottom <= lr.bottom + 1),
      artForm: c.dataset.artForm || '',
      artSilhouette: !!(art && art.classList.contains('bloom-book__art--silhouette')),
      artBloom: !!(art && art.classList.contains('bloom-book__art--bloom')),
      artSvgForm: svg ? (svg.getAttribute('data-form') || '') : '',
      artSvgCount: art ? art.querySelectorAll('svg').length : 0,
      artFilter,
      artOpacity,
      role: c.getAttribute('role') || '',
      tabindex: c.getAttribute('tabindex') || '',
      aria: c.getAttribute('aria-label') || '',
      name: (c.querySelector('.bloom-book__name') || {}).textContent || '',
      lang: (c.querySelector('.bloom-book__lang') || {}).textContent || '',
      statusText: (c.querySelector('.bloom-book__status') || {}).textContent || '',
      date: (c.querySelector('.bloom-book__date') || {}).textContent || '',
      count: (c.querySelector('.bloom-book__count') || {}).textContent || '',
      blankText: (c.querySelector('.bloom-book__blank-text') || {}).textContent || '',
      goText: go ? (go.textContent || '') : '',
      goExists: !!go,
      pickExists: !!c.querySelector('.bloom-book__pick'),
    };
  });
  return {
    open: !book.hidden && book.classList.contains('bloom-book--show'),
    hidden: book.hidden,
    title: (book.querySelector('.bloom-book__title') || {}).textContent || '',
    scrollTop: list ? list.scrollTop : 0,
    cards,
    text: book.innerText || '',
  };
}"""

VIEW_JS = r"""() => {
  const v = document.querySelector('.bloom-view');
  if (!v) return null;
  const q = (s) => v.querySelector(s);
  const vis = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const art = q('[data-role="viewArt"]');
  const svg = art ? art.querySelector('svg') : null;
  const head = v.querySelector('.bloom-view__head');
  const name = q('[data-role="viewName"]');
  const card = q('[data-role="viewCard"]');
  const nr = name ? name.getBoundingClientRect() : null;
  const hr = head ? head.getBoundingClientRect() : null;
  const cr = card ? card.getBoundingClientRect() : null;
  const halo = v.querySelector('.bloom-view__halo');
  const ids = svg ? [...svg.querySelectorAll('[id]')].map((e) => e.id) : [];
  const dangling = ids.filter((id) => document.querySelectorAll('#' + CSS.escape(id)).length > 1);
  return {
    exists: true,
    hidden: v.hidden,
    shown: v.classList.contains('bloom-view--show'),
    open: v.dataset.open || '',
    state: v.dataset.replayState || '',
    species: svg ? (svg.getAttribute('data-species') || '') : '',
    svgCount: art ? art.querySelectorAll('svg').length : 0,
    name: name ? name.textContent : '',
    lang: (q('[data-role="viewLang"]') || {}).textContent || '',
    date: (q('[data-role="viewDate"]') || {}).textContent || '',
    replayText: (q('[data-role="viewReplay"]') || {}).textContent ? q('[data-role="viewReplay"]').textContent.trim() : '',
    closeVisible: vis(q('.bloom-view__close')),
    replayVisible: vis(q('[data-role="viewReplay"]')),
    cardWithin: !!cr && cr.left >= -1 && cr.right <= innerWidth + 1 && cr.top >= -1 && cr.bottom <= innerHeight + 1,
    noOverlap: !!(hr && nr) && hr.bottom <= nr.top + 0.5,
    headTransform: head ? (head.getAttribute('transform') || '') : '',
    haloOpacity: halo ? parseFloat(halo.getAttribute('opacity')) : null,
    nonBvIdCount: ids.filter((id) => !id.startsWith('bv-')).length,
    dupIdCount: dangling.length,
  };
}"""

LAYOUT_JS = r"""() => {
  const bell = document.getElementById('noteBell');
  const apk = document.getElementById('apkUpdateEntry');
  // 同一次 evaluate 内只取消信封的 hidden（历史最坏情况：信封可见；更新箭头仅在 DOM 顺序里验证）
  bell.hidden = false;
  const ids = ['noteBell', 'apkUpdateEntry', 'bloomEntry', 'stickerEntry', 'me'];
  const rects = {};
  for (const id of ids) {
    const el = document.getElementById(id);
    const r = el ? el.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
    rects[id] = {
      left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height,
      hidden: el ? el.hidden : null,
    };
  }
  const br = bell.getBoundingClientRect();
  const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
  return {
    rects,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    hitBell: !!(hit && hit.closest && hit.closest('#noteBell')),
    hitId: hit ? (hit.id || hit.tagName) : null,
    domOrder: [...document.querySelectorAll('.topbar__right > *')].filter((el) => el.id).map((el) => el.id),
  };
}"""

STAGE_METRICS_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const svg = stage.querySelector('.bloom-stage__svg');
  const plant = svg ? svg.querySelector('#bl-plant') : null;
  const flower = svg ? svg.querySelector('#bl-flower') : null;
  if (!svg || !plant) return null;
  const sr = svg.getBoundingClientRect();
  const pr = plant.getBoundingClientRect();
  const fr = flower ? flower.getBoundingClientRect() : { width: 0, height: 0 };
  const info = stage.querySelector('.bloom-stage__info');
  const res = stage.querySelector('.bloom-stage__res');
  const ir = info ? info.getBoundingClientRect() : null;
  const rr = res ? res.getBoundingClientRect() : null;
  const A = (el, n) => (el ? (el.getAttribute(n) || '') : null);
  const ALLOW_OPACITY = new Set(['bl-ground', 'bl-halo']);
  const solidOpacityBad = [];
  for (const el of svg.querySelectorAll('#bl-plantWrap [opacity], #bl-plantWrap [style*="opacity"]')) {
    if (ALLOW_OPACITY.has(el.id)) continue;
    if (el.closest && el.closest('#bl-halo')) continue;
    const attr = el.getAttribute('opacity');
    const stRaw = el.style ? el.style.opacity : '';
    const v1 = attr !== null ? parseFloat(attr) : null;
    const v2 = stRaw !== '' ? parseFloat(stRaw) : null;
    const badV = (v1 !== null && Number.isFinite(v1) && v1 < 0.999) ? v1
      : ((v2 !== null && Number.isFinite(v2) && v2 < 0.999) ? v2 : null);
    if (badV !== null) solidOpacityBad.push((el.id || el.getAttribute('class') || el.tagName) + ':' + badV);
  }
  // 3.10.16 实体部件改 display:none 后，n=0 时 #bl-plant 内无可见几何（bbox 退化为 0×0 点），
  // 此时不存在越界实体；非空植株才按包围盒判越界
  const plantEmpty = pr.width < 1 && pr.height < 1;
  const overflow = plantEmpty
    ? { l: -999, r: -999, t: -999, b: -999 }
    : {
        l: Math.round(sr.left - pr.left),
        r: Math.round(pr.right - sr.right),
        t: Math.round(sr.top - pr.top),
        b: Math.round(pr.bottom - sr.bottom),
      };
  return {
    overflow,
    flowerSize: [Math.round(fr.width), Math.round(fr.height)],
    hScroll: stage.scrollWidth - stage.clientWidth,
    infoWithin: !!ir && ir.bottom <= innerHeight + 1 && ir.left >= -1 && ir.right <= innerWidth + 1,
    resWithin: !rr || (rr.left >= -1 && rr.right <= innerWidth + 1),
    solidOpacityBad,
    plantDisplay: A(plant, 'display'),
    flowerDisplay: A(flower, 'display'),
    tipDisplay: A(svg.querySelector('#bl-tip'), 'display'),
    spearDisplay: A(svg.querySelector('#bl-spear'), 'display'),
    cotylDisplay: A(svg.querySelector('#bl-cotyl'), 'display'),
    shellDisplay: A(svg.querySelector('#bl-shell'), 'display'),
  };
}"""

# 0→30 逐档画面指标（玫瑰，降级通道固定风时间 t=0）：覆盖种子(实色沉土)/裂缝(clip+全点在内)/
# 土屑(恒隐藏)/茎(圆头+高光内嵌)/子叶(常驻绿+缩小)/顶芽(贴茎顶→实体交接)/真叶(display)/
# 花托/花头/花瓣/花苞壳(display 交接)/柔光/光尘(23 起, 环绕花头 28–58)/实体无中间 opacity/镜头/环境光
SWEEP_METRICS_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const svg = stage.querySelector('.bloom-stage__svg');
  if (!svg) return null;
  const $ = (id) => svg.querySelector('#' + id);
  const A = (el, n) => (el ? (el.getAttribute(n) || '') : '');
  const N = (el, n) => { const v = parseFloat(A(el, n)); return Number.isFinite(v) ? v : null; };
  const nn = (s) => (String(s || '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const seed = $('bl-seed'), seedL = $('bl-seedL'), seedR = $('bl-seedR');
  const mound = $('bl-baseFront');
  const crack = $('bl-crack');
  const crackPaths = crack ? [...crack.querySelectorAll('path')] : [];
  const crumbs = mound ? [...mound.querySelectorAll('.bl-crumb')] : [];
  const crumbPaths = crumbs.map((g) => g.querySelector('path'));
  const stemFill = $('bl-stemFill');
  const stemHi = $('bl-stemHi');
  const stemD = A(stemFill, 'd');
  // 茎轮廓：M+24L（左侧）→ C 三次贝塞尔圆头 → 24L（右侧逆序）→ Z
  const cmds = stemD.match(/[MLCZ][^MLCZ]*/g) || [];
  const cIdx = cmds.findIndex((s) => s[0] === 'C');
  let stemHasCap = cIdx > 0;
  let stemTopW = null, stemMidW = null, stemRatio = null;
  if (cIdx > 0) {
    const left = cmds.slice(0, cIdx).map((s) => { const p = nn(s.slice(1)); return [p[0], p[1]]; });
    const cpts = nn(cmds[cIdx].slice(1));
    // 只取 L 段（排除尾部 Z；否则会多出一个 [undefined, undefined] 让右列错位）
    const right = cmds.slice(cIdx + 1).filter((s) => s[0] === 'L').map((s) => { const p = nn(s.slice(1)); return [p[0], p[1]]; }).reverse();
    if (cpts.length >= 6) right.push([cpts[4], cpts[5]]);
    const dist = (i) => {
      if (!left[i] || !right[i]) return null;
      return Math.hypot(left[i][0] - right[i][0], left[i][1] - right[i][1]);
    };
    stemTopW = dist(left.length - 1);
    stemMidW = dist(Math.round((left.length - 1) * 0.3));
    stemRatio = (stemTopW != null && stemMidW) ? stemTopW / stemMidW : null;
  }
  const hiPts = nn(A(stemHi, 'd'));
  let stemHiInside = hiPts.length >= 2;
  let stemHiTopY = null;
  for (let i = 0; i + 1 < hiPts.length; i += 2) {
    const pt = svg.createSVGPoint(); pt.x = hiPts[i]; pt.y = hiPts[i + 1];
    if (stemHiTopY === null || pt.y < stemHiTopY) stemHiTopY = pt.y;
    try { if (!stemFill.isPointInFill(pt)) stemHiInside = false; } catch (_e) { /* ignore */ }
  }
  // 裂缝所有采样点都落在土堆轮廓内（clipPath 与土堆共用 MOUND_D）
  const moundPath = document.querySelector('#bl-moundClip path');
  const crackClip = A(crack, 'clip-path');
  let crackInside = !!moundPath && crackPaths.length > 0;
  if (moundPath) {
    for (const p of crackPaths) {
      let len = 0;
      try { len = p.getTotalLength(); } catch (_e) { len = 0; }
      for (let k = 0; k <= 12; k++) {
        const q = p.getPointAtLength(len * k / 12);
        const sp = svg.createSVGPoint(); sp.x = q.x; sp.y = q.y;
        try { if (!moundPath.isPointInFill(sp)) crackInside = false; } catch (_e) { /* ignore */ }
      }
    }
  }
  const leavesG = $('bl-leaves');
  const petG = $('bl-petioles');
  const petGroups = petG ? [...petG.children] : [];
  const leafEls = leavesG ? [...leavesG.querySelectorAll('.bl-leaf, .bl-leaflet')] : [];
  const cotyl = $('bl-cotyl');
  const cotylLeaf = cotyl ? cotyl.querySelector('.bl-cotyl__leaf') : null;
  const cotylFillEl = cotyl ? cotyl.querySelector('.bl-cotyl__fill') : null;
  const cotylLeafNums = nn(A(cotylLeaf, 'transform'));
  const tip = $('bl-tip'), spear = $('bl-spear');
  const halo = $('bl-halo');
  const flower = $('bl-flower');
  const fT = nn(A(flower, 'transform'));
  const petals = flower ? [...flower.querySelectorAll('#bl-petals > g')] : [];
  const petalTs = petals.map((g) => nn(A(g, 'transform')));
  const outer = petalTs.slice(0, 5);
  const avg = (arr, ix) => (arr.length ? arr.reduce((a, t) => a + (Number.isFinite(t[ix]) ? t[ix] : 0), 0) / arr.length : null);
  const core = $('bl-core');
  const coreN = nn(A(core, 'transform'));
  const shell = $('bl-shell');
  const motesEls = $('bl-motes') ? [...$('bl-motes').children] : [];
  const motesShown = motesEls.filter((c) => A(c, 'display') !== 'none').length;
  const thorns = svg.querySelectorAll('#bl-thorns .bl-thorn');
  const sun = stage.querySelector('.bloom-stage__ambient--sun');
  const pw = nn(A($('bl-plantWrap'), 'transform'));
  // 花头世界坐标（含 plantWrap 平移/缩放与弹性挤压；SOIL=212）：x = BX + sx*(ax-150), y = BY + sy*(ay-212)
  let headWorld = null;
  if (pw.length >= 4 && fT.length >= 2) headWorld = [pw[0] + pw[2] * (fT[0] - 150), pw[1] + pw[3] * (fT[1] - 212)];
  const motesInfo = motesEls.map((c) => {
    const op = N(c, 'opacity');
    const d = A(c, 'display');
    const cx = N(c, 'cx'), cy = N(c, 'cy');
    const vis = d !== 'none' && op !== null && op > 0.001;
    return { d, op, cx, cy, r: N(c, 'r'), vis };
  });
  const moteVisList = motesInfo.filter((m) => m.vis);
  const moteDists = headWorld ? moteVisList.map((m) => Math.hypot(m.cx - headWorld[0], m.cy - headWorld[1])) : [];
  // 实体部件透明度违规：plantWrap 内除「地面阴影 / 花头柔光」外，任何元素不得带 0<opacity<1 的透明度
  const ALLOW_OPACITY = new Set(['bl-ground', 'bl-halo']);
  const solidOpacityBad = [];
  for (const el of svg.querySelectorAll('#bl-plantWrap [opacity], #bl-plantWrap [style*="opacity"]')) {
    if (ALLOW_OPACITY.has(el.id)) continue;
    if (el.closest && el.closest('#bl-halo')) continue;
    const attr = el.getAttribute('opacity');
    const stRaw = el.style ? el.style.opacity : '';
    const v1 = attr !== null ? parseFloat(attr) : null;
    const v2 = stRaw !== '' ? parseFloat(stRaw) : null;
    const badV = (v1 !== null && Number.isFinite(v1) && v1 < 0.999) ? v1
      : ((v2 !== null && Number.isFinite(v2) && v2 < 0.999) ? v2 : null);
    if (badV !== null) solidOpacityBad.push((el.id || el.getAttribute('class') || el.tagName) + ':' + badV);
  }
  const crumbInfo = crumbs.map((g, i) => ({ d: A(g, 'display'), tr: A(g, 'transform'), op: N(g, 'opacity'), pop: N(crumbPaths[i], 'opacity') }));
  const stemNums = nn(stemD);
  let stemYTop = null;
  for (let i = 1; i < stemNums.length; i += 2) {
    if (stemYTop === null || stemNums[i] < stemYTop) stemYTop = stemNums[i];
  }
  return {
    solidOpacityBad,
    plantDisplay: A($('bl-plant'), 'display'),
    seedDisplay: A(seed, 'display'),
    seedOpacity: N(seed, 'opacity'),
    seedTransform: A(seed, 'transform'),
    seedLTransform: A(seedL, 'transform'),
    seedRTransform: A(seedR, 'transform'),
    seedLNums: nn(A(seedL, 'transform')),
    seedRNums: nn(A(seedR, 'transform')),
    moundTransform: A(mound, 'transform'),
    moundNums: nn(A(mound, 'transform')),
    crackDisplay: A(crack, 'display'),
    crackOpacity: N(crack, 'opacity'),
    crackClip,
    crackInside,
    crackDash: crackPaths.map((p) => N(p, 'stroke-dashoffset')),
    crackDashTotal: crackPaths.map((p) => {
      const da = A(p, 'stroke-dasharray').split(/\s+/).map(Number);
      return Number.isFinite(da[0]) ? da[0] : null;
    }),
    crumbsShown: crumbInfo.filter((c) => c.d !== 'none').length,
    crumbInfo,
    crumbOpacity: crumbInfo.length ? crumbInfo[0].op : null,
    crumbTransform: crumbInfo.length ? crumbInfo[0].tr : '',
    stemDisplay: A(stemFill, 'display'),
    stemOpacity: N(stemFill, 'opacity'),
    stemD,
    stemHasCap,
    stemTopW,
    stemMidW,
    stemRatio,
    stemHiInside,
    stemHiTopY,
    stemYTop,
    cotylExists: !!cotyl,
    cotylFallExists: !!$('bl-cotylFall'),
    cotylDisplay: A(cotyl, 'display'),
    cotylOpacity: N(cotyl, 'opacity'),
    cotylTransform: A(cotyl, 'transform'),
    cotylLeafTransform: A(cotylLeaf, 'transform'),
    cotylLeafRot: cotylLeafNums.length ? cotylLeafNums[0] : null,
    cotylLeafScale: cotylLeafNums.length >= 2 ? cotylLeafNums[1] : null,
    cotylFill: A(cotylFillEl, 'fill'),
    tipDisplay: A(tip, 'display'),
    tipOpacity: N(tip, 'opacity'),
    tipTransform: A(tip, 'transform'),
    tipNums: nn(A(tip, 'transform')),
    spearDisplay: A(spear, 'display'),
    leafNodesShown: petGroups.filter((g) => A(g, 'display') !== 'none').length,
    leafSig: leafEls.map((el) => A(el, 'transform')),
    petDisplay: petGroups.map((g) => A(g, 'display')),
    thornsShown: [...thorns].filter((g) => A(g, 'display') !== 'none').length,
    thornSig: [...thorns].map((g) => A(g, 'transform')),
    flowerDisplay: A(flower, 'display'),
    flowerOpacity: N(flower, 'opacity'),
    flowerTransform: A(flower, 'transform'),
    flowerScale: fT.length >= 5 ? fT[4] : null,
    flowerRot: fT.length >= 3 ? fT[2] : null,
    flowerTranslate: fT.length >= 2 ? [fT[0], fT[1]] : null,
    shellDisplay: A(shell, 'display'),
    shellOpacity: N(shell, 'opacity'),
    shellTransform: A(shell, 'transform'),
    coreDisplay: A(core, 'display'),
    coreScale: coreN.length ? coreN[0] : null,
    petalCount: petals.length,
    petalSig: petals.map((g) => A(g, 'transform')),
    outerAvgK: avg(outer, 5),
    outerAvgTilt: avg(outer, 3),
    haloOpacity: N(halo, 'opacity'),
    haloDisplay: A(halo, 'display'),
    haloTransform: A(halo, 'transform'),
    moteTotal: motesEls.length,
    moteShown: motesShown,
    moteCount: moteVisList.length,
    moteR: motesEls.length ? N(motesEls[0], 'r') : null,
    moteMinDist: moteDists.length ? Math.min(...moteDists) : null,
    moteMaxDist: moteDists.length ? Math.max(...moteDists) : null,
    moteOpMin: moteVisList.length ? Math.min(...moteVisList.map((m) => m.op)) : null,
    moteOpMax: moteVisList.length ? Math.max(...moteVisList.map((m) => m.op)) : null,
    moteBounds: moteVisList.length ? [
      Math.min(...moteVisList.map((m) => m.cx)), Math.max(...moteVisList.map((m) => m.cx)),
      Math.min(...moteVisList.map((m) => m.cy)), Math.max(...moteVisList.map((m) => m.cy)),
    ] : null,
    moteSig: motesInfo.map((m) => (m.vis ? [m.cx, m.cy, m.r, m.op].join(',') : 'off')).join('|'),
    sunOpacity: sun ? parseFloat(sun.style.opacity || '0') : null,
    plantWrap: A($('bl-plantWrap'), 'transform'),
    G: pw.length >= 3 ? pw[2] : null,
    groundCx: N($('bl-ground'), 'cx'),
  };
}"""

# 花头写实分层开瓣细节（固定周向角 / 分层错峰 / 壳与花心显示窗口 / 实色开合）
BLOOM_DETAIL_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const svg = stage.querySelector('.bloom-stage__svg');
  if (!svg) return null;
  const flower = svg.querySelector('#bl-flower');
  if (!flower) return null;
  const $ = (id) => svg.querySelector('#' + id);
  const A = (el, n) => (el ? (el.getAttribute(n) || '') : '');
  const nn = (s) => (String(s || '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const petals = [...flower.querySelectorAll('[data-part="petal"], [data-part="tepal"], [data-part="ray"]')].map((g) => ({
    part: A(g, 'data-part'), layer: A(g, 'data-layer'), whorl: A(g, 'data-whorl'),
    angle: A(g, 'data-angle'), display: A(g, 'display'), transform: A(g, 'transform'), nums: nn(A(g, 'transform')),
  }));
  const sepals = [...svg.querySelectorAll('#bl-sepals > g')].map((g) => A(g, 'transform'));
  const calyx = [...flower.querySelectorAll('[data-part="calyx"] > g')].map((g) => A(g, 'transform'));
  const tulip = {};
  for (const k of ['left', 'right', 'back', 'center']) {
    const host = flower.querySelector('[data-part="' + k + '"]');
    const g = host ? (host.firstElementChild || host) : null;
    tulip[k] = g ? A(g, 'transform') : '';
  }
  const stamens = [...flower.querySelectorAll('[data-part="stamen"]')].map((g) => ({
    angle: A(g, 'data-angle'), display: A(g, 'display'), transform: A(g, 'transform'), nums: nn(A(g, 'transform')),
  }));
  const pistil = flower.querySelector('[data-part="stamens"] > g:not([data-part])');
  const shellRose = $('bl-shell');
  const shellRoseHi = $('bl-shellHi');
  const coreRose = $('bl-core');
  const sunShell = flower.querySelector('[data-part="shell"]');
  const sunDisc = flower.querySelector('[data-part="disc"]');
  const bellBalloon = flower.querySelector('[data-part="balloon"]');
  const bellCore = flower.querySelector('[data-part="core"]');
  return {
    flowerDisplay: A(flower, 'display'),
    flowerTransform: A(flower, 'transform'),
    petals, sepals, calyx, tulip, stamens,
    whorlAttrs: [...flower.querySelectorAll('[data-whorl]')].map((g) => A(g, 'data-whorl')),
    pistilDisplay: pistil ? A(pistil, 'display') : null,
    pistilTransform: pistil ? A(pistil, 'transform') : '',
    roseShell: shellRose ? { display: A(shellRose, 'display'), transform: A(shellRose, 'transform') } : null,
    roseShellHiDisplay: shellRoseHi ? A(shellRoseHi, 'display') : null,
    roseCore: coreRose ? { display: A(coreRose, 'display'), transform: A(coreRose, 'transform'), nums: nn(A(coreRose, 'transform')) } : null,
    sunShell: sunShell ? { display: A(sunShell, 'display'), transform: A(sunShell, 'transform') } : null,
    sunDisc: sunDisc ? { display: A(sunDisc, 'display'), transform: A(sunDisc, 'transform'), nums: nn(A(sunDisc, 'transform')) } : null,
    bellBalloon: bellBalloon ? { display: A(bellBalloon, 'display'), transform: A(bellBalloon, 'transform') } : null,
    bellCore: bellCore ? { display: A(bellCore, 'display'), transform: A(bellCore, 'transform'), nums: nn(A(bellCore, 'transform')) } : null,
  };
}"""
# ===== 页面辅助 =====
def watch_page_errors(page):
    """挂错误采集：断言用的 errors（零页面错误）+ 仅作排障诊断的 bad_http（不计入成败）。"""
    page.on("console", lambda m: errors.append(f"[console.{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))
    page.on(
        "response",
        lambda r: bad_http.append(f"[HTTP {r.status}] {r.request.method} {r.url.split('?')[0]}")
        if r.status >= 400 else None,
    )


def new_test_context(browser, **kwargs):
    opts = dict(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
    )
    opts.update(kwargs)
    ctx = browser.new_context(**opts)
    ctx.add_init_script(INIT_SCRIPT)
    page = ctx.new_page()
    page.set_default_timeout(15000)
    watch_page_errors(page)
    return ctx, page


def session_context(browser, src_ctx, **kwargs):
    """复用已登录会话开新 context（storage_state），省掉真实登录 UI 的数秒开销。

    仍完整加载应用（body[data-app-ready=1] + #bloomEntry 就绪）并挂同一份 INIT_SCRIPT，
    降级/e2e-stable 钩子与真实登录一致；reduced_motion 等 context 选项照常透传。

    复制登录态时剔除埋点本地补发队列（youai_track_queue*）：主 context 若偶发上报失败把事件
    暂存在 localStorage，直接复制会让每个新 context 用同一批事件 id 重投，撞 events 主键
    → PostgREST 返回 409（应用会逐行补投兜底，但浏览器仍记一条 "Failed to load resource: 409"
    控制台错误，污染「零页面错误」断言）。新会话本就该从空队列开始，不该替别的会话补发。
    """
    state = src_ctx.storage_state()
    for origin in state.get("origins", []):
        origin["localStorage"] = [
            kv for kv in origin.get("localStorage", [])
            if kv.get("name") not in ("youai_track_queue", "youai_track_queue@test")
        ]
    opts = dict(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        storage_state=state,
    )
    opts.update(kwargs)
    ctx = browser.new_context(**opts)
    ctx.add_init_script(INIT_SCRIPT)
    page = ctx.new_page()
    page.set_default_timeout(15000)
    watch_page_errors(page)
    page.goto(BASE + "/", wait_until="domcontentloaded")
    page.wait_for_selector("body[data-app-ready='1']", timeout=20000)
    page.wait_for_selector("#bloomEntry:not([hidden])", timeout=10000)
    return ctx, page


def rpc_count(page, name):
    return page.evaluate(
        "(n) => ((window.__rpcLog || []).filter((e) => e.name === n)).length", name
    )


def fetch_errors(page):
    return page.evaluate("() => (window.__fetchErrors || []).slice()")


def page_warns(page):
    return page.evaluate("() => (window.__warns || []).slice()")


def res_clicks(page):
    return page.evaluate("() => (window.__resClicks || []).slice()")


def wait_rpc(page, name, prev_count, timeout_ms=8000):
    # 页面内轮询 __rpcLog（wait_for_function，无逐次 CDP 往返；高 RTT 时 40ms 轮询的
    # Python 侧 evaluate 循环本身也会积出可观开销）
    try:
        page.wait_for_function(
            "(arg) => ((window.__rpcLog || []).filter((e) => e.name === arg.name)).length > arg.prev",
            arg={"name": name, "prev": prev_count},
            timeout=timeout_ms,
            polling=40,
        )
        return True
    except PlaywrightTimeoutError:
        print(f"    [等待超时] RPC {name} 完成（{timeout_ms}ms）", flush=True)
        return False


def reset_hints(page):
    page.evaluate("""() => {
      window.__bloomHints = [];
      // 同时收起上一条仍在 2.2s 展示窗口内的轻提示：否则观察者会在后续任意 DOM 变动时
      // 把旧文案重新记进空日志，造成「未入账却看到入账提示」的假阳性。
      const el = document.querySelector('.bloom-hint');
      if (el) {
        el.classList.remove('bloom-hint--show');
        el.classList.add('bloom-hint--out');
      }
    }""")


def hints(page):
    return page.evaluate("() => (window.__bloomHints || []).slice()")


def css_op_one(value):
    """computed opacity 是否到位为 1（CSS 过渡末帧可能残留 1e-9 级浮点，不能按字符串 '1' 精确比）。"""
    try:
        return float(value) >= 0.99
    except (TypeError, ValueError):
        return False


def css_op_zero(value):
    """computed opacity 是否到位为 0（同上：过渡末帧可能是 7.9e-09 而非 '0'）。"""
    try:
        return float(value) <= 0.01
    except (TypeError, ValueError):
        return False


def hint_metrics(page):
    """当前轻提示节点的单行截断/越界体检（360 宽必需 scrollWidth <= clientWidth）。"""
    return page.evaluate("""() => {
      const el = document.querySelector('.bloom-hint');
      if (!el) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        text: (el.textContent || '').trim(),
        shown: el.classList.contains('bloom-hint--show'),
        scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
        left: r.left, right: r.right, width: r.width,
        within: r.left >= -0.5 && r.right <= innerWidth + 0.5,
        whiteSpace: cs.whiteSpace, textOverflow: cs.textOverflow,
      };
    }""")


def wait_hint(page, text, timeout_ms=6000):
    try:
        page.wait_for_function(
            "(t) => (window.__bloomHints || []).indexOf(t) >= 0",
            arg=text, timeout=timeout_ms, polling=45,
        )
        return True
    except PlaywrightTimeoutError:
        print(f"    [等待超时] 轻提示「{text}」（{timeout_ms}ms）", flush=True)
        return False


def bloom_snapshot(page):
    return page.evaluate("""async () => {
      const mod = await import('/js/db.js');
      return await mod.db.bloomGetState();
    }""")


def rpc_page(page, method, *args):
    return page.evaluate(
        """async ({ method, args }) => {
          const mod = await import('/js/db.js');
          return await mod.db[method](...args);
        }""",
        {"method": method, "args": list(args)},
    )


def visitor_test_set(page, kind=None, released_by=None, released_at=None, month_count=0):
    """仅测试库的今日来访置位（supabase/test-only/bloom-visitor-test.sql）。

    需已登录页面调用（RPC 内校验 auth.uid() 非空）；返回同构快照 + ok。
    kind=None 表示今日无访客（钉住 visitor_day=今天，避免当天随机骰）。
    """
    return page.evaluate(
        """async (args) => {
          const { supabase } = await import('/js/supabase.js');
          const { data, error } = await supabase.rpc('bloom_visitor_test_set', {
            p_kind: args.kind,
            p_released_by: args.released_by,
            p_released_at: args.released_at,
            p_month_count: args.month_count,
          });
          if (error) throw new Error(error.message || String(error));
          return data;
        }""",
        {"kind": kind, "released_by": released_by, "released_at": released_at, "month_count": month_count},
    )


def refresh_bloom(page):
    return page.evaluate("""async () => {
      const mod = await import('/js/bloom.js');
      return await mod.refreshBloomState();
    }""")


def refresh_bloom_settled(page):
    """刷新并等并发去重队列落地：若首调撞上进行中的旧请求（只返回旧 promise 并排队），
    紧随其后的第二调会接上排队的刷新，确保页面内部快照已是最新（进花房照料快照用例前置）。"""
    return page.evaluate("""async () => {
      const mod = await import('/js/bloom.js');
      await mod.refreshBloomState();
      return await mod.refreshBloomState();
    }""")


def latest_rpc_snapshot(page):
    """本页最近一次 bloom_* RPC 响应体里的完整快照（clone 解析完成后即服务端权威响应）。

    约定：最新一条若还没解析出 body 就返回 None（等下一轮轮询，不回退到更旧的快照，
    避免旧值恰好满足条件造成假阳性）；最新条目 body 非快照（如 mark_book_seen）才向前找。
    """
    return page.evaluate("""() => {
      const log = window.__rpcLog || [];
      for (let i = log.length - 1; i >= 0; i--) {
        const e = log[i];
        if (e.body === null) return null;
        const b = e.body;
        if (b && b.wallet && b.state && b.book) return b;
      }
      return null;
    }""")


def wait_state(page, cond, desc, timeout_ms=8000):
    """等服务端状态满足条件：优先复用刚刚 RPC 的响应体，0.6s 未满足才发起真实 GET 回读。"""
    t0 = time.monotonic()

    def probe():
        s = latest_rpc_snapshot(page)
        if s and cond(s):
            return s
        if time.monotonic() - t0 >= 0.6:
            s2 = bloom_snapshot(page)
            if s2 and cond(s2):
                return s2
        return None

    return wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=45)


def wait_state_snap(page, cond, desc, timeout_ms=8000):
    """同 wait_state，但命中时返回命中的快照字典（未命中/超时返回 False）。

    供需要继续断言快照字段（visitor.day / monthCount 等）的用例使用；
    wait_state 只返回布尔值（历史语义，不能下标取值）。
    """
    t0 = time.monotonic()
    hit = {"snap": None}

    def probe():
        s = latest_rpc_snapshot(page)
        if s and cond(s):
            hit["snap"] = s
            return True
        if time.monotonic() - t0 >= 0.6:
            s2 = bloom_snapshot(page)
            if s2 and cond(s2):
                hit["snap"] = s2
                return True
        return False

    ok = wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=45)
    return hit["snap"] if ok else False


def stage_snap(page):
    return page.evaluate(STAGE_JS)


def wait_stage(page, cond, desc, timeout_ms=8000):
    last = {"value": None}

    def probe():
        s = page.evaluate(STAGE_JS)
        last["value"] = s
        return bool(s and cond(s))

    ok = wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=45)
    # 成功返回最后一次快照（真值），超时返回 False（保持旧调用 `ok = wait_stage(...)` 的布尔语义）
    return last["value"] if ok else False


def wait_stage_js(page, pred_js, arg=None, timeout_ms=8000, desc="舞台条件", poll_ms=60):
    """页面内轮询 STAGE_JS 快照（wait_for_function）：动效播放/逐档连点等长等待用。

    pred_js 是 JS 箭头函数文本 `(s, arg) => boolean`；命中返回快照，超时返回 False。
    与 Python 侧 wait_stage 轮询相比，无逐次 CDP 往返，轮询本身不再拖慢动画帧与主线程。
    """
    fn = ("(arg) => { const s = (" + STAGE_JS + ")(); "
          "if (!(s && (" + pred_js + ")(s, arg))) return null; return s; }")
    try:
        handle = page.wait_for_function(fn, arg=arg, timeout=timeout_ms, polling=poll_ms)
        snap = handle.json_value()
        handle.dispose()
        return snap
    except PlaywrightTimeoutError:
        print(f"    [等待超时] {desc}（{timeout_ms}ms）", flush=True)
        return False


def wait_stage_metrics_js(page, pred_js, metrics_js, arg=None, timeout_ms=8000, desc="舞台条件", poll_ms=50):
    """同上，但在命中同一次页面内调用中顺带采 metrics，返回 {"snap": ..., "metrics": ...}。"""
    fn = ("(arg) => { const s = (" + STAGE_JS + ")(); "
          "if (!(s && (" + pred_js + ")(s, arg))) return null; "
          "return { snap: s, metrics: (" + metrics_js + ")() }; }")
    try:
        handle = page.wait_for_function(fn, arg=arg, timeout=timeout_ms, polling=poll_ms)
        out = handle.json_value()
        handle.dispose()
        return out
    except PlaywrightTimeoutError:
        print(f"    [等待超时] {desc}（{timeout_ms}ms）", flush=True)
        return False


def entry_snap(page):
    return page.evaluate(ENTRY_JS)


def wait_entry(page, cond, desc, timeout_ms=8000):
    def probe():
        s = page.evaluate(ENTRY_JS)
        return s if (s and cond(s)) else None
    return wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=45)


def book_snap(page):
    return page.evaluate(BOOK_JS)


def view_snap(page):
    return page.evaluate(VIEW_JS)


def wait_view(page, cond, desc, timeout_ms=6000):
    last = {"value": None}

    def probe():
        s = page.evaluate(VIEW_JS)
        last["value"] = s
        return bool(s and cond(s))

    ok = wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=45)
    return last["value"] if ok else (last["value"] or {})


def open_showcase(page, species):
    page.locator(f'.bloom-book__card[data-species="{species}"][data-status="bloomed"] .bloom-book__art').click()
    return wait_view(page, lambda v: v["shown"], f"赏花弹层打开（{species}）")


def close_showcase(page):
    page.locator(".bloom-view__close").click()
    wait_until(
        page, lambda: (view_snap(page) or {}).get("shown") is False,
        timeout_ms=4000, desc="赏花弹层关闭", interval_ms=45,
    )


def install_view_observer(page):
    page.evaluate("""() => {
      const v = document.querySelector('.bloom-view');
      window.__viewLog = [];
      if (!v) return;
      if (window.__viewObs) window.__viewObs.disconnect();
      const rec = () => {
        const cur = { open: v.dataset.open || '', state: v.dataset.replayState || '' };
        const log = window.__viewLog;
        const last = log[log.length - 1];
        if (!last || last.open !== cur.open || last.state !== cur.state) log.push(cur);
      };
      rec();
      window.__viewObs = new MutationObserver(rec);
      window.__viewObs.observe(v, { attributes: true, attributeFilter: ['data-open', 'data-replay-state'] });
    }""")


def view_log(page):
    return page.evaluate("() => (window.__viewLog || []).slice()")


def install_g_timer(page):
    page.evaluate("""() => {
      const stage = document.querySelector('.bloom-stage');
      window.__gTimes = [];
      if (!stage) return;
      const push = () => window.__gTimes.push([performance.now(), stage.dataset.g || '']);
      push();
      if (window.__gTimeObs) window.__gTimeObs.disconnect();
      window.__gTimeObs = new MutationObserver(push);
      window.__gTimeObs.observe(stage, { attributes: true, attributeFilter: ['data-g'] });
    }""")


def g_times(page):
    return page.evaluate("() => (window.__gTimes || []).slice()")


def open_stage(page):
    page.locator("#bloomEntry").click()
    wait_until(
        page, lambda: page.locator(".bloom-stage--show").count() > 0,
        timeout_ms=8000, desc="花房打开", interval_ms=45,
    )
    return stage_snap(page)


def close_stage(page):
    if page.locator(".bloom-stage").count() == 0:
        return
    page.locator(".bloom-stage__close").click()
    wait_until(
        page, lambda: page.locator(".bloom-stage").count() == 0,
        timeout_ms=4000, desc="花房关闭", interval_ms=45,
    )


def open_book(page, trigger_selector=".bloom-stage__book"):
    page.locator(trigger_selector).click()
    wait_until(
        page, lambda: (book_snap(page) or {}).get("open") is True,
        timeout_ms=5000, desc="花谱打开", interval_ms=45,
    )
    return book_snap(page)


def bloom_hint_record(page):
    """读取本机新花引导存储（youai_bloom_hints_v1）中当前用户的记录。"""
    return page.evaluate("""() => {
      try {
        const store = JSON.parse(localStorage.getItem('youai_bloom_hints_v1') || 'null') || {};
        const keys = Object.keys(store);
        if (!keys.length) return null;
        const uid = keys[0];
        return { uid, count: keys.length, rec: store[uid] };
      } catch (_e) { return null; }
    }""")


def post_rpc_status(name, payload=None):
    """直接向测试库 PostgREST 发 RPC 请求，返回 HTTP 状态码（用于验证旧 RPC 已被删除）。"""
    url = f"{SUPABASE_URL}/rest/v1/rpc/{name}"
    data = json.dumps(payload or {}).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST", headers={
        "apikey": SERVICE_KEY,
        "Authorization": f"Bearer {SERVICE_KEY}",
        "Content-Type": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=10, context=_SSL_CTX) as resp:
            return resp.status
    except urllib.error.HTTPError as e:
        return e.code


def close_book(page):
    page.locator(".bloom-book__back").click()
    wait_until(
        page, lambda: (book_snap(page) or {}).get("open") is False,
        timeout_ms=4000, desc="花谱关闭", interval_ms=45,
    )


def install_g_observer(page):
    page.evaluate("""() => {
      const stage = document.querySelector('.bloom-stage');
      window.__gLog = [];
      if (window.__gObs) window.__gObs.disconnect();
      window.__gObs = new MutationObserver(() => {
        const v = stage.dataset.g || '';
        const log = window.__gLog;
        if (!log.length || log[log.length - 1] !== v) log.push(v);
      });
      window.__gObs.observe(stage, { attributes: true, attributeFilter: ['data-g'] });
    }""")


def g_log(page):
    return page.evaluate("() => (window.__gLog || []).slice()")


def install_entry_observer(page):
    page.evaluate("""() => {
      const art = document.getElementById('bloomEntryArt');
      window.__entryLayerMax = 0;
      if (window.__entryObs) window.__entryObs.disconnect();
      window.__entryObs = new MutationObserver(() => {
        const n = art.querySelectorAll('.bloom-entry__layer').length;
        if (n > window.__entryLayerMax) window.__entryLayerMax = n;
      });
      window.__entryObs.observe(art, { childList: true, subtree: true, attributes: true });
    }""")


def install_fx_observer(page):
    """重置 Canvas FX 池日志（花房特效统一在 bloom-canvas-fx.js 的 FX 池中记录）。"""
    page.evaluate("""() => {
      window.__fxLog = [];
      const fx = window.__bloomCanvasFx;
      if (fx && typeof fx.resetFxLog === 'function') fx.resetFxLog();
    }""")


def reset_fx_log(page):
    install_fx_observer(page)


def fx_log(page):
    """读取 Canvas FX 池日志，映射为旧 DOM 类名形态（bloom-fx--<kind>）以复用断言口径。"""
    return page.evaluate("""() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const log = d && d.fx && Array.isArray(d.fx.log) ? d.fx.log : [];
      return log.map((k) => 'bloom-fx--' + k);
    }""")


def canvas_sig(page, selector):
    """读取 2D Canvas 像素签名：a=alpha>8 的像素数，sum=内容校验和（用于断言真实绘制与逐帧变化）。"""
    return page.evaluate("""(sel) => {
      const c = document.querySelector(sel);
      if (!c) return null;
      try {
        const ctx = c.getContext('2d');
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let a = 0;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] > 8) { a += 1; sum = (sum + d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7 + i) % 1000003; }
        }
        return { w: c.width, h: c.height, a, sum };
      } catch (_e) {
        return { w: c.width, h: c.height, a: -1, sum: 0 };
      }
    }""", selector)


def install_flow_observer(page):
    """记录花房入谱/种子袋演出的状态跃迁（archiveState/seedbagDraw/flycard/bookHit/note/stamp/seedfly）。"""
    page.evaluate("""() => {
      const stage = document.querySelector('.bloom-stage');
      window.__flowLog = [];
      if (!stage) return;
      if (window.__flowObs) window.__flowObs.disconnect();
      const snapFlow = () => {
        const st = document.querySelector('.bloom-stage');
        if (!st) return null;
        const fly = st.querySelector('[data-role="flycard"]');
        const note = st.querySelector('[data-role="archiveNote"]');
        const reveal = st.querySelector('[data-role="seedReveal"]');
        const seedfly = st.querySelector('.bloom-stage__seedflight');
        const book = st.querySelector('.bloom-stage__book');
        const bagBtn = st.querySelector('.bloom-stage__seedbag-btn');
        const visible = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none';
        const bookHit = !!(book && book.classList.contains('bloom-stage__book--hit'));
        return {
          archiveState: st.dataset.archiveState || 'idle',
          seedbagDraw: st.dataset.seedbagDraw || 'idle',
          flycard: !!fly,
          flycardOpacity: fly ? parseFloat(getComputedStyle(fly).opacity) : null,
          bookHit,
          bookHitAnim: bookHit ? getComputedStyle(book).animationName : '',
          noteVisible: visible(note),
          noteAnim: visible(note) ? getComputedStyle(note).animationName : '',
          stamp: !!(note && note.querySelector('[data-role="noteStamp"]')),
          revealVisible: visible(reveal),
          seedfly: !!seedfly,
          seedflyOpacity: seedfly ? parseFloat(getComputedStyle(seedfly).opacity) : null,
          bagShaking: !!(bagBtn && bagBtn.classList.contains('is-shaking')),
          bagOpening: !!(bagBtn && bagBtn.classList.contains('is-opening')),
        };
      };
      let last = '';
      const tick = () => {
        const s = snapFlow();
        if (!s) return;
        const key = JSON.stringify(s);
        if (key === last) return;
        last = key;
        window.__flowLog.push({ t: Math.round(performance.now()), ...s });
      };
      window.__flowObs = new MutationObserver(tick);
      window.__flowObs.observe(stage, {
        attributes: true, subtree: true, childList: true,
        attributeFilter: ['class', 'hidden', 'data-archive-state', 'data-seedbag-draw', 'style', 'data-role'],
      });
      tick();
    }""")


def flow_log(page):
    return page.evaluate("() => (window.__flowLog || []).slice()")


def install_seedfly_sampler(page, max_ms=1800):
    page.evaluate("""(maxMs) => {
      window.__seedflyS = [];
      window.__seedflyRun = true;
      const t0 = performance.now();
      const tick = () => {
        const stage = document.querySelector('.bloom-stage');
        const el = stage && stage.querySelector('.bloom-stage__seedflight');
        const garden = stage && stage.querySelector('.bloom-stage__garden');
        if (el && garden) {
          const r = el.getBoundingClientRect();
          const gr = garden.getBoundingClientRect();
          const cs = getComputedStyle(el);
          window.__seedflyS.push({
            t: Math.round(performance.now() - t0),
            x: r.left + r.width / 2 - gr.left, y: r.top + r.height / 2 - gr.top,
            w: r.width, h: r.height, op: parseFloat(cs.opacity), display: cs.display,
          });
        }
        if (performance.now() - t0 > maxMs) { window.__seedflyRun = false; return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }""", max_ms)


def seedfly_samples(page):
    return page.evaluate("() => (window.__seedflyS || []).slice()")


CRUMB_SAMPLER_JS = r"""(maxMs) => {
  window.__crumbSamples = [];
  window.__crumbRun = true;
  window.__crumbSeen = false;
  const t0 = performance.now();
  const tick = () => {
    const now = performance.now();
    const pw = document.querySelector('#bl-plantWrap');
    const pm = (pw && (pw.getAttribute('transform') || '').match(/-?\d+(?:\.\d+)?/g)) || [];
    const gScale = pm.length >= 3 ? +pm[2] : 0;
    const gs = [...document.querySelectorAll('#bl-crumbs .bl-crumb')];
    const row = { t: Math.round(now - t0), g: gScale, c: [] };
    let any = false;
    for (const el of gs) {
      const d = el.getAttribute('display') || '';
      const tr = el.getAttribute('transform') || '';
      const m = tr.match(/-?\d+(?:\.\d+)?/g) || [];
      const p = el.querySelector('path');
      if (d !== 'none') any = true;
      row.c.push({
        d,
        x: m.length > 0 ? +m[0] : null, y: m.length > 1 ? +m[1] : null,
        rot: m.length > 2 ? +m[2] : null, sc: m.length > 3 ? +m[3] : null,
        op: el.getAttribute('opacity'), pop: p ? p.getAttribute('opacity') : null,
        fill: p ? (p.getAttribute('fill') || '') : '',
      });
    }
    row.any = any;
    if (any) window.__crumbSeen = true;
    window.__crumbSamples.push(row);
    const elapsed = now - t0;
    if (elapsed > maxMs || (window.__crumbSeen && !any && elapsed > 250)) {
      window.__crumbRun = false;
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}"""


def local_today(page):
    return page.evaluate("""() => {
      const d = new Date();
      const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
    }""")


def expected_aria(species, stage):
    return f"你们的花：{SPECIES_META[species][0]} · {STAGE_LABELS[stage]}"


def fill_pct_style_ok(style, n):
    """浏览器会把 0.00% / 100.00% 规范化成 0% / 100%，按数值比较（容差 0.05 个百分点）。"""
    try:
        got = float(str(style).strip().rstrip("%"))
    except (TypeError, ValueError):
        return False
    return abs(got - min(1.0, n / 30) * 100) <= 0.05


def strict_inc(vals, eps=1e-9):
    return all(vals[i + 1] > vals[i] + eps for i in range(len(vals) - 1))


def strict_dec(vals, eps=1e-9):
    return all(vals[i + 1] < vals[i] - eps for i in range(len(vals) - 1))


def spring_duration(times):
    """由 data-g 时间戳序列算弹簧时长：首个变化帧 → 最后变化帧（不含点击到 RPC 返回的延迟）。"""
    if not times or len(times) < 3:
        return None, len(times or [])
    return (times[-1][0] - times[1][0]) / 1000.0, len(times)


# ===== 2026-12-24 花房改版：测试辅助（四时场景 / 照料 / 花礼 / 双端 Realtime）=====

SECOND_USER = os.environ.get("E2E_SECOND_ACCOUNT", "e2e-beta")

# 仅替换 window.Date 的日期替身：无参 new Date() 与 Date.now() 返回固定时间，其余（带参构造 /
# parse / UTC）仍走真实 Date；不影响 setTimeout / rAF / performance.now 等计时（轮播/动画时长照常真实）。
DATE_STUB_JS = r"""
(() => {
  const RealDate = Date;
  let fixedNow = null;
  function FakeDate(...args) {
    if (!new.target) return new RealDate().toString();
    if (args.length === 0 && fixedNow != null) return new RealDate(fixedNow);
    return new RealDate(...args);
  }
  FakeDate.prototype = RealDate.prototype;
  FakeDate.now = () => (fixedNow != null ? fixedNow : RealDate.now());
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  window.Date = FakeDate;
  window.__bloomRealDate = RealDate;
  window.__setFixedNow = (ms) => { fixedNow = Math.round(Number(ms) || 0); };
  window.__clearFixedNow = () => { fixedNow = null; };
})();
"""

SCENE_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const q = (s) => stage.querySelector(s);
  const qa = (s) => [...stage.querySelectorAll(s)];
  const cs = (el, pseudo) => (el ? getComputedStyle(el, pseudo || null) : null);
  const orb = q('.bloom-scene__orb');
  const clouds = q('.bloom-scene__clouds');
  const cloudGroups = qa('.bloom-clouds__g');
  const scene = q('.bloom-scene');
  const sceneKids = scene ? [...scene.children] : [];
  const orbRect = orb ? orb.getBoundingClientRect() : null;
  const sky = q('.bloom-scene__sky');
  const amb = q('.bloom-stage__ambient');
  const starLayer = q('.bloom-star-layer');
  const part = qa('.bloom-particle');
  const eggs = qa('.bloom-egg');
  const ambLayer = q('.bloom-ambient-layer');
  const ambFireflies = qa('.bloom-ambient-firefly');
  const warmthLayer = q('.bloom-warmth-layer');
  const warmths = qa('.bloom-warmth');
  const st = cs(stage);
  const star = q('.bloom-star');
  const firefly = eggs.find((e) => e.classList.contains('bloom-egg--firefly'));
  const bfly = eggs.find((e) => e.classList.contains('bloom-egg--butterfly'));
  const sparrow = eggs.find((e) => e.classList.contains('bloom-egg--sparrow'));
  const branch = q('.bloom-egg-prop--branch');
  const sparrowSnow = sparrow ? sparrow.querySelector('.bloom-sparrow__snow') : null;
  const branchSnow = branch ? branch.querySelector('.bloom-branch__snow') : null;
  const careWrap = q('.bloom-care');
  const ticker = careWrap ? careWrap.querySelector('.bloom-care__ticker') : null;
  const sig = q('.bloom-sig');
  const particlesHost = q('.bloom-particles');
  const pr = particlesHost ? particlesHost.getBoundingClientRect() : null;
  const sr = stage.getBoundingClientRect();
  const pCanvas = q('.bloom-particles-canvas');
  const eggsCanvasEl = q('.bloom-eggs-canvas');
  const sparrowCanvasEl = q('.bloom-sparrow-canvas');
  const fxCanvasEl = q('.bloom-fx-canvas');
  const fx = window.__bloomCanvasFx || null;
  const fxDbg = fx && typeof fx.debug === 'function' ? fx.debug() : null;
  const env = (fxDbg && fxDbg.env) || { total: 0, kinds: {}, depths: {}, w: 0, h: 0, canvas: null, time: '', season: '' };
  const envK = env.kinds || {};
  const envD = env.depths || {};
  const fxFireflies = (fxDbg && fxDbg.fireflies) || [];
  const fxState = (fxDbg && fxDbg.fx) || { active: 0, activeKinds: {}, log: [], lastFeed: null, lastSeedbag: null, items: [] };
  const dprNow = Math.min(2.5, window.devicePixelRatio || 1);
  const canvasInfo = (c) => {
    if (!c) return null;
    const r = c.getBoundingClientRect();
    const s = cs(c);
    return {
      cls: String(c.className || ''),
      parentCls: c.parentElement ? String(c.parentElement.className || '') : '',
      z: s.zIndex, display: s.display, pos: s.position, pe: s.pointerEvents,
      aria: c.getAttribute('aria-hidden') || '',
      w: c.width, h: c.height,
      cssW: Math.round(r.width), cssH: Math.round(r.height),
      stageW: Math.round(sr.width), stageH: Math.round(sr.height),
      dpr: env.canvas ? env.canvas.dpr : dprNow,
    };
  };
  const vis = (el) => {
    if (!el) return false;
    const s = cs(el);
    if (el.hidden || s.display === 'none' || s.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  return {
    time: stage.dataset.time || '',
    season: stage.dataset.season || '',
    motion: stage.classList.contains('bloom-stage--motion'),
    stable: document.documentElement.classList.contains('e2e-stable'),
    vars: {
      skyTop: st.getPropertyValue('--sky-top').trim(),
      skyMid: st.getPropertyValue('--sky-mid').trim(),
      orbSize: st.getPropertyValue('--orb-size').trim(),
      orbX: st.getPropertyValue('--orb-x').trim(),
      orbY: st.getPropertyValue('--orb-y').trim(),
      wash: st.getPropertyValue('--season-wash').trim(),
    },
    skyBg: sky ? cs(sky).backgroundImage : '',
    orb: orb ? {
      w: cs(orb).width, h: cs(orb).height,
      boxShadow: cs(orb).boxShadow,
      mask: cs(orb).maskImage || cs(orb).webkitMaskImage || '',
      webkitMask: cs(orb).webkitMaskImage || '',
      filter: cs(orb).filter,
      bg: cs(orb).backgroundImage,
    } : null,
    orbGeo: orb && orbRect ? {
      cx: sr.width ? ((orbRect.left + orbRect.width / 2 - sr.left) / sr.width) * 100 : 0,
      cy: sr.height ? ((orbRect.top + orbRect.height / 2 - sr.top) / sr.height) * 100 : 0,
      transDur: cs(orb).transitionDuration,
      transProp: cs(orb).transitionProperty,
    } : null,
    clouds: {
      exists: !!clouds,
      groups: cloudGroups.length,
      dawn: cloudGroups[0] ? cs(cloudGroups[0]).opacity : '',
      day: cloudGroups[1] ? cs(cloudGroups[1]).opacity : '',
      dusk: cloudGroups[2] ? cs(cloudGroups[2]).opacity : '',
      paths: clouds ? clouds.querySelectorAll('path').length : 0,
      transDur: cloudGroups[0] ? cs(cloudGroups[0]).transitionDuration : '',
      order: sceneKids.map((el) => String(el.className || '').split(' ')[0]),
    },
    ambientFilter: amb ? cs(amb).filter : null,
    ambientCount: qa('.bloom-stage__ambient').length,
    canvasLayers: {
      particles: canvasInfo(pCanvas),
      eggs: canvasInfo(eggsCanvasEl),
      sparrow: canvasInfo(sparrowCanvasEl),
      fx: canvasInfo(fxCanvasEl),
    },
    particles: {
      total: env.total || 0,
      petal: envK.petal || 0,
      leaf: envK.leaf || 0,
      snow: envK.snow || 0,
      dust: envK.dust || 0,
      gold: envK.gold || 0,
      far: envD.far || 0,
      near: envD.near || 0,
      envTime: env.time || '',
      envSeason: env.season || '',
      envW: Math.round(env.w || 0),
      envH: Math.round(env.h || 0),
      domCount: part.length,
      canvas: !!pCanvas,
      canvasDisplay: pCanvas ? cs(pCanvas).display : '',
      canvasW: pCanvas ? pCanvas.width : 0,
      canvasH: pCanvas ? pCanvas.height : 0,
      canvasCssW: pCanvas ? Math.round(pCanvas.getBoundingClientRect().width) : 0,
      canvasCssH: pCanvas ? Math.round(pCanvas.getBoundingClientRect().height) : 0,
      canvasAria: pCanvas ? (pCanvas.getAttribute('aria-hidden') || '') : '',
      canvasPe: pCanvas ? cs(pCanvas).pointerEvents : '',
      canvasPos: pCanvas ? cs(pCanvas).position : '',
      dpr: env.canvas ? env.canvas.dpr : dprNow,
      hostRatio: pr && sr.height ? pr.height / sr.height : 0,
      html: particlesHost ? particlesHost.innerHTML.slice(0, 200) : '',
    },
    eggs: {
      total: eggs.length,
      leaving: eggs.filter((e) => e.classList.contains('is-leaving')).length,
      butterfly: eggs.filter((e) => e.classList.contains('bloom-egg--butterfly')).length,
      firefly: eggs.filter((e) => e.classList.contains('bloom-egg--firefly')).length,
      fireflyVisible: eggs.filter((e) => e.classList.contains('bloom-egg--firefly') && vis(e)).length,
      fireflyAnim: firefly ? {
        anim: cs(firefly).animationName,
        dur: cs(firefly).animationDuration,
        pe: cs(firefly).pointerEvents,
        cls: [...firefly.classList],
        spot: firefly.dataset.spot || '',
        transform: firefly.style.transform || '',
        fxX: firefly.style.getPropertyValue('--fx-x'),
        fxY: firefly.style.getPropertyValue('--fx-y'),
        dotAnim: cs(firefly.querySelector('.bloom-egg__dot')).animationName,
        dotDur: cs(firefly.querySelector('.bloom-egg__dot')).animationDuration,
        dotDelay: cs(firefly.querySelector('.bloom-egg__dot')).animationDelay,
        glowDur: firefly.style.getPropertyValue('--glow-dur'),
        glowDelay: firefly.style.getPropertyValue('--glow-delay'),
        dotOpacity: cs(firefly.querySelector('.bloom-egg__dot')).opacity,
      } : null,
      butterflyAnim: bfly ? {
        innerVis: cs(bfly.querySelector('.bloom-egg__inner')).visibility,
        innerAnim: cs(bfly.querySelector('.bloom-egg__inner')).animationName,
        innerDur: cs(bfly.querySelector('.bloom-egg__inner')).animationDuration,
        wingsAnim: cs(bfly.querySelector('.bloom-bfly__wings')).animationName,
        wingsDur: cs(bfly.querySelector('.bloom-bfly__wings')).animationDuration,
        bflyAnim: cs(bfly).animationName,
        bflyDur: cs(bfly).animationDuration,
        pe: cs(bfly).pointerEvents,
        aria: bfly.getAttribute('aria-label') || '',
        rect: (() => { const r = bfly.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })(),
      } : null,
      sparrow: eggs.filter((e) => e.classList.contains('bloom-egg--sparrow')).length,
      branch: qa('.bloom-egg-prop--branch').length,
      sparrowCanvas: qa('.bloom-sparrow-canvas').length,
      sparrowFxActive: !!window.__bloomSparrowFx,
      sparrowAnim: sparrow ? {
        innerVis: cs(sparrow.querySelector('.bloom-egg__inner')).visibility,
        innerAnim: cs(sparrow.querySelector('.bloom-egg__inner')).animationName,
        innerDur: cs(sparrow.querySelector('.bloom-egg__inner')).animationDuration,
        tailAnim: cs(sparrow.querySelector('.bloom-sparrow__tail')).animationName,
        tailDur: cs(sparrow.querySelector('.bloom-sparrow__tail')).animationDuration,
        eyeAnim: cs(sparrow.querySelector('.bloom-sparrow__eye')).animationName,
        eyeDur: cs(sparrow.querySelector('.bloom-sparrow__eye')).animationDuration,
        wingsOpacity: cs(sparrow.querySelector('.bloom-sparrow__wings')).opacity,
        snowAnim: sparrowSnow ? cs(sparrowSnow).animationName : '',
        snowDur: sparrowSnow ? cs(sparrowSnow).animationDuration : '',
        snowOpacity: sparrowSnow ? cs(sparrowSnow).opacity : '',
        snowPaths: sparrow.querySelectorAll('.bloom-sparrow__snow path').length,
        pe: cs(sparrow).pointerEvents,
        aria: sparrow.getAttribute('aria-label') || '',
        gone: sparrow.classList.contains('is-gone'),
        fly: sparrow.classList.contains('is-fly'),
        canvasFly: sparrow.classList.contains('is-canvas-fly'),
        leaving: sparrow.classList.contains('is-leaving'),
        rect: (() => { const r = sparrow.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })(),
        branchShakeAnim: branch ? cs(branch).animationName : '',
        branchShakeDur: branch ? cs(branch).animationDuration : '',
        branchPe: branch ? cs(branch).pointerEvents : '',
        branchSnowAnim: branchSnow ? cs(branchSnow).animationName : '',
        branchSnowDur: branchSnow ? cs(branchSnow).animationDuration : '',
        branchSnowOpacity: branchSnow ? cs(branchSnow).opacity : '',
        branchSnowPaths: branch ? branch.querySelectorAll('.bloom-branch__snow path').length : 0,
      } : null,
    },
    fx: {
      motion: fxDbg ? fxDbg.motion : null,
      bfly: fxDbg ? fxDbg.bfly : null,
      sparrow: fxDbg ? fxDbg.sparrow : null,
      fireflies: fxFireflies,
      active: fxState.active || 0,
      activeKinds: fxState.activeKinds || {},
      log: fxState.log || [],
      lastFeed: fxState.lastFeed || null,
      lastSeedbag: fxState.lastSeedbag || null,
      items: fxState.items || [],
    },
    ambient: {
      layer: !!ambLayer,
      layerZ: ambLayer ? cs(ambLayer).zIndex : '',
      layerPe: ambLayer ? cs(ambLayer).pointerEvents : '',
      count: ambFireflies.length,
      anim: ambFireflies[0] ? cs(ambFireflies[0]).animationName : '',
      dur: ambFireflies[0] ? cs(ambFireflies[0]).animationDuration : '',
      dotAnim: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).animationName : '',
      dotDur: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).animationDuration : '',
      dotDelay: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).animationDelay : '',
      dotOpacity: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).opacity : '',
      dotAnims: ambFireflies.map((e) => (e.firstElementChild ? cs(e.firstElementChild).animationName : '')),
      dotDurs: ambFireflies.map((e) => (e.firstElementChild ? cs(e.firstElementChild).animationDuration : '')),
      dotDelays: ambFireflies.map((e) => (e.firstElementChild ? cs(e.firstElementChild).animationDelay : '')),
      glowVarsDur: ambFireflies.map((e) => e.style.getPropertyValue('--glow-dur')),
      glowVarsDelay: ambFireflies.map((e) => e.style.getPropertyValue('--glow-delay')),
      transforms: ambFireflies.map((e) => e.style.transform || ''),
      spots: ambFireflies.map((e) => e.dataset.spot || ''),
    },
    warmth: {
      layer: !!warmthLayer,
      layerZ: warmthLayer ? cs(warmthLayer).zIndex : '',
      layerPe: warmthLayer ? cs(warmthLayer).pointerEvents : '',
      count: warmths.length,
      kind: warmths[0] ? (warmths[0].dataset.warmth || '') : '',
      aria: warmths[0] ? (warmths[0].getAttribute('aria-label') || '') : '',
      pop: warmths[0] ? warmths[0].classList.contains('is-pop') : false,
      pe: warmths[0] ? cs(warmths[0]).pointerEvents : '',
      svgAnim: warmths[0] && warmths[0].querySelector('svg') ? cs(warmths[0].querySelector('svg')).animationName : '',
      glowAnim: warmths[0] && warmths[0].querySelector('.bloom-warmth__glow') ? cs(warmths[0].querySelector('.bloom-warmth__glow')).animationName : '',
      rect: warmths[0] ? (() => { const r = warmths[0].getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; })() : null,
    },
    starLayer: starLayer ? {
      opacity: cs(starLayer).opacity,
      transProp: cs(starLayer).transitionProperty,
      transDur: cs(starLayer).transitionDuration,
    } : null,
    stars: qa('.bloom-star').length,
    star: star ? {
      pe: cs(star).pointerEvents,
      anim: cs(star, '::before').animationName,
      dur: cs(star, '::before').animationDuration,
      opacity: cs(star, '::before').opacity,
    } : null,
    floats: qa('.bloom-float').length,
    care: careWrap ? {
      text: ticker ? ticker.textContent : '',
      height: cs(careWrap).height,
      switching: careWrap.classList.contains('is-switching'),
      dots: careWrap.querySelectorAll('.bloom-care__dot').length,
      childCount: careWrap.children.length,
      tickerChildCount: ticker ? ticker.children.length : 0,
      transProp: ticker ? cs(ticker).transitionProperty : '',
      transDur: ticker ? cs(ticker).transitionDuration : '',
    } : null,
    sig: sig ? {
      show: sig.classList.contains('is-show'),
      text: (q('[data-role="sigText"]') || {}).textContent || '',
      anim: cs(sig).animationName,
      dur: cs(sig).animationDuration,
      opacity: cs(sig).opacity,
      padding: cs(sig).padding,
      dots: sig.querySelectorAll('.bloom-sig__dot, [data-role="sigDot"]').length,
      rect: (() => { const r = sig.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; })(),
    } : null,
    colorDots: qa('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length,
  };
}"""

TEST_PANEL_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const q = (s) => stage.querySelector(s);
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
  };
  const overlap = (a, b) => {
    if (!a || !b) return false;
    return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
  };
  const toggle = q('[data-role="testSceneToggle"]');
  const panel = q('[data-role="testPanel"]');
  const closeBtn = q('.bloom-stage__close');
  const resetBtn = q('.bloom-stage__testreset');
  const noteEl = q('.bloom-testctl__note');
  const chips = [...stage.querySelectorAll('[data-test-kind]')].map((c) => ({
    kind: c.dataset.testKind, val: c.dataset.testVal, label: c.textContent,
    pressed: c.getAttribute('aria-pressed'), disabled: c.disabled,
  }));
  const toggleRect = rect(toggle);
  const resetRect = (resetBtn && !resetBtn.hidden) ? rect(resetBtn) : null;
  const panelRect = rect(panel);
  const stageRect = rect(stage);
  const tcs = toggle ? getComputedStyle(toggle) : null;
  const pcs = panel ? getComputedStyle(panel) : null;
  const panelVisible = !!panel && panel.hidden === false && pcs.display !== 'none'
    && panelRect.w > 0 && panelRect.h > 0;
  return {
    hasToggle: !!toggle, hasPanel: !!panel,
    toggleCount: document.querySelectorAll('[data-role="testSceneToggle"]').length,
    panelCount: document.querySelectorAll('[data-role="testPanel"]').length,
    toggleVisible: !!toggle && toggle.offsetParent !== null && toggleRect.w > 0 && toggleRect.h > 0,
    toggleText: toggle ? toggle.textContent : '',
    toggleAria: toggle ? toggle.getAttribute('aria-label') : '',
    expanded: toggle ? toggle.getAttribute('aria-expanded') : '',
    toggleRect, closeRect: rect(closeBtn), resetRect, panelRect, stageRect,
    toggleOverlapClose: toggle ? overlap(toggleRect, rect(closeBtn)) : null,
    toggleOverlapReset: toggle && resetRect ? overlap(toggleRect, resetRect) : null,
    panelOverlapToggle: panel && toggle ? overlap(panelRect, toggleRect) : null,
    panelHidden: panel ? panel.hidden : null,
    panelDisplay: pcs ? pcs.display : '',
    panelVisible,
    panelZ: pcs ? pcs.zIndex : '',
    toggleZ: tcs ? tcs.zIndex : '',
    togglePos: tcs ? tcs.position : '',
    chips, note: noteEl ? noteEl.textContent : '',
    testResetVisible: !!resetBtn && !resetBtn.hidden && rect(resetBtn).w > 0,
  };
}"""

GIFT_SHEET_JS = r"""() => {
  const el = document.querySelector('.bloom-sheet');
  if (!el) return null;
  const q = (s) => el.querySelector(s);
  const card = q('.bloom-sheet__card');
  const notice = q('[data-role="sheetNotice"]');
  const send = q('[data-role="sheetSend"]');
  const art = q('[data-role="sheetArt"]');
  const cs = (n) => getComputedStyle(n);
  const r = card ? card.getBoundingClientRect() : null;
  return {
    exists: true,
    hidden: el.hidden,
    show: el.classList.contains('bloom-sheet--show'),
    motion: el.classList.contains('bloom-motion'),
    aria: el.getAttribute('aria-label') || '',
    title: (q('.bloom-sheet__title') || {}).textContent || '',
    name: (q('[data-role="sheetName"]') || {}).textContent || '',
    lang: (q('[data-role="sheetLang"]') || {}).textContent || '',
    quota: (q('[data-role="sheetQuota"]') || {}).textContent || '',
    noticeHidden: notice ? notice.hidden : null,
    notice: notice ? notice.textContent : '',
    sendDisabled: send ? send.disabled : null,
    cancelText: (q('[data-act="sheet-cancel"]') || {}).textContent || '',
    sendText: send ? send.textContent : '',
    artSvgCount: art ? art.querySelectorAll('svg').length : 0,
    transitionDur: cs(el).transitionDuration,
    cardTransitionDur: card ? cs(card).transitionDuration : '',
    cardTransform: card ? cs(card).transform : '',
    within: !!r && r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
  };
}"""

GIFT_REVEAL_JS = r"""() => {
  const el = document.querySelector('.bloom-gift');
  if (!el) return null;
  const q = (s) => el.querySelector(s);
  const card = q('[data-role="giftCard"]');
  const art = q('[data-role="giftArt"]');
  const btn = q('[data-act="gift-accept"]');
  const again = q('[data-act="gift-again"]');
  const cs = (n) => getComputedStyle(n);
  const r = card ? card.getBoundingClientRect() : null;
  return {
    exists: true,
    hidden: el.hidden,
    show: el.classList.contains('bloom-gift--show'),
    motion: el.classList.contains('bloom-motion'),
    aria: el.getAttribute('aria-label') || '',
    bowExists: !!q('.bloom-gift__bow'),
    eyebrow: (q('.bloom-gift__eyebrow') || {}).innerText || '',
    eyebrowName: (q('.bloom-gift__eyebrow b') || {}).textContent || '',
    name: (q('.bloom-gift__name') || {}).textContent || '',
    lang: (q('.bloom-gift__lang') || {}).textContent || '',
    date: (q('.bloom-gift__date') || {}).textContent || '',
    acceptText: btn ? btn.textContent : '',
    againText: again ? again.textContent : '',
    artSvgCount: art ? art.querySelectorAll('svg').length : 0,
    transitionDur: cs(el).transitionDuration,
    cardTransitionDur: card ? cs(card).transitionDuration : '',
    cardTransform: card ? cs(card).transform : '',
    within: !!r && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1,
  };
}"""

BELL_JS = r"""() => {
  const bell = document.getElementById('noteBell');
  if (!bell) return null;
  const heart = bell.querySelector('.note-bell__heart-shape');
  const flower = bell.querySelector('.note-bell__flower-shape');
  const modal = document.getElementById('noteModal');
  return {
    hidden: bell.hidden,
    kind: bell.dataset.kind || '',
    aria: bell.getAttribute('aria-label') || '',
    title: bell.getAttribute('title') || '',
    glow: bell.classList.contains('note-bell--glow'),
    heartDisplay: heart ? getComputedStyle(heart).display : '',
    flowerDisplay: flower ? getComputedStyle(flower).display : '',
    hasHeartShape: !!heart,
    hasFlowerShape: !!flower,
    modalHidden: modal ? modal.hidden : null,
  };
}"""

HEART_JS = r"""() => {
  const h = document.getElementById('anniHeart');
  if (!h) return null;
  const cs = getComputedStyle(h);
  const d = window.__bloomHeartFlight || null;
  return {
    cls: [...h.classList],
    receive: h.classList.contains('topbar__heart--receive'),
    motion: h.classList.contains('heart-motion'),
    flat: h.classList.contains('heart-flat'),
    anim: cs.animationName,
    dur: cs.animationDuration,
    canvases: document.querySelectorAll('.bloom-heart-canvas').length,
    debug: d ? {
      layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
      kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
      lastStart: d.lastStart || null, lastEnd: d.lastEnd || null, lastArc: d.lastArc || null,
      arrived: d.arrived || 0, reducedSkips: d.reducedSkips || 0,
    } : null,
  };
}"""

FLYER_JS = r"""() => {
  const d = window.__bloomHeartFlight || null;
  const canvas = document.querySelector('.bloom-heart-canvas');
  const cs = (el) => getComputedStyle(el);
  const debug = d ? {
    layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
    kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
    lastStart: d.lastStart || null, lastEnd: d.lastEnd || null, lastArc: d.lastArc || null,
    arrived: d.arrived || 0, reducedSkips: d.reducedSkips || 0,
  } : null;
  const flyers = document.querySelectorAll('.bloom-flyer').length;
  const petals = document.querySelectorAll('.bloom-fly-petal').length;
  const heartPetals = document.querySelectorAll('.bloom-heart-petal').length;
  const heartCanvasCount = document.querySelectorAll('.bloom-heart-canvas').length;
  if (!canvas) return { debug, canvas: null, flyers, petals, heartPetals, heartCanvasCount, painted: 0 };
  const r = canvas.getBoundingClientRect();
  const s = cs(canvas);
  let painted = -1;
  try {
    const ctx = canvas.getContext('2d');
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    painted = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 8) painted += 1;
  } catch (_e) { painted = -1; }
  return {
    debug,
    canvas: {
      parentIsBody: canvas.parentElement === document.body,
      cls: [...canvas.classList],
      pos: s.position, z: s.zIndex, pe: s.pointerEvents, display: s.display,
      margin: s.margin,
      inset: [s.top, s.right, s.bottom, s.left].join('/'),
      w: canvas.width, h: canvas.height,
      cssW: Math.round(r.width), cssH: Math.round(r.height),
      vw: window.innerWidth, vh: window.innerHeight,
      dpr: Math.min(2.5, window.devicePixelRatio || 1),
      aria: canvas.getAttribute('aria-hidden') || '',
    },
    painted,
    flyers, petals, heartPetals, heartCanvasCount,
  };
}"""

ARRIVAL_JS = r"""() => {
  const h = document.getElementById('anniHeart');
  const hcs = h ? getComputedStyle(h) : null;
  const d = window.__bloomHeartFlight || null;
  const canvas = document.querySelector('.bloom-heart-canvas');
  let painted = 0;
  if (canvas) {
    try {
      const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 8) painted += 1;
    } catch (_e) { painted = 0; }
  }
  return {
    heart: h ? {
      cls: [...h.classList],
      receive: h.classList.contains('topbar__heart--receive'),
      motion: h.classList.contains('heart-motion'),
      anim: hcs.animationName,
      dur: hcs.animationDuration,
    } : null,
    debug: d ? {
      layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
      kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
      arrived: d.arrived || 0, lastArc: d.lastArc || null,
    } : null,
    canvasCount: document.querySelectorAll('.bloom-heart-canvas').length,
    flyers: document.querySelectorAll('.bloom-flyer, .bloom-fly-petal, .bloom-heart-petal').length,
    sparksPainted: painted,
  };
}"""


def wait_js(page, expr, arg=None, timeout_ms=6000, desc="DOM 条件", polling=45):
    """等待页面内条件成立；超时打印而非抛出（交给断言给出证据）。"""
    try:
        page.wait_for_function(expr, arg=arg, timeout=timeout_ms, polling=polling)
        return True
    except PlaywrightTimeoutError:
        print(f"    [等待超时] {desc}（{timeout_ms}ms）", flush=True)
        return False


def shanghai_day_keys():
    """Asia/Shanghai 自然日：今天 / 昨天 / 前天（与 RPC 的 day_key 口径一致）。"""
    now_sh = datetime.now(timezone(timedelta(hours=8)))
    today = now_sh.date()
    return today.isoformat(), (today - timedelta(days=1)).isoformat(), (today - timedelta(days=2)).isoformat()


def set_scene_time(page, y, m, d, h):
    """设置日期替身并派发 visibilitychange → applyScene 立即按新四时重建粒子/彩蛋；等补拉完成。"""
    n = rpc_count(page, "bloom_get_state")
    page.evaluate(
        """({ y, m, d, h }) => {
          window.__setFixedNow(new Date(y, m - 1, d, h, 0, 0).getTime());
          document.dispatchEvent(new Event('visibilitychange'));
        }""",
        {"y": y, "m": m, "d": d, "h": h},
    )
    return wait_rpc(page, "bloom_get_state", n, timeout_ms=8000)


def clear_scene_time(page):
    n = rpc_count(page, "bloom_get_state")
    page.evaluate("""() => {
      if (window.__clearFixedNow) window.__clearFixedNow();
      document.dispatchEvent(new Event('visibilitychange'));
    }""")
    return wait_rpc(page, "bloom_get_state", n, timeout_ms=8000)


def click_test_chip(page, kind, val):
    """点击测试面板的 chip（真实鼠标事件；顶栏/面板静态元素可直接 click）。"""
    page.locator(
        f'[data-role="testPanel"] [data-test-kind="{kind}"][data-test-val="{val}"]'
    ).click(timeout=5000)


def channel_topics(page):
    return page.evaluate("""async () => {
      const { supabase } = await import('/js/supabase.js');
      if (typeof supabase.getChannels !== 'function') return null;
      return supabase.getChannels().map((c) => c.topic || '');
    }""")


def toast_showing(page):
    return page.evaluate("""() => {
      const t = document.getElementById('toast');
      return !!(t && t.classList.contains('toast--show'));
    }""")


# ===== 开始 =====
with sync_playwright() as p:
    cleanup_test_data()
    browser = p.chromium.launch(headless=True)
    ctx, page = new_test_context(browser)
    book_open_count = {"n": 0}

    print("== 1. 登录入账（+1 水滴，幂等）+ 初始状态 ==", flush=True)
    check("登录成功进入主页", login(page, BASE, TEST_USER, TEST_PASSWORD), page.url)
    check(
        "测试环境稳定模式生效（html.e2e-stable）且默认走降级通道（__e2e_fx_off=1）",
        page.evaluate("() => document.documentElement.classList.contains('e2e-stable')")
        and page.evaluate("() => localStorage.getItem('__e2e_fx_off')") == "1",
    )
    wait_rpc(page, "bloom_daily_login", 0)
    check("首次登录弹出「今日登录 · 水滴 +1」轻提示", wait_hint(page, "今日登录 · 水滴 +1"), str(hints(page)))
    page.wait_for_selector("#bloomEntry:not([hidden])", timeout=8000)
    init_snap = bloom_snapshot(page)
    check(
        "初始快照：水 1 / 肥 0 / 玫瑰 0 养分 / 花谱仅玫瑰待盛开 / lockedCount=29 / 无 newUnlock、无 book_seen_at",
        init_snap["wallet"] == {"water": 1, "fertilizer": 0}
        and state_core(init_snap) == {"phase": "planted", "species": "rose", "nutrients": 0, "overflow": 0, "fed": False}
        and len(init_snap["book"]) == 1
        and init_snap["book"][0]["species"] == "rose"
        and init_snap["book"][0]["status"] == "waiting"
        and init_snap["lockedCount"] == 29
        and "newUnlock" not in init_snap
        and "book_seen_at" not in init_snap["wallet"],
        str(init_snap),
    )
    init_hint = bloom_hint_record(page)
    check(
        "首次进入本机引导基线：按当前用户建记录 init=true，当前无已盛开→entry/card 为空",
        init_hint is not None and init_hint["count"] == 1 and init_hint["rec"]["init"] is True
        and init_hint["rec"]["entry"] == [] and init_hint["rec"]["card"] == [],
        str(init_hint),
    )
    login_ledger = get_ledger("login")
    check(
        "登录入账落账本：本账号当日 1 条 login 记录，钱包 water=1",
        len(login_ledger) == 1 and get_wallet()["water"] == 1,
        f"ledger={len(login_ledger)} wallet={get_wallet()}",
    )
    init_entry = entry_snap(page)
    check(
        "顶栏迷你图标初始为玫瑰种子形态（46×46，不挂 sway）",
        init_entry["hidden"] is False and init_entry["species"] == "rose"
        and init_entry["stage"] == "seed" and init_entry["aria"] == expected_aria("rose", "seed")
        and init_entry["forms"] == ["seed"] and init_entry["viewBoxes"] == ["0 0 46 46"]
        and init_entry["sway"] is False and init_entry["layers"] == 0,
        str(init_entry),
    )

    print("== 2. 顶栏布局：390 / 360 宽（信封可见；更新箭头验 DOM 顺序与隐藏态；花/图鉴/头像全显示）==", flush=True)
    orig_bell = page.evaluate("() => document.getElementById('noteBell').hidden")
    for width in (390, 360):
        page.set_viewport_size({"width": width, "height": 844})
        page.wait_for_timeout(120)
        data = page.evaluate(LAYOUT_JS)
        rects = data["rects"]
        order = data["domOrder"]
        check(f"{width}px 顶栏 DOM 顺序为 信封→更新箭头→花→图鉴→头像", order == ["noteBell", "apkUpdateEntry", "bloomEntry", "stickerEntry", "me"], str(order))
        check(
            f"{width}px 更新箭头保持隐藏（不占窄屏宽度）",
            rects["apkUpdateEntry"]["hidden"] is True and rects["apkUpdateEntry"]["width"] == 0,
            str(rects["apkUpdateEntry"]),
        )
        vis_ids = [k for k in rects if rects[k]["width"] > 0]
        sorted_ids = sorted(vis_ids, key=lambda k: rects[k]["left"])
        check(
            f"{width}px 可见图标从左到右为 信封→花→图鉴→头像",
            sorted_ids == ["noteBell", "bloomEntry", "stickerEntry", "me"], str(sorted_ids),
        )
        gaps = [rects[b]["left"] - rects[a]["right"] for a, b in zip(sorted_ids, sorted_ids[1:])]
        disjoint = all(gap >= -0.01 for gap in gaps)
        in_view = all(rects[k]["left"] >= -0.5 and rects[k]["right"] <= width + 0.5 for k in sorted_ids)
        detail = (
            f"gaps={[round(g, 1) for g in gaps]} scrollW={data['scrollWidth']}/{data['innerWidth']} "
            f"hit={data['hitId']} rects=" + ",".join(f"{k}:{rects[k]['left']:.0f}-{rects[k]['right']:.0f}" for k in sorted_ids)
        )
        check(f"{width}px 可见图标矩形互不相交", disjoint, detail)
        check(f"{width}px 顶栏无横向溢出且图标都在视口内", in_view and data["scrollWidth"] <= data["innerWidth"], detail)
        check(f"{width}px elementFromPoint 点信封中心命中 #noteBell", data["hitBell"], detail)
        b = rects["bloomEntry"]
        check(f"{width}px 花入口尺寸保持 36×36", abs(b["width"] - 36) <= 0.5 and abs(b["height"] - 36) <= 0.5, f"{b['width']}x{b['height']}")
    page.evaluate(
        "(v) => { document.getElementById('noteBell').hidden = v.bell; }",
        {"bell": orig_bell},
    )
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(100)
    check("顶栏入口可点击", entry_snap(page)["clickable"] is True)

    print("== 3. 花房极简 + 打开不自动播放 + 降级通道静止 ==", flush=True)
    st = open_stage(page)
    ev = st["evCounts"]
    check(
        "花房无「第几天」/eyebrow/阶段节点/演示控件，无「生长演示」「正式版隐藏」文案",
        ev["day"] == 0 and ev["eyebrow"] == 0 and ev["path"] == 0 and ev["demo"] == 0
        and "生长演示" not in st["text"] and "生 长 演 示" not in st["text"]
        and "正式版隐藏" not in st["text"] and "正 式 版 隐 藏" not in st["text"]
        and not re.search(r"第\s*\d+\s*天", st["text"]),
        str(ev) + " text=" + st["text"][:120],
    )
    check(
        "花房只保留：左上纯图标花谱按钮（44×44/aria=花谱/对比度色）、右上关闭、测试重置、植物、资源栏、花名、进度条、阶段文案",
        st["bookBtnVisible"] and st["closeVisible"] and st["plantAria"] == "一株正在生长的玫瑰"
        and st["testResetVisible"] is True and st["testResetText"] == "测试重置"
        and st["name"] == "玫瑰" and st["copy"] == STAGE_COPY[0]
        and st["water"] == "1" and st["fertilizer"] == "0"
        and st["waterDisabled"] is False and st["fertDisabled"] is True
        and st["fertAriaDisabled"] == "true"
        and st["overflowHidden"] is True
        and st["seedbagVisible"] is False and st["doneActionVisible"] is False
        and st["seedbagBtnVisible"] is False and st["bagMetaExists"] is False and st["bagMetaVisible"] is False
        and st["archiveActionVisible"] is False and st["archiveActionHidden"] is True
        and st["archiveActionText"] == "收进花谱" and st["archiveActionInInfo"] is True
        and st["archiveNoteVisible"] is False and st["archiveNoteStampExists"] is False
        and st["seedRevealVisible"] is False
        and st["archiveState"] == "idle" and st["seedbagState"] == "idle"
        and st["bookTipVisible"] is False and st["bookLit"] is False and st["bookDotExists"] is False
        and st["doneActionHidden"] is True
        and st["g"] == "0.000" and st["evCounts"]["svg"] == 1
        and st["motion"] is False
        and page.locator(".bloom-stage__bloomhint").count() == 0
        and page.locator(".bloom-stage__archive").count() == 0
        and page.locator(".bloom-archive__btn").count() == 0
        and page.locator(".bloom-stage__chooser").count() == 0
        and page.locator('[data-role="bookDot"]').count() == 0,
        str(st),
    )
    book_style = page.evaluate("""() => {
      const b = document.querySelector('.bloom-stage__book');
      if (!b) return null;
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      return {
        w: r.width, h: r.height, aria: b.getAttribute('aria-label') || '',
        color: cs.color, text: (b.innerText || '').trim(),
        lit: b.classList.contains('bloom-stage__book--lit'),
        svgCount: b.querySelectorAll('svg').length,
      };
    }""")
    check(
        "花谱入口纯图标：无文字/胶囊、热区 44×44、aria-label=花谱、默认对比度 #8a7f82、未点亮（无 --lit）",
        book_style is not None and book_style["w"] >= 44 and book_style["h"] >= 44
        and book_style["aria"] == "花谱" and book_style["text"] == ""
        and book_style["svgCount"] == 1 and book_style["lit"] is False
        and book_style["color"] in ("rgb(138, 127, 130)", "rgb(138,127,130)"),
        str(book_style),
    )
    check(
        "花房初始进度：progressbar「养分 0 / 30」可见、aria-valuenow=0 / max=30、填充 0%",
        st["progressHidden"] is False and st["progressRole"] == "progressbar"
        and st["progressNow"] == "0" and st["progressMax"] == "30"
        and st["progressLabel"] == "养分 0 / 30"
        and fill_pct_style_ok(st["progressFillStyleWidth"], 0)
        and st["progressFillRatio"] is not None and abs(st["progressFillRatio"]) <= 0.02,
        str({k: st[k] for k in ("progressHidden", "progressRole", "progressNow", "progressMax", "progressLabel", "progressFillRatio", "progressFillStyleWidth")}),
    )
    page.wait_for_timeout(1200)
    st2 = stage_snap(page)
    check(
        "打开花房不自动播放（1.2s 后 g 仍为 0.000、仍在 planted、无特效元素残留）",
        st2["g"] == "0.000" and st2["phase"] == "planted"
        and page.evaluate("""() => {
          const fx = window.__bloomCanvasFx;
          const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
          return !d || (d.fx.active === 0 && d.fx.log.length === 0);
        }"""),
        str(st2),
    )
    css_deg = page.evaluate("""() => {
      const gcs = (sel, prop) => {
        const el = document.querySelector(sel);
        return el ? getComputedStyle(el)[prop] : 'missing';
      };
      return {
        entryAnim: gcs('.bloom-entry', 'animationName'),
        hintAnim: gcs('.bloom-hint', 'animationName'),
        hintTransition: gcs('.bloom-hint', 'transitionProperty'),
        seedBagAnim: gcs('.bloom-seedbag__bag', 'animationName'),
        seedBagMouthAnim: gcs('.bloom-seedbag__mouth', 'animationName'),
        noteAnim: gcs('.bloom-stage__note', 'animationName'),
        revealAnim: gcs('.bloom-stage__reveal', 'animationName'),
        bookAnim: gcs('.bloom-stage__book', 'animationName'),
        archiveBtnTransition: gcs('.bloom-stage__archivebtn', 'transitionProperty'),
        stageTransition: gcs('.bloom-stage', 'transitionProperty'),
        copySpanTransition: gcs('.bloom-stage__copy span', 'transitionProperty'),
        progressFillTransition: gcs('.bloom-stage__progress-fill', 'transitionProperty'),
        viewTransition: gcs('.bloom-view', 'transitionProperty'),
        viewCardTransition: gcs('.bloom-view__card', 'transitionProperty'),
      };
    }""")
    check(
        "e2e-stable + 降级（__e2e_fx_off=1）下花房无动画/过渡（entry/hint/种子袋/花笺/书本 动画 none，stage/copy/进度条/赏花弹层过渡 none，motion 类不存在）",
        css_deg["entryAnim"] in ("none", "missing") and css_deg["hintAnim"] == "none"
        and css_deg["hintTransition"] == "none"
        and all(css_deg[k] == "none" for k in ("seedBagAnim", "seedBagMouthAnim", "noteAnim", "revealAnim", "bookAnim"))
        and css_deg["archiveBtnTransition"] == "none" and css_deg["stageTransition"] == "none"
        and css_deg["copySpanTransition"] == "none" and css_deg["progressFillTransition"] == "none"
        and css_deg["viewTransition"] == "none" and css_deg["viewCardTransition"] == "none",
        str(css_deg),
    )
    close_stage(page)

    print("== 4. 入账：新建 / 完成 / 幂等 / 每日上限 3 / 归属校验 ==", flush=True)
    t1 = "E2E-测试-养花-新建1"
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    check("新建第 1 条待办成功上屏", add_todo(page, t1))
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    check("新建待办入账：花肥 +1 且弹「新建待办 · 花肥 +1」", wait_hint(page, "新建待办 · 花肥 +1") and bloom_snapshot(page)["wallet"]["fertilizer"] == 1, str(hints(page)))
    todo1 = rest("GET", f"todos?select=id,created_by&text=eq.{urllib.request.quote(t1)}")[0]
    ledger_create = get_ledger("create")
    check(
        "新建入账账本落 1 条（reason=create，ref_id=待办 id）",
        len(ledger_create) == 1 and ledger_create[0]["ref_id"] == todo1["id"],
        str(ledger_create),
    )
    dup_create = rpc_page(page, "bloomTodoReward", todo1["id"], "create")
    check(
        "重复调用新建入账被服务端拒绝（already_rewarded，不重复加花肥）",
        dup_create["ok"] is False and dup_create["reason"] == "already_rewarded"
        and dup_create["wallet"]["fertilizer"] == 1,
        str(dup_create),
    )
    # 越权：非本人创建的待办不能计入新建入账
    profile_ids = [r["id"] for r in rest("GET", "profiles?select=id")]
    other_id = next((i for i in profile_ids if i != todo1["created_by"]), None)
    check("测试库存在两个账号（可验证归属校验）", other_id is not None, str(profile_ids))
    if other_id:
        probe_rows = rest(
            "POST", "todos",
            {"text": "E2E-测试-养花-越权探针", "created_by": other_id},
            prefer="return=representation",
        )
        probe_id = probe_rows[0]["id"]
        steal = rpc_page(page, "bloomTodoReward", probe_id, "create")
        check(
            "对方创建的待办调用新建入账返回 not_owner 且不加花肥",
            steal["ok"] is False and steal["reason"] == "not_owner" and steal["wallet"]["fertilizer"] == 1,
            str(steal),
        )

    # 完成 +2
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    page.locator(f'.todo:has-text("{t1}") .todo__check').click()
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    check(
        "完成待办入账：花肥 +2 且弹「完成待办 · 花肥 +2」",
        wait_hint(page, "完成待办 · 花肥 +2") and wait_state(page, lambda s: s["wallet"]["fertilizer"] == 3, "花肥余额 3")
        and len(get_ledger("complete")) == 1,
        lambda: str(hints(page)) + " " + str(bloom_snapshot(page)["wallet"]),
    )
    # 取消完成再完成：不重复计（已完成待办复选框 pointer-events:none，走长按菜单「撤销完成」）
    wait_toast_gone(page)
    card1 = page.locator('.todo', has_text=t1).first
    card1.click(button='right')
    page.wait_for_selector('.action-sheet__icon-btn[aria-label="撤销完成"]', timeout=5000)
    check(
        "已完成待办长按菜单提供「撤销完成」入口",
        page.locator('.action-sheet__icon-btn[aria-label="撤销完成"]').count() >= 1,
    )
    page.locator('.action-sheet__icon-btn[aria-label="撤销完成"]').click()
    wait_until(
        page, lambda: page.locator(f'.todo:has-text("{t1}") .todo__check--done').count() == 0,
        timeout_ms=8000, desc="撤销完成生效",
    )
    page.wait_for_timeout(250)
    check("取消完成不发入账（花肥仍为 3）", bloom_snapshot(page)["wallet"]["fertilizer"] == 3)
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    page.locator(f'.todo:has-text("{t1}") .todo__check').click()
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    page.wait_for_timeout(350)  # 等前端把 RPC 结果落地（ok=false 不弹提示）
    check(
        "取消后再完成不重复入账（无入账提示、花肥仍 3、账本仍 1 条）",
        "完成待办 · 花肥 +2" not in hints(page)
        and bloom_snapshot(page)["wallet"]["fertilizer"] == 3
        and len(get_ledger("complete")) == 1,
        lambda: str(hints(page)) + " " + str(bloom_snapshot(page)["wallet"]),
    )
    dup_complete = rpc_page(page, "bloomTodoReward", todo1["id"], "complete")
    check(
        "重复调用完成入账被服务端拒绝（already_rewarded，reward=2，余额不变）",
        dup_complete["ok"] is False and dup_complete["reason"] == "already_rewarded"
        and dup_complete["reward"] == 2 and dup_complete["wallet"]["fertilizer"] == 3,
        str(dup_complete),
    )

    # 每日上限：新建前 3 个计入，第 4 个不计
    for idx, (text, expect_fert) in enumerate([("E2E-测试-养花-新建2", 4), ("E2E-测试-养花-新建3", 5)], start=2):
        reset_hints(page)
        rpc_before = rpc_count(page, "bloom_todo_reward")
        check(f"新建第 {idx} 条待办成功上屏", add_todo(page, text))
        wait_rpc(page, "bloom_todo_reward", rpc_before)
        check(
            f"第 {idx} 个新建计入：花肥 {expect_fert-1}→{expect_fert} 且有提示",
            wait_hint(page, "新建待办 · 花肥 +1")
            and wait_state(page, lambda s, n=expect_fert: s["wallet"]["fertilizer"] == n, f"花肥余额 {expect_fert}"),
            lambda: str(bloom_snapshot(page)["wallet"]),
        )
    t4 = "E2E-测试-养花-新建4"
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    check("新建第 4 条待办成功上屏", add_todo(page, t4))
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    page.wait_for_timeout(200)
    todo4 = rest("GET", f"todos?select=id&text=eq.{urllib.request.quote(t4)}")[0]
    limit_create = rpc_page(page, "bloomTodoReward", todo4["id"], "create")
    check(
        "每日新建入账上限 3 个：第 4 条不计（无提示、花肥仍 5、账本 3 条、RPC 返回 daily_limit）",
        "新建待办 · 花肥 +1" not in hints(page)
        and bloom_snapshot(page)["wallet"]["fertilizer"] == 5
        and len(get_ledger("create")) == 3
        and limit_create["ok"] is False and limit_create["reason"] == "daily_limit",
        str(hints(page)) + " " + str(limit_create),
    )
    # 完成第 2/3 条 +2；第 4 条超上限不计
    for idx, (text, expect_fert) in enumerate([("E2E-测试-养花-新建2", 7), ("E2E-测试-养花-新建3", 9)], start=2):
        reset_hints(page)
        rpc_before = rpc_count(page, "bloom_todo_reward")
        page.locator(f'.todo:has-text("{text}") .todo__check').click()
        wait_rpc(page, "bloom_todo_reward", rpc_before)
        check(
            f"第 {idx} 个完成计入：花肥 {expect_fert-2}→{expect_fert} 且有提示",
            wait_hint(page, "完成待办 · 花肥 +2")
            and wait_state(page, lambda s, n=expect_fert: s["wallet"]["fertilizer"] == n, f"花肥余额 {expect_fert}"),
            lambda: str(bloom_snapshot(page)["wallet"]),
        )
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    page.locator(f'.todo:has-text("{t4}") .todo__check').click()
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    page.wait_for_timeout(200)
    limit_complete = rpc_page(page, "bloomTodoReward", todo4["id"], "complete")
    check(
        "每日完成入账上限 3 个：第 4 条不计（无提示、花肥仍 9、账本 3 条、RPC 返回 daily_limit）",
        "完成待办 · 花肥 +2" not in hints(page)
        and bloom_snapshot(page)["wallet"]["fertilizer"] == 9
        and len(get_ledger("complete")) == 3
        and limit_complete["ok"] is False and limit_complete["reason"] == "daily_limit",
        str(hints(page)) + " " + str(limit_complete),
    )

    print("== 5. 手动浇灌：0/满置灰提示、+1/+3、溢出余粮、阈值同步、降级瞬时 ==", flush=True)
    open_stage(page)
    # 两个都 0：置灰 + 点击给轻提示（仍可点，不消耗）
    patch_wallet(water=0, fertilizer=0)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["water"] == "0" and s["fertilizer"] == "0", "资源按钮显示 0/0")
    st = stage_snap(page)
    check(
        "资源为 0 时两按钮置灰（is-disabled + aria-disabled）",
        st["waterDisabled"] is True and st["fertDisabled"] is True
        and st["waterAriaDisabled"] == "true" and st["fertAriaDisabled"] == "true",
        str(st),
    )
    reset_hints(page)
    # 置灰按钮带 aria-disabled=true（供读屏）但产品有意保持可点以给出轻提示；
    # Playwright 把 aria-disabled 当不可启用，用 force=True 发真实指针点击绕过可操作门。
    hint_rpc0 = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click(force=True)
    check("花肥为 0 点击提示「新建或完成待办，都能攒下更多花肥哦」且不调 RPC", wait_hint(page, "新建或完成待办，都能攒下更多花肥哦") and rpc_count(page, "bloom_feed") == hint_rpc0, str(hints(page)))
    reset_hints(page)
    page.locator('.bloom-stage__resbtn[data-res="water"]').click(force=True)
    check("水滴为 0 点击提示「今天的水滴用光啦，明天登录还会有一滴～」且不调 RPC", wait_hint(page, "今天的水滴用光啦，明天登录还会有一滴～") and rpc_count(page, "bloom_feed") == hint_rpc0, str(hints(page)))
    # 360 宽：新提示文案必须单行完整显示（nowrap + ellipsis 下 scrollWidth <= clientWidth 且不越出视口）
    page.set_viewport_size({"width": 360, "height": 844})
    page.wait_for_timeout(150)
    fit_bad = []
    for kind, copy in (("fertilizer", "新建或完成待办，都能攒下更多花肥哦"), ("water", "今天的水滴用光啦，明天登录还会有一滴～")):
        reset_hints(page)
        page.locator(f'.bloom-stage__resbtn[data-res="{kind}"]').click(force=True)
        wait_hint(page, copy)
        hm = hint_metrics(page)
        if not (hm and hm["text"] == copy and hm["shown"] and hm["scrollWidth"] <= hm["clientWidth"]
                and hm["within"] and hm["whiteSpace"] == "nowrap" and hm["textOverflow"] == "ellipsis"):
            fit_bad.append(f"{kind}: {hm}")
    check("360 宽下零余额轻提示单行不截断（scrollWidth <= clientWidth、视口内完整显示）", not fit_bad, "; ".join(fit_bad))
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(150)
    # 双端竞态：前端快照以为有余额（1/1）而服务端实际为 0 → RPC 返回 no_resource → 复用同一份 helper 文案。
    # 先断开本页 Realtime 并等历史防抖/刷新落地：否则远端回声可能在我们点击前先把本地快照刷成 0/0，
    # 前端走「零余额早退」根本不发 RPC（竞态用例变成假阳性/假阴性，结果取决于广播与 REST 谁先到）。
    page.evaluate("""async () => {
      const m = await import('/js/supabase.js');
      m.supabase.removeAllChannels();
    }""")
    page.wait_for_timeout(900)
    for kind, copy, label in (("water", "今天的水滴用光啦，明天登录还会有一滴～", "水滴"),
                              ("fertilizer", "新建或完成待办，都能攒下更多花肥哦", "花肥")):
        patch_wallet(water=1, fertilizer=1)
        refresh_bloom(page)
        wait_stage(page, lambda s: s["water"] == "1" and s["fertilizer"] == "1" and s["g"] == "0.000", f"竞态前置 1/1（{label}）")
        patch_wallet(water=0, fertilizer=0)
        reset_hints(page)
        rpc0 = rpc_count(page, "bloom_feed")
        page.locator(f'.bloom-stage__resbtn[data-res="{kind}"]').click(force=True)
        check(
            f"服务端返回 no_resource（{label}）：与前端零余额文案共用同一 helper，不写第二份字符串",
            wait_hint(page, copy) and rpc_count(page, "bloom_feed") == rpc0 + 1 and hints(page) == [copy],
            f"hints={hints(page)} calls={rpc_count(page, 'bloom_feed') - rpc0}",
        )
        refresh_bloom(page)
        wait_stage(page, lambda s: s["water"] == "0" and s["fertilizer"] == "0", "竞态后同步 0/0")
    no_res = rpc_page(page, "bloomFeed", "water")
    check(
        "服务端同样拒绝零余额浇灌（no_resource，不扣不改）",
        no_res["ok"] is False and no_res["reason"] == "no_resource"
        and no_res["state"]["nutrients"] == 0 and no_res["wallet"]["water"] == 0,
        str(no_res),
    )

    # 水滴 +1 / 花肥 +3（降级通道：g 瞬时到位）
    set_planted("rose", 0, 0, False, water=2, fertilizer=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.000" and s["water"] == "2" and s["fertilizer"] == "1", "浇灌前置状态")
    install_g_observer(page)
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["water"] == "1" and s["g"] == "0.033", "水滴后 g=0.033")
    st = stage_snap(page)
    gl = g_log(page)
    check(
        "水滴：扣 1 滴、养分 +1（g=0.033），降级通道瞬时到位（g 无中间值），进度条同步到 1/30，成功后不弹轻提示",
        st["water"] == "1" and st["g"] == "0.033" and gl == ["0.033"] and hints(page) == []
        and st["progressHidden"] is False and st["progressLabel"] == "养分 1 / 30"
        and st["progressNow"] == "1" and fill_pct_style_ok(st["progressFillStyleWidth"], 1)
        and st["progressFillRatio"] is not None and abs(st["progressFillRatio"] - 1 / 30) <= 0.02
        and wait_state(page, lambda s: s["state"]["nutrients"] == 1 and s["state"]["fed"] is True, "养分 1/fed"),
        f"gLog={gl} stage={st}",
    )
    snap = bloom_snapshot(page)
    rose_row = next((b for b in snap["book"] if b["species"] == "rose"), None)
    check("首次浇灌后花谱状态变为「正在养」（feeding status=growing）", rose_row is not None and rose_row["status"] == "growing", str(rose_row))
    archive_early = rpc_page(page, "bloomArchive")
    check(
        "养分未满时入谱被拒（not_bloomed）",
        archive_early["ok"] is False and archive_early["reason"] == "not_bloomed",
        str(archive_early),
    )
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["fertilizer"] == "0" and s["g"] == "0.133", "花肥后 g=0.133")
    st = stage_snap(page)
    gl = g_log(page)
    check(
        "花肥：扣 1 份、养分 +3（0→4，g=0.133）；花肥 0 后按钮置灰、g 无中间值、进度 4/30，成功后不弹轻提示",
        st["fertilizer"] == "0" and st["g"] == "0.133" and gl == ["0.033", "0.133"] and hints(page) == []
        and st["progressLabel"] == "养分 4 / 30" and st["progressNow"] == "4"
        and fill_pct_style_ok(st["progressFillStyleWidth"], 4),
        f"gLog={gl} stage={st}",
    )
    check(
        "花肥 0 后按钮置灰（aria-disabled=true），水滴仍有 1 可用",
        st["fertDisabled"] is True and st["fertAriaDisabled"] == "true"
        and st["waterDisabled"] is False and st["water"] == "1",
        str(st),
    )
    check(
        "4 养分文案仍为阶段 0「埋在土里」，topbar 仍为 seed",
        st["copy"] == STAGE_COPY[0] and st["entry"]["stage"] == "seed",
        str(st),
    )

    # 跨阈值：4→5（5/30 → sprout + 文案切「顶出土了」）
    patch_state(nutrients=4, fed=True)
    patch_wallet(water=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.133" and s["water"] == "1", "前置 4 养分")
    install_g_observer(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["g"] == "0.167" and s["water"] == "0", "5 养分 g=0.167")
    wait_entry(page, lambda e: e["stage"] == "sprout", "顶栏苗形态")
    st = stage_snap(page)
    en = entry_snap(page)
    gl = g_log(page)
    check(
        "5 养分跨 5/30 阈值：顶栏切幼苗（aria/形态），文案切「顶出土了」，进度 5/30，降级 g 瞬时 0.167",
        en["species"] == "rose" and en["stage"] == "sprout" and en["forms"] == ["sprout"]
        and en["aria"] == expected_aria("rose", "sprout") and en["sway"] is False and en["layers"] == 0
        and st["g"] == "0.167" and gl == ["0.167"] and st["copy"] == STAGE_COPY[1]
        and st["progressLabel"] == "养分 5 / 30" and st["progressNow"] == "5"
        and st["waterDisabled"] is True and st["waterAriaDisabled"] == "true",
        f"entry={en} gLog={gl} stage={st}",
    )

    # 跨阈值：15→18（16/30 → bud；文案 15 真叶 → 18 花苞）
    patch_state(nutrients=15, fed=True)
    patch_wallet(water=0, fertilizer=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.500", "前置 15 养分")
    en0 = entry_snap(page)
    st0 = stage_snap(page)
    check(
        "15 养分（g=0.500）顶栏仍为幼苗，文案阶段 2「真叶一片片舒开」",
        en0["stage"] == "sprout" and st0["copy"] == STAGE_COPY[2]
        and st0["progressLabel"] == "养分 15 / 30",
        f"{en0} {st0}",
    )
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["g"] == "0.600" and s["fertilizer"] == "0", "18 养分 g=0.600")
    wait_entry(page, lambda e: e["stage"] == "bud", "顶栏花苞形态")
    en = entry_snap(page)
    st = stage_snap(page)
    check(
        "18 养分跨 16/30 阈值：顶栏切花苞（挂 sway、aria 花苞），文案切「枝头结出小花苞」，进度 18/30",
        en["stage"] == "bud" and en["forms"] == ["bud"] and en["aria"] == expected_aria("rose", "bud")
        and en["sway"] is True and en["layers"] == 0
        and st["copy"] == STAGE_COPY[3] and st["g"] == "0.600"
        and st["progressLabel"] == "养分 18 / 30" and st["progressNow"] == "18",
        f"entry={en} stage={st}",
    )

    # 跨文案：22→25（花苞闭合 → 花瓣慢慢舒开；顶栏仍为花苞，27 才盛放）
    patch_state(nutrients=22, fed=True)
    patch_wallet(fertilizer=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.733", "前置 22 养分")
    st22 = stage_snap(page)
    check(
        "22 养分（g=0.733，花苞闭合）文案「枝头结出小花苞，还紧紧地合着」，顶栏花苞，进度 22/30",
        st22["copy"] == STAGE_COPY[3] and st22["entry"]["stage"] == "bud"
        and st22["progressLabel"] == "养分 22 / 30" and st22["progressNow"] == "22",
        str(st22),
    )
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["g"] == "0.833" and s["fertilizer"] == "0", "25 养分 g=0.833")
    en = entry_snap(page)
    st = stage_snap(page)
    check(
        "25 养分（半开）：文案切「花瓣慢慢舒开，就快开好了」，顶栏仍花苞，未到 30 不出现「收进花谱」主按钮，进度 25/30",
        en["stage"] == "bud" and en["forms"] == ["bud"] and en["aria"] == expected_aria("rose", "bud")
        and en["sway"] is True and st["copy"] == STAGE_COPY[4]
        and st["archiveActionVisible"] is False and st["archiveActionHidden"] is True
        and st["archiveNoteStampExists"] is False
        and st["progressLabel"] == "养分 25 / 30" and st["progressNow"] == "25",
        f"entry={en} stage={st}",
    )

    # 跨顶栏阈值：25→28（27/30 → bloom + 文案「开得正好，就今天」）；差 2 点满 30 溢出 +1
    patch_state(nutrients=28, fed=False, overflow=0)
    patch_wallet(water=1, fertilizer=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.933", "前置 28 养分")
    wait_entry(page, lambda e: e["stage"] == "bloom", "顶栏盛放形态")
    st28 = stage_snap(page)
    check(
        "28 养分（g=0.933，全开）：文案「开得正好，就今天」，顶栏切盛放（挂 sway），进度 28/30",
        st28["copy"] == STAGE_COPY[5] and st28["entry"]["stage"] == "bloom"
        and st28["entry"]["aria"] == expected_aria("rose", "bloom")
        and st28["progressLabel"] == "养分 28 / 30" and st28["progressNow"] == "28"
        and st28["archiveActionVisible"] is False,
        str(st28),
    )
    install_g_observer(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["g"] == "1.000" and s["archiveActionVisible"] is True, "满 30 盛放出现在主按钮")
    st = stage_snap(page)
    check(
        "28 养分喂 1 份花肥立刻盛放：养分封顶 30、溢出余粮 +1、底部信息区出现「收进花谱」主按钮（不遮花/土堆、视口内）、进度 30/30",
        st["g"] == "1.000" and st["overflowHidden"] is False and st["overflowText"] == "下一株余粮 +1"
        and st["archiveActionVisible"] is True and st["archiveActionHidden"] is False
        and st["archiveActionText"] == "收进花谱" and st["archiveActionInInfo"] is True
        and st["archiveBelowGarden"] is True and st["archiveInViewport"] is True
        and st["archiveNoteVisible"] is False and st["archiveNoteStampExists"] is False
        and st["stageHScroll"] <= 0
        and st["copy"] == STAGE_COPY[5] and st["waterDisabled"] is True and st["fertDisabled"] is True
        and st["progressLabel"] == "养分 30 / 30" and st["progressNow"] == "30"
        and fill_pct_style_ok(st["progressFillStyleWidth"], 30)
        and st["progressFillRatio"] is not None and abs(st["progressFillRatio"] - 1.0) <= 0.02
        and g_log(page) == ["1.000"]
        and page.locator(".bloom-stage__bloomhint").count() == 0
        and "轻触花朵，收进花谱" not in st["text"],
        str(st),
    )
    snap = bloom_snapshot(page)
    check(
        "满 30 状态落库：nutrients=30 / overflow=1 / fed=true；顶栏盛放",
        snap["state"]["nutrients"] == 30 and snap["state"]["overflow"] == 1 and snap["state"]["fed"] is True
        and entry_snap(page)["stage"] == "bloom",
        str(snap["state"]),
    )
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="water"]').click(force=True)
    check(
        "盛放后资源按钮置灰：再点不出 RPC，轻提示「花开好了，先收进花谱吧」",
        wait_hint(page, "花开好了，先收进花谱吧") and rpc_count(page, "bloom_feed") == rpc_before,
        str(hints(page)),
    )
    full_rpc = rpc_page(page, "bloomFeed", "water")
    check(
        "服务端同样拒绝盛放后浇灌（full，不扣资源不改养分）",
        full_rpc["ok"] is False and full_rpc["reason"] == "full"
        and full_rpc["state"]["nutrients"] == 30 and full_rpc["wallet"]["water"] == 1,
        str(full_rpc),
    )
    page.wait_for_timeout(1000)
    st = stage_snap(page)
    check(
        "盛放后不点就保持盛放（1s 后仍 planted / 主按钮仍在 / 无花笺无预置印章 / 不自动重置）",
        st["phase"] == "planted" and st["g"] == "1.000" and st["archiveActionVisible"] is True
        and st["archiveNoteVisible"] is False and st["archiveNoteStampExists"] is False
        and st["archiveState"] == "idle",
        str(st),
    )

    # 差 1 点满 30：溢出余粮 +2（为入谱后种子袋继承余粮做前置）
    patch_state(nutrients=29, fed=True, overflow=0)
    patch_wallet(water=0, fertilizer=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.967" and s["overflowHidden"] is True, "前置 29 养分")
    st29 = stage_snap(page)
    check(
        "29 养分（g=0.967）文案「开得正好，就今天」，进度 29/30，顶栏盛放",
        st29["copy"] == STAGE_COPY[5] and st29["progressLabel"] == "养分 29 / 30"
        and st29["progressNow"] == "29" and st29["entry"]["stage"] == "bloom",
        str(st29),
    )
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["g"] == "1.000" and s["overflowText"] == "下一株余粮 +2", "溢出余粮 +2")
    st = stage_snap(page)
    check(
        "29 养分喂 1 份花肥：溢出余粮 +2，显示「下一株余粮 +2」，主按钮「收进花谱」出现",
        st["overflowHidden"] is False and st["overflowText"] == "下一株余粮 +2"
        and st["archiveActionVisible"] is True and st["g"] == "1.000",
        str(st),
    )

    print("== 6. 一步入谱（降级）：仅底部按钮触发/防重入/无花笺无印章 + 花谱首卡 ==", flush=True)
    today = local_today(page)
    rose_pre_row = get_book_row("rose")
    check("入谱前花谱 rose 尚未入谱（bloom_count=0）", rose_pre_row["bloom_count"] == 0, str(rose_pre_row))
    st_pre = stage_snap(page)
    check(
        "点击入谱前：主按钮「收进花谱」可见且在信息区底部安全区内；花笺隐藏、DOM 内无预置印章",
        st_pre["archiveActionVisible"] is True and st_pre["archiveActionText"] == "收进花谱"
        and st_pre["archiveActionInInfo"] is True and st_pre["archiveBelowGarden"] is True
        and st_pre["archiveInViewport"] is True and st_pre["stageHScroll"] <= 0
        and st_pre["archiveNoteVisible"] is False and st_pre["archiveNoteStampExists"] is False
        and st_pre["archiveNoteStamp"] == "" and st_pre["archiveState"] == "idle",
        str(st_pre),
    )
    # 2026-12-24 改版：去掉花与背景点击互动（无“碰一碰”），点植株/舞台不再入谱，只能点底部「收进花谱」
    rpc_before = rpc_count(page, "bloom_archive")
    page.evaluate("""() => {
      const svg = document.querySelector('.bloom-stage__svg');
      const stageEl = document.querySelector('.bloom-stage');
      const fire = (el, type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1 }));
      if (svg) {
        fire(svg, 'pointerdown'); fire(svg, 'pointerdown');
        fire(svg, 'click'); fire(svg, 'click');
      }
      if (stageEl) {
        fire(stageEl, 'pointerdown'); fire(stageEl, 'click');
      }
    }""")
    page.wait_for_timeout(450)
    st_no_touch = stage_snap(page)
    check(
        "点花/点背景不再入谱（无“碰一碰”互动）：pointerdown/click 植株与舞台后不调 bloom_archive、仍停在 planted 且主按钮可见",
        rpc_count(page, "bloom_archive") - rpc_before == 0
        and st_no_touch["phase"] == "planted"
        and st_no_touch["archiveActionVisible"] is True
        and st_no_touch["archiveActionHidden"] is False,
        f"calls={rpc_count(page, 'bloom_archive') - rpc_before} phase={st_no_touch['phase']}",
    )
    # 点底部「收进花谱」按钮：同一帧连点两次，验证 busy 守卫只调用一次 bloom_archive
    rpc_before = rpc_count(page, "bloom_archive")
    page.evaluate("""() => {
      const btn = document.querySelector('[data-role="archiveAction"]');
      btn.click(); btn.click();
    }""")
    wait_rpc(page, "bloom_archive", rpc_before)
    wait_stage(page, lambda s: s["phase"] == "seedbag" and s["seedbagVisible"] is True, "点按钮入谱进入种子袋阶段")
    check(
        "点「收进花谱」按钮入谱：不弹确认、busy 防重入（同帧两次点击只调用一次 bloom_archive）",
        rpc_count(page, "bloom_archive") - rpc_before == 1,
        f"calls={rpc_count(page, 'bloom_archive') - rpc_before}",
    )
    st = stage_snap(page)
    check(
        "仅按钮入谱（降级）：不出示花笺/不盖章、直接进种子袋；花名/文案/余粮 +2/无植株 g=0/进度隐藏/余量文案",
        st["archiveNoteVisible"] is False and st["archiveNoteStampExists"] is False
        and st["archiveNoteStamp"] == "" and st["archiveState"] == "idle"
        and st["archiveActionVisible"] is False
        and st["seedbagVisible"] is True and st["seedbagBtnVisible"] is True
        and st["doneActionVisible"] is False
        and st["bookTipVisible"] is True and st["bookTipText"] == "你们的玫瑰开好啦 · 去赏花 ›"
        and st["bookLit"] is True and st["bookDotExists"] is False
        and st["bagMetaExists"] is False and st["bagMetaVisible"] is False and st["bagMetaText"] == ""
        and "种未解锁" not in st["text"] and "未解锁" not in st["text"]
        and st["name"] == "种子袋" and st["copy"] == "点开种子袋，看看下一朵是什么花"
        and st["overflowHidden"] is False and st["overflowText"] == "下一株余粮 +2"
        and st["g"] == "0.000" and st["progressHidden"] is True
        and st["entry"]["species"] == "rose" and st["entry"]["stage"] == "seed"
        and st["seedbagState"] == "idle"
        and page.locator(".bloom-stage__bloomhint").count() == 0
        and "轻触花朵，收进花谱" not in st["text"],
        str(st),
    )
    # 种子袋贴土面定位（390）：袋子底部贴真实土堆顶面屏幕坐标、水平居中在土堆顶点、不溢出
    sbr = st["seedbagRect"]
    stop = st["soilTop"]
    check(
        "种子袋 390 贴土面：底部贴真实土堆顶面（getScreenCTM 映射）、水平居中对齐、按钮在视口与花房内、余量文案在信息区不遮土堆",
        sbr is not None and stop is not None
        and abs((sbr["bottom"] - stop["y"]) - 3.0) <= 2.5
        and abs(sbr["cx"] - stop["x"]) <= 2.0
        and sbr["top"] >= -1 and sbr["left"] >= -1 and sbr["right"] <= st["gardenRect"]["width"] + 1
        and st["stageHScroll"] <= 0,
        f"seedbagRect={sbr} soilTop={stop}",
    )
    # 360 宽：贴土面对齐、无横向溢出、信息区在视口内（resize 后重新定位）
    page.set_viewport_size({"width": 360, "height": 844})
    wait_stage(
        page,
        lambda s: s["seedbagBtnVisible"] and s["seedbagRect"] is not None and s["soilTop"] is not None
        and abs((s["seedbagRect"]["bottom"] - s["soilTop"]["y"]) - 3.0) <= 2.5
        and abs(s["seedbagRect"]["cx"] - s["soilTop"]["x"]) <= 2.0
        and s["seedbagRect"]["left"] >= -1 and s["seedbagRect"]["right"] <= s["gardenRect"]["width"] + 1,
        "360px 种子袋贴土面对齐",
        timeout_ms=3000,
    )
    st360 = stage_snap(page)
    m360 = page.evaluate(STAGE_METRICS_JS)
    check(
        "种子袋 360 贴土面：与土堆顶面对齐不穿帮、无横向滚动、信息区在视口内、余量文案可见",
        bool(st360) and st360["stageHScroll"] <= 0 and st360["gardenRect"]["left"] >= -0.5
        and st360["gardenRect"]["right"] <= 360.5
        and m360 is not None and m360["infoWithin"] is True and m360["hScroll"] <= 0
        and st360["bagMetaExists"] is False and st360["bagMetaVisible"] is False
        and "种未解锁" not in st360["text"]
        and st360["archiveActionVisible"] is False,
        str(st360) + " metrics=" + str(m360),
    )
    page.set_viewport_size({"width": 390, "height": 844})
    wait_stage(
        page,
        lambda s: s["seedbagBtnVisible"] and s["seedbagRect"] is not None and s["soilTop"] is not None
        and abs(s["seedbagRect"]["cx"] - s["soilTop"]["x"]) <= 2.0,
        "恢复 390 种子袋居中",
        timeout_ms=3000,
    )
    snap = bloom_snapshot(page)
    row = next(b for b in snap["book"] if b["species"] == "rose")
    rose_db = get_book_row("rose")
    check(
        "入谱落库：rose 首次入谱时间/次数 1/状态已盛开；state phase=seedbag / nutrients=0 / overflow=2 / fed=false",
        snap["state"]["phase"] == "seedbag" and snap["state"]["species"] == "rose"
        and snap["state"]["nutrients"] == 0 and snap["state"]["overflow"] == 2 and snap["state"]["fed"] is False
        and row["bloomCount"] == 1 and row["firstBloomAt"] is not None and row["status"] == "bloomed"
        and rose_db["bloom_count"] == 1 and rose_db["first_bloom_at"] is not None and rose_db["last_bloom_at"] is not None
        and snap["lockedCount"] == 29 and "newUnlock" not in snap
        and "book_seen_at" not in snap["wallet"],
        f"snap={snap['state']} row={row} db={rose_db}",
    )
    no_plant_feed = rpc_page(page, "bloomFeed", "water")
    no_plant_archive = rpc_page(page, "bloomArchive")
    check(
        "种子袋阶段服务端拒绝浇灌/入谱（no_plant）",
        no_plant_feed["ok"] is False and no_plant_feed["reason"] == "no_plant"
        and no_plant_archive["ok"] is False and no_plant_archive["reason"] == "no_plant",
        f"{no_plant_feed} {no_plant_archive}",
    )
    # 无植株（seedbag 阶段）点水滴/花肥：只弹「还没种花呢，先种下一朵吧」、不调 RPC；360 宽单行不截断
    for width in (390, 360):
        page.set_viewport_size({"width": width, "height": 844})
        page.wait_for_timeout(150)
        for kind in ("water", "fertilizer"):
            reset_hints(page)
            rpc0 = rpc_count(page, "bloom_feed")
            page.locator(f'.bloom-stage__resbtn[data-res="{kind}"]').click(force=True)
            hm = hint_metrics(page)
            check(
                f"种子袋阶段（{width} 宽）点{('水滴' if kind == 'water' else '花肥')}提示「还没种花呢，先种下一朵吧」、不调 RPC、单行不截断",
                wait_hint(page, "还没种花呢，先种下一朵吧") and rpc_count(page, "bloom_feed") == rpc0
                and hm is not None and hm["text"] == "还没种花呢，先种下一朵吧" and hm["shown"]
                and hm["scrollWidth"] <= hm["clientWidth"] and hm["within"] and hints(page) == ["还没种花呢，先种下一朵吧"],
                f"hints={hints(page)} hm={hm} calls={rpc_count(page, 'bloom_feed') - rpc0}",
            )
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(150)
    # 入口气泡（单朵）可点：点气泡直接打开花谱，同时把该用户这朵花的入口引导记为已见
    open_before = stage_snap(page)
    check(
        "入口气泡（单朵）可见且文案正确、书本图标轻亮、气泡在视口内；整体可点直接打开花谱",
        open_before["bookTipVisible"] is True
        and open_before["bookTipText"] == "你们的玫瑰开好啦 · 去赏花 ›"
        and open_before["bookLit"] is True
        and open_before["bookTipRect"] is not None
        and open_before["bookTipRect"]["left"] >= -1 and open_before["bookTipRect"]["right"] <= 390 + 1
        and open_before["bookTipRect"]["top"] >= -1,
        str({k: open_before[k] for k in ("bookTipVisible", "bookTipText", "bookLit", "bookTipRect")}),
    )
    book1 = open_book(page, trigger_selector='[data-role="bookTip"]')
    book_open_count["n"] += 1
    species_cards = [c for c in book1["cards"] if not c["blank"]]
    blank_cards = [c for c in book1["cards"] if c["blank"]]
    locked_names = [SPECIES_META[s][0] for s in SPECIES_ORDER if s != "rose"]
    check(
        "花谱（入谱后）：标题花谱、仅 1 张已解锁卡 + 1 张留白卡，留白卡第 1 句",
        book1["open"] is True and book1["title"] == "花谱"
        and len(species_cards) == 1 and len(blank_cards) == 1
        and blank_cards[0]["blankText"] in ("这里还空着，等一朵花来住。", "土已经松好了，种子还在路上。", "别急，下一朵花也在挑好日子。", "空花盆一只，先晒晒太阳。"),
        str(book1),
    )
    rc = species_cards[0]
    check(
        "已盛开卡片改版：玫瑰 / 花语 / 已盛开 / 盛开于今日 / 右侧常驻「赏花 ›」/ 无「盛开 N 次」「首次盛开」/ 彩色盛开图 / 可点赏花 / 首张新卡金边高亮并在可见区",
        rc["species"] == "rose" and rc["name"] == "玫瑰" and rc["lang"] == "花语 · 偏爱 · 爱"
        and rc["status"] == "bloomed" and rc["statusText"] == "已盛开"
        and rc["date"] == f"盛开于 {today}" and rc["count"] == ""
        and rc["goText"] == "赏花 ›" and rc["goExists"] is True
        and rc["pickExists"] is False
        and rc["bloomed"] is True and rc["unopened"] is False
        and rc["isNew"] is True and rc["inView"] is True
        and rc["artBloom"] is True and rc["artSilhouette"] is False
        and rc["artForm"] == "bloom" and rc["artSvgForm"] == "bloom" and rc["artSvgCount"] == 1
        and rc["role"] == "button" and rc["tabindex"] == "0" and rc["aria"] == "赏花：玫瑰"
        and rc["artFilter"] == "none"
        and "首次盛开" not in book1["text"],
        str(rc),
    )
    check(
        "花谱不露未解锁品种名、无 x/30 或 /30、无选种按钮/「种这株」；无「尚未入谱」「盛开 N 次」旧文案",
        all(n not in book1["text"] for n in locked_names)
        and "/30" not in book1["text"] and "30 种" not in book1["text"]
        and "种未解锁" not in book1["text"] and "未解锁" not in book1["text"]
        and all(c["pickExists"] is False for c in book1["cards"])
        and "种这株" not in book1["text"] and "去花谱挑一株" not in book1["text"]
        and "尚未入谱" not in book1["text"] and "盛开 1 次" not in book1["text"]
        and "首次盛开" not in book1["text"],
        book1["text"],
    )
    # 打开花谱后：入口气泡消失、图标轻亮取消、entry 记为已见；新卡高亮仍在（点开或关闭花谱才记 card 已见）
    st_after_open = stage_snap(page)
    hint_open = bloom_hint_record(page)
    snap_open = bloom_snapshot(page)
    check(
        "打开花谱后入口气泡消失/图标轻亮取消；entry 记为已见、card 尚未记（新卡高亮仍亮）；快照无 newUnlock/book_seen_at",
        st_after_open["bookTipVisible"] is False and st_after_open["bookLit"] is False
        and st_after_open["bookDotExists"] is False
        and hint_open is not None and hint_open["rec"]["init"] is True
        and "rose" in hint_open["rec"]["entry"] and "rose" not in hint_open["rec"]["card"]
        and "newUnlock" not in snap_open and "book_seen_at" not in snap_open["wallet"],
        f"stage={st_after_open} hints={hint_open}",
    )
    # 点已盛开卡打开赏花弹层（降级通道：静态盛开图 + 重播直接终点、不播动画）
    v = open_showcase(page, "rose")
    check(
        "赏花弹层（降级）：大号盛开图 / 花名 / 花语 / 盛开于日期 /「再看一次盛开」/ 图与花名不重叠",
        v["shown"] is True and v["species"] == "rose" and v["svgCount"] == 1
        and v["name"] == "玫瑰" and v["lang"] == "花语 · 偏爱 · 爱"
        and v["date"] == f"盛开于 {today}" and v["replayText"] == "再看一次盛开"
        and v["closeVisible"] is True and v["replayVisible"] is True
        and v["cardWithin"] is True and v["noOverlap"] is True
        and v["open"] == "1.000" and v["state"] == "bloom"
        and v["nonBvIdCount"] == 0 and v["dupIdCount"] == 0
        and v["haloOpacity"] is not None and v["haloOpacity"] > 0.3,
        str(v),
    )
    install_view_observer(page)
    h_before = view_snap(page)["headTransform"]
    page.locator('[data-role="viewReplay"]').click()
    page.wait_for_timeout(220)
    v_re = view_snap(page)
    vl = view_log(page)
    check(
        "赏花「再看一次盛开」降级通道：直接落终态（data-open 始终 1.000、无 playing 中间态、不播动画）",
        v_re["open"] == "1.000" and v_re["state"] == "bloom"
        and all(e["open"] == "1.000" for e in vl)
        and all(e["state"] != "playing" for e in vl)
        and v_re["headTransform"] == h_before,
        f"v={v_re} log={vl}",
    )
    # Esc 先关赏花弹层，不关花谱
    page.keyboard.press("Escape")
    wait_until(page, lambda: (view_snap(page) or {}).get("shown") is False, timeout_ms=4000, desc="Esc 关闭赏花")
    check("Esc 先关闭赏花弹层、花谱仍打开", (book_snap(page) or {}).get("open") is True, str(book_snap(page)))
    close_book(page)
    hint_after_book = bloom_hint_record(page)
    check(
        "关闭花谱后 card 也记为已见（点开赏花/关闭花谱均记），本机记录按用户落盘",
        hint_after_book is not None and hint_after_book["count"] == 1
        and hint_after_book["rec"]["init"] is True
        and "rose" in hint_after_book["rec"]["entry"] and "rose" in hint_after_book["rec"]["card"],
        str(hint_after_book),
    )

    print("== 7. 种子袋（降级）：贴土/单次 RPC/瞬时落土揭晓/继承余粮/新花未盛开不亮引导 ==", flush=True)
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_open_seedbag")
    # 同一帧连点两次：busy 守卫只允许一次 bloom_open_seedbag
    page.evaluate("""() => {
      const btn = document.querySelector('.bloom-stage__seedbag-btn');
      btn.click(); btn.click();
    }""")
    wait_rpc(page, "bloom_open_seedbag", rpc_before)
    wait_stage(
        page,
        lambda s: s["phase"] == "planted" and s["seedbagVisible"] is False
        and s["seedRevealVisible"] is True and s["seedRevealTitle"].startswith("种子袋开出「")
        and s["seedbagState"] == "reveal",
        "种子袋开出落土并静态揭晓",
    )
    check(
        "种子袋点击防重入：同帧双击只调用一次 bloom_open_seedbag",
        rpc_count(page, "bloom_open_seedbag") - rpc_before == 1,
        f"calls={rpc_count(page, 'bloom_open_seedbag') - rpc_before}",
    )
    snap = bloom_snapshot(page)
    drawn_first = snap["state"]["species"]
    drawn_name = SPECIES_META[drawn_first][0]
    drawn_lang = SPECIES_META[drawn_first][1]
    st = stage_snap(page)
    check(
        "种子袋随机抽出未解锁品种并瞬时落土（非玫瑰、继承余粮 2、overflow 清零、fed=false 待盛开）",
        drawn_first in SPECIES_ORDER[1:] and snap["state"]["phase"] == "planted"
        and snap["state"]["nutrients"] == 2 and snap["state"]["overflow"] == 0 and snap["state"]["fed"] is False
        and snap["lockedCount"] == 28 and len(snap["book"]) == 2,
        str(snap["state"]) + f" drawn={drawn_first}",
    )
    row_x = next(b for b in snap["book"] if b["species"] == drawn_first)
    check(
        "花谱立即出现新解锁卡片（状态待盛开——继承余粮不应显示正在养；尚未入谱；0 次）",
        row_x["status"] == "waiting" and row_x["firstBloomAt"] is None and row_x["bloomCount"] == 0,
        str(row_x),
    )
    check(
        "降级通道种子袋揭晓：种子袋隐藏、静态显示「种子袋开出「X」」+ 花语、无次数/首次文案、不弹旧轻提示",
        st["seedbagVisible"] is False
        and st["seedRevealVisible"] is True and st["seedRevealWithin"] is True
        and st["seedRevealTitle"] == f"种子袋开出「{drawn_name}」"
        and st["seedRevealLang"] == f"花语 · {drawn_lang}"
        and st["seedbagState"] == "reveal" and st["archiveState"] == "idle"
        and "首次" not in st["seedRevealText"] and "第" not in st["seedRevealText"]
        and "次" not in st["seedRevealText"]
        and f"种子袋里是「{drawn_name}」" not in hints(page),
        f"stage={st} hints={hints(page)}",
    )
    # 新种子落在真实土堆区域内（降级瞬时到位，DOM 可断言）
    sr = st["seedRect"]
    stop = st["soilTop"]
    check(
        "降级落土：新种子实体出现在土堆区域内（x 对齐土堆顶点、贴近土面、在 garden 内）",
        sr is not None and stop is not None
        and abs(sr["cx"] - stop["x"]) <= 12 and abs(sr["cy"] - stop["y"]) <= 18
        and sr["top"] >= 0 and sr["bottom"] <= st["gardenRect"]["height"] + 1
        and sr["left"] >= 0 and sr["right"] <= st["gardenRect"]["width"] + 1,
        f"seedRect={sr} soilTop={stop}",
    )
    # 点一下揭晓条提前收起
    t_reveal = time.time()
    page.locator('[data-role="seedReveal"]').click()
    wait_stage(page, lambda s: s["seedRevealVisible"] is False and s["seedbagState"] == "idle", "点揭晓提前收起")
    check(
        "种子袋揭晓可点一下提前收起（不必等 1.8s 自动收起）",
        time.time() - t_reveal < 0.8 and stage_snap(page)["seedRevealText"] == "",
        f"elapsed={time.time() - t_reveal:.2f}s",
    )
    en = entry_snap(page)
    check(
        "落土后花房与顶栏切到新品种：名称/植株 aria/顶栏品种与种子形态/g=0.067/余粮提示隐藏/进度 2/30",
        st["name"] == drawn_name and st["copy"] == STAGE_COPY[0]
        and st["plantAria"] == f"一株正在生长的{drawn_name}"
        and st["g"] == "0.067" and st["overflowHidden"] is True
        and st["progressHidden"] is False and st["progressLabel"] == "养分 2 / 30"
        and st["progressNow"] == "2"
        and en["species"] == drawn_first and en["stage"] == "seed"
        and en["forms"] == ["seed"] and en["aria"] == expected_aria(drawn_first, "seed")
        and en["sway"] is False
        and st["bookTipVisible"] is False and st["bookLit"] is False and st["bookDotExists"] is False,
        f"stage={st} entry={en}",
    )
    snap_waiting = bloom_snapshot(page)
    hint_waiting = bloom_hint_record(page)
    check(
        "新抽到的花尚未盛开（入谱才算开）：不亮入口气泡/图标轻亮/新卡高亮；快照无 newUnlock、无 book_seen_at",
        "newUnlock" not in snap_waiting
        and "book_seen_at" not in snap_waiting["wallet"]
        and hint_waiting is not None and drawn_first not in hint_waiting["rec"]["entry"]
        and drawn_first not in hint_waiting["rec"]["card"]
        and stage_snap(page)["bookTipVisible"] is False and stage_snap(page)["bookLit"] is False,
        f"hints={hint_waiting}",
    )

    book2 = open_book(page)
    book_open_count["n"] += 1
    blank_cards = [c for c in book2["cards"] if c["blank"]]
    species_cards = [c for c in book2["cards"] if not c["blank"]]
    unlocked_now = {"rose", drawn_first}
    remaining_locked_names = [SPECIES_META[s][0] for s in SPECIES_ORDER if s not in unlocked_now]
    new_card = next((c for c in species_cards if c["species"] == drawn_first), None)
    rose_card2 = next((c for c in species_cards if c["species"] == "rose"), None)
    check(
        "花谱第二次打开：2 张已解锁卡 + 1 张留白卡；新卡为淡色剪影（待盛开/seed 形态/无日期次数/不可点），玫瑰卡仍彩色已盛开",
        len(species_cards) == 2 and len(blank_cards) == 1 and len(book2["cards"]) == 3
        and new_card is not None and new_card["status"] == "waiting" and new_card["statusText"] == "待盛开"
        and new_card["date"] == "" and new_card["count"] == ""
        and new_card["goText"] == "" and new_card["goExists"] is False
        and new_card["pickExists"] is False and new_card["isNew"] is False
        and new_card["unopened"] is True and new_card["bloomed"] is False
        and new_card["artSilhouette"] is True and new_card["artBloom"] is False
        and new_card["artForm"] == "seed" and new_card["artSvgForm"] == "seed" and new_card["artSvgCount"] == 1
        and "grayscale(1)" in new_card["artFilter"] and 0 < float(new_card["artOpacity"] or "1") <= 0.7
        and new_card["role"] == "" and new_card["tabindex"] == "" and new_card["aria"] == ""
        and rose_card2 is not None and rose_card2["status"] == "bloomed" and rose_card2["artBloom"] is True
        and rose_card2["artFilter"] == "none" and rose_card2["role"] == "button"
        and rose_card2["goText"] == "赏花 ›" and rose_card2["isNew"] is False
        and all(n not in book2["text"] for n in remaining_locked_names)
        and "/30" not in book2["text"] and "30 种" not in book2["text"]
        and all(c["pickExists"] is False for c in book2["cards"])
        and "种这株" not in book2["text"]
        and "尚未入谱" not in book2["text"] and "盛开 0 次" not in book2["text"],
        str(book2),
    )
    # 未盛开卡不可点：点击淡色剪影卡不打开赏花弹层
    page.locator(f'.bloom-book__card[data-species="{drawn_first}"]').click()
    page.wait_for_timeout(220)
    v_wait = view_snap(page)
    check(
        "未盛开卡不可点：点击淡色剪影卡不打开赏花弹层",
        (v_wait or {}).get("shown") is not True,
        str(v_wait),
    )
    check(
        "留白卡文案按打开次数轮换（第 1 次与第 2 次不同，四句之一）",
        len(blank_cards) == 1 and blank_cards[0]["blankText"] != book1["cards"][-1]["blankText"],
        f"1={book1['cards'][-1]['blankText']} 2={blank_cards[0]['blankText'] if blank_cards else ''}",
    )
    page.wait_for_timeout(150)
    st_b2 = stage_snap(page)
    snap_b2 = bloom_snapshot(page)
    check(
        "打开花谱后无新花：仍无入口气泡/无新卡高亮/无金点；无 newUnlock、无 book_seen_at",
        st_b2["bookTipVisible"] is False and st_b2["bookLit"] is False
        and st_b2["bookDotExists"] is False
        and not any(c["isNew"] for c in book2["cards"])
        and "newUnlock" not in snap_b2 and "book_seen_at" not in snap_b2["wallet"],
        str(st_b2),
    )
    close_book(page)
    # 非当前植株的未盛开卡固定用 seed 未开形态（即使它曾被养过 / 当前是别的花）
    patch_state(species="rose", nutrients=30, fed=True, phase="planted")
    refresh_bloom(page)
    wait_stage(page, lambda s: s["name"] == "玫瑰" and s["g"] == "1.000", "切回玫瑰 30 养分")
    book2b = open_book(page)
    drawn_card = next((c for c in book2b["cards"] if c["species"] == drawn_first), None)
    check(
        "非当前植株的未盛开卡固定用 seed 剪影（不随当前品种养分变形态），不露颜色形态",
        len(book2b["cards"]) == 3 and drawn_card is not None
        and drawn_card["status"] == "waiting" and drawn_card["artForm"] == "seed"
        and drawn_card["artSvgForm"] == "seed" and drawn_card["artSilhouette"] is True
        and "grayscale(1)" in drawn_card["artFilter"]
        and drawn_card["date"] == "" and drawn_card["role"] == ""
        and drawn_card["goText"] == "" and drawn_card["goExists"] is False
        and drawn_card["isNew"] is False and drawn_card["pickExists"] is False
        and not any(c["isNew"] for c in book2b["cards"]),
        str(book2b),
    )
    close_book(page)
    patch_state(species=drawn_first, nutrients=2, fed=False, overflow=0)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["name"] == drawn_name and s["g"] == "0.067", "恢复新株状态")
    dup_bag = rpc_page(page, "bloomOpenSeedbag")
    check(
        "非种子袋阶段重复调用开袋被拒（no_seedbag，状态不变）",
        dup_bag["ok"] is False and dup_bag["reason"] == "no_seedbag"
        and dup_bag["state"]["species"] == drawn_first and len(dup_bag["book"]) == 2,
        str(dup_bag),
    )
    # 浇灌一次：待盛开 → 正在养
    patch_wallet(water=1)
    refresh_bloom(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    check(
        "继承余粮的新株浇灌后状态从待盛开→正在养（fed=true，养分 2→3）",
        wait_state(
            page,
            lambda s: s["state"]["nutrients"] == 3 and next(b for b in s["book"] if b["species"] == drawn_first)["status"] == "growing",
            "新株进入正在养",
        ),
        lambda: str(bloom_snapshot(page)),
    )

    print("== 8. 解锁全部 30 种 → 终局态 done（花谱已齐 + 更多新花正在来的路上）→ 盛开次数累计 ==", flush=True)
    unlocked = {"rose", drawn_first}
    drawn_all = [drawn_first]
    for i in range(3):
        patch_state(nutrients=30, overflow=0)
        cur_species = refresh_bloom(page)["state"]["species"]
        res = rpc_page(page, "bloomArchive")
        check(
            f"第 {i+1} 轮真实入谱成功（{SPECIES_META[cur_species][0]}，次数 1，进入种子袋）",
            res["ok"] is True and res["archived"] == cur_species and res["bloomCount"] == 1
            and res["state"]["phase"] == "seedbag",
            str(res.get("state")) + " " + str(res.get("reason")),
        )
        res2 = rpc_page(page, "bloomOpenSeedbag")
        drawn = res2.get("drawn")
        check(
            f"第 {i+1} 轮种子袋抽出未解锁且不重复的新品种并落土",
            res2["ok"] is True and drawn in SPECIES_ORDER and drawn not in unlocked
            and res2["state"]["phase"] == "planted" and res2["state"]["species"] == drawn
            and res2["state"]["nutrients"] == 0 and res2["state"]["overflow"] == 0
            and res2["state"]["fed"] is False,
            str(res2.get("drawn")) + " " + str(res2.get("state")),
        )
        unlocked.add(drawn)
        drawn_all.append(drawn)
        refresh_bloom(page)
    check(
        "种子袋连续真实抽取 4 个新品种：无重复且都不是玫瑰（30 种池子只抽未解锁）",
        len(set(drawn_all)) == 4 and len(drawn_all) == 4
        and all(sp in SPECIES_ORDER[1:] for sp in drawn_all),
        str(drawn_all),
    )
    # 30 种生态覆盖：剩余 25 种直接在测试库预置为「已解锁且已盛开」。
    # 理由：真实再抽 25 次袋 / 入谱 25 轮需要 ~100 次 RTT（高延迟测试库下超单用例时长预算）；
    # 预置只写 bloom_book，行结构与真实抽袋+入谱完全一致（unlocked_at/first/last/bloom_count=1），
    # 之后的「再入谱当前株 → 进入终局 done → 30 张已盛开卡赏花」仍走真实 RPC 与真实 UI 路径。
    remaining = [sp for sp in SPECIES_ORDER if sp not in unlocked]
    seeded = seed_book_rows(remaining, bloomed=True)
    check(
        "测试库预置剩余 25 种花谱行：已解锁且已盛开（bloom_count=1 + 首/末次盛开时间）",
        len(remaining) == 25 and seeded is not None and len(seeded) == 25
        and all(r["bloom_count"] == 1 and r["first_bloom_at"] is not None and r["last_bloom_at"] is not None
                for r in seeded),
        f"remaining={len(remaining)} seeded={len(seeded or [])}",
    )
    refresh_bloom(page)
    # 再入谱当前 W：点底部主按钮「收进花谱」（同帧双击验证 busy 防重入）→ 全部解锁 phase=done（终局）
    patch_state(nutrients=30, overflow=0)
    last_species = refresh_bloom(page)["state"]["species"]
    wait_stage(page, lambda s: s["g"] == "1.000" and s["archiveActionVisible"] is True, "主按钮「收进花谱」就绪")
    pre_btn = stage_snap(page)
    check(
        "点按钮前：主按钮在信息区、未预渲染印章/花笺",
        pre_btn["archiveActionText"] == "收进花谱" and pre_btn["archiveActionInInfo"] is True
        and pre_btn["archiveBelowGarden"] is True and pre_btn["archiveInViewport"] is True
        and pre_btn["archiveNoteVisible"] is False and pre_btn["archiveNoteStampExists"] is False,
        str(pre_btn),
    )
    rpc_before = rpc_count(page, "bloom_archive")
    page.evaluate("""() => {
      const btn = document.querySelector('[data-role="archiveAction"]');
      btn.click(); btn.click();
    }""")
    wait_rpc(page, "bloom_archive", rpc_before)
    wait_stage(page, lambda s: s["phase"] == "done" and s["doneActionVisible"] is True, "进入终局态 done")
    check(
        "点「收进花谱」主按钮与点花同一动作：busy 防重入（同帧双击只调用一次 bloom_archive）、降级不盖章不出花笺",
        rpc_count(page, "bloom_archive") - rpc_before == 1
        and stage_snap(page)["archiveState"] == "idle"
        and stage_snap(page)["archiveNoteVisible"] is False
        and stage_snap(page)["archiveNoteStampExists"] is False
        and get_book_row(last_species)["bloom_count"] >= 1,
        f"calls={rpc_count(page, 'bloom_archive') - rpc_before} stage={stage_snap(page)}",
    )
    snap = bloom_snapshot(page)
    check(
        "全部解锁后再入谱：phase=done、lockedCount=0、30 张花谱卡均盛开过至少 1 次、无种子袋、无 newUnlock/book_seen_at",
        snap["state"]["phase"] == "done" and snap["lockedCount"] == 0
        and len(snap["book"]) == 30 and all(b["bloomCount"] >= 1 and b["firstBloomAt"] for b in snap["book"])
        and all(b["status"] == "bloomed" for b in snap["book"])
        and "newUnlock" not in snap and "book_seen_at" not in snap["wallet"],
        str(snap["state"]) + " locked=" + str(snap["lockedCount"]),
    )
    st = stage_snap(page)
    check(
        "终局态界面：名称「花谱已齐」/文案「这一批花都开好了，更多新花正在来的路上」/主按钮「去花谱赏花」/无植株 g=0/无种子袋/无进度与余粮/资源置灰/顶栏最后品种种子形态",
        st["phase"] == "done" and st["doneActionVisible"] is True
        and st["doneActionText"] == "去花谱赏花" and st["doneActionHidden"] is False
        and st["doneActionWithin"] is True
        and st["name"] == "花谱已齐" and st["copy"] == "这一批花都开好了，更多新花正在来的路上"
        and st["seedbagVisible"] is False and st["archiveActionVisible"] is False
        and st["g"] == "0.000" and st["progressHidden"] is True and st["overflowHidden"] is True
        and st["waterDisabled"] is True and st["fertDisabled"] is True
        and st["waterAriaDisabled"] == "true" and st["fertAriaDisabled"] == "true"
        and st["entry"]["species"] == last_species and st["entry"]["stage"] == "seed"
        and st["bookDotExists"] is False
        and st["bookTipVisible"] is True and st["bookTipText"] == "你们的花开好啦 · 去赏花 ›"
        and st["bookLit"] is True,
        str(st),
    )
    # 终局态 360 宽：无横向溢出，气泡/主按钮都在视口内
    page.set_viewport_size({"width": 360, "height": 844})
    page.wait_for_timeout(160)
    st360_done = stage_snap(page)
    check(
        "终局态 360 宽：无横向滚动、主按钮与多朵合并入口气泡都在视口内",
        st360_done["stageHScroll"] <= 0 and st360_done["doneActionWithin"] is True
        and st360_done["bookTipVisible"] is True
        and st360_done["bookTipRect"] is not None
        and st360_done["bookTipRect"]["left"] >= -1
        and st360_done["bookTipRect"]["right"] <= 360 + 1,
        f"hScroll={st360_done['stageHScroll']} rect={st360_done['bookTipRect']} doneWithin={st360_done['doneActionWithin']}",
    )
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(160)
    # 终局态无植株：点水滴/花肥只提示「新花还在路上，先歇一歇吧」、不调 RPC（390/360 单行不截断）
    for width in (390, 360):
        page.set_viewport_size({"width": width, "height": 844})
        page.wait_for_timeout(150)
        for kind in ("water", "fertilizer"):
            reset_hints(page)
            rpc0 = rpc_count(page, "bloom_feed")
            page.locator(f'.bloom-stage__resbtn[data-res="{kind}"]').click(force=True)
            hm = hint_metrics(page)
            check(
                f"终局态（{width} 宽）点{('水滴' if kind == 'water' else '花肥')}提示「新花还在路上，先歇一歇吧」、不调 RPC、单行不截断",
                wait_hint(page, "新花还在路上，先歇一歇吧") and rpc_count(page, "bloom_feed") == rpc0
                and hm is not None and hm["text"] == "新花还在路上，先歇一歇吧" and hm["shown"]
                and hm["scrollWidth"] <= hm["clientWidth"] and hm["within"]
                and hints(page) == ["新花还在路上，先歇一歇吧"],
                f"hints={hints(page)} hm={hm} calls={rpc_count(page, 'bloom_feed') - rpc0}",
            )
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(150)
    bad_bag = rpc_page(page, "bloomOpenSeedbag")
    check(
        "终局态且无未解锁品种时开袋被拒（no_seedbag，phase 保持 done、花谱仍 30 行）",
        bad_bag["ok"] is False and bad_bag["reason"] == "no_seedbag"
        and bad_bag["state"]["phase"] == "done" and len(bad_bag["book"]) == 30,
        str(bad_bag),
    )
    # 从终局主按钮「去花谱赏花」打开花谱：清掉多朵合并入口气泡，定位并高亮第一张未见已盛开卡
    book3 = open_book(page, trigger_selector='[data-role="doneAction"]')
    book_open_count["n"] += 1
    blanks = [c for c in book3["cards"] if c["blank"]]
    cards = [c for c in book3["cards"] if not c["blank"]]
    new_cards = [c for c in cards if c["isNew"]]
    new_sp = new_cards[0]["species"] if len(new_cards) == 1 else ""
    check(
        "终局花谱：30 张已盛开卡 + 1 张留白卡，每张卡彩色盛开图 + 已盛开 + 盛开于日期 + 常驻「赏花 ›」，无选种按钮/「种这株」/「去花谱挑一株」",
        book3["open"] is True and len(book3["cards"]) == 31 and len(blanks) == 1
        and len(cards) == 30 and set(c["species"] for c in cards) == set(SPECIES_ORDER)
        and all(c["status"] == "bloomed" and c["statusText"] == "已盛开" and c["count"] == ""
                and c["date"].startswith("盛开于 ") and c["artBloom"] is True and c["artSilhouette"] is False
                and c["artForm"] == "bloom" and c["role"] == "button" and c["aria"].startswith("赏花：")
                and c["goText"] == "赏花 ›" and c["goExists"] is True and c["pickExists"] is False
                for c in cards)
        and "种这株" not in book3["text"] and "去花谱挑一株" not in book3["text"],
        str(book3["cards"][:1]) + " text=" + book3["text"][:80],
    )
    check(
        "终局花谱新卡高亮：多张未见时一次只亮一张、为已盛开卡、获得 --new 金边类且已滚入可见区",
        len(new_cards) == 1 and new_cards[0]["bloomed"] is True
        and new_cards[0]["isNew"] is True and new_cards[0]["inView"] is True
        and new_cards[0]["goText"] == "赏花 ›",
        f"new={new_cards}",
    )
    st_b3 = stage_snap(page)
    hint_b3 = bloom_hint_record(page)
    check(
        "点「去花谱赏花」打开花谱后多朵合并入口气泡消失/图标轻亮取消；entry 记全部 30 种已见，当前高亮卡尚未记 card 已见",
        st_b3["bookTipVisible"] is False and st_b3["bookLit"] is False
        and hint_b3 is not None and hint_b3["rec"]["init"] is True
        and set(hint_b3["rec"]["entry"]) == set(SPECIES_ORDER)
        and new_sp != "" and new_sp not in hint_b3["rec"]["card"],
        f"stageTip={st_b3['bookTipVisible']} hints={hint_b3}",
    )
    # 终局花谱点卡面赏花（降级通道直接落盛开终态、不播动画）
    v_ch = open_showcase(page, "sunflower")
    check(
        "终局花谱点卡面打开赏花（向日葵）：花名/花语/日期正确、降级直接终态、且 phase 仍 done",
        v_ch["shown"] is True and v_ch["species"] == "sunflower" and v_ch["name"] == "向日葵"
        and v_ch["lang"] == "花语 · 向着你" and v_ch["date"].startswith("盛开于 ")
        and v_ch["open"] == "1.000" and v_ch["state"] == "bloom"
        and bloom_snapshot(page)["state"]["phase"] == "done",
        str(v_ch),
    )
    close_showcase(page)
    # 新种赏花：牡丹（三层重瓣新花）走同一花谱卡面入口，bv- 命名空间无泄漏 id / 无重复 id
    v_pn = open_showcase(page, "peony")
    check(
        "终局花谱点新种卡面（牡丹）打开赏花：大号盛开图无泄漏/重复 id、花名/花语/日期正确、图与花名不重叠、phase 仍 done",
        v_pn["shown"] is True and v_pn["species"] == "peony" and v_pn["name"] == "牡丹"
        and v_pn["lang"] == "花语 · 圆满 · 富贵" and v_pn["date"].startswith("盛开于 ")
        and v_pn["svgCount"] == 1 and v_pn["nonBvIdCount"] == 0 and v_pn["dupIdCount"] == 0
        and v_pn["cardWithin"] is True and v_pn["noOverlap"] is True
        and v_pn["open"] == "1.000" and v_pn["state"] == "bloom"
        and bloom_snapshot(page)["state"]["phase"] == "done",
        str(v_pn),
    )
    close_showcase(page)
    b_after = book_snap(page)
    check(
        "关闭赏花后花谱仍打开（30 张已盛开卡均带「赏花 ›」、无种这株按钮）",
        b_after["open"] is True
        and sum(1 for c in b_after["cards"] if c["goText"] == "赏花 ›") == 30
        and all(c["pickExists"] is False for c in b_after["cards"]),
        str(b_after["cards"][:1]),
    )
    close_book(page)
    hint_closed3 = bloom_hint_record(page)
    st_closed3 = stage_snap(page)
    check(
        "关闭花谱后：入口气泡与图标轻亮保持隐藏（entry 已全见）；本地引导记录 card 已含当前高亮卡（点开或关闭都记已见）",
        st_closed3["bookTipVisible"] is False and st_closed3["bookLit"] is False
        and hint_closed3 is not None and new_sp != "" and new_sp in hint_closed3["rec"]["card"],
        f"stage={st_closed3['bookTipVisible']}/{st_closed3['bookLit']} hints={hint_closed3}",
    )
    # 留白卡四句轮换 + 新卡高亮一次一张、关闭后按 book 顺序轮下一张并滚入可见区（10 次开合覆盖远卡）
    rot_seen = []
    new_seen = []
    new_inview_bad = []
    scroll_positions = []
    for i in range(10):
        bk = open_book(page)
        book_open_count["n"] += 1
        rot_seen.append([c for c in bk["cards"] if c["blank"]][0]["blankText"])
        ncs = [c for c in bk["cards"] if c["isNew"]]
        new_seen.append([c["species"] for c in ncs])
        if len(ncs) != 1 or not ncs[0]["inView"]:
            new_inview_bad.append((i, [(c["species"], c["inView"]) for c in ncs]))
        scroll_positions.append(bk["scrollTop"])
        close_book(page)
    check(
        "留白卡四句文案按打开次数轮换且第 5 次回到第 1 句（4 句互不相同）",
        len(set(rot_seen[:4])) == 4 and rot_seen[4] == rot_seen[0],
        str(rot_seen[:5]),
    )
    check(
        "终局花谱新卡高亮：一次只亮一张、关闭后按 book 顺序轮下一张（10 次互不相同），每张都滚入可见区且远卡触发滚动",
        all(len(ns) == 1 for ns in new_seen) and len(set(ns[0] for ns in new_seen)) == 10
        and not new_inview_bad and any(top > 0 for top in scroll_positions),
        f"new={new_seen} bad={new_inview_bad} scroll={[round(x) for x in scroll_positions]}",
    )
    # 再次盛开：次数累计为 2，首次入谱时间不变，仍回终局 done
    tulip_before = get_book_row("tulip")
    patch_state(phase="planted", species="tulip", nutrients=30, overflow=0, fed=True)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["phase"] == "planted" and s["name"] == "郁金香" and s["g"] == "1.000", "切到郁金香 30 养分")
    res = rpc_page(page, "bloomArchive")
    refresh_bloom(page)
    wait_stage(page, lambda s: s["phase"] == "done" and s["doneActionVisible"] is True, "再次入谱回终局 done")
    tulip_after = get_book_row("tulip")
    snap = bloom_snapshot(page)
    tulip_book = next(b for b in snap["book"] if b["species"] == "tulip")
    check(
        "再次盛开次数累计：郁金香 bloom_count 1→2，first_bloom_at 不变，phase 仍回 done",
        res["ok"] is True and res["archived"] == "tulip" and res["bloomCount"] == 2
        and tulip_after["bloom_count"] == 2
        and tulip_after["first_bloom_at"] == tulip_before["first_bloom_at"]
        and tulip_after["last_bloom_at"] is not None
        and tulip_book["bloomCount"] == 2 and tulip_book["status"] == "bloomed"
        and res["state"]["phase"] == "done" and snap["state"]["phase"] == "done",
        f"before={tulip_before} after={tulip_after} res={res.get('bloomCount')}",
    )
    # 未来扩充新花分支：done 且 lockedCount>0 → 「新花到了」→「新花到了 · 种下新花」直开袋抽种落土
    ext_species = next(sp for sp in SPECIES_ORDER if sp not in ("rose", "tulip"))
    ext_name = SPECIES_META[ext_species][0]
    rest("DELETE", f"bloom_book?species=eq.{ext_species}")
    refresh_bloom(page)
    wait_stage(
        page,
        lambda s: s["phase"] == "done" and s["doneActionVisible"] is True
        and s["doneActionText"] == "新花到了 · 种下新花",
        "终局后新增花种提示",
    )
    st_ext = stage_snap(page)
    snap_ext = bloom_snapshot(page)
    check(
        "终局后扩充新花（done 且 lockedCount>0）：名称「新花到了」/文案「新的花种到啦，种下这一朵吧」/主按钮「新花到了 · 种下新花」",
        st_ext["name"] == "新花到了" and st_ext["copy"] == "新的花种到啦，种下这一朵吧"
        and st_ext["doneActionText"] == "新花到了 · 种下新花"
        and st_ext["seedbagVisible"] is False
        and snap_ext["state"]["phase"] == "done" and snap_ext["lockedCount"] == 1,
        f"stage={st_ext['name']}/{st_ext['copy']}/{st_ext['doneActionText']} snap={snap_ext['state']} locked={snap_ext['lockedCount']}",
    )
    reset_hints(page)
    rpc0 = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="water"]').click(force=True)
    check(
        "终局后仍有新花时点资源提示「先种下新花吧」且不调 RPC",
        wait_hint(page, "先种下新花吧") and rpc_count(page, "bloom_feed") == rpc0
        and hints(page) == ["先种下新花吧"],
        f"hints={hints(page)}",
    )
    rpc_before = rpc_count(page, "bloom_open_seedbag")
    page.locator('[data-role="doneAction"]').click()
    wait_rpc(page, "bloom_open_seedbag", rpc_before)
    wait_stage(
        page,
        lambda s: s["phase"] == "planted" and s["name"] == ext_name
        and s["seedRevealVisible"] is True and s["seedbagVisible"] is False
        and s["seedRevealTitle"] == f"种子袋开出「{ext_name}」",
        "终局后再开袋抽中新花落土",
    )
    snap_ext2 = bloom_snapshot(page)
    check(
        "终局「新花到了 · 种下新花」调 bloom_open_seedbag：抽中缺失品种并落土（planted/养分 0）、花谱补齐 30 行、lockedCount 归零",
        state_core(snap_ext2) == {"phase": "planted", "species": ext_species, "nutrients": 0, "overflow": 0, "fed": False}
        and snap_ext2["lockedCount"] == 0 and len(snap_ext2["book"]) == 30,
        f"snap={snap_ext2['state']} locked={snap_ext2['lockedCount']} book={len(snap_ext2['book'])}",
    )
    # 还原该花谱行为已盛开（避免影响后续快照/计数断言），并清掉它带来的入口引导
    seed_book_rows([ext_species], bloomed=True)
    refresh_bloom(page)
    open_book(page)
    close_book(page)
    db_methods = page.evaluate("""async () => {
      const mod = await import('/js/db.js');
      return { choose: typeof mod.db.bloomChooseSpecies, mark: typeof mod.db.bloomMarkBookSeen };
    }""")
    check(
        "前端 db 已删除旧选种/金点方法（bloomChooseSpecies/bloomMarkBookSeen undefined）",
        db_methods == {"choose": "undefined", "mark": "undefined"},
        str(db_methods),
    )
    code_choose = post_rpc_status("bloom_choose_species", {"p_species": "rose"})
    code_mark = post_rpc_status("bloom_mark_book_seen")
    check(
        "旧 RPC 已从测试库删除（bloom_choose_species / bloom_mark_book_seen 均 404）",
        code_choose == 404 and code_mark == 404,
        f"{code_choose}/{code_mark}",
    )
    close_stage(page)

    print("== 9. 30 种 SPECIES 注册表 × 4 形态（46×46）与各花房视觉不溢出 ==", flush=True)
    api = page.evaluate("""async () => {
      const m = await import('/js/bloom.js');
      const out = {
        T: { ...m.ENTRY_STAGE_THRESHOLDS },
        seq: [0, 5 / 30 - 0.0001, 5 / 30, 16 / 30 - 0.0001, 16 / 30, 27 / 30 - 0.0001, 27 / 30, 1]
          .map((g) => m.entryStageOfG(g)),
        blankLines: m.BLANK_CARD_LINES.slice(),
        foliage: {},
        curve: [],
        growthKeys: [],
        oldGrowthKeys: [],
        species: {},
        renders: [],
      };
      const gm0 = m.growthAt(0);
      out.growthKeys = Object.keys(gm0);
      out.oldGrowthKeys = ['cotylDroop', 'cotylYellow', 'flowerAppear'].filter((k) => k in gm0);
      for (const [id, p] of Object.entries(m.FOLIAGE_PROFILES)) {
        out.foliage[id] = {
          id: p.id, budType: p.budType, kind: p.kind,
          leaflet: !!p.leaflet, thorns: !!p.thorns, sheath: !!p.sheath,
          petioleLen: p.petiole.len, nodeCount: p.nodes.length,
          closedDeg: p.closedDeg === undefined ? null : p.closedDeg,
          restDeg: p.restDeg === undefined ? null : p.restDeg,
          base: p.base.join(','), line: p.line, vein: p.vein,
          hasGloss: 'gloss' in p, hasVeins: 'veins' in p,
        };
      }
      for (let n = 0; n <= 30; n++) {
        const M = m.growthAt(n / 30);
        out.curve.push({
          n,
          stem: M.stem, leaf: M.leaf, headScale: M.headScale, open: M.open, tension: M.tension,
          coreFull: M.coreFull, cam: M.cam, G: M.G, BY: M.BY, light: M.light, motes: M.motes,
          glow: M.glow, seedSplit: M.seedSplit, seedDrop: M.seedDrop, mound: M.mound,
          crackGrow: M.crackGrow, crackClose: M.crackClose, cotylEmerge: M.cotylEmerge,
          cotylMature: M.cotylMature, late: M.late,
        });
      }
      for (const [id, sp] of Object.entries(m.SPECIES)) {
        const stages = {};
        for (const [k, v] of Object.entries(sp.stages)) {
          stages[k] = {
            label: v.label,
            sway: v.sway,
            viewBox: (v.svg.match(/viewBox="([^"]+)"/) || [])[1] || '',
            form: (v.svg.match(/data-form="([^"]+)"/) || [])[1] || '',
            startsSvg: v.svg.indexOf('<svg') === 0,
            len: v.svg.length,
            hasMiniFlower: v.svg.indexOf('data-role="miniFlower"') >= 0,
            hasIdAttr: /id="/.test(v.svg),
            hasGradRef: /url\(#/.test(v.svg),
          };
        }
        out.species[id] = { name: sp.name, language: sp.language, accent: sp.accent, entryLabel: sp.entryLabel, stages };
      }
      for (const id of Object.keys(m.SPECIES)) {
        for (const key of ['seed', 'sprout', 'bud', 'bloom']) {
          const r = m.renderBloomEntry(id, key);
          const btn = document.getElementById('bloomEntry');
          const art = document.getElementById('bloomEntryArt');
          const svgs = art.querySelectorAll('svg');
          const svg = svgs[svgs.length - 1];
          const ar = art.getBoundingClientRect();
          out.renders.push({
            id, key,
            retOk: !!r && r.species === id && r.stage === key,
            species: btn.dataset.bloomSpecies || '',
            stage: btn.dataset.bloomStage || '',
            aria: btn.getAttribute('aria-label') || '',
            viewBox: svg ? svg.getAttribute('viewBox') || '' : '',
            form: svg ? svg.getAttribute('data-form') || '' : '',
            layers: art.querySelectorAll('.bloom-entry__layer').length,
            sway: !!art.querySelector('.bloom-entry__sway'),
            artW: ar.width, artH: ar.height,
          });
        }
      }
      return out;
    }""")
    check(
        "四形态阈值集中为常量 5/30、16/30、27/30（与画面/文案节点一致），边界落点正确",
        api["T"] == {"sprout": 5 / 30, "bud": 16 / 30, "bloom": 27 / 30}
        and api["seq"] == ["seed", "seed", "sprout", "sprout", "bud", "bud", "bloom", "bloom"],
        str(api["T"]) + " " + str(api["seq"]),
    )
    fol = api["foliage"]
    check(
        "30 种花各有独立 FOLIAGE 叶形配置（现有 5 种：玫瑰复叶+刺、郁金香宽带叶+抱茎鞘、百合螺旋细长叶、向日葵互生心形叶、桔梗近对生锯齿叶；新 25 种见下一条）；单/双子叶正确",
        list(fol.keys()) == SPECIES_ORDER
        and fol["rose"]["budType"] == "dicot" and fol["rose"]["leaflet"] is True and fol["rose"]["thorns"] is True
        and fol["tulip"]["budType"] == "monocot" and fol["tulip"]["sheath"] is True
        and fol["tulip"]["petioleLen"] == 0 and fol["tulip"]["nodeCount"] == 3
        and fol["lily"]["budType"] == "monocot" and fol["lily"]["kind"] == "spiral"
        and fol["lily"]["nodeCount"] == 8 and fol["lily"]["petioleLen"] > 0
        and fol["sunflower"]["budType"] == "dicot" and fol["sunflower"]["kind"] == "alternate"
        and fol["sunflower"]["nodeCount"] == 5 and fol["sunflower"]["petioleLen"] > 0
        and fol["bellflower"]["budType"] == "dicot" and fol["bellflower"]["kind"] == "opposite"
        and fol["bellflower"]["nodeCount"] == 7 and fol["bellflower"]["petioleLen"] > 0
        and all(fol[k]["closedDeg"] < fol[k]["restDeg"] for k in ["tulip", "lily", "sunflower", "bellflower"])
        and all(fol[k]["hasGloss"] is False and fol[k]["hasVeins"] is False for k in SPECIES_ORDER)
        and len({json.dumps(fol[k], sort_keys=True) for k in SPECIES_ORDER}) == 30,
        f"keys={len(fol)} distinct={len({json.dumps(fol[k], sort_keys=True) for k in SPECIES_ORDER})}",
    )
    new_fol_bad = []
    for sid in NEW_SPECIES:
        f_ = fol[sid]
        if not (f_["leaflet"] is False and f_["thorns"] is False
                and f_["hasGloss"] is False and f_["hasVeins"] is False
                and f_["closedDeg"] is not None and f_["restDeg"] is not None
                and f_["closedDeg"] < f_["restDeg"]
                and f_["budType"] == ("monocot" if sid in NEW_MONOCOTS else "dicot")
                and f_["sheath"] == (sid in NEW_SHEATH)):
            new_fol_bad.append(f"{sid}={f_}")
    monocot_new = [s_ for s_ in NEW_SPECIES if fol[s_]["budType"] == "monocot"]
    kinds_ok = (
        fol["peony"]["kind"] == "alternate-biternate-compound" and fol["peony"]["petioleLen"] == 10
        and fol["hydrangea"]["kind"] == "opposite-serrate-ovate" and fol["hydrangea"]["nodeCount"] == 8
        and fol["carnation"]["kind"] == "opposite-linear-lanceolate-glaucous" and fol["carnation"]["petioleLen"] == 3
        and fol["daisy"]["kind"] == "basal-spatulate"
        and fol["lavender"]["kind"] == "opposite-linear-graygreen" and fol["lavender"]["petioleLen"] == 0
        and fol["lily_of_the_valley"]["kind"] == "basal-wide-elliptic-parallel" and fol["lily_of_the_valley"]["nodeCount"] == 2
        and fol["hyacinth"]["kind"] == "basal-strap" and fol["hyacinth"]["sheath"] is True and fol["hyacinth"]["petioleLen"] == 0
        and fol["iris"]["kind"] == "basal-ensiform-fan" and fol["iris"]["sheath"] is True
        and fol["calla_lily"]["kind"] == "basal-sagittate"
        and fol["pansy"]["kind"] == "alternate-ovate-crenate-stipulate"
        and fol["kapok"]["kind"] == "alternate-palmate-compound" and fol["kapok"]["petioleLen"] == 14
        and fol["poppy"]["kind"] == "alternate-pinnatisect"
        and fol["cosmos"]["kind"] == "opposite-pinnatisect-fine"
        and fol["dahlia"]["kind"] == "opposite-pinnate-compound"
        and fol["gardenia"]["kind"] == "opposite-leathery-obovate"
        and fol["osmanthus"]["kind"] == "opposite-leathery-elliptic"
        and fol["violet"]["kind"] == "alternate-ovate-cordate"
    )
    check(
        "新增 25 种 FOLIAGE 独立配置：复叶/裂叶/托叶/基生/革质等 25 个 kind 互异、均无 gloss/veins、收拢角<舒展角；仅铃兰/风信子/鸢尾/马蹄莲 4 种单子叶（风信子/鸢尾带抱茎鞘）；牡丹二回三出、木棉掌状复叶、虞美人/波斯菊/大丽花羽状、三色堇托叶、薰衣草/满天星无叶柄、栀子/桂花革质对生",
        not new_fol_bad and monocot_new == ["lily_of_the_valley", "hyacinth", "iris", "calla_lily"] and kinds_ok,
        "; ".join(new_fol_bad[:4]) + f" monocot_new={monocot_new} kinds_ok={kinds_ok}",
    )
    check(
        "growthAt 导出 cotylMature（子叶成熟度），旧字段 cotylDroop/cotylYellow/flowerAppear 已移除，FOLIAGE 无 gloss/veins 配置",
        "cotylMature" in api["growthKeys"] and api["oldGrowthKeys"] == []
        and all(fol[k]["hasGloss"] is False and fol[k]["hasVeins"] is False for k in SPECIES_ORDER),
        f"growthKeys={api['growthKeys']} old={api['oldGrowthKeys']}",
    )
    cv = api["curve"]
    assert len(cv) == 31
    col = lambda k: [r[k] for r in cv]
    c_at = lambda n: cv[n]
    curve_bad = []
    # 关键帧与分段单调（0 / 5 / 8 / 16 / 23 / 27 / 30）
    if not (abs(c_at(0)["seedSplit"]) < 1e-9 and strict_inc([r["seedSplit"] for r in cv[:5]])
            and all(abs(c_at(n)["seedSplit"] - 1) < 1e-9 for n in range(5, 31))):
        curve_bad.append("seedSplit 0→4 递增到 1")
    if not (all(abs(c_at(n)["seedDrop"]) < 1e-9 for n in range(0, 6))
            and strict_inc([r["seedDrop"] for r in cv[5:9]])
            and all(abs(c_at(n)["seedDrop"] - 1) < 1e-9 for n in range(8, 31))):
        curve_bad.append("seedDrop 5→8 退场到 1")
    if not (strict_inc([r["mound"] for r in cv[:6]]) and strict_dec([r["mound"] for r in cv[5:]])):
        curve_bad.append("mound 0→5 隆起、5→30 回落")
    if not (strict_inc([r["crackGrow"] for r in cv[:5]]) and all(abs(c_at(n)["crackGrow"] - 1) < 1e-9 for n in range(5, 31))):
        curve_bad.append("crackGrow 0→4 裂缝生长")
    if not (all(abs(c_at(n)["crackClose"]) < 1e-9 for n in range(0, 6))
            and strict_inc([r["crackClose"] for r in cv[5:10]])
            and all(abs(c_at(n)["crackClose"] - 1) < 1e-9 for n in range(9, 31))):
        curve_bad.append("crackClose 5→8 合拢")
    if not (strict_inc(col("stem")) and strict_inc(col("leaf"))):
        curve_bad.append("stem/leaf 0→30 全程递增")
    if not (all(abs(c_at(n)["headScale"]) < 1e-9 for n in range(0, 16))
            and abs(c_at(16)["headScale"] - 0.45) < 1e-9
            and strict_inc([r["headScale"] for r in cv[16:]])
            and abs(c_at(30)["headScale"] - 1) < 1e-9):
        curve_bad.append("headScale 0–15 不存在、16 起 0.45→30 递增到 1")
    if not (all(abs(c_at(n)["open"]) < 1e-9 for n in range(0, 23))
            and strict_inc([r["open"] for r in cv[22:31]])
            and abs(c_at(30)["open"] - 1) < 1e-9):
        curve_bad.append("open 22 前紧闭、22→30 递增到 1")
    if not (all(abs(c_at(n)["motes"]) < 1e-9 for n in range(0, 23))
            and abs(c_at(23)["motes"] - 0.45) < 1e-9
            and strict_inc([r["motes"] for r in cv[22:31]])
            and abs(c_at(30)["motes"] - 1) < 1e-9
            and max(abs(col("motes")[i + 1] - col("motes")[i]) for i in range(23, 30)) <= 0.25):
        curve_bad.append("motes 0–22 恒 0、23 起 0.45→30 渐强到 1（23→30 单步 ≤0.25）")
    if not (strict_inc(col("tension")) and strict_inc([r["coreFull"] for r in cv[5:]])
            and strict_inc(col("light"))
            and all(abs(c_at(n)["glow"]) < 1e-9 for n in range(0, 6)) and strict_inc([r["glow"] for r in cv[5:]])):
        curve_bad.append("tension/coreFull/light/glow 递进")
    if not (all(abs(c_at(n)["cotylEmerge"]) < 1e-9 for n in range(0, 5))
            and strict_inc([r["cotylEmerge"] for r in cv[4:7]])
            and all(abs(c_at(n)["cotylEmerge"] - 1) < 1e-9 for n in range(6, 31))):
        curve_bad.append("cotylEmerge 4.2→5.2 出土")
    if not (all(abs(c_at(n)["cotylMature"]) < 1e-9 for n in range(0, 9))
            and strict_inc([r["cotylMature"] for r in cv[8:28]])
            and all(abs(c_at(n)["cotylMature"] - 1) < 1e-9 for n in range(27, 31))):
        curve_bad.append("cotylMature 8→27 递增到 1（之后恒 1）")
    if not (all(abs(c_at(n)["late"]) < 1e-9 for n in range(0, 28)) and strict_inc([r["late"] for r in cv[27:31]])
            and abs(c_at(30)["late"] - 1) < 1e-9):
        curve_bad.append("late 27→30 终端舒展")
    G = col("G")
    if not (strict_dec(G[:28]) and strict_inc(G[27:]) and abs(G[0] - 3.30) < 1e-6
            and 1.03 <= G[30] / G[27] <= 1.05):
        curve_bad.append(f"镜头 0→27 拉远、27→30 轻推 3–5%（G0={G[0]} G27={G[27]} G30={G[30]}）")
    check(
        "growthAt 曲线：关键帧 0/5/8/16/23/27/30 落点正确、分段单调、27→30 末端舒展（开放/张力/花心/柔光/光尘/镜头推近约 4%）",
        not curve_bad,
        "; ".join(curve_bad),
    )
    # 每加 1 点养分都有可见变化（相邻整数无死区）：镜头 G 每一步都变（且单步不超过 0.12，无跳变）
    g_steps = [abs(G[i + 1] - G[i]) for i in range(30)]
    check(
        "0→30 连续无死区：每个整数养分相邻步进镜头 G 都在变化（无平台期），单步 |ΔG| ≤ 0.12 无跳变",
        all(d > 0.004 for d in g_steps) and max(g_steps) <= 0.12,
        f"minStep={min(g_steps):.4f} maxStep={max(g_steps):.4f}",
    )
    # 关键段：step 变化量有界（无突变）
    jump_bad = []
    for key, lim in (("open", 0.25), ("late", 0.50), ("glow", 0.22),
                     ("light", 0.08), ("tension", 0.10), ("coreFull", 0.14)):
        vals = col(key)
        mx = max(abs(vals[i + 1] - vals[i]) for i in range(30))
        if mx > lim:
            jump_bad.append(f"{key} maxStep={mx:.4f}>{lim}")
    hs_steps = [abs(cv[i + 1]["headScale"] - cv[i]["headScale"]) for i in range(16, 30)]
    if max(hs_steps) > 0.15 or abs(cv[16]["headScale"] - cv[15]["headScale"] - 0.45) > 1e-9:
        jump_bad.append(f"headScale 16 起 0.45 单步接管/后续单步≤0.15 max={max(hs_steps):.4f}")
    check("growthAt 各段单步变化有界（无突然跳变）", not jump_bad, "; ".join(jump_bad))
    check(
        "留白卡四句导出为 4 条互不相同文案",
        len(api["blankLines"]) == 4 and len(set(api["blankLines"])) == 4 and all(s.strip() for s in api["blankLines"]),
        str(api["blankLines"]),
    )
    check(
        "SPECIES 注册表含 30 种花且名称/花语逐项正确（现有 5 种 + 新增 25 种，顺序与 SQL sort_order 一致）",
        list(api["species"].keys()) == SPECIES_ORDER
        and all(api["species"][k]["name"] == v[0] and api["species"][k]["language"] == v[1] for k, v in SPECIES_META.items())
        and all(api["species"][k]["entryLabel"] == "你们的花" for k in SPECIES_ORDER),
        str({k: (v["name"], v["language"]) for k, v in api["species"].items()}),
    )
    stage_problems = []
    for sid in SPECIES_ORDER:
        stages = api["species"][sid]["stages"]
        if list(stages.keys()) != STAGE_KEYS:
            stage_problems.append(f"{sid} keys={list(stages.keys())}")
        for k in STAGE_KEYS:
            st = stages.get(k) or {}
            if not (st.get("startsSvg") and st.get("viewBox") == "0 0 46 46" and st.get("form") == k
                    and st.get("label") == STAGE_LABELS[k] and st.get("sway") == STAGE_SWAY[k]
                    and st.get("len", 0) > 120):
                stage_problems.append(f"{sid}.{k} {st}")
    check("每种花 4 形态齐全：viewBox=0 0 46 46、data-form 对应、label 正确、sway 仅苞/花", not stage_problems, "; ".join(stage_problems[:3]))
    new_stage_bad = []
    for sid in NEW_SPECIES:
        stages = api["species"][sid]["stages"]
        for k in STAGE_KEYS:
            st = stages[k]
            if st.get("hasIdAttr") or st.get("hasGradRef"):
                new_stage_bad.append(f"{sid}.{k} id/grad")
        if stages["bloom"].get("hasMiniFlower") is not True:
            new_stage_bad.append(f"{sid}.bloom 缺 data-role=miniFlower")
        if stages["bud"].get("hasMiniFlower") is True:
            new_stage_bad.append(f"{sid}.bud 不应有 miniFlower")
    check(
        "新增 25 种顶栏 4 形态：全部纯色无 id / 无 url(# 渐变引用（赏花 bv- 命名空间可安全替换），盛放形态含 data-role=\"miniFlower\"、花苞形态不含",
        not new_stage_bad,
        "; ".join(new_stage_bad[:6]),
    )
    render_problems = []
    for r in api["renders"]:
        if not (r["retOk"] and r["species"] == r["id"] and r["stage"] == r["key"]
                and r["aria"] == expected_aria(r["id"], r["key"])
                and r["viewBox"] == "0 0 46 46" and r["form"] == r["key"]
                and r["layers"] == 0 and r["sway"] == STAGE_SWAY[r["key"]]
                and abs(r["artW"] - 30) <= 0.5 and abs(r["artH"] - 30) <= 0.5):
            render_problems.append(str(r))
    check("30 种 × 4 形态顶栏渲染：aria/形态/sway/30×30 画布（46×46 viewBox）全部正确", len(api["renders"]) == 120 and not render_problems, "; ".join(render_problems[:2]))
    # 顶栏迷你图标几何审计（与 CI scripts/test_bloom_entry_icons.mjs 同口径）：
    # 全部 4 形态落在 46×46 内；盛放花头唯一 data-role=miniFlower 居中、归一尺寸、贴茎顶、
    # 内部无二次 translate(23,…)；kit 花苞带 data-role=miniBud 且同样本地原点绘制。
    icon_audit = page.evaluate(r"""async () => {
      const m = await import('/js/bloom.js');
      const host = document.createElement('div');
      host.style.cssText = 'position:absolute;left:-10000px;top:0;width:2400px;';
      document.body.appendChild(host);
      const problems = [];
      const records = [];
      const bboxInVb = (el, svg) => {
        const bb = el.getBBox();
        const mm = svg.getCTM().inverse().multiply(el.getCTM());
        const xs = [], ys = [];
        for (const [x, y] of [[bb.x, bb.y], [bb.x + bb.width, bb.y], [bb.x, bb.y + bb.height], [bb.x + bb.width, bb.y + bb.height]]) {
          xs.push(mm.a * x + mm.c * y + mm.e);
          ys.push(mm.b * x + mm.d * y + mm.f);
        }
        return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys), cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2 };
      };
      try {
        for (const [id, sp] of Object.entries(m.SPECIES)) {
          for (const k of ['seed', 'sprout', 'bud', 'bloom']) {
            const cell = document.createElement('div');
            cell.style.cssText = 'display:inline-block;width:92px;height:92px;';
            cell.innerHTML = sp.stages[k].svg;
            host.appendChild(cell);
            const svg = cell.querySelector('svg');
            if (!svg || svg.getAttribute('viewBox') !== '0 0 46 46') { problems.push(id + '.' + k + ' svg/viewBox'); continue; }
            const b = svg.getBBox();
            const eps = 0.05;
            if (b.x < -eps || b.y < -eps || b.x + b.width > 46 + eps || b.y + b.height > 46 + eps) {
              problems.push(id + '.' + k + ' 越界(' + b.x.toFixed(1) + ',' + b.y.toFixed(1) + ',' + (b.x + b.width).toFixed(1) + ',' + (b.y + b.height).toFixed(1) + ')');
            }
            const flowers = svg.querySelectorAll('[data-role="miniFlower"]');
            const buds = svg.querySelectorAll('[data-role="miniBud"]');
            records.push({ id, k, flowers: flowers.length, buds: buds.length });
            if (k === 'bloom') {
              if (flowers.length !== 1) { problems.push(id + '.bloom miniFlower×' + flowers.length); continue; }
              const fl = flowers[0];
              const tf = fl.getAttribute('transform') || '';
              if (!/^translate\(23(?:\.\d+)?,\s*[\d.]+\)\s+scale\([\d.]+\)$/.test(tf)) problems.push(id + '.bloom 外定位=' + tf);
              if (/translate\(\s*23\s*,/.test(fl.innerHTML)) problems.push(id + '.bloom 内部绝对 translate(23,…)');
              const h = bboxInVb(fl, svg);
              if (h.w < 12 || h.w > 32) problems.push(id + '.bloom 宽=' + h.w.toFixed(1));
              if (h.h < 14 || h.h > 31) problems.push(id + '.bloom 高=' + h.h.toFixed(1));
              if (Math.abs(h.cx - 23) > 2.5) problems.push(id + '.bloom 中心x=' + h.cx.toFixed(1));
              if (h.cy < 11 || h.cy > 25) problems.push(id + '.bloom 中心y=' + h.cy.toFixed(1));
              if (h.y < 2 || h.y > 11.8) problems.push(id + '.bloom 顶=' + h.y.toFixed(1));
              if (h.bottom < 19 || h.bottom > 36) problems.push(id + '.bloom 底=' + h.bottom.toFixed(1));
              if (h.x < 4 || h.right > 42) problems.push(id + '.bloom 横向=' + h.x.toFixed(1) + '..' + h.right.toFixed(1));
            }
            if (k === 'bud') {
              if (flowers.length !== 0) problems.push(id + '.bud 不应含 miniFlower');
              if (buds.length > 1) problems.push(id + '.bud miniBud×' + buds.length);
              if (buds.length === 1) {
                const bd = buds[0];
                const tf = bd.getAttribute('transform') || '';
                if (!/^translate\(23(?:\.\d+)?,\s*[\d.]+\)$/.test(tf)) problems.push(id + '.bud 外定位=' + tf);
                if (/translate\(\s*23\s*,/.test(bd.innerHTML)) problems.push(id + '.bud 内部绝对 translate(23,…)');
                const bb = bboxInVb(bd, svg);
                if (bb.x < 2 || bb.right > 44) problems.push(id + '.bud 横向=' + bb.x.toFixed(1) + '..' + bb.right.toFixed(1));
                if (bb.y < 1.2 || bb.bottom > 32) problems.push(id + '.bud 纵向=' + bb.y.toFixed(1) + '..' + bb.bottom.toFixed(1));
                if (Math.abs((bb.x + bb.right) / 2 - 23) > 2.5) problems.push(id + '.bud 中心x=' + ((bb.x + bb.right) / 2).toFixed(1));
              }
            }
          }
        }
      } finally {
        host.remove();
      }
      return { count: records.length, flowerOk: records.filter((r) => r.k === 'bloom' && r.flowers === 1).length, budOk: records.filter((r) => r.k === 'bud' && r.buds === 1).length, problems };
    }""")
    check(
        "30 种 × 4 形态顶栏迷你图标几何审计：全部落在 46×46 内；盛放花头居中/归一尺寸/贴茎顶且无二次平移；kit 花苞本地原点绘制",
        icon_audit["count"] >= 120 and icon_audit["flowerOk"] == icon_audit["count"] // 4 and icon_audit["budOk"] >= 25 and not icon_audit["problems"],
        f"count={icon_audit['count']} flowerOk={icon_audit['flowerOk']} budOk={icon_audit['budOk']} problems={'; '.join(icon_audit['problems'][:4])}",
    )
    refresh_bloom(page)
    check(
        "注册表渲染后恢复真实状态（当前植株种子形态）",
        wait_entry(page, lambda e: e["species"] == ext_species and e["stage"] == "seed", "恢复入口"),
    )

    # 新 25 种批量离屏 probe（一次 evaluate 跑完，不依赖花房打开/关闭）：
    #   · 0..30 每个整数养分采样：plantSig 相邻必变、16..30 flowerSig 相邻必变（无死区）
    #   · 关键帧 0/5/8/15/16/22/23/24/25/27/30：花头窗口、壳/花心实体交接、固定周向角、分层错峰、
    #     叶数/叶路径数/叶形类名/花瓣数/小花数、单双子叶出芽分化、无实体半透明/无 id/不越界
    NEW_PROBE_JS = r"""async (ids) => {
      const m = await import('/js/bloom.js');
      const out = { probes: {}, sigErrors: [], afterDispose: null };
      const FRAMES = [0, 5, 8, 15, 16, 22, 23, 24, 25, 27, 30];
      for (const id of ids) {
        const probe = m.createBloomProbe(id);
        try {
          const frames = {};
          for (const n of FRAMES) {
            const s = probe.sample(n, 0);
            frames[n] = {
              flowerDisplay: s.flowerDisplay,
              shellDisplay: s.shellDisplay,
              coreDisplay: s.coreDisplay,
              shellNums: s.shellNums,
              coreNums: s.coreNums,
              solidOpacityBad: s.solidOpacityBad,
              leafLayerBad: s.leafLayerBad,
              overflow: s.overflow,
              flowerBox: s.flowerBox,
              leafDs: s.leafDs,
              leafPathCounts: s.leafPathCounts,
              hasCotyl: s.hasCotyl,
              hasTip: s.hasTip,
              hasSpear: s.hasSpear,
              petalCount: s.petalCount,
              floretCount: s.floretCount,
              calyxCount: s.calyxCount,
              idCount: s.idCount,
              leafCount: s.leafCount,
              leafClass: s.leafClass,
              petals: s.flowerDisplay === 'inline' ? s.petals.map((p) => ({
                layer: p.layer, angle: p.angle, transform: p.transform, open: p.open, floret: p.floret,
              })) : [],
            };
          }
          let prevSig = null;
          let prevFlower = null;
          for (let n = 0; n <= 30; n++) {
            const s = probe.sample(n, 0);
            if (n > 0 && s.plantSig === prevSig) out.sigErrors.push(id + '.plant@' + n);
            prevSig = s.plantSig;
            if (n >= 16) {
              if (n > 16 && s.flowerSig === prevFlower) out.sigErrors.push(id + '.flower@' + n);
              prevFlower = s.flowerSig;
            }
          }
          out.probes[id] = frames;
        } finally {
          probe.dispose();
        }
      }
      out.afterDispose = document.querySelectorAll('#bl-flower, [data-bloom-probe]').length;
      return out;
    }"""
    probe = page.evaluate(NEW_PROBE_JS, NEW_SPECIES)
    probe_bad = list(probe.get("sigErrors") or [])
    if probe.get("afterDispose") != 0:
        probe_bad.append(f"probe 清理不彻底 afterDispose={probe.get('afterDispose')}")
    probe_raw = probe.get("probes") or {}
    for sid in NEW_SPECIES:
        raw_fr = probe_raw.get(sid) or {}
        fr = {int(k): v for k, v in raw_fr.items()}
        mono = sid in NEW_MONOCOTS
        exp_leaf = NEW_LEAF_COUNTS[sid]
        exp_paths = [6] if sid in NEW_SHEATH else [5]
        for n in (0, 5, 8, 15, 16, 22, 23, 24, 25, 27, 30):
            f_ = fr.get(n)
            if not f_:
                probe_bad.append(f"{sid}@{n} missing")
                continue
            if f_["solidOpacityBad"]:
                probe_bad.append(f"{sid}@{n} solidOpacityBad={f_['solidOpacityBad'][:2]}")
            if f_["leafLayerBad"]:
                probe_bad.append(f"{sid}@{n} leafLayerBad={f_['leafLayerBad'][:2]}")
            ov = f_["overflow"]
            if n == 30:
                if not ov or max(ov.get(k, 99) for k in ("l", "r", "t", "b")) > 1:
                    probe_bad.append(f"{sid}@{n} overflow={ov}")
            elif ov is not None and max(ov.get(k, 99) for k in ("l", "r", "t", "b")) > 1:
                probe_bad.append(f"{sid}@{n} overflow={ov}")
            fb = f_["flowerBox"]
            if n <= 15:
                if fb is not None:
                    probe_bad.append(f"{sid}@{n} 花头隐藏时不应有 flowerBox={fb}")
            else:
                if fb is None or min(fb.get(k, -999) for k in ("l", "r", "t", "b")) < -1:
                    probe_bad.append(f"{sid}@{n} flowerBox={fb}")
            if f_["idCount"] != 0:
                probe_bad.append(f"{sid}@{n} idCount={f_['idCount']}")
            if f_["leafCount"] != exp_leaf or f_["leafPathCounts"] != exp_paths:
                probe_bad.append(f"{sid}@{n} leaf={f_['leafCount']}/{f_['leafPathCounts']} want={exp_leaf}/{exp_paths}")
            if f_["leafClass"] != f"bl-leaf bl-leaf--{sid}":
                probe_bad.append(f"{sid}@{n} leafClass={f_['leafClass']}")
            if f_["hasCotyl"] is not (not mono) or f_["hasTip"] is not (not mono) or f_["hasSpear"] is not mono:
                probe_bad.append(f"{sid}@{n} sprout={f_['hasCotyl']}/{f_['hasTip']}/{f_['hasSpear']}")
            if f_["petalCount"] != NEW_PETAL_COUNTS[sid]:
                probe_bad.append(f"{sid}@{n} petalCount={f_['petalCount']}")
            if f_["floretCount"] != NEW_FLORET_COUNTS.get(sid, 0):
                probe_bad.append(f"{sid}@{n} floretCount={f_['floretCount']}")
            want_disp = "none" if n <= 15 else "inline"
            if f_["flowerDisplay"] != want_disp:
                probe_bad.append(f"{sid}@{n} flowerDisplay={f_['flowerDisplay']}")
            if f_["flowerDisplay"] == "inline":
                for pt_ in f_["petals"]:
                    mo = re.match(r"^rotate\((-?\d+(?:\.\d+)?)\)", pt_["transform"].strip())
                    if not mo or abs(float(mo.group(1)) - float(pt_["angle"])) > 0.012:
                        probe_bad.append(f"{sid}@{n} angle a={pt_['angle']} tr={pt_['transform'][:42]}")
                        break
        if not (all(n in fr for n in (22, 23, 24, 25, 27, 30))
                and fr[22]["shellDisplay"] == "inline" and fr[23]["shellDisplay"] == "inline"
                and all(fr[n]["shellDisplay"] == "none" for n in (24, 25, 27, 30))
                and fr[22]["shellNums"] != fr[23]["shellNums"]):
            probe_bad.append(f"{sid} shell {[(n, (fr.get(n) or {}).get('shellDisplay'), (fr.get(n) or {}).get('shellNums')) for n in (22, 23, 24)]}")
        cn = [((fr.get(n) or {}).get("coreNums") or [None])[0] for n in (25, 27, 30)]
        if not (all((fr.get(n) or {}).get("coreDisplay") == "none" for n in (16, 22, 23, 24))
                and all((fr.get(n) or {}).get("coreDisplay") == "inline" for n in (25, 27, 30))
                and all(v is not None for v in cn) and cn[0] < cn[1] < cn[2]):
            probe_bad.append(f"{sid} core disp={[(n, (fr.get(n) or {}).get('coreDisplay')) for n in (24, 25, 27, 30)]} nums={cn}")
        for n in (23, 24, 25, 27):
            groups = {}
            for pt_ in (fr.get(n) or {}).get("petals", []):
                gkey = pt_["floret"] or "single"
                lay = str(pt_["layer"])
                val = float(pt_["open"])
                groups.setdefault(gkey, {})
                groups[gkey][lay] = max(groups[gkey].get(lay, 0.0), val)
            for gkey, glays in groups.items():
                if "0" not in glays or "1" not in glays:
                    probe_bad.append(f"{sid}@{n} group {gkey} missing layer {glays}")
                elif glays["1"] > glays["0"] + 1e-9:
                    probe_bad.append(f"{sid}@{n} 层序反转 {gkey} {glays}")
            if n == 25 and not any(glays.get("0", 0) > glays.get("1", 0) + 0.01 for glays in groups.values()):
                probe_bad.append(f"{sid}@25 无外层先开错峰 {list(groups.items())[:2]}")
            if n == 27 and not all(glays.get("0", 0) >= glays.get("1", 0) - 1e-9 for glays in groups.values()):
                probe_bad.append(f"{sid}@27 外层应>=内层")
    check(
        "新增 25 种离屏 probe（0/5/8/15/16/22–25/27/30 帧）：0→30 每相邻整数 plantSig 均变、16→30 flowerSig 均变；16 起花头实体出现、22/23 苞壳实色→24 实体隐藏、25 起花心实色并逐档长大；固定周向角=data-angle、外层先开内层后开错峰；叶数/叶路径数（含鞘 6）/叶形类名/花瓣数/小花数与花种配置一致；单子叶只有卷叶尖、双子叶只有顶芽+子叶；全程无实体半透明、无 id、花头与植株在 390×560 探针内不越界；dispose 后无残留",
        not probe_bad,
        "; ".join(probe_bad[:8]),
    )

    # 5 种花养分档位打开花房：植株不越出舞台、无横向滚动、信息区在视口内
    # 每档要付出 2 次真实 HTTP 往返（改库 PATCH + 页面刷新 GET），慢网络下单次 RTT ~0.5s：
    # 档位取「断言真正依赖的关键帧」而不是全整数扫描（0 与玫瑰 8 由第 14 节 1→30 真实点击 sweep 覆盖）。
    # 每种花都覆盖 5/16/22/23/25/27/30；玫瑰另含 24/26（开瓣交接与花心渐大），
    # 百合另含 26（花蕊伸出首帧），桔梗另含 24（气球苞压扁中段）；郁金香/向日葵/百合/桔梗另含 15（顶芽/卷叶尖贴茎顶末档）。
    ROSE_SWEEP_KEYS = (5, 16, 22, 23, 24, 25, 26, 27, 30)
    COMMON_SWEEP_KEYS = (5, 15, 16, 22, 23, 25, 27, 30)
    SWEEP_KEYS_BY_SPECIES = {
        "rose": ROSE_SWEEP_KEYS,
        "tulip": COMMON_SWEEP_KEYS,
        "sunflower": COMMON_SWEEP_KEYS,
        "lily": (5, 15, 16, 22, 23, 25, 26, 27, 30),
        "bellflower": (5, 15, 16, 22, 23, 24, 25, 27, 30),
    }
    # 各花实际采集到的细节关键帧（子集与 SWEEP_KEYS_BY_SPECIES 一致）
    DETAIL_BY_SPECIES = {
        "rose": (22, 23, 24, 25, 26, 27, 30),
        "lily": (22, 23, 25, 26, 27, 30),
        "sunflower": (22, 23, 25, 27, 30),
        "bellflower": (22, 23, 24, 25, 27, 30),
        "tulip": (22, 23, 25, 27, 30),
    }
    PROF_JS = r"""() => {
      const stage = document.querySelector('.bloom-stage');
      const svg = stage && stage.querySelector('.bloom-stage__svg');
      if (!svg) return null;
      const q = (s) => svg.querySelector(s);
      const disp = (id) => { const el = q('#' + id); return el ? (el.getAttribute('display') || '') : null; };
      const leaves = [...svg.querySelectorAll('#bl-leaves .bl-leaf, #bl-leaves .bl-leaflet')];
      const firstDs = [...new Set(leaves.map((l) => { const p = l.querySelector('path'); return p ? (p.getAttribute('d') || '') : ''; }))];
      const leafPaths = leaves.map((l) => l.querySelectorAll('path').length);
      const petGroup = q('#bl-petioles');
      const layerCls = ['bl-leaf__outline', 'bl-leaf__base', 'bl-leaf__lo', 'bl-leaf__light', 'bl-leaf__midrib'];
      const layerBad = [];
      for (const l of leaves) {
        const kids = [...l.children];
        for (const cls of layerCls) {
          const els = kids.filter((c) => (c.getAttribute('class') || '') === cls);
          if (els.length !== 1) layerBad.push(cls + '=' + els.length);
          else if ((els[0].getAttribute('data-layer') || '') !== cls.replace('bl-leaf__', '')) layerBad.push(cls + ':layer');
        }
        if (kids.some((c) => (c.getAttribute('class') || '').indexOf('bl-leaf__') === 0 && !layerCls.includes(c.getAttribute('class')))) layerBad.push('extra');
      }
      const l0 = leaves[0] || null;
      const lightEl = l0 ? l0.querySelector('.bl-leaf__light') : null;
      const midEl = l0 ? l0.querySelector('.bl-leaf__midrib') : null;
      return {
        hasCotyl: !!q('#bl-cotyl'),
        cotylDisplay: disp('bl-cotyl'),
        hasTip: !!q('#bl-tip'),
        tipDisplay: disp('bl-tip'),
        hasSpear: !!q('#bl-spear'),
        spearDisplay: disp('bl-spear'),
        flowerDisplay: disp('bl-flower'),
        leafClass: leaves.length ? (leaves[0].getAttribute('class') || '') : '',
        leafCount: leaves.length,
        leafletCount: svg.querySelectorAll('#bl-leaves .bl-leaflet').length,
        leafShapeDs: firstDs,
        leafPathCounts: [...new Set(leafPaths)],
        leafHostCount: leaves.length,
        layerBad,
        lightFill: lightEl ? lightEl.getAttribute('fill') : null,
        lightStroke: lightEl ? lightEl.getAttribute('stroke') : null,
        midFill: midEl ? midEl.getAttribute('fill') : null,
        midD: midEl ? (midEl.getAttribute('d') || '') : '',
        hasOldVein: l0 ? !!l0.querySelector('.bl-leaf__veins, .bl-leaf__vein, .bl-leaf__gloss') : false,
        petioleNodes: petGroup ? petGroup.children.length : 0,
        petiolePaths: svg.querySelectorAll('#bl-petioles path').length,
        thorns: svg.querySelectorAll('#bl-thorns .bl-thorn').length,
        thornsShown: [...svg.querySelectorAll('#bl-thorns .bl-thorn')].filter((g) => (g.getAttribute('display') || '') !== 'none').length,
      };
    }"""
    # 第 9 节每档只需一次 CDP 往返：改库后在同一次 evaluate 内 refreshBloomState()（其 applySnapshot→syncStage
    # 同步落 DOM）并顺带采集 stage/metrics/prof/detail，省掉逐档 3–4 次独立 evaluate（RTT 高时很可观）。
    def measure(with_refresh, need_prof, need_detail):
        expr = (
            "async () => {"
            + ("const mod = await import('/js/bloom.js'); await mod.refreshBloomState();"
               if with_refresh else "")
            + " const out = { st: (" + STAGE_JS + ")(), m: (" + STAGE_METRICS_JS + ")() };"
            + (" out.prof = (" + PROF_JS + ")();" if need_prof else "")
            + (" out.det = (" + BLOOM_DETAIL_JS + ")();" if need_detail else "")
            + " return out; }"
        )
        return page.evaluate(expr)

    stage_problems = []
    prof_obs = {}
    for sid in EXISTING_SPECIES:
        name = SPECIES_META[sid][0]
        before_count = len(stage_problems)
        keys = SWEEP_KEYS_BY_SPECIES[sid]
        # 每种花只开/关花房一次：花房打开期间改库 + refreshBloomState 会原位重建植株（syncStage → rebuildPlant），
        # 保留多档覆盖的同时省掉关闭等待（总时长需留在 runner 300s 超时内）。
        set_planted(sid, keys[0], 0, True)
        refresh_bloom(page)
        wait_entry(page, lambda e, s=sid: e["species"] == s, f"入口切到 {name}")
        open_stage(page)
        for nutrients in keys:
            target_g = f"{min(1.0, nutrients / 30):.3f}"
            want_aria = f"一株正在生长的{name}"
            need_prof = nutrients in (5, 15, 16, 23)
            need_detail = nutrients in DETAIL_BY_SPECIES[sid]
            if nutrients != keys[0]:
                set_planted(sid, nutrients, 0, True)
                res = measure(True, need_prof, need_detail)
            else:
                res = measure(False, need_prof, need_detail)
            st_n = res.get("st") if res else None
            if not (st_n and st_n["g"] == target_g and st_n["plantAria"] == want_aria):
                # 兜底：若状态落地异步于 evaluate（如动效通道/版本差异），退回显式轮询后重采
                st_n = wait_stage(page, lambda s, n=nutrients: s["g"] == f"{min(1.0, n / 30):.3f}" and s["plantAria"] == f"一株正在生长的{name}", f"{name} g={nutrients}")
                res = measure(False, need_prof, need_detail) or {}
                if res.get("st"):
                    st_n = res["st"]
            m = res.get("m") if res else None
            max_ov = max(m["overflow"].values()) if m else 999
            ok = (
                m is not None and max_ov <= 1 and m["hScroll"] <= 0
                and m["infoWithin"] and m["resWithin"]
                and m["solidOpacityBad"] == []
                and (nutrients != 30 or (
                    bool(st_n) and st_n["archiveActionVisible"] is True
                    and st_n["archiveNoteStampExists"] is False
                ))
            )
            if not ok:
                stage_problems.append(f"{sid}@{nutrients} metrics={m}")
            if need_prof:
                prof_obs.setdefault(sid, {})[f"at{nutrients}"] = res.get("prof")
            if need_detail:
                prof_obs.setdefault(sid, {}).setdefault("bloom", {})[nutrients] = res.get("det")
        close_stage(page)
        wait_entry(page, lambda e, s=sid: e["species"] == s, f"关闭后入口保持 {name}")
        check(
            f"{name} 花房视觉：{len(keys)} 个养分档（{'/'.join(map(str, keys))}）均不溢出舞台、无横向滚动、信息区与资源栏在视口内、实体无 0<opacity<1"
            + ("、满 30 主按钮可见且点击前无预置印章" if 30 in keys else ""),
            len(stage_problems) == before_count,
            "; ".join(stage_problems[before_count:]),
        )
    # 新 25 种真实舞台满 30 养分：390 与 360 宽均不溢出、无横向滚动、信息区/资源栏在视口内、主按钮可见
    new_stage_bad = []
    open_stage(page)
    for sid in NEW_SPECIES:
        name = SPECIES_META[sid][0]
        set_planted(sid, 30, 0, True)
        res = measure(True, False, False) or {}
        st_n = res.get("st")
        if not (st_n and st_n["g"] == "1.000" and st_n["plantAria"] == f"一株正在生长的{name}"):
            st_n = wait_stage(
                page,
                lambda s, nm=name: s["g"] == "1.000" and s["plantAria"] == f"一株正在生长的{nm}",
                f"{name} 满 30",
            )
            res = measure(False, False, False) or {}
            if res.get("st"):
                st_n = res["st"]
        m = res.get("m")
        if not (st_n and m and m["hScroll"] <= 0 and m["infoWithin"] and m["resWithin"]
                and m["solidOpacityBad"] == [] and max(m["overflow"].values()) <= 1
                and st_n["archiveActionVisible"] is True and st_n["archiveNoteStampExists"] is False
                and st_n["stageHScroll"] <= 0
                and st_n["gardenRect"]["left"] >= -0.5 and st_n["gardenRect"]["right"] <= 390.5):
            new_stage_bad.append(f"{sid}@390 st={st_n} m={m}")
        page.set_viewport_size({"width": 360, "height": 844})
        page.wait_for_timeout(150)
        res360 = measure(False, False, False) or {}
        st_360, m_360 = res360.get("st"), res360.get("m")
        if not (st_360 and m_360 and m_360["hScroll"] <= 0 and m_360["infoWithin"] and m_360["resWithin"]
                and m_360["solidOpacityBad"] == [] and max(m_360["overflow"].values()) <= 1
                and st_360["archiveActionVisible"] is True and st_360["archiveNoteStampExists"] is False
                and st_360["stageHScroll"] <= 0
                and st_360["gardenRect"]["left"] >= -0.5 and st_360["gardenRect"]["right"] <= 360.5):
            new_stage_bad.append(f"{sid}@360 st={st_360} m={m_360}")
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(150)
    close_stage(page)
    check(
        "新增 25 种真实舞台满 30 养分（390 与 360 宽）：植株/花头不溢出舞台、无横向滚动、信息区与资源栏在视口内、实体无 0<opacity<1、主按钮可见且无预置印章",
        not new_stage_bad,
        "; ".join(new_stage_bad[:5]),
    )
    # 写实分层开瓣：固定周向角 / 分层错峰 / 苞壳花萼气球苞花蕊花心显示窗口（22–30 关键帧）
    def _nums(txt):
        return [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", txt or "")]

    def _by(items, key, val):
        return [it for it in items if str(it.get(key)) == str(val)]

    def _avg(xs):
        return sum(xs) / len(xs) if xs else 0.0

    def _petal_metrics(p):
        nums = p["nums"]
        return {"tilt": nums[3] if len(nums) > 3 else None,
                "y": nums[2] if len(nums) > 2 else None,
                "kx": nums[-2] if len(nums) >= 2 else None,
                "ky": nums[-1] if len(nums) >= 1 else None}

    def _fixed_layers(det, label):
        """固定周向角花朵：所有花瓣第一段 rotate 恒等于 data-angle / 全程实体可见。"""
        bad = []
        for n, d in sorted(det.items()):
            if not d or d["flowerDisplay"] == "none":
                bad.append(f"{label}@{n} 花头未显示")
                continue
            for p in d["petals"]:
                ang = float(p["angle"])
                if p["display"] == "none":
                    bad.append(f"{label}@{n} 花瓣 display none angle={ang}")
                if len(p["nums"]) < 4 or abs(p["nums"][0] - ang) > 0.012:
                    bad.append(f"{label}@{n} 花瓣周向角漂移 data-angle={ang} rot={p['nums'][:1]}")
        return bad

    bloom_bad = []
    rose_det = DETAIL_BY_SPECIES["rose"]
    rose_b = prof_obs["rose"]["bloom"]
    bloom_bad += _fixed_layers(rose_b, "rose")
    exp_rose = {"0": [0, 72, 144, 216, 288], "1": [36, 108, 180, 252, 324], "2": [22, 112, 202, 292]}
    for li in ("0", "1", "2"):
        got = sorted(round(float(p["angle"])) % 360 for p in _by(rose_b[30]["petals"], "layer", li))
        if got != sorted(exp_rose[li]):
            bloom_bad.append(f"rose layer{li} angles={got}")
    if len(rose_b[30]["petals"]) != 14:
        bloom_bad.append(f"rose petals={len(rose_b[30]['petals'])}")
    r23 = {li: [_petal_metrics(p) for p in _by(rose_b[23]["petals"], "layer", li)] for li in ("0", "1", "2")}
    if not (_avg([m["tilt"] for m in r23["0"]]) > _avg([m["tilt"] for m in r23["1"]]) + 5
            and abs(_avg([m["tilt"] for m in r23["1"]]) + 58) <= 0.05
            and abs(_avg([m["tilt"] for m in r23["2"]]) + 66) <= 0.05):
        bloom_bad.append(f"rose@23 外层先开错峰异常 {r23}")
    for n in (24, 25, 30):
        layers = {li: [_petal_metrics(p) for p in _by(rose_b[n]["petals"], "layer", li)] for li in ("0", "1", "2")}
        t0, t1, t2 = (_avg([m["tilt"] for m in layers[li]]) for li in ("0", "1", "2"))
        y0, y1, y2 = (_avg([m["y"] for m in layers[li]]) for li in ("0", "1", "2"))
        if not (t0 > t1 > t2 and y0 < y1 < y2):
            bloom_bad.append(f"rose@{n} 外>中>内错峰不成立 tilt={t0:.2f}/{t1:.2f}/{t2:.2f} y={y0:.2f}/{y1:.2f}/{y2:.2f}")
    if not (rose_b[22]["roseShell"]["display"] == "inline" and rose_b[23]["roseShell"]["display"] == "inline"
            and rose_b[24]["roseShell"]["display"] == "none"
            and all(rose_b[n]["roseShell"]["display"] == "none" for n in (25, 26, 27, 30))
            and rose_b[23]["roseShell"]["transform"] != rose_b[22]["roseShell"]["transform"]
            and rose_b[23]["roseShellHiDisplay"] == "inline" and rose_b[24]["roseShellHiDisplay"] == "none"):
        bloom_bad.append(f"rose 苞壳交接异常 22={rose_b[22]['roseShell']} 23={rose_b[23]['roseShell']} 24={rose_b[24]['roseShell']}")
    if not (all(rose_b[n]["roseCore"]["display"] == "none" for n in (22, 23, 24))
            and all(rose_b[n]["roseCore"]["display"] == "inline" for n in (25, 26, 27, 30))
            and strict_inc([rose_b[n]["roseCore"]["nums"][0] for n in (25, 26, 27, 30)])
            and rose_b[30]["roseCore"]["nums"][0] > 0.9):
        bloom_bad.append(f"rose 花心露出异常 {[(n, rose_b[n]['roseCore']['display'], rose_b[n]['roseCore']['nums'][:1]) for n in rose_det]}")
    # 花萼：0° 萼片转角恒 0；取 144° 萼片看实色开合（22 收拢 → 23 外展 → 30 终态转 144°/下移 2/缩到 0.75）
    sep22, sep23, sep30 = (_nums(rose_b[n]["sepals"][2]) for n in (22, 23, 30))
    if not (len(rose_b[30]["sepals"]) == 5 and abs(_nums(rose_b[30]["sepals"][0])[0]) < 1e-6
            and abs(sep22[0] - 103.68) < 0.05 and sep23[0] > sep22[0] + 1.0
            and abs(sep30[0] - 144) < 0.05 and abs(sep30[2] + 2) < 0.01 and abs(sep30[3] - 0.75) < 0.01):
        bloom_bad.append(f"rose 花萼实色外展异常 22={sep22} 23={sep23} 30={sep30}")

    # —— 百合：6 片固定 0/60/120/180/240/300° 外轮略先内轮略后；花蕊 26 起露出 ——
    lily_det = DETAIL_BY_SPECIES["lily"]
    lily_b = prof_obs["lily"]["bloom"]
    bloom_bad += _fixed_layers(lily_b, "lily")
    l30 = lily_b[30]["petals"]
    outer_l = sorted(round(float(p["angle"])) % 360 for p in _by(l30, "whorl", "outer"))
    inner_l = sorted(round(float(p["angle"])) % 360 for p in _by(l30, "whorl", "inner"))
    if not (len(l30) == 6 and outer_l == [0, 120, 240] and inner_l == [60, 180, 300]):
        bloom_bad.append(f"lily 外/内轮角度异常 outer={outer_l} inner={inner_l}")
    for n in (23, 25, 26):
        outer_p = [_petal_metrics(p) for p in _by(lily_b[n]["petals"], "whorl", "outer")]
        inner_p = [_petal_metrics(p) for p in _by(lily_b[n]["petals"], "whorl", "inner")]
        ot, it = _avg([m["tilt"] for m in outer_p]), _avg([m["tilt"] for m in inner_p])
        oy, iy = _avg([m["y"] for m in outer_p]), _avg([m["y"] for m in inner_p])
        # 23–25：外轮外翻角更开（tilt 更大）、径向更远；26 内轮外翻角追上后，外轮径向仍更远
        if not ((n <= 25 and ot > it + 0.5 and oy < iy - 0.2) or (n == 26 and oy < iy - 0.2)):
            bloom_bad.append(f"lily@{n} 外轮先于内轮错峰异常 tilt={ot:.2f}/{it:.2f} y={oy:.2f}/{iy:.2f}")
    lily_st_hide = all(lily_b[n]["stamens"][i]["display"] == "none" for n in (22, 23, 25) for i in range(5))
    lily_st_show = all(lily_b[n]["stamens"][i]["display"] != "none" for n in (26, 27, 30) for i in range(5))
    lily_ang_ok = all(
        abs(lily_b[n]["stamens"][i]["nums"][0] - float(lily_b[n]["stamens"][i]["angle"])) <= 0.012
        for n in (26, 27, 30) for i in range(5)
    )
    lily_scale = [lily_b[n]["stamens"][0]["nums"][1] for n in lily_det if n >= 26]
    if not (lily_st_hide and lily_st_show and lily_ang_ok and strict_inc(lily_scale)
            and lily_b[22]["pistilDisplay"] == "none" and lily_b[26]["pistilDisplay"] != "none"
            and lily_b[27]["pistilDisplay"] != "none" and lily_b[30]["pistilDisplay"] != "none"
            and strict_inc([_nums(lily_b[n]["pistilTransform"])[0] for n in lily_det if n >= 26])):
        bloom_bad.append(f"lily 花蕊伸出异常 hide={lily_st_hide} show={lily_st_show} rot={lily_ang_ok} scales={lily_scale}")

    # —— 向日葵：总苞松开 + 外 14 射线先 + 内 12 紧随 + 花盘连续长大；苞壳 22/23 可见 25 起隐藏 ——
    sun_det = DETAIL_BY_SPECIES["sunflower"]
    sun_b = prof_obs["sunflower"]["bloom"]
    bloom_bad += _fixed_layers(sun_b, "sunflower")
    s30 = sun_b[30]["petals"]
    exp_sun_outer = sorted(round(i * 360 / 14, 2) % 360 for i in range(14))
    exp_sun_inner = sorted(round(15 + i * 30, 2) % 360 for i in range(12))
    if not (len(s30) == 26
            and sorted(round(float(p["angle"]), 2) % 360 for p in _by(s30, "layer", "outer")) == exp_sun_outer
            and sorted(round(float(p["angle"]), 2) % 360 for p in _by(s30, "layer", "inner")) == exp_sun_inner):
        bloom_bad.append("sunflower 26 射线角度/层数异常")
    for n in (23, 25, 27):
        outer_p = [_petal_metrics(p) for p in _by(sun_b[n]["petals"], "layer", "outer")]
        inner_p = [_petal_metrics(p) for p in _by(sun_b[n]["petals"], "layer", "inner")]
        ot, it = _avg([m["tilt"] for m in outer_p]), _avg([m["tilt"] for m in inner_p])
        oy, iy = _avg([m["y"] for m in outer_p]), _avg([m["y"] for m in inner_p])
        if not (ot > it + 0.3 and (n == 27 or oy < iy - 0.1)):
            bloom_bad.append(f"sunflower@{n} 外/内层错峰异常 tilt={ot:.2f}/{it:.2f} y={oy:.2f}/{iy:.2f}")
    cal22 = [_nums(t)[2] for t in sun_b[22]["calyx"]]
    cal23 = [_nums(t)[2] for t in sun_b[23]["calyx"]]
    cal30 = [_nums(t)[2] for t in sun_b[30]["calyx"]]
    cal_spread = [max(abs(v) for v in [_nums(t)[2] for t in sun_b[n]["calyx"]]) for n in sun_det]
    if not (len(cal22) == 5 and cal22 == [-36, -18, 0, 18, 36]
            and max(abs(v) for v in cal23) > 36.5 and cal30 == [-50, -25, 0, 25, 50]
            and all(cal_spread[i + 1] >= cal_spread[i] - 1e-6 for i in range(len(cal_spread) - 1))):
        bloom_bad.append(f"sunflower 总苞松开异常 22={cal22} 23={cal23} 30={cal30} spread={cal_spread}")
    if not (sun_b[22]["sunShell"]["display"] == "inline" and sun_b[23]["sunShell"]["display"] == "inline"
            and all(sun_b[n]["sunShell"]["display"] == "none" for n in (25, 27, 30))
            and sun_b[23]["sunShell"]["transform"] != sun_b[22]["sunShell"]["transform"]):
        bloom_bad.append(f"sunflower 苞壳交接异常 22={sun_b[22]['sunShell']} 23={sun_b[23]['sunShell']} 25={sun_b[25]['sunShell']}")
    sun_disc = [(n, sun_b[n]["sunDisc"]["nums"][0]) for n in sun_det]
    if not (all(sun_b[n]["sunDisc"]["display"] != "none" for n in sun_det)
            and strict_inc([v for _, v in sun_disc]) and sun_b[30]["sunDisc"]["nums"][0] > 1.0):
        bloom_bad.append(f"sunflower 花盘连续长大异常 {sun_disc}")

    # —— 桔梗：5 瓣固定 72° 收拢星形翻开；气球苞 22–24 实色压扁可见、25 起隐藏；花心 27 起露出 ——
    bell_det = DETAIL_BY_SPECIES["bellflower"]
    bell_b = prof_obs["bellflower"]["bloom"]
    bloom_bad += _fixed_layers(bell_b, "bellflower")
    b30 = bell_b[30]["petals"]
    if not (len(b30) == 5 and sorted(round(float(p["angle"])) % 360 for p in b30) == [0, 72, 144, 216, 288]):
        bloom_bad.append("bellflower 5 瓣角度异常")
    bt = [_avg([_petal_metrics(p)["tilt"] for p in bell_b[n]["petals"]]) for n in bell_det if n >= 23]
    by_ = [_avg([_petal_metrics(p)["y"] for p in bell_b[n]["petals"]]) for n in bell_det if n >= 23]
    bk = [_avg([_petal_metrics(p)["kx"] for p in bell_b[n]["petals"]]) for n in bell_det if n >= 23]
    if not (strict_inc(bt) and strict_dec(by_) and strict_inc(bk)):
        bloom_bad.append(f"bellflower 23→30 翻开异常 tilt={bt} y={by_} kx={bk}")
    bb = [(n, bell_b[n]["bellBalloon"]["display"], _nums(bell_b[n]["bellBalloon"]["transform"])) for n in bell_det]
    if not (bell_b[22]["bellBalloon"]["display"] == "inline" and bell_b[23]["bellBalloon"]["display"] == "inline"
            and bell_b[24]["bellBalloon"]["display"] == "inline"
            and all(bell_b[n]["bellBalloon"]["display"] == "none" for n in (25, 27, 30))
            and bell_b[23]["bellBalloon"]["transform"] != bell_b[22]["bellBalloon"]["transform"]
            and bell_b[24]["bellBalloon"]["transform"] != bell_b[23]["bellBalloon"]["transform"]
            and _nums(bell_b[23]["bellBalloon"]["transform"])[3] < _nums(bell_b[22]["bellBalloon"]["transform"])[3] - 0.05
            and _nums(bell_b[24]["bellBalloon"]["transform"])[3] < _nums(bell_b[23]["bellBalloon"]["transform"])[3] - 0.05):
        bloom_bad.append(f"bellflower 气球苞交接异常 {bb}")
    if not (all(bell_b[n]["bellCore"]["display"] == "none" for n in (22, 23, 24, 25))
            and all(bell_b[n]["bellCore"]["display"] == "inline" for n in (27, 30))
            and strict_inc([bell_b[n]["bellCore"]["nums"][0] for n in bell_det if n >= 26])):
        bloom_bad.append(f"bellflower 花心露出异常 {[(n, bell_b[n]['bellCore']['display'], bell_b[n]['bellCore']['nums'][:1]) for n in bell_det]}")

    # —— 郁金香：保持杯形，外瓣 left/right 先外倾、内瓣 center/back 随后 ——
    tul_det = DETAIL_BY_SPECIES["tulip"]
    tul_b = prof_obs["tulip"]["bloom"]
    tw = tul_b[30]["whorlAttrs"] if tul_b.get(30) else []
    if tw.count("outer") != 2 or tw.count("inner") != 2:
        bloom_bad.append(f"tulip whorl 标记异常 {tw}")
    def _tl(d, k):
        v = _nums(d["tulip"][k])
        return {"x": v[0], "y": v[1], "rot": v[2], "sx": v[3], "sy": v[4]}
    t22 = {k: _tl(tul_b[22], k) for k in ("left", "right", "back", "center")}
    t23 = {k: _tl(tul_b[23], k) for k in ("left", "right", "back", "center")}
    t25 = {k: _tl(tul_b[25], k) for k in ("left", "right", "back", "center")}
    t30 = {k: _tl(tul_b[30], k) for k in ("left", "right", "back", "center")}
    if not (all(tul_b[n]["flowerDisplay"] != "none" for n in tul_det)
            and abs(t22["left"]["rot"]) < 0.5 and abs(t22["right"]["rot"]) < 0.5
            and abs(t22["left"]["sx"] - 0.80) < 0.01
            and abs(t22["back"]["y"] - 6.2) < 0.01 and abs(t22["center"]["y"] - 6.0) < 0.01
            and abs(t22["back"]["sx"] - 0.848) < 0.01 and abs(t22["center"]["sx"] - 0.738) < 0.01
            and abs(t23["left"]["rot"]) > 1.5 and abs(t23["right"]["rot"]) > 1.5
            and t23["left"]["sx"] > t22["left"]["sx"] + 0.02
            and abs(t23["back"]["y"] - 6.2) < 0.01 and abs(t23["center"]["y"] - 6.0) < 0.01
            and abs(t23["back"]["sx"] - 0.848) < 0.01 and abs(t23["center"]["sx"] - 0.738) < 0.01
            and abs(t25["left"]["rot"]) > abs(t23["left"]["rot"]) + 2
            and 4.5 < t25["back"]["y"] < 5.6 and 4.5 < t25["center"]["y"] < 5.6
            and t30["back"]["y"] < t25["back"]["y"] and t30["back"]["y"] < 4.01
            and abs(t30["left"]["x"] + 1.0) < 0.01 and abs(t30["right"]["x"] - 1.0) < 0.01
            and abs(t30["left"]["sx"] - 1.0) < 0.01 and abs(t30["back"]["sx"] - 1.09) < 0.015
            and abs(t30["center"]["sx"] - 0.98) < 0.01):
        bloom_bad.append(f"tulip 杯形错峰异常 22={t22} 23={t23} 25={t25} 30={t30}")
    check(
        "写实分层开瓣：玫瑰 14 瓣（外5/中5/内4）+ 百合 6 瓣外轮略先内轮略后 + 向日葵总苞松开/外14内12射线/花盘连续长大 + 桔梗 5 瓣收拢星形翻开 + 郁金香杯形外瓣先倾内瓣随后；固定周向角恒等于 data-angle、外层先内层后错峰、花苞壳/花萼/气球苞/花蕊/花心实体 display 交接且全程实色",
        not bloom_bad,
        "; ".join(bloom_bad[:10]),
    )
    # 5 种叶形 / 叶序 / 出芽方式 DOM 分化
    def layer_ok(o):
        return (
            o["layerBad"] == [] and o["leafHostCount"] > 0
            and o["lightFill"] == "url(#bl-leafHiG)" and o["lightStroke"] is None
            and o["midFill"] == "none" and o["midD"].count("Q") == 1
            and o["hasOldVein"] is False
        )
    pr_bad = []
    r5, r16, r23 = prof_obs["rose"]["at5"], prof_obs["rose"]["at16"], prof_obs["rose"]["at23"]
    # 玫瑰 0/8/15 等其余整数档由第 14 节 1→30 逐档 sweep 覆盖（这里玫瑰开 9 档含开瓣关键帧 24/26）
    if not (r16["leafletCount"] == 15 and "bl-leaflet--rose" in r16["leafClass"]
            and r16["thorns"] == 4 and r16["thornsShown"] == 3
            and r16["hasCotyl"] and r16["hasTip"] and not r16["hasSpear"]
            and r5["cotylDisplay"] == "inline" and r5["tipDisplay"] != "none" and r5["flowerDisplay"] == "none"
            and r16["cotylDisplay"] == "inline" and r16["tipDisplay"] == "none" and r16["flowerDisplay"] != "none"
            and r23["cotylDisplay"] == "inline" and r23["tipDisplay"] == "none" and r23["flowerDisplay"] != "none"
            and r16["layerBad"] == [] and r16["leafHostCount"] == 15
            and r16["lightFill"] == "url(#bl-leafHiG)" and r16["lightStroke"] is None
            and r16["midFill"] == "none" and r16["midD"].count("Q") == 1 and r16["hasOldVein"] is False):
        pr_bad.append(f"rose5={r5} rose16={r16} rose23={r23}")
    for sid in ("tulip", "lily"):
        o5, o15, o16, o23 = (prof_obs[sid]["at5"], prof_obs[sid]["at15"],
                             prof_obs[sid]["at16"], prof_obs[sid]["at23"])
        exp_nodes = {"tulip": 3, "lily": 8}[sid]
        exp_paths = {"tulip": 6, "lily": 5}[sid]  # 郁金香多一片抱茎小鞘
        if not (not o16["hasCotyl"] and o16["hasSpear"] and not o16["hasTip"]
                and ("bl-leaf bl-leaf--" + sid) == o16["leafClass"]
                and o16["leafCount"] == exp_nodes and o16["leafPathCounts"] == [exp_paths]
                and o16["petioleNodes"] == exp_nodes
                and o5["spearDisplay"] == "inline" and o5["flowerDisplay"] == "none"
                and o15["spearDisplay"] == "inline" and o15["flowerDisplay"] == "none"
                and o16["spearDisplay"] == "none" and o16["flowerDisplay"] != "none"
                and o23["spearDisplay"] == "none" and o23["flowerDisplay"] != "none"
                and layer_ok(o16)
                and (sid != "tulip" or o16["petiolePaths"] == 0)
                and (sid != "lily" or o16["petiolePaths"] == exp_nodes * 2)):
            pr_bad.append(f"{sid}5={o5} {sid}15={o15} {sid}16={o16} {sid}23={o23}")
    for sid, nodes in (("sunflower", 5), ("bellflower", 7)):
        o5, o15, o16, o23 = (prof_obs[sid]["at5"], prof_obs[sid]["at15"],
                             prof_obs[sid]["at16"], prof_obs[sid]["at23"])
        if not (o16["hasCotyl"] and o16["hasTip"] and not o16["hasSpear"]
                and ("bl-leaf bl-leaf--" + sid) == o16["leafClass"]
                and o16["leafCount"] == nodes and o16["leafPathCounts"] == [5]
                and o16["petioleNodes"] == nodes and o16["petiolePaths"] == nodes * 2
                and o5["cotylDisplay"] == "inline" and o5["tipDisplay"] != "none" and o5["flowerDisplay"] == "none"
                and o15["cotylDisplay"] == "inline" and o15["tipDisplay"] != "none" and o15["flowerDisplay"] == "none"
                and o16["cotylDisplay"] == "inline" and o16["tipDisplay"] == "none" and o16["flowerDisplay"] != "none"
                and o23["cotylDisplay"] == "inline" and o23["tipDisplay"] == "none" and o23["flowerDisplay"] != "none"
                and layer_ok(o16)):
            pr_bad.append(f"{sid}5={o5} {sid}15={o15} {sid}16={o16} {sid}23={o23}")
    shape_sets = {sid: tuple(sorted(prof_obs[sid]["at16"]["leafShapeDs"])) for sid in EXISTING_SPECIES}
    for sid in NEW_SPECIES:
        shape_sets[sid] = tuple(sorted((probe_raw.get(sid) or {}).get("16", {}).get("leafDs") or []))
    check(
        "30 种叶形 DOM 分化与叶片五层稳定钩子：现有 5 种（玫瑰羽状复叶 5 节×3 小叶+4 刺/郁金香宽带抱茎叶 3 叶 6 路径+无叶柄/百合螺旋细长叶 8 叶/向日葵互生 5 叶/桔梗近对生 7 叶）逐项断言；每片叶 outline/base/lo/light/midrib 各一、light 无描边 url(#bl-leafHiG)、midrib 单条曲线且 fill=none、无旧 gloss/veins；单/双子叶出芽分离且顶芽/卷叶尖 5→15 贴茎顶、16 花苞实体接手、双子叶两片子叶永久保留；30 种叶形路径组合两两互异（含新 25 种）",
        not pr_bad and len(shape_sets) == 30 and len(set(shape_sets.values())) == 30
        and all(len(v) >= 1 for v in shape_sets.values()),
        "; ".join(pr_bad) + " shapes=" + str({k: len(v) for k, v in shape_sets.items()}),
    )
    set_planted("rose", 0, 0, False)
    refresh_bloom(page)

    print("== 10. 新 context 重登一致性（每日登录不重复入账 + 首次引导基线）==", flush=True)
    set_planted("rose", 15, 0, False, water=5, fertilizer=5)
    ledger_login_before = len(get_ledger("login"))
    ctx_fx, page_fx = new_test_context(browser)
    check("新 context 登录成功", login(page_fx, BASE, TEST_USER, TEST_PASSWORD), page_fx.url)
    wait_rpc(page_fx, "bloom_daily_login", 0)
    page_fx.wait_for_timeout(200)
    check(
        "同账号同日重登不重复入账（无「今日登录 · 水滴 +1」提示，水仍 5，login 账本仍 1 条）",
        "今日登录 · 水滴 +1" not in hints(page_fx)
        and get_wallet()["water"] == 5
        and len(get_ledger("login")) == ledger_login_before == 1,
        f"hints={hints(page_fx)} wallet={get_wallet()} ledger={len(get_ledger('login'))}",
    )
    wait_entry(page_fx, lambda e: e["species"] == "rose" and e["stage"] == "sprout", "新 context 入口按真实 g 显示幼苗")
    snap_fx = bloom_snapshot(page_fx)
    book_counts = {b["species"]: b["bloomCount"] for b in snap_fx["book"]}
    check(
        "新 context 快照与库一致：钱包 5/5、玫瑰 15 养分、30 张花谱卡（玫瑰1/郁金香2/其余28种1）、lockedCount=0、无 newUnlock/book_seen_at",
        snap_fx["wallet"] == {"water": 5, "fertilizer": 5}
        and state_core(snap_fx) == {"phase": "planted", "species": "rose", "nutrients": 15, "overflow": 0, "fed": False}
        and len(snap_fx["book"]) == 30 and snap_fx["lockedCount"] == 0
        and "newUnlock" not in snap_fx and "book_seen_at" not in snap_fx["wallet"]
        and book_counts == {s_: (2 if s_ == "tulip" else 1) for s_ in SPECIES_ORDER},
        str(snap_fx),
    )
    hint_base = bloom_hint_record(page_fx)
    check(
        "新 context 首次建立本机引导记录：当前用户 init=true，30 种已盛开一次性全记为已见（entry/card 基线，老花不打扰）",
        hint_base is not None and hint_base["count"] == 1
        and hint_base["rec"]["init"] is True
        and set(hint_base["rec"]["entry"]) == set(SPECIES_ORDER)
        and set(hint_base["rec"]["card"]) == set(SPECIES_ORDER),
        str(hint_base),
    )
    db_wallet = get_wallet()
    db_state = get_state_row()
    check(
        "库内行与快照一致（bloom_wallet water=5/fertilizer=5，bloom_state rose/15/0/false）",
        db_wallet["water"] == 5 and db_wallet["fertilizer"] == 5
        and db_state["phase"] == "planted" and db_state["species"] == "rose"
        and db_state["nutrients"] == 15 and db_state["overflow"] == 0 and db_state["fed"] is False,
        f"wallet={db_wallet} state={db_state}",
    )

    print("== 11. FX 开启路径：风动 / g 平滑 / 特效 / 叠化 / 入谱飞行 / 落土特效 ==", flush=True)
    page_fx.evaluate("""() => {
      localStorage.removeItem('__e2e_fx_off');
      document.documentElement.classList.remove('e2e-stable');
    }""")
    fx_restore = page_fx.evaluate("""() => ({
      stable: document.documentElement.classList.contains('e2e-stable'),
      fxOff: localStorage.getItem('__e2e_fx_off'),
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    })""")
    check(
        "FX 测试前置：已移除 __e2e_fx_off 与 e2e-stable，且非 reduced-motion",
        fx_restore["stable"] is False and fx_restore["fxOff"] is None and fx_restore["reduced"] is False,
        str(fx_restore),
    )
    install_entry_observer(page_fx)
    open_stage(page_fx)
    wait_stage_js(page_fx, "(s) => s.g === '0.500'", desc="FX 花房打开 g=0.500")
    page_fx.wait_for_timeout(200)
    wind1 = page_fx.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    page_fx.wait_for_timeout(350)
    wind2 = page_fx.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    check("FX 开启：花房 rAF 风动在跑（两次采样茎路径不同）", wind1 is not None and wind2 is not None and wind1 != wind2, f"{wind1} vs {wind2}")
    install_g_observer(page_fx)
    install_fx_observer(page_fx)
    rpc_before = rpc_count(page_fx, "bloom_feed")
    page_fx.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page_fx, "bloom_feed", rpc_before)
    wait_state(page_fx, lambda s: s["state"]["nutrients"] == 16 and s["wallet"]["water"] == 4, "FX 水滴后 16 养分")
    wait_entry(page_fx, lambda e: e["stage"] == "bud", "FX 跨阈值顶部切花苞")
    wait_stage_js(page_fx, "(s) => s.g === '0.533'", timeout_ms=5000, desc="FX g 平滑到 0.533")
    fx_seen = wait_until(
        page_fx,
        lambda: "bloom-fx--drop" in fx_log(page_fx) and "bloom-fx--ripple" in fx_log(page_fx),
        timeout_ms=2000, desc="水滴特效元素出现",
    )
    check("FX 开启：水滴浇灌生成 drop/ripple 特效元素，跨阶段额外叠花头 glow 柔光", fx_seen and "bloom-fx--glow" in fx_log(page_fx), str(fx_log(page_fx)[:12]))
    gl = g_log(page_fx)
    check(
        "FX 开启：g 弹簧平滑过渡（MutationObserver 记录到多个中间值，最终落到 0.533）",
        len(gl) >= 3 and gl[-1] == "0.533",
        str(gl[:12]) + " ... len=" + str(len(gl)),
    )
    layer_seen = wait_until(page_fx, lambda: page_fx.evaluate("() => window.__entryLayerMax || 0") >= 2, timeout_ms=1500, desc="顶栏叠化两层出现")
    check("FX 开启：跨阈值顶栏形态切换走两层叠化 + 回弹", layer_seen, str(page_fx.evaluate("() => window.__entryLayerMax")))
    page_fx.wait_for_timeout(400)
    en = entry_snap(page_fx)
    sway_anim = page_fx.evaluate("() => { const el = document.querySelector('#bloomEntryArt .bloom-entry__sway'); return el ? getComputedStyle(el).animationName : 'missing'; }")
    check(
        "FX 叠化结束旧层清理（1 个 svg）、顶栏花苞挂 sway 且动画 bloom-sway 生效",
        en["stage"] == "bud" and en["forms"] == ["bud"] and en["layers"] == 1
        and en["aria"] == expected_aria("rose", "bud") and en["sway"] is True
        and sway_anim == "bloom-sway",
        f"entry={en} swayAnim={sway_anim}",
    )
    # 花肥特效（金色主颗粒 + 6 金粒 + 2 金环 + 星点）；同一阶段（16→19）不跨阶段 ⇒ 不额外出 glow
    reset_fx_log(page_fx)
    rpc_before = rpc_count(page_fx, "bloom_feed")
    page_fx.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page_fx, "bloom_feed", rpc_before)
    wait_state(page_fx, lambda s: s["state"]["nutrients"] == 19 and s["wallet"]["fertilizer"] == 4, "FX 花肥后 19 养分")
    fert_fx = wait_until(
        page_fx,
        lambda: all(("bloom-fx--" + k) in fx_log(page_fx) for k in ("goldmain", "grain", "goldring", "spark")),
        timeout_ms=2000, desc="花肥特效元素出现",
    )
    fx_log_now = fx_log(page_fx)
    grain_n = fx_log_now.count("bloom-fx--grain")
    ring_n = fx_log_now.count("bloom-fx--goldring")
    spark_n = fx_log_now.count("bloom-fx--spark")
    check(
        "FX 开启：花肥浇灌生成 金色主颗粒 + 6 金粒 + 2 金环 + 星点 特效元素（同阶段无 glow），最终 g 平滑到 0.633",
        fert_fx and grain_n == 6 and ring_n == 2 and spark_n >= 4
        and "bloom-fx--goldmain" in fx_log_now and "bloom-fx--glow" not in fx_log_now
        and wait_stage_js(page_fx, "(s) => s.g === '0.633'", timeout_ms=5000, desc="FX g=0.633"),
        str(fx_log_now[:24]),
    )
    # 入谱仪式（动效通道）：点花 → 收束轻颤 + RPC 并发 → 花卡飞向左上花谱 → 书本反馈 → 成功后花笺（动态印章）
    today_fx = local_today(page_fx)
    reset_fx_log(page_fx)
    patch_state(phase="planted", species="rose", nutrients=30, overflow=0, fed=True)
    refresh_bloom(page_fx)
    wait_stage_js(page_fx, "(s) => s.g === '1.000' && s.archiveActionVisible === true", timeout_ms=5000, desc="FX 平滑到满 30 盛放")
    st_fx0 = stage_snap(page_fx)
    check(
        "FX 开启：满 30 主按钮「收进花谱」在信息区底部安全区；点击前无花笺、DOM 无预置印章",
        st_fx0["archiveActionVisible"] is True and st_fx0["archiveActionText"] == "收进花谱"
        and st_fx0["archiveActionInInfo"] is True and st_fx0["archiveBelowGarden"] is True
        and st_fx0["archiveInViewport"] is True and st_fx0["stageHScroll"] <= 0
        and st_fx0["archiveNoteVisible"] is False and st_fx0["archiveNoteStampExists"] is False
        and st_fx0["archiveState"] == "idle",
        str({k: st_fx0[k] for k in ("archiveActionText", "archiveActionVisible", "archiveNoteVisible", "archiveNoteStampExists", "archiveState")}),
    )
    head_before = page_fx.evaluate("() => document.querySelector('#bl-flower').getAttribute('transform') || ''")
    install_fx_observer(page_fx)
    install_flow_observer(page_fx)
    # 采样：#bl-flower transform（收束轻颤多帧）与飞行花卡轨迹（花头 → 左上花谱按钮）
    page_fx.evaluate("""() => {
      window.__headByState = {};
      let frames = 0;
      const tick = () => {
        const h = document.querySelector('#bl-flower');
        const st = document.querySelector('.bloom-stage');
        if (h && st) {
          const k = st.dataset.archiveState || 'idle';
          const v = h.getAttribute('transform') || '';
          const arr = window.__headByState[k] || (window.__headByState[k] = []);
          if (arr.indexOf(v) === -1) arr.push(v);
        }
        frames += 1;
        if (frames < 200) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }""")
    page_fx.evaluate("""() => {
      window.__flyS = [];
      let frames = 0;
      const tick = () => {
        const st = document.querySelector('.bloom-stage');
        const el = st && st.querySelector('.bloom-stage__flycard');
        if (el && st) {
          const sr = st.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          window.__flyS.push({
            x: r.left + r.width / 2 - sr.left, y: r.top + r.height / 2 - sr.top,
            w: r.width, h: r.height, op: parseFloat(getComputedStyle(el).opacity),
          });
        }
        frames += 1;
        if (frames < 240) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }""")
    rpc_before = rpc_count(page_fx, "bloom_archive")
    page_fx.locator('[data-role="archiveAction"]').click()
    wait_rpc(page_fx, "bloom_archive", rpc_before)
    wait_stage_js(
        page_fx,
        "(s) => s.archiveNoteVisible === true && s.archiveState === 'note'",
        timeout_ms=8000, desc="FX 入谱花笺出现",
    )
    st_note = stage_snap(page_fx)
    head_note = page_fx.evaluate("() => document.querySelector('#bl-flower').getAttribute('transform') || ''")
    head_by_state = page_fx.evaluate("() => window.__headByState || {}")
    fly_s = page_fx.evaluate("() => (window.__flyS || []).slice()")
    fl_fx = flow_log(page_fx)
    fx_now = fx_log(page_fx)
    hb, hn = _nums(head_before), _nums(head_note)
    arch_states = []
    for e in fl_fx:
        if not arch_states or arch_states[-1] != e["archiveState"]:
            arch_states.append(e["archiveState"])
    arch_order_ok = all(x in arch_states for x in ("gathering", "flying", "note")) and (
        arch_states.index("gathering") < arch_states.index("flying") < arch_states.index("note")
    )
    fly_rows = [e for e in fl_fx if e["flycard"]]
    fly_solid = bool(fly_rows) and all(e["flycardOpacity"] is not None and e["flycardOpacity"] >= 0.99 for e in fly_rows)
    hit_rows = [e for e in fl_fx if e["bookHit"]]
    note_rows = [e for e in fl_fx if e["noteVisible"] and e["stamp"]]
    check(
        "FX 入谱状态机：gathering → flying（花卡实色不淡出）→ note（花笺+动态印章）；期间花朵轻颤收束（#bl-flower 多帧变化、花笺阶段花瓣收束）",
        arch_order_ok and fly_solid and "bloom-fx--glow" in fx_now
        and len(head_by_state.get("gathering", [])) >= 2
        and len(hb) >= 5 and len(hn) >= 5 and hn[3] < hb[3] * 0.95 and hn[4] < hb[4] * 0.98
        and any(e["bookHitAnim"] == "bloom-book-hit" for e in hit_rows)
        and any(e["noteAnim"] == "bloom-note-in" for e in note_rows),
        f"states={arch_states} glow={'bloom-fx--glow' in fx_now} gather={len(head_by_state.get('gathering', []))} "
        f"scale={hb[-2:] if len(hb) >= 2 else hb}->{hn[-2:] if len(hn) >= 2 else hn} "
        f"hit={[(e['bookHit'], e['bookHitAnim']) for e in hit_rows]} note={[(e['noteVisible'], e['stamp'], e['noteAnim']) for e in note_rows]}",
    )
    # 花卡从花头飞向左上角花谱按钮（约 400ms），最后落到按钮中心附近
    btn_rel = page_fx.evaluate("""() => {
      const st = document.querySelector('.bloom-stage');
      const b = st.querySelector('.bloom-stage__book');
      const sr = st.getBoundingClientRect();
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2 - sr.left, y: r.top + r.height / 2 - sr.top };
    }""")
    fly_ok = (
        len(fly_s) >= 4
        and all(s["op"] >= 0.99 and s["w"] > 2 and s["h"] > 2 for s in fly_s)
        and fly_s[-1]["y"] < fly_s[0]["y"] - 40 and fly_s[-1]["x"] < fly_s[0]["x"] - 40
        and ((fly_s[-1]["x"] - btn_rel["x"]) ** 2 + (fly_s[-1]["y"] - btn_rel["y"]) ** 2) ** 0.5 <= 22
    )
    check(
        "FX 入谱花卡：实体花卡从花头可见飞向左上花谱按钮（多帧位移、opacity 恒 1、终点落到按钮中心附近）",
        fly_ok,
        f"samples={len(fly_s)} first={fly_s[0] if fly_s else None} last={fly_s[-1] if fly_s else None} btn={btn_rel}",
    )
    note_text = st_note["archiveNoteText"]
    check(
        "FX 花笺：仅 ok=true 后出现「玫瑰 / 花语 · 偏爱 · 爱 / YYYY.MM.DD / 已入谱」印章，无次数文案；演出期间舞台保持旧画面（仍 30/30、玫瑰、无按钮/种子袋/引导）",
        st_note["archiveNoteTitle"] == "玫瑰" and st_note["archiveNoteLang"] == "花语 · 偏爱 · 爱"
        and st_note["archiveNoteDate"] == today_fx and st_note["archiveNoteStamp"] == "已入谱"
        and st_note["archiveNoteWithin"] is True
        and "第" not in note_text and "次" not in note_text and "首次" not in note_text
        and st_note["phase"] == "planted" and st_note["g"] == "1.000" and st_note["name"] == "玫瑰"
        and st_note["copy"] == STAGE_COPY[5]
        and st_note["progressLabel"] == "养分 30 / 30" and st_note["progressNow"] == "30"
        and st_note["archiveActionVisible"] is False
        and st_note["seedbagVisible"] is False and st_note["doneActionVisible"] is False,
        f"stage={st_note} noteText={note_text!r}",
    )
    # 点花笺提前收起 → 按最新快照进入终局 done（全部已解锁）
    t_note_end = time.time()
    page_fx.locator('[data-role="archiveNote"]').click()
    wait_stage_js(
        page_fx,
        "(s) => s.archiveState === 'idle' && s.phase === 'done' && s.doneActionVisible === true && s.archiveNoteVisible === false",
        timeout_ms=4000, desc="点花笺提前收起进入终局 done",
    )
    st_after_note = stage_snap(page_fx)
    hint_fx_done = bloom_hint_record(page_fx)
    check(
        "FX 花笺点一下提前收起（<0.8s）：花笺隐藏、印章从 DOM 移除、终局态出现（花谱已齐/去花谱赏花）、玫瑰入谱次数累计为 2、无入口气泡（基线已见）",
        time.time() - t_note_end < 0.8
        and st_after_note["archiveNoteStampExists"] is False and st_after_note["archiveNoteText"] == ""
        and st_after_note["archiveNoteStamp"] == "" and st_after_note["seedbagVisible"] is False
        and st_after_note["doneActionVisible"] is True and st_after_note["doneActionText"] == "去花谱赏花"
        and st_after_note["doneActionWithin"] is True
        and st_after_note["name"] == "花谱已齐"
        and st_after_note["copy"] == "这一批花都开好了，更多新花正在来的路上"
        and st_after_note["bookTipVisible"] is False and st_after_note["bookLit"] is False
        and hint_fx_done is not None and hint_fx_done["rec"]["init"] is True
        and set(hint_fx_done["rec"]["entry"]) == set(SPECIES_ORDER)
        and set(hint_fx_done["rec"]["card"]) == set(SPECIES_ORDER)
        and bloom_snapshot(page_fx)["state"]["phase"] == "done"
        and next(b for b in bloom_snapshot(page_fx)["book"] if b["species"] == "rose")["bloomCount"] == 2
        and get_book_row("rose")["bloom_count"] == 2,
        f"elapsed={time.time() - t_note_end:.2f}s stage={st_after_note} hints={hint_fx_done}",
    )
    # 终局「去花谱赏花」打开花谱（新花房实例首次打开 → 留白卡第 1 句；基线已见无新卡高亮）
    reset_hints(page_fx)
    book_fx = open_book(page_fx, trigger_selector='[data-role="doneAction"]')
    blanks_fx = [c for c in book_fx["cards"] if c["blank"]]
    check(
        "FX 终局「去花谱赏花」打开花谱：30 张已盛开卡无新卡高亮（基线已见，无 --new）+ 留白卡第 1 句",
        book_fx["open"] is True and len(book_fx["cards"]) == 31 and len(blanks_fx) == 1
        and blanks_fx[0]["blankText"] == api["blankLines"][0]
        and all(c["isNew"] is False and c["pickExists"] is False for c in book_fx["cards"])
        and sum(1 for c in book_fx["cards"] if c["goText"] == "赏花 ›") == 30,
        str(blanks_fx) + " new=" + str(sum(1 for c in book_fx["cards"] if c["isNew"])),
    )
    # 赏花默认自动播一遍：打开即从花苞 → 盛开（2.2s），无需点「再看一次盛开」
    install_view_observer(page_fx)
    page_fx.locator('.bloom-book__card[data-species="sunflower"] .bloom-book__art').click()
    wait_view(page_fx, lambda v: v["shown"] and v["state"] == "playing", "FX 赏花默认从花苞开始播放")
    wait_view(page_fx, lambda v: v["state"] == "bloom" and v["open"] == "1.000", "FX 赏花自动播到盛开终态", timeout_ms=6000)
    v_auto = view_snap(page_fx)
    auto_log = view_log(page_fx)
    auto_play = [e for e in auto_log if e["state"] == "playing"]
    auto_opens = [float(e["open"]) for e in auto_play]
    check(
        "FX 赏花默认自动播一遍：打开即 playing 多帧递增（open<0.2 → 中间帧 → 1.000）并停在盛开终态（无需点「再看一次盛开」）",
        v_auto["shown"] is True and v_auto["species"] == "sunflower"
        and v_auto["state"] == "bloom" and v_auto["open"] == "1.000"
        and len({e["open"] for e in auto_play}) >= 6
        and any(x < 0.2 for x in auto_opens) and any(0.3 < x < 0.95 for x in auto_opens)
        and auto_log[-1]["state"] == "bloom" and auto_log[-1]["open"] == "1.000",
        f"playFrames={len(auto_play)} opens={auto_opens[:6]}..{auto_opens[-3:]} log={auto_log[:4]}..{auto_log[-2:]}",
    )
    close_showcase(page_fx)
    wait_until(page_fx, lambda: (view_snap(page_fx) or {}).get("shown") is False, timeout_ms=4000, desc="关闭赏花")
    # 播放中点花图 → 立即跳终态（不必等 2.2s）
    install_view_observer(page_fx)
    page_fx.locator('.bloom-book__card[data-species="peony"] .bloom-book__art').click()
    v_p0 = wait_view(page_fx, lambda v: v["shown"] and v["state"] == "playing", "牡丹赏花开始播放")
    page_fx.wait_for_timeout(120)
    t_skip = time.time()
    page_fx.locator('[data-role="viewArt"]').click()
    v_skip = wait_view(page_fx, lambda v: v["state"] == "bloom" and v["open"] == "1.000", "点花图立即跳到盛开终态", timeout_ms=700)
    skip_log = view_log(page_fx)
    check(
        "FX 赏花播放中点花图立即跳到盛开终态（<0.45s，data-open=1.000）且保留大号盛开图",
        v_p0["state"] == "playing" and v_p0["open"] != "1.000"
        and v_skip["state"] == "bloom" and v_skip["open"] == "1.000"
        and skip_log[-1]["state"] == "bloom" and skip_log[-1]["open"] == "1.000"
        and time.time() - t_skip < 0.45
        and v_skip["svgCount"] == 1 and v_skip["name"] == "牡丹",
        f"early={v_p0['open']}/{v_p0['state']} skip={v_skip['open']}/{v_skip['state']} dt={time.time() - t_skip:.2f}s log={skip_log[-3:]}",
    )
    close_showcase(page_fx)
    close_book(page_fx)
    ctx_fx.close()

    print("== 12. prefers-reduced-motion：即使移除了 fx 关与 e2e-stable 也完全静止 ==", flush=True)
    set_planted("rose", 4, 0, False, water=1, fertilizer=0)
    ctx_rm, page_rm = session_context(browser, ctx, reduced_motion="reduce")
    check(
        "reduced-motion context 复用已登录会话就绪（非登录页、应用主界面已挂载）",
        page_rm.evaluate("() => document.body.dataset.appReady === '1'") and page_rm.locator("#bloomEntry:not([hidden])").count() == 1,
        page_rm.url,
    )
    page_rm.wait_for_timeout(200)
    rm_env = page_rm.evaluate("""() => {
      localStorage.removeItem('__e2e_fx_off');
      document.documentElement.classList.remove('e2e-stable');
      return {
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        stable: document.documentElement.classList.contains('e2e-stable'),
        fxOff: localStorage.getItem('__e2e_fx_off'),
      };
    }""")
    check("reduced-motion 生效且 fx 关/e2e-stable 已移除", rm_env["reduced"] is True and rm_env["stable"] is False and rm_env["fxOff"] is None, str(rm_env))
    check("复用会话打开不再触发登录入账（水仍 1、无登录入账提示）", get_wallet()["water"] == 1 and "今日登录 · 水滴 +1" not in hints(page_rm), str(hints(page_rm)))
    open_stage(page_rm)
    wait_stage(page_rm, lambda s: s["g"] == "0.133", "reduced 花房打开 g=0.133")
    install_g_observer(page_rm)
    install_fx_observer(page_rm)
    rpc_before = rpc_count(page_rm, "bloom_feed")
    page_rm.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page_rm, "bloom_feed", rpc_before)
    wait_state(page_rm, lambda s: s["state"]["nutrients"] == 5, "reduced 水滴后 5 养分")
    wait_stage(page_rm, lambda s: s["g"] == "0.167", "reduced g=0.167")
    wait_entry(page_rm, lambda e: e["stage"] == "sprout", "reduced 顶栏切苗")
    page_rm.wait_for_timeout(250)
    gl_rm = g_log(page_rm)
    fx_rm = fx_log(page_rm)
    en_rm = entry_snap(page_rm)
    rm_anim = page_rm.evaluate("""() => {
      const g = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).animationName : 'missing'; };
      return {
        seedbagBag: g('.bloom-seedbag__bag'),
        seedbagMouth: g('.bloom-seedbag__mouth'),
        note: g('.bloom-stage__note'),
        reveal: g('.bloom-stage__reveal'),
        book: g('.bloom-stage__book'),
        entry: g('.bloom-entry'),
        entryChild: g('#bloomEntryArt svg'),
      };
    }""")
    check(
        "reduced-motion：g 瞬时到位（仅 [0.167]）、无特效元素、顶栏无叠化层（单层替换）",
        gl_rm == ["0.167"] and fx_rm == [] and en_rm["layers"] == 0 and en_rm["forms"] == ["sprout"] and en_rm["stage"] == "sprout",
        f"gLog={gl_rm} fx={fx_rm} entry={en_rm}",
    )
    check(
        "reduced-motion：花房/顶栏 CSS 动画全部 none",
        all(v in ("none",) for v in rm_anim.values()),
        str(rm_anim),
    )
    t1 = page_rm.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    page_rm.wait_for_timeout(350)
    t2 = page_rm.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    check("reduced-motion：花房无 rAF 风动（两次采样茎路径相同）", t1 is not None and t1 == t2, f"{t1} vs {t2}")
    # reduced-motion 下赏花：静态盛开图，重播直接终态、不轻摆
    book_rm = open_book(page_rm)
    check(
        "reduced-motion：花谱 30 张已盛开卡（彩色盛开图 + 已盛开 + 盛开于日期）",
        book_rm["open"] is True
        and sum(1 for c in book_rm["cards"]
                if c["status"] == "bloomed" and c["artBloom"] is True and c["statusText"] == "已盛开"
                and c["date"].startswith("盛开于 ")) == 30,
        str(book_rm["cards"][:1]),
    )
    v_rm = open_showcase(page_rm, "rose")
    install_view_observer(page_rm)
    h_rm1 = v_rm["headTransform"]
    page_rm.locator('[data-role="viewReplay"]').click()
    page_rm.wait_for_timeout(260)
    v_rm2 = view_snap(page_rm)
    vl_rm = view_log(page_rm)
    page_rm.wait_for_timeout(220)
    h_rm2 = view_snap(page_rm)["headTransform"]
    check(
        "reduced-motion：赏花打开即终态，「再看一次盛开」直接落终态（无 playing、无多帧、无轻摆）",
        v_rm["shown"] is True and v_rm["open"] == "1.000" and v_rm["state"] == "bloom"
        and v_rm2["open"] == "1.000" and v_rm2["state"] == "bloom"
        and all(e["open"] == "1.000" and e["state"] != "playing" for e in vl_rm)
        and h_rm1 == h_rm2 == v_rm2["headTransform"],
        f"v1={v_rm} v2={v_rm2} log={vl_rm}",
    )
    close_showcase(page_rm)
    close_book(page_rm)
    # reduced-motion 入谱：一步完成直接进终局 done，无飞卡/花笺/印章/书本反馈
    patch_state(nutrients=30, overflow=0, fed=True)
    refresh_bloom(page_rm)
    wait_stage(page_rm, lambda s: s["g"] == "1.000" and s["archiveActionVisible"] is True, "reduced-motion 满 30 主按钮就绪")
    install_flow_observer(page_rm)
    reset_fx_log(page_rm)
    rpc_before = rpc_count(page_rm, "bloom_archive")
    page_rm.locator('[data-role="archiveAction"]').click()
    wait_rpc(page_rm, "bloom_archive", rpc_before)
    wait_stage(
        page_rm,
        lambda s: s["phase"] == "done" and s["doneActionVisible"] is True
        and s["archiveState"] == "idle" and s["archiveNoteVisible"] is False
        and s["archiveActionVisible"] is False and s["seedbagVisible"] is False,
        "reduced-motion 入谱瞬时进入终局 done",
    )
    st_rm_arch = stage_snap(page_rm)
    rm_flow = flow_log(page_rm)
    check(
        "reduced-motion 入谱：点按钮一步完成进入终局 done（花谱已齐 +「去花谱赏花」），无花笺/无印章/无飞卡/无书本反馈、archiveState 始终 idle、无 glow 特效；玫瑰次数 +1",
        rpc_count(page_rm, "bloom_archive") - rpc_before == 1
        and all(e["archiveState"] == "idle" and not e["flycard"] and not e["noteVisible"]
                and not e["stamp"] and not e["bookHit"] for e in rm_flow)
        and st_rm_arch["archiveNoteStampExists"] is False
        and st_rm_arch["name"] == "花谱已齐"
        and st_rm_arch["copy"] == "这一批花都开好了，更多新花正在来的路上"
        and st_rm_arch["doneActionText"] == "去花谱赏花"
        and "bloom-fx--glow" not in fx_log(page_rm)
        and next(b for b in bloom_snapshot(page_rm)["book"] if b["species"] == "rose")["bloomCount"] == 3
        and get_book_row("rose")["bloom_count"] == 3
        and bloom_snapshot(page_rm)["state"]["phase"] == "done",
        f"flow={rm_flow[:6]} fx={fx_log(page_rm)} stage={st_rm_arch}",
    )
    ctx_rm.close()

    print("== 13. 测试包真实通道：保留 html.e2e-stable 仅开 FX（花房动效生效、顶栏仍静止）==", flush=True)
    set_planted("rose", 15, 0, False, water=3, fertilizer=3)
    ctx_te, page_te = session_context(browser, ctx)
    check(
        "测试包真实通道 context 复用已登录会话就绪（非登录页、应用主界面已挂载）",
        page_te.evaluate("() => document.body.dataset.appReady === '1'") and page_te.locator("#bloomEntry:not([hidden])").count() == 1,
        page_te.url,
    )
    te_env = page_te.evaluate("""() => {
      localStorage.removeItem('__e2e_fx_off');
      return {
        stable: document.documentElement.classList.contains('e2e-stable'),
        fxOff: localStorage.getItem('__e2e_fx_off'),
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      };
    }""")
    check(
        "测试包真实前置：html.e2e-stable 仍在（测试包固有），__e2e_fx_off 已移除，非 reduced-motion",
        te_env["stable"] is True and te_env["fxOff"] is None and te_env["reduced"] is False,
        str(te_env),
    )
    install_entry_observer(page_te)
    open_stage(page_te)
    install_fx_observer(page_te)
    wait_stage_js(page_te, "(s) => s.g === '0.500'", desc="测试包真实通道花房打开 g=0.500")
    te_st = stage_snap(page_te)
    page_te.wait_for_timeout(200)
    tw1 = page_te.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    page_te.wait_for_timeout(350)
    tw2 = page_te.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    check(
        "测试包真实通道：e2e-stable 下花房仍挂 bloom-stage--motion、rAF 风动在跑（茎路径两次采样不同）",
        te_st["motion"] is True and tw1 is not None and tw2 is not None and tw1 != tw2,
        f"motion={te_st['motion']} {tw1} vs {tw2}",
    )
    te_css = page_te.evaluate("""() => {
      const cs = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return { missing: true };
        const s = getComputedStyle(el);
        return {
          anim: s.animationName,
          dur: s.animationDuration,
          count: s.animationIterationCount,
          transProp: s.transitionProperty,
          transDur: s.transitionDuration,
        };
      };
      return {
        stage: cs('.bloom-stage'),
        copy: cs('.bloom-stage__copy span'),
        progressFill: cs('.bloom-stage__progress-fill'),
        seedbagBag: cs('.bloom-seedbag__bag'),
        seedbagMouth: cs('.bloom-seedbag__mouth'),
        note: cs('.bloom-stage__note'),
        reveal: cs('.bloom-stage__reveal'),
        book: cs('.bloom-book'),
        entry: cs('#bloomEntry'),
        entryArt: cs('#bloomEntryArt'),
        switcher: cs('.bloom-stage__testreset'),
      };
    }""")
    check(
        "测试包真实通道：白名单过渡已放行（stage opacity 0.22s / copy opacity 0.4s / 进度条 width 0.32s / 花谱 opacity 0.2s）",
        te_css["stage"]["transProp"] == "opacity" and te_css["stage"]["transDur"] == "0.22s"
        and te_css["copy"]["transProp"] == "opacity" and te_css["copy"]["transDur"] == "0.4s"
        and te_css["progressFill"]["transProp"] == "width" and te_css["progressFill"]["transDur"] == "0.32s"
        and te_css["book"]["transProp"] == "opacity" and te_css["book"]["transDur"] == "0.2s",
        str({k: te_css[k] for k in ("stage", "copy", "progressFill", "book")}),
    )
    check(
        "测试包真实通道：白名单种子袋呼吸动画生效（bloom-seedbag-breathe 3.4s infinite）；顶栏常驻动画、花笺/揭晓/测试重置仍静止（Appium idle 前提不变）",
        te_css["seedbagBag"]["anim"] == "bloom-seedbag-breathe"
        and te_css["seedbagBag"]["dur"] == "3.4s" and te_css["seedbagBag"]["count"] == "infinite"
        and te_css["entry"]["anim"] == "none" and te_css["entryArt"]["anim"] == "none"
        and te_css["note"]["anim"] == "none" and te_css["reveal"]["anim"] == "none"
        and te_css["switcher"]["anim"] == "none",
        str({k: te_css[k] for k in ("seedbagBag", "entry", "entryArt", "note", "reveal", "switcher")}),
    )
    # 浇 1 滴（15→16，跨文案阶段 2→3 + 顶栏幼苗→花苞）
    install_g_observer(page_te)
    install_g_timer(page_te)
    rpc_before = rpc_count(page_te, "bloom_feed")
    page_te.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page_te, "bloom_feed", rpc_before)
    live_fx = wait_until(
        page_te,
        lambda: page_te.evaluate("""() => {
          const fx = window.__bloomCanvasFx;
          const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
          const k = (d && d.fx && d.fx.activeKinds) || {};
          if (!((k.drop || 0) >= 1 && (k.ripple || 0) >= 1)) return false;
          const cv = document.querySelector('.bloom-fx-canvas');
          if (!cv) return false;
          try {
            const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
            let a = 0;
            for (let i = 3; i < px.length; i += 4) if (px[i] > 8) { a += 1; if (a > 20) return true; }
          } catch (_e) {}
          return false;
        }"""),
        timeout_ms=2000, desc="测试包真实通道水滴进入 Canvas FX 池并绘制",
    )
    fx_css = page_te.evaluate("""() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const feed = d && d.fx ? d.fx.lastFeed : null;
      const cv = document.querySelector('.bloom-fx-canvas');
      const stage = document.querySelector('.bloom-stage');
      if (!cv || !stage) return null;
      const cr = cv.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      const s = getComputedStyle(cv);
      return {
        feed,
        canvas: {
          parentSigned: cv.parentElement === stage,
          w: cv.width, h: cv.height, cssW: Math.round(cr.width), cssH: Math.round(cr.height),
          stageW: Math.round(sr.width), stageH: Math.round(sr.height),
          dpr: Math.min(2.5, window.devicePixelRatio || 1),
          pos: s.position, z: s.zIndex, pe: s.pointerEvents, display: s.display,
          aria: cv.getAttribute('aria-hidden') || '',
        },
      };
    }""")
    fc = (fx_css or {}).get("feed") or {}
    fc_items = fc.get("items") or []
    fc_drop = next((it for it in fc_items if it.get("kind") == "drop"), None)
    fc_ripple = next((it for it in fc_items if it.get("kind") == "ripple"), None)
    fc_soil = (fc.get("anchors") or {}).get("soil") or {}
    fc_cv = (fx_css or {}).get("canvas") or {}
    check(
        "测试包真实通道：水滴在 Canvas FX 池真实绘制（drop 0.62s + ripple 0.76s 延迟 0.35s 涟漪 23×7，锚点=舞台内真实土壤坐标）；Canvas 覆盖舞台（absolute z3、pointer-events none、aria-hidden、像素尺寸=舞台×DPR）",
        live_fx and fx_css is not None and fc.get("kind") == "water"
        and fc_drop is not None and fc_drop.get("dur") == 620
        and fc_ripple is not None and fc_ripple.get("delay") == 350 and fc_ripple.get("dur") == 760
        and fc_ripple.get("rx") == 23 and fc_ripple.get("ry") == 7
        and abs(fc_drop.get("x", -1) - fc_soil.get("x", -99)) <= 1
        and abs(fc_drop.get("y", -1) - fc_soil.get("y", -99)) <= 1
        and 16 <= fc_soil.get("x", -1) <= fc_cv.get("stageW", 0) - 16
        and 24 <= fc_soil.get("y", -1) <= fc_cv.get("stageH", 0) - 24
        and fc_cv.get("parentSigned") is True
        and abs(fc_cv.get("w", 0) - fc_cv.get("stageW", 0) * fc_cv.get("dpr", 1)) <= 1
        and abs(fc_cv.get("h", 0) - fc_cv.get("stageH", 0) * fc_cv.get("dpr", 1)) <= 1
        and abs(fc_cv.get("cssW", 0) - fc_cv.get("stageW", 0)) <= 1
        and abs(fc_cv.get("cssH", 0) - fc_cv.get("stageH", 0)) <= 1
        and fc_cv.get("pos") == "absolute" and fc_cv.get("z") == "3"
        and fc_cv.get("pe") == "none" and fc_cv.get("display") == "block"
        and fc_cv.get("aria") == "true",
        f"live={live_fx} css={fx_css}",
    )
    wait_state(page_te, lambda s: s["state"]["nutrients"] == 16 and s["wallet"]["water"] == 2, "测试包真实通道水滴后 16 养分")
    wait_stage_js(page_te, "(s) => s.g === '0.533'", timeout_ms=9000, desc="测试包真实通道 g 平滑到 0.533")
    wait_entry(page_te, lambda e: e["stage"] == "bud", "测试包真实通道顶栏切花苞")
    te_gl = g_log(page_te)
    te_st = stage_snap(page_te)
    te_en = entry_snap(page_te)
    te_fx = fx_log(page_te)
    te_spring1, te_n1 = spring_duration(g_times(page_te))
    te_nums = [float(v) for v in te_gl]
    te_mono = all(te_nums[i + 1] >= te_nums[i] - 1e-9 for i in range(len(te_nums) - 1))
    check(
        "测试包真实通道：浇灌有平滑中间帧（g_log 多值且单调）、跨阶段出 glow、文案/进度同步、顶栏直接换形态不做叠化",
        len(te_gl) >= 3 and te_gl[-1] == "0.533" and te_mono
        and "bloom-fx--glow" in te_fx and te_st["copy"] == STAGE_COPY[3]
        and te_st["progressLabel"] == "养分 16 / 30" and te_st["progressNow"] == "16"
        and te_en["stage"] == "bud" and te_en["layers"] == 0
        and page_te.evaluate("() => window.__entryLayerMax || 0") == 0,
        f"gLog={te_gl[:10]} fx={te_fx[:12]} stage={te_st['copy']} entry={te_en}",
    )
    check(
        "测试包真实通道：浇水 +1 自适应弹簧过渡约 0.8–1.0s（实测 0.65–1.15s 窗口、采样充足）",
        te_spring1 is not None and 0.65 <= te_spring1 <= 1.15 and te_n1 >= 6,
        f"spring={te_spring1}s samples={te_n1}",
    )
    # 同一阶段再浇 1 滴（16→17）：画面无阶段变化也要有轻量水滴动效（且无 glow）
    reset_fx_log(page_te)
    rpc_before = rpc_count(page_te, "bloom_feed")
    page_te.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page_te, "bloom_feed", rpc_before)
    wait_state(page_te, lambda s: s["state"]["nutrients"] == 17 and s["wallet"]["water"] == 1, "测试包真实通道同阶段水滴后 17")
    same_fx = wait_until(
        page_te,
        lambda: "bloom-fx--drop" in fx_log(page_te) and "bloom-fx--ripple" in fx_log(page_te),
        timeout_ms=2000, desc="同阶段水滴特效出现",
    )
    wait_stage_js(page_te, "(s) => s.g === '0.567'", timeout_ms=9000, desc="测试包真实通道 g 平滑到 0.567")
    te_st2 = stage_snap(page_te)
    check(
        "测试包真实通道：花没有跨阶段（16→17）也有 drop/ripple 轻量动效、无 glow，进度即时 17/30",
        same_fx and "bloom-fx--glow" not in fx_log(page_te)
        and te_st2["copy"] == STAGE_COPY[3] and te_st2["progressLabel"] == "养分 17 / 30"
        and te_st2["progressNow"] == "17" and te_st2["motion"] is True,
        f"fx={fx_log(page_te)[:10]} stage={te_st2}",
    )
    # 花肥 17→20（同阶段）：金色主颗粒 + 6 金粒 + 2 金环 + 6 星点，无 glow；+3 弹簧约 1.1–1.3s
    reset_fx_log(page_te)
    install_g_observer(page_te)
    install_g_timer(page_te)
    rpc_before = rpc_count(page_te, "bloom_feed")
    page_te.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page_te, "bloom_feed", rpc_before)
    live_fert = wait_until(
        page_te,
        lambda: page_te.evaluate("""() => {
          const fx = window.__bloomCanvasFx;
          const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
          const k = (d && d.fx && d.fx.activeKinds) || {};
          if (!((k.goldmain || 0) >= 1)) return false;
          const cv = document.querySelector('.bloom-fx-canvas');
          if (!cv) return false;
          try {
            const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
            let a = 0;
            for (let i = 3; i < px.length; i += 4) if (px[i] > 8) { a += 1; if (a > 20) return true; }
          } catch (_e) {}
          return false;
        }"""),
        timeout_ms=2500, desc="测试包真实通道施肥进入 Canvas FX 池并绘制",
    )
    fert_css = page_te.evaluate("""() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const feed = d && d.fx ? d.fx.lastFeed : null;
      const log = d && d.fx && Array.isArray(d.fx.log) ? d.fx.log.slice() : [];
      return { feed, log };
    }""")
    fert_feed = (fert_css or {}).get("feed") or {}
    fert_items = fert_feed.get("items") or []
    fert_soil = (fert_feed.get("anchors") or {}).get("soil") or {}
    fert_log = (fert_css or {}).get("log") or []
    main_it = next((it for it in fert_items if it.get("kind") == "goldmain"), None)
    grains = [it for it in fert_items if it.get("kind") == "grain"]
    rings = [it for it in fert_items if it.get("kind") == "goldring"]
    sparks = [it for it in fert_items if it.get("kind") == "spark"]
    glows = [it for it in fert_items if it.get("kind") == "glow"]
    main_ok = (
        main_it is not None and main_it.get("dur") == 760
        and abs(main_it.get("x", -99) - fert_soil.get("x", -1)) <= 1.5
        and abs(main_it.get("y", -99) - (fert_soil.get("y", 0) - 1)) <= 1.5
    )
    grains_ok = (
        len(grains) == 6
        and len({g.get("w") for g in grains}) >= 4
        and len({g.get("delay") for g in grains}) >= 4
        and len({(g.get("srcX"), g.get("srcY")) for g in grains}) == 6
        and len({(g.get("mx"), g.get("my")) for g in grains}) >= 4
        and all(g.get("srcY", 0) < -80 for g in grains)
        and all(abs(g.get("srcX", 0)) > 10 for g in grains)
        and all(780 <= g.get("dur", 0) <= 850 for g in grains)
    )
    rings_ok = (
        len(rings) == 2
        and rings[0].get("rx") != rings[1].get("rx")
        and rings[0].get("delay") != rings[1].get("delay")
        and rings[0].get("dur") != rings[1].get("dur")
    )
    sparks_ok = (
        len(sparks) == 6
        and len({s.get("dx") for s in sparks}) == 6
        and len({s.get("w") for s in sparks}) == 6
        and len({s.get("delay") for s in sparks}) == 6
        and all(abs(s.get("x", 0) - fert_soil.get("x", 0)) <= 3.5 for s in sparks)
    )
    check(
        "测试包真实通道：施肥 FX inventory＝1 颗金色主粒（0.76s，锚点=土壤）+ 6 颗金粒（大小/延迟/起点弧线各异，非横排）+ 2 个金环（大小/延迟/时长不同）+ 6 星点；同阶段无 glow",
        live_fert and fert_feed.get("kind") == "fertilizer" and fert_feed.get("grew") is False
        and len(glows) == 0 and "glow" not in fert_log
        and main_ok and grains_ok and rings_ok and sparks_ok
        and fert_log.count("goldmain") == 1
        and fert_log.count("grain") == 6
        and fert_log.count("goldring") == 2
        and fert_log.count("spark") == 6,
        f"feed={fert_feed} log={fert_log}",
    )
    wait_state(page_te, lambda s: s["state"]["nutrients"] == 20 and s["wallet"]["fertilizer"] == 2, "测试包真实通道花肥后 20 养分")
    wait_stage_js(page_te, "(s) => s.g === '0.667'", timeout_ms=9000, desc="测试包真实通道 g 平滑到 0.667")
    te_gl3 = g_log(page_te)
    te_spring3, te_n3 = spring_duration(g_times(page_te))
    te_nums3 = [float(v) for v in te_gl3]
    te_mono3 = all(te_nums3[i + 1] >= te_nums3[i] - 1e-9 for i in range(len(te_nums3) - 1))
    check(
        "测试包真实通道：花肥 +3 自适应弹簧过渡约 1.1–1.3s（实测 0.95–1.55s 窗口、多帧单调）、同阶段无 glow",
        te_spring3 is not None and 0.95 <= te_spring3 <= 1.55 and te_n3 >= 10 and te_mono3
        and te_gl3[-1] == "0.667" and "bloom-fx--glow" not in fx_log(page_te)
        and stage_snap(page_te)["progressLabel"] == "养分 20 / 30" and stage_snap(page_te)["progressNow"] == "20",
        f"spring={te_spring3}s samples={te_n3} mono={te_mono3} gLog={te_gl3[:8]}..{te_gl3[-2:]}",
    )
    # 花肥 20→23 跨阶段（16–22 → 23–26 文案/开瓣）：金色主颗粒 + 跨阶段 glow 保留，花瓣开始舒展
    reset_fx_log(page_te)
    rpc_before = rpc_count(page_te, "bloom_feed")
    page_te.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page_te, "bloom_feed", rpc_before)
    wait_state(page_te, lambda s: s["state"]["nutrients"] == 23 and s["wallet"]["fertilizer"] == 1, "测试包真实通道花肥后 23 养分")
    cross_seen = wait_until(
        page_te,
        lambda: "bloom-fx--goldmain" in fx_log(page_te) and "bloom-fx--glow" in fx_log(page_te),
        timeout_ms=2500, desc="跨阶段施肥金色主颗粒 + 花头 glow",
    )
    wait_stage_js(page_te, "(s) => s.g === '0.767'", timeout_ms=9000, desc="测试包真实通道 g 平滑到 0.767")
    m23 = page_te.evaluate(SWEEP_METRICS_JS)
    te_st23 = stage_snap(page_te)
    check(
        "测试包真实通道：施肥 20→23 跨阶段保留花头 glow，金色主颗粒仍在，开瓣启动（花苞壳实色松开可见、无半透明残影、文案切「花瓣慢慢舒开」）",
        cross_seen and m23 is not None and m23["shellDisplay"] == "inline"
        and m23["shellOpacity"] is None and m23["solidOpacityBad"] == []
        and m23["flowerDisplay"] != "none"
        and te_st23["copy"] == STAGE_COPY[4]
        and te_st23["progressLabel"] == "养分 23 / 30" and te_st23["progressNow"] == "23",
        f"fx={fx_log(page_te)[:20]} shell={m23 and (m23.get('shellDisplay'), m23.get('shellOpacity'))} copy={te_st23['copy']}",
    )
    # 赏花弹层（真实通道·保留 e2e-stable）：白名单过渡放行；打开默认自动播一遍；「再看一次盛开」多帧重播可反复播放
    book_te = open_book(page_te)
    check(
        "测试包真实通道：花谱 30 张已盛开卡（彩色盛开图 + 已盛开 + 盛开于日期 + 常驻「赏花 ›」）",
        book_te["open"] is True
        and sum(1 for c in book_te["cards"]
                if c["status"] == "bloomed" and c["artBloom"] is True and c["statusText"] == "已盛开"
                and c["date"].startswith("盛开于 ") and c["goText"] == "赏花 ›"
                and c["pickExists"] is False) == 30,
        str(book_te["cards"][:1]),
    )
    install_view_observer(page_te)
    page_te.locator('.bloom-book__card[data-species="rose"] .bloom-book__art').click()
    v_te_play = wait_view(page_te, lambda v: v["shown"] and v["state"] == "playing", "真实通道赏花默认自动播放")
    te_view_css = page_te.evaluate("""() => {
      const g = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const s = getComputedStyle(el);
        return { prop: s.transitionProperty, dur: s.transitionDuration, anim: s.animationName };
      };
      return { view: g('.bloom-view'), card: g('.bloom-view__card'), back: g('.bloom-book__back'), book: g('.bloom-book') };
    }""")
    check(
        "测试包真实通道：赏花弹层白名单过渡放行（.bloom-view opacity 0.2s / .bloom-view__card transform+opacity 0.28s,0.22s）；非白名单元素仍冻帧（transition none / animation none）",
        te_view_css["view"]["prop"] == "opacity" and te_view_css["view"]["dur"] == "0.2s"
        and te_view_css["card"]["prop"] == "transform, opacity"
        and te_view_css["card"]["dur"] == "0.28s, 0.22s"
        and te_view_css["book"]["prop"] == "opacity" and te_view_css["book"]["dur"] == "0.2s"
        and te_view_css["back"]["prop"] == "none" and te_view_css["back"]["anim"] == "none",
        str(te_view_css),
    )
    wait_view(page_te, lambda v: v["state"] == "bloom" and v["open"] == "1.000", "真实通道赏花自动播到盛开终态", timeout_ms=6000)
    v_te = view_snap(page_te)
    auto_te_log = view_log(page_te)
    auto_te_play = [e for e in auto_te_log if e["state"] == "playing"]
    auto_te_opens = [float(e["open"]) for e in auto_te_play]
    check(
        "测试包真实通道：赏花打开默认自动播一遍（花苞→多帧递增→盛开终态 1.000）；终态含玫瑰/花语/盛开于/不重叠/bv- 独立 id 无冲突",
        v_te_play["state"] == "playing"
        and v_te["shown"] is True and v_te["species"] == "rose" and v_te["name"] == "玫瑰"
        and v_te["lang"] == "花语 · 偏爱 · 爱" and v_te["date"].startswith("盛开于 ")
        and v_te["replayText"] == "再看一次盛开" and v_te["noOverlap"] is True and v_te["cardWithin"] is True
        and v_te["open"] == "1.000" and v_te["state"] == "bloom"
        and v_te["nonBvIdCount"] == 0 and v_te["dupIdCount"] == 0
        and v_te["haloOpacity"] is not None and v_te["haloOpacity"] > 0.3
        and len({e["open"] for e in auto_te_play}) >= 6
        and any(x < 0.2 for x in auto_te_opens) and any(0.3 < x < 0.95 for x in auto_te_opens)
        and auto_te_log[-1]["state"] == "bloom" and auto_te_log[-1]["open"] == "1.000",
        f"v={v_te} playFrames={len(auto_te_play)} opens={auto_te_opens[:5]}..{auto_te_opens[-2:]} log={auto_te_log[:4]}..{auto_te_log[-2:]}",
    )
    install_view_observer(page_te)
    page_te.locator('[data-role="viewReplay"]').click()
    early_v = wait_until(
        page_te,
        lambda: (view_snap(page_te) or {}).get("state") == "playing" and float((view_snap(page_te) or {}).get("open") or "1") < 0.5,
        timeout_ms=1500, desc="重播回到花苞阶段",
    )
    mid_v = wait_view(
        page_te,
        lambda v: v["state"] == "playing" and 0.25 <= float(v["open"]) <= 0.98,
        "重播半开中间帧", timeout_ms=2500,
    )
    wait_view(page_te, lambda v: v["state"] == "bloom" and v["open"] == "1.000", "重播回到盛开终态", timeout_ms=6000)
    # 盛开终态后独立采样轻摆（与 open 变化解耦）
    sway1 = view_snap(page_te)["headTransform"]
    page_te.wait_for_timeout(220)
    sway2 = view_snap(page_te)["headTransform"]
    log1 = view_log(page_te)
    play1 = [e for e in log1 if e["state"] == "playing"]
    opens1 = [float(e["open"]) for e in play1]
    check(
        "测试包真实通道：赏花「再看一次盛开」多帧重播（花苞 open<0.2 → 多帧递增 → 1.000；playing → bloom；轻摆/柔光在动）",
        early_v and len({e["open"] for e in play1}) >= 6
        and any(v < 0.2 for v in opens1) and any(0.3 < v < 0.95 for v in opens1)
        and log1[0]["state"] == "bloom" and "playing" in [e["state"] for e in log1]
        and log1[-1]["state"] == "bloom" and log1[-1]["open"] == "1.000"
        and mid_v.get("shown") is True and float(mid_v.get("open") or "1") < 1.0
        and sway1 != sway2,
        f"playFrames={len(play1)} opens={opens1[:6]}..{opens1[-3:]} log1={log1[:5]}..{log1[-2:]} mid={mid_v.get('open')} sway={sway1} vs {sway2}",
    )
    install_view_observer(page_te)
    page_te.locator('[data-role="viewReplay"]').click()
    early_v2 = wait_until(
        page_te,
        lambda: (view_snap(page_te) or {}).get("state") == "playing" and float((view_snap(page_te) or {}).get("open") or "1") < 0.5,
        timeout_ms=1500, desc="第二次重播回到花苞阶段",
    )
    wait_view(page_te, lambda v: v["state"] == "bloom" and v["open"] == "1.000", "第二次重播回到盛开终态", timeout_ms=6000)
    log2 = view_log(page_te)
    play2 = [e for e in log2 if e["state"] == "playing"]
    check(
        "测试包真实通道：赏花「再看一次盛开」可反复播放（第二次仍多帧 playing → bloom → 1.000）",
        early_v2 and len({e["open"] for e in play2}) >= 6
        and log2[-1]["state"] == "bloom" and log2[-1]["open"] == "1.000",
        f"playFrames={len(play2)} log2={log2[:4]}..{log2[-2:]}",
    )
    close_showcase(page_te)
    close_book(page_te)
    # 土屑一次性特效（真实动效通道）：重置到 4 养分，真实浇水 4→5 跨过破土阈值 n≈4.4
    set_planted("rose", 4, 0, False, water=3, fertilizer=3)
    refresh_bloom(page_te)
    wait_entry(page_te, lambda e: e["species"] == "rose" and e["stage"] == "seed", "土屑前置入口玫瑰种子")
    wait_stage_js(page_te, "(s) => s.g === '0.133' && s.motion === true", desc="土屑前置 g=0.133 动效通道")
    pre_crumbs = page_te.evaluate("""() => [...document.querySelectorAll('#bl-crumbs .bl-crumb')].map((g) => {
      const p = g.querySelector('path');
      return {
        d: g.getAttribute('display') || '', tr: g.getAttribute('transform') || '',
        op: g.getAttribute('opacity'), pop: p ? p.getAttribute('opacity') : null,
      };
    })""")
    check(
        "土屑前置：4 个 .bl-crumb 全部 display:none、无 opacity 属性（降级/静态/重绘不显示土屑）",
        len(pre_crumbs) == 4 and all(c["d"] == "none" and c["op"] is None and c["pop"] is None for c in pre_crumbs),
        str(pre_crumbs),
    )
    # 采样预算 4600ms：正常路径由「土屑出现后首次全部隐藏」提前结束；但采样从 click 之前开始，
    # 需覆盖 bloom_feed RPC 往返 + 弹簧跨阈值启动。2026-12-16 runner 复跑实测该启动延迟可达
    # ~1.8s，2600ms 会把预算耗尽在土屑半途（导致本条与紧随其后的「重绘不残留」联动误红）。
    page_te.evaluate(CRUMB_SAMPLER_JS, 4600)
    rpc_before = rpc_count(page_te, "bloom_feed")
    page_te.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page_te, "bloom_feed", rpc_before)
    wait_state(page_te, lambda s: s["state"]["nutrients"] == 5 and s["wallet"]["water"] == 2, "土屑触发后 5 养分")
    page_te.wait_for_function("() => window.__crumbRun === false", timeout=7000)
    cs = page_te.evaluate("() => window.__crumbSamples.slice()")
    crumb_bad = []
    vis_rows = [r for r in cs if r["any"]]
    if len(cs) < 10 or not vis_rows:
        crumb_bad.append(f"无任何土屑可见帧 samples={len(cs)}")
    else:
        if max(sum(1 for c in r["c"] if c["d"] != "none") for r in cs) != 4:
            crumb_bad.append("4 块土屑未同时可见")
        if any(c["op"] is not None or c["pop"] is not None for r in cs for c in r["c"]):
            crumb_bad.append("土屑带 opacity 属性（应全程实色）")
        vis_cells = [c for r in cs for c in r["c"] if c["d"] != "none"]
        if any(c["fill"] in ("", "none") or c["fill"].startswith("url(") for c in vis_cells):
            crumb_bad.append("土屑填充非实色")
        Gc = vis_rows[0]["g"] or 3.0
        for i in range(4):
            vs = [r for r in cs if r["c"][i]["d"] != "none"]
            if len(vs) < 3:
                crumb_bad.append(f"crumb{i} 可见帧过少 {len(vs)}")
                continue
            ys = [r["c"][i]["y"] for r in vs]
            rots = [r["c"][i]["rot"] for r in vs]
            scs = [r["c"][i]["sc"] for r in vs]
            y0, ymin, ylast = ys[0], min(ys), ys[-1]
            lift = y0 - ymin
            screen_lift = lift * Gc
            if not (3.2 <= lift <= 5.6 and 10.0 <= screen_lift <= 17.0):
                crumb_bad.append(f"crumb{i} 上升幅度 local={lift:.2f} screen={screen_lift:.2f}")
            if not (5.0 <= max(rots) - min(rots) <= 45.5):
                crumb_bad.append(f"crumb{i} 旋转 {max(rots) - min(rots):.1f}° 应 >0 且 ≤45°")
            if not (ylast - y0 >= 1.2 and max(ys) - ymin >= 2.5):
                crumb_bad.append(f"crumb{i} 未落回贴土面 y0={y0:.2f} ymin={ymin:.2f} ylast={ylast:.2f} max={max(ys):.2f}")
            if not (0.95 <= max(scs) <= 1.001 and scs[-1] <= 0.2):
                crumb_bad.append(f"crumb{i} 缩放应 1→0 缩没 max={max(scs):.3f} last={scs[-1]:.3f}")
        vis_dur = (vis_rows[-1]["t"] - vis_rows[0]["t"]) / 1000.0
        if not (1.1 <= vis_dur <= 1.5):
            crumb_bad.append(f"土屑总时长应约 1.2–1.5s 实测 {vis_dur:.2f}s")
        if cs[-1]["any"] or any(c["d"] != "none" for c in cs[-1]["c"]):
            crumb_bad.append("采样结束时仍有土屑")
    check(
        "土屑一次性特效（真实通道浇水 4→5 跨过 n≈4.4）：4 块实色土屑短弧上升约 10–16 画面 px、旋转 ≤45°、落回贴土面沉入缩到 0 后隐藏，全程无 opacity 属性，约 1.2–1.5s 后全部 display:none",
        not crumb_bad,
        "; ".join(crumb_bad[:8]) + f" samples={len(cs)} vis={len(vis_rows)}",
    )
    # 重绘不重复触发：同养分 refresh（Realtime 回声/重绘等价路径）后 600ms 内不得出现土屑
    page_te.evaluate(CRUMB_SAMPLER_JS, 600)
    refresh_bloom(page_te)
    page_te.wait_for_function("() => window.__crumbRun === false", timeout=3000)
    cs_re = page_te.evaluate("() => window.__crumbSamples.slice()")
    check(
        "土屑不重复触发：5 养分重绘/刷新（refreshBloomState）后 600ms 内无任何土屑显示",
        len(cs_re) >= 5 and not any(r["any"] for r in cs_re),
        f"samples={len(cs_re)} any={sum(1 for r in cs_re if r['any'])}",
    )
    # 已达高养分重新打开花房不触发
    close_stage(page_te)
    set_planted("rose", 12, 0, False, water=3, fertilizer=3)
    refresh_bloom(page_te)
    wait_entry(page_te, lambda e: e["species"] == "rose", "高养分重开前置入口")
    open_stage(page_te)
    wait_stage_js(page_te, "(s) => s.g === '0.400' && s.motion === true", desc="高养分重开 g=0.400 动效通道")
    page_te.evaluate(CRUMB_SAMPLER_JS, 700)
    page_te.wait_for_function("() => window.__crumbRun === false", timeout=3000)
    cs_hi = page_te.evaluate("() => window.__crumbSamples.slice()")
    check(
        "土屑不重复触发：12 养分重新打开花房（已达破土阈值）动效通道 700ms 内无任何土屑显示",
        len(cs_hi) >= 5 and not any(r["any"] for r in cs_hi),
        f"samples={len(cs_hi)} any={sum(1 for r in cs_hi if r['any'])}",
    )
    # empty_pool 兜底（动效通道·已无未解锁品种的边界态）：不播摇袋/抽种动画，直接落终局 done + 轻提示
    patch_state(phase="seedbag", species="rose", nutrients=0, overflow=0, fed=False)
    refresh_bloom(page_te)
    wait_stage_js(
        page_te,
        "(s) => s.phase === 'seedbag' && s.seedbagVisible === true && s.seedbagBtnVisible === true && s.seedbagState === 'idle' && s.motion === true",
        desc="empty_pool 前置种子袋界面",
    )
    install_flow_observer(page_te)
    reset_fx_log(page_te)
    reset_hints(page_te)
    rpc_before = rpc_count(page_te, "bloom_open_seedbag")
    page_te.locator(".bloom-stage__seedbag-btn").click()
    wait_rpc(page_te, "bloom_open_seedbag", rpc_before)
    wait_stage_js(
        page_te,
        "(s) => s.phase === 'done' && s.doneActionVisible === true && s.seedbagVisible === false && s.seedRevealVisible === false && s.seedbagState === 'idle'",
        desc="empty_pool 直接落终局 done",
    )
    st_ep = stage_snap(page_te)
    ep_flow = flow_log(page_te)
    ep_fx = fx_log(page_te)
    check(
        "empty_pool 兜底（动效通道）：点种子袋不播摇袋/开袋/落土动画、不弹揭晓；提示「花谱已经齐啦」并直接落终局态 done（花谱已齐 / 去花谱赏花）",
        rpc_count(page_te, "bloom_open_seedbag") - rpc_before == 1
        and all(e["seedbagDraw"] == "idle" and not e["seedfly"] and not e["bagShaking"]
                and not e["bagOpening"] and not e["revealVisible"] for e in ep_flow)
        and not any(("bagglow" in x or "bagspark" in x or "soilripple" in x or "soilcrumb" in x) for x in ep_fx)
        and wait_hint(page_te, "花谱已经齐啦")
        and st_ep["phase"] == "done" and st_ep["doneActionText"] == "去花谱赏花"
        and st_ep["name"] == "花谱已齐"
        and st_ep["copy"] == "这一批花都开好了，更多新花正在来的路上"
        and st_ep["seedRevealVisible"] is False and st_ep["seedbagState"] == "idle"
        and bloom_snapshot(page_te)["state"]["phase"] == "done",
        f"flow={ep_flow[:6]} fx={ep_fx[:10]} hints={hints(page_te)} stage={st_ep}",
    )
    ctx_te.close()

    print("== 14. 测试重置 + 养分 1→30 全量逐档（真实点击水滴 30 次，逐档核对文案/进度/顶栏/画面指标）==", flush=True)
    ctx_sw, page_sw = session_context(browser, ctx)
    check(
        "全量逐档 context 复用已登录会话就绪（非登录页、应用主界面已挂载）",
        page_sw.evaluate("() => document.body.dataset.appReady === '1'") and page_sw.locator("#bloomEntry:not([hidden])").count() == 1,
        page_sw.url,
    )
    open_stage(page_sw)
    wait_stage(page_sw, lambda s: s["testResetVisible"] is True, "全量逐档花房打开")
    ledger_before = {
        "login": len(get_ledger("login")),
        "create": len(get_ledger("create")),
        "complete": len(get_ledger("complete")),
    }
    reset_hints(page_sw)
    rpc_before = rpc_count(page_sw, "bloom_test_reset")
    page_sw.locator(".bloom-stage__testreset").click()
    wait_rpc(page_sw, "bloom_test_reset", rpc_before)
    wait_stage(
        page_sw,
        lambda s: s["g"] == "0.000" and s["water"] == "60" and s["fertilizer"] == "60"
        and s["progressLabel"] == "养分 0 / 30" and s["copy"] == STAGE_COPY[0],
        timeout_ms=5000, desc="测试重置后回到玫瑰 0 养分 / 60 水 / 60 肥",
    )
    rs = stage_snap(page_sw)
    snap_rs = bloom_snapshot(page_sw)
    book_rs = get_book()
    check(
        "测试重置「测试重置」按钮：重置为玫瑰 0 养分、水滴/花肥各 60、进度 0/30、提示「已重置」",
        rs["phase"] == "planted" and rs["name"] == "玫瑰" and rs["g"] == "0.000"
        and rs["copy"] == STAGE_COPY[0] and rs["water"] == "60" and rs["fertilizer"] == "60"
        and rs["progressHidden"] is False and rs["progressLabel"] == "养分 0 / 30"
        and rs["progressNow"] == "0" and fill_pct_style_ok(rs["progressFillStyleWidth"], 0)
        and rs["waterDisabled"] is False and rs["fertDisabled"] is False
        and wait_hint(page_sw, "已重置：养分清零，水滴/花肥各 60"),
        f"stage={rs} hints={hints(page_sw)}",
    )
    hint_rs = bloom_hint_record(page_sw)
    check(
        "测试重置落库：wallet 60/60、state planted/rose/0/0/false、花谱仅玫瑰（未入谱 0 次）、lockedCount=29、无 newUnlock/book_seen_at；本机引导记录清空重建 baseline",
        snap_rs["wallet"] == {"water": 60, "fertilizer": 60}
        and state_core(snap_rs) == {"phase": "planted", "species": "rose", "nutrients": 0, "overflow": 0, "fed": False}
        and len(snap_rs["book"]) == 1 and snap_rs["book"][0]["species"] == "rose"
        and snap_rs["book"][0]["status"] == "waiting" and snap_rs["book"][0]["bloomCount"] == 0
        and snap_rs["book"][0]["firstBloomAt"] is None
        and snap_rs["lockedCount"] == 29
        and "newUnlock" not in snap_rs and "book_seen_at" not in snap_rs["wallet"]
        and len(book_rs) == 1 and book_rs[0]["species"] == "rose"
        and book_rs[0]["bloom_count"] == 0 and book_rs[0]["first_bloom_at"] is None
        and book_rs[0]["last_bloom_at"] is None
        and get_book_row("tulip") is None and get_book_row("lily") is None
        and rs["bookTipVisible"] is False and rs["bookLit"] is False
        and hint_rs is not None and hint_rs["rec"]["init"] is True
        and hint_rs["rec"]["entry"] == [] and hint_rs["rec"]["card"] == [],
        f"snap={snap_rs['wallet']}/{snap_rs['state']} book={book_rs} hints={hint_rs}",
    )
    ledger_after = {
        "login": len(get_ledger("login")),
        "create": len(get_ledger("create")),
        "complete": len(get_ledger("complete")),
    }
    check(
        "测试重置保留 bloom_ledger（每日/待办入账幂等账本不被清空；重置后再登录不白送水滴）",
        ledger_after == ledger_before and ledger_before["login"] == 1,
        f"before={ledger_before} after={ledger_after}",
    )
    # 未盛开剪影随当前植株真实养分取形态（seed / sprout / bud；bloom 映射 bud，不提前露彩色盛开图）
    sil_bad = []
    for n_sil, want_form in ((1, "seed"), (8, "sprout"), (22, "bud"), (30, "bud")):
        patch_state(nutrients=n_sil, fed=True, overflow=0)
        refresh_bloom(page_sw)
        target_g = f"{n_sil / 30:.3f}"
        wait_stage(page_sw, lambda s, tg=target_g: s["g"] == tg, f"剪影前置 {n_sil} 养分")
        b_sil = open_book(page_sw)
        cards_sil = [c for c in b_sil["cards"] if not c["blank"]]
        rc_sil = next((c for c in cards_sil if c["species"] == "rose"), None)
        if not (len(cards_sil) == 1 and rc_sil is not None
                and rc_sil["status"] == "growing" and rc_sil["statusText"] == "正在生长"
                and rc_sil["unopened"] is True and rc_sil["bloomed"] is False
                and rc_sil["artSilhouette"] is True and rc_sil["artBloom"] is False
                and rc_sil["artForm"] == want_form and rc_sil["artSvgForm"] == want_form
                and rc_sil["artSvgCount"] == 1 and "grayscale(1)" in rc_sil["artFilter"]
                and 0 < float(rc_sil["artOpacity"] or "1") <= 0.7
                and rc_sil["date"] == "" and rc_sil["count"] == ""
                and rc_sil["goText"] == "" and rc_sil["goExists"] is False
                and rc_sil["pickExists"] is False and rc_sil["isNew"] is False
                and rc_sil["role"] == ""):
            sil_bad.append(f"n={n_sil} want={want_form} got={rc_sil}")
        close_book(page_sw)
    check(
        "未盛开花谱剪影随真实养分（未入谱但已施肥）：1→seed / 8→sprout / 22→bud / 30→bud（不提前显示彩色盛开图），状态「正在生长」，不可点",
        not sil_bad,
        "; ".join(sil_bad),
    )
    # 恢复 0 养分进入逐档点击，并采集 0 养分基准画面指标
    patch_state(nutrients=0, fed=False, overflow=0)
    refresh_bloom(page_sw)
    wait_stage(page_sw, lambda s: s["g"] == "0.000" and s["progressLabel"] == "养分 0 / 30" and s["water"] == "60", "剪影检查后归零")
    m0 = page_sw.evaluate(SWEEP_METRICS_JS)
    # 真实点击水滴 30 次（60 → 30），逐档收集快照与画面指标
    feed_rpc0 = rpc_count(page_sw, "bloom_feed")
    fetch_err0 = len(fetch_errors(page_sw))
    warn0 = len(page_warns(page_sw))
    click0 = len(res_clicks(page_sw))
    sweep = []
    lost_clicks = []
    for n in range(1, 31):
        # 不逐档 wait_rpc：页面内轮询等待真实 UI 水位/进度/养分变化（同时证明该次 RPC 已落地），
        # 并在命中同一次调用里顺带采 SWEEP_METRICS_JS；循环外统一核对 bloom_feed 恰好 30 次。
        # 测试运行偶发单次点击未生效（UI 停在上一档、无 bloom_feed 记录；根因未最终定位，既可能是
        # 点击事件未送达，也可能是请求发出前/传输中失败）：未生效时先回读服务端权威状态，
        # 已落库（仅响应丢失）绝不补点第二次；确实未到达才补点一次（最多 3 次尝试，留痕在 lost_clicks）。
        target_g = f"{min(1.0, n / 30):.3f}"
        out_n = False
        for attempt in range(1, 4):
            page_sw.locator('.bloom-stage__resbtn[data-res="water"]').click()
            out_n = wait_stage_metrics_js(
                page_sw,
                "(s, a) => s.g === a.g && s.water === a.water && s.progressNow === a.now && s.progressLabel === a.label",
                SWEEP_METRICS_JS,
                arg={"g": target_g, "water": str(60 - n), "now": str(n), "label": f"养分 {n} / 30"},
                timeout_ms=5000, desc=f"逐档养分 {n}",
            )
            if out_n is not False:
                break
            refresh_bloom(page_sw)
            out_after = wait_stage_metrics_js(
                page_sw,
                "(s, a) => s.g === a.g && s.water === a.water && s.progressNow === a.now && s.progressLabel === a.label",
                SWEEP_METRICS_JS,
                arg={"g": target_g, "water": str(60 - n), "now": str(n), "label": f"养分 {n} / 30"},
                timeout_ms=2500, desc=f"逐档养分 {n} 回读",
            )
            if out_after is not False:
                lost_clicks.append(f"n={n}#{attempt}:落库仅响应丢失")
                print(f"    [逐档] n={n} 第 {attempt} 次点击未收到响应，回读服务端确认已落库（不补点）", flush=True)
                out_n = out_after
                break
            cur = stage_snap(page_sw) or {}
            lost_clicks.append(f"n={n}#{attempt}:未到达(UI停{cur.get('progressLabel')})")
            print(f"    [逐档] n={n} 第 {attempt} 次点击未到达（UI 停 {cur.get('progressLabel')}），回读服务端后补点；"
                  f"warns={page_warns(page_sw)[warn0:]} clicks={len(res_clicks(page_sw)) - click0}", flush=True)
        if out_n is False:
            # 采集当前现场（可能停在上一档），供后续各分段断言逐条报出差异；总体到达断言仍会失败
            sweep.append({
                "n": n, "ok": False,
                "snap": stage_snap(page_sw) or {},
                "metrics": page_sw.evaluate(SWEEP_METRICS_JS),
            })
        else:
            sweep.append({"n": n, "ok": True, "snap": out_n["snap"], "metrics": out_n["metrics"]})
    net_errs = fetch_errors(page_sw)[fetch_err0:]
    if net_errs or lost_clicks:
        print(f"    [逐档诊断] lost={lost_clicks} netErr={net_errs} "
              f"clicks={len(res_clicks(page_sw)) - click0} warns={page_warns(page_sw)[warn0:][-8:]}", flush=True)
    check(
        "逐档点击水滴 30 次全部到达（每档 g/水位/进度同步；bloom_feed 恰好 30 次）",
        len(sweep) == 30 and all(r["ok"] for r in sweep)
        and rpc_count(page_sw, "bloom_feed") - feed_rpc0 == 30,
        f"bad={[r['n'] for r in sweep if not r['ok']]} feed={rpc_count(page_sw, 'bloom_feed') - feed_rpc0} "
        f"lost={lost_clicks} netErr={net_errs}",
    )
    copy_bad, prog_bad, entry_bad, visual_bad = [], [], [], []
    for r in sweep:
        n, s, m = r["n"], r["snap"], r["metrics"]
        want_copy = STAGE_COPY[STAGE_BY_N[n]]
        if not s:
            copy_bad.append(f"n={n} 未到达（无快照）")
            prog_bad.append(f"n={n} 未到达（无快照）")
            entry_bad.append(f"n={n} 未到达（无快照）")
            visual_bad.append(f"n={n} 未到达（无画面指标）")
            continue
        if s.get("copy") != want_copy:
            copy_bad.append(f"n={n} copy={s.get('copy')!r} want={want_copy!r}")
        ratio = s["progressFillRatio"]
        if not (
            s["progressHidden"] is False and s["progressRole"] == "progressbar"
            and s["progressMax"] == "30" and s["progressNow"] == str(n)
            and s["progressLabel"] == f"养分 {n} / 30"
            and fill_pct_style_ok(s["progressFillStyleWidth"], n)
            and ratio is not None and abs(ratio - n / 30) <= 0.02
        ):
            prog_bad.append(f"n={n} label={s['progressLabel']} now={s['progressNow']} width={s['progressFillStyleWidth']} ratio={ratio}")
        want_entry = ENTRY_BY_N[n]
        if not (s["entry"]["stage"] == want_entry and s["entry"]["species"] == "rose"
                and s["entry"]["aria"] == expected_aria("rose", want_entry)
                and s["name"] == "玫瑰" and s["plantAria"] == "一株正在生长的玫瑰"):
            entry_bad.append(f"n={n} entry={s['entry']} name={s['name']}")
        if m is None:
            visual_bad.append(f"n={n} metrics=None")
            continue
        # 全程：植株实体可见、实体部件无 0<opacity<1、降级/静帧土屑恒隐藏、旧 cotylFall 已移除
        if m["plantDisplay"] == "none":
            visual_bad.append(f"n={n} 植株不应隐藏")
        if m["solidOpacityBad"]:
            visual_bad.append(f"n={n} 实体部件出现 0<opacity<1 {m['solidOpacityBad']}")
        if m["crumbsShown"] != 0:
            visual_bad.append(f"n={n} 降级/静帧土屑应隐藏 crumbs={m['crumbsShown']}")
        if m["cotylFallExists"]:
            visual_bad.append(f"n={n} 旧 cotylFall DOM 仍存在")
        # 种子：0–5 完整实色；5→7 两瓣实色下落沉入土堆（y 递增），8 起 display:none
        if n <= 7:
            if not (m["seedDisplay"] != "none" and m["seedOpacity"] is None):
                visual_bad.append(f"n={n} 种子应实色可见 seed={m['seedDisplay']}/{m['seedOpacity']}")
            if n <= 4:
                sl, sr = m["seedLNums"] or [], m["seedRNums"] or []
                if not (len(sl) >= 3 and len(sr) >= 3 and sl[0] < -0.1 and sr[0] > 0.1
                        and sl[2] < -0.5 and sr[2] > 0.5):
                    visual_bad.append(f"n={n} 裂壳两瓣应分开 seedL={sl} seedR={sr}")
            else:
                if not (len(m["seedLNums"]) >= 2 and len(m["seedRNums"]) >= 2):
                    visual_bad.append(f"n={n} 种壳位移缺失")
                elif n == 7 and not (m["seedLNums"][1] >= 12.0 and m["seedRNums"][1] >= 12.0):
                    visual_bad.append(f"n=7 种壳应已下落入土堆 y={m['seedLNums'][1]}/{m['seedRNums'][1]}")
        elif m["seedDisplay"] != "none":
            visual_bad.append(f"n={n} 种子应已退场 seed={m['seedDisplay']}")
        # 弧形裂缝：clip 在土堆轮廓内、只用 dashoffset；0 none，1–8 可见，9 起 none；无 opacity
        if m["crackClip"] != "url(#bl-moundClip)" or m["crackInside"] is not True:
            visual_bad.append(f"n={n} 裂缝应落在土堆 clip 内 clip={m['crackClip']} inside={m['crackInside']}")
        if m["crackOpacity"] is not None:
            visual_bad.append(f"n={n} 裂缝不应带 opacity={m['crackOpacity']}")
        if n == 0 or n >= 9:
            if m["crackDisplay"] != "none":
                visual_bad.append(f"n={n} 裂缝应隐藏 crack={m['crackDisplay']}")
        elif m["crackDisplay"] != "inline":
            visual_bad.append(f"n={n} 裂缝应可见 crack={m['crackDisplay']}")
        # 茎：0–2 尚未抽出（display:none），3 起 inline 实色；圆顶贝塞尔封口、顶端宽/中下宽 45–60%、高光不出圆顶
        if n <= 2:
            if m["stemDisplay"] != "none":
                visual_bad.append(f"n={n} 茎尚未抽出 stem={m['stemDisplay']}")
        elif m["stemDisplay"] == "none":
            visual_bad.append(f"n={n} 茎应可见")
        if m["stemOpacity"] is not None:
            visual_bad.append(f"n={n} 茎不应带 opacity={m['stemOpacity']}")
        if not (m["stemHasCap"] is True and m["stemRatio"] is not None and 0.45 <= m["stemRatio"] <= 0.60):
            visual_bad.append(f"n={n} 茎顶应圆头封顶且顶端/中下宽 45–60% cap={m['stemHasCap']} ratio={m['stemRatio']}")
        if n >= 3:
            if m["stemHiInside"] is not True:
                visual_bad.append(f"n={n} 茎高光应完全在茎体内（不穿出圆顶）")
            elif not (m["stemHiTopY"] is not None and m["stemYTop"] is not None and m["stemHiTopY"] > m["stemYTop"] + 0.05):
                visual_bad.append(f"n={n} 茎高光顶端应低于圆顶 stemHiTop={m['stemHiTopY']} stemTop={m['stemYTop']}")
        # 顶芽/卷叶尖：1–15 贴茎顶实性可见（随株高放大），16 起花苞实体接手 display:none
        if 1 <= n <= 15:
            if not (m["tipDisplay"] != "none" and m["tipOpacity"] is None):
                visual_bad.append(f"n={n} 顶芽应实色可见 tip={m['tipDisplay']}/{m['tipOpacity']}")
            tn = m["tipNums"] or []
            if len(tn) >= 4 and m["stemDisplay"] != "none":
                dy = tn[1] - (m["stemYTop"] or 0)
                if not (0.0 <= dy <= 3.5):
                    visual_bad.append(f"n={n} 顶芽基座应贴茎顶 dy={dy:.2f}")
        elif m["tipDisplay"] != "none":
            visual_bad.append(f"n={n} 花苞接手后顶芽应隐藏 tip={m['tipDisplay']}")
        if m["spearDisplay"] not in ("", "none"):
            visual_bad.append(f"n={n} 玫瑰不应出现单子叶卷叶尖 spear={m['spearDisplay']}")
        # 双子叶子叶：5–30 永久实色可见，嫩绿→成熟绿（不黄不褐），缩到约 65% 并向茎基靠拢
        if n <= 4:
            if m["cotylDisplay"] != "none":
                visual_bad.append(f"n={n} 子叶尚未出土 cotyl={m['cotylDisplay']}")
        else:
            if not (m["cotylDisplay"] != "none" and m["cotylOpacity"] is None):
                visual_bad.append(f"n={n} 子叶应实色常驻 cotyl={m['cotylDisplay']}/{m['cotylOpacity']}")
            fill = m["cotylFill"] or ""
            if n <= 8 and fill != "#8fb37c":
                visual_bad.append(f"n={n} 子叶应嫩绿 fill={fill}")
            elif n >= 27 and fill != "#6f9e66":
                visual_bad.append(f"n={n} 子叶应成熟绿 fill={fill}")
            if len(fill) == 7 and fill.startswith("#"):
                r0, g0, b0 = int(fill[1:3], 16), int(fill[3:5], 16), int(fill[5:7], 16)
                if not (g0 > r0 and g0 > b0):
                    visual_bad.append(f"n={n} 子叶应保持绿色（不黄不褐） fill={fill}")
        if n >= 12 and m["leafNodesShown"] < 1:
            visual_bad.append(f"n={n} 真叶应已萌发 leafNodesShown={m['leafNodesShown']}")
        # 花头/花托：n≤15 display:none；16 起实色完整可见；柔光仅 16 起
        if n <= 15:
            if m["flowerDisplay"] != "none":
                visual_bad.append(f"n={n} 花头不应出现 flowerDisplay={m['flowerDisplay']}")
            if m["flowerOpacity"] is not None:
                visual_bad.append(f"n={n} 花头不应带 opacity={m['flowerOpacity']}")
            if m["haloDisplay"] != "none":
                visual_bad.append(f"n={n} 柔光不应出现 haloDisplay={m['haloDisplay']}")
        else:
            if not (m["flowerDisplay"] != "none" and m["flowerOpacity"] is None):
                visual_bad.append(f"n={n} 花头应实色可见 flower={m['flowerDisplay']}/{m['flowerOpacity']}")
            if m["haloDisplay"] == "none" or not (m["haloOpacity"] and m["haloOpacity"] > 0):
                visual_bad.append(f"n={n} 柔光未出现 halo={m['haloDisplay']}/{m['haloOpacity']}")
        # 花苞壳（玫瑰）：16–23 实色 inline（23 起实色松开），24 开瓣接住轮廓后 display:none；全程无 opacity 属性
        if m["shellOpacity"] is not None:
            visual_bad.append(f"n={n} 花苞壳不应带 opacity={m['shellOpacity']}")
        if 16 <= n <= 23 and m["shellDisplay"] != "inline":
            visual_bad.append(f"n={n} 闭合/松开花苞壳应实色显示 shell={m['shellDisplay']}")
        if n >= 24 and m["shellDisplay"] != "none":
            visual_bad.append(f"n={n} 开瓣后花苞壳应实体隐藏 shell={m['shellDisplay']}")
        # 花心（玫瑰）：16–24 隐藏，25 开瓣中段后实色出现（无透明度淡入）
        if 16 <= n <= 24:
            if m["coreDisplay"] != "none":
                visual_bad.append(f"n={n} 花心尚未露出 core={m['coreDisplay']}")
        elif n >= 25 and m["flowerDisplay"] != "none" and m["coreDisplay"] != "inline":
            visual_bad.append(f"n={n} 花心应实色露出 core={m['coreDisplay']}")
        # 光尘（光效）：n≤22 完全不可见；23 起可见，总数 9 围绕花头 28–58
        if m["moteTotal"] != 9:
            visual_bad.append(f"n={n} 光尘总数应 9 实测 {m['moteTotal']}")
        if n <= 22:
            if not (m["moteShown"] == 0 and m["moteCount"] == 0):
                visual_bad.append(f"n={n} 光尘应完全不可见 shown={m['moteShown']} vis={m['moteCount']}")
        else:
            if not (4 <= m["moteCount"] <= 10 and m["moteShown"] == m["moteCount"]):
                visual_bad.append(f"n={n} 光尘应实显 4–10 粒 shown={m['moteShown']} vis={m['moteCount']}")
            if not (m["moteMinDist"] is not None and m["moteMinDist"] >= 28 and m["moteMaxDist"] <= 58):
                visual_bad.append(f"n={n} 光尘应围绕花头 28–58 实测 {m['moteMinDist']}/{m['moteMaxDist']}")
            if not (m["moteOpMin"] is not None and m["moteOpMin"] > 0.05 and m["moteOpMax"] <= 1.0):
                visual_bad.append(f"n={n} 光尘透明度异常 {m['moteOpMin']}/{m['moteOpMax']}")
    check("1→30 逐档文案与画面一致（6 段 0/5/8/16/23/27 全部命中）", not copy_bad, "; ".join(copy_bad[:6]))
    check("1→30 逐档进度条：文本 / aria-valuenow / 填充宽度比例全部随养分变化", not prog_bad, "; ".join(prog_bad[:6]))
    check("1→30 逐档顶栏形态与阈值 5/16/27 对齐（seed/sprout/bud/bloom）", not entry_bad, "; ".join(entry_bad[:6]))
    check("1→30 逐档画面指标：种子实色→裂壳弧形裂缝(clip 内)+顶芽→种壳实色沉土→子叶常驻绿/缩小→顶芽贴茎顶到 15→16 花苞实体接手→闭合壳实色→23 壳实色松开→24 壳实体隐藏/25 花心实色出现→开瓣/光尘→全程实体无 0<opacity<1、茎圆头高光内嵌，与阶段文案真实同步", not visual_bad, "; ".join(visual_bad[:12]))

    # === 连续性 / 分段演进（真实 DOM 指标：0 养分基准 + 1..30 sweep）===
    M = {0: m0}
    M.update({r["n"]: r["metrics"] for r in sweep if r["metrics"]})
    cont_bad = []
    sig_keys = ("seedDisplay", "seedTransform", "seedLTransform", "seedRTransform", "moundTransform",
                "crackDisplay", "crackDash", "crumbsShown", "stemDisplay", "stemD", "stemHiTopY",
                "cotylDisplay", "cotylTransform", "cotylLeafTransform", "cotylLeafRot", "cotylLeafScale", "cotylFill",
                "tipDisplay", "tipTransform", "leafSig", "petDisplay", "thornsShown", "thornSig",
                "flowerDisplay", "flowerScale", "shellDisplay", "shellOpacity",
                "petalSig", "coreDisplay", "coreScale", "haloOpacity", "haloDisplay",
                "moteShown", "moteCount", "moteR", "moteOpMin", "G", "sunOpacity")
    for n in range(0, 30):
        a, b = M.get(n), M.get(n + 1)
        if not a or not b:
            cont_bad.append(f"n={n} 缺指标")
            continue
        if all(a.get(k) == b.get(k) for k in sig_keys):
            cont_bad.append(f"n={n}→{n + 1} 画面零变化")
    check("0→30 全程无死区：每一对相邻整数养分的画面指标至少一项变化（真实 DOM 指标）", not cont_bad, "; ".join(cont_bad[:10]))

    seg_bad = []
    crack_dash = [M[n]["crackDash"][0] if M.get(n) and M[n]["crackDash"] else None for n in range(0, 10)]
    if not (all(v is not None for v in crack_dash[:6]) and strict_dec(crack_dash[:6])):
        seg_bad.append(f"弧形裂缝 0→5 应逐档生长（dashoffset 递减）{crack_dash[:6]}")
    if not (all(v is not None for v in crack_dash[5:10]) and strict_inc(crack_dash[5:10])):
        seg_bad.append(f"裂缝 5→9 应逐档合拢（dashoffset 递增）{crack_dash[5:10]}")
    mound_y = [M[n]["moundNums"][1] if M[n].get("moundNums") else None for n in range(0, 9)]
    if not (all(v is not None for v in mound_y[:6]) and strict_dec(mound_y[:6])):
        seg_bad.append(f"土面 0→5 应逐档隆起 {mound_y[:6]}")
    # 顶芽 1→15 随株高持续放大（6 养分起进入稳定增长；16 交给花苞）
    tip_k = [M[n]["tipNums"][3] if len(M[n].get("tipNums") or []) >= 4 else None for n in range(1, 16)]
    if not (all(v is not None for v in tip_k) and strict_inc(tip_k) and strict_inc(tip_k[4:])):
        seg_bad.append(f"顶芽 1→15 应逐档放大（5→15 持续递增）{tip_k}")
    # 种壳 5→7 实色下落（y 递增、不靠透明度退场）
    seed_y = [M[n]["seedLNums"][1] if len(M[n].get("seedLNums") or []) >= 2 else None for n in (5, 6, 7)]
    if not (all(v is not None for v in seed_y) and strict_inc(seed_y) and seed_y[-1] >= 12.0):
        seg_bad.append(f"种壳 5→7 应实色下沉（y 递增到 ≥12）{seed_y}")
    # 子叶：5→6 展开到满、6–8 保持；8→27 缩到约 65%（60–70%）；转向内收不散开/不脱落
    if not (M[5]["cotylLeafScale"] < M[6]["cotylLeafScale"]
            and abs(M[6]["cotylLeafScale"] - 1.0) < 1e-6 and abs(M[7]["cotylLeafScale"] - 1.0) < 1e-6
            and abs(M[8]["cotylLeafScale"] - 1.0) < 1e-6):
        seg_bad.append(f"子叶 5→6 展开到满、6–8 保持展开 {[M[n]['cotylLeafScale'] for n in (5, 6, 7, 8)]}")
    cot_scale = [M[n]["cotylLeafScale"] for n in range(8, 28)]
    if not strict_dec(cot_scale):
        seg_bad.append(f"子叶 8→27 应逐档缩小 {cot_scale}")
    if not all(abs(M[n]["cotylLeafScale"] - 0.65) < 1e-6 for n in range(27, 31)) or not (0.60 <= M[30]["cotylLeafScale"] <= 0.70):
        seg_bad.append(f"子叶 27→30 应稳定在约 65%（60–70%）{[M[n]['cotylLeafScale'] for n in (27, 28, 29, 30)]}")
    cot_rot = [M[n]["cotylLeafRot"] for n in range(5, 31)]
    if not (all(v < 0 for v in cot_rot) and abs(M[5]["cotylLeafRot"]) < abs(M[6]["cotylLeafRot"]) - 0.5):
        seg_bad.append(f"子叶应全程同向实色展开（5→6 展开）{cot_rot[:3]}")
    cot_rot_abs = [abs(M[n]["cotylLeafRot"]) for n in range(8, 28)]
    if not (strict_dec(cot_rot_abs) and abs(M[27]["cotylLeafRot"]) <= abs(M[6]["cotylLeafRot"]) * 0.78
            and all(abs(abs(M[n]["cotylLeafRot"]) - abs(M[30]["cotylLeafRot"])) < 1e-6 for n in range(27, 31))):
        seg_bad.append(f"子叶 8→27 应向茎基内收（转角幅值递减约 28%）并稳定到 30 {cot_rot_abs[:3]}..{cot_rot_abs[-2:]}")
    cot_y = []
    for _n in range(0, 31):
        _nums = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", (M[_n].get("cotylTransform") or ""))]
        cot_y.append(_nums[1] if len(_nums) >= 2 else None)
    cot_y_seg = cot_y[8:28]
    if not (all(v is not None for v in cot_y_seg) and strict_inc(cot_y_seg) and cot_y[30] - cot_y[8] >= 2.0):
        seg_bad.append(f"子叶 8→27 应逐档向茎基靠拢（y 递增 ≥2）y8={cot_y[8]} y27={cot_y[27]}")
    stem_top = [M[n]["stemYTop"] for n in range(0, 31)]
    if not (all(v is not None for v in stem_top) and strict_dec(stem_top)):
        seg_bad.append("茎高 0→30 应逐档上升（stemYTop 递减）")
    stem_ratio = [M[n]["stemRatio"] for n in range(0, 31)]
    if not (all(v is not None for v in stem_ratio) and all(0.45 <= v <= 0.60 for v in stem_ratio)
            and max(stem_ratio) - min(stem_ratio) < 0.01):
        seg_bad.append(f"茎顶端宽/中下宽 0→30 应恒定在 45–60%（极差 <1%）{stem_ratio[:3]}..")
    f_sc = [M[n]["flowerScale"] for n in range(16, 31)]
    if not strict_inc(f_sc):
        seg_bad.append(f"花头 16→30 应逐档长大 {f_sc}")
    halo_op = [M[n]["haloOpacity"] for n in range(16, 31)]
    if not strict_inc(halo_op):
        seg_bad.append(f"柔光 16→30 应逐档增强 {halo_op}")
    # 光尘：0–22 恒隐藏（r 保持基线 0.95），23→30 首粒半径逐档增大、可见粒数 5→9 不回落
    mote_r_pre = [M[n]["moteR"] for n in range(0, 23)]
    if not (all(v is not None and abs(v - 0.95) < 1e-6 for v in mote_r_pre)):
        seg_bad.append(f"光尘 0–22 应隐藏且半径保持基线 0.95 {mote_r_pre[:3]}..")
    mote_r = [M[n]["moteR"] for n in range(23, 31)]
    if not strict_inc(mote_r):
        seg_bad.append(f"光尘 23→30 应逐档变大 {mote_r}")
    mote_counts = [M[n]["moteCount"] for n in range(23, 31)]
    if not (mote_counts[0] >= 4 and mote_counts[-1] == 9
            and all(mote_counts[i + 1] >= mote_counts[i] for i in range(len(mote_counts) - 1))):
        seg_bad.append(f"光尘 23→30 可见粒数应增至 9 且不回落 {mote_counts}")
    if not (M[30]["moteOpMin"] > M[23]["moteOpMin"]):
        seg_bad.append(f"光尘 27→30 应渐强 opMin={M[23]['moteOpMin']}→{M[30]['moteOpMin']}")
    open_k = [M[n]["outerAvgK"] for n in range(23, 31)]
    open_t = [M[n]["outerAvgTilt"] for n in range(23, 31)]
    if not strict_inc(open_k):
        seg_bad.append(f"外瓣 23→30 应逐档张开（scale 递增）{open_k}")
    # 外层倾角 23→26 连续外展（26 外层已开满与 27 持平），27→30 late 再外展
    if not (strict_inc(open_t[:4]) and open_t[3] <= open_t[4] + 1e-9
            and all(open_t[i + 1] >= open_t[i] - 1e-9 for i in range(len(open_t) - 1))
            and strict_inc(open_t[4:])):
        seg_bad.append(f"外瓣 23→30 倾角应逐档外展（26→27 持平、27→30 再外展）{open_t}")
    # 花苞壳实体交接：22→23 实色松开但保持 inline，24 起 display:none（无透明度）
    if not (M[22]["shellDisplay"] == "inline" and M[23]["shellDisplay"] == "inline"
            and M[24]["shellDisplay"] == "none" and M[22]["shellTransform"] != M[23]["shellTransform"]):
        seg_bad.append(f"花苞壳 22/23 实色松开 → 24 实体隐藏异常 22={M[22]['shellDisplay']} 23={M[23]['shellDisplay']}/{M[23]['shellTransform']} 24={M[24]['shellDisplay']}")
    # 花心：22–24 隐藏，25→30 实色出现并逐档饱满
    core_disp = [M[n]["coreDisplay"] for n in range(22, 31)]
    if not (all(d == "none" for d in core_disp[:3]) and all(d == "inline" for d in core_disp[3:])):
        seg_bad.append(f"花心 22–24 隐藏、25 起实色出现异常 {core_disp}")
    core_sc = [M[n]["coreScale"] for n in range(25, 31)]
    if not (all(v is not None for v in core_sc) and strict_inc(core_sc)):
        seg_bad.append(f"花心 25→30 应逐档饱满 {core_sc}")
    Gs = [M[n]["G"] for n in range(0, 31)]
    if not (strict_dec(Gs[:28]) and strict_inc(Gs[27:])):
        seg_bad.append(f"镜头 0→27 拉远、27→30 轻推 {Gs[0]}..{Gs[27]}..{Gs[30]}")
    if not (1.03 <= Gs[30] / Gs[27] <= 1.05):
        seg_bad.append(f"27→30 镜头推近幅度应 3–5% 实测 {(Gs[30] / Gs[27] - 1) * 100:.2f}%")
    check(
        "分段演进连续：0→4 裂缝/土隆/顶芽 · 5→7 种壳实色沉土+子叶展开 · 8→15 子叶常驻绿/内收缩小+真叶 · 1→15 顶芽随株高放大 · 16→22 花苞闭合长大 · 22→23 苞壳实色松开/24 实体隐藏 · 25→30 花心露出/外瓣逐档外展/柔光/光尘/花头逐档增长 · 27→30 镜头推近 3–5%",
        not seg_bad,
        "; ".join(seg_bad),
    )
    m30_a = page_sw.evaluate(SWEEP_METRICS_JS)
    m30_b = page_sw.evaluate(SWEEP_METRICS_JS)
    check(
        "30 养分光尘定型可复现：降级/静帧通道重复采样完全一致，9 粒全部可见且无实体半透明",
        m30_a is not None and m30_b is not None
        and m30_a["moteSig"] == m30_b["moteSig"] == M[30]["moteSig"]
        and m30_a["moteCount"] == 9 and m30_a["moteShown"] == 9 and m30_a["solidOpacityBad"] == [],
        f"match={(m30_a or {}).get('moteSig') == (m30_b or {}).get('moteSig')} count={(m30_a or {}).get('moteCount')}",
    )
    st30 = stage_snap(page_sw)
    check(
        "30 养分终点：满进度 30/30（100%）、文案「开得正好，就今天」、信息区主按钮「收进花谱」可见且点击前无印章、资源按钮置灰、水位 30",
        st30["g"] == "1.000" and st30["copy"] == STAGE_COPY[5]
        and st30["progressLabel"] == "养分 30 / 30" and st30["progressNow"] == "30"
        and fill_pct_style_ok(st30["progressFillStyleWidth"], 30)
        and st30["archiveActionVisible"] is True and st30["archiveActionText"] == "收进花谱"
        and st30["archiveActionInInfo"] is True and st30["archiveBelowGarden"] is True
        and st30["archiveInViewport"] is True and st30["archiveNoteVisible"] is False
        and st30["archiveNoteStampExists"] is False
        and st30["waterDisabled"] is True and st30["fertDisabled"] is True
        and st30["water"] == "30" and st30["entry"]["stage"] == "bloom",
        str(st30),
    )
    # 再点一次重置：可反复测试；也把库留给后续人工测试（60/60）
    rpc_before = rpc_count(page_sw, "bloom_test_reset")
    page_sw.locator(".bloom-stage__testreset").click()
    wait_rpc(page_sw, "bloom_test_reset", rpc_before)
    ok_re = wait_stage_js(
        page_sw,
        "(s) => s.g === '0.000' && s.water === '60' && s.fertilizer === '60' && s.progressLabel === '养分 0 / 30' && s.archiveActionVisible === false && s.archiveActionHidden === true",
        timeout_ms=5000, desc="再次重置回到 0 养分 / 60 水 / 60 肥",
    )
    snap_re = bloom_snapshot(page_sw)
    check(
        "再次点击「测试重置」可反复重置（回到 0 养分 / 60 水 / 60 肥 / 花谱仅玫瑰）",
        ok_re and snap_re["wallet"] == {"water": 60, "fertilizer": 60}
        and snap_re["state"]["species"] == "rose" and snap_re["state"]["nutrients"] == 0
        and len(snap_re["book"]) == 1 and snap_re["book"][0]["species"] == "rose",
        f"snap={snap_re['wallet']}/{snap_re['state']} book={snap_re['book']}",
    )
    # 预置：除玫瑰与紫罗兰外 28 种全部已解锁待盛开（bloom_count=0），使种子袋抽奖池只剩紫罗兰 → 确定性抽中
    pool_fix = [sp for sp in SPECIES_ORDER if sp not in ("rose", "violet")]
    pool_rows = seed_book_rows(pool_fix, bloomed=False)
    check(
        "测试库预置花谱 28 行已解锁待盛开（除玫瑰/紫罗兰）→ 抽奖池仅剩紫罗兰（lockedCount=1）",
        len(pool_fix) == 28 and pool_rows is not None and len(pool_rows) == 28
        and all(r["bloom_count"] == 0 and r["first_bloom_at"] is None and r["last_bloom_at"] is None
                for r in pool_rows),
        f"n={len(pool_fix)} rows={len(pool_rows or [])}",
    )
    # === FX 种子袋演出（保留 html.e2e-stable 仅移除 __e2e_fx_off：白名单下摇袋 → 开袋 → 落土 → 揭晓）===
    patch_state(nutrients=30, overflow=2, fed=True)
    arch_setup = rpc_page(page_sw, "bloomArchive")
    refresh_bloom(page_sw)
    wait_stage_js(
        page_sw,
        "(s) => s.phase === 'seedbag' && s.seedbagVisible === true && s.seedbagState === 'idle'",
        desc="FX 种子袋前置 phase=seedbag（降级态）",
    )
    check(
        "FX 种子袋前置：玫瑰入谱 → phase=seedbag、溢余粮 2 保留给下一株",
        arch_setup["ok"] is True and arch_setup["state"]["phase"] == "seedbag"
        and arch_setup["state"]["overflow"] == 2 and arch_setup["state"]["nutrients"] == 0,
        str(arch_setup.get("state")),
    )
    close_stage(page_sw)
    page_sw.evaluate("() => { localStorage.removeItem('__e2e_fx_off'); }")
    bag_env = page_sw.evaluate("""() => ({
      stable: document.documentElement.classList.contains('e2e-stable'),
      fxOff: localStorage.getItem('__e2e_fx_off'),
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    })""")
    check(
        "FX 种子袋前置：保留 html.e2e-stable 仅移除 __e2e_fx_off（真实测试通道白名单动效），非 reduced-motion",
        bag_env["stable"] is True and bag_env["fxOff"] is None and bag_env["reduced"] is False,
        str(bag_env),
    )
    open_stage(page_sw)
    wait_stage_js(
        page_sw,
        "(s) => s.motion === true && s.phase === 'seedbag' && s.seedbagVisible === true && s.seedbagBtnVisible === true && s.seedbagState === 'idle' && s.seedbagRect != null && s.soilTop != null",
        desc="FX 种子袋界面打开（动效通道）",
    )
    st_bag0 = stage_snap(page_sw)
    bag_css = page_sw.evaluate("""() => {
      const el = document.querySelector('.bloom-seedbag__bag');
      if (!el) return null;
      const s = getComputedStyle(el);
      return { anim: s.animationName, dur: s.animationDuration, count: s.animationIterationCount };
    }""")
    sbr0, stop0 = st_bag0["seedbagRect"], st_bag0["soilTop"]
    check(
        "FX 种子袋静置土面：底部贴真实土堆顶面（+3px 压边）、水平居中；信息区不再显示「还有 N 种未解锁」（bagMeta 不存在）+ 余粮 +2 +「点开种子袋，看看下一朵是什么花」；白名单呼吸动画 bloom-seedbag-breathe 3.4s infinite",
        abs((sbr0["bottom"] - stop0["y"]) - 3.0) <= 2.5 and abs(sbr0["cx"] - stop0["x"]) <= 2.0
        and st_bag0["bagMetaExists"] is False and st_bag0["bagMetaVisible"] is False
        and "种未解锁" not in st_bag0["text"]
        and st_bag0["overflowHidden"] is False and st_bag0["overflowText"] == "下一株余粮 +2"
        and st_bag0["overflowHidden"] is False and st_bag0["overflowText"] == "下一株余粮 +2"
        and st_bag0["copy"] == "点开种子袋，看看下一朵是什么花"
        and st_bag0["archiveActionVisible"] is False
        and bag_css is not None and bag_css["anim"] == "bloom-seedbag-breathe"
        and bag_css["dur"] == "3.4s" and bag_css["count"] == "infinite",
        f"rect={sbr0} soil={stop0} css={bag_css} stage={st_bag0}",
    )
    install_flow_observer(page_sw)
    reset_fx_log(page_sw)
    install_fx_observer(page_sw)
    install_seedfly_sampler(page_sw, 1900)
    # 页面内（MutationObserver）记录摇袋/开袋瞬间的计算样式：shaking 480ms、opening 仅 200ms，
    # 若等 wait_for_function 看到 falling 后再发 evaluate 读 class，慢环境下 opening 已结束
    # （2026-12-16 runner 复跑实际踩到：读到时 is-opening 已撤、袋口动画已 none）。
    page_sw.evaluate("""() => {
      const btn = document.querySelector('.bloom-stage__seedbag-btn');
      window.__bagPhase = [];
      if (!btn) return;
      if (window.__bagPhaseObs) window.__bagPhaseObs.disconnect();
      let lastKey = '';
      const capture = () => {
        const b = document.querySelector('.bloom-stage__seedbag-btn');
        if (!b) return;
        const sh = b.classList.contains('is-shaking');
        const op = b.classList.contains('is-opening');
        const key = (sh ? 's' : '') + (op ? 'o' : '');
        if (key === lastKey) return;
        lastKey = key;
        const bag = document.querySelector('.bloom-seedbag__bag');
        const mouth = document.querySelector('.bloom-seedbag__mouth');
        const bs = bag ? getComputedStyle(bag) : null;
        const ms = mouth ? getComputedStyle(mouth) : null;
        window.__bagPhase.push({
          t: Math.round(performance.now()), shaking: sh, opening: op,
          bagAnim: bs ? bs.animationName : '', bagDur: bs ? bs.animationDuration : '', bagCount: bs ? bs.animationIterationCount : '',
          mouthAnim: ms ? ms.animationName : '', mouthDur: ms ? ms.animationDuration : '', mouthFill: ms ? ms.animationFillMode : '',
        });
      };
      window.__bagPhaseObs = new MutationObserver(capture);
      window.__bagPhaseObs.observe(btn, { attributes: true, attributeFilter: ['class'] });
      capture();
    }""")
    rpc_before = rpc_count(page_sw, "bloom_open_seedbag")
    click_res = page_sw.evaluate("""() => {
      const b = document.querySelector('.bloom-stage__seedbag-btn');
      b.click(); b.click();
      const stage = document.querySelector('.bloom-stage');
      const el = document.querySelector('.bloom-seedbag__bag');
      const s = el ? getComputedStyle(el) : null;
      return {
        seedbagState: stage ? (stage.dataset.seedbagDraw || '') : '',
        shakeCls: b.classList.contains('is-shaking'),
        anim: s ? s.animationName : '', dur: s ? s.animationDuration : '', count: s ? s.animationIterationCount : '',
      };
    }""")
    wait_rpc(page_sw, "bloom_open_seedbag", rpc_before)
    check(
        "FX 种子袋摇袋：点击瞬间进入 shaking（is-shaking，袋子 squash & stretch bloom-seedbag-shake 0.48s）；同帧双击 busy 守卫只调用一次 bloom_open_seedbag",
        click_res["seedbagState"] == "shaking"
        and click_res["shakeCls"] is True
        and click_res["anim"] == "bloom-seedbag-shake" and click_res["dur"] == "0.48s" and click_res["count"] == "1"
        and rpc_count(page_sw, "bloom_open_seedbag") - rpc_before == 1,
        f"click={click_res} calls={rpc_count(page_sw, 'bloom_open_seedbag') - rpc_before}",
    )
    try:
        page_sw.wait_for_function(
            "() => (window.__flowLog || []).some((e) => e.seedbagDraw === 'falling')",
            timeout=2500, polling=30,
        )
        falling_seen = True
    except PlaywrightTimeoutError:
        print("    [等待超时] FX 种子袋进入 falling 阶段（2500ms）", flush=True)
        falling_seen = False
    bag_phases = page_sw.evaluate("() => { if (window.__bagPhaseObs) window.__bagPhaseObs.disconnect(); return (window.__bagPhase || []).slice(); }")
    opening_rec = next((p for p in bag_phases if p.get("opening") and not p.get("shaking")), None)
    check(
        "FX 种子袋开袋：shaking → opening（is-opening），袋口动画 bloom-seedbag-mouth 0.2s forwards 展开，暖光团 bloom-fx--bagglow + 3 星点 bloom-fx--bagspark 溢出（光效半透明，袋子实体实色）",
        falling_seen and opening_rec is not None
        and opening_rec["mouthAnim"] == "bloom-seedbag-mouth"
        and opening_rec["mouthDur"] == "0.2s" and opening_rec["mouthFill"] == "forwards"
        and fx_log(page_sw).count("bloom-fx--bagglow") >= 1
        and fx_log(page_sw).count("bloom-fx--bagspark") == 3,
        f"falling={falling_seen} phases={bag_phases} fx={fx_log(page_sw)[:14]}",
    )
    t_rev_seen = None
    wait_stage_js(
        page_sw,
        "(s) => s.seedbagState === 'reveal' && s.seedRevealVisible === true && s.phase === 'planted' && s.seedbagVisible === false && s.seedRevealTitle.indexOf('种子袋开出「') === 0 && s.seedRect != null",
        timeout_ms=6000, desc="FX 种子袋落土后揭晓",
    )
    # 揭晓时新花种会 rebuildPlant（新 SVG 的 #bl-plantWrap 初始无 transform，动效通道在下一帧 rAF 才写入镜头变换）：
    # 若在首帧绘制前用 getScreenCTM 采样土堆坐标，会拿到未变换的 viewBox 坐标（x=150/y=232.5）而非真实落点。
    rev_painted = wait_js(page_sw, """() => {
      const st = document.querySelector('.bloom-stage');
      const pw = document.querySelector('.bloom-stage__svg #bl-plantWrap');
      const t = pw && pw.getAttribute('transform');
      return !!(st && pw && t && t.indexOf('scale(') >= 0 && st.dataset.phase === 'planted');
    }""", timeout_ms=2500, desc="揭晓后新植株首帧已绘制（plantWrap 变换就位）")
    st_rev = stage_snap(page_sw)
    t_rev_seen = time.time()
    snap_rev = bloom_snapshot(page_sw)
    drawn_fx = snap_rev["state"]["species"]
    drawn_fx_name = SPECIES_META[drawn_fx][0]
    drawn_fx_lang = SPECIES_META[drawn_fx][1]
    rev_text = st_rev["seedRevealText"]
    sr_rev, stop_rev = st_rev["seedRect"], st_rev["soilTop"]
    en_rev = entry_snap(page_sw)
    check(
        "FX 种子袋揭晓：抽中唯一未解锁的紫罗兰并落土、继承余粮 2（养分 2/30、overflow 清零、余粮提示隐藏）、新种子实体落在土堆区域内；种子袋退场、顶栏同步；揭晓「种子袋开出「紫罗兰」」+ 花语、无次数文案、不遮挡",
        drawn_fx == "violet"
        and state_core(snap_rev) == {"phase": "planted", "species": "violet", "nutrients": 2, "overflow": 0, "fed": False}
        and snap_rev["lockedCount"] == 0 and len(snap_rev["book"]) == 30
        and st_rev["name"] == drawn_fx_name and st_rev["plantAria"] == f"一株正在生长的{drawn_fx_name}"
        and st_rev["copy"] == STAGE_COPY[0]
        and st_rev["progressHidden"] is False and st_rev["progressLabel"] == "养分 2 / 30" and st_rev["progressNow"] == "2"
        and st_rev["overflowHidden"] is True and st_rev["seedbagVisible"] is False
        and st_rev["seedRevealTitle"] == f"种子袋开出「{drawn_fx_name}」"
        and st_rev["seedRevealLang"] == f"花语 · {drawn_fx_lang}"
        and st_rev["seedRevealWithin"] is True
        and "首次" not in rev_text and "第" not in rev_text and "次" not in rev_text
        and sr_rev is not None and stop_rev is not None
        and abs(sr_rev["cx"] - stop_rev["x"]) <= 12 and abs(sr_rev["cy"] - stop_rev["y"]) <= 18
        and sr_rev["top"] >= 0 and sr_rev["bottom"] <= st_rev["gardenRect"]["height"] + 1
        and sr_rev["left"] >= 0 and sr_rev["right"] <= st_rev["gardenRect"]["width"] + 1
        and en_rev["species"] == drawn_fx and en_rev["stage"] == "seed"
        and en_rev["aria"] == expected_aria(drawn_fx, "seed"),
        f"snap={snap_rev['state']} drawn={drawn_fx} stage={st_rev} entry={en_rev}",
    )
    fl_bag = flow_log(page_sw)
    bag_states = []
    for e in fl_bag:
        if not bag_states or bag_states[-1] != e["seedbagDraw"]:
            bag_states.append(e["seedbagDraw"])
    bag_order_ok = all(st in bag_states for st in ("shaking", "opening", "falling", "landed", "reveal")) and (
        bag_states.index("shaking") < bag_states.index("opening") < bag_states.index("falling")
        < bag_states.index("landed") < bag_states.index("reveal")
    )
    fx_bag = fx_log(page_sw)
    sf = seedfly_samples(page_sw)
    sf_ok = (
        len(sf) >= 6
        and all(s["display"] != "none" and s["op"] >= 0.99 and s["w"] > 2 and s["h"] > 2 for s in sf)
        and max(s["y"] for s in sf) > min(s["y"] for s in sf) + 20
        and min(s["y"] for s in sf) < sf[0]["y"] - 1.5
        and ((sf[-1]["x"] - stop_rev["x"]) ** 2 + (sf[-1]["y"] - stop_rev["y"]) ** 2) ** 0.5 <= 10
        and all(abs(s["x"] - stop_rev["x"]) <= 6 for s in sf)
    )
    check(
        "FX 种子袋演出序列：shaking → opening → falling（种子实体实色抛物线下落：多帧位移、先微升后落、落点=真实土堆顶面 getScreenCTM 坐标）→ landed（土面涟漪 + 3 土屑）→ reveal；期间揭晓条未提前出现",
        bag_order_ok and sf_ok
        and fx_bag.count("bloom-fx--soilripple") >= 1 and fx_bag.count("bloom-fx--soilcrumb") == 3
        and all(not e["revealVisible"] for e in fl_bag if e["seedbagDraw"] != "reveal")
        and any(e["bagShaking"] for e in fl_bag) and any(e["bagOpening"] for e in fl_bag)
        and any(e["seedfly"] and (e["seedflyOpacity"] or 0) >= 0.99 for e in fl_bag),
        f"states={bag_states} sf_n={len(sf)} first={sf[0] if sf else None} last={sf[-1] if sf else None} soil={stop_rev} "
        f"painted={rev_painted} "
        f"fx={{glow:{fx_bag.count('bloom-fx--bagglow')},spark:{fx_bag.count('bloom-fx--bagspark')},ripple:{fx_bag.count('bloom-fx--soilripple')},crumb:{fx_bag.count('bloom-fx--soilcrumb')}}}",
    )
    wait_stage_js(
        page_sw,
        "(s) => s.seedbagState === 'idle' && s.seedRevealVisible === false && s.seedRevealText === ''",
        timeout_ms=4000, desc="FX 种子袋揭晓自动收起（~1.8s）",
    )
    st_auto = stage_snap(page_sw)
    auto_dt = time.time() - t_rev_seen
    leftover = page_sw.evaluate("""() => {
      const st = document.querySelector('.bloom-stage');
      if (!st) return null;
      const btn = st.querySelector('.bloom-stage__seedbag-btn');
      return {
        fx: (() => {
          const f = window.__bloomCanvasFx;
          const d = f && typeof f.debug === 'function' ? f.debug() : null;
          return d && d.fx ? d.fx.active : 0;
        })(),
        flycard: st.querySelectorAll('.bloom-stage__flycard, [data-role="flycard"]').length,
        seedfly: st.querySelectorAll('.bloom-stage__seedflight').length,
        shakeCls: !!(btn && (btn.classList.contains('is-shaking') || btn.classList.contains('is-opening'))),
        revealHidden: st.querySelector('[data-role="seedReveal"]').hidden,
        stampExists: !!st.querySelector('[data-role="noteStamp"]'),
        noteHidden: st.querySelector('[data-role="archiveNote"]').hidden,
      };
    }""")
    check(
        "FX 种子袋揭晓自动收起（约 1.8s 无需点击）：阶段状态回 idle、无残留特效/飞行种子/花卡/印章/花笺，新植株与新种子仍在土堆上",
        st_auto["seedbagState"] == "idle" and st_auto["seedRevealVisible"] is False
        and st_auto["phase"] == "planted" and st_auto["name"] == drawn_fx_name
        and st_auto["g"] == "0.067" and st_auto["copy"] == STAGE_COPY[0]
        and st_auto["progressLabel"] == "养分 2 / 30" and st_auto["progressNow"] == "2"
        and 1.4 <= auto_dt <= 2.2
        and leftover is not None and leftover["fx"] == 0 and leftover["flycard"] == 0 and leftover["seedfly"] == 0
        and leftover["shakeCls"] is False and leftover["revealHidden"] is True
        and leftover["stampExists"] is False and leftover["noteHidden"] is True
        and st_auto["seedRect"] is not None,
        f"auto={auto_dt:.2f}s stage={st_auto} leftover={leftover}",
    )
    ctx_sw.close()

    print("== 15. 花房改版：四时场景 / 自然彩蛋 / 照料轮播与署名 / 花礼 / 双端 Realtime / 降级 ==", flush=True)
    # ---------- 15.1 准备：M（动效通道：保留 e2e-stable 仅移除 __e2e_fx_off + 日期替身）、B（e2e-beta 降级默认） ----------
    ctx_m, page_m = session_context(browser, ctx)
    ctx_m.add_init_script(DATE_STUB_JS)
    page_m.evaluate("() => { localStorage.removeItem('__e2e_fx_off'); }")
    page_m.reload(wait_until="domcontentloaded")
    page_m.wait_for_selector("body[data-app-ready='1']", timeout=20000)
    page_m.wait_for_selector("body[data-list-ready='1']", timeout=20000)
    page_m.wait_for_selector("#bloomEntry:not([hidden])", timeout=10000)
    m_env = page_m.evaluate("""() => ({
      stable: document.documentElement.classList.contains('e2e-stable'),
      fxOff: localStorage.getItem('__e2e_fx_off'),
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      dateStub: typeof window.__setFixedNow === 'function' && typeof window.__clearFixedNow === 'function',
    })""")
    check(
        "花房改版 M（动效）前置：复用已登录会话 + 保留 html.e2e-stable 仅移除 __e2e_fx_off + 日期替身生效、非 reduced-motion",
        page_m.evaluate("() => document.body.dataset.appReady === '1'") is True
        and m_env["stable"] is True and m_env["fxOff"] is None and m_env["reduced"] is False
        and m_env["dateStub"] is True,
        str(m_env),
    )

    ctx_b, page_b = new_test_context(browser)
    ctx_b.add_init_script(DATE_STUB_JS)
    check("第二账号（e2e-beta）登录成功进入主页", login(page_b, BASE, SECOND_USER, TEST_PASSWORD), page_b.url)
    b_env = page_b.evaluate("""() => ({
      stable: document.documentElement.classList.contains('e2e-stable'),
      fxOff: localStorage.getItem('__e2e_fx_off'),
      dateStub: typeof window.__setFixedNow === 'function',
    })""")
    check(
        "花房改版 B（降级）前置：html.e2e-stable + __e2e_fx_off=1（降级通道）+ 日期替身就绪",
        b_env["stable"] is True and b_env["fxOff"] == "1" and b_env["dateStub"] is True,
        str(b_env),
    )

    me = page_m.evaluate("""async () => {
      const m = await import('/js/auth.js');
      return await m.auth.getCurrentUser();
    }""")
    profs = rest("GET", "profiles?select=id,username,display_name") or []
    prof_by_id = {p["id"]: p for p in profs}
    alpha_prof = next((p for p in profs if p["username"] == "e2e-alpha"), None)
    beta_prof = next((p for p in profs if p["username"] == SECOND_USER), None)
    if not alpha_prof and me and me.get("id") in prof_by_id:
        alpha_prof = prof_by_id[me["id"]]
    me_id = (alpha_prof or {}).get("id") or (me or {}).get("id")
    ALPHA_NAME = (alpha_prof or {}).get("display_name") or (me or {}).get("displayName") or "E2E-Alpha"
    BETA_ID = (beta_prof or {}).get("id") or ""
    BETA_NAME = (beta_prof or {}).get("display_name") or "E2E-Beta"
    check(
        "测试库账号解析：当前登录为 e2e-alpha（E2E-Alpha）、对方为 e2e-beta（E2E-Beta），并含 admin 分析看板账号（被排除）",
        bool(me_id) and bool(BETA_ID) and me_id != BETA_ID
        and ALPHA_NAME == "E2E-Alpha" and BETA_NAME == "E2E-Beta"
        and any(p.get("username") == "admin" for p in profs),
        f"me={me and {k: me.get(k) for k in ('id','username','displayName')}} names={ALPHA_NAME}/{BETA_NAME}",
    )

    rpc_page(page_m, "bloomTestReset")
    set_planted("rose", 10, 0, False, water=10, fertilizer=10)
    # 2026-12-26 来访者玩法：测试重置会清空 visitor 列，随后 bloom_get_state 的懒评估会按当天骰
    # 随机决定是否来客；E2E 用测试置位钉死「今日无访客」，下面按场景显式置入访客。
    visitor_test_set(page_m, None)
    refresh_bloom(page_m)
    refresh_bloom(page_b)
    page_m.wait_for_timeout(150)
    reset_snap_m = bloom_snapshot(page_m)
    topics_m = channel_topics(page_m)
    today_visitor_day, _, _ = shanghai_day_keys()
    check(
        "改版初始快照与频道：快照含 state.careEvents=[] 与 gift:{incoming:null,outgoingUnopened:false,sentToday:false,received:[]}；visitor 结构齐全且测试置位后今日无访客（present=false/kind=null/warmth=null/monthCount=0）；Realtime 主频道 bloom-changes 与花礼独立频道 bloom-gift-changes 均已订阅",
        reset_snap_m["state"]["careEvents"] == []
        and reset_snap_m["gift"] == {"incoming": None, "outgoingUnopened": False, "sentToday": False, "received": []}
        and reset_snap_m["visitor"] == {
            "day": today_visitor_day, "kind": None, "present": False,
            "releasedBy": None, "releasedAt": None, "warmth": None, "monthCount": 0,
        }
        and topics_m is not None and "realtime:bloom-changes" in topics_m and "realtime:bloom-gift-changes" in topics_m,
        lambda: f"gift={reset_snap_m.get('gift')} care={reset_snap_m.get('state', {}).get('careEvents')} "
                f"visitor={reset_snap_m.get('visitor')} topics={topics_m}",
    )

    # ---------- 15.2 M 四时场景 / 粒子 / 彩蛋 / e2e-stable 白名单 ----------
    open_stage(page_m)
    wait_stage_js(page_m, "(s) => s.motion === true && s.g === '0.333'", desc="改版 M 花房打开（动效通道，g=0.333）")
    sc0 = page_m.evaluate(SCENE_JS)
    check(
        "花房结构（M 动效）：e2e-stable 下挂 bloom-stage--motion；场景层/星星层（16 颗）/彩蛋层/氛围光点层（z4、pointer-events none）/余温层（z7、pointer-events none）/照料行/署名节点/三层环境光齐全",
        sc0 and sc0["motion"] is True and sc0["stable"] is True and sc0["stars"] == 16
        and sc0["care"] is not None and sc0["sig"] is not None and sc0["orb"] is not None
        and sc0["ambientCount"] == 3
        and sc0["ambient"]["layer"] is True and sc0["ambient"]["layerZ"] == "4" and sc0["ambient"]["layerPe"] == "none"
        and sc0["warmth"]["layer"] is True and sc0["warmth"]["layerZ"] == "7" and sc0["warmth"]["layerPe"] == "none"
        and sc0["fx"]["motion"] is True
        and all(sc0["canvasLayers"][k] is not None for k in ("particles", "eggs", "sparrow", "fx"))
        and sc0["particles"]["domCount"] == 0
        and sc0["canvasLayers"]["particles"]["display"] == "block",
        lambda: sc0 and {k: sc0[k] for k in ("time", "season", "motion", "stable", "stars", "ambientCount", "ambient", "warmth", "canvasLayers", "fx")},
    )

    # 春 · 清晨
    t_ok = set_scene_time(page_m, 2026, 4, 15, 7)
    wait_js(page_m, """(a) => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== a.t || st.dataset.season !== a.s) return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === a.motion && d.env.time === a.t && d.env.season === a.s && d.env.total === a.n;
    }""", arg={"t": "dawn", "s": "spring", "n": 6, "motion": True}, timeout_ms=4000, desc="春·清晨场景生效")
    star_off_ok = wait_js(page_m, """() => {
      const l = document.querySelector('.bloom-star-layer');
      return !!l && parseFloat(getComputedStyle(l).opacity) < 0.01;
    }""", timeout_ms=2500, desc="清晨星星层淡出为 0")
    dawn_settle = wait_js(page_m, """() => {
      const st = document.querySelector('.bloom-stage');
      if (!st) return false;
      const gs = [...st.querySelectorAll('.bloom-clouds__g')];
      const op = gs.map((g) => parseFloat(getComputedStyle(g).opacity));
      const orb = st.querySelector('.bloom-scene__orb');
      const ocs = getComputedStyle(orb);
      const sr = st.getBoundingClientRect();
      const r = orb.getBoundingClientRect();
      const cx = (r.left + r.width / 2 - sr.left) / sr.width * 100;
      const cy = (r.top + r.height / 2 - sr.top) / sr.height * 100;
      return gs.length === 3 && op[0] > 0.99 && op[1] < 0.01 && op[2] < 0.01
        && ocs.width === '330px' && ocs.height === '176px'
        && Math.abs(cx - 18.5) < 0.3 && Math.abs(cy - 61) < 0.3;
    }""", timeout_ms=2500, desc="清晨天光与云带过渡到位")
    sc_spring = page_m.evaluate(SCENE_JS)
    sp = sc_spring["particles"]
    se = sc_spring["eggs"]
    p_sig1 = canvas_sig(page_m, ".bloom-particles-canvas")
    page_m.wait_for_timeout(260)
    p_sig2 = canvas_sig(page_m, ".bloom-particles-canvas")
    check(
        "四时场景·春清晨（今日无访客）：data-time=dawn/season=spring；Canvas 环境风场 6 片花瓣（4 远 +2 近）无雪/叶/光尘/柔光、DOM 无 .bloom-particle、画布可见且两次采样像素不同（真实飘落）、像素尺寸=容器×DPR（容器占舞台约 72%）；无彩蛋无氛围光点无余温（访客只由快照驱动，不再按季节无条件生成），常驻彩蛋/寒雀画布仍在；天光无边界柔光 330×176@18.5%/61%（暖橙朝霞、box-shadow none、0.6s 过渡）+ 云带（3 组 6 路径，仅 dawn 组 opacity 1；orb→clouds→hills 顺序；0.6s 过渡）；环境光 sepia(0.14) brightness(1.02)；星星层隐藏且星点 pointer-events none",
        t_ok and star_off_ok and dawn_settle
        and sc_spring["time"] == "dawn" and sc_spring["season"] == "spring"
        and sp["total"] == 6 and sp["petal"] == 6 and sp["far"] == 4 and sp["near"] == 2
        and sp["leaf"] == 0 and sp["snow"] == 0 and sp["dust"] == 0 and sp["gold"] == 0
        and sp["canvas"] is True and sp["domCount"] == 0 and sp["canvasDisplay"] == "block"
        and sp["canvasAria"] == "true" and sp["canvasPe"] == "none" and sp["canvasPos"] == "absolute"
        and abs(sp["canvasW"] - sp["envW"] * sp["dpr"]) <= 1
        and abs(sp["canvasH"] - sp["envH"] * sp["dpr"]) <= 1
        and abs(sp["canvasCssW"] - sp["envW"]) <= 1 and abs(sp["canvasCssH"] - sp["envH"]) <= 1
        and 0.69 <= sp["hostRatio"] <= 0.75
        and p_sig1 is not None and p_sig1["a"] > 8 and p_sig2 is not None and p_sig2["a"] > 8
        and p_sig1["sum"] != p_sig2["sum"]
        and se["total"] == 0 and se["butterfly"] == 0 and se["firefly"] == 0 and se["sparrow"] == 0
        and sc_spring["canvasLayers"]["eggs"] is not None and sc_spring["canvasLayers"]["eggs"]["display"] == "block"
        and sc_spring["canvasLayers"]["sparrow"] is not None and sc_spring["canvasLayers"]["sparrow"]["display"] == "block"
        and sc_spring["ambient"]["count"] == 0 and sc_spring["warmth"]["count"] == 0
        and sc_spring["orb"]["w"] == "330px" and sc_spring["orb"]["h"] == "176px"
        and abs(sc_spring["orbGeo"]["cx"] - 18.5) <= 0.4 and abs(sc_spring["orbGeo"]["cy"] - 61) <= 0.4
        and (sc_spring["orb"]["boxShadow"] or "none").strip() == "none"
        and "255, 236, 212" in (sc_spring["orb"]["bg"] or "") and "255, 214, 190" in (sc_spring["orb"]["bg"] or "")
        and sc_spring["orbGeo"]["transDur"] == "0.6s"
        and sc_spring["clouds"]["exists"] and sc_spring["clouds"]["groups"] == 3 and sc_spring["clouds"]["paths"] == 6
        and css_op_one(sc_spring["clouds"]["dawn"]) and css_op_zero(sc_spring["clouds"]["day"]) and css_op_zero(sc_spring["clouds"]["dusk"])
        and sc_spring["clouds"]["transDur"] == "0.6s"
        and sc_spring["clouds"]["order"][:5] == ["bloom-scene__sky", "bloom-scene__glow", "bloom-scene__orb", "bloom-scene__clouds", "bloom-scene__hills"]
        and sc_spring["vars"]["orbSize"] == "" and sc_spring["vars"]["orbX"] == ""
        and (sc_spring["ambientFilter"] or "").strip() == "sepia(0.14) brightness(1.02)"
        and sc_spring["stars"] == 16 and sc_spring["star"]["pe"] == "none"
        and sc_spring["star"]["anim"] == "bloom-twinkle"
        and css_op_zero(sc_spring["starLayer"]["opacity"])
        and sc_spring["starLayer"]["transProp"] == "opacity" and sc_spring["starLayer"]["transDur"] == "0.6s",
        lambda: f"t={t_ok} starOff={star_off_ok} settle={dawn_settle} vars={sc_spring['vars']} orb={sc_spring['orb']} geo={sc_spring['orbGeo']} "
                f"clouds={sc_spring['clouds']} amb={sc_spring['ambientFilter']} "
                f"p={ {k: sp[k] for k in ('total','petal','far','near','canvas','domCount','canvasDisplay','envW','envH','dpr','hostRatio')} } sig={p_sig1}/{p_sig2} "
                f"eggs={se} ambient={sc_spring['ambient']} warmth={sc_spring['warmth']} star={sc_spring['star']} layer={sc_spring['starLayer']}",
    )

    # 春清晨 · 置入今日访客蝴蝶：共享一只，合适时段立即出现（快照 + 时段驱动）
    v_spring_res = visitor_test_set(page_m, "butterfly")
    refresh_bloom_settled(page_m)
    v_spring_wait = wait_js(page_m, """() => {
      const b = document.querySelector('.bloom-egg--butterfly');
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return !!b && !b.classList.contains('is-leaving')
        && !!(d && d.bfly && d.bfly.mode === 'idle');
    }""", timeout_ms=4000, desc="置位蝴蝶访客后春清晨出现（DOM + Canvas 待机）")
    sc_spring_v = page_m.evaluate(SCENE_JS)
    sv = sc_spring_v["eggs"]
    sv_anim = sv["butterflyAnim"]
    bfly_entry = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return !!(d && d.bfly && d.bfly.mode === 'idle' && d.bfly.entry === true);
    }""", timeout_ms=9000, desc="蝴蝶首次从屏幕侧边外飞入（entry）")
    bfly_entry_state = page_m.evaluate("""() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return d ? d.bfly : null;
    }""") or {}
    bfly_hover = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return !!(d && d.bfly && d.bfly.mode === 'idle' && d.bfly.entry === false && d.bfly.air === true);
    }""", timeout_ms=7500, desc="蝴蝶飞入后在空中悬停（air）")
    # Canvas 待机像素采样放在入场悬停后：首次入场从屏幕侧边外 15–20px/s 慢飞（起点在画外，入场瞬间画布可为空）；
    # 悬停期整只都在画内且持续扑翼 → 两帧均有像素且校验和不同。
    e_sig1 = canvas_sig(page_m, ".bloom-eggs-canvas")
    page_m.wait_for_timeout(260)
    e_sig2 = canvas_sig(page_m, ".bloom-eggs-canvas")
    bfly_landed = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const b = d && d.bfly;
      return !!(b && b.mode === 'idle' && b.entry === false && b.air === false && (b.wander === true || b.perch !== ''));
    }""", timeout_ms=9000, desc="蝴蝶悬停后飞落花/叶落点（perch）")
    check(
        "来访者·春清晨蝴蝶（共享一只）：测试置位 butterfly + 刷新快照 → 蝴蝶 1 只（38×32 透明命中区、aria=蝴蝶、可点），DOM 内层/翅膀/按钮动画全 none（Canvas 接管绘制，无旧 bloom-hover/bloom-bfly-flap）；Canvas 悬停待机帧有像素且两帧不同；无萤火虫/寒雀/氛围光点/余温；快照 visitor.present=true/kind=butterfly/day=今日",
        v_spring_res and v_spring_res.get("ok") is True
        and v_spring_res.get("visitor", {}).get("present") is True
        and v_spring_res.get("visitor", {}).get("kind") == "butterfly"
        and v_spring_res.get("visitor", {}).get("day") == today_visitor_day
        and v_spring_wait
        and sc_spring_v["time"] == "dawn" and sc_spring_v["season"] == "spring"
        and sv["total"] == 1 and sv["butterfly"] == 1 and sv["firefly"] == 0 and sv["sparrow"] == 0
        and sv_anim and sv_anim["innerVis"] == "hidden"
        and sv_anim["innerAnim"] == "none" and sv_anim["wingsAnim"] == "none" and sv_anim["bflyAnim"] == "none"
        and sv_anim["pe"] == "auto" and sv_anim["aria"] == "蝴蝶"
        and sv_anim["rect"][2] == 38 and sv_anim["rect"][3] == 32
        and sc_spring_v["canvasLayers"]["eggs"]["display"] == "block"
        and e_sig1 is not None and e_sig1["a"] > 20 and e_sig2 is not None and e_sig2["a"] > 20
        and e_sig1["sum"] != e_sig2["sum"]
        and sc_spring_v["ambient"]["count"] == 0 and sc_spring_v["warmth"]["count"] == 0,
        lambda: f"res={v_spring_res and v_spring_res.get('visitor')} wait={v_spring_wait} eggs={sv} anim={sv_anim} "
                f"sig={e_sig1}/{e_sig2} ambient={sc_spring_v['ambient']} warmth={sc_spring_v['warmth']}",
    )
    check(
        "蝴蝶首次入场：从离悬停点最近的屏幕侧边外 15–20px/s 慢速飞入（起点在画布外 26px、时长 1.6–4.6s、落点空中悬停 → 悬停后飞向花/叶落点）",
        bfly_entry and bfly_entry_state.get("mode") == "idle" and bfly_entry_state.get("placed") is True
        and bfly_entry_state.get("entry") is True
        and 1600 <= bfly_entry_state.get("entryDur", 0) <= 4600
        and (bfly_entry_state.get("entryFromX", 0) <= -20
             or bfly_entry_state.get("entryFromX", 0) >= bfly_entry_state.get("stageW", 0) + 20)
        and bfly_entry_state.get("entryToX", 0) > 0 and bfly_entry_state.get("entryToY", 0) > 0
        and bfly_hover and bfly_landed,
        lambda: f"entry={bfly_entry} state={bfly_entry_state} hover={bfly_hover} landed={bfly_landed}",
    )

    # 夏 · 白天 + 蝴蝶点击
    t_ok = set_scene_time(page_m, 2026, 7, 15, 12)
    wait_js(page_m, """(a) => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== a.t || st.dataset.season !== a.s) return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === a.motion && d.env.time === a.t && d.env.season === a.s && d.env.total === a.n;
    }""", arg={"t": "day", "s": "summer", "n": 4, "motion": True}, timeout_ms=4000, desc="夏·白天场景生效")
    day_settle = wait_js(page_m, """() => {
      const st = document.querySelector('.bloom-stage');
      if (!st) return false;
      const gs = [...st.querySelectorAll('.bloom-clouds__g')];
      const op = gs.map((g) => parseFloat(getComputedStyle(g).opacity));
      const orb = st.querySelector('.bloom-scene__orb');
      const ocs = getComputedStyle(orb);
      const sr = st.getBoundingClientRect();
      const r = orb.getBoundingClientRect();
      const cx = (r.left + r.width / 2 - sr.left) / sr.width * 100;
      const cy = (r.top + r.height / 2 - sr.top) / sr.height * 100;
      return gs.length === 3 && op[0] < 0.01 && op[1] > 0.99 && op[2] < 0.01
        && ocs.width === '212px' && ocs.height === '212px'
        && Math.abs(cx - 76) < 0.3 && Math.abs(cy - 15) < 0.3;
    }""", timeout_ms=2500, desc="白天晴光与云带过渡到位")
    sc_summer = page_m.evaluate(SCENE_JS)
    sp = sc_summer["particles"]
    se = sc_summer["eggs"]
    s_sig1 = canvas_sig(page_m, ".bloom-particles-canvas")
    page_m.wait_for_timeout(260)
    s_sig2 = canvas_sig(page_m, ".bloom-particles-canvas")
    check(
        "四时场景·夏白天：Canvas 风场 2 片叶 + 2 光尘（均远层，画布可见、两次采样像素不同）；今日访客蝴蝶仍 1 只（共享同一只，夏白天仍合适时段）；无氛围光点/余温；白天晴光 212×212@76%/15%（无圆盘、box-shadow none）+ 云带仅 day 组 opacity 1；星星层 opacity 0 且星点不可点",
        t_ok and day_settle and sc_summer["time"] == "day" and sc_summer["season"] == "summer"
        and sp["total"] == 4 and sp["leaf"] == 2 and sp["dust"] == 2 and sp["far"] == 4 and sp["near"] == 0
        and sp["petal"] == 0 and sp["snow"] == 0 and sp["gold"] == 0
        and sp["canvas"] is True and sp["domCount"] == 0 and sp["canvasDisplay"] == "block"
        and abs(sp["canvasW"] - sp["envW"] * sp["dpr"]) <= 1
        and abs(sp["canvasH"] - sp["envH"] * sp["dpr"]) <= 1
        and s_sig1 is not None and s_sig1["a"] > 8 and s_sig2 is not None and s_sig2["a"] > 8
        and s_sig1["sum"] != s_sig2["sum"]
        and se["butterfly"] == 1 and se["firefly"] == 0
        and sc_summer["fx"]["bfly"] is not None and sc_summer["fx"]["bfly"]["mode"] == "idle"
        and sc_summer["ambient"]["count"] == 0 and sc_summer["warmth"]["count"] == 0
        and sc_summer["orb"]["w"] == "212px" and sc_summer["orb"]["h"] == "212px"
        and abs(sc_summer["orbGeo"]["cx"] - 76) <= 0.4 and abs(sc_summer["orbGeo"]["cy"] - 15) <= 0.4
        and (sc_summer["orb"]["boxShadow"] or "none").strip() == "none"
        and "255, 248, 221" in (sc_summer["orb"]["bg"] or "")
        and css_op_zero(sc_summer["clouds"]["dawn"]) and css_op_one(sc_summer["clouds"]["day"]) and css_op_zero(sc_summer["clouds"]["dusk"])
        and sc_summer["star"]["pe"] == "none"
        and css_op_zero(sc_summer["starLayer"]["opacity"]),
        lambda: f"t={t_ok} settle={day_settle} orb={sc_summer['orb']} geo={sc_summer['orbGeo']} clouds={sc_summer['clouds']} "
                f"p={ {k: sp[k] for k in ('total','leaf','dust','far','near','canvas','domCount','canvasDisplay','envW','envH')} } sig={s_sig1}/{s_sig2} eggs={se} star={sc_summer['star']}",
    )

    reset_hints(page_m)
    bfly_box = page_m.locator(".bloom-egg--butterfly").bounding_box()
    # 蝴蝶命中区（透明 DOM 按钮）逐帧跟随 Canvas 蝴蝶位置/风摆：Playwright 默认稳定性检查会一直等
    # “两帧包围盒不变”而超时；force=True 跳过稳定性但仍按命中区中心发真实鼠标事件。
    page_m.locator(".bloom-egg--butterfly").click(force=True)
    bfly_seen = wait_js(page_m, """() => {
      const b = document.querySelector('.bloom-egg--butterfly');
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return !!b && b.classList.contains('is-fly')
        && !!(d && d.bfly && d.bfly.mode === 'fly' && d.bfly.hasOnDone === true);
    }""", timeout_ms=2500, desc="蝴蝶点击后 is-fly + Canvas 飞走（mode=fly/hasOnDone）")
    bfly_after = page_m.evaluate("""() => {
      const b = document.querySelector('.bloom-egg--butterfly');
      if (!b) return null;
      const cs = getComputedStyle(b);
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const bf = d && d.bfly ? d.bfly : null;
      return {
        cls: [...b.classList], anim: cs.animationName, dur: cs.animationDuration, pe: cs.pointerEvents,
        floats: document.querySelectorAll('.bloom-float').length,
        petalFloats: document.querySelectorAll('.bloom-float--petal').length,
        state: bf ? { mode: bf.mode, hasOnDone: bf.hasOnDone, flyDur: bf.flyDur, placed: bf.placed } : null,
      };
    }""")
    hint_bfly = wait_hint(page_m, "蝴蝶扇了扇翅膀，飞走了。")
    check(
        "来访者·蝴蝶放走（动效，先点先得）：点击（38×32 命中区）后加 is-fly + is-leaving（pointer-events none、无 CSS 飞走动画，动画 none）+ Canvas 2.05s 飞走弧线（mode=fly/flyDur=2050/hasOnDone）、无浮粒（0 片且无 .bloom-float--petal，花瓣浮粒暂时注释待恢复）、轻提示「蝴蝶扇了扇翅膀，飞走了。」（不弹全局 toast）；服务端 bloom_release_visitor 原子占用 present=false/releasedBy=本人/warmth=null",
        bfly_box is not None and bfly_box["width"] > 0 and bfly_box["height"] > 0
        and bfly_seen and hint_bfly and bfly_after is not None
        and "is-fly" in bfly_after["cls"] and "is-leaving" in bfly_after["cls"]
        and bfly_after["anim"] == "none" and bfly_after["dur"] == "0s" and bfly_after["pe"] == "none"
        and bfly_after["state"] is not None and bfly_after["state"]["mode"] == "fly"
        and bfly_after["state"]["hasOnDone"] is True and bfly_after["state"]["flyDur"] == 2050
        and bfly_after["floats"] == 0 and bfly_after["petalFloats"] == 0
        and "蝴蝶扇了扇翅膀，飞走了。" in hints(page_m)
        and toast_showing(page_m) is False,
        lambda: f"box={bfly_box} seen={bfly_seen} hint={hint_bfly} after={bfly_after} hints={hints(page_m)}",
    )
    bfly_rel_snap = wait_state_snap(
        page_m,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] == "butterfly"
        and s["visitor"]["releasedBy"] == me_id and s["visitor"]["warmth"] is None,
        "放走蝴蝶后服务端：present=false/kind=butterfly/releasedBy=本人/warmth=null",
    )
    bfly_gone = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg').length === 0
        && document.querySelectorAll('.bloom-egg-prop--branch').length === 0
        && document.querySelectorAll('.bloom-eggs-canvas').length === 1
        && !!d && d.bfly === null;
    }""", timeout_ms=3500, desc="蝴蝶约 2.05s 飞走后节点移除、Canvas 清空（常驻画布保留、不重生）")
    page_m.wait_for_timeout(1900)
    sc_bfly_after = page_m.evaluate(SCENE_JS)
    bfly_cv_end = canvas_sig(page_m, ".bloom-eggs-canvas")
    check(
        "来访者·蝴蝶放走后不重生：约 2.05s Canvas 飞走结束移除节点、清空画布（bfly=null、常驻 .bloom-eggs-canvas 保留且像素清零）；等待 1.9s 仍 0 彩蛋/0 枯枝（已移除 18s 重生）；放走者本人看不到余温（warmth=null、.bloom-warmth 0）；快照 visitor.day=今日",
        bfly_rel_snap is not None and bfly_gone and sc_bfly_after is not None
        and bfly_rel_snap["visitor"]["day"] == today_visitor_day
        and sc_bfly_after["eggs"]["total"] == 0 and sc_bfly_after["eggs"]["butterfly"] == 0
        and sc_bfly_after["eggs"]["sparrowCanvas"] == 1
        and sc_bfly_after["fx"]["bfly"] is None
        and bfly_cv_end is not None and bfly_cv_end["a"] == 0
        and sc_bfly_after["ambient"]["count"] == 0 and sc_bfly_after["warmth"]["count"] == 0,
        lambda: f"snap={bfly_rel_snap and bfly_rel_snap.get('visitor')} gone={bfly_gone} sc={sc_bfly_after and {'eggs': sc_bfly_after['eggs'], 'ambient': sc_bfly_after['ambient'], 'warmth': sc_bfly_after['warmth']}}",
    )

    # 秋 · 黄昏
    t_ok = set_scene_time(page_m, 2026, 10, 15, 18)
    wait_js(page_m, """(a) => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== a.t || st.dataset.season !== a.s) return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === a.motion && d.env.time === a.t && d.env.season === a.s && d.env.total === a.n;
    }""", arg={"t": "dusk", "s": "autumn", "n": 4, "motion": True}, timeout_ms=4000, desc="秋·黄昏场景生效")
    dusk_settle = wait_js(page_m, """() => {
      const st = document.querySelector('.bloom-stage');
      if (!st) return false;
      const gs = [...st.querySelectorAll('.bloom-clouds__g')];
      const op = gs.map((g) => parseFloat(getComputedStyle(g).opacity));
      const orb = st.querySelector('.bloom-scene__orb');
      const ocs = getComputedStyle(orb);
      const sr = st.getBoundingClientRect();
      const r = orb.getBoundingClientRect();
      const cx = (r.left + r.width / 2 - sr.left) / sr.width * 100;
      const cy = (r.top + r.height / 2 - sr.top) / sr.height * 100;
      return gs.length === 3 && op[0] < 0.01 && op[1] < 0.01 && op[2] > 0.99
        && ocs.width === '350px' && ocs.height === '184px'
        && Math.abs(cx - 18) < 0.3 && Math.abs(cy - 61.5) < 0.3;
    }""", timeout_ms=2500, desc="黄昏余晖与云带过渡到位")
    sc_dusk = page_m.evaluate(SCENE_JS)
    sp = sc_dusk["particles"]
    se = sc_dusk["eggs"]
    dusk_shadow = sc_dusk["orb"]["boxShadow"] or ""
    check(
        "四时场景·秋黄昏：data-time=dusk/season=autumn；Canvas 风场 4 片落叶（3 远 +1 近，画布可见、尺寸=容器×DPR）；无彩蛋；黄昏暖橙余晖 350×184@18%/61.5%（无太阳圆盘、box-shadow none）+ 云带仅 dusk 组 opacity 1；环境光 sepia(0.25) saturate(1.05)",
        t_ok and dusk_settle and sc_dusk["time"] == "dusk" and sc_dusk["season"] == "autumn"
        and sp["total"] == 4 and sp["leaf"] == 4 and sp["far"] == 3 and sp["near"] == 1
        and sp["petal"] == 0 and sp["snow"] == 0 and sp["dust"] == 0 and sp["gold"] == 0
        and sp["canvas"] is True and sp["domCount"] == 0 and sp["canvasDisplay"] == "block"
        and abs(sp["canvasW"] - sp["envW"] * sp["dpr"]) <= 1
        and abs(sp["canvasH"] - sp["envH"] * sp["dpr"]) <= 1
        and se["total"] == 0
        and sc_dusk["orb"]["w"] == "350px" and sc_dusk["orb"]["h"] == "184px"
        and abs(sc_dusk["orbGeo"]["cx"] - 18) <= 0.4 and abs(sc_dusk["orbGeo"]["cy"] - 61.5) <= 0.4
        and (sc_dusk["orb"]["boxShadow"] or "none").strip() == "none"
        and "255, 192, 132" in (sc_dusk["orb"]["bg"] or "") and "255, 176, 114" in (sc_dusk["orb"]["bg"] or "")
        and sc_dusk["vars"]["orbSize"] == "" and sc_dusk["vars"]["orbX"] == "" and sc_dusk["vars"]["orbY"] == ""
        and css_op_zero(sc_dusk["clouds"]["dawn"]) and css_op_zero(sc_dusk["clouds"]["day"]) and css_op_one(sc_dusk["clouds"]["dusk"])
        and (sc_dusk["ambientFilter"] or "").strip() == "sepia(0.25) saturate(1.05)"
        and sc_dusk["star"]["pe"] == "none",
        lambda: f"t={t_ok} settle={dusk_settle} p={ {k: sp[k] for k in ('total','leaf','far','near','canvas','domCount','canvasDisplay','envW','envH')} } eggs={se} "
                f"vars={sc_dusk['vars']} orb={sc_dusk['orb']} geo={sc_dusk['orbGeo']} clouds={sc_dusk['clouds']} shadow={dusk_shadow} amb={sc_dusk['ambientFilter']}",
    )

    # 冬 · 白天（寒雀 + 带雪枯枝）
    t_ok = set_scene_time(page_m, 2026, 1, 15, 12)
    wait_js(page_m, """(a) => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== a.t || st.dataset.season !== a.s) return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === a.motion && d.env.time === a.t && d.env.season === a.s && d.env.total === a.n;
    }""", arg={"t": "day", "s": "winter", "n": 5, "motion": True}, timeout_ms=4000, desc="冬·白天场景生效")
    v_wday_res = visitor_test_set(page_m, "sparrow")
    refresh_bloom_settled(page_m)
    v_wday_wait = wait_js(page_m, """() => {
      const b = document.querySelector('.bloom-egg--sparrow');
      const br = document.querySelector('.bloom-egg-prop--branch');
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return !!b && !!br && !b.classList.contains('is-leaving')
        && !!(d && d.sparrow && d.sparrow.mode === 'idle');
    }""", timeout_ms=4000, desc="置位寒雀访客后冬白天出现（寒雀 + 带雪枯枝 + Canvas 待机）")
    sc_wday = page_m.evaluate(SCENE_JS)
    sp = sc_wday["particles"]
    se = sc_wday["eggs"]
    spa = se["sparrowAnim"]
    sp_cv = sc_wday["canvasLayers"]["sparrow"] if sc_wday else None
    sp_sig1 = canvas_sig(page_m, ".bloom-sparrow-canvas")
    page_m.wait_for_timeout(260)
    sp_sig2 = canvas_sig(page_m, ".bloom-sparrow-canvas")
    check(
        "四时场景·冬白天（置入寒雀访客）：Canvas 风场 5 个雪节点（4 远 +1 近，画布可见、尺寸=容器×DPR）；寒雀 1 只（64×58 透明命中区、aria=寒雀、可点）+ 带雪枯枝 1 根（pointer-events none）；常驻 .bloom-sparrow-canvas 位于 .bloom-egg-layer 内（absolute inset 0 / z2 / pointer-events none / aria-hidden，像素尺寸=舞台×DPR），待机轻晃/尾羽/眨眼由同一 Canvas 渲染（两帧像素不同），DOM 内层/尾羽/眨眼动画全 none、飞行翼 opacity 0；头顶雪帽 2 路径（基础无动画、opacity 1）、枯枝雪 3 路径（基础无动画 opacity 1）；无 is-canvas-fly/is-respawn；无余温；环境光无时段滤镜（none）；星星不可点",
        t_ok and v_wday_res and v_wday_res.get("ok") is True and v_wday_wait
        and sc_wday["time"] == "day" and sc_wday["season"] == "winter"
        and sp["total"] == 5 and sp["snow"] == 5 and sp["far"] == 4 and sp["near"] == 1
        and sp["petal"] == 0 and sp["leaf"] == 0 and sp["dust"] == 0 and sp["gold"] == 0
        and sp["canvas"] is True and sp["domCount"] == 0 and sp["canvasDisplay"] == "block"
        and abs(sp["canvasW"] - sp["envW"] * sp["dpr"]) <= 1
        and abs(sp["canvasH"] - sp["envH"] * sp["dpr"]) <= 1
        and se["total"] == 1 and se["sparrow"] == 1 and se["branch"] == 1
        and se["sparrowCanvas"] == 1 and se["sparrowFxActive"] is False
        and sc_wday["fx"]["sparrow"] is not None and sc_wday["fx"]["sparrow"]["mode"] == "idle"
        and sc_wday["fx"]["sparrow"]["fx"] is False
        and sp_cv is not None and "bloom-egg-layer" in sp_cv["parentCls"]
        and sp_cv["pos"] == "absolute" and sp_cv["z"] == "2" and sp_cv["display"] == "block"
        and sp_cv["pe"] == "none" and sp_cv["aria"] == "true"
        and abs(sp_cv["w"] - sp_cv["cssW"] * sp_cv["dpr"]) <= 1
        and abs(sp_cv["h"] - sp_cv["cssH"] * sp_cv["dpr"]) <= 1
        and abs(sp_cv["cssW"] - sp_cv["stageW"]) <= 2 and abs(sp_cv["cssH"] - sp_cv["stageH"]) <= 2
        and sp_sig1 is not None and sp_sig1["a"] > 30 and sp_sig2 is not None and sp_sig2["a"] > 30
        and sp_sig1["sum"] != sp_sig2["sum"]
        and spa is not None
        and spa["innerVis"] == "hidden" and spa["innerAnim"] == "none"
        and spa["tailAnim"] == "none" and spa["eyeAnim"] == "none"
        and spa["snowAnim"] == "none" and spa["snowOpacity"] == "1" and spa["snowPaths"] == 2
        and spa["branchSnowAnim"] == "none" and spa["branchSnowOpacity"] == "1" and spa["branchSnowPaths"] == 3
        and spa["leaving"] is False and spa["canvasFly"] is False and spa["fly"] is False
        and spa["wingsOpacity"] == "0" and spa["pe"] == "auto" and spa["aria"] == "寒雀"
        and spa["branchPe"] == "none"
        and spa["rect"][2] == 64 and spa["rect"][3] == 58
        and sc_wday["ambient"]["count"] == 0 and sc_wday["warmth"]["count"] == 0
        and (sc_wday["ambientFilter"] or "none").strip() == "none"
        and sc_wday["star"]["pe"] == "none",
        lambda: f"t={t_ok} v={v_wday_res and v_wday_res.get('visitor')} wait={v_wday_wait} "
                f"p={ {k: sp[k] for k in ('total','snow','far','near','canvas','domCount','canvasDisplay','envW','envH')} } "
                f"eggs={se} spa={spa} cv={sp_cv} sig={sp_sig1}/{sp_sig2} fxs={sc_wday['fx']['sparrow']} amb={sc_wday['ambientFilter']}",
    )

    reset_hints(page_m)
    # 上一步蝴蝶放走不再有花瓣浮粒（暂时注释）；仍等浮粒清场，保证下面只统计寒雀这一次的 11 粒
    wait_js(page_m, "() => document.querySelectorAll('.bloom-float').length === 0", timeout_ms=3000, desc="蝴蝶浮粒清场")
    sparrow_box = page_m.locator(".bloom-egg--sparrow").bounding_box()
    page_m.locator(".bloom-egg--sparrow").click()
    sparrow_seen = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return !!document.querySelector('.bloom-egg--sparrow.is-canvas-fly')
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !!window.__bloomSparrowFx
        && !!(d && d.sparrow && d.sparrow.mode === 'fly');
    }""", timeout_ms=2500, desc="寒雀点击后 is-canvas-fly + 常驻 Canvas + __bloomSparrowFx + mode=fly")
    sparrow_after = page_m.evaluate("""() => {
      const b = document.querySelector('.bloom-egg--sparrow');
      const br = document.querySelector('.bloom-egg-prop--branch');
      const cv = document.querySelector('.bloom-sparrow-canvas');
      const fl = [...document.querySelectorAll('.bloom-float')];
      const fx = window.__bloomSparrowFx;
      if (!b) return null;
      const bs = getComputedStyle(b);
      const cc = cv ? getComputedStyle(cv) : null;
      const fcs = fl[0] ? getComputedStyle(fl[0]) : null;
      const stage = document.querySelector('.bloom-stage');
      const sr = stage ? stage.getBoundingClientRect() : { width: 0, height: 0 };
      const snow = b.querySelector('.bloom-sparrow__snow');
      const bsnow = br ? br.querySelector('.bloom-branch__snow') : null;
      return {
        cls: [...b.classList], pe: bs.pointerEvents,
        svgVis: getComputedStyle(b.querySelector('svg')).visibility,
        innerAnim: getComputedStyle(b.querySelector('.bloom-egg__inner')).animationName,
        snowAnim: snow ? getComputedStyle(snow).animationName : '',
        dpr: Math.min(2.5, window.devicePixelRatio || 1),
        stageW: sr.width, stageH: sr.height,
        branchCls: br ? [...br.classList] : [],
        branchAnim: br ? getComputedStyle(br).animationName : '',
        branchDur: br ? getComputedStyle(br).animationDuration : '',
        branchSnowAnim: bsnow ? getComputedStyle(bsnow).animationName : '',
        branchSnowDur: bsnow ? getComputedStyle(bsnow).animationDuration : '',
        canvas: cv ? {
          parentCls: cv.parentElement ? String(cv.parentElement.className || '') : '',
          w: cv.width, h: cv.height,
          cssW: cc ? parseFloat(cc.width) : 0, cssH: cc ? parseFloat(cc.height) : 0,
          stageW: sr.width, stageH: sr.height,
          pos: cc ? cc.position : '', z: cc ? cc.zIndex : '', pe: cc ? cc.pointerEvents : '',
          display: cc ? cc.display : '', aria: cv.getAttribute('aria-hidden'),
        } : null,
        fxDbg: (() => {
          const f = window.__bloomCanvasFx;
          const d = f && typeof f.debug === 'function' ? f.debug() : null;
          return d ? d.sparrow : null;
        })(),
        fx: fx ? {
          duration: fx.duration,
          s0: fx.sample(0), s25: fx.sample(0.25), s50: fx.sample(0.5), s75: fx.sample(0.75), s100: fx.sample(1),
        } : null,
        floats: fl.length,
        floatAnim: fcs ? fcs.animationName : '',
        floatDurs: fl.map((e) => parseFloat(getComputedStyle(e).animationDuration)),
        snowFloats: fl.filter((e) => (getComputedStyle(e).backgroundImage || '').includes('223, 233, 243')).length,
        goldFloats: fl.filter((e) => (getComputedStyle(e).backgroundImage || '').includes('239, 196, 99')).length,
        featherFloats: fl.filter((e) => e.classList.contains('bloom-float--feather')).length,
        snowRim: fl.filter((e) => e.classList.contains('bloom-float--snow') && (getComputedStyle(e).boxShadow || '').includes('122, 152, 186')).length,
        snowWhite: fl.filter((e) => e.classList.contains('bloom-float--snow') && (getComputedStyle(e).boxShadow || '').includes('255, 255, 255') && getComputedStyle(e).width === '6px').length,
        featherBorder: fl.filter((e) => e.classList.contains('bloom-float--feather') && (getComputedStyle(e).borderTopColor || '').includes('141, 101, 66')).length,
      };
    }""")
    sparrow_canvas_draw = page_m.evaluate("""() => {
      const fx = window.__bloomSparrowFx;
      const cv = fx && fx.canvas;
      if (!fx || !cv) return null;
      const ctx = cv.getContext('2d');
      const sigAt = (t) => {
        fx.pause(t);
        const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
        let a = 0, sum = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] > 8) { a++; sum += d[i] + d[i + 1] + d[i + 2] + d[i + 3]; }
        }
        return { a, sum };
      };
      const f0 = sigAt(0.05);
      const f1 = sigAt(0.2);
      const f2 = sigAt(0.5);
      const f3 = sigAt(0.85);
      const mid = fx.sample(0.5);
      const paused = fx.paused === true;
      fx.resume();
      return { frames: [f0, f1, f2, f3], paused, mid, duration: fx.duration, canvasCount: document.querySelectorAll('.bloom-sparrow-canvas').length };
    }""")
    hint_sparrow = wait_hint(page_m, "寒雀抖了抖翅膀，飞走了。")
    sa = sparrow_after or {}
    sa_cv = sa.get("canvas") or {}
    sa_fx = sa.get("fx") or {}
    sa_fx0 = sa_fx.get("s0") or {}
    sa_fx25 = sa_fx.get("s25") or {}
    sa_fx50 = sa_fx.get("s50") or {}
    sa_fx75 = sa_fx.get("s75") or {}
    sa_fx100 = sa_fx.get("s100") or {}
    sa_durs = sa.get("floatDurs") or []
    scd = sparrow_canvas_draw or {}
    scd_frames = scd.get("frames") or [{}, {}, {}, {}]
    check(
        "来访者·寒雀放走（动效·Canvas 2D，先点先得）：点击（64×58 命中区）后加 is-canvas-fly + is-leaving（pointer-events none、SVG visibility hidden、待机动画 none，mode=fly/fx=true）；沿用 .bloom-egg-layer 内常驻 .bloom-sparrow-canvas（absolute inset 0 / z2 / pointer-events none / aria-hidden，像素尺寸=舞台×DPR）；枯枝 is-shake + bloom-branch-shake 0.6s 且枝雪 bloom-branch-snow 0.6s；11 粒浮粒（9 雪 223,233,243 原版 6px 白晕无冷蓝 rim + 2 金 239,196,99，无 .bloom-float--feather 羽毛浮粒，bloom-float-fall，其中头顶/枝雪用 1.05/1.1s 自定义时长）；轻提示「寒雀抖了抖翅膀，飞走了。」（不弹全局 toast）",
        sparrow_box is not None and sparrow_box["width"] > 0 and sparrow_box["height"] > 0
        and sparrow_seen and hint_sparrow and sparrow_after is not None
        and "is-canvas-fly" in sa.get("cls", []) and "is-leaving" in sa.get("cls", []) and "is-fly" not in sa.get("cls", [])
        and sa.get("pe") == "none" and sa.get("svgVis") == "hidden"
        and sa.get("innerAnim") == "none" and sa.get("snowAnim") == "none"
        and "is-shake" in sa.get("branchCls", [])
        and sa.get("branchAnim") == "bloom-branch-shake" and sa.get("branchDur") == "0.6s"
        and sa.get("branchSnowAnim") == "bloom-branch-snow" and sa.get("branchSnowDur") == "0.6s"
        and "bloom-egg-layer" in sa_cv.get("parentCls", "")
        and abs(sa_cv.get("w", 0) - sa_cv.get("stageW", 0) * sa.get("dpr", 1)) <= 1
        and abs(sa_cv.get("h", 0) - sa_cv.get("stageH", 0) * sa.get("dpr", 1)) <= 1
        and abs(sa_cv.get("cssW", 0) - sa_cv.get("stageW", 0)) <= 2
        and abs(sa_cv.get("cssH", 0) - sa_cv.get("stageH", 0)) <= 2
        and sa_cv.get("pos") == "absolute" and sa_cv.get("z") == "2"
        and sa_cv.get("pe") == "none" and sa_cv.get("display") == "block"
        and sa_cv.get("aria") == "true"
        and (sa.get("fxDbg") or {}).get("mode") == "fly"
        and (sa.get("fxDbg") or {}).get("fx") is True
        and sa.get("floats") == 11 and sa.get("snowFloats") == 9 and sa.get("goldFloats") == 2
        and sa.get("featherFloats") == 0 and sa.get("snowRim") == 0 and sa.get("snowWhite") == 9
        and sa.get("featherBorder") == 0
        and sa.get("floatAnim") == "bloom-float-fall"
        and len(sa_durs) == 11
        and sum(1 for d in sa_durs if 0.98 <= d <= 1.17) >= 9
        and sum(1 for d in sa_durs if abs(d - 1.35) <= 0.01) == 2
        and sa_fx.get("duration") == 1850
        and abs(sa_fx0.get("dx", 99)) < 0.01 and abs(sa_fx0.get("dy", 99)) < 0.01
        and abs(sa_fx0.get("pitch", 99)) < 0.01 and sa_fx0.get("opacity") == 1
        and sa_fx0.get("progress") == 0 and sa_fx0.get("glideMix") == 0
        and sa_fx25.get("progress", 0) > 0 and sa_fx25.get("dx", 0) < 0 and sa_fx25.get("dy", 0) < 0
        and sa_fx25.get("glideMix") == 0 and sa_fx25.get("opacity") == 1
        and sa_fx50.get("progress", 0) > sa_fx25.get("progress", 0)
        and sa_fx50.get("dx", 0) < sa_fx25.get("dx", 0) and sa_fx50.get("dy", 0) < -30
        and sa_fx50.get("pitch", 0) > 10 and sa_fx50.get("glideMix") == 0 and sa_fx50.get("opacity") == 1
        and sa_fx75.get("progress", 0) > sa_fx50.get("progress", 0)
        and 0 < sa_fx75.get("glideMix", 0) < 1 and 0 < sa_fx75.get("opacity", 0) < 1
        and sa_fx75.get("sx", 99) < sa_fx50.get("sx", 99)
        and sa_fx100.get("opacity") == 0 and sa_fx100.get("glideMix") == 1
        and abs(sa_fx100.get("progress", 0) - 1) < 1e-9
        and abs(sa_fx100.get("dx", 0) + 152) < 0.01 and abs(sa_fx100.get("dy", 0) + 82) < 0.01
        and "寒雀抖了抖翅膀，飞走了。" in hints(page_m)
        and toast_showing(page_m) is False,
        lambda: f"box={sparrow_box} seen={sparrow_seen} hint={hint_sparrow} after={sparrow_after} draw={sparrow_canvas_draw} hints={hints(page_m)}",
    )
    check(
        "寒雀 Canvas 2D 实际绘制多帧：pause(0.05/0.2/0.5/0.85) 后画布像素非空（每帧 alpha 像素 >20）且四帧像素签名互不相同；调试钩子 duration=1850、pause/seek/resume/sample 可用",
        sparrow_canvas_draw is not None and scd.get("paused") is True
        and scd.get("duration") == 1850 and scd.get("canvasCount") == 1
        and all(f.get("a", 0) > 20 and f.get("sum", 0) > 0 for f in scd_frames)
        and scd_frames[0].get("sum") != scd_frames[1].get("sum")
        and scd_frames[1].get("sum") != scd_frames[2].get("sum")
        and scd_frames[2].get("sum") != scd_frames[3].get("sum")
        and scd.get("mid", {}).get("progress", 0) > 0,
        lambda: f"draw={sparrow_canvas_draw}",
    )
    sparrow_gone = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg--sparrow').length === 0
        && document.querySelectorAll('.bloom-egg-prop--branch').length === 0
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !window.__bloomSparrowFx
        && !!d && d.sparrow === null;
    }""", timeout_ms=3500, desc="寒雀约 1.85s 飞走后移除寒雀/枯枝、清空 Canvas 帧（常驻画布保留、无钩子）")
    sparrow_rel_snap = wait_state_snap(
        page_m,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] == "sparrow"
        and s["visitor"]["releasedBy"] == me_id and s["visitor"]["warmth"] is None,
        "放走寒雀后服务端：present=false/kind=sparrow/releasedBy=本人/warmth=null",
    )
    page_m.wait_for_timeout(2200)
    sparrow_after_wait = page_m.evaluate(SCENE_JS)
    sp_cv_end = canvas_sig(page_m, ".bloom-sparrow-canvas")
    check(
        "来访者·寒雀飞走后不重生：约 1.85s Canvas 飞走结束移除寒雀与枯枝、清空画布帧并清 __bloomSparrowFx；等待 2.2s 仍 0 彩蛋/0 枯枝、常驻 .bloom-sparrow-canvas 保留且像素清零（sparrow=null，移除 18s 重生与 is-respawn）；服务端 present=false/kind=sparrow/releasedBy=本人/warmth=null，放走者无为余温",
        sparrow_gone and sparrow_rel_snap is not None and sparrow_after_wait is not None
        and sparrow_rel_snap["visitor"]["day"] == today_visitor_day
        and sparrow_after_wait["eggs"]["total"] == 0 and sparrow_after_wait["eggs"]["sparrow"] == 0
        and sparrow_after_wait["eggs"]["branch"] == 0 and sparrow_after_wait["eggs"]["sparrowCanvas"] == 1
        and sparrow_after_wait["eggs"]["sparrowFxActive"] is False
        and sparrow_after_wait["fx"]["sparrow"] is None
        and sp_cv_end is not None and sp_cv_end["a"] == 0
        and sparrow_after_wait["warmth"]["count"] == 0,
        lambda: f"gone={sparrow_gone} snap={sparrow_rel_snap and sparrow_rel_snap.get('visitor')} sigEnd={sp_cv_end} "
                f"sc={sparrow_after_wait and {k: sparrow_after_wait[k] for k in ('eggs','warmth')}} fxs={sparrow_after_wait and sparrow_after_wait['fx']['sparrow']}",
    )

    # 重新置位寒雀 → 点击起飞中途关闭花房：Canvas/调试钩子立即清理；重开后已放走不重建（不重生）
    v_sp2 = visitor_test_set(page_m, "sparrow")
    refresh_bloom_settled(page_m)
    sparrow2_ready = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return !!document.querySelector('.bloom-egg--sparrow')
        && !!(d && d.sparrow && d.sparrow.mode === 'idle');
    }""", timeout_ms=4000, desc="重新置位寒雀后冬白天再次出现（Canvas 待机）")
    page_m.locator(".bloom-egg--sparrow").click()
    sparrow2_seen = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return !!document.querySelector('.bloom-egg--sparrow.is-canvas-fly')
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !!window.__bloomSparrowFx
        && !!(d && d.sparrow && d.sparrow.mode === 'fly');
    }""", timeout_ms=2500, desc="寒雀二次点击进入 Canvas 飞行")
    sparrow2_mid = page_m.evaluate("""() => {
      const b = document.querySelector('.bloom-egg--sparrow');
      const f = window.__bloomCanvasFx;
      const d = f && typeof f.debug === 'function' ? f.debug() : null;
      return {
        canvas: document.querySelectorAll('.bloom-sparrow-canvas').length,
        fx: !!window.__bloomSparrowFx,
        eggCls: b ? [...b.classList] : [],
        dbg: d ? d.sparrow : null,
      };
    }""")
    close_stage(page_m)
    sparrow2_close = page_m.evaluate("""() => ({
      stage: !!document.querySelector('.bloom-stage'),
      canvas: document.querySelectorAll('.bloom-sparrow-canvas').length,
      fx: !!window.__bloomSparrowFx,
      hook: window.__bloomCanvasFx === null,
    })""")
    sparrow2_rel = wait_state_snap(
        page_m,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] == "sparrow"
        and s["visitor"]["releasedBy"] == me_id,
        "起飞中途关花房后服务端已占用（寒雀 releasedBy=本人）",
    )
    page_m.wait_for_timeout(200)
    open_stage(page_m)
    sparrow_rebuilt = wait_js(page_m, """() => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== 'day' || st.dataset.season !== 'winter') return false;
      const f = window.__bloomCanvasFx;
      const d = f && typeof f.debug === 'function' ? f.debug() : null;
      return document.querySelectorAll('.bloom-egg').length === 0
        && document.querySelectorAll('.bloom-egg-prop--branch').length === 0
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !window.__bloomSparrowFx
        && !!d && d.sparrow === null;
    }""", timeout_ms=5000, desc="重开花房（冬·白天）：已放走的寒雀不重建，常驻空画布保留、钩子/枯枝均无")
    sc_rebuilt = page_m.evaluate(SCENE_JS)
    rb_se = sc_rebuilt["eggs"] if sc_rebuilt else None
    rb_warm = sc_rebuilt["warmth"] if sc_rebuilt else None
    rb_cv_end = canvas_sig(page_m, ".bloom-sparrow-canvas")
    check(
        "来访者·寒雀起飞中途关闭花房：二次置位后点击（is-canvas-fly + 常驻 Canvas + __bloomSparrowFx + mode=fly）→ 关闭花房随舞台移除画布并清空 __bloomSparrowFx / window.__bloomCanvasFx；重开花房（冬·白天场景正常重建）该访客已放走不重建：0 彩蛋/0 枯枝、常驻空画布保留（sparrow=null、像素清零）、无飞行钩子、放走者无余温",
        v_sp2 and v_sp2.get("ok") is True and sparrow2_ready and sparrow2_seen
        and sparrow2_mid["canvas"] == 1 and sparrow2_mid["fx"] is True
        and (sparrow2_mid.get("dbg") or {}).get("mode") == "fly"
        and "is-canvas-fly" in sparrow2_mid["eggCls"]
        and sparrow2_close["stage"] is False and sparrow2_close["canvas"] == 0 and sparrow2_close["fx"] is False
        and sparrow2_close["hook"] is True
        and sparrow2_rel is not None
        and sparrow_rebuilt and sc_rebuilt is not None and rb_se is not None and rb_warm is not None
        and sc_rebuilt["time"] == "day" and sc_rebuilt["season"] == "winter"
        and rb_se["total"] == 0 and rb_se["sparrow"] == 0 and rb_se["branch"] == 0
        and rb_se["sparrowCanvas"] == 1 and rb_se["sparrowFxActive"] is False
        and sc_rebuilt["fx"]["sparrow"] is None
        and rb_cv_end is not None and rb_cv_end["a"] == 0
        and rb_warm["count"] == 0,
        lambda: f"seen2={sparrow2_seen} mid={sparrow2_mid} close={sparrow2_close} rebuilt={sparrow_rebuilt} se={rb_se} sigEnd={rb_cv_end} warm={rb_warm}",
    )

    # 冬 · 夜晚（星星 / 弯月）
    t_ok = set_scene_time(page_m, 2026, 1, 15, 22)
    wait_js(page_m, """(a) => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== a.t || st.dataset.season !== a.s) return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === a.motion && d.env.time === a.t && d.env.season === a.s && d.env.total === a.n;
    }""", arg={"t": "night", "s": "winter", "n": 4, "motion": True}, timeout_ms=4000, desc="冬·夜晚场景生效")
    star_on_ok = wait_js(page_m, """() => {
      const l = document.querySelector('.bloom-star-layer');
      return !!l && parseFloat(getComputedStyle(l).opacity) > 0.99;
    }""", timeout_ms=3000, desc="冬夜星星层淡入为 1")
    night_settle = wait_js(page_m, """() => {
      const st = document.querySelector('.bloom-stage');
      if (!st) return false;
      const gs = [...st.querySelectorAll('.bloom-clouds__g')];
      const op = gs.map((g) => parseFloat(getComputedStyle(g).opacity));
      const orb = st.querySelector('.bloom-scene__orb');
      const ocs = getComputedStyle(orb);
      return gs.length === 3 && op.every((v) => v < 0.01) && ocs.width === '58px' && ocs.height === '58px';
    }""", timeout_ms=2500, desc="夜晚云带全隐 + 弯月就位")
    sc_wnight = page_m.evaluate(SCENE_JS)
    sp = sc_wnight["particles"]
    se = sc_wnight["eggs"]
    moon_mask = sc_wnight["orb"]["mask"] or ""
    moon_webkit = sc_wnight["orb"]["webkitMask"] or ""
    check(
        "四时场景·冬夜晚（今日访客已放走）：Canvas 风场 4 个雪节点（全远层，无近层，画布可见）；无彩蛋（常驻寒雀空画布保留、无飞行钩子）无氛围光点无余温；16 颗星（pointer-events auto、bloom-twinkle 白名单动画、星星层 opacity 1 + 过渡 0.6s）；弯月 58px 透明 mask（43px 19px / 29px→31px）+ box-shadow none + drop-shadow；云带三组全隐；冬夜天空 --sky-top=#34405f；环境光 brightness(0.72) saturate(0.7) hue-rotate(188deg)",
        t_ok and star_on_ok and night_settle
        and sc_wnight["time"] == "night" and sc_wnight["season"] == "winter"
        and sp["total"] == 4 and sp["snow"] == 4 and sp["far"] == 4 and sp["near"] == 0
        and sp["canvas"] is True and sp["domCount"] == 0 and sp["canvasDisplay"] == "block"
        and abs(sp["canvasW"] - sp["envW"] * sp["dpr"]) <= 1
        and abs(sp["canvasH"] - sp["envH"] * sp["dpr"]) <= 1
        and se["total"] == 0 and se["sparrowCanvas"] == 1 and se["sparrowFxActive"] is False
        and sc_wnight["fx"]["sparrow"] is None
        and sc_wnight["ambient"]["count"] == 0 and sc_wnight["warmth"]["count"] == 0
        and sc_wnight["stars"] == 16 and sc_wnight["star"]["pe"] == "auto"
        and sc_wnight["star"]["anim"] == "bloom-twinkle"
        and sc_wnight["star"]["dur"].endswith("s") and float(sc_wnight["star"]["dur"].rstrip("s")) > 1
        and css_op_one(sc_wnight["starLayer"]["opacity"])
        and sc_wnight["starLayer"]["transProp"] == "opacity" and sc_wnight["starLayer"]["transDur"] == "0.6s"
        and sc_wnight["vars"]["skyTop"].lower() == "#34405f"
        and sc_wnight["vars"]["orbSize"] == "58px"
        and sc_wnight["vars"]["orbX"] == "73%" and sc_wnight["vars"]["orbY"] == "14%"
        and css_op_zero(sc_wnight["clouds"]["dawn"]) and css_op_zero(sc_wnight["clouds"]["day"]) and css_op_zero(sc_wnight["clouds"]["dusk"])
        and sc_wnight["orb"]["w"] == "58px" and sc_wnight["orb"]["h"] == "58px"
        and (sc_wnight["orb"]["boxShadow"] or "none").strip() == "none"
        and "radial-gradient" in moon_mask and "43px 19px" in moon_mask and "29px" in moon_mask and "31px" in moon_mask
        and "radial-gradient" in moon_webkit and "43px 19px" in moon_webkit
        and "drop-shadow" in (sc_wnight["orb"]["filter"] or "")
        and (sc_wnight["ambientFilter"] or "").strip() == "brightness(0.72) saturate(0.7) hue-rotate(188deg)",
        lambda: f"t={t_ok} starOn={star_on_ok} settle={night_settle} p={ {k: sp[k] for k in ('total','snow','far','near')} } eggs={se} "
                f"star={sc_wnight['star']} layer={sc_wnight['starLayer']} vars={sc_wnight['vars']} clouds={sc_wnight['clouds']} "
                f"orb={sc_wnight['orb']} amb={sc_wnight['ambientFilter']}",
    )

    # 来访者时段判定：今日访客=萤火虫，冬夜/夏白天均非合适时段 → 不渲染；等到夏夜才出场
    v_fire = visitor_test_set(page_m, "firefly")
    refresh_bloom_settled(page_m)
    page_m.wait_for_timeout(300)
    sc_wnight_v = page_m.evaluate(SCENE_JS)
    check(
        "来访者·时段不匹配静默不显示：测试置位今日访客=萤火虫，冬夜（非合适时段）不渲染彩蛋/不提示；快照 visitor.present=true/kind=firefly 保留（等合适时段再出场）",
        v_fire and v_fire.get("ok") is True
        and v_fire["visitor"]["present"] is True and v_fire["visitor"]["kind"] == "firefly"
        and sc_wnight_v is not None
        and sc_wnight_v["eggs"]["total"] == 0 and sc_wnight_v["ambient"]["count"] == 0
        and sc_wnight_v["warmth"]["count"] == 0,
        lambda: f"res={v_fire and v_fire.get('visitor')} sc={sc_wnight_v and {k: sc_wnight_v[k] for k in ('eggs', 'ambient', 'warmth')}}",
    )

    t_day_mis = set_scene_time(page_m, 2026, 7, 15, 12)
    wait_js(page_m, """() => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== 'day' || st.dataset.season !== 'summer') return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === true && d.env.time === 'day' && d.env.season === 'summer' && d.env.total === 4;
    }""", timeout_ms=4000, desc="夏·白天（萤火虫访客不匹配时段）场景生效")
    sc_sday_mis = page_m.evaluate(SCENE_JS)
    check(
        "来访者·夏白天（萤火虫命中但非夜间）：仍不渲染彩蛋/不渲染氛围光点/不提示；快照 visitor.present=true 保持（对应「秋白天命中在夜里出场」口径）",
        t_day_mis and sc_sday_mis is not None
        and sc_sday_mis["time"] == "day" and sc_sday_mis["season"] == "summer"
        and sc_sday_mis["eggs"]["total"] == 0
        and sc_sday_mis["ambient"]["count"] == 0 and sc_sday_mis["warmth"]["count"] == 0,
        lambda: f"t={t_day_mis} sc={sc_sday_mis and {k: sc_sday_mis[k] for k in ('eggs', 'ambient', 'warmth')}}",
    )

    # 夏 · 夜晚（柔光 / 氛围光点 + 真访客萤火虫 / 星星点击）
    t_ok = set_scene_time(page_m, 2026, 7, 15, 22)
    wait_js(page_m, """(a) => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== a.t || st.dataset.season !== a.s) return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === a.motion && d.env.time === a.t && d.env.season === a.s && d.env.total === a.n;
    }""", arg={"t": "night", "s": "summer", "n": 2, "motion": True}, timeout_ms=4000, desc="夏·夜晚场景生效")
    star_on2_ok = wait_js(page_m, """() => {
      const l = document.querySelector('.bloom-star-layer');
      return !!l && parseFloat(getComputedStyle(l).opacity) > 0.99;
    }""", timeout_ms=2500, desc="夏夜星星层保持可见")
    ff_wait = wait_js(page_m, """() => {
      const f = document.querySelector('.bloom-egg--firefly');
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const fs = d && Array.isArray(d.fireflies) ? d.fireflies : [];
      return !!f && !f.classList.contains('is-leaving')
        && fs.some((x) => x.role === 'visitor')
        && f.style.transform.indexOf('translate3d(') === 0;
    }""", timeout_ms=4000, desc="夏夜萤火虫访客出场（DOM + 共享时钟漂移）")
    sc_snight = page_m.evaluate(SCENE_JS)
    sp = sc_snight["particles"]
    se = sc_snight["eggs"]
    ff_anim = se["fireflyAnim"]
    sam = sc_snight["ambient"]
    amb_tr1 = sam["transforms"]
    page_m.wait_for_timeout(260)
    sc_snight2 = page_m.evaluate(SCENE_JS)
    amb_tr2 = sc_snight2["ambient"]["transforms"]
    sn_ff_debug = sc_snight["fx"]["fireflies"]
    sn_ff_roles = [x.get("role") for x in sn_ff_debug]
    sn_ff_moving = sum(1 for x in sn_ff_debug if abs(x.get("dx", 0)) > 0.05 or abs(x.get("dy", 0)) > 0.05)
    check(
        "四时场景·夏夜晚：Canvas 风场 2 个柔光节点（全远层，画布可见）；4 个氛围光点（.bloom-ambient-firefly 外层无 CSS 动画，共享时钟连续多频正弦漂移 translate3d 两次采样不同、不可点；> i 光点 bloom-firefly-glow 呼吸周期/相位逐只错开 2.4/2.72/2.18/2.95s 与 -0.4/-1.38/-1.95/-0.82s）+ 今日真访客萤火虫 1 只（同呼吸变量与漂移、aria=萤火虫、可点、data-spot 在落点池）；调试快照 5 只（4 ambient + 1 visitor）均有漂移；无蝴蝶；无余温；16 星可见；夏夜天空 --sky-top=#27335a；环境光 brightness(0.72) saturate(0.7) hue-rotate(188deg)",
        t_ok and star_on2_ok and ff_wait
        and sc_snight["time"] == "night" and sc_snight["season"] == "summer"
        and sp["total"] == 2 and sp["gold"] == 2 and sp["far"] == 2 and sp["near"] == 0 and sp["leaf"] == 0
        and sp["petal"] == 0 and sp["snow"] == 0 and sp["dust"] == 0
        and sp["canvas"] is True and sp["domCount"] == 0 and sp["canvasDisplay"] == "block"
        and abs(sp["canvasW"] - sp["envW"] * sp["dpr"]) <= 1
        and abs(sp["canvasH"] - sp["envH"] * sp["dpr"]) <= 1
        and sam["count"] == 4 and sam["anim"] == "none"
        and sam["dotAnim"] == "bloom-firefly-glow" and sam["dotDur"] == "2.4s" and sam["dotDelay"] == "-0.4s"
        and sam["dotAnims"] == ["bloom-firefly-glow"] * 4
        and sam["dotDurs"] == ["2.4s", "2.72s", "2.18s", "2.95s"]
        and sam["dotDelays"] == ["-0.4s", "-1.38s", "-1.95s", "-0.82s"]
        and sam["glowVarsDur"] == ["2.4s", "2.72s", "2.18s", "2.95s"]
        and sam["glowVarsDelay"] == ["-0.4s", "-1.38s", "-1.95s", "-0.82s"]
        and all(str(t).startswith("translate3d(") for t in amb_tr1) and len(amb_tr1) == 4
        and all(str(t).startswith("translate3d(") for t in amb_tr2) and len(amb_tr2) == 4
        and amb_tr1 != amb_tr2
        and sam["layerPe"] == "none"
        and se["total"] == 1 and se["firefly"] == 1 and se["butterfly"] == 0 and se["fireflyVisible"] == 1
        and ff_anim and ff_anim["anim"] == "none" and ff_anim["pe"] == "auto"
        and ff_anim["dotAnim"] == "bloom-firefly-glow"
        and ff_anim["glowDur"] in ("2.4s", "2.72s", "2.18s", "2.95s")
        and ff_anim["glowDelay"] in ("-0.4s", "-1.38s", "-1.95s", "-0.82s")
        and ff_anim["dotDur"] == ff_anim["glowDur"] and ff_anim["dotDelay"] == ff_anim["glowDelay"]
        and ff_anim["transform"].startswith("translate3d(")
        and ff_anim["spot"] in ("0", "1", "2", "3")
        and len(sn_ff_debug) == 5 and sn_ff_roles.count("ambient") == 4 and sn_ff_roles.count("visitor") == 1
        and sn_ff_moving >= 4
        and sc_snight["warmth"]["count"] == 0
        and sc_snight["stars"] == 16 and sc_snight["star"]["pe"] == "auto"
        and sc_snight["vars"]["skyTop"].lower() == "#27335a"
        and (sc_snight["ambientFilter"] or "").strip() == "brightness(0.72) saturate(0.7) hue-rotate(188deg)",
        lambda: f"t={t_ok} starOn={star_on2_ok} ffWait={ff_wait} p={ {k: sp[k] for k in ('total','gold','far','near','canvas','domCount','canvasDisplay')} } "
                f"eggs={se} ff={ff_anim} ambient={sam} tr={amb_tr1}/{amb_tr2} dbg={sn_ff_debug} "
                f"star={sc_snight['star']} vars={sc_snight['vars']} amb={sc_snight['ambientFilter']}",
    )

    reset_hints(page_m)
    page_m.locator(".bloom-star").first.click()
    star_pop_ok = wait_js(page_m, "() => !!document.querySelector('.bloom-star.is-pop')", timeout_ms=2000, desc="星星点击后 is-pop")
    star_after = page_m.evaluate("""() => {
      const s = document.querySelector('.bloom-star');
      if (!s) return null;
      const b = getComputedStyle(s, '::before');
      const fl = [...document.querySelectorAll('.bloom-float')];
      return {
        cls: [...s.classList], anim: b.animationName, dur: b.animationDuration,
        floats: fl.length,
        floatAnim: fl[0] ? getComputedStyle(fl[0]).animationName : '',
        floatDur: fl[0] ? getComputedStyle(fl[0]).animationDuration : '',
      };
    }""")
    star_hint1 = wait_hint(page_m, "星星眨了下眼。")
    page_m.locator(".bloom-star").first.click()
    star_hint2 = wait_hint(page_m, "今晚的月亮也在听。")
    star_after2 = page_m.evaluate("""() => {
      const s = document.querySelector('.bloom-star');
      return s ? { pop: s.classList.contains('is-pop'), hints: (window.__bloomHints || []).slice() } : null;
    }""")
    floats_clear = wait_js(page_m, "() => document.querySelectorAll('.bloom-float').length === 0", timeout_ms=3000, desc="星星金光浮粒 1.7s 内自动清理")
    check(
        "自然彩蛋·星星（动效）：点击加 is-pop（::before bloom-star-pop 0.7s 白名单动画）+ 3 粒金色浮粒 bloom-float-fall；彩蛋提示按 4 句轮换（首次「星星眨了下眼。」、再次「今晚的月亮也在听。」）；浮粒自动清理；不弹全局 toast",
        star_pop_ok and star_hint1 and star_hint2 and star_after and star_after2
        and "is-pop" in star_after["cls"] and star_after["anim"] == "bloom-star-pop"
        and star_after["dur"] == "0.7s"
        and star_after["floats"] == 3 and star_after["floatAnim"] == "bloom-float-fall"
        and star_after["floatDur"].endswith("s") and float(star_after["floatDur"].rstrip("s")) >= 0.9
        and "星星眨了下眼。" in star_after2["hints"] and "今晚的月亮也在听。" in star_after2["hints"]
        and floats_clear and toast_showing(page_m) is False,
        lambda: f"pop={star_pop_ok} h1={star_hint1} h2={star_hint2} after={star_after} after2={star_after2} clear={floats_clear}",
    )

    page_m.evaluate("""() => {
      const f = document.querySelector('.bloom-egg--firefly');
      if (f) f.click();
    }""")
    ff_burst_ok = wait_js(page_m, """() => {
      const f = document.querySelector('.bloom-egg--firefly');
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const fs = d && Array.isArray(d.fireflies) ? d.fireflies : [];
      return !!f && f.classList.contains('is-burst') && fs.some((x) => x.role === 'visitor' && x.burst === true);
    }""", timeout_ms=2000, desc="萤火虫点击后 is-burst + 调试快照 burst")
    ff_after = page_m.evaluate("""() => {
      const f = document.querySelector('.bloom-egg--firefly');
      if (!f) return null;
      const cs = getComputedStyle(f);
      const dot = f.querySelector('.bloom-egg__dot');
      const dcs = dot ? getComputedStyle(dot) : null;
      const fl = [...document.querySelectorAll('.bloom-float')];
      const fx = window.__bloomCanvasFx;
      const dbg = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const ffs = dbg && Array.isArray(dbg.fireflies) ? dbg.fireflies : [];
      const bf = ffs.find((x) => x.burst) || null;
      return {
        cls: [...f.classList], anim: cs.animationName, dur: cs.animationDuration, pe: cs.pointerEvents,
        fxX: f.style.getPropertyValue('--fx-x'), fxY: f.style.getPropertyValue('--fx-y'),
        transform: f.style.transform || '',
        dotAnim: dcs ? dcs.animationName : '', dotDur: dcs ? dcs.animationDuration : '',
        floats: fl.length, floatAnim: fl[0] ? getComputedStyle(fl[0]).animationName : '',
        burst: bf ? { dx: bf.dx, dy: bf.dy, role: bf.role } : null,
        ffRoles: ffs.map((x) => x.role),
      };
    }""")
    ff_hint = wait_hint(page_m, "萤火虫亮了一下，像一句没说出口的话。")
    ff_gone = wait_js(page_m, "() => document.querySelectorAll('.bloom-egg--firefly').length === 0", timeout_ms=2500, desc="萤火虫 620ms 后放走并移除节点")
    ff_rel_snap = wait_state_snap(
        page_m,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] == "firefly"
        and s["visitor"]["releasedBy"] == me_id and s["visitor"]["warmth"] is None,
        "放走萤火虫后服务端：present=false/kind=firefly/releasedBy=本人/warmth=null",
    )
    page_m.wait_for_timeout(1600)
    sc_ff_after = page_m.evaluate(SCENE_JS)
    ff_burst_state = (ff_after or {}).get("burst") or {}
    ff_after_roles = (ff_after or {}).get("ffRoles") or []
    check(
        "来访者·萤火虫放走（动效，先点先得）：点击今日真访客加 is-burst + is-leaving（bloom-firefly-burst 0.6s、pointer-events none），从当前漂移偏移处起爆（--fx-x/--fx-y 与调试快照 dx/dy 一致且清空内联 transform）+ 4 粒金光浮粒 + 轻提示「萤火虫亮了一下，像一句没说出口的话。」；约 620ms 后节点移除（移除 is-gone 持久隐藏）；服务端 present=false/releasedBy=本人/warmth=null；等待 1.6s 不重生且 4 个氛围光点保留（不可点、不计次）；不弹全局 toast",
        ff_burst_ok and ff_gone and ff_hint and ff_after is not None
        and "is-burst" in ff_after["cls"] and "is-leaving" in ff_after["cls"]
        and ff_after["anim"] == "bloom-firefly-burst"
        and ff_after["dur"] == "0.6s" and ff_after["pe"] == "none"
        and ff_after["fxX"].endswith("px") and ff_after["fxY"].endswith("px")
        and ff_after["transform"] == ""
        and ff_burst_state.get("role") == "visitor"
        and abs(float(ff_after["fxX"].rstrip("px")) - ff_burst_state.get("dx", 99)) < 0.05
        and abs(float(ff_after["fxY"].rstrip("px")) - ff_burst_state.get("dy", 99)) < 0.05
        and ff_after["floats"] == 4 and ff_after["floatAnim"] == "bloom-float-fall"
        and ff_after_roles.count("ambient") == 4 and ff_after_roles.count("visitor") == 1
        and toast_showing(page_m) is False
        and ff_rel_snap is not None and ff_rel_snap["visitor"]["day"] == today_visitor_day
        and sc_ff_after is not None
        and sc_ff_after["eggs"]["total"] == 0 and sc_ff_after["eggs"]["firefly"] == 0
        and sc_ff_after["ambient"]["count"] == 4 and sc_ff_after["warmth"]["count"] == 0
        and len(sc_ff_after["fx"]["fireflies"]) == 4
        and all(x.get("role") == "ambient" for x in sc_ff_after["fx"]["fireflies"])
        and all(str(t).startswith("translate3d(") for t in sc_ff_after["ambient"]["transforms"]),
        lambda: f"burst={ff_burst_ok} gone={ff_gone} hint={ff_hint} after={ff_after} "
                f"snap={ff_rel_snap and ff_rel_snap.get('visitor')} "
                f"sc={sc_ff_after and {k: sc_ff_after[k] for k in ('eggs', 'ambient', 'warmth')}}",
    )

    close_stage(page_m)
    page_m.evaluate("() => { if (window.__clearFixedNow) window.__clearFixedNow(); }")

    # ---------- 15.3 M 动效通道照护轮播 / 署名 / 双端 Realtime ----------
    now_ms = int(time.time() * 1000)
    care_seed = [
        {"actor": BETA_ID, "kind": "fertilizer", "at": now_ms - 3 * 3600 * 1000},
        {"actor": me_id, "kind": "water", "at": now_ms - 5 * 60 * 1000},
        {"actor": BETA_ID, "kind": "water", "at": now_ms - 10 * 1000},
    ]
    patch_state(care_events=care_seed)
    refresh_bloom_settled(page_m)
    open_stage(page_m)
    wait_stage_js(page_m, "(s) => s.motion === true && s.g === '0.333'", desc="照料测试 M 花房打开（g=0.333）")
    t_rot0 = time.monotonic()
    page_m.wait_for_timeout(180)
    sc_care0 = page_m.evaluate(SCENE_JS)
    care0_trans_durs = [x.strip() for x in sc_care0["care"]["transDur"].split(",")]
    check(
        "照料轮播基线与无圆点（M 动效）：进入花房按进入瞬间快照显示最新一条「E2E-Beta · 刚刚浇了水」，无 .bloom-care__dot/.bloom-sig__dot/[data-role=sigDot]（ticker 仅文本子节点，全舞台 colorDots=0）；不显示署名浮条；ticker 白名单过渡 opacity/transform 0.26s；照料行高 16px；署名浮条内边距对称 7px 12px",
        sc_care0 and sc_care0["care"]["text"] == f"{BETA_NAME} · 刚刚浇了水"
        and sc_care0["colorDots"] == 0
        and sc_care0["care"]["dots"] == 0 and sc_care0["sig"]["dots"] == 0
        and sc_care0["care"]["tickerChildCount"] == 1
        and sc_care0["care"]["transProp"] == "opacity, transform"
        and len(care0_trans_durs) in (1, 2) and all(d == "0.26s" for d in care0_trans_durs)
        and sc_care0["care"]["height"] == "16px"
        and sc_care0["sig"]["show"] is False and sc_care0["sig"]["text"] == ""
        and sc_care0["sig"]["padding"] == "7px 12px",
        lambda: f"care={sc_care0 and sc_care0['care']} sig={sc_care0 and sc_care0['sig']} dots={sc_care0 and sc_care0['colorDots']}",
    )

    page_m.evaluate("""() => {
      const care = document.querySelector('.bloom-care');
      window.__careLog = [];
      if (!care) return;
      const rec = () => {
        const ticker = care.querySelector('.bloom-care__ticker');
        window.__careLog.push({
          t: Math.round(performance.now()),
          switching: care.classList.contains('is-switching'),
          text: ticker ? ticker.textContent : '',
        });
      };
      rec();
      if (window.__careObs) window.__careObs.disconnect();
      window.__careObs = new MutationObserver(rec);
      window.__careObs.observe(care, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true, characterData: true });
    }""")
    # 进入后立即喂水：只出现署名浮条，不触发/不重置/不插入本次轮播
    rpc_before = rpc_count(page_m, "bloom_feed")
    page_m.locator('.bloom-stage__resbtn[data-res="water"]').click()
    feed_ok = wait_rpc(page_m, "bloom_feed", rpc_before)
    sig_show_ok = wait_js(page_m, """(a) => {
      const s = document.querySelector('.bloom-sig');
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!s && s.classList.contains('is-show')
        && (document.querySelector('[data-role="sigText"]') || {}).textContent === a.sig
        && !!x
        && s.querySelectorAll('.bloom-sig__dot').length === 0
        && document.querySelectorAll('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length === 0;
    }""", arg={"sig": f"{ALPHA_NAME} 给花喂了 1 滴水"}, timeout_ms=5000, desc="喂水后署名浮条出现且无圆点")
    wait_state(page_m, lambda s: s["state"]["nutrients"] == 11 and len(s["state"]["careEvents"]) == 4, "喂水后快照养分 11 / careEvents 4 条")
    snap_feed = latest_rpc_snapshot(page_m) or bloom_snapshot(page_m)
    sc_feed = page_m.evaluate(SCENE_JS)
    sig_rect = sc_feed["sig"]["rect"]
    feed_care_text = sc_feed["care"]["text"]
    check(
        "喂水成功（M 动效）：快照 careEvents 追加 1 条（actor=本人/kind=water），但不触发/不重置/不插入本次轮播（轮播文案仍为进入快照中的一条，绝不出现刚喂的「E2E-Alpha · 刚刚浇了水」）；署名浮条「E2E-Alpha 给花喂了 1 滴水」无圆点、内边距 7px 12px、bloom-sig-in 2.4s 白名单动画、位于视口内不溢出",
        feed_ok and sig_show_ok and snap_feed
        and snap_feed["state"]["nutrients"] == 11 and len(snap_feed["state"]["careEvents"]) == 4
        and snap_feed["state"]["careEvents"][-1]["kind"] == "water"
        and snap_feed["state"]["careEvents"][-1]["actor"] == me_id
        and feed_care_text in {
            f"{BETA_NAME} · 刚刚浇了水",
            f"{ALPHA_NAME} · 5 分钟前浇了水",
            f"{BETA_NAME} · 3 小时前施了肥",
        }
        and feed_care_text != f"{ALPHA_NAME} · 刚刚浇了水"
        and sc_feed["sig"]["show"] is True and sc_feed["sig"]["text"] == f"{ALPHA_NAME} 给花喂了 1 滴水"
        and sc_feed["sig"]["padding"] == "7px 12px"
        and sc_feed["sig"]["dots"] == 0 and sc_feed["care"]["dots"] == 0 and sc_feed["colorDots"] == 0
        and sc_feed["sig"]["anim"] == "bloom-sig-in" and sc_feed["sig"]["dur"] == "2.4s"
        and sig_rect is not None and sig_rect["l"] >= -0.5 and sig_rect["r"] <= 390.5,
        lambda: f"feed={feed_ok} show={sig_show_ok} snap={snap_feed and snap_feed.get('state')} sig={sc_feed and sc_feed['sig']} care={sc_feed and sc_feed['care']}",
    )
    sig_hide_ok = wait_js(page_m, """() => {
      const s = document.querySelector('.bloom-sig');
      return !!s && !s.classList.contains('is-show');
    }""", timeout_ms=5000, desc="署名浮条自动收起")
    check("署名浮条展示约 2.4s 后自动收起（is-show 移除）", sig_hide_ok, "sig still is-show")

    # 轮播按进入快照继续：第 2 条 → 第 3 条 → 淡出清空（总约 3×4.2s），不因喂水重置
    rot2_ok = wait_js(page_m, """(t) => {
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!x && x.textContent === t;
    }""", arg=f"{ALPHA_NAME} · 5 分钟前浇了水", timeout_ms=8000, desc="照料轮播切到第 2 条")
    rot2_dt = time.monotonic() - t_rot0
    rot3_ok = wait_js(page_m, """(t) => {
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!x && x.textContent === t;
    }""", arg=f"{BETA_NAME} · 3 小时前施了肥", timeout_ms=8000, desc="照料轮播切到第 3 条")
    rot3_dt = time.monotonic() - t_rot0
    clear_care_ok = wait_js(page_m, """() => {
      const c = document.querySelector('.bloom-care');
      return !!c && c.children.length === 0;
    }""", timeout_ms=8000, desc="第 3 条播完淡出清空照料行")
    clear_dt = time.monotonic() - t_rot0
    sc_after_rot = page_m.evaluate(SCENE_JS)
    care_log = page_m.evaluate("() => (window.__careLog || []).slice()")
    sw_seen = any(e["switching"] for e in care_log)
    feed_text_seen = any(e["text"] == f"{ALPHA_NAME} · 刚刚浇了水" for e in care_log)
    seen_texts = [e["text"] for e in care_log if not e["switching"] and e["text"]]
    check(
        "照料轮播一次性播完清空（M 动效）：进入快照 3 条按时间倒序各展示约 4.2s（第 2 条约 4.5s、第 3 条约 9s、播完清空约 13.4s 淡出：is-switching + 0.26s 过渡），喂水不重置节奏且日志中从未出现刚喂的文案；清空后保留 .bloom-care 16px 固定占位、无 ticker、无署名、无圆点",
        rot2_ok and rot3_ok and clear_care_ok
        and 2.6 <= rot2_dt <= 7.5 and 6.8 <= rot3_dt <= 12.5 and 10.8 <= clear_dt <= 18.0
        and sw_seen and not feed_text_seen
        and f"{BETA_NAME} · 刚刚浇了水" in seen_texts
        and f"{ALPHA_NAME} · 5 分钟前浇了水" in seen_texts
        and f"{BETA_NAME} · 3 小时前施了肥" in seen_texts
        and sc_after_rot["care"]["text"] == "" and sc_after_rot["care"]["height"] == "16px"
        and sc_after_rot["care"]["childCount"] == 0 and sc_after_rot["care"]["switching"] is False
        and sc_after_rot["sig"]["show"] is False and sc_after_rot["colorDots"] == 0,
        lambda: f"r2={rot2_ok}@{rot2_dt:.2f}s r3={rot3_ok}@{rot3_dt:.2f}s clear={clear_care_ok}@{clear_dt:.2f}s sw={sw_seen} "
                f"feedSeen={feed_text_seen} care={sc_after_rot and sc_after_rot['care']} sig={sc_after_rot and sc_after_rot['sig']} log={care_log[:16]}",
    )

    # 双端 Realtime：轮播已清空后 B 端喂水 → A 端只出署名浮条，不把新事件插入照料行
    cross_res = rpc_page(page_b, "bloomFeed", "water")
    cross_ok = wait_js(page_m, """(a) => {
      const s = document.querySelector('.bloom-sig');
      const c = document.querySelector('.bloom-care');
      return !!s && s.classList.contains('is-show')
        && (document.querySelector('[data-role="sigText"]') || {}).textContent === a.sig
        && !!c && c.children.length === 0
        && s.querySelectorAll('.bloom-sig__dot').length === 0
        && document.querySelectorAll('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length === 0;
    }""", arg={"sig": f"{BETA_NAME} 给花喂了 1 滴水"}, timeout_ms=9000, desc="双端 Realtime：B 喂水后 A 只出署名、轮播保持清空")
    sc_cross = page_m.evaluate(SCENE_JS)
    check(
        "双端 Realtime 照料（主频道 bloom-changes）：B 端喂水后 A 端不刷新即显示署名「E2E-Beta 给花喂了 1 滴水」（无圆点、内边距 7px 12px），照料行保持清空（不触发/不插入本次轮播）；快照 careEvents=5 条、末条 actor=B/kind=water",
        cross_ok and cross_res and cross_res.get("ok") is True
        and len(cross_res["state"]["careEvents"]) == 5
        and cross_res["state"]["careEvents"][-1]["actor"] == BETA_ID
        and cross_res["state"]["careEvents"][-1]["kind"] == "water"
        and sc_cross["care"]["text"] == "" and sc_cross["care"]["childCount"] == 0
        and sc_cross["sig"]["show"] is True and sc_cross["sig"]["text"] == f"{BETA_NAME} 给花喂了 1 滴水"
        and sc_cross["sig"]["padding"] == "7px 12px" and sc_cross["sig"]["dots"] == 0 and sc_cross["colorDots"] == 0,
        lambda: f"cross={cross_ok} res={cross_res and cross_res.get('state')} care={sc_cross and sc_cross['care']} sig={sc_cross and sc_cross['sig']}",
    )
    close_stage(page_m)

    # 退出再进入：重新播放一次（从最新一条开始）；轮播中事件被清空（换花/入谱/重置）→ 停止并清空残留
    reopen_seed = [
        {"actor": BETA_ID, "kind": "fertilizer", "at": int(time.time() * 1000) - 3 * 3600 * 1000},
        {"actor": me_id, "kind": "water", "at": int(time.time() * 1000) - 5 * 60 * 1000},
        {"actor": BETA_ID, "kind": "water", "at": int(time.time() * 1000) - 8000},
    ]
    patch_state(care_events=reopen_seed)
    refresh_bloom_settled(page_m)
    open_stage(page_m)
    wait_stage_js(page_m, "(s) => s.motion === true", desc="重进 M 花房打开")
    reopen_first = wait_js(page_m, """(t) => {
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!x && x.textContent === t;
    }""", arg=f"{BETA_NAME} · 刚刚浇了水", timeout_ms=2000, desc="重进花房重新展示最新一条")
    sc_reopen0 = page_m.evaluate(SCENE_JS)
    reopen_rot = wait_js(page_m, """(t) => {
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!x && x.textContent === t;
    }""", arg=f"{ALPHA_NAME} · 5 分钟前浇了水", timeout_ms=8000, desc="重进后轮播切到第 2 条")
    patch_state(care_events=[])
    refresh_bloom_settled(page_m)
    cleared_mid = wait_js(page_m, """() => {
      const c = document.querySelector('.bloom-care');
      return !!c && c.children.length === 0 && !c.classList.contains('is-switching');
    }""", timeout_ms=4000, desc="轮播中事件清空 → 停止并清空残留")
    page_m.wait_for_timeout(4700)
    sc_cleared_mid = page_m.evaluate(SCENE_JS)
    check(
        "退出重进与清空残留（M 动效）：退出再进入花房重新播放一次（立即显示最新「E2E-Beta · 刚刚浇了水」、无署名、无圆点，并轮播到第 2 条）；轮播中事件被清空（换花/入谱/重置）→ 立即停止并清空残留，继续等待 >4.2s 也不复活（仍空、16px 占位、无 switching、无署名、无圆点）",
        reopen_first and reopen_rot and cleared_mid
        and sc_reopen0["sig"]["show"] is False and sc_reopen0["colorDots"] == 0
        and sc_cleared_mid["care"]["text"] == "" and sc_cleared_mid["care"]["childCount"] == 0
        and sc_cleared_mid["care"]["height"] == "16px" and sc_cleared_mid["care"]["switching"] is False
        and sc_cleared_mid["sig"]["show"] is False and sc_cleared_mid["colorDots"] == 0,
        lambda: f"first={reopen_first} rot={reopen_rot} cleared={cleared_mid} care={sc_cleared_mid and sc_cleared_mid['care']} sig={sc_cleared_mid and sc_cleared_mid['sig']}",
    )
    close_stage(page_m)

    # ---------- 15.4 B 降级通道：四时场景静止 / 照料时间桶 / 无轮播 / 静态署名 / 入谱清空 ----------
    patch_state(care_events=[])
    refresh_bloom_settled(page_b)
    open_stage(page_b)
    wait_stage_js(page_b, "(s) => s.motion === false && s.g === '0.400'", desc="B 降级花房打开（g=0.400）")
    # 等快照刷新落地：patch_state(care_events=[]) 触发的 Realtime 回声/刷新可能排在 open 之后，
    # 否则会读到上一段 cross-feed 的旧轮播文案（时序敏感，非产品缺陷）。
    care_clear_ok = wait_js(page_b, """() => {
      const c = document.querySelector('[data-role="care"]');
      return !!c && c.children.length === 0;
    }""", timeout_ms=5000, desc="B 降级花房照料事件清空到位")
    sc_b0 = page_b.evaluate(SCENE_JS)
    check(
        "照料轮播空态（B 降级）：0 条真实事件时留空占位（高度 16px、无 ticker、无署名浮条、无圆点，浮条内边距 7px 12px），不伪造历史",
        care_clear_ok and sc_b0 and sc_b0["motion"] is False
        and sc_b0["care"]["text"] == "" and sc_b0["care"]["height"] == "16px"
        and sc_b0["sig"]["show"] is False and sc_b0["sig"]["text"] == ""
        and sc_b0["care"]["dots"] == 0 and sc_b0["sig"]["dots"] == 0 and sc_b0["colorDots"] == 0
        and sc_b0["sig"]["padding"] == "7px 12px",
        lambda: f"clear={care_clear_ok} care={sc_b0 and sc_b0['care']} sig={sc_b0 and sc_b0['sig']}",
    )

    t_ok = set_scene_time(page_b, 2026, 7, 15, 22)
    wait_js(page_b, """(a) => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== a.t || st.dataset.season !== a.s) return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === a.motion && d.env.time === a.t && d.env.season === a.s && d.env.total === a.n;
    }""", arg={"t": "night", "s": "summer", "n": 2, "motion": False}, timeout_ms=4000, desc="B 降级夏夜场景生效")
    v_b_ff = visitor_test_set(page_m, "firefly")
    refresh_bloom_settled(page_b)
    b_ff_wait = wait_js(page_b, """() => {
      const f = document.querySelector('.bloom-egg--firefly');
      return !!f && !f.classList.contains('is-leaving');
    }""", timeout_ms=4000, desc="B 降级夏夜萤火虫访客出场")
    sc_bnight = page_b.evaluate(SCENE_JS)
    bp = sc_bnight["particles"]
    be = sc_bnight["eggs"]
    bff = be["fireflyAnim"]
    bam = sc_bnight["ambient"]
    check(
        "降级通道·夏夜场景（置入萤火虫访客）：舞台无 bloom-stage--motion；环境粒子 Canvas 常驻但 display none（无 DOM 粒子，2 个金光节点只存在于风场数据）；彩蛋/寒雀/特效画布常驻（特效画布 display none）；天光/云带无过渡且云带全隐；16 颗星无动画（::before opacity 0.9）且可点；4 个氛围光点无动画（外层/光点均 animation none、光点 opacity 0.72、呼吸周期/相位变量仍逐只错开、内联 transform 空、layer pointer-events none）不可点；今日真访客萤火虫 1 只无动画（光点 opacity 0.9、内联 transform 空、无 --fx-x/--fx-y）且可点；无余温；星星层无过渡 opacity 1",
        t_ok and v_b_ff and v_b_ff.get("ok") is True and b_ff_wait
        and sc_bnight["time"] == "night" and sc_bnight["season"] == "summer"
        and sc_bnight["motion"] is False and sc_bnight["stable"] is True
        and sc_bnight["orbGeo"]["transDur"] == "0s" and sc_bnight["clouds"]["transDur"] == "0s"
        and css_op_zero(sc_bnight["clouds"]["dawn"]) and css_op_zero(sc_bnight["clouds"]["day"]) and css_op_zero(sc_bnight["clouds"]["dusk"])
        and bp["total"] == 2 and bp["gold"] == 2 and bp["domCount"] == 0
        and bp["canvas"] is True and bp["canvasDisplay"] == "none"
        and sc_bnight["canvasLayers"]["particles"]["display"] == "none"
        and sc_bnight["canvasLayers"]["eggs"] is not None
        and sc_bnight["canvasLayers"]["sparrow"] is not None
        and sc_bnight["canvasLayers"]["fx"]["display"] == "none"
        and sc_bnight["fx"]["motion"] is False
        and sc_bnight["stars"] == 16 and sc_bnight["star"]["pe"] == "auto"
        and sc_bnight["star"]["anim"] == "none" and sc_bnight["star"]["opacity"] == "0.9"
        and css_op_one(sc_bnight["starLayer"]["opacity"]) and sc_bnight["starLayer"]["transDur"] == "0s"
        and bam["count"] == 4 and bam["anim"] == "none" and bam["dotAnim"] == "none"
        and bam["dotOpacity"] == "0.72" and bam["layerPe"] == "none"
        and bam["dotAnims"] == ["none"] * 4
        and bam["glowVarsDur"] == ["2.4s", "2.72s", "2.18s", "2.95s"]
        and bam["glowVarsDelay"] == ["-0.4s", "-1.38s", "-1.95s", "-0.82s"]
        and bam["transforms"] == ["", "", "", ""]
        and be["firefly"] == 1 and be["fireflyVisible"] == 1 and bff
        and bff["anim"] == "none" and bff["dotAnim"] == "none" and bff["dotOpacity"] == "0.9" and bff["pe"] == "auto"
        and bff["transform"] == "" and bff["fxX"] == "" and bff["fxY"] == ""
        and len(sc_bnight["fx"]["fireflies"]) == 5
        and all(x["dx"] == 0 and x["dy"] == 0 and x["burst"] is False for x in sc_bnight["fx"]["fireflies"])
        and sc_bnight["warmth"]["count"] == 0
        and (sc_bnight["ambientFilter"] or "").strip() == "brightness(0.72) saturate(0.7) hue-rotate(188deg)",
        lambda: f"t={t_ok} v={v_b_ff and v_b_ff.get('visitor')} wait={b_ff_wait} "
                f"p={ {k: bp[k] for k in ('total','gold','domCount','canvas','canvasDisplay')} } "
                f"cv={sc_bnight['canvasLayers']} fx={sc_bnight['fx']['fireflies']} "
                f"star={sc_bnight['star']} layer={sc_bnight['starLayer']} ambient={bam} ff={bff} amb={sc_bnight['ambientFilter']}",
    )

    reset_hints(page_b)
    page_b.evaluate("() => { const s = document.querySelector('.bloom-star'); if (s) s.click(); }")
    b_star_pop = wait_js(page_b, "() => !!document.querySelector('.bloom-star.is-pop')", timeout_ms=2000, desc="降级星星点击 is-pop")
    b_star_after = page_b.evaluate("""() => {
      const s = document.querySelector('.bloom-star');
      return s ? {
        floats: document.querySelectorAll('.bloom-float').length,
        popAnim: getComputedStyle(s, '::before').animationName,
      } : null;
    }""")
    b_star_hint = wait_hint(page_b, "星星眨了下眼。")
    page_b.evaluate("() => { const f = document.querySelector('.bloom-egg--firefly'); if (f) f.click(); }")
    b_ff_gone = wait_js(page_b, """() => {
      return document.querySelectorAll('.bloom-egg--firefly').length === 0
        && document.querySelectorAll('.bloom-egg--firefly.is-burst').length === 0;
    }""", timeout_ms=2000, desc="降级萤火虫点击即时移除（不播动画）")
    b_ff_after = page_b.evaluate("""() => ({
      eggs: document.querySelectorAll('.bloom-egg').length,
      floats: document.querySelectorAll('.bloom-float').length,
      ambient: document.querySelectorAll('.bloom-ambient-firefly').length,
      burst: document.querySelectorAll('.bloom-egg--firefly.is-burst').length,
      canvas: document.querySelectorAll('.bloom-sparrow-canvas').length,
      fx: !!window.__bloomSparrowFx,
      warmth: document.querySelectorAll('.bloom-warmth').length,
      fireflies: (() => {
        const fx = window.__bloomCanvasFx;
        const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
        return d && Array.isArray(d.fireflies)
          ? d.fireflies.map((x) => ({ role: x.role, dx: x.dx, dy: x.dy, burst: x.burst }))
          : null;
      })(),
    })""")
    b_ff_hint = wait_hint(page_b, "萤火虫亮了一下，像一句没说出口的话。")
    b_ff_rel = wait_state_snap(
        page_b,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] == "firefly"
        and s["visitor"]["releasedBy"] == BETA_ID and s["visitor"]["warmth"] is None,
        "B 降级放走萤火虫后服务端：present=false/releasedBy=E2E-Beta/warmth=null",
    )
    page_b.wait_for_timeout(1800)
    b_ff_after_wait = page_b.evaluate(SCENE_JS)
    check(
        "降级通道·彩蛋与放走（先点先得，同样走共享占用+余温+不重生）：点星仍出提示且无浮粒、星星 ::before 无动画；点今日真访客萤火虫即时移除（无任何 .bloom-float 浮粒、无 is-burst 持久态、无起爆变量、常驻 .bloom-sparrow-canvas 保留且无飞行钩子）、仍出提示「萤火虫亮了一下，像一句没说出口的话。」且不弹全局 toast；服务端 present=false/releasedBy=E2E-Beta/warmth=null；等待 1.8s 不重生、4 个氛围光点保留（调试快照仅 4 只 ambient 且无位移、内联 transform 空）、放走者本人无余温",
        b_star_pop and b_star_hint and b_ff_hint and b_ff_gone
        and b_star_after is not None and b_ff_after is not None
        and b_star_after["floats"] == 0 and b_star_after["popAnim"] == "none"
        and b_ff_after["eggs"] == 0 and b_ff_after["floats"] == 0 and b_ff_after["ambient"] == 4
        and b_ff_after["burst"] == 0 and b_ff_after["canvas"] == 1 and b_ff_after["fx"] is False
        and b_ff_after["warmth"] == 0
        and b_ff_after["fireflies"] is not None and len(b_ff_after["fireflies"]) == 4
        and all(x["role"] == "ambient" and x["dx"] == 0 and x["dy"] == 0 and x["burst"] is False
                for x in b_ff_after["fireflies"])
        and "星星眨了下眼。" in hints(page_b) and "萤火虫亮了一下，像一句没说出口的话。" in hints(page_b)
        and toast_showing(page_b) is False
        and b_ff_rel is not None
        and b_ff_after_wait is not None
        and b_ff_after_wait["eggs"]["total"] == 0 and b_ff_after_wait["eggs"]["firefly"] == 0
        and b_ff_after_wait["eggs"]["sparrowCanvas"] == 1
        and b_ff_after_wait["fx"]["motion"] is False
        and len(b_ff_after_wait["fx"]["fireflies"]) == 4
        and all(x["role"] == "ambient" and x["dx"] == 0 and x["dy"] == 0
                for x in b_ff_after_wait["fx"]["fireflies"])
        and b_ff_after_wait["ambient"]["count"] == 4
        and b_ff_after_wait["ambient"]["transforms"] == ["", "", "", ""]
        and b_ff_after_wait["warmth"]["count"] == 0,
        lambda: f"star={b_star_pop}/{b_star_hint} {b_star_after} ff={b_ff_gone}/{b_ff_hint} {b_ff_after} "
                f"snap={b_ff_rel and b_ff_rel.get('visitor')} after={b_ff_after_wait and {k: b_ff_after_wait[k] for k in ('eggs', 'ambient', 'warmth')}} hints={hints(page_b)}",
    )

    # 降级通道·冬白天寒雀（无动画；点击即时移除、无浮粒、枯枝不抖）
    t_ok = set_scene_time(page_b, 2026, 1, 15, 12)
    wait_js(page_b, """(a) => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== a.t || st.dataset.season !== a.s) return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === a.motion && d.env.time === a.t && d.env.season === a.s && d.env.total === a.n;
    }""", arg={"t": "day", "s": "winter", "n": 5, "motion": False}, timeout_ms=4000, desc="B 降级冬·白天场景生效")
    v_b_sp = visitor_test_set(page_m, "sparrow")
    refresh_bloom_settled(page_b)
    b_sp_wait = wait_js(page_b, """() => {
      const b = document.querySelector('.bloom-egg--sparrow');
      const br = document.querySelector('.bloom-egg-prop--branch');
      return !!b && !!br && !b.classList.contains('is-leaving');
    }""", timeout_ms=4000, desc="B 降级冬白天寒雀访客出场（寒雀 + 带雪枯枝）")
    sc_bw = page_b.evaluate(SCENE_JS)
    bse = sc_bw["eggs"]
    bspa = bse["sparrowAnim"]
    bsp = sc_bw["canvasLayers"]["sparrow"] if sc_bw else None
    b_sp_sig = canvas_sig(page_b, ".bloom-sparrow-canvas")
    check(
        "降级通道·冬白天寒雀（置入寒雀访客）：舞台无 bloom-stage--motion；寒雀 1 只 + 带雪枯枝 1 根；常驻 .bloom-sparrow-canvas 位于 .bloom-egg-layer 内（absolute inset 0 / z2 / display block / pointer-events none / aria-hidden，像素尺寸=舞台×DPR）且静态待机帧有像素（Canvas 只画静态帧不播动画，调试 mode=idle/fx=false）；DOM 内层隐藏且待机/尾羽/眨眼均无动画（none）、飞行翼 opacity 0、枯枝 pointer-events none；雪帽 2 路径与枯枝雪 3 路径基础无动画 opacity 1；无飞行钩子；粒子/特效画布 display none（无 DOM 粒子）；无余温；环境光无滤镜",
        t_ok and v_b_sp and v_b_sp.get("ok") is True and b_sp_wait
        and sc_bw["time"] == "day" and sc_bw["season"] == "winter"
        and sc_bw["motion"] is False
        and sc_bw["particles"]["total"] == 5 and sc_bw["particles"]["snow"] == 5
        and sc_bw["particles"]["domCount"] == 0 and sc_bw["particles"]["canvasDisplay"] == "none"
        and sc_bw["canvasLayers"]["particles"]["display"] == "none"
        and sc_bw["canvasLayers"]["fx"]["display"] == "none"
        and sc_bw["fx"]["motion"] is False
        and bse["sparrow"] == 1 and bse["branch"] == 1 and bspa is not None
        and bse["sparrowCanvas"] == 1 and bse["sparrowFxActive"] is False
        and sc_bw["fx"]["sparrow"] is not None
        and sc_bw["fx"]["sparrow"]["mode"] == "idle"
        and sc_bw["fx"]["sparrow"]["fx"] is False
        and bsp is not None and "bloom-egg-layer" in bsp["parentCls"]
        and bsp["pos"] == "absolute" and bsp["z"] == "2" and bsp["display"] == "block"
        and bsp["pe"] == "none" and bsp["aria"] == "true"
        and abs(bsp["cssW"] - bsp["stageW"]) <= 2 and abs(bsp["cssH"] - bsp["stageH"]) <= 2
        and abs(bsp["w"] - bsp["cssW"] * bsp["dpr"]) <= 1
        and abs(bsp["h"] - bsp["cssH"] * bsp["dpr"]) <= 1
        and b_sp_sig is not None and b_sp_sig["a"] > 30
        and bspa["innerVis"] == "hidden"
        and bspa["innerAnim"] == "none" and bspa["tailAnim"] == "none" and bspa["eyeAnim"] == "none"
        and bspa["wingsOpacity"] == "0" and bspa["pe"] == "auto" and bspa["branchPe"] == "none"
        and bspa["snowAnim"] == "none" and bspa["snowOpacity"] == "1" and bspa["snowPaths"] == 2
        and bspa["branchSnowAnim"] == "none" and bspa["branchSnowOpacity"] == "1" and bspa["branchSnowPaths"] == 3
        and bspa["canvasFly"] is False and bspa["leaving"] is False
        and sc_bw["warmth"]["count"] == 0
        and (sc_bw["ambientFilter"] or "none").strip() == "none",
        lambda: f"t={t_ok} v={v_b_sp and v_b_sp.get('visitor')} wait={b_sp_wait} motion={sc_bw['motion']} "
                f"eggs={bse} cv={bsp} sig={b_sp_sig} fxsp={sc_bw['fx']['sparrow']} amb={sc_bw['ambientFilter']}",
    )
    reset_hints(page_b)
    page_b.evaluate("() => { const b = document.querySelector('.bloom-egg--sparrow'); if (b) b.click(); }")
    b_sp_gone = wait_js(page_b, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg--sparrow').length === 0
        && document.querySelectorAll('.bloom-egg-prop--branch').length === 0
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !window.__bloomSparrowFx
        && !!(d && d.sparrow === null);
    }""", timeout_ms=2500, desc="降级寒雀点击即时移除（不播动画；常驻画布保留并清帧）")
    b_sp_after = page_b.evaluate("""() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return {
        eggs: document.querySelectorAll('.bloom-egg').length,
        branch: document.querySelectorAll('.bloom-egg-prop--branch').length,
        floats: document.querySelectorAll('.bloom-float').length,
        canvas: document.querySelectorAll('.bloom-sparrow-canvas').length,
        fx: !!window.__bloomSparrowFx,
        warmth: document.querySelectorAll('.bloom-warmth').length,
        fxSparrow: d ? d.sparrow : 'no-debug',
        fxMotion: d ? d.motion : null,
      };
    }""")
    b_sp_cv_end = canvas_sig(page_b, ".bloom-sparrow-canvas")
    b_sp_hint = wait_hint(page_b, "寒雀抖了抖翅膀，飞走了。")
    b_sp_rel = wait_state_snap(
        page_b,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] == "sparrow"
        and s["visitor"]["releasedBy"] == BETA_ID and s["visitor"]["warmth"] is None,
        "B 降级放走寒雀后服务端：present=false/releasedBy=E2E-Beta/warmth=null",
    )
    page_b.wait_for_timeout(1800)
    b_sp_after_wait = page_b.evaluate(SCENE_JS)
    check(
        "降级通道·寒雀放走：点击即时移除寒雀与枯枝（实际移除 DOM；无浮粒、无 is-shake/is-canvas-fly/is-respawn 持久态；常驻 .bloom-sparrow-canvas 保留并清空帧 a=0、无飞行钩子 __bloomSparrowFx、调试 sparrow=null）、仍出提示「寒雀抖了抖翅膀，飞走了。」、不弹全局 toast；服务端 present=false/releasedBy=E2E-Beta/warmth=null；等待 1.8s 不重生、放走者本人无余温",
        b_sp_gone and b_sp_hint and b_sp_after is not None
        and b_sp_after["eggs"] == 0 and b_sp_after["branch"] == 0
        and b_sp_after["floats"] == 0 and b_sp_after["canvas"] == 1 and b_sp_after["fx"] is False
        and b_sp_after["warmth"] == 0
        and b_sp_after["fxSparrow"] is None and b_sp_after["fxMotion"] is False
        and b_sp_cv_end is not None and b_sp_cv_end["a"] == 0
        and "寒雀抖了抖翅膀，飞走了。" in hints(page_b)
        and toast_showing(page_b) is False
        and b_sp_rel is not None
        and b_sp_after_wait is not None
        and b_sp_after_wait["eggs"]["total"] == 0 and b_sp_after_wait["eggs"]["sparrow"] == 0
        and b_sp_after_wait["eggs"]["branch"] == 0
        and b_sp_after_wait["eggs"]["sparrowCanvas"] == 1
        and b_sp_after_wait["fx"]["sparrow"] is None
        and b_sp_after_wait["eggs"]["sparrowFxActive"] is False
        and b_sp_after_wait["warmth"]["count"] == 0,
        lambda: f"gone={b_sp_gone} hint={b_sp_hint} after={b_sp_after} sig={b_sp_cv_end} snap={b_sp_rel and b_sp_rel.get('visitor')} "
                f"afterWait={b_sp_after_wait and {k: b_sp_after_wait[k] for k in ('eggs', 'warmth')}} hints={hints(page_b)}",
    )

    # ---------- 15.4b 双端来访者：余温（放走者不可见 / 另一伴轻点读带名字的话）与同框远端放走 ----------
    reset_hints(page_m)
    open_stage(page_m)
    t_am = set_scene_time(page_m, 2026, 1, 15, 12)
    wait_js(page_m, """() => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== 'day' || st.dataset.season !== 'winter') return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === true && d.env.time === 'day' && d.env.season === 'winter' && d.env.total === 5;
    }""", timeout_ms=4000, desc="A 冬·白天场景生效")
    w_alpha = wait_js(page_m, """() => {
      const w = document.querySelector('.bloom-warmth');
      if (!w || w.dataset.warmth !== 'sparrow') return false;
      const r = w.getBoundingClientRect();
      const svg = w.querySelector('svg');
      return w.classList.contains('is-arrive') && r.width === 40 && r.height === 40
        && !!svg && getComputedStyle(svg).width === '20px'
        && getComputedStyle(w, '::before').animationName === 'bloom-warmth-halo';
    }""", timeout_ms=4000, desc="A 看到 B 放走寒雀留下的余温（羽毛 + 40px 命中区 + 进场 halo）")
    w_hint = wait_hint(page_m, f"{BETA_NAME} 放走了寒雀")
    sc_w = page_m.evaluate(SCENE_JS)
    w_rect = sc_w["warmth"]["rect"] if sc_w else None
    check(
        "来访者·余温（A 视角，B 先放走寒雀）：A 花房出现 .bloom-warmth--sparrow（aria=寒雀留下的羽毛、40×40 命中区 + 20px 图标 + 进场 bloom-warmth-halo、pointer-events auto）且每次进房轻提示一次「E2E-Beta 放走了寒雀」；A 端 0 彩蛋/0 枯枝/0 氛围光点，4 张常驻画布保留（粒子画布可见、无 DOM 粒子；彩蛋/寒雀/特效画布在但无飞行或特效，调试 sparrow/bfly=null）；不弹全局 toast",
        t_am and w_alpha and w_hint and sc_w is not None
        and sc_w["warmth"]["count"] == 1 and sc_w["warmth"]["kind"] == "sparrow"
        and sc_w["warmth"]["aria"] == "寒雀留下的羽毛" and sc_w["warmth"]["pe"] == "auto"
        and sc_w["warmth"]["svgAnim"] == "bloom-warmth-sway"
        and w_rect is not None and w_rect["w"] >= 40 and w_rect["h"] >= 40
        and sc_w["eggs"]["total"] == 0 and sc_w["eggs"]["branch"] == 0
        and sc_w["eggs"]["sparrowCanvas"] == 1
        and sc_w["fx"]["sparrow"] is None and sc_w["fx"]["bfly"] is None
        and sc_w["fx"]["motion"] is True and sc_w["fx"]["active"] == 0
        and sc_w["canvasLayers"]["particles"] is not None
        and sc_w["canvasLayers"]["particles"]["display"] == "block"
        and sc_w["canvasLayers"]["eggs"] is not None and sc_w["canvasLayers"]["fx"] is not None
        and sc_w["particles"]["domCount"] == 0
        and sc_w["ambient"]["count"] == 0
        and toast_showing(page_m) is False,
        lambda: f"t={t_am} seen={w_alpha} hint={w_hint} warmth={sc_w and sc_w['warmth']} eggs={sc_w and sc_w['eggs']} "
                f"fx={sc_w and {k: sc_w['fx'][k] for k in ('motion', 'sparrow', 'bfly', 'active')}} hints={hints(page_m)}",
    )
    # 同一舞台重复刷新不重复轻提示
    reset_hints(page_m)
    refresh_bloom_settled(page_m)
    page_m.wait_for_timeout(450)
    w_dup = f"{BETA_NAME} 放走了寒雀" in hints(page_m)
    check(
        "来访者·余温提示去重：同一舞台刷新快照不会重复轻提示同一余温（按 kind|by|at 去重）",
        w_dup is False,
        lambda: f"hints={hints(page_m)}",
    )
    reset_hints(page_m)
    page_m.locator(".bloom-warmth--sparrow").click()
    w_pop = wait_js(page_m, "() => !!document.querySelector('.bloom-warmth.is-pop')", timeout_ms=1500, desc="余温轻点 is-pop")
    w_line = wait_hint(page_m, f"{BETA_NAME} 放走了寒雀，一根羽毛留在枝头。")
    check(
        "来访者·余温轻点：加 is-pop（bloom-warmth-pop 0.65s）并出带放走人名字的文案「E2E-Beta 放走了寒雀，一根羽毛留在枝头。」；不弹全局 toast",
        w_pop and w_line
        and f"{BETA_NAME} 放走了寒雀，一根羽毛留在枝头。" in hints(page_m)
        and toast_showing(page_m) is False,
        lambda: f"pop={w_pop} line={w_line} hints={hints(page_m)}",
    )

    # 重新置位寒雀（清余温）→ 双端同框：A 先点先得，B 经 Realtime 同框移除并出现余温与轻提示
    v_same = visitor_test_set(page_m, "sparrow")
    refresh_bloom_settled(page_m)
    refresh_bloom_settled(page_b)
    both_ready = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg--sparrow').length === 1
        && document.querySelectorAll('.bloom-warmth').length === 0
        && !!(d && d.sparrow && d.sparrow.mode === 'idle');
    }""", timeout_ms=4000, desc="A 端重新置位寒雀：寒雀出现、余温清空、Canvas 待机就绪")
    b_ready = wait_js(page_b, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg--sparrow').length === 1
        && document.querySelectorAll('.bloom-warmth').length === 0
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !!(d && d.sparrow && d.sparrow.mode === 'idle');
    }""", timeout_ms=4000, desc="B 端同步重新置位寒雀：寒雀出现、余温清空、Canvas 静态帧就绪")
    check(
        "来访者·重新置位清余温：测试置位新访客（寒雀）后双端余温清空、寒雀同时在场（A 冬白天与 B 降级冬白天各 1 只，wait 到两端就绪）",
        v_same and v_same.get("ok") is True and both_ready and b_ready,
        lambda: f"v={v_same and v_same.get('visitor')} a={both_ready} b={b_ready}",
    )
    reset_hints(page_b)
    page_m.locator(".bloom-egg--sparrow").click()
    a_same_seen = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return !!document.querySelector('.bloom-egg--sparrow.is-canvas-fly')
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !!window.__bloomSparrowFx
        && !!(d && d.sparrow && d.sparrow.mode === 'fly' && d.sparrow.fx === true);
    }""", timeout_ms=2500, desc="A 先点寒雀进入 Canvas 飞行（mode=fly + __bloomSparrowFx）")
    a_same_rel = wait_state_snap(
        page_m,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] == "sparrow"
        and s["visitor"]["releasedBy"] == me_id and s["visitor"]["warmth"] is None,
        "A 先放走寒雀：服务端 releasedBy=E2E-Alpha/warmth=null",
    )
    # 等 A 端 1.85s 起飞收尾（DOM 移除/Canvas 清理）后再取 A 端快照，避免在飞行途中误判为「仍有彩蛋」
    a_same_gone = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg').length === 0
        && document.querySelectorAll('.bloom-egg-prop--branch').length === 0
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !window.__bloomSparrowFx
        && !!(d && d.sparrow === null);
    }""", timeout_ms=4000, desc="A 端寒雀飞走后移除寒雀/枯枝、清空飞行钩子（常驻画布保留、调试 sparrow=null）")
    b_remote = wait_js(page_b, """(name) => {
      const w = document.querySelector('.bloom-warmth');
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg').length === 0
        && document.querySelectorAll('.bloom-egg-prop--branch').length === 0
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !window.__bloomSparrowFx
        && !!(d && d.sparrow === null)
        && !!w && w.dataset.warmth === 'sparrow'
        && w.getAttribute('aria-label') === '寒雀留下的羽毛'
        && (window.__bloomHints || []).indexOf(name + ' 放走了寒雀') >= 0;
    }""", arg=ALPHA_NAME, timeout_ms=12000, desc="A 放走寒雀后 B 经 Realtime 移除寒雀/枯枝、清空飞行钩子（常驻画布保留）、出现余温并轻提示")
    sc_a_same = page_m.evaluate(SCENE_JS)
    sc_b_remote = page_b.evaluate(SCENE_JS)
    check(
        "来访者·同框远端放走（先点先得）：A 点击寒雀进入 is-canvas-fly + 常驻 Canvas + __bloomSparrowFx（调试 mode=fly），服务端 releasedBy=E2E-Alpha；B 经 Realtime 收到 present=false 且带 releasedBy → 同框移除寒雀/枯枝、清空飞行钩子并清帧（常驻 .bloom-sparrow-canvas 保留、调试 sparrow=null）、出现 .bloom-warmth--sparrow（aria=寒雀留下的羽毛）并轻提示「E2E-Alpha 放走了寒雀」；A 端（放走者）无余温且飞走后 0 彩蛋/0 枯枝（常驻画布保留、调试 sparrow=null）；无全局 toast",
        a_same_seen and a_same_rel is not None and a_same_gone and b_remote
        and sc_a_same is not None and sc_b_remote is not None
        and sc_a_same["eggs"]["total"] == 0 and sc_a_same["eggs"]["branch"] == 0
        and sc_a_same["eggs"]["sparrowCanvas"] == 1
        and sc_a_same["fx"]["sparrow"] is None
        and sc_a_same["warmth"]["count"] == 0
        and sc_b_remote["eggs"]["total"] == 0 and sc_b_remote["eggs"]["branch"] == 0
        and sc_b_remote["eggs"]["sparrowCanvas"] == 1
        and sc_b_remote["fx"]["sparrow"] is None
        and sc_b_remote["warmth"]["count"] == 1 and sc_b_remote["warmth"]["kind"] == "sparrow"
        and sc_b_remote["warmth"]["aria"] == "寒雀留下的羽毛"
        and toast_showing(page_m) is False and toast_showing(page_b) is False,
        lambda: f"seen={a_same_seen} rel={a_same_rel and a_same_rel.get('visitor')} remote={b_remote} "
                f"a={sc_a_same and {k: sc_a_same[k] for k in ('eggs', 'warmth')}} aFx={sc_a_same and sc_a_same['fx']['sparrow']} "
                f"b={sc_b_remote and {k: sc_b_remote[k] for k in ('eggs', 'warmth')}} bFx={sc_b_remote and sc_b_remote['fx']['sparrow']} "
                f"hintsB={hints(page_b)}",
    )
    reset_hints(page_b)
    page_b.locator(".bloom-warmth--sparrow").click()
    b_w_line = wait_hint(page_b, f"{ALPHA_NAME} 放走了寒雀，一根羽毛留在枝头。")
    check(
        "来访者·远端余温轻点（B 降级）：轻点同框出现的余温出带放走人名字的文案「E2E-Alpha 放走了寒雀，一根羽毛留在枝头。」、不弹全局 toast",
        b_w_line and f"{ALPHA_NAME} 放走了寒雀，一根羽毛留在枝头。" in hints(page_b)
        and toast_showing(page_b) is False,
        lambda: f"line={b_w_line} hints={hints(page_b)}",
    )
    close_stage(page_m)
    page_m.evaluate("() => { if (window.__clearFixedNow) window.__clearFixedNow(); }")
    close_stage(page_b)
    clear_ok = clear_scene_time(page_b)
    check(
        "降级场景恢复真实时钟：日期替身清除后 Date.now() 回到真实时间（供逐条时间桶断言）",
        clear_ok is True and page_b.evaluate("() => Math.abs(Date.now() - window.__bloomRealDate.now()) < 5000") is True,
        f"clear={clear_ok}",
    )

    now_ms2 = int(time.time() * 1000)
    bucket_cases = [
        ("刚刚", {"actor": me_id, "kind": "water", "at": now_ms2 - 5000},
         f"{ALPHA_NAME} · 刚刚浇了水"),
        ("5 分钟前", {"actor": me_id, "kind": "water", "at": now_ms2 - 305000},
         f"{ALPHA_NAME} · 5 分钟前浇了水"),
        ("3 小时前", {"actor": BETA_ID, "kind": "fertilizer", "at": now_ms2 - (3 * 3600 + 120) * 1000},
         f"{BETA_NAME} · 3 小时前施了肥"),
        ("昨天", {"actor": BETA_ID, "kind": "water", "at": now_ms2 - 26 * 3600 * 1000},
         f"{BETA_NAME} · 昨天浇了水"),
        ("3 天前", {"actor": me_id, "kind": "fertilizer", "at": now_ms2 - (3 * 86400 + 7200) * 1000},
         f"{ALPHA_NAME} · 3 天前施了肥"),
    ]
    bucket_fail = []
    bucket_seen = []
    for label, ev, exp_care in bucket_cases:
        close_stage(page_b)
        patch_state(care_events=[ev])
        refresh_bloom_settled(page_b)
        open_stage(page_b)
        ok_care = wait_js(page_b, """(t) => {
          const x = document.querySelector('.bloom-care .bloom-care__text');
          return !!x && x.textContent === t;
        }""", arg=exp_care, timeout_ms=5000, desc=f"时间桶 {label}")
        sc_b = page_b.evaluate(SCENE_JS)
        ok_style = bool(
            sc_b and sc_b["care"]["text"] == exp_care and sc_b["care"]["height"] == "16px"
            and sc_b["care"]["dots"] == 0 and sc_b["sig"]["dots"] == 0 and sc_b["colorDots"] == 0
            and sc_b["care"]["tickerChildCount"] == 1
            and sc_b["sig"]["show"] is False and sc_b["sig"]["padding"] == "7px 12px"
            and all(x.strip() == "0s" for x in sc_b["care"]["transDur"].split(","))
        )
        bucket_seen.append((label, sc_b["care"]["text"] if sc_b else None, sc_b["sig"]["show"] if sc_b else None))
        if not (ok_care and ok_style):
            bucket_fail.append((label, ok_care, sc_b and sc_b["care"], sc_b and sc_b["sig"]))
    check(
        "照料时间桶（B 降级，进入花房静态显示最新一条、不轮播、无署名、无圆点）：刚刚（<60s）/ N 分钟前 / N 小时前 / 昨天 / N 天前；浇水「浇了水」、施肥「施了肥」；每例重开花房取进入快照，ticker 无过渡（0s）、行高 16px、浮条内边距 7px 12px",
        not bucket_fail and len(bucket_seen) == 5,
        lambda: f"fail={bucket_fail} seen={bucket_seen}",
    )

    close_stage(page_b)
    now_ms3 = int(time.time() * 1000)
    patch_state(care_events=[
        {"actor": BETA_ID, "kind": "fertilizer", "at": now_ms3 - 3 * 3600 * 1000},
        {"actor": me_id, "kind": "water", "at": now_ms3 - 5000},
    ])
    refresh_bloom_settled(page_b)
    open_stage(page_b)
    wait_js(page_b, """(t) => {
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!x && x.textContent === t;
    }""", arg=f"{ALPHA_NAME} · 刚刚浇了水", timeout_ms=5000, desc="降级无轮播前置")
    page_b.evaluate("""() => {
      window.__careSwitchingSeen = false;
      const c = document.querySelector('.bloom-care');
      if (!c) return;
      if (window.__careDegObs) window.__careDegObs.disconnect();
      window.__careDegObs = new MutationObserver(() => {
        if (c.classList.contains('is-switching')) window.__careSwitchingSeen = true;
      });
      window.__careDegObs.observe(c, { attributes: true, attributeFilter: ['class'] });
    }""")
    page_b.wait_for_timeout(4600)
    sc_b_static = page_b.evaluate(SCENE_JS)
    sw_seen = page_b.evaluate("() => !!window.__careSwitchingSeen")
    check(
        "降级通道无轮播（静态首条）：进入花房有 2 条事件也只静止展示最新一条「E2E-Alpha · 刚刚浇了水」——等待 >4.2s 仍不动、无 is-switching、ticker 无过渡；进入不带署名；无圆点且浮条内边距 7px 12px",
        sc_b_static["care"]["text"] == f"{ALPHA_NAME} · 刚刚浇了水"
        and sc_b_static["care"]["height"] == "16px"
        and not sw_seen and not sc_b_static["care"]["switching"]
        and all(x.strip() == "0s" for x in sc_b_static["care"]["transDur"].split(","))
        and sc_b_static["sig"]["show"] is False
        and sc_b_static["care"]["dots"] == 0 and sc_b_static["sig"]["dots"] == 0
        and sc_b_static["colorDots"] == 0 and sc_b_static["sig"]["padding"] == "7px 12px",
        lambda: f"care={sc_b_static and sc_b_static['care']} sw={sw_seen} sig={sc_b_static and sc_b_static['sig']}",
    )

    rpc_before = rpc_count(page_b, "bloom_feed")
    page_b.locator('.bloom-stage__resbtn[data-res="water"]').click()
    bw_ok = wait_rpc(page_b, "bloom_feed", rpc_before)
    bw_sig_ok = wait_js(page_b, """(a) => {
      const s = document.querySelector('.bloom-sig');
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!s && s.classList.contains('is-show')
        && (document.querySelector('[data-role="sigText"]') || {}).textContent === a.sig
        && !!x && x.textContent === a.care
        && s.querySelectorAll('.bloom-sig__dot').length === 0
        && document.querySelectorAll('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length === 0;
    }""", arg={"sig": f"{BETA_NAME} 给花喂了 1 滴水", "care": f"{ALPHA_NAME} · 刚刚浇了水"}, timeout_ms=6000, desc="B 降级喂水只出署名、照料行保持进入快照")
    sc_b_water = page_b.evaluate(SCENE_JS)
    rpc_before = rpc_count(page_b, "bloom_feed")
    page_b.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    bf_ok = wait_rpc(page_b, "bloom_feed", rpc_before)
    bf_sig_ok = wait_js(page_b, """(a) => {
      const s = document.querySelector('.bloom-sig');
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!s && s.classList.contains('is-show')
        && (document.querySelector('[data-role="sigText"]') || {}).textContent === a.sig
        && !!x && x.textContent === a.care
        && s.querySelectorAll('.bloom-sig__dot').length === 0
        && document.querySelectorAll('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length === 0;
    }""", arg={"sig": f"{BETA_NAME} 给花施了 1 份花肥", "care": f"{ALPHA_NAME} · 刚刚浇了水"}, timeout_ms=6000, desc="B 降级施肥只出署名、照料行保持进入快照")
    sc_b_fert = page_b.evaluate(SCENE_JS)
    snap_b_after = bloom_snapshot(page_b)
    check(
        "降级通道真实喂水/施肥（B）：RPC 成功、快照 careEvents 追加本人两条（water + fertilizer）；不触发/不更新照料行（仍静态停在进入快照「E2E-Alpha · 刚刚浇了水」），只依次显示署名浮条「E2E-Beta 给花喂了 1 滴水」「E2E-Beta 给花施了 1 份花肥」（无圆点、内边距 7px 12px）；署名静态 opacity 1、animation none；ticker 无过渡（0s）",
        bw_ok and bf_ok and bw_sig_ok and bf_sig_ok
        and sc_b_water["sig"]["show"] is True and sc_b_water["sig"]["text"] == f"{BETA_NAME} 给花喂了 1 滴水"
        and sc_b_water["sig"]["opacity"] == "1" and sc_b_water["sig"]["anim"] == "none"
        and sc_b_water["sig"]["padding"] == "7px 12px"
        and sc_b_water["sig"]["dots"] == 0 and sc_b_water["colorDots"] == 0
        and sc_b_water["care"]["text"] == f"{ALPHA_NAME} · 刚刚浇了水"
        and sc_b_fert["sig"]["show"] is True and sc_b_fert["sig"]["text"] == f"{BETA_NAME} 给花施了 1 份花肥"
        and sc_b_fert["sig"]["opacity"] == "1" and sc_b_fert["sig"]["anim"] == "none"
        and sc_b_fert["sig"]["padding"] == "7px 12px"
        and sc_b_fert["sig"]["dots"] == 0 and sc_b_fert["colorDots"] == 0
        and sc_b_fert["care"]["text"] == f"{ALPHA_NAME} · 刚刚浇了水"
        and all(x.strip() == "0s" for x in sc_b_water["care"]["transDur"].split(","))
        and all(x.strip() == "0s" for x in sc_b_fert["care"]["transDur"].split(","))
        and len(snap_b_after["state"]["careEvents"]) == 4
        and snap_b_after["state"]["careEvents"][-2]["actor"] == BETA_ID
        and snap_b_after["state"]["careEvents"][-2]["kind"] == "water"
        and snap_b_after["state"]["careEvents"][-1]["actor"] == BETA_ID
        and snap_b_after["state"]["careEvents"][-1]["kind"] == "fertilizer",
        lambda: f"bw={bw_ok}/{bw_sig_ok} bf={bf_ok}/{bf_sig_ok} water={sc_b_water and (sc_b_water['sig'], sc_b_water['care'])} "
                f"fert={sc_b_fert and (sc_b_fert['sig'], sc_b_fert['care'])} events={snap_b_after and snap_b_after.get('state', {}).get('careEvents')}",
    )

    now_ms4 = int(time.time() * 1000)
    patch_state(nutrients=30, fed=True, care_events=[{"actor": me_id, "kind": "water", "at": now_ms4 - 5000}])
    refresh_bloom(page_b)
    wait_stage_js(page_b, "(s) => s.phase === 'planted' && s.g === '1.000' && s.archiveActionVisible === true", desc="B 降级满 30 主按钮就绪")
    rpc_before = rpc_count(page_b, "bloom_archive")
    page_b.locator('[data-role="archiveAction"]').click()
    arch_ok = wait_rpc(page_b, "bloom_archive", rpc_before)
    wait_stage_js(page_b, "(s) => s.phase === 'seedbag' && s.seedbagVisible === true", desc="B 入谱进入种子袋")
    sc_b_arch = page_b.evaluate(SCENE_JS)
    arch_snap = wait_state_snap(page_b, lambda s: s["state"]["phase"] == "seedbag" and s["state"]["careEvents"] == [], "入谱后快照 careEvents 清空")
    row_after_arch = get_state_row()
    check(
        "入谱清空照料（B 降级）：满 30 点「收进花谱」→ phase=seedbag、快照与库 care_events=[]；舞台照料行清空（无 ticker、高度 16px）且署名不显示、无圆点",
        arch_ok and arch_snap is not False and row_after_arch["care_events"] == []
        and sc_b_arch["care"]["text"] == "" and sc_b_arch["care"]["height"] == "16px"
        and sc_b_arch["care"]["childCount"] == 0 and sc_b_arch["colorDots"] == 0
        and sc_b_arch["sig"]["show"] is False,
        lambda: f"arch={arch_ok} snap={arch_snap and arch_snap.get('state')} row={row_after_arch and row_after_arch.get('care_events')} "
                f"care={sc_b_arch and sc_b_arch['care']} sig={sc_b_arch and sc_b_arch['sig']}",
    )
    close_stage(page_b)

    # ---------- 15.5 花礼（送花 / 收花 / 顶栏双形态 / 归心弧线 / 双端 Realtime） ----------
    rpc_page(page_m, "bloomTestReset")
    visitor_test_set(page_m, None)
    page_m.evaluate("() => { try { localStorage.removeItem('youai_bloom_hints_v1'); } catch (_e) {} }")
    page_b.evaluate("() => { try { localStorage.removeItem('youai_bloom_hints_v1'); } catch (_e) {} }")
    seed_book_rows(["rose", "tulip"], True)
    seed_book_rows(["peony"], False)
    set_planted("rose", 10, 0, False, water=10, fertilizer=10)
    refresh_bloom(page_m)
    refresh_bloom(page_b)
    page_m.wait_for_timeout(120)
    snap_g0_m = bloom_snapshot(page_m)
    snap_g0_b = bloom_snapshot(page_b)
    gift_rows0 = rest("GET", "bloom_gifts?select=id")
    state_row0 = get_state_row()
    check(
        "花礼前置：测试重置清空 care_events 与 bloom_gifts（库表空、快照 gift 空结构）；花谱预置 rose/tulip 已盛开 + peony 待盛开；双方快照同步",
        state_row0["care_events"] == []
        and (gift_rows0 == [] or gift_rows0 is None)
        and snap_g0_m["state"]["careEvents"] == []
        and snap_g0_m["gift"] == {"incoming": None, "outgoingUnopened": False, "sentToday": False, "received": []}
        and snap_g0_b["gift"] == {"incoming": None, "outgoingUnopened": False, "sentToday": False, "received": []}
        and {r["species"]: r["status"] for r in snap_g0_m["book"]} == {"rose": "bloomed", "tulip": "bloomed", "peony": "waiting"},
        lambda: f"row={state_row0 and state_row0.get('care_events')} gifts={gift_rows0} gm={snap_g0_m and snap_g0_m.get('gift')} "
                f"gb={snap_g0_b and snap_g0_b.get('gift')} book={snap_g0_m and snap_g0_m.get('book')}",
    )

    today_key, yesterday_key, day2_key = shanghai_day_keys()
    today_dot = local_today(page_b)
    yday_rows = rest("POST", "bloom_gifts", {
        "sender_id": me_id, "recipient_id": BETA_ID, "species": "tulip", "day_key": yesterday_key,
    }, prefer="return=representation")
    gift_yday = yday_rows[0] if yday_rows else None
    refresh_bloom(page_m)
    refresh_bloom(page_b)
    snap_m1 = bloom_snapshot(page_m)
    snap_b1 = bloom_snapshot(page_b)
    bell_b1 = page_b.evaluate(BELL_JS)
    check(
        "花礼状态（跨日未拆）：预置昨日 A→B 郁金香未拆 → A 快照 sentToday=false/outgoingUnopened=true；B 快照 incoming=郁金香(sender=A)、received=[]；B 顶栏心意图标切小花信封（data-kind=flower、aria=收到E2E-Alpha送的一朵郁金香、桃心隐藏/五瓣小花显示）",
        gift_yday is not None and gift_yday["accepted_at"] is None
        and snap_m1["gift"]["sentToday"] is False and snap_m1["gift"]["outgoingUnopened"] is True
        and snap_m1["gift"]["incoming"] is None
        and snap_b1["gift"]["incoming"] and snap_b1["gift"]["incoming"]["id"] == gift_yday["id"]
        and snap_b1["gift"]["incoming"]["species"] == "tulip"
        and snap_b1["gift"]["incoming"]["senderId"] == me_id
        and snap_b1["gift"]["received"] == []
        and bell_b1["hidden"] is False and bell_b1["kind"] == "flower"
        and bell_b1["aria"] == f"收到{ALPHA_NAME}送的一朵郁金香"
        and bell_b1["title"] == f"收到{ALPHA_NAME}送的郁金香"
        and bell_b1["glow"] is True
        and bell_b1["hasHeartShape"] and bell_b1["hasFlowerShape"]
        and bell_b1["heartDisplay"] == "none" and bell_b1["flowerDisplay"] != "none",
        lambda: f"gift={gift_yday} gm={snap_m1 and snap_m1.get('gift')} gb={snap_b1 and snap_b1.get('gift')} bell={bell_b1}",
    )

    topics_b = channel_topics(page_b)
    check(
        "花礼 Realtime 独立频道：B 端已订阅 realtime:bloom-gift-changes 与 realtime:bloom-changes（独立频道、快照含 gift 后才建立）",
        topics_b is not None and "realtime:bloom-gift-changes" in topics_b and "realtime:bloom-changes" in topics_b,
        str(topics_b),
    )

    reset_hints(page_b)
    page_b.locator("#noteBell").click()
    wait_js(page_b, """() => {
      const g = document.querySelector('.bloom-gift');
      return !!g && !g.hidden && g.classList.contains('bloom-gift--show');
    }""", timeout_ms=3000, desc="B 点击心意图标打开收花卡")
    rv1 = page_b.evaluate(GIFT_REVEAL_JS)
    check(
        "收花卡（B 降级）：点击心意图标直接开收花卡；蝴蝶结 +「E2E-Alpha 送你一朵」+ 大号盛开图 + 郁金香 + 花语「温柔且热烈」+ 日期「YYYY.MM.DD · 来自 E2E-Alpha 的心意」+ 按钮「收 下」「也送 ta 一朵」；dialog、不溢出；无 bloom-motion、过渡 none、卡片无位移",
        rv1 is not None and rv1["show"] is True and rv1["hidden"] is False and rv1["motion"] is False
        and rv1["aria"] == "收到一朵花" and rv1["bowExists"] is True and rv1["artSvgCount"] == 1
        and rv1["eyebrowName"] == ALPHA_NAME and rv1["eyebrow"].strip() == f"{ALPHA_NAME} 送你一朵"
        and rv1["name"] == "郁金香" and rv1["lang"] == "花语 · 温柔且热烈"
        and rv1["date"] == f"{today_dot} · 来自 {ALPHA_NAME} 的心意"
        and rv1["acceptText"] == "收 下" and rv1["againText"] == "也送 ta 一朵"
        and rv1["transitionDur"] == "0s" and rv1["cardTransform"] == "none" and rv1["within"] is True,
        str(rv1),
    )

    hf_b_before = page_b.evaluate("() => (window.__bloomHeartFlight && window.__bloomHeartFlight.reducedSkips) || 0")
    rpc_before = rpc_count(page_b, "bloom_accept_gift")
    page_b.locator('[data-act="gift-again"]').click()
    try:
        hh = page_b.wait_for_function("""() => {
          const h = document.getElementById('anniHeart');
          if (!h || !h.classList.contains('topbar__heart--receive') || !h.classList.contains('heart-flat')) return null;
          const cs = getComputedStyle(h);
          const d = window.__bloomHeartFlight || null;
          return {
            cls: [...h.classList], receive: true, flat: true,
            anim: cs.animationName, dur: cs.animationDuration,
            flyers: document.querySelectorAll('.bloom-flyer, .bloom-fly-petal, .bloom-heart-petal').length,
            canvases: document.querySelectorAll('.bloom-heart-canvas').length,
            debug: d ? {
              layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
              kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
              arrived: d.arrived || 0, reducedSkips: d.reducedSkips || 0,
            } : null,
          };
        }""", timeout=6000, polling=25)
        heart_flat1 = hh.json_value()
        hh.dispose()
    except PlaywrightTimeoutError:
        heart_flat1 = None
        print("    [等待超时] 也送 ta 一朵：降级收花桃心 heart-flat", flush=True)
    wait_rpc(page_b, "bloom_accept_gift", rpc_before)
    wait_js(page_b, """() => {
      const s = document.querySelector('.bloom-sheet');
      return !!s && !s.hidden && s.classList.contains('bloom-sheet--show');
    }""", timeout_ms=3000, desc="也送 ta 一朵：收下后打开送花面板")
    sh_b1 = page_b.evaluate(GIFT_SHEET_JS)
    g_row_yday = rest("GET", f"bloom_gifts?select=id,accepted_at&id=eq.{gift_yday['id']}")
    snap_b2 = bloom_snapshot(page_b)
    check(
        "收花卡「也送 ta 一朵」= 先收下（bloom_accept_gift 写 accepted_at）再打开送花面板并预填该花（郁金香）：标题送 ta 一朵 / 花语 / 额度「今天还可送 1 朵」/ 无拦截提示 / 送出可用；降级不创建 Canvas 覆盖层（.bloom-heart-canvas=0）也不飞心（无 DOM 飞心），桃心以 heart-flat 静态接收（animation none），调试快照 reducedSkips+1 / lastKind=flower / layer=false / arrived=0",
        heart_flat1 is not None and heart_flat1["flat"] and heart_flat1["receive"]
        and heart_flat1["anim"] == "none" and heart_flat1["flyers"] == 0
        and heart_flat1["canvases"] == 0
        and heart_flat1["debug"] is not None
        and heart_flat1["debug"]["layer"] is False and heart_flat1["debug"]["active"] is False
        and heart_flat1["debug"]["flights"] == 0 and heart_flat1["debug"]["sparks"] == 0
        and heart_flat1["debug"]["kinds"] == [] and heart_flat1["debug"]["lastKind"] == "flower"
        and heart_flat1["debug"]["lastBurst"] == 0 and heart_flat1["debug"]["arrived"] == 0
        and heart_flat1["debug"]["reducedSkips"] == hf_b_before + 1
        and g_row_yday and g_row_yday[0]["accepted_at"] is not None
        and snap_b2["gift"]["incoming"] is None
        and any(r["species"] == "tulip" and r["senderId"] == me_id for r in snap_b2["gift"]["received"])
        and sh_b1 is not None and sh_b1["show"] and sh_b1["hidden"] is False and sh_b1["motion"] is False
        and sh_b1["title"] == "送 ta 一朵" and sh_b1["name"] == "郁金香" and sh_b1["lang"] == "花语 · 温柔且热烈"
        and sh_b1["quota"] == "今天还可送 1 朵" and sh_b1["noticeHidden"] is True
        and sh_b1["sendDisabled"] is False and sh_b1["cancelText"] == "再想想" and sh_b1["sendText"] == "送出去"
        and sh_b1["transitionDur"] == "0s" and sh_b1["cardTransform"] == "none" and sh_b1["within"] is True
        and toast_showing(page_b) is False and hints(page_b) == [],
        lambda: f"heart={heart_flat1} row={g_row_yday} gb={snap_b2 and snap_b2.get('gift')} sheet={sh_b1} hints={hints(page_b)}",
    )
    page_b.locator('[data-act="sheet-cancel"]').click()
    wait_js(page_b, "() => { const s = document.querySelector('.bloom-sheet'); return !!s && s.hidden; }", timeout_ms=2000, desc="B 送花面板取消关闭")
    bell_b2 = page_b.evaluate(BELL_JS)
    check(
        "收下后顶栏心意图标隐藏并回到 note 形态（无未拆花礼/无未读心里话）",
        bell_b2["hidden"] is True and bell_b2["kind"] == "note",
        str(bell_b2),
    )

    open_stage(page_b)
    open_book(page_b)
    book_b1 = book_snap(page_b)
    cards_b1 = {c["species"]: c for c in book_b1["cards"]}
    chip_tulip = page_b.evaluate("""() => {
      const c = document.querySelector('.bloom-book__card[data-species="tulip"]');
      const chip = c ? c.querySelector('.bloom-book__gifted') : null;
      return chip ? { text: chip.textContent, parent: chip.parentElement ? chip.parentElement.className : '' } : null;
    }""")
    rose_chip_b = page_b.evaluate("() => !!document.querySelector('.bloom-book__card[data-species=\"rose\"] .bloom-book__gifted')")
    check(
        "收下后花谱卡「X 送的」小标（B 降级）：郁金香卡在花名旁显示 .bloom-book__gifted「E2E-Alpha 送的」，玫瑰卡无此小标",
        book_b1["open"] is True and cards_b1.get("tulip", {}).get("bloomed") is True
        and chip_tulip is not None and chip_tulip["text"] == f"{ALPHA_NAME} 送的"
        and "bloom-book__name" in chip_tulip["parent"] and rose_chip_b is False,
        lambda: f"chip={chip_tulip} roseChip={rose_chip_b} cards={list(cards_b1.keys())}",
    )
    close_book(page_b)
    close_stage(page_b)

    # A：赏花「送一朵花」→ 面板文案 / Escape / 送出 / 飞心
    open_stage(page_m)
    open_book(page_m)
    open_showcase(page_m, "rose")
    v_m1 = view_snap(page_m)
    send_btn_m = page_m.evaluate("""() => {
      const a = document.querySelector('[data-role="viewActions"]');
      const b = document.querySelector('[data-act="open-send"]');
      return a ? {
        hidden: a.hidden, hasBtn: !!b, text: b ? b.innerText.trim() : '',
        rect: b ? (() => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, l: r.left, r: r.right }; })() : null,
      } : null;
    }""")
    page_m.locator('[data-act="open-send"]').click()
    wait_js(page_m, """() => {
      const s = document.querySelector('.bloom-sheet');
      return !!s && !s.hidden && s.classList.contains('bloom-sheet--show');
    }""", timeout_ms=3000, desc="A 送花面板打开")
    sheet_settle = wait_js(page_m, """() => {
      const s = document.querySelector('.bloom-sheet');
      const c = s && s.querySelector('.bloom-sheet__card');
      if (!s || s.hidden || !s.classList.contains('bloom-sheet--show') || !c) return false;
      const tf = getComputedStyle(c).transform;
      return tf === 'none' || tf === 'matrix(1, 0, 0, 1, 0, 0)';
    }""", timeout_ms=2000, desc="A 送花面板卡片入场过渡到位")
    sh_m1 = page_m.evaluate(GIFT_SHEET_JS)
    page_m.keyboard.press("Escape")
    esc_ok = wait_js(page_m, """() => {
      const s = document.querySelector('.bloom-sheet');
      const stage = document.querySelector('.bloom-stage');
      const view = document.querySelector('.bloom-view');
      const book = document.querySelector('.bloom-book');
      return !!s && s.hidden && !!stage && !!view && !view.hidden && !!book
        && !book.hidden && book.classList.contains('bloom-book--show');
    }""", timeout_ms=2000, desc="Escape 只关送花面板")
    check(
        "送花面板（A 动效）：赏花弹层「送一朵花」打开面板——标题/花图/花名/花语/额度「今天还可送 1 朵」/无拦截提示/「再想想」「送出去」可用/带 bloom-motion 白名单过渡（面板 0.2s、卡片 0.28s）；Escape 只关面板，花房/花谱/赏花仍开着",
        v_m1.get("shown") is True and send_btn_m is not None and send_btn_m["hidden"] is False
        and send_btn_m["hasBtn"] is True and send_btn_m["text"] == "送一朵花"
        and send_btn_m["rect"] is not None and send_btn_m["rect"]["w"] > 0
        and sh_m1 is not None and sh_m1["show"] and sh_m1["hidden"] is False and sh_m1["motion"] is True
        and sh_m1["title"] == "送 ta 一朵" and sh_m1["name"] == "玫瑰" and sh_m1["lang"] == "花语 · 偏爱 · 爱"
        and sh_m1["quota"] == "今天还可送 1 朵" and sh_m1["noticeHidden"] is True
        and sh_m1["sendDisabled"] is False and sh_m1["cancelText"] == "再想想" and sh_m1["sendText"] == "送出去"
        and sh_m1["artSvgCount"] == 1 and sh_m1["within"] is True
        and sh_m1["transitionDur"] == "0.2s" and sh_m1["cardTransitionDur"] == "0.28s"
        and esc_ok,
        lambda: f"view={v_m1 and v_m1.get('shown')} btn={send_btn_m} sheet={sh_m1} settle={sheet_settle} esc={esc_ok}",
    )

    page_m.locator('[data-act="open-send"]').click()
    wait_js(page_m, """() => {
      const s = document.querySelector('.bloom-sheet');
      return !!s && !s.hidden && s.classList.contains('bloom-sheet--show');
    }""", timeout_ms=3000, desc="A 重新打开送花面板")
    reset_hints(page_m)
    hf_arrived0 = page_m.evaluate("() => (window.__bloomHeartFlight && window.__bloomHeartFlight.arrived) || 0")
    rpc_before = rpc_count(page_m, "bloom_send_gift")
    page_m.locator('[data-role="sheetSend"]').click()
    send_ok = wait_rpc(page_m, "bloom_send_gift", rpc_before, timeout_ms=8000)
    flyer_ready = wait_js(page_m, """() => {
      const h = window.__bloomHeartFlight || null;
      const cv = document.querySelector('.bloom-heart-canvas');
      if (!cv || !h || !h.layer || h.active !== true) return false;
      if (!Array.isArray(h.kinds) || h.kinds.indexOf('flower') < 0 || h.flights < 1 || h.lastKind !== 'flower') return false;
      try {
        const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        let a = 0;
        for (let i = 3; i < px.length; i += 4) if (px[i] > 8) a += 1;
        return a > 20;
      } catch (_e) { return false; }
    }""", timeout_ms=3000, desc="送花归心弧线起飞（Canvas 覆盖层 + flower 飞行中且已绘制）", polling=20)
    flyer_m = page_m.evaluate(FLYER_JS)
    try:
        ah = page_m.wait_for_function("""(prev) => {
          const h = document.getElementById('anniHeart');
          const d = window.__bloomHeartFlight || null;
          if (!h || !h.classList.contains('topbar__heart--receive') || !h.classList.contains('heart-motion')) return null;
          if (!d || !(d.arrived > prev)) return null;
          const canvas = document.querySelector('.bloom-heart-canvas');
          if (!canvas) return null;
          let painted = 0;
          try {
            const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
            for (let i = 3; i < px.length; i += 4) if (px[i] > 8) painted += 1;
          } catch (_e) { painted = 0; }
          if (painted <= 5) return null;
          const cs = getComputedStyle(h);
          return {
            heart: { cls: [...h.classList], receive: true, motion: true, anim: cs.animationName, dur: cs.animationDuration },
            debug: {
              layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
              kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
              arrived: d.arrived || 0, reducedSkips: d.reducedSkips || 0,
              lastStart: d.lastStart || null, lastEnd: d.lastEnd || null, lastArc: d.lastArc || null,
            },
            sparksPainted: painted,
            canvasCount: document.querySelectorAll('.bloom-heart-canvas').length,
            flyers: document.querySelectorAll('.bloom-flyer, .bloom-fly-petal, .bloom-heart-petal').length,
            stageCount: document.querySelectorAll('.bloom-stage').length,
            stageOpen: document.querySelectorAll('.bloom-stage--show').length,
            sheetHidden: (() => { const s = document.querySelector('.bloom-sheet'); return !s || s.hidden; })(),
          };
        }""", arg=hf_arrived0, timeout=4500, polling=20)
        arrival_m = ah.json_value()
        ah.dispose()
    except PlaywrightTimeoutError:
        arrival_m = None
        print("    [等待超时] 送花到达桃心（5 瓣 Canvas 散开 + heart-motion）", flush=True)
    hf_drained_ok = wait_js(page_m, """() => {
      const d = window.__bloomHeartFlight || null;
      return !!d && d.active === false && d.flights === 0 && d.sparks === 0;
    }""", timeout_ms=2500, desc="送花散瓣 0.76s 结束后 Canvas 停表清空")
    hf_cv_end = canvas_sig(page_m, ".bloom-heart-canvas")
    today_rows = rest("GET", f"bloom_gifts?select=id,sender_id,recipient_id,species,day_key,accepted_at&sender_id=eq.{me_id}&day_key=eq.{today_key}")
    gift_today = today_rows[0] if today_rows else None
    snap_m2 = bloom_snapshot(page_m)
    rose_after = next((r for r in snap_m2["book"] if r["species"] == "rose"), None)
    flyer_debug = (flyer_m or {}).get("debug") or {}
    flyer_canvas = (flyer_m or {}).get("canvas") or {}
    flyer_arc = flyer_debug.get("lastArc") or {}
    flyer_p0 = flyer_arc.get("p0") or {}
    flyer_c1 = flyer_arc.get("c1") or {}
    flyer_p3 = flyer_arc.get("p3") or {}
    flyer_cross = None
    if flyer_p0 and flyer_c1 and flyer_p3:
        fx_ = flyer_c1.get("x", 0) - flyer_p0.get("x", 0)
        fy_ = flyer_c1.get("y", 0) - flyer_p0.get("y", 0)
        ex_ = flyer_p3.get("x", 0) - flyer_p0.get("x", 0)
        ey_ = flyer_p3.get("y", 0) - flyer_p0.get("y", 0)
        flyer_cross = fx_ * ey_ - fy_ * ex_
    check(
        "送花成功（A 动效）：今日落库 1 条 A→B 玫瑰未拆（day_key=Asia/Shanghai 今天）；花谱玫瑰不消耗；A 快照 sentToday=true/outgoingUnopened=true；自动关闭花房回首页/面板关闭/无 toast 无轻提示；归心弧线走 body 级 Canvas 覆盖层 .bloom-heart-canvas（fixed 全视口 inset 0 / z13305 / pointer-events none / aria-hidden，1 张，像素=视口×DPR，飞行中已绘制 painted>20）：0.95s 三次贝塞尔弧线（debug layer/active/flights≥1/kinds 含 flower/lastKind=flower；lastArc 不共线 p0=lastStart、p3=lastEnd、控制点偏移）+ 2 片 Canvas 尾迹，无任何 DOM 飞心/尾迹/散瓣；到达桃心 topbar__heart--receive + heart-motion（heart-receive 0.6s）+ 调试 arrived+1 / lastBurst=5 / sparks=5，Canvas 5 瓣散开（sparksPainted>5），散瓣 0.76s 结束后停表清屏（active=false、像素 a=0）；舞台/面板关闭",
        send_ok and gift_today is not None and gift_today["species"] == "rose"
        and gift_today["recipient_id"] == BETA_ID and gift_today["accepted_at"] is None
        and gift_today["day_key"] == today_key
        and snap_m2["gift"]["sentToday"] is True and snap_m2["gift"]["outgoingUnopened"] is True
        and rose_after is not None and rose_after["status"] == "bloomed" and rose_after["bloomCount"] == 1
        and flyer_ready and flyer_m is not None and arrival_m is not None
        and flyer_debug.get("layer") is True and flyer_debug.get("active") is True
        and flyer_debug.get("flights", 0) >= 1
        and "flower" in (flyer_debug.get("kinds") or [])
        and flyer_debug.get("lastKind") == "flower"
        and flyer_debug.get("lastStart") is not None and flyer_debug.get("lastEnd") is not None
        and flyer_debug.get("lastStart") != flyer_debug.get("lastEnd")
        and flyer_arc != {} and flyer_p0 == flyer_debug.get("lastStart")
        and flyer_p3 == flyer_debug.get("lastEnd")
        and flyer_c1 != flyer_p0
        and flyer_cross is not None and abs(flyer_cross) > 1
        and flyer_canvas.get("parentIsBody") is True
        and "bloom-heart-canvas" in (flyer_canvas.get("cls") or [])
        and flyer_canvas.get("pos") == "fixed" and flyer_canvas.get("z") == "13305"
        and flyer_canvas.get("pe") == "none" and flyer_canvas.get("display") == "block"
        and flyer_canvas.get("inset") == "0px/0px/0px/0px"
        and flyer_canvas.get("aria") == "true"
        and abs(flyer_canvas.get("cssW", 0) - flyer_canvas.get("vw", 0)) <= 1
        and abs(flyer_canvas.get("cssH", 0) - flyer_canvas.get("vh", 0)) <= 1
        and abs(flyer_canvas.get("w", 0) - round(flyer_canvas.get("vw", 0) * flyer_canvas.get("dpr", 1))) <= 1
        and abs(flyer_canvas.get("h", 0) - round(flyer_canvas.get("vh", 0) * flyer_canvas.get("dpr", 1))) <= 1
        and flyer_m.get("painted", 0) > 20
        and flyer_m.get("flyers") == 0 and flyer_m.get("petals") == 0 and flyer_m.get("heartPetals") == 0
        and flyer_m.get("heartCanvasCount") == 1
        and arrival_m["heart"]["cls"] and "topbar__heart--receive" in arrival_m["heart"]["cls"]
        and "heart-motion" in arrival_m["heart"]["cls"]
        and arrival_m["heart"]["anim"] == "heart-receive" and arrival_m["heart"]["dur"] == "0.6s"
        and arrival_m["debug"]["arrived"] == hf_arrived0 + 1
        and arrival_m["debug"]["lastBurst"] == 5 and arrival_m["debug"]["sparks"] == 5
        and arrival_m["debug"]["lastKind"] == "flower"
        and arrival_m["debug"]["flights"] == 0 and arrival_m["debug"]["active"] is True
        and arrival_m["sparksPainted"] > 5
        and arrival_m["canvasCount"] == 1 and arrival_m["flyers"] == 0
        and arrival_m["stageCount"] == 0 and arrival_m["stageOpen"] == 0 and arrival_m["sheetHidden"] is True
        and hf_drained_ok and hf_cv_end is not None and hf_cv_end["a"] == 0
        and toast_showing(page_m) is False and hints(page_m) == [],
        lambda: f"send={send_ok} today={today_rows} gift={snap_m2 and snap_m2.get('gift')} rose={rose_after} "
                f"flyer={flyer_m} cross={flyer_cross} arrival={arrival_m} drained={hf_drained_ok} end={hf_cv_end} "
                f"hints={hints(page_m)} toast={toast_showing(page_m)}",
    )

    open_stage(page_m)
    open_book(page_m)
    open_showcase(page_m, "rose")
    page_m.locator('[data-act="open-send"]').click()
    wait_js(page_m, """() => {
      const s = document.querySelector('.bloom-sheet');
      return !!s && !s.hidden && s.classList.contains('bloom-sheet--show');
    }""", timeout_ms=3000, desc="A 再开送花面板（今日已送拦截）")
    sh_m2 = page_m.evaluate(GIFT_SHEET_JS)
    check(
        "送花拦截（今日已送）：再次打开面板显示「E2E-Alpha今天已经送过一朵啦，明天再来」、额度「现在送不了」、送出去按钮置灰",
        sh_m2 is not None and sh_m2["noticeHidden"] is False
        and sh_m2["notice"] == f"{ALPHA_NAME}今天已经送过一朵啦，明天再来"
        and sh_m2["quota"] == "现在送不了" and sh_m2["sendDisabled"] is True,
        str(sh_m2),
    )
    page_m.locator('[data-act="sheet-cancel"]').click()
    wait_js(page_m, "() => { const s = document.querySelector('.bloom-sheet'); return !!s && s.hidden; }", timeout_ms=2000, desc="A 拦截面板关闭")
    close_showcase(page_m)
    close_book(page_m)
    close_stage(page_m)

    r_daily = rpc_page(page_m, "bloomSendGift", "rose", BETA_ID)
    r_species = rpc_page(page_m, "bloomSendGift", "no_such_flower", BETA_ID)
    r_notbloom = rpc_page(page_m, "bloomSendGift", "peony", BETA_ID)
    r_self = rpc_page(page_m, "bloomSendGift", "rose", me_id)
    r_accept_notmine = rpc_page(page_m, "bloomAcceptGift", gift_today["id"]) if gift_today else None
    check(
        "花礼 RPC 规则校验：今日已送→daily_limit；不存在花种→invalid_species；未盛开（牡丹）→not_bloomed；不能送自己→invalid_recipient；非接收者收花→not_found（均 ok=false 不落行）",
        r_daily and r_daily.get("ok") is False and r_daily.get("reason") == "daily_limit"
        and r_species and r_species.get("ok") is False and r_species.get("reason") == "invalid_species"
        and r_notbloom and r_notbloom.get("ok") is False and r_notbloom.get("reason") == "not_bloomed"
        and r_self and r_self.get("ok") is False and r_self.get("reason") == "invalid_recipient"
        and r_accept_notmine and r_accept_notmine.get("ok") is False and r_accept_notmine.get("reason") == "not_found",
        lambda: f"daily={r_daily and (r_daily.get('ok'), r_daily.get('reason'))} "
                f"species={r_species and r_species.get('reason')} notbloom={r_notbloom and r_notbloom.get('reason')} "
                f"self={r_self and r_self.get('reason')} accept={r_accept_notmine and r_accept_notmine.get('reason')}",
    )

    # B：经 Realtime 收到今日玫瑰花礼（不手动刷新）→ 收下 → 花谱小标
    reset_hints(page_b)
    rt_bell_ok = wait_js(page_b, """(a) => {
      const bell = document.getElementById('noteBell');
      return !!bell && !bell.hidden && bell.dataset.kind === 'flower'
        && bell.getAttribute('aria-label') === a.aria;
    }""", arg={"aria": f"收到{ALPHA_NAME}送的一朵玫瑰"}, timeout_ms=9000, desc="B 端 Realtime 收到花礼 → 小花信封")
    bell_b3 = page_b.evaluate(BELL_JS)
    page_b.locator("#noteBell").click()
    wait_js(page_b, """() => {
      const g = document.querySelector('.bloom-gift');
      return !!g && !g.hidden && g.classList.contains('bloom-gift--show');
    }""", timeout_ms=3000, desc="B 打开玫瑰收花卡")
    rv2 = page_b.evaluate(GIFT_REVEAL_JS)
    check(
        "跨端 Realtime 花礼（独立频道 bloom-gift-changes）：B 不刷新自动变小花信封（aria=收到E2E-Alpha送的一朵玫瑰）；点开收花卡为玫瑰（发送者/花名/花语/日期+心意/按钮）；降级无 bloom-motion、过渡 none、卡片无位移",
        rt_bell_ok and bell_b3["kind"] == "flower"
        and bell_b3["heartDisplay"] == "none" and bell_b3["flowerDisplay"] != "none"
        and rv2 is not None and rv2["show"] and rv2["motion"] is False
        and rv2["name"] == "玫瑰" and rv2["lang"] == "花语 · 偏爱 · 爱"
        and rv2["eyebrowName"] == ALPHA_NAME
        and rv2["date"] == f"{today_dot} · 来自 {ALPHA_NAME} 的心意"
        and rv2["acceptText"] == "收 下" and rv2["againText"] == "也送 ta 一朵"
        and rv2["transitionDur"] == "0s" and rv2["cardTransform"] == "none" and rv2["within"] is True,
        lambda: f"rt={rt_bell_ok} bell={bell_b3} reveal={rv2}",
    )
    hf_b2_before = page_b.evaluate("() => (window.__bloomHeartFlight && window.__bloomHeartFlight.reducedSkips) || 0")
    rpc_before = rpc_count(page_b, "bloom_accept_gift")
    page_b.locator('[data-act="gift-accept"]').click()
    try:
        hh2 = page_b.wait_for_function("""() => {
          const h = document.getElementById('anniHeart');
          if (!h || !h.classList.contains('topbar__heart--receive') || !h.classList.contains('heart-flat')) return null;
          const cs = getComputedStyle(h);
          const d = window.__bloomHeartFlight || null;
          return {
            cls: [...h.classList], receive: true, flat: true, anim: cs.animationName,
            flyers: document.querySelectorAll('.bloom-flyer, .bloom-fly-petal, .bloom-heart-petal').length,
            canvases: document.querySelectorAll('.bloom-heart-canvas').length,
            debug: d ? {
              layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
              kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
              arrived: d.arrived || 0, reducedSkips: d.reducedSkips || 0,
            } : null,
          };
        }""", timeout=6000, polling=25)
        heart_flat2 = hh2.json_value()
        hh2.dispose()
    except PlaywrightTimeoutError:
        heart_flat2 = None
        print("    [等待超时] B 收下花礼桃心 heart-flat", flush=True)
    acc2_ok = wait_rpc(page_b, "bloom_accept_gift", rpc_before)
    wait_js(page_b, """() => {
      const g = document.querySelector('.bloom-gift');
      const bell = document.getElementById('noteBell');
      return !!g && g.hidden && !!bell && bell.hidden && bell.dataset.kind === 'note';
    }""", timeout_ms=3000, desc="收下后收花卡关闭、铃铛隐藏回 note")
    bell_b4 = page_b.evaluate(BELL_JS)
    g_row_today = rest("GET", f"bloom_gifts?select=id,accepted_at&id=eq.{gift_today['id']}")
    snap_b3 = bloom_snapshot(page_b)
    check(
        "收下花礼（B 降级）：bloom_accept_gift 写 accepted_at；收花卡关闭、铃铛隐藏回 note 形态；不弹 toast 无轻提示；降级不创建 Canvas 覆盖层（.bloom-heart-canvas=0）也不飞心（无 DOM 飞心），桃心以 heart-flat 静态接收（animation none），调试快照 reducedSkips+1 / lastKind=flower / layer=false / arrived=0；B 快照收到玫瑰+郁金香",
        acc2_ok and heart_flat2 is not None and heart_flat2["flat"] and heart_flat2["receive"]
        and heart_flat2["anim"] == "none" and heart_flat2["flyers"] == 0
        and heart_flat2["canvases"] == 0
        and heart_flat2["debug"] is not None
        and heart_flat2["debug"]["layer"] is False and heart_flat2["debug"]["active"] is False
        and heart_flat2["debug"]["flights"] == 0 and heart_flat2["debug"]["sparks"] == 0
        and heart_flat2["debug"]["kinds"] == [] and heart_flat2["debug"]["lastKind"] == "flower"
        and heart_flat2["debug"]["lastBurst"] == 0 and heart_flat2["debug"]["arrived"] == 0
        and heart_flat2["debug"]["reducedSkips"] == hf_b2_before + 1
        and g_row_today and g_row_today[0]["accepted_at"] is not None
        and bell_b4["hidden"] is True and bell_b4["kind"] == "note"
        and snap_b3["gift"]["incoming"] is None and snap_b3["gift"]["outgoingUnopened"] is False
        and {r["species"] for r in snap_b3["gift"]["received"]} == {"rose", "tulip"}
        and all(r["senderId"] == me_id for r in snap_b3["gift"]["received"])
        and toast_showing(page_b) is False and hints(page_b) == [],
        lambda: f"acc={acc2_ok} heart={heart_flat2} row={g_row_today} bell={bell_b4} gift={snap_b3 and snap_b3.get('gift')} hints={hints(page_b)}",
    )

    open_stage(page_b)
    open_book(page_b)
    chip_rose = page_b.evaluate("""() => {
      const c = document.querySelector('.bloom-book__card[data-species="rose"]');
      const chip = c ? c.querySelector('.bloom-book__gifted') : null;
      return chip ? { text: chip.textContent, parent: chip.parentElement ? chip.parentElement.className : '' } : null;
    }""")
    check(
        "收下玫瑰后花谱玫瑰卡显示「E2E-Alpha 送的」小标（.bloom-book__gifted 位于花名内）",
        chip_rose is not None and chip_rose["text"] == f"{ALPHA_NAME} 送的"
        and "bloom-book__name" in chip_rose["parent"],
        str(chip_rose),
    )
    close_book(page_b)
    close_stage(page_b)
    acc_again = rpc_page(page_b, "bloomAcceptGift", gift_yday["id"])
    check(
        "重复收下同一花礼被拒：bloom_accept_gift 返回 ok=false / already_accepted（不重复写 accepted_at）",
        acc_again and acc_again.get("ok") is False and acc_again.get("reason") == "already_accepted",
        lambda: acc_again and {k: acc_again.get(k) for k in ("ok", "reason")},
    )

    # 心意图标双形态 / 花礼优先 / 拆完回心里话
    note_rows = rest("POST", "daily_notes", {"author_id": me_id, "content": "E2E-测试-花礼优先"}, prefer="return=representation")
    note_id = note_rows[0]["id"] if note_rows else None
    page_b.evaluate("""async () => {
      const m = await import('/js/messages.js');
      await m.refreshNotes();
    }""")
    note_bell_ok = wait_js(page_b, """(a) => {
      const bell = document.getElementById('noteBell');
      return !!bell && !bell.hidden && bell.dataset.kind === 'note'
        && bell.getAttribute('aria-label') === a.aria && bell.getAttribute('title') === a.title;
    }""", arg={"aria": "ta 给你留了 1 条话", "title": "心里话 · 1 条未读"}, timeout_ms=5000, desc="B 补拉留言后铃铛桃心形态")
    bell_n1 = page_b.evaluate(BELL_JS)
    p2_rows = rest("POST", "bloom_gifts", {
        "sender_id": me_id, "recipient_id": BETA_ID, "species": "rose", "day_key": day2_key,
    }, prefer="return=representation")
    gift_old2 = p2_rows[0] if p2_rows else None
    prio_ok = wait_js(page_b, """(a) => {
      const bell = document.getElementById('noteBell');
      return !!bell && !bell.hidden && bell.dataset.kind === 'flower'
        && bell.getAttribute('aria-label') === a.aria;
    }""", arg={"aria": f"收到{ALPHA_NAME}送的一朵玫瑰"}, timeout_ms=9000, desc="花礼优先：有未读心里话时花礼仍切小花信封（Realtime）")
    bell_n2 = page_b.evaluate(BELL_JS)
    reset_hints(page_b)
    page_b.locator("#noteBell").click()
    wait_js(page_b, "() => { const g = document.querySelector('.bloom-gift'); return !!g && !g.hidden; }", timeout_ms=3000, desc="花礼优先：点铃铛开收花卡")
    bell_n3 = page_b.evaluate(BELL_JS)
    rv3 = page_b.evaluate(GIFT_REVEAL_JS)
    check(
        "心意图标双形态与花礼优先：有未读心里话呈桃心信封（data-kind=note，桃心显示/小花隐藏）；再来未拆花礼（Realtime）即切小花信封；点铃铛直接开收花卡、心里话弹窗保持关闭",
        note_id is not None and gift_old2 is not None
        and note_bell_ok and bell_n1["kind"] == "note"
        and bell_n1["heartDisplay"] != "none" and bell_n1["flowerDisplay"] == "none"
        and bell_n1["aria"] == "ta 给你留了 1 条话" and bell_n1["title"] == "心里话 · 1 条未读"
        and prio_ok and bell_n2["kind"] == "flower"
        and bell_n2["heartDisplay"] == "none" and bell_n2["flowerDisplay"] != "none"
        and bell_n2["aria"] == f"收到{ALPHA_NAME}送的一朵玫瑰"
        and bell_n3["modalHidden"] is True and rv3 is not None and rv3["show"] and rv3["name"] == "玫瑰",
        lambda: f"note={note_id} b1={bell_n1} prio={prio_ok} b2={bell_n2} modal={bell_n3 and bell_n3.get('modalHidden')} rv={rv3}",
    )

    rpc_before = rpc_count(page_b, "bloom_accept_gift")
    page_b.locator('[data-act="gift-accept"]').click()
    back_note_ok = wait_js(page_b, """(a) => {
      const bell = document.getElementById('noteBell');
      return !!bell && !bell.hidden && bell.dataset.kind === 'note'
        && bell.getAttribute('aria-label') === a.aria;
    }""", arg={"aria": "ta 给你留了 1 条话"}, timeout_ms=6000, desc="拆完花礼后铃铛回到桃心信封")
    wait_rpc(page_b, "bloom_accept_gift", rpc_before)
    wait_js(page_b, "() => { const g = document.querySelector('.bloom-gift'); return !!g && g.hidden; }", timeout_ms=3000, desc="收下后收花卡关闭（优先流程）")
    page_b.locator("#noteBell").click()
    note_modal_ok = wait_js(page_b, """() => {
      const m = document.getElementById('noteModal');
      const c = document.getElementById('noteContent');
      return !!m && !m.hidden && m.classList.contains('note-modal--show')
        && !!c && (c.textContent || '').includes('E2E-测试-花礼优先');
    }""", timeout_ms=4000, desc="无花礼后点铃铛打开心里话弹窗")
    page_b.keyboard.press("Escape")
    note_closed_ok = wait_js(page_b, "() => { const m = document.getElementById('noteModal'); return !!m && m.hidden; }", timeout_ms=3000, desc="Escape 关闭心里话弹窗")
    note_del = rest("DELETE", f"daily_notes?id=eq.{note_id}", prefer="return=representation") if note_id else None
    page_b.evaluate("""async () => {
      const m = await import('/js/messages.js');
      await m.refreshNotes();
    }""")
    bell_end_ok = wait_js(page_b, "() => { const b = document.getElementById('noteBell'); return !!b && b.hidden; }", timeout_ms=4000, desc="删除留言补拉后铃铛隐藏")
    check(
        "花礼拆完自动回到心里话：收下后铃铛仍显示且切回桃心信封（aria=ta 给你留了 1 条话）；点铃铛打开心里话弹窗并显示内容；Escape 关闭；删除留言并补拉后铃铛隐藏、不弹 toast",
        back_note_ok and note_modal_ok and note_closed_ok and bell_end_ok
        and note_del is not None and len(note_del) == 1
        and toast_showing(page_b) is False,
        lambda: f"back={back_note_ok} modal={note_modal_ok} closed={note_closed_ok} del={note_del} end={bell_end_ok}",
    )

    # ---------- 15.6 测试渠道专用：花房「场景测试」面板（季节 / 时段 / 访客；真机验收辅助） ----------
    def wait_test_scene(season_val, time_val, total, kinds=None):
        arg = {"s": season_val, "t": time_val, "n": total, "k": kinds or {}}
        return wait_js(page_m, """(a) => {
          const st = document.querySelector('.bloom-stage');
          const fx = window.__bloomCanvasFx;
          const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
          if (!st || st.dataset.season !== a.s || st.dataset.time !== a.t) return false;
          if (!d || !d.env || d.env.season !== a.s || d.env.time !== a.t || d.env.total !== a.n) return false;
          const kinds = d.env.kinds || {};
          for (const key of Object.keys(a.k)) {
            if ((kinds[key] || 0) !== a.k[key]) return false;
          }
          return true;
        }""", arg=arg, timeout_ms=2500, desc=f"面板场景 {season_val}/{time_val} 生效")

    page_m.evaluate("() => { try { localStorage.removeItem('bloom_test_scene'); } catch (_e) {} }")
    visitor_test_set(page_m, None)
    refresh_bloom_settled(page_m)
    wait_state(page_m, lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] is None,
               "15.6 前置：今日无访客（测试置位 none）")
    set_scene_time(page_m, 2026, 12, 26, 14)
    reset_hints(page_m)
    open_stage(page_m)
    wait_stage_js(page_m, "(s) => s.motion === true", desc="15.6 花房打开（动效通道）")
    base_scene_ok = wait_test_scene("winter", "day", 5, {"snow": 5})
    sc_real = page_m.evaluate(SCENE_JS)
    panel0 = page_m.evaluate(TEST_PANEL_JS)
    chips_expect = [
        ("season", "auto", "真实", "true"),
        ("season", "spring", "春", "false"),
        ("season", "summer", "夏", "false"),
        ("season", "autumn", "秋", "false"),
        ("season", "winter", "冬", "false"),
        ("time", "auto", "真实", "true"),
        ("time", "dawn", "清晨", "false"),
        ("time", "day", "白天", "false"),
        ("time", "dusk", "黄昏", "false"),
        ("time", "night", "夜晚", "false"),
        ("visitor", "none", "无", "true"),
        ("visitor", "butterfly", "蝴蝶", "false"),
        ("visitor", "firefly", "萤火虫", "false"),
        ("visitor", "sparrow", "寒雀", "false"),
        ("warmth", "butterfly", "蝴蝶", "false"),
        ("warmth", "firefly", "萤火虫", "false"),
        ("warmth", "sparrow", "寒雀", "false"),
    ]
    panel_chips = [(c["kind"], c["val"], c["label"], c["pressed"]) for c in panel0["chips"]] if panel0 else []
    sc_real_dbg = ({'season': sc_real['season'], 'time': sc_real['time'], 'p': sc_real['particles'],
                    'eggs': sc_real['eggs']['total'], 'warmth': sc_real['warmth']['count']}
                   if sc_real else None)
    check(
        "测试工具·场景面板基线（测试渠道 + 测试环境）：顶栏出现「场景测试」按钮（aria-label=测试工具：切换季节、时段与访客，aria-expanded=false，不与关闭/测试重置重叠）；面板默认 hidden；四行 chips 顺序/文案/默认按下正确（季节 真实/春/夏/秋/冬，时段 真实/清晨/白天/黄昏/夜晚，访客 无/蝴蝶/萤火虫/寒雀，余温 蝴蝶/萤火虫/寒雀 模拟另一伴放走）；提示含访客体感条件与余温说明；测试重置按钮仍可见；固定 2026-12-26 14:00 基线为 冬·白天（Canvas 5 雪/4 远 1 近、无访客/无余温）",
        base_scene_ok and sc_real is not None and panel0 is not None
        and sc_real["season"] == "winter" and sc_real["time"] == "day"
        and sc_real["particles"]["total"] == 5 and sc_real["particles"]["snow"] == 5
        and sc_real["particles"]["far"] == 4 and sc_real["particles"]["near"] == 1
        and sc_real["eggs"]["total"] == 0 and sc_real["warmth"]["count"] == 0
        and panel0["hasToggle"] and panel0["hasPanel"] and panel0["toggleVisible"]
        and panel0["toggleCount"] == 1 and panel0["panelCount"] == 1
        and panel0["toggleText"] == "场景测试"
        and panel0["toggleAria"] == "测试工具：切换季节、时段与访客"
        and panel0["expanded"] == "false" and panel0["togglePos"] == "absolute"
        and panel0["panelHidden"] is True and panel0["panelVisible"] is False
        and panel0["toggleRect"]["w"] > 0 and panel0["toggleRect"]["h"] > 0
        and panel0["toggleOverlapClose"] is False and panel0["toggleOverlapReset"] is False
        and panel0["testResetVisible"] is True
        and panel_chips == chips_expect
        and "仅测试环境可见" in panel0["note"]
        and "蝴蝶 春夏非夜 / 萤火虫 夏秋夜 / 寒雀 冬非夜" in panel0["note"]
        and "余温行模拟另一伴放走（点舞台余温读带名字的话）" in panel0["note"],
        lambda: f"base={base_scene_ok} sc={sc_real_dbg} panel={panel0}",
    )

    page_m.locator('[data-role="testSceneToggle"]').click(timeout=5000)
    panel_open = wait_js(page_m, """() => {
      const t = document.querySelector('[data-role="testSceneToggle"]');
      const p = document.querySelector('[data-role="testPanel"]');
      if (!t || !p) return false;
      const cs = getComputedStyle(p);
      const r = p.getBoundingClientRect();
      return p.hidden === false && t.getAttribute('aria-expanded') === 'true'
        && cs.display !== 'none' && r.width > 100 && r.height > 80;
    }""", timeout_ms=2500, desc="场景测试面板展开")
    panel1 = page_m.evaluate(TEST_PANEL_JS)
    check(
        "测试工具·面板展开：点「场景测试」→ aria-expanded=true、面板可见（hidden=false、display 非 none、宽高>0）、面板/按钮 z-index=12、位于顶栏下方不与按钮重叠、宽度在舞台内不溢出（Mobile 390 竖屏）",
        panel_open and panel1 is not None and panel1["expanded"] == "true"
        and panel1["panelHidden"] is False and panel1["panelVisible"] is True
        and panel1["panelDisplay"] != "none"
        and panel1["panelZ"] == "12" and panel1["toggleZ"] == "12"
        and panel1["panelRect"]["w"] > 100 and panel1["panelRect"]["h"] > 80
        and panel1["panelOverlapToggle"] is False
        and panel1["panelRect"]["top"] >= panel1["toggleRect"]["bottom"]
        and panel1["panelRect"]["left"] >= panel1["stageRect"]["left"] - 0.5
        and panel1["panelRect"]["right"] <= panel1["stageRect"]["right"] + 0.5
        and panel1["toggleOverlapClose"] is False,
        lambda: f"open={panel_open} p={panel1}",
    )

    scene_combos = [
        ("spring", "day", {"petal": 6, "leaf": 0, "snow": 0, "dust": 0, "gold": 0}, 6, 4, 2),
        ("summer", "night", {"petal": 0, "leaf": 0, "snow": 0, "dust": 0, "gold": 2}, 2, 2, 0),
        ("autumn", "dusk", {"petal": 0, "leaf": 4, "snow": 0, "dust": 0, "gold": 0}, 4, 3, 1),
        ("winter", "dawn", {"petal": 0, "leaf": 0, "snow": 5, "dust": 0, "gold": 0}, 5, 4, 1),
    ]
    combo_ok = True
    combo_detail = []
    for season_val, time_val, kinds_exp, total_exp, far_exp, near_exp in scene_combos:
        click_test_chip(page_m, "season", season_val)
        click_test_chip(page_m, "time", time_val)
        scene_ok = wait_test_scene(season_val, time_val, total_exp, kinds_exp)
        sc_c = page_m.evaluate(SCENE_JS)
        pn_c = page_m.evaluate(TEST_PANEL_JS)
        stored_c = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
        pressed = {(c["kind"], c["val"]): c["pressed"] for c in (pn_c or {}).get("chips", [])}
        season_pressed_ok = (
            pressed.get(("season", season_val)) == "true"
            and pressed.get(("season", "auto")) == "false"
            and all(pressed.get(("season", o)) == "false"
                    for o in ("spring", "summer", "autumn", "winter") if o != season_val)
        )
        time_pressed_ok = (
            pressed.get(("time", time_val)) == "true"
            and pressed.get(("time", "auto")) == "false"
            and all(pressed.get(("time", o)) == "false"
                    for o in ("dawn", "day", "dusk", "night") if o != time_val)
        )
        exp_json = json.dumps({"season": season_val, "time": time_val}, separators=(",", ":"))
        p = (sc_c or {}).get("particles") or {}
        ok_c = bool(
            scene_ok and sc_c is not None and pn_c is not None
            and sc_c["season"] == season_val and sc_c["time"] == time_val
            and p.get("envSeason") == season_val and p.get("envTime") == time_val
            and p.get("total") == total_exp and p.get("far") == far_exp and p.get("near") == near_exp
            and all(p.get(k) == v for k, v in kinds_exp.items())
            and stored_c == exp_json
            and pressed.get(("visitor", "none")) == "true"
            and season_pressed_ok and time_pressed_ok
            and pn_c["panelHidden"] is False
        )
        combo_ok = combo_ok and ok_c
        combo_detail.append(
            f"{season_val}/{time_val} ok={ok_c} scene={(sc_c or {}).get('season')}/{(sc_c or {}).get('time')} "
            f"p={ {k: p.get(k) for k in ('total','petal','leaf','snow','dust','gold','far','near')} } "
            f"stored={stored_c} pressed={season_pressed_ok and time_pressed_ok}"
        )
    check(
        "测试工具·季节/时段切换全映射（4 组）：点 chip 即写 localStorage bloom_test_scene、对应 chip aria-pressed=true/其余 false（含 auto=false），舞台 data-season/data-time 与 Canvas 风场环境同步重建：春·白天 6 花瓣(4远2近)/夏·夜晚 2 金光(2远)/秋·黄昏 4 落叶(3远1近)/冬·清晨 5 雪(4远1近)",
        combo_ok,
        lambda: " | ".join(combo_detail),
    )

    # 访客 1：蝴蝶（春·白天）
    click_test_chip(page_m, "season", "spring")
    click_test_chip(page_m, "time", "day")
    bfly_scene_ok = wait_test_scene("spring", "day", 6, {"petal": 6})
    rpc_before = rpc_count(page_m, "bloom_visitor_test_set")
    click_test_chip(page_m, "visitor", "butterfly")
    bfly_rpc = wait_rpc(page_m, "bloom_visitor_test_set", rpc_before, timeout_ms=8000)
    bfly_state = wait_state(page_m, lambda s: s["visitor"]["present"] is True and s["visitor"]["kind"] == "butterfly",
                            "面板置入访客蝴蝶：服务端 present=true/kind=butterfly")
    bfly_dom = wait_js(page_m, """() => {
      const p = document.querySelector('[data-role="testPanel"]');
      const egg = document.querySelector('.bloom-egg--butterfly');
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="butterfly"]');
      const none = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
      return !!egg && !!p && p.hidden === false
        && !!d && d.bfly !== null
        && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false
        && !!none && none.getAttribute('aria-pressed') === 'false';
    }""", timeout_ms=4000, desc="面板置入蝴蝶：.bloom-egg--butterfly 出现、Canvas bfly 就绪、访客 chip 高亮")
    sc_bfly = page_m.evaluate(SCENE_JS)
    rpc_before = rpc_count(page_m, "bloom_visitor_test_set")
    click_test_chip(page_m, "visitor", "none")
    bfly_none_rpc = wait_rpc(page_m, "bloom_visitor_test_set", rpc_before, timeout_ms=8000)
    bfly_none_state = wait_state(page_m, lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] is None,
                                 "面板清除访客：服务端 present=false/kind=null")
    bfly_none_dom = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
      const bfly = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="butterfly"]');
      const p = document.querySelector('[data-role="testPanel"]');
      return document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch').length === 0
        && !!d && d.bfly === null
        && !!p && p.hidden === false
        && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false
        && !!bfly && bfly.getAttribute('aria-pressed') === 'false';
    }""", timeout_ms=4000, desc="面板置无访客：访客 DOM 与 Canvas 清空")
    stored_bfly = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    check(
        "测试工具·访客切换（蝴蝶 → 无）：春·白天点「蝴蝶」→ 调 bloom_visitor_test_set（快照 present=true/kind=butterfly），舞台出现 .bloom-egg--butterfly 且 Canvas 适配器 d.bfly 非空（eggs.butterfly=1/total=1）；面板保持展开、蝴蝶 chip aria-pressed=true/无 chip=false 且禁用解除；点「无」→ 再次 RPC 置空，服务端 present=false/kind=null，访客 DOM 全清（0 个 .bloom-egg/枯枝）且 d.bfly=null，面板保持展开、无 chip=true/蝴蝶=false；本地覆盖仍为 spring/day",
        bfly_scene_ok and bfly_rpc and bfly_state and bfly_dom and sc_bfly is not None
        and sc_bfly["eggs"]["butterfly"] == 1 and sc_bfly["eggs"]["total"] == 1
        and sc_bfly["fx"]["bfly"] is not None
        and bfly_none_rpc and bfly_none_state and bfly_none_dom
        and stored_bfly == '{"season":"spring","time":"day"}',
        lambda: f"scene={bfly_scene_ok} rpc={bfly_rpc}/{bfly_none_rpc} st={bfly_state}/{bfly_none_state} "
                f"dom={bfly_dom}/{bfly_none_dom} sc={sc_bfly and {'eggs': sc_bfly['eggs'], 'bfly': sc_bfly['fx']['bfly']}} "
                f"stored={stored_bfly}",
    )

    # 访客 2：萤火虫（夏·夜晚）
    click_test_chip(page_m, "season", "summer")
    click_test_chip(page_m, "time", "night")
    ff_scene_ok = wait_test_scene("summer", "night", 2, {"gold": 2})
    rpc_before = rpc_count(page_m, "bloom_visitor_test_set")
    click_test_chip(page_m, "visitor", "firefly")
    ff_rpc = wait_rpc(page_m, "bloom_visitor_test_set", rpc_before, timeout_ms=8000)
    ff_state = wait_state(page_m, lambda s: s["visitor"]["present"] is True and s["visitor"]["kind"] == "firefly",
                          "面板置入访客萤火虫：服务端 present=true/kind=firefly")
    ff_dom = wait_js(page_m, """() => {
      const eggs = document.querySelectorAll('.bloom-egg--firefly');
      const p = document.querySelector('[data-role="testPanel"]');
      const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="firefly"]');
      const none = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
      const st = document.querySelector('.bloom-stage');
      return !!st && st.dataset.season === 'summer' && st.dataset.time === 'night'
        && eggs.length === 1
        && !!p && p.hidden === false
        && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false
        && !!none && none.getAttribute('aria-pressed') === 'false';
    }""", timeout_ms=4000, desc="面板置入萤火虫：夏·夜晚出现 1 只 .bloom-egg--firefly")
    sc_ff = page_m.evaluate(SCENE_JS)
    rpc_before = rpc_count(page_m, "bloom_visitor_test_set")
    click_test_chip(page_m, "visitor", "none")
    ff_none_rpc = wait_rpc(page_m, "bloom_visitor_test_set", rpc_before, timeout_ms=8000)
    ff_none_state = wait_state(page_m, lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] is None,
                               "面板清除萤火虫：服务端 present=false/kind=null")
    ff_none_dom = wait_js(page_m, """() => {
      const p = document.querySelector('[data-role="testPanel"]');
      const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
      return document.querySelectorAll('.bloom-egg').length === 0
        && !!p && p.hidden === false
        && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false;
    }""", timeout_ms=4000, desc="面板置无访客：萤火虫节点清空（保留 4 个氛围光点）")
    sc_ff_none = page_m.evaluate(SCENE_JS)
    stored_ff = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    check(
        "测试工具·访客切换（萤火虫 → 无）：夏·夜晚点「萤火虫」→ 调 bloom_visitor_test_set（present=true/kind=firefly），舞台 1 只 .bloom-egg--firefly 可见（eggs.firefly=1/fireflyVisible=1/total=1）且保留 4 个不可点氛围光点 .bloom-ambient-firefly；面板保持展开、萤火虫 chip=true/无=false 且禁用解除；点「无」→ RPC 置空，服务端 present=false/kind=null，真实访客节点清零（eggs.total=0/firefly=0）而 4 氛围光点仍在；本地覆盖仍为 summer/night",
        ff_scene_ok and ff_rpc and ff_state and ff_dom and sc_ff is not None
        and sc_ff["eggs"]["firefly"] == 1 and sc_ff["eggs"]["fireflyVisible"] == 1
        and sc_ff["eggs"]["total"] == 1 and sc_ff["eggs"]["butterfly"] == 0
        and sc_ff["ambient"]["count"] == 4
        and ff_none_rpc and ff_none_state and ff_none_dom and sc_ff_none is not None
        and sc_ff_none["eggs"]["total"] == 0 and sc_ff_none["eggs"]["firefly"] == 0
        and sc_ff_none["ambient"]["count"] == 4
        and stored_ff == '{"season":"summer","time":"night"}',
        lambda: f"scene={ff_scene_ok} rpc={ff_rpc}/{ff_none_rpc} st={ff_state}/{ff_none_state} "
                f"dom={ff_dom}/{ff_none_dom} ff={sc_ff and {'eggs': sc_ff['eggs'], 'amb': sc_ff['ambient']['count']}} "
                f"none={sc_ff_none and {'eggs': sc_ff_none['eggs'], 'amb': sc_ff_none['ambient']['count']}} stored={stored_ff}",
    )

    # 访客 3：寒雀（冬·白天）
    click_test_chip(page_m, "season", "winter")
    click_test_chip(page_m, "time", "day")
    sp_scene_ok = wait_test_scene("winter", "day", 5, {"snow": 5})
    rpc_before = rpc_count(page_m, "bloom_visitor_test_set")
    click_test_chip(page_m, "visitor", "sparrow")
    sp_rpc = wait_rpc(page_m, "bloom_visitor_test_set", rpc_before, timeout_ms=8000)
    sp_state = wait_state(page_m, lambda s: s["visitor"]["present"] is True and s["visitor"]["kind"] == "sparrow",
                          "面板置入访客寒雀：服务端 present=true/kind=sparrow")
    sp_dom = wait_js(page_m, """() => {
      const sp = document.querySelectorAll('.bloom-egg--sparrow');
      const br = document.querySelectorAll('.bloom-egg-prop--branch');
      const p = document.querySelector('[data-role="testPanel"]');
      const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="sparrow"]');
      const none = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
      const st = document.querySelector('.bloom-stage');
      return !!st && st.dataset.season === 'winter' && st.dataset.time === 'day'
        && sp.length === 1 && br.length === 1
        && !!p && p.hidden === false
        && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false
        && !!none && none.getAttribute('aria-pressed') === 'false';
    }""", timeout_ms=4000, desc="面板置入寒雀：冬·白天出现寒雀 + 带雪枯枝")
    sc_sp = page_m.evaluate(SCENE_JS)
    rpc_before = rpc_count(page_m, "bloom_visitor_test_set")
    click_test_chip(page_m, "visitor", "none")
    sp_none_rpc = wait_rpc(page_m, "bloom_visitor_test_set", rpc_before, timeout_ms=8000)
    sp_none_state = wait_state(page_m, lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] is None,
                               "面板清除寒雀：服务端 present=false/kind=null")
    sp_none_dom = wait_js(page_m, """() => {
      const p = document.querySelector('[data-role="testPanel"]');
      const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
      return document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch').length === 0
        && !!p && p.hidden === false
        && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false;
    }""", timeout_ms=4000, desc="面板置无访客：寒雀与枯枝清空")
    stored_sp = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    check(
        "测试工具·访客切换（寒雀 → 无）：冬·白天点「寒雀」→ 调 bloom_visitor_test_set（present=true/kind=sparrow），舞台出现 1 只 .bloom-egg--sparrow + 1 个 .bloom-egg-prop--branch 带雪枯枝（eggs.sparrow=1/branch=1）；面板保持展开、寒雀 chip=true/无=false 且禁用解除；点「无」→ RPC 置空，服务端 present=false/kind=null，寒雀与枯枝节点清空；本地覆盖仍为 winter/day",
        sp_scene_ok and sp_rpc and sp_state and sp_dom and sc_sp is not None
        and sc_sp["eggs"]["sparrow"] == 1 and sc_sp["eggs"]["branch"] == 1
        and sc_sp["eggs"]["total"] == 1
        and sp_none_rpc and sp_none_state and sp_none_dom
        and stored_sp == '{"season":"winter","time":"day"}',
        lambda: f"scene={sp_scene_ok} rpc={sp_rpc}/{sp_none_rpc} st={sp_state}/{sp_none_state} "
                f"dom={sp_dom}/{sp_none_dom} sp={sc_sp and sc_sp['eggs']} stored={stored_sp}",
    )

    # ---------- 15.6b 余温行：模拟「另一伴放走了它」（单账号即可验证带名字的话） ----------
    reset_hints(page_m)
    rpc_before = rpc_count(page_m, "bloom_visitor_test_set")
    click_test_chip(page_m, "warmth", "sparrow")
    ws_rpc = wait_rpc(page_m, "bloom_visitor_test_set", rpc_before, timeout_ms=8000)
    ws_state = wait_state_snap(
        page_m,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] == "sparrow"
        and s["visitor"]["releasedBy"] == BETA_ID
        and isinstance(s["visitor"].get("warmth"), dict)
        and s["visitor"]["warmth"].get("kind") == "sparrow"
        and s["visitor"]["warmth"].get("by") == BETA_ID,
        "余温模拟（寒雀）：服务端 present=false/kind=sparrow/releasedBy=E2E-Beta/warmth.by=E2E-Beta",
    )
    ws_dom = wait_js(page_m, """() => {
      const w = document.querySelector('.bloom-warmth');
      const st = document.querySelector('.bloom-stage');
      const p = document.querySelector('[data-role="testPanel"]');
      const pn = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
      const sp = document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch');
      const wchips = [...document.querySelectorAll('[data-role="testPanel"] [data-test-kind="warmth"]')];
      if (!w || !st || !p) return false;
      const r = w.getBoundingClientRect();
      const cs = getComputedStyle(w);
      return w.classList.contains('bloom-warmth--sparrow')
        && w.dataset.warmth === 'sparrow'
        && w.getAttribute('aria-label') === '寒雀留下的羽毛'
        && r.width >= 40 && r.height >= 40
        && cs.display !== 'none' && cs.visibility !== 'hidden'
        && sp.length === 0
        && p.hidden === false
        && !!pn && pn.getAttribute('aria-pressed') === 'true' && pn.disabled === false
        && wchips.length === 3
        && wchips.every((c) => c.getAttribute('aria-pressed') === 'false' && c.disabled === false);
    }""", timeout_ms=4000, desc="余温模拟（寒雀）：舞台出现寒雀余温节点、访客清空")
    ws_hint = wait_hint(page_m, f"{BETA_NAME} 放走了寒雀", 6000)
    ws_hints = hints(page_m)
    sc_ws = page_m.evaluate(SCENE_JS)
    page_m.locator(".bloom-warmth--sparrow").click(timeout=5000)
    ws_tap_hint = wait_hint(page_m, f"{BETA_NAME} 放走了寒雀，一根羽毛留在枝头。", 6000)
    ws_toast = toast_showing(page_m)
    check(
        "测试工具·余温模拟（寒雀）：点余温行「寒雀」→ 调 bloom_visitor_test_set（另一伴 E2E-Beta 放走），"
        "服务端 present=false/kind=sparrow/releasedBy=E2E-Beta/warmth={kind:sparrow,by:E2E-Beta}；"
        "舞台出现 1 个 .bloom-warmth--sparrow（40×40 命中区、aria=寒雀留下的羽毛、无寒雀与枯枝节点）；"
        "进房轻提示「E2E-Beta 放走了寒雀」；面板保持展开、访客行「无」按下、3 个余温 chip 恢复可点且未按下；"
        "轻点余温 → 轻提示「E2E-Beta 放走了寒雀，一根羽毛留在枝头。」；无全局 toast",
        ws_rpc and isinstance(ws_state, dict) and ws_dom and sc_ws is not None
        and sc_ws["warmth"]["count"] == 1 and sc_ws["warmth"]["kind"] == "sparrow"
        and sc_ws["warmth"]["aria"] == "寒雀留下的羽毛"
        and sc_ws["eggs"]["total"] == 0 and sc_ws["eggs"]["sparrow"] == 0
        and ws_hint and f"{BETA_NAME} 放走了寒雀" in ws_hints
        and ws_tap_hint and f"{BETA_NAME} 放走了寒雀，一根羽毛留在枝头。" in hints(page_m)
        and ws_toast is False,
        lambda: f"rpc={ws_rpc} state={ws_state} dom={ws_dom} sc={sc_ws and sc_ws['warmth']} "
                f"hints={ws_hints} tap={ws_tap_hint} toast={ws_toast}",
    )

    # 余温 2/3：蝴蝶、萤火虫（各验证图标 aria、进场轻提示与轻点带名字的话）
    warm_other_ok = True
    warm_other_detail = []
    for wk, wlabel, waria, wline in (
        ("butterfly", "蝴蝶", "蝴蝶留下的花瓣", "一片花瓣还落在风里。"),
        ("firefly", "萤火虫", "萤火虫留下的微光", "那一点金光还没熄。"),
    ):
        reset_hints(page_m)
        rpc_before = rpc_count(page_m, "bloom_visitor_test_set")
        click_test_chip(page_m, "warmth", wk)
        k_rpc = wait_rpc(page_m, "bloom_visitor_test_set", rpc_before, timeout_ms=8000)
        k_state = wait_state(
            page_m,
            lambda s, k=wk: s["visitor"]["present"] is False and s["visitor"]["kind"] == k
            and s["visitor"]["releasedBy"] == BETA_ID
            and isinstance(s["visitor"].get("warmth"), dict)
            and s["visitor"]["warmth"].get("kind") == k
            and s["visitor"]["warmth"].get("by") == BETA_ID,
            f"余温模拟（{wlabel}）：服务端 present=false/kind={wk}/warmth.by=E2E-Beta",
        )
        k_dom = wait_js(page_m, """(a) => {
          const w = document.querySelector('.bloom-warmth');
          const p = document.querySelector('[data-role="testPanel"]');
          const pn = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
          const wchips = [...document.querySelectorAll('[data-role="testPanel"] [data-test-kind="warmth"]')];
          if (!w || !p) return false;
          const r = w.getBoundingClientRect();
          return w.classList.contains('bloom-warmth--' + a.k)
            && w.getAttribute('aria-label') === a.aria
            && r.width >= 40 && r.height >= 40
            && document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch').length === 0
            && p.hidden === false
            && !!pn && pn.getAttribute('aria-pressed') === 'true' && pn.disabled === false
            && wchips.every((c) => c.disabled === false);
        }""", arg={"k": wk, "aria": waria}, timeout_ms=4000, desc=f"余温模拟（{wlabel}）：余温节点与面板状态")
        k_hint = wait_hint(page_m, f"{BETA_NAME} 放走了{wlabel}", 6000)
        page_m.locator(f".bloom-warmth--{wk}").click(timeout=5000)
        k_tap = wait_hint(page_m, f"{BETA_NAME} 放走了{wlabel}，{wline}", 6000)
        ok_k = bool(k_rpc and k_state and k_dom and k_hint and k_tap)
        warm_other_ok = warm_other_ok and ok_k
        warm_other_detail.append(f"{wk}:{ok_k}/rpc={k_rpc}/st={k_state}/dom={k_dom}/hint={k_hint}/tap={k_tap}")
    check(
        "测试工具·余温模拟（蝴蝶 / 萤火虫）：分别点余温行「蝴蝶」「萤火虫」→ 服务端 present=false、releasedBy=E2E-Beta、"
        "warmth.by=E2E-Beta 且 kind 对应；舞台出现 .bloom-warmth--butterfly（aria=蝴蝶留下的花瓣）/ "
        ".bloom-warmth--firefly（aria=萤火虫留下的微光）；进场轻提示与轻点文案分别为"
        "「E2E-Beta 放走了蝴蝶」→「E2E-Beta 放走了蝴蝶，一片花瓣还落在风里。」、"
        "「E2E-Beta 放走了萤火虫」→「E2E-Beta 放走了萤火虫，那一点金光还没熄。」",
        warm_other_ok,
        lambda: " | ".join(warm_other_detail),
    )

    # 清除余温：点访客行「无」→ 服务端 warmth=null、舞台余温节点清空、面板恢复可点
    reset_hints(page_m)
    rpc_before = rpc_count(page_m, "bloom_visitor_test_set")
    click_test_chip(page_m, "visitor", "none")
    ws_clear_rpc = wait_rpc(page_m, "bloom_visitor_test_set", rpc_before, timeout_ms=8000)
    ws_clear_state = wait_state(
        page_m,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] is None
        and s["visitor"].get("warmth") is None,
        "余温模拟后清除：服务端 present=false/kind=null/warmth=null",
    )
    ws_clear_dom = wait_js(page_m, """() => {
      const p = document.querySelector('[data-role="testPanel"]');
      const pn = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
      const pv = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="sparrow"]');
      const wchips = [...document.querySelectorAll('[data-role="testPanel"] [data-test-kind="warmth"]')];
      return document.querySelectorAll('.bloom-warmth').length === 0
        && document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch').length === 0
        && !!p && p.hidden === false
        && !!pn && pn.getAttribute('aria-pressed') === 'true' && pn.disabled === false
        && !!pv && pv.getAttribute('aria-pressed') === 'false' && pv.disabled === false
        && wchips.length === 3
        && wchips.every((c) => c.getAttribute('aria-pressed') === 'false' && c.disabled === false);
    }""", timeout_ms=4000, desc="余温模拟后清除：余温节点清空、面板可点")
    ws_clear_stored = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    check(
        "测试工具·余温清除：点访客行「无」→ 服务端 present=false/kind=null/warmth=null，舞台 .bloom-warmth 节点清空（无访客/枯枝），"
        "面板保持展开、访客行「无」按下、余温 chip 3 个均未按下且恢复可点；本地覆盖仍为 winter/day",
        ws_clear_rpc and ws_clear_state and ws_clear_dom
        and ws_clear_stored == '{"season":"winter","time":"day"}',
        lambda: f"rpc={ws_clear_rpc} st={ws_clear_state} dom={ws_clear_dom} stored={ws_clear_stored}",
    )
    reset_hints(page_m)

    # 选中保持 + 覆盖清除：再次点击已选中的季节/时段 chip 保持选中（只有每行「真实」清空覆盖）
    click_test_chip(page_m, "season", "spring")
    s_spring = wait_test_scene("spring", "day", 6, {"petal": 6})
    stored_spring = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    click_test_chip(page_m, "season", "spring")
    page_m.wait_for_timeout(150)
    s_kept = wait_test_scene("spring", "day", 6, {"petal": 6})
    stored_kept = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    kept_panel = page_m.evaluate(TEST_PANEL_JS)
    kp = {(c["kind"], c["val"]): c["pressed"] for c in (kept_panel or {}).get("chips", [])}
    click_test_chip(page_m, "season", "auto")
    s_season_auto = wait_test_scene("winter", "day", 5, {"snow": 5})
    stored_season_auto = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    click_test_chip(page_m, "time", "night")
    s_wn = wait_test_scene("winter", "night", 4, {"snow": 4})
    stored_wn = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    click_test_chip(page_m, "time", "night")
    page_m.wait_for_timeout(150)
    s_wn_kept = wait_test_scene("winter", "night", 4, {"snow": 4})
    stored_wn_kept = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    click_test_chip(page_m, "time", "auto")
    s_cleared = wait_test_scene("winter", "day", 5, {"snow": 5})
    stored_cleared = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    cleared_panel = page_m.evaluate(TEST_PANEL_JS)
    cp = {(c["kind"], c["val"]): c["pressed"] for c in (cleared_panel or {}).get("chips", [])}
    check(
        "测试工具·选中保持与覆盖清除：已选中的季节/时段 chip 再次点击保持选中（春保持 6 花瓣、冬夜保持 4 雪，storage 不变，不再回退真实时间）；点季节「真实」→ 清季节覆盖（storage {\"season\":\"\",\"time\":\"day\"}，回到冬·白天 5 雪）；点时段「夜晚」→ 冬·夜晚 4 雪（storage {\"season\":\"\",\"time\":\"night\"}）、再次点击夜晚仍保持；点时段「真实」→ 清除时段覆盖并移除 storage 键（null），回到冬·白天 5 雪，季节/时段 auto 按下、其余 false",
        s_spring and stored_spring == '{"season":"spring","time":"day"}'
        and s_kept and stored_kept == '{"season":"spring","time":"day"}'
        and kp.get(("season", "auto")) == "false" and kp.get(("season", "spring")) == "true"
        and s_season_auto and stored_season_auto == '{"season":"","time":"day"}'
        and s_wn and stored_wn == '{"season":"","time":"night"}'
        and s_wn_kept and stored_wn_kept == '{"season":"","time":"night"}'
        and s_cleared and stored_cleared is None
        and cp.get(("time", "auto")) == "true" and cp.get(("time", "night")) == "false"
        and cp.get(("time", "day")) == "false"
        and cp.get(("season", "auto")) == "true" and cp.get(("season", "spring")) == "false",
        lambda: f"spring={s_spring}/{stored_spring} kept={s_kept}/{stored_kept} kp={kp} sa={s_season_auto}/{stored_season_auto} "
                f"wn={s_wn}/{stored_wn} wnKept={s_wn_kept}/{stored_wn_kept} cleared={s_cleared}/{stored_cleared} cp={cp}",
    )

    # 关闭重开保持覆盖；重新展开后全部恢复真实并收起
    click_test_chip(page_m, "season", "summer")
    click_test_chip(page_m, "time", "night")
    s_summer_before = wait_test_scene("summer", "night", 2, {"gold": 2})
    stored_before = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    close_stage(page_m)
    open_stage(page_m)
    wait_stage_js(page_m, "(s) => s.motion === true", desc="15.6 重开花房（动效通道）")
    s_reopen = wait_test_scene("summer", "night", 2, {"gold": 2})
    pn_reopen = page_m.evaluate(TEST_PANEL_JS)
    stored_reopen = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    rp = {(c["kind"], c["val"]): c["pressed"] for c in (pn_reopen or {}).get("chips", [])}
    reopen_ok = bool(
        s_summer_before and s_reopen
        and stored_before == '{"season":"summer","time":"night"}'
        and stored_reopen == stored_before
        and pn_reopen is not None and pn_reopen["hasToggle"] and pn_reopen["hasPanel"]
        and pn_reopen["toggleCount"] == 1 and pn_reopen["panelCount"] == 1
        and pn_reopen["panelHidden"] is True and pn_reopen["expanded"] == "false"
        and rp.get(("season", "summer")) == "true" and rp.get(("season", "auto")) == "false"
        and rp.get(("time", "night")) == "true" and rp.get(("time", "auto")) == "false"
        and rp.get(("visitor", "none")) == "true"
    )
    page_m.locator('[data-role="testSceneToggle"]').click(timeout=5000)
    reopen_panel_open = wait_js(page_m, """() => {
      const p = document.querySelector('[data-role="testPanel"]');
      return !!p && p.hidden === false;
    }""", timeout_ms=2500, desc="重开后展开场景测试面板")
    click_test_chip(page_m, "season", "auto")
    click_test_chip(page_m, "time", "auto")
    s_after_auto = wait_test_scene("winter", "day", 5, {"snow": 5})
    stored_after_auto = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    pn_after_auto = page_m.evaluate(TEST_PANEL_JS)
    ap = {(c["kind"], c["val"]): c["pressed"] for c in (pn_after_auto or {}).get("chips", [])}
    page_m.locator('[data-role="testSceneToggle"]').click(timeout=5000)
    panel_collapsed = wait_js(page_m, """() => {
      const t = document.querySelector('[data-role="testSceneToggle"]');
      const p = document.querySelector('[data-role="testPanel"]');
      return !!t && t.getAttribute('aria-expanded') === 'false' && !!p && p.hidden === true;
    }""", timeout_ms=2500, desc="再次点击场景测试收起面板")
    hints_end = hints(page_m)
    toast_end = toast_showing(page_m)
    check(
        "测试工具·关闭重开保持覆盖 + 全部恢复真实：关花房前选夏·夜晚（storage {\"season\":\"summer\",\"time\":\"night\"}，2 金光）；重开花房仍为夏·夜晚且面板重新挂载（仅 1 份、默认收起、夏/夜晚 chip 仍按下、访客=无）；展开后点季节「真实」与时段「真实」→ 舞台回到替身真实冬·白天（5 雪）、storage 键移除（null）、季节/时段 auto 重新按下；再点顶栏按钮收起面板（aria-expanded=false/hidden=true）；全程无轻提示/无全局 toast",
        reopen_ok and reopen_panel_open and s_after_auto and stored_after_auto is None
        and pn_after_auto is not None and pn_after_auto["panelHidden"] is False
        and ap.get(("season", "auto")) == "true" and ap.get(("season", "summer")) == "false"
        and ap.get(("time", "auto")) == "true" and ap.get(("time", "night")) == "false"
        and panel_collapsed
        and toast_end is False and hints_end == [],
        lambda: f"reopen={reopen_ok} open={reopen_panel_open} auto={s_after_auto}/{stored_after_auto} ap={ap} "
                f"collapsed={panel_collapsed} hints={hints_end} toast={toast_end}",
    )
    close_stage(page_m)
    page_m.evaluate("() => { if (window.__clearFixedNow) window.__clearFixedNow(); }")

    ctx_m.close()
    ctx_b.close()

    print("== 16. 静态源码守卫 ==", flush=True)
    with open(os.path.join(ROOT, "public", "js", "bloom.js"), encoding="utf-8") as f:
        bloom_src = f.read()
    entry_marker = "/* ───────────────────────── 顶栏入口"
    idx = bloom_src.rfind(entry_marker)
    entry_src = bloom_src[idx:] if idx >= 0 else ""
    check("bloom.js 无 setInterval 调用", re.search(r"\bsetInterval\s*\(", bloom_src) is None)
    check("bloom.js 无 console.error 调用（入账/同步失败只 warn 或静默）", "console.error" not in bloom_src)
    module_files = ["bloom-species-kit.js", "bloom-species-blossom.js", "bloom-species-garden.js",
                    "bloom-species-wild.js", "bloom-species-cluster.js", "bloom-species-elegant.js"]
    module_srcs = {}
    for fn in module_files:
        with open(os.path.join(ROOT, "public", "js", fn), encoding="utf-8") as f:
            module_srcs[fn] = f.read()
    species_module_srcs = {fn: src for fn, src in module_srcs.items() if fn != "bloom-species-kit.js"}
    mod_bad = []
    for fn, src in module_srcs.items():
        if re.search(r"\bsetInterval\s*\(", src) is not None:
            mod_bad.append(fn + ":setInterval")
        if "console.error" in src:
            mod_bad.append(fn + ":console.error")
        if re.search(r"\bMath\.random\s*\(", src) is not None:
            mod_bad.append(fn + ":Math.random")
        if fn != "bloom-species-kit.js":
            if "opacity=" in src:
                mod_bad.append(fn + ":opacity=")
            if 'id="' in src:
                mod_bad.append(fn + ':id="')
            if "url(#" in src:
                mod_bad.append(fn + ":url(#")
    check(
        "新增 25 种模块与 kit 静态守卫：无 setInterval / console.error / Math.random 调用；5 个花种模块无 opacity= 实体透明、无 id=\"…\"（赏花 bv- 可安全替换）、无 url(# 渐变引用（纯色填充）",
        not mod_bad,
        "; ".join(mod_bad),
    )
    export_bad = []
    for fn, src in species_module_srcs.items():
        for name in ("foliage", "leafShapes", "flowers", "species", "showcaseCam"):
            if f"export const {name} =" not in src:
                export_bad.append(f"{fn}:{name}")
    check(
        "5 个新花种模块（blossom/garden/wild/cluster/elegant）均导出 foliage / leafShapes / flowers / species / showcaseCam 五组配置，供 bloom.js 按 SQL sort_order 合并",
        not export_bad and len(species_module_srcs) == 5,
        str(export_bad),
    )
    kit_src = module_srcs["bloom-species-kit.js"]
    check(
        "新增花种开瓣静态守卫（kit）：花瓣 transform 第一段固定 rotate(${p.a.toFixed(2)})（径向+穗状两处）、无 rotate(…×open) 风车旋转；花瓣/壳/花心/花萼带 data-part / data-layer / data-angle 钩子",
        re.search(r"rotate\([^)]*\*\s*open", kit_src) is None
        and kit_src.count("rotate(${p.a.toFixed(2)})") >= 2
        and kit_src.count("data-angle") >= 4
        and all(any(t_ in kit_src for t_ in (f"'data-part': '{part}'", f'data-part="{part}"'))
                for part in ("petal", "shell", "core", "calyx-piece")),
        f"fixedRot={kit_src.count('rotate(${p.a.toFixed(2)})')}",
    )
    kit_bud_a = kit_src.find("export function miniBudMarkup")
    kit_bloom_a = kit_src.find("export function miniBloomMarkup")
    kit_build_a = kit_src.find("export function buildEntryArt")
    kit_bud_seg = kit_src[kit_bud_a:kit_bloom_a] if 0 <= kit_bud_a < kit_bloom_a else ""
    kit_bloom_seg = kit_src[kit_bloom_a:kit_build_a] if 0 <= kit_bloom_a < kit_build_a else ""
    kit_build_seg = kit_src[kit_build_a:] if kit_build_a >= 0 else ""
    abs_mini_re = r"translate\(\s*23\s*,"
    check(
        "顶栏迷你图标静态守卫（kit）：miniBudMarkup / miniBloomMarkup 内不得出现绝对坐标 translate(23,…)；定位只由 buildEntryArt 统一施加（axisX + miniBud/miniFlower）",
        bool(kit_bud_seg) and bool(kit_bloom_seg)
        and re.search(abs_mini_re, kit_bud_seg) is None
        and re.search(abs_mini_re, kit_bloom_seg) is None
        and "MINI_ENTRY.axisX" in kit_build_seg
        and 'data-role="miniBud"' in kit_build_seg
        and 'data-role="miniFlower"' in kit_build_seg
        and "scale(${bloomS})" in kit_build_seg,
        f"budSeg={len(kit_bud_seg)} bloomSeg={len(kit_bloom_seg)}",
    )
    check(
        "顶栏迷你图标静态守卫（kit）：径向花头按 miniRadialSpan 等比归一到统一半径 + 描边对比度保底 miniLine；穗状/簇生由 flowerCfg.tiers 同源生成",
        "miniRadialSpan(" in kit_bloom_seg
        and "scale(${k.toFixed(4)})" in kit_bloom_seg
        and "miniLine(" in kit_src
        and "export function miniLine(" in kit_src
        and "miniSpikeSeeds(flowerCfg)" in kit_bloom_seg
        and "miniClusterSeeds(flowerCfg)" in kit_bloom_seg
        and "function miniTierFlorets(" in kit_src,
        "缺失归一化/对比度/花序同源守卫关键字",
    )
    timer_res = (r"\brequestAnimationFrame\s*\(", r"\bsetInterval\s*\(", r"\bsetTimeout\s*\(")
    check(
        "顶栏入口段无 rAF / setInterval / setTimeout 调用",
        bool(entry_src) and all(re.search(pat, entry_src) is None for pat in timer_res),
        str([pat for pat in timer_res if entry_src and re.search(pat, entry_src)]),
    )
    with open(os.path.join(ROOT, "public", "css", "style.css"), encoding="utf-8") as f:
        css_src = f.read()
    check(
        "bloom.js 新文案/旧结构守卫：有「盛开于」「收进花谱」「已入谱」「种子袋开出「」「点开种子袋，看看下一朵是什么花」「noteStamp」「正在生长」「再看一次盛开」及终局/气泡/赏花/新卡新文案；无「尚未入谱」「首次盛开」「轻触花朵，收进花谱」「盛开 ${…} 次」模板、无 bloomhint/旧入谱卡/次数 DOM；无 choosing/chooser/bookDot/自选「种这株」/「去花谱挑一株」/newUnlock/book_seen_at/旧选种与金点方法/seedfall 残留",
        "尚未入谱" not in bloom_src and "首次盛开" not in bloom_src
        and "bloom-book__count" not in bloom_src and "bloomhint" not in bloom_src
        and "轻触花朵，收进花谱" not in bloom_src and "第 1 次入谱" not in bloom_src
        and "bloom-archive" not in bloom_src and 'data-role="archive"' not in bloom_src
        and re.search(r"盛开\s*\$\{[^}]*\}\s*次", bloom_src) is None
        and "choosing" not in bloom_src and "chooser" not in bloom_src
        and "bookDot" not in bloom_src and "bloom-stage__chooser" not in bloom_src
        and "bloom-book__pick" not in bloom_src and "种这株" not in bloom_src
        and "去花谱挑一株" not in bloom_src and "花开好了，去花谱挑一株，种下下一朵吧" not in bloom_src
        and "newUnlock" not in bloom_src and "book_seen_at" not in bloom_src
        and "bloomChooseSpecies" not in bloom_src and "bloomMarkBookSeen" not in bloom_src
        and "seedfall" not in bloom_src and "bloom-fx--seedfall" not in bloom_src
        and all(s in bloom_src for s in (
            "盛开于", "收进花谱", "已入谱", "种子袋开出「",
            "点开种子袋，看看下一朵是什么花", "noteStamp", "正在生长", "再看一次盛开",
            "花谱已齐", "这一批花都开好了，更多新花正在来的路上", "去花谱赏花",
            "新花还在路上，先歇一歇吧", "先种下新花吧", "新花到了",
            "新的花种到啦，种下这一朵吧", "新花到了 · 种下新花", "花谱已经齐啦",
            "你们的花开好啦 · 去赏花 ›", "开好啦 · 去赏花 ›", "赏花 ›",
            "youai_bloom_hints_v1", "bloom-book__card--new", "bloom-stage__book-tip",
            'data-role="bookTip"', 'data-role="doneAction"', "bloom-stage__book--lit",
            "bloom-book__go",
        )),
        f"oldText={'尚未入谱' in bloom_src} first={'首次盛开' in bloom_src} hint={'轻触花朵，收进花谱' in bloom_src} "
        f"choosing={'choosing' in bloom_src} chooser={'chooser' in bloom_src} bookDot={'bookDot' in bloom_src} "
        f"pick={'bloom-book__pick' in bloom_src} newUnlock={'newUnlock' in bloom_src} seen={'book_seen_at' in bloom_src} "
        f"seedfall={'seedfall' in bloom_src}",
    )
    check(
        "30 种 + 提示优化文案守卫：可见文案统一「花肥」无「化肥」；无旧「去花谱挑一株」自选文案/旧「还有 N 种未解锁」/bagMeta/旧提示；新提示文案与「你们的花」新品化齐全；bloom.js 导出 createBloomProbe 测试探针",
        "化肥" not in bloom_src
        and "种未解锁" not in bloom_src and "bagMeta" not in bloom_src and "还有 " not in bloom_src
        and "今天登录就有 1 滴水啦" not in bloom_src and "新建或完成待办可以攒化肥" not in bloom_src
        and "去花谱挑一株，种下下一朵花" not in bloom_src
        and all(s_ in bloom_src for s_ in (
            "今天的水滴用光啦，明天登录还会有一滴～",
            "新建或完成待办，都能攒下更多花肥哦",
            "还没种花呢，先种下一朵吧",
            "花开好了，先收进花谱吧",
            "点开种子袋，看看下一朵是什么花",
            "花谱已经齐啦",
            "export function createBloomProbe",
            "NEW_SPECIES_IDS",
        )),
        f"化肥={'化肥' in bloom_src} bagMeta={'bagMeta' in bloom_src} 种未解锁={'种未解锁' in bloom_src}",
    )
    check(
        "写实分层开瓣静态守卫（bloom.js 现有 5 种）：花瓣周向角固定（rotate(${p.a.toFixed(2)}) 四处以上）、无 rotate(…×open) 风车式旋转；花瓣带 data-part/data-angle 标记",
        re.search(r"rotate\([^)]*\*\s*open", bloom_src) is None
        and bloom_src.count("rotate(${p.a.toFixed(2)})") >= 4
        and bloom_src.count('data-angle') >= 4
        and "'data-part': 'petal'" in bloom_src and "'data-part': 'tepal'" in bloom_src
        and "'data-part': 'ray'" in bloom_src and "data-whorl" in bloom_src,
        f"fixedRot={bloom_src.count('rotate(${p.a.toFixed(2)})')}",
    )
    check(
        "bloom.js 裂缝为弧形分叉路径（无旧直线 X 路径 M150,207 L142.5,203.5），土堆 clipPath 共用 MOUND_D 且裂缝组挂 clip-path，导出 FOLIAGE_PROFILES 与 growthAt",
        "M150,207 L142.5,203.5" not in bloom_src
        and "CRACK_PATHS" in bloom_src and "M145.5,211.6 C" in bloom_src
        and 'id="bl-moundClip"' in bloom_src and "url(#bl-moundClip)" in bloom_src
        and "export function growthAt" in bloom_src and "export const FOLIAGE_PROFILES" in bloom_src,
        "crack/moundClip/foliage/growthAt",
    )
    op_lines = [ln.strip() for ln in bloom_src.splitlines() if "setAttribute('opacity'" in ln]
    check(
        "3.10.16 视觉收尾静态守卫：无旧 SOIL_CRUMBS/cotylFall/cotylDroop/cotylYellow/flowerAppear/gloss/veins；土屑 4 块实色一次性（CRUMB_TRIGGER_N=4.4/CRUMB_FX_DUR=1.42）；五层叶片钩子与 bl-leafHiG；文案「子叶守在茎基」；setAttribute('opacity') 只用于光效（halo/motes）",
        "SOIL_CRUMBS" not in bloom_src
        and "CRUMB_TRIGGER_N = 4.4" in bloom_src and "CRUMB_FX_DUR = 1.42" in bloom_src
        and "class: 'bl-crumb'" in bloom_src
        and "cotylFall" not in bloom_src and "cotylDroop" not in bloom_src
        and "cotylYellow" not in bloom_src and "flowerAppear" not in bloom_src
        and "prof.gloss" not in bloom_src and re.search(r"\bgloss\s*:", bloom_src) is None
        and "prof.veins" not in bloom_src and re.search(r"\bveins\s*:", bloom_src) is None
        and all(c in bloom_src for c in ("bl-leaf__outline", "bl-leaf__base", "bl-leaf__lo", "bl-leaf__light", "bl-leaf__midrib"))
        and "url(#bl-leafHiG)" in bloom_src and "data-layer" in bloom_src
        and "子叶守在茎基" in bloom_src and "子叶慢慢退场" not in bloom_src
        and len(op_lines) >= 3 and all(("halo" in ln or "m.el" in ln) for ln in op_lines),
        f"opLines={op_lines}",
    )
    freeze_ok = re.search(
        r"html\.e2e-stable\s+\.bloom-stage,\s*html\.e2e-stable\s+\.bloom-stage\s*\*,[\s\S]{0,200}?"
        r"transition-property:\s*none\s*!important;[\s\S]{0,120}?transition-duration:\s*0s\s*!important;",
        css_src,
    ) is not None
    old_fx_keyframes = (
        "@keyframes bloom-fx-goldmain", "@keyframes bloom-fx-goldring",
        "@keyframes bloom-fx-bagglow", "@keyframes bloom-fx-bagspark",
        "@keyframes bloom-fx-soilripple", "@keyframes bloom-fx-soilcrumb",
    )
    check(
        "style.css 守卫：保留 html.e2e-stable .bloom-stage 冻帧规则（transition-property none / duration 0s）、花谱剪影滤镜、赏花弹层、4 张常驻 Canvas（粒子/FX/彩蛋寒雀/归心）与 .bloom-heart-canvas z13305、reduced-motion 静止规则；旧 .bloom-fx-* 键帧全部移除",
        freeze_ok
        and ".bloom-book__art--silhouette svg" in css_src and "grayscale(1)" in css_src
        and ".bloom-view__card" in css_src
        and ".bloom-particles-canvas" in css_src and ".bloom-fx-canvas" in css_src
        and ".bloom-eggs-canvas" in css_src and ".bloom-sparrow-canvas" in css_src
        and ".bloom-heart-canvas" in css_src
        and re.search(r"\.bloom-heart-canvas\s*\{[^}]*position:\s*fixed;[\s\S]{0,220}?z-index:\s*13305;", css_src) is not None
        and "@keyframes bloom-fx-" not in css_src
        and all(kf not in css_src for kf in old_fx_keyframes)
        and "html.e2e-stable .bloom-stage--motion .bloom-view" in css_src
        and "prefers-reduced-motion: reduce" in css_src,
        f"freeze={freeze_ok}",
    )
    check(
        "style.css 守卫（入谱/种子袋/花笺/终局/气泡/新卡/赏花）：无旧 bloomhint/bloom-archive/bloom-seedbag-float/book-dot/chooser/pick/seedfall 样式；无旧 FX 类与键帧（bloom-fx-- / @keyframes bloom-fx- 均已清除）；新样式/keyframes 齐全（贴土种子袋/呼吸/摇袋/袋口、花笺印章、飞卡、书本金环/轻亮/气泡/终局按钮、赏花常驻「赏花 ›」、新卡金边、揭晓、气泡呼吸与卡片轻亮）；白名单放行花笺/书本/种子袋/FX 池/气泡/新卡",
        "bloomhint" not in css_src and "bloom-archive" not in css_src and "bloom-seedbag-float" not in css_src
        and ".bloom-stage__book-dot" not in css_src and ".bloom-stage__chooser" not in css_src
        and ".bloom-book__pick" not in css_src and "bloom-fx--seedfall" not in css_src
        and "bloom-fx-seedfall" not in css_src
        and "bloom-fx--" not in css_src and "@keyframes bloom-fx-" not in css_src
        and ".bloom-stage__reveal" in css_src and "cursor: pointer" in css_src
        and all(sel in css_src for sel in (
            ".bloom-stage__seedbag-btn", ".bloom-stage__archivebtn", ".bloom-stage__note",
            ".bloom-stage__flycard", ".bloom-stage__seedflight", ".bloom-note__stamp",
            ".bloom-stage__book--hit", ".bloom-stage__donebtn",
            ".bloom-stage__book--lit", ".bloom-stage__book-tip",
            ".bloom-book__go", ".bloom-book__card--new",
        ))
        and all(kf in css_src for kf in (
            "@keyframes bloom-seedbag-breathe", "@keyframes bloom-seedbag-shake", "@keyframes bloom-seedbag-mouth",
            "@keyframes bloom-note-in", "@keyframes bloom-book-hit", "@keyframes bloom-book-ring",
            "@keyframes bloom-book-tip-breathe", "@keyframes bloom-book-new",
        ))
        and all(wl in css_src for wl in (
            "html.e2e-stable .bloom-stage--motion .bloom-stage__note--show",
            "html.e2e-stable .bloom-stage--motion .bloom-stage__book--hit",
            "html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn.is-shaking .bloom-seedbag__bag",
            "html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn.is-opening .bloom-seedbag__mouth",
            "html.e2e-stable .bloom-stage--motion .bloom-stage__book-tip--in",
            "html.e2e-stable .bloom-stage--motion .bloom-book__card--new",
        ))
        and "html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn:not(.is-shaking):not(.is-opening) .bloom-seedbag__bag" in css_src,
        "css new selectors/keyframes/whitelist",
    )
    with open(os.path.join(ROOT, "supabase", "migration-bloom-gameplay.sql"), encoding="utf-8") as f:
        base_sql = f.read()
    with open(os.path.join(ROOT, "supabase", "migration-bloom-species-expand.sql"), encoding="utf-8") as f:
        expand_sql = f.read()
    sql_rows = {}
    for sql_src in (base_sql, expand_sql):
        for key, name, order in re.findall(r"\('([a-z0-9_]+)',\s*'([^']+)',\s*(\d+)\)", sql_src):
            sql_rows[key] = (name, int(order))
    expand_code = re.sub(r"--[^\n]*", "", expand_sql)
    expand_keys = re.findall(r"\('([a-z0-9_]+)',\s*'[^']+',\s*(\d+)\)", expand_code)
    check(
        "SQL 花种目录一致性：两个迁移合计 30 行（初始 5 行 sort_order 1..5 + 扩充 25 行 sort_order 6..30），species_key 顺序与 SPECIES_ORDER 一致、中文名与 SPECIES_META 一致；扩充文件只含 INSERT + ON CONFLICT DO NOTHING（幂等、不改表结构/RPC、不改现有 5 行）",
        len(sql_rows) == 30
        and sorted(sql_rows.items(), key=lambda kv: kv[1][1]) == [(s_, (SPECIES_META[s_][0], i + 1)) for i, s_ in enumerate(SPECIES_ORDER)]
        and expand_code.count("INSERT INTO bloom_species") == 1
        and "ON CONFLICT (species_key) DO NOTHING" in expand_code
        and len(expand_keys) == 25
        and expand_keys == [(s_, str(i + 6)) for i, s_ in enumerate(NEW_SPECIES)]
        and re.search(r"\b(CREATE|ALTER|DROP|DELETE|UPDATE|TRUNCATE|REPLACE)\b", expand_code) is None,
        f"sqlRows={len(sql_rows)} expand={len(expand_keys)} extra={[s_ for s_ in sql_rows if s_ not in SPECIES_META]}",
    )
    with open(os.path.join(ROOT, "supabase", "migration-bloom-terminal-cleanup.sql"), encoding="utf-8") as f:
        cleanup_sql = f.read()
    cleanup_code = re.sub(r"--[^\n]*", "", cleanup_sql)
    cleanup_rpcs = re.findall(r"CREATE OR REPLACE FUNCTION\s+(bloom_[a-z_]+)\s*\(", cleanup_code)
    cleanup_rpc_code = cleanup_code[cleanup_code.find("CREATE OR REPLACE FUNCTION"):]
    check(
        "终局清理迁移 SQL 守卫：DROP 旧 RPC bloom_choose_species(TEXT)/bloom_mark_book_seen()、删 bloom_wallet.book_seen_at、choosing→done 并重建 phase check('planted','seedbag','done')、重建 6 个 RPC、仅 GRANT 这 6 个；6 个 RPC 代码体（去注释）无 choosing/newUnlock/book_seen_at 残留，含 empty_pool 与 book 排序",
        "DROP FUNCTION IF EXISTS bloom_choose_species(TEXT);" in cleanup_code
        and "DROP FUNCTION IF EXISTS bloom_mark_book_seen();" in cleanup_code
        and "ALTER TABLE bloom_wallet DROP COLUMN IF EXISTS book_seen_at;" in cleanup_code
        and "UPDATE bloom_state SET phase = 'done' WHERE phase = 'choosing';" in cleanup_code
        and "CHECK (phase IN ('planted', 'seedbag', 'done'))" in cleanup_code
        and sorted(cleanup_rpcs) == sorted([
            "bloom_get_state", "bloom_daily_login", "bloom_todo_reward",
            "bloom_feed", "bloom_archive", "bloom_open_seedbag",
        ])
        and cleanup_code.count("GRANT EXECUTE ON FUNCTION bloom_") == 6
        and "REVOKE ALL ON FUNCTION bloom_" in cleanup_code
        and cleanup_rpc_code != ""
        and "choosing" not in cleanup_rpc_code
        and "newUnlock" not in cleanup_rpc_code
        and "book_seen_at" not in cleanup_rpc_code
        and "empty_pool" in cleanup_rpc_code
        and "ORDER BY b.unlocked_at ASC, b.species ASC" in cleanup_rpc_code,
        f"rpcs={cleanup_rpcs} grants={cleanup_code.count('GRANT EXECUTE ON FUNCTION bloom_')} "
        f"residualChoosing={'choosing' in cleanup_rpc_code} residualNewUnlock={'newUnlock' in cleanup_rpc_code} "
        f"residualSeen={'book_seen_at' in cleanup_rpc_code}",
    )

    # ===== 2026-12-24 花房改版静态守卫 =====
    with open(os.path.join(ROOT, "public", "js", "heart-flight.js"), encoding="utf-8") as f:
        heart_src = f.read()
    with open(os.path.join(ROOT, "public", "js", "bloom-canvas-fx.js"), encoding="utf-8") as f:
        canvas_fx_src = f.read()
    with open(os.path.join(ROOT, "public", "js", "messages.js"), encoding="utf-8") as f:
        msg_src = f.read()
    with open(os.path.join(ROOT, "public", "js", "db.js"), encoding="utf-8") as f:
        db_src = f.read()
    with open(os.path.join(ROOT, "public", "js", "bloom-visitor.js"), encoding="utf-8") as f:
        visitor_src = f.read()
    with open(os.path.join(ROOT, "public", "js", "bloom-test-tools.js"), encoding="utf-8") as f:
        test_tools_src = f.read()
    with open(os.path.join(ROOT, "public", "index.html"), encoding="utf-8") as f:
        html_src = f.read()

    redesign_tokens = (
        "'bloom-changes'", "'bloom-gift-changes'", "'bloom_gifts'",
        "careEvents", "outgoingUnopened", "sentToday", "incoming", "received",
        "bloomSendGift", "bloomAcceptGift", "bloom-book__gifted", " 送的",
        "escapeHtml(from.name)", "送 ta 一朵", "收 下", "也送 ta 一朵",
        "送一朵花", "再想想", "送出去", "今天还可送 1 朵", "现在送不了",
        "没有这朵花", "这朵花还没盛开呢", "今天已经送过一朵啦，明天再来",
        "ta 还有一朵没拆，等 ta 拆开这朵再送吧",
        "给花喂了 1 滴水", "给花施了 1 份花肥", "浇了水", "施了肥",
        "careTimeLabel", "mergeCareEvents", "CARE_MERGE_WINDOW_MS",
        "刚刚", "分钟前", "小时前", "昨天", "天前",
        "星星眨了下眼。", "trackEggClick",
        "bloom-egg--sparrow", "bloom-egg-prop", "bloom-egg-prop--branch", "寒雀",
        "bloom-sparrow__tail", "bloom-sparrow__wing-fold", "bloom-sparrow__wings", "bloom-sparrow__snow",
        "bloom-sparrow-canvas", "bloom-branch__snow", "is-canvas-fly",
        "./bloom-canvas-fx.js", "createBloomCanvasFxKit", "SPARROW_FLY_MS",
        "setMotion(motion)", "s.fx.tick(", "s.fx.playFeed(", "s.fx.playGlow(", "s.fx.playSeedBagOpen(",
        "s.fx.buildParticles(", "s.fx.resetAll(", "s.fx.clearFx(", "window.__bloomCanvasFx",
        "particlesCanvas", "eggsCanvas", "sparrowCanvas", "fxCanvas",
        "makeCanvasVisitorFx", "setBloomVisitorFx(makeCanvasVisitorFx(s))", "s.closing",
        "./bloom-visitor.js", "export function setBloomVisitorFx", "DEFAULT_VISITOR_FX", "visitorFxCall",
        "VISITOR_KINDS", "VISITOR_LEAVE_LINES", "visitorPresentKind", "visitorWarmthOf",
        "visitorWarmthAria", "visitorWarmthLine", "visitorReleaseHint",
        "VISITOR_FIREFLY_SPOTS", "buildAmbientFireflies", "bloom-ambient-layer", "bloom-ambient-firefly",
        "bloom-warmth-layer", "bloom-warmth--", "bloom-warmth__glow", "buildWarmthEl", "syncWarmth",
        "if (!(isTestChannel() && isTestEnv())) return;",
        "is-arrive", "BFLY_FLOAT_OPTS", "SPARROW_FEATHER_OPTS", "bloom-float--", "feather",
        "暂时注释（待恢复，2026-12-27 业主决定）",
        "startVisitorLeave", "releaseVisitorOnServer", "onWarmthClick", "bloomReleaseVisitor",
        "is-leaving", "trackEggClick(s, 'warmth')",
        "giftBlockCode", "'not_bloomed'", "'daily_limit'", "'unopened'", "'no_partner'", "'unavailable'",
        "bloom_gift_sheet_opened", "bloom_gift_sent", "bloom_gift_viewed", "bloom_gift_accepted",
        "bloom_egg_clicked", "'gift_reveal'", "'showcase'", "eggClickedTypes",
        "STAR_SEED = 20261224", "Math.abs(x - 73) < 10 && Math.abs(y - 14) < 9",
        "bloom-scene", "bloom-scene__orb", "bloom-scene__clouds", "bloom-scene__scrim", "bloom-star",
        "bloom-clouds__g--dawn", "bloom-clouds__g--day", "bloom-clouds__g--dusk", 'data-role="clouds"',
        "bloom-particles-canvas", "bloom-eggs-canvas", "bloom-fx-canvas",
        "bloom-egg", "bloom-care__ticker", "bloom-sig",
        "bloom-float", "bloom-sheet", "bloom-gift", "bloom-floats",
        "bloom-motion", "bloom-egg--butterfly", "bloom-egg--firefly", "type === 'snow'",
        "prefers-reduced-motion",
    )
    redesign_absent = ("bindSvgPointer", "sv -= 7.5", "节日", "天气", "节气", "碰一碰",
                       "bloom-festival", "bloom-weather", "bloom-sparrow-fly", "bloom-sparrow-flap",
                       "EGG_RESPAWN_MS", "scheduleEggRespawn", "is-respawn",
                       "bloom-sparrow-snow-in",
                       "startSparrowFx", "stopSparrowFx", "bloom-flyer", "bloom-fly-petal",
                       "bloom-heart-petal", "fly-dot", "bloom-particle--", "bloom-fx--")
    redesign_missing = [t for t in redesign_tokens if t not in bloom_src]
    redesign_found = [t for t in redesign_absent if t in bloom_src]
    check(
        "花房改版静态守卫（bloom.js）：无节日/实时天气/节气/「碰一碰」/旧拖动痕迹（无 bindSvgPointer、无 sv -= 7.5、无旧 DOM 寒雀 bloom-sparrow-fly/flap）；无 18 秒重生残留（EGG_RESPAWN_MS/scheduleEggRespawn/is-respawn/bloom-sparrow-snow-in）；无旧飞心 DOM（bloom-flyer/bloom-fly-petal/bloom-heart-petal/fly-dot）；无旧 DOM 粒子/FX 类（bloom-particle--/bloom-fx--）；四时场景/来访者（setBloomVisitorFx 钩子、DEFAULT_VISITOR_FX、visitorFxCall、VISITOR_LEAVE_LINES/visitorPresentKind/visitorWarmthOf/visitorWarmthLine/visitorReleaseHint、氛围光点层与余温层、syn"
        "cWarmth/startVisitorLeave/releaseVisitorOnServer/onWarmthClick、is-leaving、warmth 埋点）/照料轮播与署名（浇了水/施了肥 + 展示层合并 mergeCareEvents）/送花面板/收花卡/花谱礼物标/双频道/降级关键字齐全；Canvas 动效已迁至 bloom-canvas-fx.js 并在 bloom.js 接入（./bloom-canvas-fx.js、createBloomCanvasFxKit、SPARROW_FLY_MS、4 张常驻画布 particlesCanvas/eggsCanvas/sparrowCanvas/fxCanvas、setMotion(motion)、s.fx.tick/playFeed/playGlow/playSeedBagOpen/buildParticles/resetAll/clearFx、window.__bloomCanvasFx、makeCanvasVisitorFx、s.closing）；"
        "含送花拦截文案与 reason 枚举、花礼 4 事件与彩蛋点击埋点、5 个时间桶、STAR_SEED 与顶栏避让坐标，所有显示名走 escapeHtml(from.name)；花瓣/羽毛浮粒调用与 BFLY_FLOAT_OPTS/SPARROW_FEATHER_OPTS 已暂时注释（待恢复，2026-12-27 业主决定），spawnFloats 的 petal/feather 分支保留；余温交互/图标仅测试渠道 + 测试环境保留（syncWarmth 首行 isTestChannel() && isTestEnv() 门禁，生产渠道/生产环境关闭）",
        not redesign_missing and not redesign_found
        and re.search(r"^\s*spawnFloats\([^\n]*(?:'petal'|'feather')", bloom_src, re.M) is None,
        lambda: f"missing={redesign_missing} found={redesign_found}",
    )
    visitor_tokens = (
        "export const VISITOR_KINDS", "'butterfly', 'firefly', 'sparrow'",
        "export const VISITOR_NAMES", "export function visitorName",
        "export function visitorSlotVisible", "export const VISITOR_LEAVE_LINES", "export function visitorLeaveLine",
        "export function visitorWarmthAria", "export function visitorWarmthLine",
        "export function visitorReleaseHint", "export function visitorWarmthHint",
        "export function visitorPresentKind", "export function visitorWarmthOf",
        "'蝴蝶扇了扇翅膀，飞走了。'", "'萤火虫亮了一下，像一句没说出口的话。'", "'夜色里的一小盏灯。'",
        "'寒雀抖了抖翅膀，飞走了。'", "'它把冬天叫醒了。'", "'啾的一声，雪从枝头落下。'",
        "蝴蝶留下的花瓣", "萤火虫留下的微光", "寒雀留下的羽毛",
    )
    visitor_absent = ("document.", "window.", "fetch(", "XMLHttpRequest", "setTimeout(", "setInterval(",
                      "requestAnimationFrame(", "Math.random", "console.", "localStorage", "import ", "export default")
    visitor_missing = [t for t in visitor_tokens if t not in visitor_src]
    visitor_found = [t for t in visitor_absent if t in visitor_src]
    check(
        "来访者纯逻辑静态守卫（bloom-visitor.js）：导出 VISITOR_KINDS/VISITOR_NAMES/visitorName/visitorSlotVisible/VISITOR_LEAVE_LINES（三句×三种：蝴蝶/萤火虫/寒雀）/visitorLeaveLine/visitorWarmthAria/visitorWarmthLine/visitorReleaseHint/visitorWarmthHint/visitorPresentKind/visitorWarmthOf；不读 DOM/不访问 window/不发请求/无计时器/Math.random/console/localStorage/import",
        not visitor_missing and not visitor_found,
        lambda: f"missing={visitor_missing} found={visitor_found}",
    )
    care_once_missing = [t for t in ("function startCareOnce", "careStarted", "startCareOnce(s)") if t not in bloom_src]
    care_dot_residual = [t for t in ("bloom-care__dot", "bloom-sig__dot", 'data-role="sigDot"', "sigDot", "function renderCare") if t in bloom_src]
    check(
        "照料一次性轮播与无圆点静态守卫（bloom.js）：存在 startCareOnce 与 careStarted 一次性门闩；已无 renderCare 循环、已不再引用 bloom-care__dot/bloom-sig__dot/sigDot；署名浮条模板仅余 sigText",
        not care_once_missing and not care_dot_residual
        and 'data-role="sig" aria-live="polite"><span data-role="sigText"></span></div>' in bloom_src
        and "if (s.careIdx >= list.length - 1)" in bloom_src
        and "paintCareEvent(s, null)" in bloom_src,
        lambda: f"missing={care_once_missing} residual={care_dot_residual}",
    )
    testreset_expr = 'isTestChannel() ? \'<button class="bloom-stage__testreset" data-role="testReset"'
    check(
        "花房改版静态守卫（测试重置按钮）：保留精确表达式 isTestChannel() ? '<button class=\"bloom-stage__testreset\" data-role=\"testReset\"（测试渠道专用，非测试渠道不渲染）",
        testreset_expr in bloom_src,
        f"has={testreset_expr in bloom_src}",
    )
    test_tools_required = (
        "export const TEST_SCENE_STORAGE_KEY = 'bloom_test_scene'",
        "export function readTestSceneOverride",
        "export function resetTestSceneOverride",
        "export function mountBloomTestTools",
        "isTestChannel() && isTestEnv()",
        "db.bloomVisitorTestSet",
        "testSceneToggle",
        "testPanel",
        "data-test-kind",
        "aria-pressed",
        "发布生产前",
        "勿删除",
        "蝴蝶 春夏非夜 / 萤火虫 夏秋夜 / 寒雀 冬非夜",
        "const WARMTH_ITEMS",
        "['余温', 'warmth', WARMTH_ITEMS]",
        "模拟另一伴放走${item.label}",
        "余温行模拟另一伴放走（点舞台余温读带名字的话）",
        "function resolvePartnerId",
        "releasedBy: partnerId",
        "releasedAt: new Date().toISOString()",
        "模拟另一伴放走失败，请重试",
        "未找到另一伴账号，无法模拟",
        "next[kind] = val === 'auto' ? '' : val;",
    )
    test_tools_absent = ("setInterval(", "console.error", "fetch(", "XMLHttpRequest", "Math.random")
    test_tools_missing = [t for t in test_tools_required if t not in test_tools_src]
    test_tools_found = [t for t in test_tools_absent if t in test_tools_src]
    bloom_tools_required = (
        "from './bloom-test-tools.js'",
        "typeof readTestSceneOverride === 'function'",
        "typeof mountBloomTestTools === 'function'",
        "applyTestVisitorSnapshot",
        "[测试渠道专用·花房测试工具]",
        "getPartnerId: () =>",
        "getUserId: () =>",
        "typeof getBloomPartnerId === 'function'",
        "typeof getBloomUserId === 'function'",
    )
    bloom_tools_missing = [t for t in bloom_tools_required if t not in bloom_src]
    db_tools_required = (
        "async bloomVisitorTestSet(kind = null, opts = {})",
        "if (!IS_TEST_CHANNEL) throw new Error('测试访客切换仅在测试通道可用');",
        "bloom_visitor_test_set",
        "p_released_by: releasedBy",
        "p_released_at: releasedAt",
        "opts.releasedBy / opts.releasedAt",
    )
    db_tools_missing = [t for t in db_tools_required if t not in db_src]
    css_tools_required = (
        "[测试渠道专用·花房测试工具]",
        ".bloom-testctl__toggle",
        ".bloom-testctl[hidden]",
        '.bloom-testctl__chip[aria-pressed="true"]',
        "发布生产前注释本区块即可，勿删除",
    )
    css_tools_missing = [t for t in css_tools_required if t not in css_src]
    check(
        "测试渠道专用花房测试工具静态守卫（bloom-test-tools.js / bloom.js / db.js / style.css）：双重门禁 isTestChannel() && isTestEnv()；导出 TEST_SCENE_STORAGE_KEY='bloom_test_scene'/readTestSceneOverride/resetTestSceneOverride/mountBloomTestTools；访客 chip 走 db.bloomVisitorTestSet（db.js 有 IS_TEST_CHANNEL 兜底 + bloom_visitor_test_set，生产包发请求前拒绝）；新增余温行（蝴蝶/萤火虫/寒雀 模拟另一伴放走：resolvePartnerId + getPartnerId/getUserId + db.bloomVisitorTestSet(kind, { releasedBy, releasedAt }) → p_released_by/p_released_at）；面板角色 testSceneToggle/testPanel/data-test-kind/aria-pressed 与访客条件/余温提示齐全；无 setInterval/console.error/fetch/XHR/Math.random；bloom.js 以 typeof 兜底并保留 [测试渠道专用·花房测试工具] 标记块（注释 import 即可停用）；style.css 带标记块与样式（hidden/aria-pressed）；注释声明发布生产前注释且勿删除",
        not test_tools_missing and not test_tools_found and not bloom_tools_missing
        and not db_tools_missing and not css_tools_missing,
        lambda: f"toolsMissing={test_tools_missing} toolsFound={test_tools_found} bloomMissing={bloom_tools_missing} "
                f"dbMissing={db_tools_missing} cssMissing={css_tools_missing}",
    )
    tracks_found = re.findall(r"track\('([a-z0-9_]+)'", bloom_src)
    tracks_expect = sorted([
        "bloom_opened", "bloom_closed", "bloom_fed", "bloom_archived",
        "bloom_seedbag_opened", "bloom_book_opened", "bloom_showcase_viewed",
        "bloom_showcase_replayed", "bloom_gift_sheet_opened", "bloom_gift_sent",
        "bloom_gift_viewed", "bloom_gift_accepted", "bloom_egg_clicked",
    ])
    check(
        "F-23 养花埋点静态守卫：bloom.js 仅 13 个养花主动事件（opened/closed/fed/archived/seedbag_opened/book_opened/showcase_viewed/showcase_replayed + 花礼 4 事件 gift_sheet_opened/gift_sent/gift_viewed/gift_accepted + egg_clicked），无其它 track",
        sorted(set(tracks_found)) == tracks_expect,
        lambda: f"tracks={sorted(set(tracks_found))}",
    )

    heart_required = (
        "export function flyToHeart", "export function pulseHeart",
        "export function prefersReducedMotion",
        "FLIGHT_MS = 950", "TRAIL_MS = 780", "BURST_MS = 760", "PULSE_MS = 600", "DPR_MAX = 2.5",
        "FLOWER_PATH", "makeCubicBezierEase", "function makeArc",
        "'bloom-heart-canvas'", "function ensureLayer", "fitLayer",
        "function drawFlight", "function drawSparks", "function spawnHeartBurst", "function stepLayer",
        "Path2D(", "const count = 5;", "delay: 72 + i * 80",
        "'heart-motion'", "'heart-flat'",
        "pulseHeart(f.heart, f.kind === 'flower' ? 'motion' : undefined)",
        "pulseHeart(heart, kind === 'flower' ? 'flat' : undefined)",
        "window.__bloomHeartFlight", "reducedSkips", "lastBurst",
    )
    heart_absent = ("bloom-flyer", "bloom-fly-petal", "bloom-heart-petal", "fly-dot")
    heart_missing = [t for t in heart_required if t not in heart_src]
    heart_found = [t for t in heart_absent if t in heart_src]
    check(
        "归心弧线 Canvas 覆盖层 heart-flight.js：导出 flyToHeart/pulseHeart/prefersReducedMotion；单张 fixed 全视口 .bloom-heart-canvas（body 直挂、pointer-events none、z13305，仅飞行/散瓣时跑单时钟 rAF 并结束清屏）；0.95s 三次贝塞尔飞行（FLIGHT_MS=950）+ 2 片尾迹（TRAIL_MS=780、延迟 72/152ms）+ 到达 5 瓣散开（BURST_MS=760、count=5）+ 0.6s 心跳（PULSE_MS=600）；花礼=Path2D 五瓣小花 + heart-motion，note=柔光点；降级 heart-flat 不建飞心（reducedSkips）/ 中途关动效立即到达；旧 DOM 飞心类（bloom-flyer/bloom-fly-petal/bloom-heart-petal/fly-dot）已清除；无 setInterval/console.error",
        not heart_missing and not heart_found
        and re.search(r"\bsetInterval\s*\(", heart_src) is None
        and "console.error" not in heart_src,
        lambda: f"missing={heart_missing} found={heart_found}",
    )

    canvas_fx_required = (
        "export function createBloomCanvasFxKit",
        "SPARROW_FLY_MS = 1850", "SPARROW_ART", "SPARROW_COLORS", "SPARROW_SPEED_KEYS",
        "sparrowProgressAt", "sparrowWingPose", "sparrowPoseAt", "drawSparrowParts",
        "SPARROW_IDLE_ROT_KEYS", "SPARROW_IDLE_TAIL_KEYS", "SPARROW_BLINK_KEYS",
        "Path2D(", "__bloomSparrowFx",
        "buildParticles", "envPool", "drawEnvParticle", "tickEnv",
        "snow: { far: [3.8, 3.8, 0.36], near: [6.6, 6.6, 0.62] }", "ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.1)", "g.addColorStop(0.56, 'rgba(223,233,243,0.56)')",
        "BFLY_FLY_MS = 2050", "butterflyAppear", "butterflyLeave",
        "bflyAirPoint", "bflyCollectPerches", "sampleSolidSpots", "bflyStartWander",
        "fireflyApplyDrift", "fireflyBurst", "fireflyClearAmbient", "fireflySettleStatic",
        "--fx-x", "--fx-y",
        "playFeed", "playGlow", "playSeedBagOpen",
        "drawWaterDrop", "drawWaterSplash", "drawRipple",
        "drawGoldMain", "drawGoldGrain", "drawGoldRing", "drawGoldSpark",
        "drawBagGlow", "drawBagSpark", "drawSoilRipple", "drawSoilCrumb",
        "function debug()", "paintEggsStatic", "resetAll", "eggForceGone",
        "sparrowAppear", "sparrowLeave", "sparrowForceRemove",
        "fireflyAdd", "fireflyRemove", "setMotion",
        "lastFeed", "lastSeedbag", "publicFxItem", "resetFxLog",
    )
    canvas_fx_absent = (
        "setInterval(", "console.error", "document.createElement", "localStorage",
        "fetch(", "XMLHttpRequest", "innerHTML",
        "EGG_RESPAWN_MS", "scheduleEggRespawn", "is-respawn", "import ",
        "rgba(86, 120, 160, 0.98)", "rgba(134,164,198,", "snow: { far: [5.4, 5.4, 0.66]",
    )
    canvas_fx_missing = [t for t in canvas_fx_required if t not in canvas_fx_src]
    canvas_fx_found = [t for t in canvas_fx_absent if t in canvas_fx_src]
    check(
        "Canvas 动效运行时静态守卫（bloom-canvas-fx.js）：导出 createBloomCanvasFxKit；环境粒子风场（buildParticles/envPool/drawEnvParticle/tickEnv；春 6 花瓣不变，冬雪按业主反馈恢复 #250 原版：远 [3.8,3.8,0.36]/近 [6.6,6.6,0.62]、createRadialGradient(0,0,0,0,0,r*2.1) 白芯渐变，无冷蓝描边/冷色晕）；蝴蝶（BFLY_FLY_MS=2050、butterflyAppear/Leave、bflyAirPoint、bflyCollectPerches/sampleSolidSpots/bflyStartWander）；萤火虫 DOM+CSS 光点共享帧漂移（fireflyApplyDrift）、点击从当前偏移起爆（--fx-x/--fx-y、fireflyBurst）、环境光点静态化（fireflySettleStatic/fireflyClearAmbient）；寒雀统一 Canvas（SPARROW_FLY_MS=1850、Path2D、SPARROW_ART/COLORS/SPEED_KEYS、sparrowProgressAt/WingPose/PoseAt/drawSparrowParts、待机/尾羽/眨眼键、sparrowAppear/Leave/ForceRemove、__bloomSparrowFx）；花房 FX 池（playFeed/playGlow/playSeedBagOpen 与各自绘制函数、lastFeed/lastSeedbag/publicFxItem/resetFxLog）；静态降级帧（paintEggsStatic/resetAll/eggForceGone）；无 setInterval/console.error/DOM 创建/localStorage/网络/innerHTML/18s 重生/ES import（Math.random 仅用于表现层抖动）",
        not canvas_fx_missing and not canvas_fx_found,
        lambda: f"missing={canvas_fx_missing} found={canvas_fx_found}",
    )
    msg_required = (
        "from './heart-flight.js'", "export function setGiftBell",
        "giftBell && typeof giftBell.onOpen === 'function'",
        "bellEl.dataset.kind = hasGift ? 'flower' : 'note'",
        "`收到${fromName}送的一朵${spName}`",
        "`ta 给你留了 ${incoming.length} 条话`",
        "flyToHeartShared(fromEl, { kind: 'note', done })",
    )
    msg_missing = [t for t in msg_required if t not in msg_src]
    html_ok = all(t in html_src for t in ("note-bell__heart-shape", "note-bell__flower-shape", 'id="noteBell"'))
    db_required = ("bloomSendGift", "bloomAcceptGift", "bloom_send_gift", "bloom_accept_gift",
                   "p_species", "p_recipient_id", "p_gift_id")
    db_missing = [t for t in db_required if t not in db_src]
    check(
        "心意双形态与共享飞心静态守卫：messages.js 复用 heart-flight.js 且花礼优先（giftBell.onOpen）、data-kind=flower/note、aria 文案含花名/条数；index.html 双 shape；db.js 新增 bloomSendGift/bloomAcceptGift RPC 封装",
        not msg_missing and html_ok and not db_missing,
        lambda: f"msgMissing={msg_missing} htmlOk={html_ok} dbMissing={db_missing}",
    )

    rm_new_a = css_src.find("@media (prefers-reduced-motion: reduce) {\n  .bloom-sheet,")
    rm_new_seg = css_src[rm_new_a:] if rm_new_a >= 0 else ""
    heart_canvas_block = (
        ".bloom-heart-canvas {\n"
        "  position: fixed;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n"
        "  display: block;\n  margin: 0;\n  pointer-events: none;\n  z-index: 13305;\n}"
    )
    particles_canvas_block = (
        ".bloom-particles-canvas {\n"
        "  position: absolute;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n"
        "  display: block;\n  pointer-events: none;\n}"
    )
    fx_canvas_block = (
        ".bloom-fx-canvas {\n"
        "  position: absolute;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n"
        "  display: block;\n  pointer-events: none;\n  z-index: 3;\n}"
    )
    eggs_sparrow_canvas_block = (
        ".bloom-eggs-canvas,\n.bloom-sparrow-canvas {\n"
        "  position: absolute;\n  inset: 0;\n  width: 100%;\n  height: 100%;\n"
        "  display: block;\n  pointer-events: none;\n}"
    )
    firefly_burst_a = css_src.find("@keyframes bloom-firefly-burst")
    firefly_burst_b = css_src.find("@keyframes bloom-branch-shake", firefly_burst_a)
    firefly_burst_seg = css_src[firefly_burst_a:firefly_burst_b] if 0 <= firefly_burst_a < firefly_burst_b else ""
    css_scene_checks = [
        ("top-z9", re.search(r"\.bloom-stage__top\s*\{[^}]*z-index:\s*9\b", css_src) is not None),
        ("garden-z2", re.search(r"\.bloom-stage__garden\s*\{[^}]*z-index:\s*2\b", css_src) is not None),
        ("info-z6-pad22", re.search(r"\.bloom-stage__info\s*\{[^}]*z-index:\s*6\b[^}]*padding-left:\s*22px", css_src) is not None),
        ("svg-cursor-default", re.search(r"\.bloom-stage\s+\.bloom-stage__svg\s*\{[^}]*cursor:\s*default", css_src) is not None),
        ("scene-z0", re.search(r"\.bloom-scene\s*\{[^}]*z-index:\s*0\b", css_src) is not None),
        ("star-z4", re.search(r"\.bloom-star-layer\s*\{[^}]*z-index:\s*4\b", css_src) is not None),
        ("egg-z5", re.search(r"\.bloom-egg-layer\s*\{[^}]*z-index:\s*5\b", css_src) is not None),
        ("particles-72%", re.search(r"\.bloom-particles\s*\{[^}]*height:\s*72%", css_src) is not None),
        ("sheet-z13100", re.search(r"\.bloom-sheet\s*\{[^}]*z-index:\s*13100\b", css_src) is not None),
        ("gift-z13200", re.search(r"\.bloom-gift\s*\{[^}]*z-index:\s*13200\b", css_src) is not None),
        ("heart-canvas", heart_canvas_block in css_src),
        ("particles-canvas", particles_canvas_block in css_src),
        ("fx-canvas", fx_canvas_block in css_src),
        ("eggs-sparrow-canvas", eggs_sparrow_canvas_block in css_src
         and ".bloom-eggs-canvas { z-index: 1; }" in css_src
         and ".bloom-egg-layer .bloom-egg-prop { z-index: 1; }" in css_src
         and ".bloom-egg-layer .bloom-sparrow-canvas { z-index: 2; }" in css_src
         and ".bloom-egg-layer .bloom-egg { z-index: 3; }" in css_src),
        ("sun-glow-dawn", re.search(r'\.bloom-stage\[data-time="dawn"\] \.bloom-scene__orb\s*\{[^}]*left:\s*18\.5%;[^}]*top:\s*61%;[^}]*width:\s*330px;[^}]*height:\s*176px;[^}]*box-shadow:\s*none;', css_src) is not None),
        ("sun-glow-day", re.search(r'\.bloom-stage\[data-time="day"\] \.bloom-scene__orb\s*\{[^}]*left:\s*76%;[^}]*top:\s*15%;[^}]*width:\s*212px;[^}]*height:\s*212px;[^}]*box-shadow:\s*none;', css_src) is not None),
        ("sun-glow-dusk", re.search(r'\.bloom-stage\[data-time="dusk"\] \.bloom-scene__orb\s*\{[^}]*left:\s*18%;[^}]*top:\s*61\.5%;[^}]*width:\s*350px;[^}]*height:\s*184px;[^}]*box-shadow:\s*none;', css_src) is not None),
        ("no-sun-disk-shadow", "rgba(255, 174, 112, 0.78)" not in css_src and "255, 171, 108" not in css_src
         and re.search(r'\.bloom-stage\[data-time="night"\] \.bloom-scene__orb\s*\{[^}]*box-shadow:\s*none;', css_src) is not None),
        ("no-daypart-orb-vars", re.search(r'\.bloom-stage\[data-time="(?:dawn|day|dusk)"\]\s*\{[^}]*--orb-', css_src) is None),
        ("night-orb-vars", re.search(r'\.bloom-stage\[data-time="night"\]\s*\{[^}]*--orb-x:\s*73%;[^}]*--orb-y:\s*14%;[^}]*--orb-size:\s*58px;', css_src) is not None),
        ("clouds-css", all(x in css_src for x in (
            ".bloom-scene__clouds {\n  position: absolute;\n  inset: 0;\n}",
            ".bloom-clouds__g { opacity: 0; transition: opacity 0.6s ease; }",
            '.bloom-stage[data-time="dawn"] .bloom-clouds__g--dawn,',
            '.bloom-stage[data-time="day"] .bloom-clouds__g--day,',
            '.bloom-stage[data-time="dusk"] .bloom-clouds__g--dusk { opacity: 1; }',
        )) is not False),
        ("clouds-degrade", ".bloom-stage:not(.bloom-stage--motion) .bloom-clouds__g," in css_src),
        ("night-moon-mask", css_src.count("radial-gradient(circle at 43px 19px, transparent 0, transparent 29px, #000 31px)") >= 2),
        ("ambient-dawn", '.bloom-stage[data-time="dawn"] .bloom-stage__ambient { filter: sepia(0.14) brightness(1.02); }' in css_src),
        ("ambient-dusk", '.bloom-stage[data-time="dusk"] .bloom-stage__ambient { filter: sepia(0.25) saturate(1.05); }' in css_src),
        ("ambient-night", '.bloom-stage[data-time="night"] .bloom-stage__ambient { filter: brightness(0.72) saturate(0.7) hue-rotate(188deg); }' in css_src),
        ("night-summer-sky", "--sky-top: #27335a;" in css_src),
        ("night-winter-sky", "--sky-top: #34405f;" in css_src),
        ("season-spring", '[data-season="spring"]' in css_src),
        ("season-summer", '[data-season="summer"]' in css_src),
        ("season-autumn", '[data-season="autumn"]' in css_src),
        ("season-winter", '[data-season="winter"]' in css_src),
        ("egg-prop-abs", re.search(r"\.bloom-egg-prop\s*\{[^}]*position:\s*absolute;[^}]*pointer-events:\s*none;", css_src) is not None),
        ("branch-pos", re.search(r"\.bloom-egg-prop--branch\s*\{[^}]*right:\s*0;[^}]*top:\s*12\.6%;[^}]*width:\s*174px;[^}]*height:\s*66px;[^}]*transform-origin:\s*100% 50%;", css_src) is not None),
        ("branch-shake", ".bloom-egg-prop--branch.is-shake { animation: bloom-branch-shake 0.6s ease-out both; }" in css_src),
        ("branch-snow", ".bloom-egg-prop--branch.is-shake .bloom-branch__snow {\n  animation: bloom-branch-snow 0.6s ease-in both;\n}" in css_src),
        ("sparrow-size", re.search(r"\.bloom-egg--sparrow\s*\{[^}]*width:\s*64px;[^}]*height:\s*58px;", css_src) is not None),
        ("sparrow-dom-hidden", ".bloom-egg--butterfly .bloom-egg__inner,\n.bloom-egg--sparrow .bloom-egg__inner {\n  visibility: hidden;\n  animation: none;\n}" in css_src),
        ("sparrow-wings-hidden", ".bloom-sparrow__wings { opacity: 0; }" in css_src),
        ("sparrow-snow-base", ".bloom-sparrow__snow {\n  transform-box: fill-box;\n  transform-origin: 50% 60%;\n}" in css_src),
        ("sparrow-snow-no-respawn", ".is-respawn" not in css_src and "bloom-sparrow-snow-in" not in css_src),
        ("sparrow-old-dom-gone", all(x not in css_src for x in (
            ".bloom-sparrow__tail", ".bloom-sparrow__eye",
            "@keyframes bloom-sparrow-idle", "@keyframes bloom-sparrow-tail", "@keyframes bloom-blink",
        )) and re.search(r"\.bloom-egg--sparrow \.bloom-egg__inner\s*\{[^}]*animation:\s*bloom-sparrow-idle", css_src) is None),
        ("sparrow-canvas-fly", all(s_ in css_src for s_ in (
            ".bloom-egg--sparrow.is-canvas-fly { pointer-events: none; }",
            ".bloom-egg--sparrow.is-canvas-fly svg { visibility: hidden; }",
        )) and ".bloom-egg--sparrow.is-canvas-fly .bloom-egg__inner" not in css_src),
        ("sparrow-gone", ".bloom-egg--sparrow.is-gone { display: none; }" in css_src),
        ("sparrow-old-fly-gone", all(x not in css_src for x in (
            "@keyframes bloom-sparrow-fly", "@keyframes bloom-sparrow-flap",
            ".bloom-egg--sparrow.is-fly", ".bloom-sparrow__wing-fold",
        ))),
        ("butterfly-dom", all(s_ in css_src for s_ in (
            ".bloom-egg--butterfly { width: 38px; height: 32px; animation: none; }",
            ".bloom-egg--butterfly.is-fly {\n  animation: none;\n  pointer-events: none;\n}",
            ".bloom-egg--butterfly.is-gone { display: none; }",
        ))),
        ("butterfly-old-gone", all(x not in css_src for x in (
            "@keyframes bloom-bfly-flap", "@keyframes bloom-bfly-away", "@keyframes bloom-hover",
        ))),
        ("firefly-rules", all(s_ in css_src for s_ in (
            ".bloom-egg--firefly { width: 18px; height: 18px; }",
            ".bloom-egg--firefly.is-burst { animation: bloom-firefly-burst 0.6s ease-out both; pointer-events: none; }",
            ".bloom-egg--firefly.is-gone { display: none; }",
        )) and re.search(r"\.bloom-egg--firefly \.bloom-egg__dot \{[\s\S]{0,700}?animation:\s*bloom-firefly-glow var\(--glow-dur, 2\.4s\) ease-in-out var\(--glow-delay, 0s\) infinite;", css_src) is not None),
        ("float-visibility", all(x in css_src for x in (
            ".bloom-float--petal {",
            ".bloom-float--snow {\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: radial-gradient(circle at 35% 35%, #ffffff, #dfe9f3);\n  box-shadow: 0 0 5px 1px rgba(255, 255, 255, 0.72);\n}",
            ".bloom-float--feather {",
            "border: 1px solid rgba(141, 101, 66, 0.82)",
            "width: 40px;\n  height: 40px;\n  margin: -4px 0 0 -4px;",
            ".bloom-warmth svg { display: block; width: 20px; height: 20px; overflow: visible; }",
        )) and "rgba(122, 152, 186, 0.65)" not in css_src),
        ("firefly-burst-vars", bool(firefly_burst_seg)
         and "translate(var(--fx-x, 0px), var(--fx-y, 0px))" in firefly_burst_seg
         and "calc(var(--fx-y, 0px) - 10px)" in firefly_burst_seg),
        ("ambient-firefly", ".bloom-ambient-firefly {\n  position: absolute;\n  width: 18px;\n  height: 18px;\n}" in css_src
         and ".bloom-ambient-firefly > i {" in css_src
         and re.search(r"\.bloom-ambient-firefly > i \{[\s\S]{0,650}?animation:\s*bloom-firefly-glow var\(--glow-dur, 2\.4s\) ease-in-out var\(--glow-delay, 0s\) infinite;[\s\S]{0,120}?opacity:\s*0\.72;", css_src) is not None
         and re.search(r"\.bloom-ambient-firefly\s*\{[^}]*animation:\s*bloom-wander", css_src) is None),
        ("egg-leaving", ".bloom-egg.is-leaving { pointer-events: none; }" in css_src),
        ("ambient-layer", re.search(r"\.bloom-ambient-layer\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;[^}]*z-index:\s*4;[^}]*pointer-events:\s*none;", css_src) is not None),
        ("warmth-layer", re.search(r"\.bloom-warmth-layer\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;[^}]*z-index:\s*7;[^}]*pointer-events:\s*none;", css_src) is not None),
        ("warmth-pos", all(x in css_src for x in (
            ".bloom-warmth--butterfly { left: 24%; top: 38%; }",
            ".bloom-warmth--firefly { left: 84%; top: 48%; }",
            ".bloom-warmth--sparrow { left: 30%; top: 52%; }",
        ))),
        ("warmth-anim", all(x in css_src for x in (
            "animation: bloom-warmth-sway 5.6s ease-in-out infinite;",
            "animation: bloom-warmth-glow 3.2s ease-in-out infinite;",
            ".bloom-warmth.is-pop svg,\n.bloom-warmth.is-pop .bloom-warmth__glow {\n  animation: bloom-warmth-pop 0.65s ease-out both;\n}",
            ".bloom-stage--motion .bloom-warmth.is-arrive::before {\n  animation: bloom-warmth-halo 0.95s ease-out both;\n}",
        ))),
        ("degrade-canvases", ".bloom-stage:not(.bloom-stage--motion) .bloom-particles-canvas,\n.bloom-stage:not(.bloom-stage--motion) .bloom-fx-canvas { display: none; }" in css_src),
        ("degrade-firefly-warmth", all(s_ in css_src for s_ in (
            ".bloom-stage:not(.bloom-stage--motion) .bloom-star::before,\n.bloom-stage:not(.bloom-stage--motion) .bloom-egg--firefly .bloom-egg__dot,\n.bloom-stage:not(.bloom-stage--motion) .bloom-branch__snow,\n.bloom-stage:not(.bloom-stage--motion) .bloom-egg-prop--branch,\n.bloom-stage:not(.bloom-stage--motion) .bloom-ambient-firefly > i,\n.bloom-stage:not(.bloom-stage--motion) .bloom-warmth svg,\n.bloom-stage:not(.bloom-stage--motion) .bloom-warmth__glow,\n.bloom-stage:not(.bloom-stage--motion) .bloom-sig.is-show,\n.bloom-stage:not(.bloom-stage--motion) .bloom-float {\n  animation: none !important;\n}",
            ".bloom-stage:not(.bloom-stage--motion) .bloom-star::before { opacity: 0.9; }",
            ".bloom-stage:not(.bloom-stage--motion) .bloom-egg--firefly .bloom-egg__dot { opacity: 0.9; }",
            ".bloom-stage:not(.bloom-stage--motion) .bloom-ambient-firefly > i { opacity: 0.72; }",
            ".bloom-stage:not(.bloom-stage--motion) .bloom-warmth__glow { opacity: 0.95; }",
            ".bloom-stage:not(.bloom-stage--motion) .bloom-egg--firefly.is-burst { animation: none !important; }",
            ".bloom-stage:not(.bloom-stage--motion) .bloom-sig.is-show {\n  opacity: 1;\n  transform: translate(-50%, 0);\n}",
        )) and ".bloom-stage:not(.bloom-stage--motion) .bloom-egg--sparrow" not in css_src),
    ]
    css_scene_missing = [label for label, ok in css_scene_checks if not ok]
    check(
        "style.css 花房改版守卫（层叠/四时/环境光/粒子/Canvas 层/寒雀/蝴蝶/萤火虫/来访者）：top9 > info6 > garden2，scene0/star4/egg5/info6，ambient(z4)/warmth(z7) 与 info6 分层，sheet13100/gift13200/heart13305；植株 SVG cursor default；粒子容器 height 72%；归心 Canvas fixed 全视口 z13305；4 张常驻 Canvas（.bloom-particles-canvas、.bloom-fx-canvas z3、.bloom-eggs-canvas z1 + .bloom-sparrow-canvas z2 + 彩蛋 z3）；蝴蝶/寒雀 DOM 内层 visibility hidden 无动画、.is-fly 仅 pointer-events none（无旧 keyframes/hover）；"
        "萤火虫 DOM 光点呼吸用变量 --glow-dur/--glow-delay、起爆用 --fx-x/--fx-y 且从当前偏移亮起、环境光点无 bloom-wander 漂移；旧 DOM 寒雀待机/尾羽/眨眼/飞走规则与 keyframes 已移除，.is-canvas-fly 隐藏 SVG；降级隐藏粒子/FX 画布并停萤火虫/枝雪/氛围光点/余温/署名/浮粒动画（含 firefly burst 停动画），寒雀无降级专条（默认静态/无动画）；清晨/白天/黄昏统一无边界天光（330×176@18.5%/61%、212×212@76%/15%、350×184@18%/61.5%，三时与夜晚均 box-shadow none，旧落日暖橙值已移除，--orb-* 仅夜晚）；云带层 3 组随时段 opacity 1 淡入淡出 + 降级无过渡；夜晚弯月 -webkit-mask/mask 透明挖空；dawn/dusk/night 三层环境光 filter 与四季/夜夏/夜冬配色；"
        "寒雀雪帽基础无动画（移除 .is-respawn 0.35s 淡入与 bloom-sparrow-snow-in）、枯枝 .is-shake 驱动枝雪 0.6s、.bloom-egg.is-leaving 禁点、.bloom-ambient-layer z4/pointer-events none + .bloom-warmth-layer z7/pointer-events none + 三种余温定位与 bloom-warmth-sway/glow/pop/halo 动画；浮粒修饰类（花瓣深粉描边/羽毛米白棕描边保留但暂未调用；雪粒恢复 #250 原版 6px 白晕、无冷蓝 rim）与余温 40px 命中区/20px 图标",
        not css_scene_missing,
        lambda: f"missing={css_scene_missing}",
    )
    cloud_seg_a = bloom_src.find('bloom-scene__clouds')
    cloud_seg_b = bloom_src.find('bloom-scene__hills', cloud_seg_a) if cloud_seg_a >= 0 else -1
    cloud_markup = bloom_src[cloud_seg_a:cloud_seg_b] if 0 <= cloud_seg_a < cloud_seg_b else ''
    orb_pos = bloom_src.find('<div class="bloom-scene__orb"></div>')
    check(
        "天光/云带 DOM 顺序与结构守卫（bloom.js）：场景层顺序为 sky→glow→orb→clouds→hills；云带含 3 组（dawn/day/dusk）共 6 条路径；dawn 规则在 day 前、day 在 dusk 前（三时同名结构一致）；无太阳圆盘文案/旧落日 token",
        orb_pos >= 0 and 0 <= cloud_seg_a and orb_pos < cloud_seg_a
        and cloud_markup.count('bloom-clouds__g--') == 3 and cloud_markup.count('<path') == 6
        and all(g in cloud_markup for g in ('bloom-clouds__g--dawn', 'bloom-clouds__g--day', 'bloom-clouds__g--dusk')),
        lambda: f"orb={orb_pos} cloudsA={cloud_seg_a} groups={cloud_markup.count('bloom-clouds__g--')} paths={cloud_markup.count('<path')}",
    )
    wl_new = (
        "html.e2e-stable .bloom-stage.bloom-stage--motion {",
        "html.e2e-stable .bloom-stage--motion .bloom-stage__copy span {",
        "html.e2e-stable .bloom-stage--motion .bloom-stage__progress-fill {",
        "html.e2e-stable .bloom-stage--motion .bloom-stage__resbtn {",
        "html.e2e-stable .bloom-stage--motion .bloom-stage__note--show {",
        "html.e2e-stable .bloom-stage--motion .bloom-stage__book--hit {",
        "html.e2e-stable .bloom-stage--motion .bloom-stage__book--hit::after {",
        "html.e2e-stable .bloom-stage--motion .bloom-stage__book-tip--in {",
        "html.e2e-stable .bloom-stage--motion .bloom-book__card--new {",
        "html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn.is-shaking .bloom-seedbag__bag {",
        "html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn.is-opening .bloom-seedbag__mouth {",
        "html.e2e-stable .bloom-stage--motion .bloom-stage__seedbag-btn:not(.is-shaking):not(.is-opening) .bloom-seedbag__bag {",
        "html.e2e-stable .bloom-stage--motion .bloom-book {",
        "html.e2e-stable .bloom-stage--motion .bloom-view {",
        "html.e2e-stable .bloom-stage--motion .bloom-view__card {",
        "html.e2e-stable .bloom-stage--motion .bloom-star::before {",
        "html.e2e-stable .bloom-stage--motion .bloom-star.is-pop::before {",
        "html.e2e-stable .bloom-stage--motion .bloom-egg--firefly .bloom-egg__dot {",
        "html.e2e-stable .bloom-stage--motion .bloom-egg--firefly.is-burst {",
        "html.e2e-stable .bloom-stage--motion .bloom-ambient-firefly > i {",
        "html.e2e-stable .bloom-stage--motion .bloom-warmth--butterfly svg,",
        "html.e2e-stable .bloom-stage--motion .bloom-warmth--sparrow svg {",
        "html.e2e-stable .bloom-stage--motion .bloom-warmth__glow {",
        "html.e2e-stable .bloom-stage--motion .bloom-warmth.is-pop svg,",
        "html.e2e-stable .bloom-stage--motion .bloom-warmth.is-pop .bloom-warmth__glow {",
        "html.e2e-stable .bloom-stage--motion .bloom-warmth.is-arrive::before {",
        "html.e2e-stable .bloom-stage--motion .bloom-egg-prop--branch.is-shake {",
        "html.e2e-stable .bloom-stage--motion .bloom-egg-prop--branch.is-shake .bloom-branch__snow {",
        "html.e2e-stable .bloom-stage--motion .bloom-sig.is-show {",
        "html.e2e-stable .bloom-stage--motion .bloom-float {",
        "html.e2e-stable .bloom-stage--motion .bloom-care__ticker {",
        "html.e2e-stable .bloom-stage--motion .bloom-star-layer {",
        "html.e2e-stable .bloom-stage--motion .bloom-scene__orb {",
        "html.e2e-stable .bloom-stage--motion .bloom-clouds__g {",
        "html.e2e-stable .bloom-sheet.bloom-motion {",
        "html.e2e-stable .bloom-sheet.bloom-motion .bloom-sheet__card {",
        "html.e2e-stable .bloom-gift.bloom-motion {",
        "html.e2e-stable .bloom-gift.bloom-motion .bloom-gift__card {",
        "html.e2e-stable .topbar__heart--receive.heart-motion {",
    )
    wl_old_absent = (
        "html.e2e-stable .bloom-stage--motion .bloom-particle {",
        "html.e2e-stable .bloom-stage--motion .bloom-particle > i {",
        "html.e2e-stable .bloom-stage--motion .bloom-egg--butterfly",
        "html.e2e-stable .bloom-stage--motion .bloom-egg--firefly {",
        "html.e2e-stable .bloom-stage--motion .bloom-ambient-firefly {",
        "html.e2e-stable .bloom-stage--motion .bloom-egg--sparrow",
        "html.e2e-stable .bloom-stage--motion .bloom-sparrow__",
        "html.e2e-stable .bloom-flyer",
        "html.e2e-stable .bloom-fly-petal",
        "html.e2e-stable .bloom-heart-petal",
    )
    css_ui_checks = [
        ("care-height", re.search(r"\.bloom-care\s*\{[^}]*height:\s*16px", css_src) is not None),
        ("care-transition", "transition: opacity 0.26s ease, transform 0.26s ease;" in css_src),
        ("care-no-dot", ".bloom-care__dot" not in css_src and ".bloom-sig__dot" not in css_src),
        ("sig-padding-sym", re.search(r"\.bloom-sig\s*\{[^}]*padding:\s*7px 12px;", css_src) is not None),
        ("sig-anim", ".bloom-sig.is-show { animation: bloom-sig-in 2.4s ease both; }" in css_src),
        ("degrade-particles", ".bloom-stage:not(.bloom-stage--motion) .bloom-particles-canvas,\n.bloom-stage:not(.bloom-stage--motion) .bloom-fx-canvas { display: none; }" in css_src),
        ("degrade-sig-static", re.search(r"\.bloom-stage:not\(\.bloom-stage--motion\) \.bloom-sig\.is-show\s*\{\s*opacity:\s*1;\s*transform:\s*translate\(-50%,\s*0\);\s*\}", css_src) is not None),
        ("degrade-sheet", ".bloom-sheet:not(.bloom-motion) .bloom-sheet__card," in css_src),
        ("degrade-gift", ".bloom-gift:not(.bloom-motion) .bloom-gift__card { transform: none !important; }" in css_src),
        ("flat-heart", ".topbar__heart--receive.heart-flat { animation: none !important; }" in css_src),
        ("bell-shapes", all(s_ in css_src for s_ in (
            ".note-bell__flower-shape { display: none; }",
            '.note-bell[data-kind="flower"] .note-bell__heart-shape { display: none; }',
            '.note-bell[data-kind="flower"] .note-bell__flower-shape { display: inline; }',
        ))),
        ("keyframes-new", all(f"@keyframes {k}" in css_src for k in (
            "bloom-twinkle", "bloom-star-pop", "bloom-firefly-glow", "bloom-firefly-burst",
            "bloom-warmth-sway", "bloom-warmth-glow", "bloom-warmth-pop", "bloom-warmth-halo",
            "bloom-branch-shake", "bloom-branch-snow",
            "bloom-sig-in", "bloom-float-fall",
        )) and all(f"@keyframes {k}" not in css_src for k in (
            "bloom-fall", "bloom-float-sway", "bloom-leaf-tumble", "bloom-hover",
            "bloom-bfly-flap", "bloom-bfly-away", "bloom-wander",
            "bloom-sparrow-idle", "bloom-sparrow-tail", "bloom-blink",
            "fly-to-heart", "bloom-flower-spin", "bloom-heart-petal",
            "bloom-fx-goldmain", "bloom-fx-goldring", "bloom-fx-bagglow",
            "bloom-fx-bagspark", "bloom-fx-soilripple", "bloom-fx-soilcrumb",
        ))),
        ("reduced-motion-new", bool(rm_new_seg)
         and "animation: none !important;" in rm_new_seg
         and "transition: none !important;" in rm_new_seg
         and ".bloom-heart-canvas { display: none !important; }" in rm_new_seg
         and all(x not in rm_new_seg for x in (".bloom-flyer", ".bloom-fly-petal", ".bloom-heart-petal"))),
        ("whitelist-39", all(sel in css_src for sel in wl_new)
         and all(sel not in css_src for sel in wl_old_absent)),
        ("whitelist-motion-names", all(s_ in css_src for s_ in (
            "animation-name: bloom-firefly-glow !important;",
            "animation-name: bloom-firefly-burst !important;",
            "animation-name: bloom-warmth-sway !important;",
            "animation-name: bloom-warmth-glow !important;",
            "animation-name: bloom-warmth-pop !important;",
            "animation-name: bloom-warmth-halo !important;",
            "animation-name: bloom-branch-shake !important;",
            "animation-name: bloom-branch-snow !important;",
            "animation-name: bloom-sig-in !important;",
            "animation-name: bloom-float-fall !important;",
            "animation-name: bloom-twinkle !important;",
            "animation-name: bloom-star-pop !important;",
            "animation-name: heart-receive !important;",
        )) and all(old not in css_src for old in (
            "animation-name: fly-to-heart !important;",
            "animation-name: bloom-flower-spin !important;",
            "animation-name: bloom-heart-petal !important;",
        ))),
    ]
    css_ui_missing = [label for label, ok in css_ui_checks if not ok]
    check(
        "style.css 花房改版守卫（照料/花礼/归心/降级/白名单）：照料固定高度 16px 与 0.26s 过渡、已无 bloom-care__dot/.bloom-sig__dot 且署名浮条内边距对称 7px 12px；署名 bloom-sig-in 2.4s 且降级静态 opacity 1/animation none；降级隐藏粒子与 FX 画布、天光/云带无过渡、面板/收花卡 transition none/transform none；心意图标双形态切换规则；保留 12 个新 keyframes（星星、萤火虫呼吸/起爆、余温轻摆/微光/轻点/进场 halo、枯枝抖动/积雪滑落、署名、浮粒），旧 13 个 DOM 动效 keyframes + 6 个 bloom-fx-* keyframes 全部移除；reduced-motion 隐藏归心 Canvas 并停动画、无旧飞心 DOM 选择器；e2e-stable 白名单 39 条（种子袋/花笺/书本/赏花/星星/萤火虫/环境光点/余温/枯枝/枝雪/署名/浮粒/面板/收花卡/桃心心跳），旧粒子/蝴蝶/萤火虫容器/寒雀/飞心 DOM 条目已移除；whitelist-motion-names 只含现存动画名与 heart-receive",
        not css_ui_missing,
        lambda: f"missing={css_ui_missing}",
    )
    with open(os.path.join(ROOT, "supabase", "migration-bloom-gifts-care.sql"), encoding="utf-8") as f:
        gifts_sql = f.read()
    gifts_code = re.sub(r"--[^\n]*", "", gifts_sql)
    gift_rpcs = re.findall(r"CREATE OR REPLACE FUNCTION\s+(bloom_[a-z_]+)\s*\(", gifts_code)
    gifts_required = (
        "ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS care_events JSONB NOT NULL DEFAULT '[]'::jsonb;",
        "CREATE TABLE IF NOT EXISTS bloom_gifts",
        "CHECK (sender_id <> recipient_id)",
        "uq_bloom_gifts_sender_day",
        "uq_bloom_gifts_unaccepted_recipient",
        "idx_bloom_gifts_recipient_accepted",
        "WHERE accepted_at IS NULL",
        "ENABLE ROW LEVEL SECURITY",
        'CREATE POLICY "bloom_gifts_select_auth" ON bloom_gifts',
        "pg_publication_tables",
        "ALTER PUBLICATION supabase_realtime ADD TABLE bloom_gifts;",
        "'careEvents'",
        "COALESCE(st.care_events, '[]'::jsonb)",
        "'outgoingUnopened'",
        "'sentToday'",
        "'received'",
        "'incoming'",
        "jsonb_array_length(v_events) > 30",
        "LIMIT 30",
        "AT TIME ZONE 'Asia/Shanghai'",
        "unique_violation",
        "invalid_species", "invalid_recipient", "not_bloomed", "daily_limit",
        "recipient_has_unopened", "already_accepted", "not_found",
    )
    gifts_missing = [t for t in gifts_required if t not in gifts_code]
    gift_rpcs_expect = sorted([
        "bloom_get_state", "bloom_daily_login", "bloom_todo_reward", "bloom_feed",
        "bloom_archive", "bloom_open_seedbag", "bloom_send_gift", "bloom_accept_gift",
    ])
    check(
        "花礼与照料迁移 SQL 守卫（migration-bloom-gifts-care.sql）：幂等加 bloom_state.care_events 与 bloom_gifts（sender<>recipient、每日每人唯一、未拆唯一部分索引、accepted 索引）；RLS 仅 authenticated SELECT；Realtime publication 幂等加入 bloom_gifts；8 个 RPC（含 send/accept）均 SECURITY DEFINER 且 REVOKE PUBLIC,anon / GRANT authenticated,service_role；快照含 careEvents/outgoingUnopened/sentToday/received/incoming；care_events 裁剪 LIMIT 30、Asia/Shanghai 日键、6 类原因码与 unique_violation 兜底；禁止 bloat 进 bloom_test_reset（根迁移不含测试重置）",
        not gifts_missing
        and sorted(gift_rpcs) == gift_rpcs_expect
        and gifts_code.count("SECURITY DEFINER") == 8
        and gifts_code.count("REVOKE ALL ON FUNCTION bloom_") == 8
        and gifts_code.count("FROM PUBLIC, anon;") == 8
        and gifts_code.count("GRANT EXECUTE ON FUNCTION bloom_") == 8
        and gifts_code.count("TO authenticated, service_role;") == 8
        and gifts_code.count("care_events = '[]'::jsonb") >= 2
        and "bloom_test_reset" not in gifts_code,
        lambda: f"missing={gifts_missing} rpcs={sorted(gift_rpcs)} "
                f"secdef={gifts_code.count('SECURITY DEFINER')} revoke={gifts_code.count('FROM PUBLIC, anon;')} "
                f"grant={gifts_code.count('TO authenticated, service_role;')}",
    )

    with open(os.path.join(ROOT, "supabase", "migration-bloom-visitors.sql"), encoding="utf-8") as f:
        visitors_sql = f.read()
    visitors_code = re.sub(r"--[^\n]*", "", visitors_sql)
    visitor_rpcs = re.findall(r"CREATE OR REPLACE FUNCTION\s+(bloom_[a-z_]+)\s*\(", visitors_code)
    visitors_required = (
        "ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_day DATE;",
        "ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_kind TEXT;",
        "ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_arrived_at TIMESTAMPTZ;",
        "ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_released_at TIMESTAMPTZ;",
        "ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_released_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;",
        "ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_month DATE;",
        "ALTER TABLE bloom_state ADD COLUMN IF NOT EXISTS visitor_month_count INT NOT NULL DEFAULT 0;",
        "bloom_state_visitor_kind_check",
        "CHECK (visitor_kind IS NULL OR visitor_kind IN ('butterfly', 'firefly', 'sparrow'))",
        "bloom_state_visitor_month_count_check",
        "CHECK (visitor_month_count >= 0)",
        "CREATE OR REPLACE FUNCTION bloom_visitor_plan(",
        "IMMUTABLE",
        "md5('bloom-visitor-v1:' || p_day::text)",
        "v_prob := 0.35 + v_care * 0.02",
        "v_cap := v_month_count >= 15;",
        "v_forced := (NOT v_cap) AND v_month_count < 10",
        "WHEN v_month BETWEEN 3 AND 5 THEN 'butterfly'",
        "WHEN v_month BETWEEN 6 AND 8 THEN",
        "WHEN v_month BETWEEN 9 AND 11 THEN 'firefly'",
        "CREATE OR REPLACE FUNCTION bloom_get_state()",
        "FOR UPDATE",
        "AT TIME ZONE 'Asia/Shanghai'",
        "'visitor'",
        "'monthCount'",
        "'warmth'",
        "INTERVAL '24 hours'",
        "visitor_released_by IS DISTINCT FROM v_uid",
        "CREATE OR REPLACE FUNCTION bloom_release_visitor()",
        "v_reason := 'no_visitor';",
        "v_reason := 'already_released';",
        "GET DIAGNOSTICS v_rows = ROW_COUNT;",
        "'visitorKind'",
        "'releasedBy'",
        "REVOKE ALL ON FUNCTION bloom_get_state() FROM PUBLIC, anon;",
        "REVOKE ALL ON FUNCTION bloom_visitor_plan(DATE, INT, INT, INT, INT, INT) FROM PUBLIC, anon;",
        "REVOKE ALL ON FUNCTION bloom_release_visitor() FROM PUBLIC, anon;",
        "GRANT EXECUTE ON FUNCTION bloom_get_state() TO authenticated, service_role;",
        "GRANT EXECUTE ON FUNCTION bloom_visitor_plan(DATE, INT, INT, INT, INT, INT) TO authenticated, service_role;",
        "GRANT EXECUTE ON FUNCTION bloom_release_visitor() TO authenticated, service_role;",
    )
    visitors_missing = [t for t in visitors_required if t not in visitors_code]
    visitors_rpcs_expect = sorted(["bloom_visitor_plan", "bloom_get_state", "bloom_release_visitor"])
    check(
        "来访者迁移 SQL 守卫（migration-bloom-visitors.sql）：幂等新增 7 个 visitor_* 列 + 2 个 CHECK（kind 枚举/月计数≥0）；bloom_visitor_plan IMMUTABLE 纯函数（日骰 md5、P=0.35+照料×0.02+养分步进、保底<10/封顶≥15、种类按月/时段）；重建 bloom_get_state（Asia/Shanghai 日界、FOR UPDATE 懒评估、快照含 visitor.day/kind/present/releasedBy/releasedAt/warmth(24h 且 released_by 非查看者)/monthCount）；bloom_release_visitor 先点先得（no_visitor/already_released/条件 UPDATE 影响行数兜底、返回 visitorKind/releasedBy）；3 个函数 REVOKE PUBLIC,anon / GRANT authenticated,service_role；根迁移不含 bloom_test_reset",
        not visitors_missing
        and sorted(visitor_rpcs) == visitors_rpcs_expect
        and visitors_code.count("SECURITY DEFINER") == 2
        and visitors_code.count("REVOKE ALL ON FUNCTION bloom_") == 3
        and visitors_code.count("FROM PUBLIC, anon;") == 3
        and visitors_code.count("GRANT EXECUTE ON FUNCTION bloom_") == 3
        and visitors_code.count("TO authenticated, service_role;") == 3
        and "bloom_test_reset" not in visitors_code,
        lambda: f"missing={visitors_missing} rpcs={sorted(visitor_rpcs)} "
                f"secdef={visitors_code.count('SECURITY DEFINER')} "
                f"revoke={visitors_code.count('REVOKE ALL ON FUNCTION bloom_')} "
                f"grant={visitors_code.count('GRANT EXECUTE ON FUNCTION bloom_')}",
    )

    with open(os.path.join(ROOT, "supabase", "test-only", "bloom-visitor-test.sql"), encoding="utf-8") as f:
        visitor_test_sql = f.read()
    visitor_test_code = re.sub(r"--[^\n]*", "", visitor_test_sql)
    visitor_test_required = (
        "CREATE OR REPLACE FUNCTION bloom_visitor_test_set(",
        "p_kind TEXT DEFAULT NULL",
        "p_released_by UUID DEFAULT NULL",
        "p_released_at TIMESTAMPTZ DEFAULT NULL",
        "p_month_count INT DEFAULT 0",
        "v_uid IS NULL",
        "visitor_day = v_day",
        "visitor_kind = p_kind",
        "visitor_released_at = p_released_at",
        "visitor_released_by = CASE WHEN p_released_at IS NOT NULL THEN p_released_by ELSE NULL END",
        "visitor_month_count = GREATEST(COALESCE(p_month_count, 0), 0)",
        "RETURN bloom_get_state() || jsonb_build_object('ok', true);",
        "REVOKE ALL ON FUNCTION bloom_visitor_test_set(TEXT, UUID, TIMESTAMPTZ, INT) FROM PUBLIC, anon;",
        "GRANT EXECUTE ON FUNCTION bloom_visitor_test_set(TEXT, UUID, TIMESTAMPTZ, INT) TO authenticated, service_role;",
    )
    visitor_test_missing = [t for t in visitor_test_required if t not in visitor_test_code]
    check(
        "来访者测试置位 SQL 守卫（test-only/bloom-visitor-test.sql）：bloom_visitor_test_set(kind/released_by/released_at/month_count) 校验 auth.uid()、把 visitor_day 钉为今日并写/清 7 列与余温、返回同构快照 + ok；REVOKE PUBLIC,anon / GRANT authenticated,service_role；不在根迁移目录",
        not visitor_test_missing
        and "bloom_visitor_test_set" not in visitors_code
        and "bloom_visitor_test_set" not in base_sql
        and "bloom_visitor_test_set" not in gifts_code,
        lambda: f"missing={visitor_test_missing}",
    )

    with open(os.path.join(ROOT, "supabase", "test-only", "bloom-test-reset.sql"), encoding="utf-8") as f:
        reset_sql = f.read()
    reset_code = re.sub(r"--[^\n]*", "", reset_sql)
    reset_required = (
        "care_events = '[]'::jsonb",
        "visitor_day = NULL",
        "visitor_kind = NULL",
        "visitor_arrived_at = NULL",
        "visitor_released_at = NULL",
        "visitor_released_by = NULL",
        "visitor_month = NULL",
        "visitor_month_count = 0",
        "DELETE FROM bloom_gifts WHERE id IS NOT NULL;",
        "RETURN bloom_get_state()",
        "REVOKE ALL ON FUNCTION bloom_test_reset() FROM PUBLIC, anon;",
        "GRANT EXECUTE ON FUNCTION bloom_test_reset() TO authenticated, service_role;",
    )
    reset_missing = [t for t in reset_required if t not in reset_code]
    root_sql_clean = all("bloom_test_reset" not in src_ for src_ in (base_sql, expand_sql, cleanup_sql, gifts_code, visitors_code))
    with open(os.path.join(ROOT, "app-e2e", "scripts", "check-rls.mjs"), encoding="utf-8") as f:
        rls_src = f.read()
    rls_ok = all(t in rls_src for t in (
        "table: 'bloom_gifts'",
        "name: 'bloom_send_gift'",
        "name: 'bloom_accept_gift'",
        "['bloom_send_gift',",
        "['bloom_accept_gift',",
        "name: 'bloom_release_visitor'",
        "name: 'bloom_visitor_plan'",
        "name: 'bloom_visitor_test_set'",
        "['bloom_release_visitor',",
        "['bloom_visitor_plan',",
        "['bloom_visitor_test_set',",
    ))
    check(
        "测试重置与 RLS 探针守卫：test-only/bloom-test-reset.sql 清 care_events='[]' + 7 个 visitor_* 列（visitor_month_count=0）+ DELETE FROM bloom_gifts WHERE id IS NOT NULL（safeupdate 需 WHERE）+ 返回 bloom_get_state() 快照，并 REVOKE PUBLIC,anon / GRANT authenticated,service_role；根目录迁移均不含 bloom_test_reset；check-rls.mjs 已登记 bloom_gifts 表与 bloom_send_gift/bloom_accept_gift/bloom_release_visitor/bloom_visitor_plan/bloom_visitor_test_set 探针与白名单",
        not reset_missing and root_sql_clean and rls_ok,
        lambda: f"resetMissing={reset_missing} rootClean={root_sql_clean} rlsOk={rls_ok}",
    )

    print("\n===== 页面错误 =====", flush=True)
    if bad_http:
        # 诊断用：不参与断言，只在出现控制台错误时帮助定位是哪条请求返回了 >=400
        print(f"  [排障] >=400 响应 {len(bad_http)} 条（去重）：", flush=True)
        for line in sorted(set(bad_http))[:12]:
            print("    " + line, flush=True)
    real_errors = [e for e in errors if "favicon" not in e.lower()]
    for e in real_errors[:12]:
        print("  " + e, flush=True)
    check("全程零页面错误（控制台 error + pageerror）", len(real_errors) == 0, f"{len(real_errors)} 条")

    ctx.close()
    browser.close()

cleanup_test_data()

print("\n===== 汇总 =====", flush=True)
print(f"通过 {results['pass']} / 失败 {results['fail']}", flush=True)
sys.exit(0 if results["fail"] == 0 else 1)
