import { describe, expect, it } from "vitest";
import {
  MOODS, applyEdit, cleanInfo, cleanList, cleanText, emptyInfoFile, infoKey, isNoEdit, parseInfoFile, sameInfo, summarize, vocabularyOf, withEntries, type InfoFile,
} from "../src/track-info";

const NONE = { artists: [], moods: [], tags: [] };
const file = (tracks: InfoFile["tracks"]): InfoFile => ({ version: 1, tracks });

describe("infoKey", () => {
  it("gives one key to a path however Foundry encoded it", () => {
    const key = "music/Vibe Music/D&D #1.mp3";
    for (const path of [key, "music/Vibe%20Music/D&D%20%231.mp3", "music/Vibe%20Music/D%26D%20%231.mp3", `/${key}`]) expect(infoKey(path)).toBe(key);
  });
  it("keeps a % that isn't a code, and decodes the other parts of the path", () => {
    expect(infoKey("music/My%20Mix/100% Epic.mp3")).toBe("music/My Mix/100% Epic.mp3");
  });
  it("gives one key to a Hebrew name, and to an accent stored as one letter or two", () => {
    expect(infoKey(`music/${encodeURIComponent("יער")}.mp3`)).toBe("music/יער.mp3");
    expect(infoKey("music/Cafe\u0301.mp3")).toBe(infoKey("music/Caf\u00e9.mp3"));
  });
  it("gives a missing path an empty key", () => expect(infoKey(null)).toBe(""));
});

describe("cleaning", () => {
  it("tidies spaces, and drops what is empty or not text", () => {
    expect(cleanText("  Travis   Savoie ")).toBe("Travis Savoie");
    expect(cleanText("   ")).toBeUndefined();
    expect(cleanText(5)).toBeUndefined();
    expect(cleanText("x".repeat(500), 200)).toHaveLength(200);
    // The cut never splits a character, and one accent has one form.
    expect(cleanText("xx\u{1F3B5}", 3)).toBe("xx\u{1F3B5}");
    expect(cleanList(["Caf\u00e9", "Cafe\u0301"])).toEqual(["Caf\u00e9"]);
  });
  it("lists each value once, whatever its case", () => {
    expect(cleanList(["Sad", "sad ", "", 3, "Dark"])).toEqual(["Sad", "Dark"]);
    expect(cleanList("Sad")).toEqual([]);
  });
  it("keeps fields it doesn't know, and drops an entry that says nothing", () => {
    expect(cleanInfo({ artist: "", moods: [], rating: 5 })).toEqual({ rating: 5 });
    expect(cleanInfo({ artist: " ", tags: [], size: 10 })).toBeUndefined();
    expect(cleanInfo("Bardify")).toBeUndefined();
  });
});

describe("parseInfoFile", () => {
  it("reads a file, and keeps what a later version may have added", () => {
    const text = JSON.stringify({ version: 1, note: "mine", tracks: { "a.mp3": { artist: "Bardify", bpm: 90 } } });
    expect(parseInfoFile(text)).toEqual({ file: { version: 1, note: "mine", tracks: { "a.mp3": { artist: "Bardify", bpm: 90 } } }, readOnly: false });
  });
  it("is read-only when a newer version wrote it", () => {
    const tracks = { "a.mp3": { artist: ["A", "B"], moods: ["Sad"] }, "b.mp3": { artist: "X" } };
    expect(parseInfoFile(JSON.stringify({ version: 2, tracks }))).toEqual({ file: { version: 2, tracks: { "a.mp3": { moods: ["Sad"] }, "b.mp3": { artist: "X" } } }, readOnly: true });
  });
  it("keeps every entry whole, however long its link and whatever its key", () => {
    const tracks = `{"a.mp3":{"source":"https://example.com/${"x".repeat(3000)}"},"__proto__":{"artist":"A"}}`;
    expect(JSON.stringify(parseInfoFile(`{"version":1,"tracks":${tracks}}`)?.file.tracks)).toBe(tracks);
  });
  it("refuses a file with an entry it can't read, so a save can't drop it", () => {
    for (const entry of [`"note"`, `{"artist":["A","B"]}`, `{"source":5}`, `{"moods":"Sad"}`, `{"tags":["inn",5]}`]) {
      expect(parseInfoFile(`{"version":1,"tracks":{"a.mp3":{"artist":"A"},"b.mp3":${entry}}}`)).toBeNull();
    }
  });
  it("refuses what isn't a track info file", () => {
    for (const text of ["", "{", "[]", "null", "{}", `{"version":1}`, `{"version":1,"tracks":[]}`]) expect(parseInfoFile(text)).toBeNull();
  });
});

