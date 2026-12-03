import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FoundryMessageSchema, PluginMessageSchema } from "@music-deck/shared/protocol";
import {
  comboPlan, heldScenes, layersOn, levelPlan, normalizeScene, recallPlan, remember, sceneForPlaying, scenesPlaying, stackPlan,
  type SoundScene,
} from "../src/scenes";
import {
  CALM, battleBegins, battleEnds, normalizeAt, playsAt, readTension, recoverTension, stepLevel, waitLabel,
} from "../src/tension-level";
import { tensionSwitch, waitTag } from "../src/ui/view-model";

const volumes = { birds: 0.5, fire: 0.5, wind: 0.5, wolves: 0.5, drums: 0.5, rain: 0.5, storm: 0.5 };

/** Forest Camp: birds at Calm, the campfire at Calm and Tense, wind and wolves at Tense, war drums at Battle. */
const forest: SoundScene = {
  id: "forest", name: "Forest Camp", layers: [
    { id: "birds", at: ["calm"] },
    { id: "fire", at: ["calm", "tense"] },
    { id: "wind", at: ["tense"] },
    { id: "wolves", at: ["tense"], off: true },
    { id: "drums", at: ["battle"] },
  ],
};
const storm: SoundScene = { id: "storm", name: "Storm", layers: [{ id: "storm", at: ["tense"] }] };
const town: SoundScene = { id: "town", name: "Town", layers: [{ id: "rain" }] };
const scenes = [forest, storm, town];
const ids = (layers: { id: string }[]) => layers.map(l => l.id);

describe("tension level", () => {
  it("reads a missing or broken flag as Calm", () => {
    expect(readTension(undefined)).toEqual(CALM);
    expect(readTension({ level: "panic" })).toEqual(CALM);
    expect(readTension({ level: "tense", back: "calm" })).toEqual({ level: "tense", back: null });
    expect(readTension({ level: "battle", back: "tense" })).toEqual({ level: "battle", back: "tense" });
    expect(readTension({ level: "battle" })).toEqual({ level: "battle", back: "calm" });
  });

  it("stores every level, or none, as nothing", () => {
    expect(normalizeAt(undefined)).toBeUndefined();
    expect(normalizeAt([])).toBeUndefined();
    expect(normalizeAt(["battle", "calm", "tense"])).toBeUndefined();
    expect(normalizeAt(["tense", "calm", "tense", "loud"])).toEqual(["calm", "tense"]);
    expect(normalizeAt("tense")).toBeUndefined();
  });

  it("a layer with no levels plays at every level", () => {
    expect(playsAt(undefined, "battle")).toBe(true);
    expect(playsAt(["tense"], "calm")).toBe(false);
    expect(playsAt(["tense"], "tense")).toBe(true);
    expect(playsAt(["tense"], undefined)).toBe(true);
    expect(waitLabel(["tense", "battle"])).toBe("Tense, Battle");
  });

  it("a battle remembers the level it began at and goes back to it", () => {
    const tense = { level: "tense" as const, back: null };
    const fighting = battleBegins(tense);
    expect(fighting).toEqual({ level: "battle", back: "tense" });
    // Begin Combat during a battle the ▶ began keeps the level the first one came from.
    expect(battleBegins(fighting)).toBe(fighting);
    expect(battleEnds(fighting)).toEqual({ level: "tense", back: null });
    expect(battleEnds(battleBegins(CALM))).toEqual(CALM);
  });

  it("Calm or Tense chosen during a battle wins over the level before it", () => {
    expect(battleEnds({ level: "battle", back: "tense" }, "calm")).toEqual(CALM);
    expect(battleEnds(CALM, "tense")).toEqual({ level: "tense", back: null });
    // The end of a battle that isn't on changes nothing.
    expect(battleEnds({ level: "tense", back: null })).toEqual({ level: "tense", back: null });
  });

  it("Step flips Calm and Tense, and leaves Battle for the level before", () => {
    expect(stepLevel(CALM)).toBe("tense");
    expect(stepLevel({ level: "tense", back: null })).toBe("calm");
    expect(stepLevel({ level: "battle", back: "tense" })).toBe("tense");
  });

  it("after a reload, the level agrees with the Battle deck", () => {
    expect(recoverTension({ level: "battle", back: "tense" }, false)).toEqual({ level: "tense", back: null });
    expect(recoverTension({ level: "tense", back: null }, true)).toEqual({ level: "battle", back: "tense" });
    expect(recoverTension({ level: "battle", back: "calm" }, true)).toBeNull();
    expect(recoverTension(CALM, false)).toBeNull();
  });
});

