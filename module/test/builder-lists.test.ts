import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Builder's writes (builder-lists.ts): deck queues go through decks.ts, the Combat playlist is written directly
 * and switched to manual sorting to keep an order, and every add, remove and clear can be undone and redone with
 * the same sound ids.
 */
const MANUAL = 2, ALPHABETICAL = 0;
type Doc = {
  id: string; name: string; path: string; sort: number; flags?: any; playing?: boolean; pausedTime?: number | null;
  volume?: number; fade?: number | null; repeat?: boolean;
};
const fake = vi.hoisted(() => ({ playlists: new Map<string, any>(), forgot: [] as string[], n: 0, scores: [] as any[], loaded: {} as Record<string, string | undefined> }));

/** A PlaylistSound as Foundry has it: every field of its schema, with Foundry's defaults, in toObject too. */
function makeSound(p: any, d: Partial<Doc> & { id: string }) {
  const sound: any = {
    name: d.name ?? d.id, path: d.path ?? `${d.id}.ogg`, description: "", channel: "", playing: false, pausedTime: null,
    repeat: false, volume: 0.5, fade: null, sort: 0, flags: {}, ...d,
    getFlag: (_scope: string, key: string) => sound.flags?.["music-deck"]?.[key],
    toObject: () => {
      const { id, name, description, path, channel, playing, pausedTime, repeat, volume, fade, sort, flags } = sound;
      return structuredClone({ _id: id, name, description, path, channel, playing, pausedTime, repeat, volume, fade, sort, flags });
    },
    delete: async () => p.deleteEmbeddedDocuments("PlaylistSound", [sound.id]),
  };
  return sound;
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
      const made = data.map(({ _id, ...d }) => makeSound(p, { ...d, id: opts.keepId && _id ? _id : `n${fake.n++}` }));
      docs.push(...made);
      // Foundry doesn't promise the order created documents come back in.
      return [...made].reverse();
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
  for (const t of tracks) docs.push(makeSound(p, { ...t, id: t.id! }));
  fake.playlists.set(id, p);
  return p;
}

const ordered = (p: any) => p.sounds.contents.sort((a: any, b: any) => a.sort - b.sort);

