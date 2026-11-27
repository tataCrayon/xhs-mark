/* 红笺 · 阅读器行为门禁（M5 阅读工作台）
 *
 * 本地 file:// 打开 reader/reader.html，注入最小 chrome stub：
 *   - ?note=<id>：标题 / 封面 / 正文 / 作者行 / 批注 / signature 都渲染出来；
 *   - ?account=<id>：账号主页（头像 / 主页资料 / 这个号的笔记封面网格）；
 *   - ←→ 在收藏序列里真翻页，头尾有边界；
 *   - 批注保存真的写进 chrome.storage.local；
 *   - 「打开原页」由用户点击触发（扩展自身零接口请求）；
 *   - 2026-11-23 口径（用户拍板「按原型全恢复」）：封面与正文存本机、在阅读器里显示，
 *     页面如实说明它们从哪来；旧数据没有正文时给出「去原页深读」的出口；
 *   - 扩展 API 缺席时优雅降级。
 */
'use strict';

const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const manifestVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json', ), 'utf8')).version;
const PAGE = path.join(ROOT, 'extension', 'reader', 'reader.html');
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

/* 一张 3×4 的本地 PNG 当封面 / 头像：file:// 下不发任何 http(s) 请求，门禁仍能断言 <img> 被渲染
 * （1×1 GIF 在本机 Chrome 的 <img> 里解不出来，用真 PNG 才稳） */
const COVER_FILE = path.join(ROOT, 'extension', 'icons', 'icon32.png');
const COVER = 'data:image/png;base64,' + fs.readFileSync(COVER_FILE).toString('base64');

const seedBoard = {
  version: 1,
  domains: [{
    id: 'd1', name: '串珠领域', createdAt: 1, directions: [{
      id: 'r1', name: '做手链的', createdAt: 1, accounts: [
        { id: 'a1', name: '花扑HUAPU', avatar: COVER, noteIds: ['n1', 'n2'], createdAt: 1,
          profile: { redId: 'huapu0826', ipLocation: '山东', bio: '独立设计生产，主打天然石。',
            href: 'https://www.xiaohongshu.com/user/profile/a1',
            /* 主页那一行的平台数字（2026-11-23 用户要求展示）：原样字符串 */
            stats: { follows: '15', fans: '251', likes: '1万' } } }
      ]
    }]
  }],
  notes: {
    n1: { id: 'n1', title: '安静的蓝调色 淡淡的天空蓝', accountId: 'a1', accountName: '花扑HUAPU', avatar: COVER, domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '', tags: ['蓝色'], savedAt: 100, tabTitle: '花扑HUAPU · 安静的蓝调色 淡淡的天空蓝', href: 'https://www.xiaohongshu.com/explore/n1', cover: COVER, body: '蓝晶是雾蓝色的，光下会偏一点点灰，配 0.3mm 的银线刚好。', postedAt: '2026-09-14 发布 · 山东' },
    n2: { id: 'n2', title: '素银叠戴的两种戴法', accountId: 'a1', accountName: '花扑HUAPU', avatar: COVER, domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '先记一笔', tags: [], savedAt: 200, tabTitle: '花扑HUAPU · 素银叠戴的两种戴法', href: 'https://www.xiaohongshu.com/explore/n2', cover: COVER, body: '细的那条戴靠近手腕的位置，粗的往上挪两厘米。' }
  },
  lastPath: null
};

async function openReader(browser, noteParam, { withChrome = true, tabs = null } = {}) {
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
          onMessage: { addListener: () => {} },
          sendMessage: (message) => {
            /* 「写回标签页」走 worker 的 scripting，这里记下请求并回成功 */
            if (message && message.type === 'rednote/write-tab-title') {
              window.__titleWrites.push({ tabId: message.tabId, title: message.title });
              return Promise.resolve({ ok: true, title: message.title });
            }
            return Promise.resolve(undefined);
          }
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
          /* 原型右栏「这条笔记所在的标签页」：查的是 Chrome 手上的页签元数据 */
          query: async () => (liveTabs || []),
          update: async (tabId, props) => { window.__activated.push({ tabId, props }); },
          /* 顶栏「返回」：阅读器是另开的一页，关掉它就是回管理页；桩里记下关的是哪一页 */
          getCurrent: async () => ({ id: 101 }),
          remove: async (tabId) => { window.__closed.push(tabId); }
        },
        windows: { update: async (windowId, props) => { window.__windowFocused.push({ windowId, props }); } }
      };
      window.__writes = writes;
      window.__opened = opened;
      window.__titleWrites = [];
      window.__activated = [];
      window.__windowFocused = [];
      window.__closed = [];
    }, seedBoard, manifestVersion, tabs);
  }
  const suffix = noteParam ? `?note=${noteParam}` : '';
  await page.goto('file:///' + PAGE.split(path.sep).join('/') + suffix, { waitUntil: 'load' });
  return { page, pageErrors, requests };
}

