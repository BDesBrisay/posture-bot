import { CUE_KEYS, CUES } from './cues.js';

// Session history: what was recorded, how it groups into sessions, and what it says.
// Every edition records the same segments and reads them through summarize(), so the
// browser panels and the Mac menu always agree.

export const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const BREAK_OPTIONS = [10, 15, 20, 30];
export const DEFAULT_BREAK_MINUTES = 15;
export const BUCKET = 5 * MINUTE;
const KEEP = 180 * DAY;
const SAVE_EVERY = 15_000;
const LIVE = new Set(['good', 'pending', 'bad']);
const AWAY = 5 * MINUTE;

/*
 * A segment is one continuous stretch with the camera running: from Start or Resume
 * until Stop, Pause, sleep or closing the window.
 *   s, e  wall-clock start and end (ms since epoch)
 *   t, g  tracked and upright milliseconds (pauses and out-of-view time excluded)
 *   n     posture nudges
 *   u     longest unbroken upright stretch
 *   b     five-minute buckets: [epoch / BUCKET, tracked, upright, nudges]
 *   c     nudges by cue, such as { head: 2 }. Segments saved before 2.4 have none.
 */
function valid(segment) {
  return segment && Number.isFinite(segment.s) && Number.isFinite(segment.e) && segment.e >= segment.s &&
    ['t', 'g', 'n', 'u'].every(key => Number.isFinite(segment[key]) && segment[key] >= 0) &&
    Array.isArray(segment.b);
}

export function cleanSegments(value, now = Date.now()) {
  const list = Array.isArray(value) ? value.filter(valid) : [];
  const unique = new Map(list.map(segment => [segment.s, segment]));
  return [...unique.values()].filter(segment => now - segment.e < KEEP).sort((a, b) => a.s - b.s);
}

export class Journal {
  open = null;
  previous = null;
  run = 0;
  savedAt = 0;
  clearedAt = -Infinity;

  constructor({ load = () => [], save = () => {} } = {}) {
    this.load = load;
    this.store = save;
    this.segments = cleanSegments(safely(load));
  }

  get recording() { return this.open !== null; }

  begin(monitor, now = Date.now()) {
    this.end(now);
    this.open = { s: now, e: now, t: 0, g: 0, n: 0, u: 0, b: [], c: {} };
    this.segments.push(this.open);
    this.previous = counters(monitor);
    this.run = 0;
    this.away = false;
    this.savedAt = now;
  }

  record(monitor, now = Date.now()) {
    let segment = this.open;
    if (!segment) return;
    const current = counters(monitor);
    const [dt, dg, dn] = current.map((value, i) => value - this.previous[i]);
    this.previous = current;
    if (dt < 0 || dg < 0 || dn < 0) return; // A new monitor started counting from zero.
    // With the camera on but nobody in view, the session ends where they left.
    // Coming back after a long absence starts a new segment, and possibly a new session.
    this.away = monitor.state === 'waiting';
    if (this.away) return;
    if (now - segment.e > AWAY && segment.t > 0) {
      segment = this.open = { s: now, e: now, t: 0, g: 0, n: 0, u: 0, b: [], c: {} };
      this.segments.push(segment);
      this.run = 0;
    }
    segment.e = Math.max(segment.e, now);
    if (dt > 0) {
      segment.t += dt;
      segment.g += dg;
      this.run = dg >= dt - 1 ? this.run + dt : 0;
    }
    if (!LIVE.has(monitor.state)) this.run = 0;
    segment.u = Math.max(segment.u, this.run);
    segment.n += dn;
    if (dn > 0 && monitor.cue) {
      segment.c ??= {};
      segment.c[monitor.cue] = (segment.c[monitor.cue] ?? 0) + dn;
    }
    if (dt > 0 || dn > 0) {
      const index = Math.floor(now / BUCKET);
      const last = segment.b.at(-1);
      if (last?.[0] === index) {
        last[1] += dt; last[2] += dg; last[3] += dn;
      } else {
        segment.b.push([index, dt, dg, dn]);
      }
    }
    if (now - this.savedAt >= SAVE_EVERY) this.save(now);
  }

  end(now = Date.now()) {
    const segment = this.open;
    if (!segment) return;
    this.open = null;
    if (!this.away) segment.e = Math.max(segment.e, now);
    // A start that never reached the camera is not a session or a restart.
    if (segment.e - segment.s < 1000 && segment.t === 0) this.segments.splice(this.segments.indexOf(segment), 1);
    this.save(now);
  }

  clear(now = Date.now()) {
    this.clearedAt = now;
    this.segments = this.open ? [this.open] : [];
    try { this.store(this.segments); } catch { /* Storage can be disabled. */ }
  }

