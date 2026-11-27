// Tree invariant: a row's twisty and its child group must exist together.
// Also checks aria-expanded on the row matches its group's visibility, that every row can be
// reached by keyboard, and that the tree keeps exactly one tab stop (the roving-focus contract:
// every row is focusable, only one is tabbable — otherwise Tab walks 27 buttons).
const { createRequire } = require('node:module');
const path = require('node:path');
const puppeteer = createRequire(process.env.PUPPETEER_ROOT || 'F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/')('puppeteer-core');

const pages = ['side-panel.html', 'manager.html'];

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  const report = {};
  for (const file of pages) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('file:///' + path.resolve('prototype', file).replace(/\\/g, '/'), { waitUntil: 'networkidle0' });
    report[file] = await page.evaluate(() => {
      const problems = [];
      for (const tree of document.querySelectorAll('[role="tree"]')) {
        let tabStops = 0;
        for (const item of tree.querySelectorAll('[role="treeitem"]')) {
          const row = item.querySelector(':scope > .node');
          const twisty = row?.querySelector(':scope > .node__twisty');
          const group = item.querySelector(':scope > [role="group"]');
          const label = (row?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 20);
          const isLeafTwisty = twisty?.classList.contains('node__twisty--leaf');
          if (group && (!twisty || isLeafTwisty)) problems.push(`has children but no real twisty: ${label}`);
          if (!group && twisty && !isLeafTwisty) problems.push(`has twisty but no children: ${label}`);
          if (group && item.getAttribute('aria-expanded') === null) problems.push(`missing aria-expanded on row: ${label}`);
          const rowExpanded = item.getAttribute('aria-expanded');
          if (group && rowExpanded !== null && (rowExpanded === 'true') === group.hidden) {
            problems.push(`aria-expanded=${rowExpanded} contradicts hidden=${group.hidden}: ${label}`);
          }
          if (group && twisty && twisty.getAttribute('aria-expanded') !== rowExpanded) {
            problems.push(`twisty/row aria-expanded disagree (${twisty.getAttribute('aria-expanded')} vs ${rowExpanded}): ${label}`);
          }
          // Focusable, not necessarily tabbable: the roving tabIndex sets -1 on every row but one.
          const focusable = [...item.querySelectorAll('button, a[href], input')]
            .filter(node => !node.disabled && node.getAttribute('aria-hidden') !== 'true');
          if (!focusable.length) problems.push(`no focusable control in row: ${label}`);
          tabStops += focusable.filter(node => node.tabIndex >= 0).length;
        }
        if (tabStops !== 1) problems.push(`tree has ${tabStops} tab stops, expected exactly 1`);
      }
      return { problems, counts: { trees: document.querySelectorAll('[role="tree"]').length, items: document.querySelectorAll('[role="treeitem"]').length } };
    });
    report[file].errors = errors;
    await page.close();
  }
  console.log(JSON.stringify(report, null, 1));
  await browser.close();
  const failed = Object.values(report).some(entry => entry.problems.length || entry.errors.length);
  if (failed) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
