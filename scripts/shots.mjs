/* 截图小工具：node scripts/shots.mjs prototype/inject.html <outDir> 1440x900,1280x800 */
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire('F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/');
const puppeteer = require('puppeteer-core');

const target = process.argv[2] || 'prototype/inject.html';
const out = process.argv[3] || path.join(process.cwd(), '.shots');
const sizes = (process.argv[4] || '1440x900,1280x800').split(',');

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox']
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const url = 'file:///' + path.resolve(target).split(path.sep).join('/');

for (const size of sizes) {
  const [w, h] = size.split('x').map(Number);
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  const file = path.join(out, `${path.basename(target, '.html')}-${size}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log('shot', file);
}
console.log(JSON.stringify({ errors }));
await browser.close();
