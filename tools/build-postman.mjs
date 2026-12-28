// Builds the Postman collections in /postman from the descriptions in /openapi, so the two never disagree.
//   node tools/build-postman.mjs
import { mkdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { baseUrl, operations, readSpec, resolve, services } from "./openapi.mjs";

const out = new URL("../postman/", import.meta.url);
mkdirSync(out, { recursive: true });

/**
 * The body of a POST request with its required fields. String values are left as descriptions in angle brackets, because
 * these requests reach real reviewers: nobody should be able to send them an example by pressing one button.
 */
const placeholder = (spec, name, schema) => {
  const resolved = resolve(spec, schema);
  if (resolved?.type === "integer" || resolved?.type === "number") return 0;
  if (resolved?.type === "boolean") return false;
  return `<${resolved?.description ?? name}>`;
};
const sampleBody = (spec, operation) => {
  const schema = resolve(spec, resolve(spec, operation.requestBody)?.content?.["application/json"]?.schema);
  return Object.fromEntries((schema?.required ?? []).map((name) => [name, placeholder(spec, name, schema.properties?.[name])]));
};

for (const id of services) {
  const spec = readSpec(id);
  const request = (operation) => {
    if (operation.error) throw new Error(`${id}: ${operation.error}`);
    const query = operation.parameters.filter((parameter) => parameter.in === "query");
    const path = operation.path.replace(/\{([^}]+)\}/g, ":$1");
    const search = query
      .filter(({ required, value }) => required && value !== undefined)
      .map(({ name, value }) => `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`)
      .join("&");
    return {
      name: operation.summary ?? operation.operationId ?? `${operation.method} ${operation.path}`,
      request: {
        method: operation.method,
        header: [{ key: "Accept", value: "application/json" }, ...(operation.method === "POST" ? [{ key: "Content-Type", value: "application/json" }] : [])],
        ...(operation.method === "POST" ? { body: { mode: "raw", raw: JSON.stringify(sampleBody(spec, operation), null, 2), options: { raw: { language: "json" } } } } : {}),
        url: {
          raw: `{{baseUrl}}${path}${search ? `?${search}` : ""}`,
          host: ["{{baseUrl}}"],
          path: path.split("/").filter(Boolean),
          ...(query.length ? { query: query.map(({ name, value, required, description }) => ({ key: name, value: String(value ?? ""), description, ...(required ? {} : { disabled: true }) })) } : {}),
          variable: operation.parameters.filter((parameter) => parameter.in === "path").map(({ name, value, description }) => ({ key: name, value: String(value ?? ""), description })),
        },
        description: operation.description,
      },
    };
  };
  const all = operations(spec);
  const tags = [...new Set(all.map((operation) => operation.tags?.[0] ?? "API"))];
  const collection = {
    info: { name: spec.info.title, description: spec.info.description, schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
    variable: [{ key: "baseUrl", value: baseUrl(spec) }],
    item: tags.length > 1 ? tags.map((tag) => ({ name: tag, item: all.filter((operation) => (operation.tags?.[0] ?? "API") === tag).map(request) })) : all.map(request),
  };
  const target = new URL(`${id}.postman_collection.json`, out);
  const temporary = new URL(`.${id}.postman.tmp`, out);
  try {
    writeFileSync(temporary, `${JSON.stringify(collection, null, 2)}\n`);
    renameSync(temporary, target);
  } catch (error) {
    try {
      unlinkSync(temporary);
    } catch {
      // The temporary file was not written.
    }
    throw error;
  }
  console.log(`${id}: ${all.length} requests`);
}
