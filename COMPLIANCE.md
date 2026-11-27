# 合规红线 · 可执行版

> 这份文件存在的理由：红线如果只写在文档里，第一次赶工就会被越过。
> 所以每一条红线都尽量配一个**能失败的命令**。
>
> 上一级依据：需求文档 §1.5（定位澄清）、§3.4（风险矩阵）。本文件只做一件事 —— 把那些话变成断言。

## 0. 一句话定位（不能漂移）

**本地标签页管理器，不是爬虫。** 我们只读用户自己已经打开、已经渲染的页面，从不代替用户向平台发起请求。

判断任何新功能该不该做，只问一句：

> **这个动作，是在"整理你已经在看的东西"，还是在"替你去平台拿东西"？**
>
> 前者可以做，后者不做。没有第三类。

---

## 1. 六条硬红线

| # | 红线 | 为什么不能让 | 怎么验证 |
|---|---|---|---|
| R1 | 无「一键采集 / 批量抓取 / 导出全部笔记」入口 | 一旦有，产品性质就变了；这是竞品与我们的分界线 | 代码评审 + UI 文案扫描 |
| R2 | 无定时器、无后台轮询、无自动翻页 | "自动" = 产生非人类访问特征，这是被风控认出来的第一特征 | `test-invariants.cjs` |
| R3 | 不逆向接口签名（`x-s` / `x-t`）、不模拟下载 | 碰签名 = 从"整理"跨到"抓取"，且签名随时会变，维护成本是黑洞 | 代码评审（出现 `x-s`/`x-t`/`sign` 即拒） |
| R4 | 只读 DOM 已渲染内容；页面内联数据仅作兜底 | 决定了"平台侧不可见"这个结论是否成立 | `test-probe-safety.cjs`（请求数 = 0） |
| R5 | 数据 100% 本地，零上传 | 合规叙事的地基；也让"删掉扩展"成为一个干净的退出 | `manifest.json` 无 `host_permissions` 之外的网络域 |
| R6 | 产品名 / 描述 / 文案不出现「采集 / 爬取 / 批量 / 抓取」 | 审核与观感的第一道门 | `test-invariants.cjs` 扫文案 |

补充两条来自 §3.4 的边界（不是红线，但要知道）：

- **不代管登录态、不碰 Cookie**（`manifest` 不申请 `cookies` 权限）
- **不上架 Chrome Web Store**（D1）：不上架只影响分发，不影响能力 —— unpacked 加载拿到的 API 完全一样

---

## 2. 账号污染风险：为什么"零请求"就等于"零污染"

你担心的是对的那个点。先把机制说清楚，再谈怎么保证。

平台侧能标记一个账号的输入只有三类：

| 输入 | 我们碰不碰 | 后果 |
|---|---|---|
| **网络请求**（含频率、UA、指纹、签名） | ❌ 完全不发 | 平台在服务端**看不到我们** |
| **页面内的行为事件**（点击、滚动、输入） | ❌ 不模拟 | 不会产生"非人类行为"特征 |
| **Cookie / 登录态** | ❌ 不读不写 | 不会触发登录态异常 |

**结论**：因为服务端收不到任何由我们发起的请求，所以在平台的账号风险模型里，**这个扩展不存在**。

这不是话术，是 `test-probe-safety.cjs` 在测的东西：

```
运行期：探测期间对外请求数 = 0（服务端收不到任何东西）   PASS
运行期：DOM 变更数 = 0（连一个属性都没碰）              PASS
运行期：没写任何存储                                   PASS
运行期：不跳转、不改标题                                PASS
```

### 2.1 但有三件事会破坏这个结论，必须防

