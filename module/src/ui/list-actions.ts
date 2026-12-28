/**
 * What the Builder and the Music Deck tab both do to the lists: add, move and copy (a drop, or a menu), remove, and
 * load a Score. builder-lists.ts and score-deck.ts write them; this records each in the shared history, in the same
 * words wherever it was done.
 */
import { PLAYING_REFUSAL, capital, dropPlan, dropVerb, isScoreList, payloadName, type DragPayload, type DropPlan, type ListId, type TrackIn } from "../builder-plan";
import { insertTracks, labelOf, listExists, listRows, removeRow, reorderRow, rowPlaying } from "../builder-lists";
import type { DeckId } from "../crossfader";
import type { Step, Undoable } from "../history";
import { loadScore, scoresOf } from "../score-deck";
import { MAX_SCORE_TRACKS } from "../scores";
import { activeGMOnly, history } from "./shared";
import { confirmDialog } from "./look";

/** Adding more tracks than this at once asks first. */
export const CONFIRM_OVER = 100;

/** A step's words for a notice: "Music Deck: added “Tavern” to Deck A, Calm queue." */
export const noticeOf = (done: string): string => `Music Deck: ${done[0].toLowerCase()}${done.slice(1)}.`;

/** The GM is told a move didn't happen, and why. */
export const MOVE_FAILED = (what: string, from: string): string => `Music Deck: couldn't move ${what}, so it stays on ${from}.`;
export const ROW_GONE = "Music Deck: that track has moved or gone since you picked it up, so nothing moved.";

/**
 * Carry out a drop (or a menu's move, copy, add or load): write it, and record it so Undo can take it back.
 * Returns the step, or null when nothing was written (refused, cancelled, not the active GM, or a reorder, which
 * isn't kept in the history).
 *
 * A move is an insert, then a remove. If the remove can't happen (the track started playing, or the write failed),
 * the insert is taken back and the GM is told: the track is never left on both lists.
 */
export async function applyPlan(plan: DropPlan, payload: DragPayload): Promise<Step | null> {
  if (plan.kind === "none") return null;
  if (plan.kind === "refuse") return void ui.notifications.warn(plan.reason), null;
  if (plan.kind === "load") return loadScoreOnto(plan.score, plan.deck);
  if (!activeGMOnly("change these lists")) return null;
  if (plan.kind === "reorder") {
    const row = payload.kind === "row" ? payload : undefined;
    if (!(await reorderRow(plan.list, plan.from, plan.to, row))) ui.notifications.warn(ROW_GONE);
    return null;
  }
  const target = labelOf(plan.list);
  const what = payloadName(payload);
  if (isScoreList(plan.list) && listRows(plan.list).length + plan.tracks.length > MAX_SCORE_TRACKS) {
    return void ui.notifications.warn(`Music Deck: a score's list holds at most ${MAX_SCORE_TRACKS} tracks.`), null;
  }
  if (plan.tracks.length > CONFIRM_OVER) {
    const ok = await confirmDialog({
      title: "Add tracks", yes: `Add ${plan.tracks.length} tracks`, no: "Cancel",
      content: `<p>Add all ${plan.tracks.length} tracks to ${foundry.utils.escapeHTML(target)}?</p>`,
    });
    if (!ok) return null;
  }
  // A move: check again that the track isn't playing now, before anything is written.
  if (plan.remove && rowPlaying(plan.remove.list, plan.remove.soundId)) return void ui.notifications.warn(PLAYING_REFUSAL), null;
  const added = await insertTracks(plan.list, plan.index, plan.tracks);
  if (!added) {
    const gone = isScoreList(plan.list) ? "Music Deck: that score has been deleted." : `Music Deck: ${target} is missing. Reload Foundry as the active GM to make it again.`;
    return void ui.notifications.warn(gone), null;
  }
  const path = payload.kind === "row" ? payload.track.path : undefined;
  const from = plan.remove ? labelOf(plan.remove.list) : "";
  let removed: Undoable | null = null;
  if (plan.remove) {
    const { list, soundId } = plan.remove;
    // The track may have started while the insert was written: then it stays where it is.
    const playing = rowPlaying(list, soundId);
    try {
      removed = playing ? null : await removeRow(list, soundId, path);
    } catch (err) {
      console.error("Music Deck | couldn't take the moved track off its list", err);
    }
    if (!removed) {
      try {
        await added.edit.undo();
      } catch (err) {
        console.error("Music Deck | couldn't take the moved track back off", target, err);
      }
      ui.notifications.warn(playing ? PLAYING_REFUSAL : MOVE_FAILED(what, from));
      return null;
    }
  }
  const verb = dropVerb(plan, payload);
  const [done, undone] = verb === "move" ? [`Moved ${what} to ${target}`, `Moved ${what} back to ${from}`]
    : verb === "copy" ? [`Copied ${what} to ${target}`, `Took the copy of ${what} off ${target}`]
    : [`Added ${what} to ${target}`, `Took ${what} off ${target}`];
  // Each way, what takes a track off goes first, and both halves are checked before either is written, so a
  // refusal (a track there is playing) leaves neither half done.
  const parts = [added.edit, ...(removed ? [removed] : [])];
  const step: Step = {
    label: what, done, undone,
    ready: async which => { for (const p of parts) await p.ready?.(which); },
    undo: async () => { await added.edit.undo(); if (removed) await removed.undo(); },
    redo: async () => { if (removed) await removed.redo(); await added.edit.redo(); },
  };
  history.push(step);
  return step;
}

/** Add tracks to the end of a list (the tab's ＋A and ＋B, and the Builder's Add menu). */
export function addToList(list: ListId, tracks: TrackIn[]): Promise<Step | null> {
  const payload: DragPayload = { kind: "tracks", tracks };
  const size = listRows(list).length;
  return applyPlan(dropPlan(payload, list, size, false, size), payload);
}

/** Take a row off a list, so Undo can put it back. A playing track can be removed: it stops. */
export async function removeFromList(list: ListId, rowId: string): Promise<Step | null> {
  if (!activeGMOnly("change these lists") || !listExists(list)) return null;
  const row = listRows(list).find(r => r.id === rowId);
  if (!row) return null;
  const edit = await removeRow(list, rowId, row.path);
  if (!edit) return null;
  const step: Step = { label: `“${row.name}” from ${labelOf(list)}`, ...edit };
  history.push(step);
  return step;
}

/** The words for a list in a menu item: "Deck A, Calm queue", "The Combat playlist". */
export const menuLabel = (id: ListId): string => capital(labelOf(id));

/** Load a Score onto A or B, so Undo can put the deck's queues back (score-deck.ts loadScore). */
export async function loadScoreOnto(id: string, deck: DeckId): Promise<Step | null> {
  if (!activeGMOnly("load scores")) return null;
  const name = scoresOf().find(s => s.id === id)?.name ?? "Score";
  const edit = await loadScore(id, deck);
  if (!edit) return null;
  const step: Step = { label: `“${name}” on Deck ${deck}`, done: `Loaded “${name}” onto Deck ${deck}`, undone: `Put Deck ${deck}'s queues back`, ...edit };
  history.push(step);
  return step;
}

/** The list a deck queue's row is on, in the tab: a deck and one of its queues, or the Battle deck. */
export function deckList(deck: "A" | "B" | "battle", queue: "calm" | "tense" = "calm"): ListId {
  return deck === "battle" ? "battle" : (`${deck}:${queue}` as ListId);
}
