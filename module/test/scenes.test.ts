import { describe, expect, it } from "vitest";
import { PluginMessageSchema } from "@music-deck/shared/protocol";
import { adoptPlan, dropBefore, groupLayers, layersOn, mergeFields, migrationPlan, pausedTimePlan, placeText, remember, reorder, resumePlan, sceneFields, sceneLayers, nameFor, normalizeScene, recallPlan, roundLevel, sceneCandidates, sceneForPlaying, scenesPlaying, soundKey, stackPlan, stepBefore, comboPlan, timePartner, timePlan, type SoundScene } from "../src/scenes";

/** Every layer's current volume. */
const volumes = { fire: 0.5, crickets: 0.5, rain: 0.5, tavern: 0.5 };
const all = Object.keys(volumes);
const layer = (id: string, volume?: number) => ({ id, volume });

describe("recallPlan", () => {
  it("fades the scene's layers in and the others out", () => {
    expect(recallPlan([layer("fire"), layer("crickets")], ["rain"], volumes))
      .toEqual({ start: ["fire", "crickets"], stop: ["rain"], levels: [] });
  });

  it("leaves a layer that's in both scenes playing, so it doesn't restart", () => {
    expect(recallPlan([layer("fire"), layer("crickets")], ["fire", "rain"], volumes))
      .toEqual({ start: ["crickets"], stop: ["rain"], levels: [] });
  });

  it("sets the scene's levels, including on a layer that stays on", () => {
    expect(recallPlan([layer("fire", 0.2), layer("crickets", 0.9)], ["fire"], volumes))
      .toEqual({ start: ["crickets"], stop: [], levels: [{ id: "fire", volume: 0.2 }, { id: "crickets", volume: 0.9 }] });
  });

  it("does nothing when the scene is already on at its levels", () => {
    expect(recallPlan([layer("fire", 0.5), layer("crickets")], ["crickets", "fire"], volumes))
      .toEqual({ start: [], stop: [], levels: [] });
  });

  it("turns everything off for an empty scene", () => {
    expect(recallPlan([], ["fire", "rain"], volumes)).toEqual({ start: [], stop: ["fire", "rain"], levels: [] });
  });

  it("skips a layer that has since been deleted", () => {
    expect(recallPlan([layer("fire"), layer("gone", 1)], [], volumes)).toEqual({ start: ["fire"], stop: [], levels: [] });
  });
});

