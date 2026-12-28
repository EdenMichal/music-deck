import { describe, expect, it } from "vitest";
import {
  BUILDER_DEFAULT_WIDTH, BUILDER_MIN_WIDTH, EMPTY_REFUSAL, builderButtonPlan, buttonShows, dockShows, LIST_IDS, LIST_META, listLevel, PLAYING_REFUSAL, SCORE_REFUSAL, capital, clampWidth, deckDropPlan,
  dragHint, dropEffectOf, dropPlan, dropVerb, insertionIndex, isListId, isScoreList, listLabel, openScoreOf, readBuilderState, reorderTo, soundOrder,
  stepIndex, type DragPayload, type ListId,
} from "../src/builder-plan";
import { move } from "../src/queue";

const tavern = { path: "music/tavern.ogg", name: "Tavern" };
const fromLibrary = (...tracks: { path: string; name: string; cue?: string }[]): DragPayload => ({ kind: "tracks", tracks });
const row = (list: ListId, index: number, playing = false, cue?: string): DragPayload => ({
  kind: "row", list, soundId: `s${index}`, index, playing, track: { ...tavern, ...(cue ? { cue, name: "Tavern · Loop" } : {}) },
});

describe("lists", () => {
  it("has the eight lists, each with a label and an empty line", () => {
    expect(LIST_IDS).toEqual(["A:calm", "A:tense", "B:calm", "B:tense", "score:calm", "score:tense", "battle", "combat"]);
    for (const id of LIST_IDS) {
      expect(LIST_META[id].id).toBe(id);
      expect(LIST_META[id].label).toBeTruthy();
      expect(LIST_META[id].empty).toBeTruthy();
    }
    expect(LIST_META["B:tense"]).toMatchObject({ deck: "B", queue: "tense", group: "B" });
    // A list's tint follows its queue. The Battle deck's list is stored as a Calm queue and must not be tinted Calm.
    expect(LIST_IDS.map(id => [id, listLevel(id)])).toEqual([
      ["A:calm", "calm"], ["A:tense", "tense"], ["B:calm", "calm"], ["B:tense", "tense"],
      ["score:calm", "calm"], ["score:tense", "tense"], ["battle", null], ["combat", null],
    ]);
    expect(LIST_META.combat.deck).toBeUndefined();
    expect(LIST_META["score:tense"]).toMatchObject({ group: "score", queue: "tense" });
    expect(LIST_META["score:tense"].deck).toBeUndefined();
  });

  it("names the open Score's lists after it", () => {
    expect(isScoreList("score:calm")).toBe(true);
    expect(isScoreList("A:calm")).toBe(false);
    expect(listLabel("score:calm", "Forest")).toBe("Score “Forest”, Calm list");
    expect(listLabel("score:tense")).toBe("the score's Tense list");
    expect(listLabel("B:calm", "Forest")).toBe("Deck B, Calm queue");
    expect(capital(listLabel("combat"))).toBe("The Combat playlist");
  });

  it("knows its own ids", () => {
    expect(isListId("A:calm")).toBe(true);
    expect(isListId("A")).toBe(false);
    expect(isListId(undefined)).toBe(false);
  });
});

describe("dropPlan from the Library", () => {
  it("adds a track where it's dropped", () => {
    expect(dropPlan(fromLibrary(tavern), "A:calm", 2, false, 5)).toEqual({ kind: "insert", list: "A:calm", index: 2, tracks: [tavern] });
  });

  it("adds a folder's tracks in order, and Alt changes nothing", () => {
    const a = { path: "a.ogg", name: "a" }, b = { path: "b.ogg", name: "b" };
    expect(dropPlan(fromLibrary(a, b), "combat", 0, true, 0)).toEqual({ kind: "insert", list: "combat", index: 0, tracks: [a, b] });
  });

  it("keeps a cue the track carries", () => {
    const cued = { ...tavern, cue: "c1" };
    const plan = dropPlan(fromLibrary(cued), "battle", 0, false, 0);
    expect(plan.kind === "insert" && plan.tracks[0].cue).toBe("c1");
  });

  it("clamps the index into the list; no index means the end", () => {
    expect(dropPlan(fromLibrary(tavern), "A:calm", 99, false, 3)).toMatchObject({ index: 3 });
    expect(dropPlan(fromLibrary(tavern), "A:calm", -4, false, 3)).toMatchObject({ index: 0 });
    expect(dropPlan(fromLibrary(tavern), "A:calm", Number.NaN, false, 3)).toMatchObject({ index: 3 });
  });

  it("refuses a folder with no tracks", () => {
    expect(dropPlan(fromLibrary(), "A:calm", 0, false, 0)).toEqual({ kind: "refuse", reason: EMPTY_REFUSAL });
  });
});

