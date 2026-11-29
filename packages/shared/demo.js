const neutral = [0.52, 0.48, 0.30, 0, -1.1, 0.02];
const slouch = [0.30, 0.55, 0.45, 0, -1.02, 0.04];

export function demoSample(elapsedMs) {
  const seconds = (elapsedMs / 1000) % 30;
  if (seconds >= 25 && seconds < 28) return null;
  return seconds >= 7 && seconds < 20 ? slouch : neutral;
}
