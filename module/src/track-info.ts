/**
 * Track info: an artist, a source, moods and tags for each audio file, kept in one JSON file beside the music
 * (track-info-store.ts reads and writes it). A mood is a label only: nothing here changes what plays.
 *
 * Pure, so it can be unit-tested. Values are free text: whatever shows one escapes it.
 */

/** What is kept per file. `size` is the file's size in bytes, to find a file that was renamed or moved on disk. */
export interface TrackInfo { artist?: string; source?: string; moods?: string[]; tags?: string[]; size?: number }
/** As stored: fields a later version added are kept as they are. */
export type StoredInfo = TrackInfo & Record<string, unknown>;
export interface InfoFile { version: number; tracks: Record<string, StoredInfo>; [other: string]: unknown }
/** The values in use, each once, for the filter and the window's suggestions. */
export interface Vocabulary { artists: string[]; moods: string[]; tags: string[] }

export const INFO_VERSION = 1;
/** The most characters an edit can give an artist, a mood or a tag, and a source, which may be a long link. */
export const TEXT_MAX = 200;
export const SOURCE_MAX = 2000;

/** The moods to start from. Calm and Tense aren't here: they name a deck's two queues. */
export const MOODS = ["Peaceful", "Cheerful", "Sad", "Mysterious", "Suspenseful", "Eerie", "Dark", "Epic", "Adventurous"] as const;

/**
 * The key for a path. Foundry gives a path plain or percent-encoded, and `&` or `#` in a name only sometimes
 * encoded, so every code is decoded. (normalizePath in cues.ts leaves some, and cue sheets are stored by it.)
 * Give it a path, never a key: a second pass would decode a name that has a real "%20" in it.
 */
export function infoKey(path: string | null | undefined): string {
  return String(path ?? "").trim().replace(/^\/+/, "").split("/").map(part => {
    try { return decodeURIComponent(part); } catch { return part; }
  }).join("/").normalize("NFC");
}

/** How two values are compared: "bardify" is "Bardify". */
export const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** A value as it's kept: spaces tidied, accents in one form, cut at `max` characters. Undefined when nothing is left. */
export function cleanText(value: unknown, max = Infinity): string | undefined {
  if (typeof value !== "string") return undefined;
  return [...value.normalize("NFC").replace(/\s+/g, " ").trim()].slice(0, max).join("").trim() || undefined;
}

/** A list of values, each once whatever its case. */
export function cleanList(values: unknown, max = Infinity): string[] {
  const out = new Map<string, string>();
  for (const v of Array.isArray(values) ? values : []) {
    const text = cleanText(v, max);
    if (text && !out.has(text.toLowerCase())) out.set(text.toLowerCase(), text);
  }
  return [...out.values()];
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** True when an entry's four fields and its size hold what they should. One that doesn't can't be tidied without losing something. */
function isEntry(entry: unknown): boolean {
  if (!isObject(entry)) return false;
  const text = (v: unknown) => v == null || typeof v === "string";
  const list = (v: unknown) => v == null || (Array.isArray(v) && v.every(x => typeof x === "string"));
  return text(entry.artist) && text(entry.source) && list(entry.moods) && list(entry.tags) && (entry.size == null || typeof entry.size === "number");
}

/** Tidy an entry. Empty fields go; fields this version doesn't know stay. Undefined when it says nothing. */
export function cleanInfo(entry: unknown): StoredInfo | undefined {
  if (!isObject(entry)) return undefined;
  const { artist, source, moods, tags, size, ...others } = entry;
  const out: StoredInfo = { ...others };
  const a = cleanText(artist), s = cleanText(source), m = cleanList(moods), t = cleanList(tags);
  if (a) out.artist = a;
  if (s) out.source = s;
  if (m.length) out.moods = m;
  if (t.length) out.tags = t;
  if (!Object.keys(out).length) return undefined;
  if (typeof size === "number" && Number.isFinite(size) && size > 0) out.size = size;
  return out;
}

export const emptyInfoFile = (): InfoFile => ({ version: INFO_VERSION, tracks: {} });

/**
 * Read the file's text. Null when it isn't a track info file, or when any entry in it is wrong (a slip while editing
 * it by hand): a save writes back what was read, so what can't be read must stop it. `readOnly` when a newer Music
 * Deck wrote it.
 */
export function parseInfoFile(text: string): { file: InfoFile; readOnly: boolean } | null {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!isObject(raw) || typeof raw.version !== "number" || !isObject(raw.tracks)) return null;
  const entries = Object.entries(raw.tracks);
  // A newer version may keep other kinds of value. Its file is never saved, so tidying it loses nothing.
  const readOnly = raw.version > INFO_VERSION;
  if (!readOnly && !entries.every(([, entry]) => isEntry(entry))) return null;
  const tracks = Object.fromEntries(entries.map(([key, entry]) => [key, cleanInfo(entry)] as const).filter((e): e is [string, StoredInfo] => !!e[1]));
  return { file: { ...raw, version: raw.version, tracks }, readOnly };
}

