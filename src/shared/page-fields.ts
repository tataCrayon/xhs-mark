/* 红笺 · MAIN world 白名单读取（纯函数版，供门禁直接测）
 *
 * MV3 的 content script 在 isolated world，看不到页面主世界的 window.__INITIAL_STATE__。
 * 所以由 service worker 用 chrome.scripting.executeScript({ world: 'MAIN' }) 跑同样这段逻辑，
 * **只把白名单字段**回传给 isolated world，绝不把整份内联数据搬过来。
 *
 * 两条硬纪律：
 *   1. 笔记必须按 URL 里的 noteId 精确索引 noteDetailMap，绝不取映射表首条；
 *   2. 只读白名单里的键：身份三件套、主页资料四件套，以及 2026-11-23 用户拍板要的
 *      实际画面（笔记正文 desc 与封面 imageList 的第一张）。会话类参数 / 他人列表 /
 *      登录态分支一概不碰。
 *
 * 2026-11-23 口径变更（用户明确要求「插件内要有实际画面」）：正文与封面进入本地。
 * 只读页面自己的内联数据 → 零请求；打开插件页时由 <img> 直接取图床（浏览器行为）。
 * 理由与边界写在 COMPLIANCE.md §2.3，别再回到「正文一律不读」。
 */
import type { PageFields } from './messages.ts';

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

/** 封面：imageList 里的第一张图，只认 http(s) 绝对地址（相对地址在插件页里取不到） */
function firstImage(inner: Dict | null): string {
  const list = asDict(inner)?.imageList;
  if (!Array.isArray(list)) return '';
  for (const entry of list) {
    const dict = asDict(entry);
    const url = str(dict?.url) || str(dict?.urlDefault);
    if (url && /^https?:\/\//i.test(url)) return url;
    if (url && url.startsWith('//')) return `https:${url}`;
  }
  return '';
}

export function readWhitelistedFields(state: unknown, pathname: string): PageFields {
  const id = pathname.split('/').filter(Boolean).pop() || '';
  const root = asDict(state);
  const note = unwrap(root?.note);
  const map = asDict(note?.noteDetailMap);
  const entry = map && Object.prototype.hasOwnProperty.call(map, id) ? asDict(map[id]) : null;
  const inner = asDict(entry?.note);
  const user = asDict(inner?.user);

  const userRoot = unwrap(root?.user);
  const pageData = unwrap(userRoot?.userPageData);
  const basic = asDict(pageData?.basicInfo);

  const cover = firstImage(inner);
  const body = str(inner?.desc);
  // 头像有两种排布：笔记页在 user.avatar；主页在 basicInfo.image / imageb。
  // 两个都只是页面自己内联的图片地址，不发请求，也不碰 token 类字段。
  const avatar = str(user?.avatar) || str(basic?.image) || str(basic?.imageb) || str(basic?.avatar);
  // 主页那一行的平台数字（2026-11-23 用户要求）：只认这三个计数键，其余一概不读
  const stats = basic ? {
    ...(str(basic.follows) ? { follows: str(basic.follows) } : {}),
    ...(str(basic.fans) ? { fans: str(basic.fans) } : {}),
    ...(str(basic.likes) ? { likes: str(basic.likes) } : {})
  } : {};
  return {
    id,
    author: user ? {
      userId: str(user.userId), nickname: str(user.nickname), avatar: str(user.avatar)
    } : null,
    profile: basic ? {
      nickname: str(basic.nickname), redId: str(basic.redId),
      ipLocation: str(basic.ipLocation), desc: str(basic.desc),
      ...(Object.keys(stats).length ? { stats } : {})
    } : null,
    ...(avatar ? { avatar } : {}),
    ...(cover ? { cover } : {}),
    ...(body ? { body } : {})
  };
}

/** isolated world 把回传的白名单字段重新拼成最小 state，喂给纯函数判据 extract() */
export function miniState(fields: PageFields): unknown {
  return {
    note: {
      noteDetailMap: fields.author && fields.id
        ? { [fields.id]: { note: { user: fields.author } } }
        : {}
    },
    user: {
      userPageData: { _rawValue: { basicInfo: fields.profile || {} } }
    }  };
}
