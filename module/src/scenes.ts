/**
 * Sound scenes: a named group of ambient layers, recalled with a fade. Since v2.29 each
 * scene owns its layers: the Ambient tab shows them under the scene, a layer's level is its own volume, and two
 * scenes that want rain each have their own rain layer. "Night Camp" might be a quiet campfire + crickets;
 * recalling it fades those in and every other scene's layers out. Layers no scene owns are General (v2.31): they
 * play alongside any scene, and can follow a Library folder (general.ts).
 *
 * Scenes are a flag on "Music Deck – Ambient", so world backups keep them. GM only.
 * The fade is the Ambient playlist's own `fade` (set by ensurePlaylists), which Foundry applies on every
 * client when a layer starts or stops; the Ambient Dial's level, mute and Panic still apply on top as live gains.
 */
import { createSounds, playlistFor, queueOf } from "./channels";
import { layerOwners, revivedSceneVols } from "./crossfader";
import { MODULE_ID, getMix, setMix } from "./live-gain";
import { normalizeAt, playsAt, readTension, type TensionLevel, type TensionState } from "./tension-level";
import { cleanGroup, groupKey, movedGroup, paired, placed, regrouped, rejoined, renamed, stepped, steppedGroup, ungrouped } from "./scene-groups";
import { cleanLocation, isTime, partnerOf, readTime, type TimeOfDay } from "./time-of-day";

export { groupPlaceText, placeText } from "./scene-groups";

export interface SceneLayer {
  /** Ambient layer (PlaylistSound) id. */
  id: string;
  /**
   * A level to give the layer. Stored scenes no longer keep one (since v2.29 a layer's level is its own volume);
   * it's read from scenes saved before then, and the scene editor passes it to setScene.
   */
  volume?: number;
  /** Turned off in this scene (v2.31): recalling the scene leaves it off until you turn it on again. */
  off?: boolean;
  /** The tension levels it plays at (tension-level.ts). Missing means every level, so older scenes play as before. */
  at?: TensionLevel[];
}

/**
 * A scene's optional fields. Each is stored only when it's set, and read back only when it's valid (sceneFields).
 * A field added later goes here and in VALID, and travels the same way.
 */
export interface SceneFields {
  /** The scene's colour in the Ambient tab: `#` and six hex digits, lower case. */
  color?: string;
  /** The place it belongs to, as typed. Scenes whose locations match loosely are one place (time-of-day.ts). */
  location?: string;
  /** Its time of day at that location. None is "Any time": the scene never swaps. Kept only with a location. */
  time?: TimeOfDay;
  /** The group it sits in, in the Ambient tab, by the group's name as typed. Scenes whose names match loosely are one group (scene-groups.ts). */
  group?: string;
}

export interface SoundScene extends SceneFields {
  id: string;
  name: string;
  layers: SceneLayer[];
}

/** What setScene takes: a scene whose optional fields may be left out (keep what's stored) or `null` (clear it). */
export type SceneEdit = Omit<SoundScene, keyof SceneFields> & { [K in keyof SceneFields]?: SceneFields[K] | null };

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Each optional field's value when it's valid, and undefined when it isn't. */
const VALID: { [K in keyof SceneFields]-?: (value: unknown) => SceneFields[K] | undefined } = {
  color: value => (typeof value === "string" && HEX_COLOR.test(value) ? value.toLowerCase() : undefined),
  location: cleanLocation,
  time: value => (isTime(value) ? value : undefined),
  group: cleanGroup,
};
const FIELDS = Object.keys(VALID) as (keyof SceneFields)[];

/** The fields that are set, in one order. A time means nothing without a location, so it goes when that does. */
function settled({ color, location, time, group }: SceneFields): SceneFields {
  return { ...(color ? { color } : {}), ...(location ? { location } : {}), ...(location && time ? { time } : {}), ...(group ? { group } : {}) };
}

/**
 * A scene's optional fields from anything stored or passed in: each one only when it's valid. A colour is valid only
 * as `#` and six hex digits. Everything that draws a scene reads it through here (scenesOf), which is what makes the
 * colour safe inside a `style` attribute. A location and a group name are free text: whatever shows one must escape
 * it.
 */
export function sceneFields(raw: any): SceneFields {
  return settled({
    color: VALID.color(raw?.color), location: VALID.location(raw?.location), time: VALID.time(raw?.time), group: VALID.group(raw?.group),
  });
}

/**
 * A scene's optional fields after a save. A field left out of `edit` keeps its stored value and `null` clears it, so
 * a macro written before a field existed can't wipe it. A value that isn't valid changes nothing. A time left
 * without a location is dropped.
 */
export function mergeFields(stored: SceneFields, edit: { [K in keyof SceneFields]?: SceneFields[K] | null }): SceneFields {
  const next: Record<string, unknown> = { ...sceneFields(stored) };
  for (const key of FIELDS) {
    if (edit[key] === null) delete next[key];
    else if (VALID[key](edit[key]) !== undefined) next[key] = VALID[key](edit[key]);
  }
  return settled(next);
}

const FLAG = "scenes";
/** The table's tension level, `{ level, back }`, beside the scenes (tension-level.ts). */
const TENSION = "tension";
/**
 * Scenes that are on but have no layer at the current tension level, so nothing of theirs plays. They still count
 * as playing (their keys stay lit), and the next level change brings their layers back.
 */
export const HELD_FLAG = "heldScenes";
/** Called with (level, previous) on the active GM's client after the tension level changes. */
export const TENSION_HOOK = "musicDeck.tension";
/** The table's time of day, "day" or "night", beside the scenes (time-of-day.ts). */
const TIME = "time";
/** Called with (time, previous) on the active GM's client after the time of day changes. */
export const TIME_HOOK = "musicDeck.timeOfDay";
/** Flag on a General layer that follows the General folder (general.ts), so syncing can add and remove it. */
export const GENERAL_FLAG = "general";
export const SCENE_FADE_MS = 2000;
/** Foundry stores a layer's volume in steps of 0.01, so anything closer than half a step is the same level. */
const LEVEL_EPSILON = 0.005;

/** A level as Foundry will store it on the layer. */
export const roundLevel = (volume: number) => Math.round(volume * 100) / 100;

/** A layer as stored: its id, and `off` and `at` only when they say something. */
const stored = ({ id, off, at }: SceneLayer): SceneLayer => {
  const levels = normalizeAt(at);
  return { id, ...(off ? { off: true } : {}), ...(levels ? { at: levels } : {}) };
};

/** A scene as read. Scenes saved before v2.14 listed layer ids only; an optional field that isn't valid is dropped. */
export function normalizeScene(raw: any): SoundScene {
  return {
    id: String(raw.id),
    name: String(raw.name ?? "Scene"),
    ...sceneFields(raw),
    layers: (raw.layers ?? []).map((l: any) => {
      if (typeof l === "string") return { id: l };
      const at = normalizeAt(l.at);
      return { id: String(l.id), volume: l.volume, ...(l.off ? { off: true } : {}), ...(at ? { at } : {}) };
    }),
  };
}

