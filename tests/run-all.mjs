/* 红笺 · 一键全量验收
 * 用法：npm test
 * 顺序：类型检查 → 构建 → 20 条门禁 → Hallmark 设计体检。任何一步失败即退出 1。
 *
 * 换机器也能跑（2026-11-30）：以前跑不起来只因为环境里缺三样东西 ——
 *   puppeteer-core（现在写进 devDependencies，npm install 就有）、CHROME_PATH、
 *   以及 Windows 上要用 npm.cmd / npx.cmd 而不是 npm / npx。
 * 这里自动探：
 *   - CHROME_PATH 没设就按平台常见安装位置找一遍（Windows / macOS / Linux）；
 *   - 有本地 node_modules/puppeteer-core 就不需要 NODE_PATH 了，仍然兼容旧的全局安装。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const npmBin = isWin ? 'npm.cmd' : 'npm';
const npxBin = isWin ? 'npx.cmd' : 'npx';

/** 找 Chrome：先看环境变量，再按平台常见位置，最后看系统 PATH */
function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = isWin
    ? [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
    ]
    : process.platform === 'darwin'
      ? [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Chromium.app/Contents/MacOS/Chromium',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
      ]
      : ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  for (const c of candidates) {
    try { if (c && fs.existsSync(c)) return c; } catch { /* 忽略探测失败 */ }
  }
  /* 退一步：让 puppeteer 自己去 PATH 里找，这里只是不给一个错的绝对路径 */
  return isWin ? 'chrome.exe' : 'google-chrome';
}

const env = {
  ...process.env,
  NODE_PATH: process.env.NODE_PATH
    || path.join(ROOT, 'node_modules')          // 本地装了就用自己的
    || '',
  CHROME_PATH: findChrome()
};
if (!fs.existsSync(path.join(ROOT, 'node_modules', 'puppeteer-core')) && !process.env.NODE_PATH) {
  console.log('提示：没找到 puppeteer-core —— 先跑 `npm install`（它已列在 devDependencies）。');
}

const steps = [
  ['类型检查',        [npxBin, ['tsc', '--noEmit']]],
  ['构建三入口',      [npmBin, ['run', 'build']]],
  ['原型结构',        ['node', ['prototype/.hallmark/audit.cjs']]],
  ['管理页交互',      ['node', ['prototype/.hallmark/test-manage.cjs']]],
  ['多屏交互',        ['node', ['prototype/.hallmark/test-screens.cjs']]],
  ['probe 自检',      ['node', ['prototype/.hallmark/test-probe.cjs']]],
  ['probe 零副作用',  ['node', ['prototype/.hallmark/test-probe-safety.cjs']]],
  ['身份契约',        ['node', ['prototype/.hallmark/test-identity.cjs']]],
  ['L2/D5 契约',      ['node', ['prototype/.hallmark/test-l2-contract.cjs']]],
  ['T2 判据行为',     ['node', ['--experimental-strip-types', 'tests/test-extract.mjs']]],
  ['运行链路行为',    ['node', ['--experimental-strip-types', 'tests/test-runtime.mjs']]],
  ['管理页行为',      ['node', ['tests/test-manager.cjs']]],
  ['三栏宽度行为',    ['node', ['--experimental-strip-types', 'tests/test-columns.mjs']]],
  ['管理页阅读视图',  ['node', ['tests/test-readview.cjs']]],
  ['注入层入口位置',  ['node', ['tests/test-content-anchors.cjs']]],
  ['源码红线',        ['node', ['tests/test-invariants.cjs']]],
  ['manifest 白名单', ['node', ['tests/test-manifest.cjs']]],
  ['侧边栏渲染',      ['node', ['tests/test-sidepanel.cjs']]],
  ['真机装载',        ['node', ['tests/verify-live-extension.cjs']]],
  ['真机闭环',        ['node', ['tests/verify-live-flow.cjs']]],
  ['设计体检',        ['node', ['.agents/skills/hallmark/scripts/sloplint.mjs', 'prototype',
                                '--scope', 'app', '--genre', 'modern-minimal', '--render']]]
];

console.log(`Chrome：${env.CHROME_PATH}`);
let failed = 0;
for (const [name, [bin, args]] of steps) {
  const r = spawnSync(bin, args, {
    cwd: ROOT, env, encoding: 'utf8', timeout: 300000,
    shell: isWin
  });
  const out = ((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/).filter(Boolean);
  const tail = out.slice(-1)[0] || '(无输出)';
  const ok = r.status === 0;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(16)} ${tail.slice(0, 120)}`);
  if (!ok) {
    failed += 1;
    for (const line of out.filter(l => /^FAIL|FATAL|error/i.test(l)).slice(0, 6)) {
      console.log(`        ${line.slice(0, 180)}`);
    }
  }
}
console.log(`\n全量验收：${steps.length - failed}/${steps.length} 通过`);
process.exit(failed ? 1 : 0);
