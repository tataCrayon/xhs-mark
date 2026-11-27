/* 红笺 · service worker
 *
 * 职责：
 *   1. 点工具栏图标打开侧边栏（沿用 M0 骨架的行为）；
 *   2. 接 content script 的一次性 CAPTURE → 只读本地树 → 落库 → 改写标签页标题 → 回 ACK；
 *   3. storage 变更后被动广播给面板，面板不需要任何轮询；
 *   4. 「去整理」打开独立管理页（manager/manager.html）；
 *   5. LRU 休眠（M7）：标签页事件驱动 + 面板手动按钮，只休眠不关闭。
 *
 * 合规边界（COMPLIANCE.md）：零对外请求、零周期任务、零登录态读取、零上传。
 * 技术事实修正：chrome.tabs.update() 没有 title 参数，标签页标题不能靠它改。
 * 这里改用 chrome.scripting.executeScript 在目标页写 document.title；
 * SPA 路由把标题换回去时，由 content script 的 MutationObserver 维持。
 */
import { MSG } from '../shared/messages';
import { readBoard, writeBoard } from '../shared/storage';
import { capture } from '../shared/board';
import { evaluateDiscard, countActive, validateLruSettings, LRU_KEY, LRU_DEFAULTS } from '../shared/lru';
import { readInbox, writeInbox, sweepIntoInbox, tabDraftFromUrl, suggestPath, cleanPageTitle } from '../shared/inbox';
import type { InboxItem } from '../shared/inbox';
import type { CapturePayload, Board } from '../shared/types';
import type { LruSettings, LruTab } from '../shared/lru';
import { goManager } from '../shared/download';

const applyPanelBehavior = (): void => {
  const pane = chrome.sidePanel;
  if (!pane || typeof pane.setPanelBehavior !== 'function') return;
  try {
    const pending = pane.setPanelBehavior({ openPanelOnActionClick: true });
    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  } catch {
    // 面板能力不可用时保持静默，不影响其余功能
  }
};

applyPanelBehavior();

/* ---- 右键「记个笔记」（2026-11-22，参考稀土掘金）----
 * contextMenus 权限先改 test-manifest 白名单再申请（COMPLIANCE §3 流程）。
 * 菜单项只挂在 xiaohongshu.com 上；点击后把划选的原文（info.selectionText，
 * 用户亲手选的可见文本）转发给 content script 弹出记笔记气泡。
 */
const MENU_NOTEBOOK = 'rednote-menu-notebook';
const MENU_SWEEP = 'rednote-menu-sweep';
const MENU_STASH = 'rednote-menu-stash';

function setupContextMenus(): void {
  if (!chrome.contextMenus || typeof chrome.contextMenus.create !== 'function') return;
  try {
    chrome.contextMenus.removeAll(() => {
      try {
        chrome.contextMenus.create({
          id: MENU_NOTEBOOK,
          title: '红笺 · 记个笔记',
          contexts: ['page', 'selection', 'frame'],
          documentUrlPatterns: ['*://xiaohongshu.com/*', '*://*.xiaohongshu.com/*']
        });
        chrome.contextMenus.create({
          id: MENU_STASH,
          title: '红笺 · 收纳此页',
          contexts: ['page', 'selection', 'frame'],
          documentUrlPatterns: ['*://xiaohongshu.com/*', '*://*.xiaohongshu.com/*']
        });
        chrome.contextMenus.create({
          id: MENU_SWEEP,
          title: '红笺 · 归纳打开中的页面',
          contexts: ['page', 'selection', 'frame'],
          documentUrlPatterns: ['*://xiaohongshu.com/*', '*://*.xiaohongshu.com/*']
        });
      } catch {
        // 菜单注册失败只影响右键入口，其余功能不受影响
      }
    });
  } catch {
    // 同上
  }
}

setupContextMenus();
chrome.runtime.onInstalled.addListener(applyPanelBehavior);
chrome.runtime.onInstalled.addListener(setupContextMenus);

/** 确保标签页里有活着的 content script：扩展重载后旧实例会成孤儿（应答不到），
 *  此时用 scripting 重新注入一次自愈（host_permissions 只有小红书，合规不变）。 */
async function ensureContentScript(tabId: number): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: MSG.SWEEP_PAGE });
    return true;
  } catch {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content/placeholder.js'] });
      return true;
    } catch {
      return false; // 休眠页 / 无法注入：跳过
    }
  }
}

async function sendToTab(tabId: number, message: unknown): Promise<void> {
  const pending = chrome.tabs.sendMessage(tabId, message);
  if (pending && typeof (pending as Promise<unknown>).catch === 'function') {
    (pending as Promise<unknown>).catch(() => {});
  }
}