/**
 * What to change so exactly the scene's layers play at its levels. `volumes` holds every existing layer's
 * current volume; layers the scene names that no longer exist are ignored, and so are layers that wait for another
 * tension `level`.
 */
export function recallPlan(scene: readonly SceneLayer[], playing: readonly string[], volumes: Readonly<Record<string, number>>, level?: TensionLevel) {
  const target = scene.filter(l => l.id in volumes && playsAt(l.at, level));
  const ids = new Set(target.map(l => l.id));
  return {
    start: target.filter(l => !playing.includes(l.id)).map(l => l.id),
    stop: playing.filter(id => !ids.has(id)),
    levels: target
      .filter(l => l.volume !== undefined && Math.abs(volumes[l.id] - l.volume) > LEVEL_EPSILON)
      .map(l => ({ id: l.id, volume: l.volume! })),
  };
}

/** Which scene owns each layer: the first scene that lists it (scenes saved before v2.29 could share one). */
function owners(scenes: readonly SoundScene[]): Map<string, string> {
  const owner = new Map<string, string>();
  for (const scene of scenes) for (const { id } of scene.layers) if (!owner.has(id)) owner.set(id, scene.id);
  return owner;
}

/**
 * The Ambient tab's groups: each scene with the layers it owns, in the Ambient playlist's order (`layerIds`),
 * and the layers no scene owns. A layer a scene names that no longer exists is left out.
 */
export function groupLayers(scenes: readonly SoundScene[], layerIds: readonly string[]) {
  const owner = owners(scenes);
  return {
    groups: scenes.map(scene => ({ id: scene.id, layers: layerIds.filter(id => owner.get(id) === scene.id) })),
    unsorted: layerIds.filter(id => !owner.has(id)),
  };
}

/**
 * The scenes with `id` moved to sit just before `beforeId`, or to the end (`null`). Returns `scenes` itself when
 * nothing moves: an id that isn't there, or a scene put where it already is.
 */
export function reorder<T extends { id: string }>(scenes: T[], id: string, beforeId: string | null): T[] {
  const moved = scenes.find(s => s.id === id);
  if (!moved || beforeId === id) return scenes;
  const rest = scenes.filter(s => s.id !== id);
  const at = beforeId === null ? rest.length : rest.findIndex(s => s.id === beforeId);
  if (at < 0) return scenes;
  const next = [...rest.slice(0, at), moved, ...rest.slice(at)];
  return next.every((s, i) => s === scenes[i]) ? scenes : next;
}

/**
 * What `reorder` takes to move a scene one place up (-1) or down (1): the id it goes before, or `null` for the end.
 * Undefined when it can't move that way: it's first, last or gone.
 */
export function stepBefore(scenes: readonly { id: string }[], id: string, by: -1 | 1): string | null | undefined {
  const at = scenes.findIndex(s => s.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= scenes.length) return undefined;
  return by < 0 ? scenes[to].id : scenes[to + 1]?.id ?? null;
}

/**
 * A scene dropped into gap `index` of the scenes `ids` (0 is above the first): the id it goes before, `null` for the
 * end, or undefined when it's already there, so the drop moves nothing.
 */
export function dropBefore(ids: readonly string[], id: string, index: number): string | null | undefined {
  const before = ids[index] ?? null;
  const list = ids.map(sceneId => ({ id: sceneId }));
  return reorder(list, id, before) === list ? undefined : before;
}

/**
 * The layers a scene plays when you recall it: all of its own but the ones you turned off in it and, given a tension
 * `level`, the ones waiting for another level.
 */
export const layersOn = (scene: SoundScene, level?: TensionLevel): SceneLayer[] =>
  scene.layers.filter(l => !l.off && playsAt(l.at, level));

/**
 * The scenes among `onIds` that are on with nothing of theirs at this level: they have layers that aren't off, and
 * every one waits for another level. They count as playing until they're turned off (see HELD_FLAG).
 */
export function heldScenes(scenes: readonly SoundScene[], onIds: readonly string[], volumes: Readonly<Record<string, number>>, level: TensionLevel): string[] {
  return scenes
    .filter(s => onIds.includes(s.id))
    .filter(s => {
      const own = layersOn(s).filter(l => l.id in volumes);
      return own.length > 0 && !own.some(l => playsAt(l.at, level));
    })
    .map(s => s.id);
}

/**
 * The tension level changed: every scene that's playing (or held) plays its layers at the new level. Layers that
 * wait for another level fade out, a layer turned on by hand while it waited included; General layers are left as
 * they are. `held`: the scenes on at the new level with none of their layers playing.
 */
export function levelPlan(
  scenes: readonly SoundScene[], playing: readonly string[], volumes: Readonly<Record<string, number>>, level: TensionLevel,
  held: readonly string[] = [],
) {
  const on = scenesPlaying(scenes, playing, held);
  const owner = owners(scenes);
  const seen = new Set<string>();
  const target = scenes.filter(s => on.includes(s.id)).flatMap(s => layersOn(s, level)).filter(l => !seen.has(l.id) && !!seen.add(l.id));
  const theirs = playing.filter(id => on.includes(owner.get(id)!));
  return { ...recallPlan(target, theirs, volumes, level), held: heldScenes(scenes, on, volumes, level) };
}

/**
 * The Ambient Dial brings paused layers back (layers.ts). `resume`: the layers that were on; `resumeScenes`: the
 * scenes that were on, held ones included. Each of those scenes plays what it plays at the level now, its layers
 * turned off in it left off; the General layers that were on come back as they were. With nothing remembered, every
 * scene and General layer comes back. `everything`: whether that last rule applies. It is for a world where nothing
 * was ever paused, not for one where the last thing on went quiet with nothing to bring back (a swap to a held
 * scene that you then turned off). `held`: the scenes on with nothing of theirs at this level.
 */
export function resumePlan(
  scenes: readonly SoundScene[], resume: readonly string[], resumeScenes: readonly string[],
  volumes: Readonly<Record<string, number>>, level: TensionLevel,
  everything: boolean = !(resume.length || resumeScenes.length),
): { start: string[]; held: string[] } {
  const owner = owners(scenes);
  const layers = everything ? Object.keys(volumes) : resume.filter(id => id in volumes);
  const on = scenes.filter(s => resumeScenes.includes(s.id) || layers.some(id => owner.get(id) === s.id)).map(s => s.id);
  const general = layers.filter(id => !owner.has(id));
  const seen = new Set<string>();
  const own = scenes.filter(s => on.includes(s.id)).flatMap(s => layersOn(s, level)).map(l => l.id).filter(id => id in volumes);
  return {
    start: [...own, ...general].filter(id => !seen.has(id) && !!seen.add(id)),
    held: heldScenes(scenes, on, volumes, level),
  };
}

/** Whether a scene has anything to play: a layer of its own that still exists and isn't turned off in it. */
const canPlay = (volumes: Readonly<Record<string, number>>) => (scene: SoundScene): boolean =>
  scene.layers.some(l => !l.off && l.id in volumes);