describe("scene layers and the level", () => {
  it("a layer plays when it isn't off and the level is one of its", () => {
    expect(ids(layersOn(forest, "calm"))).toEqual(["birds", "fire"]);
    // Wolves are Tense but turned off by hand: off wins.
    expect(ids(layersOn(forest, "tense"))).toEqual(["fire", "wind"]);
    expect(ids(layersOn(forest, "battle"))).toEqual(["drums"]);
    expect(ids(layersOn(forest))).toEqual(["birds", "fire", "wind", "drums"]);
  });

  it("recallPlan leaves out layers waiting for another level", () => {
    expect(recallPlan(forest.layers, ["wind"], volumes, "calm")).toEqual({ start: ["birds", "fire"], stop: ["wind"], levels: [] });
    // Without a level it's as before: every layer the list names.
    expect(recallPlan(forest.layers, [], volumes).start).toEqual(["birds", "fire", "wind", "wolves", "drums"]);
  });

  it("stackPlan brings in only the layers at this level", () => {
    expect(stackPlan("forest", scenes, ["rain"], volumes, "tense")).toEqual({ start: ["fire", "wind"], stop: [], levels: [] });
  });

  it("stackPlan turns a held scene off, with nothing to stop", () => {
    expect(stackPlan("storm", scenes, ["rain"], volumes, "calm", ["storm"])).toEqual({ start: [], stop: [], levels: [] });
  });

  it("comboPlan plays the chosen scenes' layers at this level, and counts a held scene as on", () => {
    expect(comboPlan(["forest", "storm"], scenes, ["rain"], volumes, "tense")).toMatchObject({ off: false, start: ["fire", "wind", "storm"], stop: ["rain"] });
    expect(comboPlan(["forest", "storm"], scenes, ["birds"], volumes, "calm", ["storm"])).toMatchObject({ off: true, stop: ["birds"] });
  });

  it("old scenes play exactly as before at every level", () => {
    for (const level of ["calm", "tense", "battle"] as const) {
      expect(recallPlan(layersOn(town, level), ["birds"], volumes, level)).toEqual({ start: ["rain"], stop: ["birds"], levels: [] });
    }
  });
});

describe("levelPlan: the level changes", () => {
  it("fades the playing scenes' layers to the new level and leaves General and other scenes alone", () => {
    // Forest at Calm, with a General thunder layer playing.
    const plan = levelPlan(scenes, ["birds", "fire", "thunder"], { ...volumes, thunder: 0.5 }, "tense");
    expect(plan).toEqual({ start: ["wind"], stop: ["birds"], levels: [], held: [] });
  });

  it("stops a layer turned on by hand while it waited", () => {
    // At Calm, wind (Tense only) was turned on by hand. Going to Battle it follows its levels again.
    expect(levelPlan(scenes, ["birds", "fire", "wind"], volumes, "battle")).toEqual({ start: ["drums"], stop: ["birds", "fire", "wind"], levels: [], held: [] });
  });

  it("holds a playing scene with nothing at the new level, and brings it back later", () => {
    const toCalm = levelPlan(scenes, ["storm", "fire", "wind"], volumes, "calm");
    expect(toCalm).toEqual({ start: ["birds"], stop: ["storm", "wind"], levels: [], held: ["storm"] });
    const back = levelPlan(scenes, ["birds", "fire"], volumes, "tense", toCalm.held);
    expect(back).toEqual({ start: ["wind", "storm"], stop: ["birds"], levels: [], held: [] });
  });

  it("does nothing when no scene is playing", () => {
    expect(levelPlan(scenes, ["thunder"], { ...volumes, thunder: 0.5 }, "battle")).toEqual({ start: [], stop: [], levels: [], held: [] });
  });

  it("a held scene counts as playing, so its key stays lit", () => {
    expect(scenesPlaying(scenes, ["birds"], ["storm"])).toEqual(["forest", "storm"]);
    expect(sceneForPlaying(scenes, [], ["storm"])).toBe("storm");
    expect(heldScenes(scenes, ["forest", "storm", "town"], volumes, "calm")).toEqual(["storm"]);
    // A scene whose layers are all off by hand isn't held: it's simply quiet.
    expect(heldScenes([{ id: "q", name: "Q", layers: [{ id: "rain", off: true }] }], ["q"], volumes, "calm")).toEqual([]);
  });
});

describe("storing levels on a scene", () => {
  it("normalizeScene keeps a layer's levels and drops all three", () => {
    expect(normalizeScene({ id: "s", name: "S", layers: [{ id: "a", at: ["tense"] }, { id: "b", at: ["calm", "tense", "battle"] }, { id: "c", off: true }, "d"] }))
      .toEqual({ id: "s", name: "S", layers: [{ id: "a", volume: undefined, at: ["tense"] }, { id: "b", volume: undefined }, { id: "c", volume: undefined, off: true }, { id: "d" }] });
  });

  it("turning a layer off or on keeps its levels", () => {
    const off = remember(scenes, "wind", false);
    expect(off[0].layers[2]).toEqual({ id: "wind", at: ["tense"], off: true });
    expect(remember(off, "wind", true)[0].layers[2]).toEqual({ id: "wind", at: ["tense"] });
  });
});

