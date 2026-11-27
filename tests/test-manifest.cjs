/* 红笺 · manifest 权限白名单门禁 · TASK.md T5 / COMPLIANCE.md §3
 *
 * 每一次扩权都必须先过这里：白名单是「允许清单」，不是「禁止清单」。
 * 出现 cookies / webRequest / <all_urls> 或任何非小红书的 host 域名，直接失败。
 *
 * 2026-11-22 显式扩权记录：+ contextMenus（右键「记个笔记」，只挂 xiaohongshu.com，
 * 先改白名单再申请 —— COMPLIANCE §3 的既定流程）。
 *
 * 同样带自测：把违规项注入到内存里的 manifest 副本，校验函数必须报错。
 * 不落盘、不改真实 manifest。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'extension');
const MANIFEST_PATH = path.join(EXT_DIR, 'manifest.json');

const ALLOWED_PERMISSIONS = ['storage', 'tabs', 'sidePanel', 'scripting', 'contextMenus'];
const HARD_FORBIDDEN = ['cookies', 'webRequest', 'webRequestBlocking', 'debugger', '<all_urls>', 'proxy', 'privacy'];
const HOST_RE = /^(?:\*|https):\/\/(?:\*\.)?xiaohongshu\.com\/\*$/;
const BANNED_COPY = /采集|爬取|批量|抓取/;

function validate(manifest, root) {
  const errors = [];

  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return ['manifest 不是对象'];
  }
  if (manifest.manifest_version !== 3) errors.push('manifest_version 必须是 3');

  const chromeMin = parseInt(String(manifest.minimum_chrome_version || '0'), 10);
  if (!(chromeMin >= 114)) errors.push('minimum_chrome_version 需 >= 114（sidePanel 的下限）');

  const permissions = Array.isArray(manifest.permissions) ? manifest.permissions : [];
  for (const item of permissions) {
    if (HARD_FORBIDDEN.includes(item)) errors.push(`禁用权限：${item}`);
    else if (!ALLOWED_PERMISSIONS.includes(item)) errors.push(`未列入白名单的权限：${item}`);
  }

  const hosts = Array.isArray(manifest.host_permissions) ? manifest.host_permissions : [];
  for (const item of hosts) {
    if (!HOST_RE.test(String(item))) errors.push(`越界的 host_permissions：${item}`);
  }
  if (manifest.optional_host_permissions && manifest.optional_host_permissions.length) {
    errors.push('不允许 optional_host_permissions（会绕过白名单）');
  }

  const scripts = Array.isArray(manifest.content_scripts) ? manifest.content_scripts : [];
  for (const [index, group] of scripts.entries()) {
    const matches = Array.isArray(group.matches) ? group.matches : [];
    for (const item of matches) {
      if (!HOST_RE.test(String(item))) errors.push(`content_scripts[${index}] 越界的 matches：${item}`);
    }
    if (group.all_frames === true) errors.push(`content_scripts[${index}] 不允许 all_frames`);
    for (const file of group.js || []) {
      if (!fs.existsSync(path.join(root, file))) errors.push(`引用了不存在的文件：${file}`);
    }
  }

  const worker = manifest.background && manifest.background.service_worker;
  if (!worker) errors.push('缺少 background.service_worker');
  else {
    if (/^https?:/i.test(worker)) errors.push('service worker 不能是远程地址');
    if (!fs.existsSync(path.join(root, worker))) errors.push(`引用了不存在的文件：${worker}`);
  }
  if (manifest.background && manifest.background.type && !['module', 'classic'].includes(manifest.background.type)) {
    errors.push('background.type 只能是 module 或 classic');
  }

  const panel = manifest.side_panel && manifest.side_panel.default_path;
  if (!panel) errors.push('缺少 side_panel.default_path');
  else if (!fs.existsSync(path.join(root, panel))) errors.push(`引用了不存在的文件：${panel}`);

  const icons = manifest.icons && typeof manifest.icons === 'object' ? manifest.icons : null;
  if (icons) {
    for (const [size, file] of Object.entries(icons)) {
      if (!fs.existsSync(path.join(root, file))) errors.push(`icons 引用了不存在的文件：${size} → ${file}`);
      if (!/^(16|32|48|64|128|256)$/.test(size)) errors.push(`icons 尺寸不标准：${size}`);
    }
    if (manifest.action && manifest.action.default_icon) {
      for (const file of Object.values(manifest.action.default_icon)) {
        if (!fs.existsSync(path.join(root, file))) errors.push(`action.default_icon 引用了不存在的文件：${file}`);
      }
    }
  }

  const csp = manifest.content_security_policy && manifest.content_security_policy.extension_pages;
  if (csp && /https?:\/\/|unsafe-eval/i.test(csp)) {
    errors.push('extension_pages CSP 不得引入远程脚本或 unsafe-eval');
  }
  if (manifest.externally_connectable) errors.push('不允许 externally_connectable');

  const copy = [manifest.name, manifest.short_name, manifest.description,
    manifest.action && manifest.action.default_title].filter(Boolean).join('\n');
  if (BANNED_COPY.test(copy)) errors.push('R6 名称/描述含违禁文案');

  return errors;
}

const results = [];
const record = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

let manifest = null;
try {
  manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  record('manifest.json 存在且可解析', true);
} catch (error) {
  record('manifest.json 存在且可解析', false, error.message);
}

const realErrors = manifest ? validate(manifest, EXT_DIR) : ['无法读取 manifest'];
record('真实 manifest 通过全部白名单检查', realErrors.length === 0, realErrors.join('；'));

if (manifest) {
  const clone = (extra) => JSON.parse(JSON.stringify(Object.assign({}, manifest, extra)));

  const withCookies = clone({ permissions: [...manifest.permissions, 'cookies'] });
  record('自测：加 cookies 必须失败',
    validate(withCookies, EXT_DIR).some(e => e.includes('cookies')));

  const withAllUrls = clone({ host_permissions: [...manifest.host_permissions, '<all_urls>'] });
  record('自测：加 <all_urls> 必须失败',
    validate(withAllUrls, EXT_DIR).some(e => e.includes('host_permissions')));

  const withExtra = clone({ permissions: [...manifest.permissions, 'downloads'] });
  record('自测：白名单外的权限必须失败',
    validate(withExtra, EXT_DIR).some(e => e.includes('downloads')));

  const withForeignHost = clone({ host_permissions: [...manifest.host_permissions, 'https://example.com/*'] });
  record('自测：非小红书域名必须失败',
    validate(withForeignHost, EXT_DIR).some(e => e.includes('example.com')));

  const withMissingFile = clone({
    side_panel: { default_path: 'sidepanel/does-not-exist.html' }
  });
  record('自测：引用不存在的文件必须失败',
    validate(withMissingFile, EXT_DIR).some(e => e.includes('不存在')));

  const withBadCopy = clone({ description: '一键批量采集全部笔记' });
  record('自测：违禁文案必须失败',
    validate(withBadCopy, EXT_DIR).some(e => e.includes('R6')));
}

const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} 项通过`);
if (passed !== results.length) process.exit(1);
