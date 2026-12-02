import { describe, expect, it } from "vitest";
import {
  MAX_SCORE_TRACKS, createScore, deleteScore, normalizeScore, normalizeScores, renameScore, scoreCounts, scoreName, targetDeck,
  updateScore, withoutMissing, type Score,
} from "../src/scores";

const forest: Score = {
  id: "s1", name: "Forest score",
  calm: [{ path: "music/forest.ogg", name: "Forest" }, { path: "music/brook.ogg", name: "Brook" }],
  tense: [{ path: "music/wolves.ogg", name: "Wolves · Stalk", cue: "c1" }],
};
const tavern: Score = { id: "s2", name: "Tavern score", calm: [{ path: "music/tavern.ogg", name: "Tavern" }], tense: [] };

describe("Score helpers", () => {
  it("creates a Score at the end, with the deck's two lists", () => {
    const out = createScore([forest], "s2", "  Tavern score ", { calm: tavern.calm, tense: [] });
    expect(out.map(s => s.id)).toEqual(["s1", "s2"]);
    expect(out[1]).toEqual(tavern);
  });

  it("renames one Score and leaves the others", () => {
    const out = renameScore([forest, tavern], "s2", "Inn");
    expect(out[1].name).toBe("Inn");
    expect(out[0]).toBe(forest);
  });

  it("names an empty name Score, and cuts a long one", () => {
    expect(scoreName("   ")).toBe("Score");
    expect(scoreName(42)).toBe("Score");
    expect(scoreName("x".repeat(200))).toHaveLength(80);
  });

  it("updates a Score's lists from a deck, keeping its id and name", () => {
    const out = updateScore([forest, tavern], "s1", { calm: [{ path: "music/new.ogg", name: "New" }], tense: [] });
    expect(out[0]).toEqual({ id: "s1", name: "Forest score", calm: [{ path: "music/new.ogg", name: "New" }], tense: [] });
    expect(out[1]).toBe(tavern);
  });

  it("deletes a Score", () => {
    expect(deleteScore([forest, tavern], "s1")).toEqual([tavern]);
    expect(deleteScore([forest], "gone")).toEqual([forest]);
  });

  it("counts a Score's tracks for its row", () => {
    expect(scoreCounts(forest)).toBe("2 calm · 1 tense");
  });
});

describe("normalising the stored Scores", () => {
  it("drops what can't be read, and keeps each id once", () => {
    const raw = [forest, null, "x", { name: "no id" }, { ...tavern }, { ...tavern, name: "copy" }];
    expect(normalizeScores(raw)).toEqual([forest, tavern]);
    expect(normalizeScores("nope")).toEqual([]);
    expect(normalizeScores(undefined)).toEqual([]);
  });

  it("drops tracks without a file, names the rest, and keeps a cue only when it's one", () => {
    const raw = { id: "s9", name: "", calm: [{ path: "music/a.ogg" }, { name: "no path" }, { path: "  " }, { path: "music/b.ogg", name: "B", cue: 5 }], tense: "x" };
    expect(normalizeScore(raw)).toEqual({ id: "s9", name: "Score", calm: [{ path: "music/a.ogg", name: "a.ogg" }, { path: "music/b.ogg", name: "B" }], tense: [] });
  });

  it("keeps at most MAX_SCORE_TRACKS tracks a list", () => {
    const many = Array.from({ length: MAX_SCORE_TRACKS + 10 }, (_, i) => ({ path: `music/${i}.ogg`, name: `${i}` }));
    expect(normalizeScore({ id: "s", name: "Big", calm: many, tense: [] })!.calm).toHaveLength(MAX_SCORE_TRACKS);
  });
});

describe("loading a Score", () => {
  it("goes to A, B, or the deck you're not hearing", () => {
    expect(targetDeck("A", 0.9)).toBe("A");
    expect(targetDeck("B", 0.1)).toBe("B");
    expect(targetDeck("other", 0.2)).toBe("B");
    expect(targetDeck("other", 0.8)).toBe("A");
    expect(targetDeck("other", 0.5)).toBe("A");
  });

  it("skips missing files and counts them, for one warning", () => {
    const { lists, skipped } = withoutMissing(forest, new Set(["music/brook.ogg", "music/wolves.ogg"]));
    expect(lists).toEqual({ calm: [{ path: "music/forest.ogg", name: "Forest" }], tense: [] });
    expect(skipped).toBe(2);
    expect(withoutMissing(forest, new Set()).skipped).toBe(0);
  });
});