/**
 * The scene that takes over from `scene` when the time of day becomes `time`: the first other scene at its location
 * marked `time` that has something to play (time-of-day.ts partnerOf). One that is empty, or has every layer turned
 * off, is no partner, or the place would go quiet and flipping back would bring nothing.
 */
export function timePartner(
  scenes: readonly SoundScene[], scene: SoundScene, time: TimeOfDay, volumes: Readonly<Record<string, number>>,
): SoundScene | undefined {
  return partnerOf(scenes, scene, time, canPlay(volumes));
}

/**
 * The time of day became `time`, or was asked for again: each scene that's on (playing or held), whose time is the
 * other one and that has a partner, fades to that partner. A scene already at `time`, one with no time and one with
 * no partner stay as they are, and so do General and the tension `level`.
 *
 * The scene that leaves stops whole, a layer of its turned on by hand included, and comes off the held list. Its
 * partner comes in with what it plays at `level`: none of its layers there, and it is held. A partner that's already
 * on is left as it plays. `swaps`: who left for whom, in the scenes' order. `starting`: the partners that weren't on.
 */
export function timePlan(
  scenes: readonly SoundScene[], playing: readonly string[], volumes: Readonly<Record<string, number>>, time: TimeOfDay,
  level?: TensionLevel, held: readonly string[] = [],
) {
  const on = scenesPlaying(scenes, playing, held);
  const owner = owners(scenes);
  const swaps = scenes
    .filter(s => on.includes(s.id))
    .map(s => ({ from: s.id, to: timePartner(scenes, s, time, volumes)?.id }))
    .filter((swap): swap is { from: string; to: string } => !!swap.to);
  const leaving = new Set(swaps.map(swap => swap.from));
  const starting = [...new Set(swaps.map(swap => swap.to))].filter(id => !on.includes(id));
  const seen = new Set<string>();
  const target = scenes.filter(s => starting.includes(s.id)).flatMap(s => layersOn(s, level)).filter(l => !seen.has(l.id) && !!seen.add(l.id));
  return {
    start: recallPlan(target, [], volumes, level).start,
    stop: playing.filter(id => leaving.has(owner.get(id)!)),
    levels: [] as { id: string; volume: number }[],
    held: [...held.filter(id => !leaving.has(id)), ...(level ? heldScenes(scenes, starting, volumes, level) : [])],
    swaps,
    starting,
  };
}

/**
 * The time of day became `time` while the ambience is paused: what the Ambient Dial's tap will bring back swaps
 * there and then. `resume` and `resumeScenes` are the pause as it was noted (see resumePlan). A paused scene whose
 * time is the other one and that has a partner gives way to it: its own layers leave `resume`, and the partner joins
 * `resumeScenes`, to come back with what it plays at the level by then. Null when nothing swaps, so a pause with no
 * flip brings back exactly what was paused.
 */
export function pausedTimePlan(
  scenes: readonly SoundScene[], resume: readonly string[], resumeScenes: readonly string[],
  volumes: Readonly<Record<string, number>>, time: TimeOfDay,
): { resume: string[]; resumeScenes: string[] } | null {
  const owner = owners(scenes);
  const paused = scenes.filter(s => resumeScenes.includes(s.id) || resume.some(id => id in volumes && owner.get(id) === s.id));
  const swaps = paused
    .map(s => ({ from: s.id, to: timePartner(scenes, s, time, volumes)?.id }))
    .filter((swap): swap is { from: string; to: string } => !!swap.to);
  if (!swaps.length) return null;
  const leaving = new Set(swaps.map(swap => swap.from));
  const arriving = swaps.map(swap => swap.to);
  const order = scenes.map(s => s.id);
  return {
    resume: resume.filter(id => !leaving.has(owner.get(id)!)),
    resumeScenes: [...new Set([...resumeScenes.filter(id => !leaving.has(id)), ...arriving])].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
  };
}

/**
 * A scene layer turned on or off: its scene remembers it, so recalling the scene brings back that mix.
 * Returns `scenes` itself when the layer is in no scene (a General layer).
 */
export function remember(scenes: SoundScene[], layerId: string, on: boolean): SoundScene[] {
  const owner = owners(scenes).get(layerId);
  if (!owner) return scenes;
  return scenes.map(s => (s.id !== owner ? s : {
    ...s,
    layers: s.layers.map(l => {
      if (l.id !== layerId) return l;
      if (!on) return { ...l, off: true };
      const { off: _off, ...rest } = l;
      return rest;
    }),
  }));
}

/** The layers among `ids` that some scene owns: everything but the General layers. */
export function sceneLayers(scenes: readonly SoundScene[], ids: readonly string[]): string[] {
  const owner = owners(scenes);
  return ids.filter(id => owner.has(id));
}

/**
 * The scene that's on: the one that owns every scene layer playing, even if some of its own are stopped.
 * General layers (in no scene) play alongside any scene, so they don't count. `held`: scenes on with nothing at the
 * current tension level (HELD_FLAG).
 */
export function sceneForPlaying(scenes: readonly SoundScene[], playing: readonly string[], held: readonly string[] = []): string | null {
  const on = scenesPlaying(scenes, playing, held);
  return on.length === 1 ? on[0] : null;
}

/**
 * Every scene with at least one of its own layers playing, in the scenes' order. Scenes can stack (v2.33). A scene
 * in `held` counts too: it's on, waiting for a level it has layers at.
 */
export function scenesPlaying(scenes: readonly SoundScene[], playing: readonly string[], held: readonly string[] = []): string[] {
  const owner = owners(scenes);
  const on = new Set([...playing.map(id => owner.get(id)).filter(Boolean), ...held]);
  return scenes.filter(s => on.has(s.id)).map(s => s.id);
}

/**
 * A held Sound Scene key, or Shift-click on a scene's play button: stack the scene on top of whatever plays.
 * A scene that's on fades just its own layers out; one that's off fades its layers in at their levels, leaving
 * every other scene and General as they are. `null` when the scene doesn't exist.
 */
export function stackPlan(
  sceneId: string, scenes: readonly SoundScene[], playing: readonly string[], volumes: Readonly<Record<string, number>>,
  level?: TensionLevel, held: readonly string[] = [],
) {
  const scene = scenes.find(s => s.id === sceneId);
  if (!scene) return null;
  const owner = owners(scenes);
  const mine = playing.filter(id => owner.get(id) === sceneId);
  if (mine.length || held.includes(sceneId)) return { start: [] as string[], stop: mine, levels: [] as { id: string; volume: number }[] };
  const { start, levels } = recallPlan(layersOn(scene, level), [], volumes, level);
  return { start, stop: [] as string[], levels };
}

/**
 * A Scene Combo key (v2.37, protocol 7): several scenes with one press. Every chosen scene plays its mix and
 * everything else fades out: the other scenes and the General layers too. Pressed while exactly these scenes are on
 * (all of them, and no other scene), it fades them out instead, as a press on the only scene playing does.
 * `sceneIds` are the scenes that still exist, in the key's order, and `off` whether this press fades them out.
 * Chosen scenes that no longer exist are skipped; `null` when none do.
 */
