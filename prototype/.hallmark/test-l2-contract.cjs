/**
 * L2 / D5 契约门禁
 *
 * 把三份硬约束变成会失败的命令：
 *   ① 第三份样本（22:17）证明 note.noteDetailMap 容器可达、作者字段当时未定位；
 *   ② 第四份样本（22:54）定位作者字段为 noteDetailMap[<urlId>].note.user，
 *      白名单只取 userId / nickname / avatar，token 类字段必须排除；
 *   ③ D5 例外已由用户拍板 B：账号主页 state 优先，笔记页仍 DOM 为主。
 *
 * 只读，不联网，不改任何文件。运行：node prototype/.hallmark/test-l2-contract.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const FIXDIR = path.join(ROOT, 'prototype', '.hallmark', 'fixtures');
const FIX3 = path.join(FIXDIR, 'xhs-notedetailmap-real-20261114.json');
const FIX4 = path.join(FIXDIR, 'xhs-noteauthor-real-20261114.json');
const STATE = path.join(ROOT, 'STATE.json');
const TASK = path.join(ROOT, '.agent', 'context', '1114_PAUSE_红笺诊断探针与合规门禁交接', 'TASK.md');
const COMPLIANCE = path.join(ROOT, 'COMPLIANCE.md');
const REQUIREMENTS = path.join(ROOT, '小红书树状管理插件-需求文档.md');
const EXTRACT = path.join(ROOT, 'src', 'content', 'extract.ts');
const EXTRACT_TEST = path.join(ROOT, 'tests', 'test-extract.mjs');
const INVARIANTS = path.join(ROOT, 'tests', 'test-invariants.cjs');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail ? ' :: ' + String(detail).slice(0, 220) : '')); }
}
function readText(p) { return fs.readFileSync(p, 'utf8'); }
function readFixture(p) {
  const raw = fs.readFileSync(p);
  return { noBom: !(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf), data: JSON.parse(raw.toString('utf8')) };
}
function stripComments(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\r\n]*/g, ' ');
}

// ---- 1. 第三份样本：历史事实守恒（不许为了「看起来已完成」而改写） ----
const f3 = readFixture(FIX3);
check('第三份样本无 BOM 且为合法 JSON', f3.noBom && !!f3.data);
const r3 = f3.data.resultAsReported || {};
const v3 = f3.data.verdict || {};
check('第三份：声明「作者字段未定位」（历史事实）', /未定位/.test(f3.data._status || ''), f3.data._status);
check('第三份：hasMap / mapKeys / hasNote 守恒', r3.hasMap === true && r3.mapKeys === 4 && r3.hasNote === true, JSON.stringify(r3));
check('第三份：noteKeys 与回传完全一致',
  JSON.stringify(r3.noteKeys) === JSON.stringify(['note', 'comments', 'currentTime', 'widgets', 'seoRobots']),
  JSON.stringify(r3.noteKeys));
check('第三份：authorKeys = null（n.user 确实不存在）', r3.authorKeys === null, JSON.stringify(r3.authorKeys));
const derived3 = Array.isArray(r3.authorKeys) && r3.authorKeys.length > 0;
check('第三份：verdict.authorFieldLocated 与样本事实一致', v3.authorFieldLocated === derived3);
check('第三份：要求按 URL 索引、禁止取 map 首条', v3.currentIdIndexedByUrl === true && v3.mustNotUseMapFirstEntry === true);
check('第三份：confirmed 恒 false', v3.confirmed === false);

// ---- 2. 第四份样本：当前真相 ----
const f4 = readFixture(FIX4);
check('第四份样本无 BOM 且为合法 JSON', f4.noBom && !!f4.data);
const r4 = f4.data.resultAsReported || {};
const v4 = f4.data.verdict || {};
check('第四份：声明「作者字段已定位」', /已定位/.test(f4.data._status || ''), f4.data._status);
check('第四份：hasInnerNote / hasCurrentId / mapKeys 守恒',
  r4.hasInnerNote === true && r4.hasCurrentId === true && r4.mapKeys === 4, JSON.stringify(r4));
check('第四份：innerKeys 含 user 与 noteId 等关键字段',
  ['user', 'noteId', 'title', 'desc', 'imageList', 'atUserList'].every(k => (r4.innerKeys || []).includes(k)),
  JSON.stringify(r4.innerKeys));
check('第四份：userKeys 恰为四项（三件套 + 一个必须排除的 token 字段）',
  JSON.stringify(r4.userKeys) === JSON.stringify(['userId', 'nickname', 'avatar', 'xsecToken']),
  JSON.stringify(r4.userKeys));
check('第四份：authorKeys = null（没有 .note.author 分支）', r4.authorKeys === null, JSON.stringify(r4.authorKeys));
check('第四份：verdict.authorFieldLocated = true', v4.authorFieldLocated === true, v4.authorFieldLocated);
check('第四份：作者路径是 note.user，不是 n.user', /note\.user/.test(v4.authorPath || '') && /\.user/.test(v4.wrongPath || ''));
check('第四份：身份白名单恰为三件套',
  JSON.stringify(v4.identityWhitelist) === JSON.stringify(['userId', 'nickname', 'avatar']),
  JSON.stringify(v4.identityWhitelist));
