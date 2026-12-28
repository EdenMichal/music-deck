/**
 * The Builder's lists and what a drop on one of them does. Pure, so it can be unit-tested; ui/builder.ts reads the
 * page and builder-lists.ts writes the playlists.
 *
 * A list is anything the GM fills with tracks from the Library: each deck queue, the Battle deck, the Combat
 * playlist, and the Calm and Tense lists of the Score open in the Builder. Each has an id, a group it is shown under,
 * and a line that says what it is for. A new kind of list adds its ids here and a backend in builder-lists.ts.
 *
 * A Score itself can be dragged too: onto Deck A or B, where it loads.
 */
import type { CueChain } from "./cues";
import type { QueueId } from "./deck-queues";

/** The lists the Builder shows, in order. */
export const LIST_IDS = ["A:calm", "A:tense", "B:calm", "B:tense", "score:calm", "score:tense", "battle", "combat"] as const;
export type ListId = (typeof LIST_IDS)[number];
export const isListId = (x: unknown): x is ListId => (LIST_IDS as readonly unknown[]).includes(x);

export interface ListMeta {
  id: ListId;
  /** The heading it sits under: "A", "B", "score" (the open Score) or "battle". */
  group: "A" | "B" | "score" | "battle";
  /** Its name under that heading ("Calm queue"). */
  name: string;
  /** Its full name, for menus, hints and screen readers ("Deck A, Calm queue"). */
  label: string;
  /** For a deck queue: the deck and which of its queues. */
  deck?: "A" | "B" | "battle";
  /** Which queue: of the deck, or of the open Score. */
  queue?: QueueId;
  /** One short line for the empty list: what it's for. */
  empty: string;
}

export const LIST_META: Record<ListId, ListMeta> = {
  "A:calm": { id: "A:calm", group: "A", name: "Calm queue", label: "Deck A, Calm queue", deck: "A", queue: "calm", empty: "Plays at Calm, and at Tense while the Tense queue is empty." },
  "A:tense": { id: "A:tense", group: "A", name: "Tense queue", label: "Deck A, Tense queue", deck: "A", queue: "tense", empty: "Plays when the tension is Tense." },
  "B:calm": { id: "B:calm", group: "B", name: "Calm queue", label: "Deck B, Calm queue", deck: "B", queue: "calm", empty: "Plays at Calm, and at Tense while the Tense queue is empty." },
  "B:tense": { id: "B:tense", group: "B", name: "Tense queue", label: "Deck B, Tense queue", deck: "B", queue: "tense", empty: "Plays when the tension is Tense." },
  "score:calm": { id: "score:calm", group: "score", name: "Calm list", label: "the score's Calm list", queue: "calm", empty: "Loaded on a deck, it becomes the Calm queue." },
  "score:tense": { id: "score:tense", group: "score", name: "Tense list", label: "the score's Tense list", queue: "tense", empty: "Loaded on a deck, it becomes the Tense queue." },
  battle: { id: "battle", group: "battle", name: "Battle deck", label: "the Battle deck", deck: "battle", queue: "calm", empty: "What the Battle deck plays in a battle." },
  combat: { id: "combat", group: "battle", name: "Combat playlist", label: "the Combat playlist", empty: "The default battle music. A battle shuffles it onto the Battle deck." },
};

/**
 * The level a list is tinted with: its queue's, for decks A and B and the open Score. The Battle deck's list is
 * stored with the Calm queue's id and isn't a Calm list, so it has none; nor has the Combat playlist.
 */
export const listLevel = (id: ListId): "calm" | "tense" | null => {
  const meta = LIST_META[id];
  return meta.queue && meta.deck !== "battle" ? meta.queue : null;
};

/** The open Score's lists. */
export const isScoreList = (id: ListId): id is "score:calm" | "score:tense" => LIST_META[id].group === "score";

