// Calls every documented GET endpoint of the three APIs with its example values and reports the ones that fail.
//   node tools/check.mjs              all services
//   node tools/check.mjs quranenc     one service
//   node tools/check.mjs --json       machine-readable result
import { exampleUrl, operations, readSpec, services } from "./openapi.mjs";

const args = process.argv.slice(2);
const wanted = args.filter((arg) => services.includes(arg));
const results = [];

async function call(url) {
  const start = performance.now();
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(45_000) });
    const text = await response.text();
    const ms = Math.round(performance.now() - start);
    if (response.status !== 200) return { ms, problem: `HTTP ${response.status}` };
    const body = JSON.parse(text);
    return { ms, problem: !Array.isArray(body) && body.error ? body.error : null };
  } catch (error) {
    return { ms: Math.round(performance.now() - start), problem: error instanceof SyntaxError ? "the answer is not JSON" : String(error.cause?.code ?? error.message) };
  }
}

for (const service of wanted.length ? wanted : services) {
  const spec = readSpec(service);
  for (const operation of operations(spec).filter(({ method }) => method === "GET")) {
    const url = exampleUrl(spec, operation);
    let outcome = await call(url);
    // One retry: a single dropped connection is not a broken endpoint.
    if (outcome.problem) outcome = await call(url);
    results.push({ service, operation: operation.operationId, url, ...outcome });
    if (!args.includes("--json")) console.log(`${outcome.problem ? "FAIL" : "ok  "} ${String(outcome.ms).padStart(5)} ms  ${service}.${operation.operationId}${outcome.problem ? `  ${outcome.problem}  ${url}` : ""}`);
  }
}

const failed = results.filter(({ problem }) => problem);
if (args.includes("--json")) console.log(JSON.stringify({ at: new Date().toISOString(), total: results.length, failed }));
else console.log(`\n${results.length - failed.length} of ${results.length} endpoints work.`);
process.exitCode = failed.length ? 1 : 0;
