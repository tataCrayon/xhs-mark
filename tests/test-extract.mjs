/* 红笺 · T2 提取判据行为门禁
 *
 * 直接 import 真正的 src/content/extract.ts（Node 22 的类型擦除），不测镜像、不测复制品。
 * 运行：node --experimental-strip-types tests/test-extract.mjs
 *
 * 覆盖：L0 URL 解析 / D5=B 按页面类型分流 / L1 与 L2 交叉校验 / 禁止取映射表首条 /
 *       白名单排除 token 与正文等字段 / 骨架态语义 / confirmed 恒 false / 零副作用。
 */
import assert from 'node:assert/strict';
import { parsePage, extract } from '../src/content/extract.ts';

let pass = 0;
let fail = 0;
const check = (name, fn) => {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (error) { fail++; console.log('FAIL ' + name + ' :: ' + String(error.message).slice(0, 200)); }
};

const NOTE_ID = '69d378d0000000001a02abf1';
const PROFILE_ID = '5d3494ac000000001102c40e';
const SECRET = 'TOKEN_MUST_NOT_LEAK';

/* 第四份真实样本的字段结构，值全部是假的；首条刻意放别的作者 */
const noteState = () => ({
  note: {
    _rawValue: {
      noteDetailMap: {
        aaaaaaaaaaaaaaaaaaaaaaaa: {
          note: { user: { userId: 'other', nickname: '别人', avatar: 'other.png', xsecToken: SECRET } }
        },
        [NOTE_ID]: {
          note: {
            xsecToken: SECRET,
            lastUpdateTime: 1,
            title: '标题不该被读',
            user: { userId: 'author1', nickname: '作者甲', avatar: 'avatar1.png', xsecToken: SECRET },
            tagList: ['标签'],
            shareInfo: {},
            noteId: NOTE_ID,
            type: 'normal',
            desc: '正文不该被读',
            interactInfo: {},
            imageList: ['img.png'],
            atUserList: [{ nickname: '无关的人' }],
            time: 1
          },
          comments: {},
          currentTime: 1,
          widgets: {},
          seoRobots: {}
        },
        bbbbbbbbbbbbbbbbbbbbbbbb: { note: {} },
        cccccccccccccccccccccccc: { note: {} }
      }
    }
  }
});

const profileState = () => ({
  user: {
    userInfo: { redId: 'me', nickname: '我', desc: '登录用户 PII', userId: 'loggedIn' },
    userPageData: {
      _rawValue: {
        basicInfo: { nickname: '作者乙', redId: 'xhs123', ipLocation: '上海', desc: '简介' }
      }
    }
  }
});

const noteUrl = `https://www.xiaohongshu.com/explore/${NOTE_ID}?xsec_source=pc_search`;
const profileUrl = `https://www.xiaohongshu.com/user/profile/${PROFILE_ID}`;

function deepFreeze(obj) {
  if (obj && typeof obj === 'object') {
    for (const value of Object.values(obj)) deepFreeze(value);
    Object.freeze(obj);
  }
  return obj;
}

/* ---- L0 ---- */
check('L0：笔记页 URL 解析出 note 与笔记 ID', () => {
  assert.deepEqual(parsePage(noteUrl), { kind: 'note', id: NOTE_ID });
});
check('L0：账号主页 URL 解析出 profile 与作者 ID', () => {
  assert.deepEqual(parsePage(profileUrl), { kind: 'profile', id: PROFILE_ID });
});
check('L0：pathname 也能解析（SPA 路由传入相对路径）', () => {
  assert.deepEqual(parsePage(`/explore/${NOTE_ID}#comment`), { kind: 'note', id: NOTE_ID });
});
check('L0：搜索页 / 用户页 / 非法 ID 一律 unknown', () => {
  for (const url of ['/search_result?keyword=x', '/user/profile/not-an-id', '/explore/', '', 'https://example.invalid/explore/abc']) {
    assert.equal(parsePage(url).kind, 'unknown', url);
  }
});

