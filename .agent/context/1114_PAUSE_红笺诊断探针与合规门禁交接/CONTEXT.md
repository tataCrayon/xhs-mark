# CONTEXT · 推理链、已验证事实、已排除方案

> 这份文件的唯一目的是**让新会话不重走弯路**。
> 每一条都标了可信度来源：`[已验]` 跑过命令/读过代码确认 · `[用户]` 用户说的 · `[推断]` 未验证的推理。

---

## 1. 一句话背景

做 Chrome 扩展「红笺」：把已打开的小红书页面按 `领域→方向→账号→笔记` 收进可编辑的树，收藏那一刻改写标签页标题，数据纯本地。
**定位是不可动摇的地基：本地标签页管理器，不是爬虫。**

---

## 2. 已验证事实（附确认方式）

### 2.1 原型与门禁

| 事实 | 确认方式 |
|---|---|
| 六屏原型全部可交互，无死控件 | `[已验]` `test-manage.cjs` 38/38 + `test-screens.cjs` 36/36 |
| 树的行内计数 = 实际渲染子行数 | `[已验]` `audit.cjs` 9/9（counts / side-counts / accounts 三项直读 DOM） |
| 两棵树的 tab 停靠点各恰好 1 个 | `[已验]` `audit-tree-invariant.cjs`；这是本轮新增断言 |
| sloplint 在 10 个文件上 clean | `[已验]` 0 FAIL / 0 REFLEX / 0 WARN，exit 0（设计整改初期曾报 1 FAIL / 1 REFLEX / 1 WARN，逐个修掉，见存档 §12） |
| 探测脚本零副作用 | `[已验]` `test-probe-safety.cjs` 9/9：**探测期间对外请求数 = 0**、DOM 变更数 = 0、存储/标题/URL 前后一致 |
| 身份「默认识别 + 允许更正」在原型里真的生效 | `[已验]` `test-identity.cjs` 21/21；把标题改写写死账号 → 20/21 rc=1，还原后字节级一致 |
| 探针输出不含登录态 PII / `headerHtml` / 黏连字段 | `[已验]` `test-probe.cjs` 17/17（v3）；塞回 `headerHtml` + 清空 `SKIP` → 15/17 rc=1，还原后字节级一致 |

### 2.2 技术事实

| 事实 | 确认方式 |
|---|---|
| `chrome.sidePanel` 需要 Chrome 114+ | `[已验]` 需求文档 §3.2 已核 |
| `chrome.tabs.discard` 是休眠（保留状态），不是关闭 | `[已验]` 语义核对；**LRU 只能用 discard，绝不 close** |
| `z-index` 超过 `2147483647` 会溢出成负数、覆盖层消失 | `[已验]` 数值边界；方案里用 `2147483000` |
| 小红书是 SPA，切笔记/进主页不重载 | `[已验]` 行为事实；注入层必须自己监听 pushState/popstate，**150ms 后再判断**（等 React 换完 DOM） |
| 小红书笔记详情页右侧有竖排互动栏（点赞/收藏/评论） | `[已验·反证]` **两份真实样本 `rail` 均为 `[]`**，笔记页与账号主页都不存在竖排互动栏；实际是详情栏底部**横排**互动条（y≈1183）。§5.9 ③ 与 §4 的 `rightInset` 避让方案已作废 |
| 小红书作者名在 `<a href="/user/profile/<id>">` 里 | `[已验·反证]` 2026-11-14 真实笔记页：这个 href 模式同时用于登录用户自己、底部频道、推荐卡片作者；取第一个会拿到「我」。**语义锚点稳定但角色不唯一，v2 的核心假设被推翻**。账号主页二次实测复现同一个假值 → 系统性缺陷，见 §2.2.2 |

### 2.2.1 真实笔记页样本带来的四条硬事实（2026-11-14）

样本落在 `prototype/.hallmark/fixtures/xhs-note-real-20261114.json`（已脱敏）。账号主页样本仍缺。

