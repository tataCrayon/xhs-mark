/* 缩略图：六屏各一张小图，用来对着看整体观感（别整屏大图撑爆上下文）。
 * node scripts/redesign-shots.mjs [outDir]
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/');
const puppeteer = require('puppeteer-core');

const out = path.resolve(process.argv[2] || '.shots/redesign');
fs.mkdirSync(out, { recursive: true });

const pages = ['side-panel', 'manager', 'reader', 'inject', 'dialogs', 'states'];

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox']
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));

for (const name of pages) {
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 0.42 });
  const file = 'file:///' + path.resolve('prototype', `${name}.html`).replace(/\\/g, '/');
  await page.goto(file, { waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  const target = path.join(out, `${name}.jpg`);
  await page.screenshot({ path: target, type: 'jpeg', quality: 62 });
  console.log('shot', target);
}
console.log(JSON.stringify({ errors }));
await browser.close();
