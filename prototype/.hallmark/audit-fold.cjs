// Fold behaviour and hit-testing: every visible control must be the topmost element at its
// own centre point (catches a sticky pane or an overlay swallowing clicks).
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

  const occluded = await page.evaluate(() => {
    const bad = [];
    for (const control of document.querySelectorAll('.navigator [data-select], .navigator .node__twisty:not(.node__twisty--leaf), [data-collapse-all]')) {
      const box = control.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      control.scrollIntoView({ block: 'center' });
      const again = control.getBoundingClientRect();
      const hit = document.elementFromPoint(again.left + again.width / 2, again.top + again.height / 2);
      if (!hit || !(hit === control || control.contains(hit))) {
        bad.push({ label: (control.dataset.name || control.textContent || '').trim().slice(0, 16), hit: hit?.className || hit?.tagName || 'null' });
      }
    }
    return bad;
  });

  const state = () => page.evaluate(() => {
    const item = [...document.querySelectorAll('[role="treeitem"]')].find(node => node.dataset.node === '科技领域');
    return {
      twisty: item?.querySelector(':scope > .node > .node__twisty')?.getAttribute('aria-expanded'),
      groupHidden: item?.querySelector(':scope > [role="group"]')?.hidden,
      visibleNotes: [...document.querySelectorAll('[data-note-owner]')].filter(card => !card.hidden).length,
      title: document.querySelector('[data-notes-title]').textContent
    };
  });
  const click = selector => page.evaluate(target => {
    const node = document.querySelector(target);
    if (!node) throw new Error(`missing ${target}`);
    node.click();
  }, selector);

  const steps = [];
  await click('[data-collapse-all]');
  steps.push({ step: 'collapse all', ...(await state()), button: await page.$eval('[data-collapse-all]', node => node.textContent) });
  await click('[data-select][data-name="科技领域"]');
  steps.push({ step: 'select while collapsed', ...(await state()) });
  await click('[data-collapse-all]');
  steps.push({ step: 'expand all', ...(await state()), button: await page.$eval('[data-collapse-all]', node => node.textContent) });

  console.log(JSON.stringify({ occluded, steps, errors }, null, 1));
  await browser.close();
  if (occluded.length || errors.length) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
