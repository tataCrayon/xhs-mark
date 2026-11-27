/* 红笺 · content script 的只读页面适配层
 *
 * 三条纪律（来自存档 TASK.md §11 / §15、COMPLIANCE.md §2.2）：
 *   1. class 名不做判据。作者锚点用 a[href*="/user/profile/"] 这个行为性 URL，
 *      并且必须用 L2 给出的 userId 精确反查，避免命中全局侧边栏的登录用户「我」；
 *   2. 笔记标题从**可见 DOM 文本**取，不读 state 里的 title/desc/imageList/atUserList；
 *   3. 页面内联数据只按白名单取身份三件套，且必须用 URL id 精确索引映射表，
 *      绝不取首条（实测缓存多条笔记）。这里只做展示预览，判定一律交给 extract()。
 *
 * 零请求、零 DOM 变更、零定时器。所有函数都是读取，不写任何页面状态。
 */
import { parsePage } from './extract.ts';
import type { DomCandidate } from './extract.ts';
import type { AccountProfile, AccountStats } from '../shared/types.ts';

type Dict = Record<string, unknown>;

function asDict(value: unknown): Dict | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Dict : null;
}

function unwrap(value: unknown): Dict | null {
  const raw = asDict(value);
  if (!raw) return null;
  return asDict(raw._rawValue) || asDict(raw._value) || raw;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export interface AuthorPeek {
  userId: string;
  nickname: string;
  avatar: string;
}

/** 展示用预览：白名单三件套 + URL id 精确索引。绝不读 body / 图片列表 / 他人列表。
 * 传入的是 worker 回传的白名单字段拼成的最小 state，不是整份页面内联数据。 */
export function peekAuthor(state: unknown, noteId: string): AuthorPeek | null {
  const note = unwrap(asDict(state)?.note);
  const map = asDict(note?.noteDetailMap);
  if (!map || !Object.prototype.hasOwnProperty.call(map, noteId)) return null;
  const inner = asDict(asDict(map[noteId])?.note);
  const user = asDict(inner?.user);
  if (!user) return null;
  return { userId: str(user.userId), nickname: str(user.nickname), avatar: str(user.avatar) };
}

/** 从行为性 href 里取 id —— 这是「功能性锚点」，不是 class 猜测 */
function idFromHref(href: string): string {
  const m = /\/user\/profile\/([0-9a-f]{24})/i.exec(href);
  return m ? m[1] : '';
}

/** 找当前详情栏里的作者链接；用 userId 精确反查，避开侧边栏那个「我」 */
export function findAuthorLink(userId: string): HTMLAnchorElement | null {
  if (!userId) return null;
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="/user/profile/"]'));
  for (const link of links) {
    const href = link.getAttribute('href') || '';
    if (idFromHref(href) !== userId) continue;
    if (link.getClientRects().length === 0) continue;
    return link;
  }
  return null;
}

/* ---- 行内入口的锚点选择 ----
 * 真机踩过的坑：页面上可能有**多个**同 userId 的作者链接（推荐流/订阅浮层里的
 * 其他笔记也链到同一个主页），全文档取第一个会把「收进红笺」带到浮层中间去。
 * 选择判据保持功能性：与笔记标题的**竖向距离**为主、**是否与标题同列**为硬约束、
 * 与标题的最近公共祖先越小越好。这里只做纯计算，DOM 读取在 index.tsx。
 */

/* ---- 平台自己的按钮（关注 / 已关注）----
 * 「收进红笺」要贴在平台按钮旁边才像页面自己长出来的，而不是飘在页面上的浮层件。
 * 判据只用可见文本，不看 class：小红书改版只改 class，不改「关注」这两个字；
 * 文案真改了也只是退回作者链接右侧，不会报错。
 */
export const FOLLOW_TEXT = /^(关注|已关注|互相关注|回关|关注你)$/;

export function isFollowText(text: string): boolean {
  return FOLLOW_TEXT.test((text || '').replace(/\s+/g, ''));
}

/** 页面上所有可见的「关注」按钮（作者行 / 主页页头都会命中） */
export function findFollowButtons(scope: ParentNode = document): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const el of Array.from(scope.querySelectorAll<HTMLElement>('button, [role="button"], a'))) {
    if (!isFollowText(el.textContent || '')) continue;
    // 里面还包着别的按钮说明是容器，不是按钮本身
    if (el.querySelector('button, [role="button"]')) continue;
    const box = el.getBoundingClientRect();
    if (box.width < 24 || box.height < 16) continue;
    out.push(el);
  }
  return out;
}

