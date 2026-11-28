/* 红笺 · 真机端到端闭环验收
 *
 * 在独立临时 profile 里用 CDP 把 extension/ 装进 Chrome 157 正式版，然后跑一遍
 * 完整闭环：笔记页 content script 自动注入 → MAIN world 白名单读取 → 身份默认识别
 * → 一步更正 → 收藏 → worker 落库 + 标签页标题改写 → 侧边栏树与标题 signature
 * → 路由切到首页后注入层自动收起。
 *
 * ★ 合规：所有 xiaohongshu.com 请求在 CDP Fetch 层被 request.respond() 用**本地构造的
 *   HTML** 满足，没有任何真实网络往返；页面里的头像也是 data: URL。
 *   本脚本不访问任何真实平台页面、不读取用户 Cookie / 登录态、不碰用户日常 profile。
 *
 * 依赖：puppeteer-core（NODE_PATH）、CHROME_PATH。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE = path.join(ROOT, '.workbuddy', 'tmp-live-flow');
const SHOT_CAPTURE = path.join(ROOT, '.workbuddy', 'live-flow-capture.png');
const SHOT_NOTE = path.join(ROOT, '.workbuddy', 'live-flow-note.png');
const SHOT_PANEL = path.join(ROOT, '.workbuddy', 'live-flow-panel.png');
const SHOT_STEP2 = path.join(ROOT, '.workbuddy', 'live-flow-step2.png');

const NOTE_ID = '69d378d0000000001a02abf1';
const NOTE2_ID = '79d378d0000000001b02abf2';
const EXPECTED_TITLE2 = '花扑HUAPU · 第二页 暖色的叠戴灵感';
const USER_ID = '5f1a2b3c4d5e6f708192a3b4';
const AVATAR = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const HOST_URL = `https://www.xiaohongshu.com/explore/${NOTE_ID}`;
const EXPECTED_TITLE = '蓝调小铺 · 安静的蓝调色 淡淡的天空蓝';

const SIM_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>安静的蓝调色 淡淡的天空蓝 - 小红书</title>
<script>
window.__INITIAL_STATE__ = {
  note: { noteDetailMap: {
    "aaaaaaaaaaaaaaaaaaaaaaaa": { note: { user: { userId: "111111111111111111111111", nickname: "别的笔记作者", avatar: "x" } } },
    "${NOTE_ID}": { note: {
      title: "不该内联的标题", desc: "蓝晶是雾蓝色的，配 0.3mm 的银线刚好。", imageList: [{url:"https://img.example.invalid/cover.jpg"}], atUserList: [{name:"别人"}],
      user: { userId: "${USER_ID}", nickname: "花扑HUAPU", avatar: "${AVATAR}", xsecToken: "会话类参数绝不回传" }
    }, comments: {}, widgets: {}, seoRobots: {} }
  } },
  user: { userInfo: { userId: "登录用户", nickname: "我", redId: "登录态绝不读" },
    userPageData: { _rawValue: { basicInfo: { nickname: "花扑HUAPU", redId: "huapu", ipLocation: "山东", desc: "做手链的" } } } },
  global: { appSettings: { secret: "绝不读" } }
};
</script>
<style>body{margin:0;font-family:sans-serif;background:#fff;color:#222}
nav{padding:12px;border-bottom:1px solid #eee}main{padding:24px;max-width:760px}
h1{font-size:22px}.byline{margin:16px 0}.byline a{display:inline-flex;align-items:center;gap:8px;text-decoration:none;color:#222}
.byline img{width:36px;height:36px;border-radius:50%;background:#ddd}</style>
</head><body>
<nav><a href="/user/profile/222222222222222222222222">我</a></nav>
<!-- 两个同作者诱饵：真机踩过坑 —— 浮层/推荐流里也有链到同一个主页的链接，
     全文档取第一个会把行内入口带到浮层中间。门禁要求锚点永远选中详情栏作者行。 -->
<aside style="position:fixed;left:24px;top:520px">
  <a href="/user/profile/${USER_ID}">花扑HUAPU 的订阅浮层入口（诱饵·远处）</a>
</aside>
<aside style="position:fixed;left:1000px;top:12px">
  <a href="/user/profile/${USER_ID}">花扑HUAPU 的推荐栏入口（诱饵·同高不同列）</a>
</aside>
<main>
  <h1>安静的蓝调色 淡淡的天空蓝</h1>
  <div class="byline"><a href="/user/profile/${USER_ID}"><img src="${AVATAR}" width="36" height="36">花扑HUAPU</a></div>
  <p class="desc">蓝晶是雾蓝色的，配 0.3mm 的银线刚好，线留 2cm 余量绕两圈。</p>
  <span class="time">2026-09-14 发布 · 山东</span>
</main>
</body></html>`;

const SIM2_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>第二页 暖色的叠戴灵感 - 小红书</title>
<script>
window.__INITIAL_STATE__ = {
  note: { noteDetailMap: {
    "79d378d0000000001b02abf2": { note: {
      title: "不该被读取的第二页标题", user: { userId: "5f1a2b3c4d5e6f708192a3b4", nickname: "花扑HUAPU", avatar: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" } },
      comments: {}, widgets: {}, seoRobots: {} }
  } },
  user: { userInfo: { userId: "登录用户", nickname: "我" } }
};
</script>
<style>body{margin:0;font-family:sans-serif}main{padding:24px;max-width:760px}h1{font-size:22px}
.byline a{display:inline-flex;gap:8px;color:#222;text-decoration:none}</style>
</head><body>
<main>
  <h1>第二页 暖色的叠戴灵感</h1>
  <div class="byline"><a href="/user/profile/5f1a2b3c4d5e6f708192a3b4"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="36" height="36">花扑HUAPU</a></div>
  <p>第二条本地构造的模拟笔记，用来验收一键归纳打开中的页面。</p>
</main>
</body></html>`;

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? ' — ' + detail : ''}`);
};
const info = (name, value) => console.log(`INFO  ${name}${value !== undefined ? ' — ' + value : ''}`);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 在 Shadow DOM 里做一次点击 / 输入，走 React 的合成事件 */
const SHADOW = 'document.getElementById("rednote-root").shadowRoot';

