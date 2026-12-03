import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The Library's writes (library-edit.ts) against a small Foundry: playlist folders, playlists and their sounds,
 * with the server's rules that matter here. A created id that is taken throws, a folder made past four levels
 * throws, and deleting a folder moves what it held up a level unless told to delete it.
 */
const fake = vi.hoisted(() => ({
  folders: [] as any[], playlists: [] as any[], n: 0, general: "", failing: null as string | null, calls: [] as string[],
}));

vi.mock("../src/general", () => ({
  generalChoice: () => fake.general,
  setGeneralChoice: async (raw: string) => { fake.general = raw; },
}));

import { StepDropped, StepRefused } from "../src/history";
import { deleteNode, makeNode, makePlaylist, moveNode, readWorld, renameNode } from "../src/library-edit";

const fail = (what: string) => { if (fake.failing === what) { fake.failing = null; throw new Error(`fake: ${what} failed`); } };
const collection = (items: () => any[]) => ({
  get: (id: string) => items().find(x => x.id === id),
  has: (id: string) => items().some(x => x.id === id),
  get size() { return items().length; },
  map: (fn: any) => items().map(fn), filter: (fn: any) => items().filter(fn), some: (fn: any) => items().some(fn), find: (fn: any) => items().find(fn),
});
const folderDepth = (id: string | null): number => { let d = 0; for (let f = fake.folders.find(x => x.id === id); f; f = fake.folders.find(x => x.id === f.folder?.id)) d++; return d; };

function makeFolder(data: any, keepId = false): any {
  if (keepId && fake.folders.some(f => f.id === data._id)) throw new Error("fake: folder id taken");
  if (folderDepth(data.folder ?? null) + 1 > 4) throw new Error("fake: You may not nest Folders more than 4 levels deep.");
  const f: any = {
    id: keepId && data._id ? data._id : `f${fake.n++}`, name: data.name, type: "Playlist", color: data.color ?? null,
    get folder() { return fake.folders.find(x => x.id === f.parent) ?? null; }, parent: data.folder ?? null,
    toObject: () => ({ _id: f.id, name: f.name, type: f.type, folder: f.parent, color: f.color }),
    update: async (change: any) => { fail("update"); if ("name" in change) f.name = change.name; if ("folder" in change) f.parent = change.folder; },
    delete: async ({ deleteSubfolders = false, deleteContents = false } = {}) => {
      fail("delete");
      fake.calls.push(`folder.delete ${f.id} subfolders=${deleteSubfolders} contents=${deleteContents}`);
      const gone = [f];
      for (let i = 0; i < gone.length; i++) for (const x of fake.folders) if (x.parent === gone[i].id && !gone.includes(x)) gone.push(x);
      const ids = (deleteSubfolders ? gone : [f]).map(x => x.id);
      for (const x of fake.folders) if (!ids.includes(x.id) && ids.includes(x.parent)) x.parent = f.parent;
      for (const p of fake.playlists) if (ids.includes(p.parent)) p.parent = f.parent;
      if (deleteContents) fake.playlists = fake.playlists.filter(p => !gone.some(x => x.id === p.parent));
      fake.folders = fake.folders.filter(x => !ids.includes(x.id));
    },
  };
  fake.folders.push(f);
  return f;
}

function makeSound(p: any, data: any, keepId: boolean): any {
  if (keepId && data._id && p.docs.some((s: any) => s.id === data._id)) throw new Error("fake: sound id taken");
  const { _id, ...rest } = data;
  const s: any = {
    name: "", path: "", sort: 0, playing: false, volume: 0.5, repeat: false, fade: null, flags: {}, ...rest, id: keepId && _id ? _id : `s${fake.n++}`,
    toObject: () => { const { id, toObject, update, ...d } = s; return structuredClone({ _id: id, ...d }); },
    update: async (change: any) => { fail("update"); Object.assign(s, change); },
  };
  p.docs.push(s);
  return s;
}

