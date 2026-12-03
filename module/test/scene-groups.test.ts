import { describe, expect, it } from "vitest";
import {
  NEW_GROUP, arrangeGroups, arrangeLocations, cleanGroup, dropMove, dropTarget, gathered, groupKey, groupPlaceText, groupsOf, mergeNote,
  movedGroup, paired, placeText, placed, regrouped, rejoined, renamed, stepped, steppedGroup, suggestedGroupName, ungrouped,
  type DropBlock, type Grouped,
} from "../src/scene-groups";
import { reorder, stepBefore } from "../src/scenes";

type Scene = Grouped & { name?: string; location?: string };
const scene = (id: string, group?: string): Scene => ({ id, ...(group ? { group } : {}) });
/** The list as "id" for a scene outside a group and "id:Group" for one inside. */
const shape = (scenes: readonly Scene[]) => scenes.map(s => (s.group ? `${s.id}:${s.group}` : s.id));
const ids = (scenes: readonly Scene[]) => scenes.map(s => s.id);

/** Camp, then Forest (Day, Night, River), then Storm, then Harbour (Dock, Market), then Town. */
const world = (): Scene[] => [
  scene("camp"), scene("day", "Forest"), scene("night", "Forest"), scene("river", "Forest"),
  scene("storm"), scene("dock", "Harbour"), scene("market", "Harbour"), scene("town"),
];
/** The same scenes with no groups: a world from before groups. */
const plain = (): Scene[] => world().map(s => scene(s.id));

describe("a group's name", () => {
  it("is kept as typed, without the spaces round it, and cut at 40 characters", () => {
    expect(cleanGroup("  Old  Forest ")).toBe("Old  Forest");
    expect(cleanGroup("x".repeat(60))).toBe("x".repeat(40));
    // A cut that ends on a space leaves no space behind.
    expect(cleanGroup(`${"x".repeat(39)} tail`)).toBe("x".repeat(39));
  });

  it("is nothing when it isn't text, or is only spaces", () => {
    for (const raw of ["", "   ", 7, null, undefined, ["Forest"], { name: "Forest" }]) expect(cleanGroup(raw)).toBeUndefined();
  });

  it("is matched loosely, as a location is: capitals and stray spaces don't matter", () => {
    expect(groupKey(" Old   forest ")).toBe(groupKey("old Forest"));
    expect(groupKey("Forest")).not.toBe(groupKey("Forests"));
    expect(groupKey(undefined)).toBe("");
    // The key of a key is itself, so a key can stand in for the name.
    expect(groupKey(groupKey(" Old   Forest "))).toBe("old forest");
  });

  it("is free text: markup is kept as typed, for whatever draws it to escape", () => {
    expect(cleanGroup("<b>Forest</b>")).toBe("<b>Forest</b>");
  });
});

describe("the scenes arranged into groups", () => {
  it("are each scene outside a group in its place, and each group once with its scenes", () => {
    expect(arrangeGroups(world()).map(b => (b.kind === "scene" ? b.scene.id : [b.name, ...ids(b.scenes)]))).toEqual([
      "camp", ["Forest", "day", "night", "river"], "storm", ["Harbour", "dock", "market"], "town",
    ]);
  });

  it("are one scene each when no scene has a group, in the list's order and as the same objects", () => {
    const scenes = plain();
    const blocks = arrangeGroups(scenes);
    expect(blocks.every(b => b.kind === "scene")).toBe(true);
    expect(blocks.map(b => (b.kind === "scene" ? b.scene : null))).toEqual(scenes);
    blocks.forEach((b, i) => expect(b.kind === "scene" && b.scene).toBe(scenes[i]));
  });

  it("draw a group whose scenes are apart once, at its first scene", () => {
    const broken = [scene("day", "Forest"), scene("camp"), scene("night", "Forest"), scene("town"), scene("river", "forest ")];
    expect(arrangeGroups(broken).map(b => (b.kind === "scene" ? b.scene.id : ids(b.scenes)))).toEqual([["day", "night", "river"], "camp", "town"]);
  });

  it("spell a group as its first scene does, and key it loosely", () => {
    const [block] = arrangeGroups([scene("a", " Old  Forest"), scene("b", "old forest")]);
    expect(block).toMatchObject({ kind: "group", key: "old forest", name: "Old  Forest" });
    expect(groupsOf([scene("a", "Forest"), scene("x"), scene("b", "forest"), scene("c", "Harbour")])).toEqual(["Forest", "Harbour"]);
  });

  it("hold a group of one, and no group with no scene", () => {
    expect(arrangeGroups([scene("a", "Solo")])).toEqual([{ kind: "group", key: "solo", name: "Solo", scenes: [scene("a", "Solo")] }]);
    expect(arrangeGroups([])).toEqual([]);
    expect(groupsOf(plain())).toEqual([]);
  });
});

