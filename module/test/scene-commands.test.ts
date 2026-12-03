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

import { toggleAmbient, toggleLayer } from "../src/layers";
import { adoptLayers, moveLayer, moveScene, nudgeScene, playCombo, recallScene, rememberLayer, scenesOf, setScene, stackScene, toggleScene, updateScene } from "../src/scenes";

/** A layer as Foundry holds it: `flags` are the module's own (a layer that follows the General folder has one). */
function fakeSound(id: string, playing = false, volume = 0.5, flags: Record<string, unknown> = {}): FakeSound {
  const sound: FakeSound = {
    id, playing, volume, flags,
    getFlag: (_scope, key) => sound.flags[key],
    toObject: () => ({ _id: sound.id, name: sound.id, playing: sound.playing, volume: sound.volume, flags: { "music-deck": { ...sound.flags } } }),
  };
  return sound;
}

type FakeScene = { id: string; name: string; layers: { id: string; off?: boolean }[]; [field: string]: unknown };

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
