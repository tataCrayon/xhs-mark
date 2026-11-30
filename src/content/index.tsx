/* 红笺 · MV3 content script 入口（IIFE，由 Vite 打到 extension/content/placeholder.js）
 *
 * 挂载：Shadow DOM + host 上 all:initial / pointer-events:none（需求文档 §5.9 ①）。
 * 路由：小红书是 SPA，打补丁监听 pushState/replaceState + popstate，
 *       用双 requestAnimationFrame 等 DOM 换完再判断 —— 刻意不用 setTimeout，
 *       避免 R2「无定时器 / 无轮询」被擦边（存档 §15 的实现修正）。
 * 首页不挂：刷信息流是「发现」状态，常驻浮标会一直盖内容。
 * 标题维持：只观察 <title> 的 MutationObserver，平台把标题换回去时写回我们的标题。
 *
 * 零请求、零登录态读取、零上传；页面内联数据只按白名单取身份三件套。
 */
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { App, NotebookPop, type ShownIdentity, type NotebookRequest, type GridChip } from './App';
import { extract } from './extract';
import type { DomCandidate } from './extract';
import { MSG, type PageFields } from '../shared/messages';
import { readBoard } from '../shared/storage';
import { emptyBoard, derivePageNoteId } from '../shared/board';
import { miniState } from '../shared/page-fields';
import { injectSheet, SHEET_ID } from '../styles/sheet';
import {
  peekAuthor, l1Candidate,
  noteTitle, cleanHref, currentPage, noteCover, noteBody, notePostedAt, profileFacts,
  noteAnchorFor, profileAnchor, placeBeside, inlineRowCandidates, rowChildOf
} from './dom';
import type { CapturePayload, Board, AccountProfile, PathRef } from '../shared/types';

/** 账号挂在哪个方向下（网格角标把笔记归到主页主人那里时用；没收进树就返回 undefined） */
function accountPathOf(board: Board, accountId: string): PathRef | undefined {
  if (!accountId) return undefined;
  for (const d of board.domains) {
    for (const r of d.directions) {
      const hit = r.accounts.some(a => a.id === accountId);
      if (hit) return { domainId: d.id, directionId: r.id, label: `${d.name} / ${r.name}` };
    }
  }
  return undefined;
}

type Runtime = {
  sendMessage?: (message: unknown) => Promise<unknown>;
};

function runtime(): Runtime | null {
  const c = (globalThis as unknown as { chrome?: { runtime?: Runtime } }).chrome;
  return c?.runtime ?? null;
}

const HOST_ID = 'rednote-root';

// 扩展重载后，旧注入实例会成为孤儿（runtime 失效但 DOM 宿主还挂在页面上）。
// 新实例启动时先清掉残留宿主，保证自愈式重新注入不会出现双面板。
try {
  const staleHost = document.getElementById(HOST_ID);
  if (staleHost) staleHost.remove();
} catch { /* 忽略 */ }
let host: HTMLDivElement | null = null;
let shadow: ShadowRoot | null = null;
let mount: HTMLDivElement | null = null;
let reactRoot: Root | null = null;

let originalTitle = document.title;
let lastPageKey = '';
let desiredTitle = '';
let refreshPending = false;
let currentKey = 'unknown';
let boardCache: Board = emptyBoard();

/* 右键「记个笔记」与主页网格角标的请求：模块级持有，refresh 渲染时一并挂上 */
let notebookReq: NotebookRequest | null = null;
let lastIdentity: ShownIdentity | null = null;
let lastProfileName = '';
let notebookSeq = 0;

function ensureMount(): { root: Root; shadowRoot: ShadowRoot } {
  if (host && shadow && mount && reactRoot) return { root: reactRoot, shadowRoot: shadow };
  host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = 'all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483000;';
  document.documentElement.appendChild(host);
  shadow = host.attachShadow({ mode: 'open' });
  injectSheet(shadow);
  mount = document.createElement('div');
  mount.style.cssText = 'position: fixed; inset: 0; pointer-events: none;';
  shadow.appendChild(mount);
  reactRoot = createRoot(mount);
  return { root: reactRoot, shadowRoot: shadow };
}

function setHostVisible(visible: boolean): void {
  if (host) host.style.display = visible ? 'block' : 'none';
}

