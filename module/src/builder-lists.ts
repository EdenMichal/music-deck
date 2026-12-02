/**
 * The Builder's lists in Foundry (builder-plan.ts has the pure parts): which playlist each one is, its tracks in
 * order, and the writes. Deck queues go through decks.ts, as the Music tab's do. The Combat playlist is an ordinary
 * playlist the GM may also edit elsewhere; a write that sets its order switches it to manual sorting first.
 *
 * Every write that changes what's on a list returns how to undo and redo it, for the shared history. A track taken
 * off comes back with the same id, so a deck's cued track and Stream Deck keys keep pointing at it. An undo or redo
 * that would take a playing track off is refused (StepRefused) until it stops, as Clear is: it would cut the music
 * for the table. An edit that made a deck forget its loaded Score puts the Score back on undo.
 *
 * The open Score's two lists (one Score is open in the Builder at a time) are that Score's own lists in the Scores
 * setting, written through score-deck.ts. Editing them never touches a deck. Their undo and redo go to the Score
 * they were made on, even after another Score is opened.
 *
 * A new kind of list adds a branch to each function here, keyed on its ListId.
 */
import { combatPlaylist, currentOn, queueOf, queuePlaylist } from "./channels";
import { LIST_META, isScoreList, listLabel, playingOn, soundOrder, whereOf, type ListId, type TrackIn } from "./builder-plan";
import * as decks from "./decks";
import { StepRefused, type Undoable } from "./history";
import { MODULE_ID } from "./live-gain";
import { move, sortUpdates } from "./queue";
import { editScoreList, scoresOf } from "./score-deck";
import { insertInto, moveWithin, removeFrom, type Score } from "./scores";

export type { Undoable };

let openScoreId: string | undefined;

/** Which Score the score lists are (the Builder sets it), or none. */
export function setOpenScore(id: string | undefined): void {
  openScoreId = id;
}

/** The Score open in the Builder, while it exists. */
export const openScore = (): Score | undefined => (openScoreId ? scoresOf().find(s => s.id === openScoreId) : undefined);

/** Whether a list is there to show and fill: its playlist exists, or for a score list, a Score is open. */
export const listExists = (id: ListId): boolean => (isScoreList(id) ? !!openScore() : !!listPlaylist(id));

/** A list's full name, with the open Score's name on its lists. */
export const labelOf = (id: ListId): string => listLabel(id, openScore()?.name);

/** One row of a list, whatever the list is made of. A Score's rows go by their place: "0", "1"… */
export interface ListRow {
  id: string;
  name: string;
  path: string;
  playing: boolean;
  /** The list's current track: what a deck queue plays, or is cued or paused on. */
  current: boolean;
  paused: boolean;
  /** Seconds, when known now. */
  duration?: number;
  track: TrackIn;
}

/** A list's rows in order. */
export function listRows(id: ListId): ListRow[] {
  if (isScoreList(id)) {
    const list = openScore()?.[LIST_META[id].queue!] ?? [];
    return list.map((t, i) => ({ id: String(i), name: t.name, path: t.path, playing: false, current: false, paused: false, track: { ...t } }));
  }
  const current = listCurrent(id);
  return listSounds(id).map((s: any) => {
    const isCurrent = s.id === current?.id;
    return {
      id: s.id, name: s.name, path: s.path, playing: !!s.playing, current: isCurrent,
      paused: isCurrent && !s.playing && !!s.pausedTime, duration: decks.trackDuration(s), track: trackOf(s),
    };
  });
}

/** Whether a row of a list is playing now. */
export const rowPlaying = (id: ListId, rowId: string): boolean => !isScoreList(id) && !!listPlaylist(id)?.sounds.get(rowId)?.playing;

/** The open Score's id and which of its lists, for a score list. */
function scoreList(id: ListId): { score: string; queue: "calm" | "tense" } | null {
  return isScoreList(id) && openScoreId ? { score: openScoreId, queue: LIST_META[id].queue! } : null;
}

/** The playlist behind a list, if it exists. A Score's lists have none. */
export function listPlaylist(id: ListId): any {
  if (isScoreList(id)) return undefined;
  if (id === "combat") return combatPlaylist();
  const { deck, queue } = LIST_META[id];
  return queuePlaylist(deck!, queue!);
}

const alphabetical = (p: any) => p.sorting === CONST.PLAYLIST_SORT_MODES.ALPHABETICAL;

