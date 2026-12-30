export type App = { Name: string; AppID: string };
/** `launch` is handed to Windows Explorer or the default browser, never to a command line. */
export type Target = { name: string; launch: string };
export type Found = { target: Target } | { options: string[] } | null;

const SITES: Record<string, [name: string, url: string]> = {
  youtube: ["YouTube", "https://www.youtube.com"],
  spotify: ["Spotify", "https://open.spotify.com"],
  claude: ["Claude", "https://claude.ai"],
  chatgpt: ["ChatGPT", "https://chatgpt.com"],
  google: ["Google", "https://www.google.com"],
  gmail: ["Gmail", "https://mail.google.com"],
  googledrive: ["Google Drive", "https://drive.google.com"],
  googlemaps: ["Google Maps", "https://maps.google.com"],
  googlecalendar: ["Google Calendar", "https://calendar.google.com"],
  github: ["GitHub", "https://github.com"],
  linkedin: ["LinkedIn", "https://www.linkedin.com"],
  instagram: ["Instagram", "https://www.instagram.com"],
  facebook: ["Facebook", "https://www.facebook.com"],
  twitter: ["X", "https://x.com"],
  x: ["X", "https://x.com"],
  reddit: ["Reddit", "https://www.reddit.com"],
  netflix: ["Netflix", "https://www.netflix.com"],
  amazon: ["Amazon", "https://www.amazon.co.uk"],
  whatsapp: ["WhatsApp", "https://web.whatsapp.com"],
  canva: ["Canva", "https://www.canva.com"],
  figma: ["Figma", "https://www.figma.com"],
  notion: ["Notion", "https://www.notion.so"],
};

const FOLDERS: Record<string, string> = {
  downloads: "shell:Downloads",
  documents: "shell:Personal",
  desktop: "shell:Desktop",
  pictures: "shell:My Pictures",
  music: "shell:My Music",
  videos: "shell:My Video",
};

/** What speech recognition tends to write for a name, and everyday short names. */
const ALIASES: Record<string, string> = {
  cloud: "claude",
  clawed: "claude",
  clod: "claude",
  vscode: "visualstudiocode",
  chrome: "googlechrome",
  edge: "microsoftedge",
  explorer: "fileexplorer",
  files: "fileexplorer",
  drive: "googledrive",
  email: "gmail",
  maps: "googlemaps",
};

const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const app = (a: App): Target => ({ name: a.Name, launch: `shell:AppsFolder\\${a.AppID}` });

/** Installed app first, then website, then folder, then partial app names. Never guesses. */
export function findTarget(spoken: string, installed: App[]): Found {
  const apps = installed.filter((a) => !/uninstall/i.test(a.Name));
  const exact = (key: string): Target | null => {
    // Two installs of one app can share a name; the Store version (its ID has "!") is the maintained one.
    const same = apps.filter((a) => squash(a.Name) === key);
    if (same.length) return app(same.find((a) => a.AppID.includes("!")) ?? same[0]);
    if (Object.hasOwn(SITES, key)) return { name: SITES[key][0], launch: SITES[key][1] };
    const folder = key.replace(/folder$/, "");
    if (Object.hasOwn(FOLDERS, folder)) return { name: folder, launch: FOLDERS[folder] };
    return null;
  };

  const key = squash(spoken);
  if (!key) return null;
  const hit = exact(key) ?? (Object.hasOwn(ALIASES, key) ? exact(ALIASES[key]) : null);
  if (hit) return { target: hit };

  const words = spoken.toLowerCase().split(/\s+/);
  const partial = apps.filter((a) => {
    const parts = a.Name.toLowerCase().split(/[^\p{L}\p{N}]+/u);
    return words.every((w) => parts.some((part) => part.startsWith(w)));
  });
  const names = [...new Set(partial.map((a) => a.Name))].sort((a, b) => a.length - b.length);
  if (names.length === 1) return { target: app(partial[0]) };
  if (names.length > 1) return { options: names.slice(0, 4) };

  const domain = spoken.toLowerCase().replace(/\s+dot\s+/g, ".").replace(/\s+/g, "");
  if (/^([a-z0-9-]+\.)+(com|org|net|io|ai|co|uk|dev|app|edu|gov|in)$/.test(domain))
    return { target: { name: domain, launch: `https://${domain}` } };
  return null;
}

export function searchTarget(site: string, query: string): Target | null {
  const q = encodeURIComponent(query);
  if (site === "youtube")
    return { name: `YouTube results for ${query}`, launch: `https://www.youtube.com/results?search_query=${q}` };
  if (site === "spotify")
    return { name: `Spotify results for ${query}`, launch: `https://open.spotify.com/search/${q}` };
  if (site === "google")
    return { name: `Google results for ${query}`, launch: `https://www.google.com/search?q=${q}` };
  return null;
}