/** 账号主页的 L1：URL 定 userId，头像取页面里可见的方形头像图，昵称留空由 state 定。
 *  2026-11-24：主页头像改版后不一定是正方形（真机上是 1:1 但外面套了圆形遮罩），
 *  所以先按「正方形」挑一遍，挑不到再按「接近正方形 + 尺寸够大」挑一次；
 *  都挑不到就返回 null（身份交给 L2 / 待确认），不猜一个无关的图。 */
function profileDomCandidate(id: string): DomCandidate | null {
  const images = Array.from(document.querySelectorAll('img'));
  const pick = (strict: boolean): string => {
    for (const img of images) {
      const box = img.getBoundingClientRect();
      const w = box.width || img.clientWidth;
      const h = box.height || img.clientHeight;
      if (w < 64 || w > 360 || h < 64 || h > 360) continue;
      const square = Math.abs(w - h) <= (strict ? 12 : 36);
      if (!square) continue;
      const src = img.getAttribute('src') || '';
      if (src) return src;
    }
    return '';
  };
  const avatar = pick(true) || pick(false);
  if (!avatar) return null;
  return { userId: id, nickname: '', avatar };
}

/* ---- 行内入口（铺点）----
 * 原型里「收进红笺」不是一个飘着的按钮，而是排在平台「关注」左边、同款描边药丸的邻居：
 *   详情页 → 作者行 / 详情栏那个「关注」按钮；
 *   账号主页 → 页头那一排「关注」按钮（原型场景二，2026-11-24 用户指出这块丢了）。
 * 位置每次从 DOM 重算（滚动 / 布局后移 / 换屏 / 单页路由切换都会重算），
 * 重排由微任务合并 —— 没有定时器、没有轮询，仍然是事件驱动。
 * 锚点选择的纯函数在 dom.ts（noteAnchorFor / profileAnchor / placeBeside），这里只做读写。
 */
/* 锚点什么：笔记页是「关注」按钮 / 作者链接，主页是页头那一排的「关注」 */
let anchorElement: HTMLElement | null = null;
let anchorKind: 'note' | 'profile' = 'note';
let anchorTitle = '';
let anchorNickname = '';
type InlineRect = { top: number; side: 'left' | 'right'; offset: number };
let anchorRect: InlineRect | null = null;
let measurePending = false;

/* ---- 真嵌入 ----
 * 2026-11-24 用户提问「只能悬浮吗？不能嵌进页面吗」：原型里那颗按钮本来就是作者行的兄弟节点，
 * 浮层只是「不会污染宿主样式」的妥协。现在改成把入口真插进平台那一行：
 *   平台作者行（flex）→ 在「关注」前面插一个我们用 Shadow DOM 隔开的宿主，
 *   宿主是普通行内子节点（不 fixed、不绝对定位），所以它会跟着这一行排版、跟着页面滚动，
 *   平台改宽度时也自动换行 —— 坐标不用算，也就不会压住头像和昵称。
 * 兜底仍在：找不到合适的 flex 行 / 那一行放不下两颗药丸 / 压根没有平台按钮，就退回浮层。
 */
const INLINE_HOST_ID = 'rednote-inline-root';
const INLINE_TAG = 'rednote-inline-slot';
let inlineHost: HTMLElement | null = null;
let inlineRow: HTMLElement | null = null;
let inlineRef: HTMLElement | null = null;
let inlineSlot: HTMLElement | null = null;
let inlineMode: 'flow' | 'float' = 'float';
let inlineFitPending = false;
let lastInlineFlow = false;
/* rememberView 换过一次视图参数（骨架 → 最终识别结果）就得重渲染一次：
 * 那条路径上 rect / 摆法都可能没变，不能被「没变化就不重渲染」挡掉。 */
let viewDirty = false;

function ensureInlineShadow(): ShadowRoot | null {
  if (!inlineHost) return null;
  if (!inlineHost.shadowRoot) inlineHost.attachShadow({ mode: 'open' });
  const shadowRoot = inlineHost.shadowRoot;
  if (shadowRoot && !shadowRoot.getElementById(SHEET_ID)) injectSheet(shadowRoot);
  return shadowRoot;
}

/** 宿主在选行阶段就需要它参与预算计算（量「这一行已经用了多少」时要跳过自己），
 *  所以单独一步创建，别等到插进 DOM 的那一刻才 new —— 那样每一行的预算都会少算一次。 */
