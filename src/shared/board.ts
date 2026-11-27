/* 红笺 · 树操作（唯一真相源）
 *
 * 全都是纯函数：不碰 window / document / chrome，不联网、不写存储、不注册事件。
 * 任何一次「收藏」都必须经过 capture()，它保证：
 *   1. 同一 noteId 重复收藏不会长出重复节点；
 *   2. 账号按 userId 复用，不按昵称建第二个号（更正昵称只改名字，不换节点）；
 *   3. 标签页标题永远用「确认后的账号名」，不自动信任页面识别结果。
 */
import type {
  Board, DomainNode, DirectionNode, AccountNode, AccountProfile, SavedNote,
  PathRef, CapturePayload
} from './types';
import { makeTabTitle } from './title.ts';

export const STORAGE_KEY = 'rednote.board.v1';

export function emptyBoard(): Board {
  return { version: 1, domains: [], notes: {}, lastPath: null };
}

/** 只用一个单调、无随机性的 id，保证同一输入永远得到同一棵树（便于门禁比对） */
export function derivedId(prefix: string, seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${prefix}-${(h >>> 0).toString(36)}`;
}

function clean(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

/** 主页那一行的平台数字：只留原文短串，别把整段文字当数字存进来。
 *  只做长度与类型把关，绝不换算「1万」这类写法（用户要的就是页面上那个样子）。 */
function cleanStats(raw: AccountProfile['stats']): AccountProfile['stats'] {
  if (!raw) return undefined;
  const short = (v: unknown): string => {
    const s = clean(v);
    return s && s.length <= 12 ? s : '';
  };
  const out: NonNullable<AccountProfile['stats']> = {
    follows: short(raw.follows), fans: short(raw.fans), likes: short(raw.likes),
    capturedAt: typeof raw.capturedAt === 'number' && raw.capturedAt > 0 ? raw.capturedAt : 0
  };
  if (!out.follows && !out.fans && !out.likes) return undefined;
  if (!out.capturedAt) delete out.capturedAt;
  return out;
}

/** 主页资料：只留页面上真写着的那几行，空字段直接不写 */
function cleanProfile(raw: AccountProfile | undefined): AccountProfile | undefined {
  if (!raw) return undefined;
  const out: AccountProfile = {
    redId: clean(raw.redId), ipLocation: clean(raw.ipLocation), bio: clean(raw.bio),
    href: clean(raw.href), avatar: clean(raw.avatar)
  };
  const stats = cleanStats(raw.stats);
  if (stats) out.stats = stats;
  const keys = Object.keys(out).filter(k => out[k as keyof AccountProfile]);
  if (keys.length === 0) return undefined;
  for (const k of Object.keys(out)) if (!out[k as keyof AccountProfile]) delete out[k as keyof AccountProfile];
  return out;
}

export function listPaths(board: Board): PathRef[] {
  const out: PathRef[] = [];
  for (const domain of board.domains) {
    for (const direction of domain.directions) {
      out.push({
        domainId: domain.id,
        directionId: direction.id,
        label: `${domain.name} / ${direction.name}`
      });
    }
  }
  return out;
}

/** 新建或复用一个「领域 / 方向」位置；名字相同就复用，不产生重复层级 */
export function ensurePath(board: Board, domainName: string, directionName: string): { board: Board; path: PathRef } {
  const dName = clean(domainName) || '未命名领域';
  const rName = clean(directionName) || '未命名方向';
  const domains: DomainNode[] = board.domains.map(d => ({
    ...d, directions: d.directions.map(r => ({ ...r, accounts: r.accounts.map(a => ({ ...a, noteIds: [...a.noteIds] })) }))
  }));
  let domain = domains.find(d => d.name === dName);
  const now = Date.now();
  if (!domain) {
    domain = { id: derivedId('domain', dName), name: dName, directions: [], createdAt: now };
    domains.push(domain);
  }
  let direction = domain.directions.find(r => r.name === rName);
  if (!direction) {
    direction = { id: derivedId('direction', `${dName}/${rName}`), name: rName, accounts: [], createdAt: now };
    domain.directions.push(direction);
  }
  const path: PathRef = { domainId: domain.id, directionId: direction.id, label: `${dName} / ${rName}` };
  return { board: { ...board, domains }, path };
}

/** 在已有领域下新建一个方向（同名复用，不重复建） */
export function addDirection(board: Board, domainName: string, directionName: string): Board {
  return ensurePath(board, domainName, directionName).board;
}

/** 收藏一条笔记：幂等 + 账号按 id 复用 + 标题跟随确认后的账号名 */
export function capture(
  board: Board,
  payload: CapturePayload,
  now = Date.now()
): { board: Board; note: SavedNote | null; tabTitle: string } {
  const accountName = clean(payload.accountName) || '未命名账号';
  const noteTitle = clean(payload.noteTitle) || '未命名笔记';
  const tabTitle = makeTabTitle(accountName, noteTitle);
  if (payload.kind === 'account' || !payload.noteId) {
    // 只收藏账号：建空账号节点（带备注与标签），不写笔记，也不改标题；
    // 重复归纳同一个号时，备注与标签同步更新到它的全部挂载点
    const withPath = ensurePath(board, payload.path.label.split(' / ')[0] || '', payload.path.label.split(' / ')[1] || '');
    const accountId = clean(payload.accountId) || derivedId('account', accountName);
    const placed = placeAccount(withPath.board, withPath.path, {
      id: accountId,
      // 主页草稿常常只有 basicInfo 的头像（DOM 里按尺寸猜的那张会落空），
      // 所以 avatar 缺省时从 profile.avatar 补上 —— 树上与阅读器都要有脸。
      name: accountName,
      avatar: clean(payload.avatar) || clean(payload.profile?.avatar),
      noteIds: [], createdAt: now,
      annotation: clean(payload.annotation),
      tags: (payload.tags || []).map(t => clean(t)).filter(Boolean),
      profile: payload.profile ? cleanProfile(payload.profile) : undefined
    });
    let next = setAccountTags(
      setAccountAnnotation(placed, accountId, clean(payload.annotation)),
      accountId,
      (payload.tags || []).map(t => clean(t)).filter(Boolean)
    );
    // 主页资料是「页面写着的那几行」：归纳顺序不同、有的草稿只拿到封面时，
    // 后到的非空字段并进去，已存的不被空值抹掉。
    if (payload.profile) next = setAccountProfile(next, accountId, payload.profile);
    return { board: { ...next, lastPath: withPath.path }, note: null, tabTitle: '' };
  }

  const { board: withPath, path } = ensurePath(
    board,
    payload.path.label.split(' / ')[0] || '',
    payload.path.label.split(' / ')[1] || ''
  );
  const domains = withPath.domains.map(d => ({
    ...d, directions: d.directions.map(r => ({ ...r, accounts: r.accounts.map(a => ({ ...a, noteIds: [...a.noteIds] })) }))
  }));
  const domain = domains.find(d => d.id === path.domainId)!;
  const direction = domain.directions.find(r => r.id === path.directionId)!;

  const note: SavedNote = {
    id: payload.noteId,
    title: noteTitle,
    accountId: clean(payload.accountId) || derivedId('account', accountName),
    accountName,
    avatar: clean(payload.avatar),
    domainId: path.domainId,
    directionId: path.directionId,
    domainName: domain.name,
    directionName: direction.name,
    annotation: clean(payload.annotation),
    tags: (payload.tags || []).map(t => clean(t)).filter(Boolean),
    starred: payload.starred === true,
    savedAt: now,
    tabTitle,
    href: clean(payload.href),
    // 2026-11-23：封面与正文来自页面当时已经渲染出来的内容。
    // 空值不写，旧数据 / 只记了标题的情况照常工作。
    ...(clean(payload.cover) ? { cover: clean(payload.cover) } : {}),
    ...(clean(payload.body) ? { body: clean(payload.body) } : {}),
    ...(clean(payload.postedAt) ? { postedAt: clean(payload.postedAt) } : {})
  };

  // 幂等：若这条笔记已在别的位置，先从旧账号的 noteIds 里摘掉
  const previous = withPath.notes[payload.noteId];
  if (previous) {
    for (const d of domains) {
      for (const r of d.directions) {
        for (const a of r.accounts) {
          a.noteIds = a.noteIds.filter(id => id !== payload.noteId);
        }
      }
    }
  }

  let account = direction.accounts.find(a => a.id === note.accountId);
  if (!account) {
    account = { id: note.accountId, name: accountName, avatar: note.avatar, noteIds: [], createdAt: now };
    direction.accounts.push(account);
  } else {
    account.name = accountName;      // 更正昵称 → 只改名，不新建节点
    if (note.avatar) account.avatar = note.avatar;
  }
  if (!account.noteIds.includes(payload.noteId)) account.noteIds.push(payload.noteId);

  return {
    board: {
      version: 1,
      domains,
      notes: { ...withPath.notes, [payload.noteId]: note },
      lastPath: path
    },
    note,
    tabTitle
  };
}

function placeAccount(board: Board, path: PathRef, account: AccountNode): Board {
  const domains = board.domains.map(d => ({
    ...d, directions: d.directions.map(r => ({ ...r, accounts: [...r.accounts] }))
  }));
  const domain = domains.find(d => d.id === path.domainId);
  const direction = domain?.directions.find(r => r.id === path.directionId);
  if (direction && !direction.accounts.some(a => a.id === account.id)) {
    direction.accounts.push(account);
  }
  return { ...board, domains };
}

export function noteCount(board: Board): number {
  return Object.keys(board.notes).length;
}

export function accountCount(board: Board): number {
  const ids = new Set<string>();
  for (const d of board.domains) for (const r of d.directions) for (const a of r.accounts) ids.add(a.id);
  return ids.size;
}

export function recentNotes(board: Board, limit = 6): SavedNote[] {
  return Object.values(board.notes).sort((a, b) => b.savedAt - a.savedAt).slice(0, limit);
}

export function search(board: Board, query: string): SavedNote[] {
  const q = clean(query).toLowerCase();
  if (!q) return [];
  return Object.values(board.notes)
    .filter(n => n.archived !== true)
    .filter(n =>
      [n.title, n.accountName, n.annotation, n.domainName, n.directionName, ...n.tags]
        .some(v => v.toLowerCase().includes(q))
    ).sort((a, b) => b.savedAt - a.savedAt);
}

/** 重命名领域 / 方向 / 账号；笔记里的冗余名称同步更新 */
export function renameNode(board: Board, kind: 'domain' | 'direction' | 'account', id: string, name: string): Board {
  const next = clean(name);
  if (!next) return board;
  const domains = board.domains.map(d => ({
    ...d,
    name: kind === 'domain' && d.id === id ? next : d.name,
    directions: d.directions.map(r => ({
      ...r,
      name: kind === 'direction' && r.id === id ? next : r.name,
      accounts: r.accounts.map(a => (kind === 'account' && a.id === id ? { ...a, name: next } : a))
    }))
  }));
  const notes: Record<string, SavedNote> = {};
  for (const [key, n] of Object.entries(board.notes)) {
    let changed = n;
    if (kind === 'domain' && n.domainId === id) changed = { ...changed, domainName: next };
    if (kind === 'direction' && n.directionId === id) changed = { ...changed, directionName: next };
    if (kind === 'account' && n.accountId === id) {
      changed = { ...changed, accountName: next, tabTitle: makeTabTitle(next, n.title) };
    }
    notes[key] = changed;
  }
  return { ...board, domains, notes };
}

export function removeNote(board: Board, noteId: string): Board {
  const notes = { ...board.notes };
  const gone = notes[noteId];
  delete notes[noteId];
  if (!gone) return board;
  const domains = board.domains.map(d => ({
    ...d, directions: d.directions.map(r => ({
      ...r, accounts: r.accounts.map(a => ({
        ...a, noteIds: a.noteIds.filter(id => id !== noteId)
      }))
    }))
  }));
  return { ...board, domains, notes };
}

/** 一个账号节点还「有东西」吗：笔记、批注、标签、主页资料，四样里至少一样。
 *  只按账号自己的字段判断，不数别的方向下的同名节点 —— 同一个号可能挂在多处。 */
function accountHasContent(board: Board, account: AccountNode): boolean {
  const live = account.noteIds.filter(id => !!board.notes[id]);
  if (live.length > 0) return true;
  if (clean(account.annotation)) return true;
  if ((account.tags || []).some(t => clean(t))) return true;
  if (account.profile && Object.keys(account.profile).length > 0) return true;
  return false;
}

export interface EmptyAccountRow {
  domainId: string;
  domainName: string;
  directionId: string;
  directionName: string;
  accountId: string;
  accountName: string;
}

/**
 * 找出「空账号」：没有任何笔记，也没有批注 / 标签 / 主页资料。
 *
 * 这些行是老版本一键整理留下的尾巴（每条草稿各建一个「随手记」，树上长出十几行 0 篇），
 * 也可能是把某账号最后一篇移除之后剩下的壳。它们不带任何用户写过的东西，
 * 但删除仍然是**用户按一下才发生**的动作 —— 这里只负责数清楚。
 */
export function emptyAccounts(board: Board): EmptyAccountRow[] {
  const out: EmptyAccountRow[] = [];
  for (const d of board.domains) {
    for (const r of d.directions) {
      for (const a of r.accounts) {
        if (accountHasContent(board, a)) continue;
        out.push({
          domainId: d.id, domainName: d.name,
          directionId: r.id, directionName: r.name,
          accountId: a.id, accountName: a.name
        });
      }
    }
  }
  return out;
}

/** 清掉空账号。方向与领域是用户搭的结构，一个不动（哪怕它因此暂时没有账号） */
export function pruneEmptyAccounts(board: Board): { board: Board; removed: number } {
  const before = emptyAccounts(board).length;
  if (before === 0) return { board, removed: 0 };
  const domains = board.domains.map(d => ({
    ...d,
    directions: d.directions.map(r => ({ ...r, accounts: r.accounts.filter(a => accountHasContent(board, a)) }))
  }));
  return { board: { ...board, domains }, removed: before };
}

/** 把一条笔记挪到另一个「领域 / 方向」，账号节点跟着走 */export function moveNote(board: Board, noteId: string, target: PathRef): Board {
  const note = board.notes[noteId];
  if (!note) return board;
  const { board: withPath, path } = ensurePath(board, target.label.split(' / ')[0] || '', target.label.split(' / ')[1] || '');
  const domains = withPath.domains.map(d => ({
    ...d, directions: d.directions.map(r => ({
      ...r, accounts: r.accounts.map(a => ({ ...a, noteIds: a.noteIds.filter(id => id !== noteId) }))
    }))
  }));
  const domain = domains.find(d => d.id === path.domainId)!;
  const direction = domain.directions.find(r => r.id === path.directionId)!;
  let account = direction.accounts.find(a => a.id === note.accountId);
  if (!account) {
    account = { id: note.accountId, name: note.accountName, avatar: note.avatar, noteIds: [], createdAt: Date.now() };
    direction.accounts.push(account);
  }
  if (!account.noteIds.includes(noteId)) account.noteIds.push(noteId);
  const moved: SavedNote = {
    ...note, domainId: path.domainId, directionId: path.directionId,
    domainName: domain.name, directionName: direction.name
  };
  return { ...withPath, domains, notes: { ...withPath.notes, [noteId]: moved }, lastPath: path };
}

/** 写账号批注（M3 账号卡）：同名账号可能挂在多个方向下，全部位置一起改 */
export function setAccountAnnotation(board: Board, accountId: string, text: string): Board {
  const annotation = clean(text);
  const domains = board.domains.map(d => ({
    ...d, directions: d.directions.map(r => ({
      ...r, accounts: r.accounts.map(a => (
        a.id === accountId ? { ...a, annotation } : a
      ))
    }))
  }));
  return { ...board, domains };
}

/** 写账号标签（账号归纳面板收集）：全部位置一起改 */
export function setAccountTags(board: Board, accountId: string, tags: string[]): Board {
  const cleanTags = (tags || []).map(t => clean(t)).filter(Boolean);
  const domains = board.domains.map(d => ({
    ...d, directions: d.directions.map(r => ({
      ...r, accounts: r.accounts.map(a => (
        a.id === accountId ? { ...a, tags: cleanTags } : a
      ))
    }))
  }));
  return { ...board, domains };
}

/** 写账号主页资料（主页归纳时收集）：全部位置一起改，空字段不覆盖已有值 */
export function setAccountProfile(board: Board, accountId: string, profile: AccountProfile | undefined): Board {
  const next = cleanProfile(profile);
  if (!next) return board;
  const domains = board.domains.map(d => ({
    ...d, directions: d.directions.map(r => ({
      ...r, accounts: r.accounts.map(a => (
        a.id === accountId ? { ...a, profile: { ...(a.profile || {}), ...next } } : a
      ))
    }))
  }));
  return { ...board, domains };
}

/** 标识（星标）：给「以后一定要回来」的记号，开关一次 */
export function toggleStar(board: Board, noteId: string): Board {
  const note = board.notes[noteId];
  if (!note) return board;
  return { ...board, notes: { ...board.notes, [noteId]: { ...note, starred: !note.starred } } };
}

/* ---- 归档（原型右栏「归档」与多选条「归档」/「未归档」视图）-----------
 * 归档只是「先收起来」：笔记还在树里、还能数到，只是默认视图不列它。
 * 不写任何远端状态、不关标签页 —— COMPLIANCE §2.1 的「只休眠不关闭」之外多一条
 * 「只标记不搬运」。恢复就是把标记抹掉。 */

/** 归档 / 恢复一批笔记。archived=true 时记下时间，false 时把标记整个摘掉 */
export function setArchived(board: Board, noteIds: string[], archived: boolean, now = Date.now()): Board {
  const ids = new Set(noteIds);
  if (ids.size === 0) return board;
  let changed = false;
  const notes: Record<string, SavedNote> = {};
  for (const [key, note] of Object.entries(board.notes)) {
    if (!ids.has(key)) { notes[key] = note; continue; }
    changed = true;
    if (archived) {
      notes[key] = { ...note, archived: true, archivedAt: note.archivedAt || now };
    } else {
      const { archived: _a, archivedAt: _t, ...rest } = note;
      notes[key] = rest;
    }
  }
  return changed ? { ...board, notes } : board;
}

export function archiveNotes(board: Board, noteIds: string[], now = Date.now()): Board {
  return setArchived(board, noteIds, true, now);
}

export function unarchiveNotes(board: Board, noteIds: string[]): Board {
  return setArchived(board, noteIds, false);
}

/** 已归档的笔记，最近归档的在前（原型「未归档」视图的反面，设置面板也要用） */
export function archivedNotes(board: Board): SavedNote[] {
  return Object.values(board.notes)
    .filter(n => n.archived === true)
    .sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));
}

/** 给一批笔记加标签（多选条「加标签」）：已有的不重复加 */
export function addTagsToNotes(board: Board, noteIds: string[], tags: string[]): Board {
  const add = (tags || []).map(t => clean(t)).filter(Boolean);
  const ids = new Set(noteIds);
  if (add.length === 0 || ids.size === 0) return board;
  let changed = false;
  const notes: Record<string, SavedNote> = {};
  for (const [key, note] of Object.entries(board.notes)) {
    if (!ids.has(key)) { notes[key] = note; continue; }
    const merged = [...note.tags];
    for (const t of add) if (!merged.includes(t)) merged.push(t);
    if (merged.length !== note.tags.length) changed = true;
    notes[key] = merged.length === note.tags.length ? note : { ...note, tags: merged };
  }
  return changed ? { ...board, notes } : board;
}

/** 删掉一个领域 / 方向 / 账号：它下面的笔记一起删（原型「删除」对话框就是这么说的）。
 *  返回删掉的笔记 id，调用方可以据此提示「一起删了 N 篇」。 */
export function removeBranch(
  board: Board,
  kind: 'domain' | 'direction' | 'account',
  id: string
): { board: Board; removedNotes: string[] } {
  const doomed: string[] = [];
  if (kind === 'account') {
    for (const d of board.domains) {
      for (const r of d.directions) {
        const a = r.accounts.find(x => x.id === id);
        if (a) doomed.push(...a.noteIds);
      }
    }
  } else if (kind === 'direction') {
    for (const d of board.domains) {
      const r = d.directions.find(x => x.id === id);
      if (r) for (const a of r.accounts) doomed.push(...a.noteIds);
    }
  } else {
    for (const d of board.domains) {
      if (d.id !== id) continue;
      for (const r of d.directions) for (const a of r.accounts) doomed.push(...a.noteIds);
    }
  }
  const gone = new Set(doomed.filter(nid => !!board.notes[nid]));

  const domains = board.domains
    .filter(d => !(kind === 'domain' && d.id === id))
    .map(d => ({
      ...d,
      directions: d.directions
        .filter(r => !(kind === 'direction' && r.id === id))
        .map(r => ({
          ...r,
          accounts: r.accounts
            .filter(a => !(kind === 'account' && a.id === id))
            .map(a => ({ ...a, noteIds: a.noteIds.filter(nid => !gone.has(nid)) }))
        }))
    }));

  const notes: Record<string, SavedNote> = {};
  for (const [key, note] of Object.entries(board.notes)) {
    if (!gone.has(key)) notes[key] = note;
  }
  return { board: { ...board, domains, notes }, removedNotes: [...gone] };
}

/** 把一个账号连同它的笔记挪到另一个「领域 / 方向」（原型「移动到…」） */
export function moveAccount(board: Board, accountId: string, fromDirectionId: string, target: PathRef): Board {
  let moving: AccountNode | null = null;
  for (const d of board.domains) {
    const r = d.directions.find(x => x.id === fromDirectionId);
    const a = r?.accounts.find(x => x.id === accountId);
    if (a) { moving = a; break; }
  }
  if (!moving) return board;
  const withPath = ensurePath(board, target.label.split(' / ')[0] || '', target.label.split(' / ')[1] || '');
  const domains = withPath.board.domains.map(d => ({
    ...d,
    directions: d.directions.map(r => {
      if (r.id === fromDirectionId) {
        return { ...r, accounts: r.accounts.filter(a => a.id !== accountId) };
      }
      if (r.id === withPath.path.directionId) {
        const already = r.accounts.find(a => a.id === accountId);
        return already
          ? { ...r, accounts: r.accounts.map(a => (a.id === accountId ? { ...a, noteIds: unique([...a.noteIds, ...moving!.noteIds]) } : a)) }
          : { ...r, accounts: [...r.accounts, { ...moving!, noteIds: [...moving!.noteIds] }] };
      }
      return r;
    })
  }));
  const notes: Record<string, SavedNote> = {};
  for (const [key, note] of Object.entries(withPath.board.notes)) {
    notes[key] = note.accountId === accountId && moving.noteIds.includes(key)
      ? { ...note, domainId: withPath.path.domainId, directionId: withPath.path.directionId,
        domainName: withPath.path.label.split(' / ')[0], directionName: withPath.path.label.split(' / ')[1] }
      : note;
  }
  return { ...withPath.board, domains, notes, lastPath: withPath.path };
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

/** 把一个账号加到一个方向下（快速添加账号：粘贴主页链接 → 归到某个方向）。
 *  同一个号（按 id）在这个方向下已经存在就复用，不重复长节点。 */
export function addAccount(
  board: Board,
  target: PathRef,
  account: { id: string; name: string; avatar?: string; href?: string; redId?: string }
): Board {
  const name = clean(account.name) || '未命名账号';
  const id = clean(account.id) || derivedId('account', name);
  const withPath = ensurePath(board, target.label.split(' / ')[0] || '', target.label.split(' / ')[1] || '');
  const domains = withPath.board.domains.map(d => ({
    ...d,
    directions: d.directions.map(r => {
      if (r.id !== withPath.path.directionId) return r;
      if (r.accounts.some(a => a.id === id)) return r;
      return {
        ...r,
        accounts: [...r.accounts, {
          id, name, avatar: clean(account.avatar), noteIds: [], createdAt: Date.now(),
          ...(clean(account.href) || clean(account.redId)
            ? { profile: { ...(clean(account.href) ? { href: clean(account.href) } : {}),
              ...(clean(account.redId) ? { redId: clean(account.redId) } : {}) } }
            : {})
        }]
      };
    })
  }));
  return { ...withPath.board, domains, lastPath: withPath.path };
}

/** 全部星标的笔记，收藏时间倒序（侧边栏把它顶在「最近」之上） */
export function starredNotes(board: Board): SavedNote[] {
  return Object.values(board.notes).filter(n => n.starred === true).sort((a, b) => b.savedAt - a.savedAt);
}

/** 账号是否已经在树的任何位置（按 userId，不按昵称）——收纳箱去重用 */
export function hasAccount(board: Board, accountId: string): boolean {
  for (const d of board.domains) {
    for (const r of d.directions) {
      if (r.accounts.some(a => a.id === accountId)) return true;
    }
  }
  return false;
}

/**
 * 右键记笔记落在非笔记页（首页 / 搜索页 / 别人的主页）时的稳定 id：
 * 只用 origin + pathname 派生 —— 同一页面永远得到同一条，换查询串不影响。
 * 账号未知时按用户选择记成「随手记」，之后在管理页改名/换位置归位。
 */
export function derivePageNoteId(pathname: string): string {
  return derivedId('pg', pathname);
}


/** 只读校验：导入外部数据时必须过这一关，拒绝形状不对的内容 */
export function validateBoard(raw: unknown): { ok: boolean; board: Board; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, board: emptyBoard(), error: '内容不是对象' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) return { ok: false, board: emptyBoard(), error: '缺少 version: 1' };
  if (!Array.isArray(obj.domains) || !obj.notes || typeof obj.notes !== 'object') {
    return { ok: false, board: emptyBoard(), error: '缺少 domains 或 notes' };
  }
  try {
    const board = JSON.parse(JSON.stringify(obj)) as Board;
    if (!Array.isArray(board.domains)) throw new Error('domains');
    return { ok: true, board, error: '' };
  } catch {
    return { ok: false, board: emptyBoard(), error: '内容无法完整读取' };
  }
}

export function toMarkdown(board: Board): string {
  const lines = ['# 红笺 · 我收进来的笔记', ''];
  for (const d of board.domains) {
    lines.push(`## ${d.name}`, '');
    for (const r of d.directions) {
      lines.push(`### ${r.name}`, '');
      for (const a of r.accounts) {
        lines.push(`#### ${a.name}`, '');
        for (const id of a.noteIds) {
          const n = board.notes[id];
          if (!n) continue;
          lines.push(`- ${n.title}${n.annotation ? ` — ${n.annotation}` : ''}`);
        }
        lines.push('');
      }
    }
  }
  if (lines.length <= 2) lines.push('还没有收进任何笔记。');
  return lines.join('\n');
}