| 风险动作 | 为什么危险 | 我们的规矩 |
|---|---|---|
| 在 `content script` 里"顺手"预取下一页 / 补全封面 | 这就直接产生了平台可见的请求 | **任何 `fetch`/`XHR` 出现在 content script 里 = 代码评审直接拒** |
| 用 `chrome.tabs.discard` 之外的激进手段省内存（如批量关闭后重建） | 重建页面 = 重新发请求 | 只用 `discard`（休眠），**绝不 close** |
| 收藏时去"校验链接是否有效" | 一次 HEAD 请求就是一次平台可见的访问 | 不校验。链接存原文，失效就失效 |

第三条要特别记住：**"顺手校验一下"是最容易越线的地方**，因为它感觉是在做好事。

### 2.2 关于读取 `__INITIAL_STATE__`（决策 D5）

它是页面 HTML 里内联的 JSON，读它**不产生请求**，所以在"账号污染"这个维度上和无害的 DOM 读取完全等价。

但它确实越过了"只读可见文本"的字面表述，所以：

- 仅作**兜底**，身份三件套仍然优先从 `a[href*="/user/profile/"]` 这种可见结构里取 —— ⚠️ **2026-11-14 22:17 例外（用户拍板 B）**：账号主页 `/user/profile/<id>` 改为 `user.userPageData._rawValue.basicInfo` **优先**，DOM 做交叉校验；笔记页维持原样。这是按页面类型分流，**不推翻 D5 主体**（存档 `TASK.md §14.3`）
- 隐私说明里如实写：*读取页面自身内联的公开数据，不发任何网络请求*
- **绝不**用去读 token / 签名 / cookie 类字段（`xsecToken` 这类字段即使出现在 `state` 里也不取）
- **2026-11-14 实测补记**：`probe-xhs.js` v2 的 `WANT` 列表太宽 —— `__INITIAL_STATE__.user.userInfo` 里的 `redId` / `nickname` / `desc` / `userId` 被打进输出（1073 条命中里前 24 条还是 ICP 备案噪声）。这些是**登录用户自己**的身份字段，既不是笔记作者的，也不该被回传。T2 收敛：state 扫描跳过 `user.userInfo` 与 `global.appSettings`，只取 note 子树里与当前笔记相关的字段；**任何登录态身份字段一律不进输出**。脱敏样本见 `prototype/.hallmark/fixtures/xhs-note-real-20261114.json`。
- **2026-11-14 账号主页二次实测（T1 完成）**：`user.userInfo` 的登录用户 PII **第二次**被打出（`hitCount: 277`），确认是系统性缺陷而非偶发；`headerHtml` 字段还带整段 header HTML 与 base64 logo，纯噪声且体积大。**T2 输出卫生三条硬规则**：① state 扫描跳过 `user.userInfo` 与 `global.appSettings`，规则要落进 `probe-xhs.js` **本身**而不是只写在文档里；② 移除 `headerHtml` 输出；③ `xhsId` / `ipLocation` 的文本匹配要定精确边界（实测把「小红书号」和「IP属地」黏成一串），改用 `user.userPageData.basicInfo` 的结构化值。正面证据：`__INITIAL_STATE__.user.userPageData._rawValue.basicInfo` 是账号主页专属、**不含登录态**的干净作者分支，与 `user.userInfo` 分属不同子树，可做白名单读取。两份样本全程零请求、零 DOM 变更，被动读取的定位成立。样本见 `prototype/.hallmark/fixtures/xhs-profile-real-20261114.json`。
- **2026-11-14 10:40 落地确认**：三条硬规则已**真正写进 `probe-xhs.js` v3**，不再只是文档要求 —— `SKIP` 跳过 `user.userInfo` / `global.appSettings` 等登录态分支；输出移除 `headerHtml`；`xhsId` / `ipLocation` 分别精确捕获（DOM 优先、`user.userPageData.basicInfo` 兜底），不再黏成一句。另加 `identity`（L0 URL / 锚点实例数 / L1 容器 / `confirmed: false`）与 `interactionBar` 两块诊断输出，`verdict` 不再假报「DOM-first 可用于身份三件套」。`test-probe.cjs` 从 12 项扩到 **17 项**（含模拟主页验证拆分与 PII 隔离），并做过真实落盘破坏性验证：塞回 `headerHtml` + 清空 `SKIP` → 15/17 rc=1，还原后字节一致。零副作用仍由 `test-probe-safety.cjs` 9/9 守着。

