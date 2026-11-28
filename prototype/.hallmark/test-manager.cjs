const { createRequire } = require('node:module');
const path = require('node:path');
const requireGlobal = createRequire('F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/');
const puppeteer = requireGlobal('puppeteer-core');

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const here = path.dirname(__dirname.replace(/\\/g, '/'));
  await page.goto(`file:///${path.join(here, 'manager.html').replace(/\\/g, '/')}`);

  const visibleCount = () => page.$$eval('[data-note-owner]', elements => elements.filter(element => !element.hidden).length);
  const initial = await visibleCount();

  // Select a collapsed branch by its name: the branch must open and the detail must follow.
  await page.click('[data-select][data-name="科技领域"]');
  const openedBranch = await page.evaluate(() => {
    const item = [...document.querySelectorAll('[role="treeitem"]')].find(node => node.dataset.node === '科技领域');
    return { expanded: item.querySelector('.node__twisty').getAttribute('aria-expanded'), groupHidden: item.querySelector('[role="group"]').hidden };
  });

  await page.click('[data-select][data-name="科技观察"]');
  const account = {
    title: await page.$eval('[data-notes-title]', element => element.textContent),
    profile: await page.$eval('[data-account-name]', element => element.textContent),
    visible: await visibleCount()
  };

  await page.click('[data-select][data-name="串珠领域"]');
  const domain = {
    title: await page.$eval('[data-notes-title]', element => element.textContent),
    panelHidden: await page.$eval('[data-account-panel]', element => element.hidden),
    visible: await visibleCount()
  };

  // Folding one branch must not disturb its siblings.
  await page.click('[data-node="做手链的"] [data-select]');
  await page.click('[data-node="做手链的"] > .node > .node__twisty');
  const siblingState = await page.evaluate(() => ({
    collapsed: document.querySelector('[data-node="做手链的"] .node__twisty').getAttribute('aria-expanded'),
    sibling: document.querySelector('[data-node="蓝色水晶"] .node__twisty').getAttribute('aria-expanded'),
    rowClass: document.querySelector('[data-node="做手链的"] > .node').classList.contains('is-collapsed')
  }));

  await page.click('[data-collapse-all]');
  const collapsed = await page.$$eval('.navigator .node__twisty:not(.node__twisty--leaf)', elements => elements.every(element => element.getAttribute('aria-expanded') === 'false'));
  await page.click('[data-collapse-all]');
  const expanded = await page.$$eval('.navigator .node__twisty:not(.node__twisty--leaf)', elements => elements.every(element => element.getAttribute('aria-expanded') === 'true'));

  const filterButtons = await page.$$('.workbench__notes .seg__btn');
  await filterButtons[1].click();
  const annotated = await visibleCount();
  await filterButtons[2].click();
  const all = await visibleCount();

  const sizes = [];
  for (const [width, height] of [[1920, 1080], [1440, 900], [1280, 800], [960, 900], [375, 812]]) {
    await page.setViewport({ width, height });
    await page.reload();
    sizes.push(await page.evaluate(() => {
      const tree = document.querySelector('.workbench__tree');
      const row = document.querySelector('[data-node="花扑Huapu"] .node__main');
      const name = row.querySelector('.node__name');
      return {
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        treeWidth: Math.round(tree.getBoundingClientRect().width),
        treeScrolls: tree.scrollHeight > tree.clientHeight + 2,
        rowHeight: Math.round(row.getBoundingClientRect().height),
        nameClipped: name.scrollWidth > name.clientWidth
      };
    }));
  }
  console.log(JSON.stringify({ initial, openedBranch, account, domain, siblingState, collapsed, expanded, annotated, all, sizes, errors }, null, 2));
  await browser.close();

  const failed = errors.length
    // The tree opens on 花扑Huapu under 做手链的, whose row says 4. That card set is now
    // derived from the selection instead of from hand-written hidden attributes, so the
    // ins 风 card (a different direction) is correctly not shown until that branch is chosen.
    || initial !== 4
    || openedBranch.expanded !== 'true' || openedBranch.groupHidden
    || account.visible !== 2 || account.profile !== '科技观察'
    || domain.visible !== 9
    || siblingState.collapsed !== 'false' || siblingState.sibling !== 'true' || !siblingState.rowClass
    || !collapsed || !expanded
    || annotated !== 5 || all !== 12
    || sizes.some(size => size.scrollWidth > size.width)
    || sizes.some(size => size.rowHeight < 32); // DESIGN-SYSTEM §1.5：目标 ≥ 32px（树行 36）
  if (failed) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
