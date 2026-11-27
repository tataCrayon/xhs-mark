/* 红笺 · 独立管理页（React）
 *
 * 版式以 prototype/manager.html 为准（2026-11-23 重做）：三栏 = 树卡 / 账号卡 / 笔记网格。
 *   左栏 内容导航：领域块（色带 + 总数）、方向行（账号缩略 + 最近活跃）、账号行（头像 + 预览）、
 *        笔记行（缩略图 + 有批注）—— 每级一条导轨与肘线，收起时名字变灰；
 *        下面还有一张「最近收藏」卡。
 *   中栏 账号详情：头像 / 路径 / 名字 / 本地事实三格 / 账号批注 / 账号标签 / 动作；
 *        选中的是领域或方向时，这块换成分类概览（方向或账号清单，点一下就钻进去）。
 *   右栏 收藏的笔记：路径 + 大标题 + 说明 + 分段（这一层 / 我标注过的 / 全部收藏）
 *        + 封面网格（本地生成的封面，不加载任何远端图片）。
 *
 * 跳转链路（原型里重点验收的那条）：
 *   树节点 → 右栏筛选 + 中栏详情（账号卡或分类概览）；
 *   笔记行 / 笔记卡 → 中栏笔记详情；卡片上的「阅读」→ 插件内阅读器，「原页」→ 原页面；
 *   中栏的「在插件内打开」「聚焦标签页」「打开原页」同理。
 *
 * 头像与封面一律本地生成（名首字 / 按标题派生的色相），管理页不向平台发任何请求。
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useManager, rowKey, notesUnderKeys } from './store';
import { useShell, ManagerShell, QuickAdd, type ShellTarget } from './shell';
import { inboxItemPayload, inboxAccept, inboxAcceptMany, inboxDismiss, inboxDismissMany, autoOrganizeBySuggestion, suggestionLabel, fallbackLabel, cleanPageTitle, authorFromTitle, INBOX_FALLBACK_LABEL, emptyInbox, type InboxItem } from '../shared/inbox';
import {
  listPaths, noteCount, accountCount, renameNode,
  setAccountAnnotation, setAccountTags, capture, addDirection, toMarkdown, validateBoard,
  emptyAccounts, pruneEmptyAccounts, emptyBoard, setArchived,
  moveNote, moveAccount, addAccount, removeNote
} from '../shared/board';
import { accountFacts, accountStats, formatCapturedAt, filterNotes, allTags, formatSavedAt } from '../shared/views';
import { recentNotes } from '../shared/board';
import { LruBar } from '../shared/LruBar';
import { TabSwap, useLiveTab } from '../shared/TabSwap';
import { makeAccountTabTitle } from '../shared/title';
import { download, openExtensionPage, openOriginalPage } from '../shared/download';
import { ColumnSplit, layoutVars, useLayout, DEFAULT_LAYOUT } from '../shared/Columns';
import { MSG } from '../shared/messages';
import type { Board, AccountNode, DirectionNode, DomainNode, SavedNote } from '../shared/types';

type SweepReply = { ok: boolean; total: number; added: number; skipped: number };

async function sweepOpenTabs(): Promise<SweepReply | null> {
  const c = (globalThis as unknown as {
    chrome?: { runtime?: { sendMessage?: (message: unknown) => Promise<unknown> } };
  }).chrome;
  if (!c?.runtime?.sendMessage) return null;
  try {
    const reply = await c.runtime.sendMessage({ type: MSG.SWEEP_TABS }) as SweepReply | undefined;
    return reply && reply.ok ? reply : null;
  } catch {
    return null;
  }
}

/** 笔记卡的分段（原型右栏那三个按钮） */
type NoteSegment = 'scope' | 'annotated' | 'all';

/** 原型里每条笔记都是指向 reader.html 的链接（树行、卡片、最近收藏、账号下的清单）。
 *  管理页里点笔记就走同一条路：在插件内打开阅读器，管理页原样留在后面。 */
function openReader(noteId: string): void {
  openExtensionPage(`reader/reader.html?note=${encodeURIComponent(noteId)}`);
}

/** 「做手链的」不再拼成「做手链的的笔记」（原型已定稿的规则） */
function notesTitle(name: string): string {
  return name.endsWith('的') ? `${name}笔记` : `${name}的笔记`;
}

/** 笔记封面的色相：同一条笔记永远同一个颜色（本地派生，不取远端图） */
function hueOf(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) % 360;
  return h;
}

/** 首字：中文取首字，英文/数字取首字母大写 */
function initial(text: string): string {
  const t = (text || '').trim();
  if (!t) return '?';
  return t.slice(0, 1).toUpperCase();
}

/** 头像：有真实头像就用真实头像（收藏时页面上的那张），没有才落回首字色块 */
function AvatarDot({ name, src, size }: { name: string; src?: string; size?: 'sm' | 'md' | 'lg' | 'xl' }): React.ReactElement {
  const cls = size && size !== 'md' ? ` rn-avatar-fallback--${size}` : '';
  const imgCls = size && size !== 'md' ? ` rn-avatar--${size}` : '';
  if (src) return <img className={`rn-avatar${imgCls}`} src={src} alt="" loading="lazy" />;
  return (
    <span className={`rn-avatar-fallback${cls}`} aria-hidden="true">{initial(name)}</span>
  );
}

/** 一个领域下的全部笔记（树里数得出来的本地事实） */
function domainNotes(board: Board, domain: DomainNode): SavedNote[] {
  const ids = new Set<string>();
  for (const r of domain.directions) for (const a of r.accounts) for (const id of a.noteIds) ids.add(id);
  return [...ids].map(id => board.notes[id]).filter(Boolean);
}

function directionNotes(board: Board, direction: DirectionNode): SavedNote[] {
  const ids = new Set<string>();
  for (const a of direction.accounts) for (const id of a.noteIds) ids.add(id);
  return [...ids].map(id => board.notes[id]).filter(Boolean);
}

function accountNodes(board: Board, accountId: string): { domain: DomainNode; direction: DirectionNode; account: AccountNode }[] {
  const out: { domain: DomainNode; direction: DirectionNode; account: AccountNode }[] = [];
  for (const d of board.domains) {
    for (const r of d.directions) {
      const a = r.accounts.find(x => x.id === accountId);
      if (a) out.push({ domain: d, direction: r, account: a });
    }
  }
  return out;
}

/* ---- 左栏：内容导航卡 + 最近收藏卡 ---- */

interface EditState { key: string; kind: 'domain' | 'direction' | 'account'; id: string; name: string }

