import { readFileSync, readdirSync } from "node:fs";
import { beforeAll, expect, it, vi } from "vitest";

/** That the tab and the Builder really have the Library's filter: its buttons, its partials, and what redraws it. */
vi.mock("../src/ui/library-actions", () => ({ newInLibrary: async () => ({ type: "playlist", id: "new" }), deleteFromLibrary: vi.fn(), moveInLibrary: vi.fn(), playlistFromFolder: vi.fn(), renameInLibrary: vi.fn() }));
vi.mock("../src/library-sources", () => ({ libraryRoot: () => ({ id: "", kind: "folder", name: "", count: 0, children: [] }), tracksFor: () => [], sourceOf: () => "playlists", nodeFor: () => undefined, defaultSource: () => "playlists" }));

const made: any[] = [], hooks: Record<string, ((...args: any[]) => void)[]> = {};
class App {
  options = {}; rendered = true; element = undefined;
  constructor() { made.push(this); }
  render = vi.fn(async () => this);
  async _onFirstRender() {}
  _preSyncPartState() {}
  _syncPartState() {}
}
let Tab: any, builder: any, partials: string[];
beforeAll(async () => {
  const anything: any = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : anything), apply: () => anything, construct: () => ({}) });
  Object.assign(globalThis as any, {
    foundry: { applications: { api: { ApplicationV2: App, HandlebarsApplicationMixin: (c: any) => c }, ux: anything,
      handlebars: { loadTemplates: async (all: Record<string, string>) => { partials = Object.keys(all); } } }, utils: { debounce: (f: any) => f, deepClone: structuredClone } },
    Hooks: { on: (name: string, fn: any) => { (hooks[name] ??= []).push(fn); return 1; }, off() {}, callAll() {} },
    game: { user: { isGM: true }, settings: { get: () => false }, playlists: [], folders: [] },
    window: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, ui: {},
  });
  const { startBuilder } = await import("../src/ui/builder");
  Tab = (await import("../src/ui/playlist-tab")).createTabClass(App);
  startBuilder();
  builder = made[0];
  (await import("../src/ui/shared")).registerPartials();
});

it("gives both apps every filter button", async () => {
  const { FILTER_ACTIONS } = await import("../src/ui/filter-actions");
  expect(Object.keys(FILTER_ACTIONS)).toHaveLength(4);
  for (const c of [Tab, builder.constructor]) expect(Object.keys(c.DEFAULT_OPTIONS.actions)).toEqual(expect.arrayContaining(Object.keys(FILTER_ACTIONS)));
});

it("draws the Library again when track info changes, and keeps its preview buttons up to date", async () => {
  builder.refresh = vi.fn();
  for (const fn of hooks["musicDeck.trackInfo"]) fn();
  expect(builder.refresh).toHaveBeenCalledWith(["library", "libraryList"]);
  expect(hooks["musicDeck.preview"]).toHaveLength(1);

  const before = { info: hooks["musicDeck.trackInfo"].length, preview: hooks["musicDeck.preview"].length };
  const tab = new Tab(), listens: string[] = [];
  tab.element = { addEventListener: (type: string) => listens.push(type), querySelectorAll: () => [] };
  await tab._onFirstRender({}, {});
  for (const fn of hooks["musicDeck.trackInfo"].slice(before.info)) fn();
  expect(tab.render).toHaveBeenCalledWith({ parts: ["library", "libraryList"] });
  expect(hooks["musicDeck.preview"]).toHaveLength(before.preview + 1);
  expect(listens).toEqual(expect.arrayContaining(["input", "focusout"]));
});

it("keeps what's typed in both, and the filter's place", async () => {
  const tab = new Tab();
  for (const app of [tab, builder]) {
    const old = { value: "bard", selectionStart: 1, selectionEnd: 2 }, fresh = { value: "", setSelectionRange: vi.fn() }, state = {};
    const root = (input: any) => ({ querySelector: () => input });
    app.ui.query = "bard";
    (globalThis as any).document = { activeElement: old };
    app._preSyncPartState("library", root(fresh), root(old), state);
    expect(fresh.value).toBe("bard");
    (globalThis as any).document.activeElement = fresh;
    app._syncPartState("library", root(fresh), root(old), state);
    expect(fresh.setSelectionRange).toHaveBeenCalledWith(1, 2);
  }
  expect(tab._configureRenderParts({}).library.scrollable).toEqual([".md-filter-panel"]);

  const listens: string[] = [];
  for (const bind of ["syncVisibility", "bindKeys", "bindDrag", "bindResize", "bindScoreName", "bindLibName"]) builder[bind] = vi.fn();
  builder.element = { classList: { toggle() {} }, setAttribute() {}, addEventListener: (type: string) => listens.push(type) };
  await builder._onFirstRender({}, {});
  expect(listens).toEqual(["input", "focusout"]);
});

it("knows a row's artist from its moods, and one sound of a file from another, when the Builder gives focus back", async () => {
  const { focusKey } = await import("../src/ui/builder");
  const key = (kind: string, value: string, libSound: string) => focusKey({
    dataset: { action: "mdFilterBy", kind, value }, getAttribute: () => null, classList: { contains: () => false },
    closest: (sel: string) => (sel === "[data-path]" ? { dataset: { path: "a.mp3" } } : sel === "[data-lib-sound]" ? { dataset: { libSound } } : null),
  } as any);
  expect(new Set([key("artists", "Sad", "s1"), key("moods", "Sad", "s1"), key("moods", "Eerie", "s1"), key("moods", "Sad", "s2")]).size).toBe(4);
});

it("registers every partial the templates use", () => {
  const dir = new URL("../templates/", import.meta.url);
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(f => f.endsWith(".hbs"));
  // The shared ones all start with md-; a template defines its others itself.
  const used = new Set(files.flatMap(f => [...readFileSync(new URL(f, dir), "utf8").matchAll(/\{\{>\s*(md-[\w-]+)/g)].map(m => m[1])));
  expect([...used]).toEqual(expect.arrayContaining(["md-track-filter", "md-track-info"]));
  expect(partials).toEqual(expect.arrayContaining([...used]));
});

it("takes off the search and the filter for a new playlist, which they'd hide", async () => {
  Object.assign(builder.ui, { source: "playlists", query: "bard", filter: { moods: ["Sad"], artists: [], tags: [] } });
  await builder.newIn("playlist");
  expect(builder.ui).toMatchObject({ query: "", filter: { moods: [], artists: [], tags: [] } });
});