- **2026-11-14 22:17 补记：D5 例外已获批准 + L2 笔记页实测**：用户拍板 **B**，账号主页允许单独走 `__INITIAL_STATE__` 优先（DOM 交叉校验，不一致则降级待确认、不落库），笔记页仍「DOM 为主、state 兜底」。同轮第三份真实样本 `prototype/.hallmark/fixtures/xhs-notedetailmap-real-20261114.json` 证明 `note.noteDetailMap` **容器可达**（URL noteId 精确命中）但 `n.user` 不存在 → **作者字段未定位**，未定位前不得写进 `extract.ts` 判据或作为身份证据。`mapKeys=4` 说明 state 缓存多条笔记，**禁止取 map 首条**（会串到别的笔记作者）。该次探测依旧：零网络请求、零 DOM 变更、零存储写入、不回传任何昵称 / 小红书号 / 头像 / 正文，跳过 `user.userInfo` 与 `global.appSettings`，不取 `xsecToken` 一类字段。隐私说明措辞不变：*读取页面自身内联的公开数据，不发任何网络请求*。白名单读取范围收紧为：账号主页 `user.userPageData._rawValue.basicInfo`；笔记页 `note.noteDetailMap[<urlId>].note`（**待下探确认作者字段位置**）。由 `prototype/.hallmark/test-l2-contract.cjs` 守着。

- **2026-11-14 22:54 补记：作者字段定位后的白名单收紧 + T2 落地**：第四份真实样本 `prototype/.hallmark/fixtures/xhs-noteauthor-real-20261114.json` 证明 `note.noteDetailMap[<urlId>].note.user` 含 `userId / nickname / avatar` 与一个 **token 类字段**，另 `innerKeys` 里也有同类字段。按本节「绝不读取 token / 签名 / cookie 类字段」的约束，提取层采用**白名单驱动**：`src/content/extract.ts` 只挑身份三件套，白名单外的键连碰都不碰，源码里也不写 token 字段字面量（顺带避开 `test-invariants.cjs` 的 R3 签名红线）。`title / desc / imageList / atUserList / interactInfo` 等一律不读 —— 与身份无关，且他人列表可能含 PII。**白名单读取范围**收敛为：账号主页 `user.userPageData._rawValue.basicInfo` 的 `nickname/redId/ipLocation/desc`；笔记页 `note.noteDetailMap[<urlId>].note.user` 的 `userId/nickname/avatar`。`hasOwnProperty` 精确索引、绝不回退首条；登录态身份分支绝不读取；`identity.confirmed` 恒为 false（D6）。判据模块是零依赖纯函数，不碰 `window / document / chrome`、不联网、不写存储、不注册事件；红线扫描已把 `src/` 纳入（`test-invariants.cjs` 当时 13/13；2026-11-15 起 27/27，连三个构建产物一起扫），不留门禁盲区。全程仍零请求、零 DOM 变更、零存储写入，隐私说明措辞不变：*读取页面自身内联的公开数据，不发任何网络请求*。

### 2.3 2026-11-23 口径变更：实际画面（封面图 + 正文）进本地

**谁改的、为什么改**：用户在验收原型时明确要求「插件里要有实际画面」，并选定
「按原型全恢复」—— 插件内阅读器与账号主页要显示封面图与正文，而不是只列本地事实。
这条要求与本节原先「正文 / 图片列表一律不读」的口径直接冲突，因此**由用户拍板改写**，
不是实现层自行放开。

**改了什么**