describe("dropPlan for a row", () => {
  it("reorders within its own list", () => {
    expect(dropPlan(row("A:calm", 0), "A:calm", 3, false, 4)).toEqual({ kind: "reorder", list: "A:calm", from: 0, to: 2 });
    expect(dropPlan(row("A:calm", 3), "A:calm", 1, false, 4)).toEqual({ kind: "reorder", list: "A:calm", from: 3, to: 1 });
  });

  it("does nothing when dropped back on its own place", () => {
    expect(dropPlan(row("A:calm", 2), "A:calm", 2, false, 4)).toEqual({ kind: "none" });
    expect(dropPlan(row("A:calm", 2), "A:calm", 3, false, 4)).toEqual({ kind: "none" });
  });

  it("moves to another list: inserted there, then taken off its own", () => {
    expect(dropPlan(row("A:calm", 1), "B:tense", 0, false, 2)).toEqual({
      kind: "insert", list: "B:tense", index: 0, tracks: [tavern], remove: { list: "A:calm", soundId: "s1" },
    });
  });

  it("copies with Alt, to another list or its own", () => {
    expect(dropPlan(row("A:calm", 1), "combat", 5, true, 2)).toEqual({ kind: "insert", list: "combat", index: 2, tracks: [tavern] });
    expect(dropPlan(row("A:calm", 1), "A:calm", 0, true, 3)).toEqual({ kind: "insert", list: "A:calm", index: 0, tracks: [tavern] });
  });

  it("moves and copies keep the cue", () => {
    const plan = dropPlan(row("A:calm", 0, false, "loop"), "B:calm", 0, false, 0);
    expect(plan.kind === "insert" && plan.tracks[0]).toEqual({ path: tavern.path, name: "Tavern · Loop", cue: "loop" });
  });

  it("a playing track can be reordered or copied, but doesn't leave its list", () => {
    expect(dropPlan(row("battle", 0, true), "battle", 2, false, 3)).toMatchObject({ kind: "reorder" });
    expect(dropPlan(row("battle", 0, true), "combat", 0, true, 0)).toMatchObject({ kind: "insert" });
    expect(dropPlan(row("battle", 0, true), "combat", 0, false, 0)).toEqual({ kind: "refuse", reason: PLAYING_REFUSAL });
  });

  it("matches queue.ts move for a reorder", () => {
    const ids = ["a", "b", "c", "d"];
    // Drop "a" in the gap before "d" (index 3): it lands between "c" and "d".
    expect(move(ids, 0, reorderTo(0, 3))).toEqual(["b", "c", "a", "d"]);
    // Drop "d" at the top.
    expect(move(ids, 3, reorderTo(3, 0))).toEqual(["d", "a", "b", "c"]);
  });
});

describe("dropping a Score", () => {
  const forest: DragPayload = { kind: "score", id: "s1", name: "Forest" };

  it("loads onto either queue of Deck A or B", () => {
    expect(dropPlan(forest, "A:tense", 0, false, 3)).toEqual({ kind: "load", deck: "A", score: "s1", now: "silent" });
    expect(dropPlan(forest, "B:calm", 2, true, 3, "playing")).toEqual({ kind: "load", deck: "B", score: "s1", now: "playing" });
  });

  it("goes nowhere else", () => {
    for (const id of ["battle", "combat", "score:calm", "score:tense"] as ListId[]) {
      expect(dropPlan(forest, id, 0, false, 0)).toEqual({ kind: "refuse", reason: SCORE_REFUSAL });
    }
  });

  it("loads from a deck's heading, which takes nothing else", () => {
    expect(deckDropPlan(forest, "A", "held")).toEqual({ kind: "load", deck: "A", score: "s1", now: "held" });
    expect(deckDropPlan(fromLibrary(tavern), "A")).toEqual({ kind: "none" });
    expect(deckDropPlan(row("A:calm", 0), "B")).toEqual({ kind: "none" });
  });

  it("says plainly that it replaces both queues, and what the deck does", () => {
    expect(dropVerb(deckDropPlan(forest, "A"), forest)).toBe("load");
    expect(dropEffectOf("load")).toBe("copy");
    expect(dragHint(forest, null)).toBe("Drop “Forest” on Deck A or Deck B to load it.");
    expect(dragHint(forest, deckDropPlan(forest, "A"))).toBe("Load “Forest” onto Deck A. It replaces both queues.");
    expect(dragHint(forest, deckDropPlan(forest, "B", "playing"))).toBe("Load “Forest” onto Deck B. It replaces both queues. Deck B fades to it.");
    expect(dragHint(forest, deckDropPlan(forest, "A", "held"))).toContain("comes back on it after the battle");
    expect(dragHint(forest, dropPlan(forest, "combat", 0, false, 0), "combat")).toBe("Drop “Forest” on Deck A or Deck B to load it.");
  });
});