| 事实 | 证据 |
|---|---|
| `a[href*="/user/profile/"]` 有**角色歧义** | 16 条命中里前 2 条是登录用户「我」（`link-wrapper` / `bottom-channel`），后 14 条是推荐卡片作者（`author`）。v2 取第一个 → `userId`/`nickname`/`avatar` 三项 high，但**全是登录用户自己的** |
| 当前笔记与推荐流没有 DOM 边界 | `title` 取到推荐瀑布流第一张卡片（`a.title` at [208,626]）「留子笑死！…」；`counts` 6 个数字（867/513/69/60/206/207）全是推荐卡点赞数。真正打开的笔记是「雷军说，他陷入了严重的内耗」/「听Ta说」 |
| 右侧**没有竖排互动栏** | `rail: []`。实际是「左侧推荐瀑布流 + 右侧详情栏 + 详情栏底部**横排**互动条」：`collect-wrapper` at [1294,1183]、`share-wrapper` at [1423,1183]，viewport 1619×1263 |
| `__INITIAL_STATE__` 扫描打出登录用户 PII | `hitCount: 1073`；`user.userInfo._rawValue.redId/nickname/desc/userId` 命中的是**登录用户自己**而非笔记作者；前 24 条命中还是 ICP 备案信息噪声 |

> ⚠️ `verdict` 那句「身份三件套全 high」是**假阳性**：置信度标签没错，值全错。
> 所以 **T2 不能按「全 high → 不做骨架态」这条判据走**，必须先解决角色识别：把判据限定在「当前笔记详情栏」容器内，并给身份结果加一步用户确认/更正。

### 2.2.2 账号主页样本与 T1 的最终判定（2026-11-14 10:15）

样本落在 `prototype/.hallmark/fixtures/xhs-profile-real-20261114.json`（已脱敏）。**T1 至此完成**，两份样本的交叉证据见该 fixture 的 `crossPageEvidence` / `t2Verdict`。

| 事实 | 证据 |
|---|---|
| **两份独立页面报出的身份三件套完全相同** | `kind=note` 与 `kind=profile` 都报 `userId=614363ea…` / `nickname=我` / 同一张 24×24 头像 src。证明命中的是**与页面内容无关的全局侧边栏元素**，不是偶发取错，是系统性选错锚点 |
| **URL 是零歧义的 L0 锚点** | `/user/profile/<id>` 路径直接给主页作者 userId（`5d3494ac…`）；笔记页 `/explore/<noteId>` 给笔记 ID。不依赖 DOM，改版不动 |
| **账号主页有专属、干净、结构化的 state 分支** | `__INITIAL_STATE__.user.userPageData._rawValue.basicInfo` 含 `nickname / redId / ipLocation / desc`，无标签前缀、不含登录态字段；登录用户在另一个分支 `user.userInfo`，边界天然清晰。笔记页样本里没有这个分支 |
| **L2 容器已验证可达，但作者字段未定位**（2026-11-14 22:17 第三份样本） | 笔记页 `note.noteDetailMap[<urlId>]` 存在且用 URL noteId 精确命中当前笔记（`hasMap/hasNote: true`），但 `n.user` 不存在（`authorKeys: null`），`noteKeys = note/comments/currentTime/widgets/seoRobots` → 作者疑似在 `n.note` 子对象，`未定位` 前不得作为身份证据。`mapKeys=4` 说明缓存多条笔记，**取首条会串到别的作者**。样本 `prototype/.hallmark/fixtures/xhs-notedetailmap-real-20261114.json`；见存档 `TASK.md §14` |
| **L2 作者字段已定位**（2026-11-14 22:54 第四份样本） | `note.noteDetailMap[<urlId>].note.user = { userId, nickname, avatar, xsecToken }`，`authorKeys: null`（无 `.note.author` 分支）。第三份样本报「未定位」只因当时查的 `n.user` 少了 `.note` 一层。**白名单驱动**只取三件套，token 类字段绝不读取；`title / desc / imageList / atUserList` 一律不读。`mapKeys=4` / `hasCurrentId=true` 二次确认 URL 索引。样本 `prototype/.hallmark/fixtures/xhs-noteauthor-real-20261114.json`，判据落地见存档 `TASK.md §15` |
| **账号主页有一整套专属 DOM 身份区** | `div.user-nickname` / `img.user-image`(163×163) / `div.user-content` / `div.user-desc` / `div.user-interactions`。`census` 里 probe **已经找到了**这些元素，只是 `fields` 提取逻辑没用它们 → 数据都在，是判据选错了，不需要重写采集层 |
| **「多数投票」是陷阱** | 主页上 `a[href*="/user/profile/"]` 后 14 条 userId 恰好都等于主页作者（整页笔记同一作者），笔记页里登录用户「我」占 2 票为最高频。用「出现最多的 userId」会在主页碰巧对、笔记页错 —— 跨页面不稳定的假绿 |
| **PII 泄漏第二次复现** | `hitCount: 277`，`user.userInfo` 的登录用户 redId/nickname/desc 又被打出；`headerHtml` 还带整段 header HTML 与 base64 logo。从「发现」升级为「确认的系统性缺陷」 |