try {
  chrome.contextMenus?.onClicked?.addListener((info, tab) => {
    if (!tab?.id) return;
    const tabId = tab.id;
    if (info.menuItemId === MENU_NOTEBOOK) {
      void (async () => {
        if (!(await ensureContentScript(tabId))) return;
        await sendToTab(tabId, {
          type: MSG.CONTEXT_NOTE,
          quote: typeof info.selectionText === 'string' ? info.selectionText : ''
        });
      })();
    }
    if (info.menuItemId === MENU_STASH && tab.url) {
      const tabUrl = tab.url;
      const tabTitle = tab.title || '';
      // OneTab 式「发送指定页面」：当前页直接进收纳箱草稿（快照优先，标签页级兜底）
      void (async () => {
        const item = draftFromSnapshot(await snapshotOf(tabId), tabUrl, tabTitle)
          || tabDraftFromUrl(tabUrl, tabTitle, Date.now());
        if (!item) return;
        const [board, inbox] = await Promise.all([readBoard(), readInbox()]);
        const result = sweepIntoInbox(inbox, board, [item]);
        if (result.added === 0) return;
        await writeInbox(result.inbox);
        broadcastInbox(result.inbox);
        updateInboxBadge(result.inbox);
      })();
    }
    if (info.menuItemId === MENU_SWEEP) {
      void (async () => {
        const summary = await runSweep();
        if (summary.added > 0) {
          void goManager({ inbox: true });
        }
      })();
    }
  });
} catch {
  // onClicked 不可用时右键入口降级，其余功能不受影响
}

function broadcast(board: Board): void {
  try {
    const pending = chrome.runtime.sendMessage({ type: MSG.BOARD_CHANGED, board });
    if (pending && typeof pending.catch === 'function') pending.catch(() => {});
  } catch {
    // 没有面板在听时静默，属正常情况
  }
}

/* ---- M7 · LRU 休眠 ------------------------------------------------------
 * 只休眠、绝不关闭（COMPLIANCE.md §2.1）。休眠 = Chrome 原生的本地内存管理，
 * 平台侧收不到任何由我们发起的请求。触发只来自两类事件：
 *   1. 标签页自身的变化（onCreated / onRemoved / onUpdated / onActivated）；
 *   2. 用户按一下面板底栏的「休眠最久未用的」。
 * 没有周期任务，也不轮询。
 */
async function readLruSettings(): Promise<LruSettings> {
  try {
    const bag = await chrome.storage.local.get(LRU_KEY);
    return validateLruSettings(bag && bag[LRU_KEY]);
  } catch {
    return { ...LRU_DEFAULTS };
  }
}

function toLruTab(tab: chrome.tabs.Tab): LruTab {
  let host = '';
  try {
    host = tab.url ? new URL(tab.url).hostname : '';
  } catch {
    host = '';
  }
  return {
    id: tab.id ?? -1,
    host,
    active: !!tab.active,
    pinned: !!tab.pinned,
    audible: !!tab.audible,
    discarded: !!tab.discarded,
    loading: tab.status === 'loading',
    lastAccessed: typeof tab.lastAccessed === 'number' ? tab.lastAccessed : -(tab.index ?? 0)
  };
}

interface LruSummary {
  active: number;
  threshold: number;
  enabled: boolean;
  discardedCount: number;
  discardedTitles: string[];
}

async function enforceLru(): Promise<LruSummary> {
  const settings = await readLruSettings();
  const tabs = await chrome.tabs.query({});
  const mapped = tabs.map(toLruTab);
  const summary: LruSummary = {
    active: countActive(mapped),
    threshold: settings.threshold,
    enabled: settings.enabled,
    discardedCount: 0,
    discardedTitles: []
  };
  const doomed = evaluateDiscard(mapped, settings);
  for (const id of doomed) {
    try {
      const before = tabs.find(t => t.id === id);
      const pending = await chrome.tabs.discard(id);
      if (pending) {
        summary.discardedCount += 1;
        summary.discardedTitles.push((before && before.title ? before.title : '').slice(0, 40));
      }
    } catch {
      // Chrome 会拒绝休眠正在播放或刚激活的标签页，跳过即可
    }
  }
  return summary;
}

/** 标签页事件驱动的被动执行：任何变化后数一次，超出上限才动手 */
const evaluateOnTabEvent = (): void => {
  void enforceLru().catch(() => {});
};