describe("dropVerb, effect and hint", () => {
  it("names what a drop does", () => {
    const lib = fromLibrary(tavern);
    expect(dropVerb(dropPlan(lib, "A:calm", 0, false, 0), lib)).toBe("add");
    const r = row("A:calm", 0);
    expect(dropVerb(dropPlan(r, "B:calm", 0, false, 0), r)).toBe("move");
    expect(dropVerb(dropPlan(r, "B:calm", 0, true, 0), r)).toBe("copy");
    expect(dropVerb(dropPlan(r, "A:calm", 2, false, 3), r)).toBe("reorder");
    expect(dropVerb(dropPlan(r, "A:calm", 0, false, 3), r)).toBe("none");
    const playing = row("A:calm", 0, true);
    expect(dropVerb(dropPlan(playing, "B:calm", 0, false, 0), playing)).toBe("refuse");
  });

  it("shows copy, move or no-drop as the cursor", () => {
    expect(dropEffectOf("add")).toBe("copy");
    expect(dropEffectOf("copy")).toBe("copy");
    expect(dropEffectOf("move")).toBe("move");
    expect(dropEffectOf("reorder")).toBe("move");
    expect(dropEffectOf("refuse")).toBe("none");
    expect(dropEffectOf("none")).toBe("none");
  });

  it("says in words what will happen", () => {
    const r = row("A:calm", 0);
    expect(dragHint(r, null)).toBe("Drop on a list to move “Tavern”. Hold Alt (Option) to copy.");
    expect(dragHint(r, dropPlan(r, "combat", 0, false, 0), "combat")).toBe("Move “Tavern” to the Combat playlist. Hold Alt (Option) to copy.");
    expect(dragHint(r, dropPlan(r, "combat", 0, true, 0), "combat")).toBe("Copy “Tavern” to the Combat playlist.");
    const lib = fromLibrary(tavern, { path: "b.ogg", name: "b" });
    expect(dragHint(lib, null)).toBe("Drop on a list to add 2 tracks.");
    expect(dragHint(lib, dropPlan(lib, "B:tense", 0, false, 0), "B:tense")).toBe("Add 2 tracks to Deck B, Tense queue.");
    const playing = row("A:calm", 0, true);
    expect(dragHint(playing, dropPlan(playing, "B:calm", 0, false, 0), "B:calm")).toContain("is playing");
    expect(dragHint(fromLibrary(), dropPlan(fromLibrary(), "A:calm", 0, false, 0), "A:calm")).toBe("There are no tracks there to add.");
  });

  it("takes the open Score's name for its lists", () => {
    const lib = fromLibrary(tavern);
    const plan = dropPlan(lib, "score:calm", 0, false, 0);
    expect(dragHint(lib, plan, "score:calm", listLabel("score:calm", "Forest"))).toBe("Add “Tavern” to Score “Forest”, Calm list.");
  });
});

