/**
 * Decks A and B each have two queues: the Calm queue (the one they always had) and the Tense queue. The table's
 * tension level picks which one a deck plays from: Tense when the deck has a Tense queue, else Calm. A deck with an
 * empty Tense queue plays as it always did. The Battle deck has one queue.
 *
 * Pure parts, unit-tested. channels.ts finds the playlists and decks.ts acts on them.
 */
import type { TensionLevel, TensionState } from "./tension-level";

export const QUEUES = ["calm", "tense"] as const;
export type QueueId = (typeof QUEUES)[number];

export const QUEUE_NAMES: Record<QueueId, string> = { calm: "Calm", tense: "Tense" };

export const isQueue = (x: unknown): x is QueueId => x === "calm" || x === "tense";

/** The level the decks play at. During a battle A and B wait on the level the battle goes back to. */
export function deckLevel(state: TensionState): Exclude<TensionLevel, "battle"> {
  if (state.level === "battle") return state.back === "tense" ? "tense" : "calm";
  return state.level;
}

/** The queue the level asks for: Tense at Tense when the deck has Tense tracks, else Calm. */
export function wantedQueue(state: TensionState, tenseTracks: number): QueueId {
  return deckLevel(state) === "tense" && tenseTracks > 0 ? "tense" : "calm";
}

/** What a deck's two queues are doing now. */
export interface QueueFacts {
  calmTracks: number;
  tenseTracks: number;
  calmPlaying: boolean;
  tensePlaying: boolean;
}

/**
 * The deck's active queue: the one that's playing, so a playing deck never changes queue under you; with neither
 * (or, for a moment during a switch, both) playing, the one the level asks for.
 */
export function activeQueueOf(state: TensionState, facts: QueueFacts): QueueId {
  if (facts.calmPlaying !== facts.tensePlaying) return facts.calmPlaying ? "calm" : "tense";
  return wantedQueue(state, facts.tenseTracks);
}

/**
 * What a level change does to one deck. A playing deck on the other queue fades to the queue the level asks for,
 * if that queue has tracks. A cued, paused or silent deck needs nothing: its active queue follows the level by
 * itself, so it is cued on the other queue's track at once. Null: nothing to do.
 */
export function levelChangePlan(state: TensionState, facts: QueueFacts): { from: QueueId; to: QueueId } | null {
  if (facts.calmPlaying === facts.tensePlaying) return null;
  const from: QueueId = facts.calmPlaying ? "calm" : "tense";
  const to = wantedQueue(state, facts.tenseTracks);
  if (to === from || !(to === "calm" ? facts.calmTracks : facts.tenseTracks)) return null;
  return { from, to };
}

/**
 * What the end of a battle resumes on a deck it paused: the held track, when it was on the queue that's active now
 * and is still there; else, when the level has moved to the deck's other queue, that queue's own track ("deck").
 * Null: nothing (the held track was taken off the queue).
 */
export function resumeTarget(heldQueue: QueueId, active: QueueId, heldStillThere: boolean): "held" | "deck" | null {
  if (heldQueue !== active) return "deck";
  return heldStillThere ? "held" : null;
}