| 项 | 之前 | 现在 | 边界 |
|---|---|---|---|
| 笔记正文 | 一律不读（`desc` 白名单外） | 收藏那一刻取页面**已渲染**的可见正文，存 `SavedNote.body` | 只存不检索：搜索仍只扫标题 / 账号 / 批注 / 标签 |
| 封面图 | 一律不读（`imageList` 白名单外） | 取 `imageList` 第一张 http(s) 绝对地址，存 `SavedNote.cover` | 不补全、不预取、不翻页拿更多图；相对地址一律丢弃 |
| 账号主页资料 | 主页资料只用于身份判定 | 小红书号 / IP 属地 / 简介 / 主页地址一起存进 `AccountNode.profile` | 一律来自页面上写着的那几行；粉丝 / 获赞等平台数字见 §2.4（2026-11-23 由用户改口） |

**对「零污染」结论的影响（如实写）**

- **接口请求仍然是零**：正文与封面来自页面自己的内联数据与已渲染 DOM，扩展没有新增任何 `fetch` / `XHR`，
  `test-invariants.cjs` 继续在源码层拦。
- **多出一类外部请求：封面图**。打开插件页时，`<img src=...>` 由**浏览器**去图床取图 —— 这与打开任何网页没有区别，
  但它是平台侧可见的图片请求。门禁 `verify-live-flow.cjs` 现在把它单列一行 INFO 并纳入白名单断言
  （「除宿主页 / favicon / 封面图以外零对外请求」），不藏在「零请求」这句话里。
- **正文会落进 `chrome.storage.local`**：`SavedNote.body` 只在本机。导出的 JSON / Markdown 不含正文
  （`toMarkdown` 仍只写标题与批注），删除扩展即连同这批内容一起消失。

**仍然不许碰的东西（未变）**

`xsecToken` 一类会话 / 签名参数、`atUserList` 等他人列表、登录态分支（`user.userInfo` / `global.appSettings`）、
Cookie、任何接口签名。`test-runtime.mjs` 继续把这几个字段塞进输入并断言输出干净。

**这条口径要不要再改回去？** 只有用户能改。若要回到「零图片请求」，正确的做法是把封面换成
`chrome.tabs.captureVisibleTab` 的本机截屏（需要先改权限白名单），而不是静悄悄地把正文与封面从白名单里删掉。

### 2.4 2026-11-23 口径变更：主页那一行的平台数字（关注 / 粉丝 / 获赞与收藏）

**谁改的、为什么改**：用户在验收工作台时要求「采集的时候，以及工作台展示，应该要可以展示账号的粉丝数量、
笔记数量什么的这样主页账号可以采集到的数据」。这与 §2.3 表格里「粉丝 / 获赞等平台数字仍然一个不抄」的旧口径
直接冲突，因此**由用户拍板改写**，不是实现层自行放开。

**改了什么**

| 项 | 之前 | 现在 | 边界 |
|---|---|---|---|
| 主页平台数字 | 一个不抄 | 主页那一行写着的「15关注 251粉丝 1万获赞与收藏」抄进 `AccountNode.profile.stats` | 只在用户**自己打开着那张主页**的那一刻读；不导航、不刷新、不发请求；数字原样保存（`1万` 就是 `1万`），不换算、不推算 |
| 展示位置 | — | 工作台账号卡「主页上写着的数字」一块 + 树上的账号行尾 + 阅读器账号页 | 与「本地事实三格」视觉上分开，并标注「当时记下 / 不是实时值」 |
| 身份判定 | 只认昵称 / 小红书号 / 头像 | 不变 | 平台数字**不参与**身份判定，`extract()` 的三件套契约一个字没改 |

**数据从哪来（两条路，都是零请求）**

1. **已渲染 DOM**：主页身份区的 `div.user-interactions`，即用户眼睛能看到的那一行；容器名变了才退到
   「整页文字里含『粉丝』的那一段 ±24 字」，绝不把整页正文当来源（`src/content/dom.ts` 的 `profileStats()`）。
