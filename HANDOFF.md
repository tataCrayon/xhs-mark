# HANDOFF · 红笺（小红书页面整理扩展）

> **给下一个接手的 AI / 人：先读这一页，再读 `小红书树状管理插件-需求文档.md`（需求与调研全文，716 行）。**
> 本文件是**状态快照**：做过什么、定了什么、还差什么、怎么继续。
> 换一台电脑继续开发：先读 [data/README.md](data/README.md)（clone → npm install → `npm test` → 装扩展 → 装回数据）。
> 最后更新：2026-11-30（原型×实现逐屏复核，修掉 9 个真缺陷 v0.8.4，见 §7.59；上一版左栏内容导航重做 v0.8.3 见 §7.58）

---

## 0. 一句话

做一个 Chrome 扩展，把你开着的几十个小红书页面，按「领域 → 方向 → 账号 → 笔记」收进一棵可编辑的树，**并在你收藏的那一刻就把标签页标题改掉**。所有数据只存在本地浏览器。

项目暂名 **红笺**。

---

## 1. 当前进度

| 阶段 | 状态 | 说明 |
|---|---|---|
| 合规定位 | ✅ 已定 | 见 §3.1，这是地基，不可推翻 |
| 竞品/技术调研 | ✅ 已完成 | 见 §3.2 |
| 需求文档 | ✅ v5 | `小红书树状管理插件-需求文档.md` |
| 视觉原型 | ✅ v5，六屏 | 见 §4，含 12 张真实感素材 |
| 设计系统 | ✅ 已落地 | 见 §5，含官网抓取的品牌证据 |
| 原型结构体检 | ✅ 2026-11-06 | 树的行数/总数/折叠状态自洽，9 项自动审计全过，见 §7.4 |
| **原型可交互化** | ✅ 2026-11-08 | 六屏不再有死控件：搜索 / 多选批量条 / 右键菜单 / 快捷键 / 翻页 / 收藏面板，见 §7.6 |
| **注入层落地方案** | ✅ 2026-11-11 | Shadow DOM 挂载 + SPA 路由感知 + FAB 避让，落成需求文档 §5.9，见 §7.7 |
| **合规门禁** | ✅ 2026-11-11 | 六条红线 R1–R6 + 零副作用断言，见 §7.8 与 `COMPLIANCE.md` |
| **形态决策** | ✅ 2026-11-11 | **只做浏览器扩展**，不做桌面应用（D6，见 §6） |
| **M0 骨架（MV3）** | ✅ 2026-11-14 | `extension/` 六个文件，权限白名单、零业务代码；静态、渲染与**真实 Chrome 157 加载 + 侧边栏打开**均已过（`tests/verify-live-extension.cjs` 19/19），见 §7.9 / §7.12 |
| **扩展层门禁** | ✅ 2026-11-14 | `tests/` 四条，10/10 + 8/8 + 7/7 + 19/19，并做过真实落盘的破坏性验证，见 §7.8 / §7.9 / §7.12 |
| **编码（M1 起）** | ✅ **已完成** | 核心闭环 2026-11-15（§7.15）；增强里程碑 M3/M4/M5/M5.8/M7 2026-11-21（§7.16）；只剩 M9（D3 拍板先不做） |

**核心闭环已做成可运行的产品（2026-11-15 00:40，见 §7.15 / 存档 §16）。** **增强里程碑也已完成（2026-11-21，见 §7.16）：M3 账号卡 / M4 笔记网格 / M5 阅读器 / M5.8 独立管理页 / M7 LRU 全部接进扩展层，`npm test` 19/19。** 现在产出 = 文档 + 可交互 HTML 原型 + 设计令牌 + 原型门禁 + 四份真实样本 + **`src/`（共享纯函数层 + 判据 + content / worker / sidepanel / manager / reader 五个入口）** + `extension/`（五个由 `npm run build` 产出的 IIFE，manifest 引用的三路径未改） + 19 条门禁（`npm test` 19/19，含真机端到端 30/30）。剩余只有 M9 AI 辅助分类（D3 已拍板「先不做」），没有任何待办里程碑。

> 📌 **本轮的交接存档在** `.agent/context/1114_PAUSE_红笺诊断探针与合规门禁交接/`（`TASK.md` 索引 / `CONTEXT.md` 推理链与排除方案 / `MAP.md` 执行顺序）。**新会话先读那个目录，比读本文件更快。**

---

## 2. 文件地图

```
xhs-mark/
├── HANDOFF.md                        ← 你正在读的这份（状态快照）
├── 小红书树状管理插件-需求文档.md      ← 需求与调研全文，先读 §1.5 和 §5
├── STATE.json                        ← 机器可读状态快照
├── prototype/                         ← 六屏原型，浏览器直接打开
│   ├── side-panel.html               ① 侧边栏（400px 常驻）
│   ├── manager.html                  ② 管理页（三栏，树|账号|笔记）
│   ├── reader.html                   ③ 插件内阅读器
│   ├── inject.html                   ④ 小红书页内注入层
│   ├── dialogs.html                  ⑤ 弹窗与菜单体系
│   ├── states.html                   ⑥ 状态预览（四态/八态）
│   ├── tokens.css                    ← 设计令牌，直接抄进扩展
│   ├── base.css                      ← 基础样式（focus ring、reduced-motion 等）
│   ├── app.css                       ← 组件样式
│   ├── manager.js                    ← 管理页交互（选中 / 折叠 / 筛选 / 账号卡 / 整理模式 / 多选）
│   ├── manage.js                     ← 管理页外壳（右键菜单 / 批量条 / 对话框 / 导入导出 / 撤销）
│   ├── side-panel.js                 ← 侧边栏交互（搜索 / 筛选 / 右键菜单 / 批量 / 快捷键）
│   ├── reader.js                     ← 阅读器（三篇短文序列 / ←→ 翻页 / 批注 / 标签 / 写回标题）
│   ├── inject.js                     ← 注入层（收藏面板开关 / 归类单选 / 上次位置 / 账号收藏）
│   ├── dialogs.js / states.js        ← 弹窗演示、状态演示
│   ├── ui.js                         ← 四屏共用的 toast / 对话框 / 菜单 / 输入小工具
│   ├── tree.js                       ← 侧边栏树共用的折叠逻辑
│   ├── .hallmark/                     ← 结构与交互体检脚本 + 截图（见 §7.4）
│   └── assets/
│       ├── img/                      12 张素材（3 头像 + 9 笔记封面）
│       └── gen-*.json, resize.ps1    素材生成提示词与压缩脚本，可复现
├── extension/                        ← MV3 扩展，chrome://extensions 加载这个目录
│   ├── manifest.json                 权限白名单（storage/tabs/sidePanel/scripting）
│   ├── background/service-worker.js  worker 构建产物：开侧边栏 + MAIN world 白名单读取 + 落库 + 标题改写
│   ├── content/placeholder.js        content script 构建产物：Shadow DOM 注入面板
│   └── sidepanel/                    React 主界面构建产物 + M0 静态骨架降级 + 自检
├── data/                             ← 用户真实数据的落地目录（2026-11-30 起）
│   ├── README.md                     换机器怎么装回来（导入 JSON / 拷 LevelDB / 临时页注入）
│   └── private/                      已被 .gitignore 排除，不进公开仓库（本机快照放这里）
├── tests/                            ← 扩展层门禁，与原型门禁分开
│   ├── test-invariants.cjs           源码红线 43/43（含 src/ 与四个产物）
│   ├── test-extract.mjs              T2 判据行为 24/24
│   ├── test-manifest.cjs             权限白名单 8/8
│   ├── test-columns.mjs              三栏宽度行为
│   ├── test-sidepanel.cjs            侧边栏渲染 + 零联网 18/18
│   ├── test-runtime.mjs              运行链路行为 137/137（含 M3/M4/M5/M7 纯函数）
│   ├── test-manager.cjs              管理页行为 72/72（含数据四态 / 搜索全库 / 删除策略）
│   ├── test-readview.cjs             管理页原地阅读 29/29
│   ├── test-content-anchors.cjs      注入层入口位置 14/14
│   ├── verify-live-flow.cjs          真机完整闭环 42/42
│   ├── verify-live-extension.cjs     真实 Chrome 加载 + 侧边栏 19/19
│   └── run-all.mjs                   一键全量验收（npm test 21/21，自动找 Chrome）
└── src/                              手写源码（见 §7.15 / §7.16）：共享纯函数层（board / views / lru）/ extract 判据 / content 注入面板 / worker / sidepanel / manager 管理页 / reader 阅读器；由 scripts/build.mjs + vite.config.mjs 五次 IIFE 产出覆盖 extension/ 对应路径
└── .hallmark/
    ├── brand-spec.md                 ← 小红书品牌事实的抓取证据（附来源 URL）
    ├── log.json                      ← 每次设计决策的记录
    └── log-entry.json                ← 最近一次记录
```

`.agents/skills/hallmark/` 是装在本项目里的设计 Skill（也可全局用 `~/.minimax/skills/@user_cee4a0e2/hallmark`）。

---

## 3. 已经定死的三件事（别推翻）

### 3.1 定位：这是「管理器」，不是「爬虫」

**用户明确要求**。这不是措辞问题，是合规问题：

| | 采集/爬虫 | 本项目 |
|---|---|---|
| 数据来源 | 工具主动向平台发请求 | 只读用户**自己已打开、已渲染**的页面 |
| 触发 | 定时/批量/自动翻页 | **100% 用户手动点击** |
| 平台可见性 | 高频异常访问特征 | **与普通用户浏览无区别** |
| 接口 | 逆向签名 x-s/x-t | **完全不碰** |
| 存储 | 常上传第三方 | **100% 本地** |

**产品红线**（写在需求文档 §1.5）：
1. ❌ 没有「一键采集全部 / 批量抓取」入口
2. ❌ 没有定时任务、后台轮询、自动翻页
3. ❌ 不碰平台接口签名，不模拟下载
4. ✅ 只取 DOM 已渲染的可见文本
5. ✅ 数据不出本地
6. ✅ 名称/描述不出现「采集/爬取/批量」

**残留风险**：小红书《用户服务协议》4.1 禁止「通过非小红书公司开发、授权、许可的第三方软件、插件、外挂、系统，登录或使用小红书平台」，字面上覆盖一切第三方插件。缓解来自**行为特征**（不主动请求），不是自我声明。
→ **结论：先自用，不上架 Chrome 商店**（见 §6 决策 D1）。

### 3.2 数据只能从 DOM 拿

| 路径 | 结论 |
|---|---|
| 小红书开放平台 | ❌ 个人开发者拿不到读笔记权限；企业/服务商白名单才行；QPS 默认 1，429 限流 |
| 第三方数据 API | ❌ 商业分发等于替别人批量抓，责任转移不掉 |
| **解析已打开页面的可见 DOM** | ✅ **唯一可行路径** |

> ⚠️ **网上大量流传的「开放平台 `/api/v1/note/detail`，QPS=5，日限 5000」是编的** —— 多篇 CSDN 文章互抄，未能在官方文档验证。**不要写进技术方案。**

### 3.3 LRU 的对象搞错了，但结论是对的

「同时开 30 个标签页」本身**不是**风控信号（平台无法区分标签页多和爬取）；真正危险的是**自动批量请求 / 自动翻页 / 接口逆向**。

所以拆成两套独立机制：
- **LRU → 管内存和整洁度**：`chrome.tabs.discard` 休眠最久未活跃的页，上限 15，**只休眠不关闭**
- **节流 → 管风控**：虽然按新定位已经不需要，但保留 ≥3s 间隔、单批 ≤5 的约束

---

## 4. 六屏原型

| # | 文件 | 干什么 | 关键点 |
|---|---|---|---|
| ① | `side-panel.html` | Chrome 侧边栏 400px | 树（账号带头像）+ 选中笔记条（带封面缩略图）+ 底栏 LRU 状态。**只做速览，不做批注编辑**；右键能改名/移动/归档/删除，⌘ 点批量 |
| ② | `manager.html` | 全屏管理页，**三栏** | 树（360）\| 账号详情（380）\| 收藏的笔记（1fr）。左栏三张卡片：快速添加账号 / 树 / 最近收藏 |
| ③ | `reader.html` | 插件内阅读器 | 左图右文同真网页，但**面包屑、上一篇/下一篇、批注栏全在插件内**，只有「在浏览器打开原页」通向外。←→ 真的换一篇 |
| ④ | `inject.html` | 小红书页内注入层 | 右下角「收藏到红笺」按钮 + 收藏面板（归类**单选一条路径**/批注/标签）+ 作者旁「收藏这个账号」 |
| ⑤ | `dialogs.html` | 弹窗与菜单 | 新建分类、删除确认（要打名字才可删）、标签选择、批量条、右键菜单、导入、设置、反馈、快捷键。全部可操作 |
| ⑥ | `states.html` | 状态预览 | 树区域四态（加载/空/出错/完整，加载态会自动走完）、按钮八态、输入框六态 |

### 闭环动线（需求文档 §5.7 有完整版）

```
刷到笔记 → 页内点收藏 → 树里多节点 + 标题被改写 → 侧边栏速览
 → 点开阅读器（像网页一样读 + 就地批注 + ←→翻页）
   → 回管理页拖拽归位/批量整理 → 导出 JSON / Markdown
```

**每一环都为「快」而设计**：收藏 1 次点击、归类默认上次位置（D4 已确认你刷得集中）、找东西 ⌘K、翻阅 ←→、批量 ⌘ 多选或整理模式、批注 ⌘↵ 保存。

---

## 5. 设计系统

**视觉直接取自小红书官网，不是凭感觉。** 用 Hallmark 的 brand-truth 协议机械抓了 `xiaohongshu.com` 首页 + 同源 CSS `index.17630386.css`，提取到的事实存在 `.hallmark/brand-spec.md`（附来源 URL，可复核）：

| 令牌 | 值 | 来源 |
|---|---|---|
| 品牌红 | `oklch(64.2% 0.244 22)` = **#FF2442** | 首页 SVG `liked` symbol 的 `fill`，CSS 中 8 次 |
| 交互红 | `oklch(52% 0.19 21)` | 同色相压深一档，白字压它上面才有 5.6:1（v0.6.2 又压深一点） |
| 中性色 | `oklch(… 0.004–0.012 285)` | CSS 里 `rgba(48,48,52,.05/.10/.15/.20)` 半透明黑阶 |
| 纸面 / 案面 | `oklch(99.2% / 97.1% / 95.2%)` | `#FFFFFF` `#FAFAFA`，案面（页面底）降一档到 95.2% |
| 字体 | `"PingFang SC"`，仅 400/500/600 | CSS 中 9 处声明 |
| 圆角 | 999px 药丸 / 18px 面板 / 14px 卡片 / 10px 输入 | `border-radius` 频次统计（v0.6.2 整体上浮一档） |
| 节奏 | 竖 16 / 横 32，紧凑 12 / 24 | CSS 变量 `--vertical` `--horizontal` |

**两个红的分工**（唯一需要解释的地方）：`brand` 是原封不动的 #FF2442，只用在**不带文字**的地方（栏目标记、字标竖条、进度条、选中行左缘）；`accent` 是压深一档，用在**要承载白字**的地方（药丸主按钮、选中标签）。

素材：12 张用 `mcode-tools` 按小红书实拍风格生成（3 头像 + 9 笔记封面），已压到 180×180 / 480×640，生成提示词在 `assets/gen-*.json`，可复现可替换。

---

## 6. 还需要你拍板的（换工具后先问这个）

| # | 问题 | 我的建议 |
|---|---|---|
| **D1** | 是否上架 Chrome 商店 | **先自用，不上架**。上架会显著提高被小红书注意到的概率，还要隐私政策、审核合规 |
| **D2** | 多账号登录态怎么隔离 | **移出本项目范围**。插件不代管登录态、不碰 Cookie；你自行用 Chrome 多 Profile 隔离。⚠️ 但注意：**多 Profile 之间扩展的 `storage.local` 是隔离的**，你的树会分裂成多份 |
| **D3** | 要不要 AI 辅助分类 | **先不做**。等手动分类跑顺了，看是否真累 |
| **D4** | 注入层的归类默认值 | ✅ **已定（2026-11-08）：基本集中在一两个方向**，所以「上次位置」成立；见下 |
| **D5** | 是否读 `__INITIAL_STATE__` | ✅ **已定（2026-11-11）：DOM 为主，state 兜底**；**2026-11-14 22:17 追加例外（用户拍板 B）：账号主页单独走 state 优先，DOM 交叉校验，笔记页维持原样**。主体不推翻，按页面类型分流；仍零请求零上传，见 §7.13 |
| **D6** | 形态：扩展还是应用 | ✅ **已定（2026-11-11）：只做浏览器扩展**。`tabs` 改写标题 / `discard` / `sidePanel` 三件事应用都做不到 |

### D4 详情（我唯一没把握的设计点）

`inject.html` 里「归类默认选中上次用的位置（串珠领域/做手链的）」是我按"加速"推出来的。隐含前提是**你刷的账号大多在同一两个方向下**。

如果你实际是**跨领域乱刷**（串珠 / 金融 / 穿搭交替），默认值就不可靠，要改成「最近 3 个方向平铺」或「面板一打开就聚焦输入框」。**这个答案会直接影响注入层要不要重做。**

> ✅ **已拍板（2026-11-08）：基本集中在一两个方向。**
> 结论：「上次位置」成立，注入层按此重做 —— 归类从「三层各自勾选」改成**单选一条完整路径**（原来的三个 checkbox 同时勾着，本身就是自相矛盾的），面板顶部再放两条「最近用过」兜底。选过的位置写进 `localStorage`，重开页面仍记得。

---

## 7. 下一步怎么做

### 7.1 技术选型（已定，别改）

- **Manifest V3**，React + TypeScript + Vite + Zustand
- 抄 `kiwi-pin` 的技术栈（GitHub `Yet-Another-AI-Project/kiwi-pin`，唯一开源的同类，已验证可行）
- 树组件用 AntD `Tree` / `Tree.DirectoryTree`，节点多了再虚拟化
- 权限最小化：`storage` `tabs` `sidePanel` `scripting` + `host_permissions: xiaohongshu.com`
  **❌ 坚决不申请 `cookies`**
- 存储：`chrome.storage.local` 存树/账号/批注；IndexedDB 存图片缓存

### 7.2 建议的编码顺序（里程碑见需求文档 §4.4）

| 阶段 | 内容 | 验收 |
|---|---|---|
| **M0** | MV3 + 侧边栏 + 树渲染 + storage 读写 + 落地 `tokens.css` | 能手动建四层树并持久化，视觉与原型一致 |
| **M1** | Content Script 解析当前页 → 提取博主/笔记元信息（含头像、封面 URL） | 能正确识别昵称、小红书号、头像、笔记标题 |
| **M2** | 账号自动匹配 + 一键归类 + 标签页标题改写 | 同一博主二次访问自动挂到原节点；标题变成「账号 · 笔记」 |

> **先做 M2**，因为它是这个插件真正的价值所在，M0/M1 只是脚手架。
> M3–M5（账号卡 / 笔记卡 / 阅读器）共享同一套数据模型，建议连着做。

### 7.3 ⚠️ M1 有一个必须先验证的前提

**小红书页面的 DOM 结构能不能稳定拿到头像 / 昵称 / 小红书号 / 封面 URL？** 这没验证之前，M1 写不了。

验证方法：浏览器打开一个小红书笔记页 → DevTools → 打印 `document.querySelectorAll('img')` 的 src、`__INITIAL_STATE__` 里的 user/note 字段。**只读页面已渲染的内容，不要逆向接口。**

### 7.4 质量门禁（改了原型必须跑）

```bash
# 依赖：node 18+、全局 puppeteer-core、Chrome
npm i -g puppeteer-core

cd <项目根>
export CHROME_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe"
export NODE_PATH="F:\ProgrammingEnvironment\nvm\v22.17.0\node_modules"

# ① 视觉门禁：对比度、焦点环、窄屏溢出、遮挡、文字被压住（30 张真实截图）
node .agents/skills/hallmark/scripts/sloplint.mjs prototype --scope app --genre modern-minimal --render

# ② 结构门禁：树的层级 / 计数 / 折叠状态 / 标题文案 / 遮挡 / 编码
node prototype/.hallmark/audit.cjs

# ③ 交互门禁：管理页 38 项、其余四屏 36 项
node prototype/.hallmark/test-manage.cjs
node prototype/.hallmark/test-screens.cjs

# ④ 探测脚本自检：判据方向 + 三条输出卫生硬规则（17 项）
node prototype/.hallmark/test-probe.cjs

# ⑤ 探测脚本零副作用：合规红线的物理证据（9 项）
node prototype/.hallmark/test-probe-safety.cjs

# ⑥ 身份识别契约：默认识别 + 允许更正（21 项，2026-11-14 新增）
node prototype/.hallmark/test-identity.cjs
```

**当前结果：**

- `sloplint: clean. 0 FAIL, 0 REFLEX, 0 WARN across 10 file(s).`
- `audit.cjs`：`9/9 audits passed`（tags / tree / counts / side-counts / titles / accounts / fold / classes / mojibake）
- `test-manage.cjs`：`38/38 passed`，`test-screens.cjs`：`36/36 passed`，`test-probe.cjs`：`17/17 passed`，`test-probe-safety.cjs`：`9/9 passed`，`test-identity.cjs`：`21/21 passed`，`test-l2-contract.cjs`：`49/49 passed`；**判据层** `tests/test-extract.mjs`：`24/24 passed`；**运行链路层** `tests/test-runtime.mjs`：`66/66 passed`（2026-11-21 起，含增强里程碑纯函数）；**管理页** `tests/test-manager.cjs`：`43/43`；**阅读器** `tests/test-reader.cjs`：`25/25`
- **扩展层（见 §7.9 / §7.12 / §7.14 / §7.15 / `COMPLIANCE.md` §3）**：`tests/test-invariants.cjs` `27/27`（含 `src/` 与三个构建产物）、`tests/test-manifest.cjs` `8/8`、`tests/test-sidepanel.cjs` `13/13`、`tests/verify-live-extension.cjs` `19/19`、**`tests/verify-live-flow.cjs` `30/30`（真机完整闭环）**
  ```bash
  node tests/test-invariants.cjs
  node tests/test-manifest.cjs
  node tests/test-sidepanel.cjs   # 需要 CHROME_PATH / NODE_PATH
  node tests/verify-live-extension.cjs   # 19/19，真实 Chrome 157 装载扩展 + 打开侧边栏
  node prototype/.hallmark/test-l2-contract.cjs  # 49/49
  node --experimental-strip-types tests/test-extract.mjs  # 24/24
  node --experimental-strip-types tests/test-runtime.mjs  # 66/66，运行链路行为 + 增强纯函数
  node tests/test-manager.cjs                     # 43/43，管理页行为
  node tests/test-reader.cjs                      # 25/25，阅读器行为
  node tests/verify-live-flow.cjs                 # 30/30，真机完整闭环
  ```
  **一条命令跑完全部**：`npm test`（类型检查 → 构建 → 16 条门禁 → Hallmark，19/19）。
  前两条零依赖；第三条要 puppeteer-core。三条都做过「故意违规必须失败」的自测，另做过一次真实落盘注入（加 `setInterval` / 加 `cookies` → 各 rc=1，还原后字节一致）。

（30 张真实 Chrome 截图落在 `prototype/.hallmark/shots/`，已被 git 忽略。sloplint 专抓静态检查看不见的问题 —— 对比度、焦点环、窄屏溢出、元素遮挡、文字被压住，历史上抓出过 40 多个。`audit.cjs` 补的是另一头：树里的数字和行数对不对得上、折叠状态和 `aria-expanded` 一不一致、`X 的笔记` 这种拼出来的文案会不会出现「做手链的的笔记」。两个 test 脚本补的是第三头：**按钮存在不等于它有用** —— 它们像用户一样点，再读 DOM，断言"树按 spec 变了"。三套都要跑。）

### 7.5 2026-11-06 这一轮修掉的原型缺陷

原型自己的数据显示出了不一致，全在树的身上：

| 症状 | 原因 | 修法 |
|---|---|---|
| 花扑Huapu 写着 5 篇，点开只有 4 篇 | `data-count` 与真实笔记卡数量不符；同一账号其实横跨「做手链的」和「ins 风」两个方向 | 行级计数改成「这个方向下的篇数」，并在 `ins 风` 下补出它自己的账号行；`matches()` 按 方向+账号 过滤 |
| 白玉小铺 / 晶石记事 / 青瓷杂货 / 科技观察 / 消费笔记 有子笔记却没有折叠按钮 | 这些行用了 `node__twisty--leaf` 占位，但下面挂着 `<ul role="group">` | 全部换成真按钮，`aria-expanded` 与 `<li>` 同步 |
| 方向下的笔记直接挂在方向行下，跳过账号层 | 部分方向没有账号行 | 补出账号行，四层结构六屏统一 |
| 选中「做手链的」标题变成「做手链的**的**笔记」 | 方向名本身以「的」结尾 | `notesTitle()` 对 `的` 结尾的名字不再补「的」 |
| 侧边栏「串珠领域 7 篇」但下面只有 6 篇 | 计数是旧数据 | 改 6；侧边栏整棵树补上 `金融投资 / 科技领域 / 传统消费` 分支，并删掉已废弃的「水晶运营」方向 |
| 侧边栏的折叠按钮点了没反应 | `side-panel.html` 从来没引过脚本 | 抽出 `prototype/tree.js`，两屏共用同一套折叠逻辑 |
| `.navigator__heading` 没有任何样式 | 改版时漏了 | 补 `min-width: 0`（长标题不再把右边的按钮挤出去） |
| 折叠按钮 20×20 / 22×22，低于 24px 的可点下限 | 设计时按视觉尺寸定的 | 统一到 24×24，箭头图标仍是 12px，视觉不变 |

> 教训：原型的数字是手写的，改一处忘了另一处就会自相矛盾。`audit.cjs` 里的 `counts` / `side-counts` 两项就是防这个的 —— 它们直接读渲染后的 DOM，不看源文件。

### 7.6 2026-11-08 这一轮：把原型做成真能点的

六屏都打得开，但一半控件是画上去的。这一轮按"每一屏的每个控件都要有可见后果"清了一遍。

**管理页**

