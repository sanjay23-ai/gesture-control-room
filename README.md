# Gesture control room

Run your apps and AI agents with your hands and voice, in front of your webcam. Panels float beside your face:
pinch to grab them, throw them, push two together, or put them behind you.

**Try it now:** https://gesture-control-room.vercel.app (nothing to install)

Use Chrome or Edge on a computer with a webcam and a microphone.

| | Website | Full version |
| --- | --- | --- |
| Hands, voice, throwing, merging, depth and sound | Yes | Yes |
| WhatsApp, X, GitHub, Claude, Gmail and the rest | In a window inside a frame that stays still | Live inside the panels, which you can carry, on Windows |
| Open programs and folders on your computer | No | Yes, on Windows |
| Research and email agents | Open in your own Claude, typed in for you | In the panels, with your own Claude API key |
| Play a song by name | Only if the site's owner has added a YouTube key | With your own free YouTube key |

## Full version

1. [Download the ZIP](https://github.com/sanjay23-ai/gesture-control-room/archive/refs/heads/main.zip), right-click it and choose **Extract All**.
2. Open the extracted folder and double-click **start.cmd**. If Windows warns about it, choose **More info**, then **Run anyway**.
3. The first start takes a few minutes. Then your browser opens. Press **Start** and allow the camera and microphone.

Keep the black window open while you use it. Your accounts, keys and video stay on your computer.

On a Mac or Linux, install [Node.js](https://nodejs.org), then run `npm install`, `npm run build` and `npm start`
in the folder and open http://localhost:3000. Apps open in windows beside you there.

**The website and pop-ups:** the first time you open an app by voice or hand, the browser may block its window. Click the
icon in the address bar and choose "Always allow".

## What you can do

| Do this | To |
| --- | --- |
| Pinch thumb and index finger over a panel, then move | Grab and drag it |
| Pinch a research list, flick it and let go while moving | Send it to the Email agent, which writes a draft for each entry |
| Flick a research list at an open Claude panel | Have Claude summarise it |
| Pinch a panel with each hand and push them together | Merge them into one |
| Hold a panel and push your hand away from the camera | Put it behind you; pull towards the camera to bring it back |
| Pinch an app icon at the side | Open that app in a panel beside your face |
| Point two fingers up over a panel, then move up or down | Scroll it |
| Hold an open palm still for one second | Pause everything; do it again to resume |

| Say this | To |
| --- | --- |
| "Close this" while pointing at a panel | Close that panel |
| "Find 10 startups that just raised", "research electric bikes" | Start the research agent in a new panel |
| "Close everything", "open research 2", "open everything" | Hide panels, or bring them back |
| "Open Claude", "open Settings", "open my downloads" | Open an app or folder on this computer |
| "Open YouTube and Spotify", "open bbc dot co dot uk" | Open websites (installed apps win) |
| "Play Shape of You", "pause the song", "next song", "turn it down" | Play a video in a panel and control it |
| "Play lofi on Spotify", "search for trains to Leeds" | Open search results |
| "Ask Claude to plan my week", "write a poem about rain" | Give Claude a task |
| "Email these companies about our launch" | Draft emails from the research panel |
| "Put this behind me", "bring it to the front" | Move a panel behind or in front of your body |
| "Bring everything closer" | Gather the panels beside your face |
| "Sound off", "sound on" | Silence the sound effects |
| "Practice" | Open two made-up lists to try throwing and merging |
| "Send them", then hold the button | Check the list, then send |
| "Pause everything", "resume", "stop listening" | Control the room |

With a mouse, drag or flick a panel by its title bar, use the wheel to scroll, and use the Pause all button.

Press D to show the tracking readout. It shows which gesture is seen and counts each one. Tuning lives in
`lib/hand.ts` (pinch thresholds), `lib/gestures.ts` (hold time and finger shapes) and
`components/ControlRoom.tsx` (smoothing and scroll speed). If throws trigger too easily or not enough, compare
"last drop speed" in the readout with `THROW_SPEED` in `lib/throw.ts`. `MERGE_OVERLAP` in `lib/merge.ts` sets
how far panels must be pushed together.

## Apps in panels

YouTube plays inside its panel. The other apps don't allow a page to contain them, so the app opens their
real window in the same browser, where you're already signed in, and keeps it exactly over the panel. You can
click and type in it, scroll it with two fingers, and carry it around by its panel. Up to two are open at once.
They always stay in front of you, and anyone watching your screen can read them. This part needs Windows, and
Chrome or Edge. `scripts/dock.ps1` is the program that moves the windows.

## Setting up the services

All of these are optional. Everything goes in a file called `.env.local` in this folder, which `start.cmd` makes for you. Git ignores it, and the keys stay on the
server. Restart the app after changing it.

```
ANTHROPIC_API_KEY=
YOUTUBE_API_KEY=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
```

| Without | What happens instead |
| --- | --- |
| Claude, or no credit left | The request is typed into claude.ai in a panel, where you press Enter |
| YouTube key | You can still paste a video link into the YouTube panel |
| Gmail | Drafts stay in the panel, each with an "Open in Gmail" link |

**Claude.** The Claude API is paid for separately from a Claude subscription. Use
`ant auth login   # or set ANTHROPIC_API_KEY`, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart

**YouTube and Gmail** share one project at https://console.cloud.google.com:

1. Enable "YouTube Data API v3" and "Gmail API".
2. Create an API key for YouTube. The free allowance is 100 searches a day.
3. Set up the OAuth consent screen in Testing, with your own address as a test user.
4. Create an OAuth client of type **Web application** with the redirect address
   `http://localhost:3000/api/google/callback`.
5. Restart the app and press "Connect Gmail" on an email panel.

The app asks Gmail only for permission to write and send mail (`gmail.compose`). The sign-in is saved in
`~/.control-room/google.json`. While the consent screen is in Testing, it ends after 7 days.

## How the agents behave

- A throw starts an agent straight away, and that is paid for. It sends the first 10 entries. Press Stop to cancel.
- Lists and Claude answers merge with each other, and emails merge with emails. Entries with the same name are
  joined. Merging happens in the browser and costs nothing.
- Research makes up to 8 web searches per request and Claude tasks up to 4 (`SEARCHES` in
  `app/api/agent/route.ts`). The email agent has no tools.
- A research result is shown only if its link was among the pages the search returned.
- Closing a panel stops its request. Pausing holds back results on screen, but work already started
  carries on, and is paid for.
- Drafts are addressed to you until you type someone else's address.
- Nothing sends from a spoken word. "Send" shows who will get it and how many. Only holding the button
  for 1.5 seconds sends, and each draft can be sent once.
- Before emailing real companies, check the rules on marketing email, such as the ICO's in the UK.

## Changing the code

`npm run dev` shows changes as you make them, and `npm test` runs the checks. `lib/web.ts` decides what the public
website may do. To publish your own copy, import the repository at https://vercel.com/new. **Don't add
`ANTHROPIC_API_KEY` or the Google client there**: the website ignores them. A `YOUTUBE_API_KEY` is used by every
visitor and shares one daily allowance.

App icons are listed in `lib/apps.ts`.

## Opening things on this computer

`app/api/open` opens Start menu apps, common folders and https addresses. It has no way to run
commands, and uninstallers are left out. It answers only this app's own page, on this computer:
`npm start` and `npm run dev` listen on 127.0.0.1, so keep it that way. Windows only. More websites and spoken
nicknames can be added in `lib/findTarget.ts`.

Hands, face and outline are found in a background worker (`lib/tracker.worker.ts`), so the picture stays smooth.
Video never leaves the browser. Speech recognition is the browser's own, and Chrome sends the audio
to Google to turn it into text. The camera needs `localhost` or HTTPS.