export function comboPlan(
  chosen: readonly string[], scenes: readonly SoundScene[], playing: readonly string[], volumes: Readonly<Record<string, number>>,
  level?: TensionLevel, held: readonly string[] = [],
) {
  const mine = [...new Set(chosen)].map(id => scenes.find(s => s.id === id)).filter((s): s is SoundScene => !!s);
  if (!mine.length) return null;
  const sceneIds = mine.map(s => s.id);
  const on = scenesPlaying(scenes, playing, held);
  if (on.length === sceneIds.length && sceneIds.every(id => on.includes(id))) {
    const owner = owners(scenes);
    return { sceneIds, off: true, start: [] as string[], stop: playing.filter(id => sceneIds.includes(owner.get(id)!)), levels: [] as { id: string; volume: number }[] };
  }
  // A layer two old scenes share is played once.
  const seen = new Set<string>();
  const target = mine.flatMap(s => layersOn(s, level)).filter(l => !seen.has(l.id) && !!seen.add(l.id));
  return { sceneIds, off: false, ...recallPlan(target, playing, volumes, level) };
}

/**
 * What adding layers to a scene does with each: a General layer moves in, another scene's is copied (so that
 * scene keeps its own), and one the scene already owns is skipped. A General layer that follows a Library folder
 * (`keep`) is copied too, so General keeps it.
 */
export function adoptPlan(
  sceneId: string, scenes: readonly SoundScene[], ids: readonly string[], keep: ReadonlySet<string> = new Set(),
): { id: string; how: "move" | "copy" }[] {
  const owner = owners(scenes);
  const plan: { id: string; how: "move" | "copy" }[] = [];
  for (const id of new Set(ids)) {
    const from = owner.get(id);
    if (from !== sceneId) plan.push({ id, how: from || keep.has(id) ? "copy" : "move" });
  }
  return plan;
}

/**
 * Bringing scenes saved before v2.29 (shared layers, a level per scene) over to scenes that own their layers:
 * a layer a later scene shares becomes that scene's own copy at its level, the owner's saved level moves onto
 * the layer itself, and layers that no longer exist are dropped. `volumes` holds every layer's current volume.
 */
export function migrationPlan(scenes: readonly SoundScene[], volumes: Readonly<Record<string, number>>) {
  const owner = owners(scenes);
  const levels: { id: string; volume: number }[] = [];
  const copies: { sceneId: string; layerId: string; volume?: number }[] = [];
  let changed = false;
  for (const scene of scenes) {
    for (const { id, volume } of scene.layers) {
      if (!(id in volumes)) { changed = true; continue; }
      if (volume !== undefined) changed = true;
      if (owner.get(id) !== scene.id) copies.push({ sceneId: scene.id, layerId: id, volume });
      else if (volume !== undefined && Math.abs(volumes[id] - volume) > LEVEL_EPSILON) levels.push({ id, volume });
    }
  }
  return { changed: changed || copies.length > 0, levels, copies };
}

/** A name for a scene saved from the deck: its layers, e.g. "campfire + crickets". */
export function nameFor(layerNames: readonly string[]): string {
  if (!layerNames.length) return "Quiet";
  const name = layerNames.join(" + ");
  return name.length > 32 ? `${name.slice(0, 31)}…` : name;
}

/**
 * A sound the scene editor can add: an ambient layer by `id`, or a Library file by `path`, optionally one of its
 * cues (it becomes a layer on save).
 */
export interface SceneCandidate {
  id?: string;
  path?: string;
  cue?: string;
  name: string;
  /** "Ambient layer", or the Library folder. */
  where: string;
}

/** How the scene editor tells sounds apart: a file, or one cue of it ("path#cue"). */
export const soundKey = (path: string, cue?: string | null): string => (cue ? `${path}#${cue}` : path);

/**
 * What the editor's "Add a sound" search offers: ambient layers not in the scene first, then Library files
 * that aren't layers yet, each followed by its cues (track editor T5). With no query, only the layers (so a
 * sound you just removed is one click away). A cue matches on its track or on its own name.
 */
export function sceneCandidates(
  layers: readonly { id: string; name: string; path: string; cue?: string | null; where?: string }[],
  inScene: ReadonlySet<string>,
  tracks: readonly { path: string; name: string; folder: string; haystack: string }[],
  query: string,
  limit = 8,
  cuesOf: (path: string) => readonly { id: string; name: string }[] = () => [],
): SceneCandidate[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (text: string) => words.every(w => text.includes(w));
  const layerKeys = new Set(layers.map(l => soundKey(l.path, l.cue)));
  const taken = (key: string) => layerKeys.has(key) || inScene.has(key);
  const fromLayers = layers
    .filter(l => !inScene.has(l.id) && !inScene.has(soundKey(l.path, l.cue)) && matches(l.name.toLowerCase()))
    .map(l => ({ id: l.id, name: l.name, where: l.where ?? "Ambient layer" }));
  const fromLibrary: SceneCandidate[] = [];
  if (words.length) {
    for (const t of [...tracks].sort((a, b) => a.name.localeCompare(b.name))) {
      const hit = matches(t.haystack);
      if (hit && !taken(t.path)) fromLibrary.push({ path: t.path, name: t.name, where: t.folder || "Library" });
      for (const c of cuesOf(t.path)) {
        if (taken(soundKey(t.path, c.id)) || !(hit || matches(`${t.haystack} ${c.name.toLowerCase()}`))) continue;
        fromLibrary.push({ path: t.path, cue: c.id, name: `${t.name} · ${c.name}`, where: `Cue · ${t.folder || "Library"}` });
      }
    }
  }
  return [...fromLayers, ...fromLibrary].slice(0, limit);
}

const ambient = () => playlistFor("ambient");
const playingIds = (p: any): string[] => p?.sounds.filter((s: any) => s.playing).map((s: any) => s.id) ?? [];
const volumesOf = (p: any): Record<string, number> => Object.fromEntries(p?.sounds.map((s: any) => [s.id, s.volume]) ?? []);

export function scenesOf(p: any = ambient()): SoundScene[] {
  return (p?.getFlag(MODULE_ID, FLAG) ?? []).map(normalizeScene);
}

/** The table's tension level, and the level a battle goes back to. Calm until it's first set. */
export function tensionOf(p: any = ambient()): TensionState {
  return readTension(p?.getFlag(MODULE_ID, TENSION));
}

/** The table's time of day: Day until it's first set. */
export function timeOf(p: any = ambient()): TimeOfDay {
  return readTime(p?.getFlag(MODULE_ID, TIME));
}

/** The scenes on with nothing at the current level (HELD_FLAG), leaving out any since deleted. */
export function heldOf(p: any = ambient()): string[] {
  const ids = new Set(scenesOf(p).map(s => s.id));
  const held = p?.getFlag(MODULE_ID, HELD_FLAG);
  return Array.isArray(held) ? held.filter((id: string) => ids.has(id)) : [];
}

