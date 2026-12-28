// Calls every documented GET endpoint of the three APIs with its example values and reports the ones that fail.
//   node tools/check.mjs              all services
//   node tools/check.mjs quranenc     one service
//   node tools/check.mjs --json       machine-readable result
import { exampleUrl, operations, readSpec, services } from "./openapi.mjs";

const MAX_CHARS = 5_000_000;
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

async function call(url) {
  const start = performance.now();
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(45_000) });
    const text = await response.text();
    const ms = Math.round(performance.now() - start);
    if (text.length > MAX_CHARS) return { ms, problem: "the answer is too large", retryable: false };
    if (response.status === 204) return { ms, problem: null, retryable: false };
    if (!response.ok) return { ms, problem: `HTTP ${response.status}`, retryable: response.status >= 500 || response.status === 429 };
    if (!text) return { ms, problem: "the answer is empty", retryable: false };
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return { ms, problem: "the answer is not JSON", retryable: false };
    }
    const error = body && !Array.isArray(body) && body.error ? String(body.error) : null;
    return { ms, problem: error && !/no data/i.test(error) ? error : null, retryable: false };
  } catch (error) {
    return { ms: Math.round(performance.now() - start), problem: String(error.cause?.code ?? error.message), retryable: true };
  }
}

for (const service of wanted.length ? wanted : services) {
  const spec = readSpec(service);
  for (const operation of operations(spec).filter(({ method }) => method === "GET")) {
    const url = exampleUrl(spec, operation);
    let outcome = await call(url);
    // One retry: a single dropped connection or server error is not a broken endpoint.
    if (outcome.problem && outcome.retryable) outcome = await call(url);
    results.push({ service, operation: operation.operationId, url, ...outcome });
    if (!args.includes("--json")) console.log(`${outcome.problem ? "FAIL" : "ok  "} ${String(outcome.ms).padStart(5)} ms  ${service}.${operation.operationId}${outcome.problem ? `  ${outcome.problem}  ${url}` : ""}`);
  }
}

const failed = results.filter(({ problem }) => problem);
if (args.includes("--json")) console.log(JSON.stringify({ at: new Date().toISOString(), total: results.length, failed }));
else console.log(`\n${results.length - failed.length} of ${results.length} endpoints work.`);
process.exitCode = failed.length ? 1 : 0;
