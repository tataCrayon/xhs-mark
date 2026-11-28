/* 红笺 · 注入层两个入口的位置门禁（原型 prototype/inject.html 场景一 / 场景二）
 *
 * 用户截图的问题：真实详情页（没有 h1、正文区是一整块长文）上「收进红笺」会飘走；
 * 账号主页页头那排「关注」旁边根本没有入口。这一条把「入口贴在平台按钮旁边」
 * 变成会失败的断言：
 *
 *   1. 详情页：有「关注」按钮时，入口的包围盒紧邻它左边（不是文档里第一个同作者链接）；
 *   2. 详情页：正文后移（广告条插到上面）后，入口跟着重算，不会留在旧坐标上；
 *   3. 账号主页：页头「关注」左边出现入口（data-inline-anchor="profile"）；
 *   4. 主页：已收进的网格卡片显示实色对勾角标，未收进的显示笔画角标；
 *   5. 零对外请求、零未捕获错误。
 *
 * 用法：在本地构造的「小红书页面」上注入最小 chrome stub，再把构建好的
 * extension/content/placeholder.js 直接 addScriptTag 进去（打包产物是 IIFE，
 * 与真机里 chrome.scripting.executeScript 注入的是同一份）。
 * worker 的白名单字段由 stub 直接给，页面本身零对外请求。
 */
'use strict';

const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const BUNDLE = path.join(ROOT, 'extension', 'content', 'placeholder.js');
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

const NOTE_ID = '69d378d0000000001a02abf1';
const USER_ID = '5f1a2b3c4d5e6f708192a3b4';
const AVATAR = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