2. **页面内联数据兜底**：`__INITIAL_STATE__.user.userPageData.basicInfo` 里的 `follows` / `fans` / `likes`，
   只认这三个键；同一份内容，仍然零请求（`src/shared/page-fields.ts`）。

**对「零污染」结论的影响（如实写）**

- **接口请求仍然是零**：读的是当前页已经渲染的那一行与其内联数据，没有新增任何 `fetch` / `XHR`。
- **多了一类「平台侧可见的统计快照」落进本机**：这是本轮唯一的实质变化。它的风险不是被平台看见（读的是本地页面），
  而是**数字会过期**——所以界面上必须写清「那天的数字」，且不提供任何自动刷新。
- **不做的事**：不为填这一格引导用户去打开主页；不在笔记页抓同作者的数字；不做涨粉趋势 / 榜单 / 对比；
  不把数字写进导出的 Markdown（`toMarkdown` 仍只写标题与批注）。

**仍然不许碰的东西（未变）**

`xsecToken` 一类会话 / 签名参数、`atUserList` 等他人列表、登录态分支（`user.userInfo` / `global.appSettings`）、
Cookie、任何接口签名。`test-runtime.mjs` 额外断言：`basicInfo` 里除三格之外的其他键（如 `fansGrowth`、
内部标签）即使存在也不回传。

### 2.5 2026-11-24 界面对宿主页的影响：「不碰 DOM」改成「只往平台那一排插自己的一颗按钮」

**谁改的、为什么改**：用户问「只能做到这种悬浮的效果么？不可以做到嵌入页面的效果么？」。此前入口是
`position: fixed` 的浮层，按坐标贴到平台「关注」旁边 —— 它不参与页面排版，作者行一窄就压住头像和昵称，
而且永远「浮」在内容之上。原型里这颗按钮本来就是作者行的兄弟节点，所以现在改成**真嵌进去**。

**改了什么（只此一处，且都留在自己的 Shadow 树里）**

| 项 | 之前 | 现在 | 边界 |
|---|---|---|---|
| 行内入口的挂载 | `position: fixed` 浮层，坐标贴锚点 | 在平台那一行（`display:flex`）里、平台按钮**前面**插一个 `<span id="rednote-inline-root">`，内部 Shadow 树里排两颗药丸 | 只插这一颗宿主；**只挂在 flex 行里**，绝不插进普通块流 / grid（会多出一格、挤歪平台布局） |
| 宿主是否改平台样式 | 不碰 | **不碰**：宿主 `all: initial` 且只设自己的 `display/flex/pointer-events`；不改平台节点的 class、属性、样式，也不移动或删除任何平台节点 | 唯一写入是 `insertBefore(自己的宿主)`；换页或放不下（那一行放不下两颗药丸 / 已被挤换行）就 `removeChild` 摘掉，退回原来的浮层 |
| 影子边界 | Shadow DOM | 不变：样式仍在 Shadow 树里，平台的 reset 进不来、我们的类也漏不出去 | 宿主只作为排版占位，视觉与交互全在 Shadow 内 |

**对「零污染」结论的影响（如实写）**

- **接口请求仍然是零**、**事件仍然不模拟**：插入一个自己的节点不产生任何网络行为，也不伪造点击/滚动。
- **`DOM 变更数 = 0` 这句话不再字面成立**，所以这里明确改写：**平台节点零变更，红笺只插入/移除自己的一个宿主**。
  这条只对「页内注入层」成立；`test-probe-safety.cjs` 测的**字段探测脚本**（`prototype/.hallmark/probe-xhs.js`）
  依然零 DOM 变更，那 9 项断言与结论一个字没动。
- **平台侧仍不可见**：插入发生在用户自己的浏览器里，服务端收不到任何东西。

