/**
 * The Builder: a drawer docked on the canvas side of the Playlists sidebar, for preparing music. The Library and the
 * Scores sit on its left and the lists the GM fills on its right: Deck A's and Deck B's Calm and Tense queues, the
 * open Score's Calm and Tense lists, the Battle deck and the Combat playlist. Tracks are dragged (or added from a
 * menu) from the Library onto a list, and rows are dragged within a list, or to another (a move; Alt copies). A Score
 * is dragged onto Deck A or B to load it. The sidebar tab stays the place to run the game.
 *
 * One Score is open at a time. Its lists are the Score itself: editing them never touches a deck, even one it's
 * loaded on. Load it onto a deck for that.
 *
 * GM only. A Builder button at the foot of the sidebar's tab icons opens and closes it, bringing up the Music Deck tab
 * first; it shows while the sidebar is open on that tab. Open or closed, its width and the open Score are remembered on
 * this browser. The big mixer (the tab popped out) has no Builder: it docks on the sidebar only. Only the active GM writes; builder-plan.ts decides what a drop does and builder-lists.ts
 * writes it.
 */
import {
  BUILDER_MIN_WIDTH, BUILDER_WIDTH_STEP, LIST_IDS, LIST_META, listLevel, builderButtonPlan, buttonShows, clampWidth, dockShows, deckDropPlan, dragHint, dropEffectOf, dropPlan, dropVerb, insertionIndex,
  isListId, isScoreList, openScoreOf, payloadName, playingOn, readBuilderState, stepIndex, whereOf, type BuilderState, type DeckNow, type DragPayload, type DropPlan,
  type ListId, type SidebarNow,
} from "../builder-plan";
import { clearList, labelOf, listExists, listRows, openScore, setOpenScore } from "../builder-lists";
import { activeQueue, deckPlaylists } from "../channels";
import { battleIsDefault, heldOn, inBattle } from "../combat";
import type { DeckId } from "../crossfader";
import { HISTORY_HOOK, StepRefused } from "../history";
import { LIBRARY_HOOK, PREVIEW_HOOK, libraryScannedAt, scanLibrary, togglePreview } from "../library";
import { readWorld } from "../library-edit";
import { LIB_GONE, moveTargets, nameOf, rowKey, targetOfNode, type LibTarget } from "../library-plan";
import { defaultSource, nodeFor, tracksFor } from "../library-sources";
import type { LibSource } from "../library-tree";
import { MODULE_ID, channelOf } from "../live-gain";
import { SCORES_HOOK, loadedScore, scoresOf } from "../score-deck";
import { TENSION_HOOK } from "../tension";
import { noFilter } from "../track-filter";
import { INFO_HOOK } from "../track-info-store";
import { FILTER_ACTIONS } from "./filter-actions";
import { bindLibrary, keepCaret, keepSearch, syncPreview } from "./library-view";
import { openTrackInfo, uniqueTracks } from "./track-info";
import { deleteFromLibrary, moveInLibrary, newInLibrary, playlistFromFolder, renameInLibrary } from "./library-actions";
import { applyPlan, loadScoreOnto, menuLabel, removeFromList } from "./list-actions";
import { BUILDER_ICON, newScore, rename, saveDeckDialog, scoreActions } from "./score-actions";
import { mayTakeFocus } from "./focus";
import { PANE, confirmDialog } from "./look";
import { activeGMOnly, guard, history, historyContext, loadVisibleDurations, partialsLoaded, undoOrRedoStep } from "./shared";
import { libraryContext, libraryListContext, rowContext, saveSource, savedSource, scoresContext, type UiState } from "./view-model";

const T = (name: string) => `modules/${MODULE_ID}/templates/${name}.hbs`;
const STATE_KEY = "music-deck.builder";
/** Called when the drawer opens or closes, so the tab can follow. */
export const BUILDER_HOOK = "musicDeck.builder";
/** A drag that started in the Builder. Other drags (a Foundry document, a file) are left alone. */
const DRAG_MIME = "application/x-music-deck";
const IDLE_HINT = "Drag tracks from the Library onto a list, or use Add. Drag a row to move it; hold Alt (Option) to copy. Drag a score onto a deck to load it.";
const CONTENT_PARTS = ["library", "libraryList", "scores", "lists", "foot"];
/** The Builder button's list item in the sidebar's tab strip. */
const TAB_CLASS = "md-builder-tab";

let instance: Builder | null = null;

/** True while the Builder is open. */
export const builderOpen = (): boolean => !!instance?.state.open;

/**
 * Open the Builder from the tab: on a Score (its lists open), or on a list (its rows take focus). The tab must be
 * showing on the sidebar, where the Builder docks.
 */
export function openBuilder({ score, list }: { score?: string; list?: ListId } = {}): void {
  if (!instance) return;
  instance.setOpen(true);
  if (score) instance.openScore(score, { focus: "list" });
  else if (list) instance.focusList(list);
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
  // Music Deck's own playlists (the decks, ambience and SFX, where the tension level lives) aren't in the Library. A
  // deck's playlist also says which Score is loaded on it.
  const onPlaylist = (p: any) => instance?.refresh(channelOf(p) ? ["lists", "scores"] : ["lists", "library", "libraryList"]);
  for (const hook of ["createPlaylist", "updatePlaylist", "deletePlaylist"]) Hooks.on(hook, onPlaylist);
  const onFolder = (folder: any) => folder.type === "Playlist" && instance?.refresh(["library", "libraryList"]);
  for (const hook of ["createFolder", "updateFolder", "deleteFolder"]) Hooks.on(hook, onFolder);
  Hooks.on(LIBRARY_HOOK, () => instance?.refresh(["library", "libraryList"]));
  Hooks.on(PREVIEW_HOOK, () => syncPreview(instance?.element));
  Hooks.on(INFO_HOOK, () => instance?.refresh(["library", "libraryList"]));
  Hooks.on("musicDeck.cueSheets", () => instance?.refresh(["libraryList", "lists"]));
  Hooks.on(TENSION_HOOK, lists);
  Hooks.on(HISTORY_HOOK, () => instance?.refresh(["foot"]));
  // Here, in the tab, or by another GM: a Score changed, or the open one was deleted.
  Hooks.on(SCORES_HOOK, () => instance?.scoresChanged());
  // The battle music source decides whether the Combat playlist is in use.
  Hooks.on("updateSetting", (s: any) => s.key === `${MODULE_ID}.battleSource` && instance?.refresh(["lists", "libraryList"]));
}