/* 真实详情页的形状：没有 h1，正文区是一整列块，作者行在「关注」旁边，正文后面还有评论区 */
const NOTE_HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>11月24日十二星座幸运水晶 - 小红书</title>
<style>body{margin:0;font-family:sans-serif}main{padding:24px;max-width:760px}
.byline{display:flex;align-items:center;gap:10px;margin:16px 0}
.byline a{display:inline-flex;align-items:center;gap:8px;color:#222;text-decoration:none}
.byline img{width:36px;height:36px;border-radius:50%}
.chip{height:32px;padding:0 14px;border-radius:999px;border:1px solid #ff2442;color:#ff2442;background:#fff}
.comments{margin-top:120px;padding:24px 0;border-top:1px solid #eee;color:#888}</style>
</head><body>
<nav style="padding:12px;border-bottom:1px solid #eee"><a href="/user/profile/222222222222222222222222">我</a></nav>
<main>
  <p class="title-block">11月24日十二星座幸运水晶</p>
  <div class="byline">
    <a href="/user/profile/${USER_ID}"><img src="${AVATAR}" width="36" height="36">山还是山-hyland水晶</a>
    <button class="chip" type="button">关注</button>
  </div>
  <p class="desc">十二星座幸运水晶#手串搭配 #共感佛珠 #星座分析</p>
  <div class="comments"><p>这是一片荒地，点击评论</p></div>
</main>
</body></html>`;

/* 账号主页：页头一排平台动作（关注 / 私信 / ···）+ 笔记网格（两张卡，一张已收进红笺） */
const PROFILE_ID = '5f1a2b3c4d5e6f708192a3b5';
const GRID_SAVED = '69d378d0000000001a02abf3';
const GRID_NEW = '69d378d0000000001a02abf4';
const PROFILE_HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>山还是山-hyland水晶 - 小红书</title>
<style>body{margin:0;font-family:sans-serif}
.header{display:flex;align-items:center;gap:16px;padding:32px 40px}
.header img{width:96px;height:96px;border-radius:50%}
.actions{display:flex;gap:10px;margin-left:24px}
.chip{height:36px;padding:0 16px;border-radius:999px;border:1px solid #ff2442;color:#ff2442;background:#fff}
.plain{height:36px;padding:0 16px;border-radius:999px;border:1px solid #ddd;background:#fff}
.grid{display:grid;grid-template-columns:repeat(2,300px);gap:20px;padding:0 40px 60px}
.card a{display:block;width:300px;height:400px;text-decoration:none;color:#222}
.card img{width:300px;height:360px;object-fit:cover;background:#eee}
</style>
</head><body>
<nav style="display:flex;gap:24px;padding:16px 40px;border-bottom:1px solid #eee">
  <a href="/explore">发现</a><a href="/follow">关注</a><a href="/me">我</a>
</nav>
<div class="header">
  <img src="${AVATAR}" alt="">
  <div><h2>山还是山-hyland水晶</h2><p>小红书号 shss6800 · IP属地 山东</p>
  <p>18 关注 106 粉丝 1136 获赞与收藏</p></div>
  <div class="actions">
    <button class="chip" type="button">关注</button>
    <button class="plain" type="button">私信</button>
    <button class="plain" type="button">···</button>
  </div>
</div>
<div class="grid">
  <article class="card"><a href="/explore/${GRID_SAVED}"><img src="${AVATAR}" alt=""><span>十二星座幸运 · 宝石</span></a></article>
  <article class="card"><a href="/explore/${GRID_NEW}"><img src="${AVATAR}" alt=""><span>爆闪紫谁不爱啊</span></a></article>
</div>
<!-- 页面要够长，滚动断言才有意义 -->
<div style="height:1400px"></div>
</body></html>`;

const seedBoard = {
  version: 1,
  domains: [{
    id: 'd1', name: '串珠领域', createdAt: 1, directions: [{
      id: 'r1', name: '做手链的', createdAt: 1, accounts: [
        { id: 'a1', name: '山还是山-hyland水晶', avatar: '', noteIds: [GRID_SAVED], createdAt: 1 }
      ]
    }]
  }],
  notes: {
    [GRID_SAVED]: {
      id: GRID_SAVED, title: '十二星座幸运 · 宝石', accountId: 'a1', accountName: '山还是山-hyland水晶',
      avatar: '', domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的',
      annotation: '', tags: [], savedAt: 100, tabTitle: '山还是山-hyland水晶 · 十二星座幸运 · 宝石',
      href: `https://www.xiaohongshu.com/explore/${GRID_SAVED}`
    }
  },
  lastPath: { domainId: 'd1', directionId: 'r1', label: '串珠领域 / 做手链的' }
};

const stubChrome = (fields) => `
window.chrome = {
  runtime: {
    id: 'anchor-test',
    getManifest: () => ({ version: '0.0.0' }),
    getURL: (p) => 'chrome-extension://anchor-test/' + p,
    onMessage: { addListener: () => {} },
    sendMessage: (message) => {
      if (message && message.type === 'rednote/read-page') return Promise.resolve({ ok: true, fields: window.__fields });
      if (message && message.type === 'rednote/get-board') return Promise.resolve({ ok: true, board: window.__board });
      return Promise.resolve({ ok: true });
    }
  },
  storage: {
    local: {
      get: (key) => {
        if (key === 'rednote.board.v1') return { 'rednote.board.v1': window.__board };
        return {};
      },
      set: () => {}
    },
    onChanged: { addListener: () => {} }
  },
  tabs: { query: async () => [], create: () => {}, update: async () => ({}) },
  windows: { update: async () => ({}) }
};
window.__fields = ${JSON.stringify(fields)};
window.__board = ${JSON.stringify(seedBoard)};
`;

/* 最差情况：详情页没有「关注」、没有 h1、连作者链接都没有（骨架 / 新版式）。
 * 入口必须退到标题那一行，而不是干脆没有 —— 用户明确要「详情笔记也有一个按钮」。 */
const BARE_HTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>紫水晶的一百种串法 - 小红书</title>
<style>body{margin:0;font-family:sans-serif}main{padding:32px;max-width:760px}
.t{font-size:20px;font-weight:600;margin-bottom:12px}</style>
</head><body>
<main>
  <div class="t">紫水晶的一百种串法</div>
  <p>纯文本详情页：没有任何平台动作按钮，也没有作者链接。</p>
</main>
</body></html>`;

const SHADOW = 'document.getElementById("rednote-root").shadowRoot';
/* 行内入口有两条渲染出口：嵌进平台那一行（#rednote-inline-root 的 Shadow）或浮层兜底（主 Shadow）。
   断言只关心「按钮在页面上长什么样、排在哪儿」，所以统一从这个 helper 里找。 */
const INLINE = `(() => {
  const main = document.getElementById('rednote-root');
  const slot = document.getElementById('rednote-inline-root');
  const roots = [slot && slot.shadowRoot, main && main.shadowRoot].filter(Boolean);
  const find = (sel) => { for (const r of roots) { const el = r.querySelector(sel); if (el) return el; } return null; };
  return { main, slot, roots, find, all: (sel) => roots.reduce((acc, r) => acc.concat([...r.querySelectorAll(sel)]), []) };
})()`;

async function openPage(browser, html, fields, urlPath, title) {
  const page = await browser.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', e => errors.push(e.message));
  /* 只记「扩展自己发出去的」：宿主页面的导航由本脚本用本地 HTML 满足，不算对外请求 */
  page.on('request', r => { if (!r.isNavigationRequest() || r.frame() !== page.mainFrame()) requests.push(r.url()); });
  await page.setViewport({ width: 1280, height: 900 });
  await page.setRequestInterception(true);
  page.on('request', req => {
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) {
      /* 被拦下来的导航请求在 puppeteer 里也算一次 request：记账时跳过它，否则「零对外请求」永远红 */
      requests.pop();
      req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
      return;
    }
    req.abort();
  });
  await page.evaluateOnNewDocument(stubChrome(fields));
  await page.goto('https://www.xiaohongshu.com' + urlPath, { waitUntil: 'load' });
  /* 与真机同一条路：打包产物是 IIFE，注入即挂载 */
  await page.addScriptTag({ content: fs.readFileSync(BUNDLE, 'utf8') });
  await page.waitForFunction(`!!document.getElementById('rednote-root') &&
    !!${SHADOW}.querySelector('.rn-fab')`, { timeout: 15000 });
  return { page, errors, requests, title };
}

(async () => {
  if (!fs.existsSync(CHROME)) { record('Chrome 可执行文件存在', false, CHROME); process.exit(1); }
  if (!fs.existsSync(BUNDLE)) { record('注入层打包产物存在', false, BUNDLE); process.exit(1); }

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files']
  });

  try {
    /* ---------- 场景一：详情页 ---------- */
    const note = await openPage(browser, NOTE_HTML, {
      id: NOTE_ID,
      author: { userId: USER_ID, nickname: '山还是山-hyland水晶', avatar: AVATAR },
      profile: null,
      avatar: AVATAR
    }, `/explore/${NOTE_ID}`);

    await note.page.waitForFunction(
      `${INLINE}.find('[data-inline-anchor="note"]') !== null`, { timeout: 15000 });
    const placed = await note.page.evaluate(`(() => {
      const api = ${INLINE};
      const inline = api.find('[data-inline-anchor="note"]');
      const follow = document.querySelector('.byline .chip');
      const name = document.querySelector('.byline a');
      const host = document.getElementById('rednote-inline-root');
      const i = inline.getBoundingClientRect();
      const f = follow.getBoundingClientRect();
      const n = name.getBoundingClientRect();
      return {
        text: inline.textContent.trim(),
        position: getComputedStyle(inline).position,
        parenTag: host ? host.parentElement.tagName + '.' + host.parentElement.className : '',
        beforeFollow: host ? host.nextElementSibling === follow : false,
        iTop: i.top, iRight: i.right, fTop: f.top, fLeft: f.left,
        nameRight: n.right,
        gap: f.left - i.right,
        overlapName: n.right > i.left,
        rowHeight: Math.round(document.querySelector('.byline').getBoundingClientRect().height),
        followHeight: Math.round(f.height)
      };
    })()`);
    record('详情页：入口嵌进作者行（不是浮层），就在平台「关注」左边、不压头像与昵称',
      placed.text === '收进红笺' && placed.position === 'static' &&
      placed.parenTag === 'DIV.byline' && placed.beforeFollow &&
      Math.abs(placed.iTop - placed.fTop) < 8 &&
      placed.gap >= 4 && placed.gap <= 24 && !placed.overlapName &&
      /* 嵌进去不能把作者行撑高：行高仍由平台「关注」决定 */
      placed.rowHeight <= placed.followHeight + 8,
      JSON.stringify(placed));

    /* 原型作者行第三个入口「收藏这个账号」（data-account-save）：笔记页也要有，
       排在主入口左边、同高，点开的是「只收账号」的面板 —— 不写这条笔记、不改标题。 */
    const accountEntry = await note.page.evaluate(`(() => {
      const api = ${INLINE};
      const main = api.find('[data-inline-anchor="note"]');
      const acc = api.find('[data-inline-anchor="account"]');
      if (!acc) return { found: false };
      const a = acc.getBoundingClientRect();
      const m = main.getBoundingClientRect();
      return {
        found: true, text: acc.textContent.trim(),
        sameRow: Math.abs(a.top - m.top) < 8, leftOfMain: a.right <= m.left + 1,
        gap: m.left - a.right, position: getComputedStyle(acc).position
      };
    })()`);
    record('详情页作者行第三个入口「收藏这个账号」在主入口左边、同一行、同为嵌入态（原型 data-account-save）',
      accountEntry.found && accountEntry.text === '收藏这个账号' && accountEntry.sameRow &&
      accountEntry.leftOfMain && accountEntry.gap >= 4 && accountEntry.gap <= 24 &&
      accountEntry.position === 'static',
      JSON.stringify(accountEntry));

    /* 点它：面板标题换成这个账号，且没有「收藏后的标签页标题」/「标识」两段（账号不做这两件事） */
    await note.page.evaluate(`(() => {
      const acc = ${INLINE}.find('[data-inline-anchor="account"]');
      acc.click();
    })()`);
    await note.page.waitForFunction(`(() => {
      const s = ${SHADOW};
      const panel = s.querySelector('.rn-capture');
      return !!panel && panel.textContent.includes('只收这个账号本身');
    })()`, { timeout: 8000 });
    const accountPanel = await note.page.evaluate(`(() => {
      const s = ${SHADOW};
      const panel = s.querySelector('.rn-capture');
      return {
        title: (panel.querySelector('.rn-capture__title') || {}).textContent || '',
        meta: (panel.querySelector('.rn-capture__meta') || {}).textContent || '',
        titleSection: panel.textContent.includes('收藏后的标签页标题'),
        starSection: panel.textContent.includes('标识'),
        noteSection: panel.textContent.includes('给这个账号写的备注'),
        submit: (panel.querySelector('.rn-capture__foot .rn-btn:last-child') || {}).textContent || '',
        box: (() => { const b = panel.getBoundingClientRect(); return { x: Math.round(b.x), w: Math.round(b.width), h: Math.round(b.height) }; })(),
        layer: !!s.querySelector('.rn-capture-layer'),
        scrim: !!s.querySelector('.rn-capture__scrim'),
        cols: panel.querySelectorAll('.rn-capture__col').length,
        vw: window.innerWidth, vh: window.innerHeight
      };
    })()`);
    record('「收藏这个账号」开的是只收账号的面板（无标签页标题/标识段，按钮写「收藏账号」）',
      accountPanel.title === '山还是山-hyland水晶' && accountPanel.meta.includes('不写这条笔记') &&
      !accountPanel.titleSection && !accountPanel.starSection && accountPanel.noteSection &&
      accountPanel.submit === '收藏账号',
      JSON.stringify(accountPanel));
    /* 2026-11-24 用户两次反馈：先「太小」，再「做成弹窗放到中间来吧，做大些，现在用户体验不好」。
       断言压住三件事：带遮罩的居中弹窗（水平居中 ±2px）、够大（1280 视口下 >= 720 宽）、
       分成两栏排版（左：是谁 / 标题 / 批注，右：归到哪里），且不溢出视口。 */
    record('收藏面板是居中弹窗：带遮罩、水平居中、宽屏下两栏且不小于 720px',
      accountPanel.layer && accountPanel.scrim && accountPanel.cols === 2 &&
      accountPanel.box.w >= 720 && accountPanel.box.h > 0 &&
      Math.abs(accountPanel.box.x + accountPanel.box.w / 2 - accountPanel.vw / 2) <= 2 &&
      accountPanel.box.w <= accountPanel.vw - 32 && accountPanel.box.h <= accountPanel.vh - 32,
      JSON.stringify(accountPanel));

    /* 点遮罩 = 取消：弹窗外面点一下要能关，不然遮罩只剩挡视线 */
    await note.page.evaluate(`(() => {
      const scrim = ${SHADOW}.querySelector('.rn-capture__scrim');
      scrim.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    })()`);
    await note.page.waitForFunction(`${SHADOW}.querySelector('.rn-capture') === null`, { timeout: 8000 });
    record('点遮罩关闭收藏弹窗', true, '');

    /* 重新打开，后续断言继续用同一套入口路径 */
    await note.page.evaluate(`(() => {
      const acc = ${INLINE}.find('[data-inline-anchor="account"]');
      acc.click();
    })()`);
    await note.page.waitForFunction(`${SHADOW}.querySelector('.rn-capture') !== null`, { timeout: 8000 });

    await note.page.evaluate(`(() => {
      const foot = ${SHADOW}.querySelector('.rn-capture__foot');
      foot.querySelector('.rn-btn--quiet').click();
    })()`);
    await note.page.waitForFunction(`${SHADOW}.querySelector('.rn-capture') === null`, { timeout: 8000 });

    /* 正文后移：广告条插到作者行上面 —— 入口必须跟着重算，而不是留在旧坐标 */
    const before = await note.page.evaluate(`${INLINE}.find('[data-inline-anchor="note"]').getBoundingClientRect().top`);
    await note.page.evaluate(() => {
      const ad = document.createElement('div');
      ad.id = 'ad-banner';
      ad.style.cssText = 'height:120px;background:#f6f6f6';
      document.querySelector('main').prepend(ad);
    });
    await note.page.waitForFunction(`(() => {
      const el = ${INLINE}.find('[data-inline-anchor="note"]');
      return el && el.getBoundingClientRect().top > ${before} + 100;
    })()`, { timeout: 8000 });
    const after = await note.page.evaluate(`(() => {
      const api = ${INLINE};
      const inline = api.find('[data-inline-anchor="note"]');
      const follow = document.querySelector('.byline .chip');
      return {
        iTop: inline.getBoundingClientRect().top,
        fTop: follow.getBoundingClientRect().top,
        gap: follow.getBoundingClientRect().left - inline.getBoundingClientRect().right,
        position: getComputedStyle(inline).position
      };
    })()`);
    record('详情页：正文被顶下去 120px 后入口跟着平台那一行走（嵌入态，不需要重算坐标）',
      Math.abs(after.iTop - after.fTop) < 8 && after.gap >= 4 && after.gap <= 24 &&
      after.position === 'static',
      `前 ${Math.round(before)} → 后 ${Math.round(after.iTop)}（关注 ${Math.round(after.fTop)}）`);

    /* favicon.ico 是 Chrome 自己去要的站点图标（这一页是本脚本搭的），与产品代码无关 */
    const noteForeign = note.requests.filter(u => !u.endsWith('/favicon.ico'));
    record('详情页：除浏览器自己取的 favicon 外零对外请求、无未捕获错误',
      noteForeign.length === 0 && note.errors.length === 0,
      `${noteForeign.length} 个请求 ${JSON.stringify(noteForeign)} / ${note.errors.join('；') || '无错误'}`);
    await note.page.close();

    /* ---------- 场景二：账号主页 ---------- */
    const profile = await openPage(browser, PROFILE_HTML, {
      id: PROFILE_ID,
      author: null,
      profile: {
        nickname: '山还是山-hyland水晶', redId: 'shss6800', ipLocation: '山东',
        desc: '天然水晶｜原创设计', stats: { follows: '18', fans: '106', likes: '1136' }
      },
      avatar: AVATAR
    }, `/user/profile/${PROFILE_ID}`);

    await profile.page.waitForFunction(
      `${INLINE}.find('[data-inline-anchor="profile"]') !== null`, { timeout: 15000 });
    const head = await profile.page.evaluate(`(() => {
      const inline = ${INLINE}.find('[data-inline-anchor="profile"]');
      const follow = document.querySelector('.header .chip');
      const i = inline.getBoundingClientRect();
      const f = follow.getBoundingClientRect();
      return {
        text: inline.textContent.trim(), gap: f.left - i.right,
        sameRow: Math.abs(i.top - f.top) < 16,
        inHeader: i.top < 200, position: getComputedStyle(inline).position
      };
    })()`);
    record('账号主页：页头「关注」左边出现「收进红笺」',
      head.text === '收进红笺' && head.gap >= 4 && head.gap <= 24 && head.sameRow && head.inHeader,
      JSON.stringify(head));

    /* 导航里也有一个「关注」页签：入口必须贴页头那个，不能浮到页面顶部 */
    const headTop = await profile.page.evaluate(`(() => {
      const inline = ${INLINE}.find('[data-inline-anchor="profile"]');
      const follow = document.querySelector('.header .chip');
      const navFollow = [...document.querySelectorAll('nav a')].find(a => a.textContent.trim() === '关注');
      return {
        iTop: inline.getBoundingClientRect().top,
        headerTop: follow.getBoundingClientRect().top,
        navTop: navFollow ? navFollow.getBoundingClientRect().top : -1
      };
    })()`);
    record('主页：导航里也有「关注」页签时，入口仍贴页头那个而不是页面顶部',
      Math.abs(headTop.iTop - headTop.headerTop) < 16 && headTop.iTop > headTop.navTop + 20,
      JSON.stringify(headTop));

    /* 往下滚，让页头出视口：入口必须跟着收起，不能夹在页面顶部浮着 */
    await profile.page.evaluate(() => window.scrollTo(0, 900));
    await profile.page.waitForFunction(`(() => {
      const el = ${INLINE}.find('[data-inline-anchor="profile"]');
      if (!el) return true;
      const box = el.getBoundingClientRect();
      return box.bottom < 0 || box.top > window.innerHeight;
    })()`, { timeout: 8000 });
    const afterScroll = await profile.page.evaluate(`(() => {
      const el = ${INLINE}.find('[data-inline-anchor="profile"]');
      const box = el ? el.getBoundingClientRect() : null;
      return {
        gone: !box || box.bottom < 0 || box.top > window.innerHeight,
        top: box ? Math.round(box.top) : null,
        scrollY: Math.round(window.scrollY)
      };
    })()`);
    record('主页：页头滚出视口后入口跟着那一行一起滚出去（不再夹在顶部浮着）',
      afterScroll.gone && afterScroll.scrollY > 500, JSON.stringify(afterScroll));
    await profile.page.evaluate(() => window.scrollTo(0, 0));
    await profile.page.waitForFunction(
      `${INLINE}.find('[data-inline-anchor="profile"]') !== null`, { timeout: 8000 });

    const style = await profile.page.evaluate(`(() => {
      const inline = ${INLINE}.find('[data-inline-anchor="profile"]');
      const follow = document.querySelector('.header .chip');
      const cs = getComputedStyle(inline);
      const fs = getComputedStyle(follow);
      return {
        height: Math.round(inline.getBoundingClientRect().height),
        followHeight: Math.round(follow.getBoundingClientRect().height),
        radius: cs.borderRadius, followRadius: fs.borderRadius,
        border: cs.borderColor, followBorder: fs.borderColor,
        bg: cs.backgroundColor, shadow: cs.boxShadow
      };
    })()`);
    record('主页：入口与平台「关注」同款描边药丸（同高、全圆角、同描边色、无阴影）',
      Math.abs(style.height - style.followHeight) <= 4 && style.radius === style.followRadius &&
      style.border === style.followBorder && style.shadow === 'none',
      JSON.stringify(style));

    const chips = await profile.page.evaluate(`(() => {
      const s = ${SHADOW};
      const all = [...s.querySelectorAll('.rn-gridchip')];
      return {
        count: all.length,
        on: all.filter(c => c.classList.contains('is-on')).length,
        onLabel: (all.find(c => c.classList.contains('is-on')) || {}).getAttribute
          ? all.find(c => c.classList.contains('is-on')).getAttribute('aria-label') : ''
      };
    })()`);
    await profile.page.waitForFunction(
      `${SHADOW}.querySelectorAll('.rn-gridchip').length === 2`, { timeout: 8000 });
    record('账号主页：网格角标两条都在，已收进的那条是实色对勾',
      chips.count === 2 && chips.on === 1 && chips.onLabel.includes('已收进红笺'),
      JSON.stringify(chips));

    const profileForeign = profile.requests.filter(u => !u.endsWith('/favicon.ico'));
    record('账号主页：除浏览器自己取的 favicon 外零对外请求、无未捕获错误',
      profileForeign.length === 0 && profile.errors.length === 0,
      `${profileForeign.length} 个请求 ${JSON.stringify(profileForeign)} / ${profile.errors.join('；') || '无错误'}`);
    await profile.page.close();

    /* ---------- 最差情况：详情页没有任何平台按钮 ---------- */
    const bare = await openPage(browser, BARE_HTML, {
      id: NOTE_ID, author: null, profile: null, avatar: ''
    }, `/explore/${NOTE_ID}`);
    await bare.page.waitForFunction(
      `${INLINE}.find('[data-inline-anchor="note"]') !== null`, { timeout: 15000 });
    const bareBox = await bare.page.evaluate(`(() => {
      const inline = ${INLINE}.find('[data-inline-anchor="note"]');
      const title = document.querySelector('.t');
      const i = inline.getBoundingClientRect();
      const t = title.getBoundingClientRect();
      return {
        text: inline.textContent.trim(), iTop: Math.round(i.top),
        tTop: Math.round(t.top), tBottom: Math.round(t.bottom),
        // 浮层兜底时整行（.rn-inline-float）是 fixed，按钮在行里排：看按钮本身或它所在那一行
        position: getComputedStyle(inline.closest('.rn-inline-float') || inline).position,
        embedHost: !!document.getElementById('rednote-inline-root')
      };
    })()`);
    record('详情页没有任何平台按钮时仍挂标题那一行，且退回浮层兜底（fixed，不硬塞进普通块）',
      bareBox.text === '收进红笺' && bareBox.iTop >= bareBox.tTop - 8 && bareBox.iTop <= bareBox.tBottom + 8 &&
      bareBox.position === 'fixed' && !bareBox.embedHost,
      JSON.stringify(bareBox));
    await bare.page.close();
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
