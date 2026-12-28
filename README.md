# Little Ideas V6

iPhone web app: https://architkhandelwal2005.github.io/little-ideas/

Open the link in Safari, tap **Share**, then **Add to Home Screen**. If Safari offers **Open as Web App**, enable it before tapping **Add**.

The **Watch → Fetch latest posts** button calls the public Cloudflare Worker at `https://little-ideas-refresh.architkhandelwal2005.workers.dev/refresh`. It retrieves public metadata from nine YouTube channel feeds when tapped. The Worker fetches no video files and needs no YouTube API key. The app also loads a published `feed.json` so posts remain visible if the refresh service is unavailable.

Use **Watch → Add a Reel or Short** to save a public Instagram Reel or post URL. The **Watch original Reel / post** button loads Instagram's official embed, subject to the creator's and browser's restrictions; **Open original** remains available. Automatic Instagram account discovery is disabled because authorized Meta credentials and Business Discovery eligibility have not been configured or verified.

Idea saves, video bookmarks, hidden posts, and pasted links are stored in this device's browser storage. Export backups from **Add** and **Watch** before changing phones or clearing Safari data. Creator videos require an Internet connection.

To test locally, run `npm test` and `node --check source.js`, then serve this folder with `python -m http.server 8000`. `worker.js` is the Cloudflare Worker source; `wrangler.jsonc` is its deployment configuration. Keep any optional Meta tokens as encrypted Worker secrets.
