import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { noFilter } from "../src/track-filter";
import { FILTER_ACTIONS } from "../src/ui/filter-actions";
import { bindLibrary, keepCaret, keepSearch, syncPreview } from "../src/ui/library-view";

vi.mock("../src/library", async original => ({ ...(await original<typeof import("../src/library")>()), previewingPath: () => "b.mp3" }));

/** What the tab's and the Builder's Library do with typing and focus when something draws them again. */
const doc = { activeElement: null as any, body: { tagName: "BODY" } };
beforeEach(() => { (globalThis as any).document = doc; doc.activeElement = doc.body; vi.useFakeTimers(); });
afterEach(() => { delete (globalThis as any).document; vi.useRealTimers(); });

const app = () => ({ ui: { query: "", filter: noFilter() }, render: vi.fn(), element: null }) as any;
const listeners = () => {
  const on: Record<string, (e: any) => void> = {};
  return { on, addEventListener: (type: string, fn: (e: any) => void) => { on[type] = fn; } } as any;
};

describe("typing in the search", () => {
  it("is kept at once, and the list follows when typing pauses", () => {
    const a = app(), el = listeners();
    bindLibrary(a, el);
    const type = (value: string, search = true) => el.on.input({ target: { value, matches: () => search } });
    type("bar"); type("bard");
    expect(a.ui.query).toBe("bard");
    expect(a.render).not.toHaveBeenCalled();
    vi.advanceTimersByTime(150);
    expect(a.render.mock.calls).toEqual([[{ parts: ["libraryList"] }]]);
    type("a name", false);
    expect(a.ui.query).toBe("bard");
  });

  const field = (value: string) => ({ value, selectionStart: 2, selectionEnd: 3, setSelectionRange: vi.fn() });
  const root = (input: any) => ({ querySelector: () => input }) as any;
  it("keeps the text and the caret when another GM's save draws the field again", () => {
    const old = field("bard"), fresh = field("bar"), state = {};
    doc.activeElement = old;
    keepSearch("bard", root(fresh), root(old), state);
    expect(fresh.value).toBe("bard");
    doc.activeElement = fresh;
    keepCaret(state);
    expect(fresh.setSelectionRange).toHaveBeenCalledWith(2, 3);
  });
  it("lets the field be emptied by opening a folder, and leaves it alone without focus", () => {
    const old = field("bard"), fresh = field("");
    doc.activeElement = old;
    keepSearch("", root(fresh), root(old), {});
    expect(fresh.value).toBe("");
    doc.activeElement = doc.body;
    const state = {};
    keepSearch("bard", root(fresh), root(old), state);
    keepCaret(state);
    expect(fresh.value).toBe("");
    expect(fresh.setSelectionRange).not.toHaveBeenCalled();
  });
  it("shows a cut-off line from its start again once focus has left it", () => {
    const el = listeners();
    bindLibrary(app(), el);
    const cut = { scrollLeft: 80, contains: (x: any) => x === "next" };
    el.on.focusout({ target: { closest: () => cut }, relatedTarget: "next" });
    expect(cut.scrollLeft).toBe(80);
    el.on.focusout({ target: { closest: () => cut }, relatedTarget: null });
    expect(cut.scrollLeft).toBe(0);
  });
});

describe("focus after a filter button", () => {
  const button = (kind: string, value: string, path?: string, libSound?: string) => {
    const b: any = { dataset: { kind, value }, closest: () => (path ? { dataset: { path, libSound } } : null), focus: vi.fn() };
    return b;
  };
  /** Press `b` by keyboard: the render takes it away, and with it the focus. */
  const press = async (action: string, b: any, after: any[]) => {
    const a = app(), open = button("", "");
    a.element = { querySelector: () => open, querySelectorAll: () => after };
    a.render = vi.fn(async () => { doc.activeElement = doc.body; });
    doc.activeElement = b;
    await FILTER_ACTIONS[action](a, b);
    return open;
  };
  it("goes to the Filter button when a chip or Clear filters is gone", async () => {
    expect((await press("mdFilterToggle", button("moods", "Sad"), [])).focus).toHaveBeenCalled();
    expect((await press("mdFilterClear", button("", ""), [])).focus).toHaveBeenCalled();
  });
  it("goes back to the same mood on the same row", async () => {
    const other = button("moods", "Sad", "b.mp3"), same = button("moods", "Sad", "a.mp3");
    const open = await press("mdFilterBy", button("moods", "Sad", "a.mp3"), [other, button("artists", "Sad", "a.mp3"), same]);
    expect(same.focus).toHaveBeenCalled();
    expect(open.focus).not.toHaveBeenCalled();
  });
  it("tells two playlists' sounds of one file apart", async () => {
    const first = button("moods", "Sad", "a.mp3", "s1"), second = button("moods", "Sad", "a.mp3", "s2");
    await press("mdFilterBy", button("moods", "Sad", "a.mp3", "s2"), [first, second]);
    expect(first.focus).not.toHaveBeenCalled();
    expect(second.focus).toHaveBeenCalled();
  });
  it("stays where it is when the render kept it, or when it wasn't on the button", async () => {
    const a = app(), b = button("moods", "Sad"), open = button("", "");
    a.element = { querySelector: () => open, querySelectorAll: () => [] };
    doc.activeElement = b;
    await FILTER_ACTIONS.mdFilterToggle(a, b);
    doc.activeElement = doc.body;
    await FILTER_ACTIONS.mdFilterToggle(a, b);
    expect(open.focus).not.toHaveBeenCalled();
  });
});

it("sets every row's preview button to what's playing", () => {
  const row = (path: string, on: boolean) => {
    const icon: any = {}, classes = new Set(on ? ["on"] : []), attributes: Record<string, string> = {};
    const ear = { icon, attributes, dataset: {} as any, setAttribute: (k: string, v: string) => { attributes[k] = v; }, querySelector: () => icon,
      classList: { contains: (c: string) => classes.has(c), toggle: (c: string, to: boolean) => { if (to) classes.add(c); else classes.delete(c); } } };
    return { ear, classes, dataset: { path, name: path }, querySelector: () => ear };
  };
  const was = row("a.mp3", true), now = row("b.mp3", false), other = row("c.mp3", false);
  syncPreview({ querySelectorAll: () => [was, now, other] } as any);
  expect([was, now, other].map(r => r.classes.has("on"))).toEqual([false, true, false]);
  expect(now.ear).toMatchObject({ attributes: { "aria-pressed": "true", "aria-label": "Stop preview of b.mp3" }, dataset: { tooltip: "Stop preview" }, icon: { className: "fa-solid fa-stop" } });
  expect(was.ear).toMatchObject({ attributes: { "aria-pressed": "false" }, icon: { className: "fa-solid fa-headphones" } });
  expect(other.ear.attributes).toEqual({});
});