function ensureInlineHost(): HTMLElement {
  if (!inlineHost) {
    inlineHost = document.createElement('span');
    inlineHost.id = INLINE_HOST_ID;
    inlineHost.setAttribute('data-rednote-inline', '');
    /* 宿主只是平台行里的一个「洞」：尺寸由里面那层 Shadow 决定，自己不吃主轴空间。
       all:initial 断开平台样式继承（字体/行高/颜色），和主宿主同一条纪律。 */
    inlineHost.style.cssText = 'all: initial; display: inline-flex; align-items: center; flex: none; pointer-events: auto;';
  }
  return inlineHost;
}

/** 平台那一行还有多少横向空间：只有放得下两颗药丸才嵌入，否则走浮层（换行会把作者行撑高） */
function inlineFits(row: HTMLElement): boolean {
  const rowBox = row.getBoundingClientRect();
  if (rowBox.width <= 0) return false;
  const budget = rowBudget(row);
  const siblings = Array.from(row.children) as HTMLElement[];
  let used = 0;
  for (const child of siblings) {
    if (child === inlineHost) continue;
    used += child.getBoundingClientRect().width;
  }
  used += (parseFloat(getComputedStyle(row).columnGap) || 0) * Math.max(0, siblings.length - 2);
  /* 主入口 + 「收藏这个账号」两颗药丸，各留 8px */
  return used + 200 <= budget;
}

/** 行宽预算：行盒子自己量出来可能是内容宽度（`width:auto` 的 flex），
 *  这时要往外找一层「真正决定这一排有多宽」的容器，否则每一页都会误判放不下。 */
function rowBudget(row: HTMLElement): number {
  const start = row.getBoundingClientRect().width;
  let budget = start;
  let node: HTMLElement | null = row.parentElement;
  for (let depth = 0; node && depth < 3; depth += 1) {
    const cs = getComputedStyle(node);
    const inner = node.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    if (inner > budget) budget = inner;
    if (cs.display === 'block' || cs.display === 'list-item') break;
    node = node.parentElement;
  }
  return budget;
}

/** 把入口挂进平台那一行；返回是否成功（false = 调用方走浮层）。
 *  由内到外试候选行：最内层就是直接包着「关注」的那一排，插进去才是真正的邻居；
 *  那一行摆不下就试外面一层。插进去到底有没有被挤换行，由 checkInlineFit 事后量一次兜底。 */
function attachInline(anchor: HTMLElement): boolean {
  const candidates = inlineRowCandidates(anchor);
  if (candidates.length === 0) return detachInline();
  const host = ensureInlineHost();
  const shadowRoot = ensureInlineShadow();
  if (!shadowRoot) return detachInline();
  if (!inlineSlot) {
    inlineSlot = document.createElement(INLINE_TAG);
    inlineSlot.className = 'rn-root rn-inline-slot';
    inlineSlot.setAttribute('data-inline-slot', '');
    shadowRoot.appendChild(inlineSlot);
  }
  for (const row of candidates) {
    if (floatOnly.has(row)) continue;
    const ref = rowChildOf(row, anchor);
    if (!ref) continue;
    if (!inlineFits(row)) continue;
    /* 平台重排换了节点 / 换了行：跟着挪，不留在旧位置 */
    if (host.parentElement !== row || host.nextElementSibling !== ref) {
      row.insertBefore(host, ref);
    }
    inlineRow = row;
    inlineRef = ref;
    inlineMode = 'flow';
    /* 与平台动作同高：量一次「关注」的高度写进 CSS 变量，嵌入态两颗药丸跟着它走。
       锚点不是平台按钮（没有「关注」时退到作者链接 / 标题行）就用 CSS 里的稳妥值。 */
    const isPlatformButton = anchor.tagName === 'BUTTON' || anchor.getAttribute('role') === 'button';
    const followH = Math.round(anchor.getBoundingClientRect().height);
    if (isPlatformButton && followH >= 24 && followH <= 44) {
      host.style.setProperty('--rn-inline-h', followH + 'px');
    } else {
      host.style.removeProperty('--rn-inline-h');
    }
    return true;
  }
  return detachInline();
}

/** 撤掉嵌入（换页 / 锚点消失 / 放不下）：宿主从平台行里摘掉，不留下空壳 */
function detachInline(): boolean {
  if (inlineHost && inlineHost.parentElement) inlineHost.parentElement.removeChild(inlineHost);
  inlineRow = null;
  inlineRef = null;
  inlineMode = 'float';
  return false;
}

/** 嵌进去之后检查一次有没有被挤换行：宿主跑到「关注」下面去了就摘掉、这一行以后只走浮层 */
const floatOnly = new WeakSet<HTMLElement>();

