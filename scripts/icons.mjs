// Renders public/favicon.svg to the PNG icons the manifest and iOS need.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const square = svg.replace('rx="112"', 'rx="0"'); // iOS and maskable icons apply their own rounding
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, src] of [
  ['icon-192.png', 192, svg], ['icon-512.png', 512, svg],
  ['icon-512-maskable.png', 512, square], ['apple-touch-icon.png', 180, square],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${src}`);
  await page.screenshot({ path: new URL(`../public/${file}`, import.meta.url).pathname, omitBackground: true });
}
await browser.close();