describe("each scene owns its layers", () => {
  const scenes = [
    { id: "camp", name: "Night Camp", layers: [layer("fire"), layer("crickets")] },
    { id: "town", name: "Town", layers: [layer("tavern")] },
    { id: "quiet", name: "Off-Play", layers: [] },
  ];

  describe("groupLayers", () => {
    it("puts each layer under its scene, in the Ambient playlist's order, and the rest in Unsorted", () => {
      expect(groupLayers(scenes, ["rain", "crickets", "tavern", "fire"])).toEqual({
        groups: [{ id: "camp", layers: ["crickets", "fire"] }, { id: "town", layers: ["tavern"] }, { id: "quiet", layers: [] }],
        unsorted: ["rain"],
      });
    });

    it("leaves out a layer a scene names that no longer exists", () => {
      expect(groupLayers(scenes, ["fire"]).groups[0]).toEqual({ id: "camp", layers: ["fire"] });
    });

    it("shows a layer two old scenes shared under the first one only", () => {
      const shared = [...scenes, { id: "late", name: "Late", layers: [layer("fire")] }];
      expect(groupLayers(shared, ["fire"]).groups.find(g => g.id === "late")).toEqual({ id: "late", layers: [] });
    });
  });

  describe("stacking scenes", () => {
    const volumes = { fire: 0.5, crickets: 0.3, tavern: 0.8, rain: 0.6 };

    it("lists every scene with a layer playing, ignoring General layers", () => {
      expect(scenesPlaying(scenes, ["tavern", "fire", "rain"])).toEqual(["camp", "town"]);
      expect(scenesPlaying(scenes, ["rain"])).toEqual([]);
    });

    it("adds a scene on top without stopping the others", () => {
      expect(stackPlan("town", scenes, ["fire", "crickets", "rain"], volumes)).toEqual({ start: ["tavern"], stop: [], levels: [] });
    });

    it("fades just that scene out when it's already on", () => {
      expect(stackPlan("camp", scenes, ["fire", "tavern", "rain"], volumes)).toEqual({ start: [], stop: ["fire"], levels: [] });
    });

    it("keeps a layer turned off in the scene off", () => {
      const withOff = scenes.map(s => (s.id === "camp" ? { ...s, layers: [layer("fire"), { id: "crickets", off: true }] } : s));
      expect(stackPlan("camp", withOff, ["tavern"], volumes)).toEqual({ start: ["fire"], stop: [], levels: [] });
    });

    it("does nothing for a scene that's gone", () => {
      expect(stackPlan("nope", scenes, [], volumes)).toBeNull();
    });
  });

  describe("comboPlan: a Scene Combo key", () => {
    // Rain is a General layer; Storm is a third scene.
    const withStorm = [...scenes, { id: "storm", name: "Storm", layers: [layer("thunder")] }];
    const v = { ...volumes, thunder: 0.4 };

    it("plays every chosen scene and fades out every other scene and the General layers", () => {
      expect(comboPlan(["camp", "town"], withStorm, ["thunder", "rain", "fire"], v))
        .toEqual({ sceneIds: ["camp", "town"], off: false, start: ["crickets", "tavern"], stop: ["thunder", "rain"], levels: [] });
    });

    it("leaves layers of the chosen scenes that are already on playing, so they don't restart", () => {
      expect(comboPlan(["camp", "town"], withStorm, ["fire", "thunder"], v))
        .toEqual({ sceneIds: ["camp", "town"], off: false, start: ["crickets", "tavern"], stop: ["thunder"], levels: [] });
    });

    it("fades the combo out when exactly its scenes are on", () => {
      expect(comboPlan(["camp", "town"], withStorm, ["fire", "tavern"], v))
        .toEqual({ sceneIds: ["camp", "town"], off: true, start: [], stop: ["fire", "tavern"], levels: [] });
    });

    it("leaves General playing when it fades the combo out", () => {
      expect(comboPlan(["camp", "town"], withStorm, ["fire", "crickets", "tavern", "rain"], v))
        .toEqual({ sceneIds: ["camp", "town"], off: true, start: [], stop: ["fire", "crickets", "tavern"], levels: [] });
    });

    it("switches instead of fading out when another scene is on too, or one of its scenes isn't", () => {
      expect(comboPlan(["camp", "town"], withStorm, ["fire", "tavern", "thunder"], v))
        .toMatchObject({ off: false, start: ["crickets"], stop: ["thunder"] });
      expect(comboPlan(["camp", "town"], withStorm, ["fire"], v)).toMatchObject({ off: false, start: ["crickets", "tavern"], stop: [] });
    });

    it("skips scenes that are gone, and does nothing when they all are", () => {
      expect(comboPlan(["nope", "town"], withStorm, ["fire"], v))
        .toEqual({ sceneIds: ["town"], off: false, start: ["tavern"], stop: ["fire"], levels: [] });
      expect(comboPlan(["nope", "gone"], withStorm, ["fire"], v)).toBeNull();
      expect(comboPlan([], withStorm, ["fire"], v)).toBeNull();
    });

    it("counts a scene chosen twice once", () => {
      expect(comboPlan(["town", "town"], withStorm, ["tavern"], v)).toMatchObject({ sceneIds: ["town"], off: true, stop: ["tavern"] });
    });

    it("keeps a layer turned off in its scene off", () => {
      const withOff = withStorm.map(s => (s.id === "camp" ? { ...s, layers: [layer("fire"), { id: "crickets", off: true }] } : s));
      expect(comboPlan(["camp", "town"], withOff, ["crickets"], v)).toMatchObject({ start: ["fire", "tavern"], stop: ["crickets"] });
    });
  });

  describe("sceneForPlaying", () => {
    it("is the scene that owns everything playing, even with some of its layers stopped", () => {
      expect(sceneForPlaying(scenes, ["fire"])).toBe("camp");
      expect(sceneForPlaying(scenes, ["crickets", "fire"])).toBe("camp");
    });

    it("is none when nothing plays", () => {
      expect(sceneForPlaying(scenes, [])).toBeNull();
    });

    it("is none when layers from two scenes play", () => {
      expect(sceneForPlaying(scenes, ["fire", "tavern"])).toBeNull();
    });

    it("ignores General layers, which play alongside any scene", () => {
      expect(sceneForPlaying(scenes, ["fire", "rain"])).toBe("camp");
      expect(sceneForPlaying(scenes, ["rain"])).toBeNull();
    });
  });

  describe("remembering which layers are on", () => {
    it("plays every layer of a scene that hasn't had one turned off", () => {
      expect(layersOn(scenes[0])).toEqual([{ id: "fire" }, { id: "crickets" }]);
    });

    it("turning a layer off is remembered by its scene, and recalling it leaves that layer off", () => {
      const next = remember(scenes, "crickets", false);
      expect(next[0].layers).toEqual([{ id: "fire" }, { id: "crickets", off: true }]);
      expect(layersOn(next[0])).toEqual([{ id: "fire" }]);
      expect(recallPlan(layersOn(next[0]), sceneLayers(next, ["crickets", "tavern"]), volumes)).toEqual({ start: ["fire"], stop: ["crickets", "tavern"], levels: [] });
    });

    it("turning it back on forgets the off", () => {
      expect(remember(remember(scenes, "crickets", false), "crickets", true)[0].layers).toEqual([{ id: "fire" }, { id: "crickets" }]);
    });

    it("changes nothing for a General layer", () => {
      expect(remember(scenes, "rain", false)).toBe(scenes);
    });
  });

  describe("sceneLayers", () => {
    it("keeps only layers some scene owns, so recalling a scene leaves General layers playing", () => {
      expect(sceneLayers(scenes, ["rain", "fire", "tavern", "thunder"])).toEqual(["fire", "tavern"]);
    });
  });

  describe("adoptPlan", () => {
    it("moves unsorted layers in and copies another scene's", () => {
      expect(adoptPlan("camp", scenes, ["rain", "tavern"])).toEqual([{ id: "rain", how: "move" }, { id: "tavern", how: "copy" }]);
    });

    it("skips layers the scene already owns, and repeats", () => {
      expect(adoptPlan("camp", scenes, ["fire", "rain", "rain"])).toEqual([{ id: "rain", how: "move" }]);
    });

    it("copies a General layer that follows a folder, so General keeps it", () => {
      expect(adoptPlan("camp", scenes, ["rain", "storm"], new Set(["storm"]))).toEqual([{ id: "rain", how: "move" }, { id: "storm", how: "copy" }]);
    });
  });

  describe("migrationPlan (scenes saved when layers were shared)", () => {
    const volumes = { fire: 0.5, crickets: 0.5, tavern: 0.5 };

    it("changes nothing for scenes that already own their layers", () => {
      expect(migrationPlan(scenes, volumes)).toEqual({ changed: false, levels: [], copies: [] });
    });

    it("gives the second scene its own copy of a shared layer, at that scene's level", () => {
      const old = [scenes[0], { id: "late", name: "Late", layers: [layer("fire", 0.3), layer("tavern")] }, scenes[1]];
      expect(migrationPlan(old, volumes)).toEqual({
        changed: true,
        levels: [],
        copies: [{ sceneId: "late", layerId: "fire", volume: 0.3 }, { sceneId: "town", layerId: "tavern", volume: undefined }],
      });
    });

    it("moves a saved level onto the layer itself", () => {
      const old = [{ id: "camp", name: "Night Camp", layers: [layer("fire", 0.2), layer("crickets", 0.5)] }];
      expect(migrationPlan(old, volumes)).toEqual({ changed: true, levels: [{ id: "fire", volume: 0.2 }], copies: [] });
    });

    it("drops layers that no longer exist", () => {
      const old = [{ id: "camp", name: "Night Camp", layers: [layer("fire"), layer("gone")] }];
      expect(migrationPlan(old, volumes).changed).toBe(true);
    });
  });
});