> ✅ **T2 已判定**（判据见 §6.3）：**不能**稳定从 `a[href*="/user/profile/"]` 拿到身份三件套 → 走「不能」分支，**必须做骨架态 FAB + 重试/确认**，§6.1 首行与需求文档 §5.9 ④ 的「字段还没渲染完」态从可选变必需。
> 但**不需要整体转 `__INITIAL_STATE__`**：真实数据给出第三条路 —— 按页面类型分流 + 分层锚点（L0 URL → L1 页面专属容器 → L2 结构化兜底 → L3 用户确认），详见存档 `TASK.md` §11。
> 骨架态语义要扩写：不只「字段还没渲染完」，还要覆盖「字段渲染完了但身份不确定 / 与 URL 不一致 / 用户否认」的**降级待确认态**。
>
> ✅ **2026-11-14 22:17 追加（D5 已拍板 B）**：主体「DOM 为主、state 兜底」不推翻，按页面类型分流 —— **账号主页 `/user/profile/<id>` 允许 `user.userPageData._rawValue.basicInfo` 优先**（DOM 交叉校验，不一致则降级待确认、不落库）；**笔记页 `/explore/<id>` 维持 DOM 为主**，L2 仅兜底且作者字段未定位前不参与身份判定。零请求 / 零上传 / 跳过 `user.userInfo` 与 `global.appSettings` / 不取 `xsecToken` / 隐私说明措辞不变。完整约束见存档 `TASK.md §14.3`，由 `test-l2-contract.cjs` 守着。

> ⚠️ **一处自我修正**：§10.3 P1 曾写「管理页账号卡的 306 / 2万 / 9.6万 在真实笔记页根本没有来源」。账号主页的 `div.user-interactions`「15关注251粉丝1万获赞与收藏」是真实数据，所以不能说「没有来源」。**结论不变，理由改**：只有恰好打开主页才读得到、属平台侧统计而非本地事实、实测值 15/251/1万 与原型编的也对不上 → 仍应换成本地数据（收藏篇数、上次整理时间）。

### 2.3 合规机制

| 事实 | 确认方式 |
|---|---|
| 平台能标记账号的输入只有三类：网络请求、页面行为事件、Cookie/登录态 | `[已验]` 风险模型推理，写入 `COMPLIANCE.md` §2 |
| 插件三者都不产生 → 服务端收不到我们发起的请求 → 账号风险模型里不可见 | `[已验]` 由 `test-probe-safety.cjs` 的「请求数 = 0」断言支撑 |
| 读 `__INITIAL_STATE__` 不产生请求，与读 DOM 在"污染"维度等价 | `[已验]` 它是 HTML 内联 JSON（D5 已定；2026-11-14 22:17 起账号主页按拍板 B 改为 state 优先，笔记页仍仅作兜底） |

