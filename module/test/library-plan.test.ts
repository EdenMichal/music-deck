import { describe, expect, it } from "vitest";
import {
  FOLDER_MAX_DEPTH, LIB_COMBAT_DELETE, LIB_COMBAT_INSIDE, LIB_COMBAT_RENAME, LIB_DEPTH, LIB_GONE, LIB_INSIDE_ITSELF, LIB_NO_FILES, LIB_NO_NAME, LIB_OWN, LIB_OWN_INSIDE,
  TOP_LEVEL, createPlan, deletePlan, deleteQuestion, depthOf, heightOf, libPlaying, libPlayingIn, movePlan, moveTargets, pathLabel, playlistFromFolderPlan, renamePlan, rowKey, targetOfNode,
  type LibPlaylist, type LibUses, type LibWorld,
} from "../src/library-plan";

/**
 * Organising the Library (library-plan.ts): every refusal, what goes with a delete, and where things may move.
 *
 *   Campaign (f1)            Old (f5)          Decks (f6)         top level
 *     Taverns (f2)             Deep (f7)         Deck A (own)       Loose (p3)
 *       Cozy (p1): Lute, Fire    Deeper (f8)                        Combat (p4, combat)
 *       Cellar (f3)                Deepest (f9)
 *         Vault (f4)
 *     Roads (p2): Wind
 */
const list = (id: string, name: string, folder: string | null, sounds: [string, string][], over: Partial<LibPlaylist> = {}): LibPlaylist => ({
  id, name, folder, own: false, combat: false, sounds: sounds.map(([sid, sname]) => ({ id: sid, name: sname, path: `${sid}.ogg`, playing: false })), ...over,
});
const world = (): LibWorld => ({
  folders: [
    { id: "f1", name: "Campaign", folder: null }, { id: "f2", name: "Taverns", folder: "f1" }, { id: "f3", name: "Cellar", folder: "f2" }, { id: "f4", name: "Vault", folder: "f3" },
    { id: "f5", name: "Old", folder: null }, { id: "f7", name: "Deep", folder: "f5" }, { id: "f8", name: "Deeper", folder: "f7" }, { id: "f9", name: "Deepest", folder: "f8" },
    { id: "f6", name: "Decks", folder: null },
  ],
  playlists: [
    list("p1", "Cozy", "f2", [["s1", "Lute"], ["s2", "Fire"]]),
    list("p2", "Roads", "f1", [["s3", "Wind"]]),
    list("p3", "Loose", null, []),
    list("p4", "Music Deck – Combat", null, [["s4", "Drums"]], { combat: true }),
    list("own", "Music Deck – A", "f6", [["s9", "On deck"]], { own: true }),
  ],
});
const uses = (over: Partial<LibUses> = {}): LibUses => ({ battle: "", general: "", generalFree: true, generalLayers: [], randomPads: [], ...over });
const playing = (w: LibWorld, playlist: string, sound: string): LibWorld => {
  w.playlists.find(p => p.id === playlist)!.sounds.find(s => s.id === sound)!.playing = true;
  return w;
};

describe("folders", () => {
  it("knows how deep a folder is, how many levels it takes, and where it sits", () => {
    const w = world();
    expect([null, "f1", "f2", "f4"].map(id => depthOf(w, id))).toEqual([0, 1, 2, 4]);
    expect(["f1", "f2", "f4", "f6"].map(id => heightOf(w, id))).toEqual([4, 3, 1, 1]);
    expect(pathLabel(w, "f3")).toBe("Campaign / Taverns / Cellar");
    expect(pathLabel(w, null)).toBe("");
  });

  it("a folder chain that loops ends instead of running on", () => {
    const w: LibWorld = { folders: [{ id: "a", name: "A", folder: "b" }, { id: "b", name: "B", folder: "a" }], playlists: [] };
    expect(depthOf(w, "a")).toBe(2);
    expect(heightOf(w, "a")).toBeGreaterThan(0);
  });
});

describe("rows", () => {
  it("reads a folder or playlist from its node id, and nothing from the top or a Files folder", () => {
    expect(targetOfNode("folder:f1")).toEqual({ type: "folder", id: "f1" });
    expect(targetOfNode("playlist:p1")).toEqual({ type: "playlist", id: "p1" });
    for (const node of ["", "playlists:", "files:", "files:Taverns/Cozy", "folder:", "track:p1:s1"]) expect(targetOfNode(node)).toBeNull();
  });

  it("keys each row apart, a track by its playlist too", () => {
    expect(rowKey({ type: "folder", id: "f1" })).toBe("folder:f1");
    expect(rowKey({ type: "playlist", id: "p1" })).toBe("playlist:p1");
    expect(rowKey({ type: "track", playlist: "p1", id: "s1" })).toBe("track:p1:s1");
  });
});