function makeList(data: any, keepId = false): any {
  if (keepId && fake.playlists.some(p => p.id === data._id)) throw new Error("fake: playlist id taken");
  const p: any = {
    id: keepId && data._id ? data._id : `p${fake.n++}`, name: data.name, parent: data.folder ?? null, flags: data.flags ?? {}, sorting: data.sorting ?? "a", docs: [] as any[],
    get folder() { return fake.folders.find(x => x.id === p.parent) ?? null; },
    getFlag: (scope: string, key: string) => p.flags?.[scope]?.[key],
    toObject: () => ({ _id: p.id, name: p.name, folder: p.parent, flags: structuredClone(p.flags), sorting: p.sorting, sounds: p.docs.map((s: any) => s.toObject()) }),
    update: async (change: any) => { fail("update"); if ("name" in change) p.name = change.name; if ("folder" in change) p.parent = change.folder; },
    delete: async () => { fail("delete"); fake.playlists = fake.playlists.filter(x => x !== p); },
    createEmbeddedDocuments: async (_t: string, rows: any[], opts: any = {}) => {
      fail("createSound");
      // Foundry resolves with nothing when another module's hook says no.
      if (fake.failing === "noSound") return (fake.failing = null), [];
      return rows.map(r => makeSound(p, r, !!opts.keepId));
    },
    deleteEmbeddedDocuments: async (_t: string, ids: string[]) => { fail("deleteSound"); p.docs = p.docs.filter((s: any) => !ids.includes(s.id)); },
  };
  p.sounds = collection(() => p.docs);
  for (const s of data.sounds ?? []) makeSound(p, s, true);
  fake.playlists.push(p);
  return p;
}

const own = { flags: { "music-deck": { channel: "A" } } };
const names = () => ({
  folders: fake.folders.map(f => `${f.name}@${f.folder?.name ?? "top"}`).sort(),
  playlists: fake.playlists.map(p => `${p.name}@${p.folder?.name ?? "top"}[${p.docs.map((s: any) => s.name).join(",")}]`).sort(),
});
const list = (id: string) => fake.playlists.find(p => p.id === id);

beforeEach(() => {
  // New ids start past the ones the world below is given by hand.
  Object.assign(fake, { folders: [], playlists: [], n: 100, general: "", failing: null, calls: [] });
  (globalThis as any).game = { folders: collection(() => fake.folders), playlists: collection(() => fake.playlists) };
  (globalThis as any).foundry = {
    documents: {
      Folder: { create: async (data: any, opts: any = {}) => { fail("createFolder"); return makeFolder(data, !!opts.keepId); } },
      Playlist: {
        create: async (data: any, opts: any = {}) => { fail("createPlaylist"); return makeList(data, !!opts.keepId); },
        createDocuments: async (rows: any[], opts: any = {}) => {
          fail("createPlaylist");
          if (fake.failing === "noPlaylists") return (fake.failing = null), [];
          return rows.map(r => makeList(r, !!opts.keepId));
        },
        deleteDocuments: async (ids: string[]) => { fail("deletePlaylists"); fake.calls.push(`Playlist.deleteDocuments ${ids.join(",")}`); fake.playlists = fake.playlists.filter(p => !ids.includes(p.id)); },
      },
    },
  };
  vi.spyOn(console, "error").mockImplementation(() => {});
  // Campaign { Taverns { Cozy[Lute, Fire] }, Roads[Wind] }, Loose[]
  makeFolder({ _id: "f1", name: "Campaign" }, true);
  makeFolder({ _id: "f2", name: "Taverns", folder: "f1" }, true);
  makeList({ _id: "p1", name: "Cozy", folder: "f2", sounds: [{ _id: "s1", name: "Lute", path: "lute.ogg", sort: 100 }, { _id: "s2", name: "Fire", path: "fire.ogg", sort: 200, volume: 0.3, flags: { "music-deck": { cue: "c1" } } }] }, true);
  makeList({ _id: "p2", name: "Roads", folder: "f1", sounds: [{ _id: "s3", name: "Wind", path: "wind.ogg", sort: 100 }] }, true);
  makeList({ _id: "p3", name: "Loose", sounds: [] }, true);
});

