import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measurePose, PostureMonitor } from '../packages/shared/monitor.js';

const neutral = [0.52, 0.48, 0.30, 0, -1.1, 0.02];
const slouch = [0.3, 0.55, 0.45, 0, -1.02, 0.04];

function session() {
  const monitor = new PostureMonitor();
  let now = 0;
  function frames(pose, count, sensitivity = 1, delay = 4000) {
    let result;
    for (let i = 0; i < count; i++) {
      result = monitor.update(pose, now, sensitivity, delay);
      now += 125;
    }
    return result;
  }
  return { monitor, frames, skip: ms => { now += ms; } };
}

test('geometry requires a visible head and shoulders and accounts for image aspect', () => {
  const pose = [];
  pose[0] = { x: 0.5, y: 0.25, visibility: 1 };
  pose[11] = { x: 0.3, y: 0.5, visibility: 1 };
  pose[12] = { x: 0.7, y: 0.5, visibility: 1 };
  const measured = measurePose(pose, 1);
  assert.ok(Math.abs(measured[0] - 0.625) < 1e-8);
  assert.equal(measurePose(pose, 2)[2], measured[2] / 2);
  assert.equal(measurePose(pose, 0), null);
  pose[12].visibility = 0.5;
  assert.equal(measurePose(pose, 1), null);
  pose[12] = { ...pose[11], x: 0.31 };
  assert.equal(measurePose(pose, 1), null);
  assert.equal(measurePose([], 1), null);
});

test('calibration needs three continuous seconds of steady samples', () => {
  const { frames, monitor } = session();
  assert.equal(frames(neutral, 20).state, 'calibrating');
  frames(null, 1);
  assert.equal(frames(neutral, 24).state, 'calibrating');
  assert.equal(frames(neutral, 1).state, 'good');
  assert.equal(monitor.trackedMs, 0);
  monitor.calibrate();
  let result;
  for (let i = 0; i < 25; i++) result = frames([0.2 + i / 32, ...neutral.slice(1)], 1);
  assert.equal(result.unstable, true);
  assert.equal(monitor.baseline, null);
});

test('temporary deviations recover without a nudge and sustained ones count once per episode', () => {
  const { frames, monitor } = session();
  frames(neutral, 25);
  assert.equal(frames(slouch, 12).state, 'pending');
  assert.equal(frames(neutral, 15).state, 'good');
  assert.equal(monitor.nudges, 0);
  assert.equal(frames(slouch, 80).state, 'bad');
  assert.equal(monitor.nudges, 1);
  assert.equal(frames(neutral, 1).state, 'bad');
  assert.equal(frames(neutral, 15).state, 'good');
  frames(slouch, 60);
  assert.equal(monitor.nudges, 2);
  monitor.calibrate();
  assert.equal(monitor.nudges, 2);
  assert.equal(monitor.baseline, null);
});

test('lost frames suspend judgments and exclude missing time from session metrics', () => {
  const { frames, monitor, skip } = session();
  frames(neutral, 26);
  frames(slouch, 19);
  const before = monitor.trackedMs;
  skip(30_000);
  assert.equal(frames(slouch, 1).state, 'pending');
  assert.equal(monitor.trackedMs, before);
  assert.equal(frames(null, 50).state, 'waiting');
  assert.equal(frames(neutral, 1).state, 'good');
  assert.equal(monitor.trackedMs, before);
  assert.equal(monitor.nudges, 0);
});

test('side lean, adjustable sensitivity and the selected alert delay affect detection', () => {
  const { frames, monitor } = session();
  const lean = [...neutral];
  lean[3] = 0.30;
  frames(neutral, 25);
  assert.equal(frames(lean, 90, 1.35).state, 'good');
  assert.equal(frames(lean, 16, 0.75, 2000).state, 'pending');
  assert.equal(frames(lean, 2, 0.75, 2000).state, 'bad');
  assert.equal(monitor.nudges, 1);
});

test('each kind of drift is named, held through the nudge and cleared on recovery', () => {
  for (const [cue, pose] of Object.entries({
    head: slouch,
    slump: [0.5, 0.56, 0.38, 0, -1.1, 0.02],
    close: [0.45, 0.49, 0.31, 0, -0.82, 0.02],
    side: [0.5, 0.48, 0.31, -0.42, -1.1, 0.05],
    shoulders: [0.52, 0.48, 0.30, 0, -1.1, 0.27],
  })) {
    const { frames, monitor } = session();
    frames(neutral, 25);
    const nudged = frames(pose, 60);
    assert.equal(nudged.state, 'bad');
    assert.equal(nudged.cue, cue);
    assert.equal(frames(neutral, 1).cue, cue);
    assert.equal(frames(neutral, 15).cue, null);
    assert.equal(monitor.cue, null);
  }
});
