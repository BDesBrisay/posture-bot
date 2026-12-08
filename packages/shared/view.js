import { createStats } from './stats.js';

const copy = {
  idle: ['Camera off', 'Ready when you are.', 'Start in a comfortable sitting position.'],
  loading: ['Starting', 'Opening camera…', 'Allow camera access in your browser.'],
  model: ['Starting', 'Loading tracker…', 'Opening the posture model on this device.'],
  calibrating: ['Calibrating', 'Find your neutral.', 'Hold a comfortable position for three seconds.'],
  good: ['On track', 'Good posture.', 'You’re close to your starting position.'],
  pending: ['Checking', 'Posture changing.', 'A brief movement is fine.'],
  bad: ['Posture nudge', 'Sit back up.', 'Ease back toward your starting position.'],
  waiting: ['Tracking suspended', 'Not in view.', 'Bring your head and both shoulders into view.'],
  paused: ['On a break', 'Monitoring paused.', 'Your camera feed is disabled for five minutes.'],
  error: ['Camera off', 'Tracking stopped.', ''],
  stopped: ['Camera off', 'Session ended.', 'Start again whenever you’re ready.'],
};

export function createView(actions) {
  const byId = id => document.getElementById(id);
  const setText = (element, text) => { if (element.textContent !== text) element.textContent = text; };
  const preferences = ['sense', 'delay', 'pulse', 'break'];
  const stats = createStats(byId);
  let sessionLabel = 'Camera off';
  let floating = null;
  let current = { state: 'idle' };
  let mode = 'idle';

  function paint(doc) {
    const { state, progress = 0, detail, unstable } = current;
    const [tag, title, description] = copy[state];
    const tile = doc.getElementById('tile');
    tile.dataset.state = state;
    tile.style.setProperty('--pose-progress', progress);
    tile.classList.toggle('still', !byId('pulse').checked);
    setText(doc.getElementById('tag'), (mode === 'demo' ? 'Demo · ' : '') + tag);
    setText(doc.getElementById('title'), title);
    setText(doc.getElementById('subtitle'), detail ?? (unstable ? 'Hold a little steadier while calibration restarts.' : description));
    doc.getElementById('progress').style.width = (progress * 100) + '%';
  }

  function render(result) {
    current = result;
    paint(document);
    if (floating) paint(floating.document);
  }

  function showStats(summary, { sample = false } = {}) {
    const live = mode !== 'idle';
    stats.session(summary, { live, label: sample && !live ? 'Sample data' : sessionLabel });
    stats.history(summary, { sample });
  }

  let clearArmed;
  byId('clear-history').addEventListener('click', () => {
    const button = byId('clear-history');
    if (!clearArmed) {
      button.textContent = 'Click again to clear';
      clearArmed = setTimeout(() => { clearArmed = null; button.textContent = 'Clear history'; }, 4000);
      return;
    }
    clearTimeout(clearArmed);
    clearArmed = null;
    button.textContent = 'History cleared';
    setTimeout(() => { button.textContent = 'Clear history'; }, 2000);
    actions.clearHistory();
  });

  function controls(next, label) {
    mode = next;
    const active = next === 'live' || next === 'paused';
    const idle = next === 'idle';
    byId('start').hidden = !idle;
    byId('demo').hidden = !idle;
    byId('stop').hidden = idle;
    byId('stop').textContent = next === 'demo' ? 'End demo' : 'Stop camera';
    byId('pause').hidden = !active;
    byId('pause').textContent = next === 'paused' ? 'Resume now' : 'Pause 5 min';
    byId('float').hidden = !active && next !== 'demo';
    byId('calibrate').disabled = next !== 'live';
    byId('video').classList.toggle('active', active);
    byId('preview-hint').hidden = active;
    sessionLabel = label;
    byId('session-mode').textContent = label;
    if (floating) {
      const pause = floating.document.getElementById('mini-pause');
      pause.hidden = !active;
      pause.textContent = next === 'paused' ? 'Resume' : 'Pause';
    }
  }

  function compact(on) {
    document.documentElement.classList.toggle('compact', on);
    byId('compact').setAttribute('aria-pressed', String(on));
    byId('compact').textContent = on ? 'Full view' : 'Compact view';
    byId('app')?.scrollIntoView({ block: 'start' });
  }

  async function float() {
    if (floating) { floating.focus(); return; }
    const api = window.documentPictureInPicture;
    if (!api) {
      compact(true);
      byId('notice').textContent = 'Compact view is on. Resize this window to keep it beside your work.';
      return;
    }
    try {
      const win = await api.requestWindow({ width: 335, height: 210 });
      if (mode === 'idle') { win.close(); return; }
      floating = win;
      const doc = win.document;
      doc.title = 'Posture Bot';
      doc.documentElement.lang = 'en';
      doc.documentElement.className = 'mini';
      for (const node of document.querySelectorAll('style, link[rel=stylesheet]')) {
        const clone = node.cloneNode(true);
        if (node.href) clone.href = node.href;
        doc.head.append(clone);
      }
      const main = doc.createElement('main');
      main.append(byId('tile').cloneNode(true));
      const buttons = doc.createElement('div');
      buttons.className = 'actions';
      const pause = doc.createElement('button');
      pause.id = 'mini-pause';
      pause.onclick = actions.pause;
      const stop = doc.createElement('button');
      stop.textContent = 'Stop';
      stop.onclick = actions.stop;
      buttons.append(pause, stop);
      main.append(buttons);
      doc.body.append(main);
      win.addEventListener('pagehide', () => { if (floating === win) floating = null; }, { once: true });
      controls(mode, sessionLabel);
      paint(doc);
    } catch {
      compact(true);
      byId('notice').textContent = 'The floating window could not open. Compact view is on.';
    }
  }

  for (const id of preferences) {
    const input = byId(id);
    const key = 'posturebot.' + id;
    try {
      const saved = localStorage.getItem(key);
      if (id === 'pulse') input.checked = saved !== 'false';
      else if (Array.from(input.options).some(o => o.value === saved)) input.value = saved;
    } catch { /* Private browser settings can disable storage. */ }
    input.addEventListener('change', () => {
      try { localStorage.setItem(key, id === 'pulse' ? String(input.checked) : input.value); } catch {}
      paint(document);
      if (floating) paint(floating.document);
      actions.preferences?.();
    });
  }
  for (const id of ['start', 'demo', 'pause', 'stop', 'calibrate']) byId(id).addEventListener('click', actions[id]);
  byId('compact').onclick = () => compact(!document.documentElement.classList.contains('compact'));
  byId('float').onclick = float;
  return {
    render, controls, stats: showStats, video: byId('video'),
    settings: () => [Number(byId('sense').value), Number(byId('delay').value)],
    breakMinutes: () => Number(byId('break').value),
    notice: message => { byId('notice').textContent = message; },
    closeFloat() { floating?.close(); floating = null; },
  };
}