describe("the scenes arranged by location", () => {
  const located = (id: string, location?: string, group?: string): Scene => ({ id, ...(location ? { location } : {}), ...(group ? { group } : {}) });

  it("are one section for each location, in the order the locations first appear", () => {
    const scenes = [located("dock", "Harbour"), located("camp"), located("day", "Forest"), located("market", "harbour "), located("night", " forest"), located("river", "Forest")];
    expect(arrangeLocations(scenes).map(s => [s.name, ...ids(s.scenes)])).toEqual([
      ["Harbour", "dock", "market"], ["Forest", "day", "night", "river"], ["No location", "camp"],
    ]);
  });

  it("put the scenes with no location last, and leave that section out when there are none", () => {
    expect(arrangeLocations([located("camp"), located("day", "Forest"), located("town")]).map(s => [s.key, s.name, ...ids(s.scenes)])).toEqual([
      ["forest", "Forest", "day"], ["", "No location", "camp", "town"],
    ]);
    expect(arrangeLocations([located("day", "Forest")]).map(s => s.name)).toEqual(["Forest"]);
    expect(arrangeLocations([])).toEqual([]);
  });

  it("take no notice of groups", () => {
    const scenes = [located("day", "Forest", "Travel"), located("camp", undefined, "Travel"), located("night", "Forest")];
    expect(arrangeLocations(scenes).map(s => ids(s.scenes))).toEqual([["day", "night"], ["camp"]]);
  });
});

describe("gathering a list whose groups are apart", () => {
  it("puts each group's scenes together where its first scene was", () => {
    const broken = [scene("camp"), scene("day", "Forest"), scene("storm"), scene("night", "Forest"), scene("dock", "Harbour"), scene("river", "Forest")];
    expect(ids(gathered(broken))).toEqual(["camp", "day", "night", "river", "storm", "dock"]);
  });

  it("returns the list itself when the groups are together, and always with no groups", () => {
    const scenes = world();
    expect(gathered(scenes)).toBe(scenes);
    const old = plain();
    expect(gathered(old)).toBe(old);
  });
});

