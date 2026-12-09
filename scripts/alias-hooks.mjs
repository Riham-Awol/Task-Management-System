import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src");
const stub = pathToFileURL(path.join(root, "tests/server-only-stub.js")).href;

function withExt(p) {
  for (const cand of [p, `${p}.js`, `${p}.mjs`, path.join(p, "index.js")]) {
    if (existsSync(cand) && statSync(cand).isFile()) return cand;
  }
  return null;
}

export async function resolve(specifier, context, next) {
  if (specifier === "server-only") return { url: stub, shortCircuit: true };
  if (specifier.startsWith("@/")) {
    const file = withExt(path.join(src, specifier.slice(2)));
    if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const parent = fileURLToPath(context.parentURL);
    if (parent.startsWith(src)) {
      const file = withExt(path.resolve(path.dirname(parent), specifier));
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
  }
  try {
    return await next(specifier, context);
  } catch (e) {
    // bare package subpaths without extensions, e.g. "next/headers"
    if (!specifier.startsWith(".") && !specifier.includes(":")) return next(`${specifier}.js`, context);
    throw e;
  }
}

export async function load(url, context, next) {
  if (url.startsWith("file:") && fileURLToPath(url).startsWith(src)) {
    return next(url, { ...context, format: "module" });
  }
  return next(url, context);
}
