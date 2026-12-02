import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Decks A and B with a Calm and a Tense queue each (stand-in playlists, the real channels.ts and decks.ts): what a
 * level change, the end of a battle and loading a Score do to them.
 */
type FakeSound = {
  id: string; path: string; name: string; sort: number; playing: boolean; pausedTime: number | null;
  sound?: { currentTime: number }; flags: Record<string, unknown>; parent?: any;
};
const fake = vi.hoisted(() => ({ playlists: [] as any[], tension: { level: "calm", back: null } as { level: string; back: string | null }, fader: 0 }));

vi.mock("../src/live-gain", () => ({
  MODULE_ID: "music-deck",
  channelOf: (p: any) => p?.flags?.channel,
  getMix: () => ({ fader: fake.fader, battle: 0 }),
}));
vi.mock("../src/scenes", () => ({ tensionOf: () => fake.tension, SCENE_FADE_MS: 3000 }));
vi.mock("../src/combat", () => ({ inBattle: () => false, battleId: () => null }));
vi.mock("../src/cue-sheets", () => ({ getSheet: () => undefined }));
vi.mock("../src/cue-player", () => ({ goToCue: async () => false, playingCueOf: () => undefined }));
vi.mock("../src/mixer", () => ({ autofade: async () => undefined }));

import { activeQueue, currentSound, deckPlaylist } from "../src/channels";
import { followLevel, forgetScore, pause, play, replaceQueues, resumeHeld } from "../src/decks";

let nextId = 0;
const tick = () => new Promise(r => setTimeout(r, 0));

function playlist(channel: string, queue: "calm" | "tense", tracks: { path: string; playing?: boolean; pausedTime?: number; at?: number }[]) {
  const all: FakeSound[] = [];
  const sounds = Object.defineProperties(Object.assign(all, {
    get: (id: string) => all.find(s => s.id === id),
    has: (id: string) => all.some(s => s.id === id),
  }), {
    size: { get: () => all.length },
    contents: { get: () => [...all] },
  });
  const make = (d: any): FakeSound => {
    const s: any = {
      id: `s${nextId++}`, sort: 0, playing: false, pausedTime: null, flags: {}, ...d, parent: p,
      getFlag: (_scope: string, key: string) => s.flags[key],
      async update(change: any) {
        await tick();
        // Foundry: a sound that stops with a position is cut; without one it fades. Record which, to check.
        if (change.playing === false && s.playing) s.stoppedWith = "pausedTime" in change && change.pausedTime ? "cut" : "fade";
        Object.assign(s, change);
      },
      async delete() { await tick(); all.splice(all.indexOf(s), 1); },
    };
    return s;
  };
  const p: any = {
    flags: { channel, ...(queue === "tense" ? { queue: "tense" } : {}) } as Record<string, unknown>,
    sounds,
    get playing() { return all.some(s => s.playing); },
    get playbackOrder() { return [...all].sort((a, b) => a.sort - b.sort).map(s => s.id); },
    getFlag: (_scope: string, key: string) => p.flags[key],
    async setFlag(_scope: string, key: string, value: unknown) { await tick(); p.flags[key] = value; },
    async unsetFlag(_scope: string, key: string) { await tick(); delete p.flags[key]; },
    async createEmbeddedDocuments(_type: string, data: any[]) {
      await tick();
      const made = data.map(d => make(d));
      all.push(...made);
      return made;
    },
    async deleteEmbeddedDocuments(_type: string, ids: string[]) {
      await tick();
      for (const id of ids) all.splice(all.findIndex(s => s.id === id), 1);
    },
    async updateEmbeddedDocuments(_type: string, updates: { _id: string; sort: number }[]) {
      for (const u of updates) Object.assign(sounds.get(u._id)!, { sort: u.sort });
    },
    // Foundry's playSound on a sequential playlist: this sound plays, the others stop (with the fade) and lose their place.
    async playSound(sound: FakeSound) {
      await tick();
      for (const s of all) {
        if (s.id === sound.id) s.playing = true;
        else { if (s.playing) (s as any).stoppedWith = "fade"; s.playing = false; s.pausedTime = null; }
      }
    },
  };
  tracks.forEach((t, i) => all.push(make({
    path: t.path, name: t.path, sort: (i + 1) * 100_000, playing: !!t.playing, pausedTime: t.pausedTime ?? null,
    sound: { currentTime: t.at ?? 0 },
  })));
  return p;
}

const on = (deck: string, queue: "calm" | "tense") => fake.playlists.find(p => p.flags.channel === deck && (p.flags.queue ?? "calm") === queue);
const byPath = (deck: string, queue: "calm" | "tense", path: string) => on(deck, queue).sounds.find((s: FakeSound) => s.path === path) as FakeSound;
const playingOn = (deck: string) => fake.playlists.filter(p => p.flags.channel === deck).flatMap(p => p.sounds.filter((s: FakeSound) => s.playing).map((s: FakeSound) => s.path));

