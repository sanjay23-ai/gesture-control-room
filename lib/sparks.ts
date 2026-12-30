import type { Point } from "./hand.ts";

type Spark = Point & { vx: number; vy: number; born: number; life: number; colour: string };

/** Bursts of light for throws and merges. Draws only while something is glowing. */
export class Sparks {
  private sparks: Spark[] = [];
  private frame = 0;
  private last = 0;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  /** `push` adds a shared direction, so a throw streams and a merge blooms. */
  burst(at: Point, colours: string[], count: number, push: Point = { x: 0, y: 0 }) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const now = performance.now();
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 80 + Math.random() * 420;
      this.sparks.push({
        x: at.x, y: at.y, born: now, life: 450 + Math.random() * 550, colour: colours[i % colours.length],
        vx: Math.cos(angle) * speed + push.x * (0.2 + Math.random() * 0.5),
        vy: Math.sin(angle) * speed + push.y * (0.2 + Math.random() * 0.5),
      });
    }
    if (this.frame) return;
    this.canvas.width = this.canvas.clientWidth;
    this.canvas.height = this.canvas.clientHeight;
    this.last = now;
    this.frame = requestAnimationFrame(this.draw);
  }

  private draw = (now: number) => {
    const ctx = this.canvas.getContext("2d")!;
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    this.sparks = this.sparks.filter((s) => now - s.born < s.life);
    for (const s of this.sparks) {
      const drag = Math.exp(-3 * dt);
      s.vx *= drag;
      s.vy *= drag;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const left = 1 - (now - s.born) / s.life;
      ctx.globalAlpha = Math.max(left, 0);
      ctx.strokeStyle = s.colour;
      ctx.lineWidth = 1 + left * 3;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.05, s.y - s.vy * 0.05);
      ctx.stroke();
    }
    this.frame = this.sparks.length ? requestAnimationFrame(this.draw) : 0;
  };

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.sparks = [];
  }
}
