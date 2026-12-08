import { demoSample, sampleHistory } from './demo.js';
import { Journal, summarize } from './history.js';
import { PostureMonitor } from './monitor.js';
import { createTracker } from './tracker.js';
import { createView } from './view.js';
import { mountUpdates } from './updates.js';

const HISTORY_KEY = 'posturebot.history';

const CAMERA_ERRORS = {
  NotAllowedError: 'Camera permission was denied. Allow access in your browser or system settings, then try again.',
  NotFoundError: 'Connect a webcam, then try again.',
  NotReadableError: 'Your camera is busy or unavailable. Close other camera apps, then try again.',
};

export function mount(getAssets, { update } = {}) {
  if (update) mountUpdates(update);
  let monitor = new PostureMonitor();
  let mode = 'idle';
  let generation = 0;
  let stream = null;
  let trackerPromise = null;
  let timer;
  let resumeAt;
  let lastFrame;
  let lastSeen;
  const storage = {
    load: () => JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]'),
    save: segments => localStorage.setItem(HISTORY_KEY, JSON.stringify(segments)),
  };
  const history = new Journal(storage);
  let journal = history;
  let statsAt = -Infinity;
  let statsState;
  const view = createView({ start, demo, pause, stop, calibrate, clearHistory, preferences: () => refresh(true) });
  const show = (state, detail) => {
    view.render({ state, detail });
    refresh(false, state);
  };

  // Stats are cheap but not free. Recompute each second, and at once when the posture state changes.
  function refresh(force = false, state) {
    const now = performance.now();
    if (!force && state === statsState && now - statsAt < 1000) return;
    statsAt = now;
    statsState = state;
    view.stats(summarize(journal.segments, { breakMinutes: view.breakMinutes() }), { sample: journal !== history });
  }

  function observe(result) {
    journal.record(monitor);
    view.render(result);
    refresh(false, result.state);
  }

  function clearHistory() {
    history.clear();
    refresh(true);
  }

  function enter(next, label) {
    mode = next;
    view.controls(next, label);
  }

  async function loadTracker() {
    const assets = getAssets();
    try { return await createTracker(assets); }
    finally { assets.dispose?.(); }
  }

  function release() {
    journal.end();
    journal = history;
    generation++;
    clearInterval(timer);
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    view.video.srcObject = null;
    lastFrame = -1;
    view.closeFloat();
    view.notice('');
  }

  function stop() {
    const label = mode === 'demo' ? 'Demo ended' : 'Camera off';
    release();
    enter('idle', label);
    show('stopped');
  }

  function fail(error) {
    release();
    enter('idle', 'Camera off');
    show('error', CAMERA_ERRORS[error.name] || error.message || 'Try starting a new session.');
  }

  async function start() {
    release();
    monitor = new PostureMonitor();
    const token = generation;
    enter('starting', 'Starting');
    show('loading');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error('Open this app in a desktop browser with camera support.');
      const camera = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 30 }, facingMode: 'user' },
        audio: false,
      });
      if (token !== generation) {
        camera.getTracks().forEach(track => track.stop());
        return;
      }
      stream = camera;
      camera.getVideoTracks()[0].addEventListener('ended', () => {
        if (token === generation) fail(Error('Your camera disconnected. Reconnect it and start a new session.'));
      }, { once: true });
      view.video.srcObject = camera;
      await view.video.play();
      if (token !== generation) return;
      show('model');
      trackerPromise ??= loadTracker().catch(error => { trackerPromise = null; throw error; });
      const tracker = await trackerPromise;
      if (token !== generation) return;
      enter('live', 'Live');
      history.begin(monitor);
      show('calibrating');
      lastSeen = performance.now();
      timer = setInterval(() => {
        if (mode === 'paused') {
          if (Date.now() >= resumeAt) pause();
          return;
        }
        const now = performance.now();
        const video = view.video;
        if (video.readyState < 2 || lastFrame === video.currentTime || camera.getVideoTracks()[0].muted) {
          if (now - lastSeen > 1500) {
            monitor.interrupt();
            journal.record(monitor);
            show('waiting', 'Waiting for a fresh camera frame.');
          }
          return;
        }
        lastSeen = now;
        lastFrame = video.currentTime;
        try {
          observe(monitor.update(tracker.sample(video, now), now, ...view.settings()));
        } catch (error) {
          tracker.close();
          trackerPromise = null;
          fail(error);
        }
      }, 125);
    } catch (error) {
      if (token === generation) fail(error);
    }
  }

  function pause() {
    if (mode !== 'live' && mode !== 'paused') return;
    const resuming = mode === 'paused';
    stream.getVideoTracks().forEach(track => { track.enabled = resuming; });
    monitor.interrupt();
    lastSeen = performance.now();
    if (resuming) {
      history.begin(monitor);
      enter('live', 'Live');
      show('waiting', 'Looking for you again.');
    } else {
      history.end();
      resumeAt = Date.now() + 300000;
      enter('paused', 'Paused');
      show('paused');
    }
  }

  function calibrate() {
    monitor.calibrate();
    show('calibrating');
  }

  function demo() {
    if (mode !== 'idle') return;
    release();
    monitor = new PostureMonitor();
    // The demo shows sample history and never touches what you have recorded.
    journal = new Journal({ load: () => sampleHistory() });
    journal.begin(monitor);
    enter('demo', 'Simulated');
    view.notice('Demo uses simulated movement. Your camera is off.');
    const started = performance.now();
    function tick() {
      const now = performance.now();
      const sample = demoSample(now - started);
      observe(monitor.update(sample, now, ...view.settings()));
    }
    tick();
    timer = setInterval(tick, 125);
  }

  window.addEventListener('pagehide', () => {
    stop();
    const previous = trackerPromise;
    trackerPromise = null;
    previous?.then(tracker => tracker.close(), () => {});
  });
  enter('idle', 'Camera off');
  show('idle');
}
