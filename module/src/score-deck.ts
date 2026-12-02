/**
 * Scores in Foundry (scores.ts): the hidden world setting that holds them, saving a deck's two queues as one,
 * loading one back onto A or B (undoably), and the Builder's edits to a Score's own lists. The deck a Score was last
 * loaded on (or saved from) remembers it, so a Score key can light; editing that deck's queues by hand forgets it
 * (decks.forgetScore). Editing a Score never touches a deck.
 *
 * Writing is for the active GM. Every write goes through one queue, so each reads what the one before it wrote.
 */
import { deckPlaylists, playlistFor, queueOf, queuePlaylist } from "./channels";
import { heldOn, reholdDeck, setHeldOn, type HeldEntry } from "./combat";
import type { DeckId } from "./crossfader";
import { QUEUES, type QueueId } from "./deck-queues";
import { SCORE_FLAG, replaceQueues } from "./decks";
import { StepRefused, type Undoable } from "./history";
import { MODULE_ID, getMix } from "./live-gain";
import { oneAtATime } from "./set-track";
import {
  createScore, deleteScore, duplicateScore, freeName, normalizeScores, renameScore, serialWriter, setScoreList, targetDeck, updateScore,
  withoutMissing, type Score, type ScoreLists, type ScoreTarget, type ScoreTrack,
} from "./scores";

const SETTING = "scores";
/** Called on every client when the Scores change. */
export const SCORES_HOOK = "musicDeck.scores";

const isActiveGM = () => !!game.users.activeGM?.isSelf;

export function registerScoreSettings(): void {
  game.settings.register(MODULE_ID, SETTING, {
    scope: "world", config: false, type: Array, default: [],
    onChange: () => Hooks.callAll(SCORES_HOOK),
  });
}

export function scoresOf(): Score[] {
  return normalizeScores(game.settings.get(MODULE_ID, SETTING));
}

/** Change the Scores, in turn with every other write: `change` gets them as they are and returns the new ones and a result, or null for no write. */
const writeScores = serialWriter<Score[]>(scoresOf, scores => game.settings.set(MODULE_ID, SETTING, scores));
const save = (change: (scores: Score[]) => Score[] | null): Promise<boolean> =>
  writeScores(scores => { const value = change(scores); return value ? { value, result: true } : null; }).then(ok => !!ok);

/** The Score loaded on a deck, by id (it may since have been deleted), else null. */
export function loadedScore(deck: DeckId): string | null {
  return playlistFor(deck)?.getFlag(MODULE_ID, SCORE_FLAG) ?? null;
}

async function markLoaded(deck: DeckId, id: string): Promise<void> {
  const p = playlistFor(deck);
  if (p && p.getFlag(MODULE_ID, SCORE_FLAG) !== id) await p.setFlag(MODULE_ID, SCORE_FLAG, id);
}

/** A deck's Calm and Tense queues as Score lists, in queue order. */
export function deckLists(deck: DeckId): ScoreLists {
  const list = (q: QueueId): ScoreTrack[] => queueOf(queuePlaylist(deck, q)).map((s: any) => {
    const cue = s.getFlag(MODULE_ID, "cue");
    return cue ? { path: s.path, name: s.name, cue } : { path: s.path, name: s.name };
  });
  return { calm: list("calm"), tense: list("tense") };
}

/** Save a deck's two queues as a new Score. Returns its id, or nothing when it wasn't saved (not the active GM). */
export async function saveDeckAsScore(deck: DeckId, name: string): Promise<string | undefined> {
  if (!isActiveGM()) return undefined;
  const id = foundry.utils.randomID();
  const lists = deckLists(deck);
  await save(scores => createScore(scores, id, name, lists));
  await markLoaded(deck, id);
  return id;
}

/** A new, empty Score named "New score" (or "New score 2"…). Its id, or nothing when not the active GM. */
export async function createEmptyScore(): Promise<string | undefined> {
  if (!isActiveGM()) return undefined;
  const id = foundry.utils.randomID();
  await save(scores => createScore(scores, id, freeName(scores, "New score"), { calm: [], tense: [] }));
  return id;
}

