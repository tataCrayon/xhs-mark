/* Side panel (v0.7). The panel's one job is "find it and get back to it": search, the recent
 * captures and the tree all end in the same place — a selected note whose one solid button opens
 * the original page. Organising (rename, move, tag, archive, delete) is reachable from the row
 * menu and the bulk bar, every change is one snapshot that a Toast can undo.
 *
 * Boundary, kept from the spec: the panel shows one line of the annotation but does not edit it —
 * that stays in the reader and the manager.
 *
 * ?state=empty / ?state=loading render the two states without data.
 */
(() => {
  'use strict';

  const UI = window.UI;
  const panel = document.querySelector('.panel');
  const tree = panel?.querySelector('.tree');
  if (!tree || !UI) return;

  const { $, $$ } = UI;
  const lower = text => text.trim().toLowerCase();

  const state = { filter: 'all', query: '', multi: new Set(), tabs: { active: 12, limit: 15, auto: true }, inbox: 3, swept: false };
  let expansion = null;

  UI.initDialogs();

  const rowOf = node => node?.closest('[role="treeitem"]');
  const directRow = item => (item ? $(':scope > .node', item) : null);
  const labelOf = row => $('.node__name', row) || $('.node__id', row);
  // The account label also holds its avatar (an <img>, or a one-letter <span>): the name is the rest.
  const nameOf = row => [...(labelOf(row)?.childNodes || [])]
    .filter(node => !node.classList?.contains('node__avatar'))
    .map(node => node.textContent).join('').trim();
  const kindOf = row => (row.classList.contains('node--note') ? 'note'
    : row.classList.contains('node--account') ? 'account'
      : row.classList.contains('node--direction') ? 'direction' : 'domain');
  const twistyOf = item => $(':scope > .node > .node__twisty', item);
  const parentItem = item => item?.parentElement?.closest('[role="treeitem"]') || null;
  const toggle = (item, expanded) => {
    if (twistyOf(item)) window.treeFolding?.toggleItem(twistyOf(item), expanded);
  };

  /* ---------- addressing: a row's path is built from its ancestors ---------- */

  function pathOf(row) {
    const names = [];
    let item = rowOf(row);
    while (item) {
      const own = directRow(item);
      if (own) names.unshift(nameOf(own));
      item = parentItem(item);
    }
    return names.join(' / ');
  }

  const itemByPath = path => $$('[role="treeitem"]', tree).find(item => pathOf(directRow(item)) === path) || null;
  const itemsOfKind = kind => $$('[role="treeitem"]', tree).filter(item => directRow(item)?.classList.contains(`node--${kind}`));

  function ownerOf(noteRow) {
    const account = parentItem(rowOf(noteRow));
    return account ? nameOf(directRow(account)) : '';
  }

  /* 产品的招牌：这条笔记写进浏览器标签页的标题。规则和扩展一样：账号 · 标题第一句（最多 12 字）。
     选中条和树行用同一个函数，同一篇在两处写法一致（finish review #1 / #4）。 */
  function tabTitleOf(noteRow) {
    const title = nameOf(noteRow);
    const head = title.split(/[\s：:，,|｜]/)[0] || title;
    const short = head.length > 12 ? `${head.slice(0, 12)}…` : head;
    const owner = ownerOf(noteRow);
    return owner ? `${owner} · ${short}` : short;
  }

  /* 原页签开着的那几行，在标题下面一行写出它此刻的标签页标题：在树里就认得出哪个页签是哪条 */
  function paintRowSignatures() {
    $$('.node--note', tree).forEach(row => {
      let line = $('.node__sig', row);
      if (row.dataset.tab !== 'open') { line?.remove(); return; }
      if (!line) {
        line = document.createElement('span');
        line.className = 'node__sig';
        row.append(line);
      }
      line.textContent = tabTitleOf(row);
    });
  }

  function directionOf(noteRow) {
    const direction = parentItem(parentItem(rowOf(noteRow)));
    return direction ? nameOf(directRow(direction)) : '';
  }

  /* ---------- folding ---------- */

  function saveExpansion() {
    expansion = new Map();
    $$('[role="treeitem"]', tree).forEach(item => {
      if (item.hasAttribute('aria-expanded')) expansion.set(item, item.getAttribute('aria-expanded'));
    });
  }

  function restoreExpansion() {
    if (!expansion) return;
    expansion.forEach((value, item) => {
      if (item.isConnected) toggle(item, value === 'true');
    });
    expansion = null;
  }

  function revealItem(item) {
    let up = parentItem(item);
    while (up) { toggle(up, true); up = parentItem(up); }
  }

  /* ---------- search highlighting: only the name, never the counts ---------- */

  function clearHits() {
    $$('mark.hit', tree).forEach(mark => {
      const parent = mark.parentNode;
      mark.replaceWith(document.createTextNode(mark.textContent));
      parent.normalize();
    });
  }

  function markHits(row) {
    const label = labelOf(row);
    if (!label || !state.query) return;
    [...label.childNodes].filter(node => node.nodeType === 3).forEach(node => {
      const text = node.textContent;
      const at = text.toLowerCase().indexOf(state.query);
      if (at < 0) return;
      const mark = document.createElement('mark');
      mark.className = 'hit';
      mark.textContent = text.slice(at, at + state.query.length);
      const after = document.createTextNode(text.slice(at + state.query.length));
      node.textContent = text.slice(0, at);
      node.after(mark, after);
    });
  }

  /* ---------- visibility ---------- */

  const isAnnotated = row => Boolean(row.dataset.annot);
  const selfHit = row => {
    if (!state.query) return true;
    const hay = `${nameOf(row)} ${row.dataset.annot || ''} ${row.dataset.tags || ''}`.toLowerCase();
    return hay.includes(state.query);
  };

  function noteShown(row, forced) {
    if (!forced && !selfHit(row)) return false;
    if (state.filter === 'annotated') return isAnnotated(row);
    if (state.filter === 'unarchived') return !row.classList.contains('is-archived');
    return true;
  }

  // A branch survives only if a note under it survives. When the branch's own name matches the
  // query, everything under it counts as a match — searching "蓝色水晶" must show what is in it.
  function walk(list, forced) {
    let any = false;
    $$(':scope > li', list).forEach(item => {
      const row = directRow(item);
      const group = $(':scope > [role="group"]', item);
      let shown;
      if (row?.classList.contains('node--note')) {
        shown = noteShown(row, forced);
      } else {
        const own = Boolean(state.query) && selfHit(row) && !forced;
        const childShown = group ? walk(group, forced || own) : false;
        const empty = group ? !$('.node--note', group) : true;
        shown = childShown || (own && empty && state.filter === 'all');
      }
      item.hidden = !shown;
      if (shown && row && state.query && (forced || selfHit(row))) markHits(row);
      // A filter is a reason to look inside: opening the matches beats making the user unfold them.
      if (shown && group && (state.query || state.filter !== 'all')) toggle(item, true);
      any = any || shown;
    });
    return any;
  }

  // Counts always add up to the visible note rows under each branch — on every level.
  function recount() {
    const count = list => {
      let total = 0;
      $$(':scope > li', list).forEach(item => {
        const row = directRow(item);
        const group = $(':scope > [role="group"]', item);
        if (row?.classList.contains('node--note')) {
          total += item.hidden ? 0 : 1;
          return;
        }
        const own = group ? count(group) : 0;
        const badge = row ? $('.node__count', row) : null;
        if (badge) badge.textContent = `${own} 篇`;
        total += own;
      });
      return total;
    };
    return count(tree);
  }

  function paintTotal(total) {
    const holder = $('[data-total]');
    if (!holder) return;
    const accounts = new Set(itemsOfKind('account').filter(item => !item.hidden).map(item => nameOf(directRow(item)))).size;
    const filtered = Boolean(state.query) || state.filter !== 'all';
    holder.classList.toggle('is-filtered', filtered);
    // 树的标题就是这棵树的事实：多少篇、多少个号（Hallmark gate 54：标题要带信息，不是给下面起名）
    holder.textContent = state.query ? `找到 ${total} 篇`
      : state.filter === 'annotated' ? `有批注的 ${total} 篇`
        : state.filter === 'unarchived' ? `没归档的 ${total} 篇`
          : `全部 ${total} 篇，${accounts} 个账号`;
  }

  function paintNoResult(total) {
    const box = $('[data-noresult]');
    if (!box) return;
    const filtered = Boolean(state.query) || state.filter !== 'all';
    box.hidden = !(filtered && total === 0);
    const bar = $('.panel__secbar');
    if (bar) bar.hidden = !box.hidden;
    if (box.hidden) return;
    const raw = $('#q-panel')?.value.trim() || '';
    $('[data-noresult-title]', box).textContent = state.query ? `没找到「${raw}」`
      : state.filter === 'annotated' ? '还没有写过批注的笔记' : '都归档了';
    $('[data-noresult-lead]', box).textContent = state.query
      ? (state.filter === 'all' ? '换个词，或者搜账号名、批注里的字。' : '当前只看一部分，换回「全部」再搜搜看。')
      : '在阅读器或管理页里写的批注，会让笔记出现在这里。';
    $('[data-noresult-reset]', box).textContent = state.query ? '清空搜索' : '看全部';
  }

  function paintChrome() {
    const searching = Boolean(state.query);
    const inbox = $('[data-inbox]');
    if (inbox) inbox.hidden = searching || state.inbox === 0;
    const recent = $('.panel__recent');
    if (recent) recent.hidden = searching || state.filter !== 'all';
    const collapse = $('[data-collapse-all]');
    if (collapse) collapse.hidden = searching || state.filter !== 'all';
    $('[data-scroll]')?.classList.toggle('is-searching', searching || state.filter !== 'all');
    const clear = $('[data-search-clear]');
    if (clear) clear.hidden = !($('#q-panel')?.value);
  }

  function titleRows() {
    $$('.node', tree).forEach(row => {
      const tab = row.dataset.tab === 'open' ? '，原页签开着' : row.dataset.tab === 'asleep' ? '，原页签休眠中' : '';
      row.title = `${nameOf(row)}${tab}`;
    });
  }

  function apply() {
    clearHits();
    $$('[role="treeitem"]', tree).forEach(item => { item.hidden = false; });
    if (state.query || state.filter !== 'all') walk(tree, false);
    const total = recount();
    paintTotal(total);
    paintNoResult(total);
    paintChrome();
    titleRows();
    // Keep whichever row holds the tab stop now; on first paint that is the first row.
    syncTreeTabStops($$('.node__twisty, .node--note', tree).find(node => node.tabIndex === 0) || null);
  }

  function setQuery(value) {
    const next = lower(value);
    if (next && !state.query && state.filter === 'all') saveExpansion();
    state.query = next;
    if (!next && state.filter === 'all') restoreExpansion();
    apply();
  }

  function clearSearch() {
    const input = $('#q-panel');
    if (input) input.value = '';
    setQuery('');
  }

  $('#q-panel')?.addEventListener('input', event => setQuery(event.currentTarget.value));
  $('#q-panel')?.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); clearSearch(); return; }
    // ↓ from the field lands on the first visible row: search, then walk, without the mouse.
    if (event.key === 'ArrowDown') {
      const first = focusables()[0];
      if (first) { event.preventDefault(); focusRow(first); }
    }
  });
  $('[data-search-clear]')?.addEventListener('click', () => { clearSearch(); $('#q-panel')?.focus(); });

  const segButtons = $$('.toolbar .seg__btn');
  function setFilter(next) {
    if (next !== 'all' && state.filter === 'all' && !state.query) saveExpansion();
    state.filter = next;
    segButtons.forEach((button, index) => {
      if (['all', 'annotated', 'unarchived'][index] === next) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    if (next === 'all' && !state.query) restoreExpansion();
    apply();
  }
  segButtons.forEach((button, index) => {
    button.addEventListener('click', () => setFilter(['all', 'annotated', 'unarchived'][index]));
  });

  $('[data-noresult-reset]')?.addEventListener('click', () => {
    if (state.query) clearSearch();
    else setFilter('all');
  });

  $('[data-collapse-all]')?.addEventListener('click', event => {
    const branches = $$('[role="treeitem"]', tree).filter(item => twistyOf(item));
    const anyOpen = branches.some(item => item.getAttribute('aria-expanded') === 'true');
    branches.forEach(item => toggle(item, !anyOpen));
    event.currentTarget.textContent = anyOpen ? '全部展开' : '全部收起';
    syncTreeTabStops(null);
  });

  /* ---------- the selected note ---------- */

  const editor = $('[data-editor]');

  function paintEditor(row) {
    if (!editor) return;
    if (!row || !row.isConnected) { editor.hidden = true; return; }
    editor.hidden = false;
    const title = nameOf(row);
    const owner = ownerOf(row);
    $('[data-editor-title]', editor).textContent = title;
    const cover = $('[data-editor-cover]', editor);
    if (cover && row.dataset.cover) cover.src = `./assets/img/${row.dataset.cover}`;
    // Where it sits, in the tree's own words (方向 / 账号), and when it came in.
    $('[data-editor-path]', editor).textContent = [directionOf(row), owner].filter(Boolean).join(' / ');
    $('[data-editor-when]', editor).textContent = [
      row.dataset.saved ? `${row.dataset.saved}收进` : '',
      row.classList.contains('is-archived') ? '已归档' : ''
    ].filter(Boolean).join('，');
    const note = $('[data-editor-annot]', editor);
    note.textContent = row.dataset.annot || '还没写批注，去阅读器里写';
    note.classList.toggle('is-empty', !row.dataset.annot);
    // The product's signature: the title this note writes into its browser tab, with where that
    // tab is right now — that is also what tells you whether 打开原页 switches or opens.
    // Same rule as the extension: the first phrase of the title, at most 12 characters.
    $('[data-panel-tab-title] b', editor).textContent = tabTitleOf(row);
    const sig = $('[data-panel-tab-title]', editor);
    if (row.dataset.tab) sig.dataset.tab = row.dataset.tab;
    else delete sig.dataset.tab;
    sig.title = row.dataset.tab === 'open' ? '原页签开着，标题已经换成这样'
      : row.dataset.tab === 'asleep' ? '原页签休眠中，点开就恢复' : '原页签没开；打开后标签页会显示这个标题';
  }

  function selectNote(row, { scroll = false } = {}) {
    $$('.node--note', tree).forEach(node => node.classList.remove('is-selected'));
    if (!row) { paintEditor(null); return; }
    row.classList.add('is-selected');
    revealItem(rowOf(row));
    paintEditor(row);
    syncTreeTabStops(row);
    if (scroll) row.scrollIntoView({ block: 'nearest' });
  }

  const selectedRow = () => $('.node--note.is-selected', tree);

  function openOriginal(row) {
    if (!row) return;
    const wasOpen = row.dataset.tab === 'open' || row.dataset.tab === 'asleep';
    UI.openOriginal(wasOpen);
    if (row.dataset.tab !== 'open') {
      row.dataset.tab = 'open';
      if (!wasOpen) setTabs(state.tabs.active + 1);
      titleRows();
      if (row === selectedRow()) paintEditor(row);
    }
  }

  $('[data-open-original]')?.addEventListener('click', () => openOriginal(selectedRow()));
  // 阅读在管理页中间栏原地打开（真实扩展里复用已开的管理页页签）
  $('[data-open-reader]')?.addEventListener('click', () => {
    const id = selectedRow()?.dataset.noteId || 'n1';
    window.location.href = `./manager.html?read=${encodeURIComponent(id)}`;
  });
  $('[data-open-manager]')?.addEventListener('click', () => UI.goManager(nameOf(selectedRow() || tree)));
  $('[data-editor-close]')?.addEventListener('click', () => {
    const row = selectedRow();
    selectNote(null);
    row?.focus();
  });

  $$('[data-reveal]').forEach(button => {
    button.addEventListener('click', () => {
      const row = $$('.node--note', tree).find(node => nameOf(node) === button.dataset.reveal);
      if (!row) { UI.toast('这一篇已经不在树里了'); return; }
      selectNote(row, { scroll: true });
    });
  });

  const recentFold = $('[data-recent-fold]');
  function foldRecent(open) {
    if (!recentFold) return;
    recentFold.setAttribute('aria-expanded', String(open));
    $('#sp-recent-list').hidden = !open;
  }
  recentFold?.addEventListener('click', () => foldRecent(recentFold.getAttribute('aria-expanded') !== 'true'));
  // A short panel keeps its height for the tree: the recent list starts folded under 720px.
  foldRecent(window.innerHeight > 720);

  $('[data-go-manager]')?.addEventListener('click', () => UI.goManager());
  $('[data-inbox]')?.addEventListener('click', () => UI.goManager('inbox'));

  /* ---------- multi-select ---------- */

  function paintMulti() {
    tree.setAttribute('aria-multiselectable', String(state.multi.size > 0));
    $$('.node', tree).forEach(row => {
      const on = state.multi.has(pathOf(row));
      row.classList.toggle('is-multi', on);
      const item = rowOf(row);
      if (!item) return;
      if (on) item.setAttribute('aria-selected', 'true');
      else item.removeAttribute('aria-selected');
    });
    const bar = $('[data-bulkbar]');
    if (!bar) return;
    bar.hidden = state.multi.size === 0;
    if (!state.multi.size) return;
    const notes = [...state.multi].reduce((total, path) => {
      const item = itemByPath(path);
      if (!item) return total;
      return total + (directRow(item)?.classList.contains('node--note') ? 1 : $$('.node--note', item).length);
    }, 0);
    const count = $('[data-bulk-count]', bar);
    count.textContent = `已选 ${state.multi.size} 项`;
    count.title = `共 ${notes} 篇笔记`;
  }

  function clearMulti() {
    if (!state.multi.size) return;
    state.multi.clear();
    paintMulti();
  }

  function toggleMulti(row) {
    const path = pathOf(row);
    if (state.multi.has(path)) state.multi.delete(path);
    else state.multi.add(path);
    paintMulti();
  }

  /* ---------- snapshots: one undo for every change ---------- */

  function snapshot() {
    clearHits();
    return { html: tree.innerHTML, selected: selectedRow() ? pathOf(selectedRow()) : '' };
  }

  function restore(before) {
    tree.innerHTML = before.html;
    clearMulti();
    apply();
    const item = before.selected ? itemByPath(before.selected) : null;
    selectNote(item ? directRow(item) : null);
  }

  function mutate(label, change) {
    const before = snapshot();
    change();
    clearMulti();
    apply();
    if (!selectedRow()) paintEditor(null);
    UI.toast(label, {
      label: '撤销',
      run: () => {
        restore(before);
        UI.toast('已撤销');
      }
    });
  }

  /* ---------- move ---------- */

  function accountItemMarkup(owner) {
    const li = document.createElement('li');
    li.setAttribute('role', 'treeitem');
    li.setAttribute('aria-expanded', 'true');
    li.innerHTML = `
      <div class="node node--account">
        <button class="node__twisty" type="button" aria-expanded="true" aria-label="折叠 ${owner} 的笔记" tabindex="-1">
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5 L7.5 6 L4 9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path></svg>
        </button>
        <span class="node__id"><span class="node__avatar node__avatar--text" aria-hidden="true">${[...owner][0] || '?'}</span>${owner}</span>
        <span class="node__count num">0 篇</span>
      </div>
      <ul role="group"></ul>`;
    return li;
  }

  function ensureAccount(directionItem, owner) {
    const group = directionItem ? $(':scope > [role="group"]', directionItem) : null;
    if (!group) return null;
    const existing = $$(':scope > li', group).find(item => nameOf(directRow(item)) === owner);
    if (existing) return existing;
    const created = accountItemMarkup(owner);
    group.append(created);
    return created;
  }

  function moveItem(item, targetDirectionPath) {
    const row = directRow(item);
    const target = itemByPath(targetDirectionPath);
    if (!row || !target || target === item || target.contains(item)) return false;
    const kind = kindOf(row);

    if (kind === 'account') {
      const owner = nameOf(row);
      const group = $(':scope > [role="group"]', target);
      if (!group) return false;
      const existing = $$(':scope > li', group).find(child => nameOf(directRow(child)) === owner && child !== item);
      if (existing) {
        // The account already lives there: merge the notes instead of a second row of the same name.
        $$('.node--note', item).forEach(note => $(':scope > [role="group"]', existing).append(note.closest('li')));
        item.remove();
      } else {
        group.append(item);
      }
      toggle(target, true);
      return true;
    }

    if (kind === 'note') {
      if (parentItem(parentItem(item)) === target) return false;
      const accountItem = ensureAccount(target, ownerOf(row));
      accountItem?.querySelector(':scope > [role="group"]')?.append(item);
      if (accountItem) { toggle(accountItem, true); toggle(target, true); }
      return Boolean(accountItem);
    }
    return false;
  }

  let moveTargets = [];

  function openMove(targets) {
    moveTargets = targets;
    const dialog = $('[data-dlg-move]');
    const select = $('[data-move-target]', dialog);
    const options = itemsOfKind('direction').map(item => pathOf(directRow(item)));
    select.innerHTML = options.map(path => `<option>${path}</option>`).join('');
    const own = targets[0].path.split(' / ').slice(0, 2).join(' / ');
    const other = options.find(path => path !== own);
    if (other) select.value = other;
    $('h2', dialog).textContent = targets.length > 1 ? `移动 ${targets.length} 项` : `移动「${targets[0].name}」`;
    UI.openDialog(dialog, '[data-move-target]');
  }

  $('[data-dlg-move] [data-confirm]')?.addEventListener('click', () => {
    const dialog = $('[data-dlg-move]');
    const destination = $('[data-move-target]', dialog).value;
    const targets = moveTargets.filter(target => target.kind === 'note' || target.kind === 'account');
    UI.closeDialog(dialog);
    if (!targets.length) { UI.toast('只有笔记和账号能换方向'); return; }
    let moved = 0;
    mutate(`已移到「${destination}」`, () => {
      targets.forEach(target => { if (target.item.isConnected && moveItem(target.item, destination)) moved += 1; });
    });
    if (!moved) UI.toast('它本来就在这个方向下');
  });

  /* ---------- rename ---------- */

  let renameTarget = null;

  function openRename(target) {
    if (target.kind === 'note') return;
    renameTarget = target;
    const dialog = $('[data-dlg-rename]');
    $('h2', dialog).textContent = `重命名「${target.name}」`;
    $('#dlg-rename-input', dialog).value = target.name;
    UI.openDialog(dialog, '#dlg-rename-input');
  }

  function commitRename() {
    const dialog = $('[data-dlg-rename]');
    const name = $('#dlg-rename-input', dialog).value.trim();
    const target = renameTarget;
    UI.closeDialog(dialog);
    if (!target || !name || name === target.name) return;
    mutate(`已改名为「${name}」`, () => {
      const label = labelOf(target.row);
      if (!label) return;
      // Account rows hold an avatar inside the same element; only the text is replaced.
      [...label.childNodes].filter(node => node.nodeType === 3 || node.nodeName === 'MARK').forEach(node => node.remove());
      label.append(document.createTextNode(name));
      const twisty = $('.node__twisty', target.row);
      if (twisty) {
        const verb = twisty.getAttribute('aria-expanded') === 'true' ? '折叠' : '展开';
        twisty.setAttribute('aria-label', `${verb} ${name}${target.kind === 'account' ? ' 的笔记' : ''}`);
      }
    });
    if (selectedRow()) paintEditor(selectedRow());
  }

  $('[data-dlg-rename] [data-confirm]')?.addEventListener('click', commitRename);
  $('#dlg-rename-input')?.addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); commitRename(); }
  });

  /* ---------- tags ---------- */

  const KNOWN_TAGS = ['配色参考', '待复刻', '灵感', '配绳', '染色', '原矿参考'];
  let tagTargets = [];

  function openTag(targets) {
    tagTargets = targets;
    const dialog = $('[data-dlg-tag]');
    const holder = $('[data-tag-choices]', dialog);
    const current = new Set((targets[0].row.dataset.tags || '').split(/[,，]/).filter(Boolean));
    holder.innerHTML = KNOWN_TAGS
      .map(tag => `<button class="chip" type="button" aria-pressed="${current.has(tag)}" data-tag="${tag}">${tag}</button>`)
      .join('');
    $('#dlg-tag-input', dialog).value = '';
    $('h2', dialog).textContent = targets.length > 1 ? `给 ${targets.length} 项加标签` : `给「${targets[0].name}」加标签`;
    UI.openDialog(dialog, '[data-tag-choices] .chip');
  }

  $('[data-dlg-tag] [data-tag-choices]')?.addEventListener('click', event => {
    const chip = event.target.closest('[data-tag]');
    if (!chip) return;
    chip.setAttribute('aria-pressed', chip.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
  });

  $('[data-dlg-tag] [data-confirm]')?.addEventListener('click', () => {
    const dialog = $('[data-dlg-tag]');
    const picked = $$('[data-tag][aria-pressed="true"]', dialog).map(chip => chip.dataset.tag);
    const extra = ($('#dlg-tag-input', dialog).value || '').split(/[,，\s]+/).filter(Boolean);
    const tags = [...new Set([...picked, ...extra])];
    const paths = tagTargets.map(target => target.path);
    UI.closeDialog(dialog);
    if (!paths.length) return;
    mutate(tags.length ? `已打上标签：${tags.join('、')}` : '已清空标签', () => {
      paths.map(itemByPath).filter(Boolean).forEach(item => {
        const row = directRow(item);
        if (tags.length) row.dataset.tags = tags.join(',');
        else delete row.dataset.tags;
      });
    });
    if (selectedRow()) paintEditor(selectedRow());
  });

  /* ---------- new direction ---------- */

  function openNewDirection(target) {
    const dialog = $('[data-dlg-new]');
    const select = $('[data-new-parent]', dialog);
    const domains = itemsOfKind('domain').map(item => nameOf(directRow(item)));
    select.innerHTML = domains.map(name => `<option>${name}</option>`).join('');
    if (target) select.value = target.name;
    $('#dlg-new-name', dialog).value = '';
    $('[data-new-help]', dialog).textContent = '同名会提示，不会重复建。';
    UI.openDialog(dialog, '#dlg-new-name');
  }

  $('[data-dlg-new] [data-confirm]')?.addEventListener('click', () => {
    const dialog = $('[data-dlg-new]');
    const parentName = $('[data-new-parent]', dialog).value;
    const name = $('#dlg-new-name', dialog).value.trim();
    const domain = itemByPath(parentName);
    if (!name || !domain) { $('#dlg-new-name', dialog).focus(); return; }
    if (itemByPath(`${parentName} / ${name}`)) {
      $('[data-new-help]', dialog).textContent = `「${parentName}」下已经有「${name}」了。`;
      return;
    }
    UI.closeDialog(dialog);
    mutate(`已在「${parentName}」下新建「${name}」`, () => {
      const li = document.createElement('li');
      li.setAttribute('role', 'treeitem');
      li.setAttribute('aria-expanded', 'true');
      li.innerHTML = `
        <div class="node node--direction">
          <button class="node__twisty" type="button" aria-expanded="true" aria-label="折叠 ${name}" tabindex="-1">
            <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5 L7.5 6 L4 9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"></path></svg>
          </button>
          <span class="node__name">${name}</span>
          <span class="node__count num">0 篇</span>
        </div>
        <ul role="group"></ul>`;
      $(':scope > [role="group"]', domain)?.append(li);
      toggle(domain, true);
    });
  });

  /* ---------- delete: notes and accounts go at once (with undo), branches ask first ---------- */

  let deleteTarget = null;

  function removeTargets(targets) {
    const notes = targets.reduce((n, target) => n + (target.kind === 'note' ? 1 : target.notes), 0);
    const label = targets.length === 1
      ? `已删除「${targets[0].name}」${targets[0].kind === 'note' ? '' : `（${notes} 篇）`}`
      : `已删除 ${targets.length} 项（${notes} 篇）`;
    mutate(label, () => targets.forEach(target => target.item?.remove()));
  }

  function requestDelete(target) {
    if (target.kind === 'note' || target.kind === 'account') { removeTargets([target]); return; }
    deleteTarget = target;
    const dialog = $('[data-dlg-delete]');
    const what = target.kind === 'domain' ? '领域' : '方向';
    $('#dlg-delete-title', dialog).textContent = `删除${what}「${target.name}」？`;
    $('[data-delete-copy]', dialog).textContent = target.notes
      ? `里面的 ${target.notes} 篇笔记和它们的批注、标签会一起删掉。删完 7 秒内可以撤销。`
      : `这个${what}是空的，删掉不影响任何笔记。`;
    $('[data-confirm]', dialog).textContent = target.notes ? `删除 ${target.notes} 篇` : '删除';
    UI.openDialog(dialog, '[data-close]');
  }

  $('[data-dlg-delete] [data-confirm]')?.addEventListener('click', () => {
    UI.closeDialog($('[data-dlg-delete]'));
    if (deleteTarget?.item) removeTargets([deleteTarget]);
    deleteTarget = null;
  });

  /* ---------- archive ---------- */

  function archiveTargets(targets) {
    const items = targets.map(target => target.item).filter(Boolean);
    if (!items.length) return;
    const rows = items.flatMap(item => [directRow(item), ...$$('.node--note', item)]).filter(Boolean);
    const undoing = rows.every(row => row.classList.contains('is-archived'));
    mutate(undoing ? `已取消归档 ${items.length} 项` : `已归档 ${items.length} 项`, () => {
      rows.forEach(row => row.classList.toggle('is-archived', !undoing));
    });
    if (selectedRow()) paintEditor(selectedRow());
  }

  /* ---------- the row menu ---------- */

  const menuEl = $('[data-menu]');
  const menu = UI.createMenu(menuEl);
  let menuTarget = null;

  function targetOf(row) {
    const item = rowOf(row);
    return { row, item, name: nameOf(row), path: pathOf(row), kind: kindOf(row), notes: item ? $$('.node--note', item).length : 0 };
  }

  const MENU_BY_KIND = {
    note: ['open', 'manager', 'move', 'tag', 'copy', 'archive', 'delete'],
    account: ['manager', 'rename', 'move', 'tag', 'copy', 'archive', 'delete'],
    direction: ['manager', 'rename', 'archive', 'delete'],
    domain: ['manager', 'rename', 'newdir', 'archive', 'delete']
  };

  function shapeMenu(target) {
    if (!menuEl) return;
    const allowed = MENU_BY_KIND[target.kind];
    $$('[data-action]', menuEl).forEach(item => { item.hidden = !allowed.includes(item.dataset.action); });
    // A separator is only drawn between two groups that both have something.
    $$('.menu__sep', menuEl).forEach(sep => {
      const before = [];
      let node = sep.previousElementSibling;
      while (node && !node.classList.contains('menu__sep')) { before.push(node); node = node.previousElementSibling; }
      sep.hidden = !before.some(item => !item.hidden);
    });
    const archived = target.row.classList.contains('is-archived');
    $('[data-action="archive"]', menuEl).textContent = archived ? '取消归档' : '归档';
    const del = $('[data-action="delete"]', menuEl);
    del.firstChild.textContent = target.kind === 'note' ? '删除'
      : target.kind === 'account' ? `删除（${target.notes} 篇）` : `删除（${target.notes} 篇）…`;
  }

  function openMenuFor(row, x, y) {
    menuTarget = targetOf(row);
    shapeMenu(menuTarget);
    const focusTarget = row.classList.contains('node--note') ? row : $('.node__twisty', row) || row;
    menu.open(x, y, focusTarget);
  }

  tree.addEventListener('contextmenu', event => {
    const row = event.target.closest('.node');
    if (!row) return;
    event.preventDefault();
    openMenuFor(row, event.clientX, event.clientY);
  });

  menu.onPick = action => {
    const target = menuTarget;
    if (!target) return;
    if (action === 'open') { selectNote(target.row); openOriginal(target.row); }
    else if (action === 'manager') UI.goManager(target.name);
    else if (action === 'rename') openRename(target);
    else if (action === 'move') openMove([target]);
    else if (action === 'tag') openTag([target]);
    else if (action === 'newdir') openNewDirection(target);
    else if (action === 'copy') copyLink(target);
    else if (action === 'archive') archiveTargets([target]);
    else if (action === 'delete') requestDelete(target);
  };

  function copyLink(target) {
    const text = target.kind === 'note'
      ? `https://www.xiaohongshu.com/explore/${encodeURIComponent(target.name)}`
      : `https://www.xiaohongshu.com/user/profile/${encodeURIComponent(target.name)}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    UI.toast('链接已复制');
  }

  /* ---------- bulk bar ---------- */

  const bulkTargets = () => [...state.multi].map(itemByPath).filter(Boolean).map(item => targetOf(directRow(item)));

  $('[data-bulk-clear]')?.addEventListener('click', clearMulti);
  $('[data-bulk-archive]')?.addEventListener('click', () => archiveTargets(bulkTargets()));
  $('[data-bulk-delete]')?.addEventListener('click', () => {
    const targets = bulkTargets();
    if (targets.length) removeTargets(targets);
  });
  $('[data-bulk-move]')?.addEventListener('click', () => {
    const targets = bulkTargets();
    if (targets.length) openMove(targets);
  });
  $('[data-bulk-tag]')?.addEventListener('click', () => {
    const targets = bulkTargets();
    if (targets.length) openTag(targets);
  });

  /* ---------- open tabs: the rail, sweep and sleep ---------- */

  const rail = $('.panel__rail');

  function setTabs(active) {
    state.tabs.active = Math.max(0, active);
    const { limit } = state.tabs;
    const fill = $('.rail__fill', rail);
    if (fill) fill.style.width = `${Math.min(100, Math.round((state.tabs.active / limit) * 100))}%`;
    const text = $('[data-rail-text]', rail);
    if (text) text.textContent = `开着 ${state.tabs.active} 页，上限 ${limit}`;
    $('[data-rail-meter]', rail)?.setAttribute('aria-label', `开着 ${state.tabs.active} 个小红书页面，上限 ${limit} 个`);
    rail?.classList.toggle('is-over', state.tabs.active > limit);
    const sweep = $('[data-empty] [data-sweep]');
    if (sweep && !state.swept) sweep.textContent = `把开着的 ${state.tabs.active} 个页面先放进收纳箱`;
  }

  function paintInbox() {
    const count = $('[data-inbox-count]');
    if (count) count.textContent = String(state.inbox);
    paintChrome();
  }

  $$('[data-sweep]').forEach(button => {
    button.addEventListener('click', () => {
      if (state.swept) { UI.toast('开着的页面都已经在收纳箱或树里了'); return; }
      state.swept = true;
      const added = 5;
      state.inbox += added;
      paintInbox();
      UI.toast(`已把 ${added} 个页面放进收纳箱`, { label: '去归类', run: () => UI.goManager('inbox') });
    });
  });

  const railMenuEl = $('[data-rail-menu]');
  const railMenu = UI.createMenu(railMenuEl);
  $('[data-rail-more]')?.addEventListener('click', event => {
    const anchor = event.currentTarget;
    const box = anchor.getBoundingClientRect();
    railMenu.open(box.right, box.top, anchor);
    const own = railMenuEl.getBoundingClientRect();
    railMenuEl.style.left = `${Math.max(8, box.right - own.width)}px`;
    railMenuEl.style.top = `${Math.max(8, box.top - own.height - 4)}px`;
  });

  railMenu.onPick = (action, item) => {
    if (action === 'sleep') {
      const slept = Math.min(3, state.tabs.active);
      setTabs(state.tabs.active - slept);
      UI.toast(slept ? `休眠了 ${slept} 个最久没看的页面，点开就恢复` : '没有可以休眠的页面');
    } else if (action === 'auto') {
      state.tabs.auto = !state.tabs.auto;
      item.setAttribute('aria-checked', String(state.tabs.auto));
      UI.toast(state.tabs.auto ? '超过上限会自动休眠最久没看的页面' : '已关掉自动休眠');
    } else if (action === 'limit') {
      state.tabs.limit = Number(item.dataset.limit);
      $$('[data-action="limit"]', railMenuEl).forEach(other => other.setAttribute('aria-checked', String(other === item)));
      setTabs(state.tabs.active);
    }
  };

  /* ---------- keyboard: one tab stop for the tree, arrows walk it ---------- */

  const focusables = () => $$('.node__twisty, .node--note', tree)
    .filter(node => !node.closest('[hidden]') && !node.disabled);

  function syncTreeTabStops(active) {
    $$('.node__twisty, .node--note', tree).forEach(node => { node.tabIndex = -1; });
    const list = focusables();
    const target = active && list.includes(active) ? active : list[0];
    if (target) target.tabIndex = 0;
  }

  function focusRow(node) {
    if (!node) return;
    syncTreeTabStops(node);
    node.focus();
  }

  tree.addEventListener('focusin', event => {
    const control = event.target.closest('.node__twisty, .node--note');
    if (control) syncTreeTabStops(control);
  });

  tree.addEventListener('keydown', event => {
    const control = event.target.closest('.node__twisty, .node--note');
    if (!control) return;
    const list = focusables();
    const index = list.indexOf(control);
    const item = rowOf(control);
    const row = control.closest('.node');

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (event.key === 'ArrowUp' && index === 0) { $('#q-panel')?.focus(); return; }
      focusRow(list[Math.min(list.length - 1, Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1)))]);
      return;
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      focusRow(list[event.key === 'Home' ? 0 : list.length - 1]);
      return;
    }
    if ((event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu') {
      event.preventDefault();
      const box = row.getBoundingClientRect();
      openMenuFor(row, box.left + 32, box.bottom);
      return;
    }
    if (event.key === 'Delete') {
      event.preventDefault();
      requestDelete(targetOf(row));
      return;
    }
    if (control.classList.contains('node__twisty')) {
      const open = item.getAttribute('aria-expanded') === 'true';
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        if (!open) toggle(item, true);
        else focusRow(focusables().find(node => item.contains(node) && node !== control));
        syncTreeTabStops(document.activeElement);
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (open) toggle(item, false);
        else focusRow(twistyOf(parentItem(item)));
      }
      return;
    }
    // On a note: ← goes to its account; Enter on the row that is already selected opens the page.
    if (event.key === 'ArrowLeft') { event.preventDefault(); focusRow(twistyOf(parentItem(item))); return; }
    if (event.key === 'Enter' && control.classList.contains('is-selected')) {
      event.preventDefault();
      openOriginal(control);
    }
  });

  document.addEventListener('keydown', event => {
    if (UI.isMeta(event) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      $('#q-panel')?.focus();
      $('#q-panel')?.select();
      return;
    }
    if (event.key === 'Escape') {
      if (!menuEl?.hidden || !railMenuEl?.hidden || $('dialog[open]')) return;
      if (state.multi.size) { event.preventDefault(); clearMulti(); return; }
      if (state.query) { event.preventDefault(); clearSearch(); }
      return;
    }
    if (UI.isTyping(event)) return;
    if (event.key === 'F2') {
      const row = event.target.closest?.('.node');
      if (!row || row.classList.contains('node--note')) return;
      event.preventDefault();
      openRename(targetOf(row));
    }
  });

  /* ---------- clicks: ⌘ / Ctrl / Shift multi-select, plain click selects, double click opens ---------- */

  tree.addEventListener('click', event => {
    if (event.target.closest('.node__twisty') && !(event.metaKey || event.ctrlKey || event.shiftKey)) return;
    const row = event.target.closest('.node');
    if (!row) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey) {
      event.preventDefault();
      toggleMulti(row);
      return;
    }
    if (state.multi.size) clearMulti();
    if (row.classList.contains('node--note')) { selectNote(row); return; }
    // Clicking a branch's name folds it, like clicking its arrow: the whole row is the target.
    const item = rowOf(row);
    if (twistyOf(item)) toggle(item, item.getAttribute('aria-expanded') !== 'true');
    syncTreeTabStops(twistyOf(item));
  });

  tree.addEventListener('dblclick', event => {
    const row = event.target.closest('.node--note');
    if (row) openOriginal(row);
  });

  /* ---------- data states ---------- */

  const mode = new URLSearchParams(window.location.search).get('state');
  if (mode === 'empty' || mode === 'loading') {
    $('.panel__treesec').hidden = true;
    $('.panel__recent').hidden = true;
    $('[data-inbox]').hidden = true;
    if (editor) editor.hidden = true;
    $('.panel__filters').hidden = true;
    const search = $('#q-panel');
    search.disabled = true;
    search.placeholder = mode === 'empty' ? '收进第一篇后就能搜' : '正在读取…';
    $(mode === 'empty' ? '[data-empty]' : '[data-loading]').hidden = false;
    $('[data-rail-sweep]').hidden = mode === 'empty';
    state.inbox = 0;
    setTabs(state.tabs.active);
    return;
  }

  apply();
  paintRowSignatures();
  setTabs(state.tabs.active);
  paintEditor(selectedRow());
})();
