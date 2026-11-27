/* 红笺 · 本地下载与页面打开的小工具（管理页 / 阅读器共用）
 * 导出走 Blob + a[download]，导入走 FileReader —— 都不发请求（R5）。
 */

export function download(name: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  requestAnimationFrame(() => URL.revokeObjectURL(url));
}

/** 打开扩展内的本地页面（管理页 / 阅读器）；没有扩展通道时静默跳过 */
export function openExtensionPage(path: string): void {
  const c = (globalThis as unknown as {
    chrome?: { tabs?: { create: (options: { url: string }) => void }; runtime?: { getURL: (path: string) => string } };
  }).chrome;
  try {
    if (c?.tabs && c.runtime) c.tabs.create({ url: c.runtime.getURL(path) });
  } catch {
    // file:// 预览下没有扩展通道，属正常降级
  }
}

/** 打开一条收藏过的原页地址 —— 用户主动跳转，扩展自己不发任何请求 */
export function openOriginalPage(href: string): void {
  const c = (globalThis as unknown as { chrome?: { tabs?: { create: (options: { url: string }) => void } } }).chrome;
  try {
    if (c?.tabs && href) c.tabs.create({ url: href });
  } catch {
    // 同上
  }
}

interface TabsApi {
  tabs?: {
    query?: (info: {}) => Promise<Array<{ id?: number; url?: string; windowId?: number }>>;
    update?: (tabId: number, props: { active?: boolean; url?: string }) => Promise<unknown>;
    create?: (options: { url: string }) => unknown;
  };
  windows?: { update?: (windowId: number, props: { focused?: boolean }) => Promise<unknown> };
  runtime?: { getURL?: (path: string) => string };
}

function tabsApi(): TabsApi | null {
  return (globalThis as unknown as { chrome?: TabsApi }).chrome || null;
}

/** 管理页里要定位到哪：一层树节点或一条笔记（DESIGN-SYSTEM §7） */
export interface ManagerTarget {
  domainId?: string;
  directionId?: string;
  accountId?: string;
  noteId?: string;
  /** 打开到收纳箱视图（「归纳打开中的页面」之后） */
  inbox?: boolean;
}

export function managerQuery(target?: ManagerTarget): string {
  if (!target) return '';
  const q = new URLSearchParams();
  if (target.domainId) q.set('domain', target.domainId);
  if (target.directionId) q.set('direction', target.directionId);
  if (target.accountId) q.set('account', target.accountId);
  if (target.noteId) q.set('note', target.noteId);
  if (target.inbox) q.set('inbox', '1');
  const text = q.toString();
  return text ? `?${text}` : '';
}

/** 去管理页：已经开着就切过去（带上定位参数），没开才新建 —— 标签页管理器自己不堆页签 */
export async function goManager(target?: ManagerTarget): Promise<'focused' | 'created' | 'none'> {
  const c = tabsApi();
  const base = c?.runtime?.getURL?.('manager/manager.html');
  if (!c?.tabs || !base) return 'none';
  const url = base + managerQuery(target);
  try {
    const tabs = (await c.tabs.query?.({})) || [];
    const open = tabs.find(t => typeof t.id === 'number' && (t.url || '').startsWith(base));
    if (open && typeof open.id === 'number' && c.tabs.update) {
      await c.tabs.update(open.id, target ? { active: true, url } : { active: true });
      if (typeof open.windowId === 'number') await c.windows?.update?.(open.windowId, { focused: true });
      return 'focused';
    }
    c.tabs.create?.({ url });
    return 'created';
  } catch {
    return 'none';
  }
}

/** 打开原页：这条笔记的页签开着就切过去，关了才新开（「打开原页」与「聚焦这个标签页」合成一个动作） */
export async function openOrFocusOriginal(href: string, tabId: number | null): Promise<'focused' | 'created' | 'none'> {
  const c = tabsApi();
  if (!c?.tabs) return 'none';
  try {
    if (tabId !== null && c.tabs.update) {
      await c.tabs.update(tabId, { active: true });
      const tabs = (await c.tabs.query?.({})) || [];
      const t = tabs.find(x => x.id === tabId);
      if (t && typeof t.windowId === 'number') await c.windows?.update?.(t.windowId, { focused: true });
      return 'focused';
    }
    if (!href) return 'none';
    c.tabs.create?.({ url: href });
    return 'created';
  } catch {
    return 'none';
  }
}

/** 原型阅读器左上角那个「返回」：阅读器是管理页另开的一个页签，关掉它就是回到管理页。
 *  自己关不掉（file:// 预览、测试桩里没有 getCurrent）就退回管理页，不装作关过。 */
export function backToManager(): void {
  const c = (globalThis as unknown as {
    chrome?: {
      tabs?: { getCurrent?: () => Promise<{ id?: number } | undefined>; remove?: (tabId: number) => Promise<void> };
      runtime?: { getURL: (path: string) => string };
    };
  }).chrome;
  const fallback = (): void => { void goManager(); };
  const getCurrent = c?.tabs?.getCurrent;
  const remove = c?.tabs?.remove;
  if (!getCurrent || !remove) { fallback(); return; }
  try {
    void getCurrent().then(tab => {
      if (tab && typeof tab.id === 'number') return remove(tab.id);
      fallback();
    }).catch(fallback);
  } catch {
    fallback();
  }
}