/* ---- 笔记页：D5 原样，DOM 为主 ---- */
check('笔记页：L1 完整且与 L2 同作者时以 DOM 为主，不用 state 覆盖', () => {
  const r = extract({
    url: noteUrl,
    state: noteState(),
    dom: { userId: 'author1', nickname: 'DOM作者', avatar: 'dom.png' }
  });
  assert.equal(r.status, 'ok');
  assert.equal(r.identity.source, 'l1-dom');
  assert.equal(r.identity.userId, 'author1');
  assert.equal(r.identity.nickname, 'DOM作者');
  assert.equal(r.identity.avatar, 'dom.png');
  assert.equal(r.identity.confirmed, false);
});

check('笔记页：L1 缺席时 L2 按 URL id 精确兜底', () => {
  const r = extract({ url: noteUrl, state: noteState() });
  assert.equal(r.status, 'ok');
  assert.equal(r.identity.source, 'l2-state');
  assert.equal(r.identity.userId, 'author1');
  assert.equal(r.identity.nickname, '作者甲');
  assert.equal(r.identity.avatar, 'avatar1.png');
  assert.equal(r.identity.confirmed, false);
});

check('笔记页：绝不取映射表首条（首条是别的作者）', () => {
  const r = extract({ url: noteUrl, state: noteState() });
  assert.notEqual(r.identity.nickname, '别人');
  assert.notEqual(r.identity.userId, 'other');
});

check('笔记页：URL id 不在映射表时不回退首条 → unreadable', () => {
  const state = noteState();
  delete state.note._rawValue.noteDetailMap[NOTE_ID];
  const r = extract({ url: noteUrl, state });
  assert.equal(r.status, 'unreadable');
  assert.equal(r.identity, null);
});

check('笔记页：作者挂在 n.user（旧错误路径）时读不到，不猜', () => {
  const state = {
    note: { noteDetailMap: { [NOTE_ID]: {
      user: { userId: 'wrong', nickname: '错层', avatar: 'x.png' }
    } } }
  };
  const r = extract({ url: noteUrl, state });
  assert.equal(r.status, 'unreadable');
  assert.equal(r.identity, null);
});

check('笔记页：三件套不全时不出 identity', () => {
  const state = noteState();
  delete state.note._rawValue.noteDetailMap[NOTE_ID].note.user.avatar;
  const r = extract({ url: noteUrl, state });
  assert.equal(r.status, 'unreadable');
  assert.equal(r.identity, null);
});

check('笔记页：白名单外字段（token / 正文 / 图片 / 他人列表）全不进结果', () => {
  const r = extract({ url: noteUrl, state: noteState() });
  assert.deepEqual(Object.keys(r.identity).sort(), ['avatar', 'confirmed', 'nickname', 'source', 'userId']);
  const dumped = JSON.stringify(r);
  for (const leaked of [SECRET, '标题不该被读', '正文不该被读', '无关的人', 'img.png']) {
    assert.equal(dumped.includes(leaked), false, '泄漏: ' + leaked);
  }
});

check('笔记页：L1 与 L2 作者不一致 → 降级待确认，不落库', () => {
  const r = extract({
    url: noteUrl,
    state: noteState(),
    dom: { userId: 'someone-else', nickname: '另一个人', avatar: 'x.png' }
  });
  assert.equal(r.status, 'pending-confirmation');
  assert.equal(r.identity, null);
});

check('笔记页：L1 昵称不同但 userId 相同时仍以 L1 为准（不做文本投票）', () => {
  const r = extract({
    url: noteUrl,
    state: noteState(),
    dom: { userId: 'author1', nickname: '换个写法', avatar: 'dom.png' }
  });
  assert.equal(r.status, 'ok');
  assert.equal(r.identity.source, 'l1-dom');
});

/* ---- 账号主页：D5 = B，state 优先 ---- */
check('账号主页：L0 定 userId、L2 定资料、L1 交叉校验通过', () => {
  const r = extract({
    url: profileUrl,
    state: profileState(),
    dom: { userId: PROFILE_ID, nickname: '作者乙', avatar: 'avatar2.png' }
  });
  assert.equal(r.status, 'ok');
  assert.equal(r.identity.userId, PROFILE_ID);
  assert.equal(r.identity.nickname, '作者乙');
  assert.equal(r.identity.source, 'l2-state');
  assert.equal(r.identity.confirmed, false);
  assert.equal(r.profileInfo.redId, 'xhs123');
  assert.equal(r.profileInfo.ipLocation, '上海');
});