/** What the sidebar shows now. The Music Deck view is the tab's own, not its classic playlists view. */
function sidebarNow(): SidebarNow {
  return { expanded: !!ui.sidebar?.expanded, tab: ui.sidebar?.tabGroups?.primary, deckView: !!ui.playlists?.deckView };
}

function readState(): BuilderState {
  try { return readBuilderState(JSON.parse(localStorage.getItem(STATE_KEY) ?? "null")); } catch { return readBuilderState(null); }
}
function saveState(state: BuilderState): void {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* private window: just don't remember */ }
}

type Handler = (this: any, event: Event, target: HTMLElement) => unknown;
/** An action handler. Foundry doesn't wait for what it returns, so a failure is caught and told (shared.ts guard). */
const act = (fn: (app: Builder, target: HTMLElement, event: Event) => unknown): Handler =>
  function (this: any, event, target) { guard(fn(this, target, event)); };
const isName = (t: EventTarget | null): t is HTMLInputElement => (t as HTMLElement | null)?.getAttribute?.("name") === "mdb-score-name";
/** The field a Library row's name is typed in, while it's being renamed. */
const isLibName = (t: EventTarget | null): t is HTMLInputElement => (t as HTMLElement | null)?.getAttribute?.("name") === "mdb-lib-name";
/** A Library row of Foundry's playlists: a folder's or playlist's, or a track's. */
const libRow = (t: LibTarget): string => (t.type === "track"
  ? `.md-lib[data-lib-sound="${t.id}"][data-lib-playlist="${t.playlist}"]`
  : `.md-lib-folder[data-node="${t.type}:${t.id}"]`);
const LIB_MENU = "[data-action=mdbLibMenu]";
/** Where focus goes when the row it was on has left the Library's list (moved, deleted). */
const LIB_LIST = ".md-b-lib-list";
const menuIcon = (name: string): string => `<i class="fa-solid ${name}" aria-hidden="true"></i>`;
const listOf = (t: HTMLElement): ListId | null => {
  const id = t.closest<HTMLElement>("[data-list]")?.dataset.list;
  return isListId(id) ? id : null;
};
const scoreIdOf = (t: HTMLElement) => t.closest<HTMLElement>("[data-score-id]")?.dataset.scoreId;

/** What a deck is doing, for what loading a Score there does to it. */
function deckNow(deck: DeckId): DeckNow {
  if (deckPlaylists(deck).some((p: any) => p.sounds.some((s: any) => s.playing))) return "playing";
  return inBattle() && heldOn(deck) ? "held" : "silent";
}

/** One entry of the Builder's small menus. A heading has no `run`. */
interface MenuItem { label: string; icon?: string; run?: () => unknown }

/** What a control is, so focus can find it again after a render replaced it. */
export function focusKey(el: Element): string {
  const d = (sel: string, key: string) => el.closest<HTMLElement>(sel)?.dataset[key] ?? "";
  const h = el as HTMLElement;
  return [d("[data-list]", "list"), d("[data-lib-sound]", "libSound"), d("[data-sound-id]", "soundId"), d("[data-path]", "path"), d("[data-cue]", "cue"), d("[data-node]", "node"), d("[data-score-id]", "scoreId"),
    h.dataset?.action ?? "", h.dataset?.source ?? "", h.dataset?.node ?? "", h.dataset?.kind ?? "", h.dataset?.value ?? "", h.getAttribute("name") ?? "", h.classList.contains("md-b-grip") ? "grip" : ""].join("|");
}

/** The gap between the drawer and the sidebar, in px, as in music-deck.css: two panes side by side, never one on the other. */
const BUILDER_GAP = 6;