try {
  chrome.tabs.onCreated.addListener(evaluateOnTabEvent);
  chrome.tabs.onRemoved.addListener(evaluateOnTabEvent);
  chrome.tabs.onActivated.addListener(evaluateOnTabEvent);
  chrome.tabs.onUpdated.addListener(evaluateOnTabEvent);
} catch {
  // tabs 事件不可用时，只剩手动按钮，功能降级但不出错
}

async function retitle(tabId: number | undefined, title: string): Promise<void> {
  if (!tabId || !title) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (next: string) => { document.title = next; },
      args: [title]
    });
  } catch {
    // 页面尚未就绪时交给 content script 的标题维持逻辑兜底
  }
}

/* ---- 一键归纳（SWEEP_TABS / 右键菜单共用）：孤儿页自愈（重新注入）→ 快照 → 收纳箱 ---- */
function broadcastInbox(inbox: unknown): void {
  try {
    const pending = chrome.runtime.sendMessage({ type: MSG.INBOX_CHANGED, inbox });
    if (pending && typeof (pending as Promise<unknown>).catch === 'function') (pending as Promise<unknown>).catch(() => {});
  } catch { /* 没有面板在听时静默 */ }
}

/** content script 对 SWEEP_PAGE 的应答（见 messages.ts 的 SweepPageSnapshot） */
interface PageSnapshot {
  kind?: string;
  id?: string;
  title?: string;
  href?: string;
  cover?: string;
  body?: string;
  postedAt?: string;
  profile?: { redId?: string; ipLocation?: string; bio?: string; href?: string; avatar?: string;
    stats?: { follows?: string; fans?: string; likes?: string; capturedAt?: number } };
  author?: { name: string; userId: string; avatar: string } | null;
}

/**
 * 快照 → 收纳箱草稿。右键「收纳此页」与整页归纳走同一条路，避免两处各写一遍。
 * 2026-11-23 修两件事：
 *   1. 头像：主页草稿以前只认 author.avatar，而主页的作者三件套常常缺头像 ——
 *      现在从 profile.avatar（basicInfo 里的那张）补，树上就不会是一排没脸的账号；
 *   2. 账号名：主页以前靠解析标签页标题，休眠过 / 首页角标的页签标题只剩小红书号，
 *      于是名字被小红书号顶掉。现在优先用 content 给的识别昵称，其次才是标题。
 */
function draftFromSnapshot(snap: PageSnapshot | null, tabUrl: string, tabTitle: string): InboxItem | null {
  if (!snap || (snap.kind !== 'note' && snap.kind !== 'profile') || !snap.id) return null;
  const isProfile = snap.kind === 'profile';
  const name = isProfile
    ? (snap.author?.name || snap.title || tabTitle || '')
    : (snap.author?.name || '');
  const avatar = snap.author?.avatar || snap.profile?.avatar || snap.cover || '';
  const href = snap.href || tabUrl.split('?')[0];
  const title = isProfile
    ? cleanPageTitle('profile', name) || '未命名页面'
    : cleanPageTitle('note', snap.title || tabTitle || '') || '未命名页面';
  return {
    id: snap.id,
    kind: snap.kind,
    title,
    href,
    authorName: name,
    authorId: snap.author?.userId || (isProfile ? snap.id : ''),
    avatar,
    ...(snap.cover ? { cover: snap.cover } : {}),
    ...(snap.body ? { body: snap.body } : {}),
    ...(snap.postedAt ? { postedAt: snap.postedAt } : {}),
    ...(snap.profile ? { profile: snap.profile } : {}),
    suggest: suggestPath(snap.title || tabTitle || '', name).label,
    sweptAt: Date.now()
  };
}

async function snapshotOf(tabId: number): Promise<PageSnapshot | null> {
  if (!(await ensureContentScript(tabId))) return null;
  try {
    return (await chrome.tabs.sendMessage(tabId, { type: MSG.SWEEP_PAGE })) as PageSnapshot;
  } catch {
    return null;
  }
}

async function runSweep(): Promise<{ total: number; added: number; skipped: number }> {
  const tabs = await chrome.tabs.query({
    url: ['*://xiaohongshu.com/*', '*://*.xiaohongshu.com/*']
  });
  const drafts: InboxItem[] = [];
  for (const tab of tabs) {
    if (!tab.id || !tab.url) { continue; }
    // 1) 优先要富快照（作者身份）：孤儿页先自愈重注入
    const item = draftFromSnapshot(await snapshotOf(tab.id), tab.url, tab.title || '')
      // 2) 兜底：标签页级草稿（标题 + 地址），打开中的页面永远不会被静默跳过
      || tabDraftFromUrl(tab.url, tab.title || '', Date.now());
    if (item) drafts.push(item);
  }
  const [board, inbox] = await Promise.all([readBoard(), readInbox()]);
  const result = sweepIntoInbox(inbox, board, drafts);
  await writeInbox(result.inbox);
  broadcastInbox(result.inbox);
  updateInboxBadge(result.inbox);
  return { total: tabs.length, added: result.added, skipped: result.skipped };
}

