/* 红笺 · 侧边栏主界面（React）
 *
 * 与已验收原型 prototype/side-panel.html 同构：树 + 最近收进来的 + 选中笔记的
 * 「标签页标题」signature（招牌动作，别的收藏管理器不会把标题写在树里）。
 * 另有整理视图与导入导出，把 M2 / M6 / M8 的闭环补上。
 *
 * 全程只读写本地：导出走 Blob + a[download]，导入走 FileReader，都不发请求。
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { usePanel } from './store';
import {
  listPaths, noteCount, accountCount, recentNotes, search,
  renameNode, removeNote, moveNote, toMarkdown, validateBoard, starredNotes, setArchived
} from '../shared/board';
import { LruBar } from '../shared/LruBar';
import { openExtensionPage, openOriginalPage } from '../shared/download';
import { MSG } from '../shared/messages';
import { TabSwap, useLiveTab } from '../shared/TabSwap';
import { readInbox, INBOX_KEY } from '../shared/inbox';
import type { Inbox } from '../shared/inbox';

type SweepReply = { ok: boolean; total: number; added: number; skipped: number };

function sendOpenManagerWith(deeplink?: string): void {
  const c = (globalThis as unknown as {
    chrome?: { runtime?: { sendMessage?: (message: unknown) => Promise<unknown> } };
  }).chrome;
  try {
    const message = deeplink ? { type: MSG.OPEN_MANAGER, inbox: deeplink } : { type: MSG.OPEN_MANAGER };
    if (c?.runtime?.sendMessage) void c.runtime.sendMessage(message);
  } catch { /* 没有扩展通道时按钮自然无效 */ }
}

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
import type { Board, SavedNote } from '../shared/types';

/** 「去整理」走 worker 的 OPEN_MANAGER，与本页其它跨页动作同一条通道 */
function sendOpenManager(): void {
  const c = (globalThis as unknown as {
    chrome?: { runtime?: { sendMessage?: (message: unknown) => Promise<unknown> } };
  }).chrome;
  try {
    if (c?.runtime?.sendMessage) void c.runtime.sendMessage({ type: MSG.OPEN_MANAGER });
  } catch { /* 没有扩展通道时按钮自然无效 */ }
}

function download(name: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  requestAnimationFrame(() => URL.revokeObjectURL(url));
}