/**
 * The Ambient Dial's pause: the layers on (the `resume` flag) and the scenes on, held ones included (this flag), so
 * its tap brings back what those scenes play at the level by then (resumePlan).
 */
export const RESUME_SCENES_FLAG = "resumeScenes";

/** What the Ambient Dial's tap brings back now, from what its pause (or the last scene to go quiet) remembered. */
export function ambientResume(p: any = ambient()): { start: string[]; held: string[] } {
  const noted = p?.getFlag(MODULE_ID, "resume");
  const resume: string[] = Array.isArray(noted) ? noted : [];
  const scenes: string[] = p?.getFlag(MODULE_ID, RESUME_SCENES_FLAG) ?? [];
  const on = [...scenes, ...heldOf(p)];
  // Everything comes back only when no pause was ever noted. An empty note means there is nothing to bring back.
  const everything = !Array.isArray(noted) && !on.length;
  return resumePlan(scenesOf(p), resume, on, volumesOf(p), tensionOf(p).level, everything);
}

/** The held scenes as they'll be after a command, as a flag to write with it; nothing when they don't change. */
function heldChange(p: any, next: readonly string[]): Record<string, unknown> {
  const now = heldOf(p);
  return now.length === next.length && now.every(id => next.includes(id)) ? {} : { [HELD_FLAG]: [...next] };
}

/**
 * True when this scene layer waits for another tension level. Its toggle or key then plays it by hand until the next
 * level change, and its scene doesn't remember that (see rememberLayer).
 */
export function waitsForLevel(layerId: string, p: any = ambient()): boolean {
  const layer = sceneOfLayer(layerId, p)?.layers.find(l => l.id === layerId);
  return !!layer && !playsAt(layer.at, tensionOf(p).level);
}

/**
 * Change the tension level: the stored level and every playing scene's layers, in one update, so they fade with the
 * Ambient playlist's fade. `next` gets the level as it is when this command's turn comes (see oneAtATime). Fires
 * TENSION_HOOK when the level itself changed.
 */
export function changeTension(next: (now: TensionState) => TensionState): Promise<void> {
  return oneAtATime(async () => {
    const p = ambient();
    if (!p) return;
    const before = tensionOf(p);
    const after = next(before);
    if (after.level === before.level && after.back === before.back) return;
    const flag = { [TENSION]: { level: after.level, back: after.back } };
    if (after.level === before.level) return void (await p.setFlag(MODULE_ID, TENSION, flag[TENSION]));
    const plan = levelPlan(scenesOf(p), playingIds(p), volumesOf(p), after.level, heldOf(p));
    await apply(p, plan, { ...flag, ...heldChange(p, plan.held) });
    (globalThis as any).Hooks?.callAll(TENSION_HOOK, after.level, before.level);
  });
}

/**
 * Set the time of day: the stored time and every swap it brings (timePlan), in one update, so the scenes fade
 * together with the Ambient playlist's fade. `next` gets the time as it is when this command's turn comes (see
 * oneAtATime).
 *
 * It always acts, even when the table is already at that time: a Night scene started by hand during the day still
 * swaps when Day is asked for again. Fires TIME_HOOK only when the time itself changed. Pressing a scene never comes
 * here: a scene plays the scene it names, whatever the time.
 */
export function changeTime(next: (now: TimeOfDay) => TimeOfDay): Promise<void> {
  return oneAtATime(async () => {
    const p = ambient();
    if (!p) return;
    const before = timeOf(p);
    const after = next(before);
    if (!isTime(after)) return;
    await swapTo(p, after);
    timeChanged(after, before);
  });
}

/**
 * A map that follows its darkness became the active one: set the time of day from it and, when the map names a sound
 * scene, recall that scene for the time. One command and one update, so a Day scene doesn't start only to swap away.
 * The scene the map names gives way to its partner when its own time is the other one. With no scene (`sceneId`
 * missing or gone) this is changeTime.
 *
 * Queued commands can't nest (see oneAtATime), so the map can't join changeTime and recallScene itself.
 */
export function recallAtTime(time: TimeOfDay, sceneId?: string | null): Promise<void> {
  return oneAtATime(async () => {
    const p = ambient();
    if (!p || !isTime(time)) return;
    const before = timeOf(p);
    const all = scenesOf(p);
    const named = sceneId ? all.find(s => s.id === sceneId) : undefined;
    if (!named) await swapTo(p, time);
    else {
      const scene = timePartner(all, named, time, volumesOf(p)) ?? named;
      // With nothing playing, a paused list is still waiting for the Ambient Dial's tap: it swaps with the time.
      // A held scene doesn't change that. It is lit, but the layers you paused are still only noted.
      const quiet = !playingIds(p).length;
      await recall(scene.id, { ...timeChange(p, time), ...(quiet ? pausedChange(p, all, time) : {}) });
    }
    timeChanged(time, before);
  });
}

/** The time flag as it will be after a command, to write with it; nothing when it doesn't change. */
const timeChange = (p: any, time: TimeOfDay): Record<string, unknown> => (timeOf(p) === time ? {} : { [TIME]: time });

function timeChanged(after: TimeOfDay, before: TimeOfDay): void {
  if (after !== before) (globalThis as any).Hooks?.callAll(TIME_HOOK, after, before);
}

/** Write the time of day and swap the scenes that are on for it, or the paused ones when nothing is on. */
async function swapTo(p: any, time: TimeOfDay): Promise<void> {
  const all = scenesOf(p);
  const playing = playingIds(p);
  const held = heldOf(p);
  if (!playing.length && !held.length) {
    // Nothing is on: what the Ambient Dial's tap would bring back swaps instead.
    const flags = { ...timeChange(p, time), ...pausedChange(p, all, time) };
    if (Object.keys(flags).length) await p.update(flagged(flags));
    return;
  }
  const plan = timePlan(all, playing, volumesOf(p), time, tensionOf(p).level, held);
  // A partner you'd turned all the way down comes back at full, so a swap is never silent.
  if (plan.starting.length) reviveScenes(plan.starting);
  // A swap is never a pause: when it leaves everything quiet (a held partner), there is nothing to bring back.
  // With nothing playing and a scene held, the layers you paused are still only noted: they swap with the time too.
  const paused = playing.length ? {} : pausedChange(p, all, time);
  await apply(p, plan, { ...timeChange(p, time), ...heldChange(p, plan.held), ...paused }, { pause: false });
}

/** The paused scenes as they'll be after the time becomes `time`, as flags to write; nothing when none swaps. */
function pausedChange(p: any, all: readonly SoundScene[], time: TimeOfDay): Record<string, unknown> {
  const resume: string[] = p.getFlag(MODULE_ID, "resume") ?? [];
  const resumeScenes: string[] = p.getFlag(MODULE_ID, RESUME_SCENES_FLAG) ?? [];
  const next = pausedTimePlan(all, resume, resumeScenes, volumesOf(p), time);
  return next ? { resume: next.resume, [RESUME_SCENES_FLAG]: next.resumeScenes } : {};
}

