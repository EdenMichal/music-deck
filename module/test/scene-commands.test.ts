import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A stand-in for the "Music Deck – Ambient" playlist. Like Foundry, every write (`update`, `setFlag`, the embedded
 * creates, updates and deletes) only changes the document once the server has answered, so two commands sent close
 * together both start from the state before either landed.
 */
type FakeSound = {
  id: string; playing: boolean; volume: number; flags: Record<string, unknown>;
  getFlag: (scope: string, key: string) => unknown; toObject: () => Record<string, unknown>;
};
const fake = vi.hoisted(() => ({ playlist: null as any, mix: { sceneVols: {} as Record<string, number> }, made: 0 }));
/** The server's answer: the same wait for every write. */
const answered = () => new Promise(r => setTimeout(r, 5));

vi.mock("../src/channels", () => ({
  playlistFor: (channel: string) => (channel === "ambient" ? fake.playlist : undefined),
  queueOf: (p: any) => (p ? [...p.sounds] : []),
  // As channels.ts has it: the ids are made here, and the sounds exist once the server has answered.
  createSounds: async (p: any, data: readonly any[]) => {
    if (!data.length) return [];
    const made = data.map(d => ({ ...d, _id: `copy${++fake.made}` }));
    await p.createEmbeddedDocuments("PlaylistSound", made, { keepId: true });
    return made.map(d => d._id);
  },
}));

vi.mock("../src/live-gain", () => ({
  MODULE_ID: "music-deck",
  getMix: () => ({ ...fake.mix }),
  setMix: (change: any) => Object.assign(fake.mix, change),
}));

import { mapUpdated, rememberSides, setTime, sideFor, timeOfDay, toggleFollow } from "../src/day-night";
import { toggleAmbient, toggleLayer } from "../src/layers";
import { recallFor, registerSceneSound } from "../src/scene-sound";
import {
  TIME_HOOK, activeScenes, adoptLayers, changeTension, changeTime, deleteScene, groupScenes, moveGroup, moveLayer, moveScene, nudgeGroup,
  nudgeScene, playCombo, recallAtTime, recallScene, rememberLayer, renameGroup, reorder, scenesOf, setScene, setSceneGroup, stackScene,
  stepBefore, timeOf, toggleScene, ungroup, updateScene,
} from "../src/scenes";

/** A layer as Foundry holds it: `flags` are the module's own (a layer that follows the General folder has one). */
function fakeSound(id: string, playing = false, volume = 0.5, flags: Record<string, unknown> = {}): FakeSound {
  const sound: FakeSound = {
    id, playing, volume, flags,
    getFlag: (_scope, key) => sound.flags[key],
    toObject: () => ({ _id: sound.id, name: sound.id, playing: sound.playing, volume: sound.volume, flags: { "music-deck": { ...sound.flags } } }),
  };
  return sound;
}

type FakeScene = { id: string; name: string; layers: { id: string; off?: boolean; at?: string[] }[]; [field: string]: unknown };

/** `general`: layers no scene owns. */
function ambientPlaylist(scenes: FakeScene[], playing: string[], general: string[] = []) {
  const all: FakeSound[] = [...scenes.flatMap(s => s.layers).map(({ id }) => id), ...general].map(id => fakeSound(id, playing.includes(id)));
  const sounds = Object.assign(all, { has: (id: string) => all.some(s => s.id === id), get: (id: string) => all.find(s => s.id === id) });
  const p = {
    playing: playing.length > 0,
    flags: { scenes } as Record<string, unknown>,
    sounds,
    getFlag: (_scope: string, key: string) => p.flags[key],
    // The same wait as `update`: a write that lands at once could never race another.
    async setFlag(_scope: string, key: string, value: unknown) {
      await answered();
      p.flags[key] = value;
    },
    async createEmbeddedDocuments(_type: string, data: any[]) {
      await answered();
      for (const d of data) all.push(fakeSound(d._id, !!d.playing, d.volume ?? 0.5, { ...(d.flags?.["music-deck"] ?? {}) }));
    },
    async updateEmbeddedDocuments(_type: string, changes: any[]) {
      await answered();
      for (const { _id, ...change } of changes) Object.assign(sounds.get(_id)!, change);
    },
    async deleteEmbeddedDocuments(_type: string, ids: string[]) {
      await answered();
      for (const id of ids) all.splice(all.findIndex(s => s.id === id), 1);
    },
    async playSound(sound: FakeSound) {
      return p.update({ playing: true, sounds: [{ _id: sound.id, playing: true }] });
    },
    // Foundry's own: whether the playlist stays on is worked out from the sounds as they are now.
    async stopSound(sound: FakeSound) {
      return p.update({ playing: all.some(s => s.id !== sound.id && s.playing), sounds: [{ _id: sound.id, playing: false }] });
    },
    async update(change: any) {
      await answered();
      if ("playing" in change) p.playing = change.playing;
      for (const [key, value] of Object.entries(change)) if (key.startsWith("flags.")) p.flags[key.split(".").at(-1)!] = value;
      for (const s of change.sounds ?? []) Object.assign(sounds.get(s._id)!, s);
    },
  };
  return p;
}

const playingNow = () => fake.playlist.sounds.filter((s: FakeSound) => s.playing).map((s: FakeSound) => s.id);
const soundIds = () => fake.playlist.sounds.map((s: FakeSound) => s.id);
/** The scenes as they're stored now. */
const stored = () => fake.playlist.flags.scenes as FakeScene[];

describe("scene commands sent close together", () => {
  const scenes = [
    { id: "camp", name: "Camp", layers: [{ id: "fire" }] },
    { id: "storm", name: "Storm", layers: [{ id: "rain" }] },
    { id: "town", name: "Town", layers: [{ id: "tavern" }] },
  ];

  beforeEach(() => {
    fake.playlist = ambientPlaylist(scenes, ["fire", "rain"]);
    fake.mix = { sceneVols: {} };
  });

  it("fading out both stacked scenes at once leaves the ambient stopped, with something to bring back", async () => {
    await Promise.all([stackScene("camp"), stackScene("storm")]);
    expect(playingNow()).toEqual([]);
    expect(fake.playlist.playing).toBe(false);
    // The same as one after the other: the last one out is what a tap on the Ambient Dial brings back.
    expect(fake.playlist.flags.resume).toEqual(["rain"]);
  });

  it("two scene keys pressed quickly end on the second scene alone", async () => {
    fake.playlist = ambientPlaylist(scenes, ["fire"]);
    await Promise.all([toggleScene("storm"), toggleScene("town")]);
    expect(playingNow()).toEqual(["tavern"]);
  });

  it("a recall that lands after a stack still sees the stacked scene", async () => {
    await Promise.all([stackScene("town"), recallScene("camp")]);
    expect(playingNow()).toEqual(["fire"]);
  });

  it("a layer toggle sent with a scene key waits for it, so the playlist doesn't stay on with nothing playing", async () => {
    // Fading Camp out counts Rain as still on; Foundry's stopSound for Rain counts Fire as still on.
    await Promise.all([stackScene("camp"), toggleLayer("rain")]);
    expect(playingNow()).toEqual([]);
    expect(fake.playlist.playing).toBe(false);
  });

  it("an Ambient Dial tap sent with a scene key waits for it", async () => {
    // Stacking Town, then pausing: everything is off, and the tap remembers all three to bring back.
    await Promise.all([stackScene("town"), toggleAmbient()]);
    expect(playingNow()).toEqual([]);
    expect(fake.playlist.flags.resume).toEqual(["fire", "rain", "tavern"]);
  });

  it("turns the playlist off when a command leaves it on with no layer playing", async () => {
    fake.playlist = ambientPlaylist([...scenes, { id: "empty", name: "Empty", layers: [] }], []);
    fake.playlist.playing = true;
    await stackScene("empty");
    expect(fake.playlist.playing).toBe(false);
  });

  it("keeps going after a command fails", async () => {
    const update = fake.playlist.update;
    fake.playlist.update = () => Promise.reject(new Error("server said no"));
    await expect(stackScene("camp")).rejects.toThrow("server said no");
    fake.playlist.update = update;
    await stackScene("camp");
    expect(playingNow()).toEqual(["rain"]);
  });
});

describe("starting a scene you'd turned all the way down", () => {
  const scenes = [
    { id: "camp", name: "Camp", layers: [{ id: "fire" }] },
    { id: "storm", name: "Storm", layers: [{ id: "rain" }, { id: "wind" }] },
  ];

  beforeEach(() => {
    fake.playlist = ambientPlaylist(scenes, ["fire"]);
    fake.mix = { sceneVols: { storm: 0, camp: 0.3 } };
  });

  it("stacking it brings its level back to full", async () => {
    await stackScene("storm");
    expect(playingNow()).toEqual(["fire", "rain", "wind"]);
    expect(fake.mix.sceneVols).toEqual({ storm: 1, camp: 0.3 });
  });

  it("recalling or toggling it on does too", async () => {
    await recallScene("storm");
    expect(fake.mix.sceneVols.storm).toBe(1);
    fake.playlist = ambientPlaylist(scenes, ["fire"]);
    fake.mix = { sceneVols: { storm: 0 } };
    await toggleScene("storm");
    expect(fake.mix.sceneVols.storm).toBe(1);
  });

  it("turning on one of its layers while it's off does too", async () => {
    await toggleLayer("rain");
    expect(fake.mix.sceneVols.storm).toBe(1);
  });

  it("leaves a level above 0 alone, and a scene that's already on", async () => {
    await stackScene("storm");
    fake.mix = { sceneVols: { storm: 0, camp: 0.3 } };
    await toggleLayer("wind");
    await toggleLayer("wind");
    expect(fake.mix.sceneVols).toEqual({ storm: 0, camp: 0.3 });
    await recallScene("camp");
    expect(fake.mix.sceneVols.camp).toBe(0.3);
  });
});

