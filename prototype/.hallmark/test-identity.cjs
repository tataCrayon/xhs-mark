/* 身份识别契约门禁 · 2026-11-14 用户拍板「默认识别 + 允许更正」
 *
 * 命题：注入层默认展示识别结果、用户不必操作就能收藏；但识别结果必须一眼可见、能一步更正，
 * 且更正后的账号要真的驱动标签页标题改写（signature 价值不能接一个假身份）。
 *
 * 顺带守住这轮设计整改里容易被"顺手改回去"的几件事：面板不被裁出视口、归类计数不撒谎、
 * 状态页有降级待确认态、侧边栏看得到标题改写、管理页不出现编造的平台数字。
 *
 *   node prototype/.hallmark/test-identity.cjs   （需要 CHROME_PATH）
 */
const { createRequire } = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const puppeteer = createRequire(process.env.PUPPETEER_ROOT || 'F:/ProgrammingEnvironment/nvm/v22.17.0/node_modules/')('puppeteer-core');

const url = file => 'file:///' + path.resolve('prototype', file).replace(/\\/g, '/');
const results = [];

function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ← ${JSON.stringify(detail)}`}`);
}

/* 扫描器自测：这套检查器必须能识破"把更正入口删掉"的源码，防止门禁形同虚设。 */
function hasIdentityContract(html) {
  return /data-identity\b/.test(html)
    && /data-identity-edit/.test(html)
    && /data-identity-apply/.test(html)
    && /默认采用/.test(html)
    && /data-capture-confirm/.test(html);
}

