/* 临时调试：侧边栏「管理页」→ 全屏工作台链路（跑完即删） */
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE = path.join(ROOT, '.workbuddy', 'tmp-debug-fs');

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

  const side = await browser.newPage();
  await side.goto(`chrome-extension://${extId}/sidepanel/sidepanel.html`, { waitUntil: 'load' });
  await sleep(400);

  const btn = await side.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('管理页'));
    return b ? { found: true, label: b.textContent.trim() } : { found: false, buttons: [...document.querySelectorAll('button')].map(x => x.textContent.trim()).slice(0, 12) };
  });
  console.log('管理页按钮:', JSON.stringify(btn));

  // 点击并观察标签页变化
  await side.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('管理页'));
    b.click();
  });
  await sleep(1500);
  const tabs = await browser.targets().filter(t => t.type() === 'page').map(t => t.url());
  console.log('tabs after click:', JSON.stringify(tabs, null, 1));

  const managerOpened = tabs.some(u => u.includes('manager/manager.html'));
  console.log('manager opened:', managerOpened);

  // 若开了，看看管理页是否正常渲染
  if (managerOpened) {
    const mp = (await browser.pages()).find(p => p.url().includes('manager/manager.html'));
    await mp.waitForFunction(() => document.body.innerText.includes('工作台') || document.body.innerText.includes('收纳箱'), { timeout: 8000 }).catch(() => {});
    const txt = await mp.evaluate(() => document.body.innerText.slice(0, 120));
    console.log('manager text:', JSON.stringify(txt));
  }

  await browser.close();
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
