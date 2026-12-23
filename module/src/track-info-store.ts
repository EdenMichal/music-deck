/**
 * Track info in Foundry: loads Data/music/music-deck-info.json for GMs, and saves the active GM's edits to it. One
 * file for the whole server, so every world reads the same info (track-info.ts has what's in it).
 *
 * A save never works from what this browser remembers: it reads the file again, changes only the tracks being edited,
 * and uploads the result. If the file can't be read, or isn't what it should be, nothing is written.
 */
import { SocketMessageSchema, type SocketMessage } from "@music-deck/shared/protocol";
import { StepDropped, StepRefused, type Undoable } from "./history";
import { LIBRARY_ROOT } from "./library";
import { SOCKET } from "./live-gain";
import {
  applyEdit, cleanInfo, emptyInfoFile, infoKey, parseInfoFile, sameInfo, vocabularyOf, withEntries, type InfoEdit, type InfoFile, type StoredInfo, type TrackInfo, type Vocabulary,
} from "./track-info";
import { fileUrl } from "./ui/peaks";

export const INFO_NAME = "music-deck-info.json";
export const INFO_PATH = `${LIBRARY_ROOT}/${INFO_NAME}`;
/** Fired on a GM's client when the info has changed, here or on another GM's screen. */
export const INFO_HOOK = "musicDeck.trackInfo";
/** How many files are asked for their size at once. */
const SIZE_BATCH = 8;
/** How long to wait for all of a save's sizes, for the file and for its upload, in ms: what hangs would hold up every save after it. */
const SIZE_LIMIT = 10_000, READ_LIMIT = 30_000, WRITE_LIMIT = 30_000;

/** Why the info couldn't be read or saved, in words that follow "Music Deck couldn't save the track info: " (or "read"). */
export class InfoError extends Error {}

let file: InfoFile = emptyInfoFile();

export const infoFor = (path: string | null | undefined): TrackInfo | undefined => file.tracks[infoKey(path)];
export const infoVocabulary = (): Vocabulary => vocabularyOf(file);

const GONE = `${INFO_PATH} is missing from the server. If you took it away on purpose, reload Foundry, then try again.`;

/** The file's text as it is on the server now, or null when it isn't there. */
async function fetchText(): Promise<string | null> {
  try {
    const res = await fetch(fileUrl(INFO_PATH), { cache: "no-store", signal: AbortSignal.timeout(READ_LIMIT) });
    if (res.status === 404) return null;
    if (!res.ok) throw new InfoError(`${INFO_PATH} couldn't be read (error ${res.status}).`);
    return await res.text();
  } catch (err) {
    throw err instanceof InfoError ? err : new InfoError("Foundry didn't answer.");
  }
}

/**
 * Read the file. One that isn't there yet is empty, unless this browser has info from it: then it has gone missing
 * (a sync service can do that for a moment), and starting an empty one would lose the rest.
 */
async function readFile(): Promise<{ file: InfoFile; readOnly: boolean; isNew?: boolean }> {
  const text = await fetchText();
  if (text === null) {
    if (Object.keys(file.tracks).length) throw new InfoError(GONE);
    return { file: emptyInfoFile(), readOnly: false, isNew: true };
  }
  const read = parseInfoFile(text);
  if (!read) throw new InfoError(`${INFO_PATH} has a mistake in it. Fix it or move it away, then try again.`);
  return read;
}

/** What Foundry answers, or undefined when it fails or takes too long. Its file requests have no time limit of their own. */
async function answerTo<T>(request: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<undefined>(resolve => { timer = setTimeout(resolve, WRITE_LIMIT, undefined); });
  return Promise.race([request.catch(() => undefined), late]).finally(() => clearTimeout(timer));
}

/** An upload that took too long and may still land. A save made meanwhile would be lost under it. */
let unfinished = false;

async function writeFile(next: InfoFile, isNew = false): Promise<void> {
  const FP = foundry.applications.apps.FilePicker.implementation;
  // Foundry doesn't upload to a folder that isn't there. When this one is, making it fails, which is fine.
  if (isNew) await answerTo(FP.createDirectory("data", LIBRARY_ROOT));
  const text = JSON.stringify(next, null, 2);
  // Foundry answers a failed upload with false, undefined or {}: only a path means it was saved.
  let over = false;
  const upload = FP.upload("data", LIBRARY_ROOT, new File([text], INFO_NAME, { type: "application/json" }), {}, { notify: false })
    .catch(() => undefined).finally(() => { over = true; });
  const saved: any = await answerTo(upload);
  const late = !over;
  if (saved?.path) return;
  // It may have been saved, and only the answer lost.
  if (await fetchText().catch(() => null) === text) return;
  if (!late) throw new InfoError(`Foundry couldn't write ${INFO_PATH}.`);
  unfinished = true;
  void upload.then(() => { unfinished = false; reload(); tellOthers(); });
  throw new InfoError(`Foundry hasn't finished writing ${INFO_PATH}. It may still go through.`);
}

let last: Promise<unknown> = Promise.resolve();

/** Run after the reads and writes before it, so a slow read can't bring back what a save has since replaced. */
function inTurn(work: () => Promise<void>): Promise<void> {
  const run = last.then(work);
  last = run.catch(() => undefined);
  return run;
}

/** Read the info into this browser. On failure the info it had stays. */
export const loadInfo = (): Promise<void> => inTurn(async () => {
  const before = JSON.stringify(file);
  file = (await readFile()).file;
  if (JSON.stringify(file) !== before) Hooks.callAll(INFO_HOOK);
});

