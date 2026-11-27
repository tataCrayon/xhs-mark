/* Manager prototype: read model, selection, folding, filters, search, multi-select and the
 * roving keyboard. Anything that needs chrome (context menu, dialogs, bulk actions, import and
 * export, ?focus=) lives in manage.js and drives this file through window.RedNote.
 *
 * The tree is the source of truth. Counts are recomputed from the note cards on every change
 * instead of being trusted, because the prototype's badges are hand-written and used to lie.
 *
 * v0.7（2026-11-26）：中栏按选中对象换卡（账号卡 / 分类卡），右栏标题上方是可点的面包屑，
 * 视图分段带计数，空 / 搜索无果 / 首次使用各有一句话和一个出口。
 */
(() => {
  'use strict';

  const tree = document.querySelector('.navigator .tree');
  if (!tree) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const setText = (selector, value) => { const node = $(selector); if (node) node.textContent = value; };
  const lower = text => String(text || '').trim().toLowerCase();
  const pathParts = path => String(path || '').split(' / ');
  const unique = values => new Set(values).size;
  const esc = text => String(text).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));

  // Account copy for the middle card. Renaming an account rekeys this map, so the card keeps its
  // bio instead of falling back to an empty panel. Counts are NOT stored here: they are read back
  // from the cards on every render, so the card can never disagree with the tree.
  const profiles = {
    '花扑Huapu': {
      avatar: 'huapu', meta: '小红书号 lct0826，IP属地 山东',
      bio: '独立设计生产，主打天然石与性价比。\n关注配色、配绳和日常叠戴灵感。',
      note: '配线留 2cm 余量这条要照抄。发货只等一天，价格是同类里最狠的。',
      tags: ['珠宝设计师', '值得长期跟'], last: '昨天', title: '花扑Huapu · 安静的蓝调色', live: true
    },
    '白玉小铺': {
      avatar: 'baiyu', meta: '小红书号 baiyu_daily，IP属地 浙江',
      bio: '白玉、珍珠与日常首饰。\n记录材质选择和耐看的搭配。',
      note: '关注白玉配绳的尺寸说明，适合和素银叠戴的笔记一起看。',
      tags: ['材质参考'], last: '3 天前', title: '白玉小铺，白玉珠串的日常搭配', live: true
    },
    '晶石记事': {
      avatar: 'jing-shi', meta: '小红书号 crystal_notes，IP属地 江苏',
      bio: '晶石原矿观察与选购记录。\n重点看纹理、净度和自然光下的颜色。',
      note: '蓝晶原矿的开箱可留作后续选料参考。',
      tags: [], last: '昨天', title: '晶石记事，蓝晶原矿的纹理与净度', live: true
    },
    '青瓷杂货': {
      avatar: '', meta: '小红书号 qingci_store，IP属地 江西',
      bio: '缠花、编绳和中国风小物。\n做法写得细，材料也给替换方案。',
      note: '缠花手链的收尾方式可以拆成两步复用。',
      tags: ['做法细'], last: '2 周前', title: '青瓷杂货，缠花手链的做法拆解', live: false
    },
    '科技观察': {
      avatar: '', meta: '小红书号 tech_watch，IP属地 北京',
      bio: '科技行业的结构性变化。\n只写公开信息，不做荐股。',
      note: '年度观察里的三条主线，留作长期对照。',
      tags: [], last: '3 天前', title: '科技观察，科技行业的年度观察', live: false
    },
    '消费笔记': {
      avatar: '', meta: '小红书号 consumer_notes，IP属地 上海',
      bio: '传统消费品牌的渠道与货架观察。\n偏重线下样本。',
      note: '渠道变化这段可以和历史笔记对照着看。',
      tags: [], last: '3 天前', title: '消费笔记，传统消费品牌观察', live: false
    }
  };

  // A row added by hand (添加账号) or created by a move has no copy yet: show what we know, and
  // say where the rest will come from, instead of keeping the previous account's bio on screen.
  const blankProfile = name => ({
    avatar: '', meta: '还没打开过它的主页', bio: '', note: '', tags: [], last: '—',
    title: `${name}，小红书主页`, live: false
  });
  const profileOf = name => {
    if (!profiles[name]) profiles[name] = blankProfile(name);
    return profiles[name];
  };

  const state = {
    selected: { type: 'account', name: '花扑Huapu', path: '串珠领域 / 做手链的 / 花扑Huapu' },
    filter: 'account',
    query: '',
    multi: new Set(),
    cursor: 0,
    // 整理模式 turns a plain click into a multi-select. Without it every node costs a ⌘-click,
    // which is fine for two rows and miserable for a whole 领域.
    organize: false
  };

  // Last-known expansion, so a search can open branches and then put the tree back.
  let expansion = null;

  const emit = (name, detail = {}) => document.dispatchEvent(new CustomEvent(name, { detail }));

  /* ---------- addressing ---------- */

  const rows = () => $$('[data-select]', tree);
  const rowItem = button => button?.closest('[role="treeitem"]') || null;
  const rowPath = button => button.dataset.path || button.dataset.name;
  const rowTitle = row => ($('.node__name', row)?.textContent || '').trim();
  const rowByPath = path => rows().find(row => rowPath(row) === path) || null;

  const cards = () => $$('[data-note-owner]');
  const cardTitle = card => ($('.notecard__title', card)?.textContent || '').trim();
  const cardById = id => cards().find(card => card.dataset.noteId === id);
  const rowById = id => $$('.node--note[data-note-id]', tree).find(row => row.dataset.noteId === id);
  const noteTitles = () => $$('.node--note[data-note-id]', tree).map(row => row.dataset.noteId);
  const tagsOf = card => (card?.dataset.tags || '').split(',').map(tag => tag.trim()).filter(Boolean);

  // Rebuild each row's path from its ancestors instead of patching path strings in a dozen
  // places: one move or rename then cannot leave a stale "串珠领域 / 旧名字" behind.
  function pathFromDom(button) {
    const names = [];
    let item = rowItem(button);
    while (item) {
      const own = $(':scope > .node [data-select]', item);
      if (own) names.unshift(own.dataset.name);
      item = item.parentElement?.closest('[role="treeitem"]') || null;
    }
    return names.join(' / ');
  }

  /* ---------- what the grid shows ---------- */

  function inScope(card) {
    const selected = state.selected;
    if (selected.type === 'none') return true;
    if (selected.type === 'domain') return card.dataset.noteDomain === selected.name;
    const [domain, direction] = pathParts(selected.path);
    if (selected.type === 'direction') {
      return card.dataset.noteDomain === domain && card.dataset.noteDirection === selected.name;
    }
    return card.dataset.noteOwner === selected.name && card.dataset.noteDirection === direction;
  }

  function matchesFilter(card, filter) {
    if (filter === 'annotated') return card.dataset.hasNote === 'true' && card.dataset.archived !== 'true';
    if (filter === 'all') return true;
    return card.dataset.archived !== 'true' && inScope(card);
  }

  function hitsQuery(card) {
    const haystack = [cardTitle(card), card.dataset.noteOwner, tagsOf(card).join(' ')].join(' ').toLowerCase();
    return haystack.includes(lower(state.query));
  }

  function visible(card) {
    if (state.query) return hitsQuery(card);
    return matchesFilter(card, state.filter);
  }

  const shownCards = () => cards().filter(visible);

  /* ---------- copy ---------- */

  const scopeWord = () => ({ account: '这个账号', direction: '这个方向', domain: '这个领域', none: '全部' }[state.selected.type] || '这个分类');

  function notesTitle() {
    if (state.query) return `搜索「${state.query.trim()}」`;
    if (state.filter === 'all') return '全部收藏';
    if (state.filter === 'annotated') return '我标注过的笔记';
    if (state.selected.type === 'none') return '全部收藏';
    // A direction already ends in 的 ("做手链的"), so appending another 的 reads as a stutter.
    if (/的$/.test(state.selected.name)) return `${state.selected.name}笔记`;
    return `${state.selected.name}的笔记`;
  }

  function hint(count) {
    if (state.query) return `命中 ${count} 篇，按 Esc 清空`;
    if (state.filter === 'all') {
      const archived = cards().filter(card => card.dataset.archived === 'true').length;
      return archived ? `${count} 篇，含已归档 ${archived} 篇` : `${count} 篇`;
    }
    return `${count} 篇`;
  }

  // Every empty state says what happened in one line and offers at most one way out.
  function emptyCopy() {
    if (state.query) {
      return {
        title: `没有找到「${state.query.trim()}」`,
        text: '搜索看账号名、笔记标题和标签。换个词，或者清空搜索回到刚才的位置。',
        action: { label: '清空搜索', run: 'clear-search', primary: false }
      };
    }
    if (!cards().length) {
      return {
        title: '还没有收进任何笔记',
        text: '在小红书笔记页点「收藏到红笺」，或者把现在开着的页面归纳进收纳箱，再逐条收进来。',
        action: { label: '归纳打开中的页面', run: 'sweep', primary: true }
      };
    }
    if (state.filter === 'annotated') {
      return { title: '还没有写过批注的笔记', text: '在阅读器里给笔记写一句批注，它就会出现在这里。', action: null };
    }
    return {
      title: `${scopeWord()}下还没有笔记`,
      text: '从开着的小红书页面收一条进来，或者在账号卡上用「换方向」把别处的账号挪过来。',
      action: null
    };
  }

  /* ---------- render ---------- */

  function syncFilterButtons() {
    const counts = {
      account: cards().filter(card => matchesFilter(card, 'account')).length,
      annotated: cards().filter(card => matchesFilter(card, 'annotated')).length,
      all: cards().length
    };
    $$('.workbench__notes .seg__btn').forEach((button, index) => {
      const key = ['account', 'annotated', 'all'][index];
      const current = !state.query && state.filter === key;
      if (current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
      if (index === 0) {
        const label = $('[data-seg-label]', button);
        if (label) label.textContent = scopeWord();
      }
      const count = $('[data-seg-count]', button);
      if (count) count.textContent = String(counts[key]);
    });
  }

  // The crumb above the title is a way back up, not decoration: every ancestor is a button that
  // selects it; the last part is where you are and is not clickable.
  function renderCrumb() {
    const host = $('[data-selection-path]');
    if (!host) return;
    if (state.query) { host.innerHTML = '<span class="notes__crumb-here">搜索结果</span>'; return; }
    if (state.selected.type === 'none') { host.innerHTML = '<span class="notes__crumb-here">全部</span>'; return; }
    const parts = pathParts(state.selected.path);
    host.innerHTML = parts.map((part, index) => {
      const path = parts.slice(0, index + 1).join(' / ');
      const last = index === parts.length - 1;
      const sep = index ? '<span class="notes__crumb-sep" aria-hidden="true">/</span>' : '';
      return last
        ? `${sep}<span class="notes__crumb-here" aria-current="location">${esc(part)}</span>`
        : `${sep}<button class="notes__crumb-link" type="button" data-crumb="${esc(path)}">${esc(part)}</button>`;
    }).join('');
  }

  function accountFacts(name, direction) {
    const own = cards().filter(card => card.dataset.noteOwner === name && card.dataset.archived !== 'true');
    return {
      total: own.length,
      here: own.filter(card => card.dataset.noteDirection === direction).length,
      annotated: own.filter(card => card.dataset.hasNote === 'true').length
    };
  }

  function renderProfile() {
    const panel = $('[data-account-panel]');
    const isAccount = state.selected.type === 'account' && !state.query;
    if (panel) panel.hidden = !isAccount;
    if (!isAccount) return;

    const name = state.selected.name;
    const profile = profileOf(name);
    const [domain, direction] = pathParts(state.selected.path);
    const facts = accountFacts(name, direction);

    setText('[data-account-name]', name);
    setText('[data-account-path]', `${domain} / ${direction}`);
    setText('[data-account-meta]', profile.meta);
    setText('[data-account-bio]', profile.bio);
    $('[data-account-bio]').hidden = !profile.bio;
    setText('[data-tab-title]', profile.title);
    const noteField = $('[data-account-note]');
    if (noteField && document.activeElement !== noteField) noteField.value = profile.note;

    const home = $('[data-account-home]');
    if (home) home.href = `./reader.html?account=${encodeURIComponent(name)}`;
    const archive = $('[data-account-archive]');
    if (archive) {
      archive.textContent = `归档 ${facts.here} 篇`;
      archive.disabled = facts.here === 0;
      archive.title = facts.here ? `把「${direction}」下这个号的 ${facts.here} 篇收起来，在「全部收藏」里还能看到` : '这里没有可归档的笔记';
    }

    // One account can hang under two directions (花扑Huapu: 做手链的 and ins 风). Say so, and
    // make the other place one click away, instead of letting the counts look wrong.
    const also = $('[data-account-also]');
    if (also) {
      const others = rows().filter(row => row.dataset.select === 'account' && row.dataset.name === name && rowPath(row) !== state.selected.path);
      also.hidden = !others.length;
      also.innerHTML = others.map(row => {
        const [, otherDirection] = pathParts(rowPath(row));
        return `<button class="btn btn--text btn--sm acct__also-link" type="button" data-goto-path="${esc(rowPath(row))}">也在「${esc(otherDirection)}」下，${esc(row.dataset.count)} 篇</button>`;
      }).join('');
    }

    const tagHost = $('[data-account-tags]');
    if (tagHost) {
      $$('.acct__chip', tagHost).forEach(chip => chip.remove());
      const input = $('[data-account-tag-input]', tagHost);
      profile.tags.forEach(tag => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip acct__chip';
        chip.dataset.accountTag = tag;
        chip.setAttribute('aria-label', `去掉标签 ${tag}`);
        chip.innerHTML = `${esc(tag)}<span aria-hidden="true">×</span>`;
        tagHost.insertBefore(chip, $('label', tagHost) || input);
      });
    }

    const avatar = $('[data-account-avatar]');
    const avatarText = $('[data-account-avatar-text]');
    if (avatar && avatarText) {
      const hasPhoto = Boolean(profile.avatar);
      avatar.hidden = !hasPhoto;
      avatarText.hidden = hasPhoto;
      if (hasPhoto) {
        avatar.src = `./assets/img/avatar-${profile.avatar}.jpg`;
        avatar.alt = `${name} 的头像`;
      }
      avatarText.textContent = name.slice(0, 1);
    }
    const stats = $$('[data-account-stats] b');
    if (stats[0]) stats[0].textContent = `${facts.total} 篇`;
    if (stats[1]) stats[1].textContent = `${facts.annotated} 条`;
    if (stats[2]) stats[2].textContent = profile.last;
  }

  // Selecting a 领域 or 方向 swaps the account card for an overview with the same skeleton, so
  // the middle column never disappears and the grid never jumps sideways.
  function renderScope() {
    const panel = $('[data-scope-panel]');
    if (!panel) return;
    const type = state.selected.type;
    const isScope = (type === 'domain' || type === 'direction') && !state.query;
    panel.hidden = !isScope;
    if (!isScope) return;

    const button = rowByPath(state.selected.path);
    const item = rowItem(button);
    const childType = type === 'domain' ? 'direction' : 'account';
    const children = item ? $$(`:scope > [role="group"] > li > .node [data-select="${childType}"]`, item) : [];
    const notes = Number(button?.dataset.count || 0);
    const accountNames = item ? unique($$('[data-select="account"]', item).map(row => row.dataset.name)) : 0;
    const directionCount = type === 'domain' ? children.length : 0;

    setText('[data-scope-name]', state.selected.name);
    setText('[data-scope-meta]', type === 'domain'
      ? `这个领域下有 ${directionCount} 个方向、${accountNames} 个账号、${notes} 篇笔记`
      : `「${pathParts(state.selected.path)[0]}」下的方向，${accountNames} 个账号、${notes} 篇笔记`);
    setText('[data-scope-list-title]', type === 'domain' ? '下面的方向' : '下面的账号');
    const newButton = $('[data-scope-new]');
    if (newButton) newButton.hidden = type !== 'domain';

    const list = $('[data-scope-list]');
    if (list) {
      list.innerHTML = children.length ? children.map(child => {
        const avatar = $('.node__avatar', child);
        const mark = avatar?.tagName === 'IMG'
          ? `<img class="scope__avatar" src="${esc(avatar.getAttribute('src'))}" alt="" width="24" height="24">`
          : childType === 'account' ? `<span class="scope__avatar scope__avatar--text" aria-hidden="true">${esc(child.dataset.name.slice(0, 1))}</span>` : '';
        return `<li><button class="scope__row" type="button" data-goto-path="${esc(rowPath(child))}">${mark}<span class="scope__name">${esc(child.dataset.name)}</span><span class="scope__count">${esc(child.dataset.count)} 篇</span></button></li>`;
      }).join('') : `<li class="scope__empty">${type === 'domain' ? '还没有方向。点右上角「新建方向」。' : '还没有账号。用「添加账号」，或者把别处的账号换过来。'}</li>`;
    }

    const archive = $('[data-scope-archive]');
    if (archive) { archive.textContent = `归档 ${notes} 篇`; archive.disabled = notes === 0; }
    const del = $('[data-scope-delete]');
    if (del) del.textContent = type === 'domain' ? '删除领域…' : '删除方向…';
  }

  // One tab stop for the whole grid; arrow keys move it. Twelve cards that each take a tab
  // stop make the keyboard path unusable.
  function syncCards(shown) {
    cards().forEach(card => { card.tabIndex = -1; });
    const current = shown[state.cursor] || shown[0];
    if (current) current.tabIndex = 0;
  }

  // The painted row is the truth for "what is selected": a rename or a move rewrites paths, and
  // reading them back here keeps state.selected from pointing at a row that no longer exists.
  function syncSelection() {
    const painted = rows().find(row => row.getAttribute('aria-current') === 'true');
    if (painted) {
      state.selected = { type: painted.dataset.select, name: painted.dataset.name, path: rowPath(painted) };
      return;
    }
    if (state.selected.type === 'none') return;
    // The selected branch was deleted: fall back to the nearest ancestor that still exists.
    const parts = pathParts(state.selected.path);
    for (let size = parts.length - 1; size > 0; size -= 1) {
      const parent = rowByPath(parts.slice(0, size).join(' / '));
      if (parent) { paintSelected(parent); state.selected = { type: parent.dataset.select, name: parent.dataset.name, path: rowPath(parent) }; return; }
    }
    const first = rows()[0];
    if (first) { paintSelected(first); state.selected = { type: first.dataset.select, name: first.dataset.name, path: rowPath(first) }; return; }
    state.selected = { type: 'none', name: '', path: '' };
  }

  function render() {
    syncSelection();
    const list = cards();
    const shown = list.filter(visible);
    list.forEach(card => { card.hidden = !shown.includes(card); });
    if (state.cursor >= shown.length) state.cursor = 0;

    renderCrumb();
    setText('[data-notes-title]', notesTitle());
    setText('[data-notes-hint]', hint(shown.length));

    const empty = $('[data-notes-empty]');
    if (empty) {
      empty.hidden = shown.length !== 0;
      const copy = emptyCopy();
      setText('[data-notes-empty-title]', copy.title);
      setText('[data-notes-empty-text]', copy.text);
      const action = $('[data-notes-empty-action]');
      if (action) {
        action.hidden = !copy.action;
        if (copy.action) {
          action.textContent = copy.action.label;
          action.dataset.run = copy.action.run;
          action.className = copy.action.primary ? 'btn' : 'btn btn--quiet btn--sm';
        }
      }
    }
    const foot = $('[data-notes-foot]');
    if (foot) {
      foot.hidden = shown.length === 0;
      foot.textContent = `以上是这里的全部 ${shown.length} 篇，和树上的计数一致。`;
    }

    $('.workbench')?.classList.toggle('workbench--wide', Boolean(state.query) || state.selected.type === 'none');
    renderProfile();
    renderScope();
    syncFilterButtons();
    syncCards(shown);

    // A note can live under a branch the user collapsed; without this the grid shows notes
    // whose row is nowhere to be seen. Row visibility follows the cards, never the reverse.
    syncRows();
    const treeEmpty = $('[data-tree-empty]');
    if (treeEmpty) {
      const anyRow = $$(':scope > li', tree).some(item => !item.hidden);
      treeEmpty.hidden = anyRow;
      treeEmpty.textContent = state.query ? '树里没有匹配的分类或账号。' : '树还是空的。先「添加账号」，或者去收纳箱收几条进来。';
    }
    emit('rednote:render', { count: shown.length });
  }

  function syncRows() {
    cards().forEach(card => {
      const row = rowById(card.dataset.noteId);
      const item = row?.closest('[role="treeitem"]');
      if (!item) return;
      // Outside a search the tree shows every note it holds; the grid filter is a view, not a
      // reason to hide rows. During a search both narrow together.
      item.hidden = state.query ? card.hidden : false;
    });
  }

  /* ---------- folding ---------- */

  function toggleItem(button, forceExpanded) {
    const item = rowItem(button);
    const group = item?.querySelector(':scope > [role="group"]');
    if (!group) return;
    const expanded = forceExpanded ?? button.getAttribute('aria-expanded') !== 'true';
    const label = (button.getAttribute('aria-label') || '').replace(/^(折叠|展开)\s*/, '');
    button.setAttribute('aria-expanded', String(expanded));
    button.setAttribute('aria-label', `${expanded ? '折叠' : '展开'} ${label}`);
    item.setAttribute('aria-expanded', String(expanded));
    group.hidden = !expanded;
    item.querySelector(':scope > .node')?.classList.toggle('is-collapsed', !expanded);
  }

  // Open every ancestor of a row so it can be seen; used by ?focus=, search jumps and moves.
  function revealRow(node) {
    for (let parent = node?.closest('[role="treeitem"]')?.parentElement?.closest('[role="treeitem"]'); parent; parent = parent.parentElement?.closest('[role="treeitem"]')) {
      const twisty = $(':scope > .node > .node__twisty', parent);
      if (twisty) toggleItem(twisty, true);
    }
  }

  /* ---------- selection ---------- */

  function paintSelected(button) {
    rows().forEach(node => node.removeAttribute('aria-current'));
    $$('.node.is-selected', tree).forEach(node => node.classList.remove('is-selected'));
    button.setAttribute('aria-current', 'true');
    button.closest('.node')?.classList.add('is-selected');
  }

  function selectSingle(button) {
    paintSelected(button);
    state.selected = { type: button.dataset.select, name: button.dataset.name, path: rowPath(button) };
    state.filter = 'account';
    state.cursor = 0;
    render();
    emit('rednote:selection', state.selected);
  }

  function selectByPath(path) {
    const button = rowByPath(path);
    if (button) { selectSingle(button); return true; }
    return false;
  }

  function toggleMulti(button, range) {
    const target = rowPath(button);
    if (range && state.multi.size) {
      const paths = visibleRowPaths();
      const from = paths.indexOf([...state.multi].pop());
      const to = paths.indexOf(target);
      paths.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(path => state.multi.add(path));
    } else if (state.multi.has(target)) {
      state.multi.delete(target);
    } else {
      state.multi.add(target);
    }
    paintMulti();
    emit('rednote:multi', [...state.multi]);
  }

  // Shift-click is a gesture about what you can see: it must not sweep in rows inside a branch
  // the user has collapsed, or a two-row drag turns into a twenty-row selection.
  function visibleRowPaths() {
    return rows().filter(button => {
      const item = rowItem(button);
      return item && !item.closest('[hidden]');
    }).map(rowPath);
  }

  function paintMulti() {
    const active = state.multi.size > 0;
    tree.setAttribute('aria-multiselectable', String(active));
    tree.classList.toggle('tree--organizing', state.organize);
    rows().forEach(button => {
      const on = state.multi.has(rowPath(button));
      button.closest('.node')?.classList.toggle('is-multi', on);
      const item = rowItem(button);
      if (!item) return;
      if (on) item.setAttribute('aria-selected', 'true');
      else item.removeAttribute('aria-selected');
    });
  }

  function setOrganize(on) {
    state.organize = Boolean(on);
    if (!state.organize) clearMulti();
    paintMulti();
    emit('rednote:organize', state.organize);
  }

  function syncOrganize() {
    const button = $('[data-organize]');
    if (!button) return;
    button.setAttribute('aria-pressed', String(state.organize));
    button.textContent = state.organize ? '完成整理' : '整理树';
    paintMulti();
  }

  function clearMulti() {
    if (!state.multi.size) return;
    state.multi.clear();
    paintMulti();
    emit('rednote:multi', []);
  }

  /* ---------- search ---------- */

  function focusSearch() {
    const input = $('#q-page');
    if (!input) return;
    input.focus();
    input.select();
  }

  function saveExpansion() {
    expansion = new Map();
    $$('[role="treeitem"]', tree).forEach(item => {
      if (item.hasAttribute('aria-expanded')) expansion.set(item, item.getAttribute('aria-expanded'));
    });
  }

  function restoreExpansion() {
    if (!expansion) return;
    expansion.forEach((value, item) => {
      const twisty = $(':scope > .node > .node__twisty', item);
      if (twisty) toggleItem(twisty, value === 'true');
    });
  }

  function expandItem(item) {
    const twisty = $(':scope > .node > .node__twisty', item);
    if (twisty && item.getAttribute('aria-expanded') !== 'true') toggleItem(twisty, true);
  }

  function filterTree(query) {
    const walk = list => {
      let any = false;
      $$(':scope > li', list).forEach(item => {
        const row = $(':scope > .node', item);
        const group = $(':scope > [role="group"]', item);
        const self = row ? row.textContent.toLowerCase().includes(query) : false;
        const child = group ? walk(group) : false;
        const shown = self || child;
        item.hidden = !shown;
        if (shown && group) expandItem(item);
        any = any || shown;
      });
      return any;
    };
    walk(tree);
  }

  function applySearch() {
    const query = lower(state.query);
    if (!query) {
      if (!expansion) return;
      $$('[role="treeitem"]', tree).forEach(item => { item.hidden = false; });
      restoreExpansion();
      expansion = null;
      return;
    }
    if (!expansion) saveExpansion();
    restoreExpansion();
    filterTree(query);
  }

  function setQuery(value) {
    state.query = value;
    const input = $('#q-page');
    if (input && input.value !== value) input.value = value;
    applySearch();
    render();
  }

  /* ---------- counts: a row may never advertise a number it cannot show ---------- */

  function noteFacts() {
    return cards()
      .filter(card => card.dataset.archived !== 'true')
      .map(card => ({
        id: card.dataset.noteId,
        owner: card.dataset.noteOwner,
        domain: card.dataset.noteDomain,
        direction: card.dataset.noteDirection
      }));
  }

  function writeRow(button, count, extras) {
    const type = button.dataset.select;
    const name = button.dataset.name;
    button.dataset.count = String(count);
    button.setAttribute('aria-label', type === 'account'
      ? `查看 ${name} 在 ${extras.direction} 下的 ${count} 篇笔记`
      : `查看 ${name} 的 ${count} 篇笔记`);
    const badge = $('.node__badge', button);
    if (badge) badge.textContent = `${count} 篇`;
  }

  function recount() {
    const facts = noteFacts();

    rows().forEach(button => {
      const type = button.dataset.select;
      const name = button.dataset.name;
      const [domain, direction] = pathParts(rowPath(button));
      const own = type === 'domain' ? facts.filter(fact => fact.domain === name)
        : type === 'direction' ? facts.filter(fact => fact.domain === domain && fact.direction === direction)
        : facts.filter(fact => fact.owner === name && fact.direction === direction);
      writeRow(button, own.length, { direction });
    });

    const summary = $('.navigator__summary');
    if (summary) {
      const strong = summary.querySelector('strong');
      const parts = summary.querySelectorAll('span');
      if (strong) strong.textContent = `${facts.length} 篇笔记`;
      if (parts[0]) parts[0].textContent = `，${unique(rows().filter(row => row.dataset.select === 'account').map(row => row.dataset.name))} 个账号`;
      if (parts[1]) parts[1].textContent = `，${rows().filter(row => row.dataset.select === 'direction').length} 个方向`;
    }
    return facts.length;
  }

  /* ---------- rename ---------- */

  function copyProfile(oldName, newName) {
    if (!profiles[oldName]) return;
    profiles[newName] = { ...profiles[oldName], title: profiles[oldName].title.replace(oldName, newName) };
    delete profiles[oldName];
  }

  function renameNode(button, rawName) {
    const name = rawName.trim();
    const oldName = button.dataset.name;
    if (!name || name === oldName) return false;
    const type = button.dataset.select;
    const [domain, direction] = pathParts(rowPath(button));

    if (type === 'account') {
      cards().forEach(card => {
        if (card.dataset.noteOwner === oldName && card.dataset.noteDirection === direction) card.dataset.noteOwner = name;
      });
      copyProfile(oldName, name);
    } else if (type === 'domain') {
      cards().forEach(card => { if (card.dataset.noteDomain === oldName) card.dataset.noteDomain = name; });
    } else {
      cards().forEach(card => {
        if (card.dataset.noteDomain === domain && card.dataset.noteDirection === oldName) card.dataset.noteDirection = name;
      });
    }

    button.dataset.name = name;
    const nameNode = $('.node__name', button);
    if (nameNode) nameNode.textContent = name;
    const item = rowItem(button);
    if (item?.dataset.node === oldName) item.dataset.node = name;

    tree.querySelectorAll('[data-select]').forEach(node => { node.dataset.path = pathFromDom(node); });
    paintMulti();
    recount();
    render();
    emit('rednote:rename', { type, oldName, name });
    return true;
  }

  /* ---------- archive / delete, both undoable ---------- */

  function archiveCards(ids, archived) {
    const touched = [];
    ids.forEach(id => {
      const card = cardById(id);
      if (!card) return;
      card.dataset.archived = String(archived);
      rowById(id)?.classList.toggle('is-archived', archived);
      touched.push(card);
    });
    recount();
    render();
    return touched;
  }

  function deleteCards(ids) {
    const records = [];
    ids.forEach(id => {
      const card = cardById(id);
      if (!card) return;
      const row = rowById(id);
      const item = row?.closest('[role="treeitem"]');
      records.push({
        id,
        card,
        cardParent: card.parentElement,
        cardNext: card.nextElementSibling,
        item,
        itemParent: item?.parentElement || null,
        itemNext: item?.nextElementSibling || null
      });
      item?.remove();
      card.remove();
    });
    recount();
    render();
    emit('rednote:delete', { count: records.length });
    return records;
  }

  function restoreDeleted(records) {
    records.forEach(record => {
      record.cardParent?.insertBefore(record.card, record.cardNext || null);
      record.itemParent?.insertBefore(record.item, record.itemNext || null);
    });
    recount();
    render();
  }

  /* ---------- keyboard ---------- */

  function step(delta, event) {
    const shown = shownCards();
    if (!shown.length) return;
    event.preventDefault();
    state.cursor = (state.cursor + delta + shown.length) % shown.length;
    const card = shown[state.cursor];
    syncCards(shown);
    card.focus();
    card.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  document.addEventListener('keydown', event => {
    const meta = event.metaKey || event.ctrlKey;
    if (meta && lower(event.key) === 'k' && !event.altKey) {
      event.preventDefault();
      focusSearch();
      return;
    }
    if (document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') {
      if (state.query) { event.preventDefault(); setQuery(''); return; }
      // 整理模式 is the outer context: leaving it drops the selection with it, so one Escape is
      // enough.
      if (state.organize) {
        event.preventDefault();
        $('[data-organize]')?.click();
        return;
      }
      if (state.multi.size) { clearMulti(); return; }
    }
    if (!event.target.closest('.workbench__notes')) return;
    if (event.key === 'ArrowRight') step(1, event);
    if (event.key === 'ArrowLeft') step(-1, event);
  });

  // The roving focus here is the WAI-ARIA tree pattern: ↑↓ move between visible rows, →/← fold,
  // Enter selects.
  const treeRows = () => $$('.node__main, .node--note', tree).filter(node => node.closest('[role="treeitem"]') && !node.closest('[hidden]'));

  // One tab stop for the whole tree: Tab lands on the row you last touched, not on 27 buttons.
  function syncTreeTabStops(active) {
    const list = treeRows();
    $$('.node__main, .node--note, .node__twisty', tree).forEach(row => { row.tabIndex = -1; });
    const target = active && !active.closest('[hidden]') ? active : list[0];
    if (target) target.tabIndex = 0;
  }

  function focusRow(node) {
    syncTreeTabStops(node);
    node.focus();
  }

  tree.addEventListener('focusin', event => {
    const row = event.target.closest('.node__main, .node--note');
    if (row) syncTreeTabStops(row);
  });

  tree.addEventListener('keydown', event => {
    const row = event.target.closest('.node__main, .node--note');
    if (!row) return;
    const list = treeRows();
    const index = list.indexOf(row);
    const item = rowItem(row);
    const twisty = item ? $(':scope > .node > .node__twisty:not(.node__twisty--leaf)', item) : null;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = list[Math.min(list.length - 1, Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1)))];
      focusRow(next);
      return;
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      focusRow(list[event.key === 'Home' ? 0 : list.length - 1]);
      return;
    }
    if (event.key === 'ArrowRight' && twisty) {
      event.preventDefault();
      toggleItem(twisty, true);
      return;
    }
    if (event.key === 'ArrowLeft') {
      if (twisty && twisty.getAttribute('aria-expanded') === 'true') { event.preventDefault(); toggleItem(twisty, false); return; }
      const parent = item?.parentElement?.closest('[role="treeitem"]')?.querySelector(':scope > .node [data-select]');
      if (parent) { event.preventDefault(); focusRow(parent); }
      return;
    }
    if (event.key === 'Enter' && row.matches('[data-select]')) {
      event.preventDefault();
      if (state.organize) toggleMulti(row, false);
      else selectSingle(row);
    }
  });

  /* ---------- wiring ---------- */

  tree.addEventListener('click', event => {
    const twisty = event.target.closest('.node__twisty');
    if (twisty && !twisty.classList.contains('node__twisty--leaf')) {
      toggleItem(twisty);
      return;
    }
    const select = event.target.closest('[data-select]');
    if (select) {
      const item = rowItem(select);
      const group = item?.querySelector(':scope > [role="group"]');
      // A name is also a door: selecting a branch opens it once, so the click never lands on a hidden subtree.
      if (group?.hidden) toggleItem($(':scope > .node > .node__twisty', item), true);
      if (state.organize) {
        event.preventDefault();
        toggleMulti(select, event.shiftKey);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.shiftKey) {
        event.preventDefault();
        toggleMulti(select, event.shiftKey);
        return;
      }
      clearMulti();
      selectSingle(select);
    }
  });

  // Crumbs, the scope card's rows and the account card's "也在…" link all move the selection.
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-crumb], [data-goto-path]');
    if (!target) return;
    const path = target.dataset.crumb || target.dataset.gotoPath;
    const button = rowByPath(path);
    if (!button) return;
    revealRow(button);
    if (state.query) setQuery('');
    selectSingle(button);
    button.scrollIntoView({ block: 'nearest' });
  });

  $('[data-collapse-all]')?.addEventListener('click', event => {
    const collapse = event.currentTarget.textContent.trim() === '全部收起';
    $$('.node__twisty:not(.node__twisty--leaf)', tree).forEach(button => toggleItem(button, !collapse));
    event.currentTarget.textContent = collapse ? '全部展开' : '全部收起';
  });

  // 整理树 is a mode, not a command: it stays on until it is turned off, and the bar tells the
  // user how to leave it. Turning it off drops the selection instead of hiding it.
  $('[data-organize]')?.addEventListener('click', event => {
    event.currentTarget.setAttribute('aria-pressed', String(!state.organize));
    setOrganize(!state.organize);
    syncOrganize();
  });

  $$('.workbench__notes .seg__btn').forEach((button, index) => {
    button.addEventListener('click', () => {
      if (state.query) setQuery('');
      state.filter = ['account', 'annotated', 'all'][index];
      state.cursor = 0;
      render();
    });
  });

  $('#q-page')?.addEventListener('input', event => setQuery(event.currentTarget.value));

  /* ---------- public surface for manage.js ---------- */

  recount();
  render();
  paintMulti();
  syncOrganize();
  syncTreeTabStops(null);

  window.RedNote = {
    state,
    tree,
    profiles,
    profileOf,
    rows,
    rowItem,
    rowPath,
    rowTitle,
    rowByPath,
    pathFromDom,
    cards,
    cardTitle,
    cardById,
    rowById,
    noteTitles,
    tagsOf,
    render,
    recount,
    setQuery,
    focusSearch,
    clearMulti,
    renameNode,
    archiveCards,
    deleteCards,
    restoreDeleted,
    selectByPath,
    selectSingle,
    paintSelected,
    revealRow,
    toggleItem,
    setOrganize,
    syncTreeTabStops,
    visibleRowPaths
  };
})();
