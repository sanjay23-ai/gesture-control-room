// One Euro filter (Casiez et al. 2012): steady when still, quick when moving.
const alpha = (cutoff: number, dt: number) => {
  const r = 2 * Math.PI * cutoff * dt;
  return r / (r + 1);
};

export class OneEuro {
  private value: number | null = null;
  private speed = 0;
  private time = 0;

  private minCutoff: number;
  private beta: number;

  /** Lower minCutoff = steadier at rest. Higher beta = less lag when moving. */
  constructor(minCutoff: number, beta: number) {
    this.minCutoff = minCutoff;
    this.beta = beta;
  }

  next(raw: number, timeMs: number): number {
    if (this.value === null) {
      this.value = raw;
      this.time = timeMs;
      return raw;
    }
    const dt = (timeMs - this.time) / 1000;
    if (dt <= 0) return this.value;
    this.time = timeMs;
    const speed = (raw - this.value) / dt;
    this.speed += alpha(1, dt) * (speed - this.speed);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.speed);
    this.value += alpha(cutoff, dt) * (raw - this.value);
    return this.value;
  }

  reset() {
    this.value = null;
    this.speed = 0;
  }
}
