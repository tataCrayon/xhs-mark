# TASK · 红笺 · 从原型进入 M0 编码（含 M1 前置探测）

> 类型：**PAUSE**（进度存档）· 存档时间：2026-11-14 09:15
> 这个文件是**索引**，读完它之后按 §4 的顺序读关联文件。

---

## 1. 目标锚点三元组

| 项 | 内容 |
|---|---|
| **用户初始诉求（原话）** | "把已经打开的小红书页面做成可编辑的树（领域→方向→账号→备注），保存时改写标签页标题，纯本地，不爬" |
| **最新明确目标（2026-11-11）** | 原型已验收（"这个设计已经可以了"）；形态定为**只做浏览器扩展**（D6）；用户要求"我们很多小的实现，比如这个探测脚本，都可以先跑一遍，注意，我们的插件要合规，不要触犯小红书的排虫或者类似的违规事件导致账号污染" |
| **当前停驻点** | ✅ **核心闭环已做成可运行的产品**（2026-11-15 00:40，见 **§16**）：React + TS + Vite + Zustand 构建链落地，三入口产物直接覆盖 `extension/`（manifest 未改）；content script 注入层 + service worker + 侧边栏主界面全部接通，「识别 → 默认采用/一步更正 → 归类 → 收进红笺 → 标题改写 → 树 → 整理 → 导入导出」真机 30/30 验收通过。`npm test` 一键 17/17 全绿。**未做完的只有增强里程碑**（M3 账号卡 / M4 笔记卡筛选 / M5 阅读器 / M7 LRU / M9 AI），核心产品已可用。详见 §11–§16 |

---

## 2. 状态一句话

**研究 + 需求 + 可交互原型 + 合规门禁 + 判据层 + 完整运行链路全部落地，产品核心闭环已能在真实 Chrome 里跑通。** 按既定选型接上 React + TS + Vite + Zustand 构建链（§16.2），`extension/` 三个入口由 `npm run build` 产出且 manifest 引用路径不变；content script 用 Shadow DOM 挂注入面板，worker 用 MAIN world 白名单读取 + `storage.local` 落库 + 改写标签页标题，侧边栏是 React 树（归位 / 搜索 / 整理 / 导入导出）。真机端到端 **30/30** 覆盖默认识别、一步更正、标题跟随、落库白名单、树与 signature、路由感知、零真实请求（§16.5）；`npm test` **17/17** 全绿。**剩下的只有增强里程碑，不是阻塞项**（§16.8）。

---

## 3. 已拍板的决策（不可推翻，含依据）

| # | 决策 | 结论 | 依据 |
|---|---|---|---|
| D1 | 是否上架 Chrome Web Store | **不上架，自用** | 上架显著提高被平台注意的概率；且不上架只影响分发，不影响 API 能力 |
| D2 | 多账号登录态隔离 | **移出范围**，插件不碰 Cookie | 多用 Chrome Profile；注意 `storage.local` 跨 Profile 隔离会导致树分裂 |
| D3 | AI 辅助分类 | **先不做** | 手动分类未跑顺 |
| D4 | 注入层归类默认值 | **「上次位置」成立** | 用户 2026-11-08 确认"基本集中在一两个方向" |
| D5 | 是否读 `__INITIAL_STATE__` | **DOM 为主，state 兜底**；**2026-11-14 22:17 追加例外（用户拍板 B）：账号主页单独走 state 优先，DOM 交叉校验；笔记页维持原样** | 2026-11-11 定；例外见 §14.3。D5 主体不推翻，只按页面类型分流；仍零请求零上传，隐私说明如实写 |
| **D6** | **形态：扩展 vs 应用** | **只做浏览器扩展** | 2026-11-11 定。`tabs` 改写标题 / `tabs.discard` / `sidePanel` 三件事桌面应用都做不到；Electron 等于让用户换浏览器 |

---

## 4. 新会话开场必读（按顺序，共 4 个文件）

| 顺序 | 文件 | 为什么读 |
|---|---|---|
| 1 | 本文件 | 索引与断点 |
| 2 | `CONTEXT.md`（同目录） | **推理链**：已验证事实 / 已排除方案 / 走过的弯路。**不看这个会重走 v1 探测脚本的错** |
| 3 | `HANDOFF.md` §1、§3、§7.4、§7.7、§7.8 | 状态总览、三件定死的事、门禁命令、注入层方案、合规门禁 |
| 4 | `小红书树状管理插件-需求文档.md` §1.5、§5.9、§6.1 | 定位红线、注入层落地六条、决策表 |

> ⚠️ 读 `HANDOFF.md` 时若 PowerShell 里显示成乱码，那是**控制台编码问题，不是文件损坏**——用 read 工具读，文件本身是 UTF-8 正常的。

---

## 5. 任务项清单

### ✅ 已完成（原型层，全部有门禁守着）

- [x] 六屏可交互原型（侧边栏 / 管理页 / 阅读器 / 注入层 / 弹窗 / 状态）
- [x] 死控件清零：新建分类、整理树、查看全部、搜索、⌘ 多选、右键菜单、快捷键、翻页、收藏面板
- [x] 两棵树的 roving tabIndex（每棵树 1 个 tab 停靠点）
- [x] 需求文档 §5.9 注入层落地方案（Shadow DOM / SPA 路由 / FAB 避让 / 状态矩阵 / 数据流 / 字段提取）
- [x] `probe-xhs.js` 字段探测脚本（**v3**：语义锚点 + 身份块 + 输出卫生三条硬规则）
- [x] `test-probe.cjs` **17/17**（判据方向 + 输出卫生 + 主页字段拆分 / PII 隔离）
- [x] `test-probe-safety.cjs` 9/9（零副作用）
- [x] `test-identity.cjs` **21/21**（「默认识别 + 允许更正」契约，2026-11-14 新增）
- [x] 原型设计整改 P0/P1/P2（身份确认位 / 本地事实指标 / signature 标题 / 三种身份态 / 布局打磨），见 **§12**
- [x] `COMPLIANCE.md` 六条红线 R1–R6 + 账号污染机制说明

### ⬜ 待办（按顺序）

| # | 任务 | 前置 | 说明 |
|---|---|---|---|
| **T1** | ✅ **2026-11-14 完成**：真实笔记页 + 账号主页两份 `probe-xhs.js` JSON 均已回传并脱敏落盘 | — | 见 `prototype/.hallmark/fixtures/xhs-{note,profile}-real-20261114.json`。**不再是阻塞项** |
| **T2** | ✅ **判定 + 判据实现完成（2026-11-14 22:54）**：`src/content/extract.ts` 纯函数落地，四层锚点按 D5=B 分流、白名单取三件套、禁止取映射表首条；`tests/test-extract.mjs` 24/24 行为门禁直接 import 真 TS；红线扫描已纳入 `src/`（13/13）。完整结论见 §11 / **§15**。**仍待接入扩展运行链路**（属 T7 / T6） | T1 已解 | **判定 = 身份三件套不能稳定从 `a[href*="/user/profile/"]` 拿到 → 必须做骨架态 FAB + 确认**；四份样本把 L0 / L2 判据全部钉死 |
| T3 | **M0：建 MV3 骨架**（`manifest.json` + service worker + 空 sidePanel + content script 占位），能 load unpacked | 无（可与 T1 并行） | 权限白名单：`storage`/`tabs`/`sidePanel`/`scripting` + `host_permissions: xiaohongshu.com` |
| T4 | `test-invariants.cjs`：扫源码禁 `setInterval`/`fetch`/`x-s`/`x-t` + 违禁文案 | T3 | COMPLIANCE.md §3 已列规格 |
| T5 | `test-manifest.cjs`：权限白名单，出现 `cookies`/`webRequest`/`<all_urls>` 直接失败 | T3 | 同上 |
| T6 | M2：归位 + 标签页标题改写（**核心价值，优先于其他 UI**） | T3 | |
| T7 | M5.5：注入层（Shadow DOM 挂载 + SPA 路由 + FAB 避让） | T2、T3 | 原型层身份确认/三种身份态已设计落地（§12），**扩展实现待做**；状态矩阵剩余 4 态仍未设计（见 `CONTEXT.md` §6.1） |