describe("placing a scene", () => {
  it("in the gap between two scenes of a group joins that group, when no group is named", () => {
    expect(shape(placed(world(), "camp", "night"))).toEqual(["day:Forest", "camp:Forest", "night:Forest", "river:Forest", "storm", "dock:Harbour", "market:Harbour", "town"]);
  });

  it("above a group's first scene, under its last, or beside a lone scene is outside any group", () => {
    expect(shape(placed(world(), "town", "day")).slice(0, 3)).toEqual(["camp", "town", "day:Forest"]);
    expect(shape(placed(world(), "town", "storm")).slice(3, 6)).toEqual(["river:Forest", "town", "storm"]);
    // A scene of the group, dragged to the gap above it, leaves.
    expect(shape(placed(world(), "night", "day")).slice(0, 4)).toEqual(["camp", "night", "day:Forest", "river:Forest"]);
    expect(shape(placed(world(), "night", null)).at(-1)).toBe("night");
  });

  it("with a group named, goes before that scene when it is in the group, even as its first", () => {
    expect(shape(placed(world(), "camp", "day", "Forest")).slice(0, 4)).toEqual(["camp:Forest", "day:Forest", "night:Forest", "river:Forest"]);
    expect(shape(placed(world(), "town", "river", "forest")).slice(1, 5)).toEqual(["day:Forest", "night:Forest", "town:Forest", "river:Forest"]);
  });

  it("with a group named and no scene of it to go before, is the group's last scene", () => {
    const want = ["camp", "day:Forest", "night:Forest", "river:Forest", "town:Forest", "storm", "dock:Harbour", "market:Harbour"];
    expect(shape(placed(world(), "town", null, "Forest"))).toEqual(want);
    expect(shape(placed(world(), "town", "camp", "Forest"))).toEqual(want);
    expect(shape(placed(world(), "town", "storm", "Forest"))).toEqual(want);
  });

  it("takes the group's spelling when it joins, not the one it was given", () => {
    expect(placed(world(), "town", null, " FOREST ").find(s => s.id === "town")?.group).toBe("Forest");
  });

  it("with null leaves its group, and a scene left in the middle of a group goes just below it", () => {
    expect(shape(placed(world(), "night", "storm", null)).slice(1, 5)).toEqual(["day:Forest", "river:Forest", "night", "storm"]);
    // Asked to sit between Day and River with no group, it can't split the group.
    expect(shape(placed(world(), "town", "river", null)).slice(1, 5)).toEqual(["day:Forest", "night:Forest", "river:Forest", "town"]);
  });

  it("moves a scene inside its own group and keeps it there", () => {
    expect(shape(placed(world(), "river", "day", "Forest")).slice(1, 4)).toEqual(["river:Forest", "day:Forest", "night:Forest"]);
    expect(shape(placed(world(), "day", null, "Forest")).slice(1, 4)).toEqual(["night:Forest", "river:Forest", "day:Forest"]);
  });

  it("with a name no scene has, starts a group where it lands", () => {
    expect(shape(placed(world(), "town", "storm", " Road ")).slice(4, 6)).toEqual(["town:Road", "storm"]);
  });

  it("the last scene dragged out of a group leaves no group behind", () => {
    const scenes = [scene("camp"), scene("day", "Forest"), scene("town")];
    const next = placed(scenes, "day", null, null);
    expect(shape(next)).toEqual(["camp", "town", "day"]);
    expect(groupsOf(next)).toEqual([]);
    // Dropped in the gap beside itself, it stays there and is in no group.
    expect(shape(placed(scenes, "day", "day", null))).toEqual(["camp", "day", "town"]);
  });

  it("returns the list itself when nothing changes", () => {
    const scenes = world();
    expect(placed(scenes, "gone", "camp")).toBe(scenes);
    expect(placed(scenes, "camp", "gone")).toBe(scenes);
    expect(placed(scenes, "camp", "day")).toBe(scenes);
    expect(placed(scenes, "night", "river")).toBe(scenes);
    expect(placed(scenes, "river", null, "Forest")).toBe(scenes);
    expect(placed(scenes, "night", "night", "forest")).toBe(scenes);
    expect(placed(scenes, "town", null, null)).toBe(scenes);
  });

  it("the only scene of a group, dropped into its own group, stays where it is, wherever the group sits", () => {
    const scenes = [scene("camp"), scene("solo", "Solo"), scene("town"), scene("storm")];
    expect(placed(scenes, "solo", null, "Solo")).toBe(scenes);
    expect(placed(scenes, "solo", null, "solo")).toBe(scenes);
    // A drop on its own group's header, the lower half of the scene or the strip under it sends nothing.
    const blocks: DropBlock[] = [
      { kind: "scene", id: "camp", box: { top: 0, bottom: 40 }, head: { top: 0, bottom: 30 } },
      { kind: "group", key: "solo", open: true, box: { top: 50, bottom: 140 }, head: { top: 50, bottom: 80 }, scenes: [{ id: "solo", box: { top: 85, bottom: 120 } }] },
      { kind: "scene", id: "town", box: { top: 150, bottom: 190 }, head: { top: 150, bottom: 180 } },
      { kind: "scene", id: "storm", box: { top: 200, bottom: 240 }, head: { top: 200, bottom: 230 } },
    ];
    for (const y of [65, 110, 126, 132]) {
      const target = dropTarget(y, blocks, { scene: "solo" });
      expect(target?.kind).toBe("join");
      expect(dropMove(scenes, blocks, { scene: "solo" }, target!)).toBeNull();
    }
  });

  it("the only scene of a group, held over its own group, keeps the name as it was typed", () => {
    const scenes = [scene("camp"), scene("day", "Old Forest")];
    expect(placed(scenes, "day", null, "old forest")).toBe(scenes);
  });

  it("puts a list whose groups were apart right as it moves", () => {
    const broken = [scene("day", "Forest"), scene("camp"), scene("night", "Forest"), scene("town")];
    expect(shape(placed(broken, "town", "camp"))).toEqual(["day:Forest", "night:Forest", "town", "camp"]);
    // The gap is read from the list as it is drawn. Night is drawn right under Day, so above Night is inside Forest.
    expect(shape(placed(broken, "town", "night"))).toEqual(["day:Forest", "town:Forest", "night:Forest", "camp"]);
  });

  it("with no groups anywhere is a plain reorder, for every scene and every gap", () => {
    const scenes = plain();
    for (const { id } of scenes) {
      for (const before of [...ids(scenes), null, "gone"]) {
        const old = reorder(scenes, id, before);
        for (const group of [undefined, null] as const) {
          const next = placed(scenes, id, before, group);
          expect(next).toEqual(old);
          // The same list object when nothing moves, so nothing is written.
          expect(next === scenes).toBe(old === scenes);
          // And the same scene objects, untouched: no field is added to any of them.
          next.forEach(s => expect(scenes).toContain(s));
        }
      }
    }
  });
});

