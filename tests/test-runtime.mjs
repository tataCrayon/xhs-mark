/* 红笺 · 运行链路行为门禁（零依赖，node --experimental-strip-types）
 *
 * 直接 import 真 TS 源码，不测镜像：MAIN world 白名单读取、miniState→extract 联动、
 * 收藏幂等、更正账号驱动标题、树编辑、导入校验、改写标题规则，
 * 再加几条「源码必须长什么样」的静态断言（构建产物、跨世界分工、零定时器）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWhitelistedFields, miniState } from '../src/shared/page-fields.ts';
import { MSG } from '../src/shared/messages.ts';
import { makeTabTitle } from '../src/shared/title.ts';
import {
  emptyBoard, capture, ensurePath, listPaths, noteCount, accountCount,
  recentNotes, search, renameNode, removeNote, moveNote, validateBoard, toMarkdown,
  toggleStar, starredNotes, setAccountTags, derivePageNoteId, hasAccount,
  emptyAccounts, pruneEmptyAccounts
} from '../src/shared/board.ts';
import {
  sweepIntoInbox, inboxAccept, inboxDismiss, validateInbox, inboxItemPayload,
  emptyInbox, suggestDomain, suggestPath, tabDraftFromUrl, inboxAcceptMany, inboxDismissMany, INBOX_KEY,
  suggestionLabel, fallbackLabel, autoOrganizeBySuggestion, INBOX_FALLBACK_LABEL
} from '../src/shared/inbox.ts';
import { extract } from '../src/content/extract.ts';
import { pickAuthorAnchor } from '../src/content/dom.ts';
import {
  accountFacts, filterNotes, allTags, readerOrder, readerNeighbors, formatSavedAt, EMPTY_FILTERS
} from '../src/shared/views.ts';
import {
  evaluateDiscard, countActive, isXhsHost, validateLruSettings, LRU_DEFAULTS
} from '../src/shared/lru.ts';
import { setAccountAnnotation } from '../src/shared/board.ts';
import { buildAitaskBundle, AITASK_PRESETS } from '../src/shared/aitask.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

const NOTE_ID = '69d378d0000000001a02abf1';
const USER_ID = '5f1a2b3c4d5e6f708192a3b4';
const OTHER_ID = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const AVATAR = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';

/* ---- 1. MAIN world 白名单读取：塞进 token / 正文 / 图片 / 他人列表，输出必须干净 ---- */
const richState = {
  note: {
    noteDetailMap: {
      [OTHER_ID]: { note: { user: { userId: 'wrong', nickname: '别的笔记作者', avatar: 'x' } } },
      [NOTE_ID]: {
        note: {
          title: '不该拿内联标题', desc: '看得见的正文才存', imageList: [{ url: 'https://img.example.invalid/cover.jpg' }],
          atUserList: [{ name: '别人' }],
          user: {
            userId: USER_ID, nickname: '花扑HUAPU', avatar: AVATAR,
            xsecToken: '会话类参数绝不回传', privateField: '不该出现'
          }
        },
        comments: {}, widgets: {}, seoRobots: {}
      },
      third: { note: { user: { userId: 'zzz', nickname: '三', avatar: 'y' } } },
      fourth: { note: { user: { userId: 'www', nickname: '四', avatar: 'z' } } }
    }
  },
  user: {
    userInfo: { userId: '登录用户', nickname: '我', redId: '登录态绝不读' },
    userPageData: { _rawValue: { basicInfo: {
      nickname: '花扑HUAPU', redId: 'huapu', ipLocation: '山东', desc: '做手链的',
      extra: '不该出现'
    } } }
  },
  global: { appSettings: { secret: '绝不读' } }
};

const fields = readWhitelistedFields(richState, `/explore/${NOTE_ID}`);
const flat = JSON.stringify(fields);
check('白名单读取：当前笔记作者三件套正确',
  fields.author && fields.author.userId === USER_ID && fields.author.nickname === '花扑HUAPU' && fields.author.avatar === AVATAR);
check('白名单读取：绝不取映射表首条',
  fields.author && fields.author.userId !== 'wrong' && !flat.includes('别的笔记作者'));
check('白名单读取：会话类字段 / 私有字段不回传',
  !flat.includes('xsecToken') && !flat.includes('会话类参数') && !flat.includes('privateField'));
check('白名单读取：标题 / 他人列表 / 登录态一律不回传',
  !flat.includes('不该拿内联标题') && !flat.includes('atUserList') && !flat.includes('别人') &&
  !flat.includes('登录用户') && !flat.includes('登录态绝不读') && !flat.includes('appSettings'));
/* 2026-11-23 用户拍板「按原型全恢复」：正文与封面进白名单（只此两项，仍只读页面内联数据） */
check('白名单读取：正文与封面按拍板取回（2026-11-23 口径）',
  fields.body === '看得见的正文才存' && fields.cover === 'https://img.example.invalid/cover.jpg',
  `${fields.body} | ${fields.cover}`);
check('白名单读取：封面只认 http(s) 绝对地址，不拼相对路径',
  readWhitelistedFields({ note: { noteDetailMap: { [NOTE_ID]: { note: {
    imageList: [{ url: '/relative.jpg' }], user: { userId: USER_ID, nickname: 'n', avatar: AVATAR }
  } } } } }, `/explore/${NOTE_ID}`).cover === undefined);
check('白名单读取：主页资料恰为四件套（没有平台数字时不多带键）',
  fields.profile && Object.keys(fields.profile).sort().join(',') === 'desc,ipLocation,nickname,redId' &&
  !flat.includes('不该出现'));
/* 2026-11-23 用户要求展示主页那一行的平台数字：只认 follows / fans / likes 三格，
 * basicInfo 里的其他键（涨粉趋势、内部标签…）仍然一个都不回传。 */
check('白名单读取：主页平台数字只取三格，其他键仍然不读', (() => {
  const prof = readWhitelistedFields({
    user: { userPageData: { _rawValue: { basicInfo: {
      nickname: '山还是山-hyland水晶', redId: 'shss6800', ipLocation: '山东',
      follows: '15', fans: '251', likes: '1万',
      fansGrowth: '不该出现', secretTag: '不该出现', image: 'https://img.example.invalid/a.jpg'
    } } } }
  }, '/user/profile/aaaaaaaaaaaaaaaaaaaaaaaa');
  return prof.profile && prof.profile.stats &&
    JSON.stringify(prof.profile.stats) === JSON.stringify({ follows: '15', fans: '251', likes: '1万' }) &&
    !JSON.stringify(prof).includes('不该出现');
})(), JSON.stringify(readWhitelistedFields({
  user: { userPageData: { _rawValue: { basicInfo: {
    nickname: 'n', redId: 'r', ipLocation: 'i', desc: 'd', follows: '15', fans: '251', likes: '1万'
  } } } }
}, '/user/profile/aaaaaaaaaaaaaaaaaaaaaaaa').profile));
check('extract：主页数字不参与身份判定（三件套契约不变）', (() => {
  const st = miniState(readWhitelistedFields({
    user: { userPageData: { _rawValue: { basicInfo: {
      nickname: '作者乙', redId: 'xhs123', ipLocation: '上海', desc: '简介',
      follows: '15', fans: '251', likes: '1万'
    } } } }
  }, '/user/profile/aaaaaaaaaaaaaaaaaaaaaaaa'));
  const r = extract({ url: 'https://www.xiaohongshu.com/user/profile/aaaaaaaaaaaaaaaaaaaaaaaa', state: st, dom: { avatar: 'a.png' } });
  return r.status === 'ok' && r.identity !== null && r.profileInfo !== null;
})());
/* 2026-11-23 v0.4.2：主页头像就在 basicInfo 里（image / imageb），
 * 以前只认 DOM 里按尺寸猜的方图，猜不到就成了一排没脸的账号。 */
