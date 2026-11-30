/* 红笺 · 管理页行为门禁（M5.8 三栏 + M3 账号卡 + M4 网格筛选 + M7 底栏）
 *
 * 与 test-sidepanel.cjs 同一思路：本地 file:// 打开管理页，注入最小 chrome stub
 * 模拟扩展上下文，像用户一样点，再读 DOM 断言「控件存在且有用」：
 *   - 三栏渲染、树的四层、账号卡本地事实、网格与筛选联动；
 *   - 账号批注真的写进 chrome.storage.local；
 *   - LRU 底栏渲染并发送 LRU_RUN；
 *   - 零 http(s) 请求（R4 运行期证据）＋ 扩展 API 缺席时优雅降级。
 */
'use strict';

const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const manifestVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json', ), 'utf8')).version;
const PAGE = path.join(ROOT, 'extension', 'manager', 'manager.html');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch (error) {
  console.error('FAIL  缺少 puppeteer-core —— 请设置 NODE_PATH 指向全局 node_modules');
  process.exit(1);
}

/* 一张真 PNG 当封面 / 头像（file:// 下不发任何 http(s) 请求，仍能断言 <img> 被渲染） */
const COVER_FILE = path.join(ROOT, 'extension', 'icons', 'icon32.png');
const COVER = 'data:image/png;base64,' + fs.readFileSync(COVER_FILE).toString('base64');

const results = [];
const record = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

/* 种子树：2 个有笔记的账号 + 1 个空账号（老数据尾巴）、4 条笔记（2 条有批注、2 条带标签） */
const seedBoard = {
  version: 1,
  domains: [{
    id: 'd1', name: '串珠领域', createdAt: 1, directions: [{
      id: 'r1', name: '做手链的', createdAt: 1, accounts: [
        { id: 'a1', name: '花扑HUAPU', avatar: COVER, noteIds: ['n1', 'n2', 'n3'], createdAt: 1, annotation: '值得长期跟',
          profile: { redId: 'huapu0826', ipLocation: '山东', bio: '独立设计生产，主打天然石与性价比。',
            href: 'https://www.xiaohongshu.com/user/profile/a1',
            /* 主页那一行的平台数字（2026-11-23 用户要求展示）：原样字符串，1万 就是 1万 */
            stats: { follows: '15', fans: '251', likes: '1万' } } },
        { id: 'a2', name: '白玉小铺', avatar: '', noteIds: ['n4'], createdAt: 1 },
        /* 老版本一键整理留下的尾巴：0 篇、没批注、没标签、没主页资料 */
        { id: 'a-empty', name: '随手记', avatar: '', noteIds: [], createdAt: 1 }
      ]
    }]
  }],
  notes: {
    n1: { id: 'n1', title: '安静的蓝调色 淡淡的天空蓝', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '配色参考', tags: ['蓝色'], savedAt: 100, tabTitle: '花扑HUAPU · 安静的蓝调色 淡淡的天空蓝', href: 'https://www.xiaohongshu.com/explore/n1', cover: COVER, body: '蓝晶是雾蓝色的，配 0.3mm 的银线刚好。', postedAt: '2026-09-14 发布 · 山东' },
    n2: { id: 'n2', title: '素银叠戴的两种戴法', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '', tags: [], savedAt: 200, tabTitle: '花扑HUAPU · 素银叠戴的两种戴法', href: 'https://www.xiaohongshu.com/explore/n2' },
    n3: { id: 'n3', title: '和田白玉配绳收尾', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '照抄这个收尾', tags: ['蓝色', '待复刻'], savedAt: 300, tabTitle: '花扑HUAPU · 和田白玉配绳收尾', href: 'https://www.xiaohongshu.com/explore/n3', cover: COVER },
    n4: { id: 'n4', title: '白玉珠串的日常搭配', accountId: 'a2', accountName: '白玉小铺', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '', tags: [], savedAt: 400, tabTitle: '白玉小铺 · 白玉珠串的日常搭配', href: 'https://www.xiaohongshu.com/explore/n4' }
  },
  lastPath: null
};

const seedInbox = {
  version: 1,
  items: [
    { id: 'n1', kind: 'note', title: '草稿里的水晶笔记', href: 'https://www.xiaohongshu.com/explore/n1', authorName: '花扑HUAPU', authorId: 'a1', avatar: '', cover: COVER, suggest: '串珠领域', sweptAt: 100 },
    { id: 'a2', kind: 'profile', title: '白玉小铺的主页', href: 'https://www.xiaohongshu.com/user/profile/a2', authorName: '白玉小铺', authorId: 'a2', avatar: '', suggest: '传统消费', sweptAt: 200 }
  ],
  dismissed: []
};

const byText = (text) => `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)})`;

/* 往受控输入 / 下拉里写值：headless 下 page.type 打中文会倒序，所以用原生 setter + input/change，
 * 和用户输入时 React 收到的事件序列一致（对话框里的输入都是受控组件）。 */
const setField = (page, selector, value) => page.evaluate((sel, val) => {
  const el = document.querySelector(sel);
  if (!el) throw new Error('找不到 ' + sel);
  const proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, selector, value);

/* 右键一行：原型里右键挂在整个行外壳上，事件从里面的按钮冒泡上去 */
const rightClick = (page, selector) => page.evaluate(sel => {
  const el = document.querySelector(sel);
  if (!el) throw new Error('找不到 ' + sel);
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 260, clientY: 340 }));
}, selector);

