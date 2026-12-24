import { beforeEach, describe, expect, it, vi } from "vitest";
import { History, StepDropped, StepRefused } from "../src/history";
import { INFO_HOOK, InfoError, infoFor, infoVocabulary, loadInfo, saveInfo, startTrackInfo } from "../src/track-info-store";

/** A stand-in server: the info file's text (null: not there), what goes wrong, and what the next answers wait for. */
const fresh = { text: null as string | null, status: 200, offline: false, cutOff: false, upload: "ok" as "ok" | "fail" | "throw" | "unheard" | "hang", requests: [] as string[], uploads: 0, folder: true, hold: {} as Record<string, Promise<void>> };
const server = { ...fresh };
/** Hold the next GET or HEAD until the function this returns is called. */
const hold = (method: "GET" | "HEAD") => { let go!: () => void; server.hold[method] = new Promise(r => { go = r; }); return go; };
const emitted: unknown[] = [];
let hooks = 0;
const told: string[] = [];
/** Let the upload that hangs reach the server after all. */
let land: () => void;
let onSocket: ((data: unknown) => void) | undefined;
const A = "music/Vibe%20Music/A.mp3", B = "music/B.mp3";
const saved = () => JSON.parse(server.text!).tracks;

beforeEach(async () => {
  Object.assign(server, fresh, { requests: [], hold: {}, text: `{"version":1,"tracks":{}}` });
  emitted.length = 0;
  told.length = 0;
  onSocket = undefined;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    server.requests.push(`${method} ${url}`);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    // What the server has when it is asked, however late the answer comes.
    const { text, status } = server;
    const wait = server.hold[method];
    delete server.hold[method];
    await wait;
    if (server.offline) throw new TypeError("offline");
    if (method === "HEAD") return new Response(null, { headers: { "content-length": "123" } });
    expect(init.cache).toBe("no-store");
    if (server.cutOff) return { ok: true, status: 200, text: async () => { throw new TypeError("network error"); } };
    return text === null ? new Response("", { status: 404 }) : new Response(text, { status });
  });
  vi.stubGlobal("foundry", {
    utils: { getRoute: (p: string) => `/${p}` },
    applications: { apps: { FilePicker: { implementation: {
      createDirectory: async (source: string, dir: string) => {
        expect([source, dir]).toEqual(["data", "music"]);
        if (server.folder) throw new Error("EEXIST");
        server.folder = true;
      },
      upload: async (source: string, dir: string, file: File) => {
        server.uploads++;
        expect([source, dir, file.name]).toEqual(["data", "music", "music-deck-info.json"]);
        if (server.upload === "throw") throw new TypeError("offline");
        if (server.upload === "hang") await new Promise<void>(r => { land = r; });
        if (server.upload === "fail" || !server.folder) return {};
        server.text = await file.text();
        if (server.upload === "unheard") return {};
        return { path: `${dir}/${file.name}` };
      },
    } } } },
  });
  vi.stubGlobal("ui", { notifications: { error: (m: string) => told.push(m) } });
  vi.stubGlobal("Hooks", { callAll: (name: string) => { if (name === INFO_HOOK) hooks++; } });
  vi.stubGlobal("game", {
    user: { isGM: true }, users: { activeGM: { isSelf: true } },
    socket: { emit: (_s: string, data: unknown) => emitted.push(data), on: (_s: string, fn: (data: unknown) => void) => { onSocket = fn; } },
  });
  await loadInfo();
  server.text = null;
  server.requests.length = 0;
  hooks = 0;
});

