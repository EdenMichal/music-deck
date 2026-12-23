import { describe, expect, it } from "vitest";
import { addFilter, filterOptions, isFilterKind, isFiltering, matchesFilter, noFilter, searchText, toggleFilter } from "../src/track-filter";

const sad = { artist: "Bardify", source: "https://example.com/bard", moods: ["Sad"], tags: ["city"] };
const eerie = { artist: "Travis Savoie", moods: ["Eerie", "Dark"] };

describe("the filter", () => {
  it("lets everything through when it's empty", () => {
    expect(isFiltering(noFilter())).toBe(false);
    expect(matchesFilter(undefined, noFilter())).toBe(true);
  });
  it("takes either of two values of one kind", () => {
    const f = { ...noFilter(), moods: ["Sad", "Eerie"] };
    expect([sad, eerie, undefined].map(i => matchesFilter(i, f))).toEqual([true, true, false]);
  });
  it("needs every kind to match", () => {
    const f = { ...noFilter(), moods: ["Sad", "Eerie"], artists: ["bardify"] };
    expect([sad, eerie].map(i => matchesFilter(i, f))).toEqual([true, false]);
  });
  it("changes one value and leaves the others alone", () => {
    let f = toggleFilter(toggleFilter(noFilter(), "artists", "Bardify"), "tags", "city");
    expect(isFiltering(f)).toBe(true);
    f = toggleFilter(f, "tags", "inn");
    expect(f).toEqual({ moods: [], artists: ["Bardify"], tags: ["city", "inn"] });
    expect(toggleFilter(f, "tags", "CITY")).toEqual({ moods: [], artists: ["Bardify"], tags: ["inn"] });
    expect([isFilterKind("tags"), isFilterKind("source"), isFilterKind(undefined)]).toEqual([true, false, false]);
  });
  it("turns a value on and off whatever its case, and a row's click only turns it on", () => {
    const on = toggleFilter(noFilter(), "tags", "city");
    expect(on.tags).toEqual(["city"]);
    expect(toggleFilter(on, "tags", "City").tags).toEqual([]);
    expect(addFilter(on, "tags", "City")).toBe(on);
  });
});

describe("filterOptions", () => {
  const moods = ["Sad", "Eerie", "Dark"];
  it("lists what the tracks have, with counts, moods in their own order", () => {
    const sections = filterOptions([sad, eerie, { moods: ["dark"] }, undefined], { ...noFilter(), moods: ["Dark"] }, moods);
    expect(sections.map(s => [s.name, s.options.map(o => [o.value, o.count, o.on])])).toEqual([
      ["Mood", [["Sad", 1, false], ["Eerie", 1, false], ["Dark", 2, true]]],
      ["Artist", [["Bardify", 1, false], ["Travis Savoie", 1, false]]],
      ["Tags", [["city", 1, false]]],
    ]);
  });
  it("puts your own moods after the known ones, sorts the rest by name, and ignores case for what is on", () => {
    const tracks = [{ artist: "Zed", moods: ["Airy", "Dark"], tags: ["inn", "city"] }, { artist: "Bardify", moods: ["Sad"] }];
    const sections = filterOptions(tracks, { ...noFilter(), artists: ["ZED"] }, moods);
    expect(sections.map(s => s.options.map(o => o.value))).toEqual([["Sad", "Dark", "Airy"], ["Bardify", "Zed"], ["city", "inn"]]);
    expect(sections[1].options.map(o => o.on)).toEqual([false, true]);
  });
  it("keeps a value that's on when no track here has it, and leaves out a kind with nothing", () => {
    const sections = filterOptions([undefined], { ...noFilter(), tags: ["inn"] }, moods);
    expect(sections.map(s => s.options)).toEqual([[{ kind: "tags", value: "inn", count: 0, on: true }]]);
  });
});

it("search looks in the artist, the source, the moods and the tags", () => {
  expect(searchText(sad)).toBe("Bardify https://example.com/bard Sad city");
  expect(searchText(undefined)).toBe("");
});
