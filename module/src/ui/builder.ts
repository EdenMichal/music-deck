/**
 * The Builder: a drawer docked on the canvas side of the Playlists sidebar, for preparing music. The Library sits on
 * its left and the lists the GM fills on its right: Deck A's and Deck B's Calm and Tense queues, the Battle deck and
 * the Combat playlist. Tracks are dragged (or added from a menu) from the Library onto a list, and rows are dragged
 * within a list, or to another (a move; Alt copies). The sidebar tab stays the place to run the game.
 *
 * GM only. It shows while the sidebar is open on the Music Deck tab, with a handle to open and close it; open or
 * closed and its width are remembered on this browser. The big mixer (the tab popped out) has no Builder: it docks
 * on the sidebar only. Only the active GM writes; builder-plan.ts decides what a drop does and builder-lists.ts
 * writes it.
 */
import {
  BUILDER_MIN_WIDTH, BUILDER_WIDTH_STEP, LIST_IDS, PLAYING_REFUSAL, LIST_META, clampWidth, dragHint, dropEffectOf, dropPlan, dropVerb, insertionIndex,
  isListId, payloadName, readBuilderState, stepIndex, type BuilderState, type DragPayload, type DropPlan, type ListId,
} from "../builder-plan";
import { clearList, insertTracks, listCurrent, listPlaylist, listSounds, removeRow, reorderRow, trackOf } from "../builder-lists";
import { activeQueue } from "../channels";
import { battleIsDefault, inBattle } from "../combat";
import { trackDuration } from "../decks";
import { HISTORY_HOOK } from "../history";
import { LIBRARY_HOOK, libraryScannedAt, scanLibrary, togglePreview } from "../library";
import { defaultSource, tracksFor } from "../library-sources";
import type { LibSource } from "../library-tree";
import { MODULE_ID, channelOf } from "../live-gain";
import { TENSION_HOOK } from "../tension";
import { activeGMOnly, history, historyContext, loadVisibleDurations, undoOrRedoStep } from "./shared";
import { formatTime, libraryContext, libraryListContext, saveSource, savedSource, type UiState } from "./view-model";

const T = (name: string) => `modules/${MODULE_ID}/templates/${name}.hbs`;
const STATE_KEY = "music-deck.builder";
/** Called when the drawer opens or closes, so the tab's Builder link can follow. */
export const BUILDER_HOOK = "musicDeck.builder";
/** A drag that started in the Builder. Other drags (a Foundry document, a file) are left alone. */
const DRAG_MIME = "application/x-music-deck";
/** Dropping more tracks than this at once asks first. */
const CONFIRM_OVER = 100;
const IDLE_HINT = "Drag tracks from the Library onto a list, or use Add. Drag a row to move it; hold Alt (Option) to copy.";
const CONTENT_PARTS = ["library", "libraryList", "lists", "foot"];

let instance: Builder | null = null;

/** True while the Builder is open. */
export const builderOpen = (): boolean => !!instance?.state.open;

/** Open or close the Builder (the tab's Builder link). */
export function toggleBuilder(open?: boolean): void {
  instance?.setOpen(open ?? !instance.state.open);
}

/** Make the Builder for a GM, and keep it docked on the sidebar as the sidebar changes. */
export function startBuilder(): void {
  if (!game.user.isGM || instance) return;
  instance = new Builder();
  instance.render({ force: true });
  // After the sidebar has settled: its tab, whether it's open, and the Music Deck tab's own view or the classic one.
  const sync = () => setTimeout(() => instance?.syncVisibility(), 0);
  for (const hook of ["changeSidebarTab", "collapseSidebar", "renderSidebar", "renderPlaylistDirectory"]) Hooks.on(hook, sync);
  window.addEventListener("resize", foundry.utils.debounce(() => instance?.applyWidth(), 100));
  const lists = () => instance?.refresh(["lists"]);
  // A track on a playlist of your own changes the Library (Playlists source) too.
  const onSound = (sound: any) => instance?.refresh(channelOf(sound.parent) ? ["lists"] : ["lists", "library", "libraryList"]);
  for (const hook of ["createPlaylistSound", "updatePlaylistSound", "deletePlaylistSound"]) Hooks.on(hook, onSound);
  // Music Deck's own playlists (the decks, ambience and SFX, where the tension level lives) aren't in the Library.
  const onPlaylist = (p: any) => instance?.refresh(channelOf(p) ? ["lists"] : ["lists", "library", "libraryList"]);
  for (const hook of ["createPlaylist", "updatePlaylist", "deletePlaylist"]) Hooks.on(hook, onPlaylist);
  const onFolder = (folder: any) => folder.type === "Playlist" && instance?.refresh(["library", "libraryList"]);
  for (const hook of ["createFolder", "updateFolder", "deleteFolder"]) Hooks.on(hook, onFolder);
  Hooks.on(LIBRARY_HOOK, () => instance?.refresh(["library", "libraryList"]));
  Hooks.on("musicDeck.cueSheets", () => instance?.refresh(["libraryList", "lists"]));
  Hooks.on(TENSION_HOOK, lists);
  Hooks.on(HISTORY_HOOK, () => instance?.refresh(["foot"]));
  // The battle music source decides whether the Combat playlist is in use.
  Hooks.on("updateSetting", (s: any) => s.key === `${MODULE_ID}.battleSource` && instance?.refresh(["lists", "libraryList"]));
}