describe("normalizeScene", () => {
  it("reads scenes saved before levels existed", () => {
    expect(normalizeScene({ id: "camp", name: "Night Camp", layers: ["fire", "crickets"] }))
      .toEqual({ id: "camp", name: "Night Camp", layers: [{ id: "fire" }, { id: "crickets" }] });
  });

  it("reads a scene saved before colours existed as it was, with no colour", () => {
    const old = { id: "camp", name: "Night Camp", layers: [{ id: "fire", off: true }, { id: "crickets", at: ["calm"] }] };
    const read = normalizeScene(old);
    expect(read).toStrictEqual({ id: "camp", name: "Night Camp", layers: [{ id: "fire", volume: undefined, off: true }, { id: "crickets", volume: undefined, at: ["calm"] }] });
    expect("color" in read).toBe(false);
  });

  it("keeps a scene's colour through a save and a read", () => {
    const scene = normalizeScene({ id: "forest", name: "Forest", color: "#a86c5e", layers: [{ id: "birds" }] });
    expect(scene.color).toBe("#a86c5e");
    expect(normalizeScene(JSON.parse(JSON.stringify(scene)))).toEqual(scene);
  });

  it("drops a colour that isn't # and six hex digits", () => {
    for (const color of ["red", "#abc", "a86c5e", "#a86c5e80", "#a86c5g", " #a86c5e", "#a86c5e;background:url(x)", "", 11168862, null, ["#a86c5e"]]) {
      expect("color" in normalizeScene({ id: "forest", name: "Forest", color, layers: [] })).toBe(false);
    }
  });

  it("reads a colour in capitals in lower case", () => {
    expect(normalizeScene({ id: "forest", name: "Forest", color: "#A86C5E", layers: [] }).color).toBe("#a86c5e");
  });
});

