import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Builder's writes (builder-lists.ts): deck queues go through decks.ts, the Combat playlist is written directly
 * and switched to manual sorting to keep an order, and every add, remove and clear can be undone and redone with
 * the same sound ids.
 */
const MANUAL = 2, ALPHABETICAL = 0;
type Doc = { id: string; name: string; path: string; sort: number; flags?: any; playing?: boolean };
const fake = vi.hoisted(() => ({ playlists: new Map<string, any>(), forgot: [] as string[], n: 0, scores: [] as any[] }));

function makeSound(p: any, d: Doc) {
  return {
    ...d,
    getFlag: (_scope: string, key: string) => d.flags?.["music-deck"]?.[key],
    toObject: () => ({ _id: d.id, name: d.name, path: d.path, sort: d.sort, flags: d.flags ?? {} }),
    delete: async () => p.deleteEmbeddedDocuments("PlaylistSound", [d.id]),
  };
}

function makePlaylist(id: string, sorting = MANUAL, tracks: Partial<Doc>[] = []) {
  let docs: any[] = [];
  const p: any = {
    id, sorting,
    sounds: {
      get contents() { return [...docs]; },
      get size() { return docs.length; },
      get: (x: string) => docs.find(s => s.id === x),
      has: (x: string) => docs.some(s => s.id === x),
    },
    async createEmbeddedDocuments(_t: string, data: any[], opts: any = {}) {
      const made = data.map(d => makeSound(p, { ...d, id: opts.keepId && d._id ? d._id : `n${fake.n++}`, sort: d.sort ?? 0 }));
      docs.push(...made);
      return made;
    },
    async deleteEmbeddedDocuments(_t: string, ids: string[]) { docs = docs.filter(s => !ids.includes(s.id)); },
    async updateEmbeddedDocuments(_t: string, updates: { _id: string; sort: number }[]) {
      for (const u of updates) { const s = docs.find(x => x.id === u._id); if (s) s.sort = u.sort; }
    },
    async update(change: any) {
      if (change.sorting !== undefined) p.sorting = change.sorting;
      if (change.sounds) await p.updateEmbeddedDocuments("PlaylistSound", change.sounds);
    },
  };
  for (const t of tracks) docs.push(makeSound(p, { id: t.id!, name: t.name ?? t.id!, path: t.path ?? `${t.id}.ogg`, sort: t.sort ?? 0, flags: t.flags, playing: t.playing }));
  fake.playlists.set(id, p);
  return p;
}

const ordered = (p: any) => p.sounds.contents.sort((a: any, b: any) => a.sort - b.sort);

vi.mock("../src/channels", () => ({
  combatPlaylist: () => fake.playlists.get("combat"),
  queuePlaylist: (deck: string, queue: string) => fake.playlists.get(`${deck}:${queue}`),
  queueOf: (p: any) => (p ? ordered(p) : []),
  currentOn: () => undefined,
}));
vi.mock("../src/decks", async () => {
  const { sortUpdates, move } = await import("../src/queue");
  const pl = (deck: string, queue = "calm") => fake.playlists.get(deck === "battle" ? "battle" : `${deck}:${queue}`);
  const trackData = (path: string, name?: string, cue?: string) => ({ path, name: name ?? path, ...(cue ? { flags: { "music-deck": { cue } } } : {}) });
  return {
    trackData,
    trackDuration: () => undefined,
    forgetScore: async (deck: string) => { fake.forgot.push(deck); },
    addTracks: async (deck: string, tracks: any[], queue: string, index?: number) => {
      const p = pl(deck, queue);
      const made = await p.createEmbeddedDocuments("PlaylistSound", tracks.map(t => trackData(t.path, t.name, t.cue)));
      const ids = made.map((m: any) => m.id);
      const rest = ordered(p).map((s: any) => s.id).filter((x: string) => !ids.includes(x));
      const at = index ?? rest.length;
      await p.updateEmbeddedDocuments("PlaylistSound", sortUpdates([...rest.slice(0, at), ...ids, ...rest.slice(at)]));
      return ids;
    },
    removeTrack: async (deck: string, id: string) => {
      for (const q of ["calm", "tense"]) { const p = pl(deck, q); if (p?.sounds.has(id)) return p.deleteEmbeddedDocuments("PlaylistSound", [id]); }
    },
    moveTrack: async (deck: string, from: number, to: number, queue: string) => {
      const p = pl(deck, queue);
      await p.updateEmbeddedDocuments("PlaylistSound", sortUpdates(move(ordered(p).map((s: any) => s.id), from, to)));
    },
  };
});
vi.mock("../src/live-gain", () => ({ MODULE_ID: "music-deck" }));
// The Scores setting, as score-deck.ts writes it: one Score list changed, with undo and redo for it.
vi.mock("../src/score-deck", async () => {
  const { setScoreList } = await import("../src/scores");
  return {
    scoresOf: () => fake.scores,
    editScoreList: async (id: string, queue: "calm" | "tense", change: (list: any[]) => any[] | null) => {
      const score = fake.scores.find(s => s.id === id);
      const after = score && change(score[queue]);
      if (!score || !after) return null;
      const before = score[queue];
      fake.scores = setScoreList(fake.scores, id, queue, after);
      const put = (list: any[]) => async () => { fake.scores = setScoreList(fake.scores, id, queue, list); };
      return { undo: put(before), redo: put(fake.scores.find(s => s.id === id)[queue]) };
    },
  };
});

