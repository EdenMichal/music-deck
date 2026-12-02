/**
 * What the Builder and the Music Deck tab both do to the lists: add, move and copy (a drop, or a menu), remove, and
 * load a Score. builder-lists.ts and score-deck.ts write them; this records each in the shared history, in the same
 * words wherever it was done.
 */
import { PLAYING_REFUSAL, capital, dropPlan, dropVerb, isScoreList, payloadName, type DragPayload, type DropPlan, type ListId, type TrackIn } from "../builder-plan";
import { insertTracks, labelOf, listExists, listRows, removeRow, reorderRow, rowPlaying } from "../builder-lists";
import type { DeckId } from "../crossfader";
import type { Step } from "../history";
import { loadScore, scoresOf } from "../score-deck";
import { MAX_SCORE_TRACKS } from "../scores";
import { activeGMOnly, history } from "./shared";

/** Adding more tracks than this at once asks first. */
export const CONFIRM_OVER = 100;

/** A step's words for a notice: "Music Deck: added “Tavern” to Deck A, Calm queue." */
export const noticeOf = (done: string): string => `Music Deck: ${done[0].toLowerCase()}${done.slice(1)}.`;

/**
 * Carry out a drop (or a menu's move, copy, add or load): write it, and record it so Undo can take it back.
 * Returns the step, or null when nothing was written (refused, cancelled, not the active GM, or a reorder, which
 * isn't kept in the history).
 */
export async function applyPlan(plan: DropPlan, payload: DragPayload): Promise<Step | null> {
  if (plan.kind === "none") return null;
  if (plan.kind === "refuse") return void ui.notifications.warn(plan.reason), null;
  if (plan.kind === "load") return loadScoreOnto(plan.score, plan.deck);
  if (!activeGMOnly("change these lists")) return null;
  if (plan.kind === "reorder") return void (await reorderRow(plan.list, plan.from, plan.to)), null;
  const target = labelOf(plan.list);
  const what = payloadName(payload);
  if (isScoreList(plan.list) && listRows(plan.list).length + plan.tracks.length > MAX_SCORE_TRACKS) {
    return void ui.notifications.warn(`Music Deck: a score's list holds at most ${MAX_SCORE_TRACKS} tracks.`), null;
  }
  if (plan.tracks.length > CONFIRM_OVER) {
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Add tracks" },
      content: `<p>Add all ${plan.tracks.length} tracks to ${foundry.utils.escapeHTML(target)}?</p>`,
      rejectClose: false,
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
  const removed = plan.remove ? await removeRow(plan.remove.list, plan.remove.soundId, path) : null;
  const verb = dropVerb(plan, payload);
  const [done, undone] = verb === "move" ? [`Moved ${what} to ${target}`, `Moved ${what} back to ${from}`]
    : verb === "copy" ? [`Copied ${what} to ${target}`, `Took the copy of ${what} off ${target}`]
    : [`Added ${what} to ${target}`, `Took ${what} off ${target}`];
  const step: Step = {
    label: what, done, undone,
    undo: async () => { if (removed) await removed.undo(); await added.edit.undo(); },
    redo: async () => { await added.edit.redo(); if (removed) await removed.redo(); },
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
