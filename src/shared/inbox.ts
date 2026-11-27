/* 红笺 · 收纳箱（草稿态，2026-11-22）
 *
 * 一键归纳打开中的页面时，快照先进这里 —— **不进树、不进工作台网格**，
 * 树保持「只放用户明确收藏过的东西」。草稿在收纳箱视图里逐条处置：
 * 收进红笺（归类 + 批注 + 标签 + 星标）或去掉。
 * 去掉过的 id 进 dismissed，再扫不再出现（不打扰）。
 * 数据只存本机（chrome.storage.local），零请求、零轮询。
 */
import type { Board, CapturePayload, AccountStats } from './types.ts';
import { capture, hasAccount, derivePageNoteId, derivedId } from './board.ts';

export const INBOX_KEY = 'rednote.inbox.v1';

/** 树上一条路径都没有时（空工作台）草稿的落脚点：先落进来，之后在管理页改名或换位置 */
export const INBOX_FALLBACK_LABEL = '未分类 / 待整理';

/** 建议（「领域」或「领域 / 方向」）→ 可落库的路径标签；没有方向就落到该领域的「待整理」
 *  capture() 会按标签里的前两段 ensurePath，所以这里必须规整成两段，别留第三段。 */
export function suggestionLabel(suggest: string | undefined): string {
  const [domain = '', direction = ''] = (suggest || '').split(' / ');
  if (!domain.trim()) return '';
  return `${domain.trim()} / ${direction.trim() || '待整理'}`;
}

/** 树上笔记最多的领域名（并列取靠前的）—— 没有关键词命中时的落脚点。
 *  「未分类 / 待整理」是收纳箱自己的兜底桶，不参与「主力领域」的竞争：
 *  否则整理过一轮之后草稿会越堆越往未分类里跑，用户真正的领域永远是 0 篇。 */
export function dominantDomain(board: Board): string {
  let best = '';
  let bestScore = -1;
  for (const domain of board.domains) {
    if (domain.name === INBOX_FALLBACK_LABEL.split(' / ')[0]) continue;
    const score = domain.directions.reduce(
      (n, direction) => n + direction.accounts.reduce((m, account) => m + account.noteIds.length, 0), 0
    );
    if (score > bestScore) { bestScore = score; best = domain.name; }
  }
  return best;
}

/** 没有领域建议时的落脚点：树里最重的领域 / 待整理；树还空着就用「未分类 / 待整理」。
 *  宁可先放进用户的主力领域，也不要把草稿塞进一个空领域里等他自己搬。 */
export function fallbackLabel(board: Board): string {
  const domain = dominantDomain(board);
  return domain ? `${domain} / 待整理` : INBOX_FALLBACK_LABEL;
}

type LocalArea = {
  get: (key: string) => Promise<Record<string, unknown>> | void;
  set: (value: Record<string, unknown>) => Promise<void> | void;
};

function localArea(): LocalArea | null {
  const c = (globalThis as unknown as { chrome?: { storage?: { local?: LocalArea } } }).chrome;
  return c?.storage?.local ?? null;
}

let memory: Inbox = emptyInbox();

export async function readInbox(): Promise<Inbox> {
  const area = localArea();
  if (!area) return memory;
  try {
    const bag = await area.get(INBOX_KEY);
    const raw = bag && bag[INBOX_KEY];
    if (!raw) return memory;
    const inbox = validateInbox(raw);
    memory = inbox;
    return inbox;
  } catch {
    return memory;
  }
}

export async function writeInbox(inbox: Inbox): Promise<void> {
  memory = inbox;
  const area = localArea();
  if (!area) return;
  await area.set({ [INBOX_KEY]: inbox });
}