describe("a Scene Combo key", () => {
  const scenes = [
    { id: "camp", name: "Camp", layers: [{ id: "fire" }] },
    { id: "storm", name: "Storm", layers: [{ id: "rain" }] },
    { id: "town", name: "Town", layers: [{ id: "tavern" }] },
  ];

  beforeEach(() => {
    // Wind is a General layer.
    fake.playlist = ambientPlaylist(scenes, ["tavern", "wind"], ["wind"]);
    fake.mix = { sceneVols: {} };
  });

  it("plays its scenes together and fades out every other scene and General", async () => {
    await playCombo(["camp", "storm"]);
    expect(playingNow()).toEqual(["fire", "rain"]);
    expect(fake.playlist.playing).toBe(true);
  });

  it("pressed again while just its scenes play, fades them out, with something to bring back", async () => {
    await playCombo(["camp", "storm"]);
    await playCombo(["camp", "storm"]);
    expect(playingNow()).toEqual([]);
    expect(fake.playlist.playing).toBe(false);
    expect(fake.playlist.flags.resume).toEqual(["fire", "rain"]);
  });

  it("skips a scene that's gone, and does nothing when they all are", async () => {
    await playCombo(["gone", "camp"]);
    expect(playingNow()).toEqual(["fire"]);
    await playCombo(["gone"]);
    expect(playingNow()).toEqual(["fire"]);
  });

  it("brings a scene you'd turned all the way down back to full", async () => {
    fake.mix = { sceneVols: { camp: 0, storm: 0.4, town: 0 } };
    await playCombo(["camp", "storm"]);
    expect(fake.mix.sceneVols).toEqual({ camp: 1, storm: 0.4, town: 0 });
  });

  it("leaves the level alone when it fades the combo out", async () => {
    fake.playlist = ambientPlaylist(scenes, ["fire", "rain"]);
    fake.mix = { sceneVols: { camp: 0 } };
    await playCombo(["camp", "storm"]);
    expect(playingNow()).toEqual([]);
    expect(fake.mix.sceneVols).toEqual({ camp: 0 });
  });

  it("waits its turn with other scene commands sent close together", async () => {
    // Each plans from what the one before left: the combo, then Town added on top, then Camp alone.
    await Promise.all([playCombo(["camp", "storm"]), stackScene("town"), toggleScene("camp")]);
    expect(playingNow()).toEqual(["fire"]);
  });

  it("a layer toggle sent with it waits for it", async () => {
    // The toggle sees what the combo left: Wind faded out, so the toggle turns it back on.
    await Promise.all([playCombo(["camp"]), toggleLayer("wind")]);
    expect(playingNow()).toEqual(["fire", "wind"]);
  });
});

describe("scene edits", () => {
  const scenes = (): FakeScene[] => [
    { id: "camp", name: "Camp", layers: [{ id: "fire" }, { id: "crickets" }] },
    { id: "storm", name: "Storm", layers: [{ id: "rain" }] },
  ];

  beforeEach(() => {
    // Wind is a General layer.
    fake.playlist = ambientPlaylist(scenes(), ["fire", "rain"], ["wind"]);
    fake.mix = { sceneVols: {} };
    fake.made = 0;
  });

  it("the editor's save keeps the scene's place, takes a General layer in and deletes a layer left out", async () => {
    await setScene({ id: "camp", name: " Night Camp ", layers: [{ id: "wind" }, { id: "fire", volume: 0.2 }] });
    expect(stored()).toEqual([
      { id: "camp", name: "Night Camp", layers: [{ id: "wind" }, { id: "fire" }] },
      { id: "storm", name: "Storm", layers: [{ id: "rain" }] },
    ]);
    expect(soundIds()).toEqual(["fire", "rain", "wind"]);
    expect(fake.playlist.sounds.get("fire").volume).toBe(0.2);
  });

  it("the editor's save copies another scene's layer, so that scene keeps its own", async () => {
    await setScene({ id: "camp", name: "Camp", layers: [{ id: "fire" }, { id: "crickets" }, { id: "rain" }] });
    expect(stored()[0].layers).toEqual([{ id: "fire" }, { id: "crickets" }, { id: "copy1" }]);
    expect(stored()[1].layers).toEqual([{ id: "rain" }]);
    // The copy is silent, at the level of the layer it came from.
    expect(fake.playlist.sounds.get("copy1")).toMatchObject({ playing: false, volume: 0.5 });
  });

  it("the editor's save adds a scene that's new at the end, and keeps a layer you turned off in it off", async () => {
    await setScene({ id: "town", name: "Town", layers: [{ id: "wind" }] });
    expect(stored().map(s => s.id)).toEqual(["camp", "storm", "town"]);
    fake.playlist = ambientPlaylist([{ id: "camp", name: "Camp", layers: [{ id: "fire", off: true }] }], []);
    await setScene({ id: "camp", name: "Camp", layers: [{ id: "fire" }] });
    expect(stored()[0].layers).toEqual([{ id: "fire", off: true }]);
  });

  it("adding layers moves a General layer in and copies another scene's", async () => {
    expect(await adoptLayers("storm", ["wind", "fire", "rain"])).toEqual(["wind", "copy1", "rain"]);
    expect(scenesOf(fake.playlist).map(s => s.layers.map(l => l.id))).toEqual([["fire", "crickets"], ["rain", "wind", "copy1"]]);
  });

  it("\"Add the layers playing now\" takes them in and remembers the scene's own as on or off", async () => {
    fake.playlist = ambientPlaylist(scenes(), ["fire", "wind"], ["wind"]);
    await updateScene("camp");
    expect(stored()).toEqual([
      { id: "camp", name: "Camp", layers: [{ id: "fire" }, { id: "crickets", off: true }, { id: "wind" }] },
      { id: "storm", name: "Storm", layers: [{ id: "rain" }] },
    ]);
  });
});

describe("a scene's colour", () => {
  const CLAY = "#a86c5e";
  const MOSS = "#5c875d";
  const scenes = (): FakeScene[] => [
    { id: "forest", name: "Forest", color: CLAY, layers: [{ id: "birds" }, { id: "leaves" }] },
    { id: "storm", name: "Storm", color: MOSS, layers: [{ id: "rain" }] },
  ];
  const colors = () => stored().map(s => s.color);

  beforeEach(() => {
    // Wind is a General layer.
    fake.playlist = ambientPlaylist(scenes(), ["birds", "rain"], ["wind"]);
    fake.mix = { sceneVols: {} };
    fake.made = 0;
  });

  it("the editor's save sets it, on a scene that's new too", async () => {
    await setScene({ id: "forest", name: "Forest", color: MOSS, layers: [{ id: "birds" }] });
    await setScene({ id: "town", name: "Town", color: CLAY, layers: [] });
    expect(colors()).toEqual([MOSS, MOSS, CLAY]);
  });

  it("a save that leaves the colour out keeps it, as a macro written before colours would", async () => {
    await setScene({ id: "forest", name: "Deep Forest", layers: [{ id: "birds" }, { id: "wind" }] });
    expect(stored()[0]).toEqual({ id: "forest", name: "Deep Forest", color: CLAY, layers: [{ id: "birds" }, { id: "wind" }] });
    // The other scene is written back whole.
    expect(stored()[1]).toEqual({ id: "storm", name: "Storm", color: MOSS, layers: [{ id: "rain" }] });
  });

  it("null clears it, and leaves no field behind", async () => {
    await setScene({ id: "forest", name: "Forest", color: null, layers: [{ id: "birds" }] });
    expect("color" in stored()[0]).toBe(false);
    expect(stored()[1].color).toBe(MOSS);
  });

  it("a colour that isn't valid changes nothing", async () => {
    await setScene({ id: "forest", name: "Forest", color: "green", layers: [{ id: "birds" }] });
    expect(colors()).toEqual([CLAY, MOSS]);
  });

  it("stays through \"Add the layers playing now\"", async () => {
    await updateScene("forest");
    expect(colors()).toEqual([CLAY, MOSS]);
    expect(stored()[0].layers.map(l => l.id)).toEqual(["birds", "leaves", "copy1"]);
  });

  it("stays when a layer is turned off and on, by its toggle or its scene remembering it", async () => {
    await toggleLayer("birds");
    expect(stored()[0]).toEqual({ id: "forest", name: "Forest", color: CLAY, layers: [{ id: "birds", off: true }, { id: "leaves" }] });
    await rememberLayer("rain", false);
    expect(colors()).toEqual([CLAY, MOSS]);
  });

  it("stays when a layer moves between scenes or out to General", async () => {
    await moveLayer("leaves", "storm");
    await moveLayer("birds", null);
    expect(stored()).toEqual([
      { id: "forest", name: "Forest", color: CLAY, layers: [] },
      { id: "storm", name: "Storm", color: MOSS, layers: [{ id: "rain" }, { id: "leaves" }] },
    ]);
  });

  it("stays when layers are added to a scene", async () => {
    await adoptLayers("storm", ["wind", "birds"]);
    expect(stored()).toEqual([
      { id: "forest", name: "Forest", color: CLAY, layers: [{ id: "birds" }, { id: "leaves" }] },
      { id: "storm", name: "Storm", color: MOSS, layers: [{ id: "rain" }, { id: "wind" }, { id: "copy1" }] },
    ]);
  });
});

