/* 临时：探针查头像圆点渲染状态（跑完即删） */
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE = path.join(ROOT, '.workbuddy', 'tmp-debug-avatar');

const seedInbox = {
  version: 1,
  items: [
    { id: 'n1', kind: 'note', title: '草稿里的水晶笔记', href: 'https://www.xiaohongshu.com/explore/n1', authorName: '', authorId: '', avatar: '', suggest: '串珠领域', sweptAt: 100 },
    { id: 'a2', kind: 'profile', title: '主页 · 白玉小铺 - 小红书', href: 'https://www.xiaohongshu.com/user/profile/a2', authorName: '', authorId: '', avatar: '', suggest: '传统消费', sweptAt: 200 }
  ],
  dismissed: []
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: false,
    userDataDir: PROFILE,
    ignoreDefaultArgs: ['--disable-extensions', '--disable-component-extensions-with-background-pages'],
    defaultViewport: { width: 1440, height: 900 },
    args: ['--no-first-run', '--no-default-browser-check', '--enable-unsafe-extension-debugging'],
    protocolTimeout: 60000
  });
  const cdp = await browser.target().createCDPSession();
  const loaded = await cdp.send('Extensions.loadUnpacked', { path: EXT });
  const extId = loaded.id;
  await sleep(1000);

  const mgr = await browser.newPage();
  await mgr.evaluateOnNewDocument((b, i) => {
    window.chrome = {
      runtime: { id: 'debug', getManifest: () => ({ version: '0.2.4' }), onMessage: { addListener: () => {} }, sendMessage: () => new Promise(() => {}) },
      storage: { local: { get: async k => (k === 'rednote.inbox.v1' ? { 'rednote.inbox.v1': i } : {}), set: async () => {} }, onChanged: { addListener: () => {} } },
      tabs: { create: () => {} }
    };
  }, null, seedInbox);
  await mgr.setViewport({ width: 1440, height: 900 });
  await mgr.goto(`chrome-extension://${extId}/manager/manager.html?inbox=1`, { waitUntil: 'load' });
  await sleep(400);
  await mgr.evaluate(() => document.querySelector('[data-inbox-tab]').click());
  await sleep(400);

  const probe = await mgr.evaluate(() => {
    const card = document.querySelector('[data-inbox-item]');
    const avatar = card.querySelector('.rn-avatar-fallback');
    if (!avatar) return { present: false };
    const r = avatar.getBoundingClientRect();
    const cs = getComputedStyle(avatar);
    const cardR = card.getBoundingClientRect();
    return {
      present: true,
      char: avatar.textContent,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      cardX: Math.round(cardR.x), cardW: Math.round(cardR.width),
      display: cs.display,
      bg: cs.backgroundColor,
      text: card.innerText.slice(0, 80)
    };
  });
  console.log(JSON.stringify(probe, null, 1));
  await browser.close();
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
