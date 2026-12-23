import { beforeAll, beforeEach, expect, it, vi } from "vitest";

/** Track info in the Builder's ⋯ menu: which tracks it opens for, where Save and next goes on, and focus after. */
const opened = vi.hoisted(() => ({ open: undefined as any, tracks: [] as any[] }));
vi.mock("../src/ui/track-info", async original => ({ ...(await original<typeof import("../src/ui/track-info")>()), openTrackInfo: (...args: any[]) => opened.open(...args) }));
vi.mock("../src/library-sources", () => ({ libraryRoot: () => undefined, tracksFor: () => opened.tracks, sourceOf: () => "files", nodeFor: () => ({ name: "Town" }), defaultSource: () => "files" }));

let builder: any;
beforeAll(async () => {
  const made: any[] = [];
  class App { constructor() { made.push(this); } render() {} async _preRender() {} }
  Object.assign(globalThis as any, {
    foundry: { applications: { api: { ApplicationV2: App, HandlebarsApplicationMixin: (c: any) => c } }, utils: { debounce: (f: any) => f } },
    Hooks: { on() {}, callAll() {} }, game: { user: { isGM: true }, settings: { get: () => false } },
    window: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {} }, document: { activeElement: null, body: {} },
  });
  (await import("../src/ui/builder")).startBuilder();
  builder = made[0];
});

const row = (dataset: any) => { const menu = { focus: vi.fn() }; return { dataset, menu, querySelector: () => menu } as any; };
const anchorIn = (r: any) => ({ closest: () => r }) as any;
const a = row({ path: "a.mp3", name: "A" }), b = row({ path: "b.mp3", name: "B", libSound: "s2" }), again = row({ path: "a.mp3", name: "A", libSound: "s3" }), none = row({ path: "", name: "No file" });
const listFocus = vi.fn();
const cue = row({ path: "a.mp3", name: "A" }), folder = row({ node: "files:town" });
beforeEach(() => {
  opened.open = vi.fn();
  (globalThis as any).document.activeElement = (globalThis as any).document.body;
  builder.element = { querySelector: () => ({ focus: listFocus }), querySelectorAll: (sel: string) => (sel.startsWith("button") ? [] : sel.endsWith("> li") ? [folder, a, cue, b, again, none] : sel.includes(":not(.md-lib-cue)") ? [a, b, again, none] : [a, cue, b, again, none]) };
});

it("opens a row's track, with the rows on screen and its own place among them", () => {
  const [item] = builder.infoItem(anchorIn(again), "");
  expect(item.label).toBe("Track info…");
  item.run();
  const [tracks, { list, at, back }] = opened.open.mock.calls[0];
  expect(tracks).toEqual([{ path: "a.mp3", name: "A", sound: "s3" }]);
  expect(list.map((t: any) => t.name)).toEqual(["A", "B", "A", "No file"]);
  expect(at).toBe(2);
  // After Save and next, the window that closes was on another row.
  back(list[1]);
  expect(b.menu.focus).toHaveBeenCalled();
  // The same file is on two rows: its own, not the first.
  back(list[2]);
  expect(again.menu.focus).toHaveBeenCalled();
  expect(a.menu.focus).not.toHaveBeenCalled();
  // The save took the row out of the filter: the list, so ⌘Z is still Music Deck's.
  back({ path: "gone.mp3", name: "", sound: "s9" });
  expect(listFocus).toHaveBeenCalled();
});

it("isn't offered for a track with no file, nor for a folder with none", () => {
  expect(builder.infoItem(anchorIn(none), "")).toEqual([]);
  opened.tracks = [];
  expect(builder.infoItem(anchorIn(null), "files:town")).toEqual([]);
});

it("opens every track of a folder, and says how many", () => {
  opened.tracks = [{ path: "a.mp3", name: "A" }, { path: "b.mp3", name: "B" }, { path: "a.mp3", name: "A" }];
  const [item] = builder.infoItem(anchorIn(null), "files:town");
  expect(item.label).toBe("Track info for all 2…");
  item.run();
  const [tracks, { title, back }] = opened.open.mock.calls[0];
  expect([tracks.length, title]).toEqual([2, "Town"]);
  back(tracks[0]);
  expect(folder.menu.focus).toHaveBeenCalled();
  opened.tracks = opened.tracks.slice(0, 1);
  expect(builder.infoItem(anchorIn(null), "files:town")[0].label).toBe("Track info…");
});

it("is in the menu of a file, a folder and a playlist's track, and leaves focus alone when it's somewhere else", () => {
  builder.openMenu = vi.fn();
  opened.tracks = [{ path: "a.mp3", name: "A" }];
  const menuOf = (r: any, node?: string) => {
    builder.libMenu({ closest: (sel: string) => (sel === "[data-node]" ? (node ? { dataset: { node } } : null) : node ? null : r) });
    return builder.openMenu.mock.lastCall[1].map((i: any) => i.label);
  };
  builder.libTargetOf = () => undefined;
  expect(menuOf(a)).toEqual(["Track info…"]);
  expect(menuOf(null, "files:town")).toEqual(["Track info…", "Make a playlist from this folder"]);
  builder.libTargetOf = () => ({ type: "track", id: "s", playlist: "p" });
  expect(menuOf(a)).toEqual(["Track info…", "Rename", "Move to…", "Delete"]);
  expect(menuOf(none)).toEqual(["Rename", "Move to…", "Delete"]);
  a.menu.focus.mockClear();
  (globalThis as any).document.activeElement = {};
  builder.focusMenuOf((r: any) => r === a);
  expect(a.menu.focus).not.toHaveBeenCalled();
});

it("gives focus to the list when the render after a save takes the row away, but not once the GM has left the Builder", async () => {
  const doc = (globalThis as any).document;
  // The row's button has focus as the render starts, and the render takes it off the page.
  const render = async (from: any, parts: string[]) => {
    doc.activeElement = from;
    await builder._preRender({}, {});
    doc.activeElement = doc.body;
    builder.restoreFocus(builder.element, parts);
  };
  const button = { dataset: {}, closest: () => null, getAttribute: () => null, classList: { contains: () => false } };
  Object.assign(builder.element, { contains: (x: any) => x === button });
  const close = () => { doc.activeElement = doc.body; builder.focusMenuOf((r: any) => r === a); listFocus.mockClear(); };
  close();
  await render(button, ["foot"]);
  expect(listFocus).not.toHaveBeenCalled();
  await render(button, ["library", "libraryList"]);
  await render(button, ["library", "libraryList"]);
  expect(listFocus).toHaveBeenCalledTimes(1);
  close();
  await render(doc.body, ["library", "libraryList"]);
  expect(listFocus).not.toHaveBeenCalled();
});
