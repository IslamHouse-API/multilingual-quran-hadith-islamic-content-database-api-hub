// Shared helpers for the tools in this folder. No dependencies: Node 18 or newer is enough.
import { readFileSync } from "node:fs";

export const services = ["quranenc", "hadeethenc", "islamhouse"];

export const readSpec = (id) => JSON.parse(readFileSync(new URL(`../openapi/${id}.json`, import.meta.url), "utf8"));

/** Follows a local `$ref` such as `#/components/parameters/Language`. */
export function resolve(spec, node) {
  if (!node?.$ref) return node;
  return node.$ref.slice(2).split("/").reduce((value, part) => value[part.replace(/~1/g, "/").replace(/~0/g, "~")], spec);
}

/** The server address with its variables filled in. */
export function baseUrl(spec) {
  const server = spec.servers[0];
  return Object.entries(server.variables ?? {}).reduce((url, [name, variable]) => url.replace(`{${name}}`, variable.default), server.url);
}

const exampleOf = (parameter) =>
  parameter.example ?? Object.values(parameter.examples ?? {})[0]?.value ?? parameter.schema?.example ?? parameter.schema?.examples?.[0] ?? parameter.schema?.default;

/** Every operation with its parameters resolved and an example value for each. */
export function operations(spec) {
  return Object.entries(spec.paths).flatMap(([path, methods]) =>
    ["get", "post"].filter((method) => methods[method]).map((method) => {
      const operation = methods[method];
      const parameters = [...(methods.parameters ?? []), ...(operation.parameters ?? [])].map((entry) => {
        const parameter = resolve(spec, entry);
        return { ...parameter, value: exampleOf(parameter) };
      });
      return { ...operation, path, method: method.toUpperCase(), parameters };
    }),
  );
}

/** The address of an operation, filled with its example values. */
export function exampleUrl(spec, operation) {
  const query = new URLSearchParams();
  let path = operation.path;
  for (const { name, in: place, required, value } of operation.parameters) {
    if (place === "path") path = path.replace(`{${name}}`, encodeURIComponent(value));
    if (place === "query" && required) query.set(name, value);
  }
  return `${baseUrl(spec)}${path}${query.size ? `?${query}` : ""}`;
}
