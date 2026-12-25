import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLOSE, DECK_PORT } from "../../shared/protocol";

/**
 * The deck link's reconnecting (deck-client.ts). The plugin keeps one Foundry window and closes the older one with
 * CLOSE.replaced, so a window that lost the deck has to wait until the GM comes back to it.
 */
vi.mock("../src/deck-handlers", () => ({ deckState: () => ({}), runCommand: async () => undefined }));
vi.mock("../src/library", () => ({ LIBRARY_HOOK: "lib", libraryScannedAt: () => 1, scanLibrary: async () => undefined }));
vi.mock("../src/library-sources", () => ({ deckTrackChoices: () => [] }));
vi.mock("../src/live-gain", () => ({ MIX_HOOK: "mix", MODULE_ID: "music-deck" }));
vi.mock("../src/cue-player", () => ({ CUE_PLAYING_HOOK: "cue" }));
vi.mock("../src/score-deck", () => ({ SCORES_HOOK: "scores" }));

const HOUR = 3_600_000;

class FakeSocket extends EventTarget {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 1;
  constructor(readonly url: string) { super(); FakeSocket.all.push(this); }
  send() {}
  close() { this.readyState = 3; }
  welcome() {
    this.dispatchEvent(new Event("open"));
    this.dispatchEvent(Object.assign(new Event("message"), { data: JSON.stringify({ type: "welcome" }) }));
  }
  drop(code: number) {
    this.readyState = 3;
    this.dispatchEvent(Object.assign(new Event("close"), { code }));
  }
}

const sockets = FakeSocket.all;
let win: EventTarget;
let enabled: boolean;
let client: typeof import("../src/deck-client");

/** The GM comes back to this Foundry window. */
const focus = () => win.dispatchEvent(new Event("focus"));

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  sockets.length = 0;
  enabled = true;
  win = Object.assign(new EventTarget(), {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: any) => clearTimeout(id),
  });
  vi.stubGlobal("window", win);
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("Hooks", { on: () => 1, off: () => {}, callAll: () => {} });
  vi.stubGlobal("ui", { notifications: { info: () => {}, warn: () => {}, error: () => {} } });
  vi.stubGlobal("game", {
    users: { activeGM: { isSelf: true } }, user: { name: "GM" }, world: { title: "Test" },
    settings: { get: (_m: string, key: string) => (key === "deckLink" ? enabled : "token") },
  });
  client = await import("../src/deck-client");
  client.updateDeckLink();
  sockets[0].welcome();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the deck link", () => {
  it("links the active GM's window", () => {
    expect(sockets.map(s => s.url)).toEqual([`ws://127.0.0.1:${DECK_PORT}`]);
    expect(client.linkStatus()).toBe("connected");
  });

  it("reconnects by itself when the plugin goes away", () => {
    sockets[0].drop(1006);
    expect(client.linkStatus()).toBe("offline");
    vi.advanceTimersByTime(2000);
    expect(sockets).toHaveLength(2);
  });

  it("leaves the deck to the window that took it", () => {
    sockets[0].drop(CLOSE.replaced);
    expect(client.linkStatus()).toBe("elsewhere");
    vi.advanceTimersByTime(HOUR);
    client.updateDeckLink(); // e.g. a player joins
    expect(sockets).toHaveLength(1);
  });

  it("takes the deck back once when the GM returns to the window", () => {
    sockets[0].drop(CLOSE.replaced);
    focus();
    focus();
    expect(sockets).toHaveLength(2);
    sockets[1].welcome();
    expect(client.linkStatus()).toBe("connected");
    focus();
    expect(sockets).toHaveLength(2);
  });

  it("takes the deck back from the status line's chip", () => {
    sockets[0].drop(CLOSE.replaced);
    client.useDeckHere();
    expect(sockets).toHaveLength(2);
    client.useDeckHere();
    expect(sockets).toHaveLength(2);
  });

  it("goes back to reconnecting by itself once it has the deck again", () => {
    sockets[0].drop(CLOSE.replaced);
    focus();
    sockets[1].drop(1006);
    vi.advanceTimersByTime(2000);
    expect(sockets).toHaveLength(3);
  });

  it("stays off after the setting is turned off, even when the GM returns", () => {
    sockets[0].drop(CLOSE.replaced);
    enabled = false;
    client.updateDeckLink();
    expect(client.linkStatus()).toBe("off");
    focus();
    vi.advanceTimersByTime(HOUR);
    expect(sockets).toHaveLength(1);
  });
});
