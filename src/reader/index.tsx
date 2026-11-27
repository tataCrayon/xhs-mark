/* 红笺 · 阅读器入口（IIFE，由 Vite 打到 extension/reader/reader.js）
 *
 * 与管理页同一套纪律：真实扩展上下文才挂 React；file:// 预览与自动化测试里
 * 保留静态降级文案（tests/test-reader.cjs 守着）。数据被动刷新，没有轮询。
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ReaderApp } from './App';
import { injectSheet } from '../styles/sheet';
import { MSG } from '../shared/messages';
import { readBoard } from '../shared/storage';
import { validateBoard } from '../shared/board';
import { useReader } from './store';
import type { Board } from '../shared/types';

const isExtension = (() => {
  try { return !!chrome.runtime.id; } catch { return false; }
})();

if (isExtension) {
  injectSheet(document);
  const fallback = document.querySelector('.fallback');
  if (fallback instanceof HTMLElement) fallback.hidden = true;
  const rootEl = document.getElementById('root');
  if (rootEl) {
    rootEl.hidden = false;
    const store = useReader;
    const params = new URLSearchParams(location.search);
    const requestedNote = params.get('note');
    const requestedAccount = params.get('account');
    if (requestedNote) store.getState().open(requestedNote);
    else if (requestedAccount) store.getState().openAccount(requestedAccount);

    const accept = (board: Board): void => {
      const verdict = validateBoard(board);
      if (verdict.ok) store.getState().setBoard(verdict.board);
    };

    void readBoard().then(accept);

    try {
      chrome.runtime.onMessage.addListener(message => {
        if (message && message.type === MSG.BOARD_CHANGED && message.board) accept(message.board as Board);
      });
    } catch { /* 没有消息通道时 storage 通道仍然可用 */ }

    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes['rednote.board.v1']) return;
        const next = changes['rednote.board.v1'].newValue;
        if (next) accept(next as Board);
      });
    } catch { /* 忽略 */ }

    createRoot(rootEl).render(<ReaderApp />);
  }
}