function checkInlineFit(): void {
  if (inlineMode !== 'flow' || !inlineHost || !anchorElement) return;
  const box = inlineHost.getBoundingClientRect();
  const target = anchorElement.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return;
  if (box.top > target.bottom) {
    if (inlineRow) floatOnly.add(inlineRow);
    detachInline();
    scheduleMeasure();
  }
}

function scheduleInlineFit(): void {
  if (inlineFitPending) return;
  inlineFitPending = true;
  queueMicrotask(() => { inlineFitPending = false; checkInlineFit(); });
}

/* 最近一次的完整渲染参数：锚点重算时只换 inlineRect / inlineFlow，不重新向 worker / 存储要数据 */
type ViewArgs = Omit<React.ComponentProps<typeof App>, 'inlineRect' | 'inlineFlow' | 'inlineTarget'>;
type AppPropsStatus = React.ComponentProps<typeof App>['status'];
let lastView: { key: string; view: ViewArgs; status: AppPropsStatus; identity: ShownIdentity | null; board: Board } | null = null;

function rememberView(view: ViewArgs, status: AppPropsStatus, identity: ShownIdentity | null, board: Board): void {
  lastView = { key: currentKey, view, status, identity, board };
  viewDirty = true;
}

function renderNow(): void {
  if (!reactRoot || !lastView) return;
  const { key, view, status, identity, board } = lastView;
  reactRoot.render(
    <App key={key} {...view} status={status} identity={identity} board={board}
      inlineRect={anchorRect} inlineFlow={inlineMode === 'flow'} inlineTarget={inlineSlot} />
  );
  /* 渲染提交后再量一次：平台可能在自己的布局完成之后才把按钮放稳 */
  if (anchorElement) measureAfterRender();
  scheduleInlineFit();
}

/** 重新量一次锚点：滚动、布局后移、换屏、平台把按钮换了个节点都会走这里 */
function measureAnchor(): void {
  let next: InlineRect | null = null;
  const place = (el: HTMLElement): void => {
    const at = placeBeside(el.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight });
    /* 锚点不在视口里就不摆：入口跟着「关注」一起消失，绝不再夹到顶部浮着 */
    next = at.visible ? { top: at.top, side: at.side, offset: at.offset } : null;
  };
  /* 页面可能比我们晚画出页头：这一轮还没有锚点就再找一次（事件驱动，不轮询） */
  if (!anchorElement) {
    anchorElement = anchorKind === 'profile'
      ? profileAnchor(anchorNickname)
      : noteAnchorFor(lastIdentity?.userId || '', anchorTitle);
  }
  if (anchorElement && !anchorElement.isConnected) {
    /* 平台换了节点（SPA 重渲染 / 骨架图撤掉）：顺手再找一次，找不到就先收起入口 */
    anchorElement = anchorKind === 'profile'
      ? profileAnchor(anchorNickname)
      : noteAnchorFor(lastIdentity?.userId || '', anchorTitle);
  }
  /* 先试真嵌入：能插进平台那一排就不需要坐标（滚到哪儿它自然跟到哪儿）。
     嵌不进去才退回浮层 —— 两条路共用同一组按钮，App 里只是换个渲染出口。 */
  const embedded = !!anchorElement && attachInline(anchorElement);
  if (!embedded) detachInline();
  if (anchorElement && !embedded) place(anchorElement);
  /* 只有主页才重算网格角标；角标位置没变就保留原数组引用，下面的比较才能挡住无谓重渲染 */
  let chips = lastView?.view.gridChips || [];
  if (lastView && lastView.view.kind === 'profile') chips = gridChipRects(chips);
  /* 位图变化之后重新渲染：浮层坐标变了，或「浮层 ↔ 嵌入」换了摆法。
     摆法没变时不必因为滚动重渲染 —— 嵌入态根本不看坐标。 */
  const rectChanged = JSON.stringify(next) !== JSON.stringify(anchorRect);
  const chipsChanged = chips !== lastView?.view.gridChips &&
    JSON.stringify(chips) !== JSON.stringify(lastView?.view.gridChips || []);
  const wasEmbedded = lastInlineFlow;
  const dirty = viewDirty;
  lastInlineFlow = embedded;
  viewDirty = false;
  anchorRect = next;
  /* 位置没变就不重渲染：滚动一次会来几百个事件，全都 setState 会打断用户点面板 */
  if (!dirty && !rectChanged && !chipsChanged && embedded === wasEmbedded) return;
  if (chipsChanged && lastView) lastView = { ...lastView, view: { ...lastView.view, gridChips: chips } };
  renderNow();
}

