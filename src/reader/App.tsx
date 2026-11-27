/* 红笺 · 插件内阅读器（React，M5；2026-11-23 按 prototype/reader.html 重做）
 *
 * 原型里这一屏是「像网页一样读」：左边一大张封面 + 右边正文与作者行，
 * 再往右是「我的批注 / 标签 / 标签页标题」。它同时承担账号主页：
 *   reader.html?note=<id>     → 这条笔记
 *   reader.html?account=<id>  → 这个账号（头像、主页资料、他的笔记封面网格）
 * 无论从哪个入口进来，导航关系都留在插件里：点作者名进主页、点卡片回到笔记、
 * ←→ 在收藏序列里翻页。只有「在浏览器打开原页」会离开插件，而且必须由你点。
 *
 * 画面从哪来：封面 / 正文都是**你收藏那一刻页面上已经渲染出来的东西**，
 * 存在本机；封面图由浏览器直接取图床（扩展自己不发接口请求）。口径见 COMPLIANCE §2.3。
 */
import React, { useEffect, useRef, useState } from 'react';
import { useReader } from './store';
import { removeNote, toggleStar, archiveNotes, unarchiveNotes } from '../shared/board';
import { readerNeighbors, formatSavedAt, accountFacts, accountStats, formatCapturedAt } from '../shared/views';
import { openOriginalPage, backToManager, goManager, openOrFocusOriginal } from '../shared/download';
import { useLiveTab } from '../shared/TabSwap';
import { writeTabTitle } from '../shared/tabs';
import type { AccountNode, Board, SavedNote } from '../shared/types';

function Avatar({ src, name, size }: { src?: string; name: string; size?: 'md' | 'xl' }): React.ReactElement {
  const cls = size === 'xl' ? ' rn-avatar-fallback--xl' : size === 'md' ? '' : ' rn-avatar-fallback--lg';
  if (src) return <img className={`rn-avatar rn-avatar--${size || 'md'}`} src={src} alt="" />;
  return <span className={`rn-avatar-fallback${cls}`} aria-hidden="true">{(name || '?').slice(0, 1)}</span>;
}

