import { measurePose, PostureMonitor } from '../../packages/shared/monitor.js';
import { CUES } from '../../packages/shared/cues.js';
import { demoSample, sampleHistory } from '../../packages/shared/demo.js';
import { duration, Journal, summarize } from '../../packages/shared/history.js';
import { DEFAULT_MOVE_MINUTES, SittingClock } from '../../packages/shared/movement.js';

let monitor = new PostureMonitor();
let unsaved = null;
let history = new Journal({ save: segments => { unsaved = segments; } });
let journal = history;
const sitting = new SittingClock();
let clock = sitting;
let moveMinutes = DEFAULT_MOVE_MINUTES;

export function reset() { monitor = new PostureMonitor(); }
export function interrupt() { monitor.interrupt(); journal.record(monitor); }
export function calibrate() { monitor.calibrate(); }

export function observe(points, aspect, now, sensitivity, delay) {
  const landmarks = [];
  [landmarks[0], landmarks[11], landmarks[12]] = points;
  return settle(monitor.update(measurePose(landmarks, aspect), now, sensitivity, delay));
}

// A movement reminder waits for good posture, so there is only ever one thing to act on.
function settle({ state }) {
  journal.record(monitor);
  if (state !== 'waiting') clock.seen();
  return state === 'good' && clock.due(moveMinutes) ? 'move' : state;
}

// The correction to show in the menu while the indicator is red.
export function cue() { return monitor.state === 'bad' && monitor.cue ? CUES[monitor.cue].menu : null; }
export function sittingMinutes() { return Math.floor(clock.sittingMs() / 60_000); }
export function setMoveMinutes(minutes) { moveMinutes = minutes; }
export function snoozeMove() { clock.snooze(); }

export function demo(elapsedMs, now, sensitivity, delay) {
  return settle(monitor.update(demoSample(elapsedMs), now, sensitivity, delay));
}

// History lives in the app's preferences. Swift hands it in at launch and collects changes.
export function loadHistory(json) {
  try {
    const saved = JSON.parse(json);
    history = new Journal({ load: () => saved, save: segments => { unsaved = segments; } });
    journal = history;
  } catch { /* Start fresh if the saved value is unreadable. */ }
}
export function pendingHistory() {
  const value = unsaved;
  unsaved = null;
  return value ? JSON.stringify(value) : null;
}
export function begin() { journal.begin(monitor); }
export function beginDemo() {
  journal.end();
  journal = new Journal({ load: () => sampleHistory() });
  journal.begin(monitor);
  clock = SittingClock.demo(moveMinutes);
}
export function end() {
  journal.end();
  journal = history;
  clock = sitting;
}
export function clearHistory() { history.clear(); }

const plural = (count, word) => count + ' ' + word + (count === 1 ? '' : 's');

// Menu-ready lines and chart data. The wording matches the browser editions.
export function stats(breakMinutes) {
  const summary = summarize(journal.segments, { breakMinutes });
  const { current, last, today, week, thisWeek, streak, insights } = summary;
  const shown = current ?? last;
  const score = value => value === null ? '—' : value + '%';
  return JSON.stringify({
    sample: journal !== history,
    session: shown ? (current ? 'This session' : 'Last session') + ' · ' + duration(shown.end - shown.start) + ' · ' +
      score(shown.score) + ' upright' + (shown.restarts ? ' · ' + plural(shown.restarts, 'restart') : '') : null,
    today: today.trackedMs >= 60_000
      ? 'Today · ' + score(today.score) + ' upright · ' + duration(today.trackedMs) + ' · ' + plural(today.nudges, 'nudge')
      : 'Today · No tracking yet',
    week: thisWeek.trackedMs ? 'This week · ' + score(thisWeek.score) + ' upright · ' + duration(thisWeek.trackedMs) +
      (streak >= 2 ? ' · ' + streak + '-day streak' : '') : null,
    days: week.map((day, i) => ({
      label: i === week.length - 1 ? 'Today' : day.label.slice(0, 2),
      tracked: day.trackedMs, upright: day.goodMs, today: i === week.length - 1,
    })),
    insights: insights.slice(0, 2).map(item => item.text),
  });
}
