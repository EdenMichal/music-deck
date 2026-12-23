import { readFileSync } from "node:fs";
import Handlebars from "handlebars";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ info: {} as Record<string, any>, save: undefined as any, load: undefined as any }));
vi.mock("../src/track-info-store", () => ({
  INFO_HOOK: "musicDeck.trackInfo", InfoError: class extends Error {}, infoFor: (path: string) => store.info[path],
  infoVocabulary: () => ({ artists: ["Bardify"], moods: ["Sad", "Dark"], tags: ["city"] }), saveInfo: (...args: any[]) => store.save(...args), loadInfo: () => store.load(),
}));

import { PREVIEW_HOOK, previewingPath, togglePreview } from "../src/library";
import { summarize } from "../src/track-info";
import { history } from "../src/ui/shared";
import { editFrom, infoHtml, nextIn, openTrackInfo, pickHtml, suggestionsFor, uniqueTracks, type InfoForm } from "../src/ui/track-info";

const escapeHTML = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
beforeAll(() => { Object.assign(globalThis as any, { foundry: { utils: { escapeHTML } }, Hooks: { callAll() {} } }); });

const known = { artists: ["Bardify"], moods: ["Sad", "Dark"], tags: ["city"] };
const untouched = { start: "", value: "", cleared: false };
const form = (over: Partial<InfoForm>): InfoForm => ({ artist: untouched, source: untouched, picks: [], ...over });

describe("editFrom", () => {
  it("is empty when nothing was touched, however mixed the tracks are", () => {
    const edit = editFrom(form({ artist: { start: "Bardify", value: "Bardify", cleared: false }, picks: [
      { kind: "moods", value: "Sad", start: "all", pressed: "true" }, { kind: "moods", value: "Dark", start: "some", pressed: "mixed" }, { kind: "tags", value: "city", start: "none", pressed: "false" },
    ] }));
    expect(edit).toEqual({ addMoods: [], removeMoods: [], addTags: [], removeTags: [] });
  });
  it("has what was typed, emptied and cleared", () => {
    expect(editFrom(form({ artist: { start: "", value: " Bardify ", cleared: false } })).artist).toBe("Bardify");
    expect(editFrom(form({ artist: { start: "Bardify", value: " ", cleared: false } })).artist).toBeNull();
    expect(editFrom(form({ source: { start: "", value: "", cleared: true } })).source).toBeNull();
    // Cleared, then typed over: what was typed.
    expect(editFrom(form({ source: { start: "", value: "New", cleared: true } })).source).toBe("New");
  });
  it("gives a mood some had to all of them, or takes it from all", () => {
    const pick = (pressed: string) => editFrom(form({ picks: [{ kind: "moods", value: "Dark", start: "some", pressed }] }));
    expect(pick("true").addMoods).toEqual(["Dark"]);
    expect(pick("false").removeMoods).toEqual(["Dark"]);
  });
});

describe("the window", () => {
  it("shows Varies and Clear where the tracks differ, and says which moods only some have", () => {
    const html = infoHtml("Vibe Music", 2, summarize([{ artist: "Bardify", moods: ["Sad"] }, { moods: ["Sad", "Dark"] }], known));
    expect(html).toContain("<span>2 tracks</span>");
    expect(html).toContain(`placeholder="Varies"`);
    expect(html.match(/data-clear=/g)).toHaveLength(1);
    expect(html).toContain(`data-value="Sad" data-start="all" aria-pressed="true"`);
    expect(html).toContain(`data-value="Dark" data-start="some" aria-pressed="mixed"`);
    expect(html.match(/\(some\)/g)).toHaveLength(1);
    expect(html).not.toContain("md-info-hear");
  });
  it("escapes names and values", () => {
    const html = infoHtml(`<b>"x"</b>`, 1, summarize([{ artist: `"><img>`, tags: ["<i>"] }], known));
    expect(html).not.toMatch(/<b>|<img>|<i>/);
    expect(pickHtml("tags", `a"b`, "none")).toContain(`data-value="a&quot;b"`);
  });
  it("says that track info isn't private", () => expect(infoHtml("x", 1, summarize([undefined], known))).toContain("keep private notes out of it"));
});

it("suggests values in use that go with what is typed", () => {
  expect(suggestionsFor("bar", ["Bardify", "Barry", "Zed"])).toEqual(["Bardify", "Barry"]);
  expect(suggestionsFor("bar", ["Bardify", "Barry"], ["bardify"])).toEqual(["Barry"]);
  expect(suggestionsFor("bardify", ["Bardify"])).toEqual([]);
  expect(suggestionsFor(" ", ["Bardify"])).toEqual([]);
});