/** 没封面时的色签：按标题派生色相，缩在标题旁边，不再占一大块空图（v0.7 阅读器重做） */
function tileHue(title: string): number {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function findAccount(board: Board, accountId: string): { account: AccountNode; path: { domainName: string; directionName: string } } | null {
  for (const d of board.domains) {
    for (const r of d.directions) {
      const account = r.accounts.find(a => a.id === accountId);
      if (account) return { account, path: { domainName: d.name, directionName: r.name } };
    }
  }
  return null;
}

function accountNotes(board: Board, accountId: string): SavedNote[] {
  return Object.values(board.notes)
    .filter(n => n.accountId === accountId)
    .sort((a, b) => b.savedAt - a.savedAt);
}

/** 页签三态（v0.7）：开着且标题对 / 开着但被网页换掉 / 已关 —— 一行状态，只有需要时才给动作 */
type TabState = 'checking' | 'open' | 'drifted' | 'closed';

/** 笔记视图（v0.7 按 prototype/reader.html 重做）
 *  白纸：封面 | 正文（作者行右侧是本屏唯一的实心按钮「打开原页」），底下翻页；
 *  灰井：批注（自动保存）→ 标签 → 归属（只读）+ 标签页状态 → 归档 / 删除（最末、可撤销）。 */
function NoteView({ note }: { note: SavedNote }): React.ReactElement {
  const board = useReader(s => s.board);
  const open = useReader(s => s.open);
  const openAccount = useReader(s => s.openAccount);
  const apply = useReader(s => s.apply);
  const showToast = useReader(s => s.toast);
  const neighbors = readerNeighbors(board, note.id);
  const [annotation, setAnnotation] = useState(note.annotation);
  const [saveState, setSaveState] = useState<'idle' | 'typing' | 'saved'>('idle');
  const [tagDraft, setTagDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tabNonce, setTabNonce] = useState(0);
  const { tab, checked: tabChecked } = useLiveTab(note.href, note.id, tabNonce);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef({ annotation, note, board });
  latest.current = { annotation, note, board };

  /* 批注自动保存：停手 600ms 或失焦就存；翻页 / 离开前先存掉（DESIGN-SYSTEM §8） */
  const flush = (): void => {
    window.clearTimeout(timer.current);
    const { annotation: text, note: n, board: b } = latest.current;
    const cur = b.notes[n.id];
    if (!cur || cur.annotation === text.trim()) return;
    apply({ ...b, notes: { ...b.notes, [n.id]: { ...cur, annotation: text.trim() } } });
    setSaveState('saved');
  };
  useEffect(() => () => flush(), []); // 卸载（翻页 / 换主页）前存掉
  const onAnnotation = (text: string): void => {
    setAnnotation(text);
    setSaveState('typing');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 600);
  };

  const addTag = (): void => {
    const t = tagDraft.trim().replace(/^#/, '');
    if (!t) return;
    if (!note.tags.includes(t)) apply({ ...board, notes: { ...board.notes, [note.id]: { ...note, tags: [...note.tags, t] } } });
    setTagDraft('');
  };
  const removeTag = (t: string): void => {
    apply({ ...board, notes: { ...board.notes, [note.id]: { ...note, tags: note.tags.filter(x => x !== t) } } });
  };

  const tabState: TabState = !tabChecked ? 'checking' : !tab ? 'closed' : tab.title === note.tabTitle ? 'open' : 'drifted';
  const tabLine = {
    checking: '正在看这条笔记开没开着…',
    open: '页签开着，标题已是红笺标题',
    drifted: '页签开着，标题被网页换掉了',
    closed: '页签已关'
  }[tabState];

  const fixTitle = async (): Promise<void> => {
    if (!tab) return;
    const ok = await writeTabTitle(tab.id, note.tabTitle);
    showToast(ok ? `标签页标题已改回「${note.tabTitle}」` : '没写进去，那个页签可能刚被关掉');
    setTabNonce(n => n + 1);
  };
  const openOriginal = async (): Promise<void> => {
    flush();
    if (!tab) { openOriginalPage(note.href); setTabNonce(n => n + 1); return; }
    const how = await openOrFocusOriginal(note.href, tab.id);
    if (how === 'focused') showToast('已切到这条笔记开着的标签页');
  };

  /* 归档 / 删除之后去哪：下一篇（更早的）→ 上一篇 → 这个号的主页 */
  const leave = (): void => {
    const go = neighbors.next || neighbors.prev;
    if (go) open(go.id); else openAccount(note.accountId);
  };
  const archive = (): void => {
    flush();
    const before = useReader.getState().board;
    apply(archiveNotes(before, [note.id]));
    leave();
    showToast(`已归档「${note.title}」`, { label: '撤销', run: () => {
      apply(unarchiveNotes(useReader.getState().board, [note.id]));
      open(note.id);
    } });
  };
  const doDelete = (): void => {
    const before = useReader.getState().board;
    apply(removeNote(before, note.id));
    leave();
    showToast(`已删除「${note.title}」`, { label: '撤销', run: () => {
      apply(before);
      open(note.id);
    } });
  };

  // ←→ 翻页（先存批注）；光标在输入框里时方向键归输入框；Ctrl+Enter 立即存
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); flush(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && /^(input|textarea|select)$/i.test(target.tagName)) return;
      if (e.key === 'ArrowLeft' && neighbors.prev) { flush(); open(neighbors.prev.id); }
      if (e.key === 'ArrowRight' && neighbors.next) { flush(); open(neighbors.next.id); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const hasCover = !!note.cover;
  const longTitle = note.title.length > 28;

  return (
    <main className="rn-reader" data-reader-root>
      <article className={`rn-reader__note${hasCover ? '' : ' rn-reader__note--nocover'}`}>
        {hasCover && (
          <div className="rn-reader__media">
            <img className="rn-reader__cover" src={note.cover} alt="" data-note-cover />
          </div>
        )}
        <div className="rn-reader__text">
          {note.archived && (
            <p className="rn-reader__archived" role="status" data-reader-archived>
              这条已归档，翻页时不会再出现。
              <button className="rn-btn rn-btn--text" type="button"
                onClick={() => apply(unarchiveNotes(board, [note.id]))}>恢复</button>
            </p>
          )}
          <div className="rn-reader__head">
            {!hasCover && (
              <span className="rn-reader__tile" aria-hidden="true" data-note-cover-blank
                style={{ ['--tile-h' as string]: String(tileHue(note.title)) } as React.CSSProperties}>
                {(note.title || '笺').slice(0, 2)}
              </span>
            )}
            <h1 className={`rn-reader__title${longTitle ? ' rn-reader__title--long' : ''}`} data-reader-title>{note.title}</h1>
          </div>
          <div className="rn-reader__byline">
            <Avatar src={note.avatar} name={note.accountName} size="md" />
            <span className="rn-reader__who">
              <button className="rn-reader__owner" type="button" data-reader-account
                onClick={() => { flush(); openAccount(note.accountId); }}>{note.accountName}</button>
              <span className="rn-reader__meta-inline">
                {note.postedAt || '发布时间没记下'} · {formatSavedAt(note.savedAt)}
              </span>
            </span>
            <span className="rn-reader__do">
              <button className={`rn-btn rn-btn--quiet rn-btn--tiny${note.starred ? ' is-on' : ''}`} type="button"
                aria-pressed={!!note.starred} data-reader-star onClick={() => apply(toggleStar(board, note.id))}>
                {note.starred ? '★ 已星标' : '☆ 星标'}
              </button>
              <button className="rn-btn rn-btn--tiny" type="button" data-reader-open-original
                onClick={() => { void openOriginal(); }}>打开原页</button>
            </span>
          </div>

          {note.body ? (
            <p className="rn-reader__body" data-reader-body>{note.body}</p>
          ) : (
            <p className="rn-reader__body rn-reader__body--missing" data-reader-body-missing>
              收藏那一刻页面上还没画出正文（或者是旧数据）。点上面的「打开原页」，正文在那边。
            </p>
          )}

          {note.tags.length > 0 && (
            <div className="rn-tagrow rn-reader__tags" data-reader-tags>
              {note.tags.map(t => <span key={t} className="rn-tag">#{t}</span>)}
            </div>
          )}
        </div>

        <nav className="rn-reader__pager" aria-label="翻页">
          <button className="rn-pagebtn" type="button" data-reader-prev disabled={!neighbors.prev}
            onClick={() => { if (neighbors.prev) { flush(); open(neighbors.prev.id); } }}>
            <span className="rn-pagebtn__label">上一篇</span>
            <span className="rn-pagebtn__title">{neighbors.prev ? neighbors.prev.title : '已是第一篇'}</span>
          </button>
          <p className="rn-reader__index" data-reader-index>
            {neighbors.index >= 0 ? `第 ${neighbors.index + 1} / ${neighbors.total} 篇 · 按 ← → 翻页` : '这条不在阅读序列里'}
          </p>
          <button className="rn-pagebtn rn-pagebtn--next" type="button" data-reader-next disabled={!neighbors.next}
            onClick={() => { if (neighbors.next) { flush(); open(neighbors.next.id); } }}>
            <span className="rn-pagebtn__label">下一篇</span>
            <span className="rn-pagebtn__title">{neighbors.next ? neighbors.next.title : '已是最后一篇'}</span>
          </button>
        </nav>
      </article>

      <aside className="rn-reader__side" aria-label="我的批注与这条的整理">
        <section className="rn-reader__block">
          <h2 className="rn-reader__blockhead"><label htmlFor="rn-reader-note">我的批注</label></h2>
          <textarea
            id="rn-reader-note"
            className="rn-input rn-textarea rn-reader__annotation"
            rows={5}
            value={annotation}
            placeholder="边读边记：配色、做法、要抄的细节…"
            data-reader-annotation
            onChange={e => onAnnotation(e.target.value)}
            onBlur={flush}
          />
          <p className="rn-reader__status" role="status" data-reader-flash>
            {saveState === 'typing' ? '正在存…' : saveState === 'saved' ? '已存 · 只在本机' : '自动保存 · 只在本机'}
          </p>
        </section>

        <section className="rn-reader__block">
          <h2 className="rn-reader__blockhead">标签</h2>
          <div className="rn-chips">
            {note.tags.map(t => (
              <button key={t} className="rn-chip is-on" type="button" aria-label={`去掉标签 ${t}`}
                onClick={() => removeTag(t)}>✓ {t}</button>
            ))}
            <input className="rn-input rn-chip-input" placeholder="＋ 加标签" value={tagDraft}
              aria-label="加标签，回车确认" data-reader-tag-input
              onChange={e => setTagDraft(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }} />
          </div>
        </section>

        <dl className="rn-reader__facts">
          <div className="rn-reader__fact">
            <dt>归属</dt>
            <dd>
              <span className="rn-reader__path" data-reader-path>{note.domainName} / {note.directionName} / {note.accountName}</span>
              <span className="rn-reader__hint">换方向要整个账号一起换 · <button className="rn-reader__inline" type="button"
                data-reader-go-account
                onClick={() => { flush(); void goManager({ accountId: note.accountId }); }}>在管理页换</button></span>
            </dd>
          </div>
          <div className="rn-reader__fact">
            <dt>标签页</dt>
            <dd className="rn-reader__tab" data-tab-state={tabState}>
              <span className="rn-reader__tabline"><span className="rn-reader__dot" aria-hidden="true" /><span data-tab-status>{tabLine}</span></span>
              {tab && tabState === 'drifted' && <span className="rn-reader__hint" data-tab-now>现在显示「{tab.title}」</span>}
              {tabState === 'closed' && <span className="rn-reader__hint" data-tab-now>点「打开原页」会新开一个，标题照样改成「{note.tabTitle}」</span>}
              {tabState === 'drifted' && (
                <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-write-title
                  onClick={() => { void fixTitle(); }}>改回红笺标题</button>
              )}
            </dd>
          </div>
        </dl>

        <div className="rn-reader__danger">
          <div className="rn-reader__archive">
            <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-reader-archive
              disabled={!!note.archived} onClick={archive}>归档这条</button>
            <span className="rn-reader__hint">从阅读里收起，管理页「已归档」能找回</span>
          </div>
          {!confirmDelete ? (
            <button className="rn-btn rn-btn--danger-text" type="button" data-reader-remove
              aria-expanded={false} onClick={() => setConfirmDelete(true)}>删除这条</button>
          ) : (
            <div className="rn-reader__confirm" role="group" aria-label="确认删除"
              onKeyDown={e => { if (e.key === 'Escape') setConfirmDelete(false); }}>
              <p className="rn-reader__confirmtext">删掉这条和它的批注、标签？删完能马上撤销，过后就找不回了。</p>
              <div className="rn-reader__confirmrow">
                <button className="rn-btn rn-btn--text" type="button" autoFocus onClick={() => setConfirmDelete(false)}>取消</button>
                <button className="rn-btn rn-btn--danger rn-btn--tiny" type="button" data-reader-remove-confirm onClick={doDelete}>删除</button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </main>
  );
}

/** 账号主页视图：头像 + 主页资料 + 本地事实 + 这个号的笔记封面网格（点开就是阅读器） */
function AccountView({ accountId }: { accountId: string }): React.ReactElement {
  const board = useReader(s => s.board);
  const open = useReader(s => s.open);
  const found = findAccount(board, accountId);
  const notes = accountNotes(board, accountId);
  if (!found) {
    return (
      <main className="rn-reader">
        <p className="rn-empty__lead" data-account-gone>
          这个账号已经不在树里了，可能被移除或挪走。回管理页看看吧。
        </p>
      </main>
    );
  }
  const { account, path } = found;
  const facts = accountFacts(board, accountId);
  const profile = account.profile || {};
  const platformStats = accountStats(account.profile);
  const cover = notes.find(n => n.cover)?.cover;

  return (
    <main className="rn-reader rn-accountpage" data-account-page>
      <header className="rn-accountpage__head">
        {cover && <div className="rn-accountpage__banner" style={{ backgroundImage: `url("${cover}")` }} aria-hidden="true" />}
        <div className="rn-accountpage__id">
          <Avatar src={account.avatar} name={account.name} size="xl" />
          <div className="rn-accountpage__copy">
            <p className="rn-profile__path" data-account-path>{path.domainName} / {path.directionName}</p>
            <h1 className="rn-accountpage__name" data-account-name>{account.name}</h1>
            <p className="rn-accountpage__meta">
              {[profile.redId ? `小红书号 ${profile.redId}` : '', profile.ipLocation ? `IP属地 ${profile.ipLocation}` : '']
                .filter(Boolean).join('，') || '这个号的主页资料当时没读到'}
            </p>
            {profile.bio && <p className="rn-accountpage__bio" data-account-bio>{profile.bio}</p>}
          </div>
        </div>
        <div className="rn-facts" data-account-facts>
          <div className="rn-facts__item"><b>{facts.saved} 篇</b><span>收进红笺</span></div>
          <div className="rn-facts__item"><b>{facts.annotated} 条</b><span>我写过的批注</span></div>
          <div className="rn-facts__item"><b>{facts.lastSavedAt ? formatSavedAt(facts.lastSavedAt).replace('收', '') : '—'}</b><span>最近收藏</span></div>
        </div>
        {platformStats.length > 0 && (
          <div className="rn-stats" data-account-platform>
            <div className="rn-stats__head">
              <h2 className="rn-stats__title">主页上写着的数字</h2>
              <span className="rn-stats__when">{formatCapturedAt(profile.stats?.capturedAt) || '当时记下'}</span>
            </div>
            <ul className="rn-stats__list">
              {platformStats.map(s => (
                <li key={s.label} className="rn-stats__item"><b>{s.value}</b><span>{s.label}</span></li>
              ))}
            </ul>
            <p className="rn-stats__note">
              只在你自己点开这张主页的那一刻抄下来，是那天的数字、不是实时值；红笺不会为了刷新它去访问平台。
            </p>
          </div>
        )}
        <div className="rn-profile__actions">
          {profile.href && (
            <button className="rn-btn rn-btn--tiny" type="button" data-account-open-original
              onClick={() => openOriginalPage(profile.href || '')}>在浏览器打开主页</button>
          )}
          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-account-manage
            onClick={() => { void goManager({ accountId }); }}>在管理页整理这个号</button>
        </div>
      </header>

      <h2 className="rn-block__head">收进来的 {notes.length} 篇</h2>
      {notes.length === 0 ? (
        <p className="rn-empty__lead">这个账号下还没有笔记。</p>
      ) : (
        <div className="rn-notecards rn-accountpage__grid" data-account-grid>
          {notes.map(n => (
            <button key={n.id} className="rn-notecard" type="button" data-note-id={n.id}
              onClick={() => open(n.id)}>
              {n.cover
                ? <span className="rn-notecard__cover"><img src={n.cover} alt="" loading="lazy" /></span>
                : <span className="rn-notecard__cover rn-notecard__cover--blank"><span className="rn-notecard__glyph">{n.title.slice(0, 1)}</span></span>}
              <span className="rn-notecard__title">{n.starred ? '★ ' : ''}{n.title}</span>
              <span className="rn-notecard__meta">{formatSavedAt(n.savedAt)}</span>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}

/** 阅读器的 Toast：一句结果 + 至多一个动作（撤销），5 秒消失；放左下，不盖住右下角刚点过的归档 / 删除 */
function ReaderToast(): React.ReactElement | null {
  const toast = useReader(s => s.toastState);
  const clear = useReader(s => s.clearToast);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(clear, toast.action ? 6000 : 4000);
    return () => window.clearTimeout(id);
  }, [toast, clear]);
  if (!toast) return null;
  return (
    <div className="rn-toast rn-toast--left" role="status" data-reader-toast>
      <span className="rn-toast__dot" aria-hidden="true" />
      <span>{toast.text}</span>
      {toast.action && (
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-toast-action
          onClick={() => { const run = toast.action!.run; clear(); run(); }}>{toast.action.label}</button>
      )}
    </div>
  );
}

export function ReaderApp(): React.ReactElement {
  const board = useReader(s => s.board);
  const noteId = useReader(s => s.noteId);
  const accountId = useReader(s => s.accountId);
  const note = noteId ? board.notes[noteId] : null;
  const total = Object.values(board.notes).filter(n => !n.archived).length;

  return (
    <div className="rn-app">
      <header className="rn-topbar">
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-reader-back
          onClick={backToManager}>← 返回</button>
        {note && (
          <nav className="rn-crumb" aria-label="位置" data-reader-crumb>
            <button type="button" onClick={() => { void goManager({ domainId: note.domainId }); }}>{note.domainName}</button>
            <span className="rn-crumb__sep">/</span>
            <button type="button" onClick={() => { void goManager({ directionId: note.directionId, domainId: note.domainId }); }}>{note.directionName}</button>
            <span className="rn-crumb__sep">/</span>
            <button type="button" onClick={() => useReader.getState().openAccount(note.accountId)}>{note.accountName}</button>
            <span className="rn-crumb__sep">/</span>
            <span className="rn-crumb__here" aria-current="page">{note.title}</span>
          </nav>
        )}
      </header>
      {note ? <NoteView key={note.id} note={note} />
        : accountId ? <AccountView key={accountId} accountId={accountId} />
          : (
            <main className="rn-reader">
              <p className="rn-empty__lead" data-reader-gone>
                {total === 0
                  ? '还没有收进任何笔记。在小红书笔记详情页点「收藏到红笺」，再回到这里。'
                  : noteId
                    ? '这条笔记已经不在树里了，可能被移除或挪走。回管理页看看吧。'
                    : '从管理页或侧边栏点「阅读」进来，就能边读边记。'}
              </p>
            </main>
          )}
      <ReaderToast />
      <footer className="rn-foot">数据只存本机 · 不向平台发起接口请求 · 只在打开这张封面时由浏览器取图</footer>
    </div>
  );
}