function scheduleMeasure(): void {
  if (measurePending) return;
  measurePending = true;
  queueMicrotask(() => { measurePending = false; measureAnchor(); });
}

/* reactRoot.render() 是异步提交的：刚调用完量不到新按钮的宽度。
 * 连续排两次微任务（第二次在 React 提交之后），等按钮真的进 DOM 了再摆一次，
 * 位置就不会第一次落在旧宽度上。仍然全程微任务合并，没有定时器、没有 rAF。 */
function measureAfterRender(): void {
  scheduleMeasure();
  queueMicrotask(() => scheduleMeasure());
}

/* 监听只用被动事件：scroll 抓「滚了」、resize 抓「换屏」、DOM 变更抓「平台把内容挪了」。
 * 没有定时器、没有 rAF（侧边栏打开时 rAF 会被节流暂停，之前路由刷新就因此挂住过）。 */
function watchAnchorLayout(): void {
  window.addEventListener('scroll', scheduleMeasure, { passive: true, capture: true });
  window.addEventListener('resize', scheduleMeasure, { passive: true });
  const observer = new MutationObserver(scheduleMeasure);
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true });
}

async function sendCapture(payload: CapturePayload): Promise<{ ok: boolean; tabTitle: string; reason?: string }> {
  const rt = runtime();
  if (!rt || typeof rt.sendMessage !== 'function') {
    return { ok: false, tabTitle: '', reason: '扩展消息通道不可用，请重新加载扩展' };
  }
  const ack = await rt.sendMessage({ type: MSG.CAPTURE, payload }) as { ok: boolean; tabTitle: string; reason?: string } | undefined;
  if (ack && ack.ok && ack.tabTitle) {
    desiredTitle = ack.tabTitle;
    document.title = desiredTitle;
  }
  return ack || { ok: false, tabTitle: '', reason: '没有收到回执' };
}

/** 向 worker 要白名单字段；worker 用 MAIN world 读取，isolated world 拿不到整份 state */
async function readPageFields(id: string): Promise<PageFields | null> {
  const rt = runtime();
  if (!rt || typeof rt.sendMessage !== 'function') return null;
  try {
    const reply = await rt.sendMessage({ type: MSG.READ_PAGE }) as { ok?: boolean; fields?: PageFields } | undefined;
    return reply && reply.ok && reply.fields ? reply.fields : null;
  } catch {
    return null;
  }
}

function sendOpenManager(): void {
  const rt = runtime();
  if (rt && typeof rt.sendMessage === 'function') void rt.sendMessage({ type: MSG.OPEN_MANAGER });
}

function shownIdentity(
  kind: 'note' | 'profile' | 'unknown',
  id: string | null,
  state: unknown,
  result: ReturnType<typeof extract>
): ShownIdentity | null {
  if (result.identity) return result.identity;
  if (kind === 'note' && id) {
    const peek = peekAuthor(state, id);
    return peek && peek.userId ? peek : null;
  }
  if (kind === 'profile' && id && result.profileInfo) {
    return { userId: id, nickname: result.profileInfo.nickname, avatar: '' };
  }
  return null;
}

/** 主页网格卡片的书签角标：找详情卡片链接，已收进的不重复挂；视觉锚点待真实样本校准 */
/* 主页网格角标（原型场景二「每张卡片心形旁挂一枚书签角标」）：
 *   已收进的卡片也给角标，只是变成实色对勾（原型 .gcard__save.is-on）——
 *     「这一条已经在红笺里」要在页面上看得见，而不是等用户再点一次才知道。
 *   位置只记卡片，不记坐标：坐标由 gridChipRects() 现算，滚动 / 改窗格后仍然贴住卡片。 */
function gridCollectChips(board: Board, author: string, accountId: string): GridChip[] {
  const out: GridChip[] = [];
  const seen = new Set<string>();
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="/explore/"]'));
  for (const link of links) {
    const match = /\/explore\/([0-9a-f]{24})/i.exec(link.getAttribute('href') || '');
    if (!match) continue;
    const id = match[1];
    if (seen.has(id)) continue;
    if (link.getClientRects().length === 0) continue;
    const rect = link.getBoundingClientRect();
    if (rect.width < 80 || rect.height < 80) continue;
    seen.add(id);
    out.push({
      id,
      title: (link.textContent || '').trim().slice(0, 40) || '主页里的这条笔记',
      author,
      accountId,
      saved: !!board.notes[id],
      top: 0,
      left: 0
    });
    if (out.length >= 12) break;
  }
  return out;
}

