// pstack for OpenCode. Registers every pstack skill and subagent from this folder.
// Generated into harness/pstack-opencode/ by opencode/generate.mjs. Edit opencode/plugin/server.js, not the copy.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));

// The YAML subset pstack frontmatter uses: `key: value`, quoted values, booleans, and `>-` or `|` block scalars.
function parse(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { data: {}, body: text };
  const data = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const field = lines[i].match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!field) continue;
    const [, key, raw] = field;
    const block = raw.match(/^([>|])[-+]?$/);
    if (block) {
      const parts = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === "")) parts.push(lines[++i].trim());
      data[key] = block[1] === ">" ? parts.join(" ").replace(/\s+/g, " ").trim() : parts.join("\n");
      continue;
    }
    if (raw === "") continue;
    const value = raw.replace(/^(["'])(.*)\1$/, "$2");
    data[key] = value === "true" ? true : value === "false" ? false : value;
  }
  return { data, body: text.slice(match[0].length) };
}

function skills() {
  const dir = join(ROOT, "skills");
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, "SKILL.md")))
    .map(({ name: id }) => {
      const path = join(dir, id, "SKILL.md");
      const { data, body } = parse(readFileSync(path, "utf8"));
      const skill = { id, name: String(data.name ?? id), path, content: body, autoinvoke: data["disable-model-invocation"] !== true };
      if (typeof data.description === "string") skill.description = data.description;
      return skill;
    });
}

function agents() {
  const dir = join(ROOT, "agents");
  const footer = [
    "",
    "## OpenCode",
    "",
    `pstack is installed at \`${ROOT}\`. That folder is \`<pstack>\`. Wherever this prompt says to search \`~/.cursor/plugins/\` for a pstack file, use \`${ROOT}\` instead.`,
    `Before any other work, read \`${join(ROOT, "docs", "harness", "opencode.md")}\`. It maps the Cursor names in pstack to OpenCode.`,
  ].join("\n");
  return readdirSync(dir)
    .filter((name) => name.endsWith(".md"))
    .map((file) => {
      const { data, body } = parse(readFileSync(join(dir, file), "utf8"));
      return { id: String(data.name ?? file.slice(0, -3)), description: data.description, system: `${body.trimEnd()}\n${footer}\n` };
    });
}

// OpenCode layers skill folders over plugin skills, so a same-ID copy in one of these folders hides the port's version.
function shadows(ids) {
  const config = process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config");
  const dirs = [join(homedir(), ".claude", "skills"), join(homedir(), ".agents", "skills"), join(config, "opencode", "skills")];
  return dirs.flatMap((dir) => ids.filter((id) => existsSync(join(dir, id, "SKILL.md")) || existsSync(join(dir, `${id}.md`))).map((id) => join(dir, id)));
}

export default {
  id: "pstack",
  async setup(ctx) {
    const found = skills();
    const delegates = agents();
    const hidden = shadows(found.map(({ id }) => id));
    if (hidden.length > 0) {
      console.warn(`[pstack] ${hidden.length} skill folders hide pstack-opencode skills with the same ID. Remove them to use the OpenCode port: ${hidden.join(", ")}`);
    }
    await ctx.skill.transform((editor) => {
      for (const skill of found) {
        if (editor.get(skill.id)) editor.remove(skill.id);
        editor.add(skill);
      }
    });
    await ctx.agent.transform((editor) => {
      for (const delegate of delegates) {
        editor.update(delegate.id, (agent) => {
          agent.name = delegate.id;
          agent.mode = "subagent";
          agent.system = delegate.system;
          if (delegate.description) agent.description = delegate.description;
        });
      }
    });
  },
};
