/* 探测脚本的「零副作用」验证 —— 这是合规红线里最容易说空话的一条，所以做成可执行的。
 *
 * 命题：probe-xhs.js 在真实小红书店上跑，对平台而言应当**不可见**。
 * 不可见 = 不发请求、不改 DOM、不写存储、不跳转、不点击。
 * 这四条都能测，所以不靠"我保证"，靠断言：
 *
 *   A. 静态扫描  源码里不许出现 fetch / XHR / chrome.* / storage / timer / click / createElement
 *   B. 运行期    Puppeteer 挂 request 监听，跑一次探测，**发出的请求数必须为 0**
 *   C. 运行期    MutationObserver 盯着 documentElement，**变更数必须为 0**
 *   D. 运行期    localStorage / sessionStorage / 标题 / URL 前后必须一致
 *
 * 这四个断言就是"账号不会因为探测被污染"的物理证据 —— 因为服务端收不到任何东西。
 */
const { createRequire } = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const puppeteer = createRequire(process.env.PUPPETEER_ROOT || 'F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/')('puppeteer-core');

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ← ${JSON.stringify(detail)}`}`);
}

/* ---------- A · 静态扫描 ---------- */

// 只扫代码，先剥掉注释和字符串，避免"文档里提到 fetch"这种误报。
function codeOnly(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
    .replace(/'(?:[^'\\]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""')
    .replace(/`(?:[^`\\]|\\.)*`/g, '``');
}

const FORBIDDEN = [
  [/\bfetch\s*\(/, 'fetch()'],
  [/XMLHttpRequest/, 'XMLHttpRequest'],
  [/new\s+WebSocket/, 'WebSocket'],
  [/sendBeacon/, 'sendBeacon'],
  [/\bchrome\s*\./, 'chrome.* API'],
  [/localStorage|sessionStorage|indexedDB/, '浏览器存储'],
  [/setInterval|setTimeout|requestIdleCallback/, '定时器'],
  [/\.click\s*\(|dispatchEvent/, '模拟点击/事件'],
  [/createElement|appendChild|insertBefore|replaceChild|innerHTML\s*=|outerHTML\s*=/, '改 DOM'],
  [/window\.open|location\.(href\s*=|assign|replace)/, '跳转'],
  [/document\.cookie/, 'Cookie'],
  [/\beval\s*\(|new\s+Function/, '动态执行']
];

(async () => {
  const source = fs.readFileSync(path.join(__dirname, 'probe-xhs.js'), 'utf8');
  const code = codeOnly(source);

  const hits = FORBIDDEN.filter(([pattern]) => pattern.test(code)).map(([, label]) => label);
  check('静态：探测脚本不含任何联网 / 存储 / 定时 / 点击 / 改 DOM 调用', hits.length === 0, hits);

  // 反向验证静态扫描本身有效：故意喂一段违规代码，必须被抓出来。
  const planted = codeOnly('const x = await fetch("/api/note"); localStorage.setItem("a", 1);');
  const caught = FORBIDDEN.filter(([pattern]) => pattern.test(planted)).length;
  check('静态：扫描器能把违规代码抓出来（防止它形同虚设）', caught >= 2, caught);

  /* ---------- B/C/D · 运行期 ---------- */

  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const requests = [];
  const errors = [];
  page.on('request', request => requests.push(request.url()));
  page.on('pageerror', error => errors.push(error.message));

  const fixture = 'file:///' + path.resolve(__dirname, 'fixtures', 'xhs-note-mock.html').replace(/\\/g, '/');
  await page.goto(fixture, { waitUntil: 'networkidle0' });

  // 先埋好观察器，再跑探测：差值即探测造成的副作用。
  const before = await page.evaluate(() => {
    window.__mutations = [];
    window.__observer = new MutationObserver(list => {
      for (const record of list) window.__mutations.push(record.type);
    });
    window.__observer.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true, characterData: true
    });
    return {
      title: document.title,
      url: location.href,
      local: localStorage.length,
      session: sessionStorage.length,
      nodes: document.getElementsByTagName('*').length
    };
  });

  requests.length = 0;                     // 只统计"探测期间"的请求，不算页面自身加载

  const report = await page.evaluate(source);

  const after = await page.evaluate(() => {
    window.__observer.disconnect();
    return {
      title: document.title,
      url: location.href,
      local: localStorage.length,
      session: sessionStorage.length,
      nodes: document.getElementsByTagName('*').length,
      mutations: window.__mutations.length
    };
  });

  const duringRequests = requests.filter(url => !url.startsWith('data:'));
  check('运行期：探测期间对外请求数 = 0（服务端收不到任何东西）', duringRequests.length === 0, duringRequests);
  check('运行期：DOM 变更数 = 0（连一个属性都没碰）', after.mutations === 0, after.mutations);
  check('运行期：节点数不变', after.nodes === before.nodes, { before: before.nodes, after: after.nodes });
  check('运行期：没写任何存储', after.local === before.local && after.session === before.session,
    { before: [before.local, before.session], after: [after.local, after.session] });
  check('运行期：不跳转、不改标题', after.url === before.url && after.title === before.title,
    { before: [before.url, before.title], after: [after.url, after.title] });
  // fixture 是 file:// 打开的，`kind` 只能是 other —— 有意义的断言是"它确实认出了字段"，
  // 而不是"它猜对了 URL 规则"。
  check('运行期：探测本身有产出（不是空跑一遍什么都没做）',
    report && report.fields.nickname.confidence === 'high'
    && report.fields.userId.confidence === 'high'
    && /DOM-first/.test(report.verdict), report && report.verdict);
  check('运行期：无运行时错误', errors.length === 0, errors.slice(0, 3));

  await browser.close();

  const failed = results.filter(result => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 项通过`);
  if (failed.length) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