function NavCard(): React.ReactElement {
  const board = useManager(s => s.board);
  const expanded = useManager(s => s.expanded);
  const toggle = useManager(s => s.toggle);
  const select = useManager(s => s.select);
  const selection = useManager(s => s.selection);
  const filters = useManager(s => s.filters);
  const setFilters = useManager(s => s.setFilters);
  const apply = useManager(s => s.apply);
  const setNotice = useManager(s => s.setNotice);
  const organize = useManager(s => s.organize);
  const multi = useManager(s => s.multi);
  const clearMulti = useManager(s => s.clearMulti);
  const setOrganize = useManager(s => s.setOrganize);
  const toggleMulti = useManager(s => s.toggleMulti);
  const openMenu = useShell(s => s.openMenu);
  const openDialog = useShell(s => s.openDialog);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [creating, setCreating] = useState(false);
  const [newParent, setNewParent] = useState('');
  const [newName, setNewName] = useState('');

  const saveRename = (): void => {
    if (edit && edit.name.trim()) {
      apply(renameNode(board, edit.kind, edit.id, edit.name));
      setNotice(`已把「${edit.name.trim()}」改名，它下面的东西都跟着走。`);
    }
    setEdit(null);
  };
  const startRename = (key: string, kind: EditState['kind'], id: string, name: string): void => {
    setEdit({ key, kind, id, name });
  };
  const renameRow = (key: string, kind: EditState['kind'], id: string): React.ReactElement => (
    <span className="rn-rename">
      <input
        className="rn-input"
        value={edit?.key === key ? edit.name : ''}
        aria-label="新的名字"
        autoFocus
        onChange={e => setEdit({ key, kind, id, name: e.target.value })}
        onKeyDown={e => {
          if (e.key === 'Enter') saveRename();
          if (e.key === 'Escape') setEdit(null);
        }}
      />
      <button className="rn-btn rn-btn--tiny" type="button" onClick={saveRename}>保存</button>
    </span>
  );

  /* 折叠全部：把当前展开过的都收起来；再按一次全部展开（按钮文案跟着当前状态走，
     原型 manager.js 同一条规矩 —— 收起后再看「全部收起」会不知道树处在什么状态） */
  const allKeys = useMemo(() => {
    const keys: string[] = [];
    for (const d of board.domains) {
      keys.push(`d:${d.id}`);
      for (const r of d.directions) {
        keys.push(`r:${r.id}`);
        for (const a of r.accounts) keys.push(`a:${a.id}`);
      }
    }
    return keys;
  }, [board.domains]);
  const anyOpen = allKeys.some(k => expanded[k] !== false);
  const toggleAll = (): void => {
    const next: Record<string, boolean> = {};
    for (const k of allKeys) next[k] = !anyOpen;
    useManager.setState({ expanded: next });
  };

  const createDirection = (): void => {
    const name = newName.trim();
    const parent = board.domains.find(d => d.id === newParent) || board.domains[0];
    if (!name || !parent) { setCreating(false); return; }
    apply(addDirection(board, parent.name, name));
    setNotice(`已在「${parent.name}」下新建方向「${name}」。`);
    setCreating(false);
    setNewName('');
  };

  const totalNotes = noteCount(board);
  const accounts = accountCount(board);
  const directions = board.domains.reduce((n, d) => n + d.directions.length, 0);
  /* 正在浏览的账号数：树里挂着的账号有多少个（本地事实，不读平台） */
  const rows = board.domains.reduce((n, d) => n + d.directions.reduce((m, r) => m + r.accounts.length, 0), 0);

  const selectDomain = (domain: DomainNode): void => {
    select({ kind: 'domain', id: domain.id });
    setFilters({ domainId: domain.id, directionId: null, accountId: null, annotatedOnly: false, tag: null });
  };
  const selectDirection = (domain: DomainNode, direction: DirectionNode): void => {
    select({ kind: 'direction', id: direction.id });
    setFilters({ domainId: domain.id, directionId: direction.id, accountId: null, annotatedOnly: false, tag: null });
  };
  const selectAccount = (domain: DomainNode, direction: DirectionNode, account: AccountNode): void => {
    select({ kind: 'account', id: account.id });
    setFilters({ domainId: domain.id, directionId: direction.id, accountId: account.id, annotatedOnly: false, tag: null });
  };

  const nodeClass = (kind: string, on: boolean, collapsed = false, picked = false): string =>
    `rn-node rn-node--${kind}${on ? ' is-selected' : ''}${picked ? ' is-multi' : ''}${collapsed ? ' is-collapsed' : ''}`;

  /* 点一行：整理模式下就是勾一下（不必按 ⌘）；⌘ / Ctrl 也是勾；
     Shift 按可见行做区间多选（原型侧边栏与管理页同一条规矩）；
     其余情况是「选中并清空之前勾的」—— 不清的话，隐藏的旧选择会被后面的批量动作带上 */
  const visibleKeys = useRef<string[]>([]);
  visibleKeys.current = (() => {
    const out: string[] = [];
    for (const d of board.domains) {
      if (expanded[`d:${d.id}`] === false) { out.push(`d:${d.id}`); continue; }
      out.push(`d:${d.id}`);
      for (const r of d.directions) {
        out.push(`r:${r.id}`);
        if (expanded[`r:${r.id}`] === false) continue;
        for (const a of r.accounts) {
          out.push(`a:${a.id}`);
          if (expanded[`a:${a.id}`] === false) continue;
          for (const id of a.noteIds) out.push(`n:${id}`);
        }
      }
    }
    return out;
  })();
  const rowClick = (e: React.MouseEvent, key: string, pick: () => void): void => {
    if (e.shiftKey && multi.length > 0) {
      e.preventDefault();
      const order = visibleKeys.current;
      const from = order.indexOf(multi[multi.length - 1]);
      const to = order.indexOf(key);
      if (from >= 0 && to >= 0) {
        const [a, b] = from <= to ? [from, to] : [to, from];
        const range = order.slice(a, b + 1);
        useManager.setState({ multi: [...new Set([...multi, ...range])] });
        return;
      }
    }
    if (organize || e.metaKey || e.ctrlKey) { e.preventDefault(); toggleMulti(key); return; }
    if (multi.length > 0) clearMulti();
    pick();
  };
  /* F2 是原型菜单里写着的快捷键：行上按 F2 就是重命名（笔记除外——标题来自页面，改的是页面不是这里）；
     Delete / Backspace 直接开删除确认（原型 manage.js 同一个键位） */
  const rowKeyDown = (e: React.KeyboardEvent, target: ShellTarget): void => {
    if (e.key === 'F2' && target.kind !== 'note') {
      e.preventDefault();
      openDialog('rename', target);
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      openDialog('delete', target);
    }
  };
  /* 右键：先保证这一行在选中态里（否则用户会以为菜单作用在别处），再弹菜单 */
  const rowMenu = (e: React.MouseEvent, target: ShellTarget): void => {
    e.preventDefault();
    e.stopPropagation();
    openMenu(target, e.clientX, e.clientY);
  };

  return (
    <section className="rn-panel rn-nav" aria-labelledby="rn-nav-title" data-nav>
      <header className="rn-nav__head">
        <div className="rn-nav__heading">
          <h2 className="rn-nav__title" id="rn-nav-title">内容导航</h2>
          <p className="rn-nav__summary">
            <strong>{totalNotes} 篇笔记</strong>
            <span>{accounts} 个账号</span>
            <span>{directions} 个方向</span>
          </p>
        </div>
        <div className="rn-nav__actions">
          <button className="rn-nav__act" type="button" data-new-node
            onClick={() => openDialog('new')}>新建方向</button>
          <button className="rn-nav__act" type="button" data-collapse-all onClick={toggleAll}>
            {anyOpen ? '全部收起' : '全部展开'}
          </button>
        </div>
      </header>

      <div className="rn-nav__legend" aria-hidden="true">
        <span className="rn-legend__item rn-legend__item--domain"><i className="rn-legend__mark" />领域</span>
        <span className="rn-legend__item rn-legend__item--direction"><i className="rn-legend__mark" />方向</span>
        <span className="rn-legend__item rn-legend__item--account"><i className="rn-legend__mark" />账号</span>
        <span className="rn-legend__item rn-legend__item--note"><i className="rn-legend__mark" />笔记</span>
      </div>

      {board.domains.length === 0 && (
        <p className="rn-empty__lead" style={{ margin: '4px 12px 12px' }}>
          这棵树还空着。在小红书笔记详情页点「收藏到红笺」，或去收纳箱把打开中的页面整理进来。
        </p>
      )}

      <ul className="rn-tree" role="tree" aria-label="红笺的树">
        {board.domains.map(domain => {
          const dKey = `d:${domain.id}`;
          const dOpen = expanded[dKey] !== false;
          const notes = domainNotes(board, domain);
          const accountTotal = domain.directions.reduce((n, r) => n + r.accounts.length, 0);
          const dirCount = domain.directions.length;
          const latest = notes.slice().sort((a, b) => b.savedAt - a.savedAt)[0];
          /* 原型的预览句：「N 个方向，最近收 <标题>」—— 先给结构规模，再给最新一条 */
          const latestText = latest
            ? `${dirCount} 个方向，最近收 ${latest.title}`
            : `${dirCount} 个方向，${accountTotal} 个账号还没有笔记`;
          return (
            <li key={domain.id} role="treeitem" aria-expanded={dOpen}
              aria-selected={multi.includes(dKey) ? 'true' : undefined}>
              <div className={nodeClass('domain', filters.domainId === domain.id && !filters.directionId, !dOpen, multi.includes(dKey))}
                onContextMenu={e => rowMenu(e, { kind: 'domain', id: domain.id, name: domain.name })}>
                <button className="rn-node__twisty" type="button" aria-label={dOpen ? `折叠 ${domain.name}` : `展开 ${domain.name}`}
                  aria-expanded={dOpen} onClick={() => toggle(dKey)}>{dOpen ? '▾' : '▸'}</button>
                {edit?.key === dKey ? renameRow(dKey, 'domain', domain.id) : (
                  <button className="rn-node__main" type="button" data-select="domain" data-name={domain.name}
                    aria-current={filters.domainId === domain.id && !filters.directionId ? 'true' : undefined}
                    onClick={e => rowClick(e, dKey, () => selectDomain(domain))}
                    onKeyDown={e => rowKeyDown(e, { kind: 'domain', id: domain.id, name: domain.name })}>
                    <span className="rn-node__body">
                      <span className="rn-node__titleline">
                        <span className="rn-node__name">{domain.name}</span>
                        <span className="rn-node__badge">{notes.length} 篇</span>
                        {!dOpen && <span className="rn-node__folded">已收起</span>}
                      </span>
                      <span className="rn-node__preview"><span className="rn-node__preview-text">{latestText}</span></span>
                    </span>
                  </button>
                )}
                <button className="rn-node__edit" type="button" aria-label={`给${domain.name}改名`}
                  onClick={e => { e.stopPropagation(); startRename(dKey, 'domain', domain.id, domain.name); }}>✎</button>
              </div>
              {dOpen && (
                <ul role="group">
                  {domain.directions.map(direction => {
                    const rKey = `r:${direction.id}`;
                    const rOpen = expanded[rKey] !== false;
                    const dirNotes = directionNotes(board, direction);
                    const latestDir = dirNotes.slice().sort((a, b) => b.savedAt - a.savedAt)[0];
                    const accountNames = direction.accounts.map(a => a.name).filter(Boolean);
                    const previewText = `${direction.accounts.length} 个账号`
                      + (accountNames.length ? `，最近活跃 ${accountNames[0]}` : '')
                      + (latestDir ? `，${formatSavedAt(latestDir.savedAt)}` : '');
                    return (
                      <li key={direction.id} role="treeitem" aria-expanded={rOpen}
                        aria-selected={multi.includes(rKey) ? 'true' : undefined}>
                        <div className={nodeClass('direction', filters.directionId === direction.id && !filters.accountId, !rOpen, multi.includes(rKey))}
                          onContextMenu={e => rowMenu(e, { kind: 'direction', id: direction.id, name: direction.name })}>
                          <button className="rn-node__twisty" type="button"
                            aria-label={rOpen ? `折叠 ${direction.name}` : `展开 ${direction.name}`}
                            aria-expanded={rOpen} onClick={() => toggle(rKey)}>{rOpen ? '▾' : '▸'}</button>
                          {edit?.key === rKey ? renameRow(rKey, 'direction', direction.id) : (
                            <button className="rn-node__main" type="button" data-select="direction" data-name={direction.name}
                              aria-current={filters.directionId === direction.id && !filters.accountId ? 'true' : undefined}
                              onClick={e => rowClick(e, rKey, () => selectDirection(domain, direction))}
                              onKeyDown={e => rowKeyDown(e, { kind: 'direction', id: direction.id, name: direction.name })}>
                              <span className="rn-node__body">
                                <span className="rn-node__titleline">
                                  <span className="rn-node__name">{direction.name}</span>
                                  <span className="rn-node__badge">{dirNotes.length} 篇</span>
                                  {!rOpen && <span className="rn-node__folded">已收起</span>}
                                </span>
                                <span className="rn-node__preview">
                                  <span className="rn-node__preview-text">{previewText}</span>
                                </span>
                              </span>
                            </button>
                          )}
                          <button className="rn-node__edit" type="button" aria-label={`给${direction.name}改名`}
                            onClick={e => { e.stopPropagation(); startRename(rKey, 'direction', direction.id, direction.name); }}>✎</button>
                        </div>
                        {rOpen && (
                          <ul role="group">
                            {direction.accounts.map(account => {
                              const aKey = `a:${account.id}`;
                              const aOpen = expanded[aKey] !== false;
                              const active = filters.accountId === account.id;
                              const accountNotes = account.noteIds.map(id => board.notes[id]).filter(Boolean)
                                .sort((a, b) => b.savedAt - a.savedAt);
                              const previewText = accountNotes.length
                                ? `${accountNotes.length} 篇笔记${account.annotation ? '，' + account.annotation.slice(0, 18) : ''}`
                                : '还没有收进这个账号的笔记';
                              /* 主页数字抄到过就挂在行尾（用户要的「一眼看到粉丝数」）；
                                 没抄到不留占位，避免整列「—」把树撑成一片空 */
                              const stats = account.profile?.stats;
                              const statsText = stats && (stats.fans || stats.follows)
                                ? [stats.fans ? `${stats.fans} 粉丝` : '', stats.follows ? `${stats.follows} 关注` : '']
                                  .filter(Boolean).join(' · ')
                                : '';
                              return (
                                <li key={account.id} role="treeitem" aria-expanded={aOpen}
                                  aria-selected={multi.includes(aKey) ? 'true' : undefined}>
                                  <div className={nodeClass('account', active, false, multi.includes(aKey))}
                                    onContextMenu={e => rowMenu(e, { kind: 'account', id: account.id, name: account.name, directionId: direction.id, href: account.profile?.href })}>
                                    <button className="rn-node__twisty" type="button"
                                      aria-label={aOpen ? `折叠 ${account.name} 的笔记` : `展开 ${account.name} 的笔记`}
                                      aria-expanded={aOpen} onClick={() => toggle(aKey)}>{aOpen ? '▾' : '▸'}</button>
                                    {edit?.key === aKey ? renameRow(aKey, 'account', account.id) : (
                                      <button className="rn-node__main" type="button" data-select="account" data-name={account.name}
                                        aria-current={active ? 'true' : undefined}
                                        onClick={e => rowClick(e, aKey, () => selectAccount(domain, direction, account))}
                                        onKeyDown={e => rowKeyDown(e, { kind: 'account', id: account.id, name: account.name, directionId: direction.id, href: account.profile?.href })}>
                                        <AvatarDot name={account.name} src={account.avatar} />
                                        <span className="rn-node__body">
                                          <span className="rn-node__titleline">
                                            <span className="rn-node__name">{account.name}</span>
                                            <span className="rn-node__badge">{account.noteIds.length} 篇</span>
                                          </span>
                                          <span className="rn-node__preview">
                                            <span className="rn-node__preview-text">{previewText}</span>
                                          </span>
                                        </span>
                                        {statsText && (
                                          <span className="rn-node__stats" data-account-platform-inline
                                            title="主页上写着的数字，点开主页那一刻抄下来的">{statsText}</span>
                                        )}
                                      </button>
                                    )}
                                    <button className="rn-node__edit" type="button" aria-label={`给${account.name}改名`}
                                      onClick={e => { e.stopPropagation(); startRename(aKey, 'account', account.id, account.name); }}>✎</button>
                                  </div>
                                  {aOpen && (
                                    <ul role="group">
                                      {accountNotes.map(note => (
                                        <li key={note.id} role="treeitem"
                                          aria-selected={multi.includes(`n:${note.id}`) ? 'true' : undefined}>
                                          <div className={`rn-node rn-node--note${multi.includes(`n:${note.id}`) ? ' is-multi' : ''}${note.archived ? ' is-archived' : ''}`}
                                            onContextMenu={e => rowMenu(e, { kind: 'note', id: note.id, name: note.title, href: note.href, directionId: direction.id })}>
                                            <button className="rn-node__main" type="button" data-note-id={note.id}
                                              data-open-note={note.id}
                                              onClick={e => rowClick(e, `n:${note.id}`, () => openReader(note.id))}
                                              onKeyDown={e => rowKeyDown(e, { kind: 'note', id: note.id, name: note.title, href: note.href, directionId: direction.id })}
                                              data-reveal={note.id}>
                                              <span className="rn-node__thumb" aria-hidden="true"
                                                style={{ ['--rn-hue' as string]: hueOf(note.title) }}>
                                                {note.cover ? <img src={note.cover} alt="" loading="lazy" /> : initial(note.title)}
                                              </span>
                                              <span className="rn-node__body">
                                                <span className="rn-node__name">{note.starred ? '★ ' : ''}{note.title}</span>
                                                <span className="rn-node__preview">
                                                  <span className="rn-node__preview-text">
                                                    {note.tags[0] ? `#${note.tags[0]}，` : ''}
                                                    {note.annotation ? '有批注，' : ''}
                                                    {formatSavedAt(note.savedAt)}
                                                    {note.archived ? ' · 已归档' : ''}
                                                  </span>
                                                </span>
                                              </span>
                                              <span className="rn-node__open" aria-hidden="true">打开</span>
                                            </button>
                                          </div>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      <footer className="rn-nav__foot">
        <span className="rn-nav__foot-live"><i className="rn-live-dot" aria-hidden="true" />{rows} 个账号挂在树上</span>
        <button className="rn-nav__act" type="button" data-organize aria-pressed={organize}
          title={organize ? '再按一下退出整理模式（Esc 也行）' : '整理模式：点一下树上的行就是多选，不必按住 ⌘'}
          onClick={() => setOrganize(!organize)}>{organize ? '完成整理' : '整理树'}</button>
      </footer>
    </section>
  );
}

function RecentsCard(): React.ReactElement {
  const board = useManager(s => s.board);
  const select = useManager(s => s.select);
  const setFilters = useManager(s => s.setFilters);
  const setQuery = useManager(s => s.setQuery);
  const items = recentNotes(board, 3);
  /* 「查看全部」是右栏「全部收藏」那扇门，不是回到自己：清空筛选、清搜索、
     再请右栏切到「全部收藏」并把网格滚进视口（原型 manage.js 同一条规则）。 */
  const seeAll = (): void => {
    select(null);
    setQuery('');
    setFilters({ domainId: null, directionId: null, accountId: null, annotatedOnly: false, tag: null });
    window.dispatchEvent(new CustomEvent('rednote:show-all-notes'));
  };
  if (items.length === 0) return <></>;
  return (
    <section className="rn-panel rn-recents" aria-label="最近收藏">
      <header className="rn-recents__head">
        <h2>最近收藏</h2>
        <button type="button" data-recent-all onClick={seeAll}>查看全部</button>
      </header>
      <ul className="rn-recents__list">
        {items.map(n => (
          <li key={n.id}>
            <button className="rn-recents__item" type="button" data-open-note={n.id} onClick={() => openReader(n.id)}>
              <span className="rn-recents__thumb" aria-hidden="true"
                style={{ ['--rn-hue' as string]: hueOf(n.title) }}>
                {n.cover ? <img src={n.cover} alt="" loading="lazy" /> : initial(n.title)}
              </span>
              <span className="rn-recents__copy">
                <span className="rn-recents__title">{n.title}</span>
                <span className="rn-recents__meta">{n.accountName}，{formatSavedAt(n.savedAt)}，{n.domainName} / {n.directionName}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---- 中栏：账号卡 / 分类概览 / 笔记详情 ---- */

function AccountCard({ accountId }: { accountId: string }): React.ReactElement | null {
  const board = useManager(s => s.board);
  const select = useManager(s => s.select);
  const setFilters = useManager(s => s.setFilters);
  const apply = useManager(s => s.apply);
  const setNotice = useManager(s => s.setNotice);
  const [draft, setDraft] = useState<string | null>(null);
  const [tagDrafts, setTagDrafts] = useState<string[] | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [tabNonce, setTabNonce] = useState(0);
  /* 这个号的主页页签：按主页地址认，没有主页地址就按账号 id 认（URL 里带 user/profile/<id>）。
   * hooks 不能放在条件 return 之后，所以先取账号、再判空。 */
  const nodes = accountNodes(board, accountId);
  const head = nodes[0] || null;
  const profileHref = head?.account.profile?.href || '';
  const liveTab = useLiveTab(profileHref, accountId, tabNonce);
  if (!head) return null;
  const account = head.account;
  /* 这个号名下的页签已经开着时，「写入之后」是这个页面自己的标题 */
  const accountTitle = makeAccountTabTitle(account.name);
  const facts = accountFacts(board, accountId);
  const notes = Object.values(board.notes)
    .filter(n => n.accountId === accountId)
    .sort((a, b) => b.savedAt - a.savedAt);
  const tags = account.tags || [];
  const platformStats = accountStats(account.profile);

  return (
    <aside className="rn-mgr__account" aria-label="账号详情" data-account-panel>
      <div className="rn-profile">
        <AvatarDot name={account.name} src={account.avatar} size="xl" />
        <div className="rn-profile__id">
          <p className="rn-profile__path" data-account-path>{nodes.map(n => `${n.domain.name} / ${n.direction.name}`).join('、')}</p>
          <h2 className="rn-profile__name" data-account-name>{account.name}</h2>
          <p className="rn-profile__meta">
            {facts.saved} 篇收藏 · {facts.annotated} 条批注
            {facts.lastSavedAt ? ` · ${formatSavedAt(facts.lastSavedAt).replace('收', '')}更新` : ''}
          </p>
          {account.profile && (account.profile.redId || account.profile.ipLocation) && (
            <p className="rn-profile__meta rn-profile__meta--facts" data-account-profile-meta>
              {[account.profile.redId ? `小红书号 ${account.profile.redId}` : '',
                account.profile.ipLocation ? `IP属地 ${account.profile.ipLocation}` : ''].filter(Boolean).join('，')}
            </p>
          )}
          {account.profile?.bio && <p className="rn-profile__bio" data-account-bio>{account.profile.bio}</p>}
          <div className="rn-profile__actions rn-profile__actions--lead">
            <button className="rn-btn rn-btn--tiny" type="button" data-account-profile
              onClick={() => openExtensionPage(`reader/reader.html?account=${encodeURIComponent(accountId)}`)}>在插件内打开主页</button>
            {account.profile?.href && (
              <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-account-profile-original
                onClick={() => openOriginalPage(account.profile!.href || '')}>原主页</button>
            )}
          </div>
        </div>
        <div className="rn-profile__tags" data-account-tags>
          {(tagDrafts ?? tags).map(t => (
            <button key={t} className="rn-chip is-on" type="button"
              onClick={() => setTagDrafts((tagDrafts ?? tags).filter(x => x !== t))}>{t} ×</button>
          ))}
          <input className="rn-input" style={{ width: 120, minHeight: 32 }} placeholder="加标签"
            value={tagInput} aria-label="加账号标签"
            onChange={e => setTagInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && tagInput.trim()) {
                e.preventDefault();
                const current = tagDrafts ?? tags;
                if (!current.includes(tagInput.trim())) setTagDrafts([...current, tagInput.trim()]);
                setTagInput('');
              }
            }} />
          {tagDrafts !== null && (
            <>
              <button className="rn-btn rn-btn--tiny" type="button" data-account-tags-save
                onClick={() => {
                  apply(setAccountTags(board, accountId, tagDrafts));
                  setTagDrafts(null); setTagInput('');
                  setNotice(`已给「${account.name}」存好 ${tagDrafts.length} 个账号标签。`);
                }}>存标签</button>
              <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button"
                onClick={() => { setTagDrafts(null); setTagInput(''); }}>还原</button>
            </>
          )}
        </div>
      </div>

      <div className="rn-facts" data-account-facts>
        <div className="rn-facts__item"><b>{facts.saved} 篇</b><span>收进红笺</span></div>
        <div className="rn-facts__item"><b>{facts.annotated} 条</b><span>我写过的批注</span></div>
        <div className="rn-facts__item">
          <b>{facts.lastSavedAt ? formatSavedAt(facts.lastSavedAt).replace('收', '') : '—'}</b><span>最近收藏</span>
        </div>
      </div>
      <p className="rn-facts-note">这三格是红笺自己记的本地事实，从树里数得出来。</p>

      {platformStats.length > 0 && (
        <div className="rn-stats" data-account-platform>
          <div className="rn-stats__head">
            <h3 className="rn-stats__title">主页上写着的数字</h3>
            <span className="rn-stats__when">
              {formatCapturedAt(account.profile?.stats?.capturedAt) || '当时记下'}
            </span>
          </div>
          <ul className="rn-stats__list">
            {platformStats.map(s => (
              <li key={s.label} className="rn-stats__item">
                <b>{s.value}</b><span>{s.label}</span>
              </li>
            ))}
          </ul>
          <p className="rn-stats__note">
            只在你自己点开这张主页的那一刻抄下来，是那天的数字、不是实时值；红笺不会为了刷新它去访问平台。
          </p>
        </div>
      )}
      {platformStats.length === 0 && account.profile?.href && (
        <p className="rn-stats__hint" data-account-platform-hint>
          还没有这个号的主页数字。打开它的主页并收进红笺，关注 / 粉丝 / 获赞就会抄下来。
        </p>
      )}

      <div className="rn-block">
        <h3 className="rn-block__head">我给这个账号写的批注</h3>
        <textarea
          className="rn-input rn-textarea"
          rows={3}
          value={draft ?? account.annotation ?? ''}
          placeholder="比如：配线留 2cm 余量这条要照抄"
          aria-label="账号批注"
          data-account-note
          onChange={e => setDraft(e.target.value)}
        />
        <div className="rn-rename">
          <button
            className="rn-btn rn-btn--tiny"
            type="button"
            data-account-note-save
            onClick={() => {
              apply(setAccountAnnotation(board, accountId, (draft ?? account.annotation ?? '').trim()));
              setDraft(null);
              setNotice(`已给「${account.name}」存好账号批注。`);
            }}
          >存批注</button>
          {draft !== null && <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={() => setDraft(null)}>还原</button>}
          <span className="rn-section__hint">只存这台浏览器，不上传</span>
        </div>
      </div>

      <div className="rn-block">
        <h3 className="rn-block__head">浏览器标签页</h3>
        <TabSwap tab={liveTab.tab} checked={liveTab.checked} after={accountTitle} writeTitle={accountTitle}
          closedHint="这个号的主页页签没开着" idleHint="只在页签已经开着时才能写回，页面不刷新"
          onWritten={() => {
            setTabNonce(n => n + 1);
            setNotice(`标签页标题已改写「${accountTitle}」`);
          }} />
      </div>

      <div className="rn-block">
        <h3 className="rn-block__head">收进来的 {notes.length} 篇</h3>
        <ul className="rn-scopecard__list">
          {notes.map(n => (
            <li key={n.id}>
              <button className="rn-scopecard__row" type="button" data-open-note={n.id} onClick={() => openReader(n.id)}>
                <span>{n.starred ? '★ ' : ''}{n.title}</span>
                <b>{formatSavedAt(n.savedAt)}</b>
              </button>
            </li>
          ))}
        </ul>
        {notes.length === 0 && <p className="rn-empty__lead">这个账号下还没有笔记，先去打开中的页面收一条。</p>}
      </div>

      <div className="rn-block">
        <h3 className="rn-block__head">动作</h3>
        <div className="rn-profile__actions">
          <button className="rn-btn rn-btn--tiny" type="button" data-account-open
            onClick={() => setFilters({ domainId: head.domain.id, directionId: head.direction.id, accountId })}>只看这个账号的笔记</button>
          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button"
            onClick={() => { setRenameDraft(account.name); setRenaming(true); }}>给账号改名</button>
        </div>
        {renaming && (
          <div className="rn-rename">
            <input className="rn-input" value={renameDraft} aria-label="账号的新名字" autoFocus
              onChange={e => setRenameDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && renameDraft.trim()) {
                  apply(renameNode(board, 'account', accountId, renameDraft));
                  setNotice(`账号已改名成「${renameDraft.trim()}」，标签页标题也跟着改。`);
                  setRenaming(false);
                }
                if (e.key === 'Escape') setRenaming(false);
              }} />
            <button className="rn-btn rn-btn--tiny" type="button"
              onClick={() => {
                if (renameDraft.trim()) {
                  apply(renameNode(board, 'account', accountId, renameDraft));
                  setNotice(`账号已改名成「${renameDraft.trim()}」，标签页标题也跟着改。`);
                }
                setRenaming(false);
              }}>保存</button>
          </div>
        )}
      </div>
    </aside>
  );
}

/** 选中领域或方向时，中栏换成这张概览卡：方向 / 账号清单，点一下就钻进去 */
function ScopeCard({ kind, id }: { kind: 'domain' | 'direction'; id: string }): React.ReactElement | null {
  const board = useManager(s => s.board);
  const select = useManager(s => s.select);
  const setFilters = useManager(s => s.setFilters);

  const domain = kind === 'domain' ? board.domains.find(d => d.id === id) : undefined;
  const direction = kind === 'direction'
    ? board.domains.flatMap(d => d.directions).find(r => r.id === id)
    : undefined;
  const name = domain ? domain.name : direction ? direction.name : '';
  if (!name) return null;

  const notes = domain ? domainNotes(board, domain) : directionNotes(board, direction!);
  const annotated = notes.filter(n => n.annotation).length;
  const dirRows = domain ? domain.directions : [];
  const accountRows: { domain: DomainNode; direction: DirectionNode; account: AccountNode }[] = direction
    ? direction.accounts.map(account => ({ domain: board.domains.find(d => d.directions.some(r => r.id === direction.id))!, direction, account }))
    : domain
      ? domain.directions.flatMap(r => r.accounts.map(a => ({ domain, direction: r, account: a })))
      : [];

  return (
    <aside className="rn-mgr__account" aria-label="分类概览" data-scope-panel>
      <p className="rn-scopecard__kicker">{domain ? '领域' : '方向'}</p>
      <h2 className="rn-profile__name" data-scope-name>{name}</h2>
      <p className="rn-profile__meta">{notes.length} 篇笔记 · {annotated} 条批注 · {accountRows.length} 个账号</p>

      <div className="rn-facts" data-scope-facts>
        <div className="rn-facts__item"><b>{notes.length} 篇</b><span>收进红笺</span></div>
        <div className="rn-facts__item"><b>{annotated} 条</b><span>有批注</span></div>
        <div className="rn-facts__item"><b>{notes.filter(n => n.starred).length} 篇</b><span>标了星</span></div>
      </div>

      {dirRows.length > 0 && (
        <div className="rn-block">
          <h3 className="rn-block__head">这个领域下的方向</h3>
          <ul className="rn-scopecard__list">
            {dirRows.map(r => (
              <li key={r.id}>
                <button className="rn-scopecard__row" type="button"
                  onClick={() => {
                    select({ kind: 'direction', id: r.id });
                    setFilters({ domainId: domain!.id, directionId: r.id, accountId: null, annotatedOnly: false, tag: null });
                  }}>
                  <span>{r.name}</span><b>{directionNotes(board, r).length} 篇</b>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {accountRows.length > 0 && (
        <div className="rn-block">
          <h3 className="rn-block__head">账号</h3>
          <ul className="rn-scopecard__list">
            {accountRows.map(({ account }) => (
              <li key={`${kind}-${account.id}`}>
                <button className="rn-scopecard__row" type="button"
                  onClick={() => { select({ kind: 'account', id: account.id }); setFilters({ accountId: account.id }); }}>
                  <span>{account.name}</span><b>{account.noteIds.length} 篇</b>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}

/* ---- 右栏：路径 + 大标题 + 分段 + 封面网格 ---- */

/** 方案 B 的「这条笔记」：点卡片进来，右栏换这一条。主按钮在标题下面，归档 / 删除在底部。
 *  批注停手 600ms 自动保存（与阅读器同一条规则），不离开管理页就能整理。 */
function NoteInspector({ noteId, onBack }: { noteId: string; onBack: () => void }): React.ReactElement | null {
  const board = useManager(s => s.board);
  const apply = useManager(s => s.apply);
  const setNotice = useManager(s => s.setNotice);
  const note = board.notes[noteId];
  const [draft, setDraft] = useState(note?.annotation || '');
  const [tagDraft, setTagDraft] = useState('');
  const [state, setState] = useState<'idle' | 'typing' | 'saved'>('idle');
  const timer = useRef<number | undefined>(undefined);
  const live = useRef({ draft, note, board });
  live.current = { draft, note, board };

  // 换了一条才重置；同一条存盘回来（annotation 变了）不能把「已存」冲掉
  useEffect(() => {
    setDraft(live.current.note?.annotation || '');
    setState('idle');
  }, [noteId]);

  const flush = (): void => {
    window.clearTimeout(timer.current);
    const { draft: text, note: n, board: b } = live.current;
    const current = n ? b.notes[n.id] : null;
    if (!current || current.annotation === text.trim()) return;
    apply({ ...b, notes: { ...b.notes, [n!.id]: { ...current, annotation: text.trim() } } });
    setState('saved');
  };
  useEffect(() => () => flush(), []);

  if (!note) return null;
  const head = note.title.split(/[\s：:，,|｜]/)[0] || note.title;
  const tabTitle = `${note.accountName} · ${head.length > 12 ? `${head.slice(0, 12)}…` : head}`;
  const tags = note.tags || [];

  const addTag = (): void => {
    const t = tagDraft.trim().replace(/^#/, '');
    if (!t || tags.includes(t)) { setTagDraft(''); return; }
    apply({ ...board, notes: { ...board.notes, [note.id]: { ...note, tags: [...tags, t] } } });
    setTagDraft('');
  };

  return (
    <aside className="rn-inspnote" aria-label="这条笔记" data-note-inspector>
      <button className="rn-btn rn-btn--text rn-btn--tiny rn-inspnote__back" type="button" onClick={onBack}>← 回到账号</button>

      <div className="rn-inspnote__head">
        {note.cover
          ? <img className="rn-inspnote__cover" src={note.cover} alt="" />
          : <span className="rn-inspnote__cover rn-inspnote__cover--blank" aria-hidden="true">{initial(note.title)}</span>}
        <div>
          <h2 className="rn-inspnote__title" data-insp-title>{note.title}</h2>
          <p className="rn-inspnote__meta" data-insp-meta>{note.accountName}，{formatSavedAt(note.savedAt)}</p>
        </div>
      </div>

      <div className="rn-profile__actions">
        <button className="rn-btn rn-btn--tiny" type="button" data-insp-original
          onClick={() => openOriginalPage(note.href)}>打开原页</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-insp-read
          onClick={() => openReader(note.id)}>阅读</button>
      </div>

      <div className="rn-block">
        <div className="rn-section__head">
          <h3 className="rn-block__head">我的批注</h3>
          <span className="rn-section__hint" role="status" data-insp-annot-status>
            {state === 'typing' ? '正在存…' : state === 'saved' ? '已存在本机' : '自动保存在本机'}
          </span>
        </div>
        <textarea className="rn-input rn-textarea" rows={3} value={draft} aria-label="这条笔记的批注"
          data-insp-annot
          onChange={e => {
            setDraft(e.target.value);
            setState('typing');
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(flush, 600);
          }}
          onBlur={flush} />
      </div>

      <div className="rn-block">
        <h3 className="rn-block__head">标签</h3>
        <div className="rn-chips">
          {tags.map(t => (
            <button key={t} className="rn-chip is-on" type="button" aria-label={`去掉标签 ${t}`} data-insp-tag={t}
              onClick={() => apply({ ...board, notes: { ...board.notes, [note.id]: { ...note, tags: tags.filter(x => x !== t) } } })}>
              {t} ×
            </button>
          ))}
          <input className="rn-input rn-chip-input" placeholder="＋ 加标签" value={tagDraft} aria-label="加标签"
            data-insp-tag-input
            onChange={e => setTagDraft(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }} />
        </div>
      </div>

      <div className="rn-block">
        <h3 className="rn-block__head">标签页</h3>
        <p className="rn-inspnote__tab" data-insp-tab-title>{tabTitle}</p>
        <p className="rn-section__hint">这段会写进这条笔记所在的浏览器标签页；改标题在阅读页或笔记页上做。</p>
      </div>

      <div className="rn-inspnote__foot">
        <button className="rn-btn rn-btn--text rn-btn--tiny" type="button" data-insp-archive
          onClick={() => {
            const before = board;
            apply(setArchived(before, [note.id], true));
            setNotice(`已归档「${note.title}」，在「全部收藏」里还能看到。`);
            onBack();
          }}>归档</button>
        <span className="rn-profile__actions-gap" />
        <button className="rn-btn rn-btn--danger-text rn-btn--tiny" type="button" data-insp-delete
          onClick={() => {
            const before = board;
            apply(removeNote(before, note.id));
            setNotice(`已删除「${note.title}」。`);
            onBack();
          }}>删除…</button>
      </div>
    </aside>
  );
}

function NotesColumn(): React.ReactElement {
  const board = useManager(s => s.board);
  const query = useManager(s => s.query);
  const setQuery = useManager(s => s.setQuery);
  const filters = useManager(s => s.filters);
  const setFilters = useManager(s => s.setFilters);
  const apply = useManager(s => s.apply);
  const setNotice = useManager(s => s.setNotice);
  const openMenu = useShell(s => s.openMenu);
  const [segment, setSegment] = useState<NoteSegment>('scope');
  const [revealId, setRevealId] = useState<string | null>(null);
  const selectedNote = useManager(s => s.selectedNote);

  /* 右键「在右侧打开」的笔记：把它的卡片滚进视口并闪一下（原型语义是「定位」，不是跳走）。 */
  useEffect(() => {
    const onReveal = (event: Event): void => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (!id) return;
      setSegment('scope');
      setRevealId(id);
    };
    window.addEventListener('rednote:reveal-note', onReveal);
    const onShowAll = (): void => {
      setSegment('all');
      document.getElementById('rn-notes')?.scrollIntoView({ block: 'start' });
    };
    window.addEventListener('rednote:show-all-notes', onShowAll);
    return () => {
      window.removeEventListener('rednote:reveal-note', onReveal);
      window.removeEventListener('rednote:show-all-notes', onShowAll);
    };
  }, []);

  const scoped = useMemo(() => filterNotes(board, { ...filters, query }), [board, filters, query]);
  const annotated = useMemo(() => scoped.filter(n => n.annotation), [scoped]);
  /* 「全部收藏」按原型连归档一起列（那里写着「在『全部收藏』里还能看到」），
     每个分类都只列未归档的 —— 归档是收起来，不是丢掉。 */
  const list = segment === 'annotated' ? annotated
    : segment === 'all' ? filterNotes(board, {
      domainId: null, directionId: null, accountId: null, annotatedOnly: false, tag: null, query, includeArchived: true
    })
      : scoped;

  /* 「在右侧打开」定位到的那张卡：滚进视口、闪一下，然后自动收掉标记 */
  useEffect(() => {
    if (!revealId) return;
    const card = document.querySelector(`[data-note-grid] [data-note-id="${CSS.escape(revealId)}"]`);
    if (card) card.scrollIntoView({ block: 'center' });
    const timer = window.setTimeout(() => setRevealId(null), 2200);
    return () => window.clearTimeout(timer);
  }, [revealId, list]);

  const scopeName = (() => {
    if (query.trim()) return `搜索「${query.trim()}」`;
    if (filters.accountId) {
      const node = accountNodes(board, filters.accountId)[0];
      if (node) return notesTitle(node.account.name);
    }
    if (filters.directionId) {
      for (const d of board.domains) {
        const r = d.directions.find(x => x.id === filters.directionId);
        if (r) return `${d.name} / ${r.name}`;
      }
    }
    if (filters.domainId) {
      const d = board.domains.find(x => x.id === filters.domainId);
      if (d) return d.name;
    }
    if (filters.tag) return `标签「${filters.tag}」`;
    return '全部收藏';
  })();

  const hint = query.trim()
    ? `${list.length} 条命中，清空搜索看全部`
    : segment === 'annotated'
      ? '仅显示写过批注的内容'
      : segment === 'all'
        ? `${list.length} 篇收藏，按收藏时间整理`
        : `${list.length} 篇收藏，点任意一篇就在插件内翻开读`;

  const emptyText = query.trim()
    ? `没有匹配「${query.trim()}」的内容。换个关键词，或清空搜索。`
    : segment === 'annotated'
      ? '当前分类里还没有写过批注的笔记。'
      : noteCount(board) === 0
        ? '还没有收进任何笔记。在小红书笔记详情页点「收藏到红笺」，或去收纳箱整理打开中的页面。'
        : '这个分类还没有笔记。展开其他方向，或从已打开的小红书页面收藏。';

  const tagList = useMemo(() => allTags(board), [board]);
  const anyFilter = !!(filters.domainId || filters.directionId || filters.accountId || filters.annotatedOnly || filters.tag || query.trim());
  const clearFilters = (): void => {
    setQuery('');
    setFilters({ domainId: null, directionId: null, accountId: null, annotatedOnly: false, tag: null });
  };

  return (
    <section className="rn-mgr__notes" aria-label="收藏的笔记" id="rn-notes">
      <p className="rn-notes__context" data-selection-path>{scopeName}</p>
      <h1 className="rn-notes__title" data-notes-title data-grid-title>{scopeName}</h1>
      <p className="rn-notes__hint" data-notes-hint>
        <span data-notes-count data-grid-count>{list.length} 篇</span>
        <span>{hint}</span>
      </p>

      {tagList.length > 0 && (
        <div className="rn-tagrow" data-tag-filter>
          {tagList.map(t => (
            <button key={t} type="button" className={`rn-chip${filters.tag === t ? ' is-on' : ''}`}
              aria-pressed={filters.tag === t}
              onClick={() => setFilters({ tag: filters.tag === t ? null : t })}>#{t}</button>
          ))}
          {anyFilter && (
            <button type="button" className="rn-chip rn-chip--clear" data-clear-filters onClick={clearFilters}>清除筛选</button>
          )}
        </div>
      )}

      <div className="rn-seg rn-seg--notes" role="group" aria-label="笔记视图">
        <button type="button" data-seg="scope" aria-current={segment === 'scope' ? 'page' : undefined}
          className={segment === 'scope' ? 'is-on' : ''} onClick={() => setSegment('scope')}>
          {filters.accountId || filters.directionId || filters.domainId ? '这个分类' : '全部收藏'}
        </button>
        <button type="button" data-seg="annotated" aria-current={segment === 'annotated' ? 'page' : undefined}
          className={segment === 'annotated' ? 'is-on' : ''} onClick={() => setSegment('annotated')}>我标注过的</button>
        <button type="button" data-seg="all" aria-current={segment === 'all' ? 'page' : undefined}
          className={segment === 'all' ? 'is-on' : ''} onClick={() => setSegment('all')}>全部收藏</button>
      </div>

      {list.length === 0 ? (
        <p className="rn-notes__empty" data-grid-empty>{emptyText}</p>
      ) : (
        <>
          <div className="rn-notecards" data-note-grid>
            {list.map(n => (
              <div key={n.id} className={`rn-notecard${n.archived ? ' is-archived' : ''}${revealId === n.id ? ' is-revealed' : ''}${selectedNote === n.id ? ' is-selected' : ''}`}
                data-note-id={n.id} data-note-card data-archived={n.archived ? 'true' : undefined}
                role="button" tabIndex={0}
                onClick={e => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { openReader(n.id); return; }
                  // 方案 B：卡片点一下把这条放进右栏检查器，整理不用离开管理页
                  useManager.getState().selectNote(n.id);
                }}
                onContextMenu={e => { e.preventDefault(); openMenu({ kind: 'note', id: n.id, name: n.title, href: n.href, directionId: n.directionId }, e.clientX, e.clientY); }}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); useManager.getState().selectNote(n.id); }
                  if (e.key === 'o' || e.key === 'O') openOriginalPage(n.href);
                }}>
                <div className="rn-notecard__acts">
                  <span className="rn-btn rn-btn--tiny" role="button" tabIndex={-1} data-card-reader
                    onClick={e => { e.stopPropagation(); openReader(n.id); }}>阅读</span>
                  <span className="rn-btn rn-btn--tiny" role="button" tabIndex={-1} data-card-original
                    onClick={e => { e.stopPropagation(); openOriginalPage(n.href); }}>原页</span>
                  <span className="rn-btn rn-btn--tiny" role="button" tabIndex={-1} data-card-archive
                    onClick={e => {
                      e.stopPropagation();
                      apply(setArchived(board, [n.id], !n.archived));
                      setNotice(n.archived ? `「${n.title}」已恢复到默认视图。` : `「${n.title}」已归档，在「全部收藏」里还能看到。`);
                    }}>{n.archived ? '未归档' : '归档'}</span>
                </div>
                <div className="rn-notecard__cover" style={{ ['--rn-hue' as string]: hueOf(n.title) }} aria-hidden="true">
                  {n.cover
                    ? <img src={n.cover} alt="" loading="lazy" />
                    : <span className="rn-notecard__glyph">{initial(n.title)}</span>}
                  <span className="rn-notecard__path">{n.domainName} / {n.directionName}</span>
                  {n.starred && <span className="rn-notecard__star">★</span>}
                  {n.archived && <span className="rn-notecard__archived" data-archived-badge>已归档</span>}
                </div>
                <p className="rn-notecard__title">{n.title}</p>
                <p className="rn-notecard__meta">
                  <AvatarDot name={n.accountName} src={n.avatar} size="sm" />
                  {n.accountName}<span>{formatSavedAt(n.savedAt)}</span>
                </p>
                {n.tags.length > 0 && (
                  <div className="rn-notecard__tags">
                    {n.tags.map(t => <span key={t} className="rn-tag">{t}</span>)}
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="rn-notes__foot" data-grid-end>
            以上是这里的全部 {list.length} 篇，树里的计数和这里始终一致；不补占位卡。
          </p>
        </>
      )}
    </section>
  );
}

/* ---- 顶栏与整页 ---- */

export function ManagerApp(): React.ReactElement {
  const board = useManager(s => s.board);
  const inbox = useManager(s => s.inbox);
  const view = useManager(s => s.view);
  const inboxCount = inbox.items.length;
  const query = useManager(s => s.query);
  const setQuery = useManager(s => s.setQuery);
  const selection = useManager(s => s.selection);
  const select = useManager(s => s.select);
  const notice = useManager(s => s.notice);
  const setNotice = useManager(s => s.setNotice);
  const apply = useManager(s => s.apply);
  const setFilters = useManager(s => s.setFilters);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // 三栏宽度：用户拖过就按他摆的来（存本机），没拖过用默认比例
  const [layout, setLayout] = useLayout();
  const [wide, setWide] = useState(true);
  useEffect(() => {
    // 只有三栏版式才给分隔条：两栏 / 一栏时它没有可调的对象。
    // 阈值与 styles/sheet.ts 的 @media (max-width:87.5rem) 保持一致。
    const mq = window.matchMedia('(min-width: 87.5rem)');
    const sync = (): void => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  // 老版本一键整理留下的空账号（0 篇、没批注没标签）只数不算删：清理按钮由用户按
  const emptyRows = useMemo(() => emptyAccounts(board), [board]);
  const organize = useManager(s => s.organize);
  const setOrganize = useManager(s => s.setOrganize);
  const openDialog = useShell(s => s.openDialog);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === 'Escape' && document.activeElement === searchRef.current) setQuery('');
      /* 整理模式：Esc 退出（原型侧边栏同一条规则），退出时顺带清空多选 */
      if (e.key === 'Escape' && organize) setOrganize(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setQuery, organize, setOrganize]);

  const onImport = (file: File | undefined): void => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const verdict = validateBoard(JSON.parse(String(reader.result)));
        if (!verdict.ok) { setNotice(`这份文件读不进来：${verdict.error}`); return; }
        apply(verdict.board);
        setNotice('这棵树已经换成本地文件里的内容');
      } catch {
        setNotice('这份文件读不进来：不是完整的树');
      }
    };
    reader.readAsText(file);
  };

  const selectedNote = useManager(s => s.selectedNote);
  const selectedNoteView = selectedNote && board.notes[selectedNote] ? selectedNote : null;
  return (
    <div className="rn-app rn-mgr-page">
      <header className="rn-topbar">
        <p className="rn-wordmark">红笺</p>
        <span style={{ flex: 1 }} />
        <div className="rn-search">
          <input ref={searchRef} type="search" placeholder="搜索账号、笔记或标签（⌘K）" aria-label="搜账号、笔记或批注"
            value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-layout-reset
          title="把三栏宽度恢复成默认比例（也可以双击栏间的分隔条）"
          onClick={() => { setLayout({ ...DEFAULT_LAYOUT }); setNotice('三栏宽度已回到默认比例。'); }}>默认栏宽</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-settings-open
          onClick={() => openDialog('settings')}>设置</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-export-json
          onClick={() => download('红笺-这棵树.json', JSON.stringify(board, null, 2), 'application/json')}>导出 JSON</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-export-md
          onClick={() => download('红笺-这棵树.md', toMarkdown(board), 'text/markdown')}>导出 Markdown</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-sweep-tabs
          onClick={() => { void sweepOpenTabs().then(reply => {
            if (!reply) { setNotice('归纳要连上扩展后台：请在扩展里打开这个页面。'); return; }
            setNotice(`已把 ${reply.added} 个打开中的页面放进收纳箱，跳过 ${reply.skipped} 个。去收纳箱逐条处置。`);
            if (reply.added > 0) useManager.getState().setView('inbox');
          }); }}>归纳打开中的页面</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-import-open
          onClick={() => fileRef.current?.click()}>导入</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-reset-all
          onClick={() => {
            const hasData = noteCount(board) > 0 || accountCount(board) > 0 || inboxCount > 0;
            if (!hasData) { setNotice('现在就是空的：没有笔记、账号或草稿。'); return; }
            if (!window.confirm('把本机的红笺数据全部清掉？\n\n会一起删：树（笔记 / 账号 / 批注 / 标签）、收纳箱草稿，以及「去掉过」的记录——清完之后归纳打开中的页面会重新把当前页收进来。\n\n只存本机，删了没有备份，建议先导出一份 JSON。')) return;
            // 树与收纳箱一起清：只清树的话，草稿里记着的 dismissed 会让同一批页面再也归纳不回来
            apply(emptyBoard());
            useManager.getState().setInbox(emptyInbox());
            select(null);
            setQuery('');
            setFilters({ domainId: null, directionId: null, accountId: null, annotatedOnly: false, tag: null });
            setNotice('本机数据已清空。现在点「归纳打开中的页面」就能把当前打开的小红书页重新扫一遍。');
          }}>清空全部数据</button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="rn-hidden"
          onChange={e => { onImport(e.target.files?.[0]); e.target.value = ''; }} />
      </header>

      <div className="rn-toolbar" style={{ padding: '8px 24px', borderBottom: '1px solid var(--rn-rule)', background: 'var(--rn-paper-3)' }}>
        <div className="rn-seg" role="group" aria-label="视图">
          <button type="button" className={view === 'work' ? 'is-on' : ''} data-work-tab
            onClick={() => useManager.getState().setView('work')}>工作台</button>
          <button type="button" className={view === 'inbox' ? 'is-on' : ''} data-inbox-tab
            onClick={() => useManager.getState().setView('inbox')}>收纳箱（{inboxCount}）</button>
        </div>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button"
          onClick={() => select(null)}>回到全部</button>
        <span className="rn-count" style={{ marginLeft: 'auto' }}>
          {noteCount(board)} 篇 · {accountCount(board)} 个账号
        </span>
        {organize && (
          <span className="rn-chip is-on" data-organize-hint>
            整理模式：点树上的行就是多选，再按「完成整理」退出
          </span>
        )}
        {emptyRows.length > 0 && (
          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-prune-empty
            title={emptyRows.slice(0, 6).map(r => `${r.domainName} / ${r.directionName} / ${r.accountName}`).join('\n')}
            onClick={() => {
              const { board: next, removed } = pruneEmptyAccounts(board);
              apply(next);
              if (selection?.kind === 'account' && !next.domains.some(d => d.directions.some(r => r.accounts.some(a => a.id === selection.id)))) {
                select(null);
              }
              setNotice(`清掉 ${removed} 个空账号（没有笔记、也没有批注或标签）。树里的领域与方向原样保留。`);
            }}>清理 {emptyRows.length} 个空账号</button>
        )}
      </div>

      {notice && (
        <p className="rn-notice" role="status" style={{ margin: '8px 24px 0' }}>
          {notice}
          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button"
            style={{ marginLeft: 8 }} onClick={() => setNotice('')}>知道了</button>
        </p>
      )}

      {view === 'inbox' ? <InboxView /> : (
        <main className={`rn-mgr${wide ? ' rn-mgr--sized' : ''}`} style={layoutVars(layout)}>
          <div className="rn-mgr__tree">
            <QuickAdd />
            <NavCard />
            <RecentsCard />
          </div>
          {wide && <ColumnSplit divider="tree" layout={layout} onChange={setLayout} />}
          <NotesColumn />
          {wide && <ColumnSplit divider="account" layout={layout} onChange={setLayout} />}
          {selectedNoteView ? <NoteInspector key={selectedNoteView} noteId={selectedNoteView} onBack={() => useManager.getState().selectNote(null)} />
            : selection?.kind === 'account' ? <AccountCard key={selection.id} accountId={selection.id} />
            : selection?.kind === 'domain' ? <ScopeCard key={selection.id} kind="domain" id={selection.id} />
              : selection?.kind === 'direction' ? <ScopeCard key={selection.id} kind="direction" id={selection.id} />
                : (
                  <aside className="rn-mgr__account" aria-label="账号详情" data-empty-panel>
                    <p className="rn-scopecard__kicker">还没有选中</p>
                    <h2 className="rn-profile__name">在左边点一个账号；点笔记就直接翻开读</h2>
                    <p className="rn-profile__meta">这块会显示账号的本地事实、批注与标签；点领域或方向，这里换成分类概览。点树上的笔记、卡片或「阅读」，都按原型那样在插件内打开阅读器。</p>
                    <div className="rn-profile__actions">
                      <button className="rn-btn rn-btn--tiny" type="button"
                        onClick={() => useManager.getState().setView('inbox')}>去收纳箱整理</button>
                      <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button"
                        onClick={() => { void sweepOpenTabs().then(reply => {
                          if (reply && reply.added > 0) useManager.getState().setView('inbox');
                        }); }}>归纳打开中的页面</button>
                    </div>
                  </aside>
                )}
        </main>
      )}

      <LruBar />
      <footer className="rn-foot">数据只存本机 · 不向平台发起请求 · 只读你已经打开的页面</footer>
      <ManagerShell />
    </div>
  );
}

/* ============ 收纳箱视图（草稿态，2026-11-22）============
 * 一键归纳的草稿在这里浏览与逐条处置：收进红笺（批注 + 分类）或去掉。
 * 去掉过的页面下次归纳不会再出现。草稿不进树，树保持「只放明确收藏过的」。
 *
 * 版式（2026-11-23 整改）：卡片是**定高**的展示单位 —— 头像 + 标题 + 一行元信息 +
 * 建议 + 两个按钮，高度全部一致；处置表单走居中浮层，绝不在网格里把整行撑高
 * （撑高会让同一行的其它卡片漂浮在大片空白里，用户连续三轮反馈的就是这个）。 */
function InboxView(): React.ReactElement {
  const board = useManager(s => s.board);
  const inbox = useManager(s => s.inbox);
  const setInbox = useManager(s => s.setInbox);
  const setView = useManager(s => s.setView);
  const setNotice = useManager(s => s.setNotice);
  const select = useManager(s => s.select);
  const setFilters = useManager(s => s.setFilters);
  const apply = useManager(s => s.apply);
  const paths = useMemo(() => listPaths(board), [board]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [pathLabel, setPathLabel] = useState<string>('');
  const [note, setNote] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [starred, setStarred] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkPathLabel, setBulkPathLabel] = useState<string>('');

  const defaultPath = board.lastPath && paths.some(p => p.label === board.lastPath!.label)
    ? board.lastPath : (paths[0] || null);

  const openItem = openId ? inbox.items.find(i => i.id === openId) || null : null;

  const openForm = (item: InboxItem): void => {
    setOpenId(item.id);
    const sug = item.suggest;
    const sugPath = sug ? paths.find(p => p.label.startsWith(sug)) : null;
    setPathLabel(sug
      ? (sugPath?.label || suggestionLabel(sug))
      : (defaultPath?.label || fallbackLabel(board)));
    setNote('');
    setTags([]);
    setStarred(false);
    setTagDraft('');
  };

  const accept = (item: InboxItem): void => {
    const path = paths.find(p => p.label === pathLabel) || {
      domainId: '', directionId: '', label: suggestionLabel(pathLabel) || fallbackLabel(board)
    };
    apply(capture(board, inboxItemPayload(item, path, note, tags, starred)).board);
    setInbox(inboxAccept(inbox, item.id));
    setSelected(selected.filter(id => id !== item.id));
    setNotice(`「${cleanPageTitle(item.kind, item.title)}」已收进 ${path.label}`);
    setOpenId(null);
  };

  const dismiss = (item: InboxItem): void => {
    setInbox(inboxDismiss(inbox, item.id));
    setSelected(selected.filter(id => id !== item.id));
    if (openId === item.id) setOpenId(null);
    setNotice(`已去掉「${cleanPageTitle(item.kind, item.title)}」，下次归纳不会再出现。`);
  };

  const toggleSelect = (id: string): void => {
    setSelected(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]);
  };

  const bulkAccept = (): void => {
    if (selected.length === 0) return;
    const path = paths.find(p => p.label === bulkPathLabel) || {
      domainId: '', directionId: '', label: suggestionLabel(bulkPathLabel) || fallbackLabel(board)
    };
    let nextBoard = board;
    for (const id of selected) {
      const item = inbox.items.find(i => i.id === id);
      if (item) nextBoard = capture(nextBoard, inboxItemPayload(item, path, '', [], false)).board;
    }
    apply(nextBoard);
    setInbox(inboxAcceptMany(inbox, selected));
    setNotice(`已把 ${selected.length} 条一起收进 ${path.label}`);
    setSelected([]);
  };

  const bulkDismiss = (): void => {
    if (selected.length === 0) return;
    setInbox(inboxDismissMany(inbox, selected));
    setNotice(`已去掉 ${selected.length} 条，下次归纳不会再出现。`);
    setSelected([]);
  };

  const organizeAll = (): void => {
    if (inbox.items.length === 0) return;
    const r = autoOrganizeBySuggestion(inbox, board);
    apply(r.board);
    setInbox(r.inbox);
    setSelected([]);
    setOpenId(null);
    /* 整理完把焦点落到刚整理出来的地方：左栏能直接看到新领域，右栏按「我标注过的 / 全部」看得到 */
    const first = listPaths(r.board)[0];
    if (first) {
      setFilters({ domainId: first.domainId, directionId: first.directionId, accountId: null, annotatedOnly: false, tag: null });
      select(null);
    }
    const bits = [`已整理 ${r.organized} 条到工作台`];
    if (r.accounts > 0) bits.push(`其中 ${r.accounts} 个主页落成账号节点`);
    if (r.notes > 0) bits.push(`${r.notes} 条笔记按建议落库`);
    if (r.unsorted > 0) bits.push(`${r.unsorted} 条没有领域建议，先放在「${r.fallback}」`);
    if (r.already > 0) bits.push(`${r.already} 条树上已经有了，只做出箱`);
    setNotice(bits.join('；') + '。在管理页可以改名或换位置。');
    setView('work');
  };

  return (
    <main className="rn-inbox" aria-label="收纳箱">
      <div className="rn-mgr__head rn-inbox__head">
        <div className="rn-inbox__lead">
          <h2>收纳箱 · 草稿 {inbox.items.length} 条</h2>
          <span>逐条决定：收进红笺（批注 + 分类）或去掉</span>
        </div>
        <div className="rn-inbox__tools">
          <button
            className="rn-btn rn-btn--quiet rn-btn--tiny"
            type="button"
            onClick={() => setSelected(selected.length === inbox.items.length ? [] : inbox.items.map(i => i.id))}
            disabled={inbox.items.length === 0}
            data-inbox-selectall
          >{selected.length === inbox.items.length && inbox.items.length > 0 ? '取消全选' : '全选'}</button>
          <button className="rn-btn rn-btn--tiny" type="button" data-inbox-auto
            disabled={inbox.items.length === 0}
            onClick={organizeAll}>全部整理到工作台</button>
        </div>
      </div>

      {selected.length > 0 && (
        <div className="rn-bulkbar" data-bulk-bar role="toolbar" aria-label="多选操作">
          <span data-bulk-count>已选 {selected.length} 条</span>
          <select className="rn-input" aria-label="一起归到哪里" value={bulkPathLabel}
            onChange={e => setBulkPathLabel(e.target.value)}>
            <option value="" disabled>{bulkPathLabel || '选一条位置'}</option>
            {paths.map(p => <option key={p.label} value={p.label}>{p.label}</option>)}
            <option value={INBOX_FALLBACK_LABEL}>{INBOX_FALLBACK_LABEL}</option>
          </select>
          <button className="rn-btn rn-btn--tiny" type="button" data-bulk-accept
            onClick={() => bulkAccept()}>一起收进红笺</button>
          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-bulk-dismiss
            onClick={() => bulkDismiss()}>一并去掉</button>
          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button"
            onClick={() => setSelected([])}>取消选择</button>
        </div>
      )}

      {inbox.items.length === 0 && (
        <p className="rn-empty__lead" data-inbox-empty>
          收纳箱是空的。在侧边栏点「归纳打开中的页面」，把打开中的小红书页签先收进来筛一遍。
        </p>
      )}

      <div className="rn-grid rn-grid--inbox">
        {inbox.items.map(item => {
          const sug = item.suggest;
          const title = cleanPageTitle(item.kind, item.title) || '未命名页面';
          const author = item.authorName || authorFromTitle(item.kind, item.title);
          /* 元信息一行只说「作者 · 时间」；作者名与标题相同时不再重复一遍（否则标题出现两次） */
          const metaBits: string[] = [];
          if (item.kind !== 'page' && author && author !== title) metaBits.push(author);
          if (item.kind !== 'page' && !author) metaBits.push('作者未知（先记成随手记）');
          metaBits.push(formatSavedAt(item.sweptAt));
          const isOpen = openId === item.id;
          return (
            <div
              className={`rn-card rn-card--inbox${selected.includes(item.id) ? ' is-picked' : ''}${isOpen ? ' is-open' : ''}`}
              key={item.id}
              data-inbox-item={item.id}
            >
              <span className={`rn-card__badge rn-card__badge--${item.kind} rn-card--inbox__badge`}>
                {item.kind === 'profile' ? '主页' : item.kind === 'note' ? '笔记' : '页面'}
              </span>
              <input
                type="checkbox"
                className="rn-inbox-check"
                aria-label={`选中：${title}`}
                checked={selected.includes(item.id)}
                onChange={() => toggleSelect(item.id)}
              />
              {item.cover
                ? <img className="rn-card__cover rn-card__cover--inbox" src={item.cover} alt="" loading="lazy" />
                : <span className="rn-avatar-fallback rn-avatar-fallback--inbox" aria-hidden="true">
                    {initial(author || title)}
                  </span>}
              <div className="rn-inbox__copy">
                <p className="rn-card__title" title={title}>{title}</p>
                <p className="rn-card__meta">{metaBits.join(' · ')}</p>
                <p className="rn-card__meta rn-inbox__suggest" data-inbox-suggest>
                  {sug ? `建议归入：${sug}` : '没有领域建议，收进时自己挑位置'}
                </p>
              </div>
              <div className="rn-card__actions rn-inbox__actions">
                <button className="rn-btn rn-btn--tiny" type="button"
                  data-inbox-accept-open
                  onClick={() => openForm(item)}>收进红笺</button>
                <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button"
                  data-inbox-dismiss
                  onClick={() => dismiss(item)}>去掉</button>
              </div>
            </div>
          );
        })}
      </div>

      {inbox.items.length > 0 && (
        <p className="rn-grid-end">去掉的页面下次归纳不会再出现；收进红笺的会带批注与标签落到对应路径。</p>
      )}

      <div className="rn-inbox__foot">
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={() => setView('work')}>回到工作台</button>
      </div>

      {openItem && (
        <div className="rn-modal" role="dialog" aria-modal="true" aria-label="收进红笺"
          data-inbox-form
          onClick={e => { if (e.target === e.currentTarget) setOpenId(null); }}>
          <div className="rn-modal__panel">
            <div className="rn-modal__head">
              <div className="rn-modal__id">
                <span className="rn-avatar-fallback" aria-hidden="true">
                  {initial(openItem.authorName || cleanPageTitle(openItem.kind, openItem.title))}
                </span>
                <div>
                  <p className="rn-modal__title">{cleanPageTitle(openItem.kind, openItem.title) || '未命名页面'}</p>
                  <p className="rn-card__meta">
                    {openItem.suggest ? `建议归入：${openItem.suggest}` : '没有领域建议，自己挑一个位置'}
                  </p>
                </div>
              </div>
              <button className="rn-modal__close" type="button" aria-label="收起" onClick={() => setOpenId(null)}>✕</button>
            </div>
            <div className="rn-modal__body">
              <label className="rn-field">
                <span className="rn-field__label">归到哪里</span>
                <select className="rn-input" aria-label="归到哪里" value={pathLabel}
                  onChange={e => setPathLabel(e.target.value)}>
                  {paths.map(p => <option key={p.label} value={p.label}>{p.label}</option>)}
                  {pathLabel && !paths.some(p => p.label === pathLabel) && (
                    <option value={pathLabel}>{pathLabel}（新建）</option>
                  )}
                  <option value={INBOX_FALLBACK_LABEL}>{INBOX_FALLBACK_LABEL}</option>
                </select>
              </label>
              <label className="rn-field">
                <span className="rn-field__label">批注</span>
                <textarea className="rn-input rn-textarea" rows={3} placeholder="写一句批注（可留空）"
                  aria-label="草稿批注" value={note} onChange={e => setNote(e.target.value)} />
              </label>
              <div className="rn-field">
                <span className="rn-field__label">标识</span>
                <div className="rn-chips">
                  <button className={`rn-chip${starred ? ' is-on' : ''}`} type="button" aria-pressed={starred}
                    onClick={() => setStarred(v => !v)}>{starred ? '★ 星标' : '☆ 星标'}</button>
                  {tags.map(t => (
                    <button key={t} className="rn-chip is-on" type="button" onClick={() => setTags(tags.filter(x => x !== t))}>{t} ×</button>
                  ))}
                  <input className="rn-input rn-chip-input" placeholder="加标签" aria-label="加标签"
                    value={tagDraft} onChange={e => setTagDraft(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && tagDraft.trim()) {
                        e.preventDefault();
                        if (!tags.includes(tagDraft.trim())) setTags([...tags, tagDraft.trim()]);
                        setTagDraft('');
                      }
                    }} />
                </div>
              </div>
            </div>
            <div className="rn-modal__foot">
              <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={() => setOpenId(null)}>收起</button>
              <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={() => dismiss(openItem)}>去掉</button>
              <button className="rn-btn" type="button" data-inbox-accept onClick={() => accept(openItem)}>确认收藏</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
