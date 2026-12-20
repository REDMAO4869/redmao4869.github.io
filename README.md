# Junfeng Xia Academic Homepage

This repository hosts the personal homepage at:

https://redmao4869.github.io

The site is a static GitHub Pages homepage. Serve the repository over HTTP for local previews.

## Visitor map

The map uses [GoatCounter](https://redmao4869.goatcounter.com/) only. The public site code in `scripts/goatcounter.mjs` is shared by the production tracker and the sync job. Local previews do not send GoatCounter hits. Umami remains independent; its history is not imported.

1. Verify the GoatCounter account email. In the username menu, open [API](https://www.goatcounter.com/help/api) and create a token with **Read statistics** only.
2. Add it to [GitHub Actions secrets](https://github.com/REDMAO4869/redmao4869.github.io/settings/secrets/actions/new) as `GOATCOUNTER_TOKEN`. Never put it in the HTML or commit it.
3. After the workflow is on the default branch, run **Actions > Update visitor map > Run workflow** once, or wait for the next scheduled run at 17 or 47 minutes past each hour (UTC).

The workflow publishes a rolling 30-day country/region visitor count and a UTC timestamp in `visitors.json` on the separate `visitor-stats` branch. No IPs or session records are published. Missing credentials skip the update; a failed fetch leaves the last published snapshot in place.

The globe loads near the viewport and checks for new snapshots every five minutes while visible. It displays the snapshot timestamp, not a live online count. If the raw file is unavailable it requests the same JSON via the public GitHub Contents API. The global motion toggle also pauses the globe and research animations.

`assets/visitor-atlas.json` contains equirectangular paths from Natural Earth (world-atlas 2.0.2, 110m plus 50m for smaller territories) and geographic coordinates recovered from the original `footprints.svg` pin positions. The pins identify regions, not visitors' exact locations.

The globe renders its grid independently of the atlas download. If the local atlas fails, the page tries the same file from GitHub, then retries the local file after three seconds. If both sources remain unavailable, the globe keeps rotating and retries the atlas on refresh or reconnect without discarding the visitor totals.
