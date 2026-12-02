/**
 * Scores: named, reusable music for one deck, a Calm list and a Tense list of tracks ("Forest score", "Tavern
 * score"). Saved from a deck's two queues and loaded back onto A or B (score-deck.ts). All of them live in one
 * hidden world setting.
 *
 * Pure parts, unit-tested.
 */
import type { CueChain } from "./cues";
import type { QueueId } from "./deck-queues";
import { move } from "./queue";

/**
 * What a deck queue entry needs: the file, its name, the cue it starts on (a track with cues), and what follows
 * which of its cues (a track the battle music chained, cues.ts CueChain).
 */
export interface ScoreTrack {
  path: string;
  name: string;
  cue?: string;
  chain?: CueChain;
}

export interface Score {
  id: string;
  name: string;
  calm: ScoreTrack[];
  tense: ScoreTrack[];
}

/** What a Score's lists hold, by queue. */
export type ScoreLists = Record<QueueId, ScoreTrack[]>;

/** The most tracks a Score list keeps, so a bad setting can't flood a deck. */
export const MAX_SCORE_TRACKS = 500;
const MAX_NAME = 80;

/** A name as stored: trimmed and not too long; empty becomes "Score". */
export function scoreName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim().slice(0, MAX_NAME) : "";
  return name || "Score";
}

function normalizeTrack(raw: any): ScoreTrack | null {
  if (!raw || typeof raw.path !== "string" || !raw.path.trim()) return null;
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : raw.path.split("/").pop()!;
  const track: ScoreTrack = { path: raw.path, name };
  if (typeof raw.cue === "string" && raw.cue) track.cue = raw.cue;
  const chain = chainOf(raw.chain);
  if (chain) track.chain = chain;
  return track;
}

/** A chain as stored: cue ids to cue ids (or "stop"), as strings. None when there is nothing to keep (an older Score). */
function chainOf(raw: unknown): CueChain | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const entries = Object.entries(raw).filter(([k, v]) => k && typeof v === "string" && v);
  return entries.length ? Object.fromEntries(entries) as CueChain : undefined;
}

const normalizeTracks = (raw: unknown): ScoreTrack[] =>
  Array.isArray(raw) ? raw.map(normalizeTrack).filter((t): t is ScoreTrack => !!t).slice(0, MAX_SCORE_TRACKS) : [];

/** One Score as stored, or null when it can't be read (no id). */
export function normalizeScore(raw: any): Score | null {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id) return null;
  return { id: raw.id, name: scoreName(raw.name), calm: normalizeTracks(raw.calm), tense: normalizeTracks(raw.tense) };
}

/** Every Score in the setting that can be read, each id once (the first wins). */
export function normalizeScores(raw: unknown): Score[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.map(normalizeScore).filter((s): s is Score => {
    if (!s || seen.has(s.id)) return false;
    seen.add(s.id);
    return true;
  });
}

/** A new Score at the end of the list. */
export function createScore(scores: readonly Score[], id: string, name: string, lists: ScoreLists): Score[] {
  return [...scores, { id, name: scoreName(name), calm: normalizeTracks(lists.calm), tense: normalizeTracks(lists.tense) }];
}

export function renameScore(scores: readonly Score[], id: string, name: string): Score[] {
  return scores.map(s => (s.id === id ? { ...s, name: scoreName(name) } : s));
}

/** Overwrite a Score's lists (Update from deck), keeping its id and name. */
export function updateScore(scores: readonly Score[], id: string, lists: ScoreLists): Score[] {
  return scores.map(s => (s.id === id ? { ...s, calm: normalizeTracks(lists.calm), tense: normalizeTracks(lists.tense) } : s));
}

export function deleteScore(scores: readonly Score[], id: string): Score[] {
  return scores.filter(s => s.id !== id);
}

/** A copy of a Score, right after it, under a new id: "Forest score copy". */
export function duplicateScore(scores: readonly Score[], id: string, newId: string): Score[] {
  const i = scores.findIndex(s => s.id === id);
  if (i < 0) return [...scores];
  const s = scores[i];
  const copy: Score = { id: newId, name: freeName(scores, `${s.name} copy`), calm: [...s.calm], tense: [...s.tense] };
  return [...scores.slice(0, i + 1), copy, ...scores.slice(i + 1)];
}