describe("a scene's optional fields", () => {
  it("reads only the valid ones", () => {
    expect(sceneFields({ color: "#a86c5e", name: "Forest" })).toEqual({ color: "#a86c5e" });
    expect(sceneFields({ color: "clay" })).toEqual({});
    expect(sceneFields(undefined)).toEqual({});
  });

  it("a save that leaves a field out keeps what's stored", () => {
    expect(mergeFields({ color: "#a86c5e" }, {})).toEqual({ color: "#a86c5e" });
    expect(mergeFields({ color: "#a86c5e" }, { color: undefined })).toEqual({ color: "#a86c5e" });
  });

  it("null clears a field, and a new value replaces it", () => {
    expect(mergeFields({ color: "#a86c5e" }, { color: null })).toEqual({});
    expect(mergeFields({ color: "#a86c5e" }, { color: "#5C875D" })).toEqual({ color: "#5c875d" });
    expect(mergeFields({}, { color: "#5c875d" })).toEqual({ color: "#5c875d" });
  });

  it("a value that isn't valid changes nothing", () => {
    expect(mergeFields({ color: "#a86c5e" }, { color: "moss" })).toEqual({ color: "#a86c5e" });
    expect(mergeFields({}, { color: "moss" })).toEqual({});
  });
});

describe("a scene's location and time", () => {
  it("come through a save and a read", () => {
    const scene = normalizeScene({ id: "fd", name: "Forest Day", color: "#5c875d", location: "Forest", time: "day", layers: [{ id: "birds" }] });
    expect(scene).toMatchObject({ color: "#5c875d", location: "Forest", time: "day" });
    expect(normalizeScene(JSON.parse(JSON.stringify(scene)))).toEqual(scene);
  });

  it("read a scene saved before they existed as it was, with neither", () => {
    const read = normalizeScene({ id: "camp", name: "Night Camp", layers: [{ id: "fire" }] });
    expect("location" in read).toBe(false);
    expect("time" in read).toBe(false);
  });

  it("keep the location as typed, without the spaces round it", () => {
    expect(sceneFields({ location: "  Old  Forest " })).toEqual({ location: "Old  Forest" });
    expect(sceneFields({ location: "<b>Forest</b>" })).toEqual({ location: "<b>Forest</b>" });
  });

  it("drop a location that is empty or isn't text, and a time that isn't Day or Night", () => {
    for (const location of ["", "   ", 7, null, ["Forest"], { name: "Forest" }]) expect(sceneFields({ location, time: "day" })).toEqual({});
    for (const time of ["dusk", "Day", "", 1, null, ["day"]]) expect(sceneFields({ location: "Forest", time })).toEqual({ location: "Forest" });
  });

  it("drop a time that has no location", () => {
    expect(sceneFields({ time: "night" })).toEqual({});
    expect("time" in normalizeScene({ id: "x", name: "X", time: "night", layers: [] })).toBe(false);
  });

  it("a save that leaves them out keeps them, as a macro written before them would", () => {
    const stored = { color: "#a86c5e", location: "Forest", time: "night" as const };
    expect(mergeFields(stored, {})).toEqual(stored);
    expect(mergeFields(stored, { color: null })).toEqual({ location: "Forest", time: "night" });
  });

  it("a save can set the time alone, beside the stored location", () => {
    expect(mergeFields({ location: "Forest" }, { time: "night" })).toEqual({ location: "Forest", time: "night" });
    expect(mergeFields({ location: "Forest", time: "night" }, { time: "day" })).toEqual({ location: "Forest", time: "day" });
  });

  it("null clears the time, for Any time, and leaves the location", () => {
    expect(mergeFields({ location: "Forest", time: "night" }, { time: null })).toEqual({ location: "Forest" });
  });

  it("a time left with no location is dropped on save", () => {
    expect(mergeFields({ location: "Forest", time: "night" }, { location: null })).toEqual({});
    expect(mergeFields({}, { time: "night" })).toEqual({});
    expect(mergeFields({ color: "#a86c5e" }, { location: null, time: "day" })).toEqual({ color: "#a86c5e" });
  });

  it("a location or time that isn't valid changes nothing", () => {
    const stored = { location: "Forest", time: "night" as const };
    expect(mergeFields(stored, { location: "  " })).toEqual(stored);
    expect(mergeFields(stored, { time: "dusk" as any })).toEqual(stored);
  });
});