describe("renamePlan", () => {
  it("renames a track, a playlist and a folder, trimmed", () => {
    expect(renamePlan(world(), { type: "track", playlist: "p1", id: "s1" }, "  Harp ", uses())).toMatchObject({ kind: "rename", from: "Lute", to: "Harp", pinGeneral: false });
    expect(renamePlan(world(), { type: "playlist", id: "p1" }, "Warm", uses())).toMatchObject({ kind: "rename", from: "Cozy", to: "Warm" });
    expect(renamePlan(world(), { type: "folder", id: "f2" }, "Inns", uses())).toMatchObject({ kind: "rename", from: "Taverns", to: "Inns" });
  });

  it("does nothing for the same name, and refuses an empty one or something gone", () => {
    expect(renamePlan(world(), { type: "playlist", id: "p1" }, "Cozy ", uses())).toEqual({ kind: "none" });
    expect(renamePlan(world(), { type: "playlist", id: "p1" }, "   ", uses())).toEqual({ kind: "refuse", reason: LIB_NO_NAME });
    expect(renamePlan(world(), { type: "playlist", id: "nope" }, "X", uses())).toEqual({ kind: "refuse", reason: LIB_GONE });
    expect(renamePlan(world(), { type: "track", playlist: "p1", id: "nope" }, "X", uses())).toEqual({ kind: "refuse", reason: LIB_GONE });
  });

  it("leaves Music Deck's own playlists and the Combat playlist's name alone, but renames a Combat track", () => {
    expect(renamePlan(world(), { type: "playlist", id: "own" }, "X", uses())).toEqual({ kind: "refuse", reason: LIB_OWN });
    expect(renamePlan(world(), { type: "track", playlist: "own", id: "s9" }, "X", uses())).toEqual({ kind: "refuse", reason: LIB_OWN });
    expect(renamePlan(world(), { type: "playlist", id: "p4" }, "X", uses())).toEqual({ kind: "refuse", reason: LIB_COMBAT_RENAME });
    expect(renamePlan(world(), { type: "track", playlist: "p4", id: "s4" }, "Toms", uses())).toMatchObject({ kind: "rename", to: "Toms" });
  });

  it("pins General first when it follows the node only by its name", () => {
    const byName = uses({ general: "playlist:p1", generalFree: true });
    expect(renamePlan(world(), { type: "playlist", id: "p1" }, "Warm", byName)).toMatchObject({ pinGeneral: true });
    expect(renamePlan(world(), { type: "playlist", id: "p2" }, "Warm", byName)).toMatchObject({ pinGeneral: false });
    // A stored choice follows the id, so the name is free to change. A track's name never matters.
    expect(renamePlan(world(), { type: "playlist", id: "p1" }, "Warm", uses({ general: "playlist:p1", generalFree: false }))).toMatchObject({ pinGeneral: false });
    expect(renamePlan(world(), { type: "track", playlist: "p1", id: "s1" }, "Harp", byName)).toMatchObject({ pinGeneral: false });
  });

  it("says so when a new name makes General follow it", () => {
    const plan = renamePlan(world(), { type: "playlist", id: "p1" }, "ambience", uses());
    expect(plan).toMatchObject({ kind: "rename", note: expect.stringContaining("2 tracks") });
    expect(renamePlan(world(), { type: "playlist", id: "p1" }, "Ambience", uses({ generalFree: false }))).not.toHaveProperty("note");
    expect(renamePlan(world(), { type: "playlist", id: "p1" }, "Ambience", uses({ general: "playlist:p2" }))).not.toHaveProperty("note");
  });

  it("says so when a playlist named Ambience takes General from a folder of that name", () => {
    // With nothing chosen, General follows the playlist by that name before the folder.
    const following = uses({ general: "folder:f5" });
    expect(renamePlan(world(), { type: "playlist", id: "p1" }, "Ambience", following)).toMatchObject({ note: expect.stringContaining("2 tracks") });
    expect(renamePlan(world(), { type: "folder", id: "f1" }, "Ambience", following)).not.toHaveProperty("note");
  });
});

