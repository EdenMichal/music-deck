import { beforeAll, describe, expect, it, vi } from "vitest";

/** The scene editor's location and time: what it writes into the dialog, and its warning. */
vi.mock("../src/channels", () => ({ playlistFor: () => undefined, queueOf: () => [] }));

import { clashWarning, offeredLocations, placeHtml } from "../src/ui/scene-editor";
import type { SoundScene } from "../src/scenes";

/** Foundry's own escapeHTML, as `common/utils/helpers.mjs` has it. */
const escapeHTML = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

beforeAll(() => {
  (globalThis as any).foundry = { utils: { escapeHTML } };
});

describe("the scene editor's location and time", () => {
  /** Each choice of time, as [value, checked, tabindex]. */
  const choices = (html: string) => [...html.matchAll(/data-time="([a-z]*)" aria-checked="(true|false)" tabindex="(-?\d)"/g)].map(m => m.slice(1));

  it("has a Location field, the locations in use as chips, and a choice of Any time, Day or Night", () => {
    const html = placeHtml("Forest", "night", ["Forest", "Harbour"]);
    expect(html).toContain('name="location"');
    expect(html).toContain('value="Forest"');
    expect(html).toContain('<button type="button" class="md-ed-locchip" data-location="Forest">Forest</button><button type="button" class="md-ed-locchip" data-location="Harbour">Harbour</button>');
    expect(html).toContain('role="radiogroup" aria-label="Time of day"');
    expect(choices(html)).toEqual([["", "false", "-1"], ["day", "false", "-1"], ["night", "true", "0"]]);
    expect(html).toMatch(/fa-sun[^<]*<\/i> Day<\/button>/);
    expect(html).toMatch(/fa-moon[^<]*<\/i> Night<\/button>/);
  });

  it("opens no pop-up of the browser's: no select, no suggestion list, no autofill", () => {
    const html = placeHtml("Forest", "night", ["Forest", "Harbour"]);
    expect(html).not.toMatch(/<select|<datalist|<option| list=/);
    expect(html).toMatch(/<input name="location"[^>]* autocomplete="off"/);
  });

  it("keeps the choice off until a location is typed, with Any time chosen", () => {
    const empty = placeHtml(undefined, undefined, []);
    expect(empty.match(/class="md-ed-tm"[^>]* disabled>/g)).toHaveLength(3);
    expect(choices(empty)).toEqual([["", "true", "0"], ["day", "false", "-1"], ["night", "false", "-1"]]);
    expect(placeHtml("Forest", undefined, [])).not.toMatch(/class="md-ed-tm"[^>]* disabled/);
  });

  it("escapes a location in the field and in the chips", () => {
    const nasty = `"><img src=x onerror="alert('x')">&`;
    const html = placeHtml(nasty, "day", [nasty, "<b>Bold</b>"]);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain(`value="${escapeHTML(nasty)}"`);
    expect(html).toContain(`data-location="${escapeHTML("<b>Bold</b>")}">${escapeHTML("<b>Bold</b>")}</button>`);
    // Each attribute still closes where it should: the only tags are the ones the editor writes.
    expect(html.match(/<[a-z]+/g)).toEqual(["<div", "<label", "<input", "<div", "<button", "<button", "<div", "<span", "<span",
      "<button", "<button", "<i", "<button", "<i", "<p", "<i", "<span"]);
  });

  it("starts with the warning hidden and empty, to be filled in as plain text", () => {
    expect(placeHtml("Forest", "day", [])).toContain('<p class="md-ed-warn" role="status" hidden>');
  });
});

describe("the location chips offered for what is typed", () => {
  const inUse = ["Forest", "Fort Harbour", "Camp"];

  it("are every location in use while the field is empty", () => {
    expect(offeredLocations(inUse, "")).toEqual(inUse);
    expect(offeredLocations(inUse, "   ")).toEqual(inUse);
  });

  it("are the ones that contain the typed text, whatever its capitals and spaces", () => {
    expect(offeredLocations(inUse, "for")).toEqual(["Forest", "Fort Harbour"]);
    expect(offeredLocations(inUse, " HARB ")).toEqual(["Fort Harbour"]);
    expect(offeredLocations(inUse, "swamp")).toEqual([]);
  });

  it("leave out the location already in the field", () => {
    expect(offeredLocations(inUse, "forest")).toEqual([]);
    expect(offeredLocations(inUse, "Camp")).toEqual([]);
    expect(offeredLocations(["Fort", "Fort Harbour"], "fort")).toEqual(["Fort Harbour"]);
  });
});

describe("the warning when a location already has a scene at that time", () => {
  const all: SoundScene[] = [
    { id: "fd", name: "Forest Day", location: "Forest", time: "day", layers: [] },
    { id: "fn", name: "Forest Night", location: "Forest", time: "night", layers: [] },
    { id: "fr", name: "Forest River", location: "Forest", layers: [] },
  ];

  it("names the location, the time and the scene that has it", () => {
    expect(clashWarning(all, undefined, " forest ", "day"))
      .toBe("forest already has a Day scene, Forest Day. The first of the two in the list is the one that swaps in.");
    expect(clashWarning(all, "fd", "Forest", "night")).toContain("already has a Night scene, Forest Night.");
  });

  it("says nothing for the scene itself, for Any time, for no location and for a free place", () => {
    expect(clashWarning(all, "fd", "Forest", "day")).toBe("");
    expect(clashWarning(all, undefined, "Forest", "")).toBe("");
    expect(clashWarning(all, undefined, "", "day")).toBe("");
    expect(clashWarning(all, undefined, "Harbour", "day")).toBe("");
  });
});
