#!/usr/bin/env node
// Checks every skill in skills/ against the Agent Skills spec (agentskills.io/specification)
// and checks the Claude Code manifests. No dependencies. Usage: node scripts/validate.mjs

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const fail = (file, msg) => errors.push(`${file}: ${msg}`);

function parseFrontmatter(text, file) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!m) {
    fail(file, "missing YAML frontmatter");
    return { data: {}, body: text };
  }
  const data = {};
  let parent = null;
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const nested = line.match(/^\s+([\w-]+):\s*(.*)$/);
    const top = line.match(/^([\w-]+):\s*(.*)$/);
    if (top) {
      const [, key, value] = top;
      data[key] = value === "" ? {} : value.replace(/^["']|["']$/g, "");
      parent = value === "" ? key : null;
    } else if (nested && parent) {
      data[parent][nested[1]] = nested[2].replace(/^["']|["']$/g, "");
    } else {
      fail(file, `cannot parse frontmatter line: ${line}`);
    }
  }
  return { data, body: text.slice(m[0].length) };
}

function checkLinks(text, file, baseDir) {
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const path = join(baseDir, target.split("#")[0]);
    if (!existsSync(path)) fail(file, `broken link: ${target}`);
  }
}

// Skills
const skillsDir = join(root, "skills");
const skills = existsSync(skillsDir) ? readdirSync(skillsDir).filter((d) => statSync(join(skillsDir, d)).isDirectory()) : [];
if (skills.length === 0) fail("skills/", "no skills found");

for (const dir of skills) {
  const skillDir = join(skillsDir, dir);
  const file = `skills/${dir}/SKILL.md`;
  if (!existsSync(join(skillDir, "SKILL.md"))) {
    fail(file, "missing");
    continue;
  }
  const text = readFileSync(join(skillDir, "SKILL.md"), "utf8");
  const { data, body } = parseFrontmatter(text, file);

  const name = data.name ?? "";
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 64) fail(file, `invalid name "${name}"`);
  if (name !== dir) fail(file, `name "${name}" must match folder "${dir}"`);

  const desc = data.description ?? "";
  if (!desc || desc.length > 1024) fail(file, `description must be 1-1024 characters (has ${desc.length})`);
  if (data.compatibility && data.compatibility.length > 500) fail(file, "compatibility must be at most 500 characters");

  const lines = text.split(/\r?\n/).length;
  if (lines >= 500) fail(file, `has ${lines} lines; keep SKILL.md under 500`);

  checkLinks(body, file, skillDir);
  const refs = join(skillDir, "references");
  if (existsSync(refs)) {
    for (const ref of readdirSync(refs).filter((f) => f.endsWith(".md"))) {
      checkLinks(readFileSync(join(refs, ref), "utf8"), `skills/${dir}/references/${ref}`, refs);
    }
  }
}

// Manifests
function readJson(rel) {
  try {
    return JSON.parse(readFileSync(join(root, rel), "utf8"));
  } catch (e) {
    fail(rel, `invalid or missing JSON (${e.message})`);
    return null;
  }
}
const plugin = readJson(".claude-plugin/plugin.json");
const market = readJson(".claude-plugin/marketplace.json");
if (plugin && market) {
  const entry = market.plugins?.find((p) => p.name === plugin.name);
  if (!entry) fail(".claude-plugin/marketplace.json", `no plugin entry named "${plugin.name}"`);
  if (!market.owner?.name) fail(".claude-plugin/marketplace.json", "owner.name is required");
}

// README links
checkLinks(readFileSync(join(root, "README.md"), "utf8"), "README.md", root);

if (errors.length) {
  console.error(`Validation failed:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log(`Validation passed: ${skills.length} skill(s), manifests OK.`);