---

## 6. 边界与约束（动作边界）

**必须做**
- 任何新脚本先有门禁，再谈功能
- 每次改原型跑 HANDOFF §7.4 的五条命令
- 扩展代码只申请白名单权限

**明确不能做**（红线，摘自 `COMPLIANCE.md`）
- ❌ 无「一键采集 / 批量抓取 / 导出全部」入口
- ❌ 无定时器 / 轮询 / 自动翻页
- ❌ 不逆向 `x-s` / `x-t` 签名
- ❌ content script 里出现 `fetch` / XHR（**这条最容易被"顺手补全"破坏**）
- ❌ 收藏时"顺手校验链接有效性"（一次 HEAD 请求就是一次平台可见访问）
- ❌ 读写 Cookie、读 `xsecToken` 类字段
- ❌ 文案出现「采集 / 爬取 / 批量」

**不要做的事**
- 不要重构 `manage.js` 到 `window.UI` 上（管理页版本带撤销快照，27+ 交互测试会回归）
- 不要把 `side-panel.html` 的笔记行从 `<button>` 改回 `<div>`（`side-panel.js` 依赖它）
- 不要用"开放平台 API"那套说法（那是编的，见 CONTEXT.md §5）

---

## 7. 验收标准

本次存档本身：新会话只看 `.agent/context/1114_PAUSE_.../` + 关联文件，能回答——
1. 用户最初要什么、后来变没变？→ §1
2. 哪些已验证、怎么验的？→ CONTEXT.md §2
3. 停在哪、为什么停？→ §1 当前停驻点 + CONTEXT.md §3
4. 下一步做什么、什么不能做？→ §5 任务项 + §6 约束

---

## 8. 门禁现状（新会话第一步可跑，验证环境没问题）

```bash
export CHROME_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe"
export NODE_PATH="F:\ProgrammingEnvironment\nvm\v22.17.0\node_modules"
node prototype/.hallmark/audit.cjs              # 期望 9/9
node prototype/.hallmark/test-manage.cjs        # 期望 38/38
node prototype/.hallmark/test-screens.cjs       # 期望 36/36
node prototype/.hallmark/test-probe.cjs         # 期望 17/17（v3）
node prototype/.hallmark/test-probe-safety.cjs  # 期望 9/9
node prototype/.hallmark/test-identity.cjs      # 期望 21/21（2026-11-14 新增）
node prototype/.hallmark/test-l2-contract.cjs   # 期望 49/49（四份样本 + D5 拍板 + T2 前置约束）
node --experimental-strip-types tests/test-extract.mjs  # 期望 24/24（直接测真 TS 判据）
node --experimental-strip-types tests/test-runtime.mjs  # 期望 42/42（运行链路行为，2026-11-15 新增）
node tests/test-invariants.cjs                  # 期望 27/27（含 src/ 与三个构建产物）
node tests/test-manifest.cjs                    # 期望 8/8
node tests/test-sidepanel.cjs                   # 期望 7/7
node tests/verify-live-extension.cjs            # 期望 19/19（真实 Chrome 加载扩展 + 打开侧边栏）
node tests/verify-live-flow.cjs                 # 期望 30/30（真机完整闭环，2026-11-15 新增）
```

> ✅ **2026-11-15 起推荐用一条命令代替上面全部**：`npm test`（`tests/run-all.mjs`：类型检查 → 构建 → 14 条门禁 → Hallmark 体检，17/17）。单独构建用 `npm run build`。

sloplint：`node .agents/skills/hallmark/scripts/sloplint.mjs prototype --scope app --genre modern-minimal --render`
（它把 banner 写到 stderr，PowerShell 里会误报 exit 1 —— 加 `2>$null` 再查 `$LASTEXITCODE`）

---

## 9. 续跑记录 · 2026-11-14 上午（新会话，按 §4 索引恢复）

**开头先跑了 §8 五条门禁**：9/9、38/38、36/36、12/12、9/9 全绿，环境没问题。
然后按 `MAP.md` §3 的次序 1 开工 —— **T3 不等 T1，两条线并行**。

### 已完成

| # | 任务 | 产出 | 验证 |
|---|---|---|---|
| **T3** | M0 MV3 骨架 | `extension/`：`manifest.json`（白名单权限 + `minimum_chrome_version: 116`）、`background/service-worker.js`（只设 `openPanelOnActionClick`）、`content/placeholder.js`（**零运行期行为**）、`sidepanel/` 空面板 + 令牌子集 + 两项纯本地自检 | 静态 8/8、渲染 7/7；人工 load unpacked 待做 |
| **T4** | 源码红线门禁 | `tests/test-invariants.cjs` | 10/10；真实注入 `setInterval` → rc=1 |
| **T5** | 权限白名单门禁 | `tests/test-manifest.cjs` | 8/8；真实注入 `cookies` → rc=1 |
| 附加 | 渲染 + 零联网门禁 | `tests/test-sidepanel.cjs` | 7/7；页面 3 个请求全是 `file://`，零 http(s) |

八条门禁一条不落：原型 9/9 · 38/38 · 36/36 · 12/12 · 9/9，扩展 10/10 · 8/8 · 7/7。

### 三个必须带走的结论

1. **技术选型没变**（HANDOFF §7.1 的 React + TS + Vite + Zustand）。M0 刻意用**零构建静态骨架**，只为先消掉「能不能 load unpacked」这个不确定性；M2 接业务代码时把 sidePanel / worker 换成构建产物，入口名不变，返工范围就是这几个占位文件。
2. ~~**别再花时间用命令行自动加载扩展**~~ → ⚠️ **2026-11-14 17:10 已推翻，见 §13**：命令行开关 `--disable-extensions-except` 确实被 Chrome 157 正式版禁止，但**真因是 Puppeteer 默认注入 `--disable-extensions`**，把整个扩展系统关掉了；移除后 CDP `Extensions.loadUnpacked` 能真的装上并启用扩展。这条结论当时没检查 `browser.process().spawnargs`，别再照抄。
3. **白名单是有意的**：M8 导出若要 `downloads` 权限，先改白名单再申请；R6 门禁会拦「批量」，需求文档 F11 的「批量整理」在扩展 UI 里要换成「多选 / 整理模式」。

### 现在仍卡在人的两件事

| 事 | 谁做 | 为什么 |
|---|---|---|
| **T1**（唯一阻塞项，未变） | 用户 | 真实笔记详情页 + 账号主页各跑一次 `prototype/.hallmark/probe-xhs.js`，回传 2 份 JSON → 决定 T2 要不要做骨架态 |
| ~~**人工 load unpacked 验收**~~ | ✅ **已由脚本完成（§13）** | 见上第 2 条的修正；`verify-live-extension.cjs` 19/19 覆盖无报错、已启用、service worker、面板渲染与 `sidePanel.open` |

两件都不依赖对方，可以先做任意一件。**下一步仍是 T6（M2 归位 + 标题改写，核心价值）**，但要等骨架人工验收确认能加载。

> ⚠️ **2026-11-14 17:10 更正**：本节的「人工验收」已自动化完成，见 **§13**；T1 也已完成，见 §11。此处保留原文只为记录当时判断，最新状态一律以 §11 / §12 / §13 为准。

---

## 10. 续跑记录 2 · 2026-11-14 上午（T1 笔记页样本 + Hallmark audit）

### 10.1 T1 到了一半，而且带回来一个假阳性

