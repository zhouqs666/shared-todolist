# 2026-12-04：Capgo ≥8.52 强制 checksum ⇒ 热更静默失效（换了壳的设备再也收不到更新）

**关联规则**：AGENTS.md 铁律三（交付必须让用户拿到）/ 铁律二（交付前必须全面测试，硬限制要列明）/ 铁律六（维度 B 正确性、维度 F 测试）
**影响**：装了 **CapacitorUpdater ≥ 8.52** 的壳上，**所有热更新下载全部失败**，且失败**完全静默**。正式壳（2.1.28 / Capgo 8.51.3）不受影响；受影响的包括已下线的 2.8.1 测试壳，以及**今后任何用当前 `package.json`（`^8.52.1`）打出的新壳**。

## 事故

业主把新图标/成就骨架的 web 版本（3.8.0）发布到生产后，在真机上打开 App —— **界面完全没有变化**，
图鉴弹层里也没有新加的「成就」入口。反复打开、杀进程重开、清缓存重装，无效。

排查过程（真机 CDP 直连 WebView，拿到的现场日志）：

```
[update] 查询中: 0.0.0
[update] 下载中: 3.8.0
[CapgoUpdater] 🟢 Downloading https://.../releases/3.8.0.zip?token=...
[CapgoUpdater] 🔴 No checksum provided
[update] 热更新检查失败（已忽略）: Failed to download from: ... Checksum required
```

客户端**查到了 3.8.0**、**开始下载了**，然后被 Capgo 插件在下载入口处拒绝：
`Checksum required`。而 `update.js` 的 catch 把这个失败**静默吞掉**（`console.warn` 后返回 null），
所以 App 界面毫无异常提示 —— 用户只会得出"更新没生效"的结论。

## 根因

`@capgo/capacitor-updater` 在 **8.52** 起，自建模式（self-hosted，即本项目这种"zip 放自己的
Storage、客户端自己查版本表"的用法）下**无条件**要求 `download()` 带 `checksum`：

```java
// node_modules/@capgo/capacitor-updater/android/.../CapgoUpdater.java:339
private void requireBundleChecksum(final String checksum) throws IOException {
    if (checksum == null || checksum.isEmpty()) {
        logger.error("No checksum provided");
        throw new IOException("Checksum required");
    }
}
```

而客户端的调用是：

```js
// public/js/update.js（修复前）
const bundle = await Updater.download({ url: signed.signedUrl, version: data.version });
//                                            ↑ 没有 checksum
```

三件事叠加成这次事故：

1. **版本表里没有地方存校验和** —— `app_versions` 表只有 `version / storage_path / released_at /
   min_app_version / enabled / notes / commit_* / disabled_*`，发布脚本（`release.mjs`、
   `release-test.mjs`）压根没算过 zip 的 sha256。
2. **插件版本在仓库里早就升上去了**：`package.json` 里 `@capgo/capacitor-updater` 从 2026-08-14
   就是 `^8.51.3`，2026-10-08 升到 `^8.52.1`。**依赖升级从没和"客户端调用签名是否还兼容"
   一起检查过** —— 8.51.x 只在配了 `publicKey` 时才校验（本项目没配），所以老壳一直好好的；
   一旦某个壳实际装上了 8.52.x，它就变成了"静默收不到更新"的哑巴。
3. **失败被静默降级**（铁律二禁止的"只看没报错就算通过"的同款问题）：`update.js` 的 catch
   把下载失败变成 `return null`，App 继续用旧资源运行，没有任何用户可见提示。

### 影响面为什么比想象的小

对比两个壳的 dex 字符串（`unzip -p <apk> 'classes*.dex' | strings`）：

| 壳 | Capgo | dex 里的关键字符串 | 结果 |
|---|---|---|---|
| 2.1.28（线上 enabled 的正式壳） | 8.51.x | `Checksum required when public key is present` | 没配公钥 ⇒ **不要求** ⇒ 正常 |
| 2.8.1（业主真机上的测试壳，已下线） | 8.52.x | `Checksum required` + `No checksum provided` | **无条件要求** ⇒ 全线失败 |

所以**正式用户没受影响**（他们的 3.8.0 正常收到了），受影响的只有"装了 8.52.x 的壳"的设备 ——
而这恰好包含**业主自己那台**（昨天刚装的 2.8.1 测试包）和**今后所有新打的壳**。

