import { beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in for the "Music Deck – Ambient" playlist, as in scene-commands.test.ts. */
type FakeSound = { id: string; playing: boolean; volume: number };
const fake = vi.hoisted(() => ({ playlist: null as any, mix: { sceneVols: {} as Record<string, number> } }));

vi.mock("../src/channels", () => ({
  playlistFor: (channel: string) => (channel === "ambient" ? fake.playlist : undefined),
  queueOf: (p: any) => (p ? [...p.sounds] : []),
}));

vi.mock("../src/live-gain", () => ({
  MODULE_ID: "music-deck",
  getMix: () => ({ ...fake.mix }),
  setMix: (change: any) => Object.assign(fake.mix, change),
}));

import { toggleAmbient, toggleLayer } from "../src/layers";
import { activeScenes, changeTension, changeTime, recallScene, scenesOf, stackScene, tensionOf } from "../src/scenes";
import { battleBegins, battleEnds, type TensionLevel } from "../src/tension-level";

type Layer = { id: string; at?: TensionLevel[]; off?: boolean };

function ambientPlaylist(scenes: { id: string; name: string; layers: Layer[]; location?: string; time?: string }[], playing: string[], general: string[] = []) {
  const all: FakeSound[] = [...scenes.flatMap(s => s.layers).map(({ id }) => id), ...general].map(id => ({ id, playing: playing.includes(id), volume: 0.5 }));
  const sounds = Object.assign(all, { has: (id: string) => all.some(s => s.id === id), get: (id: string) => all.find(s => s.id === id) });
  const p = {
    playing: playing.length > 0,
    flags: { scenes } as Record<string, unknown>,
    sounds,
    getFlag: (_scope: string, key: string) => p.flags[key],
    async setFlag(_scope: string, key: string, value: unknown) { p.flags[key] = value; },
    async playSound(sound: FakeSound) {
      return p.update({ playing: true, sounds: [{ _id: sound.id, playing: true }] });
    },
    async stopSound(sound: FakeSound) {
      return p.update({ playing: all.some(s => s.id !== sound.id && s.playing), sounds: [{ _id: sound.id, playing: false }] });
    },
    async update(change: any) {
      await new Promise(r => setTimeout(r, 5));
      if ("playing" in change) p.playing = change.playing;
      for (const [key, value] of Object.entries(change)) if (key.startsWith("flags.")) p.flags[key.split(".").at(-1)!] = value;
      for (const s of change.sounds ?? []) Object.assign(sounds.get(s._id)!, s);
    },
  };
  return p;
}

const playingNow = () => fake.playlist.sounds.filter((s: FakeSound) => s.playing).map((s: FakeSound) => s.id);
const setLevel = (level: Exclude<TensionLevel, "battle">) => changeTension(s => battleEnds(s, level));

describe("the tension level changes what plays", () => {
  // Forest Camp: birds at Calm, the fire at Calm and Tense, wind at Tense. Storm is Tense only. Thunder is General.
  const scenes = () => [
    { id: "forest", name: "Forest Camp", layers: [{ id: "birds", at: ["calm"] }, { id: "fire", at: ["calm", "tense"] }, { id: "wind", at: ["tense"] }] as Layer[] },
    { id: "storm", name: "Storm", layers: [{ id: "rain", at: ["tense"] }] as Layer[] },
  ];

  beforeEach(() => {
    fake.playlist = ambientPlaylist(scenes(), ["birds", "fire", "thunder"], ["thunder"]);
    fake.mix = { sceneVols: {} };
  });

  it("Tense fades wind in and birds out in one update, and is kept on the Ambient playlist", async () => {
    await setLevel("tense");
    expect(playingNow()).toEqual(["fire", "wind", "thunder"]);
    expect(fake.playlist.flags.tension).toEqual({ level: "tense", back: null });
    expect(tensionOf().level).toBe("tense");
  });

  it("recalling a scene plays only its layers at the level", async () => {
    await setLevel("tense");
    await recallScene("storm");
    expect(playingNow()).toEqual(["rain", "thunder"]);
  });

  it("a scene with nothing at the level stays on and comes back at its level", async () => {
    await stackScene("storm");
    expect(playingNow()).toEqual(["birds", "fire", "thunder"]);
    expect(activeScenes()).toEqual(["forest", "storm"]);
    await setLevel("tense");
    expect(playingNow().sort()).toEqual(["fire", "rain", "thunder", "wind"]);
    // Holding it again for a stack turns it off.
    await setLevel("calm");
    expect(activeScenes()).toEqual(["forest", "storm"]);
    await stackScene("storm");
    expect(activeScenes()).toEqual(["forest"]);
  });

  it("a battle that began at Tense goes back to Tense, and the scene with it", async () => {
    await setLevel("tense");
    await changeTension(battleBegins);
    // Nothing in Forest Camp plays at Battle: it waits, still on. General thunder carries on.
    expect(playingNow()).toEqual(["thunder"]);
    expect(activeScenes()).toEqual(["forest"]);
    expect(fake.playlist.flags.tension).toEqual({ level: "battle", back: "tense" });
    await changeTension(s => battleEnds(s));
    expect(playingNow().sort()).toEqual(["fire", "thunder", "wind"]);
    expect(tensionOf()).toEqual({ level: "tense", back: null });
  });

  it("a waiting layer turned on by hand plays until the next level change, and its scene doesn't remember it", async () => {
    await toggleLayer("wind");
    expect(playingNow()).toContain("wind");
    expect(scenesOf()[0].layers[2]).toEqual({ id: "wind", at: ["tense"] });
    await setLevel("tense");
    await setLevel("calm");
    expect(playingNow()).not.toContain("wind");
  });

  it("a layer at the level turned off is remembered by its scene, as before", async () => {
    await toggleLayer("birds");
    expect(scenesOf()[0].layers[0]).toEqual({ id: "birds", at: ["calm"], off: true });
    await setLevel("tense");
    await setLevel("calm");
    expect(playingNow()).not.toContain("birds");
  });

  it("pausing the layers lets go of a held scene", async () => {
    await stackScene("storm");
    await toggleAmbient();
    expect(activeScenes()).toEqual([]);
  });

  it("the same level again changes nothing", async () => {
    const update = vi.spyOn(fake.playlist, "update");
    await setLevel("calm");
    expect(update).not.toHaveBeenCalled();
  });
});

describe("the Ambient Dial's pause and the level", () => {
  // Camp: wind at every level, birds at Calm, drums at Tense. Siege: horns at Tense only. Thunder is General.
  const scenes = () => [
    { id: "camp", name: "Camp", layers: [{ id: "wind" }, { id: "birds", at: ["calm"] }, { id: "drums", at: ["tense"] }] as Layer[] },
    { id: "siege", name: "Siege", layers: [{ id: "horns", at: ["tense"] }] as Layer[] },
  ];

  beforeEach(() => {
    fake.playlist = ambientPlaylist(scenes(), ["wind", "birds", "thunder"], ["thunder", "crickets"]);
    fake.mix = { sceneVols: {} };
  });

  it("a level change while paused is heard on the tap: the scene comes back at the level now", async () => {
    await toggleAmbient();
    expect(playingNow()).toEqual([]);
    await setLevel("tense");
    expect(playingNow()).toEqual([]);
    await toggleAmbient();
    expect(playingNow().sort()).toEqual(["drums", "thunder", "wind"]);
  });

  it("brings back only the General layers that were on", async () => {
    await toggleAmbient();
    await toggleAmbient();
    expect(playingNow().sort()).toEqual(["birds", "thunder", "wind"]);
  });

  it("keeps a layer turned off in its scene off", async () => {
    await toggleLayer("wind");
    await toggleAmbient();
    await setLevel("tense");
    await toggleAmbient();
    expect(playingNow().sort()).toEqual(["drums", "thunder"]);
  });

  it("a held scene comes back with its layers at the new level", async () => {
    await stackScene("siege");
    expect(activeScenes()).toEqual(["camp", "siege"]);
    await toggleAmbient();
    await setLevel("tense");
    await toggleAmbient();
    expect(playingNow().sort()).toEqual(["drums", "horns", "thunder", "wind"]);
  });

  it("a scene with nothing at the level now stays on, held", async () => {
    fake.playlist = ambientPlaylist(scenes(), ["horns"]);
    await setLevel("tense");
    fake.playlist.sounds.get("horns").playing = true;
    await toggleAmbient();
    await setLevel("calm");
    await toggleAmbient();
    expect(playingNow()).toEqual([]);
    expect(activeScenes()).toEqual(["siege"]);
  });
});

describe("the tension level after the time of day swaps a scene", () => {
  // Forest Day: birds at Calm, wind at Tense. Forest Night: owls at Calm, wolves at Tense, crickets at both.
  const scenes = () => [
    { id: "fd", name: "Forest Day", location: "Forest", time: "day", layers: [{ id: "birds", at: ["calm"] }, { id: "wind", at: ["tense"] }] as Layer[] },
    { id: "fn", name: "Forest Night", location: "Forest", time: "night", layers: [{ id: "owls", at: ["calm"] }, { id: "wolves", at: ["tense"] }, { id: "crickets", at: ["calm", "tense"] }] as Layer[] },
  ];

  beforeEach(() => {
    fake.playlist = ambientPlaylist(scenes(), ["birds", "thunder"], ["thunder"]);
    fake.mix = { sceneVols: {} };
  });

  it("the partner comes in at the level now, and the next tension change acts on it", async () => {
    await changeTime(() => "night");
    expect(playingNow().sort()).toEqual(["crickets", "owls", "thunder"]);
    await setLevel("tense");
    // Forest Day has left: its wind doesn't come in.
    expect(playingNow().sort()).toEqual(["crickets", "thunder", "wolves"]);
    expect(activeScenes()).toEqual(["fn"]);
  });

  it("a swap at Tense brings the partner's Tense layers, and leaves the level alone", async () => {
    await setLevel("tense");
    expect(playingNow().sort()).toEqual(["thunder", "wind"]);
    await changeTime(() => "night");
    expect(playingNow().sort()).toEqual(["crickets", "thunder", "wolves"]);
    expect(tensionOf()).toEqual({ level: "tense", back: null });
  });

  it("a layer turned on by hand in the scene that leaves stops with it", async () => {
    await toggleLayer("wind");
    expect(playingNow().sort()).toEqual(["birds", "thunder", "wind"]);
    await changeTime(() => "night");
    expect(playingNow().sort()).toEqual(["crickets", "owls", "thunder"]);
    // Its scene never remembered the hand-played layer.
    expect(scenesOf()[0].layers[1]).toEqual({ id: "wind", at: ["tense"] });
  });
});
