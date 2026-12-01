import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MIN_CUE_S, SEEK_END_GUARD_S, seekTarget, type Cue, type CueSheet } from "../src/cues";
import { positionStatus, seekFraction, seekState, stepSeek } from "../src/ui/view-model";
import { SEEK_FADE_MS, seekHere } from "../src/seek";
import { cueSoundClass } from "../src/cue-sound";

const cue = (c: Partial<Cue> & Pick<Cue, "id" | "start">): Cue => ({ name: c.id, end: null, mode: "loop", ...c });
const sheet: CueSheet = {
  path: "music/boss.ogg",
  duration: 240,
  cues: [
    cue({ id: "intro", start: 0, end: 12, mode: "once", after: "next" }),
    cue({ id: "p1", start: 30, end: 90 }),
    cue({ id: "p2", start: 80, end: 150 }),
    cue({ id: "win", start: 200, end: null, mode: "once" }),
  ],
};
const [intro, p1, p2, win] = sheet.cues;

describe("seekTarget", () => {
  it("goes anywhere in a track playing the whole file, short of its very end", () => {
    expect(seekTarget(sheet, null, 123.4, 240)).toEqual({ cue: null, at: 123.4 });
    expect(seekTarget(undefined, p1, 50, 240)).toEqual({ cue: null, at: 50 });
    expect(seekTarget(sheet, null, -3, 240)).toEqual({ cue: null, at: 0 });
    expect(seekTarget(sheet, null, 999, 240)).toEqual({ cue: null, at: 240 - SEEK_END_GUARD_S });
    expect(seekTarget(sheet, null, NaN, 240)).toEqual({ cue: null, at: 0 });
  });

  it("stays in the cue you hear when the seek lands in it, even where cues overlap", () => {
    expect(seekTarget(sheet, p1, 45, 240)).toEqual({ cue: p1, at: 45 });
    expect(seekTarget(sheet, p1, 85, 240)).toEqual({ cue: p1, at: 85 });
    expect(seekTarget(sheet, p2, 85, 240)).toEqual({ cue: p2, at: 85 });
  });

  it("switches to the cue the seek lands in", () => {
    expect(seekTarget(sheet, p1, 120, 240)).toEqual({ cue: p2, at: 120 });
    expect(seekTarget(sheet, p1, 5, 240)).toEqual({ cue: intro, at: 5 });
    expect(seekTarget(sheet, p1, 230, 240)).toEqual({ cue: win, at: 230 });
  });

  it("between cues, goes to the nearest one at its nearest edge", () => {
    expect(seekTarget(sheet, p1, 14, 240)).toEqual({ cue: intro, at: 12 - MIN_CUE_S / 2 });
    expect(seekTarget(sheet, p1, 26, 240)).toEqual({ cue: p1, at: 30 });
    expect(seekTarget(sheet, p2, 160, 240)).toEqual({ cue: p2, at: 150 - MIN_CUE_S / 2 });
    expect(seekTarget(sheet, p2, 190, 240)).toEqual({ cue: win, at: 200 });
  });

  it("keeps a cue's end (or the file's) as a boundary, not a place to start", () => {
    expect(seekTarget(sheet, p1, 90, 240)).toEqual({ cue: p2, at: 90 });
    expect(seekTarget(sheet, win, 240, 240)).toEqual({ cue: win, at: 240 - MIN_CUE_S / 2 });
  });
});

