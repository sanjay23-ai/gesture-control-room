import { toStage, type Size } from "./hand.ts";
import type { Box } from "./place.ts";
import type { Seen } from "./tracker.ts";

/** Knows where your face is, and draws you in front of the panels that are behind you. */
export class Body {
  face: Box | null = null;
  private canvas: HTMLCanvasElement;
  private mask = document.createElement("canvas");
  private hasMask = false;
  private drawn = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  /** Take in what the tracker saw. */
  update({ face, person }: Seen, size: Size, stage: Size) {
    if (face) {
      // The detector's box leaves out hair and chin. The picture is mirrored, so left and right swap.
      const a = toStage({ x: face.x + face.width * 1.15, y: face.y - face.height * 0.45 }, size, stage);
      const b = toStage({ x: face.x - face.width * 0.15, y: face.y + face.height * 1.15 }, size, stage);
      this.face = { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
    }
    if (!person) return;
    this.mask.width = person.width;
    this.mask.height = person.height;
    this.mask.getContext("2d")!.putImageData(new ImageData(person.pixels, person.width, person.height), 0, 0);
    this.hasMask = true;
  }

  /** Call for every video frame with the panels that are behind you, in stage pixels. */
  paint(video: HTMLVideoElement, stage: Size, behind: Box[]) {
    const { canvas } = this;
    const ctx = canvas.getContext("2d")!;
    if (!behind.length || !this.hasMask) {
      if (this.drawn) ctx.clearRect(0, 0, canvas.width, canvas.height);
      this.drawn = false;
      if (!behind.length) this.hasMask = false; // it would be out of date next time
      return;
    }
    if (canvas.width !== stage.width || canvas.height !== stage.height) {
      canvas.width = stage.width;
      canvas.height = stage.height;
    }
    // Same fit as the camera picture. The canvas is mirrored by CSS, like the video.
    const scale = Math.max(stage.width / video.videoWidth, stage.height / video.videoHeight);
    const width = video.videoWidth * scale;
    const height = video.videoHeight * scale;
    const x = (stage.width - width) / 2;
    const y = (stage.height - height) / 2;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.beginPath();
    for (const b of behind) ctx.rect(stage.width - b.x - b.width - 4, b.y - 4, b.width + 8, b.height + 8);
    ctx.clip();
    ctx.drawImage(this.mask, x, y, width, height);
    ctx.globalCompositeOperation = "source-in";
    ctx.drawImage(video, x, y, width, height);
    ctx.restore();
    this.drawn = true;
  }

  clear() {
    this.canvas.getContext("2d")!.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
