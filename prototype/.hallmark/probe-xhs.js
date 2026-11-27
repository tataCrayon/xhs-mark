/* 小红书页面字段探测脚本 · v3 · T1 真实样本后的判据修正
 *
 * 用法：
 *   1. 用 Chrome 打开一个小红书的**笔记详情页**（URL 形如 /explore/<id>）
 *   2. F12 → Console → 把本文件整个粘进去 → 回车
 *   3. 它会打印一份 JSON，并尝试复制到剪贴板；把那坨 JSON 发我
 *   4. 再到任意**账号主页**（/user/profile/<id>）重复一次
 *
 * 它做什么：只读。不发任何网络请求、不写 storage、不改 DOM、不模拟点击、不读 Cookie。
 *   这四条由 test-probe-safety.cjs 断言，不靠自我声明（含"探测期间对外请求数 = 0"）。
 *   所以它不会给账号留下任何平台侧可见的痕迹 —— 服务端收不到东西，就没有可污染的东西。
 *
 * ── v2 错在哪（2026-11-14，两份真实样本）──
 *   `a[href*="/user/profile/"]` 在笔记页有 16 个实例、3 种角色（登录用户「我」/ 底部频道 /
 *   推荐卡片作者），v2 取第一个 → 身份三件套全是登录用户自己，却全报 high。账号主页报出
 *   **逐字相同**的值，证明是系统性选错锚点，不是偶发。**锚点存在 ≠ 身份正确**，所以 v2 的
 *   "DOM-first 可用于身份三件套" 是假阳性，不能据此写 extract.ts。
 *
 * ── v3 的三条输出卫生硬规则（COMPLIANCE.md §2.2，这次落进脚本本身）──
 *   ① state 扫描跳过 user.userInfo / global.appSettings 等登录态分支，任何登录用户 PII 不进输出
 *   ② 不再回传 headerHtml（整段 header HTML + base64 logo 是纯噪声且体积大）
 *   ③ xhsId / ipLocation 分别精确捕获，不再把「小红书号」和「IP属地」黏成一句
 *   另：census 不再带 img.src（头像 URL 属登录态可见元素，诊断不需要它）
 *
 * ── v3 新增 identity 块 ──
 *   L0 URL 是零歧义锚点；L1 是页面专属容器；L3 是面板里的用户确认。
 *   **confirmed 恒为 false**：任何 high 都不得直接落库，必须先确认。
 *
 * 输出：kind / identity / links / fields / state / rail / interactionBar / verdict / census
 */
