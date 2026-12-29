const neutral = [0.52, 0.48, 0.30, 0, -1.1, 0.02];
// Each demo cycle drifts a different way, so the walkthrough shows how the cue changes.
const drifts = [
  [0.30, 0.55, 0.45, 0, -1.02, 0.04],
  [0.45, 0.49, 0.31, 0, -0.82, 0.02],
  [0.50, 0.48, 0.31, 0.42, -1.1, 0.05],
];

export function demoSample(elapsedMs) {
  const seconds = (elapsedMs / 1000) % 30;
  if (seconds >= 25 && seconds < 28) return null;
  return seconds >= 7 && seconds < 20 ? drifts[Math.floor(elapsedMs / 30_000) % drifts.length] : neutral;
}

// Two weeks of plausible desk days so the demo can show what the stats look like.
// Mornings run strong, mid-afternoon slips, and long sessions fade.
export function sampleHistory(now = Date.now()) {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  // Cues use their own sequence so the rest of the sample stays the same.
  let cueSeed = 11;
  const sampleCue = () => {
    const roll = (cueSeed = (cueSeed * 16807) % 2147483647) / 2147483647;
    return roll < 0.46 ? 'head' : roll < 0.7 ? 'close' : roll < 0.87 ? 'slump' : roll < 0.95 ? 'side' : 'shoulders';
  };
  const bucket = 5 * 60_000;
  const segments = [];
  const today = new Date(now);
  for (let back = 13; back >= 0; back--) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
    if ([0, 6].includes(day.getDay()) && random() < 0.75) continue;
    const plan = [[8.75 + random() * 0.6, 70 + random() * 60], [13 + random() * 0.7, 60 + random() * 70], [15.6 + random() * 0.5, 30 + random() * 50]];
    for (const [hour, minutes] of plan) {
      let start = day.getTime() + hour * 3_600_000;
      const sessionStart = start;
      const end = start + minutes * 60_000;
      const latest = now - 30 * 60_000;
      if (start > latest) break;
      // Quick stops and starts are common. They should fold into one session.
      const stops = random() < 0.45 ? 1 + Math.floor(random() * 3) : 0;
      const cuts = Array.from({ length: stops }, () => start + random() * (end - start)).sort((a, b) => a - b);
      const edges = [start, ...cuts.flatMap(cut => [cut, cut + (1 + random() * 6) * 60_000]), end];
      for (let i = 0; i < edges.length; i += 2) {
        const s = edges[i];
        const e = Math.min(edges[i + 1], latest);
        if (e <= s) continue;
        const segment = { s: Math.round(s), e: Math.round(e), t: 0, g: 0, n: 0, u: 0, b: [], c: {} };
        for (let at = s; at < e; at += bucket) {
          const span = Math.min(bucket, e - at);
          const clock = new Date(at).getHours() + new Date(at).getMinutes() / 60;
          const into = (at - sessionStart) / 60_000;
          const quality = 0.9 - (clock > 14.5 && clock < 16.5 ? 0.17 : 0) - Math.max(0, into - 50) / 400 -
            random() * 0.1 + (13 - back) * 0.006;
          const tracked = Math.round(span * (0.88 + random() * 0.1));
          const upright = Math.round(tracked * Math.max(0.35, Math.min(0.99, quality)));
          const nudges = random() < (1 - quality) * 1.4 ? 1 : 0;
          if (nudges) { const cue = sampleCue(); segment.c[cue] = (segment.c[cue] ?? 0) + 1; }
          segment.t += tracked; segment.g += upright; segment.n += nudges;
          segment.u = Math.min(Math.round(e - s), Math.max(segment.u, Math.round(upright * (1 + random() * 2.4))));
          segment.b.push([Math.floor(at / bucket), tracked, upright, nudges]);
        }
        segments.push(segment);
      }
    }
  }
  return segments;
}
