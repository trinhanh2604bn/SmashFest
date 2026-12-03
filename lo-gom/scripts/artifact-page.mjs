// Turn the Vite build (dist/) into a claude.ai Artifact: dist/artifact.html holds the page content without
// its own document skeleton (the Artifact host adds one), and dist/artifact-batches.json splits the other
// files into publishes of at most 250 files and 60 MB, each with its media type.
// Usage (from lo-gom, after npm run build): node scripts/artifact-page.mjs
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const head = html.slice(html.indexOf('<head>') + 6, html.indexOf('</head>'));
const body = html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'));
const keep = head.match(/<title>[\s\S]*?<\/title>|<meta name="(claude:viewport-fit-sides|theme-color)"[^>]*>|<link rel="stylesheet"[^>]*>/g) ?? [];
const scripts = head.match(/<script type="module"[^>]*><\/script>|<link rel="modulepreload"[^>]*>/g) ?? [];
writeFileSync(join(dist, 'artifact.html'), `${keep.join('\n')}\n${body.trim()}\n${scripts.join('\n')}\n`);

// Artifacts do not serve .glb, so each model becomes glTF JSON with its binary chunk embedded as a data URI
// (three.js GLTFLoader reads both forms), and the hashed URLs in the bundle are pointed at the new files.
const assetsDir = join(dist, 'assets');
const glbs = readdirSync(assetsDir).filter(name => name.endsWith('.glb'));
for (const name of glbs) {
  const data = readFileSync(join(assetsDir, name));
  if (data.toString('latin1', 0, 4) !== 'glTF') throw new Error(`${name} is not a GLB`);
  let offset = 12, json = null, bin = null;
  while (offset < data.length) {
    const length = data.readUInt32LE(offset), type = data.readUInt32LE(offset + 4);
    const chunk = data.subarray(offset + 8, offset + 8 + length);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8'));
    else if (type === 0x004e4942) bin = chunk;
    offset += 8 + length;
  }
  if (bin && json.buffers?.length) json.buffers[0].uri = `data:application/octet-stream;base64,${bin.toString('base64')}`;
  writeFileSync(join(assetsDir, name.replace(/\.glb$/, '.gltf.json')), JSON.stringify(json));
  rmSync(join(assetsDir, name));
}
const renamed = new Set(glbs);
const hdrs = readdirSync(assetsDir).filter(name => name.endsWith('.hdr'));
const renamedHDR = new Set(hdrs);
for (const name of hdrs) {
  const path = join(assetsDir, name);
  writeFileSync(join(assetsDir, name + '.json'), JSON.stringify(readFileSync(path).toString('base64')));
  rmSync(path);
}
for (const name of readdirSync(assetsDir).filter(file => file.endsWith('.js'))) {
  const path = join(assetsDir, name);
  const code = readFileSync(path, 'utf8');
  const next = code
    .replace(/([\w.-]+-[\w-]{8})\.glb(?=["'`])/g, (match, base) => (renamed.has(`${base}.glb`) ? `${base}.gltf.json` : match))
    .replace(/[\w.-]+-[\w-]{8}\.hdr(?=["'`])/g, match => renamedHDR.has(match) ? match + '.json' : match);
  if (next !== code) writeFileSync(path, next);
}
const left = readdirSync(assetsDir).filter(file => file.endsWith('.js'))
  .flatMap(file => [...readFileSync(join(assetsDir, file), 'utf8').matchAll(/[\w.-]+-[\w-]{8}\.glb(?=["'`])/g)].map(m => m[0]));
if (left.length) throw new Error(`Model URLs left unconverted: ${left.slice(0, 5).join(', ')}`);

const types = {
  '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.woff': 'font/woff',
};
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else files.push(path);
  }
})(dist);
const entries = files
  .map(path => ({ path: relative(dist, path).replaceAll('\\', '/'), size: statSync(path).size }))
  .filter(({ path }) => !['index.html', 'artifact.html', 'artifact-batches.json'].includes(path))
  .map(entry => ({ ...entry, contentType: types[extname(entry.path)] }));
const unknown = entries.filter(entry => !entry.contentType);
if (unknown.length) throw new Error(`No media type for ${unknown.map(entry => entry.path).join(', ')}`);
// Code and styles first so the first publish can already run; models and sounds after.
entries.sort((a, b) => (/\.(js|css)$/.test(b.path) - /\.(js|css)$/.test(a.path)) || a.path.localeCompare(b.path));
const batches = [];
let current = [], bytes = 0;
for (const entry of entries) {
  if (current.length >= 250 || bytes + entry.size > 60e6) { batches.push(current); current = []; bytes = 0; }
  current.push(entry);
  bytes += entry.size;
}
if (current.length) batches.push(current);
writeFileSync(join(dist, 'artifact-batches.json'), JSON.stringify(batches.map(batch => Object.fromEntries(
  batch.map(({ path, contentType }) => [path, { from: path, contentType }]),
))));
console.log(`artifact.html written; ${entries.length} files in ${batches.length} publishes:`,
  batches.map(batch => `${batch.length} files, ${(batch.reduce((sum, e) => sum + e.size, 0) / 1e6).toFixed(1)} MB`).join(' / '));
