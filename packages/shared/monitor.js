// Coordinates are normalized to image width so the same geometry works at different aspect ratios.
export function measurePose(landmarks, aspect) {
  if (!landmarks || !Number.isFinite(aspect) || aspect <= 0) return null;
  const points = [landmarks[0], landmarks[11], landmarks[12]];
  const visible = p => p && p.visibility >= 0.6 &&
    p.x > 0.015 && p.x < 0.985 && p.y > 0.015 && p.y < 0.985;
  if (!points.every(visible)) return null;
  const [nose, left, right] = points;
  const centerX = (left.x + right.x) / 2;
  const centerY = (left.y + right.y) / (2 * aspect);
  const width = Math.hypot(left.x - right.x, (left.y - right.y) / aspect);
  if (width < 0.075) return null;
  return [
    (centerY - nose.y / aspect) / width, centerY, nose.y / aspect,
    (nose.x - centerX) / width, Math.log(width), Math.abs(left.y - right.y) / aspect / width,
  ];
}

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function deviation(sample, baseline) {
  const [height, shoulders, nose, offset, width, tilt] = sample;
  const [baseHeight, baseShoulders, baseNose, baseOffset, baseWidth, baseTilt] = baseline;
  return Math.max(
    (baseHeight - height) / 0.12,
    Math.min((shoulders - baseShoulders) / 0.042, (nose - baseNose) / 0.042),
    Math.abs(offset - baseOffset) / 0.29,
    Math.min((width - baseWidth) / 0.14, (baseHeight - height) / 0.045),
    (tilt - baseTilt) / 0.19,
  );
}

export class PostureMonitor {
  goodMs = 0;
  trackedMs = 0;
  nudges = 0;

  constructor() {
    this.calibrate();
  }

  calibrate() {
    this.baseline = null;
    this.interrupt();
    this.state = 'calibrating';
  }

  interrupt() {
    this.samples = [];
    this.filtered = null;
    this.last = null;
    this.slouchSince = null;
    this.recoverySince = null;
    this.state = 'waiting';
  }

  collectBaseline(sample, now) {
    this.samples.push({ sample, now });
    const elapsed = now - this.samples[0].now;
    this.state = 'calibrating';
    if (elapsed < 3000 || this.samples.length < 12) {
      return { state: this.state, progress: Math.min(0.99, elapsed / 3000) };
    }
    const baseline = sample.map((_, i) => median(this.samples.map(s => s.sample[i])));
    const spread = median(this.samples.map(({ sample }) =>
      Math.abs(sample[0] - baseline[0]) + Math.abs(sample[1] - baseline[1]) + Math.abs(sample[2] - baseline[2])));
    this.samples = [];
    if (spread > 0.07) return { state: this.state, unstable: true };
    this.baseline = baseline;
    this.filtered = baseline;
    this.state = 'good';
    return { state: this.state };
  }

  update(sample, now, sensitivity = 1, delay = 4000) {
    if (!sample || sample.length !== 6 || !sample.every(Number.isFinite) || !Number.isFinite(now)) {
      this.interrupt();
      return { state: this.state };
    }
    if (this.last !== null && (now - this.last > 1100 || now < this.last)) this.interrupt();
    const dt = this.last === null ? 0 : now - this.last;
    this.last = now;
    if (!this.baseline) return this.collectBaseline(sample, now);

    const alpha = 1 - Math.exp(-dt / 330);
    this.filtered = this.filtered
      ? sample.map((value, i) => this.filtered[i] + alpha * (value - this.filtered[i]))
      : sample;
    const score = deviation(this.filtered, this.baseline) / sensitivity;
    this.trackedMs += dt;
    if (score < 1) this.goodMs += dt;
    if (this.state === 'bad') {
      if (score < 0.72) {
        this.recoverySince ??= now;
        if (now - this.recoverySince >= 650) this.state = 'good';
      } else {
        this.recoverySince = null;
      }
    } else if (score >= 1) {
      this.slouchSince ??= now;
      if (now - this.slouchSince >= delay) {
        this.state = 'bad';
        this.nudges++;
      } else {
        this.state = 'pending';
      }
    } else {
      this.state = 'good';
    }
    if (this.state === 'good') {
      this.slouchSince = null;
      this.recoverySince = null;
    }
    return { state: this.state, progress: this.state === 'pending' ? (now - this.slouchSince) / delay : 0 };
  }
}
