import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Scene groups and the By location view, as the Ambient tab draws them: the view switch, the groups and locations
 * with their counts and folds, the template, the stylesheet, and the two name dialogs. A group's name is free text,
 * so the template and the dialogs have to escape it everywhere it goes.
 */
const fake = vi.hoisted(() => ({ playlist: null as any, held: [] as string[] }));

// Only what the scene rows read. Taking the rest from the real module would load scenes.ts against the real one.
vi.mock("../src/channels", () => ({
  playlistFor: (channel: string) => (channel === "ambient" ? fake.playlist : undefined),
  queueOf: (p: any) => (p ? [...p.sounds] : []),
}));

vi.mock("../src/general", async original => ({
  ...(await original<typeof import("../src/general")>()),
  followsFolder: () => false,
  generalSourceName: () => "",
}));

import { groupNameHtml } from "../src/ui/scene-group-dialogs";
import {
  ambientContext, forgetGroupFold, saveSceneView, saveSectionFolds, savedSceneView, savedSectionFolds, sceneViewSwitch, sectionFold, sectionHead, sectionSummary,
} from "../src/ui/view-model";

/** Foundry's own escapeHTML, as `common/utils/helpers.mjs` has it. */
const escapeHTML = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

beforeAll(() => {
  (globalThis as any).foundry = { utils: { escapeHTML } };
});

/** This browser's storage, empty before each test. */
function browserStorage() {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
  return kept;
}

function ambientPlaylist(scenes: unknown[], playing: string[] = []) {
  const layerIds = (scenes as { layers: { id: string }[] }[]).flatMap(s => s.layers.map(l => l.id));
  const sounds = layerIds.map(id => ({ id, name: id, playing: playing.includes(id), volume: 0.5, getFlag: () => undefined }));
  const flags: Record<string, unknown> = { scenes };
  return { sounds, getFlag: (_scope: string, key: string) => flags[key] };
}

/** Camp, then the Travel group (Road, Forest Day, Forest Night), then Harbour Night, then the Town group (Market). */
const grouped = () => [
  { id: "camp", name: "Camp", layers: [{ id: "fire" }] },
  { id: "road", name: "Road", group: "Travel", layers: [{ id: "hooves" }] },
  { id: "fd", name: "Forest Day", location: "Forest", time: "day", group: "Travel", layers: [{ id: "birds" }] },
  { id: "fn", name: "Forest Night", location: "forest ", time: "night", group: "travel", layers: [{ id: "owls" }] },
  { id: "dock", name: "Harbour Night", location: "Harbour", time: "night", layers: [{ id: "gulls" }] },
  { id: "market", name: "Market", location: "Harbour", group: "Town", layers: [{ id: "crowd" }] },
];
/** The same scenes as saved before groups. */
const plain = () => grouped().map(({ group: _group, ...scene }) => scene);

type Drawn = ReturnType<typeof ambientContext>["blocks"][number];
/** A drawn list as scene ids, each section as [its name, ...its scenes' ids]. */
const outline = (blocks: Drawn[]) => blocks.map(b => ("scene" in b ? b.scene.id : [b.section.name, ...b.section.scenes.map(s => s.id)]));
const sections = (blocks: Drawn[]) => blocks.flatMap(b => ("section" in b ? [b.section] : []));