/** `name`, or "name 2", "name 3"… when a Score already has it. */
export function freeName(scores: readonly Pick<Score, "name">[], name: string): string {
  const base = scoreName(name);
  const taken = new Set(scores.map(s => s.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const next = scoreName(`${base.slice(0, 76)} ${n}`);
    if (!taken.has(next)) return next;
  }
}

/* -------------------------------------------- */
/*  Editing a Score's lists (the Builder)       */
/* -------------------------------------------- */

/** A track as a Score keeps it: its file, name, cue and chain. Anything else it carries (a volume) stays behind. */
export const scoreTrack = (t: ScoreTrack): ScoreTrack => ({
  path: t.path, name: t.name, ...(t.cue ? { cue: t.cue } : {}), ...(t.chain ? { chain: t.chain } : {}),
});

/** Whether two lists hold the same tracks in the same order. */
export function sameTracks(a: readonly ScoreTrack[], b: readonly ScoreTrack[]): boolean {
  const key = (t: ScoreTrack) => JSON.stringify([t.path, t.name, t.cue ?? null, t.chain ? Object.entries(t.chain).sort() : null]);
  return a.length === b.length && a.every((t, i) => key(t) === key(b[i]));
}

/** Put tracks into a list before row `index` (clamped; the end when it isn't a number). */
export function insertInto(list: readonly ScoreTrack[], index: number, tracks: readonly ScoreTrack[]): ScoreTrack[] {
  const at = Math.max(0, Math.min(Number.isFinite(index) ? Math.trunc(index) : list.length, list.length));
  return normalizeTracks([...list.slice(0, at), ...tracks.map(scoreTrack), ...list.slice(at)]);
}

/**
 * Take a row off a list. The row is found by its place, checked against its file: if the list changed under the
 * GM (another GM's edit), the first row with that file goes instead. Null when no row has it.
 */
export function removeFrom(list: readonly ScoreTrack[], index: number, path?: string): ScoreTrack[] | null {
  let at = index >= 0 && index < list.length && (path === undefined || list[index].path === path) ? index : -1;
  if (at < 0 && path !== undefined) at = list.findIndex(t => t.path === path);
  return at < 0 ? null : [...list.slice(0, at), ...list.slice(at + 1)];
}

/** Move the row at `from` to `to` (clamped). Null when `from` isn't a row, or it stays where it is. */
export function moveWithin(list: readonly ScoreTrack[], from: number, to: number): ScoreTrack[] | null {
  const at = Math.max(0, Math.min(to, list.length - 1));
  if (from < 0 || from >= list.length || from === at) return null;
  return move(list, from, at);
}

/** A Score's list replaced, the rest of it and the other Scores as they were. */
export function setScoreList(scores: readonly Score[], id: string, queue: QueueId, list: readonly ScoreTrack[]): Score[] {
  return scores.map(s => (s.id === id ? { ...s, [queue]: normalizeTracks(list) } : s));
}

/** How many more tracks a list can take. */
export const roomIn = (list: readonly unknown[]): number => Math.max(0, MAX_SCORE_TRACKS - list.length);

/**
 * Writes to one stored value, one at a time and in order: each reads the value the one before it wrote. Two quick
 * edits to the Scores (a move is two) would otherwise both read the old list, and the second would undo the first.
 * `change` returns the new value, or null to write nothing. Resolves to what was written, or null.
 */
export function serialWriter<T>(read: () => T, write: (value: T) => Promise<unknown>) {
  let last: Promise<unknown> = Promise.resolve();
  return <R>(change: (value: T) => { value: T; result: R } | null): Promise<R | null> => {
    const run = last.then(async () => {
      const out = change(read());
      if (!out) return null;
      await write(out.value);
      return out.result;
    });
    last = run.catch(() => undefined);
    return run;
  };
}

/** A Score's row in the Music tab: "3 calm · 2 tense". */
export function scoreCounts(score: Pick<Score, "calm" | "tense">): string {
  return `${score.calm.length} calm · ${score.tense.length} tense`;
}

/** A deck the Stream Deck's Score key loads onto: A, B, or the one you're not hearing, judged from the crossfader. */
export type ScoreTarget = "A" | "B" | "other";

export function targetDeck(target: ScoreTarget, fader: number): "A" | "B" {
  if (target !== "other") return target;
  return fader < 0.5 ? "B" : "A";
}

/** A Score's lists without the files that are missing, and how many were left out. */
export function withoutMissing(score: Pick<Score, "calm" | "tense">, missing: ReadonlySet<string>): { lists: ScoreLists; skipped: number } {
  const keep = (list: readonly ScoreTrack[]) => list.filter(t => !missing.has(t.path));
  const lists = { calm: keep(score.calm), tense: keep(score.tense) };
  return { lists, skipped: score.calm.length + score.tense.length - lists.calm.length - lists.tense.length };
}