check('第四份：明确排除 token 类字段', (v4.mustExclude || []).includes('xsecToken'), JSON.stringify(v4.mustExclude));
check('第四份：仍禁止取 map 首条', v4.mustNotUseMapFirstEntry === true);
check('第四份：confirmed 恒 false（自动识别不算确认）', v4.confirmed === false);
check('第四份：零请求 / 零 DOM 变更 / 零存储写入',
  (f4.data.compliance || {}).networkRequests === 0 &&
  (f4.data.compliance || {}).domMutations === 0 &&
  (f4.data.compliance || {}).storageWrites === 0);
check('第四份：声明只读字段名与类型', /字段名/.test(f4.data._redaction || ''));

// ---- 3. 拍板 B 与 L2 结论必须真的落到依据文件 ----
const stateRaw = readText(STATE);
const state = JSON.parse(stateRaw);
const d5 = (state.open_questions || []).find(d => d.id === 'D5') || {};
check('STATE.json 的 D5 标记为已批准', /approved/i.test(d5.status || ''), d5.status);
check('STATE.json 的 D5 例外写明「账号主页 state 优先」', /state 优先/.test((d5.exception || '') + (d5.answer || '')));
check('STATE.json 仍保留 D5 主体「DOM 为主，state 兜底」', /DOM 为主/.test(d5.answer || ''), d5.answer);
check('STATE.json 同时记录「未定位」历史与「已定位」当前结论',
  /未定位/.test(stateRaw) && /已定位/.test(stateRaw));
check('STATE.json 的 fixture 清单含四份样本',
  (JSON.stringify(state.data_source?.field_probe?.fixtures || '') + JSON.stringify(state.files?.probe_fixtures || ''))
    .includes('xhs-noteauthor-real-20261114.json'));
check('STATE.json 记录 T2 实现文件与行为门禁', /src\/content\/extract\.ts/.test(stateRaw) && /test-extract\.mjs/.test(stateRaw));

const task = readText(TASK);
check('TASK.md 有 §15 记录作者字段定位与 T2 落地', /## 15\./.test(task));
check('TASK.md §11.2 L2 笔记页已改为「作者已定位」', /作者已定位/.test(task));
check('TASK.md §11.3 仍保留「不能取 map 首条」陷阱', /map 首条|mapKeys/.test(task));

const compliance = readText(COMPLIANCE);
check('COMPLIANCE.md §2.2 记录 D5 例外已获批准', /D5 例外已获批准|例外已批准/.test(compliance));
check('COMPLIANCE.md 仍写明不发任何网络请求', /不发任何网络请求/.test(compliance));
check('COMPLIANCE.md 记录白名单与 token 排除', /白名单/.test(compliance) && /token 类字段/.test(compliance));

const req = readText(REQUIREMENTS);
check('需求文档决策表不再写「待你拍板」', !/待你拍板，未擅自改 D5/.test(req));

// ---- 4. T2 实现：静态前置约束（在剥离注释后的真源码上跑） ----
check('extract.ts 已创建（T2 判据落地）', fs.existsSync(EXTRACT));
if (fs.existsSync(EXTRACT)) {
  const src = readText(EXTRACT);
  const code = stripComments(src);
  check('extract.ts 不得取映射表首条', !/Object\.keys\([^)]*\)\s*\[\s*0\s*\]/.test(code));
  check('extract.ts 必须按 URL id 精确索引（hasOwnProperty）', /hasOwnProperty/.test(code));
  check('extract.ts 必须走 note.user 内层', /inner\.user|note\.user/.test(code));
  check('extract.ts 源码不写 token 字段字面量（白名单驱动，也不碰 R3 红线）', !/xsec[A-Za-z_]*/.test(code));
  check('extract.ts 身份白名单恰为三件套', /NOTE_AUTHOR_FIELDS\s*=\s*\[\s*'userId'\s*,\s*'nickname'\s*,\s*'avatar'\s*\]/.test(code));
  check('extract.ts 两处白名单过滤（纵深防御，不许只留一层）',
    (code.match(/(?<!function )\bpick\(/g) || []).length >= 2,
    'pick 调用数 ' + (code.match(/(?<!function )\bpick\(/g) || []).length);
  check('extract.ts 不得把候选对象整体展开进结果（白名单驱动）',
    !/\.\.\.\s*(picked|raw|user|inner)\b/.test(code));
  check('extract.ts 绝不读取登录态身份分支', !/userInfo/.test(code));
  check('extract.ts 是纯函数：无联网 / 定时器 / 扩展 API / DOM 全局',
    !/\bfetch\s*\(|\bsetInterval\s*\(|\bchrome\.|\bdocument\.|\bwindow\./.test(code));
  check('extract.ts 的 confirmed 恒 false，且没有 true', /confirmed:\s*false/.test(code) && !/confirmed:\s*true/.test(code));
  check('extract.ts 导出 extract 与 parsePage', /export function extract\b/.test(code) && /export function parsePage\b/.test(code));
}

check('行为门禁直接 import 真 TS 判据（不测镜像）',
  fs.existsSync(EXTRACT_TEST) && /from '\.\.\/src\/content\/extract\.ts'/.test(readText(EXTRACT_TEST)));
check('红线扫描已把 src/ 纳入（无门禁盲区）',
  /SRC_DIR/.test(readText(INVARIANTS)));

console.log('\n结果 ' + pass + '/' + (pass + fail) + '，' + fail + ' 项失败');
process.exit(fail === 0 ? 0 : 1);
