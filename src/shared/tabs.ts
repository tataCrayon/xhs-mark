/* 红笺 · 找到「这条笔记现在开在哪个标签页」+ 聚焦 / 写回标题
 *
 * 原型 manager.html 的检查器有一块「这条笔记所在的标签页」：现在显示什么、写进去之后什么，
 * 外加两个按钮（聚焦这个标签页 / 写回标签页）。这里只做查找与动作，
 * 读的是 Chrome 自己手上的标签页元数据（标题 / 地址），不访问页面内容、不发请求。
 * 写回标题沿用收藏那一刻的同一条路：worker 用 scripting 写 document.title。
 */
import { MSG } from './messages';

interface ChromeTabsLike {
  tabs?: {
    query: (info: {}) => Promise<Array<{ id?: number; title?: string; url?: string; windowId?: number }>>;
    update?: (tabId: number, props: { active?: boolean }) => Promise<unknown>;
  };
  windows?: { update?: (windowId: number, props: { focused?: boolean }) => Promise<unknown> };
  runtime?: { sendMessage?: (message: unknown) => Promise<unknown> };
}

export interface NoteTab {
  id: number;
  title: string;   // 标签页**现在**写着的标题（平台自己那句话，或我们上次改写后的）
  url: string;
}

function chromeApi(): ChromeTabsLike | null {
  const c = (globalThis as unknown as { chrome?: ChromeTabsLike }).chrome;
  return c || null;
}

/** 笔记 id 或地址命中当前标签页：优先按 URL 里的笔记 id 认，其次按完整地址 */
export function tabMatches(url: string | undefined, href: string, noteId: string): boolean {
  if (!url) return false;
  if (noteId && url.includes(noteId)) return true;
  if (!href) return false;
  return url === href || url.startsWith(href);
}

/** 找到这条笔记开着的那一个标签页；找不到（关了 / 没开）返回 null，调用方如实说明 */
export async function findNoteTab(href: string, noteId: string): Promise<NoteTab | null> {
  const api = chromeApi();
  if (!api?.tabs || typeof api.tabs.query !== 'function') return null;
  try {
    const tabs = await api.tabs.query({});
    for (const tab of tabs) {
      if (typeof tab.id !== 'number') continue;
      if (tabMatches(tab.url, href, noteId)) {
        return { id: tab.id, title: tab.title || '', url: tab.url || '' };
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** 聚焦这个标签页：选中它并把窗口提到前面。没有该标签页时返回 false */
export async function focusTab(tabId: number): Promise<boolean> {
  const api = chromeApi();
  if (!api?.tabs || typeof api.tabs.update !== 'function') return false;
  try {
    await api.tabs.update(tabId, { active: true });
    const tabs = await api.tabs.query({});
    const target = tabs.find(t => t.id === tabId);
    if (target && typeof target.windowId === 'number' && api.windows?.update) {
      await api.windows.update(target.windowId, { focused: true });
    }
    return true;
  } catch {
    return false;
  }
}

/** 把标题写回那个标签页（走 worker 的 scripting，与收藏时同一条路） */
export async function writeTabTitle(tabId: number, title: string): Promise<boolean> {
  const api = chromeApi();
  const send = api?.runtime?.sendMessage;
  if (!send || !title) return false;
  try {
    const reply = await send({ type: MSG.WRITE_TAB_TITLE, tabId, title }) as { ok?: boolean } | undefined;
    return !!reply?.ok;
  } catch {
    return false;
  }
}
