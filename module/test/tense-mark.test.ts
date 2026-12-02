import { describe, expect, it } from "vitest";
import { queueIdOf, tenseMarkUpgrade } from "../src/channels";
import { channelOf } from "../src/live-gain";

/** A stand-in playlist that only has Music Deck flags. */
const playlist = (flags: Record<string, unknown>) => ({ flags, getFlag: (_scope: string, key: string) => flags[key] });

describe("a Tense queue's marking", () => {
  it("is its deck's channel and the Tense queue on this version", () => {
    const tense = playlist({ tenseOf: "A" });
    expect(channelOf(tense)).toBe("A");
    expect(queueIdOf(tense)).toBe("tense");
  });

  it("leaves a deck's own playlist the Calm queue", () => {
    const calm = playlist({ channel: "B" });
    expect(channelOf(calm)).toBe("B");
    expect(queueIdOf(calm)).toBe("calm");
  });

  it("gives nothing to the released lookup, which reads only the channel and deck flags", () => {
    const tense = playlist({ tenseOf: "B" });
    expect(tense.getFlag("music-deck", "channel") ?? tense.getFlag("music-deck", "deck")).toBeUndefined();
  });
});

describe("tenseMarkUpgrade: moving a Tense queue off the earlier marking", () => {
  it("sets tenseOf to the deck and removes channel and queue", () => {
    expect(tenseMarkUpgrade({ channel: "A", queue: "tense" })).toEqual({ tenseOf: "A", unset: ["channel", "queue"] });
    expect(tenseMarkUpgrade({ channel: "B", queue: "tense", current: "s1" })).toEqual({ tenseOf: "B", unset: ["channel", "queue"] });
  });

  it("leaves every playlist without queue: tense alone", () => {
    expect(tenseMarkUpgrade(undefined)).toBeUndefined();
    expect(tenseMarkUpgrade({})).toBeUndefined();
    expect(tenseMarkUpgrade({ channel: "A" })).toBeUndefined();
    expect(tenseMarkUpgrade({ channel: "ambient" })).toBeUndefined();
    expect(tenseMarkUpgrade({ tenseOf: "A" })).toBeUndefined();
    expect(tenseMarkUpgrade({ combat: true })).toBeUndefined();
  });

  it("leaves a queue: tense playlist alone when its channel isn't deck A or B", () => {
    expect(tenseMarkUpgrade({ queue: "tense" })).toBeUndefined();
    expect(tenseMarkUpgrade({ channel: "battle", queue: "tense" })).toBeUndefined();
  });
});
