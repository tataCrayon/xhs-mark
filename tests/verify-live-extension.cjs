/* 红笺 · 真实 Chrome 加载验收端到端门禁
 *
 * 这一条替代「人工 load unpacked 验收」：用 CDP Extensions.loadUnpacked 在
 * **独立临时 profile** 里真的把 extension/ 装进 Chrome 157 正式版，
 * 再打开 sidepanel 页读自检结果、查 chrome://extensions 卡片状态、截图。
 *
 * ★ 关键点（踩过坑，别删）：
 *   Puppeteer 启动 Chrome 时默认注入 --disable-extensions（静态 defaultArgs()
 *   看不到，只在 browser.process().spawnargs 里出现）。不移除它，CDP
 *   loadUnpacked 会返回扩展 ID 却什么都没装，扩展页报 ERR_BLOCKED_BY_CLIENT。
 *   这也是早期「Chrome 157 只能人工加载」结论的成因，那条结论已作废。
 *   另外 Google Chrome 正式版仍禁止命令行 --load-extension /
 *   --disable-extensions-except，但 CDP 通道是可用的。
 *
 * 依赖：puppeteer-core（NODE_PATH 指向全局 node_modules）。
 *   set NODE_PATH=F:\ProgrammingEnvironment\nvm\v22.17.0\node_modules
 *   set CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe
 *   node tests/verify-live-extension.cjs
 *
 * 完全不碰用户日常 Chrome 的 profile / Cookie / 登录态；临时 profile 用完即删。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const EXT = path.join(ROOT, 'extension');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE = path.join(ROOT, '.workbuddy', 'tmp-live-verify');
const SHOT = path.join(ROOT, '.workbuddy', 'live-sidepanel-chrome.png');

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};
const info = (name, value) => console.log(`INFO  ${name}${value !== undefined ? ' — ' + value : ''}`);
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  let browser = null;
  try {
    check('Chrome 可执行文件存在', fs.existsSync(CHROME), CHROME);
    const manifest = readJson(path.join(EXT, 'manifest.json'));
    check('manifest 可读且为 MV3', manifest.manifest_version === 3 && manifest.name === '红笺',
      `${manifest.name} v${manifest.version}`);
    check('权限仍是白名单五项（2026-11-22 显式扩权 + contextMenus）',
      (manifest.permissions || []).sort().join(',') ===
        ['storage', 'tabs', 'sidePanel', 'scripting', 'contextMenus'].sort().join(','),
      (manifest.permissions || []).join(','));

    fs.rmSync(PROFILE, { recursive: true, force: true });
    browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: false,
      userDataDir: PROFILE,
      // 必须移除，否则扩展系统整体被关掉
      ignoreDefaultArgs: ['--disable-extensions', '--disable-component-extensions-with-background-pages'],
      defaultViewport: { width: 1280, height: 900 },
      args: ['--no-first-run', '--no-default-browser-check', '--enable-unsafe-extension-debugging']
    });
    const version = await browser.version();
    const major = parseInt((version.match(/Chrome\/(\d+)/) || [])[1] || '0', 10);
    check('Chrome 启动成功且版本 ≥ 116', major >= 116, version);
    const extFlags = (browser.process().spawnargs || []).filter(a => /^--disable-extensions/.test(a));
    check('启动参数里没有 --disable-extensions', extFlags.length === 0, extFlags.join(' | ') || '0 个');

    // ---- 真的加载扩展 ----
    const cdp = await browser.target().createCDPSession();
    let extId = null;
    try {
      const r = await cdp.send('Extensions.loadUnpacked', { path: EXT });
      extId = r.id;
      check('CDP loadUnpacked 成功', !!extId, extId);
    } catch (e) {
      check('CDP loadUnpacked 成功', false, e.message);
    }
    if (!extId) throw new Error('loadUnpacked failed');
    await sleep(1200);

    const sw = browser.targets().find(t => t.type() === 'service_worker' && t.url().includes(extId));
    check('MV3 service worker 已启动', !!sw, sw ? sw.url() : 'NONE');
    if (sw) {
      try {
        const s = await sw.createCDPSession();
        const v = await s.send('Runtime.evaluate', {
          expression: '({ id: chrome.runtime.id, sidePanel: !!chrome.sidePanel, action: !!chrome.action, storage: !!chrome.storage })',
          returnByValue: true
        });
        const val = v.result && v.result.value;
        info('service worker 上下文', JSON.stringify(val));
        check('service worker 里 sidePanel / action / storage API 齐全',
          val && val.id === extId && val.sidePanel && val.action && val.storage);
      } catch (e) {
        check('service worker 里 sidePanel / action / storage API 齐全', false, e.message);
      }
    }

    // ---- chrome://extensions 卡片状态 ----
    const extPage = await browser.newPage();
    let extCard = null;
    try {
      await extPage.goto('chrome://extensions/', { waitUntil: 'load', timeout: 12000 });
      await sleep(800);
      const cards = await extPage.evaluate(() => {
        const out = [];
        const deep = root => {
          for (const el of root.querySelectorAll('*')) if (el.shadowRoot) deep(el.shadowRoot);
          root.querySelectorAll('extensions-item').forEach(it => {
            const sr = it.shadowRoot;
            if (!sr) return;
            const errs = sr.querySelector('#errors-button');
            const name = sr.querySelector('#name');
            const toggle = sr.querySelector('#enableToggle');
            out.push({
              id: it.getAttribute('id'),
              name: name ? name.textContent.trim() : '',
              enabled: toggle ? !!(toggle.checked || toggle.getAttribute('aria-pressed') === 'true') : null,
              errorsVisible: errs ? !(errs.hidden || getComputedStyle(errs).display === 'none') : false
            });
          });
        };
        deep(document);
        return out;
      });
      extCard = cards.find(x => x.id === extId) || null;
      info('扩展卡片', extCard ? JSON.stringify(extCard) : `NOT FOUND (共 ${cards.length} 张)`);
    } catch (e) {
      info('chrome://extensions 读取失败', e.message);
    }
    await extPage.close();
    check('chrome://extensions 中红笺卡片存在且已启用', !!extCard && extCard.enabled === true);
    check('卡片无「错误」标记', !!extCard && extCard.errorsVisible === false);

    // ---- 打开扩展侧边栏页面 ----
    const panelUrl = `chrome-extension://${extId}/sidepanel/sidepanel.html`;
    const page = await browser.newPage();
    const pageErrors = [];
    const httpRequests = [];
    page.on('pageerror', e => pageErrors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') pageErrors.push('console: ' + m.text()); });
    page.on('request', r => { if (/^https?:/i.test(r.url())) httpRequests.push(r.url()); });

    let navOk = false;
    try {
      const resp = await page.goto(panelUrl, { waitUntil: 'load', timeout: 15000 });
      navOk = !!(resp && resp.ok());
      check('扩展页面可打开（非 ERR_BLOCKED_BY_CLIENT）', navOk, resp ? `status ${resp.status()}` : 'no response');
    } catch (e) {
      check('扩展页面可打开（非 ERR_BLOCKED_BY_CLIENT）', false, e.message);
    }
    if (!navOk) throw new Error('extension page blocked');
    await sleep(600);

    const ctx = await page.evaluate(() => ({
      id: chrome.runtime.id,
      name: chrome.runtime.getManifest().name,
      hasSidePanel: !!chrome.sidePanel,
      versionText: (document.getElementById('check-version') || {}).textContent,
      storageText: (document.getElementById('check-storage') || {}).textContent,
      storageOk: (document.getElementById('check-storage') || { classList: { contains: () => false } })
        .classList.contains('is-ok'),
      bodyText: document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 220)
    }));
    info('扩展页面正文', ctx.bodyText);
    check('chrome.runtime.id 与装载结果一致', ctx.id === extId, ctx.id);
    check('运行期 manifest 名称正确', ctx.name === '红笺', ctx.name);
    check('自检：扩展版本读出真实值', ctx.versionText === manifest.version, ctx.versionText);
    check('自检：storage.local 真可读（权限生效）', ctx.storageText === '可读' && ctx.storageOk,
      `${ctx.storageText} / is-ok=${ctx.storageOk}`);
    check('sidePanel API 在扩展上下文可用', ctx.hasSidePanel);
    check('页面无任何 http(s) 请求', httpRequests.length === 0, `${httpRequests.length} 个`);
    check('页面无未捕获错误', pageErrors.length === 0, pageErrors.join(' | ') || '0 个');

    // ---- 附加：用同一 API 路径真的把侧边栏打开（等价于点工具栏图标）----
    try {
      const s = await page.createCDPSession();
      const v = await s.send('Runtime.evaluate', {
        expression: `(async () => {
          const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
          if (!tabs[0]) return 'no-tab';
          await chrome.sidePanel.open({ windowId: tabs[0].windowId });
          return 'opened';
        })()`,
        awaitPromise: true,
        userGesture: true,
        returnByValue: true
      });
      info('sidePanel.open（CDP 用户手势）', String(v.result && v.result.value));
      await sleep(800);
      info('指向侧边栏页的 target 数',
        browser.targets().filter(t => t.url().includes(panelUrl.replace('chrome-extension://', ''))).length);
    } catch (e) {
      info('sidePanel.open 未生效（手势限制，非致命）', e.message);
    }

    await page.screenshot({ path: SHOT });
    check('侧边栏渲染截图已产出', fs.existsSync(SHOT), SHOT);
  } catch (e) {
    console.log('FATAL', e.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (process.env.KEEP) info('临时 profile 保留', PROFILE);
    else fs.rmSync(PROFILE, { recursive: true, force: true });
  }

  const failed = results.filter(r => !r.ok).length;
  console.log(`\n结果：${results.length - failed}/${results.length} 通过`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('FATAL', e.stack || e.message); process.exit(1); });
