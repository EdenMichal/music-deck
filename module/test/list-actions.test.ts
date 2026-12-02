import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Carrying out a drop (ui/list-actions.ts applyPlan): a move is an insert and then a remove, recorded as one step.
 * It never leaves a track on both lists, and its undo and redo take tracks off before they put any back.
 */
const fake = vi.hoisted(() => ({
  log: [] as string[],
  playing: [] as boolean[],
  removeFails: null as null | "throw" | "gone",
  refuse: null as null | string,
  reorderOk: true,
}));

/** An undo and redo that log what they do, and refuse (in `ready`) while fake.refuse names them. */
const edit = (name: string) => ({
  ready: (which: string) => {
    if (fake.refuse === `${which} ${name}`) throw new StepRefused(`a track on ${name} is playing. Stop it first.`);
  },
  undo: async () => { fake.log.push(`undo ${name}`); },
  redo: async () => { fake.log.push(`redo ${name}`); },
});

vi.mock("../src/builder-lists", () => ({
  labelOf: (id: string) => `list ${id}`,
  listExists: () => true,
  listRows: () => [],
  // Each call answers the next value in fake.playing: before the insert, then just before the remove.
  rowPlaying: () => fake.playing.shift() ?? false,
  insertTracks: async (id: string) => { fake.log.push(`insert ${id}`); return { ids: ["n1"], edit: edit(id) }; },
  removeRow: async (id: string) => {
    if (fake.removeFails === "throw") throw new Error("the write failed");
    if (fake.removeFails === "gone") return null;
    fake.log.push(`remove ${id}`);
    return edit(id);
  },
  reorderRow: async () => fake.reorderOk,
}));
vi.mock("../src/score-deck", () => ({ loadScore: async () => null, scoresOf: () => [] }));
vi.mock("../src/ui/shared", async () => {
  const { History } = await import("../src/history");
  return { activeGMOnly: () => true, history: new History() };
});

const warn = vi.fn();
(globalThis as any).ui = { notifications: { warn, info: vi.fn() } };
vi.spyOn(console, "error").mockImplementation(() => {});

import { PLAYING_REFUSAL, dropPlan, type DragPayload } from "../src/builder-plan";
import { StepRefused } from "../src/history";
import { MOVE_FAILED, ROW_GONE, applyPlan } from "../src/ui/list-actions";
import { history } from "../src/ui/shared";

const row: DragPayload = { kind: "row", list: "A:calm", soundId: "a1", index: 0, playing: false, track: { path: "a.ogg", name: "Tavern" } };
const movePlan = () => dropPlan(row, "B:calm", 0, false, 0);

beforeEach(async () => {
  fake.refuse = null;
  while (history.canUndo) await history.undo();
  fake.log = [];
  fake.playing = [];
  fake.removeFails = null;
  fake.reorderOk = true;
  warn.mockClear();
});

describe("applyPlan", () => {
  it("moves by inserting then removing, and undo and redo each take a track off before putting one back", async () => {
    const step = await applyPlan(movePlan(), row);
    expect(fake.log).toEqual(["insert B:calm", "remove A:calm"]);
    expect(step?.done).toBe("Moved “Tavern” to list B:calm");
    fake.log = [];
    await history.undo();
    expect(fake.log).toEqual(["undo B:calm", "undo A:calm"]);
    fake.log = [];
    await history.redo();
    expect(fake.log).toEqual(["redo A:calm", "redo B:calm"]);
  });

  it("checks both halves before either is undone, so a refusal leaves the move whole", async () => {
    await applyPlan(movePlan(), row);
    fake.log = [];
    fake.refuse = "undo A:calm";
    await expect(history.undo()).rejects.toThrow(StepRefused);
    expect(fake.log).toEqual([]);
    expect(history.nextUndo?.done).toBe("Moved “Tavern” to list B:calm");
  });

  it("won't move a track that is playing now, checked before anything is written", async () => {
    fake.playing = [true];
    expect(await applyPlan(movePlan(), row)).toBeNull();
    expect(fake.log).toEqual([]);
    expect(warn).toHaveBeenCalledWith(PLAYING_REFUSAL);
  });

  it("takes the insert back when the track starts playing before the remove", async () => {
    fake.playing = [false, true];
    expect(await applyPlan(movePlan(), row)).toBeNull();
    expect(fake.log).toEqual(["insert B:calm", "undo B:calm"]);
    expect(warn).toHaveBeenCalledWith(PLAYING_REFUSAL);
    expect(history.canUndo).toBe(false);
  });

  it("takes the insert back when the remove fails, or its row is gone, and says the move didn't happen", async () => {
    for (const fails of ["throw", "gone"] as const) {
      fake.log = [];
      fake.removeFails = fails;
      await expect(applyPlan(movePlan(), row)).resolves.toBeNull();
      expect(fake.log).toEqual(["insert B:calm", "undo B:calm"]);
      expect(warn).toHaveBeenLastCalledWith(MOVE_FAILED("“Tavern”", "list A:calm"));
      expect(history.canUndo).toBe(false);
    }
  });

  it("says so when a dragged row is gone by the drop, for a reorder", async () => {
    fake.reorderOk = false;
    expect(await applyPlan({ kind: "reorder", list: "A:calm", from: 0, to: 1 }, row)).toBeNull();
    expect(warn).toHaveBeenCalledWith(ROW_GONE);
  });
});
