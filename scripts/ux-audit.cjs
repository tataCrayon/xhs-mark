/* 临时：全链路 UX 体验走查（种子 22 条草稿 + 4 条笔记，全界面截图；跑完即删） */
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE = path.join(ROOT, '.workbuddy', 'tmp-ux-audit');
const SHOTS = path.join(ROOT, '.workbuddy', 'ux');

const seedBoard = {
  version: 1,
  domains: [{ id: 'd1', name: '串珠领域', createdAt: 1, directions: [{ id: 'r1', name: '做手链的', createdAt: 1, accounts: [
    { id: 'a1', name: '花扑HUAPU', avatar: '', noteIds: ['n1', 'n2', 'n3', 'n4'], createdAt: 1, annotation: '值得长期跟', tags: ['串珠'] }
  ] }] }],
  notes: {
    n1: { id: 'n1', title: '安静的蓝调色 淡淡的天空蓝', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '配色参考', tags: ['蓝色'], starred: true, savedAt: 100, tabTitle: '花扑HUAPU · 安静的蓝调色', href: 'https://www.xiaohongshu.com/explore/n1' },
    n2: { id: 'n2', title: '素银叠戴的两种戴法', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '', tags: [], savedAt: 200, tabTitle: '花扑HUAPU · 素银叠戴', href: 'https://www.xiaohongshu.com/explore/n2' },
    n3: { id: 'n3', title: '和田白玉配绳收尾', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '照抄这个收尾', tags: ['待复刻'], starred: true, savedAt: 300, tabTitle: '花扑HUAPU · 和田白玉', href: 'https://www.xiaohongshu.com/explore/n3' },
    n4: { id: 'n4', title: '白玉珠串的日常搭配', accountId: 'a1', accountName: '花扑HUAPU', avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的', annotation: '', tags: [], savedAt: 400, tabTitle: '花扑HUAPU · 白玉珠串', href: 'https://www.xiaohongshu.com/explore/n4' }
  },
  lastPath: null
};

// 22 条草稿：按用户真机页签模拟
const draftTitles = [
  [' homepage', '小红书 - 你的生活兴趣社区'],
  ['p1', '主页 · 山还是山-hyland水晶 - 小红书'],
  ['p2', '主页 · 借月的小银班 - 小红书'],
  ['p3', '主页 · 花朴HUAPU - 小红书'],
  ['s1', '树与微风 - 小红书搜索'],
  ['p4', '主页 · 树与微风 🌲 - 小红书'],
  ['p5', "主页 · L's crystal - 小红书"],
  ['p6', '主页 · 铁糖学姐 - 小红书'],
  ['p7', '主页 · 仰春涧 - 小红书'],
  ['p8', '主页 · 我爱笑哈哈 😄 - 小红书'],
  ['p9', '主页 · Echo - 小红书'],
  ['p10', '主页 · 星垂star fall - 小红书'],
  ['p11', '主页 · White velvet 白丝绒 - 小红书'],
  ['p12', '主页 · Harvesting Jewelry小禾 - 小红书'],
  ['n10', '新中式白水 / 💫 悠然见南山的松弛感 - 小红书'],
  ['p13', '主页 · 树与微风的树 🌲 - 小红书'],
  ['n11', '长沙海信广场摆摊中 ✨😌 - 小红书'],
  ['n12', '谁能看得出这是iWatch表带啊 - 小红书'],
  ['p14', '主页 · Alano | 原创首饰 - 小红书'],
  ['p15', '主页 · 小梨家 意已水晶 - 小红书'],
  ['s2', '欧泊 - 小红书搜索'],
  ['p16', '主页 · 浮丘Handmade - 小红书']
];
const seedInbox = {
  version: 1,
  items: draftTitles.map(([id, title], i) => ({
    id: 'draft-' + id,
    kind: title.startsWith('主页') ? 'profile' : 'page',
    title,
    href: 'https://www.xiaohongshu.com/explore/draft' + i,
    authorName: '',
    authorId: '',
    avatar: '',
    sweptAt: 1700000000000 + i * 60000
  })),
  dismissed: []
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: false,
    userDataDir: PROFILE,
    ignoreDefaultArgs: ['--disable-extensions', '--disable-component-extensions-with-background-pages'],
    defaultViewport: { width: 1280, height: 900 },
    args: ['--no-first-run', '--no-default-browser-check', '--enable-unsafe-extension-debugging'],
    protocolTimeout: 60000
  });
  const cdp = await browser.target().createCDPSession();
  const loaded = await cdp.send('Extensions.loadUnpacked', { path: EXT });
  const extId = loaded.id;
  await sleep(1200);

  const seedPage = async () => {
    const p = await browser.newPage();
    await p.evaluateOnNewDocument((b, i) => {
      window.chrome = {
        runtime: { id: 'ux-seed', getManifest: () => ({ version: '0.2.4' }), onMessage: { addListener: () => {} }, sendMessage: () => new Promise(() => {}) },
        storage: { local: { get: async k => (k === 'rednote.board.v1' ? { 'rednote.board.v1': b } : k === 'rednote.inbox.v1' ? { 'rednote.inbox.v1': i } : {}), set: async () => {} }, onChanged: { addListener: () => {} } },
        tabs: { create: () => {} }
      };
    }, seedBoard, seedInbox);
    return p;
  };

  // 1) 侧边栏（含 22 条草稿状态）
  const side = await seedPage();
  await side.setViewport({ width: 400, height: 900 });
  await side.goto(`chrome-extension://${extId}/sidepanel/sidepanel.html`, { waitUntil: 'load' });
  await sleep(400);
  await side.screenshot({ path: path.join(SHOTS, 'ux-sidepanel.png') });
  console.log('✓ 侧边栏截图');

  // 2) 管理页工作台
  const mgr = await browser.newPage();
  await mgr.evaluateOnNewDocument((b, i) => {
    window.chrome = {
      runtime: { id: 'ux-seed', getManifest: () => ({ version: '0.2.4' }), onMessage: { addListener: () => {} }, sendMessage: () => new Promise(() => {}) },
      storage: { local: { get: async k => (k === 'rednote.board.v1' ? { 'rednote.board.v1': b } : k === 'rednote.inbox.v1' ? { 'rednote.inbox.v1': i } : {}), set: async () => {} }, onChanged: { addListener: () => {} } },
      tabs: { create: () => {} }
    };
  }, seedBoard, seedInbox);
  await mgr.setViewport({ width: 1440, height: 900 });
  await mgr.goto(`chrome-extension://${extId}/manager/manager.html`, { waitUntil: 'load' });
  await sleep(400);
  await mgr.screenshot({ path: path.join(SHOTS, 'ux-manager-work.png') });
  console.log('✓ 工作台截图');

  // 3) 收纳箱视图
  await mgr.evaluate(() => document.querySelector('[data-inbox-tab]').click());
  await sleep(300);
  await mgr.screenshot({ path: path.join(SHOTS, 'ux-manager-inbox.png') });
  console.log('✓ 收纳箱截图');

  // 4) 展开一张草稿的收进红笺表单（浮层，不撑高网格行）
  await mgr.evaluate(() => {
    const card = document.querySelector('[data-inbox-item]');
    const btn = card.querySelector('[data-inbox-accept-open]');
    btn.click();
  });
  await sleep(300);
  await mgr.screenshot({ path: path.join(SHOTS, 'ux-inbox-form.png') });
  console.log('✓ 表单截图');
  await mgr.evaluate(() => { const b = document.querySelector('[data-inbox-form] .rn-modal__close'); if (b) b.click(); });
  await sleep(200);

  // 5) 阅读器
  const rd = await browser.newPage();
  await rd.evaluateOnNewDocument((b, i) => {
    window.chrome = {
      runtime: { id: 'ux-seed', getManifest: () => ({ version: '0.2.4' }), onMessage: { addListener: () => {} }, sendMessage: () => new Promise(() => {}) },
      storage: { local: { get: async k => (k === 'rednote.board.v1' ? { 'rednote.board.v1': b } : {}), set: async () => {} }, onChanged: { addListener: () => {} } },
      tabs: { create: () => {} }
    };
  }, seedBoard, seedInbox);
  await rd.setViewport({ width: 1280, height: 900 });
  await rd.goto(`chrome-extension://${extId}/reader/reader.html?note=n1`, { waitUntil: 'load' });
  await sleep(400);
  await rd.screenshot({ path: path.join(SHOTS, 'ux-reader.png') });
  console.log('✓ 阅读器截图');

  // 收集 UX 观察数据
  const metrics = await mgr.evaluate(() => ({
    cards: document.querySelectorAll('[data-inbox-item]').length,
    cardWidth: Math.round(document.querySelector('[data-inbox-item]').getBoundingClientRect().width),
    checkboxVisible: !!document.querySelector('.rn-inbox-check'),
    autoBtn: !!document.querySelector('[data-inbox-auto]'),
    segText: document.querySelector('.rn-seg') ? document.querySelector('.rn-seg').textContent : ''
  }));
  console.log('metrics:', JSON.stringify(metrics));
  const sideMetrics = await side.evaluate(() => ({
    toolbarButtons: [...document.querySelectorAll('.rn-toolbar > .rn-btn, .rn-toolbar button')].length,
    toolbarText: [...document.querySelectorAll('.rn-toolbar button, .rn-toolbar .rn-seg')].map(x => x.textContent.trim()).join(' | '),
    inboxChip: document.body.innerText.includes('收纳箱')
  }));
  console.log('side:', JSON.stringify(sideMetrics));

  await browser.close();
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