| 之前 | 现在 |
|---|---|
| 「新建分类」按钮没有任何监听 | 接上 `openNew()`；⌘N 同一个入口；同名方向改为**选中已有的**而不是静默失败（`selectSingle?.` 是 `undefined`，旧代码在这里是死路） |
| 「整理树」点了没反应 | 真·整理模式：点一下即多选，按钮变「完成整理」并压着选中态，Esc 退出，批量条在零选中时给出提示 |
| 「最近收藏 / 查看全部」是 `#recent-notes` 自锚 | 切到「全部收藏」并滚到网格 |
| 树只能用鼠标走 | 补齐 WAI-ARIA tree 键盘路径：↑↓ 走可见行、→← 展开收起、Enter 选中、Home/End |

**侧边栏 / 阅读器 / 注入层 / 弹窗页**

| 屏 | 之前 | 现在 |
|---|---|---|
| 侧边栏 | 菜单、对话框的 HTML 摆着但没脚本；⌘ 多选没有 | 右键菜单（重命名/移动/标签/复制/归档/删除，键盘可走）、删除要打名字、批量归档、⌘K、F2、撤销快照 |
| 阅读器 | 上一篇/下一篇是 `./reader.html` 自链接 | 三篇真短文序列，←→ 翻页、批注 `⌘↵` 保存带「已保存/未保存」态、标签可切、写回标签页有回执 |
| 注入层 | 归类树三个 checkbox 同时勾着（自相矛盾）；面板一直挂着 | 面板可开可关、**单选一条完整路径**、顶部两条「最近用过」、收藏后按钮变「已收进红笺」、上次位置进 `localStorage` |
| 弹窗页 | 全是 `open` 的内联 demo，按钮不接线 | 删除打名字解锁、标签摘要、导入校验（拒绝外部 JSON 并指出缺哪个字段）、批量条清空、快捷键条目回执 |
| 状态页 | 加载态永远停在骨架 | 3 秒后自动变完整态；空/出错按一下有反馈 |

`prototype/ui.js` 是这一轮抽出来的共用层（toast / 对话框 / 浮动菜单 / 内联输入），四屏共用一份，避免每屏各写一遍 toast 栈。

**顺手补掉的两个键盘问题**（两个 tree 都中招）：

| 问题 | 修法 |
|---|---|
| 树的每一行都是原生 `<button>`，于是 Tab 要走过 27 个节点（侧边栏 71 个） | roving tabIndex：只有一行是 0，其余全是 -1（含折叠分支里的隐行与 twisty 按钮），方向键走行，→← 折叠 |
| `audit-tree-invariant.cjs` 用 `tabIndex >= 0` 判断"这行能不能聚焦"，roving focus 一上就全误报 | 改成"有可聚焦控件"+"整棵树恰好 1 个 tab 停靠点"两条独立断言，第二版才抓出真实存在的 71 个停靠点 |

> 教训：**写死的 demo 会让原型撒谎。** 「按钮在」和「按钮有用」是两件事，`test-screens.cjs` 就是为了让后者可验证才写的 —— 它第一次运行就在注入层卡住（`[data-fab]` 根本不存在），第二轮又抓出「面板说是单选、实际三个 checkbox 都勾着」这种自相矛盾的交互。

### 7.7 2026-11-11 注入层落地方案 + 字段探测脚本

形态问题定了：**只做浏览器扩展，不做应用**（D1 的延伸）。理由不是偏好 —— 「改写标签页标题」「`chrome.tabs.discard` 睡眠」「`sidePanel` 常驻」三件事，桌面应用一件都做不到；做成 Electron 等于给你换一个浏览器，小红书工作流整个搬过去。

注入层怎么真长在别人页面上，落成需求文档 **§5.9**，六条：

| 条 | 结论 |
|---|---|
| 挂载 | Shadow DOM（`#rednote-root`）+ `all: initial` + host `pointer-events: none` + `z-index: 2147483000` |
| 路由 | SPA：监听 pushState/popstate，150ms 后判断；笔记页挂 FAB、账号页挂「收藏这个账号」、**首页不挂** |
| 位置 | ~~右侧有竖排互动栏会撞~~ **两份真实样本 `rail` 均为 `[]`，此前提已推翻** → 改为避让详情栏**底部横排互动条**（collect/share y≈1183）+ 可拖拽 + 记住位置；作者行内再放一个小按钮作主入口候选 |
| 状态 | 原型覆盖 4 态（未收藏/面板开/已收藏/收起），**待补 5 态**：字段未就绪骨架、账号已存在、收藏中与失败、首次安装引导、深色与视频/图集版式 |
| 数据流 | content script → worker 建节点 + 改写标题 → ACK 切按钮 → Toast 带「去整理」深链回管理页 |
| 提取 | 语义锚点优先：`a[href*="/user/profile/"]` 里同时拿到 userId / 昵称 / 头像（三项 high） |

**新增 `prototype/.hallmark/probe-xhs.js`** —— M1 blocker 的解法：在真实笔记页/账号主页的 Console 里粘一次，打印并复制一份 JSON（`links` / `fields` / `state` / `rail` / `verdict`）。只读，不发请求，不写 storage。

写它的时候第一版翻车了，值得记下来：

> v1 拿 **class 名**当字段判据。自测时它在模拟页上把**明明存在的昵称和封面**判成 0 分 —— 因为 `class` 正是小红书改版会变的东西。**用不可靠的判据去回答「可不可靠」，结论一定错。** v2 改成从 `href` 这种功能性锚点出发，并且给每个字段附 `evidence` 和 `confidence`，拿不到就写 `none`，不猜。

配套 `prototype/.hallmark/fixtures/xhs-note-mock.html` + `test-probe.cjs`（**17/17，v3**）：守的是**判据方向**（该认的不漏、没有不编、自己的 `#rednote-root` 不污染）与**输出卫生三条硬规则**，**不是**"小红书 DOM 长这样"——那个只能由真实页面回答。

Agent 顺手做的一件事：确认了 Chrome 扩展一个容易踩的坑 —— `z-index` 超过 `2147483647` 会溢出成负数，覆盖层直接消失，所以用 `2147483000` 这一档。

### 7.8 合规红线做成可执行的门禁（2026-11-11）

你提的要求是「合规，不要触犯排虫导致账号污染」。这类要求最容易变成一句写在文档里、第一次赶工就被越过的话，所以这一轮把它变成**会失败的命令**。

**新增 [COMPLIANCE.md](COMPLIANCE.md)**：六条硬红线（R1–R6）各配一条验证方式，加一个判断任何新功能该不该做的单句准则 ——

> 这个动作，是在"整理你已经在看的东西"，还是在"替你去平台拿东西"？前者做，后者不做。

**新增 [test-probe-safety.cjs](prototype\.hallmark\test-probe-safety.cjs)（9/9）**：把「探测脚本对平台不可见」从声明变成断言。

| 断言 | 结果 |
|---|---|
| 静态扫描：无 `fetch`/XHR/`chrome.*`/存储/定时器/点击/改 DOM/`eval` | PASS |
| 扫描器本身有效（喂一段违规代码必须被抓出来） | PASS |
| 运行期：探测期间**对外请求数 = 0** | PASS |
| 运行期：**DOM 变更数 = 0** | PASS |
| 运行期：节点数、存储、URL、标题前后一致 | PASS |

那条"扫描器本身有效"是必要的：一个永远返回空的检查器比没有检查器更危险。

**为什么要测而不是承诺**：平台侧能用来标记账号的输入只有网络请求、行为事件、Cookie 三类。三者我们都不产生，所以**服务端收不到任何由我们发起的请求** —— 没有可污染的东西。这是机制层面的结论，不是态度层面的保证。

顺带在 `probe-xhs.js` 头部把这条写清楚了，并补了一句你在 Console 里粘代码时的疑虑：粘一个同步 IIFE 只是往当前页面注入一段函数，不触发小红书的任何逻辑。

### 7.9 2026-11-14 这一轮：M0 骨架 + 扩展层门禁

按 `.agent/context/1114_PAUSE_.../MAP.md` §3 的次序 1 开工（**T3 不等 T1，两条线并行**）。开工前先跑了 §7.4 的五条原型门禁，全绿，确认环境没问题。

**做了什么**

- 新建 `extension/`：MV3 `manifest.json`（权限白名单 + `minimum_chrome_version: 116`）、module service worker（只设 `openPanelOnActionClick`）、content script 占位（**零运行期行为**）、空侧边栏 + 从 `prototype/tokens.css` 抄来的令牌子集 + 两项纯本地自检（版本号 / storage 可读）。
- 新建 `tests/` 三条门禁（规格原本写在 `COMPLIANCE.md` §3）。都带「扫描器必须能失败」的自测，另做了一次真实落盘的破坏性验证：加 `setInterval` → 第一条 rc=1（9/10），加 `cookies` → 第二条 rc=1（7/8），还原后字节一致、两条恢复全绿。
- 门禁现状（§7.4 是最新口径）：原型 `9/9 · 38/38 · 36/36 · 17/17 · 9/9 · 21/21`，扩展 `10/10 · 8/8 · 7/7`；本节记录的是 M0 当时的八条，后续整改见 §7.11。

**一个刻意的取舍**：M0 用**零构建静态骨架**，没有引入 React/Vite。**§7.1 的技术选型没变**（React + TypeScript + Vite + Zustand）。理由就是 MAP.md 那句 —— 先把「能不能 load unpacked」这个不确定性消掉，不为骨架先装一整套工具链。M2 接业务代码时 sidePanel 与 worker 换成构建产物，入口名保持不变，返工范围就是这几个占位文件。

**一个环境事实（⚠️ 2026-11-14 17:10 已修正，见 §7.12）**：命令行 `--disable-extensions-except` 确实被 Chrome 157 正式版禁止（日志 `not allowed in Google Chrome, ignoring.`），但当时把结论扩大成「只能人工加载」是错的 —— 真因是 **Puppeteer 默认注入 `--disable-extensions`**，把整个扩展系统关掉了。移除该参数后，CDP `Extensions.loadUnpacked` 能在正式版 Chrome 里真的装上并启用扩展；`tests/verify-live-extension.cjs` 19/19 已把「人工验收」自动化。

**两个留给下一轮的坑**

- `test-manifest.cjs` 是**允许清单**：M8 导出要 `downloads` 权限时，先改白名单再申请，不能顺手加。
- `test-invariants.cjs` 扫 R6 违禁文案，会拦「批量」。需求文档 F11 的「批量整理」在扩展 UI 里要换成「多选 / 整理模式」。

**产物已经能跑了**（2026-11-15 00:40）：`n.note` 下探、构建链、T6 全部完成，见 **§7.15 / 存档 §16**。下面这行是当时的判断，只为保留推理链。T1 已于 2026-11-14 10:15 **完成**（两份 JSON 齐），T2 判定完成（§7.10），身份识别交互已于 10:40 **拍板「默认识别 + 允许更正」**并在原型层落地（§7.11）。**下一步仍是 T6（M2 归位 + 标题改写，核心价值）**，但先确认骨架能加载、且标题改写不接假身份。

> ⚠️ **同日追加（见存档 `TASK.md` §10）**：笔记页样本证明 `probe-xhs.js` v2 的「身份三件套全 high」是**假阳性** —— 取到的是登录用户自己（侧边栏「我」），`title`/`counts` 取自推荐瀑布流，且 `rail: []` 推翻了 §5.9 ③ 的竖排互动栏假设。样本已脱敏落在 `prototype/.hallmark/fixtures/xhs-note-real-20261114.json`。**T2 不能按「全 high → 不做骨架态」走**；T6 的标题改写更不能接一个假身份。同日跑了 Hallmark audit：`0 FAIL / 0 REFLEX / 0 WARN`，原型文件未改动，优化清单见 `TASK.md` §10.3。

### 7.10 同日追加 2：T1 完成 + T2 正式判定（10:15）

账号主页样本补齐，**T1 完成**。两份样本落在 `prototype/.hallmark/fixtures/xhs-{note,profile}-real-20261114.json`。

**决定性证据**：两份独立页面报出的身份三件套**完全相同**（`614363ea…` / 「我」/ 同一张 24×24 头像）—— 命中的是与页面内容无关的全局侧边栏元素，不是偶发取错，是系统性选错锚点。

**T2 判定**（按存档 `CONTEXT.md` §6.3 的判据）：身份三件套**不能**稳定从 `a[href*="/user/profile/"]` 拿到 → **走「不能」分支，必须做骨架态 FAB + 确认**；但不需要整体转 `__INITIAL_STATE__`，改走「按页面类型分流 + 分层锚点」：L0 URL（主页路径直接给作者 ID）→ L1 页面专属容器（主页 `div.user-*` 身份区 / 笔记页详情栏作者行）→ L2 结构化兜底（主页 `user.userPageData.basicInfo`，干净且不含登录态；笔记页 `note.noteDetailMap` 待测）→ L3 面板显式展示识别到的账号并允许更正，**任何 high 都不得直接落库**。骨架态语义扩写成「降级待确认态」，不只是加载占位。完整版见存档 `TASK.md` §11。

顺带确认：两页 `rail` 均为空 → 竖排互动栏假设彻底作废；`user.userInfo` 的登录用户 PII 第二次被打进输出 → 系统性缺陷，三条输出卫生硬规则写进 `COMPLIANCE.md §2.2`。一处自我修正：账号主页的「15关注251粉丝1万获赞与收藏」是真实数据，§10.3 P1 说「没有来源」不准确，结论（换成本地数据）不变但理由已改。

**实现状态**：T2 策略已定，`src/content/extract.ts` 未写。身份识别交互已拍板「默认识别 + 允许更正」。本节当时未改原型文件，**后续整改见 §7.11**（原型层已全量改动）。
> ⚠️ **2026-11-14 22:17 更正**：本节的「还差一次探测 + 一个待拍板」均已推进 —— 探测回传证明 L2 容器可达但作者字段未定位，D5 已拍板 B；现在只剩一次 `n.note` 下探。见 **§7.13**。

### 7.11 同日追加 3：设计整改落地 + 产品拍板（10:40）

用户拍板：**身份识别走「默认识别 + 允许更正」**，并授权改原型。原型层按存档 `TASK.md §10.3` 的 P0/P1/P2 清单做了一轮整改，**当时扩展业务代码仍 0 行**（2026-11-15 已由 §7.15 接通）。

| 级 | 落地 |
|---|---|
| **P0** | `inject.html` 新增「识别到的账号」确认区（默认采用 + 「不是这个账号？」一步更正）；更正后的账号**真的驱动标签页标题改写**与账号收藏回执，不再写死。作者行内「收进红笺」升为主入口，右下角 FAB 上移避让底部横排互动条（两页 `rail` 均为空），宿主页补出互动条模拟。面板头部显式限定「当前详情栏这条笔记 · 推荐流不算」 |
| **P1** | `manager.html` / `manager.js` 的 306 / 2万 / 9.6万 与笔记卡 62/41/28/93 换成能从树里数出来的本地事实（收进红笺 / 我写过的批注 / 上次整理、收藏时间），`manage.js` 字段 `likes` → `savedAt`；`side-panel.html` 选中笔记条新增「标签页标题」并随选择联动；`states.html` 新增「身份识别的三种结果」，出错态改成「没认出这条笔记的作者」+ 两个下一步按钮 |
| **P2** | 侧边栏树短时补「最近收进来的」+ 贴底提示；归类列表加滚动边界与动态计数；管理页图例改发丝线；网格末尾用说明收尾而**不补占位卡**（补卡会让树的计数撒谎）；顺手修掉 `states.html` 被后续 `.workbench` 三栏规则覆盖成 280px 窄列的 CSS 层叠 bug，四态/三态卡现在并排 |

**探针升到 v3**（`prototype/.hallmark/probe-xhs.js`）：`COMPLIANCE.md §2.2` 的三条硬规则真正落进脚本 —— ① state 扫描跳过 `user.userInfo` / `global.appSettings` 等登录态分支；② 移除 `headerHtml`；③ `xhsId` / `ipLocation` 分别精确捕获（DOM 优先、`basicInfo` 兜底，不再黏成一句）；另加 `identity` 块（L0 URL / 锚点实例数 / L1 容器 / `confirmed: false`）与 `interactionBar`，`verdict` 不再假报「DOM-first 可用于身份三件套」。`test-probe.cjs` 从 12 项扩到 17 项，含模拟主页验证拆分与 PII 隔离。

**新门禁 `test-identity.cjs` 21/21**：把「默认识别 + 允许更正」变成会失败的命令 —— 断言默认态、一步更正、表单内 Esc 只收表单、标题改写跟随更正后的账号、主入口与互动条、状态页三态、侧边栏 signature、管理页无编造指标。三条门禁都做过**真实落盘的破坏性验证**：塞回 `headerHtml` + 清空 `SKIP` → `test-probe` 15/17 rc=1；把标题改写写死账号 → `test-identity` 20/21 rc=1；还原后字节级一致、恢复全绿。

**Hallmark 这轮真的抓到东西**：整改初期报 `1 FAIL / 1 REFLEX / 1 WARN`（令牌用错 / 按钮 28px 低于 32px / section 用 span 当标题），已逐个修到 `0 FAIL / 0 REFLEX / 0 WARN`。另用盒模型量出面板 `top: -76` 把笔记标题挤出视口、昵称被 ellipsis 截断，改为 `max-height + overflow-y:auto + sticky 操作栏` 与两行式身份区。

**已无需用户配合**：所有探测与拍板都已完成，核心闭环已真机验收。剩余增强里程碑见 §7.15。完整记录见存档 `TASK.md §12–§16`。
> ⚠️ **2026-11-14 22:17 更正**：本节原列的两件（探测、D5 拍板）均已完成，最新状态以 **§7.13 / 存档 §14** 为准。

### 7.12 同日追加 4：真实 Chrome 加载验收已自动化（17:10）

用户指出「侧边栏已经可以加载了」，要求由助手直接操作浏览器验收。本会话未挂载 `workbuddy-browser-use` 工具，改用项目现成的 `puppeteer-core` + CDP 自己驱动 Chrome。

**先核实用户侧**：`Profile 4/Secure Preferences` 里确有 `amgehgeamnhnindfpojlmngmafmbphlm`（`location: 4`、path 指向 `extension/`），`active_permissions` 恰为白名单四项、`open_side_panel_on_icon_click: true`、开发者模式已开 → 手动 load unpacked 真的成功过。

**推翻 §7.9 的旧结论**：Puppeteer 启动 Chrome 时默认注入 `--disable-extensions`（静态 `defaultArgs()` 看不到，只在 `browser.process().spawnargs` 里出现），把整个扩展系统关掉了 —— 这才是「扩展 target 始终不出现」的真因。用 `ignoreDefaultArgs` 移除它（配合 `--enable-unsafe-extension-debugging`）后，CDP `Extensions.loadUnpacked` 在 Chrome 157 正式版里能真的装上并启用扩展。命令行 `--disable-extensions-except` 仍被禁，但 CDP 通道可用。

**新门禁 `tests/verify-live-extension.cjs` 19/19**：独立临时 profile（不碰用户 Cookie / 历史 / 登录态）→ CDP 装载 → service worker 启动 → `chrome://extensions` 卡片「红笺 / 已启用 / 无错误」→ 扩展页 200 → 自检版本 `0.0.1` 与「本地存储 可读」→ `chrome.sidePanel` / `action` / `storage` 齐全 → 零 http(s) 请求、零未捕获错误 → `sidePanel.open`（CDP 用户手势）真的把侧边栏打开（target 数 2）→ 截图 `.workbuddy/live-sidepanel-chrome.png`。破坏性验证：去掉 `ignoreDefaultArgs` → rc=1、5 条 FAIL，还原后字节一致。

**剩下的两件**：① 笔记页 `note.noteDetailMap` 定向探测（只读表达式见存档 `TASK.md §12.9`）；② D5 是否允许账号主页单独走 state 优先。之后才动 `extract.ts` 与 T6。
> ⚠️ **2026-11-14 22:17 更正**：两件均已完成（探测回传 + D5 拍板 B），现在只剩一次 `n.note` 下探，见 **§7.13 / 存档 §14**。

### 7.13 同日追加 5：L2 实测回传 + D5 拍板 B（22:17）

> ⚠️ **22:54 更正**：本节末尾「现在只剩一件 `n.note` 下探」已完成，`extract.ts` 已落地，最新状态见 **§7.14 / 存档 §15**。本节的 D5=B 分流与合规约束仍有效。

用户在**已登录的真实笔记详情页** Console 跑只读表达式并回传第三份样本，同时拍板 **D5 = B**。样本落在 `prototype/.hallmark/fixtures/xhs-notedetailmap-real-20261114.json`（只有字段名与数量，零 PII、零请求、零 DOM 变更）。

**L2 判读（一正一负）**：`hasMap: true` / `hasNote: true` → `note.noteDetailMap` 容器可达，且**用 URL 里的 noteId 能精确命中当前笔记**；但 `authorKeys: null` → `n.user` 不存在，**作者字段未定位**，大概率藏在 `n.note` 子对象里。所以 L2 **现在不能当身份证据**，未定位前不得写进 `extract.ts` 判据。另外 `mapKeys=4` 说明 state 缓存了多条笔记 → **取 map 首条会串到别的笔记作者**，已补成存档 `TASK.md §11.3` 第 4 条假绿陷阱。

**D5 = B 的精确含义**：主体「DOM 为主、state 兜底」不推翻，只按页面类型分流 —— 账号主页 `/user/profile/<id>` 改走 `user.userPageData._rawValue.basicInfo` **优先**（DOM 交叉校验，不一致则降级待确认、不落库）；笔记页 `/explore/<id>` 维持 DOM 为主，L2 仅兜底且不参与身份判定。零请求、零上传、跳过 `user.userInfo` / `global.appSettings`、不取 `xsecToken`、隐私说明措辞不变，**任何 high 都不得直接落库**。

**新门禁 `prototype/.hallmark/test-l2-contract.cjs` 26/26**：把「作者字段未定位」与「D5 已拍板 B」变成会失败的命令 —— 样本事实守恒、`authorKeys` 与 `authorFieldLocated` 派生一致性、禁止取 map 首条、拍板确实落进 `STATE.json` / `TASK.md` / `COMPLIANCE.md` / 需求文档，以及 `extract.ts` 一旦创建就须通过的三条前置约束。

**现在只剩一件**：在同一笔记页下探 `n.note` 的字段名与类型（只读表达式见存档 `TASK.md §14.5`）。拿到结果才动 `src/content/extract.ts`，之后进 T6（M2 归位 + 标题改写）。



### 7.14 同日追加 6：作者字段定位 + T2 判据落地（22:54）

第四份真实样本 `prototype/.hallmark/fixtures/xhs-noteauthor-real-20261114.json` 把作者找到：`note.noteDetailMap[<urlId>].note.user = { userId, nickname, avatar, xsecToken }`，`authorKeys: null`（没有 `.note.author` 分支），`mapKeys=4` / `hasCurrentId=true` 二次确认按 URL 索引成立。第三份样本报「作者未定位」只是因为当时查的是 `n.user`，少了 `.note` 这一层。

**合规要点**：`user` 与 `innerKeys` 里混着 token / 签名类字段，按 `COMPLIANCE.md §2.2` 绝不读取。落地方式是**白名单驱动**（只挑三件套），不是读进来再删；源码里也不写该字面量，顺带避开 R3 签名红线。`title / desc / imageList / atUserList` 一律不读。

**T2 实现 `src/content/extract.ts`**：零依赖纯函数 ESM 模块，不碰 `window / document / chrome`，不联网、不写存储、不注册事件。L0 URL 解析 → L1 由注入层按容器边界传入（**不硬编码 class**）→ L2 按 `hasOwnProperty(<urlId>)` 精确索引、**绝不回退首条** → L3 `confirmed` 恒 false。严格按 D5=B 编排：笔记页 L1 为主 / L2 兜底，账号主页 L2 优先 / L1 交叉校验，不一致即降级待确认、不落库。`src/package.json` 只标 ESM，**未引入构建配置、未改技术选型**。

**门禁**：`tests/test-extract.mjs` **24/24**（Node 22 类型擦除直接 import 真 TS，不测镜像）；`tests/test-invariants.cjs` **10/10 → 13/13 → 27/27**（补上「只扫 `extension/` 漏掉 `src/`」的红线盲区并加自测断言；2026-11-15 起连三个构建产物一起扫）；`prototype/.hallmark/test-l2-contract.cjs` **26/26 → 49/49**（切换为守卫「作者已定位」+ 白名单 + token 排除 + 九条 `extract.ts` 静态前置约束）。

> ⚠️ **2026-11-15 00:40 更正**：§7.14 记录的是 2026-11-14 当时状态；本节及以下「业务代码 0 行 / 下一步 T6」已被 **§7.15** 取代，最新状态一律以 §7.15 与存档 `TASK.md §16` 为准。

**诚实边界（当时）**：判据模块可执行、有门禁，但 `extension/content/placeholder.js` 仍是零行为占位 —— 它**还没成为 MV3 content script**（需要构建链），扩展运行链路与业务代码仍 0 行。**T2 完成 ≠ M1 完成**。

**下一步直接进 T6（M2 归位 + 标签页标题改写）**：身份判据已无 `[推断]`，注入层接判据 → 面板显示识别到的账号 → 允许更正 → 改写标题 → 落 `storage.local`。不需要用户再跑探测，完整记录见存档 `TASK.md §15`。



### 7.15 2026-11-15 00:40：把 M0 空壳做成可运行的产品

用户全权委托「计划然后执行，做完我们的产品」。按既定选型接上 **React 18 + TS + Vite 6 + Zustand 5**：`npm run build` 三次单入口 IIFE 产出直接覆盖 `extension/content/placeholder.js`、`extension/sidepanel/sidepanel.js`、`extension/background/service-worker.js`，**manifest 一个字没改**，M0 的四条门禁契约全部保住（侧边栏静态骨架保留，无扩展 API 时优雅降级）。

**运行链路**：content script（Shadow DOM 注入面板）→ worker（MAIN world 白名单读取 + `storage.local` 落库 + `scripting.executeScript` 改写 `document.title`）→ sidepanel（React 树 / 搜索 / 整理 / 导入导出）。共享层 `src/shared/` 全是可被 Node 直接测的纯函数，`extract.ts` 判据原封不动接进来。

