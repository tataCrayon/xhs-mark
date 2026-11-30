/* 红笺 · 共享样式表
 * 以字符串形式打包进两个 IIFE：content 注入到 Shadow DOM，sidepanel 注入到 <style>。
 * 视觉沿用 prototype/tokens.css 已验收的设计令牌（暖白纸面 / 品牌红只做标记 / 发丝线）。
 * 所有类名带 rn- 前缀，避免与宿主页面或 M0 骨架串味。
 */
export const SHEET = `
/* Shadow DOM 里 :root 不匹配任何元素，变量会全部失效（真机截图抓到过）。
   同时挂到 .rn-root / .rn-app 上：注入面板与侧边栏各自都能解析到令牌。 */
:root, .rn-root, .rn-app{
  --rn-space-3xs:2px;--rn-space-2xs:4px;--rn-space-xs:8px;--rn-space-sm:12px;--rn-space-md:16px;--rn-space-lg:24px;
  --rn-text-2xs:.6875rem;--rn-text-xs:.75rem;--rn-text-sm:.8125rem;--rn-text-md:.875rem;--rn-text-lg:1rem;--rn-text-xl:1.1875rem;
  /* 案与纸：页面底是案（canvas），内容坐在纸上；只有浮起来的东西才有影子 */
  --rn-canvas:oklch(95.2% .006 285);--rn-canvas-2:oklch(92.4% .008 285);
  --rn-paper:oklch(99.2% .004 285);--rn-paper-2:oklch(97.1% .005 285);--rn-paper-3:oklch(94.4% .007 285);
  --rn-paper-4:oklch(90.6% .009 285);
  --rn-rule:oklch(89.2% .008 285);--rn-rule-strong:oklch(81.5% .010 285);
  /* 字段描边：纸面上仍过 3:1 的最浅一档，输入框不必再垫一口灰井 */
  --rn-field:oklch(60% .011 285);
  --rn-ink:oklch(20% .012 285);--rn-ink-2:oklch(30% .011 285);--rn-ink-3:oklch(39% .011 285);
  --rn-muted:oklch(46% .011 285);
  --rn-hue:285;
  --rn-brand:oklch(64.2% .244 22);--rn-accent:oklch(52% .19 21);--rn-accent-ink:oklch(99.2% .004 285);
  --rn-accent-soft:oklch(95.6% .024 22);--rn-focus:oklch(52% .19 21);
  --rn-error:oklch(46% .17 27);--rn-error-soft:oklch(95.6% .024 27);--rn-success:oklch(43% .09 152);
  --rn-success-soft:oklch(95.6% .022 152);
  --rn-scrim:oklch(20% .012 285 / .48);
  --rn-radius-card:14px;--rn-radius-panel:18px;--rn-radius-input:10px;--rn-radius-row:10px;--rn-radius-pill:999px;
  /* 七档影：每档 contact + spread，深度只靠尺寸与射程，不靠发光 */
  --rn-shadow-raised:0 1px 2px oklch(22% .02 285 / .06),0 2px 6px -4px oklch(22% .02 285 / .08);
  --rn-shadow-card:0 1px 2px oklch(22% .02 285 / .05),0 14px 32px -24px oklch(22% .02 285 / .28);
  --rn-shadow-float:0 2px 6px oklch(22% .02 285 / .07),0 24px 48px -26px oklch(22% .02 285 / .32);
  --rn-shadow-dialog:0 4px 12px oklch(22% .02 285 / .08),0 40px 80px -32px oklch(22% .02 285 / .38);
  --rn-shadow-menu:0 2px 6px oklch(22% .02 285 / .06),0 16px 32px -20px oklch(22% .02 285 / .26);
  --rn-shadow-bulk:0 4px 10px oklch(22% .02 285 / .12),0 20px 40px -22px oklch(22% .02 285 / .34);
  --rn-shadow-fab:0 2px 6px oklch(22% .02 285 / .10),0 12px 24px -12px oklch(22% .02 285 / .28);
  --rn-font:"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
}
.rn-root{font-family:var(--rn-font);color:var(--rn-ink);font-size:var(--rn-text-md);line-height:1.55;
  -webkit-font-smoothing:antialiased;all:initial}
.rn-root *{box-sizing:border-box}
.rn-root button,.rn-root input,.rn-root textarea,.rn-root select{font:inherit;color:inherit}
.rn-root button{cursor:pointer}
.rn-root :focus-visible{outline:2px solid var(--rn-focus);outline-offset:2px}

/* ---- 浮标与作者行内入口 ----
 * 融入原则（2026-11-21 真机整改）：行内入口长得像平台自己的「关注」描边药丸——
 * 白底、品牌红描边与文字、全圆角、无阴影、无浮夸过渡；定位贴在「关注」按钮左边。
 * 2026-11-25 原型重做后，备用浮标不再收成「悬停才出字」的圆球：它是一颗实心药丸，
 * 文字就是「收藏到红笺」本身 —— 控件不能靠 hover 才说清自己是什么。 */
.rn-fab{position:fixed;right:24px;bottom:88px;z-index:2;pointer-events:auto;
  display:inline-flex;align-items:center;gap:8px;min-height:40px;
  padding:0 16px 0 12px;border:1px solid var(--rn-accent);border-radius:var(--rn-radius-pill);
  background:var(--rn-accent);box-shadow:var(--rn-shadow-fab);color:var(--rn-accent-ink);
  font-weight:500;font-size:var(--rn-text-md);line-height:1;
  transition:background-color .22s cubic-bezier(.16,1,.3,1),border-color .22s cubic-bezier(.16,1,.3,1),
    transform .12s cubic-bezier(.16,1,.3,1)}
.rn-fab:hover{background:var(--rn-ink);border-color:var(--rn-ink)}
.rn-fab:active{transform:translateY(1px)}
.rn-fab__icon{display:grid;place-items:center;flex:none}
.rn-fab__icon svg{width:16px;height:16px}
.rn-fab__label{white-space:nowrap}
.rn-fab--done{background:var(--rn-paper);border-color:var(--rn-rule-strong);color:var(--rn-ink)}
.rn-fab--done .rn-fab__icon{color:var(--rn-accent)}
.rn-fab:disabled{cursor:default;opacity:.85}
/* 作者行入口在视口里时不挂浮标（原型 .fab:not(.is-shown)）：同一屏只有一颗同义入口 */
.rn-fab.is-off{display:none}
/* 与平台「关注」同款：白底、1px 品牌红描边、全圆角、34px 高、14px 字号、不加阴影。
   宽度由内边距决定（16px），所以「收进红笺 / 已收进红笺」都只往左长，不会压到「关注」——
   定位用的是「离锚点最近那条边」，不是写死的 left。 */
.rn-inline{position:fixed;z-index:2;pointer-events:auto;display:inline-flex;align-items:center;justify-content:center;
  height:36px;padding:0 16px;border:1px solid #ff2442;border-radius:var(--rn-radius-pill);
  background:#fff;color:#ff2442;font-weight:500;font-size:14px;line-height:1;
  white-space:nowrap;letter-spacing:.2px;transition:background-color .15s ease,border-color .15s ease,color .15s ease}
.rn-inline:hover{background:var(--rn-accent-soft)}
.rn-inline:active{border-color:var(--rn-brand);filter:brightness(.97)}
/* 已收进之后留在原位：不再是可以再按一次的按钮，而是「这一页已经归好了」的状态 */
.rn-inline--done{border-color:var(--rn-rule-strong);background:var(--rn-paper-2);color:var(--rn-muted);cursor:default}
.rn-inline--done:hover{background:var(--rn-paper-2)}
/* 作者行第三个入口「收藏这个账号」：原型里它是安静款（btn--quiet btn--inline），
   和主入口同高同圆角，但不是品牌红实心描边 —— 主入口只有一颗 */
.rn-inline--account{border-color:#d0d0d4;color:#4b4b52;background:#fff;font-size:13px}
.rn-inline--account:hover{background:var(--rn-paper-2)}
.rn-inline--account.rn-inline--done{border-color:var(--rn-rule-strong);color:var(--rn-muted);background:var(--rn-paper-2)}

/* ---- 嵌入态（2026-11-24：用户问「只能悬浮吗」）----
 * 入口不再是浮层，而是平台作者行里的一个节点：#rednote-inline-root 被插进那一行、
 * 内部这层 Shadow 里排两颗药丸。所以这里绝对不能是 fixed / absolute ——
 * 位置交给平台排版，滚动、换屏、作者行换行都自动跟随，也不会压住头像和昵称。 */
.rn-inline-slot{display:inline-flex;align-items:center;gap:8px;pointer-events:auto;
  font-family:var(--rn-font);font-size:var(--rn-text-md);line-height:1.55;color:var(--rn-ink);
  -webkit-font-smoothing:antialiased}
.rn-inline-slot *{box-sizing:border-box}
.rn-inline-slot button{font:inherit;color:inherit;cursor:pointer}
.rn-inline-slot :focus-visible{outline:2px solid var(--rn-focus);outline-offset:2px}
.rn-inline--flow{position:static;z-index:auto;flex:none;margin:0}
/* 浮层兜底的那一行：整行定位，两颗按钮在里面排；贴「关注」的那颗永远是主入口 */
.rn-inline-float{position:fixed;z-index:2;display:inline-flex;align-items:center;gap:8px;pointer-events:auto}
.rn-inline-float--right{flex-direction:row-reverse}
.rn-inline-float .rn-inline{position:static;z-index:auto;flex:none;margin:0}
/* 嵌入态：与平台「关注」同高同宽高比，排在同一排时不显高不显矮；
   高度用 --rn-inline-h（由内容层按平台按钮实测后写进来；量不到就用 32px 的稳妥值）。
   字号仍然跟着平台走，两颗药丸之间的间距由槽位的 gap 给。 */
.rn-inline--flow{height:var(--rn-inline-h,32px);padding:0 14px;font-size:13px;box-shadow:none}
.rn-inline--flow.rn-inline--account{padding:0 12px;font-size:12.5px}

/* ---- 收藏弹窗（2026-11-24 第二次改：从右下浮层改成居中对话框）----
 * 用户先嫌「太小」，再明确「做成弹窗放到中间来吧，做大些，现在用户体验不好」。
 * 侧边浮层在小红书三栏详情页上既窄、又容易被平台自己的浮件压住，所以改成带遮罩的
 * 居中对话框：宽 min(880px, 视口-64px)，正文分两栏（左：是谁 / 标题 / 批注，
 * 右：归到哪里 / 标识），归类列表一次能看到十几条；Esc、点遮罩、右上角 × 都能关。 */
.rn-capture-layer{position:fixed;inset:0;z-index:6;pointer-events:auto;display:grid;
  place-items:center;padding:clamp(16px,4vh,40px)}
.rn-capture__scrim{position:absolute;inset:0;background:oklch(21.6% .010 285 / .40)}
.rn-capture{position:relative;display:flex;flex-direction:column;min-height:0;
  width:min(880px,100%);max-height:100%;
  background:var(--rn-paper);border:1px solid var(--rn-rule);border-radius:var(--rn-radius-panel);
  box-shadow:var(--rn-shadow-float);overflow:hidden;animation:rn-pop .16s ease-out}
@keyframes rn-pop{from{opacity:0;transform:translateY(6px) scale(.995)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.rn-capture{animation:none}}
.rn-capture:focus{outline:none}
.rn-capture__head{display:flex;gap:14px;align-items:flex-start;padding:20px 22px 16px;
  border-bottom:1px solid var(--rn-rule)}
.rn-capture__headline{flex:1;min-width:0}
.rn-capture__thumb{width:52px;height:68px;border-radius:8px;background:var(--rn-accent-soft);
  color:var(--rn-accent);font-size:1.25rem;font-weight:600;display:grid;place-items:center;flex:none;
  object-fit:cover}
.rn-capture__title{margin:0 0 4px;font-size:var(--rn-text-xl);font-weight:600;line-height:1.4;
  overflow-wrap:anywhere}
.rn-capture__meta{margin:0;color:var(--rn-muted);font-size:var(--rn-text-sm)}
.rn-capture__close{flex:none;width:30px;height:30px;padding:0;border:0;border-radius:50%;
  background:var(--rn-paper-2);color:var(--rn-muted);font-size:16px;line-height:1}
.rn-capture__close:hover{background:var(--rn-paper-3);color:var(--rn-ink)}
.rn-capture__body{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);
  align-content:start;gap:0 clamp(24px,3.5vw,40px);min-height:0;overflow-y:auto;
  overscroll-behavior:contain;scrollbar-gutter:stable;padding:0 22px}
@media (max-width:760px){.rn-capture__body{grid-template-columns:minmax(0,1fr)}}
/* 记个笔记：字段是纵向表单，不走两栏；窄一点，读起来更像一张便签 */
.rn-capture--notebook{width:min(560px,100%)}
.rn-capture--notebook .rn-capture__body{grid-template-columns:minmax(0,1fr)}
.rn-capture__col{display:flex;flex-direction:column;min-width:0}
.rn-capture__col + .rn-capture__col > .rn-section:first-child{padding-top:18px}
.rn-capture__alert{padding:12px 22px 0}
/* ---- 收笔记的两步式（2026-11-25，对齐原型 inject.html）----
 * 用户：「两个步骤的框应该是一样大的」→ 盒子高度写死，哪一步内容多就在右侧窗格里自己滚；
 * 「笔记只能归纳到当前账号下」→ 第 2 步没有位置列表，只念出「归到 方向 / 这个号」；
 * 「笔记详情做大一点，内容全一点」→ 第 2 步左边是整条笔记：大封面 + 完整正文（不截断、保留分段）。 */
.rn-capture--steps{width:min(960px,100%);height:min(800px,100%)}
.rn-steps{display:grid;grid-template-columns:200px minmax(0,1fr);flex:1;min-height:0}
.rn-steps__nav{display:flex;flex-direction:column;gap:var(--rn-space-2xs);min-height:0;
  padding:var(--rn-space-md) var(--rn-space-sm);border-right:1px solid var(--rn-rule);
  background:var(--rn-paper-2);overflow-y:auto}
.rn-steps__item{display:flex;align-items:flex-start;gap:var(--rn-space-xs);width:100%;padding:var(--rn-space-xs);
  border:1px solid transparent;border-radius:var(--rn-radius-input);background:transparent;color:var(--rn-ink-3);
  text-align:left;cursor:pointer}
.rn-steps__item:hover:not(:disabled){background:var(--rn-paper);color:var(--rn-ink)}
.rn-steps__item:disabled{cursor:default;opacity:.6}
.rn-steps__item.is-current{border-color:var(--rn-rule-strong);background:var(--rn-paper);color:var(--rn-ink)}
.rn-steps__num{display:grid;place-items:center;flex:none;width:22px;height:22px;border:1px solid var(--rn-rule-strong);
  border-radius:50%;background:var(--rn-paper);color:var(--rn-ink-2);font-size:var(--rn-text-2xs);font-weight:600}
.rn-steps__item.is-current .rn-steps__num{border-color:var(--rn-accent);background:var(--rn-accent);color:#fff}
.rn-steps__item.is-done:not(.is-current) .rn-steps__num{border-color:transparent;background:var(--rn-accent-soft);color:var(--rn-accent)}
.rn-steps__body{display:grid;gap:1px;min-width:0}
.rn-steps__name{font-size:var(--rn-text-sm);font-weight:600}
.rn-steps__state{color:var(--rn-muted);font-size:var(--rn-text-2xs)}
.rn-steps__item.is-done .rn-steps__state{color:var(--rn-accent)}
.rn-steps__summary{margin:auto 0 0;padding-top:var(--rn-space-md);border-top:1px solid var(--rn-rule);
  color:var(--rn-ink-3);font-size:var(--rn-text-2xs);line-height:1.6}
.rn-steps__pane{min-width:0;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-gutter:stable}
.rn-step{padding:var(--rn-space-lg)}
.rn-step[hidden]{display:none}
.rn-step__head{display:grid;gap:var(--rn-space-3xs)}
.rn-step__title{margin:0;font-size:var(--rn-text-lg);font-weight:600}
.rn-step__hint{margin:0;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-step__body{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,300px);gap:var(--rn-space-lg);
  align-items:start;margin-top:var(--rn-space-md)}
.rn-step__main{display:flex;flex-direction:column;min-width:0}
.rn-step__main > .rn-section:first-child{padding-top:0}
.rn-step__main > .rn-section:last-child{border-bottom:0}
.rn-step__side{display:flex;flex-direction:column;gap:var(--rn-space-md);min-width:0}
.rn-field{display:grid;gap:var(--rn-space-xs)}
.rn-field .rn-section__hint{margin:0}
.rn-chips__input{width:120px;min-height:32px}
.rn-step__done{display:grid;gap:var(--rn-space-xs);padding-top:var(--rn-space-md);border-top:1px solid var(--rn-rule)}
.rn-step__done .rn-btn{width:100%}
/* 方向列表是第 1 步的主体：撑到能看全，长了在里面滚（两步同高，下面不留一大块空） */
.rn-pick__list--short{max-height:min(360px,40vh)}
.rn-notedetail{min-width:0;padding:var(--rn-space-md);border-radius:var(--rn-radius-card);background:var(--rn-paper-2)}
.rn-notedetail__top{display:grid;grid-template-columns:168px minmax(0,1fr);gap:var(--rn-space-md);align-items:start}
.rn-notedetail__cover{width:168px;height:224px;object-fit:cover;border-radius:var(--rn-radius-input);
  background:var(--rn-paper-3);box-shadow:var(--rn-shadow-raised)}
.rn-notedetail__cover--empty{display:grid;place-items:center;color:var(--rn-accent);font-size:1.5rem;font-weight:600;
  background:var(--rn-accent-soft)}
.rn-notedetail__lead{display:grid;align-content:start;gap:var(--rn-space-xs);min-width:0}
.rn-notedetail__title{margin:0;font-size:var(--rn-text-lg);font-weight:600;line-height:1.4;overflow-wrap:anywhere}
.rn-notedetail__byline{display:flex;align-items:center;gap:var(--rn-space-xs);margin:0;color:var(--rn-ink-2);
  font-size:var(--rn-text-sm);font-weight:600;min-width:0}
.rn-notedetail__date{margin:0;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-notedetail__label{margin:var(--rn-space-sm) 0 0;padding-top:var(--rn-space-sm);border-top:1px solid var(--rn-rule);
  color:var(--rn-muted);font-size:var(--rn-text-2xs);font-weight:500}
.rn-notedetail__text{margin:var(--rn-space-2xs) 0 var(--rn-space-sm);font-size:var(--rn-text-sm);line-height:1.8;
  white-space:pre-line;overflow-wrap:anywhere}
.rn-lockpath{padding:var(--rn-space-sm);border-radius:var(--rn-radius-input);background:var(--rn-paper-2)}
.rn-lockpath__label{margin:0;color:var(--rn-muted);font-size:var(--rn-text-2xs);font-weight:500}
.rn-lockpath__path{margin:var(--rn-space-3xs) 0;font-size:var(--rn-text-sm);font-weight:600;overflow-wrap:anywhere}
.rn-lockpath__back{padding:0;border:0;background:none;color:var(--rn-accent);font:inherit;
  text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.rn-capture--steps .rn-signature{margin:0}
.rn-capture__foot--steps{align-items:center}
.rn-capture__dest{min-width:0;overflow:hidden;color:var(--rn-muted);font-size:var(--rn-text-xs);
  text-overflow:ellipsis;white-space:nowrap}
.rn-capture__dest b{color:var(--rn-ink-2);font-weight:600}
@media (max-width:760px){
  .rn-capture--steps{height:100%}
  .rn-steps{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
  .rn-steps__nav{flex-direction:row;border-right:0;border-bottom:1px solid var(--rn-rule);padding:var(--rn-space-2xs) var(--rn-space-md)}
  .rn-steps__summary{display:none}
  .rn-step{padding:var(--rn-space-md)}
  .rn-step__body{grid-template-columns:minmax(0,1fr)}
  .rn-notedetail__top{grid-template-columns:120px minmax(0,1fr)}
  .rn-notedetail__cover{width:120px;height:160px}
}
.rn-capture__foot{display:flex;justify-content:flex-end;gap:8px;padding:14px 22px;
  background:var(--rn-paper);border-top:1px solid var(--rn-rule)}
.rn-section{padding:18px 0;border-bottom:1px solid var(--rn-rule)}
.rn-capture__col > .rn-section:last-child{border-bottom:0}
.rn-section__head{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:10px;gap:8px}
.rn-section__label{margin:0;font-size:var(--rn-text-sm);font-weight:600}
.rn-section__hint{margin:0;color:var(--rn-muted);font-size:var(--rn-text-xs)}

/* ---- 身份确认区 ---- */
.rn-identity__row{display:flex;align-items:center;gap:10px;min-width:0}
.rn-avatar{width:28px;height:28px;border-radius:50%;object-fit:cover;background:var(--rn-paper-3);flex:none}
.rn-avatar--empty{display:grid;place-items:center;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-identity__name{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rn-identity__badge{margin-left:auto;flex:none;padding:2px 8px;border-radius:var(--rn-radius-pill);
  background:var(--rn-accent-soft);color:var(--rn-accent);font-size:var(--rn-text-xs)}
/* 用户改过号：徽标换成实心纸底 + 朱字，一眼看得出「这个是我改的，不是页面认的」 */
[data-identity-state="corrected"] .rn-identity__badge{background:var(--rn-paper-2);color:var(--rn-ink);
  box-shadow:inset 0 0 0 1px var(--rn-rule-strong)}
.rn-identity__actions{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;flex-wrap:wrap}
.rn-identity__hint{margin:0;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-identity__form{margin-top:12px;display:grid;gap:8px}
.rn-identity__fields{display:flex;gap:8px}
.rn-notice{margin:0 0 10px;padding:10px 12px;border-radius:var(--rn-radius-input);
  background:var(--rn-error-soft);color:var(--rn-error);font-size:var(--rn-text-sm)}

/* ---- 归类单选 ---- */
.rn-pick__chosen{margin:0 0 6px;font-weight:600;font-size:var(--rn-text-sm)}
.rn-pick__note{margin:0 0 8px;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-pick__list{max-height:clamp(260px,46vh,480px);overflow-y:auto;border:1px solid var(--rn-rule);
  border-radius:var(--rn-radius-input);padding:4px;scrollbar-gutter:stable}
.rn-pick__row{display:flex;align-items:center;gap:8px;min-height:34px;padding:5px 9px;
  border-radius:var(--rn-radius-row);cursor:pointer;font-size:var(--rn-text-md)}
.rn-pick__row:hover{background:var(--rn-paper-2)}
.rn-pick__row.is-active{background:var(--rn-accent-soft);color:var(--rn-accent)}
.rn-pick__row input{margin:0;accent-color:var(--rn-accent)}
.rn-pick__tag{margin-left:auto;font-size:var(--rn-text-xs);color:var(--rn-muted);font-style:normal}
.rn-newpath{display:flex;gap:8px;margin-top:8px}
.rn-newpath .rn-btn{flex:none;white-space:nowrap}
.rn-newpath .rn-input{min-width:0}

/* ---- 表单与按钮 ---- */
.rn-input{width:100%;min-height:36px;padding:8px 10px;border:1px solid var(--rn-field);
  border-radius:var(--rn-radius-input);background:var(--rn-paper);font-size:var(--rn-text-sm)}
.rn-input:hover{border-color:var(--rn-ink-3)}
.rn-input:focus{outline:2px solid var(--rn-focus);outline-offset:1px;border-color:var(--rn-ink-3)}
.rn-textarea{min-height:72px;resize:vertical}
.rn-btn{min-height:32px;padding:0 14px;border:1px solid var(--rn-accent);border-radius:var(--rn-radius-input);
  background:var(--rn-accent);color:var(--rn-accent-ink);font-weight:600;font-size:var(--rn-text-sm);
  box-shadow:var(--rn-shadow-raised)}
.rn-btn:hover{background:var(--rn-ink);border-color:var(--rn-ink);filter:none}
.rn-btn:active{transform:translateY(1px);box-shadow:none}
.rn-btn:focus-visible{outline:2px solid var(--rn-focus);outline-offset:1px}
.rn-btn--quiet{background:var(--rn-paper);border-color:var(--rn-rule-strong);color:var(--rn-ink);font-weight:600;box-shadow:none}
.rn-btn--quiet:hover{background:var(--rn-paper-2);border-color:var(--rn-ink-3);filter:none}
.rn-btn--tiny{min-height:32px;padding:0 10px;font-size:var(--rn-text-xs)}
.rn-btn:disabled{opacity:.5;cursor:not-allowed;transform:none}
.rn-chips{display:flex;flex-wrap:wrap;gap:6px}
.rn-chip{min-height:32px;padding:0 10px;border-radius:var(--rn-radius-pill);border:1px solid var(--rn-rule-strong);
  background:var(--rn-paper);font-size:var(--rn-text-xs)}
.rn-chip.is-on{background:var(--rn-accent-soft);border-color:var(--rn-accent);color:var(--rn-accent)}

/* ---- 骨架态 ---- */
.rn-skeleton{display:grid;gap:8px;padding:6px 0}
.rn-skeleton__line{height:12px;border-radius:6px;background:var(--rn-paper-3)}
.rn-skeleton__line:nth-child(2){width:72%}
.rn-skeleton__line:nth-child(3){width:48%}
/* 首屏读本机数据时的占位（原型 data-skel）：树里几行、网格里几张卡，
   让「正在读」和「本来就没有」一眼能分开，不闪一屏空态。 */
.rn-nav__skel{padding:12px}
.rn-nav__skel .rn-skeleton__line:nth-child(4){width:64%}
.rn-nav__skel .rn-skeleton__line:nth-child(5){width:36%}
.rn-notecard--skel{display:block;min-height:196px;padding:0;border:1px solid var(--rn-rule);
  border-radius:var(--rn-radius-card);background:var(--rn-paper-3);box-shadow:none}
/* ---- 数据四态里的「出错 / 空」（原型 states.css 的 st-state）---- */
.rn-state{display:grid;gap:var(--rn-space-xs);align-content:start;margin:12px;padding:var(--rn-space-md);
  border:1px solid var(--rn-rule);border-radius:var(--rn-radius-card);background:var(--rn-paper-2)}
.rn-state__title{display:inline-flex;align-items:center;gap:var(--rn-space-xs);margin:0;color:var(--rn-ink);
  font-weight:600;font-size:var(--rn-text-sm)}
.rn-state__text{margin:0;color:var(--rn-ink-3);font-size:var(--rn-text-sm);line-height:1.6}
.rn-state__actions{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rn-space-xs);margin-top:2px}
/* 只有标题前的标记是红的，说明文字用正文色（原型 states.html §4 的规矩） */
[data-tree-error] .rn-state__title::before,[data-grid-error] .rn-state__title::before{
  content:"";width:8px;height:8px;border-radius:50%;background:var(--rn-error)}

/* ---- Toast ---- */
/* 提示条落在右下角浮标的上方，不盖住「已收进红笺」 */
.rn-toast{position:fixed;right:24px;bottom:144px;z-index:4;pointer-events:auto;
  width:360px;max-width:calc(100vw - 48px);
  display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:var(--rn-radius-input);
  border:1px solid var(--rn-rule);background:var(--rn-paper);box-shadow:var(--rn-shadow-float);
  font-size:var(--rn-text-sm)}
.rn-toast__dot{width:8px;height:8px;border-radius:50%;background:var(--rn-success);flex:none}
.rn-toast > span:nth-child(2){flex:1;min-width:0}

/* 一行里把后面的东西推到右边（侧边栏选中条、底栏、收藏弹窗底栏共用） */
.rn-spacer{flex:1 1 auto}
/* ---- 侧边栏主界面 ---- */
/* v0.7 侧边栏（.rn-sp）：五段，只有中间一段滚。和原型 prototype/side-panel.html + screens/side-panel.css 对齐 */
.rn-sp{height:100vh;min-height:0;display:grid;grid-template-rows:auto auto minmax(0,1fr) auto auto;background:var(--rn-paper)}
.rn-sp-top{gap:var(--rn-space-xs);padding:var(--rn-space-sm) var(--rn-space-md)}
.rn-sp-search input{padding-right:64px;border-radius:var(--rn-radius-pill)}
.rn-sp-search__kbd{position:absolute;right:10px;top:50%;transform:translateY(-50%);padding:1px 6px;
  border:1px solid var(--rn-rule-strong);border-radius:4px;color:var(--rn-muted);font:500 var(--rn-text-xs)/1.4 var(--rn-font);pointer-events:none}
.rn-sp-search__clear{position:absolute;right:6px;top:50%;transform:translateY(-50%);min-height:28px;
  padding:0 8px;color:var(--rn-ink-2);font-size:16px;line-height:1}
.rn-sp-search__clear:hover{color:var(--rn-ink);background:var(--rn-paper-2)}
/* 有自己那颗清空按钮时，关掉浏览器原生的 X，免得一格里两个叉 */
.rn-sp-search input::-webkit-search-cancel-button{-webkit-appearance:none;appearance:none}
.rn-sp-top__mgr{width:32px;padding:0;display:grid;place-items:center;color:var(--rn-ink-2)}
.rn-sp-filters{justify-content:space-between;border-bottom:0;padding:0 var(--rn-space-md) var(--rn-space-sm)}
.rn-sp-filters .rn-count{margin-left:0}
.rn-sp-scroll{overflow-y:auto;overscroll-behavior:contain;padding:var(--rn-space-xs) var(--rn-space-sm) var(--rn-space-md);
  border-top:1px solid var(--rn-rule)}
.rn-sp-inbox{display:flex;align-items:center;gap:var(--rn-space-xs);width:100%;min-height:40px;margin:0 0 var(--rn-space-sm);
  padding:0 var(--rn-space-md);border:1px solid var(--rn-rule);border-radius:var(--rn-radius-input);background:var(--rn-paper-2);
  font-size:var(--rn-text-sm);font-weight:500;cursor:pointer;text-align:left}
.rn-sp-inbox:hover{background:var(--rn-paper-3)}
.rn-sp-inbox__meta{margin-left:auto;color:var(--rn-accent);font-size:var(--rn-text-xs);font-weight:500}
.rn-sp-recent{margin:0 0 var(--rn-space-sm)}
.rn-sp-recent__fold{display:inline-flex;align-items:center;gap:var(--rn-space-2xs);min-height:32px;padding:0 var(--rn-space-xs);
  border:0;background:none;color:var(--rn-muted);font-size:var(--rn-text-xs);cursor:pointer}
.rn-sp-recent__row{padding-left:var(--rn-space-lg)}
.rn-sp-treehead{display:flex;align-items:center;justify-content:space-between;min-height:32px;padding:0 var(--rn-space-xs);
  color:var(--rn-muted);font-size:var(--rn-text-xs)}
/* 笔记行：一个 24 宽的状态点槽位（灰 = 收着，红 = 原页签开着，空心 = 休眠），开着的那行下面写出标签页标题 */
.rn-sp .rn-sp-note{display:grid;grid-template-columns:var(--rn-space-lg) minmax(0,1fr) auto;align-items:center;column-gap:0;
  padding-left:44px}
.rn-sp-note__dot{width:var(--rn-space-lg);height:var(--rn-space-lg);
  background:radial-gradient(circle,var(--rn-rule-strong) 0 2.5px,transparent 3px)}
.rn-sp-note[data-tab="open"] .rn-sp-note__dot{background:radial-gradient(circle,var(--rn-brand) 0 3px,transparent 3.5px)}
.rn-sp-note[data-tab="asleep"] .rn-sp-note__dot{background:radial-gradient(circle,transparent 0 1.8px,var(--rn-ink-3) 2.2px 3.2px,transparent 3.6px)}
.rn-sp-note__annot{background:none;padding:0 0 0 var(--rn-space-2xs);color:var(--rn-muted)}
.rn-sp-note__sig{grid-column:2 / -1;min-width:0;overflow:hidden;color:var(--rn-muted);font-size:var(--rn-text-xs);
  font-weight:400;text-overflow:ellipsis;white-space:nowrap}
.rn-sp .rn-sp-note.is-selected{box-shadow:inset 2px 0 0 var(--rn-brand)}
.rn-hit{background:var(--rn-accent-soft);color:inherit;border-radius:2px}
.rn-empty--inline{padding:var(--rn-space-lg) var(--rn-space-md)}
/* 选中条：钉在底部，不随树滚 */
.rn-sp-sel{display:grid;gap:var(--rn-space-xs);padding:var(--rn-space-sm) var(--rn-space-md) var(--rn-space-md);
  border-top:1px solid var(--rn-rule);background:var(--rn-paper-2)}
.rn-sp-sel__head{display:grid;grid-template-columns:48px minmax(0,1fr) auto;gap:var(--rn-space-sm);align-items:start}
.rn-sp-sel__cover{width:48px;height:64px;object-fit:cover;border-radius:var(--rn-radius-row);background:var(--rn-paper-3)}
.rn-sp-sel__cover--blank{display:grid;place-items:center;color:var(--rn-accent);font-weight:600;background:var(--rn-accent-soft)}
.rn-sp-sel__id{min-width:0}
.rn-sp-sel__title{margin:0;font-size:var(--rn-text-md);font-weight:600;line-height:1.4;overflow:hidden;
  display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.rn-sp-sel__meta{margin:var(--rn-space-2xs) 0 0;color:var(--rn-muted);font-size:var(--rn-text-xs);overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
.rn-sp-sel__note{margin:0;font-size:var(--rn-text-sm);color:var(--rn-ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rn-sp-sel__note.is-empty{color:var(--rn-muted)}
.rn-sp-sel__tab{display:flex;align-items:center;gap:var(--rn-space-xs);margin:0;min-width:0;padding:var(--rn-space-2xs) var(--rn-space-sm);
  border-radius:var(--rn-radius-row);background:var(--rn-accent-soft);font-size:var(--rn-text-xs)}
.rn-sp-sel__tab-label{flex:none;color:var(--rn-accent)}
.rn-sp-sel__tab-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--rn-muted)}
.rn-sp-sel__tab[data-tab-state="open"] .rn-sp-sel__tab-dot{background:var(--rn-success)}
.rn-sp-sel__tab[data-tab-state="drifted"] .rn-sp-sel__tab-dot{background:var(--rn-brand)}
.rn-sp-sel__tab b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.rn-sp-sel__tab .rn-btn{margin-left:auto;flex:none}
.rn-sp-sel__acts{display:flex;align-items:center;gap:var(--rn-space-xs)}
.rn-sp-toast{right:var(--rn-space-md);left:var(--rn-space-md);bottom:72px;width:auto}
/* 底栏：顶边一条细线是用量，文字 + 一个推进动作 + ⋯ */
.rn-lru--compact{position:relative;gap:var(--rn-space-xs);padding:var(--rn-space-xs) var(--rn-space-md);font-size:var(--rn-text-xs)}
.rn-lru__line{position:absolute;left:0;right:0;top:-1px;height:2px;background:var(--rn-rule);overflow:hidden}
.rn-lru__line span{display:block;height:100%;background:var(--rn-brand)}
.rn-lru__line.is-full span{background:var(--rn-error)}
.rn-lru__menu{position:absolute;right:var(--rn-space-md);bottom:calc(100% + 6px);z-index:5;display:grid;gap:var(--rn-space-xs);
  width:min(320px,calc(100vw - 32px));padding:var(--rn-space-sm);border:1px solid var(--rn-rule);border-radius:var(--rn-radius-input);
  background:var(--rn-paper);box-shadow:var(--rn-shadow-menu)}
.rn-lru__menu-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rn-space-xs)}
.rn-lru__menu-note{margin:0;color:var(--rn-muted);font-size:var(--rn-text-xs);line-height:1.5}
.rn-sp .visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.rn-app{display:flex;flex-direction:column;min-height:100vh;background:var(--rn-paper);color:var(--rn-ink);
  font-family:var(--rn-font);font-size:var(--rn-text-md)}
.rn-topbar{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--rn-rule)}
.rn-wordmark{margin:0;font-size:var(--rn-text-lg);font-weight:600;letter-spacing:-.02em}
.rn-wordmark::before{content:"";display:inline-block;width:3px;height:14px;margin-right:8px;
  border-radius:2px;background:var(--rn-brand);vertical-align:-2px}
.rn-count{margin-left:auto;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-search{flex:1;min-width:0;position:relative}
.rn-search input{width:100%;min-height:36px;padding:8px 10px;border:1px solid var(--rn-field);
  border-radius:var(--rn-radius-input);background:var(--rn-paper-2);font-size:var(--rn-text-sm)}
.rn-search input:hover{border-color:var(--rn-ink-3)}
.rn-search input:focus{outline:2px solid var(--rn-focus);outline-offset:1px;border-color:var(--rn-ink-3);background:var(--rn-paper)}
.rn-toolbar{display:flex;align-items:center;gap:8px;padding:8px 16px;border-bottom:1px solid var(--rn-rule)}
.rn-seg{display:flex;align-items:center;gap:2px;padding:2px;border:0;border-radius:var(--rn-radius-input);
  background:var(--rn-paper-3)}
.rn-seg button{min-height:32px;padding:0 12px;border:0;border-radius:calc(var(--rn-radius-input) - 4px);
  background:transparent;color:var(--rn-ink-3);font-size:var(--rn-text-xs)}
.rn-seg button:hover{color:var(--rn-ink)}
.rn-seg button.is-on{background:var(--rn-paper);color:var(--rn-ink);font-weight:600;box-shadow:var(--rn-shadow-raised)}
.rn-body{flex:1;overflow-y:auto;padding:8px 12px 24px}
.rn-section-title{margin:12px 4px 6px;color:var(--rn-muted);font-size:var(--rn-text-xs);font-weight:600}
.rn-tree{list-style:none;margin:0;padding:0}
.rn-node{display:flex;align-items:center;gap:8px;width:100%;min-height:32px;padding:4px 8px;
  border:0;border-radius:var(--rn-radius-row);background:transparent;text-align:left;font-size:var(--rn-text-sm)}
.rn-node:hover{background:var(--rn-paper-2)}
.rn-node.is-selected{background:var(--rn-accent-soft);color:var(--rn-accent);font-weight:600}
.rn-node--domain{font-weight:600}
.rn-node--direction{padding-left:22px}
.rn-node--account{padding-left:36px}
.rn-node--note{padding-left:50px;color:var(--rn-ink-2)}
.rn-node__name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rn-node__count{margin-left:auto;color:var(--rn-muted);font-size:var(--rn-text-xs);flex:none}
/* 侧边栏树上「看和归位」要一眼认得出的三样：账号头像、有批注标记、被筛掉的行变淡 */
.rn-node__avatar{width:18px;height:18px;flex:none;border-radius:50%;object-fit:cover;background:var(--rn-paper-3)}
.rn-node__avatar--empty{display:grid;place-items:center;color:var(--rn-muted);font-size:10px;line-height:1}
.rn-node__tag{flex:none;margin-left:6px;padding:0 6px;border-radius:var(--rn-radius-pill);
  font-size:var(--rn-text-xs);line-height:1.6;background:var(--rn-paper-3);color:var(--rn-muted)}
.rn-node__tag--live{background:var(--rn-accent-soft);color:var(--rn-accent)}
.rn-node.is-dimmed{opacity:.42}
.rn-tree__foot{margin:8px 12px 0;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-detail__note{margin:10px 0 0;padding:8px 10px;border-radius:var(--rn-radius-row);
  background:var(--rn-paper-2);color:var(--rn-ink-2);font-size:var(--rn-text-sm);white-space:pre-line}
.rn-node__twisty{width:20px;height:20px;flex:none;border:0;background:transparent;color:var(--rn-muted);
  font-size:var(--rn-text-xs);line-height:1}
.rn-signature{margin:8px 4px 0;padding:10px 12px;border-left:3px solid var(--rn-brand);
  border-radius:0 var(--rn-radius-input) var(--rn-radius-input) 0;background:var(--rn-paper-2)}
.rn-signature__label{margin:0 0 2px;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-signature__title{margin:0;font-weight:600;font-size:var(--rn-text-sm);overflow-wrap:anywhere}
/* 侧边栏选中卡的标签页块：空间窄，与上面的批注行留一条虚线分开 */
.rn-tabswap{margin-top:10px;padding-top:10px;border-top:1px dashed var(--rn-rule)}
/* 阅读器右栏「现在显示 / 写入之后」两行对照（原型 reader.html 的 titleswap）：
   两行上下叠，写入那行用品牌红左边条标出来，一眼看出会被换成什么 */
.rn-titleswap{display:grid;gap:8px;margin:8px 0 0}
.rn-titleswap > div{display:grid;gap:2px}
.rn-titleswap dt{color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-titleswap dd{margin:0;font-size:var(--rn-text-sm);overflow-wrap:anywhere}
.rn-titleswap dd[data-tab-now]{color:var(--rn-ink-2)}
.rn-titleswap dd.is-write{padding-left:8px;border-left:3px solid var(--rn-brand);font-weight:600;color:var(--rn-ink)}
/* 阅读器顶栏的面包屑（原型 reader.html 顶栏那条）：领域 / 方向 / 账号 / 这一篇。
   前三段可点（回管理页 / 进账号主页），最后一段是当前页，只读 */
.rn-crumb{display:flex;flex-wrap:wrap;align-items:center;gap:2px;min-width:0;
  color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-crumb button{border:0;background:none;padding:0;color:inherit;font:inherit;cursor:pointer}
.rn-crumb button:hover{color:var(--rn-ink);text-decoration:underline}
.rn-crumb__sep{color:var(--rn-rule-strong)}
.rn-crumb__here{color:var(--rn-ink-2);max-width:38ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rn-detail{margin:12px 4px 0;padding:12px;border:1px solid var(--rn-rule);border-radius:var(--rn-radius-card)}
.rn-detail__title{margin:0 0 6px;font-size:var(--rn-text-lg);font-weight:600}
.rn-detail__meta{margin:0 0 10px;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-detail__row{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
.rn-empty{margin:32px 8px;text-align:center;color:var(--rn-muted)}
.rn-empty__glyph{display:flex;justify-content:center;gap:6px;margin-bottom:12px}
.rn-empty__glyph span{width:10px;height:10px;border-radius:3px;background:var(--rn-paper-4,var(--rn-rule-strong))}
.rn-empty__title{margin:0 0 4px;color:var(--rn-ink);font-weight:600}
.rn-empty__lead{margin:0 auto;max-width:30ch;font-size:var(--rn-text-sm)}
.rn-foot{padding:10px 16px;border-top:1px solid var(--rn-rule);color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-card__badge{flex:none;padding:2px 8px;border-radius:var(--rn-radius-pill);font-size:var(--rn-text-xs)}
.rn-row{display:flex;align-items:center;gap:8px;padding:6px 4px;border-bottom:1px solid var(--rn-rule)}
.rn-row__name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rn-row__meta{color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-result{margin-top:8px}
.rn-hidden{display:none}
.rn-gridchip{position:fixed;z-index:2;pointer-events:auto;display:grid;place-items:center;
  width:32px;height:32px;padding:0;border:1px solid var(--rn-rule-strong);border-radius:var(--rn-radius-pill);
  background:var(--rn-paper);color:var(--rn-accent);font-weight:600;font-size:var(--rn-text-sm);
  box-shadow:var(--rn-shadow-fab);transition:background-color .15s ease}
.rn-gridchip:hover{background:var(--rn-accent-soft);border-color:var(--rn-accent)}
/* 已收进的卡片：角标变实色对勾（原型 .gcard__save.is-on），再点只给回执 */
.rn-gridchip.is-on{background:var(--rn-accent);border-color:var(--rn-accent);color:var(--rn-accent-ink)}

/* ---- LRU 底栏（M7） ---- */
.rn-lru{display:flex;align-items:center;gap:10px;padding:8px 16px;border-top:1px solid var(--rn-rule);
  font-size:var(--rn-text-xs);color:var(--rn-muted)}
.rn-lru__meter{flex:1;min-width:0;height:4px;border-radius:2px;background:var(--rn-paper-3);overflow:hidden}
.rn-lru__meter span{display:block;height:100%;border-radius:2px;background:var(--rn-brand)}
.rn-lru__meter.is-full span{background:var(--rn-error)}
.rn-lru__label{flex:none;white-space:nowrap}
.rn-lru .rn-btn{flex:none}

/* ---- 独立管理页（按 prototype/manager.html 重做）
 * 三栏：树（卡）/ 账号或分类（卡）/ 笔记（大标题 + 分段 + 封面网格）。
 * 每栏自己滚动、树与账号卡 sticky；左栏是两张卡（导航 + 最近收藏），
 * 不再是一条长条 —— 原型里「一个领域一块、一行一个方向」的层级感全靠这些卡与导轨。 */
.rn-mgr-page{min-height:100vh;background:var(--rn-canvas)}
.rn-mgr-page .rn-topbar{background:var(--rn-paper-3);min-height:56px;padding:8px 24px;gap:16px}
.rn-mgr-page .rn-wordmark{font-size:var(--rn-text-lg);letter-spacing:-.02em}
/* 管理页顶栏（v0.7）：字标、视图、搜索在左，一个推进动作 + 数据菜单 + 设置在右 */
.rn-mgr-top{gap:var(--rn-space-sm);background:var(--rn-paper)}
.rn-mgr-top__search{flex:0 1 30rem}
.rn-mgr-top__search input{border-radius:var(--rn-radius-pill)}
.rn-mgr-top__icon{width:32px;padding:0;display:grid;place-items:center;color:var(--rn-ink-2)}
.rn-mgr-menu{position:relative}
.rn-mgr-menu__list{position:absolute;right:0;top:calc(100% + 6px);z-index:20;display:grid;min-width:200px;padding:var(--rn-space-2xs);
  border:1px solid var(--rn-rule);border-radius:var(--rn-radius-input);background:var(--rn-paper);box-shadow:var(--rn-shadow-menu)}
.rn-mgr-menu__item{display:flex;align-items:center;min-height:32px;padding:0 var(--rn-space-sm);border:0;border-radius:var(--rn-radius-row);
  background:transparent;color:var(--rn-ink-2);font-size:var(--rn-text-sm);text-align:left;cursor:pointer}
.rn-mgr-menu__item:hover,.rn-mgr-menu__item:focus-visible{background:var(--rn-paper-2);color:var(--rn-ink)}
.rn-mgr-menu__item--danger{color:var(--rn-error)}
.rn-mgr-menu__item--danger:hover{background:var(--rn-error-soft);color:var(--rn-error)}
.rn-mgr-menu__sep{height:1px;margin:var(--rn-space-2xs) var(--rn-space-xs);background:var(--rn-rule)}
.rn-mgr-sub{padding:var(--rn-space-2xs) var(--rn-space-lg);border-bottom:1px solid var(--rn-rule);background:var(--rn-paper-2)}
/* 方案 B（2026-11-27）：树 | 笔记网格（主角）| 右侧检查器（账号 / 分类 / 这条笔记） */
.rn-mgr{display:grid;grid-template-columns:minmax(280px,320px) minmax(440px,1fr) minmax(300px,360px);
  gap:24px;align-items:start;max-width:2400px;margin:0 auto;padding:20px 24px 40px;
  background:transparent;color:var(--rn-ink)}
/* 用户拖过分隔条之后（2026-11-23）：宽度改由 CSS 变量定，第三栏吃剩下的。
   分隔条自己占一格 10px，热区就在这一格里，不额外吃排版空隙。 */
.rn-mgr--sized{grid-template-columns:var(--rn-col-tree) 10px minmax(360px,1fr) 10px var(--rn-col-account);
  gap:0}
.rn-split{position:relative;align-self:stretch;width:10px;cursor:col-resize;
  border:0;background:transparent;touch-action:none}
.rn-split::before{content:"";position:absolute;top:8px;bottom:8px;left:50%;width:1px;
  transform:translateX(-50%);background:var(--rn-rule);transition:background .15s ease,width .15s ease}
.rn-split:hover::before,.rn-split:focus-visible::before,.rn-split.is-dragging::before{
  width:3px;background:var(--rn-brand);border-radius:2px}
.rn-split:focus-visible{outline:2px solid var(--rn-accent);outline-offset:2px;border-radius:4px}
.rn-split__grip{position:absolute;top:50%;left:50%;width:14px;height:28px;transform:translate(-50%,-50%);
  border-radius:var(--rn-radius-pill);background:var(--rn-paper);border:1px solid var(--rn-rule);
  opacity:0;transition:opacity .15s ease}
.rn-split:hover .rn-split__grip,.rn-split:focus-visible .rn-split__grip{opacity:1}
.rn-resizing{cursor:col-resize;user-select:none}
.rn-mgr__tree{display:grid;gap:16px;align-content:start;min-width:0;
  position:sticky;top:20px;max-height:calc(100vh - 40px);overflow-y:auto;
  scrollbar-width:thin;padding:2px 4px 12px 2px}
.rn-mgr__account{min-width:0;padding:24px;border:1px solid var(--rn-rule);
  border-radius:var(--rn-radius-panel);background:var(--rn-paper-2);
  position:sticky;top:20px;max-height:calc(100vh - 40px);overflow-y:auto}
.rn-mgr__notes{min-width:0;padding:0 0 48px}
/* 检查器里的「这条笔记」：和账号卡同一只盒子；主按钮在标题下，归档 / 删除在底部 */
.rn-inspnote{min-width:0;display:flex;flex-direction:column;gap:var(--rn-space-md);padding:var(--rn-space-lg);
  border:1px solid var(--rn-rule);border-radius:var(--rn-radius-panel);background:var(--rn-paper-2);
  position:sticky;top:20px;max-height:calc(100vh - 40px);overflow-y:auto}
.rn-inspnote__back{align-self:flex-start;margin:calc(var(--rn-space-xs) * -1) 0 0 calc(var(--rn-space-xs) * -1)}
.rn-inspnote__head{display:grid;grid-template-columns:72px minmax(0,1fr);gap:var(--rn-space-md);align-items:start}
.rn-inspnote__cover{width:72px;aspect-ratio:3/4;object-fit:cover;border-radius:var(--rn-radius-input);background:var(--rn-paper-3)}
.rn-inspnote__cover--blank{display:grid;place-items:center;color:var(--rn-accent);font-weight:600;background:var(--rn-accent-soft)}
.rn-inspnote__title{margin:0;font-size:var(--rn-text-lg);font-weight:600;line-height:1.35;overflow-wrap:anywhere}
.rn-inspnote__meta{margin:var(--rn-space-2xs) 0 0;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-inspnote__tab{margin:0;font-size:var(--rn-text-sm);font-weight:500;overflow-wrap:anywhere}
.rn-inspnote__foot{display:flex;align-items:center;margin-top:auto;padding-top:var(--rn-space-md);border-top:1px solid var(--rn-rule)}
.rn-profile__actions-gap{flex:1}
.rn-notecard.is-selected{outline:2px solid var(--rn-accent);outline-offset:2px}
/* 中栏原地读（2026-11-28 阅读并轨，prototype/screens/manager.css 的 readview）：
   这一条的原文坐在一张纸上；左边的树、右边的检查器都不动。 */
.rn-readview{display:grid;gap:var(--rn-space-md);min-width:0}
.rn-readview__bar{display:flex;align-items:center;justify-content:space-between;gap:var(--rn-space-sm)}
.rn-readview__back{margin-left:calc(var(--rn-space-xs) * -1)}
.rn-readview__index{margin:0;color:var(--rn-muted);font-size:var(--rn-text-xs);font-variant-numeric:tabular-nums}
.rn-readview__sheet{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:var(--rn-space-lg);align-items:start;
  padding:var(--rn-space-lg);border-radius:var(--rn-radius-panel);background:var(--rn-paper);box-shadow:var(--rn-shadow-card)}
.rn-readview__sheet--nocover{grid-template-columns:minmax(0,1fr)}
.rn-readview__media{position:sticky;top:var(--rn-space-lg)}
.rn-readview__cover{display:block;width:100%;aspect-ratio:3/4;max-height:calc(100vh - 220px);object-fit:cover;
  border-radius:var(--rn-radius-card);background:var(--rn-paper-3)}
.rn-readview__text{min-width:0;max-width:34em}
.rn-readview__head{display:flex;align-items:center;gap:var(--rn-space-md)}
.rn-readview__tile{display:grid;flex-shrink:0;place-items:center;width:3.5rem;aspect-ratio:1;border-radius:var(--rn-radius-row);
  background:var(--rn-accent-soft);color:var(--rn-accent);font-size:var(--rn-text-lg);font-weight:600;line-height:1}
.rn-readview__title{margin:0;font-size:1.4375rem;font-weight:600;line-height:1.3;overflow-wrap:anywhere}
.rn-readview__title:focus{outline:none}
.rn-readview__byline{display:flex;align-items:center;flex-wrap:wrap;gap:var(--rn-space-xs);margin:var(--rn-space-sm) 0 0}
.rn-readview__owner{color:var(--rn-ink);font-size:var(--rn-text-sm);font-weight:500}
.rn-readview__meta{color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-readview__body{margin:var(--rn-space-lg) 0 0;color:var(--rn-ink);font-size:var(--rn-text-md);line-height:1.85;
  white-space:pre-line;overflow-wrap:anywhere}
.rn-readview__body--missing{padding:var(--rn-space-sm) var(--rn-space-md);border-radius:var(--rn-radius-row);
  background:var(--rn-paper-2);color:var(--rn-muted)}
/* 「记个笔记」划的那一段引文：和我的批注分开摆，左边一道朱线 */
.rn-readview__quote{margin:var(--rn-space-md) 0 0;padding:var(--rn-space-sm) var(--rn-space-md);
  border-left:2px solid var(--rn-accent);background:var(--rn-paper-2);border-radius:0 var(--rn-radius-row) var(--rn-radius-row) 0;
  color:var(--rn-ink-2);font-size:var(--rn-text-sm);line-height:1.7;white-space:pre-line;overflow-wrap:anywhere}
.rn-readview__quote-label{display:block;margin-bottom:2px;color:var(--rn-muted);font-size:var(--rn-text-2xs)}
.rn-readview__tags{margin-top:var(--rn-space-md)}
.rn-readview__pager{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:var(--rn-space-md)}
.rn-readview__page{justify-self:start;max-width:100%;min-width:0}
.rn-readview__page--next{justify-self:end}
.rn-readview__page:disabled{opacity:1;border-style:dashed;color:var(--rn-muted);background:var(--rn-paper-2);cursor:not-allowed}
.rn-readview__pagelabel{flex-shrink:0;color:var(--rn-muted)}
.rn-readview__pagetitle{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rn-readview__keys{margin:0;color:var(--rn-muted);font-size:var(--rn-text-xs);white-space:nowrap}
.rn-readview__keys kbd{padding:0 var(--rn-space-2xs);border:1px solid var(--rn-rule-strong);border-radius:var(--rn-space-2xs);font:inherit}
@media (max-width:87.5rem){
  .rn-readview__sheet{grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:var(--rn-space-md);padding:var(--rn-space-md)}
}
@media (max-width:68.75rem){
  .rn-readview__sheet{grid-template-columns:minmax(0,1fr)}
  .rn-readview__media{position:static;max-width:20rem}
}
@media (max-width:47.5rem){
  .rn-readview__pager{grid-template-columns:minmax(0,1fr)}
  .rn-readview__keys{display:none}
  .rn-readview__page,.rn-readview__page--next{justify-self:stretch}
}
/* 检查器归档 / 删除的「撤销」回执：右下角，不盖住刚点过的按钮 */
.rn-mgr-page .rn-toast{bottom:24px}
/* 宽屏工作台 = 定高 pane（原型 manager.css 同款架构，2026-11-28 收敛）：
   页面本身不滚；三栏是贴边 rail（树吸附在屏幕左侧、通高），各自内部滚。
   行高锁 minmax(0,1fr)，pane 本体用块级布局 —— 内容永远自然撑开滚动条，
   不会被 grid 高度压力压进卡片里（第一版树滚轮消失的根因）。
   「点账号」「点笔记」「读着翻页」之间树的位置永远一致（用户反馈的树跳动根治在这里）。 */
@media (min-width:87.5rem){
  .rn-mgr-page{height:100vh;overflow:hidden}
  .rn-mgr-page > .rn-topbar,.rn-mgr-page > .rn-toolbar,.rn-mgr-page > .rn-notice,
  .rn-mgr-page > .rn-lru,.rn-mgr-page > .rn-foot{flex:none}
  .rn-mgr-page .rn-mgr{flex:1;min-height:0;align-items:stretch;overflow:hidden;
    grid-template-rows:minmax(0,1fr);padding:0;gap:0;max-width:none;margin:0}
  .rn-mgr-page .rn-inbox{flex:1;min-height:0;overflow-y:auto}
  .rn-mgr-page .rn-mgr__tree{position:static;max-height:none;display:block;overflow-y:auto;overscroll-behavior:contain;
    padding:12px 12px 16px;border-right:1px solid var(--rn-rule);border-radius:0;background:var(--rn-paper-2)}
  .rn-mgr-page .rn-mgr__tree > * + *{margin-top:16px}
  .rn-mgr-page .rn-mgr__notes{position:static;max-height:none;min-height:0;overflow-y:auto;overscroll-behavior:contain;
    padding:16px 24px 24px}
  .rn-mgr-page .rn-mgr__account{position:static;max-height:none;min-height:0;overflow-y:auto;overscroll-behavior:contain;
    border:0;border-left:1px solid var(--rn-rule);border-radius:0}
  .rn-mgr-page .rn-mgr > .rn-inspnote{position:static;max-height:none;min-height:0;display:block;overflow-y:auto;overscroll-behavior:contain;
    border:0;border-left:1px solid var(--rn-rule);border-radius:0}
  .rn-mgr-page .rn-mgr > .rn-inspnote > * + *{margin-top:var(--rn-space-md)}
}
.rn-mgr__head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
  margin:0 0 8px;padding:0 4px}
.rn-mgr__head h2{margin:0;font-size:var(--rn-text-sm);font-weight:600}
.rn-mgr__head h1{margin:0;font-size:var(--rn-text-xl);font-weight:600}
.rn-mgr__head span{color:var(--rn-muted);font-size:var(--rn-text-xs)}
@media (max-width:87.5rem){
  .rn-mgr,.rn-mgr--sized{grid-template-columns:minmax(280px,320px) minmax(0,1fr);
    grid-template-areas:"tree notes" "insp insp";align-items:start;gap:24px}
  .rn-mgr__tree{grid-area:tree}
  .rn-mgr__notes{grid-area:notes;padding-bottom:24px}
  .rn-mgr__account,.rn-inspnote{grid-area:insp;position:static;max-height:none}
  .rn-mgr .rn-split{display:none}
}
@media (max-width:60rem){
  .rn-mgr,.rn-mgr--sized{grid-template-columns:minmax(0,1fr);grid-template-areas:"tree" "notes" "insp";padding:16px}
  .rn-mgr__tree{position:static;max-height:none;overflow:visible}
}

/* ---- 左栏的两张卡：内容导航 / 最近收藏 ---- */
.rn-panel{border:1px solid var(--rn-rule);border-radius:var(--rn-radius-card);background:var(--rn-paper)}
.rn-nav{padding:0;overflow:hidden}
/* 树头一行装下标题与计数（原型 navigator__head）：标题不折行，计数在后、多了才换行 */
.rn-nav__head{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;padding:14px 14px 0}
.rn-nav__title{margin:0;font-size:var(--rn-text-md);font-weight:600;line-height:1.4;white-space:nowrap}
.rn-nav__summary{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 6px;margin:0;
  color:var(--rn-muted);font-size:var(--rn-text-xs);font-variant-numeric:tabular-nums}
.rn-nav__summary strong{color:var(--rn-ink-2);font-weight:600}
.rn-nav__summary span::before{content:"·";margin-right:6px;color:var(--rn-rule-strong)}
/* 工具行：四个 32px 按钮一行，改看法的靠右（原型 navigator__tools 同一条排法） */
.rn-nav__tools{display:flex;align-items:center;gap:4px;padding:10px 12px;
  border-bottom:1px solid var(--rn-rule)}
.rn-nav__tools-gap{flex:1 1 auto}
.rn-nav__foot{display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:8px 14px;border-top:1px solid var(--rn-rule);color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-nav__foot-live{display:inline-flex;align-items:center;gap:6px}
.rn-live-dot{display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--rn-success)}
.rn-nav__new{display:grid;gap:6px;margin:0 12px 10px;padding:10px;border:1px dashed var(--rn-rule-strong);
  border-radius:var(--rn-radius-input)}
.rn-nav__new-row{display:flex;gap:6px;align-items:center}
.rn-nav__new-row .rn-input{min-width:0;flex:1;min-height:32px;font-size:var(--rn-text-xs)}
.rn-nav__new-row .rn-btn{flex:none;white-space:nowrap}

/* ---- 树：每级一条导轨 + 一个肘线；领域是一块色带，账号的笔记是一口浅井 ---- */
/* 2026-11-24 修：边栏（侧边栏 / 收藏面板）的树也走 .rn-tree，但上面那条通用的
   box-sizing 规则与基础 .rn-tree 不带 list-style，浏览器默认盘符就漏了出来 ——
   真机截图里每一层左边都挂着一个 ○ / ▪，看着像树坏了。这里把基础树的盘符与缩进
   一起归零，工作台的 .rn-nav 版本随后再叠加各层导轨。 */
.rn-tree > li{list-style:none}
.rn-tree ul{list-style:none;margin:0;padding:0}
.rn-nav .rn-tree{padding:2px 4px 4px;list-style:none;margin:0}
.rn-nav .rn-tree > li{list-style:none}
.rn-nav .rn-tree > li + li{margin-top:8px;padding-top:8px;border-top:1px solid var(--rn-rule)}
.rn-nav .rn-tree ul{margin:0 0 0 12px;padding:0 0 0 12px;border-left:1px solid var(--rn-rule-strong);
  list-style:none}
.rn-nav .rn-tree ul > li{position:relative}
.rn-nav .rn-tree ul > li + li{margin-top:2px}
.rn-nav .rn-tree ul > li::before{content:"";position:absolute;top:22px;left:-12px;width:8px;height:1px;
  background:var(--rn-rule-strong)}
.rn-nav .rn-node{position:relative;display:flex;align-items:center;gap:4px;width:100%;
  min-height:44px;padding:0;border:0;border-radius:var(--rn-radius-row);
  background:transparent;color:var(--rn-ink);text-align:left;font-size:var(--rn-text-md)}
.rn-nav .rn-node + .rn-node{margin-top:2px}
.rn-nav .rn-node:hover{background:var(--rn-paper-2)}
.rn-nav .rn-node.is-selected{background:var(--rn-accent-soft);box-shadow:inset 3px 0 var(--rn-brand)}
.rn-nav .rn-node.is-selected .rn-node__name{font-weight:600;color:var(--rn-ink)}
.rn-nav .rn-node--domain{min-height:52px;background:var(--rn-paper-2);box-shadow:0 1px 0 var(--rn-rule);
  padding-left:2px;margin-top:4px}
.rn-nav .rn-tree > li:first-child > .rn-node--domain{margin-top:0}
.rn-nav .rn-node--domain:hover{background:var(--rn-paper-3)}
.rn-nav .rn-node--domain.is-selected{background:var(--rn-accent-soft)}
.rn-nav .rn-node--direction{min-height:52px}
.rn-nav .rn-node--account{min-height:48px}
.rn-nav .rn-tree .rn-node--account + ul{margin:2px 0 6px 12px;padding:4px 0 6px;
  border:1px solid var(--rn-rule);border-left:2px solid var(--rn-rule-strong);
  border-radius:var(--rn-radius-row);background:var(--rn-paper-2)}
.rn-nav .rn-tree .rn-node--account + ul > li::before{display:none}
.rn-nav .rn-tree .rn-node--account + ul .rn-node:hover{background:var(--rn-paper-3)}
.rn-nav .rn-node__twisty{display:inline-flex;align-items:center;justify-content:center;
  width:24px;height:24px;flex:none;margin-left:2px;padding:0;border:0;border-radius:4px;
  background:transparent;color:var(--rn-muted);font-size:10px;line-height:1;cursor:pointer}
.rn-nav .rn-node__twisty:hover{background:var(--rn-paper-4);color:var(--rn-ink)}
.rn-nav .rn-node__main{display:flex;align-items:center;gap:8px;flex:1 1 auto;min-width:0;
  min-height:44px;padding:4px 8px 4px 0;border:0;border-radius:var(--rn-radius-row);
  background:transparent;color:inherit;text-align:left;cursor:pointer}
.rn-nav .rn-node__body{display:flex;flex-direction:column;justify-content:center;flex:1 1 auto;min-width:0}
.rn-nav .rn-node__titleline{display:flex;align-items:baseline;gap:8px;min-width:0}
.rn-nav .rn-node__name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  font-size:var(--rn-text-md);font-weight:500;line-height:1.4;color:var(--rn-ink)}
.rn-nav .rn-node--domain .rn-node__name{font-size:var(--rn-text-lg);font-weight:600}
.rn-nav .rn-node--direction .rn-node__name{color:var(--rn-ink-2)}
.rn-nav .rn-node--note .rn-node__name{font-size:var(--rn-text-sm);font-weight:400;color:var(--rn-ink-2)}
.rn-nav .rn-node__badge{flex:none;padding:0 8px;border-radius:var(--rn-radius-pill);
  background:var(--rn-paper-3);color:var(--rn-muted);font-size:var(--rn-text-xs);line-height:1.6;
  font-variant-numeric:tabular-nums;white-space:nowrap}
.rn-nav .rn-node__badge--live{background:var(--rn-accent-soft);color:var(--rn-accent)}
.rn-nav .rn-node__preview{display:flex;align-items:center;gap:6px;min-width:0;margin-top:1px}
.rn-nav .rn-node__preview-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  color:var(--rn-muted);font-size:var(--rn-text-xs);line-height:1.4}
.rn-nav .rn-node--domain .rn-node__preview{display:none}
.rn-nav .rn-node__dot{width:28px;height:28px;flex:none;display:grid;place-items:center;border-radius:50%;
  background:var(--rn-paper-3);color:var(--rn-ink-2);font-size:var(--rn-text-sm);font-weight:600}
.rn-nav .rn-node--account .rn-node__dot{background:var(--rn-accent-soft);color:var(--rn-accent)}
.rn-nav .rn-node__thumb{width:26px;height:34px;flex:none;display:grid;place-items:center;border-radius:4px;
  background:var(--rn-paper-3);color:var(--rn-muted);font-size:var(--rn-text-xs);font-weight:600;overflow:hidden;border:1px solid var(--rn-rule)}
.rn-nav .rn-node__thumb img{width:100%;height:100%;object-fit:cover;display:block}
.rn-nav .rn-node--note{padding-left:2px;text-decoration:none}
.rn-nav .rn-node--note .rn-node__main{min-height:44px;gap:8px}
.rn-nav .rn-node__open{flex:none;margin-right:8px;color:var(--rn-muted);font-size:var(--rn-text-xs);
  opacity:0;transition:opacity .15s ease}
.rn-nav .rn-node--note:hover .rn-node__open,
.rn-nav .rn-node--note:focus-within .rn-node__open{opacity:1}
.rn-nav .rn-node__edit{width:22px;height:22px;flex:none;margin-right:6px;border:0;border-radius:4px;
  background:transparent;color:var(--rn-muted);font-size:var(--rn-text-xs);opacity:0}
.rn-nav .rn-node:hover .rn-node__edit,.rn-nav .rn-node:focus-within .rn-node__edit{opacity:1}
.rn-nav .rn-node__edit:hover{background:var(--rn-paper-4);color:var(--rn-ink)}
.rn-nav .rn-node__folded{flex:none;color:var(--rn-muted);font-size:var(--rn-text-xs)}

/* ---- 整理模式 / 多选（原型「整理树」+ 多选条）----
 * 整理模式下点一下就是勾选；被勾的行用 is-multi 画左侧品牌色条，
 * 与「当前选中」的 is-selected 分开 —— 一个是「正在看」，一个是「准备一起处理」。 */
.rn-nav .rn-node.is-multi{background:var(--rn-accent-soft);box-shadow:inset 3px 0 var(--rn-accent)}
.rn-nav .rn-node.is-multi.is-selected{box-shadow:inset 3px 0 var(--rn-brand)}
.rn-nav .rn-tree[aria-multiselectable="true"]{user-select:none}
/* 快速添加账号：工具行展开的内联面板（原型「添加账号」对话框的内联版），不常驻占位 */
.rn-quickadd{margin:0;padding:12px;border-bottom:1px solid var(--rn-rule);background:var(--rn-paper-2)}
.rn-quickadd__row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,120px) auto;gap:6px;align-items:center}
.rn-quickadd__row .rn-input{min-height:32px;font-size:var(--rn-text-xs)}
.rn-quickadd__row .rn-btn{white-space:nowrap}
.rn-quickadd__hint{margin:8px 0 0;color:var(--rn-muted);font-size:var(--rn-text-xs);line-height:1.5}

/* ---- 右键菜单（原型 .menu--float）---- */
.rn-menu{position:fixed;z-index:50;min-width:168px;padding:4px;border:1px solid var(--rn-rule-strong);
  border-radius:var(--rn-radius-card);background:var(--rn-paper);box-shadow:var(--rn-shadow-float)}
.rn-menu__item{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;
  padding:7px 10px;border:0;border-radius:var(--rn-radius-row);background:transparent;
  color:var(--rn-ink);font-size:var(--rn-text-sm);text-align:left}
.rn-menu__item:hover:not(:disabled){background:var(--rn-paper-3)}
.rn-menu__item:disabled{color:var(--rn-muted);cursor:default}
.rn-menu__item--danger{color:var(--rn-error)}
.rn-menu__key{color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-menu__sep{height:1px;margin:4px 6px;background:var(--rn-rule)}

/* ---- 多选条（浮在页面底部，原型 .bulkbar）---- */
.rn-bulkbar--float{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:45;
  display:flex;align-items:center;gap:8px;flex-wrap:wrap;max-width:calc(100vw - 32px);
  padding:10px 14px;border:1px solid var(--rn-accent);border-radius:var(--rn-radius-pill);
  background:var(--rn-paper);box-shadow:var(--rn-shadow-float)}
.rn-bulkbar--float .rn-btn{background:var(--rn-paper-2)}
/* 整理模式刚开、还一个没点：条也在（原型同一句文案），但退成浅色提示，别抢注意力 */
.rn-bulkbar--float.rn-bulkbar--hint{border-color:var(--rn-rule-strong);box-shadow:none;color:var(--rn-muted)}
.rn-bulkbar--float.rn-bulkbar--hint [data-bulk-count]{color:var(--rn-muted);font-weight:500}
/* 「在右侧打开」定位到的那张卡：闪一下描边，两秒后自己收掉 */
.rn-notecard.is-revealed{outline:2px solid var(--rn-accent);outline-offset:2px}
/* 已归档的笔记在树行里变灰、名字后带「· 已归档」（原型 .node--archived） */
.rn-nav .rn-node--note.is-archived .rn-node__name,
.rn-nav .rn-node--note.is-archived .rn-node__preview{color:var(--rn-muted)}

/* ---- 归档：网格里给个角标，卡片仍可点开读 ---- */
.rn-notecard__archived{position:absolute;left:10px;top:10px;z-index:1;padding:1px 6px;border-radius:var(--rn-radius-pill);
  background:var(--rn-paper);color:var(--rn-muted);font-size:var(--rn-text-xs);border:1px solid var(--rn-rule-strong)}
.rn-notecard.is-archived .rn-notecard__cover{opacity:.72}

/* ---- 最近收藏卡 ---- */
.rn-recents{padding:12px;background:var(--rn-paper-2)}
.rn-recents__head{display:flex;align-items:center;justify-content:space-between;margin:0 0 12px}
.rn-recents__head h2{margin:0;font-size:var(--rn-text-md);font-weight:600}
.rn-recents__head button{border:0;background:transparent;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-recents__head button:hover{color:var(--rn-ink);text-decoration:underline}
.rn-recents__list{display:grid;gap:4px;margin:0;padding:0;list-style:none}
.rn-recents__item{display:grid;grid-template-columns:34px minmax(0,1fr);align-items:center;gap:8px;
  width:100%;padding:4px;border:0;border-radius:var(--rn-radius-row);background:transparent;text-align:left}
.rn-recents__item:hover{background:var(--rn-paper-3)}
.rn-recents__thumb{width:34px;height:44px;border-radius:6px;display:grid;place-items:center;
  background:var(--rn-paper-3);color:var(--rn-muted);font-size:var(--rn-text-xs);font-weight:600;overflow:hidden;border:1px solid var(--rn-rule)}
.rn-recents__thumb img{width:100%;height:100%;object-fit:cover;display:block}
.rn-recents__copy{min-width:0;display:grid}
.rn-recents__title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  color:var(--rn-ink);font-size:var(--rn-text-sm)}
.rn-recents__meta{margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  color:var(--rn-muted);font-size:var(--rn-text-xs)}

/* ---- 右栏：路径 + 大标题 + 说明 + 分段 + 封面网格 ---- */
.rn-notes__context{margin:0 0 8px;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-notes__title{margin:0;font-size:1.4375rem;font-weight:600;line-height:1.25;letter-spacing:-.02em}
.rn-notes__hint{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;margin:8px 0 12px;
  color:var(--rn-muted);font-size:var(--rn-text-sm)}
.rn-notes__hint [data-notes-count]{flex:none;display:inline-flex;align-items:center;min-height:22px;
  padding:0 8px;border-radius:var(--rn-radius-pill);background:var(--rn-paper-3);
  color:var(--rn-ink-2);font-size:var(--rn-text-xs);font-variant-numeric:tabular-nums}
.rn-tagrow{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
.rn-tagrow .rn-chip{min-height:28px;background:var(--rn-paper-2);color:var(--rn-ink-2)}
.rn-tagrow .rn-chip--clear{border-style:dashed;background:transparent;color:var(--rn-muted)}
.rn-seg--notes{display:inline-flex;gap:4px;padding:4px;border-radius:var(--rn-radius-input);
  background:var(--rn-paper-3);margin-bottom:16px}
.rn-seg--notes button{min-height:32px;padding:0 12px;border:0;border-radius:var(--rn-radius-pill);
  background:transparent;color:var(--rn-ink-2);font-size:var(--rn-text-sm);white-space:nowrap}
.rn-seg--notes button:hover{color:var(--rn-ink)}
.rn-seg--notes button.is-on{background:var(--rn-paper);color:var(--rn-ink);
  box-shadow:0 1px 2px oklch(20% .01 285 / .06)}
.rn-notecards{display:grid;grid-template-columns:repeat(auto-fill,minmax(172px,1fr));gap:16px}
.rn-notecard{position:relative;display:flex;flex-direction:column;min-width:0;padding:0;border:0;
  background:transparent;color:inherit;text-align:left;cursor:pointer}
.rn-notecard__cover{position:relative;display:grid;place-items:center;width:100%;aspect-ratio:3/4;
  overflow:hidden;border-radius:var(--rn-radius-card);
  background:oklch(94% .03 var(--rn-hue,285));
  outline:1px solid oklch(88% .02 var(--rn-hue,285));outline-offset:-1px}
.rn-notecard__cover img{position:absolute;inset:0;z-index:0;width:100%;height:100%;object-fit:cover;display:block}
.rn-notecard__cover::after{content:"";position:absolute;inset:0;
  background:linear-gradient(165deg,oklch(99% .01 var(--rn-hue,285) / .75),transparent 55%)}
.rn-notecard__glyph{position:relative;z-index:1;display:grid;place-items:center;width:56px;height:56px;
  border-radius:50%;background:var(--rn-paper);color:oklch(45% .09 var(--rn-hue,285));
  font-size:1.375rem;font-weight:600}
.rn-notecard__path{position:absolute;left:10px;right:10px;bottom:10px;z-index:1;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  color:oklch(40% .06 var(--rn-hue,285));font-size:var(--rn-text-xs)}
.rn-notecard__star{position:absolute;top:8px;right:8px;z-index:1;width:24px;height:24px;
  display:grid;place-items:center;border-radius:50%;background:var(--rn-paper);color:var(--rn-brand);
  font-size:var(--rn-text-xs)}
.rn-notecard:hover .rn-notecard__cover{outline-color:var(--rn-rule-strong)}
.rn-notecard.is-selected .rn-notecard__cover{outline:2px solid var(--rn-accent);outline-offset:-2px}
.rn-notecard__title{margin:8px 0 0;font-size:var(--rn-text-md);font-weight:500;line-height:1.45;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.rn-notecard__meta{display:flex;align-items:center;gap:8px;margin:4px 0 0;color:var(--rn-muted);
  font-size:var(--rn-text-xs)}
.rn-notecard__meta > span:last-child{margin-left:auto;flex:none}
.rn-notecard__tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}
.rn-tag{display:inline-flex;align-items:center;min-height:22px;padding:0 8px;border-radius:var(--rn-radius-pill);
  background:var(--rn-accent-soft);color:var(--rn-accent);font-size:var(--rn-text-xs)}
.rn-notecard__acts{position:absolute;top:8px;left:8px;z-index:2;display:flex;gap:4px;
  opacity:0;transition:opacity .15s ease}
.rn-notecard:hover .rn-notecard__acts,.rn-notecard:focus-within .rn-notecard__acts{opacity:1}
.rn-notecard__acts .rn-btn{min-height:26px;padding:0 8px;font-size:var(--rn-text-xs);
  background:var(--rn-paper);border-color:var(--rn-rule-strong)}
.rn-notes__empty{margin-top:24px;padding:24px;border:1px dashed var(--rn-rule-strong);
  border-radius:var(--rn-radius-card);color:var(--rn-ink-2);font-size:var(--rn-text-md);line-height:1.6}
.rn-notes__foot{margin:16px 0 0;padding-top:12px;border-top:1px solid var(--rn-rule);
  color:var(--rn-muted);font-size:var(--rn-text-xs)}

/* ---- 中栏：账号卡 / 分类概览 ---- */
.rn-profile{display:grid;grid-template-columns:88px minmax(0,1fr);gap:16px 24px;align-items:start}
.rn-profile__id{min-width:0}
.rn-profile__path{margin:0 0 8px;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-profile__name{margin:0;font-size:var(--rn-text-xl);font-weight:600;line-height:1.25;
  letter-spacing:-.02em;overflow-wrap:anywhere}
.rn-profile__meta{margin:8px 0 0;color:var(--rn-muted);font-size:var(--rn-text-sm)}
.rn-profile__meta--facts{margin-top:4px;font-size:var(--rn-text-xs)}
.rn-profile__bio{margin:6px 0 0;color:var(--rn-ink-2);font-size:var(--rn-text-sm);line-height:1.6}
.rn-profile__actions--lead{margin-top:10px}
.rn-panel__cover{display:block;width:100%;max-width:220px;aspect-ratio:3/4;object-fit:cover;
  margin:12px 0 0;border-radius:var(--rn-radius-card);border:1px solid var(--rn-rule);
  background:var(--rn-paper-3)}
.rn-avatar--sm{width:22px;height:22px}
.rn-avatar--lg{width:44px;height:44px}
.rn-avatar--xl{width:88px;height:88px}
.rn-profile__tags{display:flex;flex-wrap:wrap;gap:8px;grid-column:1 / -1;margin-top:4px}
.rn-profile__actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.rn-profile__actions .rn-btn{flex:none}
.rn-profile__actions .rn-btn--danger{margin-left:auto}
.rn-avatar-fallback--xl{width:88px;height:88px;font-size:1.75rem}
.rn-scopecard{display:grid;gap:12px}
.rn-scopecard__kicker{margin:0;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-scopecard__list{display:grid;gap:6px;margin:0;padding:0;list-style:none}
.rn-scopecard__row{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;
  border-radius:var(--rn-radius-row);background:transparent;text-align:left;font-size:var(--rn-text-sm)}
.rn-scopecard__row:hover{background:var(--rn-paper-2)}
.rn-scopecard__row b{margin-left:auto;color:var(--rn-muted);font-size:var(--rn-text-xs);font-weight:400}
.rn-avatar-fallback{display:inline-grid;place-items:center;width:28px;height:28px;flex:none;
  border-radius:50%;background:var(--rn-accent-soft);color:var(--rn-accent);font-weight:600;
  font-size:var(--rn-text-sm)}
.rn-avatar-fallback--lg{width:64px;height:64px;font-size:1.375rem}
.rn-avatar-fallback--inbox{width:44px;height:44px;font-size:1.125rem;margin:0 auto 8px;
  background:var(--rn-accent-soft);color:var(--rn-accent);border:1px solid var(--rn-rule)}
.rn-profile{display:flex;gap:12px;align-items:flex-start}
.rn-profile__id{min-width:0;flex:1}
.rn-profile__path{margin:0 0 2px;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-profile__name{margin:0 0 2px;font-size:var(--rn-text-lg);font-weight:600;overflow-wrap:anywhere}
.rn-facts{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;margin:12px 0 4px;
  border:1px solid var(--rn-rule);border-radius:var(--rn-radius-card);overflow:hidden;
  background:var(--rn-rule)}
.rn-facts__item{background:var(--rn-paper-2);padding:10px 8px;text-align:center}
.rn-facts__item b{display:block;font-size:var(--rn-text-md);color:var(--rn-ink)}
.rn-facts__item span{color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-facts-note{margin:6px 0 0;color:var(--rn-muted);font-size:var(--rn-text-xs)}
/* 主页那一行的平台数字（2026-11-23 用户要求）—— 与上面的本地事实**分成两块**：
   上面那三格是红笺自己数出来的，下面这块是平台写着、用户打开主页那一刻抄下来的快照。
   视觉上刻意用虚线分隔 + 一行小字说明时间，不让两套数字混成一套。 */
.rn-stats{margin-top:14px;padding-top:12px;border-top:1px dashed var(--rn-rule-strong)}
.rn-stats__head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:0 0 8px}
.rn-stats__title{margin:0;font-size:var(--rn-text-sm);font-weight:600}
.rn-stats__when{color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-stats__list{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;margin:0;padding:0;list-style:none;
  border:1px solid var(--rn-rule);border-radius:var(--rn-radius-card);overflow:hidden;background:var(--rn-rule)}
.rn-stats__item{background:var(--rn-paper-3);padding:10px 8px;text-align:center}
.rn-stats__item b{display:block;font-size:var(--rn-text-md);color:var(--rn-ink);font-variant-numeric:tabular-nums}
.rn-stats__item span{color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-stats__note{margin:8px 0 0;color:var(--rn-muted);font-size:var(--rn-text-xs);line-height:1.5}
.rn-stats__hint{margin:12px 0 0;padding-top:10px;border-top:1px dashed var(--rn-rule);
  color:var(--rn-muted);font-size:var(--rn-text-xs);line-height:1.5}
/* 树行尾的粉丝 / 关注：只在抄到过时出现，右对齐、不抢名字的宽度 */
.rn-node__stats{flex:none;margin-left:auto;padding-left:8px;color:var(--rn-muted);
  font-size:var(--rn-text-xs);font-variant-numeric:tabular-nums;white-space:nowrap;max-width:46%;
  overflow:hidden;text-overflow:ellipsis}
.rn-nav .rn-node--account.is-selected .rn-node__stats{color:var(--rn-accent)}
.rn-block{margin-top:14px;padding-top:12px;border-top:1px solid var(--rn-rule)}
.rn-block__head{margin:0 0 8px;font-size:var(--rn-text-sm);font-weight:600}
.rn-rename{display:flex;gap:6px;align-items:center;margin-top:8px}
.rn-rename .rn-input{min-width:0;flex:1}
.rn-rename .rn-btn{flex:none;white-space:nowrap}
.rn-filterbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 12px}
.rn-filterbar .rn-input{width:auto;min-width:0;flex:none}
.rn-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px}
.rn-card{display:flex;flex-direction:column;gap:6px;padding:12px;border:1px solid var(--rn-rule);
  border-radius:var(--rn-radius-card);background:var(--rn-paper);text-align:left;min-width:0}
.rn-card:hover{border-color:var(--rn-rule-strong);background:var(--rn-paper-2)}
.rn-card.is-selected{border-color:var(--rn-accent);box-shadow:0 0 0 1px var(--rn-accent) inset}
.rn-card__title{margin:0;font-weight:600;font-size:var(--rn-text-sm);line-height:1.5;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.rn-card__meta{margin:0;color:var(--rn-muted);font-size:var(--rn-text-xs);overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
.rn-card__tags{display:flex;flex-wrap:wrap;gap:4px;min-height:0}
.rn-card__note{margin:0;color:var(--rn-ink-2);font-size:var(--rn-text-xs);display:-webkit-box;
  -webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.rn-card__note::before{content:"批注 · ";color:var(--rn-muted)}
.rn-card__actions{display:flex;gap:6px;margin-top:2px;flex-wrap:wrap}
.rn-grid-end{margin:16px 4px 0;color:var(--rn-muted);font-size:var(--rn-text-xs);text-align:center}
/* ---- 收纳箱（2026-11-23 版式整改）
 * 卡片是**定高**的展示单位：类型徽标与勾选框钉在两角，中间竖排 头像 / 标题 / 元信息 /
 * 建议，按钮压在底部。高度一律相同，处置表单走浮层 —— 网格行永远不会被撑高，
 * 同一行的卡片也就不会漂在大片空白里。 */
.rn-inbox{display:block;padding:16px 20px 24px;max-height:calc(100vh - 106px);overflow-y:auto}
.rn-inbox__head{display:flex;align-items:center;gap:12px;padding:0 4px;margin-bottom:12px}
.rn-inbox__lead{display:flex;align-items:baseline;gap:10px;min-width:0;flex-wrap:wrap}
.rn-inbox__lead h2{margin:0;font-size:var(--rn-text-md);font-weight:600}
.rn-inbox__lead span{color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-inbox__tools{display:flex;align-items:center;gap:8px;margin-left:auto;flex:none}
.rn-inbox__foot{margin-top:12px}
/* 收纳箱网格的覆盖写在 .rn-grid 基础规则之后（同特异性靠顺序取胜），
   并加一级特异性双保险 —— 之前写在前面被 minmax(190px) 压回，卡片只有 218px。 */
.rn-grid--inbox{display:grid;grid-template-columns:repeat(auto-fill,minmax(268px,1fr));gap:12px;
  align-items:start}

.rn-card--inbox{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;
  min-height:212px;padding:14px 16px;text-align:center}
.rn-card--inbox.is-picked{border-color:var(--rn-accent);background:var(--rn-accent-soft)}
.rn-card--inbox .rn-card--inbox__badge{position:absolute;top:10px;left:10px;margin:0;
  padding:1px 8px;border-radius:var(--rn-radius-pill);font-size:var(--rn-text-xs);line-height:18px}
.rn-card--inbox__badge.rn-card__badge--note{background:var(--rn-accent-soft);color:var(--rn-accent)}
.rn-card--inbox__badge.rn-card__badge--profile{background:var(--rn-paper-3);color:var(--rn-ink-2)}
.rn-card--inbox__badge.rn-card__badge--page{background:transparent;border:1px solid var(--rn-rule-strong);color:var(--rn-muted)}
.rn-card--inbox .rn-inbox-check{position:absolute;top:12px;right:12px;margin:0}
.rn-avatar-fallback--inbox{width:44px;height:44px;font-size:1.125rem;margin-top:4px;
  background:var(--rn-accent-soft);color:var(--rn-accent);border:1px solid var(--rn-rule)}
.rn-card__cover--inbox{width:56px;height:74px;margin:4px auto 0;border-radius:8px;object-fit:cover;
  background:var(--rn-paper-3);border:1px solid var(--rn-rule)}
.rn-inbox__copy{display:grid;gap:2px;width:100%;min-width:0}
.rn-card--inbox .rn-card__title{min-height:2.9em;margin:0;font-size:var(--rn-text-sm);line-height:1.45;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.rn-card--inbox .rn-card__meta{text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rn-inbox__suggest{color:var(--rn-accent)}
.rn-inbox__actions{margin-top:auto;padding-top:8px;justify-content:center}
.rn-inbox__actions .rn-btn{min-height:30px}

/* ---- 浮层（收纳箱处置表单）：把长表单移出网格，行高不再被动撑开 ---- */
.rn-modal{position:fixed;inset:0;z-index:40;display:grid;place-items:center;padding:24px;
  background:oklch(20% .02 285 / .38)}
.rn-modal__panel{display:flex;flex-direction:column;width:min(520px,100%);
  max-height:calc(100vh - 48px);border:1px solid var(--rn-rule);border-radius:var(--rn-radius-panel);
  background:var(--rn-paper);box-shadow:var(--rn-shadow-float)}
.rn-modal__head{display:flex;align-items:flex-start;gap:10px;padding:16px 16px 12px;
  border-bottom:1px solid var(--rn-rule)}
.rn-modal__id{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.rn-modal__id > div{min-width:0}
.rn-modal__title{margin:0 0 2px;font-size:var(--rn-text-md);font-weight:600;overflow-wrap:anywhere}
.rn-modal__close{flex:none;width:28px;height:28px;border:0;border-radius:50%;background:var(--rn-paper-2);
  color:var(--rn-muted);font-size:var(--rn-text-sm);line-height:1}
.rn-modal__close:hover{background:var(--rn-paper-3);color:var(--rn-ink)}
.rn-modal__body{display:grid;gap:12px;padding:14px 16px;overflow-y:auto}
.rn-modal__foot{display:flex;align-items:center;gap:8px;justify-content:flex-end;
  padding:12px 16px;border-top:1px solid var(--rn-rule);background:var(--rn-paper);
  border-radius:0 0 var(--rn-radius-panel) var(--rn-radius-panel)}
.rn-modal__foot .rn-btn:last-child{margin-left:auto}
.rn-field{display:grid;gap:6px;min-width:0}
.rn-field__label{color:var(--rn-muted);font-size:var(--rn-text-xs);font-weight:600}
.rn-chip-input{width:120px;min-height:32px}

/* ---- 收纳箱多选条 ---- */
.rn-bulkbar{position:sticky;top:8px;z-index:5;display:flex;align-items:center;gap:8px;flex-wrap:wrap;
  margin:0 4px 12px;padding:10px 12px;border:1px solid var(--rn-accent);border-radius:var(--rn-radius-card);
  background:var(--rn-accent-soft)}
.rn-bulkbar [data-bulk-count]{font-weight:600;color:var(--rn-accent)}
.rn-bulkbar .rn-input{width:auto;min-width:180px}
.rn-inbox-check{width:16px;height:16px;margin:0 0 0 4px;accent-color:var(--rn-accent);flex:none;cursor:pointer}
.rn-context{margin:0 0 2px;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-context h1{margin:0 0 10px;font-size:var(--rn-text-xl);font-weight:600;color:var(--rn-ink)}

/* ---- 插件内阅读器（v0.7 按 prototype/reader.html + screens/reader.css 重做） ----
 * 白纸（别人的内容：封面 5 | 正文 7，底下翻页）+ 灰井（我的东西：批注 → 标签 → 归属/页签 → 归档/删除）。
 * 全屏只有一个实心按钮「打开原页」；没封面时不留大块空图，缩成标题旁 56px 的色签。 */
.rn-reader{display:grid;grid-template-columns:minmax(0,1fr) 22.5rem;gap:var(--rn-space-lg) 32px;align-items:start;
  max-width:1240px;margin:0 auto;padding:var(--rn-space-lg) var(--rn-space-lg) 48px}
.rn-reader__note{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);
  grid-template-areas:"media text" "pager pager";gap:0 32px;align-items:start;min-width:0;
  padding:var(--rn-space-lg);border-radius:var(--rn-radius-panel);background:var(--rn-paper);box-shadow:var(--rn-shadow-card)}
.rn-reader__note--nocover{grid-template-columns:minmax(0,1fr);grid-template-areas:"text" "pager"}
.rn-reader__note--nocover .rn-reader__text{max-width:36rem}
.rn-reader__media{grid-area:media;position:sticky;top:var(--rn-space-lg)}
.rn-reader__cover{display:block;width:100%;aspect-ratio:3/4;max-height:calc(100vh - 128px);object-fit:cover;
  border-radius:var(--rn-radius-card);background:var(--rn-paper-3)}
.rn-reader__text{grid-area:text;min-width:0}
.rn-reader__archived{display:flex;align-items:center;gap:var(--rn-space-xs);margin:0 0 var(--rn-space-md);
  padding:var(--rn-space-xs) var(--rn-space-sm);border-radius:var(--rn-radius-row);background:var(--rn-paper-2);
  color:var(--rn-ink-3);font-size:var(--rn-text-xs)}
.rn-reader__head{display:flex;align-items:center;gap:var(--rn-space-md)}
.rn-reader__tile{display:grid;flex:none;place-items:center;width:3.5rem;aspect-ratio:1;border-radius:var(--rn-radius-row);
  background:oklch(93% .035 var(--tile-h,230));color:oklch(38% .07 var(--tile-h,230));
  font-size:var(--rn-text-lg);font-weight:600;letter-spacing:.04em}
.rn-reader__title{margin:0;font-size:1.75rem;font-weight:600;line-height:1.3;letter-spacing:-.01em;overflow-wrap:anywhere}
.rn-reader__title--long{font-size:1.4375rem;line-height:1.35}
.rn-reader__byline{display:flex;align-items:center;flex-wrap:wrap;gap:var(--rn-space-sm);margin-top:var(--rn-space-md)}
.rn-reader__who{display:grid;gap:var(--rn-space-3xs);min-width:0}
.rn-reader__owner{justify-self:start;border:0;background:none;padding:0;color:var(--rn-ink);font-size:var(--rn-text-md);
  font-weight:500;cursor:pointer;text-align:left}
.rn-reader__owner:hover{text-decoration:underline;text-underline-offset:.2em}
.rn-reader__meta-inline{color:var(--rn-muted);font-size:var(--rn-text-xs);font-variant-numeric:tabular-nums}
.rn-reader__do{display:flex;gap:var(--rn-space-xs);margin-left:auto}
.rn-reader__body{max-width:32em;margin:var(--rn-space-lg) 0 0;color:var(--rn-ink);font-size:var(--rn-text-md);line-height:1.85;
  white-space:pre-line;overflow-wrap:anywhere}
.rn-reader__body--missing{padding:var(--rn-space-sm) var(--rn-space-md);border-radius:var(--rn-radius-row);
  background:var(--rn-paper-2);color:var(--rn-muted);line-height:1.7}
.rn-reader__tags{display:flex;flex-wrap:wrap;gap:var(--rn-space-xs);margin:var(--rn-space-md) 0 0}
.rn-reader__pager{grid-area:pager;display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;
  gap:var(--rn-space-md);margin-top:var(--rn-space-lg);padding-top:var(--rn-space-md);border-top:1px solid var(--rn-rule)}
.rn-reader__index{margin:0;color:var(--rn-muted);font-size:var(--rn-text-xs);font-variant-numeric:tabular-nums;white-space:nowrap}
.rn-pagebtn{display:inline-flex;align-items:center;gap:var(--rn-space-xs);justify-self:start;max-width:100%;min-height:32px;
  padding:0 var(--rn-space-sm);border:1px solid var(--rn-rule-strong);border-radius:var(--rn-radius-pill);
  background:var(--rn-paper);color:var(--rn-ink-2);font-size:var(--rn-text-sm);cursor:pointer}
.rn-pagebtn--next{justify-self:end}
.rn-pagebtn__label{flex:none;color:var(--rn-muted)}
.rn-pagebtn__title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rn-pagebtn:not(:disabled):hover{border-color:var(--rn-ink-3);color:var(--rn-ink)}
.rn-pagebtn:disabled{border-style:dashed;background:var(--rn-paper-2);color:var(--rn-muted);cursor:not-allowed}
.rn-reader__side{position:sticky;top:var(--rn-space-md);min-width:0;display:grid;gap:var(--rn-space-lg);
  max-height:calc(100vh - 48px);overflow-y:auto;overscroll-behavior:contain;
  padding:var(--rn-space-lg);border-radius:var(--rn-radius-panel);background:var(--rn-paper-2)}
.rn-reader__block{display:grid;gap:var(--rn-space-xs)}
.rn-reader__blockhead{margin:0;font-size:var(--rn-text-md);font-weight:600}
.rn-reader__annotation{min-height:7rem;background:var(--rn-paper)}
.rn-reader *,.rn-reader *::before,.rn-reader *::after{box-sizing:border-box}
.rn-reader textarea,.rn-reader input,.rn-reader button{font-family:inherit}
.rn-app:has(> .rn-reader){background:var(--rn-canvas)}
.rn-reader__status{margin:0;color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-chip-input{width:7.5em;min-height:32px;padding:0 var(--rn-space-sm);border:1px dashed var(--rn-field);
  border-radius:var(--rn-radius-pill);background:var(--rn-paper);font-size:var(--rn-text-xs)}
.rn-chip-input:focus{border-style:solid}
.rn-reader__facts{display:grid;gap:var(--rn-space-md);margin:0;padding-top:var(--rn-space-lg);border-top:1px solid var(--rn-rule)}
.rn-reader__fact{display:grid;grid-template-columns:3.5em minmax(0,1fr);gap:var(--rn-space-sm);align-items:baseline}
.rn-reader__fact dt{color:var(--rn-muted);font-size:var(--rn-text-xs)}
.rn-reader__fact dd{display:grid;gap:var(--rn-space-2xs);justify-items:start;margin:0;min-width:0}
.rn-reader__path{font-size:var(--rn-text-sm);font-weight:500;overflow-wrap:anywhere}
.rn-reader__hint{color:var(--rn-muted);font-size:var(--rn-text-xs);overflow-wrap:anywhere}
.rn-reader__inline{padding:0;border:0;background:none;color:var(--rn-ink-2);font:inherit;font-weight:500;
  text-decoration:underline;text-underline-offset:.2em;cursor:pointer}
.rn-reader__inline:hover{color:var(--rn-ink)}
.rn-reader__tabline{display:inline-flex;align-items:center;gap:var(--rn-space-xs);color:var(--rn-ink-2);font-size:var(--rn-text-sm);font-weight:500}
.rn-reader__dot{width:8px;height:8px;flex:none;border-radius:50%;background:var(--rn-muted)}
.rn-reader__tab[data-tab-state="open"] .rn-reader__dot{background:var(--rn-success)}
.rn-reader__tab[data-tab-state="drifted"] .rn-reader__dot{background:var(--rn-brand)}
.rn-reader__tab[data-tab-state="closed"] .rn-reader__tabline{color:var(--rn-muted)}
.rn-reader__danger{display:grid;gap:var(--rn-space-sm);justify-items:start;padding-top:var(--rn-space-lg);border-top:1px solid var(--rn-rule)}
.rn-reader__archive{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rn-space-xs) var(--rn-space-sm)}
.rn-reader__confirm{justify-self:stretch;padding:var(--rn-space-sm);border:1px solid var(--rn-error);
  border-radius:var(--rn-radius-row);background:var(--rn-error-soft)}
.rn-reader__confirmtext{margin:0;font-size:var(--rn-text-sm);line-height:1.6}
.rn-reader__confirmrow{display:flex;justify-content:flex-end;gap:var(--rn-space-xs);margin-top:var(--rn-space-xs)}
/* 三级 / 危险按钮（DESIGN-SYSTEM §2）：三级没有框也没有影，只有 hover 底色；
   危险红描边实体化，永远在一组最末。框与影都不带 —— 否则次级/三级会被看成输入框。 */
.rn-btn--text{background:transparent;border-color:transparent;color:var(--rn-ink-2);font-weight:500;box-shadow:none}
.rn-btn--text:hover{background:var(--rn-paper-3);filter:none}
.rn-btn--danger{background:var(--rn-paper);border-color:var(--rn-error);color:var(--rn-error);font-weight:600;box-shadow:none}
.rn-btn--danger:hover{background:var(--rn-error-soft);filter:none}
.rn-btn--danger-text{background:transparent;border-color:transparent;color:var(--rn-error);font-weight:500;box-shadow:none}
.rn-btn--danger-text:hover{background:var(--rn-error-soft);filter:none}
.rn-btn--danger-text{min-height:32px;padding:0 var(--rn-space-xs);background:transparent;border-color:transparent;
  color:var(--rn-error);font-weight:500;font-size:var(--rn-text-sm)}
.rn-btn--danger-text:hover{background:var(--rn-error-soft);filter:none}
/* 阅读器没有右下角浮标：提示条回到底边，放左下，不盖住右栏的归档 / 删除 */
.rn-toast--left{right:auto;left:24px;bottom:24px}
.rn-avatar--md{width:28px;height:28px}
.rn-avatar--xl{width:88px;height:88px}
.rn-avatar-fallback--xl{width:88px;height:88px;font-size:2rem}
.rn-avatar-fallback--lg{width:36px;height:36px;font-size:1.05rem}

@media (max-width: 1080px){
  .rn-reader{grid-template-columns:minmax(0,1fr)}
  .rn-reader__side{position:static;max-height:none;overflow:visible}
}
@media (max-width: 640px){
  .rn-reader__note{grid-template-columns:minmax(0,1fr);grid-template-areas:"media" "text" "pager";padding:var(--rn-space-md)}
  .rn-reader__media{position:static;max-width:20rem;margin-bottom:var(--rn-space-lg)}
  .rn-reader__do{flex-basis:100%;margin-left:0}
  .rn-reader__pager{grid-template-columns:minmax(0,1fr)}
  .rn-pagebtn,.rn-pagebtn--next{justify-self:stretch}
}

/* ---- 插件内账号主页（reader.html?account=<id>） ---- */
.rn-accountpage{grid-template-columns:minmax(0,1fr)}
.rn-accountpage__head{position:relative;display:grid;gap:16px;padding:20px;
  border:1px solid var(--rn-rule);border-radius:var(--rn-radius-panel);background:var(--rn-paper);
  overflow:hidden}
.rn-accountpage__banner{position:absolute;inset:0;background-size:cover;background-position:center;
  filter:blur(28px) saturate(1.1);opacity:.18}
.rn-accountpage__id{position:relative;display:flex;gap:18px;align-items:center;min-width:0}
.rn-accountpage__copy{min-width:0}
.rn-accountpage__name{margin:2px 0 4px;font-size:1.5rem;font-weight:600;overflow-wrap:anywhere}
.rn-accountpage__meta{margin:0;color:var(--rn-muted);font-size:var(--rn-text-sm)}
.rn-accountpage__bio{margin:8px 0 0;color:var(--rn-ink-2);font-size:var(--rn-text-sm);line-height:1.6}
.rn-accountpage .rn-facts{position:relative}
.rn-accountpage__grid{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
.rn-notecard__cover{position:relative;display:block;width:100%;aspect-ratio:3/4;overflow:hidden;
  border-radius:var(--rn-radius-card);background:var(--rn-paper-3);border:1px solid var(--rn-rule)}
.rn-notecard__cover img{width:100%;height:100%;object-fit:cover;display:block}
.rn-notecard__cover--blank{display:grid;place-items:center;
  background:linear-gradient(150deg,oklch(96% .012 var(--rn-hue,30)),oklch(91% .025 var(--rn-hue,30)))}
`;

export const SHEET_ID = 'rednote-sheet';

export function injectSheet(root: Document | ShadowRoot): void {
  if (root.getElementById(SHEET_ID)) return;
  const style = document.createElement('style');
  style.id = SHEET_ID;
  style.textContent = SHEET;
  // Document 只能有一个元素子节点，样式必须进 head；ShadowRoot 则直接挂到自己身上
  const target = 'head' in root ? (root.head || root.documentElement) : root;
  target.appendChild(style);
}