export interface InboxItem {
  id: string;              // 去重键：笔记页=noteId；主页=accountId；其它页面=derivePageNoteId(pathname)
  kind: 'note' | 'profile' | 'page';
  title: string;
  href: string;
  authorName: string;      // 未知为空串（收藏时可改成随手记等）
  authorId: string;
  avatar: string;
  cover?: string;           // 页面已经渲染出来的封面图地址（卡片显示真实缩略图）
  body?: string;            // 页面已经渲染出来的正文（收进树后阅读器要显示它）
  postedAt?: string;        // 页面上写着的发布时间那一行
  profile?: { redId?: string; ipLocation?: string; bio?: string; href?: string; avatar?: string; stats?: AccountStats };
  suggest?: string;         // 初步归纳建议：按标题/作者关键词给一个领域（本地规则，可改表）
  sweptAt: number;
}

export interface Inbox {
  version: 1;
  items: InboxItem[];
  dismissed: string[];
}

export function emptyInbox(): Inbox {
  return { version: 1, items: [], dismissed: [] };
}

/** 只读校验：形状不对就回空箱，绝不抛错 */
export function validateInbox(raw: unknown): Inbox {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyInbox();
  try {
    const obj = raw as Record<string, unknown>;
    const inbox = JSON.parse(JSON.stringify(obj)) as Inbox;
    if (inbox.version !== 1 || !Array.isArray(inbox.items) || !Array.isArray(inbox.dismissed)) {
      return emptyInbox();
    }
    inbox.items = inbox.items.filter(i => i && typeof i.id === 'string' && typeof i.title === 'string');
    inbox.dismissed = inbox.dismissed.filter(d => typeof d === 'string');
    return inbox;
  } catch {
    return emptyInbox();
  }
}

/* 初步归纳建议：本地二级规则（领域 → 方向；不是 AI，按需改表）。
 * 词表按用户真实页签调校：水晶/珍珠/银饰/手作/做手链的 覆盖其收藏习惯。无命中返回空串 */
export interface SuggestRule { domain: string; direction: string; words: string[] }

export const DOMAIN_RULES: SuggestRule[] = [
  { domain: '串珠领域', direction: '水晶', words: [
    '水晶',
    '紫水晶',
  ] },
  { domain: '串珠领域', direction: '水晶', words: [
    '海蓝宝',
    '粉晶',
    '茶晶',
  ] },
  { domain: '串珠领域', direction: '水晶', words: [
    '欧泊',
    '月光石',
    '白水晶',
    '星座',
    'crystal',
  ] },
  { domain: '串珠领域', direction: '珍珠', words: [
    '珍珠',
    '巴洛克',
    '白丝绒',
  ] },
  { domain: '串珠领域', direction: '银饰', words: [
    '银',
    '银饰',
  ] },
  { domain: '串珠领域', direction: '银饰', words: [
    '银班',
    '项链',
  ] },
  { domain: '串珠领域', direction: '银饰', words: [
    '首饰',
    '手镯',
  ] },
  { domain: '串珠领域', direction: '银饰', words: [
    '戒指',
    '锁骨链',
  ] },
  { domain: '串珠领域', direction: '银饰', words: [
    'jewelry',
    'jewellery',
  ] },
  { domain: '串珠领域', direction: '手作', words: [
    '手作',
    '摆摊',
  ] },
  { domain: '串珠领域', direction: '手作', words: [
    '表带',
    '手工',
    'diy',
  ] },
  { domain: '串珠领域', direction: '手作', words: [
    '编织',
    '编绳',
    'handmade',
    '原创',
  ] },
  { domain: '串珠领域', direction: '做手链的', words: [
    '手链',
    '叠戴',
    '配绳',
  ] },
  { domain: '串珠领域', direction: '做手链的', words: [
    '串珠',
    'huapu',
    '花扑',
    '花朴',
  ] },
  { domain: '串珠领域', direction: '待整理', words: [
    '宝石',
    '珠子',
    '蜜蜡',
    '绿松',
    '碧玺',
  ] },
  { domain: '金融投资', direction: '待整理', words: [
    '基金',
    '股票',
    '理财',
    '投资',
  ] },
  { domain: '金融投资', direction: '待整理', words: [
    '储蓄',
    '保险',
    '定投',
    '复盘',
  ] },
  { domain: '科技领域', direction: '待整理', words: [
    'ai',
    '大模型',
    '编程',
    '代码',
    '科技',
    '数码',
    '程序员',
  ] },
  { domain: '传统消费', direction: '待整理', words: [
    '测评',
    '开箱',
    '好物',
    '消费',
    '国货',
    '平替',
  ] },
];

