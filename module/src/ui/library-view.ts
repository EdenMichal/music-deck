/**
 * What the tab's Library and the Builder's share besides their templates: searching while you type, keeping what's
 * typed when something else draws the Library again (another GM's save, say), and the preview buttons.
 */
import { previewingPath } from "../library";
import type { UiState } from "./view-model";

export interface LibraryApp { ui: UiState; element?: HTMLElement; render(options: { parts: string[] }): unknown }

const SEARCH = "input.md-search";

/** Listen on the app's own element, once: its parts are replaced by every render. */
export function bindLibrary(app: LibraryApp, el: HTMLElement): void {
  let timer: ReturnType<typeof setTimeout>;
  el.addEventListener("input", e => {
    const input = e.target as HTMLInputElement;
    if (!input.matches(SEARCH)) return;
    // Kept at once, so a render before the list follows draws the field with all that's typed.
    app.ui.query = input.value;
    clearTimeout(timer);
    timer = setTimeout(() => app.render({ parts: ["libraryList"] }), 150);
  });
  // Tab scrolls a row's cut-off line to the mood it's on. Once focus has left the line, it shows from its start again.
  el.addEventListener("focusout", e => {
    const line = (e.target as HTMLElement).closest(".md-meta-cut");
    if (line && !line.contains(e.relatedTarget as Node | null)) line.scrollLeft = 0;
  });
}

/** The search field's caret, between the two halves of a part's replacement. */
interface CaretState { mdCaret?: { input: HTMLInputElement; start: number | null; end: number | null } }

/**
 * Just before a part is replaced: carry over what was typed since the new one was drawn, and note the caret, which
 * Foundry doesn't. A query that no longer matches the old field was changed on purpose (a folder was opened).
 */
export function keepSearch(query: string, fresh: HTMLElement, old: HTMLElement, state: CaretState): void {
  const was = old.querySelector<HTMLInputElement>(SEARCH), input = fresh.querySelector<HTMLInputElement>(SEARCH);
  if (!was || !input || document.activeElement !== was) return;
  if (was.value === query) input.value = query;
  state.mdCaret = { input, start: was.selectionStart, end: was.selectionEnd };
}

/** After it: Foundry has given the new field focus, and the caret goes back where it was. */
export function keepCaret({ mdCaret: caret }: CaretState): void {
  if (caret && document.activeElement === caret.input) caret.input.setSelectionRange(caret.start, caret.end);
}

/** Every row's preview button, set to what's playing. In place, so a preview that ends doesn't take focus off a row. */
export function syncPreview(el: HTMLElement | undefined): void {
  const path = previewingPath();
  for (const row of el?.querySelectorAll<HTMLElement>(".md-lib[data-path]") ?? []) {
    const ear = row.querySelector<HTMLElement>(".md-ear");
    const on = row.dataset.path === path;
    if (!ear || ear.classList.contains("on") === on) continue;
    ear.classList.toggle("on", on);
    ear.setAttribute("aria-pressed", String(on));
    ear.setAttribute("aria-label", on ? `Stop preview of ${row.dataset.name}` : `Preview ${row.dataset.name} (only you hear it)`);
    ear.dataset.tooltip = on ? "Stop preview" : "Preview (only you hear it)";
    ear.querySelector("i")!.className = `fa-solid ${on ? "fa-stop" : "fa-headphones"}`;
  }
}
