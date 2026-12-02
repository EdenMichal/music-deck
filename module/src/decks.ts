/**
 * LocalDeck operations: a deck is a playlist of local files with a queue.
 * GM only. Every update passes render:false where nothing visible changes.
 */
import {
  DECKS, activeQueue, currentOn, currentSound, deckPlaylist, deckPlaylists, deckSound, endModeOf, playlistFor, queueOf, queuePlaylist,
  trackName, type PlayMode,
} from "./channels";
import { QUEUES, levelChangePlan, resumeTarget, wantedQueue, type QueueId } from "./deck-queues";
import type { DeckId, PlayDeck } from "./crossfader";
import { MODULE_ID } from "./live-gain";
import { afterEnd, insert, move, rewindUpdates, sortUpdates, type EndMode } from "./queue";
import { getSheet } from "./cue-sheets";
import { goToCue as switchCue, playingCueOf } from "./cue-player";
import { combatPlan, cueLabel, findCue, nextPhaseCue, seekTarget, stepCue, type Cue, type CueChain, type CueWhen } from "./cues";
import { isCueSound } from "./cue-sound";
import { cachedDuration } from "./library";
import type { SeekRequest } from "./seek";
import { getMix } from "./live-gain";
import { autofade } from "./mixer";
import { oneAtATime, setTrackDeck, setTrackPlan } from "./set-track";
import { battleId } from "./combat";
import { tensionOf } from "./scenes";

export const otherDeck = (deck: DeckId): DeckId => (deck === "A" ? "B" : "A");

/**
 * The deck the music controls work on: the Battle deck while combat has it on (v2.39), else the deck you're
 * hearing more of.
 */
export const musicDeck = (): PlayDeck => {
  const mix = getMix();
  if ((mix.battle ?? 0) > 0 && !!playlistFor("battle")?.sounds.size) return "battle";
  return mix.fader < 0.5 ? "A" : "B";
};

const TRACK_FADE = "trackFade";
/** Longest wait for a track to load before switching to it anyway (a very large file). */
const LOAD_WAIT_MS = 8000;

/**
 * Fade between tracks on the same deck. It's the decks' own Foundry playlist fade, so every client applies it:
 * the old track fades out while the new one fades in (and a track that ends fades out over its last seconds).
 */
export function registerDeckSettings(): void {
  game.settings.register(MODULE_ID, TRACK_FADE, {
    name: "Fade between tracks (seconds)",
    hint: "When a deck goes to another track (Play now, Next, or a track ending), the old one fades out while the new one fades in. 0 switches straight away.",
    scope: "world", config: true, type: Number, range: { min: 0, max: 10, step: 0.5 }, default: 3,
    onChange: () => void applyTrackFade(),
  });
}

/** Give every deck playlist (both queues of A and B, and the Battle deck) the fade from settings. Active GM only. */
export async function applyTrackFade(): Promise<void> {
  if (!game.users.activeGM?.isSelf) return;
  const ms = Math.round((game.settings.get(MODULE_ID, TRACK_FADE) as number) * 1000);
  for (const deck of [...DECKS, "battle"] as const) {
    for (const p of deckPlaylists(deck)) if ((p.fade ?? 0) !== ms) await p.update({ fade: ms || null });
  }
}

/**
 * Load a track on this client before switching to it, so the track that's playing carries on until the new one
 * can start, and the two crossfade instead of leaving a gap while a large file loads.
 */
async function loadFirst(sound: any): Promise<void> {
  if (!sound || game.audio.locked || sound.sound?.loaded) return;
  await Promise.race([sound.load().catch(() => undefined), new Promise(r => setTimeout(r, LOAD_WAIT_MS))]);
}

/** True while either of the deck's queues plays. */
export function isPlaying(deck: PlayDeck): boolean {
  return deckPlaylists(deck).some(p => p.playing);
}

async function setCurrent(deck: PlayDeck, soundId: string): Promise<void> {
  await setCurrentOn(deckPlaylist(deck), soundId);
}

async function setCurrentOn(p: any, soundId: string): Promise<void> {
  if (p && p.getFlag(MODULE_ID, "current") !== soundId) await p.setFlag(MODULE_ID, "current", soundId);
}