describe("moving a scene", () => {
  const scenes = (): FakeScene[] => [
    { id: "camp", name: "Camp", color: "#a86c5e", layers: [{ id: "fire" }] },
    { id: "storm", name: "Storm", layers: [{ id: "rain" }] },
    { id: "town", name: "Town", layers: [{ id: "tavern" }] },
  ];
  const order = () => stored().map(s => s.id);

  beforeEach(() => {
    fake.playlist = ambientPlaylist(scenes(), ["fire", "rain"]);
    fake.mix = { sceneVols: {} };
  });

  it("puts it before another scene, or at the end, and writes every scene back whole", async () => {
    await moveScene("town", "camp");
    expect(stored()).toEqual([scenes()[2], scenes()[0], scenes()[1]]);
    await moveScene("town", null);
    expect(order()).toEqual(["camp", "storm", "town"]);
  });

  it("writes nothing when nothing moves", async () => {
    const setFlag = vi.spyOn(fake.playlist, "setFlag");
    await moveScene("gone", "camp");
    await moveScene("storm", "town");
    await nudgeScene("camp", -1);
    expect(setFlag).not.toHaveBeenCalled();
    expect(order()).toEqual(["camp", "storm", "town"]);
  });

  it("changes nothing that's playing", async () => {
    await moveScene("camp", null);
    expect(playingNow()).toEqual(["fire", "rain"]);
    expect(fake.playlist.playing).toBe(true);
  });

  it("started while a layer toggle's write is on its way, keeps that layer's \"off\"", async () => {
    // The toggle stops Fire, then writes the scenes with Fire off. The move starts once that write has been sent
    // and before the server answers. If it read the scenes then, its own write would land after and put Fire back on.
    const setFlag = fake.playlist.setFlag;
    let moved: Promise<void> | undefined;
    fake.playlist.setFlag = (...args: [string, string, unknown]) => {
      const sent = setFlag(...args);
      if (!moved) {
        moved = Promise.resolve();
        moved = moveScene("town", "camp");
      }
      return sent;
    };
    await toggleLayer("fire");
    await moved;
    expect(stored()).toEqual([
      { id: "town", name: "Town", layers: [{ id: "tavern" }] },
      { id: "camp", name: "Camp", color: "#a86c5e", layers: [{ id: "fire", off: true }] },
      { id: "storm", name: "Storm", layers: [{ id: "rain" }] },
    ]);
  });

  it("two steps sent close together each move it one place", async () => {
    await Promise.all([nudgeScene("camp", 1), nudgeScene("camp", 1)]);
    expect(order()).toEqual(["storm", "town", "camp"]);
    // Camp up, then Storm down from where that left it.
    await Promise.all([nudgeScene("camp", -1), nudgeScene("storm", 1)]);
    expect(order()).toEqual(["camp", "storm", "town"]);
  });

  it("a scene key pressed with it still plays its scene", async () => {
    await Promise.all([moveScene("town", "camp"), toggleScene("town")]);
    expect(order()).toEqual(["town", "camp", "storm"]);
    expect(playingNow()).toEqual(["tavern"]);
  });
});

