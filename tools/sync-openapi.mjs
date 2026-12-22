// Refreshes the copies of the descriptions that QuranEnc and HadeethEnc publish on their own sites, then rebuilds the Postman collections.
//   node tools/sync-openapi.mjs
import { writeFileSync } from "node:fs";

const official = { quranenc: "https://quranenc.com/openapi.json", hadeethenc: "https://hadeethenc.com/openapi.json" };
for (const [id, url] of Object.entries(official)) {
  const response = await fetch(url, { signal: AbortSignal.timeout(45_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const spec = await response.json();
  if (!spec.openapi || !spec.paths) throw new Error(`${url} is not an OpenAPI description`);
  writeFileSync(new URL(`../openapi/${id}.json`, import.meta.url), `${JSON.stringify(spec, null, 2)}\n`);
  console.log(`${id}: ${Object.keys(spec.paths).length} paths`);
}
await import("./build-postman.mjs");