用户在**真实笔记详情页**跑了 `probe-xhs.js` v2 并回传 JSON；**账号主页那一份仍缺**，T1 未全部完成。样本已脱敏落到 `prototype/.hallmark/fixtures/xhs-note-real-20261114.json`。

> ⚠️ **`verdict` 那句「身份三件套全 high」是假的**：置信度标签没错，**值全错**。
> `a[href*="/user/profile/"]` 在页面上有 16 个实例、3 种角色（登录用户「我」×2 / 推荐卡片作者 ×14），脚本取第一个 → `userId` / `nickname` / `avatar` 全是**登录用户自己**；`title` 取到推荐瀑布流第一张卡片；`counts` 6 个数字全是推荐卡的点赞数。真正打开的笔记是「雷军说，他陷入了严重的内耗」/「听Ta说」。
> 若照这个结论直接进 T2/M2，标签页会被写成「我 · 留子笑死！外国人吐槽…」。详见 `CONTEXT.md §2.2.1`。

另外 `rail: []` —— 需求文档 §5.9 ③ 假设的「右侧竖排互动栏」不成立，实际是**详情栏底部横排互动条**（collect/share 在 y≈1183）。FAB 避让方案要改。

### 10.2 Hallmark audit 结果（设计专属 Skill）

`node .agents/skills/hallmark/scripts/sloplint.mjs prototype --scope app --genre modern-minimal --render`
→ **`clean. 0 FAIL, 0 REFLEX, 0 WARN across 10 file(s)`**（30 张截图在 `prototype/.hallmark/shots/`）。

按 Hallmark v2.0.0 的规矩，对已有设计只走 `audit`，**这一轮没有改任何原型文件**。静态门禁干净 ≠ 没有优化空间：Floor 层确实无可修，空间在 judged gates、Finish checks 与**被真实数据推翻的产品假设**。

### 10.3 优化空间清单

| 级 | 问题 | 位置 / 证据 | 建议 |
|---|---|---|---|
| **P0** | 身份识别会取成登录用户自己 | 真实样本 §10.1 | 注入层面板加「识别到的账号」确认/更正位；`extract` 判据先限定「当前笔记详情栏」容器 |
| **P0** | FAB 避让依据消失 | `rail: []`，§5.9 ③ | 改为避让底部横排互动条，或以作者行内按钮作主入口 |
| **P0** | `title` / `counts` 取推荐流 | `a.title` at [208,626]、6 个 like-wrapper | 先定义「当前笔记」的 DOM 边界，再谈置信度 |
| **P1** | 编造指标（Hallmark 46a） | `manager.html` 账号卡 306 / 2万 / 9.6万、笔记卡 62/41/28/93；真实笔记页拿不到这些 | 换成本地真实数据（收藏篇数、上次整理时间） |
| **P1** | 侧边栏看不到「标题改写」这个 signature | `side-panel.html` 选中笔记条只有批注/标签 | 展示写入后的标签页标题，让核心价值可见 |
| **P1** | 缺「身份不确定 / 字段读不到」态 | `states.html` 出错态写的是「页面没读到内容」 | 改成具体可操作：「没认出这条笔记的作者」+ 下一步 |
| **P1** | state 扫描回传登录用户 PII | `hitCount: 1073`，`user.userInfo` 的 redId/nickname/desc 进输出 | 收敛 `WANT`、跳过 `user.userInfo` / `global.appSettings` |
| **P2** | 中点连接的 meta 串（gate 63） | `manager.html`「领域 · 方向 · 账号 · 笔记」 | 换成列或发丝线 |
| **P2** | 树短时侧边栏大片死区（77 / 79） | `side-panel.html` 树区下半 | 补「最近收藏」或快捷入口 |
| **P2** | 归类列表被裁切、无滚动边界 | `inject.html` 第 6 项截断 | 明确滚动区 + 渐隐/计数 |
| **P2** | 笔记网格末行只剩 1 张卡（F20） | `manager.html` 右栏 | 补一张或改成少一列 |

### 10.4 待拍板 / 下一步

- ~~audit 不改文件：**要不要动手改原型**，改哪些（建议先做 P0 三条的设计稿，不动交互脚本）。~~ → ✅ **2026-11-14 10:40 已授权并落地**，P0/P1/P2 全做，见 **§12**。
- ~~产品决策：身份识别是「默认识别 + 允许更正」还是「必须手动选作者」。~~ → ✅ **已拍板「默认识别 + 允许更正」**，并写成 `test-identity.cjs` 21/21 门禁，见 **§12.1**。
- 账号主页样本补齐后才能定 T2（是否做骨架态）；在此之前 **T6 的标题改写不能接假身份**。
  - ✅ **2026-11-14 10:15 已解决**：账号主页样本已到，T2 已判定，见 **§11**。本条与 §1「当前停驻点」、§2「状态一句话」里「T1 未全部完成 / 卡在 M1 探测」的表述均已过期，以 §11 为准。

---

## 11. 续跑记录 3 · 2026-11-14 10:15（T1 完成 + T2 正式判定）

> ⚠️ **本节是 T1/T2 的当前真相**。§1、§2、§10.4 里关于「账号主页样本仍缺 / T1 未全部完成 / 卡在 M1 探测」的表述**均已过期**，一律以本节为准。

### 11.1 T1 完成：两份样本齐

| 样本 | 文件 | 关键事实 |
|---|---|---|
| 笔记详情页 `kind=note` | `prototype/.hallmark/fixtures/xhs-note-real-20261114.json` | 身份取成登录用户「我」；`title`/`counts` 取自推荐瀑布流；`rail: []` |
| 账号主页 `kind=profile` | `prototype/.hallmark/fixtures/xhs-profile-real-20261114.json` | 身份**仍**取成同一个「我」；URL 带作者 ID；`user.userPageData.basicInfo` 干净可用；`rail: []` |

**两份独立页面报出的身份三件套完全相同**（`614363ea…` / 「我」/ 同一张 24×24 头像 src）—— 这是最强的反证：命中的是与页面内容无关的全局侧边栏元素，**不是偶发取错，是系统性选错锚点**。

### 11.2 T2 判定（按 `CONTEXT.md` §6.3 的判据）

**问题**：身份三件套能否稳定从 `a[href*="/user/profile/"]` 拿到？ → **不能**。

**所以走「不能」分支**：✅ **必须做骨架态 FAB + 重试/确认**。`CONTEXT.md` §6.1 首行、需求文档 §5.9 ④ 的「页面字段还没渲染完（300–800ms）」态**从可选变必需**；另新增「身份不确定 / 与 URL 不一致 / 用户否认」态。

**但不需要「整体转 `__INITIAL_STATE__`」** —— 真实数据给出第三条更优路径：

| 层 | 锚点 | 笔记页 `/explore/<id>` | 账号主页 `/user/profile/<id>` |
|---|---|---|---|
| **L0** | URL 路径（不依赖 DOM，改版不动，零歧义） | 笔记 ID | **作者 userId** |
| **L1** | 页面专属容器 | 详情栏 `interaction-container` 内的作者行（**绝不用全页第一个 profile 链接**） | `div.user-*` 身份区：`user-nickname` / `user-image`(163×163) / `user-content` / `user-desc` |
| **L2** | 结构化兜底 | `note.noteDetailMap.<id>` —— **容器已验证 + 作者已定位**（第四份样本）：`..note.user = { userId, nickname, avatar, [token] }`，**白名单只取三件套**；`hasOwnProperty(<urlId>)` 精确索引，`mapKeys=4` 时绝不取首条；`confirmed` 恒 false | **升为首选（拍板 B）**：`user.userPageData._rawValue.basicInfo`（nickname / redId / ipLocation / desc），L0 URL 定 userId、L1 DOM 交叉校验 |
| **L3** | 用户确认 | 面板显式展示「识别到的账号」（头像+昵称）+ 允许更正；**任何 high 都不得直接落库** | 同左 |