function readState(): BuilderState {
  try { return readBuilderState(JSON.parse(localStorage.getItem(STATE_KEY) ?? "null")); } catch { return readBuilderState(null); }
}
function saveState(state: BuilderState): void {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* private window: just don't remember */ }
}

type Handler = (this: any, event: Event, target: HTMLElement) => unknown;
const act = (fn: (app: Builder, target: HTMLElement, event: Event) => unknown): Handler =>
  function (this: any, event, target) { return fn(this, target, event); };
const listOf = (t: HTMLElement): ListId | null => {
  const id = t.closest<HTMLElement>("[data-list]")?.dataset.list;
  return isListId(id) ? id : null;
};

/** One entry of the Builder's small menus. A heading has no `run`. */
interface MenuItem { label: string; icon?: string; run?: () => unknown }

/** What a control is, so focus can find it again after a render replaced it. */
function focusKey(el: Element): string {
  const d = (sel: string, key: string) => el.closest<HTMLElement>(sel)?.dataset[key] ?? "";
  const h = el as HTMLElement;
  return [d("[data-list]", "list"), d("[data-sound-id]", "soundId"), d("[data-path]", "path"), d("[data-cue]", "cue"), d("[data-node]", "node"),
    h.dataset?.action ?? "", h.dataset?.source ?? "", h.dataset?.node ?? "", h.getAttribute("name") ?? "", h.classList.contains("md-b-grip") ? "grip" : ""].join("|");
}

