import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Scores in Foundry (score-deck.ts): undoing a load puts the deck's queues back as they were (restoreDeck), and the
 * undo and redo of an edit to a Score's lists apply only while the lists are as the step left them.
 */
const fake = vi.hoisted(() => ({
  playlists: new Map<string, any>(), scores: [] as any[], n: 0, held: {} as Record<string, unknown>, gm: true,
}));

/** A playlist with flags and sounds, as Foundry has them: every sound's toObject carries `playing` and `pausedTime`. */
function makePlaylist(id: string, tracks: { id: string; name?: string; playing?: boolean; pausedTime?: number | null }[] = [], flags: any = {}) {
  let docs: any[] = [];
  const sound = (d: any) => {
    const s: any = { name: d.id, path: `${d.id}.ogg`, playing: false, pausedTime: null, volume: 1, repeat: false, fade: null, flags: {}, sort: 0, ...d };
    s.toObject = () => {
      const { id, name, path, playing, pausedTime, volume, repeat, fade, flags: f, sort } = s;
      return structuredClone({ _id: id, name, path, playing, pausedTime, volume, repeat, fade, flags: f, sort });
    };
    s.getFlag = (_m: string, k: string) => s.flags["music-deck"]?.[k];
    return s;
  };
  const p: any = {
    id, flags: { "music-deck": { ...flags } },
    getFlag: (_m: string, k: string) => p.flags["music-deck"][k],
    setFlag: async (_m: string, k: string, v: unknown) => { p.flags["music-deck"][k] = v; },
    unsetFlag: async (_m: string, k: string) => { delete p.flags["music-deck"][k]; },
    sounds: {
      get contents() { return [...docs]; },
      get size() { return docs.length; },
      get: (x: string) => docs.find(s => s.id === x),
      map: (fn: any) => docs.map(fn),
      some: (fn: any) => docs.some(fn),
      filter: (fn: any) => docs.filter(fn),
    },
    async createEmbeddedDocuments(_t: string, data: any[], opts: any = {}) {
      const made = data.map(({ _id, ...d }) => sound({ ...d, id: opts.keepId && _id ? _id : `n${fake.n++}` }));
      docs.push(...made);
      return made;
    },
    async deleteEmbeddedDocuments(_t: string, ids: string[]) { docs = docs.filter(s => !ids.includes(s.id)); },
  };
  tracks.forEach((t, i) => docs.push(sound({ ...t, sort: i })));
  fake.playlists.set(id, p);
  return p;
}

const queue = (deck: string, q: string) => fake.playlists.get(`${deck}:${q}`);
const ids = (deck: string, q: string) => [...queue(deck, q).sounds.contents].sort((a: any, b: any) => a.sort - b.sort).map((s: any) => s.id);

vi.mock("../src/channels", () => ({
  deckPlaylists: (deck: string) => [queue(deck, "calm"), queue(deck, "tense")].filter(Boolean),
  playlistFor: (deck: string) => queue(deck, "calm"),
  queuePlaylist: (deck: string, q: string) => queue(deck, q),
  queueOf: (p: any) => (p ? [...p.sounds.contents].sort((a: any, b: any) => a.sort - b.sort) : []),
}));
vi.mock("../src/combat", () => ({
  heldOn: (deck: string) => fake.held[deck],
  setHeldOn: async (deck: string, held: unknown) => { fake.held[deck] = held; },
  reholdDeck: async () => {},
}));
vi.mock("../src/decks", () => ({
  SCORE_FLAG: "score",
  // As decks.ts does: the queues' sounds are replaced by new ones, each queue cued on its first.
  replaceQueues: async (deck: string, lists: Record<string, any[]>) => {
    for (const q of ["calm", "tense"]) {
      const p = queue(deck, q);
      await p.deleteEmbeddedDocuments("PlaylistSound", p.sounds.map((s: any) => s.id));
      const made = await p.createEmbeddedDocuments("PlaylistSound", lists[q].map((t, i) => ({ path: t.path, name: t.name, sort: i })));
      if (made[0]) await p.setFlag("music-deck", "current", made[0].id);
      else await p.unsetFlag("music-deck", "current");
    }
    return { queue: "calm" };
  },
}));
vi.mock("../src/live-gain", () => ({ MODULE_ID: "music-deck", getMix: () => ({ fader: 0 }) }));

(globalThis as any).game = {
  playlists: { get: (id: string) => fake.playlists.get(id) },
  settings: {
    register: () => {},
    get: () => fake.scores,
    set: async (_m: string, _k: string, v: any) => { fake.scores = v; },
  },
  users: { get activeGM() { return { isSelf: fake.gm }; } },
};
(globalThis as any).foundry = { utils: { randomID: () => `r${fake.n++}` } };
(globalThis as any).ui = { notifications: { info: vi.fn(), warn: vi.fn() } };
(globalThis as any).fetch = async () => ({ status: 200 });

