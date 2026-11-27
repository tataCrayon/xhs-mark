/* 临时调试：按扩展 id 找 worker，逐 tab 探针（跑完即删） */
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE = path.join(ROOT, '.workbuddy', 'tmp-debug-worker');
const NOTE_ID = '69d378d0000000001a02abf1';
const NOTE2_ID = '79d378d0000000001b02abf2';
const USER_ID = '5f1a2b3c4d5e6f708192a3b4';
const AVATAR = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

const mkPage = id => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>调试页 ${id} - 小红书</title>
<script>window.__INITIAL_STATE__ = { note: { noteDetailMap: { "${id}": { note: { user: { userId: "${USER_ID}", nickname: "花扑HUAPU", avatar: "${AVATAR}" } }, comments: {}, widgets: {}, seoRobots: {} } } }, user: { userInfo: { userId: "登录用户", nickname: "我" } } };</script>
<style>body{margin:0;font-family:sans-serif}main{padding:24px}h1{font-size:22px}.byline a{color:#222;text-decoration:none}</style></head>
<body><main><h1>调试页 ${id}</h1><div class="byline"><a href="/user/profile/${USER_ID}"><img src="${AVATAR}" width="36" height="36">花扑HUAPU</a></div></main></body></html>`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: false,
    userDataDir: PROFILE,
    ignoreDefaultArgs: ['--disable-extensions', '--disable-component-extensions-with-background-pages'],
    defaultViewport: { width: 1280, height: 900 },
    args: ['--no-first-run', '--no-default-browser-check', '--enable-unsafe-extension-debugging'],
    protocolTimeout: 60000
  });
  const cdp = await browser.target().createCDPSession();
  const loaded = await cdp.send('Extensions.loadUnpacked', { path: EXT });
  const extId = loaded.id;
  console.log('extId:', extId);
  await sleep(1200);

  for (const id of [NOTE_ID, NOTE2_ID]) {
    const p = await browser.newPage();
    await p.setRequestInterception(true);
    p.on('request', req => {
      if (req.url().startsWith('https://www.xiaohongshu.com/')) {
        req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: mkPage(id) });
      } else { req.abort(); }
    });
    await p.goto(`https://www.xiaohongshu.com/explore/${id}`, { waitUntil: 'load', timeout: 20000 });
    await p.waitForFunction(`!!document.getElementById('rednote-root')`, { timeout: 15000 });
    console.log('injected:', id);
  }
  await sleep(800);

  const workerTarget = browser.targets().find(t => t.type() === 'service_worker' && t.url().includes(extId));
  if (!workerTarget) {
    console.error('OUR worker not found; targets:', browser.targets().map(t => t.type() + ' ' + t.url()).join(' | '));
    process.exit(1);
  }
  const wc = await workerTarget.createCDPSession();
  wc.on('Runtime.exceptionThrown', e => console.log('WORKER-ERR:', (e.exceptionDetails.exception && e.exceptionDetails.exception.description) || e.exceptionDetails.text));

  const probe = await wc.send('Runtime.evaluate', {
    expression: `(async () => {
      const tabs = await chrome.tabs.query({ url: ['*://xiaohongshu.com/*', '*://*.xiaohongshu.com/*'] });
      const withTimeout = (p, ms) => Promise.race([
        p.then(r => ({ settled: true, reply: r })),
        new Promise(r => setTimeout(() => r({ settled: false, reply: null }), ms))
      ]);
      const out = [];
      for (const t of tabs) {
        const r = await withTimeout(chrome.tabs.sendMessage(t.id, { type: 'rednote/sweep-page' }), 3000);
        out.push({ id: t.id, url: (t.url || '').slice(-24), ...r });
      }
      return JSON.stringify({ count: tabs.length, out, perms: chrome.runtime.getManifest().permissions });
    })()`,
    awaitPromise: true,
    returnByValue: true
  });
  console.log('per-tab probe:', probe.result.value);

  await browser.close();
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