beforeEach(() => {
  browserStorage();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the view switch", () => {
  it("has My groups and By location, the view that shows pressed", () => {
    expect(sceneViewSwitch("groups").map(v => [v.id, v.name, v.icon, v.on])).toEqual([["groups", "My groups", "fa-folder", true], ["places", "By location", "fa-location-dot", false]]);
    expect(sceneViewSwitch("places").map(v => v.on)).toEqual([false, true]);
  });

  it("opens in My groups until By location is chosen, and then remembers it on this browser", () => {
    expect(savedSceneView()).toBe("groups");
    fake.playlist = ambientPlaylist(grouped());
    expect(ambientContext().sceneView).toBe("groups");
    saveSceneView("places");
    expect(savedSceneView()).toBe("places");
    // The sidebar tab and the big mixer both read it from there when they draw.
    expect(ambientContext().sceneView).toBe("places");
    expect(ambientContext().viewSwitch.map(v => v.on)).toEqual([false, true]);
    saveSceneView("groups");
    expect(ambientContext().sceneView).toBe("groups");
  });

  it("opens in My groups even when scenes have locations, and when the stored choice is unreadable", () => {
    fake.playlist = ambientPlaylist(plain());
    expect(ambientContext().sceneView).toBe("groups");
    localStorage.setItem("music-deck.sceneView", "sideways");
    expect(savedSceneView()).toBe("groups");
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("private window"); }, setItem: () => { throw new Error("private window"); } });
    expect(savedSceneView()).toBe("groups");
    expect(() => saveSceneView("places")).not.toThrow();
  });

  it("is the segmented control, at the top of the tab, shown when there is a scene", () => {
    const template = readFileSync(new URL("../templates/ambient.hbs", import.meta.url), "utf8");
    const list = template.slice(template.indexOf('<section class="md-view md-ambient"'));
    expect(list).toContain('<div class="md-seg md-sview" role="group" aria-label="How the scenes are listed">');
    expect(list).toContain('data-action="mdSceneView" data-scene-view="{{id}}" aria-pressed="{{#if on}}true{{else}}false{{/if}}"');
    expect(list.indexOf("md-sview")).toBeLessThan(list.indexOf("{{#each blocks}}"));
    expect(list.slice(0, list.indexOf("md-sview"))).toContain("{{#if scenes.length}}");
    // The list says which view it is, for the tab's drag and keys.
    expect(list).toContain('data-scene-view="{{sceneView}}"');
  });
});

describe("My groups", () => {
  it("lists each scene outside a group in its place, and each group once with its scenes", () => {
    fake.playlist = ambientPlaylist(grouped());
    const ctx = ambientContext("groups");
    expect(outline(ctx.blocks)).toEqual(["camp", ["Travel", "road", "fd", "fn"], "dock", ["Town", "market"]]);
    expect(ctx.sceneOrder).toBe(true);
    // The scene rows stay in the stored order, whatever is drawn.
    expect(ctx.scenes.map(r => r.id)).toEqual(["camp", "road", "fd", "fn", "dock", "market"]);
  });

  it("draws a group whose scenes are apart in one piece, at its first scene", () => {
    const [camp, road, fd, fn, dock, market] = grouped();
    fake.playlist = ambientPlaylist([fd, camp, road, dock, fn, market]);
    expect(outline(ambientContext("groups").blocks)).toEqual([["Travel", "fd", "road", "fn"], "camp", "dock", ["Town", "market"]]);
  });

  it("gives a group's header its name, a folder, the word for a screen reader, and its count", () => {
    fake.playlist = ambientPlaylist(grouped());
    const [travel, town] = sections(ambientContext("groups").blocks);
    expect(travel).toMatchObject({ key: "travel", name: "Travel", grouped: true, icon: "fa-folder", word: "Group", count: 3, playing: 0, summary: "3 scenes", open: true });
    expect(town).toMatchObject({ key: "town", name: "Town", count: 1, summary: "1 scene" });
    expect(travel.tip).toBe("Show or hide the scenes in Travel. Right-click to rename, ungroup or move.");
    expect(travel.gripTip).toBe("Drag to move Travel and its scenes. Alt+Up and Alt+Down move the group that has focus.");
  });

  it("uses the very rows the scene list has, so a scene in a group is drawn as any scene is", () => {
    fake.playlist = ambientPlaylist(grouped());
    const ctx = ambientContext("groups");
    const [travel] = sections(ctx.blocks);
    expect(travel.scenes[1]).toBe(ctx.scenes[2]);
    expect(travel.scenes[1].place).toMatchObject({ location: "Forest", icon: "fa-sun" });
  });
});