check('白名单读取：主页头像取自 basicInfo（image / imageb）', (() => {
  const prof = readWhitelistedFields({
    user: { userPageData: { _rawValue: { basicInfo: {
      nickname: '山还是山-hyland水晶', redId: 'shss6800', ipLocation: '山东',
      image: 'https://img.example.invalid/avatar.jpg'
    } } } }
  }, '/user/profile/aaaaaaaaaaaaaaaaaaaaaaaa');
  return prof.avatar === 'https://img.example.invalid/avatar.jpg' &&
    prof.profile.nickname === '山还是山-hyland水晶' && prof.profile.redId === 'shss6800';
})());
check('白名单读取：笔记页头像仍取作者 avatar', (() => {
  const noteFields = readWhitelistedFields(richState, `/explore/${NOTE_ID}`);
  return noteFields.avatar === AVATAR;
})());
check('白名单读取：URL id 未命中时作者为 null',
  readWhitelistedFields(richState, '/explore/ffffffffffffffffffffffff').author === null);
check('白名单读取：响应式包装 _rawValue 也能解开',
  readWhitelistedFields({ note: { _rawValue: { noteDetailMap: {
    [NOTE_ID]: { note: { user: { userId: USER_ID, nickname: '包了一层', avatar: AVATAR } } }
  } } } }, `/explore/${NOTE_ID}`).author?.nickname === '包了一层');

/* ---- 2. 回传字段拼成最小 state 后，纯函数判据照常工作 ---- */
const state = miniState(fields);
const verdict = extract({ url: `https://www.xiaohongshu.com/explore/${NOTE_ID}`, state, dom: null });
check('miniState → extract 得到 ok 与正确作者',
  verdict.status === 'ok' && verdict.identity?.userId === USER_ID && verdict.identity?.nickname === '花扑HUAPU');
check('extract 的自动结果 confirmed 恒为 false', verdict.identity?.confirmed === false);
check('extract 走 L2 兜底时来源标注正确', verdict.identity?.source === 'l2-state');
check('L1 与 L2 不一致时降级待确认', (() => {
  const r = extract({ url: `https://www.xiaohongshu.com/explore/${NOTE_ID}`, state,
    dom: { userId: '000000000000000000000000', nickname: '另一个人', avatar: AVATAR } });
  return r.status === 'pending-confirmation' && r.identity === null;
})());
check('首页 / 搜索页不做任何提取', extract({ url: 'https://www.xiaohongshu.com/search_result?keyword=x', state, dom: null }).kind === 'unknown');
check('主页按 D5=B 走 state 优先', (() => {
  const s = miniState({ id: USER_ID, author: null, profile: fields.profile });
  const r = extract({ url: `https://www.xiaohongshu.com/user/profile/${USER_ID}`, state: s,
    dom: { userId: USER_ID, avatar: AVATAR } });
  return r.status === 'ok' && r.identity?.userId === USER_ID && r.identity?.source === 'l2-state';
})());

/* ---- 3. 收藏、标题与树编辑 ---- */
const pathA = { domainId: 'd1', directionId: 'r1', label: '串珠领域 / 做手链的' };
const payload = {
  kind: 'note', noteId: NOTE_ID, noteTitle: '安静的蓝调色 淡淡的天空蓝',
  href: `https://www.xiaohongshu.com/explore/${NOTE_ID}`,
  accountId: USER_ID, accountName: '花扑HUAPU', avatar: AVATAR,
  path: pathA, annotation: '配色参考', tags: ['蓝色']
};
const first = capture(emptyBoard(), payload, 1000);
check('收藏：标题写成「账号 · 笔记」',
  first.tabTitle === '花扑HUAPU · 安静的蓝调色 淡淡的天空蓝');
check('收藏：树长出领域/方向/账号/笔记四层', (() => {
  const d = first.board.domains;
  return d.length === 1 && d[0].directions.length === 1 &&
    d[0].directions[0].accounts.length === 1 &&
    d[0].directions[0].accounts[0].noteIds.length === 1;
})());
check('收藏：同一条笔记重复收不产生重复节点', (() => {
  const second = capture(first.board, payload, 2000);
  return noteCount(second.board) === 1 && accountCount(second.board) === 1 &&
    second.board.domains[0].directions[0].accounts[0].noteIds.length === 1;
})());
check('更正账号：只改名不换节点，标题跟着改', (() => {
  const fixed = capture(first.board, { ...payload, accountName: '蓝调小铺' }, 3000);
  const a = fixed.board.domains[0].directions[0].accounts[0];
  return fixed.tabTitle.startsWith('蓝调小铺 · ') && a.id === USER_ID && a.name === '蓝调小铺' && accountCount(fixed.board) === 1;
})());
/* 2026-11-30：第 1 步给已经收过的号换方向 = 真的挪过去（原型 inject.js「这个号是真的挪过去了」）。
   旧实现在新方向新建同 id 账号、旧方向那份不动，树上于是出现两行同一个号。 */
