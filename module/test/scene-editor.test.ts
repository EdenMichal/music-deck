import { beforeAll, describe, expect, it, vi } from "vitest";

/** The scene editor's location and time: what it writes into the dialog, and its warning. */
vi.mock("../src/channels", () => ({ playlistFor: () => undefined, queueOf: () => [] }));

import { clashWarning, placeHtml } from "../src/ui/scene-editor";
import type { SoundScene } from "../src/scenes";

/** Foundry's own escapeHTML, as `common/utils/helpers.mjs` has it. */
const escapeHTML = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

beforeAll(() => {
  (globalThis as any).foundry = { utils: { escapeHTML } };
});

describe("the scene editor's location and time", () => {
  it("has a Location field and a choice of Any time, Day or Night", () => {
    const html = placeHtml("Forest", "night", ["Forest", "Harbour"], "locs");
    expect(html).toContain('name="location"');
    expect(html).toContain('value="Forest"');
    expect(html).toContain('list="locs"');
    expect(html).toContain('<datalist id="locs"><option value="Forest"></option><option value="Harbour"></option></datalist>');
    expect(html).toMatch(/<option value="">Any time<\/option><option value="day">Day<\/option><option value="night" selected>Night<\/option>/);
    expect(html).toContain('aria-label="Time of day"');
  });

  it("keeps the choice off until a location is typed, with Any time chosen", () => {
    const empty = placeHtml(undefined, undefined, [], "locs");
    expect(empty).toMatch(/<select name="time"[^>]* disabled/);
    expect(empty).toContain('<option value="" selected>Any time</option>');
    expect(placeHtml("Forest", undefined, [], "locs")).not.toMatch(/<select name="time"[^>]* disabled/);
  });

  it("escapes a location in the field and in the suggestions", () => {
    const nasty = `"><img src=x onerror="alert('x')">&`;
    const html = placeHtml(nasty, "day", [nasty, "<b>Bold</b>"], "locs");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain(`value="${escapeHTML(nasty)}"`);
    expect(html).toContain(`<option value="${escapeHTML("<b>Bold</b>")}"></option>`);
    // Each attribute still closes where it should: the only tags are the ones the editor writes.
    expect(html.match(/<[a-z]+/g)).toEqual(["<div", "<label", "<input", "<datalist", "<option", "<option", "<select", "<option", "<option", "<option", "<p", "<i", "<span"]);
  });

  it("starts with the warning hidden and empty, to be filled in as plain text", () => {
    expect(placeHtml("Forest", "day", [], "locs")).toContain('<p class="md-ed-warn" role="status" hidden>');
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
