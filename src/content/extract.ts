/* 红笺 · T2 字段提取判据（唯一真相源）
 *
 * 依据：存档 TASK.md §11 分层锚点 / §14.3 D5 拍板 B / §15 第四份真实样本；
 *       COMPLIANCE.md §2.2 输出卫生与白名单；CONTEXT.md §3.1「class 名不能当证据」。
 *
 * 这个模块是**纯函数**：不碰 window / document / chrome，不联网、不写存储、不注册事件，
 * 所有输入由调用方传入。它只回答「这条页面上的作者是谁」，不落库、不改标题。
 *
 * 四层锚点的编排（严格按 D5 = B，主体不推翻，只按页面类型分流）：
 *   L0 URL          笔记 ID / 主页作者 ID，零歧义，唯一允许用来索引 state 的键
 *   L1 DOM          由注入层按「页面专属容器边界」传入 dom 候选，本模块不硬编码 class
 *   L2 state        笔记页 note.noteDetailMap[<urlId>].note.user；主页 user.userPageData
 *   L3 用户确认     identity.confirmed 恒为 false，任何自动结果都不得直接落库
 *
 * 三条硬纪律：
 *   1. 绝不取 state 映射表的首条 —— 实测缓存多条笔记，只有 L0 的 id 精确索引才算当前笔记；
 *   2. 只按白名单挑字段 —— 白名单外的键（含 token 类、正文、图片、他人列表）一律不进入结果；
 *   3. L1 与 L2 不一致、字段不全、页面类型不认识 → 降级待确认 / 读不到，绝不猜一个身份。
 */
'use strict';

export type PageKind = 'note' | 'profile' | 'unknown';
export type IdentitySource = 'l1-dom' | 'l2-state';
export type ExtractStatus = 'ok' | 'pending-confirmation' | 'unreadable';

export interface DomCandidate {
  userId?: string;
  nickname?: string;
  avatar?: string;
}

export interface IdentityCandidate {
  userId: string;
  nickname: string;
  avatar: string;
  source: IdentitySource;
  /** 恒为 false：自动识别永远只是候选，必须经 L3 用户确认才能落库（D6） */
  confirmed: false;
}

/** 账号主页的结构化资料白名单（D5 = B 的 state 优先分支） */
export interface ProfileInfo {
  nickname: string;
  redId: string;
  ipLocation: string;
  desc: string;
}

/** 主页那一行的平台数字（2026-11-23 用户要求展示）。
 *  与 ProfileInfo 分开：它属于「页面写着、用户看过」的展示资料，
 *  不参与身份判定 —— 判定仍然只看昵称 / 小红书号 / 头像三件套。 */
export interface ProfileCounts {
  follows: string;
  fans: string;
  likes: string;
}

export interface ExtractInput {
  /** 完整 URL 或 pathname 均可 */
  url: string;
  /** 页面内联 JSON，由调用方传入；本模块不主动读取任何全局对象 */
  state: unknown;
  /** L1：注入层按容器边界给出的 DOM 候选，可缺省 */
  dom?: DomCandidate | null;
}

export interface ExtractResult {
  kind: PageKind;
  id: string | null;
  identity: IdentityCandidate | null;
  profileInfo: ProfileInfo | null;
  /** 主页那一行的平台数字；只在主页页型、且页面内联数据里确实写着时才有 */
  profileCounts: ProfileCounts | null;
  status: ExtractStatus;
  reasons: string[];
}

const HEX_ID = /^[0-9a-f]{24}$/i;

/** 笔记页作者三件套白名单 —— 之外的键一律不读 */
const NOTE_AUTHOR_FIELDS = ['userId', 'nickname', 'avatar'] as const;
/** 账号主页资料白名单 —— 之外的键一律不读 */
const PROFILE_FIELDS = ['nickname', 'redId', 'ipLocation', 'desc'] as const;
/** 主页平台数字白名单 —— 只认这三个计数键，涨粉趋势 / 榜单之类一概不碰 */
const PROFILE_COUNT_FIELDS = ['follows', 'fans', 'likes'] as const;

type Dict = Record<string, unknown>;

function asDict(value: unknown): Dict | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Dict)
    : null;
}

