import { writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { site } from "./goatcounter.mjs";

const token = process.env.GOATCOUNTER_TOKEN;
if (!token) throw new Error("Set the GOATCOUNTER_TOKEN Actions secret first.");
if (!/^[a-z0-9][a-z0-9-]*$/.test(site)) throw new Error("Invalid GoatCounter site code.");

const endpoint = new URL(`https://${site}.goatcounter.com/api/v0/stats/locations`);
// GoatCounter groups locations by calendar day and includes both dates.
const end = new Date();
end.setUTCSeconds(0, 0);
const start = new Date(end);
start.setUTCDate(start.getUTCDate() - 29);
endpoint.search = new URLSearchParams({ start: start.toISOString(), end: end.toISOString(), limit: 100 });

// This endpoint has returned 404 and then succeeded on an identical rerun.
// Retry only the failed page, keeping its date range and offset unchanged.
async function fetchLocations(url) {
  const delays = [5000, 15000];
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(25000)
    });
    if (response.ok) return response.json();

    const { status } = response;
    const retryable = status === 404 || status === 408 || status >= 500;
    if (!retryable || attempt === delays.length) {
      throw new Error("GoatCounter request failed: HTTP " + status);
    }
    await response.body?.cancel();
    console.warn(`GoatCounter HTTP ${status}; retrying in ${delays[attempt] / 1000}s.`);
    await delay(delays[attempt]);
  }
}

const countries = {};
let offset = 0;
while (true) {
  endpoint.searchParams.set("offset", offset);
  const { stats, more } = await fetchLocations(endpoint);
  if (stats === null && more === false && offset === 0) break;
  if (!Array.isArray(stats) || typeof more !== "boolean" || (more && !stats.length)) {
    throw new Error("Unexpected GoatCounter location response");
  }

  for (const { id, count } of stats) {
    if (!id || /^(unknown|xx|zz)$/i.test(id)) continue;
    if (!/^[a-z]{2}$/i.test(id) || !Number.isSafeInteger(count) || count < 0) {
      throw new Error("Invalid location metric");
    }
    if (count) countries[id.toUpperCase()] = count;
  }
  if (!more) break;
  offset += stats.length;
  if (offset >= 300) throw new Error("Too many location results");
}

// Publish only the aggregate counts once all pages have succeeded.
const snapshot = { updated: end.toISOString(), countries };
await writeFile("visitors.json", JSON.stringify(snapshot) + "\n");
