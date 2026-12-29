import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { zipSync } from 'fflate';
import { CUE_KEYS, cueGlyph, CUES } from '../packages/shared/cues.js';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const modelName = 'pose_landmarker_lite.task';
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/' + modelName;
const modelDigest = '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a';
const wasmRoot = 'node_modules/@mediapipe/tasks-vision/wasm/';
const loaderName = 'vision_wasm_internal.js';
const wasmName = 'vision_wasm_internal.wasm';
const local = 'dist/local';
const extension = 'dist/chrome-extension';
const web = 'dist/web';

async function modelBytes() {
  const cached = path.join('.cache', modelName);
  const verified = data => createHash('sha256').update(data).digest('hex') === modelDigest;
  const previous = await readFile(cached).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (previous && verified(previous)) return previous;
  const response = await fetch(modelUrl, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw Error('Model download failed with HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!verified(bytes)) throw Error('Downloaded model failed its SHA-256 check.');
  await mkdir('.cache', { recursive: true });
  await writeFile(cached, bytes);
  return bytes;
}

const { version } = JSON.parse(await readFile('package.json', 'utf8'));

async function bundle(target) {
  const result = await build({
    entryPoints: ['apps/' + target + '/main.js'], bundle: true, write: false,
    define: { __POSTURE_VERSION__: JSON.stringify(version) },
    format: 'iife', target: 'chrome116', minify: true, legalComments: 'inline',
  });
  return result.outputFiles[0].text;
}

async function archive(directory, filename) {
  const files = {};
  for (const name of (await readdir(directory, { recursive: true, withFileTypes: true }))) {
    if (!name.isFile()) continue;
    const full = path.join(name.parentPath, name.name);
    files[path.relative(directory, full).split(path.sep).join('/')] = await readFile(full);
  }
  const order = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b, 'en')));
  const packed = zipSync(order, { level: 6, mtime: new Date(2020, 0, 1) });
  await writeFile('dist/' + filename, packed);
}

const [model, loader, wasm, shell, monitor, scene, css, localJs, extJs, webJs, landing, webLaunch, webSupport, pkg, manifest] = await Promise.all([
  modelBytes(), readFile(wasmRoot + loaderName), readFile(wasmRoot + wasmName),
  readFile('packages/shared/shell.html', 'utf8'), readFile('packages/shared/monitor.html', 'utf8'),
  readFile('packages/shared/posture-scene.svg', 'utf8'),
  readFile('packages/shared/style.css', 'utf8'),
  bundle('local'), bundle('chrome-extension'), bundle('web'),
  readFile('apps/web/landing.html', 'utf8'), readFile('apps/web/launch.html', 'utf8'),
  readFile('apps/web/support.html', 'utf8'),
  readFile('package.json', 'utf8').then(JSON.parse),
  readFile('apps/chrome-extension/manifest.json', 'utf8').then(JSON.parse),
]);
if (pkg.version !== manifest.version) throw Error('Extension and package versions must match.');
const update = `
<section class="update" id="update" aria-label="Updates">
  <div class="update-row"><span>Posture Bot <span id="app-version"></span></span><button id="check-update" class="quiet">Check for updates</button></div>
  <p id="update-status" role="status"></p>
  <div class="update-actions" id="update-actions" hidden>
    <a id="update-download" class="button primary" href="#">Download update</a>
    <button id="update-restart" hidden>Restart Posture Bot</button>
  </div>
</section>`;
const brand = '<div class="brand"><span class="mark" aria-hidden="true"><i></i><i></i><i></i></span>Posture Bot</div>';
const compact = '<button id="compact" class="quiet" aria-pressed="false">Compact view</button>';
function renderMonitor(web = false) {
  return monitor.trim()
    .replace('<!-- app header -->', () => web ? '' : '<header>' + brand + compact + '</header>')
    .replace('<!-- launch actions -->', () => web ? webLaunch.trim() : '')
    .replace('<!-- app start -->', web ? '' : '<button id="start" class="primary">Start monitoring</button>')
    .replace('<!-- app demo -->', web ? '<button id="demo" class="quiet">Camera-free demo</button>' : '<button id="demo">Try demo</button>')
    .replace('<!-- compact action -->', () => web ? compact : '')
    .replace('<!-- footer -->', 'Camera frames and your stats stay on this device. No video is recorded.')
    .replace('<!-- posture scene -->', () => scene.trim())
    // The hosted web app is always current. Downloaded editions can check for a newer release.
    .replace('<!-- update -->', () => web ? '' : update.trim());
}
function page(style, scripts) {
  return shell.replace('<!-- styles -->', () => style)
    .replace('<!-- scripts -->', () => scripts)
    .replace('<!-- monitor -->', () => renderMonitor());
}
function supportURL(value) {
  if (!value) return '';
  const match = /^https:\/\/(?:www\.)?buymeacoffee\.com\/([a-z\d_-]+)\/?$/i.exec(value.trim());
  if (!match) throw Error('BUY_ME_A_COFFEE_URL must be a Buy Me a Coffee profile URL.');
  return 'https://buymeacoffee.com/' + match[1];
}
const coffee = supportURL(process.env.BUY_ME_A_COFFEE_URL);
const webPage = landing
  .replace('<!-- monitor -->', () => renderMonitor(true))
  .replace('<!-- cues -->', () => CUE_KEYS.map(key =>
    '<li>' + cueGlyph(key) + '<strong>' + CUES[key].label + '</strong><span>' + CUES[key].title + '</span></li>').join('\n          '))
  .replace('<!-- support -->', () => coffee ? webSupport.replace('<!-- support url -->', () => coffee).trim() : '');

