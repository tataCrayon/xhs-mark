/* 红笺 · 标签页标题规则
 * 招牌动作：把「账号 · 笔记」写进标签页标题，让一堆标签页不用点开就知道是谁的哪条。
 * 这里只拼字符串，真正改写由 worker 的 scripting 注入 + content 的 MutationObserver 维持。
 */

const CONTROL = /[\u0000-\u001f\u007f]/g;

function tidy(value: string, max: number): string {
  const one = String(value || '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}

export function makeTabTitle(accountName: string, noteTitle: string): string {
  const who = tidy(accountName, 24) || '未命名账号';
  const what = tidy(noteTitle, 42) || '未命名笔记';
  return `${who} · ${what}`;
}

/** 只收藏账号时不拼笔记标题 */
export function makeAccountTabTitle(accountName: string): string {
  return `${tidy(accountName, 24) || '未命名账号'} · 红笺`;
}