/** A list's full name. The open Score's lists carry its name: "Score “Forest”, Calm list". */
export function listLabel(id: ListId, scoreName?: string): string {
  return isScoreList(id) && scoreName ? `Score “${scoreName}”, ${LIST_META[id].name}` : LIST_META[id].label;
}

/** A label to start a menu item or a sentence with. */
export const capital = (label: string): string => label.replace(/^the /, "The ");

/**
 * A track on its way into a list: its file and name, and the cue (and chain) it carries, if any. A row of a
 * playlist also carries its own volume, fade and repeat, which the Combat playlist keeps (builder-lists.ts).
 */
export interface TrackIn {
  path: string;
  name: string;
  cue?: string;
  chain?: CueChain;
  volume?: number;
  fade?: number;
  repeat?: boolean;
}

/** What is being dragged, or moved from the keyboard. */
export type DragPayload =
  /** From the Library: a track, a cue of a track, or every track of a folder or playlist, in order. */
  | { kind: "tracks"; tracks: TrackIn[] }
  /** A row of a list. `playing` while its track plays. */
  | { kind: "row"; list: ListId; soundId: string; index: number; playing: boolean; track: TrackIn }
  /** A Score, from the Builder's Scores: it loads onto Deck A or B. */
  | { kind: "score"; id: string; name: string };

/** What a deck is doing, for what loading a Score there does to it. */
export type DeckNow = "silent" | "playing" | "held";

export type DropPlan =
  | { kind: "none" }
  | { kind: "refuse"; reason: string }
  /** Within one list: move the row at `from` to `to` (queue.ts move). */
  | { kind: "reorder"; list: ListId; from: number; to: number }
  /** Put `tracks` into `list` before row `index`; for a move, then take the row off its own list. */
  | { kind: "insert"; list: ListId; index: number; tracks: TrackIn[]; remove?: { list: ListId; soundId: string } }
  /** Load a Score onto a deck: it replaces both of its queues. */
  | { kind: "load"; deck: "A" | "B"; score: string; now: DeckNow };

/** Why a list (or a deck) can't be cleared, or an undo or redo can't take tracks off it: "a track on Deck A is playing. Stop it first." */
export const playingOn = (where: string): string => `a track on ${where} is playing. Stop it first.`;

/** Where a list's tracks play, for playingOn: "Deck A", "the Battle deck", "the Combat playlist", or the list's label. */
export function whereOf(id: ListId, label = LIST_META[id].label): string {
  const deck = LIST_META[id].deck;
  return deck === "A" || deck === "B" ? `Deck ${deck}` : deck === "battle" || id === "combat" ? LIST_META[id].label : label;
}

export const PLAYING_REFUSAL = "Music Deck: that track is playing, so it stays on its list. Stop it first, or copy it instead.";
export const EMPTY_REFUSAL = "Music Deck: there are no tracks there to add.";
export const SCORE_REFUSAL = "Music Deck: a score loads onto Deck A or Deck B. Drop it on one of them.";

/** What dropping on a deck's heading does: a Score loads there. Anything else isn't taken. */
export function deckDropPlan(payload: DragPayload, deck: "A" | "B", now: DeckNow = "silent"): DropPlan {
  return payload.kind === "score" ? { kind: "load", deck, score: payload.id, now } : { kind: "none" };
}

/** Where `move` puts a row that is dropped before row `index` of its own list. */
export function reorderTo(from: number, index: number): number {
  return index > from ? index - 1 : index;
}

/**
 * What a drop does. `index` is where it lands in the target list (0 = the top, `size` = the end), `copy` whether
 * Alt (Option) is held. From the Library it always adds. A row moves within its list, or to another list; Alt
 * copies it instead. A playing track can be copied but never leaves its list: taking it off would stop it for the
 * table, which a drag shouldn't do by accident. A Score loads onto either queue of Deck A or B (`now`: what that deck
 * is doing), and goes nowhere else.
 */