describe("putting a scene in a group by name, or taking it out", () => {
  it("joins as the group's last scene", () => {
    expect(shape(regrouped(world(), "camp", "forest")).slice(0, 4)).toEqual(["day:Forest", "night:Forest", "river:Forest", "camp:Forest"]);
  });

  it("starts a group where the scene is when no scene has that name", () => {
    expect(shape(regrouped(world(), "storm", "Weather")).slice(3, 6)).toEqual(["river:Forest", "storm:Weather", "dock:Harbour"]);
  });

  it("taken out, stays put at an edge of its group and goes just below it from the middle", () => {
    expect(shape(regrouped(world(), "day", null)).slice(0, 4)).toEqual(["camp", "day", "night:Forest", "river:Forest"]);
    expect(shape(regrouped(world(), "river", null)).slice(1, 5)).toEqual(["day:Forest", "night:Forest", "river", "storm"]);
    expect(shape(regrouped(world(), "night", null)).slice(1, 5)).toEqual(["day:Forest", "river:Forest", "night", "storm"]);
  });

  it("moved from one group to another, leaves the first and is last in the second", () => {
    expect(shape(regrouped(world(), "night", "Harbour"))).toEqual(["camp", "day:Forest", "river:Forest", "storm", "dock:Harbour", "market:Harbour", "night:Harbour", "town"]);
  });

  it("changes nothing for a scene already there, a scene that's gone, or a name that isn't one", () => {
    const scenes = world();
    expect(regrouped(scenes, "night", " forest ")).toBe(scenes);
    expect(regrouped(scenes, "camp", null)).toBe(scenes);
    expect(regrouped(scenes, "gone", "Forest")).toBe(scenes);
    expect(regrouped(scenes, "camp", "   ")).toBe(scenes);
  });

  it("after a save that wrote the name as a field, puts the scene where its group is", () => {
    // The editor's save: Town now carries "forest", and had no group before.
    const saved = world().map(s => (s.id === "town" ? scene("town", "forest") : s));
    expect(shape(rejoined(saved, "town", "")).slice(1, 5)).toEqual(["day:Forest", "night:Forest", "river:Forest", "town:Forest"]);
    // Night's group was cleared by the save: it leaves the middle of Forest.
    const cleared = world().map(s => (s.id === "night" ? scene("night") : s));
    expect(shape(rejoined(cleared, "night", "forest")).slice(1, 5)).toEqual(["day:Forest", "river:Forest", "night", "storm"]);
    // A save that didn't touch the group moves nothing, a new spelling of the same name included.
    const same = world().map(s => (s.id === "night" ? scene("night", "FOREST") : s));
    expect(rejoined(same, "night", "forest")).toBe(same);
    const old = plain();
    expect(rejoined(old, "camp", "")).toBe(old);
  });
});

describe("one scene dropped onto another", () => {
  it("makes a group of the two, the dropped one right after the other", () => {
    expect(shape(paired(world(), "town", "camp", "Road"))).toEqual(["camp:Road", "town:Road", "day:Forest", "night:Forest", "river:Forest", "storm", "dock:Harbour", "market:Harbour"]);
    expect(shape(paired(world(), "camp", "storm", " Road ")).slice(3, 6)).toEqual(["storm:Road", "camp:Road", "dock:Harbour"]);
  });

  it("takes a scene out of the group it was in", () => {
    const next = paired(world(), "night", "storm", "Weather");
    expect(shape(next).slice(1, 5)).toEqual(["day:Forest", "river:Forest", "storm:Weather", "night:Weather"]);
  });

  it("named as a group that exists, puts both at the end of that group, in its spelling", () => {
    expect(shape(paired(world(), "town", "camp", "forest"))).toEqual(["day:Forest", "night:Forest", "river:Forest", "camp:Forest", "town:Forest", "storm", "dock:Harbour", "market:Harbour"]);
  });

  it("changes nothing for a scene dropped on itself, a scene that's gone, or a name that isn't one", () => {
    const scenes = world();
    expect(paired(scenes, "camp", "camp", "Road")).toBe(scenes);
    expect(paired(scenes, "camp", "gone", "Road")).toBe(scenes);
    expect(paired(scenes, "gone", "camp", "Road")).toBe(scenes);
    expect(paired(scenes, "camp", "town", "  ")).toBe(scenes);
  });

  it("never puts a scene in two groups: each scene it takes leaves the group it was in", () => {
    const next = paired(world(), "dock", "day", "Mixed");
    // Each scene has one group at most, and every group's scenes are together.
    expect(gathered(next)).toBe(next);
    expect(next.filter(s => s.id === "dock" || s.id === "day").map(s => s.group)).toEqual(["Mixed", "Mixed"]);
    // Day and Dock left Forest and Harbour, which still hold the rest.
    expect(arrangeGroups(next).map(b => (b.kind === "group" ? [b.name, ...ids(b.scenes)] : b.scene.id))).toEqual([
      "camp", ["Mixed", "day", "dock"], ["Forest", "night", "river"], "storm", ["Harbour", "market"], "town",
    ]);
  });
});