/** 作者行里的关注按钮：从作者链接往上找三层，取这一行里最近的那个 */
export function findFollowButtonNear(link: Element, scope: ParentNode = document): HTMLElement | null {
  let row: Element | null = link.parentElement;
  for (let depth = 0; row && depth < 3; depth += 1, row = row.parentElement) {
    const buttons = Array.from(row.querySelectorAll<HTMLElement>('button, [role="button"], a'))
      .filter(el => isFollowText(el.textContent || '') && !el.querySelector('button, [role="button"]'));
    for (const el of buttons) {
      const box = el.getBoundingClientRect();
      if (box.width > 0) return el;
    }
  }
  return null;
}

/** 昵称本身那一块（取最小的那个，避开整列容器） */
function findTextElement(text: string, scope: ParentNode): Element | null {
  const want = (text || '').trim();
  if (!want) return null;
  let best: Element | null = null;
  let bestArea = Number.POSITIVE_INFINITY;
  for (const el of Array.from(scope.querySelectorAll<HTMLElement>('h1, h2, h3, span, div, p')).slice(0, 3000)) {
    if (el.children.length > 1) continue;
    if ((el.textContent || '').trim() !== want) continue;
    const box = el.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) continue;
    const area = box.width * box.height;
    if (area < bestArea) { bestArea = area; best = el; }
  }
  return best;
}

/**
 * 主页页头的锚点：「关注」按钮。
 * 2026-11-24 真机问题：整页最靠上的「关注」可能是导航里的「关注」页签，
 * 入口就浮到了页面顶上。现在先按昵称找到主页头部那一块，再在它所在的行里找「关注」；
 * 找不到才退回「最靠上的关注按钮」（旧行为）。
 */
export function profileAnchor(nickname = '', scope: ParentNode = document): HTMLElement | null {
  const nameEl = findTextElement(nickname, scope);
  if (nameEl) {
    let row: Element | null = nameEl;
    for (let depth = 0; row && depth < 5; depth += 1, row = row.parentElement) {
      for (const el of Array.from(row.querySelectorAll<HTMLElement>('button, [role="button"], a'))) {
        if (!isFollowText(el.textContent || '') || el.querySelector('button, [role="button"]')) continue;
        const box = el.getBoundingClientRect();
        if (box.width > 0 && box.height > 0) return el;
      }
    }
  }
  const buttons = findFollowButtons(scope);
  if (buttons.length === 0) return null;
  return buttons.reduce((a, b) =>
    a.getBoundingClientRect().top <= b.getBoundingClientRect().top ? a : b);
}

export interface AnchorPlacement {
  top: number;
  /** 贴哪一边：left = 按钮右边缘离视口右边 offset px；right = 左边缘离视口左边 offset px。
   *  用「离锚点最近那条边」定位，就不需要猜按钮宽度 —— 文案从「收进红笺」变成
   *  「已收进红笺」时按钮自己向左长，永远不会压到平台「关注」上。 */
  side: 'left' | 'right';
  offset: number;
  /** 锚点本身是否还看得见（滚出视口就收起入口，不跟着页脚跑） */
  visible: boolean;
}

/**
 * 把入口摆到锚点旁边：默认贴左边（原型「收进红笺」排在平台「关注」左边），
 * 左侧放不下就改贴右边。只给「离最近那条边的距离」，宽度交给 CSS。
 */
export function placeBeside(box: { top: number; left: number; right: number; height: number },
  viewport: { width: number; height: number }): AnchorPlacement {
  /* 锚点滚出视口就收起入口 —— 以前这里会把 top 夹到 8px，于是按钮「浮」在页面顶上，
     看起来和「关注」完全脱钩（2026-11-24 用户截图）。 */
  const visible = box.height > 0 && box.top >= -8 && box.top <= viewport.height - 8;
  if (!visible) return { top: 0, side: 'left', offset: 0, visible: false };
  const gap = 12;
  const top = Math.round(box.top + (box.height - 36) / 2);
  if (box.left >= 120) return { top, side: 'left', offset: Math.round(viewport.width - box.left + gap), visible: true };
  return { top, side: 'right', offset: Math.round(box.right + gap), visible: true };
}