describe("saving", () => {
  it("starts the file when there is none, with each file's size, and tells the other GMs", async () => {
    await saveInfo([A], { artist: "Bardify", addMoods: ["Sad"] });
    expect(saved()).toEqual({ "music/Vibe Music/A.mp3": { artist: "Bardify", moods: ["Sad"], size: 123 } });
    expect(infoFor(A)?.artist).toBe("Bardify");
    expect(infoFor("music/Vibe Music/A.mp3")?.artist).toBe("Bardify");
    expect(emitted).toEqual([{ type: "trackInfo" }]);
    expect(hooks).toBe(1);
  });
  it("makes the music folder when there is none", async () => {
    server.folder = false;
    await saveInfo([A], { artist: "Bardify" });
    expect(saved()).toMatchObject({ "music/Vibe Music/A.mp3": { artist: "Bardify" } });
  });
  it("keeps what another browser saved since this one loaded, and fields it doesn't know", async () => {
    server.text = JSON.stringify({ version: 1, note: "mine", tracks: { "music/B.mp3": { artist: "Other", bpm: 90 } } });
    await saveInfo([A], { artist: "Bardify" });
    expect(JSON.parse(server.text)).toMatchObject({ note: "mine", tracks: { "music/B.mp3": { artist: "Other", bpm: 90 } } });
    expect(infoFor(B)?.artist).toBe("Other");
  });
  it("runs two saves one after the other, so neither is lost", async () => {
    await Promise.all([saveInfo([A], { artist: "One" }), saveInfo([B], { artist: "Two" })]);
    expect(Object.values(saved()).map((i: any) => i.artist)).toEqual(["One", "Two"]);
  });
  it("isn't undone in this browser by a slower read that began before it", async () => {
    const answer = hold("GET");
    const both = Promise.all([loadInfo(), saveInfo([A], { artist: "Bardify" })]);
    await new Promise(r => setTimeout(r, 5));
    answer();
    await both;
    expect(infoFor(A)?.artist).toBe("Bardify");
  });
  it("runs in the order the GM saved, even when the first waits longer for its sizes", async () => {
    const answer = hold("HEAD");
    const both = Promise.all([saveInfo([B, A], { artist: "Older" }), saveInfo([A], { artist: "Newer" })]);
    await new Promise(r => setTimeout(r, 5));
    answer();
    await both;
    expect(saved()).toMatchObject({ "music/B.mp3": { artist: "Older" }, "music/Vibe Music/A.mp3": { artist: "Newer" } });
  });
  it("is only for the active GM, even when another becomes it while the save waits", async () => {
    const answer = hold("HEAD");
    const save = saveInfo([A], { artist: "Bardify" });
    game.users.activeGM.isSelf = false;
    answer();
    await expect(save).rejects.toThrow(/only the active GM/);
    expect(server.uploads).toBe(0);
  });
  it("lets an artist's capitals be corrected", async () => {
    await saveInfo([A], { artist: "bardify" });
    await saveInfo([A], { artist: "Bardify" });
    expect(infoFor(A)?.artist).toBe("Bardify");
  });
  it("gives no undo step when nothing changed", async () => {
    await saveInfo([A], { artist: "Bardify" });
    expect(await saveInfo([A], { artist: "Bardify" })).toBeNull();
    expect([server.uploads, emitted.length]).toEqual([1, 1]);
  });
  it("asks for every file's size, not just the first few", async () => {
    await saveInfo(Array.from({ length: 20 }, (_, i) => `music/${i}.mp3`), { artist: "Bardify" });
    expect(Object.values(saved()).map((i: any) => i.size)).toEqual(Array(20).fill(123));
  });
  it("goes ahead without sizes when the server is too slow with them", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(AbortSignal.abort());
    await saveInfo([A], { artist: "Bardify" });
    timeout.mockRestore();
    expect(saved()).toEqual({ "music/Vibe Music/A.mp3": { artist: "Bardify" } });
    expect(server.requests.some(r => r.startsWith("HEAD"))).toBe(false);
  });
  it("saves a track played from the web without asking for its size", async () => {
    await saveInfo(["https://example.com/a.mp3"], { artist: "Bardify" });
    expect(saved()).toEqual({ "https://example.com/a.mp3": { artist: "Bardify" } });
    expect(server.requests.filter(r => r.startsWith("HEAD"))).toEqual([]);
  });
});