/** 角标坐标：贴在卡片右下角，避开平台自己的喜欢/收藏那一排（原型的角标在心形旁边） */
function gridChipRects(chips: GridChip[]): GridChip[] {
  if (chips.length === 0) return chips;
  const byId = new Map<string, DOMRect>();
  for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="/explore/"]'))) {
    const match = /\/explore\/([0-9a-f]{24})/i.exec(link.getAttribute('href') || '');
    if (!match || byId.has(match[1])) continue;
    const box = link.getBoundingClientRect();
    if (box.width > 0) byId.set(match[1], box);
  }
  return chips.map(chip => {
    const box = byId.get(chip.id);
    if (!box) return { ...chip, top: -9999, left: -9999 };   // 卡片滚出去了：挪出视口，不跟着页脚跑
    return {
      ...chip,
      top: Math.max(8, Math.round(box.bottom - 40)),
      left: Math.max(8, Math.round(box.right - 40))
    };
  });
}

async function refresh(): Promise<void> {
  const page = currentPage();
  const key = `${page.kind}:${page.id || ''}`;

  if (page.kind === 'unknown' || !page.id) {
    if (notebookReq) {
      // 右键记笔记不挑页面：首页 / 搜索页也能记，气泡照常挂上来
      const { root, shadowRoot } = ensureMount();
      injectSheet(shadowRoot);
      setHostVisible(true);
      const board = await readBoard();
      boardCache = board;
      root.render(
        <NotebookPop
          key={`nb:${notebookSeq}`}
          req={notebookReq}
          board={board}
          onSubmit={sendCapture}
          onClose={() => { notebookReq = null; scheduleRefresh(); }}
        />
      );
    } else {
      setHostVisible(false);
      reactRoot?.render(<span className="rn-hidden" />);
    }
    desiredTitle = '';
    lastPageKey = key;
    currentKey = key;
    return;
  }

  if (key !== lastPageKey) {
    // 换了一条笔记：平台自己的标题先记下来，再清掉上一条的标题维持
    desiredTitle = '';
    originalTitle = document.title;
    lastPageKey = key;
  }
  currentKey = key;

  const { root, shadowRoot } = ensureMount();
  injectSheet(shadowRoot);
  setHostVisible(true);   // 必须在 host 创建之后，否则是一次空操作

  const onRetry = (): void => { scheduleRefresh(); };
  const base = {
    pageKey: page.id,
    kind: page.kind,
    noteTitle: noteTitle(originalTitle),
    href: cleanHref(),
    onCapture: sendCapture,
    onOpenManager: sendOpenManager,
    onRetry,
    notebook: notebookReq,
    gridChips: [] as GridChip[],
    onGridChip: (chip: GridChip) => {
      notebookSeq += 1;
      /* 主页网格角标：落点恒为「主页主人所在方向 / 主页主人」，面板里不给改归属
         （原型 cardPath()）。主人还没收进树就落到默认路径。 */
      notebookReq = {
        quote: '',
        noteId: chip.id,
        title: chip.title,
        author: chip.author,
        accountId: chip.accountId,
        href: cleanHref(),
        viaCard: true,
        cardPath: accountPathOf(boardCache, chip.accountId)
      };
      scheduleRefresh();
    },
    onNotebookClose: () => { notebookReq = null; scheduleRefresh(); },
    onNotebookSubmit: sendCapture
  };

  // 先出骨架态，等 worker 的白名单读取与本地树都回来后再落到最终身份态
  anchorElement = null;
  anchorRect = null;
  rememberView({ ...base, status: 'loading', identity: null, board: emptyBoard() }, 'loading', null, emptyBoard());
  renderNow();

  const [fields, board] = await Promise.all([readPageFields(page.id), readBoard()]);
  boardCache = board;
  const state = fields ? miniState(fields) : null;
  /* 主页头像：DOM 里按尺寸找不到方形图时，用页面内联数据里的头像（同一份内容、零请求）。
     以前只信 DOM，主页改版把头像套进圆形遮罩后识别结果就成了「待确认」，页头入口也跟着消失。 */
  const domForProfile = page.kind === 'profile'
    ? (() => {
      const dom = profileDomCandidate(page.id) || { userId: page.id, nickname: '', avatar: '' };
      return { ...dom, avatar: dom.avatar || fields?.avatar || '' };
    })()
    : null;
  const l1 = page.kind === 'note' ? l1Candidate(state, page.id) : domForProfile;
  const result = extract({ url: location.href, state, dom: l1 });
  const identity = shownIdentity(page.kind, page.id, state, result);
  lastIdentity = identity;
  lastProfileName = page.kind === 'profile' && result.profileInfo ? result.profileInfo.nickname : lastProfileName;
  /* 行内入口的锚点：笔记页贴作者行的「关注」，主页贴页头的「关注」（原型两个场景都有）。
     位置由 measureAnchor() 随时重算，这里只把锚点记下来。 */
  anchorKind = page.kind === 'profile' ? 'profile' : 'note';
  anchorTitle = noteTitle(originalTitle);
  anchorNickname = page.kind === 'profile'
    ? (result.profileInfo?.nickname || identity?.nickname || '')
    : '';
  anchorElement = anchorKind === 'profile'
    ? profileAnchor(anchorNickname)
    : noteAnchorFor(identity?.userId || '', anchorTitle);
  anchorRect = null;
  // 读不到页面数据时落到「待确认」而不是永远卡在骨架：用户可以自己填账号名继续收藏
  const status = state ? result.status : 'unreadable';

  if (page.kind === 'profile') {
    base.gridChips = identity ? gridCollectChips(board, identity.nickname, identity.userId) : [];
  }

  /* 实际画面（2026-11-23 用户拍板「按原型全恢复」）：只读页面本次**已经渲染出来**的
   * 封面图 / 正文 / 发布时间；内联数据里也有的话用它兜底（同一份内容，不额外请求）。
   * 注意不要放到骨架态渲染之前 —— 那时页面可能还没把详情栏画出来。 */
  const view = {
    ...base,
    media: page.kind === 'note'
      ? { cover: noteCover() || fields?.cover || '', body: noteBody() || fields?.body || '', postedAt: notePostedAt() }
      : { cover: '', body: '', postedAt: '' },
    profileInfo: page.kind === 'profile' ? profileFacts() : undefined,
    gridChips: gridChipRects(base.gridChips),
    onCaptured: () => { scheduleRefresh(); }
  };
  rememberView({ ...view, status, identity, board }, status, identity, board);
  measureAnchor();
}