**骨架态语义扩写**：不只覆盖「字段还没渲染完」，还要覆盖「字段渲染完了但身份不确定 / 与 URL 不一致 / 用户否认识别结果」—— 即**降级待确认态**，不是纯加载占位。

### 11.3 五条会制造假绿的陷阱（写给写 `extract.ts` 的人）

1. **多数投票不能用**：账号主页上 `a[href*="/user/profile/"]` 后 14 条 userId 恰好都等于主页作者（整页笔记同一作者），笔记页里「我」占 2 票为最高频 → 这个启发式在主页碰巧对、在笔记页错，跨页面不稳定。
2. **视口可见性不能用**：主页 `div.user-*` 身份区坐标 y 为负（at [775,-522]），页面被滚过、区域在视口上方但 DOM 仍在。
3. **class 名不能当证据**（§3.1 老规矩，仍未变）：`img.user-image` 163×163 与侧边栏 24×24 登录用户头像只能做**对照**，真正定身份的是 L0 URL + L1 容器边界。
4. **`noteDetailMap` 不能取首条**（2026-11-14 22:17 实测补）：`mapKeys=4` 说明 state 里同时缓存了多条笔记（预取 / 浏览历史），`Object.keys(map)[0]` 会串到别的笔记的作者。只有 **L0 URL 里的 noteId 精确索引**才代表当前笔记；`hasNote: true` / `hasCurrentId: true` 两次验证这条索引成立。`widgets` / `seoRobots` / `currentTime` 是平台内部字段，与身份无关，不进提取层。
5. **作者不在 `n.user`，也不在 `n.note.author`**（2026-11-14 22:54 第四份样本）：真实路径是 `n.note.user`，且里面还混着一个 **token 类字段** —— 必须白名单驱动，只挑 `userId / nickname / avatar`；`title / desc / imageList / atUserList` 等一律不读（后者可能含他人 PII）。写死「读整个 user 对象」会把 token 带进本地数据，直接违反 `COMPLIANCE.md §2.2`。

### 11.4 顺带确认 / 修正的事

- **FAB 避让彻底改**：两页 `rail` 均为空，§5.9 ③ 的「右侧竖排互动栏」在两类页面上都不成立；改避让**详情栏底部横排互动条**（collect/share 在 y≈1183），或以作者行内小按钮作主入口。
- **PII 泄漏升级为系统性缺陷**：`user.userInfo` 两次被打进输出；`headerHtml` 还带整段 header HTML + base64。三条硬规则已写进 `COMPLIANCE.md §2.2`，**必须落到 `probe-xhs.js` 本身**。
- **一处自我修正**（§10.3 P1）：账号主页 `div.user-interactions`「15关注251粉丝1万获赞与收藏」是真实数据，所以「管理页账号卡数字没有来源」这个说法不准确。结论仍是换成本地数据，但理由改为：只有恰好打开主页才读得到、属平台侧统计而非本地事实、实测值 15/251/1万 与原型编的 306/2万/9.6万 也对不上。
- ✅ **D5 例外已拍板 B**（2026-11-14 22:17）：主页 `basicInfo` 明显比 DOM 干净（DOM 把「小红书号」和「IP属地」黏成一个串），用户批准账号主页单独走 state 优先、DOM 做交叉校验；笔记页维持「DOM 为主、state 兜底」。D5 主体不推翻，只按页面类型分流。落地约束见 **§14.3**。

### 11.5 现在的状态与下一步

> ⚠️ **2026-11-14 22:54 更正**：本节的「动 `extract.ts` 之前还差两件事」已全部完成（探测四份样本齐、D5 拍板 B、作者字段定位），`src/content/extract.ts` 已落地。最新状态一律以 **§15** 为准。

| 项 | 状态 |
|---|---|
| T1 | ✅ 完成 |
| T2 | 🔶 判定完成；**实现待做**（`src/content/extract.ts` 尚不存在） |
| T3 / T4 / T5 | ✅ 完成（§9） |
| 人工 load unpacked | ✅ 已由 `tests/verify-live-extension.cjs` 自动验收（§13） |
| **T6（M2 归位 + 标题改写）** | ⬜ 下一步，但**先确认骨架能加载，且标题改写不接假身份** |

**动 `extract.ts` 之前还差两件事**（2026-11-14 10:40 更新）：
1. ✅ **定向补充探测已回传**（2026-11-14 22:17）：L2 **容器**成立（URL id 精确命中），但 `authorKeys: null` → **作者字段未定位**，仍需下探 `n.note`（§14.5）。
2. ✅ ① 身份识别已拍板「**默认识别 + 允许更正**」并在原型层落地（§12.1）；② D5 主页是否允许 state 优先 **已拍板 B**（§14.3）。

> ⚠️ **2026-11-14 22:17 更正**：本节「还差两件事」的判断已过期，最新状态一律以 **§14** 为准。

> 用户上一轮问「原型和设计有没有优化空间」，答案见 §10.3（P0/P1/P2 清单）。当时**未改任何原型文件** —— Hallmark audit 的规矩是只报告不改文件，且用户尚未授权动手。
> ⚠️ **但 2026-11-14 10:40 用户已授权并拍板，原型层已全量整改** —— 本条与 §2 / §10.4 的旧表述一律以 **§12** 为准。

---

## 12. 续跑记录 4 · 2026-11-14 10:40（产品拍板 + 原型设计整改落地）

> ⚠️ **本节是原型层与设计决策的当前真相**。§2、§5、§10.4、§11.5 里「要不要动手改原型 / 两个产品拍板 / 本轮仍未改任何原型文件」的表述**均已过期**，一律以本节为准。

### 12.1 用户拍板

| 项 | 结论 |
|---|---|
| 身份识别交互 | **默认识别 + 允许更正**（不是「必须手动选作者」）。面板默认展示识别到的账号，不改动就直接收藏；一步「不是这个账号？」可更正，更正后树里的归属与标签页标题都跟着改 |
| 原型改动授权 | **可以改**，按 §10.3 的 P0/P1/P2 建议全做，不必先交设计稿 |
| 其余 | 「都按你建议的来，需要我配合的再叫我」→ 本轮把不依赖人工的操作一次性做完 |

**边界**：原型层改动全部落地；**扩展业务代码仍 0 行**，`src/content/extract.ts` 未写。

### 12.2 P0 三条（会让功能出错的）

| 改动 | 文件 | 落地 |
|---|---|---|
| 身份确认 / 更正位 | `inject.html` / `inject.js` / `app.css` | 面板新增「识别到的账号」区：头像 + 昵称 + 「按当前页面」徽标 + 「不是这个账号？」；点开行内表单（Esc 只收表单、不收面板），提交后 `state.identity.name` 更新，**标题改写 Toast 与账号收藏回执都读它**，不再写死「花扑HUAPU」 |
| 主入口与避让 | 同上 | 作者行内「收进红笺」升为主入口；FAB 从右下角上移 `bottom: 108px` 避让宿主页底部**横排**互动条（两页 `rail` 均为空，原 `rightInset` 方案作废）；宿主页补出互动条模拟 |
| 当前笔记边界 | `inject.html` | 面板头部显式写「当前详情栏这条笔记 · 推荐流不算」，去掉取自推荐流的标题 / 点赞数语义 |

### 12.3 P1 四条

