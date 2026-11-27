/* 红笺 · 运行链路消息协议（唯一的字符串常量来源）
 * content script 只发 CAPTURE；worker 落库、改标题、广播；面板订阅 BOARD_CHANGED。
 * 没有任何主动轮询：面板靠 storage.onChanged / runtime.onMessage 被动更新。
 */
export const MSG = {
  READ_PAGE: 'rednote/read-page',
  CAPTURE: 'rednote/capture',
  GET_BOARD: 'rednote/get-board',
  BOARD_CHANGED: 'rednote/board-changed',
  OPEN_MANAGER: 'rednote/open-manager',
  LRU_STATUS: 'rednote/lru-status',
  LRU_RUN: 'rednote/lru-run',
  LRU_SET: 'rednote/lru-set',
  CONTEXT_NOTE: 'rednote/context-note',
  SWEEP_TABS: 'rednote/sweep-tabs',
  INBOX_CHANGED: 'rednote/inbox-changed',
  SWEEP_PAGE: 'rednote/sweep-page',
  /* 阅读器的「写回标签页」：把这条笔记的标题写回它现在开着的那个页签。
   * 只写 document.title（与收藏时同一条路），不导航、不刷新、不发请求。 */
  WRITE_TAB_TITLE: 'rednote/write-tab-title'
} as const;

/** 右键「记个笔记」/ 主页角标：worker 收到右键菜单点击后，把划选的原文转发给 content script */
export interface ContextNoteMessage {
  type: typeof MSG.CONTEXT_NOTE;
  quote: string;           // info.selectionText —— 用户亲手划选的可见文本，可为空
}

/** content script 对 SWEEP_PAGE 的应答：当前标签页的页面快照（都是已经提取过的可见信息） */
export interface SweepPageSnapshot {
  kind: 'note' | 'profile' | 'unknown';
  id?: string;             // kind === 'note' 时是笔记 id；kind === 'profile' 时是账号 userId
  title?: string;
  href?: string;

  author?: { name: string; userId: string; avatar: string } | null;
  /** 页面已经渲染出来的封面图地址（收纳箱卡片用真实缩略图，不补全、不预取） */
  cover?: string;
  /** 可见正文（笔记页）—— 归纳出来的笔记也要有实际画面 */
  body?: string;
  /** 页面上写着的发布时间那一行 */
  postedAt?: string;
  /** 主页资料（kind === 'profile' 时） */
  profile?: {
    redId?: string; ipLocation?: string; bio?: string; href?: string; avatar?: string;
    /** 主页那一行写着的平台数字（关注 / 粉丝 / 获赞与收藏），原样字符串 */
    stats?: { follows?: string; fans?: string; likes?: string; capturedAt?: number };
  };
}

/** 面板发起一键归纳（SWEEP_TABS）后的回执：草稿进收纳箱，不直接进树 */
export interface SweepSummary {
  ok: boolean;
  total: number;           // 打开中的小红书标签页数
  added: number;           // 新进收纳箱的草稿数
  skipped: number;         // 跳过数（已收藏 / 已在箱 / 已去掉 / 休眠页）
}

/** LRU 底栏的状态回执（M7）：休眠由 worker 按标签页事件与手动指令执行 */
export interface LruStatusReply {
  ok: boolean;
  active: number;
  threshold: number;
  enabled: boolean;
  discardedCount: number;
  discardedTitles: string[];
}

/** MAIN world 读取器只回传白名单里的字段；**不搬整份 state**
 *  2026-11-23 起多两项页面已渲染内容：封面图地址与正文文字。
 *  它们取自页面自己的内联数据，不发任何请求；口径与理由见 COMPLIANCE.md §2.3。 */
export interface PageFields {
  id: string;
  author: { userId: string; nickname: string; avatar: string } | null;
  profile: {
    nickname: string; redId: string; ipLocation: string; desc: string;
    /** 主页那一行写着的平台数字（2026-11-23 用户要求展示）。
     *  只读页面内联数据里的同名字段；键名缺失就是没有，不换算、不补全。 */
    stats?: { follows?: string; fans?: string; likes?: string };
  } | null;
  /** 头像地址（笔记页取作者头像，主页取 basicInfo 的头像）。
   *  2026-11-23 补：主页头像在 state 里就有，比在 DOM 里猜方形图可靠。 */
  avatar?: string;
  cover?: string;
  body?: string;
}

export function emptyPageFields(id = ''): PageFields {
  return { id, author: null, profile: null };
}

export interface GetBoardReply {
  ok: boolean;
  board: unknown;
}
