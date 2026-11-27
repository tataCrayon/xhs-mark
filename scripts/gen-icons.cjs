/* 红笺 · 图标生成：icon.svg（128/48 大尺寸带后笺）+ icon-small.svg（32/16 简化变体）
 * 用法：node scripts/gen-icons.cjs
 */
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer-core');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'extension', 'icons');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const JOBS = [
  { size: 128, svg: 'icon.svg' },
  { size: 48, svg: 'icon.svg' },
  { size: 32, svg: 'icon-small.svg' },
  { size: 16, svg: 'icon-small.svg' }
];

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb', '--disable-lcd-text']
  });
  for (const job of JOBS) {
    const svgPath = path.join(OUT, job.svg);
    if (!fs.existsSync(svgPath)) { console.error('缺少 ' + job.svg); process.exit(1); }
    const svg = fs.readFileSync(svgPath, 'utf8');
    const page = await browser.newPage();
    await page.setViewport({ width: job.size, height: job.size, deviceScaleFactor: 1 });
    const html = `<!doctype html><html><head><style>*{margin:0;padding:0}svg{display:block;width:${job.size}px;height:${job.size}px}</style></head><body>${svg.replace('width="512" height="512"', `width="${job.size}" height="${job.size}"`)}</body></html>`;
    await page.setContent(html, { waitUntil: 'load' });
    await page.screenshot({ path: path.join(OUT, `icon${job.size}.png`), clip: { x: 0, y: 0, width: job.size, height: job.size } });
    await page.close();
    console.log(`icon${job.size}.png  ✓  (${job.svg})`);
  }
  await browser.close();
  console.log('icons generated');
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