const byText = (a: string, b: string) => a.localeCompare(b);

/** Every value in use. Moods start with MOODS, in their order. */
export function vocabularyOf(file: InfoFile): Vocabulary {
  const all = Object.values(file.tracks);
  const moods = cleanList([...MOODS, ...all.flatMap(i => i.moods ?? []).sort(byText)]);
  return { artists: cleanList(all.map(i => i.artist)).sort(byText), moods, tags: cleanList(all.flatMap(i => i.tags ?? [])).sort(byText) };
}

/** A change to one track or many. A field left out isn't touched; null empties it. */
export interface InfoEdit {
  artist?: string | null;
  source?: string | null;
  addMoods?: string[];
  removeMoods?: string[];
  addTags?: string[];
  removeTags?: string[];
}

export const isNoEdit = (edit: InfoEdit): boolean =>
  edit.artist === undefined && edit.source === undefined
  && ![edit.addMoods, edit.removeMoods, edit.addTags, edit.removeTags].some(list => list?.length);

/** A value in the spelling already in use, if there is one. */
const respell = (value: string | undefined, known: readonly string[]): string | undefined => value && (known.find(k => same(k, value)) ?? value);

function editList(now: readonly string[] = [], add: readonly string[] = [], remove: readonly string[] = [], known: readonly string[] = []): string[] {
  const kept = now.filter(v => !remove.some(r => same(r, v)));
  return cleanList([...kept, ...cleanList(add, TEXT_MAX).map(v => respell(v, known))]);
}

/** One track's info after an edit. Undefined when nothing is left to keep. */
export function applyEdit(info: StoredInfo | undefined, edit: InfoEdit, known: Vocabulary): StoredInfo | undefined {
  return cleanInfo({
    ...info,
    ...(edit.artist !== undefined ? { artist: respell(cleanText(edit.artist, TEXT_MAX), known.artists) } : {}),
    ...(edit.source !== undefined ? { source: cleanText(edit.source, SOURCE_MAX) } : {}),
    moods: editList(info?.moods, edit.addMoods, edit.removeMoods, known.moods),
    tags: editList(info?.tags, edit.addTags, edit.removeTags, known.tags),
  });
}

/** The file with these entries put in place of the ones it has. An undefined entry goes. */
export function withEntries(file: InfoFile, entries: ReadonlyMap<string, StoredInfo | undefined>): InfoFile {
  const tracks = { ...file.tracks };
  for (const [key, info] of entries) {
    if (info) tracks[key] = info;
    else delete tracks[key];
  }
  return { ...file, tracks };
}

/** True when two entries say the same in the four fields. Their sizes and unknown fields don't count. */
export function sameInfo(a: TrackInfo | undefined, b: TrackInfo | undefined): boolean {
  const four = (i: TrackInfo | undefined) => JSON.stringify([i?.artist ?? "", i?.source ?? "", i?.moods ?? [], i?.tags ?? []]);
  return four(a) === four(b);
}

/** How many of the tracks have a mood or a tag. */
export type Share = "all" | "some" | "none";
export interface Summary {
  artist: { value: string; varies: boolean };
  source: { value: string; varies: boolean };
  moods: { value: string; share: Share }[];
  tags: { value: string; share: Share }[];
}

/** What the window shows for these tracks: every known mood, and the tags any of them has. */
export function summarize(infos: readonly (TrackInfo | undefined)[], known: Vocabulary): Summary {
  const field = (get: (i: TrackInfo | undefined) => string | undefined) => {
    const values = new Set(infos.map(i => get(i) ?? ""));
    return values.size === 1 ? { value: [...values][0], varies: false } : { value: "", varies: values.size > 1 };
  };
  const shares = (values: readonly string[], get: (i: TrackInfo | undefined) => string[] | undefined) => values.map(value => {
    const having = infos.filter(i => get(i)?.some(v => same(v, value))).length;
    return { value, share: (!having ? "none" : having === infos.length ? "all" : "some") as Share };
  });
  return {
    artist: field(i => i?.artist),
    source: field(i => i?.source),
    moods: shares(cleanList([...known.moods, ...infos.flatMap(i => i?.moods ?? [])]), i => i?.moods),
    tags: shares(cleanList(infos.flatMap(i => i?.tags ?? [])).sort(byText), i => i?.tags),
  };
}
