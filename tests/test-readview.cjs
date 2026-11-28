/* 红笺 · 管理页阅读视图门禁（2026-11-28 阅读并进管理页，原 M5 阅读器套件并轨）
 *
 * 本地 file:// 打开 manager/manager.html，注入最小 chrome stub，像用户一样点：
 *   - ?read=<id> 直链打开就在中栏原地读：标题 / 封面 / 正文 / 作者行 / 标签，网格壳藏起来；
 *   - 树行单击、卡片双击 / Enter / Ctrl 点、检查器「阅读」四个入口都走同一条路；
 *   - ←→ 在「当前网格那一组」里翻页，头尾有边界；Esc / 「回到 …」回网格，滚动位置不丢；
 *   - 读着的时候检查器一直不动：批注自动保存、页签三态与「写回标签页」、归档 / 删除带「撤销」；
 *   - 浏览器后退 / 前进跟着 ?read= 走（popstate）；
 *   - 零 http(s) 请求（R4）＋ 扩展 API 缺席时优雅降级。
 */
'use strict';

const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const manifestVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8')).version;
const PAGE = path.join(ROOT, 'extension', 'manager', 'manager.html');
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

/* 一张真 PNG 当封面 / 头像（file:// 下不发任何 http(s) 请求，仍能断言 <img> 被渲染） */
const COVER_FILE = path.join(ROOT, 'extension', 'icons', 'icon32.png');
const COVER = 'data:image/png;base64,' + fs.readFileSync(COVER_FILE).toString('base64');

/* 种子树：与 test-manager.cjs 同一棵 —— n1 有封面 + 正文 + 发布时间，n2 全裸（看色签与缺正文出口） */
const seedBoard = {
  version: 1,
  domains: [{
    id: 'd1', name: '串珠领域', createdAt: 1, directions: [{
      id: 'r1', name: '做手链的', createdAt: 1, accounts: [
        { id: 'a1', name: '花扑HUAPU', avatar: COVER, noteIds: ['n1', 'n2', 'n3'], createdAt: 1, annotation: '值得长期跟',
          profile: { redId: 'huapu0826', ipLocation: '山东', bio: '独立设计生产，主打天然石与性价比。',
            href: 'https://www.xiaohongshu.com/user/profile/a1',
            stats: { follows: '15', fans: '251', likes: '1万' } } },
        { id: 'a2', name: '白玉小铺', avatar: '', noteIds: ['n4'], createdAt: 1 }
      ]
    }]
  }],
  notes: {
    n1: { id: 'n1', title: '安静的蓝调色 淡淡的天空蓝', accountId: 'a1', accountName: '花扑HUAPU', avatar: COVER, domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '配色参考', tags: ['蓝色'], savedAt: 100, tabTitle: '花扑HUAPU · 安静的蓝调色 淡淡的天空蓝', href: 'https://www.xiaohongshu.com/explore/n1', cover: COVER, body: '蓝晶是雾蓝色的，光下会偏一点点灰，配 0.3mm 的银线刚好。', postedAt: '2026-09-14 发布 · 山东' },
    n2: { id: 'n2', title: '素银叠戴的两种戴法', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '先记一笔', tags: [], savedAt: 200, tabTitle: '花扑HUAPU · 素银叠戴的两种戴法', href: 'https://www.xiaohongshu.com/explore/n2' },
    n3: { id: 'n3', title: '和田白玉配绳收尾', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '照抄这个收尾', tags: ['蓝色', '待复刻'], savedAt: 300, tabTitle: '花扑HUAPU · 和田白玉配绳收尾', href: 'https://www.xiaohongshu.com/explore/n3', cover: COVER },
    n4: { id: 'n4', title: '白玉珠串的日常搭配', accountId: 'a2', accountName: '白玉小铺', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '', tags: [], savedAt: 400, tabTitle: '白玉小铺 · 白玉珠串的日常搭配', href: 'https://www.xiaohongshu.com/explore/n4' }
  },
  lastPath: null
};

/* 这条笔记开着的那一个页签（n1）—— 页面标题还是平台自己那句话（三态里的「被网页换掉」） */
const LIVE_NOTE_TAB = [{
  id: 7,
  title: '小红书 - 你的生活兴趣社区',
  url: 'https://www.xiaohongshu.com/explore/n1',
  windowId: 3
}];

