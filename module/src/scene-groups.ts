/**
 * Scene groups: the GM's own sets of sound scenes in the Ambient tab, and the same scenes arranged by location.
 *
 * A group is a name on each of its scenes (`group`). There is no list of groups, so an empty group can't exist and
 * deleting a scene leaves nothing behind. Names are compared loosely, as locations are: "Travel", "travel" and
 * " Travel " are one group. A group's scenes sit next to each other in the one scenes list, and everything here that
 * moves or groups a scene keeps them so. A list where they don't (an older macro wrote it) is still drawn with each
 * group in one piece, at its first scene, and the next move puts it right (gathered).
 *
 * Pure parts, unit-tested. The commands that write are in scenes.ts, and the tab's drawing in ui/view-model.ts.
 */
import { cleanLocation, locationKey } from "./time-of-day";

/** The longest group name kept. The scene editor's field and the name dialog stop there too. */
export const GROUP_MAX = 40;

/** What a new group is called when nothing better is known. */
export const NEW_GROUP = "New group";

/** A group's name as it's kept and shown: what was typed, without the spaces round it, cut at 40. Undefined for none. */
export function cleanGroup(raw: unknown): string | undefined {
  return typeof raw === "string" ? cleanLocation(raw.trim().slice(0, GROUP_MAX)) : undefined;
}

/** What two group names are compared by, as locations are (time-of-day.ts locationKey). "" for no group. */
export const groupKey = (raw: unknown): string => locationKey(cleanGroup(raw));

/** What the arranging reads of a scene. */
export interface Grouped {
  id: string;
  group?: string;
}

/** A scene outside any group, or a group with its scenes, as the Ambient tab lists them. */
export type Block<T> =
  | { kind: "scene"; scene: T }
  | { kind: "group"; key: string; name: string; scenes: T[] };

/**
 * The scenes as My groups lists them: each scene outside a group in its place, and each group once, at its first
 * scene, with every scene of that name under it, wherever in the list they are. The group's name is spelled as its
 * first scene has it.
 */
export function arrangeGroups<T extends Grouped>(scenes: readonly T[]): Block<T>[] {
  const blocks: Block<T>[] = [];
  const byKey = new Map<string, T[]>();
  for (const scene of scenes) {
    const key = groupKey(scene.group);
    if (!key) {
      blocks.push({ kind: "scene", scene });
      continue;
    }
    let members = byKey.get(key);
    if (!members) {
      members = [];
      byKey.set(key, members);
      blocks.push({ kind: "group", key, name: cleanGroup(scene.group)!, scenes: members });
    }
    members.push(scene);
  }
  return blocks;
}

/** One location's scenes. `key` is "" for the scenes with no location. */
export interface Section<T> {
  key: string;
  name: string;
  scenes: T[];
}

/** The heading of the scenes with no location, in the By location view. */
export const NO_LOCATION = "No location";

/**
 * The scenes as By location lists them: one section for each location, in the order the locations first appear,
 * each scene in the list's order. Scenes with no location come last, under "No location".
 */
export function arrangeLocations<T extends { id: string; location?: string }>(scenes: readonly T[]): Section<T>[] {
  const sections: Section<T>[] = [];
  const byKey = new Map<string, T[]>();
  const none: T[] = [];
  for (const scene of scenes) {
    const key = locationKey(scene.location);
    if (!key) {
      none.push(scene);
      continue;
    }
    let members = byKey.get(key);
    if (!members) {
      members = [];
      byKey.set(key, members);
      sections.push({ key, name: cleanLocation(scene.location)!, scenes: members });
    }
    members.push(scene);
  }
  return none.length ? [...sections, { key: "", name: NO_LOCATION, scenes: none }] : sections;
}

/** The group names in use, each once, as first typed, in the scenes' order. The scene editor offers them. */
export function groupsOf(scenes: readonly Grouped[]): string[] {
  return arrangeGroups(scenes).flatMap(block => (block.kind === "group" ? [block.name] : []));
}

const flat = <T>(blocks: readonly Block<T>[]): T[] => blocks.flatMap(block => (block.kind === "group" ? block.scenes : [block.scene]));

/** `next` when it differs from `scenes`, else `scenes` itself, so a command can tell that nothing is to be written. */
const changed = <T>(scenes: T[], next: T[]): T[] =>
  next.length === scenes.length && next.every((s, i) => s === scenes[i]) ? scenes : next;