import { History, StepDropped, StepRefused } from "../src/history";
import { editScoreList, loadScore, loadedScore, scoresOf, updateScoreFromDeck } from "../src/score-deck";
import { insertInto } from "../src/scores";

const forest = { id: "s1", name: "Forest", calm: [{ path: "f.ogg", name: "Forest" }], tense: [{ path: "w.ogg", name: "Wolves" }] };

beforeEach(() => {
  fake.playlists.clear();
  fake.held = {};
  fake.gm = true;
  fake.scores = [structuredClone(forest)];
  makePlaylist("A:calm", [{ id: "a1", name: "Tavern" }, { id: "a2", name: "Road", pausedTime: 30 }], { current: "a2", score: "old" });
  makePlaylist("A:tense", [{ id: "t1", name: "Storm" }]);
});

describe("undoing a Score load", () => {
  it("puts the deck's queues back: the same ids in order, each queue's current track, the Score mark and what a battle held", async () => {
    fake.held.A = { deck: "A", queue: "calm", sound: "a2" };
    const history = new History();
    const edit = await loadScore("s1", "A");
    history.push({ label: "load", ...edit! });
    expect(ids("A", "calm")).not.toContain("a1");
    expect(loadedScore("A")).toBe("s1");
    expect(await history.undo()).toBe(true);
    expect(ids("A", "calm")).toEqual(["a1", "a2"]);
    expect(ids("A", "tense")).toEqual(["t1"]);
    expect(queue("A", "calm").getFlag("music-deck", "current")).toBe("a2");
    expect(queue("A", "calm").sounds.get("a2").pausedTime).toBe(30);
    expect(loadedScore("A")).toBe("old");
    expect(fake.held.A).toEqual({ deck: "A", queue: "calm", sound: "a2" });
    // Redo loads it again.
    expect(await history.redo()).toBe(true);
    expect(loadedScore("A")).toBe("s1");
    expect(ids("A", "calm")).not.toContain("a1");
  });

  it("is refused while a track on the deck plays, before anything is touched, and the step stays", async () => {
    const history = new History();
    history.push({ label: "load", ...(await loadScore("s1", "A"))! });
    const loaded = ids("A", "calm");
    queue("A", "calm").sounds.get(loaded[0]).playing = true;
    await expect(history.undo()).rejects.toThrow(new StepRefused("a track on Deck A is playing. Stop it first."));
    expect(ids("A", "calm")).toEqual(loaded);
    expect(history.nextUndo?.label).toBe("load");
  });

  it("puts a track that was playing back silent, from the top", async () => {
    queue("A", "tense").sounds.get("t1").playing = true;
    queue("A", "tense").sounds.get("t1").pausedTime = 12;
    const edit = await loadScore("s1", "A");
    await edit!.undo();
    expect(queue("A", "tense").sounds.get("t1")).toMatchObject({ playing: false, pausedTime: null });
  });
});

describe("undoing an edit to a Score's lists", () => {
  const calm = () => scoresOf()[0].calm.map(t => t.name);

  it("undoes and redoes while the list is as the step left it", async () => {
    const edit = await editScoreList("s1", "calm", l => insertInto(l, 1, [{ path: "b.ogg", name: "Brook" }]));
    expect(calm()).toEqual(["Forest", "Brook"]);
    await edit!.undo();
    expect(calm()).toEqual(["Forest"]);
    await edit!.redo();
    expect(calm()).toEqual(["Forest", "Brook"]);
  });

  it("drops the step, writing nothing, when the list was changed since outside the history", async () => {
    const history = new History();
    history.push({ label: "add", ...(await editScoreList("s1", "calm", l => insertInto(l, 1, [{ path: "b.ogg", name: "Brook" }])))! });
    // Update from deck, on another GM's screen.
    fake.scores = [{ ...fake.scores[0], calm: [{ path: "x.ogg", name: "X" }], tense: [] }];
    await expect(history.undo()).rejects.toThrow(StepDropped);
    expect(scoresOf()[0]).toMatchObject({ calm: [{ path: "x.ogg", name: "X" }], tense: [] });
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
  });

  it("is refused for a GM who isn't the active one", async () => {
    const edit = await editScoreList("s1", "calm", l => insertInto(l, 0, [{ path: "b.ogg", name: "Brook" }]));
    fake.gm = false;
    expect(() => edit!.ready!("undo")).toThrow(StepRefused);
    await expect(edit!.undo()).rejects.toThrow("only the active GM can change scores.");
  });

  it("makes Update from deck a step: undo puts both lists and the deck's mark back", async () => {
    const edit = await updateScoreFromDeck("s1", "A");
    expect(scoresOf()[0].calm.map(t => t.name)).toEqual(["Tavern", "Road"]);
    expect(loadedScore("A")).toBe("s1");
    await edit!.undo();
    expect(scoresOf()[0]).toEqual(forest);
    expect(loadedScore("A")).toBe("old");
    await edit!.redo();
    expect(scoresOf()[0].tense.map(t => t.name)).toEqual(["Storm"]);
    expect(loadedScore("A")).toBe("s1");
  });
});
