/* 小图探针：只截某个元素，压成 jpeg，避免整屏大图把上下文撑爆。
 * node scripts/shot-panel.mjs prototype/inject.html "[data-capture]" .shots/panel-now.jpg [quality]
 */
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire('F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/');
const puppeteer = require('puppeteer-core');

const page0 = process.argv[2] || 'prototype/inject.html';
const selector = process.argv[3] || '[data-capture]';
const out = process.argv[4] || '.shots/panel-now.jpg';
const quality = Number(process.argv[5] || 55);

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox']
});
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await page.goto('file:///' + path.resolve(page0).split(path.sep).join('/'), { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts && document.fonts.ready);
const el = await page.$(selector);
if (!el) { console.log('missing', selector); process.exit(1); }
const box = await el.boundingBox();
await el.screenshot({ path: out, type: 'jpeg', quality });
console.log(JSON.stringify({ selector, box }));
await browser.close();