/** The scene that owns a layer, if any. */
export function sceneOfLayer(layerId: string, p: any = ambient()): SoundScene | undefined {
  return scenesOf(p).find(s => s.layers.some(l => l.id === layerId));
}

/** The one scene that's on, or null when none is or several are stacked. */
export function activeScene(): string | null {
  const p = ambient();
  return p ? sceneForPlaying(scenesOf(p), playingIds(p), heldOf(p)) : null;
}

/** Every scene that has a layer playing (or is held at this level): more than one while scenes are stacked. */
export function activeScenes(): string[] {
  const p = ambient();
  return p ? scenesPlaying(scenesOf(p), playingIds(p), heldOf(p)) : [];
}

/**
 * Scenes keep only their layers' ids, `off` and `at`: a layer's level is its own volume. Each scene is copied whole,
 * so its optional fields (SceneFields) go with it.
 */
async function writeScenes(scenes: SoundScene[]): Promise<void> {
  await ambient()?.setFlag(MODULE_ID, FLAG, scenes.map(s => ({ ...s, layers: s.layers.map(stored) })));
}

/** A layer's data for its copy in another scene: same file, cue and level, silent, at the end of the list. */
function copyOf(sound: any, sort: number, volume?: number): object {
  const { _id, ...data } = sound.toObject();
  // A copy is the scene's own layer: it doesn't follow General's folder.
  if (data.flags?.[MODULE_ID]) delete data.flags[MODULE_ID][GENERAL_FLAG];
  return { ...data, playing: false, pausedTime: null, sort, ...(volume === undefined ? {} : { volume }) };
}

/**
 * Give a scene these layers: unsorted ones move in, another scene's are copied, its own stay. Returns, for each
 * id given, the id of the layer the scene now owns for it (a copy's new id). Doesn't write the scenes.
 */
async function claim(p: any, all: SoundScene[], sceneId: string, ids: readonly string[]): Promise<Map<string, string>> {
  const followed = new Set<string>(p.sounds.filter((s: any) => s.getFlag(MODULE_ID, GENERAL_FLAG)).map((s: any) => s.id));
  const copies = adoptPlan(sceneId, all, ids.filter(id => p.sounds.has(id)), followed).filter(c => c.how === "copy");
  let sort = queueOf(p).at(-1)?.sort ?? 0;
  const made = await createSounds(p, copies.map(c => copyOf(p.sounds.get(c.id), (sort += 100_000))));
  const ownId = new Map(ids.map(id => [id, id]));
  copies.forEach((c, i) => { if (p.sounds.has(made[i])) ownId.set(c.id, made[i]); });
  return ownId;
}

/** Add layers to a scene (moving unsorted ones in, copying another scene's). Returns the ids it owns for them. */
export async function adoptLayers(sceneId: string, ids: readonly string[]): Promise<string[]> {
  const p = ambient();
  const all = scenesOf(p);
  const scene = all.find(s => s.id === sceneId);
  if (!p || !scene) return [];
  const ownId = await claim(p, all, sceneId, ids);
  const mine = [...new Set(ids.map(id => ownId.get(id)!))].filter(id => p.sounds.has(id));
  const owned = new Set(scene.layers.map(l => l.id));
  const added = mine.filter(id => !owned.has(id));
  if (added.length) await writeScenes(all.map(s => (s.id === sceneId ? { ...s, layers: [...s.layers, ...added.map(id => ({ id }))] } : s)));
  return mine;
}

/** Make a new, empty scene. Returns its id. */
export async function createScene(name: string, id: string = foundry.utils.randomID()): Promise<string> {
  await writeScenes([...scenesOf(), { id, name: name.trim() || "Scene", layers: [] }]);
  return id;
}

/**
 * Add the layers playing now to a scene, and remember its own layers as on or off as they are now. A layer waiting
 * for another tension level keeps what it had: it isn't playing because of the level, not because it's off.
 */
export async function updateScene(id: string): Promise<void> {
  const playing = playingIds(ambient());
  await adoptLayers(id, playing);
  const all = scenesOf();
  const on = new Set(playing);
  const level = tensionOf().level;
  await writeScenes(all.map(s => (s.id !== id ? s : {
    ...s,
    layers: s.layers.map(l => (!playsAt(l.at, level) ? l : { ...l, off: !on.has(l.id) })),
  })));
}

/** A scene layer was turned on or off (its toggle or Ambient Layer key): its scene remembers that. */
export async function rememberLayer(layerId: string, on: boolean): Promise<void> {
  const all = scenesOf();
  const next = remember(all, layerId, on);
  if (next !== all && JSON.stringify(next) !== JSON.stringify(all)) await writeScenes(next);
}

/**
 * The scene editor's save: name, sounds in order and each one's level. A listed layer from elsewhere is moved in
 * or copied; the scene's own layers that aren't listed are deleted. Adds the scene if it's new. An optional field
 * (its colour, location, time or group) left out keeps what's stored, and `null` clears it (mergeFields). A scene
 * whose group changes goes where that group is, so a group's scenes stay next to each other (scene-groups.ts rejoined).
 */
export async function setScene(scene: SceneEdit): Promise<void> {
  const p = ambient();
  if (!p) return;
  let all = scenesOf(p);
  if (!all.some(s => s.id === scene.id)) all = [...all, { id: scene.id, name: scene.name, layers: [] }];
  const ownId = await claim(p, all, scene.id, scene.layers.map(l => l.id));
  const layers = scene.layers.map(l => ({ id: ownId.get(l.id) ?? l.id, volume: l.volume, at: normalizeAt(l.at) })).filter(l => p.sounds.has(l.id));
  const keep = new Set(layers.map(l => l.id));
  const dropped = (all.find(s => s.id === scene.id)?.layers ?? []).map(l => l.id).filter(id => !keep.has(id) && p.sounds.has(id));
  const levels = layers.filter(l => l.volume !== undefined && Math.abs(p.sounds.get(l.id).volume - roundLevel(l.volume)) > LEVEL_EPSILON);
  if (levels.length) await p.updateEmbeddedDocuments("PlaylistSound", levels.map(l => ({ _id: l.id, volume: roundLevel(l.volume!) })));
  if (dropped.length) await p.deleteEmbeddedDocuments("PlaylistSound", dropped);
  // The list itself is written in turn with the other scene commands, from the list as it is then, so a layer toggle
  // or a group move that landed while the sounds were being changed isn't put back.
  await oneAtATime(async () => {
    let now = scenesOf(p);
    if (!now.some(s => s.id === scene.id)) now = [...now, { id: scene.id, name: scene.name, layers: [] }];
    // Moving a layer in takes it out of whichever scene listed it before (an unsorted layer has none).
    // A layer you turned off in the scene stays off.
    const before = now.find(s => s.id === scene.id);
    const wasOff = new Set((before?.layers ?? []).filter(l => l.off).map(l => l.id));
    const next: SoundScene = {
      id: scene.id, name: scene.name.trim() || "Scene", ...mergeFields(before ?? {}, scene),
      layers: layers.map(({ id, at }) => stored({ id, off: wasOff.has(id), at })),
    };
    const others = now.filter(s => s.id !== scene.id).map(s => ({ ...s, layers: s.layers.filter(l => !keep.has(l.id)) }));
    const order = now.map(s => s.id);
    const list = [...others, next].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    await writeScenes(rejoined(list, scene.id, groupKey(before?.group)));
  });
}

