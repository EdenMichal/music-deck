/**
 * The Builder's lists in Foundry (builder-plan.ts has the pure parts): which playlist each one is, its tracks in
 * order, and the writes. Deck queues go through decks.ts, as the Music tab's do. The Combat playlist is an ordinary
 * playlist the GM may also edit elsewhere; a write that sets its order switches it to manual sorting first.
 *
 * Every write that changes what's on a list returns how to undo and redo it, for the shared history. A track taken
 * off comes back with the same id, so a deck's cued track and Stream Deck keys keep pointing at it.
 *
 * A new kind of list (a Score's queues) adds a branch to each function here, keyed on its ListId.
 */
import { combatPlaylist, currentOn, queueOf, queuePlaylist } from "./channels";
import { LIST_META, soundOrder, type ListId, type TrackIn } from "./builder-plan";
import * as decks from "./decks";
import { MODULE_ID } from "./live-gain";
import { move, sortUpdates } from "./queue";

export interface Undoable {
  undo(): Promise<unknown>;
  redo(): Promise<unknown>;
}

/** The playlist behind a list, if it exists. */
export function listPlaylist(id: ListId): any {
  if (id === "combat") return combatPlaylist();
  const { deck, queue } = LIST_META[id];
  return queuePlaylist(deck!, queue!);
}

const alphabetical = (p: any) => p.sorting === CONST.PLAYLIST_SORT_MODES.ALPHABETICAL;

/** A list's sounds in order, as the Music tab (or, for the Combat playlist, Foundry's directory) shows them. */
export function listSounds(id: ListId): any[] {
  const p = listPlaylist(id);
  if (!p) return [];
  return id === "combat" ? soundOrder(p.sounds.contents, alphabetical(p)) : queueOf(p);
}

/** The track a list's current one is: what a deck queue plays, or is cued or paused on. None for the Combat playlist. */
export function listCurrent(id: ListId): any {
  return id === "combat" ? undefined : currentOn(listPlaylist(id));
}

/** A sound as a track to put on another list: its file, name, and the cue (and chain) it plays. */
export function trackOf(sound: any): TrackIn {
  const cue = sound.getFlag?.(MODULE_ID, "cue");
  const chain = sound.getFlag?.(MODULE_ID, "chain");
  return { path: sound.path, name: sound.name, ...(cue ? { cue } : {}), ...(chain ? { chain } : {}) };
}

/** A sound as it is now, to make again: silent, with no paused position. */
const snapshot = (sound: any) => ({ ...sound.toObject(), playing: false, pausedTime: null });

function playlistById(id: string): any {
  const p = game.playlists.get(id);
  if (!p) throw new Error("its playlist is gone");
  return p;
}

/** Undo and redo for sounds that were added to (`added`) or taken off (`removed`) a playlist. */
function soundsEdit(playlistId: string, data: any[], added: boolean): Undoable {
  const make = () => playlistById(playlistId).createEmbeddedDocuments("PlaylistSound", data, { keepId: true });
  const drop = () => {
    const p = playlistById(playlistId);
    const ids = data.map(d => d._id).filter(id => p.sounds.has(id));
    return ids.length ? p.deleteEmbeddedDocuments("PlaylistSound", ids) : Promise.resolve([]);
  };
  return added ? { undo: drop, redo: make } : { undo: make, redo: drop };
}

/** The Combat playlist keeps an order only with manual sorting: switch it, keeping the order it shows now. */
async function manualOrder(p: any): Promise<void> {
  const MANUAL = CONST.PLAYLIST_SORT_MODES.MANUAL;
  if (p.sorting === MANUAL) return;
  const ids = soundOrder(p.sounds.contents, alphabetical(p)).map((s: any) => s.id);
  await p.update({ sorting: MANUAL, sounds: sortUpdates(ids) });
}

/** Put tracks on a list before row `index`. Their new ids and how to undo it, or null when the list is missing. */
export async function insertTracks(id: ListId, index: number, tracks: readonly TrackIn[]): Promise<{ ids: string[]; edit: Undoable } | null> {
  const p = listPlaylist(id);
  if (!p || !tracks.length) return null;
  let ids: string[];
  if (id === "combat") {
    await manualOrder(p);
    const created = await p.createEmbeddedDocuments("PlaylistSound", tracks.map(t => {
      const data = decks.trackData(t.path, t.name, t.cue);
      if (t.chain && data.flags) data.flags[MODULE_ID].chain = t.chain;
      return data;
    }));
    ids = created.map((c: any) => c.id);
    const rest: string[] = listSounds(id).map((s: any) => s.id).filter((x: string) => !ids.includes(x));
    const at = Math.max(0, Math.min(index, rest.length));
    await p.updateEmbeddedDocuments("PlaylistSound", sortUpdates([...rest.slice(0, at), ...ids, ...rest.slice(at)]));
  } else {
    const { deck, queue } = LIST_META[id];
    ids = await decks.addTracks(deck!, tracks, queue, index);
  }
  const data = ids.map(x => p.sounds.get(x)).filter(Boolean).map(snapshot);
  return { ids, edit: soundsEdit(p.id, data, true) };
}

/** Take a row off its list. How to undo it, or null when it isn't there. */
export async function removeRow(id: ListId, soundId: string): Promise<Undoable | null> {
  const p = listPlaylist(id);
  const sound = p?.sounds.get(soundId);
  if (!sound) return null;
  const data = snapshot(sound);
  if (id === "combat") await sound.delete();
  else await decks.removeTrack(LIST_META[id].deck!, soundId);
  return soundsEdit(p.id, [data], false);
}

/** Move the row at `from` to `to` within its list. */
export async function reorderRow(id: ListId, from: number, to: number): Promise<void> {
  if (id !== "combat") {
    const { deck, queue } = LIST_META[id];
    return decks.moveTrack(deck!, from, to, queue);
  }
  const p = listPlaylist(id);
  if (!p) return;
  await manualOrder(p);
  await p.updateEmbeddedDocuments("PlaylistSound", sortUpdates(move(listSounds(id).map((s: any) => s.id), from, to)));
}

/** Take every track off a list. How to undo it, or null when there was nothing to take. */
export async function clearList(id: ListId): Promise<Undoable | null> {
  const p = listPlaylist(id);
  const sounds = listSounds(id);
  if (!p || !sounds.length) return null;
  const data = sounds.map(snapshot);
  if (id !== "combat") await decks.forgetScore(LIST_META[id].deck!);
  await p.deleteEmbeddedDocuments("PlaylistSound", sounds.map((s: any) => s.id));
  return soundsEdit(p.id, data, false);
}