/* 最近一次写进 chrome.storage.local 的树 */
const lastBoard = (page) => page.evaluate(() => {
  const writes = window.__writes.filter(w => w['rednote.board.v1']);
  return writes.length ? writes[writes.length - 1]['rednote.board.v1'] : null;
});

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
    const page = await browser.newPage();
    const pageErrors = [];
    const requests = [];
    page.on('pageerror', e => pageErrors.push(e.message));
    page.on('request', r => requests.push(r.url()));

    await page.evaluateOnNewDocument((board, manifestVersion) => {
      const writes = [];
      const opened = [];
      const lruMessages = [];
      window.chrome = {
        runtime: {
          id: 'test-extension-id',
          getManifest: () => ({ version: manifestVersion }),
          getURL: (p) => 'chrome-extension://test-extension-id/' + p,
          onMessage: { addListener: () => {} },
          sendMessage: (message) => new Promise(resolve => {
            if (message && message.type === 'rednote/lru-status') {
              resolve({ ok: true, active: 12, threshold: 15, enabled: true, discardedCount: 0, discardedTitles: [] });
            } else if (message && message.type === 'rednote/lru-set') {
              window.__lruSettings = message.settings;
              window.__lruSetCalls.push(message.settings);
              resolve({
                ok: true, active: 12,
                threshold: (message.settings && message.settings.threshold) || 15,
                enabled: !!(message.settings && message.settings.enabled),
                discardedCount: 0, discardedTitles: []
              });
            } else if (message && message.type === 'rednote/write-tab-title') {
              window.__titleWrites.push({ tabId: message.tabId, title: message.title });
              resolve({ ok: true, title: message.title });
            } else if (message && message.type === 'rednote/lru-run') {
              window.__lruMessages.push('run');
              resolve({ ok: true, active: 14, threshold: 15, enabled: true, discardedCount: 1, discardedTitles: ['白玉小铺 · 白玉珠串的日常搭配'] });
            } else {
              resolve(undefined);
            }
          })
        },
        storage: {
          local: {
            get: async (key) => {
              if (key === 'rednote.board.v1') return { 'rednote.board.v1': board };
              if (key === 'rednote.inbox.v1') return { 'rednote.inbox.v1': window.__seedInbox };
              return {};
            },
            set: async (obj) => { window.__writes.push(obj); }
          },
          onChanged: { addListener: () => {} }
        },
        tabs: {
          create: (options) => { window.__opened.push(options.url); },
          /* 管理页右栏「这条笔记 / 这个账号所在的标签页」：桩里给 n1 与 a1 各开一个页签 */
          query: async () => (window.__liveTabs || []),
          update: async (tabId, props) => { window.__activated.push({ tabId, props }); }
        },
        windows: { update: async (windowId, props) => { window.__windowFocused.push({ windowId, props }); } }
      };
      window.__writes = writes;
      window.__opened = opened;
      window.__activated = [];
      window.__windowFocused = [];
      /* AI 任务包（2026-11-28）：拦下 Blob 下载，记下文件名与内容供断言 */
      window.__downloads = [];
      window.__downloadNames = [];
      const origCreate = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (blob) => {
        const url = origCreate(blob);
        try { blob.text().then(text => window.__downloads.push(text)).catch(() => {}); } catch { /* 旧内核没有 blob.text */ }
        return url;
      };
      const origClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download) window.__downloadNames.push(this.download);
        return origClick.call(this);
      };
      window.__titleWrites = [];
      window.__liveTabs = [
        { id: 11, title: '小红书 - 你的生活兴趣社区', url: 'https://www.xiaohongshu.com/explore/n1', windowId: 3 },
        { id: 12, title: '花扑HUAPU', url: 'https://www.xiaohongshu.com/user/profile/a1', windowId: 3 }
      ];
      window.__lruMessages = lruMessages;
      window.__lruSettings = null;
      window.__lruSetCalls = [];
    }, seedBoard, manifestVersion);

    // 收纳箱种子：在每次导航前注入
    await page.evaluateOnNewDocument((inbox) => {
      window.__seedInbox = inbox;
    }, seedInbox);

    await page.goto('file:///' + PAGE.split(path.sep).join('/'), { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('[data-note-grid] .rn-notecard'), { timeout: 5000 });

    const layout = await page.evaluate(() => ({
      tree: !!document.querySelector('.rn-mgr__tree'),
      accountCol: !!document.querySelector('.rn-mgr__account'),
      notesCol: !!document.querySelector('.rn-mgr__notes'),
      gridTitle: (document.querySelector('[data-grid-title]') || {}).textContent || '',
      gridCount: (document.querySelector('[data-grid-count]') || {}).textContent || '',
      cards: document.querySelectorAll('[data-note-grid] .rn-notecard').length,
      hasDomain: document.body.innerText.includes('串珠领域'),
      hasDirection: document.body.innerText.includes('做手链的'),
      hasAccount: document.body.innerText.includes('花扑HUAPU'),
      hasNote: document.body.innerText.includes('安静的蓝调色'),
      endNote: document.body.innerText.includes('树里的计数和这里始终一致')
    }));

    record('三栏布局渲染（树 | 账号 | 网格）',
      layout.tree && layout.accountCol && layout.notesCol);
    record('树渲染出领域 / 方向 / 账号 / 笔记四层',
      layout.hasDomain && layout.hasDirection && layout.hasAccount && layout.hasNote);
    record('网格默认显示全部 4 篇并有收尾说明',
      layout.gridCount.includes('4') && layout.cards === 4 && layout.endNote,
      `${layout.cards} 张卡，标题「${layout.gridTitle}」`);

    /* 三栏可调宽（2026-11-23 用户：空白的地方利用一下 / 不同块占比可调）。
     * file:// 下的默认窗口只有 800px 宽，三栏版式不成立 —— 所以先断言**降级行为**
     * （窄屏不渲染分隔条），再把视口撑到桌面宽度，断言两枚角色正确的分隔条出现。
     * 拖动本身不在这里模拟（pointer capture 在 headless 里不稳），
     * 宽度计算的纯函数另由 tests/test-columns.mjs 直接测。 */
    const narrowSplitCount = await page.evaluate(() => document.querySelectorAll('[data-split]').length);
    await page.setViewport({ width: 1600, height: 1000 });
    await page.waitForFunction(() => document.querySelectorAll('[data-split]').length === 2, { timeout: 5000 });
    const splits = await page.evaluate(() => ({
      list: [...document.querySelectorAll('[data-split]')].map(el => ({
        divider: el.getAttribute('data-split'),
        role: el.getAttribute('role'),
        orientation: el.getAttribute('aria-orientation'),
        tabIndex: el.tabIndex
      })),
      sized: document.querySelector('.rn-mgr').classList.contains('rn-mgr--sized'),
      treeVar: getComputedStyle(document.querySelector('.rn-mgr')).getPropertyValue('--rn-col-tree').trim()
    }));
    record('三栏可调宽：宽屏出现两枚可抓的分隔条，窄屏不渲染',
      narrowSplitCount === 0 && splits.sized && splits.list.length === 2 &&
      splits.list.every(s => s.role === 'separator' && s.orientation === 'vertical' && s.tabIndex === 0) &&
      splits.list.map(s => s.divider).join(',') === 'tree,account' && /\d+px/.test(splits.treeVar),
      `${narrowSplitCount} → ${JSON.stringify(splits)}`);

    /* 老数据尾巴：空账号只数出来给一个按钮，用户按了才清 */
    const emptyRow = await page.evaluate(() => {
      const btn = document.querySelector('[data-prune-empty]');
      return { present: !!btn, label: btn ? btn.textContent.trim() : '',
        treeHasEmpty: !!document.querySelector('[data-select="account"][data-name="随手记"]') };
    });
    record('树里的空账号给出一键清理入口（默认不动树）',
      emptyRow.present && emptyRow.label.includes('1') && emptyRow.treeHasEmpty,
      emptyRow.label);
    await page.evaluate(() => { document.querySelector('[data-prune-empty]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-prune-empty]'), { timeout: 5000 });
    const prunedView = await page.evaluate(() => {
      const writes = window.__writes.filter(w => w['rednote.board.v1']);
      const board = writes[writes.length - 1]['rednote.board.v1'];
      const accounts = board.domains.flatMap(d => d.directions.flatMap(r => r.accounts.map(a => a.id)));
      return {
        accounts,
        domains: board.domains.map(d => `${d.name}/${d.directions.map(r => r.name).join('+')}`),
        notes: Object.keys(board.notes).length,
        treeHasEmpty: !!document.querySelector('[data-select="account"][data-name="随手记"]'),
        notice: (document.querySelector('.rn-notice') || {}).textContent || ''
      };
    });
    record('清理只摘空账号：笔记与领域/方向骨架原样保留',
      prunedView.accounts.join(',') === 'a1,a2' &&
      prunedView.notes === 4 &&
      prunedView.domains.join(',') === '串珠领域/做手链的' &&
      !prunedView.treeHasEmpty &&
      prunedView.notice.includes('清掉 1 个空账号'),
      JSON.stringify(prunedView));

    /* 点账号 → 账号卡显示本地事实 */
    await page.evaluate(() => { document.querySelector('[data-select="account"]').click(); });
    await page.waitForFunction(() => document.querySelector('[data-account-facts]'), { timeout: 5000 });
    const facts = await page.evaluate(() => ({
      text: document.querySelector('[data-account-facts]').textContent,
      note: !!document.querySelector('[data-account-note]'),
      noteValue: document.querySelector('[data-account-note]').value,
      disclaimer: document.body.innerText.includes('本地事实')
    }));
    record('账号卡事实：收进红笺 3 篇 / 批注 2 条 / 最近收藏',
      facts.text.includes('3 篇') && facts.text.includes('2 条'),
      facts.text.replace(/\s+/g, ' ').trim());
    record('账号卡有预置账号批注且写明「本地事实」口径',
      facts.note && facts.noteValue.includes('值得长期跟') && facts.disclaimer);

    /* 主页数字（2026-11-23 用户要求）：与本地事实分开一块，并写明是快照不是实时值 */
    const stats = await page.evaluate(() => {
      const el = document.querySelector('[data-account-platform]');
      return {
        text: el ? el.textContent.replace(/\s+/g, ' ').trim() : '',
        inline: (document.querySelector('[data-account-platform-inline]') || {}).textContent || ''
      };
    });
    record('账号卡显示主页那一行的平台数字，并说明是当时记下的快照',
      stats.text.includes('251') && stats.text.includes('粉丝') && stats.text.includes('1万') &&
      stats.text.includes('不是实时值'), stats.text);
    record('树上的账号行带一眼可见的粉丝 / 关注',
      stats.inline.includes('251 粉丝') && stats.inline.includes('15 关注'), stats.inline);

    /* 账号卡动作区（2026-11-30 用户反馈「删除找不到」）：归档 / 删除账号要一眼可见，
     * 删除走「打出名字才解锁」确认框（原型 acct__foot / data-account-delete 同一条规矩） */
    const acts = await page.evaluate(() => ({
      archive: !!document.querySelector('[data-account-archive]'),
      del: !!document.querySelector('[data-account-delete]'),
      delText: (document.querySelector('[data-account-delete]') || {}).textContent || ''
    }));
    record('账号卡动作区有「归档」和「删除账号…」入口',
      acts.archive && acts.del && acts.delText.includes('删除账号'), JSON.stringify(acts));
    await page.evaluate(() => { document.querySelector('[data-account-delete]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-dlg] [data-confirm]'), { timeout: 5000 });
    const delDlg = await page.evaluate(() => ({
      title: (document.querySelector('[data-dlg-title]') || {}).textContent || '',
      copy: (document.querySelector('[data-delete-copy]') || {}).textContent || '',
      typed: !!document.querySelector('[data-dlg-input]'),
      archiveInstead: !!document.querySelector('[data-archive-instead]')
    }));
    /* 2026-11-30 按原型改：只有「整个领域」和「清空全部」要打名字；账号 / 方向 / 笔记一步删，
       旁边必须有「改成归档」这条稳当出口（原型 openDeleteConfirm 同一条规矩）。 */
    record('删除账号直接确认并给「改成归档」出口，写明连带删掉的笔记数',
      delDlg.title.includes('删除') && delDlg.copy.includes('篇笔记') && !delDlg.typed && delDlg.archiveInstead,
      JSON.stringify(delDlg));
    await page.evaluate(() => { document.querySelector('[data-dlg-close]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-dlg]'), { timeout: 5000 });

    /* 改账号批注 → 真的写进 storage.local */
    await page.type('[data-account-note]', '。发货只等一天');
    await page.click('[data-account-note-save]');
    await page.waitForFunction(() => (window.__writes || []).length > 0, { timeout: 5000 });
    const writeCheck = await page.evaluate(() => {
      const board = window.__writes[window.__writes.length - 1]['rednote.board.v1'];
      const a = board.domains[0].directions[0].accounts.find(x => x.id === 'a1');
      return a.annotation;
    });
    record('账号批注保存后落进 chrome.storage.local',
      writeCheck.includes('值得长期跟') && writeCheck.includes('发货只等一天'), writeCheck);

    /* 账号卡也有「浏览器标签页」一块：现在显示 = 主页页签的标题，写入之后 = 账号名 · 红笺 */
    await page.waitForFunction(() => {
      const now = document.querySelector('[data-account-panel] [data-tab-now]');
      return !!now && !now.textContent.includes('正在看');
    }, { timeout: 5000 });
    const acctTab = await page.evaluate(() => ({
      now: (document.querySelector('[data-account-panel] [data-tab-now]') || {}).textContent || '',
      after: (document.querySelector('[data-account-panel] [data-tab-title]') || {}).textContent || '',
      focusDisabled: (document.querySelector('[data-account-panel] [data-focus-tab]') || {}).disabled
    }));
    record('账号卡显示主页页签的现在显示 / 写入之后',
      acctTab.now.includes('花扑HUAPU') && acctTab.after === '花扑HUAPU · 红笺' && !acctTab.focusDisabled,
      `${acctTab.now} → ${acctTab.after}`);

    /* 账号卡上的聚焦 / 写回：真的去动那个页签 */
    await page.click('[data-account-panel] [data-focus-tab]');
    await page.waitForFunction(() => (window.__activated || []).length > 0, { timeout: 5000 });
    await page.click('[data-account-panel] [data-write-title]');
    await page.waitForFunction(() => (window.__titleWrites || []).length > 0, { timeout: 5000 });
    const tabActions = await page.evaluate(() => ({
      activated: window.__activated,
      windows: window.__windowFocused,
      writes: window.__titleWrites
    }));
    record('账号卡的聚焦 / 写回真的去选中页签并交标题给 worker',
      tabActions.activated.length === 1 && tabActions.activated[0].tabId === 12 &&
      tabActions.activated[0].props.active === true &&
      tabActions.windows.length === 1 && tabActions.windows[0].props.focused === true &&
      tabActions.writes.length === 1 && tabActions.writes[0].tabId === 12 &&
      tabActions.writes[0].title === '花扑HUAPU · 红笺',
      JSON.stringify(tabActions.writes));

    /* 方案 B（2026-11-27）：点笔记卡 = 把这条放进右栏检查器；⌘/Ctrl 点才在插件内开阅读器 */
    await page.evaluate("document.querySelector('[data-note-grid] .rn-notecard[data-note-id=\"n1\"]').click()");
    await page.waitForFunction(() => !!document.querySelector('[data-note-inspector]'), { timeout: 5000 });
    const inspector = await page.evaluate(() => {
      const panel = document.querySelector('[data-note-inspector]');
      const grid = document.querySelector('[data-note-grid]').getBoundingClientRect();
      const box = panel.getBoundingClientRect();
      const solid = [...panel.querySelectorAll('button.rn-btn')].filter(b =>
        !/rn-btn--(quiet|text|danger|danger-text)/.test(b.className)).map(b => b.textContent.trim());
      return {
        title: panel.querySelector('[data-insp-title]').textContent,
        rightOfGrid: box.left >= grid.right - 1,
        selected: document.querySelector('.rn-notecard.is-selected')?.getAttribute('data-note-id'),
        solid,
        accountHidden: !document.querySelector('[data-account-panel]')
      };
    });
    record('点笔记卡 → 右栏检查器换成这条笔记（在网格右边、卡片高亮、只有一个实心「打开原页」）',
      inspector.title.includes('安静的蓝调色') && inspector.rightOfGrid && inspector.selected === 'n1'
      && inspector.solid.length === 1 && inspector.solid[0] === '打开原页' && inspector.accountHidden,
      JSON.stringify(inspector));

    /* 检查器里写批注：停手自动保存进 chrome.storage.local */
    await page.click('[data-insp-annot]');
    await page.type('[data-insp-annot]', '检查器里记一笔');
    await page.waitForFunction(() => document.querySelector('[data-insp-annot-status]').textContent.includes('已存'), { timeout: 5000 });
    const afterInsp = await lastBoard(page);
    record('检查器批注自动保存进 chrome.storage.local',
      !!afterInsp && afterInsp.notes.n1.annotation.includes('检查器里记一笔'), afterInsp ? afterInsp.notes.n1.annotation : 'no write');

    /* 2026-11-28 阅读并轨：Ctrl 点笔记卡不再开新页签，就在中栏原地读这一条 */
    await page.evaluate(() => {
      const card = document.querySelector('[data-note-grid] .rn-notecard[data-note-id="n1"]');
      card.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    });
    await page.waitForFunction(() =>
      ((document.querySelector('[data-read-title]') || {}).textContent || '').includes('安静的蓝调色'), { timeout: 5000 });
    record('Ctrl 点笔记卡 → 中栏原地读这一条（地址栏 ?read=n1，不新开页签）',
      await page.evaluate(() => location.search.includes('read=n1') && (window.__opened || []).length === 0), '');

    /* 点树上的账号 → 检查器回到账号卡 */
    await page.evaluate(() => document.querySelector('[data-insp-delete]') && document.querySelector('.rn-inspnote__back').click());
    await page.waitForFunction(() => !document.querySelector('[data-note-inspector]') && !!document.querySelector('[data-account-panel]'), { timeout: 5000 });
    record('「回到账号」让检查器回到账号卡', true);

    /* 2026-11-28 阅读并轨：树里的笔记行、最近收藏、账号卡下的清单走同一条路 —— 中栏原地读 */
    await page.evaluate(() => { document.querySelector('.rn-tree [data-note-id="n2"]').click(); });
    await page.waitForFunction(() =>
      ((document.querySelector('[data-read-title]') || {}).textContent || '').includes('素银叠戴'), { timeout: 5000 });
    const fromTree = await page.evaluate(() => ({
      title: (document.querySelector('[data-read-title]') || {}).textContent || '',
      insp: (document.querySelector('[data-insp-title]') || {}).textContent || '',
      url: location.search
    }));
    await page.evaluate(() => { document.querySelector('.rn-recents [data-open-note]').click(); });
    await page.waitForFunction(() =>
      ((document.querySelector('[data-read-title]') || {}).textContent || '').length > 0, { timeout: 5000 });
    const fromRecents = await page.evaluate(() => ({
      title: (document.querySelector('[data-read-title]') || {}).textContent || '',
      url: location.search
    }));
    record('树里的笔记行 / 最近收藏都在中栏原地读，右栏检查器跟着切',
      fromTree.title.includes('素银叠戴') && fromTree.insp.includes('素银叠戴') &&
      fromTree.url.includes('read=n2') && fromRecents.title.length > 0 && fromRecents.url.includes('read='),
      `${fromTree.title} | ${fromRecents.title}`);
    /* 原地读换掉了中栏的网格；检查器切到这一条（批注 / 标签 / 页签 / 归档删除都在那边） */
    record('读着的时候：中栏是原文，检查器是这一条的整理面',
      await page.evaluate(() => !!document.querySelector('[data-note-inspector]') &&
        !!document.querySelector('[data-readview]')), '');

    /* 搜索收窄 */
    /* 2026-11-23：headless 里 page.type 会把中文倒序打成「玉白」（测试环境问题，不是界面问题）。
     * 用原生 value setter + input 事件输入，React 才收到真实的一次「白玉」。
     * 2026-11-30 按原型改：搜索是**全库**的（manager.js visible()：有 query 时忽略当前筛选），
     * 所以此刻选中的是「花扑HUAPU」（3 篇），「白玉」仍要命中别的号下面的那条 → 2 篇。 */
    await page.evaluate(() => {
      const input = document.querySelector('.rn-search input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '白玉');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-note-grid] .rn-notecard').length === 2, { timeout: 5000 });
    const afterSearch = await page.evaluate(() => ({
      titles: [...document.querySelectorAll('[data-note-grid] .rn-notecard__title')].map(e => e.textContent.trim()),
      owners: [...document.querySelectorAll('[data-note-grid] .rn-notecard__meta')].map(e => e.textContent.trim())
    }));
    record('搜索是全库的：在「花扑HUAPU」下搜「白玉」也命中别的号（白玉 → 2 篇）',
      afterSearch.titles.length === 2 && afterSearch.titles.every(t => t.includes('白玉')) &&
      afterSearch.owners.some(o => o.includes('白玉小铺')),
      JSON.stringify(afterSearch));
    /* 搜索也筛树（原型 manager.js filterTree）：命中分支自动展开，没命中的行不画 */
    await page.evaluate(() => {
      const input = document.querySelector('.rn-search input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '素银');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-note-grid] .rn-notecard').length === 1, { timeout: 5000 });
    const treeFiltered = await page.evaluate(() => ({
      rows: [...document.querySelectorAll('.rn-tree [data-select="account"]')].map(b => b.dataset.name),
      notes: [...document.querySelectorAll('.rn-tree [data-note-id]')].map(b => b.dataset.noteId),
      empty: !!document.querySelector('[data-tree-empty]')
    }));
    record('搜索同时筛树：只剩命中的账号与笔记行，没命中的不画',
      treeFiltered.rows.length === 1 && treeFiltered.rows[0] === '花扑HUAPU' &&
      treeFiltered.notes.length === 1 && treeFiltered.notes[0] === 'n2' && !treeFiltered.empty,
      JSON.stringify(treeFiltered));
    await page.evaluate(() => {
      const input = document.querySelector('.rn-search input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '白玉');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-note-grid] .rn-notecard').length === 2, { timeout: 5000 });
    /* 聚焦 → 全选 → 退格，React 才会真的收到空值。
     * 注意：先前点过账号，账号筛选仍在生效，清掉搜索词后应回到该账号的 3 篇。 */
    await page.click('.rn-search input');
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-note-grid] .rn-notecard').length === 3, { timeout: 5000 });
    record('清掉搜索词后回到当前账号筛选的 3 篇（筛选仍在生效）', true);

    /* 清除筛选 → 标签筛选 → 再清除 */
    await page.evaluate(() => { document.querySelector('[data-clear-filters]').click(); });
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-note-grid] .rn-notecard').length === 4, { timeout: 5000 });
    await page.evaluate(() => { ([...document.querySelectorAll('[data-tag-filter] .rn-chip')].find(b => b.textContent === '#蓝色')).click(); });
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-note-grid] .rn-notecard').length === 2, { timeout: 5000 });
    const tagFiltered = await page.evaluate(() =>
      document.querySelector('[data-grid-count]').textContent);
    record('标签筛选（#蓝色 → 2 篇）', tagFiltered.includes('2'), tagFiltered);
    await page.evaluate(() => { document.querySelector('[data-clear-filters]').click(); });
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-note-grid] .rn-notecard').length === 4, { timeout: 5000 });

    /* 跳转链路（原型重点验收）：卡片「阅读」/「原页」、树节点钻取、分段切换、树里笔记行 */
    await page.evaluate(() => {
      const card = document.querySelector('[data-note-grid] .rn-notecard[data-note-id="n2"]');
      card.querySelector('[data-card-reader]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      ((document.querySelector('[data-read-title]') || {}).textContent || '').includes('素银叠戴'), { timeout: 5000 });
    const openedReader = await page.evaluate(() =>
      (document.querySelector('[data-read-title]') || {}).textContent || '');
    await page.evaluate(() => {
      const card = document.querySelector('[data-note-grid] .rn-notecard[data-note-id="n3"]');
      card.querySelector('[data-card-original]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await page.waitForFunction(() => (window.__opened || []).length > 0, { timeout: 5000 });
    const openedOriginal = await page.evaluate(() => window.__opened[window.__opened.length - 1]);
    record('卡片「阅读」原地读这一条、「原页」开原地址（且不触发表层选中）',
      openedReader.includes('素银叠戴') &&
      openedOriginal === 'https://www.xiaohongshu.com/explore/n3' &&
      !(await page.evaluate(() => document.querySelectorAll('.rn-tree .rn-node--note.is-selected').length > 1)) &&
      (await page.evaluate(() => document.querySelectorAll('[data-note-grid] .rn-notecard').length)) === 4,
      `${openedReader} | ${openedOriginal}`);

    /* 树：点方向 → 右栏收窄到该方向、中栏换成分类概览 */
    await page.evaluate(() => { document.querySelector('[data-select="direction"]').click(); });
    await page.waitForFunction(() => document.querySelector('[data-scope-panel]'), { timeout: 5000 });
    const scopeView = await page.evaluate(() => ({
      name: document.querySelector('[data-scope-name]').textContent.trim(),
      facts: document.querySelector('[data-scope-facts]').textContent.replace(/\s+/g, ' ').trim(),
      cards: document.querySelectorAll('[data-note-grid] .rn-notecard').length,
      title: document.querySelector('[data-notes-title]').textContent.trim(),
      selected: !!document.querySelector('.rn-node--direction.is-selected')
    }));
    record('树节点钻取：点方向 → 分类概览 + 右栏标题跟随',
      scopeView.name === '做手链的' && scopeView.cards === 4 &&
      scopeView.title === '串珠领域 / 做手链的' && scopeView.selected,
      JSON.stringify(scopeView));

    /* 树里的笔记行按原型是「打开」：带 data-open-note，点了就走阅读器（上面已验 n2） */
    const treeNoteRows = await page.evaluate(() => ({
      rows: document.querySelectorAll('.rn-tree .rn-node--note [data-open-note]').length,
      panels: document.querySelectorAll('[data-note-panel]').length,
      openHint: [...document.querySelectorAll('.rn-tree .rn-node--note .rn-node__open')].every(el => el.textContent.trim() === '打开')
    }));
    record('树里的笔记行都是「打开」的入口，点它不会在中栏换出笔记面板',
      treeNoteRows.rows === 4 && treeNoteRows.panels === 0 && treeNoteRows.openHint,
      JSON.stringify(treeNoteRows));

    /* 分段：我标注过的 */
    await page.evaluate(() => { document.querySelector('[data-seg="annotated"]').click(); });
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-note-grid] .rn-notecard').length === 2, { timeout: 5000 });
    const segOn = await page.evaluate(() => ({
      on: document.querySelector('[data-seg="annotated"]').getAttribute('aria-current'),
      count: document.querySelector('[data-grid-count]').textContent
    }));
    record('分段「我标注过的」只留有批注的 2 篇', segOn.on === 'page' && segOn.count.includes('2'), JSON.stringify(segOn));
    await page.evaluate(() => { document.querySelector('[data-seg="scope"]').click(); });
    await page.waitForFunction(() =>
      document.querySelectorAll('[data-note-grid] .rn-notecard').length === 4, { timeout: 5000 });

    /* 实际画面：卡片 / 网格 / 树行 / 最近收藏都用真实封面与头像（2026-11-23 用户拍板） */
    const media = await page.evaluate(() => ({
      gridCovers: document.querySelectorAll('[data-note-grid] .rn-notecard__cover img').length,
      treeThumbs: document.querySelectorAll('.rn-tree .rn-node__thumb img').length,
      recentsThumbs: document.querySelectorAll('.rn-recents__thumb img').length,
      accountAvatar: !!document.querySelector('[data-account-panel] img.rn-avatar'),
      panelCover: !!document.querySelector('[data-note-panel]')
    }));
    record('管理页用真实封面（网格 / 树行 / 最近收藏卡片）',
      media.gridCovers >= 2 && media.treeThumbs >= 2 && media.recentsThumbs >= 1,
      JSON.stringify(media));

    /* 账号卡：主页资料 + 真实头像。2026-11-28 阅读并轨后账号详情就在这一栏，
       原型账号卡没有的「在插件内打开主页」随之退场，只留「原主页」。 */
    await page.evaluate(() => { document.querySelector('[data-select="account"]').click(); });
    await page.waitForFunction(() => document.querySelector('[data-account-profile-meta]'), { timeout: 5000 });
    const profileBits = await page.evaluate(() => ({
      meta: (document.querySelector('[data-account-profile-meta]') || {}).textContent || '',
      bio: (document.querySelector('[data-account-bio]') || {}).textContent || '',
      avatar: !!document.querySelector('[data-account-panel] img.rn-avatar'),
      profileBtn: !!document.querySelector('[data-account-profile]'),
      originalBtn: (document.querySelector('[data-account-profile-original]') || {}).textContent || ''
    }));
    record('账号卡用真实头像 + 显示主页资料；没有「在插件内打开主页」，原主页按钮还在',
      profileBits.avatar && profileBits.meta.includes('huapu0826') && profileBits.bio.includes('天然石') &&
      !profileBits.profileBtn && profileBits.originalBtn.includes('原主页'),
      JSON.stringify(profileBits));

    /* 2026-11-28 并轨后的分工：原文在中栏 readview，我的东西在右栏检查器，data-open-note 留在各入口 */
    const readerHandoff = await page.evaluate(() => ({
      openNoteHooks: document.querySelectorAll('[data-open-note]').length,
      panels: document.querySelectorAll('[data-note-panel]').length,
      readviewOpen: !!document.querySelector('[data-readview]') &&
        document.querySelector('[data-readview]').offsetParent !== null
    }));
    record('笔记的详情分两半：中栏 readview 读原文，检查器改批注 / 标签 / 归档删除',
      readerHandoff.openNoteHooks >= 4 && readerHandoff.panels === 0 && !readerHandoff.readviewOpen,
      JSON.stringify(readerHandoff));

    /* ---- AI 任务包（2026-11-28）：数据菜单 → 弹窗 → 预设 → 下载两个文件交给用户的 AI 工具 ---- */
    await page.evaluate(() => { document.querySelector('[data-data-menu]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-aitask-open]'), { timeout: 5000 });
    await page.click('[data-aitask-open]');
    await page.waitForFunction(() => !!document.querySelector('[data-aitask-form]'), { timeout: 5000 });
    const aitaskDlg = await page.evaluate(() => ({
      presets: document.querySelectorAll('[data-aitask-presets] .rn-chip').length,
      disabled: document.querySelector('[data-aitask-download]').disabled,
      note: (document.querySelector('[data-aitask-note]') || {}).textContent || ''
    }));
    record('AI 任务弹窗：数据菜单进来，4 个预设起点，没写任务时下载锁着，说明里写明扩展自己不做 AI',
      aitaskDlg.presets === 4 && aitaskDlg.disabled && aitaskDlg.note.includes('不做 AI'), JSON.stringify(aitaskDlg));
    await page.evaluate(() => { document.querySelector('[data-aitask-preset="重新分类"]').click(); });
    const aitaskPreset = await page.evaluate(() => ({
      task: document.querySelector('[data-aitask-task]').value,
      enabled: !document.querySelector('[data-aitask-download]').disabled
    }));
    record('预设点一下填进任务框并解锁下载',
      aitaskPreset.task.includes('重新分到更合适的领域') && aitaskPreset.enabled, aitaskPreset.task.slice(0, 20));
    await page.evaluate(() => {
      const ta = document.querySelector('[data-aitask-task]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const aitaskLocked = await page.evaluate(() => document.querySelector('[data-aitask-download]').disabled);
    await page.evaluate(() => {
      const ta = document.querySelector('[data-aitask-task]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '给常看的账号起标签');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.click('[data-aitask-download]');
    await page.waitForFunction(() => (window.__downloadNames || []).length >= 2, { timeout: 5000 });
    /* blob.text() 是异步的：内容进 __downloads 会比文件名晚一拍 */
    await page.waitForFunction(() => (window.__downloads || []).length >= 2, { timeout: 5000 });
    const aitaskDl = await page.evaluate(() => ({
      names: window.__downloadNames,
      md: window.__downloads.find(t => t.includes('## 本次任务')) || '',
      json: window.__downloads.find(t => t.trim().startsWith('{')) || ''
    }));
    record('下载任务包：技能 .md + 数据 .json 两个文件，任务原文嵌进「本次任务」',
      /红笺-AI任务-\d{4}-\d{2}-\d{2}\.md/.test(aitaskDl.names[0]) &&
      /红笺-数据-\d{4}-\d{2}-\d{2}\.json/.test(aitaskDl.names[1]) &&
      aitaskDl.md.includes('给常看的账号起标签') && aitaskDl.md.includes('## 本次任务') &&
      aitaskDl.md.includes('不应该去访问任何网站'), JSON.stringify(aitaskDl.names));
    const aitaskBoard = JSON.parse(aitaskDl.json);
    record('数据快照就是当前树（version 1、4 篇笔记、17 个挂载点不丢）',
      aitaskBoard.version === 1 && Object.keys(aitaskBoard.notes).length === 4 &&
      aitaskBoard.domains[0].directions[0].accounts[0].noteIds.length === 3, '');
    record('下载后弹窗收起', await page.evaluate(() => !document.querySelector('[data-aitask-form]')), '');

    /* LRU 底栏 */
    const lru = await page.evaluate(() => {
      const bar = document.querySelector('[data-lru-bar]');
      return {
        present: !!bar,
        label: bar && bar.querySelector('[data-lru-count]') ? bar.querySelector('[data-lru-count]').textContent : ''
      };
    });
    record('LRU 底栏显示活跃标签页与上限', lru.present && lru.label.includes('12') && lru.label.includes('15'), lru.label);
    await page.click('[data-lru-run]');
    await page.waitForFunction(() => document.body.innerText.includes('刚休眠了 1 个'), { timeout: 5000 });
    const lruRuns = await page.evaluate(() => window.__lruMessages.length);
    record('按一下「休眠最久未用的」会发送 LRU_RUN 并给回执', lruRuns === 1, `${lruRuns} 次`);

    /* 自动休眠开关与上限 */
    await page.click('[data-lru-toggle]');
    await page.waitForFunction(() =>
      document.querySelector('[data-lru-toggle]').textContent.includes('关'), { timeout: 5000 });
    const chipAfter = await page.evaluate(() => ({
      chip: document.querySelector('[data-lru-toggle]').textContent,
      enabled: (window.__lruSettings || {}).enabled
    }));
    record('「自动休眠」开关发送 LRU_SET 并切换状态',
      chipAfter.chip.includes('关') && chipAfter.enabled === false, chipAfter.chip.trim());
    await page.select('[data-lru-threshold]', '20');
    /* stub 同步记下设置，但 React 状态刷到 DOM 晚一拍 —— 等回显本身 */
    await page.waitForFunction(() =>
      document.querySelector('[data-lru-count]').textContent.includes('20'), { timeout: 5000 });
    const labelAfter = await page.evaluate(() => ({
      label: document.querySelector('[data-lru-count]').textContent,
      select: document.querySelector('[data-lru-threshold]').value,
      threshold: (window.__lruSettings || {}).threshold
    }));
    record('上限选择写进设置并回显',
      labelAfter.label.includes('20') && labelAfter.threshold === 20 && labelAfter.select === '20',
      `${labelAfter.label.trim()} / select=${labelAfter.select} / settings.threshold=${labelAfter.threshold}`);

    /* ================= 原型那套动作：右键菜单 / 对话框 / 整理模式 / 快速添加 =================
     * 这一段换着花样改同一棵树，所以每步都读 chrome.storage.local 里最后一次写入的 board 为准，
     * 再回头看 DOM 有没有跟着变 —— 只断言画面会漏掉「渲染对了但没落盘」。 */

    /* 先把上一段钻取留下的账号/方向筛选清掉，后面按「整棵树」的视角断言 */
    await page.evaluate(() => {
      const clear = document.querySelector('[data-clear-filters]');
      if (clear) clear.click();
    });
    await page.waitForFunction(() => document.querySelectorAll('[data-note-grid] .rn-notecard').length === 4,
      { timeout: 5000 });

    /* 新建方向：原型左上角「新建分类」那种入口 */
    await page.evaluate(() => { document.querySelector('[data-new-node]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-dlg]'), { timeout: 5000 });
    await setField(page, '#rn-dlg-new', '蓝色水晶');
    await page.evaluate(() => { document.querySelector('[data-dlg] [data-confirm]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-dlg]') &&
      document.body.innerText.includes('蓝色水晶'), { timeout: 5000 });
    const created = await lastBoard(page);
    record('对话框「新建方向」真的在树上长出一个方向',
      !!created && created.domains[0].directions.some(r => r.name === '蓝色水晶'),
      created ? created.domains[0].directions.map(r => r.name).join(',') : '没有写入');

    /* 右键菜单的规矩按原型：七项一个不少、顺序一致；领域行挪不动也加不了标签（同名项禁灰），
     * 笔记行的「重命名」不可用（标题来自页面），F2 在账号行上是重命名。 */
    await rightClick(page, '[data-select="domain"]');
    await page.waitForFunction(() => !!document.querySelector('[data-menu]'), { timeout: 5000 });
    const menuOnDomain = await page.evaluate(() => {
      const items = [...document.querySelectorAll('[data-menu] [data-action]')];
      return {
        labels: items.map(b => b.textContent.trim()),
        off: items.filter(b => b.disabled).map(b => b.dataset.action)
      };
    });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-menu]'), { timeout: 5000 });
    await page.evaluate(() => { document.querySelector('[data-select="account"][data-name="白玉小铺"]').focus(); });
    await page.keyboard.press('F2');
    await page.waitForFunction(() => !!document.querySelector('#rn-dlg-rename'), { timeout: 5000 });
    const f2 = await page.evaluate(() => ({
      title: (document.querySelector('[data-dlg-title]') || {}).textContent || '',
      value: (document.querySelector('#rn-dlg-rename') || {}).value || ''
    }));
    await page.evaluate(() => { document.querySelector('[data-dlg-close]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-dlg]'), { timeout: 5000 });
    record('右键菜单七项与原型同序，领域行禁「移动/加标签」，F2 直接开重命名',
      menuOnDomain.labels.join('|') === '重命名F2|移动到…|加标签|复制链接|在右侧打开|归档|删除' &&
      menuOnDomain.off.includes('move') && menuOnDomain.off.includes('tag') && menuOnDomain.off.includes('copy') &&
      f2.title === '重命名「白玉小铺」' && f2.value === '白玉小铺',
      `${menuOnDomain.labels.join('|')} / 禁=${menuOnDomain.off.join(',')} / F2=${f2.title}`);

    /* 右键改名：客户端要按 F2/改名的那个动作，这里走右键菜单 */
    await rightClick(page, '[data-select="account"][data-name="白玉小铺"]');
    await page.waitForFunction(() => !!document.querySelector('[data-menu]'), { timeout: 5000 });
    await page.evaluate(() => { document.querySelector('[data-menu] [data-action="rename"]').click(); });
    await page.waitForFunction(() => !!document.querySelector('#rn-dlg-rename'), { timeout: 5000 });
    await setField(page, '#rn-dlg-rename', '白玉小铺改');
    await page.evaluate(() => { document.querySelector('[data-dlg] [data-confirm]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-dlg]'), { timeout: 5000 });
    const renamed = await lastBoard(page);
    const renamedAccount = renamed && renamed.domains[0].directions[0].accounts.find(a => a.id === 'a2');
    record('右键「重命名」改账号名，笔记上的账号名跟着走',
      !!renamedAccount && renamedAccount.name === '白玉小铺改' &&
      renamed.notes.n4.accountName === '白玉小铺改' &&
      renamed.notes.n4.tabTitle === '白玉小铺改 · 白玉珠串的日常搭配',
      renamedAccount ? `${renamedAccount.name} / ${renamed.notes.n4.tabTitle}` : '没有写入');

    /* 右键「移动到…」：把这个账号连同它下面的笔记换到刚建的方向 */
    await rightClick(page, '[data-select="account"][data-name="白玉小铺改"]');
    await page.waitForFunction(() => !!document.querySelector('[data-menu]'), { timeout: 5000 });
    await page.evaluate(() => { document.querySelector('[data-menu] [data-action="move"]').click(); });
    await page.waitForFunction(() => !!document.querySelector('#rn-dlg-move'), { timeout: 5000 });
    /* 原型规则：不改下拉就停在它自己所在的方向（默认值 = 原地，不会误挪） */
    const moveDefault = await page.evaluate(() => document.querySelector('#rn-dlg-move').value);
    await setField(page, '#rn-dlg-move', '串珠领域 / 蓝色水晶');
    await page.evaluate(() => { document.querySelector('[data-dlg] [data-confirm]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-dlg]'), { timeout: 5000 });
    const moved = await lastBoard(page);
    const movedDir = moved && moved.domains[0].directions.find(r => r.name === '蓝色水晶');
    record('右键「移动到…」把账号和它的笔记一起换方向（下拉默认停在它自己的方向）',
      moveDefault === '串珠领域 / 做手链的' &&
      !!movedDir && movedDir.accounts.some(a => a.id === 'a2') &&
      moved.domains[0].directions.find(r => r.name === '做手链的').accounts.every(a => a.id !== 'a2') &&
      moved.notes.n4.directionName === '蓝色水晶',
      `默认=${moveDefault} / ${movedDir ? `蓝色水晶下：${movedDir.accounts.map(a => a.name).join(',')} / n4→${moved.notes.n4.directionName}` : '没有写入'}`);

    /* 右键「加标签」：点一个已有标签提交，笔记上要真的多出这个标签 */
    await rightClick(page, '[data-note-id="n2"]');
    await page.waitForFunction(() => !!document.querySelector('[data-menu]'), { timeout: 5000 });
    await page.evaluate(() => { document.querySelector('[data-menu] [data-action="tag"]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-dlg] .rn-chip'), { timeout: 5000 });
    await page.evaluate(() => {
      const chip = [...document.querySelectorAll('[data-dlg] .rn-chip')].find(c => c.textContent.trim() === '#蓝色');
      if (chip) chip.click();
    });
    await page.evaluate(() => { document.querySelector('[data-dlg] [data-confirm]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-dlg]'), { timeout: 5000 });
    const tagged = await lastBoard(page);
    record('右键「加标签」把选中标签写进笔记',
      !!tagged && tagged.notes.n2.tags.includes('蓝色'),
      tagged ? `n2 的标签：${tagged.notes.n2.tags.join(',') || '空'}` : '没有写入');

    /* 右键「删除」：单条笔记不再要打名字（原型 requestDelete 对笔记直接删 + 撤销），
       确认框照出、删完树和网格都少一条 */
    await rightClick(page, '[data-note-id="n3"]');
    await page.waitForFunction(() => !!document.querySelector('[data-menu]'), { timeout: 5000 });
    await page.evaluate(() => { document.querySelector('[data-menu] [data-action="delete"]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-dlg] [data-confirm]'), { timeout: 5000 });
    const delReady = await page.evaluate(() => ({
      locked: document.querySelector('[data-dlg] [data-confirm]').disabled,
      typed: !!document.querySelector('[data-dlg] [data-dlg-input]'),
      archiveInstead: !!document.querySelector('[data-archive-instead]')
    }));
    await page.evaluate(() => { document.querySelector('[data-dlg] [data-confirm]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-note-id="n3"]'), { timeout: 5000 });
    const deleted = await lastBoard(page);
    record('右键「删除」单条笔记一步确认（附「改成归档」出口），删完笔记真的没了',
      !delReady.locked && !delReady.typed && delReady.archiveInstead &&
      !!deleted && !deleted.notes.n3 && deleted.domains[0].directions[0].accounts
        .every(a => !a.noteIds.includes('n3')),
      `锁定=${delReady.locked} / 打字=${delReady.typed} / 剩 ${deleted ? Object.keys(deleted.notes).join(',') : '没有写入'}`);

    /* 右键「归档」：默认视图收起来，「全部收藏」还看得到并带角标 */
    await rightClick(page, '[data-note-id="n4"]');
    await page.waitForFunction(() => !!document.querySelector('[data-menu]'), { timeout: 5000 });
    await page.evaluate(() => { document.querySelector('[data-menu] [data-action="archive"]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-menu]') &&
      !document.querySelector('[data-note-grid] [data-note-id="n4"]'), { timeout: 5000 });
    const archivedDefault = await page.evaluate(() => ({
      cards: document.querySelectorAll('[data-note-grid] .rn-notecard').length,
      ids: [...document.querySelectorAll('[data-note-grid] .rn-notecard')].map(c => c.dataset.noteId)
    }));
    await page.evaluate(() => { document.querySelector('[data-seg="all"]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-note-grid] [data-note-id="n4"]'), { timeout: 5000 });
    const archivedAll = await page.evaluate(() => ({
      cards: document.querySelectorAll('[data-note-grid] .rn-notecard').length,
      badge: (document.querySelector('[data-note-grid] [data-note-id="n4"] [data-archived-badge]') || {}).textContent || '',
      archivedFlag: document.querySelector('[data-note-grid] [data-note-id="n4"]').getAttribute('data-archived')
    }));
    record('右键「归档」：默认视图收起来，「全部收藏」里带「已归档」角标',
      archivedDefault.cards === 2 && !archivedDefault.ids.includes('n4') &&
      archivedAll.cards === 3 && archivedAll.badge === '已归档' && archivedAll.archivedFlag === 'true',
      `默认 ${archivedDefault.ids.join(',')} / 全部 ${archivedAll.cards} 张 / 角标 ${archivedAll.badge}`);

    /* 快速添加账号：粘一个主页链接就挂到树上（不请求主页，只认链接里的 userId） */
    await page.evaluate(() => { document.querySelector('[data-add-account]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-quickadd-url]'), { timeout: 5000 });
    await setField(page, '[data-quickadd-url]', 'https://www.xiaohongshu.com/user/profile/5f1a2b3c4d5e6f708192a3b4');
    await page.evaluate(() => { document.querySelector('[data-quickadd-add]').click(); });
    await page.waitForFunction(() => {
      const flash = document.querySelector('[data-quickadd-flash]');
      return !!flash && flash.textContent.includes('已把');
    }, { timeout: 5000 });
    const quick = await page.evaluate(() => ({
      flash: document.querySelector('[data-quickadd-flash]').textContent.trim(),
      rows: document.querySelectorAll('[data-select="account"]').length
    }));
    const quickBoard = await lastBoard(page);
    const quickAccount = quickBoard && quickBoard.domains[0].directions[0].accounts.find(a => a.id === '5f1a2b3c4d5e6f708192a3b4');
    record('快速添加账号：粘主页链接就挂到树上，id 取自链接里的 userId',
      !!quickAccount && quickAccount.noteIds.length === 0 && quick.flash.includes('挂到') && quick.rows >= 3,
      quickAccount ? `${quickAccount.name} / ${quick.rows} 行` : '没有写入');

    /* 折叠按钮的作用范围：这里点它就是「收起全部」；按钮文案按当前状态往返
       （原型 manager.js：收起后再看「全部收起」会不知道树处在什么状态） */
    await page.evaluate(() => { document.querySelector('[data-collapse-all]').click(); });
    await page.waitForFunction(() => document.querySelector('[data-collapse-all]').textContent.includes('全部展开'),
      { timeout: 5000 });
    const collapsed = await page.evaluate(() => ({
      label: document.querySelector('[data-collapse-all]').textContent.trim(),
      foldedCount: document.querySelectorAll('.rn-node__folded').length,
      domainRows: document.querySelectorAll('[data-select="domain"]').length
    }));
    await page.evaluate(() => { document.querySelector('[data-collapse-all]').click(); });
    await page.waitForFunction(() => document.querySelector('[data-collapse-all]').textContent.includes('全部收起'),
      { timeout: 5000 });
    const expandedAgain = await page.evaluate(() => ({
      label: document.querySelector('[data-collapse-all]').textContent.trim(),
      foldedCount: document.querySelectorAll('.rn-node__folded').length
    }));
    record('「全部收起 / 全部展开」是同一颗按钮，文案跟着树的状态往返',
      collapsed.label.includes('全部展开') && collapsed.foldedCount > 0 && collapsed.domainRows > 0 &&
      expandedAgain.label.includes('全部收起') && expandedAgain.foldedCount === 0,
      `收起后=${collapsed.label}（折叠 ${collapsed.foldedCount} 行）/ 展开后=${expandedAgain.label}`);

    /* 「查看全部」是右栏「全部收藏」那扇门：清筛选、清搜索、切到全部收藏。 */
    await page.evaluate(() => {
      const domain = document.querySelector('[data-select="domain"]');
      if (domain) domain.click();
    });
    await page.waitForFunction(() => document.querySelector('[data-grid-title]')?.textContent.includes('串珠领域'),
      { timeout: 5000 });
    await page.evaluate(() => { document.querySelector('[data-recent-all]').click(); });
    await page.waitForFunction(() => document.querySelector('[data-seg="all"]')?.className.includes('is-on'),
      { timeout: 5000 });
    const seeAll = await page.evaluate(() => ({
      title: document.querySelector('[data-grid-title]').textContent.trim(),
      allOn: document.querySelector('[data-seg="all"]').className.includes('is-on'),
      selected: document.querySelectorAll('.rn-tree [data-select][aria-current="true"]').length
    }));
    record('「查看全部」真的切到「全部收藏」，而不是留在旧分类',
      seeAll.title === '全部收藏' && seeAll.allOn && seeAll.selected === 0,
      JSON.stringify(seeAll));

    /* 右键「在右侧打开」= 在树里定位，不整页跳走（原型语义） */
    await rightClick(page, '[data-note-id="n2"]');
    await page.waitForFunction(() => !!document.querySelector('[data-menu]'), { timeout: 5000 });
    const urlBefore = page.url();
    await page.evaluate(() => { document.querySelector('[data-menu] [data-action="open"]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-note-grid] [data-note-id="n2"]'), { timeout: 5000 });
    const revealOpen = await page.evaluate(() => ({
      url: location.href,
      revealed: !!document.querySelector('[data-note-grid] [data-note-id="n2"].is-revealed')
    }));
    record('右键「在右侧打开」：留在管理页、把那条笔记的卡片定位闪一下（不整页跳走）',
      revealOpen.url === urlBefore && revealOpen.revealed, JSON.stringify(revealOpen));

    /* Delete / Backspace 在笔记行上直接开删除确认（原型 manage.js 同一个键位；
       单条笔记一步确认，不再要打名字） */
    await page.evaluate(() => { document.querySelector('.rn-tree [data-note-id="n2"]').focus(); });
    await page.keyboard.press('Delete');
    await page.waitForFunction(() => !!document.querySelector('[data-dlg] [data-confirm]'), { timeout: 5000 });
    const keyDelete = await page.evaluate(() => ({
      title: (document.querySelector('[data-dlg-title]') || {}).textContent || '',
      locked: document.querySelector('[data-dlg] [data-confirm]').disabled
    }));
    await page.evaluate(() => { document.querySelector('[data-dlg-close]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-dlg]'), { timeout: 5000 });
    record('笔记行上按 Delete 直接开删除确认（单条笔记一步可确认）',
      keyDelete.title.includes('素银叠戴的两种戴法') && !keyDelete.locked, JSON.stringify(keyDelete));

    /* 整理模式：不用按 ⌘，点行就是多选；批量条给出真的计数，批量归档能落盘 */
    await page.evaluate(() => { document.querySelector('[data-organize]').click(); });
    await page.waitForFunction(() => document.querySelector('[data-organize]').textContent.includes('完成整理'),
      { timeout: 5000 });
    /* 整理模式一开、还没点任何行时，多选条已经在（原型：「整理模式 · 点节点开始选择」） */
    await page.waitForFunction(() => {
      const bar = document.querySelector('[data-bulkbar]');
      return !!bar && bar.textContent.includes('整理模式 · 点节点开始选择');
    }, { timeout: 5000 });
    await page.evaluate(() => {
      document.querySelector('.rn-tree [data-note-id="n1"]').click();
      document.querySelector('.rn-tree [data-note-id="n2"]').click();
    });
    await page.waitForFunction(() => !!document.querySelector('[data-bulkbar]'), { timeout: 5000 });
    const bulk = await page.evaluate(() => ({
      count: document.querySelector('[data-bulk-count]').textContent.trim(),
      picked: document.querySelectorAll('.rn-tree .rn-node.is-multi').length,
      bar: !!document.querySelector('[data-bulkbar]')
    }));
    await page.evaluate(() => { document.querySelector('[data-bulk-archive]').click(); });
    await page.waitForFunction(() => {
      const bar = document.querySelector('[data-bulkbar]');
      return !bar || bar.textContent.includes('整理模式 · 点节点开始选择');
    }, { timeout: 5000 });
    const bulkBoard = await lastBoard(page);
    record('整理模式：点行即多选，批量条计数对得上，批量归档真的落盘',
      bulk.bar && bulk.count === '已选 2 个节点 · 2 篇笔记' && bulk.picked === 2 &&
      !!bulkBoard && bulkBoard.notes.n1.archived === true && bulkBoard.notes.n2.archived === true &&
      bulkBoard.notes.n4.archived === true,
      `${bulk.count} / 已归档：${bulkBoard ? Object.keys(bulkBoard.notes).filter(k => bulkBoard.notes[k].archived).join(',') : '没有写入'}`);

    /* 批量删除不再是原生 confirm：对话框里有事实清单和「改成归档」出口，一步可确认
       （2026-11-30 按原型：只有整个领域 / 清空全部要打名字） */
    await page.evaluate(() => {
      document.querySelector('.rn-tree [data-note-id="n1"]').click();
      document.querySelector('.rn-tree [data-note-id="n2"]').click();
    });
    await page.waitForFunction(() => {
      const bar = document.querySelector('[data-bulkbar]');
      return !!bar && bar.textContent.includes('已选 2 个节点');
    }, { timeout: 5000 });
    await page.evaluate(() => { document.querySelector('[data-bulk-delete]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-dlg] [data-confirm]'), { timeout: 5000 });
    const bulkDel = await page.evaluate(() => ({
      title: (document.querySelector('[data-dlg-title]') || {}).textContent || '',
      locked: document.querySelector('[data-dlg] [data-confirm]').disabled,
      copy: (document.querySelector('[data-delete-copy]') || {}).textContent || '',
      typed: !!document.querySelector('[data-dlg] [data-dlg-input]')
    }));
    await page.evaluate(() => { document.querySelector('[data-dlg] [data-confirm]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-dlg]'), { timeout: 5000 });
    const afterBulkDelete = await lastBoard(page);
    record('批量删除走确认对话框（事实清单 + 一步确认），删的是选中的那两篇',
      bulkDel.title.includes('2 项') && !bulkDel.locked && !bulkDel.typed && bulkDel.copy.includes('2 个节点') &&
      !!afterBulkDelete && !afterBulkDelete.notes.n1 && !afterBulkDelete.notes.n2 &&
      !!afterBulkDelete.notes.n4,
      `${bulkDel.title} / 锁定=${bulkDel.locked} / 剩 ${afterBulkDelete ? Object.keys(afterBulkDelete.notes).join(',') : '没有写入'}`);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !!document.querySelector('[data-note-grid]'), { timeout: 5000 });

    /* 合规与稳定 */
    record('零对外请求（R4），头像不加载远端图片',
      requests.every(u => /^(file:|data:|blob:)/i.test(u)),
      `${requests.length} 个请求，全部为本地`);
    record('无未捕获运行时错误', pageErrors.length === 0, pageErrors.join('；'));

    /* ================= 收纳箱（草稿态） ================= */
    await page.reload({ waitUntil: 'load' });
    await page.goto('file:///' + PAGE.split(path.sep).join('/') + '?inbox=1', { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('[data-inbox-item]'), { timeout: 5000 });
    const inboxView = await page.evaluate(() => ({
      tabOn: document.querySelector('[data-inbox-tab]').className.includes('is-on'),
      cards: document.querySelectorAll('[data-inbox-item]').length,
      firstTitle: document.querySelector('[data-inbox-item] .rn-card__title').textContent.trim(),
      profileCard: !!document.querySelector('[data-inbox-item] .rn-card__badge--profile'),
      suggestBadge: [...document.querySelectorAll('[data-inbox-suggest]')].map(x => x.textContent.trim()).join(' | ')
    }));
    record('收纳箱：草稿卡与视图切换（主页卡带前缀）',
      inboxView.tabOn && inboxView.cards === 2 && inboxView.firstTitle.includes('草稿里的水晶笔记') && inboxView.profileCard &&
      inboxView.suggestBadge === '建议归入：串珠领域 | 建议归入：传统消费',
      JSON.stringify(inboxView));

    // 收进红笺：展开浮层 → React 安全地填批注 → 确认收藏 → 落进树、出箱
    await page.evaluate(() => {
      document.querySelector('[data-inbox-item="n1"] [data-inbox-accept-open]').click();
    });
    await page.waitForFunction(() => document.querySelector('[data-inbox-form]'), { timeout: 5000 });
    const formGeom = await page.evaluate(() => {
      const form = document.querySelector('[data-inbox-form]');
      const heights = [...document.querySelectorAll('[data-inbox-item]')]
        .map(c => Math.round(c.getBoundingClientRect().height));
      const card = document.querySelector('[data-inbox-item="n1"]');
      const title = card.querySelector('.rn-card__title').textContent.trim();
      const metas = [...card.querySelectorAll('.rn-card__meta')].map(m => m.textContent.trim());
      const widths = [...document.querySelectorAll('[data-inbox-item]')]
        .map(c => Math.round(c.getBoundingClientRect().width));
      return {
        modal: form.classList.contains('rn-modal'),
        heights,
        uniform: heights.every(h => h === heights[0]),
        // 卡片要真的用上 268px 的收纳箱栅格（曾被后面的 .rn-grid 190px 压回 218px）
        width: widths[0],
        wide: widths[0] >= 250,
        titleRepeated: metas.some(m => m === title || m.startsWith(title + ' ·')),
        metaText: metas.join(' | ')
      };
    });
    record('收纳箱：处置表单是浮层，卡片不被撑高、宽栅格生效、标题不重复',
      formGeom.modal && formGeom.uniform && formGeom.wide && !formGeom.titleRepeated,
      JSON.stringify(formGeom));
    await page.evaluate(() => {
      const ta = document.querySelector('[data-inbox-form] [aria-label="草稿批注"]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '照抄配色');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.evaluate(() => { document.querySelector('[data-inbox-accept]').click(); });
    await page.waitForFunction(() => !document.querySelector('[data-inbox-item="n1"]'), { timeout: 5000 });
    const accepted = await page.evaluate(() => ({
      board: (window.__writes.filter(w => w['rednote.board.v1']).pop() || {})["rednote.board.v1"],
      inbox: (window.__writes.filter(w => w['rednote.inbox.v1']).pop() || {})["rednote.inbox.v1"]
    }));
    record('收纳箱：确认收藏把草稿落成笔记（批注随行）',
      accepted.board && accepted.board.notes['n1'] && accepted.board.notes['n1'].annotation === '照抄配色' &&
      accepted.board.notes['n1'].accountName === '花扑HUAPU' && accepted.board.notes['n1'].domainName === '串珠领域',
      accepted.board ? Object.keys(accepted.board.notes).join(',') : 'no-board');
    record('收纳箱：收藏后草稿出箱并记 dismissed',
      accepted.inbox && accepted.inbox.dismissed.includes('n1') && accepted.inbox.items.some(i => i.id === 'a2'));

    // 去掉：出箱 + dismissed，空箱文案
    await page.evaluate(() => {
      const card = document.querySelector('[data-inbox-item="a2"]');
      [...card.querySelectorAll('.rn-card__actions .rn-btn')].find(b => b.textContent === '去掉').click();
    });
    await page.waitForFunction(() => document.querySelector('[data-inbox-empty]'), { timeout: 5000 });
    const dismissed = await page.evaluate(() => ({
      inbox: (window.__writes.filter(w => w['rednote.inbox.v1']).pop() || {})["rednote.inbox.v1"],
      text: document.body.innerText.includes('收纳箱是空的')
    }));
    record('收纳箱：去掉后空箱文案 + dismissed 防复扫',
      dismissed.inbox && dismissed.inbox.items.length === 0 && dismissed.inbox.dismissed.includes('a2') && dismissed.text);

    /* ================= 收纳箱多选（2026-11-23） ================= */
    await page.goto('file:///' + PAGE.split(path.sep).join('/') + '?inbox=1', { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('[data-inbox-item]'), { timeout: 5000 });
    await page.evaluate(() => { document.querySelectorAll('.rn-inbox-check').forEach(c => { c.click(); }); });
    await page.waitForFunction(() => document.querySelector('[data-bulk-bar]'), { timeout: 5000 });
    const bulkView = await page.evaluate(() => ({
      count: document.querySelector('[data-bulk-count]').textContent.trim(),
      checks: document.querySelectorAll('.rn-inbox-check:checked').length
    }));
    record('多选：勾选草稿出现多选条', bulkView.count.includes('2') && bulkView.checks === 2, JSON.stringify(bulkView));
    await page.select('[data-bulk-bar] .rn-input', '串珠领域 / 做手链的');
    await page.evaluate(() => { document.querySelector('[data-bulk-accept]').click(); });
    await page.waitForFunction(() => document.querySelector('[data-inbox-empty]'), { timeout: 5000 });
    const bulkAccepted = await page.evaluate(() => ({
      board: (window.__writes.filter(w => w['rednote.board.v1']).pop() || {})['rednote.board.v1'],
      inbox: (window.__writes.filter(w => w['rednote.inbox.v1']).pop() || {})['rednote.inbox.v1']
    }));
    record('多选：一起收进红笺落进同一领域',
      bulkAccepted.board && bulkAccepted.board.notes['n1'] && bulkAccepted.board.notes['n1'].domainName === '串珠领域' &&
      bulkAccepted.inbox && bulkAccepted.inbox.items.length === 0,
      bulkAccepted.board ? Object.keys(bulkAccepted.board.notes).join(',') : 'no-board');

    await page.goto('file:///' + PAGE.split(path.sep).join('/') + '?inbox=1', { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('[data-inbox-item]'), { timeout: 5000 });
    await page.evaluate(() => { document.querySelectorAll('.rn-inbox-check').forEach(c => { c.click(); }); });
    await page.evaluate(() => { document.querySelector('[data-bulk-dismiss]').click(); });
    await page.waitForFunction(() => document.querySelector('[data-inbox-empty]'), { timeout: 5000 });
    const bulkDismissed = await page.evaluate(() => ({
      inbox: (window.__writes.filter(w => w['rednote.inbox.v1']).pop() || {})['rednote.inbox.v1']
    }));
    record('多选：一并去掉后防复扫',
      bulkDismissed.inbox && bulkDismissed.inbox.items.length === 0 &&
      bulkDismissed.inbox.dismissed.includes('n1') && bulkDismissed.inbox.dismissed.includes('a2'));

    /* 全部整理到工作台：整箱出箱，有建议的进建议领域，无建议的进主力领域待整理 */
    const autoPage = await browser.newPage();
    const autoErrors = [];
    autoPage.on('pageerror', e => autoErrors.push(e.message));
    await autoPage.evaluateOnNewDocument((board, inbox) => {
      window.__writes = [];
      window.chrome = {
        runtime: {
          id: 'auto-test', getManifest: () => ({ version: '0.0.0' }),
          onMessage: { addListener: () => {} }, sendMessage: () => new Promise(() => {})
        },
        storage: {
          local: {
            get: async key => {
              if (key === 'rednote.board.v1') return { 'rednote.board.v1': board };
              if (key === 'rednote.inbox.v1') return { 'rednote.inbox.v1': inbox };
              return {};
            },
            set: async obj => { window.__writes.push(obj); }
          },
          onChanged: { addListener: () => {} }
        },
        tabs: { create: () => {} }
      };
    }, seedBoard, {
      version: 1,
      items: [
        { id: 'newNote', kind: 'note', title: '紫水晶原石的挑选', href: 'https://www.xiaohongshu.com/explore/newNote', authorName: '晶石记事', authorId: 'aNew', avatar: '', suggest: '串珠领域 / 水晶', sweptAt: 100 },
        { id: 'plainPage', kind: 'page', title: '树与微风 - 小红书搜索', href: 'https://www.xiaohongshu.com/search_result', authorName: '', authorId: '', avatar: '', sweptAt: 200 }
      ],
      dismissed: []
    });
    await autoPage.goto('file:///' + PAGE.split(path.sep).join('/') + '?inbox=1', { waitUntil: 'load' });
    await autoPage.waitForFunction(() => document.querySelector('[data-inbox-auto]'), { timeout: 5000 });
    await autoPage.evaluate(() => { document.querySelector('[data-inbox-auto]').click(); });
    await autoPage.waitForFunction(() => document.querySelector('[data-grid-empty], [data-note-grid]'), { timeout: 5000 });
    const organized = await autoPage.evaluate(() => {
      const board = (window.__writes.filter(w => w['rednote.board.v1']).pop() || {})['rednote.board.v1'];
      const inbox = (window.__writes.filter(w => w['rednote.inbox.v1']).pop() || {})['rednote.inbox.v1'];
      const where = {};
      for (const d of (board ? board.domains : [])) {
        for (const r of d.directions) {
          for (const a of r.accounts) where[a.id] = `${d.name} / ${r.name}`;
        }
      }
      const notes = (board || {}).notes || {};
      const known = new Set(['n1', 'n2', 'n3', 'n4', 'newNote']);
      const loose = Object.values(notes).filter(n => !known.has(n.id));
      return {
        inbox,
        where,
        noteInWater: !!notes.newNote,
        looseWhere: loose.map(n => `${n.domainName} / ${n.directionName}`),
        looseAccount: loose.map(n => n.accountName),
        backToWork: !!document.querySelector('[data-note-grid], [data-grid-empty]'),
        notice: (document.querySelector('.rn-notice') || {}).textContent || ''
      };
    });
    record('一键整理：整箱搬进工作台（有建议进建议方向，无建议进主力领域待整理）',
      organized.noteInWater &&
      organized.where.aNew === '串珠领域 / 水晶' &&
      organized.looseWhere.join(',') === '串珠领域 / 待整理' &&
      organized.looseAccount.join(',') === '随手记' &&
      !!organized.inbox && organized.inbox.items.length === 0 &&
      organized.inbox.dismissed.includes('newNote') && organized.inbox.dismissed.includes('plainPage') &&
      organized.backToWork && autoErrors.length === 0,
      JSON.stringify(organized.where) + ' / 普通页→' + organized.looseWhere.join(',') +
      ' / ' + organized.notice.trim().slice(0, 60));
    await autoPage.close();

    /* 清空全部数据：二次确认后树与收纳箱一起清（dismissed 也清，否则归纳不回来）。
       放在这一页的最后：清完树就空了，后面的断言语义都会变。 */
    await page.evaluate(() => {
      window.__confirmMessages = [];
      window.confirm = (msg) => { window.__confirmMessages.push(msg); return true; };
    });
    /* v0.7：清空收在「数据」菜单最后一项（标红），先打开菜单再点 */
    await page.evaluate(() => { document.querySelector('[data-data-menu]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-reset-all]'), { timeout: 5000 });
    const menuOrder = await page.evaluate(() => {
      const items = [...document.querySelectorAll('.rn-mgr-menu__item')];
      return { last: items[items.length - 1].hasAttribute('data-reset-all'), danger: items[items.length - 1].className.includes('--danger'),
        topbarDanger: [...document.querySelectorAll('.rn-mgr-top > button')].some(b => /清空/.test(b.textContent)) };
    });
    record('数据菜单：清空排最后且标红，顶栏不再直接摆清空', menuOrder.last && menuOrder.danger && !menuOrder.topbarDanger, JSON.stringify(menuOrder));
    await page.evaluate(() => { document.querySelector('[data-reset-all]').click(); });
    await page.waitForFunction(() => {
      const count = document.querySelector('.rn-count');
      return !!count && count.textContent.includes('0 篇');
    }, { timeout: 5000 });
    /* 清空之后回到工作台看空态（收纳箱可能是当前视图） */
    await page.evaluate(() => { document.querySelector('[data-work-tab]').click(); });
    await page.waitForFunction(() => !!document.querySelector('[data-grid-empty]'), { timeout: 5000 });
    await page.waitForFunction(() => {
      const grid = document.querySelector('[data-grid-empty]');
      const count = document.querySelector('.rn-count');
      return !!grid && !!count && count.textContent.includes('0 篇');
    }, { timeout: 5000 });
    await page.waitForFunction(() => window.__writes.some(w => w['rednote.board.v1'] &&
      w['rednote.board.v1'].domains.length === 0), { timeout: 5000 });
    const resetView = await page.evaluate(() => {
      const writes = window.__writes.filter(w => w['rednote.board.v1']);
      const board = writes[writes.length - 1]['rednote.board.v1'];
      return {
        notes: Object.keys(board.notes).length,
        domains: board.domains.length,
        asked: (window.__confirmMessages || []).length,
        askedText: (window.__confirmMessages || [])[0] || '',
        emptyText: (document.querySelector('[data-grid-empty]') || {}).textContent || '',
        notice: (document.querySelector('.rn-notice') || {}).textContent || '',
        count: (document.querySelector('.rn-count') || {}).textContent || ''
      };
    });
    record('清空全部数据：先问一次，清完树与网格都空',
      resetView.asked === 1 && resetView.askedText.includes('全部清掉') &&
      resetView.notes === 0 && resetView.domains === 0 &&
      resetView.notice.includes('已清空') &&
      resetView.emptyText.length > 0 &&
      resetView.count.includes('0 篇'),
      JSON.stringify(resetView).slice(0, 220));

    /* 降级路径：完全没有 chrome 对象时也不能白屏或抛错 */
    const bare = await browser.newPage();
    const bareErrors = [];
    bare.on('pageerror', e => bareErrors.push(e.message));
    await bare.goto('file:///' + PAGE.split(path.sep).join('/'), { waitUntil: 'load' });
    await new Promise(r => setTimeout(r, 300));
    const bareState = await bare.evaluate(() => ({
      text: document.body.innerText,
      fallbackVisible: (() => { const f = document.querySelector('.fallback'); return !!f && !f.hidden; })()
    }));
    record('缺少扩展 API 时优雅降级（保留引导文案，不出错）',
      bareState.text.includes('需要从扩展里打开') && bareState.fallbackVisible && bareErrors.length === 0,
      bareErrors.join('；'));

    /* 数据四态（原型 states.html §4）：坏数据 / 半坏数据 / 空树 各自长什么样。
       2026-11-30 前的实现把读失败当成空树显示，半坏的树还会直接白屏。 */
    const stateProbe = async (label, payload) => {
      const p = await browser.newPage();
      const errs = [];
      p.on('pageerror', e => errs.push(e.message));
      await p.evaluateOnNewDocument((b, v) => {
        window.chrome = {
          runtime: { id: 't', getManifest: () => ({ version: v }), getURL: x => 'chrome-extension://t/' + x,
            onMessage: { addListener: () => {} }, sendMessage: () => Promise.resolve(undefined) },
          storage: { local: {
            get: async key => (key === 'rednote.board.v1' ? { 'rednote.board.v1': b } : {}),
            set: async () => {} }, onChanged: { addListener: () => {} } },
          tabs: { create: () => {}, query: async () => [], update: async () => {} },
          windows: { update: async () => {} }
        };
      }, payload, manifestVersion);
      await p.goto('file:///' + PAGE.split(path.sep).join('/'), { waitUntil: 'load' });
      await new Promise(r => setTimeout(r, 900));
      const out = await p.evaluate(() => ({
        text: document.body.innerText.replace(/\s+/g, ' '),
        treeError: !!document.querySelector('[data-tree-error]'),
        gridError: !!document.querySelector('[data-grid-error]'),
        emptyState: !!document.querySelector('[data-tree-empty-state]'),
        retry: !!document.querySelector('[data-state-retry]'),
        exportBtn: !!document.querySelector('[data-state-export]'),
        rows: document.querySelectorAll('[data-nav] [role=treeitem]').length
      }));
      await p.close();
      return { label, ...out, errs };
    };
    const corrupt = await stateProbe('缺 version', { domains: [], notes: {} });
    record('坏数据不再装空树：树与网格都显示「数据没读出来」＋再读一次＋导出备份',
      corrupt.treeError && corrupt.gridError && corrupt.retry && corrupt.exportBtn &&
      corrupt.text.includes('你的数据没有丢') && !corrupt.emptyState && corrupt.errs.length === 0,
      `${corrupt.text.slice(0, 90)} / errs=${corrupt.errs.join(';')}`);
    const halfBad = await stateProbe('半坏', {
      version: 1,
      domains: [{ id: 'd1', name: 'X', directions: [{ id: 'r1', name: 'Y', accounts: [{ id: 'a1', name: 'Z' }] }] }],
      notes: {}
    });
    record('半坏的树不再白屏：缺的字段补空、树照常渲染',
      halfBad.rows >= 2 && halfBad.errs.length === 0 && !halfBad.treeError,
      `${halfBad.rows} 行 / errs=${halfBad.errs.join(';')}`);
    const emptyBoardState = await stateProbe('空树', { version: 1, domains: [], notes: {}, lastPath: null });
    record('空树按原型说「还没收任何东西」并给「先放进收纳箱」',
      emptyBoardState.emptyState && !emptyBoardState.treeError,
      emptyBoardState.text.slice(0, 90));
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
