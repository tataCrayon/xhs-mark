/* 红笺 · 一键全量验收
 * 用法：npm test
 * 顺序：类型检查 → 构建 → 16 条门禁 → Hallmark 设计体检。任何一步失败即退出 1。
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = {
  ...process.env,
  NODE_PATH: process.env.NODE_PATH || 'F:\\ProgrammingEnvironment\\nvm\\v22.17.0\\node_modules',
  CHROME_PATH: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
};

const steps = [
  ['类型检查',        ['npx.cmd', ['tsc', '--noEmit']]],
  ['构建三入口',      ['npm.cmd', ['run', 'build']]],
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
  ['阅读器行为',      ['node', ['tests/test-reader.cjs']]],
  ['注入层入口位置',  ['node', ['tests/test-content-anchors.cjs']]],
  ['源码红线',        ['node', ['tests/test-invariants.cjs']]],
  ['manifest 白名单', ['node', ['tests/test-manifest.cjs']]],
  ['侧边栏渲染',      ['node', ['tests/test-sidepanel.cjs']]],
  ['真机装载',        ['node', ['tests/verify-live-extension.cjs']]],
  ['真机闭环',        ['node', ['tests/verify-live-flow.cjs']]],
  ['设计体检',        ['node', ['.agents/skills/hallmark/scripts/sloplint.mjs', 'prototype',
                                '--scope', 'app', '--genre', 'modern-minimal', '--render']]]
];

let failed = 0;
for (const [name, [bin, args]] of steps) {
  const r = spawnSync(bin, args, {
    cwd: ROOT, env, encoding: 'utf8', timeout: 300000,
    shell: process.platform === 'win32'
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