describe("readWorld", () => {
  it("lists every playlist, marking Music Deck's own and the Combat playlist", () => {
    makeList({ _id: "deckA", name: "Music Deck – A", ...own }, true);
    makeList({ _id: "combat", name: "Music Deck – Combat", flags: { "music-deck": { combat: true } } }, true);
    const world = readWorld();
    expect(world.folders).toEqual([{ id: "f1", name: "Campaign", folder: null }, { id: "f2", name: "Taverns", folder: "f1" }]);
    expect(world.playlists.map(p => [p.id, p.folder, p.own, p.combat])).toEqual([
      ["p1", "f2", false, false], ["p2", "f1", false, false], ["p3", null, false, false], ["deckA", null, true, false], ["combat", null, false, true],
    ]);
    expect(world.playlists[0].sounds[0]).toEqual({ id: "s1", name: "Lute", path: "lute.ogg", playing: false });
  });
});

describe("renameNode", () => {
  it("renames, and undoes and redoes it", async () => {
    const edit = (await renameNode({ type: "track", playlist: "p1", id: "s1" }, "Harp"))!;
    expect(list("p1").docs[0].name).toBe("Harp");
    await edit.ready!("undo"); await edit.undo();
    expect(list("p1").docs[0].name).toBe("Lute");
    await edit.ready!("redo"); await edit.redo();
    expect(list("p1").docs[0].name).toBe("Harp");
    const folder = (await renameNode({ type: "folder", id: "f2" }, "Inns"))!;
    expect(names().folders).toContain("Inns@Campaign");
    await folder.undo();
    expect(names().folders).toContain("Taverns@Campaign");
  });

  it("drops the step when the name was changed since, and leaves that name", async () => {
    const edit = (await renameNode({ type: "playlist", id: "p1" }, "Warm"))!;
    list("p1").name = "Renamed in the sidebar";
    expect(() => edit.ready!("undo")).toThrow(StepDropped);
    expect(list("p1").name).toBe("Renamed in the sidebar");
  });

  it("stores General's choice before renaming what it follows by name, and clears it again on undo", async () => {
    const edit = (await renameNode({ type: "playlist", id: "p1" }, "Warm", true))!;
    expect(fake.general).toBe("playlist:p1");
    await edit.undo();
    expect([list("p1").name, fake.general]).toEqual(["Cozy", ""]);
    await edit.redo();
    expect([list("p1").name, fake.general]).toEqual(["Warm", "playlist:p1"]);
    // The GM chose something else meanwhile: undo leaves that choice.
    fake.general = "folder:f1";
    await edit.undo();
    expect(fake.general).toBe("folder:f1");
  });

  it("won't touch one of Music Deck's own playlists", async () => {
    makeList({ _id: "deckA", name: "Music Deck – A", ...own, sounds: [{ _id: "d1", name: "On deck", path: "d.ogg" }] }, true);
    expect(await renameNode({ type: "playlist", id: "deckA" }, "X")).toBeNull();
    expect(await renameNode({ type: "track", playlist: "deckA", id: "d1" }, "X")).toBeNull();
    expect(list("deckA").name).toBe("Music Deck – A");
  });
});

describe("makeNode", () => {
  it("makes a folder and a playlist where asked, and redo brings back the same id", async () => {
    const folder = (await makeNode("folder", "f2", "New folder"))!;
    const made = (await makeNode("playlist", folder.id, "New playlist"))!;
    expect(names().folders).toContain("New folder@Taverns");
    expect(names().playlists).toContain("New playlist@New folder[]");
    await made.edit.ready!("undo"); await made.edit.undo();
    expect(list(made.id)).toBeUndefined();
    await made.edit.ready!("redo"); await made.edit.redo();
    expect(list(made.id).folder.id).toBe(folder.id);
  });

  it("refuses to undo while something has been put in it, and drops once it's gone", async () => {
    const folder = (await makeNode("folder", null, "New folder"))!;
    const inside = (await makeNode("playlist", folder.id, "Inside"))!;
    expect(() => folder.edit.ready!("undo")).toThrow(StepRefused);
    await inside.edit.undo();
    expect(() => folder.edit.ready!("undo")).not.toThrow();
    await folder.edit.undo();
    expect(() => folder.edit.ready!("undo")).toThrow(StepDropped);
  });

  it("redo puts it at the top level when the folder it sat in has gone", async () => {
    const made = (await makeNode("playlist", "f2", "New playlist"))!;
    await made.edit.undo();
    fake.folders = fake.folders.filter(f => f.id !== "f2");
    await made.edit.redo();
    expect(list(made.id).folder).toBeNull();
  });
});