describe("a scene's group", () => {
  it("comes through a save and a read", () => {
    const scene = normalizeScene({ id: "fd", name: "Forest Day", color: "#5c875d", location: "Forest", time: "day", group: "Travel", layers: [{ id: "birds" }] });
    expect(scene).toMatchObject({ color: "#5c875d", location: "Forest", time: "day", group: "Travel" });
    expect(normalizeScene(JSON.parse(JSON.stringify(scene)))).toEqual(scene);
  });

  it("reads a scene saved before groups as it was, with none", () => {
    const read = normalizeScene({ id: "camp", name: "Night Camp", layers: [{ id: "fire" }] });
    expect("group" in read).toBe(false);
    expect(Object.keys(read)).toEqual(["id", "name", "layers"]);
  });

  it("is kept as typed, without the spaces round it, and cut at 40 characters", () => {
    expect(sceneFields({ group: "  Long  Road " })).toEqual({ group: "Long  Road" });
    expect(sceneFields({ group: "<b>Road</b>" })).toEqual({ group: "<b>Road</b>" });
    expect(sceneFields({ group: "x".repeat(55) })).toEqual({ group: "x".repeat(40) });
  });

  it("is dropped when it is empty or isn't text", () => {
    for (const group of ["", "   ", 7, null, ["Road"], { name: "Road" }]) expect(sceneFields({ group, color: "#a86c5e" })).toEqual({ color: "#a86c5e" });
  });

  it("needs no location, and stays when the location goes", () => {
    expect(sceneFields({ group: "Road" })).toEqual({ group: "Road" });
    expect(mergeFields({ location: "Forest", time: "night", group: "Road" }, { location: null })).toEqual({ group: "Road" });
  });

  it("a save that leaves it out keeps it, as a macro written before groups would", () => {
    const stored = { color: "#a86c5e", location: "Forest", time: "night" as const, group: "Road" };
    expect(mergeFields(stored, {})).toEqual(stored);
    expect(mergeFields(stored, { group: undefined })).toEqual(stored);
    expect(mergeFields(stored, { color: null, location: "Harbour" })).toEqual({ location: "Harbour", time: "night", group: "Road" });
  });

  it("null clears it, a new name replaces it, and a name that isn't one changes nothing", () => {
    expect(mergeFields({ color: "#a86c5e", group: "Road" }, { group: null })).toEqual({ color: "#a86c5e" });
    expect(mergeFields({ group: "Road" }, { group: " Sea " })).toEqual({ group: "Sea" });
    expect(mergeFields({}, { group: "Sea" })).toEqual({ group: "Sea" });
    expect(mergeFields({ group: "Road" }, { group: "   " })).toEqual({ group: "Road" });
    expect(mergeFields({ group: "Road" }, { group: 7 as any })).toEqual({ group: "Road" });
  });
});