it("takes each file once, however its path is written, and skips a sound with no file", () => {
  const tracks = [{ path: "music/A%20B.mp3", name: "1" }, { path: "music/A B.mp3", name: "2" }, { path: null as any, name: "3" }];
  expect(uniqueTracks(tracks).map(t => t.name)).toEqual(["1"]);
});

it("goes on to the next other file in the list, from the row it was opened on", () => {
  const list = ["a", "b", "a", null, "a", "c"].map(p => ({ path: p as any, name: "" }));
  expect(nextIn(list, 0)).toBe(1);
  expect(nextIn(list, 2)).toBe(5);
  expect(nextIn(list, 5)).toBe(-1);
  expect(nextIn([], -1)).toBe(-1);
});

/** Just enough of a page for the open window: its fields, its moods and tags, and Foundry's dialog around them. */
class Page {
  picks: any[] = [];
  handlers: Record<string, (e: any) => void> = {};
  body = { inert: false };
  hear: any = { attributes: {} as any, span: {}, icon: {}, setAttribute(k: string, v: string) { this.attributes[k] = v; }, querySelector(s: string) { return s === "i" ? this.icon : this.span; }, addEventListener(_: string, fn: () => void) { this.click = fn; } };
  inputs: Record<string, any>;
  constructor(public html: string) {
    const input = (name: string, dataset: any) => ({ name, value: dataset.start ?? "", dataset, focus: vi.fn() });
    const start = (name: string) => new RegExp(`name="${name}"[^>]*?data-start="([^"]*)"`).exec(html)![1];
    this.inputs = { artist: input("artist", { start: start("artist") }), source: input("source", { start: start("source") }), moods: input("", { add: "moods" }), tags: input("", { add: "tags" }) };
    this.add(html);
  }
  add(html: string) {
    for (const [, kind, value, start, pressed] of html.matchAll(/md-info-pick" data-kind="(\w+)" data-value="([^"]*)" data-start="(\w+)" aria-pressed="(\w+)"/g)) {
      this.picks.push({ dataset: { kind, value, start }, pressed, getAttribute(this: any) { return this.pressed; }, setAttribute(this: any, _: string, v: string) { this.pressed = v; }, matches: (s: string) => s === ".md-info-pick" });
    }
  }
  addEventListener(type: string, fn: (e: any) => void) { this.handlers[type] = fn; }
  querySelector(sel: string): any {
    if (sel === ".dialog-content") return Object.assign(this.body, { querySelector: this.querySelector.bind(this), querySelectorAll: this.querySelectorAll.bind(this), addEventListener: this.addEventListener.bind(this) });
    if (sel === ".md-info-hear") return this.html.includes("md-info-hear") ? this.hear : null;
    if (sel.startsWith("[data-picks")) return { insertAdjacentHTML: (_: string, html: string) => this.add(html) };
    if (sel.startsWith("[data-suggest")) return {};
    return this.inputs[/(artist|source|moods|tags)/.exec(sel)![1]];
  }
  querySelectorAll(sel: string): any[] {
    if (sel === "input") return Object.values(this.inputs);
    if (sel === "[data-add]") return [this.inputs.moods, this.inputs.tags];
    return this.picks.filter(p => !sel.includes("data-kind") || sel.includes(p.dataset.kind));
  }
  press(value: string) { this.handlers.click({ target: { closest: () => this.picks.find(p => p.dataset.value === value) } }); }
  enter(input: any) { const e = { key: "Enter", target: input, preventDefault: vi.fn() }; this.handlers.keydown(e); return e; }
}

describe("the open window", () => {
  const hooks = new Set<() => void>(), dialogs: any[] = [], errors: string[] = [], infos: string[] = [];
  const list = ["a", "b", "c"].map(n => ({ path: `music/${n}.mp3`, name: n }));
  const now = () => dialogs.at(-1);
  beforeEach(() => {
    hooks.clear(); dialogs.length = 0; errors.length = 0; infos.length = 0;
    store.info = { "music/a.mp3": { artist: "Bardify", moods: ["Sad"], tags: ["city"] } };
    store.load = vi.fn(async () => {});
    store.save = vi.fn(async () => ({ undo: async () => true, redo: async () => true }));
    class DialogV2 {
      rendered = false; position = { left: 5, top: 6 }; page: Page; on: Record<string, () => void> = {};
      constructor(public options: any) { this.page = new Page(options.content); dialogs.push(this); }
      get element() { return this.page; }
      addEventListener(type: string, fn: () => void) { this.on[type] = fn; }
      async render() { this.rendered = true; this.on.render(); }
      async close() { if (this.rendered) { this.rendered = false; this.on.close(); } }
    }
    Object.assign(globalThis as any, {
      foundry: { utils: { escapeHTML }, applications: { api: { DialogV2 } }, audio: { AudioHelper: { play: async () => ({ stop() {}, addEventListener() {} }) } } },
      Hooks: { on: (name: string, fn: () => void) => { if (name === PREVIEW_HOOK) hooks.add(fn); return fn; }, off: (_: string, fn: any) => hooks.delete(fn), callAll: (name: string) => { if (name === PREVIEW_HOOK) for (const fn of hooks) fn(); } },
      game: { user: { isGM: true, id: "gm" }, users: { activeGM: { isSelf: true } } },
      ui: { notifications: { info: (m: string) => infos.push(m), error: (m: string) => errors.push(m), warn: (m: string) => errors.push(m) } },
      document: { activeElement: null, body: {} },
    });
  });

  it("saves what was picked and typed, as one step in the history", async () => {
    await openTrackInfo([list[0]]);
    const { page, options } = now();
    page.press("Dark"); page.press("Sad");
    page.inputs.source.value = "https://example.com";
    page.inputs.tags.value = "half typed";
    await options.submit("save");
    expect(store.save).toHaveBeenCalledWith(["music/a.mp3"], { source: "https://example.com", addMoods: ["Dark"], removeMoods: ["Sad"], addTags: ["half typed"], removeTags: [] });
    expect(history.nextUndo).toMatchObject({ label: "the info of “a”" });
    expect(now().rendered).toBe(false);
    // Foundry would close it before knowing whether the save went through.
    expect(options.form.closeOnSubmit).toBe(false);
  });
  it("adds a mood on Enter instead of saving, and presses the one that's listed", async () => {
    await openTrackInfo([list[0]]);
    const { page } = now(), count = page.picks.length;
    page.inputs.moods.value = "dark";
    expect(page.enter(page.inputs.moods).preventDefault).toHaveBeenCalled();
    expect(page.picks).toHaveLength(count);
    expect(page.picks.find((p: any) => p.dataset.value === "Dark").pressed).toBe("true");
    expect(page.enter(page.inputs.artist).preventDefault).not.toHaveBeenCalled();
  });
  it("corrects a tag's capitals: switched off, then typed again", async () => {
    await openTrackInfo([list[0]]);
    const { page, options } = now();
    page.press("city");
    page.inputs.tags.value = "City";
    page.enter(page.inputs.tags);
    await options.submit("save");
    expect(store.save.mock.calls[0][1]).toMatchObject({ addTags: ["City"], removeTags: ["city"] });
  });
  it("clears a field that varies only when Clear was pressed", async () => {
    await openTrackInfo(list, { title: "Town" });
    const { page, options } = now();
    page.handlers.click({ target: { closest: () => ({ matches: () => false, dataset: { clear: "artist" } }) } });
    await options.submit("save");
    expect(store.save).toHaveBeenCalledWith(list.map(t => t.path), { artist: null, addMoods: [], removeMoods: [], addTags: [], removeTags: [] });
    expect(history.nextUndo).toMatchObject({ label: "the info of “Town” (3 tracks)" });
  });
  it("names a folder's only track by its own name", async () => {
    await openTrackInfo([list[0]], { title: "Town" });
    expect(now().options.content).toContain("<strong>a</strong>");
  });
  it("stays open, with its fields locked only while it saves, when the save fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await openTrackInfo([list[0]], { list, at: 0 });
    const { page, options } = now(), steps = history.nextUndo;
    let locked = false;
    store.save = async () => { locked = page.body.inert; throw new Error("no"); };
    const field = { focus: vi.fn() }, doc = (globalThis as any).document;
    const fail = async (then: any) => {
      page.inputs.artist.value = "New";
      doc.activeElement = field;
      const saving = options.submit("next");
      doc.activeElement = then;
      await saving;
      await new Promise(r => setTimeout(r));
    };
    // The GM went on to type somewhere else meanwhile: focus stays there.
    await fail({});
    expect(field.focus).not.toHaveBeenCalled();
    await fail(doc.body);
    expect(locked).toBe(true);
    expect(errors[0]).toMatch(/couldn't save/);
    expect(now().rendered).toBe(true);
    expect(dialogs).toHaveLength(1);
    expect(page.body.inert).toBe(false);
    expect(field.focus).toHaveBeenCalled();
    expect(history.nextUndo).toBe(steps);
  });
  it("goes on to the next track after Save and next, then has none to go to, and gives focus back once", async () => {
    const back = vi.fn();
    await openTrackInfo([list[1]], { list, at: 1, back });
    await now().options.submit("next");
    expect(dialogs).toHaveLength(2);
    expect(now().options).toMatchObject({ position: { left: 5, top: 6 }, buttons: [{ action: "save" }] });
    expect(now().options.content).toContain("<strong>c</strong>");
    expect(back).not.toHaveBeenCalled();
    await now().close();
    expect(back.mock.calls).toEqual([[list[2]]]);
    // Read once, when the first one opened.
    expect(store.load).toHaveBeenCalledTimes(1);
  });
  it("reads the file before it shows anything, so nothing is saved over an artist the GM never saw", async () => {
    store.info = {};
    store.load = async () => { store.info = { "music/a.mp3": { artist: "Real" } }; };
    await openTrackInfo([list[0]]);
    expect(now().page.inputs.artist.value).toBe("Real");
  });
  it("says why and doesn't open when the file can't be read", async () => {
    const { InfoError } = await import("../src/track-info-store");
    store.load = async () => { throw new InfoError("Foundry didn't answer."); };
    await openTrackInfo([list[0]]);
    expect(dialogs).toHaveLength(0);
    expect(errors).toEqual(["Music Deck couldn't read the track info: Foundry didn't answer."]);
  });
  it("opens once when asked twice while it reads, for the last one asked for", async () => {
    const waiting: (() => void)[] = [];
    store.load = () => new Promise<void>(r => { waiting.push(r); });
    const both = [openTrackInfo([list[0]]), openTrackInfo([list[1]])];
    for (const go of waiting) go();
    await Promise.all(both);
    expect(dialogs).toHaveLength(1);
    expect(now().options.content).toContain("<strong>b</strong>");
  });
  it("leaves focus in a field the GM is typing in by then, and says when the wait is long", async () => {
    vi.useFakeTimers();
    try {
      let go!: () => void;
      store.load = () => new Promise<void>(r => { go = r; });
      const opening = openTrackInfo([list[0]]);
      await vi.advanceTimersByTimeAsync(600);
      expect(infos).toEqual(["Music Deck is reading the track info…"]);
      const search = { focus: vi.fn(), matches: (s: string) => s.includes("input") };
      (globalThis as any).document.activeElement = search;
      go();
      await opening;
      await vi.advanceTimersByTimeAsync(0);
      expect(now().rendered).toBe(true);
      expect(search.focus).toHaveBeenCalled();
      store.load = async () => {};
      await openTrackInfo([list[0]]);
      await vi.advanceTimersByTimeAsync(600);
      expect(infos).toHaveLength(1);
    } finally { vi.useRealTimers(); }
  });
  it("doesn't open the next one when it was closed while saving", async () => {
    await openTrackInfo([list[0]], { list, at: 0 });
    const first = now();
    first.page.inputs.artist.value = "New";
    store.save = async () => { await first.close(); return undefined; };
    await first.options.submit("next");
    expect(dialogs).toHaveLength(1);
  });
  it("shows a preview wherever it was started, and on closing stops only its own", async () => {
    await togglePreview("music/a.mp3");
    await openTrackInfo([list[0]]);
    expect(now().page.hear.span.textContent).toBe("Stop preview");
    await now().close();
    expect(previewingPath()).toBe("music/a.mp3");
    expect(hooks.size).toBe(0);
    await togglePreview("music/a.mp3");
    await openTrackInfo([list[0]]);
    now().page.hear.click();
    expect(now().page.hear.attributes["aria-pressed"]).toBe("true");
    await now().close();
    expect(previewingPath()).toBeUndefined();
  });
  it("gives each window its own field ids, for the labels", async () => {
    await openTrackInfo([list[0]]); await openTrackInfo([list[1]]);
    const ids = dialogs.map(d => /<label for="([^"]+)">Artist/.exec(d.options.content)![1]);
    expect(new Set(ids).size).toBe(2);
    for (const [i, id] of ids.entries()) expect(dialogs[i].options.content).toContain(`<input id="${id}"`);
  });
  it("opens only for the active GM, and not for nothing", async () => {
    await openTrackInfo([]);
    (globalThis as any).game.users.activeGM = { isSelf: false, name: "Other" };
    await openTrackInfo([list[0]]);
    expect(dialogs).toHaveLength(0);
  });
});

describe("the ⋯ button on a Library row", () => {
  const draw = (row: object) => {
    const hb = Handlebars.create();
    hb.registerPartial("md-track-info", "");
    return hb.compile(readFileSync(new URL("../templates/builder-library-list.hbs", import.meta.url), "utf8"))({ folders: [], rows: [{ name: "x", duration: "", cueRows: [], ...row }] });
  };
  it("is on every track, and says what its menu has", async () => {
    expect(draw({ path: "a.mp3", soundId: "s", playlistId: "p" })).toMatch(/mdbLibMenu[^>]*Track info, rename, move or delete/);
    expect(draw({ path: null, soundId: "s", playlistId: "p" })).toMatch(/mdbLibMenu[^>]*data-tooltip="Rename, move or delete"/);
    expect(draw({ path: "a.mp3" })).toMatch(/mdbLibMenu[^>]*data-tooltip="Track info"/);
    expect(draw({ path: "a.mp3", cueRows: [{ id: "c", n: 1, name: "Cue" }] }).match(/mdbLibMenu/g)).toHaveLength(1);
  });
});