describe("the deck card's bar as a slider", () => {
  it("can seek only a track whose length is known", () => {
    expect(seekState(true, 83.4, 296)).toEqual({ on: true, at: 83.4, duration: 296, now: 83, max: 296, text: "1:23 of 4:56" });
    expect(seekState(true, undefined, 296)).toMatchObject({ on: true, at: 0, now: 0, text: "0:00 of 4:56" });
    expect(seekState(true, 400, 296)).toMatchObject({ at: 296, now: 296 });
    expect(seekState(true, 10, undefined)).toEqual({ on: false, at: 0, duration: 0, now: 0, max: 0, text: "Length not known yet" });
    expect(seekState(true, 10, Infinity)).toMatchObject({ on: false });
    expect(seekState(true, 10, 0)).toMatchObject({ on: false });
    expect(seekState(false, undefined, undefined)).toMatchObject({ on: false, text: "No track" });
  });

  it("maps a pointer to a point on the bar, clamped to it", () => {
    expect(seekFraction(150, 100, 200)).toBe(0.25);
    expect(seekFraction(50, 100, 200)).toBe(0);
    expect(seekFraction(400, 100, 200)).toBe(1);
    expect(seekFraction(150, 100, 0)).toBe(0);
  });

  it("steps 5 s with the arrow keys, inside the track", () => {
    expect(stepSeek(60, 1, 200)).toBe(65);
    expect(stepSeek(60, -1, 200)).toBe(55);
    expect(stepSeek(3, -1, 200)).toBe(0);
    expect(stepSeek(198, 1, 200)).toBe(200);
    expect(stepSeek(60, 2, 200, 10)).toBe(80);
  });

  it("reads out where it's moved to", () => {
    expect(positionStatus(true, 83, 296)).toBe("1:23 / 4:56");
    expect(positionStatus(false, 83, 296)).toBe("Paused · 1:23");
  });
});

const STATES = { FAILED: -1, NONE: 0, LOADING: 1, LOADED: 2, STARTING: 3, PLAYING: 4, PAUSED: 5, STOPPING: 6, STOPPED: 7 };

/**
 * Foundry's Sound, as seek.ts meets it (client/audio/sound.mjs):
 * - its events come from EventEmitterMixin, which walks a Map, so a listener added during a dispatch runs in that
 *   same dispatch (a guard here throws instead of hanging);
 * - play() only starts from LOADED/PAUSED/STOPPED, sets STARTING, sends "play" while still STARTING (#onStart), and
 *   becomes PLAYING only after its queued operation resolves;
 * - an explicit offset is added to `pausedTime`;
 * - every play builds a new source node; for a streamed sound that's a MediaElementAudioSourceNode, and Chromium
 *   refuses a second one for the same element (InvalidStateError), leaving the sound stuck in STARTING.
 */
