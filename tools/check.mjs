// Calls every documented GET endpoint of the three APIs with its example values and reports the ones that fail.
//   node tools/check.mjs              all services
//   node tools/check.mjs quranenc     one service
//   node tools/check.mjs --json       machine-readable result
import { exampleUrl, operations, readSpec, readTextLimited, services } from "./openapi.mjs";

const MAX_CHARS = 5_000_000;
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
const clean = (value) => String(value ?? "").replace(CONTROL, "");
const isNoData = (value) => value.trim().toLowerCase() === "error: there is no data";
const cancelBody = async (response) => {
  try {
    await response.body?.cancel();
  } catch {
    // The body was already closed or is not a stream.
  }
};
const args = process.argv.slice(2);
const flags = args.filter((arg) => arg.startsWith("--"));
const unknownFlags = flags.filter((flag) => flag !== "--json");
if (unknownFlags.length) {
  console.error(`Unknown option: ${unknownFlags.join(", ")}`);
  process.exit(2);
}
const wanted = args.filter((arg) => !arg.startsWith("--"));
const unknownServices = wanted.filter((arg) => !services.includes(arg));
if (unknownServices.length) {
  console.error(`Unknown service: ${unknownServices.join(", ")}. Use: ${services.join(", ")}`);
  process.exit(2);
}
const results = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(url) {
  const start = performance.now();
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(45_000) });
    const retryAfter = Number(response.headers.get("retry-after"));
    const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 5_000) : 0;
    const ms = Math.round(performance.now() - start);
    if (response.status === 204) {
      await cancelBody(response);
      return { ms, problem: null, retryable: false, wait: 0 };
    }
    if (!response.ok) {
      await cancelBody(response);
      return { ms, problem: `HTTP ${response.status}`, retryable: response.status >= 500 || response.status === 429, wait };
    }
    const text = await readTextLimited(response, MAX_CHARS);
    if (!text) return { ms, problem: "the answer is empty", retryable: false, wait: 0 };
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return { ms, problem: "the answer is not JSON", retryable: false, wait: 0 };
    }
    const error = body && !Array.isArray(body) && body.error ? clean(String(body.error)) : null;
    return { ms, problem: error && !isNoData(error) ? error : null, retryable: false, wait: 0 };
  } catch (error) {
    const message = clean(String(error.cause?.code ?? error.message));
    return { ms: Math.round(performance.now() - start), problem: message, retryable: !/too large/i.test(message), wait: 0 };
  }
}

for (const service of wanted.length ? wanted : services) {
  let spec;
  try {
    spec = readSpec(service);
  } catch (error) {
    results.push({ service, operation: null, url: null, ms: 0, problem: `Could not read the description: ${clean(error.message)}`, retryable: false, wait: 0 });
    continue;
  }
  let list;
  try {
    list = operations(spec).filter(({ method }) => method === "GET");
  } catch (error) {
    results.push({ service, operation: null, url: null, ms: 0, problem: `Could not read operations: ${clean(error.message)}`, retryable: false, wait: 0 });
    continue;
  }
  for (const operation of list) {
    const name = operation.operationId ?? `${operation.method} ${operation.path}`;
    let url;
    try {
      url = exampleUrl(spec, operation);
    } catch (error) {
      results.push({ service, operation: name, url: null, ms: 0, problem: `Could not build the example URL: ${clean(error.message)}`, retryable: false, wait: 0 });
      if (!args.includes("--json")) console.log(`FAIL ${String(0).padStart(5)} ms  ${service}.${name}  ${error.message}`);
      continue;
    }
    let outcome = await call(url);
    // One retry: a single dropped connection or server error is not a broken endpoint.
    if (outcome.problem && outcome.retryable) {
      if (outcome.wait) await sleep(outcome.wait);
      outcome = await call(url);
    }
    results.push({ service, operation: name, url, ...outcome });
    if (!args.includes("--json")) console.log(`${outcome.problem ? "FAIL" : "ok  "} ${String(outcome.ms).padStart(5)} ms  ${service}.${name}${outcome.problem ? `  ${outcome.problem}  ${url}` : ""}`);
  }
}

const failed = results.filter(({ problem }) => problem);
if (args.includes("--json")) console.log(JSON.stringify({ at: new Date().toISOString(), total: results.length, failed }));
else console.log(`\n${results.length - failed.length} of ${results.length} endpoints work.`);
process.exitCode = failed.length ? 1 : 0;