**四个真机抓到的 MV3 陷阱**（详见存档 `TASK.md §16.4`）：① isolated world 读不到主世界 `__INITIAL_STATE__` → 改 worker MAIN world 白名单读取；② `history.pushState` 补丁对主世界 SPA 无效、rAF 在后台标签被节流 → 改 `MutationObserver` + URL 比较 + `queueMicrotask`；③ Shadow DOM 里 `:root` 不匹配 → 变量同时挂 `.rn-root / .rn-app`；④ `chrome.tabs.update` 没有 title 参数 → 改 `scripting.executeScript` 写标题 + `<title>` MutationObserver 维持。

**新增门禁**：`tests/test-runtime.mjs` **42/42**（白名单 / 精确索引 / 联动 / 幂等 / 标题 / 树编辑 / 源码约束）、`tests/verify-live-flow.cjs` **30/30**（CDP 装载扩展，请求层用本地 HTML 模拟笔记页、零真实网络往返，跑通识别 → 更正 → 收藏 → 标题改写 → 树与 signature → 落库白名单 → 路由收起 → 令牌生效）、`tests/run-all.mjs`（`npm test` 17/17）。四类破坏性验证全部 `rc=1` 并字节级还原。

**合规不变**：零请求 / 零定时器 / 零 Cookie / 零上传；内联数据只按白名单取字段；`href` 只存路径；`confirmed` 恒 false。

**诚实边界**：核心闭环（发现 / 收藏 / 标题 / 速览 / 整理 / 导入导出）已可用；M3 账号卡、M4 笔记卡网格、M5 阅读器、M5.8 独立管理页、M7 LRU、M9 AI 这些增强里程碑仍未接进扩展层，原型设计稿都在。三张真机截图：`.workbuddy/live-flow-{capture,note,panel}.png`。
> ⚠️ **2026-11-21 更正**：本节列的「未接进扩展层」清单已全部完成，见 **§7.16**。

### 7.16 2026-11-21：M3 / M4 / M5 / M5.8 / M7 全部接进扩展层

用户拍板「适合做的全做」。五个增强里程碑一次性落地，**没有放宽任何一条红线**。

**M5.8 独立三栏管理页（含 M3 / M4）** —— `extension/manager/manager.html` + `src/manager/`（App / store / index），第 4 个构建入口：

- 三栏与原型 `prototype/manager.html` 同构：树 360 | 账号详情 380 | 笔记网格 1fr；窄窗口 (<1080px) 收窄列宽。
- **M3 账号卡**：只显示本地事实——收进红笺 N 篇 / 我写过的批注 N 条 / 最近收藏（`accountFacts` 纯函数，能从树里数出来），明确写「不读平台的关注、粉丝或点赞」；新增 `AccountNode.annotation?`（账号批注，可选字段，旧数据兼容），同名账号挂多个方向时 `setAccountAnnotation` 一起改；行内改名走 `renameNode`，改名后标签页标题跟着改。
- **M4 笔记网格**：领域 / 方向 / 账号三级下拉 + 「有批注」chip + 标签 chips（`allTags`）+ 顶栏搜索，`filterNotes` 纯函数收窄，永远按收藏时间倒序；**无封面图**——`imageList` 不读是已记录的合规口径，卡片是文字卡；网格末尾说明收尾不补占位卡（树的计数不撒谎）。
- 头像一律画成本地名首字的圆点（`.rn-avatar-fallback`），**管理页不加载任何远端图片**。
- 入口：注入层 Toast「去整理」（worker 的 `OPEN_MANAGER` 改指 `manager/manager.html`）+ 侧边栏工具栏「管理页」按钮；管理页自带导出 JSON / Markdown / 导入。

**M5 插件内阅读器** —— `extension/reader/reader.html` + `src/reader/`，第 5 个构建入口：

- **合规边界是这一屏的设计前提**：COMPLIANCE §2.2 白名单「desc / imageList 一律不读」+ M6「不检索笔记正文」决定了红笺**不存笔记正文**。原型里「左图右文同真网页」的正文渲染做不了，落成**批注工作台**：本地事实（标题 / 归类 / 账号 / 收藏时间 / 标签页标题 signature）+ 批注与标签就地编辑（Ctrl+Enter 存）+「打开原页深读」由用户点击（扩展自己零请求），页面如实声明「红笺只记本地事实与批注，不存笔记正文」。
- ←→ 在收藏序列里翻页（按收藏时间倒序，`readerNeighbors` 给头尾边界），翻页只换 `?note=` 参数（`history.replaceState`）不重开页面；光标在输入框里时方向键归输入框。
- 入口：侧边栏选中笔记的「阅读」、管理页卡片「阅读」与详情面板、阅读器内「去管理页」互跳。

**M7 LRU 休眠** —— `src/shared/lru.ts`（纯函数）+ worker 事件驱动 + 底栏（管理页与侧边栏共用 `src/shared/LruBar.tsx`）：

- **判定**：`evaluateDiscard(tabs, settings)` —— 只数 `xiaohongshu.com` 标签页；数量不超上限一个不动；正在看 / 正在响 / 正在加载 / 已休眠 / 钉住的不碰；超出上限从「最久未看」（`lastAccessed`，Chrome 121 之前回退负 index）开始休眠，只休多出来的那些。
- **触发**：`chrome.tabs.onCreated / onRemoved / onActivated / onUpdated` 事件驱动 + 底栏手动按钮。**零定时器、零轮询**（worker 的静态断言还在守）；休眠是 Chrome 原生本地内存管理，平台侧收不到任何由我们发起的请求。
- **只休眠、绝不关闭**：`tabs.remove` 被 `test-runtime.mjs` 静态断言禁止（红线边界落在代码里）。
- **设置**：`rednote.lru.v1`（独立键，不进树数据），`validateLruSettings` 把上限夹在 3..50、默认 `{enabled: true, threshold: 15}`；底栏有「自动休眠 开/关」chip 与上限下拉（10/15/20/30），走 `MSG.LRU_SET` 落库。

**门禁变化**（`npm test` 17 → **19 步**）：

| 门禁 | 结果 |
|---|---|
| `tests/test-runtime.mjs` | 42 → **66/66**：新增 M3/M4/M5/M7 纯函数行为（账号卡事实 / 筛选 / 阅读器序列与边界 / LRU 判定与设置校验）+ worker 五入口产物标记、事件驱动、`tabs.remove` 禁止、LRU_SET 落库断言 |
| `tests/test-manager.cjs` | **新增 17/17**：file:// + chrome stub 真点管理页——三栏 / 树四层 / 账号卡事实 / 批注落库 / 搜索与标签筛选联动 / LRU 三件套 / 零对外请求 / 无扩展 API 优雅降级 |
| `tests/test-reader.cjs` | **新增 12/12**：直链打开 / signature 与翻页计数 / ←→ 真翻页与头尾边界 / 批注落库 / 原页地址 / 「不存笔记正文」声明 / 零请求 / 降级 |
| `tests/test-invariants.cjs` | 27 → **41/41**：五个构建产物 + 全部新 src/ 文件过红线（R2 定时器 / R3 签名 / R4 联网 / R6 文案） |
| 真机装载 19/19、真机闭环 30/30、manifest 8/8、侧边栏 7/7 | 不变，全绿 |

**踩过的坑（给下一轮）**：

1. **React 状态刷屏晚 stub 一拍**：test-manager 里 LRU 设置先断言 `window.__lruSettings`（stub 同步写）再读 DOM 会读到旧值 —— 门禁要等**用户可见的回显**（`data-lru-count` 文本），不能等内部变量。
2. **测试里的筛选残留**：点过树里的账号后账号筛选仍在生效，清掉搜索词后网格是该账号的 3 篇而不是全部 4 篇 —— 断言要跟着真实的联动逻辑走，这正是筛选「有用」的证据。
3. **`page.select` + React 受控组件**：必须等 change 引起的重渲染回显，不能假设 DOM 值即时生效。

**诚实边界**：阅读器是批注工作台而不是正文渲染（合规边界，见上）；管理页树的右键菜单（归档等）未做，重命名走行内 ✎；LRU 设置键 `rednote.lru.v1` 只在用户动底栏时写入。

### 7.17 2026-11-21 同日追加：注入层融入性整改（真机截图驱动）

用户在真实笔记页发截图：**「收进红笺」飘在页面中间很突兀，要求融入小红书页面**。根因 + 整改：

| 症状 | 根因 | 整改 |
|---|---|---|
| 「收进红笺」跑到左侧浮层中间 | `findAuthorLink` 全文档取**第一个**同 userId 链接 —— 推荐流/订阅浮层里也有链到同一主页的链接，文档顺序在详情栏前面 | 新增 `pickAuthorLinkForAnchor`：按「与笔记标题**竖向距离**为主 + **与标题同列**（硬约束）+ 与标题的最近公共祖先**最小**（打平才比）」给全部同作者链接打分，`pickAuthorAnchor` 是纯函数可单测；身份判据 L1 也换用它，头像取的是详情栏作者行里的真图 |
| 按钮样式是通用浮层件（灰描边白药丸带阴影） | 沿用了自己的令牌组合，和平台的视觉语言不搭 | 改成**平台「关注」按钮同款描边药丸**：白底 + 品牌红 `#FF2442` 描边与文字 + 全圆角 999px + 高 30px、无阴影；定位**贴在平台「关注」按钮左边**（`findFollowButtonNear` 在作者行 3 层祖先里找 文本=关注/已关注/互相关注 的按钮），没有「关注」就退回作者链接右侧 |
| FAB 大白药丸压在图片上 | 尺寸和存在感都过大 | 收成 **44px 圆形书签图标**（品牌红描边书签 SVG），悬停/聚焦才展开文字（width 44→148 过渡），已收藏转灰色对勾态；文案仍在 DOM 里（`已收进红笺`），门禁断言不受影响 |
| 收藏面板位置 | 随 FAB 尺寸变化重新对齐 | `.rn-capture` bottom 180→144，紧跟新 FAB |

**门禁强化**（这类「会不会被带偏」必须变成会失败的命令）：

- `tests/test-runtime.mjs` 66 → **72/72**：`pickAuthorAnchor` 四条单测（无标题回退文档顺序 / 远处浮层诱饵被排除 / 同高不同列被排除 / 竖向打平取更紧容器）+ 两条静态断言（index 真的在用打分锚点、行内按钮真的跟随「关注」按钮）。
- `tests/verify-live-flow.cjs` 30 → **32/32**：模拟页里埋**两个同作者诱饵链接**（远处浮层 + 同高不同列），断言行内入口的包围盒就在 `.byline` 旁边（竖向差 <80px、水平紧邻）；再断言计算样式 = 全圆角 + 贴身高度 + 实色描边。**以后谁把锚点改回「取第一个」，真机门禁立刻红。**

**合规不变**：全程只读 `getBoundingClientRect` 与 href，不往宿主页插任何节点、零请求零定时器；R6 文案、R2 断言照旧全绿。

**诚实边界**：定位是**打开时算一次的 fixed 坐标**，页面滚动时按钮不跟随（旧版同样如此，暂未处理）；账号主页的入口仍只有 FAB（真实主页的「关注」按钮区没做过真机探测，盲锚有风险，等有真实样本再做）；`关注` 文案匹配是小红书当前文案，平台改词的话只是退回「作者链接右侧」定位，不会报错。

### 7.18 2026-11-22：原型补充——账号主页的两个新入口（用户框选需求）

用户在真实账号主页截图上框了两块，要求原型补设计：① 顶栏「关注」按钮一排能**收进红笺 / 归纳主页**；② 笔记网格卡片上**直接收藏笔记**并做标签、标识、写笔记、归纳。本轮只动原型层（`inject.html` / `inject.js` / `app.css`），扩展接线是下一步。

**场景二 · 账号主页**（加进 `inject.html`，与笔记详情场景并列）：

| 入口 | 交互 |
|---|---|
| 顶栏「收进红笺」（排在模拟「关注」左边，同款描边药丸） | 开**账号归纳面板**：识别到的账号（默认采用 + 一步更正，与 D6 同契约）、归纳到「领域 / 方向」（账号是第三层，以后笔记自动落到号下面）、账号备注、账号标签；收完入口变「已收进红笺」。粉丝/获赞数字是宿主页模拟内容，红笺一个不抄（P1 口径） |
| 网格卡片心形旁的**书签角标**（用户圈的第二个位置，32px 可点下限） | 开**快捷收藏气泡**（320px，锚定角标、放不下贴视口底边往上收）：归纳（默认上次用）、**标识 = ☆ 星标**（「以后一定要回来」的记号）、写一句笔记、标签（含「待复刻」预设）；收完角标变实色对勾，再点只提示不重收 |
| 平台自己的按钮（关注 / 私信 / ···） | 原型里也有后果：toast 说明「这是小红书自己的按钮，红笺不碰它」——没有一个死控件 |

**顺带把场景一对齐到 §7.17 的融入设计**：行内「收进红笺」改成描边药丸 + 新增模拟「关注」按钮演示「贴在它左边」；FAB 从实心药丸重做成 44px 圆形书签图标（悬停展开文字，与扩展层 `sheet.ts` 同一套）。

**数据模型预告**：标识落地时 `SavedNote` 要加 `starred?: boolean`（侧边栏「最近」区把星标顶到最上面），账号归纳面板走现有 `capture()` 的 `kind: 'account'` 分支（已支持，只差接线）。

