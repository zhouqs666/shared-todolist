# 2026-12-23：到点提醒静默失效 —— 系统侧关了/闹钟被清，App 仍说「已设置」

**关联规则**：AGENTS.md 铁律二（交付前必须全面测试，硬限制要列明）/ 铁律六（维度 B 正确性、维度 F 测试）/ 铁律八（Capacitor 插件代理 thenable）
**影响**：Android 端到点提醒在多种系统状态下会**静默不响**，而 App 界面、徽标与 toast 仍显示「提醒已设置」，用户没有任何线索。本次修复覆盖 Web 热更层（方案 A），不包含原生新壳。

## 发生了什么

业主反馈「待办提醒时灵时不灵，自己设的本机不响，以前生效过，最近使用都没有提醒」，并说明：生产环境、系统通知设置正常、App 功能看起来正常、暂不连接 ADB。

无法直接拿到业主手机的现场，因此在隔离测试库 + Android 16 模拟器（API 36）上复现「提醒相关资产/权限/插件与线上一致」的干净环境，并逐项做故障注入，确认了以下**可复现的静默失效链路**与代码缺口：

| 场景 | 系统实际行为 | 修复前 App 表现 |
|---|---|---|
| 系统设置里关闭「到点提醒」子渠道（`todo-due`，importance=0） | 插件 `schedule()` 仍成功、`getPending()` 有记录、AlarmManager 闹钟也登记；到点系统直接把通知丢弃（通知栏无任何记录） | 面板无提示、保存 toast 仍说「提醒已设置」、徽标正常显示，用户完全不知道不会响 |
| 强停（force-stop）后重新打开 App | force-stop 清掉 AlarmManager 闹钟，**插件 pending 记录仍留在本地存储**（`alarmActiveAfterForceStop: []`，`pendingAfterRelaunch` 仍有记录） | 常规对账看到「pending 记录存在且时刻一致」→ 判定无需重排 → 闹钟永远不重新登记，到点不响 |
| 系统撤销通知权限 / 未授权 | 插件 `schedule()` 先触发系统权限框（`GrantPermissionsActivity`），调用 Promise 立即以 `{display:'denied'}` 而不是调度结果返回 | 冷启动/回前台强制对账也可能突然弹权限框；保存后的失败 toast 被系统框盖住并在 6 秒后过期，用户看不到 |
| 精确闹钟被系统关闭（非本机可注入，按插件源码与单测确认） | 插件默认（`isExactNotification:true`）会先跳系统「闹钟和提醒」设置页并挂起调用，等用户返回 | 保存 Promise 可能长时间挂起 / 突然跳系统设置页 |
| 权限被拒后弹窗关闭 | 启动健康警告 toast 可能在权限框背后弹出并过期 | 用户可能一次都看不到警告 |

> 注：以上是**经模拟器复现或按插件源码确认**的失效机制；业主手机上的唯一根因尚未确认（未连接 ADB）。本次方案 A 是通用加固与自愈，无法绕过系统/OEM 的禁止策略。

## 根因

1. **把「数据库保存成功 / 插件调用没报错」当成「到点会响」**。`todo-due` 渠道被关时，Android 的通知渠道 `importance=0` 会让系统在投递时静默丢弃，`LocalNotifications.schedule()` 与 AlarmManager 都不报错。旧实现保存后直接弹「提醒已设置」，没有查通知权限、渠道、精确闹钟状态。
2. **对账只信插件的 `getPending()`**。插件 `getPending()` 读的是它自己的本地存储记录，不向 AlarmManager 核实。系统/OEM 清掉闹钟后记录仍在，常规 diff（id + 时刻比对）会判定「已排好」，从不重排。
3. **没有覆盖所有数据变更路径**：回收站恢复、删除撤销/删除失败回滚、Realtime 新增待办等路径漏了 `syncReminders`，提醒可能不取消/不补排。
4. **对账可并发**：防抖窗口外的多次 `syncReminders` 可能各自执行 `getPending → schedule/cancel`，旧快照的结果覆盖新状态。
5. **范围视角错位**：`remind_scope` 的 `self/partner` 相对 `remind_by`（设置者）；非设置者打开面板回填时未换算，直接保存会把提醒对象翻成另一个。
6. **E2E 钩子未隔离测试源**：生产页面被拼上 `?e2e_reminder=1`（或本地残留标记）可进入内存 stub，提醒静默变成不调度；且 Capacitor 原生 WebView 的 origin 主机名也是 `localhost`，必须同时排除原生壳。
7. **插件权限隐式弹窗**：通知未授权时插件 `schedule()` 自己走 `requestPermissionForAlias`，把调用结果变成权限结果（`{display:'denied'}`）而非调度错误；调用方不先查权限就会误触发系统弹窗/误判成功。

## 修复与防回归

### Web 热更层（`public/js/`，方案 A）

