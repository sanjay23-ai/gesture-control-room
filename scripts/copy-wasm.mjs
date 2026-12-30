// Serve MediaPipe's WASM from our own origin, always matching the installed version.
import { cpSync, mkdirSync, readdirSync } from "node:fs";

const from = "node_modules/@mediapipe/tasks-vision/wasm";
const to = "public/wasm";
mkdirSync(to, { recursive: true });
for (const file of readdirSync(from)) {
  if (file.startsWith("vision_")) cpSync(`${from}/${file}`, `${to}/${file}`);
}