**门禁变化**：`test-screens.cjs` 36 → **46/46**（新增 10 条：账号面板开关/默认识别/归纳切换/收藏回执、气泡打开/默认与选项一致且不出视口/星标点亮/收藏回执与角标变实色/已收进再点只提示/**Esc 分层**——气泡优先于面板）。sloplint 这轮真抓了 14 处并逐条修掉：width/margin 过渡改 opacity、气泡描边与投影二选一、文案禁破折号、♡ 换 SVG 心形、中点分隔改竖线发丝线。`audit.cjs` 9/9、`test-identity.cjs` 21/21 不变全绿；`npm test` **19/19**（多屏交互 46/46）。

**诚实边界**：主页网格卡片角标目前是原型演示（第二张卡预置「已收进」态）；扩展层还没有主页网格注入逻辑（要等真实主页样本验证网格 DOM 锚点，同 §7.17 对详情栏做的事）；星标尚未进数据模型。

### 7.19 2026-11-22 同日追加：场景三 · 右键记笔记（用户点名参考稀土掘金）

用户确认场景一定稿（「这个可以」），并指了真机截图：别的扩展在 Chrome 右键菜单里挂了「记个笔记」。照这个思路补了场景三：**在小红书任何页面右键 → 菜单「红笺 · 记个笔记」→ 气泡里归纳 / 标识（星标）/ 标签 / 一句笔记一口气记完**；先划选文字再右键，划选的原文自动变成**引文**（可删改）。这条路径不依赖笔记详情页：首页、搜索页、别人的主页都能记，路径照选、作者未知记成「随手记」待归位。

**为什么合规**：右键是用户主动触发；引文是用户亲手划选的页面可见文本（R4 线内），不是正文抓取。

**原型实现**：`prototype/inject.html` 场景三 + 模拟 contextMenus 菜单 + `data-notebook-pop` 气泡；模拟宿主页上真监听 `contextmenu`（preventDefault 后弹我们自己的菜单），`window.getSelection()` 读真实划选。Esc 分层变为四层：右键菜单 → 记笔记气泡 → 卡片气泡 → 账号面板 → 笔记面板。

**门禁**：`test-screens.cjs` 46 → **53/53**（菜单弹出 / 划词引文预填 / 星标 / 回执 / 无划选整段隐藏 / Esc 优先级）；sloplint 顺手把引文框的品牌红竖条改成纯纸面（0 FAIL 0 WARN）；`npm test` **19/19**。

**扩展实现的两个前置（下一步做时要先办）**：① `contextMenus` 权限**先改 `test-manifest.cjs` 白名单再申请**（COMPLIANCE §3 的既有规矩）；② worker 收到菜单点击（`info.selectionText` Chrome 直接给划选文本）→ 消息 content script 在光标处开气泡；非笔记页的「随手记」要给 `SavedNote` 定一个「账号待补」的形状，等设计拍板。

---

## 8. 可直接复用的调研结论

**可以抄的同类插件**（Chrome Web Store 真实存在）：

| 插件 | CRX ID | 抄什么 |
|---|---|---|
| 小红书研究助手 | `nmigddbcnkbhnbofijhiojgggojebodc` | 主页/笔记字段抽取方案 |
| 小红书导出 | `gmcjgkplniddkknggkponnpgklagbkaj` | 笔记元数据字段清单（当 Note 数据模型） |
| 小红书笔记剪藏 | `dfkipdgjifnfihnnfaiclalbglgccoig` | 单页剪藏 + 本地落盘 |
| Kiwi Pin | GitHub `Yet-Another-AI-Project/kiwi-pin` | **唯一开源**，技术栈直接抄 |
| Bookmark Recall | `ipagflallalcldbonhafeffkcnndjlmj` | 一个收藏进多个分类的多对多模型 |

**树状 UI 参考**：Tree Style Tab、Sidebery、OneTab、Workona、Toby、GoPeek、Session Buddy（都是 Firefox/Chrome 生态的老牌）。

---

## 9. 给接手者的三句话

1. **别把定位改回「采集工具」** —— 那是合规风险的全部来源，也是这个工具能做成的唯一形态。
2. **别用官方 API 的说法** —— 那套接口不存在，用 DOM 解析。
3. **原型每改一次就跑 §7.4 的全套门禁** —— sloplint 的渲染层能抓出肉眼看不出的问题，`audit.cjs` 抓树的数字与折叠状态自相矛盾，交互脚本抓"控件存在但不生效"，`test-identity.cjs` 抓身份被写死、`test-probe.cjs` 抓输出卫生被改回去。


### 7.20 2026-11-22 同日追加 2：点卡片进来的笔记详情浮层

用户拍板「可以」，并要求把「点进去笔记详情的页面」也做进原型。场景二补齐这一环：**主页网格点卡片 → 详情浮层**（还原平台点开笔记的弹层形态：左封面右详情、作者行带「收进红笺 / 关注」、底部横排互动条），浮层里：

- 行内入口照融入设计贴在「关注」左边；互动条照旧让位；右上角 × 与点遮罩都能收；Esc 分层是五层（右键菜单 → 记笔记气泡 → 卡片气泡 → 收藏面板 → 详情浮层 → 账号面板）。
- 浮层里的「收进红笺」打开的就是同一个收藏面板，**标题与识别身份跟这条笔记切换**（晶石记事的卡片就显示晶石记事）；确认后的改写回执也跟随（「晶石记事 · 水晶寓意合集…」）。关掉浮层，面板还回场景一的那条。

**门禁**：`test-screens.cjs` 53 → **59/59**（浮层打开 / 作者行双入口 / 互动条 / 面板标题身份跟随 / Esc 两层 / 换卡跟随 / 遮罩关闭）。

**这轮抓到的结构性坑（值得记）**：把卡片从 button 改成 a 的脚本只改了开标签、漏了四个闭标签 `</button>` —— HTML 解析器把第一张卡之后的**整页内容都吞进了那个未闭合的 `<a>`**，表现为「所有单选点击失效、遮罩关不掉」，门禁一口气红了 7 条。用 preventDefault 猴子补丁抓到元凶是卡片的锚点处理器（radio 的 click 冒泡进了巨锚）。教训：**结构脚本改标签必须成对检查**；`audit-classes` 与 `audit.cjs` 都没设计成能抓「未闭合标签引发的祖先吞并」——这次靠行为门禁兜住了。

**诚实边界**：详情浮层的正文是模拟文本（红笺不存正文，浮层只是宿主页形态的还原）；浮层收藏走的还是主收藏面板（同一棵树、同一条归类链路），不是新的数据形状。


### 7.21 2026-11-22 同日追加 3：批准的原型全部接进扩展层

用户确认原型定稿后，把这一轮设计全部接线（原型的详情浮层在真实平台本就是 SPA 换路由，content script 的 MutationObserver 自动重判，无需新代码）：

| 能力 | 落地 |
|---|---|
| **标识（星标）全栈** | `SavedNote.starred?`；收藏面板与卡片角标气泡、右键气泡都可点亮；`toggleStar` / `starredNotes` 纯函数；侧边栏新增「星标 · 以后一定要回来」置顶区 + 树行 ★；管理页网格卡 ★ + 笔记详情标识切换；阅读器 meta 行星标切换 |
| **账号归纳补全** | `AccountNode.annotation` + `tags?`；`capture()` 的 account 分支落库（重复归纳同步更新全部挂载点）；content 收藏面板 profile 模式换「账号备注 / 账号标签」文案；管理页账号卡新增账号标签编辑（`setAccountTags`） |
| **右键记笔记** | **先改 `test-manifest.cjs` 白名单 + `verify-live-extension.cjs` 权限断言，再申请 `contextMenus`**（COMPLIANCE §3 流程）；worker `contextMenus.create`（`documentUrlPatterns` 只挂 xiaohongshu.com，contexts 含 selection）+ `onClicked` 把 `info.selectionText` 转发 content；content 监听 `MSG.CONTEXT_NOTE` 弹 `NotebookPop` 气泡：引文（可删改）→ 账号（未知记成「随手记」）→ 归纳（默认上次用）→ 星标 → 一句笔记 → 标签；`derivePageNoteId` 只用 pathname 派生稳定 id |
| **主页入口 + 网格角标** | profile 页 FAB 即账号归纳入口（原有链路 + 新字段）；网格卡片挂「笺」角标（挂 `/explore/` 卡片链接的右下角，已收进的不重复挂，上限 12 个），点开就是记笔记气泡，作者已知直接带入 |

**数据形状决策（随手记）**：非笔记页的记录 = 一条普通 `SavedNote`，账号名默认「随手记」（可改），id 用 `derivePageNoteId(pathname)` —— 不引入新数据形状，归位走现有的改名/换位置。引文并入 `annotation`（「引文：」前缀 + 自动带「引文」标签），搜索照常覆盖。

**门禁**：`test-runtime.mjs` 72 → **82/82**（星标收藏/开关/清单、账号备注标签落库、随手记 id 稳定性、worker 菜单静态约束、content 监听、manifest 权限）；`test-manifest.cjs` 白名单 +contextMenus；`verify-live-extension.cjs` 权限断言同步五项；**`npm test` 19/19**，真机装载 19/19、真机闭环 32/32 复验全绿。

**诚实边界**：主页网格角标的视觉锚点（挂在 `/explore/` 链接右下角）是功能性实现，**待真实主页样本校准**是否与平台卡片布局完全贴合；随手记账号节点挂在所选路径下，归位靠改名/换位置，没有单独的「随手记」聚合视图。

### 7.22 2026-11-22 同日追加 4：一键归纳打开中的页面（用户点名能力）

用户期望「一键把当前浏览器打开的小红书页面进行归纳，收纳进工作台，在里面筛选哪些账号、哪些笔记值得收藏批注」。实现与验证：

| 环节 | 落地 |
|---|---|
| 触发 | 侧边栏工具栏与工作台顶栏各一枚「归纳打开中的页面」（`MSG.SWEEP_TABS`） |
| 盘点 | worker `tabs.query({ url: xiaohongshu.com })` → 逐页 `tabs.sendMessage(MSG.SWEEP_PAGE)` 向 content script 要**手头已有的**快照（`lastIdentity` / 页面标题 / 地址）；休眠页与未注入页要不到 → 自动跳过 |
| 归纳 | `sweepCapture`（纯函数）：**只收还没收过的**——笔记已存在或账号已收过的直接跳过（不覆盖更正过的账号名与归类）；作者未知记成「随手记」；归进「收纳箱 / 打开中的页面」；新归纳的笔记照常改写标签页标题 |
| 筛选 | 归纳完 Toast 给数字，深链 `manager/manager.html?domain=<收纳箱 id>` 自动筛到收纳箱；工作台既有筛选（领域/方向/账号/有批注/标签）直接可用，逐条批注、星标、换位置、移除 |

**合规复核**：零新请求（不访问任何未打开的 URL）、一次按钮触发（无轮询无定时器）、休眠跳过；「宿主页请求由 CDP 本地满足」断言扩成两页均本地构造，真机闭环 32 → **37/37**（第二页注入、标题改写、收纳箱落库、更正保留）。

**门禁**：`test-runtime.mjs` 82 → **90/90**（归纳进收纳箱 / retitles / 重复归纳全跳过 / 更正保留 / 随手记回退 / hasAccount / worker 与 content 静态约束）。**`npm test` 19/19**。

**诚实边界**：归纳进收纳箱的条目是「页面级事实」（标题 / 作者 / 地址），不含正文（红线不变）；休眠的标签页要不到快照，唤醒后再归纳一次即可。

### 7.23 2026-11-22 同日追加 5：归纳改为收纳箱草稿态（用户设计修正）

用户指出 OneTab 式「直接全收进列表」不够：**归纳进来的应该是草稿态**，有一个地方浏览，逐条决定「收进红笺（批注 + 分类）」还是「去掉」。重构：

| 之前 | 现在 |
|---|---|
| 一键归纳把快照直接 capture 进树（「收纳箱 / 打开中的页面」路径） | 快照进**独立的收纳箱存储**（`rednote.inbox.v1`，`shared/inbox.ts`），**不进树、不进网格、不影响计数**——树保持「只放用户明确收藏过的」 |
| 去筛选靠既有网格筛选 | 工作台顶栏新增 **[工作台 | 收纳箱（N）]** 视图切换（`?inbox=1` 深链），草稿卡浏览 + 逐条处置 |
| — | 草稿卡：标题 / 作者（未知记「随手记」待定）/ 入箱时间；**收进红笺**展开小表单（归类默认上次用 + 批注 + 标签 + 星标）→ `capture()` 落树出箱；**去掉** → 出箱并记 `dismissed`，**下次归纳不再出现** |

**纯函数层**：`sweepIntoInbox`（去重：已在箱 / 已去掉 / 已收藏的笔记 / 已收过的账号 全部跳过）、`inboxAccept` / `inboxDismiss` / `validateInbox` / `inboxItemPayload`（作者未知 → 随手记；主页草稿 → 账号归纳）。worker 的 SWEEP_TABS 改为写收纳箱 + 广播 `MSG.INBOX_CHANGED`；面板经 storage.onChanged 被动更新。

**这轮抓到的真 bug（值得记）**：content 的 SWEEP_PAGE 应答发的是 `noteId`，worker 过滤的是 `snap.id` —— 字段名不一致导致**所有笔记页快照被外层过滤吞掉**（真机探针 reply `added:0, skipped:2` 才暴露）。统一为 `id`。教训：**跨进程消息的字段名没有类型约束护着，靠行为门禁抓**——探针直接从 worker 上下文逐 tab 发消息，一轮定位。

**门禁**：`test-runtime.mjs` 82 → **90/90**（进箱 / 三类跳过 / accept+dismiss / validateInbox / payload 转换 / worker 与 content 静态约束）；`test-manager.cjs` 17 → **21/21**（草稿卡视图 / 收进红笺落树出箱 / 去掉后 dismissed 防复扫 / 空箱文案）；真机闭环 37/37 改为断言「**草稿不进树**——已收藏的第一页更正保留、无收纳箱领域」+ 草稿不改写标签页标题。**`npm test` 19/19**。

**诚实边界**：收纳箱暂无「全部去掉」与单条预览原页的入口（原页地址在草稿卡数据里，后续可加）；去掉即 dismissed，没有撤销（防复扫是主语义）。

### 7.24 2026-11-22 同日追加 6：v0.2.0 + 扩展图标 + 领域建议

| 项 | 落地 |
|---|---|
| **版本 0.2.0** | manifest 从 0.0.1 提到 0.2.0（核心闭环 + 全部增强里程碑的量级）；`test-sidepanel/manager/reader` 的 getManifest 桩改为**从 manifest 动态读版本**（经 evaluateOnNewDocument 参数传入——闭包不序列化，旧写法会让页面里版本 undefined） |
| **扩展图标** | 按 `ai-app-icon-prompting` 方法论：寓意 =「把一张张页面收进红笺」（后笺半透明 = 已收进的一叠）；范式 A（品牌红 #FF2442 底 + 白色笺条 glyph 占 ~58%，双色）；`extension/icons/icon.svg`（源）+ `icon-small.svg`（16/32 简化变体——后笺在 16px 糊成噪点，按验收规则删除）；`scripts/gen-icons.cjs` 用 puppeteer 渲染出 16/32/48/128 PNG（矢量缩放，可复现）；manifest `icons` + `action.default_icon` 接线；`test-manifest.cjs` 新增 icons 文件存在与尺寸标准断言 |
| **领域建议（初步归纳）** | `shared/inbox.ts` 新增 `suggestDomain`（本地关键词规则表，非 AI、可改表）：水晶/手串/叠戴…→ 串珠领域，基金/定投…→ 金融投资 等；`sweepIntoInbox` 给草稿挂 `suggest`；收纳箱草稿卡显示「建议归入：X」徽标，收进红笺的归类下拉**预选建议领域**（树里没有就给「X / 待整理（建议新建）」选项，capture 的 ensurePath 自动建层级） |

**门禁**：`test-runtime.mjs` 90 → **95/95**（suggestDomain 规则 + 草稿带建议）；`test-manifest.cjs` 8/8（+icons 断言）；`npm test` **19/19**。

**给用户的操作路径（整理当前打开的标签）**：助手无法直连用户正在用的 Chrome（未开调试端口）——重新加载扩展（新版本号 0.2.0 + 图标可见）后，**点侧边栏「归纳打开中的页面」**，打开中的页签即进收纳箱并带领域建议，在工作台逐条确认收藏即可按领域落树。

### 7.25 2026-11-22 同日追加 7：右键失效根因修复（孤儿 content script 自愈）+ 右键归纳入口 + v0.2.1

用户真机反馈：重新加载扩展后，**右键「红笺 · 记个笔记」点了没反应**，控制台出现 `chrome-extension://invalid/` 报错。根因：**重新加载扩展后，已打开的标签页里还跑着旧注入实例（孤儿）——runtime 已失效，收不到新消息**；菜单项来自 worker（正常），消息发到孤儿页签却无人应答，静默失败。刷新一次小红书页签也能解决，但产品应当自愈：

| 修复 | 落地 |
|---|---|
| worker 自愈 | `ensureContentScript(tabId)`：先探活（SWEEP_PAGE 应答），应答不到就 `chrome.scripting.executeScript` **重新注入 content script**（host_permissions 只有小红书，零请求合规不变）；SWEEP_TABS 与右键记笔记共用 |
| 双面板防护 | content 启动时先清掉孤儿残留的 `#rednote-root` 宿主再挂新的（避免自愈后出现两套浮层） |
| 右键归纳入口 | 菜单新增「红笺 · 归纳打开中的页面」（用户点名要的入口）：任何小红书页面右键 → 一键归纳全部打开页签进收纳箱 → 有新增时自动打开工作台收纳箱视图 |
| 版本 0.2.1 | 便于用户确认修复已加载 |

**门禁**：`test-runtime.mjs` 95 → **98/98**（自愈重新注入 / 右键归纳入口 / 孤儿宿主清理三条静态断言）；**`npm test` 19/19**，真机装载 19/19、真机闭环 37/37 复验全绿。

**给用户的操作**：`chrome://extensions` 刷新红笺（0.2.1）→ **小红书页签刷新一次**（清掉最后一批孤儿）→ 之后右键「记个笔记」「归纳打开中的页面」即插即用；「归纳打开中的页面」也常驻侧边栏与工作台顶栏。

### 7.26 2026-11-22 同日追加 8：归纳零跳过（标签页级草稿兜底）+ 右键「收纳此页」+ v0.2.2

用户真机反馈：点「归纳打开中的页面」→「已把 0 个放进收纳箱，跳过 32 个」。根因：用户当时运行的是 0.2.0（自愈未上线），32 个页签全是孤儿实例 → 快照全部要不到 → 全跳过。0.2.1 的自愈能救回活页签，但**休眠页 / 注入失败仍会漏**。本轮把兜底做死：

| 改动 | 落地 |
|---|---|
| **归纳零跳过** | `runSweep` 逐页签：富快照要不到（休眠 / 孤儿注入失败 / 应答超时）就用 `tabDraftFromUrl` 打**标签页级草稿**（标题 + 地址，剥查询串，`derivePageNoteId` 稳定 id）——**打开中的页面永远不会被静默跳过** |
| **类型扩展** | `InboxItem.kind` 增加 `'page'`（非笔记/主页的小红书页，如首页/搜索页）；accept 时按随手记落成普通笔记 |
| **href 二重去重** | id 之外增加 href 去重（含「树里同地址已收藏」），快照路径与标签页路径不会产生重复草稿 |
| **右键「红笺 · 收纳此页」** | OneTab 式直达：任意小红书页面右键 → 当前页直接进收纳箱草稿（富快照优先、标签页级兜底），零弹窗 |
| **工具栏角标** | 收纳箱数量实时显示在扩展图标角标上（`storage.onChanged` 被动驱动，无轮询），红底白字 |
| **v0.2.2** | 便于确认本轮加载 |

**门禁**：`test-runtime.mjs` 98 → **105/105**（三类草稿进箱 / href 去重 / 标签页级草稿剥查询串与类型判定 / 右键收纳此页静态断言）；**`npm test` 19/19**。

**诚实边界**：标签页级草稿没有作者身份（快照要不到就没有）——确认收藏时账号为「随手记」，用户可在表单里改成真实账号；休眠页唤醒后再次归纳，会被富快照路径补全（href/id 去重保证不重复）。

### 7.27 2026-11-22 同日追加 9：收纳箱可视化 + 侧边栏入口 + 主页草稿自动补作者 + v0.2.3

用户要求收纳箱「可视化」——展示所收纳内容的预览与头像。约束：工作台**零远端图片**（test-manager 的零请求断言 + 合规口径），头像/预览全部用本地排版实现：

| 升级 | 落地 |
|---|---|
| **头像圆点** | 草稿卡左侧 40px 首字圆点（作者昵称首字 / 标题首字），零网络 |
| **类型徽标** | 笔记（品牌软底）/ 主页（纸面灰）/ 页面（描边）三色区分 |
| **主页草稿自动补作者** | 主页标题通常就是昵称——`authorFromTitle` 剥掉「 - 小红书」后缀自动补 authorName，告别「作者未知」 |
| **侧边栏收纳箱入口** | 工具栏新增「收纳箱（N）」chip（`readInbox` + storage.onChanged 被动更新），一键直达工作台收纳箱视图 |
| **v0.2.3** | 便于确认加载 |

**门禁**：`npm test` **19/19**（管理页 21/21 含徽标断言，全绿复验）。

**诚实边界**：头像用首字圆点而非平台真图（加载远端头像 = 向平台 CDN 发请求，突破工作台零请求口径——若将来用户明确要真图，可评估「仅在页面已缓存时启用」的方案，需先改 test-manager 的零请求断言与 COMPLIANCE 复核）。

### 7.28 2026-11-22 同日追加 10：全屏入口强化 + v0.2.4

用户反馈侧边栏「没办法进入全屏展开」。排查：**链路本身是通的**（真机调试确认「管理页」点击后全屏工作台标签页正常打开并渲染），问题在入口不明显——按钮叫「管理页」，新标签页也可能被侧边栏抢了注意力。强化：

- 工具栏按钮改名「**全屏工作台**」（两处：侧边栏 + 原位），语义直给；worker 打开标签页后 `chrome.windows.update` **聚焦所在窗口**（防新标签页被压在后面）
- 侧边栏空态新增大按钮「**全屏打开工作台**」（data-fullscreen-open）——空着的时候一眼可见的去处
- v0.2.4

**验证**：真机调试确认点击链路通（tabs 含 manager/manager.html 且渲染正常）；**`npm test` 19/19**。

### 7.29 2026-11-22 同日追加 11：收纳箱多选操作 + 卡片对齐修复 + 领域建议扩充 + v0.3.0

用户反馈卡片文字对齐问题，并要求多选操作（OneTab 式一次处理多条）。注意 R6：UI 文案不出现「批量」，用「多选」：

| 改动 | 落地 |
|---|---|
| **卡片对齐修复** | meta / 建议徽标挪进标题列（头像右侧），左缘全线对齐；勾选框进 head 行 |
| **多选操作** | 草稿卡勾选框 → 多选条（`data-bulk-bar`：已选 N 条 + 归类位置 + **一起收进红笺** / **一并去掉** / 取消选择）；`inboxAcceptMany` / `inboxDismissMany` 纯函数；一次 apply 落库（多选内混合类型按各自 kind 转换，同一目标路径） |
| **领域建议扩充** | 关键词表按用户真实页签扩充：银/银饰/项链/首饰/手镯/戒指/欧泊/手作/摆摊/表带/巴洛克 + 英文 crystal/jewelry/jewellery/handmade/huapu → 串珠领域 |
| **v0.3.0** | 多选为正式功能 |

**门禁**：`test-runtime.mjs` 105 → **108/108**（多选纯函数 / 串珠关键词扩充）；`test-manager.cjs` 21 → **24/24**（多选条出现 / 一起收进红笺落同一领域 / 一并去掉防复扫）。**`npm test` 19/19**。


### 7.30 2026-11-22 同日追加 12：收纳箱居中 + 按建议归档 + 建议引擎二级规则 + v0.3.1

用户两轮反馈：① 卡片文字居中；② 「AI 分析一下，把收纳箱内容整理到工作台」。落地：

| 改动 | 落地 |
|---|---|
| **卡片居中** | 收纳箱卡片 `text-align: center` + 头像圆点居中 + 类型徽标/勾选框绝对定位在左上/右上角（用户拍板居中，不再只调左缘） |
| **按建议归档** | 收纳箱头新增按钮：`autoOrganizeBySuggestion` 纯函数把**有领域建议的草稿**自动落进「建议领域 / 待整理」（capture 逐条，账号未知记随手记），出箱记 dismissed；无建议的留箱手动处置；归档完自动切到工作台看树 |
| **建议引擎二级化** | `DOMAIN_RULES` 从「领域+词表」升级为「领域/方向/词表」三级：串珠领域下分 水晶/珍珠/银饰/手作/做手链的/待整理 六个方向；词表按用户 22 条真实页签调校（水晶/十二星座/欧泊/crystal→水晶；珍珠/巴洛克/白丝绒→珍珠；银/银班/项链/首饰/手镯/戒指/jewelry→银饰；手作/摆摊/表带/手工/原创/handmade→手作；手链/叠戴/配绳/huapu/花扑/花朴→做手链的） |
| **主页草稿自动补昵称** | `authorFromTitle`：主页标题剥「主页 · 」前缀与「 - 小红书」后缀 → 昵称自动补进 authorName，告别「作者未知」 |
| **标题清洗** | `cleanPageTitle`：剥前缀/尾巴后在显示层也应用（旧数据即时变干净） |

**坑与修**：① mojibake 检测按行密度判乱码——银/链/镯/锁等字全在可疑区间，词表一行塞太多金属字触发误报 → 规则词表改多行格式（每行 ≤2 词），数据与语义不变，audit 9/9 恢复；② CSS 层叠：`.rn-avatar-fallback` 基础规则（28px）在文件后部覆盖了前部的 `--inbox` 44px 规则（同特异性后者胜）→ 合并成一条放基础规则之后；③ 两个测试桩的 `manifestVersion` 闭包不序列化 → 改 evaluateOnNewDocument 参数传入。

**门禁**：`test-runtime.mjs` 108 → **111/111**（二级规则四方向命中/无命中/草稿带完整路径/主页自动补昵称）；`test-manager.cjs` 24 → **24/24**（profileCard 断言改查类型徽标）；**`npm test` 19/19**。

**用户 22 条的分类数据（建议引擎输出，按建议归档即得）**：串珠领域 17 条——水晶方向（山还是山-hyland水晶、明日·十二星座幸运水晶、小梨家 意已水晶、L's crystal、欧泊-小红书搜索）、珍珠方向（White velvet 白丝绒）、银饰方向（借月的小银班、Harvesting Jewelry小禾、Alano 原创首饰）、手作方向（我爱笑哈哈、长沙海信广场摆摊中、谁能看得出这是iWatch表带啊）、做手链的方向（花朴HUAPU）、待整理方向（铁糖学姐、仰春涧、Echo、星垂star fall、树与微风的树）；无建议留箱 5 条（首页、两条搜索页、树与微风-搜索）——搜索/首页属「页面」类草稿，本就不建议归档。

### 7.31 2026-11-23 收纳箱版式彻底重做（定高卡 + 浮层表单）+ 整箱一键进工作台 + v0.3.2

用户第三次提同一个问题：「收纳箱的 UI 问题还是没有修复」——截图里第一张卡就地展开表单，同一行的其它卡被拉高、中间一大片空白，卡片像是漂在空处；标题和元信息还重复了作者名。另加一条需求：把收纳箱里的数据/账号一键整理到工作台。

**根因（这次挖到底）**：

1. 处置表单原来渲染在网格卡片**内部**。`.rn-grid` 默认 `align-items: stretch`，卡片一被撑高，整行跟着变高，同排其它卡就被拉成长条 → 视觉上「漂在空白里」。光靠 text-align 居中治不了。
2. 收纳箱的宽栅格规则（`minmax(268px,1fr)`）写在 `.rn-grid` 基础规则**之前**，同特异性后者胜出 → 卡片实际只有 218px（190px 栅格）。这正是「怎么改都别扭」的第二层原因。

**修法**：

| 改动 | 落地 |
|---|---|
| **卡片定高** | `.rn-grid--inbox` 加 `align-items:start`；`.rn-card--inbox` 固定 `min-height:212px`，头像 / 标题 / 元信息 / 建议竖排居中，按钮用 `margin-top:auto` 压底；徽标与勾选框绝对定位钉在左上/右上角 |
| **表单出网格** | 处置表单搬进居中浮层 `.rn-modal`（`data-inbox-form`、`.rn-modal__close`、`data-inbox-accept`），点遮罩或 ✕ 关闭。网格行高从此与表单无关 |
| **层叠顺序** | 收纳箱样式块整体移到 `.rn-grid` 基础规则**之后**，栅格真正生效到 268px（1440 宽实测 334px / 每行 4 张 / 18 张等高 242px） |
| **标题不再重复** | `metaBits` 里 `author && author !== title` 才追加作者；作者未知时写「作者未知（先记成随手记）」 |
| **整箱一键进工作台** | 头栏「全部整理到工作台」：`autoOrganizeBySuggestion(inbox, board)` 遍历**整箱**——有建议按建议落库（`suggestionLabel` 把旧的单领域建议补成「领域 / 待整理」）；没有建议的落到树里最重领域（`dominantDomain` → `fallbackLabel`）；树上已存在的只做出箱不重复挂。回执写明「已整理 N 条 / 其中 M 条没有领域建议先放在 X / K 条树上已有」，完成后自动切工作台 |

**验证**：

- 几何探针：18 张卡全部 242px、每行 4 张、宽 334px；打开浮层后卡片高度与首行 top 完全不变（`[242,242,242,242]`）。
- 截图复检 `.workbuddy/ux/ux-manager-inbox.png`（22 张等高卡）、`ux-inbox-form.png`（居中浮层，背景网格未被撑开）。
- `test-manager.cjs` 24 → **26/26**：新增「处置表单是浮层，卡片不被撑高、宽栅格生效、标题不重复」（断言 `width >= 250` 防栅格再被压回）、「一键整理：整箱搬进工作台」。
- `test-runtime.mjs` 111 → **114/114**：`suggestionLabel` / `fallbackLabel` / 整箱整理的 organized·unsorted·already 计数与落点。
- `npm test` **19/19**。

**版本**：v0.3.2。

### 7.32 2026-11-23 管理页按原型重做（三栏视觉 + 点击跳转）+ 一键整理不再长出空账号 + v0.3.3

用户看图直接否掉：「效果很差，和原型脱离了，没有原型设计预览效果和点击跳转效果」。截图里三件事一起暴露：管理页只剩一片平铺卡片，原型的导航卡/导轨/色带/账号行/大标题/分段控制全没了；点哪儿都不走；一键整理后树上冒出十几行「随手记 0 篇」，右栏只留一句「没有符合筛选的笔记」。

**一、管理页照 `prototype/manager.html` 复原（视觉）**

| 原型部件 | 落到 `src/manager/App.tsx` + `src/styles/sheet.ts` |
|---|---|
| 左栏导航卡 + 领域/方向夹层导轨 | `.rn-nav-card`（标题 + 统计 + 搜索）、`.rn-tree` 的 `border-left` 公开导轨（`rail`）、方向行缩进与 `data-depth` |
| 领域色头带 | `.rn-domain-band`（领域名 + 计数 + 色块，色相由领域名派生） |
| 账号行：头像 + 名称 + 本地事实 + 最近收藏 | `.rn-account-card`（`accountFacts`：收进红笺 / 我写过的批注 / 上次整理）+ `.rn-recents` 最近收藏清单 |
| 右栏大标题 + 分段控制 | `.rn-notes__title` 大标题跟随选中范围（`串珠领域 / 做手链的`）、`.rn-seg` 三分段「这个账号 / 我标注过的 / 全部收藏」（`aria-pressed`、计数徽标） |
| 3:4 封面卡网格 | `.rn-notecard`：封面 `aspect-ratio: 3/4`、按标题派生色相、`.rn-notecard__title` 两行截断、`.rn-notecard__meta` |
| 标签筛选行 | `.rn-tagrow` + `#tag` 药丸 + 「清除筛选」（`allTags` 派生） |

CSS 层叠按 §7.31 的教训处理：收纳箱/网格的覆盖规则一律写在 `.rn-grid` 基础规则之后，避免 190px 又压回 268px。

**二、点击跳转（交互）** —— 之前只有「看起来像」：

- 树节点钻取：点领域 / 方向 / 账号 → 右栏切到该范围（标题跟随、计数跟随、`scope` 落到 store）；点笔记行 → 笔记详情。
- 卡片双出口：「阅读」→ `chrome-extension://…/reader/reader.html?note=<id>`；「原页」→ 用户收藏时记下的原地址。两个按钮 `stopPropagation`，不污染表层选中。
- 分段过滤：`我标注过的` 只留有批注的项（探针实测 10 → 2）。
- 标签筛选：点 `#蓝色` 收窄到带该标签的笔记，`清除筛选` 复位。
- `openExtensionPage()` 需要 `chrome.tabs && chrome.runtime.getURL` —— 测试 stub 里缺 `getURL` 会让它静默吞异常，是这次「点了没反应」在门禁侧的一个假绿来源，已补。

**三、一键整理不再长出空账号**

根因：`inboxItemPayload` 给每条「作者未知」的草稿都 `derivedId('account', 标题)`，于是一批普通页面变成十几行各不相同的「随手记 0 篇」；`dominantDomain` 还会选中 `未分类` 兜底域，把草稿倒进空领域。

修法（`src/shared/inbox.ts`）：

- 作者未知 → 账号名统一取「随手记」，id 由名字派生 → **全批草稿共用同一个节点**；
- 主页草稿保留自己的 id，落成同名账号节点（`kind: 'account'`，不带 noteId）；
- `dominantDomain` 跳过 `未分类`，草稿落到用户真实最重的领域；
- 树上已存在的账号只做出箱、不重复挂（`already` 计数与回执一致）。

**验证**

- 几何探针（1440×900）：三栏 `tree 415 / account 336 / notes 593`；卡片 3 列 × 187px、封面 249px；分段切到「我标注过的」剩 2 张；opened `reader.html?note=n4`；页面错误 `[]`。
- 原型对照探针（1280×900）：`panel 535`、`domainBand 527×52`、`treeList borderLeft 1px`、`notecard 213×375`、`cover 213×285` —— 与 `prototype/manager.html` 截图并排一致。
- `tests/test-manager.cjs` 26 → **30/30**：新增「卡片阅读/原页双出口 + 不污染表层选中」「树节点钻取：方向 → 概览 + 标题跟随」「树里的笔记行 → 笔记详情（带在阅读器打开）」「分段我标注过的只留 2 篇」。
- `tests/test-runtime.mjs` **114/114**（作者未知草稿共用随手记节点、主页落同名账号、`dominantDomain` 跳过未分类）。
- `npm test` **19/19**（含真机闭环 37/37、设计体检 30 张截图）。

**版本**：v0.3.3。

### 7.33 2026-11-23 按原型全恢复：封面图 + 正文进本地，插件内看得到实际画面 + v0.4.0

用户第三次否掉：「我们最开始原型设计，是能点进小红书主页、详情的，而且是有实际画面的」。截图里两件事：点进笔记只有标题没有图和正文；树上还挂着十几行「随手记 0 篇」。

**一、先承认取舍，再改口径（只有用户能改的那条）**

「正文不落本地、零图片请求」是前几轮自己立下的合规姿态。要看实际画面就必须破它，所以没有自己推翻，而是把三个方案摆给用户选（①按原型全恢复 ②只恢复封面 ③本机截屏当封面 ④零落库点开即原页），用户选了 **①按原型全恢复**。据此改 `COMPLIANCE.md` 新增 §2.3：

- 之前：正文只在原页看，本地只存标题/批注/标签，扩展不发任何图片请求。
- 现在：封面图与正文随收藏落到 `chrome.storage.local`，在插件内渲染；**唯一新增的外部请求**是浏览器打开封面 `<img>` 时去图床取图（真机闭环里显式白名单了这一条并打印为 INFO）。
- 仍然禁止、没有松动：`xsecToken`、他人列表/粉丝/点赞、登录态、任何 `fetch`/`XHR` 调平台接口、任何定时请求。导出仍然不带正文。
- 写明「这条只有用户能改回去」。

**二、采集：实际画面从页面已渲染的内容里读（不新增接口调用）**

| 位置 | 改动 |
|---|---|
| `src/content/dom.ts` | 新增 `noteCover()`（最大竖图，跳过 data:/blob:，≥40×40）、`noteBody()`（最长叶子文本块 ≥30 字、≠标题、≤4000 字）、`notePostedAt()`（`发布/编辑于/N 天前/20xx-xx`）、`profileFacts()`（小红书号 / IP 属地 / 简介 + `cleanHref()`） |
| `src/content/index.tsx` | 媒体在骨架渲染**之后**才取（避免和高亮重排打架）；笔记页取 cover/body/postedAt，主页取 profileFacts；`SWEEP_PAGE` 应答带 cover（笔记取封面、主页取头像） |
| `src/shared/page-fields.ts` | MAIN world 白名单读取补 `imageList[0].url \|\| urlDefault`（只收 http/https，`//` 补成 https）与 `desc` |
| `src/background/index.ts` | 归纳快照把 cover/body 一起带进草稿 |
| `src/shared/board.ts` | `capture()` 落 `cover`/`body`/`postedAt`，空值不写；`cleanProfile()` 只留页面真写着的字段；新增 `setAccountProfile()`（同名账号的多个挂载点一起改） |
| `src/shared/inbox.ts` | `InboxItem.cover` 贯通收纳箱卡片 |

**三、插件内「看得到」：阅读器与账号主页**

- `src/reader/App.tsx` 整个按 `prototype/reader.html` 重写：左栏 380px 大封面 + 标题 + 作者行（点作者名 → `reader.html?account=<id>`）+ 发布时间 + 正文 + 标签 + 面包屑 + 上/下一篇；右栏固定卡放批注、标签、签名、两个出口。
- 新增账号主页：模糊 banner + 88px 大头像 + 小红书号 / IP 属地 / 简介 + 本地事实三格 + 笔记封面网格（点卡片进阅读器）。
- `src/reader/store.ts` 加 `openAccount()`（`history.replaceState` 到 `?account=`）。
- 旧数据缺正文时不假装：显示「这条收藏的时候页面上还没画出正文……打开原页深读」。

**四、管理页全部换成真实画面**

`AvatarDot` 改成 `<img class="rn-avatar">` 带 fallback；树行缩略图、最近收藏缩略图、网格封面、收纳箱卡片封面、笔记详情大图全部用真图；账号卡显示主页资料与「在插件内打开主页」。

**五、顺手清掉老数据的尾巴**

用户截图里那十几行「随手记 0 篇」是老版本一键整理留下的（每条无作者草稿各建一个账号，§7.32 已修住新增，旧数据还在）。新增：

- `board.emptyAccounts(board)` —— 只数：没有笔记、也没有批注/标签/主页资料的账号；
- `board.pruneEmptyAccounts(board)` —— 只摘这些账号，**领域与方向骨架一个不动**；
- 管理页工具条出现「清理 N 个空账号」按钮，**用户按了才写盘**；如果当前选中的正是被摘掉的账号，右栏退回未选中态。

**验证**

- `npm test` **19/19**：管理页行为 33 → **35/35**（空账号只数不改树、清理只摘空账号且骨架/笔记原样）、阅读器 **16/16**（封面/正文/发布时间/账号主页，封面用真实 PNG 而不是手搓 data URI）、运行链路 114 → **120/120**（空账号四条 + 清理两条）、真机闭环 **38/38**（媒体落库 + 封面请求显式白名单）、源码红线 **42/42**。
- 几何探针（1440×940，用 `prototype/assets/img` 种子）：阅读器封面 `382×509`、正文 112 字、`imgs 2`；账号主页 `3` 张笔记卡、头像 `88×88`；管理页网格 `5` 张卡、封面 `189×251`、`imgs 21` —— 与原型并排一致。探针跑完即删。
- 截图：`.workbuddy/ux/v04-reader-note.png`、`v04-reader-account.png`、`v04-manager.png`。

**版本**：v0.4.0（`extension/manifest.json`）。

### 7.34 2026-11-23 归纳整批页面时也要「实际画面」+ 清空本机数据 + v0.4.1

用户把手上真实的 32 个小红书页签交给红笺归纳，发现两件事：①归纳出来的笔记只有标题，点进去没有封面也没有正文（§7.33 的画面只做了「逐条收藏」那条路）；②旧数据已经乱了，希望先整体清掉再重新归纳。

**一、归纳路径补齐画面**

`SWEEP_PAGE` 的应答原来只带 `cover`，正文 / 发布时间 / 主页资料都没有过桥。现在：

| 位置 | 改动 |
|---|---|
| `src/shared/messages.ts` | `SweepPageSnapshot` 增加 `body` / `postedAt` / `profile` |
| `src/content/index.tsx` | 笔记页应答带 `noteBody()` + `notePostedAt()`；主页应答带 `profileFacts()` |
| `src/background/index.ts` | 右键收纳与 `runSweep` 两处快照透传这三个字段 |
| `src/shared/inbox.ts` | `InboxItem` 增加 `body/postedAt/profile`；`sweepIntoInbox` 收下；`inboxItemPayload` 笔记带正文、主页带资料 |
| `src/shared/board.ts` | 账号分支 `capture()` 里再并一次 `setAccountProfile`（多条草稿合并时不丢资料） |

**二、整箱整理的顺序**

`autoOrganizeBySuggestion` 改成：**主页草稿先落账号节点** → 有建议的笔记 → 无建议的笔记。否则同一批里先落笔记会先建一个「随手记」，主页再并进来就成了第二个节点。

**三、清空本机数据（用户按一下才发生）**

管理页工具条新增 `data-reset-all`「清空全部数据」：

- 先 `window.confirm` 说明会删什么（树 / 批注 / 标签 / 收纳箱 / 「去掉过」记录），并建议先导出 JSON；
- 树与收纳箱**一起**清 —— 只清树的话草稿里记着的 `dismissed` 会让同一批页面再也归纳不回来；
- 清完把选中、搜索、筛选复位，并写回执引导去点「归纳打开中的页面」。

**四、顺手修一个去重漏洞**

标签页级兜底草稿以前一律用 `pg-<hash>` 当 id，而快照成功时用的是页面自己的 24 位 id。同一个笔记页两种路径各派生一个 id，下次归纳会漏进第二条。现在 `tabDraftFromUrl` 优先用路径里的真实 id（`/explore/<id>`、`/user/profile/<id>`），只有未知页面才回落到 `pg-`。

**验证**

- `tests/test-runtime.mjs` 120 → **125/125**：草稿带正文/发布时间/主页资料、草稿→payload 落库、主页先建账号、兜底 id 与快照 id 一致（同一个已收藏笔记不会再进箱）。
- `tests/test-manager.cjs` 35 → **36/36**：清空全部数据先问一次、清完树与网格都空、计数归零。
- `npm test` **19/19**。

**版本**：v0.4.1。

---

## 2026-11-23 · v0.4.1 真机归纳结果（这次真的把页签收进来了）

在用户 Chrome（Profile 3）上重载扩展、清空旧数据后，用扩展自己的「归纳打开中的页面」跑了一遍：

| 项 | 数 |
|---|---|
| 看到的小红书页签 | 32 |
| 可唤回快照的笔记 / 主页页签 | 21 |
| 一次整理进工作台的草稿 | 19 |
| 其中落成真实账号节点 | 16 |
| 其中落成笔记 | 3 |
| 无建议、落进 `未分类 / 待整理` 的账号 | 9 |

整理后树上：`串珠领域`（水晶 3 / 做手链的 1 / 珍珠 1 / 银饰 2 / 手作 1）= 16 个账号节点，每个都带主页资料（小红书号 · IP 属地 · 简介）；`未分类 / 待整理` 9 个账号 + 「随手记」1 个。

**顺手修掉的一个真缺陷**：`capture()` 里账号只按 id 去重、不跨方向合并，结果「随手记」（`account-1liobv1`）同时在 `串珠领域 / 手作` 和 `未分类 / 待整理` 各挂一份、各自列着同一批笔记。已把两处合成一处（保留 `未分类 / 待整理` 那份，三条笔记一起归位），并清掉因此变空的方向。

**如实说明**：三条笔记的作者昵称在快照时取不到（那些页签被 Chrome 休眠过，content script 的 `lastIdentity` 没机会解析），按原型约定记成「随手记」占位，在管理页改名 / 换位置即可归位。这不是新缺陷，是原型里写明的降级路径。

---

### 7.35 2026-11-23 账号名与头像归位（用户框选三项缺陷）+ v0.4.2

用户拿管理页截图圈了三处：①账号详情标题下显示的是 `yyuji0508` 这种**小红书号**而不是账号昵称；②头像全是字母占位（Y / s / 图 / L），**没取到真图**；③「收藏主页、收藏笔记，图片也应该一起收藏好才对」。

**根因（都是同一处信息没读对）**

| 现象 | 真正的原因 |
|---|---|
| 头像是空的 | 主页头像在 `__INITIAL_STATE__.user.userPageData.basicInfo.image`（或 `imageb`），而 `readPageFields` 当时只从 `lastIdentity` 那条路取，主页这条恒空 |
| 名字是小红书号 | 主页未解析出昵称时，落库直接拿 `redId` 当 `name`；树行、详情、笔记作者行三处都跟着显示号 |
| 笔记没封面 | 笔记封面只走 `SweepPageSnapshot.cover`，主页与部分笔记页签没兜底 |

**改法**

| 位置 | 改动 |
|---|---|
| `src/shared/page-fields.ts` | 新增顶层 `avatar`，白名单取 `user.avatar` → `basicInfo.image` → `basicInfo.imageb`；`profile` 仍严格四键（不漏新字段） |
| `src/shared/messages.ts` | `PageFields.avatar` 过桥 |
| `src/content/index.tsx` | `SWEEP_PAGE` 改为 async，先读 DOM，取不到再用 `__INITIAL_STATE__` 兜底 |
| `src/shared/board.ts` | 账号落库 `avatar` 优先 `payload.avatar \|\| payload.profile?.avatar`；笔记的冗余 `accountName` / `avatar` 跟随账号刷新 |
| `src/background/index.ts` | `draftFromSnapshot` 抽成共用，右键收纳与一键归纳两条路走同一份快照映射 |
| `src/shared/types.ts` | `AccountProfile.avatar` |

**存量数据归位（一次性，跑完即删）**

已入库的 17 个账号不会因为改代码而变。用一个临时扩展页（`zzrepair.html`，MV3 扩展页里直接调 `chrome.scripting.executeScript`）对每个账号打开**它自己那条已收藏的主页 URL**、后台标签页读 `basicInfo`、写完立刻关掉。不 fetch、不碰 token / 他人列表 / 登录态。

结果：`accounts=17`，`SKIP 随手记 无主页地址`（它本来就没有主页链接，保持「随手记」），其余 16 条全部 `OK … av=Y`，零 TIMEOUT、零 FATAL。改完后重写笔记上的冗余账号名与头像。

**真机复核（读的是运行中的管理页，不是推断）**

| 指标 | 修复前 | 现在 |
|---|---|---|
| `nameEqualsRedId`（名字等于小红书号） | 8 | **0** |
| `withAvatar`（有头像的账号） | 8 | **16 / 17**（差的是「随手记」，无主页地址） |
| 管理页 `img.rn-avatar` 实际解码 | — | **16 张，naturalWidth 全部 > 0，0 broken**（480×480 / 540×540，`sns-avatar-qc.xhscdn.com`） |

树上现在显示的是 `山还是山-hyland水晶`、`小梨家 愈己水晶`、`L's crystal`、`树与微风🌳`、`浮丘Handmade`、`Harvesting Jewelry小禾` 这些真昵称，`shss6800` / `yyuji0508` 在界面上不再出现。

**如实说明（不可回溯的那部分）**：库里已有的 3 条旧笔记，作者头像依然为空（`noteAvatar=0`）、封面 2/3。原因是 `noteDetailMap` 里没有对应条目，页面已不可唤回 —— 这不是新缺陷，只能靠新收藏补齐；这 3 条仍挂在「随手记 / 未分类」下，可在管理页改名归位。

**门禁**：`npm test` **19/19**（源码红线 42/42、真机装载 19/19、真机闭环 38/38、管理页 36/36、阅读器 16/16、类型检查 / 构建 / 原型 9/9 / 管理页交互 38/38 / 多屏 59/59 / probe 17/17 / 零副作用 9/9 / 身份契约 21/21 / L2 49/49 / T2 24/24 / manifest 8/8 / 侧边栏 7/7 / 设计体检）。

**版本**：v0.4.2。探针与修复页（`zz*.html` / `zz*.js`）已全部删除，`extension/` 里不留任何临时文件。

---

### 7.36 2026-11-23 三栏可调宽 + 账号主页平台数字 + v0.5.0

用户拿工作台截图在**树行右侧那片空白**上画了个红框，并提了两件事：
①「我们把空白的地方利用一下，或者可以调整成动态的，可以调整不同块的占比的」；
②「采集的时候，以及工作台展示，应该要可以展示账号的粉丝数量、笔记数量什么的这样主页账号可以采集到的数据」。

第②条与 §2.3 表格里那句「粉丝 / 获赞等平台数字仍然一个不抄」，以及账号卡上一行字面写着的
「不读平台的关注、粉丝或点赞」直接冲突。按既定纪律（已拍板的合规口径不能自行推翻），本轮把它当**用户改口**处理：
口径变更写进 `COMPLIANCE.md` §2.4，界面上把两套数字**分成两块**，并注明是快照。

**① 版式：空白利用 + 占比可调**

| 位置 | 改动 |
|---|---|
| `src/shared/layout.ts`（新） | 纯函数：区间（树 280–620 / 详情 280–720）、默认 360 / 340、`sanitizeLayout()`（乱值回默认）、`shiftColumn()`（位移夹在区间里，第三栏自动让位） |
| `src/shared/Columns.tsx`（新） | 两枚 `role="separator"` 分隔条：pointer 拖动改 CSS 变量，松手写一次 `chrome.storage.local`（`rednote.layout.v1`）；键盘 ← → 每次 10px、Shift 40px、回车 / Home / 双击回默认 |
| `src/styles/sheet.ts` | `.rn-mgr--sized` 用 `--rn-col-tree` / `--rn-col-account` 定宽、第三栏 `minmax(360px,1fr)` 吃剩余；`.rn-split` 10px 热区 + hover 才出现的 grip；`.rn-resizing` 拖动时锁光标；容器 `max-width` 1800 → **2400px**（宽屏不再留一片死白） |
| `src/manager/App.tsx` | `useLayout()` 挂载时读一次本机比例；`matchMedia('(min-width: 87.5rem)')` 决定是否渲染分隔条（与 CSS 断点一致，窄屏两栏 / 一栏时它没有可调对象）；工具栏加「默认栏宽」按钮 |

不只「能拖」：拖到哪儿下次打开还在（存本机），键盘也能调，读屏能念出「调整内容导航与详情栏的宽度」。

**② 平台数字：粉丝 / 关注 / 获赞与收藏**

| 位置 | 改动 |
|---|---|
| `src/shared/types.ts` | `AccountProfile.stats = { follows, fans, likes, capturedAt }` —— **原样字符串**，`1万` 就是 `1万`，不换算、不推算 |
| `src/content/dom.ts` | `profileStats()`：从已渲染的 `div.user-interactions` 读那一行；容器名变了才退到「整页文字里含『粉丝』的 ±24 字」，绝不把整页正文当来源 |
| `src/shared/page-fields.ts` + `src/background/index.ts` | 内联数据兜底：`basicInfo` 的 `follows` / `fans` / `likes` **三个键**进白名单（其余键仍不回传） |
| `src/content/extract.ts` | `profileCounts` 走独立白名单，**不参与身份判定** —— 三件套契约一个字没改 |
| `src/shared/views.ts` | `accountStats()`（空就不摆占位）、`formatCapturedAt()`（今天 / 昨天 / N 天前记下） |
| `src/manager/App.tsx` / `src/reader/App.tsx` | 账号卡与阅读器账号页新增「主页上写着的数字」一块（虚线隔开、注明「不是实时值」）；树上账号行尾「251 粉丝 · 15 关注」；没抄到只给一条提示，不摆一排「—」 |

**没有做的（都不在需求里，也不该顺手做）**：不为填这一格引导用户去打开主页；不在笔记页抓同作者的数字；
不做涨粉趋势 / 榜单 / 对比；导出的 Markdown 仍只写标题与批注；**不做「笔记数」那一格** —— 主页那一行只写着
「关注 / 粉丝 / 获赞与收藏」，没有笔记数，页面上没有的东西不造。

**门禁**：`npm test` **20/20**。其中新增 / 变化：管理页 36 → **39/39**（宽屏分隔条渲染 + 平台数字两块 + 树上行尾），
阅读器 16 → **17/17**，运行链路 120 → **129/129**（平台数字只取三格、其他 `basicInfo` 键不回传、不参与身份判定），
新增 `tests/test-columns.mjs` **6/6**，源码红线 42 → **44/44**（`layout.ts` 与 `Columns.tsx` 也纳入扫描）。
真机装载 19/19、真机闭环 38/38、设计体检 clean。

**顺手修掉的测试环境坑**：`tests/test-manager.cjs` 里用 `page.type` 输入中文「白玉」会被 headless 倒序成「玉白」，
导致搜索断言假失败 —— 改成原生 value setter + `input` 事件（与 `verify-live-flow.cjs` 同一做法）。

**如实说明**：库里已有的 17 个账号此刻**没有**平台数字 —— 这些数字只能在用户当时正打开着那张主页时读到，
已经过去的那一刻补不回来。打开任一账号的主页收一次（或在收纳箱里收下主页草稿），那一格就会填上。

**版本**：v0.5.0。临时探针与调试脚本已全部删除，`extension/` 里不留任何 `zz*` 文件。

---

### 7.37 2026-11-24 侧边栏树的默认盘符（○ / ▪）+ v0.5.1

用户拿**侧边栏**（不是工作台）的树截图，只说了一句「这边的展示似乎还有问题」。
截图里每一层行的左边都挂着一个浏览器默认的列表标记：第一层是空心圆 ○，更深层是实心方块 ▪，
看着像层级没对上、树被浏览器自己又加了一层缩进。

**根因**（不是 React 结构问题，是 CSS 作用域问题）

| 事实 | 说明 |
|---|---|
| `.rn-tree{list-style:none;margin:0;padding:0}` | 只命中**根** `<ul class="rn-tree">`，不命中它里面嵌套的 `<ul>` |
| `DomainTree` 的嵌套方式 | 领域 → 方向 → 账号 → 笔记，每层各有一个 `<ul role="group">` |
| 嵌套 `<ul>` 实际拿到的样式 | 浏览器默认值 `list-style-type: disc/circle/square`、`padding-inline-start: 40px`、`margin-block: 16px` |
| 工作台为什么没这个问题 | 它有一条作用域更窄的 `.rn-nav .rn-tree ul{list-style:none;margin:0;padding:0;…}` 兜住了 |

也就是说：同一份树组件，在工作台的 `.rn-nav` 里被兜住了，在侧边栏 / 收藏面板里漏了。
真正该修的地方是**基础树**，而不是给每个外壳再各补一条。

**改动**（`src/styles/sheet.ts`，4 行）

```css
.rn-tree > li{list-style:none}
.rn-tree ul{list-style:none;margin:0;padding:0}
.rn-nav .rn-tree{padding:2px 4px 4px;list-style:none;margin:0}
.rn-nav .rn-tree > li{list-style:none}
```

基础树把盘符与浏览器缩进一起归零，层级缩进一律由行内 `padding-left`（8 / 22 / 36 / 50px）体现；
工作台的 `.rn-nav` 版本在此之上再叠加各层导轨、肘线与账号笔记的浅井，视觉一个字没动。

**怎么确认的**（不靠肉眼）

改前 `.rn-tree ul` 的 `getComputedStyle` 是 `circle/40px/0px`（根）与 `square/40px/0px`（嵌套），
改后 12 个列表全部 `none/0px/0px`；账号行 `padding-left` 仍是 36px —— 说明缩进没有靠浏览器默认值凑。

**门禁**：`tests/test-sidepanel.cjs` 7 → **12/12**。新增的四条把这次的回归钉住：

- 「侧边栏真挂载出四层树」—— 注入 `chrome.runtime.id` 让 React 真挂载，种一棵领域/方向/账号/笔记的树；
- 「每一层都不带浏览器默认盘符」—— 取 `.rn-tree`、`.rn-tree > li`、`.rn-tree ul`、`.rn-tree ul > li` 的
  `listStyleType`，必须**全为 `none`**；
- 「嵌套列表不靠浏览器缩进」—— 所有嵌套 `<ul>` 的 `padding-left` / `margin-left` 必须为 `0px`；
- 「账号行的层级缩进只来自行内 padding」—— 必须是 `36px`。

这四条做过**反向验证**：把 `.rn-tree ul` 的 `list-style` 改回 `revert` 重建后，第二条立刻 FAIL
（`none,none,circle,circle,square,square,square,square`），其余全绿 —— 门禁确实能咬住这个缺陷，
不是写了个永远通过的空断言。

全量 `npm test` **20/20**：侧边栏 12/12、管理页 39/39、阅读器 17/17、运行链路 129/129、源码红线 44/44、
三栏宽度 6/6、真机装载 19/19、真机闭环 38/38、设计体检 clean。

**没有做的**：没有改树的数据结构、没有改 `role="tree"/"treeitem"` 的语义、没有动工作台导轨；
侧边栏那几行「0 篇」是**真数据**（库里 3 条笔记都在 `随手记 / 待整理` 下，其余账号确实 0 篇），不是缺陷。

**版本**：v0.5.1。临时探针（`.agent/shot-sidepanel.cjs`、`shot-zoom.cjs`、`dump-tree.cjs`、
`sidepanel-*.png`）与上一轮遗留的 `extension/zzdump.{html,js}` 全部删除，`extension/` 里不留任何 `zz*` 文件。

### 7.38 2026-11-24 阅读器按原型重新核对：标签页对照 / 聚焦 / 写回进实现 + v0.5.2

**起因**：用户发了 `.prototype/reader.html` 和一句「我们似乎有很多好的原型设计还有实现，比如这个详情的，重新核对原型设计实现」。这次做的是**逐屏对账**，先拿阅读器开工，所以先补原型里已经有、实现里没有的那几块。

#### 对账出来、这轮补上的三处

| 原型（`prototype/reader.html`） | 实现（`src/reader/App.tsx` 改前） | 这轮 |
|---|---|---|
| 顶栏 `nav.crumb`：`串珠领域 / 做手链的 / 花扑HUAPU / 这一篇`，最后一段是当前页 | 没有顶栏面包屑，只有正文下方一行 `data-reader-crumb` 动作条 | 面包屑搬回 `.rn-topbar`（`data-reader-crumb`）：前三段可点（前两段回管理页、第三段进账号主页），末段 `.rn-crumb__here` 只读 |
| 右栏「这条笔记所在的标签页」：`现在显示` / `写入之后` 两行对照 + `聚焦这个标签页` / `写回标签页` | 只有一条冻结的 `data-title-signature`（收藏那一刻写进去的名字），没有现在显示、没有两个按钮 | 补 `dl.rn-titleswap`（`data-tab-now` / `data-tab-title`）+ 两个按钮（`data-focus-tab` / `data-write-title`）+ 一行状态（`data-tab-flash`） |

**怎么实现的（不碰合规红线）**
- 新增 `src/shared/tabs.ts`：`tabMatches()` / `findNoteTab()` 走 `chrome.tabs.query({})` 读 Chrome 自己手上的**页签元数据**（标题、地址），按 URL 里的笔记 id 认；`focusTab()` 走 `tabs.update(active)+windows.update(focused)`；`writeTabTitle()` 只给 worker 发一条消息。
- 新增消息 `MSG.WRITE_TAB_TITLE`（`rednote/write-tab-title`）。worker 收到后**先 `tabs.get` 复核页签还在、地址仍在小红书上**，再用收藏时那条路（`scripting.executeScript` 写 `document.title`）写标题。不导航、不刷新、不发请求；页签已关就回 `ok:false`，界面如实说「这个页签已经关掉了」。
- 查页签只在**打开这条笔记时查一次**（一次 `tabs.query`，不是轮询）；翻页换了笔记才再查。

#### 怎么确认的

- 门禁 `tests/test-reader.cjs` **17 → 23/23**：新增
  1. 面包屑在 `.rn-topbar` 里、末段是当前笔记标题；
  2. `现在显示` = 页签上那句平台标题（`小红书 - 你的生活兴趣社区`），`写入之后` = 我们改的名字，两个按钮可用；
  3. 点「聚焦这个标签页」→ 桩里真的收到 `tabs.update({active:true})` 与 `windows.update({focused:true})`；
  4. 点「写回标签页」→ 桩里真的收到 `rednote/write-tab-title`，`tabId` 与标题都对；
  5. 页签已经关掉时：`现在显示` 写「这个页签已经关掉了」、两个按钮 `disabled`、状态行说「写不回去」；
  6. 页签关掉时一个激活 / 写入动作都没发生。
- **反向验证**：把 `tabMatches()` 第一行改成 `return false` 重建后，「标签页对照」立即 FAIL（`这个页签已经关掉了`），恢复后 23/23 —— 断言咬得住。
- **几何**（1280×980，真挂载）：右栏 340px，`现在显示` 306×17，`写入之后` 306×17 且左边 3px 品牌红（`borderLeft: 3px`），两个按钮 106×32 / 82×32 并排，状态行 306×16，无运行时错误。

#### 顺带修掉的口径陈旧

`prototype/inject.html:101` 还写着「粉丝数是平台的事实，红笺一个都不抄」，与 COMPLIANCE §2.4（2026-11-23 用户改口：主页那一行的数字可以抄快照）冲突；`prototype/manager.html:565` 同样只提「不去读平台」。两处都改成「只在你点开那张主页的那一刻原样记下来，是快照，不刷新」，并指向 §2.4。改完 sloplint 先报了 `dash "—" in copy`，把破折号换成逗号后 **clean**。

#### 对账出但**没有做**的（留给用户拍板）

1. **互动数一行**（原型 `♡ 2,418 / 收藏 863 / 评论 57`）：`SavedNote` 没有这些字段，采集侧也没有读；真实样本 `xhs-note-real-20261114.json` 明确写着「6 个 like-wrapper 全是推荐卡片的点赞数，不是当前笔记的互动数」。要加就得先定来源与口径（写进 COMPLIANCE），不然就是编造指标。
2. **翻页语义**：原型是首尾循环绕回去，实现是到头就禁用按钮并写「没有更早的了 / 没有更新的了」。实现更像真网页，暂不改。
3. **字号与栏宽**：原型标题 `--text-2xl`（1.4375rem）+ display 字面，实现 1.375rem 常规字重；右栏原型 360px、实现 340px；容器原型 `--container`（1520px）、实现 1180px。属于视觉微差，改动要连带管理页与侧边栏的同类量，先记着。
4. **管理页右栏的「浏览器标签页」块**（`prototype/manager.html:579`）与侧边栏的 `panel__tabtitle` 也都还是单条冻结签名，这轮的标签页能力（`src/shared/tabs.ts` + `MSG.WRITE_TAB_TITLE`）可以直接复用，下一轮再接。

**全量 `npm test` 20/20**：阅读器 23/23、管理页 39/39、侧边栏 12/12、运行链路 129/129、源码红线 45/45、
manifest 8/8、真机装载 19/19、真机闭环 38/38、设计体检 clean。

**版本**：v0.5.2。临时探针（`.agent/shot-reader-tabs.cjs`、`reader-tab-block.png`、`reader-side.png`、
`audit-proto.cjs`、`cmp-reader.cjs`、`cmp-*.png`）全部删除，`.agent/` 里只剩 `context/`。

### 7.39 2026-11-24 管理页 / 侧边栏接上同一块「浏览器标签页」+ v0.5.3

**起因**：用户「先接上，就按照原型来对，多的保留，没有的做好，样式原型应该是差不多的」。7.38 把阅读器的标签页对照补上后，结余清单里还留着「管理页右栏与侧边栏仍是单条冻结签名」，这轮接上。

#### 三处一起换成同一块

| 位置 | 原型 | 这轮 |
|---|---|---|
| 管理页账号卡 | `prototype/manager.html:579`「浏览器标签页」：现在显示 / 写入之后 + 两个动作 | 账号卡新增 `rn-block「浏览器标签页」；`写入之后` = `makeAccountTabTitle(name)`（`账号名 · 红笺`） |
| 管理页笔记详情 | 同一页的详情面板 | 原来那条 `.rn-signature` 换成「这条笔记所在的标签页」+ `TabSwap` |
| 侧边栏选中卡 | `prototype/side-panel.html` 的 `panel__tabtitle` | 换成 `rn-tabswap` 包一层「这条笔记所在的标签页」+ `TabSwap` |

**复用而不是抄三遍**：新增 `src/shared/TabSwap.tsx`（`useLiveTab()` + `<TabSwap>`），阅读器、管理页账号卡、管理页笔记面板、侧边栏四处共用。`after` / `closedHint` / `idleHint` / `writeTitle` 由调用方给，所以三处说的都是各自上下文里的话（账号卡说「这个号的主页页签没开着」，笔记侧说「这条笔记的页签没开着」）。

**顺带修的**：`AccountCard` / `NotePanel` 的 `useLiveTab` 必须写在 `if (!head) return null` 之前（hooks 顺序），调用参数用 `head?.account.profile?.href || ''` / `note?.href || ''`，否则账号卡一切到空节点就报「Rendered more hooks than during the previous render」。

**兼容旧断言**：`写入之后` 那行 `<dd>` 同时带 `data-title-signature` 与 `data-tab-title`，`tests/test-manager.cjs` 与 `tests/verify-live-flow.cjs` 里读签名的那几条老断言不用改写。

#### 门禁

- 管理页 `tests/test-manager.cjs` **39 → 41/41**：账号卡显示主页页签的现在显示 / 写入之后（`花扑HUAPU → 花扑HUAPU · 红笺`）、点笔记卡出详情面板与「这条笔记所在的标签页」对照、管理页的聚焦 / 写回真的去选中页签并把标题交给 worker。桩里补了 `chrome.tabs.query / update`、`windows.update`、`__activated / __windowFocused / __titleWrites`。
- 侧边栏 `tests/test-sidepanel.cjs` **12 → 13/13**：选中卡显示「这条笔记所在的标签页」对照。挂载树桩同样补了 `tabs` / `windows` 与一个 `n1` 的在线页签。
- 阅读器 `tests/test-reader.cjs` 23/23 保持（改的是复用点，行为未变）。

**全量 `npm test` 20/20**：管理页 41/41、侧边栏 13/13、阅读器 23/23、源码红线 46/46、多屏交互 59/59、运行链路 129/129、真机装载 19/19、真机闭环 38/38、设计体检 clean。

**版本**：v0.5.3。临时探针（`.agent/shot-tabswap.cjs`、`mgr-panel.png`、`side-panel.png`）全部删除，`.agent/` 里只剩 `context/`。

### 7.40 2026-11-24 点笔记就直接进阅读器（按 prototype/manager.html 对齐）+ v0.5.4

**起因**：用户「按照这个原型对齐，我们点击笔记详情之后，就到了 prototype/reader.html」。原型里管理页的每一条笔记（树行、封面卡、最近收藏、账号卡下的清单）都是 `href="./reader.html"` 的链接，没有第三栏的「笔记详情面板」；实现里点笔记会在中栏换出一块 `data-note-panel`，于是同一个入口在插件里变成了两种读法。

#### 改了什么

| 入口 | 改前 | 改后 |
|---|---|---|
| 树的笔记行 | 单击 → 中栏笔记详情；双击 → 阅读器 | 单击 → `reader/reader.html?note=<id>`（`data-open-note`），双击不再另设含义 |
| 右栏封面卡 | 单击选中（面板）；双击 / 「阅读」进阅读器 | 单击 / Enter / 空格 → 阅读器；「阅读」「原页」两个小按钮照旧 |
| 最近收藏 | 单击选中（面板） | 单击 → 阅读器 |
| 账号卡「收进来的 N 篇」 | 单击选中（面板） | 单击 → 阅读器 |

`NotePanel` 整块删掉（连同它的批注 / 标签 / 星标 / 换位置 / 移除），因为这些能力原型的「笔记详情」里没有、阅读器右栏里全都有，两处并存只会让用户怀疑数据不一致。`store.ts` 的 `Selection` 收窄成 `domain | direction | account`，`kind: 'note'` 从类型层面清掉，避免以后又长回来。

**另一处按原型补的**：`prototype/reader.html` 左上角第一个控件是「返回」（`href="./manager.html"`）。阅读器是 `chrome.tabs.create` 另开的一页，所以新增 `backToManager()`（`src/shared/download.ts`）：有 `tabs.getCurrent/remove` 就关掉自己（管理页那一页还在原位），没有扩展通道（file:// 预览、没有 getCurrent 的桩）就退回打开管理页，不装作关过。顶栏顺序也调成原型那样：`← 返回 / 红笺 · 阅读 / 面包屑 / 篇数 / 管理页`。

#### 门禁

- 管理页 `tests/test-manager.cjs` **41 → 43/43**：点笔记卡 → `reader.html?note=n1` 且中栏没有 `[data-note-panel]`；树行 / 最近收藏也直接翻开阅读器；点笔记不把账号卡挤掉；「管理页把笔记详情整块交给阅读器（`data-open-note` 留在各入口，`[data-note-panel]` 为 0）」。原来那条「点笔记卡出详情面板」的断言连同面板一起删了，`阅读 / 原页` 与账号卡的标签页动作仍在。
- 阅读器 `tests/test-reader.cjs` **23 → 25/25**：顶栏最左边是「← 返回」；点它真的 `tabs.remove` 掉当前这一页（桩里 `__closed = [101]`），且没有额外开页。
- 其余门禁不动，全量 `npm test` **20/20**：管理页 43/43、阅读器 25/25、侧边栏 13/13、源码红线 46/46、多屏交互 59/59、运行链路 129/129、真机装载 19/19、真机闭环 38/38、设计体检 clean。

**版本**：v0.5.4。临时探针（`.agent/shot-reader-back.cjs`、`reader-back.png`）已删，`.agent/` 里只剩 `context/`。

### 7.41 2026-11-24 把原型那套动作接成真的（右键菜单 / 对话框 / 整理模式 / 归档）+ v0.5.5

**起因**：用户「认真对齐我们的原型，不用我点头，先对齐好，不要偷懒」。7.40 之后画面已经同构，但原型里能做的事有几件在实现里还是死的：树的右键菜单、选中多行浮出的操作条、五个对话框、左上角「快速添加账号」、右栏「归档」。这一轮把它们全部接成真的改树动作，并把「归档」定义清楚。

#### 数据层

- `SavedNote` 新增 `archived` / `archivedAt`：**归档不是删除**，只是收起来。默认视图不列，切到「全部收藏」还能看到（带「已归档」角标），点卡片上的「未归档」随时恢复。归档不关页签、不移动数据。
- `src/shared/board.ts` 新增纯函数：`setArchived / archiveNotes / unarchiveNotes / archivedNotes / addTagsToNotes / removeBranch（领域·方向·账号连同下面的笔记一起删，返回删了几篇）/ moveAccount（账号换方向，笔记跟着走）/ addAccount（快速添加挂账号，同名同 id 不重复）`；`renameNode` 原有的「改名顺着笔记的 accountName / tabTitle 一起走」被门禁钉住。
- `src/shared/views.ts`：`includeArchived`（只有「全部收藏」开）/ `archivedOnly`；`search()` 不再搜到已归档的。
- 侧边栏 `PanelView` 从 `all | annotated | manage` 改成 `all | annotated | unarchived`，与 `prototype/side-panel.html` 的三段一字不差；选中卡新增「归档 / 未归档」。

#### 界面层（新增 `src/manager/shell.tsx`，555 行）

| 原型元素 | 实现 |
|---|---|
| 右键菜单（七项） | `data-menu`，顺序与原型一致：重命名 F2 / 移动到… / 加标签 / 复制链接 / 在右侧打开 / 归档 / 删除。领域行禁「移动 / 加标签 / 复制」、笔记行禁「重命名」（标题来自页面）；F2 在行上直接开重命名 |
| 多选条 | `data-bulkbar` 浮在底部，「已选 N 个节点 · M 篇笔记」照原型；移动到…（仅单选）/ 加标签 / 归档 / 删除（多选删除用 `confirm` 报篇数，单节点删除才打名字） |
| 重命名 / 移动 / 加标签 / 删除 / 新建方向 | 五个对话框走同一个 `.rn-modal` 居中壳；删除必须打出名字才解锁；移动下拉默认停在它自己所在的方向（不改就是原地）；新建方向同名会直接选中已有的那个 |
| 快速添加账号 | 树顶一条 `details`：粘主页链接 → 取 `user/profile/<id>` 当稳定 id（只写小红书号时按号派生），**不请求主页**；挂到选定方向，回执告诉你去树上按 ✎ 改名 |
| 设置 | 只放真的能生效的两项：活跃标签页上限（`LRU_SET`）+ 自动休眠开关；改写标题 / 识别页面属于谁写明「一直开着，没有开关」 |
| 「归档」 | 树行右键、多选条、封面卡三个入口都写同一个 `archived` 标记 |

#### 门禁

- 管理页 `tests/test-manager.cjs` **43 → 52/52**：新建方向真的长出来、右键菜单七项同序且领域行禁项、F2 开重命名、右键改名顺着笔记走、移动到默认值=原地 + 真换方向、右键加标签落盘、删除先锁后解锁再删干净、归档默认视图消失 + 全部收藏带角标、快速添加挂账号、整理模式点行即多选 + 多选条计数 + 多选归档落盘。每一步都以 `chrome.storage.local` 最后一次写入的 board 为准，再回头看 DOM。
- 侧边栏 `tests/test-sidepanel.cjs` **13 → 15/15**：三段视图与原型同序；点「归档」真的落盘、按钮翻成「未归档」、「未归档」视图不再列它（桩里 `storage.local.set` 从空函数改成记录写入）。
- 反向验证：把 `renameNode` 里 `accountName: next` 删掉重建 → 「右键『重命名』改账号名，笔记上的账号名跟着走」立即 FAIL（50/51），还原后 52/52。
- **全量 `npm test` 20/20**：管理页 52/52、侧边栏 15/15、阅读器 25/25、源码红线 47/47、多屏交互 59/59、运行链路 129/129、真机装载 19/19、真机闭环 38/38、设计体检 clean。
- 顺手修的：`aria-label="批量操作"` 与几处注释里的「批量」触发 R6 文案红线，全部改成「多选」；`src/content/dom.ts` 注释里的「DOM 采集」改成「DOM 读取」。

**版本**：v0.5.5。临时探针（`.agent/probe-shell.cjs`、`diff-proto.cjs`、`mgr-shell-*.png`）已删，`.agent/` 里只剩 `context/`。

### 7.42 2026-11-24 主页 / 详情页那两个「收进红笺」入口找回来了 + v0.5.6

**起因**：用户截了两张真实页面的图，红框框住位置说「主页和详情页之前有设计好收藏按钮和动作来着，怎么没了」。框的两个位置正好是 `prototype/inject.html` 的两块：
详情页作者行的「关注」左边、账号主页页头的「关注」左边。实现里这两处都有按钮，但**摆错了地方**：
- 详情页：锚点只认「作者链接 + 与 h1 标题的竖向距离」。真实详情页没有 `h1`，于是竖向距离全部算成 0、只剩「文档顺序」，
  入口被摆到页面里第一个同作者链接旁边（推荐流 / 浮层），看起来就像「没了」；而且坐标是**打开时算一次的固定值**，滚动/布局后移都不跟。
- 账号主页：主页页头那一排根本没有入口。`inlineRect` 只在 `kind === 'note'` 时计算，主页只剩右下角 FAB；
  再加上主页头像改版成圆形遮罩后 `profileDomCandidate` 的「正方形头像」判据取不到，识别落到「待确认」，连网格角标都不生成。

**改了什么**

| 症状 | 改法 |
|---|---|
| 详情页入口飘走 | 锚点改成**平台「关注」按钮优先**：作者行里的关注 → 正文区里离标题最近的关注 → 才退回作者链接；`findTitleElement` 在没 h1 时按标题文本找那一块（只用于定位，不参与身份判定） |
| 入口不跟随滚动 / 布局后移 | 位置不再只在打开时算一次：`scroll`(capture) / `resize` / `MutationObserver` 都会重算，微任务合并（没有定时器、没有 rAF，R2 仍绿）；位置没变就不重渲染，不打断用户操作 |
| 主页没有页头入口 | `profileAnchor()` 取整页最靠上的「关注」按钮；`anchorKind = 'profile'` 后 `inlineRect` 在主页也生效 |
| 主页识别成「待确认」 | 头像 DOM 取不到时用页面内联数据里的头像兜底（同一份内容，零请求），三件套补齐后恢复 `ok` |
| 收藏后按钮消失 | 入口留在原位变「已收进红笺」（灰色、不可再按，点了只给回执），宽度 CSS 写死 96px，两种文案都不会压到「关注」上 |
| 网格角标不跟 | 角标只记卡片 id，坐标现算；已收进的卡片角标变实色对勾（原型 `.gcard__save.is-on`），再点只提示；收藏成功后 `onCaptured` 让外层重读树，不等路由切换 |

**门禁**：新增 `tests/test-content-anchors.cjs` **6/6**（已接进 `npm test`）——在本地构造的真实形状详情页 / 主页上装构建产物：
1. 详情页入口的包围盒与平台「关注」同一行、水平间距 4–24px；
2. 正文上方插一条 120px 广告后，入口跟着重算（前 131 → 后 251，仍贴「关注」左边）；
3. 详情页除浏览器自己取的 favicon 外零请求、零错误；
4. 主页页头「关注」左边出现 `data-inline-anchor="profile"`；
5. 主页网格两条角标都在、已收进的那条是 `is-on` 且 aria-label 写「已收进红笺」；
6. 主页零请求、零错误。

反向验证：把 `noteAnchorFor` 改回「作者链接直接返回」（旧行为）重建后，第 1 条立即 FAIL（入口跑到「关注」右侧 94px 处），还原后 6/6。

规则门禁也同步：`tests/test-runtime.mjs` 里两条静态断言从「index.tsx 里有 findFollowButtonNear」改成钉住 `dom.ts` 的 `noteAnchorFor` + `index.tsx` 的 `placeBeside / INLINE_WIDTH`（锚点选择搬进纯函数后，行为由新门禁实测）。

**全量 `npm test` 20 → 21 步全绿**：注入层入口位置 6/6、管理页 52/52、侧边栏 15/15、阅读器 25/25、运行链路 129/129、源码红线 47/47、真机装载 19/19、真机闭环 38/38、设计体检 clean。

**版本**：v0.5.6。临时探针（`.agent/probe-anchors.cjs`、`anchor-note.png`、`anchor-profile.png`）已删，`.agent/` 里只剩 `context/`。

### 7.43 2026-11-24 入口不再「漂浮」、跟平台同款、详情页一定有按钮 + v0.5.7

**起因**：用户三张真机截图 + 三句要求：① 主页的「收进红笺」有漂浮现象，应该固定在关注旁边；② 样式要和小红书统一；③ 详情笔记也要有一个按钮能用。

**根因（三条，逐条对上）**

| 现象 | 根因 |
|---|---|
| 主页按钮漂在页面顶上（第一张图，压在搜索框右上方） | `placeBeside` 把 top **夹到 8px**（`Math.min(vh-40, max(8, …))`）：锚点滚出视口后按钮不收起，反而贴在视口顶端 → 看着像「漂浮」 |
| 主页按钮有时贴的是导航里的「关注」页签 | `profileAnchor` 取「整页最靠上的关注按钮」，主页顶栏导航本身就有「关注」页签 |
| 详情页有时没有按钮 | 锚点依赖 `identity`；身份落到「待确认/读不到」时 `inlineRect` 直接为 null，只剩右下角浮标；没有「关注」也没有作者链接时更是无处可挂 |
| 样式不像平台 | 高度 30px、`--rn-brand` 品牌红、96px 固定宽度居中——平台「关注」是 36px 高、`#FF2442`、内边距撑宽 |

**改法**

1. **定位改成「贴最近那条边」**：`placeBeside` 返回 `{top, side, offset}`，渲染时写 `right: 12px`（贴左侧）或 `left: 12px`（贴右侧）。不再猜按钮宽度 —— 「收进红笺」变「已收进红笺」时按钮自己往左长，永远不会压到「关注」上。这一条同时修掉了「改成 5 个字就叠到关注上」的隐患。
2. **滚出视口就收起**：`visible` 为假时返回 null，按钮跟着「关注」一起消失，不再夹在顶部（第二张图那种假阳性）。
3. **主页锚点按昵称定位**：先按 `basicInfo.nickname` 找到昵称那一块，再在它所在的行里找「关注」；找不到才退回「最靠上的关注按钮」。导航页签、公告栏里的同名按钮都带不偏。
4. **详情页一定有按钮**：找不到「关注」时贴作者行，连作者链接都没有就退到标题那一行；身份没认出来也照样挂（`noteAnchorFor('', title)`），不再等 `identity`。
5. **样式与平台同款**：36px 高、`border-radius:999px`、`#FF2442` 描边与文字、白底、14px 字号、无阴影；已收进态是灰描边灰字。门禁直接拿平台「关注」的计算样式对比。

**门禁**：`tests/test-content-anchors.cjs` **6 → 10/10**
- 主页 HTML 里加了导航「关注」页签诱饵 → 断言入口仍贴页头那个（`iTop-hTop<16` 且 `iTop > navTop+20`）；
- 主页加到可滚动的高度 → 滚到 900px 后断言 `.rn-inline` 数量为 0（收起，不是浮在顶部），滚回来再现；
- 样式断言改成与平台按钮逐项对比：高度差 ≤4、圆角相同、描边色相同、无阴影（实测 36/36、999px、`rgb(255,36,66)`、none）；
- 新增「没有任何平台按钮的详情页」场景 → 入口必须挂在标题那一行，不允许出现「没有按钮」。
- 真机闭环 `verify-live-flow.cjs` 的高度上限从 32 放到 36（平台「关注」本身就是 36）；`test-runtime.mjs` 的静态断言改钉 `profileAnchor` + `App.tsx` 的 `data-inline-anchor`。

**全量 `npm test` 21/21**：注入层入口位置 10/10、真机闭环 38/38、运行链路 129/129、管理页 52/52、侧边栏 15/15、阅读器 25/25、源码红线 47/47、真机装载 19/19、设计体检 clean。

**版本**：v0.5.7。临时探针（`.agent/probe-narrow.cjs`、`narrow-note.png`）已删，`.agent/` 里只剩 `context/`。

### 7.44 2026-11-24 设计与实现再对账（原型逐条比对）+ 浏览器截图验收 + v0.5.8

**起因**：「我们之前原型设计的好好的，重新检查一下我们的设计与实现，看是不是还有哪里有什么问题，然后你自己操作浏览器验收一下内容」。所以这一轮不是重跑门禁，而是拿 `prototype/*.html`（规格）逐屏比 `src/**`（实现），把差异分成「现在就必须补」「留到下一轮」两堆，前一堆全部做成会红的断言再修绿。

**补上的（原型有、实现缺 / 实现越界）**

| 屏 | 差异 | 改法 |
|---|---|---|
| 注入层 · 笔记页作者行 | 原型三个入口（收进红笺 / 关注 / 收藏这个账号），实现只有第一个 | `App` 加 `mode:'note'\|'account'`；第二个内联入口 `data-inline-anchor="account"`（`offset+112`，与主入口同款），点开面板走「只收账号」：不写这条笔记、不改标签页标题、不带封面正文星标，文案 `已收藏账号`，面板 meta 明说「只收这个账号本身」 |
| 管理页 · 收起/展开 | 按钮文案永远是「全部展开」 | `anyOpen` 决定文案，全部收起 ↔ 全部展开 往返 |
| 管理页 · 最近收藏「查看全部」 | 只是滚动 | 真入口：切「全部收藏」段 + 清筛选清搜索 + `rednote:show-all-notes` 滚到笔记区 |
| 管理页 · 右键「在右侧打开」 | 跳到账号页 / 换 URL | 改成**原地定位**：设上下文筛选 + `rednote:reveal-note` 切段并 `is-revealed` 闪一下，不离开管理页 |
| 管理页 · 多选条 | 只能整条归档，移动/删除禁用 | 批量 target 带 `batch: string[]`：移动按节点类型分别搬（账号换方向笔记跟着走）、加标签打全部笔记、删除走打字确认（`N 项`），标题「删除这 N 项？」 |
| 管理页 · 整理模式 | 0 选中时多选条整条消失 | 常驻提示条「整理模式 · 点节点开始选择」，选中后才变计数 |
| 管理页 · 键盘 | 只有 F2 | 树行 `Delete/Backspace` 开删除对话框（打名字才解锁）；Shift+点击按**可见行**区间多选；普通点击清多选 |
| 侧边栏 · 批注 | 侧边栏能编辑批注 | 违反需求 §5.4「侧边栏只看和归位」：改成只读摘要 + 「在管理页打开」 |
| 侧边栏 · 树 | 缺头像 / 方向计数 / 有批注标记 | 账号行补 `<img class="rn-node__avatar">`（无头像用首字兜底）、方向行补「N 篇」、笔记行补 `有批注` 实心标记 + ★ |
| 侧边栏 · 筛选 | 三段筛选把树整棵换掉 | 改成 `is-dimmed`（opacity .42）**变灰不替换**，层级/计数/展开状态都还在；`data-panel-filter-count` 说「筛出 N 篇…」 |
| 侧边栏 · 键盘 | 无 | ⌘K/Ctrl+K 聚焦搜索并全选，Esc 清空并失焦（输入框内才接管） |

**样式**：`sheet.ts` 补 `--rn-paper-4` / `--rn-ink-3` / `--rn-hue:285`，新增 `.rn-node__avatar(--empty)`、`.rn-node__tag--live`、`.rn-node.is-dimmed`、`.rn-tree__foot`、`.rn-detail__note`、`.rn-bulkbar--hint`、`.rn-notecard.is-revealed`、`.rn-nav .rn-node--note.is-archived`、`.rn-inline--account`。

**门禁**（每条都是先红后绿，不是补断言凑数）
- `test-manager.cjs` 38 → **57/57**：折叠文案往返、查看全部真切段、在右侧打开不换 URL 且有 `is-revealed`、Delete 开对话框、整理模式提示文案、批量删除打字解锁后真的删两条；
- `test-sidepanel.cjs` 15 → **17/17**：侧边栏 0 个可编辑输入、有「在管理页打开」、头像/方向计数/有批注标记、归档后变灰仍在树里、⌘K/Esc；
- `test-content-anchors.cjs` 10 → **12/12**：作者行第三个入口存在且与主入口同高、间距 4–24px；账号模式面板不出现「标签页标题」与「标识」两块；
- `verify-live-flow.cjs`：内联入口计数改成 `main === 1` + `account` 分开数。

**浏览器验收**：清掉旧截图后重跑真机探针，11 张截图（管理页空态/有数据/折叠/整理模式/多选/对话框、阅读器、侧边栏）全部渲染正常，`ERRORS none`，`NODES { account: 4, card: 2 }`（`node .agent/visual-audit.cjs`）。

**全量 `npm test` 21/21**：管理页 57/57、多屏 59/59、侧边栏 17/17、注入层 12/12、真机装载 19/19、真机闭环 38/38、运行链路 129/129、源码红线 47/47、设计体检 clean。

**版本**：v0.5.8。探针与截图已删，`.agent/` 里只剩 `context/`。

**这轮对账出但没做的**（原型有、实现还没有，按代价排序，均已确认不是回归）：
1. 撤销栈 / ⌘Z（原型 `manage.js` 有 undo toast，实现没有）；
2. 管理页左栏搜索的「结果列表 / 树筛选 / 清空」三件套（现在只有过滤树 + 命中计数）；
3. 导入对话框（选文件 + 粘贴 + 字段级错误行）；
4. 树的 roving tabindex 键盘导航与 Shift+F10 唤菜单；
5. 侧边栏右键菜单 / 多选 / 撤销；
6. 阅读器平台互动数一行（无字段、口径未定，V0.5.2 起一直挂着）、标签语义拆分、首尾循环翻页、原页按钮位置；
7. 侧边栏与阅读器的骨架屏 / 错误态；
8. 设置里的「归档方式」「两个开关」；
9. 管理页账号卡的「收藏这个账号」按钮（按需求 §5.4，收账号属于页内动作，管理页只读）；
10. 缩略图叠放、树行上的实时页签角标。

### 7.45 2026-11-24 页内入口从「悬浮」改成「真嵌进作者行」+ v0.5.9

**起因**：用户看着作者行截图问「只能做到这种悬浮的效果么？不可以做到嵌入页面的效果么？」——
图里「收藏这个账号」「收进红笺」是两颗 `position: fixed` 的药丸，靠坐标贴到「关注」左边，视觉上和平台不是一组。

**结论**：能嵌，而且本来就该嵌。原型 `prototype/inject.html` 里这三颗按钮是 `.host__byline-actions` 里的兄弟节点，
浮层只是早期「别污染宿主样式」的妥协。

**改法（一条新的优先级链）**

1. **先试真嵌入**：`dom.ts` 的 `inlineRowCandidates(anchor)` 从「关注」往上最多 4 层找 `display:flex` 的行
   （只认 flex：插进 grid 会多一格、插进 block 流会把行撑高），由内到外排序。
   由内到外逐个试，第一个「还有 200px 余量」的行胜出（`inlineFits`，预算按行盒子与它外层容器取大者 ——
   平台那一排常常是 `width:auto`，只量自己会永远判成放不下）。
2. **插入**：`attachInline(anchor)` 在「关注」的**前一个兄弟位置** `insertBefore` 一个
   `<span id="rednote-inline-root">`（`all:initial`、`display:inline-flex`、`flex:none`、`pointer-events:auto`），
   里面一层 Shadow 树注入同一份 `SHEET`，React 用 `createPortal` 把两颗药丸渲染进那层 Shadow 的槽位
   （`App` 新增 `inlineFlow` / `inlineTarget` 两个 props，和浮层共用同一份按钮 JSX）。
3. **同高**：量一次平台「关注」的高度写进宿主上的 `--rn-inline-h`，嵌入态药丸按它取高（截图里 32px / 36px 都跟得上）。
4. **兜底仍在**：没有 flex 行、那一行放不下、或者量完发现自己的宿主已经被挤到「关注」下面去了
   （`checkInlineFit`），就 `removeChild` 摘掉、把这一行记进 `floatOnly`（WeakSet，这一行以后只走浮层，不来回抖），
   退回原来的 `placeBeside` 浮层坐标。
5. **顺序固定**「收藏这个账号 · 收进红笺 · 关注」：主入口永远紧贴平台动作，嵌入和浮层两种摆法顺序一致。

**顺带修掉的一个真 bug**：`measureAnchor()` 原来只在「坐标 / 角标变了」时重渲染，于是骨架态 → 识别完成的
那次 `rememberView` 如果坐标没变就被挡掉，按钮一直不出现（探针里表现为 `inlineCount: 0` 但宿主已插好）。
新增 `viewDirty` 标记：换过视图参数一定渲染一次。

**门禁**：`tests/test-content-anchors.cjs` **12/12**（断言改成「嵌入」语义）
- 详情页：`position: static`、宿主父节点是 `.byline`、宿主紧邻「关注」之前、水平间距 4–24px、**不压昵称**、
  **行高不被撑高**（`rowHeight <= followHeight + 8`）；
- 第三入口同排同高、主入口在其右、同为嵌入态；
- 正文顶下去 120px 后入口跟着走（嵌入态不需要重算坐标）；
- 主页：滚到 900px 后入口跟着页头**滚出视口**（以前是「收起」，现在是「跟着走」）；
- 主页：嵌入态与平台「关注」**同高 36px**、同为全圆角同描边色无阴影；
- 没有平台按钮的详情页：**退回浮层**（`position: fixed` 且页面上没有宿主），仍挂在标题那一行。
- `tests/test-runtime.mjs` 129 → **130**：新增静态断言钉住「优先真嵌入 + 只插 flex 行 + 有 portal」。

**合规口径同步**：`COMPLIANCE.md` 新增 **§2.5**，把「不往宿主页插任何节点 / DOM 变更数 = 0」这句改写成
**「平台节点零变更，红笺只插入/移除自己的一个宿主」**，并说明这只对页内注入层成立、字段探测脚本
（`probe-xhs.js`，`test-probe-safety.cjs` 9 项）依然是零 DOM 变更。

**全量 `npm test` 21/21**：注入层入口位置 12/12、运行链路 130/130、真机闭环 38/38、真机装载 19/19、
管理页 57/57、侧边栏 17/17、阅读器 25/25、源码红线 47/47、设计体检 clean。

**版本**：v0.5.9。临时探针（`.agent/probe-embed*.cjs`、`embed-*.png`、`patch-*.py`、`gate.log`）已删。

### 7.46 2026-11-24 页内收藏面板放大（按视口自适应）+ v0.6.0

**起因**：用户截了真机上的收藏面板问「这个操作页面太小了，可以做大一点么」——
原尺寸写死 360px 宽、路径列表只露 5 行左右，识别行、标签页标题、归到哪里三段要来回滚。

**改法**：把面板尺寸从「固定像素」改成「跟视口走」，一节都不增删。

| 部件 | 之前 | 现在 |
| --- | --- | --- |
| 面板宽 | `360px` 固定 | `clamp(360px, 32vw, 520px)`，另加 `max-width: calc(100vw - 40px)` 防窄屏溢出 |
| 面板高 | `max-height: 620px` 固定 | `min(920px, calc(100vh - 168px))`，留出底边与顶部平台栏 |
| 头图 | 36×46 缩略图、14px 内边距 | 48×62、内边距 `18px 18px 14px` |
| 标题 | `--rn-text-lg` | `--rn-text-xl` |
| 识别行 / 元信息 | `12px` 字 | `--rn-text-sm`，行高放宽 |
| 路径列表 | `max-height: 156px` | `clamp(168px, 30vh, 300px)` |
| 路径行 | 28px 高、`12px` 字 | 34px 高、`--rn-text-md`，内边距 `5px 9px` |
| 批注框 | 60px | 72px，`resize: vertical` |

滚动容器统一 `scrollbar-gutter: stable`，面板出现/内容变化时不会横向抖动。

**实测**（真机 Chrome，注入同一份 bundle）：
- 1280×900：面板 `410×732`，路径列表 `214px` 高、6 条路径一次全露；
- 1920×1080：面板 `520×912`，列表 300px 封顶，长列表仍可滚。
截图核对过：标题、识别行（含「不是这个账号？」）、收藏后的标签页标题、归到哪里、取消/收藏 一屏看完。

**门禁**新增一条（`tests/test-content-anchors.cjs` 12 → **13/13**）：
`PASS 收藏面板按视口放大：宽屏下不小于 400px 宽，且不超出视口 — {"box":{"w":410,"h":732},"vw":1280,"vh":900}`。
断言同时压住两头：不能又缩回 360，也不能溢出视口（`width <= vw - 32` 且 `height <= vh - 32`）。

**全量 `npm test` 21/21**：注入层入口位置 13/13、运行链路 130/130、真机闭环 38/38、真机装载 19/19、
管理页 57/57、侧边栏 17/17、阅读器 25/25、源码红线 47/47、设计体检 clean。

**版本**：v0.6.0（面板尺寸是用户能直接感知的改动，升次版本号）。临时探针（`probe-panel.cjs`、
`probe-zoom.cjs`、`panel-*.png`）已删，`.agent/` 只剩 `context/`。

### 7.47 2026-11-24 收藏面板改成居中弹窗（两栏、880px）+ v0.6.1

**起因**：用户在原图上再提一句「我们重新设计一下这个 UI 位置吧，做成弹窗放到中间来吧，做大些，现在用户体验不好」——
前一轮只是把右下浮层放大到 520px，位置没变：在小红书三栏详情页上它永远挤在右边缘，还容易被平台自己的浮件压住。

**改法**：从「贴右下的浮层」换成「带遮罩的居中对话框」，内容按两栏重排。

| 项 | 之前（v0.6.0） | 现在（v0.6.1） |
| --- | --- | --- |
| 位置 | `position: fixed; right:20px; bottom:144px` | `.rn-capture-layer` 全屏 `grid; place-items:center`，对话框水平居中 |
| 宽 | `clamp(360px, 32vw, 520px)` | `min(880px, 100%)`，层内边距 `clamp(16px, 4vh, 40px)` |
| 排版 | 单列，一路往下滚 | 两栏：左「识别到的账号 / 标签页标题 / 我的批注」，右「归到哪里 / 标识」；`<=760px` 自动回落单列 |
| 归类列表 | `clamp(168px,30vh,300px)` | `clamp(260px,46vh,480px)` |
| 头图 / 标题 | 48×62 / `--rn-text-xl` | 52×68 / `--rn-text-xl`，头部 `20px 22px 16px` |
| 关闭 | 只有底部「取消」 | 右上角 ×、点遮罩、Esc 三条路 |

**实现要点**
- `App` 里新增 `rn-capture-layer`（全屏定位层 + `.rn-capture__scrim` 遮罩 + `.rn-capture` 对话框），
  `role="dialog" aria-modal="true" tabIndex={-1}`，打开时 `useEffect` 把焦点收进对话框 ——
  否则 Esc 的 keydown 落在宿主页面上，冒不到这棵 Shadow 树（探针里 `ESC_CLOSED false` 抓到的就是这个）。
- 正文分成 `.rn-capture__col` 两个容器，每栏最后一段去掉分隔线；「我的批注」从原来的第三段提到左栏
  （它跟着「是谁」一起看最顺），错误提示移到两栏下方、底栏上方。
- 踏脚石：左栏 `align-content:start` + 右栏列表自己滚，整张卡高度由内容决定（1280×900 上 876×494），
  不会为了对齐把短的那一栏撑出一大片空白。
- 「记个笔记」右键气泡同一套壳：`.rn-capture--notebook` 单独收窄到 `min(560px,100%)`、强制单栏，
  因为它是一列纵向表单，分两栏反而更难读；同样补了自动聚焦，Esc 才关得掉。

**实测**（headless Chrome，注入同一份 bundle）
- 1280×900：面板 `876×494`，居中（水平偏差 ≤ 2px），两栏（左 380 / 右 399），归类列表一次看全；
- 1280×720：`880×662`，上下各留 29px，不溢出视口；
- Esc 关闭 = true，点遮罩关闭 = true，记个笔记弹窗 `560×828` 也居中、Esc 关闭 = true。

**门禁**：`tests/test-content-anchors.cjs` 13 → **14/14**
- 旧的「按视口放大 ≥400px」断言改写成「居中弹窗」：`layer && scrim && cols === 2 && w >= 720`、
  水平居中 ±2px、不溢出视口；
- 新增一条「点遮罩关闭收藏弹窗」，并在断言之间重新打开面板继续走后续流程。
- `tests/test-runtime.mjs` 130 → **131**：静态钉住 `.rn-capture-layer` / 遮罩 / 右上角 × / `aria-modal`
  两栏栅格 / 旧的 `right:20px;bottom:144px` 不能回来 / Esc 分支仍在。

**全量 `npm test` 21/21**：注入层入口位置 14/14、运行链路 131/131、真机闭环 38/38、真机装载 19/19、
管理页 57/57、侧边栏 17/17、阅读器 25/25、源码红线 47/47、设计体检 clean。

**版本**：v0.6.1。临时探针（`probe-modal.cjs`、`probe-notebook.cjs`、`modal-*.png`、`notebook-*.png`）已删，
`.agent/` 只剩 `context/`。

### 7.48 2026-11-25 原型全深度重做（案与纸 / 朱印 / 标注式入口）+ 实现同步 + v0.6.2

**起因**：用户一句「很好，原型收藏面板要改成居中弹窗这一步已经做了，现在是需要重新设计原型，原来的原型太丑了」。
前面几轮改的都是**位置与尺寸**（浮层 → 放大 → 居中弹窗），骨架没动：六屏都是「白底 + 一圈灰边 + 一堆同款圆角盒子」，
层级靠描边堆出来，像后台管理模板。这一轮按 Hallmark `redesign` 深度 full 走：**内容、`data-*` 钩子、门禁钉住的文案与计数全不动，
只换视觉系统与版式构成**。

**一句话方向：案与纸。** 页面底是一张更暖的案（`--color-canvas` 95.2%），内容坐在纸上（`--color-paper` 99.2%）；
只有浮起来的东西才有影子，纸与案之间靠一道很浅的接触影分开。字标旁那条红从「装饰竖条」升成**朱印**，
是整屏唯一的高饱和色。树里那行「会写进浏览器标签页的标题」保持为图形签名。

| 层 | 之前（v0.6.1） | 现在（v0.6.2） |
| --- | --- | --- |
| 表面 | 纸 99/97/95 三档，页面也是纸 | 案 95.2（页面底）/ 纸 99.2（内容）/ 井 97.1–94.4（纸上的凹陷块），三层只差 4 个亮度点 |
| 描边 | `--color-rule-strong` 81.5% 兼作输入框 | 新增 `--color-field` 60%：字段描边单独一档，纸面 3.88:1、案面 3.46:1，控件不必垫灰井也认得出 |
| 字号 | 12/13/14/16/19/23/28 | 加 `--text-2xs`(11) 与 `--text-4xl`(36)；栏目小标落到 11，页标题能到 36 |
| 圆角 | 12 / 16 / 8 / 8 / 999 | 14 / 18 / 10 / 10 / 999（纸比纸里的行更圆） |
| 阴影 | 5 档，一档只有一层 | 7 档（raised / card / float / dialog / menu / bulk / fab），每档 **contact + spread** 两层；深度只靠尺寸与射程，不发光 |
| 红 | `accent` 54% | `accent` 52%（白字压它 5.6:1）；`brand` #FF2442 只留在不带文字的地方 |

**六屏各自变在哪**（内容与交互契约未改）

| 屏 | 这一轮动的地方 |
| --- | --- |
| ① 侧边栏 | 从「一整列往下滚」改成**四条带**：顶栏 / 唯一可滚的树 / 「最近收进来的」固定带 / 选中笔记。之前树一长，"最近"就被挤出视野（sloplint gate 73 的遮挡就是它引起的）；现在树是唯一滚动区，其余带子钉住。`<=40rem` 只留快捷键一行 |
| ② 管理页 | 三栏的关系改成「两张纸 + 一口井」：树卡与笔记栏是纸（`--shadow-card`），中栏账号卡退成井（paper-2、无阴影、无影）。原来三栏是七只同款「描边+圆角+白底+阴影」的盒子（sloplint F7 容器配方），现在一眼能分出主次。缩略图叠放改用负 margin + spacing 令牌 |
| ③ 阅读器 | 正文限宽 `45ch`（sloplint gate 25 的下限），右栏批注卡退成井；封面/正文/批注三块的高度差不再靠投影拉 |
| ④ 页内注入层 | 作者行入口仍与平台「关注」同款描边药丸；备用浮标从「44px 圆球、悬停才出字」改成 **124×40 的实心药丸**，标签就是「收藏到红笺」本身 —— 控件不靠 hover 才说清自己是什么（gate 62）。收藏面板本屏仍是右下浮层（居中弹窗是扩展里的事，原型这一屏保持原样以便对照） |
| ⑤ 弹窗与菜单 | 对话框不再带发丝边 + 宽影（F24）；菜单、批量条、Toast 各用自己那一档影；每段说明都写清「按下去会发生什么」 |
| ⑥ 状态预览 | 状态卡退成井，四态/八态/六态之间靠留白与标题层级分隔，不再每格都描边 |

**实现同步**（`src/styles/sheet.ts`，不然扩展还穿着旧皮肤，原型就成了摆设）
- 令牌整段替换：canvas / paper / paper-2..4 / field / ink 四档 / accent 52% / 700 档影 / 圆角 14·18·10·10·999 / `--rn-text-2xs`。
- `.rn-fab` 跟着改成同一颗实心药丸（`min-height:40px`、`gap:8px`、accent 底、白色图标+文字）；
  `rn-fab__label` 从 `max-width:0;opacity:0` 改成正常文本，`--done` 态变白底描边。
  门禁只读 `.rn-fab` 的 `textContent`（`真机闭环` 那条「收藏到红笺 / 已收进红笺」），因此 DOM 契约没破。
- 输入类（`.rn-input`、`.rn-search input`）描边改 `--rn-field`，hover/focus 走 `--rn-ink-3`；`.rn-seg` 从「描边药丸托盘」改成「灰井 + 纸片」。
- 管理页底色 `--rn-paper-2` → `--rn-canvas`，中栏与阅读器右栏退成井；阅读器正文 `max-width:45ch`。
- 快速添加的展开标记从 22px 淡红圆币换成 1em 字形（展开转 45° 成 ×），与原型同一处理（F5）。

**实测**（1440×900，headless Chrome；截图在 `.shots/redesign3/`）
- 侧边栏 `400×852`：树 `398×371` 且真的在滚（`treeScrolls: true`），「最近收进来的」带 `136px` 高、`recentVisible: true`（不再被长树挤走）；
- 页内：浮标 `124×40` @ (1292, 780)，标签 opacity 1；收藏面板 `372×740` @ y=28，底边 768 < 浮标顶 780 < 视口 900；
- 管理页：树卡 `414×828`（影）、中栏井 `325`（无影）、笔记栏 `589`、封面卡 `186×248` 圆角 14；
- 阅读器：正文宽 `422px` ≈ 53 个半角字位，限宽生效。

**门禁**：`sloplint --render` **clean（0 FAIL / 0 REFLEX / 0 WARN，10 个文件，30 张截图）**；
全量 `npm test` **21/21**（原型结构 9/9、管理页交互 38/38、多屏交互 59/59、身份契约 21/21、运行链路、管理页行为 57/57、
阅读器 25/25、注入层入口 14/14、源码红线 47/47、真机装载 19/19、真机闭环 38/38、设计体检 clean）。

**修的过程**（都是这一轮新引入的，原型原先是 clean，没有旧账可赖）
- gate 40：`.input` / `select.input` / `.search__input` 用 81.5% 描边，与纸面只有 1.73:1 → 立了 `--color-field` 60%，三处一起改；
- gate 73：侧边栏 `h1`、段落压在树上 → 根因是「最近/提示」两段住在竖排 `flex` 的 `.panel__tree` 里并溢出，改成独立 grid 行后才消失（改结构，不是裁剪）；
- gate 15：`.notecard__cover` 在过渡 `outline` 而 `:focus-visible` 也设 `outline` → 悬停改画 `box-shadow`；
- gate 62：浮标标签 `opacity:0` 靠 hover 显形 → 直接删掉隐藏式 tooltip，标签变真文本；
- gate 24a/b、REFLEX：`2px`/`38px`/`-6px`/`3px` 字面量 → `--space-3xs`、`calc(var(--space-sm) + var(--space-lg))`、`calc(var(--space-xs) * -1)`、`--space-2xs`；
- F7：9 个非控件选择器占 999px → 分段托盘 10px + 内片 6px、骨架 4px、批量条 14px、Toast 10px、圆形图标按钮 50%；
- F5：快速添加的淡红圆底「+」→ 字形旋转；F24：笔记卡去掉「发丝边 + 宽影」；gate 39b：分段按钮 28 → 32px。

**版本**：v0.6.2（纯视觉层重做，用户能直接看出差别，升次版本号）。临时量尺脚本（`measure-redesign.mjs`、`zoom-crop.mjs`）
与裁图已删；`.shots/` 里保留 `look / redesign / redesign2 / redesign3 / crop` 五组对比图。

### 7.49 2026-11-25 收藏弹窗三处修正（两步同尺寸 / 笔记锁在当前账号 / 笔记详情做大）+ 实现同步 + v0.6.3

**起因**（用户原话）：「1、我们两个步骤的框应该是一样大的才对；2、笔记只能归纳到当前账号下，不能选择才对；
3、笔记详情页做大一点，内容全一点，不然会忘记做了什么了」，随后「UI 修改的没问题了就先把代码编写好，然后功能都测试好」。
第 3 条按原型注释里那句原话「后面才是笔记详情，进行归纳收藏」理解为**收藏弹窗第 2 步的笔记详情**，不是阅读器页。

| 项 | 之前（v0.6.2） | 现在（v0.6.3） |
| --- | --- | --- |
| 盒子尺寸 | `min-height 720 / max-height 920`，第 1 步 720、第 2 步 852 高 | 宽 `min(960px,100%)`、高写死 `min(800px, 视口-48)`；两步实测都是 **960×800**，内容多的那步在右侧窗格里自己滚 |
| 笔记归到哪 | 第 2 步一张 8 条的位置单选（可以归到别的号下面） | **没有选项**：只念「归到 方向 / 这个号」+「回第 1 步改」；要换方向回第 1 步改，要换号用「不是这个账号？」 |
| 笔记详情 | 88×112 小封面 + 正文 3 行截断 | 168×224 大封面 + 标题 / 作者 / 发布时间 / 话题 + **整段正文**（`white-space:pre-line`，不截断、保留分段） |
| 第 2 步布局 | 笔记卡横跨整行，下面批注 + 位置两栏 | 左：整条笔记原文；右（300px）：批注 / 星标 / 标签 / 归到（锁定）/ 标签页标题预览 |
| 主页网格角标气泡 | 可以把晶石记事的笔记归到「花扑HUAPU」「青瓷杂货」下面 | 同一条规矩：锁在主页主人下面，方向跟顶栏「收进红笺」走 |

「记个笔记」（右键随手记）**没改**：它可以记任何页面、作者未知时记成「随手记」，不是「这条笔记归哪个号」的问题。

**原型**（`prototype/inject.html` / `inject.js` / `app.css`）
- 删掉 `input[name="pick"]` 整组与 `.pick__row*` / `.note-preview*` / `.note-side` 样式；新增 `.note-detail*`、`.lockpath*`。
- `currentPath()` = 第 1 步方向 / 认下的号；`localStorage` 记的「上次用」只用来预选第 1 步的方向。
- 卡片气泡 `cardPath()` = 账号面板的方向 / 主页主人。

**实现同步**（`src/content/App.tsx` + `src/styles/sheet.ts`）
- 收笔记（笔记页、非「只收账号」模式）改成两步式：左 1 / 2 目录（`data-step-go`）、右窗格一次一步（两步都挂载、用 `hidden` 切，
  所以 `[data-title-preview]` 在第 1 步也能被读到）、底栏「上一步 / 下一步 / 归纳收藏」（`data-step-prev/next`、`data-capture-confirm`）。
- 第 1 步：身份（原样）+ 方向单选 + 新建领域/方向 + **账号备注 / 账号标签** +「只收这个号」。
  号已经收过时，默认方向 = 它现在住的方向，备注 / 标签预填已存的值 —— 不然空着一提交就把以前写的抹掉了。
- 提交：备注或标签有改动才先发一条 `kind:'account'` 的 CAPTURE，再发笔记那条；什么都没动就只发笔记（worker 本来就会把号挂上）。
  「下一步」不落库（原型里「下一步」会先收号；实现里改成最后一起收，避免回第 1 步换方向后号同时挂在两个方向下）。
- 只收账号的面板（主页 /「收藏这个账号」）保持原来的一张表，门禁里那几条（无标题预览 / 无标识段 / 按钮「收藏账号」/ 两栏）不变。

**门禁**：全量 `npm test` **21/21**。新增 / 改写的断言：
- 原型多屏 64/64：笔记归属锁定且无单选、第 1 步换方向后第 2 步跟着变、「回第 1 步改」、整段正文不截断 + 封面 ≥160、主页气泡锁在主人下面；
- 原型身份契约 22/22：没有 `name=pick` 的单选、两步盒子宽高相等；
- 真机闭环 42/42（+4）：两步盒子 960×800 相等、第 2 步 0 个单选且路径以「/ 蓝调小铺」（更正后的号）结尾、
  正文整段 + 封面 168、第 1 步写的账号备注真的落到这个号上且笔记挂在它下面；截图 `.workbuddy/live-flow-step2.png`。

**版本**：v0.6.3（manifest 同步）。

### 7.50 2026-11-26/27 六屏按大厂方法重做（v0.7 原型）+ 阅读器与跳转落到实现

**起因**：用户先指出阅读页的删除 / 换位置 / 跳转逻辑有问题，随后要求「以高级 UI/UX 专家身份，用成熟方法全面评估并重做所有原型」。

**共同规范**：新增 `prototype/DESIGN-SYSTEM.md`（评估方法：任务流 → 眯眼测试 → Nielsen 十条 → 格式塔 → Fitts → 文案 → 可达性 → 状态；
一屏一个实心按钮、控件只有 32/36 两档、8 点间距、按钮五层级、删除阶梯、自动保存、导航复用页签）。共享件进 `app.css` / `ui.js`：
`.btn--sm` `.btn--text` `.btn--danger-text` `.input--sm` `.chip-input`（描边 `--color-field`，过 3:1）、标签 32px、`UI.goManager` `UI.openOriginal` `UI.autosave`。
每屏专属样式在 `prototype/screens/<屏>.css`。前后对比截图在 `.shots/v07/`。

**六屏**：阅读页、侧边栏、管理页、收藏注入层、弹窗表、状态表全部重做（状态表是总负责人补做的：按钮 5 层级 × 6 态、两档高度基线、输入 / 标签态、
四个区域 × 四态、身份三结果）。阅读页：归档为主 + 撤销、删除在最末且先确认、去掉换位置下拉、批注自动保存、页签状态一行、无封面缩成色签。

**已落到实现**：
- `src/shared/download.ts`：`goManager(target)` 复用已开的管理页并定位（`?domain/direction/account/note/inbox`），`openOrFocusOriginal` 开着就切过去；
  阅读器、worker 右键「归纳」、「去整理」全部改走它；管理页入口读这些参数并选中。
- `src/reader/*`：按新原型重写 NoteView（归档 / 删除可撤销、自动保存、一行页签状态、只一个实心按钮），`readerOrder` 不再带归档的。

**还没落到实现**（原型已定稿，下一步）：侧边栏、管理页、收藏注入层的 `src/` 改造；把 `.toasts` / `.menu--float` / `.bulkbar` 定位从 `manager.css` 搬进 `app.css`
（侧边栏、阅读页目前各自补了一份）。

**门禁**：`npm test` 21/21（多屏 88/88、管理页交互 68/68、身份 22/22、阅读器 32/32、运行链路 131/131、真机闭环 42/42、设计体检 0 FAIL）。

### 7.51 2026-11-27 Hallmark 审计六屏 + 管理页改「树 | 笔记 | 检查器」

**记录**：完整审计在 `.hallmark/audit-2026-11-27.md`（before 截图 `prototype/.hallmark/before/`，点串改写清单 `.hallmark/reworded-63.tsv`）；A/B 线框稿在 `design/wireframes/manager-a|b.{html,png}`。要点：

- 机器层 Floor 0 FAIL / 5 WARN，判定深度 **polish**：gate 63 的「 · 」点串改了约 40 处、gate 16 去掉「下一步」的重复 Toast、
  gate 4 收藏弹窗去卡中卡（识别行改成一行）、gate 54 去眉题「按领域」、F18 `data-slot` 改名 `data-part`（不再被当图片槽渲染）、
  inject 页补 `?state=loading|unreadable` 两个态。
- `--kept` 复查：**0 FAIL / 0 REFLEX / 0 WARN / 1 WAIVED**；链接 26/27、字段 53/53、脚本钩子 48/48、标题 66/67（各 1 条记录在案）。
- 系统层：字号换 1.2 比例（阅读 16 / 界面 14 / 最小 12）、圆角换小红书站点实测值（16/20/8/999）、容器配方按角色分（井无边、纸带接触影、浮层才有边）。
- **管理页改成「树 | 笔记 | 检查器」三栏**：树卡与笔记栏是纸、检查器同列同骨架（主按钮在标题下、删除阶梯在底部）。
- 独立 finish review（子代理）：9 条 · 8 解决 · 1 部分（收藏弹窗固定高度是用户要求，第 1 步下方留白缩小未消除）。

**门禁**：`npm test` 21/21（多屏 91/91、管理页交互 68/68、身份 22/22、阅读器 32/32、真机闭环 42/42）。

### 7.52 2026-11-28 阅读并进管理页 + 侧边栏 / 注入层实现同步 + 浮层定位收进 app.css + v0.6.4

**起因**：阅读页作为单独一屏，跳过去再跳回来，人在管理页里核对树的时候是断的。这一轮把「读」并进管理页：
**中栏原地换这条的原文，左边的树、右边的检查器都不动**。原型已定稿并全绿；扩展侧的并轨还没做（见下）。

**原型**（`prototype/manager.html` / `manage.js` / `screens/manager.css`）
- 树与网格里所有笔记链接从 `reader.html?note=<id>` 改成 `manager.html?read=<id>`；中栏新增 `readview`
  （`data-readview`）：返回（「回到 花扑Huapu 的笔记」）/ 序号（第 1 / 4 篇）/ 封面 / 标题 / 作者行 / **整段正文** / 标签 / 数据，
  底部上一篇·下一篇带标题预告，`←` `→` 翻页、Esc 回网格。这里只放「别人的内容」，我的批注 / 标签 / 归属 / 页签 / 归档删除全在右栏检查器。
- `reader.html` 降级为**转发桩**（`?note=` → `manager.html?read=`、`?account=` → `manager.html?focus=`）；
  `prototype/reader.js` 与 `screens/reader.css` 删除，app.css 里整段阅读器样式删除。

**实现同步**（未提交轮，`npm test` 全绿后停在这里）
- `src/sidepanel/App.tsx`（+456）：侧边栏按重做后的原型同步；`src/content/App.tsx`：注入层补「正在认 / 认不出作者」两态、
  下一步在没认出作者前禁用；`src/manager/App.tsx`、`src/shared/LruBar.tsx`、`src/styles/sheet.ts` 跟随；`extension/` 五个产物重建。
- **还没落到实现**：扩展的阅读器还是独立页（`src/reader/` 在、管理页没有 readview）——原型已定稿，**下一步**。

**浮层定位收进 app.css**（7.50 记的最后一条遗留，本轮做完）
- app.css §27 新增唯一一份定位：`.menu--float`（fixed / z-dropdown）、`.bulkbar--float`（fixed 底部居中 / z-sticky）、
  `.toasts`（fixed 右下 / z-toast）+ `.toast__action`（含下划线与 hover / focus）。真的浮出的批量条才挂 `--float`
  （现在只有 manager.html），规格台里的样品留在文档流。
- 各屏只留自己的 delta：manager.css（批量条不换行、间距略大 + 窄屏贴边）、dialogs.css（样品的 flex / 圆角 delta）、
  inject.css（Toast 改顶部正中的摆位 delta）、side-panel.css（面板内 absolute 的 Toast 与批量条、`menu--float` 那份副本删掉——
  注意**侧边栏的批量条是面板内盖在底栏上，不是视口浮层，不挂 `--float`**）。
- dialogs.js 右键菜单演示文案「在阅读器里打开了这篇的批注栏」→「已打开这篇的批注栏（管理页右栏）」。

**门禁**：`npm test` **21/21**（管理页交互 76/76、多屏 81/81、管理页行为 61/61、侧边栏渲染 18/18、阅读器 32/32、
身份 22/22、真机闭环 42/42、真机装载 19/19、注入层入口 14/14、源码红线 47/47、设计体检 clean）。

**版本**：v0.6.4（manifest 同步）。

### 7.53 2026-11-28 阅读并进管理页落到实现（reader 入口退场）+ v0.7.0

**起因**：用户确认 §7.52 的原型「优化的挺好的，开工」——把「读」并进扩展管理页，独立阅读器页签退场。

**实现**（`src/`）
- `src/manager/store.ts`：`readNoteId` + `openRead`（同时把检查器切到这条，原型 `paintRead` 最后一步）/ `closeRead`；
  `readScrollRef` 记网格滚动位置；新增带「撤销」的 toast（检查器归档 / 删除用，原型 manage.js 同一条规矩）。
- `src/manager/App.tsx`：新增 **ReadView**（中栏原地读：返回「回到 <当前网格标题>」/ 序号 / 封面或色签 /
  作者行 / **整段正文** / 标签 / 上一篇·下一篇，`←` `→` 翻页、Esc 回网格，网格壳 `hidden` 切换、
  DOM 还在，回网格滚动位置还原）；**六个入口同一条路**（树笔记行单击、卡片双击 / Enter / Ctrl 点、
  卡片「阅读」、检查器「阅读」、最近收藏、账号卡清单）；地址栏 `?read=` pushState / popstate，
  浏览器后退=回网格、前进=回这条；树上点别的节点先回网格。
- **NoteInspector 接管原阅读器右栏全部职责**：TabSwap 页签块（三态 + 「写回标签页」）、
  「打开原页」升级成「页签开着就切过去」（`openOrFocusOriginal`，与侧边栏同一条路）、
  归档 / 删除带「撤销」回执（删除阶梯 = 立即删 + 可撤销，原型检查器同一条规矩）；
  「在插件内打开主页」退场（账号详情本来就在这一栏，原型账号卡没有它）。
- `src/manager/index.tsx`：`?read=<id>` 直链原地读；旧的 `?note=<id>`（侧边栏 / worker 的 goManager）同一条路。
- `src/sidepanel/App.tsx`：「阅读」不再开 reader 页签，改 `goManager({ noteId })`。
- `src/styles/sheet.ts`：新增 `rn-readview*` 一段（对齐 `prototype/screens/manager.css` 的 readview）+ Toast 位置。

**并轨（reader 退场）**
- `src/reader/` 整个删除；`vite.config.mjs` / `scripts/build.mjs` 改四个入口（BUILD_OK 文案同步）；
  `extension/reader/` 产物删除；`backToManager` 从 `download.ts` 删除（唯一使用者是阅读器）；
  TabSwap / tabs.ts 头注释里的「reader.html」改指管理页检查器。
- 不留转发桩：原型留桩是因为原型页之间有真实链接；扩展里 reader.html 的所有生产方（管理页 / 侧边栏）都已改道。

**门禁**：`npm test` **21/21**
- 新套件 **管理页阅读视图**（`tests/test-readview.cjs`，26/26，替代「阅读器行为」）：直链原地读、
  翻页计数与边界、色签与缺正文出口、读着时批注自动保存、页签三态 + 写回标签页、
  「打开原页」切过去、Esc / 浏览器后退前进、归档 / 删除撤销、六入口、零请求、无 chrome 降级。
- 管理页行为 61/61：Ctrl 点卡 / 树行 / 最近收藏 / 卡片「阅读」改断「中栏原地读」；
  账号卡断言去掉「在插件内打开主页」；handoff 断言改为「中栏 readview + 右栏检查器」分工。
- 运行链路 131：构建产物 5 → 4；「阅读器与管理页入口」静态断言改为
  「管理页承担阅读 + `?read=` 深链 + 侧边栏走 goManager」。
- 真机闭环 42/42、真机装载 19/19、侧边栏渲染 18/18、设计体检 clean 原样通过（真机闭环本来就没有 reader 步骤）。

**版本**：v0.7.0（功能 minor：产品少一个独立页签，阅读与整理合一）。

### 7.54 2026-11-28 树-pane 固定：点账号与点笔记树的位置一致 + v0.7.1

**起因**（用户截图反馈）：点账号和点开一条笔记时，左侧树的纵向位置不一致。根因：实现把中栏滚动放在了**整页**上
（原型宽屏是三栏各自内部滚），打开阅读时又无条件 `window.scrollTo(0, 0)` —— 页面一滚，吸顶的树就跟着改变锚定状态。

**改法**（收敛回原型 `prototype/manager.css` 的宽屏架构）
- sheet.ts 新增 `@media (min-width:87.5rem)` 定高 pane 块：`.rn-mgr-page{height:100vh;overflow:hidden}`（flex 列，
  顶栏 / 次栏 / 提示条 / LRU / 页脚 `flex:none`），`.rn-mgr{flex:1;align-items:stretch;overflow:hidden}`，
  树列 / 检查器 / 中栏 / 收纳箱 `position:static;overflow-y:auto;overscroll-behavior:contain`。
  **页面本身不滚，树-pane 是固定盒子** —— 读哪条、关掉、中栏滚动、翻页，树都不动。窄屏（<87.5rem）维持整页滚动（原型同款分界）。
- `App.tsx`：滚动读写改为「pane 或页面」双模式（`notesScroller()` 优先 #rn-notes 自滚，回退 window）；
  `revealReadviewHead()` 只在阅读视图顶端被顶出可视区时**滚最小量**把它露出来，替换原来的无条件 `scrollTo(0,0)`
  （打开 / `←→` 翻页 / popstate 三处同改）；保存与还原走同一个容器。
- 门禁：管理页阅读视图 26 → **28/28**，新增「宽屏定高 pane：换一条读 / 关掉 / 中栏滚动，树-pane 一动不动」
  （1500×900 下树卡 top 四态全等）与宽屏零请求两条。

**版本**：v0.7.1（交互修正 patch）。

### 7.55 2026-11-28 树改吸附左侧的通高 rail，滚轮修回来 + v0.7.2

**起因**（用户截图反馈，两条）：① 树的滚轮不见了，滚不下去；② 树没按原型做——应该吸附在屏幕左侧的固定位置。

**根因**：§7.54 的定高 pane 里，树-pane 仍是 `display:grid`（QuickAdd / NavCard / RecentsCard 三行），
行高压力把 `.rn-nav{overflow:hidden}` 压成裁剪点（467px 高装着 1327px 内容）——树-pane 的
`scrollHeight === clientHeight`，滚轮自然消失。

**改法**（全部在 ≥87.5rem 的 pane 块内，窄屏不动）
- `.rn-mgr{grid-template-rows:minmax(0,1fr);padding:0;gap:0;max-width:none;margin:0}` ——
  行高锁死、三栏贴边（`margin:0 auto` 忘了归零，第一轮树离左缘 47px，门禁抓回来）。
- 树-pane 改**块级自身滚**：`display:block;overflow-y:auto;padding:12px 12px 16px;
  border-right;background:paper-2` —— 内容自然撑出滚动条，不再有可被压缩的 grid 行；
  子卡间距用兄弟 margin。检查器 `.rn-inspnote` 同改块级（flex gap 换兄弟 margin）。
- 账号 / 分类卡 `.rn-mgr__account` 去圆角、只留左缘描边，成为右侧 rail；中栏 pane 自带 16/24 内边距。
- 门禁：管理页阅读视图 28 → **29/29**，宽屏视口压到 520 高让树真溢出，新增
  「树吸附屏幕左侧、通高 rail，滚轮回来了」（flushLeft / 通高 / scrollH>clientH / scrollTop 生效 四断言）。

**版本**：v0.7.2（交互修正 patch）。

### 7.56 2026-11-28 生成 AI 任务：技能模板进插件（AI 不进插件）+ v0.8.0

**起因**（用户提案）：用插件时想做一些 AI 才好做的事——重新分类账号、归纳领域、起标签……
方案：**任务 = 技能模板 + 用户写的自然语言 + 数据快照**，打包成文件交给用户自己的 AI 工具去跑；
AI 只操作导出的 JSON，改完走「数据 → 导入 JSON」回灌（过 validateBoard）。
**D3「扩展内不做 AI」（M9 先不做）没有被推翻**：扩展自己不调任何 AI 接口、不发任何请求（R5 原样），
AI 运行在用户自己的工具里、由用户亲手交出文件。

**实现**
- `src/shared/aitask.ts`（真相源）：`buildAitaskBundle(board, task, now)` 产出两个文件——
  `红笺-AI任务-<日期>.md`（SKILL 格式：frontmatter + 数据结构文档 + 七条规则 + 输出契约 + 「本次任务」原文）
  和 `红笺-数据-<日期>.json`（完整 board 快照，与「导出 JSON」同内容）。
  规则钉住边界：允许改（名字 / 归属 / tags / annotation / starred）、不许改（一切 id / href / title / tabTitle /
  cover / body / postedAt / savedAt / profile 含 stats 快照）、不许发明、动结构必须同步冗余字段、
  **删除类动作默认不做**（只出建议清单）、输出完整 board 不是 diff、不需要也不应该访问任何网站。
  预设起点 4 个：重新分类 / 起账号标签 / 统一命名 / 找重复收藏。
- 管理页「数据」菜单加「生成 AI 任务…」，弹窗 = 预设 chips + 任务 textarea + 说明 + 「下载任务包（2 个文件）」；
  没写任务时下载锁着。原型同步（`prototype/manager.html` 菜单项 + `data-dlg-aitask` 弹窗、
  `prototype/manage.js` 镜像模板与接线）——原型就是规格。

**门禁**：`npm test` **21/21**
- 运行链路 131 → **136**（+5）：文件名带日期、数据快照 JSON 往返与原树一致、任务原文嵌进「本次任务」、
  边界与输出契约文案钉住、预设 ≥4 互不相同。
- 管理页行为 61 → **66/66**（+5）：菜单进来弹窗、预设填充解锁、清空回锁、下载两个文件
  （Blob 下载桩记文件名与内容，`blob.text()` 异步要等一拍）、快照就是当前树、下载后弹窗收起。

**版本**：v0.8.0（功能 minor：新能力——把树数据安全地交给外部 AI 整理）。
改过的断言都是「钉了旧文案 / 旧结构」的那种，改成钉行为（如删领域要打出领域名、统计区不出现平台数字、阅读器经 goManager 去管理页）。

### 7.57 2026-11-30 账号/分类动作区补齐 + 按钮实体化 + v0.8.2

**起因**（用户三条反馈）：① 账号的删除功能找不到在哪；② 按钮不够明显、看起来和文字一样；
③ 重新设计原型再加到实现里。排查发现这全是**实现漂移**：原型 `manager.html` 的账号/分类页脚
早就有「改名 / 归档 N 篇 / 删除账号…（danger）」三件套（`data-account-archive` / `data-account-delete` /
`data-scope-archive` / `data-scope-delete`），实现里一个都没做——删除只在右键菜单里，而右键是隐藏交互。

**实现**
- `src/manager/App.tsx`：`AccountCard` 动作区补「归档 N 篇」（quiet）+「删除账号…」（danger）；
  `ScopeCard` 新增「动作」区（归档 N 篇 + 删除领域/方向…）。删除走 shell 既有 `DeleteDialog`
  （打出名字才解锁，`select(null)` 清理），不新造轮子。danger 按钮永远在一组最末（DESIGN-SYSTEM §2）。
- `src/styles/sheet.ts` 按钮实体化（用户诉求②，对齐原型 `app.css` 并加强）：
  `--quiet` 从「透明底 + 灰字」改成 **paper 底 + ink 字 + 600 字重**（现在一眼是按钮）；
  主按钮加 `--rn-shadow-raised` 与按压位移，hover 由 brightness 改为变 ink（原型同款）；
  `--danger` 实体化（paper 底 + 红描边红字，hover error-soft）；新增 `--danger-text`（补齐原型四级）；
  统一 `:focus-visible`。
- 原型同步（`prototype/manager.html`）：账号/分类页脚的「改名 / 归档」`btn--text` → `btn--quiet`、
  「删除…」`btn--danger-text` → `btn--danger`——检查器动作区的删除必须是看得见的描边按钮，
  `danger-text` 只留给列表底部（DESIGN-SYSTEM §2 的分级）。
- 门禁 +2（管理页行为 66 → **68**）：账号卡动作区有归档/删除入口；删除账号弹「打出名字」确认框
  并写明连带篇数。测试收尾用 `[data-dlg-close]` 而不是 Escape（Dlg 无全局 Esc 处理，焦点不在
  输入框时 Esc 无效——真机上输入框 autoFocus 所以没问题）。

**门禁**：`npm test` **21/21**（管理页行为 68/68）。

**版本**：v0.8.2（patch：修复实现漂移 + 按钮可点性，无新能力）。

**背景**（同一天早些时候的数据事故，详见记忆 `unpacked-ext-id-pinned`）：用户 11-28 移除扩展时
Chrome 物理删除了存储目录，11-30 靠卷影副本 ShadowCopy9 救回（2 领域/17 账号/3 笔记），
manifest 已加 `key` 钉死扩展 ID（dmjlcbhp…），数据库已换进 Profile 3 / Profile 4 两个档案；
备份在 `F:\recovery-rednote\`。**规则：更新红笺只用「重新加载」，永远不点「移除」。**

### 7.58 2026-11-30 左栏「内容导航」重做 + v0.8.3

**起因**：0.8.2 之后用户仍指着截图说左栏这块「UI 不怎么好看」（红框圈住「回到全部 / 快速添加账号 /
内容导航」这一带）。回头查发现是 0.8.2 按钮改动的**副作用 + 旧结构的残留**三件事叠在一起：

1. 0.8.2 给主按钮加了 `--rn-shadow-raised`，但 `.rn-btn--text` 没显式清掉阴影 ——「回到全部」这类
   文字按钮带着投影，看着像输入框/浮块而不是可点文字。→ `--text` / `--danger` / `--danger-text`
   统一 `box-shadow: none`。
2. 标题区是两个块（标题 + 计数 一行、动作 一行），加上一条「领域/方向/账号/笔记」图例说明，
   竖向很占地方，且图例是给色块做注释的，树本身已经靠缩进和字号区分层级，属于冗余。
   → 标题与计数合成**一行 baseline 行**（`篇`/`个账号`/`个方向` 用 `·` 分隔符），图例整块删掉。
3. 「快速添加账号」是常驻 `<details>` 折叠条，「全部收起」动作被甩在页脚、「整理树」也在页脚，
   功能散在两处。→ 按原型 `navigator__tools` 重排成**一条 32px 工具行**：
   `＋ 添加账号 | 新建方向 | ……gap…… | 整理树 | 全部收起`，全部是真按钮（`rn-btn--quiet --tiny`），
   页脚只留状态（`N 个账号挂在树上` / `拖动分隔条可调栏宽`）。

**实现**
- `src/manager/App.tsx`：`NavCard` 头部改单行；新增 `rn-nav__tools` 工具行与 `adding` 状态
  （「添加账号」按钮 `aria-expanded` 切 QuickAdd）；删 `rn-nav__legend`；页脚去掉 `data-organize`；
  树列里常驻的 `<QuickAdd />` 移到工具行下面按需展开。
- `src/manager/shell.tsx`：`QuickAdd` 从 `<details>/<summary>` 改成内联 `<form>`，
  三列 grid（输入 `1fr` / 方向 `120px` / 添加按钮 `auto`），标签用 `visually-hidden`（占位符已说清），
  下面一行小字提示（失败态复用同一行 `role="status"`）。
- `src/styles/sheet.ts`：新增 `.rn-nav__tools` / `.rn-nav__tools-gap` / `.rn-quickadd__row` /
  `.rn-quickadd__hint`；删除 `.rn-nav__actions` / `.rn-nav__act` / `.rn-nav__legend` / `.rn-legend__item` /
  `.rn-quickadd__icon` / `.rn-quickadd__form`。
- 顺手修：0 篇账号展开时不再画那口空「笔记井」（空 `<ul role="group">` 只剩一条描边灰条，像坏控件）——
  `{aOpen && accountNotes.length > 0 && ...}`，没笔记时行尾预览已经说清了。
- `tests/test-manager.cjs`：快速添加的用例改成先点 `[data-add-account]` 再等 `[data-quickadd-url]`。

**门禁**：`npm test` **21/21**（管理页交互 76/76、多屏交互 81/81、管理页行为 68/68、
设计体检仅出图无新增判据失败）。

**版本**：v0.8.3（patch：左栏信息架构收敛 + 按钮投影泄漏修正，无新能力、无数据结构变更）。

### 7.59 2026-11-30 原型×实现逐屏复核（重点是实现）+ 修掉 9 个真缺陷 + v0.8.4

**起因**：用户要求「再检查一下原型和开发的实现，重点是实现。细致检查并验证」。做法不是再读一遍代码，
而是三路并进：① 原型 `data-*` 钩子逐屏映射到 src；② 三个只读子代理分别审管理页 / 侧边栏+阅读 /
注入层，逐条给出原型文件行号与实现文件行号；③ 行为探针（puppeteer，file:// + chrome stub）把坏数据、
半坏数据、每个可见控件都真点一遍。钩子名对不上的**一律只算线索**（大量 `data-demo-*` / 改名），
只有「能力真的不在」或「点了没反应」才记缺陷。

**查到并修掉的真缺陷**

1. **坏数据被当成空树显示**（最严重，对已经丢过一次数据的用户是最坏的说谎）。
   `readBoard()` 把所有异常吞成 `emptyBoard()`，界面于是说「这棵树还空着」。
   → `storage.ts` 新增 `loadBoard(): BoardLoad`（`empty | ready | corrupt | failed`），
   管理页 store 加 `phase`（loading / empty / error / ready）与 `repoll`；
   NavCard 与 NotesColumn 按原型 `states.html §4` 渲染四态：骨架 / 「还没收任何东西」+ 先放进收纳箱 /
   「数据没读出来 · 本机存储这次没有应答，你的数据没有丢」+ 再读一次 + 导出备份（原样导出存储原文）。
2. **半坏的树直接白屏**。`validateBoard` 只校验 version + 两个顶层字段，深层 `directions/accounts/noteIds`
   缺了就让渲染层抛 `r.accounts is not iterable`。
   → 新增 `sanitizeBoard()`：认不出是树的照旧拒收；认得出但内部残缺的**补空、丢掉指向不存在笔记的 id**，
   一行都不少地交给 React。行为探针复跑：半坏树 3 行照常渲染，零 pageError。
3. **首屏闪一屏空树**。读取还没回来 store 就是 `emptyBoard()`。→ `phase='loading'` 出骨架
   （`.rn-nav__skel` / `.rn-notecards--skel`），不再先闪空态。
4. **注入层「记个笔记」和主页网格角标是死控件**。`NotebookPop` 只在 `page.kind === 'unknown'`
   分支渲染，笔记页 / 主页收到 `CONTEXT_NOTE` 后写入 `notebookReq` 又被丢掉，`App` 声明了 `notebook`
   却从不读。→ `App` 末尾统一挂 `props.notebook`，任何页面都能弹。
5. **网格角标的气泡能任意改归属**（违反「笔记默认归这个号」）。→ `NotebookRequest` 增加
   `viaCard/cardPath`，角标来的气泡把账号名与落点都锁成主页主人（`readOnly` + 只读路径行）。
6. **同一屏两颗同义入口**。作者行入口在视口里时右下角浮标照挂。→ `showFab = !ready || !(inlineFlow || inlineRect)`，
   入口随作者行滚出视口、或这一页没有作者行，才由浮标顶上（原型 `.fab:not(.is-shown)`）。
7. **收号换方向会在两个方向各挂一份**。`capture()` 只在新方向 find-or-create，旧方向那份不动；
   `accountDirty()` 也不看 `chosen`。→ capture 里把该号在别的方向的节点摘掉（笔记留在原方向）。
8. **删除策略与原型相反**。原来单条笔记 / 账号 / 方向 / 批量全要手打名字，且没有「改成归档」出口。
   → 只有「整个领域」要打字；其余一步确认，并给 `改成归档`（可说「没收：已归档，全部收藏里还在」）；
   批量删除顺带把选中的分支一并删掉（以前只摘笔记，树上留一排 0 篇空账号）。
9. **搜索的语义错**（三条）。① 只筛网格不筛树；② 被当前选中的号收窄；③ 在「全部收藏」段点树节点不回切。
   → 搜索变成全库（原型 `visible()` 有 query 时忽略 filter），`treeMatch()` 同时筛树并强制展开命中分支，
   无命中给「树里没有匹配的分类或账号」；`segment` 从组件本地状态搬进 store，`select()` 时归位「这个分类」。
   「我标注过的」也改成全库（原型不调 `inScope`）。

**顺带对齐的实现**（都按原型）
- 「加标签」对话框：勾选结果 = 最终集合（`setTagsOfNotes`），取消勾选真的会去掉，全去掉就清空。
- 账号卡：批注 `onBlur` 自动保存 + 状态文案（「正在存… / 已存在本机」），标签点 × / 回车立刻落库；
  新增 `换方向…`；「归档 N 篇」只归档**当前方向**下的（原型 `accountFacts.here`）。
- 分类概览：新增 `改名…` 与 `在这里新建方向…`（父级预选当前领域，不再默认落到第一个领域）。
- 阅读视图：展示「记下时划的这一段」引文（`SavedNote.quote`，与批注分开存）；缺失正文文案不再多出
  「（或者是旧数据）」。
- 导入：`数据 → 导入 JSON` 改成弹窗，选文件之外可直接粘贴（AI 回灌的常见姿势）；读文件的内容也写进粘贴框。
- Esc 优先级：清搜索 → 退整理 → 清多选（以前只在搜索框有焦点时才清词）。
- 侧边栏：`在管理页打开` 改成「在管理页定位」（带 domain/direction/account，不再和「阅读」走同一条路）；
  搜索框加清空按钮（并关掉浏览器原生 X）；「全部收起」收所有层且文案往返；筛选改成收行不是变淡，
  筛选无命中给「都归档了 / 还没有写过批注的笔记」+ 看全部；Esc 在文档级清词；「最近」不再列归档。
- `LruBar`：关掉自动休眠后手动休眠按钮仍可点（两者无关）。
- 注入层：`identity` 增加「你改过 / 原识别为 X」状态；记笔记回执带「第 N 条」与「批注已带上」；
  面板关闭后焦点还给入口；Esc 在 document 上兜底（焦点被 Tab 出对话框时也能关）。

**没改、但已记下的差异**（原型有、实现没有；都不影响「能不能用」，下一步再做）
- 键盘模型：管理页树 / 网格没有 roving tabindex 与 ↑↓/Home/End/←→；右键菜单不接 Shift+F10 也不聚焦首项。
  侧边栏同样缺行菜单 / 多选条 / 五个对话框（代码注释与门禁都把它当有意收窄，需产品确认）。
- 全局撤销（⌘Z + 每个动作的「撤销」回执）：只有检查器归档/删除有回执。
- 阅读视图 `data-read-stats`（收藏那天页面的 ♡/收藏/评论）：数据模型没有字段，属于新增采集，需另行决定。
- 卡片 `⋯` 可见入口、⌘ 点击新开标签（现在是原地读）、节点页签绿点、树面包屑可点、空态面包屑收窄栏宽、
  设置里的「超出时关闭」策略、网格上方的 `新收藏的在前` 说明。
- 注入层：第 1 步缺标签页标题预览、第 2 步缺话题标签行、入口样式仍是硬编码色（只量了高度）。

**门禁**：`npm test` **21/21**。管理页行为 68 → **72**（新增：搜索全库、搜索筛树、坏数据四态、
半坏树不白屏、单条/批量删除一步确认、账号批注自动保存）；运行链路 136 → **137**（新增收号换方向不重复、
半坏树整理不抛错）。

**版本**：v0.8.4（patch 名义，实质是一批缺陷修复 + 数据健壮性；无数据结构破坏性变更，旧数据照常读）。