/**
 * The queues a deck is switching away from, while it does (playOn). A track that ends on one of them doesn't go on to
 * the next (onDeckTrackEnd), so the queue the deck is leaving can't start again under the one it goes to.
 */
const leaving = new Map<any, number>();
const markLeaving = (ps: readonly any[], by: 1 | -1) => {
  for (const p of ps) {
    const n = (leaving.get(p) ?? 0) + by;
    if (n > 0) leaving.set(p, n);
    else leaving.delete(p);
  }
};

/**
 * Play a track of one of the deck's queues. A track already playing on that queue fades out as it always has
 * (Foundry's playlist fade); one playing on the deck's other queue fades out too, and is kept paused where it was,
 * so going back to that queue resumes it. Either way the new track loads first, so the two crossfade.
 * Only one queue of a deck plays: a track the other queue started during the switch (its track ended and Foundry
 * went on to the next) fades out too once the switch is done.
 */
async function playOn(deck: PlayDeck, p: any, sound: any): Promise<void> {
  const others = deckPlaylists(deck).filter(o => o !== p);
  markLeaving(others, 1);
  try {
    const playing = others.filter(o => o.playing);
    if (p.playing || playing.length) await loadFirst(sound);
    await setCurrentOn(p, sound.id);
    await Promise.all([p.playSound(sound), ...playing.map(o => fadeOutKeeping(o))]);
    for (const o of others) for (const late of o.sounds.filter((s: any) => s.playing)) await fadeOutKeeping(o, late);
  } finally {
    markLeaving(others, -1);
  }
}

/**
 * Fade out what a queue is playing (or `sound` on it), with its playlist's fade, and keep where it was. Foundry cuts
 * a sound that stops while it has a position, and a track resumed from a pause, scrubbed or brought back after a
 * battle still has one while it plays. So the stop clears it (that fades), and the position is written just after:
 * by then the sound is stopping, which a position no longer cuts short.
 */
async function fadeOutKeeping(p: any, sound: any = p.sounds.find((s: any) => s.playing)): Promise<void> {
  if (!sound?.playing) return;
  const at = sound.sound?.currentTime ?? sound.pausedTime ?? 0;
  await sound.update({ playing: false, pausedTime: null });
  await sound.update({ pausedTime: at });
  await setCurrentOn(p, sound.id);
}

/** Start (or resume) the deck's current track. */
export async function play(deck: PlayDeck): Promise<void> {
  const p = deckPlaylist(deck);
  const sound = currentSound(deck);
  if (!p || !sound) return;
  await playOn(deck, p, sound);
}

/**
 * Stop and rewind, playing or paused. The track stays cued, so playing again starts it from the top.
 * Not `stopAll()`: that keeps each sound's paused position, so the deck would still read "Paused".
 */
export async function stop(deck: PlayDeck): Promise<void> {
  const p = deckPlaylist(deck);
  if (!p) return;
  const sound = currentSound(deck);
  if (sound) await setCurrentOn(p, sound.id);
  await rewind(p);
}

/** Stop a deck and take every track off it (the Battle deck, once combat is over). */
export async function clearDeck(deck: PlayDeck): Promise<void> {
  const p = playlistFor(deck);
  if (!p) return;
  await rewind(p);
  const ids = p.sounds.map((s: any) => s.id);
  if (ids.length) await p.deleteEmbeddedDocuments("PlaylistSound", ids);
  await p.unsetFlag(MODULE_ID, "current");
}

/** Stop every sound on a deck's playlist and drop their paused positions. */
async function rewind(p: any): Promise<void> {
  const sounds = rewindUpdates(p.sounds.contents);
  if (p.playing || sounds.length) await p.update({ playing: false, sounds });
}

/** Pause the deck where it is. The paused track becomes its queue's current one, so Play resumes it. */
export async function pause(deck: PlayDeck): Promise<void> {
  for (const p of deckPlaylists(deck)) {
    const sound = p.sounds.find((s: any) => s.playing);
    if (!sound) continue;
    await sound.update({ playing: false, pausedTime: sound.sound?.currentTime ?? 0 });
    await setCurrentOn(p, sound.id);
  }
}