/**
 * The scenes with each group's scenes next to each other, the group where its first scene was. Returns `scenes`
 * itself when they already are, which is always so in a world with no groups.
 */
export function gathered<T extends Grouped>(scenes: T[]): T[] {
  return changed(scenes, flat(arrangeGroups(scenes)));
}

/** The scene with this group name, or with none. The same object when that is what it has. */
function withGroup<T extends Grouped>(scene: T, name: string | undefined): T {
  if (scene.group === name) return scene;
  const { group: _group, ...rest } = scene;
  return (name ? { ...rest, group: name } : rest) as T;
}

/**
 * The scenes with `id` moved to sit just before `beforeId`, or to the end (`null`), and in the group it lands in.
 *
 * `group` left out: it takes the group of the gap. Between two scenes of one group it joins that group, and anywhere
 * else it is in none. So the gap above a group's first scene is outside the group, and so is the one under its last.
 * `null`: in no group. A name: in that group. It then goes before `beforeId` when that scene is in the group, and
 * after the group's last scene otherwise, so a name alone means "last in the group". A name no scene has yet starts
 * a group where the scene lands.
 *
 * Returns `scenes` itself when nothing changes. With no groups anywhere this is `reorder` (scenes.ts).
 */
export function placed<T extends Grouped>(scenes: T[], id: string, beforeId: string | null, group?: string | null): T[] {
  const list = gathered(scenes);
  const from = list.findIndex(s => s.id === id);
  if (from < 0) return scenes;
  const moved = list[from];
  const rest = list.filter(s => s.id !== id);
  let at = beforeId === null ? rest.length : beforeId === id ? from : rest.findIndex(s => s.id === beforeId);
  if (at < 0) return scenes;
  let name: string | undefined;
  if (group === undefined) {
    const key = groupKey(rest[at]?.group);
    if (key && groupKey(rest[at - 1]?.group) === key) name = cleanGroup(rest[at].group);
  } else if (group !== null) {
    const key = groupKey(group);
    const members = rest.filter(s => groupKey(s.group) === key);
    // The group keeps the spelling its scenes have, the moved scene's own when it is the only one.
    name = members.length ? cleanGroup(members[0].group) : groupKey(moved.group) === key ? cleanGroup(moved.group) : cleanGroup(group);
    if (members.length && groupKey(rest[at]?.group) !== key) at = rest.indexOf(members.at(-1)!) + 1;
    // The only scene of its group, dropped into that group: it is already there, so it stays where it is.
    else if (!members.length && groupKey(moved.group) === key && beforeId === null) at = from;
  }
  return changed(scenes, gathered([...rest.slice(0, at), withGroup(moved, name), ...rest.slice(at)]));
}

/**
 * The scenes with `id` put in a group by name alone, or taken out of its group (`null`), moving it as little as that
 * needs. Joining a group that has scenes puts it after the last of them. A name no other scene has starts a group
 * where the scene is. A scene that leaves from the middle of its group goes just below it. Returns `scenes` itself
 * when nothing changes, and for a name that isn't one.
 */
export function regrouped<T extends Grouped>(scenes: T[], id: string, group: string | null): T[] {
  const scene = scenes.find(s => s.id === id);
  const name = group === null ? undefined : cleanGroup(group);
  if (!scene || (group !== null && !name)) return scenes;
  const was = groupKey(scene.group);
  // Already in that group, however the name was spelled: the group's spelling is changed by renaming it.
  if (name && groupKey(name) === was) return scenes;
  return changed(scenes, rejoined(scenes.map(s => (s === scene ? withGroup(s, name) : s)), id, was));
}

/**
 * Scene `id` has just been given the group it now carries, and had `wasKey` before: the scenes with it where that
 * group is. The scene editor's save comes here (scenes.ts setScene), since it writes the name as a field. A scene that
 * joins a group takes that group's spelling and goes after its last scene. Otherwise it stays where it is, and
 * gathering the list puts a scene that left the middle of a group just below it.
 */
export function rejoined<T extends Grouped>(scenes: T[], id: string, wasKey: string): T[] {
  const scene = scenes.find(s => s.id === id);
  const key = groupKey(scene?.group);
  if (!scene || !key || key === wasKey) return gathered(scenes);
  const rest = scenes.filter(s => s.id !== id);
  const members = rest.filter(s => groupKey(s.group) === key);
  if (!members.length) return gathered(scenes);
  const at = rest.indexOf(members.at(-1)!) + 1;
  return gathered([...rest.slice(0, at), withGroup(scene, cleanGroup(members[0].group)), ...rest.slice(at)]);
}

