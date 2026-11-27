/* 红笺 · 工作台三栏的分隔条（用户 2026-11-23：「空白的地方利用一下，或者可以调整
 * 不同块的占比」）
 *
 * 做法：三栏宽度由 CSS 变量 --rn-col-tree / --rn-col-account 控制，分隔条只改这两个
 * 变量；拖到哪里就把哪里记在本机（chrome.storage.local），下次打开还是他摆的样子。
 * 拖动走 pointer 事件，松手才写一次存储 —— 零请求、零轮询、零定时器。
 *
 * 三条纪律：
 *   1. 只在宽屏三栏里出现；中窄屏是两栏 / 一栏，分隔条没有意义，直接不渲染；
 *   2. 存储读不到 / 写不进都不要紧（file:// 预览、测试桩、隐私模式）—— 回到默认比例；
 *   3. 键盘也能调（← → 每次 10px，Shift 一次 40px，回车 / 双击 / Home 回默认），
 *      分隔条是 role="separator" aria-orientation="vertical"，读屏能念出来。
 *
 * 纯计算（区间 / 净化 / 变量）在 shared/layout.ts，那边可被 Node 直接测。
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_LAYOUT, LAYOUT_KEY, layoutVars, sanitizeLayout, shiftColumn, type LayoutState
} from './layout';

function localArea(): {
  get?: (key: string) => Promise<Record<string, unknown>> | void;
  set?: (value: Record<string, unknown>) => Promise<void> | void;
} | null {
  const c = (globalThis as unknown as { chrome?: { storage?: { local?: unknown } } }).chrome;
  return (c?.storage?.local as never) ?? null;
}

async function readLayout(): Promise<LayoutState> {
  const area = localArea();
  if (!area || typeof area.get !== 'function') return { ...DEFAULT_LAYOUT };
  try {
    const bag = await area.get(LAYOUT_KEY);
    return sanitizeLayout(bag && bag[LAYOUT_KEY]);
  } catch {
    return { ...DEFAULT_LAYOUT };
  }
}

async function writeLayout(layout: LayoutState): Promise<void> {
  const area = localArea();
  if (!area || typeof area.set !== 'function') return;
  try { await area.set({ [LAYOUT_KEY]: layout }); } catch { /* 存不进就算了，界面已经按新比例摆好 */ }
}

export type Divider = 'tree' | 'account';

/** 一枚分隔条：拖 tree 改第一栏，拖 account 改第二栏（第三栏自动吃剩下的） */
export function ColumnSplit({
  divider,
  layout,
  onChange
}: {
  divider: Divider;
  layout: LayoutState;
  onChange: (next: LayoutState) => void;
}): React.ReactElement {
  const drag = useRef<{ startX: number; start: LayoutState } | null>(null);

  // 方案 B：检查器在最右边，它左侧那条分隔条往右拖是让检查器变窄，所以方向反过来
  const apply = useCallback((dx: number, from: LayoutState): void => {
    onChange(shiftColumn(from, divider, divider === 'account' ? -dx : dx));
  }, [divider, onChange]);

  useEffect(() => {
    const onMove = (e: PointerEvent): void => {
      const d = drag.current;
      if (!d) return;
      e.preventDefault();
      apply(e.clientX - d.startX, d.start);
    };
    const onUp = (): void => {
      if (!drag.current) return;
      drag.current = null;
      document.body.classList.remove('rn-resizing');
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [apply]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault();
    drag.current = { startX: e.clientX, start: layout };
    document.body.classList.add('rn-resizing');
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 老浏览器忽略 */ }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const fine = e.shiftKey ? 40 : 10;
    if (e.key === 'ArrowLeft') { e.preventDefault(); apply(-fine, layout); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); apply(fine, layout); }
    else if (e.key === 'Enter' || e.key === 'Home' || e.key === '0') { e.preventDefault(); onChange({ ...DEFAULT_LAYOUT }); }
  };

  return (
    <div
      className={`rn-split rn-split--${divider}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={divider === 'tree' ? '调整内容导航与笔记栏的宽度' : '调整笔记栏与右侧详情栏的宽度'}
      tabIndex={0}
      data-split={divider}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onChange({ ...DEFAULT_LAYOUT })}
      title="拖动调宽（← → 微调，双击回默认）"
    >
      <span className="rn-split__grip" aria-hidden="true" />
    </div>
  );
}

/** 读本机存的比例；还没有就回默认。挂载时读一次，不轮询 */
export function useLayout(): [LayoutState, (next: LayoutState) => void] {
  const [layout, setLayout] = useState<LayoutState>({ ...DEFAULT_LAYOUT });
  useEffect(() => {
    let alive = true;
    void readLayout().then(next => { if (alive) setLayout(next); });
    return () => { alive = false; };
  }, []);
  const update = useCallback((next: LayoutState) => {
    const safe = sanitizeLayout(next);
    setLayout(safe);
    void writeLayout(safe);
  }, []);
  return [layout, update];
}

export { layoutVars, DEFAULT_LAYOUT, LAYOUT_KEY, sanitizeLayout, shiftColumn };
export type { LayoutState };