/**
 * 微任务合并同一批 DOM 变更，完全由事件驱动。
 * 不用 setTimeout（R2），也不用 requestAnimationFrame —— 实测侧边栏打开时
 * 宿主页退到后台，rAF 被节流暂停，路由刷新会永远挂住（真机 23/24 抓到）。
 * DOM 变更本身发生在平台换完内容之后，已经不需要额外延迟。
 */
function scheduleRefresh(): void {
  if (refreshPending) return;
  refreshPending = true;
  queueMicrotask(() => {
    refreshPending = false;
    void refresh();
  });
}

/**
 * 路由感知：需求文档 §5.9 ② 原方案是给 pushState/replaceState 打补丁，
 * 但 MV3 content script 跑在 **isolated world**，那个补丁只改到隔离世界的 history 副本，
 * 页面自己的 SPA 导航（主世界）根本不会触发 —— 实测 23/24 时抓到。
 * 改成由 DOM 变更驱动：SPA 换内容必然动 DOM，此时比较一次 location.href，
 * URL 变了才 refresh。完全事件驱动，不用定时器，也不侵入页面 API。
 */
let lastHref = location.href;

function watchLocation(): void {
  const onPossibleRoute = (): void => {
    if (location.href === lastHref) return;
    lastHref = location.href;
    scheduleRefresh();
  };
  const observer = new MutationObserver(onPossibleRoute);
  observer.observe(document.documentElement, {
    subtree: true, childList: true, characterData: true
  });
  window.addEventListener('popstate', onPossibleRoute);
}

/** 只观察 head：平台把 document.title 换回去时写回，不做任何周期检查 */
function watchTitle(): void {
  const observer = new MutationObserver(() => {
    if (!desiredTitle || !currentKey.startsWith('note:')) return;
    if (document.title !== desiredTitle) document.title = desiredTitle;
  });
  observer.observe(document.head || document.documentElement, {
    subtree: true, childList: true, characterData: true
  });
}