export function suggestPath(title: string, authorName: string): { domain: string; direction: string; label: string } {
  const text = `${title} ${authorName}`.toLowerCase();
  for (const rule of DOMAIN_RULES) {
    if (rule.words.some(w => text.includes(w))) {
      return { domain: rule.domain, direction: rule.direction, label: `${rule.domain} / ${rule.direction}` };
    }
  }
  return { domain: '', direction: '', label: '' };
}

/** 旧接口：只返回领域名（兼容既有调用与门禁） */
export function suggestDomain(title: string, authorName: string): string {
  return suggestPath(title, authorName).domain;
}

/** 页签标题清洗：剥「主页 · 」前缀与「 - 小红书(- 搜索)」尾巴，得到干净的可读标题 */
export function cleanPageTitle(kind: InboxItem['kind'], raw: string): string {
  let t = (raw || '').trim();
  if (kind === 'profile') t = t.replace(/^主页\s*·\s*/, '');
  t = t.replace(/\s*[-–—]\s*小红书(搜索)?\s*$/i, '');
  return t.trim();
}

/** 主页标题 → 昵称：剥「主页 · 」前缀与「 - 小红书」后缀。归纳时自动补作者，告别「作者未知」 */
export function authorFromTitle(kind: InboxItem['kind'], title: string): string {
  if (kind !== 'profile') return '';
  const cleaned = (title || '').replace(/^主页\s*·\s*/, '').replace(/\s*[-–—]\s*小红书.*$/i, '').trim();
  return cleaned;
}

/** 收纳箱里同一页面永不重复：已收藏 / 已在箱 / 已去掉的都跳过（href 作第二重去重键） */
export function sweepIntoInbox(
  inbox: Inbox,
  board: Board,
  drafts: InboxItem[],
  now = Date.now()
): { inbox: Inbox; added: number; skipped: number } {
  let items = [...inbox.items];
  const boardHrefs = new Set(Object.values(board.notes).map(n => n.href));
  let added = 0;
  let skipped = 0;
  for (const draft of drafts) {
    if (!draft || !draft.id || !draft.href) { skipped += 1; continue; }
    if (items.some(i => i.id === draft.id || (draft.href !== '' && i.href === draft.href))) { skipped += 1; continue; } // 已在箱（同 id 或同地址）
    if (inbox.dismissed.includes(draft.id)) { skipped += 1; continue; }          // 用户去掉过
    if (draft.kind === 'note' && board.notes[draft.id]) { skipped += 1; continue; } // 已经收藏过（按笔记 id）
    if (draft.kind === 'profile' && hasAccount(board, draft.id)) { skipped += 1; continue; }
    if (boardHrefs.has(draft.href)) { skipped += 1; continue; }                   // 同地址已收藏过（含随手记草稿）
    items.push({
      id: draft.id,
      kind: draft.kind,
      title: cleanPageTitle(draft.kind, draft.title) || '未命名页面',
      href: draft.href,
      authorName: draft.authorName || authorFromTitle(draft.kind, draft.title),
      authorId: draft.authorId || '',
      avatar: draft.avatar || '',
      ...(draft.cover ? { cover: draft.cover } : {}),
      ...(draft.body ? { body: draft.body } : {}),
      ...(draft.postedAt ? { postedAt: draft.postedAt } : {}),
      ...(draft.profile ? { profile: draft.profile } : {}),
      suggest: draft.suggest || suggestPath(draft.title || '', draft.authorName || '').label,
      sweptAt: draft.sweptAt || now
    });
    added += 1;
  }
  return { inbox: { version: 1, items, dismissed: [...inbox.dismissed] }, added, skipped };
}

