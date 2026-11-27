// Smoke test: all six prototype pages must load with no page errors, console errors,
// or failed requests. Manager's interactive controls are exercised through DOM clicks
// (element.click()) so the result does not depend on scroll position or occlusion.
const { createRequire } = require('node:module');
const path = require('node:path');
const puppeteer = createRequire(process.env.PUPPETEER_ROOT || 'F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/')('puppeteer-core');

const pages = ['side-panel.html', 'manager.html', 'reader.html', 'inject.html', 'dialogs.html', 'states.html'];
const managerSteps = [
  ['[data-select][data-name="串珠领域"]', 'select domain'],
  ['[data-collapse-all]', 'collapse all'],
  ['[data-collapse-all]', 'expand all'],
  ['.node__twisty:not(.node__twisty--leaf)', 'toggle first twisty']
];

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  const results = [];
  for (const file of pages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(`pageerror: ${error.message}`));
    page.on('console', message => { if (message.type() === 'error') errors.push(`console: ${message.text()}`); });
    page.on('requestfailed', request => errors.push(`requestfailed: ${request.url().split('/').pop()}`));
    await page.goto('file:///' + path.resolve(__dirname, '..', file).replace(/\\/g, '/'), { waitUntil: 'networkidle0' });

    const done = [];
    if (file === 'manager.html') {
      for (const [selector, label] of managerSteps) {
        const outcome = await page.evaluate(target => {
          const node = document.querySelector(target);
          if (!node) return 'missing';
          node.click();
          return 'clicked';
        }, selector);
        done.push(`${label}: ${outcome}`);
        if (outcome !== 'clicked') errors.push(`step ${label} -> ${outcome}`);
      }
    }

    results.push({ file, errors, steps: done });
    await page.close();
  }

  const failed = results.filter(result => result.errors.length);
  console.log(JSON.stringify({ pages: results.length, failed: failed.length, results }, null, 1));
  await browser.close();
  if (failed.length) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