describe("Alt+Up and Alt+Down on a scene", () => {
  it("move a scene in a group inside it, and stop at its first and last place", () => {
    expect(ids(stepped(world(), "night", -1)).slice(1, 4)).toEqual(["night", "day", "river"]);
    expect(ids(stepped(world(), "night", 1)).slice(1, 4)).toEqual(["day", "river", "night"]);
    const scenes = world();
    expect(stepped(scenes, "day", -1)).toBe(scenes);
    expect(stepped(scenes, "river", 1)).toBe(scenes);
    // It never leaves the group this way.
    expect(stepped(scenes, "river", 1).find(s => s.id === "river")?.group).toBe("Forest");
  });

  it("step a scene outside a group over a whole group, or over a scene", () => {
    expect(ids(stepped(world(), "camp", 1))).toEqual(["day", "night", "river", "camp", "storm", "dock", "market", "town"]);
    expect(ids(stepped(world(), "storm", -1))).toEqual(["camp", "storm", "day", "night", "river", "dock", "market", "town"]);
    expect(ids(stepped(world(), "town", -1))).toEqual(["camp", "day", "night", "river", "storm", "town", "dock", "market"]);
    // It stays outside the group it stepped over.
    expect(stepped(world(), "camp", 1).find(s => s.id === "camp")?.group).toBeUndefined();
  });

  it("change nothing at the top, at the bottom, or for a scene that's gone", () => {
    const scenes = world();
    expect(stepped(scenes, "camp", -1)).toBe(scenes);
    expect(stepped(scenes, "town", 1)).toBe(scenes);
    expect(stepped(scenes, "gone", 1)).toBe(scenes);
  });

  it("with no groups anywhere are the one-place step they were, for every scene both ways", () => {
    const scenes = plain();
    for (const { id } of scenes) {
      for (const by of [-1, 1] as const) {
        const before = stepBefore(scenes, id, by);
        const old = before === undefined ? scenes : reorder(scenes, id, before);
        const next = stepped(scenes, id, by);
        expect(next).toEqual(old);
        expect(next === scenes).toBe(old === scenes);
        next.forEach(s => expect(scenes).toContain(s));
      }
    }
  });
});

describe("moving a whole group", () => {
  it("takes all its scenes, in their order, to sit before a scene or at the end", () => {
    expect(ids(movedGroup(world(), "forest", "camp"))).toEqual(["day", "night", "river", "camp", "storm", "dock", "market", "town"]);
    expect(ids(movedGroup(world(), "Forest", null))).toEqual(["camp", "storm", "dock", "market", "town", "day", "night", "river"]);
    expect(ids(movedGroup(world(), "Forest", "town"))).toEqual(["camp", "storm", "dock", "market", "day", "night", "river", "town"]);
  });

  it("goes before the whole of another group, never into it", () => {
    const next = movedGroup(world(), "Forest", "market");
    expect(shape(next)).toEqual(["camp", "storm", "day:Forest", "night:Forest", "river:Forest", "dock:Harbour", "market:Harbour", "town"]);
  });

  it("changes nothing where it already is, for no such group, or before one of its own scenes", () => {
    const scenes = world();
    expect(movedGroup(scenes, "Forest", "storm")).toBe(scenes);
    expect(movedGroup(scenes, "Swamp", "camp")).toBe(scenes);
    expect(movedGroup(scenes, "Forest", "night")).toBe(scenes);
    expect(movedGroup(scenes, "Forest", "gone")).toBe(scenes);
    expect(movedGroup(scenes, "", "camp")).toBe(scenes);
  });

  it("steps over a whole neighbour, a scene or a group, and stops at the ends", () => {
    expect(ids(steppedGroup(world(), "Harbour", -1))).toEqual(["camp", "day", "night", "river", "dock", "market", "storm", "town"]);
    expect(ids(steppedGroup(world(), "Forest", 1))).toEqual(["camp", "storm", "day", "night", "river", "dock", "market", "town"]);
    const two = [scene("day", "Forest"), scene("night", "Forest"), scene("dock", "Harbour"), scene("market", "Harbour")];
    expect(ids(steppedGroup(two, "Forest", 1))).toEqual(["dock", "market", "day", "night"]);
    expect(steppedGroup(two, "Forest", -1)).toBe(two);
    expect(steppedGroup(two, "Harbour", 1)).toBe(two);
    expect(steppedGroup(two, "Swamp", 1)).toBe(two);
  });
});

describe("renaming a group, and ungrouping", () => {
  it("gives every scene of the group the new name, where they are", () => {
    expect(shape(renamed(world(), "forest", " Deep Forest "))).toEqual(["camp", "day:Deep Forest", "night:Deep Forest", "river:Deep Forest", "storm", "dock:Harbour", "market:Harbour", "town"]);
  });

  it("can change only the spelling", () => {
    expect(shape(renamed(world(), "Forest", "FOREST")).slice(1, 4)).toEqual(["day:FOREST", "night:FOREST", "river:FOREST"]);
  });

  it("named as another group, makes one group of the two, under the new spelling", () => {
    const next = renamed(world(), "Harbour", "forest");
    expect(shape(next)).toEqual(["camp", "day:forest", "night:forest", "river:forest", "dock:forest", "market:forest", "storm", "town"]);
    expect(groupsOf(next)).toEqual(["forest"]);
  });

  it("changes nothing for no such group, the name it has, or a name that isn't one", () => {
    const scenes = world();
    expect(renamed(scenes, "Swamp", "Bog")).toBe(scenes);
    expect(renamed(scenes, "Forest", "Forest")).toBe(scenes);
    expect(renamed(scenes, "Forest", "   ")).toBe(scenes);
  });

  it("ungrouping leaves the scenes where they are, in no group, and the other groups alone", () => {
    const next = ungrouped(world(), " forest");
    expect(shape(next)).toEqual(["camp", "day", "night", "river", "storm", "dock:Harbour", "market:Harbour", "town"]);
    const scenes = world();
    expect(ungrouped(scenes, "Swamp")).toBe(scenes);
    expect(ungrouped(scenes, "")).toBe(scenes);
  });
});