check('账号主页：绝不读取登录态分支里的昵称', () => {
  const r = extract({ url: profileUrl, state: profileState(), dom: { avatar: 'a.png' } });
  assert.notEqual(r.identity.nickname, '我');
  assert.equal(r.identity.nickname, '作者乙');
});

check('账号主页：userPageData 缺失时读不到，不回退登录态分支', () => {
  const state = { user: { userInfo: { nickname: '我', userId: 'loggedIn' } } };
  const r = extract({ url: profileUrl, state, dom: { avatar: 'a.png' } });
  assert.equal(r.status, 'unreadable');
  assert.equal(r.identity, null);
});

check('账号主页：L1 昵称与 L2 不一致 → 降级待确认', () => {
  const r = extract({
    url: profileUrl, state: profileState(),
    dom: { userId: PROFILE_ID, nickname: '不对劲', avatar: 'a.png' }
  });
  assert.equal(r.status, 'pending-confirmation');
  assert.equal(r.identity, null);
  assert.equal(r.profileInfo.nickname, '作者乙');
});

check('账号主页：L1 userId 与 L0 URL 不一致 → 降级待确认', () => {
  const r = extract({
    url: profileUrl, state: profileState(),
    dom: { userId: 'aaaaaaaaaaaaaaaaaaaaaaaa', nickname: '作者乙', avatar: 'a.png' }
  });
  assert.equal(r.status, 'pending-confirmation');
  assert.equal(r.identity, null);
});

check('账号主页：头像缺失时三件套不齐 → 降级待确认', () => {
  const r = extract({ url: profileUrl, state: profileState() });
  assert.equal(r.status, 'pending-confirmation');
  assert.equal(r.identity, null);
});

check('账号主页：资料输出只含白名单四个字段', () => {
  const r = extract({ url: profileUrl, state: profileState(), dom: { avatar: 'a.png' } });
  assert.deepEqual(Object.keys(r.profileInfo).sort(), ['desc', 'ipLocation', 'nickname', 'redId']);
});

/* ---- 边界与零副作用 ---- */
check('未知页：不产出身份，且完全不读 state', () => {
  let reads = 0;
  const guarded = new Proxy(profileState(), {
    get(target, key) { reads++; return target[key]; }
  });
  const r = extract({ url: '/search_result?keyword=x', state: guarded });
  assert.equal(r.kind, 'unknown');
  assert.equal(r.status, 'unreadable');
  assert.equal(r.identity, null);
  assert.equal(reads, 0);
});

check('零副作用：输入对象深度冻结后仍可提取（不写入任何输入）', () => {
  const state = deepFreeze(noteState());
  const r = extract({ url: noteUrl, state });
  assert.equal(r.status, 'ok');
  assert.equal(r.identity.userId, 'author1');
});

check('零副作用：state / dom 均为空时优雅降级，不抛异常', () => {
  for (const state of [null, undefined, {}, { note: null }, { user: null }]) {
    const r = extract({ url: noteUrl, state });
    assert.equal(r.status, 'unreadable');
  }
  const p = extract({ url: profileUrl, state: {} });
  assert.equal(p.status, 'unreadable');
});

check('D6：任何成功结果 confirmed 都恒为 false', () => {
  const cases = [
    extract({ url: noteUrl, state: noteState() }),
    extract({ url: noteUrl, state: noteState(), dom: { userId: 'author1', nickname: 'y', avatar: 'z' } }),
    extract({ url: profileUrl, state: profileState(), dom: { avatar: 'a.png' } })
  ];
  for (const r of cases) {
    assert.equal(r.status, 'ok');
    assert.equal(r.identity.confirmed, false);
  }
});

console.log(`\n结果 ${pass}/${pass + fail}，${fail} 项失败`);
process.exit(fail === 0 ? 0 : 1);