/* 右键「记个笔记」：worker 把划选的原文转发过来，任何小红书页面都能记 */
try {
  chrome.runtime.onMessage.addListener((message: unknown) => {
    const m = message as { type?: string; quote?: string };
    if (!m || m.type !== MSG.CONTEXT_NOTE) return;
    const page = currentPage();
    notebookSeq += 1;
    notebookReq = {
      quote: typeof m.quote === 'string' ? m.quote : '',
      noteId: page.kind === 'note' && page.id ? page.id : derivePageNoteId(location.pathname),
      title: noteTitle(originalTitle),
      author: '',
      accountId: '',
      href: cleanHref()
    };
    scheduleRefresh();
  });
} catch { /* 没有消息通道时右键入口不可用 */ }

/* 一键归纳：worker 逐个标签页来要快照。应答的全是已经提取过的可见信息，
 * 不发请求、不碰登录态；休眠页 / 未注入的页面要不到快照，worker 自动跳过。
 *
 * 2026-11-23 修：以前只认 lastIdentity（这一页必须在本次会话来被「看过」才有值）。
 * 打开着但没被切到前台、或曾经被休眠过的页签里它是空的，归纳结果就成了「作者未知」
 * —— 树上于是出现「账号名 = 小红书号」和一片没头像的行。现在 lastIdentity 缺失时
 * 主动向 worker 要一次白名单字段（MAIN world 只读页面内联数据，仍然零请求），
 * 用 state 里的 basicInfo / note.user 把昵称与头像补齐。 */
try {
  chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    const m = message as { type?: string };
    if (!m || m.type !== MSG.SWEEP_PAGE) return;
    const page = currentPage();

    void (async () => {
      let author = lastIdentity
        ? { name: lastIdentity.nickname, userId: lastIdentity.userId, avatar: lastIdentity.avatar }
        : null;
      let fields: PageFields | null = null;
      if (!author && page.id && page.kind !== 'unknown') {
        fields = await readPageFields(page.id);
        const fromNote = fields?.author;
        const nick = fromNote?.nickname || fields?.profile?.nickname || '';
        const uid = fromNote?.userId || (page.kind === 'profile' ? page.id : '');
        const av = fromNote?.avatar || fields?.avatar || '';
        if (nick && uid) author = { name: nick, userId: uid, avatar: av };
        else if (nick && page.kind === 'profile' && page.id) author = { name: nick, userId: page.id, avatar: av };
      }

      if (page.kind === 'note' && page.id) {
        // 正文 / 发布时间 / 封面都是这一页**已经画出来**的东西，归纳进收纳箱时一并带上：
        // 这样从箱子里收进树的那条笔记也有阅读器要的画面，不用回原页重收一次。
        const body = noteBody() || fields?.body || '';
        const postedAt = notePostedAt();
        sendResponse({
          kind: 'note', id: page.id, title: noteTitle(originalTitle), href: cleanHref(), author,
          cover: noteCover() || fields?.cover || '',
          ...(body ? { body } : {}),
          ...(postedAt ? { postedAt } : {})
        });
      } else if (page.kind === 'profile' && page.id) {
        // 主页资料：页面上写着的那三行优先，读不到再用 state 的 basicInfo 兜底
        const onPage = profileFacts();
        const p = fields?.profile;
        const profile = {
          ...(p?.redId ? { redId: p.redId } : {}),
          ...(p?.ipLocation ? { ipLocation: p.ipLocation } : {}),
          ...(p?.desc ? { bio: p.desc } : {}),
          ...onPage
        };
        // 主页那一行的平台数字（2026-11-23 用户要求）：DOM 那一行优先，
        // 读不到再看内联数据里的同名字段（同一份内容，仍然零请求）
        const counted = onPage.stats || (fields?.profile?.stats
          ? { ...fields.profile.stats, capturedAt: Date.now() }
          : undefined);
        if (counted && (counted.follows || counted.fans || counted.likes)) {
          profile.stats = { ...counted, capturedAt: counted.capturedAt || Date.now() };
        }
        const avatar = author?.avatar || fields?.avatar || onPage.avatar || '';
        if (avatar) profile.avatar = avatar;
        sendResponse({
          // 主页的「标题」就是作者昵称 —— 直接把识别到的昵称交给收纳箱，
          // 不要让它去解析标签页标题（首页角标 / 已休眠的页签标题常常只剩小红书号）。
          kind: 'profile', id: page.id, title: author?.name || '', href: cleanHref(),
          author, cover: avatar, profile
        });
      } else {
        sendResponse({ kind: 'unknown' });
      }
    })();

    return true;   // 异步应答
  });
} catch { /* 没有消息通道时一键归纳跳过该页 */ }

watchLocation();
watchTitle();
watchAnchorLayout();
scheduleRefresh();
