import { mount } from '../../packages/shared/app.js';

mount(() => ({
  wasmLoaderPath: chrome.runtime.getURL('assets/vision_wasm_internal.js'),
  wasmBinaryPath: chrome.runtime.getURL('assets/vision_wasm_internal.wasm'),
  model: chrome.runtime.getURL('assets/pose_landmarker_lite.task'),
}), {
  update: {
    asset: 'posture-bot-chrome.zip',
    steps: 'Download it, unzip it and copy its files over your Posture Bot folder, replacing the old ones. Then restart Posture Bot here. Your history and settings stay.',
    // An unpacked extension reloads its files from disk.
    restart: () => chrome.runtime.reload(),
  },
});
