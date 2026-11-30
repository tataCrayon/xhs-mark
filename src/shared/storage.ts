/* 红笺 · chrome.storage.local 读写封装
 * 带优雅降级：在 file:// 预览或自动化测试里没有 chrome 对象时，退回内存副本，
 * 不抛错、不白屏。真实扩展上下文里一律走本地存储，绝不联网。
 *
 * 2026-11-30：读失败不再假装「空树」。原型 states.html §4 要求每个读数据的区域有
 * 加载中 / 空 / 出错 / 完整四态，出错时要说「数据没读出来 · 你的数据没有丢」并给
 * 下一步（再读一次 / 导出备份）。原来 readBoard() 把任何异常都吞成 emptyBoard()，
 * 用户看到的就是「你什么都没收过」——对已经丢过一次数据的用户来说这是最坏的说谎。
 * 现在：
 *   - loadBoard() 返回带状态的结果，界面据此渲染四态；
 *   - readBoard() 保留给不关心状态的调用方（后台 / 注入层 / 测试），语义仍是「拿一份能用的树」。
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

/** 一次读取的四种结果：本机没有 / 有且能用 / 有但读不出来 / 通道没应答 */
export type BoardLoad =
  | { state: 'empty'; board: Board }
  | { state: 'ready'; board: Board }
  /** 存储里有东西，但不是一棵树：不能当成空树显示。raw 原样带回去，供「导出备份」抢救 */
  | { state: 'corrupt'; board: Board; error: string; raw: unknown }
  /** 存储通道本身没有应答 */
  | { state: 'failed'; board: Board; error: string };

export async function loadBoard(): Promise<BoardLoad> {
  const area = localArea();
  if (!area) return { state: 'ready', board: memory };
  try {
    const bag = await area.get(STORAGE_KEY);
    const raw = bag && (bag as Record<string, unknown>)[STORAGE_KEY];
    if (!raw) return { state: 'empty', board: emptyBoard() };
    const verdict = validateBoard(raw);
    if (verdict.ok) {
      memory = verdict.board;
      return { state: 'ready', board: verdict.board };
    }
    /* 内容在、但认不出是树：board 是空树，但状态仍是 corrupt —— 界面照样说
       「数据没读出来」，而不是「还没收任何东西」。 */
    return { state: 'corrupt', board: verdict.board, error: verdict.error, raw };
  } catch {
    return { state: 'failed', board: emptyBoard(), error: '本机存储这次没有应答' };
  }
}

/** 拿一份能用的树（不关心四态时用：后台、注入层、测试） */
export async function readBoard(): Promise<Board> {
  const result = await loadBoard();
  return result.board;
}

/** 数据四态（原型 states.html §4）：加载中 · 空 · 出错 · 完整 */
export type BoardPhase = 'loading' | 'empty' | 'error' | 'ready';
export interface BoardPhaseInfo { phase: BoardPhase; error: string }

/** 一次读取结果 → 界面该显示哪一态。
 *  「读到了、但树是空的」也算空态（原型 states.html §4 的「还没收任何东西」）——
 *  空不是错误，但仍要给下一步。 */
export function phaseOf(result: BoardLoad): BoardPhaseInfo {
  if (result.state === 'ready') {
    const empty = result.board.domains.length === 0 && Object.keys(result.board.notes).length === 0;
    return { phase: empty ? 'empty' : 'ready', error: '' };
  }
  if (result.state === 'empty') return { phase: 'empty', error: '' };
  return { phase: 'error', error: result.error };
}

export async function writeBoard(board: Board): Promise<void> {
  memory = board;
  const area = localArea();
  if (!area) return;
  await area.set({ [STORAGE_KEY]: board });
}
