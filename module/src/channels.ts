/**
 * The Music Deck playlists, created on first launch by the active GM.
 * Each carries `flags.music-deck.channel`; decks also store their current track, play mode and end mode.
 * Decks A and B have a second playlist each, their Tense queue (deck-queues.ts), marked only with
 * `flags.music-deck.tenseOf = "A"` or `"B"`. channelOf reads that as the deck's channel, so the crossfader, levels
 * and Panic treat it as that deck. It has no `channel` flag on purpose: an older version of the module finds a
 * deck's playlist by that flag alone, and must not mistake a Tense queue for the deck's own playlist.
 */
import type { ChannelId, DeckId, PlayDeck } from "./crossfader";
import { activeQueueOf, type QueueId } from "./deck-queues";
import { MODULE_ID, channelOf } from "./live-gain";
import { withIds, type EndMode } from "./queue";
import { SCENE_FADE_MS, tensionOf } from "./scenes";

export type PlayMode = "inOrder" | "shuffle" | "repeat";

export const DECKS: DeckId[] = ["A", "B"];

/** Every Music Deck channel is on Foundry's Music volume, so one Foundry slider sets all of it (v2.35, levels.ts). */
const DEFINITIONS: Record<ChannelId, { name: string; mode: string; channel: string }> = {
  A: { name: "Music Deck – A", mode: "SEQUENTIAL", channel: "music" },
  B: { name: "Music Deck – B", mode: "SEQUENTIAL", channel: "music" },
  battle: { name: "Music Deck – Battle Deck", mode: "SEQUENTIAL", channel: "music" },
  ambient: { name: "Music Deck – Ambient", mode: "SIMULTANEOUS", channel: "music" },
  sfx: { name: "Music Deck – SFX", mode: "DISABLED", channel: "music" },
};
const TENSE_NAMES: Record<DeckId, string> = { A: "Music Deck – A (Tense)", B: "Music Deck – B (Tense)" };

/** Which of its deck's queues a deck playlist is: "tense" for a Tense queue, else "calm". */
export const queueIdOf = (playlist: any): QueueId => (playlist?.getFlag?.(MODULE_ID, "tenseOf") ? "tense" : "calm");

/**
 * How to bring a Tense queue made with the earlier marking (`channel` plus `queue: "tense"`) up to `tenseOf`:
 * the flag to set and the flags to remove. Undefined for every other playlist.
 */
export function tenseMarkUpgrade(flags: Record<string, unknown> | undefined): { tenseOf: DeckId; unset: string[] } | undefined {
  if (flags?.queue !== "tense") return undefined;
  const deck = flags.channel;
  if (deck !== "A" && deck !== "B") return undefined;
  return { tenseOf: deck, unset: ["channel", "queue"] };
}

/**
 * A channel's own playlist. For decks A and B that's the Calm queue, which also keeps the deck's play mode, end mode
 * and loaded Score. To play, use deckPlaylist.
 */
export function playlistFor(channel: ChannelId): any {
  return game.playlists.find((p: any) => channelOf(p) === channel && queueIdOf(p) === "calm");
}

/** One of a deck's queues. The Battle deck has only its Calm one. */
export function queuePlaylist(deck: PlayDeck, queue: QueueId): any {
  if (queue === "calm" || deck === "battle") return playlistFor(deck);
  return game.playlists.find((p: any) => channelOf(p) === deck && queueIdOf(p) === "tense");
}

/** Every playlist of a deck: its Calm queue, then its Tense queue if it has one. */
export function deckPlaylists(deck: PlayDeck): any[] {
  return [playlistFor(deck), deck === "battle" ? undefined : queuePlaylist(deck, "tense")].filter(Boolean);
}

/** The queue a deck plays from now (deck-queues.ts): the one playing, else the one the tension level asks for. */
export function activeQueue(deck: PlayDeck): QueueId {
  if (deck === "battle") return "calm";
  const calm = playlistFor(deck);
  const tense = queuePlaylist(deck, "tense");
  return activeQueueOf(tensionOf(), {
    calmTracks: calm?.sounds.size ?? 0,
    tenseTracks: tense?.sounds.size ?? 0,
    calmPlaying: !!calm?.playing,
    tensePlaying: !!tense?.playing,
  });
}

/** The playlist a deck plays from now: its active queue. Every play, pause, skip and seek goes through this. */
export function deckPlaylist(deck: PlayDeck): any {
  return queuePlaylist(deck, activeQueue(deck));
}

/** A deck's sound by id, on whichever of its queues has it, with that queue's playlist. */
export function deckSound(deck: PlayDeck, soundId: string): { playlist: any; sound: any } | undefined {
  for (const playlist of deckPlaylists(deck)) {
    const sound = playlist.sounds.get(soundId);
    if (sound) return { playlist, sound };
  }
  return undefined;
}

const COMBAT_NAME = "Music Deck – Combat";

/**
 * The default battle music: a playlist of its own that the GM fills (＋⚔ in the Library, or Foundry's playlist
 * tools). It isn't a channel, so it shows in the Library like any playlist; combat picks from it at random.
 */
export function combatPlaylist(): any {
  return game.playlists.find((p: any) => p.getFlag(MODULE_ID, "combat"));
}