/** Delete a scene and the layers it owns. */
export async function deleteScene(id: string): Promise<void> {
  const p = ambient();
  const scene = scenesOf(p).find(s => s.id === id);
  if (!p || !scene) return;
  const own = scene.layers.map(l => l.id).filter(layerId => p.sounds.has(layerId));
  if (own.length) await p.deleteEmbeddedDocuments("PlaylistSound", own);
  // In turn with the other scene commands, from the list as it is then.
  await oneAtATime(async () => {
    const now = scenesOf(p);
    if (now.some(s => s.id === id)) await writeScenes(now.filter(s => s.id !== id));
  });
}

/**
 * Scenes saved before v2.29 shared layers and kept a level per scene. Give each scene its own layers and move the
 * levels onto them (see migrationPlan). Run by the active GM on ready; does nothing when there's nothing to fix.
 */
export async function migrateScenes(): Promise<void> {
  const p = ambient();
  if (!p) return;
  const all = scenesOf(p);
  const { changed, levels, copies } = migrationPlan(all, volumesOf(p));
  if (!changed) return;
  if (levels.length) await p.updateEmbeddedDocuments("PlaylistSound", levels.map(l => ({ _id: l.id, volume: roundLevel(l.volume) })));
  let sort = queueOf(p).at(-1)?.sort ?? 0;
  const made = await createSounds(p, copies.map(c => copyOf(p.sounds.get(c.layerId), (sort += 100_000), c.volume)));
  const copyId = new Map(copies.map((c, i) => [`${c.sceneId}:${c.layerId}`, p.sounds.has(made[i]) ? made[i] : undefined]));
  await writeScenes(all.map(s => ({
    ...s,
    layers: s.layers.map(l => stored({ ...l, id: copyId.get(`${s.id}:${l.id}`) ?? l.id })).filter(l => p.sounds.has(l.id)),
  })));
}

/**
 * A change to the scenes list alone: their order, or the group a scene is in. `change` gets the scenes as they are
 * when this command's turn comes, and returns the list to write, or the one it was given when nothing changes.
 *
 * It runs in turn with scene commands and layer toggles (see oneAtATime). A layer toggle writes this same list in
 * that queue, so a change that didn't wait could put back a copy from before it and lose a layer's "off". Any GM may
 * reorder and group, as any GM may edit a scene, and it isn't kept in the undo history.
 */
function editScenes(change: (all: SoundScene[]) => SoundScene[]): Promise<void> {
  return oneAtATime(async () => {
    const all = scenesOf();
    const next = change(all);
    if (next !== all) await writeScenes(next);
  });
}

/**
 * Move a scene to sit just before another, or to the end (`null`). The order is the Ambient tab's, and with it the
 * order of the Stream Deck's scene lists, the map's sound scene list and the playing scenes the dials step through.
 *
 * `group` says which group it lands in (scene-groups.ts placed). Left out, it takes the group of the gap: between two
 * scenes of one group it joins that group, and anywhere else it is in none. `null`: in no group. A name: in that
 * group, before `beforeId` when that scene is in it, else as its last scene. With no groups in the world, this moves
 * the scene and nothing more.
 */
export function moveScene(id: string, beforeId: string | null, group?: string | null): Promise<void> {
  return editScenes(all => placed(all, id, beforeId, group));
}

/**
 * Move a scene one step up (-1) or down (1), from where it is when this command's turn comes. A scene in a group
 * moves inside it and stops at its edges. A scene outside one steps over its whole neighbour, a scene or a group.
 */
export function nudgeScene(id: string, by: -1 | 1): Promise<void> {
  return editScenes(all => stepped(all, id, by));
}

/**
 * One scene dropped onto another: the two become the group `name`, `id` right after `withId`. When `name` is already
 * a group, both join it at its end (scene-groups.ts paired).
 */
export function groupScenes(id: string, withId: string, name: string): Promise<void> {
  return editScenes(all => paired(all, id, withId, name));
}

/**
 * Put a scene in a group by the group's name, or take it out of its group (`null`). It joins as the group's last
 * scene, and a name no scene has yet starts a group where the scene is. A scene taken out of the middle of its group
 * goes just below it (scene-groups.ts regrouped).
 */
export function setSceneGroup(id: string, group: string | null): Promise<void> {
  return editScenes(all => regrouped(all, id, group));
}

/** Move a whole group to sit just before the scene `beforeId` (before its group, when it has one), or to the end. */
export function moveGroup(name: string, beforeId: string | null): Promise<void> {
  return editScenes(all => movedGroup(all, name, beforeId));
}

/** Move a whole group one step up (-1) or down (1), over its neighbour, a scene or a group. */
export function nudgeGroup(name: string, by: -1 | 1): Promise<void> {
  return editScenes(all => steppedGroup(all, name, by));
}

/** Give a group a new name. Named as another group already is, the two become one. */
export function renameGroup(name: string, to: string): Promise<void> {
  return editScenes(all => renamed(all, name, to));
}

/** Take a group away. Its scenes stay where they are, in no group. */
export function ungroup(name: string): Promise<void> {
  return editScenes(all => ungrouped(all, name));
}

/**
 * A Sound Scene key press, or the play button on a scene in the Ambient tab: recall the scene, or fade it out if
 * it's the only one on now. Fading out remembers its layers, so the key again (or a tap on the Ambient Dial) brings
 * them back. With scenes stacked, a press on one of them keeps just that one.
 */
export function toggleScene(id: string): Promise<void> {
  return oneAtATime(() => (activeScene() !== id ? recall(id) : stack(id)));
}

/** Add a scene on top of what's playing, or fade just that scene out if it's on (see stackPlan). */
export function stackScene(id: string): Promise<void> {
  return oneAtATime(() => stack(id));
}

/** Fade the ambient layers to the scene's, at its levels. Recalling the scene that's already on changes nothing. */
export function recallScene(id: string): Promise<void> {
  return oneAtATime(() => recall(id));
}

/**
 * A Scene Combo key: play these scenes together, fading out every other scene and General, or fade them out if
 * they're exactly what's on (see comboPlan). A scene you'd turned all the way down comes back at full.
 */
