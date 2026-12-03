/**
 * Setting the table's time of day, Day or Night (time-of-day.ts), from the tab's switch, a keybinding or a macro, and
 * following a map's darkness. Active GM only.
 *
 * A change swaps each playing sound scene that has a partner for the new time at its location (scenes.changeTime).
 * Decks, scores and General ignore the time. Other code can listen for TIME_HOOK ("musicDeck.timeOfDay", called with
 * the time and the one before) on the active GM's client.
 *
 * A map can follow its own darkness: "Time of day follows this map's darkness" in its configuration (scene-sound.ts).
 * It is off by default, because a dungeon is dark at noon. Only the active map counts, not the one you're looking at.
 */
import { MODULE_ID } from "./live-gain";
import { TIME_HOOK, changeTime, timeOf } from "./scenes";
import { DARKNESS_LINE, crossed, isTime, otherTime, sideOf, type TimeOfDay } from "./time-of-day";

export { TIME_HOOK };

/** Flag on a map: the time of day follows its darkness. */
export const FOLLOW_FLAG = "followDarkness";

const isActiveGM = () => !!game.users.activeGM?.isSelf;

/** The time now: Day until it's first set. */
export const timeOfDay = (): TimeOfDay => timeOf();

/**
 * Set the time, or "flip" it. It always acts, even when the table is already at that time: a Night scene you started
 * by hand during the day swaps when you press Day again.
 */
export async function setTime(choice: TimeOfDay | "flip"): Promise<void> {
  if (!isActiveGM()) return;
  if (choice !== "flip" && !isTime(choice)) return;
  await changeTime(now => (choice === "flip" ? otherTime(now) : choice));
}

/**
 * Which side of the line each map's darkness is on, as this client last saw it. Kept in memory, per map id. The
 * watcher acts only when a map crosses to the other side, so a darkness that moves in small steps can't undo a press
 * on the switch at every step.
 */
const sides = new Map<string, TimeOfDay>();

const darknessOf = (map: any): unknown => map?.environment?.darknessLevel;

/** Whether a map has "Time of day follows this map's darkness" ticked. */
export const followsDarkness = (map: any): boolean => !!map?.getFlag?.(MODULE_ID, FOLLOW_FLAG);

/**
 * Note the side each of these maps is on now. Foundry changes a map before it tells anyone, so a map has to be seen
 * before its darkness moves for the move to count as a crossing: every map is noted on ready, and a map again as it
 * becomes the active one.
 */
export function rememberSides(maps: Iterable<any>): void {
  for (const map of maps) if (map?.id) sides.set(map.id, sideNow(map));
}

/**
 * The side a map is on, read from its darkness as it is. A map resting exactly on the line is on neither, and a
 * crossing leaves it on the side it came from, so it is read as the side the table's time says.
 */
function sideNow(map: any): TimeOfDay {
  const darkness = darknessOf(map);
  if (darkness !== DARKNESS_LINE) return sideOf(darkness);
  try { return timeOf(); } catch { return "day"; }
}

/** The side this client remembers for a map. One seen for the first time reads its darkness as it is now. */
export function sideFor(map: any): TimeOfDay {
  if (!sides.has(map.id)) sides.set(map.id, sideNow(map));
  return sides.get(map.id)!;
}

/**
 * Turn "Time of day follows this map's darkness" on or off for the active map: the Follow map button beside the tab's
 * Time of day switch. The watcher below hears the change and sets the time. Active GM only.
 */
export async function toggleFollow(): Promise<void> {
  if (!isActiveGM()) return;
  const map = game.scenes?.active;
  if (!map) return;
  await map.setFlag(MODULE_ID, FOLLOW_FLAG, !followsDarkness(map));
}

/**
 * The darkness watcher: a map was updated, with `changed` as Foundry gives it to Scene#_onUpdate on every client.
 * When the darkness crosses the line, the side is noted, and the time of day follows if this is the active map, it
 * has opted in and this is the active GM's client. An update that carries the active flag is an activation, which
 * the map's sound scene handles once (scene-sound.ts). While a map's darkness is locked Foundry drops the darkness
 * from the update, so nothing arrives here.
 *
 * Opting in counts too: when the box is ticked on the active map, the time turns to the side the map is on now, if
 * it isn't there already. A map that is already dark doesn't have to cross the line first.
 */
export function mapUpdated(map: any, changed: any): void {
  // A copy of a map in a compendium can carry the same id as the map in the world. It is never the table's map.
  if (map?.pack) return;
  const darkness = changed?.environment?.darknessLevel;
  const to = typeof darkness === "number" ? crossed(sideFor(map), darkness) : null;
  if (to) sides.set(map.id, to);
  const ticked = !to && changed?.flags?.[MODULE_ID]?.[FOLLOW_FLAG] === true;
  if (!to && !ticked) return;
  if ("active" in changed) return;
  if (!isActiveGM() || game.scenes?.active?.id !== map.id || !followsDarkness(map)) return;
  const time = to ?? sideFor(map);
  if (ticked && time === timeOf()) return;
  changeTime(() => time).catch(e => console.error("Music Deck | couldn't follow the map's darkness", e));
}
