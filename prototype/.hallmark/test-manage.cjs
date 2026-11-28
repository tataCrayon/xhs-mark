/* Interaction gate for the manager and the side panel.
 *
 * These checks click like a user and then read the DOM: the prototype's job is to be a
 * specification you can try, so "the button exists" is not a pass — "the tree changed the way
 * the spec says" is. Every scenario starts from a fresh load, so one failing action cannot
 * quietly change the numbers the next one asserts.
 */
const { createRequire } = require('node:module');
const path = require('node:path');
const puppeteer = createRequire(process.env.PUPPETEER_ROOT || 'F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/')('puppeteer-core');

const url = file => 'file:///' + path.resolve('prototype', file).replace(/\\/g, '/');
const results = [];

function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ← ${JSON.stringify(detail)}`}`);
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

  const reset = async () => {
    await page.goto(url('manager.html'), { waitUntil: 'networkidle0' });
  };
  const click = selector => page.evaluate(target => {
    const node = document.querySelector(target);
    if (!node) throw new Error(`missing ${target}`);
    node.click();
  }, selector);
  const visible = () => page.$$eval('[data-note-owner]', nodes => nodes.filter(node => !node.hidden).length);
  const rowCount = name => page.evaluate(label => Number(
    [...document.querySelectorAll('[data-select]')].find(node => node.dataset.name === label)?.dataset.count
  ), name);
  const openMenu = selector => page.evaluate(target => {
    const node = document.querySelector(target);
    if (!node) throw new Error(`missing ${target}`);
    node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 220, clientY: 200 }));
  }, selector);
  const toastText = () => page.$eval('[data-toasts]', node => node.textContent);
  const pressUndo = async () => {
    await page.keyboard.down('Control');
    await page.keyboard.press('z');
    await page.keyboard.up('Control');
  };

  page.setDefaultTimeout(15000);
  const go = query => page.goto(url('manager.html') + (query || ''), { waitUntil: 'networkidle0' });
  const dirCount = label => page.evaluate(name => Number([...document.querySelectorAll('[data-select="direction"]')]
    .find(node => node.dataset.name === name)?.dataset.count), label);
  const menuItems = () => page.$$eval('[data-menu] [data-action]', nodes => nodes.filter(node => !node.hidden).map(node => node.dataset.action));

  /* 1 · search narrows the grid and the tree together; no-result has a way out. */
  await reset();
  const baseline = await visible();
  await page.click('#q-page');
  await page.type('#q-page', '紫水晶');
  const searching = await page.evaluate(() => ({
    cards: [...document.querySelectorAll('[data-note-owner]')].filter(node => !node.hidden).length,
    rows: [...document.querySelectorAll('.node--note[data-note-id]')].filter(node => !node.closest('[role="treeitem"]').hidden).length,
    title: document.querySelector('[data-notes-title]').textContent,
    card: !document.querySelector('[data-account-panel]').hidden || !document.querySelector('[data-scope-panel]').hidden
  }));
  check('搜索：网格与树同步收窄，中栏让位', searching.cards === 1 && searching.rows === 1 && !searching.card, searching);
  check('搜索：标题写明关键词', searching.title === '搜索「紫水晶」', searching.title);
  await page.keyboard.press('Escape');
  const escaped = await page.evaluate(() => ({
    value: document.querySelector('#q-page').value,
    cards: [...document.querySelectorAll('[data-note-owner]')].filter(node => !node.hidden).length
  }));
  check('搜索：Esc 清空并还原列表', escaped.value === '' && escaped.cards === baseline, { baseline, escaped });
  await page.click('#q-page');
  await page.type('#q-page', '不存在的词');
  const noHit = await page.evaluate(() => ({
    empty: !document.querySelector('[data-notes-empty]').hidden,
    title: document.querySelector('[data-notes-empty-title]').textContent,
    action: !document.querySelector('[data-notes-empty-action]').hidden && document.querySelector('[data-notes-empty-action]').textContent,
    tree: !document.querySelector('[data-tree-empty]').hidden
  }));
  check('搜索无果：说清楚 + 给「清空搜索」出口 + 树也说没有', noHit.empty && noHit.title.includes('不存在的词') && noHit.action === '清空搜索' && noHit.tree, noHit);
  await click('[data-notes-empty-action]');
  check('搜索无果：点「清空搜索」回到原列表', (await visible()) === baseline, '');

  /* 2 · ⌘K is the way in. */
  await page.evaluate(() => document.body.focus());
  await page.keyboard.down('Control');
  await page.keyboard.press('k');
  await page.keyboard.up('Control');
  check('快捷键：⌘K 聚焦搜索', (await page.evaluate(() => document.activeElement?.id)) === 'q-page', '');

  /* 3 · ⌘-click builds a multi-selection; the bulk bar puts 删除 last, in its own group, red. */
  await reset();
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-select="account"]')];
    rows[0].dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    rows[1].dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
  });
  const bulk = await page.evaluate(() => {
    const buttons = [...document.querySelectorAll('[data-bulkbar] button')];
    const del = document.querySelector('[data-bulk-delete]');
    return {
      bar: !document.querySelector('[data-bulkbar]').hidden,
      count: document.querySelector('[data-bulk-count]').textContent,
      marked: document.querySelectorAll('.node.is-multi').length,
      selected: document.querySelectorAll('[role="treeitem"][aria-selected="true"]').length,
      danger: del.classList.contains('btn--danger-text'),
      separate: del.parentElement !== document.querySelector('[data-bulk-archive]').parentElement,
      lastAction: buttons.filter(button => !button.matches('[data-bulk-clear]')).pop() === del,
      heights: [...new Set(buttons.map(button => Math.round(button.getBoundingClientRect().height)))]
    };
  });
  check('多选：浮出批量条并标出节点', bulk.bar && bulk.marked === 2 && bulk.selected === 2, bulk);
  check('多选：计数带笔记总数', /已选 2 个节点，共 6 篇笔记/.test(bulk.count), bulk.count);
  check('批量条：删除单独一组、排在动作最后、用危险样式；同一行控件同高 32',
    bulk.danger && bulk.separate && bulk.lastAction && bulk.heights.length === 1 && bulk.heights[0] === 32, bulk);
  await click('[data-bulk-delete]');
  const bulkDelete = await page.evaluate(() => ({
    open: document.querySelector('[data-dlg-delete]').open,
    facts: document.querySelector('[data-delete-facts]').textContent,
    confirm: document.querySelector('[data-dlg-delete] [data-confirm]').textContent
  }));
  check('批量删除：确认框写明 N 个节点、N 篇笔记，按钮写「删除 6 篇笔记」',
    bulkDelete.open && bulkDelete.facts.includes('2 个节点') && bulkDelete.facts.includes('6 篇笔记') && bulkDelete.confirm === '删除 6 篇笔记', bulkDelete);
  await click('[data-dlg-delete] [data-close]');
  await click('[data-bulk-clear]');
  check('多选：取消后清干净', await page.evaluate(() => (
    document.querySelector('[data-bulkbar]').hidden && !document.querySelector('.node.is-multi')
  )), '');

  /* 4 · the context menu lists only what the object can do; 删除 is always last. */
  await reset();
  await openMenu('[data-select="direction"][data-name="蓝色水晶"]');
  const dirMenu = await menuItems();
  check('右键菜单：方向只列 改名 / 加标签 / 归档 / 删除，删除最后', JSON.stringify(dirMenu) === JSON.stringify(['rename', 'tag', 'archive', 'delete']), dirMenu);
  await page.keyboard.press('Escape');
  await openMenu('[data-select="account"][data-name="白玉小铺"]');
  const acctMenu = await menuItems();
  const moveLabel = await page.$eval('[data-menu] [data-action="move"]', node => node.textContent);
  check('右键菜单：账号有「换方向…」，删除最后', acctMenu.includes('move') && moveLabel.startsWith('换方向') && acctMenu[acctMenu.length - 1] === 'delete', { acctMenu, moveLabel });
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const more = document.querySelector('.notecard[data-note-id="n1"]').parentElement.querySelector('[data-card-more]');
    more.click();
  });
  const cardMenu = await menuItems();
  check('卡片 ⋯：打开同一份菜单（阅读在最前，删除在最后）', cardMenu[0] === 'open' && cardMenu[cardMenu.length - 1] === 'delete', cardMenu);
  await page.keyboard.press('Escape');

  /* 5 · rename a branch: the cards' keys follow, and undo puts the old name back. */
  await reset();
  const beforeRename = await rowCount('蓝色水晶');
  await openMenu('[data-select="direction"][data-name="蓝色水晶"]');
  check('右键菜单：打开', await page.evaluate(() => !document.querySelector('[data-menu]').hidden), '');
  await click('[data-menu] [data-action="rename"]');
  await page.evaluate(() => { document.querySelector('#dlg-rename-input').value = '蓝晶原矿'; });
  await click('[data-dlg-rename] [data-confirm]');
  const renamed = await page.evaluate(() => ({
    card: [...document.querySelectorAll('[data-note-owner]')].some(node => node.dataset.noteDirection === '蓝晶原矿'),
    path: [...document.querySelectorAll('[data-select="direction"]')].find(node => node.dataset.name === '蓝晶原矿')?.dataset.path,
    toast: document.querySelector('[data-toasts]').textContent
  }));
  check('改名：树与卡片同步', renamed.card && renamed.path === '串珠领域 / 蓝晶原矿', renamed);
  check('改名：给出可撤销提示', renamed.toast.includes('撤销'), renamed.toast);
  await pressUndo();
  const undone = await page.evaluate(() => [...document.querySelectorAll('[data-select="direction"]')].some(node => node.dataset.name === '蓝色水晶'));
  check('撤销：回到原来的名字', undone && (await rowCount('蓝色水晶')) === beforeRename, { undone, beforeRename });

  /* 6 · move a note to another direction: both sides' counts change with it. */
  await reset();
  await openMenu('.node--note[data-note-id="n2"]');
  await click('[data-menu] [data-action="move"]');
  await page.select('[data-move-target]', '串珠领域 / 中国风');
  await click('[data-dlg-move] [data-confirm]');
  const moved = await page.evaluate(() => {
    const row = document.querySelector('.node--note[data-note-id="n2"]');
    const account = row?.closest('[role="treeitem"]')?.parentElement?.closest('[role="treeitem"]');
    return {
      direction: document.querySelector('.notecard[data-note-id="n2"]').dataset.noteDirection,
      account: account?.querySelector('[data-select]')?.dataset.name
    };
  });
  check('移动笔记：卡片换方向，按账号归属新建一行，两侧计数跟着变',
    moved.direction === '中国风' && moved.account === '花扑Huapu' && (await dirCount('中国风')) === 2 && (await dirCount('做手链的')) === 5, moved);

  /* 7 · 换方向 is on the account card, next to where it lives, and moves the whole account. */
  await reset();
  const moveButton = await page.evaluate(() => {
    const button = document.querySelector('[data-account-move]');
    const box = button.getBoundingClientRect();
    return { text: button.textContent, visible: box.width > 0 && box.bottom < innerHeight, nearPath: button.closest('.acct__where') !== null };
  });
  check('账号卡：「换方向…」在首屏、紧挨着「放在」那一行', moveButton.visible && moveButton.nearPath && moveButton.text.startsWith('换方向'), moveButton);
  await click('[data-account-move]');
  const moveDialog = await page.evaluate(() => ({
    open: document.querySelector('[data-dlg-move]').open,
    title: document.querySelector('#dlg-move-title').textContent,
    help: document.querySelector('[data-move-help]').textContent,
    value: document.querySelector('[data-move-target]').value
  }));
  check('换方向：对话框写明会带走几篇，并预选一个别的方向',
    moveDialog.open && moveDialog.title.includes('花扑Huapu') && moveDialog.help.includes('4 篇') && moveDialog.value !== '串珠领域 / 做手链的', moveDialog);
  await page.select('[data-move-target]', '串珠领域 / 蓝色水晶');
  await click('[data-dlg-move] [data-confirm]');
  const accountMoved = await page.evaluate(() => ({
    path: document.querySelector('[data-select][aria-current="true"]')?.dataset.path,
    cardPath: document.querySelector('[data-account-path]').textContent,
    toast: document.querySelector('[data-toasts]').textContent
  }));
  check('换方向：账号行连同笔记搬过去，账号卡跟着更新，计数同步，可撤销',
    accountMoved.path === '串珠领域 / 蓝色水晶 / 花扑Huapu' && accountMoved.cardPath === '串珠领域 / 蓝色水晶'
    && (await dirCount('蓝色水晶')) === 5 && (await dirCount('做手链的')) === 2 && accountMoved.toast.includes('撤销'), accountMoved);
  await pressUndo();
  check('换方向：撤销后回到原处', (await dirCount('做手链的')) === 6, '');

  /* 8 · deleting one note is immediate with undo; a branch with notes asks and states N. */
  await reset();
  await openMenu('.node--note[data-note-id="n2"]');
  await click('[data-menu] [data-action="delete"]');
  const deleted = await page.evaluate(() => ({
    dialog: document.querySelector('[data-dlg-delete]').open,
    cards: document.querySelectorAll('[data-note-owner]').length,
    rows: document.querySelectorAll('.node--note[data-note-id]').length,
    total: document.querySelector('.navigator__summary strong').textContent,
    toast: document.querySelector('[data-toasts]').textContent
  }));
  check('删单条笔记：不弹框，卡片与树行一起消失，总数同步',
    !deleted.dialog && deleted.cards === 11 && deleted.rows === 11 && deleted.total === '11 篇笔记', deleted);
  check('删单条笔记：Toast 带「撤销」', deleted.toast.includes('撤销'), deleted.toast);
  await page.evaluate(() => [...document.querySelectorAll('.toast__action')].pop().click());
  check('撤销：删除可回滚', await page.evaluate(() => (
    document.querySelectorAll('[data-note-owner]').length === 12 && document.querySelectorAll('.node--note[data-note-id]').length === 12
  )), '');

  await openMenu('[data-select="direction"][data-name="做手链的"]');
  await click('[data-menu] [data-action="delete"]');
  const branch = await page.evaluate(() => ({
    open: document.querySelector('[data-dlg-delete]').open,
    title: document.querySelector('#dlg-delete-title').textContent,
    facts: document.querySelector('[data-delete-facts]').textContent,
    confirm: document.querySelector('[data-dlg-delete] [data-confirm]').textContent,
    confirmDanger: document.querySelector('[data-dlg-delete] [data-confirm]').classList.contains('btn--danger'),
    lastInFoot: document.querySelector('[data-dlg-delete] .dlg__foot').lastElementChild.matches('[data-confirm]'),
    typed: !document.querySelector('[data-delete-type]').hidden,
    archive: !document.querySelector('[data-delete-archive]').hidden
  }));
  check('删方向：确认框写明 2 个账号、6 篇笔记，按钮「删除 6 篇笔记」危险样式且在最后，给「改成归档」',
    branch.open && branch.title.includes('做手链的') && branch.facts.includes('2 个账号') && branch.facts.includes('6 篇笔记')
    && branch.confirm === '删除 6 篇笔记' && branch.confirmDanger && branch.lastInFoot && !branch.typed && branch.archive, branch);
  await click('[data-delete-archive]');
  const archivedInstead = await page.evaluate(() => ({
    dialog: document.querySelector('[data-dlg-delete]').open,
    archived: document.querySelectorAll('.notecard[data-archived="true"]').length,
    rows: document.querySelectorAll('.node--note[data-note-id]').length
  }));
  check('删方向 → 改成归档：6 篇归档、一篇不删', !archivedInstead.dialog && archivedInstead.archived === 6 && archivedInstead.rows === 12, archivedInstead);

  await reset();
  await openMenu('[data-select="direction"][data-name="做手链的"]');
  await click('[data-menu] [data-action="delete"]');
  await click('[data-dlg-delete] [data-confirm]');
  const branchGone = await page.evaluate(() => ({
    exists: Boolean(document.querySelector('[data-select="direction"][data-name="做手链的"]')),
    total: document.querySelector('.navigator__summary strong').textContent,
    selected: document.querySelector('[data-select][aria-current="true"]')?.dataset.name,
    toast: document.querySelector('[data-toasts]').textContent
  }));
  check('删方向：分支与 6 篇一起没了，选中回落到上一级，Toast 可撤销',
    !branchGone.exists && branchGone.total === '6 篇笔记' && branchGone.selected === '串珠领域' && branchGone.toast.includes('撤销'), branchGone);
  await pressUndo();
  check('删方向：撤销后分支回来', (await dirCount('做手链的')) === 6, '');

  await openMenu('[data-select="domain"][data-name="金融投资"]');
  await click('[data-menu] [data-action="delete"]');
  const domainGate = await page.evaluate(() => ({
    typed: !document.querySelector('[data-delete-type]').hidden,
    disabled: document.querySelector('[data-dlg-delete] [data-confirm]').disabled,
    facts: document.querySelector('[data-delete-facts]').textContent
  }));
  check('删领域：范围最大，要打出名字才解锁，并写明方向数与笔记数',
    domainGate.typed && domainGate.disabled && domainGate.facts.includes('2 个方向') && domainGate.facts.includes('3 篇笔记'), domainGate);
  await page.type('#dlg-delete-input', '金融投资');
  check('删领域：打对名字后解锁', await page.evaluate(() => !document.querySelector('[data-dlg-delete] [data-confirm]').disabled), '');
  await click('[data-dlg-delete] [data-close]');

  /* 9 · archive takes a note out of the normal view but keeps it in 全部收藏, and can come back. */
  await reset();
  await openMenu('.node--note[data-note-id="n1"]');
  await click('[data-menu] [data-action="archive"]');
  const archivedNormal = await visible();
  await page.evaluate(() => [...document.querySelectorAll('.workbench__notes .seg__btn')][2].click());
  const archivedAll = await visible();
  check('归档：默认视图少一条，全部收藏仍在', archivedNormal === 3 && archivedAll === 12, { archivedNormal, archivedAll });
  await openMenu('.node--note[data-note-id="n1"]');
  const restoreLabel = await page.$eval('[data-menu] [data-action="archive"]', node => node.textContent);
  check('归档：已归档的笔记菜单里变成「恢复」', restoreLabel.startsWith('恢复'), restoreLabel);
  await page.keyboard.press('Escape');

  /* 10 · ?focus= lands on a note, a node name in any case, or says it found nothing. */
  await go('?focus=n9');
  const focusNote = await page.evaluate(() => {
    const row = document.querySelector('.node--note[data-note-id="n9"]');
    const card = document.querySelector('.notecard[data-note-id="n9"]');
    const box = row.getBoundingClientRect();
    const scroller = document.querySelector('[data-tree-scroll]').getBoundingClientRect();
    return {
      selected: document.querySelector('[data-select][aria-current="true"]')?.dataset.path,
      rowVisible: !row.closest('[hidden]') && box.top >= scroller.top && box.bottom <= scroller.bottom,
      cardShown: !card.hidden,
      focused: document.activeElement === card
    };
  });
  check('?focus=笔记id：展开到那一行并滚进视口，选中它的账号，卡片获得焦点',
    focusNote.selected === '串珠领域 / 中国风 / 青瓷杂货' && focusNote.rowVisible && focusNote.cardShown && focusNote.focused, focusNote);
  await go(`?focus=${encodeURIComponent('花扑HUAPU')}`);
  check('?focus=账号名（大小写不敏感）：选中账号', (await page.evaluate(() => document.querySelector('[data-account-name]').textContent)) === '花扑Huapu', '');
  await go(`?focus=${encodeURIComponent('科技领域')}`);
  const focusDir = await page.evaluate(() => ({
    selected: document.querySelector('[data-select][aria-current="true"]')?.dataset.name,
    expanded: document.querySelector('[data-node="科技领域"]').getAttribute('aria-expanded'),
    scope: !document.querySelector('[data-scope-panel]').hidden
  }));
  check('?focus=方向名：选中并展开，中栏换成分类卡', focusDir.selected === '科技领域' && focusDir.expanded === 'true' && focusDir.scope, focusDir);
  await go(`?focus=${encodeURIComponent('花扑Huapu')}&action=move`);
  check('?focus=账号&action=move：直接打开换方向', await page.evaluate(() => document.querySelector('[data-dlg-move]').open), '');
  await go('?focus=nope');
  check('?focus=找不到：Toast 说清楚，页面照常', (await toastText()).includes('没找到'), await toastText());

  /* 11 · export -> import round-trips the whole tree. */
  await reset();
  const model = await page.evaluate(() => window.RedNoteAdmin.exportModel());
  check('导出：结构完整', model.app === '红笺' && model.tree.length === 2 && model.notes.length === 12, {
    domains: model.tree.length, notes: model.notes.length
  });
  check('校验：拒绝外部 JSON', await page.evaluate(() => window.RedNoteAdmin.validate({ hello: 1 })) !== '', '');
  check('数据菜单：导入导出收进「数据」，清空排最后且标红（手机上「归纳」作为第一项）', await page.evaluate(() => {
    const items = [...document.querySelectorAll('[data-data-list] .menu__item')].filter(n => !n.matches('.menu__sep'));
    const last = items[items.length - 1];
    return items.some(n => n.matches('[data-import]')) && items.some(n => n.matches('[data-export]'))
      && last.matches('[data-reset].menu__item--danger') && items[0].matches('[data-sweep-menu]');
  }), '');
  await click('[data-import]');
  await page.evaluate(text => { document.querySelector('#dlg-import-paste').value = text; }, JSON.stringify(model));
  await click('[data-dlg-import] [data-confirm]');
  const imported = await page.evaluate(() => ({
    dialog: document.querySelector('[data-dlg-import]').open,
    cards: document.querySelectorAll('[data-note-owner]').length,
    // 2 领域 + 6 方向 + 7 账号行：花扑Huapu 横跨「做手链的」和「ins 风」，所以账号行多于账号数。
    rows: [...document.querySelectorAll('[data-select]')].length,
    broken: [...document.querySelectorAll('img')].filter(node => !node.getAttribute('src') || node.getAttribute('src').includes('undefined')).length,
    total: document.querySelector('.navigator__summary strong').textContent
  }));
  check('导入：重建树与卡片，无坏图', !imported.dialog && imported.cards === 12 && imported.rows === 15 && imported.broken === 0, imported);
  check('导入：汇总按新树重算', imported.total === '12 篇笔记', imported.total);
  await click('[data-reset]');
  const resetGate = await page.evaluate(() => ({
    open: document.querySelector('[data-dlg-delete]').open,
    disabled: document.querySelector('[data-dlg-delete] [data-confirm]').disabled,
    facts: document.querySelector('[data-delete-facts]').textContent
  }));
  check('清空全部数据：确认框写明 12 篇，要打「清空」', resetGate.open && resetGate.disabled && resetGate.facts.includes('12 篇笔记'), resetGate);
  await click('[data-dlg-delete] [data-close]');

  /* 12 · keyboard: one tab stop for the grid, arrows walk it. */
  await reset();
  await page.focus('.notecard:not([hidden])');
  await page.keyboard.press('ArrowRight');
  const cursor = await page.evaluate(() => ({
    index: [...document.querySelectorAll('[data-note-owner]')].filter(node => !node.hidden).indexOf(document.activeElement),
    tabbable: [...document.querySelectorAll('[data-note-owner]')].filter(node => node.tabIndex === 0).length,
    moreTabbable: [...document.querySelectorAll('[data-card-more]')].filter(node => node.tabIndex === 0).length
  }));
  check('键盘：→ 移动网格光标，只有一个 tab 停靠点（⋯ 不占 tab）', cursor.index === 1 && cursor.tabbable === 1 && cursor.moreTabbable === 0, cursor);
  check('阅读入口唯一：卡片链到管理页里的阅读视图，带 note id', await page.evaluate(() => (
    [...document.querySelectorAll('.notecard')].every(card => card.getAttribute('href') === `./manager.html?read=${card.dataset.noteId}`)
  )), '');

  /* 13 · 整理模式: a plain click ticks, and the bar explains itself before anything is picked. */
  await reset();
  await click('[data-organize]');
  const organizing = await page.evaluate(() => ({
    pressed: document.querySelector('[data-organize]').getAttribute('aria-pressed'),
    label: document.querySelector('[data-organize]').textContent,
    classed: document.querySelector('.tree').classList.contains('tree--organizing'),
    hint: document.querySelector('[data-bulkbar]').hidden === false && document.querySelector('[data-bulk-count]').textContent,
    disabled: document.querySelector('[data-bulk-delete]').disabled && Boolean(document.querySelector('[data-bulk-delete]').title)
  }));
  check('整理模式：按钮变「完成整理」，批量条先给提示，动作灰掉并说明原因',
    organizing.pressed === 'true' && organizing.label === '完成整理' && organizing.classed && organizing.hint.includes('整理模式') && organizing.disabled, organizing);
  await page.evaluate(() => {
    document.querySelectorAll('[data-select="account"]')[0].click();
    document.querySelectorAll('[data-select="account"]')[1].click();
  });
  const organized = await page.evaluate(() => ({
    marked: document.querySelectorAll('.node.is-multi').length,
    count: document.querySelector('[data-bulk-count]').textContent
  }));
  check('整理模式：不按 ⌘，单击就多选', organized.marked === 2 && /已选 2 个节点/.test(organized.count), organized);
  await page.keyboard.press('Escape');
  check('整理模式：Esc 退出并清空选择', await page.evaluate(() => (
    document.querySelector('[data-organize]').getAttribute('aria-pressed') === 'false'
    && document.querySelector('[data-organize]').textContent === '整理树'
    && document.querySelectorAll('.node.is-multi').length === 0
    && document.querySelector('[data-bulkbar]').hidden
  )), '');

  /* 13b · 新建方向 adds a direction; a duplicate resolves to the existing one. */
  await reset();
  await click('[data-new-node]');
  check('新建方向：对话框列出所有领域', await page.evaluate(() => document.querySelector('[data-dlg-new]').open && document.querySelectorAll('[data-new-parent] option').length === 2), '');
  await page.evaluate(() => { document.querySelector('#dlg-new-name').value = '银饰叠戴'; });
  await click('[data-dlg-new] [data-confirm]');
  const created = await page.evaluate(() => ({
    selected: document.querySelector('[data-select="direction"][aria-current="true"]')?.dataset.name,
    toast: document.querySelector('[data-toasts]').textContent,
    empty: document.querySelector('[data-notes-empty-title]').textContent
  }));
  check('新建方向：进树并选中，空状态说「这个方向下还没有笔记」，回执可撤销',
    created.selected === '银饰叠戴' && created.toast.includes('撤销') && created.empty.includes('这个方向'), created);
  await pressUndo();
  check('新建方向：撤销后消失', await page.evaluate(() => !document.querySelector('[data-select="direction"][data-name="银饰叠戴"]')), '');
  await click('[data-new-node]');
  await page.evaluate(() => { document.querySelector('#dlg-new-name').value = '做手链的'; });
  await click('[data-dlg-new] [data-confirm]');
  check('新建方向：同名不重复建，改为选中已有的', await page.evaluate(() => (
    document.querySelectorAll('[data-select="direction"][data-name="做手链的"]').length === 1
    && document.querySelector('[data-select="direction"][aria-current="true"]')?.dataset.name === '做手链的'
  )), '');

  /* 13c · 添加账号 and the inbox both put real rows on the tree. */
  await reset();
  await click('[data-add-account]');
  await page.evaluate(() => {
    document.querySelector('#qa-url').value = 'https://www.xiaohongshu.com/user/profile/新账号';
    document.querySelector('#qa-dest').value = '金融投资 / 传统消费';
  });
  await click('[data-dlg-add] [data-confirm]');
  const added = await page.evaluate(() => ({
    path: document.querySelector('[data-select][aria-current="true"]')?.dataset.path,
    card: document.querySelector('[data-account-name]').textContent,
    meta: document.querySelector('[data-account-meta]').textContent
  }));
  check('添加账号：挂到选定方向并选中，账号卡不残留上一个人的资料',
    added.path === '金融投资 / 传统消费 / 新账号' && added.card === '新账号' && added.meta.includes('还没打开过'), added);
  await reset();
  await click('[data-view="inbox"]');
  await click('[data-draft="d2"] [data-draft-accept]');
  const inbox = await page.evaluate(() => ({
    left: document.querySelectorAll('[data-draft]').length,
    badge: document.querySelector('[data-inbox-count]').textContent,
    cards: document.querySelectorAll('[data-note-owner]').length,
    toast: document.querySelector('[data-toasts]').textContent
  }));
  check('收纳箱：收进一条 → 草稿少一条、树多一篇、可撤销', inbox.left === 2 && inbox.badge === '2' && inbox.cards === 13 && inbox.toast.includes('撤销'), inbox);
  check('收纳箱：收进的那篇计到「中国风」', (await dirCount('中国风')) === 2, '');

  /* 13d · the tree has a keyboard path of its own. */
  await reset();
  await page.evaluate(() => {
    const row = document.querySelector('[data-select="direction"][data-name="蓝色水晶"]');
    row.tabIndex = 0;
    row.focus();
  });
  await page.keyboard.press('ArrowLeft');
  const collapsedByKey = await page.evaluate(() => (
    document.querySelector('[data-node="蓝色水晶"] > .node > .node__twisty').getAttribute('aria-expanded')
  ));
  check('树键盘：← 收起当前分支', collapsedByKey === 'false', collapsedByKey);
  await page.keyboard.press('ArrowRight');
  check('树键盘：→ 展开当前分支', (await page.evaluate(() => document.querySelector('[data-node="蓝色水晶"] > .node > .node__twisty').getAttribute('aria-expanded'))) === 'true', '');
  await page.keyboard.press('ArrowDown');
  const walked = await page.evaluate(() => ({
    tag: document.activeElement.tagName,
    tabStops: [...document.querySelectorAll('.node__main, .node--note')].filter(node => node.tabIndex === 0).length
  }));
  check('树键盘：↓ 走一行，且树里只有一个 tab 停靠点', walked.tag !== 'BODY' && walked.tabStops === 1, walked);

  /* 13d · 方案 B 的检查器：点卡片 → 右栏换成这条笔记；树节点 → 回到账号；批注自动保存；删除可撤销 */
  await reset();
  await page.click('.notecard[data-note-id="n1"]');
  const inspNote = await page.evaluate(() => {
    const panel = document.querySelector('[data-note-inspector]');
    const box = panel.getBoundingClientRect();
    const notes = document.querySelector('.workbench__notes').getBoundingClientRect();
    return {
      shown: !panel.hidden,
      accountHidden: document.querySelector('[data-account-panel]').hidden,
      rightColumn: box.left >= notes.right - 1,
      title: panel.querySelector('[data-insp-title]').textContent.trim(),
      marked: [...document.querySelectorAll('.notecard.is-on')].map(c => c.dataset.noteId),
      noteTabOn: document.querySelector('[data-insp-note-tab]').classList.contains('is-on'),
      solid: [...panel.querySelectorAll('.btn:not(.btn--quiet):not(.btn--text):not(.btn--danger):not(.btn--danger-text)')]
        .filter(n => n.offsetParent).map(n => n.textContent.trim())
    };
  });
  check('检查器：点卡片就把这条笔记放进右栏，标题对、卡片高亮、只有一个实心「打开原页」',
    inspNote.shown && inspNote.accountHidden && inspNote.rightColumn && inspNote.title.includes('安静的蓝调色')
    && inspNote.marked.length === 1 && inspNote.marked[0] === 'n1' && inspNote.noteTabOn
    && inspNote.solid.length === 1 && inspNote.solid[0] === '打开原页', inspNote);

  await page.click('[data-select="account"][data-name="花扑Huapu"]');
  check('检查器：再点树里的账号就切回账号那一页',
    await page.evaluate(() => !document.querySelector('[data-account-panel]').hidden
      && document.querySelector('[data-note-inspector]').hidden), '');
  await page.click('[data-insp-note-tab]');
  check('检查器：页签能切回刚才那条笔记',
    await page.evaluate(() => !document.querySelector('[data-note-inspector]').hidden), '');

  await page.click('[data-insp-annot]');
  await page.type('[data-insp-annot]', '这条要照抄');
  await page.waitForFunction(() => document.querySelector('[data-insp-annot-status]').textContent.includes('已存'), { timeout: 4000 });
  check('检查器：批注自动保存写在卡片上（不用点存）',
    await page.evaluate(() => document.querySelector('.notecard[data-note-id="n1"]').dataset.annot.includes('这条要照抄')), '');

  await page.click('[data-insp-archive]');
  const inspArchived = await page.evaluate(() => ({
    archived: document.querySelector('.notecard[data-note-id="n1"]').dataset.archived,
    toast: (document.querySelector('[data-toasts]') || {}).textContent || '',
    back: !document.querySelector('[data-account-panel]').hidden
  }));
  check('检查器：归档后回到账号页，Toast 带撤销',
    inspArchived.archived === 'true' && inspArchived.toast.includes('撤销') && inspArchived.back, inspArchived);
  await page.click('[data-toasts] .toast__action');
  check('检查器：撤销归档把这条放回来',
    await page.evaluate(() => document.querySelector('.notecard[data-note-id="n1"]').dataset.archived !== 'true'), '');

  await page.click('.notecard[data-note-id="n2"]');
  await page.click('[data-insp-delete]');
  const inspDeleted = await page.evaluate(() => ({
    gone: !document.querySelector('.notecard[data-note-id="n2"]'),
    toast: (document.querySelector('[data-toasts]') || {}).textContent || ''
  }));
  check('检查器：删除这条后卡片消失，Toast 带撤销', inspDeleted.gone && inspDeleted.toast.includes('撤销'), inspDeleted);
  await page.click('[data-toasts] .toast__action');
  check('检查器：撤销删除把这条放回来',
    await page.evaluate(() => !!document.querySelector('.notecard[data-note-id="n2"]')), '');

  /* 13e · one solid primary button visible at a time; one control height per row. */
  for (const [width, height] of [[1440, 900], [1280, 800], [1920, 1080]]) {
    await page.setViewport({ width, height });
    await reset();
    const layout = await page.evaluate(() => {
      const solid = [...document.querySelectorAll('.btn:not(.btn--quiet):not(.btn--text):not(.btn--danger):not(.btn--danger-text)')]
        .filter(node => node.offsetParent && !node.closest('dialog'));
      const notes = document.querySelector('.workbench__notes').getBoundingClientRect();
      // 方案 B：树 | 笔记（主角）| 检查器；账号 / 笔记详情都在第三栏里
      const insp = document.querySelector('.workbench__insp').getBoundingClientRect();
      const tree = document.querySelector('.workbench__tree').getBoundingClientRect();
      return {
        solid: solid.length,
        gridOnScreen: notes.left < innerWidth && notes.width > 400,
        threePanes: insp.width > 240 && insp.left >= notes.right - 1 && tree.width > 240 && notes.left >= tree.right - 1,
        overflow: document.documentElement.scrollWidth > innerWidth,
        cardsInRow: new Set([...document.querySelectorAll('.notecard:not([hidden])')].map(card => Math.round(card.getBoundingClientRect().top))).size
      };
    });
    check(`布局 ${width}：三栏并排，笔记网格在首屏，无横向溢出，实心主按钮 ≤ 1`,
      layout.gridOnScreen && layout.threePanes && !layout.overflow && layout.solid <= 1, layout);
  }
  await page.setViewport({ width: 1440, height: 900 });

  /* 14 · the side panel's search and filters are live too. */
  await page.goto(url('side-panel.html'), { waitUntil: 'networkidle0' });
  const sideCount = () => page.evaluate(() => (
    [...document.querySelectorAll('.node--note')].filter(node => !node.closest('[role="treeitem"]').hidden).length
  ));
  const sideTotal = await sideCount();
  await page.click('#q-panel');
  await page.type('#q-panel', '缠花');
  const sideSearch = await page.evaluate(() => ({
    visibleNotes: [...document.querySelectorAll('.node--note')].filter(node => !node.closest('[role="treeitem"]').hidden).length,
    label: document.querySelector('.node--domain .node__count').textContent,
    found: (document.querySelector('[data-total]') || {}).textContent || ''
  }));
  check('侧边栏：搜索后只剩命中的分支', sideSearch.visibleNotes === 1, sideSearch);
  // v0.7：搜索结果数写在筛选行右侧（「找到 N 篇」），底栏只管页签用量
  check('侧边栏：筛选行写明找到几篇', sideSearch.found.includes('找到 1 篇'), sideSearch.found);
  await page.keyboard.press('Escape');
  const sideReset = {
    notes: await sideCount(),
    label: await page.evaluate(() => document.querySelector('.node--domain .node__count').textContent)
  };
  // 串珠领域 has 6 of the 9 notes; 金融投资 has the other 3. Restoring means both counts are back.
  check('侧边栏：Esc 还原完整树', sideReset.notes === sideTotal && sideReset.label === '6 篇', { sideTotal, sideReset });

  /* 15 · the side panel's 有批注 filter is a real filter. */
  await page.evaluate(() => [...document.querySelectorAll('.toolbar .seg__btn')][1].click());
  const annotated = await page.evaluate(() => ({
    visible: [...document.querySelectorAll('.node--note')].filter(node => !node.closest('[role="treeitem"]').hidden).length,
    tagged: [...document.querySelectorAll('.node--note')].filter(node => !node.closest('[role="treeitem"]').hidden
      && !!node.querySelector('.node__annot[aria-label="有批注"]')).length
  }));
  check('侧边栏：有批注筛选只剩带批注的笔记', annotated.visible === annotated.tagged && annotated.visible > 0, annotated);

  check('页面无运行时错误', errors.length === 0, errors.slice(0, 3));

  await browser.close();
  const failed = results.filter(result => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 项通过`);
  if (failed.length) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
