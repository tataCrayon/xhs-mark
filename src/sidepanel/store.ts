/* 红笺 · 侧边栏状态（Zustand）
 * 树数据的唯一出口是 apply()：改内存的同时写 chrome.storage.local，
 * worker 的 storage.onChanged 会把变更广播给其它窗口。没有轮询。
 */
import { create } from 'zustand';
import { emptyBoard } from '../shared/board';
import { writeBoard } from '../shared/storage';
import type { Board } from '../shared/types';

/* 三段与原型 prototype/side-panel.html 对齐：全部 / 有批注 / 未归档。
 * 「未归档」在原型里就是默认那一段的意思（不显示收起来的），我们把它做成
 * 一段独立筛选：只列没归档的笔记，归档的留在管理页「全部收藏」里。 */
export type PanelView = 'all' | 'annotated' | 'unarchived';

interface PanelState {
  board: Board;
  query: string;
  view: PanelView;
  selectedId: string | null;
  expanded: Record<string, boolean>;
  setBoard: (board: Board) => void;
  setQuery: (query: string) => void;
  setView: (view: PanelView) => void;
  select: (id: string | null) => void;
  toggle: (key: string) => void;
  /** 一次换掉整张折叠表（「全部收起 / 全部展开」要收所有层，不是只收领域一层） */
  setExpandedAll: (map: Record<string, boolean>) => void;
  apply: (next: Board) => void;
}

export const usePanel = create<PanelState>((set) => ({
  board: emptyBoard(),
  query: '',
  view: 'all',
  selectedId: null,
  expanded: {},
  setBoard: board => set({ board }),
  setQuery: query => set({ query }),
  setView: view => set({ view }),
  select: selectedId => set({ selectedId }),
  toggle: key => set(s => ({ expanded: { ...s.expanded, [key]: !s.expanded[key] } })),
  setExpandedAll: map => set({ expanded: map }),
  apply: next => {
    set({ board: next });
    void writeBoard(next);
  }
}));
