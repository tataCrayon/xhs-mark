/* 红笺 · 侧边栏主界面（React）
 *
 * v0.7（2026-11-27）按 prototype/side-panel.html 重做，五段从上到下：
 *   顶栏（字标 + 搜索 + 去管理页图标）/ 筛选行（三段 + 计数）/ 唯一的滚动区（收纳箱一行 → 最近 →
 *   树）/ 选中条（只有一个实心「打开原页」）/ 底栏（页签用量 + 「归纳开着的页面」+ ⋯）。
 * 树行前的圆点表示原页签此刻的状态（开着 / 休眠 / 没开），开着的那行下面写出它的标签页标题。
 * 页签状态是一次 chrome.tabs.query + 标签页事件触发重查，不轮询。
 *
 * 全程只读写本地：导出走 Blob + a[download]，导入走 FileReader，都不发请求。
 */
import React, { useEffect, useMemo, useState } from 'react';
import { usePanel } from './store';
import { noteCount, accountCount, recentNotes, search, setArchived, removeNote } from '../shared/board';
import { formatSavedAt } from '../shared/views';
import { LruBar } from '../shared/LruBar';
import { goManager, openOrFocusOriginal } from '../shared/download';
import { MSG } from '../shared/messages';
import { useLiveTab } from '../shared/TabSwap';
import { tabMatches, writeTabTitle } from '../shared/tabs';
import { readInbox, INBOX_KEY } from '../shared/inbox';
import type { Inbox } from '../shared/inbox';
import type { Board, SavedNote } from '../shared/types';

type SweepReply = { ok: boolean; total: number; added: number; skipped: number };
type TabMark = 'open' | 'asleep';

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

/** 每条笔记的原页签此刻在不在：一次查询，标签页事件来了再查一次（不轮询） */
function useTabMarks(board: Board): Record<string, TabMark> {
  const [marks, setMarks] = useState<Record<string, TabMark>>({});
  useEffect(() => {
    type TabsApi = {
      query?: (q: {}) => Promise<Array<{ url?: string; discarded?: boolean }>>;
      onUpdated?: { addListener: (f: () => void) => void; removeListener: (f: () => void) => void };
      onRemoved?: { addListener: (f: () => void) => void; removeListener: (f: () => void) => void };
      onCreated?: { addListener: (f: () => void) => void; removeListener: (f: () => void) => void };
    };
    const tabs = (globalThis as unknown as { chrome?: { tabs?: TabsApi } }).chrome?.tabs;
    if (!tabs?.query) return;
    let alive = true;
    const refresh = (): void => {
      void tabs.query!({}).then(list => {
        if (!alive) return;
        const next: Record<string, TabMark> = {};
        for (const note of Object.values(board.notes)) {
          const hit = list.find(t => tabMatches(t.url, note.href, note.id));
          if (hit) next[note.id] = hit.discarded ? 'asleep' : 'open';
        }
        setMarks(next);
      }).catch(() => { /* 没有页签权限时就当都没开 */ });
    };
    refresh();
    const events = [tabs.onUpdated, tabs.onRemoved, tabs.onCreated].filter(Boolean);
    events.forEach(e => e!.addListener(refresh));
    return () => { alive = false; events.forEach(e => e!.removeListener(refresh)); };
  }, [board]);
  return marks;
}

/** 搜索命中：分支名命中时整支都算命中（原型同一条规矩），否则按笔记标题 / 账号 / 批注 / 标签 */
function hitSet(board: Board, query: string): Set<string> | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const ids = new Set(search(board, query).map(n => n.id));
  for (const d of board.domains) {
    const dHit = d.name.toLowerCase().includes(q);
    for (const r of d.directions) {
      const rHit = dHit || r.name.toLowerCase().includes(q);
      for (const a of r.accounts) {
        if (rHit || a.name.toLowerCase().includes(q)) a.noteIds.forEach(id => ids.add(id));
      }
    }
  }
  return ids;
}