export function dropPlan(payload: DragPayload, target: ListId, index: number, copy: boolean, size: number, now: DeckNow = "silent"): DropPlan {
  if (payload.kind === "score") {
    const deck = LIST_META[target].deck;
    return deck === "A" || deck === "B" ? deckDropPlan(payload, deck, now) : { kind: "refuse", reason: SCORE_REFUSAL };
  }
  const at = Math.max(0, Math.min(Number.isFinite(index) ? Math.trunc(index) : size, size));
  if (payload.kind === "tracks") {
    if (!payload.tracks.length) return { kind: "refuse", reason: EMPTY_REFUSAL };
    return { kind: "insert", list: target, index: at, tracks: payload.tracks };
  }
  const track = [payload.track];
  if (copy) return { kind: "insert", list: target, index: at, tracks: track };
  if (payload.list === target) {
    const to = reorderTo(payload.index, at);
    return to === payload.index ? { kind: "none" } : { kind: "reorder", list: target, from: payload.index, to };
  }
  if (payload.playing) return { kind: "refuse", reason: PLAYING_REFUSAL };
  return { kind: "insert", list: target, index: at, tracks: track, remove: { list: payload.list, soundId: payload.soundId } };
}

export type DropVerb = "add" | "move" | "copy" | "reorder" | "load" | "refuse" | "none";

/** The word for what a drop would do, for the drawer's hint and the cursor. */
export function dropVerb(plan: DropPlan, payload: DragPayload): DropVerb {
  switch (plan.kind) {
    case "none": return "none";
    case "refuse": return "refuse";
    case "reorder": return "reorder";
    case "load": return "load";
    case "insert": return payload.kind === "tracks" ? "add" : plan.remove ? "move" : "copy";
  }
}

/** The browser's drop effect (the cursor) for a verb. */
export const dropEffectOf = (verb: DropVerb): "copy" | "move" | "none" =>
  verb === "add" || verb === "copy" || verb === "load" ? "copy" : verb === "move" || verb === "reorder" ? "move" : "none";

/** What is being dragged, in words: "“Tavern”" or "12 tracks". */
export function payloadName(payload: DragPayload): string {
  if (payload.kind === "score") return `“${payload.name}”`;
  if (payload.kind === "row") return `“${payload.track.name}”`;
  return payload.tracks.length === 1 ? `“${payload.tracks[0].name}”` : `${payload.tracks.length} tracks`;
}

/** What loading a Score does to a deck, in words. */
export function loadHint(name: string, deck: "A" | "B", now: DeckNow): string {
  const then = now === "playing" ? " Deck " + deck + " fades to it." : now === "held" ? " The deck comes back on it after the battle." : "";
  return `Load ${name} onto Deck ${deck}. It replaces both queues.${then}`;
}

/**
 * The drawer's line while something is dragged. Over a list it says what the drop would do there; elsewhere what a
 * drop does at all. Both say how to copy, for a row. `where` is the target's label, when it isn't LIST_META's.
 */
export function dragHint(payload: DragPayload, plan: DropPlan | null, target?: ListId, where = target ? LIST_META[target].label : ""): string {
  const what = payloadName(payload);
  const alt = "Hold Alt (Option) to copy.";
  if (plan?.kind === "load") return loadHint(what, plan.deck, plan.now);
  if (payload.kind === "score") return `Drop ${what} on Deck A or Deck B to load it.`;
  if (!plan || !target) return payload.kind === "row" ? `Drop on a list to move ${what}. ${alt}` : `Drop on a list to add ${what}.`;
  switch (dropVerb(plan, payload)) {
    case "add": return `Add ${what} to ${where}.`;
    case "move": return `Move ${what} to ${where}. ${alt}`;
    case "copy": return `Copy ${what} to ${where}.`;
    case "reorder": return `Move ${what} within ${where}. ${alt}`;
    case "none":
    case "load": return `${what} stays where it is. ${alt}`;
    case "refuse": return payload.kind === "tracks" ? "There are no tracks there to add." : `${what} is playing, so it stays on its list. ${alt}`;
  }
}