vi.mock("../src/channels", async () => {
  const { withIds } = await import("../src/queue");
  return {
    combatPlaylist: () => fake.playlists.get("combat"),
    queuePlaylist: (deck: string, queue: string) => fake.playlists.get(`${deck}:${queue}`),
    queueOf: (p: any) => (p ? ordered(p) : []),
    currentOn: () => undefined,
    createdSounds: async (p: any, data: any[]) => {
      const made = withIds(data, () => `k${fake.n++}`);
      await p.createEmbeddedDocuments("PlaylistSound", made.data, { keepId: true });
      return made.ids;
    },
  };
});
vi.mock("../src/decks", async () => {
  const { sortUpdates, move, withIds } = await import("../src/queue");
  const pl = (deck: string, queue = "calm") => fake.playlists.get(deck === "battle" ? "battle" : `${deck}:${queue}`);
  const trackData = (path: string, name?: string, cue?: string) => ({ path, name: name ?? path, volume: 1, ...(cue ? { flags: { "music-deck": { cue } } } : {}) });
  const trackDataOf = (t: any) => {
    const data: any = trackData(t.path, t.name, t.cue);
    if (t.chain && data.flags) data.flags["music-deck"].chain = t.chain;
    return data;
  };
  const forgetScore = async (deck: string) => { fake.forgot.push(deck); fake.loaded[deck] = undefined; };
  return {
    trackData,
    trackDataOf,
    trackDuration: () => undefined,
    forgetScore,
    scoreOn: (deck: string) => fake.loaded[deck] ?? null,
    rememberScore: async (deck: string, id: string) => { fake.loaded[deck] ??= id; },
    addTracks: async (deck: string, tracks: any[], queue: string, index?: number) => {
      await forgetScore(deck);
      const p = pl(deck, queue);
      const made = withIds(tracks.map(trackDataOf), () => `k${fake.n++}`);
      await p.createEmbeddedDocuments("PlaylistSound", made.data, { keepId: true });
      const ids = made.ids;
      const rest = ordered(p).map((s: any) => s.id).filter((x: string) => !ids.includes(x));
      const at = index ?? rest.length;
      await p.updateEmbeddedDocuments("PlaylistSound", sortUpdates([...rest.slice(0, at), ...ids, ...rest.slice(at)]));
      return ids;
    },
    removeTrack: async (deck: string, id: string) => {
      await forgetScore(deck);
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

import { History, StepRefused } from "../src/history";
import {
  clearList, insertTracks, labelOf, listExists, listRows, listSounds, removeRow, reorderRow, setOpenScore, trackOf,
} from "../src/builder-lists";

const names = (id: any) => listSounds(id).map((s: any) => s.name);

beforeEach(() => {
  fake.playlists.clear();
  fake.forgot = [];
  fake.loaded = {};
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
    expect(trackOf(listSounds("A:calm")[0])).toEqual({ path: "a1.ogg", name: "Tavern", cue: "loop", volume: 0.5, repeat: false });
  });

  it("keeps a Combat sound's own volume, fade and repeat on the Combat playlist; a deck track plays at its deck's", async () => {
    makePlaylist("combat", MANUAL, [{ id: "c1", name: "Zeal", sort: 1, volume: 0.3, fade: 2000, repeat: true }]);
    const track = trackOf(listSounds("combat")[0]);
    const copy = await insertTracks("combat", 1, [track]);
    expect(fake.playlists.get("combat").sounds.get(copy!.ids[0])).toMatchObject({ volume: 0.3, fade: 2000, repeat: true });
    const onDeck = await insertTracks("B:calm", 0, [track]);
    expect(fake.playlists.get("B:calm").sounds.get(onDeck!.ids[0])).toMatchObject({ volume: 1, fade: null, repeat: false });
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

  it("puts several tracks on the Combat playlist in the order given", async () => {
    await insertTracks("combat", 1, [{ path: "1.ogg", name: "One" }, { path: "2.ogg", name: "Two" }, { path: "3.ogg", name: "Three" }]);
    expect(names("combat")).toEqual(["Axe", "One", "Two", "Three", "Zeal"]);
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

  it("reorders the dragged row by its id, even when the list changed during the drag", async () => {
    // Picked up "Road" at place 1; "Tavern" left the list before the drop.
    await removeRow("A:calm", "a1");
    await insertTracks("A:calm", 0, [{ path: "x.ogg", name: "X" }, { path: "y.ogg", name: "Y" }]);
    expect(names("A:calm")).toEqual(["X", "Y", "Road"]);
    const road = listRows("A:calm")[2];
    expect(await reorderRow("A:calm", 1, 0, { soundId: "a2", track: road.track })).toBe(true);
    expect(names("A:calm")).toEqual(["Road", "X", "Y"]);
    expect(await reorderRow("A:calm", 0, 1, { soundId: "gone", track: road.track })).toBe(false);
    expect(names("A:calm")).toEqual(["Road", "X", "Y"]);
  });
});

describe("undo and redo leave a playing track alone", () => {
  const play = (list: string, id: string) => { fake.playlists.get(list).sounds.get(id).playing = true; };
  const stop = (list: string, id: string) => { fake.playlists.get(list).sounds.get(id).playing = false; };

  it("refuses to undo an add while the added track plays, and the step stays", async () => {
    const history = new History();
    const added = await insertTracks("A:calm", 0, [{ path: "x.ogg", name: "X" }]);
    history.push({ label: "X", ...added!.edit });
    const id = added!.ids[0];
    play("A:calm", id);
    await expect(history.undo()).rejects.toThrow(new StepRefused("a track on Deck A is playing. Stop it first."));
    expect(names("A:calm")).toEqual(["X", "Tavern", "Road"]);
    expect(history.nextUndo?.label).toBe("X");
    stop("A:calm", id);
    expect(await history.undo()).toBe(true);
    expect(names("A:calm")).toEqual(["Tavern", "Road"]);
  });

  it("refuses to redo a remove (or a clear) while the track plays, on any list", async () => {
    const history = new History();
    const removed = await removeRow("combat", "c1");
    history.push({ label: "Zeal", ...removed! });
    await history.undo();
    play("combat", "c1");
    await expect(history.redo()).rejects.toThrow("a track on the Combat playlist is playing");
    expect(names("combat")).toEqual(["Axe", "Zeal"]);
    stop("combat", "c1");
    const cleared = await clearList("combat");
    history.push({ label: "clear", ...cleared! });
    await history.undo();
    play("combat", "c2");
    await expect(history.redo()).rejects.toThrow(StepRefused);
    expect(names("combat")).toEqual(["Axe", "Zeal"]);
  });

  it("puts a played-back track back with its fields but silent, and the sound's own volume", async () => {
    makePlaylist("combat", MANUAL, [{ id: "c1", name: "Zeal", sort: 1, volume: 0.3, playing: true, pausedTime: 12 }]);
    const removed = await removeRow("combat", "c1");
    await removed!.undo();
    expect(fake.playlists.get("combat").sounds.get("c1")).toMatchObject({ playing: false, pausedTime: null, volume: 0.3 });
  });

  it("won't clear a list while a track on it plays", async () => {
    play("A:calm", "a2");
    await expect(clearList("A:calm")).rejects.toThrow("a track on Deck A is playing. Stop it first.");
    expect(names("A:calm")).toEqual(["Tavern", "Road"]);
    expect(fake.forgot).toEqual([]);
  });
});

describe("the loaded Score mark", () => {
  it("comes back when the edit that cleared it is undone, and goes again on redo", async () => {
    fake.loaded.A = "s1";
    const added = await insertTracks("A:calm", 0, [{ path: "x.ogg", name: "X" }]);
    expect(fake.loaded.A).toBeUndefined();
    await added!.edit.undo();
    expect(fake.loaded.A).toBe("s1");
    await added!.edit.redo();
    expect(fake.loaded.A).toBeUndefined();
    await added!.edit.undo();
    const removed = await removeRow("A:calm", "a1");
    const cleared = await clearList("A:calm");
    await cleared!.undo();
    expect(fake.loaded.A).toBeUndefined();
    await removed!.undo();
    expect(fake.loaded.A).toBe("s1");
  });

  it("is left alone when another Score was loaded since", async () => {
    fake.loaded.B = "s1";
    const added = await insertTracks("B:calm", 0, [{ path: "x.ogg", name: "X" }]);
    fake.loaded.B = "s2";
    await added!.edit.undo();
    expect(fake.loaded.B).toBe("s2");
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

  it("reorders a Score row only while the dragged one is still at its place", async () => {
    setOpenScore("s1");
    const brook = listRows("score:calm")[1];
    fake.scores = fake.scores.map(s => (s.id === "s1" ? { ...s, calm: [s.calm[1], s.calm[0]] } : s));
    expect(await reorderRow("score:calm", 1, 0, { soundId: "1", track: brook.track })).toBe(false);
    expect(scoreNames("s1", "calm")).toEqual(["Brook", "Forest"]);
  });

  it("keep a track's chain, so it goes back to a deck with it", async () => {
    setOpenScore("s1");
    makePlaylist("battle:calm", MANUAL, [{ id: "t1", name: "Fight", sort: 1, flags: { "music-deck": { cue: "intro", chain: { intro: "loop" } } } }]);
    await insertTracks("score:tense", 0, [trackOf(listSounds("battle")[0])]);
    expect(fake.scores[0].tense).toEqual([{ path: "t1.ogg", name: "Fight", cue: "intro", chain: { intro: "loop" } }]);
    const back = await insertTracks("B:calm", 0, [listRows("score:tense")[0].track]);
    expect(fake.playlists.get("B:calm").sounds.get(back!.ids[0]).getFlag("music-deck", "chain")).toEqual({ intro: "loop" });
  });
});