/* 这条笔记开着的那一个页签（n1）—— 页面标题还是平台自己那句话 */
const LIVE_NOTE_TAB = [{
  id: 7,
  title: '小红书 - 你的生活兴趣社区',
  url: 'https://www.xiaohongshu.com/explore/n1',
  windowId: 3
}];

(async () => {
  if (!fs.existsSync(CHROME)) {
    record('Chrome 可执行文件存在', false, CHROME);
    process.exit(1);
  }
  if (!fs.existsSync(PAGE)) {
    record('阅读器页面存在', false, PAGE);
    process.exit(1);
  }

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files']
  });

  try {
    const { page, pageErrors, requests } = await openReader(browser, 'n1', { tabs: LIVE_NOTE_TAB });
    await page.waitForFunction(() => document.querySelector('[data-reader-title]'), { timeout: 5000 });

    const first = await page.evaluate(() => ({
      title: document.querySelector('[data-reader-title]').textContent,
      crumb: document.querySelector('[data-reader-crumb]').textContent,
      crumbInTopbar: !!document.querySelector('.rn-topbar [data-reader-crumb]'),
      crumbHere: (document.querySelector('.rn-crumb__here') || {}).textContent || '',
      account: document.querySelector('[data-reader-account]').textContent,
      tabStatus: (document.querySelector('[data-tab-status]') || {}).textContent || '',
      index: document.querySelector('[data-reader-index]').textContent,
      prevDisabled: document.querySelector('[data-reader-prev]').disabled,
      nextDisabled: document.querySelector('[data-reader-next]').disabled,
      annotation: document.querySelector('[data-reader-annotation]').value,
      cover: document.querySelector('[data-note-cover]')?.getAttribute('src') || '',
      coverBlank: !!document.querySelector('[data-note-cover-blank]'),
      body: document.querySelector('[data-reader-body]')?.textContent || '',
      posted: document.querySelector('.rn-reader__meta-inline')?.textContent || '',
      back: (document.querySelector('[data-reader-back]') || {}).textContent || '',
      backFirst: document.querySelector('.rn-topbar > *')?.hasAttribute('data-reader-back') || false
    }));
    record('直链打开指定笔记：标题 / 归类 / 账号都渲染',
      first.title.includes('安静的蓝调色') && first.crumb.includes('串珠领域') &&
      first.account.includes('花扑HUAPU'), first.title);
    record('面包屑在顶栏（原型位置）：领域 / 方向 / 账号 / 这一篇，末段是当前页',
      first.crumbInTopbar && first.crumb.trim().endsWith(first.crumbHere.trim()) &&
      first.crumbHere.includes('安静的蓝调色'),
      first.crumb.replace(/\s+/g, ' ').trim());
    record('阅读器有实际画面：封面图 + 正文 + 发布时间都渲染出来',
      first.cover && first.cover.startsWith('data:image') && !first.coverBlank &&
      first.body.includes('蓝晶是雾蓝色的') && first.posted.includes('2026-09-14'),
      `${first.cover ? '封面在' : '没有封面'} / 正文 ${first.body.length} 字 / ${first.posted}`);
    record('翻页计数正确（第 2 / 2 篇）', first.index.includes('第 2 / 2 篇'), first.index.trim());
    record('边界：最旧的一条没有「下一篇」，按钮写明「已是最后一篇」', first.nextDisabled && !first.prevDisabled &&
      await page.evaluate(() => document.querySelector('[data-reader-next]').textContent.includes('已是最后一篇')));
    record('顶栏最左边是原型那个「返回」（关掉阅读器页签回管理页）',
      first.backFirst && first.back.includes('返回'), first.back.trim());

    /* v0.7 阅读器重做（DESIGN-SYSTEM §2 / §7）：一屏一个实心按钮、一个返回、没有换位置下拉、没有第二个去管理页 */
    const chrome = await page.evaluate(() => {
      const solid = [...document.querySelectorAll('button.rn-btn')].filter(b =>
        !/rn-btn--(quiet|text|danger|danger-text)/.test(b.className) && b.offsetParent !== null);
      return {
        solid: solid.map(b => b.textContent.trim()),
        selects: document.querySelectorAll('[data-reader-root] select').length,
        managerButtons: [...document.querySelectorAll('button')].filter(b => /^(管理页|去管理页)$/.test(b.textContent.trim())).length,
        saveButton: !!document.querySelector('[data-reader-save]'),
        path: (document.querySelector('[data-reader-path]') || {}).textContent || ''
      };
    });
    record('一屏只有一个实心按钮「打开原页」，没有「存批注」',
      chrome.solid.length === 1 && chrome.solid[0] === '打开原页' && !chrome.saveButton, JSON.stringify(chrome.solid));
    record('没有「换到别的位置」下拉、没有第二个「去管理页」；归属只读',
      chrome.selects === 0 && chrome.managerButtons === 0 && chrome.path === '串珠领域 / 做手链的 / 花扑HUAPU', JSON.stringify(chrome));

    /* 标签页一行状态：开着但标题被网页换掉了 → 才给「改回红笺标题」。这一段在翻页前做（桩里只开了 n1） */
    await page.waitForFunction(() => {
      const t = document.querySelector('[data-tab-state]');
      return !!t && t.getAttribute('data-tab-state') !== 'checking';
    }, { timeout: 5000 });
    const tabBlock = await page.evaluate(() => ({
      state: document.querySelector('[data-tab-state]').getAttribute('data-tab-state'),
      status: document.querySelector('[data-tab-status]').textContent,
      now: (document.querySelector('[data-tab-now]') || {}).textContent || '',
      write: !!document.querySelector('[data-write-title]')
    }));
    record('标签页一行状态：开着、标题被网页换掉了，显示现在的标题并给「改回红笺标题」',
      tabBlock.state === 'drifted' && tabBlock.status.includes('被网页换掉') &&
      tabBlock.now.includes('小红书 - 你的生活兴趣社区') && tabBlock.write, JSON.stringify(tabBlock));

    /* 改回红笺标题：走 worker 的 scripting，只改标题 */
    await page.click('[data-write-title]');
    await page.waitForFunction(() => (window.__titleWrites || []).length > 0, { timeout: 5000 });
    const wrote = await page.evaluate(() => ({
      writes: window.__titleWrites,
      toast: (document.querySelector('[data-reader-toast]') || {}).textContent || ''
    }));
    record('「改回红笺标题」把标题交给 worker 写进那个页签（不导航、不刷新）',
      wrote.writes.length === 1 && wrote.writes[0].tabId === 7 &&
      wrote.writes[0].title === '花扑HUAPU · 安静的蓝调色 淡淡的天空蓝' && wrote.toast.includes('改回'),
      wrote.toast.trim());

    /* 打开原页：页签开着 → 切过去（不新开） */
    await page.click('[data-reader-open-original]');
    await page.waitForFunction(() => (window.__activated || []).length > 0, { timeout: 5000 });
    const focused = await page.evaluate(() => ({ activated: window.__activated, windows: window.__windowFocused, opened: window.__opened }));
    record('「打开原页」：页签开着就切过去并提窗，不新开页签',
      focused.activated.length === 1 && focused.activated[0].tabId === 7 &&
      focused.activated[0].props.active === true && focused.opened.length === 0 &&
      focused.windows.length === 1 && focused.windows[0].windowId === 3,
      JSON.stringify(focused));

    /* ←→ 真的换一篇 */
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() =>
      document.querySelector('[data-reader-title]') &&
      document.querySelector('[data-reader-title]').textContent.includes('素银叠戴'), { timeout: 5000 });
    const second = await page.evaluate(() => ({
      index: document.querySelector('[data-reader-index]').textContent,
      annotation: document.querySelector('[data-reader-annotation]').value
    }));
    record('← 翻到更新的那篇，批注预填旧值',
      second.index.includes('第 1 / 2 篇') && second.annotation === '先记一笔',
      `${second.index.trim()} / 批注「${second.annotation}」`);

    /* 批注自动保存（停手 600ms）→ 写进 chrome.storage.local，状态行说「已存」 */
    await page.click('[data-reader-annotation]');
    await page.type('[data-reader-annotation]', '。发货快也要记');
    await page.waitForFunction(() => (window.__writes || []).length > 0 &&
      document.querySelector('[data-reader-flash]').textContent.includes('已存'), { timeout: 5000 });
    const saved = await page.evaluate(() => {
      const board = window.__writes[window.__writes.length - 1]['rednote.board.v1'];
      return board.notes.n2.annotation;
    });
    record('批注自动保存真的落进 chrome.storage.local（没有保存按钮）',
      saved.includes('先记一笔') && saved.includes('发货快也要记'), saved);

    /* 打开原页：用户点击触发，扩展自身不发请求 */
    await page.click('[data-reader-open-original]');
    const opened = await page.evaluate(() => window.__opened);
    record('「打开原页」：页签没开就用收藏的原文地址开新标签页',
      opened.length === 1 && opened[0] === 'https://www.xiaohongshu.com/explore/n2',
      opened.join(' , '));

    /* 原型左上角那个「返回」：阅读器是另开的一页，关掉自己就是回管理页 */
    await page.click('[data-reader-back]');
    await new Promise(r => setTimeout(r, 200));
    const back = await page.evaluate(() => ({ closed: window.__closed, opened: window.__opened }));
    record('点「返回」关掉阅读器这一页（原型里那条回到管理页的路）',
      back.closed.length === 1 && back.closed[0] === 101 && back.opened.length === 1,
      JSON.stringify(back));

    /* → 翻回更旧的那篇 */
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() =>
      document.querySelector('[data-reader-title]').textContent.includes('安静的蓝调色'), { timeout: 5000 });
    record('→ 翻回更旧的那篇', true);

    /* 2026-11-23 口径：封面 / 正文存本机并在阅读器里显示；缺正文的旧数据给出口 */
    const honest = await page.evaluate(() => document.body.innerText);
    record('阅读器如实说明画面从哪来（封面取图床、正文来自收藏时页面）',
      honest.includes('只在打开这张封面时由浏览器取图'), '');
    record('正文缺失（旧数据）时给出「打开原页深读」的出口',
      await page.evaluate(() => {
        const missing = document.querySelector('[data-reader-body-missing]');
        const openBtn = document.querySelector('[data-reader-open-original]');
        return !!openBtn && (!missing || missing.textContent.includes('打开原页'));
      }), '');

    /* 账号主页：从笔记里点作者名进来，头像 / 资料 / 这个号的封面网格都在 */
    await page.click('[data-reader-account]');
    await page.waitForFunction(() => document.querySelector('[data-account-page]'), { timeout: 5000 });
    const acct = await page.evaluate(() => ({
      name: document.querySelector('[data-account-name]').textContent,
      meta: document.querySelector('[data-account-profile]') ? '' :
        (document.querySelector('.rn-accountpage__meta') || {}).textContent || '',
      path: document.querySelector('[data-account-path]').textContent,
      bio: (document.querySelector('[data-account-bio]') || {}).textContent || '',
      cards: document.querySelectorAll('[data-account-grid] [data-note-id]').length,
      avatars: document.querySelectorAll('[data-account-page] img.rn-avatar').length,
      url: location.search,
      platform: ((document.querySelector('[data-account-platform]') || {}).textContent || '')
        .replace(/\s+/g, ' ').trim()
    }));
    record('点作者名进账号主页：名字 / 路径 / 主页资料 / 这个号的笔记网格都在',
      acct.name === '花扑HUAPU' && acct.path.includes('做手链的') &&
      acct.meta.includes('huapu0826') && acct.bio.includes('天然石') &&
      acct.cards === 2 && acct.avatars >= 1 && acct.url.includes('account='),
      JSON.stringify(acct));
    record('账号主页也显示主页那一行的平台数字，并写明是快照',
      acct.platform.includes('251') && acct.platform.includes('粉丝') &&
      acct.platform.includes('1万') && acct.platform.includes('不是实时值'),
      acct.platform);

    /* 主页网格卡片 → 回到那条笔记的阅读器 */
    await page.click('[data-account-grid] [data-note-id="n2"]');
    await page.waitForFunction(() =>
      document.querySelector('[data-reader-title]') &&
      document.querySelector('[data-reader-title]').textContent.includes('素银叠戴'), { timeout: 5000 });
    record('主页网格点卡片 → 回到那条笔记的阅读器', true);

    /* 归档：可撤销，归档后自动到下一篇；撤销回到这条 */
    const writesBefore = await page.evaluate(() => window.__writes.length);
    await page.click('[data-reader-archive]');
    await page.waitForFunction(() => document.querySelector('[data-reader-title]').textContent.includes('安静的蓝调色') &&
      !!document.querySelector('[data-reader-toast]'), { timeout: 5000 });
    const archived = await page.evaluate(() => ({
      toast: document.querySelector('[data-reader-toast]').textContent,
      stored: window.__writes[window.__writes.length - 1]['rednote.board.v1'].notes.n2.archived,
      index: document.querySelector('[data-reader-index]').textContent
    }));
    record('归档这条：落库 archived、自动到下一篇、Toast 带「撤销」、翻页序列不再带它',
      archived.stored === true && archived.toast.includes('已归档') && archived.toast.includes('撤销') &&
      archived.index.includes('第 1 / 1 篇'), JSON.stringify(archived));
    await page.click('[data-toast-action]');
    await page.waitForFunction(() => document.querySelector('[data-reader-title]').textContent.includes('素银叠戴'), { timeout: 5000 });
    const unarchived = await page.evaluate(() => window.__writes[window.__writes.length - 1]['rednote.board.v1'].notes.n2.archived);
    record('撤销归档：回到这条，archived 清掉', !unarchived && (await page.evaluate(() => window.__writes.length)) > writesBefore, String(unarchived));

    /* 删除：在最末、先确认（取消默认聚焦）；删完也能撤销 */
    await page.click('[data-reader-remove]');
    const confirmBox = await page.evaluate(() => ({
      confirm: !!document.querySelector('[data-reader-remove-confirm]'),
      focused: document.activeElement ? document.activeElement.textContent.trim() : ''
    }));
    record('删除先要确认，默认聚焦「取消」', confirmBox.confirm && confirmBox.focused === '取消', JSON.stringify(confirmBox));
    await page.click('[data-reader-remove-confirm]');
    await page.waitForFunction(() => document.querySelector('[data-reader-title]').textContent.includes('安静的蓝调色'), { timeout: 5000 });
    const deleted = await page.evaluate(() => ({
      gone: !window.__writes[window.__writes.length - 1]['rednote.board.v1'].notes.n2,
      toast: (document.querySelector('[data-reader-toast]') || {}).textContent || ''
    }));
    record('确认删除：这条从存储里删掉、跳到别的一篇、Toast 带「撤销」',
      deleted.gone && deleted.toast.includes('已删除') && deleted.toast.includes('撤销'), JSON.stringify(deleted));
    await page.click('[data-toast-action]');
    await page.waitForFunction(() => document.querySelector('[data-reader-title]').textContent.includes('素银叠戴'), { timeout: 5000 });
    record('撤销删除：这条连同批注一起回来',
      await page.evaluate(() => {
        const n = window.__writes[window.__writes.length - 1]['rednote.board.v1'].notes.n2;
        return !!n && n.annotation.includes('发货快也要记');
      }), '');

    record('零对外请求（R4）',
      requests.every(u => /^(file:|data:|blob:)/i.test(u)),
      `${requests.length} 个请求，全部为本地`);
    record('无未捕获运行时错误', pageErrors.length === 0, pageErrors.join('；'));

    /* 没有指定笔记时 → 指路文案 */
    const bare1 = await openReader(browser, '');
    await new Promise(r => setTimeout(r, 400));
    const gone = await bare1.page.evaluate(() =>
      (document.querySelector('[data-reader-gone]') || {}).textContent || '');
    record('没有指定笔记时给出指路文案', gone.includes('从管理页或侧边栏'), gone.trim().slice(0, 40));

    /* 页签已经关掉时：不假装，两个按钮都禁用并如实说明 */
    const noTab = await openReader(browser, 'n1', { tabs: [] });
    await noTab.page.waitForFunction(() => {
      const t = document.querySelector('[data-tab-state]');
      return !!t && t.getAttribute('data-tab-state') !== 'checking';
    }, { timeout: 5000 });
    const closed = await noTab.page.evaluate(() => ({
      state: document.querySelector('[data-tab-state]').getAttribute('data-tab-state'),
      status: document.querySelector('[data-tab-status]').textContent,
      now: (document.querySelector('[data-tab-now]') || {}).textContent || '',
      write: !!document.querySelector('[data-write-title]')
    }));
    record('页签关掉了：一行说「页签已关」，不给改标题按钮，指向「打开原页」',
      closed.state === 'closed' && closed.status === '页签已关' && !closed.write && closed.now.includes('打开原页'),
      JSON.stringify(closed));
    record('页签关掉时没有任何激活 / 写入动作', await noTab.page.evaluate(() =>
      window.__activated.length === 0 && window.__titleWrites.length === 0), '');

    /* 完全没有 chrome → 降级 */
    const bare2 = await openReader(browser, 'n1', { withChrome: false });
    await new Promise(r => setTimeout(r, 400));
    const fallback = await bare2.page.evaluate(() => {
      const f = document.querySelector('.fallback');
      return !!f && !f.hidden && document.body.innerText.includes('需要从扩展里打开');
    });
    record('缺少扩展 API 时优雅降级', fallback && bare2.pageErrors.length === 0,
      bare2.pageErrors.join('；'));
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
