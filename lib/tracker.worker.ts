// Finds hands, your face and your outline away from the page, so the picture and panels never wait.
import { FaceDetector, FilesetResolver, HandLandmarker, ImageSegmenter } from "@mediapipe/tasks-vision";
import type { FromTracker, ToTracker } from "./tracker";

const FACE_EVERY_MS = 500;
/** The outline model works at about this size, so a bigger picture only costs time. */
const OUTLINE = { width: 320, height: 180 };

const page = self as unknown as {
  postMessage(message: FromTracker, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<ToTracker>) => void) | null;
};

let hands: HandLandmarker | undefined;
let faces: FaceDetector | undefined;
let outline: ImageSegmenter | undefined;
let faceAt = -Infinity;
const small = new OffscreenCanvas(OUTLINE.width, OUTLINE.height);

const either = <T>(create: (delegate: "GPU" | "CPU") => Promise<T>) => create("GPU").catch(() => create("CPU"));

async function load() {
  // Next.js starts this as a classic worker, which can't load the module build. Other bundlers may differ.
  let vision = await FilesetResolver.forVisionTasks("/wasm");
  const loadHands = () =>
    either((delegate) =>
      HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: "/hand_landmarker.task", delegate },
        canvas: new OffscreenCanvas(1, 1), // each GPU model needs one of its own here
        runningMode: "VIDEO",
        numHands: 2,
      }),
    );
  hands = await loadHands().catch(async () => {
    vision = await FilesetResolver.forVisionTasks("/wasm", true);
    return loadHands();
  });
  page.postMessage({ type: "ready" });
  // Loaded last, so hands work straight away. Without these, panels simply stay in front.
  try {
    faces = await FaceDetector.createFromOptions(vision, {
      baseOptions: { modelAssetPath: "/face.tflite", delegate: "CPU" },
      runningMode: "VIDEO",
    });
    const made = await either((delegate) =>
      ImageSegmenter.createFromOptions(vision, {
        baseOptions: { modelAssetPath: "/selfie_segmenter.tflite", delegate },
        canvas: new OffscreenCanvas(1, 1),
        runningMode: "VIDEO",
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      }),
    );
    // The first run is slow, so do it now and not when a panel first goes behind you.
    small.getContext("2d")!.fillRect(0, 0, small.width, small.height);
    made.segmentForVideo(small, 1).close();
    outline = made;
  } catch (error) {
    console.error("No body depth", error);
  }
}

function look({ frame, at, cutOut }: Extract<ToTracker, { type: "frame" }>) {
  const began = performance.now();
  const landmarks = hands!.detectForVideo(frame, at).landmarks;
  const handMs = performance.now() - began;

  let face: Extract<FromTracker, { type: "seen" }>["face"] = null;
  if (faces && at - faceAt > FACE_EVERY_MS) {
    faceAt = at;
    const boxes = faces.detectForVideo(frame, at).detections.map((d) => d.boundingBox!);
    const box = boxes.sort((a, b) => b.width - a.width)[0];
    if (box)
      face = {
        x: box.originX / frame.width, y: box.originY / frame.height,
        width: box.width / frame.width, height: box.height / frame.height,
      };
  }

  let person: Extract<FromTracker, { type: "seen" }>["person"] = null;
  const cutting = performance.now();
  if (cutOut && outline) {
    small.getContext("2d")!.drawImage(frame, 0, 0, small.width, small.height);
    const result = outline.segmentForVideo(small, at);
    const mask = result.confidenceMasks?.[0];
    if (mask) {
      const likely = mask.getAsFloat32Array();
      const pixels = new Uint8ClampedArray(likely.length * 4);
      // Sharpen the soft edge, so the panel doesn't shine through you.
      for (let i = 0; i < likely.length; i++) pixels[i * 4 + 3] = ((likely[i] - 0.35) / 0.35) * 255;
      person = { pixels, width: mask.width, height: mask.height };
    }
    result.close();
  }
  const cutMs = performance.now() - cutting;
  frame.close();
  page.postMessage({ type: "seen", at, landmarks, face, person, handMs, cutMs }, person ? [person.pixels.buffer] : []);
}

page.onmessage = ({ data }) => {
  const failed = (error: unknown) => page.postMessage({ type: "failed", message: String(error) });
  if (data.type === "load") return void load().catch(failed);
  try {
    look(data);
  } catch (error) {
    failed(error);
  }
};
