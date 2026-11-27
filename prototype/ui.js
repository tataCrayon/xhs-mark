/* Shared chrome for the prototype screens that are not the manager: toasts, dialogs, one
 * floating menu and the small keyboard helpers around them.
 *
 * The manager keeps its own copy of these (manage.js) because it owns undo snapshots and the
 * bulk bar; everything else shares this file. One rule holds for every screen: a control that
 * exists must do something visible, so these helpers are the minimum needed to make that true
 * without re-inventing a toast stack four times.
 */
(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  /* ---------- toasts ---------- */

  function ensureToasts() {
    let host = $('[data-toasts]');
    if (host) return host;
    host = document.createElement('div');
    host.className = 'toasts';
    host.dataset.toasts = '';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.append(host);
    return host;
  }

  function toast(text, action) {
    const host = ensureToasts();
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
      button.addEventListener('click', () => { node.remove(); action.run(); });
      node.append(button);
    }
    host.append(node);
    window.setTimeout(() => node.remove(), action ? 7000 : 4000);
    while (host.children.length > 3) host.firstElementChild.remove();
    return node;
  }

  /* ---------- dialogs ---------- */

  function openDialog(dialog, focusSelector) {
    if (!dialog) return;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute('open', '');
    const target = focusSelector ? $(focusSelector, dialog) : $('input, select, textarea, [data-confirm]', dialog);
    target?.focus();
    if (target?.select && target.tagName === 'INPUT') target.select();
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    if (dialog.close) dialog.close();
    else dialog.removeAttribute('open');
  }

  function initDialogs(root = document) {
    $$('dialog', root).forEach(dialog => {
      $('[data-close]', dialog)?.addEventListener('click', () => closeDialog(dialog));
      dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(dialog); });
    });
  }

  /* ---------- one floating menu, positioned and driven by the keyboard ---------- */

  function createMenu(menuEl) {
    const controller = { onPick: () => {}, anchor: null };

    function open(x, y, anchor) {
      if (!menuEl) return;
      controller.anchor = anchor || null;
      menuEl.hidden = false;
      // Measure after showing: a hidden element reports a zero box.
      const box = menuEl.getBoundingClientRect();
      menuEl.style.left = `${Math.max(8, Math.min(x, window.innerWidth - box.width - 12))}px`;
      menuEl.style.top = `${Math.max(8, Math.min(y, window.innerHeight - box.height - 12))}px`;
      $('[data-action]:not(:disabled)', menuEl)?.focus();
    }

    function close(restoreFocus = true) {
      if (!menuEl || menuEl.hidden) return;
      menuEl.hidden = true;
      if (restoreFocus) controller.anchor?.focus?.();
      controller.anchor = null;
    }

    function enabled() {
      return $$('[data-action]:not(:disabled)', menuEl);
    }

    function move(step) {
      const items = enabled();
      if (!items.length) return;
      const index = items.indexOf(document.activeElement);
      items[(index + step + items.length) % items.length]?.focus();
    }

    if (menuEl) {
      menuEl.addEventListener('keydown', event => {
        if (event.key === 'Escape') { event.preventDefault(); close(); return; }
        if (event.key === 'ArrowDown') { event.preventDefault(); move(1); return; }
        if (event.key === 'ArrowUp') { event.preventDefault(); move(-1); return; }
        if (event.key === 'Tab') { event.preventDefault(); move(event.shiftKey ? -1 : 1); return; }
        if (event.key === 'Enter' || event.key === ' ') {
          const item = document.activeElement?.closest?.('[data-action]');
          if (!item || item.disabled) return;
          event.preventDefault();
          const action = item.dataset.action;
          close(false);
          controller.onPick(action, item);
        }
      });
      menuEl.addEventListener('click', event => {
        const item = event.target.closest('[data-action]');
        if (!item || item.disabled) return;
        const action = item.dataset.action;
        close(false);
        controller.onPick(action, item);
      });
      document.addEventListener('click', event => {
        if (!menuEl.hidden && !menuEl.contains(event.target)) close(false);
      }, true);
      document.addEventListener('scroll', () => close(false), true);
      window.addEventListener('resize', () => close(false));
    }

    return Object.assign(controller, { open, close, isOpen: () => Boolean(menuEl && !menuEl.hidden) });
  }

  // A menu item may be unable to run (rename a direction that is already being renamed, move a
  // domain). Disabling it, instead of running it and failing, is what a native menu does.
  function setDisabled(menuEl, action, disabled) {
    const item = $(`[data-action="${action}"]`, menuEl);
    if (!item) return;
    item.disabled = Boolean(disabled);
    item.setAttribute('aria-disabled', String(Boolean(disabled)));
  }

  /* ---------- small keyboard helpers ---------- */

  const isTyping = event => /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)
    || Boolean(event.target.isContentEditable);

  const isMeta = event => event.metaKey || event.ctrlKey;

  // Replaces a chip with a one-line input; Enter commits, Escape and an empty value cancel.
  function inlineInput(anchor, { value = '', placeholder = '新标签', onCommit } = {}) {
    if (!anchor || anchor.dataset.editing === 'true') return;
    anchor.dataset.editing = 'true';
    const input = document.createElement('input');
    input.className = 'chip chip--input';
    input.type = 'text';
    input.value = value;
    input.placeholder = placeholder;
    input.setAttribute('aria-label', placeholder);
    anchor.hidden = true;
    anchor.after(input);
    input.focus();
    input.select();

    const finish = commit => {
      const text = input.value.trim();
      input.remove();
      anchor.hidden = false;
      delete anchor.dataset.editing;
      if (commit && text) onCommit?.(text);
      else anchor.focus();
    };

    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); finish(true); }
      if (event.key === 'Escape') { event.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
  }

  /* ---------- 跳转（DESIGN-SYSTEM §7）----------
   * 去管理页：真实扩展里复用已开的管理页页签并定位到 target；原型里就是同页签跳过去带 ?focus=。
   * 去原页：原页签开着就切过去，关了才新开 —— 原型里用 Toast 说明发生了哪一种。 */
  function goManager(target) {
    const q = target ? `?focus=${encodeURIComponent(target)}` : '';
    window.location.href = `./manager.html${q}`;
  }

  function openOriginal(tabOpen) {
    toast(tabOpen ? '已切到这条笔记开着的标签页' : '原页签已关，在新标签页里打开了');
  }

  /* ---------- 自动保存（DESIGN-SYSTEM §8）：停手 600ms 或失焦就存，状态写进 statusEl ---------- */
  function autosave(field, statusEl, onSave, idle = '自动保存 · 只在本机') {
    if (!field) return;
    let timer = 0;
    let last = field.value;
    const commit = () => {
      window.clearTimeout(timer);
      if (field.value === last) return;
      last = field.value;
      onSave?.(field.value);
      if (statusEl) statusEl.textContent = '已存 · 只在本机';
    };
    field.addEventListener('input', () => {
      if (statusEl) statusEl.textContent = '正在存…';
      window.clearTimeout(timer);
      timer = window.setTimeout(commit, 600);
    });
    field.addEventListener('blur', commit);
    if (statusEl && !statusEl.textContent.trim()) statusEl.textContent = idle;
    return { flush: commit };
  }

  window.UI = { $, $$, toast, ensureToasts, openDialog, closeDialog, initDialogs, createMenu, setDisabled, isTyping, isMeta, inlineInput, goManager, openOriginal, autosave };
})();