describe("a scene's place, in words", () => {
  const named = (): (Scene & { name: string })[] => world().map(s => ({ ...s, name: s.id[0].toUpperCase() + s.id.slice(1) }));

  it("in a group is its place among the group's scenes", () => {
    expect(placeText(named(), "night")).toBe("Night, 2 of 3 in Forest");
    expect(placeText(named(), "market")).toBe("Market, 2 of 2 in Harbour");
  });

  it("outside a group counts each group as one", () => {
    expect(placeText(named(), "camp")).toBe("Camp, 1 of 5");
    expect(placeText(named(), "storm")).toBe("Storm, 3 of 5");
    expect(placeText(named(), "gone")).toBeNull();
  });

  it("with no groups is what it was: its place among all the scenes", () => {
    const old = named().map(({ group: _group, ...s }) => s);
    expect(old.map(s => placeText(old, s.id))).toEqual(old.map((s, i) => `${s.name}, ${i + 1} of ${old.length}`));
  });

  it("a group's is its scene count and its place in the list", () => {
    expect(groupPlaceText(world(), "forest")).toBe("Forest, a group of 3 scenes, 2 of 5");
    expect(groupPlaceText([scene("a", "Solo")], "Solo")).toBe("Solo, a group of 1 scene, 1 of 1");
    expect(groupPlaceText(world(), "Swamp")).toBeNull();
  });
});

describe("the name offered for a new group", () => {
  it("is the location both scenes share", () => {
    expect(suggestedGroupName({ location: "Forest" }, { location: " forest " }, [])).toBe("Forest");
  });

  it("is New group when they share none", () => {
    expect(suggestedGroupName({ location: "Forest" }, { location: "Harbour" }, [])).toBe(NEW_GROUP);
    expect(suggestedGroupName({ location: "Forest" }, {}, [])).toBe("New group");
    expect(suggestedGroupName({}, {}, [])).toBe("New group");
    expect(suggestedGroupName(undefined, undefined, [])).toBe("New group");
  });

  it("is never a New group that already exists, so a second pair doesn't fall into the first", () => {
    expect(suggestedGroupName({}, {}, [scene("a", "new group")])).toBe("New group 2");
    expect(suggestedGroupName({}, {}, [scene("a", "New group"), scene("b", "New Group 2")])).toBe("New group 3");
  });

  it("is cut at 40 characters, as any group name is", () => {
    const long = "x".repeat(50);
    expect(suggestedGroupName({ location: long }, { location: long }, [])).toBe("x".repeat(40));
  });

  it("comes with a note when the name typed is already a group", () => {
    expect(mergeNote(world(), " forest ", "These two scenes join it.")).toBe("Forest is already a group. These two scenes join it.");
    expect(mergeNote(world(), "Swamp", "These two scenes join it.")).toBe("");
    expect(mergeNote(world(), "", "These two scenes join it.")).toBe("");
    // A group being renamed may keep its own name.
    expect(mergeNote(world(), "FOREST", "The two become one group.", "Forest")).toBe("");
    expect(mergeNote(world(), "harbour", "The two become one group.", "Forest")).toBe("Harbour is already a group. The two become one group.");
  });
});

/**
 * A drawn list for the drop. Each header is 32 high. A scene's box is its header and 20 more (its level row). An open
 * group's box is its header, its scenes 8 apart, and a 12 high strip under the last. Blocks are 8 apart.
 *
 * Camp 0 to 52. Forest 60 to 264: header 60 to 92, Day 92 to 144, Night 152 to 204, River 212 to 264 less the strip,
 * so River is 212 to 252 here. Storm after it, then Harbour folded, then Town.
 */
