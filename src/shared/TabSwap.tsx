/* 红笺 · 「这条笔记 / 这个账号所在的标签页」块（阅读器与管理页共用）
 *
 * 原型 reader.html 右栏与 manager.html 账号卡都是这一块：
 *   现在显示（页签此刻写着的标题） / 写入之后（红笺会写进去的名字），
 *   外加「聚焦这个标签页」「写回标签页」两个动作。
 *
 * 查页签只在内容切换时查一次（一次 chrome.tabs.query，不轮询）；找不到就如实说
 * 「这个页签已经关掉了」并把动作禁用 —— 不假装、不猜。
 * 读的是 Chrome 手上的页签元数据（标题 / 地址），不发任何请求。
 */
import React, { useEffect, useState } from 'react';
import { findNoteTab, focusTab, writeTabTitle, type NoteTab } from './tabs';

/** 内容切到另一条（换笔记 / 换账号）就重新查一次；组件卸载后不再写状态 */
export function useLiveTab(href: string, matchId: string, nonce = 0): { tab: NoteTab | null; checked: boolean } {
  const [tab, setTab] = useState<NoteTab | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    let alive = true;
    setChecked(false);
    void findNoteTab(href, matchId).then(found => {
      if (!alive) return;
      setTab(found);
      setChecked(true);
    });
    return () => { alive = false; };
  }, [href, matchId, nonce]);
  return { tab, checked };
}

interface TabSwapProps {
  tab: NoteTab | null;
  checked: boolean;
  /** 写入之后的标题（笔记者是 note.tabTitle，账号是「账号名 · 红笺」） */
  after: string;
  /** 没查到页签时的说法；笔记者与账号可各说各的 */
  closedHint?: string;
  idleHint?: string;
  /** 写回按钮上要发给 worker 的标题；不传就只显示「写入之后」，不给写回按钮 */
  writeTitle?: string;
  /** 写成功后回调（调用方可能要刷新自己那份标题） */
  onWritten?: () => void;
}

export function TabSwap({ tab, checked, after, closedHint, idleHint, writeTitle, onWritten }: TabSwapProps): React.ReactElement {
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState('');

  const doFocus = async (): Promise<void> => {
    if (!tab) return;
    setBusy(true);
    const ok = await focusTab(tab.id);
    setBusy(false);
    setFlash(ok ? '已经切到那个标签页' : '没切过去，那个页签可能刚被关掉');
  };

  const doWrite = async (): Promise<void> => {
    if (!tab || !writeTitle) return;
    setBusy(true);
    const ok = await writeTabTitle(tab.id, writeTitle);
    setBusy(false);
    setFlash(ok ? `标签页标题已改写「${writeTitle}」` : '没写进去，那个页签可能刚被关掉');
    if (ok) onWritten?.();
  };

  const closed = checked && !tab;
  return (
    <>
      <dl className="rn-titleswap">
        <div>
          <dt>现在显示</dt>
          <dd data-tab-now>{!checked
            ? '正在看浏览器里有没有这个页签…'
            : tab ? (tab.title || '（页签还没报出标题）') : (closedHint || '这个页签已经关掉了')}</dd>
        </div>
        <div>
          <dt>写入之后</dt>
          <dd className="is-write" data-tab-title data-title-signature>{after}</dd>
        </div>
      </dl>
      <div className="rn-profile__actions">
        <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-focus-tab
          disabled={!tab || busy} onClick={() => void doFocus()}>聚焦这个标签页</button>
        {writeTitle !== undefined && (
          <button className="rn-btn rn-btn--quiet rn-btn--tiny" type="button" data-write-title
            disabled={!tab || busy} onClick={() => void doWrite()}>写回标签页</button>
        )}
      </div>
      <p className="rn-section__hint" role="status" data-tab-flash>
        {flash || (closed
          ? (closedHint ? `${closedHint}，写不回去` : '写不回去：这个页签已经关掉了')
          : (idleHint || '只改标签页标题，页面不刷新'))}
      </p>
    </>
  );
}