describe("the time of day swaps scenes that share a location", () => {
  // Forest has a Day scene, a Night scene and a river that runs at any time. Storm and Camp have no location.
  const forestDay: SoundScene = { id: "fd", name: "Forest Day", location: "Forest", time: "day", layers: [{ id: "birds" }, { id: "leaves" }] };
  const forestNight: SoundScene = { id: "fn", name: "Forest Night", location: "forest", time: "night", layers: [{ id: "owls" }, { id: "crickets" }] };
  const river: SoundScene = { id: "fr", name: "Forest River", location: "Forest", layers: [{ id: "water" }] };
  const storm: SoundScene = { id: "storm", name: "Storm", layers: [{ id: "rain" }] };
  const scenes = [forestDay, forestNight, river, storm];
  const vols = { birds: 0.5, leaves: 0.5, owls: 0.5, crickets: 0.5, water: 0.5, rain: 0.5, thunder: 0.5 };
  const plan = (all: SoundScene[], playing: string[], time: "day" | "night", held: string[] = [], level: "calm" | "tense" | "battle" = "calm") =>
    timePlan(all, playing, vols, time, level, held);

  it("one scene fades to its partner", () => {
    expect(plan(scenes, ["birds", "leaves"], "night")).toMatchObject({
      start: ["owls", "crickets"], stop: ["birds", "leaves"], levels: [], held: [], swaps: [{ from: "fd", to: "fn" }], starting: ["fn"],
    });
    expect(plan(scenes, ["owls", "crickets"], "day")).toMatchObject({ start: ["birds", "leaves"], stop: ["owls", "crickets"] });
  });

  it("stacked scenes, an Any time scene and General are left alone", () => {
    // Forest Day with the river and the storm stacked on it, and thunder in General.
    const p = plan(scenes, ["birds", "leaves", "water", "rain", "thunder"], "night");
    expect(p.start).toEqual(["owls", "crickets"]);
    expect(p.stop).toEqual(["birds", "leaves"]);
    expect(p.swaps).toEqual([{ from: "fd", to: "fn" }]);
  });

  it("a scene with a location and Any time never swaps", () => {
    expect(plan(scenes, ["water"], "night")).toMatchObject({ start: [], stop: [], swaps: [] });
    expect(plan(scenes, ["water"], "day")).toMatchObject({ start: [], stop: [], swaps: [] });
  });

  it("the partner keeps a layer turned off in it off, and comes in with what it plays at the tension level", () => {
    const night: SoundScene = { ...forestNight, layers: [{ id: "owls", off: true }, { id: "crickets" }, { id: "rain", at: ["tense"] }] };
    expect(plan([forestDay, night], ["birds"], "night").start).toEqual(["crickets"]);
    expect(plan([forestDay, night], ["birds"], "night", [], "tense").start).toEqual(["crickets", "rain"]);
  });

  it("a partner with nothing at the tension level is held, lit and silent", () => {
    const night: SoundScene = { ...forestNight, layers: [{ id: "owls", at: ["tense"] }] };
    expect(plan([forestDay, night], ["birds", "leaves"], "night")).toMatchObject({ start: [], stop: ["birds", "leaves"], held: ["fn"], starting: ["fn"] });
  });

  it("a held scene that swaps comes off the held list, or it would stay lit", () => {
    const day: SoundScene = { ...forestDay, layers: [{ id: "birds", at: ["tense"] }] };
    // Forest Day is on with nothing at Calm, and so is a held storm, which has no partner and stays held.
    const held = plan([day, forestNight, storm], [], "night", ["fd", "storm"]);
    expect(held).toMatchObject({ start: ["owls", "crickets"], stop: [], held: ["storm"], swaps: [{ from: "fd", to: "fn" }] });
  });

  it("a partner that is empty, or has every layer off, is no partner: the scene keeps playing", () => {
    const empty: SoundScene = { ...forestNight, layers: [] };
    const allOff: SoundScene = { ...forestNight, layers: [{ id: "owls", off: true }, { id: "crickets", off: true }] };
    const gone: SoundScene = { ...forestNight, layers: [{ id: "deleted" }] };
    for (const night of [empty, allOff, gone]) {
      expect(plan([forestDay, night], ["birds", "leaves"], "night")).toMatchObject({ start: [], stop: [], held: [], swaps: [] });
      expect(timePartner([forestDay, night], forestDay, "night", vols)).toBeUndefined();
    }
  });

  it("a scene already at the new time stays put, so a second Day scene doesn't turn into the first", () => {
    const meadow: SoundScene = { id: "fd2", name: "Forest Meadow", location: "Forest", time: "day", layers: [{ id: "water" }] };
    expect(plan([forestDay, meadow, forestNight], ["water"], "day")).toMatchObject({ start: [], stop: [], swaps: [] });
    // And from Night, the first Day scene in the list is the one that comes in.
    expect(plan([forestDay, meadow, forestNight], ["owls"], "day").starting).toEqual(["fd"]);
    expect(plan([meadow, forestDay, forestNight], ["owls"], "day").starting).toEqual(["fd2"]);
  });

  it("a partner that's already on is left as it plays, and the other scene still leaves", () => {
    // Both Forest scenes are stacked, Forest Night with only its crickets on.
    const p = plan(scenes, ["birds", "leaves", "crickets"], "night");
    expect(p).toMatchObject({ start: [], stop: ["birds", "leaves"], swaps: [{ from: "fd", to: "fn" }], starting: [] });
  });

  it("a layer turned on by hand in the scene that leaves stops with it", () => {
    const day: SoundScene = { ...forestDay, layers: [{ id: "birds" }, { id: "leaves", at: ["tense"] }] };
    // Leaves waits for Tense and was turned on by hand at Calm.
    expect(plan([day, forestNight], ["birds", "leaves"], "night").stop).toEqual(["birds", "leaves"]);
  });

  it("asked for the time the table is already at, still swaps a scene started by hand", () => {
    // The table is at Day and Forest Night was played by hand. The plan doesn't know the time before: Day is Day.
    expect(plan(scenes, ["owls", "crickets"], "day")).toMatchObject({ start: ["birds", "leaves"], stop: ["owls", "crickets"] });
  });

  it("two scenes that leave for the same partner start it once", () => {
    const dusk: SoundScene = { id: "fn2", name: "Forest Dusk", location: "Forest", time: "night", layers: [{ id: "water" }] };
    const p = plan([forestDay, forestNight, dusk], ["owls", "water"], "day");
    expect(p).toMatchObject({ start: ["birds", "leaves"], stop: ["owls", "water"], starting: ["fd"] });
  });

  it("scenes with no location and no time hear no change on a flip", () => {
    const old: SoundScene[] = [
      { id: "camp", name: "Camp", layers: [{ id: "birds" }, { id: "leaves", at: ["tense"] }] },
      { id: "town", name: "Town", layers: [{ id: "owls" }] },
      { id: "siege", name: "Siege", layers: [{ id: "rain", at: ["tense"] }] },
    ];
    for (const time of ["day", "night"] as const) {
      expect(plan(old, ["birds", "owls", "thunder"], time, ["siege"])).toEqual({ start: [], stop: [], levels: [], held: ["siege"], swaps: [], starting: [] });
    }
  });

  describe("while the ambience is paused", () => {
    it("the paused scene gives way to its partner, and General stays in the list", () => {
      expect(pausedTimePlan(scenes, ["birds", "leaves", "thunder"], ["fd"], vols, "night")).toEqual({ resume: ["thunder"], resumeScenes: ["fn"] });
      // The tap then brings back the partner and the General layer that was on.
      expect(resumePlan(scenes, ["thunder"], ["fn"], vols, "calm").start).toEqual(["owls", "crickets", "thunder"]);
    });

    it("a scene noted only by its layers, as the last scene to go quiet is, swaps too", () => {
      expect(pausedTimePlan(scenes, ["owls"], [], vols, "day")).toEqual({ resume: [], resumeScenes: ["fd"] });
    });

    it("leaves the other paused scenes as they were", () => {
      expect(pausedTimePlan(scenes, ["birds", "water", "rain"], ["fd", "fr", "storm"], vols, "night"))
        .toEqual({ resume: ["water", "rain"], resumeScenes: ["fn", "fr", "storm"] });
    });

    it("changes nothing when no paused scene has a partner for the new time", () => {
      expect(pausedTimePlan(scenes, ["birds", "leaves"], ["fd"], vols, "day")).toBeNull();
      expect(pausedTimePlan(scenes, ["water", "rain", "thunder"], ["fr", "storm"], vols, "night")).toBeNull();
      expect(pausedTimePlan(scenes, [], [], vols, "night")).toBeNull();
    });
  });
});