describe("createPlan", () => {
  it("makes a folder or a playlist where you are", () => {
    expect(createPlan(world(), "folder", null)).toEqual({ kind: "create", what: "folder", parent: null, name: "New folder" });
    expect(createPlan(world(), "playlist", "f4")).toEqual({ kind: "create", what: "playlist", parent: "f4", name: "New playlist" });
  });

  it("stops a folder at Foundry's four levels, and a playlist nowhere", () => {
    expect(FOLDER_MAX_DEPTH).toBe(4);
    expect(createPlan(world(), "folder", "f3")).toMatchObject({ kind: "create" });
    expect(createPlan(world(), "folder", "f4")).toEqual({ kind: "refuse", reason: LIB_DEPTH });
    expect(createPlan(world(), "folder", "gone")).toEqual({ kind: "refuse", reason: LIB_GONE });
  });
});

describe("moveTargets", () => {
  it("a track goes to any other playlist of yours, never to Music Deck's own", () => {
    expect(moveTargets(world(), { type: "track", playlist: "p1", id: "s1" })).toEqual([
      { id: "p2", label: "Campaign / Roads" }, { id: "p3", label: "Loose" }, { id: "p4", label: "Music Deck – Combat" },
    ]);
  });

  it("a playlist goes into any other folder, or to the top level when it isn't there", () => {
    const ids = (t: Parameters<typeof moveTargets>[1]) => moveTargets(world(), t).map(x => x.id);
    expect(ids({ type: "playlist", id: "p1" })).toEqual([null, "f1", "f3", "f4", "f6", "f5", "f7", "f8", "f9"]);
    expect(ids({ type: "playlist", id: "p1" })).not.toContain("f2");
    expect(ids({ type: "playlist", id: "p3" })).not.toContain(null);
    expect(moveTargets(world(), { type: "playlist", id: "p1" })[0]).toEqual({ id: null, label: TOP_LEVEL });
  });

  it("a folder never goes into itself or under itself, or deeper than four levels", () => {
    const ids = moveTargets(world(), { type: "folder", id: "f2" }).map(x => x.id);
    // Taverns takes three levels (Taverns, Cellar, Vault), so it fits only at the top level or one level down.
    expect(ids).toEqual([null, "f6", "f5"]);
    expect(moveTargets(world(), { type: "folder", id: "f4" }).map(x => x.id)).toEqual([null, "f1", "f2", "f6", "f5", "f7", "f8"]);
  });
});

