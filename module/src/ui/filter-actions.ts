/** The Library filter's buttons, the same in the tab and the Builder. Each app wraps them in its own action handler. */
import { addFilter, isFilterKind, noFilter, toggleFilter, type FilterKind } from "../track-filter";
import type { LibraryApp } from "./library-view";

const picked = (t: HTMLElement): [FilterKind, string] | null => {
  const { kind, value } = t.dataset;
  return isFilterKind(kind) && value ? [kind, value] : null;
};

/**
 * Draw the Library with the new filter. A button pressed by keyboard can go with it (a chip, Clear filters). Focus
 * then goes to the same artist or mood on its row, or else to the Filter button, so ⌘Z and Escape still reach the app.
 */
async function show(app: LibraryApp, t: HTMLElement): Promise<void> {
  // The same file can be on two rows, as two playlists' sounds.
  const rowOf = (el: HTMLElement) => { const row = el.closest<HTMLElement>("[data-path]")?.dataset; return row && `${row.libSound}|${row.path}`; };
  const had = document.activeElement === t, row = rowOf(t);
  await app.render({ parts: ["library", "libraryList"] });
  if (!had || document.activeElement !== document.body) return;
  const same = row === undefined ? undefined : [...app.element?.querySelectorAll<HTMLElement>(".md-info-by") ?? []]
    .find(b => b.dataset.kind === t.dataset.kind && b.dataset.value === t.dataset.value && rowOf(b) === row);
  (same ?? app.element?.querySelector<HTMLElement>(".md-filter-open"))?.focus({ preventScroll: true });
}

export const FILTER_ACTIONS: Record<string, (app: LibraryApp, t: HTMLElement) => unknown> = {
  mdFilterOpen: (app, t) => { app.ui.filterOpen = !app.ui.filterOpen; return show(app, t); },
  mdFilterToggle: (app, t) => { const p = picked(t); if (p) app.ui.filter = toggleFilter(app.ui.filter, ...p); return show(app, t); },
  // An artist or a mood on a row.
  mdFilterBy: (app, t) => { const p = picked(t); if (p) app.ui.filter = addFilter(app.ui.filter, ...p); return show(app, t); },
  mdFilterClear: (app, t) => { app.ui.filter = noFilter(); return show(app, t); },
};
