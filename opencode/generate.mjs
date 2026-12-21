#!/usr/bin/env node
// Builds harness/pstack-opencode/ from upstream pstack/ plus the sources in opencode/.
// Usage: node opencode/generate.mjs [--check]
// Exit codes: 0 ok, 1 hard failure (do not ship), 2 generated tree is out of date (--check only).

import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PSTACK = join(ROOT, "pstack");
const SKILLS = join(PSTACK, "skills");
const SRC = join(ROOT, "opencode");
const OUT = join(ROOT, "harness", "pstack-opencode");
const UPSTREAM_GENERATOR = join(ROOT, "scripts", "generate-pstack-harness-trees.mjs");
const UPSTREAM_ADAPTER = join(PSTACK, "docs", "harness", "claude-code.md");
const ADAPTER = "docs/harness/opencode.md";
const GUIDE = "docs/guide";
const COMMAND = "node opencode/generate.mjs";
const GITHUB = "https://github.com/cursor/plugins";
const LINK = /\]\(([^)\s]+)\)/g;
const ROUTE_KEY = "Run another pstack skill";
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Terms the OpenCode adapter must cover on top of upstream's list.
const EXTRA_TERMS = [{ key: "The `model:` line in `poteto-agent`'s file", re: /^model: /m, scope: "agents" }];

const problems = [];
const fail = (message) => problems.push(message);