describe("movePlan", () => {
  it("moves a track to another playlist, with both names for the notice", () => {
    expect(movePlan(world(), { type: "track", playlist: "p1", id: "s1" }, "p3", uses())).toEqual({
      kind: "move", target: { type: "track", playlist: "p1", id: "s1" }, name: "Lute", from: "p1", to: "p3", fromLabel: "Cozy", toLabel: "Loose",
    });
  });

  it("refuses a playing track, Music Deck's own playlists and a playlist that has gone", () => {
    expect(movePlan(playing(world(), "p1", "s1"), { type: "track", playlist: "p1", id: "s1" }, "p3", uses())).toEqual({ kind: "refuse", reason: libPlaying("Lute") });
    expect(movePlan(world(), { type: "track", playlist: "p1", id: "s1" }, "own", uses())).toEqual({ kind: "refuse", reason: LIB_OWN });
    expect(movePlan(world(), { type: "track", playlist: "own", id: "s9" }, "p3", uses())).toEqual({ kind: "refuse", reason: LIB_OWN });
    expect(movePlan(world(), { type: "track", playlist: "p1", id: "s1" }, "gone", uses())).toEqual({ kind: "refuse", reason: LIB_GONE });
    expect(movePlan(world(), { type: "track", playlist: "p1", id: "s1" }, "p1", uses())).toEqual({ kind: "none" });
  });

  it("moves a playlist or a folder into a folder, or to the top level", () => {
    expect(movePlan(world(), { type: "playlist", id: "p1" }, null, uses())).toMatchObject({ kind: "move", from: "f2", to: null, fromLabel: "Campaign / Taverns", toLabel: TOP_LEVEL });
    expect(movePlan(world(), { type: "folder", id: "f4" }, "f5", uses())).toMatchObject({ kind: "move", from: "f3", to: "f5", toLabel: "Old" });
    expect(movePlan(world(), { type: "playlist", id: "p1" }, "f2", uses())).toEqual({ kind: "none" });
    expect(movePlan(world(), { type: "playlist", id: "own" }, null, uses())).toEqual({ kind: "refuse", reason: LIB_OWN });
    expect(movePlan(world(), { type: "playlist", id: "p1" }, "gone", uses())).toEqual({ kind: "refuse", reason: LIB_GONE });
  });

  it("checks a folder's depth itself, as Foundry's server doesn't on a move", () => {
    expect(movePlan(world(), { type: "folder", id: "f2" }, "f2", uses())).toEqual({ kind: "refuse", reason: LIB_INSIDE_ITSELF });
    expect(movePlan(world(), { type: "folder", id: "f2" }, "f4", uses())).toEqual({ kind: "refuse", reason: LIB_INSIDE_ITSELF });
    expect(movePlan(world(), { type: "folder", id: "f2" }, "f7", uses())).toEqual({ kind: "refuse", reason: LIB_DEPTH });
    expect(movePlan(world(), { type: "folder", id: "f2" }, "f5", uses())).toMatchObject({ kind: "move" });
    expect(movePlan(world(), { type: "folder", id: "f4" }, "f9", uses())).toEqual({ kind: "refuse", reason: LIB_DEPTH });
  });

  it("says what a move does to General's layers", () => {
    const follows = uses({ general: "folder:f2", generalFree: false });
    expect(movePlan(world(), { type: "track", playlist: "p1", id: "s1" }, "p3", follows)).toMatchObject({ note: expect.stringContaining("1 General layer") });
    expect(movePlan(world(), { type: "track", playlist: "p2", id: "s3" }, "p1", follows)).toMatchObject({ note: expect.stringContaining("1 track becomes a General layer") });
    expect(movePlan(world(), { type: "playlist", id: "p1" }, null, follows)).toMatchObject({ note: expect.stringContaining("2 General layers") });
    expect(movePlan(world(), { type: "playlist", id: "p2" }, "f3", follows)).toMatchObject({ note: expect.stringContaining("1 track becomes") });
    // The followed folder itself moves, and everything in it still follows.
    expect(movePlan(world(), { type: "folder", id: "f2" }, null, follows)).not.toHaveProperty("note");
    expect(movePlan(world(), { type: "playlist", id: "p3" }, "f5", follows)).not.toHaveProperty("note");
  });
});