describe("scene groups", () => {
  /** Camp, then the Forest group (Day, Night, River), then Storm and Town. Each scene has one layer. */
  const scenes = (): FakeScene[] => [
    { id: "camp", name: "Camp", color: "#a86c5e", layers: [{ id: "fire" }] },
    { id: "day", name: "Forest Day", location: "Forest", time: "day", group: "Forest", layers: [{ id: "birds" }] },
    { id: "night", name: "Forest Night", location: "Forest", time: "night", group: "Forest", layers: [{ id: "owls", off: true }] },
    { id: "river", name: "Forest River", location: "Forest", group: "Forest", layers: [{ id: "water" }] },
    { id: "storm", name: "Storm", layers: [{ id: "rain" }] },
    { id: "town", name: "Town", layers: [{ id: "tavern" }] },
  ];
  /** The list as "id" for a scene outside a group and "id:Group" for one inside. */
  const shape = () => stored().map(s => (s.group ? `${s.id}:${s.group}` : s.id));
  const byId = (id: string) => stored().find(s => s.id === id)!;

  beforeEach(() => {
    // Wind is a General layer, and is off.
    fake.playlist = ambientPlaylist(scenes(), ["fire", "birds", "rain"], ["wind"]);
    fake.mix = { sceneVols: {} };
    fake.made = 0;
  });

  it("one scene dropped onto another makes a group of the two, and writes every scene back whole", async () => {
    await groupScenes("town", "camp", " Road ");
    expect(shape()).toEqual(["camp:Road", "town:Road", "day:Forest", "night:Forest", "river:Forest", "storm"]);
    // Nothing else of a scene changes: its colour, its place and time, a layer's "off".
    expect(byId("camp")).toEqual({ ...scenes()[0], group: "Road" });
    expect(byId("night")).toEqual(scenes()[2]);
    expect(byId("town")).toEqual({ ...scenes()[5], group: "Road" });
  });

  it("a scene joins a group as its last scene, or where it is dropped", async () => {
    await setSceneGroup("town", "forest");
    expect(shape()).toEqual(["camp", "day:Forest", "night:Forest", "river:Forest", "town:Forest", "storm"]);
    await moveScene("storm", "night", "Forest");
    expect(shape()).toEqual(["camp", "day:Forest", "storm:Forest", "night:Forest", "river:Forest", "town:Forest"]);
    // With no group named, the gap decides: between two Forest scenes is Forest.
    await moveScene("camp", "river");
    expect(shape()).toEqual(["day:Forest", "storm:Forest", "night:Forest", "camp:Forest", "river:Forest", "town:Forest"]);
  });

  it("a scene leaves by its menu or by a drop outside, and leaves no field behind", async () => {
    await setSceneGroup("night", null);
    expect(shape()).toEqual(["camp", "day:Forest", "river:Forest", "night", "storm", "town"]);
    expect("group" in byId("night")).toBe(false);
    await moveScene("river", null, null);
    expect(shape()).toEqual(["camp", "day:Forest", "night", "storm", "town", "river"]);
    expect("group" in byId("river")).toBe(false);
  });

  it("a group that loses its last scene is gone, and so is one whose last scene is deleted", async () => {
    await setSceneGroup("night", null);
    await setSceneGroup("river", null);
    await moveScene("day", "camp");
    expect(stored().some(s => "group" in s)).toBe(false);
    fake.playlist = ambientPlaylist([{ id: "solo", name: "Solo", group: "Alone", layers: [{ id: "hum" }] }, scenes()[0]], []);
    await deleteScene("solo");
    expect(stored()).toEqual([scenes()[0]]);
    expect(Object.keys(fake.playlist.flags)).toEqual(["scenes"]);
  });

  it("a group moves with all its scenes, to a place or one step over a neighbour", async () => {
    await moveGroup("forest", null);
    expect(shape()).toEqual(["camp", "storm", "town", "day:Forest", "night:Forest", "river:Forest"]);
    await nudgeGroup("Forest", -1);
    expect(shape()).toEqual(["camp", "storm", "day:Forest", "night:Forest", "river:Forest", "town"]);
    await moveGroup("Forest", "camp");
    expect(shape()).toEqual(["day:Forest", "night:Forest", "river:Forest", "camp", "storm", "town"]);
  });

  it("Alt+Up and Alt+Down keep a grouped scene in its group, and step a lone scene over the whole group", async () => {
    await nudgeScene("river", 1);
    await nudgeScene("day", -1);
    expect(shape()).toEqual(["camp", "day:Forest", "night:Forest", "river:Forest", "storm", "town"]);
    await nudgeScene("river", -1);
    expect(shape()).toEqual(["camp", "day:Forest", "river:Forest", "night:Forest", "storm", "town"]);
    await nudgeScene("storm", -1);
    expect(shape()).toEqual(["camp", "storm", "day:Forest", "river:Forest", "night:Forest", "town"]);
    await nudgeScene("camp", 1);
    await nudgeScene("camp", 1);
    expect(shape()).toEqual(["storm", "day:Forest", "river:Forest", "night:Forest", "camp", "town"]);
  });

  it("rename gives every scene of the group the new name, and ungroup leaves them where they are", async () => {
    await renameGroup("forest", " Deep Forest ");
    expect(shape()).toEqual(["camp", "day:Deep Forest", "night:Deep Forest", "river:Deep Forest", "storm", "town"]);
    await ungroup("deep forest");
    expect(shape()).toEqual(["camp", "day", "night", "river", "storm", "town"]);
    expect(stored().some(s => "group" in s)).toBe(false);
    // Its location and time were never the group's.
    expect(byId("day")).toMatchObject({ location: "Forest", time: "day" });
  });

  it("changes nothing that's playing", async () => {
    await groupScenes("storm", "camp", "Road");
    await moveGroup("Forest", null);
    await setSceneGroup("day", null);
    await renameGroup("Road", "Trail");
    await ungroup("Forest");
    expect(playingNow()).toEqual(["fire", "birds", "rain"]);
    expect(fake.playlist.playing).toBe(true);
    expect(activeScenes().sort()).toEqual(["camp", "day", "storm"]);
  });

  it("writes nothing when nothing changes", async () => {
    const setFlag = vi.spyOn(fake.playlist, "setFlag");
    await groupScenes("camp", "camp", "Road");
    await groupScenes("camp", "gone", "Road");
    await groupScenes("camp", "town", "   ");
    await setSceneGroup("night", "FOREST");
    await setSceneGroup("camp", null);
    await moveScene("night", "river", "Forest");
    await moveGroup("Forest", "storm");
    await moveGroup("Swamp", null);
    await nudgeGroup("Swamp", 1);
    await nudgeScene("day", -1);
    await renameGroup("Forest", "Forest");
    await renameGroup("Swamp", "Bog");
    await ungroup("Swamp");
    expect(setFlag).not.toHaveBeenCalled();
    expect(stored()).toEqual(scenes());
  });

  describe("sent while a layer toggle's write is on its way", () => {
    // The toggle stops Fire, then writes the scenes with Fire off. The command starts once that write has been sent
    // and before the server answers. If it read the scenes then, its own write would land after and put Fire back on.
    const commands: [string, () => Promise<void>, string[]][] = [
      ["pairing two scenes", () => groupScenes("town", "camp", "Road"), ["camp:Road", "town:Road", "day:Forest", "night:Forest", "river:Forest", "storm"]],
      ["joining a group", () => setSceneGroup("camp", "Forest"), ["day:Forest", "night:Forest", "river:Forest", "camp:Forest", "storm", "town"]],
      ["leaving a group", () => setSceneGroup("night", null), ["camp", "day:Forest", "river:Forest", "night", "storm", "town"]],
      ["a drop into a group", () => moveScene("camp", "night", "Forest"), ["day:Forest", "camp:Forest", "night:Forest", "river:Forest", "storm", "town"]],
      ["a step inside a group", () => nudgeScene("night", 1), ["camp", "day:Forest", "river:Forest", "night:Forest", "storm", "town"]],
      ["moving a group", () => moveGroup("Forest", "camp"), ["day:Forest", "night:Forest", "river:Forest", "camp", "storm", "town"]],
      ["stepping a group", () => nudgeGroup("Forest", 1), ["camp", "storm", "day:Forest", "night:Forest", "river:Forest", "town"]],
      ["renaming a group", () => renameGroup("Forest", "Woods"), ["camp", "day:Woods", "night:Woods", "river:Woods", "storm", "town"]],
      ["ungrouping", () => ungroup("Forest"), ["camp", "day", "night", "river", "storm", "town"]],
    ];

    it.each(commands)("%s keeps that layer's \"off\"", async (_name, command, want) => {
      const setFlag = fake.playlist.setFlag;
      let sent: Promise<void> | undefined;
      fake.playlist.setFlag = (...args: [string, string, unknown]) => {
        const write = setFlag(...args);
        if (!sent) {
          sent = Promise.resolve();
          sent = command();
        }
        return write;
      };
      await toggleLayer("fire");
      await sent;
      expect(shape()).toEqual(want);
      expect(byId("camp").layers).toEqual([{ id: "fire", off: true }]);
      // And nothing else was put back: Owls is still off in Forest Night.
      expect(byId("night").layers).toEqual([{ id: "owls", off: true }]);
    });
  });

  it("group commands and layer toggles sent together all land, in the order they were sent", async () => {
    await Promise.all([
      toggleLayer("fire"),
      groupScenes("town", "camp", "Road"),
      toggleLayer("rain"),
      moveGroup("Forest", null),
      toggleLayer("owls"),
      setSceneGroup("storm", "Road"),
      setSceneGroup("night", null),
      toggleLayer("tavern"),
      renameGroup("Road", "Trail"),
      nudgeGroup("Trail", 1),
      nudgeScene("river", -1),
    ]);
    expect(shape()).toEqual(["river:Forest", "day:Forest", "camp:Trail", "town:Trail", "storm:Trail", "night"]);
    // Every toggle's write is there: Fire and Rain went off, Owls and Tavern came on.
    expect(byId("camp").layers).toEqual([{ id: "fire", off: true }]);
    expect(byId("storm").layers).toEqual([{ id: "rain", off: true }]);
    expect(byId("night").layers).toEqual([{ id: "owls" }]);
    expect(byId("town").layers).toEqual([{ id: "tavern" }]);
    expect(playingNow().sort()).toEqual(["birds", "owls", "tavern"]);
  });

  it("an editor save and a delete wait their turn, so a group command sent with them isn't undone", async () => {
    // Each saves or deletes sounds first, then writes the list. A group command that lands in that wait stays.
    const forest = scenes()[1];
    await Promise.all([
      setScene({ ...forest, layers: [{ id: "birds", volume: 0.3 }] }),
      nudgeGroup("Forest", -1),
    ]);
    expect(shape()).toEqual(["day:Forest", "night:Forest", "river:Forest", "camp", "storm", "town"]);
    expect(byId("day").layers).toEqual([{ id: "birds" }]);
    await Promise.all([deleteScene("town"), ungroup("Forest"), toggleLayer("rain")]);
    expect(shape()).toEqual(["day", "night", "river", "camp", "storm"]);
    expect(byId("storm").layers).toEqual([{ id: "rain", off: true }]);
  });

  it("two steps of a group sent close together each move it one place", async () => {
    await Promise.all([nudgeGroup("Forest", 1), nudgeGroup("Forest", 1)]);
    expect(shape()).toEqual(["camp", "storm", "town", "day:Forest", "night:Forest", "river:Forest"]);
  });

  it("a scene key pressed with a group command still plays its scene", async () => {
    await Promise.all([groupScenes("town", "camp", "Road"), toggleScene("town")]);
    expect(shape().slice(0, 2)).toEqual(["camp:Road", "town:Road"]);
    expect(playingNow()).toEqual(["tavern"]);
  });

  it("puts a list whose groups were apart right on the next move", async () => {
    // As an older macro might have left it: Forest's scenes are apart.
    const apart = scenes();
    fake.playlist = ambientPlaylist([apart[1], apart[0], apart[2], apart[4], apart[3], apart[5]], []);
    await nudgeScene("town", -1);
    expect(shape()).toEqual(["day:Forest", "night:Forest", "river:Forest", "camp", "town", "storm"]);
  });

  describe("the editor's save and a macro's setScene", () => {
    it("keep the group when it is left out, as a macro written before groups would", async () => {
      await setScene({ id: "night", name: "Deep Night", layers: [{ id: "owls" }] });
      expect(byId("night")).toEqual({ id: "night", name: "Deep Night", location: "Forest", time: "night", group: "Forest", layers: [{ id: "owls", off: true }] });
      expect(shape()).toEqual(["camp", "day:Forest", "night:Forest", "river:Forest", "storm", "town"]);
    });

    it("null clears it, and a scene that leaves from the middle of its group goes just below it", async () => {
      await setScene({ id: "night", name: "Forest Night", group: null, layers: [{ id: "owls" }] });
      expect(shape()).toEqual(["camp", "day:Forest", "river:Forest", "night", "storm", "town"]);
      expect("group" in byId("night")).toBe(false);
      expect(byId("night")).toMatchObject({ location: "Forest", time: "night" });
    });

    it("a name that is a group puts the scene last in it, in the group's spelling", async () => {
      await setScene({ id: "camp", name: "Camp", group: " forest ", layers: [{ id: "fire" }] });
      expect(shape()).toEqual(["day:Forest", "night:Forest", "river:Forest", "camp:Forest", "storm", "town"]);
      expect(byId("camp").color).toBe("#a86c5e");
    });

    it("a name no scene has starts a group where the scene is", async () => {
      await setScene({ id: "storm", name: "Storm", group: "Weather", layers: [{ id: "rain" }] });
      expect(shape()).toEqual(["camp", "day:Forest", "night:Forest", "river:Forest", "storm:Weather", "town"]);
    });

    it("a new scene saved with a group joins it, and one saved with none goes last", async () => {
      await setScene({ id: "dusk", name: "Forest Dusk", group: "Forest", layers: [] });
      await setScene({ id: "cave", name: "Cave", layers: [] });
      expect(shape()).toEqual(["camp", "day:Forest", "night:Forest", "river:Forest", "dusk:Forest", "storm", "town", "cave"]);
    });

    it("a save that leaves the group as it is moves nothing, a new spelling of it included", async () => {
      await setScene({ id: "day", name: "Forest Day", group: "FOREST", layers: [{ id: "birds" }] });
      expect(stored().map(s => s.id)).toEqual(["camp", "day", "night", "river", "storm", "town"]);
    });

    it("a name that isn't one changes nothing", async () => {
      await setScene({ id: "night", name: "Forest Night", group: "   ", layers: [{ id: "owls" }] });
      expect(shape()).toEqual(["camp", "day:Forest", "night:Forest", "river:Forest", "storm", "town"]);
    });
  });

  it("a scene's group stays through every other scene write", async () => {
    await updateScene("day");
    await toggleLayer("birds");
    await rememberLayer("water", false);
    await moveLayer("owls", "river");
    await adoptLayers("night", ["wind", "fire"]);
    await toggleScene("river");
    await changeTime(() => "night");
    expect(shape()).toEqual(["camp", "day:Forest", "night:Forest", "river:Forest", "storm", "town"]);
  });
});