## 为什么这么久没暴露（三个盲区）

1. **Web E2E 结构性零覆盖**：`update.js` 在浏览器里走 `getUpdater()` 的 no-op 分支
   （`isNativePlatform()` 为 false 直接返回 null）。所有 Web/Playwright 用例**根本不会执行下载分支**。
2. **模拟器也是浏览器内核**：真机原生插件的 `requireBundleChecksum` 在模拟器里同样不会被触发。
   ⇒ 模拟器套件即使还在 CI 里，也照样抓不到（这也是 2026-09-17 删掉设备侧 CI 之后更危险的地方）。
3. **失败是静默的**：没有任何用户可见提示、没有异常上报、没有崩溃日志。若不是业主主动说
   "还是旧版"，这条链路可以一直坏着 —— 而**正式用户那边一切正常**，更让人没有理由去查。

**额外一层**：3.7.17 / 3.7.18 / 3.8.0 三个热更，对这台设备**全部没送达**。也就是说"发版成功"
（表里 enabled=true、Storage 里对象可下载、`verify-release.mjs` 全绿）在那一侧等于什么都没发生。

## 修复与防回归

### ① 数据侧：版本表加 `checksum` 列

`supabase/migration-app-hot-update-checksum.sql`（幂等）：

```sql
alter table public.app_versions add column if not exists checksum text;
```

### ② 发布侧：写 sha256，且**缺列即中止**（fail-closed）

- `scripts/release.mjs`：打包后对**同一个要上传的字节序列**算 `sha256`，写进 `app_versions.checksum`。
- `scripts/release-test.mjs`：测试通道同样处理（测试壳正是 8.52.x 那类，不写就必然装不上）。
- ⚠️ **不能把它放进 `upsertWithOptionalColumns` 的"可选列"列表**：那套机制是给 `commit_sha` 这类
  "缺了只是溯源缺失"的字段用的。checksum 缺了 ⇒ 这个版本**谁也装不上** ⇒ 必须在发布前
  **中止**而不是降级写入。所以两个脚本都在打包前探测列是否存在，缺列直接退出并打印修复命令。
- `scripts/verify-release.mjs`：回读时核对「表里的 checksum == 线上 zip 的实际 sha256」。
  写成功 ≠ 客户端拿得到，这一步把"表和对象对不上"这类问题挡在交付之前。

### ③ 客户端侧：传 checksum，并兼容老插件

`public/js/update.js`：

- 查询带上 `checksum` 字段
- `download({ url, version, checksum })`
- **兼容层**：带 checksum 失败且错误信息里含 `checksum` 时，自动**回退为不带 checksum 重试一次**
  （照顾 ≤8.51 的老插件，它们的实现只认"配了公钥才校验"）；**非** checksum 类错误（网络/404）
  不重试 —— 重下同一个 URL 只会再失败一次，还白等一个超时。

### ④ 防回归：把口径钉在断言上

`scripts/test_update_checksum.mjs`（22 项断言，纯 Node、假客户端、零网络）覆盖：

1. 版本行带 checksum ⇒ `download` 收到它
2. 版本行无 checksum（旧行）⇒ 不带这个键
3. checksum 类失败 ⇒ 自动回退重试
4. 非 checksum 类失败 ⇒ **不**重试
5. 老插件忽略 checksum ⇒ 只下载一次
6. 服务端版本 ≤ 本地 / `min_app_version` 门槛 ⇒ 不下载
7. **查询必须带出 `checksum` 字段**（回归：加列后别忘了 select）

已注册进 `ci.yml` 的 Node 回归清单。

## 关联规则

- **铁律三（交付必须让用户拿到）**：发布成功 ≠ 用户拿得到。除了"版本表 + Storage 对象"，
  还要有一条**客户端侧真实可达**的校验（checksum 一致性就是这条）。
- **铁律二（交付前必须全面测试，硬限制要列明）**：原生插件的行为**无法被 Web/模拟器覆盖**，
  这类路径必须由"设备侧证据"或"针对插件契约的单元测试"兜住，不能靠"没报错"。
- **铁律六（维度 B 正确性 / F 测试）**：依赖升级（`^8.52.1` 这种浮动范围）会**静默改变原生插件的
  调用契约**。升级依赖时要问一句："客户端调用的那个方法，签名/必填参数有没有变？"
