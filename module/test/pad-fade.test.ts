import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressPad } from "../src/layers";
import { fadeInMs, isPad, padFade, restartFadingPad } from "../src/pad-fade";

const STATES = { PLAYING: 5, STOPPING: 6, STOPPED: 7 };
let fade = 1;
let playlist: any;

beforeEach(() => {
  fade = 1;
  const flag = (flags: Record<string, unknown>) => (_scope: string, key: string) => flags[key];
  playlist = {
    getFlag: flag({ channel: "sfx" }), sounds: new Map(),
    playSound: vi.fn(async (s: any) => { s.playing = true; }),
    stopSound: vi.fn(async (s: any) => { s.playing = false; }),
  };
  playlist.sounds.set("thunder", { id: "thunder", playing: false, path: "sfx/thunder.ogg", parent: playlist, getFlag: flag({}) });
  vi.stubGlobal("game", { playlists: [playlist], settings: { get: () => fade } });
  vi.stubGlobal("foundry", { audio: { Sound: { STATES } } });
});
afterEach(() => vi.unstubAllGlobals());

describe("pressing an SFX pad", () => {
  it("starts it, then stops it while it still plays, then starts it again", async () => {
    await pressPad("thunder");
    expect(playlist.playSound).toHaveBeenCalledTimes(1);
    await pressPad("thunder");
    expect(playlist.stopSound).toHaveBeenCalledTimes(1);
    // The second press doesn't start it over.
    expect(playlist.playSound).toHaveBeenCalledTimes(1);
    await pressPad("thunder");
    expect(playlist.playSound).toHaveBeenCalledTimes(2);
  });

  it("starts it when it has played to its end", async () => {
    await pressPad("thunder");
    playlist.sounds.get("thunder").playing = false;
    await pressPad("thunder");
    expect(playlist.stopSound).not.toHaveBeenCalled();
    expect(playlist.playSound).toHaveBeenCalledTimes(2);
  });
});

describe("a pad's fade", () => {
  it("is the setting for a long sound, and at most the first quarter of a short one", () => {
    expect(fadeInMs(1000, 20)).toBe(1000);
    expect(fadeInMs(1000, 2)).toBe(500);
    expect(fadeInMs(1000, 0.4)).toBe(100);
    // Not loaded yet: Foundry asks again once it knows the length.
    expect(fadeInMs(1000, undefined)).toBe(1000);
    expect(fadeInMs(0, 20)).toBe(0);
  });

  it("fades in by the sound's length, and out by the whole setting", () => {
    expect(padFade({ playing: true, sound: { duration: 2 } })).toBe(500);
    expect(padFade({ playing: false, sound: { duration: 2 } })).toBe(1000);
    fade = 0;
    expect(padFade({ playing: true, sound: { duration: 2 } })).toBe(0);
    expect(padFade({ playing: false, sound: { duration: 2 } })).toBe(0);
  });

  it("goes by the cue's length for a pad that plays a cue, whose Sound says it never ends", () => {
    const cue = { start: 10, end: 12 };
    expect(padFade({ playing: true, sound: { duration: Infinity, fileDuration: 60, cue } })).toBe(500);
  });

  it("is only for the SFX pads", () => {
    expect(isPad({ parent: playlist })).toBe(true);
    expect(isPad({ parent: { getFlag: (_: string, key: string) => (key === "channel" ? "ambient" : undefined) } })).toBe(false);
  });
});

describe("a pad pressed again while it fades out", () => {
  const pad = (playing: boolean, state: number) => ({ playing, sound: { _state: state } as any, _createSound: () => ({ fresh: true }) });

  it("gets a fresh Sound, so it starts now", () => {
    const ps = pad(true, STATES.STOPPING);
    restartFadingPad(ps);
    expect(ps.sound).toEqual({ fresh: true });
  });

  it("keeps its Sound otherwise", () => {
    for (const ps of [pad(true, STATES.PLAYING), pad(true, STATES.STOPPED), pad(false, STATES.STOPPING)]) {
      restartFadingPad(ps);
      expect(ps.sound.fresh).toBeUndefined();
    }
  });
});
