// Shared helpers for the tools in this folder. No dependencies: Node 18 or newer is enough.
import { readFileSync } from "node:fs";

export const services = ["quranenc", "hadeethenc", "islamhouse"];
const METHODS = ["get", "post", "put", "patch", "delete", "options", "head"];
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

export const readSpec = (id) => {
  const spec = JSON.parse(readFileSync(new URL(`../openapi/${id}.json`, import.meta.url), "utf8"));
  if (!isObject(spec) || !spec.openapi || !isObject(spec.paths)) {
    throw new Error(`${id}: not an OpenAPI description`);
  }
  return spec;
};

/** Follows local `$ref` values such as `#/components/parameters/Language`, including chains. */
export function resolve(spec, node) {
  let value = node;
  const seen = new Set();
  while (isObject(value) && typeof value.$ref === "string") {
    const ref = value.$ref;
    if (!ref.startsWith("#/")) throw new Error(`Only local $ref values are supported: ${ref}`);
    if (seen.has(ref)) throw new Error(`Circular $ref: ${ref}`);
    seen.add(ref);
    let target = spec;
    for (const raw of ref.slice(2).split("/")) {
      let part;
      try {
        part = decodeURIComponent(raw);
      } catch {
        throw new Error(`Invalid $ref: ${ref}`);
      }
      const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
      if (!isObject(target) || !Object.hasOwn(target, key)) throw new Error(`Cannot resolve $ref: ${ref}`);
      target = target[key];
    }
    value = target;
  }
  return value;
}

/** The server address with its variables filled in. */
export function baseUrl(spec) {
  const server = Array.isArray(spec.servers) ? spec.servers[0] : undefined;
  if (!isObject(server) || typeof server.url !== "string") throw new Error("The description has no servers[0].url");
  const variables = isObject(server.variables) ? server.variables : {};
  return Object.entries(variables).reduce((url, [name, variable]) => {
    if (!isObject(variable) || variable.default === undefined) throw new Error(`The server variable "${name}" has no default value`);
    return url.split(`{${name}}`).join(String(variable.default));
  }, server.url);
}

/** Reads a response while it arrives, with a hard cap on its size. */
export async function readTextLimited(response, limit = 5_000_000) {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) throw new Error("The answer is too large");
  if (!response.body?.getReader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > limit) throw new Error("The answer is too large");
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw new Error("The answer is too large");
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

const exampleOf = (spec, parameter) => {
  const schema = isObject(parameter.schema) ? resolve(spec, parameter.schema) : parameter.schema;
  return parameter.example ?? Object.values(parameter.examples ?? {})[0]?.value ?? schema?.example ?? schema?.examples?.[0] ?? schema?.default;
};

/** Every operation with its parameters resolved and an example value for each. */
export function operations(spec) {
  if (!isObject(spec.paths)) throw new Error("The description has no paths");
  return Object.entries(spec.paths).flatMap(([path, methods]) => {
    const item = isObject(methods) ? resolve(spec, methods) : methods;
    if (!isObject(item)) return [];
    const shared = Array.isArray(item.parameters) ? item.parameters : [];
    return METHODS.filter((method) => isObject(item[method])).map((method) => {
      const operation = item[method];
      const own = Array.isArray(operation.parameters) ? operation.parameters : [];
      try {
        const merged = new Map();
        for (const entry of [...shared, ...own]) {
          const parameter = resolve(spec, entry);
          if (!isObject(parameter)) throw new Error(`Bad parameter in ${method.toUpperCase()} ${path}`);
          merged.set(`${parameter.in}:${parameter.name}`, { ...parameter, value: exampleOf(spec, parameter) });
        }
        return { ...operation, path, method: method.toUpperCase(), parameters: [...merged.values()] };
      } catch (error) {
        return { ...operation, path, method: method.toUpperCase(), parameters: [], error: error.message };
      }
    });
  });
}

/** The address of an operation, filled with its example values. */
 export function exampleUrl(spec, operation) {
   const query = new URLSearchParams();
   if (operation.error) throw new Error(operation.error);
   let path = operation.path;
  for (const { name, in: place, required, value } of operation.parameters) {
    if (place === "path") {
      if (value === undefined) throw new Error(`No example for path parameter "${name}" in ${operation.method} ${operation.path}`);
      path = path.split(`{${name}}`).join(encodeURIComponent(String(value)));
    }
    if (place === "query" && required) {
      if (value === undefined) throw new Error(`No example for query parameter "${name}" in ${operation.method} ${operation.path}`);
      query.set(name, String(value));
    }
  }
  const queryString = query.toString();
  return `${baseUrl(spec)}${path}${queryString ? `?${queryString}` : ""}`;
}
