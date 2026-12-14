import { writeFile } from "node:fs/promises";

const key = process.env.UMAMI_API_KEY;
if (!key) throw new Error("Set UMAMI_API_KEY in GitHub Actions secrets first.");

const websiteId = "2b5f8657-4826-45c9-9a0d-40c84a0e6112";
const endpoint = new URL(`https://api.umami.is/v1/websites/${websiteId}/metrics`);
const endAt = Date.now();
endpoint.search = new URLSearchParams({
  type: "country",
  hostname: "redmao4869.github.io",
  startAt: endAt - 30 * 86400000,
  endAt,
  limit: 300
});

const response = await fetch(endpoint, {
  headers: { Authorization: "Bearer " + key, Accept: "application/json" },
  redirect: "error",
  signal: AbortSignal.timeout(25000)
});
if (!response.ok) throw new Error("Umami request failed: HTTP " + response.status);
const rows = await response.json();
if (!Array.isArray(rows)) throw new Error("Unexpected Umami metrics response");

// Publish only country codes and counts. Do not forward raw responses or unknown locations.
const countries = {};
for (const { x, y } of rows) {
  if (x === null || x === "" || x === "unknown") continue;
  if (typeof x !== "string" || !/^[a-z]{2}$/i.test(x) || !Number.isSafeInteger(y) || y < 0) {
    throw new Error("Invalid country metric");
  }
  const code = x.toUpperCase();
  if (y && code !== "XX" && code !== "ZZ") countries[code] = y;
}

const snapshot = { updated: new Date(endAt).toISOString(), countries };
await writeFile("visitors.json", JSON.stringify(snapshot) + "\n");