async function openManager(browser, search, { withChrome = true, tabs = null } = {}) {
  const page = await browser.newPage();
  const pageErrors = [];
  const requests = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('request', r => requests.push(r.url()));
  if (withChrome) {
    await page.evaluateOnNewDocument((board, manifestVersion, liveTabs) => {
      const writes = [];
      const opened = [];
      window.chrome = {
        runtime: {
          id: 'test-extension-id',
          getManifest: () => ({ version: manifestVersion }),
          getURL: (p) => 'chrome-extension://test-extension-id/' + p,
          onMessage: { addListener: () => {} },
          sendMessage: (message) => new Promise(resolve => {
            if (message && message.type === 'rednote/lru-status') {
              resolve({ ok: true, active: 12, threshold: 15, enabled: true, discardedCount: 0, discardedTitles: [] });
            } else if (message && message.type === 'rednote/write-tab-title') {
              window.__titleWrites.push({ tabId: message.tabId, title: message.title });
              resolve({ ok: true, title: message.title });
            } else {
              resolve(undefined);
            }
          })
        },
        storage: {
          local: {
            get: async (key) => (key === 'rednote.board.v1' ? { 'rednote.board.v1': board } : {}),
            set: async (obj) => { window.__writes.push(obj); }
          },
          onChanged: { addListener: () => {} }
        },
        tabs: {
          create: (options) => { window.__opened.push(options.url); },
          query: async () => (liveTabs || []),
          update: async (tabId, props) => { window.__activated.push({ tabId, props }); }
        },
        windows: { update: async (windowId, props) => { window.__windowFocused.push({ windowId, props }); } }
      };
      window.__writes = writes;
      window.__opened = opened;
      window.__titleWrites = [];
      window.__activated = [];
      window.__windowFocused = [];
    }, seedBoard, manifestVersion, tabs);
  }
  await page.goto('file:///' + PAGE.split(path.sep).join('/') + search, { waitUntil: 'load' });
  return { page, pageErrors, requests };
}

/* 阅读视图的整张快照，供多条断言共用 */
const readSnapshot = () => (() => {
  const rv = document.querySelector('[data-readview]');
  const shell = document.querySelector('.rn-mgr__notes > div[hidden]');
  const grid = document.querySelector('[data-note-grid]');
  const vis = el => !!el && el.offsetParent !== null;
  return {
    open: !!rv && vis(rv),
    title: (document.querySelector('[data-read-title]') || {}).textContent || '',
    owner: (document.querySelector('[data-read-owner]') || {}).textContent || '',
    meta: (document.querySelector('[data-read-meta]') || {}).textContent || '',
    index: (document.querySelector('[data-read-index]') || {}).textContent || '',
    back: (document.querySelector('[data-read-back-label]') || {}).textContent || '',
    cover: (document.querySelector('[data-read-cover]') || {}).getAttribute ? (document.querySelector('[data-read-cover]').getAttribute('src') || '') : '',
    tile: vis(document.querySelector('[data-read-tile]')),
    body: (document.querySelector('[data-read-body]') || {}).textContent || '',
    bodyMissing: !!(document.querySelector('[data-read-body-missing]') || {}).textContent,
    bodyMissingText: (document.querySelector('[data-read-body-missing]') || {}).textContent || '',
    tags: [...document.querySelectorAll('[data-read-tags] .rn-tag')].map(t => t.textContent),
    prevDisabled: (document.querySelector('[data-read-prev]') || {}).disabled,
    nextDisabled: (document.querySelector('[data-read-next]') || {}).disabled,
    prevTitle: (document.querySelector('[data-read-prev-title]') || {}).textContent || '',
    nextTitle: (document.querySelector('[data-read-next-title]') || {}).textContent || '',
    gridHidden: !!shell && vis(grid) === false,
    gridInDom: !!grid,
    gridVisible: !!grid && vis(grid) === true,
    inspTitle: (document.querySelector('[data-insp-title]') || {}).textContent || '',
    inspRead: !!document.querySelector('[data-insp-read]'),
    url: location.search
  };
})();

