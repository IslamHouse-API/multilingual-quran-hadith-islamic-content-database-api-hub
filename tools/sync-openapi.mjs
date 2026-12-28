// Refreshes the copies of the descriptions that QuranEnc and HadeethEnc publish on their own sites, then rebuilds the Postman collections.
//   node tools/sync-openapi.mjs
import { renameSync, unlinkSync, writeFileSync } from "node:fs";
import { operations, readTextLimited } from "./openapi.mjs";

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
  if (!spec?.openapi || !spec?.paths || typeof spec.paths !== "object" || Array.isArray(spec.paths) || Object.keys(spec.paths).length === 0) {
    throw new Error(`${url} is not an OpenAPI description`);
  }
  let server;
  try {
    server = new URL(spec.servers?.[0]?.url);
  } catch {
    throw new Error(`${url} has no valid servers[0].url`);
  }
  if (server.protocol !== "https:" || !expectedHosts[id].includes(server.hostname)) {
    throw new Error(`${url} points at an unexpected server: ${server.href}`);
  }
  for (const operation of operations(spec)) {
    if (operation.error) throw new Error(`${url}: ${operation.error}`);
    for (const parameter of operation.parameters) {
      if (parameter.in === "path" && parameter.value === undefined) {
        throw new Error(`${url}: no example for path parameter "${parameter.name}" in ${operation.method} ${operation.path}`);
      }
    }
  }
  staged.set(id, `${JSON.stringify(spec, null, 2)}\n`);
}

const files = [];
try {
  for (const [id, text] of staged) {
    const target = new URL(`../openapi/${id}.json`, import.meta.url);
    const temporary = new URL(`../openapi/.${id}.json.tmp`, import.meta.url);
    writeFileSync(temporary, text);
    files.push({ id, target, temporary, text });
  }
  for (const { id, target, temporary, text } of files) {
    renameSync(temporary, target);
    console.log(`${id}: ${Object.keys(JSON.parse(text).paths).length} paths`);
  }
} catch (error) {
  for (const { temporary } of files) {
    try {
      unlinkSync(temporary);
    } catch {
      // The temporary file was not written.
    }
  }
  throw error;
}
await import("./build-postman.mjs");
