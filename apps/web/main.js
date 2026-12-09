import { mount } from '../../packages/shared/app.js';

mount(() => ({
  wasmLoaderPath: new URL('./assets/vision_wasm_internal.js', document.baseURI).href,
  wasmBinaryPath: new URL('./assets/vision_wasm_internal.wasm', document.baseURI).href,
  model: new URL('./assets/pose_landmarker_lite.task', document.baseURI).href,
}));

// "Preview sample weeks" on the landing page runs the camera-free demo in the app above.
for (const button of document.querySelectorAll('[data-demo]')) {
  button.addEventListener('click', () => {
    const demo = document.getElementById('demo');
    if (demo && !demo.hidden) demo.click();
    const app = document.getElementById('app');
    app.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    app.focus({ preventScroll: true });
  });
}
