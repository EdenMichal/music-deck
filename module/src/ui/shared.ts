/**
 * What the Music Deck tab and the Builder drawer share: the undo history, who may write, the templates both use
 * (a list's row, a Score's row, the undo strip), and filling in the Library's track lengths.
 */
import { HISTORY_HOOK, History, StepDropped, StepRefused, refusalNotice, type Step } from "../history";
import { loadDuration } from "../library";
import { MODULE_ID } from "../live-gain";
import { formatTime } from "./view-model";

let partials: Promise<unknown> = Promise.resolve();

/**
 * Load the templates the tab and the Builder share, as Handlebars partials: {{> md-queue-row}} and the others.
 * Each of them waits for this before its first render (partialsLoaded).
 */
export function registerPartials(): Promise<unknown> {
  const T = (name: string) => `modules/${MODULE_ID}/templates/parts/${name}.hbs`;
  partials = foundry.applications.handlebars.loadTemplates({ "md-queue-row": T("queue-row"), "md-score-row": T("score-row"), "md-undo": T("undo"), "md-track-filter": T("track-filter"), "md-track-info": T("track-info") })
    .catch((err: unknown) => console.error("Music Deck | couldn't load the shared templates", err));
  return partials;
}

/** Resolves once the shared partials are registered. */
export const partialsLoaded = (): Promise<unknown> => partials;

/** This browser's undo history. Every Music Deck tab (sidebar and big mixer) and the Builder share it. */
export const history = new History(25, () => Hooks.callAll(HISTORY_HOOK));

/** What a step did, and what undoing it did, in words. */
export const doneText = (step: Step): string => step.done ?? `Removed ${step.label}`;
export const undoneText = (step: Step): string => step.undone ?? `Put back ${step.label}`;

/**
 * The undo strip: the last step, and what Undo and Redo would do. `live` when this strip reads each step out to a
 * screen reader: only one strip on screen does (the Builder's while it's open, else the tab's).
 */
export function historyContext(live = true) {
  const undo = history.nextUndo, redo = history.nextRedo;
  return {
    live,
    history: !!(undo || redo),
    undoLabel: undo && doneText(undo),
    redoLabel: redo && doneText(redo),
    lastLabel: undo ? doneText(undo) : redo ? undoneText(redo) : "",
  };
}

/**
 * Undo or redo the latest step. A step that can't be reversed (its playlist is gone) says so. One that can't run
 * yet (a track on the deck is playing) says why, and stays; one that was changed since says so, and goes.
 */
export async function undoOrRedoStep(which: "undo" | "redo"): Promise<void> {
  const step = which === "undo" ? history.nextUndo : history.nextRedo;
  if (!step) return;
  let ok: boolean;
  try {
    ok = await history[which]();
  } catch (err) {
    if (err instanceof StepRefused || err instanceof StepDropped) return void ui.notifications.warn(refusalNotice(which, err.message));
    console.error("Music Deck | couldn't", which, err);
    ok = false;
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

/**
 * Run an action nothing waits for (a click, a drop, a menu item): if it fails, the GM is told and the console has
 * the error, rather than it being left unhandled.
 */
export function guard(result: unknown): void {
  if (!(result instanceof Promise)) return;
  result.catch(err => {
    console.error("Music Deck |", err);
    ui.notifications.error("Music Deck: that didn't work. The browser console has the details.");
  });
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