- **健康检查**（`reminder.js` `checkReminderHealth`）：按顺序 `await` 插件方法返回值（`areEnabled` / `checkPermissions` / `listChannels` / `checkExactNotificationSetting`，铁律八合规），返回 `{notificationsEnabled, permission, channelState, exactAlarm}`；`reminder-logic.js` 的 `classifyReminderChannel` / `reminderHealthIssues` / `reminderHealthMessage` 做纯逻辑分类与文案（有单测钉住）。
- **说真话的反馈**：
  - 打开提醒面板显示 `.reminder-panel__warning` 横幅；
  - 启动 / 回前台且有本机未来提醒时警告一次（每会话一次；权限弹窗关闭且被拒后 `force` 补显一次）；
  - 保存后 `await flushReminderSync(todos, userId, { focusTodoId })` 按**真实调度结果 + 健康快照**生成 toast（`notifications_disabled` / `channel_disabled` / `exact_alarm_denied` / `plugin_unavailable` / `schedule_failed` / `inexact` / 仅对方响 / 正常）。
- **调度前权限预检**：通知权限/系统总开关不可用时 `scheduleTodoReminder` 直接返回 `notifications_disabled`，不调用插件 `schedule()`，避免后台自动对账弹权限框和把 `{display}` 当调度结果；用户授权后补一次强制重排。
- **精确闹钟降级**：检测到 `exact_alarm === 'denied'` 时显式传 `isExactNotification:false`（不跳系统设置页、不挂起），返回 `warning:'inexact'` 并提示可能延迟。
- **自愈重排**：`planReminderSync` 增加 `forceReschedule`；冷启动/整份列表落地（`applyServerTodoList`）、回前台（`handleAppVisibility`，列表非空时）强制重排；回前台空列表不重排防误取消；Realtime 补进来的新待办（`!prev` 分支）走常规对账（不强制重排）。
- **单飞串行对账**：`pendingRequest` + `activeSyncPromise` 队列，新快照覆盖旧快照，等待者（保存反馈）收到真实结果；补上回收站恢复、删除撤销/失败回滚、Realtime 新增待办的 `syncReminders`。
- **视角换算**：`scopeForViewer(scope, reminderBy, viewerId)` 供面板回填；保存时 `remind_by = 当前用户`。
- **E2E 钩子隔离**：`isLocalTestHost` 仅 `localhost/127.0.0.1/::1`，并且 `initReminder` 要求 `!isNative`（原生壳 origin 也是 localhost）；其余情况强制关闭并清掉残留 `localStorage` 标记。
- **测试**：`scripts/test_reminder_logic.mjs` 扩到 89 项；`scripts/test_reminder.py` 39 项通过；测试 APK 在模拟器实测：
  1. 关闭 `todo-due` 渠道 → 面板横幅 + 保存 toast 明确「到点不会响」+ pending 有记录但到点通知确实未出现（符合预期），恢复渠道后重新前台对账自愈；
  2. 通知权限被撤销 → 启动警告 + 面板横幅 + 保存 toast 明确「系统通知未开启」，且保存不再触发插件权限框；
  3. 正常路径（权限/渠道正常、锁屏后台）→ 保存 toast「提醒已设置」→ 强停（闹钟清空但 pending 记录仍在）→ 冷启动强制重排（新 Alarm 对象登记）→ 到点系统通知真实弹出；
  4. 冷启动渠道关闭场景 → 启动健康警告 toast 实测出现。

### 已知边界（插件行为）

- 插件 `getPending()` 直接返回本地存储里的全部记录（`notificationStorage.getSavedNotifications()`，**不区分已送达/已标记 cancelled**）；已送达且仍在系统通知栏的通知被 `cancel()` 时插件只置 `cancelled=true` 不删记录。因此这类陈旧 id 会在每次对账时再次进入 `toCancel` 并重复发一次幂等 cancel 原生调用，直到用户从通知栏划掉才被插件遗忘。**没有实际闹钟残留**，不影响送达与正确性；Web 层未按 `schedule.at` 自行过滤（防止漏取消「已过点但仍在 Doze 中未触发」的闹钟）。

### 硬限制 / 未验证

- 未在业主真机验证唯一根因（未连接 ADB，未获取品牌/系统版本）；OEM 后台策略、Doze 深度休眠、设备重启后的 BOOT 恢复仅有既有机制与部分模拟器覆盖，未逐机型验证。
- 精确闹钟被拒的降级路径：因测试 APK 同时声明 `USE_EXACT_ALARM`（安装即授、系统不可撤销），模拟器无法注入 `exact_alarm=denied`，该分支由纯逻辑单测与代码路径审查覆盖，**未在设备上实测**。
- 非设置者打开提醒面板的范围回填/直接再保存视角换算：仅由 `scopeForViewer` 纯函数单测覆盖，**未做双账号端到端 UI 断言或模拟器实测**。
- 方案 B（原生壳：跳系统通知设置页、`MY_PACKAGE_REPLACED`、原生层权限/渠道引导）未实施。

## 关联规则

- **铁律二（交付前必须全面测试，硬限制要列明）**：Web E2E 的 stub 测不到系统渠道/通知丢弃/force-stop 清闹钟；必须用测试 APK + 模拟器/真机做系统侧故障注入，并把无法验证的项（精确闹钟注入、OEM/Doze、真机根因）写清楚。
- **铁律六（维度 B 正确性 / 维度 F 测试）**：UI 说「已设置」不等于系统能送达；「读本地记录的对账」不等于「OS 真的排了闹钟」；对账类逻辑必须串行且可强制重排。
- **铁律八（Capacitor 插件 thenable）**：健康检查逐项 `await` 方法返回值，不把插件代理放进 Promise 链；权限/渠道检查仍在 `initReminder` 拿到同步实例后调用。
