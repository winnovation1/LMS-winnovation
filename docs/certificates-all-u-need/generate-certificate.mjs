// Usage: node generate-certificate.mjs certificate-template.html sample.json output-name
// npm i qrcode puppeteer
import fs from 'fs';
import QRCode from 'qrcode';
import puppeteer from 'puppeteer';

const [, , templatePath, dataPath, outName = 'certificate'] = process.argv;
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

data.qr_code = await QRCode.toDataURL(data.verify_url, {
  margin: 0, width: 400, color: { dark: '#1F2937', light: '#ffffff' },
});

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const html = fs.readFileSync(templatePath, 'utf8')
  .replace(/\{\{(\w+)\}\}/g, (_, k) => esc(data[k]));

const browser = await puppeteer.launch();
const page = await browser.newPage();
await page.setViewport({ width: 1123, height: 794, deviceScaleFactor: 2 });
await page.setContent(html, { waitUntil: 'networkidle0' });
await page.waitForSelector('body[data-ready]');
await (await page.$('#certificate')).screenshot({ path: `${outName}.png` });
await page.emulateMediaType('print');
await page.pdf({ path: `${outName}.pdf`, format: 'A4', landscape: true, printBackground: true });
await browser.close();
console.log(`Created ${outName}.pdf and ${outName}.png`);
