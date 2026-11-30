/* 红笺 · 管理页入口（IIFE，由 Vite 打到 extension/manager/manager.js）
 *
 * 与侧边栏同一套纪律：
 *   - 真实扩展上下文（chrome.runtime.id 存在）才挂 React 主界面；
 *   - file:// 预览或自动化测试里没有扩展 API 时，保留静态降级文案，不白屏、不抛错
 *     （tests/test-manager.cjs 守着这条路径）；
 *   - 数据来源只有两个被动通道：storage.onChanged 与 runtime.onMessage。没有轮询。
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ManagerApp } from './App';
import { injectSheet } from '../styles/sheet';
import { MSG } from '../shared/messages';
import { loadBoard, phaseOf } from '../shared/storage';
import type { BoardLoad } from '../shared/storage';
import { validateBoard } from '../shared/board';
import { useManager } from './store';
import { readInbox, INBOX_KEY } from '../shared/inbox';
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
    const store = useManager;
    void readInbox().then(inbox => store.getState().setInbox(inbox));

    /* 数据四态（原型 states.html §4）：读本机数据 → 完整 / 空 / 出错。
     * 出错时绝不把树当成空的：要说「数据没读出来 · 你的数据没有丢」，并给再读一次 / 导出备份。 */
    const applyLoad = (result: BoardLoad): void => {
      store.getState().setBoard(result.board);
      store.getState().setPhase(phaseOf(result));
    };
    store.getState().setRepoll(() => { void loadBoard().then(applyLoad); });

    void loadBoard().then(result => {
      applyLoad(result);
      const board = result.board;
      const params = new URLSearchParams(location.search);
      /* 别的页面「去管理页」带过来的定位（DESIGN-SYSTEM §7）：最深的那一层说了算 */
      const domainParam = params.get('domain');
      const directionParam = params.get('direction');
      const accountParam = params.get('account');
      const noteParam = params.get('note');
      const note = noteParam ? board.notes[noteParam] : undefined;
      const accountId = accountParam || note?.accountId || null;
      const directionId = directionParam || note?.directionId || null;
      const domainId = domainParam || note?.domainId || null;
      if (domainId || directionId || accountId) {
        store.getState().setFilters({ domainId, directionId, accountId });
        if (accountId) store.getState().select({ kind: 'account', id: accountId });
        else if (directionId) store.getState().select({ kind: 'direction', id: directionId });
        else if (domainId) store.getState().select({ kind: 'domain', id: domainId });
      }
      /* 直链打开就原地读（2026-11-28 阅读并轨）：?read=<id>，或侧边栏 / 归纳带来的旧 ?note=<id> —— 同一条路 */
      const readParam = params.get('read') || noteParam;
      if (readParam && board.notes[readParam]) store.getState().openRead(readParam);
      if (params.get('inbox') === '1') store.getState().setView('inbox');
    });

    const accept = (board: Board): void => {
      const verdict = validateBoard(board);
      if (verdict.ok) store.getState().setBoard(verdict.board);
    };

    try {
      chrome.runtime.onMessage.addListener(message => {
        if (message && message.type === MSG.BOARD_CHANGED && message.board) accept(message.board as Board);
      });
    } catch { /* 没有消息通道时 storage 通道仍然可用 */ }

    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes['rednote.board.v1']) {
          const next = changes['rednote.board.v1'].newValue;
          if (next) accept(next as Board);
        }
        if (changes[INBOX_KEY]) {
          store.getState().setInbox(changes[INBOX_KEY].newValue);
        }
      });
    } catch { /* 忽略 */ }

    createRoot(rootEl).render(<ManagerApp />);
  }
}
