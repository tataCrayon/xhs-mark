/* 红笺 · 工作台三栏宽度的纯函数（可被 Node 直接测）
 *
 * 与 React 无关的部分都放这里：区间、默认比例、净化、CSS 变量。
 * 拖动与存储的接线在 Columns.tsx。零依赖、无副作用。
 */

/** 每一栏的允许区间（px）：再窄树行就挤成两行了，不如收起 */
export const LAYOUT_BOUNDS = {
  tree: [280, 620] as const,
  account: [280, 720] as const
};

export interface LayoutState {
  tree: number;
  account: number;
}

/** 默认比例：与 2026-11-23 改动前的三栏观感一致 */
export const DEFAULT_LAYOUT: LayoutState = { tree: 360, account: 340 };

export const LAYOUT_KEY = 'rednote.layout.v1';

function clamp(value: number, [min, max]: readonly [number, number]): number {
  return Math.min(max, Math.max(min, value));
}

/** 把任意来源（存储 / 手输 / 旧版本遗留）的值收进合理区间；不合法就回默认 */
export function sanitizeLayout(raw: unknown): LayoutState {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_LAYOUT };
  const d = raw as Partial<LayoutState>;
  const pick = (v: unknown, bounds: readonly [number, number], fallback: number): number => {
    const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0;
    return n > 0 ? clamp(n, bounds) : fallback;
  };
  return {
    tree: pick(d.tree, LAYOUT_BOUNDS.tree, DEFAULT_LAYOUT.tree),
    account: pick(d.account, LAYOUT_BOUNDS.account, DEFAULT_LAYOUT.account)
  };
}

/** 两栏宽度 → CSS 自定义属性（第三栏吃剩下的宽度，不写死） */
export function layoutVars(layout: LayoutState): Record<string, string> {
  return {
    '--rn-col-tree': `${layout.tree}px`,
    '--rn-col-account': `${layout.account}px`
  };
}

/** 拖动/键盘位移后的下一个状态：夹在区间里，第三栏自动让位 */
export function shiftColumn(
  layout: LayoutState,
  divider: 'tree' | 'account',
  dx: number
): LayoutState {
  const bounds = LAYOUT_BOUNDS[divider];
  return { ...layout, [divider]: Math.round(clamp(layout[divider] + dx, bounds)) };
}
