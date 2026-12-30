# Little Ideas V6

iPhone web app: https://architkhandelwal2005.github.io/little-ideas/

Open the link in Safari, tap **Share**, then **Add to Home Screen**. If Safari offers **Open as Web App**, enable it before tapping **Add**.

**Watch** opens directly when the app starts. It shows one short learning video at a time and refreshes automatically on launch and when returning after 15 minutes. Swipe up over the video or tap **Next**. **Play** and **Sound on** control the original YouTube player; **Player controls** restores direct interaction with it. Browser autoplay rules can require a tap to start or unmute playback.

The scheduled GitHub Action in `.github/workflows/update-feed.yml` checks seven official YouTube channels four times daily. `fetch_feed.py` collects public video metadata, keeps clips from 5 to 180 seconds, and favors book content over expert talks. It does not download or rehost videos. The public Cloudflare Worker at `https://little-ideas-refresh.architkhandelwal2005.workers.dev/refresh` serves that verified selection to the app. The published `feed.json` remains available if the Worker is temporarily unreachable. YouTube's public page format can change, so automatic duration checks may need maintenance.

Use **Watch → Add a Reel or Short** to save a public Instagram Reel or post URL. The app loads Instagram's official embed, subject to the creator's and browser's restrictions; **Open on Instagram** remains available. Automatic Instagram account discovery is disabled and has not been verified.

Idea saves, video bookmarks, hidden posts, and pasted links are stored in this device's browser storage. Export backups from **Add** and **Watch** before changing phones or clearing Safari data. Creator videos require an Internet connection.

To test locally, run `npm test`, `node --check source.js`, and `python fetch_feed.py`, then serve this folder with `python -m http.server 8000`. `worker.js` is the Cloudflare Worker source; `wrangler.jsonc` is its deployment configuration. Keep `sources.json` and the Worker channel list aligned when changing curation.