describe("deletePlan", () => {
  it("a track goes without a confirm, unless it's playing", () => {
    expect(deletePlan(world(), { type: "track", playlist: "p1", id: "s1" }, uses())).toEqual({
      kind: "delete", target: { type: "track", playlist: "p1", id: "s1" }, name: "Lute", counts: { folders: 0, playlists: 0, tracks: 1 }, warnings: [], confirm: false,
    });
    expect(deletePlan(playing(world(), "p1", "s1"), { type: "track", playlist: "p1", id: "s1" }, uses())).toEqual({ kind: "refuse", reason: libPlaying("Lute") });
    expect(deletePlan(world(), { type: "track", playlist: "own", id: "s9" }, uses())).toEqual({ kind: "refuse", reason: LIB_OWN });
    expect(deletePlan(world(), { type: "track", playlist: "p1", id: "nope" }, uses())).toEqual({ kind: "refuse", reason: LIB_GONE });
  });

  it("a playlist asks with its tracks counted, and an empty one asks too", () => {
    const plan = deletePlan(world(), { type: "playlist", id: "p1" }, uses());
    expect(plan).toMatchObject({ kind: "delete", counts: { folders: 0, playlists: 0, tracks: 2 }, confirm: true });
    expect(deleteQuestion(plan as any)).toBe("Delete the playlist “Cozy” with its 2 tracks?");
    const empty = deletePlan(world(), { type: "playlist", id: "p3" }, uses());
    expect(empty).toMatchObject({ kind: "delete", confirm: true });
    expect(deleteQuestion(empty as any)).toBe("Delete the playlist “Loose”?");
    expect(deletePlan(playing(world(), "p1", "s2"), { type: "playlist", id: "p1" }, uses())).toEqual({ kind: "refuse", reason: libPlayingIn("Cozy") });
  });

  it("never deletes Music Deck's own playlists or the Combat playlist", () => {
    expect(deletePlan(world(), { type: "playlist", id: "own" }, uses())).toEqual({ kind: "refuse", reason: LIB_OWN });
    expect(deletePlan(world(), { type: "playlist", id: "p4" }, uses())).toEqual({ kind: "refuse", reason: LIB_COMBAT_DELETE });
    expect(deletePlan(world(), { type: "track", playlist: "p4", id: "s4" }, uses())).toMatchObject({ kind: "delete" });
  });

  it("a folder takes everything under it, and is refused when Music Deck's own playlists are in there", () => {
    const plan = deletePlan(world(), { type: "folder", id: "f1" }, uses());
    expect(plan).toMatchObject({ kind: "delete", counts: { folders: 3, playlists: 2, tracks: 3 }, confirm: true });
    expect(deleteQuestion(plan as any)).toBe("Delete the folder “Campaign” with 3 folders, 2 playlists and 3 tracks?");
    // The Library hides Deck A's playlist, so "Decks" looks empty there. It isn't.
    expect(deletePlan(world(), { type: "folder", id: "f6" }, uses())).toEqual({ kind: "refuse", reason: LIB_OWN_INSIDE });
    const w = world();
    w.playlists.find(p => p.id === "own")!.folder = "f4";
    expect(deletePlan(w, { type: "folder", id: "f1" }, uses())).toEqual({ kind: "refuse", reason: LIB_OWN_INSIDE });
    w.playlists.find(p => p.id === "own")!.folder = null;
    w.playlists.find(p => p.id === "p4")!.folder = "f3";
    expect(deletePlan(w, { type: "folder", id: "f2" }, uses())).toEqual({ kind: "refuse", reason: LIB_COMBAT_INSIDE });
    expect(deletePlan(playing(world(), "p2", "s3"), { type: "folder", id: "f1" }, uses())).toEqual({ kind: "refuse", reason: libPlayingIn("Campaign") });
  });

  it("an empty folder asks too, with nothing to count", () => {
    const plan = deletePlan(world(), { type: "folder", id: "f9" }, uses());
    expect(plan).toMatchObject({ kind: "delete", counts: { folders: 0, playlists: 0, tracks: 0 }, warnings: [], confirm: true });
    expect(deleteQuestion(plan as any)).toBe("Delete the folder “Deepest”?");
  });

  it("warns about battle music, General and random pads anywhere under what goes", () => {
    const u = uses({
      battle: "playlist:p2", general: "folder:f2", generalFree: false, randomPads: ["playlist:p1", "folder:f5", "folder:f3"],
      generalLayers: [{ path: "s1.ogg", playing: true }, { path: "s2.ogg", playing: false }],
    });
    const folder = deletePlan(world(), { type: "folder", id: "f1" }, u);
    expect(folder).toMatchObject({ kind: "delete", confirm: true });
    expect((folder as any).warnings).toEqual([
      "This holds your battle music. Battle goes back to the Combat playlist.",
      "General follows this. 1 layer that isn't playing will go.",
      "2 random pads pick from this and will have nothing to play.",
    ]);
    // A playlist inside the folder General follows: only its own layers go.
    expect((deletePlan(world(), { type: "playlist", id: "p1" }, u) as any).warnings).toEqual([
      "General follows the folder this is in. 1 layer that isn't playing will go.",
      "1 random pad picks from this and will have nothing to play.",
    ]);
    // An empty playlist that something depends on still asks.
    expect(deletePlan(world(), { type: "playlist", id: "p3" }, uses({ battle: "playlist:p3" }))).toMatchObject({ confirm: true });
    expect((deletePlan(world(), { type: "folder", id: "f5" }, u) as any).warnings).toEqual(["1 random pad picks from this and will have nothing to play."]);
  });
});

describe("playlistFromFolderPlan", () => {
  it("takes each file once, and asks over a hundred", () => {
    expect(playlistFromFolderPlan(" Forest ", [{ name: "a", path: "a.ogg" }, { name: "a again", path: "a.ogg" }, { name: "b", path: "b.ogg" }])).toEqual({
      kind: "make", name: "Forest", tracks: [{ name: "a", path: "a.ogg" }, { name: "b", path: "b.ogg" }], confirm: false,
    });
    const many = Array.from({ length: 101 }, (_, i) => ({ name: `t${i}`, path: `t${i}.ogg` }));
    expect(playlistFromFolderPlan("Big", many)).toMatchObject({ kind: "make", confirm: true });
    expect(playlistFromFolderPlan("Empty", [])).toEqual({ kind: "refuse", reason: LIB_NO_FILES });
  });
});