describe("helpers", () => {
  it("stepIndex stops at the ends", () => {
    expect(stepIndex(0, -1, 3)).toBeNull();
    expect(stepIndex(0, 1, 3)).toBe(1);
    expect(stepIndex(2, 1, 3)).toBeNull();
  });

  it("insertionIndex finds the gap under the pointer", () => {
    expect(insertionIndex(5, [10, 30, 50])).toBe(0);
    expect(insertionIndex(20, [10, 30, 50])).toBe(1);
    expect(insertionIndex(99, [10, 30, 50])).toBe(3);
    expect(insertionIndex(5, [])).toBe(0);
  });

  it("soundOrder follows the playlist's sorting", () => {
    const sounds = [{ name: "b", sort: 1 }, { name: "a", sort: 2 }];
    expect(soundOrder(sounds, false).map(s => s.name)).toEqual(["b", "a"]);
    expect(soundOrder(sounds, true).map(s => s.name)).toEqual(["a", "b"]);
    expect(sounds[0].name).toBe("b");
  });

  it("clampWidth keeps the drawer between the minimum and the room there is", () => {
    expect(clampWidth(300, 2000)).toBe(BUILDER_MIN_WIDTH);
    expect(clampWidth(900, 2000)).toBe(900);
    expect(clampWidth(3000, 1200)).toBe(1200);
    // Less room than the minimum: as wide as the room.
    expect(clampWidth(900, 400)).toBe(400);
    expect(clampWidth(Number.NaN, 2000)).toBe(BUILDER_DEFAULT_WIDTH);
  });

  it("readBuilderState falls back to closed at the default width", () => {
    expect(readBuilderState(undefined)).toEqual({ open: false, width: BUILDER_DEFAULT_WIDTH });
    expect(readBuilderState({ open: true, width: 700.4 })).toEqual({ open: true, width: 700 });
    expect(readBuilderState({ open: "yes", width: -3 })).toEqual({ open: false, width: BUILDER_DEFAULT_WIDTH });
  });

  it("remembers the open Score, while it still exists", () => {
    const state = readBuilderState({ open: true, width: 700, score: "s1" });
    expect(state.score).toBe("s1");
    expect(readBuilderState({ score: 4 }).score).toBeUndefined();
    expect(openScoreOf(state, ["s0", "s1"])).toBe("s1");
    expect(openScoreOf(state, ["s0"])).toBeUndefined();
    expect(openScoreOf(readBuilderState(null), ["s0"])).toBeUndefined();
  });
});

describe("the sidebar's Builder button", () => {
  const docked = { expanded: true, tab: "playlists", deckView: true };

  it("the drawer docks only on the open sidebar's Playlists tab, in the Music Deck view", () => {
    expect(dockShows(docked)).toBe(true);
    expect(dockShows({ ...docked, expanded: false })).toBe(false);
    expect(dockShows({ ...docked, tab: "chat" })).toBe(false);
    expect(dockShows({ ...docked, deckView: false })).toBe(false);
    expect(dockShows({ ...docked, tab: undefined })).toBe(false);
  });

  it("shows with the Playlists tab and no other, so it never sits beside another module's Builder", () => {
    expect(buttonShows(docked)).toBe(true);
    // It can still open the sidebar, or leave the classic view.
    expect(buttonShows({ ...docked, expanded: false })).toBe(true);
    expect(buttonShows({ ...docked, deckView: false })).toBe(true);
    for (const tab of ["combat", "chat", "actors", undefined]) expect(buttonShows({ ...docked, tab })).toBe(false);
  });

  it("closes the drawer while it shows", () => {
    expect(builderButtonPlan(docked, true)).toEqual({ close: true, expand: false, tab: false, deckView: false });
  });

  it("opens it where it shows, with nothing else to change", () => {
    expect(builderButtonPlan(docked, false)).toEqual({ close: false, expand: false, tab: false, deckView: false });
  });

  it("brings the dock up first: expands the sidebar, picks the Playlists tab, leaves the classic view", () => {
    const away = { expanded: false, tab: "chat", deckView: false };
    expect(builderButtonPlan(away, false)).toEqual({ close: false, expand: true, tab: true, deckView: true });
    // Open but out of sight (another tab shows): the button shows it rather than closing it.
    expect(builderButtonPlan(away, true)).toEqual({ close: false, expand: true, tab: true, deckView: true });
    expect(builderButtonPlan({ ...docked, expanded: false }, true)).toEqual({ close: false, expand: true, tab: false, deckView: false });
    expect(builderButtonPlan({ ...docked, deckView: false }, true)).toEqual({ close: false, expand: false, tab: false, deckView: true });
  });
});
