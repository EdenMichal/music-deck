import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../styles/music-deck.css", import.meta.url), "utf8");
/** What the stylesheet says for exactly this selector. */
const rule = (selector: string) => css.split("\n").find(line => line.startsWith(`${selector} {`)) ?? "";

describe("a long artist or tag in the Library's filter", () => {
  // Foundry's buttons centre what's in them, so text that doesn't fit loses its first letters as well as its last.
  it("wraps, so its start and its count are never cut off", () => {
    const chip = rule(".md-deck-view :is(.md-filter-on, .md-filter-kind) .md-chip");
    expect(chip).toContain("max-width: 100%");
    expect(chip).toContain("white-space: normal");
    expect(chip).toContain("overflow-wrap: anywhere");
    expect(chip).not.toContain("overflow: hidden");
  });
  it("keeps the count, and the ✕ of a filter that's on, at full size beside it", () => {
    expect(rule(".md-deck-view :is(.md-filter-on, .md-filter-kind) .md-chip > *")).toContain("flex: none");
  });
});
