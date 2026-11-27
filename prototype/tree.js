// Shared fold behaviour for prototype trees. A row can be both selectable and foldable:
// the twisty button owns the folding, the row's main control owns the selection.
(function () {
  'use strict';

  function toggleItem(button, forceExpanded) {
    if (!button) return;
    const item = button.closest('[role="treeitem"]');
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

  // Clicking the twisty folds; clicking anything else inside a tree does nothing here,
  // so pages that only need folding stay declarative.
  function initTreeFolding(root) {
    const trees = root ? [root] : document.querySelectorAll('.tree');
    trees.forEach(tree => {
      tree.addEventListener('click', event => {
        const twisty = event.target.closest('.node__twisty');
        if (!twisty || twisty.classList.contains('node__twisty--leaf')) return;
        toggleItem(twisty);
      });
    });
  }

  window.treeFolding = { toggleItem, initTreeFolding };

  if (!document.body.dataset.treeFoldingManual) {
    document.addEventListener('DOMContentLoaded', () => initTreeFolding());
  }
})();