- **46a 编造指标清零**：`manager.html` / `manager.js` 的 306 / 2万 / 9.6万 与笔记卡 62/41/28/93 换成能从树里数出来的本地事实（收进红笺 / 我写过的批注 / 上次整理、收藏时间）；`manage.js` 字段 `likes` → `savedAt`。理由（§11.4 修正后）：只有恰好打开主页才读得到、属平台侧统计而非本地事实，实测 15/251/1万 与原型编的值也对不上。
- **signature 可见**：`side-panel.html` / `side-panel.js` 选中笔记条新增一行「标签页标题」，随树选择联动，让「收藏即改写标题」这个核心价值在侧边栏看得见。
- **补三种身份态**：`states.html` / `states.js` 新增「身份识别的三种结果」（确认 / 待确认 / 读不到）；出错态从笼统的「这个页面没读到内容」改成「没认出这条笔记的作者」+ 两个下一步按钮。
- **门禁守住**：以上由 `test-identity.cjs` 21/21 断言，不是文档里的一句话。

### 12.4 P2 六处打磨

侧边栏树短时补「最近收进来的」三条 + 贴底提示，消掉 77/79 死区；归类列表加滚动边界与动态计数（修裁切）；管理页 `navigator__legend` 改发丝线；网格末行**用一条说明收尾，不补占位卡**（补卡会让树的计数撒谎，这才是 F20 的真实解法）；`states.html` 修掉被后续 `.workbench` 三栏规则覆盖成 280px 窄列的 CSS 层叠 bug，四态 / 三态卡现在并排；身份区改两行式，昵称不再被 ellipsis 截断。

### 12.5 探针 v3 与两条新断言

`probe-xhs.js` 升到 v3，把 `COMPLIANCE.md §2.2` 的三条硬规则**真正写进脚本**（原来只在文档里）：① `SKIP` 跳过 `user.userInfo` / `global.appSettings` 等登录态分支；② 输出移除 `headerHtml`；③ `xhsId` / `ipLocation` 分别精确捕获（DOM 优先、`user.userPageData.basicInfo` 兜底），不再黏成「小红书号：… IP属地：…」一句。另加 `identity`（L0 URL / 锚点实例数 / L1 容器 / `confirmed: false`）与 `interactionBar` 两块诊断输出，`verdict` 不再假报「DOM-first 可用于身份三件套」。

- `test-probe.cjs`：**12 → 17 项**，含模拟主页验证字段拆分与 PII 隔离。
- 新增 `test-identity.cjs`：**21 项**，把「默认识别 + 允许更正」变成会失败的命令。

**三条破坏性验证（真实落盘、还原后字节级一致）**：

| 注入 | 结果 |
|---|---|
| 塞回 `headerHtml` + 清空 `SKIP` | `test-probe` **15/17 rc=1** |
| 把标题改写写死成原账号 | `test-identity` **20/21 rc=1** |
| 还原后 | 全部恢复全绿，`cmp` 字节一致 |

### 12.6 Hallmark 这轮真的抓到东西

整改初期 `sloplint --render` 报 **1 FAIL / 1 REFLEX / 1 WARN**（令牌用错、按钮 28px 低于 32px 下限、section 拿 `span` 当标题），逐个修到 `0 FAIL / 0 REFLEX / 0 WARN across 10 file(s)`。另用 puppeteer 量盒模型发现两项静态门禁抓不到的问题：面板高 844px 导致 `top: -76`（笔记标题被挤出视口）、身份昵称被 ellipsis 压成「花扑HU…」→ 改为 `max-height + overflow-y:auto + sticky 操作栏` 与两行式身份区。

> **带走一条规矩**：新增 DOM 后必须量一次盒模型。sloplint 过了 ≠ 布局没被撑破。

### 12.7 全量门禁现状（9 条 + 设计体检）

| 层 | 门禁 | 结果 |
|---|---|---|
| 设计 | Hallmark `sloplint --render` | `0 FAIL / 0 REFLEX / 0 WARN`（30 张截图） |
| 原型 | `audit.cjs` / `test-manage.cjs` / `test-screens.cjs` | `9/9` · `38/38` · `36/36` |
| 原型 | `test-probe.cjs` / `test-probe-safety.cjs` / `test-identity.cjs` | `17/17` · `9/9` · `21/21` |
| 扩展 | `test-invariants.cjs` / `test-manifest.cjs` / `test-sidepanel.cjs` | `10/10` · `8/8` · `7/7` |

命令见 `HANDOFF.md §7.4` 与本文 §8。三个 JSON（`STATE.json` + 两份 fixture）合法且无 BOM。

### 12.8 同步到哪些依据文件

存档 `TASK.md`（§2 / §5 / §8 / §10.4 / §11.5 / 新增 §12）、`CONTEXT.md`（§2.1 / §6.1 / §6.2 / §6.3）、需求文档 §5.9 ④ 状态矩阵与拍板说明、`COMPLIANCE.md §2.2 / §3`、`HANDOFF.md §7.4 / §7.9 / §7.10 / 新增 §7.11`、`STATE.json`、`.workbuddy/memory/2026-11-14.md`。

### 12.9 全部完成（2026-11-14 22:54 更新，详见 §15）

> ⚠️ 本节最后列的「下探 `n.note`」已于 22:54 完成，结果见 **§15**；`src/content/extract.ts` 已落地。以下保留当时的判断只为记录推理链。

1. ✅ **人工 load unpacked 验收 → 已自动化完成**（2026-11-14 17:10，见 §13）：`tests/verify-live-extension.cjs` 在独立临时 profile 里用 CDP 真装扩展，19/19 全绿。
2. ✅ **定向补充探测已回传**：`hasMap: true` / `mapKeys: 4` / `hasNote: true` / `authorKeys: null` → **L2 容器可达，作者字段未定位**。第三份样本见 `prototype/.hallmark/fixtures/xhs-notedetailmap-real-20261114.json`。**仍差最后一次下探 `n.note`**，只读表达式见 **§14.5**；未定位前不得写进判据。
3. ✅ **D5 已拍板 B**：账号主页允许单独走 state 优先（DOM 交叉校验），笔记页维持原样。见 **§14.3**。

之后才动 `src/content/extract.ts`（T2 实现），再轮到 **T6：M2 归位 + 标签页标题改写**（核心价值）。**在作者字段定位之前，标题改写不能接一个没验证过的身份。**

---

## 13. 续跑记录 5 · 2026-11-14 17:10（真实 Chrome 加载验收自动化）

> ⚠️ **本节是「扩展能不能真被 Chrome 加载」的当前真相**。§9 第 2 条、§11.5、§12.9、HANDOFF §7.9 / §7.11、CONTEXT §6.2 里「只能人工 / 脚本替代不了 / 仍需用户本人操作」的表述**均已过期**，一律以本节为准。

### 13.1 用户诉求与可用通道

用户说「你不是有内置浏览器以及浏览器控制么？你来操作，我侧边栏已经可以加载了」。
**核实**：本会话**没有**挂载 `workbuddy-browser-use` Skill，MCP 工具表里也没有浏览器控制工具 → 改用项目现成的 `puppeteer-core` + CDP 自己驱动 Chrome，效果等价。

用户侧事实也核实了：`Profile 4/Secure Preferences` 里确有 `amgehgeamnhnindfpojlmngmafmbphlm`（`location: 4`、path 指向 `extension/`），`active_permissions` 恰为白名单四项、`open_side_panel_on_icon_click: true`、开发者模式已开 → **手动 load unpacked 确实成功过**。

### 13.2 排障链（旧结论错在哪）

| 现象 | 定位 |
|---|---|
| CDP `Extensions.loadUnpacked` 返回 ID，但没有 service worker、扩展页 `ERR_BLOCKED_BY_CLIENT` | 不是 CDP 通道坏了 |
| `chrome://extensions` 卡片数 0 | 扩展系统整个被关掉 |
| 打印 `browser.process().spawnargs` | 发现 Puppeteer 偷偷注入 `--disable-extensions` 与 `--disable-component-extensions-with-background-pages`；**静态 `defaultArgs()` 看不到** |
| `ignoreDefaultArgs` 移除这两项 + `--enable-unsafe-extension-debugging` | 全部打通 |

