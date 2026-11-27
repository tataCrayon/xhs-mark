/* 状态与控件页：每个示例按钮按下去都说清「在真实扩展里会发生什么」，不假装做了。 */
(() => {
  'use strict';

  const UI = window.UI;
  if (!UI) return;

  const say = {
    'data-state-sweep': '真实扩展会把开着的小红书页面放进收纳箱，不进树、不改标题',
    'data-state-retry': '只重读本机存储，不访问平台',
    'data-state-export': '会下载一份 JSON 备份到本机',
    'data-state-open': '会在新标签页打开这个号的主页，由你来点',
    'data-state-clear': '搜索清空，网格回到这个号的全部笔记',
    'data-state-back': '回到这个号的主页，归档的在管理页「已归档」',
    'data-state-next': '翻到下一篇，序列里已经没有这一条',
    'data-state-create': '新建这个方向，然后进入第 2 步',
    'data-state-recheck': '只重读当前笔记的作者行，不重读整页',
    'data-state-manual': '从当前页面出现过的账号里挑一个；确认前不写库',
    'data-state-capture': '进入第 2 步：这条笔记的批注和标签'
  };

  Object.entries(say).forEach(([attr, text]) => {
    document.querySelectorAll(`[${attr}]`).forEach(node => node.addEventListener('click', () => UI.toast(text)));
  });

  // 矩阵里的按钮是展示态，按下去只说明，不触发真动作
  document.querySelectorAll('.st-matrix button, .st-rules button, .st-heights button').forEach(button => {
    button.addEventListener('click', () => UI.toast(`这是「${button.textContent.trim()}」的展示态，不是真动作`));
  });
})();