/**
 * 标签页级草稿：快照要不到（休眠页 / 孤儿注入失败）时，用 tabs.query 手头的
 * 标题与地址兜底 —— 打开中的页面**永远不会被静默跳过**。地址只留 origin + pathname，
 * 查询串（含会话类参数）一律不带进本地数据。
 */
/**
 * 一键整理到工作台：**整箱**落到工作台，一条不留在箱里。
 *   - 笔记 / 普通页：按建议落到「领域 / 方向」；没有建议落到树里最重的领域「/ 待整理」，
 *     树还空着才用「未分类 / 待整理」。
 *   - 主页：按建议落成**同名的账号节点**（不是一堆「随手记」），批注/标签一并带上。
 *     上一版把每张草稿都记成「随手记」，一整理就在树上长出十几行「随手记 0 篇」——
 *     账号必须按作者建、按作者复用。
 *   - 树上已经有这个号（同 id 或同名）的，把主页带的批注/标签并进去，不建第二个节点。
 * 出箱的记 dismissed，防止下次归纳再塞回来。
 */
export function autoOrganizeBySuggestion(inbox: Inbox, board: Board, now = Date.now()): {
  board: Board;
  inbox: Inbox;
  organized: number;   // 真落进工作台的条数（笔记 + 账号）
  unsorted: number;    // 其中没有建议、先放「<主力领域> / 待整理」的条数
  already: number;     // 树上已经有了、只做出箱的条数
  accounts: number;    // 其中落成账号节点（主页）的条数
  notes: number;       // 其中落成笔记的条数
  fallback: string;    // 无建议草稿的落脚点（回执文案要用）
} {
  let nextBoard = board;
  const accepted: string[] = [];
  const loose = fallbackLabel(board);
  let organized = 0;
  let unsorted = 0;
  let already = 0;
  let accounts = 0;
  let notes = 0;

  /* 先把主页的草稿处理掉：账号节点要先立起来，后面同一批里的笔记才能按作者挂到它下面，
   * 而不是先各自落成「随手记」再把主页并进来（那是上一版留下十几行 0 篇的直接原因）。 */
  const ordered = [
    ...inbox.items.filter(i => i.kind === 'profile'),
    ...inbox.items.filter(i => i.kind !== 'profile' && suggestionLabel(i.suggest)),
    ...inbox.items.filter(i => i.kind !== 'profile' && !suggestionLabel(i.suggest))
  ];

  for (const item of ordered) {
    const name = (item.authorName || authorFromTitle(item.kind, item.title)).trim();
    if (item.kind === 'profile') {
      const known = hasAccount(nextBoard, item.authorId || item.id) || (name !== '' && hasAccountName(nextBoard, name));
      if (known) { already += 1; accepted.push(item.id); continue; }
      const suggested = suggestionLabel(item.suggest);
      if (!suggested) unsorted += 1;
      const payload = inboxItemPayload(item, { domainId: '', directionId: '', label: suggested || loose }, '', [], false);
      nextBoard = capture(nextBoard, payload, now).board;
      organized += 1;
      accounts += 1;
      accepted.push(item.id);
      continue;
    }
    if (nextBoard.notes[item.id]) { already += 1; accepted.push(item.id); continue; }
    const suggested = suggestionLabel(item.suggest);
    if (!suggested) unsorted += 1;
    const payload = inboxItemPayload(item, { domainId: '', directionId: '', label: suggested || loose }, '', [], false);
    nextBoard = capture(nextBoard, payload, now).board;
    organized += 1;
    notes += 1;
    accepted.push(item.id);
  }
  const nextInbox: Inbox = {
    version: 1,
    items: [],
    dismissed: [...inbox.dismissed, ...accepted]
  };
  return {
    board: nextBoard, inbox: nextInbox, organized, unsorted, already, accounts, notes, fallback: loose
  };
}

/** 树上是否已经有这个名字的账号（主页草稿来自标签页，常常没有 userId） */
function hasAccountName(board: Board, name: string): boolean {
  for (const d of board.domains) {
    for (const r of d.directions) {
      if (r.accounts.some(a => a.name === name)) return true;
    }
  }
  return false;
}

