/* Interaction gate for the four screens that were still decoration: the side panel, the reader,
 * the injection layer and the dialogs sheet.
 *
 * Same rule as test-manage.cjs: click like a user, then read the DOM. A control that "exists but
 * does nothing" is the failure this file is built to catch, so every check asserts a visible
 * consequence, not the presence of a button.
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
  try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

  const go = file => page.goto(url(file), { waitUntil: 'networkidle0' });
  const click = selector => page.evaluate(target => {
    const node = document.querySelector(target);
    if (!node) throw new Error(`missing ${target}`);
    node.click();
  }, selector);
  const text = selector => page.$eval(selector, node => node.textContent.trim());
  const toasts = () => page.evaluate(() => (document.querySelector('[data-toasts]')?.textContent || '').trim());
  const menuOpen = () => page.evaluate(() => !document.querySelector('[data-menu]')?.hidden);
  const openMenu = selector => page.evaluate(target => {
    const node = document.querySelector(target);
    if (!node) throw new Error(`missing ${target}`);
    const box = node.getBoundingClientRect();
    node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: box.left + 20, clientY: box.top + 10 }));
  }, selector);

  /* ================= 侧边栏 ================= */
  await go('side-panel.html');

  await openMenu('.node--domain .node__name');
  check('侧边栏：领域行右键出菜单', await menuOpen(), await page.evaluate(() => [...document.querySelectorAll('[data-menu] [data-action]')].map(item => item.dataset.action)));
  await page.evaluate(() => document.querySelector('[data-action="rename"]').click());
  const renameOpen = await page.evaluate(() => document.querySelector('[data-dlg-rename]')?.open || false);
  check('侧边栏：重命名对话框打开', renameOpen, renameOpen);
  await page.evaluate(() => { document.querySelector('#dlg-rename-input').value = '手作材料'; });
  await click('[data-dlg-rename] [data-confirm]');
  const renamed = await page.evaluate(() => ({
    label: document.querySelector('.node--domain .node__name')?.textContent,
    toast: document.querySelector('[data-toasts]')?.textContent || ''
  }));
  check('侧边栏：重命名落到树上并给提示', renamed.label === '手作材料' && renamed.toast.includes('手作材料'), renamed);

  // v0.7 删除口径（DESIGN-SYSTEM §2「可撤销优先于确认」）：删一篇笔记不弹框，直接删 + Toast 撤销；
  // 删领域 / 方向一次带走很多篇，才先确认（不再要求打出名字），确认后同样能撤销。
  await openMenu('.node--note');
  await click('[data-action="delete"]');
  const deleted = await page.evaluate(() => ({
    dialog: document.querySelector('[data-dlg-delete]')?.open || false,
    notes: document.querySelectorAll('.panel__tree .node--note').length,
    toast: document.querySelector('[data-toasts]')?.textContent || ''
  }));
  check('侧边栏：删一篇笔记不弹框、减少一行并可撤销', !deleted.dialog && deleted.notes === 8 && deleted.toast.includes('撤销'), deleted);
  await page.evaluate(() => [...document.querySelectorAll('[data-toasts] .toast__action')].pop()?.click());
  check('侧边栏：撤销把那行放回来', await page.evaluate(() => document.querySelectorAll('.panel__tree .node--note').length === 9), '');

  await openMenu('.node--domain .node__name');
  await click('[data-action="delete"]');
  const gated = await page.evaluate(() => ({
    open: document.querySelector('[data-dlg-delete]')?.open || false,
    confirm: document.querySelector('[data-dlg-delete] [data-confirm]')?.textContent.trim(),
    menuLabel: document.querySelector('[data-menu] [data-action="delete"]')?.textContent.trim()
  }));
  check('侧边栏：删领域先确认，按钮写明删几篇', gated.open && /\d+ 篇/.test(gated.confirm) && /\d+ 篇/.test(gated.menuLabel), gated);
  await click('[data-dlg-delete] [data-confirm]');
  const branch = await page.evaluate(() => ({
    notes: document.querySelectorAll('.panel__tree .node--note').length,
    toast: document.querySelector('[data-toasts]')?.textContent || ''
  }));
  check('侧边栏：删领域后也能撤销', branch.notes < 9 && branch.toast.includes('撤销'), branch);
  await page.evaluate(() => [...document.querySelectorAll('[data-toasts] .toast__action')].pop()?.click());
  check('侧边栏：撤销把整个领域放回来', await page.evaluate(() => document.querySelectorAll('.panel__tree .node--note').length === 9), '');

  // ⌘-click two notes: the bulk bar appears with the real note count.
  await page.evaluate(() => {
    const notes = [...document.querySelectorAll('.panel__tree .node--note')];
    notes[0].dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    notes[1].dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
  });
  const bulk = await page.evaluate(() => ({
    bar: !document.querySelector('[data-bulkbar]').hidden,
    count: document.querySelector('[data-bulk-count]').textContent,
    marked: document.querySelectorAll('.node.is-multi').length
  }));
  check('侧边栏：⌘ 点两条笔记浮出批量条', bulk.bar && bulk.marked === 2 && /2/.test(bulk.count), bulk);
  await page.evaluate(() => document.querySelector('[data-bulk-archive]').click());
  const archived = await page.evaluate(() => ({
    archived: document.querySelectorAll('.node--note.is-archived').length,
    toast: document.querySelector('[data-toasts]').textContent
  }));
  check('侧边栏：批量归档标灰并给提示', archived.archived === 2 && archived.toast.includes('归档'), archived);
  await page.evaluate(() => document.querySelector('[data-bulk-clear]').click());

  // The panel tree is a keyboard surface too: one tab stop, ↑↓ walks it, → / ← folds.
  await go('side-panel.html');
  const panelStops = await page.evaluate(() => ({
    focusable: [...document.querySelectorAll('.node__twisty, .node--note')].length,
    tabbable: [...document.querySelectorAll('.panel__tree .node__twisty, .panel__tree .node--note')]
      .filter(node => node.tabIndex >= 0).length
  }));
  check('侧边栏：整棵树只有一个 tab 停靠点', panelStops.tabbable === 1, panelStops);

  await page.evaluate(() => {
    const twisty = [...document.querySelectorAll('.panel__tree .node__twisty')]
      .find(node => node.closest('[role="treeitem"]')?.getAttribute('aria-expanded') === 'true');
    twisty.focus();
    twisty.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  });
  const folded = await page.evaluate(() => [...document.querySelectorAll('.panel__tree [role="treeitem"]')]
    .filter(item => item.getAttribute('aria-expanded') === 'false').length);
  check('侧边栏：twisty 上按 ← 收起', folded >= 1, folded);

  // ⌘K focuses the panel search; the note editor follows the tree.
  await page.evaluate(() => document.body.focus());
  await page.keyboard.down('Control');
  await page.keyboard.press('k');
  await page.keyboard.up('Control');
  check('侧边栏：⌘K 聚焦搜索', await page.evaluate(() => document.activeElement?.id === 'q-panel'), '');

  await go('side-panel.html');
  await page.evaluate(() => document.querySelectorAll('.panel__tree .node--note')[3].click());
  const editor = await page.evaluate(() => ({
    title: document.querySelector('.panel__editor h1').textContent,
    row: document.querySelector('.panel__tree .node--note.is-selected')?.querySelector('.node__name')?.textContent
  }));
  check('侧边栏：选中笔记时底部条跟着换', editor.title === editor.row && Boolean(editor.row), editor);

  /* ================= 阅读器 ================= */
  { // 块作用域：阅读器的局部变量不和其他屏的同名变量打架
  await go('reader.html');
  const firstTitle = await text('.reader__title');
  await click('[data-reader-next]');
  const next = await page.evaluate(() => ({
    title: document.querySelector('.reader__title').textContent,
    prev: document.querySelector('[data-reader-prev]').textContent,
    crumb: document.querySelector('.crumb').textContent
  }));
  check('阅读器：下一篇真的换了内容', next.title !== firstTitle && next.title.length > 0 && next.crumb.includes(next.title), { firstTitle, next });
  check('阅读器：翻到最后一篇，下一篇说清楚为什么点不了', await page.evaluate(() => {
    const button = document.querySelector('[data-reader-next]');
    return button.disabled && button.textContent.includes('已是最后一篇');
  }), '');
  await page.keyboard.press('ArrowLeft');
  check('阅读器：← 回到上一篇', (await text('.reader__title')) === firstTitle, await text('.reader__title'));

  // DESIGN-SYSTEM §2/§7：一屏只有一个实心主按钮；只有一个返回；没有「换到别的位置」和第二个「去管理页」
  const chrome = await page.evaluate(() => {
    const visible = node => node.offsetParent !== null;
    const solid = [...document.querySelectorAll('.btn')].filter(visible)
      .filter(node => !/btn--(quiet|text|danger|danger-text|done|brand)/.test(node.className));
    const buttons = [...document.querySelectorAll('button, a')].filter(visible).map(node => node.textContent.trim());
    return {
      solid: solid.map(node => node.textContent.trim()),
      selects: document.querySelectorAll('select').length,
      back: buttons.filter(label => /返回/.test(label)).length,
      manager: buttons.filter(label => /^(去)?管理页$/.test(label)).length,
      move: document.body.textContent.includes('换到别的位置'),
      save: buttons.filter(label => /存批注|写回标签页|聚焦这个标签页/.test(label)).length,
      crumbLinks: [...document.querySelectorAll('[data-crumb] [data-go]')].map(node => node.dataset.go)
    };
  });
  check('阅读器：只有一个实心按钮「打开原页」', chrome.solid.length === 1 && chrome.solid[0] === '打开原页', chrome.solid);
  check('阅读器：一个返回、没有移动下拉、没有第二个管理页出口', chrome.back === 1 && chrome.selects === 0 && chrome.manager === 0 && !chrome.move && chrome.save === 0, chrome);
  check('阅读器：面包屑三级都能点并带定位目标', chrome.crumbLinks.length === 3 && chrome.crumbLinks.every(Boolean), chrome.crumbLinks);

  // 批注自动保存：停手 600ms 就存，状态一行「已存在本机」，翻走再翻回来还在
  await page.focus('#reader-note');
  await page.evaluate(() => { document.querySelector('#reader-note').value = ''; });
  await page.keyboard.type('新写的批注');
  const typing = await text('[data-note-state]');
  await new Promise(resolve => setTimeout(resolve, 900));
  const autosaved = await text('[data-note-state]');
  check('阅读器：批注停手后自动保存', /正在存/.test(typing) && autosaved === '已存在本机', { typing, autosaved });
  await page.evaluate(() => document.body.focus());
  await click('[data-reader-next]');
  await click('[data-reader-prev]');
  check('阅读器：翻走再翻回来批注还在', await page.$eval('#reader-note', node => node.value) === '新写的批注', await page.$eval('#reader-note', node => node.value));

  await page.evaluate(() => [...document.querySelectorAll('[data-note-chips] .chip')].find(node => node.dataset.chip === '配色参考').click());
  const tagToggled = await page.evaluate(() => [...document.querySelectorAll('[data-note-chips] .chip')]
    .find(node => node.dataset.chip === '配色参考').getAttribute('aria-pressed'));
  check('阅读器：标签可取消', tagToggled === 'false', tagToggled);
  const tagInput = await page.$eval('[data-tag-input]', node => ({ cls: node.className, h: node.getBoundingClientRect().height }));
  await page.focus('[data-tag-input]');
  await page.keyboard.type('耳环');
  await page.keyboard.press('Enter');
  const added = await page.evaluate(() => document.querySelector('[data-chip="耳环"]')?.getAttribute('aria-pressed'));
  check('阅读器：标签用 32px 胶囊输入，回车加上', /chip-input/.test(tagInput.cls) && Math.round(tagInput.h) === 32 && added === 'true', { tagInput, added });

  // 标签页：一行状态；标题被换掉时才出「改回红笺标题」
  await click('[data-write-title]');
  const fixed = await page.evaluate(() => ({
    status: document.querySelector('[data-tab-status]').textContent,
    button: document.querySelector('[data-write-title]').hidden
  }));
  check('阅读器：改回红笺标题有回执，按钮随即收起', (await toasts()).includes('标签页') && fixed.button && /已是红笺标题/.test(fixed.status), fixed);
  await go('reader.html?tab=closed');
  const closed = await page.evaluate(() => ({
    status: document.querySelector('[data-tab-status]').textContent,
    button: document.querySelector('[data-write-title]').hidden
  }));
  check('阅读器：?tab=closed 显示「页签已关」且不给改标题', closed.status === '页签已关' && closed.button, closed);
  await click('[data-open-original]');
  check('阅读器：「打开原页」在页签关着时新开', (await toasts()).includes('新标签页'), await toasts());

  // 归档：可撤销，自动翻到下一条
  await go('reader.html');
  const beforeArchive = await text('.reader__title');
  await click('[data-reader-archive]');
  const archived = await page.evaluate(() => ({
    title: document.querySelector('.reader__title').textContent,
    toast: document.querySelector('[data-toasts]')?.textContent || ''
  }));
  check('阅读器：归档后自动到下一条并给「撤销」', archived.title !== beforeArchive && archived.toast.includes('已归档') && archived.toast.includes('撤销'), archived);
  await page.evaluate(() => [...document.querySelectorAll('[data-toasts] .toast__action')].pop().click());
  check('阅读器：撤销把归档的那条放回来', (await text('.reader__title')) === beforeArchive, await text('.reader__title'));

  // 删除：在最底下，先确认；取消什么都不发生
  const order = await page.evaluate(() => {
    const side = [...document.querySelectorAll('[data-reader-side] button:not([hidden])')].filter(node => node.offsetParent !== null);
    return side[side.length - 1]?.dataset.readerDelete !== undefined;
  });
  check('阅读器：「删除这条」是侧栏最后一个控件', order, order);
  await click('[data-reader-delete]');
  const asking = await page.evaluate(() => ({
    open: !document.querySelector('[data-delete-confirm]').hidden,
    title: document.querySelector('.reader__title').textContent
  }));
  await click('[data-delete-cancel]');
  const cancelled = await page.evaluate(() => document.querySelector('[data-delete-confirm]').hidden);
  check('阅读器：删除先确认，取消不删', asking.open && asking.title === beforeArchive && cancelled, { asking, cancelled });
  await click('[data-reader-delete]');
  await click('[data-delete-confirm-go]');
  const deleted = await page.evaluate(() => ({
    title: document.querySelector('.reader__title').textContent,
    toast: document.querySelector('[data-toasts]')?.textContent || ''
  }));
  check('阅读器：确认后删除并可撤销', deleted.title !== beforeArchive && deleted.toast.includes('已删除') && deleted.toast.includes('撤销'), deleted);

  // 一条不剩：不是死胡同
  await go('reader.html');
  for (let i = 0; i < 3; i += 1) await click('[data-reader-archive]');
  const empty = await page.evaluate(() => ({
    empty: !document.querySelector('[data-reader-empty]').hidden,
    side: document.querySelector('[data-reader-side]').hidden,
    back: document.querySelector('[data-empty-back]').textContent
  }));
  check('阅读器：最后一条也归档后落到空状态并给回账号的路', empty.empty && empty.side && empty.back.includes('回到'), empty);

  // 没有封面：缩成色签，正文拿走宽度
  await go('reader.html?cover=0');
  const nocover = await page.evaluate(() => ({
    tile: !document.querySelector('[data-note-tile]').hidden,
    media: document.querySelector('.reader__media').offsetParent === null,
    tileBox: Math.round(document.querySelector('[data-note-tile]').getBoundingClientRect().width)
  }));
  check('阅读器：?cover=0 时封面缩成小色签', nocover.tile && nocover.media && nocover.tileBox <= 64, nocover);
  } // 阅读器块作用域结束

  /* ================= 注入层 ================= */
  await go('inject.html');
  check('注入层：面板默认开着，收藏按钮读作收起', await page.evaluate(() => ({
    open: document.querySelector('[data-capture]').hidden === false,
    expanded: document.querySelector('[data-fab]').getAttribute('aria-expanded')
  })).then(state => state.open && state.expanded === 'true'), '');
  await page.evaluate(() => document.querySelector('[data-capture-cancel]').click());
  check('注入层：取消收起面板', await page.evaluate(() => document.querySelector('[data-capture]').hidden === true), '');
  await click('[data-fab]');
  const panel = await page.evaluate(() => ({
    open: document.querySelector('[data-capture]').hidden === false,
    radios: document.querySelectorAll('input[name="pick"]').length,
    path: document.querySelector('[data-capture-chosen]')?.textContent
  }));
  check('注入层：点收藏按钮展开面板', panel.open, panel);
  check('注入层：笔记归属锁在这个号下面、没有可选列表', panel.radios === 0 && panel.path === '串珠领域 / 做手链的 / 花扑Huapu', panel);

  // 左侧 1 / 2 目录 + 右侧一次只显示一步：默认停在第一步，第二步还不露脸
  const stepper = await page.evaluate(() => ({
    nav: [...document.querySelectorAll('[data-step-go]')].map(node => ({
      key: node.getAttribute('data-step-go'),
      current: node.classList.contains('is-current'),
      state: node.querySelector('[data-step-state]').textContent.trim()
    })),
    step2Hidden: document.querySelector('[data-note-stage]').hidden,
    prevOff: document.querySelector('[data-step-prev]').disabled,
    nextOn: document.querySelector('[data-step-next]').disabled,
    home: document.querySelector('[data-capture-chosen]').textContent.trim()
  }));
  check('注入层：左侧目录两步、默认停在第 1 步',
    stepper.nav.length === 2 && stepper.nav[0].current && stepper.nav[1].state === '随后'
    && stepper.step2Hidden && stepper.prevOff && !stepper.nextOn, stepper);
  check('注入层：笔记默认落在这个号下面',
    stepper.home === '串珠领域 / 做手链的 / 花扑Huapu', stepper);

  // v0.7：每一步底栏只露出一个实心按钮——第 1 步是「下一步」，第 2 步是「收进红笺」
  const footOf = () => page.evaluate(() => {
    const shown = [...document.querySelectorAll('[data-capture] .capture__foot .btn')].filter(node => node.offsetParent !== null);
    return {
      solid: shown.filter(node => !node.classList.contains('btn--quiet') && !node.classList.contains('btn--text')).map(node => node.textContent.trim()),
      all: shown.map(node => node.textContent.trim())
    };
  });
  const foot1 = await footOf();
  check('注入层：第 1 步只有一个实心按钮「下一步」，「只收这个号」是次级、没有上一步',
    foot1.solid.length === 1 && foot1.solid[0].includes('下一步')
    && foot1.all.includes('只收这个号') && !foot1.all.some(t => t.includes('上一步')), foot1);

  await click('[data-step-next]');
  const stepped = await page.evaluate(() => ({
    step1Hidden: document.querySelector('[data-account-stage]').hidden,
    step2Hidden: document.querySelector('[data-note-stage]').hidden,
    prevOff: document.querySelector('[data-step-prev]').disabled,
    state: document.querySelector('[data-step-state="account"]').textContent.trim(),
    dest: document.querySelector('[data-capture-dest]').hidden === false
  }));
  // 下一步只是「认好」：号和笔记在「收进红笺」时一起落库（与扩展实现一致）；认好不弹提示（gate 16）
  const toastsAfterNext = await page.evaluate(() => document.querySelector('[data-toasts]')?.textContent || '');
  check('注入层：下一步认好这个号、才露出第 2 步（底栏写明归到哪），不弹提示',
    stepped.step1Hidden && !stepped.step2Hidden && !stepped.prevOff
    && stepped.state.includes('已认好') && stepped.dest && !toastsAfterNext.includes('收进'), { stepped, toastsAfterNext });
  const foot2 = await footOf();
  check('注入层：第 2 步只有一个实心按钮「收进红笺」，左边是上一步',
    foot2.solid.length === 1 && foot2.solid[0] === '收进红笺'
    && foot2.all.some(t => t.includes('上一步')) && !foot2.all.includes('只收这个号'), foot2);

  await click('[data-step-go="account"]');
  check('注入层：点左边目录 1 能回到第 1 步',
    await page.evaluate(() => document.querySelector('[data-note-stage]').hidden
      && !document.querySelector('[data-account-stage]').hidden), '');
  // 位置只能在第 1 步改方向：改了方向，第 2 步那行「归到」跟着变，号还是这个号
  await page.evaluate(() => [...document.querySelectorAll('input[name="stage-account-pick"]')].find(input => input.value.includes('中国风')).click());
  await click('[data-step-next]');
  const repicked = await page.evaluate(() => ({
    path: document.querySelector('[data-capture-chosen]')?.textContent.trim(),
    signature: document.querySelector('[data-signature-title]')?.textContent.trim()
  }));
  check('注入层：第 1 步换方向，笔记跟着号走到新方向', repicked.path === '串珠领域 / 中国风 / 花扑Huapu', repicked);
  await click('[data-back-account]');
  check('注入层：「回第 1 步改」能回到第 1 步',
    await page.evaluate(() => !document.querySelector('[data-account-stage]').hidden), '');
  await click('[data-step-next]');
  const noteDetail = await page.evaluate(() => ({
    text: document.querySelector('[data-note-text]')?.textContent || '',
    clamp: getComputedStyle(document.querySelector('[data-note-text]')).webkitLineClamp,
    cover: document.querySelector('[data-note-cover]')?.getBoundingClientRect().width || 0
  }));
  check('注入层：笔记详情是整段原文（不截断）且封面放大',
    noteDetail.text.includes("石头本身就很安静") && (noteDetail.clamp === "none" || !noteDetail.clamp) && noteDetail.cover >= 160, noteDetail);

  await page.evaluate(() => { document.querySelector('#inject-note').value = '留 2cm 余量'; });
  await click('[data-capture-confirm]');
  const captured = await page.evaluate(() => ({
    open: document.querySelector('[data-capture]').hidden === false,
    fab: document.querySelector('[data-fab]').textContent.trim(),
    toast: document.querySelector('[data-toasts]')?.textContent || '',
  }));
  check('注入层：收藏后面板收起、按钮变成已收进并提示归类',
    !captured.open && captured.fab.includes('已收进红笺') && captured.toast.includes('中国风 / 花扑Huapu'), captured);
  const afterSave = await page.evaluate(() => ({
    inline: document.querySelector('[data-inline-save]').textContent.trim(),
    title: document.title,
    undo: [...document.querySelectorAll('[data-toasts] .toast__action')].map(node => node.textContent.trim())
  }));
  check('注入层：作者行入口也变「已收进红笺」，标签页标题真的改了，回执带撤销',
    afterSave.inline === '已收进红笺' && afterSave.title.startsWith('花扑Huapu · ') && afterSave.undo.includes('撤销'), afterSave);
  await page.evaluate(() => [...document.querySelectorAll('[data-toasts] .toast__action')].find(node => node.textContent.trim() === '撤销').click());
  const undone = await page.evaluate(() => ({
    inline: document.querySelector('[data-inline-save]').textContent.trim(),
    title: document.title
  }));
  check('注入层：撤销后入口回到「收进红笺」、标签页标题还原',
    undone.inline === '收进红笺' && !undone.title.startsWith('花扑Huapu · '), undone);

  await page.reload({ waitUntil: 'networkidle0' });
  check('注入层：重开页面仍记得上次的方向',
    (await page.evaluate(() => document.querySelector('[data-capture-chosen]')?.textContent || '')).includes('中国风'),
    await page.evaluate(() => document.querySelector('[data-capture-chosen]')?.textContent));

  // 作者行只留一个红笺入口；只收号走弹窗第 1 步的「只收这个号」
  check('注入层：作者行只有一个红笺入口（不再另放「收藏这个账号」）',
    await page.evaluate(() => document.querySelectorAll('.host__byline-actions .btn').length === 2 && !document.querySelector('[data-account-save]')), '');
  await page.evaluate(() => document.querySelector('[data-stage-only]').click());
  check('注入层：只收这个号有回执、弹窗收起', await page.evaluate(() => ({
    toast: document.querySelector('[data-toasts]')?.textContent || '',
    open: document.querySelector('[data-capture]').hidden === false
  })).then(s => s.toast.includes('只收了') && !s.open), await toasts());

  // 备用浮标：作者行入口在视口里时不出现，滚走才出现
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise(resolve => setTimeout(resolve, 150));
  const fabTop = await page.evaluate(() => getComputedStyle(document.querySelector('[data-fab]')).visibility);
  await page.evaluate(() => window.scrollTo(0, 420));
  await new Promise(resolve => setTimeout(resolve, 300));
  const fabAway = await page.evaluate(() => getComputedStyle(document.querySelector('[data-fab]')).visibility);
  check('注入层：浮标只在作者行入口滚出视口时出现', fabTop === 'hidden' && fabAway === 'visible', { fabTop, fabAway });
  await page.evaluate(() => window.scrollTo(0, 0));

  await page.keyboard.press('Escape');
  check('注入层：Esc 收起面板', await page.evaluate(() => document.querySelector('[data-capture]').hidden === true), '');

  /* ================= 注入层 · 身份的两种退化态（Hallmark audit 2026-11-27） ================= */
  for (const kind of ['loading', 'unreadable']) {
    await go(`inject.html?state=${kind}`);
    const degraded = await page.evaluate(k => ({
      identityHidden: document.querySelector('[data-identity]').hidden,
      shown: !document.querySelector(k === 'loading' ? '[data-identity-loading]' : '[data-identity-unreadable]').hidden,
      nextDisabled: document.querySelector('[data-step-next]').disabled,
      why: document.querySelector('[data-step-next]').title,
      preview: document.querySelector('[data-signature-title]').textContent.trim()
    }), kind);
    check(`注入层：${kind === 'loading' ? '正在认作者' : '认不出作者'}时不猜——下一步禁用并写明原因，标题预览不出现猜的名字`,
      degraded.identityHidden && degraded.shown && degraded.nextDisabled && degraded.why.length > 0
      && !degraded.preview.includes('Huapu'), degraded);
  }
  await click('[data-identity-manual]');
  check('注入层：认不出时「手动填账号」打开更正表单并恢复下一步',
    await page.evaluate(() => !document.querySelector('[data-identity-form]').hidden
      && !document.querySelector('[data-step-next]').disabled), '');

  /* ================= 注入层 · 账号主页（2026-11-22 补充场景） ================= */
  await go('inject.html');

  // 你框的第一块：顶栏入口 → 账号归纳面板（不是笔记面板）
  await click('[data-profile-save]');
  check('主页：顶栏「收进红笺」展开账号归纳面板',
    await page.evaluate(() => document.querySelector('[data-account-panel]').hidden === false), '');
  // v0.7：账号气泡挂在按钮正下方、整块落在视口里，不盖住按钮本身（以前是 960×800 的块掉在页尾）
  const acctBox = await page.evaluate(() => {
    const p = document.querySelector('[data-account-panel]').getBoundingClientRect();
    const b = document.querySelector('[data-profile-save]').getBoundingClientRect();
    return { top: Math.round(p.top), bottom: Math.round(p.bottom), right: Math.round(p.right), width: Math.round(p.width), btnBottom: Math.round(b.bottom), btnRight: Math.round(b.right), vh: innerHeight };
  });
  check('主页：账号气泡挂在按钮下方、右缘对齐、不出视口',
    acctBox.top >= acctBox.btnBottom && acctBox.bottom <= acctBox.vh && Math.abs(acctBox.right - acctBox.btnRight) <= 1 && acctBox.width <= 400, acctBox);
  const acct = await page.evaluate(() => ({
    identity: document.querySelector('[data-account-identity-name]')?.textContent.trim(),
    badge: document.querySelector('[data-account-identity-badge]')?.textContent.trim(),
    chosen: document.querySelector('[data-account-chosen]')?.textContent.trim()
  }));
  check('主页：账号默认识别 + 归纳默认位置',
    acct.identity === '晶石记事' && acct.badge === '按当前主页' && acct.chosen.includes('蓝色水晶'), acct);
  await page.evaluate(() => [...document.querySelectorAll('input[name="account-pick"]')]
    .find(input => input.value.includes('中国风')).click());
  check('主页：归纳位置切换同步',
    (await page.evaluate(() => document.querySelector('[data-account-chosen]').textContent)).includes('中国风'), '');
  await page.evaluate(() => { document.querySelector('#account-note').value = '周一上新'; });
  await click('[data-account-confirm]');
  const acctDone = await page.evaluate(() => ({
    panel: document.querySelector('[data-account-panel]').hidden,
    pill: document.querySelector('[data-profile-save]').textContent.trim(),
    toast: document.querySelector('[data-toasts]')?.textContent || ''
  }));
  check('主页：收藏后收起、入口变已收进并带归纳回执',
    acctDone.panel && acctDone.pill.includes('已收进红笺') && acctDone.toast.includes('中国风'), acctDone);

  // 你框的第二块：网格卡片的书签角标 → 快捷收藏气泡
  await page.evaluate(() => document.querySelector('[data-card-save="c1"]').click());
  check('主页：卡片角标打开快捷气泡',
    await page.evaluate(() => document.querySelector('[data-card-pop]').hidden === false), '');
  const pop = await page.evaluate(() => ({
    title: document.querySelector('[data-card-pop-title]')?.textContent.trim(),
    chosen: document.querySelector('[data-card-chosen]')?.textContent.trim(),
    radios: document.querySelectorAll('input[name="card-pick"]').length,
    inViewport: (() => { const r = document.querySelector('[data-card-pop]').getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()
  }));
  check('主页：气泡带笔记标题、归属锁在主页主人下面且不出视口',
    pop.title.includes('水晶寓意') && pop.radios === 0 && pop.chosen === '串珠领域 / 中国风 / 晶石记事' && pop.inViewport, pop);
  await click('[data-card-star]');
  check('主页：星标可点亮为标识',
    (await page.evaluate(() => document.querySelector('[data-card-star]').getAttribute('aria-pressed'))) === 'true', '');
  await page.evaluate(() => { document.querySelector('#card-note').value = '照抄配色'; });
  await click('[data-card-confirm]');
  const cardDone = await page.evaluate(() => ({
    pop: document.querySelector('[data-card-pop]').hidden,
    chip: document.querySelector('[data-card-save="c1"]').className,
    toast: document.querySelector('[data-toasts]')?.textContent || ''
  }));
  check('主页：快捷收藏后角标变实色并带标识/笔记回执',
    cardDone.pop && cardDone.chip.includes('is-on') &&
    cardDone.toast.includes('水晶寓意') && cardDone.toast.includes('已标星'), cardDone);
  await page.evaluate(() => document.querySelector('[data-card-save="c2"]').click());
  check('主页：已收进的卡片再点只提示、不开气泡',
    await page.evaluate(() => document.querySelector('[data-card-pop]').hidden === true), '');
  await page.evaluate(() => document.querySelector('[data-card-save="c3"]').click());
  await page.keyboard.press('Escape');
  check('主页：Esc 分层——先收气泡，笔记面板不动', await page.evaluate(() => ({
    pop: document.querySelector('[data-card-pop]').hidden,
    capture: document.querySelector('[data-capture]').hidden === false
  })).then(s => s.pop && s.capture), '');

  /* ================= 注入层 · 场景三 · 右键记笔记（参考稀土掘金） ================= */
  await go('inject.html');

  // 右键弹我们自己的菜单（真实扩展由 contextMenus API 注入）
  await page.evaluate(() => {
    const page = document.querySelector('[data-notebook-page]');
    const rect = page.getBoundingClientRect();
    page.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
      clientX: Math.round(rect.left + 60), clientY: Math.round(rect.top + 40)
    }));
  });
  check('右键：模拟宿主页上弹出红笺菜单',
    await page.evaluate(() => document.querySelector('[data-ctx-menu]').hidden === false), '');
  check('右键：菜单里有「记个笔记」',
    (await page.evaluate(() => document.querySelector('[data-ctx-notebook]')?.textContent || '')).includes('记个笔记'), '');

  // 划选文字 → 右键 → 引文自动带进气泡
  await page.evaluate(() => {
    const text = document.querySelector('[data-notebook-text]').firstChild;
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 8);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.evaluate(() => {
    const page = document.querySelector('[data-notebook-page]');
    const rect = page.getBoundingClientRect();
    page.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
      clientX: Math.round(rect.left + 60), clientY: Math.round(rect.top + 40)
    }));
  });
  await page.evaluate(() => document.querySelector('[data-ctx-notebook]').click());
  const nb = await page.evaluate(() => ({
    open: document.querySelector('[data-notebook-pop]').hidden === false,
    menu: document.querySelector('[data-ctx-menu]').hidden,
    quote: document.querySelector('[data-nb-quote]').value,
    chosen: document.querySelector('[data-nb-chosen]')?.textContent.trim(),
    inViewport: (() => { const r = document.querySelector('[data-notebook-pop]').getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()
  }));
  check('右键：点「记个笔记」收菜单、开气泡，划选原文自动成引文',
    nb.open && nb.menu && nb.quote.includes('海蓝宝') && nb.chosen === (await page.evaluate(() => document.querySelector('input[name="nb-pick"]:checked')?.value.trim())) && nb.inViewport, nb);
  await click('[data-nb-star]');
  check('右键：星标可点亮',
    (await page.evaluate(() => document.querySelector('[data-nb-star]').getAttribute('aria-pressed'))) === 'true', '');
  await page.evaluate(() => { document.querySelector('#nb-note').value = '配金线别配银线'; });
  await click('[data-nb-confirm]');
  const nbDone = await page.evaluate(() => ({
    pop: document.querySelector('[data-notebook-pop]').hidden,
    receipt: document.querySelector('[data-notebook-receipt]').hidden === false,
    receiptText: document.querySelector('[data-notebook-receipt-text]')?.textContent || '',
    toast: document.querySelector('[data-toasts]')?.textContent || ''
  }));
  check('右键：记完有回执，引文与星标都算数',
    nbDone.pop && nbDone.receipt && nbDone.receiptText.includes('引文已带上') &&
    nbDone.toast.includes('已标星'), nbDone);
  // 无划选 → 引文段落整段隐藏
  await page.evaluate(() => { window.getSelection().removeAllRanges(); });
  await page.evaluate(() => {
    const page = document.querySelector('[data-notebook-page]');
    const rect = page.getBoundingClientRect();
    page.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
      clientX: Math.round(rect.left + 60), clientY: Math.round(rect.top + 40)
    }));
  });
  await page.evaluate(() => document.querySelector('[data-ctx-notebook]').click());
  check('右键：没划选就没有引文段',
    await page.evaluate(() => document.querySelector('[data-nb-quote]').closest('.pick').hidden === true), '');
  await page.keyboard.press('Escape');
  check('右键：Esc 收气泡（分层第一优先）',
    await page.evaluate(() => document.querySelector('[data-notebook-pop]').hidden === true), '');

  /* ================= 注入层 · 场景二延伸 · 点卡片进详情 ================= */
  await go('inject.html');

  await page.evaluate(() => document.querySelector('[data-card-open="c1"]').click());
  const detail = await page.evaluate(() => ({
    open: document.querySelector('[data-detail-overlay]').hidden === false,
    title: document.querySelector('[data-detail-title]')?.textContent.trim(),
    author: document.querySelector('[data-detail-author]')?.textContent.trim(),
    cover: document.querySelector('[data-detail-cover]')?.getAttribute('src') || '',
    entries: [...document.querySelectorAll('[data-detail-overlay] .noteview__actions .btn')].map(b => b.textContent.trim()),
    barItems: document.querySelectorAll('[data-detail-overlay] .noteview__bar-item').length
  }));
  check('详情：点卡片弹出详情浮层，作者行带两个入口、互动条让位',
    detail.open && detail.title.includes('水晶寓意') && detail.author === '晶石记事' &&
    detail.cover.includes('note-zhenzhu') && detail.entries[0] === '收进红笺' &&
    detail.entries[1] === '关注' && detail.barItems >= 3, detail);

  await click('[data-detail-save]');
  const detailCapture = await page.evaluate(() => ({
    open: document.querySelector('[data-capture]').hidden === false,
    title: document.querySelector('[data-capture-title]')?.textContent.trim(),
    identity: document.querySelector('[data-identity-name]')?.textContent.trim()
  }));
  check('详情：浮层里的「收进红笺」开同一条笔记的面板（标题与身份跟它走）',
    detailCapture.open && detailCapture.title.includes('水晶寓意') && detailCapture.identity === '晶石记事',
    detailCapture);

  await page.keyboard.press('Escape');
  check('详情：Esc 先收藏藏面板、浮层不动', await page.evaluate(() => ({
    capture: document.querySelector('[data-capture]').hidden,
    overlay: document.querySelector('[data-detail-overlay]').hidden === false
  })).then(s => s.capture && s.overlay), '');
  await page.keyboard.press('Escape');
  check('详情：再按 Esc 收浮层',
    await page.evaluate(() => document.querySelector('[data-detail-overlay]').hidden === true), '');

  await page.evaluate(() => document.querySelector('[data-card-open="c2"]').click());
  const second = await page.evaluate(() => ({
    title: document.querySelector('[data-detail-title]')?.textContent.trim(),
    cover: document.querySelector('[data-detail-cover]')?.getAttribute('src') || ''
  }));
  check('详情：换一张卡，标题与封面跟着换', second.title.includes('十二星座') && second.cover.includes('note-zijingshui'), second);
  await page.evaluate(() => document.querySelector('.noteview__backdrop').click());
  check('详情：点遮罩也能收浮层',
    await page.evaluate(() => document.querySelector('[data-detail-overlay]').hidden === true), '');

  /* ================= 弹窗与菜单 ================= */
  await go('dialogs.html');
  await page.evaluate(() => { const input = document.querySelector('#dlg-confirm'); input.value = '串珠领域'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  check('弹窗：打出领域名才解锁删除', await page.evaluate(() => !document.querySelector('[data-demo-delete]').disabled), '');
  await page.evaluate(() => { const input = document.querySelector('#dlg-confirm'); input.value = '串珠'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  check('弹窗：打错名字重新锁上', await page.evaluate(() => document.querySelector('[data-demo-delete]').disabled), '');

  await page.evaluate(() => [...document.querySelectorAll('[data-demo-chips] .chip')].find(node => node.textContent === '灵感').click());
  const tagSummary = await text('[data-tag-summary]');
  check('弹窗：标签可切换且摘要跟着变', tagSummary.includes('灵感'), tagSummary);

  await page.evaluate(() => { document.querySelector('#dlg-name').value = '配色参考'; document.querySelector('[data-demo-create]').click(); });
  const created = await page.evaluate(() => ({
    result: document.querySelector('[data-new-result]').textContent,
    toast: document.querySelector('[data-toasts]').textContent
  }));
  check('弹窗：新建方向落到结果行并给回执', created.result.includes('配色参考') && created.toast.includes('新建'), created);

  await page.evaluate(() => { document.querySelector('#dlg-paste').value = '{"app":"小红书"}'; document.querySelector('[data-demo-import]').click(); });
  const rejected = await page.evaluate(() => ({
    help: document.querySelector('[data-demo-import-help]').textContent,
    error: document.querySelector('[data-demo-import-help]').classList.contains('field__help--error')
  }));
  check('弹窗：导入拒绝外部 JSON 并说明原因', rejected.error && rejected.help.includes('app'), rejected);

  await page.evaluate(() => document.querySelector('[data-demo-sample]').click());
  await page.evaluate(() => document.querySelector('[data-demo-import]').click());
  const accepted = await page.evaluate(() => document.querySelector('[data-demo-import-help]').textContent);
  check('弹窗：示例 JSON 校验通过', accepted.includes('校验通过'), accepted);

  await page.evaluate(() => document.querySelector('[data-demo-bulk-clear]').click());
  check('弹窗：批量条可清空', (await text('[data-demo-bulk-count]')) === '已选 0 项', await text('[data-demo-bulk-count]'));

  await page.evaluate(() => document.querySelector('[data-demo-key="search"]').click());
  check('弹窗：快捷键条目给出对应动作', (await toasts()).includes('⌘K'), await toasts());

  check('页面无运行时错误', errors.length === 0, errors.slice(0, 4));

  } finally {
    await browser.close();
  }
  const failed = results.filter(result => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 项通过`);
  if (failed.length) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
