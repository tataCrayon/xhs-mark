/* 局部截图：只截视口某一块，够看清排版又不撑爆上下文。
 * node scripts/crop-shot.mjs <page.html> <x,y,w,h> <out.jpg> [viewportWxH]
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/');
const puppeteer = require('puppeteer-core');

const page0 = process.argv[2] || 'prototype/manager.html';
const [x, y, w, h] = (process.argv[3] || '0,0,1440,900').split(',').map(Number);
const out = process.argv[4] || '.shots/crop.jpg';
const [vw, vh] = (process.argv[5] || '1440x900').split('x').map(Number);

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-sandbox']
});
const page = await browser.newPage();
await page.setViewport({ width: vw, height: vh, deviceScaleFactor: 1 });
await page.goto('file:///' + path.resolve(page0).split(path.sep).join('/'), { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts && document.fonts.ready);
fs.mkdirSync(path.dirname(out), { recursive: true });
await page.screenshot({ path: out, type: 'jpeg', quality: 72, clip: { x, y, width: w, height: h } });
console.log('shot', out);
await browser.close();
