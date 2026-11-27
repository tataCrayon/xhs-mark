import { createRequire } from 'node:module';
import path from 'node:path';
const require = createRequire('F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/');
const puppeteer = require('puppeteer-core');
const page0 = process.argv[2] || 'prototype/inject.html';
const selector = process.argv[3] || '[data-capture]';
const out = process.argv[4] || '.shots/el.png';
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.goto('file:///' + path.resolve(page0).split(path.sep).join('/'), { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts && document.fonts.ready);
const el = await page.$(selector);
if (!el) { console.log('missing', selector); process.exit(1); }
const box = await el.boundingBox();
console.log(JSON.stringify(box));
await el.screenshot({ path: out });
console.log('shot', out);
await browser.close();
