/** The parts of YouTube's official player that we use. */
export type Player = {
  playVideo(): void;
  pauseVideo(): void;
  nextVideo(): void;
  getVolume(): number;
  setVolume(volume: number): void;
  destroy(): void;
  getVideoData?(): { title?: string; author?: string };
};
type YouTube = { Player: new (el: HTMLElement, options: object) => Player };

/** Players on screen now, newest last, so voice commands can reach them. */
export const players = new Map<string, Player>();

let loading: Promise<YouTube> | undefined;

export function loadYouTube(): Promise<YouTube> {
  return (loading ??= new Promise((resolve, reject) => {
    const w = window as unknown as { YT: YouTube; onYouTubeIframeAPIReady: () => void };
    w.onYouTubeIframeAPIReady = () => resolve(w.YT);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      loading = undefined;
      reject(new Error("YouTube did not load"));
    };
    document.head.append(script);
  }));
}