describe("makePlaylist", () => {
  it("makes a playlist of the files in order, and undo takes it away though it's full", async () => {
    const made = (await makePlaylist("Forest", [{ name: "Birds", path: "b.ogg" }, { name: "Stream", path: "s.ogg" }]))!;
    expect(list(made.id).docs.map((s: any) => [s.name, s.path, s.sort])).toEqual([["Birds", "b.ogg", 100000], ["Stream", "s.ogg", 200000]]);
    expect(() => made.edit.ready!("undo")).not.toThrow();
    list(made.id).docs[0].playing = true;
    expect(() => made.edit.ready!("undo")).toThrow(StepRefused);
    list(made.id).docs[0].playing = false;
    await made.edit.undo();
    expect(list(made.id)).toBeUndefined();
    await made.edit.redo();
    expect(list(made.id).docs.map((s: any) => s.name)).toEqual(["Birds", "Stream"]);
  });

  it("won't take away with it a track that was added since", async () => {
    const made = (await makePlaylist("Forest", [{ name: "Birds", path: "b.ogg" }]))!;
    await list(made.id).createEmbeddedDocuments("PlaylistSound", [{ name: "Owl", path: "o.ogg" }]);
    expect(() => made.edit.ready!("undo")).toThrow(StepRefused);
    await list(made.id).deleteEmbeddedDocuments("PlaylistSound", [list(made.id).docs[1].id]);
    expect(() => made.edit.ready!("undo")).not.toThrow();
    // The same after a redo, which brings the tracks back with the ids they had.
    await made.edit.undo();
    await made.edit.redo();
    expect(() => made.edit.ready!("undo")).not.toThrow();
  });
});