/** A track's length in seconds: its Sound's file (a CueSound's `duration` is the cue's), else the Library's. */
export function trackDuration(sound: any): number | undefined {
  const d = sound?.sound?.fileDuration ?? sound?.sound?.duration;
  return Number.isFinite(d) && d > 0 ? d : cachedDuration(sound?.path);
}

/** The cue a seek on this track is relative to: the one you hear (playing) or it starts on (not), else null. */
function seekCueOf(sound: any): Cue | null {
  const sheet = getSheet(sound.path);
  if (!sheet) return null;
  if (sound.playing) return isCueSound(sound.sound) ? sound.sound.playingCue ?? null : null;
  return findCue(sheet, sound.getFlag(MODULE_ID, "cue")) ?? null;
}

/**
 * Scrub: move the deck's track to `seconds` into the file. Playing, everyone hears it jump there (seek.ts); paused
 * or cued, it becomes where Play resumes, and nothing starts. A track playing a cue stays on its cues (cues.ts
 * seekTarget), switching cue if the seek lands in another one. With `soundId`, only while that's still the deck's
 * track (a drag that outlived its track). False when there's nothing to seek or its length isn't known.
 */
export async function seek(deck: PlayDeck, seconds: number, soundId?: string): Promise<boolean> {
  const p = deckPlaylist(deck);
  const sound = currentSound(deck);
  const duration = trackDuration(sound);
  if (!p || !sound || (soundId && sound.id !== soundId) || !duration || !Number.isFinite(seconds)) return false;
  const current = seekCueOf(sound);
  const { cue, at } = seekTarget(getSheet(sound.path), current, seconds, duration);
  // `pausedTime` is where a Sound that starts from here on begins: Play on a paused deck, or a client joining.
  const update: Record<string, unknown> = { pausedTime: at };
  if (cue && cue.id !== current?.id) {
    update.name = cueLabel(trackName(sound.path), cue);
    update[`flags.${MODULE_ID}.cue`] = cue.id;
  }
  if (sound.playing) {
    update[`flags.${MODULE_ID}.seek`] = { at, cue: cue?.id ?? null, n: foundry.utils.randomID() } satisfies SeekRequest;
  } else {
    // As Pause does: the track you moved is the one Play resumes.
    await setCurrentOn(p, sound.id);
  }
  await sound.update(update);
  return true;
}

/** Skip to the next track: plays it if the deck is playing, otherwise cues it. */
export async function next(deck: PlayDeck): Promise<void> {
  const p = deckPlaylist(deck);
  const current = currentSound(deck);
  if (!p || !current) return;
  const nextId = afterEnd(p.playbackOrder, current.id, "loop");
  if (!nextId) return;
  if (p.playing) {
    const sound = p.sounds.get(nextId);
    await loadFirst(sound);
    await p.playSound(sound);
  }
  else await setCurrentOn(p, nextId);
}

/**
 * Make a track the deck's current one and play it, on whichever queue has it. A track on the queue the deck isn't
 * playing from takes over: the deck crossfades to it and plays from that queue until the next level change.
 */
export async function playTrack(deck: PlayDeck, soundId: string): Promise<void> {
  const found = deckSound(deck, soundId);
  if (found) await playOn(deck, found.playlist, found.sound);
}

/**
 * A Set Track key (protocol 8): fade the deck that's playing now from its track to this file, with the deck's
 * own track fade. The file joins that deck's queue right after the playing track, unless the deck has it already.
 * With nothing playing, it starts on the deck you're hearing. The crossfader and the other deck don't move.
 * During a battle (v2.42) that deck is the Battle deck: A and B stay paused where they were, so Back to A/B or the
 * end of combat resumes them as usual. The deck is chosen when the press runs, after any press queued before it.
 * A track with combat roles joins the Battle deck as the battle music does: on its intro, chained into battle, and
 * ending on victory so the blend back follows.
 * A new deck sound is measured for loudness as it's created (match.ts), like any other. Presses run one at a time.
 * A battle can end or start while a large file loads; then the press lands on the deck you hear by then instead.
 */
export const setTrack = oneAtATime(async (path: string, name?: string): Promise<void> => {
  for (let tries = 0; tries < 3; tries++) if (await setTrackOnce(path, name)) return;
});