/** A copy of a Score, right after it. The copy's id, or nothing when it wasn't made. */
export async function duplicateScoreOf(id: string): Promise<string | undefined> {
  if (!isActiveGM()) return undefined;
  const copy = foundry.utils.randomID();
  const ok = await save(scores => (scores.some(s => s.id === id) ? duplicateScore(scores, id, copy) : null));
  return ok ? copy : undefined;
}

/** Update from deck: overwrite a Score's lists with the deck's two queues. False when nothing was written. */
export async function updateScoreFromDeck(id: string, deck: DeckId): Promise<boolean> {
  if (!isActiveGM()) return false;
  const lists = deckLists(deck);
  if (!(await save(scores => (scores.some(s => s.id === id) ? updateScore(scores, id, lists) : null)))) return false;
  await markLoaded(deck, id);
  return true;
}

/** False when nothing was written (not the active GM). */
export async function renameScoreTo(id: string, name: string): Promise<boolean> {
  if (!isActiveGM()) return false;
  await save(scores => renameScore(scores, id, name));
  return true;
}

/** False when nothing was written (not the active GM). */
export async function removeScore(id: string): Promise<boolean> {
  if (!isActiveGM()) return false;
  await save(scores => deleteScore(scores, id));
  return true;
}

/** The files of these that the server says aren't there. Anything it can't answer for counts as there. */
async function missingFiles(paths: readonly string[]): Promise<Set<string>> {
  const unique = [...new Set(paths)];
  const gone = await Promise.all(unique.map(async path => {
    try {
      const res = await fetch(path, { method: "HEAD" });
      return res.status === 404 ? path : null;
    } catch {
      return null;
    }
  }));
  return new Set(gone.filter((p): p is string => !!p));
}

/** A deck's two queues as they are, to put back when a load is undone. */
interface DeckSnapshot {
  deck: DeckId;
  /** Each queue: its playlist, its sounds (silent, a paused one keeps its place) and its current track. */
  queues: { playlist: string; sounds: any[]; current: string | null }[];
  /** The Score the deck had loaded, and what a battle on held on it. */
  score: string | null;
  held?: HeldEntry;
}

function deckSnapshot(deck: DeckId): DeckSnapshot {
  const queues = QUEUES.map(q => queuePlaylist(deck, q)).filter(Boolean).map((p: any) => ({
    playlist: p.id,
    sounds: queueOf(p).map((s: any) => ({ ...s.toObject(), playing: false, pausedTime: s.playing ? null : s.pausedTime ?? null })),
    current: p.getFlag(MODULE_ID, "current") ?? null,
  }));
  return { deck, queues, score: loadedScore(deck), held: heldOn(deck) };
}

/** The refusal when a deck's queues can't be put back: a track on it plays. The Builder's Clear has the same rule. */
export const playingOnDeck = (deck: DeckId): string => `Music Deck: a track on Deck ${deck} is playing. Stop it first.`;

/**
 * Put a deck's two queues back as the snapshot has them: the same tracks with the same ids, in order, each queue on
 * its current track, the deck's loaded Score, and what a battle holds on it. Refused while a track on the deck plays,
 * as taking it off would stop it for the table.
 */
async function restoreDeck(snap: DeckSnapshot): Promise<void> {
  const { deck } = snap;
  if (deckPlaylists(deck).some((p: any) => p.sounds.some((s: any) => s.playing))) throw new StepRefused(playingOnDeck(deck));
  for (const q of snap.queues) {
    const p = game.playlists.get(q.playlist);
    if (!p) throw new Error("its playlist is gone");
    const ids = p.sounds.map((s: any) => s.id);
    if (ids.length) await p.deleteEmbeddedDocuments("PlaylistSound", ids);
    if (q.sounds.length) await p.createEmbeddedDocuments("PlaylistSound", q.sounds, { keepId: true });
    if (q.current) await p.setFlag(MODULE_ID, "current", q.current);
    else if (p.getFlag(MODULE_ID, "current")) await p.unsetFlag(MODULE_ID, "current");
  }
  const p = playlistFor(deck);
  if (snap.score) await p?.setFlag(MODULE_ID, SCORE_FLAG, snap.score);
  else if (p?.getFlag(MODULE_ID, SCORE_FLAG)) await p.unsetFlag(MODULE_ID, SCORE_FLAG);
  await setHeldOn(deck, snap.held);
}

