/* Manager prototype: the chrome around the tree — context menu, bulk bar, dialogs, account and
 * scope cards' actions, import/export, the inbox, ?focus= navigation, shortcuts and toasts.
 *
 * Everything here mutates the DOM through window.RedNote and then calls recount()+render(),
 * so this file never re-implements counting or filtering. Every mutation is preceded by a
 * DOM snapshot; undo restores that snapshot, which keeps one mechanism for all actions.
 *
 * 删除策略（DESIGN-SYSTEM §2，v0.7）：
 *   - 能归档就先给归档：每个删除入口旁边都有「归档」，确认框左下角也有「改成归档」。
 *   - 单条笔记、空分支：直接删，5 秒 Toast 带「撤销」。
 *   - 带着笔记的账号 / 方向 / 领域、批量、清空：确认框写明 N（账号数、笔记数、批注数），
 *     按钮写「删除 N 篇笔记」；删领域和清空还要打出名字。删完仍给「撤销」。
 */
(() => {
  'use strict';

  const Red = window.RedNote;
  if (!Red) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const lower = text => String(text || '').trim().toLowerCase();

  const tree = Red.tree;
  const grid = $('[data-note-grid]');
  const bulkbar = $('[data-bulkbar]');
  const menu = $('[data-menu]');
  const dataMenu = $('[data-data-list]');
  const toasts = $('[data-toasts]');
  const inboxList = $('[data-inbox-list]');
  const renameDlg = $('[data-dlg-rename]');
  const moveDlg = $('[data-dlg-move]');
  const tagDlg = $('[data-dlg-tag]');
  const deleteDlg = $('[data-dlg-delete]');
  const importDlg = $('[data-dlg-import]');
  const settingsDlg = $('[data-dlg-settings]');
  const newDlg = $('[data-dlg-new]');
  const addDlg = $('[data-dlg-add]');

  const UNDO_MS = 5000;

  const state = {
    action: null,       // the target the open menu or dialog works on
    menuAnchor: null,
    undo: null,         // { label, restore }
    dialogTarget: null, // frozen copy of the target while a dialog is open
    view: 'work'
  };

  /* ---------- snapshot + undo ---------- */

  function snapshot() {
    return {
      tree: tree.innerHTML,
      grid: grid?.innerHTML || '',
      inbox: inboxList?.innerHTML || '',
      filter: Red.state.filter,
      path: Red.state.selected.path
    };
  }

  function remember(label, before) {
    state.undo = {
      label,
      restore() {
        tree.innerHTML = before.tree;
        if (grid) grid.innerHTML = before.grid;
        if (inboxList) inboxList.innerHTML = before.inbox;
        Red.state.filter = before.filter;
        Red.clearMulti();
        Red.state.query = '';
        Red.recount();
        Red.selectByPath(before.path) || Red.render();
        Red.syncTreeTabStops(null);
        syncInbox();
        toast(`已撤销：${label}`);
      }
    };
  }

  /* ---------- toasts ---------- */

  function toast(text, action) {
    if (!toasts) return null;
    const node = document.createElement('div');
    node.className = 'toast';
    const copy = document.createElement('span');
    copy.textContent = text;
    node.append(copy);
    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'toast__action';
      button.textContent = action.label;
      button.addEventListener('click', () => {
        node.remove();
        action.run();
      });
      node.append(button);
    }
    toasts.append(node);
    window.setTimeout(() => node.remove(), action ? UNDO_MS : 4000);
    while (toasts.children.length > 3) toasts.firstElementChild.remove();
    return node;
  }

  function offerUndo(label) {
    toast(label, {
      label: '撤销',
      run: () => { state.undo?.restore(); state.undo = null; }
    });
  }

  /* ---------- markup builders (shared by move, new, add, inbox and import) ---------- */

  const esc = text => String(text).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
  const pathParts = path => (path || '').split(' / ');

  const twistyMarkup = (label, expanded) => `<button class="node__twisty" type="button" aria-expanded="${expanded}" aria-label="${expanded === 'true' ? '折叠' : '展开'} ${esc(label)}" tabindex="-1">
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5 L7.5 6 L4 9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path></svg>
    </button>`;

  function noteLiMarkup(note) {
    return `<li role="treeitem">
      <a class="node node--note${note.archived ? ' is-archived' : ''}" data-note-id="${esc(note.id)}" href="./manager.html?read=${encodeURIComponent(note.id)}" tabindex="-1">
        <img class="node__thumb" src="${esc(note.cover)}" alt="" width="26" height="34">
        <span class="node__body">
          <span class="node__name">${esc(note.title)}</span>
          <span class="node__meta">${esc(note.rowMeta || note.savedAt || '')}</span>
        </span>
        <span class="node__open" aria-hidden="true">阅读</span>
      </a>
    </li>`;
  }

  function avatarMarkup(owner, src) {
    return src
      ? `<img class="node__avatar" src="${esc(src)}" alt="" width="28" height="28">`
      : `<span class="node__avatar node__avatar--text" aria-hidden="true">${esc(owner.slice(0, 1))}</span>`;
  }

  // An account row always has a group, even an empty one: a twisty with nothing under it is
  // still a real branch you can drop notes into.
  function accountLiMarkup(owner, notes, direction, avatarSrc = '') {
    const src = avatarSrc || notes.find(note => note.avatar)?.avatar || '';
    return `<li role="treeitem" aria-expanded="true" data-node="${esc(owner)}">
      <div class="node node--account">
        ${twistyMarkup(`${owner} 的笔记`, 'true')}
        <button class="node__main" type="button" data-select="account" data-name="${esc(owner)}" data-count="${notes.length}" data-path="${esc(direction.domain)} / ${esc(direction.direction)} / ${esc(owner)}" aria-label="查看 ${esc(owner)} 在 ${esc(direction.direction)} 下的 ${notes.length} 篇笔记" tabindex="-1">
          ${avatarMarkup(owner, src)}
          <span class="node__body">
            <span class="node__titleline">
              <span class="node__name">${esc(owner)}</span>
              <span class="node__badge">${notes.length} 篇</span>
            </span>
          </span>
        </button>
      </div>
      <ul role="group">${notes.map(noteLiMarkup).join('')}</ul>
    </li>`;
  }

  function directionLiMarkup(direction, accounts) {
    const notes = accounts.flatMap(entry => entry.notes);
    return `<li role="treeitem" aria-expanded="true" data-node="${esc(direction.direction)}">
      <div class="node node--direction">
        ${twistyMarkup(direction.direction, 'true')}
        <button class="node__main" type="button" data-select="direction" data-name="${esc(direction.direction)}" data-count="${notes.length}" data-path="${esc(direction.domain)} / ${esc(direction.direction)}" aria-label="查看 ${esc(direction.direction)} 的 ${notes.length} 篇笔记" tabindex="-1">
          <span class="node__body">
            <span class="node__titleline">
              <span class="node__name">${esc(direction.direction)}</span>
              <span class="node__badge">${notes.length} 篇</span>
            </span>
          </span>
        </button>
      </div>
      <ul role="group">${accounts.map(entry => accountLiMarkup(entry.owner, entry.notes, direction)).join('')}</ul>
    </li>`;
  }

  function domainLiMarkup(domain, directions) {
    const notes = directions.flatMap(direction => direction.accounts.flatMap(entry => entry.notes));
    return `<li role="treeitem" aria-expanded="true" data-node="${esc(domain)}">
      <div class="node node--domain">
        ${twistyMarkup(domain, 'true')}
        <button class="node__main" type="button" data-select="domain" data-name="${esc(domain)}" data-count="${notes.length}" data-path="${esc(domain)}" aria-label="查看 ${esc(domain)} 的 ${notes.length} 篇笔记" tabindex="-1">
          <span class="node__body">
            <span class="node__titleline">
              <span class="node__name">${esc(domain)}</span>
              <span class="node__badge">${notes.length} 篇</span>
            </span>
          </span>
        </button>
      </div>
      <ul role="group">${directions.map(direction => directionLiMarkup({ domain, direction: direction.name }, direction.accounts)).join('')}</ul>
    </li>`;
  }

  function cardMarkup(note) {
    const tags = note.tags.map(tag => `<span class="tag">${esc(tag)}</span>`).join('');
    const avatar = note.avatar
      ? `<img class="node__avatar" src="${esc(note.avatar)}" alt="" width="22" height="22">`
      : `<span class="node__avatar node__avatar--text" aria-hidden="true">${esc(note.owner.slice(0, 1))}</span>`;
    return `<div class="notecell">
        <a class="notecard" data-note-id="${esc(note.id)}" data-tags="${esc(note.tags.join(','))}" href="./manager.html?read=${encodeURIComponent(note.id)}" data-note-owner="${esc(note.owner)}" data-note-domain="${esc(note.domain)}" data-note-direction="${esc(note.direction)}" data-has-note="${note.hasNote}"${note.archived ? ' data-archived="true"' : ''}${note.hidden ? ' hidden' : ''}>
          <img class="notecard__cover" src="${esc(note.cover)}" alt="${esc(note.alt || '')}" width="480" height="640">
          <p class="notecard__title">${esc(note.title)}</p>
          <p class="notecard__meta">${avatar}${esc(note.owner)}<span>${esc(note.savedAt)}</span></p>
          ${tags ? `<div class="notecard__tags">${tags}</div>` : ''}
        </a>
        <button class="notecell__more" type="button" tabindex="-1" aria-label="更多操作：${esc(note.title)}" data-card-more>
          <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3.5" cy="8" r="1.3" fill="currentColor"></circle><circle cx="8" cy="8" r="1.3" fill="currentColor"></circle><circle cx="12.5" cy="8" r="1.3" fill="currentColor"></circle></svg>
        </button>
      </div>`;
  }

  /* ---------- model <-> DOM ---------- */

  function readNote(id) {
    const card = Red.cardById(id);
    if (!card) return null;
    const row = Red.rowById(id);
    return {
      id,
      title: Red.cardTitle(card),
      owner: card.dataset.noteOwner,
      domain: card.dataset.noteDomain,
      direction: card.dataset.noteDirection,
      hasNote: card.dataset.hasNote === 'true',
      archived: card.dataset.archived === 'true',
      tags: Red.tagsOf(card),
      cover: $('.notecard__cover', card)?.getAttribute('src') || '',
      alt: $('.notecard__cover', card)?.getAttribute('alt') || '',
      // Local fact: when this note was saved into the tree, not a platform like count.
      savedAt: $('.notecard__meta span', card)?.textContent || '',
      avatar: $('.notecard__meta .node__avatar', card)?.getAttribute('src') || '',
      rowMeta: $('.node__meta', row)?.textContent || '',
      hidden: card.hidden
    };
  }

  function exportModel() {
    const notes = Red.cards().map(card => readNote(card.dataset.noteId)).filter(Boolean);
    const domains = [];
    for (const button of Red.rows().filter(row => row.dataset.select === 'domain')) {
      const domain = { name: button.dataset.name, directions: [] };
      const item = Red.rowItem(button);
      for (const directionButton of $$('[data-select="direction"]', item)) {
        const direction = { name: directionButton.dataset.name, accounts: [] };
        const directionItem = Red.rowItem(directionButton);
        for (const accountButton of $$('[data-select="account"]', directionItem)) {
          const accountItem = Red.rowItem(accountButton);
          direction.accounts.push({
            owner: accountButton.dataset.name,
            notes: $$('.node--note[data-note-id]', accountItem).map(row => row.dataset.noteId)
          });
        }
        domain.directions.push(direction);
      }
      domains.push(domain);
    }
    return { app: '红笺', version: 1, exported: new Date().toISOString(), tree: domains, notes };
  }

  function toMarkdown(model) {
    const byId = new Map(model.notes.map(note => [note.id, note]));
    const lines = ['# 红笺', ''];
    model.tree.forEach(domain => {
      lines.push(`## ${domain.name}`, '');
      domain.directions.forEach(direction => {
        lines.push(`### ${direction.name}`, '');
        direction.accounts.forEach(account => {
          lines.push(`- **${account.owner}**`);
          account.notes.map(id => byId.get(id)).filter(Boolean)
            .forEach(note => lines.push(`  - ${note.title}${note.tags.length ? ` #${note.tags.join(' #')}` : ''}${note.archived ? '（已归档）' : ''}`));
        });
        lines.push('');
      });
    });
    return lines.join('\n');
  }

  function validate(model) {
    if (!model || model.app !== '红笺' || !Array.isArray(model.tree) || !Array.isArray(model.notes)) {
      return '这不是红笺导出的文件：顶层缺 app / tree / notes。';
    }
    const ids = new Set(model.notes.map(note => note.id));
    const referenced = model.tree.flatMap(domain => domain.directions
      .flatMap(direction => direction.accounts.flatMap(account => account.notes)));
    const missing = referenced.filter(id => !ids.has(id));
    if (missing.length) return `树里引用了 ${missing.length} 条不存在的笔记。`;
    return '';
  }

  function renderModel(model) {
    // The exported tree stores note ids, not note objects: resolving them here keeps the
    // markup builders working on one shape, and a dangling id fails loudly instead of
    // rendering "undefined" into an <img src>.
    const byId = new Map(model.notes.map(note => [note.id, note]));
    const treeModel = model.tree.map(domain => ({
      name: domain.name,
      directions: domain.directions.map(direction => ({
        name: direction.name,
        accounts: direction.accounts.map(account => ({
          owner: account.owner,
          notes: account.notes.map(id => byId.get(id)).filter(Boolean)
        }))
      }))
    }));

    tree.innerHTML = treeModel.map(domain => domainLiMarkup(domain.name, domain.directions)).join('');
    if (grid) grid.innerHTML = model.notes.map(note => cardMarkup({ ...note, hidden: true })).join('');
    Red.recount();
    const first = Red.rows().find(row => row.dataset.select === 'domain');
    if (first) Red.selectByPath(Red.rowPath(first));
    else Red.render();
    Red.syncTreeTabStops(null);
  }

  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  /* ---------- targets ---------- */

  const rowByPath = path => Red.rows().find(row => Red.rowPath(row) === path) || null;

  function targetOf(button) {
    const type = button.dataset.select;
    const path = Red.rowPath(button);
    const [domain, direction] = path.split(' / ');
    const item = Red.rowItem(button);
    const notes = item ? $$('.node--note[data-note-id]', item).map(row => row.dataset.noteId) : [];
    const accounts = item ? new Set($$('[data-select="account"]', item).map(row => row.dataset.name)) : new Set();
    if (type === 'account') accounts.add(button.dataset.name);
    const base = { type, label: button.dataset.name, path, domain, notes, accounts: accounts.size };
    if (type === 'account') return { ...base, direction };
    if (type === 'direction') return { ...base, direction: button.dataset.name };
    return { ...base, direction: '' };
  }

  function noteTarget(row) {
    const id = row.dataset.noteId;
    const card = Red.cardById(id);
    const title = card ? Red.cardTitle(card) : $('.node__name', row).textContent.trim();
    return {
      type: 'note', label: title, title, noteId: id, row: Red.rowById(id) || row, notes: [id],
      archived: card?.dataset.archived === 'true', owner: card?.dataset.noteOwner || ''
    };
  }

  // A note can exist under more than one direction (花扑Huapu is both 做手链的 and ins 风),
  // so moving it must address the row it was dropped from, not "the" row with that id.
  function noteRowPath(row) {
    return row.closest('[role="treeitem"]')?.parentElement?.closest('[role="treeitem"]')
      ?.querySelector('[data-select]')?.dataset.path || '';
  }

  const annotatedIn = ids => ids.filter(id => Red.cardById(id)?.dataset.hasNote === 'true').length;
  const typeWord = type => ({ domain: '领域', direction: '方向', account: '账号', note: '笔记' }[type] || '');

  /* ---------- context menu (tree rows and note cards share one) ---------- */

  // The menu lists what this object can do, in this order: go somewhere, change it, put it
  // away, delete it. Items that do not apply are left out rather than greyed, so a 领域's menu
  // is five lines and not a wall of disabled entries.
  function configureMenu(target) {
    const type = target.type;
    const n = target.notes.length;
    const plan = {
      open: type === 'note' ? '阅读' : type === 'account' ? '看主页' : null,
      original: type === 'note' || type === 'account' ? '打开原页' : null,
      move: type === 'note' ? '移动到…' : type === 'account' ? '换方向…' : null,
      rename: type === 'note' ? null : '改名',
      new: type === 'domain' ? '在这里新建方向' : null,
      tag: type === 'note' ? '加标签' : type === 'domain' || !n ? null : `给 ${n} 篇加标签`,
      copy: type === 'note' ? '复制原页链接' : type === 'account' ? '复制主页链接' : null,
      archive: type === 'note' ? (target.archived ? '恢复（取消归档）' : '归档') : n ? `归档 ${n} 篇` : null,
      delete: type === 'note' ? '删除' : `删除${typeWord(type)}${n ? '…' : ''}`
    };
    $$('[data-action]', menu).forEach(item => {
      const label = plan[item.dataset.action];
      item.hidden = !label;
      item.disabled = false;
      item.removeAttribute('aria-disabled');
      if (label) item.firstChild.textContent = label;
    });
    const openSep = $('[data-sep="open"]', menu);
    if (openSep) openSep.hidden = !plan.open && !plan.original;
  }

  function openMenu(target, x, y, anchor) {
    closeDataMenu();
    state.action = target;
    state.menuAnchor = anchor || null;
    configureMenu(target);
    menu.hidden = false;
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - box.width - 12))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - box.height - 12))}px`;
    $('[data-action]:not([hidden]):not(:disabled)', menu)?.focus();
  }

  function closeMenu(restore = true) {
    if (menu.hidden) return;
    menu.hidden = true;
    if (restore) state.menuAnchor?.focus?.();
  }

  function targetFromEventNode(node) {
    const branch = node.closest('[data-select]');
    if (branch) return { target: targetOf(branch), anchor: branch };
    const noteRow = node.closest('.node--note');
    if (noteRow) return { target: noteTarget(noteRow), anchor: noteRow };
    const card = node.closest('.notecell')?.querySelector('[data-note-owner]');
    if (card) return { target: noteTarget(Red.rowById(card.dataset.noteId) || card), anchor: card };
    return null;
  }

  tree.addEventListener('contextmenu', event => {
    const found = targetFromEventNode(event.target);
    if (!found) return;
    event.preventDefault();
    openMenu(found.target, event.clientX, event.clientY, found.anchor);
  });

  grid?.addEventListener('contextmenu', event => {
    const found = targetFromEventNode(event.target);
    if (!found) return;
    event.preventDefault();
    openMenu(found.target, event.clientX, event.clientY, found.anchor);
  });

  // The ⋯ on a card is the visible door to the same menu; the card itself only ever reads.
  grid?.addEventListener('click', event => {
    const more = event.target.closest('[data-card-more]');
    if (!more) return;
    event.preventDefault();
    const found = targetFromEventNode(more);
    if (!found) return;
    const box = more.getBoundingClientRect();
    openMenu(found.target, box.right - 200, box.bottom + 4, found.anchor);
  });

  /* ---------- 检查器（方案 B）：选中账号看账号，点一张卡就看这条笔记 ----------
   * 卡片本身仍是链接：⌘ / Ctrl / Shift / Alt 点照旧在新页签打开阅读器；普通点击改成「选中」，
   * 把这一条放进右栏，整理笔记（批注、标签、页签标题）不用离开管理页。 */
  const insp = {
    panel: $('[data-note-inspector]'),
    ownerTab: $('[data-insp-owner-tab]'),
    noteTab: $('[data-insp-note-tab]'),
    noteId: ''
  };

  function scopeSelected() {
    const type = Red.state.selected?.type;
    return type === 'domain' || type === 'direction';
  }

  function showInspector(which) {
    const onNote = which === 'note' && Boolean(insp.noteId);
    const account = $('[data-account-panel]');
    const scope = $('[data-scope-panel]');
    if (account) account.hidden = onNote || scopeSelected();
    if (scope) scope.hidden = onNote || !scopeSelected();
    if (insp.panel) insp.panel.hidden = !onNote;
    if (insp.ownerTab) {
      insp.ownerTab.classList.toggle('is-on', !onNote);
      insp.ownerTab.setAttribute('aria-selected', String(!onNote));
    }
    if (insp.noteTab) {
      insp.noteTab.classList.toggle('is-on', onNote);
      insp.noteTab.setAttribute('aria-selected', String(onNote));
      insp.noteTab.disabled = !insp.noteId;
      insp.noteTab.title = insp.noteId ? '' : '先点一张笔记卡';
    }
  }

  function paintNoteInspector(id) {
    const card = Red.cardById(id);
    if (!card) { showInspector('owner'); return; }
    const model = readNote(id);
    const panel = insp.panel;
    const set = (selector, text) => { const node = $(selector, panel); if (node) node.textContent = text; };
    const cover = $('[data-insp-cover]', panel);
    if (cover) { cover.src = model.cover; cover.alt = model.alt || ''; cover.hidden = !model.cover; }
    set('[data-insp-title]', model.title);
    set('[data-insp-meta]', [model.owner, model.savedAt].filter(Boolean).join('，'));
    const read = $('[data-insp-read]', panel);
    if (read) read.href = `./manager.html?read=${encodeURIComponent(id)}`;
    // 招牌：这段会被写进浏览器标签页的标题，和各屏同一个规则（账号 · 标题第一句）
    const head = model.title.split(/[s：:，,|｜]/)[0] || model.title;
    set('[data-insp-tab-title]', `${model.owner} · ${head.length > 12 ? `${head.slice(0, 12)}…` : head}`);
    const annot = $('[data-insp-annot]', panel);
    if (annot) annot.value = card.dataset.annot || '';
    set('[data-insp-annot-status]', '自动保存在本机');
    const tabState = card.dataset.tab || 'drifted';
    const tabBox = $('.inspnote__tab', panel);
    if (tabBox) tabBox.dataset.inspTabState = tabState;
    set('[data-insp-tab-text]', tabState === 'open' ? '页签开着，标题已是红笺标题'
      : tabState === 'closed' ? '页签已关' : '页签开着，标题被网页换掉了');
    const fix = $('[data-insp-tab-fix]', panel);
    if (fix) fix.hidden = tabState !== 'drifted';
    set('[data-insp-tab-now]', tabState === 'closed' ? '页签没开' : '小红书 - 你的生活兴趣社区');
    const tags = $('[data-insp-tags]', panel);
    if (tags) {
      tags.querySelectorAll('[data-insp-tag]').forEach(node => node.remove());
      const input = $('[data-insp-tag-input]', tags);
      model.tags.forEach(tag => {
        const chip = document.createElement('button');
        chip.className = 'chip acct__chip';
        chip.type = 'button';
        chip.dataset.inspTag = tag;
        chip.setAttribute('aria-label', `去掉标签 ${tag}`);
        const label = document.createElement('span');
        label.textContent = tag;
        const cross = document.createElement('span');
        cross.setAttribute('aria-hidden', 'true');
        cross.textContent = '×';
        chip.append(label, cross);
        if (input) tags.insertBefore(chip, input); else tags.append(chip);
      });
    }
    showInspector('note');
  }

  function selectCard(id) {
    insp.noteId = id;
    Red.cards().forEach(card => card.classList.toggle('is-on', card.dataset.noteId === id));
    paintNoteInspector(id);
  }

  grid?.addEventListener('click', event => {
    const card = event.target.closest('.notecard');
    if (!card || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectCard(card.dataset.noteId);
  });

  insp.ownerTab?.addEventListener('click', () => showInspector('owner'));
  insp.noteTab?.addEventListener('click', () => { if (insp.noteId) showInspector('note'); });

  // 在树里点任何一个节点（账号 / 方向 / 领域）都回到「账号」那一页；卡片上选中的高亮保留，随时能切回这条笔记
  document.addEventListener('click', event => {
    if (event.target.closest('[data-select]')) showInspector('owner');
  });

  /* 批注自动保存：停手 600ms 或失焦就写回卡片；这一屏的数据源就是 DOM 本身 */
  const inspNote = $('[data-insp-annot]', insp.panel);
  const inspStatus = $('[data-insp-annot-status]', insp.panel);
  if (inspNote) {
    let timer = 0;
    const commit = () => {
      window.clearTimeout(timer);
      const card = Red.cardById(insp.noteId);
      if (!card) return;
      const text = inspNote.value.trim();
      if (text) card.dataset.annot = text; else delete card.dataset.annot;
      if (inspStatus) inspStatus.textContent = '已存在本机';
    };
    inspNote.addEventListener('input', () => {
      if (inspStatus) inspStatus.textContent = '正在存…';
      window.clearTimeout(timer);
      timer = window.setTimeout(commit, 600);
    });
    inspNote.addEventListener('blur', commit);
  }

  $('[data-insp-tags]', insp.panel)?.addEventListener('click', event => {
    const chip = event.target.closest('[data-insp-tag]');
    if (!chip) return;
    const card = Red.cardById(insp.noteId);
    if (!card) return;
    const keep = Red.tagsOf(card).filter(tag => tag !== chip.dataset.inspTag);
    card.dataset.tags = keep.join(',');
    paintNoteInspector(insp.noteId);
  });

  $('[data-insp-tag-input]', insp.panel)?.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const value = event.currentTarget.value.trim().replace(/^#/, '');
    const card = Red.cardById(insp.noteId);
    if (!value || !card) return;
    const tags = Red.tagsOf(card);
    if (!tags.includes(value)) {
      card.dataset.tags = [...tags, value].join(',');
      const holder = $('.notecard__tags', card);
      const markup = card.dataset.tags.split(',').map(tag => `<span class="tag">${tag.replace(/[<>&]/g, '')}</span>`).join('');
      if (holder) holder.innerHTML = markup;
      else card.insertAdjacentHTML('beforeend', `<div class="notecard__tags">${markup}</div>`);
    }
    event.currentTarget.value = '';
    paintNoteInspector(insp.noteId);
    Red.render();
  });

  $('[data-insp-original]', insp.panel)?.addEventListener('click', () => {
    const card = Red.cardById(insp.noteId);
    if (card) window.open(card.getAttribute('href'), '_blank', 'noopener');
  });
  $('[data-insp-tab-fix]', insp.panel)?.addEventListener('click', () => {
    const card = Red.cardById(insp.noteId);
    if (!card) return;
    card.dataset.tab = 'open';
    paintNoteInspector(insp.noteId);
    toast('标签页标题已改回红笺标题');
  });
  $('[data-insp-archive]', insp.panel)?.addEventListener('click', () => {
    const card = Red.cardById(insp.noteId);
    if (!card) return;
    const title = Red.cardTitle(card);
    Red.archiveCards([insp.noteId], true);
    showInspector('owner');
    toast(`已归档「${title}」`, { label: '撤销', run: () => { Red.archiveCards([insp.noteId], false); } });
  });
  $('[data-insp-delete]', insp.panel)?.addEventListener('click', () => {
    const card = Red.cardById(insp.noteId);
    if (!card) return;
    const id = insp.noteId;
    const records = Red.deleteCards([id]);
    insp.noteId = '';
    showInspector('owner');
    toast('已删除这条笔记', { label: '撤销', run: () => Red.restoreDeleted(records) });
  });

  /* ---------- 阅读视图（2026-11-28）：在管理页里原地读，不再跳到单独一页 ----------
   * 中间栏换成这一条的原文；右栏检查器同时切到「这条笔记」，批注 / 标签 / 归档删除都在那里。
   * 翻页在「当前网格里看得见的那一组」里走；Esc 或左上「回到 …」回网格，网格滚动位置不丢。 */
  const BODIES = {
    n1: '这串是今年最想复刻的一条。\n\n蓝晶是雾蓝色的，不是那种很冲的蓝，光下会偏一点点灰，配 0.3mm 的银线刚好。线留 2cm 余量绕两圈，手围 15 的姐妹直接照抄就行。\n\n视频里那条是同款，不是我拍得好，是石头本身就很安静。🌸',
    n2: '素银最怕的是叠成一坨。两条不同粗细分开戴，中间留一根手指的距离，光从缝里进去才好看。\n\n细的那条戴靠近手腕的位置，粗的往上挪两厘米，视觉上拉长。冬天配毛衣也不打结。',
    n3: '白玉配红绳是干净的做法，但收尾最容易废。\n\n烧绳头的时候离珠子留出三毫米，烫完立刻按平，别让它鼓起来。收尾藏在最后一颗珠子的孔里，正面完全看不出来。',
    n4: '这批原矿是朋友从产地直接带回来的，净度比上一批好太多。\n\n挑的时候对着窗户侧光看，里面没有棉絮的那几块留下来做主珠，带一点冰裂的切小颗做配珠。'
  };
  const META = { n1: '2026-09-14 发布，山东', n2: '2026-09-10 发布，山东', n3: '2026-09-02 发布，山东' };
  const STATS = { n1: ['♡ 2,418', '收藏 863', '评论 57'], n2: ['♡ 1,206', '收藏 412', '评论 33'] };
  const readview = $('[data-readview]');
  const notesColumn = $('.workbench__notes');
  const read = { id: '', scroll: 0 };

  const readList = () => Red.cards().filter(card => !card.hidden);

  function paintRead() {
    const card = Red.cardById(read.id);
    if (!card || !readview) return;
    const model = readNote(read.id);
    const set = (selector, text) => { const node = $(selector, readview); if (node) node.textContent = text; };
    const list = readList();
    const index = list.indexOf(card);
    const prev = index > 0 ? list[index - 1] : null;
    const next = index >= 0 && index < list.length - 1 ? list[index + 1] : null;

    set('[data-read-title]', model.title);
    set('[data-read-owner]', model.owner);
    set('[data-read-meta]', META[read.id] || `${model.savedAt}，原页上的发布时间没记下`);
    set('[data-read-index]', index >= 0 ? `第 ${index + 1} / ${list.length} 篇` : '');
    set('[data-read-back-label]', `回到 ${Red.notesTitle ? Red.notesTitle() : $('[data-notes-title]')?.textContent || '网格'}`);

    const cover = $('[data-read-cover]', readview);
    const tile = $('[data-read-tile]', readview);
    const sheet = $('[data-read-sheet]', readview);
    if (cover) { cover.src = model.cover; cover.alt = model.alt || ''; }
    sheet?.classList.toggle('readview__sheet--nocover', !model.cover);
    if (tile) { tile.hidden = Boolean(model.cover); tile.textContent = model.title.slice(0, 2); }
    const avatar = $('[data-read-avatar]', readview);
    if (avatar) { avatar.src = model.avatar; avatar.hidden = !model.avatar; }

    const body = $('[data-read-body]', readview);
    if (body) {
      const text = BODIES[read.id];
      body.textContent = text || '收藏那一刻页面上还没画出正文。右栏的「打开原页」能去原页读全文。';
      body.classList.toggle('readview__body--missing', !text);
    }
    const tags = $('[data-read-tags]', readview);
    if (tags) {
      tags.innerHTML = '';
      model.tags.forEach(tag => { const node = document.createElement('span'); node.className = 'tag'; node.textContent = `#${tag}`; tags.append(node); });
      tags.hidden = model.tags.length === 0;
    }
    const stats = $('[data-read-stats]', readview);
    if (stats) {
      const nums = STATS[read.id];
      stats.hidden = !nums;
      stats.innerHTML = nums ? `<span>收藏那天页面上</span>${nums.map(n => `<span>${n}</span>`).join('')}` : '';
    }

    const prevBtn = $('[data-read-prev]', readview);
    const nextBtn = $('[data-read-next]', readview);
    if (prevBtn) { prevBtn.disabled = !prev; prevBtn.dataset.target = prev?.dataset.noteId || ''; }
    if (nextBtn) { nextBtn.disabled = !next; nextBtn.dataset.target = next?.dataset.noteId || ''; }
    set('[data-read-prev-title]', prev ? Red.cardTitle(prev) : '已是第一篇');
    set('[data-read-next-title]', next ? Red.cardTitle(next) : '已是最后一篇');

    // 右栏同时换成这一条：批注、标签、页签、归档 / 删除都在那里改
    selectCard(read.id);
  }

  function openRead(id, { push = true } = {}) {
    if (!Red.cardById(id) || !readview) return;
    if (!read.id) read.scroll = notesColumn?.scrollTop || 0;
    read.id = id;
    document.body.classList.add('is-reading');
    readview.hidden = false;
    paintRead();
    if (notesColumn) notesColumn.scrollTop = 0;
    if (push) history.pushState({ read: id }, '', `?read=${encodeURIComponent(id)}`);
    $('[data-read-title]', readview)?.focus({ preventScroll: true });
  }

  function closeRead({ push = true } = {}) {
    if (!read.id || !readview) return;
    const id = read.id;
    read.id = '';
    readview.hidden = true;
    document.body.classList.remove('is-reading');
    if (notesColumn) notesColumn.scrollTop = read.scroll;
    if (push) history.pushState({}, '', location.pathname);
    const card = Red.cardById(id);
    card?.focus({ preventScroll: true });
  }

  $('[data-read-back]', readview)?.addEventListener('click', () => closeRead());
  $('[data-read-prev]', readview)?.addEventListener('click', event => { const t = event.currentTarget.dataset.target; if (t) openRead(t); });
  $('[data-read-next]', readview)?.addEventListener('click', event => { const t = event.currentTarget.dataset.target; if (t) openRead(t); });
  window.addEventListener('popstate', () => {
    const id = new URLSearchParams(location.search).get('read');
    if (id) openRead(id, { push: false }); else closeRead({ push: false });
  });

  // 进入阅读的四个入口：树上的笔记行、双击卡片、卡片上按 Enter、检查器里的「阅读」
  tree?.addEventListener('click', event => {
    const row = event.target.closest('.node--note[data-note-id]');
    if (!row || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (Red.state.organize) return;
    event.preventDefault();
    openRead(row.dataset.noteId);
  });
  grid?.addEventListener('dblclick', event => {
    const card = event.target.closest('.notecard');
    if (card) { event.preventDefault(); openRead(card.dataset.noteId); }
  });
  grid?.addEventListener('keydown', event => {
    const card = event.target.closest('.notecard');
    if (card && event.key === 'Enter' && !event.metaKey && !event.ctrlKey) { event.preventDefault(); openRead(card.dataset.noteId); }
  });
  $('[data-insp-read]', insp.panel)?.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    if (insp.noteId) openRead(insp.noteId);
  }, true);

  document.addEventListener('keydown', event => {
    if (!read.id) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;
    if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape' && !document.querySelector('dialog[open]') && menu.hidden) { event.preventDefault(); closeRead(); }
    if (event.key === 'ArrowLeft') $('[data-read-prev]', readview)?.click();
    if (event.key === 'ArrowRight') $('[data-read-next]', readview)?.click();
  });

  // 树上点别的节点 = 换一组网格：先回到网格
  document.addEventListener('click', event => {
    if (read.id && event.target.closest('[data-select]')) closeRead();
  });

  // Keyboard: Shift+F10 or the menu key opens the same menu on a focused row or card.
  document.addEventListener('keydown', event => {
    if (!((event.key === 'F10' && event.shiftKey) || event.key === 'ContextMenu')) return;
    const found = targetFromEventNode(event.target);
    if (!found) return;
    event.preventDefault();
    const box = event.target.getBoundingClientRect();
    openMenu(found.target, box.left + 24, box.bottom - 8, event.target);
  });

  menu.addEventListener('keydown', event => {
    const items = $$('[data-action]:not([hidden]):not(:disabled)', menu);
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); closeMenu(); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Tab') {
      event.preventDefault();
      const delta = event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey) ? -1 : 1;
      items[(index + delta + items.length) % items.length]?.focus();
    }
  });

  document.addEventListener('click', event => {
    if (!menu.hidden && !menu.contains(event.target) && !event.target.closest('[data-card-more]')) closeMenu(false);
    if (dataMenu && !dataMenu.hidden && !dataMenu.contains(event.target) && !event.target.closest('[data-data-menu]')) closeDataMenu();
  });
  document.addEventListener('scroll', () => { closeMenu(false); closeDataMenu(); }, true);

  menu.addEventListener('click', event => {
    const item = event.target.closest('[data-action]');
    if (!item || item.disabled) return;
    closeMenu(false);
    runAction(item.dataset.action, state.action);
  });

  /* ---------- dialog plumbing ---------- */

  function openDialog(dialog, focusSelector, target) {
    if (!dialog) return;
    state.dialogTarget = target ?? state.action;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    const focus = focusSelector ? $(focusSelector, dialog) : $('input, select, textarea, [data-confirm]', dialog);
    focus?.focus();
    if (focus?.select && focus.tagName === 'INPUT') focus.select();
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    if (dialog.close) dialog.close();
    else dialog.removeAttribute('open');
  }

  $$('dialog').forEach(dialog => {
    $$('[data-close]', dialog).forEach(button => button.addEventListener('click', () => closeDialog(dialog)));
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(dialog); });
  });

  /* ---------- rename ---------- */

  function openRename(target = state.action) {
    if (!target || target.type === 'note' || target.type === 'bulk') return;
    state.action = target;
    $('h2', renameDlg).textContent = `给${typeWord(target.type)}「${target.label}」改名`;
    $('[data-rename-help]', renameDlg).textContent = target.type === 'account'
      ? '下面的笔记和批注都跟着走，标签页标题也会换成新名字。'
      : `下面的 ${target.notes.length} 篇笔记跟着走，位置不变。`;
    const input = $('#dlg-rename-input', renameDlg);
    input.value = target.label;
    openDialog(renameDlg, '#dlg-rename-input');
  }

  function commitRename() {
    const target = state.dialogTarget;
    const input = $('#dlg-rename-input', renameDlg);
    if (!target) { closeDialog(renameDlg); return; }
    const before = snapshot();
    const button = rowByPath(target.path);
    if (!button || !Red.renameNode(button, input.value)) { closeDialog(renameDlg); return; }
    remember(`改名 ${target.label}`, before);
    closeDialog(renameDlg);
    offerUndo(`已改名为「${input.value.trim()}」`);
  }
  $('[data-confirm]', renameDlg)?.addEventListener('click', commitRename);
  $('#dlg-rename-input', renameDlg)?.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); commitRename(); }
  });

  /* ---------- move / 换方向 ---------- */

  function directionPaths() {
    return Red.rows()
      .filter(row => row.dataset.select === 'direction')
      .map(row => Red.rowPath(row));
  }

  function openMove(target = state.action) {
    if (!target) return;
    state.action = target;
    const options = directionPaths();
    const select = $('[data-move-target]', moveDlg);
    const own = target.direction ? `${target.domain} / ${target.direction}` : '';
    select.innerHTML = options.map(path => `<option value="${esc(path)}">${esc(path)}${path === own ? '（现在）' : ''}</option>`).join('');
    // Preselect the first place it is NOT already in: the dialog exists to change something.
    select.value = options.find(path => path !== own) || own;
    const title = $('h2', moveDlg);
    const help = $('[data-move-help]', moveDlg);
    const confirm = $('[data-confirm]', moveDlg);
    if (target.bulk) {
      title.textContent = `把选中的 ${target.buttons.length} 项移到哪个方向`;
      help.textContent = `账号整个搬过去，连同下面的 ${target.titles.length} 篇笔记。`;
      confirm.textContent = '移动';
    } else if (target.type === 'account') {
      title.textContent = `给「${target.label}」换方向`;
      help.textContent = `它在「${target.direction}」下的 ${target.notes.length} 篇笔记、批注和标签一起搬过去；它在别的方向下的笔记不动。`;
      confirm.textContent = '换过去';
    } else {
      title.textContent = `把「${target.label}」移到哪个方向`;
      help.textContent = '笔记跟着自己的账号走：目标方向下没有这个账号时会新建一行。';
      confirm.textContent = '移动';
    }
    openDialog(moveDlg, '[data-move-target]');
  }

  function directionItem(path) {
    return Red.rows().find(row => row.dataset.select === 'direction' && Red.rowPath(row) === path)?.closest('[role="treeitem"]');
  }

  function ensureAccountItem(directionPath, owner) {
    const item = directionItem(directionPath);
    if (!item) return null;
    const group = $(':scope > [role="group"]', item);
    if (!group) return null;
    const existing = $$('[data-select="account"]', group).find(row => row.dataset.name === owner);
    if (existing) return Red.rowItem(existing);
    const [domain, direction] = directionPath.split(' / ');
    const avatar = Red.cards().find(card => card.dataset.noteOwner === owner)?.querySelector('.notecard__meta img')?.getAttribute('src') || '';
    group.insertAdjacentHTML('beforeend', accountLiMarkup(owner, [], { domain, direction }, avatar));
    const created = group.lastElementChild;
    return created;
  }

  function moveNote(row, directionPath) {
    if (!row) return false;
    const id = row.dataset.noteId;
    const card = Red.cardById(id);
    if (!card) return false;
    const from = pathParts(noteRowPath(row));
    const [domain, direction] = directionPath.split(' / ');
    if (from[0] === domain && from[1] === direction) return false;

    const accountItem = ensureAccountItem(directionPath, card.dataset.noteOwner);
    const targetGroup = accountItem ? $(':scope > [role="group"]', accountItem) : null;
    if (!targetGroup) return false;
    targetGroup.append(row.closest('[role="treeitem"]'));
    card.dataset.noteDomain = domain;
    card.dataset.noteDirection = direction;
    return true;
  }

  // 换方向 is an account-level move: the row and every note under it go together. If the
  // account already has a row in the target direction, the notes merge into that row.
  function moveAccount(button, directionPath) {
    const [domain, direction] = directionPath.split(' / ');
    const item = Red.rowItem(button);
    if (!item) return false;
    const [fromDomain, fromDirection] = pathParts(Red.rowPath(button));
    if (fromDomain === domain && fromDirection === direction) return false;
    const target = directionItem(directionPath);
    const group = target ? $(':scope > [role="group"]', target) : null;
    if (!group) return false;
    $$('.node--note[data-note-id]', item).forEach(row => {
      const card = Red.cardById(row.dataset.noteId);
      if (!card) return;
      card.dataset.noteDomain = domain;
      card.dataset.noteDirection = direction;
    });
    const existing = $$('[data-select="account"]', group).find(row => row.dataset.name === button.dataset.name);
    if (existing) {
      const into = $(':scope > [role="group"]', Red.rowItem(existing));
      $$(':scope > [role="group"] > li', item).forEach(li => into.append(li));
      const wasSelected = button.getAttribute('aria-current') === 'true';
      item.remove();
      if (wasSelected) Red.paintSelected(existing);
    } else {
      group.append(item);
    }
    return true;
  }

  $('[data-confirm]', moveDlg)?.addEventListener('click', () => {
    const target = state.dialogTarget;
    const directionPath = $('[data-move-target]', moveDlg).value;
    const before = snapshot();
    let moved = 0;
    let focusRow = null;
    if (target?.bulk) {
      target.buttons.forEach(button => {
        if (button.dataset.select === 'account') moved += moveAccount(button, directionPath) ? 1 : 0;
      });
      target.rows.forEach(row => { moved += moveNote(row, directionPath) ? 1 : 0; });
    } else if (target?.type === 'note') {
      moved = moveNote(target.row, directionPath) ? 1 : 0;
      focusRow = target.row;
    } else if (target) {
      const button = rowByPath(target.path);
      moved = button && moveAccount(button, directionPath) ? 1 : 0;
      focusRow = button;
    }
    Red.rows().forEach(row => { row.dataset.path = Red.pathFromDom(row); });
    Red.recount();
    Red.render();
    closeDialog(moveDlg);
    if (!moved) { toast('已经在这个方向下了，没有变化'); return; }
    // Follow the thing you moved: open its new branch and bring it into view.
    if (focusRow?.isConnected) {
      Red.revealRow(focusRow);
      focusRow.scrollIntoView({ block: 'nearest' });
    }
    Red.clearMulti();
    remember(`移动到 ${directionPath}`, before);
    offerUndo(target?.type === 'account'
      ? `「${target.label}」已换到「${directionPath}」，${target.notes.length} 篇一起过去了`
      : `已移动 ${moved} 项到「${directionPath}」`);
  });

  /* ---------- tags ---------- */

  const KNOWN_TAGS = ['配色参考', '待复刻', '灵感', '配绳', '品牌参考', '原矿参考'];

  function openTag(target = state.action) {
    if (!target) return;
    state.action = target;
    const choices = [...new Set([...KNOWN_TAGS, ...Red.cards().flatMap(card => Red.tagsOf(card))])];
    const holder = $('[data-tag-choices]', tagDlg);
    const current = new Set(target.noteId ? Red.tagsOf(Red.cardById(target.noteId)) : []);
    holder.innerHTML = choices
      .map(tag => `<button class="chip" type="button" aria-pressed="${current.has(tag)}" data-tag="${esc(tag)}">${esc(tag)}</button>`)
      .join('');
    const count = target.bulk ? target.titles.length : target.notes.length;
    $('h2', tagDlg).textContent = target.type === 'note' ? `给「${target.label}」加标签` : `给 ${count} 篇笔记加标签`;
    openDialog(tagDlg, '[data-tag-choices] .chip');
  }

  $('[data-tag-choices]', tagDlg)?.addEventListener('click', event => {
    const chip = event.target.closest('[data-tag]');
    if (!chip) return;
    chip.setAttribute('aria-pressed', chip.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
  });

  $('[data-confirm]', tagDlg)?.addEventListener('click', () => {
    const target = state.dialogTarget;
    const picked = $$('[data-tag][aria-pressed="true"]', tagDlg).map(chip => chip.dataset.tag);
    const extra = ($('#dlg-tag-input', tagDlg).value || '').split(/[,，\s]+/).filter(Boolean);
    const tags = [...new Set([...picked, ...extra])];
    if (!target) { closeDialog(tagDlg); return; }
    const before = snapshot();
    const ids = target.bulk ? target.titles : target.type === 'note' ? [target.noteId] : target.notes;
    ids.forEach(id => {
      const card = Red.cardById(id);
      if (!card) return;
      const previous = Red.tagsOf(card);
      card.dataset.tags = tags.join(',');
      const markup = tags.map(tag => `<span class="tag">${esc(tag)}</span>`).join('');
      const holder = $('.notecard__tags', card);
      if (holder) holder.innerHTML = markup;
      else if (markup) card.insertAdjacentHTML('beforeend', `<div class="notecard__tags">${markup}</div>`);
      const meta = $('.node__meta', Red.rowById(id));
      if (meta) {
        const tail = (meta.textContent || '').split('，').filter(part => part && !previous.includes(part));
        meta.textContent = [...tags, ...tail].join('，');
      }
    });
    $('#dlg-tag-input', tagDlg).value = '';
    Red.render();
    closeDialog(tagDlg);
    remember(`给 ${ids.length} 篇笔记加标签`, before);
    offerUndo(tags.length ? `已给 ${ids.length} 篇打上：${tags.join('、')}` : `已清掉 ${ids.length} 篇的标签`);
  });

  /* ---------- delete (policy at the top of this file) ---------- */

  function removeTargets(target) {
    if (target.type === 'all') {
      tree.innerHTML = '';
      if (grid) grid.innerHTML = '';
      if (inboxList) inboxList.innerHTML = '';
      Red.recount();
      Red.render();
      syncInbox();
      return;
    }
    const ids = target.bulk ? target.titles : target.notes;
    const branches = target.bulk
      ? target.buttons.map(button => Red.rowItem(button))
      : target.type === 'note' ? [] : [Red.rowItem(rowByPath(target.path))];
    Red.deleteCards(ids);
    branches.forEach(item => item?.remove());
    Red.rows().forEach(row => { row.dataset.path = Red.pathFromDom(row); });
    Red.recount();
    Red.render();
    Red.clearMulti();
    Red.syncTreeTabStops(null);
  }

  function deleteNow(target, message) {
    const before = snapshot();
    removeTargets(target);
    remember(message, before);
    offerUndo(message);
  }

  function requestDelete(target = state.action) {
    if (!target) return;
    state.action = target;
    if (target.type === 'note') { deleteNow(target, `已删除「${target.title}」`); return; }
    const ids = target.bulk ? target.titles : target.type === 'all' ? Red.cards().map(card => card.dataset.noteId) : target.notes;
    // An empty branch carries nothing you could lose: delete it and offer undo.
    if (!ids.length && target.type !== 'all') {
      deleteNow(target, target.bulk ? `已删除选中的 ${target.buttons.length} 项（下面没有笔记）` : `已删除${typeWord(target.type)}「${target.label}」（下面没有笔记）`);
      return;
    }
    openDeleteConfirm(target, ids);
  }

  function openDeleteConfirm(target, ids) {
    const facts = [];
    let title = '';
    let copy = '';
    let expect = '';
    if (target.type === 'all') {
      title = '清空这台浏览器里的红笺数据？';
      copy = '树、批注、标签和收纳箱草稿会全部删掉。建议先在「数据」里导出一份 JSON。';
      facts.push(`${ids.length} 篇笔记`, `${new Set(Red.rows().filter(row => row.dataset.select === 'account').map(row => row.dataset.name)).size} 个账号`, `收纳箱 ${$$('[data-draft]', inboxList).length} 条草稿`);
      expect = '清空';
    } else if (target.bulk) {
      title = `删除选中的 ${target.buttons.length} 项？`;
      copy = '下面这些会一起删掉：';
      facts.push(`${target.buttons.length} 个节点`, `${ids.length} 篇笔记`);
    } else {
      title = `删除${typeWord(target.type)}「${target.label}」？`;
      copy = '下面这些会一起删掉：';
      if (target.type === 'domain') facts.push(`${$$('[data-select="direction"]', Red.rowItem(rowByPath(target.path))).length} 个方向`);
      if (target.type !== 'account') facts.push(`${target.accounts} 个账号`);
      facts.push(`${ids.length} 篇笔记`);
      if (target.type === 'domain') expect = target.label;
    }
    const annotated = annotatedIn(ids);
    if (annotated) facts.push(`其中 ${annotated} 篇写过批注`);

    $('#dlg-delete-title', deleteDlg).textContent = title;
    $('[data-delete-copy]', deleteDlg).textContent = copy;
    $('[data-delete-facts]', deleteDlg).innerHTML = facts.map(fact => `<li>${esc(fact)}</li>`).join('');
    const typeField = $('[data-delete-type]', deleteDlg);
    const input = $('#dlg-delete-input', deleteDlg);
    typeField.hidden = !expect;
    input.value = '';
    input.placeholder = expect;
    input.dataset.expect = expect;
    $('[data-delete-label]', deleteDlg).textContent = `范围大，打出「${expect}」再删`;
    const confirm = $('[data-confirm]', deleteDlg);
    confirm.textContent = target.type === 'all' ? '全部清空' : `删除 ${ids.length} 篇笔记`;
    confirm.disabled = Boolean(expect);
    confirm.title = expect ? `先在上面打出「${expect}」` : '';
    const archiveButton = $('[data-delete-archive]', deleteDlg);
    archiveButton.hidden = target.type === 'all' || !ids.length;
    archiveButton.textContent = `改成归档 ${ids.length} 篇（可恢复）`;
    openDialog(deleteDlg, expect ? '#dlg-delete-input' : '[data-close]', { ...target, ids });
  }

  $('#dlg-delete-input', deleteDlg)?.addEventListener('input', event => {
    const ok = event.currentTarget.value.trim() === event.currentTarget.dataset.expect;
    const confirm = $('[data-confirm]', deleteDlg);
    confirm.disabled = !ok;
    confirm.title = ok ? '' : `先在上面打出「${event.currentTarget.dataset.expect}」`;
  });

  $('[data-confirm]', deleteDlg)?.addEventListener('click', () => {
    const target = state.dialogTarget;
    if (!target) { closeDialog(deleteDlg); return; }
    closeDialog(deleteDlg);
    const message = target.type === 'all' ? '已清空本机的红笺数据'
      : target.bulk ? `已删除 ${target.buttons.length} 项，共 ${target.ids.length} 篇笔记`
        : `已删除${typeWord(target.type)}「${target.label}」和 ${target.ids.length} 篇笔记`;
    deleteNow(target, message);
  });

  $('[data-delete-archive]', deleteDlg)?.addEventListener('click', () => {
    const target = state.dialogTarget;
    closeDialog(deleteDlg);
    if (target?.ids?.length) archive(target.ids, target.label);
  });

  /* ---------- archive ---------- */

  function archive(ids, label) {
    const before = snapshot();
    Red.archiveCards(ids, true);
    Red.clearMulti();
    remember(`归档 ${ids.length} 篇`, before);
    offerUndo(`已归档${label ? `「${label}」下的 ` : ' '}${ids.length} 篇，在「全部收藏」里还能看到`);
  }

  function unarchive(ids) {
    const before = snapshot();
    Red.archiveCards(ids, false);
    remember(`恢复 ${ids.length} 篇`, before);
    offerUndo(`已恢复 ${ids.length} 篇，回到原来的位置`);
  }

  /* ---------- new direction ---------- */

  function openNew(domain) {
    const domains = Red.rows().filter(row => row.dataset.select === 'domain').map(row => row.dataset.name);
    const select = $('[data-new-parent]', newDlg);
    const previous = domain || select.value || (Red.state.selected.path || '').split(' / ')[0];
    select.innerHTML = domains.map(name => `<option>${esc(name)}</option>`).join('');
    if (domains.includes(previous)) select.value = previous;
    $('#dlg-new-name', newDlg).value = '';
    openDialog(newDlg, '#dlg-new-name', null);
  }

  $('[data-new-node]')?.addEventListener('click', () => openNew());

  function commitNew() {
    const domain = $('[data-new-parent]', newDlg).value;
    const name = $('#dlg-new-name', newDlg).value.trim();
    if (!name) { $('#dlg-new-name', newDlg).focus(); return; }
    const domainButton = Red.rows().find(row => row.dataset.select === 'domain' && row.dataset.name === domain);
    const domainItem = Red.rowItem(domainButton);
    if (!domainItem) { closeDialog(newDlg); return; }
    const before = snapshot();
    const group = $(':scope > [role="group"]', domainItem);
    const existing = $$('[data-select="direction"]', group).find(row => row.dataset.name === name);
    if (existing) {
      closeDialog(newDlg);
      toast(`「${name}」已经在这个领域下了，直接选中它`);
      Red.revealRow(existing);
      Red.selectByPath(Red.rowPath(existing));
      return;
    }

    group.insertAdjacentHTML('beforeend', directionLiMarkup({ domain, direction: name }, []));
    const created = group.lastElementChild.querySelector('[data-select="direction"]');
    Red.toggleItem($(':scope > .node > .node__twisty', domainItem), true);
    Red.recount();
    closeDialog(newDlg);
    if (created) { Red.selectByPath(Red.rowPath(created)); created.scrollIntoView({ block: 'nearest' }); }
    remember(`新建方向 ${domain} / ${name}`, before);
    offerUndo(`已在「${domain}」下新建方向「${name}」`);
  }
  $('[data-confirm]', newDlg)?.addEventListener('click', commitNew);
  $('#dlg-new-name', newDlg)?.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); commitNew(); }
  });

  /* ---------- add account (was the quick-add box above the tree) ---------- */

  $('[data-add-account]')?.addEventListener('click', () => {
    const input = $('#qa-url');
    input.value = '';
    input.removeAttribute('aria-invalid');
    $('[data-add-help]').textContent = '先挂到树上；下次打开它的主页时补齐头像和简介。';
    $('[data-add-help]').classList.remove('field__help--error');
    const dest = $('#qa-dest');
    const own = Red.state.selected.path.split(' / ').slice(0, 2).join(' / ');
    if ([...dest.options].some(option => option.value === own)) dest.value = own;
    openDialog(addDlg, '#qa-url', null);
  });

  function accountNameFrom(raw) {
    const text = raw.trim();
    const match = text.match(/user\/profile\/([^/?#]+)/);
    return decodeURIComponent(match ? match[1] : text).slice(0, 24);
  }

  $('.quickadd__form')?.addEventListener('submit', event => {
    event.preventDefault();
    const input = $('#qa-url');
    const help = $('[data-add-help]');
    if (!input.value.trim()) {
      input.setAttribute('aria-invalid', 'true');
      help.textContent = '先填一个主页链接或小红书号。';
      help.classList.add('field__help--error');
      input.focus();
      return;
    }
    const name = accountNameFrom(input.value);
    const directionPath = $('#qa-dest').value;
    const existing = rowByPath(`${directionPath} / ${name}`);
    closeDialog(addDlg);
    if (existing) {
      toast(`「${name}」已经在「${directionPath}」下了，直接选中它`);
      Red.revealRow(existing);
      Red.selectByPath(Red.rowPath(existing));
      return;
    }
    const before = snapshot();
    const item = ensureAccountItem(directionPath, name);
    Red.recount();
    const button = $('[data-select="account"]', item);
    Red.revealRow(button);
    Red.selectByPath(Red.rowPath(button));
    button.scrollIntoView({ block: 'nearest' });
    Red.syncTreeTabStops(button);
    remember(`添加账号 ${name}`, before);
    offerUndo(`已把「${name}」加到「${directionPath}」`);
  });

  /* ---------- data menu: import / export / clear ---------- */

  const dataButton = $('[data-data-menu]');

  function closeDataMenu() {
    if (!dataMenu || dataMenu.hidden) return;
    dataMenu.hidden = true;
    dataButton?.setAttribute('aria-expanded', 'false');
  }

  dataButton?.addEventListener('click', () => {
    if (!dataMenu.hidden) { closeDataMenu(); return; }
    closeMenu(false);
    dataMenu.hidden = false;
    dataButton.setAttribute('aria-expanded', 'true');
    const box = dataButton.getBoundingClientRect();
    const own = dataMenu.getBoundingClientRect();
    dataMenu.style.left = `${Math.min(box.right - own.width, window.innerWidth - own.width - 12)}px`;
    dataMenu.style.top = `${box.bottom + 6}px`;
    $('.menu__item', dataMenu)?.focus();
  });

  dataMenu?.addEventListener('keydown', event => {
    const items = $$('.menu__item', dataMenu);
    const index = items.indexOf(document.activeElement);
    if (event.key === 'Escape') { event.preventDefault(); closeDataMenu(); dataButton.focus(); return; }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }
  });

  $('[data-export]')?.addEventListener('click', () => {
    closeDataMenu();
    const model = exportModel();
    download(`红笺-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(model, null, 2), 'application/json');
    toast(`已导出 ${model.notes.length} 篇笔记、${model.tree.length} 个领域`);
  });

  $('[data-export-md]')?.addEventListener('click', () => {
    closeDataMenu();
    const model = exportModel();
    download(`红笺-${new Date().toISOString().slice(0, 10)}.md`, toMarkdown(model), 'text/markdown');
    toast(`已导出 Markdown，${model.notes.length} 篇笔记`);
  });

  /* ---------- 生成 AI 任务（2026-11-28）：扩展不做 AI，只把「技能模板 + 你的任务 + 数据快照」
     打包成两个文件交给用户自己的 AI 工具；改完走「数据 → 导入 JSON」回灌。 ---------- */

  const AITASK_PRESETS = {
    '重新分类': '把树里的账号按内容主题重新分到更合适的领域 / 方向；没有合适的方向就新建一个，名字跟内容走。',
    '起账号标签': '给每个账号起 2–4 个标签（内容风格、价位、更新频率这类），只加在账号的 tags 上。',
    '统一命名': '把领域和方向的名字统一成一种命名风格（简短、不重复、一看就知道装什么），只改名不改结构。',
    '找重复收藏': '找出疑似重复收藏的笔记（同一件事收了多次），列成清单写进说明；不要删任何东西。'
  };

  function aitaskSkill(task, dataName, model) {
    return `---
name: hongjian-organize
description: 红笺（小红书本地树状收藏扩展）数据整理任务包——按「本次任务」操作同目录的数据 JSON，产出可回导的完整 board。
---

# 红笺 · AI 整理任务包

红笺是一个本地 Chrome 扩展：把打开过的小红书页面收进一棵「领域 → 方向 → 账号 → 笔记」的树，
数据只存本机。这个任务包有两个文件：

- 本文件：技能说明 + 「本次任务」（用户要你做的事）
- \`${dataName}\`：树的完整快照（board v1，${model.tree.length} 个领域、${model.notes.length} 篇笔记）

改完按「输出契约」写一个新 JSON；用户在红笺管理页 →「数据」→「导入 JSON」回灌，
导入会过 validateBoard 校验，不合规格会被拒收。

## 数据结构（board v1）

- \`version\`：恒为 \`1\`
- \`domains[]\`：领域 \`{ id, name, createdAt, directions[] }\`
- \`directions[]\`：方向 \`{ id, name, createdAt, accounts[] }\`
- \`accounts[]\`：账号 \`{ id, name, avatar, noteIds[], createdAt, annotation?, tags?, profile? }\`
  - \`profile\`：\`{ redId?, ipLocation?, bio?, href?, avatar?, stats? }\`——主页资料的快照
  - \`stats\`：\`{ follows?, fans?, likes?, capturedAt? }\`——主页那行数字的**原样快照**（1万 就存 1万，不换算不推算）
- \`notes\`：\`{ <笔记id>: SavedNote }\`
  - SavedNote：\`{ id, title, accountId, accountName, avatar, domainId, directionId, domainName, directionName, annotation, tags[], savedAt, tabTitle, href, cover?, body?, postedAt?, starred?, archived?, archivedAt? }\`
  - 笔记挂在账号上 = \`accounts[].noteIds[]\`；notes 里的冗余字段（accountId / domainId / domainName / directionId / directionName / accountName）必须与树保持一致
- \`lastPath\`：\`{ domainId, directionId, label } | null\`——上次使用的归类位置

## 规则（动手前先读完）

1. **允许改**：领域 / 方向 / 账号的名字与归属（移动、改名、新建、合并），笔记的 \`tags\` / \`annotation\` / \`starred\`。
2. **不许改**：一切 \`id\`、\`href\`、\`title\`、\`tabTitle\`、\`cover\`、\`body\`、\`postedAt\`、\`savedAt\`、\`createdAt\`、\`profile\`（含 stats 快照）——这些来自真实页面或收藏那一刻，改了就对不上原页。
3. **不许发明**：不新增笔记、不编造账号资料或平台数字、不虚构树里没有的东西。
4. **动结构要同步冗余字段**：移动账号 = 从原 \`directions[].accounts\` 摘出、整只挂到目标方向（\`noteIds\` 原样带走），
   并同步它名下所有笔记的 \`domainId / domainName / directionId / directionName / accountName\`；
   改名同理（账号改名还会按「新账号名 · 标题」口径重算它名下笔记的 \`tabTitle\`）。
5. **删除类动作默认不做**：删账号 / 删笔记 / 归档即使任务里提到，也只把建议清单写进说明等用户确认；输出数据里这些条目保持原样。
6. \`version\` 保持 \`1\`；输出是**完整 board**，不是 diff、不是片段。
7. 你只操作这个 JSON 文件；不需要、也不应该去访问任何网站或小红书页面。

## 输出契约

1. 把整理后的完整 board 写到本目录：\`红笺-已整理.json\`（UTF-8、合法 JSON、结构与上面一致）。
2. 另附一段 ≤10 行的说明：做了什么、动了几处、哪些需要用户确认。
3. 交回前自查：JSON 能被 \`JSON.parse\`、\`version\` 为 \`1\`、所有笔记仍挂在某个账号的 \`noteIds\` 里。

## 本次任务

${task}`;
  }

  const aitaskDlg = $('[data-dlg-aitask]');
  if (aitaskDlg) {
    const aitaskInput = $('#dlg-aitask-task', aitaskDlg);
    const aitaskButton = $('[data-aitask-download]', aitaskDlg);
    $('[data-aitask]')?.addEventListener('click', () => {
      closeDataMenu();
      aitaskInput.value = '';
      aitaskButton.disabled = true;
      openDialog(aitaskDlg, '#dlg-aitask-task');
    });
    $$('.chip[data-aitask-preset]', aitaskDlg).forEach(chip => {
      chip.addEventListener('click', () => {
        aitaskInput.value = AITASK_PRESETS[chip.dataset.aitaskPreset] || '';
        aitaskButton.disabled = false;
        aitaskInput.focus();
      });
    });
    aitaskInput?.addEventListener('input', () => { aitaskButton.disabled = !aitaskInput.value.trim(); });
    aitaskButton?.addEventListener('click', () => {
      const task = aitaskInput.value.trim();
      if (!task) return;
      const day = new Date().toISOString().slice(0, 10);
      const dataName = `红笺-数据-${day}.json`;
      const model = exportModel();
      download(`红笺-AI任务-${day}.md`, aitaskSkill(task, dataName, model), 'text/markdown');
      download(dataName, JSON.stringify(model, null, 2), 'application/json');
      closeDialog(aitaskDlg);
      toast(`任务包已下载（技能说明 + 数据快照）。交给你的 AI 工具，改完在「数据 → 导入 JSON」导回来`);
    });
  }

  $('[data-import]')?.addEventListener('click', () => {
    closeDataMenu();
    $('#dlg-import-paste', importDlg).value = '';
    $('[data-import-help]', importDlg).textContent = '只认红笺自己导出的格式。';
    $('[data-import-help]', importDlg).classList.remove('field__help--error');
    openDialog(importDlg, '#dlg-import-paste', null);
  });

  $('[data-reset]')?.addEventListener('click', () => {
    closeDataMenu();
    requestDelete({ type: 'all', label: '全部数据', notes: [] });
  });

  $('[data-import-file]', importDlg)?.addEventListener('change', event => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    file.text().then(text => {
      $('#dlg-import-paste', importDlg).value = text;
      $('[data-import-help]', importDlg).textContent = `已读入 ${file.name}，点「导入」生效。`;
    });
  });

  $('[data-confirm]', importDlg)?.addEventListener('click', () => {
    const help = $('[data-import-help]', importDlg);
    let model;
    try {
      model = JSON.parse($('#dlg-import-paste', importDlg).value);
    } catch (error) {
      help.textContent = `读不懂这段内容：${error.message}`;
      help.classList.add('field__help--error');
      return;
    }
    const problem = validate(model);
    if (problem) {
      help.textContent = problem;
      help.classList.add('field__help--error');
      return;
    }
    const before = snapshot();
    const added = model.notes.length;
    renderModel(model);
    closeDialog(importDlg);
    remember(`导入 ${added} 篇笔记`, before);
    offerUndo(`已导入 ${added} 篇笔记、${model.tree.length} 个领域`);
  });

  $('[data-settings]')?.addEventListener('click', () => openDialog(settingsDlg, '#dlg-limit', null));

  /* ---------- actions shared by menu, cards and the middle column ---------- */

  function goReader(target) {
    if (target.type === 'note') { openRead(target.noteId); return; }
    focusOn(target.label);
  }

  function openOriginal(target) {
    const owner = target.type === 'account' ? target.label : target.owner;
    const live = Boolean(Red.profileOf(owner).live);
    toast(live ? '已切到它开着的标签页' : '原页签已关，在新标签页里打开了');
  }

  function runAction(action, target) {
    if (!target) return;
    if (action === 'open') goReader(target);
    else if (action === 'original') openOriginal(target);
    else if (action === 'rename') openRename(target);
    else if (action === 'move') openMove(target);
    else if (action === 'new') openNew(target.label);
    else if (action === 'tag') openTag(target);
    else if (action === 'archive') {
      if (target.type === 'note' && target.archived) unarchive([target.noteId]);
      else archive(target.notes, target.type === 'note' ? '' : target.label);
    } else if (action === 'delete') requestDelete(target);
    else if (action === 'copy') {
      const text = target.type === 'note'
        ? `https://www.xiaohongshu.com/explore/${encodeURIComponent(target.noteId || '')}`
        : `https://www.xiaohongshu.com/user/profile/${encodeURIComponent(target.label)}`;
      navigator.clipboard?.writeText(text).catch(() => {});
      toast('链接已复制');
    }
  }

  const selectedTarget = () => {
    const button = rowByPath(Red.state.selected.path);
    return button ? targetOf(button) : null;
  };

  // Account card.
  $('[data-account-move]')?.addEventListener('click', () => openMove(selectedTarget()));
  $('[data-account-rename]')?.addEventListener('click', () => openRename(selectedTarget()));
  $('[data-account-delete]')?.addEventListener('click', () => requestDelete(selectedTarget()));
  $('[data-account-archive]')?.addEventListener('click', () => { const target = selectedTarget(); if (target?.notes.length) archive(target.notes, target.label); });
  $('[data-account-original]')?.addEventListener('click', () => { const target = selectedTarget(); if (target) openOriginal(target); });
  $('[data-tab-write]')?.addEventListener('click', () => {
    const title = $('[data-tab-title]')?.textContent || '';
    toast(`标签页标题已改成「${title}」`);
  });

  // Scope card.
  $('[data-scope-rename]')?.addEventListener('click', () => openRename(selectedTarget()));
  $('[data-scope-delete]')?.addEventListener('click', () => requestDelete(selectedTarget()));
  $('[data-scope-archive]')?.addEventListener('click', () => { const target = selectedTarget(); if (target?.notes.length) archive(target.notes, target.label); });
  $('[data-scope-new]')?.addEventListener('click', () => openNew(Red.state.selected.name));

  // Account tags: chips you click to remove, a chip-sized input you type into. Saved on the
  // spot (autosave rule), so there is no 存标签 button to forget.
  const tagHost = $('[data-account-tags]');
  tagHost?.addEventListener('click', event => {
    const chip = event.target.closest('[data-account-tag]');
    if (!chip) return;
    const profile = Red.profileOf(Red.state.selected.name);
    const tag = chip.dataset.accountTag;
    profile.tags = profile.tags.filter(item => item !== tag);
    Red.render();
    toast(`已去掉标签「${tag}」`, { label: '撤销', run: () => { profile.tags.push(tag); Red.render(); } });
  });
  $('[data-account-tag-input]')?.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const value = event.currentTarget.value.trim();
    if (!value) return;
    const profile = Red.profileOf(Red.state.selected.name);
    if (!profile.tags.includes(value)) profile.tags.push(value);
    event.currentTarget.value = '';
    Red.render();
    $('[data-account-tag-input]').focus();
  });

  // Account annotation: autosave after 600ms of quiet or on blur (DESIGN-SYSTEM §8).
  const noteField = $('[data-account-note]');
  const noteStatus = $('[data-account-note-status]');
  let noteTimer = 0;
  const saveNote = () => {
    window.clearTimeout(noteTimer);
    const profile = Red.profileOf(Red.state.selected.name);
    if (profile.note === noteField.value) return;
    profile.note = noteField.value;
    if (noteStatus) noteStatus.textContent = '已存在本机';
  };
  noteField?.addEventListener('input', () => {
    if (noteStatus) noteStatus.textContent = '正在存…';
    window.clearTimeout(noteTimer);
    noteTimer = window.setTimeout(saveNote, 600);
  });
  noteField?.addEventListener('blur', saveNote);
  document.addEventListener('rednote:selection', () => { if (noteStatus) noteStatus.textContent = '自动保存在本机'; });

  // Empty-state action.
  $('[data-notes-empty-action]')?.addEventListener('click', event => {
    const run = event.currentTarget.dataset.run;
    if (run === 'clear-search') { Red.setQuery(''); Red.focusSearch(); }
    if (run === 'sweep') sweep();
  });

  /* ---------- bulk bar ---------- */

  function selectedButtons() {
    return Red.rows().filter(row => Red.state.multi.has(Red.rowPath(row)));
  }

  function bulkTarget() {
    const buttons = selectedButtons();
    const titles = [...new Set(buttons.flatMap(button => {
      const item = Red.rowItem(button);
      return item ? $$('.node--note[data-note-id]', item).map(row => row.dataset.noteId) : [];
    }))];
    return { bulk: true, label: `${buttons.length} 项`, type: 'bulk', buttons, rows: [], titles, notes: titles };
  }

  function bulkMarkup() {
    if (!bulkbar) return;
    const buttons = selectedButtons();
    if ((!Red.state.organize && !buttons.length) || state.view !== 'work') { bulkbar.hidden = true; return; }
    bulkbar.hidden = false;
    const idle = !buttons.length;
    bulkbar.classList.toggle('bulkbar--hint', idle);
    $$('button:not([data-bulk-clear])', bulkbar).forEach(button => {
      button.disabled = idle;
      button.title = idle ? '先在树上点选几个账号或方向' : '';
    });
    $('[data-bulk-clear]', bulkbar).textContent = idle ? '退出整理' : '取消选择';
    if (idle) {
      $('[data-bulk-count]', bulkbar).textContent = '整理模式：点树上的行来多选';
      return;
    }
    const notes = bulkTarget().titles.length;
    const label = buttons.length === 1 ? '已选 1 个节点' : `已选 ${buttons.length} 个节点`;
    $('[data-bulk-count]', bulkbar).textContent = `${label}，共 ${notes} 篇笔记`;
  }

  document.addEventListener('rednote:multi', bulkMarkup);
  document.addEventListener('rednote:organize', bulkMarkup);
  document.addEventListener('rednote:selection', bulkMarkup);

  $('[data-bulk-clear]', bulkbar)?.addEventListener('click', () => {
    if (Red.state.multi.size) Red.clearMulti();
    else if (Red.state.organize) $('[data-organize]')?.click();
  });
  $('[data-bulk-archive]', bulkbar)?.addEventListener('click', () => { const target = bulkTarget(); if (target.titles.length) archive(target.titles); });
  $('[data-bulk-delete]', bulkbar)?.addEventListener('click', () => requestDelete(bulkTarget()));
  $('[data-bulk-tag]', bulkbar)?.addEventListener('click', () => openTag(bulkTarget()));
  $('[data-bulk-move]', bulkbar)?.addEventListener('click', () => openMove(bulkTarget()));

  /* ---------- shortcuts ---------- */

  document.addEventListener('keydown', event => {
    const meta = event.metaKey || event.ctrlKey;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;
    if (document.querySelector('dialog[open]')) return;

    if (meta && event.key.toLowerCase() === 'z' && state.undo && !typing) {
      event.preventDefault();
      state.undo.restore();
      state.undo = null;
      return;
    }
    if (meta && event.key.toLowerCase() === 'n' && !typing) { event.preventDefault(); openNew(); return; }
    if (typing) return;

    if (event.key === 'F2') {
      const button = event.target.closest('[data-select]') || rowByPath(Red.state.selected.path);
      if (!button) return;
      event.preventDefault();
      openRename(targetOf(button));
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && !meta) {
      const found = targetFromEventNode(event.target);
      const target = found?.target || selectedTarget();
      if (!target) return;
      event.preventDefault();
      requestDelete(target);
    }
  });

  /* ---------- inbox ---------- */

  const DRAFT_POOL = [
    { owner: '白玉小铺', title: '白玉耳饰的三种挂法', cover: './assets/img/note-baiyu.jpg', meta: '白玉小铺，刚刚打开', suggest: '串珠领域 / 做手链的' }
  ];

  function syncInbox() {
    const drafts = $$('[data-draft]', inboxList);
    const options = directionPaths();
    drafts.forEach(draft => {
      const select = $('[data-draft-dest]', draft);
      if (!select) return;
      const current = select.value || select.dataset.suggest;
      select.innerHTML = options.map(path => `<option value="${esc(path)}">${esc(path)}</option>`).join('');
      if (options.includes(current)) select.value = current;
    });
    const count = $('[data-inbox-count]');
    if (count) { count.textContent = String(drafts.length); count.hidden = !drafts.length; }
    const hintNode = $('[data-inbox-hint]');
    if (hintNode) hintNode.textContent = drafts.length ? `${drafts.length} 条草稿。按建议的方向收进，或者去掉；去掉的下次归纳不会再出现` : '没有待处理的草稿';
    const empty = $('[data-inbox-empty]');
    if (empty) empty.hidden = drafts.length !== 0;
    const all = $('[data-inbox-all]');
    if (all) all.hidden = !drafts.length;
  }

  function setView(view) {
    state.view = view;
    $$('[data-view]').forEach(button => {
      if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    $('[data-view-work]').hidden = view !== 'work';
    $('[data-view-inbox]').hidden = view !== 'inbox';
    bulkMarkup();
  }
  $$('[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));

  function acceptDraft(draft) {
    const path = $('[data-draft-dest]', draft).value;
    const owner = draft.dataset.owner;
    const id = `${draft.dataset.draft}-${Date.now().toString(36)}`;
    const [domain, direction] = path.split(' / ');
    const title = $('.draft__title', draft).textContent;
    const cover = draft.dataset.cover;
    const avatar = Red.cards().find(card => card.dataset.noteOwner === owner)?.querySelector('.notecard__meta img')?.getAttribute('src') || '';
    const item = ensureAccountItem(path, owner);
    $(':scope > [role="group"]', item)?.insertAdjacentHTML('beforeend', noteLiMarkup({ id, title, cover, rowMeta: '刚刚收' }));
    grid?.insertAdjacentHTML('afterbegin', cardMarkup({ id, title, owner, domain, direction, hasNote: false, tags: [], cover, alt: '', savedAt: '刚刚收', avatar, hidden: true }));
    draft.remove();
    return path;
  }

  inboxList?.addEventListener('click', event => {
    const draft = event.target.closest('[data-draft]');
    if (!draft) return;
    if (event.target.closest('[data-draft-accept]')) {
      const before = snapshot();
      const title = $('.draft__title', draft).textContent;
      const path = acceptDraft(draft);
      Red.recount(); Red.render(); syncInbox();
      remember(`收进 ${title}`, before);
      offerUndo(`已把「${title}」收进「${path}」`);
    }
    if (event.target.closest('[data-draft-dismiss]')) {
      const before = snapshot();
      const title = $('.draft__title', draft).textContent;
      draft.remove();
      syncInbox();
      remember(`去掉 ${title}`, before);
      offerUndo(`已去掉「${title}」，下次归纳不会再出现`);
    }
  });

  $('[data-inbox-all]')?.addEventListener('click', () => {
    const drafts = $$('[data-draft]', inboxList);
    if (!drafts.length) return;
    const before = snapshot();
    drafts.forEach(acceptDraft);
    Red.recount(); Red.render(); syncInbox();
    remember(`收进 ${drafts.length} 条草稿`, before);
    offerUndo(`已按建议收进 ${drafts.length} 条，树上的计数已更新`);
  });

  function sweep() {
    const next = DRAFT_POOL.shift();
    if (next && inboxList) {
      const id = `d${$$('[data-draft]', inboxList).length + 10}`;
      inboxList.insertAdjacentHTML('afterbegin', `<li class="draft" data-draft="${id}" data-owner="${esc(next.owner)}" data-cover="${esc(next.cover)}">
      <img class="draft__cover" src="${esc(next.cover)}" alt="" width="60" height="80">
      <div class="draft__copy"><p class="draft__title">${esc(next.title)}</p><p class="draft__meta">${esc(next.meta)}</p></div>
      <label class="visually-hidden" for="draft-${id}">收到哪个方向</label>
      <select class="input input--line input--sm draft__dest" id="draft-${id}" data-draft-dest data-suggest="${esc(next.suggest)}"></select>
      <div class="draft__acts"><button class="btn btn--quiet btn--sm" type="button" data-draft-accept>收进</button><button class="btn btn--danger-text btn--sm" type="button" data-draft-dismiss>去掉</button></div>
    </li>`);
    }
    syncInbox();
    setView('inbox');
    toast(next ? '放进收纳箱 1 个页面，跳过 2 个已经收过的' : '开着的页面都处理过了，没有新的草稿');
  }
  $('[data-sweep]')?.addEventListener('click', sweep);
  $('[data-sweep-menu]')?.addEventListener('click', () => { $('[data-data-list]').hidden = true; sweep(); });

  /* ---------- keep the destination pickers in step with the tree ---------- */

  function syncPickers() {
    const select = $('#qa-dest');
    if (select) {
      const options = directionPaths();
      const current = select.value;
      select.innerHTML = options.map(path => `<option value="${esc(path)}">${esc(path)}</option>`).join('');
      if (options.includes(current)) select.value = current;
    }
    syncInbox();
  }

  document.addEventListener('rednote:render', syncPickers);

  /* ---------- ?focus= : other screens land here on a row (DESIGN-SYSTEM §7) ---------- */

  // Accepts a note id, a note title, a node name (any case: the reader writes 花扑Huapu) or a
  // full path. Selects it, opens every ancestor, scrolls it into view and marks it for a beat.
  function focusOn(raw) {
    const key = lower(raw);
    if (!key) return false;
    const noteRows = $$('.node--note[data-note-id]', tree);
    const noteRow = noteRows.find(row => lower(row.dataset.noteId) === key)
      || noteRows.find(row => lower(Red.rowTitle(row)) === key);
    if (noteRow) {
      const card = Red.cardById(noteRow.dataset.noteId);
      const account = noteRow.closest('[role="treeitem"]')?.parentElement?.closest('[role="treeitem"]')?.querySelector('[data-select]');
      Red.revealRow(noteRow);
      if (account) Red.selectByPath(Red.rowPath(account));
      if (card?.hidden) { Red.state.filter = 'all'; Red.render(); }
      flash(noteRow);
      noteRow.scrollIntoView({ block: 'center' });
      Red.syncTreeTabStops(noteRow);
      if (card) {
        Red.state.cursor = Red.cards().filter(item => !item.hidden).indexOf(card);
        Red.render();
        flash(card.closest('.notecell') || card);
        card.scrollIntoView({ block: 'center' });
        card.focus({ preventScroll: true });
      }
      return { type: 'note' };
    }
    const rows = Red.rows();
    const button = rows.find(row => lower(Red.rowPath(row)) === key)
      || rows.find(row => lower(row.dataset.name) === key)
      || rows.find(row => lower(Red.rowItem(row)?.dataset.node) === key);
    if (!button) return false;
    Red.revealRow(button);
    const twisty = $(':scope > .node > .node__twisty', Red.rowItem(button));
    if (twisty) Red.toggleItem(twisty, true);
    Red.selectByPath(Red.rowPath(button));
    flash(button.closest('.node'));
    button.scrollIntoView({ block: 'center' });
    Red.syncTreeTabStops(button);
    button.focus({ preventScroll: true });
    return { type: button.dataset.select, target: targetOf(button) };
  }

  function flash(node) {
    if (!node) return;
    node.classList.remove('is-focused');
    void node.offsetWidth;
    node.classList.add('is-focused');
    window.setTimeout(() => node.classList.remove('is-focused'), 2400);
  }

  /* ---------- boot ---------- */

  bulkMarkup();
  syncPickers();

  const params = new URLSearchParams(window.location.search);
  // Demo states for the review sheet: ?state=loading shows the skeleton, ?state=empty the first run.
  const demo = params.get('state');
  if (demo === 'empty') {
    tree.innerHTML = '';
    if (grid) grid.innerHTML = '';
    Red.recount();
    Red.render();
  } else if (demo === 'loading') {
    document.body.classList.add('is-loading');
    $$('[data-skel]').forEach(node => { node.hidden = false; });
  }

  const readId = params.get('read');
  if (readId) {
    // 深链进来：先把它所在的账号选中（网格就是那一组，翻页才有上下文），再打开阅读
    focusOn(readId);
    openRead(readId, { push: false });
  }

  const focus = params.get('focus');
  if (focus) {
    const found = focusOn(focus);
    if (!found) toast(`没找到「${focus}」，它可能被删了或改了名`);
    else if (params.get('action') === 'move' && found.type === 'account') openMove(found.target);
  }

  window.RedNoteAdmin = { exportModel, renderModel, validate, snapshot, toast, focusOn, requestDelete, setView, toMarkdown };
})();