**结论修正**：命令行 `--disable-extensions-except` 在 Chrome 157 正式版仍被禁（日志 `not allowed in Google Chrome` 属实），但 **CDP `Extensions.loadUnpacked` 通道可用**。§9「只能人工加载」是当时没查实际启动参数下的误判。

### 13.3 新门禁 `tests/verify-live-extension.cjs` 19/19

独立临时 profile（**不碰用户 Cookie / 历史 / 登录态，用完即删**）→ CDP 装载 → service worker 启动 → `chrome://extensions` 卡片「红笺 / 已启用 / 无错误」→ 扩展页 200 → 自检 `0.0.1` 与「本地存储 可读」→ `chrome.sidePanel` / `action` / `storage` 齐全 → 零 http(s) 请求、零未捕获错误 → `sidePanel.open`（CDP 用户手势）真的把侧边栏打开（指向面板的 target 数 = 2）→ 截图 `.workbuddy/live-sidepanel-chrome.png`。

**破坏性验证**：去掉 `ignoreDefaultArgs` → `rc=1`、5 条 FAIL（含 `ERR_BLOCKED_BY_CLIENT`），还原后 `cmp` 字节一致、恢复 19/19。

### 13.4 全量门禁现状（10 条 + 设计体检）

原型 `9/9 · 38/38 · 36/36 · 17/17 · 9/9 · 21/21`；扩展 `10/10 · 8/8 · 7/7 · **19/19**`；Hallmark `0 FAIL / 0 REFLEX / 0 WARN`。命令见 §8 / HANDOFF §7.4。

### 13.5 当时只剩两件（均已解决，见 §14 / §15）

> ⚠️ **2026-11-14 22:54 更正**：探测、D5 拍板、作者字段定位、T2 判据实现都已完成；现在直接进 **T6**。

1. ✅ **笔记页 `note.noteDetailMap` 定向探测**：2026-11-14 22:17 用户已回传，容器可达、作者字段未定位（§14.2）；仍差一次 `n.note` 下探（§14.5）。
2. ✅ **D5 是否允许账号主页单独走 state 优先**：**已拍板 B**（§14.3）。

> ⚠️ 本节「现在只剩两件」已过期，最新状态一律以 **§14** 为准。之后才动 `src/content/extract.ts`，再轮到 **T6（M2 归位 + 标签页标题改写）**。


---

## 14. 续跑记录 6 · 2026-11-14 22:17（L2 实测回传 + D5 拍板 B）

> ⚠️ 本节记录 22:17 的**中间结论**（容器可达 / 作者未定位）。**22:54 第四份样本已把作者字段定位完成，`extract.ts` 已落地 → L2 与 D5 的最终真相见 §15**，但本节的 D5=B 分流（§14.3）、假绿陷阱（§11.3）与合规约束仍然有效。
> 原始说明：本节是 22:17 时点「L2 到底能不能用」「D5 主页怎么读」的真相。§1 / §2 / §3 / §11.2 / §11.4 / §11.5 / §12.9 / §13.5、HANDOFF §7.9–§7.12、需求文档 §6.1 D5 里「待测 / 待拍板 / 仍未拍板」的表述一律以本节为准。

### 14.1 用户回传

第三份真实样本 `prototype/.hallmark/fixtures/xhs-notedetailmap-real-20261114.json`，在**已登录的真实笔记详情页** Console 跑只读表达式得到：

```
{ "id": "69d378d0000000001a02abf1", "hasMap": true, "mapKeys": 4, "hasNote": true,
  "noteKeys": ["note","comments","currentTime","widgets","seoRobots"], "authorKeys": null }
```

同一条消息拍板 **D5 = B**（账号主页允许单独走 state 优先）。

### 14.2 判读：一正一负，别只报好消息

| 项 | 结论 |
|---|---|
| L2 容器可达 | ✅ `note.noteDetailMap` 存在，且用 **URL 里的 noteId** 能精确命中当前笔记（`hasNote: true`）。L0 锚点可一路贯穿到 L2，不必猜 map 里哪条是「当前」 |
| L2 作者字段 | ❌ **未定位**：`authorKeys: null` → `n.user` 不存在。作者大概率在 `n.note` 子对象（`n.note.user` / `n.note.author`），需再下探一层 |
| 身份证据 | ⛔ **L2 现在不能当身份证据**，未定位前不得写进 `extract.ts` 判据，也不得据此落库 |
| `mapKeys = 4` | ⚠️ state 同时缓存了多条笔记（预取 / 浏览历史），**取 map 首条会串到别的笔记作者** → 已补成 §11.3 第 4 条陷阱 |

`widgets` / `seoRobots` / `currentTime` 是平台内部字段，与身份无关，不进提取层。

### 14.3 D5 拍板 B 的精确含义（不推翻原决策）

| 页面 | 读取顺序 | 说明 |
|---|---|---|
| `/user/profile/<id>` 账号主页 | **L0 URL → L2 `user.userPageData._rawValue.basicInfo` 优先 → L1 DOM 交叉校验 → L3 确认** | 新增例外：`nickname / redId / ipLocation / desc` 是分离的结构化值；DOM 会把「小红书号」和「IP属地」黏成一句。**L1 与 L2 不一致 → 降级待确认，不落库** |
| `/explore/<id>` 笔记页 | **L0 URL → L1 详情栏作者行（DOM 为主）→ L3 确认** | 维持 D5 原样；L2 仅作兜底，且作者未定位前不参与身份判定 |

**两页共同不变**：零请求、零上传、零定时器；跳过 `user.userInfo` / `global.appSettings`；不取 `xsecToken` 一类字段；隐私说明仍写「读取页面自身内联的公开数据，不发任何网络请求」；**任何 high 都不得直接落库**（D6）。

### 14.4 新门禁 `prototype/.hallmark/test-l2-contract.cjs`

把两条硬约束变成会失败的命令：样本事实守恒、`authorKeys` 与 `authorFieldLocated` 派生一致性、禁止取 map 首条、D5 拍板确实落进 `STATE.json` / `TASK.md` / `COMPLIANCE.md` / 需求文档，以及 `extract.ts` 一旦创建就必须通过的三条前置约束。零依赖、只读、不联网。

### 14.5 下探 `n.note`（✅ 2026-11-14 22:54 已完成，结果见 §15）

仍在**同一条笔记详情页** Console 跑，仍只回传**字段名与类型**，不回传任何值：

```
(() => { const id = location.pathname.split('/').filter(Boolean).pop(); const m = window.__INITIAL_STATE__?.note?.noteDetailMap; const n = m?.[id]; const inner = n?.note; const keys = o => o && typeof o === 'object' ? Object.keys(o) : null; const types = o => o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v])) : null; return { hasInnerNote: !!inner, innerKeys: keys(inner), innerTypes: types(inner), userKeys: keys(inner?.user), authorKeys: keys(inner?.author), mapKeys: m ? Object.keys(m).length : 0, hasCurrentId: !!m && Object.prototype.hasOwnProperty.call(m, id) }; })()
```

拿到结果才能写 `src/content/extract.ts`（T2 实现），随后进 **T6：M2 归位 + 标签页标题改写**。在此之前标题改写不能接一个未验证的身份。

### 14.6 破坏性验证

把 fixture 的 `authorKeys` 从 `null` 改成 `["userId"]`（伪造「作者字段已定位」）→ 实测 `rc=1`、`24/26`、**2 条 FAIL**（`authorKeys = null` 与 `verdict.authorFieldLocated 与样本事实一致`）；还原后字节级一致、恢复 `26/26 · rc=0`。全量门禁回归结果见 §8 与 `STATE.json`。


---

## 15. 续跑记录 7 · 2026-11-14 22:54（作者字段定位 + T2 判据落地）