/** 收纳箱数量 → 工具栏角标（storage 变更被动驱动，无轮询） */
function updateInboxBadge(inbox: unknown): void {
  try {
    const count = inbox && typeof inbox === 'object' && Array.isArray((inbox as { items?: unknown[] }).items)
      ? (inbox as { items: unknown[] }).items.length : 0;
    if (chrome.action && typeof chrome.action.setBadgeText === 'function') {
      chrome.action.setBadgeText({ text: count > 0 ? String(count) : '' });
      chrome.action.setBadgeBackgroundColor({ color: '#FF2442' });
    }
  } catch { /* 角标不可用不影响功能 */ }
}

try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes['rednote.inbox.v1']) return;
    updateInboxBadge(changes['rednote.inbox.v1'].newValue);
  });
} catch { /* 忽略 */ }

/** 面板与右键共用的消息总线 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;
  const type = (message as { type?: string }).type;

  if (type === MSG.GET_BOARD) {
    readBoard().then(board => sendResponse({ ok: true, board }));
    return true;
  }

  if (type === MSG.READ_PAGE) {
    // content script 在 isolated world，看不到页面主世界的内联数据。
    // 这里用 MAIN world 跑一段只读的白名单提取，只把身份三件套 / 主页资料回传。
    (async () => {
      const tabId = sender.tab?.id;
      if (!tabId) { sendResponse({ ok: false, fields: null }); return; }
      try {
        const injected = await chrome.scripting.executeScript({
          target: { tabId },
          world: 'MAIN',
          func: () => {
            const w = window as unknown as { __INITIAL_STATE__?: Record<string, unknown> };
            const st = w.__INITIAL_STATE__ || null;
            const dict = (v: unknown): Record<string, unknown> | null =>
              v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
            const open = (v: unknown): Record<string, unknown> | null => {
              const raw = dict(v);
              if (!raw) return null;
              return dict(raw._rawValue) || dict(raw._value) || raw;
            };
            const text = (v: unknown): string => typeof v === 'string' ? v.trim() : '';
            const id = location.pathname.split('/').filter(Boolean).pop() || '';
            const map = dict(open(dict(st)?.note)?.noteDetailMap);
            const entry = map && Object.prototype.hasOwnProperty.call(map, id) ? dict(map[id]) : null;
            const user = dict(dict(entry?.note)?.user);
            const pageData = open(dict(open(dict(st)?.user)?.userPageData));
            const basic = dict(pageData?.basicInfo);
            // 2026-11-23：正文与封面也进白名单（用户要插件内有实际画面）。
            // 仍只读页面自己的内联数据，绝不发请求；token / 他人列表 / 登录态分支照旧不碰。
            const imageList = dict(entry?.note)?.imageList;
            let cover = '';
            if (Array.isArray(imageList)) {
              for (const item of imageList) {
                const url = text(dict(item)?.url) || text(dict(item)?.urlDefault);
                if (url && /^https?:\/\//i.test(url)) { cover = url; break; }
                if (url && url.startsWith('//')) { cover = 'https:' + url; break; }
              }
            }
            const body = text(dict(entry?.note)?.desc);
            // 头像：笔记页在 user.avatar；主页在 basicInfo.image / imageb。
            // 都是页面自己内联的图片地址，仍然零请求、不碰 token。
            const avatar = text(user?.avatar) || text(basic?.image) || text(basic?.imageb) || text(basic?.avatar);
            return {
              id,
              author: user ? { userId: text(user.userId), nickname: text(user.nickname), avatar: text(user.avatar) } : null,
              profile: basic ? {
                nickname: text(basic.nickname), redId: text(basic.redId),
                ipLocation: text(basic.ipLocation), desc: text(basic.desc),
                // 主页那一行的平台数字（2026-11-23 用户要求）；键名缺失就是不写
                ...(text(basic.follows) || text(basic.fans) || text(basic.likes) ? {
                  stats: {
                    ...(text(basic.follows) ? { follows: text(basic.follows) } : {}),
                    ...(text(basic.fans) ? { fans: text(basic.fans) } : {}),
                    ...(text(basic.likes) ? { likes: text(basic.likes) } : {})
                  }
                } : {})
              } : null,
              ...(avatar ? { avatar } : {}),
              ...(cover ? { cover } : {}),
              ...(body ? { body } : {})
            };
          }
        });
        sendResponse({ ok: true, fields: injected?.[0]?.result ?? null });
      } catch {
        sendResponse({ ok: false, fields: null });
      }
    })();
    return true;
  }

  if (type === MSG.OPEN_MANAGER) {
    const wantsInbox = Boolean((message as { inbox?: string }).inbox);
    // 已经开着管理页就切过去，没开才新建（DESIGN-SYSTEM §7：标签页管理器自己不堆页签）
    void goManager(wantsInbox ? { inbox: true } : undefined);
    sendResponse({ ok: true });
    return false;
  }

  if (type === MSG.SWEEP_TABS) {
    // 一键归纳打开中的标签页：只盘点已经打开、已经渲染的小红书页面 ——
    // 孤儿页自愈（重新注入 content script）→ 要快照 → **草稿进收纳箱**（不进树），
    // 用户在工作台逐条处置：收进红笺 / 去掉。零新请求、零轮询；休眠页自动跳过。
    (async () => {
      const summary = await runSweep();
      sendResponse({ ok: true, total: summary.total, added: summary.added, skipped: summary.skipped });
    })();
    return true;
  }

  if (type === MSG.WRITE_TAB_TITLE) {
    // 阅读器右栏的「写回标签页」：把这条笔记的标题写回它现在开着的那个页签。
    // 与收藏时同一条路（scripting 写 document.title），不导航、不刷新、不发请求；
    // 写之前再确认一次页签还在、地址仍在小红书上，避免写错页。页签已关就如实回 ok:false。
    const tabId = (message as { tabId?: number }).tabId;
    const title = (message as { title?: string }).title || '';
    (async () => {
      if (typeof tabId !== 'number' || !title.trim()) { sendResponse({ ok: false, reason: '缺参数' }); return; }
      try {
        const tab = await chrome.tabs.get(tabId);
        const url = tab?.url || '';
        if (!url || !/^https?:\/\/([a-z0-9-]+\.)*xiaohongshu\.com\//i.test(url)) {
          sendResponse({ ok: false, reason: '这个页签已经不在了' });
          return;
        }
        await retitle(tabId, title);
        sendResponse({ ok: true, title });
      } catch {
        sendResponse({ ok: false, reason: '这个页签已经不在了' });
      }
    })();
    return true;
  }

  if (type === MSG.LRU_STATUS || type === MSG.LRU_RUN) {
    // M7：查询 / 手动执行一次休眠。判定是纯函数，触发只来自标签页事件与这个按钮。
    (async () => {
      const summary = await enforceLru();
      sendResponse({ ok: true, ...summary });
    })();
    return true;
  }

  if (type === MSG.LRU_SET) {
    // M7：底栏的「自动休眠」开关与上限。只写本地设置键，不碰树数据。
    (async () => {
      const patch = (message as { settings?: unknown }).settings;
      const current = await readLruSettings();
      const raw = (patch && typeof patch === 'object') ? patch as Record<string, unknown> : {};
      const next = validateLruSettings({
        enabled: typeof raw.enabled === 'boolean' ? raw.enabled : current.enabled,
        threshold: typeof raw.threshold === 'number' ? raw.threshold : current.threshold
      });
      try {
        await chrome.storage.local.set({ [LRU_KEY]: next });
      } catch { /* 写不进去就只对本次生效 */ }
      const summary = await enforceLru();
      sendResponse({ ok: true, ...summary });
    })();
    return true;
  }

  if (type === MSG.CAPTURE) {
    const payload = (message as { payload?: CapturePayload }).payload;
    (async () => {
      if (!payload || !payload.accountName || !payload.path) {
        sendResponse({ ok: false, tabTitle: '', noteId: null, reason: '收藏内容不完整' });
        return;
      }
      const before = await readBoard();
      const { board, note, tabTitle } = capture(before, payload);
      await writeBoard(board);
      await retitle(sender.tab?.id, tabTitle);
      broadcast(board);
      sendResponse({ ok: true, tabTitle, noteId: note?.id ?? null });
    })();
    return true; // 异步 sendResponse
  }

  return false;
});

/** 面板可能在别的窗口改树；storage 变更是唯一广播源，仍然零轮询 */
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes['rednote.board.v1']) return;
  const next = changes['rednote.board.v1'].newValue;
  if (next && typeof next === 'object') broadcast(next as Board);
});
