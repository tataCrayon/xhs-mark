/* 阅读器（v0.7 重做）。规范见 ./DESIGN-SYSTEM.md。
 *
 * 一屏只做一件事：读一条收进来的笔记，顺手记批注、打标签。其余都是这件事的边角：
 *   - 导航只有左上角一个「返回」+ 每一级都能点的面包屑（UI.goManager）
 *   - 离开插件只有一个「打开原页」（UI.openOriginal：开着就切过去，关了才新开）
 *   - 批注自动保存（UI.autosave），没有「存批注」按钮
 *   - 「归档」可撤销并自动翻到下一条；「删除」在最底下，先确认、删完也能撤销
 *   - 归属只读；换方向是整个账号的事，去管理页做
 *
 * 预览参数（检查状态用，不是功能）：
 *   ?note=n1|n2|n3   从哪一条开始（默认 n1，中间那条，前后都能翻）
 *   ?cover=0         没存下封面：封面缩成一块小色签，正文拿走宽度
 *   ?tab=open|drifted|closed   这条笔记所在标签页的三种状态（默认 drifted）
 *   ?body=missing    收藏时正文没加载出来
 *   ?long=1          极长标题 + 极长正文
 */
(() => {
  'use strict';

  const UI = window.UI;
  if (!UI) return;

  const { $ } = UI;
  const params = new URLSearchParams(window.location.search);

  /* 顺序 = 管理页网格里这个账号的笔记顺序（收藏时间倒序）。 */
  const NOTES = [
    {
      id: 'n2',
      title: '素银叠戴的两种戴法',
      owner: '花扑HUAPU',
      meta: '2026-09-10 发布 · 山东',
      cover: './assets/img/note-suyin.jpg',
      alt: '手腕上叠戴的银色细手镯，冷调自然光',
      body: '素银最怕的是叠成一坨。两条不同粗细分开戴，中间留一根手指的距离，光从缝里进去才好看。\n\n细的那条戴靠近手腕的位置，粗的往上挪两厘米，视觉上拉长。冬天配毛衣也不打结。',
      tags: ['#素银', '#叠戴'],
      stats: ['♡ 1,206', '收藏 412', '评论 33'],
      path: ['串珠领域', '做手链的', '花扑HUAPU'],
      annotation: '细在上、粗在下这个顺序要记住，之前总是反着戴。',
      chips: ['配色参考'],
      titleText: '花扑HUAPU · 素银叠戴'
    },
    {
      id: 'n1',
      title: '安静的蓝调色 淡淡的天空蓝',
      owner: '花扑HUAPU',
      meta: '2026-09-14 发布 · 山东',
      cover: './assets/img/note-lanjing.jpg',
      alt: '浅蓝色蓝水晶珠手链，被手指提起，暖木色桌面，桌上有一杯咖啡',
      body: '这串是今年最想复刻的一条。\n\n蓝晶是雾蓝色的，不是那种很冲的蓝，光下会偏一点点灰，配 0.3mm 的银线刚好。线留 2cm 余量绕两圈，手围 15 的姐妹直接照抄就行。\n\n视频里那条是同款，不是我拍得好，是石头本身就很安静。🌸',
      tags: ['#串珠', '#蓝水晶', '#手链搭配'],
      stats: ['♡ 2,418', '收藏 863', '评论 57'],
      path: ['串珠领域', '做手链的', '花扑HUAPU'],
      annotation: '她的配线留了 2cm 余量，耳环也能照抄。蓝晶和银线一起拍比单拍好看，下次找她要配色号。',
      chips: ['配色参考', '待复刻'],
      titleText: '花扑HUAPU · 安静的蓝调色'
    },
    {
      id: 'n3',
      title: '和田白玉配绳收尾',
      owner: '花扑HUAPU',
      meta: '2026-09-02 发布 · 山东',
      cover: './assets/img/note-baiyu.jpg',
      alt: '白色和田玉珠手链配红绳，浅色亚麻布上',
      body: '白玉配红绳是干净的做法，但收尾最容易废。\n\n烧绳头的时候离珠子留出三毫米，烫完立刻按平，别让它鼓起来。收尾藏在最后一颗珠子的孔里，正面完全看不出来。',
      tags: ['#和田玉', '#配绳'],
      stats: ['♡ 986', '收藏 328', '评论 21'],
      path: ['串珠领域', '做手链的', '花扑HUAPU'],
      annotation: '',
      chips: ['待复刻'],
      titleText: '花扑HUAPU · 和田白玉配绳'
    }
  ];

  const PAGE_TITLE = '小红书 - 你的生活兴趣社区';
  const TAB_STATES = ['open', 'drifted', 'closed'];

  /* ---------- 预览参数 ---------- */

  if (params.get('cover') === '0') NOTES.forEach(note => { note.cover = ''; });
  if (params.get('body') === 'missing') NOTES.forEach(note => { note.body = ''; });
  if (params.get('long') === '1') {
    const note = NOTES[1];
    note.title = '安静的蓝调色 淡淡的天空蓝｜雾蓝晶配 0.3mm 银线的完整做法、手围对照和三种收尾方式（附配色号）';
    note.body = Array.from({ length: 6 }, () => note.body).join('\n\n');
  }

  const startTab = TAB_STATES.includes(params.get('tab')) ? params.get('tab') : 'drifted';
  const startId = params.get('note') || 'n1';

  const state = {
    list: [...NOTES],
    index: Math.max(0, NOTES.findIndex(note => note.id === startId)),
    annotations: new Map(NOTES.map(note => [note.id, note.annotation])),
    chips: new Map(NOTES.map(note => [note.id, [...note.chips]])),
    pool: ['配色参考', '待复刻', '灵感', '配绳'],
    starred: new Set(),
    tabs: new Map(NOTES.map(note => [note.id, startTab])),
    lastRemoval: ''
  };

  const current = () => state.list[state.index];
  const account = () => (current() || NOTES[0]).path[2];
  const shortTitle = title => (title.length > 14 ? `${title.slice(0, 14)}…` : title);
  const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const focusHref = target => `./manager.html?focus=${encodeURIComponent(target)}`;

  const setText = (selector, value) => {
    const node = $(selector);
    if (node) node.textContent = value;
  };

  /* ---------- 渲染 ---------- */

  function renderCrumb(note) {
    const crumb = $('[data-crumb]');
    if (!crumb) return;
    const path = note ? note.path : NOTES[0].path;
    const links = path
      .map(part => `<a href="${focusHref(part)}" data-go="${escapeHtml(part)}">${escapeHtml(part)}</a>`)
      .join('<span class="crumb__sep" aria-hidden="true">/</span>');
    crumb.innerHTML = note
      ? `${links}<span class="crumb__sep" aria-hidden="true">/</span><span class="reader-bar__here" aria-current="page" title="${escapeHtml(note.title)}">${escapeHtml(note.title)}</span>`
      : links;
  }

  function tileHue(text) {
    let hash = 0;
    for (const ch of text) hash = (hash * 31 + ch.codePointAt(0)) % 360;
    return hash;
  }

  function renderCover(note) {
    const article = $('[data-note]');
    const cover = $('[data-note-cover]');
    const tile = $('[data-note-tile]');
    const hasCover = Boolean(note.cover) && !note.coverBroken;
    article?.classList.toggle('reader__note--nocover', !hasCover);
    if (cover && hasCover) {
      cover.src = note.cover;
      cover.alt = note.alt;
      cover.onerror = () => { note.coverBroken = true; renderCover(note); };
    }
    if (tile) {
      tile.hidden = hasCover;
      tile.textContent = note.title.replace(/\s/g, '').slice(0, 2);
      tile.style.setProperty('--tile-h', String(tileHue(note.title)));
    }
  }

  function renderChips(note) {
    const holder = $('[data-note-chips]');
    if (!holder) return;
    const active = state.chips.get(note.id) || [];
    holder.innerHTML = state.pool
      .map(name => `<button class="chip" type="button" aria-pressed="${active.includes(name)}" data-chip="${escapeHtml(name)}">${escapeHtml(name)}</button>`)
      .join('');
  }

  function renderTab(note) {
    const holder = $('[data-tab]');
    if (!holder) return;
    const tab = state.tabs.get(note.id);
    holder.dataset.tabState = tab;
    const copy = {
      open: ['页签开着，标题已是红笺标题', note.titleText],
      drifted: ['页签开着，标题被网页换掉了', `现在显示「${PAGE_TITLE}」`],
      closed: ['页签已关', '点「打开原页」会新开一个，标题照样是红笺标题']
    }[tab];
    setText('[data-tab-status]', copy[0]);
    setText('[data-tab-title]', copy[1]);
    const fix = $('[data-write-title]');
    if (fix) fix.hidden = tab !== 'drifted';
  }

  function renderPager() {
    const prev = state.list[state.index - 1];
    const next = state.list[state.index + 1];
    const prevButton = $('[data-reader-prev]');
    const nextButton = $('[data-reader-next]');
    if (prevButton) {
      prevButton.disabled = !prev;
      prevButton.setAttribute('aria-label', prev ? `上一篇：${prev.title}` : '已是第一篇');
      setText('[data-prev-title]', prev ? prev.title : '已是第一篇');
    }
    if (nextButton) {
      nextButton.disabled = !next;
      nextButton.setAttribute('aria-label', next ? `下一篇：${next.title}` : '已是最后一篇');
      setText('[data-next-title]', next ? next.title : '已是最后一篇');
    }
    $('[data-reader-prev] .reader__pagelabel').hidden = !prev;
    $('[data-reader-next] .reader__pagelabel').hidden = !next;
    setText('[data-reader-index]', `第 ${state.index + 1} / ${state.list.length} 篇 · 按 ← → 翻页`);
  }

  function renderStatus(note) {
    const text = (state.annotations.get(note.id) || '').trim();
    setText('[data-note-state]', text ? '已存 · 只在本机' : '自动保存 · 只在本机');
  }

  function renderEmpty() {
    $('[data-note]').hidden = true;
    $('[data-reader-side]').hidden = true;
    const empty = $('[data-reader-empty]');
    empty.hidden = false;
    document.body.classList.add('is-empty');
    document.title = '都整理完了 · 红笺';
    renderCrumb(null);
    setText('[data-empty-text]', state.lastRemoval === 'archive'
      ? '刚归档的可以点提示条上的「撤销」放回来；之后在管理页「已归档」里也能找回。'
      : '刚删掉的可以点提示条上的「撤销」放回来，提示条消失后就找不回了。');
    setText('[data-empty-back]', `回到 ${account()}`);
  }

  function render() {
    hideConfirm(false);
    const note = current();
    if (!note) { renderEmpty(); return; }

    $('[data-note]').hidden = false;
    $('[data-reader-side]').hidden = false;
    $('[data-reader-empty]').hidden = true;
    document.body.classList.remove('is-empty');

    document.title = `${note.title} · 红笺`;
    renderCrumb(note);

    const title = $('[data-note-title]');
    if (title) {
      title.textContent = note.title;
      title.classList.toggle('reader__title--long', note.title.length > 24);
    }
    renderCover(note);

    const owner = $('[data-note-owner]');
    if (owner) {
      owner.textContent = note.owner;
      owner.dataset.go = note.owner;
      owner.href = focusHref(note.owner);
    }
    setText('[data-note-meta]', note.meta);
    const avatar = $('[data-note-avatar]');
    if (avatar) avatar.alt = '';

    const body = $('[data-note-body]');
    if (body) {
      body.textContent = note.body || '收藏的时候页面上还没加载出正文。正文在原页，点上面的「打开原页」去看。';
      body.classList.toggle('reader__body--missing', !note.body);
    }

    const tags = $('[data-note-tags]');
    if (tags) {
      tags.innerHTML = note.tags.map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
      tags.hidden = note.tags.length === 0;
    }
    const stats = $('[data-note-actions]');
    if (stats) stats.innerHTML = note.stats.map(item => `<span>${escapeHtml(item)}</span>`).join('');

    const star = $('[data-reader-star]');
    if (star) {
      const on = state.starred.has(note.id);
      star.setAttribute('aria-pressed', String(on));
      star.textContent = on ? '★ 已星标' : '☆ 星标';
    }

    const annotation = $('[data-note-annotation]');
    if (annotation) annotation.value = state.annotations.get(note.id) || '';
    renderStatus(note);

    renderChips(note);
    setText('[data-note-path]', note.path.join(' / '));
    const goAccount = $('[data-go-account]');
    if (goAccount) goAccount.href = focusHref(note.owner);
    renderTab(note);
    renderPager();
  }

  /* ---------- 翻页 ---------- */

  const annotationField = $('[data-note-annotation]');
  const saver = UI.autosave(annotationField, $('[data-note-state]'), value => {
    const note = current();
    if (note) state.annotations.set(note.id, value);
  });

  function goTo(index, { focusTitle = false } = {}) {
    saver?.flush();
    state.index = index;
    render();
    // 被翻到头的按钮会变成 disabled，焦点不能跟着掉进 body
    const active = document.activeElement;
    if (active && active.disabled) {
      (active.matches('[data-reader-prev]') ? $('[data-reader-next]') : $('[data-reader-prev]'))?.focus();
    }
    if (focusTitle) $('[data-note-title]')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function step(delta) {
    const target = state.index + delta;
    if (target < 0 || target >= state.list.length) return;
    goTo(target);
  }

  $('[data-reader-next]')?.addEventListener('click', () => step(1));
  $('[data-reader-prev]')?.addEventListener('click', () => step(-1));

  document.addEventListener('keydown', event => {
    if (UI.isMeta(event) && event.key === 'Enter') {
      // 自动保存已经在做了；⌘↵ 只是「现在就存」，给习惯按它的人一个确定感
      event.preventDefault();
      saver?.flush();
      if (current() && UI.isTyping(event)) setText('[data-note-state]', '已存 · 只在本机');
      return;
    }
    if (UI.isTyping(event) || event.altKey || UI.isMeta(event)) return;
    if (!current()) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
  });

  /* ---------- 导航：一个返回 + 每级可点的面包屑 ---------- */

  $('[data-reader-back]')?.addEventListener('click', () => {
    saver?.flush();
    UI.goManager(current() ? current().title : account());
  });

  document.addEventListener('click', event => {
    const link = event.target.closest('[data-go], [data-go-account]');
    if (!link || event.button !== 0 || UI.isMeta(event) || event.shiftKey) return;
    event.preventDefault();
    saver?.flush();
    UI.goManager(link.dataset.go || account());
  });

  $('[data-empty-back]')?.addEventListener('click', () => UI.goManager(account()));

  /* ---------- 打开原页 · 星标 · 标签页标题 ---------- */

  $('[data-open-original]')?.addEventListener('click', () => {
    const note = current();
    const tab = state.tabs.get(note.id);
    UI.openOriginal(tab !== 'closed');
    if (tab === 'closed') { state.tabs.set(note.id, 'open'); renderTab(note); }
  });

  $('[data-reader-star]')?.addEventListener('click', () => {
    const note = current();
    if (state.starred.has(note.id)) state.starred.delete(note.id);
    else state.starred.add(note.id);
    render();
  });

  $('[data-write-title]')?.addEventListener('click', () => {
    const note = current();
    state.tabs.set(note.id, 'open');
    renderTab(note);
    UI.toast(`标签页标题已改回「${note.titleText}」`);
  });

  /* ---------- 标签：点一下加上 / 去掉；新标签在胶囊输入里回车 ---------- */

  $('[data-note-chips]')?.addEventListener('click', event => {
    const chip = event.target.closest('[data-chip]');
    if (!chip) return;
    const note = current();
    const list = state.chips.get(note.id) || [];
    const name = chip.dataset.chip;
    state.chips.set(note.id, list.includes(name) ? list.filter(item => item !== name) : [...list, name]);
    renderChips(note);
    $(`[data-chip="${CSS.escape(name)}"]`)?.focus();
  });

  const tagInput = $('[data-tag-input]');
  function commitTag() {
    const text = tagInput.value.trim().replace(/^#/, '');
    if (!text) return;
    const note = current();
    const list = state.chips.get(note.id) || [];
    if (!state.pool.includes(text)) state.pool.push(text);
    if (!list.includes(text)) list.push(text);
    state.chips.set(note.id, list);
    tagInput.value = '';
    renderChips(note);
  }
  tagInput?.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); commitTag(); }
    if (event.key === 'Escape') { event.preventDefault(); tagInput.value = ''; }
  });
  tagInput?.addEventListener('blur', commitTag);

  /* ---------- 归档（可撤销，自动翻到下一条）· 删除（先确认，删完也能撤销） ---------- */

  function removeCurrent(kind) {
    saver?.flush();
    const position = state.index;
    const [removed] = state.list.splice(position, 1);
    if (!removed) return;
    state.lastRemoval = kind;
    // 删掉的是最后一条就停在新的最后一条；一条不剩就进空状态
    state.index = Math.min(position, state.list.length - 1);
    render();
    (current() ? $('[data-note-title]') : $('#reader-empty-title'))?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const verb = kind === 'archive' ? '已归档' : '已删除';
    UI.toast(`${verb}「${shortTitle(removed.title)}」`, {
      label: '撤销',
      run: () => {
        state.list.splice(Math.min(position, state.list.length), 0, removed);
        state.index = state.list.indexOf(removed);
        render();
        $('[data-note-title]')?.focus({ preventScroll: true });
      }
    });
  }

  $('[data-reader-archive]')?.addEventListener('click', () => removeCurrent('archive'));

  const deleteButton = $('[data-reader-delete]');
  const confirmBox = $('[data-delete-confirm]');

  function showConfirm() {
    if (!confirmBox) return;
    confirmBox.hidden = false;
    deleteButton.hidden = true;
    deleteButton.setAttribute('aria-expanded', 'true');
    $('[data-delete-cancel]', confirmBox)?.focus();
  }

  function hideConfirm(restoreFocus = true) {
    if (!confirmBox || confirmBox.hidden) return;
    confirmBox.hidden = true;
    deleteButton.hidden = false;
    deleteButton.setAttribute('aria-expanded', 'false');
    if (restoreFocus) deleteButton.focus();
  }

  deleteButton?.addEventListener('click', showConfirm);
  $('[data-delete-cancel]')?.addEventListener('click', () => hideConfirm());
  $('[data-delete-confirm-go]')?.addEventListener('click', () => removeCurrent('delete'));
  confirmBox?.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); hideConfirm(); }
  });

  render();
})();