/** Add a track to the Combat playlist, unless it's already there. False if there's no Combat playlist. */
export async function addToCombat(path: string, name?: string): Promise<boolean> {
  const p = combatPlaylist();
  if (!p) return false;
  if (!p.sounds.some((s: any) => s.path === path)) {
    await p.createEmbeddedDocuments("PlaylistSound", [{ name: name ?? trackName(path), path }]);
  }
  return true;
}

export async function ensurePlaylists(): Promise<void> {
  // Phase 0 playlists only have the `deck` flag; give them the `channel` flag too.
  for (const p of game.playlists) {
    const deck = p.getFlag(MODULE_ID, "deck");
    if (deck && !p.getFlag(MODULE_ID, "channel")) await p.setFlag(MODULE_ID, "channel", deck);
  }
  // Tense queues made with the earlier marking move to `tenseOf`, before anything looks a deck's playlist up.
  for (const p of game.playlists) {
    const upgrade = tenseMarkUpgrade(p.flags?.[MODULE_ID]);
    if (!upgrade) continue;
    await p.setFlag(MODULE_ID, "tenseOf", upgrade.tenseOf);
    for (const key of upgrade.unset) await p.unsetFlag(MODULE_ID, key);
  }
  // Ambient layers fade in and out (sound scenes, Phase 4) unless the GM has set a fade of their own.
  const amb = playlistFor("ambient");
  if (amb && !amb.fade) await amb.update({ fade: SCENE_FADE_MS });
  if (!combatPlaylist()) {
    await foundry.documents.Playlist.create({
      name: COMBAT_NAME,
      mode: CONST.PLAYLIST_MODES.DISABLED,
      channel: "music",
      sorting: CONST.PLAYLIST_SORT_MODES.ALPHABETICAL,
      flags: { [MODULE_ID]: { combat: true } },
    });
  }
  const missing = (Object.keys(DEFINITIONS) as ChannelId[]).filter(c => !playlistFor(c));
  if (missing.length) {
    await foundry.documents.Playlist.createDocuments(missing.map(channel => ({
      name: DEFINITIONS[channel].name,
      mode: CONST.PLAYLIST_MODES[DEFINITIONS[channel].mode],
      channel: DEFINITIONS[channel].channel,
      sorting: CONST.PLAYLIST_SORT_MODES.MANUAL,
      ...(channel === "ambient" ? { fade: SCENE_FADE_MS } : {}),
      flags: { [MODULE_ID]: { channel } },
    })));
  }
  // Each deck's Tense queue, with the deck's own play mode.
  const tense = DECKS.filter(d => !queuePlaylist(d, "tense"));
  if (!tense.length) return;
  await foundry.documents.Playlist.createDocuments(tense.map(deck => ({
    name: TENSE_NAMES[deck],
    mode: playlistFor(deck)?.mode ?? CONST.PLAYLIST_MODES.SEQUENTIAL,
    channel: "music",
    sorting: CONST.PLAYLIST_SORT_MODES.MANUAL,
    flags: { [MODULE_ID]: { tenseOf: deck } },
  })));
}

/**
 * Create sounds on a playlist. Returns the id each one was given, in the order of `data`, whatever order Foundry
 * returns the documents in. A sound that wasn't created keeps its place here but isn't on the playlist.
 */
export async function createSounds(p: any, data: readonly object[]): Promise<string[]> {
  if (!data.length) return [];
  const made = withIds(data, () => foundry.utils.randomID());
  await p.createEmbeddedDocuments("PlaylistSound", made.data, { keepId: true });
  return made.ids;
}

/** createSounds, keeping only the sounds that were created. */
export async function createdSounds(p: any, data: readonly object[]): Promise<string[]> {
  return (await createSounds(p, data)).filter(id => p.sounds.has(id));
}

/** A playlist's sounds in queue order (manual sort). */
export function queueOf(playlist: any): any[] {
  return playlist ? playlist.sounds.contents.sort((a: any, b: any) => a.sort - b.sort) : [];
}

/** What a deck plays next, on its active queue: what's playing, else its cued track, else the first in playback order. */
export function currentSound(deck: PlayDeck): any {
  return currentOn(deckPlaylist(deck));
}

/** A queue's current track: what's playing, else its cued (or paused) track, else the first in playback order. */
export function currentOn(p: any): any {
  if (!p) return undefined;
  return p.sounds.find((s: any) => s.playing)
    ?? p.sounds.get(p.getFlag(MODULE_ID, "current"))
    ?? p.sounds.get(p.playbackOrder[0]);
}

export function playModeOf(deck: PlayDeck): PlayMode {
  const p = playlistFor(deck);
  if (p?.getFlag(MODULE_ID, "playMode") === "repeat") return "repeat";
  return p?.mode === CONST.PLAYLIST_MODES.SHUFFLE ? "shuffle" : "inOrder";
}

export function endModeOf(deck: PlayDeck): EndMode {
  return playlistFor(deck)?.getFlag(MODULE_ID, "endMode") === "stop" ? "stop" : "loop";
}

/** Turn a file path into a track name: "music/tavern/hearth_and-ale.mp3" → "hearth and ale". */
export function trackName(path: string): string {
  const file = decodeURIComponent(path.split("/").pop() ?? path);
  return file.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
}
