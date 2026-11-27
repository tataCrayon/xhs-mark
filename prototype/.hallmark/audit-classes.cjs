// Finds CSS classes used in HTML but never defined in any stylesheet, and classes defined
// but never used (dead selectors). Ignores state classes added by script at runtime.
const fs = require('node:fs');
const path = require('node:path');

const proto = path.join(__dirname, '..');
const htmlFiles = fs.readdirSync(proto).filter(name => name.endsWith('.html'));
const cssFiles = fs.readdirSync(proto).filter(name => name.endsWith('.css'));

const runtimeOnly = new Set(['is-selected', 'is-collapsed', 'is-active', 'is-write', 'workbench--category']);
const htmlClasses = new Set();
for (const file of htmlFiles) {
  const text = fs.readFileSync(path.join(proto, file), 'utf8');
  for (const match of text.matchAll(/class="([^"]+)"/g)) {
    match[1].split(/\s+/).filter(Boolean).forEach(name => htmlClasses.add(name));
  }
}

const cssText = cssFiles.map(file => fs.readFileSync(path.join(proto, file), 'utf8')).join('\n');
const cssClasses = new Set();
for (const match of cssText.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) cssClasses.add(match[1]);

const undefinedInCss = [...htmlClasses].filter(name => !cssClasses.has(name)).sort();
const unusedInHtml = [...cssClasses]
  .filter(name => !htmlClasses.has(name) && !runtimeOnly.has(name) && !name.startsWith('legend__'))
  .filter(name => !/^(visually-hidden|keep-motion|preview__|state__|field__|icon-btn|search__|seg__|chip|tag|btn|avatar|input|tree|node|crumb|rail|panel|block|statrow|tagrow|live-dot|num|figure|container|mt-|thumb|notecard|recents|profile|workbench|navigator|tree|meta|hero|sheet|dialog|split|grid|stack|band|spec|swatch|type|token|density|matrix|sample|wire|kanban|list|card|bar|meter|nav|search|topbar|reader|toolbar|empty|loading|toast|kbd|chips|seg|field)/.test(name));

console.log(JSON.stringify({ htmlClasses: htmlClasses.size, cssClasses: cssClasses.size, usedInHtmlButUnstyled: undefinedInCss, styledButUnused: unusedInHtml.slice(0, 40) }, null, 1));