---

## 3. 走过的弯路（⚠️ 最重要，别重犯）

### 3.1 探测脚本 v1 拿 class 名当判据 —— 结论全错

**发生了什么**：v1 按"class 名含 avatar / nickname"给字段打分。自测时，它在模拟页上把**明明存在的昵称和封面**判成 0 分。

**为什么错**：`class` 正是小红书改版会变的东西。**用不可靠的判据去回答"可不可靠"，结论一定错。**

**v2 怎么改的**：从**功能性锚点**出发 —— `a[href*="/user/profile/"]` 里的 `href` 是行为的一部分，改版不会动它。于是同一个 `<a>` 里可以同时拿全 `userId` / `nickname` / `avatar`，三项都是 `high`。话题走 `a[href*="/search_result"]`（也是 `high`）。

**留给新会话的规矩**：给字段判据打分时，**先问"这个判据会不会因为改版而消失"**。会消失的（class 名、DOM 位置、文本样式）只能当"对照"，不能当"证据"。

**2026-11-14 补记（镜像重演）**：真实页面证明「判据稳定」≠「判据正确」。`a[href*="/user/profile/"]` 确实改版不动，但同一个模式在页面上承担了三种角色（登录用户「我」/ 底部频道 / 推荐卡片作者），脚本取第一个就取到了「我」，还给了 high。下次打分要多问一句：**这个判据在页面上有几个实例，它们是不是同一个东西？** 只有一个实例，或能唯一限定到某个容器，才配叫 high。详见 §2.2.1。

**2026-11-14 第二次补记（跨页面复现）**：账号主页样本给出与笔记页**逐字相同**的三项错误值（`614363ea…` / 「我」/ 同一张 24×24 头像 src）。这把「判据稳定 ≠ 判据正确」从一次观察升级为系统性结论：**只要判据落在全局侧边栏元素上，换任何页面都会得到同一个错误答案**。打分时再加一问：**这个判据的结果会不会随页面内容变化？** 完全不变化的，多半是取到了侧边栏这类全局元素。
另外发现一个更隐蔽的坑：账号主页上 14 条 profile 链接恰好全指向主页作者，笔记页里「我」反而是最高频 —— **用「出现次数最多的 userId」做多数投票会在主页碰巧正确、在笔记页错误**，属于跨页面不稳定的假绿，不能用来掩盖角色歧义。详见 §2.2.2 与存档 `TASK.md` §11.3。

### 3.2 「扫描器本身要能失败」

`test-probe-safety.cjs` 里有一条断言是"喂一段违规代码（含 `fetch` + `localStorage`）给扫描器，必须被抓出来"。
原因：**永远返回空的检查器比没有检查器更危险** —— 它会给你虚假的安全感。

### 3.3 兼容处理：`STATE.json` 的 BOM 问题

PowerShell 的 `Set-Content -Encoding UTF8` 会写 BOM，导致 `JSON.parse` 报 `Unexpected token '﻿'`。
修法：用 `[System.IO.File]::WriteAllText($p, $text, (New-Object System.Text.UTF8Encoding($false)))`。

### 3.4 别被 PowerShell 的乱码骗了

`Get-Content HANDOFF.md` 曾显示成乱码，那是**控制台编码问题，不是文件损坏**。用 read 工具读文件本身是正常的 UTF-8。

---

## 4. 已排除的方案（附排除原因）

