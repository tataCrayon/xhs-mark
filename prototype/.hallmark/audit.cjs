/* Prototype checks that read the rendered DOM, not the source files.
 *
 *   set CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe
 *   node prototype/.hallmark/audit.cjs
 *
 * Every check launches headless Chrome against a file:// page and exits non-zero on a real
 * defect. They exist because the prototype's counts, aria state and hierarchy are hand-written:
 * changing one row used to leave the numbers elsewhere lying.
 */
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const audits = [
  ['tags', 'audit-tags.cjs', 'HTML 标签闭合（六屏）'],
  ['tree', 'audit-tree-invariant.cjs', '折叠按钮 / 子分组 / aria-expanded 三者一致'],
  ['counts', 'audit-tree-counts.cjs', '管理页行内计数 = 实际渲染的子行'],
  ['side-counts', 'audit-sidepanel-counts.cjs', '侧边栏分支标注的总数'],
  ['titles', 'audit-titles.cjs', '拼出来的「X 的笔记」标题'],
  ['accounts', 'audit-account-rows.cjs', '账号行计数 = 点击后网格里的笔记数'],
  ['fold', 'audit-fold.cjs', '折叠行为 + 控件是否被遮挡'],
  ['classes', 'audit-classes.cjs', 'HTML 里用到但样式表没定义的类'],
  ['mojibake', 'audit-mojibake.cjs', '文本文件编码是否被破坏']
];

if (!process.env.CHROME_PATH) {
  console.error('CHROME_PATH 未设置，headless 检查会启动失败。');
  process.exit(1);
}

const results = [];
for (const [name, script, what] of audits) {
  const run = spawnSync(process.execPath, [path.join(__dirname, script)], {
    encoding: 'utf8',
    env: process.env,
    maxBuffer: 16 * 1024 * 1024
  });
  const ok = run.status === 0;
  results.push({ name, what, ok });
  const detail = ok ? '' : `\n      ${(run.stdout || run.stderr || '').trim().split('\n').slice(0, 3).join(' ')}`;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(11)} ${what}${detail}`);
}

const failed = results.filter(result => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} 项通过`);
if (failed.length) process.exitCode = 1;
