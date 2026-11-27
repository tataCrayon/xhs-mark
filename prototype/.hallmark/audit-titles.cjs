// Checks the strings the manager builds at runtime: page titles, hints and counts.
const { createRequire } = require('node:module');
const path = require('node:path');
const puppeteer = createRequire(process.env.PUPPETEER_ROOT || 'F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/')('puppeteer-core');

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto('file:///' + path.resolve('prototype', 'manager.html').replace(/\\/g, '/'), { waitUntil: 'networkidle0' });

  const titles = [];
  const names = await page.$$eval('[data-select][data-name]', nodes => nodes.map(node => node.dataset.name));
  for (const name of names) {
    await page.evaluate(target => {
      let item = document.querySelector(`[data-select][data-name="${target}"]`).closest('[role="treeitem"]');
      for (let parent = item?.parentElement?.closest('[role="treeitem"]'); parent; parent = parent.parentElement?.closest('[role="treeitem"]')) {
        const group = parent.querySelector(':scope > [role="group"]');
        const twisty = parent.querySelector(':scope > .node > .node__twisty');
        if (group && group.hidden) {
          group.hidden = false;
          parent.setAttribute('aria-expanded', 'true');
          twisty?.setAttribute('aria-expanded', 'true');
        }
      }
      document.querySelector(`[data-select][data-name="${target}"]`).click();
    }, name);
    titles.push({ name, title: await page.$eval('[data-notes-title]', node => node.textContent) });
  }

  const doubled = titles.filter(entry => entry.title.includes('的的'));
  console.log(JSON.stringify({ titles, doubled }, null, 1));
  await browser.close();
  if (doubled.length) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
