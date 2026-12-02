import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Decks A and B with a Calm and a Tense queue each (stand-in playlists, the real channels.ts and decks.ts): what a
 * level change, the end of a battle and loading a Score do to them.
 */
type FakeSound = {
  id: string; path: string; name: string; sort: number; playing: boolean; pausedTime: number | null;
  sound?: { currentTime: number; duration: number }; flags: Record<string, unknown>; parent?: any;
};
const fake = vi.hoisted(() => ({ playlists: [] as any[], tension: { level: "calm", back: null } as { level: string; back: string | null }, fader: 0 }));

vi.mock("../src/live-gain", () => ({
  MODULE_ID: "music-deck",
  channelOf: (p: any) => p?.flags?.channel ?? p?.flags?.tenseOf,
  getMix: () => ({ fader: fake.fader, battle: 0 }),
}));
vi.mock("../src/scenes", () => ({ tensionOf: () => fake.tension, SCENE_FADE_MS: 3000 }));
vi.mock("../src/combat", () => ({ inBattle: () => false, battleId: () => null }));
vi.mock("../src/cue-sheets", () => ({ getSheet: () => undefined }));
vi.mock("../src/cue-player", () => ({ goToCue: async () => false, playingCueOf: () => undefined }));
vi.mock("../src/mixer", () => ({ autofade: async () => undefined }));

import { activeQueue, currentSound, deckPlaylist } from "../src/channels";
import { reheld } from "../src/combat-pick";
import { followLevel, forgetScore, onDeckTrackEnd, pause, play, playTrack, replaceQueues, resumeHeld, seek } from "../src/decks";

let nextId = 0;
/**
 * Foundry's rule (PlaylistSound#sync): a sound that stops while its stored `pausedTime` is set is cut, else it fades
 * with the playlist's fade. Recorded on the sound, every stop, to check.
 */
const stopped = (s: any) => { s.stops = [...(s.stops ?? []), s.pausedTime ? "cut" : "fade"]; s.stoppedWith = s.stops.at(-1); };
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
      id: d._id ?? `s${nextId++}`, sort: 0, playing: false, pausedTime: null, flags: {}, ...d, parent: p,
      getFlag: (_scope: string, key: string) => s.flags[key],
      async update(change: any) {
        await tick();
        const was = s.playing;
        Object.assign(s, change);
        if (was && !s.playing) stopped(s);
      },
      async delete() {
        await tick();
        if (s.playing) { s.playing = false; stopped(s); }
        all.splice(all.indexOf(s), 1);
      },
    };
    return s;
  };
  const p: any = {
    flags: (queue === "tense" ? { tenseOf: channel } : { channel }) as Record<string, unknown>,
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
      // Foundry doesn't promise the order created documents come back in.
      return [...made].reverse();
    },
    async deleteEmbeddedDocuments(_type: string, ids: string[]) {
      await tick();
      for (const id of ids) all.splice(all.findIndex(s => s.id === id), 1);
    },
    async updateEmbeddedDocuments(_type: string, updates: { _id: string; sort: number }[]) {
      for (const u of updates) Object.assign(sounds.get(u._id)!, { sort: u.sort });
    },
    // Foundry's playSound on a sequential playlist: this sound plays (keeping its position), the others stop and lose theirs.
    async playSound(sound: FakeSound) {
      await tick();
      for (const s of all) {
        if (s.id === sound.id) s.playing = true;
        else { const was = s.playing; s.playing = false; s.pausedTime = null; if (was) stopped(s); }
      }
    },
    async stopSound(sound: FakeSound) { await (sound as any).update({ playing: false, pausedTime: null } as any); },
    // Foundry's playNext, after a track ends on its own: the next track in order plays, every position is dropped.
    async playNext(soundId: string) {
      await tick();
      const order = p.playbackOrder;
      const next = order[(order.indexOf(soundId) + 1) % order.length];
      for (const s of all) {
        const was = s.playing;
        s.playing = s.id === next;
        s.pausedTime = null;
        if (was && !s.playing) stopped(s);
      }
    },
  };
  tracks.forEach((t, i) => all.push(make({
    path: t.path, name: t.path, sort: (i + 1) * 100_000, playing: !!t.playing, pausedTime: t.pausedTime ?? null,
    sound: { currentTime: t.at ?? 0, duration: 300 },
  })));
  return p;
}

const on = (deck: string, queue: "calm" | "tense") => fake.playlists.find(p => (queue === "tense" ? p.flags.tenseOf : p.flags.channel) === deck);
const byPath = (deck: string, queue: "calm" | "tense", path: string) => on(deck, queue).sounds.find((s: FakeSound) => s.path === path) as FakeSound;
const playingOn = (deck: string) => fake.playlists.filter(p => (p.flags.channel ?? p.flags.tenseOf) === deck).flatMap(p => p.sounds.filter((s: FakeSound) => s.playing).map((s: FakeSound) => s.path));

