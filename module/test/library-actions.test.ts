import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Organising the Library from the Builder (ui/library-actions.ts): who may, what is asked first, what the GM is
 * told, and the words each change leaves in the history. The plan and the writes have their own tests.
 */
const fake = vi.hoisted(() => ({
  log: [] as string[],
  gm: true,
  confirm: true,
  asked: [] as { title: string; content: string }[],
  battle: "",
  general: "",
  generalChoice: "",
  pads: [] as string[],
  writerThrows: null as null | Error,
  files: [] as { name: string; path: string }[],
}));

const edit = (name: string) => ({
  undo: async () => { fake.log.push(`undo ${name}`); },
  redo: async () => { fake.log.push(`redo ${name}`); },
});
const sound = (id: string, name: string, playing = false) => ({ id, name, path: `${name.toLowerCase()}.ogg`, playing });

vi.mock("../src/library-edit", () => ({
  // Campaign { Cozy[Lute, Fire] }, Roads[Wind], Deck A (Music Deck's own)
  readWorld: () => ({
    folders: [{ id: "f1", name: "Campaign", folder: null }],
    playlists: [
      { id: "p1", name: "Cozy", folder: "f1", own: false, combat: false, sounds: [sound("s1", "Lute"), sound("s2", "Fire")] },
      { id: "p2", name: "Roads", folder: null, own: false, combat: false, sounds: [sound("s3", "Wind")] },
      { id: "deckA", name: "Music Deck – A", folder: null, own: true, combat: false, sounds: [] },
    ],
  }),
  renameNode: async (_t: unknown, to: string, pin: boolean) => { fake.log.push(`rename ${to}${pin ? " pinned" : ""}`); return edit("rename"); },
  makeNode: async (kind: string, parent: string | null, name: string) => { fake.log.push(`make ${kind} ${name} in ${parent}`); return { id: "new1", edit: edit("make") }; },
  makePlaylist: async (name: string, tracks: unknown[]) => { fake.log.push(`playlist ${name} of ${tracks.length}`); return { id: "new2", edit: edit("playlist") }; },
  moveNode: async (_t: unknown, dest: string | null) => {
    if (fake.writerThrows) throw fake.writerThrows;
    fake.log.push(`move to ${dest}`);
    return edit("move");
  },
  deleteNode: async () => {
    if (fake.writerThrows) throw fake.writerThrows;
    fake.log.push("delete");
    return edit("delete");
  },
}));
vi.mock("../src/combat", () => ({ battleSource: () => fake.battle }));
vi.mock("../src/general", () => ({
  generalSource: () => fake.general, generalChoice: () => fake.generalChoice, followsFolder: () => true,
  generalLayers: () => [{ path: "lute.ogg", playing: false }, { path: "fire.ogg", playing: true }],
}));
vi.mock("../src/layers", () => ({ randomPadSources: () => fake.pads }));
vi.mock("../src/library-sources", () => ({
  nodeFor: (id: string) => (id === "files:Forest" ? { kind: "folder", id, name: "Forest", count: fake.files.length, children: fake.files.map(f => ({ kind: "track", where: "Forest", ...f })) } : undefined),
}));
vi.mock("../src/ui/shared", async () => {
  const { History } = await import("../src/history");
  return {
    history: new History(),
    activeGMOnly: (what: string) => fake.gm || (fake.log.push(`not the GM: ${what}`), false),
  };
});