check('收号换方向：账号从旧方向挪走，不在两个方向各挂一份', (() => {
  const moved = capture(first.board, {
    ...payload, kind: 'account', noteId: null, accountName: '花扑HUAPU',
    path: { domainId: 'd2', directionId: 'r2', label: '水晶疗愈 / 原石' }
  }, 4000);
  const rows = [];
  for (const d of moved.board.domains) {
    for (const r of d.directions) {
      for (const a of r.accounts) if (a.id === USER_ID) rows.push(`${d.name}/${r.name}`);
    }
  }
  return rows.length === 1 && rows[0] === '水晶疗愈/原石';
})());
/* 半坏的树（direction 少 accounts / account 少 noteIds）必须整理成能渲染的树，绝不抛错 */
check('半坏的树经 validateBoard 整理后不抛错：缺的补空、指向不存在笔记的 id 掉掉', (() => {
  const bad = {
    version: 1,
    domains: [
      { id: 'd1', name: 'X', directions: [
        { id: 'r1', name: 'Y' },
        { id: 'r2', name: 'Z', accounts: [
          { id: 'a1', name: 'A' },
          { id: 'a2', name: 'B', noteIds: ['ghost'], createdAt: 1 }
        ] }
      ] }
    ],
    notes: {}
  };
  const verdict = validateBoard(bad);
  if (!verdict.ok) return false;
  const flat = [];
  for (const d of verdict.board.domains) for (const r of d.directions) for (const a of r.accounts) flat.push(a);
  return flat.length === 2 && flat.every(a => Array.isArray(a.noteIds)) &&
    flat.find(a => a.id === 'a2').noteIds.length === 0;
})());
check('最近收进来的按时间倒序', (() => {
  const b = capture(first.board, { ...payload, noteId: 'bbbbbbbbbbbbbbbbbbbbbbbb' }, 9000).board;
  return recentNotes(b, 2)[0].id === 'bbbbbbbbbbbbbbbbbbbbbbbb';
})());
check('搜索能命中账号名与批注', (() => {
  return search(first.board, '花扑').length === 1 && search(first.board, '配色').length === 1;
})());
check('重命名账号同步更新笔记里的标题', (() => {
  const renamed = renameNode(first.board, 'account', USER_ID, '新名字');
  return renamed.notes[NOTE_ID].tabTitle.startsWith('新名字 · ');
})());
check('换位置：旧账号摘掉、新方向挂上', (() => {
  const b = ensurePath(first.board, '金融投资', '科技领域').board;
  const target = listPaths(b).find(p => p.label === '金融投资 / 科技领域');
  const moved = moveNote(b, NOTE_ID, target);
  return moved.notes[NOTE_ID].directionName === '科技领域' &&
    moved.domains.find(d => d.name === '串珠领域').directions[0].accounts[0].noteIds.length === 0;
})());
check('移除笔记同步摘掉账号里的 id', (() => {
  const b = removeNote(first.board, NOTE_ID);
  return noteCount(b) === 0 && b.domains[0].directions[0].accounts[0].noteIds.length === 0;
})());
check('只收藏账号：建账号但不写笔记、不改标题', (() => {
  const r = capture(emptyBoard(), { ...payload, kind: 'account', noteId: null }, 1000);
  return r.note === null && r.tabTitle === '' && accountCount(r.board) === 1 && noteCount(r.board) === 0;
})());
/* 老版本一键整理留下的「随手记 0 篇」：只数不删，用户按一下才清 */
const BARE = { ...payload, kind: 'account', noteId: null, annotation: '', tags: [] };
check('空账号只数不改树（清理是用户的动作）', (() => {
  const b = capture(emptyBoard(), BARE, 1000).board;
  const rows = emptyAccounts(b);
  return rows.length === 1 && accountCount(b) === 1 && rows[0].accountName === '花扑HUAPU'
    && rows[0].domainName === '串珠领域' && rows[0].directionName === '做手链的';
})());
check('清理只摘空账号：有笔记 / 批注 / 标签 / 主页资料的都留下', (() => {
  let b = capture(emptyBoard(), BARE, 1000).board;                                                 // 空：清掉
  b = capture(b, { ...payload, accountId: 'keep-note' }, 2000).board;                              // 有笔记：留
  b = capture(b, { ...BARE, accountId: 'keep-anno', accountName: '写批注的' }, 3000).board;
  b = setAccountAnnotation(b, 'keep-anno', '这个号要常看');                                         // 有批注：留
  b = capture(b, { ...BARE, accountId: 'keep-tag', accountName: '打标签的' }, 4000).board;
  b = setAccountTags(b, 'keep-tag', ['长期跟']);                                                    // 有标签：留
  b = capture(b, { ...BARE, accountId: 'keep-profile', accountName: '有主页的',
    profile: { redId: 'x1', ipLocation: '山东' } }, 5000).board;                                     // 有资料：留
  const rows = emptyAccounts(b);
  const { board: pruned, removed } = pruneEmptyAccounts(b);
  const names = pruned.domains.flatMap(d => d.directions.flatMap(r => r.accounts.map(a => a.id))).sort();
  return rows.length === 1 && removed === 1
    && names.join(',') === 'keep-anno,keep-note,keep-profile,keep-tag';
})());
check('清理空账号不动领域与方向骨架', (() => {
  const b = capture(emptyBoard(), BARE, 1000).board;
  const { board: pruned } = pruneEmptyAccounts(b);
  return pruned.domains.length === 1 && pruned.domains[0].directions.length === 1
    && pruned.domains[0].name === '串珠领域' && pruned.domains[0].directions[0].accounts.length === 0;
})());
check('笔记被移除后账号变空，清理能跟上', (() => {
  const b = removeNote(first.board, NOTE_ID);
  const rows = emptyAccounts(b);
  const { board: pruned, removed } = pruneEmptyAccounts(b);
  return rows.length === 1 && removed === 1 && accountCount(pruned) === 0 && noteCount(pruned) === 0;
})());
check('导入校验：拒绝缺 version 的乱数据', validateBoard({ domains: [], notes: {} }).ok === false);
check('导入校验：拒绝非对象', validateBoard('不是树').ok === false);
check('导入校验：完整树往返一致', (() => {
  const v = validateBoard(JSON.parse(JSON.stringify(first.board)));
  return v.ok && noteCount(v.board) === 1;
})());
check('Markdown 导出包含领域与笔记标题', toMarkdown(first.board).includes('安静的蓝调色') && toMarkdown(first.board).includes('串珠领域'));
check('标题清洗控制字符并截断', (() => {
  const t = makeTabTitle('账号\n名', 'x'.repeat(100));
  return !/[\u0000-\u001f]/.test(t) && t.length < 80 && t.includes('…');
})());
check('只存路径：地址不带查询串', !payload.href.includes('?'));

/* ---- 4. 源码与产物的静态约束 ---- */
const worker = read('src/background/index.ts');
const content = read('src/content/index.tsx');
const fieldsSrc = read('src/shared/page-fields.ts');
const manifest = JSON.parse(read('extension/manifest.json'));
const outputs = [
  'extension/content/placeholder.js',
  'extension/sidepanel/sidepanel.js',
  'extension/background/service-worker.js',
  'extension/manager/manager.js'
];
check('四个构建产物都存在且带生成标记（阅读器已并进管理页，不再有 reader 入口）',
  outputs.every(p => read(p).startsWith('/* @generated by vite')));
check('manifest 引用的三个入口路径未变',
  manifest.content_scripts[0].js[0] === 'content/placeholder.js' &&
  manifest.background.service_worker === 'background/service-worker.js' &&
  manifest.side_panel.default_path === 'sidepanel/sidepanel.html');
check('worker 用 MAIN world 读取页面内联数据', /world:\s*'MAIN'/.test(worker));
check('worker 回传白名单字段而非整份 state',
  /userId:\s*text\(user\.userId\)/.test(worker) && !/postMessage/.test(worker));
check('worker 收到收藏后落库并改写标题',
  /MSG\.CAPTURE/.test(worker) && /writeBoard\(board\)/.test(worker) && /document\.title\s*=\s*next/.test(worker));
