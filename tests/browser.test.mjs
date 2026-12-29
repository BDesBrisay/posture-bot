import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { unzipSync } from 'fflate';
import { sampleHistory } from '../packages/shared/demo.js';

async function extract(name, destination) {
  const files = unzipSync(await readFile(new URL('../dist/' + name, import.meta.url)));
  for (const [name, bytes] of Object.entries(files)) {
    const file = path.join(destination, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
}

async function state(page, expected, timeout = 15000) {
  await page.waitForFunction(s => [s, 'error'].includes(document.querySelector('#tile').dataset.state),
    expected, { timeout });
  assert.equal(await page.locator('#tile').getAttribute('data-state'), expected, await page.locator('#subtitle').innerText());
}

test('offline release archives work as a local file and an installed extension', { timeout: 180_000 }, async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'posture-bot-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const ext = path.join(temp, 'extension');
  await extract('posture-bot-chrome.zip', ext);
  await extract('posture-bot-local.zip', temp);
  const fixture = process.env.POSTURE_BOT_TEST_VIDEO;
  const args = ['--load-extension=' + ext, '--disable-extensions-except=' + ext,
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--enable-unsafe-swiftshader'];
  if (fixture) args.push('--use-file-for-fake-video-capture=' + path.resolve(fixture));
  const context = await chromium.launchPersistentContext(path.join(temp, 'profile'), { channel: 'chromium', args, headless: true });
  t.after(() => context.close());
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await context.setOffline(true);
  const external = [];
  context.on('request', req => { if (/^https?:/.test(req.url())) external.push(req.url()); });
  const local = pathToFileURL(path.join(temp, 'PostureBot.html')).href;
  const extensionUrl = new URL('index.html', worker.url()).href;

  await t.test('toolbar launcher focuses the existing companion on a second launch', async () => {
    await worker.evaluate(() => openCompanion());
    await worker.evaluate(() => openCompanion());
    const pages = context.pages().filter(p => p.url() === extensionUrl);
    assert.equal(pages.length, 1);
    await pages[0].close();
  });

  for (const [target, url] of [['local', local], ['extension', extensionUrl]]) {
    await t.test(target + ' demo, preferences and responsive layouts', async () => {
      const page = await context.newPage();
      try {
        await page.clock.install();
        await page.goto(url);
        await state(page, 'idle');
        await page.getByRole('button', { name: 'Try demo' }).click();
        await page.clock.runFor(4200);
        await state(page, 'good');
        assert.equal(await page.locator('video').evaluate(v => v.srcObject), null);
        await page.getByRole('button', { name: 'Float on top' }).click();
        await page.waitForFunction(() => documentPictureInPicture.window?.document.querySelector('#title')?.textContent === 'Good posture.');
        await page.clock.runFor(8500);
        await state(page, 'bad');
        assert.equal(await page.evaluate(() => documentPictureInPicture.window.document.querySelector('#title').textContent), 'Lift your head.');
        assert.match(await page.title(), /^Lift your head · /);
        await page.evaluate(() => documentPictureInPicture.window.close());
        assert.equal(await page.locator('#nudges').innerText(), '1');
        assert.equal(await page.locator('#stats-tag').innerText(), 'Sample data');
        assert.equal(await page.locator('#week-chart .day').count(), 7);
        assert.ok(await page.locator('#insights li').count() >= 1);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(await page.locator('#tile').evaluate(el => getComputedStyle(el).animationName), 'none');
        assert.ok(await page.locator('#cue-chart li').count() >= 3);
        assert.equal(await page.locator('#move-card').isVisible(), false);
        await page.clock.runFor(10_000);
        await state(page, 'good');
        // The demo's clock starts partway through, so a movement reminder is due by now.
        assert.equal(await page.locator('#title').innerText(), 'Time to move.');
        await page.getByRole('button', { name: 'In 10 minutes' }).click();
        assert.equal(await page.locator('#move-card').isVisible(), false);
        assert.equal(await page.locator('#title').innerText(), 'Good posture.');
        await page.clock.runFor(3000);
        await state(page, 'waiting');
        await page.clock.runFor(3100);
        await state(page, 'good');
        await page.setViewportSize({ width: 375, height: 740 });
        await page.getByRole('button', { name: 'Compact view' }).click();
        assert.equal(await page.getByRole('button', { name: 'Full view' }).isVisible(), true);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await page.getByRole('button', { name: 'End demo' }).click();
        await state(page, 'stopped');
        // Sample history belongs to the demo. Nothing it showed is kept.
        assert.equal(await page.locator('#stats').getAttribute('data-empty'), 'true');
        assert.equal(await page.evaluate(() => localStorage.getItem('posturebot.history')), null);
        await page.getByRole('button', { name: 'Full view' }).click();
        await page.locator('summary').click();
        await page.locator('#delay').selectOption('2000');
        await page.locator('#move').selectOption('30');
        await page.locator('#sound').check();
        await page.evaluate(() => { Notification.requestPermission = async () => 'denied'; });
        await page.locator('#notify').click();
        await page.waitForFunction(() => document.querySelector('#notify-note').textContent.includes('blocked'));
        assert.equal(await page.locator('#notify').isChecked(), false);
        await page.reload();
        assert.equal(await page.locator('#move').inputValue(), '30');
        assert.equal(await page.locator('#sound').isChecked(), true);
        assert.equal(await page.locator('#delay').inputValue(), '2000');
      } finally { await page.close(); }
    });

    await t.test(target + ' checks GitHub for a newer release only when asked', async () => {
      const page = await context.newPage();
      const before = external.length;
      let latest = '0.0.1';
      const asked = [];
      await page.route('https://api.github.com/**', route => {
        asked.push(route.request().url());
        route.fulfill({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({
          tag_name: 'v' + latest, html_url: 'https://github.com/BDesBrisay/posture-bot/releases/tag/v' + latest,
          assets: [{ name: 'posture-bot-' + (target === 'local' ? 'local' : 'chrome') + '.zip', browser_download_url: 'https://example.test/' + target + '.zip' }],
        }) });
      });
      try {
        await page.goto(url);
        const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
        assert.equal(await page.locator('#app-version').innerText(), pkg.version);
        assert.deepEqual(asked, []);
        await page.getByRole('button', { name: 'Check for updates' }).click();
        await page.waitForFunction(() => document.querySelector('#update').dataset.state === 'current');
        latest = '99.0.0';
        await page.getByRole('button', { name: 'Check for updates' }).click();
        await page.waitForFunction(() => document.querySelector('#update').dataset.state === 'available');
        assert.match(await page.locator('#update-status').innerText(), /99\.0\.0 is available/);
        assert.equal(await page.locator('#update-download').getAttribute('href'), 'https://example.test/' + target + '.zip');
        assert.equal(await page.getByRole('button', { name: 'Restart Posture Bot' }).isVisible(), target === 'extension');
        assert.equal(asked.length, 2);
        // Those two answered checks were the only requests to leave the app.
        assert.deepEqual(external.splice(before), asked);
      } finally { await page.close(); }
    });

    await t.test(target + ' handles denied permission and a camera arriving after cancellation', async () => {
      const page = await context.newPage();
      try {
        await page.goto(url);
        await page.evaluate(() => {
          navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
        });
        await page.getByRole('button', { name: 'Start monitoring' }).click();
        await state(page, 'error');
        assert.match(await page.locator('#subtitle').innerText(), /permission was denied/);
        await page.evaluate(() => {
          navigator.mediaDevices.getUserMedia = () => new Promise(resolve => { window.finishPermission = resolve; });
        });
        await page.getByRole('button', { name: 'Start monitoring' }).click();
        await page.getByRole('button', { name: 'Stop camera' }).click();
        await page.evaluate(() => {
          const stream = document.createElement('canvas').captureStream();
          window.lateTrack = stream.getVideoTracks()[0];
          window.finishPermission(stream);
        });
        await page.waitForFunction(() => window.lateTrack.readyState === 'ended');
        await state(page, 'stopped');
      } finally { await page.close(); }
    });

    await t.test(target + ' loads the real model, infers on fake camera frames and releases the device', async () => {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      try {
        await page.goto(url);
        await page.getByRole('button', { name: 'Start monitoring' }).click();
        // Chromium's default camera is a test pattern. An optional Y4M of a visible person permits positive calibration.
        await state(page, fixture ? 'good' : 'waiting', 35000);
        if (!fixture) assert.match(await page.locator('#subtitle').innerText(), /head and both shoulders/);
        await page.evaluate(() => { window.testTrack = document.querySelector('video').srcObject.getVideoTracks()[0]; });
        await page.getByRole('button', { name: 'Pause 5 min' }).click();
        await state(page, 'paused');
        assert.equal(await page.evaluate(() => window.testTrack.enabled), false);
        await page.getByRole('button', { name: 'Resume now' }).click();
        assert.equal(await page.evaluate(() => window.testTrack.enabled), true);
        await page.locator('summary').click();
        await page.getByRole('button', { name: 'Recalibrate' }).click();
        await state(page, fixture ? 'good' : 'waiting', 20000);
        await page.getByRole('button', { name: 'Stop camera' }).click();
        await state(page, 'stopped');
        assert.equal(await page.evaluate(() => window.testTrack.readyState), 'ended');
        assert.deepEqual(errors, []);
      } finally { await page.close(); }
    });
  }
  assert.deepEqual(external, []);
});

test('the web build runs the demo and camera at the GitHub Pages project subpath', { timeout: 60_000 }, async t => {
  const files = new URL('../dist/web/', import.meta.url);
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webp': 'image/webp' };
  const requests = [];
  const server = createServer(async (req, res) => {
    const basename = req.url.match(/^\/posture-bot\/((?:(?:assets|images)\/)?[a-z\d_.-]+)?$/)?.[1];
    try {
      if (!req.url.startsWith('/posture-bot/') || (basename === undefined && req.url !== '/posture-bot/'))
        throw Error('Unexpected path');
      const name = basename || 'index.html';
      const bytes = await readFile(new URL(name, files));
      requests.push(name);
      res.writeHead(200, { 'Content-Type': types[path.extname(name)] ?? 'application/octet-stream' }).end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 740 } });
  const external = [];
  page.on('request', req => { if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== origin) external.push(req.url()); });
  await page.clock.install();
  await page.goto(origin + '/posture-bot/');
  await state(page, 'idle');
  const choices = page.getByRole('group', { name: 'Ways to use Posture Bot' });
  assert.equal(await choices.getByRole('link').count(), 2);
  const start = choices.getByRole('button', { name: 'Try it on the web', exact: true });
  assert.equal(await choices.getByRole('button').count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Start monitoring', exact: true }).count(), 0);
  const tile = await page.locator('#tile').boundingBox();
  assert.ok((await start.boundingBox()).y > tile.y + tile.height);
  const release = 'https://github.com/BDesBrisay/posture-bot/releases/latest/download/';
  for (const [label, asset, icon] of [
    ['Download for Mac', 'posture-bot-macos.zip', 'apple.svg'],
    ['Chrome extension', 'posture-bot-chrome.zip', 'chrome.svg'],
  ]) {
    const button = choices.getByRole('link', { name: label, exact: true });
    assert.equal(await button.isVisible(), true);
    assert.equal(await button.getAttribute('href'), release + asset);
    assert.equal(await button.locator('img').getAttribute('src'), icon);
    assert.equal(await button.locator('img').evaluate(image => image.complete && image.naturalWidth > 0), true);
    assert.equal((await button.boundingBox()).y, (await start.boundingBox()).y);
  }
  const offline = page.getByRole('link', { name: 'Download the standalone offline file' });
  assert.equal(await offline.isVisible(), false);
  await page.getByText('Installation help', { exact: true }).click();
  assert.equal(await offline.getAttribute('href'), release + 'posture-bot-local.zip');
  assert.equal(await offline.isVisible(), true);
  await page.getByText('Installation help', { exact: true }).click();

  const support = page.getByRole('link', { name: 'Buy me a coffee', exact: true });
  if (process.env.BUY_ME_A_COFFEE_URL) {
    assert.equal(await support.isVisible(), true);
    assert.ok((await support.boundingBox()).y < 100);
    assert.match(await support.getAttribute('href'), /^https:\/\/buymeacoffee\.com\/[^/]+$/);
    assert.equal(await support.locator('img').evaluate(image => image.complete && image.naturalWidth > 0), true);
  } else {
    assert.equal(await support.count(), 0);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole('button', { name: 'Compact view' }).click();
  assert.equal(await start.isVisible(), true);
  assert.equal(await choices.getByRole('link', { name: 'Download for Mac' }).isVisible(), false);
  await page.getByRole('button', { name: 'Full view' }).click();
  assert.equal(await choices.getByRole('link', { name: 'Download for Mac' }).isVisible(), true);
  await page.getByRole('button', { name: 'Camera-free demo' }).click();
  await page.clock.runFor(1700);
  await state(page, 'calibrating');
  assert.ok(await page.locator('#tile').evaluate(node =>
    Number(node.style.getPropertyValue('--pose-progress'))) > 0.4);
  assert.equal(await page.locator('.pose-timer').evaluate(node => getComputedStyle(node).opacity), '0.9');
  await page.clock.runFor(2500);
  await state(page, 'good');
  assert.equal(await page.locator('video').evaluate(v => v.srcObject), null);
  assert.equal(requests.some(name => name.startsWith('assets/')), false);
  assert.equal(await start.isVisible(), false);
  const torso = page.locator('.pose-torso');
  const arm = page.locator('.pose-arm');
  const uprightArm = await arm.evaluate(node => getComputedStyle(node).d);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await torso.evaluate(node => getComputedStyle(node).transform), 'none');
  await page.clock.runFor(8500);
  await state(page, 'bad');
  assert.match(await torso.evaluate(node => getComputedStyle(node).transform),
    /^matrix\(0\.956/);
  const shiftedArm = await arm.evaluate(node => getComputedStyle(node).d);
  assert.notEqual(shiftedArm, uprightArm);
  assert.match(shiftedArm, /197 129 L 196 132/);
  assert.match(uprightArm, /197 129 L 196 132/);
  assert.equal(await page.locator('.pose-reference').evaluate(node => getComputedStyle(node).opacity), '0.58');
  assert.equal(await torso.evaluate(node => getComputedStyle(node).transitionDuration), '0s');
  assert.equal(await page.locator('#tile').getAttribute('data-cue'), 'head');
  assert.equal(await page.locator('.pose-cue .cue-glyph').count(), 1);
  await page.clock.runFor(10_000);
  await state(page, 'good');
  assert.equal(await torso.evaluate(node => getComputedStyle(node).transform), 'none');
  await page.getByRole('button', { name: 'End demo' }).click();
  assert.match(await page.title(), /^Posture Bot/);
  assert.equal(await page.locator('.cue-cards li').count(), 5);
  await start.click();
  await state(page, 'waiting', 35000);
  assert.equal(await page.locator('video').evaluate(v => v.srcObject?.getVideoTracks()[0]?.readyState), 'live');
  for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'pose_landmarker_lite.task'])
    assert.ok(requests.includes('assets/' + file), file);
  await page.getByRole('button', { name: 'Stop camera' }).click();
  await state(page, 'stopped');

  // Saved history renders as sessions, a week, hours of the day and observations.
  const now = await page.evaluate(() => Date.now());
  await page.evaluate(history => localStorage.setItem('posturebot.history', JSON.stringify(history)), sampleHistory(now));
  await page.reload();
  assert.equal(await page.locator('#stats').getAttribute('data-empty'), 'false');
  assert.equal(await page.locator('#session-heading').innerText(), 'Last session');
  assert.match(await page.locator('#today-score').innerText(), /^\d+%$/);
  assert.equal(await page.locator('#recent li').count(), 5);
  assert.ok(await page.locator('#hour-strip i').count() >= 13);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator('#settings summary').click();
  await page.locator('#break').selectOption('30');
  assert.equal(await page.evaluate(() => localStorage.getItem('posturebot.break')), '30');
  assert.match(await page.locator('#session-caption').innerText(), /^Yesterday|^Today|^\w{3},/);
  await page.getByRole('button', { name: 'Clear history' }).click();
  await page.getByRole('button', { name: 'Click again to clear' }).click();
  assert.equal(await page.locator('#stats').getAttribute('data-empty'), 'true');
  assert.equal(await page.evaluate(() => localStorage.getItem('posturebot.history')), '[]');
  // The hosted app is always current, so it has no update check.
  assert.equal(await page.locator('#update').count(), 0);
  assert.deepEqual(external, []);
});