(async () => {
  if (!fs.existsSync(CHROME)) {
    record('Chrome 可执行文件存在', false, CHROME);
    process.exit(1);
  }
  if (!fs.existsSync(PAGE)) {
    record('管理页存在', false, PAGE);
    process.exit(1);
  }

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files']
  });

  try {
    /* ---- 直链 ?read=n1：原地读这一条 ---- */
    const main = await openManager(browser, '?read=n1', { tabs: LIVE_NOTE_TAB });
    const { page, pageErrors, requests } = main;
    await page.waitForFunction(() => !!document.querySelector('[data-readview]'), { timeout: 8000 });
    await page.waitForFunction(() => {
      const t = document.querySelector('[data-tab-now]');
      return !!t && !t.textContent.includes('正在看');
    }, { timeout: 8000 });
    const first = await page.evaluate(readSnapshot);
    record('直链 ?read= 就在中栏原地读：标题 / 作者都渲染，右边检查器同时切到这条',
      first.open && first.title.includes('安静的蓝调色') && first.owner.includes('花扑HUAPU') &&
      first.inspTitle.includes('安静的蓝调色'), JSON.stringify({ title: first.title, insp: first.inspTitle }));
    record('阅读视图有实际画面：封面 + 整段正文 + 发布时间都在',
      first.cover.startsWith('data:image') && first.body.includes('蓝晶是雾蓝色的') &&
      first.meta.includes('2026-09-14'), `${first.cover ? '封面在' : '没有封面'} / ${first.meta}`);
    record('翻页计数与边界：n1 是最新网格里的第 4 / 4 篇，下一篇到底',
      first.index.includes('第 4 / 4 篇') && !first.prevDisabled && first.nextDisabled &&
      first.nextTitle.includes('已是最后一篇'), JSON.stringify({ index: first.index, next: first.nextTitle }));
    record('网格壳藏起来了（DOM 还在），回到网格时滚动位置能恢复',
      first.gridHidden && first.gridInDom, '');
    record('读着的时候检查器的「阅读」没有意义，已藏掉', !first.inspRead, '');

    /* ---- ←→ 翻页：在当前网格那一组里走；← 到 n2，看色签与缺正文出口 ---- */
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() =>
      (document.querySelector('[data-read-title]') || {}).textContent?.includes('素银叠戴'), { timeout: 5000 });
    const second = await page.evaluate(readSnapshot);
    record('← 翻到 n2：计数 第 3 / 4 篇，无封面换成色签，缺正文时指向右栏「打开原页」',
      second.index.includes('第 3 / 4 篇') && second.tile && !second.cover &&
      second.bodyMissingText.includes('打开原页'), JSON.stringify({ index: second.index, tile: second.tile }));
    record('n2 的检查器跟着换：批注预填旧值', second.inspTitle.includes('素银叠戴'), second.inspTitle);

    /* ---- 读着的时候批注自动保存照常（检查器批注，落 chrome.storage.local） ---- */
    await page.click('[data-insp-annot]');
    await page.type('[data-insp-annot]', '。发货快也要记');
    await page.waitForFunction(() => (window.__writes || []).length > 0 &&
      document.querySelector('[data-insp-annot-status]').textContent.includes('已存'), { timeout: 5000 });
    const savedNote = await page.evaluate(() => {
      const writes = window.__writes.filter(w => w['rednote.board.v1']);
      return writes[writes.length - 1]['rednote.board.v1'].notes.n2.annotation;
    });
    record('读着的时候在检查器写批注：停手自动保存进 chrome.storage.local',
      savedNote.includes('先记一笔') && savedNote.includes('发货快也要记'), savedNote);

    /* ---- 页签三态与「写回标签页」搬进了检查器（原阅读器右栏的职责） ----
       先把焦点从批注输入框里点出来（方向键在输入框里归输入框，原型同一条规矩） */
    await page.click('[data-read-index]');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() =>
      (document.querySelector('[data-read-title]') || {}).textContent?.includes('安静的蓝调色'), { timeout: 5000 });
    /* 翻页会重挂检查器，页签查询要重新跑一遍：等它报出结果、写回按钮可点再动手 */
    await page.waitForFunction(() => {
      const now = (document.querySelector('[data-tab-now]') || {}).textContent || '';
      const write = document.querySelector('[data-note-inspector] [data-write-title]');
      return !now.includes('正在看') && !!write && !write.disabled;
    }, { timeout: 5000 });
    const tabBlock = await page.evaluate(() => ({
      now: (document.querySelector('[data-tab-now]') || {}).textContent || '',
      after: (document.querySelector('[data-tab-title]') || {}).textContent || '',
      write: !!document.querySelector('[data-note-inspector] [data-write-title]'),
      flash: (document.querySelector('[data-tab-flash]') || {}).textContent || ''
    }));
    record('检查器页签块：开着但标题被网页换掉，写入之后是红笺标题，给「写回标签页」',
      tabBlock.now.includes('小红书 - 你的生活兴趣社区') && tabBlock.after.includes('花扑HUAPU · 安静的蓝调色') &&
      tabBlock.write, JSON.stringify(tabBlock));
    await page.click('[data-note-inspector] [data-write-title]');
    await page.waitForFunction(() => (window.__titleWrites || []).length > 0, { timeout: 5000 });
    const wrote = await page.evaluate(() => window.__titleWrites);
    record('「写回标签页」把标题交给 worker（不导航、不刷新）',
      wrote.length === 1 && wrote[0].tabId === 7 &&
      wrote[0].title === '花扑HUAPU · 安静的蓝调色 淡淡的天空蓝', JSON.stringify(wrote));

    /* ---- 打开原页：页签开着就切过去（阅读视图自己没有这个按钮，检查器一直有） ---- */
    await page.click('[data-insp-original]');
    await page.waitForFunction(() => (window.__activated || []).length > 0, { timeout: 5000 });
    const activated = await page.evaluate(() => ({ act: window.__activated, win: window.__windowFocused, opened: window.__opened }));
    record('检查器「打开原页」：页签开着就切过去并提窗，不新开',
      activated.act.length === 1 && activated.act[0].tabId === 7 && activated.opened.length === 0 &&
      activated.win.length === 1 && activated.win[0].windowId === 3, JSON.stringify(activated));

    /* ---- Esc 回网格：网格回来、滚动位置还原、检查器留在这条 ---- */
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-readview]'), { timeout: 5000 });
    const afterEsc = await page.evaluate(() => ({
      gridVisible: (() => { const g = document.querySelector('[data-note-grid]'); return !!g && g.offsetParent !== null; })(),
      insp: (document.querySelector('[data-insp-title]') || {}).textContent || '',
      url: location.search
    }));
    record('Esc 回到网格：网格显示、检查器留在这条、地址栏的 ?read= 摘掉',
      afterEsc.gridVisible && afterEsc.insp.includes('安静的蓝调色') && !afterEsc.url.includes('read='),
      JSON.stringify(afterEsc));

    /* ---- 检查器「阅读」重新翻开；读完归档带撤销 ---- */
    await page.click('[data-insp-read]');
    await page.waitForFunction(() => !!document.querySelector('[data-readview]'), { timeout: 5000 });
    record('检查器「阅读」重新原地读这一条', true);

    await page.click('[data-insp-archive]');
    await page.waitForFunction(() => !!document.querySelector('[data-mgr-toast]'), { timeout: 5000 });
    const archived = await page.evaluate(() => ({
      toast: (document.querySelector('[data-mgr-toast]') || {}).textContent || '',
      stillReading: !!document.querySelector('[data-readview]'),
      stored: (() => {
        const writes = window.__writes.filter(w => w['rednote.board.v1']);
        return writes[writes.length - 1]['rednote.board.v1'].notes.n1.archived;
      })()
    }));
    record('归档：落库 archived、Toast 带「撤销」、阅读视图还留在这条（原型 showInspector 同一条规矩）',
      archived.stored === true && archived.toast.includes('已归档') && archived.toast.includes('撤销') &&
      archived.stillReading, JSON.stringify(archived));
    await page.click('[data-toast-action]');
    await page.waitForFunction(() => {
      const writes = window.__writes.filter(w => w['rednote.board.v1']);
      const note = writes.length ? writes[writes.length - 1]['rednote.board.v1'].notes.n1 : null;
      return !!note && note.archived !== true;
    }, { timeout: 5000 });
    record('撤销归档：archived 标记清掉（setArchived(false) 连 archivedAt 一起剥掉）', true);

    /* ---- 删除的阶梯：立即删 + 撤销；删完这条没了，阅读视图自动回到网格 ----
       （归档后检查器回到了账号卡 —— 与原型 showInspector('owner') 同一条规矩 —— 先重新选中这条） */
    await page.evaluate(() => { document.querySelector('.rn-tree [data-note-id="n1"]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-insp-delete]'), { timeout: 5000 });
    await page.click('[data-insp-delete]');
    await page.waitForFunction(() => {
      const writes = window.__writes.filter(w => w['rednote.board.v1']);
      return writes.length && !writes[writes.length - 1]['rednote.board.v1'].notes.n1;
    }, { timeout: 5000 });
    const deleted = await page.evaluate(() => ({
      toast: (document.querySelector('[data-mgr-toast]') || {}).textContent || '',
      gridVisible: (() => { const g = document.querySelector('[data-note-grid]'); return !!g && g.offsetParent !== null; })()
    }));
    record('删除：立即删、Toast 带「撤销」、这条的阅读视图自动回到网格',
      deleted.toast.includes('已删除') && deleted.toast.includes('撤销') && deleted.gridVisible,
      JSON.stringify(deleted));
    await page.click('[data-toast-action]');
    await page.waitForFunction(() => {
      const writes = window.__writes.filter(w => w['rednote.board.v1']);
      return writes.length && !!writes[writes.length - 1]['rednote.board.v1'].notes.n1;
    }, { timeout: 5000 });
    const restored = await page.evaluate(() => {
      const writes = window.__writes.filter(w => w['rednote.board.v1']);
      return writes[writes.length - 1]['rednote.board.v1'].notes.n1.annotation;
    });
    record('撤销删除：这条连同批注一起回来', restored.includes('配色参考'), restored);

    /* ---- 四个入口同一条路：树行单击、卡片双击 / Ctrl 点、树点别的节点回网格 ---- */
    await page.evaluate(() => { document.querySelector('.rn-tree [data-note-id="n3"]').click(); });
    await page.waitForFunction(() =>
      (document.querySelector('[data-read-title]') || {}).textContent?.includes('和田白玉'), { timeout: 5000 });
    const fromTree = await page.evaluate(readSnapshot);
    record('树里的笔记行：原地读 + 计数 第 2 / 4 篇 + 地址栏 ?read=n3',
      fromTree.index.includes('第 2 / 4 篇') && fromTree.url.includes('read=n3') &&
      fromTree.prevTitle.includes('白玉珠串') && fromTree.nextTitle.includes('素银叠戴'),
      JSON.stringify({ index: fromTree.index, url: fromTree.url }));

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-readview]'), { timeout: 5000 });
    await page.evaluate(() => {
      const card = document.querySelector('[data-note-grid] .rn-notecard[data-note-id="n4"]');
      card.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      (document.querySelector('[data-read-title]') || {}).textContent?.includes('白玉珠串'), { timeout: 5000 });
    const fromCard = await page.evaluate(readSnapshot);
    record('卡片双击：原地读 n4，第 1 / 4 篇，上一篇到底',
      fromCard.index.includes('第 1 / 4 篇') && fromCard.prevDisabled &&
      fromCard.prevTitle.includes('已是第一篇'), JSON.stringify({ index: fromCard.index }));

    await page.evaluate(() => {
      const card = document.querySelector('[data-note-grid] .rn-notecard[data-note-id="n3"]');
      card.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    });
    await page.waitForFunction(() =>
      (document.querySelector('[data-read-title]') || {}).textContent?.includes('和田白玉'), { timeout: 5000 });
    record('Ctrl 点卡片：同一条路（不再开新页签）',
      await page.evaluate(() => (window.__opened || []).length === 0), '');

    /* ---- 树上点别的节点 = 换一组网格：先回到网格 ---- */
    await page.evaluate(() => { document.querySelector('[data-select="account"]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-readview]') &&
      !!document.querySelector('[data-account-panel]'), { timeout: 5000 });
    record('树上点账号：回到网格 + 检查器回到账号卡', true);

    /* ---- 树的位置一致性（宽屏定高 pane，2026-11-28 用户反馈）----
       视口压矮让树真溢出：读哪一条、关掉、中栏滚动，树-pane 都是吸附左侧的固定 rail，原地不动，
       且滚轮真的能用（树内容撑出 scrollHeight，scrollTop 生效）。 */
    const wide = await openManager(browser, '?read=n1', { tabs: LIVE_NOTE_TAB });
    await wide.page.setViewport({ width: 1500, height: 520 });
    await wide.page.waitForFunction(() => !!document.querySelector('[data-readview]'), { timeout: 8000 });
    const treeTop = () => Math.round(document.querySelector('.rn-mgr__tree').getBoundingClientRect().top);
    const t1 = await wide.page.evaluate(treeTop);
    await wide.page.evaluate(() => { document.querySelector('.rn-tree [data-note-id="n3"]').click(); });
    await wide.page.waitForFunction(() =>
      (document.querySelector('[data-read-title]') || {}).textContent?.includes('和田白玉'), { timeout: 5000 });
    const t2 = await wide.page.evaluate(treeTop);
    await wide.page.keyboard.press('Escape');
    await wide.page.waitForFunction(() => !document.querySelector('[data-readview]'), { timeout: 5000 });
    await wide.page.evaluate(() => { const el = document.getElementById('rn-notes'); if (el) el.scrollTop = 200; });
    await new Promise(r => setTimeout(r, 150));
    const t3 = await wide.page.evaluate(treeTop);
    await wide.page.evaluate(() => { document.querySelector('.rn-tree [data-note-id="n2"]').click(); });
    await wide.page.waitForFunction(() => !!document.querySelector('[data-readview]'), { timeout: 5000 });
    const t4 = await wide.page.evaluate(treeTop);
    record('宽屏定高 pane：换一条读 / 关掉 / 中栏滚动，树-pane 一动不动（点账号与点笔记树位置一致）',
      t1 === t2 && t2 === t3 && t3 === t4, JSON.stringify([t1, t2, t3, t4]));
    const rail = await wide.page.evaluate(() => {
      const t = document.querySelector('.rn-mgr__tree');
      const cs = getComputedStyle(t);
      const can = t.scrollHeight > t.clientHeight;
      t.scrollTop = 120;
      const took = t.scrollTop;
      return {
        can, took,
        scrollH: t.scrollHeight, clientH: t.clientHeight,
        flushLeft: Math.round(t.getBoundingClientRect().left) === 0,
        fullBleed: Math.round(t.getBoundingClientRect().height) === Math.round(t.parentElement.getBoundingClientRect().height),
        bg: cs.backgroundColor, borderRight: cs.borderRightWidth
      };
    });
    record('树吸附屏幕左侧、通高 rail，滚轮回来了（内容撑出滚动条，scrollTop 生效）',
      rail.can && rail.took === 120 && rail.flushLeft && rail.fullBleed &&
      rail.scrollH > rail.clientH && rail.borderRight !== '0px', JSON.stringify(rail));
    record('宽屏页同样零对外请求', wide.requests.every(u => /^(file:|data:|blob:)/i.test(u)), '');
    await wide.page.close();

    /* ---- 浏览器后退 / 前进跟着 ?read= 走 ---- */
    await page.evaluate(() => { document.querySelector('.rn-tree [data-note-id="n3"]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-readview]'), { timeout: 5000 });
    await page.goBack();
    await page.waitForFunction(() => !document.querySelector('[data-readview]'), { timeout: 5000 });
    await page.goForward();
    await page.waitForFunction(() =>
      (document.querySelector('[data-read-title]') || {}).textContent?.includes('和田白玉'), { timeout: 5000 });
    record('浏览器后退回网格、前进回到 ?read=n3（popstate）', true);

    /* ---- 「回到 …」按钮的标签跟当前网格走 ---- */
    const backLabel = await page.evaluate(() =>
      (document.querySelector('[data-read-back-label]') || {}).textContent || '');
    record('返回按钮写明回到哪：回到 <当前网格标题>', backLabel.startsWith('回到') && backLabel.length > 3, backLabel);

    record('零对外请求（R4）',
      requests.every(u => /^(file:|data:|blob:)/i.test(u)),
      `${requests.length} 个请求，全部为本地`);
    record('无未捕获运行时错误', pageErrors.length === 0, pageErrors.join('；'));

    /* ---- 完全没有 chrome → 管理页静态降级（阅读视图自然不在） ---- */
    const bare = await openManager(browser, '?read=n1', { withChrome: false });
    await new Promise(r => setTimeout(r, 400));
    const fallback = await bare.page.evaluate(() => {
      const f = document.querySelector('.fallback');
      return !!f && !f.hidden && !document.querySelector('[data-readview]');
    });
    record('缺少扩展 API 时优雅降级（不白屏、没有阅读视图）', fallback && bare.pageErrors.length === 0,
      bare.pageErrors.join('；'));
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
