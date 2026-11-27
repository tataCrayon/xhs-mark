/* 红笺 · LRU 休眠（M7）
 *
 * 边界（COMPLIANCE.md §2.1）：只休眠，绝不关闭；休眠是 Chrome 原生的本地内存
 * 管理 —— 把页面从内存里卸下、保留标签页，平台侧看不到任何由我们发起的请求。
 * 判定是纯函数；触发完全由标签页事件驱动（onCreated / onRemoved / onUpdated /
 * onActivated），没有周期任务，也不轮询。
 */

export const LRU_KEY = 'rednote.lru.v1';

export interface LruSettings {
  enabled: boolean;
  threshold: number;   // 活跃小红书标签页上限，超过才休眠最久未看的
}

export const LRU_DEFAULTS: LruSettings = { enabled: true, threshold: 15 };

const MIN_THRESHOLD = 3;
const MAX_THRESHOLD = 50;

/** 只读校验：设置坏了就回默认值，绝不抛错 */
export function validateLruSettings(raw: unknown): LruSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...LRU_DEFAULTS };
  const obj = raw as Record<string, unknown>;
  const threshold = typeof obj.threshold === 'number' && Number.isFinite(obj.threshold)
    ? Math.round(obj.threshold) : LRU_DEFAULTS.threshold;
  return {
    enabled: obj.enabled !== false,
    threshold: Math.min(MAX_THRESHOLD, Math.max(MIN_THRESHOLD, threshold))
  };
}

export interface LruTab {
  id: number;
  host: string;          // 标签页 URL 的主机名；读不到就是 ''
  active: boolean;
  pinned: boolean;
  audible: boolean;
  discarded: boolean;
  loading: boolean;
  lastAccessed: number;  // Chrome 121+ 才有；没有时用负的 index 兜底（越早开的越老）
}

/** 只管小红书的标签页 —— 这个工具的管理范围就是它们 */
export function isXhsHost(host: string): boolean {
  return /(^|\.)xiaohongshu\.com$/.test(host.trim().toLowerCase());
}

/**
 * 挑出该休眠的标签页 id。规则：
 *   1. 只数小红书标签页；数量没超过上限就一个都不动；
 *   2. 正在看的、正在响的、正在加载的、已休眠的、钉住的都不碰；
 *   3. 超出上限时，从「最久没看过」的开始休眠，一次只休多出来的那些。
 */
export function evaluateDiscard(tabs: LruTab[], settings: LruSettings): number[] {
  if (!settings.enabled) return [];
  const ours = tabs.filter(t => isXhsHost(t.host));
  const excess = ours.length - settings.threshold;
  if (excess <= 0) return [];
  const sleepable = ours
    .filter(t => !t.active && !t.discarded && !t.audible && !t.pinned && !t.loading)
    .sort((a, b) => a.lastAccessed - b.lastAccessed);
  return sleepable.slice(0, excess).map(t => t.id);
}

/** 供底栏展示：活跃 = 没被休眠的小红书标签页数 */
export function countActive(tabs: LruTab[]): number {
  return tabs.filter(t => isXhsHost(t.host) && !t.discarded).length;
}
