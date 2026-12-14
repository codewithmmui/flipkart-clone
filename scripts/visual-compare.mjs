// Builds side-by-side images: reference capture (left) vs Kartzy at the same 1440×900 viewport (right).
// Inputs: docs/reference-screenshots/<page>-1440.jpg and docs/visual-comparison/<page>-desktop.png
// (the latter are written by `npm run test:visual`). Output: docs/visual-comparison/compare-<page>.png
import sharp from 'sharp';
import { existsSync } from 'fs';

const W = 720, H = 450, GAP = 16;
const pairs = [['home', 'home'], ['product', 'product'], ['search', 'search']];
const label = (text) => Buffer.from(`<svg width="${W}" height="28"><rect width="100%" height="100%" fill="#172337"/><text x="10" y="19" font-family="Helvetica" font-size="14" fill="#fff">${text}</text></svg>`);

for (const [ref, ours] of pairs) {
  const a = `docs/reference-screenshots/${ref}-1440.jpg`, b = `docs/visual-comparison/${ours}-desktop.png`;
  if (!existsSync(a) || !existsSync(b)) { console.log(`skip ${ref}: missing input`); continue; }
  const left = await sharp(a).resize(W, H, { fit: 'cover', position: 'top' }).png().toBuffer();
  const right = await sharp(b).extract({ left: 0, top: 0, width: 1440, height: 900 }).resize(W, H).png().toBuffer();
  await sharp({ create: { width: W * 2 + GAP, height: H + 28, channels: 3, background: '#ffffff' } })
    .composite([
      { input: label('Reference (captured Phase 1)'), left: 0, top: 0 }, { input: left, left: 0, top: 28 },
      { input: label('Kartzy demo, same 1440×900 viewport'), left: W + GAP, top: 0 }, { input: right, left: W + GAP, top: 28 },
    ])
    .png().toFile(`docs/visual-comparison/compare-${ref}.png`);
  console.log(`wrote docs/visual-comparison/compare-${ref}.png`);
}