| 方案 | 为什么排除 |
|---|---|
| **做成 Electron / 桌面应用** | D6 已否。`tabs` 改写标题 / `discard` / `sidePanel` 三件事应用都做不到；Electron 等于让用户换浏览器、重新登录 |
| **桌面应用 + 本地 Node 旁路做 Markdown 导出/备份** | 安装步骤从"拖个文件夹"变成"装扩展 + 装程序 + 开机自启"。Blob + `chrome.downloads` 够用 |
| **小红书开放平台 API** | 个人开发者无读笔记权限；QPS 默认 1 |
| **第三方数据 API（极致了、Apify）** | 商业分发 = 替别人批量抓，责任转移不掉 |
| **iframes 嵌小红书做阅读器** | 引入第三方 Cookie 与请求，违反定位。阅读器渲染**我们缓存的内容** |
| **首页信息流也挂 FAB** | 会一直盖内容，正是我们不想成为的那种插件。只在笔记详情页 + 账号主页挂 |
| **FAB 固定右下角 24px** | ~~会撞右侧竖排互动栏~~ **2026-11-14 两份真实样本 `rail` 均为 `[]`，此前提不成立**。仍不能固定右下角（会撞详情栏底部横排互动条，collect/share 在 y≈1183），改为检测底部互动条 bbox 上移、或以作者行内小按钮作主入口；可拖拽 + 记住位置仍然成立。`rail.rightInset` 无输入，**不得再引用** |
| **给字段做"自动补全/预取封面"** | 直接产生平台可见请求 = 越线。链接存原文，失效就失效 |
| **收藏时校验链接有效性** | 一次 HEAD 请求就是一次平台可见访问。"感觉在做好事"的越线点 |
| **把 `manage.js` 重构到 `window.UI`** | 管理页版本带撤销快照，27+ 交互测试会回归 |
| **多 Profile 自动同步** | 需要服务器 + 隐私政策复杂度陡增；个人研究笔记同步出去意义不大 |

---

## 5. 别引用的假事实

> ⚠️ 网传「小红书开放平台 `/api/v1/note/detail`，QPS=5，日限 5000」**未能在官方文档验证，是编的**。
> 任何地方都不要引用它。数据来源只有一条路：解析用户已打开页面的可见 DOM（+ D5 允许的、按页面类型分流的内联数据）。

---

## 6. 已知缺口（新会话要补的）

### 6.1 注入层状态（2026-11-14 10:40 更新：两个必需态已有设计稿）

| 状态 | 现状 |
|---|---|
| 字段还没渲染完（300–800ms） | 🔶 **T2 判定为必需**，语义扩写成「降级待确认态」；`states.html` 四态已有设计承载；**扩展层已落地**：content script 读不到字段时渲染骨架态 FAB 与待确认身份区，真机 30/30。见 §2.2.2 / §6.3 / 存档 §16 |
| **身份不确定 / 与 URL 不一致 / 用户否认识别结果** | ✅ **设计已落地**：`states.html` 新增「身份识别的三种结果」（确认 / 待确认 / 读不到），`inject.html` 面板加身份确认区 + 一步更正；用户拍板走「**默认识别 + 允许更正**」，不是必须手动选作者。由 `test-identity.cjs` 21/21 守着；**扩展层已落地**：`src/content/App.tsx` 身份确认区 + 一步更正，更正后的账号驱动树归属与标签页标题，真机 30/30（存档 §16） |
| 账号已存在树里 | ⬜ 未设计。应该读「已在 串珠领域 / 做手链的」+「换到…」，而不是单纯禁用按钮 |
| 收藏中 / 失败（页面改版读不到字段） | ⬜ 未设计 |
| 首次安装引导 | ⬜ 未设计。页面顶部窄提示条，点「知道了」永不再现 |
| 深色主题 + 视频/图集版式 | ⬜ 未设计 |

### 6.2 实现层现状（2026-11-15 00:40 更新）

