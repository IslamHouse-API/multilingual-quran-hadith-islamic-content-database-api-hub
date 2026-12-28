// Refreshes the copies of the descriptions that QuranEnc and HadeethEnc publish on their own sites, then rebuilds the Postman collections.
//   node tools/sync-openapi.mjs
import { renameSync, unlinkSync, writeFileSync } from "node:fs";
import { readTextLimited } from "./openapi.mjs";

const official = { quranenc: "https://quranenc.com/openapi.json", hadeethenc: "https://hadeethenc.com/openapi.json" };
const expectedHosts = { quranenc: ["quranenc.com", "www.quranenc.com"], hadeethenc: ["hadeethenc.com", "www.hadeethenc.com"] };
const MAX_CHARS = 5_000_000;
const staged = new Map();

for (const [id, url] of Object.entries(official)) {
  const response = await fetch(url, { signal: AbortSignal.timeout(45_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const finalUrl = new URL(response.url);
  if (finalUrl.protocol !== "https:" || !expectedHosts[id].includes(finalUrl.hostname)) {
    throw new Error(`${url} redirected to an unexpected address: ${finalUrl.href}`);
  }
  const text = await readTextLimited(response, MAX_CHARS);
  let spec;
  try {
    spec = JSON.parse(text);
  } catch {
    throw new Error(`${url} did not answer with JSON`);
  }
  if (!spec?.openapi || !spec?.paths || typeof spec.paths !== "object") throw new Error(`${url} is not an OpenAPI description`);
  let server;
  try {
    server = new URL(spec.servers?.[0]?.url);
  } catch {
    throw new Error(`${url} has no valid servers[0].url`);
  }
  if (server.protocol !== "https:" || !expectedHosts[id].includes(server.hostname)) {
    throw new Error(`${url} points at an unexpected server: ${server.href}`);
  }
  staged.set(id, `${JSON.stringify(spec, null, 2)}\n`);
}

for (const [id, text] of staged) {
  const target = new URL(`../openapi/${id}.json`, import.meta.url);
  const temporary = new URL(`../openapi/.${id}.json.tmp`, import.meta.url);
  try {
    writeFileSync(temporary, text);
    renameSync(temporary, target);
  } catch (error) {
    try {
      unlinkSync(temporary);
    } catch {
      // The temporary file was not written.
    }
    throw error;
  }
  console.log(`${id}: ${Object.keys(JSON.parse(text).paths).length} paths`);
}
await import("./build-postman.mjs");