(() => {
  'use strict';

  const MAX_TEXT = 60;
  const MAX_SRC = 90;
  const clip = (text, max) => {
    const value = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    return value.length > max ? `${value.slice(0, max)}…` : value;
  };

  const kind = /\/explore\//.test(location.pathname) ? 'note'
    : /\/user\/profile\//.test(location.pathname) ? 'profile'
    : 'other';

  const outsideUs = node => !node.closest('#rednote-root');

  const describe = node => {
    const rect = node.getBoundingClientRect();
    const visible = rect.width > 0 && rect.height > 0;
    const src = node.getAttribute && (node.getAttribute('src') || node.getAttribute('data-src'));
    return {
      tag: node.tagName.toLowerCase(),
      cls: clip(node.className && node.className.baseVal !== undefined ? node.className.baseVal : node.className, 100),
      text: clip(node.textContent, MAX_TEXT) || undefined,
      src: src ? clip(src, MAX_SRC) : undefined,
      box: visible ? [Math.round(rect.width), Math.round(rect.height)] : 'hidden',
      at: visible ? [Math.round(rect.left), Math.round(rect.top)] : undefined
    };
  };

  /* ---------- 1. 语义锚点普查（功能性的 href，改版不动，但语义不唯一） ---------- */

  const profileNodes = [...document.querySelectorAll('a[href*="/user/profile/"]')].filter(outsideUs);
  const profileLinks = profileNodes
    .slice(0, 16)
    .map(node => {
      const match = node.getAttribute('href').match(/\/user\/profile\/([0-9a-zA-Z]+)/);
      const image = node.querySelector('img');
      return {
        userId: match ? match[1] : null,
        text: clip(node.textContent, MAX_TEXT) || '(空)',
        cls: clip(node.className, 80),
        hasImage: Boolean(image),
        imageBox: image ? describe(image).box : undefined
      };
    });

  const keywordLinks = [...document.querySelectorAll('a[href*="/search_result"]')]
    .filter(outsideUs)
    .slice(0, 20)
    .map(node => ({ text: clip(node.textContent, 30), href: clip(node.getAttribute('href'), 80) }));

  const links = { profile: profileLinks, topics: keywordLinks };

  /* ---------- 2. L0：URL 路径零歧义锚点 ---------- */

  const urlId = (() => {
    const note = location.pathname.match(/\/explore\/([0-9a-zA-Z]+)/);
    const profile = location.pathname.match(/\/user\/profile\/([0-9a-zA-Z]+)/);
    if (note) return { type: 'noteId', value: note[1] };
    if (profile) return { type: 'userId', value: profile[1] };
    return { type: 'none', value: null };
  })();

  /* ---------- 3. class 关键词普查（对照用，不当判据；不回传图片 src） ---------- */

  const KEYWORDS = ['avatar', 'user', 'author', 'nickname', 'interact', 'like', 'collect',
    'comment', 'share', 'note', 'title', 'desc', 'tag', 'info', 'profile'];

  const census = {};
  for (const keyword of KEYWORDS) {
    const hits = [...document.querySelectorAll(`[class*="${keyword}" i]`)]
      .filter(outsideUs)
      .slice(0, 10)
      .map(node => {
        const item = describe(node);
        delete item.src;
        return item;
      });
    if (hits.length) census[keyword] = hits;
  }

  /* ---------- 4. 身份文本：精确边界，不再黏串 ---------- */

  const findIdentityText = pattern => [...document.querySelectorAll('div, p, span')]
    .filter(node => outsideUs(node) && pattern.test(node.textContent.trim()))
    .map(node => node.textContent.replace(/\s+/g, ' ').trim())
    .sort((a, b) => a.length - b.length)[0] || '';

  const identityText = findIdentityText(/小红书号|IP\s*属地/);
  const xhsIdMatch = identityText.match(/小红书号\s*[:：]?\s*([^\s，,]+)/);
  const ipMatch = identityText.match(/IP\s*属地\s*[:：]?\s*([^\s，,]+)/);

  // Structured values are a fallback only: D5 says DOM-first, state as backup.
  const stateRoot = window.__INITIAL_STATE__;
  const profileBasic = () => {
    const holder = stateRoot?.user?.userPageData;
    const raw = holder?._rawValue?.basicInfo || holder?._value?.basicInfo || holder?.basicInfo;
    return raw && typeof raw === 'object' ? raw : null;
  };

  /* ---------- 5. 字段：候选照旧，但身份字段一律标「待确认」 ---------- */

  const authorIndex = profileLinks.findIndex(link => link.userId && link.text && link.text !== '(空)');
  const authorAnchor = authorIndex >= 0 ? profileLinks[authorIndex] : null;
  const images = [...document.querySelectorAll('img')].filter(node => outsideUs(node) && node.getBoundingClientRect().width > 0);
  const biggestImage = images
    .map(node => ({ node, area: node.getBoundingClientRect().width * node.getBoundingClientRect().height }))
    .sort((a, b) => b.area - a.area)[0];

  const UNVERIFIED = '全页第一个 profile 链接，可能是登录用户自己 / 底部频道 / 推荐卡片作者';

  const fields = {
    userId: authorAnchor
      ? { value: authorAnchor.userId, evidence: 'a[href*="/user/profile/"] 里的 id', confidence: 'high', role: '待确认', warning: UNVERIFIED }
      : { confidence: 'none', note: '页面上没有 user/profile 链接' },

    nickname: authorAnchor
      ? { value: authorAnchor.text, evidence: '同一个 a 的可见文本', confidence: 'high', role: '待确认', warning: UNVERIFIED }
      : { confidence: 'none', note: '没有作者链接可依' },

    avatar: (() => {
      const image = authorAnchor ? profileNodes[authorIndex].querySelector('img') : null;
      if (image) {
        return { value: clip(image.getAttribute('src'), MAX_SRC), evidence: '作者链接内的 img', confidence: 'high', role: '待确认', box: describe(image).box };
      }
      const byClass = images.find(node => /avatar/i.test(node.className));
      if (byClass) return { value: clip(byClass.getAttribute('src'), MAX_SRC), evidence: 'class 含 avatar 的 img', confidence: 'medium' };
      return { confidence: 'none', note: '作者链接里没有 img，class 里也没有 avatar' };
    })(),

    cover: biggestImage
      ? { value: clip(biggestImage.node.getAttribute('src'), MAX_SRC), evidence: '面积最大的 img', confidence: 'medium', box: describe(biggestImage.node).box }
      : { confidence: 'none' },

    xhsId: xhsIdMatch
      ? { value: clip(xhsIdMatch[1], MAX_TEXT), evidence: '身份区文本精确捕获「小红书号:」后的 ID', confidence: 'medium' }
      : profileBasic()?.redId
        ? { value: clip(profileBasic().redId, MAX_TEXT), evidence: 'user.userPageData.basicInfo.redId（state 兜底）', confidence: 'medium' }
        : { confidence: 'none' },

    ipLocation: ipMatch
      ? { value: clip(ipMatch[1], MAX_TEXT), evidence: '身份区文本精确捕获「IP属地」后的地名', confidence: 'medium' }
      : profileBasic()?.ipLocation
        ? { value: clip(profileBasic().ipLocation, MAX_TEXT), evidence: 'user.userPageData.basicInfo.ipLocation（state 兜底）', confidence: 'medium' }
        : { confidence: 'none' },

    bio: (() => {
      const byClass = [...document.querySelectorAll('[class*="desc" i], [class*="bio" i], [class*="intro" i]')]
        .filter(outsideUs)
        .map(node => ({ node, length: node.textContent.trim().length }))
        .filter(item => item.length >= 8 && item.length <= 140)
        .sort((a, b) => b.length - a.length)[0];
      return byClass
        ? { value: clip(byClass.node.textContent, 120), evidence: 'class 含 desc/bio/intro', confidence: 'low' }
        : { confidence: 'none' };
    })(),

    title: (() => {
      const heading = [...document.querySelectorAll('h1, [class*="title" i]')]
        .filter(outsideUs)
        .map(describe)
        .find(item => item.text && item.text.length >= 2);
      return heading ? { value: heading.text, cls: heading.cls, confidence: 'medium', note: '未限定当前笔记容器，可能来自推荐流' } : { confidence: 'none' };
    })(),

    topics: keywordLinks.length
      ? { value: keywordLinks.slice(0, 8).map(link => link.text), evidence: 'a[href*="/search_result"]', confidence: 'high' }
      : { confidence: 'none' },

    counts: (() => {
      const hits = [...document.querySelectorAll('[class*="interact" i], [class*="like" i], [class*="collect" i], [class*="comment" i]')]
        .filter(outsideUs)
        .map(describe)
        .filter(item => item.text && /\d/.test(item.text))
        .slice(0, 6);
      return hits.length ? { value: hits, evidence: 'class 含 interact/like/collect/comment', confidence: 'medium', note: '未限定当前笔记容器，可能来自推荐流' } : { confidence: 'none' };
    })()
  };

  /* ---------- 6. __INITIAL_STATE__：跳过登录态分支 ---------- */

  const WANT = ['nickname', 'avatar', 'userId', 'redId', 'red_id', 'ipLocation', 'ip_location',
    'desc', 'title', 'noteId', 'note_id', 'cover', 'likedCount', 'collectedCount',
    'commentCount', 'fans', 'follows', 'tagList', 'tag_list'];

  // Hard rule ①: these subtrees describe the *logged-in user* or site chrome, never the author.
  const SKIP = [
    '__INITIAL_STATE__.user.userInfo',
    '__INITIAL_STATE__.global.appSettings',
    '__INITIAL_STATE__.user.bannedInfo',
    '__INITIAL_STATE__.user.noteQueries'
  ];

  const state = (() => {
    const root = stateRoot;
    if (!root) return { present: false };
    const found = [];
    const skipped = [];
    const seen = new Set();
    const walk = (node, path, depth) => {
      if (depth > 6 || !node || typeof node !== 'object' || seen.has(node)) return;
      if (SKIP.some(prefix => path === prefix || path.startsWith(prefix + '.'))) {
        skipped.push(path);
        return;
      }
      seen.add(node);
      for (const key of Object.keys(node)) {
        const value = node[key];
        if (WANT.includes(key)) {
          const primitive = value === null || ['string', 'number', 'boolean'].includes(typeof value);
          found.push({
            path: `${path}.${key}`,
            value: primitive ? clip(value, MAX_SRC) : Array.isArray(value) ? `[${value.length} items]` : '{…}'
          });
        }
        if (value && typeof value === 'object') walk(value, `${path}.${key}`, depth + 1);
      }
    };
    walk(root, '__INITIAL_STATE__', 0);
    return {
      present: true,
      topKeys: Object.keys(root).slice(0, 24),
      hits: found.slice(0, 40),
      hitCount: found.length,
      skippedPaths: skipped.slice(0, 10),
      skipRule: 'user.userInfo / global.appSettings 等登录态分支不遍历、不输出'
    };
  })();

  /* ---------- 7. 互动控件位置（rail 保留，但实测两页为空） ---------- */

  const rail = [...document.querySelectorAll('div, ul, section')]
    .filter(node => {
      if (!outsideUs(node)) return false;
      const rect = node.getBoundingClientRect();
      return window.innerWidth - rect.right < 90
        && rect.width > 0 && rect.width <= 80
        && rect.height >= 100
        && node.children.length >= 2 && node.children.length <= 6;
    })
    .slice(0, 4)
    .map(node => {
      const rect = node.getBoundingClientRect();
      return {
        cls: clip(node.className, 80),
        box: [Math.round(rect.width), Math.round(rect.height)],
        rightInset: Math.round(window.innerWidth - rect.right),
        bottomInset: Math.round(window.innerHeight - rect.bottom)
      };
    });

  const bottomControls = [...document.querySelectorAll('[class*="collect" i], [class*="share" i], [class*="interaction" i]')]
    .filter(node => outsideUs(node) && node.getBoundingClientRect().width > 0).length;

  const interactionBar = {
    verticalRail: rail.length > 0,
    bottomControls,
    note: '2026-11-14 两页实测 rail 均为空；FAB 改避让详情栏底部横排互动条，或走作者行内按钮'
  };

  /* ---------- 8. 身份判据与结论 ---------- */

  const identity = {
    l0: urlId,
    anchorCount: profileNodes.length,
    distinctUserIds: [...new Set(profileLinks.map(link => link.userId).filter(Boolean))].length,
    l1: kind === 'profile'
      ? 'div.user-* 身份区（user-nickname / user-image / user-content / user-desc）'
      : '详情栏 interaction-container 内的作者行（绝不用全页第一个 profile 链接）',
    l3: '面板显式展示识别到的账号，默认采用但允许更正',
    confirmed: false,
    warning: 'a[href*="/user/profile/"] 语义不唯一：可能命中登录用户自己、底部频道或推荐卡片作者。high 只说明锚点存在，不说明身份正确。'
  };

  const mediumHits = Object.values(fields).filter(item => item.confidence === 'medium').length;

  const verdict = (() => {
    if (kind === 'other' && !authorAnchor) {
      return '这不是笔记页/账号页（或页面里没有作者链接），结论无效 —— 请在真实页面上重跑。';
    }
    return `DOM-first 的锚点存在，但身份语义不唯一（${identity.anchorCount} 个实例 / ${identity.distinctUserIds} 个 userId）→ 身份三件套不得直接落库；走 L0 URL + L1 当前笔记容器 + L3 面板确认。其余字段 ${mediumHits} 个 medium。`;
  })();

  /* ---------- 输出（headerHtml 已移除：硬规则 ②） ---------- */

  const report = {
    kind,
    url: location.href.replace(/[?#].*$/, ''),
    viewport: [window.innerWidth, window.innerHeight],
    identity,
    links,
    fields,
    state,
    rail,
    interactionBar,
    verdict,
    census
  };

  console.log('%c红笺 · 小红书字段探测 v3', 'font:600 14px system-ui;color:#b0302f');
  console.log(JSON.stringify(report, null, 2));
  console.log('%c' + verdict, 'font-weight:600;color:#2f7d4f');

  const text = JSON.stringify(report, null, 2);
  // 剪贴板那一步是可选的：被拒也只是让你手动复制，不重试、不换写法、不做任何绕过。
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text)
      .then(() => console.log('已复制到剪贴板，直接粘给我就行。'), () => console.log('剪贴板被拒，手动复制上面那段 JSON。'));
  } else {
    console.log('手动复制上面那段 JSON。');
  }

  return report;
})();
