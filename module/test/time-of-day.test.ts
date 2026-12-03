import { describe, expect, it } from "vitest";
import { clashOf, cleanLocation, crossed, isTime, locationKey, locationsOf, otherTime, partnerOf, readTime, sideOf, type Placed } from "../src/time-of-day";

describe("the stored time of day", () => {
  it("is Day until it's first set, and when it can't be read", () => {
    expect(readTime(undefined)).toBe("day");
    expect(readTime("dusk")).toBe("day");
    expect(readTime({ time: "night" })).toBe("day");
    expect(readTime("night")).toBe("night");
    expect(readTime("day")).toBe("day");
  });

  it("knows a time from anything else, and the other one", () => {
    expect([isTime("day"), isTime("night"), isTime("Day"), isTime(""), isTime(undefined)]).toEqual([true, true, false, false, false]);
    expect([otherTime("day"), otherTime("night")]).toEqual(["night", "day"]);
  });
});

describe("a location's key", () => {
  it("makes Forest, forest and Forest with spaces round it one place", () => {
    expect(locationKey("Forest")).toBe("forest");
    expect(locationKey("forest")).toBe("forest");
    expect(locationKey("  Forest ")).toBe("forest");
  });

  it("runs the spaces inside together", () => {
    expect(locationKey("Old   Forest")).toBe(locationKey("old forest"));
    expect(locationKey("Old\tForest")).toBe("old forest");
  });

  it("keeps two places apart", () => {
    expect(locationKey("Forest")).not.toBe(locationKey("Forest Road"));
    expect(locationKey("Oldforest")).not.toBe(locationKey("Old forest"));
  });

  it("is nothing for no location", () => {
    expect([locationKey(""), locationKey("   "), locationKey(undefined), locationKey(null), locationKey(7)]).toEqual(["", "", "", "", ""]);
  });

  it("keeps the name as typed, without the spaces round it", () => {
    expect(cleanLocation("  Old  Forest ")).toBe("Old  Forest");
    expect([cleanLocation(""), cleanLocation("  "), cleanLocation(undefined), cleanLocation(3)]).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("lists the locations in use once each, as first typed", () => {
    const scenes: Placed[] = [
      { id: "a", location: "Forest", time: "day" }, { id: "b", location: " forest ", time: "night" },
      { id: "c" }, { id: "d", location: "Harbour" }, { id: "e", location: "FOREST" },
    ];
    expect(locationsOf(scenes)).toEqual(["Forest", "Harbour"]);
    expect(locationsOf([])).toEqual([]);
  });
});

describe("a scene's partner", () => {
  const day: Placed = { id: "day", location: "Forest", time: "day" };
  const night: Placed = { id: "night", location: "forest ", time: "night" };
  const river: Placed = { id: "river", location: "Forest" };
  const cave: Placed = { id: "cave" };
  const harbour: Placed = { id: "harbour", location: "Harbour", time: "night" };
  const scenes = [day, night, river, cave, harbour];

  it("is the scene at the same location marked for the new time", () => {
    expect(partnerOf(scenes, day, "night")).toBe(night);
    expect(partnerOf(scenes, night, "day")).toBe(day);
  });

  it("is nobody for a scene already at the new time", () => {
    expect(partnerOf(scenes, day, "day")).toBeUndefined();
    expect(partnerOf(scenes, night, "night")).toBeUndefined();
  });

  it("is nobody for a scene with a location and Any time, or with no location", () => {
    expect(partnerOf(scenes, river, "night")).toBeUndefined();
    expect(partnerOf(scenes, river, "day")).toBeUndefined();
    expect(partnerOf(scenes, cave, "night")).toBeUndefined();
  });

  it("is nobody when the location has no scene for the new time", () => {
    expect(partnerOf(scenes, harbour, "day")).toBeUndefined();
    expect(partnerOf([day, river], day, "night")).toBeUndefined();
  });

  it("is never a scene with a time and no location, whatever is stored", () => {
    const stray: Placed = { id: "stray", time: "night" };
    expect(partnerOf([stray, { id: "other", time: "day" }], stray, "day")).toBeUndefined();
  });

  it("with two Day scenes in one location, is the first in the list", () => {
    const second: Placed = { id: "day2", location: "FOREST", time: "day" };
    expect(partnerOf([day, second, night], night, "day")).toBe(day);
    expect(partnerOf([second, day, night], night, "day")).toBe(second);
    // A second Day scene doesn't turn into the first: it is already at Day.
    expect(partnerOf([day, second, night], second, "day")).toBeUndefined();
  });

  it("passes over a scene with nothing to play", () => {
    const second: Placed = { id: "day2", location: "Forest", time: "day" };
    expect(partnerOf([day, second, night], night, "day", s => s.id !== "day")).toBe(second);
    expect(partnerOf([day, night], night, "day", () => false)).toBeUndefined();
  });

  it("names the scene already at a location and time, for the editor's warning", () => {
    expect(clashOf(scenes, undefined, " FOREST", "day")).toBe(day);
    expect(clashOf(scenes, "day", "Forest", "day")).toBeUndefined();
    expect(clashOf(scenes, "day", "Forest", "night")).toBe(night);
    expect(clashOf(scenes, undefined, "Forest", "")).toBeUndefined();
    expect(clashOf(scenes, undefined, "", "day")).toBeUndefined();
    expect(clashOf(scenes, undefined, "Harbour", "day")).toBeUndefined();
  });
});

describe("a map's darkness crossing the line", () => {
  it("reads the side a darkness is on, the line itself as Day", () => {
    expect([sideOf(0), sideOf(0.49), sideOf(0.5), sideOf(0.51), sideOf(1)]).toEqual(["day", "day", "day", "night", "night"]);
    expect(sideOf(undefined)).toBe("day");
  });

  it("crosses to Night from the Day side", () => {
    expect(crossed("day", 1)).toBe("night");
    expect(crossed("day", 0.51)).toBe("night");
  });

  it("crosses to Day from the Night side", () => {
    expect(crossed("night", 0)).toBe("day");
    expect(crossed("night", 0.49)).toBe("day");
  });

  it("doesn't cross while it stays on its side", () => {
    expect(crossed("day", 0)).toBeNull();
    expect(crossed("day", 0.3)).toBeNull();
    expect(crossed("night", 0.8)).toBeNull();
    expect(crossed("night", 1)).toBeNull();
  });

  it("at exactly 0.5 stays on the side it came from", () => {
    expect(crossed("day", 0.5)).toBeNull();
    expect(crossed("night", 0.5)).toBeNull();
  });

  it("small steps cross once", () => {
    let side: "day" | "night" = "day";
    const turns: string[] = [];
    for (const d of [0.1, 0.3, 0.5, 0.6, 0.8, 1, 0.7, 0.5, 0.4, 0.2]) {
      const to = crossed(side, d);
      if (to) { side = to; turns.push(`${d} ${to}`); }
    }
    expect(turns).toEqual(["0.6 night", "0.4 day"]);
  });

  it("ignores a darkness that isn't a number", () => {
    expect(crossed("day", undefined)).toBeNull();
    expect(crossed("night", null)).toBeNull();
    expect(crossed("day", NaN)).toBeNull();
  });
});