class FoundryLikeSound {
  _state = STATES.PLAYING;
  failed = false;
  duration = 200;
  pausedTime: number | undefined;
  position = 20;
  startTime = 0;
  buffer: object | null = {};
  element: { currentTime: number } | null = null;
  mediaNodes = 0;
  context = { currentTime: 1000 };
  calls: string[] = [];
  #events = new Map<string, Map<(e: Event) => void, { once: boolean }>>();
  get playing() { return this._state === STATES.STARTING || this._state === STATES.PLAYING; }
  addEventListener(type: string, fn: (e: Event) => void, { once = false } = {}) {
    if (!this.#events.has(type)) this.#events.set(type, new Map());
    this.#events.get(type)!.set(fn, { once });
  }
  dispatchEvent(event: Event) {
    let runs = 0;
    const listeners = this.#events.get(event.type);
    for (const [fn, { once }] of listeners ?? []) {
      if (++runs > 50) throw new Error(`"${event.type}" listeners keep adding themselves`);
      if (once) listeners!.delete(fn);
      fn(event);
    }
    return true;
  }
  async fade(volume: number, { duration = 1000 } = {}) { this.calls.push(`fade ${volume} ${duration}`); }
  pause() {
    if (this._state !== STATES.PLAYING) throw new Error("You may only call Sound#pause for a Sound which is PLAYING");
    this.calls.push("pause");
    this.pausedTime = this.position;
    this._state = STATES.PAUSED;
  }
  async play({ offset = 0, ...rest }: any = {}) {
    if (![STATES.LOADED, STATES.PAUSED, STATES.STOPPED].includes(this._state)) return this;
    this._state = STATES.STARTING;
    await Promise.resolve();
    if (this.element && ++this.mediaNodes > 1) {
      throw new DOMException("HTMLMediaElement already connected to a different MediaElementSourceNode", "InvalidStateError");
    }
    this.position = offset + (this.pausedTime ?? 0);
    this.startTime = this.context.currentTime - this.position;
    this.pausedTime = undefined;
    this.calls.push(`play ${this.position} ${JSON.stringify(rest)}`);
    this.dispatchEvent(new Event("play"));
    await Promise.resolve();
    this._state = STATES.PLAYING;
    return this;
  }
}

/** A streamed one: an element, no buffer, its node already made by the play that started it. */
function streamed(): FoundryLikeSound {
  const sound = new FoundryLikeSound();
  sound.buffer = null;
  sound.element = { currentTime: 20 };
  sound.mediaNodes = 1;
  return sound;
}

describe("seekHere (each client's side of a seek)", () => {
  const g = globalThis as any;
  let saved: any;
  beforeEach(() => {
    saved = { foundry: g.foundry, Hooks: g.Hooks, CONST: g.CONST, CONFIG: g.CONFIG };
    g.foundry = { audio: { Sound: { STATES } } };
    g.Hooks = { callAll: vi.fn() };
    g.CONST = { PLAYLIST_MODES: { DISABLED: -1, SEQUENTIAL: 0, SHUFFLE: 1, SIMULTANEOUS: 2 } };
    g.CONFIG = { Playlist: { autoPreloadSeconds: 20 } };
  });
  afterEach(() => { Object.assign(g, saved); vi.useRealTimers(); });

  const docWith = (sound: any): any => ({ id: "s1", playing: true, repeat: false, volume: 0.8, fadeDuration: 3000, sound });

  it("dips, pauses and plays again from the offset, then comes straight back up (no track-fade fade-in)", async () => {
    const sound = new FoundryLikeSound();
    await seekHere(docWith(sound), 120, null);
    expect(sound.position).toBe(120);
    expect(sound._state).toBe(STATES.PLAYING);
    expect(sound.calls).toEqual([
      `fade 0 ${SEEK_FADE_MS}`,
      "pause",
      `play 120 {"loop":false,"volume":0.8,"fade":${SEEK_FADE_MS}}`,
      `fade 0.8 ${SEEK_FADE_MS}`,
    ]);
  });

  it("leaves the fade-out alone when it lands in the track's last fade", async () => {
    const sound = new FoundryLikeSound();
    await seekHere(docWith(sound), 198.5, null);
    expect(sound.position).toBe(198.5);
    expect(sound.calls.at(-1)).toMatch(/^play/);
  });

  it("a newer seek replaces one still dipping", async () => {
    const sound = new FoundryLikeSound();
    const doc = docWith(sound);
    const first = seekHere(doc, 50, null);
    const second = seekHere(doc, 150, null);
    await Promise.all([first, second]);
    expect(sound.position).toBe(150);
    expect(sound.calls.filter(c => c === "pause")).toHaveLength(1);
  });

  it("a sound still loading when the request comes: moved once it's PLAYING, never retried inside its own 'play'", async () => {
    const sound = new FoundryLikeSound();
    sound._state = STATES.LOADING;
    const doc = docWith(sound);
    await seekHere(doc, 90, null);
    expect(sound.calls).toEqual([]);
    // Its load finishes and the autoplay starts it from where it was asked to before: "play" goes out in STARTING.
    sound._state = STATES.LOADED;
    await sound.play({ offset: 0 });
    await new Promise(r => setTimeout(r, SEEK_FADE_MS + 60));
    expect(sound.position).toBe(90);
    expect(sound._state).toBe(STATES.PLAYING);
  });

  it("a sound still starting when the request comes: moved once it's PLAYING", async () => {
    const sound = new FoundryLikeSound();
    sound._state = STATES.LOADED;
    const doc = docWith(sound);
    const starting = sound.play({ offset: 0 });
    expect(sound._state).toBe(STATES.STARTING);
    await seekHere(doc, 90, null);
    await starting;
    await new Promise(r => setTimeout(r, SEEK_FADE_MS + 60));
    expect(sound.position).toBe(90);
  });

  it("gives up on a sound that never gets past STARTING", async () => {
    vi.useFakeTimers();
    const sound = new FoundryLikeSound();
    sound._state = STATES.STARTING;
    const p = seekHere(docWith(sound), 90, null);
    await vi.advanceTimersByTimeAsync(5000);
    await p;
    expect(vi.getTimerCount()).toBe(0);
    expect(sound.calls).toEqual([]);
  });

  it("moves a streamed sound in place: its element and start time, no pause and play (no second media node)", async () => {
    const sound = streamed();
    const doc = docWith(sound);
    doc._scheduleFadeOut = vi.fn();
    await seekHere(doc, 150, null);
    expect(sound.element!.currentTime).toBe(150);
    expect(sound.startTime).toBe(sound.context.currentTime - 150);
    expect(sound._state).toBe(STATES.PLAYING);
    expect(sound.mediaNodes).toBe(1);
    expect(sound.calls).toEqual([`fade 0 ${SEEK_FADE_MS}`, `fade 0.8 ${SEEK_FADE_MS}`]);
    expect(doc._scheduleFadeOut).toHaveBeenCalledTimes(1);
  });

  it("the mock does refuse a streamed sound's pause and play (the bug the in-place seek avoids)", async () => {
    const sound = streamed();
    sound.pause();
    await expect(sound.play({ offset: 150 })).rejects.toThrow(/MediaElementSourceNode/);
    expect(sound._state).toBe(STATES.STARTING);
  });

  for (const kind of ["buffered", "streamed"] as const) {
    it(`re-arms the next track's preload from where a ${kind} seek lands`, async () => {
      vi.useFakeTimers();
      const sound = kind === "streamed" ? streamed() : new FoundryLikeSound();
      if (kind === "streamed") Object.defineProperty(sound, "currentTime", { get: () => sound.element!.currentTime });
      else Object.defineProperty(sound, "currentTime", { get: () => sound.position });
      const next = { load: vi.fn(async () => {}) };
      const doc = docWith(sound);
      doc.parent = { mode: 0, _getNextSound: vi.fn(() => next) };
      // Foundry armed it when the track started at the top: 200 − 20 s from then.
      const stale = vi.fn();
      doc._preloadTimer = setTimeout(stale, 180_000);
      const p = seekHere(doc, 150, null);
      await vi.advanceTimersByTimeAsync(SEEK_FADE_MS + 5);
      await p;
      // 50 s left, so the preload is due 30 s from now.
      await vi.advanceTimersByTimeAsync(29_000);
      expect(next.load).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(next.load).toHaveBeenCalledTimes(1);
      expect(doc.parent._getNextSound).toHaveBeenCalledWith("s1");
      await vi.advanceTimersByTimeAsync(200_000);
      expect(stale).not.toHaveBeenCalled();
    });
  }

  it("leaves the preload alone on a playlist that doesn't preload", async () => {
    const sound = new FoundryLikeSound();
    const doc = docWith(sound);
    doc.parent = { mode: 2, _getNextSound: vi.fn() };
    await seekHere(doc, 150, null);
    expect(doc._preloadTimer).toBeUndefined();
    const app = docWith(new FoundryLikeSound());
    app.parent = { mode: 0, _nextToPreload: vi.fn() };
    await seekHere(app, 150, null);
    expect(app._preloadTimer).toBeUndefined();
  });

  it("does nothing for a sound that isn't playing (it starts from pausedTime) or a stopped track", async () => {
    const paused = new FoundryLikeSound();
    paused._state = STATES.PAUSED;
    await seekHere(docWith(paused), 90, null);
    expect(paused.calls).toEqual([]);
    const sound = new FoundryLikeSound();
    await seekHere({ ...docWith(sound), playing: false }, 90, null);
    expect(sound.calls).toEqual([]);
  });

  it("moves a track playing a cue through the cue engine: a short crossfade to the cue, from the offset", async () => {
    g.foundry.audio.Sound = class extends EventTarget { static STATES = STATES; };
    const CueSound = cueSoundClass();
    const sound = new CueSound("music/boss.ogg", {});
    sound._state = STATES.PLAYING;
    sound.sheet = sheet;
    sound.goTo = vi.fn(() => 1);
    sound.pause = vi.fn();
    await seekHere(docWith(sound), 120, "p2");
    expect(sound.goTo).toHaveBeenCalledWith(p2, "now", SEEK_FADE_MS / 1000, 120);
    expect(sound.pause).not.toHaveBeenCalled();
  });

  it("gives up if the track stops during the dip", async () => {
    const sound = new FoundryLikeSound();
    const doc = docWith(sound);
    const p = seekHere(doc, 90, null);
    doc.playing = false;
    await p;
    expect(sound.calls).toEqual([`fade 0 ${SEEK_FADE_MS}`]);
  });
});
