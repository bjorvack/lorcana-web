// Generates the committed fixture card art used by the e2e art test:
// renders a procedural frame gradient in chromium and saves it as webp at
// the documented convention path. Rerun if the fixture is lost.
import { writeFile, mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage();
const dataUrl = await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 90;
  const g = canvas.getContext('2d');
  const gradient = g.createLinearGradient(0, 0, 0, 90);
  gradient.addColorStop(0, '#8b2f2f');
  gradient.addColorStop(1, '#3a1212');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 64, 90);
  return canvas.toDataURL('image/webp', 0.8);
});
await browser.close();

const base64 = dataUrl.replace(/^data:image\/webp;base64,/, '');
await mkdir(new URL('../public/art/cards/', import.meta.url), { recursive: true });
await writeFile(
  new URL('../public/art/cards/aladdin-street-rat.webp', import.meta.url),
  Buffer.from(base64, 'base64'),
);
console.log('fixture art written:', base64.length, 'base64 chars');
