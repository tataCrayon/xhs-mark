/* 红笺 · 三栏可调宽的纯函数门禁（2026-11-23 用户：不同块占比可调）
 *
 * 真源码 import：宽度收敛、存储值净化、CSS 变量输出、拖动位移夹取。
 * 拖动本身与「宽屏才出现分隔条」由浏览器门禁 tests/test-manager.cjs 验证。
 */
import {
  DEFAULT_LAYOUT, LAYOUT_BOUNDS, layoutVars, sanitizeLayout, shiftColumn
} from '../src/shared/layout.ts';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

check('CSS 变量：两栏宽度各自落到 --rn-col-*', (() => {
  const vars = layoutVars({ tree: 400, account: 300 });
  return vars['--rn-col-tree'] === '400px' && vars['--rn-col-account'] === '300px';
})(), JSON.stringify(layoutVars({ tree: 400, account: 300 })));

check('净化：乱值 / 缺值一律回落到默认比例', (() => {
  const a = sanitizeLayout(null);
  const b = sanitizeLayout('nonsense');
  const c = sanitizeLayout({ tree: NaN, account: -5 });
  const d = sanitizeLayout(undefined);
  return [a, b, c, d].every(v =>
    v.tree === DEFAULT_LAYOUT.tree && v.account === DEFAULT_LAYOUT.account);
})(), JSON.stringify(sanitizeLayout({ tree: NaN, account: -5 })));

check('净化：超出区间被夹住，不越界', (() => {
  const wide = sanitizeLayout({ tree: 99999, account: 99999 });
  const tiny = sanitizeLayout({ tree: 10, account: 10 });
  return wide.tree === LAYOUT_BOUNDS.tree[1] && wide.account === LAYOUT_BOUNDS.account[1] &&
    tiny.tree === LAYOUT_BOUNDS.tree[0] && tiny.account === LAYOUT_BOUNDS.account[0];
})(), JSON.stringify([sanitizeLayout({ tree: 99999, account: 99999 }), sanitizeLayout({ tree: 10, account: 10 })]));

check('拖动位移：第一栏变宽，第二栏不动（第三栏自动让位）', (() => {
  const next = shiftColumn({ tree: 360, account: 340 }, 'tree', 60);
  return next.tree === 420 && next.account === 340;
})(), JSON.stringify(shiftColumn({ tree: 360, account: 340 }, 'tree', 60)));

check('拖动位移：到边界就停，不会把栏拖没', (() => {
  const far = shiftColumn({ tree: 360, account: 340 }, 'tree', -9999);
  const far2 = shiftColumn({ tree: 360, account: 340 }, 'account', 9999);
  return far.tree === LAYOUT_BOUNDS.tree[0] && far2.account === LAYOUT_BOUNDS.account[1];
})(), JSON.stringify([shiftColumn({ tree: 360, account: 340 }, 'tree', -9999), shiftColumn({ tree: 360, account: 340 }, 'account', 9999)]));

check('默认比例落在各自允许区间内', (() => {
  const inside = (n, b) => n >= b[0] && n <= b[1];
  return inside(DEFAULT_LAYOUT.tree, LAYOUT_BOUNDS.tree) && inside(DEFAULT_LAYOUT.account, LAYOUT_BOUNDS.account);
})(), JSON.stringify(DEFAULT_LAYOUT));

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 项通过`);
if (failed.length) process.exit(1);
