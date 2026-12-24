import { describe, expect, it } from "vitest";
import { filesTree, findNode, playlistsTree, searchUnder, trail, tracksUnder } from "../src/library-tree";

const files = [
  { path: "music/battle/drums.ogg", name: "drums" },
  { path: "music/battle/boss/final.ogg", name: "final" },
  { path: "music/tavern.ogg", name: "tavern" },
];

describe("filesTree", () => {
  const root = filesTree(files);
  it("nests folders, folders before tracks, counting every track below", () => {
    expect(root.children.map(c => c.name)).toEqual(["battle", "tavern"]);
    const battle = findNode(root, "files:battle")!;
    expect(battle.count).toBe(2);
    expect(battle.children.map(c => c.name)).toEqual(["boss", "drums"]);
  });
  it("gives a breadcrumb trail from the root", () => {
    expect(trail(root, "files:battle/boss").map(n => n.name)).toEqual(["Files", "battle", "boss"]);
  });
});

describe("playlistsTree", () => {
  const root = playlistsTree(
    [{ id: "f1", name: "Campaign", folder: null, sort: 0 }, { id: "f2", name: "Taverns", folder: "f1", sort: 0 }],
    [
      { id: "p1", name: "Cozy", folder: "f2", sort: 0, sounds: [{ name: "Lute", path: "a.ogg", sort: 1 }, { name: "Fire", path: "b.ogg", sort: 0 }] },
      { id: "p2", name: "Loose", folder: null, sort: 0, sounds: [{ name: "Wind", path: "c.ogg", sort: 0 }] },
    ],
  );
  it("a playlist's track carries its sound's id, its playlist's and whether it plays; a bare one doesn't", () => {
    const tree = playlistsTree([], [{ id: "p9", name: "Inn", folder: null, sort: 0, sounds: [
      { id: "s1", name: "Lute", path: "a.ogg", sort: 0, playing: true }, { id: "s2", name: "Fire", path: "b.ogg", sort: 1 }, { name: "Old", path: "c.ogg", sort: 2 },
    ] }]);
    expect(tracksUnder(tree)).toEqual([
      { kind: "track", name: "Lute", path: "a.ogg", where: "Inn", id: "s1", playlist: "p9", playing: true },
      { kind: "track", name: "Fire", path: "b.ogg", where: "Inn", id: "s2", playlist: "p9" },
      { kind: "track", name: "Old", path: "c.ogg", where: "Inn" },
    ]);
  });

  it("mirrors folders, then playlists, then their tracks in sort order", () => {
    expect(root.children.map(c => `${c.kind}:${c.name}`)).toEqual(["folder:Campaign", "playlist:Loose"]);
    const cozy = findNode(root, "playlist:p1")!;
    expect(cozy.children.map(c => c.name)).toEqual(["Fire", "Lute"]);
    expect(trail(root, "playlist:p1").map(n => n.name)).toEqual(["Playlists", "Campaign", "Taverns", "Cozy"]);
  });
  it("lists every track below a node, and searches below it", () => {
    expect(tracksUnder(findNode(root, "folder:f1")!).map(t => t.name)).toEqual(["Fire", "Lute"]);
    expect(searchUnder(root, "wind").map(t => t.where)).toEqual(["Loose"]);
    expect(searchUnder(findNode(root, "folder:f1")!, "wind")).toEqual([]);
  });
  it("ignores case and accents, and lists what it finds by name", () => {
    const files = filesTree(["b/Bj\u00f6rk", "a/bjo\u0308rk two", "a/Aria"].map(p => ({ path: `music/${p}.mp3`, name: p.split("/")[1] })));
    expect(searchUnder(files, "BJ\u00d6RK").map(t => t.path)).toEqual(["music/b/Bj\u00f6rk.mp3", "music/a/bjo\u0308rk two.mp3"]);
    for (const typed of ["bjo\u0308rk", "bjork"]) expect(searchUnder(files, typed)).toHaveLength(2);
    expect(searchUnder(root, "COZY").map(t => t.name)).toEqual(["Fire", "Lute"]);
  });
  it("searches in what the caller adds too, a word here and a word there", () => {
    const more = (t: { path: string }) => (t.path === "a.ogg" ? "Bardify Sad" : "");
    expect(searchUnder(root, "sad lute", more).map(t => t.name)).toEqual(["Lute"]);
    expect(searchUnder(root, "sad fire", more)).toEqual([]);
  });
});