function Mark({ text, query }: { text: string; query: string }): React.ReactElement {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark className="rn-hit">{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

function DomainTree({ board, marks, hits }: {
  board: Board; marks: Record<string, TabMark>; hits: Set<string> | null;
}): React.ReactElement {
  const expanded = usePanel(s => s.expanded);
  const toggle = usePanel(s => s.toggle);
  const selectedId = usePanel(s => s.selectedId);
  const select = usePanel(s => s.select);
  const view = usePanel(s => s.view);
  const query = usePanel(s => s.query);

  /* 三段与搜索不是「换一页」，是在树上收窄：命中的显示，计数按命中的重算；层级与折叠都留着 */
  const shown = (note: SavedNote): boolean => {
    if (hits && !hits.has(note.id)) return false;
    if (view === 'annotated') return !!note.annotation;
    if (view === 'unarchived') return !note.archived;
    return true;
  };
  /* 筛选就是「往里看」（原型：不符合筛选的行 hidden = true，计数永远等于看得见的行数）：
     搜索和筛选都把不相干的行收起来，不是变淡留一排灰行。 */
  const filtered = () => !!hits || view !== 'all';
  const countOf = (ids: string[]): number => ids.map(id => board.notes[id]).filter(n => n && shown(n)).length;

  return (
    <ul className="rn-tree" role="tree" aria-label="红笺的树">
      {board.domains.map(domain => {
        const dIds = domain.directions.flatMap(r => r.accounts.flatMap(a => a.noteIds));
        const dCount = countOf(dIds);
        if (filtered() && dCount === 0) return null;
        const dKey = `d:${domain.id}`;
        const dOpen = hits ? true : expanded[dKey] !== false;
        return (
          <li key={domain.id} role="treeitem" aria-expanded={dOpen}>
            <div className="rn-node rn-node--domain">
              <button className="rn-node__twisty" type="button" aria-label={dOpen ? '折叠' : '展开'}
                aria-expanded={dOpen} onClick={() => toggle(dKey)}>{dOpen ? '▾' : '▸'}</button>
              <span className="rn-node__name"><Mark text={domain.name} query={query} /></span>
              <span className="rn-node__count">{dCount} 篇</span>
            </div>
            {dOpen && (
              <ul role="group">
                {domain.directions.map(direction => {
                  const rIds = direction.accounts.flatMap(a => a.noteIds);
                  const rCount = countOf(rIds);
                  if (filtered() && rCount === 0) return null;
                  const rKey = `r:${direction.id}`;
                  const rOpen = hits ? true : expanded[rKey] !== false;
                  return (
                    <li key={direction.id} role="treeitem" aria-expanded={rOpen}>
                      <div className="rn-node rn-node--direction">
                        <button className="rn-node__twisty" type="button" aria-label={rOpen ? '折叠' : '展开'}
                          aria-expanded={rOpen} onClick={() => toggle(rKey)}>{rOpen ? '▾' : '▸'}</button>
                        <span className="rn-node__name"><Mark text={direction.name} query={query} /></span>
                        <span className="rn-node__count">{rCount} 篇</span>
                      </div>
                      {rOpen && (
                        <ul role="group">
                          {direction.accounts.map(account => {
                            const aCount = countOf(account.noteIds);
                            if (filtered() && aCount === 0) return null;
                            const aKey = `a:${account.id}`;
                            const aOpen = hits ? true : expanded[aKey] !== false;
                            return (
                              <li key={account.id} role="treeitem" aria-expanded={aOpen}>
                                <div className="rn-node rn-node--account"
                                  title={account.name}>
                                  <button className="rn-node__twisty" type="button" aria-label={aOpen ? '折叠' : '展开'}
                                    aria-expanded={aOpen} onClick={() => toggle(aKey)}>{aOpen ? '▾' : '▸'}</button>
                                  {account.avatar
                                    ? <img className="rn-node__avatar" src={account.avatar} alt="" width={18} height={18} loading="lazy" />
                                    : <span className="rn-node__avatar rn-node__avatar--empty" aria-hidden="true">{account.name.slice(0, 1)}</span>}
                                  <span className="rn-node__name"><Mark text={account.name} query={query} /></span>
                                  <span className="rn-node__count">{aCount} 篇</span>
                                </div>
                                {aOpen && (
                                  <ul role="group">
                                    {account.noteIds.map(id => {
                                      const note = board.notes[id];
                                      if (!note) return null;
                                      const hit = shown(note);
                                      if (filtered() && !hit) return null;
                                      const mark = marks[id];
                                      return (
                                        <li key={id} role="treeitem">
                                          <button
                                            className={`rn-node rn-node--note rn-sp-note${selectedId === id ? ' is-selected' : ''}`}
                                            type="button" data-tab={mark || undefined} title={note.title}
                                            aria-label={`${note.title}${mark === 'open' ? '，原页签开着' : mark === 'asleep' ? '，原页签休眠中' : ''}`}
                                            onClick={() => select(id)}
                                          >
                                            <span className="rn-sp-note__dot" aria-hidden="true" />
                                            <span className="rn-node__name">{note.starred ? '★ ' : ''}<Mark text={note.title} query={query} /></span>
                                            {note.annotation && <span className="rn-node__tag rn-node__tag--live rn-sp-note__annot" aria-label="有批注" title="有批注">✎</span>}
                                            {mark === 'open' && <span className="rn-sp-note__sig">{note.tabTitle}</span>}
                                          </button>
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
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** 选中条：标题 + 位置 → 批注一行 → 标签页标题一行（带状态点）→ 「打开原页」唯一实心，「阅读」次要，管理页是文字链 */
function Selected({ note, onToast }: { note: SavedNote; onToast: (text: string, undo?: () => void) => void }): React.ReactElement {
  const apply = usePanel(s => s.apply);
  const board = usePanel(s => s.board);
  const select = usePanel(s => s.select);
  const [nonce, setNonce] = useState(0);
  const live = useLiveTab(note.href, note.id, nonce);
  const state = !live.checked ? 'checking' : !live.tab ? 'closed' : live.tab.title === note.tabTitle ? 'open' : 'drifted';

  return (
    <section className="rn-sp-sel" aria-label="选中的笔记" data-selected>
      <div className="rn-sp-sel__head">
        {note.cover
          ? <img className="rn-sp-sel__cover" src={note.cover} alt="" />
          : <span className="rn-sp-sel__cover rn-sp-sel__cover--blank" aria-hidden="true">{note.title.slice(0, 1)}</span>}
        <div className="rn-sp-sel__id">
          <p className="rn-sp-sel__title">{note.title}</p>
          <p className="rn-sp-sel__meta">{note.directionName} / {note.accountName}，{formatSavedAt(note.savedAt)}{note.archived ? ' · 已归档' : ''}</p>
          {note.quote && <p className="rn-sp-sel__quote" data-panel-quote>还有划选的一段引文，去阅读里看</p>}
        </div>
        <button className="rn-btn rn-btn--text rn-btn--tiny" type="button" aria-label="收起选中条" onClick={() => select(null)}>×</button>
      </div>

      {/* 职责边界（需求 §5.4 / F1）：侧边栏只看和归位，批注只读一行，写批注去管理页或阅读器 */}
      <p className={`rn-sp-sel__note${note.annotation ? '' : ' is-empty'}`} data-panel-annotation>
        {note.annotation || '还没写批注，去阅读器里写'}
      </p>

      <p className="rn-sp-sel__tab" data-tab-state={state}>
        <span className="rn-sp-sel__tab-label">标签页标题</span>
        <span className="rn-sp-sel__tab-dot" aria-hidden="true" />
        <b data-title-signature data-tab-title>{note.tabTitle}</b>
        {state === 'drifted' && live.tab && (
          <button className="rn-btn rn-btn--text rn-btn--tiny" type="button" data-write-title
            title={`现在显示「${live.tab.title}」`}
            onClick={() => { void writeTabTitle(live.tab!.id, note.tabTitle).then(ok => {
              onToast(ok ? '标签页标题已改回红笺标题' : '没写进去，那个页签可能刚被关掉');
              setNonce(n => n + 1);
            }); }}>改回</button>
        )}
      </p>
      <p className="visually-hidden" data-tab-now>
        {state === 'closed' ? '这条笔记的页签没开着' : live.tab ? live.tab.title : ''}
      </p>

      <div className="rn-sp-sel__acts">
        <button className="rn-btn rn-btn--tiny" type="button" data-panel-open-original
          onClick={() => { void openOrFocusOriginal(note.href, live.tab ? live.tab.id : null).then(() => setNonce(n => n + 1)); }}>打开原页</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-panel-read
          title="阅读并进管理页：复用已开的管理页，定位到这一条原地读"
          onClick={() => { void goManager({ noteId: note.id }); }}>阅读</button>
        <span className="rn-spacer" />
        <button className="rn-btn rn-btn--text rn-btn--tiny" type="button" data-panel-archive
          onClick={() => {
            const before = board;
            apply(setArchived(board, [note.id], !note.archived));
            onToast(note.archived ? `「${note.title}」已恢复` : `已归档「${note.title}」`, () => apply(before));
          }}>{note.archived ? '未归档' : '归档'}</button>
        {/* 原型两个出口分工不同：阅读 = 去阅读（?read=），在管理页打开 = 在树里定位这一行。
            以前两个按钮走同一条路，等于给了两个一样的入口。 */}
        <button className="rn-btn rn-btn--text rn-btn--tiny" type="button" data-panel-open-manager
          onClick={() => { void goManager({ domainId: note.domainId, directionId: note.directionId, accountId: note.accountId }); }}>在管理页定位</button>
      </div>
    </section>
  );
}

export function App(): React.ReactElement {
  const board = usePanel(s => s.board);
  const query = usePanel(s => s.query);
  const view = usePanel(s => s.view);
  const selectedId = usePanel(s => s.selectedId);
  const setQuery = usePanel(s => s.setQuery);
  const setView = usePanel(s => s.setView);
  const select = usePanel(s => s.select);
  const apply = usePanel(s => s.apply);
  const expanded = usePanel(s => s.expanded);
  const toggle = usePanel(s => s.toggle);
  const setExpandedAll = usePanel(s => s.setExpandedAll);
  const [toast, setToast] = useState<{ text: string; undo?: () => void; action?: { label: string; run: () => void } } | null>(null);
  const [recentOpen, setRecentOpen] = useState(() => (typeof window !== 'undefined' ? window.innerHeight >= 720 : true));
  const count = noteCount(board);
  const selected = selectedId ? board.notes[selectedId] || null : null;
  const recent = useMemo(() => recentNotes(board, 3), [board]);
  const hits = useMemo(() => hitSet(board, query), [board, query]);
  const marks = useTabMarks(board);
  const [inbox, setInboxState] = useState<Inbox | null>(null);
  const inboxCount = inbox ? inbox.items.length : 0;
  /* 「全部收起」要把每一层的折叠状态都收起来（原型收所有带 twisty 的节点）；
     只收领域一层会留下展开着的方向和账号。文案跟着树的状态往返，不做单向按钮。 */
  const nodeKeys = useMemo(() => {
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
  const anyOpen = nodeKeys.some(k => expanded[k] !== false);
  const toggleAll = (): void => {
    const next: Record<string, boolean> = {};
    for (const k of nodeKeys) next[k] = !anyOpen;
    setExpandedAll(next);
  };

  useEffect(() => {
    void readInbox().then(setInboxState);
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes[INBOX_KEY]) return;
        setInboxState(changes[INBOX_KEY].newValue);
      });
    } catch { /* 忽略 */ }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), toast.undo || toast.action ? 6000 : 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const visibleCount = Object.values(board.notes).filter(n =>
    (!hits || hits.has(n.id)) && (view !== 'annotated' || !!n.annotation) && (view !== 'unarchived' || !n.archived)).length;
  const totalLine = query.trim() ? `找到 ${visibleCount} 篇`
    : view === 'annotated' ? `有批注的 ${visibleCount} 篇`
      : view === 'unarchived' ? `没归档的 ${visibleCount} 篇`
        : `${count} 篇，${accountCount(board)} 个账号`;

  /* ⌘K 聚焦搜索；Esc 依次：清搜索 → 收起选中条 */
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const el = event.target as HTMLElement | null;
      const typing = !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        const input = document.querySelector<HTMLInputElement>('.rn-search input');
        input?.focus();
        input?.select();
        return;
      }
      /* Esc 在文档级清搜索（原型 side-panel.js：焦点在哪都算），没有搜索再收起选中条 */
      if (event.key === 'Escape') {
        if (query) { setQuery(''); if (typing) (event.target as HTMLElement).blur(); return; }
        if (selectedId) select(null);
      }
      if ((event.key === 'Delete') && !typing && selectedId && board.notes[selectedId]) {
        const before = board;
        const title = board.notes[selectedId].title;
        apply(removeNote(board, selectedId));
        select(null);
        setToast({ text: `已删除「${title}」`, undo: () => apply(before) });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setQuery, selectedId, board, apply, select, query]);

  const sweepButton = (
    <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-sweep-tabs
      onClick={() => { void sweepOpenTabs().then(reply => {
        if (!reply) return;
        setToast({
          text: reply.added > 0 ? `已把 ${reply.added} 个开着的页面放进收纳箱` : '开着的页面都已经收过了',
          action: reply.added > 0 ? { label: '去归类', run: () => { void goManager({ inbox: true }); } } : undefined
        });
      }); }}>归纳开着的页面</button>
  );

  return (
    <div className="rn-app rn-sp">
      <header className="rn-topbar rn-sp-top">
        <p className="rn-wordmark">红笺</p>
        <div className="rn-search rn-sp-search">
          <input type="search" placeholder="搜笔记、账号或批注" aria-label="搜笔记、账号或批注" aria-keyshortcuts="Control+K Meta+K"
            value={query} onChange={e => setQuery(e.target.value)} />
          {!query && <kbd className="rn-sp-search__kbd" aria-hidden="true">Ctrl K</kbd>}
          {/* 清空按钮（原型 data-search-clear）：有输入才出现，比原生 X 更好按也更好读屏 */}
          {!!query && (
            <button className="rn-btn rn-btn--text rn-btn--tiny rn-sp-search__clear" type="button"
              data-search-clear aria-label="清空搜索" onClick={() => setQuery('')}>×</button>
          )}
        </div>
        <button className="rn-btn rn-btn--text rn-btn--tiny rn-sp-top__mgr" type="button" aria-label="在管理页打开（复用已开的页签）"
          title="在管理页打开" data-open-manager onClick={() => { void goManager(); }}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M6 3v10" stroke="currentColor" strokeWidth="1.4" /></svg>
        </button>
      </header>

      <div className="rn-toolbar rn-sp-filters">
        <div className="rn-seg" role="group" aria-label="只看">
          {([['all', '全部'], ['annotated', '有批注'], ['unarchived', '未归档']] as const).map(([key, label]) => (
            <button key={key} type="button" className={view === key ? 'is-on' : ''} data-view={key}
              aria-current={view === key ? 'page' : undefined} onClick={() => setView(key)}>{label}</button>
          ))}
        </div>
        <span className="rn-count" data-panel-filter-count aria-live="polite">{totalLine}</span>
      </div>

      <main className="rn-body rn-sp-scroll">
        {count === 0 ? (
          <div className="rn-empty">
            <div className="rn-empty__glyph" aria-hidden="true"><span /><span /><span /></div>
            <p className="rn-empty__title">这棵树还空着</p>
            <p className="rn-empty__lead">在小红书笔记页作者旁边点「收进红笺」；已经开着一堆页面的话，先把它们放进收纳箱。</p>
            <button className="rn-btn" type="button" data-fullscreen-open style={{ marginTop: 12 }}
              onClick={() => { void sweepOpenTabs().then(() => { void goManager({ inbox: true }); }); }}>把开着的页面先放进收纳箱</button>
            <p className="rn-section__hint" style={{ marginTop: 12 }}>数据只存本机，不向平台发起请求，只读你已经打开的页面。</p>
          </div>
        ) : (
          <>
            {!query.trim() && inboxCount > 0 && (
              <button className="rn-sp-inbox" type="button" data-inbox-open onClick={() => { void goManager({ inbox: true }); }}>
                <span>收纳箱</span><span className="rn-sp-inbox__meta">{inboxCount} 条待归类</span><span aria-hidden="true">›</span>
              </button>
            )}

            {!query.trim() && view === 'all' && recent.length > 0 && (
              <section className="rn-sp-recent" aria-label="最近收进来的">
                <button className="rn-sp-recent__fold" type="button" aria-expanded={recentOpen}
                  onClick={() => setRecentOpen(v => !v)}>最近收进来的 <span className="rn-node__count">{recent.length}</span> {recentOpen ? '▾' : '▸'}</button>
                {recentOpen && recent.map(n => (
                  <button key={n.id} className="rn-node rn-sp-recent__row" type="button" onClick={() => select(n.id)}>
                    <span className="rn-node__name">{n.title}</span>
                  </button>
                ))}
              </section>
            )}

            <div className="rn-sp-treehead">
              <span>{query.trim() ? '搜到的' : '全部'}</span>
              {!query.trim() && (
                <button className="rn-btn rn-btn--text rn-btn--tiny" type="button" data-collapse-all
                  onClick={toggleAll}>{anyOpen ? '全部收起' : '全部展开'}</button>
              )}
            </div>
            <DomainTree board={board} marks={marks} hits={hits} />
            {/* 空态不止「搜不到」：只看「有批注 / 未归档」时也可能一条都没有（原型 paintNoResult
                对搜索无结果和筛选无结果都给出口）。 */}
            {visibleCount === 0 && (
              <div className="rn-empty rn-empty--inline">
                <p className="rn-empty__title">
                  {query.trim() ? `没找到「${query.trim()}」`
                    : view === 'annotated' ? '还没有写过批注的笔记' : '都归档了'}
                </p>
                <p className="rn-empty__lead">
                  {query.trim() ? '搜的是标题、账号、批注和标签。换个词，或者换回「全部」再搜。'
                    : '在阅读器或管理页里写的批注、没归档的笔记，会出现在这里。'}
                </p>
                <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button"
                  onClick={() => { if (query.trim()) setQuery(''); setView('all'); }}>
                  {query.trim() ? '清空搜索' : '看全部'}
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {selected && <Selected key={selected.id} note={selected}
        onToast={(text, undo) => setToast({ text, undo })} />}

      {toast && (
        <div className="rn-toast rn-sp-toast" role="status" data-panel-toast>
          <span className="rn-toast__dot" aria-hidden="true" />
          <span>{toast.text}</span>
          {toast.undo && <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button"
            onClick={() => { toast.undo!(); setToast(null); }}>撤销</button>}
          {toast.action && <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button"
            onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}
        </div>
      )}

      <LruBar compact action={sweepButton} />
    </div>
  );
}