/** state 里常见的响应式包装：_rawValue / _value；没有包装就直接返回原对象 */
function unwrap(value: unknown): Dict | null {
  const raw = asDict(value);
  if (!raw) return null;
  const inner = asDict(raw._rawValue) || asDict(raw._value);
  return inner || raw;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** 白名单挑字段：只读白名单里的键，其余键不进入结果 */
function pick(source: Dict | null, fields: readonly string[]): Dict {
  const out: Dict = {};
  if (!source) return out;
  for (const key of fields) {
    const value = text(source[key]);
    if (value) out[key] = value;
  }
  return out;
}

/** L0：URL 是唯一允许用来索引 state 的键 */
export function parsePage(url: string): { kind: PageKind; id: string | null } {
  let pathname: string;
  if (typeof url !== 'string' || !url) return { kind: 'unknown', id: null };
  if (/^https?:\/\//i.test(url)) {
    try { pathname = new URL(url).pathname; }
    catch { return { kind: 'unknown', id: null }; }
  } else {
    pathname = url.split(/[?#]/)[0];
  }
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length === 2 && parts[0] === 'explore' && HEX_ID.test(parts[1])) {
    return { kind: 'note', id: parts[1] };
  }
  if (parts.length === 3 && parts[0] === 'user' && parts[1] === 'profile' && HEX_ID.test(parts[2])) {
    return { kind: 'profile', id: parts[2] };
  }
  return { kind: 'unknown', id: null };
}

/** L2 笔记页：必须用 URL id 精确索引，缺失即返回 null，绝不回退到首条 */
function noteAuthorFromState(state: unknown, id: string): Dict | null {
  const note = unwrap(asDict(state)?.note);
  const map = asDict(note?.noteDetailMap);
  if (!map || !Object.prototype.hasOwnProperty.call(map, id)) return null;
  const entry = asDict(map[id]);
  const inner = asDict(entry?.note);
  if (!inner) return null;
  const picked = pick(asDict(inner.user), NOTE_AUTHOR_FIELDS);
  return Object.keys(picked).length === NOTE_AUTHOR_FIELDS.length ? picked : null;
}

/** L2 账号主页：专属、不含登录态的分支；登录态身份分支绝不读取 */
function profileFromState(state: unknown): ProfileInfo | null {
  const user = unwrap(asDict(state)?.user);
  const pageData = unwrap(user?.userPageData);
  const basic = asDict(pageData?.basicInfo);
  if (!basic) return null;
  const picked = pick(basic, PROFILE_FIELDS);
  if (!picked.nickname) return null;
  return {
    nickname: text(picked.nickname),
    redId: text(picked.redId),
    ipLocation: text(picked.ipLocation),
    desc: text(picked.desc)
  };
}

/** 主页平台数字：只读白名单三个键，数字原样保留（1万 就是 1万，不换算）。
 *  三个都没读到就返回 null —— 不去 DOM 里猜、不去别处凑数。 */
function countsFromState(state: unknown): ProfileCounts | null {
  const user = unwrap(asDict(state)?.user);
  const pageData = unwrap(user?.userPageData);
  const basic = asDict(pageData?.basicInfo);
  if (!basic) return null;
  const picked = pick(basic, PROFILE_COUNT_FIELDS);
  if (!picked.follows && !picked.fans && !picked.likes) return null;
  return {
    follows: text(picked.follows),
    fans: text(picked.fans),
    likes: text(picked.likes)
  };
}

function identityFrom(raw: Dict | null, source: IdentitySource): IdentityCandidate | null {
  if (!raw) return null;
  const picked = pick(raw, NOTE_AUTHOR_FIELDS);
  if (Object.keys(picked).length !== NOTE_AUTHOR_FIELDS.length) return null;
  return {
    userId: text(picked.userId),
    nickname: text(picked.nickname),
    avatar: text(picked.avatar),
    source,
    confirmed: false
  };
}

function result(
  kind: PageKind,
  id: string | null,
  identity: IdentityCandidate | null,
  profileInfo: ProfileInfo | null,
  status: ExtractStatus,
  reasons: string[],
  profileCounts: ProfileCounts | null = null
): ExtractResult {
  return { kind, id, identity, profileInfo, profileCounts, status, reasons };
}

/** 笔记页：D5 原样 —— L1 DOM 为主，L2 state 兜底；两者不一致则降级待确认 */
function extractNote(id: string, state: unknown, dom: Dict | null): ExtractResult {
  const reasons: string[] = [];
  const l1 = identityFrom(dom, 'l1-dom');
  const l2 = identityFrom(noteAuthorFromState(state, id), 'l2-state');

  if (l1 && l2 && l1.userId !== l2.userId) {
    return result('note', id, null, null, 'pending-confirmation',
      ['L1 与 L2 的作者不一致，降级待确认，不落库']);
  }
  if (l1) {
    reasons.push('L1 详情栏作者行为主');
    return result('note', id, l1, null, 'ok', reasons);
  }
  if (l2) {
    reasons.push('L1 不可用，L2 结构化兜底生效');
    return result('note', id, l2, null, 'ok', reasons);
  }
  return result('note', id, null, null, 'unreadable',
    ['L1 未给出完整三件套，L2 按 URL id 未命中或作者字段不全；不猜身份、不取映射表首条']);
}

/** 账号主页：D5 = B —— L2 state 优先，L1 DOM 交叉校验；不一致则降级待确认 */
function extractProfile(id: string, state: unknown, dom: Dict | null): ExtractResult {
  const info = profileFromState(state);
  const counts = countsFromState(state);
  if (!info) {
    return result('profile', id, null, null, 'unreadable',
      ['主页结构化分支不可用；不读取登录态分支，不猜身份']);
  }

  const l1 = asDict(dom);
  const domUserId = text(l1?.userId);
  const domNickname = text(l1?.nickname);
  if ((domUserId && domUserId !== id) || (domNickname && domNickname !== info.nickname)) {
    return result('profile', id, null, info, 'pending-confirmation',
      ['L1 与 L2 不一致，降级待确认，不落库'], counts);
  }

  const avatar = text(l1?.avatar);
  if (!avatar) {
    return result('profile', id, null, info, 'pending-confirmation',
      ['L2 已给出昵称与资料，但头像需 L1 容器确认；三件套不齐，不落库'], counts);
  }

  return result('profile', id, {
    userId: id,
    nickname: info.nickname,
    avatar,
    source: 'l2-state',
    confirmed: false
  }, info, 'ok', ['L0 URL 定 userId，L2 定昵称与资料，L1 交叉校验通过'], counts);
}

/** 唯一入口：纯函数，不产生任何对外副作用 */
export function extract(input: ExtractInput): ExtractResult {
  const { kind, id } = parsePage(input?.url ?? '');
  if (kind === 'unknown' || !id) {
    return result('unknown', null, null, null, 'unreadable',
      ['URL 不是笔记页 / 账号主页，不做任何提取']);
  }
  const dom = asDict(input?.dom);
  return kind === 'note'
    ? extractNote(id, input?.state, dom)
    : extractProfile(id, input?.state, dom);
}
