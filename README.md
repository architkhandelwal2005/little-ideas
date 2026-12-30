# Little Ideas V6

iPhone web app: https://architkhandelwal2005.github.io/little-ideas/

Open the link in Safari, tap **Share**, then **Add to Home Screen**. If Safari offers **Open as Web App**, enable it before tapping **Add**.

**Watch** opens directly when the app starts. It shows one creator video at a time, loads the player immediately, and refreshes the feed automatically on launch and when returning after 15 minutes. Swipe up over the video or tap **Next**. **Play** and **Sound on** control the original YouTube player; **Player controls** restores direct interaction with it. Browser autoplay rules can require a tap to start or unmute playback. The public Cloudflare Worker at `https://little-ideas-refresh.architkhandelwal2005.workers.dev/refresh` reads seven official YouTube channel feeds: three book publishers, Talks at Google, Big Think, The Royal Institution, and TED. The feed favors book and author content, then interleaves expert talks. It does not download or rehost video. A published `feed.json` supplies a fallback when YouTube feeds are unavailable.

Use **Watch → Add a Reel or Short** to save a public Instagram Reel or post URL. The app loads Instagram's official embed, subject to the creator's and browser's restrictions; **Open on Instagram** remains available. Automatic Instagram account discovery is disabled and has not been verified.

Idea saves, video bookmarks, hidden posts, and pasted links are stored in this device's browser storage. Export backups from **Add** and **Watch** before changing phones or clearing Safari data. Creator videos require an Internet connection.

To test locally, run `npm test` and `node --check source.js`, then serve this folder with `python -m http.server 8000`. `worker.js` is the Cloudflare Worker source; `wrangler.jsonc` is its deployment configuration. Keep `sources.json` and the Worker channel list aligned when changing curation.
