/* 红笺 · 页内注入面板（React，挂在 Shadow DOM 里）
 *
 * 复刻已验收原型 prototype/inject.html 的交互契约：
 *   - 身份「默认识别 + 允许更正」，更正后的账号真的驱动标签页标题；
 *   - 收笔记分两步（2026-11-25 原型）：① 这个号 —— 认号、挂方向、账号备注与标签；
 *     ② 这条笔记 —— 整条笔记原文只读，批注 / 星标 / 标签；归属锁在 ① 认的号下面，不给选；
 *   - 两步共用同一只固定大小的盒子，左边 1 / 2 目录可来回点，底部「上一步 / 下一步 / 归纳收藏」；
 *   - 批注可留空；面板头部限定「当前详情栏这条笔记 · 推荐流不算」；
 *   - 骨架态 / 待确认 / 读不到三种身份结果都有出口，不猜身份、不落库。
 *
 * 组件本身不碰 document / chrome，所有页面数据由 props 传入，落库由 onCapture 代理。
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { makeTabTitle } from '../shared/title';
import { listPaths } from '../shared/board';
import type { AccountNode, AccountProfile, Board, CapturePayload, PathRef } from '../shared/types';

export interface ShownIdentity {
  userId: string;
  nickname: string;
  avatar: string;
}

/** 右键「记个笔记」/ 主页网格角标的入参（任何小红书页面都能记） */
export interface NotebookRequest {
  quote: string;        // 划选的原文，可为空
  noteId: string;       // 笔记页用页面 id；其它页面用 derivePageNoteId(pathname)
  title: string;        // 页面标题（可见文本）
  author: string;       // 已知作者昵称；未知为空串 → 记成「随手记」
  accountId: string;    // 已知作者 userId；未知为空串
  href: string;         // 只存 origin + pathname
  /** 从主页网格角标来：落点恒为「主页主人所在方向 / 主页主人」，面板里不给选
   *  （原型 cardPath() 同一条规矩）。右键「记个笔记」才允许自己挑位置。 */
  viaCard?: boolean;
  /** viaCard 时主页主人所在的完整路径；主人还没收进树就落到默认路径 */
  cardPath?: PathRef;
}

/** 主页网格卡片的书签角标（原型场景二）：坐标由外层现算，这里只管「是哪一条」 */
export interface GridChip {
  id: string;
  title: string;
  author: string;
  accountId: string;
  /** 这条笔记已经在红笺里了：角标显示实色对勾（原型 .gcard__save.is-on），再点只给回执 */
  saved?: boolean;
  top: number;
  left: number;
}

export interface AppProps {
  pageKey: string;
  kind: 'note' | 'profile' | 'unknown';
  /** 面板这次在收什么：'note' 收这条笔记（默认）；'account' 只收作者这个账号
   *  （笔记页作者行第三个入口「收藏这个账号」用 —— 不写笔记、不改标题） */
  mode?: 'note' | 'account';
  status: 'ok' | 'pending-confirmation' | 'unreadable' | 'loading';
  noteTitle: string;
  href: string;
  identity: ShownIdentity | null;
  board: Board;
  /** 行内入口的位置：贴锚点最近那条边（不猜按钮宽度，文案变长也不会压到平台按钮） */
  inlineRect: { top: number; side: 'left' | 'right'; offset: number } | null;
  /** 真嵌入：入口作为平台那一行的子节点排版（true 时忽略 inlineRect，按钮跟着页面走） */
  inlineFlow?: boolean;
  /** 嵌入时按钮渲染到哪里（平台行里那个 Shadow 宿主内部的槽位） */
  inlineTarget?: HTMLElement | null;
  /** 当前页面上已经渲染出来的实际画面（封面图 / 正文 / 发布时间），收进红笺时一并带上 */
  media?: { cover?: string; body?: string; postedAt?: string };
  /** 账号主页上写着的那几行资料（小红书号 / IP 属地 / 简介） */
  profileInfo?: AccountProfile;
  onCapture: (payload: CapturePayload) => Promise<{ ok: boolean; tabTitle: string; reason?: string }>;
  onOpenManager: () => void;
  onRetry: () => void;
  notebook: NotebookRequest | null;
  gridChips: GridChip[];
  onGridChip: (chip: GridChip) => void;
  onNotebookClose: () => void;
  onNotebookSubmit: (payload: CapturePayload) => Promise<{ ok: boolean; tabTitle: string; reason?: string }>;
  /** 收藏成功后让外层重新读一次树（主页网格角标要跟着变实色，不需要等路由切换） */
  onCaptured?: () => void;
}

const DEFAULT_PATH: PathRef = {
  domainId: 'domain-default', directionId: 'direction-default', label: '我的收藏 / 待整理'
};

/** 这个号已经在红笺里了：找出它挂在哪个方向、留过什么备注和标签（第 1 步拿来预填，
 *  不然空着的备注一提交就把以前写的抹掉了） */
function findAccount(board: Board, accountId: string): { account: AccountNode; path: PathRef } | null {
  if (!accountId) return null;
  for (const d of board.domains) {
    for (const r of d.directions) {
      const account = r.accounts.find(a => a.id === accountId);
      if (account) return { account, path: { domainId: d.id, directionId: r.id, label: `${d.name} / ${r.name}` } };
    }
  }
  return null;
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i]);
}

function Avatar({ src, name }: { src: string; name: string }): React.ReactElement {
  if (!src) {
    return <span className="rn-avatar rn-avatar--empty" aria-hidden="true">{name.slice(0, 1) || '?'}</span>;
  }
  return <img className="rn-avatar" src={src} alt="" />;
}

