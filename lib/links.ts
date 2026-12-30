/** The video in a YouTube address, or null. */
export function youtubeId(text: string): string | null {
  const m = text.match(/(?:youtube\.com\/(?:watch\?(?:\S*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/);
  return m?.[1] ?? null;
}