function drawn(): DropBlock[] {
  return [
    { kind: "scene", id: "camp", box: { top: 0, bottom: 52 }, head: { top: 0, bottom: 32 } },
    {
      kind: "group", key: "forest", open: true, box: { top: 60, bottom: 264 }, head: { top: 60, bottom: 92 },
      scenes: [
        { id: "day", box: { top: 92, bottom: 144 } }, { id: "night", box: { top: 152, bottom: 204 } }, { id: "river", box: { top: 212, bottom: 252 } },
      ],
    },
    { kind: "scene", id: "storm", box: { top: 272, bottom: 324 }, head: { top: 272, bottom: 304 } },
    {
      kind: "group", key: "harbour", open: false, box: { top: 332, bottom: 366 }, head: { top: 332, bottom: 364 },
      // Folded: the scenes are in the page with no size.
      scenes: [{ id: "dock", box: { top: 0, bottom: 0 } }, { id: "market", box: { top: 0, bottom: 0 } }],
    },
    { kind: "scene", id: "town", box: { top: 374, bottom: 426 }, head: { top: 374, bottom: 406 } },
  ];
}

describe("where a dragged scene would land", () => {
  const at = (y: number, dragged = "town") => dropTarget(y, drawn(), { scene: dragged });

  it("the middle half of a scene's header pairs the two", () => {
    // Camp's header is 0 to 32: its middle half is 8 to 24.
    expect(at(8)).toEqual({ kind: "pair", with: "camp" });
    expect(at(16)).toEqual({ kind: "pair", with: "camp" });
    expect(at(24)).toEqual({ kind: "pair", with: "camp" });
  });

  it("the top quarter of a scene's header is the gap above it, and under the middle half the gap below", () => {
    expect(at(0)).toEqual({ kind: "gap", index: 0 });
    expect(at(7.9)).toEqual({ kind: "gap", index: 0 });
    expect(at(24.1)).toEqual({ kind: "gap", index: 1 });
    // Its level row and its layers are the gap below too.
    expect(at(50)).toEqual({ kind: "gap", index: 1 });
  });

  it("the space between two blocks is the gap between them, and above and below the list its ends", () => {
    expect(at(56)).toEqual({ kind: "gap", index: 1 });
    expect(at(-40)).toEqual({ kind: "gap", index: 0 });
    expect(at(900)).toEqual({ kind: "gap", index: 5 });
  });

  it("a scene held over itself pairs with nothing", () => {
    expect(at(16, "camp")).toBeNull();
    expect(at(288, "storm")).toBeNull();
  });

  it("the top quarter of a group's header is the gap above the group, and the rest of it joins as the last scene", () => {
    expect(at(60)).toEqual({ kind: "gap", index: 1 });
    expect(at(67.9)).toEqual({ kind: "gap", index: 1 });
    expect(at(68)).toEqual({ kind: "join", group: "forest", before: null });
    expect(at(92)).toEqual({ kind: "join", group: "forest", before: null });
  });

  it("inside a group's box joins in the gap between its scenes that is nearest", () => {
    // Day is 92 to 144: its upper half is before it, its lower half before Night.
    expect(at(100)).toEqual({ kind: "join", group: "forest", before: "day" });
    expect(at(118)).toEqual({ kind: "join", group: "forest", before: "day" });
    expect(at(119)).toEqual({ kind: "join", group: "forest", before: "night" });
    expect(at(148)).toEqual({ kind: "join", group: "forest", before: "night" });
    expect(at(200)).toEqual({ kind: "join", group: "forest", before: "river" });
  });

  it("the strip under a group's last scene is last in the group, and just below the box is the gap under the group", () => {
    expect(at(240)).toEqual({ kind: "join", group: "forest", before: null });
    expect(at(258)).toEqual({ kind: "join", group: "forest", before: null });
    expect(at(264)).toEqual({ kind: "join", group: "forest", before: null });
    expect(at(264.5)).toEqual({ kind: "gap", index: 2 });
    expect(at(268)).toEqual({ kind: "gap", index: 2 });
  });

  it("a folded group takes a scene on its header's middle half, with gaps above and below", () => {
    expect(at(334)).toEqual({ kind: "gap", index: 3 });
    expect(at(348)).toEqual({ kind: "join", group: "harbour", before: null });
    expect(at(360)).toEqual({ kind: "gap", index: 4 });
    expect(at(366)).toEqual({ kind: "gap", index: 4 });
  });

  it("is nothing over an empty list", () => {
    expect(dropTarget(10, [], { scene: "camp" })).toBeNull();
  });
});

describe("where a dragged group would land", () => {
  const at = (y: number) => dropTarget(y, drawn(), { group: "harbour" });

  it("is always a gap of the list: above a block from its upper half, below from its lower", () => {
    expect(at(10)).toEqual({ kind: "gap", index: 0 });
    expect(at(40)).toEqual({ kind: "gap", index: 1 });
    // Over another group, even over its scenes: above or below the whole group.
    expect(at(100)).toEqual({ kind: "gap", index: 1 });
    expect(at(161)).toEqual({ kind: "gap", index: 1 });
    expect(at(163)).toEqual({ kind: "gap", index: 2 });
    expect(at(250)).toEqual({ kind: "gap", index: 2 });
    expect(at(900)).toEqual({ kind: "gap", index: 5 });
  });

  it("never pairs and never joins", () => {
    for (let y = -10; y < 440; y += 3) expect(at(y)?.kind).toBe("gap");
  });
});