describe("a world with no groups", () => {
  // As saved before groups: no scene has the field.
  const scenes = (): FakeScene[] => [
    { id: "camp", name: "Camp", color: "#a86c5e", layers: [{ id: "fire", off: true }] },
    { id: "day", name: "Forest Day", location: "Forest", time: "day", layers: [{ id: "birds" }, { id: "wind", at: ["tense"] }] },
    { id: "night", name: "Forest Night", location: "Forest", time: "night", layers: [{ id: "owls" }] },
    { id: "town", name: "Town", layers: [{ id: "tavern" }] },
  ];
  const ids = scenes().map(s => s.id);
  /** Everything written to the playlist's flags by `run`, as the server was sent it. */
  const writesOf = async (run: () => Promise<void>) => {
    fake.playlist = ambientPlaylist(scenes(), ["birds"]);
    const setFlag = vi.spyOn(fake.playlist, "setFlag");
    const update = vi.spyOn(fake.playlist, "update");
    await run();
    return JSON.stringify({ flags: setFlag.mock.calls, updates: update.mock.calls });
  };
  /** What that write was before groups: the whole list, reordered, as the one "scenes" flag. */
  const oldWrite = (next: FakeScene[], all: FakeScene[]) =>
    JSON.stringify({ flags: next === all ? [] : [["music-deck", "scenes", next]], updates: [] });

  beforeEach(() => {
    fake.mix = { sceneVols: {} };
  });

  it("a move writes what it wrote before groups, for every scene and every gap", async () => {
    for (const id of ids) {
      for (const before of [...ids, null, "gone"]) {
        const all = scenes();
        const want = oldWrite(reorder(all, id, before), all);
        expect(await writesOf(() => moveScene(id, before))).toBe(want);
        // A drop in a gap of the list names no group. It writes the same.
        expect(await writesOf(() => moveScene(id, before, null))).toBe(want);
      }
    }
  });

  it("a step writes what it wrote before groups, for every scene both ways", async () => {
    for (const id of ids) {
      for (const by of [-1, 1] as const) {
        const all = scenes();
        const before = stepBefore(all, id, by);
        const want = oldWrite(before === undefined ? all : reorder(all, id, before), all);
        expect(await writesOf(() => nudgeScene(id, by))).toBe(want);
      }
    }
  });

  it("the editor's save writes the scenes as it did, with no field added and the order kept", async () => {
    const saved = await writesOf(() => setScene({ id: "day", name: "Forest Day", layers: [{ id: "birds" }, { id: "wind", at: ["tense"] }] }));
    expect(saved).toBe(JSON.stringify({ flags: [["music-deck", "scenes", scenes()]], updates: [] }));
    // A new scene still goes last.
    await setScene({ id: "cave", name: "Cave", layers: [] });
    expect(stored()).toEqual([...scenes(), { id: "cave", name: "Cave", layers: [] }]);
  });

  it("every other scene write leaves no group field behind", async () => {
    fake.playlist = ambientPlaylist(scenes(), ["birds"], ["rain"]);
    await updateScene("day");
    await toggleLayer("owls");
    await moveLayer("tavern", "camp");
    await adoptLayers("town", ["rain"]);
    await moveScene("town", "camp");
    await nudgeScene("camp", 1);
    await deleteScene("night");
    expect(stored().some(s => "group" in s)).toBe(false);
    expect(Object.keys(fake.playlist.flags)).toEqual(["scenes"]);
  });

  it("the group commands that name a group find none, and write nothing", async () => {
    const none = JSON.stringify({ flags: [], updates: [] });
    expect(await writesOf(() => moveGroup("Forest", null))).toBe(none);
    expect(await writesOf(() => nudgeGroup("Forest", 1))).toBe(none);
    expect(await writesOf(() => renameGroup("Forest", "Woods"))).toBe(none);
    expect(await writesOf(() => ungroup("Forest"))).toBe(none);
    expect(await writesOf(() => setSceneGroup("camp", null))).toBe(none);
  });
});

describe("a scene's location and time", () => {
  const scenes = (): FakeScene[] => [
    { id: "fd", name: "Forest Day", color: "#5c875d", location: "Forest", time: "day", layers: [{ id: "birds" }, { id: "leaves" }] },
    { id: "fn", name: "Forest Night", location: "Forest", time: "night", layers: [{ id: "owls" }] },
    { id: "storm", name: "Storm", layers: [{ id: "rain" }] },
  ];
  const places = () => stored().map(s => [s.location, s.time]);

  beforeEach(() => {
    // Wind is a General layer.
    fake.playlist = ambientPlaylist(scenes(), ["birds", "rain"], ["wind"]);
    fake.mix = { sceneVols: {} };
    fake.made = 0;
  });

  it("the editor's save sets them, on a scene that's new too", async () => {
    await setScene({ id: "storm", name: "Storm", location: " Coast ", time: "night", layers: [{ id: "rain" }] });
    await setScene({ id: "cave", name: "Cave", location: "Cave", layers: [] });
    expect(places()).toEqual([["Forest", "day"], ["Forest", "night"], ["Coast", "night"], ["Cave", undefined]]);
  });

  it("a save that leaves them out keeps them, as a macro written before them would", async () => {
    await setScene({ id: "fd", name: "Deep Forest", layers: [{ id: "birds" }] });
    expect(stored()[0]).toEqual({ id: "fd", name: "Deep Forest", color: "#5c875d", location: "Forest", time: "day", layers: [{ id: "birds" }] });
  });

  it("null on the time makes it Any time, and null on the location clears both", async () => {
    await setScene({ id: "fd", name: "Forest Day", time: null, layers: [{ id: "birds" }] });
    expect(stored()[0]).toEqual({ id: "fd", name: "Forest Day", color: "#5c875d", location: "Forest", layers: [{ id: "birds" }] });
    await setScene({ id: "fn", name: "Forest Night", location: null, layers: [{ id: "owls" }] });
    expect(stored()[1]).toEqual({ id: "fn", name: "Forest Night", layers: [{ id: "owls" }] });
  });

  it("a time with no location is dropped on save", async () => {
    await setScene({ id: "storm", name: "Storm", time: "night", layers: [{ id: "rain" }] });
    expect(stored()[2]).toEqual({ id: "storm", name: "Storm", layers: [{ id: "rain" }] });
  });

  it("stay through every other scene write", async () => {
    await updateScene("fd");
    await toggleLayer("birds");
    await rememberLayer("owls", false);
    await moveLayer("leaves", "fn");
    await adoptLayers("storm", ["wind", "owls"]);
    await moveScene("fn", "fd");
    expect(stored().map(s => [s.id, s.location, s.time])).toEqual([["fn", "Forest", "night"], ["fd", "Forest", "day"], ["storm", undefined, undefined]]);
    expect(stored()[1].color).toBe("#5c875d");
  });
});