(globalThis as any).CONST = { PLAYLIST_SORT_MODES: { ALPHABETICAL, MANUAL } };
(globalThis as any).game = { playlists: { get: (id: string) => fake.playlists.get(id) } };

import {
  clearList, insertTracks, labelOf, listExists, listRows, listSounds, removeRow, reorderRow, setOpenScore, trackOf,
} from "../src/builder-lists";

const names = (id: any) => listSounds(id).map((s: any) => s.name);

beforeEach(() => {
  fake.playlists.clear();
  fake.forgot = [];
  makePlaylist("A:calm", MANUAL, [{ id: "a1", name: "Tavern", sort: 1, flags: { "music-deck": { cue: "loop" } } }, { id: "a2", name: "Road", sort: 2 }]);
  makePlaylist("B:calm", MANUAL, [{ id: "b1", name: "Forest", sort: 1 }]);
  makePlaylist("combat", ALPHABETICAL, [{ id: "c1", name: "Zeal", sort: 1 }, { id: "c2", name: "Axe", sort: 2 }]);
  fake.scores = [
    { id: "s1", name: "Forest", calm: [{ path: "f.ogg", name: "Forest" }, { path: "b.ogg", name: "Brook" }], tense: [] },
    { id: "s2", name: "Inn", calm: [], tense: [] },
  ];
  setOpenScore(undefined);
});

