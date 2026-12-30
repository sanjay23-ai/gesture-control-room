import type { Point } from "./hand.ts";
import type { Box } from "./place.ts";

export type ToTracker = { type: "load" } | { type: "frame"; frame: ImageBitmap; at: number; cutOut: boolean };
export type Seen = {
  type: "seen";
  /** When the picture was taken. */
  at: number;
  landmarks: Point[][];
  /** Shares of the picture, 0 to 1. Looked for twice a second, so often null. */
  face: Box | null;
  person: { pixels: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } | null;
  handMs: number;
  cutMs: number;
};
export type FromTracker = { type: "ready" } | { type: "failed"; message: string } | Seen;

/** Enough for the hand model, and quick to hand over. */
const SENT_WIDTH = 640;

/** The page's side of the tracking worker. Handles one picture at a time, always the newest. */
export class Tracker {
  onSeen: (seen: Seen) => void = () => {};
  onFail: (error: Error) => void = () => {};
  private worker = new Worker(new URL("./tracker.worker.ts", import.meta.url), { type: "module" });
  private busy = false;
  private closed = false;

  load(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.worker.onerror = (e) => {
        const error = new Error(e.message || "The tracking worker did not start");
        reject(error);
        this.onFail(error);
      };
      this.worker.onmessage = ({ data }: MessageEvent<FromTracker>) => {
        if (this.closed) return;
        if (data.type === "ready") return resolve();
        if (data.type === "failed") {
          reject(new Error(data.message));
          return this.onFail(new Error(data.message));
        }
        this.busy = false;
        this.onSeen(data);
      };
      this.send({ type: "load" });
    });
  }

  /** Skipped while the last picture is still being looked at. */
  look(video: HTMLVideoElement, at: number, cutOut: boolean) {
    if (this.busy || this.closed) return;
    this.busy = true;
    const height = Math.round((SENT_WIDTH * video.videoHeight) / video.videoWidth);
    createImageBitmap(video, { resizeWidth: SENT_WIDTH, resizeHeight: height }).then(
      (frame) => (this.closed ? frame.close() : this.send({ type: "frame", frame, at, cutOut }, [frame])),
      () => (this.busy = false), // no picture just now
    );
  }

  private send(message: ToTracker, transfer: Transferable[] = []) {
    this.worker.postMessage(message, transfer);
  }

  close() {
    this.closed = true;
    this.worker.terminate();
  }
}