/** Read it when nothing waits for the answer. A failure is told, or the Library would only look as if there were no info. */
const reload = () => void loadInfo().catch(err => {
  console.warn("Music Deck | couldn't load the track info:", err);
  if (err instanceof InfoError) ui.notifications.error(`Music Deck couldn't read the track info: ${err.message}`);
});

const tellOthers = () => game.socket.emit(SOCKET, { type: "trackInfo" } satisfies SocketMessage);

/**
 * Change the file: one write at a time, each from the file as the one before left it. `change` gives the entries to
 * put in (undefined takes one out), and may throw to write nothing. `first` is what to wait for before reading.
 */
function write(change: (now: InfoFile) => ReadonlyMap<string, StoredInfo | undefined>, first?: () => Promise<void>): Promise<void> {
  return inTurn(async () => {
    await first?.();
    const now = await readFile();
    // Checked this late because another GM may have become the active one while this waited.
    if (!isActiveGM()) throw new InfoError("only the active GM can change it.");
    if (unfinished) throw new InfoError("an earlier save is still on its way. Try again in a moment.");
    if (now.readOnly) throw new InfoError(`a newer version of Music Deck wrote ${INFO_PATH}. Update this one to edit it.`);
    const entries = change(now.file);
    const next = withEntries(now.file, entries);
    if (entries.size) await writeFile(next, now.isNew);
    file = next;
    Hooks.callAll(INFO_HOOK);
    if (entries.size) tellOthers();
  });
}

/** Each file's size in bytes, from its headers alone. A file elsewhere on the web, one that's gone, or one the server is too slow to answer for has none. */
async function sizesOf(paths: ReadonlyMap<string, string>): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const waiting = [...paths].filter(([, path]) => !/^https?:/i.test(path));
  const signal = AbortSignal.timeout(SIZE_LIMIT);
  while (waiting.length && !signal.aborted) {
    await Promise.all(waiting.splice(0, SIZE_BATCH).map(async ([key, path]) => {
      try {
        const res = await fetch(fileUrl(path), { method: "HEAD", signal });
        const size = Number(res.headers.get("content-length"));
        if (res.ok && size > 0) out.set(key, size);
      } catch { /* no size: the info is saved without it */ }
    }));
  }
  return out;
}

const isActiveGM = (): boolean => !!game.users.activeGM?.isSelf;

/** Save an edit to these files' info. Returns how to undo it, or null when it changed nothing. Throws InfoError. */
export async function saveInfo(paths: readonly string[], edit: InfoEdit): Promise<Undoable | null> {
  const files = new Map(paths.map(path => [infoKey(path), path] as const).filter(([key]) => key));
  let sizes = new Map<string, number>();
  const before = new Map<string, StoredInfo | undefined>(), after = new Map<string, StoredInfo | undefined>();
  await write(now => {
    // The spellings the other tracks use: these tracks' own would keep "bardify" from being corrected to "Bardify".
    const known = vocabularyOf(withEntries(now, new Map([...files.keys()].map(key => [key, undefined]))));
    for (const key of files.keys()) {
      const was = now.tracks[key];
      const edited = applyEdit(was, edit, known);
      if (sameInfo(was, edited)) continue;
      before.set(key, was);
      after.set(key, edited && cleanInfo({ ...edited, size: sizes.get(key) ?? edited.size }));
    }
    return after;
  }, async () => { sizes = await sizesOf(files); });
  return after.size ? undoOf(before, after) : null;
}

/** Undo and redo for a save. Each runs only while the tracks are as the other left them, or it would lose an edit. */
function undoOf(before: ReadonlyMap<string, StoredInfo | undefined>, after: ReadonlyMap<string, StoredInfo | undefined>): Undoable {
  const check = (now: InfoFile, from: ReadonlyMap<string, StoredInfo | undefined>) => {
    if (!isActiveGM()) throw new StepRefused("only the active GM can change track info.");
    if ([...from].some(([key, info]) => !sameInfo(now.tracks[key], info))) {
      throw new StepDropped("that track info has been changed since, so that step is gone from the history.");
    }
  };
  /** The entry as it is now, with the four fields and the size `to` has. Fields this version doesn't know stay. */
  const back = (now: StoredInfo | undefined, to: StoredInfo | undefined) =>
    cleanInfo({ ...now, artist: to?.artist, source: to?.source, moods: to?.moods, tags: to?.tags, size: to?.size });
  const put = (from: ReadonlyMap<string, StoredInfo | undefined>, to: ReadonlyMap<string, StoredInfo | undefined>) => async () => {
    try {
      await write(now => {
        check(now, from);
        return new Map([...to].map(([key, info]) => [key, back(now.tracks[key], info)]));
      });
    } catch (err) {
      if (err instanceof StepRefused || err instanceof StepDropped) throw err;
      // The file can't be read or written just now: the step stays, to try again.
      if (!(err instanceof InfoError)) console.error("Music Deck |", err);
      throw new StepRefused(err instanceof InfoError ? err.message : "something went wrong. The browser console has the details.");
    }
    return true;
  };
  return { undo: put(after, before), redo: put(before, after), ready: which => check(file, which === "undo" ? after : before) };
}

/** GMs load the info, and load it again when another GM's client has saved. Players never ask for it. */
export function startTrackInfo(): void {
  if (!game.user.isGM) return;
  game.socket.on(SOCKET, (data: unknown) => {
    const msg = SocketMessageSchema.safeParse(data);
    if (msg.success && msg.data.type === "trackInfo") reload();
  });
  reload();
}