  save(now = Date.now()) {
    this.savedAt = now;
    for (const segment of this.segments) {
      segment.t = Math.round(segment.t); segment.g = Math.round(segment.g); segment.u = Math.round(segment.u);
      for (const bucket of segment.b) { bucket[1] = Math.round(bucket[1]); bucket[2] = Math.round(bucket[2]); }
    }
    // Another window of the same edition may have saved sessions since this one loaded.
    // History cleared here stays cleared.
    const ours = new Set(this.segments.map(segment => segment.s));
    const theirs = cleanSegments(safely(this.load), now)
      .filter(segment => !ours.has(segment.s) && segment.s > this.clearedAt);
    this.segments = cleanSegments([...this.segments, ...theirs], now);
    if (this.open && !this.segments.includes(this.open)) this.segments.push(this.open);
    try { this.store(this.segments); } catch { /* Storage can be full or disabled. */ }
  }
}

function counters(monitor) { return [monitor.trackedMs, monitor.goodMs, monitor.nudges]; }
function safely(load) { try { return load(); } catch { return []; } }

export function percent(tracked, upright) {
  return tracked >= 1000 ? Math.round(100 * upright / tracked) : null;
}

function startOfDay(time) {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function addDays(dayStart, days) {
  const date = new Date(dayStart);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
}

export function groupSessions(segments, breakMs = DEFAULT_BREAK_MINUTES * MINUTE) {
  const sessions = [];
  for (const segment of segments.toSorted((a, b) => a.s - b.s)) {
    let session = sessions.at(-1);
    if (!session || segment.s - session.end > breakMs) {
      session = { start: segment.s, end: segment.e, activeMs: 0, trackedMs: 0, goodMs: 0, nudges: 0,
        longestMs: 0, parts: [], buckets: [], cues: {} };
      sessions.push(session);
    }
    session.end = Math.max(session.end, segment.e);
    session.activeMs += segment.e - segment.s;
    session.trackedMs += segment.t;
    session.goodMs += segment.g;
    session.nudges += segment.n;
    session.longestMs = Math.max(session.longestMs, segment.u);
    session.parts.push([segment.s, segment.e]);
    session.buckets.push(...segment.b);
    for (const key of CUE_KEYS) {
      const count = segment.c?.[key];
      if (Number.isFinite(count) && count > 0) session.cues[key] = (session.cues[key] ?? 0) + count;
    }
  }
  for (const session of sessions) {
    session.restarts = session.parts.length - 1;
    session.score = percent(session.trackedMs, session.goodMs);
  }
  // Camera time with nobody ever in view is not a session. It still splits or joins the ones around it.
  return sessions.filter(session => session.trackedMs > 0);
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Everything the stats panels show, computed from recorded segments.
 * Scores are the share of tracked time spent near the calibrated position.
 */
export function summarize(segments, { now = Date.now(), breakMinutes = DEFAULT_BREAK_MINUTES } = {}) {
  const breakMs = breakMinutes * MINUTE;
  const sessions = groupSessions(segments, breakMs);
  const last = sessions.at(-1) ?? null;
  const today = startOfDay(now);
  const firstDay = addDays(today, -13);
  const days = Array.from({ length: 14 }, (_, i) => {
    const start = addDays(firstDay, i);
    return { start, label: DAY_NAMES[new Date(start).getDay()], trackedMs: 0, goodMs: 0, nudges: 0, sessions: 0, restarts: 0, longestMs: 0 };
  });
  const dayIndex = time => {
    for (let i = days.length - 1; i >= 0; i--) if (time >= days[i].start) return i;
    return -1;
  };
  const hours = Array.from({ length: 24 }, () => ({ trackedMs: 0, goodMs: 0 }));
  const stages = [0, 30, 60, 90].map(from => ({ from, trackedMs: 0, goodMs: 0 }));
  const recent = addDays(today, -27);
  const weekStart = addDays(today, -6);
  const cueCounts = {};
  let totalTracked = 0;
  for (const session of sessions) {
    totalTracked += session.trackedMs;
    if (session.end >= weekStart) {
      for (const [key, count] of Object.entries(session.cues)) cueCounts[key] = (cueCounts[key] ?? 0) + count;
    }
    const startDay = dayIndex(session.start);
    if (startDay >= 0 && session.start < addDays(today, 1)) {
      days[startDay].sessions++;
      days[startDay].restarts += session.restarts;
    }
    const sessionDay = dayIndex(session.end);
    if (sessionDay >= 0) days[sessionDay].longestMs = Math.max(days[sessionDay].longestMs, session.longestMs);
    for (const [index, tracked, upright, nudges] of session.buckets) {
      const time = index * BUCKET;
      const i = dayIndex(time);
      if (i >= 0) {
        days[i].trackedMs += tracked;
        days[i].goodMs += upright;
        days[i].nudges += nudges;
      }
      if (time >= recent) {
        const hour = hours[new Date(time).getHours()];
        hour.trackedMs += tracked;
        hour.goodMs += upright;
        const minutes = Math.max(0, (time - session.start) / MINUTE);
        const stage = stages.findLast(stage => minutes >= stage.from);
        stage.trackedMs += tracked;
        stage.goodMs += upright;
      }
    }
  }
  for (const day of days) day.score = percent(day.trackedMs, day.goodMs);
  for (const hour of hours) hour.score = hour.trackedMs >= 10 * MINUTE ? percent(hour.trackedMs, hour.goodMs) : null;
  for (const stage of stages) stage.score = stage.trackedMs >= 15 * MINUTE ? percent(stage.trackedMs, stage.goodMs) : null;

  const week = days.slice(7);
  const sum = (list, key) => list.reduce((total, item) => total + item[key], 0);
  const thisWeek = { trackedMs: sum(week, 'trackedMs'), goodMs: sum(week, 'goodMs'), nudges: sum(week, 'nudges'), sessions: sum(week, 'sessions'), longestMs: Math.max(0, ...week.map(d => d.longestMs)) };
  thisWeek.score = percent(thisWeek.trackedMs, thisWeek.goodMs);
  const priorWeek = { trackedMs: sum(days.slice(0, 7), 'trackedMs'), goodMs: sum(days.slice(0, 7), 'goodMs') };
  priorWeek.score = percent(priorWeek.trackedMs, priorWeek.goodMs);

  const cued = Object.values(cueCounts).reduce((total, count) => total + count, 0);
  const cues = Object.entries(cueCounts).map(([key, count]) => ({ key, count, label: CUES[key].label, share: count / cued }))
    .sort((a, b) => b.count - a.count);

  // A day counts toward the streak with five tracked minutes. Today does not break it until it is over.
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].trackedMs >= 5 * MINUTE) streak++;
    else if (i !== days.length - 1) break;
  }

  const current = last && now - last.end <= breakMs ? last : null;
  const summary = {
    now, breakMinutes, current, last, today: days.at(-1), week, thisWeek, priorWeek, hours, stages, streak, cues,
    recent: sessions.slice(-5).reverse(), sessionCount: sessions.length, totalTrackedMs: totalTracked,
  };
  summary.insights = insights(summary);
  return summary;
}

