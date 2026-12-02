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
import { playingOn } from "./builder-plan";
import { StepDropped, StepRefused, type Undoable } from "./history";
import { MODULE_ID, getMix } from "./live-gain";
import { oneAtATime } from "./set-track";
import {
  createScore, deleteScore, duplicateScore, freeName, normalizeScores, renameScore, sameTracks, serialWriter, setScoreList, targetDeck, updateScore,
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

/** Mark a deck as having a Score loaded, or (null) none. */
async function markLoaded(deck: DeckId, id: string | null): Promise<void> {
  const p = playlistFor(deck);
  if (!p || (p.getFlag(MODULE_ID, SCORE_FLAG) ?? null) === id) return;
  await (id ? p.setFlag(MODULE_ID, SCORE_FLAG, id) : p.unsetFlag(MODULE_ID, SCORE_FLAG));
}

/** A deck's Calm and Tense queues as Score lists, in queue order, each track with its cue and chain. */
export function deckLists(deck: DeckId): ScoreLists {
  const list = (q: QueueId): ScoreTrack[] => queueOf(queuePlaylist(deck, q)).map((s: any) => {
    const cue = s.getFlag(MODULE_ID, "cue");
    const chain = s.getFlag(MODULE_ID, "chain");
    return { path: s.path, name: s.name, ...(cue ? { cue } : {}), ...(chain ? { chain } : {}) };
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

/**
 * Update from deck: overwrite a Score's lists with the deck's two queues, and mark the deck as having it loaded.
 * Returns how to undo it (the lists as they were, and the deck's mark), or null when nothing was written.
 */
export async function updateScoreFromDeck(id: string, deck: DeckId): Promise<Undoable | null> {
  if (!isActiveGM()) return null;
  const lists = deckLists(deck);
  const was = loadedScore(deck);
  const done = await writeScores(scores => {
    const score = scores.find(s => s.id === id);
    if (!score) return null;
    const value = updateScore(scores, id, lists);
    const now = value.find(s => s.id === id)!;
    return { value, result: { before: { calm: score.calm, tense: score.tense }, after: { calm: now.calm, tense: now.tense } } };
  });
  if (!done) return null;
  await markLoaded(deck, id);
  const edit = listsEdit(id, done.before, done.after);
  return {
    ready: edit.ready,
    undo: async () => {
      await edit.undo();
      // Unless another Score has been loaded there since.
      if (loadedScore(deck) === id) await markLoaded(deck, was);
    },
    redo: async () => {
      await edit.redo();
      await markLoaded(deck, id);
    },
  };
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
export interface DeckSnapshot {
  deck: DeckId;
  /** Each queue: its playlist, its sounds (silent, a paused one keeps its place) and its current track. */
  queues: { playlist: string; sounds: any[]; current: string | null }[];
  /** The Score the deck had loaded, and what a battle on held on it. */
  score: string | null;
  held?: HeldEntry;
}

export function deckSnapshot(deck: DeckId): DeckSnapshot {
  const queues = QUEUES.map(q => queuePlaylist(deck, q)).filter(Boolean).map((p: any) => ({
    playlist: p.id,
    sounds: queueOf(p).map((s: any) => ({ ...s.toObject(), playing: false, pausedTime: s.playing ? null : s.pausedTime ?? null })),
    current: p.getFlag(MODULE_ID, "current") ?? null,
  }));
  return { deck, queues, score: loadedScore(deck), held: heldOn(deck) };
}

/** Refuse (StepRefused) while a track on the deck plays: taking it off would stop it for the table. The Builder's Clear has the same rule. */
function assertSilent(deck: DeckId): void {
  if (deckPlaylists(deck).some((p: any) => p.sounds.some((s: any) => s.playing))) throw new StepRefused(playingOn(`Deck ${deck}`));
}

/**
 * Put a deck's two queues back as the snapshot has them: the same tracks with the same ids, in order, each queue on
 * its current track, the deck's loaded Score, and what a battle holds on it. Refused while a track on the deck plays.
 */
export async function restoreDeck(snap: DeckSnapshot): Promise<void> {
  const { deck } = snap;
  assertSilent(deck);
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
    ready: which => which === "undo" && assertSilent(deck),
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
 * Change one of a Score's lists (the Builder). Undo puts the list back as it was, redo as the change left it, each
 * only while the list is still as the other left it (listsEdit).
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
  return listsEdit(id, { [queue]: done.before }, { [queue]: done.after });
}

/**
 * Undo and redo for a change to a Score's lists, from `before` to `after` (one list, or both). Each applies only
 * while the lists are as the other left them: if they were changed since outside the history (Update from deck on
 * another GM's screen, a Stream Deck save), the step is dropped (StepDropped) rather than overwrite that change.
 */
function listsEdit(id: string, before: Partial<ScoreLists>, after: Partial<ScoreLists>): Undoable {
  const queues = QUEUES.filter(q => after[q]);
  /** Why the lists can't go from `from`, or null when they can. Refused for another GM, dropped for a change. */
  const problem = (scores: readonly Score[], from: Partial<ScoreLists>): Error | null => {
    if (!isActiveGM()) return new StepRefused("only the active GM can change scores.");
    const score = scores.find(s => s.id === id);
    if (!score) return new StepDropped("that score has been deleted.");
    if (queues.some(q => !sameTracks(score[q], from[q]!))) {
      return new StepDropped(`“${score.name}” has been changed since, so that step is gone from the history.`);
    }
    return null;
  };
  const put = (from: Partial<ScoreLists>, to: Partial<ScoreLists>) => async () => {
    let error: Error | null = null;
    await writeScores(scores => {
      error = problem(scores, from);
      return error ? null : { value: queues.reduce((v, q) => setScoreList(v, id, q, to[q]!), scores as Score[]), result: true };
    });
    if (error) throw error;
  };
  return {
    ready: which => { const error = problem(scoresOf(), which === "undo" ? after : before); if (error) throw error; },
    undo: put(after, before),
    redo: put(before, after),
  };
}

/** For the deck state: every Score's id and name. */
export const scoreList = (): { id: string; name: string }[] => scoresOf().map(({ id, name }) => ({ id, name }));
