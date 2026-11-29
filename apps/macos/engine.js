import { measurePose, PostureMonitor } from '../../packages/shared/monitor.js';
import { demoSample } from '../../packages/shared/demo.js';

let monitor = new PostureMonitor();

export function reset() { monitor = new PostureMonitor(); }
export function interrupt() { monitor.interrupt(); }
export function calibrate() { monitor.calibrate(); }

export function observe(points, aspect, now, sensitivity, delay) {
  const landmarks = [];
  [landmarks[0], landmarks[11], landmarks[12]] = points;
  return monitor.update(measurePose(landmarks, aspect), now, sensitivity, delay).state;
}

export function demo(elapsedMs, now, sensitivity, delay) {
  return monitor.update(demoSample(elapsedMs), now, sensitivity, delay).state;
}