const warn = vi.fn(), info = vi.fn();
(globalThis as any).ui = { notifications: { warn, info } };
(globalThis as any).foundry = {
  utils: { escapeHTML: (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;") },
  applications: { api: { DialogV2: { confirm: async ({ window, content }: any) => { fake.asked.push({ title: window.title, content }); return fake.confirm; } } } },
};

import { StepDropped, StepRefused } from "../src/history";
import { LIB_NO_NAME, LIB_OWN } from "../src/library-plan";
import { deleteFromLibrary, libraryUses, moveInLibrary, newInLibrary, playlistFromFolder, renameInLibrary } from "../src/ui/library-actions";
import { history } from "../src/ui/shared";

const lute = { type: "track", playlist: "p1", id: "s1" } as const;
const cozy = { type: "playlist", id: "p1" } as const;
const last = () => [history.nextUndo?.done, history.nextUndo?.undone];

beforeEach(async () => {
  while (history.canUndo) await history.undo();
  Object.assign(fake, { log: [], gm: true, confirm: true, asked: [], battle: "", general: "", generalChoice: "", pads: [], writerThrows: null, files: [] });
  warn.mockClear();
  info.mockClear();
});

describe("who may", () => {
  it("leaves everything to the active GM", async () => {
    fake.gm = false;
    expect(await renameInLibrary(cozy, "Warm")).toBe(false);
    expect(await newInLibrary("folder", null)).toBeNull();
    expect(await moveInLibrary(lute, "p2")).toBe(false);
    expect(await deleteFromLibrary(lute)).toBe(false);
    expect(await playlistFromFolder("files:Forest")).toBeNull();
    expect(fake.log).toEqual(Array(5).fill("not the GM: change the Library"));
    expect(history.canUndo).toBe(false);
  });
});

describe("libraryUses", () => {
  it("reads the battle music, what General follows and its layers, and the random pads", () => {
    Object.assign(fake, { battle: "playlist:p1", general: "folder:f1", generalChoice: "folder:f1", pads: ["playlist:p2"] });
    expect(libraryUses()).toEqual({
      battle: "playlist:p1", general: "folder:f1", generalFree: false, randomPads: ["playlist:p2"],
      generalLayers: [{ path: "lute.ogg", playing: false }, { path: "fire.ogg", playing: true }],
    });
    Object.assign(fake, { general: "", generalChoice: "" });
    expect(libraryUses()).toMatchObject({ general: "", generalFree: true, generalLayers: [] });
  });
});

describe("renameInLibrary", () => {
  it("renames and records it in words", async () => {
    expect(await renameInLibrary(cozy, "  Warm ")).toBe(true);
    expect(fake.log).toEqual(["rename Warm"]);
    expect(last()).toEqual(["Renamed “Cozy” to “Warm”", "Renamed “Warm” back to “Cozy”"]);
  });

  it("does nothing for the same name, and says why an empty one or one of Music Deck's own is refused", async () => {
    expect(await renameInLibrary(cozy, "Cozy")).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    expect(await renameInLibrary(cozy, "   ")).toBe(false);
    expect(warn).toHaveBeenLastCalledWith(LIB_NO_NAME);
    expect(await renameInLibrary({ type: "playlist", id: "deckA" }, "Mine")).toBe(false);
    expect(warn).toHaveBeenLastCalledWith(LIB_OWN);
    expect(fake.log).toEqual([]);
    expect(history.canUndo).toBe(false);
  });

  it("pins General first when it follows this by the name Ambience, and says when a new name makes General follow it", async () => {
    Object.assign(fake, { general: "playlist:p1", generalChoice: "" });
    await renameInLibrary(cozy, "Warm");
    expect(fake.log).toEqual(["rename Warm pinned"]);
    Object.assign(fake, { general: "", generalChoice: "" });
    await renameInLibrary({ type: "playlist", id: "p2" }, "Ambience");
    expect(info).toHaveBeenLastCalledWith("Music Deck: General follows whatever is named “Ambience”, so it follows this now: 1 track.");
  });
});

describe("newInLibrary", () => {
  it("makes a folder or playlist where asked and hands it back to be named", async () => {
    expect(await newInLibrary("folder", "f1")).toEqual({ type: "folder", id: "new1" });
    expect(last()).toEqual(["Made the folder “New folder”", "Took the folder “New folder” away"]);
    expect(await newInLibrary("playlist", null)).toEqual({ type: "playlist", id: "new1" });
    expect(last()).toEqual(["Made the playlist “New playlist”", "Took the playlist “New playlist” away"]);
    expect(fake.log).toEqual(["make folder New folder in f1", "make playlist New playlist in null"]);
  });
});

describe("moveInLibrary", () => {
  it("moves a track to another playlist, and a playlist to the top level, in words", async () => {
    expect(await moveInLibrary(lute, "p2")).toBe(true);
    expect(last()).toEqual(["Moved “Lute” to “Roads”", "Moved “Lute” back to “Cozy”"]);
    expect(await moveInLibrary(cozy, null)).toBe(true);
    expect(last()).toEqual(["Moved “Cozy” to the top level", "Moved “Cozy” back to “Campaign”"]);
    expect(fake.log).toEqual(["move to p2", "move to null"]);
  });

  it("does nothing when it's there already, and tells the GM what the writer refused", async () => {
    expect(await moveInLibrary(cozy, "f1")).toBe(false);
    fake.writerThrows = new StepRefused("it's playing. Stop it first.");
    expect(await moveInLibrary(lute, "p2")).toBe(false);
    expect(warn).toHaveBeenLastCalledWith("Music Deck couldn't move “Lute”: it's playing. Stop it first.");
    expect(history.canUndo).toBe(false);
    fake.writerThrows = new Error("the server fell over");
    await expect(moveInLibrary(lute, "p2")).rejects.toThrow("the server fell over");
  });

  it("says when a move changes what General plays", async () => {
    Object.assign(fake, { general: "playlist:p2", generalChoice: "playlist:p2" });
    await moveInLibrary(lute, "p2");
    expect(info).toHaveBeenLastCalledWith("Music Deck: General follows where it went: 1 track becomes a General layer.");
  });
});

describe("deleteFromLibrary", () => {
  it("deletes a track at once, with no question", async () => {
    expect(await deleteFromLibrary(lute)).toBe(true);
    expect(fake.asked).toEqual([]);
    expect(last()).toEqual(["Deleted “Lute” from “Cozy”", "Put “Lute” back in “Cozy”"]);
  });

  it("asks before a playlist or a folder goes, with what goes too, what depends on it, and how long undo lasts", async () => {
    Object.assign(fake, { battle: "playlist:p1", general: "folder:f1", generalChoice: "folder:f1", pads: ["playlist:p1", "folder:f1"] });
    expect(await deleteFromLibrary({ type: "folder", id: "f1" })).toBe(true);
    expect(fake.asked).toEqual([{
      title: "Delete folder",
      content: "<p>Delete the folder “Campaign” with 1 playlist and 2 tracks?</p>"
        + "<p>This holds your battle music. Battle goes back to the Combat playlist.</p>"
        + "<p>General follows this. 1 layer that isn't playing will go.</p>"
        + "<p>2 random pads pick from this and will have nothing to play.</p>"
        + "<p>Undo puts it back, until you reload Foundry or make 25 more changes.</p>",
    }]);
    expect(last()).toEqual(["Deleted the folder “Campaign”", "Put the folder “Campaign” back"]);
    await deleteFromLibrary(cozy);
    expect(fake.asked[1].title).toBe("Delete playlist");
    expect(last()).toEqual(["Deleted the playlist “Cozy”", "Put the playlist “Cozy” back"]);
  });

  it("deletes nothing when the GM says no, or when it's refused", async () => {
    fake.confirm = false;
    expect(await deleteFromLibrary(cozy)).toBe(false);
    expect(await deleteFromLibrary({ type: "playlist", id: "deckA" })).toBe(false);
    expect(warn).toHaveBeenLastCalledWith(LIB_OWN);
    expect(fake.log).toEqual([]);
    expect(history.canUndo).toBe(false);
  });

  it("tells the GM when it changed or began playing while the question was open", async () => {
    fake.writerThrows = new StepDropped("it was changed or deleted since.");
    expect(await deleteFromLibrary(cozy)).toBe(false);
    expect(warn).toHaveBeenLastCalledWith("Music Deck couldn't delete “Cozy”: it was changed or deleted since.");
  });
});

describe("playlistFromFolder", () => {
  it("makes a playlist named after a Files folder from its files, and says where it is", async () => {
    fake.files = [{ name: "Birds", path: "music/Forest/birds.ogg" }, { name: "Stream", path: "music/Forest/stream.ogg" }];
    expect(await playlistFromFolder("files:Forest")).toEqual({ type: "playlist", id: "new2" });
    expect(fake.log).toEqual(["playlist Forest of 2"]);
    expect(fake.asked).toEqual([]);
    expect(last()).toEqual(["Made the playlist “Forest” from 2 files", "Took the playlist “Forest” away"]);
    expect(info).toHaveBeenLastCalledWith("Music Deck: made the playlist “Forest” from 2 files. It's at the top level of Playlists.");
  });

  it("asks first above a hundred files, and makes nothing from an empty or missing folder", async () => {
    fake.files = Array.from({ length: 101 }, (_, i) => ({ name: `T${i}`, path: `music/Forest/t${i}.ogg` }));
    fake.confirm = false;
    expect(await playlistFromFolder("files:Forest")).toBeNull();
    expect(fake.asked).toEqual([{ title: "Make a playlist", content: "<p>Make the playlist “Forest” from all 101 files?</p>" }]);
    fake.files = [];
    expect(await playlistFromFolder("files:Forest")).toBeNull();
    expect(await playlistFromFolder("files:Gone")).toBeNull();
    expect(await playlistFromFolder("playlist:p1")).toBeNull();
    expect(fake.log).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(3);
  });
});
