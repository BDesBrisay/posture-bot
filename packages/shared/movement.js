import { MINUTE } from './history.js';

export const MOVE_OPTIONS = [0, 30, 45, 60];
export const DEFAULT_MOVE_MINUTES = 45;
export const REST = 2 * MINUTE;
export const SNOOZE = 10 * MINUTE;

/**
 * How long you have been sitting without a real break. Any two minutes out of view,
 * paused or stopped counts as one, so quick stops and starts keep the clock running.
 */
export class SittingClock {
  since = null;
  seenAt = null;
  quietUntil = -Infinity;

  /** Call whenever someone is in view. */
  seen(now = Date.now()) {
    if (this.seenAt === null || now - this.seenAt >= REST || now < this.seenAt) {
      this.since = now;
      this.quietUntil = -Infinity;
    }
    this.seenAt = now;
  }

  sittingMs(now = Date.now()) {
    return this.seenAt === null || now - this.seenAt >= REST ? 0 : this.seenAt - this.since;
  }

  due(minutes, now = Date.now()) {
    return minutes > 0 && now >= this.quietUntil && this.sittingMs(now) >= minutes * MINUTE;
  }

  snooze(now = Date.now()) { this.quietUntil = now + SNOOZE; }

  /** Starts the clock partway through, so the demo can reach a reminder in seconds. */
  static demo(minutes, now = Date.now(), lead = 21_000) {
    const clock = new SittingClock();
    clock.seen(now);
    if (minutes > 0) clock.since = now - minutes * MINUTE + lead;
    return clock;
  }
}
