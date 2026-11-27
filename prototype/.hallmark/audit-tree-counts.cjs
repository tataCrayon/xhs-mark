// Cross-checks each tree row's declared count against the children it actually renders (DOM, not regex),
// and against the note sample data on the page.
const { createRequire } = require('node:module');
const path = require('node:path');
const puppeteer = createRequire(process.env.PUPPETEER_ROOT || 'F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/')('puppeteer-core');

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.goto('file:///' + path.resolve('prototype', 'manager.html').replace(/\\/g, '/'), { waitUntil: 'networkidle0' });

  const report = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('[data-note-owner]')].map(card => ({
      owner: card.dataset.noteOwner,
      domain: card.dataset.noteDomain,
      direction: card.dataset.noteDirection
    }));

    const tallies = { owner: {}, direction: {}, domain: {} };
    for (const card of cards) {
      tallies.owner[card.owner] = (tallies.owner[card.owner] || 0) + 1;
      const directionKey = `${card.domain} / ${card.direction}`;
      tallies.direction[directionKey] = (tallies.direction[directionKey] || 0) + 1;
      tallies.domain[card.domain] = (tallies.domain[card.domain] || 0) + 1;
    }

    const rows = [...document.querySelectorAll('[data-select][data-count]')].map(button => {
      const type = button.dataset.select;
      const name = button.dataset.name;
      const path = button.dataset.path || name;
      const [domain, direction] = path.split(' / ');
      const actual = type === 'domain' ? (tallies.domain[name] || 0)
        : type === 'direction' ? (tallies.direction[`${domain} / ${direction}`] || 0)
        : 0; // account totals are checked against rendered children below
      if (type === 'account') return null;
      return { type, name, declared: Number(button.dataset.count), fromCards: actual, ok: Number(button.dataset.count) === actual };
    }).filter(Boolean);

    const rendered = [...document.querySelectorAll('[role="treeitem"]')].map(item => {
      const row = item.querySelector(':scope > .node');
      const button = row?.querySelector('[data-select]');
      if (!button || button.dataset.select !== 'account') return null;
      const group = item.querySelector(':scope > [role="group"]');
      const notes = group ? group.querySelectorAll(':scope > li > .node--note').length : 0;
      return { name: button.dataset.name, declared: Number(button.dataset.count), renderedNotes: notes };
    }).filter(Boolean);

    return {
      cards: cards.length,
      countMismatches: rows.filter(row => !row.ok),
      renderedMismatches: rendered.filter(row => row.declared !== row.renderedNotes)
    };
  });

  console.log(JSON.stringify(report, null, 1));
  await browser.close();
  if (report.countMismatches.length || report.renderedMismatches.length) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
