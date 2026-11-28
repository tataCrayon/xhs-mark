const { createRequire } = require('node:module');
const path = require('node:path');
const puppeteer = createRequire('F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/')('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const here = path.dirname(__dirname.replace(/\\/g, '/'));
  await page.goto(`file:///${path.join(here, 'side-panel.html').replace(/\\/g, '/')}`, { waitUntil: 'networkidle0' });
  console.log(await page.evaluate(() => {
    // replicate the recount walk from the page's own DOM state at load
    const tree = document.querySelector('.panel__tree .tree');
    const notes = [...tree.querySelectorAll('.node--note')];
    return JSON.stringify(notes.map(n => ({ t: n.textContent.trim().slice(0, 6), liHidden: n.closest('[role="treeitem"]').hidden, liTag: n.closest('[role="treeitem"]').tagName })));
  }));
  await browser.close();
})();
