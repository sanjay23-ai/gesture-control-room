type Note = { from: number; to?: number; at?: number; length: number; volume?: number; shape?: OscillatorType };

/** Every sound is made here, so there are no audio files. Quiet enough not to disturb the microphone. */
const SOUNDS = {
  open: [{ from: 420, to: 840, length: 0.16 }],
  close: [{ from: 620, to: 300, length: 0.14 }],
  grab: [{ from: 520, length: 0.05 }],
  drop: [{ from: 340, length: 0.06 }],
  throw: [{ from: 260, to: 1500, length: 0.28, shape: "triangle" }],
  merge: [523, 659, 784, 1047].map((from, i) => ({ from, at: i * 0.06, length: 0.45 })),
  done: [{ from: 784, length: 0.18 }, { from: 1175, at: 0.11, length: 0.3 }],
  behind: [{ from: 500, to: 230, length: 0.25 }],
  front: [{ from: 230, to: 500, length: 0.25 }],
  pause: [{ from: 440, length: 0.12 }, { from: 294, at: 0.12, length: 0.25 }],
  resume: [{ from: 294, length: 0.12 }, { from: 440, at: 0.12, length: 0.25 }],
} satisfies Record<string, Note[]>;

export type Sound = keyof typeof SOUNDS;

let audio: AudioContext | undefined;
let muted = false;
export const setMuted = (on: boolean) => void (muted = on);

export function playSound(name: Sound) {
  if (muted) return;
  audio ??= new AudioContext();
  // Browsers stay silent until the page is first clicked.
  if (audio.state === "suspended") return void audio.resume().catch(() => {});
  for (const { from, to = from, at = 0, length, volume = 0.05, shape = "sine" } of SOUNDS[name] as Note[]) {
    const start = audio.currentTime + at;
    const tone = audio.createOscillator();
    const level = audio.createGain();
    tone.type = shape;
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + length);
    level.gain.setValueAtTime(0, start);
    level.gain.linearRampToValueAtTime(volume, start + 0.012);
    level.gain.exponentialRampToValueAtTime(0.0001, start + length);
    tone.connect(level).connect(audio.destination);
    tone.start(start);
    tone.stop(start + length);
  }
}