> ✅ **本节是当前的最终真相**。§1 / §2 / §5 / §11.2 / §11.5 / §12.9 / §13.5 / §14 里「作者未定位 / 只剩一件 / 实现待做」的表述均已过期，一律以本节为准。D5=B 分流（§14.3）与五条假绿陷阱（§11.3）继续有效。

### 15.1 第四份样本：作者找到了

用户在**同一条已登录笔记详情页**跑 §14.5 的只读表达式，回传 `prototype/.hallmark/fixtures/xhs-noteauthor-real-20261114.json`：

- `hasInnerNote: true`，`innerKeys` 里有 `user`（object）与 `noteId`；
- **`userKeys = ["userId", "nickname", "avatar", "xsecToken"]`** ← 身份三件套全在；
- `authorKeys: null` → 没有 `.note.author` 分支，别再找第二个作者对象；
- `mapKeys: 4`、`hasCurrentId: true` → 二次确认按 URL id 索引成立。

**结论**：`__INITIAL_STATE__.note.noteDetailMap[<urlId>].note.user` 就是笔记页作者的 L2 锚点。第三份样本报 `authorKeys: null` 不是「state 里没有作者」，而是**作者挂在更深一层**，当时只查了 `n.user`。

### 15.2 一个必须处理的合规点

`user` 里混着 **token / 签名类字段**（`xsecToken`），`innerKeys` 里也有。`COMPLIANCE.md §2.2` 明确规定绝不读取这类字段。落地方式不是「读进来再删」，而是**白名单驱动**：提取层只挑 `userId / nickname / avatar` 三个键，白名单外的键连碰都不碰；源码里也不写这个字面量（顺带避开 `test-invariants.cjs` 的 R3 签名红线）。`title / desc / imageList / atUserList / interactInfo` 等同样不读 —— 与身份无关，且 `atUserList` 可能含他人 PII。

### 15.3 T2 实现：`src/content/extract.ts`

新建**纯函数模块**（TypeScript / ESM，零依赖）：不碰 `window / document / chrome`，不联网、不写存储、不注册事件，所有输入由参数传入。

| 层 | 落地 |
|---|---|
| L0 | `parsePage()` 只认 `/explore/<24位id>` 与 `/user/profile/<24位id>`，其余一律 `unknown`；**URL id 是唯一允许用来索引 state 的键** |
| L1 | `dom` 候选由注入层按「页面专属容器边界」传入，**模块内不硬编码 class**（CONTEXT §3.1 老规矩） |
| L2 | 笔记页 `noteDetailMap[urlId].note.user`；主页 `user.userPageData._rawValue.basicInfo`。`hasOwnProperty` 精确索引，缺失即返回，**绝不回退首条**；登录态身份分支绝不读取 |
| L3 | `identity.confirmed` 恒为 `false`，任何自动结果都只是候选；L1/L2 不一致、字段不全、页面不认识 → `pending-confirmation` / `unreadable`，不猜身份 |

**严格按 D5=B 编排**：笔记页 **L1 为主、L2 兜底**（原决策未动）；账号主页 **L2 优先、L1 交叉校验**，不一致即降级待确认、不落库。`src/package.json` 只标 `{"type":"module"}`，不改技术选型、不引入构建配置。

### 15.4 门禁：真源码 + 无盲区

- **`tests/test-extract.mjs` 24/24**：用 Node 22 类型擦除**直接 import 真 `extract.ts`**，不测镜像。覆盖 L0 解析、D5 分流、L1/L2 交叉校验、禁止取首条、白名单排除 token 与正文、骨架态、`confirmed` 恒 false、深度冻结输入下的零副作用。
- **`tests/test-invariants.cjs` 10/10 → 13/13**：补上「只扫 `extension/`、漏掉 `src/`」的**红线盲区**，新增自测断言 `src/content/extract.ts` 必须被扫到。
- **`prototype/.hallmark/test-l2-contract.cjs` 26/26 → 49/49**：从「守卫作者未定位」切换为「守卫作者已定位」，第三份样本事实守恒 + 第四份样本白名单 / token 排除 + D5 落盘 + `extract.ts` 九条静态前置约束。
- 三类破坏性验证见 §15.6。

### 15.5 诚实的边界：判据已落地，但还没接进扩展

`extract.ts` 是**可执行的、被门禁覆盖的判据唯一真相源**，但 `extension/content/placeholder.js` 仍是零行为占位 —— 模块尚未成为 MV3 content script，也没有 Vite 构建链把它打进扩展。所以：**T2 完成 ≠ M1 完成**，扩展运行链路与业务代码（注入层 / storage / 标题改写）仍是 0 行。接入时需一次性决定构建链落法（Vite 打包，或零构建转译），属 T7 / T6 范畴，本轮**没有擅自引入构建配置**。

### 15.6 破坏性验证（三类真实落盘，全部 `rc=1`）

| 注入 | 契约门禁 49 | 行为门禁 24 | 还原 |
|---|---|---|---|
| A 篡改第三份样本历史事实（`authorKeys: null` → `["userId"]`） | `47/49`，2 条 FAIL（事实守恒 + 派生一致性） | — | 字节一致 |
| B 拆掉两层白名单、整体展开 `user`（**token 真泄漏**） | `47/49`，2 条 FAIL（纵深防御 + 禁止整体展开） | `22/24`，2 条 FAIL（三件套不全 / 白名单外字段泄漏） | 字节一致 |
| C 删掉精确索引、回退映射表首条 | `48/49`，1 条 FAIL（禁止取首条） | `23/24`，1 条 FAIL（URL id 未命中时不得回退） | 字节一致 |

**B 类最值得记**：第一次只拆一层白名单时门禁全绿 —— 不是门禁失效，是代码本身有两层过滤兜住了；改成两层都拆 + 整体展开才真的泄漏，于是补了两条静态断言（「至少两处 `pick()`」与「禁止整体展开候选对象」），让静态门禁也能独立拦住这类改动。还原后三类均恢复 `49/49 · 24/24 · 13/13`、`rc=0`。

### 15.7 下一步 = T6（M2 归位 + 标签页标题改写）

身份判据已不再有 `[推断]`：L0 / L2 有真实样本，L1 由容器边界提供，L3 由用户确认（D6）。**核心价值可以先动了**：把判据接进注入层 → 面板显示识别到的账号 → 允许更正 → 改写标签页标题 → 落 `storage.local`。在此之前不需要用户再配合跑探测。


---

## 16. 续跑记录 8 · 2026-11-15 00:40（把 M0 空壳做成可运行的产品）

> ✅ **本节是当前真相**。§1 / §2 / §5 / §11.5 / §12.9 / §13.5 / §14 / §15 里「业务代码 0 行 / 判据未接入 / 下一步 = T6 / 需一次性决定构建链」的表述均已过期，一律以本节为准。D5=B 分流（§14.3）、五条假绿陷阱（§11.3）、白名单纪律（§15.2）继续有效。

### 16.1 用户诉求

「继续任务，交给你了，计划然后执行，做完我们的产品」—— 全权委托，按既定选型把核心闭环做成能真跑的扩展。本轮**没有再向用户要探测、拍板或配合**。

### 16.2 构建链（既定选型落地，manifest 一个字没改）

| 项 | 落地 |
|---|---|
| 选型 | React 18 + TypeScript + Vite 6 + Zustand 5（`STATE.json tech_stack`，需求文档 §373） |
| 配置 | `package.json` / `tsconfig.json` / `vite.config.mjs` / `scripts/build.mjs`；`npm install` 76 包 |
| 产物 | 三次 `vite build`，各打成**单个 IIFE**：`extension/content/placeholder.js`（MV3 content_scripts 不支持 ESM）、`extension/sidepanel/sidepanel.js`、`extension/background/service-worker.js` |
| 契约 | 产物直接覆盖 M0 既有路径 → `test-manifest.cjs` / `verify-live-extension.cjs` 无需改动；每个产物头部带 `@generated by vite` 标记 |
| 门禁 | `npx tsc --noEmit` 0 错；红线扫描把 `src/` **与三个产物**一起扫，27/27 全绿（不因是机器产物就放松） |