describe("applyEdit", () => {
  const info = { artist: "Bardify", source: "https://example.com", moods: ["Sad"], tags: ["city"], size: 9, bpm: 90 };
  it("changes only the fields the edit names", () => {
    expect(applyEdit(info, { artist: "Other" }, NONE)).toEqual({ ...info, artist: "Other" });
    expect(applyEdit(info, { addMoods: ["Dark"], removeTags: ["CITY"] }, NONE)).toEqual({ artist: "Bardify", source: "https://example.com", moods: ["Sad", "Dark"], size: 9, bpm: 90 });
  });
  it("sets a source, takes moods away, and adds tags", () => {
    expect(applyEdit(info, { source: "https://example.org", removeMoods: ["sad"], addTags: ["inn"] }, NONE)).toEqual({ artist: "Bardify", source: "https://example.org", tags: ["city", "inn"], size: 9, bpm: 90 });
  });
  it("cuts what's typed, with far more room for a link", () => {
    const long = "x".repeat(3000);
    const edited = applyEdit(undefined, { artist: long, source: long, addTags: [long] }, NONE)!;
    expect([edited.artist!.length, edited.source!.length, edited.tags![0].length]).toEqual([200, 2000, 200]);
  });
  it("empties a field with null", () => {
    expect(applyEdit(info, { artist: null }, NONE)).not.toHaveProperty("artist");
    expect(applyEdit(info, { source: null }, NONE)).not.toHaveProperty("source");
  });
  it("uses the spelling already in use", () => {
    expect(applyEdit(undefined, { artist: "bardify", addMoods: ["sad"], addTags: ["TAVERN"] }, { artists: ["Bardify"], moods: ["Sad"], tags: ["tavern"] })).toEqual({ artist: "Bardify", moods: ["Sad"], tags: ["tavern"] });
  });
  it("is undefined once nothing is left", () => {
    expect(applyEdit({ artist: "Bardify", size: 9 }, { artist: null }, NONE)).toBeUndefined();
  });
  it("knows an edit that changes nothing", () => {
    expect(isNoEdit({ addMoods: [], removeTags: [] })).toBe(true);
    expect(isNoEdit({ artist: null })).toBe(false);
    expect(isNoEdit({ removeMoods: ["Sad"] })).toBe(false);
  });
});

describe("the file", () => {
  it("puts entries in and takes them out, and leaves the rest and the old copy alone", () => {
    const before = { ...file({ a: { artist: "A" }, b: { artist: "B" } }), note: "mine" };
    const after = withEntries(before, new Map([["a", undefined], ["c", { artist: "C" }]]));
    expect(after).toEqual({ version: 1, note: "mine", tracks: { b: { artist: "B" }, c: { artist: "C" } } });
    expect(Object.keys(before.tracks)).toEqual(["a", "b"]);
  });
  it("compares the four fields only", () => {
    expect(sameInfo({ artist: "A", size: 1 }, { artist: "A", size: 2 })).toBe(true);
    for (const field of [{ artist: "A" }, { source: "A" }, { moods: ["A"] }, { tags: ["A"] }]) expect(sameInfo(field, {})).toBe(false);
    expect(sameInfo(undefined, {})).toBe(true);
  });
  it("lists the values in use, moods starting with Music Deck's own", () => {
    const v = vocabularyOf(file({ a: { artist: "Zed", moods: ["sad", "Wistful"], tags: ["inn"] }, b: { artist: "Bardify", tags: ["Inn", "city"] } }));
    expect(v).toEqual({ artists: ["Bardify", "Zed"], moods: [...MOODS, "Wistful"], tags: ["city", "inn"] });
    expect(vocabularyOf(emptyInfoFile()).moods).toEqual([...MOODS]);
  });
  it("has no Calm or Tense mood, which name a deck's queues", () => {
    expect(MOODS.map(m => m.toLowerCase())).not.toEqual(expect.arrayContaining(["calm"]));
    expect(MOODS.map(m => m.toLowerCase())).not.toEqual(expect.arrayContaining(["tense"]));
  });
});

describe("summarize", () => {
  const known = { artists: [], moods: ["Sad", "Dark"], tags: ["city", "inn"] };
  it("shows one track's own values", () => {
    expect(summarize([{ artist: "Bardify", moods: ["Sad"], tags: ["city"] }], known)).toEqual({
      artist: { value: "Bardify", varies: false }, source: { value: "", varies: false },
      moods: [{ value: "Sad", share: "all" }, { value: "Dark", share: "none" }], tags: [{ value: "city", share: "all" }],
    });
  });
  it("says what varies, and which moods and tags only some have", () => {
    const s = summarize([{ artist: "Bardify", moods: ["Sad"], tags: ["city"] }, { moods: ["Sad", "Dark"] }], known);
    expect(s.artist).toEqual({ value: "", varies: true });
    expect(s.source).toEqual({ value: "", varies: false });
    expect(s.moods).toEqual([{ value: "Sad", share: "all" }, { value: "Dark", share: "some" }]);
    expect(s.tags).toEqual([{ value: "city", share: "some" }]);
  });
});
