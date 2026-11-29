# Posture Bot

A quiet webcam companion for your desk. Sit comfortably for three seconds to set your baseline. The indicator stays green while you’re close to that position, turns amber as you move, and gently pulses red after a sustained change. If you step away, it waits for you.

![The desktop app showing a green posture indicator during a camera-free demo](docs/demo.png)

## Get the app

| Edition | Install |
| --- | --- |
| [Local app](https://github.com/BDesBrisay/posture-bot/releases/latest/download/posture-bot-local.zip) | Unzip the download and open `PostureBot.html` in desktop Chrome or Edge. The single file includes the app and its tracking model. You can move it or send it to someone else. |
| [Chrome extension](https://github.com/BDesBrisay/posture-bot/releases/latest/download/posture-bot-chrome.zip) | Extract the ZIP into a folder you’ll keep. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`. Open **Posture Bot** from Chrome’s Extensions menu. |

Both editions run offline after download. The extension opens its own window so you can switch tabs while it runs. The GitHub release provides the unpacked extension. Chrome Web Store installation would require a separate store listing.

## At your desk

1. Select **Try demo** for a camera-free walkthrough, or **Start monitoring** to use your webcam.
2. Keep your head and both shoulders visible while calibration runs. Green means your position is close to the one you chose. A red nudge appears after four seconds by default.
3. Select **Float on top** for a small indicator above your other windows. Keep the original window open. **Compact view** is available in browsers without floating-window support.
4. Open **Settings & camera preview** to change sensitivity, adjust the delay, disable the pulse, or recalibrate after moving your chair. **Pause 5 min** disables the camera feed until the timer ends or you resume. **Stop camera** releases the webcam.

The tracker estimates visible movement relative to your starting position. Lighting, camera angle and occlusion affect detection. The session percentage uses tracked time after calibration and excludes pauses and gaps.

## Privacy

The camera starts only after you select **Start monitoring** and grant browser permission. Frames and landmarks are processed in memory. The app has no backend, accounts, analytics, or video recording. Session statistics reset on the next session. Only sensitivity, alert delay and pulse preference are saved in local browser storage. The extension requests no website access.

## Build from source

Use Node.js 22 or newer and npm.

```sh
npm ci
npm run build
npm test
npx playwright install chromium
npm run test:browser
```

The first build fetches the versioned Google model and verifies its SHA-256 digest. Subsequent builds reuse the verified copy in `.cache/`. The npm lockfile pins the vision runtime and build tools.

| Folder | Responsibility |
| --- | --- |
| `apps/local/` | Adapts embedded model and WebAssembly assets to a standalone HTML file. |
| `apps/chrome-extension/` | Owns the Manifest V3 manifest, toolbar launcher, icons and packaged asset paths. |
| `packages/shared/` | Owns landmark measurements, calibration, reminder timing, camera lifecycle, session UI, settings and demo. Both apps use this code directly. |

The build writes `dist/local/PostureBot.html`, the loadable `dist/chrome-extension/` directory, and a distributable ZIP for each edition. To make a release, match the version in `package.json` and the extension manifest, refresh the lockfile, build and test, then attach the two ZIPs to a GitHub release for the tested commit. To submit to the Chrome Web Store, use `dist/posture-bot-chrome.zip`, whose root contains the manifest.

## Verification

The unit suite exercises calibration, tracking gaps, brief and sustained deviations, recovery, sensitivity and nudge counts. Browser tests unpack both release ZIPs, open the local file and load the extension in an isolated Chromium profile. With networking disabled they exercise the demo, floating indicator, permissions, preferences, layout and actual model inference on a simulated webcam. The default fake camera checks the out-of-view state. To exercise positive calibration as well, supply a looping Y4M clip with a clearly visible head and shoulders.

```sh
POSTURE_BOT_TEST_VIDEO=/path/to/person.y4m npm run test:browser
```

MediaPipe runtime and model attribution are in [the third-party notices](third-party/NOTICE.txt).
