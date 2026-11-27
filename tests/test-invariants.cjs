/* 红笺 · 扩展源码红线门禁 · TASK.md T4 / COMPLIANCE.md §3
 *
 * 为什么存在：红线写在文档里，第一次赶工就会被越过。这个脚本让 R2/R3/R4/R6
 * 变成一条会失败的命令。零依赖（只用 node 内置模块），提交前随手就能跑。
 *
 * 两条设计纪律（CONTEXT.md §3.2）：
 *   1. 扫描器本身必须能失败 —— 喂一段违规代码，它必须抓出来；
 *   2. 扫描器不能扫了个空目录还报全绿 —— 枚举到的文件数必须够，否则直接失败。
 *
 * 扫描根 = extension/ + src/（2026-11-14 22:54 补：T2 判据落在 src/content/，
 * 只扫 extension/ 会留下红线盲区），不扫 tests/ 自身（自测片段是内存里的字符串，不落盘）。
 * 注释会被剥离后再扫代码标识符，避免「解释红线的一句话」把自己判成违规；
 * 但用户可见文案单独扫，注释不算文案，字符串字面量与 HTML 文本算。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');
const SRC_DIR = path.join(ROOT, 'src');
const SCANNABLE = new Set(['.js', '.ts', '.jsx', '.tsx', '.mjs', '.cjs', '.html', '.css', '.json']);

/* 代码标识符类红线 —— 在剥离注释后的代码上跑 */
const CODE_RULES = [
  ['R2 周期任务/轮询', /\bsetInterval\s*\(/],
  ['R4 主动联网 fetch', /\bfetch\s*\(/],
  ['R4 主动联网 XHR', /\bXMLHttpRequest\b/],
  ['R4 主动联网 sendBeacon', /\bsendBeacon\s*\(/],
  ['R4 主动联网 WebSocket', /\bWebSocket\s*\(/],
  ['R4 主动联网 EventSource', /\bEventSource\s*\(/],
  ['R4 主动联网 axios/$.ajax', /\baxios\b|\$\.ajax\s*\(/],
  ['R3 接口签名 x-s/x-t', /\bx-s\b|\bx-t\b/],
  ['R3 签名字段 sign/xsec', /\bsign\b|\bxsec[A-Za-z_]*\b/],
  ['R5 登录态 Cookie', /\bchrome\.cookies\b|\bcookieStore\b|\bdocument\.cookie\b/],
  ['R5 请求拦截 webRequest', /\bchrome\.webRequest\b/],
  ['R5 远程脚本注入', /\bimportScripts\s*\(/]
];

/* 用户可见文案类红线 —— R6 */
const BANNED_COPY = /采集|爬取|批量|抓取/;

function stripComments(source, ext) {
  if (ext === '.html') return source.replace(/<!--[\s\S]*?-->/g, ' ');
  if (ext === '.json') return source; // 标准 JSON 无注释；字符串里的 // 由状态机保护

  let out = '';
  let i = 0;
  let quote = null;
  let state = 'code'; // code | line | block
  while (i < source.length) {
    const c = source[i];
    const n = source[i + 1];
    if (state === 'line') {
      if (c === '\n' || c === '\r') { state = 'code'; out += c; } else out += ' ';
      i += 1; continue;
    }
    if (state === 'block') {
      if (c === '*' && n === '/') { out += '  '; i += 2; state = 'code'; continue; }
      out += (c === '\n' || c === '\r') ? c : ' ';
      i += 1; continue;
    }
    if (quote) {
      out += c;
      if (c === '\\') { out += n || ''; i += 2; continue; }
      if (c === quote) quote = null;
      i += 1; continue;
    }
    if (c === '/' && n === '/') { out += '  '; i += 2; state = 'line'; continue; }
    if (c === '/' && n === '*') { out += '  '; i += 2; state = 'block'; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; out += c; i += 1; continue; }
    out += c; i += 1;
  }
  return out;
}

/* 只取「会被用户看到」的文字：manifest 的名称描述、HTML 可见文本、JS 字符串字面量 */
function userCopy(raw, ext) {
  if (ext === '.json') {
    try {
      const obj = JSON.parse(raw);
      return [obj.name, obj.short_name, obj.description,
        obj.action && obj.action.default_title].filter(Boolean).join('\n');
    } catch (error) { return ''; }
  }
  if (ext === '.html') {
    return raw
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&[a-z]+;/gi, ' ');
  }
  if (/^\.(js|ts|jsx|tsx|mjs|cjs)$/.test(ext)) {
    const code = stripComments(raw, ext);
    const strings = [];
    const re = /'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\])*)`/g;
    let match;
    while ((match = re.exec(code)) !== null) strings.push(match[1] || match[2] || match[3] || '');
    return strings.join('\n');
  }
  return '';
}

function analyze(raw, ext) {
  const violations = [];
  const code = stripComments(raw, ext);
  for (const [label, re] of CODE_RULES) {
    if (re.test(code)) violations.push(label);
  }
  if (BANNED_COPY.test(userCopy(raw, ext))) violations.push('R6 违禁文案');
  return violations;
}

function listFiles(dir) {
  const found = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (SCANNABLE.has(path.extname(entry.name).toLowerCase())) found.push(full);
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return found;
}

const results = [];
const record = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

/* ---- 自测 1：扫描器必须能抓出违规代码（永远返回空的检查器比没有更危险） ---- */
const evil = [
  "setInterval(() => {}, 1000);",
  "fetch('https://example.invalid/api');",
  "const sign = 'x-s';",
  "chrome.cookies.getAll({});",
  "new XMLHttpRequest();"
].join('\n');
const evilHits = analyze(evil, '.js');
record('扫描器自测：违规代码被抓出',
  evilHits.length >= 4,
  `命中 ${evilHits.length} 类：${evilHits.join('、')}`);

/* ---- 自测 2：注释里解释红线不该被判违规（剥离注释有效） ---- */
const explained = '// 这里绝不能出现 fetch() 或 setInterval()\nconst answer = 42;';
record('扫描器自测：注释不算代码',
  analyze(explained, '.js').length === 0);

/* ---- 自测 3：字符串里的违禁文案必须被抓 ---- */
record('扫描器自测：违禁文案被抓出',
  analyze('const label = "一键批量导出";', '.js').includes('R6 违禁文案'));

/* ---- 自测 4：不能扫了个空目录还报全绿 ---- */
const extFiles = listFiles(EXT_DIR);
record('扫描根有效：枚举到骨架文件',
  extFiles.length >= 6,
  `${extFiles.length} 个文件`);

/* ---- 自测 5：src/ 一旦存在就必须纳入扫描，不许留红线盲区 ---- */
const srcFiles = listFiles(SRC_DIR);
record('扫描根有效：src/ 判据源码已纳入',
  srcFiles.some(f => f.endsWith(path.join('content', 'extract.ts'))),
  `${srcFiles.length} 个文件`);

const files = [...extFiles, ...srcFiles];

/* ---- 实扫：每一个扩展源码 / 判据源码文件 ---- */
for (const file of files) {
  const ext = path.extname(file).toLowerCase();
  const raw = fs.readFileSync(file, 'utf8');
  const hits = analyze(raw, ext);
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  record(`源码红线：${rel}`, hits.length === 0, hits.length ? hits.join('、') : '');
}

const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} 项通过`);
if (passed !== results.length) process.exit(1);
