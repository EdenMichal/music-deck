/**
 * Scores: named, reusable music for one deck, a Calm list and a Tense list of tracks ("Forest score", "Tavern
 * score"). Saved from a deck's two queues and loaded back onto A or B (score-deck.ts). All of them live in one
 * hidden world setting.
 *
 * Pure parts, unit-tested.
 */
import type { QueueId } from "./deck-queues";

/** What a deck queue entry needs: the file, its name, and the cue it starts on (a track with cues). */
export interface ScoreTrack {
  path: string;
  name: string;
  cue?: string;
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
  return track;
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