/** A list's sounds in order, as the Music tab (or, for the Combat playlist, Foundry's directory) shows them. */
export function listSounds(id: ListId): any[] {
  if (isScoreList(id)) return [];
  const p = listPlaylist(id);
  if (!p) return [];
  return id === "combat" ? soundOrder(p.sounds.contents, alphabetical(p)) : queueOf(p);
}

/** The track a list's current one is: what a deck queue plays, or is cued or paused on. None for the Combat playlist. */
export function listCurrent(id: ListId): any {
  return id === "combat" || isScoreList(id) ? undefined : currentOn(listPlaylist(id));
}

/** A sound as a track to put on another list: its file, name, the cue (and chain) it plays, and its own volume, fade and repeat. */
export function trackOf(sound: any): TrackIn {
  const cue = sound.getFlag?.(MODULE_ID, "cue");
  const chain = sound.getFlag?.(MODULE_ID, "chain");
  return {
    path: sound.path, name: sound.name, ...(cue ? { cue } : {}), ...(chain ? { chain } : {}),
    ...(typeof sound.volume === "number" ? { volume: sound.volume } : {}),
    ...(typeof sound.fade === "number" ? { fade: sound.fade } : {}),
    ...(typeof sound.repeat === "boolean" ? { repeat: sound.repeat } : {}),
  };
}

/** A new Combat playlist sound: as a deck track, but keeping the volume, fade and repeat the track carries. */
function combatData(t: TrackIn) {
  const data = decks.trackDataOf(t);
  if (t.volume !== undefined) data.volume = t.volume;
  if (t.fade !== undefined) data.fade = t.fade;
  if (t.repeat !== undefined) data.repeat = t.repeat;
  return data;
}

/** A sound as it is now, to make again: silent, with no paused position. */
const snapshot = (sound: any) => ({ ...sound.toObject(), playing: false, pausedTime: null });

function playlistById(id: string): any {
  const p = game.playlists.get(id);
  if (!p) throw new Error("its playlist is gone");
  return p;
}

/**
 * Undo and redo for sounds that were added to (`added`) or taken off (`removed`) a playlist. Taking them off again
 * is refused while one of them plays; `where` says where, for the notice ("Deck A").
 */
function soundsEdit(playlistId: string, data: any[], added: boolean, where: string): Undoable {
  const make = () => playlistById(playlistId).createEmbeddedDocuments("PlaylistSound", data, { keepId: true });
  const silent = () => {
    const p = playlistById(playlistId);
    if (data.some(d => p.sounds.get(d._id)?.playing)) throw new StepRefused(playingOn(where));
    return p;
  };
  const drop = async () => {
    const p = silent();
    const ids = data.map(d => d._id).filter(id => p.sounds.has(id));
    return ids.length ? p.deleteEmbeddedDocuments("PlaylistSound", ids) : [];
  };
  const dropping = added ? "undo" : "redo";
  return { ready: which => void (which === dropping && silent()), ...(added ? { undo: drop, redo: make } : { undo: make, redo: drop }) };
}

/**
 * An edit to a deck queue that made Deck A or B forget its loaded Score (`was`, decks.forgetScore): undo puts the
 * Score back (unless another has been loaded since), redo forgets it again.
 */
function forgetting(id: ListId, was: string | null, edit: Undoable): Undoable {
  const deck = LIST_META[id].deck;
  if (deck !== "A" && deck !== "B") return edit;
  return {
    ready: edit.ready,
    undo: async () => { await edit.undo(); if (was) await decks.rememberScore(deck, was); },
    redo: async () => { await edit.redo(); await decks.forgetScore(deck); },
  };
}

/** The Score a list's deck has loaded now, before an edit makes it forget it. */
const scoreBefore = (id: ListId): string | null => {
  const deck = LIST_META[id].deck;
  return deck === "A" || deck === "B" ? decks.scoreOn(deck) : null;
};

/** The Combat playlist keeps an order only with manual sorting: switch it, keeping the order it shows now. */
async function manualOrder(p: any): Promise<void> {
  const MANUAL = CONST.PLAYLIST_SORT_MODES.MANUAL;
  if (p.sorting === MANUAL) return;
  const ids = soundOrder(p.sounds.contents, alphabetical(p)).map((s: any) => s.id);
  await p.update({ sorting: MANUAL, sounds: sortUpdates(ids) });
}

