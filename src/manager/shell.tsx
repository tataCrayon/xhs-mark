/* 红笺 · 管理页外壳（原型 prototype/manager.html 的右键菜单 / 多选条 / 五个对话框）
 *
 * 原型里树的每一行都能右键：重命名 / 移动到… / 加标签 / 复制链接 / 在右侧打开 / 归档 / 删除，
 * 选中多条时浮出多选条（移动到… / 加标签 / 归档 / 删除），删除要在对话框里打名字。
 * 这一层把这些动作接成真的改树，不改数据结构以外的任何东西。
 *
 * 所有动作都走 useManager.apply()：内存和 chrome.storage.local 一起更新，其它窗口被动跟。
 * 不做「撤销快照」那种整棵 innerHTML 回滚 —— 我们的树是 React 渲染的，撤销靠的是
 * 每个动作都是纯函数，重新 apply 一次旧 board 就行；这里不做，避免出现两套真相。
 */
import React, { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { useManager, rowKey, notesUnderKeys } from './store';
import {
  listPaths, renameNode, moveNote, moveAccount, addTagsToNotes, setTagsOfNotes, setArchived,
  removeBranch, removeNote, addDirection, addAccount, derivedId
} from '../shared/board';
import { allTags } from '../shared/views';
import { MSG } from '../shared/messages';
import type { Board } from '../shared/types';

export type TargetKind = 'domain' | 'direction' | 'account' | 'note';

export interface ShellTarget {
  kind: TargetKind;
  id: string;
  name: string;
  /** 账号在哪个方向下（移动账号要用） */
  directionId?: string;
  /** 笔记的原页地址（复制链接 / 打开原页要用） */
  href?: string;
  /** 多选条发起的批量动作：动作作用在这些 key 覆盖的全部笔记上（原型「移动 N 项」） */
  batch?: string[];
}

export type DialogKind = 'rename' | 'move' | 'tag' | 'delete' | 'new' | 'quickadd' | 'settings';

interface ShellState {
  menu: { target: ShellTarget; x: number; y: number } | null;
  dialog: { kind: DialogKind; target: ShellTarget | null } | null;
  toast: string;
  openMenu: (target: ShellTarget, x: number, y: number) => void;
  closeMenu: () => void;
  openDialog: (kind: DialogKind, target?: ShellTarget | null) => void;
  closeDialog: () => void;
  say: (text: string) => void;
}

export const useShell = create<ShellState>((set) => ({
  menu: null,
  dialog: null,
  toast: '',
  openMenu: (target, x, y) => set({ menu: { target, x, y } }),
  closeMenu: () => set({ menu: null }),
  openDialog: (kind, target = null) => set({ menu: null, dialog: { kind, target } }),
  closeDialog: () => set({ dialog: null }),
  say: text => set({ toast: text })
}));

/** 一个目标覆盖到的笔记 id：笔记是它自己，账号 / 方向 / 领域是它下面的全部；
 *  批量目标（多选条发起）是它 key 列表覆盖的全部笔记 */
export function targetNotes(board: Board, target: ShellTarget): string[] {
  if (target.batch) return notesUnderKeys(board, target.batch);
  const key = target.kind === 'note' ? rowKey.note(target.id)
    : target.kind === 'account' ? rowKey.account(target.id)
      : target.kind === 'direction' ? rowKey.direction(target.id) : rowKey.domain(target.id);
  return notesUnderKeys(board, [key]);
}

/** 账号挂在哪个方向下（批量移动账号要用；一个号可能被挂在多个方向） */
export function accountNodesOf(board: Board, accountId: string): { directionId: string; directionName: string }[] {
  const out: { directionId: string; directionName: string }[] = [];
  for (const d of board.domains) {
    for (const r of d.directions) {
      if (r.accounts.some(a => a.id === accountId)) out.push({ directionId: r.id, directionName: r.name });
    }
  }
  return out;
}

/* ---------- 对话框外壳 ---------- */

function Dlg({ title, children, foot }: { title: string; children: React.ReactNode; foot: React.ReactNode }): React.ReactElement {
  const close = useShell(s => s.closeDialog);
  return (
    <div className="rn-modal" role="dialog" aria-modal="true" aria-label={title} data-dlg>
      <div className="rn-modal__panel">
        <div className="rn-modal__head">
          <div className="rn-modal__id"><div><h2 className="rn-modal__title" data-dlg-title>{title}</h2></div></div>
          <button className="rn-modal__close" type="button" aria-label="关闭" data-dlg-close onClick={close}>×</button>
        </div>
        <div className="rn-modal__body">{children}</div>
        <div className="rn-modal__foot">{foot}</div>
      </div>
    </div>
  );
}

function RenameDialog({ target }: { target: ShellTarget }): React.ReactElement {
  const board = useManager(s => s.board);
  const apply = useManager(s => s.apply);
  const close = useShell(s => s.closeDialog);
  const say = useShell(s => s.say);
  const [name, setName] = useState(target.name);
  const commit = (): void => {
    const next = name.trim();
    if (!next) return;
    if (target.kind === 'note') { close(); return; }
    apply(renameNode(board, target.kind, target.id, next));
    say(`已把「${target.name}」改名成「${next}」，它下面的东西都跟着走。`);
    close();
  };
  return (
    <Dlg title={`重命名「${target.name}」`}
      foot={<>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={close}>取消</button>
        <button className="rn-btn rn-btn--tiny" type="button" data-confirm onClick={commit}>改名</button>
      </>}>
      <div className="rn-field">
        <label className="rn-field__label" htmlFor="rn-dlg-rename">新的名字</label>
        <input className="rn-input" id="rn-dlg-rename" data-dlg-input autoFocus value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') close(); }} />
        <span className="rn-section__hint" data-rename-help>改名后，它下面挂的东西都会跟着走，不会断链。</span>
      </div>
    </Dlg>
  );
}

function MoveDialog({ target }: { target: ShellTarget }): React.ReactElement {
  const board = useManager(s => s.board);
  const apply = useManager(s => s.apply);
  const close = useShell(s => s.closeDialog);
  const say = useShell(s => s.say);
  const targets = listPaths(board);
  /* 账号 / 笔记默认停在它自己所在的方向（原型同一条规则）：不改下拉就是原地，不会误挪 */
  const ownLabel = (() => {
    if (!target.directionId) return '';
    for (const d of board.domains) {
      const r = d.directions.find(x => x.id === target.directionId);
      if (r) return `${d.name} / ${r.name}`;
    }
    return '';
  })();
  const [label, setLabel] = useState(
    ownLabel && targets.some(p => p.label === ownLabel) ? ownLabel : (targets[0]?.label || '')
  );
  const commit = (): void => {
    const path = targets.find(p => p.label === label);
    if (!path) { close(); return; }
    if (target.batch) {
      /* 批量移动（原型「移动 N 项」）：选中的账号/笔记全部换到目标方向；
         账号连同它下面的笔记一起搬，笔记直接换 directionId。 */
      let next = board;
      let movedNotes = 0;
      let movedAccounts = 0;
      for (const id of target.batch) {
        const kind = id[0];
        const key = id.slice(2);
        if (kind === 'n') { next = moveNote(next, key, path); movedNotes += 1; }
        else if (kind === 'a') {
          const own = accountNodesOf(next, key)[0];
          if (own && own.directionId !== path.directionId) {
            next = moveAccount(next, key, own.directionId, path);
            movedAccounts += 1;
          }
        } else {
          const ids = notesUnderKeys(next, [id]);
          for (const nid of ids) next = moveNote(next, nid, path);
          movedNotes += ids.length;
        }
      }
      apply(next);
      say(`已把 ${movedAccounts} 个账号、${movedNotes} 篇笔记挪到 ${label}。`);
      close();
      return;
    }
    if (target.kind === 'note') {
      apply(moveNote(board, target.id, path));
      say(`「${target.name}」已经挪到 ${label}。`);
    } else if (target.kind === 'account' && target.directionId) {
      apply(moveAccount(board, target.id, target.directionId, path));
      say(`「${target.name}」连同它的笔记一起挪到 ${label}。`);
    } else if (target.kind === 'account') {
      say('这个账号找不到它在哪个方向下，先刷新一下页面再试。');
    } else {
      const ids = targetNotes(board, target);
      let next = board;
      for (const id of ids) next = moveNote(next, id, path);
      apply(next);
      say(`「${target.name}」下面的 ${ids.length} 篇一起挪到 ${label}。`);
    }
    close();
  };
  return (
    <Dlg title={target.batch ? `移动 ${target.batch.length} 项` : `移动「${target.name}」`}
      foot={<>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={close}>取消</button>
        <button className="rn-btn rn-btn--tiny" type="button" data-confirm onClick={commit}>移动</button>
      </>}>
      <div className="rn-field">
        <label className="rn-field__label" htmlFor="rn-dlg-move">目标方向</label>
        <select className="rn-input" id="rn-dlg-move" data-dlg-input data-move-target value={label} onChange={e => setLabel(e.target.value)}>
          {targets.map(p => <option key={p.label} value={p.label}>{p.label}</option>)}
        </select>
        <span className="rn-section__hint">只能挪到方向下面。账号换个方向，就是把这个号在另一个方向下的收藏一起带过去。</span>
      </div>
    </Dlg>
  );
}

function TagDialog({ target }: { target: ShellTarget }): React.ReactElement {
  const board = useManager(s => s.board);
  const apply = useManager(s => s.apply);
  const close = useShell(s => s.closeDialog);
  const say = useShell(s => s.say);
  const known = useMemo(() => allTags(board), [board]);
  const ids = useMemo(() => targetNotes(board, target), [board, target]);
  /* 单条笔记进对话框时，把它的标签预置成已选（原型同一条规则）；批量时不预置，
     免得「N 篇里有的有有的没有」被当成全部都有 */
  const [picked, setPicked] = useState<string[]>(() =>
    !target.batch && target.kind === 'note' && board.notes[target.id] ? [...board.notes[target.id].tags] : []);
  const [draft, setDraft] = useState('');
  /* 勾选结果就是最终标签集合（原型 manage.js：card.dataset.tags = tags.join(',')）。
     只做并集的话，取消勾选一个旧标签后点「打上标签」它会原样留着 —— 控件看着生效、实际没动。 */
  const commit = (): void => {
    if (ids.length === 0) { close(); return; }
    const tags = [...picked, ...[draft.trim()].filter(Boolean)];
    apply(setTagsOfNotes(board, ids, tags));
    say(tags.length
      ? `已把 ${ids.length} 篇的标签设成：${tags.join('、')}。`
      : `已清掉 ${ids.length} 篇的标签。`);
    close();
  };
  return (
    <Dlg title={target.batch ? `给 ${ids.length} 篇笔记加标签` : `给「${target.name}」加标签`}
      foot={<>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={close}>取消</button>
        <button className="rn-btn rn-btn--tiny" type="button" data-confirm onClick={commit}>打上标签</button>
      </>}>
      <div className="rn-chips" data-tag-choices>
        {known.map(t => (
          <button key={t} type="button" className={`rn-chip${picked.includes(t) ? ' is-on' : ''}`}
            aria-pressed={picked.includes(t)}
            onClick={() => setPicked(picked.includes(t) ? picked.filter(x => x !== t) : [...picked, t])}>#{t}</button>
        ))}
        {known.length === 0 && <span className="rn-section__hint">还没有用过标签，下面直接写一个新的。</span>}
      </div>
      <div className="rn-field">
        <label className="rn-field__label" htmlFor="rn-dlg-tag">新标签</label>
        <input className="rn-input" id="rn-dlg-tag" data-dlg-input placeholder="比如：配绳收尾" value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') close(); }} />
        <span className="rn-section__hint">新标签会存下来，下次直接出现在这里。</span>
      </div>
    </Dlg>
  );
}

function DeleteDialog({ target }: { target: ShellTarget }): React.ReactElement {
  const board = useManager(s => s.board);
  const apply = useManager(s => s.apply);
  const select = useManager(s => s.select);
  const clearMulti = useManager(s => s.clearMulti);
  const close = useShell(s => s.closeDialog);
  const say = useShell(s => s.say);
  const [typed, setTyped] = useState('');
  /* 打字确认（原型 manage.js 同一条规矩）只给「一下会带走很多东西」的动作：
     整个领域、以及「清空全部」。账号 / 方向 / 多条笔记 / 单条笔记都是一步删掉，
     再给一条「改成归档」的稳当出口 —— 误删还有办法，不用每次手打名字。 */
  const needsTyping = !target.batch && target.kind === 'domain';
  const expect = needsTyping ? target.name : '';
  /* 笔记目标也走 targetNotes：单条笔记就是它自己 —— 「改成归档」需要知道能归档哪一条 */
  const notes = targetNotes(board, target);
  const copy = target.batch
    ? `选中的 ${target.batch.length} 个节点下面共 ${notes.length} 篇笔记，批注和标签会一起删掉，这台浏览器里找不回来了。`
    : target.kind === 'note'
      ? '这条笔记的批注和标签会一起删掉，这台浏览器里找不回来了。'
      : `它下面的 ${notes.length} 篇笔记、批注和标签会一起删掉，这台浏览器里找不回来了。`;
  const commit = (): void => {
    if (needsTyping && typed.trim() !== expect) return;
    if (target.batch) {
      let next = board;
      for (const id of notes) next = removeNote(next, id);
      /* 批量删的是节点：只摘笔记会在树上留下一排 0 篇的空账号（原型 removeTargets 连分支一起删） */
      for (const key of target.batch) {
        const kind = key[0];
        const id = key.slice(2);
        if (kind === 'd' || kind === 'r' || kind === 'a') {
          next = removeBranch(next, kind === 'd' ? 'domain' : kind === 'r' ? 'direction' : 'account', id).board;
        }
      }
      apply(next);
      clearMulti();
      say(`已删除选中的 ${target.batch.length} 项，连同 ${notes.length} 篇笔记。`);
    } else if (target.kind === 'note') {
      apply(removeNote(board, target.id));
      say(`已删除「${target.name}」。`);
    } else {
      const { board: next, removedNotes } = removeBranch(board, target.kind, target.id);
      apply(next);
      select(null);
      say(`已删除「${target.name}」，连同 ${removedNotes.length} 篇笔记。`);
    }
    close();
  };
  /* 「改成归档」：能归档的（笔记 / 账号 / 方向 / 领域下面有笔记）都留这条路 */
  const canArchive = !target.batch && notes.length > 0;
  const archiveInstead = (): void => {
    if (!canArchive) return;
    apply(setArchived(board, notes, true));
    if (target.kind !== 'note') select(null);
    say(`没有删：「${target.name}」下的 ${notes.length} 篇已归档，在「全部收藏」里还能看到。`);
    close();
  };
  return (
    <Dlg title={target.batch ? `删除这 ${target.batch.length} 项？` : `删除「${target.name}」？`}
      foot={<>
        {canArchive && (
          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-archive-instead onClick={archiveInstead}>改成归档</button>
        )}
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={close}>取消</button>
        <button className="rn-btn rn-btn--tiny" type="button" data-confirm data-danger
          disabled={needsTyping && typed.trim() !== expect}
          onClick={commit}>删除</button>
      </>}>
      <p style={{ margin: 0 }} data-delete-copy>{copy}</p>
      {canArchive && <p className="rn-section__hint" style={{ margin: 0 }}>只是收起来的话点「改成归档」：默认视图看不见，「全部收藏」里还在，随时能恢复。</p>}
      {needsTyping && (
        <div className="rn-field">
          <label className="rn-field__label" htmlFor="rn-dlg-delete">输入 {expect} 以确认</label>
          <input className="rn-input" id="rn-dlg-delete" data-dlg-input value={typed} placeholder={expect}
            onChange={e => setTyped(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') close(); }} />
        </div>
      )}
    </Dlg>
  );
}

function NewDirectionDialog({ target }: { target: ShellTarget | null }): React.ReactElement {
  const board = useManager(s => s.board);
  const apply = useManager(s => s.apply);
  const select = useManager(s => s.select);
  const close = useShell(s => s.closeDialog);
  const say = useShell(s => s.say);
  /* 从某个领域的「在这里新建方向」进来时，父级预选那个领域（原型 openNew 用
     selected.path 首段预选）；从工具栏进来才落回第一个领域。 */
  const [parent, setParent] = useState(
    target && target.kind === 'domain' && board.domains.some(d => d.id === target.id)
      ? target.id
      : board.domains[0]?.id || '');
  const [name, setName] = useState('');
  const domain = board.domains.find(d => d.id === parent);
  const commit = (): void => {
    const next = name.trim();
    if (!next || !domain) return;
    const existing = domain.directions.find(r => r.name === next);
    if (existing) {
      close();
      select({ kind: 'direction', id: existing.id });
      say(`「${next}」已经在这个领域下了，直接选中它。`);
      return;
    }
    const after = addDirection(board, domain.name, next);
    apply(after);
    const created = after.domains.find(d => d.id === domain.id)?.directions.find(r => r.name === next);
    if (created) select({ kind: 'direction', id: created.id });
    say(`已在「${domain.name}」下新建方向「${next}」。`);
    close();
  };
  return (
    <Dlg title="新建一个方向"
      foot={<>
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={close}>取消</button>
        <button className="rn-btn rn-btn--tiny" type="button" data-confirm onClick={commit}>创建</button>
      </>}>
      <div className="rn-field">
        <label className="rn-field__label" htmlFor="rn-dlg-parent">放在哪个领域下面</label>
        <select className="rn-input" id="rn-dlg-parent" data-dlg-input data-new-parent value={parent} onChange={e => setParent(e.target.value)}>
          {board.domains.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        {board.domains.length === 0 && <span className="rn-section__hint">树还空着：先在侧边栏收藏第一条，领域会跟着长出来。</span>}
      </div>
      <div className="rn-field">
        <label className="rn-field__label" htmlFor="rn-dlg-new">名字</label>
        <input className="rn-input" id="rn-dlg-new" placeholder="比如：银饰叠戴" value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') close(); }} />
        <span className="rn-section__hint" data-new-help>同名会直接选中那个方向，不会重复建。</span>
      </div>
    </Dlg>
  );
}

/* ---------- 快速添加账号（左栏工具行「添加账号」展开的内联面板） ---------- */

function QuickAdd(): React.ReactElement {
  const board = useManager(s => s.board);
  const apply = useManager(s => s.apply);
  const say = useShell(s => s.say);
  const paths = listPaths(board);
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState(paths[0]?.label || '');
  const [flash, setFlash] = useState('');
  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    const raw = url.trim();
    const path = paths.find(p => p.label === label);
    if (!raw) { setFlash('先粘一个主页链接或小红书号。'); return; }
    if (!path) { setFlash('先在树上建一个方向，才能把账号挂进去。'); return; }
    /* 主页链接里 user/profile/<id> 就是 userId；只写小红书号时按号派生一个稳定的 id，
       不猜、不去请求主页（合规：不主动访问平台）。 */
    const profileId = (raw.match(/user\/profile\/([0-9a-z]+)/i) || [])[1] || '';
    const redId = profileId ? '' : raw.replace(/^@/, '');
    const id = profileId || derivedId('account', `manual:${redId}`);
    const name = profileId ? `待认领的账号 ${profileId.slice(-4)}` : `@${redId}`;
    apply(addAccount(board, path, { id, name, href: profileId ? raw.split('?')[0] : '', redId }));
    setUrl('');
    setFlash(`已把「${name}」挂到 ${path.label}，改名在树上按 ✎ 就行。`);
    say(`已添加「${name}」到 ${path.label}。`);
  };
  return (
    <form className="rn-quickadd" data-quickadd onSubmit={submit}>
      <div className="rn-quickadd__row">
        <label className="visually-hidden" htmlFor="rn-qa-url">主页链接或小红书号</label>
        <input className="rn-input" id="rn-qa-url" data-quickadd-url placeholder="粘贴主页链接或小红书号"
          value={url} onChange={e => { setUrl(e.target.value); setFlash(''); }} />
        <label className="visually-hidden" htmlFor="rn-qa-dest">归到哪个方向</label>
        <select className="rn-input" id="rn-qa-dest" data-quickadd-dest value={label} onChange={e => setLabel(e.target.value)}>
          {paths.map(p => <option key={p.label} value={p.label}>{p.label}</option>)}
        </select>
        <button className="rn-btn rn-btn--tiny" type="submit" data-quickadd-add>添加</button>
      </div>
      <p className="rn-quickadd__hint" role="status" data-quickadd-flash>
        {flash || '只挂在树上，下次打开它的主页时补齐头像和简介；数据只存在本地。'}
      </p>
    </form>
  );
}

/* ---------- 设置（只有真的能生效的才放进来） ---------- */

function SettingsDialog(): React.ReactElement {
  const close = useShell(s => s.closeDialog);
  const [status, setStatus] = useState<{ active: number; threshold: number; enabled: boolean } | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    const c = (globalThis as unknown as { chrome?: { runtime?: { sendMessage?: (m: unknown) => Promise<unknown> } } }).chrome;
    const send = c?.runtime?.sendMessage;
    if (!send) { setNote('这一项要连上扩展后台才能读写：请在扩展里打开这个页面。'); return; }
    void send({ type: MSG.LRU_STATUS }).then((reply) => {
      const r = reply as { ok?: boolean; active?: number; threshold?: number; enabled?: boolean } | undefined;
      if (r?.ok) setStatus({ active: r.active || 0, threshold: r.threshold || 15, enabled: r.enabled !== false });
    }).catch(() => setNote('读不到当前的标签页设置。'));
  }, []);
  const patch = (next: { enabled?: boolean; threshold?: number }): void => {
    const c = (globalThis as unknown as { chrome?: { runtime?: { sendMessage?: (m: unknown) => Promise<unknown> } } }).chrome;
    const send = c?.runtime?.sendMessage;
    if (!send) return;
    void send({ type: MSG.LRU_SET, settings: next }).then((reply) => {
      const r = reply as { ok?: boolean; active?: number; threshold?: number; enabled?: boolean } | undefined;
      if (r?.ok) setStatus({ active: r.active || 0, threshold: r.threshold || 15, enabled: r.enabled !== false });
    }).catch(() => setNote('设置没写进去。'));
  };
  return (
    <Dlg title="设置"
      foot={<button className="rn-btn rn-btn--tiny" type="button" onClick={close}>完成</button>}>
      <div className="rn-field">
        <label className="rn-field__label" htmlFor="rn-dlg-limit">活跃标签页上限</label>
        <input className="rn-input" id="rn-dlg-limit" type="number" min={5} max={40} step={1}
          data-settings-limit value={status?.threshold ?? 15} disabled={!status}
          onChange={e => patch({ threshold: Number(e.target.value) })} />
        <span className="rn-section__hint">超过这个数就自动休眠最久没用的标签页，页面状态还在。</span>
      </div>
      <label className="rn-switch">
        <input type="checkbox" data-settings-enabled checked={status?.enabled ?? true} disabled={!status}
          onChange={e => patch({ enabled: e.target.checked })} />
        <span>自动休眠</span>
      </label>
      <p className="rn-section__hint" role="status" data-settings-flash>
        {note || (status ? `现在有 ${status.active} 个活跃的小红书标签页。` : '正在读设置…')}
      </p>
      <p className="rn-section__hint">
        改写标签页标题、识别当前页面属于谁，是红笺的核心动作，一直开着，没有开关 —— 关掉它就没有这个工具了。
      </p>
    </Dlg>
  );
}

/* ---------- 右键菜单 ---------- */

function ContextMenu(): React.ReactElement | null {
  const menu = useShell(s => s.menu);
  const close = useShell(s => s.closeMenu);
  const open = useShell(s => s.openDialog);
  const say = useShell(s => s.say);
  const board = useManager(s => s.board);
  const apply = useManager(s => s.apply);
  const select = useManager(s => s.select);
  const setFilters = useManager(s => s.setFilters);
  const toggle = useManager(s => s.toggle);

  useEffect(() => {
    if (!menu) return;
    const onDown = (): void => close();
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') close(); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, close]);

  if (!menu) return null;
  const t = menu.target;
  const ids = targetNotes(board, t);

  return (
    <div className="rn-menu rn-menu--float" role="menu" aria-label="节点操作" data-menu
      style={{ left: menu.x, top: menu.y }} onMouseDown={e => e.stopPropagation()}>
      <button className="rn-menu__item" role="menuitem" type="button" data-action="rename"
        disabled={t.kind === 'note'} onClick={() => open('rename', t)}>重命名<span className="rn-menu__key">F2</span></button>
      <button className="rn-menu__item" role="menuitem" type="button" data-action="move"
        disabled={t.kind === 'domain' || t.kind === 'direction'}
        title={t.kind === 'domain' || t.kind === 'direction' ? '只能挪到方向下面：先展开到账号或笔记' : undefined}
        onClick={() => open('move', t)}>移动到…</button>
      <button className="rn-menu__item" role="menuitem" type="button" data-action="tag"
        disabled={t.kind === 'domain'}
        title={t.kind === 'domain' ? '领域太大：展开到方向或账号再加标签' : undefined}
        onClick={() => open('tag', t)}>加标签</button>
      <button className="rn-menu__item" role="menuitem" type="button" data-action="copy"
        disabled={!t.href}
        onClick={() => {
          const href = t.href || '';
          if (!href) { say('这一项没有原页地址，复制不了。'); close(); return; }
          void navigator.clipboard?.writeText(href).catch(() => {});
          say('已复制原页链接。');
          close();
        }}>复制链接</button>
      <button className="rn-menu__item" role="menuitem" type="button" data-action="open"
        onClick={() => {
          /* 「在右侧打开」= 在树里选中它、右栏定位（原型语义）；笔记走选中详情，
             不整页跳走（整页跳走会把管理页连同滚动位置一起丢掉）。 */
          close();
          if (t.kind === 'note') {
            /* 笔记没有「中栏详情」，但「在右侧打开」也不是整页跳走：
               把右栏切回这条笔记所在的范围，然后请右栏把它滚进视口并闪一下。 */
            const note = board.notes[t.id];
            if (!note) { say('这条笔记已经不在树里了。'); return; }
            select(null);
            setFilters({
              domainId: note.domainId, directionId: note.directionId, accountId: note.accountId,
              annotatedOnly: false, tag: null
            });
            window.dispatchEvent(new CustomEvent('rednote:reveal-note', { detail: { id: t.id } }));
            return;
          }
          if (t.kind === 'account') {
            const own = accountNodesOf(board, t.id)[0];
            select({ kind: 'account', id: t.id });
            setFilters({ accountId: t.id, directionId: null, domainId: null, annotatedOnly: false, tag: null });
            if (own) toggle(`a:${t.id}`);
            return;
          }
          if (t.kind === 'direction') {
            select({ kind: 'direction', id: t.id });
            setFilters({ directionId: t.id, domainId: null, accountId: null, annotatedOnly: false, tag: null });
            toggle(`r:${t.id}`);
            return;
          }
          select({ kind: 'domain', id: t.id });
          setFilters({ domainId: t.id, directionId: null, accountId: null, annotatedOnly: false, tag: null });
          toggle(`d:${t.id}`);
        }}>在右侧打开</button>
      <div className="rn-menu__sep" />
      <button className="rn-menu__item" role="menuitem" type="button" data-action="archive"
        onClick={() => {
          apply(setArchived(board, ids, true));
          say(`已把「${t.name}」下面的 ${ids.length} 篇归档，在「全部收藏」里还能看到。`);
          close();
        }}>归档</button>
      <button className="rn-menu__item rn-menu__item--danger" role="menuitem" type="button" data-action="delete"
        onClick={() => open('delete', t)}>删除</button>
    </div>
  );
}

/* ---------- 多选条（整理模式 / ⌘ 多选才出现） ---------- */

function BulkBar(): React.ReactElement | null {
  const board = useManager(s => s.board);
  const multi = useManager(s => s.multi);
  const organize = useManager(s => s.organize);
  const clearMulti = useManager(s => s.clearMulti);
  const apply = useManager(s => s.apply);
  const open = useShell(s => s.openDialog);
  const say = useShell(s => s.say);
  /* 整理模式刚打开、还一个都没点时，多选条也在（原型：「整理模式 · 点节点开始选择」），
     这样用户知道该点哪儿、按哪儿退出；没整理也没选东西时它不出现。 */
  if (multi.length === 0 && !organize) return null;
  const ids = notesUnderKeys(board, multi);
  const batchTarget: ShellTarget = { kind: 'note', id: '', name: `${multi.length} 项`, batch: multi };
  return (
    <div className={`rn-bulkbar rn-bulkbar--float${multi.length === 0 ? ' rn-bulkbar--hint' : ''}`}
      role="toolbar" aria-label="多选操作" data-bulkbar>
      <span data-bulk-count>
        {multi.length === 0 ? '整理模式 · 点节点开始选择' : `已选 ${multi.length} 个节点 · ${ids.length} 篇笔记`}
      </span>
      <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-bulk-move
        disabled={multi.length === 0} onClick={() => open('move', batchTarget)}>移动到…</button>
      <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-bulk-tag
        disabled={multi.length === 0} onClick={() => open('tag', batchTarget)}>加标签</button>
      <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-bulk-archive
        disabled={ids.length === 0} onClick={() => {
          apply(setArchived(board, ids, true));
          say(`已归档 ${ids.length} 篇，在「全部收藏」里还能看到。`);
          clearMulti();
        }}>归档</button>
      <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-bulk-delete
        disabled={ids.length === 0} onClick={() => {
          if (ids.length === 0) { say('选中的节点下没有笔记可删。'); return; }
          open('delete', batchTarget);
        }}>删除</button>
      {multi.length > 0
        ? <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" onClick={clearMulti}>取消选择</button>
        : null}
    </div>
  );
}

/** 把多选里的一个 key 还原成一个可操作的目标（多选条「移动到…」「加标签」要用） */
export function targetFromKey(board: Board, key: string): ShellTarget | null {
  const id = key.slice(2);
  const kind = key[0];
  if (kind === 'n') {
    const n = board.notes[id];
    if (!n) return null;
    return { kind: 'note', id, name: n.title, href: n.href };
  }
  for (const d of board.domains) {
    if (kind === 'd' && d.id === id) return { kind: 'domain', id, name: d.name };
    for (const r of d.directions) {
      if (kind === 'r' && r.id === id) return { kind: 'direction', id, name: r.name };
      for (const a of r.accounts) {
        if (kind === 'a' && a.id === id) return { kind: 'account', id, name: a.name, directionId: r.id };
      }
    }
  }
  return null;
}

/* ---------- 组装：菜单 + 多选条 + 对话框 + 一句回执 ---------- */

export function ManagerShell(): React.ReactElement {
  const dialog = useShell(s => s.dialog);
  const toast = useShell(s => s.toast);
  const say = useShell(s => s.say);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => say(''), 4200);
    return () => window.clearTimeout(timer);
  }, [toast, say]);

  return (
    <>
      <ContextMenu />
      <BulkBar />
      {dialog?.kind === 'rename' && dialog.target && <RenameDialog target={dialog.target} />}
      {dialog?.kind === 'move' && dialog.target && <MoveDialog target={dialog.target} />}
      {dialog?.kind === 'tag' && dialog.target && <TagDialog target={dialog.target} />}
      {dialog?.kind === 'delete' && dialog.target && <DeleteDialog target={dialog.target} />}
      {dialog?.kind === 'new' && <NewDirectionDialog target={dialog.target} />}
      {dialog?.kind === 'settings' && <SettingsDialog />}
      {toast && (
        <div className="rn-toasts" role="status" aria-live="polite" data-toasts>
          <div className="rn-toast"><i className="rn-toast__dot" aria-hidden="true" /><span>{toast}</span></div>
        </div>
      )}
    </>
  );
}

export { QuickAdd };
