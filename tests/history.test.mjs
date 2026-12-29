import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupSessions, Journal, MINUTE, summarize } from '../packages/shared/history.js';
import { REST, SittingClock, SNOOZE } from '../packages/shared/movement.js';
import { sampleHistory } from '../packages/shared/demo.js';

const segment = (startMin, endMin, { score = 0.9, nudges = 0 } = {}, base = Date.UTC(2026, 0, 5, 14)) => {
  const s = base + startMin * MINUTE;
  const e = base + endMin * MINUTE;
  const t = e - s;
  return { s, e, t, g: Math.round(t * score), n: nudges, u: Math.round(t * score / 2), b: [[Math.floor(s / 300000), t, Math.round(t * score), nudges]] };
};

function fakeMonitor() {
  return { trackedMs: 0, goodMs: 0, nudges: 0, state: 'good' };
}

test('short breaks fold into one session and count as restarts', () => {
  const segments = [segment(0, 20), segment(21, 22), segment(24, 50), segment(62, 80), segment(120, 130)];
  const sessions = groupSessions(segments, 15 * MINUTE);
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].restarts, 3);
  assert.equal(sessions[0].end - sessions[0].start, 80 * MINUTE);
  assert.equal(sessions[1].restarts, 0);
  assert.equal(groupSessions(segments, 10 * MINUTE).length, 3);
  assert.equal(groupSessions(segments, 30 * MINUTE).length, 2);
  assert.equal(groupSessions(segments, 40 * MINUTE).length, 1);
});

test('the journal records deltas, upright stretches and persists through a store', () => {
  let saved = [];
  const journal = new Journal({ load: () => saved, save: value => { saved = structuredClone(value); } });
  const monitor = fakeMonitor();
  let now = Date.now() - 3_600_000;
  journal.begin(monitor, now);
  for (let i = 0; i < 480; i++) {
    now += 125;
    monitor.trackedMs += 125;
    if (i < 240 || i > 300) monitor.goodMs += 125;
    if (i === 260) monitor.nudges++;
    journal.record(monitor, now);
  }
  journal.end(now);
  assert.equal(saved.length, 1);
  const [only] = saved;
  assert.equal(only.t, 60_000);
  assert.equal(only.n, 1);
  assert.equal(only.u, 30_000);
  assert.equal(only.g, (240 + 179) * 125);
  // A quick start and stop that never reached the camera leaves nothing behind.
  journal.begin(monitor, now + 1000);
  journal.end(now + 1400);
  assert.equal(saved.length, 1);
  const reloaded = new Journal({ load: () => saved });
  assert.equal(reloaded.segments.length, 1);
});

test('stepping away with the camera on ends the session where you left', () => {
  const journal = new Journal();
  const monitor = fakeMonitor();
  let now = Date.UTC(2026, 0, 5, 9);
  journal.begin(monitor, now);
  const tick = (ms, state = 'good') => {
    monitor.state = state;
    if (state !== 'waiting') { monitor.trackedMs += ms; monitor.goodMs += ms; }
    now += ms;
    journal.record(monitor, now);
  };
  for (let i = 0; i < 60; i++) tick(1000);
  for (let i = 0; i < 40 * 60; i++) tick(1000, 'waiting');
  for (let i = 0; i < 60; i++) tick(1000);
  journal.end(now);
  assert.equal(journal.segments.length, 2);
  assert.equal(journal.segments[0].e - journal.segments[0].s, 60_000);
  assert.equal(groupSessions(journal.segments, 15 * MINUTE).length, 2);
});

test('summaries cover days, hours, streaks and insights from the shared sample', () => {
  const now = new Date(2026, 11, 8, 17).getTime();
  const summary = summarize(sampleHistory(now), { now, breakMinutes: 15 });
  assert.equal(summary.week.length, 7);
  assert.ok(summary.thisWeek.trackedMs > 5 * 60 * MINUTE);
  assert.ok(summary.thisWeek.score > 60 && summary.thisWeek.score < 100);
  assert.ok(summary.insights.length >= 1);
  assert.ok(summary.insights.some(item => /3 PM/.test(item.text)), JSON.stringify(summary.insights));
  assert.ok(summary.recent.length === 5);
  assert.ok(summary.recent.every(session => session.restarts >= 0));
  const empty = summarize([], { now });
  assert.equal(empty.today.score, null);
  assert.equal(empty.insights.length, 0);
  assert.equal(empty.current, null);
});

test('nudges are counted by cue and older history without cues still reads', () => {
  const now = new Date(2026, 11, 8, 17).getTime();
  const journal = new Journal({ load: () => [segment(-60 * 24, -60 * 24 + 30, { nudges: 3 }, now)] });
  const monitor = fakeMonitor();
  journal.begin(monitor, now - 600_000);
  for (const cue of ['head', 'head', 'close', 'head', 'head']) {
    Object.assign(monitor, { cue, state: 'bad', nudges: monitor.nudges + 1, trackedMs: monitor.trackedMs + 60_000 });
    journal.record(monitor, now - 600_000 + monitor.trackedMs);
  }
  journal.end(now);
  assert.deepEqual(journal.segments.at(-1).c, { head: 4, close: 1 });
  const summary = summarize(journal.segments, { now });
  assert.deepEqual(summary.cues.map(cue => [cue.key, cue.count]), [['head', 4], ['close', 1]]);
  assert.ok(summary.insights.some(item => item.text.startsWith('80% of nudges are from your head dropping.')));
  assert.equal(summary.thisWeek.nudges, 8);
});

test('the sitting clock ignores short gaps, resets after a real break and can be snoozed', () => {
  const clock = new SittingClock();
  let now = 1_000_000;
  const sit = minutes => { for (let i = 0; i < minutes * 60; i++) clock.seen(now += 1000); };
  sit(30);
  now += REST - 2000;
  sit(14);
  assert.equal(clock.due(45, now), true);
  assert.equal(clock.due(60, now), false);
  assert.equal(clock.due(0, now), false);
  clock.snooze(now);
  assert.equal(clock.due(45, now), false);
  sit(SNOOZE / MINUTE);
  assert.equal(clock.due(45, now), true);
  now += REST;
  assert.equal(clock.sittingMs(now), 0);
  clock.seen(now);
  assert.equal(clock.due(45, now), false);
});
