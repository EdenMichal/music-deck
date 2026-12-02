/**
 * What the Music Deck tab and the Builder drawer share: the undo history, who may write, the templates both use
 * (a list's row, a Score's row, the undo strip), and filling in the Library's track lengths.
 */
import { HISTORY_HOOK, History, StepRefused, type Step } from "../history";
import { loadDuration } from "../library";
import { MODULE_ID } from "../live-gain";
import { formatTime } from "./view-model";

/** The templates the tab and the Builder share, as Handlebars partials: {{> md-queue-row}} and the others. */
export function registerPartials(): void {
  const T = (name: string) => `modules/${MODULE_ID}/templates/parts/${name}.hbs`;
  void foundry.applications.handlebars.loadTemplates({ "md-queue-row": T("queue-row"), "md-score-row": T("score-row"), "md-undo": T("undo") });
}

/** This browser's undo history. Every Music Deck tab (sidebar and big mixer) and the Builder share it. */
export const history = new History(25, () => Hooks.callAll(HISTORY_HOOK));

/** What a step did, and what undoing it did, in words. */
export const doneText = (step: Step): string => step.done ?? `Removed ${step.label}`;
export const undoneText = (step: Step): string => step.undone ?? `Put back ${step.label}`;

/** The undo strip: the last step, and what Undo and Redo would do. */
export function historyContext() {
  const undo = history.nextUndo, redo = history.nextRedo;
  return {
    history: !!(undo || redo),
    undoLabel: undo && doneText(undo),
    redoLabel: redo && doneText(redo),
    lastLabel: undo ? doneText(undo) : redo ? undoneText(redo) : "",
  };
}

/**
 * Undo or redo the latest step. A step that can't be reversed (its playlist is gone) says so. One that can't run
 * yet (a track on the deck is playing) says why, and stays.
 */
export async function undoOrRedoStep(which: "undo" | "redo"): Promise<void> {
  const step = which === "undo" ? history.nextUndo : history.nextRedo;
  if (!step) return;
  let ok: boolean;
  try {
    ok = await history[which]();
  } catch (err) {
    if (err instanceof StepRefused) return void ui.notifications.warn(err.message);
    throw err;
  }
  if (ok) return;
  ui.notifications.warn(step.done ? `Music Deck couldn't ${which}: ${step.done}.` : `Music Deck couldn't ${which} removing ${step.label}.`);
}

/**
 * Only the active GM writes the decks, Scores and settings. Another GM is told so, plainly, before anything is
 * asked of them. True on the active GM's client.
 */
export function activeGMOnly(what: string): boolean {
  if (game.users.activeGM?.isSelf) return true;
  ui.notifications.warn(`Music Deck: only the active GM can ${what}.`);
  return false;
}

/** Fetch the lengths of the Library rows (and list rows that don't know theirs) in `el`, then fill them in without a re-render. */
export function loadVisibleDurations(el: HTMLElement): void {
  for (const row of el.querySelectorAll<HTMLElement>(".md-lib[data-path], .md-row[data-path]")) {
    const cell = row.querySelector(".md-dur");
    if (!cell || cell.textContent) continue;
    loadDuration(row.dataset.path!).then(d => {
      if (d !== undefined) cell.textContent = formatTime(d);
    });
  }
}
