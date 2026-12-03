/**
 * Time of day: Day or Night, one for the whole table. Two sound scenes with the same location, one marked Day and one
 * Night, are one place: when the time changes, the one that's playing fades to the other. A scene with a location and
 * no time ("Any time") never swaps, and neither does a scene with no location.
 *
 * Pure parts, unit-tested. The time is stored on "Music Deck – Ambient" (scenes.ts) and set by day-night.ts.
 */

export const TIMES = ["day", "night"] as const;
export type TimeOfDay = (typeof TIMES)[number];

export const TIME_NAMES: Record<TimeOfDay, string> = { day: "Day", night: "Night" };

export const isTime = (x: unknown): x is TimeOfDay => x === "day" || x === "night";

/** The flag as stored: Day until it's first set, or when it's unreadable. */
export const readTime = (raw: unknown): TimeOfDay => (raw === "night" ? "night" : "day");

export const otherTime = (time: TimeOfDay): TimeOfDay => (time === "day" ? "night" : "day");

/** A location as it's kept and shown: what was typed, without the spaces round it. Undefined when that leaves nothing. */
export function cleanLocation(raw: unknown): string | undefined {
  return typeof raw === "string" && raw.trim() ? raw.trim() : undefined;
}

/**
 * What two locations are compared by, so "Forest", "forest" and " Forest " are one place: trimmed, spaces inside
 * run together, and no capitals. "" for no location.
 */
export function locationKey(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().replace(/\s+/g, " ").toLowerCase() : "";
}

/** What the partner search reads of a scene. */
export interface Placed {
  id: string;
  location?: string;
  time?: TimeOfDay;
}

/** The locations in use, each once, as first typed, in the scenes' order. The scene editor suggests them. */
export function locationsOf(scenes: readonly Placed[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const { location } of scenes) {
    const key = locationKey(location);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(cleanLocation(location)!);
  }
  return out;
}

/**
 * The scene that takes over from `scene` when the time becomes `time`: the first other scene in the list at the same
 * location and marked `time`. `canPlay` says whether a scene has anything to play; one that doesn't is passed over,
 * so the place never swaps to silence. Undefined when `scene` has no location or no time, is already at `time`, or
 * nothing can take over.
 */
export function partnerOf<T extends Placed>(scenes: readonly T[], scene: Placed, time: TimeOfDay, canPlay: (s: T) => boolean = () => true): T | undefined {
  const key = locationKey(scene.location);
  if (!key || !isTime(scene.time) || scene.time === time) return undefined;
  return scenes.find(s => s.id !== scene.id && s.time === time && locationKey(s.location) === key && canPlay(s));
}

/**
 * Another scene already at this location and time, for the editor's warning: the first in the list that isn't
 * `sceneId`. Undefined with no location, with "Any time", or when the place is free.
 */
export function clashOf<T extends Placed>(scenes: readonly T[], sceneId: string | undefined, location: unknown, time: unknown): T | undefined {
  const key = locationKey(location);
  if (!key || !isTime(time)) return undefined;
  return scenes.find(s => s.id !== sceneId && s.time === time && locationKey(s.location) === key);
}

/** The line a map's darkness crosses between Day and Night. */
export const DARKNESS_LINE = 0.5;

/** The side of the line a darkness level is on. Exactly on the line counts as Day, as a map nobody has darkened is. */
export const sideOf = (darkness: unknown): TimeOfDay => (typeof darkness === "number" && darkness > DARKNESS_LINE ? "night" : "day");

/**
 * A map's darkness moved to `darkness`, and it was on `side` before: the side it crossed to, or null when it didn't
 * cross. It has to pass the line. Stopping exactly on it stays on the side it came from, so a darkness that moves in
 * small steps changes the time once, and one that rests on the line doesn't flicker.
 */
export function crossed(side: TimeOfDay, darkness: unknown): TimeOfDay | null {
  if (typeof darkness !== "number" || Number.isNaN(darkness) || darkness === DARKNESS_LINE) return null;
  const now = darkness > DARKNESS_LINE ? "night" : "day";
  return now === side ? null : now;
}