/** Put tracks on a list before row `index`. Their new ids and how to undo it, or null when the list is missing. */
export async function insertTracks(id: ListId, index: number, tracks: readonly TrackIn[]): Promise<{ ids: string[]; edit: Undoable } | null> {
  const score = scoreList(id);
  if (score) {
    const edit = tracks.length ? await editScoreList(score.score, score.queue, list => insertInto(list, index, tracks)) : null;
    return edit && { ids: [], edit };
  }
  const p = listPlaylist(id);
  if (!p || !tracks.length) return null;
  const was = scoreBefore(id);
  let ids: string[];
  if (id === "combat") {
    await manualOrder(p);
    const created = await p.createEmbeddedDocuments("PlaylistSound", tracks.map(combatData));
    ids = created.map((c: any) => c.id);
    const rest: string[] = listSounds(id).map((s: any) => s.id).filter((x: string) => !ids.includes(x));
    const at = Math.max(0, Math.min(index, rest.length));
    await p.updateEmbeddedDocuments("PlaylistSound", sortUpdates([...rest.slice(0, at), ...ids, ...rest.slice(at)]));
  } else {
    const { deck, queue } = LIST_META[id];
    ids = await decks.addTracks(deck!, tracks, queue, index);
  }
  const data = ids.map(x => p.sounds.get(x)).filter(Boolean).map(snapshot);
  return { ids, edit: forgetting(id, was, soundsEdit(p.id, data, true, whereOf(id))) };
}

/** Take a row off its list. How to undo it, or null when it isn't there. A Score's row is checked against its file, `path`. */
export async function removeRow(id: ListId, soundId: string, path?: string): Promise<Undoable | null> {
  const score = scoreList(id);
  if (score) return editScoreList(score.score, score.queue, list => removeFrom(list, Number(soundId), path));
  const p = listPlaylist(id);
  const sound = p?.sounds.get(soundId);
  if (!sound) return null;
  const was = scoreBefore(id);
  const data = snapshot(sound);
  if (id === "combat") await sound.delete();
  else await decks.removeTrack(LIST_META[id].deck!, soundId);
  return forgetting(id, was, soundsEdit(p.id, [data], false, whereOf(id)));
}

/**
 * Move a row to place `to` within its list. The row is the one with `row.soundId` wherever it is now (a Score's row,
 * the one at `from`, checked against its file), as the list may have changed since the row was picked up (a drag).
 * False when that row isn't there any more, and nothing moved.
 */
export async function reorderRow(id: ListId, from: number, to: number, row?: { soundId: string; track: TrackIn }): Promise<boolean> {
  const score = scoreList(id);
  if (score) {
    const list = openScore()?.[score.queue] ?? [];
    if (row && list[from]?.path !== row.track.path) return false;
    await editScoreList(score.score, score.queue, l => (row && l[from]?.path !== row.track.path ? null : moveWithin(l, from, to)));
    return true;
  }
  const ids: string[] = listSounds(id).map((s: any) => s.id);
  const at = row ? ids.indexOf(row.soundId) : from;
  if (at < 0) return false;
  if (id !== "combat") {
    const { deck, queue } = LIST_META[id];
    await decks.moveTrack(deck!, at, to, queue);
    return true;
  }
  const p = listPlaylist(id);
  if (!p) return false;
  await manualOrder(p);
  await p.updateEmbeddedDocuments("PlaylistSound", sortUpdates(move(listSounds(id).map((s: any) => s.id), at, to)));
  return true;
}

/**
 * Take every track off a list. How to undo it, or null when there was nothing to take. Refused (StepRefused) while
 * one of its tracks plays: stop it first.
 */
export async function clearList(id: ListId): Promise<Undoable | null> {
  const score = scoreList(id);
  if (score) return editScoreList(score.score, score.queue, list => (list.length ? [] : null));
  const p = listPlaylist(id);
  const sounds = listSounds(id);
  if (!p || !sounds.length) return null;
  if (sounds.some((s: any) => s.playing)) throw new StepRefused(playingOn(whereOf(id)));
  const was = scoreBefore(id);
  const data = sounds.map(snapshot);
  if (id !== "combat") await decks.forgetScore(LIST_META[id].deck!);
  await p.deleteEmbeddedDocuments("PlaylistSound", sounds.map((s: any) => s.id));
  return forgetting(id, was, soundsEdit(p.id, data, false, whereOf(id)));
}
