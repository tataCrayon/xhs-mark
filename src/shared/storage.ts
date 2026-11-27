/* 红笺 · chrome.storage.local 读写封装
 * 带优雅降级：在 file:// 预览或自动化测试里没有 chrome 对象时，退回内存副本，
 * 不抛错、不白屏。真实扩展上下文里一律走本地存储，绝不联网。
 */
import { STORAGE_KEY, emptyBoard, validateBoard } from './board.ts';
import type { Board } from './types.ts';

type LocalArea = {
  get: (key: string) => Promise<Record<string, unknown>> | void;
  set: (value: Record<string, unknown>) => Promise<void> | void;
};

function localArea(): LocalArea | null {
  const c = (globalThis as unknown as { chrome?: { storage?: { local?: LocalArea } } }).chrome;
  return c?.storage?.local ?? null;
}

let memory: Board = emptyBoard();

export async function readBoard(): Promise<Board> {
  const area = localArea();
  if (!area) return memory;
  try {
    const bag = await area.get(STORAGE_KEY);
    const raw = bag && bag[STORAGE_KEY];
    if (!raw) return emptyBoard();
    const verdict = validateBoard(raw);
    return verdict.ok ? verdict.board : emptyBoard();
  } catch {
    return emptyBoard();
  }
}

export async function writeBoard(board: Board): Promise<void> {
  memory = board;
  const area = localArea();
  if (!area) return;
  await area.set({ [STORAGE_KEY]: board });
}