describe("builder lists", () => {
  it("reads a row as a track with its cue", () => {
    expect(trackOf(listSounds("A:calm")[0])).toEqual({ path: "a1.ogg", name: "Tavern", cue: "loop" });
  });

  it("shows the Combat playlist as Foundry sorts it", () => {
    expect(names("combat")).toEqual(["Axe", "Zeal"]);
  });

  it("inserts on a deck queue at the index, and undo takes it off again", async () => {
    const added = await insertTracks("B:calm", 0, [{ path: "x.ogg", name: "X" }]);
    expect(names("B:calm")).toEqual(["X", "Forest"]);
    await added!.edit.undo();
    expect(names("B:calm")).toEqual(["Forest"]);
    await added!.edit.redo();
    expect(listSounds("B:calm").map((s: any) => s.id)).toContain(added!.ids[0]);
  });

  it("a move is an insert and a remove; undo puts the row back with its id and cue", async () => {
    const track = trackOf(listSounds("A:calm")[0]);
    const added = await insertTracks("B:calm", 1, [track]);
    const removed = await removeRow("A:calm", "a1");
    expect(names("A:calm")).toEqual(["Road"]);
    expect(listSounds("B:calm")[1].getFlag("music-deck", "cue")).toBe("loop");
    await removed!.undo();
    await added!.edit.undo();
    expect(listSounds("A:calm").map((s: any) => s.id)).toEqual(["a1", "a2"]);
    expect(names("B:calm")).toEqual(["Forest"]);
  });

  it("switches the Combat playlist to manual sorting, keeping its order, to insert at a place", async () => {
    await insertTracks("combat", 1, [{ path: "m.ogg", name: "Mid" }]);
    expect(fake.playlists.get("combat").sorting).toBe(MANUAL);
    expect(names("combat")).toEqual(["Axe", "Mid", "Zeal"]);
    await reorderRow("combat", 2, 0);
    expect(names("combat")).toEqual(["Zeal", "Axe", "Mid"]);
  });

  it("reorders a deck queue through decks.moveTrack", async () => {
    await reorderRow("A:calm", 0, 1);
    expect(names("A:calm")).toEqual(["Road", "Tavern"]);
  });

  it("clears a list, and undo brings every track back", async () => {
    const edit = await clearList("A:calm");
    expect(names("A:calm")).toEqual([]);
    // A deck queue edited by hand is no longer its loaded Score.
    expect(fake.forgot).toEqual(["A"]);
    await edit!.undo();
    expect(listSounds("A:calm").map((s: any) => s.id)).toEqual(["a1", "a2"]);
    expect(await clearList("A:tense")).toBeNull();
  });

  it("does nothing for a row that's gone", async () => {
    expect(await removeRow("A:calm", "nope")).toBeNull();
  });
});

describe("the open Score's lists", () => {
  const scoreNames = (id: "s1" | "s2", queue: "calm" | "tense") => fake.scores.find(s => s.id === id)[queue].map((t: any) => t.name);

  it("are there only while a Score is open, under its name", () => {
    expect(listExists("score:calm")).toBe(false);
    expect(listRows("score:calm")).toEqual([]);
    setOpenScore("s1");
    expect(listExists("score:calm")).toBe(true);
    expect(labelOf("score:tense")).toBe("Score “Forest”, Tense list");
    expect(listRows("score:calm").map(r => [r.id, r.name, r.playing])).toEqual([["0", "Forest", false], ["1", "Brook", false]]);
    setOpenScore("gone");
    expect(listExists("score:calm")).toBe(false);
  });

  it("take tracks from a deck row, and give them to a deck", async () => {
    setOpenScore("s1");
    const added = await insertTracks("score:tense", 0, [trackOf(listSounds("A:calm")[0])]);
    expect(fake.scores[0].tense).toEqual([{ path: "a1.ogg", name: "Tavern", cue: "loop" }]);
    expect(names("A:calm")).toEqual(["Tavern", "Road"]);
    await added!.edit.undo();
    expect(scoreNames("s1", "tense")).toEqual([]);
    const toDeck = await insertTracks("B:calm", 0, [listRows("score:calm")[1].track]);
    const off = await removeRow("score:calm", "1", "b.ogg");
    expect(names("B:calm")).toEqual(["Brook", "Forest"]);
    expect(scoreNames("s1", "calm")).toEqual(["Forest"]);
    await off!.undo();
    await toDeck!.edit.undo();
    expect(scoreNames("s1", "calm")).toEqual(["Forest", "Brook"]);
    expect(names("B:calm")).toEqual(["Forest"]);
  });

  it("reorder and clear, and undo goes to the Score it was made on, even with another one open", async () => {
    setOpenScore("s1");
    await reorderRow("score:calm", 1, 0);
    expect(scoreNames("s1", "calm")).toEqual(["Brook", "Forest"]);
    const cleared = await clearList("score:calm");
    expect(scoreNames("s1", "calm")).toEqual([]);
    expect(await clearList("score:calm")).toBeNull();
    setOpenScore("s2");
    await cleared!.undo();
    expect(scoreNames("s1", "calm")).toEqual(["Brook", "Forest"]);
    expect(scoreNames("s2", "calm")).toEqual([]);
  });

  it("does nothing for a row that's gone", async () => {
    setOpenScore("s1");
    expect(await removeRow("score:calm", "0", "nope.ogg")).toBeNull();
  });
});
