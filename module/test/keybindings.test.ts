import { beforeEach, describe, expect, it, vi } from "vitest";

/** The keyboard fallback: what each binding is registered as, and what it does when pressed. */
const calls = vi.hoisted(() => ({ time: [] as string[], tension: [] as string[] }));

vi.mock("../src/day-night", () => ({ setTime: (choice: string) => { calls.time.push(choice); } }));
vi.mock("../src/tension", () => ({ setTension: (choice: string) => { calls.tension.push(choice); } }));
vi.mock("../src/decks", () => ({ musicDeck: () => "A", next: () => {} }));
vi.mock("../src/mixer", () => ({
  autofade: () => {}, nudgeBattleVol: () => {}, nudgeFader: () => {}, nudgeMusicVol: () => {}, toggleMute: () => {}, togglePanic: () => {},
}));
vi.mock("../src/live-gain", () => ({ MODULE_ID: "music-deck" }));

import { registerKeybindings } from "../src/keybindings";

type Binding = { name: string; editable: unknown[]; restricted: boolean; repeat: boolean; onDown: () => boolean };

describe("the keybindings", () => {
  const registered = new Map<string, Binding>();
  const table = { activeGM: true };

  beforeEach(() => {
    registered.clear();
    calls.time = [];
    calls.tension = [];
    table.activeGM = true;
    (globalThis as any).game = {
      users: { get activeGM() { return { isSelf: table.activeGM }; } },
      keybindings: { register: (_scope: string, action: string, binding: Binding) => registered.set(action, binding) },
    };
    registerKeybindings();
  });

  it("has Day, Night and flip for the time of day, beside the Tension ones", () => {
    expect([...registered.keys()]).toEqual(expect.arrayContaining(["tensionCalm", "tensionTense", "tensionBattle", "timeDay", "timeNight", "timeFlip"]));
    expect(registered.get("timeDay")!.name).toBe("Time of day: Day");
    expect(registered.get("timeNight")!.name).toBe("Time of day: Night");
    expect(registered.get("timeFlip")!.name).toBe("Time of day: flip between Day and Night");
  });

  it("gives none of them a default key, and keeps them to GMs", () => {
    for (const binding of registered.values()) {
      expect(binding.editable).toEqual([]);
      expect(binding.restricted).toBe(true);
    }
  });

  it("each sets the time it names", () => {
    expect(registered.get("timeDay")!.onDown()).toBe(true);
    registered.get("timeNight")!.onDown();
    registered.get("timeFlip")!.onDown();
    expect(calls.time).toEqual(["day", "night", "flip"]);
    expect(calls.tension).toEqual([]);
  });

  it("does nothing on a client that isn't the active GM's", () => {
    table.activeGM = false;
    for (const action of ["timeDay", "timeNight", "timeFlip"]) expect(registered.get(action)!.onDown()).toBe(false);
    expect(calls.time).toEqual([]);
  });
});