/**
 * Scene `id` dropped onto scene `withId`: the two become the group `name`, the dropped one right after the other.
 * When `name` is already a group, both join it at its end instead, the scene dropped onto first. Returns `scenes`
 * itself for a scene dropped on itself, a scene that's gone, or a name that isn't one.
 */
export function paired<T extends Grouped>(scenes: T[], id: string, withId: string, name: string): T[] {
  const clean = cleanGroup(name);
  const list = gathered(scenes);
  const dropped = list.find(s => s.id === id);
  const onto = list.find(s => s.id === withId);
  if (!clean || !dropped || !onto || id === withId) return scenes;
  const key = groupKey(clean);
  const rest = list.filter(s => s !== dropped && s !== onto);
  const members = rest.filter(s => groupKey(s.group) === key);
  const spelled = members.length ? cleanGroup(members[0].group)! : clean;
  const pair = [withGroup(onto, spelled), withGroup(dropped, spelled)];
  const at = members.length ? rest.indexOf(members.at(-1)!) + 1 : list.indexOf(onto) - (list.indexOf(dropped) < list.indexOf(onto) ? 1 : 0);
  return changed(scenes, gathered([...rest.slice(0, at), ...pair, ...rest.slice(at)]));
}

/** `blocks` with the one at `index` swapped with its neighbour above (-1) or below (1), or null at an end. */
function swapped<T>(blocks: readonly Block<T>[], index: number, by: -1 | 1): Block<T>[] | null {
  const to = index + by;
  if (index < 0 || to < 0 || to >= blocks.length) return null;
  const next = [...blocks];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/**
 * The scenes with `id` moved one step up (-1) or down (1). A scene in a group moves among that group's scenes and
 * stops at its first and last place. A scene outside a group steps over its whole neighbour, a scene or a group.
 * Returns `scenes` itself when it can't move that way. With no groups anywhere this is `reorder` to `stepBefore`.
 */
export function stepped<T extends Grouped>(scenes: T[], id: string, by: -1 | 1): T[] {
  const blocks = arrangeGroups(gathered(scenes));
  const scene = scenes.find(s => s.id === id);
  if (!scene) return scenes;
  const key = groupKey(scene.group);
  if (!key) {
    const next = swapped(blocks, blocks.findIndex(b => b.kind === "scene" && b.scene === scene), by);
    return next ? changed(scenes, flat(next)) : scenes;
  }
  const next = blocks.map(block => {
    if (block.kind !== "group" || block.key !== key) return block;
    const at = block.scenes.indexOf(scene);
    const to = at + by;
    if (to < 0 || to >= block.scenes.length) return block;
    const members = [...block.scenes];
    [members[at], members[to]] = [members[to], members[at]];
    return { ...block, scenes: members };
  });
  return next.every((block, i) => block === blocks[i]) ? scenes : changed(scenes, flat(next));
}

/**
 * The scenes with the whole group `name` moved to sit just before the scene `beforeId`, or to the end (`null`). When
 * that scene is in another group, the moved group goes before that whole group. Returns `scenes` itself when nothing
 * moves: no such group, a scene that's gone, or a scene of the group itself.
 */
export function movedGroup<T extends Grouped>(scenes: T[], name: string, beforeId: string | null): T[] {
  const key = groupKey(name);
  const blocks = arrangeGroups(gathered(scenes));
  const group = blocks.find(b => b.kind === "group" && b.key === key);
  if (!key || !group) return scenes;
  const rest = blocks.filter(b => b !== group);
  const holds = (block: Block<T>) => (block.kind === "group" ? block.scenes.some(s => s.id === beforeId) : block.scene.id === beforeId);
  const at = beforeId === null ? rest.length : rest.findIndex(holds);
  if (at < 0) return scenes;
  return changed(scenes, flat([...rest.slice(0, at), group, ...rest.slice(at)]));
}

/** The scenes with the whole group `name` stepped over its neighbour above (-1) or below (1), a scene or a group. */
export function steppedGroup<T extends Grouped>(scenes: T[], name: string, by: -1 | 1): T[] {
  const key = groupKey(name);
  const blocks = arrangeGroups(gathered(scenes));
  const next = key ? swapped(blocks, blocks.findIndex(b => b.kind === "group" && b.key === key), by) : null;
  return next ? changed(scenes, flat(next)) : scenes;
}

/**
 * The scenes with the group `name` called `to`. When `to` is already another group, the two become one, under the
 * new spelling. Returns `scenes` itself when there is no such group, `to` isn't a name, or nothing changes.
 */
export function renamed<T extends Grouped>(scenes: T[], name: string, to: string): T[] {
  const from = groupKey(name);
  const clean = cleanGroup(to);
  if (!from || !clean || !scenes.some(s => groupKey(s.group) === from)) return scenes;
  const keys = new Set([from, groupKey(clean)]);
  return changed(scenes, gathered(scenes.map(s => (keys.has(groupKey(s.group)) ? withGroup(s, clean) : s))));
}

/** The scenes with the group `name` gone: its scenes stay where they are, in no group. */
export function ungrouped<T extends Grouped>(scenes: T[], name: string): T[] {
  const key = groupKey(name);
  if (!key) return scenes;
  return changed(scenes, scenes.map(s => (groupKey(s.group) === key ? withGroup(s, undefined) : s)));
}

/**
 * Where a scene sits, in words for a screen reader. In a group: "Forest Day, 2 of 3 in Forest". Outside one, its
 * place among the scenes and groups of the list: "Camp, 2 of 5". Null when it's gone.
 */
export function placeText(scenes: readonly (Grouped & { name: string })[], id: string): string | null {
  const blocks = arrangeGroups(scenes);
  for (const [i, block] of blocks.entries()) {
    if (block.kind === "scene") {
      if (block.scene.id === id) return `${block.scene.name}, ${i + 1} of ${blocks.length}`;
      continue;
    }
    const at = block.scenes.findIndex(s => s.id === id);
    if (at >= 0) return `${block.scenes[at].name}, ${at + 1} of ${block.scenes.length} in ${block.name}`;
  }
  return null;
}

/** Where a group sits, in words for a screen reader: "Forest, a group of 3 scenes, 2 of 5". Null when it's gone. */
export function groupPlaceText(scenes: readonly Grouped[], name: string): string | null {
  const key = groupKey(name);
  const blocks = arrangeGroups(scenes);
  const at = blocks.findIndex(b => b.kind === "group" && b.key === key);
  const block = blocks[at];
  if (!key || block?.kind !== "group") return null;
  const count = block.scenes.length;
  return `${block.name}, a group of ${count} scene${count === 1 ? "" : "s"}, ${at + 1} of ${blocks.length}`;
}

/**
 * The name the dialog offers when one scene is dropped onto another: their location when both have the same one,
 * else "New group". "New group" is never offered twice: with one already there it is "New group 2", and so on, so
 * a second pair doesn't fall into the first by accident. A shared location is offered as it is, a group of that name
 * or not, since those scenes belong together.
 */
export function suggestedGroupName(
  a: { location?: string } | undefined, b: { location?: string } | undefined, scenes: readonly Grouped[],
): string {
  const key = locationKey(a?.location);
  if (key && key === locationKey(b?.location)) return cleanGroup(a!.location) ?? NEW_GROUP;
  const taken = new Set(scenes.map(s => groupKey(s.group)));
  let name = NEW_GROUP;
  for (let n = 2; taken.has(groupKey(name)); n++) name = `${NEW_GROUP} ${n}`;
  return name;
}

/**
 * The line under a group name field when the name typed is already another group's. Plain text, for `textContent`.
 * `joins`: what happens then, in a sentence. `own`: the group being renamed, which may keep its name.
 */
export function mergeNote(scenes: readonly Grouped[], typed: string, joins: string, own?: string): string {
  const key = groupKey(typed);
  if (!key || key === groupKey(own)) return "";
  const block = arrangeGroups(scenes).find(b => b.kind === "group" && b.key === key);
  return block?.kind === "group" ? `${block.name} is already a group. ${joins}` : "";
}

/* -------------------------------------------- */
/*  Dragging                                    */
/* -------------------------------------------- */

/** A box's top and bottom on the page, as getBoundingClientRect gives them. */
export interface Span {
  top: number;
  bottom: number;
}

/** What the drop reads of the list as it's drawn: each scene outside a group, and each group with its scenes. */
export type DropBlock =
  | { kind: "scene"; id: string; box: Span; head: Span }
  /** `open`: its scenes are showing. Folded, their boxes mean nothing and only their ids are read. */
  | { kind: "group"; key: string; open: boolean; box: Span; head: Span; scenes: readonly { id: string; box: Span }[] };

/** What is being dragged: a scene by its id, or a group by its key. */
export type Dragged = { scene: string } | { group: string };

/**
 * Where a drag would land.
 * - `gap`: in the gap above block `index` of the list (the number of blocks: under the last). The insertion line.
 * - `pair`: on the scene `with`. The two become a group. A dashed outline round that scene's header.
 * - `join`: in the group `group`, before its scene `before` or last (`null`). A dashed outline round the group.
 */
export type DropTarget =
  | { kind: "gap"; index: number }
  | { kind: "pair"; with: string }
  | { kind: "join"; group: string; before: string | null };

const middle = (span: Span) => (span.top + span.bottom) / 2;

/**
 * Where a drag at height `y` would land among `blocks`, which are in the list's order from the top. Null over nothing
 * that takes it: an empty list, or a scene held over itself.
 *
 * A scene dragged over a scene outside a group: the middle half of that scene's header pairs the two, the top quarter
 * is the gap above it, and everything under the middle half is the gap below. Over a group: the top quarter of its
 * header is the gap above the group, the rest of the header joins it as its last scene, and under the header the
 * scene goes into the gap between the group's scenes that it is nearest to. The space under the group's last scene
 * is still inside its box, so it joins as the last scene, and the gap below the group starts where the box ends. A
 * folded group shows no scenes: its header's top quarter is the gap above, its middle half joins, and the rest is
 * the gap below.
 *
 * A group dragged over anything lands in a gap of the list: above the block under it from that block's upper half,
 * below it from the lower half. A group never goes into a group.
 */
export function dropTarget(y: number, blocks: readonly DropBlock[], dragged: Dragged): DropTarget | null {
  if (!blocks.length) return null;
  for (const [index, block] of blocks.entries()) {
    if (y < block.box.top) return { kind: "gap", index };
    if (y > block.box.bottom) continue;
    if ("group" in dragged) return { kind: "gap", index: y < middle(block.box) ? index : index + 1 };
    const quarter = (block.head.bottom - block.head.top) / 4;
    if (y < block.head.top + quarter) return { kind: "gap", index };
    const inMiddle = y <= block.head.bottom - quarter;
    if (block.kind === "scene") {
      if (!inMiddle) return { kind: "gap", index: index + 1 };
      return block.id === dragged.scene ? null : { kind: "pair", with: block.id };
    }
    if (!block.open) return inMiddle ? { kind: "join", group: block.key, before: null } : { kind: "gap", index: index + 1 };
    if (y <= block.head.bottom) return { kind: "join", group: block.key, before: null };
    const before = block.scenes.find(scene => y <= middle(scene.box));
    return { kind: "join", group: block.key, before: before?.id ?? null };
  }
  return { kind: "gap", index: blocks.length };
}

/**
 * What a drop does, as the command to send (scenes.ts).
 * - `place`: moveScene(id, before, group).
 * - `pair`: ask for a name, then groupScenes(id, with, name).
 * - `moveGroup`: moveGroup(group, before).
 */
export type DropMove =
  | { do: "place"; id: string; before: string | null; group: string | null }
  | { do: "pair"; id: string; with: string }
  | { do: "moveGroup"; group: string; before: string | null };

/**
 * The command for a drop on `target`, or null when it would change nothing, so no line is drawn and nothing is sent.
 * `scenes` is the list as stored, and `blocks` the list as drawn, which `target` was worked out from.
 */
export function dropMove(scenes: readonly Grouped[], blocks: readonly DropBlock[], dragged: Dragged, target: DropTarget): DropMove | null {
  const list = [...scenes];
  /** The first scene of the block under a gap: what a scene or a group dropped there goes before. */
  const under = (index: number): string | null => {
    const block = blocks[index];
    return !block ? null : block.kind === "scene" ? block.id : block.scenes[0]?.id ?? null;
  };
  if ("group" in dragged) {
    if (target.kind !== "gap") return null;
    const before = under(target.index);
    return movedGroup(list, dragged.group, before) === list ? null : { do: "moveGroup", group: dragged.group, before };
  }
  const id = dragged.scene;
  if (target.kind === "pair") return target.with === id || !list.some(s => s.id === target.with) ? null : { do: "pair", id, with: target.with };
  const move = target.kind === "gap"
    ? { before: under(target.index), group: null }
    : { before: target.before, group: target.group };
  return placed(list, id, move.before, move.group) === list ? null : { do: "place", id, ...move };
}