describe("when something is wrong, nothing is written", () => {
  const good = JSON.stringify({ version: 1, tracks: { "music/B.mp3": { artist: "Other" } } });
  const cases: [string, () => void, RegExp][] = [
    ["the server doesn't answer", () => { server.offline = true; }, /didn't answer/],
    ["the answer is cut off partway", () => { server.cutOff = true; }, /didn't answer/],
    ["the read fails", () => { server.status = 500; }, /error 500/],
    ["the file isn't whole", () => { server.text = `{"version":1,`; }, /has a mistake/],
    ["another track's entry is wrong", () => { server.text = `{"version":1,"tracks":{"music/B.mp3":{"moods":"Sad"}}}`; }, /has a mistake/],
    ["a size isn't a number", () => { server.text = `{"version":1,"tracks":{"music/B.mp3":{"artist":"Other","size":"12"}}}`; }, /has a mistake/],
    ["a newer version wrote it", () => { server.text = JSON.stringify({ version: 2, tracks: {} }); }, /newer version/],
  ];
  it.each(cases)("%s", async (_name, breakIt, message) => {
    server.text = good;
    breakIt();
    const before = server.text;
    await expect(saveInfo([A], { artist: "Bardify" })).rejects.toThrow(message);
    await expect(saveInfo([A], { artist: "Bardify" })).rejects.toThrow(InfoError);
    expect(server.uploads).toBe(0);
    expect(server.text).toBe(before);
    expect(infoFor(A)).toBeUndefined();
  });
  it("the file has gone missing since it was loaded", async () => {
    server.text = good;
    await loadInfo();
    server.text = null;
    await expect(saveInfo([A], { artist: "Bardify" })).rejects.toThrow(/missing/);
    expect(server.uploads).toBe(0);
    expect(infoFor(B)?.artist).toBe("Other");
  });
  it.each(["fail", "throw"] as const)("says so when the upload fails (%s), and saves the next time", async how => {
    server.upload = how;
    await expect(saveInfo([A], { artist: "Bardify" })).rejects.toThrow(/couldn't write/);
    expect(infoFor(A)).toBeUndefined();
    server.upload = "ok";
    await saveInfo([A], { artist: "Bardify" });
    expect(infoFor(A)?.artist).toBe("Bardify");
  });
  it("doesn't wait forever for an upload, but writes nothing more until it's over, as it could still land on top", async () => {
    vi.useFakeTimers();
    try {
      server.upload = "hang";
      const failed = expect(saveInfo([A], { artist: "One" })).rejects.toThrow(/hasn't finished/);
      await vi.advanceTimersByTimeAsync(60_000);
      await failed;
      server.upload = "ok";
      await expect(saveInfo([B], { artist: "Two" })).rejects.toThrow(/still on its way/);
      expect(server.uploads).toBe(1);
      // Reading goes on.
      await loadInfo();
      land();
      await vi.advanceTimersByTimeAsync(0);
      // It went through after all: shown here, and to the other GMs.
      expect(infoFor(A)?.artist).toBe("One");
      expect(emitted).toEqual([{ type: "trackInfo" }]);
      await saveInfo([B], { artist: "Two" });
      expect(Object.values(saved()).map((i: any) => i.artist)).toEqual(["One", "Two"]);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
  it("counts an upload as saved when only its answer was lost", async () => {
    server.upload = "unheard";
    expect(await saveInfo([A], { artist: "Bardify" })).not.toBeNull();
    expect(infoFor(A)?.artist).toBe("Bardify");
  });
  it("shows a newer version's info", async () => {
    server.text = JSON.stringify({ version: 2, tracks: { "music/B.mp3": { artist: "Other" } } });
    await loadInfo();
    expect(infoFor(B)?.artist).toBe("Other");
  });
});

describe("undo", () => {
  it("puts every track back as it was, and redo does it again", async () => {
    await saveInfo([B], { artist: "Old", addTags: ["inn"] });
    const step = (await saveInfo([A, B], { artist: "Bardify" }))!;
    await step.undo();
    expect(infoFor(A)).toBeUndefined();
    expect(infoFor(B)).toMatchObject({ artist: "Old", tags: ["inn"] });
    await step.redo();
    expect(infoFor(A)?.artist).toBe("Bardify");
  });
  it("goes back to what the file held, not what this browser last saw", async () => {
    server.text = JSON.stringify({ version: 1, tracks: { "music/B.mp3": { artist: "Other" } } });
    const step = (await saveInfo([B], { artist: "Bardify" }))!;
    await step.undo();
    expect(infoFor(B)?.artist).toBe("Other");
  });
  it("keeps a field it doesn't know, even one added since the save", async () => {
    const step = (await saveInfo([A], { artist: "Bardify" }))!;
    const file = JSON.parse(server.text!);
    file.tracks["music/Vibe Music/A.mp3"].bpm = 90;
    server.text = JSON.stringify(file);
    await step.undo();
    expect(saved()).toEqual({ "music/Vibe Music/A.mp3": { bpm: 90 } });
  });
  it("runs from the history, and stays there when the answer is cut off partway", async () => {
    const history = new History();
    history.push({ label: "x", ...(await saveInfo([A], { artist: "Bardify" }))! });
    server.cutOff = true;
    await expect(history.undo()).rejects.toThrow(StepRefused);
    server.cutOff = false;
    expect(await history.undo()).toBe(true);
    expect(infoFor(A)).toBeUndefined();
    expect(await history.redo()).toBe(true);
    expect(infoFor(A)?.artist).toBe("Bardify");
  });
  it("is dropped when only one of its tracks was edited since", async () => {
    const step = (await saveInfo([A, B], { artist: "Bardify" }))!;
    const file = JSON.parse(server.text!);
    file.tracks["music/B.mp3"].artist = "Someone else";
    server.text = JSON.stringify(file);
    await expect(step.undo()).rejects.toThrow(StepDropped);
    expect(saved()["music/Vibe Music/A.mp3"].artist).toBe("Bardify");
  });
  it("is dropped when a track was edited since, here or in another browser", async () => {
    const step = (await saveInfo([A], { artist: "Bardify" }))!;
    server.text = JSON.stringify({ version: 1, tracks: { "music/Vibe Music/A.mp3": { artist: "Someone else" } } });
    await expect(step.undo()).rejects.toThrow(StepDropped);
    expect(saved()["music/Vibe Music/A.mp3"].artist).toBe("Someone else");
    await loadInfo();
    expect(() => step.ready!("undo")).toThrow(StepDropped);
  });
  it("waits when Foundry doesn't answer, or this GM isn't the active one", async () => {
    const step = (await saveInfo([A], { artist: "Bardify" }))!;
    server.offline = true;
    await expect(step.undo()).rejects.toThrow(StepRefused);
    server.offline = false;
    game.users.activeGM.isSelf = false;
    expect(() => step.ready!("undo")).toThrow(StepRefused);
  });
});

describe("startTrackInfo", () => {
  it("reads the file again when another GM saved, and ignores other messages", async () => {
    startTrackInfo();
    await vi.waitFor(() => expect(server.requests).toHaveLength(1));
    server.text = JSON.stringify({ version: 1, tracks: { "music/B.mp3": { artist: "Other" } } });
    onSocket!({ type: "hearingQuery" });
    onSocket!({ type: "trackInfo" });
    await vi.waitFor(() => expect(infoFor(B)?.artist).toBe("Other"));
    expect(server.requests).toHaveLength(2);
    expect(infoVocabulary().artists).toEqual(["Other"]);
  });
  it("tells the GM when the info couldn't be read, but not when there is none yet", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    startTrackInfo();
    await loadInfo();
    expect(told).toEqual([]);
    server.text = `{"version":1,`;
    startTrackInfo();
    await vi.waitFor(() => expect(told).toHaveLength(1));
    expect(told[0]).toMatch(/couldn't read the track info: .*has a mistake/);
  });
  it("redraws the Library only when the info has changed", async () => {
    server.text = JSON.stringify({ version: 1, tracks: { "music/B.mp3": { artist: "Other" } } });
    await loadInfo();
    await loadInfo();
    expect(hooks).toBe(1);
  });
  it("never asks for the file on a player's browser", () => {
    game.user.isGM = false;
    startTrackInfo();
    expect(server.requests).toEqual([]);
    expect(onSocket).toBeUndefined();
  });
});