// Upstream keeps its Cursor-term list in its own generator. Parse it so a term upstream adds there reaches this check too.
function upstreamTerms() {
  const text = readFileSync(UPSTREAM_GENERATOR, "utf8");
  const block = text.match(/const TERMS = \[([\s\S]*?)\n\];/)?.[1];
  if (!block) {
    fail(`could not find the TERMS list in ${relative(ROOT, UPSTREAM_GENERATOR)}. Upstream changed its generator, so update upstreamTerms().`);
    return [];
  }
  const entry = /\{\s*key:\s*("(?:[^"\\]|\\.)*"),\s*re:\s*\/((?:[^/\\\n]|\\.)+)\/([a-z]*)\s*\}/g;
  const terms = [...block.matchAll(entry)].map(([, key, source, flags]) => ({ key: JSON.parse(key), re: new RegExp(source, flags) }));
  const declared = (block.match(/\{\s*key:/g) ?? []).length;
  if (terms.length === 0 || terms.length !== declared) {
    fail(`parsed ${terms.length} of ${declared} upstream TERMS entries. Upstream changed their shape, so update upstreamTerms().`);
  }
  return terms;
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === ".DS_Store" || name === "node_modules") return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

function file(path) {
  return { bytes: readFileSync(path), executable: (statSync(path).mode & 0o111) !== 0 };
}

const TERMS = upstreamTerms();
const skills = readdirSync(SKILLS).filter((name) => existsSync(join(SKILLS, name, "SKILL.md")));

function classify(skill) {
  const dir = join(SKILLS, skill);
  const others = skills.filter((name) => name !== skill).join("|");
  const route = new RegExp(`the \\*\\*(?<bold>${others})\\*\\* skill|\`/(?<command>${others})\``, "g");
  const linksToSkill = (line, name) => line.includes(`(../${name}/`);
  const namesBareSkill = (line) =>
    [...line.matchAll(route)].some(({ groups }) => !linksToSkill(line, groups.bold ?? groups.command));
  const usesCursorNames = new Set();
  for (const path of walk(dir).filter((path) => path.endsWith(".md"))) {
    const text = readFileSync(path, "utf8");
    for (const term of TERMS) if (term.re.test(text)) usesCursorNames.add(term.key);
    if (text.split("\n").some(namesBareSkill)) usesCursorNames.add(ROUTE_KEY);
  }
  const text = readFileSync(join(dir, "SKILL.md"), "utf8");
  const wrap = usesCursorNames.size > 0 && /^# /m.test(text);
  return { usesCursorNames, wrap };
}

const classes = new Map(skills.map((skill) => [skill, classify(skill)]));
const users = new Map();
for (const [skill, { usesCursorNames, wrap }] of classes) {
  if (usesCursorNames.size > 0 && !wrap) fail(`skills/${skill}/SKILL.md uses Cursor names but has no H1`);
  for (const key of usesCursorNames) users.set(key, [...(users.get(key) ?? []), skill]);
  // OpenCode takes the skill ID from the folder name. Keep it aligned with the frontmatter name, as upstream does.
  const frontmatter = readFileSync(join(SKILLS, skill, "SKILL.md"), "utf8").match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
  const name = frontmatter.match(/^name:(.*)$/m)?.[1].trim().replace(/^(["'])(.*)\1$/, "$2");
  if (name !== skill) fail(`skills/${skill}/SKILL.md has name ${JSON.stringify(name ?? "")}, not its folder name ${skill}`);
  if (!SKILL_NAME.test(skill) || skill.length > 64) fail(`skills/${skill} is not lowercase words joined by hyphens, at most 64 characters`);
}
for (const term of EXTRA_TERMS) {
  const dir = join(PSTACK, term.scope);
  const hits = walk(dir).filter((path) => path.endsWith(".md") && term.re.test(readFileSync(path, "utf8")));
  if (hits.length > 0) users.set(term.key, hits.map((path) => relative(PSTACK, path)));
}

const adapter = readFileSync(join(SRC, "adapter.md"), "utf8");
for (const [key, using] of users) {
  if (!adapter.includes(key)) fail(`OpenCode adapter (opencode/adapter.md) has no row for ${key}, used by ${using.join(", ")}`);
}

// Upstream's Claude Code adapter is the best signal that Cursor semantics changed. Record what the OpenCode adapter was last reviewed against.
const sha = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const lockPath = join(SRC, "upstream.lock.json");
const lock = {
  claudeCodeAdapterSha256: sha(UPSTREAM_ADAPTER),
  terms: [...TERMS.map(({ key }) => key), ROUTE_KEY].sort(),
};
const reviewed = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, "utf8")) : undefined;
const needsReview = JSON.stringify(reviewed) !== JSON.stringify(lock);

for (const problem of problems) console.log(`FAIL ${problem}`);
if (problems.length > 0) process.exit(1);

function resolve(from, href) {
  const target = href.replace(/[#?].*/, "");
  if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) return undefined;
  const path = posix.join(posix.dirname(from), target).replace(/\/$/, "");
  if (path.startsWith("..")) return undefined;
  return existsSync(join(PSTACK, path)) ? path : undefined;
}

function has(files, path) {
  return files.has(path) || [...files.keys()].some((key) => key.startsWith(`${path}/`));
}

const version = JSON.parse(readFileSync(join(PSTACK, "plugin.json"), "utf8")).version;

function render() {
  const copies = [...walk(SKILLS), ...walk(join(PSTACK, "agents")), ...walk(join(PSTACK, GUIDE)), join(PSTACK, "README.md")];
  const files = new Map(copies.map((path) => [relative(PSTACK, path), file(path)]));
  files.set(ADAPTER, file(join(SRC, "adapter.md")));
  const line =
    `In OpenCode, read [the OpenCode adapter](../../${ADAPTER}) once per session before you follow this skill. ` +
    "It maps the Cursor names in pstack skills to OpenCode.";
  for (const [skill, { wrap }] of classes) {
    const path = `skills/${skill}/SKILL.md`;
    const text = files.get(path).bytes.toString("utf8");
    if (wrap) files.get(path).bytes = Buffer.from(text.replace(/^(# .*)\n+/m, `$1\n\n${line}\n\n`));
  }
  files.set("LICENSE", file(join(PSTACK, "LICENSE")));
  for (const [path, entry] of files) {
    if (!path.endsWith(".md") || path === ADAPTER) continue;
    const text = entry.bytes.toString("utf8").replace(LINK, (link, href) => {
      const target = resolve(path, href);
      if (!target || has(files, target)) return link;
      const kind = statSync(join(PSTACK, target)).isDirectory() ? "tree" : "blob";
      return `](${GITHUB}/${kind}/main/pstack/${target}${href.slice(href.search(/[#?]|$/))})`;
    });
    entry.bytes = Buffer.from(text);
  }
  const pkg = JSON.parse(readFileSync(join(SRC, "plugin", "package.json"), "utf8"));
  pkg.version = version;
  files.set("package.json", { bytes: Buffer.from(`${JSON.stringify(pkg, null, 2)}\n`), executable: false });
  files.set("server.js", file(join(SRC, "plugin", "server.js")));
  const readme = readFileSync(join(SRC, "plugin", "TREE.md"), "utf8").replaceAll("{{version}}", version);
  files.set("PSTACK-OPENCODE.md", { bytes: Buffer.from(readme), executable: false });
  return files;
}

const files = render();
const dangling = [];
for (const [path, entry] of files) {
  if (!path.endsWith(".md")) continue;
  for (const [, href] of entry.bytes.toString("utf8").matchAll(LINK)) {
    const target = resolve(path, href);
    if (target && !has(files, target)) dangling.push(`harness/pstack-opencode/${path} links to ${href}, which is not in the tree`);
  }
}
for (const link of dangling) console.log(`FAIL ${link}`);
if (dangling.length > 0) process.exit(1);

if (needsReview) {
  console.log(
    "REVIEW upstream changed the Claude Code adapter or the Cursor term list since opencode/upstream.lock.json was written. " +
      "Compare pstack/docs/harness/claude-code.md with opencode/adapter.md, then run with --accept-upstream.",
  );
}

if (process.argv.includes("--accept-upstream")) {
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  console.log("wrote opencode/upstream.lock.json");
}

if (process.argv.includes("--check")) {
  const onDisk = new Map(existsSync(OUT) ? walk(OUT).map((path) => [relative(OUT, path), file(path)]) : []);
  const drifted = [...new Set([...files.keys(), ...onDisk.keys()])].sort().filter((path) => {
    const [want, have] = [files.get(path), onDisk.get(path)];
    return !want || !have || !want.bytes.equals(have.bytes) || want.executable !== have.executable;
  });
  for (const path of drifted.slice(0, 20)) console.log(`harness/pstack-opencode/${path}`);
  if (drifted.length > 0) {
    console.log(`harness/pstack-opencode is out of date. Run \`${COMMAND}\` and commit the result.`);
    process.exit(2);
  }
  console.log("harness/pstack-opencode is up to date.");
} else {
  rmSync(OUT, { recursive: true, force: true });
  for (const [path, { bytes, executable }] of files) {
    mkdirSync(dirname(join(OUT, path)), { recursive: true });
    writeFileSync(join(OUT, path), bytes);
    chmodSync(join(OUT, path), executable ? 0o755 : 0o644);
  }
  const wrapped = [...classes.values()].filter(({ wrap }) => wrap).length;
  console.log(`pstack ${version}: ${skills.length} skills, ${wrapped} SKILL.md files with the adapter line`);
}
