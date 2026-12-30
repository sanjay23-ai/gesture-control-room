/** The only addresses this can open. */
const SITES: Record<string, string> = {
  Claude: "https://claude.ai/new",
  Spotify: "https://open.spotify.com/",
  Instagram: "https://www.instagram.com/",
  X: "https://x.com/",
  Gmail: "https://mail.google.com/",
  "Google Drive": "https://drive.google.com/",
  GitHub: "https://github.com/",
  WhatsApp: "https://web.whatsapp.com/",
  Notion: "https://www.notion.so/",
};

/** `ask` is typed into a new Claude chat. Claude waits for the person to press Enter. */
export function siteFor(app: string, ask = ""): string | undefined {
  if (!Object.hasOwn(SITES, app)) return;
  return app === "Claude" && ask ? `${SITES.Claude}?q=${encodeURIComponent(ask.slice(0, 1500).toWellFormed())}` : SITES[app];
}
