import { readFileSync } from "node:fs";
import Handlebars from "handlebars";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The Library with track info: what search and the filter list, and how the filter and a row's info are drawn. */
const fake = vi.hoisted(() => ({ root: null as any, info: {} as Record<string, any> }));
vi.mock("../src/library-sources", () => ({ libraryRoot: () => fake.root, tracksFor: () => [], sourceOf: () => "files", nodeFor: () => undefined, defaultSource: () => "files" }));
vi.mock("../src/track-info-store", () => ({ infoFor: (path: string) => fake.info[path], infoVocabulary: () => ({ artists: [], moods: ["Sad", "Eerie"], tags: [] }) }));
vi.mock("../src/combat", async original => ({ ...(await original<typeof import("../src/combat")>()), battleSource: () => "" }));
vi.mock("../src/general", async original => ({ ...(await original<typeof import("../src/general")>()), generalSource: () => "" }));
vi.mock("../src/channels", async original => ({ ...(await original<typeof import("../src/channels")>()), combatPlaylist: () => undefined }));
vi.mock("../src/scenes", async original => ({ ...(await original<typeof import("../src/scenes")>()), scenesOf: () => [], activeScene: () => undefined }));
vi.mock("../src/cue-sheets", () => ({ getSheet: () => undefined }));

import { filesTree } from "../src/library-tree";
import { noFilter } from "../src/track-filter";
import { FILTER_ACTIONS } from "../src/ui/filter-actions";
import { libraryContext, libraryListContext, type UiState } from "../src/ui/view-model";

const read = (name: string) => readFileSync(new URL(`../templates/${name}`, import.meta.url), "utf8");
const hb = Handlebars.create();
hb.registerPartial("md-track-filter", read("parts/track-filter.hbs"));
hb.registerPartial("md-track-info", read("parts/track-info.hbs"));

let state: UiState;
const names = () => libraryListContext(state).rows.map(r => r.name);
beforeEach(() => {
  state = { view: "library", queue: "A", query: "", source: "files", at: "", filter: noFilter() };
  fake.root = filesTree(["town/Market", "town/Farewell", "wild/Swamp"].map(p => ({ path: `music/${p}.mp3`, name: p.split("/")[1] })));
  fake.info = {
    "music/town/Farewell.mp3": { artist: "Bardify", moods: ["Sad"], tags: ["city"], source: "https://example.com" },
    "music/wild/Swamp.mp3": { artist: `"Quote" & Co`, moods: ["Eerie", "Sad"] },
  };
});

describe("the list", () => {
  it("finds a track by its artist and mood together", () => {
    state.query = "bardify sad";
    expect(names()).toEqual(["Farewell"]);
  });
  it("narrows to the filter in the folder you're in and below it, as a flat list", () => {
    state.filter = { ...noFilter(), moods: ["Sad"] };
    expect(names()).toEqual(["Farewell", "Swamp"]);
    expect(libraryListContext(state).folders).toEqual([]);
    state.at = "files:wild";
    expect(names()).toEqual(["Swamp"]);
    state.query = "farewell";
    expect(libraryListContext(state)).toMatchObject({ noMatch: true, filtering: true });
  });
  it("shows folders again with no search and no filter", () => {
    expect(libraryListContext(state).folders.map(f => f.name)).toEqual(["town", "wild"]);
  });
});

describe("the filter", () => {
  it("counts the tracks of the folder you're in, only while it's open", () => {
    expect(libraryContext(state).filterSections).toEqual([]);
    state.filterOpen = true;
    state.at = "files:town";
    expect(libraryContext(state).filterSections.map(s => [s.name, s.options.map(o => [o.value, o.count])])).toEqual([["Mood", [["Sad", 1]]], ["Artist", [["Bardify", 1]]], ["Tags", [["city", 1]]]]);
  });
  it("is changed by its buttons and by a row's artist and moods", () => {
    const app = { ui: state, render: vi.fn() };
    (globalThis as any).document = { activeElement: null };
    const button = (kind: string, value: string) => ({ dataset: { kind, value }, closest: () => null }) as unknown as HTMLElement;
    FILTER_ACTIONS.mdFilterBy(app, button("moods", "Sad"));
    FILTER_ACTIONS.mdFilterBy(app, button("moods", "Sad"));
    expect(state.filter.moods).toEqual(["Sad"]);
    FILTER_ACTIONS.mdFilterToggle(app, button("moods", "Sad"));
    FILTER_ACTIONS.mdFilterToggle(app, button("nonsense", "Sad"));
    expect(state.filter).toEqual(noFilter());
    FILTER_ACTIONS.mdFilterBy(app, button("tags", "city"));
    FILTER_ACTIONS.mdFilterClear(app, button("", ""));
    expect(state.filter).toEqual(noFilter());
    expect(app.render).toHaveBeenLastCalledWith({ parts: ["library", "libraryList"] });
    delete (globalThis as any).document;
  });
});

describe.each(["library", "builder-library"])("%s.hbs", name => {
  it("draws the chips and choices, with free text escaped and a name a selector can hold", () => {
    state.filterOpen = true;
    state.filter = { ...noFilter(), artists: [`"Quote" & Co`] };
    const html = hb.compile(read(`${name}.hbs`))(libraryContext(state));
    expect(html).toContain(`data-value="&quot;Quote&quot; &amp; Co"`);
    expect(html).toContain(`name="on-artists-%22Quote%22%20%26%20Co"`);
    expect(html).toContain(`name="pick-moods-Sad"`);
    expect(html).toMatch(/data-action="mdFilterOpen" aria-expanded="true"/);
    // Under the choices, so that a new chip doesn't move the one you're on.
    expect(html.indexOf("md-filter-on")).toBeGreaterThan(html.indexOf("md-filter-panel"));
  });
  it("says where to add info when there is none", () => {
    fake.info = {};
    state.filterOpen = true;
    expect(hb.compile(read(`${name}.hbs`))(libraryContext(state))).toContain("Track info…");
  });
});

describe.each(["library-list", "builder-library-list"])("%s.hbs", name => {
  const draw = () => hb.compile(read(`${name}.hbs`))(libraryListContext(state));
  it("puts the artist and moods on the row and everything in the tooltip", () => {
    state.at = "files:town";
    const html = draw();
    expect(html).toContain(`data-tooltip-text="Bardify · Sad · city · https://example.com"`);
    expect(html).toContain(`data-action="mdFilterBy" data-kind="artists" data-value="Bardify"`);
    expect(html.match(/mdFilterBy/g)).toHaveLength(2);
  });
  it("leaves a track with no info as it was, and keeps the tooltip for one with only tags", () => {
    fake.info = { "music/town/Farewell.mp3": { tags: ["city"] } };
    state.at = "files:town";
    const html = draw();
    expect(html).not.toContain("md-meta-cut");
    expect(html.match(/data-tooltip-text=/g)).toHaveLength(1);
  });
  it("offers to clear the filter when nothing matches", () => {
    state.query = "zzz";
    expect(draw()).not.toContain("mdFilterClear");
    state.filter = { ...noFilter(), moods: ["Sad"] };
    expect(draw()).toContain("mdFilterClear");
  });
});
