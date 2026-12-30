import { useEffect, useRef } from "react";
import type { PanelData } from "@/lib/panels";
import { loadYouTube, players, type Player } from "@/lib/player";

/** Quiet enough for the microphone to still hear you. */
const START_VOLUME = 40;

type Props = { panel: PanelData; paused: boolean; onStatus: (status: string, failed?: boolean, title?: string) => void };

export default function VideoBody({ panel, paused, onStatus }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const report = useRef(onStatus);
  useEffect(() => {
    report.current = onStatus;
  });

  const { id, videos } = panel;
  useEffect(() => {
    if (!videos.length) return;
    let player: Player | undefined;
    let gone = false;
    let index = 0;
    const slot = document.createElement("div"); // YouTube replaces this with its player
    holder.current!.append(slot);
    loadYouTube()
      .then((YT) => {
        if (gone) return;
        const created = new YT.Player(slot, {
          width: "100%",
          height: "100%",
          videoId: videos[0].id,
          playerVars: { autoplay: 1, playsinline: 1, rel: 0 },
          events: {
            onReady: () => {
              created.setVolume(START_VOLUME);
              created.playVideo();
              players.set(id, created);
            },
            onStateChange: ({ data }: { data: number }) => {
              if (data === 1) {
                // A pasted link has no title until YouTube loads it.
                const { title, author } = created.getVideoData?.() ?? {};
                const video = videos[index];
                report.current(`Playing · ${video.channel || author || "YouTube"}`, false, video.title || title || "YouTube video");
              }
              if (data === 2) report.current("Paused");
              if (data === 0) report.current("Finished. Say “next song” for another.");
            },
            // Some owners don't allow playing outside YouTube, so move on to the next match.
            onError: () => next(),
          },
        });
        const next = () => {
          index++;
          if (index >= videos.length) return report.current("None of these can play here.", true);
          report.current("Loading the next one");
          (created as Player & { loadVideoById(id: string): void }).loadVideoById(videos[index].id);
        };
        created.nextVideo = next;
        player = created;
      })
      .catch(() => report.current("YouTube did not load. Check your internet connection.", true));
    return () => {
      gone = true;
      players.delete(id);
      player?.destroy();
      slot.remove();
    };
  }, [id, videos]);

  const wasPaused = useRef(paused);
  useEffect(() => {
    if (wasPaused.current === paused) return;
    wasPaused.current = paused;
    if (paused) players.get(id)?.pauseVideo();
    else players.get(id)?.playVideo();
  }, [paused, id]);

  return <div ref={holder} className="video" />;
}