**为什么值得**：浮层在宽屏上能用，但在作者行窄、昵称长的真实页面上会盖住头像/昵称（用户截图指出过）；
嵌入之后按钮就是那一行的邻居 —— 滚动、换屏、平台改宽度都由页面自己排版，坐标不再需要猜。
兜底仍保留：没有平台按钮（`/explore` 外的页面、骨架阶段）、那一行放不下两颗药丸、已经把自己的按钮挤到换行时，
都退回浮层，并且「这一行以后只走浮层」不会再来回抖。

**仍然不做的事**：不改平台按钮的文案 / 位置 / 显隐；不往评论区、推荐流、输入框里插东西；不做悬浮球拖拽（FAB 仍按设计稿在右下角）。

---

## 3. 可执行的门禁

```bash
# 探测脚本的零副作用（静态 + 运行期，9 项）
node prototype/.hallmark/test-probe-safety.cjs

# 结构 / 交互门禁（原型层）
node prototype/.hallmark/audit.cjs              # 9 项
node prototype/.hallmark/test-manage.cjs        # 38 项
node prototype/.hallmark/test-screens.cjs       # 36 项
node prototype/.hallmark/test-probe.cjs         # 17 项（含输出卫生）
node prototype/.hallmark/test-identity.cjs      # 21 项（身份确认契约）
```

`test-identity.cjs` 守的是用户拍板的产品决策「**默认识别 + 允许更正**」：默认态显示识别账号、一步可更正、表单内 Esc 只收表单、标签页标题改写跟随更正后的账号、出错态给下一步动作、原型里不再出现编造的平台指标。做过真实落盘破坏性验证：把标题改写写死成原账号 → 20/21 rc=1，还原后字节级一致。

扩展代码开始写之后，2026-11-14（M0）已落地三条，都在 `tests/`：

| 脚本 | 查什么 |
|---|---|
| `tests/test-invariants.cjs` | 扫 `extension/` 全部源码：周期任务、主动联网 API、`x-s`/`x-t`/`sign`、Cookie 与 `webRequest`、远程脚本注入；再扫用户可见文案里的「采集/爬取/批量/抓取」。注释先剥离，避免「解释红线的一句话」被误判，但字符串字面量与 HTML 文本照扫 |
| `tests/test-manifest.cjs` | `manifest.json` 权限**允许清单**（不是禁止清单）：只允许 `storage`/`tabs`/`sidePanel`/`scripting` + `host_permissions: xiaohongshu.com`；`cookies`/`webRequest`/`<all_urls>`/非小红书域名/不存在的文件引用，一律失败 |
| `tests/test-sidepanel.cjs` | 侧边栏渲染、运行期零 http(s) 请求、扩展 API 缺席时优雅降级 |

```bash
node tests/test-invariants.cjs   # 27/27（含 src/ 与三个构建产物）
node tests/test-manifest.cjs     # 8/8
node tests/test-sidepanel.cjs    # 7/7（需要 CHROME_PATH / NODE_PATH）
node --experimental-strip-types tests/test-runtime.mjs  # 42/42，运行链路行为
node tests/verify-live-flow.cjs  # 30/30，真机完整闭环
npm test                         # 一键全部（17/17）
```

**验收过「门禁真的会失败」**：临时往 `extension/content/placeholder.js` 塞一行 `setInterval` → 第一条 rc=1（9/10）；临时往 `manifest.json` 的 `permissions` 加 `cookies` → 第二条 rc=1（7/8）；还原后字节级一致、两条恢复全绿。两个脚本另带内存自测（喂违规代码 / 加禁用权限必须被抓），防止「永远返回空的检查器」。

> ⚠️ 白名单是有意的：以后 M8 导出若需要 `downloads` 权限，必须**先**显式改白名单再申请，不能顺手加。
> 📌 **2026-11-22 扩权记录：+ `contextMenus`**（右键「记个笔记」，走完「先改白名单 → 再申请」流程）。菜单项 `documentUrlPatterns` 只挂 `xiaohongshu.com`，点击只转发划选的原文（`info.selectionText`，用户亲手选的可见文本）给 content script 弹气泡，零请求、零轮询；`tests/test-manifest.cjs` 白名单与 `verify-live-extension.cjs` 权限断言同步更新。
> ⚠️ R6 会拦「批量」这个词。需求文档 F11 的「批量整理」在扩展 UI 里要改用「多选 / 整理模式」这类说法。

