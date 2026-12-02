import { describe, expect, it } from "vitest";
import {
  MAX_SCORE_TRACKS, createScore, deleteScore, duplicateScore, freeName, insertInto, moveWithin, normalizeScore, normalizeScores, removeFrom,
  renameScore, roomIn, sameTracks, scoreCounts, scoreName, serialWriter, setScoreList, targetDeck, updateScore, withoutMissing, type Score,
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

  it("keeps a track's chain when it is one, and reads an older Score without chains", () => {
    const raw = { id: "s9", name: "Old", calm: [{ path: "a.ogg", name: "A", cue: "i", chain: { i: "l", bad: 3 } }, { path: "b.ogg", name: "B", chain: "x" }] };
    expect(normalizeScore(raw)!.calm).toEqual([{ path: "a.ogg", name: "A", cue: "i", chain: { i: "l" } }, { path: "b.ogg", name: "B" }]);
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

describe("making Scores in the Builder", () => {
  it("names a new Score freely", () => {
    expect(freeName([], "New score")).toBe("New score");
    expect(freeName([{ name: "New score" }, { name: "New score 2" }], "New score")).toBe("New score 3");
    expect(freeName([{ name: "Score" }], "  ")).toBe("Score 2");
  });

  it("duplicates a Score right after it, under a new id and name", () => {
    const out = duplicateScore([forest, tavern], "s1", "s3");
    expect(out.map(s => s.id)).toEqual(["s1", "s3", "s2"]);
    expect(out[1]).toEqual({ ...forest, id: "s3", name: "Forest score copy" });
    expect(out[1].calm).not.toBe(forest.calm);
    expect(duplicateScore([forest], "nope", "s3")).toEqual([forest]);
  });
});

describe("editing a Score's lists", () => {
  const a = { path: "a.ogg", name: "A" }, b = { path: "b.ogg", name: "B" }, c = { path: "c.ogg", name: "C" };

  it("inserts before a row, keeping a cue and its chain and dropping anything else a track carries", () => {
    const chain = { x: "y" };
    expect(insertInto([a, b], 1, [{ ...c, cue: "x", chain, volume: 0.3 } as any])).toEqual([a, { ...c, cue: "x", chain }, b]);
    expect(insertInto([a], 99, [b])).toEqual([a, b]);
    expect(insertInto([a], Number.NaN, [b])).toEqual([a, b]);
    expect(insertInto([a], -2, [b])).toEqual([b, a]);
  });

  it("keeps no more than a Score list holds", () => {
    const full = Array.from({ length: MAX_SCORE_TRACKS }, (_, i) => ({ path: `${i}.ogg`, name: `${i}` }));
    expect(insertInto(full, 0, [a])).toHaveLength(MAX_SCORE_TRACKS);
    expect(roomIn(full)).toBe(0);
    expect(roomIn([a])).toBe(MAX_SCORE_TRACKS - 1);
  });

  it("removes a row by its place, checked against its file", () => {
    expect(removeFrom([a, b, c], 1, "b.ogg")).toEqual([a, c]);
    expect(removeFrom([a, b, c], 1)).toEqual([a, c]);
    // The list changed under it: the row with that file goes.
    expect(removeFrom([c, a, b], 1, "b.ogg")).toEqual([c, a]);
    expect(removeFrom([a, c], 1, "b.ogg")).toBeNull();
    expect(removeFrom([a], 5)).toBeNull();
  });

  it("moves a row within a list", () => {
    expect(moveWithin([a, b, c], 0, 2)).toEqual([b, c, a]);
    expect(moveWithin([a, b, c], 2, 9)).toBeNull();
    expect(moveWithin([a, b, c], 1, 9)).toEqual([a, c, b]);
    expect(moveWithin([a, b], 1, 1)).toBeNull();
    expect(moveWithin([a, b], 4, 0)).toBeNull();
  });

  it("tells whether two lists hold the same tracks", () => {
    expect(sameTracks([a, b], [{ ...a }, { ...b }])).toBe(true);
    expect(sameTracks([a, b], [b, a])).toBe(false);
    expect(sameTracks([a], [a, b])).toBe(false);
    expect(sameTracks([{ ...a, cue: "x" }], [a])).toBe(false);
    expect(sameTracks([{ ...a, chain: { p: "q", r: "s" } }], [{ ...a, chain: { r: "s", p: "q" } }])).toBe(true);
  });

  it("replaces one list of one Score", () => {
    const out = setScoreList([forest, tavern], "s2", "tense", [a]);
    expect(out[1]).toEqual({ ...tavern, tense: [a] });
    expect(out[0]).toBe(forest);
  });
});

describe("serialWriter", () => {
  /** A stored value whose writes take a while to land, as a world setting's do. */
  function store(value: string[]) {
    let stored = value;
    const write = (v: string[]) => new Promise<void>(res => setTimeout(() => { stored = v; res(); }, 5));
    return { read: () => stored, write, get value() { return stored; } };
  }

  it("runs two quick edits in turn, so the second reads what the first wrote", async () => {
    const s = store(["a"]);
    const edit = serialWriter(s.read, s.write);
    const add = (x: string) => edit(list => ({ value: [...list, x], result: x }));
    const results = await Promise.all([add("b"), add("c")]);
    expect(results).toEqual(["b", "c"]);
    expect(s.value).toEqual(["a", "b", "c"]);
  });

  it("writes nothing when the change says so, and carries on after a failed write", async () => {
    const s = store(["a"]);
    let fail = true;
    const edit = serialWriter(s.read, async v => { if (fail) { fail = false; throw new Error("no"); } await s.write(v); });
    const first = edit(list => ({ value: [...list, "x"], result: 1 }));
    const skipped = edit(() => null);
    const third = edit(list => ({ value: [...list, "y"], result: 3 }));
    await expect(first).rejects.toThrow("no");
    expect(await skipped).toBeNull();
    expect(await third).toBe(3);
    expect(s.value).toEqual(["a", "y"]);
  });
});
