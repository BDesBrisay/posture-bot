import { mount } from '../../packages/shared/app.js';

// The build embeds these resources in the HTML. Decode only after the user starts the camera.
function bytes(id) {
  const encoded = document.getElementById(id).textContent;
  return Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
}
mount(() => {
  const url = (id, type) => URL.createObjectURL(new Blob([bytes(id)], { type }));
  const wasmLoaderPath = url('loader', 'text/javascript');
  const wasmBinaryPath = url('wasm', 'application/wasm');
  return {
    wasmLoaderPath, wasmBinaryPath, model: bytes('model'),
    dispose() { URL.revokeObjectURL(wasmLoaderPath); URL.revokeObjectURL(wasmBinaryPath); },
  };
}, {
  update: {
    asset: 'posture-bot-local.zip',
    steps: 'Download it, unzip it and replace this PostureBot.html with the new one, then open it again.',
  },
});