/** One go at a Set Track press. False when the battle changed before it could play, having undone what it added. */
async function setTrackOnce(path: string, name?: string): Promise<boolean> {
  const battle = battleId();
  const deck = setTrackDeck(battle !== null, getMix().fader, { A: isPlaying("A"), B: isPlaying("B") });
  const p = deckPlaylist(deck);
  if (!p) return true;
  const sounds = queueOf(p).map((s: any) => ({ id: s.id, path: s.path, playing: !!s.playing }));
  const cued = p.getFlag(MODULE_ID, "current");
  const plan = setTrackPlan(sounds, path, cued);
  if (plan.kind === "playing") return true;
  const combat = deck === "battle" ? combatPlan(getSheet(path)) : null;
  const queue = activeQueue(deck);
  const id = plan.kind === "switch" ? plan.id : await cuePath(deck, path, name, combat?.start.id, combat?.chain, queue);
  const sound = id ? p.sounds.get(id) : undefined;
  if (!sound) return true;
  // As playTrack: on a playing deck, keep the current track going while this one loads, then crossfade.
  if (p.playing) await loadFirst(sound);
  if (battleId() !== battle) {
    // Combat ended (or began) during the load, so this deck isn't the one you hear: take the track back off it.
    if (plan.kind === "add") {
      await p.deleteEmbeddedDocuments("PlaylistSound", [sound.id]);
      if (p.getFlag(MODULE_ID, "current") !== cued) await (cued ? setCurrentOn(p, cued) : p.unsetFlag(MODULE_ID, "current"));
    }
    return false;
  }
  await playOn(deck, p, sound);
  return true;
}

/** A queue of a deck: `queue` if given, else the one it plays from now. */
const queueFor = (deck: PlayDeck, queue?: QueueId) => (queue ? queuePlaylist(deck, queue) : deckPlaylist(deck));

/**
 * The deck's loaded Score (score-deck.ts), kept on its Calm queue. A queue edited by hand no longer is that Score,
 * so every edit here forgets it.
 */
export const SCORE_FLAG = "score";
export async function forgetScore(deck: PlayDeck): Promise<void> {
  const p = deck === "battle" ? undefined : playlistFor(deck);
  if (p?.getFlag(MODULE_ID, SCORE_FLAG)) await p.unsetFlag(MODULE_ID, SCORE_FLAG);
}

/** The Score a deck has loaded, by id, else null (the Battle deck never has one). */
export const scoreOn = (deck: PlayDeck): string | null => (deck === "battle" ? null : playlistFor(deck)?.getFlag(MODULE_ID, SCORE_FLAG) ?? null);

/** Put back the Score an edit made a deck forget (undo), unless another one has been loaded there since. */
export async function rememberScore(deck: PlayDeck, id: string): Promise<void> {
  const p = deck === "battle" ? undefined : playlistFor(deck);
  if (p && !p.getFlag(MODULE_ID, SCORE_FLAG)) await p.setFlag(MODULE_ID, SCORE_FLAG, id);
}

/** Add a file to one of a deck's queues (its active one if none is given), at the end or at `index`. Returns the new sound's id. */
export async function addTrack(
  deck: PlayDeck, path: string,
  { index, name, cue, chain, queue }: { index?: number; name?: string; cue?: string; chain?: CueChain; queue?: QueueId } = {},
): Promise<string | undefined> {
  const p = queueFor(deck, queue);
  if (!p) return undefined;
  await forgetScore(deck);
  const data = trackData(path, name, cue);
  if (chain && data.flags) data.flags[MODULE_ID].chain = chain;
  const [created] = await p.createEmbeddedDocuments("PlaylistSound", [data]);
  const ids = insert(queueOf(p).map((s: any) => s.id).filter((id: string) => id !== created.id), created.id, index);
  await p.updateEmbeddedDocuments("PlaylistSound", sortUpdates(ids), { render: false });
  return created.id;
}

/**
 * Add many tracks to a deck's queue, in order: at the end (Library "＋A all"), or before row `index` (the Builder).
 * A track can carry its cue, and the chain that goes with it. Returns their ids.
 */