- ✅ `extension/` 的 **M0 零构建静态骨架**已存在：`manifest.json` / module service worker / 空 sidePanel / content 占位；`tests/` 扩展门禁已写（27/27 · 8/8 · 7/7 · 19/19 · 30/30），另有一键 `npm test`
- ✅ **业务实现已落地**（2026-11-15 00:40）：`src/` 共享纯函数层（board / title / messages / page-fields / storage）+ `src/content/extract.ts` + content / worker / sidepanel 三个 React 入口齐备；按 HANDOFF §7.1 的 React + TS + Vite + Zustand 构建，`npm run build` 三次 IIFE 产物覆盖 `extension/` 同名路径，入口名与 manifest 引用均不变（存档 §16 / HANDOFF §7.15）
- ✅ 人工 load unpacked 验收已自动化完成（2026-11-14 17:10）：`tests/verify-live-extension.cjs` 19/19；旧「Chrome 157 脚本加载不了」结论作废，真因是 Puppeteer 默认 `--disable-extensions`，见 HANDOFF §7.12
- ✅ **T2 判据已落地**（2026-11-14 22:54）：四份样本齐、L2 作者字段已定位、`src/content/extract.ts` 纯函数写成，`tests/test-extract.mjs` 24/24 直接测真 TS；红线扫描补上 `src/` 盲区。见存档 `TASK.md §15`。
- ✅ **运行链路已接通、核心闭环可跑**（2026-11-15 00:40）：React + TS + Vite + Zustand 构建链落地，三个 IIFE 产物覆盖 `extension/` 同名路径且 manifest 未改；content script 注入层 / worker / 侧边栏主界面全接上；真机端到端 30/30、`npm test` 17/17。见存档 `TASK.md §16`。
- ⬜ **剩余只是增强里程碑**：M3 账号卡 / M4 笔记卡网格 / M5 阅读器 / M5.8 独立管理页 / M7 LRU / M9 AI 仍未接进扩展层，原型设计稿都在，不影响已交付闭环。

### 6.3 M1 blocker 的精确定义（✅ 2026-11-14 已判定）

不是"DOM 能不能解析"，而是：**身份三件套（userId / nickname / avatar）能否稳定从 `a[href*="/user/profile/"]` 拿到**。
- 能 → 不做骨架态，直接进 M2
- 不能 → 要么做骨架态 + 重试，要么整体转 `__INITIAL_STATE__`

> ✅ **判定：不能。** 两份独立页面（笔记页 / 账号主页）都把三件套报成登录用户「我」，且三项错误值逐字相同 → 系统性选错锚点，不是偶发。走「不能」分支 → **必须做骨架态 FAB + 重试/确认**。
> **但第二个选项要改写**：真实数据给出了比「整体转 state」更优的第三条路 —— **按页面类型分流 + 分层锚点**（L0 URL / L1 页面专属容器 / L2 结构化兜底 / L3 用户确认）。理由：账号主页的 `user.userPageData.basicInfo` 干净且不含登录态，笔记页的 `note.noteDetailMap` **容器已验证、作者字段已定位**（2026-11-14 22:54，见 §2.2.2 / 存档 §15）；整体转 state 会同时丢掉 URL 这个零歧义锚点。完整判据见存档 `TASK.md` §11 与 `CONTEXT.md` §2.2.2。
> **骨架态语义扩写**：降级待确认态，覆盖「身份不确定 / 与 URL 不一致 / 用户否认」，不只是加载占位。
>
> ✅ **2026-11-14 10:40 产品拍板**：L3 走「**默认识别 + 允许更正**」（不是必须手动选作者）。原型层已落地并由 `test-identity.cjs` 21/21 守住；写 `extract.ts` 时 L3 的默认值可来自 L0/L1/L2 的最佳结果，但**必须留一步可更正入口，且任何 high 都不得直接落库**。详见存档 `TASK.md` §12。

---

## 7. 手上的工具与规矩

- **改原型必跑**：`audit.cjs` / `test-manage.cjs` / `test-screens.cjs` / `test-probe.cjs` / `test-probe-safety.cjs` / sloplint
- **门禁先行**：任何新脚本，先写"它会怎么失败"，再写它做什么
- **文案纪律**：产品名/描述不出现「采集 / 爬取 / 批量 / 抓取」
- **Chrome 路径**：`C:\Program Files\Google\Chrome\Application\chrome.exe`（新 shell 里要自己 `$env:CHROME_PATH`）
- **puppeteer 根**：`F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/`
