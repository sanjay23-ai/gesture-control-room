import { isOurSite } from "@/lib/guard";

export type Video = { id: string; title: string; channel: string };

const ENTITIES: Record<string, string> = { "&amp;": "&", "&#39;": "'", "&quot;": '"', "&lt;": "<", "&gt;": ">" };
const plain = (s: string) => s.replace(/&(amp|#39|quot|lt|gt);/g, (e) => ENTITIES[e]);

/** Finds videos that YouTube allows to be played inside other pages. */
export async function POST(request: Request) {
  if (!isOurSite(request)) return Response.json({ error: "Not allowed" }, { status: 403 });
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return Response.json({ notConnected: true });
  const body = await request.json().catch(() => null);
  const query = typeof body?.query === "string" ? body.query.trim().toLowerCase().slice(0, 200) : "";
  if (!query) return Response.json({ error: "Nothing to play" }, { status: 400 });

  const search = new URLSearchParams({
    part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "5", q: query,
  });
  try {
    const base = process.env.YOUTUBE_API_URL ?? "https://www.googleapis.com/youtube/v3";
    const response = await fetch(`${base}/search?${search}`, {
      headers: { "X-Goog-Api-Key": key },
      // The free allowance is 100 searches a day for everybody together, so remember answers for a week.
      cache: "force-cache",
      next: { revalidate: 7 * 24 * 3600 },
      signal: AbortSignal.timeout(10_000),
    });
    const data = await response.json();
    if (!response.ok) {
      console.error("YouTube search failed", response.status, data?.error?.message);
      const limit = response.status === 429 || /quota/i.test(data?.error?.message ?? "");
      if (!limit) return Response.json({ notConnected: true, error: "Google says the YouTube key isn't valid" });
      return Response.json({ notConnected: true, error: "Today's free YouTube searches are used up" });
    }
    type Result = { id: { videoId: string }; snippet: { title: string; channelTitle: string } };
    const videos: Video[] = (data.items as Result[]).map(({ id, snippet }) => ({
      id: id.videoId,
      title: plain(snippet.title),
      channel: plain(snippet.channelTitle),
    }));
    return Response.json({ videos });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Can't reach YouTube" });
  }
}
