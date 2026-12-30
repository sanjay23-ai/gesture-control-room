import {
  siClaude, siGithub, siGmail, siGoogledrive, siInstagram, siNotion, siSpotify, siWhatsapp, siX, siYoutube,
} from "simple-icons";

const app = (icon: { title: string; hex: string; path: string }, name = icon.title) => ({
  name,
  colour: `#${icon.hex}`,
  path: icon.path,
});

/** The app on the rails with this spoken name, if there is one. */
export function railApp(spoken: string) {
  const heard = spoken.toLowerCase().replace(/[^a-z]/g, "");
  const name = ({ cloud: "claude", clawed: "claude", email: "gmail", drive: "googledrive", twitter: "x" } as Record<string, string>)[heard] ?? heard;
  return [...RAILS.left, ...RAILS.right].find((a) => a.name.toLowerCase().replace(/[^a-z]/g, "") === name);
}

/** Apps on the two rails, top to bottom. Each name is something you could also say after "open". */
export const RAILS = {
  left: [app(siClaude), app(siYoutube), app(siSpotify), app(siInstagram), app(siX)],
  right: [app(siGmail), app(siGoogledrive), app(siGithub), app(siWhatsapp), app(siNotion)],
};
