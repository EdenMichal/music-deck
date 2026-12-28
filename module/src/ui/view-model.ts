/**
 * Builds the template data for the Music Deck tab from the playlists, the mix and the library.
 */
import { LIST_META, type ListId } from "../builder-plan";
import { DECKS, activeQueue, combatPlaylist, currentOn, currentSound, deckPlaylist, endModeOf, playModeOf, playlistFor, queueOf, queuePlaylist } from "../channels";
import { QUEUES, QUEUE_NAMES, type QueueId } from "../deck-queues";
import { loadedScore, scoresOf } from "../score-deck";
import { scoreCounts } from "../scores";
import { channelGains, type DeckId, type PlayDeck } from "../crossfader";
import { onAir } from "../deck-play";
import { otherDeck, trackDuration } from "../decks";
import { linkStatus } from "../deck-client";
import { ambientPlaying, randomSource } from "../layers";
import { battleDeck, battleSource, combatBattle, inBattle } from "../combat";
import { followsFolder, generalSource, generalSourceName } from "../general";
import { cachedDuration, libraryScannedAt, libraryScanning, previewingPath } from "../library";
import { libraryRoot, tracksFor } from "../library-sources";
import { findNode, searchUnder, trail, tracksUnder, type LibFolder, type LibSource, type LibTrack } from "../library-tree";
import { getMix } from "../live-gain";
import { fadeSeconds } from "../mixer";
import { hearingSummary, playMode, playersHearing } from "../players";
import { activeScene, activeScenes, groupLayers, scenesOf, tensionOf, timeOf, timePartner } from "../scenes";
import { LEVELS, LEVEL_NAMES, playsAt, waitLabel, type TensionLevel, type TensionState } from "../tension-level";
import { TIMES, TIME_NAMES, otherTime, type TimeOfDay } from "../time-of-day";
import { arrangeGroups, arrangeLocations, groupKey } from "../scene-groups";
import { followsDarkness } from "../day-night";
import { getSheet } from "../cue-sheets";
import { filterOptions, isFiltering, matchesFilter, searchText, FILTER_KINDS, type FilterKind, type TrackFilter } from "../track-filter";
import { infoFor, infoVocabulary } from "../track-info-store";
import { pendingCue, playingCueOf } from "../cue-player";
import { colorOf } from "./editor-model";
import { nextPhaseCue } from "../cues";

export type View = "music" | "ambient" | "sfx" | "library";

export interface UiState {
  view: View;
  queue: DeckId;
  /** Which of that deck's queues the Music tab shows; none: the one it plays from now. */
  list?: QueueId;
  query: string;
  /** Library: which source, and the folder or playlist you're in ("" = the top). */
  source: LibSource;
  at: string;
  /** Library: the moods, artists and tags it's narrowed to, and whether the filter's choices show. */
  filter: TrackFilter;
  filterOpen?: boolean;
  /** Library: the track whose cues are opened as sub-rows. */
  openCues?: string;
  /** Library, in the Builder: the row whose name is being typed (library-plan.ts rowKey). */
  renaming?: string;
  /** Ambient: the scene a Library ＋Amb adds to, chosen with a scene's "Add a layer" button. */
  ambientTarget?: string;
}

const SOURCE_KEY = "music-deck.librarySource";
export function savedSource(): LibSource | undefined {
  try { const v = localStorage.getItem(SOURCE_KEY); return v === "files" || v === "playlists" ? v : undefined; } catch { return undefined; }
}
export function saveSource(source: LibSource): void {
  try { localStorage.setItem(SOURCE_KEY, source); } catch { /* private window: just don't remember */ }
}