beforeEach(() => {
  fake.tension = { level: "calm", back: null };
  fake.fader = 0;
  (globalThis as any).game = { audio: { locked: true }, users: { activeGM: { isSelf: true } } };
  (globalThis as any).CONST = { PLAYLIST_MODES: { SEQUENTIAL: 0, SHUFFLE: 1 } };
  fake.playlists = [
    playlist("A", "calm", [{ path: "calm/road.ogg", playing: true, at: 42 }, { path: "calm/inn.ogg" }]),
    playlist("A", "tense", [{ path: "tense/drums.ogg" }, { path: "tense/storm.ogg" }]),
    playlist("B", "calm", [{ path: "calm/forest.ogg", pausedTime: 12 }]),
    playlist("B", "tense", [{ path: "tense/wolves.ogg" }]),
  ];
  Object.defineProperty((globalThis as any).game, "playlists", { value: Object.assign(fake.playlists, { get: () => undefined }), configurable: true });
});

describe("a level change", () => {
  it("fades a playing deck to its Tense queue, keeping its Calm track paused where it was", async () => {
    fake.tension = { level: "tense", back: null };
    await followLevel();
    expect(playingOn("A")).toEqual(["tense/drums.ogg"]);
    const road = byPath("A", "calm", "calm/road.ogg");
    // It faded out (stopped without a position), then got its position: coming back resumes it at the same second.
    expect((road as any).stoppedWith).toBe("fade");
    expect(road.pausedTime).toBe(42);
    expect(on("A", "calm").flags.current).toBe(road.id);
  });

  it("flips a paused deck silently: nothing starts, and it's cued on the Tense queue's track", async () => {
    fake.tension = { level: "tense", back: null };
    await followLevel();
    expect(playingOn("B")).toEqual([]);
    expect(activeQueue("B")).toBe("tense");
    expect(currentSound("B").path).toBe("tense/wolves.ogg");
    // Its Calm track keeps its place for the way back.
    expect(byPath("B", "calm", "calm/forest.ogg").pausedTime).toBe(12);
  });

  it("back to Calm resumes the Calm track at the second it left", async () => {
    fake.tension = { level: "tense", back: null };
    await followLevel();
    fake.tension = { level: "calm", back: null };
    await followLevel();
    expect(playingOn("A")).toEqual(["calm/road.ogg"]);
    expect(byPath("A", "calm", "calm/road.ogg").pausedTime).toBe(42);
    expect(byPath("A", "tense", "tense/drums.ogg").pausedTime).not.toBeNull();
  });

  it("leaves a deck with an empty Tense queue as it was", async () => {
    on("A", "tense").sounds.splice(0);
    fake.tension = { level: "tense", back: null };
    await followLevel();
    expect(playingOn("A")).toEqual(["calm/road.ogg"]);
    expect(activeQueue("A")).toBe("calm");
  });

  it("plays, pauses and resumes the active queue", async () => {
    await pause("A");
    expect(playingOn("A")).toEqual([]);
    fake.tension = { level: "tense", back: null };
    expect(deckPlaylist("A")).toBe(on("A", "tense"));
    await play("A");
    expect(playingOn("A")).toEqual(["tense/drums.ogg"]);
  });
});

describe("the end of a battle", () => {
  beforeEach(async () => {
    // A battle began at Tense: A was playing its Tense queue and was paused under the Battle deck.
    fake.tension = { level: "tense", back: null };
    await followLevel();
    await pause("A");
    fake.tension = { level: "battle", back: "tense" };
  });

  it("waits on the Tense queue during the battle", () => {
    expect(activeQueue("A")).toBe("tense");
  });

  it("back at Tense resumes the held Tense track", async () => {
    const drums = byPath("A", "tense", "tense/drums.ogg");
    fake.tension = { level: "tense", back: null };
    await resumeHeld("A", "tense", drums.id);
    expect(playingOn("A")).toEqual(["tense/drums.ogg"]);
  });

  it("ending at Calm resumes the Calm queue instead, at the second it left", async () => {
    const drums = byPath("A", "tense", "tense/drums.ogg");
    fake.tension = { level: "calm", back: null };
    await followLevel();
    await resumeHeld("A", "tense", drums.id);
    expect(playingOn("A")).toEqual(["calm/road.ogg"]);
    expect(byPath("A", "calm", "calm/road.ogg").pausedTime).toBe(42);
  });
});

describe("loading a Score", () => {
  const lists = {
    calm: [{ path: "score/camp.ogg", name: "Camp" }, { path: "score/river.ogg", name: "River" }],
    tense: [{ path: "score/hunt.ogg", name: "Hunt" }],
  };

  it("onto a silent deck: replaces both queues and cues the first track of the active queue", async () => {
    await replaceQueues("B", lists);
    expect(on("B", "calm").sounds.map((s: FakeSound) => s.path)).toEqual(["score/camp.ogg", "score/river.ogg"]);
    expect(on("B", "tense").sounds.map((s: FakeSound) => s.path)).toEqual(["score/hunt.ogg"]);
    expect(playingOn("B")).toEqual([]);
    expect(currentSound("B").path).toBe("score/camp.ogg");
  });

  it("onto a playing deck: fades to the first track of the active queue, and the old track goes", async () => {
    fake.tension = { level: "tense", back: null };
    await replaceQueues("A", lists);
    expect(playingOn("A")).toEqual(["score/hunt.ogg"]);
    expect(on("A", "calm").sounds.map((s: FakeSound) => s.path)).toEqual(["score/camp.ogg", "score/river.ogg"]);
  });

  it("a hand edit forgets the loaded Score", async () => {
    on("A", "calm").flags.score = "s1";
    await forgetScore("A");
    expect(on("A", "calm").flags.score).toBeUndefined();
  });
});
