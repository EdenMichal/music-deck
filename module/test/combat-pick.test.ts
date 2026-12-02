import { describe, expect, it } from "vitest";
import { battleOrder, pickNext, recovery, reheld, restoreHeld, toResume } from "../src/combat-pick";

describe("pickNext", () => {
  it("picks at random, never the same one twice in a row", () => {
    expect(pickNext(["a", "b"], "a", () => 0)).toBe("b");
    expect(pickNext(["a", "b", "c"], "b", () => 0.99)).toBe("c");
  });
  it("repeats only when there's one track, and gives nothing for none", () => {
    expect(pickNext(["a"], "a")).toBe("a");
    expect(pickNext([], undefined)).toBeUndefined();
  });
});

describe("battleOrder", () => {
  it("puts every track on the Battle deck once, starting somewhere other than last time", () => {
    const order = battleOrder(["a", "b", "c", "d"], "a", 100, () => 0);
    expect(order[0]).not.toBe("a");
    expect([...order].sort()).toEqual(["a", "b", "c", "d"]);
  });
  it("caps the queue, and gives nothing for no tracks", () => {
    expect(battleOrder(["a", "b", "c"], undefined, 2)).toHaveLength(2);
    expect(battleOrder([], undefined)).toEqual([]);
    expect(battleOrder(["a"], "a")).toEqual(["a"]);
  });
});

describe("toResume", () => {
  const held = [{ deck: "A" as const, sound: "a1" }, { deck: "B" as const, sound: "b1" }];
  it("resumes every paused deck the fader still has on air", () => {
    expect(toResume(held, 0.5)).toEqual(held);
    expect(toResume([held[0]], 0)).toEqual([held[0]]);
  });
  it("leaves a deck paused once the fader has moved off it during the battle, so it isn't playing unheard", () => {
    expect(toResume([held[0]], 1)).toEqual([]);
    expect(toResume(held, 0)).toEqual([held[0]]);
  });
});

describe("recovery", () => {
  it("blends back from a combat's battle once its combat is over", () => {
    expect(recovery({ combat: true }, false, 1)).toBe("back");
    expect(recovery({ combat: true }, false, 0.4)).toBe("back");
  });
  it("finishes a blend in that a reload cut short", () => {
    expect(recovery({ combat: true }, true, 0.4)).toBe("in");
    expect(recovery({}, false, 0)).toBe("in");
  });
  it("fades out a blend left on with no battle, and otherwise leaves things be", () => {
    expect(recovery(null, false, 0.6)).toBe("out");
    expect(recovery(null, true, 0)).toBeNull();
    expect(recovery({ combat: true }, true, 1)).toBeNull();
    expect(recovery({}, false, 1)).toBeNull();
  });
});

describe("reheld", () => {
  type Entry = { deck: "A" | "B"; sound: string; queue?: "calm" | "tense" };
  const held: Entry[] = [{ deck: "A", sound: "a1", queue: "calm" }, { deck: "B", sound: "b1" }];
  it("a Score loaded on a held deck: the deck waits on the Score's track instead", () => {
    expect(reheld(held, "A", { queue: "tense", sound: "s1" })).toEqual([{ deck: "A", sound: "s1", queue: "tense" }, held[1]]);
  });
  it("lets go of the deck when the Score has no track for it, and leaves a deck it doesn't hold alone", () => {
    expect(reheld(held, "A", { queue: "calm" })).toEqual([held[1]]);
    expect(reheld([held[1]], "A", { queue: "calm", sound: "s1" })).toEqual([held[1]]);
  });
});

describe("restoreHeld", () => {
  type Entry = { deck: "A" | "B"; sound: string; queue?: "calm" | "tense" };
  const held: Entry[] = [{ deck: "A", sound: "a1", queue: "calm" }, { deck: "B", sound: "b1" }];

  it("puts a deck's entry back as it was before a load", () => {
    expect(restoreHeld(held, "A", { deck: "A", sound: "a0", queue: "tense" })).toEqual([held[1], { deck: "A", sound: "a0", queue: "tense" }]);
  });

  it("adds back an entry the load took away, or takes one off", () => {
    expect(restoreHeld([held[1]], "A", held[0])).toEqual([held[1], held[0]]);
    expect(restoreHeld(held, "B", undefined)).toEqual([held[0]]);
  });
});
