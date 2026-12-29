// Optional ways to reach you while Posture Bot is behind other windows.
// Both are off until chosen in Settings. Sounds are synthesized, so nothing is downloaded.
const NUDGE = [[523.25, 0], [392, 0.16]];
const MOVE = [[392, 0], [523.25, 0.16], [659.25, 0.32]];

export function createAlerts() {
  let audio;

  // Browsers allow sound only after a click. Call this from one.
  function unlock() {
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch { /* No audio output. The visual nudge still shows. */ }
  }

  function chime(kind = 'nudge') {
    if (!audio) return;
    for (const [frequency, offset] of kind === 'move' ? MOVE : NUDGE) {
      const at = audio.currentTime + 0.02 + offset;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.type = 'sine';
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.09, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.55);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.6);
    }
  }

  async function allowNotifications() {
    try { return await Notification.requestPermission() === 'granted'; }
    catch { return false; }
  }

  const canNotify = () => typeof Notification !== 'undefined' && Notification.permission === 'granted';

  function notify(title, body) {
    if (!canNotify()) return;
    try {
      // One tag, so a new reminder replaces the last instead of stacking up.
      const note = new Notification(title, { body, tag: 'posture-bot', silent: true });
      note.onclick = () => { window.focus(); note.close(); };
      setTimeout(() => note.close(), 8000);
    } catch { /* Some mobile browsers only allow notifications from a service worker. */ }
  }

  return { unlock, chime, allowNotifications, canNotify, notify };
}