/**
 * 候选「那一排」：从锚点往上最多 4 层，把横向排布的 flex / grid 容器按「由内到外」列出来。
 * 最内层就是直接包着「关注」的那一排 —— 入口插进去才是真正的邻居。
 *
 * 2026-11-24 用户提问「只能悬浮吗」：原型里这颗按钮本来就是作者行的兄弟节点，
 * 所以入口要作为行盒子参与排版，而不是拿 fixed 坐标盖在页面上（浮层会压住头像和昵称）。
 * 这里只负责「哪些行可以试」；插进去会不会挤爆由调用方量完再定，绝不把按钮塞进 block 流。
 */
export function inlineRowCandidates(anchor: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = [];
  let node: HTMLElement | null = anchor.parentElement;
  for (let depth = 0; node && depth < 4; depth += 1) {
    if (node === document.body || node === document.documentElement) break;
    /* 别把自己套自己：重新注入时旧宿主可能还在页面上 */
    if (node.id === 'rednote-root' || node.id === 'rednote-inline-root') break;
    if (node.closest && node.closest('#rednote-root, #rednote-inline-root')) break;
    const cs = getComputedStyle(node);
    /* 只认 flex：网格容器是多格排版，插一个子节点会多出一格、把平台自己的布局挤歪。
       横向 flex 行才是「一排按钮」的形态，插进去就是多一个邻居。 */
    if (/(^|\s)flex(\s|$)/.test(cs.display) || cs.display === 'inline-flex') {
      const box = node.getBoundingClientRect();
      /* 必须像「一排」：高度超过 96px 说明是一整块内容而不是一行。
         宽度下限放得很低 —— 「关注」常常单独包在一个只有一颗按钮的 flex 里，
         那一层正是我们想插进去的位置（插进去才是紧邻平台动作）。 */
      if (box.width >= 24 && box.height > 0 && box.height <= 96) out.push(node);
    }
    node = node.parentElement;
  }
  return out;
}

/** 锚点所在的那个「行的直接子节点」：把入口插在它前面，才能紧邻平台动作且排在同一排 */
export function rowChildOf(row: HTMLElement, anchor: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = anchor;
  while (node && node.parentElement !== row) node = node.parentElement;
  return node;
}

/** 笔记标题元素：新版详情页不一定用 h1，所以先认 h1，再在正文区里找写着标题的那一块。
 *  标题只用于「把入口摆在哪一行」，不参与身份判定，读错也只影响位置。 */
export function findTitleElement(title: string, scope: ParentNode = document): HTMLElement | null {
  const area: ParentNode = scope.querySelector('main, [role="main"]') || scope;
  const h1 = area.querySelector('h1');
  if (h1) return h1;
  const head = (title || '').trim().slice(0, 12);
  if (!head) return null;
  let best: HTMLElement | null = null;
  let bestArea = Number.POSITIVE_INFINITY;
  const nodes = Array.from(area.querySelectorAll<HTMLElement>('h2, div, span, p')).slice(0, 3000);
  for (const el of nodes) {
    if (el.children.length > 2) continue;
    const text = (el.textContent || '').trim();
    if (!text.startsWith(head) || text.length > head.length + 60) continue;
    const box = el.getBoundingClientRect();
    const size = Math.max(1, box.width) * Math.max(1, box.height);
    if (size < bestArea) { bestArea = size; best = el; }
  }
  return best;
}

/**
 * 笔记页的行内入口锚点：平台「关注」按钮。
 * 真机截图里的坑：详情页没有 h1 时，旧的「作者链接 + 与标题竖向距离」退回文档顺序，
 * 会把入口摆到评论区 / 推荐流里去。现在改为——
 *   1. 作者链接所在那一行有「关注」按钮 → 就贴它（最稳，视觉上和平台动作同一组）；
 *   2. 否则取正文区里离标题最近的那个「关注」按钮；
 *   3. 都没有才退回作者链接本身（旧版式 / 模拟页）。
 */