/** Where a row moves for Move up (-1) or Move down (1). Null at either end. */
export function stepIndex(index: number, dir: -1 | 1, size: number): number | null {
  const to = index + dir;
  return to < 0 || to >= size ? null : to;
}

/** Which gap a pointer at height `y` is over, given the middle of each row from the top: 0 is above the first row. */
export function insertionIndex(y: number, middles: readonly number[]): number {
  let i = 0;
  while (i < middles.length && y > middles[i]) i++;
  return i;
}

/** A playlist's sounds in the order Foundry shows them: by name when it sorts alphabetically, else by `sort`. */
export function soundOrder<T extends { name: string; sort: number }>(sounds: readonly T[], alphabetical: boolean): T[] {
  return [...sounds].sort(alphabetical ? (a, b) => a.name.localeCompare(b.name) || a.sort - b.sort : (a, b) => a.sort - b.sort);
}

/* -------------------------------------------- */
/*  The drawer's size and state                 */
/* -------------------------------------------- */

/** The drawer's width limits, in pixels. */
export const BUILDER_MIN_WIDTH = 520;
export const BUILDER_DEFAULT_WIDTH = 860;
/** Arrow keys on the resize grip move it this far. */
export const BUILDER_WIDTH_STEP = 40;

/** A width that fits: at least the minimum (unless there isn't that much room), at most `room`. */
export function clampWidth(want: number, room: number): number {
  const max = Math.max(0, Math.floor(room));
  const w = Number.isFinite(want) ? Math.round(want) : BUILDER_DEFAULT_WIDTH;
  return Math.max(Math.min(BUILDER_MIN_WIDTH, max), Math.min(w, max));
}

export interface BuilderState {
  open: boolean;
  width: number;
  /** The Score open for editing, by id. */
  score?: string;
}

/** The drawer's state as this browser remembered it, or the defaults (closed, default width, no Score open). */
export function readBuilderState(raw: unknown): BuilderState {
  const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const width = typeof v.width === "number" && Number.isFinite(v.width) && v.width > 0 ? Math.round(v.width) : BUILDER_DEFAULT_WIDTH;
  return { open: v.open === true, width, ...(typeof v.score === "string" && v.score ? { score: v.score } : {}) };
}

/** What the sidebar shows, for where the drawer docks: open or collapsed, its tab, and the Music Deck tab's view. */
export interface SidebarNow {
  expanded: boolean;
  tab: string | undefined;
  /** The Music Deck view, not the classic playlists view. */
  deckView: boolean;
}

/** The drawer can show: the sidebar is open on the Playlists tab, in the Music Deck view. */
export const dockShows = (s: SidebarNow): boolean => s.expanded && s.tab === "playlists" && s.deckView;

/**
 * The Builder button shows with the Playlists tab only, in either view and with the sidebar open or collapsed. Other
 * modules put their own Builder in the same strip (Encounter Deck's comes with the Combat tab), so two never show at once.
 */
export const buttonShows = (s: SidebarNow): boolean => s.tab === "playlists";

/** What pressing the sidebar's Builder button does: close the drawer that shows, or bring the dock up and open it. */
export interface ButtonPlan {
  close: boolean;
  expand: boolean;
  tab: boolean;
  deckView: boolean;
}

export function builderButtonPlan(s: SidebarNow, open: boolean): ButtonPlan {
  if (open && dockShows(s)) return { close: true, expand: false, tab: false, deckView: false };
  return { close: false, expand: !s.expanded, tab: s.tab !== "playlists", deckView: !s.deckView };
}

/** The Score to keep open: the remembered one while it still exists, else none. */
export function openScoreOf(state: BuilderState, scoreIds: readonly string[]): string | undefined {
  return state.score && scoreIds.includes(state.score) ? state.score : undefined;
}
