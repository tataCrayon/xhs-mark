# 换机器继续开发（红笺）

这份说明只解决一件事：**在另一台电脑上把 v0.8.4 的原样环境跑起来，并把你的树装回去。**

---

## 1. 装代码

```bash
git clone https://github.com/tataCrayon/xhs-mark.git
cd xhs-mark
npm install          # react / vite / typescript / puppeteer-core 都在里面了
npm test             # 21 条门禁，全绿就说明环境没问题
```

要求：Node 18+（推荐 20/22）、本机装有 Chrome。`npm test` 会自己找 Chrome（Windows / macOS / Linux 的常见路径都试过）；
装在别处就用环境变量指定：

```bash
# Windows (PowerShell)
$env:CHROME_PATH="D:\Chrome\chrome.exe"; npm test
# macOS / Linux
CHROME_PATH=/path/to/chrome npm test
```

> 旧机器上的 `NODE_PATH=F:\ProgrammingEnvironment\...` 不再需要 —— puppeteer-core 已经写进 devDependencies。

## 2. 装扩展（本地未打包）

1. 打开 `chrome://extensions`，右上角打开「开发者模式」
2. 「加载已解压的扩展程序」→ 选仓库里的 **`extension/`** 目录（不是仓库根目录）
3. 卡片上的版本应该是 **0.8.4**，扩展 ID 应该是 **`dmjlcbhpcemkekegdpidbmdkojocecdf`**
   （manifest 里用 `key` 钉死了，所以换机器 / 换路径 ID 不变，存储目录也不变）

> ⚠️ **更新只用「重新加载」按钮，永远不要点「移除」。** 移除未打包扩展时 Chrome 会把它自己的
> LevelDB 存储目录一起删掉 —— 红笺的数据就在那个目录里。

## 3. 把数据装回去

跑扩展时，数据在：

```
<Chrome 用户数据目录>/<Profile>/Local Extension Settings/dmjlcbhpcemkekegdpidbmdkojocecdf/
```

新机器上这个目录是空的。三条路，按方便选一条：

### A. 管理页「导入 JSON」（最省事，推荐）

1. 把 `data/private/red-jian-board-2026-11-30.json` 拷到新机器
2. 打开管理页（扩展卡片 → 「扩展程序选项」，或侧边栏顶栏那个方块图标）
3. 顶栏 `数据 ▾` → `导入 JSON…` → 「选文件…」或直接把文件内容粘进文本框 → `导入`

导入会**整棵替换**当前的树，结构不对会被拒收（不会把现有数据弄坏）。

### B. 直接把 LevelDB 目录拷过去

关掉 Chrome，把旧机器的整个 `dmjlcbhpcemkekegdpidbmdkojocecdf/` 目录覆盖到新机器同名位置，再开 Chrome。
好处是连「收纳箱草稿」和「栏宽」一起搬过去；坏处是 Chrome 版本差太远时 LevelDB 可能不认。

### C. 手动注入（脚本）

仓库里 `data/private/` 还有 `red-jian-inbox-2026-11-30.json`（收纳箱）和 `red-jian-layout-2026-11-30.json`（三栏宽度），
需要的话可以用扩展页当一次性探针写进去：新建一个 `extension/zz-import.html`，里面用
`chrome.storage.local.set({ 'rednote.board.v1': <JSON> })` 写一次，删掉页面再重载扩展。**写完记得删这个临时页。**

## 4. `data/private/` 里有什么

| 文件 | 内容 |
|---|---|
| `red-jian-board-2026-11-30.json` | 整棵树（2 个领域 / 17 个账号 / 3 篇笔记，含正文与封面地址） |
| `red-jian-inbox-2026-11-30.json` | 收纳箱：0 条待归类草稿 + 22 条「已忽略」记录 |
| `red-jian-layout-2026-11-30.json` | 管理页三栏宽度 `{"account":341,"tree":360}` |

这个目录已被 `.gitignore` 排除（`data/private/`），**不会进公开仓库**。换机器时手动拷贝，或者放到你自己的私有位置。

## 5. 提交前的小规矩

- 改完 `src/` 先 `npm run build` 再跑门禁（`extension/` 是构建产物，也要一起提交）
- 每次交付 bump `extension/manifest.json` 的 `version`（用户以版本号确认重载生效）
- 合规红线（R1–R6）不可推翻：零上传、零接口请求、只读已打开页面、数据只存本机
- 详细的状态快照、决策与踩过的坑看 [HANDOFF.md](../HANDOFF.md)（先读 §0、§1、§3，再按 §7 的时间线查细节）