/** 笔记 / 主页地址里那串 24 位 id —— 兜底草稿也要按它去重，
 *  否则同一个笔记页「快照成功」与「快照失败」两条路径会各自派生一个 pg- id，
 *  下次归纳就漏进第二条。 */
function idFromPath(pathname: string): string {
  const m = /^\/(?:explore|user\/profile)\/([0-9a-f]{24})$/i.exec(pathname);
  return m ? m[1] : '';
}

export function tabDraftFromUrl(url: string, title: string, now = Date.now()): InboxItem | null {
  try {
    const u = new URL(url);
    const pathname = u.pathname;
    let kind: InboxItem['kind'] = 'page';
    if (/^\/explore\/[0-9a-f]{24}$/i.test(pathname)) kind = 'note';
    else if (/^\/user\/profile\/[0-9a-f]{24}$/i.test(pathname)) kind = 'profile';
    const id = idFromPath(pathname) || derivePageNoteId(pathname);
    return {
      id,
      kind,
      title: cleanPageTitle(kind, title) || '未命名页面',
      href: `${u.origin}${pathname}`,
      authorName: '',
      authorId: '',
      avatar: '',
      suggest: suggestDomain(title || '', ''),
      sweptAt: now
    };
  } catch {
    return null;
  }
}

/** 收进红笺：草稿出箱（并记入 dismissed，避免被下一次归纳再塞回来） */
export function inboxAccept(inbox: Inbox, id: string): Inbox {
  return {
    version: 1,
    items: inbox.items.filter(i => i.id !== id),
    dismissed: inbox.dismissed.includes(id) ? inbox.dismissed : [...inbox.dismissed, id]
  };
}

/** 多选：一并收进红笺（出箱 + 逐个记 dismissed） */
export function inboxAcceptMany(inbox: Inbox, ids: string[]): Inbox {
  let cur = inbox;
  for (const id of ids) cur = inboxAccept(cur, id);
  return cur;
}

/** 多选：一并去掉（出箱 + 逐个记 dismissed） */
export function inboxDismissMany(inbox: Inbox, ids: string[]): Inbox {
  let cur = inbox;
  for (const id of ids) cur = inboxDismiss(cur, id);
  return cur;
}

/** 去掉：草稿出箱，同样不再被扫回来 */
export function inboxDismiss(inbox: Inbox, id: string): Inbox {
  return inboxAccept(inbox, id);
}

/** 草稿 → 收藏动作（kind 决定 note / account；作者未知记成「随手记」）。
 *  账号名的取法：真实作者 → 主页昵称 → 「随手记」。
 *  账号 id 的取法：平台 userId → 主页自身 id → 由名字派生。
 *  最后这条是重点：作者未知的笔记 / 普通页**共用同一个**「随手记」节点（按名字派生 id），
 *  而不是每条草稿各建一个账号 —— 上一版一整理就在树上长出十几行「随手记 0 篇」，
 *  而且同一批页面散成十几行谁也认不出来。主页草稿有自己的 id，落成同名账号节点。 */
export function inboxItemPayload(item: InboxItem, path: { domainId: string; directionId: string; label: string }, annotation: string, tags: string[], starred: boolean): CapturePayload {
  const isProfile = item.kind === 'profile';
  const accountName = item.authorName
    || authorFromTitle(item.kind, item.title)
    || '随手记';
  const accountId = item.authorId
    || (isProfile ? item.id : derivedId('account', accountName));
  return {
    kind: isProfile ? 'account' : 'note',
    noteId: isProfile ? null : item.id,
    noteTitle: isProfile ? '' : item.title,
    href: item.href,
    accountId,
    accountName,
    avatar: item.avatar,
    ...(item.cover ? { cover: item.cover } : {}),
    ...(isProfile ? {} : { body: item.body, postedAt: item.postedAt }),
    ...(isProfile && item.profile ? { profile: item.profile } : {}),
    path,
    annotation: annotation.trim(),
    tags,
    starred: starred && !isProfile
  };
}