(async () => {
  let browser = null;
  try {
    check('Chrome 可执行文件存在', fs.existsSync(CHROME), CHROME);
    fs.rmSync(PROFILE, { recursive: true, force: true });
    browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: false,
      userDataDir: PROFILE,
      ignoreDefaultArgs: ['--disable-extensions', '--disable-component-extensions-with-background-pages'],
      defaultViewport: { width: 1280, height: 900 },
      args: ['--no-first-run', '--no-default-browser-check', '--enable-unsafe-extension-debugging']
    });

    const cdp = await browser.target().createCDPSession();
    const loaded = await cdp.send('Extensions.loadUnpacked', { path: EXT });
    const extId = loaded.id;
    check('CDP 装载扩展成功', !!extId, extId);
    await sleep(1200);

    // ---- 模拟笔记页：所有平台请求在 CDP 层用本地 HTML 满足 ----
    const notePage = await browser.newPage();
    const netRequests = [];
    const pageErrors = [];
    notePage.on('request', r => netRequests.push(r.url()));
    notePage.on('pageerror', e => pageErrors.push(String(e)));
    await notePage.setRequestInterception(true);
    notePage.on('request', req => {
      if (req.url().startsWith('https://www.xiaohongshu.com/')) {
        const body = req.url().includes(NOTE2_ID) ? SIM2_HTML : SIM_HTML;
        req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body });
      } else {
        req.abort();
      }
    });

    await notePage.goto(HOST_URL, { waitUntil: 'load', timeout: 20000 });
    await notePage.waitForFunction(
      `!!document.getElementById('rednote-root')`, { timeout: 15000 }
    );
    check('content script 自动注入并挂上 Shadow DOM', true);

    // 骨架态 → 最终身份态（worker MAIN world 读取必须真的返回字段）
    await notePage.waitForFunction(
      `(() => { const s = document.getElementById('rednote-root').shadowRoot; return s && s.textContent.includes('收藏到红笺'); })()`,
      { timeout: 15000 }
    );
    const fab = await notePage.evaluate(`${SHADOW}.querySelector('.rn-fab').textContent.trim()`);
    check('身份识别没有卡在骨架态', fab.includes('收藏到红笺'), fab);

    // Shadow DOM 里 :root 不匹配任何元素，令牌必须挂在 .rn-root 上才算真的生效
    const styleProbe = await notePage.evaluate(`(() => {
      const s = ${SHADOW};
      const sheet = s.getElementById('rednote-sheet');
      const cs = getComputedStyle(s.querySelector('.rn-fab'));
      return { sheetLen: sheet ? sheet.textContent.length : 0, bg: cs.backgroundColor, radius: cs.borderRadius };
    })()`);
    info('Shadow DOM 样式探针', JSON.stringify(styleProbe));
    check('Shadow DOM 样式表已注入且设计令牌真的生效',
      styleProbe.sheetLen > 5000 && styleProbe.bg !== 'rgba(0, 0, 0, 0)' && styleProbe.radius !== '0px');

    // ---- 打开面板，读默认识别结果与标题预览 ----
    await notePage.evaluate(`${SHADOW}.querySelector('.rn-fab').click()`);
    await notePage.waitForFunction(`${SHADOW}.querySelector('.rn-capture') !== null`, { timeout: 8000 });
    const panel = await notePage.evaluate(`(() => {
      const s = ${SHADOW};
      const t = el => el ? el.textContent.trim() : '';
      return {
        name: t(s.querySelector('.rn-identity__name')),
        badge: t(s.querySelector('.rn-identity__badge')),
        noteTitle: t(s.querySelector('.rn-capture__title')),
        preview: t(s.querySelector('[data-title-preview]')),
        head: t(s.querySelector('.rn-capture__meta'))
      };
    })()`);
    info('面板初始状态', JSON.stringify(panel));
    check('默认识别到当前笔记作者（不是登录用户「我」）', panel.name === '花扑HUAPU', panel.name);
    check('身份态标为「按当前页面」', panel.badge === '按当前页面', panel.badge);
    check('面板头部限定当前详情栏这条笔记', panel.head.includes('推荐流不算'), panel.head);
    check('标题预览用识别到的账号', panel.preview === '花扑HUAPU · 安静的蓝调色 淡淡的天空蓝', panel.preview);

    /* 真机笔记页作者行现在有两个入口：主入口「收进红笺」+ 原型里的第三个动作
       「收藏这个账号」（只收账号，不写这条笔记）。主入口仍然只有一颗。 */
    const inlineCount = await notePage.evaluate(`(() => {
      const s = ${SHADOW};
      return {
        total: s.querySelectorAll('.rn-inline').length,
        main: s.querySelectorAll('[data-inline-anchor="note"], [data-inline-anchor="profile"]').length,
        account: s.querySelectorAll('[data-inline-anchor="account"]').length
      };
    })()`);
    check('作者行内小按钮作为主入口已挂载（主入口一颗 + 「收藏这个账号」一颗）',
      inlineCount.main === 1, JSON.stringify(inlineCount));

    // 锚点必须选中详情栏作者行：两个同作者诱饵（远处浮层 / 同高不同列）都不能把它带偏
    const anchorBox = await notePage.evaluate(`(() => {
      const inline = ${SHADOW}.querySelector('[data-inline-anchor="note"], [data-inline-anchor="profile"]');
      const byline = document.querySelector('.byline a');
      if (!inline || !byline) return null;
      const i = inline.getBoundingClientRect();
      const b = byline.getBoundingClientRect();
      return { iTop: i.top, iLeft: i.left, iRight: i.right, bTop: b.top, bLeft: b.left, bRight: b.right, viewport: window.innerWidth };
    })()`);
    info('行内入口锚点盒', JSON.stringify(anchorBox));
    check('行内入口锚在详情栏作者行旁，不被同作者诱饵链接带偏',
      !!anchorBox && Math.abs(anchorBox.iTop - anchorBox.bTop) < 80 &&
      anchorBox.iLeft >= anchorBox.bLeft && anchorBox.iLeft - anchorBox.bRight < 200 &&
      anchorBox.iRight <= anchorBox.viewport - 8,
      JSON.stringify(anchorBox));

    // 融入样式：描边药丸（全圆角、平台级高度、真的有红描边），不是浮在页面上的浮层件
    const inlineStyle = await notePage.evaluate(`(() => {
      const el = ${SHADOW}.querySelector('[data-inline-anchor="note"], [data-inline-anchor="profile"]');
      const cs = getComputedStyle(el);
      return { radius: cs.borderRadius, height: cs.height, border: cs.borderColor };
    })()`);
    check('行内入口长得像平台自己的描边药丸（全圆角 + 贴身高度 + 实色描边）',
      inlineStyle.radius === '999px' && parseFloat(inlineStyle.height) <= 36 &&
      inlineStyle.border !== 'rgba(0, 0, 0, 0)',
      JSON.stringify(inlineStyle));

    await notePage.screenshot({ path: SHOT_CAPTURE });
    check('收藏面板展开截图已产出', fs.existsSync(SHOT_CAPTURE), SHOT_CAPTURE);

    // ---- 一步更正：标题预览必须跟着改 ----
    await notePage.evaluate(`(() => {
      const s = ${SHADOW};
      const btns = [...s.querySelectorAll('button')];
      btns.find(b => b.textContent.includes('不是这个账号')).click();
    })()`);
    await notePage.waitForFunction(`${SHADOW}.querySelector('#rn-identity-input') !== null`, { timeout: 8000 });
    await notePage.evaluate(`(() => {
      const s = ${SHADOW};
      const input = s.querySelector('#rn-identity-input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '蓝调小铺');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await notePage.waitForFunction(`${SHADOW}.querySelector('#rn-identity-input').value === '蓝调小铺'`, { timeout: 8000 });
    await notePage.evaluate(`(() => {
      const s = ${SHADOW};
      [...s.querySelectorAll('button')].find(b => b.textContent.trim() === '用这个').click();
    })()`);
    await notePage.waitForFunction(
      `${SHADOW}.querySelector('[data-title-preview]').textContent.includes('蓝调小铺')`,
      { timeout: 8000 }
    );
    const previewAfter = await notePage.evaluate(`${SHADOW}.querySelector('[data-title-preview]').textContent.trim()`);
    check('更正账号后标题预览跟着改', previewAfter === EXPECTED_TITLE, previewAfter);

    // ---- 两步式（2026-11-25）：第 1 步写账号备注，第 2 步看整条笔记，归属锁在这个号下面 ----
    const sizeOf = `(() => { const r = ${SHADOW}.querySelector('.rn-capture').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })()`;
    const box1 = await notePage.evaluate(sizeOf);
    await notePage.evaluate(`(() => {
      const s = ${SHADOW};
      const ta = s.querySelector('#rn-account-remark');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '配色值得长期跟');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await notePage.waitForFunction(`${SHADOW}.querySelector('#rn-account-remark').value === '配色值得长期跟'`, { timeout: 8000 });
    await notePage.evaluate(`${SHADOW}.querySelector('[data-step-next]').click()`);
    await notePage.waitForFunction(`!${SHADOW}.querySelector('[data-step="note"]').hidden`, { timeout: 8000 });
    const step2 = await notePage.evaluate(`(() => {
      const s = ${SHADOW};
      const pane = s.querySelector('[data-step="note"]');
      return {
        accountHidden: s.querySelector('[data-step="account"]').hidden,
        radios: pane.querySelectorAll('input[type="radio"]').length,
        // 归属只在底栏念一次（不在右栏重复）
        path: (s.querySelector('[data-note-path]') || {}).textContent || '',
        body: (pane.querySelector('[data-note-body]') || {}).textContent || '',
        cover: (() => { const c = pane.querySelector('.rn-notedetail__cover'); return c ? Math.round(c.getBoundingClientRect().width) : 0; })()
      };
    })()`);
    const box2 = await notePage.evaluate(sizeOf);
    info('两步盒子尺寸', JSON.stringify({ box1, box2 }));
    check('两步是同一只盒子（宽高都不变）', box1[0] === box2[0] && box1[1] === box2[1], JSON.stringify({ box1, box2 }));
    check('第 2 步没有位置单选，归属锁在更正后的这个号下面',
      step2.accountHidden && step2.radios === 0 && step2.path.endsWith('/ 蓝调小铺'), JSON.stringify(step2));
    check('第 2 步的笔记详情是整段正文 + 大封面',
      step2.body.includes('蓝晶是雾蓝色的') && step2.cover >= 160, JSON.stringify(step2));
    await notePage.screenshot({ path: SHOT_STEP2 });

    // ---- 收藏 → 落库 + 标题改写 + 回执 ----
    await notePage.evaluate(`(() => {
      const s = ${SHADOW};
      const foot = s.querySelectorAll('.rn-capture__foot .rn-btn');
      foot[foot.length - 1].click();
    })()`);
    // 等 React 收到 ACK 并更新 UI，避免只等标题造成的竞态
    await notePage.waitForFunction(`(() => {
      const s = document.getElementById('rednote-root').shadowRoot;
      const fab = s && s.querySelector('.rn-fab');
      return fab && fab.textContent.includes('已收进红笺') && document.title.includes('蓝调小铺');
    })()`, { timeout: 20000 });
    const after = await notePage.evaluate(`(() => {
      const s = ${SHADOW};
      return {
        title: document.title,
        fab: s.querySelector('.rn-fab').textContent.trim(),
        toast: s.querySelector('.rn-toast') ? s.querySelector('.rn-toast').textContent.trim() : ''
      };
    })()`);
    info('收藏后', JSON.stringify(after));
    check('标签页标题真的被改写', after.title === EXPECTED_TITLE, after.title);
    check('FAB 切成「已收进红笺」', after.fab.includes('已收进红笺'), after.fab);
    check('Toast 给出标题回执与「去整理」', after.toast.includes('标签页标题') && after.toast.includes('去整理'));

    await notePage.screenshot({ path: SHOT_NOTE });
    check('笔记页闭环截图已产出', fs.existsSync(SHOT_NOTE), SHOT_NOTE);

    // ---- 侧边栏：树 + 标题 signature ----
    const panelUrl = `chrome-extension://${extId}/sidepanel/sidepanel.html`;
    const side = await browser.newPage();
    const sideErrors = [];
    side.on('pageerror', e => sideErrors.push(String(e)));
    await side.goto(panelUrl, { waitUntil: 'load', timeout: 15000 });
    await side.waitForFunction(`document.body.innerText.includes('安静的蓝调色')`, { timeout: 15000 });
    const boardView = await side.evaluate(`(() => {
      const t = document.body.innerText.replace(/\\s+/g, ' ').trim();
      const sig = document.querySelector('[data-title-signature]');
      return { text: t.slice(0, 400), signature: sig ? sig.textContent.trim() : '' };
    })()`);
    info('侧边栏正文', boardView.text);
    check('侧边栏树里出现这条笔记', boardView.text.includes('安静的蓝调色'));
    check('侧边栏显示更正后的账号', boardView.text.includes('蓝调小铺'));
    check('侧边栏显示「1 篇 · 1 个账号」', boardView.text.includes('1 篇') && boardView.text.includes('1 个账号'));
    check('侧边栏无未捕获错误', sideErrors.length === 0, sideErrors.join(' | ') || '0 个');

    // 选中笔记后出现标题 signature
    await side.evaluate(`(() => {
      const b = [...document.querySelectorAll('.rn-node--note')].find(x => x.textContent.includes('安静的蓝调色'));
      if (b) b.click();
    })()`);
    await side.waitForFunction(`!!document.querySelector('[data-title-signature]')`, { timeout: 8000 });
    const signature = await side.evaluate(`document.querySelector('[data-title-signature]').textContent.trim()`);
    check('选中笔记显示标签页标题 signature', signature === EXPECTED_TITLE, signature);

    // ---- 本地存储白名单核验 ----
    const stored = await side.evaluate(`chrome.storage.local.get('rednote.board.v1')`);
    const raw = JSON.stringify(stored || {});
    const note = stored && stored['rednote.board.v1'] && stored['rednote.board.v1'].notes[NOTE_ID];
    check('storage.local 里真的落了这条笔记', !!note && note.accountName === '蓝调小铺');
    check('落库数据用更正后的账号写标题', !!note && note.tabTitle === EXPECTED_TITLE);
    check('会话类字段 / 他人列表 / 登录态都没落库',
      !raw.includes('xsecToken') && !raw.includes('会话类参数') &&
      !raw.includes('atUserList') && !raw.includes('登录用户') && !raw.includes('appSettings'));
    /* 2026-11-23 用户拍板：实际画面（封面 + 正文）进本地，阅读器里要看得到 */
    check('拍板后的实际画面真的落库（封面 + 可见正文 + 发布时间）',
      !!note && note.cover === 'https://img.example.invalid/cover.jpg' &&
      (note.body || '').includes('蓝晶是雾蓝色的') && (note.postedAt || '').includes('2026-09-14'),
      JSON.stringify({ cover: note && note.cover, body: note && note.body, postedAt: note && note.postedAt }));
    check('href 只存路径不带查询串', !!note && note.href === HOST_URL);
    const storedBoard = stored && stored['rednote.board.v1'];
    const storedAccount = storedBoard && storedBoard.domains.flatMap(d => d.directions.flatMap(r => r.accounts))
      .find(a => a.id === note.accountId);
    check('第 1 步写的账号备注真的落到这个号上，笔记就挂在它下面',
      !!storedAccount && storedAccount.annotation === '配色值得长期跟' && storedAccount.noteIds.includes(NOTE_ID),
      JSON.stringify(storedAccount || null));

    await side.screenshot({ path: SHOT_PANEL });
    // 真实侧边栏只有约 400px 宽：再按这个尺寸截一张，看五段布局
    await side.setViewport({ width: 400, height: 852 });
    await new Promise(r => setTimeout(r, 300));
    await side.screenshot({ path: path.join(ROOT, '.workbuddy', 'live-flow-panel-400.png') });
    await side.setViewport({ width: 1280, height: 900 });
    check('侧边栏截图已产出', fs.existsSync(SHOT_PANEL), SHOT_PANEL);

    // ---- 一键归纳打开中的页面：开第二页 → 按侧边栏「归纳打开中的页面」----
    const page2 = await browser.newPage();
    await page2.setRequestInterception(true);
    page2.on('request', req => {
      if (req.url().startsWith('https://www.xiaohongshu.com/')) {
        const body = req.url().includes(NOTE2_ID) ? SIM2_HTML : SIM_HTML;
        req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body });
      } else {
        req.abort();
      }
    });
    page2.on('request', r => netRequests.push(r.url()));
    page2.on('pageerror', e => pageErrors.push(String(e)));
    await page2.goto(`https://www.xiaohongshu.com/explore/${NOTE2_ID}`, { waitUntil: 'load', timeout: 20000 });
    await page2.waitForFunction(`!!document.getElementById('rednote-root')`, { timeout: 15000 });
    await page2.waitForFunction(`(() => { const s = document.getElementById('rednote-root').shadowRoot; return s && s.textContent.includes('收藏到红笺'); })()`, { timeout: 15000 });
    check('第二页 content script 注入并识别完成', true);

    await side.bringToFront();
    await side.evaluate(() => document.querySelector('[data-sweep-tabs]').click());
    // 等能力本体：第二页的草稿进收纳箱（独立 storage 键，不进树）；超时则直接探针诊断
    // 等能力本体：第二页的草稿进收纳箱（独立 storage 键，不进树）
    await side.waitForFunction(`(() => new Promise(res => chrome.storage.local.get('rednote.inbox.v1', b => { const ib = b && b['rednote.inbox.v1']; res(!!ib && ib.items && ib.items.some(i => i.id === '${NOTE2_ID}')); })))()`, { polling: 500, timeout: 20000 });
    const sweepNotice = await side.evaluate(() => document.body.innerText.includes('已把'));
    check('归纳：侧边栏给出收纳箱回执', sweepNotice, String(sweepNotice));
    const sweepTitle2 = await page2.title();
    check('归纳：草稿不改写标签页标题（确认收藏时才改写）',
      sweepTitle2 === '第二页 暖色的叠戴灵感 - 小红书', sweepTitle2);
    const swept = await side.evaluate(`chrome.storage.local.get(null)`);
    const sweptBoard = swept && swept['rednote.board.v1'];
    const sweptInbox = swept && swept['rednote.inbox.v1'];
    const draft = sweptInbox && sweptInbox.items.find(i => i.id === NOTE2_ID);
    check('归纳：第二页草稿进收纳箱（标题/作者/地址都在）',
      !!draft && draft.title === '第二页 暖色的叠戴灵感' && draft.authorName === '花扑HUAPU' &&
      draft.href === `https://www.xiaohongshu.com/explore/${NOTE2_ID}`,
      JSON.stringify(draft || null));
    check('归纳：草稿不进树——已收藏的第一页「蓝调小铺」原样保留、无收纳箱领域',
      !!sweptBoard && sweptBoard.notes[NOTE_ID].accountName === '蓝调小铺' &&
      !sweptBoard.domains.some(d => d.name === '收纳箱'));

    await page2.close();

    // ---- SPA 路由感知：切回首页（真实 SPA 换 URL 的同时会换 DOM），注入层必须收起 ----
    await notePage.evaluate(`(() => {
      history.pushState({}, '', '/');
      const m = document.querySelector('main');
      if (m) m.textContent = '首页信息流（模拟 SPA 换内容）';
    })()`);
    await sleep(1200);
    const routeDiag = await notePage.evaluate(`(() => {
      const h = document.getElementById('rednote-root');
      return {
        href: location.href,
        display: h ? h.style.display : 'NO_HOST',
        main: document.querySelector('main') ? document.querySelector('main').textContent.slice(0, 30) : 'NO_MAIN',
        title: document.title
      };
    })()`);
    info('路由诊断', JSON.stringify(routeDiag));
    await notePage.waitForFunction(
      `document.getElementById('rednote-root').style.display === 'none'`, { timeout: 10000 }
    );
    check('路由切到首页后注入层自动收起（首页不挂）', true);

    // ---- 零真实网络往返 ----
    // favicon.ico 是 Chrome 自己向站点要的图标，同样在 CDP 层被本地满足，与产品代码无关。
    const favicons = netRequests.filter(u => u.endsWith('/favicon.ico'));
    /* 2026-11-23 拍板后新增的唯一一类外部请求：封面图。
     * 它由 <img> 触发（浏览器取图床），不是扩展发的接口调用；白名单拿不到就不补、不预取。
     * 断言改成「除宿主页 / favicon / 已记录的封面地址外，没有任何其它外部请求」。 */
    const covers = netRequests.filter(u => u === 'https://img.example.invalid/cover.jpg');
    const foreign = netRequests.filter(u => /^https?:/i.test(u) && u !== HOST_URL && !u.includes(NOTE2_ID)
      && !u.endsWith('/favicon.ico') && !covers.includes(u));
    info('浏览器自动 favicon 请求（本地满足）', favicons.length);
    info('封面图请求（<img> 取图床，非扩展接口调用）', covers.length);
    check('除宿主页 / favicon / 封面图以外零对外请求',
      foreign.length === 0, `${foreign.length} 个：${foreign.slice(0, 3).join(', ')}`);
    check('宿主页请求确实由 CDP 本地满足（两页均为本地构造）',
      netRequests.includes(HOST_URL) && netRequests.includes(`https://www.xiaohongshu.com/explore/${NOTE2_ID}`));
    check('宿主页无未捕获错误', pageErrors.length === 0, pageErrors.join(' | ') || '0 个');

    await side.close();
    await notePage.close();
  } catch (e) {
    console.log('FATAL  ' + (e.stack || e.message));
    check('端到端流程无异常终止', false, e.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (!process.env.KEEP) fs.rmSync(PROFILE, { recursive: true, force: true });
  }

  const failed = results.filter(r => !r.ok).length;
  console.log(`\n结果：${results.length - failed}/${results.length} 通过`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('FATAL  ' + (e.stack || e.message)); process.exit(1); });
