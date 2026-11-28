/* 红笺 · 管理页状态（Zustand）
 * 与侧边栏同一套落库纪律：改内存的同时写 chrome.storage.local，
 * 其它窗口的变更靠 storage.onChanged / BOARD_CHANGED 被动推过来。没有轮询。
 *
 * 2026-11-24（v0.5.5 按 prototype/manager.html 对齐）：新增两项纯界面状态 ——
 *   organize  整理模式（原型「整理树」按钮）：点一下就是多选，不必按住 ⌘
 *   multi     多选里勾了哪些节点（key 形如 d:/r:/a:/n:，多选条的计数与动作都读它）
 * 两者都不进存储、不跨窗口，刷新即回到默认（整理模式默认关）。
 *
 * 2026-11-28（阅读并进管理页）：readNoteId 是中栏原地读的那条（原型 readview，
 * 不再另开阅读器页签）；toast 是带「撤销」的回执（检查器归档 / 删除用，原型同一条规矩）。
 */
import { create } from 'zustand';
import { emptyBoard } from '../shared/board';
import { writeInbox } from '../shared/inbox';
import type { Inbox } from '../shared/inbox';
import { writeBoard } from '../shared/storage';
import { EMPTY_FILTERS, type NoteFilters } from '../shared/views';
import type { Board } from '../shared/types';

export type Selection = { kind: 'domain' | 'direction' | 'account'; id: string } | null;

export type WorkView = 'work' | 'inbox';

export type GridFilterKeys = 'domainId' | 'directionId' | 'accountId' | 'annotatedOnly' | 'tag';

export interface ManagerToast {
  text: string;
  action?: { label: string; run: () => void };
}

interface ManagerState {
  board: Board;
  inbox: Inbox;
  view: WorkView;
  query: string;
  selection: Selection;
  filters: Omit<NoteFilters, 'query'>;
  expanded: Record<string, boolean>;
  notice: string;
  organize: boolean;
  multi: string[];
  /** 方案 B：右栏检查器正在看的那条笔记；null = 看选中的账号 / 分类 */
  selectedNote: string | null;
  selectNote: (id: string | null) => void;
  /** 中栏原地读的这条（原型 readview）；null = 看网格 */
  readNoteId: string | null;
  openRead: (id: string) => void;
  closeRead: () => void;
  toast: ManagerToast | null;
  showToast: (text: string, action?: ManagerToast['action']) => void;
  clearToast: () => void;
  setBoard: (board: Board) => void;
  setInbox: (inbox: Inbox) => void;
  setView: (view: WorkView) => void;
  setQuery: (query: string) => void;
  select: (selection: Selection) => void;
  setFilters: (patch: Partial<Omit<NoteFilters, 'query'>>) => void;
  toggle: (key: string) => void;
  setNotice: (notice: string) => void;
  apply: (next: Board) => void;
  setOrganize: (on: boolean) => void;
  toggleMulti: (key: string) => void;
  clearMulti: () => void;
}

export const useManager = create<ManagerState>((set) => ({
  board: emptyBoard(),
  inbox: { version: 1, items: [], dismissed: [] },
  view: 'work',
  query: '',
  selection: null,
  filters: (() => { const { query: _q, ...rest } = EMPTY_FILTERS; return rest; })(),
  expanded: {},
  notice: '',
  organize: false,
  multi: [],
  selectedNote: null,
  selectNote: id => set({ selectedNote: id }),
  readNoteId: null,
  /* 原型 paintRead 的最后一步：右栏检查器同时切到这一条，批注 / 标签 / 归档删除都在那里改 */
  openRead: id => set(s => (s.board.notes[id] ? { readNoteId: id, selectedNote: id } : {})),
  closeRead: () => set({ readNoteId: null }),
  toast: null,
  showToast: (text, action) => set({ toast: { text, action } }),
  clearToast: () => set({ toast: null }),
  setBoard: board => set({ board }),
  setInbox: (inbox: Inbox) => {
    set({ inbox });
    void writeInbox(inbox);
  },
  setView: (view: WorkView) => set({ view }),
  setQuery: query => set({ query }),
  select: selection => set({ selection, selectedNote: null }),
  setFilters: patch => set(s => ({ filters: { ...s.filters, ...patch } })),
  toggle: key => set(s => ({ expanded: { ...s.expanded, [key]: !s.expanded[key] } })),
  setNotice: notice => set({ notice }),
  apply: next => {
    set({ board: next });
    void writeBoard(next);
  },
  setOrganize: on => set(on ? { organize: true } : { organize: false, multi: [] }),
  toggleMulti: key => set(s => ({
    multi: s.multi.includes(key) ? s.multi.filter(k => k !== key) : [...s.multi, key]
  })),
  clearMulti: () => set({ multi: [] })
}));

/** 勾中的节点 key（树里的行与多选条共用一套写法）：domain/direction/account/note */
export const rowKey = {
  domain: (id: string) => `d:${id}`,
  direction: (id: string) => `r:${id}`,
  account: (id: string) => `a:${id}`,
  note: (id: string) => `n:${id}`
};

/** 打开阅读前记下的网格滚动位置：回到网格时原样还回去（原型 openRead/closeRead 同一条规矩） */
export const readScrollRef = { current: 0 };

export function useMultiCount(): number {
  return useManager(s => s.multi.length);
}
/** 这批 key 到底覆盖了多少篇笔记（多选条上一句「已选 N 个节点 · M 篇笔记」） */
export function notesUnderKeys(board: Board, keys: string[]): string[] {
  const ids = new Set<string>();
  for (const key of keys) {
    const id = key.slice(2);
    const kind = key[0];
    if (kind === 'n') { if (board.notes[id]) ids.add(id); continue; }
    if (kind === 'd') {
      for (const d of board.domains) {
        if (d.id !== id) continue;
        for (const r of d.directions) for (const a of r.accounts) for (const n of a.noteIds) if (board.notes[n]) ids.add(n);
      }
      continue;
    }
    if (kind === 'r') {
      for (const d of board.domains) {
        for (const r of d.directions) {
          if (r.id !== id) continue;
          for (const a of r.accounts) for (const n of a.noteIds) if (board.notes[n]) ids.add(n);
        }
      }
      continue;
    }
    if (kind === 'a') {
      for (const d of board.domains) {
        for (const r of d.directions) {
          for (const a of r.accounts) {
            if (a.id !== id) continue;
            for (const n of a.noteIds) if (board.notes[n]) ids.add(n);
          }
        }
      }
    }
  }
  return [...ids];
}

