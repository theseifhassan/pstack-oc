// Loads the generated plugin against a stand-in for OpenCode's skill and agent editors.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const TREE = fileURLToPath(new URL("../../harness/pstack-opencode/", import.meta.url));

async function load() {
  const skills = new Map([["arena", { id: "arena", name: "stale copy", path: "/elsewhere/arena/SKILL.md", content: "" }]]);
  const agents = new Map();
  const ctx = {
    skill: {
      transform: async (edit) =>
        edit({
          list: () => [...skills.values()],
          get: (id) => skills.get(id),
          add: (skill) => {
            assert.ok(!skills.has(skill.id), `added ${skill.id} twice`);
            skills.set(skill.id, skill);
          },
          update: () => {},
          remove: (id) => skills.delete(id),
        }),
    },
    agent: {
      transform: async (edit) =>
        edit({
          list: () => [...agents.values()],
          get: (id) => agents.get(id),
          default: () => {},
          remove: (id) => agents.delete(id),
          update: (id, change) => {
            const agent = agents.get(id) ?? { id, name: id, request: {}, mode: "primary", hidden: false, permissions: [] };
            change(agent);
            agents.set(id, agent);
          },
        }),
    },
  };
  const { default: plugin } = await import(join(TREE, "server.js"));
  const warn = console.warn;
  console.warn = () => {};
  try {
    await plugin.setup(ctx);
  } finally {
    console.warn = warn;
  }
  return { plugin, skills, agents };
}

test("registers every pstack skill from the tree with a description and no frontmatter", async () => {
  const { plugin, skills } = await load();
  assert.equal(plugin.id, "pstack");
  const ids = readdirSync(join(TREE, "skills"));
  for (const id of ids) {
    const skill = skills.get(id);
    assert.ok(skill, `missing ${id}`);
    assert.equal(skill.path, join(TREE, "skills", id, "SKILL.md"));
    assert.ok(skill.description && !/^[>|]/.test(skill.description), `${id} description`);
    assert.ok(!skill.content.startsWith("---"), `${id} kept its frontmatter`);
  }
});

test("hides skills that upstream marks disable-model-invocation", async () => {
  const { skills } = await load();
  assert.equal(skills.get("arena").autoinvoke, false);
  assert.equal(skills.get("setup-pstack").autoinvoke, true);
});

test("registers pstack's agents as subagents that know where pstack lives", async () => {
  const { agents } = await load();
  for (const id of ["poteto-agent", "comment-sicko"]) {
    const agent = agents.get(id);
    assert.equal(agent.mode, "subagent");
    assert.ok(agent.description);
    assert.ok(agent.system.includes(join(TREE, "docs", "harness", "opencode.md").replace(/\/$/, "")));
    assert.ok(!("model" in agent), "a Cursor slug must never reach OpenCode");
  }
});