class Builder extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "music-deck-builder",
    tag: "aside",
    classes: [...PANE, "md-builder", "md-deck-view"],
    window: { frame: false, positioned: false },
    actions: {
      mdbClose: act(app => { app.setOpen(false); app.focusButton(); }),
      mdbSource: act((app, t) => { app.ui.source = t.dataset.source as LibSource; app.ui.at = ""; app.ui.query = ""; saveSource(app.ui.source); app.scanIfNever(); app.render({ parts: ["library", "libraryList"] }); }),
      mdbCrumb: act((app, t) => app.openNode(t.dataset.node ?? "")),
      mdbOpen: act((app, t) => app.openNode(t.closest<HTMLElement>("[data-node]")!.dataset.node!)),
      mdbPreview: act((_app, t) => togglePreview(t.closest<HTMLElement>("[data-path]")!.dataset.path!)),
      mdbCues: act((app, t) => { const path = t.closest<HTMLElement>("[data-path]")!.dataset.path!; app.ui.openCues = app.ui.openCues === path ? undefined : path; app.render({ parts: ["libraryList"] }); }),
      mdbRescan: act(async app => { await scanLibrary(); app.render({ parts: ["library", "libraryList"] }); }),
      ...Object.fromEntries(Object.entries(FILTER_ACTIONS).map(([name, run]) => [name, act(run)])),
      mdbAddMenu: act((app, t) => app.addMenu(t)),
      mdbLibMenu: act((app, t) => app.libMenu(t)),
      mdbNewFolder: act(app => app.newIn("folder")),
      mdbNewPlaylist: act(app => app.newIn("playlist")),
      mdbUp: act((app, t) => app.step(t, -1)),
      mdbDown: act((app, t) => app.step(t, 1)),
      mdbRowMenu: act((app, t) => app.rowMenu(t)),
      mdRemove: act((app, t) => app.removeAt(t)),
      mdbClear: act((app, t) => app.clear(t)),
      mdUndo: act(() => undoOrRedoStep("undo")),
      mdRedo: act(() => undoOrRedoStep("redo")),
      mdScoreEdit: act((app, t) => { const id = scoreIdOf(t); if (id) app.openScore(app.state.score === id ? undefined : id); }),
      mdScoreLoad: act((_app, t) => { const id = scoreIdOf(t); return id && loadScoreOnto(id, t.dataset.deck as DeckId); }),
      mdbScoreNew: act(async app => { const id = await newScore(); if (id) app.openScore(id, { focus: "name" }); }),
      mdbScoreClose: act(app => app.openScore(undefined)),
      mdbScoreMenu: act((app, t) => app.scoreMenu(t)),
      mdbScoreSave: act((_app, t) => saveDeckDialog(t.dataset.deck as DeckId)),
    },
  };

  static PARTS = {
    head: { template: T("builder-head") },
    library: { template: T("builder-library") },
    libraryList: { template: T("builder-library-list") },
    scores: { template: T("builder-scores") },
    lists: { template: T("builder-lists") },
    foot: { template: T("builder-foot") },
  };

  state: BuilderState = (() => {
    const state = readState();
    const score = openScoreOf(state, scoresOf().map(s => s.id));
    setOpenScore(score);
    return { ...state, score };
  })();
  /** The Library pane's own place: its source, folder, search and opened cues. */
  ui: UiState = { view: "library", queue: "A", query: "", source: savedSource() ?? defaultSource(), at: "", filter: noFilter() };
  /** What is being dragged, while a drag that began here is on. */
  #drag: { payload: DragPayload; source: HTMLElement } | null = null;
  /** Parts asked for while a drag held the renders, or while the drawer was closed. */
  #pending = new Set<string>();
  #timer?: ReturnType<typeof setTimeout>;
  /** Before a render: the control that had focus (and its text selection), and each list's scroll position. */
  #focus: { key: string; start: number | null; end: number | null; value?: string } | null = null;
  /** After a render: put focus on the open Score's name (to type a new one), or on its first list. */
  #focusScore: "name" | "list" | null = null;
  /** After a render: put focus on this list (the tab's Edit in Builder). */
  #focusList: ListId | null = null;
  /** After a render: put focus here, if focus was lost (a closed Score's row, New score). */
  #focusSel: string | null = null;
  /** After Track info: if the next render has lost the row that had focus, the Library's list gets it. */
  #orList = false;
  /** The Library row whose name is being typed, and whether its field still waits for focus (after the list renders). */
  #renaming: LibTarget | null = null;
  #focusName = false;
  /** New folder or New playlist is being made: a second press waits for the first. */
  #making = false;
  /** A pointer button is down, and what waits for it to come up (a rename a click elsewhere ended). */
  #pointerDown = false;
  #afterPointer: (() => void) | null = null;
  /** After a keyboard move in a Score's list (its rows go by their place): the row and button to focus. */
  #moved: { list: ListId; index: number; action: string } | null = null;
  #scroll = new Map<string, number>();
  /** After a keyboard edit took a row away: the row of that list to focus instead, for the next moment. */
  #focusRow: { list: ListId; index: number; until: number } | null = null;
  #menu: { el: HTMLElement; anchor: HTMLElement } | null = null;
  #resize: { pointerId: number; x: number; width: number } | null = null;
  /** The Builder button's item in the sidebar's tab strip. */
  #tab: HTMLLIElement | null = null;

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
    const show = dockShows(sidebarNow());
    if ((!show || !this.state.open) && el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    el.classList.toggle("md-b-hidden", !show);
    if (show) this.applyWidth();
    this.syncButton(show);
  }

  /**
   * The Builder button: our own item at the foot of the sidebar's tab icons, after Foundry's collapse button. It's put
   * back after the sidebar renders its tabs again, and there is only ever one. It shows with the Playlists tab, lit
   * while the drawer is open.
   */
  syncButton(shows = dockShows(sidebarNow())): void {
    const menu = document.querySelector("#sidebar-tabs > menu");
    if (!menu) return;
    let li = this.#tab;
    if (!li) {
      li = this.#tab = document.createElement("li");
      li.className = TAB_CLASS;
      li.innerHTML = `<button type="button" class="ui-control plain icon fa-solid ${BUILDER_ICON}" aria-label="Builder" aria-controls="music-deck-builder"></button>`;
      li.querySelector("button")!.addEventListener("click", (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
        guard(this.pressButton());
      });
    }
    for (const other of document.querySelectorAll(`li.${TAB_CLASS}`)) if (other !== li) other.remove();
    if (li.parentElement !== menu || menu.lastElementChild !== li) menu.append(li);
    li.hidden = !buttonShows(sidebarNow());
    const on = shows && this.state.open;
    const button = li.querySelector<HTMLElement>("button")!;
    button.classList.toggle("active", on);
    button.setAttribute("aria-pressed", String(on));
    button.dataset.tooltip = on ? "Close the Builder" : "Open the Builder";
  }

  /** The Builder button was pressed: close the drawer that shows, or bring up the Music Deck tab and open it there. */
  async pressButton(): Promise<void> {
    const plan = builderButtonPlan(sidebarNow(), this.state.open);
    if (plan.close) return this.setOpen(false);
    if (plan.expand) ui.sidebar?.expand();
    if (plan.tab) ui.sidebar?.changeTab("playlists", "primary");
    if (plan.deckView) await ui.playlists?.setClassic(false);
    this.setOpen(true);
    this.syncVisibility();
    // Into the drawer, as it opens: its first control.
    (this.element as HTMLElement | undefined)?.querySelector<HTMLElement>(".md-b-shut")?.focus({ preventScroll: true });
  }

  /** Focus back on the sidebar's Builder button (the drawer was closed from inside). */
  focusButton(): void {
    setTimeout(() => this.#tab?.querySelector<HTMLElement>("button")?.focus(), 0);
  }

  /** The room to the left of the sidebar, less the gap the drawer keeps from it. */
  room(): number {
    const left = document.getElementById("sidebar")?.getBoundingClientRect().left ?? window.innerWidth;
    return Math.max(0, left - BUILDER_GAP - 8);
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
    if (open) {
      // The content doesn't follow changes while the drawer is closed; it renders afresh as it opens.
      this.#pending.clear();
      this.applyWidth();
      this.scanIfNever();
      this.render({ parts: CONTENT_PARTS });
    }
    this.syncVisibility();
    Hooks.callAll(BUILDER_HOOK, open);
  }

  /**
   * Files in the Library, never scanned on this browser: scan Data/music/ now, as the tab does, and show what it
   * finds. Until then the Library says it is looking.
   */
  scanIfNever(): void {
    if (libraryScannedAt() || this.ui.source !== "files") return;
    guard(scanLibrary().then(() => this.render({ parts: ["library", "libraryList"] })));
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

  /**
   * Hold renders while a drag is on, so the row being dragged isn't replaced under it; they follow the drop. While
   * the open Score's name is being typed, the lists (which hold it) wait too, until the field is left; and so does
   * the Library's list while one of its rows is being renamed.
   */
  render(options: any = {}, _options?: any) {
    const score = this.typingName(), row = this.typingLibName();
    if (this.rendered && (this.#drag || score || row)) {
      const parts: string[] = options?.parts ?? CONTENT_PARTS;
      const held = this.#drag ? parts : parts.filter(p => (score && p === "lists") || (row && p === "libraryList"));
      for (const p of held) this.#pending.add(p);
      const rest = parts.filter(p => !held.includes(p));
      if (!rest.length) return this;
      options = { ...options, parts: rest };
    }
    return super.render(options, _options);
  }

  /** True while the open Score's name field has focus. */
  typingName(): boolean {
    return isName(document.activeElement) && !!(this.element as HTMLElement | undefined)?.contains(document.activeElement);
  }

  /** True while a Library row's name is being typed. */
  typingLibName(): boolean {
    return !!this.#renaming && isLibName(document.activeElement) && !!(this.element as HTMLElement | undefined)?.contains(document.activeElement);
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  async _preparePartContext(partId: string, context: any, options: any) {
    context = await super._preparePartContext(partId, context, options);
    switch (partId) {
      case "library": this.libraryAt(); return Object.assign(context, libraryContext(this.ui));
      case "libraryList": this.libraryAt(); return Object.assign(context, libraryListContext(this.ui));
      case "scores": return Object.assign(context, { scores: scoresContext(this.state.score) });
      case "lists": return Object.assign(context, { groups: listsContext(), scoreOpen: !!openScore() });
      // While the Builder is open its strip reads each step out, and the tab's doesn't.
      case "foot": return Object.assign(context, { hint: IDLE_HINT, ...historyContext(true) });
    }
    return context;
  }

  /** The shared partials (a queue row, the undo strip) are registered before anything renders with them. */
  async _preFirstRender(context: any, options: any) {
    await super._preFirstRender(context, options);
    await partialsLoaded();
  }

  async _onFirstRender(context: any, options: any) {
    await super._onFirstRender(context, options);
    const el: HTMLElement = this.element;
    el.classList.toggle("collapsed", !this.state.open);
    el.setAttribute("aria-label", "Music Deck Builder");
    // A click on a part that takes no focus puts it on the Builder, so ⌘Z still reaches its undo.
    el.tabIndex = -1;
    this.syncVisibility();
    this.bindKeys(el);
    this.bindDrag(el);
    this.bindResize(el);
    bindLibrary(this, el);
    this.bindScoreName(el);
    this.bindLibName(el);
  }

  async _preRender(context: any, options: any) {
    await super._preRender(context, options);
    const el: HTMLElement | undefined = this.element;
    if (!el) return;
    const active = document.activeElement as HTMLInputElement | null;
    this.#focus = active && active !== el && el.contains(active)
      ? {
        key: focusKey(active), start: active.selectionStart ?? null, end: active.selectionEnd ?? null,
        // A name being typed survives a render that came from elsewhere.
        ...(active.name === "mdb-score-name" ? { value: active.value } : {}),
      }
      : null;
    this.#scroll.clear();
    for (const box of el.querySelectorAll<HTMLElement>("[data-scroll]")) this.#scroll.set(box.dataset.scroll!, box.scrollTop);
  }

  _preSyncPartState(partId: string, fresh: HTMLElement, old: HTMLElement, state: any) {
    super._preSyncPartState(partId, fresh, old, state);
    keepSearch(this.ui.query, fresh, old, state);
  }

  _syncPartState(partId: string, fresh: HTMLElement, old: HTMLElement, state: any) {
    super._syncPartState(partId, fresh, old, state);
    keepCaret(state);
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
    this.restoreFocus(el, options?.parts ?? CONTENT_PARTS);
  }

  /** Give focus back to the control that had it before the render, or, after a row went, to its neighbour. */
  restoreFocus(el: HTMLElement, parts: string[] = CONTENT_PARTS): void {
    const lost = !document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected;
    const want = this.#focus;
    this.#focus = null;
    const orList = this.#orList && parts.includes("libraryList");
    if (orList) this.#orList = false;
    // A Library row to rename: its field, with the name selected to type over.
    if (this.#focusName && parts.includes("libraryList")) {
      this.#focusName = false;
      const input = el.querySelector<HTMLInputElement>("input[name=mdb-lib-name]");
      input?.focus();
      if (input && document.activeElement === input) return void input.select();
      // Its row isn't on screen (it's past the rows shown), or the drawer is hidden and the field can't take focus:
      // nothing to type in, so the row is a row again.
      this.#renaming = null;
      this.ui.renaming = undefined;
      if (input) this.refresh(["libraryList"]);
    }
    if (this.#focusScore && this.focusOpenScore(el, this.#focusScore)) {
      this.#focusScore = null;
      return;
    }
    const list = this.#focusList && el.querySelector<HTMLElement>(`.md-b-list[data-list="${this.#focusList}"]`);
    if (list) {
      this.#focusList = null;
      const target = list.querySelector<HTMLElement>(".md-b-row [data-action=mdbRowMenu]") ?? list.querySelector<HTMLElement>(".md-b-rows");
      target?.focus({ preventScroll: true });
      list.scrollIntoView({ block: "nearest" });
      return;
    }
    const sel = this.#focusSel;
    this.#focusSel = null;
    // A Library row that is no longer listed (renamed out of a search, say): the list itself.
    const there = sel && lost ? el.querySelector<HTMLElement>(sel) ?? (sel.startsWith(".md-lib") ? el.querySelector<HTMLElement>(LIB_LIST) : null) : null;
    if (there) return void there.focus({ preventScroll: true });
    const moved = this.#moved;
    if (moved && lost) {
      this.#moved = null;
      const row = el.querySelectorAll<HTMLElement>(`.md-b-list[data-list="${moved.list}"] .md-b-row`)[moved.index];
      const button = row?.querySelector<HTMLElement>(`[data-action=${moved.action}]:not(:disabled)`) ?? row?.querySelector<HTMLElement>("[data-action=mdbRowMenu]");
      if (button) return void button.focus({ preventScroll: true });
    }
    if (want && lost) {
      const same = [...el.querySelectorAll<HTMLElement>("button, input, [tabindex]")].filter(x => focusKey(x) === want.key);
      // Move up on a row that is now the first is disabled: stay on the row, on its next button.
      const match = same.find(x => !(x as HTMLButtonElement).disabled)
        ?? same[0]?.closest(".md-b-row")?.querySelector<HTMLElement>(".md-hover button:not(:disabled)");
      if (match) {
        match.focus({ preventScroll: true });
        if (match instanceof HTMLInputElement && want.value !== undefined) match.value = want.value;
        if (match instanceof HTMLInputElement && want.start !== null) try { match.setSelectionRange(want.start, want.end); } catch { /* not a text field */ }
        return;
      }
    }
    if (orList && want && lost) return void el.querySelector<HTMLElement>(LIB_LIST)?.focus({ preventScroll: true });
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

  /**
   * Where the Library is, of Foundry's playlists. If that folder or playlist has gone (deleted here, by an undo or
   * in Foundry's sidebar), the Library is back at the top.
   */
  libraryAt(): string {
    if (this.ui.at && this.ui.source === "playlists" && !nodeFor(this.ui.at)) this.ui.at = "";
    return this.ui.at;
  }

  /* -------------------------------------------- */
  /*  Organising the Library                      */
  /* -------------------------------------------- */

  /** The Library row a control is on, as something to organise: a folder, a playlist, or a playlist's track. */
  libTargetOf(el: HTMLElement): LibTarget | null {
    const track = el.closest<HTMLElement>("[data-lib-sound]");
    if (track) return { type: "track", playlist: track.dataset.libPlaylist!, id: track.dataset.libSound! };
    return targetOfNode(el.closest<HTMLElement>("[data-node]")?.dataset.node ?? "");
  }

  /**
   * A Library row's ⋯ menu. Track info first. One of Foundry's playlists, folders or tracks: Rename, Move to and Delete (the Combat
   * playlist keeps its name and stays). A Files folder: make a playlist from it, as files can't be organised here.
   */
  libMenu(anchor: HTMLElement): void {
    const node = anchor.closest<HTMLElement>("[data-node]")?.dataset.node ?? "";
    const info = this.infoItem(anchor, node);
    if (node.startsWith("files:")) {
      return this.openMenu(anchor, [...info, { label: "Make a playlist from this folder", icon: menuIcon("fa-list"), run: () => playlistFromFolder(node) }]);
    }
    const target = this.libTargetOf(anchor);
    // A file: it can't be organised here, but it can have info.
    if (!target) return info.length ? this.openMenu(anchor, info) : undefined;
    const fixed = target.type === "playlist" && !!readWorld().playlists.find(p => p.id === target.id)?.combat;
    this.openMenu(anchor, [
      ...info,
      ...(fixed ? [] : [{ label: "Rename", icon: menuIcon("fa-pen"), run: () => this.startRename(target) }]),
      { label: "Move to…", icon: menuIcon("fa-right-to-bracket"), run: () => this.moveMenu(target) },
      ...(fixed ? [] : [{ label: "Delete", icon: menuIcon("fa-trash"), run: () => this.deleteAt(target) }]),
    ]);
  }

  /** Track info, for a row's track, or for every track in a playlist or folder. None when there's no file to describe. */
  infoItem(anchor: HTMLElement, node: string): MenuItem[] {
    const icon = menuIcon("fa-tags");
    const row = anchor.closest<HTMLElement>(".md-lib[data-path]");
    if (row) {
      const trackOf = (r: HTMLElement) => ({ path: r.dataset.path!, name: r.dataset.name ?? "", sound: r.dataset.libSound });
      if (!row.dataset.path) return [];
      const rows = [...(this.element as HTMLElement).querySelectorAll<HTMLElement>(`${LIB_LIST} .md-lib[data-path]:not(.md-lib-cue)`)];
      const list = rows.map(trackOf), at = rows.indexOf(row);
      return [{ label: "Track info…", icon, run: () => openTrackInfo([list[at]], { list, at, back: t => this.focusMenuOf(r => r.dataset.path === t.path && r.dataset.libSound === t.sound) }) }];
    }
    const tracks = uniqueTracks(tracksFor(node));
    if (!tracks.length) return [];
    return [{
      label: tracks.length > 1 ? `Track info for all ${tracks.length}…` : "Track info…", icon,
      run: () => openTrackInfo(tracks, { title: nodeFor(node)?.name, back: () => this.focusMenuOf(r => r.dataset.node === node) }),
    }];
  }

  /**
   * The Track info window has closed: focus goes back to the ⋯ of its row, unless it's somewhere else by now. When the
   * save took the row out of the filter or search, to the list: from the page itself, ⌘Z would be Foundry's own undo.
   */
  focusMenuOf(isRow: (row: HTMLElement) => boolean): void {
    if (document.activeElement && document.activeElement !== document.body) return;
    const rows = [...(this.element as HTMLElement).querySelectorAll<HTMLElement>(`${LIB_LIST} > li`)];
    const menu = rows.find(isRow)?.querySelector<HTMLElement>(LIB_MENU);
    // The row may be there only until the render the save asked for.
    this.#orList = !!menu;
    (menu ?? (this.element as HTMLElement).querySelector<HTMLElement>(LIB_LIST))?.focus({ preventScroll: true });
  }

  /** Where a row can go: a track to another playlist; a playlist or folder into a folder, or back to the top. */
  moveMenu(target: LibTarget): void {
    const anchor = (this.element as HTMLElement).querySelector<HTMLElement>(`${libRow(target)} ${LIB_MENU}`);
    const world = readWorld();
    const name = nameOf(world, target);
    if (!anchor || name === undefined) return void ui.notifications.warn(LIB_GONE);
    const places = moveTargets(world, target);
    if (!places.length) {
      return void ui.notifications.warn(target.type === "track"
        ? "Music Deck: there's no other playlist to move it to. Make one with New playlist."
        : "Music Deck: there's no folder to move it into. Make one with New folder.");
    }
    const glyph = menuIcon(target.type === "track" ? "fa-music" : "fa-folder");
    const heading = `Move “${name}” to`;
    this.openMenu(anchor, [
      { label: heading },
      ...places.map(place => ({ label: place.label, icon: place.id === null ? menuIcon("fa-arrow-turn-up") : glyph, run: () => this.moveTo(target, place.id) })),
    ], heading);
  }

  /** Move a row. It leaves the list you're looking at, so focus goes to the list. */
  async moveTo(target: LibTarget, dest: string | null): Promise<void> {
    if (await moveInLibrary(target, dest)) this.#focusSel = LIB_LIST;
  }

  async deleteAt(target: LibTarget): Promise<void> {
    if (await deleteFromLibrary(target)) this.#focusSel = LIB_LIST;
  }

  /** New folder or New playlist: made in the folder you're in, and opened straight into its name. */
  async newIn(what: "folder" | "playlist"): Promise<void> {
    if (this.ui.source !== "playlists" || this.#making) return;
    const at = targetOfNode(this.libraryAt());
    if (at?.type === "playlist") return;
    this.#making = true;
    const made = await newInLibrary(what, at?.id ?? null).finally(() => { this.#making = false; });
    if (!made) return;
    // A search or a filter would hide it.
    this.ui.query = "";
    this.ui.filter = noFilter();
    this.startRename(made, ["library", "libraryList"]);
  }

  /** Turn a Library row into a field to type its name in. */
  startRename(target: LibTarget, parts: string[] = ["libraryList"]): void {
    this.#renaming = target;
    this.ui.renaming = rowKey(target);
    this.#focusName = true;
    this.render({ parts });
  }

  /**
   * The name is typed: save it (Enter, or leaving the field) or leave the old one (Escape), and the row is a row
   * again. If the field still had focus, it goes to the row's ⋯ button.
   */
  endRename(input: HTMLInputElement, save: boolean): void {
    // The row the field is on is the one renamed, whatever was asked for since.
    const target = this.libTargetOf(input) ?? this.#renaming;
    if (!this.#renaming || !target) return;
    this.#renaming = null;
    this.ui.renaming = undefined;
    const name = input.value, changed = save && name !== input.dataset.saved;
    const done = () => {
      this.#focusSel = `${libRow(target)} ${LIB_MENU}`;
      this.#pending.delete("libraryList");
      this.render({ parts: ["libraryList"] });
    };
    const finish = () => (changed ? guard(renameInLibrary(target, name).finally(done)) : done());
    // A press on another row took the focus away. The list waits for the button to come up, or it would be
    // replaced under the press and the click lost.
    if (this.#pointerDown) this.#afterPointer = finish;
    else finish();
  }

  /**
   * A Library row's name is typed in place: Enter or leaving the field saves it, Escape keeps the old one. Both keys
   * stop here (in the capture phase), so Escape doesn't close the drawer.
   */
  bindLibName(el: HTMLElement): void {
    el.addEventListener("keydown", (e: KeyboardEvent) => {
      // Enter that picks a word while composing (Japanese, Chinese, Korean) isn't the name's Enter.
      if (!isLibName(e.target) || e.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
      e.preventDefault();
      e.stopPropagation();
      this.endRename(e.target, e.key === "Enter");
    }, true);
    el.addEventListener("focusout", (e: FocusEvent) => {
      if (isLibName(e.target)) this.endRename(e.target, true);
    });
    document.addEventListener("pointerdown", () => { this.#pointerDown = true; }, true);
    const up = () => {
      this.#pointerDown = false;
      const run = this.#afterPointer;
      this.#afterPointer = null;
      // After the click that follows the button coming up.
      if (run) setTimeout(run, 0);
    };
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
  }

  /* -------------------------------------------- */
  /*  Scores                                      */
  /* -------------------------------------------- */

  /**
   * Open a Score's lists (one at a time), or close them. Remembered on this browser. A Score just made may not be in
   * the setting yet here; if it never comes, scoresChanged closes it.
   */
  openScore(id: string | undefined, { focus }: { focus?: "name" | "list" } = {}): void {
    const score = id || undefined;
    this.closeMenu(false);
    const was = this.state.score;
    this.state = { ...this.state, score };
    saveState(this.state);
    setOpenScore(score);
    this.#focusScore = score ? focus ?? null : null;
    // Closing from inside the Score: focus goes to its row in the Scores, or to New score once it's gone.
    if (!score && (this.element as HTMLElement | undefined)?.querySelector(".md-b-group-score")?.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
      this.#focusSel = scoresOf().some(s => s.id === was) ? `.md-score[data-score-id="${was}"] .md-score-main` : ".md-b-new";
    }
    this.refresh(["scores", "lists"]);
    if (!this.state.open) return;
    clearTimeout(this.#timer);
    this.flush();
  }

  /** The Scores changed. If the open one is gone (deleted here, in the tab or by another GM), its lists close. */
  scoresChanged(): void {
    if (this.state.score && !openScoreOf(this.state, scoresOf().map(s => s.id))) {
      this.openScore(undefined);
      // If focus was on the deleted Score (its lists, or its row), it goes to New score.
      this.#focusSel ??= ".md-b-new";
      return;
    }
    this.refresh(["scores", "lists"]);
  }

  /** After a render: the open Score's name, selected to type over, or the first row (or list) of its Calm list. */
  focusOpenScore(el: HTMLElement, what: "name" | "list"): boolean {
    const group = el.querySelector<HTMLElement>(".md-b-group-score");
    if (!group) return false;
    if (what === "name") {
      const input = group.querySelector<HTMLInputElement>("input[name=mdb-score-name]");
      input?.focus({ preventScroll: true });
      input?.select();
      return !!input;
    }
    const target = group.querySelector<HTMLElement>(".md-b-row [data-action=mdbRowMenu]") ?? group.querySelector<HTMLElement>(".md-b-rows");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
    return !!target;
  }

  /** Put focus on a list (the tab's Edit in Builder): its first row, else the list. It happens as the lists render. */
  focusList(list: ListId): void {
    this.#focusList = list;
    this.render({ parts: ["lists"] });
  }

  /**
   * The open Score's name renames it in place: Enter or leaving the field saves it, Escape puts the old one back.
   * Both save directly (not on `change`), and the field isn't replaced while it has focus (render).
   */
  bindScoreName(el: HTMLElement): void {
    const save = (input: HTMLInputElement) => {
      const id = scoreIdOf(input);
      if (id && input.value !== input.dataset.saved) {
        input.dataset.saved = input.value;
        guard(rename(id, input.value));
      }
    };
    el.addEventListener("keydown", (e: KeyboardEvent) => {
      if (!isName(e.target)) return;
      const input = e.target;
      if (e.key === "Enter") {
        e.preventDefault();
        save(input);
        input.blur();
      } else if (e.key === "Escape") {
        // Keep the drawer open, and the old name.
        e.preventDefault();
        e.stopPropagation();
        input.value = input.dataset.saved = openScore()?.name ?? input.value;
        input.select();
      }
    }, true);
    el.addEventListener("focusin", (e: FocusEvent) => {
      if (isName(e.target)) e.target.dataset.saved ??= openScore()?.name ?? e.target.value;
    });
    el.addEventListener("focusout", (e: FocusEvent) => {
      if (!isName(e.target)) return;
      save(e.target);
      // The lists held back while the name was typed render now.
      setTimeout(() => this.flush(), 0);
    });
  }

  /** A Score's ⋯ menu: open or close it, rename, duplicate, update from a deck, delete. */
  scoreMenu(anchor: HTMLElement): void {
    const id = scoreIdOf(anchor);
    if (!id) return;
    const open = this.state.score === id;
    const actions = scoreActions(id, {
      edit: open
        ? { label: "Close", icon: '<i class="fa-solid fa-xmark" aria-hidden="true"></i>', run: () => this.openScore(undefined) }
        : { label: "Edit", icon: `<i class="fa-solid ${BUILDER_ICON}" aria-hidden="true"></i>`, run: () => this.openScore(id, { focus: "list" }) },
      rename: () => this.openScore(id, { focus: "name" }),
    });
    this.openMenu(anchor, actions);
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
        this.focusButton();
        return;
      }
      // ⌘Z / Ctrl+Z (and ⇧ for redo), as in the tab; not in the search field, which has its own.
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "z") return;
      if ((e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
      e.preventDefault();
      e.stopPropagation();
      guard(undoOrRedoStep(e.shiftKey ? "redo" : "undo"));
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
      const rows = list ? listRows(list) : [];
      const index = rows.findIndex(r => r.id === row.dataset.soundId);
      if (!list || index < 0) return null;
      const r = rows[index];
      return { kind: "row", list, soundId: r.id, index, playing: r.playing, track: r.track };
    }
    const score = el.closest<HTMLElement>(".md-score[data-score-id]");
    if (score) {
      const s = scoresOf().find(x => x.id === score.dataset.scoreId);
      return s ? { kind: "score", id: s.id, name: s.name } : null;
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

  /** What a drop on `zone` would do: on a list, at the pointer; on Deck A's or B's heading, load a Score. */
  planFor(zone: HTMLElement, e: DragEvent): { list?: ListId; index: number; plan: DropPlan } | null {
    if (!this.#drag) return null;
    const deck = zone.dataset.loadDeck as DeckId | undefined;
    if (deck) return { index: 0, plan: deckDropPlan(this.#drag.payload, deck, deckNow(deck)) };
    const list = listOf(zone);
    if (!list || !listExists(list)) return null;
    const index = this.dropIndex(zone, e);
    const d = LIST_META[list].deck;
    const now = d === "A" || d === "B" ? deckNow(d) : "silent";
    return { list, index, plan: dropPlan(this.#drag.payload, list, index, e.altKey, listRows(list).length, now) };
  }

  bindDrag(el: HTMLElement): void {
    const zoneOf = (e: Event) => (e.target as HTMLElement).closest?.<HTMLElement>(".md-b-list[data-list], [data-load-deck]") ?? null;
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
      if (verb === "none" && !at.list) {
        // A deck's heading takes only a Score.
        this.showDrop(null, 0, "none");
        this.setHint(dragHint(this.#drag.payload, null));
        return;
      }
      e.preventDefault();
      e.dataTransfer.dropEffect = dropEffectOf(verb);
      this.showDrop(zone, at.index, verb, at.plan);
      this.setHint(dragHint(this.#drag.payload, at.plan, at.list, at.list && labelOf(at.list)));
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
      if (!zone || !drag || !at) return;
      e.preventDefault();
      // Focus goes to the list that took the drop (a loaded Score: its deck's first list), so ⌘Z undoes it. Each
      // render after keeps it there (restoreFocus).
      const rows = (at.list ? zone : zone.closest(".md-b-group"))?.querySelector<HTMLElement>(".md-b-rows");
      if (mayTakeFocus(document.activeElement)) (rows ?? el).focus({ preventScroll: true });
      this.endDrag();
      guard(this.apply(at.plan, drag.payload));
    });
  }

  /** The insertion line: before row `index` of `zone`, or at its end; and the list's outline. A Score's load outlines the whole deck. */
  showDrop(zone: HTMLElement | null, index: number, verb: string, plan?: DropPlan): void {
    for (const x of this.element.querySelectorAll(".drop-before, .drop-end, .is-target")) x.classList.remove("drop-before", "drop-end", "is-target");
    if (!zone || verb === "none" || verb === "refuse") return;
    if (plan?.kind === "load") {
      this.element.querySelector(`.md-b-group[data-group="${plan.deck}"]`)?.classList.add("is-target");
      return;
    }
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

  /** Carry out a drop (or a menu's move, copy, add or load): list-actions.ts writes it and records it for Undo. */
  async apply(plan: DropPlan, payload: DragPayload): Promise<void> {
    await applyPlan(plan, payload);
  }

  /** Add (from the Library) to a list's end, from a menu. */
  addMenu(anchor: HTMLElement): void {
    const payload = this.payloadOf(anchor);
    if (!payload) return;
    this.openMenu(anchor, [
      { label: payload.kind === "tracks" && payload.tracks.length !== 1 ? `Add ${payload.tracks.length} tracks to` : "Add to" },
      ...LIST_IDS.filter(listExists).map(id => ({
        label: menuLabel(id),
        icon: listIcon(id),
        run: () => { const size = listRows(id).length; return this.apply(dropPlan(payload, id, size, false, size), payload); },
      })),
    ]);
  }

  /** A row's Move to and Copy to menu: every other list. */
  rowMenu(anchor: HTMLElement): void {
    const payload = this.payloadOf(anchor);
    if (payload?.kind !== "row") return;
    const others = LIST_IDS.filter(id => id !== payload.list && listExists(id));
    const item = (id: ListId, copy: boolean): MenuItem => ({
      label: menuLabel(id),
      icon: listIcon(id),
      run: () => {
        const size = listRows(id).length;
        if (!copy) this.#focusRow = { list: payload.list, index: payload.index, until: Date.now() + 2000 };
        return this.apply(dropPlan(payload, id, size, copy, size), payload);
      },
    });
    this.openMenu(anchor, [{ label: "Move to" }, ...others.map(id => item(id, false)), { label: "Copy to" }, ...others.map(id => item(id, true))]);
  }

  /** Move up or down one place. A Score's rows go by their place, so focus follows the row to its new one. */
  async step(t: HTMLElement, dir: -1 | 1): Promise<void> {
    const payload = this.payloadOf(t);
    if (payload?.kind !== "row") return;
    const to = stepIndex(payload.index, dir, listRows(payload.list).length);
    if (to === null || !activeGMOnly("change these lists")) return;
    if (isScoreList(payload.list)) this.#moved = { list: payload.list, index: to, action: dir < 0 ? "mdbUp" : "mdbDown" };
    await applyPlan({ kind: "reorder", list: payload.list, from: payload.index, to }, payload);
  }

  /** Remove a row, so Undo can put it back. A playing track can be removed, as in the Music tab: it stops. */
  async removeAt(t: HTMLElement): Promise<void> {
    const payload = this.payloadOf(t);
    if (payload?.kind !== "row") return;
    this.#focusRow = { list: payload.list, index: payload.index, until: Date.now() + 2000 };
    await removeFromList(payload.list, payload.soundId);
  }

  /**
   * Clear a list, after a confirm. A list with a track playing is left alone: stop it first. That's checked before
   * the confirm, and again as it's cleared (clearList), as a track may have started while the confirm was open.
   */
  async clear(t: HTMLElement): Promise<void> {
    const list = listOf(t);
    if (!list || !activeGMOnly("change these lists")) return;
    const rows = listRows(list);
    if (!rows.length) return;
    const label = labelOf(list);
    const refused = () => ui.notifications.warn(`Music Deck: ${playingOn(whereOf(list, label))}`);
    if (rows.some(r => r.playing)) return void refused();
    const n = `${rows.length} track${rows.length === 1 ? "" : "s"}`;
    const ok = await confirmDialog({
      title: "Clear list", yes: "Clear list", no: "Keep it", risky: true,
      content: `<p>Take all ${n} off ${foundry.utils.escapeHTML(label)}? Undo puts them back.</p>`,
    });
    if (!ok) return;
    let edit;
    try {
      edit = await clearList(list);
    } catch (err) {
      if (err instanceof StepRefused) return void refused();
      throw err;
    }
    if (!edit) return;
    history.push({ label, done: `Cleared ${n} from ${label}`, undone: `Put ${n} back on ${label}`, ...edit });
    (this.element as HTMLElement).querySelector<HTMLElement>(`.md-b-list[data-list="${list}"] .md-b-rows`)?.focus({ preventScroll: true });
  }

  /* -------------------------------------------- */
  /*  Menus                                       */
  /* -------------------------------------------- */

  /**
   * A small menu under a button: arrow keys move through it, Enter picks, Escape or a click elsewhere closes it and
   * gives focus back to the button. Items without `run` are headings. It's named after its button, or by `label`.
   */
  openMenu(anchor: HTMLElement, items: MenuItem[], label?: string): void {
    const reopen = this.#menu?.anchor === anchor;
    this.closeMenu(false);
    if (reopen) return;
    const el: HTMLElement = this.element;
    const menu = document.createElement("div");
    menu.className = "md-b-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", label ?? anchor.getAttribute("aria-label") ?? "Lists");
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
        guard(item.run!());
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

/** A list's icon: each queue's tension icon (the tab's queue switch has the same), the Battle deck's, the Combat playlist's. */
function listIcon(id: ListId): string {
  const icon = id === "combat" ? "fa-list" : id === "battle" ? "fa-khanda" : LIST_META[id].queue === "tense" ? "fa-eye" : "fa-feather";
  return `<i class="fa-solid ${icon}" aria-hidden="true"></i>`;
}

/** The lists pane: Deck A, Deck B, the open Score and Battle, each with its two lists. */
function listsContext() {
  const score = openScore();
  const group = (id: "A" | "B" | "score" | "battle", title: string, lists: ListId[]) => {
    const deck = id === "A" || id === "B" ? id : null;
    const loaded = deck && loadedScore(deck);
    return {
      id, title, css: id.toLowerCase(), letter: deck ?? "", lists: lists.map(listContext),
      loaded: (loaded && scoresOf().find(s => s.id === loaded)?.name) || "",
      ...(id === "score" && score ? { score: { id: score.id, name: score.name } } : {}),
    };
  };
  return [
    group("A", "Deck A", ["A:calm", "A:tense"]),
    group("B", "Deck B", ["B:calm", "B:tense"]),
    ...(score ? [group("score", score.name, ["score:calm", "score:tense"])] : []),
    group("battle", "Battle", ["battle", "combat"]),
  ];
}

function listContext(id: ListId) {
  const meta = LIST_META[id];
  const rows = listRows(id);
  const deck = meta.deck;
  // A and B: the queue the deck plays from now. The Battle deck: on while a battle is.
  const now = deck === "A" || deck === "B" ? activeQueue(deck) === meta.queue : deck === "battle" && inBattle();
  const count = rows.length;
  const label = labelOf(id);
  return {
    id,
    name: meta.name,
    label,
    deck: deck ?? (isScoreList(id) ? "score" : "combat"),
    tense: listLevel(id) === "tense",
    calm: listLevel(id) === "calm",
    icon: listIcon(id),
    missing: !listExists(id),
    count,
    countLabel: `${count} track${count === 1 ? "" : "s"}`,
    now,
    nowTip: deck === "battle" ? "A battle is on: the Battle deck plays" : `Deck ${deck} plays from this queue now`,
    inUse: id === "combat" && battleIsDefault(),
    empty: meta.empty,
    // A Score's rows don't know their length yet: the drawer fills it in from the file (data-path).
    rows: rows.map((r, i) => ({ ...rowContext(r, i, count), listLabel: label, durationPath: r.duration === undefined ? r.path : "" })),
  };
}