describe("what a drop sends", () => {
  const send = (dragged: Parameters<typeof dropMove>[2], y: number) => {
    const target = dropTarget(y, drawn(), dragged);
    return target && dropMove(world(), drawn(), dragged, target);
  };

  it("a scene in a gap of the list goes before the block under it, in no group", () => {
    expect(send({ scene: "town" }, 2)).toEqual({ do: "place", id: "town", before: "camp", group: null });
    // The gap above a group: before its first scene, and outside it.
    expect(send({ scene: "town" }, 62)).toEqual({ do: "place", id: "town", before: "day", group: null });
    // Above a folded group, whose scenes have no size: still before its first.
    expect(send({ scene: "camp" }, 334)).toEqual({ do: "place", id: "camp", before: "dock", group: null });
    expect(send({ scene: "camp" }, 900)).toEqual({ do: "place", id: "camp", before: null, group: null });
  });

  it("a scene dragged out of its group to a gap leaves the group", () => {
    expect(send({ scene: "night" }, 268)).toEqual({ do: "place", id: "night", before: "storm", group: null });
    // The last scene of the group, to the gap just under the group: it moves no place, and still leaves.
    expect(send({ scene: "river" }, 268)).toEqual({ do: "place", id: "river", before: "storm", group: null });
  });

  it("a scene on a scene asks to pair them", () => {
    expect(send({ scene: "town" }, 16)).toEqual({ do: "pair", id: "town", with: "camp" });
    expect(send({ scene: "night" }, 288)).toEqual({ do: "pair", id: "night", with: "storm" });
  });

  it("a scene in a group's box joins it there", () => {
    expect(send({ scene: "town" }, 150)).toEqual({ do: "place", id: "town", before: "night", group: "forest" });
    expect(send({ scene: "town" }, 260)).toEqual({ do: "place", id: "town", before: null, group: "forest" });
    expect(send({ scene: "town" }, 80)).toEqual({ do: "place", id: "town", before: null, group: "forest" });
    expect(send({ scene: "town" }, 348)).toEqual({ do: "place", id: "town", before: null, group: "harbour" });
  });

  it("a group in a gap goes before the block under it", () => {
    expect(send({ group: "harbour" }, 10)).toEqual({ do: "moveGroup", group: "harbour", before: "camp" });
    expect(send({ group: "harbour" }, 100)).toEqual({ do: "moveGroup", group: "harbour", before: "day" });
    expect(send({ group: "forest" }, 900)).toEqual({ do: "moveGroup", group: "forest", before: null });
  });

  it("is nothing when the drop would change nothing, so no line is drawn", () => {
    // Town back where it is, Camp in the gap under itself, Night between Day and River, River last in Forest.
    expect(send({ scene: "town" }, 900)).toBeNull();
    expect(send({ scene: "camp" }, 56)).toBeNull();
    expect(send({ scene: "night" }, 150)).toBeNull();
    expect(send({ scene: "night" }, 210)).toBeNull();
    expect(send({ scene: "river" }, 260)).toBeNull();
    expect(send({ scene: "camp" }, 16)).toBeNull();
    // A group in the gaps beside itself, or over its own box.
    expect(send({ group: "forest" }, 56)).toBeNull();
    expect(send({ group: "forest" }, 268)).toBeNull();
    expect(send({ group: "forest" }, 120)).toBeNull();
    expect(send({ group: "harbour" }, 370)).toBeNull();
  });

  it("the scenes a drop names give the list the drop showed", () => {
    // Each command's own pure step, from what the drop sent.
    const scenes = world();
    const join = send({ scene: "town" }, 150)!;
    expect(join.do === "place" && shape(placed(scenes, join.id, join.before, join.group)).slice(1, 5)).toEqual(["day:Forest", "town:Forest", "night:Forest", "river:Forest"]);
    const out = send({ scene: "river" }, 268)!;
    expect(out.do === "place" && shape(placed(scenes, out.id, out.before, out.group)).slice(1, 5)).toEqual(["day:Forest", "night:Forest", "river", "storm"]);
    const group = send({ group: "harbour" }, 100)!;
    expect(group.do === "moveGroup" && ids(movedGroup(scenes, group.group, group.before))).toEqual(["camp", "dock", "market", "day", "night", "river", "storm", "town"]);
  });

  it("a group never lands in a group, and a scene gone from the list pairs with nothing", () => {
    expect(dropMove(world(), drawn(), { group: "harbour" }, { kind: "join", group: "forest", before: null })).toBeNull();
    expect(dropMove(world(), drawn(), { group: "harbour" }, { kind: "pair", with: "camp" })).toBeNull();
    expect(dropMove(world(), drawn(), { scene: "town" }, { kind: "pair", with: "gone" })).toBeNull();
  });
});
