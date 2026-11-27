/* 临时调试：管理页搜索收窄（跑完即删） */
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const PAGE = path.join(ROOT, 'extension', 'manager', 'manager.html');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const seedBoard = {
  version: 1,
  domains: [{ id: 'd1', name: '串珠领域', createdAt: 1, directions: [{ id: 'r1', name: '做手链的', createdAt: 1, accounts: [
    { id: 'a1', name: '花扑HUAPU', avatar: '', noteIds: ['n1', 'n2', 'n3'], createdAt: 1, annotation: '值得长期跟' },
    { id: 'a2', name: '白玉小铺', avatar: '', noteIds: ['n4'], createdAt: 1 }
  ] }] }],
  notes: {
    n1: { id: 'n1', title: '安静的蓝调色 淡淡的天空蓝', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '配色参考', tags: ['蓝色'], savedAt: 100, tabTitle: 't1', href: 'h1' },
    n2: { id: 'n2', title: '素银叠戴的两种戴法', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '', tags: [], savedAt: 200, tabTitle: 't2', href: 'h2' },
    n3: { id: 'n3', title: '和田白玉配绳收尾', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '照抄这个收尾', tags: ['蓝色', '待复刻'], savedAt: 300, tabTitle: 't3', href: 'h3' },
    n4: { id: 'n4', title: '白玉珠串的日常搭配', accountId: 'a2', accountName: '白玉小铺', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '', tags: [], savedAt: 400, tabTitle: 't4', href: 'h4' }
  },
  lastPath: null
};

const seedInbox = { version: 1, items: [], dismissed: [] };

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files']
  });
  const page = await browser.newPage();
  page.on('pageerror', e => console.log('PAGE-ERR:', e.message));
  await page.evaluateOnNewDocument((b, i) => {
    window.chrome = {
      runtime: { id: 'test', getManifest: () => ({ version: '0.0.1' }), onMessage: { addListener: () => {} }, sendMessage: () => Promise.resolve(undefined) },
      storage: { local: { get: async k => (k === 'rednote.board.v1' ? { 'rednote.board.v1': b } : k === 'rednote.inbox.v1' ? { 'rednote.inbox.v1': i } : {}), set: async () => {} }, onChanged: { addListener: () => {} } },
      tabs: { create: () => {} }
    };
  }, seedBoard, seedInbox);
  await page.goto('file:///' + PAGE.split(path.sep).join('/'), { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('[data-note-grid] .rn-card'), { timeout: 5000 });
  await page.focus('.rn-search input');
  await page.keyboard.sendCharacter('白');
  await new Promise(r => setTimeout(r, 200));
  console.log('after 白:', await page.evaluate(() => document.querySelector('.rn-search input').value));
  await page.keyboard.sendCharacter('玉');
  await new Promise(r => setTimeout(r, 200));
  console.log('after 玉:', await page.evaluate(() => document.querySelector('.rn-search input').value));
  await new Promise(r => setTimeout(r, 500));
  const state = await page.evaluate(() => ({
    cards: document.querySelectorAll('[data-note-grid] .rn-card').length,
    value: document.querySelector('.rn-search input').value,
    bodyHasErr: document.body.innerText.slice(0, 200)
  }));
  console.log(JSON.stringify(state, null, 1));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