const embedded = (id, bytes) => '<script type="application/octet-stream" id="' + id + '">' + bytes.toString('base64') + '</script>';
const thirdParty = await readFile('third-party/NOTICE.txt', 'utf8') + '\n' + await readFile('third-party/Apache-2.0.txt', 'utf8');
const singleFile = page('<style>' + css + '</style>', [
  embedded('loader', loader), embedded('wasm', wasm), embedded('model', model),
  '<script type="text/plain" id="third-party-licenses">' + thirdParty + '</script>',
  '<script>' + localJs.replace(/<\/script/gi, '<\\/script') + '</script>',
].join('\n'));

await Promise.all([local, extension, web].map(dir => rm(dir, { recursive: true, force: true })));
await mkdir(local, { recursive: true });
await mkdir(extension + '/assets', { recursive: true });
await Promise.all([
  writeFile(local + '/PostureBot.html', singleFile),
  writeFile(extension + '/index.html', page('<link rel="stylesheet" href="style.css">', '<script src="app.js"></script>')),
  writeFile(extension + '/app.js', extJs), writeFile(extension + '/style.css', css),
  writeFile(extension + '/assets/' + modelName, model), writeFile(extension + '/assets/' + loaderName, loader),
  writeFile(extension + '/assets/' + wasmName, wasm),
  ...['manifest.json', 'background.js', 'icons'].map(name => cp('apps/chrome-extension/' + name, extension + '/' + name, { recursive: true })),
  cp('third-party', extension + '/third-party', { recursive: true }),
]);
await mkdir(web, { recursive: true });
await Promise.all([
  writeFile(web + '/index.html', webPage),
  writeFile(web + '/app.js', webJs),
  ...['apple.svg', 'chrome.svg', 'buy-me-a-coffee.svg'].map(icon => cp('apps/web/' + icon, web + '/' + icon)),
  cp(extension + '/assets', web + '/assets', { recursive: true }),
  cp('third-party', web + '/third-party', { recursive: true }),
  cp('apps/web/images', web + '/images', { recursive: true }),
  cp('apps/chrome-extension/icons/128.png', web + '/icon.png'),
  readFile('apps/web/style.css', 'utf8').then(extra => writeFile(web + '/style.css', css + '\n' + extra)),
]);
await archive(local, 'posture-bot-local.zip');
await archive(extension, 'posture-bot-chrome.zip');
console.log('Built dist/web/, dist/local/PostureBot.html, dist/chrome-extension/ and both distribution ZIPs.');