check('worker 不注册周期任务', !/setInterval\s*\(/.test(worker) && !/setTimeout\s*\(/.test(worker));
const contentCode = content.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
check('content 零定时器，也不依赖后台会被节流的 rAF',
  !/setInterval\s*\(/.test(contentCode) && !/setTimeout\s*\(/.test(contentCode) &&
  !/requestAnimationFrame/.test(contentCode) && /queueMicrotask/.test(contentCode));
check('路由感知用 DOM 变更 + URL 比较，不打 isolated world 的 history 补丁',
  /MutationObserver/.test(content) && /location\.href === lastHref/.test(content) &&
  !/proto\[name\]\s*=/.test(content));
check('content 用 Shadow DOM 且不挂首页',
  /attachShadow/.test(content) && /kind === 'unknown'/.test(content));
check('content 读不到字段时降级待确认而非卡在骨架',
  /const status = state \? result\.status : 'unreadable'/.test(content));
check('白名单读取器精确索引、绝不取首条',
  /hasOwnProperty\.call\(map, id\)/.test(fieldsSrc) && !/Object\.keys\(map\)\s*\[\s*0\s*\]/.test(fieldsSrc));
check('消息协议里 READ_PAGE 与 CAPTURE 分离', MSG.READ_PAGE !== MSG.CAPTURE);

/* ---- 5. M3/M4：账号卡事实与笔记网格筛选（views.ts 纯函数） ---- */
const seedNote = (id, savedAt, annotation, tags) => ({
  id, title: `笔记${id}`, accountId: 'a1', accountName: '花扑HUAPU', avatar: '',
  domainId: 'd1', directionId: 'r1', domainName: '串珠领域', directionName: '做手链的',
  annotation, tags, savedAt, tabTitle: `花扑HUAPU · 笔记${id}`, href: `https://www.xiaohongshu.com/explore/${id}`
});
const seedTree = {
  version: 1,
  domains: [{
    id: 'd1', name: '串珠领域', createdAt: 1, directions: [{
      id: 'r1', name: '做手链的', createdAt: 1, accounts: [
        { id: 'a1', name: '花扑HUAPU', avatar: '', noteIds: ['n1', 'n2', 'n3'], createdAt: 1, annotation: '值得长期跟' },
        { id: 'a2', name: '白玉小铺', avatar: '', noteIds: ['n4'], createdAt: 1 }
      ]
    }]
  }],
  notes: {
    n1: seedNote('n1', 100, '配色参考', ['蓝色']),
    n2: seedNote('n2', 200, '', []),
    n3: seedNote('n3', 300, '照抄', ['蓝色', '待复刻']),
    n4: { ...seedNote('n4', 400, '', []), accountId: 'a2', accountName: '白玉小铺' }
  },
  lastPath: null
};
const facts = accountFacts(seedTree, 'a1');
check('账号卡事实：收进红笺 / 批注数 / 最近收藏都能从树里数出来',
  facts.saved === 3 && facts.annotated === 2 && facts.lastSavedAt === 300);
check('账号卡事实：不存在的账号是零值而不是抛错',
  accountFacts(seedTree, 'ghost').saved === 0);
check('网格筛选：按领域 / 方向 / 账号收窄',
  filterNotes(seedTree, { ...EMPTY_FILTERS, domainId: 'd1' }).length === 4 &&
  filterNotes(seedTree, { ...EMPTY_FILTERS, accountId: 'a1' }).length === 3);
check('网格筛选：有批注 + 标签 + 搜索',
  filterNotes(seedTree, { ...EMPTY_FILTERS, annotatedOnly: true }).length === 2 &&
  filterNotes(seedTree, { ...EMPTY_FILTERS, tag: '蓝色' }).length === 2 &&
  filterNotes(seedTree, { ...EMPTY_FILTERS, query: '白玉' }).length === 1);
check('网格筛选：结果永远按收藏时间倒序',
  (() => { const l = filterNotes(seedTree, EMPTY_FILTERS); return l[0].id === 'n4' && l[3].id === 'n1'; })());
check('标签清单去重排序', allTags(seedTree).join(',') === '待复刻,蓝色');

/* ---- AI 任务包（2026-11-28）：技能模板 + 任务 + 数据快照，交给用户自己的 AI 工具 ---- */
const aitask = buildAitaskBundle(seedTree, '把账号按主题重新分类', new Date('2026-11-28T12:00:00'));
check('AI 任务包：两个文件名带日期（技能 .md + 数据 .json）',
  aitask.skillName === '红笺-AI任务-2026-11-28.md' && aitask.dataName === '红笺-数据-2026-11-28.json');
check('AI 任务包：数据快照 JSON 往返后与原树一致',
  JSON.stringify(JSON.parse(aitask.dataJson)) === JSON.stringify(seedTree));
check('AI 任务包：任务原文嵌进「本次任务」段，引用它的文件名也写进技能',
  aitask.skillMd.includes('## 本次任务') && aitask.skillMd.endsWith('把账号按主题重新分类\n') &&
  aitask.skillMd.includes('`红笺-数据-2026-11-28.json`'));
check('AI 任务包：技能里钉住边界与输出契约',
  aitask.skillMd.includes('不许发明') && aitask.skillMd.includes('删除类动作默认不做') &&
  aitask.skillMd.includes('红笺-已整理.json') && aitask.skillMd.includes('version` 保持 `1') &&
  aitask.skillMd.includes('不应该去访问任何网站'));
check('AI 任务包：预设起点 ≥4 个、互不相同、每条都说得清',
  AITASK_PRESETS.length >= 4 && new Set(AITASK_PRESETS.map(p => p.label)).size === AITASK_PRESETS.length &&
  AITASK_PRESETS.every(p => p.task.length >= 10));
check('账号批注：同名账号挂多处也一起改', (() => {
  const twice = { ...seedTree, domains: [{
    ...seedTree.domains[0],
    directions: [
      seedTree.domains[0].directions[0],
      { id: 'r2', name: 'ins 风', createdAt: 1, accounts: [{ ...seedTree.domains[0].directions[0].accounts[0], noteIds: [] }] }
    ]
  }] };
  const b = setAccountAnnotation(twice, 'a1', '照这个方向跟');
  const spots = b.domains[0].directions
    .map(r => r.accounts.find(a => a.id === 'a1')?.annotation)
    .filter(Boolean);
  return spots.length === 2 && spots[0] === '照这个方向跟';
})());

/* ---- 6. M5：阅读器序列 ---- */
const order = readerOrder(seedTree);
check('阅读器序列按收藏时间倒序', order.map(n => n.id).join(',') === 'n4,n3,n2,n1');
const nb = readerNeighbors(seedTree, 'n3');
check('阅读器翻页：上一篇更新 / 下一篇更早 / 计数正确',
  nb.index === 1 && nb.total === 4 && nb.prev?.id === 'n4' && nb.next?.id === 'n2');
check('阅读器边界：头尾各缺一边', (() => {
  const head = readerNeighbors(seedTree, 'n4');
  const tail = readerNeighbors(seedTree, 'n1');
  const gone = readerNeighbors(seedTree, 'ghost');
  return head.prev === null && head.next?.id === 'n3' &&
    tail.next === null && tail.prev?.id === 'n2' && gone.index === -1;
})());
check('收藏时间措辞：今天 / 昨天 / N 天前 / 本地日期', (() => {
  const now = new Date('2026-11-21T12:00:00+08:00').getTime();
  return formatSavedAt(now, now) === '今天收' &&
    formatSavedAt(now - 24 * 3600 * 1000, now) === '昨天收' &&
    formatSavedAt(now - 3 * 24 * 3600 * 1000, now) === '3 天前收' &&
    /收$/.test(formatSavedAt(now - 30 * 24 * 3600 * 1000, now));
})());

/* ---- 7. M7：LRU 休眠判定（lru.ts 纯函数） ---- */
function makeTabs(count, offset = 0, patch = () => ({})) {
  return Array.from({ length: count }, (_, i) => ({
    id: offset + i + 1,
    host: 'www.xiaohongshu.com',
    active: false, pinned: false, audible: false, discarded: false, loading: false,
    lastAccessed: 1000 + i,
    ...patch(i)
  }));
}
check('LRU：没超上限就一个都不动',
  evaluateDiscard(makeTabs(15), LRU_DEFAULTS).length === 0 &&
  evaluateDiscard(makeTabs(14), { enabled: true, threshold: 15 }).length === 0);
check('LRU：超上限时休眠最久未看的，只休多出来的那些',
  evaluateDiscard(makeTabs(17), { enabled: true, threshold: 15 }).join(',') === '1,2');
check('LRU：正在看的 / 正在响 / 正在加载 / 已休眠 / 钉住的不碰', (() => {
  const tabs = makeTabs(18, 0, i => {
    if (i === 0) return { active: true };
    if (i === 1) return { audible: true };
    if (i === 2) return { loading: true };
    if (i === 3) return { discarded: true };
    if (i === 4) return { pinned: true };
    return {};
  });
  const doomed = evaluateDiscard(tabs, { enabled: true, threshold: 15 });
  return doomed.length === 3 && !doomed.includes(1) && !doomed.includes(2) &&
    !doomed.includes(3) && !doomed.includes(4) && !doomed.includes(5) && doomed.join(',') === '6,7,8';
})());
check('LRU：只数小红书标签页，别家页面不在管理范围', (() => {
  const tabs = [...makeTabs(16), ...Array.from({ length: 20 }, (_, i) => ({
    id: 900 + i, host: 'example.com', active: false, pinned: false,
    audible: false, discarded: false, loading: false, lastAccessed: 5000 + i
  }))];
  return evaluateDiscard(tabs, { enabled: true, threshold: 15 }).length === 1 &&
    countActive(tabs) === 16;
})());
check('LRU：开关关掉就完全不动', evaluateDiscard(makeTabs(30), { enabled: false, threshold: 15 }).length === 0);
check('LRU：主机名判定只认 xiaohongshu.com 及其子域',
  isXhsHost('www.xiaohongshu.com') && isXhsHost('xiaohongshu.com') &&
  !isXhsHost('fakexiaohongshu.com') && !isXhsHost('') && !isXhsHost('xhs.com'));
check('LRU：设置坏了回默认值并把上限夹在 3..50',
  validateLruSettings(null).threshold === 15 &&
  validateLruSettings({ threshold: 99 }).threshold === 50 &&
  validateLruSettings({ threshold: 1 }).threshold === 3 &&
  validateLruSettings({ enabled: false }).enabled === false);

/* ---- 8. worker 的 M5.8 / M7 静态约束 ---- */
check('worker 打开的是独立管理页', worker.includes('manager/manager.html'));
check('worker 注册了 LRU 状态与手动执行两条消息',
  worker.includes('MSG.LRU_STATUS') && worker.includes('MSG.LRU_RUN') && worker.includes('MSG.LRU_SET'));
check('worker 的自动休眠设置只写本地设置键、过 validateLruSettings 校验',
  worker.includes('LRU_KEY') && worker.includes('validateLruSettings'));
check('worker 的休眠由标签页事件驱动（onCreated/onRemoved/onActivated/onUpdated）',
  ['chrome.tabs.onCreated', 'chrome.tabs.onRemoved', 'chrome.tabs.onActivated', 'chrome.tabs.onUpdated']
    .every(name => worker.includes(name)));
check('worker 只休眠不关闭（红线：绝不 tabs.remove）',
  !/tabs\.remove/.test(worker) && !/tabs\.close/.test(worker));
check('阅读并进管理页：readview 承担阅读，直链 ?read= 深链，不再有 reader 入口',
  !read('src/manager/App.tsx').includes('reader/reader.html') &&
  read('src/manager/App.tsx').includes('data-readview') &&
  read('src/manager/index.tsx').includes("params.get('read')") &&
  read('src/sidepanel/App.tsx').includes('goManager({ noteId: note.id })') &&
  read('src/shared/download.ts').includes("getURL?.('manager/manager.html')"));

/* ---- 9. 行内入口锚点选择（dom.ts 纯函数，2026-11-21 真机整改） ---- */
check('锚点：没有标题信息时回退文档顺序（旧行为）', (() => {
  const picked = pickAuthorAnchor(
    [{ top: 500, left: 20, right: 200, lcaArea: 9e6 }, { top: 90, left: 900, right: 1000, lcaArea: 9e6 }],
    { top: null, left: null, right: null }
  );
  return picked === 0;
})());
check('锚点：贴近笔记标题的作者行胜出，浮层里的同作者诱饵被排除', (() => {
  const picked = pickAuthorAnchor(
    [
      { top: 727, left: 324, right: 508, lcaArea: 1.6e6 },   // 左侧浮层里的同作者链接（真机踩坑）
      { top: 109, left: 1150, right: 1240, lcaArea: 2.1e5 }  // 详情栏作者行
    ],
    { top: 167, left: 1176, right: 1500 }
  );
  return picked === 1;
})());
check('锚点：竖向再近，不同列的同作者链接也要让位', (() => {
  const picked = pickAuthorAnchor(
    [
      { top: 168, left: 1000, right: 1100, lcaArea: 1.2e6 }, // 和标题几乎同高但在别的列
      { top: 109, left: 1150, right: 1240, lcaArea: 2.1e5 }  // 详情栏作者行
    ],
    { top: 167, left: 1176, right: 1500 }
  );
  return picked === 1;
})());
check('锚点：竖向距离打平时取更紧的公共容器', (() => {
  const picked = pickAuthorAnchor(
    [
      { top: 100, left: 1150, right: 1240, lcaArea: 9e6 },
      { top: 100, left: 1150, right: 1240, lcaArea: 2e5 }
    ],
    { top: 167, left: 1176, right: 1500 }
  );
  return picked === 1;
})());
check('行内入口真的用打分挑锚点（而不是全文档第一个）',
  content.includes('noteAnchorFor') && read('src/content/dom.ts').includes('pickAuthorAnchor'));
/* ---- 10. 星标 / 账号归纳字段 / 右键记笔记（2026-11-22 接线轮） ---- */
check('星标：收藏可带星标',
  capture(emptyBoard(), { ...payload, starred: true }, 1000).board.notes[NOTE_ID].starred === true);
check('星标：不带就是 false（旧数据同形状）',
  first.board.notes[NOTE_ID].starred === false);
check('星标：toggleStar 开关一次',
  toggleStar(first.board, NOTE_ID).notes[NOTE_ID].starred === true &&
  toggleStar(toggleStar(first.board, NOTE_ID), NOTE_ID).notes[NOTE_ID].starred === false);
check('星标：清单按收藏时间倒序', (() => {
  const two = capture(toggleStar(first.board, NOTE_ID), { ...payload, noteId: 'cccccccccccccccccccccccc', starred: true }, 9000).board;
  return starredNotes(two).map(n => n.id).join(',') === 'cccccccccccccccccccccccc,' + NOTE_ID;
})());
check('账号归纳：备注与标签落进账号节点', (() => {
  const r = capture(emptyBoard(), { ...payload, kind: 'account', noteId: null, annotation: '值得长期跟', tags: ['高产', '周一上新'] }, 1000);
  const a = r.board.domains[0].directions[0].accounts[0];
  return a.annotation === '值得长期跟' && a.tags.join(',') === '高产,周一上新';
})());
check('账号标签：setAccountTags 全挂载点一起改', (() => {
  const r = capture(emptyBoard(), { ...payload, kind: 'account', noteId: null, annotation: '', tags: [] }, 1000);
  const b = setAccountTags(r.board, USER_ID, ['值得长期跟']);
  return b.domains[0].directions[0].accounts[0].tags.join(',') === '值得长期跟';
})());
check('随手记 id：同路径稳定、不同路径不同、与笔记 id 不混',
  derivePageNoteId('/explore/x') === derivePageNoteId('/explore/x') &&
  derivePageNoteId('/explore/x') !== derivePageNoteId('/') &&
  derivePageNoteId('/explore/x').startsWith('pg-'));
check('worker：右键菜单只挂小红书、把划选原文转给 content',
  worker.includes('contextMenus.create') && worker.includes('documentUrlPatterns') &&
  worker.includes('MSG.CONTEXT_NOTE') && worker.includes('info.selectionText') &&
  worker.includes('xiaohongshu.com'));
check('content：监听右键转发，非笔记页用随手记 id',
  content.includes('MSG.CONTEXT_NOTE') && content.includes('derivePageNoteId'));
/* ---- 11. 收纳箱（草稿态，2026-11-22） ---- */
const drafts = [
  { id: '69d378d0000000001a02abf1', kind: 'note', title: '打开中的笔记',
    href: 'https://www.xiaohongshu.com/explore/69d378d0000000001a02abf1',
    authorName: '花扑HUAPU', authorId: USER_ID, avatar: AVATAR, suggest: '串珠领域', sweptAt: 1000 },
  { id: 'bbbbbbbbbbbbbbbbbbbbbbbb', kind: 'profile', title: '晶石记事的主页',
    href: 'https://www.xiaohongshu.com/user/profile/bbbbbbbbbbbbbbbbbbbbbbbb',
    authorName: '晶石记事', authorId: 'bbbbbbbbbbbbbbbbbbbbbbbb', avatar: '', sweptAt: 1000 },
  { id: 'cccccccccccccccccccccccc', kind: 'page', title: '随手逛逛的页',
    href: 'https://www.xiaohongshu.com/search_result', authorName: '', authorId: '', avatar: '', sweptAt: 1000 }
];
const staged = sweepIntoInbox(emptyInbox(), emptyBoard(), drafts, 1000);
check('收纳箱：笔记/主页/普通页三类草稿都进箱',
  staged.added === 3 && staged.inbox.items.length === 3 &&
  staged.inbox.items.map(i => i.kind).join(',') === 'note,profile,page');
check('收纳箱：已经收藏过的笔记 / 已收过的账号 / 同地址不进箱', (() => {
  const again = sweepIntoInbox(staged.inbox, first.board, drafts, 2000);
  return again.added === 0 && again.skipped === 3;
})());
check('收纳箱：同一页面不重复进箱',
  sweepIntoInbox(staged.inbox, emptyBoard(), drafts, 2000).added === 0);
check('收纳箱：去掉过的页面不再被扫回来', (() => {
  const dismissed = inboxDismiss(staged.inbox, 'bbbbbbbbbbbbbbbbbbbbbbbb');
  const again = sweepIntoInbox(dismissed, emptyBoard(), drafts, 2000);
  return again.added === 0 && again.skipped === 3 &&
    dismissed.dismissed.includes('bbbbbbbbbbbbbbbbbbbbbbbb') &&
    again.inbox.items.some(i => i.id === '69d378d0000000001a02abf1');
})());
check('收纳箱：收进红笺出箱并记 dismissed', (() => {
  const after = inboxAccept(staged.inbox, '69d378d0000000001a02abf1');
  return after.items.length === 2 && after.dismissed.includes('69d378d0000000001a02abf1');
})());
check('收纳箱：坏形状回空箱，绝不抛错',
  validateInbox(null).items.length === 0 && validateInbox({ version: 9 }).items.length === 0 &&
  validateInbox('不是箱子').items.length === 0);
check('收纳箱：草稿转收藏动作——作者未知记成随手记、主页转账号', (() => {
  const draft = staged.inbox.items.find(i => i.kind === 'note');
  const payload = inboxItemPayload(draft, { domainId: 'd', directionId: 'r', label: '收纳箱 / 打开中的页面' }, '批注', ['引文'], true);
  const pageDraft = staged.inbox.items.find(i => i.kind === 'page');
  const pagePayload = inboxItemPayload(pageDraft, { domainId: 'd', directionId: 'r', label: 'x' }, '', [], false);
  return payload.kind === 'note' && payload.accountName === '花扑HUAPU' &&
    payload.annotation === '批注' && payload.starred === true &&
    pagePayload.kind === 'note' && pagePayload.accountName === '随手记';
})());
check('标签页级草稿：剥查询串、按路径定类型、带领域建议', (() => {
  const d = tabDraftFromUrl('https://www.xiaohongshu.com/explore/79d378d0000000001b02abf2?xsec_token=ABC', '第二页 暖色的叠戴灵感', 1000);
  return !!d && d.id === '79d378d0000000001b02abf2' && d.href === 'https://www.xiaohongshu.com/explore/79d378d0000000001b02abf2' &&
    d.kind === 'note' && d.suggest === '串珠领域';
})());
check('标签页级草稿与快照用同一个 id（兜底不会绕过「已经收藏过」）', (() => {
  const note = tabDraftFromUrl('https://www.xiaohongshu.com/explore/79d378d0000000001b02abf2', 't', 1000);
  const prof = tabDraftFromUrl('https://www.xiaohongshu.com/user/profile/5f1a2b3c4d5e6f708192a3b4', 't', 1000);
  const page = tabDraftFromUrl('https://www.xiaohongshu.com/search_result/?keyword=x', '搜索结果', 1000);
  return note.id === '79d378d0000000001b02abf2' && prof.id === '5f1a2b3c4d5e6f708192a3b4' &&
    page.id.startsWith('pg-') &&
    sweepIntoInbox(emptyInbox(), capture(emptyBoard(), { ...payload, noteId: note.id, href: note.href }, 1000).board,
      [note], 2000).added === 0;
})());
check('标签页级草稿：主页页签 → profile、未知页 → page',
  tabDraftFromUrl('https://www.xiaohongshu.com/user/profile/5f1a2b3c4d5e6f708192a3b4', 't', 1000).kind === 'profile' &&
  tabDraftFromUrl('https://www.xiaohongshu.com/', '首页', 1000).kind === 'page');
check('收纳箱：storage 键独立于树（rednote.inbox.v1）',
  INBOX_KEY === 'rednote.inbox.v1');
check('worker：一键归纳写收纳箱并广播 INBOX_CHANGED',
  worker.includes('MSG.SWEEP_TABS') && worker.includes('sweepIntoInbox') &&
  worker.includes('writeInbox') && worker.includes('MSG.INBOX_CHANGED') &&
  worker.includes("url: ['*://xiaohongshu.com/*', '*://*.xiaohongshu.com/*']"));
check('worker：右键收纳此页（OneTab 式直达收纳箱）+ 标签页级兜底',
  worker.includes('MENU_STASH') && worker.includes('tabDraftFromUrl') && worker.includes('updateInboxBadge'));
check('content：应答归纳快照（首页等 unknown 页跳过）',
  content.includes('MSG.SWEEP_PAGE') && content.includes("kind: 'unknown'"));

check('收纳箱：草稿转收藏动作——作者未知记成随手记、主页转账号', (() => {
  const draft = staged.inbox.items.find(i => i.kind === 'note');
  const payload = inboxItemPayload(draft, { domainId: 'd', directionId: 'r', label: '收纳箱 / 打开中的页面' }, '批注', ['引文'], true);
  const profileDraft = staged.inbox.items.find(i => i.kind === 'profile');
  const profilePayload = inboxItemPayload(profileDraft, { domainId: 'd', directionId: 'r', label: 'x' }, '', [], false);
  return payload.kind === 'note' && payload.accountName === '花扑HUAPU' &&
    payload.annotation === '批注' && payload.starred === true &&
    profilePayload.kind === 'account' && profilePayload.accountId === 'bbbbbbbbbbbbbbbbbbbbbbbb';
})());
check('收纳箱：storage 键独立于树（rednote.inbox.v1）',
  INBOX_KEY === 'rednote.inbox.v1');
check('worker：一键归纳写收纳箱并广播 INBOX_CHANGED',
  worker.includes('MSG.SWEEP_TABS') && worker.includes('sweepIntoInbox') &&
  worker.includes('writeInbox') && worker.includes('MSG.INBOX_CHANGED') &&
  worker.includes("url: ['*://xiaohongshu.com/*', '*://*.xiaohongshu.com/*']"));
check('content：应答归纳快照（首页等 unknown 页跳过）',
  content.includes('MSG.SWEEP_PAGE') && content.includes("kind: 'unknown'"));
check('领域建议：二级规则——水晶页签命中 串珠领域 / 水晶',
  (() => { const p = suggestPath('明日·十二星座幸运水晶', ''); return p.domain === '串珠领域' && p.direction === '水晶'; })());
check('领域建议：主页标题命中 银饰 / 珍珠 / 手作 / 做手链的', (() => {
  return suggestPath('借月的小银班', '').direction === '银饰' &&
    suggestPath('White velvet 白丝绒', '').direction === '珍珠' &&
    suggestPath('长沙海信广场摆摊中', '').direction === '手作' &&
    suggestPath('花朴HUAPU', '').direction === '做手链的';
})());
check('领域建议：英文关键词 crystal / jewelry', (() => {
  return suggestPath("L's crystal", '').direction === '水晶' &&
    suggestPath('Harvesting Jewelry小禾', '').direction === '银饰';
})());
check('领域建议：无命中返回空', suggestDomain('随便逛逛', '') === '');
check('收纳箱：草稿带完整建议路径（领域 / 方向）', (() => {
  const crystal = sweepIntoInbox(emptyInbox(), emptyBoard(), [{ kind: 'note',
    id: 'eeeeeeeeeeeeeeeeeeeeeeee', title: '十二星座幸运 水晶手串推荐', href: 'h',
    author: { name: '山还是山', userId: 'cccccccccccccccccccccccc', avatar: '' } }], 1000);
  return crystal.inbox.items[0].suggest === '串珠领域 / 水晶';
})());
check('收纳箱：主页草稿自动补作者（标题剥「 - 小红书」）', (() => {
  const prof = sweepIntoInbox(emptyInbox(), emptyBoard(), [{ kind: 'profile',
    id: 'dddddddddddddddddddddddd', title: '山还是山-hyland水晶 - 小红书', href: 'h', author: null }], 1000);
  return prof.inbox.items[0].authorName === '山还是山-hyland水晶';
})());
check('收纳箱：草稿把正文/发布时间/主页资料一起带进箱', (() => {
  const box = sweepIntoInbox(emptyInbox(), emptyBoard(), [
    { id: 'eeeeeeeeeeeeeeeeeeeeeeee', kind: 'note', title: '带正文的草稿', href: 'https://www.xiaohongshu.com/explore/eeeeeeeeeeeeeeeeeeeeeeee',
      authorName: '花扑HUAPU', authorId: 'u-1', avatar: '', cover: 'https://img/x.jpg',
      body: '蓝晶雾蓝色，配 0.3mm 银线。', postedAt: '2026-09-14 发布 · 山东', sweptAt: 1 },
    { id: 'ffffffffffffffffffffffff', kind: 'profile', title: '白玉小铺 - 小红书', href: 'https://www.xiaohongshu.com/user/profile/ffffffffffffffffffffffff',
      authorName: '白玉小铺', authorId: 'u-2', avatar: 'https://img/a.jpg',
      profile: { redId: 'baiyu', ipLocation: '苏州', bio: '和田玉小铺。' }, sweptAt: 1 }
  ], 1000);
  const note = box.inbox.items.find(i => i.kind === 'note');
  const prof = box.inbox.items.find(i => i.kind === 'profile');
  return note.body.includes('蓝晶雾蓝色') && note.postedAt.includes('2026-09-14') &&
    prof.profile.redId === 'baiyu' && prof.profile.bio.includes('和田玉');
})());
check('收纳箱：草稿 → 收藏动作把正文与主页资料落进 payload', (() => {
  const box = sweepIntoInbox(emptyInbox(), emptyBoard(), [
    { id: 'eeeeeeeeeeeeeeeeeeeeeeee', kind: 'note', title: '带正文的草稿', href: 'h1',
      authorName: '花扑HUAPU', authorId: 'u-1', avatar: '', body: '正文在这里', postedAt: '2026-09-14 发布', sweptAt: 1 },
    { id: 'ffffffffffffffffffffffff', kind: 'profile', title: '白玉小铺', href: 'h2',
      authorName: '白玉小铺', authorId: 'u-2', avatar: '', profile: { redId: 'baiyu' }, sweptAt: 1 }
  ], 1000);
  const notePayload = inboxItemPayload(box.inbox.items[0], { domainId: '', directionId: '', label: 'x' }, '', [], false);
  const profPayload = inboxItemPayload(box.inbox.items[1], { domainId: '', directionId: '', label: 'x' }, '', [], false);
  const saved = capture(emptyBoard(), notePayload, 1000).board;
  const withAcc = capture(emptyBoard(), profPayload, 1000).board;
  const account = withAcc.domains[0].directions[0].accounts[0];
  return notePayload.body === '正文在这里' && notePayload.postedAt === '2026-09-14 发布' &&
    saved.notes['eeeeeeeeeeeeeeeeeeeeeeee'].body === '正文在这里' &&
    profPayload.body === undefined && profPayload.profile.redId === 'baiyu' &&
    account.profile.redId === 'baiyu';
})());
check('收纳箱：主页草稿先落账号，同一批笔记按作者挂到它下面', (() => {
  const box = sweepIntoInbox(emptyInbox(), emptyBoard(), [
    { id: 'eeeeeeeeeeeeeeeeeeeeeeee', kind: 'note', title: '白玉的新品', href: 'h1',
      authorName: '白玉小铺', authorId: 'u-2', avatar: '', suggest: '串珠领域', sweptAt: 1 },
    { id: 'ffffffffffffffffffffffff', kind: 'profile', title: '白玉小铺 - 小红书', href: 'h2',
      authorName: '白玉小铺', authorId: 'u-2', avatar: '', suggest: '串珠领域', sweptAt: 1 }
  ], 1000);
  const r = autoOrganizeBySuggestion(box.inbox, emptyBoard(), 2000);
  const accounts = r.board.domains.flatMap(d => d.directions.flatMap(x => x.accounts));
  return r.organized === 2 && r.accounts === 1 && r.notes === 1 &&
    accounts.length === 1 && accounts[0].id === 'u-2' &&
    accounts[0].noteIds.length === 1 && noteCount(r.board) === 1 &&
    !r.board.domains.some(d => d.name === '未分类');
})());
check('收纳箱：建议标签规整成两段（旧数据只有领域 → 补「待整理」）',
  suggestionLabel('串珠领域 / 水晶') === '串珠领域 / 水晶' &&
  suggestionLabel('传统消费') === '传统消费 / 待整理' &&
  suggestionLabel('') === '' && suggestionLabel(undefined) === '');check('收纳箱：无建议草稿落到树里最重的领域「/ 待整理」',
  fallbackLabel(first.board) === '串珠领域 / 待整理' &&
  fallbackLabel(emptyBoard()) === INBOX_FALLBACK_LABEL);
check('收纳箱：一键整理把整箱搬进工作台（有建议按建议、没建议进主力领域、树上已有的不重复挂）', (() => {
  const stagedAll = sweepIntoInbox(emptyInbox(), emptyBoard(), drafts, 1000).inbox;
  const r = autoOrganizeBySuggestion(stagedAll, first.board, 5000);
  const paths = listPaths(r.board).map(p => p.label);
  const account = r.board.domains
    .flatMap(d => d.directions.flatMap(x => x.accounts.map(a => `${d.name} / ${x.name} / ${a.name}`)))
    .find(x => x.includes('晶石记事'));
  const loose = Object.values(r.board.notes).filter(n => n.accountName === '随手记');
  return r.organized === 2 && r.already === 1 && r.unsorted === 2 &&
    r.fallback === '串珠领域 / 待整理' &&
    r.inbox.items.length === 0 && r.inbox.dismissed.length === 3 &&
    paths.includes('串珠领域 / 待整理') &&
    account === '串珠领域 / 待整理 / 晶石记事' &&
    loose.length === 1 && loose[0].directionName === '待整理' &&
    drafts.every(d => r.inbox.dismissed.includes(d.id));
})());


check('worker：孤儿页自愈——应答不到就重新注入 content script',
  worker.includes('ensureContentScript') && worker.includes("files: ['content/placeholder.js']"));
check('content：归纳快照带上正文 / 发布时间 / 主页资料',
  content.includes('noteBody()') && content.includes('notePostedAt()') && content.includes('profileFacts()'));
check('worker：右键菜单含一键归纳入口',
  worker.includes('红笺 · 归纳打开中的页面') && worker.includes('goManager({ inbox: true })'));
check('content：注入前清掉孤儿宿主，避免双面板',
  content.includes('getElementById(HOST_ID)') && content.includes('staleHost.remove()'));

check('多选：一并收进红笺（出箱 + 逐个 dismissed）', (() => {
  const ids = drafts.map(d => d.id).slice(0, 2);
  const after = inboxAcceptMany(staged.inbox, ids);
  return after.items.length === 1 && ids.every(id => after.dismissed.includes(id));
})());
check('多选：一并去掉', (() => {
  const after = inboxDismissMany(staged.inbox, drafts.map(d => d.id));
  return after.items.length === 0 && after.dismissed.length === 3;
})());
check('领域建议：串珠关键词扩充（银/首饰/欧泊/jewelry）',
  suggestDomain('借月的小银班', '') === '串珠领域' && suggestDomain('Alano 原创首饰', '') === '串珠领域' &&
  suggestDomain('欧泊-小红书搜索', '') === '串珠领域' && suggestDomain('Harvesting Jewelry小禾', '') === '串珠领域');
check('manifest：contextMenus 权限已申请',
  manifest.permissions.includes('contextMenus'));

/* 2026-11-24：锚点选择从 index.tsx 搬进 dom.ts（纯函数，门禁可直接测），
 * 这里钉住「锚点找的是平台关注按钮、入口优先嵌进那一行、嵌不进去才浮层」；
 * 「真的嵌进作者行、跟着一行滚、放不下退回浮层」由 tests/test-content-anchors.cjs 实测。 */
check('行内入口跟随平台「关注」按钮排在同一组',
  read('src/content/dom.ts').includes('noteAnchorFor') &&
  read('src/content/dom.ts').includes('findFollowButtonNear') &&
  read('src/content/dom.ts').includes('profileAnchor') &&
  content.includes('placeBeside') &&
  read('src/content/App.tsx').includes('data-inline-anchor'));

check('行内入口优先真嵌入平台那一行（只插 flex 行，嵌不进去才退回浮层）',
  read('src/content/dom.ts').includes('inlineRowCandidates') &&
  /flex/.test(read('src/content/dom.ts')) &&
  !/flex\|grid/.test(read('src/content/dom.ts')) &&
  content.includes('insertBefore') && content.includes('INLINE_HOST_ID') &&
  content.includes('attachInline') && content.includes('detachInline') &&
  read('src/content/App.tsx').includes('createPortal'));

/* 2026-11-24 用户：「做成弹窗放到中间来吧，做大些」。收藏面板是带遮罩的居中对话框，
   不是贴右下的浮层；Esc / 点遮罩 / 右上角 × 三条关闭路径都要在。 */
check('收藏面板是居中弹窗（遮罩 + 两栏 + 三条关闭路径），不再是右下浮层',
  read('src/content/App.tsx').includes('rn-capture-layer') &&
  read('src/content/App.tsx').includes('rn-capture__scrim') &&
  read('src/content/App.tsx').includes('rn-capture__close') &&
  read('src/content/App.tsx').includes('aria-modal="true"') &&
  /grid-template-columns:minmax\(0,1fr\) minmax\(0,1\.05fr\)/.test(read('src/styles/sheet.ts')) &&
  !/right:20px;bottom:144px/.test(read('src/styles/sheet.ts')) &&
  /if \(open\) setOpen\(false\)/.test(read('src/content/App.tsx')));

const passed = results.filter(r => r.ok).length;
console.log(`\n结果 ${passed}/${results.length}，${results.length - passed} 项失败`);
if (passed !== results.length) process.exit(1);
