/* 红笺 · M0 侧边栏渲染与零联网门禁
 *
 * 用途：不依赖「扩展真的被 Chrome 加载」，用本地 file:// 打开侧边栏页，
 * 注入一个最小的 chrome stub 模拟扩展上下文，验证：
 *   - HTML / CSS / JS 都能正常渲染，扩展 API 缺席时会优雅降级；
 *   - 页面不发出任何 http(s) 请求（R4 的运行期证据，和 probe 的零副作用断言同思路）；
 *   - 没有未捕获的运行时错误。
 *
 *   - 真挂载一条（chrome.runtime.id 存在 + 种一棵树）：四层树都渲染出来，并且
 *     每一层都不带浏览器默认盘符、缩进只由行内 padding 体现（2026-11-24 回归项：
 *     侧边栏的嵌套 <ul> 曾把浏览器默认的 ○ / ▪ 漏在每一层左边）。
 *
 * 依赖：puppeteer-core（与 prototype/.hallmark 的门禁同一份），可用 NODE_PATH 指向全局 node_modules。
 * CHROME_PATH 未设置时用本机默认安装路径。
 *
 * 注意：这一条不能替代「chrome://extensions 里 load unpacked」的人工验收。
 * 新版 Chrome 会拒绝命令行加载扩展的开关，自动化实例里看不到扩展 target。
 */
'use strict';

const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const manifestVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8')).version;
const PAGE = path.join(ROOT, 'extension', 'sidepanel', 'sidepanel.html');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch (error) {
  console.error('FAIL  缺少 puppeteer-core —— 请设置 NODE_PATH 指向全局 node_modules');
  process.exit(1);
}

const results = [];
const record = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

/* 种一棵最小四层树：领域 → 方向 → 账号 → 笔记（只为验证层级渲染，不追求数据完整） */
const seedBoard = {
  version: 1,
  domains: [{
    id: 'd1', name: '串珠领域', createdAt: 1, directions: [{
      id: 'r1', name: '水晶', createdAt: 1, accounts: [
        { id: 'a1', name: '花朴HUAPU', avatar: '', noteIds: ['n1'], createdAt: 1,
          profile: { redId: 'huapu0826', ipLocation: '山东', stats: { follows: '15', fans: '251', likes: '1万' } } }
      ]
    }]
  }],
  notes: {
    n1: { id: 'n1', title: '安静的蓝调色 淡淡的天空蓝', accountId: 'a1', accountName: '花朴HUAPU', avatar: '',
      domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '水晶', annotation: '她的配线留了 2cm 余量', tags: [],
      savedAt: 100, tabTitle: '花朴HUAPU · 安静的蓝调色 淡淡的天空蓝', href: 'https://www.xiaohongshu.com/explore/n1' }
  },
  lastPath: null
};