export function playCombo(sceneIds: readonly string[]): Promise<void> {
  return oneAtATime(async () => {
    const p = ambient();
    if (!p) return;
    const all = scenesOf(p);
    const { level } = tensionOf(p);
    const held = heldOf(p);
    const plan = comboPlan(sceneIds, all, playingIds(p), volumesOf(p), level, held);
    if (!plan) return;
    if (!plan.off) reviveScenes(plan.sceneIds);
    // Every other scene stops, so only these can be held; fading them out lets them go.
    const nextHeld = plan.off ? held.filter(id => !plan.sceneIds.includes(id)) : heldScenes(all, plan.sceneIds, volumesOf(p), level);
    await apply(p, plan, heldChange(p, nextHeld));
  });
}

/**
 * Scene commands run one after another. Each plans from what's playing, and Foundry only changes the playlist once
 * the server answers, so two sent close together (two keys, a key and a scene activation) would both plan from the
 * state before either: a quick switch would leave both scenes on, and fading out two stacked scenes at once would
 * leave the playlist "playing" with nothing on and nothing to bring back.
 */
let sceneQueue: Promise<unknown> = Promise.resolve();
/**
 * Run an ambient command after the ones before it. Scene keys and buttons, a scene map's activation, layer toggles
 * and the Ambient Dial's tap all go through here. Each must not call another: it would wait for itself.
 */
export function oneAtATime(run: () => Promise<void>): Promise<void> {
  const step = async () => {
    try {
      await run();
    } finally {
      await settleAmbient().catch(e => console.warn("Music Deck | couldn't settle the Ambient playlist", e));
    }
  };
  const next = sceneQueue.then(step, step);
  sceneQueue = next.catch(() => {});
  return next;
}

/**
 * A command can leave the Ambient playlist "playing" with no layer on (Foundry works out whether a playlist stays
 * on from the layers as they were when the command was sent). Nothing would play, and the Ambient Dial's tap would
 * think there was something to pause; turn the playlist off.
 */
async function settleAmbient(): Promise<void> {
  const p = ambient();
  if (p?.playing && !playingIds(p).length) await p.update({ playing: false });
}

async function stack(id: string): Promise<void> {
  const p = ambient();
  if (!p) return;
  const all = scenesOf(p);
  const { level } = tensionOf(p);
  const held = heldOf(p);
  const wasOn = scenesPlaying(all, playingIds(p), held).includes(id);
  const plan = stackPlan(id, all, playingIds(p), volumesOf(p), level, held);
  if (!plan) return;
  if (plan.start.length) reviveScenes([id]);
  const nextHeld = wasOn ? held.filter(h => h !== id) : [...held, ...heldScenes(all, [id], volumesOf(p), level)];
  await apply(p, plan, heldChange(p, nextHeld));
}

/** `flags`: more of the module's flags to write in the same update (the time of day). */
async function recall(id: string, flags: Record<string, unknown> = {}): Promise<void> {
  const p = ambient();
  const all = scenesOf(p);
  const scene = all.find(s => s.id === id);
  if (!p || !scene) return;
  // Other scenes' layers fade out; General layers play alongside any scene, so they're left alone.
  // Its layers you turned off in it stay off (and fade out if they're on), and so do those waiting for another level.
  const { level } = tensionOf(p);
  reviveScenes([id]);
  const plan = recallPlan(layersOn(scene, level), sceneLayers(all, playingIds(p)), volumesOf(p), level);
  await apply(p, plan, { ...flags, ...heldChange(p, heldScenes(all, [id], volumesOf(p), level)) });
}

/**
 * Scenes about to start: one you'd turned all the way down on the Scene Mix (or Ambient) dial comes back at full,
 * so starting it is heard. The level is kept in the mix, so without this a scene you once turned to 0 would light up
 * and stay silent every time you played it again.
 */
function reviveScenes(sceneIds: readonly string[]): void {
  const sceneVols = revivedSceneVols(getMix().sceneVols, sceneIds);
  if (!sceneVols) return;
  try {
    setMix({ sceneVols });
  } catch (e) {
    console.warn("Music Deck | couldn't bring a silent scene's level back up", e);
  }
}

/**
 * Layers about to start (a layer toggle, the Ambient Dial bringing layers back): each scene among them that isn't
 * playing yet starts, so it's brought back up if it was silent (see reviveScenes).
 */
export function reviveScenesOf(layerIds: readonly string[], p: any = ambient()): void {
  const owner = layerOwners(p?.getFlag(MODULE_ID, FLAG));
  const on = new Set(playingIds(p).map(id => owner.get(id)));
  const starting = new Set(layerIds.map(id => owner.get(id)).filter((s): s is string => !!s && !on.has(s)));
  if (starting.size) reviveScenes([...starting]);
}

/** The module's flags as keys of an update to the Ambient playlist. */
const flagged = (flags: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(flags).map(([key, value]) => [`flags.${MODULE_ID}.${key}`, value]));

/**
 * Start, stop and re-level ambient layers in one update, so Foundry fades them together on every client. `flags`:
 * the module's flags to write with it (the held scenes, the tension level, the time of day). `pause: false`: going
 * quiet isn't a pause, so nothing is noted to bring back (a swap to a held scene).
 */
async function apply(
  p: any, { start, stop, levels }: { start: string[]; stop: string[]; levels: { id: string; volume: number }[] },
  flags: Record<string, unknown> = {}, { pause = true }: { pause?: boolean } = {},
): Promise<void> {
  if (!start.length && !stop.length && !levels.length) {
    if (Object.keys(flags).length) await p.update(flagged(flags));
    return;
  }
  const playing = playingIds(p);
  const level = new Map(levels.map(l => [l.id, l.volume]));
  const on = playing.length - stop.length + start.length;
  const sounds = [
    ...start.map(_id => ({ _id, playing: true, ...(level.has(_id) ? { volume: level.get(_id) } : {}) })),
    // A layer that stays on glides to its new level (Foundry fades a playing sound's volume change).
    ...levels.filter(l => !start.includes(l.id)).map(l => ({ _id: l.id, volume: l.volume })),
    ...stop.map(_id => ({ _id, playing: false })),
  ];
  await p.update({
    playing: on > 0,
    // Going quiet remembers what was on, so a tap on the Ambient Dial brings it back.
    ...(on === 0 ? { [`flags.${MODULE_ID}.resume`]: pause ? playing : [], [`flags.${MODULE_ID}.${RESUME_SCENES_FLAG}`]: [] } : {}),
    ...flagged(flags),
    sounds,
  });
}

/** Move a layer into another scene, or out of every scene (`null`: General). The layer itself doesn't change. */
export async function moveLayer(layerId: string, toSceneId: string | null): Promise<void> {
  const all = scenesOf();
  if (toSceneId && !all.some(s => s.id === toSceneId)) return;
  // It keeps the levels it plays at into its new scene.
  const at = all.flatMap(s => s.layers).find(l => l.id === layerId)?.at;
  await writeScenes(all.map(s => {
    const layers = s.layers.filter(l => l.id !== layerId);
    return s.id === toSceneId ? { ...s, layers: [...layers, { id: layerId, ...(at ? { at } : {}) }] } : { ...s, layers };
  }));
}