describe("moveNode", () => {
  it("moves a track with everything on it, to the end of the other playlist, keeping its id", async () => {
    const edit = (await moveNode({ type: "track", playlist: "p1", id: "s2" }, "p2"))!;
    expect(list("p1").docs.map((s: any) => s.id)).toEqual(["s1"]);
    const moved = list("p2").docs.find((s: any) => s.id === "s2");
    expect(moved).toMatchObject({ name: "Fire", path: "fire.ogg", volume: 0.3, flags: { "music-deck": { cue: "c1" } }, sort: 100100 });
    await edit.ready!("undo"); await edit.undo();
    expect(list("p2").docs.map((s: any) => s.id)).toEqual(["s3"]);
    expect(list("p1").docs.find((s: any) => s.id === "s2")).toMatchObject({ name: "Fire", sort: 200, volume: 0.3 });
    await edit.ready!("redo"); await edit.redo();
    expect(list("p2").docs.map((s: any) => s.id)).toEqual(["s3", "s2"]);
  });

  it("takes a new id where the playlist already holds that id, and still comes back", async () => {
    makeList({ _id: "copy", name: "Cozy (copy)", sounds: [{ _id: "s1", name: "Lute", path: "lute.ogg", sort: 100 }] }, true);
    const edit = (await moveNode({ type: "track", playlist: "p1", id: "s1" }, "copy"))!;
    expect(list("copy").docs.map((s: any) => s.name)).toEqual(["Lute", "Lute"]);
    expect(new Set(list("copy").docs.map((s: any) => s.id)).size).toBe(2);
    await edit.ready!("undo"); await edit.undo();
    expect(list("copy").docs.map((s: any) => s.id)).toEqual(["s1"]);
    // Back home it has the id it started with, so a link to it works again.
    expect(list("p1").docs.map((s: any) => s.id).sort()).toEqual(["s1", "s2"]);
    await edit.ready!("redo"); await edit.redo();
    expect(list("copy").docs).toHaveLength(2);
  });

  it("never loses the track when the delete fails: the copy is taken back", async () => {
    fake.failing = "deleteSound";
    await expect(moveNode({ type: "track", playlist: "p1", id: "s1" }, "p2")).rejects.toThrow("fake");
    expect(list("p1").docs.map((s: any) => s.id)).toEqual(["s1", "s2"]);
    expect(list("p2").docs.map((s: any) => s.id)).toEqual(["s3"]);
  });

  it("leaves the track where it is when Foundry makes no copy", async () => {
    fake.failing = "noSound";
    await expect(moveNode({ type: "track", playlist: "p1", id: "s1" }, "p2")).rejects.toThrow();
    expect(list("p1").docs.map((s: any) => s.id)).toEqual(["s1", "s2"]);
    const edit = (await moveNode({ type: "track", playlist: "p1", id: "s1" }, "p2"))!;
    fake.failing = "noSound";
    await expect(edit.undo()).rejects.toThrow(StepRefused);
    expect(list("p2").docs.map((s: any) => s.id)).toEqual(["s3", "s1"]);
  });

  it("refuses a playing track, now and at undo", async () => {
    list("p1").docs[0].playing = true;
    await expect(moveNode({ type: "track", playlist: "p1", id: "s1" }, "p2")).rejects.toThrow(StepRefused);
    const edit = (await moveNode({ type: "track", playlist: "p1", id: "s2" }, "p2"))!;
    list("p2").docs.find((s: any) => s.id === "s2").playing = true;
    expect(() => edit.ready!("undo")).toThrow(StepRefused);
  });

  it("drops the undo when the track or either playlist has gone", async () => {
    const edit = (await moveNode({ type: "track", playlist: "p1", id: "s1" }, "p2"))!;
    fake.playlists = fake.playlists.filter(p => p.id !== "p1");
    expect(() => edit.ready!("undo")).toThrow(StepDropped);
    expect(list("p2").docs.map((s: any) => s.id)).toEqual(["s3", "s1"]);
  });

  it("moves a playlist and a folder between folders, and back", async () => {
    const edit = (await moveNode({ type: "playlist", id: "p1" }, null))!;
    expect(list("p1").folder).toBeNull();
    await edit.ready!("undo"); await edit.undo();
    expect(list("p1").folder.id).toBe("f2");
    const folder = (await moveNode({ type: "folder", id: "f2" }, null))!;
    expect(names().folders).toEqual(["Campaign@top", "Taverns@top"]);
    await folder.undo();
    expect(names().folders).toEqual(["Campaign@top", "Taverns@Campaign"]);
  });

  it("drops the undo when it was moved again since, or its old folder has gone", async () => {
    const edit = (await moveNode({ type: "playlist", id: "p1" }, null))!;
    list("p1").parent = "f1";
    expect(() => edit.ready!("undo")).toThrow(StepDropped);
    list("p1").parent = null;
    fake.folders = fake.folders.filter(f => f.id !== "f2");
    expect(() => edit.ready!("undo")).toThrow(StepDropped);
  });

  it("drops the undo of a folder move that would now put it inside itself, or too deep", async () => {
    const edit = (await moveNode({ type: "folder", id: "f2" }, null))!;
    // In the sidebar meanwhile: Campaign went into Taverns.
    fake.folders.find(f => f.id === "f1").parent = "f2";
    expect(() => edit.ready!("undo")).toThrow(StepDropped);
    fake.folders.find(f => f.id === "f1").parent = null;
    expect(() => edit.ready!("undo")).not.toThrow();
    // Or Taverns grew three levels of its own: under Campaign it would be five deep.
    makeFolder({ _id: "g1", name: "G1", folder: "f2" }, true);
    makeFolder({ _id: "g2", name: "G2", folder: "g1" }, true);
    makeFolder({ _id: "g3", name: "G3", folder: "g2" }, true);
    expect(() => edit.ready!("undo")).toThrow(StepDropped);
    expect(names().folders).toContain("Taverns@top");
  });

  it("won't move a track into or out of Music Deck's own playlists", async () => {
    makeList({ _id: "deckA", name: "Music Deck – A", ...own, sounds: [{ _id: "d1", name: "On deck", path: "d.ogg" }] }, true);
    expect(await moveNode({ type: "track", playlist: "p1", id: "s1" }, "deckA")).toBeNull();
    expect(await moveNode({ type: "track", playlist: "deckA", id: "d1" }, "p1")).toBeNull();
    expect(await moveNode({ type: "playlist", id: "deckA" }, "f1")).toBeNull();
  });
});

