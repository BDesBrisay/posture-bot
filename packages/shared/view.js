import { CUES, cueGlyph } from './cues.js';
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
  const preferences = ['sense', 'delay', 'pulse', 'break', 'move', 'sound', 'notify'];
  const pageTitle = document.title;
  const icon = document.querySelector('link[rel=icon]') ?? document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'icon' }));
  const pageIcon = icon.getAttribute('href');
  let sittingFor = null;
  const stats = createStats(byId);
  let sessionLabel = 'Camera off';
  let floating = null;
  let current = { state: 'idle' };
  let mode = 'idle';

  function paint(doc) {
    const { state, progress = 0, detail, unstable, cue } = current;
    let [tag, title, description] = copy[state];
    if (state === 'bad' && cue) ({ title, detail: description } = CUES[cue]);
    // A movement reminder waits for good posture, so there is only ever one thing to act on.
    if (state === 'good' && sittingFor !== null) {
      [tag, title, description] = ['Reminder', 'Time to move.', 'Two minutes away from your desk is enough.'];
    }
    const tile = doc.getElementById('tile');
    tile.dataset.state = state;
    tile.dataset.cue = cue ?? '';
    const slot = tile.querySelector('.pose-cue');
    if (cue && slot.dataset.cue !== cue) {
      slot.dataset.cue = cue;
      slot.innerHTML = cueGlyph(cue);
    }
    tile.style.setProperty('--pose-progress', progress);
    tile.classList.toggle('still', !byId('pulse').checked);
    setText(doc.getElementById('tag'), (mode === 'demo' ? 'Demo · ' : '') + tag);
    setText(doc.getElementById('title'), title);
    setText(doc.getElementById('subtitle'), detail ?? (unstable ? 'Hold a little steadier while calibration restarts.' : description));
    doc.getElementById('progress').style.width = (progress * 100) + '%';
  }

  // The tab shows the same status, so you can check it without switching windows.
  function paintTab() {
    const { state, cue } = current;
    const color = { good: '#2f9e5f', pending: '#d99a1c', calibrating: '#d99a1c', bad: '#d1434b' }[state] ?? '#8b968c';
    const active = mode === 'live' || mode === 'paused' || mode === 'demo';
    const label = state === 'bad' && cue ? CUES[cue].title : state === 'good' && sittingFor !== null ? 'Time to move.' : copy[state][1];
    const title = active ? label.replace(/\.$/, '') + ' · Posture Bot' : pageTitle;
    if (document.title !== title) document.title = title;
    const href = active ? 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="' + color + '"/></svg>') : pageIcon ?? 'data:,';
    if (icon.getAttribute('href') !== href) icon.setAttribute('href', href);
  }

  function movement(minutes) {
    if (minutes === sittingFor) return;
    sittingFor = minutes;
    byId('move-card').hidden = minutes === null;
    if (minutes !== null) setText(byId('move-text'), 'You’ve been sitting for ' + minutes + ' minutes. Stand up, stretch or get some water.');
    render(current);
  }

  function render(result) {
    current = result;
    paint(document);
    paintTab();
    if (floating) paint(floating.document);
  }

  function showStats(summary, { sample = false, sittingMs = 0 } = {}) {
    const live = mode !== 'idle';
    stats.session(summary, { live, sittingMs, label: sample && !live ? 'Sample data' : sessionLabel });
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

  async function confirmNotify(input) {
    const note = byId('notify-note');
    note.textContent = '';
    if (!input.checked) return;
    if (await actions.alerts.allowNotifications()) {
      actions.alerts.notify('Notifications are on', 'Posture Bot will reach you here when its window is in the background.');
    } else {
      input.checked = false;
      note.textContent = 'Notifications are blocked here. Allow them in your browser’s site settings, or use the sound instead.';
    }
  }

  for (const id of preferences) {
    const input = byId(id);
    const key = 'posturebot.' + id;
    try {
      const saved = localStorage.getItem(key);
      if (input.type === 'checkbox') input.checked = saved === null ? input.defaultChecked : saved === 'true';
      else if (Array.from(input.options).some(o => o.value === saved)) input.value = saved;
    } catch { /* Private browser settings can disable storage. */ }
    input.addEventListener('change', async () => {
      if (id === 'sound' && input.checked) { actions.alerts.unlock(); actions.alerts.chime(); }
      if (id === 'notify') await confirmNotify(input);
      try { localStorage.setItem(key, input.type === 'checkbox' ? String(input.checked) : input.value); } catch {}
      paint(document);
      if (floating) paint(floating.document);
      actions.preferences?.();
    });
  }
  for (const id of ['start', 'demo', 'pause', 'stop', 'calibrate']) byId(id).addEventListener('click', actions[id]);
  byId('move-now').addEventListener('click', actions.takeBreak);
  byId('move-later').addEventListener('click', actions.snooze);
  // Permission can be withdrawn in browser settings after the choice was saved.
  if (byId('notify').checked && !actions.alerts.canNotify()) byId('notify').checked = false;
  byId('compact').onclick = () => compact(!document.documentElement.classList.contains('compact'));
  byId('float').onclick = float;
  return {
    render, controls, movement, stats: showStats, video: byId('video'),
    settings: () => [Number(byId('sense').value), Number(byId('delay').value)],
    breakMinutes: () => Number(byId('break').value),
    moveMinutes: () => Number(byId('move').value),
    alerts: () => ({ sound: byId('sound').checked, notify: byId('notify').checked }),
    notice: message => { byId('notice').textContent = message; },
    closeFloat() { floating?.close(); floating = null; },
  };
}
