import { mount } from '../../packages/shared/app.js';

mount(() => ({
  wasmLoaderPath: new URL('./assets/vision_wasm_internal.js', document.baseURI).href,
  wasmBinaryPath: new URL('./assets/vision_wasm_internal.wasm', document.baseURI).href,
  model: new URL('./assets/pose_landmarker_lite.task', document.baseURI).href,
}));