describe("deleteNode", () => {
  it("deletes a track and puts it back with its id and everything on it", async () => {
    const edit = await deleteNode({ type: "track", playlist: "p1", id: "s2" });
    expect(list("p1").docs.map((s: any) => s.id)).toEqual(["s1"]);
    await edit.ready!("undo"); await edit.undo();
    expect(list("p1").docs.find((s: any) => s.id === "s2")).toMatchObject({ name: "Fire", sort: 200, volume: 0.3, flags: { "music-deck": { cue: "c1" } } });
    await edit.ready!("redo"); await edit.redo();
    expect(list("p1").docs.map((s: any) => s.id)).toEqual(["s1"]);
  });

  it("refuses a playing track and drops when its playlist has gone", async () => {
    list("p1").docs[0].playing = true;
    await expect(deleteNode({ type: "track", playlist: "p1", id: "s1" })).rejects.toThrow(StepRefused);
    const edit = await deleteNode({ type: "track", playlist: "p1", id: "s2" });
    fake.playlists = fake.playlists.filter(p => p.id !== "p1");
    expect(() => edit.ready!("undo")).toThrow(StepDropped);
  });

  it("deletes a playlist with its tracks and brings it back whole, in its folder", async () => {
    const before = names();
    const edit = await deleteNode({ type: "playlist", id: "p1" });
    expect(list("p1")).toBeUndefined();
    await edit.ready!("undo"); await edit.undo();
    expect(names()).toEqual(before);
    expect(list("p1").docs.map((s: any) => s.id)).toEqual(["s1", "s2"]);
    expect(() => edit.ready!("undo")).toThrow(StepDropped);
  });

  it("deletes a folder by its own copy, never with Foundry's delete-contents", async () => {
    const before = names();
    const edit = await deleteNode({ type: "folder", id: "f1" });
    expect(names()).toEqual({ folders: [], playlists: ["Loose@top[]"] });
    expect(fake.calls).toEqual(["Playlist.deleteDocuments p1,p2", "folder.delete f1 subfolders=true contents=false"]);
    await edit.ready!("undo"); await edit.undo();
    expect(names()).toEqual(before);
    expect(fake.folders.map(f => f.id).sort()).toEqual(["f1", "f2"]);
    await edit.ready!("redo"); await edit.redo();
    expect(names()).toEqual({ folders: [], playlists: ["Loose@top[]"] });
  });

  it("refuses a folder that holds one of Music Deck's own playlists, the Combat playlist or a playing track", async () => {
    const deck = makeList({ _id: "deckA", name: "Music Deck – A", folder: "f2", ...own }, true);
    await expect(deleteNode({ type: "folder", id: "f1" })).rejects.toThrow(StepRefused);
    expect(fake.playlists).toContain(deck);
    expect(fake.calls).toEqual([]);
    deck.flags = { "music-deck": { combat: true } };
    await expect(deleteNode({ type: "folder", id: "f2" })).rejects.toThrow(StepRefused);
    deck.flags = {};
    list("p2").docs[0].playing = true;
    await expect(deleteNode({ type: "folder", id: "f1" })).rejects.toThrow(StepRefused);
    expect(names().folders).toEqual(["Campaign@top", "Taverns@Campaign"]);
  });

  it("brings a folder back at the top level when its place has gone or is now too deep", async () => {
    const edit = await deleteNode({ type: "folder", id: "f2" });
    fake.folders = fake.folders.filter(f => f.id !== "f1");
    list("p2").parent = null;
    await edit.ready!("undo"); await edit.undo();
    expect(names().folders).toEqual(["Taverns@top"]);
    expect(names().playlists).toContain("Cozy@Taverns[Lute,Fire]");

    // Deep: a two-level folder whose old parent now sits at level three.
    const a = makeFolder({ _id: "a", name: "A" }, true);
    makeFolder({ _id: "b", name: "B", folder: "a" }, true);
    makeFolder({ _id: "c", name: "C", folder: "b" }, true);
    const d = makeFolder({ _id: "d", name: "D" }, true);
    makeFolder({ _id: "e", name: "E", folder: "d" }, true);
    d.parent = "a";
    const two = await deleteNode({ type: "folder", id: "d" });
    a.parent = "f2";
    fake.folders.find(f => f.id === "f2").parent = "c";
    // Now Taverns sits under C: A is at level 5 in this fake, which only the fake allows. Put D back under A: too deep.
    await two.undo();
    expect(fake.folders.find(f => f.id === "d").folder).toBeNull();
    expect(fake.folders.find(f => f.id === "e").folder.id).toBe("d");
  });

  it("keeps the copy when a write fails part-way, and a second undo makes only what is missing", async () => {
    const before = names();
    const edit = await deleteNode({ type: "folder", id: "f1" });
    fake.failing = "createPlaylist";
    await expect(edit.undo()).rejects.toThrow(StepRefused);
    expect(names().folders).toEqual(["Campaign@top", "Taverns@Campaign"]);
    expect(names().playlists).toEqual(["Loose@top[]"]);
    // The step stayed. Its check passes, and the second try finishes the job without making the folders twice.
    expect(() => edit.ready!("undo")).not.toThrow();
    await edit.undo();
    expect(names()).toEqual(before);
  });

  it("refuses, and keeps the copy, when Foundry makes less than it was asked to", async () => {
    const before = names();
    const edit = await deleteNode({ type: "folder", id: "f1" });
    fake.failing = "noPlaylists";
    await expect(edit.undo()).rejects.toThrow(StepRefused);
    await edit.undo();
    expect(names()).toEqual(before);
  });

  it("keeps the copy when the playlists went but the folder wouldn't", async () => {
    const before = names();
    fake.failing = "delete";
    const edit = await deleteNode({ type: "folder", id: "f1" });
    expect(names()).toEqual({ folders: ["Campaign@top", "Taverns@Campaign"], playlists: ["Loose@top[]"] });
    await edit.ready!("undo"); await edit.undo();
    expect(names()).toEqual(before);
  });

  it("drops a redo when it was changed since the undo", async () => {
    const edit = await deleteNode({ type: "playlist", id: "p1" });
    await edit.undo();
    expect(() => edit.ready!("redo")).not.toThrow();
    // A track added to it since would go too, unasked.
    const extra = makeSound(list("p1"), { name: "Owl", path: "o.ogg" }, false);
    expect(() => edit.ready!("redo")).toThrow(StepDropped);
    list("p1").docs = list("p1").docs.filter((s: any) => s !== extra);
    fake.playlists = fake.playlists.filter(p => p.id !== "p1");
    expect(() => edit.ready!("redo")).toThrow(StepDropped);
  });

  it("drops the redo of a folder delete when a playlist or folder has arrived in it since", async () => {
    const edit = await deleteNode({ type: "folder", id: "f1" });
    await edit.undo();
    expect(() => edit.ready!("redo")).not.toThrow();
    const late = makeList({ _id: "late", name: "Late", folder: "f2" }, true);
    expect(() => edit.ready!("redo")).toThrow(StepDropped);
    fake.playlists = fake.playlists.filter(p => p !== late);
    makeFolder({ _id: "f3", name: "Cellar", folder: "f2" }, true);
    expect(() => edit.ready!("redo")).toThrow(StepDropped);
  });

  it("a redo that Foundry refuses stays, to try again", async () => {
    const edit = await deleteNode({ type: "playlist", id: "p1" });
    await edit.undo();
    fake.failing = "deletePlaylists";
    await expect(edit.redo()).rejects.toThrow(StepRefused);
    expect(list("p1").docs).toHaveLength(2);
    await edit.redo();
    expect(list("p1")).toBeUndefined();
  });
});