/** Put a Score's lists on a deck. A battle holding the deck resumes it on the Score, not on the track it took off. */
async function putOn(deck: DeckId, lists: ScoreLists, id: string): Promise<void> {
  await reholdDeck(deck, await replaceQueues(deck, lists));
  await markLoaded(deck, id);
}

/** Loads, and their undo and redo, run one at a time. */
const inTurn = oneAtATime(<R>(fn: () => Promise<R>) => fn());

/**
 * Load a Score onto A, B or the deck you're not hearing: its lists replace that deck's two queues. A silent deck is
 * cued on the first track of the queue the level asks for; a playing one fades to it with its own track fade.
 * During a battle that holds the deck, it comes back on the Score once the battle is over. Nothing else on the
 * table changes. Files that are missing are skipped, with one warning. Loads run one at a time.
 *
 * Returns how to undo it: undo puts the deck's queues back as they were (refused while a track on the deck plays,
 * like the Builder's Clear), and redo loads the same lists again. Null when nothing was loaded.
 */
export const loadScore = (id: string, target: ScoreTarget): Promise<Undoable | null> => inTurn(async (): Promise<Undoable | null> => {
  if (!isActiveGM()) return null;
  const score = scoresOf().find(s => s.id === id);
  if (!score) return void ui.notifications.warn("Music Deck: that score has been deleted."), null;
  const deck = targetDeck(target, getMix().fader);
  const missing = await missingFiles([...score.calm, ...score.tense].map(t => t.path));
  const { lists, skipped } = withoutMissing(score, missing);
  if (skipped) {
    ui.notifications.warn(`Music Deck: ${skipped} track${skipped === 1 ? " is" : "s are"} missing from ${score.name}, so ${skipped === 1 ? "it was" : "they were"} skipped.`);
  }
  let before = deckSnapshot(deck);
  await putOn(deck, lists, id);
  ui.notifications.info(`Music Deck: ${score.name} is on Deck ${deck}.`);
  return {
    undo: () => inTurn(() => restoreDeck(before)),
    redo: () => inTurn(async () => {
      before = deckSnapshot(deck);
      await putOn(deck, lists, id);
    }),
  };
});

/** Which deck a load onto `target` goes to now. */
export const loadTarget = (target: ScoreTarget): DeckId => targetDeck(target, getMix().fader);

/* -------------------------------------------- */
/*  Editing a Score's lists                     */
/* -------------------------------------------- */

/**
 * Change one of a Score's lists (the Builder). Undo puts the list back as it was, redo as the change left it.
 * Null when nothing was written: not the active GM, no such Score, or `change` returned null. Never touches a deck.
 */
export async function editScoreList(
  id: string, queue: QueueId, change: (list: readonly ScoreTrack[]) => ScoreTrack[] | null,
): Promise<Undoable | null> {
  if (!isActiveGM()) return null;
  const done = await writeScores(scores => {
    const score = scores.find(s => s.id === id);
    const after = score && change(score[queue]);
    if (!score || !after) return null;
    const value = setScoreList(scores, id, queue, after);
    return { value, result: { before: score[queue], after: value.find(s => s.id === id)![queue] } };
  });
  if (!done) return null;
  const put = (list: ScoreTrack[]) => async () => {
    if (!isActiveGM()) throw new StepRefused("Music Deck: only the active GM can change scores.");
    if (!(await save(scores => (scores.some(s => s.id === id) ? setScoreList(scores, id, queue, list) : null)))) throw new Error("that score has been deleted");
  };
  return { undo: put(done.before), redo: put(done.after) };
}

/** For the deck state: every Score's id and name. */
export const scoreList = (): { id: string; name: string }[] => scoresOf().map(({ id, name }) => ({ id, name }));