---

## 4. 每次提交前的三问

1. 这次改动有没有**新增一个会主动发出请求的路径**？（有 → 停下来）
2. 有没有新增**定时器 / 轮询 / 自动翻页**？（有 → 停下来）
3. 有没有让"批量"这件事变得更容易？（有 → 停下来，问为什么）

三个都"没有"，才继续。

---

## 5. 2026-11-15 补记：运行链路落地后的合规复核

核心闭环已从空壳做成可运行扩展（存档 `TASK.md §16`）。本轮**没有放宽任何一条红线**，并补了两道可执行门禁：

- **R1 / R4（零请求）**：真机端到端 `tests/verify-live-flow.cjs` 里，所有 `xiaohongshu.com` 请求都在 **CDP Fetch 层被本地构造的 HTML 满足**，零真实网络往返；浏览器自动的 `favicon.ico` 同样被本地满足。门禁断言「除本地满足的宿主页与 favicon 外零对外请求」。产品运行期依然不发任何请求、不校验链接、不预取。
- **R2（零定时器 / 轮询）**：路由感知曾按需求文档 §5.9 ② 想用 150ms 延迟，实际实现改为 `MutationObserver` + `queueMicrotask`，**没有 `setTimeout` / `setInterval` / `requestAnimationFrame`**（后者在后台标签会被节流，已由真机抓出）。`test-runtime.mjs` 有静态断言守着。
- **R3 / 白名单**：MV3 isolated world 读不到页面主世界 `__INITIAL_STATE__`，改由 worker 用 `scripting.executeScript({ world: 'MAIN' })` 跑**白名单读取器**，只回传身份三件套与主页资料四件套。会话类字段、正文、图片列表、他人列表、登录态分支、`global.appSettings` 一概不碰；`test-runtime.mjs` 把这些字段塞进输入、断言输出必须干净，`verify-live-flow.cjs` 再断言 `storage.local` 里也没有它们。
- **R5（100% 本地）**：`href` 只存 `origin + pathname`，丢弃整个查询串与散列，不把会话类参数带进本地数据；导出走 Blob + `a[download]`，导入走 `FileReader`，都不联网。
- **D6**：判据 `identity.confirmed` 恒为 `false`，自动识别结果只作候选，面板默认展示并允许一步更正，**更正后的账号**才驱动树归属与标题改写。

**2026-11-22 补记：一键归纳打开中的页面（合规定位）**——新能力归纳的是**用户已经打开、已经渲染的标签页**：worker 用 `tabs.query({ url: xiaohongshu.com })` 找到打开中的页签，逐个向 content script 要一份**它手头已有的**页面快照（标题 / 作者 / 地址，全部是先前已提取的可见信息），把还没收过的归进「收纳箱 / 打开中的页面」。**零新请求**（不访问任何未打开的 URL）、零轮询（一次按钮触发）、休眠页自动跳过；标签页标题照常改写，让标签条本身变成筛选清单。这是「整理你已经在看的东西」的最直接形态，`verify-live-flow.cjs` 37/37 里用第二页真机验证了「跳过已收藏、不覆盖更正过的账号名」。

**破坏性验证**：四类真实落盘注入（白名单整体展开导致会话类字段泄漏 / 取映射表首条 / 换回定时器 / worker 改回 ISOLATED world）全部让 `test-runtime.mjs` `rc=1`，还原后字节一致、恢复 42/42。`test-invariants.cjs` 在这四类下保持全绿是**预期分工**：它管网络 / 周期任务 / 签名 / Cookie / 违禁文案，白名单与跨世界正确性由行为门禁和真机门禁管。