describe("nameFor", () => {
  it("names a scene saved from the deck after its layers", () => {
    expect(nameFor(["campfire", "crickets"])).toBe("campfire + crickets");
    expect(nameFor([])).toBe("Quiet");
    expect(nameFor(["a very long layer name", "and another long one"]).length).toBe(32);
  });
});

describe("deck commands", () => {
  it("accepts scene recall, scene stack and layer toggle, and no longer scene save", () => {
    expect(PluginMessageSchema.safeParse({ type: "scene.recall", sceneId: "camp" }).success).toBe(true);
    expect(PluginMessageSchema.safeParse({ type: "scene.stack", sceneId: "camp" }).success).toBe(true);
    expect(PluginMessageSchema.safeParse({ type: "scene.save", sceneId: "camp" }).success).toBe(false);
    expect(PluginMessageSchema.safeParse({ type: "scene.multi", sceneId: "camp" }).success).toBe(false);
    expect(PluginMessageSchema.safeParse({ type: "layer.toggle", soundId: "fire" }).success).toBe(true);
    expect(PluginMessageSchema.safeParse({ type: "scene.recall" }).success).toBe(false);
  });

  it("accepts a Scene Combo with one or more scenes", () => {
    expect(PluginMessageSchema.safeParse({ type: "scene.combo", sceneIds: ["camp", "town"] }).success).toBe(true);
    expect(PluginMessageSchema.safeParse({ type: "scene.combo", sceneIds: ["camp"] }).success).toBe(true);
    expect(PluginMessageSchema.safeParse({ type: "scene.combo", sceneIds: [] }).success).toBe(false);
    expect(PluginMessageSchema.safeParse({ type: "scene.combo", sceneIds: "camp" }).success).toBe(false);
    expect(PluginMessageSchema.safeParse({ type: "scene.combo", sceneIds: [1] }).success).toBe(false);
    expect(PluginMessageSchema.safeParse({ type: "scene.combo" }).success).toBe(false);
  });
});

describe("sceneCandidates", () => {
  const layers = [
    { id: "fire", name: "Campfire", path: "music/amb/campfire.ogg" },
    { id: "crk", name: "Crickets", path: "music/amb/crickets.ogg" },
  ];
  const track = (path: string, name: string, folder: string) => ({ path, name, folder, haystack: `${name} ${folder}`.toLowerCase() });
  const tracks = [
    track("music/amb/campfire.ogg", "Campfire", "amb"),
    track("music/amb/rain.ogg", "Rain", "amb"),
    track("music/town/tavern.ogg", "Tavern", "town"),
  ];

  it("offers only layers not in the scene when the search is empty", () => {
    expect(sceneCandidates(layers, new Set(["fire"]), tracks, "")).toEqual([{ id: "crk", name: "Crickets", where: "Ambient layer" }]);
  });

  it("searches layers first, then Library files that aren't layers yet", () => {
    expect(sceneCandidates(layers, new Set(), tracks, "a").map(c => c.name)).toEqual(["Campfire", "Rain", "Tavern"]);
    expect(sceneCandidates(layers, new Set(), tracks, "rain")).toEqual([{ path: "music/amb/rain.ogg", name: "Rain", where: "amb" }]);
  });

  it("leaves out Library files already added to the editor", () => {
    expect(sceneCandidates(layers, new Set(["music/amb/rain.ogg"]), tracks, "rain")).toEqual([]);
  });

  it("stops at the limit", () => {
    expect(sceneCandidates(layers, new Set(), tracks, "a", 2)).toHaveLength(2);
  });

  describe("cues (T5)", () => {
    const sheets: Record<string, { id: string; name: string }[]> = {
      "music/amb/rain.ogg": [{ id: "soft", name: "Soft" }, { id: "storm", name: "Storm" }],
    };
    const cuesOf = (path: string) => sheets[path] ?? [];

    it("lists a file's cues right after it", () => {
      expect(sceneCandidates(layers, new Set(), tracks, "rain", 8, cuesOf)).toEqual([
        { path: "music/amb/rain.ogg", name: "Rain", where: "amb" },
        { path: "music/amb/rain.ogg", cue: "soft", name: "Rain · Soft", where: "Cue · amb" },
        { path: "music/amb/rain.ogg", cue: "storm", name: "Rain · Storm", where: "Cue · amb" },
      ]);
    });

    it("finds a cue by its own name", () => {
      expect(sceneCandidates(layers, new Set(), tracks, "storm", 8, cuesOf).map(c => c.name)).toEqual(["Rain · Storm"]);
    });

    it("leaves out cues already in the scene or already a layer, but keeps the whole file", () => {
      const withLayer = [...layers, { id: "r", name: "Rain · Soft", path: "music/amb/rain.ogg", cue: "soft" }];
      expect(sceneCandidates(withLayer, new Set(["r", soundKey("music/amb/rain.ogg", "storm")]), tracks, "rain", 8, cuesOf).map(c => c.name))
        .toEqual(["Rain"]);
    });
  });
});