/** Which parts of the tab the GM has folded away: the Volumes, Decks, Battle deck and Scores sections, and the tab's list (view). */
export type Fold = "volumes" | "decks" | "battle" | "scores" | "view";
export type Folds = Partial<Record<Fold, boolean>>;
const FOLDS_KEY = "music-deck.folds";
export function savedFolds(): Folds {
  try { const v = JSON.parse(localStorage.getItem(FOLDS_KEY) ?? "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
export function saveFolds(folds: Folds): void {
  try { localStorage.setItem(FOLDS_KEY, JSON.stringify(folds)); } catch { /* private window: just don't remember */ }
}

/** One line for a folded Volumes section: each channel's level, or "muted". */
export function volumesSummary(mix: { musicVol: number; muted: boolean; ambientVol: number; ambientMuted: boolean; sfxVol: number; sfxMuted: boolean }): string {
  const level = (name: string, v: number, muted: boolean) => `${name} ${muted ? "muted" : pct(v)}`;
  return [level("Music", mix.musicVol, mix.muted), level("Ambient", mix.ambientVol, mix.ambientMuted), level("SFX", mix.sfxVol, mix.sfxMuted)].join(" · ");
}

/** One line for a folded Decks section: what the players hear. */
export function decksSummary(cards: readonly { id: string; title: string; playing: boolean; audible: boolean }[], panic: boolean): string {
  if (panic) return "Faded out";
  const onAir = cards.filter(c => c.playing && c.audible);
  if (onAir.length === 1) return `${onAir[0].id} on air · ${onAir[0].title}`;
  if (onAir.length > 1) return `${onAir.map(c => c.id).join(" and ")} on air`;
  return "Nothing on air";
}

const LIBRARY_ROWS = 150;
const pct = (v: number) => Math.round(v * 100);

export function formatTime(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return "";
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

// A CueSound reports the cue's end as its duration (Infinity while looping); the readout wants the file's.
const durationOf = trackDuration;

/** A deck's readout while it has a position: "1:23 / 4:56" playing, "Paused · 1:23" otherwise. */
export function positionStatus(playing: boolean, at: number | undefined, duration: number | undefined): string {
  return playing ? `${formatTime(at)} / ${formatTime(duration)}` : `Paused · ${formatTime(at)}`;
}

/** Arrow keys on a deck's progress bar move this far, in seconds. */
export const SEEK_STEP_S = 5;

/**
 * The deck card's progress bar as a slider (role="slider"): whether it can seek (a track whose length is known),
 * and its value for assistive tech, in whole seconds.
 */
export function seekState(hasTrack: boolean, at: number | undefined, duration: number | undefined) {
  const on = hasTrack && !!duration && Number.isFinite(duration) && duration > 0;
  const now = on ? Math.min(Math.max(0, at ?? 0), duration!) : 0;
  return {
    on,
    at: now,
    duration: on ? duration! : 0,
    now: Math.round(now),
    max: on ? Math.round(duration!) : 0,
    text: on ? `${formatTime(now)} of ${formatTime(duration)}` : hasTrack ? "Length not known yet" : "No track",
  };
}

/** Where on a bar a pointer at `x` points, 0..1 (the bar starts at `left` and is `width` wide). */
export function seekFraction(x: number, left: number, width: number): number {
  if (!(width > 0) || !Number.isFinite(x)) return 0;
  return Math.min(1, Math.max(0, (x - left) / width));
}

/** An arrow key's step from `at`, `dir` steps of SEEK_STEP_S, kept inside the track. */
export function stepSeek(at: number, dir: number, duration: number, step = SEEK_STEP_S): number {
  return Math.min(Math.max(0, at + dir * step), Math.max(0, duration));
}

/** What a deck is doing, for the card's look: playing, paused, cued (loaded, waiting) or empty. */
export type DeckState = "playing" | "paused" | "cued" | "empty";
export const STATE_ICONS: Record<DeckState, string> = {
  playing: "fa-play", paused: "fa-pause", cued: "fa-circle-dot", empty: "fa-circle",
};

/** Which deck the Fade button goes to: the far side from where the crossfader is. */
export const fadeTarget = (fader: number): DeckId => (fader < 0.5 ? "B" : "A");

export function deckCard(deck: PlayDeck) {
  const p = deckPlaylist(deck);
  const sound = currentSound(deck);
  const gain = channelGains(getMix())[deck];
  const playing = !!sound?.playing;
  const paused = !playing && !!sound?.pausedTime;
  const elapsed = playing ? sound.sound?.currentTime : sound?.pausedTime;
  const duration = durationOf(sound);
  let status = "Empty: add tracks from the Library";
  if (sound) status = playing || paused ? positionStatus(playing, elapsed, duration) : "Cued · ready";
  const state: DeckState = playing ? "playing" : paused ? "paused" : sound ? "cued" : "empty";
  const battle = deck === "battle";
  return {
    id: deck,
    css: deck.toLowerCase(),
    label: battle ? "the Battle deck" : `deck ${deck}`,
    // The Battle deck's tile shows a weapon in place of a letter, and its play button never fades the A/B crossfader.
    battle,
    // Matches pressPlay (deck-play.ts): a playing deck pauses; during a battle A or B ends it; else a stopped one plays if the fader has it on air.
    playTip: battle && !inBattle() ? "Fade to the Battle deck (A and B pause)"
      : playing ? "Pause"
      : !battle && inBattle() ? `End the battle and play deck ${deck}`
      : battle || onAir(deck) ? "Play"
      : `Fade to deck ${deck}`,
    title: sound?.name ?? "No track",
    status,
    state,
    stateIcon: STATE_ICONS[state],
    playing,
    hasTrack: !!sound,
    audible: gain > 0.001,
    progress: duration && elapsed ? Math.min(100, (elapsed / duration) * 100) : 0,
    seek: seekState(!!sound, elapsed, duration),
    soundId: sound?.id,
    count: p?.sounds.size ?? 0,
    // On its Tense queue: a "Tense" tag by the track's name.
    tense: deck !== "battle" && activeQueue(deck) === "tense",
    cues: cueChips(sound),
    phase: phaseChip(deck, sound),
  };
}

/**
 * The deck card's Next phase chip: on a track whose cues have combat roles, or on the battle deck
 * during a combat. It names the phase it would go to, and is off at the last one.
 */
export function phaseChip(deck: PlayDeck, sound: any) {
  const sheet = getSheet(sound?.path);
  if (!sound || !sheet?.cues.length) return null;
  if (!sheet.cues.some(c => c.role === "battle") && battleDeck() !== deck) return null;
  const next = nextPhaseCue(sheet, playingCueOf(sound)?.id);
  return {
    next: next?.name ?? null,
    tip: next ? `Next phase: ${next.name}, at the end of the loop` : "This is the last phase",
  };
}

/**
 * A deck card's cue chips (track editor T3): number, name and colour as in the editor, the cue you hear lit, a
 * switch waiting for the end of the loop pending. Null for a track without cues.
 */
export function cueChips(sound: any) {
  const sheet = getSheet(sound?.path);
  if (!sound || !sheet?.cues.length) return null;
  const heard = playingCueOf(sound);
  const waiting = pendingCue(sound);
  return sheet.cues.map((c, i) => {
    const pending = waiting?.id === c.id;
    const lit = heard?.id === c.id;
    const how = pending ? "Switching at the end of the loop" : lit ? (sound.playing ? "Playing" : "Starts here") : "Click: go to it. Shift-click: now";
    return { id: c.id, n: c.pad ?? i + 1, name: c.name, color: colorOf(c, i), lit, pending, once: c.mode === "once", tip: `${c.name} · ${how}. Right-click for more.` };
  });
}

/** The Stream Deck indicator in the status line; hidden when the link is off. */
function linkChip() {
  switch (linkStatus()) {
    case "connected": return { css: "on", label: "", tip: "Stream Deck connected" };
    case "pairing": return { css: "pair", label: "Pair deck", tip: "Type the code shown on your Stream Deck to link it" };
    case "elsewhere": return { css: "off", label: "", tip: "Another Foundry window has the Stream Deck. Click to use it here." };
    case "connecting":
    case "offline": return { css: "off", label: "", tip: "Stream Deck not found. Open the Stream Deck app; Music Deck reconnects by itself." };
    default: return null;
  }
}

const TENSION_ICONS: Record<TensionLevel, string> = { calm: "fa-feather", tense: "fa-eye", battle: "fa-khanda" };

/**
 * The tab's Tension switch: Calm, Tense and Battle, each with its icon and word, the current one pressed. Battle's
 * tooltip says it brings in the Battle deck; during a battle, Calm and Tense say they end it.
 */
export function tensionSwitch(state: TensionState) {
  const inBattleNow = state.level === "battle";
  return LEVELS.map(level => {
    const name = LEVEL_NAMES[level];
    const tip = level === state.level ? `Tension is ${name}`
      : level === "battle" ? "Battle: bring in the Battle deck. Scene layers set to play at Battle come in"
      : inBattleNow ? `${name}: end the battle and go to ${name}`
      : `${name}: scene layers set to play at ${name} come in, the others fade out`;
    return { level, name, icon: TENSION_ICONS[level], on: level === state.level, tip };
  });
}

const TIME_ICONS: Record<TimeOfDay, string> = { day: "fa-sun", night: "fa-moon" };

/**
 * The tab's Time of day switch, under Tension: Day and Night, each with its icon and word, the current one pressed.
 * A press always acts, so the current one's tooltip says what pressing it again does.
 */
export function timeSwitch(now: TimeOfDay) {
  return TIMES.map(time => {
    const name = TIME_NAMES[time];
    const other = TIME_NAMES[otherTime(time)];
    const tip = time === now ? `Time of day is ${name}. Press again to swap a ${other} scene you started by hand`
      : `${name}: each playing scene that has a ${name} scene at its location fades to it`;
    return { id: time, name, icon: TIME_ICONS[time], on: time === now, tip };
  });
}

/**
 * The Follow map button beside the switch: pressed while the active map sets the time of day from its darkness
 * (day-night.ts). It names the map, since the active map isn't always the one on screen. Off, and saying why, when
 * no map is active.
 */
export function followButton(map: { name?: string } | null | undefined, on: boolean) {
  if (!map) return { on: false, off: true, tip: "Follow map: no map is active, so there is no darkness to follow" };
  const rule = "Night when it is more than half dark, Day when it is lighter";
  return {
    on, off: false,
    tip: on ? `Time of day follows the darkness of ${map.name}, the active map. ${rule}. Press to stop following`
      : `Follow the darkness of ${map.name}, the active map. ${rule}`,
  };
}

/**
 * A located scene's label in the Ambient tab: its location, and a sun or a moon with the word for a screen reader.
 * "Any time" has no icon. `partner` is the name of the scene it swaps with, when it has one. Null for a scene with
 * no location. The location and the names are free text: the template must escape them, the tooltip included.
 */
export function placeTag(location: string | undefined, time: TimeOfDay | undefined, partner?: string) {
  if (!location) return null;
  if (!time) return { location, icon: null, word: "Any time", tip: `${location}, any time. This scene never swaps.` };
  const word = TIME_NAMES[time];
  const other = TIME_NAMES[otherTime(time)];
  return {
    location, icon: TIME_ICONS[time], word,
    tip: partner ? `${location}, ${word}. It fades to ${partner} when the time of day turns to ${other}.`
      : `${location}, ${word}. It has no ${other} scene with layers to swap with.`,
  };
}

/**
 * A scene layer's tag while it waits for another tension level: the levels it plays at. Null when it plays at this
 * level, or is turned off in its scene (the crossed-out look says that). `swaps`: its scene has a partner for the
 * other time of day, so a layer turned on by hand also stops when the scene swaps.
 */
export function waitTag(
  at: readonly TensionLevel[] | undefined, level: TensionLevel, off: boolean, on: boolean, swaps = false,
): { label: string; tip: string } | null {
  if (off || playsAt(at, level) || !at) return null;
  const label = waitLabel(at);
  return {
    label,
    tip: on ? `Plays at ${label}. Turned on by hand: it goes back to waiting at the next tension change${swaps ? ", or when its scene swaps" : ""}.`
      : `Plays at ${label}. It comes in when the tension is ${label.replace(", ", " or ")}.`,
  };
}

export function nowContext() {
  const mix = getMix();
  const ambient = playlistFor("ambient");
  const layersOn = ambient?.sounds.filter((s: any) => s.playing).map((s: any) => s.name) ?? [];
  const mode = playMode();
  const hearing = hearingSummary(playersHearing(), mode);
  // Only the active GM can drive the mix; say so if that's someone else.
  const driver = game.users.activeGM;
  const otherDriver = driver && !driver.isSelf ? ` · ${driver.name} is running the mixer` : "";
  const cards = DECKS.map(deckCard);
  return {
    decks: cards,
    battle: battleContext(),
    fold: savedFolds(),
    volumesSummary: volumesSummary(mix),
    decksSummary: decksSummary(cards, mix.panic),
    fader: pct(mix.fader),
    musicVol: pct(mix.musicVol),
    muted: mix.muted,
    panic: mix.panic,
    ambient: { names: layersOn.join(" · ") || "off", on: ambientPlaying(), vol: pct(mix.ambientVol), muted: mix.ambientMuted },
    sfx: { vol: pct(mix.sfxVol), muted: mix.sfxMuted },
    status: `${hearing.text}${otherDriver}`,
    // The status dot: none (no players), table (Table play), warn (someone can't hear), ok (all hearing).
    hear: mode === "table" ? "table" : hearing.cantHear.length ? "warn" : playersHearing().length ? "ok" : "none",
    fadeTo: fadeTarget(mix.fader),
    cantHear: hearing.cantHear.length ? {
      label: `${hearing.cantHear.length} can't hear`,
      who: `${hearing.cantHear.join(", ")} ${hearing.cantHear.length === 1 ? "needs" : "need"} to click once in Foundry.`,
      tip: `${hearing.cantHear.join(", ")} can't hear Foundry yet. Their browser needs one click first; they see a banner asking for it.`,
    } : null,
    fadeSeconds: fadeSeconds(),
    mode: mode === "table"
      ? { id: "table", next: "online", label: "Table play", icon: "fa-people-roof",
          tip: "Table play: only this computer plays sound, and the players' Foundry stays quiet. Click for Online play." }
      : { id: "online", next: "table", label: "Online play", icon: "fa-globe",
          tip: "Online play: everyone hears Foundry on their own device. Click for Table play." },
    link: linkChip(),
    tension: tensionSwitch(tensionOf(ambient)),
    timeOfDay: timeSwitch(timeOf(ambient)),
    timeFollow: followButton(game.scenes?.active, followsDarkness(game.scenes?.active)),
  };
}

/** One line for a folded Battle deck: in or not, what plays, and its level. */
export function battleSummary(on: boolean, playing: string | null, tracks: number, vol: number, muted: boolean): string {
  const level = muted ? "muted" : `${pct(vol)}%`;
  if (on) return playing ? `On · ${playing} · ${level}` : `On · ${level}`;
  return tracks ? `Ready · ${tracks} track${tracks === 1 ? "" : "s"}` : "Empty";
}

/**
 * The Battle deck under A and B (v2.39), always there: its card, its own level, and its queue, where a row plays
 * now (bringing the Battle deck in, outside combat).
 */
export function battleContext() {
  const p = playlistFor("battle");
  if (!p) return null;
  const mix = getMix();
  const current = currentSound("battle");
  return {
    card: deckCard("battle"),
    vol: pct(mix.battleVol),
    on: inBattle(),
    summary: battleSummary(inBattle(), current?.playing ? current.name : null, p.sounds.size, mix.battleVol, mix.muted),
    note: !inBattle() ? (p.sounds.size ? "Ready. Press Play to bring it in" : "Empty. Press Play to load your battle music")
      : combatBattle() ? "Combat · A and B resume after" : "On · A and B resume after",
    rows: soundRows(queueOf(p), current, { listLabel: "the Battle deck" }),
    modes: deckModes("battle"),
  };
}

/** A row as the shared row shows it (templates/parts/queue-row.hbs), in the tab and in the Builder. */
export interface RowIn { id: string; name: string; playing: boolean; current: boolean; paused: boolean; duration?: number }

export function rowContext(r: RowIn, i: number, count: number) {
  return {
    id: r.id, index: i, n: i + 1, name: r.name, duration: formatTime(r.duration),
    playing: r.playing, current: r.current, paused: r.paused,
    // The current track, waiting to start: not while it plays or sits paused.
    next: r.current && !r.playing && !r.paused,
    first: i === 0, last: i === count - 1,
  };
}

/** A queue's sounds as rows, `current` being its current track; `extra` goes on every row (the tab's buttons need it). */
export function soundRows(sounds: any[], current: any, extra: Record<string, unknown> = {}) {
  return sounds.map((s: any, i: number) => {
    const isCurrent = s.id === current?.id;
    const row = { id: s.id, name: s.name, playing: !!s.playing, current: isCurrent, paused: isCurrent && !s.playing && !!s.pausedTime, duration: durationOf(s) };
    return { ...rowContext(row, i, sounds.length), ...extra };
  });
}

/** Where a queue's current track is: its id, and whether it plays, sits paused, or is cued to start. */
export function queueCurrent(deck: DeckId, queue: QueueId): { soundId?: string; state: DeckState } {
  const sound = currentOn(queuePlaylist(deck, queue));
  if (!sound) return { state: "empty" };
  return { soundId: sound.id, state: sound.playing ? "playing" : sound.pausedTime ? "paused" : "cued" };
}

/**
 * The queue switch above a deck's queue: Calm queue and Tense queue with their counts, the one shown pressed and the
 * one the deck plays from now marked "now".
 */
export function queueSwitch(deck: DeckId, shown: QueueId, active: QueueId) {
  return QUEUES.map(q => {
    const count = queuePlaylist(deck, q)?.sounds.size ?? 0;
    const name = `${QUEUE_NAMES[q]} queue`;
    const now = q === active;
    return {
      id: q, name, count, on: q === shown, now, icon: TENSION_ICONS[q],
      tip: `${name}: ${count} track${count === 1 ? "" : "s"}. ${now ? `Deck ${deck} plays from it now.` : q === "tense" ? `Deck ${deck} plays from it when the tension is Tense.` : `Deck ${deck} plays from it at Calm, and at Tense while its Tense queue is empty.`}`,
    };
  });
}

/**
 * The Scores list, in the tab and the Builder: each Score with its counts and whether it's loaded on A or B. `open`
 * is the Score open in the Builder.
 */
export function scoresContext(open?: string) {
  const onA = loadedScore("A"), onB = loadedScore("B");
  return scoresOf().map(s => {
    const decks = [onA === s.id ? "A" : "", onB === s.id ? "B" : ""].filter(Boolean);
    return {
      id: s.id, name: s.name, counts: scoreCounts(s), open: s.id === open,
      on: decks.join(" and "), onLong: decks.map(d => `Deck ${d}`).join(" and "),
    };
  });
}

export function musicContext(state: UiState) {
  const deck = state.queue;
  const active = activeQueue(deck);
  const list = state.list ?? active;
  const p = queuePlaylist(deck, list);
  const other = otherDeck(deck);
  const rows = soundRows(queueOf(p), currentOn(p), { other, otherCss: other.toLowerCase(), listLabel: LIST_META[`${deck}:${list}` as ListId].label });
  return {
    deck,
    list,
    tenseList: list === "tense",
    queues: queueSwitch(deck, list, active),
    listId: `${deck}:${list}`,
    tabs: DECKS.map(d => ({ id: d, css: d.toLowerCase(), active: d === deck })),
    rows,
    modes: deckModes(deck),
    scores: scoresContext(),
    scoresFold: !!savedFolds().scores,
    scoresSummary: scoresSummary(scoresOf().length),
  };
}

/** One line for a folded Scores section. */
export const scoresSummary = (count: number): string => (count ? `${count} score${count === 1 ? "" : "s"}` : "None yet");

/** The queue's three toggles: Shuffle and Repeat one are play modes (one at a time); Repeat is the end mode. */
function deckModes(deck: PlayDeck) {
  const play = playModeOf(deck);
  const loop = endModeOf(deck) === "loop";
  return [
    { mode: "shuffle", on: play === "shuffle", icon: "fa-shuffle", label: "Shuffle", tip: play === "shuffle" ? "Shuffle is on: the queue plays in a random order" : "Shuffle: play the queue in a random order" },
    { mode: "repeat", on: loop, icon: "fa-repeat", label: "Repeat", tip: loop ? "Repeat is on: after the last track the queue starts over" : "Repeat the queue (off: the deck stops after the last track)" },
    { mode: "repeatOne", on: play === "repeat", icon: "fa-repeat-1", label: "Repeat one", tip: play === "repeat" ? "Repeat one is on: the current track plays again and again" : "Repeat one: play the current track again and again" },
  ];
}

const SCENE_FOLDS_KEY = "music-deck.sceneFolds";
/** Which scenes the GM has opened (true) or closed (false) in the Ambient tab, on this browser. */
/** The General section's key among the scene folds (scene ids are random, so it can't clash). */
export const GENERAL_FOLD = "general";

export function savedSceneFolds(): Record<string, boolean> {
  try { const v = JSON.parse(localStorage.getItem(SCENE_FOLDS_KEY) ?? "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
export function saveSceneFolds(folds: Record<string, boolean>): void {
  try { localStorage.setItem(SCENE_FOLDS_KEY, JSON.stringify(folds)); } catch { /* private window: just don't remember */ }
}

/** How the Ambient tab lists the scenes: in the GM's own order and groups, or under their locations. */
export type SceneView = "groups" | "places";
const SCENE_VIEW_KEY = "music-deck.sceneView";
/** The view the Ambient tab opens in on this browser: My groups until By location is chosen. */
export function savedSceneView(): SceneView {
  try { return localStorage.getItem(SCENE_VIEW_KEY) === "places" ? "places" : "groups"; } catch { return "groups"; }
}
export function saveSceneView(view: SceneView): void {
  try { localStorage.setItem(SCENE_VIEW_KEY, view); } catch { /* private window: just don't remember */ }
}

const SECTION_FOLDS_KEY = "music-deck.sceneSectionFolds";
/**
 * A group's or a location's key among the section folds. A group and a location of one name fold apart, and the
 * scenes with no location have the key "place:".
 */
export const sectionFold = (view: SceneView, key: string): string => `${view === "groups" ? "group" : "place"}:${key}`;
/** Which groups and locations the GM has closed (false) or opened again (true) in the Ambient tab, on this browser. */
export function savedSectionFolds(): Record<string, boolean> {
  try { const v = JSON.parse(localStorage.getItem(SECTION_FOLDS_KEY) ?? "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
export function saveSectionFolds(folds: Record<string, boolean>): void {
  try { localStorage.setItem(SECTION_FOLDS_KEY, JSON.stringify(folds)); } catch { /* private window: just don't remember */ }
}
/**
 * Forget how a group was folded. Called when a group goes away (ungroup) and when one is made under a name no scene
 * has, so a new group that takes an old name opens, and the scenes you just put in it don't vanish under a folded
 * header.
 */
export function forgetGroupFold(name: string): void {
  const folds = savedSectionFolds();
  const key = sectionFold("groups", groupKey(name));
  if (!(key in folds)) return;
  delete folds[key];
  saveSectionFolds(folds);
}

/** The switch at the top of the Ambient tab: My groups and By location, the view that shows pressed. */
export function sceneViewSwitch(view: SceneView) {
  return [
    { id: "groups", name: "My groups", icon: "fa-folder", on: view === "groups",
      tip: "My groups: the scenes in your own order. Drag a scene onto another to group them" },
    { id: "places", name: "By location", icon: "fa-location-dot", on: view === "places",
      tip: "By location: the same scenes under their locations. To move a scene, edit its Location" },
  ];
}

/** A group's or a location's line: how many scenes it holds, and how many of them play. */
export function sectionSummary(count: number, playing: number): string {
  const scenes = `${count} scene${count === 1 ? "" : "s"}`;
  return playing ? `${scenes} · ${playing} playing` : scenes;
}

/**
 * A group's or a location's header in the Ambient tab. `playing` is how many of its scenes are on, which a folded
 * section still shows. The name is free text: the template escapes it, and the tooltips are plain text.
 */
export function sectionHead(view: SceneView, key: string, name: string, count: number, playing: number, folds: Record<string, boolean>) {
  const grouped = view === "groups";
  const fold = sectionFold(view, key);
  return {
    key, name, grouped, fold, count, playing,
    // A section stays as the GM left it. It never opens because a scene in it started.
    open: folds[fold] ?? true,
    icon: grouped ? "fa-folder" : "fa-location-dot",
    // For a screen reader, before the name. The scenes with no location need none: their heading says it.
    word: grouped ? "Group" : key ? "Location" : "",
    summary: sectionSummary(count, playing),
    tip: grouped ? `Show or hide the scenes in ${name}. Right-click to rename, ungroup or move.`
      : key ? `Show or hide the scenes at ${name}.` : "Show or hide the scenes with no location.",
    gripTip: `Drag to move ${name} and its scenes. Alt+Up and Alt+Down move the group that has focus.`,
  };
}

/** A scene's line: how many of its layers play, or, while it's not playing, how many you've turned off in it. */
export function sceneSummary(count: number, on: number, off = 0): string {
  if (!count) return "No layers";
  const layers = `${count} layer${count === 1 ? "" : "s"}`;
  return on ? `${on} of ${layers} on` : off ? `${layers}, ${off} off` : layers;
}

/**
 * The play button's tooltip. Click: the scene alone (or fade it out if it's the only one on). Shift-click: stack it
 * on top of the scenes playing, or fade just it out (v2.33).
 */
export function scenePlayTip(name: string, on: boolean, scenesOn: number): string {
  const click = on && scenesOn === 1 ? `Fade ${name} out` : on ? `Keep only ${name}: the other scenes fade out` : `Fade to ${name}: its layers in, every other scene out`;
  const shift = on ? `Shift-click: fade just ${name} out` : `Shift-click: add ${name} on top`;
  return `${click}. ${shift}.`;
}

/**
 * The Ambient tab's list. `scenes` are the scene rows in the stored order. `blocks` is what is drawn: in My groups
 * each scene outside a group and each group with its scenes, and in By location one section for each location. With
 * no group set, My groups draws the rows one by one, as the tab did before groups.
 */
export function ambientContext(view: SceneView = savedSceneView()) {
  const p = playlistFor("ambient");
  const sounds = queueOf(p);
  const byId = new Map<string, any>(sounds.map((s: any) => [s.id, s]));
  const playing = activeScenes();
  const sceneVols = getMix().sceneVols ?? {};
  const folds = savedSceneFolds();
  const all = scenesOf(p);
  const { groups, unsorted } = groupLayers(all, sounds.map((s: any) => s.id));
  const { level } = tensionOf(p);
  const volumes: Record<string, number> = Object.fromEntries(sounds.map((s: any) => [s.id, s.volume]));
  const layer = (id: string, off = false, at?: TensionLevel[], swaps = false) => {
    const s = byId.get(id);
    return { id, name: s.name, on: s.playing, off, level: pct(s.volume), wait: waitTag(at, level, off, !!s.playing, swaps) };
  };
  const sceneRows = groups.map(({ id, layers }) => {
    const scene = all.find(s => s.id === id)!;
    const own = new Map(scene.layers.map(l => [l.id, l]));
    // The scene that takes over when the time of day turns to the other one, if it has one.
    const partner = scene.time ? timePartner(all, scene, otherTime(scene.time), volumes) : undefined;
    const rows = layers.map(id => layer(id, !!own.get(id)?.off, own.get(id)?.at, !!partner));
    const on = rows.filter(r => r.on).length;
    const isActive = playing.includes(id);
    return {
      id,
      name: scene.name,
      // Valid by now (scenes.sceneFields), so the template can put it in a style attribute.
      color: scene.color,
      // Free text: the template escapes it, and its tooltip is plain text.
      place: placeTag(scene.location, scene.time, partner?.name),
      active: isActive,
      level: pct(sceneVols[id] ?? 1),
      open: folds[id] ?? isActive,
      layers: rows,
      summary: sceneSummary(rows.length, on, rows.filter(r => r.off).length),
      playTip: scenePlayTip(scene.name, isActive, playing.length),
    };
  });
  const rowOf = new Map(sceneRows.map(row => [row.id, row]));
  const sectionFolds = savedSectionFolds();
  const section = (key: string, name: string, members: readonly { id: string }[]) => {
    const own = members.map(s => rowOf.get(s.id)!);
    return { section: { ...sectionHead(view, key, name, own.length, own.filter(r => r.active).length, sectionFolds), scenes: own } };
  };
  return {
    sceneView: view,
    // Only My groups can be reordered: the grips, Alt+Up and Alt+Down, and the drop targets are its own.
    sceneOrder: view === "groups",
    viewSwitch: sceneViewSwitch(view),
    scenes: sceneRows,
    blocks: view === "places"
      ? arrangeLocations(all).map(s => section(s.key, s.name, s.scenes))
      : arrangeGroups(all).map(b => (b.kind === "scene" ? { scene: rowOf.get(b.scene.id)! } : section(b.key, b.name, b.scenes))),
    general: unsorted.map(id => ({ ...layer(id), follows: followsFolder(byId.get(id)) })),
    generalOpen: folds[GENERAL_FOLD] ?? true,
    generalSource: generalSourceName(),
  };
}

export function sfxContext() {
  return {
    pads: queueOf(playlistFor("sfx")).map((s: any) => {
      const source = randomSource(s);
      return { id: s.id, name: s.name, playing: s.playing, random: source ? tracksFor(source).length : 0 };
    }),
  };
}

/** A filter button's name, which finds it again after a render. A value is free text, so it's encoded. */
const filterField = (kind: FilterKind, value: string): string => `${kind}-${encodeURIComponent(value)}`;

/** The Library's filter: the values that are on, and, while it's open, every value the tracks here have. */
export function filterContext(state: UiState, node: LibFolder) {
  const named = <T extends { kind: FilterKind; value: string }>(o: T) => ({ ...o, field: filterField(o.kind, o.value) });
  const on = FILTER_KINDS.flatMap(kind => state.filter[kind].map(value => named({ kind, value })));
  const sections = state.filterOpen ? filterOptions(tracksUnder(node).map(t => infoFor(t.path)), state.filter, infoVocabulary().moods) : [];
  return {
    filterOpen: !!state.filterOpen,
    filterChips: on,
    filterSections: sections.map(s => ({ name: s.name, options: s.options.map(named) })),
  };
}

export function libraryContext(state: UiState) {
  const root = libraryRoot(state.source);
  const crumbs = trail(root, state.at || root.id);
  const scanned = libraryScannedAt();
  const node = findNode(root, state.at) ?? root;
  return {
    query: state.query,
    sources: (["playlists", "files"] as LibSource[]).map(id => ({ id, label: id === "files" ? "Files" : "Playlists", active: id === state.source })),
    crumbs: (crumbs.length ? crumbs : [root]).map((n, i, all) => ({ id: n.id, label: n.name, last: i === all.length - 1 })),
    total: node.count,
    files: state.source === "files",
    scanned: scanned ? new Date(scanned).toLocaleString() : "never",
    scanning: libraryScanning(),
    // The Builder's New folder and New playlist: in a folder of Foundry's playlists, or at their top.
    canCreate: state.source === "playlists" && node.kind === "folder",
    here: node.name,
    ...filterContext(state, node),
  };
}

/** A Library row's artist and moods, and all its info for the tooltip. */
export function infoRow(path: string) {
  const info = infoFor(path);
  const by = [...(info?.artist ? [{ kind: "artists", value: info.artist }] : []), ...(info?.moods ?? []).map(value => ({ kind: "moods", value }))];
  return { info: by, infoTip: [info?.artist, info?.moods?.join(", "), info?.tags?.join(", "), info?.source].filter(Boolean).join(" · ") };
}

/** The scene a Library ＋Amb adds to: the one whose "Add a layer" you pressed, else the scene that's on. */
export function ambientTargetOf(state: UiState): { id: string; name: string } | undefined {
  const all = scenesOf();
  const id = all.some(s => s.id === state.ambientTarget) ? state.ambientTarget : activeScene();
  const scene = id ? all.find(s => s.id === id) : undefined;
  return scene && { id: scene.id, name: scene.name };
}

export function libraryListContext(state: UiState) {
  const root = libraryRoot(state.source);
  const target = ambientTargetOf(state);
  const ambTo = target ? `to the ${target.name} scene` : "to General (plays alongside any scene)";
  const node = findNode(root, state.at) ?? root;
  const battle = battleSource();
  const general = generalSource();
  const previewing = previewingPath();
  // The Builder organises Foundry's playlists (a ⋯ menu on each row); the files on disk it can only read.
  const files = state.source === "files";
  // The Combat playlist keeps its name and can't be deleted: its menu only moves it.
  const combat = combatPlaylist();
  const fixed = combat ? `playlist:${combat.id}` : "";
  const track = (t: LibTrack, showWhere: boolean) => {
    const cues = getSheet(t.path)?.cues ?? [];
    const open = !!cues.length && state.openCues === t.path;
    const sound = t.id && t.playlist ? { soundId: t.id, playlistId: t.playlist, renaming: state.renaming === `track:${t.playlist}:${t.id}` } : {};
    const where = showWhere ? t.where : "";
    const about = infoRow(t.path);
    return {
      ...sound, ...about,
      // Something comes before the length on the row's second line.
      lead: !!(cues.length || about.info.length || where),
      path: t.path, name: t.name, where, ambTo,
      duration: formatTime(cachedDuration(t.path)), previewing: t.path === previewing,
      cueCount: cues.length, open,
      cueRows: open ? cues.map((c, i) => ({ id: c.id, n: c.pad ?? i + 1, name: c.name, color: colorOf(c, i), once: c.mode === "once", ambTo })) : [],
    };
  };
  const filtering = isFiltering(state.filter);
  if (state.query || filtering) {
    const matches = searchUnder(node, state.query, t => searchText(infoFor(t.path))).filter(t => matchesFilter(infoFor(t.path), state.filter));
    return { folders: [], rows: matches.slice(0, LIBRARY_ROWS).map(t => track(t, true)), more: Math.max(0, matches.length - LIBRARY_ROWS), noMatch: !matches.length, filtering };
  }
  const folders = node.children.filter((c): c is LibFolder => c.kind !== "track").map(f => ({
    id: f.id, name: f.name, count: f.count, playlist: f.kind === "playlist", battle: f.id === battle, general: f.id === general,
    files, fixed: f.id === fixed, renaming: state.renaming === f.id,
  }));
  const tracks = node.children.filter((c): c is LibTrack => c.kind === "track");
  // Nothing at all to show: no files found, or no playlist and no folder of your own. A folder or playlist you've
  // opened that holds nothing says so itself, rather than "no playlists yet".
  const empty = files ? !root.count : !root.children.length;
  return {
    folders,
    rows: tracks.slice(0, LIBRARY_ROWS).map(t => track(t, false)),
    more: Math.max(0, tracks.length - LIBRARY_ROWS),
    empty,
    emptyFiles: files,
    emptyPlaylist: !empty && node !== root && !node.children.length && node.kind === "playlist",
    emptyFolder: !empty && node !== root && !node.children.length && node.kind === "folder",
    // The first scan of Data/music/ is still running: no "No music yet" until it has looked.
    scanning: files && libraryScanning(),
  };
}
