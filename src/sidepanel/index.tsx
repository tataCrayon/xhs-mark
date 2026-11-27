/* 红笺 · 侧边栏入口（IIFE，由 Vite 打到 extension/sidepanel/sidepanel.js）
 *
 * 保留 M0 骨架的自检契约：#check-version / #check-storage / 「侧边栏已就绪」。
 * 在真实扩展上下文（chrome.runtime.id 存在）才挂载 React 主界面并把静态骨架隐藏；
 * 在 file:// 预览或没有扩展 API 的环境里只跑自检，不白屏、不抛错 —— 这是
 * tests/test-sidepanel.cjs 与 tests/verify-live-extension.cjs 共同守着的降级路径。
 *
 * 数据来源只有两个被动通道：storage.onChanged 与 runtime.onMessage。没有轮询。
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { injectSheet } from '../styles/sheet';
import { MSG } from '../shared/messages';
import { readBoard } from '../shared/storage';
import { validateBoard } from '../shared/board';
import { usePanel } from './store';
import type { Board } from '../shared/types';

function selfCheck(): void {
  const versionEl = document.getElementById('check-version');
  const storageEl = document.getElementById('check-storage');
  try {
    if (versionEl) versionEl.textContent = chrome.runtime.getManifest().version;
  } catch {
    if (versionEl) versionEl.textContent = '不可用';
  }
  try {
    const area = chrome.storage.local as unknown as {
      get: (key: string, cb?: () => void) => unknown;
    };
    const ok = (): void => { if (storageEl) { storageEl.textContent = '可读'; storageEl.classList.add('is-ok'); } };
    const bad = (): void => { if (storageEl) storageEl.textContent = '不可用'; };
    const maybe = area.get('__rednote_health__', () => {
      try { chrome.runtime.lastError ? bad() : ok(); } catch { ok(); }
    });
    if (maybe && typeof (maybe as Promise<unknown>).then === 'function') {
      (maybe as Promise<unknown>).then(ok, bad);
    }
  } catch {
    if (storageEl) storageEl.textContent = '不可用';
  }
}

selfCheck();

const isExtension = (() => {
  try { return !!chrome.runtime.id; } catch { return false; }
})();

if (isExtension) {
  injectSheet(document);
  // 骨架只做降级与自检；主界面接管后隐藏视觉层，但节点留在 DOM 里供门禁读取
  for (const selector of ['.empty', '.foot', '.topbar']) {
    const el = document.querySelector(selector);
    if (el instanceof HTMLElement) el.hidden = true;
  }
  const rootEl = document.getElementById('root');
  if (rootEl) {
    rootEl.hidden = false;
    const store = usePanel;
    void readBoard().then(board => store.getState().setBoard(board));
    if (new URLSearchParams(location.search).get('view') === 'unarchived') {
      store.getState().setView('unarchived');
    }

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
        if (area !== 'local' || !changes['rednote.board.v1']) return;
        const next = changes['rednote.board.v1'].newValue;
        if (next) accept(next as Board);
      });
    } catch { /* 忽略 */ }

    createRoot(rootEl).render(<App />);
  }
}