describe("levels as Foundry stores them", () => {
  it("rounds to Foundry's 0.01 step", () => {
    expect(roundLevel(0.2529822)).toBe(0.25);
  });

  it("a scene saved with an unrounded level doesn't re-send it when the layer already holds the rounded one", () => {
    expect(recallPlan([{ id: "a", volume: 0.2529822 }], ["a"], { a: 0.25 }).levels).toEqual([]);
    expect(recallPlan([{ id: "a", volume: 0.3 }], ["a"], { a: 0.25 }).levels).toEqual([{ id: "a", volume: 0.3 }]);
  });
});

describe("reordering scenes", () => {
  const scenes = ["forest", "cave", "town", "storm"].map(id => ({ id, name: id, layers: [] }));
  const ids = (list: { id: string }[]) => list.map(s => s.id);

  it("moves a scene to the front", () => {
    expect(ids(reorder(scenes, "town", "forest"))).toEqual(["town", "forest", "cave", "storm"]);
  });

  it("moves a scene to the end", () => {
    expect(ids(reorder(scenes, "forest", null))).toEqual(["cave", "town", "storm", "forest"]);
  });

  it("moves a scene between two others, from either side", () => {
    expect(ids(reorder(scenes, "storm", "cave"))).toEqual(["forest", "storm", "cave", "town"]);
    expect(ids(reorder(scenes, "forest", "storm"))).toEqual(["cave", "town", "forest", "storm"]);
  });

  it("keeps the scenes themselves, and leaves the list it was given alone", () => {
    const next = reorder(scenes, "town", "forest");
    expect(next[0]).toBe(scenes[2]);
    expect(ids(scenes)).toEqual(["forest", "cave", "town", "storm"]);
  });

  it("does nothing for a scene that isn't there, or a place that isn't", () => {
    expect(reorder(scenes, "gone", "forest")).toBe(scenes);
    expect(reorder(scenes, "town", "gone")).toBe(scenes);
  });

  it("does nothing when the scene is already there", () => {
    expect(reorder(scenes, "cave", "cave")).toBe(scenes);
    expect(reorder(scenes, "cave", "town")).toBe(scenes);
    expect(reorder(scenes, "storm", null)).toBe(scenes);
  });

  it("finds the place one step up or down", () => {
    expect(stepBefore(scenes, "cave", -1)).toBe("forest");
    expect(stepBefore(scenes, "cave", 1)).toBe("storm");
    expect(stepBefore(scenes, "town", 1)).toBeNull();
    expect(ids(reorder(scenes, "cave", stepBefore(scenes, "cave", 1)!))).toEqual(["forest", "town", "cave", "storm"]);
  });

  it("has no step up from the first, down from the last, or for a scene that isn't there", () => {
    expect(stepBefore(scenes, "forest", -1)).toBeUndefined();
    expect(stepBefore(scenes, "storm", 1)).toBeUndefined();
    expect(stepBefore(scenes, "gone", 1)).toBeUndefined();
  });

  it("a drop into a gap names the scene it lands before, or the end", () => {
    const order = ids(scenes);
    expect(dropBefore(order, "town", 0)).toBe("forest");
    expect(dropBefore(order, "forest", 2)).toBe("town");
    expect(dropBefore(order, "forest", 4)).toBeNull();
    // Past the last gap is the end too.
    expect(dropBefore(order, "forest", 9)).toBeNull();
  });

  it("a drop into either gap beside the scene itself moves nothing", () => {
    const order = ids(scenes);
    expect(dropBefore(order, "cave", 1)).toBeUndefined();
    expect(dropBefore(order, "cave", 2)).toBeUndefined();
    expect(dropBefore(order, "storm", 4)).toBeUndefined();
    expect(dropBefore(order, "gone", 0)).toBeUndefined();
  });

  it("says where a scene sits", () => {
    const named = [{ id: "day", name: "Forest Day" }, { id: "night", name: "Forest Night" }, { id: "cave", name: "Cave" }];
    expect(placeText(named, "night")).toBe("Forest Night, 2 of 3");
    expect(placeText(named, "gone")).toBeNull();
  });
});
