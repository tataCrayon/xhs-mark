/* 红笺 · AI 任务包生成器（2026-11-28，用户提案）
 *
 * 扩展内不做 AI（D3 拍板不变）：这里只把「技能模板 + 用户的自然语言任务 + 数据快照」
 * 打包成两个文件，交给用户自己的 AI 工具去跑；AI 只操作导出的 JSON 文件，
 * 改完的数据走管理页「数据 → 导入 JSON」回灌，导入时过 validateBoard 校验。
 * 全程不发任何请求（R5）——模板里明确写了「不需要、也不应该去访问任何网站」。
 */
import type { Board } from './types';

export interface AitaskBundle {
  skillName: string; // 红笺-AI任务-2026-11-28.md
  dataName: string;  // 红笺-数据-2026-11-28.json
  skillMd: string;
  dataJson: string;
}

/** 任务起点：点一下填进任务框，用户自己改。都只动规则允许的范围。 */
export const AITASK_PRESETS: { label: string; task: string }[] = [
  {
    label: '重新分类',
    task: '把树里的账号按内容主题重新分到更合适的领域 / 方向；没有合适的方向就新建一个，名字跟内容走。'
  },
  {
    label: '起账号标签',
    task: '给每个账号起 2–4 个标签（内容风格、价位、更新频率这类），只加在账号的 tags 上。'
  },
  {
    label: '统一命名',
    task: '把领域和方向的名字统一成一种命名风格（简短、不重复、一看就知道装什么），只改名不改结构。'
  },
  {
    label: '找重复收藏',
    task: '找出疑似重复收藏的笔记（同一件事收了多次），列成清单写进说明；不要删任何东西。'
  }
];

function stamp(now: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function counts(board: Board): string {
  const directions = board.domains.reduce((n, d) => n + d.directions.length, 0);
  const accounts = board.domains.reduce((n, d) => n + d.directions.reduce((m, r) => m + r.accounts.length, 0), 0);
  return `${board.domains.length} 个领域、${directions} 个方向、${accounts} 个账号、${Object.keys(board.notes).length} 篇笔记`;
}

export function buildAitaskBundle(board: Board, task: string, now = new Date()): AitaskBundle {
  const day = stamp(now);
  const dataName = `红笺-数据-${day}.json`;
  const skillName = `红笺-AI任务-${day}.md`;
  const dataJson = JSON.stringify(board, null, 2);
  const skillMd = `---
name: hongjian-organize
description: 红笺（小红书本地树状收藏扩展）数据整理任务包——按「本次任务」操作同目录的数据 JSON，产出可回导的完整 board。
---

# 红笺 · AI 整理任务包

红笺是一个本地 Chrome 扩展：把打开过的小红书页面收进一棵「领域 → 方向 → 账号 → 笔记」的树，
数据只存本机。这个任务包有两个文件：

- 本文件：技能说明 + 「本次任务」（用户要你做的事）
- \`${dataName}\`：树的完整快照（board v1，${counts(board)}）

改完按「输出契约」写一个新 JSON；用户在红笺管理页 →「数据」→「导入 JSON」回灌，
导入会过 validateBoard 校验，不合规格会被拒收。

## 数据结构（board v1）

- \`version\`：恒为 \`1\`
- \`domains[]\`：领域 \`{ id, name, createdAt, directions[] }\`
- \`directions[]\`：方向 \`{ id, name, createdAt, accounts[] }\`
- \`accounts[]\`：账号 \`{ id, name, avatar, noteIds[], createdAt, annotation?, tags?, profile? }\`
  - \`profile\`：\`{ redId?, ipLocation?, bio?, href?, avatar?, stats? }\`——主页资料的快照
  - \`stats\`：\`{ follows?, fans?, likes?, capturedAt? }\`——主页那行数字的**原样快照**（1万 就存 1万，不换算不推算）
- \`notes\`：\`{ <笔记id>: SavedNote }\`
  - SavedNote：\`{ id, title, accountId, accountName, avatar, domainId, directionId, domainName, directionName, annotation, tags[], savedAt, tabTitle, href, cover?, body?, postedAt?, starred?, archived?, archivedAt? }\`
  - 笔记挂在账号上 = \`accounts[].noteIds[]\`；notes 里的冗余字段（accountId / domainId / domainName / directionId / directionName / accountName）必须与树保持一致
- \`lastPath\`：\`{ domainId, directionId, label } | null\`——上次使用的归类位置

## 规则（动手前先读完）

1. **允许改**：领域 / 方向 / 账号的名字与归属（移动、改名、新建、合并），笔记的 \`tags\` / \`annotation\` / \`starred\`。
2. **不许改**：一切 \`id\`、\`href\`、\`title\`、\`tabTitle\`、\`cover\`、\`body\`、\`postedAt\`、\`savedAt\`、\`createdAt\`、\`profile\`（含 stats 快照）——这些来自真实页面或收藏那一刻，改了就对不上原页。
3. **不许发明**：不新增笔记、不编造账号资料或平台数字、不虚构树里没有的东西。
4. **动结构要同步冗余字段**：移动账号 = 从原 \`directions[].accounts\` 摘出、整只挂到目标方向（\`noteIds\` 原样带走），
   并同步它名下所有笔记的 \`domainId / domainName / directionId / directionName / accountName\`；
   改名同理（账号改名还会按「新账号名 · 标题」口径重算它名下笔记的 \`tabTitle\`）。
5. **删除类动作默认不做**：删账号 / 删笔记 / 归档即使任务里提到，也只把建议清单写进说明等用户确认；输出数据里这些条目保持原样。
6. \`version\` 保持 \`1\`；输出是**完整 board**，不是 diff、不是片段。
7. 你只操作这个 JSON 文件；不需要、也不应该去访问任何网站或小红书页面。

## 输出契约

1. 把整理后的完整 board 写到本目录：\`红笺-已整理.json\`（UTF-8、合法 JSON、结构与上面一致）。
2. 另附一段 ≤10 行的说明：做了什么、动了几处、哪些需要用户确认。
3. 交回前自查：JSON 能被 \`JSON.parse\`、\`version\` 为 \`1\`、所有笔记仍挂在某个账号的 \`noteIds\` 里。

## 本次任务

${task.trim()}
`;
  return { skillName, dataName, skillMd, dataJson };
}
