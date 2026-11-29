import { mount } from '../../packages/shared/app.js';

mount(() => ({
  wasmLoaderPath: chrome.runtime.getURL('assets/vision_wasm_internal.js'),
  wasmBinaryPath: chrome.runtime.getURL('assets/vision_wasm_internal.wasm'),
  model: chrome.runtime.getURL('assets/pose_landmarker_lite.task'),
}));
