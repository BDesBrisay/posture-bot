# Posture Bot

A quiet webcam companion for your desk. Sit comfortably for three seconds to set your baseline. The indicator stays green while you’re close to that position, turns amber as you move, and turns red after a sustained change. If you step away, it waits for you.

![The desktop app showing a green posture indicator during a camera-free demo](docs/demo.png)

## Get the app

[Visit Posture Bot](https://bdesbrisay.github.io/posture-bot/) for all downloads, or [go straight to the web monitor](https://bdesbrisay.github.io/posture-bot/#app) to start monitoring with **Try it on the web** or open the **Camera-free demo**. The hosted and downloadable browser editions use the same tracker.

| Edition | Install |
| --- | --- |
| [macOS menu bar app](https://github.com/BDesBrisay/posture-bot/releases/latest/download/posture-bot-macos.zip) | For macOS 13 or later on Apple silicon or Intel. Unzip, move **Posture Bot.app** to Applications, and open it. Click the stacked icon beside the clock to start monitoring or try the demo. |
| [Local app](https://github.com/BDesBrisay/posture-bot/releases/latest/download/posture-bot-local.zip) | Unzip the download and open `PostureBot.html` in desktop Chrome or Edge. The single file includes the app and its tracking model. You can move it or send it to someone else. |
| [Chrome extension](https://github.com/BDesBrisay/posture-bot/releases/latest/download/posture-bot-chrome.zip) | Extract the ZIP into a folder you’ll keep. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the folder containing `manifest.json`. Open **Posture Bot** from Chrome’s Extensions menu. |

All three editions run offline after download. The extension opens its own window so you can switch tabs while it runs. The GitHub release provides the unpacked extension. Chrome Web Store installation would require a separate store listing.

### In the Mac menu bar

<img src="docs/macos-menu.png" width="205" alt="Posture Bot’s menu bar icon with a green check during the camera-free demo">

The Mac edition opens directly into its menu. Green with a check means you’re near your calibrated position. Amber with a chevron means the app is calibrating or checking a change. Red with an exclamation mark asks you to adjust, and the menu names the correction. Blue with a down arrow means it’s time to stand up and move. Gray means tracking is inactive or the camera needs attention. Hover or click for the status in words. The menu offers calibration, sensitivity, alert delay, movement reminders, an optional sound, a five-minute pause, and a camera-free demo. Pause and stop release the camera. Putting the Mac to sleep ends the session.

The v2.4.0 Mac download is ad hoc signed and unnotarized. Gatekeeper may block its first launch. Apple explains how to review the warning and decide whether to open an app you trust. [Apple’s guide to opening downloaded apps](https://support.apple.com/en-us/102445)

## Updating

From 2.3.0, downloaded editions can update from inside the app. Nothing contacts GitHub until you ask.

- **Mac**: choose **Check for Updates…** in the menu. If a newer release exists, **Update and Reopen** downloads it, checks it against the SHA-256 digest GitHub publishes for the download, verifies the app's signature, replaces your copy and reopens it. Keep the app in Applications. Because the app is ad hoc signed, macOS may ask for camera access again after an update.
- **Chrome extension**: open **Check for updates** at the bottom of the window. Download the new ZIP, copy its files over your Posture Bot folder, then select **Restart Posture Bot**. History and settings stay.
- **Local app**: open **Check for updates** at the bottom of the page, download the new ZIP and replace `PostureBot.html` with the new file.
- The web app is always current.

## In the browser editions

1. Select **Try demo** for a camera-free walkthrough, or **Start monitoring** to use your webcam.
2. Keep your head and both shoulders visible while calibration runs. Green means your position is close to the one you chose. A red nudge appears after four seconds by default.
3. Select **Float on top** for a small indicator above your other windows. Keep the original window open. **Compact view** is available in browsers without floating-window support.
4. Open **Settings & camera preview** to change sensitivity, adjust the delay, disable the pulse, or recalibrate after moving your chair. **Pause 5 min** disables the camera feed until the timer ends or you resume. **Stop camera** releases the webcam.

The tracker estimates visible movement relative to your starting position. Lighting, camera angle and occlusion affect detection. The session percentage uses tracked time after calibration and excludes pauses and gaps.

## Cues and reminders

Each nudge names the largest change from your calibrated position and how to correct it:

| Cue | What was measured |
| --- | --- |
| Lift your head | Your nose moved closer to your shoulder line. |
| Sit a little taller | Your head and shoulders both sank in the frame. |
| Ease back a bit | Your shoulders look wider, so you are closer to the camera. |
| Come back to center | Your head moved sideways relative to your shoulders. |
| Level your shoulders | One shoulder dropped relative to the other. |

- **Movement reminders** appear after 45 minutes of sitting. Choose 30, 45 or 60 minutes, or turn them off. Two minutes out of view, paused or stopped counts as a break and resets the clock. A new reminder waits until your posture is good, so a nudge comes first.
- **Take 5 minutes** pauses the camera and resumes by itself. **In 10 minutes** snoozes the reminder.
- **Play a soft sound** and **Notify me when this window is in the background** are off until you turn them on in Settings. The Mac menu offers the sound. Notifications come from the browser editions, and only while their window is in the background.
- The browser tab's title and icon always show the current status.

## Sessions and stats

Every edition keeps a private history and groups it into sessions. Stops, pauses and restarts separated by less than 15 minutes stay in one session and are counted as **restarts** instead of new sessions. Stepping out of view for more than five minutes with the camera on ends the session where you left. Choose a 10, 15, 20 or 30 minute break in **Settings** (or **New Session After a Break Of** on the Mac).

- **This session** shows time upright, nudges, length, restarts and a timeline of the session in five-minute steps.
- **Your posture** shows today's score against your 7-day average, tracked time, sessions, nudges and your daily streak. A week chart splits each day's tracked time into upright and drifted, and a time-of-day strip shows when you sit best.
- **What sets off your nudges** counts this week's nudges by cue. Nudges recorded before 2.4 have no cue and are left out.
- Short observations appear once there is enough data, such as the hour your posture usually slips, how far into a session it starts to fade, and how this week compares with the last.
- **Recent sessions** lists your last five sessions with a timeline, nudges, restarts and your best upright stretch.

The demo shows two sample weeks so you can see the stats before using your camera. Sample data is never saved. The Mac menu shows the same numbers, a week chart and observations from the shared stats engine.

## Privacy

The camera starts only after you select **Start monitoring** and grant camera permission. Frames and landmarks are processed in memory. The app has no backend, accounts, analytics, or video recording. Session history is kept for 180 days on your device and contains only times, tracked and upright durations and nudge counts by cue. **Clear history** removes it. The browser editions save history, sensitivity, alert delay, reminder, break length and pulse preferences in local browser storage. The Mac edition saves the same in app preferences. Apple Vision runs locally. From 2.3.0 the Mac app runs without the App Sandbox so that it can replace itself during an update. It keeps the hardened runtime and requests only camera access. The extension requests no website access. Its only permission is notifications, which it uses if you turn them on. It may contact `api.github.com` only when you select **Check for updates**.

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
| `apps/macos/` | Native AppKit menu, camera capture and Apple Vision landmarks. JavaScriptCore runs the shared posture engine. |
| `apps/web/` | Hosts the shared browser app with local model assets, download links and an optional support link. |
| `apps/local/` | Adapts embedded model and WebAssembly assets to a standalone HTML file. |
| `apps/chrome-extension/` | Owns the Manifest V3 manifest, toolbar launcher, icons and packaged asset paths. |
| `packages/shared/` | Owns landmark measurements, calibration, reminder timing, session history and stats, camera lifecycle, session UI, settings and demo. All editions use the posture engine, history and demo samples. The browser editions also share the camera and stats UI. |

The build writes `dist/local/PostureBot.html`, the loadable `dist/chrome-extension/` directory, and a distributable ZIP for each browser edition. To make a release, match the version in `package.json` and the extension manifest, refresh the lockfile, build and test, then attach all three ZIPs to a GitHub release for the tested commit. To submit to the Chrome Web Store, use `dist/posture-bot-chrome.zip`, whose root contains the manifest.

### Publish the browser app

The **Publish Posture Bot** workflow builds and tests the app before deploying `dist/web/` to GitHub Pages. To show the support button, set the repository Actions variable `BUY_ME_A_COFFEE_URL` to the owner’s public profile URL and run the workflow. For a local preview, build with `npm run build` and serve `dist/web/` over localhost.

### Build the Mac app

On a Mac with the Xcode command line tools and the macOS SDK, run `npm ci`, `npm run build:macos`, and `npm run test:macos`. The build compiles both CPU architectures, embeds the shared engine, signs the app, and produces `dist/macos/Posture Bot.app` and `dist/posture-bot-macos.zip`. The default is an ad hoc development signature. For a notarized release, supply a Developer ID Application identity and a configured notarytool Keychain profile.

```sh
MACOS_SIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)" \
MACOS_NOTARY_PROFILE="your-keychain-profile" npm run build:macos
```

The native checks exercise the menu bar, camera lifecycle and shared engine using an isolated camera fixture. To also check Apple Vision inference, set `POSTURE_BOT_TEST_PHOTO` to a JPEG of one person with clearly visible shoulders and head.

## Verification

The unit suite exercises calibration, tracking gaps, brief and sustained deviations, recovery, sensitivity, nudge counts, cues, the sitting clock, session grouping, history recording and stats. Browser tests unpack both release ZIPs, open the local file and load the extension in an isolated Chromium profile. With networking disabled they exercise the demo, floating indicator, permissions, preferences, layout and actual model inference on a simulated webcam. The default fake camera checks the out-of-view state. To exercise positive calibration as well, supply a looping Y4M clip with a clearly visible head and shoulders.

```sh
POSTURE_BOT_TEST_VIDEO=/path/to/person.y4m npm run test:browser
```

MediaPipe runtime and model attribution are in [the third-party notices](third-party/NOTICE.txt).
