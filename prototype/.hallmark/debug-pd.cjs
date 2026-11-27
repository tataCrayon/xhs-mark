/* 临时调试：谁在 preventDefault 拦掉 radio 默认行为（跑完即删） */
const path = require('path');
const puppeteer = require('puppeteer-core');
const ROOT = path.resolve(__dirname, '..', '..');
const url = file => 'file:///' + path.join(ROOT, 'prototype', file).split(path.sep).join('/');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('pageerror', e => console.log('PAGEERROR:', e.message));
  await page.evaluateOnNewDocument(() => {
    window.__pdLog = [];
    const orig = Event.prototype.preventDefault;
    Event.prototype.preventDefault = function () {
      const t = this.target;
      window.__pdLog.push('PD ' + (t && t.tagName) + '.' + ((t && t.className) || '').toString().slice(0, 24) +
        ' ← ' + (new Error().stack.split('\n')[2] || '').trim().slice(0, 120));
      return orig.call(this);
    };
  });
  await page.goto(url('inject.html'), { waitUntil: 'networkidle0' });

  await page.evaluate(() => [...document.querySelectorAll('input[name="pick"]')]
    .find(input => input.value.includes('青瓷杂货')).click());
  const checked = await page.evaluate(() =>
    [...document.querySelectorAll('input[name="pick"]')].map(i => i.checked).join(','));
  console.log('pick checked:', checked);
  console.log('PD log:', JSON.stringify(await page.evaluate(() => window.__pdLog), null, 1));
  await browser.close();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
