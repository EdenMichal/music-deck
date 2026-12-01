/**
 * Seeking a playing deck track, on every client.
 *
 * Foundry has no seek for a playing PlaylistSound: `sync()` leaves a playing Sound where it is, and `pausedTime`
 * is only read when playback begins. So, as with cue switches (cue-player.ts), the GM writes a request into the
 * document, `flags.music-deck.seek = {at, cue, n}` (decks.ts `seek`), every client sees the update and moves its
 * own Sound, and `n` (a nonce) makes a repeat of the same request count. The same update sets `pausedTime: at`, so a
 * client whose Sound starts later (a player joining, or one still loading the file) starts there, as Foundry does
 * for a track resumed from a pause.
 *
 * How the Sound moves:
 * - a track playing a cue: through the cue engine (CueSound.goTo "now" from `at`);
 * - a streamed track (an `<audio>` element, files over Sound.MAX_BUFFER_DURATION): in place, by setting the
 *   element's time. Pausing and playing it again would make Foundry build a second MediaElementAudioSourceNode for
 *   the same element, which Chromium refuses, leaving the track silent;
 * - a buffered track: paused and played again from `at`, Foundry's own way of starting a Sound at an offset.
 * Either of the last two then plans the doc's fade-out before the end, and the next track's preload, from `at`.
 */
import { MODULE_ID } from "./live-gain";
import { isCueSound } from "./cue-sound";
import { forgetPendingCue } from "./cue-player";
import { findCue } from "./cues";

/** The dip either side of a jump, so it doesn't click (Foundry's pause cuts the source dead). */
export const SEEK_FADE_MS = 40;
/** How long a request waits for a Sound that's still starting to be PLAYING, in 25 ms steps. */
const START_TRIES = 80;

export interface SeekRequest {
  /** File time, seconds. */
  at: number;
  /** The cue it lands in (a cue track), else null. */
  cue: string | null;
  n: string;
}

/** The latest request per PlaylistSound on this client: an older one still under way gives up. */
const latest = new WeakMap<object, number>();
let counter = 0;

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export function startSeek(): void {
  Hooks.on("updatePlaylistSound", (doc: any, changed: any) => {
    if (!changed.flags?.[MODULE_ID]?.seek) return;
    // `changed` only holds what differs from the last request; read the whole of it from the document.
    const req = doc.getFlag(MODULE_ID, "seek") as SeekRequest | undefined;
    if (req && Number.isFinite(req.at)) void seekHere(doc, req.at, req.cue ?? null);
  });
}

/** Move this client's Sound for `doc` to file time `at`. */
export async function seekHere(doc: any, at: number, cueId: string | null): Promise<void> {
  const token = ++counter;
  latest.set(doc, token);
  return seekWhenPlaying(doc, at, cueId, token, 0);
}

async function seekWhenPlaying(doc: any, at: number, cueId: string | null, token: number, tries: number): Promise<void> {
  if (latest.get(doc) !== token) return;
  const sound = doc.sound;
  if (!doc.playing || !sound || sound.failed) return;
  const STATES = foundry.audio.Sound.STATES;
  if (sound._state === STATES.LOADING || sound._state === STATES.STARTING) {
    // Still loading or starting, from where it was asked to start before this request: move it once it's PLAYING.
    // Foundry sends "play" while still STARTING (PLAYING comes after), and runs a listener added during that very
    // dispatch, so never retry from inside the event: always from a later task, and only so many times.
    if (tries >= START_TRIES) return;
    const retry = () => setTimeout(() => void seekWhenPlaying(doc, at, cueId, token, tries + 1), tries ? 25 : 0);
    if (tries === 0 && sound._state === STATES.LOADING) sound.addEventListener("play", retry, { once: true });
    else retry();
    return;
  }
  // Not started at all (audio locked, say): it starts from `pausedTime`, which the request also set.
  if (sound._state !== STATES.PLAYING) return;

  const cue = cueId && isCueSound(sound) ? findCue(sound.sheet, cueId) : undefined;
  if (cue) {
    // A short equal-power crossfade from where it was to `at`, scheduled on the audio clock like any cue switch.
    sound.goTo(cue, "now", SEEK_FADE_MS / 1000, at);
    forgetPendingCue(doc);
    return;
  }

  void Promise.resolve(sound.fade(0, { duration: SEEK_FADE_MS })).catch(() => {});
  await wait(SEEK_FADE_MS);
  if (latest.get(doc) !== token || doc.sound !== sound || !doc.playing || sound._state !== STATES.PLAYING) return;
  if (!sound.buffer && sound.element) {
    // Streamed: move the element. Foundry's currentTime is the audio clock minus startTime, so move that too.
    sound.element.currentTime = at;
    sound.startTime = sound.context.currentTime - at;
    doc._scheduleFadeOut?.();
  } else {
    sound.pause();
    // Foundry adds a paused Sound's `pausedTime` to an explicit offset; the offset is the whole of it here.
    sound.pausedTime = undefined;
    await sound.play({ offset: at, loop: doc.repeat, volume: doc.volume, fade: SEEK_FADE_MS });
    if (latest.get(doc) !== token || doc.sound !== sound || !sound.playing) return;
  }
  rearmPreload(doc, sound);
  // Foundry's PlaylistSound fades every start in from silence over the deck's track fade (_onStart); a seek isn't
  // a new start, so come straight back up. Not in the track's last `fadeDuration`: it's fading out there.
  const fade = Number(doc.fadeDuration) || 0;
  const inTail = !doc.repeat && fade > 0 && Number.isFinite(sound.duration) && sound.duration - at < fade / 1000;
  if (!inTail) void Promise.resolve(sound.fade(doc.volume, { duration: SEEK_FADE_MS })).catch(() => {});
}

/**
 * Foundry's Playlist#_onSoundStart loads the next track `CONFIG.Playlist.autoPreloadSeconds` before the end,
 * counting from when the Sound started, so it assumes a start at the top. After a seek, count from where it is.
 */
function rearmPreload(doc: any, sound: any): void {
  const playlist = doc.parent;
  if (typeof playlist?._getNextSound !== "function") return;
  const { SEQUENTIAL, SHUFFLE } = CONST.PLAYLIST_MODES;
  if (![SEQUENTIAL, SHUFFLE].includes(playlist.mode)) return;
  const apl = Number(CONFIG.Playlist?.autoPreloadSeconds);
  const left = sound.duration - (sound.currentTime ?? 0);
  clearTimeout(doc._preloadTimer);
  if (!Number.isFinite(apl) || !Number.isFinite(left)) return;
  doc._preloadTimer = setTimeout(() => {
    if (doc.playing) playlist._getNextSound(doc.id)?.load();
  }, Math.max(0, (left - apl) * 1000));
}
