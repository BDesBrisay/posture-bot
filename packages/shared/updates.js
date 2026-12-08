import { checkForUpdate } from './update.js';

/* global __POSTURE_VERSION__ */
export const VERSION = typeof __POSTURE_VERSION__ === 'string' ? __POSTURE_VERSION__ : '0.0.0';

// Wires the "Check for updates" control in downloaded editions. The hosted web app has none.
export function mountUpdates({ asset, steps, restart }) {
  const byId = id => document.getElementById(id);
  const section = byId('update');
  if (!section) return;
  const status = byId('update-status');
  const button = byId('check-update');
  byId('app-version').textContent = VERSION;
  button.addEventListener('click', async () => {
    button.disabled = true;
    section.dataset.state = 'checking';
    status.textContent = 'Checking GitHub for a newer version…';
    try {
      const release = await checkForUpdate(VERSION, asset);
      if (!release) {
        section.dataset.state = 'current';
        status.textContent = 'You have the latest version.';
        return;
      }
      section.dataset.state = 'available';
      status.textContent = 'Version ' + release.version + ' is available. ' + steps;
      const download = byId('update-download');
      download.href = release.download ?? release.page;
      byId('update-actions').hidden = false;
      byId('update-restart').hidden = !restart;
      if (restart) byId('update-restart').onclick = restart;
    } catch {
      section.dataset.state = 'error';
      status.textContent = 'Couldn’t reach GitHub. Check your connection and try again.';
    } finally {
      button.disabled = false;
    }
  });
}
