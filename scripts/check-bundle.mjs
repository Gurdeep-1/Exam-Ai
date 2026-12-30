import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const root = 'dist/client';
const html = readFileSync(root + '/index.html', 'utf8');
// Include all entry scripts and modulepreloads. Each file compresses independently.
const initial = new Set(Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g), m => m[1]));
assert(initial.size, 'No JavaScript found in the production HTML');
let raw = 0;
let gzip = 0;
for (const path of initial) {
  const bytes = readFileSync(root + path);
  raw += bytes.length;
  gzip += gzipSync(bytes).length;
}
const sizes = readdirSync(root + '/assets')
  .filter(file => file.endsWith('.js'))
  .map(file => ({ file, bytes: statSync(root + '/assets/' + file).size }))
  .sort((a, b) => b.bytes - a.bytes);
console.log('Initial JS including preloads: %d bytes, %d gzip. Largest chunk: %s (%d bytes).',
  raw, gzip, sizes[0].file, sizes[0].bytes);
assert(gzip <= 125000, 'Initial JavaScript exceeds 125 kB gzip');
assert(sizes[0].bytes <= 500000, 'A JavaScript chunk exceeds 500 kB');
