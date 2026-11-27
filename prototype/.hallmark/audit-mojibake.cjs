// Flags Chinese text that was decoded with the wrong codec (mojibake) instead of real UTF-8.
// The tell is a cluster of characters from the GBK-misread ranges — they only show up when
// UTF-8 bytes were read as CP936. The patterns are written as \u escapes so this file does not
// match itself.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const skipDirs = new Set(['.git', 'node_modules', 'shots', 'img']);
const extensions = new Set(['.md', '.json', '.html', '.css', '.js', '.cjs', '.mjs', '.ps1', '.txt']);

// Classic mojibake lead characters: 锛 銆 鈥 鐨 勬 湰 浣 犱 簡 鍦 锛 ...
const suspicious = /[\u951b\u9286\u9225\u9428\u52ec\udc00-\udfff]/u;
const tellTale = /[\u7ee0-\u7eff\u9350-\u9fff]/u;

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (extensions.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

const files = walk(root, []);
const hits = [];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  text.split('\n').forEach((line, index) => {
    // A real Chinese line mixes 4e00-9fff broadly; mojibake lines are dense in the odd ranges.
    if (!tellTale.test(line)) return;
    const cjk = line.match(/[\u4e00-\u9fff]/gu) || [];
    const weird = line.match(/[\u7ee0-\u7eff\u9350-\u9fff]/gu) || [];
    if (cjk.length >= 4 && weird.length / cjk.length > 0.6) {
      hits.push({ file: path.relative(root, file), line: index + 1, text: line.trim().slice(0, 100) });
    }
    void suspicious;
  });
}

if (!hits.length) console.log('no mojibake found');
else for (const hit of hits) console.log(`${hit.file}:${hit.line}  ${hit.text}`);
console.log(`\nscanned ${files.length} text files, ${hits.length} suspicious line(s)`);
process.exitCode = hits.length ? 1 : 0;
