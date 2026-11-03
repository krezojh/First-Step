import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('..', import.meta.url));
const source = path.join(root, 'design-assets', 'originals');
const output = path.join(root, 'public', 'images');
await fs.mkdir(source, { recursive: true });
await fs.mkdir(output, { recursive: true });
for (const name of await fs.readdir(path.join(root, 'public'))) {
  if (!name.endsWith('.png')) continue;
  const from = path.resolve(root, 'public', name);
  const to = path.resolve(source, name);
  if (!from.startsWith(root) || !to.startsWith(root)) throw new Error('Invalid asset path');
  await fs.rename(from, to);
}
const names = ['gardenc', 'waterr', ...['crocus', 'bellis', 'anemone'].flatMap(id => Array.from({ length: 13 }, (_, i) => `${id}${i + 1}`))];
let originalBytes = 0;
let optimizedBytes = 0;
for (const name of names) {
  const input = path.join(source, `${name}.png`);
  const target = path.join(output, `${name}.webp`);
  const info = await sharp(input).webp({ lossless: true, effort: 6 }).toFile(target);
  originalBytes += (await fs.stat(input)).size;
  optimizedBytes += info.size;
}
console.log(`Lossless assets: ${(originalBytes / 1048576).toFixed(1)} MiB → ${(optimizedBytes / 1048576).toFixed(1)} MiB; original artwork preserved outside public/.`);