M0 侧边栏静态骨架（`#check-version` / `#check-storage` / 「侧边栏已就绪」/ `.mark`）**保留**：真实扩展上下文才挂载 React 主界面并隐藏骨架，无扩展 API 时只跑自检优雅降级 —— 这是 `test-sidepanel.cjs` 7/7 与 `verify-live-extension.cjs` 19/19 共同守着的路径。

### 16.3 运行链路

```
笔记页 content script（isolated world, Shadow DOM）
  ├─ L0 URL → chrome.runtime.sendMessage(READ_PAGE)
  │    └─ worker: chrome.scripting.executeScript({ world:'MAIN' }) 白名单读取
  │         → 只回传 identity 三件套 / 主页资料四件套，不搬整份 state
  ├─ miniState(白名单字段) → extract() 纯函数判据 → 身份候选（confirmed 恒 false）
  ├─ L1：用 userId 反查 a[href*="/user/profile/"] 行为锚点，避开侧边栏「我」
  ├─ 面板：默认识别 + 一步更正 + 一条完整路径 + 批注 + 标题预览
  └─ CAPTURE → worker 写 storage.local + 改写 document.title → ACK → FAB「已收进红笺」+ Toast
sidepanel（React + Zustand）：storage.onChanged / runtime.onMessage 被动更新，零轮询
  └─ 四层树 / 最近收进来的 / 标题 signature / 搜索 / 整理 / 存批注 / 换位置 / 导入导出
```

共享层 `src/shared/` 全是纯函数：`types.ts` `board.ts` `title.ts` `messages.ts` `page-fields.ts` `storage.ts`。`board.ts` 的 `capture()` 保证幂等（同一 noteId 不重复建节点）、账号按 userId 复用、更正昵称只改名不换节点、标题永远跟随确认后的账号名。

### 16.4 四个 MV3 真实陷阱（都是真机抓到并修掉的，别再照抄旧方案）

| # | 旧方案 / 假设 | 真因 | 修正 |
|---|---|---|---|
| 1 | content script 直接读 `window.__INITIAL_STATE__` | **isolated world 看不到页面主世界的全局对象**，识别会永远卡在骨架态 | worker 用 `scripting.executeScript({world:'MAIN'})` 跑白名单读取器，只回传字段；`src/shared/page-fields.ts` 有可直接测的纯函数版 |
| 2 | 需求文档 §5.9 ②「给 pushState/replaceState 打补丁 + ~150ms 延迟」 | 补丁只改到 isolated world 的 history 副本，**页面主世界的 SPA 导航根本不触发**；且 `requestAnimationFrame` 在宿主页退到后台时被节流，刷新会永远挂住 | 改由 `MutationObserver` 观察 DOM 变更 + 比较 `location.href` + `popstate` 驱动，`queueMicrotask` 合并同批变更。**零定时器、零 rAF 依赖** |
| 3 | Shadow DOM 里 `:root { --token: … }` | **shadow tree 里 `:root` 不匹配任何元素**，整套 CSS 变量失效，面板退化成裸样式（真机截图抓到） | 变量同时挂在 `:root, .rn-root, .rn-app`；新增 `verify-live-flow` 断言用 `getComputedStyle` 核验令牌真的生效 |
| 4 | 需求文档 §5.9 ⑤「worker 用 `tabs.update` 改标题」 | `chrome.tabs.update()` **没有 title 参数** | worker 用 `scripting.executeScript` 写 `document.title`；平台 SPA 把标题换回去时，由 content 的 `<title>` MutationObserver 写回 |

另修两处：`setHostVisible(true)` 原先在 host 创建前调用成空操作（挪到 `ensureMount()` 之后）；`Document.appendChild(<style>)` 会抛 `HierarchyRequestError`（改挂 `head`）。

### 16.5 新门禁与验收

| 门禁 | 结果 | 守什么 |
|---|---|---|
| `tests/test-runtime.mjs` | **42/42** | 直接 import 真 TS：MAIN world 白名单（塞进会话类字段/正文/图片/他人列表/登录态，输出必须干净）、精确索引、miniState→extract 联动、D5=B、收藏幂等、更正驱动标题、树编辑、导入校验、标题清洗、源码静态约束、产物标记 |
| `tests/verify-live-flow.cjs` | **30/30** | CDP 装载扩展 → 请求层用**本地 HTML** 模拟笔记页（零真实网络往返）→ content script 自动注入 → 默认识别 → 一步更正 → 收藏 → 标题改写 → 树与 signature → `storage.local` 白名单核验 → SPA 路由收起 → 令牌生效 → 零对外请求 → 三张截图 |
| `tests/run-all.mjs`（`npm test`） | **17/17** | 类型检查 → 构建 → 14 条门禁 → Hallmark 体检，一条命令全跑 |

**真机闭环实测**：识别到「花扑HUAPU」（不是登录用户「我」）→ 更正为「蓝调小铺」→ 标题预览与 `document.title` 都变成 `蓝调小铺 · 安静的蓝调色 淡淡的天空蓝` → 树显示 `1 篇 · 1 个账号` → `storage.local` 里无会话类字段 / 正文 / 他人列表 / 登录态，`href` 只存路径。截图：`.workbuddy/live-flow-{capture,note,panel}.png`。

### 16.6 破坏性验证（四类真实落盘，还原字节一致）

| 注入 | `test-runtime` | `test-invariants` |
|---|---|---|
| A 白名单改整体展开（会话类字段真泄漏） | `40/42`，2 FAIL | rc=0（职责分工，见下） |
| B 精确索引改成取映射表首条 | `37/42`，5 FAIL | rc=0 |
| C 微任务调度换回 `setTimeout` | `41/42`，1 FAIL | rc=0 |
| D worker 改回 `ISOLATED` world | `41/42`，1 FAIL | rc=0 |

`test-invariants.cjs` 全绿是**预期分工**：它管网络 / 周期任务 / 签名 / Cookie / 违禁文案，白名单与跨世界正确性由 `test-runtime.mjs` 与 `verify-live-flow.cjs` 管。四类还原后 `42/42`、`rc=0`。

### 16.7 合规边界（本轮没有松一条）

零对外请求（真机端到端里所有平台请求都在 CDP Fetch 层被本地 HTML 满足）、零定时器 / 轮询 / 自动翻页、零 Cookie / 登录态读取、零上传、零签名逆向；页面内联数据由 MAIN world **白名单**读取，会话类字段 / 正文 / 图片 / 他人列表 / `user.userInfo` / `global.appSettings` 一概不碰；`href` 只存 pathname，不带查询串；隐私说明措辞不变。D6「任何自动结果 `confirmed` 恒 false、须用户确认才落库」保持不变。

### 16.8 诚实边界：做完的是核心闭环，剩下是增强

**已可用**：①②③④⑥⑦ 闭环（发现 / 收藏 / 落地标题 / 速览树 / 整理 / 带走），含搜索、批注、换位置、重命名、移除、JSON + Markdown 导入导出、骨架态与待确认态、首页不挂、路由感知。

**仍未实现的增强里程碑**（都不是阻塞项，也不影响已交付闭环）：M3 独立账号卡、M4 笔记卡片网格与多维筛选、M5 插件内阅读器（现在「去整理」打开主界面独立标签页，深读仍回原标签页）、M5.8 独立三栏管理页、M7 LRU 休眠、M9 AI 辅助分类（D3 已定「先不做」）。原型层这些设计稿都还在，扩展层未接。要不要继续做，等用户发话。
