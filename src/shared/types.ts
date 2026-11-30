/* 红笺 · 数据模型
 * 四层树：领域 → 方向 → 账号 → 笔记。所有数据只存 chrome.storage.local。
 * 这里只定义形状，不产生任何副作用。
 */

export type NodeKind = 'domain' | 'direction' | 'account' | 'note';

export interface AccountNode {
  id: string;          // 平台 userId
  name: string;        // 确认或更正后的昵称 —— 决定标签页标题
  avatar: string;
  noteIds: string[];
  createdAt: number;
  annotation?: string; // 我给这个账号写的批注（可选；旧数据没有这层也能读）
  tags?: string[];     // 账号标签（可选；账号归纳面板收集）
  profile?: AccountProfile;  // 主页上看得到的资料（2026-11-23 起：主页在插件内也要有实际画面）
}

/** 账号主页上用户已经看见的资料 —— 只存页面渲染出来的那几行，不额外请求 */
export interface AccountProfile {
  redId?: string;      // 小红书号（资料行，不是账号名）
  ipLocation?: string; // IP 属地
  bio?: string;        // 简介
  href?: string;       // 主页地址（原文，打开由用户点击）
  /** 主页头像图地址。2026-11-23 补：主页的 basicInfo 里就写着它，
   *  比在 DOM 里按「方形 64–320px」猜要稳得多；存下来供树上与阅读器直接显示。 */
  avatar?: string;
  /** 平台在主页那一行写着的数字（2026-11-23 用户要求展示）。
   *  只记页面当时写着的原文，1万 就存 1万：不换算、不推算、不补全。 */
  stats?: AccountStats;
}

/** 主页「关注 / 粉丝 / 获赞与收藏」三格 —— 页面上写着的那一行，原样保存 */
export interface AccountStats {
  follows?: string;    // 关注
  fans?: string;       // 粉丝
  likes?: string;      // 获赞与收藏
  /** 读到这一行的本机时间；数字是那一刻的快照，不是实时值 */
  capturedAt?: number;
}

export interface DirectionNode {
  id: string;
  name: string;
  accounts: AccountNode[];
  createdAt: number;
}

export interface DomainNode {
  id: string;
  name: string;
  directions: DirectionNode[];
  createdAt: number;
}

/** 一条完整归类位置：领域 / 方向（账号由当前识别结果自动挂进去） */
export interface PathRef {
  domainId: string;
  directionId: string;
  label: string;
}

export interface SavedNote {
  id: string;              // 笔记 id（URL 里的 24 位）
  title: string;           // 笔记标题，来自页面可见文本
  accountId: string;
  accountName: string;     // 确认/更正后的账号名，标题改写跟随它
  avatar: string;
  domainId: string;
  directionId: string;
  domainName: string;
  directionName: string;
  annotation: string;
  /** 划选的原文引用（「记个笔记」气泡的引文字段）：与批注分开存，
   *  落库后还认得哪段是原文、哪段是我写的（原型 inject.html 是两个独立字段） */
  quote?: string;
  tags: string[];
  starred?: boolean;       // 标识：星标 =「以后一定要回来」（可选；旧数据没有）
  /** 归档（原型右上角「归档」/ 多选条「归档」）：只是收起来，不是删除。
   *  默认视图不显示，切到「全部收藏」还能看到，随时可以恢复。 */
  archived?: boolean;
  /** 归档是本地动作，记一下是什么时候收起来的（旧数据没有这一层） */
  archivedAt?: number;
  savedAt: number;
  tabTitle: string;
  href: string;            // 原页面地址，只存原文，绝不发请求校验
  /** 封面图地址（2026-11-23 起，用户在原型里明确要看实际画面）——
   *  记的是页面当时**已经渲染出来**的那张图，打开插件页时由 img 直接取图床，
   *  扩展自身不发接口请求、不预取、不补全。旧数据没有这一层也能正常读。 */
  cover?: string;
  /** 笔记正文 / 图文的文字部分，取自页面已经渲染的可见文本。
   *  只用于插件内阅读器显示；不检索（搜索仍只扫标题/账号/批注/标签）。 */
  body?: string;
  /** 发布时间等页面上写着的一行小字（原样保存，不做解析） */
  postedAt?: string;
}

export interface Board {
  version: 1;
  domains: DomainNode[];
  notes: Record<string, SavedNote>;
  lastPath: PathRef | null;
}

/** content script 发给 worker 的一次性收藏动作 */
export interface CapturePayload {
  kind: 'note' | 'account';
  noteId: string | null;
  noteTitle: string;
  href: string;
  accountId: string;
  accountName: string;
  avatar: string;
  path: PathRef;
  annotation: string;
  /** 划选的原文引用（「记个笔记」气泡）：与批注分开写进 SavedNote.quote */
  quote?: string;
  tags: string[];
  starred?: boolean;       // 标识：星标（笔记收藏时可选带上）
  cover?: string;          // 封面图地址（页面当时已渲染的那张）
  body?: string;           // 可见正文
  postedAt?: string;       // 页面上写着的发布时间那一行
  profile?: AccountProfile; // 主页资料（收藏账号时带上）
}

export interface CaptureAck {
  ok: boolean;
  tabTitle: string;
  noteId: string | null;
  reason?: string;
}
