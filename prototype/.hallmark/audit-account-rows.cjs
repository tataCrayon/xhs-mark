// Clicks each account row by its unique data-path (花扑Huapu hangs under two directions)
// and checks that the visible note count equals the row's own count.
const { createRequire } = require('node:module');
const path = require('node:path');
const puppeteer = createRequire(process.env.PUPPETEER_ROOT || 'F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/')('puppeteer-core');

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('file:///' + path.resolve('prototype', 'manager.html').replace(/\\/g, '/'), { waitUntil: 'networkidle0' });

  const paths = await page.$$eval('[data-select="account"]', nodes => nodes.map(node => node.dataset.path));
  const results = [];
  for (const target of paths) {
    const result = await page.evaluate(rowPath => {
      const button = [...document.querySelectorAll('[data-select="account"]')].find(node => node.dataset.path === rowPath);
      for (let parent = button.closest('[role="treeitem"]')?.parentElement?.closest('[role="treeitem"]'); parent; parent = parent.parentElement?.closest('[role="treeitem"]')) {
        const group = parent.querySelector(':scope > [role="group"]');
        if (group && group.hidden) {
          group.hidden = false;
          parent.setAttribute('aria-expanded', 'true');
          parent.querySelector(':scope > .node > .node__twisty')?.setAttribute('aria-expanded', 'true');
        }
      }
      button.click();
      return {
        path: rowPath,
        declared: Number(button.dataset.count),
        visible: [...document.querySelectorAll('[data-note-owner]')].filter(card => !card.hidden).length,
        title: document.querySelector('[data-notes-title]').textContent
      };
    }, target);
    results.push({ ...result, ok: result.declared === result.visible });
  }

  console.log(JSON.stringify({ results, failures: results.filter(item => !item.ok), errors }, null, 1));
  await browser.close();
  if (results.some(item => !item.ok) || errors.length) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
