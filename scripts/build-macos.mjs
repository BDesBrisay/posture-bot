import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

if (process.platform !== 'darwin') throw Error('Build the macOS app on a Mac with the Xcode command line tools.');
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const signingIdentity = process.env.MACOS_SIGN_IDENTITY || '-';
const notaryProfile = process.env.MACOS_NOTARY_PROFILE;
if (notaryProfile && signingIdentity === '-') throw Error('Notarization requires a Developer ID Application signing identity.');
const run = (tool, ...args) => execFileSync(tool, args, { stdio: 'inherit' });
const temp = await mkdtemp(path.join(os.tmpdir(), 'posture-build-'));
const app = path.join(temp, 'Posture Bot.app');
const contents = path.join(app, 'Contents');
const resources = path.join(contents, 'Resources');
const binary = path.join(contents, 'MacOS', 'PostureBot');
const info = path.join(contents, 'Info.plist');
const archive = path.join(temp, 'posture-bot-macos.zip');
const swiftFiles = ['main', 'Camera', 'Companion', 'Indicator', 'Engine', 'WeekChart', 'Updater'].map(x => 'apps/macos/' + x + '.swift');

try {
  await mkdir(resources, { recursive: true });
  await mkdir(path.dirname(binary));
  await cp('apps/macos/Info.plist', info);
  for (const key of ['CFBundleShortVersionString', 'CFBundleVersion']) run('plutil', '-replace', key, '-string', version, info);
  await build({ entryPoints: ['apps/macos/engine.js'], bundle: true, format: 'iife', globalName: 'Posture',
    target: 'safari16', outfile: path.join(resources, 'posture.js') });

  const iconset = path.join(temp, 'PostureBot.iconset');
  await mkdir(iconset);
  const large = path.join(temp, 'icon.png');
  run('sips', '-s', 'format', 'png', 'apps/macos/AppIcon.svg', '--out', large);
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const name = 'icon_' + size + 'x' + size + (scale === 2 ? '@2x.png' : '.png');
      run('sips', '-Z', String(size * scale), large, '--out', path.join(iconset, name));
    }
  }
  run('iconutil', '-c', 'icns', iconset, '-o', path.join(resources, 'PostureBot.icns'));

  const slices = ['arm64', 'x86_64'].map(arch => {
    const output = path.join(temp, arch);
    run('xcrun', 'swiftc', '-O', '-target', arch + '-apple-macos13.0', ...swiftFiles, '-o', output);
    return output;
  });
  run('xcrun', 'lipo', '-create', ...slices, '-output', binary);
  run('codesign', '--force', '--sign', signingIdentity, '--options', 'runtime',
    ...(signingIdentity === '-' ? [] : ['--timestamp']), '--entitlements', 'apps/macos/entitlements.plist', app);
  run('codesign', '--verify', '--deep', '--strict', app);
  const zip = () => run('ditto', '-c', '-k', '--keepParent', app, archive);
  zip();
  if (notaryProfile) {
    run('xcrun', 'notarytool', 'submit', archive, '--keychain-profile', notaryProfile, '--wait');
    run('xcrun', 'stapler', 'staple', app);
    run('xcrun', 'stapler', 'validate', app);
    await rm(archive);
    zip();
  }
  const outputApp = 'dist/macos/Posture Bot.app';
  await mkdir(path.dirname(outputApp), { recursive: true });
  await rm(outputApp, { recursive: true, force: true });
  await cp(app, outputApp, { recursive: true, preserveTimestamps: true });
  run('codesign', '--verify', '--deep', '--strict', outputApp);
  await cp(archive, 'dist/posture-bot-macos.zip');
  console.log('Built ' + outputApp + ' and dist/posture-bot-macos.zip (' +
    (notaryProfile ? 'notarized' : signingIdentity === '-' ? 'ad hoc signed, unnotarized' : 'signed, unnotarized') + ').');
} finally {
  await rm(temp, { recursive: true, force: true });
}
