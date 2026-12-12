// Renders html/*.html to PNG (for slides/WhatsApp) and one combined PDF.
// Run from the repo root: node docs/one-pagers/render.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const dir = __dirname;
(async () => {
  const browser = await chromium.launch();
  const files = fs.readdirSync(path.join(dir, 'html')).filter((f) => f.endsWith('.html')).sort();
  const page = await browser.newPage({ viewport: { width: 1600, height: 1130 }, deviceScaleFactor: 2 });
  for (const f of files) {
    await page.goto('file://' + path.join(dir, 'html', f));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(dir, f.replace('.html', '.png')) });
    console.log('png', f);
  }
  // Combined PDF: one landscape page per one-pager.
  const all = files.map((f) => fs.readFileSync(path.join(dir, 'html', f), 'utf8').match(/<body>([\s\S]*)<\/body>/)[1]).join('<div style="page-break-after:always"></div>');
  const css = fs.readFileSync(path.join(dir, 'html', files[0]), 'utf8').match(/<style>([\s\S]*?)<\/style>/)[1];
  const pdfPage = await browser.newPage();
  await pdfPage.setContent(`<html><head><style>${css}@page{size:1600px 1130px;margin:0}</style></head><body>${all}</body></html>`.replaceAll('../screenshots/', 'file://' + path.join(dir, 'screenshots') + '/'), { waitUntil: 'load' });
  await pdfPage.pdf({ path: path.join(dir, 'Forge-Loom-One-Pagers.pdf'), width: '1600px', height: '1130px', printBackground: true });
  console.log('pdf done');
  await browser.close();
})();
