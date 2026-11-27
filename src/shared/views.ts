/* 红笺 · 管理页与阅读器的纯函数层
 *
 * 账号卡显示两类东西，界面上必须分清：
 *   1. 「本地事实」（M3）：收进红笺 / 我写过的批注 / 最近收藏 —— 从树里数得出来；
 *   2. 「主页数字」（2026-11-23 用户要求）：关注 / 粉丝 / 获赞与收藏 —— 只有用户
 *      当时正好打开着那张主页才抄得到，抄的是页面写着的原文，是**快照不是实时值**。
 * 网格筛选（M4）与阅读器序列（M5）也在这里，全部可被 Node 直接测。
 */
import type { AccountProfile, Board, SavedNote } from './types.ts';

export interface AccountFacts {
  saved: number;          // 收进红笺
  annotated: number;      // 我写过的批注
  lastSavedAt: number;    // 最近一次收藏时间；0 = 这台浏览器还没收过
}

/** 主页那一行的数字：没抄到就返回空数组，界面据此整块不显示（不摆一排「—」占位） */
export function accountStats(profile: AccountProfile | undefined): { label: string; value: string }[] {
  const s = profile?.stats;
  if (!s) return [];
  const out: { label: string; value: string }[] = [];
  if (s.follows) out.push({ label: '关注', value: s.follows });
  if (s.fans) out.push({ label: '粉丝', value: s.fans });
  if (s.likes) out.push({ label: '获赞与收藏', value: s.likes });
  return out;
}

/** 主页数字是什么时候抄的：只给相对措辞，不猜平台那边现在变了没有 */
export function formatCapturedAt(ts: number | undefined, now = Date.now()): string {
  if (!ts) return '';
  const days = Math.floor((now - ts) / (24 * 60 * 60 * 1000));
  if (days <= 0) return '今天记下';
  if (days === 1) return '昨天记下';
  if (days < 30) return `${days} 天前记下`;
  return `${new Date(ts).toLocaleDateString('zh-CN')} 记下`;
}

export function accountFacts(board: Board, accountId: string): AccountFacts {
  let saved = 0;
  let annotated = 0;
  let lastSavedAt = 0;
  for (const note of Object.values(board.notes)) {
    if (note.accountId !== accountId) continue;
    saved += 1;
    if (note.annotation) annotated += 1;
    if (note.savedAt > lastSavedAt) lastSavedAt = note.savedAt;
  }
  return { saved, annotated, lastSavedAt };
}

export interface NoteFilters {
  domainId: string | null;
  directionId: string | null;
  accountId: string | null;
  annotatedOnly: boolean;
  tag: string | null;
  query: string;
  /** 归档的笔记默认不列（原型默认视图）；「全部收藏」才把归档也列出来 */
  includeArchived?: boolean;
  /** 只看归档（原型「未归档」视图的反面，也用来确认归档结果） */
  archivedOnly?: boolean;
}

export const EMPTY_FILTERS: NoteFilters = {
  domainId: null, directionId: null, accountId: null,
  annotatedOnly: false, tag: null, query: ''
};

function matches(note: SavedNote, f: NoteFilters): boolean {
  if (f.domainId && note.domainId !== f.domainId) return false;
  if (f.directionId && note.directionId !== f.directionId) return false;
  if (f.accountId && note.accountId !== f.accountId) return false;
  if (f.annotatedOnly && !note.annotation) return false;
  if (f.tag && !note.tags.includes(f.tag)) return false;
  if (f.archivedOnly) {
    if (note.archived !== true) return false;
  } else if (!f.includeArchived && note.archived === true) {
    return false;
  }
  const q = f.query.trim().toLowerCase();
  if (q && ![note.title, note.accountName, note.annotation, note.domainName, note.directionName, ...note.tags]
    .some(v => v.toLowerCase().includes(q))) return false;
  return true;
}

/** 笔记网格（M4）：按筛选收窄，永远按收藏时间倒序 —— 树里的顺序不变 */
export function filterNotes(board: Board, filters: NoteFilters): SavedNote[] {
  return Object.values(board.notes)
    .filter(n => matches(n, filters))
    .sort((a, b) => b.savedAt - a.savedAt);
}

/** 全部用过的标签（筛选 chips 用），按名字排去重 */
export function allTags(board: Board): string[] {
  const seen = new Set<string>();
  for (const note of Object.values(board.notes)) {
    for (const t of note.tags) seen.add(t);
  }
  return [...seen].sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

/** 阅读器的翻页序列：全部收藏按收藏时间倒序，最新的一条在最前面 */
export function readerOrder(board: Board): SavedNote[] {
  // 归档 = 从阅读里收起：翻页序列不再带它（v0.7）
  return Object.values(board.notes).filter(n => !n.archived).sort((a, b) => b.savedAt - a.savedAt);
}

export interface ReaderNeighbors {
  index: number;          // 0 起；-1 = 这条笔记已经不在树里
  total: number;
  prev: SavedNote | null; // 上一篇 = 更新的一条
  next: SavedNote | null; // 下一篇 = 更早的一条
}

export function readerNeighbors(board: Board, noteId: string): ReaderNeighbors {
  const order = readerOrder(board);
  const index = order.findIndex(n => n.id === noteId);
  if (index < 0) return { index: -1, total: order.length, prev: null, next: null };
  return {
    index,
    total: order.length,
    prev: index > 0 ? order[index - 1] : null,
    next: index < order.length - 1 ? order[index + 1] : null
  };
}

const DAY = 24 * 60 * 60 * 1000;

/** 收藏时间的措辞：今天 / 昨天 / N 天前 / 本地日期。纯函数，便于门禁比对 */
export function formatSavedAt(ts: number, now = Date.now()): string {
  if (!ts) return '';
  const startOfDay = (t: number): number => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((startOfDay(now) - startOfDay(ts)) / DAY);
  if (days <= 0) return '今天收';
  if (days === 1) return '昨天收';
  if (days < 7) return `${days} 天前收`;
  return `${new Date(ts).toLocaleDateString('zh-CN')}收`;
}
