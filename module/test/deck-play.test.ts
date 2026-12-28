import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Play button and Play now on decks A and B, with the real combat.ts, mixer.ts and crossfader.ts over stand-in
 * decks: whatever is on, a deck you press Play on must end up playing and heard.
 */
const fake = vi.hoisted(() => ({
  mix: {} as any, run: null as any, selfGM: true,
  current: {} as Record<string, string>, playing: {} as Record<string, string | null>,
  tension: { level: "calm", back: null } as any,
}));

vi.mock("../src/live-gain", () => ({
  MODULE_ID: "music-deck", RAMP: { dial: 0, mute: 0, panic: 0 },
  getMix: () => ({ ...fake.mix }), setMix: (change: any) => ({ ...Object.assign(fake.mix, change) }),
}));
const soundOf = (deck: string) => ({ id: fake.current[deck], playing: fake.playing[deck] === fake.current[deck] });
vi.mock("../src/channels", () => ({
  DECKS: ["A", "B"],
  currentSound: (deck: string) => soundOf(deck),
  activeQueue: () => "calm",
  queueOf: () => [{ id: "clash" }],
  deckPlaylist: (deck: string) => ({ sounds: [soundOf(deck)] }),
  playlistFor: (channel: string) => (channel !== "battle" ? undefined : {
    sounds: Object.assign([soundOf("battle")], { size: 1, has: () => true }),
    getFlag: (_scope: string, key: string) => (key === "battleRun" ? fake.run : undefined),
    async setFlag(_scope: string, key: string, value: unknown) { if (key === "battleRun") fake.run = value; },
    async update() { fake.run = null; },
  }),
}));
vi.mock("../src/decks", () => ({
  isPlaying: (deck: string) => !!fake.playing[deck],
  play: async (deck: string) => { fake.playing[deck] = fake.current[deck]; },
  pause: async (deck: string) => { fake.playing[deck] = null; },
  stop: async (deck: string) => { fake.playing[deck] = null; },
  playTrack: async (deck: string, id: string) => { fake.current[deck] = fake.playing[deck] = id; },
  resumeHeld: async (deck: string, _queue: string, id: string) => { fake.current[deck] = fake.playing[deck] = id; },
}));
vi.mock("../src/scenes", () => ({
  tensionOf: () => fake.tension, changeTension: async (next: any) => { fake.tension = next(fake.tension); },
}));
vi.mock("../src/library-sources", () => ({ nodeFor: () => undefined, tracksFor: () => [] }));
vi.mock("../src/cue-sheets", () => ({ cueFade: () => 0, defaultWhen: () => "now", getSheet: () => undefined }));
vi.mock("../src/cue-player", () => ({ goToCue: async () => false, playingCueOf: () => undefined }));

import { DEFAULT_MIX, channelGains, type DeckId } from "../src/crossfader";
import { inBattle } from "../src/combat";
import { playNow, pressPlay } from "../src/deck-play";

const gain = (deck: DeckId | "battle") => channelGains(fake.mix)[deck];
/** Playing, and at full level. */
const heard = (deck: DeckId) => !!fake.playing[deck] && gain(deck) > 0.99;

/** The Battle deck is in, over A and B, both paused. `held`: what the battle paused, to resume afterwards. */
function battle({ held = [] as any[], combat = false } = {}) {
  fake.mix.battle = 1;
  fake.run = { held, combat };
  fake.tension = { level: "battle", back: "tense" };
  fake.playing.battle = "clash";
}

beforeEach(() => {
  (globalThis as any).game = {
    users: { activeGM: { get isSelf() { return fake.selfGM; } } },
    // A 60 ms crossfade time, so the blends finish quickly.
    settings: { get: (_scope: string, key: string) => (key === "fadeSeconds" ? 0.06 : 30) },
  };
  fake.selfGM = true;
  fake.mix = { ...DEFAULT_MIX, musicVol: 1, fader: 0, battle: 0 };
  fake.run = null;
  fake.tension = { level: "calm", back: null };
  fake.current = { A: "tavern", B: "forest", battle: "clash" };
  fake.playing = { A: null, B: null, battle: null };
});

describe("outside a battle", () => {
  it("plays the deck on air, and pauses it again", async () => {
    await pressPlay("A");
    expect(heard("A")).toBe(true);
    await pressPlay("A");
    expect(fake.playing.A).toBeNull();
  });

  it("fades over to a deck that's off air", async () => {
    fake.playing.A = "tavern";
    await pressPlay("B");
    expect(heard("B")).toBe(true);
    expect(fake.playing.A).toBeNull();
  });
});

describe("Play on A or B during a battle", () => {
  it("ends a battle started by hand and plays the deck, even with the Battle deck paused", async () => {
    battle();
    fake.playing.battle = null;
    await pressPlay("A");
    expect(heard("A")).toBe(true);
    expect(inBattle()).toBe(false);
    expect(gain("battle")).toBe(0);
  });

  it("stops the battle music and goes back to the tension level before it", async () => {
    battle({ combat: true });
    await pressPlay("A");
    expect(heard("A")).toBe(true);
    expect(fake.playing.battle).toBeNull();
    expect(fake.tension).toEqual({ level: "tense", back: null });
  });

  it("goes to the deck you pressed when the crossfader is on the other, which stays paused", async () => {
    battle({ held: [{ deck: "A", sound: "tavern", queue: "calm" }] });
    await pressPlay("B");
    expect(heard("B")).toBe(true);
    expect(gain("A")).toBeCloseTo(0);
    expect(fake.playing.A).toBeNull();
  });

  it("plays the track the card shows, when another was cued during the battle", async () => {
    battle({ held: [{ deck: "A", sound: "tavern", queue: "calm" }] });
    fake.current.A = "road";
    await pressPlay("A");
    expect(fake.playing.A).toBe("road");
  });

  it("with both decks on air, brings back the other one the battle paused too", async () => {
    fake.mix.fader = 0.5;
    battle({ held: [{ deck: "A", sound: "tavern", queue: "calm" }, { deck: "B", sound: "forest", queue: "calm" }] });
    await pressPlay("A");
    expect(fake.playing).toMatchObject({ A: "tavern", B: "forest" });
    expect(fake.mix.fader).toBe(0.5);
  });

  it("while the battle is still blending out, brings in a deck the crossfader has off air", async () => {
    // The battle is over (no run) and its blend is under way.
    fake.mix.battle = 0.5;
    await pressPlay("B");
    expect(fake.playing.B).toBe("forest");
    expect(fake.mix.fader).toBe(1);
  });

  it("the Battle deck's own Play still pauses and plays it, and the battle stays on", async () => {
    battle();
    await pressPlay("battle");
    expect(fake.playing.battle).toBeNull();
    await pressPlay("battle");
    expect(fake.playing.battle).toBe("clash");
    expect(inBattle()).toBe(true);
  });
});

describe("Play now on A or B during a battle", () => {
  it("ends the battle and plays that track, not the one the battle paused", async () => {
    battle({ held: [{ deck: "A", sound: "tavern", queue: "calm" }] });
    await playNow("A", "road");
    expect(fake.playing.A).toBe("road");
    expect(heard("A")).toBe(true);
    expect(inBattle()).toBe(false);
  });

  it("on the deck that's off air, fades over to it", async () => {
    battle();
    await playNow("B", "river");
    expect(fake.playing.B).toBe("river");
    expect(heard("B")).toBe(true);
  });
});