class Builder extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "music-deck-builder",
    tag: "aside",
    classes: ["md-builder", "md-deck-view"],
    window: { frame: false, positioned: false },
    actions: {
      mdbToggle: act(app => app.setOpen(!app.state.open)),
      mdbSource: act((app, t) => { app.ui.source = t.dataset.source as LibSource; app.ui.at = ""; app.ui.query = ""; saveSource(app.ui.source); app.render({ parts: ["library", "libraryList"] }); }),
      mdbCrumb: act((app, t) => app.openNode(t.dataset.node ?? "")),
      mdbOpen: act((app, t) => app.openNode(t.closest<HTMLElement>("[data-node]")!.dataset.node!)),
      mdbPreview: act(async (app, t) => { await togglePreview(t.closest<HTMLElement>("[data-path]")!.dataset.path!); app.render({ parts: ["libraryList"] }); }),
      mdbCues: act((app, t) => { const path = t.closest<HTMLElement>("[data-path]")!.dataset.path!; app.ui.openCues = app.ui.openCues === path ? undefined : path; app.render({ parts: ["libraryList"] }); }),
      mdbRescan: act(async app => { await scanLibrary(); app.render({ parts: ["library", "libraryList"] }); }),
      mdbAddMenu: act((app, t) => app.addMenu(t)),
      mdbUp: act((app, t) => app.step(t, -1)),
      mdbDown: act((app, t) => app.step(t, 1)),
      mdbRowMenu: act((app, t) => app.rowMenu(t)),
      mdbRemove: act((app, t) => app.removeAt(t)),
      mdbClear: act((app, t) => app.clear(t)),
      mdbUndo: act(() => undoOrRedoStep("undo")),
      mdbRedo: act(() => undoOrRedoStep("redo")),
    },
  };

  static PARTS = {
    handle: { template: T("builder-handle") },
    library: { template: T("builder-library") },
    libraryList: { template: T("builder-library-list") },
    lists: { template: T("builder-lists") },
    foot: { template: T("builder-foot") },
  };

  state: BuilderState = readState();
  /** The Library pane's own place: its source, folder, search and opened cues. */
  ui: UiState = { view: "library", queue: "A", query: "", source: savedSource() ?? defaultSource(), at: "" };
  /** What is being dragged, while a drag that began here is on. */
  #drag: { payload: DragPayload; source: HTMLElement } | null = null;
  /** Parts asked for while a drag held the renders, or while the drawer was closed. */
  #pending = new Set<string>();
  #timer?: ReturnType<typeof setTimeout>;
  /** Before a render: the control that had focus (and its text selection), and each list's scroll position. */
  #focus: { key: string; start: number | null; end: number | null } | null = null;
  #scroll = new Map<string, number>();
  /** After a keyboard edit took a row away: the row of that list to focus instead, for the next moment. */
  #focusRow: { list: ListId; index: number; until: number } | null = null;
  #menu: { el: HTMLElement; anchor: HTMLElement } | null = null;
  #resize: { pointerId: number; x: number; width: number } | null = null;

  /* -------------------------------------------- */
  /*  Docking                                     */
  /* -------------------------------------------- */

  /** Live on the sidebar, beside its tabs, rather than floating over the canvas. */
  async _insertElement(element: HTMLElement) {
    const existing = document.getElementById(element.id);
    if (existing) existing.replaceWith(element);
    else (document.getElementById("sidebar") ?? document.body).append(element);
  }

  /** Shown while the sidebar is open on the Music Deck tab (not its classic view). Hidden, nothing in it keeps focus. */
  syncVisibility(): void {
    const el: HTMLElement | undefined = this.element;
    if (!el) return;
    const sidebar = document.getElementById("sidebar");
    if (sidebar && el.parentElement !== sidebar) sidebar.append(el);
    const show = !!ui.sidebar?.expanded && ui.sidebar?.tabGroups?.primary === "playlists" && !!ui.playlists?.deckView;
    if (!show && el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    el.classList.toggle("md-b-hidden", !show);
    if (show) this.applyWidth();
  }

  /** The room to the left of the sidebar. */
  room(): number {
    const left = document.getElementById("sidebar")?.getBoundingClientRect().left ?? window.innerWidth;
    return Math.max(0, left - 8);
  }

  /** Set the drawer's width from the remembered one, kept inside the room there is. */
  applyWidth(want = this.state.width): number {
    const width = clampWidth(want, this.room());
    this.element?.style.setProperty("--md-b-width", `${width}px`);
    const grip = (this.element as HTMLElement | undefined)?.querySelector<HTMLElement>(".md-b-grip");
    if (grip) {
      grip.setAttribute("aria-valuenow", String(width));
      grip.setAttribute("aria-valuemin", String(Math.min(BUILDER_MIN_WIDTH, Math.floor(this.room()))));
      grip.setAttribute("aria-valuemax", String(Math.floor(this.room())));
      grip.setAttribute("aria-valuetext", `${width} pixels wide`);
    }
    return width;
  }

  setOpen(open: boolean): void {
    if (open === this.state.open) return;
    this.state = { ...this.state, open };
    saveState(this.state);
    this.closeMenu(false);
    this.element?.classList.toggle("collapsed", !open);
    const parts = ["handle"];
    if (open) {
      // The content doesn't follow changes while the drawer is closed; it renders afresh as it opens.
      parts.push(...CONTENT_PARTS);
      this.#pending.clear();
      this.applyWidth();
      if (!libraryScannedAt() && this.ui.source === "files") scanLibrary().then(() => this.render({ parts: ["library", "libraryList"] }));
    }
    this.render({ parts });
    this.syncVisibility();
    Hooks.callAll(BUILDER_HOOK, open);
  }

  /** Ask for parts to re-render soon. Changes come in bursts (a move is a create and a delete); one render follows. */
  refresh(parts: string[]): void {
    for (const p of parts) this.#pending.add(p);
    if (!this.state.open || !this.rendered) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), 60);
  }

  flush(): void {
    if (!this.#pending.size || this.#drag || !this.state.open) return;
    const parts = [...this.#pending];
    this.#pending.clear();
    this.render({ parts });
  }

  /** Hold renders while a drag is on, so the row being dragged isn't replaced under it; they follow the drop. */
  render(options: any = {}, _options?: any) {
    if (this.#drag && this.rendered) {
      for (const p of options?.parts ?? CONTENT_PARTS) this.#pending.add(p);
      return this;
    }
    return super.render(options, _options);
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  async _preparePartContext(partId: string, context: any, options: any) {
    context = await super._preparePartContext(partId, context, options);
    switch (partId) {
      case "handle": return Object.assign(context, { open: this.state.open });
      case "library": return Object.assign(context, libraryContext(this.ui));
      case "libraryList": return Object.assign(context, libraryListContext(this.ui));
      case "lists": return Object.assign(context, { groups: listsContext() });
      case "foot": return Object.assign(context, { hint: IDLE_HINT, ...historyContext() });
    }
    return context;
  }

  async _onFirstRender(context: any, options: any) {
    await super._onFirstRender(context, options);
    const el: HTMLElement = this.element;
    el.classList.toggle("collapsed", !this.state.open);
    el.setAttribute("aria-label", "Music Deck Builder");
    this.syncVisibility();
    this.bindKeys(el);
    this.bindDrag(el);
    this.bindResize(el);
    this.bindSearch(el);
  }

  async _preRender(context: any, options: any) {
    await super._preRender(context, options);
    const el: HTMLElement | undefined = this.element;
    if (!el) return;
    const active = document.activeElement as HTMLInputElement | null;
    this.#focus = active && active !== el && el.contains(active)
      ? { key: focusKey(active), start: active.selectionStart ?? null, end: active.selectionEnd ?? null }
      : null;
    this.#scroll.clear();
    for (const box of el.querySelectorAll<HTMLElement>("[data-scroll]")) this.#scroll.set(box.dataset.scroll!, box.scrollTop);
  }

  async _onRender(context: any, options: any) {
    await super._onRender(context, options);
    const el: HTMLElement = this.element;
    for (const box of el.querySelectorAll<HTMLElement>("[data-scroll]")) {
      const top = this.#scroll.get(box.dataset.scroll!);
      if (top) box.scrollTop = top;
    }
    loadVisibleDurations(el);
    this.applyWidth();
    this.restoreFocus(el);
  }

  /** Give focus back to the control that had it before the render, or, after a row went, to its neighbour. */
  restoreFocus(el: HTMLElement): void {
    const lost = !document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected;
    const want = this.#focus;
    this.#focus = null;
    if (want && lost) {
      const same = [...el.querySelectorAll<HTMLElement>("button, input, [tabindex]")].filter(x => focusKey(x) === want.key);
      // Move up on a row that is now the first is disabled: stay on the row, on its next button.
      const match = same.find(x => !(x as HTMLButtonElement).disabled)
        ?? same[0]?.closest(".md-b-row")?.querySelector<HTMLElement>(".md-hover button:not(:disabled)");
      if (match) {
        match.focus({ preventScroll: true });
        if (match instanceof HTMLInputElement && want.start !== null) try { match.setSelectionRange(want.start, want.end); } catch { /* not a text field */ }
        return;
      }
    }
    const row = this.#focusRow;
    if (row && row.until < Date.now()) this.#focusRow = null;
    else if (row && (lost || document.activeElement === el)) {
      this.#focusRow = null;
      const list = el.querySelector<HTMLElement>(`.md-b-list[data-list="${row.list}"]`);
      const rows = list?.querySelectorAll<HTMLElement>(".md-b-row");
      const target = rows?.length ? rows[Math.min(row.index, rows.length - 1)].querySelector<HTMLElement>("[data-action=mdbRowMenu]") : list?.querySelector<HTMLElement>(".md-b-rows");
      target?.focus({ preventScroll: true });
    }
  }

  /** Library: open a folder or playlist, or go back up to one from the breadcrumb. */
  openNode(id: string) {
    this.ui.at = id;
    this.ui.query = "";
    return this.render({ parts: ["library", "libraryList"] });
  }

  /** Typing searches as you go; only the list re-renders, so the field keeps focus and what's typed. */
  bindSearch(el: HTMLElement): void {
    let timer: ReturnType<typeof setTimeout>;
    el.addEventListener("input", (e: Event) => {
      const input = e.target as HTMLInputElement;
      if (input.name !== "mdb-search") return;
      this.ui.query = input.value;
      clearTimeout(timer);
      timer = setTimeout(() => this.render({ parts: ["libraryList"] }), 150);
    });
  }

  /* -------------------------------------------- */
  /*  Keyboard and resizing                       */
  /* -------------------------------------------- */

  bindKeys(el: HTMLElement): void {
    el.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Escape" && this.state.open && !this.#menu) {
        // Close the drawer, and keep Foundry's own Escape (its main menu) out of it.
        e.preventDefault();
        e.stopPropagation();
        this.setOpen(false);
        setTimeout(() => el.querySelector<HTMLElement>(".md-b-handle")?.focus(), 0);
        return;
      }
      // ⌘Z / Ctrl+Z (and ⇧ for redo), as in the tab; not in the search field, which has its own.
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "z") return;
      if ((e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
      e.preventDefault();
      e.stopPropagation();
      undoOrRedoStep(e.shiftKey ? "redo" : "undo");
    });
  }

  /** The grip on the drawer's edge: drag it, or use the arrow keys (Left widens, as the drawer grows to the left). */
  bindResize(el: HTMLElement): void {
    const isGrip = (e: Event) => (e.target as HTMLElement).closest?.(".md-b-grip");
    el.addEventListener("pointerdown", (e: PointerEvent) => {
      const grip = isGrip(e) as HTMLElement | null;
      if (!grip || e.button !== 0) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      this.#resize = { pointerId: e.pointerId, x: e.clientX, width: this.applyWidth() };
    });
    el.addEventListener("pointermove", (e: PointerEvent) => {
      const r = this.#resize;
      if (!r || r.pointerId !== e.pointerId) return;
      this.applyWidth(r.width + (r.x - e.clientX));
    });
    const end = (e: PointerEvent) => {
      const r = this.#resize;
      if (!r || r.pointerId !== e.pointerId) return;
      this.#resize = null;
      this.state = { ...this.state, width: this.applyWidth(r.width + (r.x - e.clientX)) };
      saveState(this.state);
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("keydown", (e: KeyboardEvent) => {
      if (!isGrip(e)) return;
      const now = this.applyWidth();
      const to = ({ ArrowLeft: now + BUILDER_WIDTH_STEP, ArrowRight: now - BUILDER_WIDTH_STEP, Home: 0, End: this.room() } as Record<string, number>)[e.key];
      if (to === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      this.state = { ...this.state, width: this.applyWidth(to) };
      saveState(this.state);
    });
  }

  /* -------------------------------------------- */
  /*  Dragging                                    */
  /* -------------------------------------------- */

  /** What a Library row, cue, folder or list row is, as something to drop. */
  payloadOf(el: HTMLElement): DragPayload | null {
    const row = el.closest<HTMLElement>(".md-b-row[data-sound-id]");
    if (row) {
      const list = listOf(row);
      const sounds = list ? listSounds(list) : [];
      const index = sounds.findIndex((s: any) => s.id === row.dataset.soundId);
      if (!list || index < 0) return null;
      const sound = sounds[index];
      return { kind: "row", list, soundId: sound.id, index, playing: !!sound.playing, track: trackOf(sound) };
    }
    const lib = el.closest<HTMLElement>(".md-lib[data-path]");
    if (lib) {
      const { path, name, cue } = lib.dataset;
      return { kind: "tracks", tracks: [{ path: path!, name: name ?? "", ...(cue ? { cue } : {}) }] };
    }
    const folder = el.closest<HTMLElement>(".md-lib-folder[data-node]");
    if (folder) return { kind: "tracks", tracks: tracksFor(folder.dataset.node!).map(t => ({ path: t.path, name: t.name })) };
    return null;
  }

  /** Where in a list the pointer is: between rows over the rows, else (its heading, its empty space) the end. */
  dropIndex(zone: HTMLElement, e: DragEvent): number {
    const rows = [...zone.querySelectorAll<HTMLElement>(".md-b-row")];
    if (!(e.target as HTMLElement).closest(".md-b-rows")) return rows.length;
    return insertionIndex(e.clientY, rows.map(r => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; }));
  }

  planFor(zone: HTMLElement, e: DragEvent): { list: ListId; index: number; plan: DropPlan } | null {
    const list = listOf(zone);
    if (!list || !this.#drag || !listPlaylist(list)) return null;
    const index = this.dropIndex(zone, e);
    return { list, index, plan: dropPlan(this.#drag.payload, list, index, e.altKey, listSounds(list).length) };
  }

  bindDrag(el: HTMLElement): void {
    const zoneOf = (e: Event) => (e.target as HTMLElement).closest?.<HTMLElement>(".md-b-list[data-list]") ?? null;
    el.addEventListener("dragstart", (e: DragEvent) => {
      const source = (e.target as HTMLElement).closest?.<HTMLElement>("[draggable=true]");
      const payload = source && el.contains(source) ? this.payloadOf(source) : null;
      if (!source || !payload || !e.dataTransfer) return;
      this.closeMenu(false);
      this.#drag = { payload, source };
      e.dataTransfer.setData(DRAG_MIME, payloadName(payload));
      e.dataTransfer.effectAllowed = payload.kind === "row" ? "copyMove" : "copy";
      source.classList.add("dragging");
      el.classList.add("is-dragging");
      this.setHint(dragHint(payload, null));
      // The source row may be gone by the end of the drag, so listen for it on the document.
      document.addEventListener("dragend", () => this.endDrag(), { once: true });
    });
    el.addEventListener("dragover", (e: DragEvent) => {
      if (!this.#drag || !e.dataTransfer) return;
      const zone = zoneOf(e);
      const at = zone && this.planFor(zone, e);
      if (!zone || !at) {
        this.showDrop(null, 0, "none");
        this.setHint(dragHint(this.#drag.payload, null));
        return;
      }
      const verb = dropVerb(at.plan, this.#drag.payload);
      e.preventDefault();
      e.dataTransfer.dropEffect = dropEffectOf(verb);
      this.showDrop(zone, at.index, verb);
      this.setHint(dragHint(this.#drag.payload, at.plan, at.list));
    });
    el.addEventListener("dragleave", (e: DragEvent) => {
      if (this.#drag && !el.contains(e.relatedTarget as Node | null)) {
        this.showDrop(null, 0, "none");
        this.setHint(dragHint(this.#drag.payload, null));
      }
    });
    el.addEventListener("drop", (e: DragEvent) => {
      const zone = zoneOf(e);
      const drag = this.#drag;
      const at = zone && drag ? this.planFor(zone, e) : null;
      if (!drag || !at) return;
      e.preventDefault();
      this.endDrag();
      void this.apply(at.plan, drag.payload);
    });
  }

  /** The insertion line: before row `index` of `zone`, or at its end; and the list's outline. */
  showDrop(zone: HTMLElement | null, index: number, verb: string): void {
    for (const x of this.element.querySelectorAll(".drop-before, .drop-end, .is-target")) x.classList.remove("drop-before", "drop-end", "is-target");
    if (!zone || verb === "none" || verb === "refuse") return;
    zone.classList.add("is-target");
    const rows = zone.querySelectorAll<HTMLElement>(".md-b-row");
    if (index < rows.length) rows[index].classList.add("drop-before");
    else zone.querySelector(".md-b-rows")?.classList.add("drop-end");
  }

  setHint(text: string): void {
    const hint = (this.element as HTMLElement | undefined)?.querySelector<HTMLElement>(".md-b-hint-text");
    if (hint) hint.textContent = text;
  }

  endDrag(): void {
    if (!this.#drag) return;
    this.#drag.source.classList.remove("dragging");
    this.#drag = null;
    this.element?.classList.remove("is-dragging");
    this.showDrop(null, 0, "none");
    this.setHint(IDLE_HINT);
    this.flush();
  }

  /* -------------------------------------------- */
  /*  Writing                                     */
  /* -------------------------------------------- */

  /** Carry out a drop (or a menu's move, copy or add): write it, and record it so Undo can take it back. */
  async apply(plan: DropPlan, payload: DragPayload): Promise<void> {
    if (plan.kind === "none") return;
    if (plan.kind === "refuse") return void ui.notifications.warn(plan.reason);
    if (!activeGMOnly("change these lists")) return;
    if (plan.kind === "reorder") return reorderRow(plan.list, plan.from, plan.to);
    if (plan.kind === "load") return;
    const target = LIST_META[plan.list].label;
    const what = payloadName(payload);
    if (plan.tracks.length > CONFIRM_OVER) {
      const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Add tracks" },
        content: `<p>Add all ${plan.tracks.length} tracks to ${foundry.utils.escapeHTML(target)}?</p>`,
        rejectClose: false,
      });
      if (!ok) return;
    }
    // A move: check again that the track isn't playing now, before anything is written.
    if (plan.remove && listPlaylist(plan.remove.list)?.sounds.get(plan.remove.soundId)?.playing) {
      return void ui.notifications.warn(PLAYING_REFUSAL);
    }
    const added = await insertTracks(plan.list, plan.index, plan.tracks);
    if (!added) return void ui.notifications.warn(`Music Deck: ${target} is missing. Reload Foundry as the active GM to make it again.`);
    const removed = plan.remove ? await removeRow(plan.remove.list, plan.remove.soundId) : null;
    const verb = dropVerb(plan, payload);
    const from = plan.remove ? LIST_META[plan.remove.list].label : "";
    const [done, undone] = verb === "move" ? [`Moved ${what} to ${target}`, `Moved ${what} back to ${from}`]
      : verb === "copy" ? [`Copied ${what} to ${target}`, `Took the copy of ${what} off ${target}`]
      : [`Added ${what} to ${target}`, `Took ${what} off ${target}`];
    history.push({
      label: what, done, undone,
      undo: async () => { if (removed) await removed.undo(); await added.edit.undo(); },
      redo: async () => { await added.edit.redo(); if (removed) await removed.redo(); },
    });
  }

  /** Add (from the Library) to a list's end, from a menu. */
  addMenu(anchor: HTMLElement): void {
    const payload = this.payloadOf(anchor);
    if (!payload) return;
    this.openMenu(anchor, [
      { label: payload.kind === "tracks" && payload.tracks.length !== 1 ? `Add ${payload.tracks.length} tracks to` : "Add to" },
      ...LIST_IDS.map(id => ({
        label: LIST_META[id].label.replace(/^the /, "The "),
        icon: listIcon(id),
        run: () => { const size = listSounds(id).length; return this.apply(dropPlan(payload, id, size, false, size), payload); },
      })),
    ]);
  }

  /** A row's Move to and Copy to menu: every other list. */
  rowMenu(anchor: HTMLElement): void {
    const payload = this.payloadOf(anchor);
    if (payload?.kind !== "row") return;
    const others = LIST_IDS.filter(id => id !== payload.list && listPlaylist(id));
    const item = (id: ListId, copy: boolean): MenuItem => ({
      label: LIST_META[id].label.replace(/^the /, "The "),
      icon: listIcon(id),
      run: () => {
        const size = listSounds(id).length;
        if (!copy) this.#focusRow = { list: payload.list, index: payload.index, until: Date.now() + 2000 };
        return this.apply(dropPlan(payload, id, size, copy, size), payload);
      },
    });
    this.openMenu(anchor, [{ label: "Move to" }, ...others.map(id => item(id, false)), { label: "Copy to" }, ...others.map(id => item(id, true))]);
  }

  /** Move up or down one place. */
  async step(t: HTMLElement, dir: -1 | 1): Promise<void> {
    const payload = this.payloadOf(t);
    if (payload?.kind !== "row") return;
    const to = stepIndex(payload.index, dir, listSounds(payload.list).length);
    if (to === null || !activeGMOnly("change these lists")) return;
    await reorderRow(payload.list, payload.index, to);
  }

  /** Remove a row, so Undo can put it back. A playing track can be removed, as in the Music tab: it stops. */
  async removeAt(t: HTMLElement): Promise<void> {
    const payload = this.payloadOf(t);
    if (payload?.kind !== "row" || !activeGMOnly("change these lists")) return;
    this.#focusRow = { list: payload.list, index: payload.index, until: Date.now() + 2000 };
    const edit = await removeRow(payload.list, payload.soundId);
    if (!edit) return;
    history.push({ label: `${payloadName(payload)} from ${LIST_META[payload.list].label}`, ...edit });
  }

  /** Clear a list, after a confirm. A list with a track playing is left alone: stop it first. */
  async clear(t: HTMLElement): Promise<void> {
    const list = listOf(t);
    if (!list || !activeGMOnly("change these lists")) return;
    const sounds = listSounds(list);
    if (!sounds.length) return;
    const label = LIST_META[list].label;
    if (sounds.some((s: any) => s.playing)) return void ui.notifications.warn(`Music Deck: a track on ${label} is playing. Stop it first.`);
    const n = `${sounds.length} track${sounds.length === 1 ? "" : "s"}`;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Clear list" },
      content: `<p>Take all ${n} off ${foundry.utils.escapeHTML(label)}? Undo puts them back.</p>`,
      rejectClose: false,
    });
    if (!ok) return;
    const edit = await clearList(list);
    if (!edit) return;
    history.push({ label, done: `Cleared ${n} from ${label}`, undone: `Put ${n} back on ${label}`, ...edit });
    (this.element as HTMLElement).querySelector<HTMLElement>(`.md-b-list[data-list="${list}"] .md-b-rows`)?.focus({ preventScroll: true });
  }

  /* -------------------------------------------- */
  /*  Menus                                       */
  /* -------------------------------------------- */

  /**
   * A small menu under a button: arrow keys move through it, Enter picks, Escape or a click elsewhere closes it and
   * gives focus back to the button. Items without `run` are headings.
   */
  openMenu(anchor: HTMLElement, items: MenuItem[]): void {
    const reopen = this.#menu?.anchor === anchor;
    this.closeMenu(false);
    if (reopen) return;
    const el: HTMLElement = this.element;
    const menu = document.createElement("div");
    menu.className = "md-b-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", anchor.getAttribute("aria-label") ?? "Lists");
    for (const item of items) {
      if (!item.run) {
        const head = document.createElement("div");
        head.className = "md-b-menu-head";
        head.setAttribute("role", "presentation");
        head.textContent = item.label;
        menu.append(head);
        continue;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.tabIndex = -1;
      button.innerHTML = `${item.icon ?? ""}<span></span>`;
      button.querySelector("span")!.textContent = item.label;
      button.addEventListener("click", () => {
        this.closeMenu(true);
        void item.run!();
      });
      menu.append(button);
    }
    const buttons = () => [...menu.querySelectorAll<HTMLElement>("[role=menuitem]")];
    menu.addEventListener("keydown", (e: KeyboardEvent) => {
      const all = buttons();
      const i = all.indexOf(document.activeElement as HTMLElement);
      const go = (n: number) => all[(n + all.length) % all.length]?.focus();
      switch (e.key) {
        case "ArrowDown": go(i + 1); break;
        case "ArrowUp": go(i - 1); break;
        case "Home": go(0); break;
        case "End": go(all.length - 1); break;
        case "Escape": this.closeMenu(true); break;
        case "Tab": this.closeMenu(false); return;
        default: return;
      }
      e.preventDefault();
      e.stopPropagation();
    });
    el.append(menu);
    // Under the button, kept inside the drawer.
    const box = el.getBoundingClientRect(), at = anchor.getBoundingClientRect();
    const left = Math.max(4, Math.min(at.right - box.left - menu.offsetWidth, box.width - menu.offsetWidth - 4));
    const below = at.bottom - box.top + 2;
    const top = below + menu.offsetHeight > box.height - 4 ? Math.max(4, at.top - box.top - menu.offsetHeight - 2) : below;
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    anchor.setAttribute("aria-expanded", "true");
    this.#menu = { el: menu, anchor };
    buttons()[0]?.focus();
    const outside = (e: PointerEvent) => {
      if (!this.#menu || this.#menu.el !== menu) return document.removeEventListener("pointerdown", outside, true);
      if (menu.contains(e.target as Node) || anchor.contains(e.target as Node)) return;
      this.closeMenu(false);
      document.removeEventListener("pointerdown", outside, true);
    };
    document.addEventListener("pointerdown", outside, true);
  }

  closeMenu(refocus: boolean): void {
    const menu = this.#menu;
    if (!menu) return;
    this.#menu = null;
    menu.el.remove();
    menu.anchor.setAttribute("aria-expanded", "false");
    if (refocus && menu.anchor.isConnected) menu.anchor.focus({ preventScroll: true });
  }
}

/** A list's icon: the deck letter's queue icons, or the Battle deck's. */
function listIcon(id: ListId): string {
  const icon = id === "combat" ? "fa-list" : id === "battle" ? "fa-khanda" : LIST_META[id].queue === "tense" ? "fa-eye" : "fa-feather";
  return `<i class="fa-solid ${icon}" aria-hidden="true"></i>`;
}

/** The lists pane: Deck A, Deck B and Battle, each with its two lists. */
function listsContext() {
  const group = (id: "A" | "B" | "battle", title: string, lists: ListId[]) => ({
    id, title, css: id.toLowerCase(), letter: id === "battle" ? "" : id, lists: lists.map(listContext),
  });
  return [group("A", "Deck A", ["A:calm", "A:tense"]), group("B", "Deck B", ["B:calm", "B:tense"]), group("battle", "Battle", ["battle", "combat"])];
}

function listContext(id: ListId) {
  const meta = LIST_META[id];
  const p = listPlaylist(id);
  const sounds = listSounds(id);
  const current = listCurrent(id);
  const deck = meta.deck;
  // A and B: the queue the deck plays from now. The Battle deck: on while a battle is.
  const now = deck === "A" || deck === "B" ? activeQueue(deck) === meta.queue : deck === "battle" && inBattle();
  const count = sounds.length;
  return {
    id,
    name: meta.name,
    label: meta.label,
    deck: deck ?? "combat",
    tense: meta.queue === "tense" && deck !== "battle",
    icon: listIcon(id),
    missing: !p,
    count,
    countLabel: `${count} track${count === 1 ? "" : "s"}`,
    now,
    nowTip: deck === "battle" ? "A battle is on: the Battle deck plays" : `Deck ${deck} plays from this queue now`,
    inUse: id === "combat" && battleIsDefault(),
    empty: meta.empty,
    rows: sounds.map((s: any, i: number) => {
      const isCurrent = s.id === current?.id;
      return {
        id: s.id, index: i, n: i + 1, name: s.name, duration: formatTime(trackDuration(s)),
        playing: !!s.playing, current: isCurrent,
        next: isCurrent && !s.playing && !s.pausedTime,
        paused: isCurrent && !s.playing && !!s.pausedTime,
        first: i === 0, last: i === count - 1,
      };
    }),
  };
}