export async function addTracks(
  deck: PlayDeck, tracks: readonly { path: string; name: string; cue?: string; chain?: CueChain }[], queue?: QueueId, index?: number,
): Promise<string[]> {
  const p = queueFor(deck, queue);
  if (!p || !tracks.length) return [];
  await forgetScore(deck);
  const created = await p.createEmbeddedDocuments("PlaylistSound", tracks.map(trackDataOf));
  const newIds: string[] = created.map((c: any) => c.id);
  const rest: string[] = queueOf(p).map((s: any) => s.id).filter((id: string) => !newIds.includes(id));
  const at = index === undefined ? rest.length : Math.max(0, Math.min(index, rest.length));
  const ids = [...rest.slice(0, at), ...newIds, ...rest.slice(at)];
  await p.updateEmbeddedDocuments("PlaylistSound", sortUpdates(ids), { render: false });
  return newIds;
}

/**
 * Copy a track to the other deck. If that deck is stopped it becomes its cued track at the top of the queue;
 * if it's playing, the copy goes right after what's playing so it comes up next.
 */
export async function cueOnOther(fromDeck: DeckId, soundId: string): Promise<void> {
  const source = deckSound(fromDeck, soundId)?.sound;
  if (source) await cuePath(otherDeck(fromDeck), source.path, source.name, source.getFlag(MODULE_ID, "cue"));
}

/** Put a file on a deck's queue (its active one if none is given): next after what plays, or cued at the top. */
export async function cuePath(deck: PlayDeck, path: string, name?: string, cue?: string, chain?: CueChain, queue?: QueueId): Promise<string | undefined> {
  const q = queue ?? activeQueue(deck);
  const p = queuePlaylist(deck, q);
  if (!p) return undefined;
  if (p.playing) {
    const at = queueOf(p).findIndex((s: any) => s.playing) + 1;
    return addTrack(deck, path, { index: at, name, cue, chain, queue: q });
  }
  const id = await addTrack(deck, path, { index: 0, name, cue, chain, queue: q });
  if (id) await setCurrentOn(p, id);
  return id;
}

export async function moveTrack(deck: PlayDeck, from: number, to: number, queue?: QueueId): Promise<void> {
  const p = queueFor(deck, queue);
  if (!p) return;
  await forgetScore(deck);
  const ids = move(queueOf(p).map((s: any) => s.id), from, to);
  await p.updateEmbeddedDocuments("PlaylistSound", sortUpdates(ids));
}

export async function removeTrack(deck: PlayDeck, soundId: string): Promise<void> {
  const found = deckSound(deck, soundId);
  if (!found) return;
  await forgetScore(deck);
  await found.sound.delete();
}

/** "In order", "Shuffle once" or "Repeat this track", for both of the deck's queues. Repeat loops whatever track is current. */
export async function setPlayMode(deck: PlayDeck, mode: PlayMode): Promise<void> {
  const { SEQUENTIAL, SHUFFLE } = CONST.PLAYLIST_MODES;
  const repeat = mode === "repeat";
  for (const p of deckPlaylists(deck)) {
    await p.update({
      mode: mode === "shuffle" ? SHUFFLE : SEQUENTIAL,
      [`flags.${MODULE_ID}.playMode`]: mode,
      sounds: p.sounds.map((s: any) => ({ _id: s.id, repeat })),
    });
  }
}

export async function setEndMode(deck: PlayDeck, end: EndMode): Promise<void> {
  await playlistFor(deck)?.setFlag(MODULE_ID, "endMode", end);
}

/**
 * Called from our Playlist subclass when a deck track ends naturally (owners only).
 * Returns true if we handled it: "stop" mode stops after the last track and cues the first.
 */
export async function onDeckTrackEnd(playlist: any, sound: any): Promise<boolean> {
  const deck = ([...DECKS, "battle"] as PlayDeck[]).find(d => deckPlaylists(d).includes(playlist));
  if (!deck) return false;
  if (leaving.has(playlist) || deckPlaylists(deck).some(o => o !== playlist && o.playing)) {
    // The deck is switching to (or plays from) its other queue: this one stops here, cued on its next track for
    // the way back, rather than starting it under the other queue's.
    const next = afterEnd(playlist.playbackOrder, sound.id, endModeOf(deck)) ?? playlist.playbackOrder[0];
    await playlist.stopSound(sound);
    if (next) await setCurrentOn(playlist, next);
    return true;
  }
  if (endModeOf(deck) !== "stop") return false;
  if (afterEnd(playlist.playbackOrder, sound.id, "stop") !== null) return false;
  await rewind(playlist);
  await setCurrentOn(playlist, playlist.playbackOrder[0]);
  return true;
}