function DomainTree({ board, onSelect }: { board: Board; onSelect: (id: string) => void }): React.ReactElement {
  const expanded = usePanel(s => s.expanded);
  const toggle = usePanel(s => s.toggle);
  const selectedId = usePanel(s => s.selectedId);
  const view = usePanel(s => s.view);

  /* 三段与搜索不是「换一页」，是给树上色：命中段的行正常显示，其余行变淡
     （原型 side-panel.js 同一条规矩 —— 层级、计数、折叠状态都留着） */
  const noteVisible = (note: SavedNote): boolean => {
    if (view === 'annotated') return !!note.annotation;
    if (view === 'unarchived') return !note.archived;
    return true;
  };

  return (
    <ul className="rn-tree" role="tree" aria-label="红笺的树">
      {board.domains.map(domain => {
        const dKey = `d:${domain.id}`;
        const dOpen = expanded[dKey] !== false;
        const domainCount = domain.directions.reduce((n, r) => n + r.accounts.reduce((m, a) => m + a.noteIds.length, 0), 0);
        return (
          <li key={domain.id} role="treeitem" aria-expanded={dOpen}>
            <div className="rn-node rn-node--domain">
              <button className="rn-node__twisty" type="button" aria-label={dOpen ? '折叠' : '展开'}
                aria-expanded={dOpen} onClick={() => toggle(dKey)}>{dOpen ? '▾' : '▸'}</button>
              <span className="rn-node__name">{domain.name}</span>
              <span className="rn-node__count">{domainCount} 篇</span>
            </div>
            {dOpen && (
              <ul role="group">
                {domain.directions.map(direction => {
                  const rKey = `r:${direction.id}`;
                  const rOpen = expanded[rKey] !== false;
                  const dirCount = direction.accounts.reduce((m, a) => m + a.noteIds.length, 0);
                  return (
                    <li key={direction.id} role="treeitem" aria-expanded={rOpen}>
                      <div className="rn-node rn-node--direction">
                        <button className="rn-node__twisty" type="button" aria-label={rOpen ? '折叠' : '展开'}
                          aria-expanded={rOpen} onClick={() => toggle(rKey)}>{rOpen ? '▾' : '▸'}</button>
                        <span className="rn-node__name">{direction.name}</span>
                        <span className="rn-node__count">{dirCount} 篇</span>
                      </div>
                      {rOpen && (
                        <ul role="group">
                          {direction.accounts.map(account => {
                            const aKey = `a:${account.id}`;
                            const aOpen = expanded[aKey] !== false;
                            const hits = account.noteIds.map(id => board.notes[id]).filter(Boolean).filter(noteVisible).length;
                            return (
                              <li key={account.id} role="treeitem" aria-expanded={aOpen}>
                                <div className={`rn-node rn-node--account${view !== 'all' && hits === 0 ? ' is-dimmed' : ''}`}>
                                  <button className="rn-node__twisty" type="button" aria-label={aOpen ? '折叠' : '展开'}
                                    aria-expanded={aOpen} onClick={() => toggle(aKey)}>{aOpen ? '▾' : '▸'}</button>
                                  {account.avatar
                                    ? <img className="rn-node__avatar" src={account.avatar} alt="" width={18} height={18} loading="lazy" />
                                    : <span className="rn-node__avatar rn-node__avatar--empty" aria-hidden="true">{account.name.slice(0, 1)}</span>}
                                  <span className="rn-node__name">{account.name}</span>
                                  <span className="rn-node__count">
                                    {view === 'all' ? `${account.noteIds.length} 篇` : `${hits}/${account.noteIds.length} 篇`}
                                  </span>
                                </div>
                                {aOpen && (
                                  <ul role="group">
                                    {account.noteIds.map(id => {
                                      const note = board.notes[id];
                                      if (!note) return null;
                                      const hit = noteVisible(note);
                                      return (
                                        <li key={id} role="treeitem">
                                          <button
                                            className={`rn-node rn-node--note${selectedId === id ? ' is-selected' : ''}${hit ? '' : ' is-dimmed'}`}
                                            type="button" onClick={() => onSelect(id)}
                                          >
                                            <span className="rn-node__name">{note.starred ? '★ ' : ''}{note.title}</span>
                                            {note.annotation && <span className="rn-node__tag rn-node__tag--live">有批注</span>}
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

function NoteCard({ note, compact }: { note: SavedNote; compact?: boolean }): React.ReactElement {
  const select = usePanel(s => s.select);
  return (
    <button className="rn-node rn-node--note" type="button" onClick={() => select(note.id)}>
      <span className="rn-node__name">{note.starred ? '★ ' : ''}{note.title}</span>
      {!compact && <span className="rn-node__count">{note.accountName}</span>}
    </button>
  );
}

function Selected({ note }: { note: SavedNote | null }): React.ReactElement | null {
  const apply = usePanel(s => s.apply);
  const board = usePanel(s => s.board);
  const [tabNonce, setTabNonce] = useState(0);
  /* 选中这条笔记现在开着的那个页签：hooks 必须在条件 return 之前 */
  const liveTab = useLiveTab(note?.href || '', note?.id || '', tabNonce);
  if (!note) return null;
  const paths = listPaths(board);
  const move = (label: string): void => {
    const target = paths.find(p => p.label === label);
    if (target) apply(moveNote(board, note.id, target));
  };
  return (
    <div className="rn-detail">
      <p className="rn-detail__title">{note.title}</p>
      <p className="rn-detail__meta">{note.domainName} / {note.directionName} / {note.accountName} · {new Date(note.savedAt).toLocaleDateString('zh-CN')} 收进</p>
      <div className="rn-tabswap">
        <p className="rn-signature__label">这条笔记所在的标签页</p>
        <TabSwap tab={liveTab.tab} checked={liveTab.checked} after={note.tabTitle} writeTitle={note.tabTitle}
          closedHint="这条笔记的页签没开着" idleHint="只在页签已经开着时才能写回，页面不刷新"
          onWritten={() => setTabNonce(n => n + 1)} />
      </div>
      {/* 职责边界（需求 §5.4 / F1）：侧边栏只做「看和归位」，批注只读一行摘要，
          改写批注去管理页或阅读器 —— 400px 里塞不进编辑区，两边同时写还会打架 */}
      <p className="rn-detail__note" data-panel-annotation>
        {note.annotation ? note.annotation : '还没写批注 · 去管理页或阅读器里补'}
      </p>
      <div className="rn-detail__row">
        <button className="rn-btn rn-btn--tiny" type="button" data-panel-open-manager
          onClick={sendOpenManager}>在管理页打开</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button"
          onClick={() => openExtensionPage(`reader/reader.html?note=${encodeURIComponent(note.id)}`)}>阅读</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={() => openOriginalPage(note.href)}>原页</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-panel-archive
          onClick={() => apply(setArchived(board, [note.id], !note.archived))}>{note.archived ? '未归档' : '归档'}</button>
      </div>
      {paths.length > 1 && (
        <div className="rn-detail__row">
          <select className="rn-input" style={{ flex: 1 }} defaultValue="" onChange={e => move(e.target.value)}>
            <option value="" disabled>换到别的位置…</option>
            {paths.filter(p => p.label !== `${note.domainName} / ${note.directionName}`).map(p => (
              <option key={p.label} value={p.label}>{p.label}</option>
            ))}
          </select>
        </div>
      )}
    </div>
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
  const setBoard = usePanel(s => s.setBoard);
  const apply = usePanel(s => s.apply);
  const fileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  const count = noteCount(board);
  const selected = selectedId ? board.notes[selectedId] || null : null;
  const matches = useMemo(() => (query.trim() ? search(board, query) : []), [board, query]);
  const recent = useMemo(() => recentNotes(board), [board]);
  const starred = useMemo(() => starredNotes(board), [board]);
  const [inbox, setInboxState] = useState<Inbox | null>(null);
  const inboxCount = inbox ? inbox.items.length : 0;
  useEffect(() => {
    void readInbox().then(setInboxState);
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes[INBOX_KEY]) return;
        setInboxState(changes[INBOX_KEY].newValue);
      });
    } catch { /* 忽略 */ }
  }, []);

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

  const annotated = Object.values(board.notes).filter(n => n.annotation && !n.archived).sort((a, b) => b.savedAt - a.savedAt);
  const unarchived = Object.values(board.notes).filter(n => !n.archived).sort((a, b) => b.savedAt - a.savedAt);

  /* ⌘K 聚焦搜索、Esc 清搜索（原型 side-panel.js 的键盘路径，实现这边一条都没有）。
     只在没有对话框 / 输入焦点时抢键，免得把用户正在打字的键吞掉。 */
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
      if (event.key === 'Escape' && typing) {
        setQuery('');
        (event.target as HTMLElement).blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setQuery]);

  return (
    <div className="rn-app">
      <header className="rn-topbar">
        <p className="rn-wordmark">红笺</p>
        <div className="rn-search">
          <input type="search" placeholder="搜账号、笔记或批注" aria-label="搜账号、笔记或批注"
            value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        <span className="rn-count">{count} 篇 · {accountCount(board)} 个账号</span>
      </header>

      <div className="rn-toolbar">
        <div className="rn-seg" role="group" aria-label="视图">
          {([['all', '全部'], ['annotated', '有批注'], ['unarchived', '未归档']] as const).map(([key, label]) => (
            <button key={key} type="button" className={view === key ? 'is-on' : ''} data-view={key}
              aria-current={view === key ? 'page' : undefined} onClick={() => setView(key)}>{label}</button>
          ))}
        </div>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={sendOpenManager}>全屏工作台</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-sweep-tabs
          onClick={() => { void sweepOpenTabs().then(reply => {
            if (!reply) return;
            setNotice(`已把 ${reply.added} 个打开中的页面放进收纳箱，跳过 ${reply.skipped} 个。`);
            if (reply.added > 0) sendOpenManagerWith('inbox');
          }); }}>归纳打开中的页面</button>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-inbox-open
          onClick={() => sendOpenManagerWith('inbox')}>收纳箱{inboxCount > 0 ? `（${inboxCount}）` : ''}</button>

      </div>

      <main className="rn-body">
        {notice && <p className="rn-notice" role="status">{notice}</p>}

        {query.trim() ? (
          <div className="rn-result">
            <p className="rn-section-title">搜到 {matches.length} 条</p>
            {matches.map(n => <NoteCard key={n.id} note={n} />)}
            {matches.length === 0 && <p className="rn-empty__lead">没找到，换个词试试。</p>}
          </div>
        ) : count === 0 ? (
          <div className="rn-empty">
            <div className="rn-empty__glyph" aria-hidden="true"><span /><span /><span /></div>
            <p className="rn-empty__title">这棵树还空着</p>
            <p className="rn-empty__lead">在小红书笔记详情页点右下角「收藏到红笺」，选一条位置，这条笔记就会连着标签页标题一起收进来。</p>
            <button className="rn-btn" type="button" data-fullscreen-open style={{ marginTop: 12 }}
              onClick={sendOpenManager}>全屏打开工作台</button>
          </div>
        ) : (
          <>
            {/* 三段与搜索都是在树上收窄/上色，不把树换成另一份扁平列表：
                层级、计数、现在收起哪一支都保留（原型 side-panel.js 同一条规矩） */}
            <DomainTree board={board} onSelect={select} />
            <p className="rn-tree__foot" data-panel-filter-count>
              {view === 'annotated'
                ? `筛出 ${annotated.length} 篇有批注的，其余变淡`
                : view === 'unarchived'
                  ? `筛出 ${unarchived.length} 篇没归档的，其余变淡`
                  : `${recent.length} 篇待看`}
            </p>
            {view === 'all' && starred.length > 0 && (
              <>
                <p className="rn-section-title">星标 · 以后一定要回来</p>
                {starred.map(n => <NoteCard key={n.id} note={n} />)}
              </>
            )}
            {view === 'all' && (
              <>
                <p className="rn-section-title">最近收进来的</p>
                {recent.map(n => <NoteCard key={n.id} note={n} compact />)}
              </>
            )}
          </>
        )}

        {selected && <Selected key={selected.id} note={selected} />}
      </main>

      <LruBar />
      <footer className="rn-foot">数据只存本机 · 不向平台发起请求 · 只读你已经打开的页面</footer>
    </div>
  );
}
