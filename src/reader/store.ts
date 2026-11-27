/* 红笺 · 阅读器状态（Zustand）
 * 当前看哪条笔记（noteId）或哪个账号主页（accountId）与树数据分离；
 * 翻页 / 换主页只换参数，不重开页面（原型里「跳转关系都留在插件里」的那条）。
 * 落库纪律与管理页一致：apply() 同时写 chrome.storage.local。
 */
import { create } from 'zustand';
import { emptyBoard } from '../shared/board';
import { writeBoard } from '../shared/storage';
import type { Board } from '../shared/types';

interface ReaderState {
  board: Board;
  noteId: string | null;
  accountId: string | null;
  setBoard: (board: Board) => void;
  open: (noteId: string) => void;
  openAccount: (accountId: string) => void;
  apply: (next: Board) => void;
  /** 一句结果 + 至多一个动作（撤销） */
  toastState: { text: string; action?: { label: string; run: () => void } } | null;
  toast: (text: string, action?: { label: string; run: () => void }) => void;
  clearToast: () => void;
}

export const useReader = create<ReaderState>((set) => ({
  board: emptyBoard(),
  noteId: null,
  accountId: null,
  setBoard: board => set({ board }),
  open: noteId => {
    try { history.replaceState(null, '', `reader.html?note=${encodeURIComponent(noteId)}`); } catch { /* 忽略 */ }
    set({ noteId, accountId: null });
  },
  openAccount: accountId => {
    try { history.replaceState(null, '', `reader.html?account=${encodeURIComponent(accountId)}`); } catch { /* 忽略 */ }
    set({ accountId, noteId: null });
  },
  apply: next => {
    set({ board: next });
    void writeBoard(next);
  },
  toastState: null,
  toast: (text, action) => set({ toastState: { text, action } }),
  clearToast: () => set({ toastState: null })
}));
