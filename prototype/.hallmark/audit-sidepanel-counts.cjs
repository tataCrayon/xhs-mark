// Checks that every counted branch label in the side panel equals the number of note rows
// it actually contains, so the tree can never advertise a total its branches don't add up to.
const { createRequire } = require('node:module');
const path = require('node:path');
const puppeteer = createRequire(process.env.PUPPETEER_ROOT || 'F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/')('puppeteer-core');

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.goto('file:///' + path.resolve('prototype', 'side-panel.html').replace(/\\/g, '/'), { waitUntil: 'networkidle0' });

  const rows = await page.evaluate(() => {
    const out = [];
    const walk = (list, depth) => {
      for (const item of list.querySelectorAll(':scope > li')) {
        const row = item.querySelector(':scope > .node');
        const group = item.querySelector(':scope > [role="group"]');
        const countText = row?.querySelector('.node__count')?.textContent || '';
        const parsed = /(\d+)\s*篇/.exec(countText);
        out.push({
          depth,
          kind: row?.className.replace(/^node node--/, '').split(' ')[0] || '?',
          name: row?.querySelector('.node__name')?.textContent.trim() || row?.querySelector('.node__id')?.textContent.trim() || '',
          declared: parsed ? Number(parsed[1]) : null,
          notes: group ? group.querySelectorAll('.node--note').length : 0
        });
        if (group) walk(group, depth + 1);
      }
    };
    walk(document.querySelector('.panel__tree .tree'), 0);
    return out;
  });

  const counted = rows.filter(row => row.declared !== null && row.kind !== 'note');
  const mismatches = counted
    .map(row => ({ name: row.name, kind: row.kind, declared: row.declared, notes: row.notes }))
    .filter(row => row.declared !== row.notes);

  console.log(JSON.stringify({ rows: rows.length, counted: counted.length, mismatches, all: counted }, null, 1));
  await browser.close();
  if (mismatches.length) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