/**
 * A new deck track. With cues, it starts on `cue` (or the file's default cue) and is named "Track · Cue";
 * an explicit name wins, except a name that already carries a cue label is relabelled.
 */
export function trackData(path: string, name?: string, cue?: string) {
  const sheet = getSheet(path);
  const chosen = findCue(sheet, cue ?? sheet?.defaultCue);
  const base = name?.split(" · ")[0] ?? trackName(path);
  const data: any = { name: chosen ? cueLabel(base, chosen) : name ?? base, path, volume: 1 };
  if (chosen) data.flags = { [MODULE_ID]: { cue: chosen.id } };
  return data;
}

/**
 * A new deck track from a track that carries its cue, and the chain that goes with it. A deck track plays at volume
 * 1 with its deck's own fade and repeat (the mixer sets its level), so a volume, fade or repeat it carries from
 * another playlist stays behind.
 */
export function trackDataOf(t: { path: string; name?: string; cue?: string; chain?: CueChain }) {
  const data = trackData(t.path, t.name, t.cue);
  if (t.chain && data.flags) data.flags[MODULE_ID].chain = t.chain;
  return data;
}

/** The deck's playing track, else its cued one. */
function activeSound(deck: PlayDeck): any {
  return currentSound(deck);
}

/**
 * Go to a cue of the track on `deck`: by id, name or pad number. Playing: now or at the end of
 * the loop (default from settings); stopped: it starts there next time. Returns false if there's no such cue.
 */
export async function goToCue(deck: PlayDeck, ref: string | number, when?: CueWhen): Promise<boolean> {
  const sound = activeSound(deck);
  return sound ? switchCue(sound, ref, when) : false;
}

/**
 * Queue › Cue: set which cue a queued track plays (`null`: the whole file). A playing track switches as with
 * goToCue; going back to the whole file only works while it's stopped.
 */
export async function setQueueCue(deck: PlayDeck, soundId: string, cueId: string | null): Promise<boolean> {
  const sound = deckSound(deck, soundId)?.sound;
  if (!sound) return false;
  await forgetScore(deck);
  if (cueId) return switchCue(sound, cueId);
  if (sound.playing) {
    ui.notifications.warn("Music Deck: stop the track first to play the whole file.");
    return false;
  }
  await sound.update({ name: trackName(sound.path), [`flags.${MODULE_ID}.-=cue`]: null, pausedTime: null });
  return true;
}

/** The cue after (1) or before (-1) the one you hear on `deck`. False at either end, or without cues. */
export async function stepDeckCue(deck: PlayDeck, dir: 1 | -1, when?: CueWhen): Promise<boolean> {
  const sound = activeSound(deck);
  const sheet = getSheet(sound?.path);
  const cue = sheet && stepCue(sheet, playingCueOf(sound)?.id, dir);
  return cue ? switchCue(sound, cue.id, when) : false;
}

/**
 * Combat's Next phase: on the deck you're hearing, the next battle cue (or the next loop, for a track
 * without roles), at the end of the loop. False when there's no later phase.
 */
export async function nextPhase(deck: PlayDeck = musicDeck()): Promise<boolean> {
  const sound = activeSound(deck);
  const sheet = getSheet(sound?.path);
  const cue = sheet && nextPhaseCue(sheet, playingCueOf(sound)?.id);
  return cue ? switchCue(sound, cue.id, "loopEnd") : false;
}

/**
 * The DJ fallback that works for any file: put the same track, on cue `ref`, on the other deck, and
 * auto-fade to it with the crossfader.
 */
export async function cueOnOtherAndFade(deck: DeckId, ref: string | number): Promise<boolean> {
  const sound = activeSound(deck);
  const cue = findCue(getSheet(sound?.path), ref);
  if (!sound || !cue) return false;
  const other = otherDeck(deck);
  const id = await cuePath(other, sound.path, sound.name, cue.id);
  if (!id) return false;
  await playTrack(other, id);
  await autofade();
  return true;
}

