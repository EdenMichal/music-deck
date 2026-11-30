import { describe, expect, it } from "vitest";
import { SocketMessageSchema } from "@music-deck/shared/protocol";
import { hearingSummary, holdSilencedSound } from "../src/players";

const hears = { locked: false };
const locked = { locked: true };

describe("hearingSummary, Online play", () => {
  it("says when no players are online", () => {
    expect(hearingSummary([], "online")).toEqual({ text: "No players online", cantHear: [] });
  });

  it("says everyone can hear", () => {
    expect(hearingSummary([{ name: "Ana", hearing: hears }, { name: "Ben", hearing: hears }], "online"))
      .toEqual({ text: "2 players, all hearing", cantHear: [] });
  });

  it("names players whose browser hasn't had its first click", () => {
    expect(hearingSummary([{ name: "Ana", hearing: hears }, { name: "Ben", hearing: locked }], "online"))
      .toEqual({ text: "2 players", cantHear: ["Ben"] });
  });

  it("counts a player who hasn't reported yet as not hearing", () => {
    expect(hearingSummary([{ name: "Ana" }], "online").cantHear).toEqual(["Ana"]);
  });

  it("uses the singular for one player", () => {
    expect(hearingSummary([{ name: "Ana", hearing: hears }], "online").text).toBe("1 player, all hearing");
  });
});

describe("hearingSummary, Table play", () => {
  it("doesn't flag players who haven't clicked: they aren't meant to hear Foundry", () => {
    expect(hearingSummary([{ name: "Ana", hearing: locked }, { name: "Ben" }], "table"))
      .toEqual({ text: "2 players at the table", cantHear: [] });
  });

  it("says when no players are online", () => {
    expect(hearingSummary([], "table").text).toBe("No players online");
  });
});

describe("socket messages", () => {
  it("accepts hearing reports and queries", () => {
    expect(SocketMessageSchema.safeParse({ type: "hearing", userId: "u1", hearing: hears }).success).toBe(true);
    expect(SocketMessageSchema.safeParse({ type: "hearingQuery" }).success).toBe(true);
  });

  it("rejects a malformed report", () => {
    expect(SocketMessageSchema.safeParse({ type: "hearing", userId: "u1", hearing: { locked: "no" } }).success).toBe(false);
  });
});

describe("holdSilencedSound, our PlaylistSound#sync guard", () => {
  const sound = (playing: boolean) => ({ playing, stops: 0, stop() { this.stops++; this.playing = false; } });

  it("stops sync on a muted client before any file loads", () => {
    expect(holdSilencedSound({ sound: null }, true)).toBe(true);
  });

  it("stops a sound already playing on a muted client", () => {
    const s = sound(true);
    expect(holdSilencedSound({ sound: s }, true)).toBe(true);
    expect(s.stops).toBe(1);
  });

  it("lets sync go on where the client isn't muted", () => {
    const s = sound(true);
    expect(holdSilencedSound({ sound: s }, false)).toBe(false);
    expect(s.stops).toBe(0);
  });
});
