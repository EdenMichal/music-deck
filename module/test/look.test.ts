import { readFileSync, readdirSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmDialog, dress, lookMenu, promptDialog } from "../src/ui/look";

afterEach(() => vi.unstubAllGlobals());

/** Foundry's DialogV2 as far as look.ts uses it: what each call was given. */
function dialogs(answer: unknown = true) {
  const calls: any[] = [];
  const ask = async (config: any) => { calls.push(config); return answer; };
  vi.stubGlobal("foundry", { applications: { api: { DialogV2: { confirm: ask, prompt: ask } } } });
  return calls;
}

describe("a yes or no question", () => {
  it("wears the look, always dark, with a verb on each button and no check mark or cross", async () => {
    const calls = dialogs();
    expect(await confirmDialog({ title: "Add tracks", content: "<p>Add all 40?</p>", yes: "Add 40 tracks", no: "Cancel" })).toBe(true);
    const [c] = calls;
    expect(c.classes).toEqual(expect.arrayContaining(["md-look", "md-pane", "themed", "theme-dark"]));
    expect([c.yes.label, c.no.label]).toEqual(["Add 40 tracks", "Cancel"]);
    // An empty icon, not a missing one: Foundry puts a check and a cross where none is given.
    expect([c.yes.icon, c.no.icon]).toEqual(["", ""]);
    expect([c.yes.default, c.no.default]).toEqual([true, false]);
    expect(c.yes.class).toBeUndefined();
  });

  it("makes keeping things the main button when the answer would delete something", async () => {
    const calls = dialogs();
    await confirmDialog({ title: "Delete score", content: "", yes: "Delete score", no: "Keep it", risky: true });
    expect([calls[0].yes.default, calls[0].no.default]).toEqual([false, true]);
    expect(calls[0].yes.class).toBe("md-risky");
  });

  it("is no when the dialog is closed", async () => {
    dialogs(null);
    expect(await confirmDialog({ title: "", content: "", yes: "Yes", no: "No" })).toBe(false);
  });
});

describe("a dialog with fields", () => {
  it("keeps its own classes and callback beside the look", async () => {
    const calls = dialogs("Forest");
    const callback = () => "Forest";
    expect(await promptDialog({ window: { title: "Rename" }, classes: ["md-scene-editor"], ok: { label: "Save", callback } })).toBe("Forest");
    expect(calls[0].classes).toEqual(expect.arrayContaining(["md-look", "md-pane", "md-scene-editor"]));
    expect(calls[0].ok).toEqual({ label: "Save", callback, icon: "" });
  });

  it("is the only way the module opens a dialog, so none misses the look", () => {
    const src = new URL("../src/", import.meta.url);
    const files = (readdirSync(src, { recursive: true }) as string[]).filter(f => f.endsWith(".ts") && !f.endsWith("look.ts") && !/ \d+\.ts$/.test(f));
    const direct = files.filter(f => /DialogV2\.(confirm|prompt|wait|input)|ContextMenu\.implementation/.test(readFileSync(new URL(f, src), "utf8")));
    expect(direct).toEqual([]);
  });
});

describe("a right-click menu", () => {
  it("takes the look as it's drawn", async () => {
    const seen: any[] = [];
    const added: string[] = [];
    class ContextMenu {
      element = { classList: { add: (...c: string[]) => added.push(...c) } };
      constructor(...args: any[]) { seen.push(this, args); }
      async _preRenderEntries() {}
    }
    vi.stubGlobal("foundry", { applications: { ux: { ContextMenu: { implementation: ContextMenu } } } });
    const root = {} as HTMLElement, items = [{ label: "Rename…" }];
    lookMenu(root, ".md-score", items);
    expect(seen[1].slice(0, 3)).toEqual([root, ".md-score", items]);
    expect(seen[1][3]).toMatchObject({ jQuery: false, fixed: true });
    await seen[0]._preRenderEntries({});
    expect(added).toEqual(["md-look", "md-menu"]);
  });
});

describe("the tab's own element", () => {
  const element = (...start: string[]) => {
    const set = new Set(start);
    return { set, el: { classList: { add: (...c: string[]) => c.forEach(x => set.add(x)), remove: (...c: string[]) => c.forEach(x => set.delete(x)), contains: (c: string) => set.has(c) } } as unknown as HTMLElement };
  };
  const foundryTheme = (theme: string) => vi.stubGlobal("game", { settings: { get: () => ({ colorScheme: { interface: theme } }) } });

  it("wears the look, dark, in the deck view", () => {
    const { el, set } = element("themed", "theme-light");
    dress(el, true, true);
    expect([...set].sort()).toEqual(["md-look", "md-pane", "theme-dark", "themed"]);
  });

  it("gets Foundry's own theme back in the classic view", () => {
    foundryTheme("light");
    const popout = element("md-look", "md-pane", "themed", "theme-dark");
    dress(popout.el, false, true);
    expect([...popout.set].sort()).toEqual(["theme-light", "themed"]);
    // A docked tab has no theme class of its own.
    const docked = element("md-look", "md-pane", "themed", "theme-dark");
    dress(docked.el, false, false);
    expect([...docked.set]).toEqual([]);
  });

  it("tells Foundry the deck view has its own theme, and takes that back in the classic view", () => {
    foundryTheme("light");
    const { el } = element(), classes = ["tab"];
    dress(el, true, true, classes);
    dress(el, true, true, classes);
    expect(classes).toEqual(["tab", "themed"]);
    dress(el, false, true, classes);
    expect(classes).toEqual(["tab"]);
  });

  it("is left alone in a classic view that never wore the look", () => {
    const { el, set } = element("themed", "theme-light");
    dress(el, false, true);
    expect([...set]).toEqual(["themed", "theme-light"]);
  });
});