describe("the tab", () => {
  it("the switch presses the current level, and each part has a word and an icon", () => {
    const parts = tensionSwitch({ level: "tense", back: null });
    expect(parts.map(p => [p.name, p.on])).toEqual([["Calm", false], ["Tense", true], ["Battle", false]]);
    expect(parts.every(p => p.icon.startsWith("fa-"))).toBe(true);
    expect(tensionSwitch({ level: "battle", back: "calm" })[0].tip).toBe("Calm: end the battle and go to Calm");
  });

  it("the switch's icons are the ones the Stream Deck's Tension keys draw", () => {
    // The plugin copies these icons' shapes (LEVEL_GLYPHS in deck-plugin/src/feedback.ts). Change one, change both.
    expect(tensionSwitch({ level: "calm", back: null }).map(p => p.icon)).toEqual(["fa-feather", "fa-eye", "fa-khanda"]);
  });

  it("the switch's buttons outrank the tab's general button rule, so they keep their own text size", () => {
    const css = readFileSync(new URL("../styles/music-deck.css", import.meta.url), "utf8");
    // `.music-deck-tab.md-deck-view button:where(...)` sets font: inherit at (0,2,1); a class-only rule loses to it.
    expect(css).toMatch(/\.md-deck-view button\.md-tension-btn \{[^}]*font-size: var\(--md-fs-meta\)/);
    expect(css).toMatch(/\.md-deck-view button\.md-time-follow \{[^}]*flex: 1\.5 1 0/);
    expect(css).not.toMatch(/\.md-deck-view \.md-tension-btn \{/);
    expect(css).not.toMatch(/\.md-deck-view \.md-time-follow \{/);
  });

  it("a waiting layer gets a tag naming its levels; one off by hand doesn't", () => {
    expect(waitTag(["tense"], "calm", false, false)?.label).toBe("Tense");
    expect(waitTag(["tense", "battle"], "calm", false, true)?.tip).toMatch(/Turned on by hand/);
    expect(waitTag(["tense"], "calm", true, false)).toBeNull();
    expect(waitTag(["tense"], "tense", false, false)).toBeNull();
    expect(waitTag(undefined, "battle", false, false)).toBeNull();
  });
});

describe("protocol 12", () => {
  it("accepts a Tension key's level or step, and nothing else", () => {
    for (const level of ["calm", "tense", "battle", "step"]) expect(PluginMessageSchema.safeParse({ type: "tension.set", level }).success).toBe(true);
    expect(PluginMessageSchema.safeParse({ type: "tension.set", level: "panic" }).success).toBe(false);
    expect(PluginMessageSchema.safeParse({ type: "tension.set" }).success).toBe(false);
  });

  it("sends the level in the deck state", () => {
    const state = {
      fader: 0, musicVol: 0.8, muted: false, ambientVol: 0.6, ambientMuted: false, sfxVol: 1, sfxMuted: false, panic: false, sceneVols: {}, battle: 0, battleVol: 0.3, fading: false,
      decks: [], ambient: { on: false, names: "", layers: [] }, sfx: [], scenes: [], scenesOn: [], battleDeck: null, scores: [],
    };
    expect(FoundryMessageSchema.safeParse({ type: "state", state: { ...state, tension: "tense" } }).success).toBe(true);
    expect(FoundryMessageSchema.safeParse({ type: "state", state }).success).toBe(false);
  });
});

describe("protocol 12: Scores and the two queues", () => {
  const deck = { id: "A", track: "Forest", path: "music/forest.ogg", playing: true, cue: null, queue: "tense", hasTense: true, score: "s1" };
  const state = {
    fader: 0, musicVol: 0.8, muted: false, ambientVol: 0.6, ambientMuted: false, sfxVol: 1, sfxMuted: false, panic: false, sceneVols: {}, battle: 0, battleVol: 0.3, fading: false,
    ambient: { on: false, names: "", layers: [] }, sfx: [], scenes: [], scenesOn: [], battleDeck: null, tension: "tense",
    decks: [deck], scores: [{ id: "s1", name: "Forest score" }],
  };

  it("carries each deck's queue, whether it has a Tense queue, its loaded Score, and the Scores", () => {
    const parsed = FoundryMessageSchema.parse({ type: "state", state });
    expect(parsed.type === "state" && parsed.state.decks[0]).toMatchObject({ queue: "tense", hasTense: true, score: "s1" });
    expect(parsed.type === "state" && parsed.state.scores).toEqual([{ id: "s1", name: "Forest score" }]);
    expect(FoundryMessageSchema.safeParse({ type: "state", state: { ...state, decks: [{ ...deck, queue: "battle" }] } }).success).toBe(false);
    expect(FoundryMessageSchema.safeParse({ type: "state", state: { ...state, decks: [{ ...deck, score: null }] } }).success).toBe(true);
    const { scores: _scores, ...noScores } = state;
    expect(FoundryMessageSchema.safeParse({ type: "state", state: noScores }).success).toBe(false);
  });

  it("accepts score.load onto A, B or the other deck, and nothing else", () => {
    for (const target of ["A", "B", "other"]) expect(PluginMessageSchema.safeParse({ type: "score.load", scoreId: "s1", target }).success).toBe(true);
    expect(PluginMessageSchema.safeParse({ type: "score.load", scoreId: "s1", target: "battle" }).success).toBe(false);
    expect(PluginMessageSchema.safeParse({ type: "score.load", scoreId: "", target: "A" }).success).toBe(false);
    expect(PluginMessageSchema.safeParse({ type: "score.load", target: "A" }).success).toBe(false);
  });
});
