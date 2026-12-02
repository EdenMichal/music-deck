/**
 * Tension: one level for the whole table, Calm, Tense or Battle. A scene layer can say which levels it plays at
 * (the scene editor's C, T and B), so a level change fades some layers in and others out. Battle comes with the
 * Battle deck: Begin Combat and the deck's ▶ set it, and the end of the battle goes back to the level before.
 *
 * Pure parts, unit-tested. The level is stored on "Music Deck – Ambient" (scenes.ts) and set by tension.ts.
 */

export const LEVELS = ["calm", "tense", "battle"] as const;
export type TensionLevel = (typeof LEVELS)[number];

/** The stored level, and the level to go back to when a battle ends (null when none is waiting). */
export interface TensionState {
  level: TensionLevel;
  back: TensionLevel | null;
}

export const CALM: TensionState = { level: "calm", back: null };

export const LEVEL_NAMES: Record<TensionLevel, string> = { calm: "Calm", tense: "Tense", battle: "Battle" };

export const isLevel = (x: unknown): x is TensionLevel => typeof x === "string" && (LEVELS as readonly string[]).includes(x);

/** The flag as stored, or calm when it's missing or unreadable. */
export function readTension(raw: any): TensionState {
  const level = isLevel(raw?.level) ? raw.level : "calm";
  const back = isLevel(raw?.back) && raw.back !== "battle" ? raw.back : null;
  return { level, back: level === "battle" ? back ?? "calm" : null };
}

/**
 * The levels a scene layer plays at, as stored: only real levels, each once, in order. Every level (or none, or
 * nothing readable) is stored as nothing, so a layer made before levels existed plays at all of them.
 */
export function normalizeAt(at: unknown): TensionLevel[] | undefined {
  if (!Array.isArray(at)) return undefined;
  const levels = LEVELS.filter(l => at.includes(l));
  return levels.length && levels.length < LEVELS.length ? levels : undefined;
}

/** Whether a layer with these levels plays at `level`. No levels, or no level given, means it always does. */
export const playsAt = (at: readonly TensionLevel[] | undefined, level?: TensionLevel): boolean =>
  !level || !at || at.includes(level);

/** A layer's tag in the Ambient tab while it waits for another level, e.g. "Tense" or "Tense, Battle". */
export const waitLabel = (at: readonly TensionLevel[]): string => at.map(l => LEVEL_NAMES[l]).join(", ");

/** A battle begins: the level goes to Battle and remembers where it was (a battle already on keeps its own). */
export function battleBegins(state: TensionState): TensionState {
  return state.level === "battle" ? state : { level: "battle", back: state.level };
}

/**
 * A battle ends (combat over, Back to A/B, or Calm or Tense chosen during it): back to `to` if given, else the level
 * before the battle. Outside a battle, only `to` changes anything.
 */
export function battleEnds(state: TensionState, to?: Exclude<TensionLevel, "battle">): TensionState {
  if (to) return { level: to, back: null };
  return state.level === "battle" ? { level: state.back ?? "calm", back: null } : state;
}

/** Step: Calm and Tense flip; from Battle it goes back to the level before the battle. */
export function stepLevel(state: TensionState): TensionLevel {
  if (state.level === "battle") return state.back ?? "calm";
  return state.level === "calm" ? "tense" : "calm";
}

/**
 * After a reload the level and the Battle deck must agree. `battleOn`: a battle is on and stays on. Battle with no
 * battle goes back; a battle with another level (one begun before levels existed) becomes Battle. Null: as it is.
 */
export function recoverTension(state: TensionState, battleOn: boolean): TensionState | null {
  if (battleOn && state.level !== "battle") return battleBegins(state);
  if (!battleOn && state.level === "battle") return battleEnds(state);
  return null;
}