describe("the time of day", () => {
  // Forest has a Day scene, a Night scene and a river for any time. Storm has no location. Thunder is General.
  const scenes = (): FakeScene[] => [
    { id: "fd", name: "Forest Day", location: "Forest", time: "day", layers: [{ id: "birds" }, { id: "leaves" }] },
    { id: "fn", name: "Forest Night", location: "forest", time: "night", layers: [{ id: "owls" }, { id: "crickets" }] },
    { id: "fr", name: "Forest River", location: "Forest", layers: [{ id: "water" }] },
    { id: "storm", name: "Storm", layers: [{ id: "rain" }] },
  ];
  const hooks = { callAll: vi.fn() };
  const toNight = () => changeTime(() => "night");
  const toDay = () => changeTime(() => "day");

  beforeEach(() => {
    fake.playlist = ambientPlaylist(scenes(), ["birds", "leaves", "thunder"], ["thunder"]);
    fake.mix = { sceneVols: {} };
    hooks.callAll.mockClear();
    (globalThis as any).Hooks = hooks;
  });

  it("is Day until it's first set, and is kept on the Ambient playlist", async () => {
    expect(timeOf()).toBe("day");
    await toNight();
    expect(fake.playlist.flags.time).toBe("night");
    expect(timeOf()).toBe("night");
  });

  it("Night fades Forest Day to Forest Night in one update, and leaves General playing", async () => {
    const update = vi.spyOn(fake.playlist, "update");
    await toNight();
    expect(playingNow()).toEqual(["owls", "crickets", "thunder"]);
    expect(activeScenes()).toEqual(["fn"]);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).toMatchObject({ playing: true, "flags.music-deck.time": "night" });
  });

  it("leaves stacked scenes and an Any time scene at the same location playing", async () => {
    await stackScene("fr");
    await stackScene("storm");
    await toNight();
    expect(playingNow()).toEqual(["owls", "crickets", "water", "rain", "thunder"]);
    await toDay();
    expect(playingNow()).toEqual(["birds", "leaves", "water", "rain", "thunder"]);
  });

  it("pressing a scene plays the scene it names and never changes the time", async () => {
    await recallScene("fn");
    await toggleScene("fd");
    await stackScene("fn");
    expect(playingNow()).toEqual(["birds", "leaves", "owls", "crickets", "thunder"]);
    expect(timeOf()).toBe("day");
    expect("time" in fake.playlist.flags).toBe(false);
    expect(hooks.callAll).not.toHaveBeenCalled();
  });

  it("asked for again at the time the table is already at, still swaps a scene started by hand", async () => {
    await recallScene("fn");
    expect(playingNow()).toEqual(["owls", "crickets", "thunder"]);
    await toDay();
    expect(playingNow()).toEqual(["birds", "leaves", "thunder"]);
    // The time didn't change, so it isn't written again and nobody is told.
    expect("time" in fake.playlist.flags).toBe(false);
    expect(hooks.callAll).not.toHaveBeenCalled();
  });

  it("tells the hook the time and the one before, only when the time changes", async () => {
    await toNight();
    expect(hooks.callAll.mock.calls).toEqual([[TIME_HOOK, "night", "day"]]);
    await toNight();
    expect(hooks.callAll).toHaveBeenCalledTimes(1);
    await changeTime(now => (now === "night" ? "day" : "night"));
    expect(hooks.callAll.mock.calls[1]).toEqual(["musicDeck.timeOfDay", "day", "night"]);
  });

  it("the same time again, with nothing to swap, sends nothing", async () => {
    const update = vi.spyOn(fake.playlist, "update");
    await toDay();
    expect(update).not.toHaveBeenCalled();
  });

  it("with no location and no time on any scene, a flip changes no sound", async () => {
    const old: FakeScene[] = [
      { id: "camp", name: "Camp", layers: [{ id: "fire" }, { id: "drums", at: ["tense"] }] },
      { id: "town", name: "Town", layers: [{ id: "tavern" }] },
      { id: "siege", name: "Siege", layers: [{ id: "horns", at: ["tense"] }] },
    ];
    fake.playlist = ambientPlaylist(old, ["fire", "tavern", "wind"], ["wind"]);
    await stackScene("siege");
    const before = JSON.stringify({ ...fake.playlist.flags, playing: fake.playlist.playing, sounds: fake.playlist.sounds });
    const update = vi.spyOn(fake.playlist, "update");
    await toNight();
    await toDay();
    await changeTime(now => (now === "night" ? "day" : "night"));
    // Each flip wrote the time and nothing else: no layer, no held scene, no pause note.
    expect(update.mock.calls.map(([change]) => change)).toEqual([
      { "flags.music-deck.time": "night" }, { "flags.music-deck.time": "day" }, { "flags.music-deck.time": "night" },
    ]);
    expect(playingNow()).toEqual(["fire", "tavern", "wind"]);
    expect(activeScenes()).toEqual(["camp", "town", "siege"]);
    expect(JSON.stringify({ ...fake.playlist.flags, time: undefined, playing: fake.playlist.playing, sounds: fake.playlist.sounds })).toBe(before);
    // And paused: the tap brings back exactly what was on.
    await toggleAmbient();
    await toDay();
    await toggleAmbient();
    expect(playingNow()).toEqual(["fire", "tavern", "wind"]);
    expect(activeScenes()).toEqual(["camp", "town", "siege"]);
  });

  it("waits its turn with other scene commands sent close together", async () => {
    // Each plans from what the one before left: Night swaps Forest Day, the storm stacks on top, then Day swaps back.
    await Promise.all([toNight(), stackScene("storm"), toDay()]);
    expect(playingNow()).toEqual(["birds", "leaves", "rain", "thunder"]);
    expect(timeOf()).toBe("day");
    // A scene key pressed with a flip is seen by it: Forest Night comes in by hand, and Day sends it to Forest Day.
    await toNight();
    await Promise.all([recallScene("fn"), toDay()]);
    expect(playingNow()).toEqual(["birds", "leaves", "thunder"]);
  });

  it("a layer toggle sent with it waits for it", async () => {
    await Promise.all([toNight(), toggleLayer("owls")]);
    expect(playingNow()).toEqual(["crickets", "thunder"]);
    expect(stored()[1].layers).toEqual([{ id: "owls", off: true }, { id: "crickets" }]);
  });

  it("each scene keeps its own level, and a partner you'd turned all the way down comes back at full", async () => {
    fake.mix = { sceneVols: { fd: 0.4, fn: 0 } };
    await toNight();
    expect(fake.mix.sceneVols).toEqual({ fd: 0.4, fn: 1 });
    fake.mix = { sceneVols: { fd: 0.4, fn: 0.7 } };
    await toDay();
    await toNight();
    expect(fake.mix.sceneVols).toEqual({ fd: 0.4, fn: 0.7 });
  });

  it("a partner that is empty, or has every layer off, is no partner: the scene keeps playing", async () => {
    const all = scenes();
    all[1].layers = [{ id: "owls", off: true }, { id: "crickets", off: true }];
    fake.playlist = ambientPlaylist(all, ["birds", "leaves"]);
    await toNight();
    expect(playingNow()).toEqual(["birds", "leaves"]);
    expect(timeOf()).toBe("night");
    all[1].layers = [];
    fake.playlist = ambientPlaylist(all, ["birds", "leaves"]);
    await toNight();
    expect(playingNow()).toEqual(["birds", "leaves"]);
  });

  describe("with a partner that has nothing at the tension level", () => {
    // Forest Night plays only at Tense, so at Calm it comes in held: lit and silent.
    const held = (): FakeScene[] => [
      { id: "fd", name: "Forest Day", location: "Forest", time: "day", layers: [{ id: "birds" }, { id: "leaves" }] },
      { id: "fn", name: "Forest Night", location: "Forest", time: "night", layers: [{ id: "owls", at: ["tense"] }] },
    ];

    beforeEach(() => {
      fake.playlist = ambientPlaylist(held(), ["birds", "leaves"]);
    });

    it("the swap goes quiet with the partner held, and leaves no pause note", async () => {
      // An older pause is still noted.
      fake.playlist.flags.resume = ["birds"];
      fake.playlist.flags.resumeScenes = ["fd"];
      await toNight();
      expect(playingNow()).toEqual([]);
      expect(fake.playlist.playing).toBe(false);
      expect(activeScenes()).toEqual(["fn"]);
      expect(fake.playlist.flags.resume).toEqual([]);
      expect(fake.playlist.flags.resumeScenes).toEqual([]);
      // A tap on the Ambient Dial has nothing of Forest Day's to bring back.
      await toggleAmbient();
      expect(playingNow()).toEqual([]);
      expect(activeScenes()).toEqual(["fn"]);
    });

    it("the held partner comes in when the tension reaches its level, and swaps back off the held list", async () => {
      await toNight();
      await changeTension(() => ({ level: "tense", back: null }));
      expect(playingNow()).toEqual(["owls"]);
      await changeTension(() => ({ level: "calm", back: null }));
      expect(activeScenes()).toEqual(["fn"]);
      await toDay();
      expect(playingNow()).toEqual(["birds", "leaves"]);
      expect(activeScenes()).toEqual(["fd"]);
      expect(fake.playlist.flags.heldScenes).toEqual([]);
    });

    it("turned off after the swap, the held partner leaves nothing for the Ambient Dial to bring back", async () => {
      await toNight();
      await toggleScene("fn");
      expect(activeScenes()).toEqual([]);
      // Nothing is noted. That is not the same as a world where nothing was ever paused, where every layer comes back.
      await toggleAmbient();
      expect(playingNow()).toEqual([]);
    });

    it("paused, flipped, brought back held and then turned off, a tap starts nothing either", async () => {
      await toggleAmbient();
      await toNight();
      await toggleAmbient();
      expect(playingNow()).toEqual([]);
      expect(activeScenes()).toEqual(["fn"]);
      await toggleScene("fn");
      await toggleAmbient();
      expect(playingNow()).not.toContain("birds");
      expect(playingNow()).not.toContain("leaves");
    });

    it("in a world where nothing was ever paused, a tap still brings every layer back", async () => {
      fake.playlist = ambientPlaylist(held(), []);
      expect(fake.playlist.flags.resume).toBeUndefined();
      await toggleAmbient();
      expect(playingNow()).toEqual(["birds", "leaves"]);
    });
  });

  describe("while the Ambient Dial has everything paused", () => {
    it("a flip swaps the paused list there and then, and the tap brings back the partners", async () => {
      await stackScene("storm");
      await toggleAmbient();
      expect(playingNow()).toEqual([]);
      const update = vi.spyOn(fake.playlist, "update");
      await toNight();
      // Nothing starts: only the time and the paused list are written.
      expect(playingNow()).toEqual([]);
      expect(update.mock.calls.map(([change]) => change)).toEqual([{
        "flags.music-deck.time": "night", "flags.music-deck.resume": ["rain", "thunder"], "flags.music-deck.resumeScenes": ["fn", "storm"],
      }]);
      await toggleAmbient();
      expect(playingNow()).toEqual(["owls", "crickets", "rain", "thunder"]);
      expect(activeScenes()).toEqual(["fn", "storm"]);
    });

    it("a plain resume brings back exactly what was paused, a Night scene tried out by day included", async () => {
      await recallScene("fn");
      await toggleAmbient();
      await toggleAmbient();
      expect(playingNow()).toEqual(["owls", "crickets", "thunder"]);
      expect(timeOf()).toBe("day");
    });

    it("Day asked for again still swaps the paused Night scene", async () => {
      await recallScene("fn");
      await toggleAmbient();
      await toDay();
      await toggleAmbient();
      expect(playingNow()).toEqual(["birds", "leaves", "thunder"]);
    });

    it("with nothing playing but a scene held, a flip still swaps the layers you paused", async () => {
      const all = scenes();
      all.push({ id: "siege", name: "Siege", layers: [{ id: "drums", at: ["tense"] } as any] });
      fake.playlist = ambientPlaylist(all, ["birds", "leaves"]);
      // Siege waits for Tense, so it is held. Forest Day is then faded out alone, which notes its layers.
      await stackScene("siege");
      await stackScene("fd");
      expect(playingNow()).toEqual([]);
      expect(activeScenes()).toEqual(["siege"]);
      await toNight();
      await toggleAmbient();
      expect(playingNow()).toEqual(["owls", "crickets"]);
      expect(activeScenes()).toEqual(["fn", "siege"]);
    });

    it("a flip with no partner among the paused scenes writes only the time", async () => {
      await recallScene("storm");
      await toggleAmbient();
      const update = vi.spyOn(fake.playlist, "update");
      await toNight();
      expect(update.mock.calls.map(([change]) => change)).toEqual([{ "flags.music-deck.time": "night" }]);
      await toggleAmbient();
      expect(playingNow()).toEqual(["rain", "thunder"]);
    });

    it("a paused partner you'd turned all the way down comes back at full on the tap", async () => {
      await toggleAmbient();
      fake.mix = { sceneVols: { fn: 0 } };
      await toNight();
      await toggleAmbient();
      expect(fake.mix.sceneVols.fn).toBe(1);
    });
  });
});

