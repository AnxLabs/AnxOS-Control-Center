#!/usr/bin/env node
// Build 218-G: Add Server cards show "AnxHost" for AnxLabs' own templates,
// while the catalog data keeps its historical author ("AnxOS").
//   T1 the display helper maps only the legacy author
//   T2 every card and list renders the author through the helper
//   T3 search still matches both names; the catalog data is unchanged
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const source = app.match(/const LEGACY_TEMPLATE_AUTHOR = [^\r\n]+\r?\nfunction formatTemplateAuthor[\s\S]*?\r?\n}\r?\n/);
assert(source, "formatTemplateAuthor is defined in app.js");
const context = {};
vm.runInNewContext(`${source[0]}\nthis.formatTemplateAuthor = formatTemplateAuthor;`, context);
const { formatTemplateAuthor } = context;

assert.strictEqual(formatTemplateAuthor("AnxOS"), "AnxHost");
assert.strictEqual(formatTemplateAuthor("Mojang"), "Mojang");
assert.strictEqual(formatTemplateAuthor("AnxOS Community"), "AnxOS Community", "only the exact legacy author is mapped");
assert.strictEqual(formatTemplateAuthor(""), "Unknown");
assert.strictEqual(formatTemplateAuthor(null, "Unknown author"), "Unknown author");
console.log("PASS T1 the display helper maps only the legacy author");

assert(!/\$\{template\.author \|\|/.test(app), "no card renders template.author directly");
assert.strictEqual((app.match(/formatTemplateAuthor\(template\.author/g) || []).length, 5, "card, list (2), command palette and search");
console.log("PASS T2 every card and list renders the author through the helper");

assert(/template\.author,\s*\n\s*formatTemplateAuthor\(template\.author, ""\),/.test(app), "search keeps the stored author and adds the shown one");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "config", "marketplace-templates.json"), "utf8"));
const templates = Array.isArray(catalog) ? catalog : catalog.templates || [];
const legacy = templates.filter((template) => template.author === "AnxOS").length;
assert(legacy >= 50, `the catalog keeps its historical author (found ${legacy})`);
console.log(`PASS T3 search matches both names; catalog data unchanged (${legacy} templates by "AnxOS")`);
console.log("template-author-display-smoke passed (3 checks)");