beforeEach(() => {
  fake.tension = { level: "calm", back: null };
  fake.fader = 0;
  (globalThis as any).game = { audio: { locked: true }, users: { activeGM: { isSelf: true } } };
  (globalThis as any).CONST = { PLAYLIST_MODES: { SEQUENTIAL: 0, SHUFFLE: 1 } };
  (globalThis as any).foundry = { utils: { randomID: () => `r${nextId++}` } };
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

describe("a switch always fades the track it leaves", () => {
  const switchTo = async (level: "calm" | "tense") => {
    fake.tension = { level, back: null };
    await followLevel();
  };

  it("on the second, third and fourth switch too, and each queue keeps its place", async () => {
    const road = byPath("A", "calm", "calm/road.ogg");
    const drums = byPath("A", "tense", "tense/drums.ogg");
    drums.sound!.currentTime = 7;
    await switchTo("tense");
    await switchTo("calm");
    // Road resumed at 42 and still has that position while it plays: the third switch must not cut it.
    expect(road.pausedTime).toBe(42);
    await switchTo("tense");
    await switchTo("calm");
    expect((road as any).stops).toEqual(["fade", "fade"]);
    expect((drums as any).stops).toEqual(["fade", "fade"]);
    expect(playingOn("A")).toEqual(["calm/road.ogg"]);
    expect(road.pausedTime).toBe(42);
    expect(drums.pausedTime).toBe(7);
  });

  it("after a seek", async () => {
    const road = byPath("A", "calm", "calm/road.ogg");
    expect(await seek("A", 90)).toBe(true);
    expect(road.pausedTime).toBe(90);
    road.sound!.currentTime = 90;
    await switchTo("tense");
    expect((road as any).stops).toEqual(["fade"]);
    expect(road.pausedTime).toBe(90);
  });

  it("a track that ends during a switch doesn't start its queue again under the other", async () => {
    const calm = on("A", "calm");
    const tense = on("A", "tense");
    const road = byPath("A", "calm", "calm/road.ogg");
    const playSound = tense.playSound;
    tense.playSound = async (sound: FakeSound) => {
      await playSound(sound);
      // Road ends on its own as the switch lands. As in main.ts: Music Deck first, else Foundry's next track.
      if (!(await onDeckTrackEnd(calm, road))) await calm.playNext(road.id);
    };
    await switchTo("tense");
    expect(playingOn("A")).toEqual(["tense/drums.ogg"]);
  });

  it("a next track that starts late on the queue it left fades out once the switch is done", async () => {
    const calm = on("A", "calm");
    const tense = on("A", "tense");
    const road = byPath("A", "calm", "calm/road.ogg");
    const playSound = tense.playSound;
    tense.playSound = async (sound: FakeSound) => {
      await playSound(sound);
      // Foundry's advance, sent before the switch began, lands after it read what Calm was playing.
      await calm.playNext(road.id);
    };
    await switchTo("tense");
    expect(playingOn("A")).toEqual(["tense/drums.ogg"]);
    expect((byPath("A", "calm", "calm/inn.ogg") as any).stops).toEqual(["fade"]);
  });

  it("playing a track from the other queue by hand fades the one playing", async () => {
    const road = byPath("A", "calm", "calm/road.ogg");
    road.pausedTime = 42;
    await playTrack("A", byPath("A", "tense", "tense/storm.ogg").id);
    expect(playingOn("A")).toEqual(["tense/storm.ogg"]);
    expect((road as any).stops).toEqual(["fade"]);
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

  it("keeps the Score's order, whatever order Foundry returns the new sounds in", async () => {
    const tense = ["1", "2", "3", "4"].map(n => ({ path: `score/t${n}.ogg`, name: n }));
    await replaceQueues("B", { calm: lists.calm, tense });
    const inOrder = (q: "calm" | "tense") => [...on("B", q).sounds].sort((a: FakeSound, b: FakeSound) => a.sort - b.sort).map((s: FakeSound) => s.path);
    expect(inOrder("tense")).toEqual(tense.map(t => t.path));
    expect(inOrder("calm")).toEqual(["score/camp.ogg", "score/river.ogg"]);
    expect(currentSound("B").path).toBe("score/camp.ogg");
  });

  it("onto a playing deck: fades to the first track of the active queue, and the old track goes", async () => {
    fake.tension = { level: "tense", back: null };
    await replaceQueues("A", lists);
    expect(playingOn("A")).toEqual(["score/hunt.ogg"]);
    expect(on("A", "calm").sounds.map((s: FakeSound) => s.path)).toEqual(["score/camp.ogg", "score/river.ogg"]);
  });

  it("onto a playing deck with nothing to go to: the old track fades out, even one resumed from a pause", async () => {
    const road = byPath("A", "calm", "calm/road.ogg");
    road.pausedTime = 42;
    await replaceQueues("A", { calm: [], tense: [] });
    expect(playingOn("A")).toEqual([]);
    expect((road as any).stops).toEqual(["fade"]);
  });

  describe("during a battle that holds the deck", () => {
    let held: { deck: "A"; sound: string; queue: "calm" | "tense" };
    beforeEach(async () => {
      // A battle began at Tense: A was playing its Tense queue and was paused under the Battle deck.
      fake.tension = { level: "tense", back: null };
      await followLevel();
      held = { deck: "A", sound: byPath("A", "tense", "tense/drums.ogg").id, queue: "tense" };
      await pause("A");
      fake.tension = { level: "battle", back: "tense" };
    });

    it("back at Tense, the deck comes back on the Score's first Tense track", async () => {
      const [h] = reheld([held], "A", await replaceQueues("A", lists));
      expect(h).toMatchObject({ deck: "A", queue: "tense" });
      fake.tension = { level: "tense", back: null };
      await resumeHeld("A", h.queue!, h.sound);
      expect(playingOn("A")).toEqual(["score/hunt.ogg"]);
    });

    it("ending at Calm, on the Score's first Calm track", async () => {
      const [h] = reheld([held], "A", await replaceQueues("A", lists));
      fake.tension = { level: "calm", back: null };
      await followLevel();
      await resumeHeld("A", h.queue!, h.sound);
      expect(playingOn("A")).toEqual(["score/camp.ogg"]);
    });
  });

  it("a hand edit forgets the loaded Score", async () => {
    on("A", "calm").flags.score = "s1";
    await forgetScore("A");
    expect(on("A", "calm").flags.score).toBeUndefined();
  });
});