export function noteAnchorFor(userId: string, title: string, scope: ParentNode = document): HTMLElement | null {
  const link = (userId ? pickAuthorLinkForAnchor(userId) : null) || (userId ? findAuthorLinkIn(scope, userId) : null);
  if (link) {
    const near = findFollowButtonNear(link, scope);
    if (near) return near;
  }
  const area: ParentNode = scope.querySelector('main, [role="main"]') || scope;
  const buttons = findFollowButtons(area);
  if (buttons.length > 0) {
    const titleEl = findTitleElement(title, scope);
    if (!titleEl) {
      // 没有标题参照时取最靠上的那一个：详情栏作者行在推荐流之前
      return buttons.reduce((a, b) =>
        a.getBoundingClientRect().top <= b.getBoundingClientRect().top ? a : b);
    }
    const titleTop = titleEl.getBoundingClientRect().top;
    return buttons.reduce((a, b) => {
      const da = Math.abs(a.getBoundingClientRect().top - titleTop);
      const db = Math.abs(b.getBoundingClientRect().top - titleTop);
      return da <= db ? a : b;
    });
  }
  /* 没有「关注」但有作者链接：仍贴在作者行（旧版式，真机闭环的模拟页就是这种）。
     连作者链接都没有（新版详情页 / 骨架阶段）：退到标题那一行，
     保证详情页始终有一个能按的入口，而不是只剩右下角浮标。 */
  return link || findTitleElement(title, scope);
}

function findAuthorLinkIn(scope: ParentNode, userId: string): HTMLAnchorElement | null {
  for (const link of Array.from(scope.querySelectorAll<HTMLAnchorElement>('a[href*="/user/profile/"]'))) {
    if ((link.getAttribute('href') || '').includes(`/user/profile/${userId}`) &&
      link.getClientRects().length > 0) return link;
  }
  return null;
}


export interface AnchorRect {
  top: number;
  left: number;
  right: number;
  lcaArea: number;   // 与标题最近公共祖先的包围盒面积；越大越「外层」
}

export interface TitleRect {
  top: number | null;
  left: number | null;
  right: number | null;
}

/** 挑出该当作行内入口锚点的候选下标；没有标题信息时回退文档顺序（旧行为） */
export function pickAuthorAnchor(candidates: AnchorRect[], title: TitleRect): number {
  if (candidates.length === 0) return -1;
  let best = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let i = 0; i < candidates.length; i += 1) {
    const c = candidates[i];
    // 竖向离标题越近越好（作者行不是在标题上方就是在标题下方不远处）
    const vertical = title.top === null ? 0 : Math.abs(c.top - title.top);
    // 跟标题不同列的直接重罚（左浮层 / 右侧推荐栏里的同作者链接一律让位）
    const sideways = title.left !== null && title.right !== null && (c.left > title.right || c.right < title.left)
      ? 1_000_000 : 0;
    // 容器越紧越好：面积取对数压量级，只在竖向距离打平时参与比较
    const tightness = Math.log10(Math.max(1, c.lcaArea));
    const score = vertical * 1000 + sideways + tightness;
    if (score < bestScore) { bestScore = score; best = i; }
  }
  return best;
}

/** 与标题的最近公共祖先（包围盒越小 = 两个节点越在同一块内容里） */
function commonAncestor(a: Element, b: Element): Element | null {
  const chain = new Set<Element>();
  for (let n: Element | null = a; n; n = n.parentElement) chain.add(n);
  for (let n: Element | null = b; n; n = n.parentElement) if (chain.has(n)) return n;
  return null;
}

/**
 * 挑行内入口与身份判据共用的锚点作者链接：页面上可能有多个同 userId 的链接
 * （推荐流 / 左侧浮层里的其他笔记也链到同一个主页），全文档取第一个会把按钮
 * 带到浮层中间（真机截图踩过）。按「与笔记标题竖向最近 + 同列 + 容器最紧」
 * 挑出详情栏里那个。
 */
export function pickAuthorLinkForAnchor(userId: string): HTMLAnchorElement | null {
  if (!userId) return null;
  const titleEl = noteTitleElement();
  const titleBox = titleEl ? titleEl.getBoundingClientRect() : null;
  const candidates: { link: HTMLAnchorElement; rect: AnchorRect }[] = [];
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href*="/user/profile/"]')) {
    const href = link.getAttribute('href') || '';
    if (!href.includes(`/user/profile/${userId}`)) continue;
    const box = link.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) continue;
    let lcaArea = Number.MAX_SAFE_INTEGER;
    if (titleEl) {
      const lca = commonAncestor(link, titleEl);
      const lcaBox = lca ? lca.getBoundingClientRect() : null;
      if (lcaBox && lcaBox.width > 0 && lcaBox.height > 0) lcaArea = lcaBox.width * lcaBox.height;
    }
    candidates.push({ link, rect: { top: box.top, left: box.left, right: box.right, lcaArea } });
  }
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0].link;
  const title: TitleRect = titleBox
    ? { top: titleBox.top, left: titleBox.left, right: titleBox.right }
    : { top: null, left: null, right: null };
  const index = pickAuthorAnchor(candidates.map(c => c.rect), title);
  return candidates[index >= 0 ? index : 0].link;
}

