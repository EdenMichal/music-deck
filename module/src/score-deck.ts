/**
 * Scores in Foundry (scores.ts): the hidden world setting that holds them, saving a deck's two queues as one,
 * and loading one back onto A or B. The deck a Score was last loaded on (or saved from) remembers it, so a Score key
 * can light; editing that deck's queues by hand forgets it (decks.forgetScore). Writing is for the active GM.
 */
import { playlistFor, queueOf, queuePlaylist } from "./channels";
import { reholdDeck } from "./combat";
import type { DeckId } from "./crossfader";
import type { QueueId } from "./deck-queues";
import { SCORE_FLAG, replaceQueues } from "./decks";
import { MODULE_ID, getMix } from "./live-gain";
import { oneAtATime } from "./set-track";
import {
  createScore, deleteScore, normalizeScores, renameScore, targetDeck, updateScore, withoutMissing,
  type Score, type ScoreLists, type ScoreTarget, type ScoreTrack,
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

const save = (scores: Score[]) => game.settings.set(MODULE_ID, SETTING, scores);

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
  await save(createScore(scoresOf(), id, name, deckLists(deck)));
  await markLoaded(deck, id);
  return id;
}

/** Update from deck: overwrite a Score's lists with the deck's two queues. False when nothing was written. */
export async function updateScoreFromDeck(id: string, deck: DeckId): Promise<boolean> {
  if (!isActiveGM() || !scoresOf().some(s => s.id === id)) return false;
  await save(updateScore(scoresOf(), id, deckLists(deck)));
  await markLoaded(deck, id);
  return true;
}

/** False when nothing was written (not the active GM). */
export async function renameScoreTo(id: string, name: string): Promise<boolean> {
  if (!isActiveGM()) return false;
  await save(renameScore(scoresOf(), id, name));
  return true;
}

/** False when nothing was written (not the active GM). */
export async function removeScore(id: string): Promise<boolean> {
  if (!isActiveGM()) return false;
  await save(deleteScore(scoresOf(), id));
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

/**
 * Load a Score onto A, B or the deck you're not hearing: its lists replace that deck's two queues. A silent deck is
 * cued on the first track of the queue the level asks for; a playing one fades to it with its own track fade.
 * During a battle that holds the deck, it comes back on the Score once the battle is over. Nothing else on the
 * table changes. Files that are missing are skipped, with one warning. Loads run one at a time.
 */
export const loadScore = oneAtATime(async (id: string, target: ScoreTarget): Promise<void> => {
  if (!isActiveGM()) return;
  const score = scoresOf().find(s => s.id === id);
  if (!score) return void ui.notifications.warn("Music Deck: that score has been deleted.");
  const deck = targetDeck(target, getMix().fader);
  const missing = await missingFiles([...score.calm, ...score.tense].map(t => t.path));
  const { lists, skipped } = withoutMissing(score, missing);
  if (skipped) {
    ui.notifications.warn(`Music Deck: ${skipped} track${skipped === 1 ? " is" : "s are"} missing from ${score.name}, so ${skipped === 1 ? "it was" : "they were"} skipped.`);
  }
  // A battle holding this deck resumes it on the Score afterwards, not on the track the Score took off.
  await reholdDeck(deck, await replaceQueues(deck, lists));
  await markLoaded(deck, id);
  ui.notifications.info(`Music Deck: ${score.name} is on deck ${deck}.`);
});

/** For the deck state: every Score's id and name. */
export const scoreList = (): { id: string; name: string }[] => scoresOf().map(({ id, name }) => ({ id, name }));
