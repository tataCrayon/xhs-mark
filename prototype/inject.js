/* 注入层：小红书页面上的红笺入口（v0.7 重做）。
 *
 * 四个入口，一套组件：
 *   ① 笔记详情 · 作者行「收进红笺」→ 两步弹窗（这个号 → 这条笔记），右下浮标只在作者行滚出视口时出现
 *   ② 账号主页 · 顶栏「收进红笺」→ 账号气泡（= 弹窗第 1 步的独立版）
 *   ③ 主页网格 · 书签角标 → 快捷气泡（= 第 2 步精简版，位置锁在主页主人下面）
 *   ④ 任何页面 · 右键「记个笔记」→ 记笔记气泡（唯一能自选位置的入口）
 * 每个面板都在底部用一行「归到 / 收进 / 记到 …」说清落点，右边是唯一的实心按钮。
 */
(() => {
  'use strict';

  const UI = window.UI;
  if (!UI) return;

  const { $, $$ } = UI;
  // 浮标的「收起」态只在脚本跑起来后生效（见 inject.css §B）；没有脚本时浮标照常可见。
  document.documentElement.classList.add('has-js');

  const LAST_KEY = 'rednote:last-path';
  const FALLBACK = '串珠领域 / 做手链的 / 花扑Huapu';
  const SCENE_TITLE = '安静的蓝调色 淡淡的天空蓝';
  const SCENE_AUTHOR = '花扑Huapu';
  const PAGE_TITLE = document.title;

  const fab = $('[data-fab]');
  const inlineSave = $('[data-inline-save]');
  const panel = $('[data-capture]');
  const layer = $('[data-capture-layer]');
  const identityEl = $('[data-identity]');
  const state = {
    open: Boolean(panel && !panel.hidden),
    saved: false,
    last: localStorage.getItem(LAST_KEY) || FALLBACK,
    // 识别结果默认采用，但必须先在弹窗里被看见；detected 记住原识别，更正后还能说「原来是谁」。
    identity: { name: SCENE_AUTHOR, detected: SCENE_AUTHOR, corrected: false },
    captureTitle: SCENE_TITLE,
    // 第 1 步确认过没有（= 这个号已经收进方向）
    accountSaved: false,
    accountPath: '串珠领域 / 做手链的',
    step: 'account'
  };

  /* 同一个 document 里两组单选不能同名：账号气泡用 account-pick，弹窗第 1 步用 stage-account-pick。 */
  const STAGE_PICK = 'input[name="stage-account-pick"]';

  const stageAccountPath = () => $(`${STAGE_PICK}:checked`)?.value || state.accountPath;
  const leaf = path => path.split(' / ').pop();

  /* 笔记只能挂在它作者的号下面：路径 = 第 1 步的方向 / 确认的这个号。 */
  function currentPath() {
    return `${stageAccountPath()} / ${state.identity.name}`;
  }

  const signatureText = () => `${state.identity.name} · ${state.captureTitle}`;

  /* ---------- 绘制：落点、原文、标签页预览 ---------- */

  function paintHome() {
    const chosen = $('[data-capture-chosen]');
    if (chosen) chosen.textContent = currentPath();
    const author = $('[data-note-author]');
    if (author) author.textContent = state.identity.name;
    const title = $('[data-note-title]');
    if (title) title.textContent = state.captureTitle;
    const signature = $('[data-signature-title]');
    // 作者没认出来时不预览一个猜的名字：标题预览也说实话
    const kind = state.identityKind || 'ok';
    if (signature) signature.textContent = kind === 'ok' ? signatureText()
      : kind === 'loading' ? '认出作者之后显示' : '填上账号名之后显示';
    const head = $('[data-capture-title]');
    if (head) head.textContent = state.captureTitle;
  }

  /* 左边目录既是导航也是进度；底栏只露出这一步该有的按钮：
   *   第 1 步  [只收这个号]                    [下一步 ›]
   *   第 2 步  [‹ 上一步]   归到 …/…/…          [收进红笺]  */
  const STEP_PANES = { account: '[data-account-stage]', note: '[data-note-stage]' };

  // 上一步 / 下一步不在这一步时同时禁用（读屏和键盘都够不着）；确认键只藏不禁，键盘直达的「一起收」仍然可用。
  function setShown(selector, shown, disable = false) {
    const node = $(selector);
    if (!node) return;
    node.hidden = !shown;
    if (disable) {
      node.disabled = !shown;
      node.setAttribute('aria-disabled', String(!shown));
    }
  }

  function paintSteps() {
    const done = state.accountReady || state.accountSaved;
    const step = state.step;
    $$('[data-step-go]').forEach(item => {
      const key = item.getAttribute('data-step-go');
      const current = key === step;
      item.classList.toggle('is-current', current);
      item.classList.toggle('is-done', key === 'account' && done);
      if (current) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    Object.entries(STEP_PANES).forEach(([key, selector]) => {
      const pane = $(selector);
      if (pane) pane.hidden = key !== step;
    });
    const accountState = $('[data-step-state="account"]');
    // 第 1 步不单独落库：点「下一步」只是认好；「收进红笺」时号和笔记一起收（与扩展实现一致）
    if (accountState) accountState.textContent = state.accountSaved ? `已收进 ${leaf(state.accountPath)}`
      : done ? `已认好，挂在 ${leaf(state.accountPath)}` : '待确认';
    const noteState = $('[data-step-state="note"]');
    if (noteState) noteState.textContent = step === 'note' ? '正在填' : done ? '待填' : '随后';

    const onNote = step === 'note';
    setShown('[data-stage-only]', !onNote);
    setShown('[data-step-next]', !onNote, true);
    // 退化态下「下一步」灰掉并说明原因，不能猜一个号收进去
    const kind = state.identityKind || 'ok';
    const next = $('[data-step-next]');
    if (next && !onNote) {
      next.disabled = kind !== 'ok';
      next.setAttribute('aria-disabled', String(kind !== 'ok'));
      next.title = kind === 'loading' ? '认出作者之后才能继续' : kind === 'unreadable' ? '先填上账号名' : '';
    }
    setShown('[data-step-prev]', onNote, true);
    setShown('[data-capture-confirm]', onNote);
    setShown('[data-capture-dest]', onNote);
  }

  function goStep(key) {
    state.step = key === 'note' ? 'note' : 'account';
    paintSteps();
    const scroller = $('[data-steps-wrap]');
    if (scroller) scroller.scrollTop = 0;
  }

  function paintAccountPick() {
    const count = $('[data-stage-pick-count]');
    if (count) count.textContent = `${$$(STAGE_PICK).length} 个`;
    $$(STAGE_PICK).forEach(input => {
      input.closest('.spick__row')?.classList.toggle('spick__row--on', input.checked);
    });
    // 号已经收下之后再换方向：这个号是真的挪过去了，目录里的状态跟着说实话。
    if (state.accountReady || state.accountSaved) state.accountPath = stageAccountPath();
    paintHome();
    paintSteps();
  }

  /* 第 1 步认好：记下方向，步骤轨写「已认好」。效果就在左边那一栏里看得见，所以不弹提示（Hallmark gate 16）。 */
  function confirmAccount() {
    if (state.accountReady) return;
    state.accountReady = true;
    state.accountPath = stageAccountPath();
    paintSteps();
  }

  /* 真正落库：号和笔记一起，或者「只收这个号」 */
  function commitAccount() {
    confirmAccount();
    state.accountSaved = true;
  }

  // 上次用的方向记在第 1 步：打开时先选中它（路径的前两段）。
  function applyLastPath() {
    if (!state.accountSaved) {
      const direction = state.last.split(' / ').slice(0, 2).join(' / ');
      const remembered = $$(STAGE_PICK).find(input => input.value === direction);
      if (remembered) remembered.checked = true;
    }
    paintHome();
  }

  /* ---------- 入口的「已收」状态：作者行按钮和浮标一起变 ---------- */

  function paintEntries() {
    const saved = state.saved;
    if (inlineSave) {
      inlineSave.textContent = saved ? '已收进红笺' : '收进红笺';
      inlineSave.classList.toggle('is-saved', saved);
    }
    if (fab) {
      fab.classList.toggle('fab--done', saved);
      const label = fab.querySelector('.fab__label');
      if (label) label.textContent = saved ? '已收进红笺' : '收进红笺';
      fab.setAttribute('aria-expanded', String(state.open));
    }
  }

  function markSaved(path) {
    state.last = path;
    state.saved = true;
    localStorage.setItem(LAST_KEY, path);
    paintEntries();
  }

  // 撤销只撤这一次收藏；第 1 步已经收下的号和「上次用的方向」都是真的，不跟着回滚。
  function undoSave() {
    state.saved = false;
    document.title = PAGE_TITLE;
    paintEntries();
    UI.toast('已撤销，这条笔记没有收进红笺');
  }

  /* ---------- 弹窗开合 ---------- */

  function syncLayer() {
    if (layer) layer.hidden = !state.open;
  }

  function open() {
    if (!panel) return;
    state.open = true;
    panel.hidden = false;
    syncLayer();
    paintEntries();
    applyLastPath();
    paintAccountPick();
    goStep(state.accountSaved ? 'note' : 'account');
    panel.focus();
  }

  function close() {
    if (!panel) return;
    state.open = false;
    panel.hidden = true;
    syncLayer();
    paintEntries();
    closeIdentityForm();
    (fab && fab.classList.contains('is-shown') ? fab : inlineSave)?.focus({ preventScroll: true });
  }

  function requestOpen() {
    if (state.saved) { UI.toast('这条笔记已经收进红笺了'); return; }
    if (state.open) { panel?.focus(); return; }
    open();
  }

  /** 从主页点卡片进来的详情浮层打开同一个弹窗：标题与身份跟那条笔记走 */
  function openCaptureFor(title, author) {
    state.captureTitle = title;
    state.identity = { name: author, detected: author, corrected: false };
    paintIdentity();
    if (state.saved) { UI.toast('这条笔记已经收进红笺了'); return; }
    if (state.open) { panel?.focus(); return; }
    open();
  }

  $('[data-capture-dismiss]')?.addEventListener('click', close);
  $('[data-capture-cancel]')?.addEventListener('click', close);

  fab?.addEventListener('click', () => {
    if (state.open) close();
    else requestOpen();
  });

  inlineSave?.addEventListener('click', requestOpen);

  // 平台自己的按钮：原型里也要有后果，后果是「说明边界」，不是假装红笺能碰它们。
  $$('[data-demo-follow], [data-demo-plain]').forEach(node => {
    node.addEventListener('click', () => UI.toast('这是小红书自己的按钮，红笺不碰它'));
  });

  /* 备用浮标只在作者行的入口看不见、且人还在笔记详情里时出现：同一屏不出现两个同义入口。 */
  const hostNote = $('[data-host-note]');
  if (fab && inlineSave && hostNote && 'IntersectionObserver' in window) {
    const seen = { inline: true, host: true };
    const paintFab = () => fab.classList.toggle('is-shown', !seen.inline && seen.host);
    const watch = (node, key) => new IntersectionObserver(entries => {
      entries.forEach(entry => { seen[key] = entry.isIntersecting; });
      paintFab();
    }).observe(node);
    watch(inlineSave, 'inline');
    watch(hostNote, 'host');
  } else {
    fab?.classList.add('is-shown');
  }

  /* ---------- 身份：默认采用、一眼可见、一步更正 ---------- */

  function paintIdentity() {
    const { name, detected, corrected } = state.identity;
    const label = $('[data-identity-name]');
    if (label) label.textContent = name;
    const badge = $('[data-identity-badge]');
    if (badge) badge.textContent = corrected ? '你改过' : '按当前页面';
    const source = $('[data-identity-source]');
    if (source) source.textContent = corrected ? `原识别为 ${detected}` : '默认采用，可以改';
    if (identityEl) identityEl.dataset.identityState = corrected ? 'corrected' : 'default';
    paintHome();
  }

  /* 身份的三种结果之外，还有「正在认」「认不出」两种退化态：预览用 ?state=loading|unreadable。
     退化态下「下一步」灰掉并说明原因（DESIGN-SYSTEM §8），不能猜一个号收进去。 */
  const PREVIEW_STATE = new URLSearchParams(location.search).get('state');
  function paintIdentityState(kind) {
    const ok = kind !== 'loading' && kind !== 'unreadable';
    state.identityKind = ok ? 'ok' : kind;
    if (identityEl) identityEl.hidden = !ok;
    const loading = $('[data-identity-loading]');
    if (loading) loading.hidden = kind !== 'loading';
    const unreadable = $('[data-identity-unreadable]');
    if (unreadable) unreadable.hidden = kind !== 'unreadable';
    $$('[data-step-go="note"]').forEach(item => { item.disabled = !ok; });
    paintHome();
    paintSteps();
  }

  $('[data-identity-retry]')?.addEventListener('click', () => {
    paintIdentityState('loading');
    window.setTimeout(() => paintIdentityState('ok'), 900);
  });
  $('[data-identity-manual]')?.addEventListener('click', () => {
    paintIdentityState('ok');
    $('[data-identity-edit]')?.click();
  });

  function closeIdentityForm() {
    const form = $('[data-identity-form]');
    if (form) form.hidden = true;
    $('[data-identity-edit]')?.setAttribute('aria-expanded', 'false');
  }

  $('[data-identity-edit]')?.addEventListener('click', event => {
    const form = $('[data-identity-form]');
    if (!form) return;
    form.hidden = false;
    event.currentTarget.setAttribute('aria-expanded', 'true');
    const input = $('#identity-input');
    if (input) { input.value = state.identity.name; input.focus(); input.select(); }
  });

  $('[data-identity-cancel]')?.addEventListener('click', () => {
    closeIdentityForm();
    $('[data-identity-edit]')?.focus();
  });

  $('[data-identity-apply]')?.addEventListener('click', () => {
    const input = $('#identity-input');
    const name = (input?.value || '').trim();
    // 空着就在字段上说，不弹提示：错误留在出错的地方
    if (!name) { input?.setAttribute('aria-invalid', 'true'); input?.focus(); return; }
    input?.removeAttribute('aria-invalid');
    state.identity = { ...state.identity, name, corrected: name !== state.identity.detected };
    paintIdentity();
    closeIdentityForm();
    // 名字、徽标、标题预览都已经在眼前变了：不再弹「账号改成…」（gate 16）
    $('[data-identity-edit]')?.focus();
  });

  // 更正框里按 Esc 只收更正框，不关弹窗。
  $('#identity-input')?.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); $('[data-identity-apply]')?.click(); }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeIdentityForm(); $('[data-identity-edit]')?.focus(); }
  });

  // Esc 按叠放顺序一层一层收：右键菜单 → 气泡 → 收藏弹窗 → 详情浮层 → 账号气泡。
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (ctxState.open) { event.preventDefault(); closeCtxMenu(); return; }
    if (nbState.open) { event.preventDefault(); closeNotebookPop(); return; }
    if (cardState.openCard) { event.preventDefault(); closeCardPop(); return; }
    if (state.open) { event.preventDefault(); close(); return; }
    if (overlayState.open) { event.preventDefault(); closeDetail(); return; }
    if (accountState.open) { event.preventDefault(); closeAccountPanel(); return; }
  });

  /* ---------- 第 2 步：收进红笺 ---------- */

  $('[data-capture-confirm]')?.addEventListener('click', () => {
    const path = currentPath();
    const annotation = $('#inject-note')?.value.trim() || '';
    const tags = $$('[data-inject-chips] .chip[aria-pressed="true"]').map(chip => chip.textContent.trim());
    const starred = $('[data-inject-star]')?.getAttribute('aria-pressed') === 'true';
    // 在第 1 步直接确认（键盘或别的入口）等于「号 + 笔记一起收」。
    commitAccount();
    markSaved(path);
    paintHome();
    close();
    // 一条提示说两件看不见的事：落在了哪、标签页标题改成了什么；带「撤销」。按钮自己已经写着「已收进红笺」。
    const signature = signatureText();
    document.title = signature;
    UI.toast(`已收进 ${path}，标签页标题改成「${signature}」${starred ? '，已标星' : ''}`,
      { label: '撤销', run: () => undoSave() });
  });

  panel?.addEventListener('change', event => {
    if (event.target.matches(STAGE_PICK)) paintAccountPick();
  });

  /* 下一步：先把号收下，再切到第 2 步。 */
  $('[data-step-next]')?.addEventListener('click', () => {
    confirmAccount();
    goStep('note');
  });

  // 「上一步」同时就是「回第 1 步改方向或账号」：一个按钮，不再三处各放一个。
  $('[data-step-prev]')?.addEventListener('click', () => goStep('account'));

  $$('[data-step-go]').forEach(item => {
    item.addEventListener('click', () => {
      const key = item.getAttribute('data-step-go');
      if (key === 'note') confirmAccount();
      goStep(key);
    });
  });

  /* 只收这个号：第 1 步落库，笔记不收，弹窗关掉。 */
  $('[data-stage-only]')?.addEventListener('click', () => {
    const path = stageAccountPath();
    commitAccount();
    markSaved(currentPath());
    close();
    UI.toast(`只收了「${state.identity.name}」：已进 ${path}，这条笔记没收`,
      { label: '撤销', run: () => undoSave() });
  });

  /* ---------- 标签与星标：四个面板共用一套 ---------- */

  function bindChips(containerSel, addSel, onAdd) {
    $(containerSel)?.addEventListener('click', event => {
      const add = event.target.closest(addSel);
      if (add) {
        UI.inlineInput(add, {
          placeholder: '新标签',
          onCommit: text => {
            const chip = document.createElement('button');
            chip.className = 'chip';
            chip.type = 'button';
            chip.setAttribute('aria-pressed', 'true');
            chip.textContent = text;
            add.before(chip);
            onAdd?.(text);
          }
        });
        return;
      }
      const chip = event.target.closest('.chip');
      if (!chip) return;
      chip.setAttribute('aria-pressed', chip.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
    });
  }

  function bindMarks(containerSel) {
    $(containerSel)?.addEventListener('click', event => {
      const chip = event.target.closest('.chip');
      if (!chip) return;
      setStar(chip, chip.getAttribute('aria-pressed') !== 'true');
    });
  }

  function setStar(chip, on) {
    if (!chip) return;
    chip.setAttribute('aria-pressed', String(on));
    chip.textContent = on ? '★ 星标' : '☆ 星标';
  }

  bindChips('[data-stage-chips]', '[data-stage-add-tag]');
  bindChips('[data-inject-chips]', '[data-inject-add-tag]');
  bindChips('[data-account-chips]', '[data-account-add-tag]');
  bindChips('[data-card-chips]', '[data-card-add-tag]');
  bindChips('[data-nb-chips]', '[data-nb-add-tag]');
  bindMarks('[data-inject-marks]');
  bindMarks('[data-card-marks]');
  bindMarks('[data-nb-marks]');

  /* ---------- 气泡定位：贴着触发点，跟着页面滚（absolute + 页坐标），放不下就翻面或收进视口 ---------- */

  const GAP = 8;

  function placePop(pop, anchorBox, { side = 'right' } = {}) {
    pop.hidden = false;                 // 先显示才量得到尺寸
    const width = pop.offsetWidth || 0;
    const height = pop.offsetHeight || 0;
    const vw = document.documentElement.clientWidth;
    let left;
    let top;
    if (side === 'below') {
      // 下面放不下就先把页面往上滚一点，让气泡完整落在触发按钮下方，而不是盖住它
      const overflow = anchorBox.bottom + GAP + height - (window.innerHeight - GAP);
      const room = anchorBox.top - GAP;
      if (overflow > 0 && room > 0) {
        const shift = Math.min(overflow, room);
        window.scrollTo({ top: window.scrollY + shift, behavior: 'instant' });
        anchorBox = { left: anchorBox.left, right: anchorBox.right, top: anchorBox.top - shift, bottom: anchorBox.bottom - shift };
      }
      left = anchorBox.right - width;                       // 右边缘对齐触发按钮
      top = anchorBox.bottom + GAP;
      if (top + height > window.innerHeight - GAP) top = Math.max(GAP, window.innerHeight - height - GAP);
    } else {
      left = anchorBox.right + GAP;
      if (left + width > vw - GAP) left = anchorBox.left - width - GAP;
      top = anchorBox.top - GAP;
      if (top + height > window.innerHeight - GAP) top = Math.max(GAP, window.innerHeight - height - GAP);
    }
    left = Math.min(Math.max(GAP, left), vw - width - GAP);
    pop.style.left = `${Math.round(left + window.scrollX)}px`;
    pop.style.top = `${Math.round(Math.max(GAP, top) + window.scrollY)}px`;
  }

  /* ---------- 场景二 · 账号主页：顶栏入口 → 账号气泡 ---------- */

  const profileSave = $('[data-profile-save]');
  const accountPanel = $('[data-account-panel]');
  const accountState = {
    open: false,
    saved: false,
    identity: { name: '晶石记事', detected: '晶石记事', corrected: false }
  };

  function paintAccountIdentity() {
    const { name, detected, corrected } = accountState.identity;
    const label = $('[data-account-identity-name]');
    if (label) label.textContent = name;
    const badge = $('[data-account-identity-badge]');
    if (badge) badge.textContent = corrected ? '你改过' : '按当前主页';
    const source = $('[data-account-identity-source]');
    if (source) source.textContent = corrected ? `原识别为 ${detected}` : '默认采用，可以改';
    const section = $('[data-account-identity]');
    if (section) section.dataset.identityState = corrected ? 'corrected' : 'default';
    paintCardChosen();
  }

  function accountPath() {
    return $('input[name="account-pick"]:checked')?.value || '';
  }

  function paintAccountChosen() {
    const chosen = $('[data-account-chosen]');
    if (chosen) chosen.textContent = accountPath();
    $$('input[name="account-pick"]').forEach(input => {
      input.closest('.spick__row')?.classList.toggle('spick__row--on', input.checked);
    });
    paintCardChosen();
  }

  function closeAccountForm() {
    const form = $('[data-account-identity-form]');
    if (form) form.hidden = true;
    $('[data-account-identity-edit]')?.setAttribute('aria-expanded', 'false');
  }

  function openAccountPanel() {
    if (!accountPanel || !profileSave) return;
    accountState.open = true;
    profileSave.setAttribute('aria-expanded', 'true');
    paintAccountChosen();
    placePop(accountPanel, profileSave.getBoundingClientRect(), { side: 'below' });
    $('input[name="account-pick"]:checked')?.focus({ preventScroll: true });
  }

  function closeAccountPanel() {
    if (!accountPanel) return;
    accountState.open = false;
    accountPanel.hidden = true;
    closeAccountForm();
    profileSave?.setAttribute('aria-expanded', 'false');
    profileSave?.focus({ preventScroll: true });
  }

  profileSave?.addEventListener('click', () => {
    if (accountState.saved) { UI.toast('这个号已经在红笺里了'); return; }
    if (accountState.open) closeAccountPanel();
    else openAccountPanel();
  });

  $('[data-account-cancel]')?.addEventListener('click', closeAccountPanel);

  accountPanel?.addEventListener('change', event => {
    if (event.target.matches('input[name="account-pick"]')) paintAccountChosen();
  });

  $('[data-account-identity-edit]')?.addEventListener('click', event => {
    const form = $('[data-account-identity-form]');
    if (!form) return;
    form.hidden = false;
    event.currentTarget.setAttribute('aria-expanded', 'true');
    const input = $('#account-identity-input');
    if (input) { input.value = accountState.identity.name; input.focus(); input.select(); }
  });

  $('[data-account-identity-cancel]')?.addEventListener('click', () => {
    closeAccountForm();
    $('[data-account-identity-edit]')?.focus();
  });

  $('#account-identity-input')?.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); $('[data-account-identity-apply]')?.click(); }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeAccountForm(); $('[data-account-identity-edit]')?.focus(); }
  });

  $('[data-account-identity-apply]')?.addEventListener('click', () => {
    const name = ($('#account-identity-input')?.value || '').trim();
    if (!name) { UI.toast('先写一个账号名，或者点取消'); return; }
    accountState.identity = { ...accountState.identity, name, corrected: name !== accountState.identity.detected };
    paintAccountIdentity();
    closeAccountForm();
    UI.toast(`账号改成「${name}」，以后这个号的笔记都归它`);
  });

  $('[data-account-confirm]')?.addEventListener('click', () => {
    const path = accountPath();
    const note = ($('#account-note')?.value || '').trim();
    const tags = $$('[data-account-chips] .chip[aria-pressed="true"]').map(chip => chip.textContent.trim());
    accountState.saved = true;
    localStorage.setItem(LAST_KEY, path.includes(' / ') ? path : state.last);
    if (profileSave) { profileSave.textContent = '已收进红笺'; profileSave.classList.add('is-saved'); }
    closeAccountPanel();
    UI.toast(`已把「${accountState.identity.name}」收进 ${path}${note ? '，备注已带上' : ''}${tags.length ? `，标签 ${tags.join('、')}` : ''}；这个号以后的笔记会自动落到它下面`);
  });

  /* ---------- 场景二 · 网格卡片：书签角标 → 快捷气泡 ---------- */

  const pop = $('[data-card-pop]');
  const cardState = { openCard: null, anchor: null };
  const CARD_TITLES = {
    c1: '水晶寓意合集，你戴对了吗？',
    c2: '十二星座幸运 · 宝石',
    c3: '11月22日水晶手串推荐',
    c4: '上新｜今天是粉色的少女心',
    c5: '好喜欢我的紫水晶'
  };

  /* 主页网格上的笔记都是主页主人的：归属 = 这个号所在的方向 / 这个号，不给选。 */
  function cardPath() {
    return `${accountPath() || '串珠领域 / 蓝色水晶'} / ${accountState.identity.name}`;
  }

  function paintCardChosen() {
    const chosen = $('[data-card-chosen]');
    if (chosen) chosen.textContent = cardPath();
  }

  function openCardPop(id, chip) {
    if (!pop) return;
    cardState.openCard = id;
    cardState.anchor = chip;
    const title = $('[data-card-pop-title]');
    if (title) title.textContent = CARD_TITLES[id] || '这条笔记';
    const cover = $('[data-card-pop-cover]');
    const cardCover = chip.closest('.gcard')?.querySelector('.gcard__cover');
    if (cover && cardCover) cover.src = cardCover.src;
    setStar($('[data-card-star]'), false);
    const note = $('#card-note');
    if (note) note.value = '';
    paintCardChosen();
    placePop(pop, chip.getBoundingClientRect(), { side: 'right' });
    pop.focus({ preventScroll: true });
  }

  function closeCardPop() {
    if (!pop) return;
    const anchor = cardState.anchor;
    cardState.openCard = null;
    cardState.anchor = null;
    pop.hidden = true;
    anchor?.focus({ preventScroll: true });
  }

  $$('[data-card-save]').forEach(chip => {
    chip.addEventListener('click', () => {
      if (chip.classList.contains('is-on')) { UI.toast('这条已经收进红笺了，在侧边栏能找到'); return; }
      if (cardState.openCard === chip.getAttribute('data-card-save')) { closeCardPop(); return; }
      openCardPop(chip.getAttribute('data-card-save'), chip);
    });
  });

  $('[data-card-cancel]')?.addEventListener('click', closeCardPop);

  $('[data-card-confirm]')?.addEventListener('click', () => {
    if (!cardState.openCard) return;
    const path = cardPath();
    const note = ($('#card-note')?.value || '').trim();
    const tags = $$('[data-card-chips] .chip[aria-pressed="true"]').map(chip => chip.textContent.trim());
    const starred = $('[data-card-star]')?.getAttribute('aria-pressed') === 'true';
    const title = $('[data-card-pop-title]')?.textContent || '这条笔记';
    const chip = $(`[data-card-save="${cardState.openCard}"]`);
    closeCardPop();
    if (chip) {
      chip.classList.add('is-on');
      chip.setAttribute('aria-label', `「${title}」已收进红笺`);
    }
    UI.toast(`「${title}」已收进 ${path}${starred ? '，已标星' : ''}${tags.length ? `，标签 ${tags.join('、')}` : ''}${note ? '，批注已带上' : ''}`, {
      label: '撤销',
      run: () => {
        chip?.classList.remove('is-on');
        chip?.setAttribute('aria-label', `把「${title}」收进红笺`);
        UI.toast(`已撤销，「${title}」没有收进红笺`);
      }
    });
  });

  /* ---------- 场景三 · 右键记个笔记 ----------
   * 原型在模拟宿主页上监听 contextmenu，弹自己的菜单演示交互；真实扩展由 Chrome 右键菜单提供这一项。 */
  const ctxMenu = $('[data-ctx-menu]');
  const nbPop = $('[data-notebook-pop]');
  const ctxState = { open: false, x: 0, y: 0 };
  const nbState = { open: false, count: 0 };

  function openCtxMenu(x, y) {
    if (!ctxMenu) return;
    ctxState.open = true;
    ctxState.x = x;
    ctxState.y = y;
    ctxMenu.hidden = false;
    const box = ctxMenu.getBoundingClientRect();
    ctxMenu.style.left = `${Math.round(Math.min(x, window.innerWidth - box.width - GAP))}px`;
    ctxMenu.style.top = `${Math.round(Math.min(y, window.innerHeight - box.height - GAP))}px`;
    $('[data-ctx-notebook]')?.focus();
  }

  function closeCtxMenu() {
    if (!ctxMenu) return;
    ctxState.open = false;
    ctxMenu.hidden = true;
  }

  document.addEventListener('click', event => {
    if (ctxState.open && !event.target.closest('[data-ctx-menu]')) closeCtxMenu();
  });
  document.addEventListener('scroll', () => { if (ctxState.open) closeCtxMenu(); }, true);

  $('[data-notebook-page]')?.addEventListener('contextmenu', event => {
    event.preventDefault();
    openCtxMenu(event.clientX, event.clientY);
  });

  function nbPath() {
    return $('input[name="nb-pick"]:checked')?.value || '';
  }

  function paintNbChosen() {
    const chosen = $('[data-nb-chosen]');
    if (chosen) chosen.textContent = nbPath();
    $$('input[name="nb-pick"]').forEach(input => {
      input.closest('.spick__row')?.classList.toggle('spick__row--on', input.checked);
    });
  }

  function openNotebookPop() {
    if (!nbPop) return;
    nbState.open = true;
    // 划选的原文自动变成引文：用户亲手选的可见文本，可改；没划选就整段不出现。
    const quote = (window.getSelection?.().toString() || '').trim();
    const quoteBox = $('[data-nb-quote]');
    const quoteSection = quoteBox?.closest('.pick');
    if (quoteSection) quoteSection.hidden = !quote;
    if (quoteBox) quoteBox.value = quote;
    const preferred = $$('input[name="nb-pick"]').find(input => input.value === state.last)
      || $('input[name="nb-pick"]:checked');
    if (preferred) preferred.checked = true;
    setStar($('[data-nb-star]'), false);
    const note = $('#nb-note');
    if (note) note.value = '';
    paintNbChosen();
    const x = ctxState.x || window.innerWidth / 2;
    const y = ctxState.y || 120;
    placePop(nbPop, { left: x, right: x, top: y, bottom: y }, { side: 'right' });
    nbPop.focus({ preventScroll: true });
  }

  function closeNotebookPop() {
    if (!nbPop) return;
    nbState.open = false;
    nbPop.hidden = true;
    closeCtxMenu();
  }

  $('[data-ctx-notebook]')?.addEventListener('click', () => {
    closeCtxMenu();
    openNotebookPop();
  });

  $('[data-nb-cancel]')?.addEventListener('click', closeNotebookPop);

  nbPop?.addEventListener('change', event => {
    if (event.target.matches('input[name="nb-pick"]')) paintNbChosen();
  });

  $('[data-nb-confirm]')?.addEventListener('click', () => {
    const path = nbPath();
    const note = ($('#nb-note')?.value || '').trim();
    const starred = $('[data-nb-star]')?.getAttribute('aria-pressed') === 'true';
    const hasQuote = $('[data-nb-quote]')?.closest('.pick')?.hidden === false;
    nbState.count += 1;
    state.last = path;
    localStorage.setItem(LAST_KEY, path);
    const receipt = $('[data-notebook-receipt]');
    const receiptText = $('[data-notebook-receipt-text]');
    if (receipt && receiptText) {
      receipt.hidden = false;
      receiptText.textContent = `第 ${nbState.count} 条记到 ${path}${hasQuote ? '，引文已带上' : ''}${starred ? '，已标星' : ''}`;
    }
    closeNotebookPop();
    UI.toast(`已记到 ${path}${hasQuote ? '，引文已带上' : ''}${starred ? '，已标星' : ''}${note ? '，批注已带上' : ''}`);
  });

  /* ---------- 场景二延伸 · 点卡片进来的笔记详情浮层 ----------
   * 真实小红书从主页点卡片是用浮层开详情（换路由），content script 会重判一次页面；
   * 浮层也是详情栏：作者行入口与收藏弹窗照常工作。 */
  const overlay = $('[data-detail-overlay]');
  const overlayState = { open: false, id: null };
  const CARD_TEXT = {
    c1: '每种颜色对应一个说法，图里都标了；拿不准就先戴单色，叠戴是进阶玩法。',
    c2: '星座石按生日对号入座就行，同一颗戴久了换着戴也没问题。',
    c3: '这一批海蓝宝净度很好，茶晶适合压心情，绿幽灵看个人喜好。',
    c4: '粉晶配金线或者绒绳，配银线会显灰；上手试过再决定。',
    c5: '紫水晶这一串色不均才是真的，太均匀的要留个心眼。'
  };

  function openDetail(id, cardEl) {
    if (!overlay) return;
    overlayState.open = true;
    overlayState.id = id;
    const title = $('[data-detail-title]');
    if (title) title.textContent = CARD_TITLES[id] || '这条笔记';
    const text = $('[data-detail-text]');
    if (text) text.textContent = CARD_TEXT[id] || CARD_TEXT.c1;
    const cover = $('[data-detail-cover]');
    const cardCover = cardEl?.querySelector('.gcard__cover');
    if (cover && cardCover) cover.src = cardCover.src;
    overlay.hidden = false;
    $('[data-detail-save]')?.focus();
  }

  function closeDetail() {
    if (!overlay) return;
    overlayState.open = false;
    overlayState.id = null;
    overlay.hidden = true;
    // 浮层里可能把弹窗切到了那条笔记；关掉浮层就还回场景一的那条
    state.captureTitle = SCENE_TITLE;
    state.identity = { name: SCENE_AUTHOR, detected: SCENE_AUTHOR, corrected: false };
    paintIdentity();
  }

  $$('[data-card-open]').forEach(button => {
    button.addEventListener('click', event => {
      event.preventDefault();
      openDetail(button.getAttribute('data-card-open'), button.closest('.gcard'));
    });
  });

  $$('[data-noteview-close]').forEach(node => node.addEventListener('click', closeDetail));

  $('[data-detail-save]')?.addEventListener('click', () => {
    const title = $('[data-detail-title]')?.textContent || '这条笔记';
    const author = $('[data-detail-author]')?.textContent || '晶石记事';
    openCaptureFor(title, author);
  });

  // 弹窗在加载时就开着：这一页讲的就是它。关掉后作者行入口和浮标都能再打开。
  applyLastPath();
  paintAccountPick();
  paintIdentity();
  paintAccountIdentity();
  paintAccountChosen();
  paintSteps();
  paintEntries();
  // 预览退化态最后套上，免得被上面的初始绘制盖掉
  if (PREVIEW_STATE === 'loading' || PREVIEW_STATE === 'unreadable') paintIdentityState(PREVIEW_STATE);
})();