/**
 * L1 候选：作者链接确实存在于当前页面容器里，才把三件套交给判据。
 * 头像优先取 DOM 可见 img，昵称用 state 的干净值，userId 从 href 行为锚点读出。
 * 三件套不齐就返回 null，让 extract() 自然回退到 L2 或降级待确认。
 */
export function l1Candidate(state: unknown, noteId: string): DomCandidate | null {
  const peek = peekAuthor(state, noteId);
  if (!peek || !peek.userId) return null;
  const link = pickAuthorLinkForAnchor(peek.userId) || findAuthorLink(peek.userId);
  if (!link) return null;
  const domId = idFromHref(link.getAttribute('href') || '');
  const domAvatar = link.querySelector('img')?.getAttribute('src') || '';
  if (!domId) return null;
  return {
    userId: domId,
    nickname: peek.nickname,
    avatar: domAvatar || peek.avatar
  };
}

/** 笔记标题元素：行内入口的定位参照，也决定标题文本 */
export function noteTitleElement(): Element | null {
  return document.querySelector('main h1, [role="main"] h1, h1');
}

/** 标题取自页面自身已渲染的可见文本；传入首次进入时记下的原始标题，避免被我们改写后污染 */
export function noteTitle(originalTitle: string): string {
  const h1 = noteTitleElement();
  const raw = (h1?.textContent || '').trim() || originalTitle || document.title;
  const cleaned = raw.replace(/\s*[-|–—]\s*(小红书|xiaohongshu).*$/i, '').trim();
  return cleaned || '未命名笔记';
}

/** 只存路径，丢掉查询串与散列 —— 页面地址里可能携带会话类参数，一律不带进本地数据 */
export function cleanHref(): string {
  return `${location.origin}${location.pathname}`;
}

/* ---- 实际画面：封面 + 正文（2026-11-23 用户拍板「按原型全恢复」）----
 * 只在用户按下「收进红笺」的那一刻取一次，取的都是**页面已经渲染出来的东西**：
 *   - 封面：详情栏里那张最大的图（img 的 src 或 srcset 首项），按面积与比例挑，
 *     不带任何查询串以外的拼接，也不做预取 / 补全；
 *   - 正文：详情栏里最长的那段可见文字（跳过我们自己的宿主节点与作者行）；
 *   - 发布时间：标题附近写着的那一行小字，原样存，不做解析。
 * 三个函数都是纯读取，不改 DOM、不发请求。
 * 合规口径见 COMPLIANCE.md §2.3（2026-11-23 用户明确要看实际画面后改写）。
 */

const HOST_ID = 'rednote-root';

function isOurs(el: Element | null): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (n.id === HOST_ID) return true;
  }
  return false;
}

/** 详情栏里最大的那张图：竖图（3:4 附近）加成，面积其次；data:/blob: 一律跳过 */
export function noteCover(): string {
  const scopes = [noteTitleElement()?.parentElement || null, document.querySelector('main'), document.body];
  let best = '';
  let bestScore = 0;
  for (const scope of scopes) {
    if (!scope) continue;
    for (const img of Array.from(scope.querySelectorAll('img'))) {
      if (isOurs(img)) continue;
      const src = (img.currentSrc || img.getAttribute('src') || '').trim();
      if (!src || src.length > 2000) continue;
      if (/^(data|blob):/i.test(src)) continue;
      const box = img.getBoundingClientRect();
      const area = Math.max(0, box.width) * Math.max(0, box.height);
      if (area < 40 * 40) continue;
      const ratio = box.height > 0 ? box.width / box.height : 1;
      const upright = ratio > 0.6 && ratio < 1.05 ? 1.6 : 1;   // 笔记封面基本是竖图
      const score = area * upright;
      if (score > bestScore) { bestScore = score; best = src; }
    }
    if (best) break;   // 找到了就不再往更大的范围退
  }
  return best;
}