/**
 * The tension level changed (TENSION_HOOK, active GM): each of A and B that's playing from the other queue fades to
 * the current track of the queue the level asks for, with the deck's own track fade. The track it leaves stays paused
 * where it was, as that queue's current track. A deck that isn't playing needs nothing: its active queue follows the
 * level by itself, cued on that queue's track. Nothing starts on a silent deck.
 */
export const followLevel = oneAtATime(async (): Promise<void> => {
  for (const deck of DECKS) {
    const calm = queuePlaylist(deck, "calm");
    const tense = queuePlaylist(deck, "tense");
    const plan = levelChangePlan(tensionOf(), {
      calmTracks: calm?.sounds.size ?? 0,
      tenseTracks: tense?.sounds.size ?? 0,
      calmPlaying: !!calm?.playing,
      tensePlaying: !!tense?.playing,
    });
    if (!plan) continue;
    const to = plan.to === "calm" ? calm : tense;
    const sound = currentOn(to);
    if (sound) await playOn(deck, to, sound);
  }
});

/**
 * End of a battle: resume what it paused on a deck. On the same queue as before, the held track, where it paused.
 * When the level came back to the deck's other queue (a battle begun at Tense that ends at Calm), that queue's own
 * track instead, so the deck comes back on the right queue with one fade; unless the deck plays already.
 */
export async function resumeHeld(deck: DeckId, queue: QueueId, soundId: string): Promise<void> {
  const held = queuePlaylist(deck, queue)?.sounds.get(soundId);
  if (held?.playing) return;
  const target = resumeTarget(queue, activeQueue(deck), !!held);
  if (target === "held") await playOn(deck, queuePlaylist(deck, queue), held);
  else if (target === "deck" && !isPlaying(deck)) await play(deck);
}

/**
 * Replace both of a deck's queues (loading a Score, score-deck.ts). A silent, cued or paused deck is cued on the
 * first track of the queue the level asks for. A playing deck fades to that track with its own track fade, as Set
 * Track does, and the track it was playing goes once it has faded. Each queue is cued on its first track.
 * Returns where the deck now waits: that queue, and its first track if it has one (a battle holding the deck resumes
 * that instead of the track it held, combat.reholdDeck).
 */
export async function replaceQueues(
  deck: DeckId, lists: Record<QueueId, readonly { path: string; name: string; cue?: string; chain?: CueChain }[]>,
): Promise<{ queue: QueueId; sound?: string }> {
  const playing = deckPlaylists(deck).map(p => ({ p, s: p.sounds.find((x: any) => x.playing) })).find(x => x.s);
  const firsts: Partial<Record<QueueId, string>> = {};
  for (const q of QUEUES) {
    const p = queuePlaylist(deck, q);
    if (!p) continue;
    const gone = p.sounds.filter((x: any) => x.id !== playing?.s.id).map((x: any) => x.id);
    if (gone.length) await p.deleteEmbeddedDocuments("PlaylistSound", gone);
    const created = lists[q].length ? await p.createEmbeddedDocuments("PlaylistSound", lists[q].map(trackDataOf)) : [];
    const ids: string[] = created.map((c: any) => c.id);
    if (ids.length) await p.updateEmbeddedDocuments("PlaylistSound", sortUpdates(ids), { render: false });
    firsts[q] = ids[0];
    if (ids[0]) await setCurrentOn(p, ids[0]);
    else if (p.getFlag(MODULE_ID, "current")) await p.unsetFlag(MODULE_ID, "current");
  }
  const q = wantedQueue(tensionOf(), lists.tense.length);
  const waits = { queue: q, ...(firsts[q] ? { sound: firsts[q] } : {}) };
  if (!playing) return waits;
  const target = queuePlaylist(deck, q);
  const first = firsts[q] ? target?.sounds.get(firsts[q]) : undefined;
  if (first) await playOn(deck, target, first);
  // With nothing to go to, it fades out here (clearing any position, which would cut it).
  else await playing.s.update({ playing: false, pausedTime: null });
  // Already stopping (it fades out), so taking it off the queue doesn't cut it short.
  await playing.s.delete();
  return waits;
}