describe("a folded group", () => {
  it("shows how many scenes it holds and how many are playing", () => {
    expect(sectionSummary(3, 0)).toBe("3 scenes");
    expect(sectionSummary(1, 0)).toBe("1 scene");
    expect(sectionSummary(3, 1)).toBe("3 scenes · 1 playing");
    expect(sectionSummary(3, 2)).toBe("3 scenes · 2 playing");
    fake.playlist = ambientPlaylist(grouped(), ["birds", "owls", "gulls"]);
    saveSectionFolds({ [sectionFold("groups", "travel")]: false });
    const [travel, town] = sections(ambientContext("groups").blocks);
    expect(travel).toMatchObject({ open: false, playing: 2, summary: "3 scenes · 2 playing" });
    expect(town).toMatchObject({ open: true, playing: 0, summary: "1 scene" });
  });

  it("never opens by itself when a scene in it starts, and stays folded when one stops", () => {
    saveSectionFolds({ [sectionFold("groups", "travel")]: false });
    fake.playlist = ambientPlaylist(grouped());
    expect(sections(ambientContext("groups").blocks)[0].open).toBe(false);
    fake.playlist = ambientPlaylist(grouped(), ["birds"]);
    expect(sections(ambientContext("groups").blocks)[0]).toMatchObject({ open: false, playing: 1 });
    // The scene inside still opens as a playing scene does, for when the group is unfolded.
    expect(ambientContext("groups").scenes[2].open).toBe(true);
  });

  it("is remembered on this browser by the group's key, apart from a location of the same name", () => {
    expect(sectionFold("groups", "forest")).toBe("group:forest");
    expect(sectionFold("places", "forest")).toBe("place:forest");
    expect(sectionFold("places", "")).toBe("place:");
    saveSectionFolds({ "group:forest": false });
    expect(savedSectionFolds()).toEqual({ "group:forest": false });
    expect(sectionHead("groups", "forest", "Forest", 2, 0, savedSectionFolds()).open).toBe(false);
    expect(sectionHead("places", "forest", "Forest", 2, 0, savedSectionFolds()).open).toBe(true);
    // Scene folds are kept elsewhere, and are left alone.
    expect(localStorage.getItem("music-deck.sceneFolds")).toBeNull();
  });

  it("keeps the playing edge while it is folded, by the template and the stylesheet", () => {
    const template = readFileSync(new URL("../templates/ambient.hbs", import.meta.url), "utf8");
    expect(template).toContain('<div class="md-group {{#if open}}open{{/if}} {{#if playing}}on{{/if}}" data-fold="{{fold}}"');
    const css = readFileSync(new URL("../styles/music-deck.css", import.meta.url), "utf8");
    expect(css).toContain(".md-deck-view .md-group.on:not(.open) { border-color: var(--md-amb); }");
    // The same token a playing scene's border has.
    expect(css).toContain(".md-deck-view .md-scene-group.on { border-color: var(--md-amb); }");
  });
});