export function hourLabel(hour) {
  const suffix = hour < 12 ? 'AM' : 'PM';
  return (hour % 12 || 12) + ' ' + suffix;
}

export function duration(ms) {
  const minutes = Math.round(ms / MINUTE);
  if (ms > 0 && minutes < 1) return '<1m';
  if (minutes < 60) return minutes + 'm';
  const hours = Math.floor(minutes / 60);
  return hours + 'h' + (minutes % 60 ? ' ' + (minutes % 60) + 'm' : '');
}

// Short, specific observations. Each needs enough data to be honest.
function insights({ thisWeek, priorWeek, hours, stages, today, week, streak, cues }) {
  const found = [];
  const enough = 30 * MINUTE;
  if (thisWeek.trackedMs >= enough && priorWeek.trackedMs >= enough && thisWeek.score !== priorWeek.score) {
    const change = thisWeek.score - priorWeek.score;
    if (Math.abs(change) >= 3) found.push({
      tone: change > 0 ? 'up' : 'down',
      text: (change > 0 ? 'Up ' : 'Down ') + Math.abs(change) + ' points from the week before.',
    });
  }
  const cued = cues.reduce((total, cue) => total + cue.count, 0);
  if (cued >= 5 && cues[0].share >= 0.4) found.push({
    tone: 'down',
    text: Math.round(cues[0].share * 100) + '% of nudges are from ' + CUES[cues[0].key].noun + '. ' + CUES[cues[0].key].tip,
  });
  const scored = hours.map((hour, i) => ({ ...hour, hour: i })).filter(hour => hour.score !== null);
  if (scored.length >= 3) {
    const worst = scored.reduce((a, b) => (b.score < a.score ? b : a));
    const best = scored.reduce((a, b) => (b.score > a.score ? b : a));
    if (best.score - worst.score >= 8) {
      found.push({ tone: 'down', text: 'Your posture slips most around ' + hourLabel(worst.hour) + '.' });
      found.push({ tone: 'up', text: 'You sit best around ' + hourLabel(best.hour) + '.' });
    }
  }
  const [fresh, ...later] = stages;
  const fade = later.find(stage => stage.score !== null && fresh.score !== null && fresh.score - stage.score >= 8);
  if (fade) found.push({
    tone: 'down',
    text: 'Posture fades about ' + (fade.from === 60 ? 'an hour' : fade.from + ' minutes') + ' into a session. A short break helps.',
  });
  if (today.restarts >= 2) found.push({
    tone: 'neutral', text: today.restarts + ' quick stops and starts today were kept within their sessions.',
  });
  if (thisWeek.longestMs >= 10 * MINUTE) found.push({
    tone: 'up', text: 'Longest upright stretch this week: ' + duration(thisWeek.longestMs) + '.',
  });
  if (streak >= 3) found.push({ tone: 'up', text: streak + ' days in a row with Posture Bot.' });
  const active = week.filter(day => day.trackedMs >= 5 * MINUTE);
  if (!found.length && active.length && thisWeek.nudges > 0) {
    const perHour = thisWeek.nudges / (thisWeek.trackedMs / HOUR);
    found.push({ tone: 'neutral', text: 'About ' + (perHour < 1 ? 'one nudge every ' + duration(HOUR / perHour) : Math.round(perHour) + ' nudges an hour') + ' this week.' });
  }
  return found.slice(0, 3);
}