/** A Foundry map as the watcher reads it. `flags` are the module's own: its sound scene, and whether it follows its darkness. */
let maps = 0;
function fakeMap(darkness: number, flags: Record<string, unknown> = { followDarkness: true }) {
  const map = {
    id: `map${++maps}`, environment: { darknessLevel: darkness }, flags,
    getFlag: (_scope: string, key: string) => map.flags[key],
    // As Foundry does it: the map is changed, then the watcher hears of the change.
    setFlag: async (scope: string, key: string, value: unknown) => {
      map.flags[key] = value;
      mapUpdated(map, { flags: { [scope]: { [key]: value } } });
    },
  };
  return map;
}
/** Foundry changes the map, then tells it: the darkness is already the new one when the watcher hears of it. */
function darken(map: ReturnType<typeof fakeMap>, darkness: number, more: Record<string, unknown> = {}) {
  map.environment.darknessLevel = darkness;
  mapUpdated(map, { environment: { darknessLevel: darkness }, ...more });
}
/** Every command sent so far has had its turn. */
const settled = () => stackScene("nobody");

describe("the time of day, set by hand or by a map", () => {
  const scenes = (): FakeScene[] => [
    { id: "fd", name: "Forest Day", location: "Forest", time: "day", layers: [{ id: "birds" }] },
    { id: "fn", name: "Forest Night", location: "Forest", time: "night", layers: [{ id: "owls" }] },
    { id: "cave", name: "Cave", layers: [{ id: "drips" }] },
  ];
  const hooks = { callAll: vi.fn() };
  const table = { activeGM: true, active: null as ReturnType<typeof fakeMap> | null };

  beforeEach(() => {
    fake.playlist = ambientPlaylist(scenes(), ["birds"]);
    fake.mix = { sceneVols: {} };
    hooks.callAll.mockClear();
    table.activeGM = true;
    table.active = null;
    (globalThis as any).Hooks = hooks;
    (globalThis as any).game = { users: { get activeGM() { return { isSelf: table.activeGM }; } }, scenes: { get active() { return table.active; } } };
  });

  describe("the switch, a keybinding or a macro", () => {
    it("sets the time, flips it, and reads it back", async () => {
      await setTime("night");
      expect(timeOfDay()).toBe("night");
      expect(playingNow()).toEqual(["owls"]);
      await setTime("flip");
      expect(timeOfDay()).toBe("day");
      expect(playingNow()).toEqual(["birds"]);
      await setTime("flip");
      expect(timeOfDay()).toBe("night");
    });

    it("acts only on the active GM's client", async () => {
      table.activeGM = false;
      const update = vi.spyOn(fake.playlist, "update");
      await setTime("night");
      await setTime("flip");
      expect(update).not.toHaveBeenCalled();
      expect(timeOfDay()).toBe("day");
    });

    it("ignores anything that isn't Day, Night or flip", async () => {
      const update = vi.spyOn(fake.playlist, "update");
      await setTime("dusk" as any);
      expect(update).not.toHaveBeenCalled();
    });

    it("always acts: Day pressed at Day swaps a Night scene started by hand", async () => {
      await recallScene("fn");
      await setTime("day");
      expect(playingNow()).toEqual(["birds"]);
      expect(hooks.callAll).not.toHaveBeenCalled();
    });
  });

  describe("the darkness watcher", () => {
    it("turns to Night when the active map's darkness crosses 0.5, and back to Day", async () => {
      const map = table.active = fakeMap(0);
      rememberSides([map]);
      darken(map, 1);
      await settled();
      expect(timeOfDay()).toBe("night");
      expect(playingNow()).toEqual(["owls"]);
      expect(hooks.callAll.mock.calls).toEqual([[TIME_HOOK, "night", "day"]]);
      darken(map, 0.2);
      await settled();
      expect(timeOfDay()).toBe("day");
      expect(playingNow()).toEqual(["birds"]);
    });

    it("acts only on a crossing, so small steps can't undo a press on the switch", async () => {
      const map = table.active = fakeMap(0.6);
      rememberSides([map]);
      // The map is dark and the GM presses Day by hand.
      await setTime("day");
      const update = vi.spyOn(fake.playlist, "update");
      for (const d of [0.7, 0.8, 0.9, 1, 0.75, 0.5]) darken(map, d);
      await settled();
      expect(update).not.toHaveBeenCalled();
      expect(timeOfDay()).toBe("day");
      // Passing the line does act, once.
      for (const d of [0.45, 0.3, 0.1]) darken(map, d);
      await settled();
      expect(update).not.toHaveBeenCalled();
      darken(map, 0.55);
      await settled();
      expect(timeOfDay()).toBe("night");
      expect(update).toHaveBeenCalledTimes(1);
    });

    it("ignores a copy of the map in a compendium, even with the active map's id", async () => {
      const map = table.active = fakeMap(0);
      rememberSides([map]);
      const copy = { ...fakeMap(0), id: map.id, pack: "world.maps" };
      darken(copy as any, 1);
      await settled();
      expect(timeOfDay()).toBe("day");
      // The world's own map still crosses from the side it was on.
      darken(map, 1);
      await settled();
      expect(timeOfDay()).toBe("night");
    });

    it("a map first seen resting exactly on the line is on the side the table's time says", async () => {
      await setTime("night");
      const map = table.active = fakeMap(0.5);
      rememberSides([map]);
      expect(sideFor(map)).toBe("night");
      darken(map, 0.2);
      await settled();
      expect(timeOfDay()).toBe("day");
    });

    it("a map seen for the first time reads its darkness as it is", async () => {
      const map = table.active = fakeMap(0.9);
      expect(sideFor(map)).toBe("night");
      darken(map, 1);
      await settled();
      expect(timeOfDay()).toBe("day");
      darken(map, 0);
      await settled();
      expect(timeOfDay()).toBe("day");
      expect(sideFor(map)).toBe("day");
    });

    it("ignores a map that isn't the active one, even the one you're looking at", async () => {
      const active = table.active = fakeMap(0);
      const viewed = fakeMap(0);
      rememberSides([active, viewed]);
      const update = vi.spyOn(fake.playlist, "update");
      darken(viewed, 1);
      await settled();
      expect(update).not.toHaveBeenCalled();
      expect(timeOfDay()).toBe("day");
      // It still noted the side, so that map's next small step is no crossing once it's active.
      table.active = viewed;
      darken(viewed, 0.8);
      await settled();
      expect(update).not.toHaveBeenCalled();
    });

    it("ignores a map that hasn't opted in, and with no map active", async () => {
      const map = table.active = fakeMap(0, {});
      rememberSides([map]);
      const update = vi.spyOn(fake.playlist, "update");
      darken(map, 1);
      table.active = null;
      const stray = fakeMap(0);
      rememberSides([stray]);
      darken(stray, 1);
      await settled();
      expect(update).not.toHaveBeenCalled();
      // Ticking the box afterwards doesn't turn a darkness that already crossed into a crossing.
      table.active = map;
      map.flags.followDarkness = true;
      darken(map, 0.9);
      await settled();
      expect(update).not.toHaveBeenCalled();
    });

    it("acts only on the active GM's client, and every client notes the side", async () => {
      const map = table.active = fakeMap(0);
      rememberSides([map]);
      table.activeGM = false;
      const update = vi.spyOn(fake.playlist, "update");
      darken(map, 1);
      await settled();
      expect(update).not.toHaveBeenCalled();
      expect(sideFor(map)).toBe("night");
    });

    it("ignores an update with no darkness in it, as one to a map whose darkness is locked", async () => {
      const map = table.active = fakeMap(0);
      rememberSides([map]);
      const update = vi.spyOn(fake.playlist, "update");
      mapUpdated(map, { name: "Forest" });
      mapUpdated(map, { environment: { darknessLock: true } });
      mapUpdated(map, {});
      await settled();
      expect(update).not.toHaveBeenCalled();
      expect(sideFor(map)).toBe("day");
    });

    it("skips an update that carries the active flag, and still notes the side", async () => {
      const map = table.active = fakeMap(0);
      rememberSides([map]);
      const update = vi.spyOn(fake.playlist, "update");
      darken(map, 1, { active: true });
      await settled();
      expect(update).not.toHaveBeenCalled();
      expect(sideFor(map)).toBe("night");
    });

    it("always acts on a crossing: Night at Night swaps a Day scene started by hand", async () => {
      const map = table.active = fakeMap(0);
      rememberSides([map]);
      await setTime("night");
      await recallScene("fd");
      darken(map, 1);
      await settled();
      expect(playingNow()).toEqual(["owls"]);
    });
  });

  describe("opting a map in", () => {
    /** The box is ticked or cleared, in the map's configuration or with the tab's Follow map button. */
    const tick = (map: ReturnType<typeof fakeMap>, on = true) => map.setFlag("music-deck", "followDarkness", on);

    it("turns to Night at once on an active map that is already dark, with no crossing", async () => {
      const map = table.active = fakeMap(1, {});
      rememberSides([map]);
      await tick(map);
      await settled();
      expect(timeOfDay()).toBe("night");
      expect(playingNow()).toEqual(["owls"]);
      expect(hooks.callAll.mock.calls).toEqual([[TIME_HOOK, "night", "day"]]);
    });

    it("turns back to Day on a light map when the table was at Night", async () => {
      const map = table.active = fakeMap(0.2, {});
      rememberSides([map]);
      await setTime("night");
      await tick(map);
      await settled();
      expect(timeOfDay()).toBe("day");
      expect(playingNow()).toEqual(["birds"]);
    });

    it("writes nothing when the time already matches the map, so a Night scene started by hand plays on", async () => {
      const map = table.active = fakeMap(0, {});
      rememberSides([map]);
      await recallScene("fn");
      const update = vi.spyOn(fake.playlist, "update");
      await tick(map);
      await settled();
      expect(update).not.toHaveBeenCalled();
      expect(playingNow()).toEqual(["owls"]);
    });

    it("changes nothing when the box is cleared", async () => {
      const map = table.active = fakeMap(1);
      rememberSides([map]);
      const update = vi.spyOn(fake.playlist, "update");
      await tick(map, false);
      await settled();
      expect(update).not.toHaveBeenCalled();
      expect(timeOfDay()).toBe("day");
    });

    it("changes nothing on a map that isn't the active one, or on another GM's client", async () => {
      const active = table.active = fakeMap(0, {});
      const viewed = fakeMap(1, {});
      rememberSides([active, viewed]);
      await tick(viewed);
      table.activeGM = false;
      active.environment.darknessLevel = 1;
      rememberSides([active]);
      await tick(active);
      await settled();
      expect(timeOfDay()).toBe("day");
    });

    it("still follows a crossing that arrives in the same update as the tick", async () => {
      const map = table.active = fakeMap(0, {});
      rememberSides([map]);
      map.flags.followDarkness = true;
      darken(map, 1, { flags: { "music-deck": { followDarkness: true } } });
      await settled();
      expect(timeOfDay()).toBe("night");
      expect(hooks.callAll).toHaveBeenCalledTimes(1);
    });
  });

  describe("the Follow map button", () => {
    it("ticks the box on the active map, which sets the time, and clears it on the next press", async () => {
      const map = table.active = fakeMap(1, {});
      rememberSides([map]);
      await toggleFollow();
      await settled();
      expect(map.flags.followDarkness).toBe(true);
      expect(timeOfDay()).toBe("night");
      await toggleFollow();
      await settled();
      expect(map.flags.followDarkness).toBe(false);
      expect(timeOfDay()).toBe("night");
    });

    it("does nothing with no active map, or on another GM's client", async () => {
      await toggleFollow();
      const map = table.active = fakeMap(1, {});
      table.activeGM = false;
      await toggleFollow();
      expect(map.flags.followDarkness).toBeUndefined();
    });
  });

  describe("activating a map", () => {
    it("that follows its darkness writes the time and recalls the scene for it, in one update", async () => {
      // The map names Forest Day and it is dark: Forest Night plays, and Forest Day never starts.
      fake.playlist = ambientPlaylist(scenes(), ["drips"]);
      const map = table.active = fakeMap(0.8, { followDarkness: true, soundScene: "fd" });
      const update = vi.spyOn(fake.playlist, "update");
      recallFor(map);
      await settled();
      expect(update).toHaveBeenCalledTimes(1);
      expect(update.mock.calls[0][0]).toEqual({
        playing: true, "flags.music-deck.time": "night",
        sounds: [{ _id: "owls", playing: true }, { _id: "drips", playing: false }],
      });
      expect(playingNow()).toEqual(["owls"]);
      expect(timeOfDay()).toBe("night");
      expect(hooks.callAll.mock.calls).toEqual([[TIME_HOOK, "night", "day"]]);
    });

    it("that names the scene already for its time plays that one", async () => {
      await setTime("night");
      const map = table.active = fakeMap(0, { followDarkness: true, soundScene: "fd" });
      recallFor(map);
      await settled();
      expect(playingNow()).toEqual(["birds"]);
      expect(timeOfDay()).toBe("day");
    });

    it("that names a scene with no partner for its time plays the scene it names", async () => {
      const map = table.active = fakeMap(1, { followDarkness: true, soundScene: "cave" });
      recallFor(map);
      await settled();
      expect(playingNow()).toEqual(["drips"]);
      expect(timeOfDay()).toBe("night");
      const all = scenes();
      all[1].layers = [];
      fake.playlist = ambientPlaylist(all, []);
      recallFor(fakeMap(1, { followDarkness: true, soundScene: "fd" }));
      await settled();
      expect(playingNow()).toEqual(["birds"]);
    });

    it("that follows its darkness and names no scene sets the time, and the playing scenes swap", async () => {
      const map = table.active = fakeMap(1);
      recallFor(map);
      await settled();
      expect(timeOfDay()).toBe("night");
      expect(playingNow()).toEqual(["owls"]);
      // A sound scene since deleted counts as none.
      recallFor(fakeMap(0, { followDarkness: true, soundScene: "gone" }));
      await settled();
      expect(playingNow()).toEqual(["birds"]);
    });

    it("that hasn't opted in plays the scene it names and leaves the time alone, as before", async () => {
      await setTime("night");
      const update = vi.spyOn(fake.playlist, "update");
      recallFor(fakeMap(0, { soundScene: "fd" }));
      await settled();
      expect(playingNow()).toEqual(["birds"]);
      expect(timeOfDay()).toBe("night");
      expect(update).toHaveBeenCalledTimes(1);
      // With no sound scene either, nothing is sent.
      recallFor(fakeMap(0, {}));
      await settled();
      expect(update).toHaveBeenCalledTimes(1);
    });

    it("does nothing on a client that isn't the active GM's, but notes the map's side", async () => {
      table.activeGM = false;
      const map = table.active = fakeMap(0.9, { followDarkness: true, soundScene: "fd" });
      const update = vi.spyOn(fake.playlist, "update");
      recallFor(map);
      await settled();
      expect(update).not.toHaveBeenCalled();
      expect(sideFor(map)).toBe("night");
    });

    it("is handled once: the darkness that came with it isn't a crossing afterwards", async () => {
      const map = table.active = fakeMap(0, { followDarkness: true, soundScene: "fd" });
      rememberSides([map]);
      // The map is activated in the same update that darkens it.
      darken(map, 1, { active: true });
      recallFor(map);
      await settled();
      expect(timeOfDay()).toBe("night");
      const update = vi.spyOn(fake.playlist, "update");
      darken(map, 0.9);
      await settled();
      expect(update).not.toHaveBeenCalled();
    });

    it("waits its turn with a scene key pressed as the map activates", async () => {
      const map = table.active = fakeMap(1, { followDarkness: true, soundScene: "fd" });
      await Promise.all([stackScene("cave"), (recallFor(map), settled())]);
      expect(playingNow()).toEqual(["owls"]);
    });

    it("while the ambience is paused, the paused list swaps with the time", async () => {
      // Forest Night comes in held at Calm, so nothing plays and the pause is still waiting for the tap.
      const all = scenes();
      all[1].layers = [{ id: "owls", at: ["tense"] }];
      fake.playlist = ambientPlaylist(all, ["birds"]);
      await toggleAmbient();
      await recallAtTime("night", "fd");
      expect(fake.playlist.flags.resumeScenes).toEqual(["fn"]);
      expect(fake.playlist.flags.resume).toEqual([]);
      await toggleAmbient();
      expect(playingNow()).toEqual([]);
      expect(activeScenes()).toEqual(["fn"]);
    });
  });

  describe("the map's own document class", () => {
    it("runs Foundry's own update and activation first, and never throws into them", () => {
      const calls: string[] = [];
      class BaseScene {
        id = "broken";
        get environment(): { darknessLevel: number } { throw new Error("no environment"); }
        getFlag(): unknown { throw new Error("no flags"); }
        _onUpdate() { calls.push("update"); }
        _onActivate() { calls.push("activate"); }
      }
      (globalThis as any).CONFIG = { Scene: { documentClass: BaseScene } };
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      registerSceneSound();
      const map = new (globalThis as any).CONFIG.Scene.documentClass();
      expect(map).toBeInstanceOf(BaseScene);
      expect(() => map._onUpdate({ environment: { darknessLevel: 1 } }, {}, "gm")).not.toThrow();
      expect(() => map._onActivate(true, {})).not.toThrow();
      expect(() => map._onActivate(false, {})).not.toThrow();
      expect(calls).toEqual(["update", "activate", "activate"]);
      expect(error).toHaveBeenCalledTimes(2);
      error.mockRestore();
    });

    it("hears a darkness change through Scene#_onUpdate, whichever map this client is viewing", async () => {
      class BaseScene {
        id = "seen";
        environment = { darknessLevel: 0 };
        flags: Record<string, unknown> = { followDarkness: true };
        getFlag(_scope: string, key: string) { return this.flags[key]; }
        _onUpdate(changed: any) { this.environment.darknessLevel = changed.environment?.darknessLevel ?? this.environment.darknessLevel; }
        _onActivate() {}
      }
      (globalThis as any).CONFIG = { Scene: { documentClass: BaseScene } };
      registerSceneSound();
      const map = new (globalThis as any).CONFIG.Scene.documentClass();
      table.active = map;
      rememberSides([map]);
      map._onUpdate({ environment: { darknessLevel: 1 } }, { animateDarkness: 10000 }, "gm");
      await settled();
      expect(timeOfDay()).toBe("night");
      expect(playingNow()).toEqual(["owls"]);
    });
  });
});