export function App(props: AppProps): React.ReactElement {
  const { kind, status, noteTitle, href, identity, board, inlineRect } = props;
  const ready = status !== 'loading';
  const degraded = ready && status !== 'ok';
  const isProfile = kind === 'profile';
  /* 两种摆法共用同一组按钮：能嵌进平台那一行就嵌（按钮是这个页面的一个节点），
     嵌不进去才退回浮层（fixed 坐标贴「关注」的边）。 */
  const inlineFlow = !!props.inlineFlow && !!props.inlineTarget;
  const inlineAnchorStyle = (lift: number): React.CSSProperties | undefined => {
    if (inlineFlow || !inlineRect) return undefined;
    return inlineRect.side === 'left'
      ? { top: inlineRect.top, right: inlineRect.offset + lift }
      : { top: inlineRect.top, left: inlineRect.offset + lift };
  };

  const paths = useMemo(() => listPaths(board), [board]);
  /* 号已经收过：默认就是它现在住的那个方向；没收过才落到「上次用」 */
  const known = useMemo(() => findAccount(board, identity?.userId || ''), [board, identity?.userId]);
  const initialPath = known?.path
    || (board.lastPath && paths.some(p => p.label === board.lastPath!.label) ? board.lastPath : null)
    || paths[0] || DEFAULT_PATH;

  const [open, setOpen] = useState(false);
  const [accountName, setAccountName] = useState(identity?.nickname || '');
  /* 用户把识别结果改掉之后，徽标与来源要改口（原型 paintIdentity 的 corrected 状态） */
  const corrected = !!identity?.nickname && accountName.trim() !== identity.nickname.trim();  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(identity?.nickname || '');
  const [chosen, setChosen] = useState<PathRef>(initialPath);
  const [annotation, setAnnotation] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [starred, setStarred] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [newDirection, setNewDirection] = useState('');
  const [saved, setSaved] = useState(false);
  const [accountSaved, setAccountSaved] = useState(false);
  const [mode, setMode] = useState<'note' | 'account'>(props.mode === 'account' ? 'account' : 'note');
  /* 收笔记走两步；只收账号（主页 / 「收藏这个账号」）还是一张表 */
  const twoStep = !isProfile && mode === 'note';
  const [busy, setBusy] = useState(false);
  /* 两步式（只在收笔记时用）：正在看哪一步 + 第 1 步给这个号写的备注与标签 */
  const [step, setStep] = useState<'account' | 'note'>('account');
  const [accountRemark, setAccountRemark] = useState(known?.account.annotation || '');
  const [accountTags, setAccountTags] = useState<string[]>(known?.account.tags || []);
  const [accountTagDraft, setAccountTagDraft] = useState('');
  const paneRef = useRef<HTMLDivElement | null>(null);
  const goStep = (next: 'account' | 'note'): void => {
    setStep(next);
    if (paneRef.current) paneRef.current.scrollTop = 0;
  };
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  /* 弹窗打开时把焦点收进对话框：键盘 Tab 从第一颗控件开始，Esc 也能从内部冒泡上来 */
  const dialogRef = useRef<HTMLElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (open) dialogRef.current?.focus(); }, [open]);
  /* Esc 的兜底：焦点被 Tab 出对话框（落到小红书页面自己的节点上）时，
     只在 .rn-root 上听 keydown 就听不到了。这里在 document 上再听一遍，
     但只在「这是红笺自己打开的弹窗」时接管，绝不碰平台的 Esc 行为。 */
  useEffect(() => {
    if (!open) return;
    const onDocKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      if (editing) { setEditing(false); setDraftName(accountName); return; }
      event.preventDefault();
      setOpen(false);
      pushBackFocus();
    };
    document.addEventListener('keydown', onDocKey);
    return () => document.removeEventListener('keydown', onDocKey);
  }, [open, editing, accountName]);

  // 换页面时重置一次：pageKey 变化由外层 key 触发整棵重挂载，这里只同步账号名
  useEffect(() => {
    setAccountName(identity?.nickname || '');
    setDraftName(identity?.nickname || '');
  }, [identity?.nickname]);

  const tabTitle = useMemo(
    () => makeTabTitle(accountName || '未命名账号', noteTitle),
    [accountName, noteTitle]
  );

  const canSave = ready && !busy && !saved && accountName.trim().length > 0 && chosen.label.length > 0;

  const addPath = (): void => {
    const d = newDomain.trim();
    const r = newDirection.trim();
    if (!d || !r) return;
    const next: PathRef = { domainId: `domain-${d}`, directionId: `direction-${d}/${r}`, label: `${d} / ${r}` };
    setChosen(next);
    setNewDomain('');
    setNewDirection('');
  };

  const accountPayload = (): CapturePayload => ({
    kind: 'account',
    noteId: null,
    noteTitle,
    href,
    accountId: identity?.userId || `manual-${accountName.trim()}`,
    accountName: accountName.trim(),
    avatar: identity?.avatar || '',
    path: chosen,
    annotation: accountRemark.trim(),
    tags: accountTags
  });

  /* 第 1 步有没有要落库的东西：备注 / 标签改过，或者这个号还没收过、或换了方向。
     什么都没动就不多写一次 —— 收笔记时 worker 本来就会把号挂上。 */
  const accountDirty = (): boolean =>
    accountRemark.trim() !== (known?.account.annotation || '') ||
    !sameTags(accountTags, known?.account.tags || []);

  /* 「只收这个号」：第 1 步单独落库，这条笔记不动，标签页标题也不改 */
  const saveAccountOnly = async (): Promise<void> => {
    if (!ready || busy || !accountName.trim()) return;
    setBusy(true);
    setError('');
    try {
      const ack = await props.onCapture(accountPayload());
      if (!ack.ok) { setError(ack.reason || '这次没存上，可以再试一次'); return; }
      setAccountSaved(true);
      setOpen(false);
      setToast(`只收了「${accountName.trim()}」：已进 ${chosen.label}，这条笔记没动`);
      props.onCaptured?.();
    } catch {
      setError('这次没存上，可以再试一次');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (): Promise<void> => {
    if (!canSave) return;
    setBusy(true);
    setError('');
    /* 两步式收笔记：先把第 1 步（号的备注 / 标签）落库，再收笔记；
       在第 1 步直接点「归纳收藏」= 号和笔记一起收。 */
    if (twoStep && accountDirty()) {
      try {
        const first = await props.onCapture(accountPayload());
        if (!first.ok) { setError(first.reason || '这次没存上，可以再试一次'); setBusy(false); return; }
      } catch {
        setError('这次没存上，可以再试一次');
        setBusy(false);
        return;
      }
    }
    /* 只收账号（笔记页作者行第三个入口「收藏这个账号」/ 主页入口）：
       不写笔记、不改标签页标题 —— 连当前这条笔记的封面正文一起带过去就是认错对象了 */
    const accountOnly = isProfile || props.mode === 'account';
    const payload: CapturePayload = {
      kind: accountOnly ? 'account' : 'note',
      noteId: accountOnly ? null : props.pageKey,
      noteTitle,
      href,
      accountId: identity?.userId || `manual-${accountName.trim()}`,
      accountName: accountName.trim(),
      avatar: identity?.avatar || '',
      path: chosen,
      annotation: annotation.trim(),
      tags,
      starred: starred && !accountOnly,
      cover: accountOnly ? undefined : (props.media?.cover || undefined),
      body: accountOnly ? undefined : (props.media?.body || undefined),
      postedAt: accountOnly ? undefined : (props.media?.postedAt || undefined),
      profile: isProfile ? props.profileInfo : undefined
    };
    try {
      const ack = await props.onCapture(payload);
      if (!ack.ok) {
        setError(ack.reason || '这次没存上，可以再试一次');
        return;
      }
      if (accountOnly) setAccountSaved(true); else setSaved(true);
      setOpen(false);
      setToast(ack.tabTitle ? `标签页标题已改写成「${ack.tabTitle}」` : (accountOnly ? `账号「${accountName.trim()}」已收进红笺` : '已收进红笺'));
      /* 主页网格上的角标要立刻变成实色对勾，而不是等下一页刷新 */
      props.onCaptured?.();
    } catch {
      setError('这次没存上，可以再试一次');
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    if (editing) { setEditing(false); setDraftName(accountName); return; }
    if (open) setOpen(false);
  };

  if (kind === 'unknown') return <span className="rn-hidden" />;

  /* 面板关掉/收完之后把焦点还给触发它的那颗入口（原型 close() 同一条规矩）：
     Tab 不至于掉回页面起点。入口还没渲染出来就什么也不做。 */
  const pushBackFocus = (): void => {
    const node = rootRef.current?.querySelector<HTMLElement>('[data-inline-anchor="note"], [data-inline-anchor="profile"], .rn-fab:not([hidden])');
    node?.focus?.({ preventScroll: true } as FocusOptions);
  };
  const addAccountTag = (): void => {
    const t = accountTagDraft.trim();
    if (t && !accountTags.includes(t)) setAccountTags([...accountTags, t]);
    setAccountTagDraft('');
  };
  const addNoteTag = (): void => {
    const t = tagDraft.trim();
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setTagDraft('');
  };
  const notePath = `${chosen.label} / ${accountName.trim() || '这个号'}`;
  const directionName = chosen.label.split(' / ').pop() || chosen.label;

  /* 行内入口：原型里它本来就是作者行的一个兄弟节点。现在两种摆法共用这一份 JSX ——
     嵌进平台行时（inlineFlow）作为行内药丸排版，跟着页面滚动、跟着作者行一起换行；
     嵌不进去才退回浮层，按「离锚点最近那条边」定位。 */
  const mainEntry = ready ? (
    <button
      className={`rn-inline${inlineFlow ? ' rn-inline--flow' : ''}${saved ? ' rn-inline--done' : ''}`}
      type="button"
      data-inline-anchor={isProfile ? 'profile' : 'note'}
      aria-label={saved ? '已收进红笺' : isProfile ? '把这个账号收进红笺' : '把这条笔记收进红笺'}
      onClick={() => { if (saved) { setToast(isProfile ? '这个账号已经在红笺里了' : '这条已经在红笺里了'); return; } setMode('note'); setStep(accountSaved ? 'note' : 'account'); setOpen(true); }}
    >
      {saved ? '已收进红笺' : '收进红笺'}
    </button>
  ) : null;

  /* 原型注入页作者行第三个入口：笔记页上也能「收藏这个账号」（data-account-save）。
     它和「收进红笺」并排、同款描边药丸，但开的是「只收账号」的面板：不写这条笔记、
     不改标签页标题。主页上本来整块就是账号，不重复给这一颗。 */
  const accountEntry = ready && !isProfile && !!identity?.nickname ? (
    <button
      className={`rn-inline rn-inline--account${inlineFlow ? ' rn-inline--flow' : ''}${accountSaved ? ' rn-inline--done' : ''}`}
      type="button"
      data-inline-anchor="account"
      aria-label={accountSaved ? '这个账号已收进红笺' : `把「${identity.nickname}」这个账号收进红笺`}
      onClick={() => {
        if (accountSaved) { setToast('这个账号已经在红笺里了'); return; }
        setMode('account');
        setOpen(true);
      }}
    >
      {accountSaved ? '已收藏账号' : '收藏这个账号'}
    </button>
  ) : null;

  /* 顺序固定为「收藏这个账号 · 收进红笺」再挨着平台「关注」：主入口永远紧贴平台动作，
     次入口排在它外侧 —— 嵌入与浮层两种摆法顺序一致，换摆法时用户不会看花眼。 */
  const inlineEntries = (
    <>
      {accountEntry}
      {mainEntry}
    </>
  );

  /* 同一屏不出现两个同义入口（原型 inject.css 的 .fab:not(.is-shown)）：
     作者行入口在视口里（嵌入或浮层）时右下角不再挂第二颗浮标；
     入口随作者行滚出视口、或这一页压根没有作者行，才由浮标顶上。 */
  const showFab = !ready || !(inlineFlow || inlineRect);

  return (
    <div className="rn-root" onKeyDown={onKeyDown}>
      {/* 嵌入态：按钮渲染进平台那一行里的 Shadow 槽位，位置由那一行决定 */}
      {inlineFlow && props.inlineTarget && ReactDOM.createPortal(
        <span className="rn-inline-slot">{inlineEntries}</span>, props.inlineTarget)}
      {/* 浮层兜底：那一行放不下 / 压根没有平台按钮时，按坐标贴在「关注」旁边 */}
      {/* 浮层兜底：两颗按钮放进同一行定位，间距由排版给，不再按猜的按钮宽度（112px）各自定位 ——
          「已收进红笺」比「收进红笺」宽，猜宽度会让两颗药丸贴在一起 */}
      {!inlineFlow && inlineRect && (
        <span className={`rn-inline-float rn-inline-float--${inlineRect.side}`} style={inlineAnchorStyle(0)}>
          {inlineEntries}
        </span>
      )}

      <button
        className={`rn-fab${saved ? ' rn-fab--done' : ''}${showFab ? '' : ' is-off'}`}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        hidden={!showFab}
        aria-label={!ready ? '正在认这条笔记' : saved ? '已收进红笺' : '收藏到红笺'}
        disabled={!ready}
        onClick={() => {
          if (saved) { setToast('这条已经在红笺里了'); return; }
          if (!open) { setMode('note'); setStep(accountSaved ? 'note' : 'account'); }
          setOpen(v => !v);
        }}
      >
        <span className="rn-fab__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M6.5 3.5h11a.9.9 0 0 1 .9.9V21l-6.4-4.5L5.6 21V4.4a.9.9 0 0 1 .9-.9z"
              fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            {saved && <path d="M9.2 12.4l2.2 2.2 3.6-4.4" fill="none" stroke="currentColor"
              strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
          </svg>
        </span>
        <span className="rn-fab__label">
          {!ready ? '正在认这条笔记…' : saved ? '已收进红笺' : '收藏到红笺'}
        </span>
      </button>

      {open && (
        <div className="rn-capture-layer">
          <div className="rn-capture__scrim" aria-hidden="true" onMouseDown={() => setOpen(false)} />
          <section
            className={`rn-capture${twoStep ? ' rn-capture--steps' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label={mode === 'account' ? '收藏这个账号' : '收进红笺'}
            ref={dialogRef}
            tabIndex={-1}
          >
          <div className="rn-capture__head">
            {twoStep ? null : props.media?.cover
              ? <img className="rn-capture__thumb rn-capture__thumb--img" src={props.media.cover} alt="" />
              : <span className="rn-capture__thumb" aria-hidden="true">笺</span>}
            <div className="rn-capture__headline">
              <p className="rn-capture__title">{mode === 'account' ? (accountName || '这个账号') : noteTitle}</p>
              <p className="rn-capture__meta">
                {mode === 'account'
                  ? '只收这个账号本身 · 不写这条笔记，也不改标签页标题'
                  : isProfile ? '当前打开的账号主页 · 只认主页本身' : '当前详情栏的这条笔记 · 推荐流不算'}
              </p>
            </div>
            <button className="rn-capture__close" type="button" aria-label="关闭" onClick={() => setOpen(false)}>×</button>
          </div>

          {twoStep ? (
          <div className="rn-steps">
            <nav className="rn-steps__nav" aria-label="收藏分两步">
              <button className={`rn-steps__item${step === 'account' ? ' is-current' : ''}${step === 'note' || accountSaved ? ' is-done' : ''}`}
                type="button" data-step-go="account" aria-current={step === 'account' ? 'step' : undefined}
                onClick={() => goStep('account')}>
                <span className="rn-steps__num" aria-hidden="true">1</span>
                <span className="rn-steps__body">
                  <span className="rn-steps__name">这个号</span>
                  <span className="rn-steps__state">{accountSaved ? `已收进 ${directionName}` : step === 'note' ? `已认好 · ${directionName}` : '待确认'}</span>
                </span>
              </button>
              <button className={`rn-steps__item${step === 'note' ? ' is-current' : ''}`}
                type="button" data-step-go="note" aria-current={step === 'note' ? 'step' : undefined}
                disabled={!ready || !accountName.trim()}
                onClick={() => goStep('note')}>
                <span className="rn-steps__num" aria-hidden="true">2</span>
                <span className="rn-steps__body">
                  <span className="rn-steps__name">这条笔记</span>
                  <span className="rn-steps__state">{step === 'note' ? '正在填' : '随后'}</span>
                </span>
              </button>
              <p className="rn-steps__summary" aria-live="polite">会把这个号收进 {chosen.label}，这条笔记归到它下面</p>
            </nav>

            <div className="rn-steps__pane" ref={paneRef}>
              {/* ---------- 第 1 步 · 这个号 ---------- */}
              <section className="rn-step" data-step="account" hidden={step !== 'account'}>
                <div className="rn-step__head">
                  <h2 className="rn-step__title">先认这个号，把它收进领域</h2>
                  <p className="rn-step__hint">账号是树的第三层。备注和标签都能留空，不填也算收好。</p>
                </div>
                <div className="rn-step__body">
                  <div className="rn-step__main">
                      {!ready && (
                        <div className="rn-section" aria-live="polite">
                          <p className="rn-section__label">正在读这条页面的作者</p>
                          <div className="rn-skeleton">
                            <span className="rn-skeleton__line" /><span className="rn-skeleton__line" /><span className="rn-skeleton__line" />
                          </div>
                        </div>
                      )}

                      {degraded && (
                        <div className="rn-section">
                          <p className="rn-notice" role="status">
                            {identity?.nickname
                              ? '这条页面的作者没完全对上，先确认一下再收。'
                              : '没认出这条笔记的作者，填个账号名就能继续。'}
                          </p>
                          <div className="rn-detail__row">
                            <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={props.onRetry}>重新认一次</button>
                          </div>
                        </div>
                      )}

                      {ready && (
                        <div className="rn-section">
                          <div className="rn-section__head">
                            <h2 className="rn-section__label">识别到的账号</h2>
                            <span className="rn-section__hint">默认采用 · 可更正</span>
                          </div>
                          {/* 改过名要看得出来「这次改的是哪个、原来认成谁」（原型 corrected 状态） */}
                          <div className="rn-identity__row" data-identity-state={corrected ? 'corrected' : 'default'}>
                            <Avatar src={identity?.avatar || ''} name={accountName} />
                            <span className="rn-identity__name">{accountName || '还没认出来'}</span>
                            <span className="rn-identity__badge">{corrected ? '你改过' : status === 'ok' ? '按当前页面' : '待确认'}</span>
                          </div>
                          <div className="rn-identity__actions">
                            <p className="rn-identity__hint">
                              {corrected ? `原识别为 ${identity?.nickname || '（没认出来）'}` : '不改就收藏；改了，标题也跟着改。'}
                            </p>
                            <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={() => setEditing(true)}>
                              不是这个账号？
                            </button>
                          </div>
                          {editing && (
                            <div className="rn-identity__form">
                              <label className="rn-section__hint" htmlFor="rn-identity-input">改成哪个账号</label>
                              <div className="rn-identity__fields">
                                <input
                                  id="rn-identity-input"
                                  className="rn-input"
                                  value={draftName}
                                  autoComplete="off"
                                  onChange={e => setDraftName(e.target.value)}
                                />
                                <button
                                  className="rn-btn rn-btn--tiny"
                                  type="button"
                                  onClick={() => { if (draftName.trim()) { setAccountName(draftName.trim()); setEditing(false); } }}
                                >用这个</button>
                                <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={() => { setEditing(false); setDraftName(accountName); }}>取消</button>
                              </div>
                              <span className="rn-section__hint">只改这次收藏的归属，不动小红书页面上的任何东西。</span>
                            </div>
                          )}
                        </div>
                      )}

                    {ready && (
                      <div className="rn-section">
                        <div className="rn-section__head">
                          <h2 className="rn-section__label">这个号挂在哪个方向</h2>
                          <span className="rn-section__hint">{known ? '已收过，默认它现在的方向' : '选一个方向'}</span>
                        </div>
                        <p className="rn-pick__chosen" aria-live="polite">{chosen.label}</p>
                        <div className="rn-pick__list rn-pick__list--short" role="radiogroup" aria-label="这个号挂在哪个方向">
                          {paths.map(p => (
                            <label key={p.label} className={`rn-pick__row${chosen.label === p.label ? ' is-active' : ''}`}>
                              <input type="radio" name="rn-path" checked={chosen.label === p.label} onChange={() => setChosen(p)} />
                              <span>{p.label}</span>
                              {known?.path.label === p.label
                                ? <em className="rn-pick__tag">现在在这</em>
                                : board.lastPath?.label === p.label ? <em className="rn-pick__tag">上次用</em> : null}
                            </label>
                          ))}
                          {paths.every(p => p.label !== chosen.label) && (
                            <label className="rn-pick__row is-active">
                              <input type="radio" name="rn-path" checked readOnly />
                              <span>{chosen.label}</span><em className="rn-pick__tag">{paths.length ? '新建' : '第一次'}</em>
                            </label>
                          )}
                        </div>
                        <div className="rn-newpath">
                          <input className="rn-input" placeholder="新领域" value={newDomain} onChange={e => setNewDomain(e.target.value)} />
                          <input className="rn-input" placeholder="新方向" value={newDirection} onChange={e => setNewDirection(e.target.value)} />
                          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={addPath}>新建</button>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="rn-step__side">
                    {ready && (
                      <>
                        <div className="rn-field">
                          <label className="rn-section__label" htmlFor="rn-account-remark">给这个号写一句备注 <span className="rn-section__hint">可留空</span></label>
                          <textarea id="rn-account-remark" className="rn-input rn-textarea" rows={3}
                            placeholder="比如：周一上新，配色大胆，值得长期跟"
                            value={accountRemark} onChange={e => setAccountRemark(e.target.value)} />
                        </div>
                        <div className="rn-field">
                          <span className="rn-section__label">账号标签</span>
                          <div className="rn-chips">
                            {accountTags.map(t => (
                              <button key={t} className="rn-chip is-on" type="button" onClick={() => setAccountTags(accountTags.filter(x => x !== t))}>{t} ×</button>
                            ))}
                            <input className="rn-input rn-chips__input" placeholder="加账号标签" aria-label="加账号标签"
                              value={accountTagDraft}
                              onChange={e => setAccountTagDraft(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter' && accountTagDraft.trim()) { e.preventDefault(); addAccountTag(); } }} />
                          </div>
                          <p className="rn-section__hint">标签挂在这个号上，它以后的每条笔记都带着。</p>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </section>

              {/* ---------- 第 2 步 · 这条笔记（归属锁在这个号下面） ---------- */}
              <section className="rn-step" data-step="note" hidden={step !== 'note'}>
                <div className="rn-step__head">
                  <h2 className="rn-step__title">再把这条笔记归纳进去</h2>
                  <p className="rn-step__hint">笔记跟着它的作者走，只归到第 1 步认的这个号下面。</p>
                </div>
                <div className="rn-step__body">
                  <article className="rn-notedetail" aria-label="这一页的笔记，只读">
                    <div className="rn-notedetail__top">
                      {props.media?.cover
                        ? <img className="rn-notedetail__cover" src={props.media.cover} alt="" />
                        : <span className="rn-notedetail__cover rn-notedetail__cover--empty" aria-hidden="true">笺</span>}
                      <div className="rn-notedetail__lead">
                        <p className="rn-notedetail__title">{noteTitle}</p>
                        <p className="rn-notedetail__byline">
                          <Avatar src={identity?.avatar || ''} name={accountName} />
                          <span>{accountName || '还没认出来'}</span>
                        </p>
                        {props.media?.postedAt && <p className="rn-notedetail__date">{props.media.postedAt}</p>}
                      </div>
                    </div>
                    <p className="rn-notedetail__label">正文</p>
                    <p className="rn-notedetail__text" data-note-body>
                      {props.media?.body || '这一页没读到正文，只记标题和封面。'}
                    </p>
                    <p className="rn-section__hint">封面、标题、正文都是这一页上的原文，整段跟着收进红笺；红笺不改写，推荐流里的数字一律不算。</p>
                  </article>

                  <div className="rn-step__side">
                    <div className="rn-field">
                      <label className="rn-section__label" htmlFor="rn-note-annotation">我的批注 <span className="rn-section__hint">可留空</span></label>
                      <textarea id="rn-note-annotation" className="rn-input rn-textarea" rows={4}
                        placeholder="可以留空，之后在红笺里补"
                        value={annotation} onChange={e => setAnnotation(e.target.value)} />
                    </div>
                    <div className="rn-field">
                      <span className="rn-section__label">标识</span>
                      <div className="rn-chips">
                        <button className={`rn-chip${starred ? ' is-on' : ''}`} type="button" aria-pressed={starred}
                          onClick={() => setStarred(v => !v)}>{starred ? '★ 星标' : '☆ 星标'}</button>
                      </div>
                      <p className="rn-section__hint">星标是「以后一定要回来」的记号，侧边栏会把它顶在最上面。</p>
                    </div>
                    <div className="rn-field">
                      <span className="rn-section__label">标签</span>
                      <div className="rn-chips">
                        {tags.map(t => (
                          <button key={t} className="rn-chip is-on" type="button" onClick={() => setTags(tags.filter(x => x !== t))}>{t} ×</button>
                        ))}
                        <input className="rn-input rn-chips__input" placeholder="加标签" aria-label="加标签"
                          value={tagDraft}
                          onChange={e => setTagDraft(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter' && tagDraft.trim()) { e.preventDefault(); addNoteTag(); } }} />
                      </div>
                    </div>
                    <div className="rn-signature">
                      <p className="rn-signature__label">收藏后这个标签页显示</p>
                      <p className="rn-signature__title" data-title-preview>{tabTitle}</p>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
          ) : (
            <div className="rn-capture__body">
              <div className="rn-capture__col">
                {!ready && (
                  <div className="rn-section" aria-live="polite">
                    <p className="rn-section__label">正在读这条页面的作者</p>
                    <div className="rn-skeleton">
                      <span className="rn-skeleton__line" /><span className="rn-skeleton__line" /><span className="rn-skeleton__line" />
                    </div>
                  </div>
                )}

                {degraded && (
                  <div className="rn-section">
                    <p className="rn-notice" role="status">
                      {identity?.nickname
                        ? '这条页面的作者没完全对上，先确认一下再收。'
                        : '没认出这条笔记的作者，填个账号名就能继续。'}
                    </p>
                    <div className="rn-detail__row">
                      <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={props.onRetry}>重新认一次</button>
                    </div>
                  </div>
                )}

                {ready && (
                  <div className="rn-section">
                    <div className="rn-section__head">
                      <h2 className="rn-section__label">识别到的账号</h2>
                      <span className="rn-section__hint">默认采用 · 可更正</span>
                    </div>
                    <div className="rn-identity__row">
                      <Avatar src={identity?.avatar || ''} name={accountName} />
                      <span className="rn-identity__name">{accountName || '还没认出来'}</span>
                      <span className="rn-identity__badge">{status === 'ok' ? '按当前页面' : '待确认'}</span>
                    </div>
                    <div className="rn-identity__actions">
                      <p className="rn-identity__hint">不改就收藏；改了，标题也跟着改。</p>
                      <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={() => setEditing(true)}>
                        不是这个账号？
                      </button>
                    </div>
                    {editing && (
                      <div className="rn-identity__form">
                        <label className="rn-section__hint" htmlFor="rn-identity-input">改成哪个账号</label>
                        <div className="rn-identity__fields">
                          <input
                            id="rn-identity-input"
                            className="rn-input"
                            value={draftName}
                            autoComplete="off"
                            onChange={e => setDraftName(e.target.value)}
                          />
                          <button
                            className="rn-btn rn-btn--tiny"
                            type="button"
                            onClick={() => { if (draftName.trim()) { setAccountName(draftName.trim()); setEditing(false); } }}
                          >用这个</button>
                          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={() => { setEditing(false); setDraftName(accountName); }}>取消</button>
                        </div>
                        <span className="rn-section__hint">只改这次收藏的归属，不动小红书页面上的任何东西。</span>
                      </div>
                    )}
                  </div>
                )}

                {ready && mode !== 'account' && (
                  <div className="rn-section">
                    <div className="rn-section__head"><h2 className="rn-section__label">收藏后的标签页标题</h2></div>
                    <div className="rn-signature">
                      <p className="rn-signature__label">这个标签页会显示</p>
                      <p className="rn-signature__title" data-title-preview>{tabTitle}</p>
                    </div>
                  </div>
                )}

                {ready && (
                  <div className="rn-section">
                    <div className="rn-section__head">
                      <h2 className="rn-section__label">{isProfile || mode === 'account' ? '给这个账号写的备注' : '我的批注'}</h2>
                      <span className="rn-section__hint">可留空</span>
                    </div>
                    <textarea className="rn-input rn-textarea" rows={2} placeholder={isProfile || mode === 'account' ? '比如：周一上新，配色大胆，值得长期跟' : '可以留空，之后在红笺里补'}
                      value={annotation} onChange={e => setAnnotation(e.target.value)} />
                    <div className="rn-chips" style={{ marginTop: 8 }}>
                      {tags.map(t => (
                        <button key={t} className="rn-chip is-on" type="button" onClick={() => setTags(tags.filter(x => x !== t))}>{t} ×</button>
                      ))}
                      <input className="rn-input" style={{ width: 120, minHeight: 32 }} placeholder={isProfile || mode === 'account' ? '加账号标签' : '加标签'}
                        value={tagDraft}
                        onChange={e => setTagDraft(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && tagDraft.trim()) {
                            e.preventDefault();
                            if (!tags.includes(tagDraft.trim())) setTags([...tags, tagDraft.trim()]);
                            setTagDraft('');
                          }
                        }} />
                    </div>
                  </div>
                )}

                {ready && !isProfile && mode !== 'account' && (
                  <div className="rn-section">
                    <div className="rn-section__head">
                      <h2 className="rn-section__label">标识</h2>
                      <span className="rn-section__hint">可留空</span>
                    </div>
                    <div className="rn-chips">
                      <button
                        className={`rn-chip${starred ? ' is-on' : ''}`}
                        type="button"
                        aria-pressed={starred}
                        onClick={() => setStarred(v => !v)}
                      >{starred ? '★ 星标' : '☆ 星标'}</button>
                    </div>
                    <p className="rn-section__hint" style={{ margin: 0 }}>星标是「以后一定要回来」的记号，侧边栏会把它顶在最上面。</p>
                  </div>
                )}

                </div>
              <div className="rn-capture__col">
                {ready && (
                  <div className="rn-section">
                    <div className="rn-section__head">
                      <h2 className="rn-section__label">归到哪里</h2>
                      <span className="rn-section__hint">选一条完整路径</span>
                    </div>
                    <p className="rn-pick__chosen" aria-live="polite">{chosen.label}</p>
                    <p className="rn-pick__note">共 {paths.length || 1} 个位置 · 上次用过的排在最上面</p>
                    <div className="rn-pick__list" role="radiogroup" aria-label="归到哪里">
                      {board.lastPath && paths.some(p => p.label === board.lastPath!.label) && (
                        <label className={`rn-pick__row${chosen.label === board.lastPath.label ? ' is-active' : ''}`}>
                          <input type="radio" name="rn-path" checked={chosen.label === board.lastPath.label}
                            onChange={() => setChosen(board.lastPath!)} />
                          <span>{board.lastPath.label}</span><em className="rn-pick__tag">上次用</em>
                        </label>
                      )}
                      {paths.map(p => (
                        <label key={p.label} className={`rn-pick__row${chosen.label === p.label ? ' is-active' : ''}`}>
                          <input type="radio" name="rn-path" checked={chosen.label === p.label} onChange={() => setChosen(p)} />
                          <span>{p.label}</span>
                        </label>
                      ))}
                      {paths.length === 0 && (
                        <label className="rn-pick__row is-active">
                          <input type="radio" name="rn-path" checked readOnly />
                          <span>{DEFAULT_PATH.label}</span><em className="rn-pick__tag">第一次</em>
                        </label>
                      )}
                    </div>
                    <div className="rn-newpath">
                      <input className="rn-input" placeholder="新领域" value={newDomain} onChange={e => setNewDomain(e.target.value)} />
                      <input className="rn-input" placeholder="新方向" value={newDirection} onChange={e => setNewDirection(e.target.value)} />
                      <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={addPath}>新建</button>
                    </div>
                  </div>
                )}

                </div>
            </div>
          )}
          {error && <div className="rn-capture__alert"><p className="rn-notice" role="alert">{error}</p></div>}
          {twoStep ? (
            /* 每一步只有一个实心主按钮，固定在右下；次要在左（DESIGN-SYSTEM §2）
               第 1 步  [只收这个号]                         [下一步 ›]
               第 2 步  [‹ 上一步]  归到 方向 / 这个号        [收进红笺] */
            <div className="rn-capture__foot rn-capture__foot--steps">
              {step === 'account' ? (
                <>
                  <button className="rn-btn rn-btn--quiet" type="button" data-account-only
                    title="第 2 步就不填了，只把这个号收进方向"
                    disabled={busy || accountSaved || !accountName.trim()}
                    onClick={() => { void saveAccountOnly(); }}>
                    {accountSaved ? '这个号已收好' : '只收这个号'}
                  </button>
                  <span className="rn-spacer" />
                  <button className="rn-btn" type="button" data-step-next
                    title={!ready ? '认出作者之后才能继续' : !accountName.trim() ? '先填上账号名' : ''}
                    disabled={!ready || !accountName.trim()} onClick={() => goStep('note')}>下一步 ›</button>
                </>
              ) : (
                <>
                  <button className="rn-btn rn-btn--text" type="button" data-step-prev
                    onClick={() => goStep('account')}>‹ 上一步</button>
                  <span className="rn-capture__dest" data-capture-dest title="笔记只能归在这个号下面；要换方向或换号，点「上一步」">归到 <b data-note-path>{notePath}</b></span>
                  <span className="rn-spacer" />
                  <button className="rn-btn" type="button" data-capture-confirm disabled={!canSave} onClick={submit}>
                    {busy ? '正在收…' : '收进红笺'}
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="rn-capture__foot">
              <button className="rn-btn rn-btn--quiet" type="button" onClick={() => setOpen(false)}>取消</button>
              <button className="rn-btn" type="button" disabled={!canSave} onClick={submit}>
                {busy ? '正在收…' : mode === 'account' ? '收藏账号' : '收藏'}
              </button>
            </div>
          )}
          </section>
        </div>
      )}

      {toast && (
        <div className="rn-toast" role="status">
          <span className="rn-toast__dot" aria-hidden="true" />
          <span>{toast}</span>
          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={props.onOpenManager}>去整理</button>
          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={() => setToast('')}>知道了</button>
        </div>
      )}

      {(props.gridChips || []).map(chip => (
        <button
          key={chip.id}
          className={`rn-gridchip${chip.saved ? ' is-on' : ''}`}
          type="button"
          style={{ top: chip.top, left: chip.left }}
          aria-label={chip.saved ? `「${chip.title}」已收进红笺` : `收进红笺：${chip.title}`}
          onClick={() => { if (chip.saved) { setToast('这条已经在红笺里了'); return; } props.onGridChip(chip); }}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M4.5 2.5h7a.8.8 0 0 1 .8.8V14l-4.3-3-4.3 3V3.3a.8.8 0 0 1 .8-.8z"
              fill={chip.saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
            {chip.saved && <path d="M6 7.6l1.6 1.6 2.6-3" fill="none" stroke="var(--rn-paper)"
              strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />}
          </svg>
        </button>
      ))}
      {/* 右键「记个笔记」/ 主页网格角标的气泡挂在这里 —— 2026-11-30 前它只在「未知页面」
          分支渲染，笔记页和主页上这两个入口等于死控件（点了什么都不出）。 */}
      {props.notebook && (
        <NotebookPop
          req={props.notebook}
          board={board}
          onSubmit={props.onNotebookSubmit}
          onClose={props.onNotebookClose}
        />
      )}
    </div>
  );
}

/* 「第 N 条记到 …」的回执计数：模块级，跨气泡开关累计（原型 nbState.count） */
let notebookCount = 0;

/* ============ 记个笔记气泡（右键 / 主页网格角标共用） ============
 * 任何小红书页面都能记：划选的原文并进批注（引文：前缀），账号未知记成
 * 「随手记」，之后在管理页改名/换位置归位。零请求，落库走同一条 CAPTURE。 */
export function NotebookPop(props: {
  req: NotebookRequest;
  board: Board;
  onSubmit: (payload: CapturePayload) => Promise<{ ok: boolean; tabTitle: string; reason?: string }>;
  onClose: () => void;
}): React.ReactElement {
  const { req, board } = props;
  const paths = useMemo(() => listPaths(board), [board]);
  const initialPath = board.lastPath && paths.some(p => p.label === board.lastPath!.label)
    ? board.lastPath : (paths[0] || DEFAULT_PATH);
  /* 网格角标来的气泡：落点恒为「主页主人所在方向 / 主页主人」，不给选（原型 cardPath） */
  const popsPaths = req.viaCard ? [] : paths;
  const [chosen, setChosen] = useState<PathRef>(
    req.viaCard ? (req.cardPath || initialPath) : initialPath
  );
  const [accountName, setAccountName] = useState(req.author || '随手记');
  const [quote, setQuote] = useState(req.quote);
  const [note, setNote] = useState('');
  const [tags, setTags] = useState<string[]>(req.quote ? ['引文'] : []);
  const [starred, setStarred] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [ack, setAck] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /* 弹窗一出来就把焦点收进来：不然 Esc 的 keydown 落在页面上，冒不到这棵 Shadow 树 */
  const boxRef = useRef<HTMLElement | null>(null);
  useEffect(() => { boxRef.current?.focus(); }, []);

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError('');
    /* 引文与批注分开上报：落库后还认得哪段是原文引用、哪段是我写的（原型两个字段） */
    const annotation = note.trim();
    const quoteText = quote.trim();
    const payload: CapturePayload = {
      kind: 'note',
      noteId: req.noteId,
      noteTitle: req.title || '随手一条',
      href: req.href,
      accountId: req.accountId,
      accountName: accountName.trim() || '随手记',
      avatar: '',
      path: chosen,
      annotation,
      tags,
      starred,
      quote: quoteText
    };
    try {
      const back = await props.onSubmit(payload);
      if (!back.ok) {
        setError(back.reason || '这次没记上，可以再试一次');
        setBusy(false);
        return;
      }
      notebookCount += 1;
      setAck(`第 ${notebookCount} 条记到 ${chosen.label}${quoteText ? '，引文已带上' : ''}${starred ? '，已标星' : ''}${annotation ? '，批注已带上' : ''}`);
    } catch {
      setError('这次没记上，可以再试一次');
    }
    setBusy(false);
  };

  return (
    <div
      className="rn-root"
      data-notebook-pop
      onKeyDown={e => { if (e.key === 'Escape') props.onClose(); }}
    >
      <div className="rn-capture-layer">
        <div className="rn-capture__scrim" aria-hidden="true" onMouseDown={() => props.onClose()} />
        <section
          className="rn-capture rn-capture--notebook"
          role="dialog"
          aria-modal="true"
          aria-label="记个笔记"
          ref={boxRef}
          tabIndex={-1}
        >
        <div className="rn-capture__head">
          <span className="rn-capture__thumb" aria-hidden="true">记</span>
          <div className="rn-capture__headline">
            <p className="rn-capture__title">记个笔记</p>
            <p className="rn-capture__meta">{req.title || '当前页面'} · 引文是你亲手划选的可见文本</p>
          </div>
          <button className="rn-capture__close" type="button" aria-label="关闭" onClick={props.onClose}>×</button>
        </div>

        <div className="rn-capture__body">
          {req.quote && (
            <div className="rn-section">
              <div className="rn-section__head">
                <h2 className="rn-section__label">划选的引文</h2>
                <span className="rn-section__hint">可删改</span>
              </div>
              <textarea className="rn-input rn-textarea" rows={2} value={quote}
                aria-label="划选的引文"
                onChange={e => setQuote(e.target.value)} />
            </div>
          )}

          <div className="rn-section">
            <div className="rn-section__head">
              <h2 className="rn-section__label">这是哪位作者的</h2>
              <span className="rn-section__hint">{req.viaCard ? '按主页主人' : '不知道就记成随手记'}</span>
            </div>
            <input className="rn-input" value={accountName} aria-label="账号名"
              readOnly={!!req.viaCard}
              autoComplete="off"
              onChange={e => setAccountName(e.target.value)} />
          </div>

          {req.viaCard ? (
            <div className="rn-section">
              <div className="rn-section__head">
                <h2 className="rn-section__label">归到哪里</h2>
                <span className="rn-section__hint">主页上收的，跟着主页主人走</span>
              </div>
              <p className="rn-pick__chosen" data-card-chosen aria-live="polite">{chosen.label} / {accountName.trim() || '这个号'}</p>
            </div>
          ) : (
            <div className="rn-section">
              <div className="rn-section__head">
                <h2 className="rn-section__label">归到哪里</h2>
                <span className="rn-section__hint">选一条完整路径</span>
              </div>
              <p className="rn-pick__chosen" aria-live="polite">{chosen.label}</p>
              <div className="rn-pick__list" role="radiogroup" aria-label="记到哪里">
                {popsPaths.map(p => (
                  <label key={p.label} className={`rn-pick__row${chosen.label === p.label ? ' is-active' : ''}`}>
                    <input type="radio" name="rn-nb-path" checked={chosen.label === p.label} onChange={() => setChosen(p)} />
                    <span>{p.label}</span>
                  </label>
                ))}
                {popsPaths.length === 0 && (
                  <label className="rn-pick__row is-active">
                    <input type="radio" name="rn-nb-path" checked readOnly />
                    <span>{DEFAULT_PATH.label}</span>
                  </label>
                )}
              </div>
            </div>
          )}

          <div className="rn-section">
            <div className="rn-section__head">
              <h2 className="rn-section__label">写一句笔记</h2>
              <span className="rn-section__hint">可留空</span>
            </div>
            <textarea className="rn-input rn-textarea" rows={2} placeholder="这段为什么值得留……"
              value={note} aria-label="写一句笔记"
              onChange={e => setNote(e.target.value)} />
          </div>

          <div className="rn-section">
            <div className="rn-section__head">
              <h2 className="rn-section__label">标识</h2>
              <span className="rn-section__hint">可留空</span>
            </div>
            <div className="rn-chips">
              <button className={`rn-chip${starred ? ' is-on' : ''}`} type="button" aria-pressed={starred}
                onClick={() => setStarred(v => !v)}>{starred ? '★ 星标' : '☆ 星标'}</button>
            </div>
          </div>

          <div className="rn-section">
            <div className="rn-section__head">
              <h2 className="rn-section__label">标签</h2>
              <span className="rn-section__hint">可留空</span>
            </div>
            <div className="rn-chips">
              {tags.map(t => (
                <button key={t} className="rn-chip is-on" type="button"
                  onClick={() => setTags(tags.filter(x => x !== t))}>{t} ×</button>
              ))}
              <input className="rn-input" style={{ width: 120, minHeight: 32 }} placeholder="加标签"
                value={tagDraft} aria-label="加标签"
                onChange={e => setTagDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && tagDraft.trim()) {
                    e.preventDefault();
                    if (!tags.includes(tagDraft.trim())) setTags([...tags, tagDraft.trim()]);
                    setTagDraft('');
                  }
                }} />
            </div>
          </div>

          {ack && (
            <p className="rn-section__label" role="status" data-notebook-ack>{ack}</p>
          )}
          {error && <p className="rn-notice" role="alert">{error}</p>}
        </div>

        <div className="rn-capture__foot">
          <button className="rn-btn rn-btn--quiet" type="button" onClick={props.onClose}>{ack ? '收下' : '取消'}</button>
          {!ack && (
            <button className="rn-btn" type="button" disabled={busy || !accountName.trim()} onClick={() => { void submit(); }}>
              {busy ? '正在记…' : '记下来'}
            </button>
          )}
        </div>
        </section>
      </div>
    </div>
  );
}
