import { readdirSync, readFileSync } from "node:fs";
import Handlebars from "handlebars";
import { describe, expect, it } from "vitest";
import { LIST_META } from "../src/builder-plan";

/**
 * Foundry shares one Handlebars between core, the game system and every module, and a helper wins over a context
 * field with the same bare name: `{{empty}}` calls a helper named `empty` if anything registered one. A game system
 * does (it returns true or false), so the Builder's empty lists said "false". The templates read such fields
 * explicitly, as `{{this.empty}}`, which Handlebars always resolves as a field.
 */
const templates = new URL("../templates/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, templates), "utf8");

/** A Handlebars of its own, with the helpers a world registers on top of Foundry's: the ones that cause the trouble. */
function worldHandlebars() {
  const hb = Handlebars.create();
  hb.registerHelper({
    empty: (value: unknown) => !value || (Array.isArray(value) && value.length === 0),
    add: (a: number, b: number) => a + b,
    includes: (list: unknown[], item: unknown) => list.includes(item),
    eq: (a: unknown, b: unknown) => a === b,
    not: (v: unknown) => !v,
  });
  hb.registerPartial("md-queue-row", read("parts/queue-row.hbs"));
  return hb;
}

/** One Builder group with one empty list, as builder.ts gives it to the template. */
function emptyListContext(id: keyof typeof LIST_META) {
  const meta = LIST_META[id];
  return {
    groups: [{
      id: meta.group, css: "a", letter: "A", title: "Deck A",
      lists: [{
        id, name: meta.name, label: meta.label, deck: meta.deck ?? "combat", icon: "", missing: false,
        count: 0, countLabel: "0 tracks", now: false, inUse: false, empty: meta.empty, rows: [],
      }],
    }],
  };
}

describe("an empty Builder list", () => {
  it("shows its hint, even when the world has a helper named empty", () => {
    const render = worldHandlebars().compile(read("builder-lists.hbs"));
    for (const id of Object.keys(LIST_META) as (keyof typeof LIST_META)[]) {
      const html = render(emptyListContext(id));
      const hint = html.match(/<li class="md-empty md-b-empty">([^<]*)<\/li>/)?.[1];
      expect(hint, id).toBe(LIST_META[id].empty);
    }
  });
});

/** The helpers Foundry core, Handlebars itself and common game systems and modules register. */
const HELPERS = [
  // Handlebars
  "lookup", "log", "helperMissing", "blockHelperMissing",
  // Foundry core
  "checked", "disabled", "concat", "editor", "formInput", "formGroup", "formField", "filePicker", "ifThen", "localize",
  "numberFormat", "numberInput", "object", "radioBoxes", "rangePicker", "select", "selectOptions", "timeSince",
  "eq", "ne", "lt", "gt", "lte", "gte", "not", "and", "or",
  // Game systems and modules
  "empty", "add", "includes", "times", "pluralize", "positive", "isNullish", "setVar", "hasProperty", "getProperty",
  "json", "escape", "slugify", "endsWith", "contains", "capitalize", "length", "default", "math", "sum", "range",
];

/** Every `{{name}}`, `{{{name}}}`, `{{#name}}` and `{{^name}}` head in a template: the place a helper can take over. */
function heads(source: string): string[] {
  return [...source.matchAll(/\{\{\{?[#^]?\s*([A-Za-z_][\w-]*)(?=[\s}])/g)].map(m => m[1]);
}

function allTemplates(dir = templates, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? allTemplates(new URL(`${e.name}/`, dir), `${prefix}${e.name}/`)
      : e.name.endsWith(".hbs") ? [`${prefix}${e.name}`] : []);
}

describe("every template", () => {
  it("reads no field by a bare name a helper could have", () => {
    const clashes = allTemplates().flatMap(name => heads(read(name)).filter(h => HELPERS.includes(h)).map(h => `${name}: {{${h}}}`));
    expect(clashes).toEqual([]);
  });
});