(async () => {
  const source = fs.readFileSync(path.resolve('prototype/inject.html'), 'utf8');
  const broken = source.replace('data-identity-edit', 'data-removed');
  check('门禁自测：删掉更正入口会被检查器抓出来',
    hasIdentityContract(source) && !hasIdentityContract(broken), null);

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
    const read = fn => page.evaluate(fn);

    /* ================= 注入层：默认识别 + 一步更正 ================= */
    await go('inject.html');

    const initial = await read(() => {
      const panel = document.querySelector('[data-capture]');
      const identity = document.querySelector('[data-identity]');
      const name = document.querySelector('[data-identity-name]');
      const capture = document.querySelector('[data-capture]').getBoundingClientRect();
      const fab = document.querySelector('[data-fab]').getBoundingClientRect();
      // 2026-11-25 起收藏面板是居中弹窗：浮动按钮压在遮罩下面，不再靠"面板让开它"来避让。
      const overFab = document.elementFromPoint(fab.left + fab.width / 2, fab.top + fab.height / 2);
      return {
        open: panel.hidden === false,
        identityVisible: Boolean(identity) && identity.getBoundingClientRect().height > 0,
        state: identity?.dataset.identityState,
        name: name?.textContent.trim(),
        clipped: name ? name.scrollWidth > name.clientWidth : true,
        source: document.querySelector('.identity__source')?.textContent.trim(),
        captureTop: Math.round(capture.top),
        captureBottom: Math.round(capture.bottom),
        captureLeft: Math.round(capture.left),
        captureRight: Math.round(capture.right),
        coveredByLayer: Boolean(overFab && overFab.closest('[data-capture-layer]')),
        viewport: innerHeight,
        viewportWidth: innerWidth,
        radioCount: document.querySelectorAll('input[name="pick"]').length,
        stageA: (() => { const r = document.querySelector('[data-capture]').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })()
      };
    });
    check('注入层：面板默认打开且身份区可见', initial.open && initial.identityVisible, initial);
    check('注入层：默认态标注「默认采用 · 可更正」', initial.state === 'default' && /默认采用/.test(initial.source || ''), initial);
    check('注入层：识别到的账号完整显示，不被截断', initial.name === '花扑Huapu' && !initial.clipped, initial);
    check('注入层：弹窗完整落在视口内，浮动按钮被遮罩盖住',
      initial.captureTop >= 0 && initial.captureBottom <= initial.viewport
      && initial.captureLeft >= 0 && initial.captureRight <= initial.viewportWidth
      && initial.coveredByLayer, initial);
    // 2026-11-25 用户：「笔记只能归纳到当前账号下，不能选择」—— 第 2 步没有位置单选了
    check('注入层：笔记位置不给选（没有 name=pick 的单选）', initial.radioCount === 0, initial);
    await page.evaluate(() => document.querySelector('[data-step-next]').click());
    const stageB = await page.evaluate(() => { const r = document.querySelector('[data-capture]').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    check('注入层：两步是同一只盒子（宽高都不变）',
      stageB[0] === initial.stageA[0] && stageB[1] === initial.stageA[1], { a: initial.stageA, b: stageB });
    await page.evaluate(() => document.querySelector('[data-step-prev]').click());

    await click('[data-identity-edit]');
    const formOpen = await read(() => ({
      visible: document.querySelector('[data-identity-form]').hidden === false,
      focused: document.activeElement?.id === 'identity-input'
    }));
    check('注入层：点「不是这个账号？」展开更正表单并聚焦', formOpen.visible && formOpen.focused, formOpen);

    await page.keyboard.press('Escape');
    const esc = await read(() => ({
      formHidden: document.querySelector('[data-identity-form]').hidden,
      panelOpen: document.querySelector('[data-capture]').hidden === false
    }));
    check('注入层：表单内按 Esc 只收表单、不关面板', esc.formHidden && esc.panelOpen, esc);

    await click('[data-identity-edit]');
    await page.evaluate(() => { document.querySelector('#identity-input').value = '白玉小铺'; });
    await click('[data-identity-apply]');
    const corrected = await read(() => ({
      name: document.querySelector('[data-identity-name]').textContent.trim(),
      badge: document.querySelector('[data-identity-badge]').textContent.trim(),
      state: document.querySelector('[data-identity]').dataset.identityState,
      formHidden: document.querySelector('[data-identity-form]').hidden
    }));
    check('注入层：更正后账号、徽标与状态同步变化',
      corrected.name === '白玉小铺' && corrected.badge === '你改过'
      && corrected.state === 'corrected' && corrected.formHidden, corrected);

    await click('[data-capture-confirm]');
    const toast = await read(() => document.querySelector('[data-toasts]')?.textContent || '');
    check('注入层：标签页标题改写跟着更正后的账号走',
      toast.includes('白玉小铺 · 安静的蓝调色') && !toast.includes('花扑Huapu · 安静的蓝调色'), toast);

    await go('inject.html');
    await page.evaluate(() => document.querySelector('[data-capture-cancel]').click());
    await click('[data-inline-save]');
    check('注入层：作者行内主入口能打开同一个面板',
      await read(() => document.querySelector('[data-capture]').hidden === false), '');
    check('注入层：宿主页有底部横排互动条（不再假设右侧竖栏）',
      await read(() => document.querySelectorAll('.host__actions .host__action').length >= 3), '');

    /* ================= 状态页：三种身份结果 + 出错态下一步 ================= */
    await go('states.html');
    // v0.7 状态页重做：身份三种结果仍是一节三张并排的卡；出错态（收藏弹窗那一行）必须给下一步
    const states = await read(() => {
      const identityBlock = document.querySelector('#st-identity');
      const cards = identityBlock ? [...identityBlock.querySelectorAll('.state')] : [];
      const errorCard = [...document.querySelectorAll('#st-data .state')]
        .find(card => /没认出作者/.test(card.textContent));
      const tops = cards.map(c => Math.round(c.getBoundingClientRect().top));
      return {
        block: Boolean(identityBlock) && /身份识别的三种结果/.test(identityBlock.textContent),
        cards: cards.length,
        labels: cards.map(c => (c.querySelector('.state__label') || {}).textContent || ''),
        errorButtons: errorCard ? [...errorCard.querySelectorAll('button')].map(n => n.textContent.trim()) : [],
        spread: tops.length === 3 && tops.every(t => t === tops[0])
      };
    });
    check('状态页：有「身份识别的三种结果」且三张卡并排',
      states.block && states.cards === 3 && states.spread, states);
    check('状态页：覆盖默认采用 / 等你确认 / 你改过',
      states.labels.some(t => /默认采用/.test(t)) && states.labels.some(t => /等你确认/.test(t))
      && states.labels.some(t => /你改过/.test(t)), states.labels);
    check('状态页：认不出作者时给出「再认一次」与「手动选账号」',
      states.errorButtons.some(t => /再认一次/.test(t)) && states.errorButtons.some(t => /手动选账号/.test(t)), states.errorButtons);

    /* ================= 侧边栏：signature 可见且与选中笔记联动 ================= */
    await go('side-panel.html');
    const beforeTitle = await read(() => document.querySelector('[data-panel-tab-title]')?.textContent.trim() || '');
    await page.evaluate(() => document.querySelectorAll('.panel__tree .node--note')[1].click());
    const afterTitle = await read(() => document.querySelector('[data-panel-tab-title]')?.textContent.trim() || '');
    check('侧边栏：标签页标题可见且随选中笔记变化',
      beforeTitle.includes('标签页标题') && afterTitle !== beforeTitle && afterTitle.includes('标签页标题'),
      { beforeTitle, afterTitle });
    check('侧边栏：树短时有「最近收进来的」填空',
      await read(() => document.querySelectorAll('.panel__recent-item').length === 3), '');

    /* ================= 管理页：不再有编造的平台指标 =================
     * 2026-11-23 口径变更（用户明确要求展示主页那一行的关注 / 粉丝 / 获赞）：
     * 原型层仍不许出现**编造的**平台数字，也不许把它们混进「本地事实」统计区；
     * 真实抄下来的数字只能在实现层的 [data-account-platform] 那一块里，且必须
     * 写明是「当时记下的快照」。所以这条断言改成：本地事实统计区干干净净，
     * 而「1万 / 9.6万 / 306」这类原型里编的数值仍然一个都不许出现。 */
    await go('manager.html');
    const manager = await read(() => ({
      stats: document.querySelector('[data-account-stats]')?.textContent.replace(/\s+/g, ' ').trim() || '',
      note: document.querySelector('.statrow__note')?.textContent.trim() || '',
      // The last child is the local timestamp; some cards also hold a text avatar <span>.
      cardMetas: [...document.querySelectorAll('.notecard__meta')].map(n => n.lastElementChild?.textContent.trim() || ''),
      treeMetas: [...document.querySelectorAll('.node__meta')].map(n => n.textContent.trim()),
      foot: document.querySelector('.notes__foot')?.textContent.trim() || ''
    }));
    check('管理页：统计区只讲本地事实（编造的平台数字仍一个不出现）',
      /收进红笺/.test(manager.stats) && /批注/.test(manager.stats) && /最近收藏/.test(manager.stats)
      && !/306|9\.6万|2万|粉丝|获赞/.test(manager.stats), manager);
    check('管理页：笔记卡与树行不再出现平台「次收藏」数字',
      manager.cardMetas.length === 12 && manager.cardMetas.every(t => !/^\d+$/.test(t))
      && !manager.treeMetas.some(t => /次收藏/.test(t)), manager.cardMetas.slice(0, 4));
    check('管理页：网格末尾有收尾说明（写明篇数）而不是占位卡', /全部 \d+ 篇/.test(manager.foot), manager.foot);

    check('页面无运行时错误', errors.length === 0, errors.slice(0, 4));
  } finally {
    await browser.close();
  }
  const failed = results.filter(result => !result.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 项通过`);
  if (failed.length) process.exitCode = 1;
})().catch(error => { console.error('FATAL', error.message); process.exitCode = 1; });
