/* 探测脚本的自检：用一个"按公开结构摆的"模拟页，验证 probe-xhs.js 判据的方向对不对。
 *
 * 这不是在证明小红书 DOM 长这样 —— 恰恰相反，它只证明三件事：
 *   1. 页面里**有**作者链接 / 昵称 / 头像 / 封面 / 话题 / 互动数 / 右侧竖栏 / __INITIAL_STATE__ 时，
 *      探测脚本能把它们全部认出来（不漏）
 *   2. 页面里**没有**这些东西时，探测脚本会老实报 none，而不是编一个出来（不编）
 *   3. 我们的 FAB 自己的 DOM（#rednote-root 里的东西）不会被算进"页面字段"（不污染）
 *
 * 第 2 条是 v1 的翻车点：v1 在模拟页上把明明存在的昵称和封面貌判成 0 分，因为它拿 class 名
 * 当判据，而 class 名正是改版会变的东西。这一版改成从语义锚点（href）出发。
 */
const { createRequire } = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const puppeteer = createRequire(process.env.PUPPETEER_ROOT || 'F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/')('puppeteer-core');

const probe = fs.readFileSync(path.join(__dirname, 'probe-xhs.js'), 'utf8');
const results = [];

function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ← ${JSON.stringify(detail)}`}`);
}

const url = file => 'file:///' + path.resolve(__dirname, 'fixtures', file).replace(/\\/g, '/');

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  /* 1 · 结构齐全的模拟笔记页：该认出来的都要认出来 */
  await page.goto(url('xhs-note-mock.html'), { waitUntil: 'networkidle0' });
  const full = await page.evaluate(probe);

  check('探测：笔记页里认出作者链接与 userId',
    full.links.profile.length >= 1 && full.links.profile[0].userId === '5f8a1c2d0000000001020304', full.links.profile);

  check('探测：昵称从作者链接的可见文本取出（high）',
    full.fields.nickname.confidence === 'high' && full.fields.nickname.value === '花扑HUAPU', full.fields.nickname);

  check('探测：头像从作者链接内的 img 取出（high）',
    full.fields.avatar.confidence === 'high' && full.fields.avatar.value.includes('mock-avatar'), full.fields.avatar);

  check('探测：封面取面积最大的 img', full.fields.cover.value.includes('mock-cover'), full.fields.cover);

  check('探测：话题从 /search_result 链接集合取出',
    full.fields.topics.confidence === 'high' && full.fields.topics.value.length === 3
    && full.fields.topics.value.includes('#蓝水晶'), full.fields.topics);

  check('探测：右侧竖排操作栏被识别（FAB 避让的依据）',
    full.rail.length >= 1 && full.rail[0].rightInset < 90, full.rail);

  check('探测：__INITIAL_STATE__ 里定位到昵称与互动数',
    full.state.present
    && full.state.hits.some(hit => hit.path.endsWith('.nickname'))
    && full.state.hits.some(hit => hit.path.endsWith('.likedCount')), full.state.hits.slice(0, 6));

  // v2 在这里断言「DOM-first 可用于身份三件套」—— 两份真实样本证明那是假阳性：
  // 锚点存在但不唯一，取到的可能是登录用户自己。断言必须跟着真相改。
  check('探测：结构齐全时仍要求 L0/L1/L3 确认，不再假报可用',
    /不得直接落库/.test(full.verdict) && /L0/.test(full.verdict)
    && /语义不唯一/.test(full.verdict), full.verdict);

  check('探测：身份块恒为未确认，且带语义不唯一警告',
    full.identity.confirmed === false && /语义不唯一/.test(full.identity.warning)
    && full.identity.anchorCount >= 1, full.identity);

  check('探测：state 扫描跳过登录态分支',
    !full.state.hits.some(hit => /user\.userInfo|global\.appSettings/.test(hit.path))
    && Array.isArray(full.state.skippedPaths), full.state.hits.slice(0, 6));

  check('探测：不再回传 headerHtml', full.headerHtml === undefined, Object.keys(full));

  /* 2 · 小红书页上挂着我们的注入层时，不能把 FAB 自己算进页面 */
  await page.evaluate(() => {
    const host = document.createElement('div');
    host.id = 'rednote-root';
    host.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:2147483000;';
    document.documentElement.append(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<button class="fab">收藏到红笺</button>'
      + '<div class="capture"><img class="avatar" src="./not-the-page-avatar.jpg">'
      + '<span class="username">不该被读到</span></div>';
  });
  const withFab = await page.evaluate(probe);
  check('探测：忽略 #rednote-root 里的我们自己的 DOM',
    withFab.fields.nickname.value === '花扑HUAPU'
    && !withFab.fields.avatar.value.includes('not-the-page-avatar'), withFab.fields.avatar);

  /* 3 · 骨架上没有这些东西：必须老实报 none，不能编 */
  await page.setContent('<!doctype html><html lang="zh-CN"><body><h1>一个普通网页</h1><p>什么也没有</p></body></html>');
  const bare = await page.evaluate(probe);
  const invented = ['nickname', 'avatar', 'xhsId', 'ipLocation', 'bio', 'topics']
    .filter(field => bare.fields[field].confidence !== 'none');
  check('探测：空页面上所有字段都报 none，不编造', invented.length === 0, { invented, fields: bare.fields });
  check('探测：空页面的结论会明说无效', /结论无效|拿不到|DOM-first 只能/.test(bare.verdict), bare.verdict);

  /* 4 · 模拟账号主页身份区：硬规则 ①③ 真的落在脚本里，不只在文档里 */
  await page.setContent(`<!doctype html><html lang="zh-CN"><body>
    <div class="user-content"><span>小红书号：Oonlikeo</span><span>IP属地：马来西亚</span></div>
    <div class="user-nickname">听Ta说</div>
    <a href="/user/profile/5d3494ac000000001102c40e"><img src="./a.jpg" alt="">听Ta说</a>
  </body></html>`);
  await page.evaluate(() => {
    window.__INITIAL_STATE__ = {
      user: {
        userInfo: { _rawValue: { redId: '6307350618', nickname: '啾啾', userId: '614363ea000000000201bdfc' } },
        userPageData: { _rawValue: { basicInfo: { redId: 'Oonlikeo', ipLocation: '马来西亚', nickname: '听Ta说' } } }
      },
      global: { appSettings: { ICPInfoList: [] } }
    };
  });
  const prof = await page.evaluate(probe);
  check('探测：小红书号与 IP 属地分别捕获，不黏成一句',
    prof.fields.xhsId.value === 'Oonlikeo' && prof.fields.ipLocation.value === '马来西亚'
    && !/IP/.test(prof.fields.xhsId.value) && !/小红书号/.test(prof.fields.ipLocation.value),
    { xhsId: prof.fields.xhsId, ipLocation: prof.fields.ipLocation });
  check('探测：登录用户 PII 不进输出',
    !prof.state.hits.some(hit => /user\.userInfo|appSettings/.test(hit.path))
    && !JSON.stringify(prof).includes('6307350618')
    && !JSON.stringify(prof).includes('啾啾'),
    prof.state.hits.map(hit => hit.path));

  check('页面无运行时错误', errors.length === 0, errors.slice(0, 3));

  await browser.close();
  const failed = results.filter(result => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 项通过`);
  if (failed.length) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