(async () => {
  if (!fs.existsSync(CHROME)) {
    record('Chrome 可执行文件存在', false, CHROME);
    process.exit(1);
  }
  if (!fs.existsSync(PAGE)) {
    record('侧边栏页面存在', false, PAGE);
    process.exit(1);
  }

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files']
  });

  try {
    const page = await browser.newPage();
    const pageErrors = [];
    const requests = [];
    page.on('pageerror', e => pageErrors.push(e.message));
    page.on('request', r => requests.push(r.url()));

    /* 模拟扩展上下文：只提供这一页会用到的两个 API（版本经参数传入——闭包不序列化） */
    await page.evaluateOnNewDocument((v) => {
      window.chrome = {
        runtime: {
          getManifest: () => ({ version: v }),
          lastError: undefined
        },
        storage: {
          local: { get: (_key, callback) => callback({}) }
        }
      };
    }, manifestVersion);

    await page.goto('file:///' + PAGE.split(path.sep).join('/'), { waitUntil: 'load' });
    await new Promise(r => setTimeout(r, 200));

    const state = await page.evaluate(() => ({
      text: document.body.innerText,
      version: document.getElementById('check-version').textContent.trim(),
      storage: document.getElementById('check-storage').textContent.trim(),
      storageOk: document.getElementById('check-storage').classList.contains('is-ok'),
      bodyBg: getComputedStyle(document.body).backgroundColor,
      markBg: getComputedStyle(document.querySelector('.mark')).backgroundColor
    }));

    record('侧边栏渲染出空态文案',
      state.text.includes('红笺') && state.text.includes('侧边栏已就绪'));
    record('扩展版本从 getManifest 读出', state.version === manifestVersion, state.version);
    record('本地存储自检显示可读', state.storage === '可读' && state.storageOk, state.storage);
    record('设计令牌 CSS 生效',
      state.bodyBg !== 'rgba(0, 0, 0, 0)' && state.markBg !== 'rgba(0, 0, 0, 0)',
      `body=${state.bodyBg} mark=${state.markBg}`);
    record('零对外请求（R4）',
      requests.every(u => /^(file:|data:|blob:)/i.test(u)),
      `${requests.length} 个请求，全部为本地`);
    record('无未捕获运行时错误', pageErrors.length === 0, pageErrors.join('；'));

    /* 真挂载树（2026-11-24 回归）：四层都渲染，且任何一层都不带浏览器默认盘符。
     * 侧边栏的 DomainTree 用嵌套 <ul role="group">，基础 .rn-tree 只归零了根节点，
     * 曾让每一层左边挂上一个 ○ / ▪ —— 这里把「没有盘符 + 缩进只来自行内 padding」钉住。 */
    const tree = await browser.newPage();
    const treeErrors = [];
    tree.on('pageerror', e => treeErrors.push(e.message));
    await tree.setViewport({ width: 420, height: 900, deviceScaleFactor: 1 });
    await tree.evaluateOnNewDocument((v, b, liveTabs) => {
      window.chrome = {
        runtime: { id: 'probe', getManifest: () => ({ version: v }), lastError: undefined,
          onMessage: { addListener: () => {} }, sendMessage: () => Promise.resolve(undefined) },
        storage: {
          local: {
            get: async (key) => (key === 'rednote.board.v1' ? { 'rednote.board.v1': b } : {}),
            /* 归档这类动作的唯一出口是写 storage：桩里留下来给断言读 */
            set: async (obj) => { (window.__writes = window.__writes || []).push(obj); }
          },
          onChanged: { addListener: () => {} }
        },
        /* 侧边栏选中卡的「这条笔记所在的标签页」会问一次页签 */
        tabs: { query: async () => liveTabs, create: () => {}, update: async () => ({}) },
        windows: { update: async () => ({}) }
      };
    }, manifestVersion, seedBoard, [{ id: 21, title: '小红书 - 你的生活兴趣社区',
      url: 'https://www.xiaohongshu.com/explore/n1', windowId: 2 }]);
    await tree.goto('file:///' + PAGE.split(path.sep).join('/'), { waitUntil: 'load' });
    await new Promise(r => setTimeout(r, 400));

    const treeState = await tree.evaluate(() => {
      const lists = [...document.querySelectorAll('.rn-tree ul')];
      return {
        rows: [...document.querySelectorAll('.rn-tree li > .rn-node, .rn-tree li > *:not(ul)')]
          .map(n => (n.textContent || '').replace(/\s+/g, ' ').trim()),
        markers: [...document.querySelectorAll('.rn-tree, .rn-tree > li, .rn-tree ul, .rn-tree ul > li')]
          .map(el => getComputedStyle(el).listStyleType),
        listPad: lists.map(u => getComputedStyle(u).paddingLeft),
        listMargin: lists.map(u => getComputedStyle(u).marginLeft),
        accountPad: (() => {
          const a = document.querySelector('.rn-node--account');
          return a ? getComputedStyle(a).paddingLeft : '';
        })()
      };
    });
    record('侧边栏真挂载出四层树',
      treeState.rows.length >= 4
        && treeState.rows.some(t => t.includes('串珠领域'))
        && treeState.rows.some(t => t.includes('水晶'))
        && treeState.rows.some(t => t.includes('花朴HUAPU'))
        && treeState.rows.some(t => t.includes('安静的蓝调色')),
      `${treeState.rows.length} 行：${treeState.rows.slice(0, 6).join(' | ')}`);
    record('侧边栏每一层都不带浏览器默认盘符（○ / ▪ 回归）',
      treeState.markers.length > 0 && treeState.markers.every(v => v === 'none'),
      treeState.markers.join(','));
    record('侧边栏嵌套列表不靠浏览器缩进（padding / margin 归零）',
      treeState.listPad.every(v => v === '0px') && treeState.listMargin.every(v => v === '0px'),
      `padding=${[...new Set(treeState.listPad)].join('/')} margin=${[...new Set(treeState.listMargin)].join('/')}`);
    record('侧边栏账号行的层级缩进只来自行内 padding', treeState.accountPad === '36px', treeState.accountPad);
    record('侧边栏树无未捕获运行时错误', treeErrors.length === 0, treeErrors.join('；'));

    /* 选中一条笔记：卡片里给出「这条笔记所在的标签页」（现在显示 / 写入之后 + 聚焦按钮） */
    await tree.evaluate(() => {
      const row = [...document.querySelectorAll('.rn-node--note')].find(x => x.textContent.includes('安静的蓝调色'));
      if (row) row.click();
    });
    await tree.waitForFunction(() => {
      const now = document.querySelector('[data-tab-now]');
      return !!now && !now.textContent.includes('正在看');
    }, { timeout: 5000 });
    const tabCard = await tree.evaluate(() => ({
      now: (document.querySelector('[data-tab-now]') || {}).textContent || '',
      after: (document.querySelector('[data-tab-title]') || {}).textContent || '',
      focusDisabled: (document.querySelector('[data-focus-tab]') || {}).disabled
    }));
    record('侧边栏选中卡显示「这条笔记所在的标签页」对照',
      tabCard.now.includes('小红书 - 你的生活兴趣社区') &&
      tabCard.after === '花朴HUAPU · 安静的蓝调色 淡淡的天空蓝' && !tabCard.focusDisabled,
      `${tabCard.now} → ${tabCard.after}`);

    /* 职责边界（需求 §5.4 / F1）：侧边栏只「看和归位」，不写批注 ——
       选中卡里必须没有批注输入框，只有一行只读摘要 + 「在管理页打开」。 */
    const boundary = await tree.evaluate(() => {
      const detail = document.querySelector('[data-selected]');
      const note = document.querySelector('[data-panel-annotation]');
      return {
        inputs: detail ? detail.querySelectorAll('input, textarea').length : -1,
        note: note ? note.textContent.trim() : '',
        managerBtn: !!document.querySelector('[data-panel-open-manager]'),
        archiveBtn: !!document.querySelector('[data-panel-archive]'),
        avatar: document.querySelectorAll('.rn-tree .rn-node__avatar').length,
        dirCount: [...document.querySelectorAll('.rn-node--direction .rn-node__count')].length,
        annoTag: document.querySelectorAll('.rn-tree .rn-node__tag--live').length
      };
    });
    record('侧边栏不写批注（只读摘要 + 在管理页打开），树上补出头像 / 方向计数 / 有批注标记',
      boundary.inputs === 0 && boundary.note.length > 0 && boundary.managerBtn && boundary.archiveBtn &&
      boundary.avatar >= 1 && boundary.dirCount >= 1 && boundary.annoTag >= 1,
      JSON.stringify(boundary));

    /* v0.7（2026-11-27）选中条：只有一个实心「打开原页」，「在管理页打开」是文字链；没有换位置下拉；
       顶栏不再有「全屏工作台」，筛选行不再塞按钮；底栏收成一行，设置进「⋯」 */
    const v07 = await tree.evaluate(() => {
      const sel = document.querySelector('[data-selected]');
      const solid = [...sel.querySelectorAll('button.rn-btn')].filter(b =>
        !/rn-btn--(quiet|text|danger|danger-text)/.test(b.className)).map(b => b.textContent.trim());
      return {
        solid,
        managerIsText: document.querySelector('[data-panel-open-manager]').className.includes('rn-btn--text'),
        selects: sel.querySelectorAll('select').length,
        toolbarButtons: [...document.querySelectorAll('.rn-sp-filters button')].filter(b => !b.hasAttribute('data-view')).length,
        fullscreen: [...document.querySelectorAll('button')].some(b => b.textContent.trim() === '全屏工作台'),
        signature: (document.querySelector('[data-title-signature]') || {}).textContent || ''
      };
    });
    record('选中条只有一个实心「打开原页」，管理页是文字链，没有换位置下拉，筛选行只剩三段',
      v07.solid.length === 1 && v07.solid[0] === '打开原页' && v07.managerIsText && v07.selects === 0
      && v07.toolbarButtons === 0 && !v07.fullscreen && v07.signature.includes('安静的蓝调色'), JSON.stringify(v07));

    /* 视图三段（对齐 prototype/side-panel.html）：全部 / 有批注 / 未归档。
     * 归档是本地动作，侧边栏的「未归档」只列没收起来的；收起来之后选中卡按钮翻成「未归档」。 */
    const views = await tree.evaluate(() => ({
      segs: [...document.querySelectorAll('[data-view]')].map(b => `${b.dataset.view}:${b.textContent.trim()}`)
    }));
    record('侧边栏三段视图与原型一致（全部 / 有批注 / 未归档）',
      views.segs.join('|') === 'all:全部|annotated:有批注|unarchived:未归档', views.segs.join('|'));

    /* 键盘路径（原型 side-panel.js）：⌘K 聚焦搜索、Esc 清空并松开焦点 */
    await tree.evaluate(() => document.body.focus());
    await tree.keyboard.down('Control');
    await tree.keyboard.press('k');
    await tree.keyboard.up('Control');
    const focused = await tree.evaluate(() => document.activeElement?.tagName || '');
    await tree.keyboard.type('安静的');
    await tree.evaluate(() => { document.querySelector('.rn-search input').blur(); });
    await tree.evaluate(() => { document.querySelector('.rn-search input').focus(); });
    await tree.keyboard.press('Escape');
    const afterEsc = await tree.evaluate(() => ({
      active: document.activeElement?.tagName || '',
      value: document.querySelector('.rn-search input').value,
      tree: document.querySelectorAll('.rn-tree .rn-node').length
    }));
    record('侧边栏键盘路径：⌘/Ctrl+K 聚焦搜索、Esc 清空搜索并回到树上',
      focused === 'INPUT' && afterEsc.value === '' && afterEsc.active === 'BODY' && afterEsc.tree >= 4,
      `聚焦=${focused} / Esc 后=${JSON.stringify(afterEsc)}`);

    await tree.evaluate(() => { document.querySelector('[data-panel-archive]').click(); });
    await tree.waitForFunction(() => {
      const btn = document.querySelector('[data-panel-archive]');
      return !!btn && btn.textContent.trim() === '未归档';
    }, { timeout: 5000 });
    await tree.evaluate(() => { document.querySelector('[data-view="unarchived"]').click(); });
    await tree.waitForFunction(() => {
      const foot = document.querySelector('[data-panel-filter-count]');
      return !!foot && foot.textContent.includes('没归档的');
    }, { timeout: 5000 });
    const archiveView = await tree.evaluate(() => ({
      foot: (document.querySelector('[data-panel-filter-count]') || {}).textContent || '',
      /* 2026-11-30 按原型改：筛选是「往里看」——不符合的行 hidden，计数永远等于看得见的行数。
         未归档 0 篇时树上是空态 + 出口，而不是一排灰行。 */
      treeRows: document.querySelectorAll('.rn-tree .rn-node').length,
      archivedRow: [...document.querySelectorAll('.rn-tree .rn-node--note')].some(n => n.textContent.includes('安静的蓝调色')),
      emptyTitle: (document.querySelector('.rn-empty--inline .rn-empty__title') || {}).textContent || '',
      emptyAction: (document.querySelector('.rn-empty--inline .rn-btn') || {}).textContent || '',
      writes: (window.__writes || []).filter(w => w['rednote.board.v1']).length,
      archived: (() => {
        const writes = (window.__writes || []).filter(w => w['rednote.board.v1']);
        const b = writes.length ? writes[writes.length - 1]['rednote.board.v1'] : null;
        return b ? Object.keys(b.notes).filter(k => b.notes[k].archived) : [];
      })(),
      archiveBtn: document.querySelector('[data-panel-archive]').textContent.trim()
    }));
    record('侧边栏「归档」落盘；「未归档」把归档的那条收起来并给出空态出口',
      archiveView.archived.join(',') === 'n1' && archiveView.archiveBtn === '未归档' &&
      archiveView.foot.includes('没归档的 0 篇') && archiveView.treeRows === 0 &&
      !archiveView.archivedRow && archiveView.emptyTitle === '都归档了' && archiveView.emptyAction === '看全部' &&
      archiveView.writes >= 1,
      `${archiveView.foot.trim()} / 行=${archiveView.treeRows} / 空态=${archiveView.emptyTitle}·${archiveView.emptyAction} / 已归档=${archiveView.archived.join(',')}`);
    await tree.evaluate(() => { document.querySelector('[data-view="unarchived"]').click(); });

    /* 降级路径：完全没有 chrome 对象时也不能白屏或抛错 */
    const bare = await browser.newPage();
    const bareErrors = [];
    bare.on('pageerror', e => bareErrors.push(e.message));
    await bare.goto('file:///' + PAGE.split(path.sep).join('/'), { waitUntil: 'load' });
    const bareText = await bare.evaluate(() => document.body.innerText);
    record('缺少扩展 API 时优雅降级',
      bareText.includes('侧边栏已就绪') && bareErrors.length === 0,
      bareErrors.join('；'));
  } finally {
    await browser.close();
  }

  const passed = results.filter(r => r.ok).length;
  console.log(`\n${passed}/${results.length} 项通过`);
  if (passed !== results.length) process.exit(1);
})().catch(e => {
  console.error('FAIL  运行期异常：' + e.message);
  process.exit(1);
});