describe("By location", () => {
  it("has one section for each location in the order they first appear, with No location last", () => {
    fake.playlist = ambientPlaylist(grouped());
    const ctx = ambientContext("places");
    expect(outline(ctx.blocks)).toEqual([["Forest", "fd", "fn"], ["Harbour", "dock", "market"], ["No location", "camp", "road"]]);
    // Forest Day, Forest Night and an Any time scene of one place sit together.
    fake.playlist = ambientPlaylist([...grouped(), { id: "river", name: "Forest River", location: "FOREST", layers: [{ id: "water" }] }]);
    expect(outline(ambientContext("places").blocks)[0]).toEqual(["Forest", "fd", "fn", "river"]);
  });

  it("takes no notice of groups, and changes nothing that is stored", () => {
    fake.playlist = ambientPlaylist(grouped());
    const before = JSON.stringify(fake.playlist.getFlag("music-deck", "scenes"));
    const ctx = ambientContext("places");
    expect(ctx.scenes.map(r => r.id)).toEqual(["camp", "road", "fd", "fn", "dock", "market"]);
    expect(JSON.stringify(fake.playlist.getFlag("music-deck", "scenes"))).toBe(before);
  });

  it("gives each section a pin, its count, and the playing count while one plays", () => {
    fake.playlist = ambientPlaylist(grouped(), ["gulls"]);
    const [forest, harbour, none] = sections(ambientContext("places").blocks);
    expect(forest).toMatchObject({ key: "forest", grouped: false, icon: "fa-location-dot", word: "Location", summary: "2 scenes", fold: "place:forest" });
    expect(harbour).toMatchObject({ playing: 1, summary: "2 scenes · 1 playing" });
    expect(none).toMatchObject({ key: "", name: "No location", word: "", fold: "place:", tip: "Show or hide the scenes with no location." });
    expect(forest.tip).toBe("Show or hide the scenes at Forest.");
  });

  it("folds each section like a group, on its own key", () => {
    saveSectionFolds({ "place:harbour": false, "group:travel": false });
    fake.playlist = ambientPlaylist(grouped());
    expect(sections(ambientContext("places").blocks).map(s => s.open)).toEqual([true, false, true]);
  });

  it("is read only for order: nothing in it can be dragged or stepped", () => {
    fake.playlist = ambientPlaylist(grouped());
    const ctx = ambientContext("places");
    expect(ctx.sceneOrder).toBe(false);
    expect(sections(ctx.blocks).every(s => !s.grouped)).toBe(true);
    const template = readFileSync(new URL("../templates/ambient.hbs", import.meta.url), "utf8");
    // Every grip is drawn only where the list can be reordered: a scene's in My groups, a group's on a group.
    const grips = [...template.matchAll(/.*draggable="true".*/g)].map(m => m[0].trim());
    expect(grips).toHaveLength(2);
    expect(grips[0]).toMatch(/^\{\{#if @root\.sceneOrder\}\}<span class="md-scene-grip" draggable="true".*\{\{\/if\}\}$/);
    expect(grips[1]).toMatch(/^\{\{#if grouped\}\}<span class="md-group-grip" draggable="true".*\{\{\/if\}\}$/);
    // The same for the hint that Alt+Up and Alt+Down do something, and for the group a menu and a drop read.
    const shortcuts = [...template.matchAll(/.{0,40}aria-keyshortcuts="Alt\+ArrowUp Alt\+ArrowDown"/g)].map(m => m[0]);
    expect(shortcuts).toHaveLength(2);
    expect(shortcuts[0]).toContain("{{#if @root.sceneOrder}} aria-keyshortcuts=");
    expect(shortcuts[1]).toContain("{{#if grouped}} aria-keyshortcuts=");
    expect(template).toContain('{{#if grouped}} data-group="{{key}}" data-group-name="{{name}}"{{else}} data-place="{{key}}"{{/if}}');
  });

  it("keeps everything else on a scene: the same row, with its play button, level, layers, fold and pencil", () => {
    fake.playlist = ambientPlaylist(grouped());
    const places = ambientContext("places");
    const groups = ambientContext("groups");
    expect(places.scenes).toEqual(groups.scenes);
    const [forest] = sections(places.blocks);
    expect(forest.scenes[0]).toBe(places.scenes[2]);
  });
});

describe("a world with no groups, in My groups", () => {
  /** A scene row's fields as the tab had them before groups. */
  const ROW = ["id", "name", "color", "place", "active", "level", "open", "layers", "summary", "playTip"];

  it("draws the scene rows one by one in the stored order, with no section and no field added", () => {
    fake.playlist = ambientPlaylist(plain(), ["birds"]);
    const ctx = ambientContext();
    expect(ctx.sceneView).toBe("groups");
    expect(ctx.blocks).toHaveLength(ctx.scenes.length);
    ctx.blocks.forEach((block, i) => {
      expect(Object.keys(block)).toEqual(["scene"]);
      expect("scene" in block && block.scene).toBe(ctx.scenes[i]);
    });
    for (const row of ctx.scenes) expect(Object.keys(row)).toEqual(ROW);
    expect(ctx.sceneOrder).toBe(true);
  });

  it("gives the same rows as a world whose groups were taken away, field for field", () => {
    fake.playlist = ambientPlaylist(grouped(), ["birds", "gulls"]);
    const withGroups = ambientContext("groups").scenes;
    fake.playlist = ambientPlaylist(plain(), ["birds", "gulls"]);
    // A group changes where a row is drawn, and nothing in the row.
    expect(ambientContext("groups").scenes).toEqual(withGroups);
  });

  it("draws each scene with the markup it had before groups", () => {
    const template = readFileSync(new URL("../templates/ambient.hbs", import.meta.url), "utf8");
    const before = readFileSync(new URL("./fixtures/ambient-1.6.0.hbs", import.meta.url), "utf8");
    /** A template's text with each line's indent and line break gone. */
    const squeeze = (text: string) => text.split("\n").map(line => line.trim()).join("");
    const between = (text: string, from: string, to: string) => text.slice(text.indexOf(from) + from.length, text.indexOf(to, text.indexOf(from)));
    // The scene as it was drawn in 1.6.0, inside its loop.
    const old = between(before, "{{#each scenes}}", "{{#if (or general.length generalSource)}}").replace(/\{\{\/each\}\}\s*$/, "");
    // The scene now, as My groups draws it: what `@root.sceneOrder` guards is there.
    const row = between(template, '{{#*inline "sceneRow"}}', '<section class="md-view md-ambient"').replace(/\{\{\/inline\}\}\s*$/, "");
    const inOrder = row.replace(/\{\{#if @root\.sceneOrder\}\}(.*?)\{\{\/if\}\}/gs, "$1");
    expect(inOrder).not.toContain("@root");
    expect(squeeze(inOrder)).toBe(squeeze(old));
    // And it is drawn once for each block that is a scene, with that scene as its context.
    expect(template).toContain("{{#each blocks}}\n  {{#if scene}}{{> sceneRow scene}}{{else}}{{#with section}}");
    // The rest of the tab is as it was: General, the empty note and New scene.
    const tail = (text: string) => squeeze(text.slice(text.indexOf("{{#if (or general.length generalSource)}}")));
    expect(tail(template)).toBe(tail(before));
  });
});

describe("a group's name on the page", () => {
  const nasty = '<img src=x onerror="alert(1)">';

  it("reaches the template as typed, for it to escape", () => {
    fake.playlist = ambientPlaylist([{ id: "s1", name: "Trap", group: nasty, layers: [{ id: "a" }] }]);
    const [section] = sections(ambientContext("groups").blocks);
    expect(section.name).toBe(nasty);
    expect(section.tip).toContain(nasty);
    expect(section.gripTip).toContain(nasty);
  });

  it("is escaped everywhere the template writes it, and its tooltips are plain text", () => {
    const template = readFileSync(new URL("../templates/ambient.hbs", import.meta.url), "utf8");
    const group = template.slice(template.indexOf("{{#with section}}"), template.indexOf("{{/with}}"));
    // Double braces escape. Triple braces would write the text as markup.
    expect(template).not.toMatch(/\{\{\{/);
    expect(group).toContain('<span class="md-group-name">{{#if word}}<span class="md-sr">{{word}}: </span>{{/if}}{{name}}</span>');
    // Foundry reads data-tooltip as markup and data-tooltip-text as text. A group's name goes only in the second.
    expect(group).toContain('data-tooltip-text="{{tip}}"');
    expect(group).toContain('data-tooltip-text="{{gripTip}}"');
    expect(group.slice(0, group.indexOf('<div class="md-group-body"'))).not.toMatch(/data-tooltip="/);
    expect(group).not.toMatch(/aria-label="[^"]*\{\{name\}\}/);
  });

  it("is escaped in the name dialogs, which open no pop-up of the browser's", () => {
    const html = groupNameHtml(nasty, `${nasty} is already a group.`);
    expect(html).not.toContain("<img");
    expect(html).toContain(`value="${escapeHTML(nasty)}"`);
    expect(html).toContain(`>${escapeHTML(`${nasty} is already a group.`)}</p>`);
    expect(html.match(/<[a-z]+/g)).toEqual(["<div", "<label", "<input", "<p"]);
    expect(html).not.toMatch(/<select|<datalist|<option| list=/);
    expect(html).toMatch(/<input id="md-group-name" name="name" type="text"\s+maxlength="40" autocomplete="off"/);
  });

  it("the dialog's note is hidden while it has nothing to say", () => {
    expect(groupNameHtml("Travel", "")).toContain('<p class="hint md-group-note" role="status" hidden></p>');
    expect(groupNameHtml("Travel", "Travel is already a group.")).toContain('<p class="hint md-group-note" role="status">Travel is already a group.</p>');
    expect(groupNameHtml("Travel", "", "Group <strong>Camp</strong> and <strong>Town</strong>.")).toMatch(/^<p>Group <strong>Camp<\/strong> and <strong>Town<\/strong>\.<\/p>/);
  });
});

describe("the look of groups, locations and drops", () => {
  const css = readFileSync(new URL("../styles/music-deck.css", import.meta.url), "utf8");
  /** Every rule whose selector names one of these classes. */
  const rulesFor = (...classes: string[]) => css.split("\n").filter(line => line.includes("{") && classes.some(c => line.slice(0, line.indexOf("{")).includes(c)));
  const tokensOf = (rules: string[]) => [...new Set(rules.flatMap(rule => [...rule.matchAll(/var\((--md-[a-z0-9-]+)/g)].map(m => m[1])))].sort();
  /** A colour written out by hand. */
  const BY_HAND = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(|\bcolor-mix\(/i;
  const NEUTRAL = ["--md-text", "--md-text-2", "--md-muted", "--md-line", "--md-edge", "--md-panel"];
  const groupRules = rulesFor(".md-group", ".md-sview", ".drop-pair", ".drop-join");

  it("add little colour: the neutral text tokens, gold for an open one, the accent line for a drop and Ambient Green for the playing edge", () => {
    expect(groupRules.length).toBeGreaterThanOrEqual(15);
    expect(groupRules.filter(rule => BY_HAND.test(rule))).toEqual([]);
    const sizes = ["--md-fs-meta", "--md-ease"];
    for (const token of tokensOf(groupRules)) expect([...NEUTRAL, ...sizes, "--md-accent-line", "--md-amb", "--md-gold"]).toContain(token);
    // And the stylesheet declares no token it didn't have.
    expect(css.match(/^\s*--md-[a-z0-9-]+:/gm)?.some(d => /group|sview|place/.test(d))).toBe(false);
  });

  it("use gold only for an open one, so a yellow folder is always the open folder", () => {
    expect(groupRules.filter(rule => rule.includes("--md-gold"))).toEqual([
      ".md-deck-view .md-group.open > .md-group-head :is(.md-fold-icon, .md-group-icon, .md-group-name) { color: var(--md-gold); }",
    ]);
    // In the Library you go into a folder, so the open one is the last name on the path line. The first name is the Library itself.
    expect(css).toContain(".md-deck-view .md-crumb-sep + .md-crumb.here { color: var(--md-gold); }");
  });

  it("use Ambient Green only for a folded group's playing edge", () => {
    expect(groupRules.filter(rule => rule.includes("--md-amb"))).toEqual([".md-deck-view .md-group.on:not(.open) { border-color: var(--md-amb); }"]);
  });

  it("use the accent line only for what a drop will do", () => {
    const accent = [...new Set([...groupRules, ...rulesFor(".drop-before", ".drop-after")])].filter(rule => rule.includes("--md-accent"));
    expect(accent.map(rule => rule.slice(0, rule.indexOf("{")).trim())).toEqual([
      ".md-deck-view :is(.md-scene-group, .md-group).drop-after::after",
      ".md-deck-view .md-scene-group.drop-pair > .md-scene-head",
      ".md-deck-view .md-group.drop-join",
      "#music-deck-builder .md-b-row.drop-before::before",
    ]);
    // A dashed outline for "these two become a group" and for "joins this group", as the Builder's drops have.
    expect(css).toContain(".md-deck-view .md-scene-group.drop-pair > .md-scene-head { outline: 2px dashed var(--md-accent-line);");
    expect(css).toContain(".md-deck-view .md-group.drop-join { outline: 2px dashed var(--md-accent-line);");
  });

  it("draw the insertion line for a group as for a scene", () => {
    expect(css).toContain(".md-deck-view :is(.md-scene-group, .md-group).drop-before::before,\n.md-deck-view :is(.md-scene-group, .md-group).drop-after::after { content: \"\"; position: absolute; left: 4px; right: 4px; height: 3px; border-radius: 2px; background: var(--md-accent-line); pointer-events: none; }");
  });

  it("leave a strip under a group's last scene, so last in the group and below the group are two places", () => {
    // The last scene's own 8px margin and the body's 4px padding.
    expect(css).toContain(".md-deck-view .md-group-body { padding: 6px 4px 4px; }");
    expect(css).toContain(".md-deck-view .md-scene-group { margin-bottom: 8px;");
  });

  it("write a group's header as a section header: Readout Text at Meta size, the count tabular", () => {
    expect(css).toMatch(/\.md-deck-view \.md-group-fold \{[^}]*color: var\(--md-text-2\); font-size: var\(--md-fs-meta\); font-weight: 600;/);
    expect(css).toMatch(/\.md-deck-view \.md-group-sum \{[^}]*color: var\(--md-text-2\);[^}]*font-variant-numeric: tabular-nums;/);
  });
});

describe("the tab's own handlers, read from its source", () => {
  // The tab is drawn by Foundry and can't be loaded here, so these read what it is written to do.
  const tab = readFileSync(new URL("../src/ui/playlist-tab.ts", import.meta.url), "utf8");
  const part = (from: string, to: string) => tab.slice(tab.indexOf(from), tab.indexOf(to, tab.indexOf(from)));

  it("By location binds no drag and no Alt+Up or Alt+Down: the view is checked before any listener is added", () => {
    const bind = part("    bindSceneOrder(el: HTMLElement) {", "    /** What a drop does");
    const guard = bind.indexOf('if (view.dataset.sceneView !== "groups") return;');
    expect(guard).toBeGreaterThan(0);
    expect(guard).toBeLessThan(bind.indexOf("addEventListener"));
    expect(bind.match(/view\.addEventListener\("(\w+)"/g)).toEqual(
      ["dragstart", "dragover", "dragleave", "drop", "keydown"].map(type => `view.addEventListener("${type}"`));
  });

  it("By location hides Move up, Move down and Remove from group in a scene's menu", () => {
    expect(tab).toContain('const inOrder = (t: HTMLElement) => t.closest<HTMLElement>(".md-ambient")?.dataset.sceneView === "groups";');
    const menu = part("function sceneMenu(", "function groupMenu(");
    expect(menu).toContain("return inOrder(t) && stepped(all, sceneOf(t), by) !== all;");
    expect(menu).toContain('label: "Remove from group", icon: \'<i class="fa-solid fa-arrow-right-from-bracket"></i>\',\n      visible: (t: HTMLElement) => inOrder(t) && !!scene(t)?.group,');
    // The rest of the menu stays: a scene can still be edited and deleted there.
    for (const label of ["Edit…", "Delete"]) expect(menu).toContain(`label: "${label}"`);
  });

  it("a group's menu has Rename, Ungroup, Move up and Move down, on a group's header only", () => {
    const menu = part("function groupMenu(", "/** Right-click on a Score");
    expect([...menu.matchAll(/label: ("[^"]*")/g)].map(m => m[1])).toEqual(['"Rename…"', '"Ungroup"', '"Move up"', '"Move down"']);
    // A location's header has data-place, not data-group, so the menu never opens on one.
    expect(tab).toContain('".md-group[data-group] > .md-group-head", groupMenu(this)');
  });

  it("never writes a group's name into a menu label or a selector", () => {
    const menu = part("function groupMenu(", "/** Right-click on a Score");
    // Foundry draws a menu label as markup. Every label here is fixed words.
    expect(menu).not.toMatch(/label: [^"]/);
    expect(menu).toContain('t.closest<HTMLElement>(".md-group[data-group]")!.dataset.groupName!');
    // Focus finds a moved group by comparing its key, not by a selector built from it.
    expect(tab).toContain('[...el.querySelectorAll<HTMLElement>(".md-group[data-group]")].find(g => g.dataset.group === moved.group)');
    expect(tab).not.toMatch(/data-group(-name)?=["']?\$\{/);
  });

  it("sends every drop and key through the queued commands", () => {
    const moves = part("    async dropScene(", "    /** Read `text` out");
    for (const command of ["moveGroup(move.group, move.before)", "moveScene(move.id, move.before, move.group)", "groupScenes(move.id, move.with, name)", "nudgeScene(id, by)", "nudgeGroup(name, by)", "renameGroup(name, to)", "ungroup(name)"]) {
      expect(moves).toContain(`scenes.${command}`);
    }
    // The tab writes no scene list itself.
    expect(tab).not.toMatch(/setFlag\([^)]*"scenes"/);
  });

  it("says where a moved scene or group sits now, through the live region", () => {
    const moves = part("    async dropScene(", "    /** Read `text` out");
    expect(moves).toContain("const place = scenes.placeText(scenes.scenesOf(), id);\n      if (place) this.announce(place);");
    expect(moves).toContain("const place = scenes.groupPlaceText(scenes.scenesOf(), as);\n      if (place) this.announce(place);");
    expect(moves).toMatch(/this\.announce\(`\$\{name\} ungrouped\./);
  });

describe("a group's fold after the group goes", () => {
  it("is forgotten, so a new group under the old name opens with its scenes showing", () => {
    browserStorage();
    saveSectionFolds({ [sectionFold("groups", "new group")]: false, [sectionFold("places", "new group")]: false, [sectionFold("groups", "forest")]: false });
    forgetGroupFold(" New  Group ");
    expect(savedSectionFolds()).toEqual({ [sectionFold("places", "new group")]: false, [sectionFold("groups", "forest")]: false });
    // Nothing kept for that name: nothing to forget, and nothing written.
    forgetGroupFold("Harbour");
    expect(savedSectionFolds()).toEqual({ [sectionFold("places", "new group")]: false, [sectionFold("groups", "forest")]: false });
  });

  it("is forgotten by the tab when a group is ungrouped or made under a name no scene has, and by the editor", () => {
    const tab = readFileSync(new URL("../src/ui/playlist-tab.ts", import.meta.url), "utf8");
    expect(tab).toMatch(/await scenes\.ungroup\(name\);\s*forgetGroupFold\(name\);/);
    expect(tab).toMatch(/if \(!scenes\.scenesOf\(\)\.some\(s => groupKey\(s\.group\) === groupKey\(name\)\)\) forgetGroupFold\(name\);\s*await this\.moveScene\(move\.id, \(\) => scenes\.groupScenes/);
    const editor = readFileSync(new URL("../src/ui/scene-editor.ts", import.meta.url), "utf8");
    expect(editor).toMatch(/if \(group && !scenes\.scenesOf\(\)\.some\(s => groupKey\(s\.group\) === groupKey\(group\)\)\) forgetGroupFold\(group\);/);
  });
});

});
