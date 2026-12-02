/**
 * The Score actions the Music Deck tab and the Builder share: save a deck as a Score, make, rename, duplicate,
 * update and delete one, and the menu that lists them. score-deck.ts writes; this asks, confirms and tells.
 */
import type { DeckId } from "../crossfader";
import {
  createEmptyScore, duplicateScoreOf, removeScore, renameScoreTo, saveDeckAsScore, scoresOf, updateScoreFromDeck,
} from "../score-deck";
import { scoreName } from "../scores";
import { activeGMOnly, history } from "./shared";

const escape = (s: string) => foundry.utils.escapeHTML(s);
const scoreBy = (id: string) => scoresOf().find(s => s.id === id);

/** A one-field dialog for a Score's name. Null when cancelled. */
export async function askName(title: string, value: string, label: string): Promise<string | null> {
  const name = await foundry.applications.api.DialogV2.prompt({
    window: { title },
    content: `<div class="form-group"><label for="md-score-name">Name</label><input id="md-score-name" name="name" type="text" value="${escape(value)}" placeholder="Forest score" autofocus></div>`,
    ok: { label, callback: (_e: Event, button: any) => String(button.form.elements.name.value ?? "") },
    rejectClose: false,
  });
  return typeof name === "string" ? name : null;
}

/** Ask for a name, then keep a deck's Calm and Tense queues as a new Score. Its id, or nothing. */
export async function saveDeckDialog(deck: DeckId): Promise<string | undefined> {
  if (!activeGMOnly("save scores")) return undefined;
  const name = await askName(`Save Deck ${deck} as a score`, "", "Save");
  if (name === null) return undefined;
  const id = await saveDeckAsScore(deck, name);
  if (id) ui.notifications.info(`Music Deck: saved Deck ${deck} as ${scoreName(name)}.`);
  else activeGMOnly("save scores");
  return id;
}

/** A new, empty Score. Its id, or nothing. */
export async function newScore(): Promise<string | undefined> {
  if (!activeGMOnly("make scores")) return undefined;
  return createEmptyScore();
}

/** Rename a Score from a dialog (the tab; the Builder renames in place). */
export async function renameDialog(id: string): Promise<void> {
  const s = scoreBy(id);
  if (!s || !activeGMOnly("rename scores")) return;
  const name = await askName("Rename score", s.name, "Rename");
  if (name !== null) await rename(id, name);
}

/** Give a Score a new name. */
export async function rename(id: string, name: string): Promise<void> {
  const s = scoreBy(id);
  if (!s || scoreName(name) === s.name || !activeGMOnly("rename scores")) return;
  if (!(await renameScoreTo(id, name))) activeGMOnly("rename scores");
}

/** A copy of a Score, right after it. The copy's id, or nothing. */
export async function duplicate(id: string): Promise<string | undefined> {
  const s = scoreBy(id);
  if (!s || !activeGMOnly("duplicate scores")) return undefined;
  const copy = await duplicateScoreOf(id);
  if (copy) ui.notifications.info(`Music Deck: made a copy of ${s.name}.`);
  else ui.notifications.warn("Music Deck: that score has been deleted.");
  return copy;
}

/** Overwrite a Score's lists with a deck's two queues, so Undo can put them back. */
export async function updateFrom(id: string, deck: DeckId): Promise<void> {
  const s = scoreBy(id);
  if (!s || !activeGMOnly("update scores")) return;
  const edit = await updateScoreFromDeck(s.id, deck);
  if (!edit) {
    if (activeGMOnly("update scores")) ui.notifications.warn("Music Deck: that score has been deleted.");
    return;
  }
  history.push({ label: `“${s.name}”`, done: `Updated “${s.name}” from Deck ${deck}`, undone: `Put “${s.name}” back as it was`, ...edit });
  ui.notifications.info(`Music Deck: ${s.name} now holds Deck ${deck}'s queues.`);
}

/** Delete a Score, after a confirm. True when it was deleted. */
export async function deleteWithConfirm(id: string): Promise<boolean> {
  const s = scoreBy(id);
  if (!s || !activeGMOnly("delete scores")) return false;
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: "Delete score" },
    content: `<p>Delete <strong>${escape(s.name)}</strong>? The decks keep what's on them. Stream Deck keys set to it will stop working.</p>`,
    rejectClose: false,
  });
  if (!ok) return false;
  if (await removeScore(s.id)) return true;
  activeGMOnly("delete scores");
  return false;
}

export interface ScoreAction { label: string; icon: string; run: () => unknown }

const icon = (name: string) => `<i class="fa-solid ${name}" aria-hidden="true"></i>`;

/**
 * A Score's menu, the same in the tab (right-click) and the Builder (its ⋯ button): edit it in the Builder (or close
 * it there), rename, duplicate, update from a deck, delete. `edit` and `rename` are each place's own.
 */
export function scoreActions(id: string, { edit, rename: renameIt }: { edit: ScoreAction; rename: () => unknown }): ScoreAction[] {
  return [
    edit,
    { label: "Rename…", icon: icon("fa-pen"), run: renameIt },
    { label: "Duplicate", icon: icon("fa-copy"), run: () => duplicate(id) },
    ...(["A", "B"] as DeckId[]).map(deck => ({ label: `Update from Deck ${deck}`, icon: icon("fa-arrows-rotate"), run: () => updateFrom(id, deck) })),
    { label: "Delete…", icon: icon("fa-trash"), run: () => deleteWithConfirm(id) },
  ];
}

/** The Builder's icon, wherever a control opens it. */
export const BUILDER_ICON = "fa-table-columns";