/** 详情栏正文：最长的一段可见文字（跳过作者行、标签、按钮与我们的宿主） */
export function noteBody(): string {
  const scope = document.querySelector('main') || document.body;
  const title = (noteTitleElement()?.textContent || '').trim();
  const blocks = Array.from(scope.querySelectorAll<HTMLElement>('article, p, div, span')).slice(0, 4000);
  let best = '';
  for (const el of blocks) {
    if (isOurs(el)) continue;
    if (el.querySelector('p, article')) continue;      // 只取叶子块，避免把整页拼进来
    const own = Array.from(el.childNodes)
      .filter(n => n.nodeType === Node.TEXT_NODE)
      .map(n => (n.textContent || '').trim())
      .join(' ')
      .trim();
    if (own.length <= best.length || own.length < 30) continue;
    if (title && own === title) continue;
    best = own;
  }
  return best.slice(0, 4000);
}

/** 发布时间那一行小字：标题附近最近的、含「发布 / 编辑于 / 前」的短文本 */
export function notePostedAt(): string {
  const titleEl = noteTitleElement();
  const scope = titleEl?.parentElement || document.querySelector('main');
  if (!scope) return '';
  const candidates: string[] = [];
  for (const el of Array.from(scope.querySelectorAll('span, div, p, time'))) {
    if (isOurs(el)) continue;
    if (el.children.length > 0) continue;
    const text = (el.textContent || '').trim();
    if (!text || text.length > 40) continue;
    if (/发布|编辑于|天前|小时前|分钟前|昨天|前天|20\d{2}-\d{1,2}-\d{1,2}/.test(text)) candidates.push(text);
    if (candidates.length >= 3) break;
  }
  return candidates[0] || '';
}

/** 主页资料：主页上写着的那三行（小红书号 / IP 属地 / 简介），读不到就留空 */
export function profileFacts(): AccountProfile {
  const text = (document.body?.innerText || '');
  const out: AccountProfile = { href: cleanHref() };
  const redId = /小红书号[：:]\s*([A-Za-z0-9_\-]+)/.exec(text);
  if (redId) out.redId = redId[1];
  const ip = /IP\s*属地[：:]\s*([^\n]{1,24})/.exec(text);
  if (ip) out.ipLocation = ip[1].trim();
  const bioEl = document.querySelector('[class*="user-desc"], [class*="userDesc"], .user-desc');
  const bio = (bioEl?.textContent || '').trim();
  if (bio && bio.length <= 200) out.bio = bio;
  const stats = profileStats();
  if (stats) out.stats = stats;
  return out;
}

/* ---- 主页那一行的平台数字（2026-11-23 用户要求展示）----
 * 依据：真实样本 prototype/.hallmark/fixtures/xhs-profile-real-20261114.json 里，
 * 主页身份区 div.user-interactions 写着「15关注 251粉丝 1万获赞与收藏」，
 * 与 state 的 basicInfo 逐项吻合。主页没有「笔记数」这一项，所以不造这一格。
 *
 * 读法：容器在就从容器读；容器名变了才退到整页文字里找**含「粉丝」的短片段**
 * （前后各 24 字），绝不把整页正文当来源。数字原样保存：1万 就是 1万，
 * 不换算、不推算、不补全；一个都读不到就返回 undefined，不摆占位。
 * 纯读取：零请求、零 DOM 变更。
 */

const COUNT = '([0-9][0-9.,]*\\s*[万亿]?)';

function pickCount(text: string, label: string): string {
  const m = new RegExp(`${COUNT}\\s*${label}`).exec(text);
  return m ? m[1].replace(/\s+/g, '') : '';
}

export function profileStats(): AccountStats | undefined {
  const box = document.querySelector('[class*="user-interactions"], [class*="userInteractions"]');
  let scope = (box?.textContent || '').replace(/\s+/g, ' ');
  if (!/粉丝/.test(scope)) {
    const page = (document.body?.innerText || '').replace(/\s+/g, ' ');
    const hit = page.indexOf('粉丝');
    if (hit < 0) return undefined;
    scope = page.slice(Math.max(0, hit - 24), hit + 24);
  }
  const follows = pickCount(scope, '关注');
  const fans = pickCount(scope, '粉丝');
  // 「获赞与收藏」在页面上就是这一串，正则只吃到「获赞」为止
  const likes = pickCount(scope, '获赞');
  if (!follows && !fans && !likes) return undefined;
  return {
    ...(follows ? { follows } : {}),
    ...(fans ? { fans } : {}),
    ...(likes ? { likes } : {}),
    capturedAt: Date.now()
  };
}


export function currentPage(): ReturnType<typeof parsePage> {
  return parsePage(location.href);
}
