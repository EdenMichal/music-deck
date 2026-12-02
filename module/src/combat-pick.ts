import { silentDeck, type DeckId } from "./crossfader";
import type { QueueId } from "./deck-queues";

/** The next battle track: random, but not the one that just played unless it's the only one. */
export function pickNext<T>(tracks: readonly T[], last: T | undefined, rand: () => number = Math.random): T | undefined {
  const pool = tracks.length > 1 && last !== undefined ? tracks.filter(t => t !== last) : tracks;
  return pool.length ? pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))] : undefined;
}

/**
 * The Battle deck's queue (v2.39): every battle track in a random order, up to `max`, starting on a track other
 * than the one the last combat started on (unless it's the only one).
 */
export function battleOrder<T>(tracks: readonly T[], last: T | undefined, max = 100, rand: () => number = Math.random): T[] {
  const first = pickNext(tracks, last, rand);
  if (first === undefined) return [];
  const rest = tracks.filter(t => t !== first);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [first, ...rest].slice(0, Math.max(1, max));
}

/**
 * The A/B tracks a battle paused that resume when it ends: not one on a deck the crossfader has since made
 * silent (the Fade button or slider moved during the battle). That one stays paused where it was, so it isn't
 * left playing unheard; the fader resumes it when it comes back.
 */
export function toResume<T extends { deck: DeckId }>(held: readonly T[], fader: number): T[] {
  const silent = silentDeck(fader);
  return held.filter(h => h.deck !== silent);
}

/**
 * A Score loaded on a deck that a battle holds took the held track off it. The deck now waits on `at`: the Score's
 * first track on the queue for the level the battle goes back to, which the end of the battle resumes instead. With
 * no such track the deck has nothing to resume. Decks the battle doesn't hold are left out, as before.
 */
export function reheld<T extends { deck: DeckId; sound: string; queue?: QueueId }>(
  held: readonly T[], deck: DeckId, at: { queue: QueueId; sound?: string },
): { deck: DeckId; sound: string; queue?: QueueId }[] {
  return held.flatMap(h => (h.deck !== deck ? [h] : at.sound ? [{ ...h, sound: at.sound, queue: at.queue }] : []));
}

/**
 * The held list with a deck's entry put back as it was before a Score load changed it (undoing the load): `entry`,
 * or none. Other decks are left as they are.
 */
export function restoreHeld<T extends { deck: DeckId }>(held: readonly T[], deck: DeckId, entry: T | undefined): T[] {
  const rest = held.filter(h => h.deck !== deck);
  return entry ? [...rest, entry] : rest;
}

/**
 * What a reload does with the Battle deck: `back` blends back from a combat's battle whose combat is over; `in`
 * finishes a blend in that the reload cut short (A and B would otherwise stay part-heard under it, never paused);
 * `out` fades out a blend left on with no battle. Null: leave it as it is.
 */
export function recovery(run: { combat?: boolean } | null, combatRunning: boolean, blend: number): "back" | "in" | "out" | null {
  if (run?.combat && !combatRunning) return "back";
  if (run && blend < 1) return "in";
  if (!run && blend > 0) return "out";
  return null;
}
