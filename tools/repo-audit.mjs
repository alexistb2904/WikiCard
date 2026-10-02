import { readdir, readFile } from "node:fs/promises";
import { extname, join, posix, relative, resolve, sep } from "node:path";

const root = process.cwd();
const sourceRoots = ["apps/web/src", "apps/api/src", "apps/api/prisma", "packages/shared/src"];
const extraSourceFiles = ["apps/api/prisma7.config.ts", "apps/web/vite.config.ts"];
const cssRoots = ["apps/web/src/styles", "apps/web/src/features/battle-arena"];
const packageFiles = ["apps/web/package.json", "apps/api/package.json", "packages/shared/package.json"];
const allowedUnreferenced = new Set([
  "apps/web/src/main.tsx",
  "apps/api/src/server.ts",
  "apps/api/src/jobs/worker.ts",
  "apps/api/src/scripts/import-wikipedia-dump.ts",
  "apps/api/src/scripts/regrade-all-cards.ts",
  "apps/api/prisma/deploy.ts",
  "apps/api/prisma/seed.ts",
  "apps/api/prisma7.config.ts",
  "apps/web/vite.config.ts",
  "packages/shared/src/index.ts",
]);
const dependencyAllowlist = new Set(["@prisma/client"]);

async function walk(dir) {
  const absolute = resolve(root, dir);
  const entries = await readdir(absolute, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(absolute, entry.name);
    if (entry.isDirectory()) files.push(...await walk(relative(root, path)));
    else files.push(relative(root, path).split(sep).join("/"));
  }
  return files;
}

function importSpecs(source) {
  const specs = [];
  for (const match of source.matchAll(/import\s+["']([^"']+)["']/g)) specs.push(match[1]);
  for (const match of source.matchAll(/(?:import|export)\s+[\s\S]*?\sfrom\s+["']([^"']+)["']/g)) specs.push(match[1]);
  for (const match of source.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) specs.push(match[1]);
  return specs;
}

function resolveRelative(from, spec, known) {
  if (!spec.startsWith(".")) return null;
  const base = posix.normalize(posix.join(posix.dirname(from), spec));
  const sourceBase = base.replace(/\.jsx?$/, "");
  const candidates = [base, sourceBase + ".ts", sourceBase + ".tsx", base + ".ts", base + ".tsx", base + ".js", base + ".jsx", base + ".css", posix.join(base, "index.ts"), posix.join(base, "index.tsx")];
  return candidates.find((candidate) => known.has(candidate)) ?? null;
}

function packageName(spec) {
  if (spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("node:")) return null;
  if (spec.startsWith("@")) return spec.split("/").slice(0, 2).join("/");
  return spec.split("/")[0];
}

function findBlockEnd(source, open) {
  let depth = 1;
  let quote = null;
  let escaped = false;
  for (let index = open + 1; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === "\\") {
        escaped = true;
        continue;
      }
      if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      continue;
    }
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    if (depth === 0) return index;
  }
  return -1;
}

function cssRules(source, context = [], offset = 0) {
  const rules = [];
  let cursor = 0;
  while (cursor < source.length) {
    const open = source.indexOf("{", cursor);
    if (open < 0) break;
    const close = findBlockEnd(source, open);
    if (close < 0) break;
    const header = source.slice(cursor, open).trim();
    const body = source.slice(open + 1, close);
    const start = offset + cursor;
    if (/^@(media|supports|container|layer)\b/.test(header)) {
      rules.push(...cssRules(body, [...context, header.replace(/\s+/g, " ")], offset + open + 1));
    } else if (!/^@(keyframes|-webkit-keyframes|font-face|property)\b/.test(header) && header) {
      rules.push({ context: context.join(" > "), header: header.replace(/\s+/g, " "), body: body.replace(/\s+/g, " ").trim(), start });
    }
    cursor = close + 1;
  }
  return rules;
}

const sourceFiles = [...(await Promise.all(sourceRoots.map(walk))).flat(), ...extraSourceFiles].filter((path, index, all) => all.indexOf(path) === index && [".ts", ".tsx", ".js", ".jsx"].includes(extname(path)) && !path.includes("/test/") && !path.endsWith(".test.ts") && !path.endsWith(".test.tsx"));
const cssFiles = (await Promise.all(cssRoots.map(walk))).flat().filter((path) => path.endsWith(".css"));
const known = new Set([...sourceFiles, ...cssFiles]);
const contents = new Map();
for (const path of [...sourceFiles, ...cssFiles]) contents.set(path, await readFile(resolve(root, path), "utf8"));

const inbound = new Map(sourceFiles.map((path) => [path, 0]));
const importedPackages = new Set();
for (const path of sourceFiles) {
  for (const spec of importSpecs(contents.get(path))) {
    const target = resolveRelative(path, spec, known);
    if (target && inbound.has(target)) inbound.set(target, inbound.get(target) + 1);
    const dependency = packageName(spec);
    if (dependency) importedPackages.add(dependency);
  }
}

const deadFiles = [...inbound].filter(([path, count]) => count === 0 && !allowedUnreferenced.has(path)).map(([path]) => path).sort();

const unusedDependencies = [];
for (const path of packageFiles) {
  const pkg = JSON.parse(await readFile(resolve(root, path), "utf8"));
  for (const dependency of Object.keys(pkg.dependencies ?? {})) {
    if (!importedPackages.has(dependency) && !dependencyAllowlist.has(dependency)) unusedDependencies.push(path + ": " + dependency);
  }
}

const allCss = cssFiles.map((path) => contents.get(path)).join("\n");
const variableDefinitions = new Map();
const variableUses = new Set([...allCss.matchAll(/var\(--([A-Za-z0-9_-]+)/g)].map((match) => match[1]));
for (const path of cssFiles) {
  for (const match of contents.get(path).matchAll(/--([A-Za-z0-9_-]+)\s*:/g)) {
    if (!variableDefinitions.has(match[1])) variableDefinitions.set(match[1], []);
    variableDefinitions.get(match[1]).push(path);
  }
}
const unusedVariables = [...variableDefinitions].filter(([name]) => !variableUses.has(name)).map(([name, files]) => name + " (" + [...new Set(files)].join(", ") + ")").sort();

const cssComments = [];
const duplicateRules = [];
const seenCssRules = new Map();
for (const path of cssFiles) {
  const source = contents.get(path);
  const comments = [...source.matchAll(/\/\*[\s\S]*?\*\//g)];
  if (comments.length) cssComments.push(path + ": " + comments.length);
  for (const rule of cssRules(source)) {
    const key = rule.context + "||" + rule.header + "||" + rule.body;
    const previous = seenCssRules.get(key);
    if (previous) duplicateRules.push(path + ": " + rule.header + (rule.context ? " @ " + rule.context : "") + " (already in " + previous.path + ")");
    else seenCssRules.set(key, { path, start: rule.start });
  }
}

const failures = [
  ...deadFiles.map((item) => "dead source file: " + item),
  ...unusedDependencies.map((item) => "unused dependency: " + item),
  ...unusedVariables.map((item) => "unused CSS variable: --" + item),
  ...cssComments.map((item) => "CSS comments: " + item),
  ...duplicateRules.map((item) => "duplicate CSS rule: " + item),
];

if (failures.length) {
  console.error("Repository audit found " + failures.length + " cleanup issue(s):");
  for (const failure of failures) console.error("- " + failure);
  process.exitCode = 1;
} else {
  console.log("Repository audit passed.");
}
