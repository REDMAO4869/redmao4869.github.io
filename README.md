# Junfeng Xia Academic Homepage

This repository hosts the personal homepage at:

https://redmao4869.github.io

The site is a static GitHub Pages homepage. Serve the repository over HTTP for local previews.

## Visitor map

1. Create an [Umami Cloud API key](https://docs.umami.is/docs/cloud/api-key) with access to the website tracked in `index.html`.
2. Add it to [GitHub Actions secrets](https://github.com/REDMAO4869/redmao4869.github.io/settings/secrets/actions) as `UMAMI_API_KEY`. Do not put it in the HTML or commit it.
3. After the workflow is on the default branch, run **Actions > Update visitor map > Run workflow** once, or wait for the daily run at 02:17 UTC.

The workflow publishes a rolling 30-day country/region visitor count and a UTC timestamp in `visitors.json` on the separate `visitor-stats` branch. No IPs or session records are published. Missing credentials skip the update; a failed fetch leaves the last published snapshot in place.
