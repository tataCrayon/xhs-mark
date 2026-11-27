/* 红笺 · LRU 底栏（M7，管理页与侧边栏共用）
 *
 * 展示「活跃小红书标签页 / 上限」，按一下就休眠最久未看的。
 * 状态与执行都走 worker（消息协议 MSG.LRU_STATUS / LRU_RUN），
 * 扩展通道不可用（file:// 预览、自动化测试）时整条不渲染，不报错。
 */
import React, { useEffect, useState } from 'react';
import { MSG, type LruStatusReply } from './messages';

type RuntimeLike = { sendMessage?: (message: unknown) => Promise<unknown> };

function workerRuntime(): RuntimeLike | null {
  const c = (globalThis as unknown as { chrome?: { runtime?: RuntimeLike } }).chrome;
  return c?.runtime ?? null;
}

async function askWorker(type: string, settings?: { enabled?: boolean; threshold?: number }): Promise<LruStatusReply | null> {
  const rt = workerRuntime();
  if (!rt || typeof rt.sendMessage !== 'function') return null;
  try {
    const message = settings === undefined ? { type } : { type, settings };
    const reply = await rt.sendMessage(message) as LruStatusReply | undefined;
    return reply && reply.ok ? reply : null;
  } catch {
    return null;
  }
}

export function LruBar(): React.ReactElement | null {
  const [status, setStatus] = useState<LruStatusReply | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState('');

  useEffect(() => {
    void askWorker(MSG.LRU_STATUS).then(next => { if (next) setStatus(next); });
  }, []);

  const run = async (): Promise<void> => {
    setBusy(true);
    const next = await askWorker(MSG.LRU_RUN);
    setBusy(false);
    if (!next) return;
    setStatus(next);
    setFlash(next.discardedCount > 0
      ? `刚休眠了 ${next.discardedCount} 个标签页，页面状态还在，点开就能唤醒。`
      : '都在上限之内，没有需要休眠的。');
  };

  const patchSettings = async (patch: { enabled?: boolean; threshold?: number }): Promise<void> => {
    setBusy(true);
    const next = await askWorker(MSG.LRU_SET, patch);
    setBusy(false);
    if (!next) return;
    setStatus(next);
    setFlash('');
  };

  if (!status) return null;
  const ratio = status.threshold > 0 ? Math.min(1, status.active / status.threshold) : 0;
  const over = status.active > status.threshold;

  return (
    <div className="rn-lru" data-lru-bar>
      <span className="rn-lru__label" data-lru-count>
        活跃标签页 {status.active} / 上限 {status.threshold}
      </span>
      <span
        className={`rn-lru__meter${over ? ' is-full' : ''}`}
        role="img"
        aria-label={`活跃标签页 ${status.active} 个，上限 ${status.threshold} 个`}
      >
        <span style={{ width: `${Math.round(ratio * 100)}%` }} />
      </span>
      {flash && <span data-lru-flash>{flash}</span>}
      <select
        className="rn-input"
        style={{ width: 76, minHeight: 28, flex: 'none' }}
        aria-label="活跃标签页上限"
        data-lru-threshold
        value={status.threshold}
        disabled={busy}
        onChange={e => { void patchSettings({ threshold: Number(e.target.value) }); }}
      >
        {[10, 15, 20, 30].map(n => <option key={n} value={n}>{n} 个</option>)}
      </select>
      <button
        className={`rn-chip${status.enabled ? ' is-on' : ''}`}
        type="button"
        aria-pressed={status.enabled}
        data-lru-toggle
        disabled={busy}
        onClick={() => { void patchSettings({ enabled: !status.enabled }); }}
      >自动休眠{status.enabled ? ' 开' : ' 关'}</button>
      <button
        className="rn-btn rn-btn--quiet rn-btn--tiny"
        type="button"
        disabled={busy || !status.enabled}
        data-lru-run
        onClick={() => { void run(); }}
      >
        {busy ? '正在处理…' : '休眠最久未用的'}
      </button>
    </div>
  );
}
