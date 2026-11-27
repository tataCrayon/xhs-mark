/* 弹窗、菜单与反馈参考页（v0.7）。
 *
 * 每个对话框只写一份标记（页面里的 .dlg--inline 预览）。「以弹窗打开」把同一份标记的原始版本
 * 克隆进真正的 <dialog> 里 showModal，所以预览和弹窗走的是同一套接线（wire*），行为不会两样：
 *   - 焦点落在 [data-autofocus]（删除类落在「取消」）
 *   - Esc / 点遮罩 = 取消；关掉后焦点回到打开它的按钮
 *   - 推进按钮的文字跟着输入变，按不了时下面一行说原因
 * 删除阶梯：归档、删笔记直接生效 + 撤销；删账号/方向弹确认；删领域确认 + 打名字。
 */
(() => {
  'use strict';

  const UI = window.UI;
  if (!UI) return;

  const { $, $$ } = UI;

  const undoable = (text, undo) => UI.toast(text, {
    label: '撤销',
    run: () => { undo?.(); UI.toast('已撤销'); }
  });

  /* ---------- 对话框：一份标记，两种呈现 ---------- */

  const pristine = {};
  $$('[data-dlg-kind]').forEach(spec => { pristine[spec.dataset.dlgKind] = spec.innerHTML; });

  const wires = {};

  function prefixIds(root) {
    $$('[id]', root).forEach(node => { node.id = `m-${node.id}`; });
    $$('label[for]', root).forEach(node => { node.htmlFor = `m-${node.htmlFor}`; });
    ['aria-labelledby', 'aria-describedby'].forEach(attr => {
      $$(`[${attr}]`, root).forEach(node => {
        node.setAttribute(attr, node.getAttribute(attr).split(/\s+/).map(id => `m-${id}`).join(' '));
      });
    });
    // radio groups are scoped by name across the document; keep the modal's apart
    $$('input[name]', root).forEach(node => { node.name = `m-${node.name}`; });
  }

  function openModal(kind, data = {}) {
    const spec = $(`[data-dlg-kind="${kind}"]`);
    if (!spec || !wires[kind]) return null;
    const dialog = document.createElement('dialog');
    dialog.className = 'dlg';
    dialog.dataset.modalKind = kind;
    dialog.innerHTML = pristine[kind];
    if (spec.hasAttribute('data-destructive')) dialog.setAttribute('role', 'alertdialog');
    const labelled = spec.getAttribute('aria-labelledby');
    prefixIds(dialog);
    if (labelled) dialog.setAttribute('aria-labelledby', `m-${labelled}`);
    document.body.append(dialog);

    const opener = document.activeElement;
    const ctx = { modal: true, data, close: () => dialog.close() };
    wires[kind](dialog, ctx);

    dialog.addEventListener('close', () => {
      dialog.remove();
      if (opener && document.contains(opener)) opener.focus();
    });
    // 点遮罩 = 取消。.dlg 没有内边距，点到对话框自身就只可能是遮罩。
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    $$('[data-close]', dialog).forEach(button => button.addEventListener('click', () => dialog.close()));

    dialog.showModal();
    const focus = $('[data-autofocus]', dialog);
    focus?.focus();
    if (focus?.tagName === 'INPUT' && focus.type === 'text') focus.select();
    return dialog;
  }

  function wireInline(kind) {
    const spec = $(`[data-dlg-kind="${kind}"]`);
    if (!spec || !wires[kind]) return;
    const ctx = {
      modal: false,
      data: {},
      // 预览不能真的关掉；「关闭」= 复位到初始状态，让人看出点了有用。
      close: () => {
        spec.innerHTML = pristine[kind];
        bindInline(spec, kind, ctx);
      }
    };
    bindInline(spec, kind, ctx);
  }

  function bindInline(spec, kind, ctx) {
    wires[kind](spec, ctx);
    $$('[data-close]', spec).forEach(button => button.addEventListener('click', () => {
      if (!button.hasAttribute('data-confirm')) UI.toast('已取消，什么都没改');
      ctx.close();
    }));
  }

  // Enter 在单行输入框里提交（按钮可用时）。
  function submitOnEnter(input, button) {
    input?.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      if (!button.disabled) button.click();
    });
  }

  function setHelp(help, text, error = false) {
    if (!help) return;
    help.textContent = text;
    help.classList.toggle('field__help--error', error);
  }

  /* ---------- 删除阶梯里的四行 ---------- */

  function setRow(step, gone, text) {
    const row = $(`[data-ladder-row="${step}"]`);
    const button = $(`[data-ladder="${step}"]`);
    if (!row) return;
    row.classList.toggle('is-gone', gone);
    let note = $('.step__gone', row);
    if (gone) {
      if (!note) { note = document.createElement('span'); note.className = 'step__gone'; row.append(note); }
      note.textContent = text;
    } else note?.remove();
    if (button) button.disabled = gone;
  }

  const actions = {
    archiveNote() {
      setRow('archive', true, '已归档');
      undoable('已归档「安静的蓝调色 淡淡的天空蓝」，在「已归档」里能找到', () => setRow('archive', false));
    },
    deleteNote() {
      setRow('delete-note', true, '已删除');
      undoable('已删除「素银叠戴的三个小心机」', () => setRow('delete-note', false));
    },
    deleteAccount(data = {}) {
      if (data.bulk) {
        setBar('accounts', false);
        undoable('已删除 2 个账号和 11 篇笔记', () => setBar('accounts', true));
        return;
      }
      setRow('delete-account', true, '已删除');
      undoable('已删除「花扑HUAPU」和 4 篇笔记', () => setRow('delete-account', false));
    },
    deleteDomain() {
      setRow('delete-domain', true, '已删除');
      undoable('已删除「串珠领域」和 23 篇笔记', () => setRow('delete-domain', false));
    }
  };

  $$('[data-ladder]').forEach(button => button.addEventListener('click', () => {
    const step = button.dataset.ladder;
    if (step === 'archive') actions.archiveNote();
    if (step === 'delete-note') actions.deleteNote();
    // delete-account / delete-domain 走 data-open-dlg
  }));

  /* ---------- 删除确认 ---------- */

  wires['delete-account'] = (root, ctx) => {
    const data = ctx.data || {};
    if (data.bulk) {
      $('[data-slot="title"]', root).textContent = '删除这 2 个账号？';
      $('[data-slot="lose"]', root).textContent = '11 篇笔记、6 条批注';
      $('[data-slot="confirm"]', root).textContent = '删除 2 个账号和 11 篇笔记';
    }
    $('[data-confirm]', root).addEventListener('click', () => {
      ctx.close();
      actions.deleteAccount(data);
    });
    $('[data-backup]', root).addEventListener('click', () => openModal('export'));
  };

  wires['delete-domain'] = (root, ctx) => {
    const input = $('input[data-expect]', root);
    const button = $('[data-confirm]', root);
    const help = $('[data-confirm-help]', root);
    input.addEventListener('input', () => {
      const ok = input.value.trim() === input.dataset.expect;
      button.disabled = !ok;
      button.title = ok ? '' : '先在上面输入领域名';
      setHelp(help, ok ? '名字对上了。删除后 5 秒内还能撤销。' : '名字一字不差，删除按钮才会亮。');
    });
    submitOnEnter(input, button);
    button.addEventListener('click', () => {
      if (button.disabled) return;
      ctx.close();
      actions.deleteDomain();
    });
    $('[data-backup]', root).addEventListener('click', () => openModal('export'));
  };

  /* ---------- 新建领域 / 方向 ---------- */

  wires['new-category'] = (root, ctx) => {
    const name = $('input[type="text"]', root);
    const parent = $('select', root);
    const help = $('[data-new-help]', root);
    const create = $('[data-demo-create]', root);
    const title = $('[data-new-title]', root);
    const parentField = $('[data-parent-field]', root);
    let level = 'direction';

    const paint = () => {
      const noun = level === 'domain' ? '领域' : '方向';
      title.textContent = `新建${noun}`;
      create.textContent = `新建${noun}`;
      parentField.hidden = level === 'domain';
      name.placeholder = level === 'domain' ? '比如：手作材料' : '比如：银饰叠戴';
      setHelp(help, level === 'domain' ? '领域是最外层，下面再建方向。' : '同一个领域下不能重名。');
    };

    $$('[data-level]', root).forEach(button => button.addEventListener('click', () => {
      level = button.dataset.level;
      $$('[data-level]', root).forEach(other => other.setAttribute('aria-pressed', String(other === button)));
      paint();
    }));

    name.addEventListener('input', () => { name.removeAttribute('aria-invalid'); paint(); });
    submitOnEnter(name, create);

    create.addEventListener('click', () => {
      const value = name.value.trim();
      const where = level === 'domain' ? '' : parent.value;
      if (!value) {
        setHelp(help, '先起个名字。', true);
        name.setAttribute('aria-invalid', 'true');
        name.focus();
        return;
      }
      if (level === 'direction' && value === '做手链的' && where === '串珠领域') {
        setHelp(help, '「串珠领域」下面已经有「做手链的」了，换个名字。', true);
        name.setAttribute('aria-invalid', 'true');
        name.focus();
        return;
      }
      const noun = level === 'domain' ? '领域' : '方向';
      const result = $('[data-new-result]');
      if (result) result.textContent = where ? `${where} / ${value}` : value;
      ctx.close();
      undoable(`已新建${noun}「${value}」${where ? `，放在 ${where} 下` : ''}`, () => {
        if (result) result.textContent = '（还没有新建）';
      });
    });
  };

  /* ---------- 重命名 ---------- */

  wires.rename = (root, ctx) => {
    const input = $('[data-rename-input]', root);
    const button = $('[data-rename-confirm]', root);
    const help = $('[data-rename-help]', root);
    const original = input.dataset.original;
    const paint = () => {
      const value = input.value.trim();
      const reason = !value ? '名字不能空着。' : value === original ? '' : '';
      button.disabled = !value || value === original;
      button.title = !value ? '名字不能空着' : value === original ? '名字还没改' : '';
      button.textContent = value && value !== original ? `改名为「${value}」` : '改名';
      setHelp(help, reason || '只改名字，里面的 2 个账号和 7 篇笔记不动。', Boolean(reason));
    };
    input.addEventListener('input', paint);
    submitOnEnter(input, button);
    button.addEventListener('click', () => {
      const value = input.value.trim();
      ctx.close();
      undoable(`已把「${original}」改名为「${value}」`);
    });
  };

  /* ---------- 账号换方向 ---------- */

  wires.move = (root, ctx) => {
    const button = $('[data-move-confirm]', root);
    const help = $('[data-move-help]', root);
    const radios = $$('input[type="radio"]', root);
    const paint = () => {
      const picked = radios.find(radio => radio.checked);
      const current = picked?.hasAttribute('data-current');
      const short = picked ? picked.value.split(' / ')[1] : '';
      button.disabled = !picked || current;
      button.title = button.disabled ? '先选一个新方向' : '';
      button.textContent = button.disabled ? '移到这里' : `移到「${short}」`;
      help.textContent = button.disabled
        ? '她现在就在「做手链的」。选一个新方向，4 篇笔记会一起过去。'
        : `她的 4 篇笔记会一起移到 ${picked.value}。笔记不能单独换方向。`;
    };
    radios.forEach(radio => radio.addEventListener('change', paint));
    paint();
    button.addEventListener('click', () => {
      const picked = radios.find(radio => radio.checked);
      ctx.close();
      undoable(`已把「花扑HUAPU」和 4 篇笔记移到 ${picked.value}`);
    });
  };

  /* ---------- 加标签 ---------- */

  wires.tags = (root, ctx) => {
    const host = $('[data-demo-chips]', root);
    const summary = $('[data-tag-summary]', root);
    const button = $('[data-tags-confirm]', root);
    const add = $('[data-new-tag]', root);
    const paint = () => {
      const picked = $$('.chip[aria-pressed="true"]', host).map(chip => chip.textContent.trim());
      summary.textContent = picked.length ? `已选 ${picked.length} 个：${picked.join('、')}` : '还没选标签。点一个，或者在最后输入新标签。';
      button.disabled = !picked.length;
      button.title = picked.length ? '' : '先选至少一个标签';
      button.textContent = picked.length ? `加 ${picked.length} 个标签` : '加标签';
    };
    host.addEventListener('click', event => {
      const chip = event.target.closest('.chip');
      if (!chip) return;
      chip.setAttribute('aria-pressed', chip.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
      paint();
    });
    add.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      const text = add.value.trim();
      if (!text) return;
      const existing = $$('.chip', host).find(chip => chip.textContent.trim() === text);
      if (existing) existing.setAttribute('aria-pressed', 'true');
      else {
        const chip = document.createElement('button');
        chip.className = 'chip';
        chip.type = 'button';
        chip.setAttribute('aria-pressed', 'true');
        chip.textContent = text;
        add.before(chip);
      }
      add.value = '';
      paint();
    });
    paint();
    button.addEventListener('click', () => {
      const n = $$('.chip[aria-pressed="true"]', host).length;
      ctx.close();
      undoable(`已给 3 篇笔记加上 ${n} 个标签`);
    });
  };

  /* ---------- 导入 ---------- */

  const SAMPLE = {
    app: '红笺',
    version: 1,
    tree: [{ name: '串珠领域', directions: [{ name: '做手链的', accounts: [{ owner: '花扑HUAPU', notes: ['n1'] }] }] }],
    notes: [{ id: 'n1', title: '安静的蓝调色 淡淡的天空蓝', owner: '花扑HUAPU', domain: '串珠领域', direction: '做手链的', tags: ['配色参考'] }]
  };

  function validate(model) {
    if (!model || model.app !== '红笺') return '缺少 app: "红笺" 这一项——这份不是红笺导出的备份。';
    if (!Array.isArray(model.tree)) return '缺少 tree（分类树）。备份可能被改过。';
    if (!Array.isArray(model.notes)) return '缺少 notes（笔记列表）。备份可能被改过。';
    const ids = new Set(model.notes.map(note => note.id));
    const referenced = model.tree.flatMap(domain => (domain.directions || [])
      .flatMap(direction => (direction.accounts || []).flatMap(account => account.notes || [])));
    const missing = referenced.filter(id => !ids.has(id));
    if (missing.length) return `树里有 ${missing.length} 篇笔记在列表里找不到：${missing.slice(0, 3).join('、')}`;
    return '';
  }

  wires.import = (root, ctx) => {
    const paste = $('textarea', root);
    const help = $('[data-demo-import-help]', root);
    const button = $('[data-demo-import]', root);
    const file = $('[data-demo-file]', root);
    let checked = null;

    const reset = () => {
      checked = null;
      button.textContent = '校验并导入';
    };
    paste.addEventListener('input', reset);

    $('[data-demo-sample]', root).addEventListener('click', () => {
      paste.value = JSON.stringify(SAMPLE, null, 2);
      file.textContent = '示例内容';
      reset();
      setHelp(help, '最小可用的示例。点「校验并导入」试试。');
    });
    $('[data-demo-pick]', root).addEventListener('click', () => {
      UI.toast('真实扩展会打开系统的选文件窗口；原型里点「填一份示例」');
    });

    button.addEventListener('click', () => {
      if (checked) {
        ctx.close();
        undoable(`已合并 ${checked.notes} 篇笔记、${checked.domains} 个领域，原有数据没动`);
        return;
      }
      let model;
      try {
        model = JSON.parse(paste.value);
      } catch (error) {
        setHelp(help, paste.value.trim() ? `读不懂这段内容（JSON 格式不对）：${error.message}` : '先选一个文件，或者把备份内容粘进来。', true);
        paste.setAttribute('aria-invalid', 'true');
        return;
      }
      const problem = validate(model);
      if (problem) {
        setHelp(help, problem, true);
        paste.setAttribute('aria-invalid', 'true');
        return;
      }
      paste.removeAttribute('aria-invalid');
      checked = { notes: model.notes.length, domains: model.tree.length };
      setHelp(help, `校验通过：${checked.domains} 个领域、${checked.notes} 篇笔记，会合并进现有数据，重复的保留较新的。`);
      button.textContent = `合并 ${checked.notes} 篇笔记`;
      button.focus();
    });
  };

  /* ---------- 导出 ---------- */

  wires.export = (root, ctx) => {
    const covers = $('[data-export-covers]', root);
    $('[data-export-confirm]', root).addEventListener('click', () => {
      ctx.close();
      UI.toast(`已导出 hongjian-2026-11-26.json${covers.checked ? '（含封面，约 18 MB）' : ''}，在下载文件夹里`);
    });
  };

  /* ---------- 设置：改了就存 ---------- */

  wires.settings = (root, ctx) => {
    const status = $('[data-settings-status]', root);
    let timer = 0;
    root.addEventListener('change', () => {
      status.textContent = '正在存…';
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { status.textContent = '已存 · 只存在本机'; }, 400);
    });
    $('[data-demo-settings-done]', root).addEventListener('click', () => {
      const limit = $('input[type="number"]', root).value;
      const rewrite = $('[data-setting="rewrite"]', root).checked;
      const identify = $('[data-setting="identify"]', root).checked;
      const archive = $('select', root).value.split('（')[0];
      if (!ctx.modal) UI.toast(`当前设置：最多 ${limit} 页 · ${archive} · 改标题${rewrite ? '开' : '关'} · 认账号${identify ? '开' : '关'}`);
    });
  };

  Object.keys(wires).forEach(wireInline);

  $$('[data-open-dlg]').forEach(button => button.addEventListener('click', () => openModal(button.dataset.openDlg)));

  /* ---------- 右键菜单：上下键漫游 ---------- */

  const MENU_ACTIONS = {
    open: () => UI.openOriginal(true),
    'open-profile': () => UI.toast('已切到「花扑HUAPU」的主页标签页'),
    tag: () => openModal('tags'),
    annotate: () => UI.toast('在阅读器里打开了这篇的批注栏'),
    copy: () => UI.toast('已复制链接'),
    archive: () => actions.archiveNote(),
    'archive-all': () => undoable('已归档「花扑HUAPU」的 4 篇笔记'),
    delete: () => actions.deleteNote(),
    move: () => openModal('move'),
    rename: () => openModal('rename'),
    new: () => openModal('new-category'),
    export: () => openModal('export'),
    'delete-account': () => openModal('delete-account'),
    'delete-domain': () => openModal('delete-domain')
  };

  $$('[data-demo-menu]').forEach(menu => {
    const items = $$('[role="menuitem"]', menu);
    items.forEach((item, index) => { item.tabIndex = index === 0 ? 0 : -1; });
    const focusAt = index => {
      const next = items[(index + items.length) % items.length];
      items.forEach(item => { item.tabIndex = item === next ? 0 : -1; });
      next.focus();
    };
    menu.addEventListener('keydown', event => {
      const index = items.indexOf(document.activeElement);
      if (event.key === 'ArrowDown') { event.preventDefault(); focusAt(index + 1); }
      if (event.key === 'ArrowUp') { event.preventDefault(); focusAt(index - 1); }
      if (event.key === 'Home') { event.preventDefault(); focusAt(0); }
      if (event.key === 'End') { event.preventDefault(); focusAt(items.length - 1); }
    });
    menu.addEventListener('click', event => {
      const item = event.target.closest('[data-demo-action]');
      if (!item) return;
      items.forEach(other => { other.tabIndex = other === item ? 0 : -1; });
      MENU_ACTIONS[item.dataset.demoAction]?.();
    });
  });

  /* ---------- 批量条 ---------- */

  const bars = {
    notes: $('[data-demo-bulkbar]'),
    accounts: $('[data-demo-bulkbar-accounts]')
  };
  const bulkStatus = $('[data-demo-bulk-status]');
  const bulkCount = $('[data-demo-bulk-count]');

  function setBar(which, shown) {
    const bar = bars[which];
    if (!bar) return;
    bar.hidden = !shown;
    if (which === 'notes') {
      if (bulkCount) bulkCount.textContent = shown ? '已选 3 篇笔记' : '已选 0 项';
      if (bulkStatus) bulkStatus.hidden = shown;
    }
  }

  $$('[data-demo-bulk]').forEach(button => button.addEventListener('click', () => {
    const action = button.dataset.demoBulk;
    if (action === 'archive') {
      setBar('notes', false);
      undoable('已归档 3 篇笔记，在「已归档」里能找到', () => setBar('notes', true));
    }
    if (action === 'tag') openModal('tags');
    if (action === 'delete') {
      setBar('notes', false);
      undoable('已删除 3 篇笔记', () => setBar('notes', true));
    }
  }));

  $('[data-demo-bulk-clear]')?.addEventListener('click', () => setBar('notes', false));
  $('[data-demo-bulk-restore]')?.addEventListener('click', () => setBar('notes', true));

  $$('[data-demo-bulk-acc]').forEach(button => button.addEventListener('click', () => {
    const action = button.dataset.demoBulkAcc;
    if (action === 'archive') {
      setBar('accounts', false);
      undoable('已归档 2 个账号的 11 篇笔记', () => setBar('accounts', true));
    }
    if (action === 'move') openModal('move');
    if (action === 'tag') openModal('tags');
    if (action === 'delete') openModal('delete-account', { bulk: true });
    if (action === 'clear') {
      setBar('accounts', false);
      UI.toast('已取消选择', { label: '重新选中', run: () => setBar('accounts', true) });
    }
  }));

  Object.entries(bars).forEach(([which, bar]) => bar?.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    setBar(which, false);
  }));

  /* ---------- 提示条样例 ---------- */

  const SAMPLES = {
    saved: () => UI.toast('已收进 串珠领域 / 做手链的', { label: '去看看', run: () => UI.goManager('note-lanjing') }),
    undo: () => undoable('已删除 3 篇笔记'),
    error: () => UI.toast('没读到内容，可能要重新登录小红书', { label: '重试', run: () => UI.toast('已重新读取') }),
    copied: () => UI.toast('已复制链接')
  };

  $$('[data-demo-toast]').forEach(button => button.addEventListener('click', () => SAMPLES[button.dataset.demoToast]?.()));

  /* ---------- 快捷键 ---------- */

  const KEY_COPY = {
    search: '搜索框获得焦点',
    new: '打开「新建方向」',
    capture: '打开当前笔记的「收进红笺」面板',
    panel: '收起侧边栏',
    rename: '重命名选中的领域或方向',
    delete: '删除选中的笔记（可撤销）；选中的是账号或领域时先确认',
    undo: '撤销上一步删除、归档或移动',
    prev: '阅读器里翻到上一篇 / 下一篇',
    esc: '关掉最上面那一层：弹窗 → 菜单 → 选择'
  };

  $$('[data-demo-key]').forEach(button => button.addEventListener('click', () => {
    UI.toast(`${$('.menu__key', button).textContent.trim()} → ${KEY_COPY[button.dataset.demoKey]}`);
  }));
})();
