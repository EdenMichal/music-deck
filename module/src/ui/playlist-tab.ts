/**
 * The redesigned Playlists sidebar tab. GMs get the Music Deck view; players and the
 * "Classic playlists view" toggle get core's parts. "Open big mixer" is core's renderPopout().
 */
import { DECKS, deckSound, endModeOf, playModeOf, playlistFor, trackName } from "../channels";
import type { QueueId } from "../deck-queues";
import { SCORES_HOOK } from "../score-deck";
import { LINK_HOOK, useDeckHere } from "../deck-client";
import { battleGain, channelGains, deckGains, type DeckId, type PlayDeck } from "../crossfader";
import * as decks from "../decks";
import { followsFolder, generalSource, setGeneralSource } from "../general";
import * as layers from "../layers";
import { addToBattle, battleIsDefault, battleSource, endBattle, inBattle, reloadBattle, setBattleSource, startBattle } from "../combat";
import { PREVIEW_HOOK, libraryScannedAt, scanLibrary, togglePreview } from "../library";
import { defaultSource, tracksFor } from "../library-sources";
import { MIX_HOOK, MODULE_ID, channelOf, getMix } from "../live-gain";
import * as mixer from "../mixer";
import { HEARING_HOOK, setPlayMode, type PlayMode } from "../players";
import * as scenes from "../scenes";
import { setTension } from "../tension";
import type { TensionLevel } from "../tension-level";
import { setTime, toggleFollow } from "../day-night";
import type { TimeOfDay } from "../time-of-day";
import { HISTORY_HOOK } from "../history";
import { activeGMOnly, guard, history, historyContext, loadVisibleDurations, partialsLoaded, undoOrRedoStep } from "./shared";
import { noFilter } from "../track-filter";
import { INFO_HOOK } from "../track-info-store";
import { FILTER_ACTIONS } from "./filter-actions";
import { bindLibrary, keepCaret, keepSearch, syncPreview } from "./library-view";
import { BUILDER_HOOK, builderOpen, openBuilder } from "./builder";
import { addToList, deckList, loadScoreOnto, menuLabel, noticeOf, removeFromList } from "./list-actions";
import { BUILDER_ICON, renameDialog, saveDeckDialog, scoreActions } from "./score-actions";
import { isListId, type ListId, type TrackIn } from "../builder-plan";
import { editScene } from "./scene-editor";
import { askPairName, askRename } from "./scene-group-dialogs";
import { dropMove, dropTarget, groupKey, stepped, steppedGroup, type DropBlock, type DropMove, type DropTarget, type Dragged } from "../scene-groups";
import { openTrackEditor } from "./track-editor";
import { getSheet } from "../cue-sheets";
import { mayTakeFocus } from "./focus";
import { keepLast, partFix } from "./part-order";
import { CUE_PLAYING_HOOK, cueOf } from "../cue-player";
import {
  GENERAL_FOLD, ambientContext, ambientTargetOf, battleSummary, deckCard, saveSceneFolds, savedSceneFolds, decksSummary, fadeTarget, saveFolds, savedFolds, volumesSummary, type Fold, libraryContext, libraryListContext, musicContext, nowContext, saveSource, savedSource, sfxContext,
  positionStatus, queueCurrent, forgetGroupFold, saveSceneView, saveSectionFolds, savedSectionFolds, sectionFold, seekFraction, seekState, stepSeek, type SceneView, type UiState, type View,
} from "./view-model";

const T = (name: string) => `modules/${MODULE_ID}/templates/${name}.hbs`;
const CLASSIC_SETTING = "classicView";
/** What a dragged sound scene or scene group carries: its id or its key. Its own type, so nothing else in Foundry takes the drop for its own. */
const SCENE_DRAG_MIME = "application/x-music-deck-scene";

const MD_PARTS = {
  now: { template: T("now"), scrollable: [""] },
  tabs: { template: T("tabs") },
  music: { template: T("music"), scrollable: [""] },
  ambient: { template: T("ambient"), scrollable: [""] },
  sfx: { template: T("sfx"), scrollable: [""] },
  library: { template: T("library"), scrollable: [".md-filter-panel"] },
  libraryList: { template: T("library-list"), scrollable: [""] },
  footer: { template: T("footer") },
};
/** Each tab's icon matches its channel's icon in the level strips (Library has none). */
const VIEW_ICONS: Record<View, string> = { music: "fa-music", ambient: "fa-cloud-rain", sfx: "fa-bell", library: "fa-folder-open" };
const VIEW_PARTS: Record<View, string[]> = {
  music: ["music"], ambient: ["ambient"], sfx: ["sfx"], library: ["library", "libraryList"],
};

type Handler = (this: any, event: Event, target: HTMLElement) => unknown;
/** An action handler. Foundry doesn't wait for what it returns, so a failure is caught and told (shared.ts guard). */
const act = (fn: (app: any, target: HTMLElement, event: Event) => unknown): Handler =>
  function (this: any, event, target) { guard(fn(this, target, event)); };
const deckOf = (t: HTMLElement) => t.closest<HTMLElement>("[data-deck]")!.dataset.deck as PlayDeck;
/** A/B only, for what the Battle deck doesn't have (Cue on the other deck, the queue tabs). */
const abDeckOf = (t: HTMLElement): DeckId | null => { const d = deckOf(t); return d === "battle" ? null : d; };
const soundOf = (t: HTMLElement) => t.closest<HTMLElement>("[data-sound-id]")!.dataset.soundId!;
const pathOf = (t: HTMLElement) => t.closest<HTMLElement>("[data-path]")!.dataset.path!;
const sceneOf = (t: HTMLElement) => t.closest<HTMLElement>("[data-scene-id]")!.dataset.sceneId!;
const nodeOf = (t: HTMLElement) => t.closest<HTMLElement>("[data-node]")!.dataset.node!;
/** Open the track editor for a queue row (its sound's file) or a Library row (its path). */
function editCues(t: HTMLElement): void {
  const id = t.closest<HTMLElement>("[data-sound-id]")?.dataset.soundId;
  // A deck card, queue row (either queue), ambient layer or SFX pad knows its sound; a Library row knows its path.
  const sound = id && game.playlists.find((p: any) => channelOf(p) && p.sounds.has(id))?.sounds.get(id);
  const path = sound ? sound.path : t.closest<HTMLElement>("[data-path]")?.dataset.path;
  if (path) openTrackEditor(path, trackName(path));
}

const cueIdOf = (t: HTMLElement) => t.closest<HTMLElement>("[data-cue]")!.dataset.cue!;

const nameOf = (t: HTMLElement) => t.closest<HTMLElement>("[data-name]")?.dataset.name;
const scoreOf = (t: HTMLElement) => t.closest<HTMLElement>("[data-score-id]")!.dataset.scoreId!;
/** The queue a Music tab queue row belongs to. */
const listOf = (t: HTMLElement): QueueId => (t.closest<HTMLElement>("[data-queue]")?.dataset.queue === "tense" ? "tense" : "calm");

export function registerTabSettings(): void {
  game.settings.register(MODULE_ID, "useClassicTab", {
    name: "Use classic Playlists tab",
    hint: "Turn off the Music Deck Playlists tab and use Foundry's own. The decks, Stream Deck and keybindings still work.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    requiresReload: true,
  });
  game.settings.register(MODULE_ID, CLASSIC_SETTING, { scope: "client", config: false, type: Boolean, default: false });
}

export function createTabClass(Base: any) {
  return class MusicDeckDirectory extends Base {
    static DEFAULT_OPTIONS = {
      classes: ["music-deck-tab"],
      renderUpdateKeys: ["flags", "volume"],
      actions: {
        mdView: act((app, t) => app.showView(t.dataset.view as View)),
        mdFold: act((app, t) => app.toggleFold(t.dataset.fold as Fold)),
        mdQueue: act((app, t) => { app.ui.queue = t.dataset.deck as DeckId; app.ui.list = undefined; app.render({ parts: ["music"] }); }),
        mdList: act((app, t) => { app.ui.list = t.dataset.list as QueueId; app.render({ parts: ["music"] }); }),
        mdScoreLoad: act((_app, t) => loadScoreOnto(scoreOf(t), t.dataset.deck as DeckId)),
        mdScoreSave: act((_app, t) => saveDeckDialog(t.dataset.deck as DeckId)),
        mdScoreEdit: act((_app, t) => openBuilder({ score: scoreOf(t) })),
        mdBuilderAt: act((_app, t) => { const list = t.dataset.list; openBuilder(isListId(list) ? { list } : {}); }),
        mdPanic: act(() => mixer.togglePanic()),
        mdTension: act((_app, t) => setTension(t.dataset.level as TensionLevel)),
        mdTime: act((_app, t) => setTime(t.dataset.time as TimeOfDay)),
        mdFollowMap: act(() => toggleFollow()),
        mdFade: act(() => mixer.autofade()),
        mdMute: act(() => mixer.toggleMute()),
        mdDeckPlay: act((_app, t) => deckPlay(deckOf(t))),
        mdDeckNext: act((_app, t) => decks.next(deckOf(t))),
        mdBattleBack: act(() => endBattle()),
        mdBattleReload: act(() => reloadBattle()),
        mdPlayNow: act((_app, t) => playNow(deckOf(t), soundOf(t))),
        mdCue: act((_app, t) => { const d = abDeckOf(t); return d && decks.cueOnOther(d, soundOf(t)); }),
        mdRemove: act((app, t) => removeQueueRow(app, deckList(deckOf(t), listOf(t)), soundOf(t))),
        mdEditCues: act((_app, t) => editCues(t)),
        mdNextPhase: act((_app, t) => decks.nextPhase(deckOf(t))),
        mdGoCue: act((_app, t, e) => decks.goToCue(deckOf(t), cueIdOf(t), (e as MouseEvent).shiftKey ? "now" : undefined)),
        mdLibCues: act((app, t) => { const path = pathOf(t); app.ui.openCues = app.ui.openCues === path ? undefined : path; app.render({ parts: ["libraryList"] }); }),
        mdLibAddCue: act((app, t) => libraryAdd(app, t.dataset.channel!, pathOf(t), nameOf(t), cueIdOf(t))),
        mdAmbToggle: act(() => layers.toggleAmbient()),
        mdAmbMute: act(() => mixer.toggleAmbientMute()),
        mdSfxMute: act(() => mixer.toggleSfxMute()),
        mdLayer: act((_app, t) => layers.toggleLayer(soundOf(t))),
        mdRemoveSound: act((app, t) => removeSound(app, t)),
        mdUndo: act((app) => undoOrRedo(app, "undo")),
        mdRedo: act((app) => undoOrRedo(app, "redo")),
        mdPad: act((_app, t) => layers.playPad(soundOf(t))),
        mdPreview: act((_app, t) => togglePreview(pathOf(t))),
        mdSource: act((app, t) => { app.ui.source = t.dataset.source; app.ui.at = ""; app.ui.query = ""; saveSource(app.ui.source); app.render({ parts: ["library", "libraryList"] }); }),
        mdCrumb: act((app, t) => app.openNode(t.dataset.node)),
        mdOpen: act((app, t) => app.openNode(nodeOf(t))),
        mdAddAll: act((_app, t) => addAll(t.dataset.deck as DeckId, nodeOf(t))),
        mdRandomPad: act((_app, t) => randomPad(nodeOf(t))),
        mdLibAdd: act((app, t) => libraryAdd(app, t.dataset.channel!, pathOf(t), nameOf(t))),
        mdRescan: act(async (app) => { await scanLibrary(); app.render({ parts: ["library", "libraryList"] }); }),
        mdGoLibrary: act((app) => app.showView("library")),
        mdClassic: act((app) => app.setClassic(true)),
        mdDeckView: act((app) => app.setClassic(false)),
        mdPopout: act((app) => app.renderPopout()),
        mdPairDeck: act(() => useDeckHere()),
        mdPlayMode: act((_app, t) => setPlayMode(t.dataset.mode as PlayMode)),
        mdDeckMode: act((_app, t) => toggleDeckMode(deckOf(t), t.dataset.mode!)),
        mdScene: act((_app, t, e) => ((e as MouseEvent).shiftKey ? scenes.stackScene(sceneOf(t)) : scenes.toggleScene(sceneOf(t)))),
        mdSceneFold: act((app, t) => app.toggleScene(sceneOf(t))),
        mdGeneralFold: act(app => app.toggleGeneral()),
        mdSceneView: act((app, t) => app.setSceneView(t.dataset.sceneView as SceneView)),
        mdGroupFold: act((app, t) => app.toggleSection(t.closest<HTMLElement>(".md-group"))),
        mdSceneAdd: act((app, t) => { app.ui.ambientTarget = sceneOf(t); return app.showView("library"); }),
        ...Object.fromEntries(Object.entries(FILTER_ACTIONS).map(([name, run]) => [name, act(run)])),
        mdSaveScene: act(() => editScene()),
        mdEditScene: act((_app, t) => editScene(sceneOf(t))),
      },
    };

    ui: UiState = { view: "music", queue: "A", query: "", source: savedSource() ?? defaultSource(), at: "", filter: noFilter() };
    #dragging = false;
    #pendingRender = false;
    #mixHook?: number;
    #linkHook?: number;
    #hearingHook?: number;
    #historyHook?: number;
    #builderHook?: number;
    #undoHadFocus = false;
    #cueHooks: [string, number][] = [];
    #ticker?: ReturnType<typeof setInterval>;
    /** The progress bar being dragged: its deck, track, pointer and length. */
    #scrub: { deck: PlayDeck; soundId: string; pointerId: number; duration: number } | null = null;
    /**
     * Where a deck's bar shows while it's dragged, stepped with the keys, or just let go: the periodic sync would
     * otherwise pull it back to where the track was until the seek has been heard. `until` is a Date.now() time.
     */
    #held = new Map<PlayDeck, { soundId: string; at: number; duration: number; until: number }>();
    #keyTimers = new Map<PlayDeck, ReturnType<typeof setTimeout>>();
    /** The deck whose bar had focus before a render, to give it back after. */
    #barFocus: PlayDeck | null = null;
    /** The sound scene or the group being dragged by its grip. */
    #sceneDrag: Dragged | null = null;
    /**
     * A scene or a group that was just moved, and for a scene which of its header's buttons takes focus once the list
     * is drawn again. A group is found by its key.
     */
    #sceneFocus: ({ scene: string; action: string } | { group: string }) & { until: number } | null = null;

    get deckView(): boolean {
      return game.user.isGM && !game.settings.get(MODULE_ID, CLASSIC_SETTING);
    }

    get title(): string {
      return this.isPopout && this.deckView ? "Music Deck" : super.title;
    }

    _configureRenderParts(options: any) {
      if (!this.deckView) return super._configureRenderParts(options);
      const parts: any = foundry.utils.deepClone(MD_PARTS);
      Object.values(parts).forEach((p: any) => (p.templates ??= []));
      return parts;
    }

    /** Hold re-renders while a slider is being dragged, so the drag isn't cut off. */
    render(options: any = {}, _options?: any) {
      if (this.#dragging && this.rendered && this.deckView) {
        this.#pendingRender = true;
        return this;
      }
      return super.render(options, _options);
    }

    async _preparePartContext(partId: string, context: any, options: any) {
      context = await super._preparePartContext(partId, context, options);
      if (!this.deckView) return context;
      const viewOf = (Object.keys(VIEW_PARTS) as View[]).find(v => VIEW_PARTS[v].includes(partId));
      const part = (() => {
        switch (partId) {
          case "now": return nowContext();
          case "tabs": return { folded: !!savedFolds().view, views: (["music", "ambient", "sfx", "library"] as View[]).map(id => ({ id, label: id === "sfx" ? "SFX" : id[0].toUpperCase() + id.slice(1), icon: VIEW_ICONS[id], active: id === this.ui.view })) };
          case "music": return musicContext(this.ui);
          case "ambient": return ambientContext();
          case "sfx": return sfxContext();
          case "library": return libraryContext(this.ui);
          case "libraryList": return libraryListContext(this.ui);
          case "footer": return historyContext(!builderOpen());
        }
      })();
      // The big mixer has no Builder (it docks on the sidebar), so it has no way into it.
      return Object.assign(context, part, { popout: this.isPopout, hidden: viewOf ? viewOf !== this.ui.view || !!savedFolds().view : false });
    }

    /** The shared partials (a queue row, the undo strip) are registered before anything renders with them. */
    async _preFirstRender(context: any, options: any) {
      await super._preFirstRender(context, options);
      await partialsLoaded();
    }

    async _onFirstRender(context: any, options: any) {
      await super._onFirstRender(context, options);
      bindLibrary(this, this.element);
      this.#mixHook = Hooks.on(MIX_HOOK, () => this.syncLive());
      this.#linkHook = Hooks.on(LINK_HOOK, () => this.deckView && this.render({ parts: ["now"] }));
      this.#hearingHook = Hooks.on(HEARING_HOOK, () => this.deckView && this.render({ parts: ["now"] }));
      this.#historyHook = Hooks.on(HISTORY_HOOK, () => this.deckView && this.render({ parts: ["footer"] }));
      this.#builderHook = Hooks.on(BUILDER_HOOK, (open: boolean) => {
        // One undo strip reads steps out: the Builder's while it's open.
        const what = this.element?.querySelector(".md-undo-what");
        if (open) what?.removeAttribute("aria-live");
        else what?.setAttribute("aria-live", "polite");
      });
      // ⌘Z / Ctrl+Z (and ⇧ for redo) while focus is in the tab. Stops here so Foundry's canvas undo doesn't also run.
      this.element.addEventListener("keydown", (e: KeyboardEvent) => {
        if (!this.deckView || !(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "z") return;
        if ((e.target as HTMLElement).closest("input:not([type=range]), textarea, [contenteditable]")) return;
        e.preventDefault();
        e.stopPropagation();
        undoOrRedo(this, e.shiftKey ? "redo" : "undo");
      });
      this.#ticker = setInterval(() => this.syncLive(), 1000);
      const menu = (selector: string, items: any[], onOpen?: (t: HTMLElement) => void) =>
        new foundry.applications.ux.ContextMenu.implementation(this.element, selector, items, { jQuery: false, fixed: true, onOpen });
      // A cue chip sits inside a deck card, so its menu is registered first and wins.
      menu(".md-cue[data-cue]", cueChipMenu());
      const queueItems: any[] = [];
      menu(".md-queue .md-row", queueItems, t => queueMenu(t, queueItems));
      menu(".md-deck[data-sound-id], .md-pad-wrap", [editCuesItem()]);
      menu(".md-lib[data-path]:not(.md-lib-cue)", tenseTrackMenu());
      menu(".md-score[data-score-id]", scoreMenu(this.isPopout));
      const layerItems: any[] = [];
      menu(".md-layer", layerItems, t => layerMenu(t, layerItems));
      this.#cueHooks = [
        [CUE_PLAYING_HOOK, Hooks.on(CUE_PLAYING_HOOK, () => this.deckView && this.render({ parts: ["now"] }))],
        ["musicDeck.cueSheets", Hooks.on("musicDeck.cueSheets", () => this.deckView && this.render({ parts: ["now", "music", "libraryList"] }))],
        [PREVIEW_HOOK, Hooks.on(PREVIEW_HOOK, () => syncPreview(this.element))],
        [INFO_HOOK, Hooks.on(INFO_HOOK, () => this.deckView && this.render({ parts: ["library", "libraryList"] }))],
        [SCORES_HOOK, Hooks.on(SCORES_HOOK, () => this.deckView && this.render({ parts: ["music"] }))],
        // The Follow map button reads the active map: another map became it, or its box was ticked or cleared.
        ["updateScene", Hooks.on("updateScene", (_map: any, changed: any) =>
          this.deckView && ("active" in (changed ?? {}) || changed?.flags?.[MODULE_ID]) && this.render({ parts: ["now"] }))],
      ];
      new foundry.applications.ux.ContextMenu.implementation(this.element, ".md-scene-group[data-scene-id] .md-scene-head", sceneMenu(this), { jQuery: false, fixed: true });
      new foundry.applications.ux.ContextMenu.implementation(this.element, ".md-group[data-group] > .md-group-head", groupMenu(this), { jQuery: false, fixed: true });
      new foundry.applications.ux.ContextMenu.implementation(this.element, ".md-lib-folder", battleMenu(), { jQuery: false, fixed: true });
    }

    _onClose(options: any) {
      super._onClose(options);
      Hooks.off(MIX_HOOK, this.#mixHook);
      Hooks.off(LINK_HOOK, this.#linkHook);
      Hooks.off(HEARING_HOOK, this.#hearingHook);
      Hooks.off(HISTORY_HOOK, this.#historyHook);
      Hooks.off(BUILDER_HOOK, this.#builderHook);
      for (const [h, id] of this.#cueHooks) Hooks.off(h, id);
      this.#cueHooks = [];
      clearInterval(this.#ticker);
    }

    async _preRender(context: any, options: any) {
      await super._preRender(context, options);
      this.#undoHadFocus = !!this.element?.querySelector(".md-undo")?.contains(document.activeElement);
      const bar = (document.activeElement as HTMLElement | null)?.closest?.<HTMLElement>(".md-bar");
      this.#barFocus = bar && this.element?.contains(bar) ? deckOf(bar) : null;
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
      // The big mixer holds its parts in the window's content, the sidebar tab right in its element.
      const content: HTMLElement = (this.hasFrame && el.querySelector<HTMLElement>(":scope > .window-content")) || el;
      // After a switch (classic ⇄ deck) the other view's parts linger and a shared part keeps its old place.
      const partEls = () => [...content.querySelectorAll<HTMLElement>(":scope > [data-application-part]")];
      // The deck view's parts go in its order. Foundry places the classic parts itself; only its footer goes last.
      const fix = partFix(
        partEls().map(c => c.dataset.applicationPart!), Object.keys(this._configureRenderParts(options)),
        this.deckView ? undefined : "footer",
      );
      for (const child of partEls()) if (fix.remove.includes(child.dataset.applicationPart!)) child.remove();
      for (const id of fix.order) {
        const part = content.querySelector<HTMLElement>(`:scope > [data-application-part="${id}"]`);
        if (part) content.append(part);
      }
      el.classList.toggle("md-deck-view", this.deckView);
      // A click on a part of the deck view that takes no focus puts it on the tab, so ⌘Z still reaches its undo.
      if (this.deckView && !el.hasAttribute("tabindex")) { el.tabIndex = -1; el.dataset.mdFocus = ""; }
      else if (!this.deckView && el.dataset.mdFocus !== undefined) { el.removeAttribute("tabindex"); delete el.dataset.mdFocus; }
      if (!this.deckView) {
        // The way back sits at the bottom, where the deck view has its own switch.
        if (game.user.isGM && !content.querySelector(":scope > .md-back")) {
          content.insertAdjacentHTML("beforeend", `<button type="button" class="md-back" data-action="mdDeckView"><i class="fa-solid fa-sliders" aria-hidden="true"></i> Music Deck view</button>`);
        }
        const back = content.querySelector(":scope > .md-back");
        if (back) keepLast(content, back);
        content.querySelector(":scope > .md-live")?.remove();
        return;
      }
      el.querySelector(".md-back")?.remove();
      // Where a moved scene's new place is read out. It sits beside the parts, so a render doesn't replace it.
      if (!content.querySelector(":scope > .md-live")) content.insertAdjacentHTML("afterbegin", `<div class="md-sr md-live" role="status" aria-live="polite"></div>`);
      this.bindSliders(el);
      this.bindScrub(el);
      this.bindQueueDrag(el);
      this.bindSceneOrder(el);
      // A remove re-renders the list and the footer, in either order, and later renders can replace the footer
      // again; each would drop focus to the page, where ⌘Z means Foundry's own undo. Keep it on Undo/Redo.
      const undoBtn = el.querySelector<HTMLElement>(".md-undo-btn:not(:disabled)") ?? el.querySelector<HTMLElement>(".md-redo-btn:not(:disabled)");
      const justActed = focusUndoIn?.app === this && Date.now() < focusUndoIn.until;
      if ((justActed || this.#undoHadFocus) && undoBtn) {
        const owner = document.activeElement;
        if (!owner || owner === document.body || el.contains(owner)) undoBtn.focus({ preventScroll: true });
      }
      loadVisibleDurations(el);
      this.syncLive();
      // A render replaces the bar you were stepping with the arrow keys; keep the keys on it.
      if (this.#barFocus && (!document.activeElement || document.activeElement === document.body)) {
        el.querySelector<HTMLElement>(`.md-deck[data-deck=${this.#barFocus}] .md-bar[tabindex]`)?.focus({ preventScroll: true });
      }
      this.#barFocus = null;
      // A moved scene's or group's header is drawn again in its new place; focus follows it there, unless it has gone
      // elsewhere.
      const moved = this.#sceneFocus;
      if (moved && Date.now() < moved.until) {
        const active = document.activeElement;
        if (!active || active === document.body || active === el || !active.isConnected) this.movedHeader(el, moved)?.focus();
      } else this.#sceneFocus = null;
    }

    /** The button that takes focus for a scene or a group that was just moved. */
    movedHeader(el: HTMLElement, moved: { scene: string; action: string } | { group: string }): HTMLElement | null {
      const foldOf = (group: HTMLElement | null | undefined) => group?.querySelector<HTMLElement>(":scope > .md-group-head .md-group-fold") ?? null;
      // A group's key is free text, so it is compared, never put in a selector.
      if ("group" in moved) return foldOf([...el.querySelectorAll<HTMLElement>(".md-group[data-group]")].find(g => g.dataset.group === moved.group));
      const scene = el.querySelector<HTMLElement>(`.md-scene-group[data-scene-id="${CSS.escape(moved.scene)}"]`);
      // A scene that went into a folded group isn't showing: its group's header stands in for it.
      const folded = scene?.closest<HTMLElement>(".md-group:not(.open)");
      return folded ? foldOf(folded) : scene?.querySelector<HTMLElement>(`.md-scene-head [data-action="${moved.action}"]`) ?? null;
    }

    /** Fold or unfold a section. Volumes and Decks fold in place; the tab's list needs its parts re-rendered. */
    toggleFold(fold: Fold) {
      const folds = savedFolds();
      folds[fold] = !folds[fold];
      saveFolds(folds);
      if (fold === "view") return this.render({ parts: ["tabs", ...Object.values(VIEW_PARTS).flat()] });
      const section = this.element.querySelector(`[data-fold-sec=${fold}]`);
      section?.classList.toggle("is-folded", folds[fold]);
      section?.querySelector(".md-fold")?.setAttribute("aria-expanded", String(!folds[fold]));
    }

    /** Open or close a scene in the Ambient tab, in place, and remember it on this browser. */
    toggleScene(id: string) {
      this.toggleGroup(this.element.querySelector(`.md-scene-group[data-scene-id="${id}"]`), id);
    }

    /** Open or close the Ambient tab's General section, like a scene. */
    toggleGeneral() {
      this.toggleGroup(this.element.querySelector(".md-scene-group[data-general]"), GENERAL_FOLD);
    }

    toggleGroup(group: HTMLElement | null, id: string) {
      if (!group) return;
      const open = !group.classList.contains("open");
      group.classList.toggle("open", open);
      group.querySelector(".md-scene-layers")?.toggleAttribute("hidden", !open);
      group.querySelector(".md-scene-fold")?.setAttribute("aria-expanded", String(open));
      saveSceneFolds({ ...savedSceneFolds(), [id]: open });
    }

    /** Open or close a group or a location in the Ambient tab, in place, and remember it on this browser. */
    toggleSection(section: HTMLElement | null) {
      if (!section?.dataset.fold) return;
      const open = !section.classList.contains("open");
      section.classList.toggle("open", open);
      section.querySelector(":scope > .md-group-body")?.toggleAttribute("hidden", !open);
      section.querySelector(":scope > .md-group-head .md-group-fold")?.setAttribute("aria-expanded", String(open));
      saveSectionFolds({ ...savedSectionFolds(), [section.dataset.fold]: open });
    }

    /**
     * List the scenes in My groups or By location, and remember it on this browser. The sidebar tab and the big
     * mixer share the choice, so both are drawn again.
     */
    async setSceneView(view: SceneView) {
      saveSceneView(view === "places" ? "places" : "groups");
      const tab = ui.playlists ?? this;
      for (const app of new Set([tab, tab.popout])) if (app !== this && app?.rendered && app.deckView) app.render({ parts: ["ambient"] });
      await this.render({ parts: ["ambient"] });
      // The switch was drawn again: focus stays on the view that was chosen.
      const active = document.activeElement;
      if (!active || active === document.body || active === this.element || !active.isConnected) {
        (this.element as HTMLElement).querySelector<HTMLElement>(".md-sview button.on")?.focus({ preventScroll: true });
      }
    }

    async showView(view: View) {
      this.ui.view = view;
      // Back in Ambient, ＋Amb goes back to adding to the scene that's on.
      if (view === "ambient") this.ui.ambientTarget = undefined;
      // Choosing a tab opens a folded list.
      const folds = savedFolds();
      if (folds.view) { folds.view = false; saveFolds(folds); }
      // First visit on this browser: build the index without making the GM press Rescan. It starts first, so the
      // Library says it is looking rather than that there is no music.
      const scan = view === "library" && !libraryScannedAt() ? scanLibrary() : undefined;
      await this.render({ parts: ["tabs", ...Object.values(VIEW_PARTS).flat()] });
      if (scan) {
        await scan;
        this.render({ parts: ["library", "libraryList"] });
      }
    }

    /** Library: open a folder or playlist (or go back up to one from the breadcrumb). */
    openNode(id: string) {
      this.ui.at = id;
      this.ui.query = "";
      return this.render({ parts: ["library", "libraryList"] });
    }

    async setClassic(classic: boolean) {
      await game.settings.set(MODULE_ID, CLASSIC_SETTING, classic);
      // The sidebar tab and the big mixer, wherever the switch was clicked. The big mixer stays an instance after
      // it's closed, so only one that's open re-renders, with its view's title.
      const tab = ui.playlists ?? this;
      for (const app of new Set([this, tab, tab.popout])) {
        if (app !== this && !app?.rendered) continue;
        app.render({ force: true, ...(app.isPopout ? { window: { title: app.title } } : {}) });
      }
    }

    /**
     * The open queue's playing row and "next" tag, kept in step with its deck. The queue part doesn't re-render
     * when a track starts, pauses or stops, so without this the tag can sit on the track that's playing.
     */
    syncQueue(el: HTMLElement) {
      const queue = el.querySelector<HTMLElement>(".md-queue[data-queue]");
      if (!queue) return;
      const info = queueCurrent(queue.dataset.deck as DeckId, listOf(queue));
      for (const row of queue.querySelectorAll<HTMLElement>(".md-row")) {
        const current = row.dataset.soundId === info.soundId;
        const playing = current && info.state === "playing";
        row.classList.toggle("current", current);
        if (row.classList.contains("playing") !== playing) {
          row.classList.toggle("playing", playing);
          // As the shared row (templates/parts/queue-row.hbs) has it.
          row.querySelector(".md-num")!.innerHTML = playing
            ? '<i class="fa-solid fa-volume-high" aria-hidden="true"></i><span class="md-sr">Playing:</span>'
            : String(Number(row.dataset.index) + 1);
        }
        for (const [cls, on] of [["md-next", current && info.state === "cued"], ["md-paused", current && info.state === "paused"]] as const) {
          const tag = row.querySelector(`.${cls}`);
          if (on && !tag) row.querySelector(".md-name")!.insertAdjacentHTML("beforeend", `<span class="${cls}">${cls === "md-next" ? "next" : "paused"}</span>`);
          else if (!on) tag?.remove();
        }
      }
    }

    bindSliders(el: HTMLElement) {
      const sliders: Record<string, (v: number, input: HTMLInputElement) => unknown> = {
        fader: v => mixer.setFader(v),
        musicVol: v => mixer.setMusicVol(v),
        battleVol: v => mixer.setBattleVol(v),
        ambientVol: v => mixer.setAmbientVol(v),
        sfxVol: v => mixer.setSfxVol(v),
        layer: (v, input) => layers.setLayerLevel(soundOf(input), v),
        scene: (v, input) => mixer.setSceneVol(sceneOf(input), v),
      };
      for (const input of el.querySelectorAll<HTMLInputElement>("input[data-slider]")) {
        const set = sliders[input.dataset.slider!];
        input.addEventListener("pointerdown", () => (this.#dragging = true));
        input.addEventListener("input", () => set(Number(input.value) / 100, input));
        // Volume tracks fill with their channel's colour up to the cap.
        input.style.setProperty("--md-fill", `${input.value}%`);
        input.addEventListener("input", () => input.style.setProperty("--md-fill", `${input.value}%`));
        input.addEventListener("change", () => this.endDrag());
        input.addEventListener("pointerup", () => this.endDrag());
      }
    }

    /**
     * Scrubbing: press on a deck's progress bar (or drag along it) to move the track there, committed on release;
     * the arrow keys step it 5 s at a time, Home and End go to the start and the end. Pointer capture keeps a drag
     * (mouse or touch) going off the bar. Every render calls this, partial ones too, but a bar is only replaced
     * when the Now part renders: bind each bar once.
     */
    bindScrub(el: HTMLElement) {
      for (const bar of el.querySelectorAll<HTMLElement>(".md-deck .md-bar:not([data-md-scrub])")) {
        bar.dataset.mdScrub = "";
        const deck = deckOf(bar);
        const card = bar.closest<HTMLElement>(".md-deck")!;
        const point = (e: PointerEvent) => {
          const scrub = this.#scrub;
          if (!scrub || scrub.pointerId !== e.pointerId || scrub.deck !== deck) return;
          const rect = bar.getBoundingClientRect();
          this.hold(deck, scrub.soundId, seekFraction(e.clientX, rect.left, rect.width) * scrub.duration, scrub.duration, Infinity);
          this.paintDeck(card, deck);
        };
        const finish = (e: PointerEvent, commit: boolean) => {
          const scrub = this.#scrub;
          if (!scrub || scrub.pointerId !== e.pointerId || scrub.deck !== deck) return;
          if (commit) point(e);
          this.#scrub = null;
          bar.classList.remove("is-scrubbing");
          if (bar.hasPointerCapture?.(e.pointerId)) bar.releasePointerCapture(e.pointerId);
          const held = this.#held.get(deck);
          if (commit && held) this.commitSeek(deck, held.soundId, held.at);
          else { this.#held.delete(deck); this.syncLive(); }
          this.endDrag();
        };
        bar.addEventListener("pointerdown", e => {
          const info = deckCard(deck);
          if (!e.isPrimary || e.button !== 0 || !info.seek.on || !info.soundId || this.#scrub) return;
          // No text selection or native drag; focus by hand, since that also stops the click from focusing it.
          e.preventDefault();
          bar.focus({ preventScroll: true });
          bar.setPointerCapture(e.pointerId);
          this.#scrub = { deck, soundId: info.soundId, pointerId: e.pointerId, duration: info.seek.duration };
          // Hold the tab's re-renders until the release, as for a slider, so the bar isn't replaced mid-drag.
          this.#dragging = true;
          bar.classList.add("is-scrubbing");
          point(e);
        });
        bar.addEventListener("pointermove", point);
        bar.addEventListener("pointerup", e => finish(e, true));
        bar.addEventListener("pointercancel", e => finish(e, false));
        bar.addEventListener("lostpointercapture", e => finish(e, false));
        bar.addEventListener("keydown", e => {
          const dir = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: -Infinity, End: Infinity } as Record<string, number>)[e.key];
          if (!dir || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
          // These keys are the slider's. Foundry's keybindings (canvas panning on the arrows) listen on the window,
          // so keep them from getting there; every other key still reaches them, focused bar or not.
          e.preventDefault();
          e.stopPropagation();
          const info = deckCard(deck);
          if (!info.seek.on || !info.soundId || this.#scrub) return;
          const held = this.#held.get(deck);
          const from = held && held.soundId === info.soundId ? held.at : info.seek.at;
          const to = Number.isFinite(dir) ? stepSeek(from, dir, info.seek.duration) : dir < 0 ? 0 : info.seek.duration;
          this.hold(deck, info.soundId, to, info.seek.duration, Infinity);
          this.paintDeck(card, deck);
          // Held keys repeat: send one seek once they rest.
          clearTimeout(this.#keyTimers.get(deck));
          this.#keyTimers.set(deck, setTimeout(() => {
            this.#keyTimers.delete(deck);
            const h = this.#held.get(deck);
            if (h) this.commitSeek(deck, h.soundId, h.at);
          }, 300));
        });
      }
    }

    hold(deck: PlayDeck, soundId: string, at: number, duration: number, until: number) {
      this.#held.set(deck, { soundId, at, duration, until });
    }

    /** Send the seek, keeping the bar where it was let go until the jump has had time to be heard here. */
    commitSeek(deck: PlayDeck, soundId: string, at: number) {
      const held = this.#held.get(deck);
      if (held) held.until = Infinity;
      decks.seek(deck, at, soundId).then(ok => {
        const h = this.#held.get(deck);
        if (h?.at !== at) return;
        if (ok) h.until = Date.now() + 400;
        else this.#held.delete(deck);
        this.syncLive();
      }, err => {
        console.warn("Music Deck | seek failed", err);
        this.#held.delete(deck);
        this.syncLive();
      });
    }

    /** A deck card's bar and readout: from its track, or from where it's being moved to. */
    paintDeck(card: HTMLElement, deck: PlayDeck, info = deckCard(deck)) {
      const bar = card.querySelector<HTMLElement>(".md-bar");
      if (!bar) return;
      let held = this.#held.get(deck);
      if (held && (held.soundId !== info.soundId || held.until < Date.now())) {
        this.#held.delete(deck);
        held = undefined;
      }
      const seek = held ? seekState(true, held.at, held.duration) : info.seek;
      const progress = held ? (held.at / held.duration) * 100 : info.progress;
      bar.classList.toggle("is-held", !!held);
      bar.querySelector<HTMLElement>("i")!.style.width = `${Math.min(100, progress)}%`;
      bar.setAttribute("aria-valuemax", String(seek.max));
      bar.setAttribute("aria-valuenow", String(seek.now));
      bar.setAttribute("aria-valuetext", seek.text);
      if (seek.on) {
        bar.tabIndex = 0;
        bar.removeAttribute("aria-disabled");
      } else {
        bar.removeAttribute("tabindex");
        bar.setAttribute("aria-disabled", "true");
      }
      card.querySelector(".md-status")!.textContent = held ? positionStatus(info.playing, held.at, held.duration) : info.status;
    }

    endDrag() {
      this.#dragging = false;
      if (!this.#pendingRender) return;
      this.#pendingRender = false;
      this.render();
    }

    bindQueueDrag(el: HTMLElement) {
      const rows = [...el.querySelectorAll<HTMLElement>(".md-row[draggable]")];
      // Each queue (Deck A/B's Calm or Tense queue in the Music tab, the Battle deck) reorders within itself; a drop
      // on another list is ignored.
      for (const row of rows) {
        const deck = deckOf(row);
        const list = deck === "battle" ? undefined : listOf(row);
        row.addEventListener("dragstart", e => {
          e.dataTransfer!.setData("text/plain", `${deck}:${row.dataset.index}`);
          row.classList.add("dragging");
        });
        row.addEventListener("dragend", () => row.classList.remove("dragging"));
        row.addEventListener("dragover", e => e.preventDefault());
        row.addEventListener("drop", e => {
          e.preventDefault();
          const [fromDeck, index] = e.dataTransfer!.getData("text/plain").split(":");
          const from = Number(index);
          const to = Number(row.dataset.index);
          // The queue re-renders and its rows go; keep focus in the tab, so ⌘Z still reaches its undo.
          if (mayTakeFocus(document.activeElement)) el.focus({ preventScroll: true });
          if (fromDeck !== deck || !Number.isFinite(from) || from === to) return;
          // A queue is a music list: as every edit to one, it's the active GM's to change.
          if (activeGMOnly("change these lists")) guard(decks.moveTrack(deck, from, to, list ?? "calm"));
        });
      }
    }

    /**
     * Sound scenes in your own order and groups (My groups). Drag a scene or a group by its grip. A line shows the gap
     * it will land in, a dashed outline round a scene's header that the two become a group, and a dashed outline
     * round a group that the scene joins it. General stays last. Alt+Up and Alt+Down move the scene or the group whose
     * header has focus. Where a drag lands is worked out in scene-groups.ts (dropTarget, dropMove) from the boxes
     * read here. The listeners sit on the Ambient part, so they are bound once each time it is drawn.
     *
     * By location binds none of this: the scenes' locations decide that view's order.
     */
    bindSceneOrder(el: HTMLElement) {
      const view = el.querySelector<HTMLElement>(".md-ambient:not([data-md-order])");
      if (!view) return;
      view.dataset.mdOrder = "";
      if (view.dataset.sceneView !== "groups") return;
      const MARKS = ["drop-before", "drop-after", "drop-pair", "drop-join"];
      const clearMarks = () => { for (const m of view.querySelectorAll(MARKS.map(c => `.${c}`).join(", "))) m.classList.remove(...MARKS); };
      const span = (box: Element) => { const b = box.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; };
      const scenesIn = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>(".md-scene-group[data-scene-id]")];
      /** The list as it is drawn: each scene outside a group and each group, with the boxes a drop is read from. */
      const drawn = () => {
        const boxes = [...view.querySelectorAll<HTMLElement>(":scope > .md-scene-group[data-scene-id], :scope > .md-group[data-group]")];
        const blocks = boxes.map((box): DropBlock => (box.dataset.group === undefined
          ? { kind: "scene", id: box.dataset.sceneId!, box: span(box), head: span(box.querySelector(".md-scene-head")!) }
          : {
            kind: "group", key: box.dataset.group, open: box.classList.contains("open"), box: span(box), head: span(box.querySelector(".md-group-head")!),
            scenes: scenesIn(box).map(scene => ({ id: scene.dataset.sceneId!, box: span(scene) })),
          }));
        return { boxes, blocks };
      };
      /** Where a drag at this height would land and what that sends, or null when it would change nothing. */
      const landing = (e: DragEvent): { target: DropTarget; move: DropMove; boxes: HTMLElement[] } | null => {
        const drag = this.#sceneDrag!;
        const { boxes, blocks } = drawn();
        const target = dropTarget(e.clientY, blocks, drag);
        const move = target && dropMove(scenes.scenesOf(), blocks, drag, target);
        return target && move ? { target, move, boxes } : null;
      };
      const mark = ({ target, boxes }: { target: DropTarget; boxes: HTMLElement[] }) => {
        if (target.kind === "gap") {
          if (target.index < boxes.length) boxes[target.index].classList.add("drop-before");
          else boxes.at(-1)?.classList.add("drop-after");
        } else if (target.kind === "pair") {
          boxes.find(box => box.dataset.sceneId === target.with)?.classList.add("drop-pair");
        } else {
          const group = boxes.find(box => box.dataset.group === target.group);
          group?.classList.add("drop-join");
          // An open group also shows the gap the scene goes into. A folded one takes it as its last scene.
          const inside = group?.classList.contains("open") ? scenesIn(group) : [];
          if (target.before === null) inside.at(-1)?.classList.add("drop-after");
          else inside.find(scene => scene.dataset.sceneId === target.before)?.classList.add("drop-before");
        }
      };
      view.addEventListener("dragstart", e => {
        const grip = (e.target as HTMLElement).closest?.<HTMLElement>(".md-scene-grip, .md-group-grip");
        const box = grip?.classList.contains("md-group-grip")
          ? grip.closest<HTMLElement>(".md-group[data-group]") : grip?.closest<HTMLElement>(".md-scene-group[data-scene-id]");
        if (!grip || !box || !e.dataTransfer) return;
        ui.context?.close({ animate: false });
        this.#sceneDrag = box.dataset.group !== undefined ? { group: box.dataset.group } : { scene: box.dataset.sceneId! };
        e.dataTransfer.setData(SCENE_DRAG_MIME, box.dataset.group ?? box.dataset.sceneId!);
        e.dataTransfer.effectAllowed = "move";
        // Show the whole header under the pointer, not the grip alone.
        const head = box.querySelector<HTMLElement>(".md-group-head, .md-scene-head")!;
        const rect = head.getBoundingClientRect();
        e.dataTransfer.setDragImage(head, e.clientX - rect.left, e.clientY - rect.top);
        box.classList.add("dragging");
        // Hold the tab's re-renders until the drag ends, as for a slider, so the scenes aren't replaced under it.
        this.#dragging = true;
        // The drag can end anywhere, so listen for it on the document. The tab's own one: Foundry can move a window
        // into a browser window of its own, and a drag there never reaches the main document.
        box.ownerDocument.addEventListener("dragend", () => {
          this.#sceneDrag = null;
          box.classList.remove("dragging");
          clearMarks();
          this.endDrag();
        }, { once: true });
      });
      view.addEventListener("dragover", e => {
        if (!this.#sceneDrag || !e.dataTransfer?.types.includes(SCENE_DRAG_MIME)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        clearMarks();
        const land = landing(e);
        if (land) mark(land);
      });
      view.addEventListener("dragleave", e => {
        if (this.#sceneDrag && !view.contains(e.relatedTarget as Node | null)) clearMarks();
      });
      view.addEventListener("drop", e => {
        if (!this.#sceneDrag || !e.dataTransfer?.types.includes(SCENE_DRAG_MIME)) return;
        e.preventDefault();
        const land = landing(e);
        clearMarks();
        if (land) guard(this.dropScene(land.move, mayTakeFocus(document.activeElement)));
      });
      view.addEventListener("keydown", e => {
        const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
        if (!by || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const from = (e.target as HTMLElement).closest?.<HTMLElement>(".md-scene-group[data-scene-id] .md-scene-head [data-action], .md-group[data-group] > .md-group-head [data-action]");
        if (!from) return;
        // These keys are the scene's here. Foundry's keybindings listen on the window, so keep them from getting there.
        e.preventDefault();
        e.stopPropagation();
        const group = from.closest<HTMLElement>(".md-group-head")?.closest<HTMLElement>(".md-group[data-group]");
        if (group) this.stepGroup(group.dataset.groupName!, by);
        else this.stepScene(sceneOf(from), by, from.dataset.action!);
      });
    }

    /** What a drop does: move a scene, with the group it lands in, move a group, or ask for a name and pair two. */
    async dropScene(move: DropMove, focus: boolean) {
      if (move.do === "moveGroup") return this.moveGroup(move.group, () => scenes.moveGroup(move.group, move.before), focus);
      if (move.do === "place") return this.moveScene(move.id, () => scenes.moveScene(move.id, move.before, move.group), focus ? "mdSceneFold" : null);
      const name = await askPairName(move.id, move.with);
      if (name === null) return;
      if (!scenes.scenesOf().some(s => groupKey(s.group) === groupKey(name))) forgetGroupFold(name);
      await this.moveScene(move.id, () => scenes.groupScenes(move.id, move.with, name));
    }

    /**
     * Move a scene (a drop, Alt+Up or Alt+Down, its menu), then say where it sits now. `focus`: the button of its
     * header that takes focus once the list is drawn again (`null`: leave focus where it is).
     */
    async moveScene(id: string, move: () => Promise<void>, focus: string | null = "mdSceneFold") {
      if (focus) this.#sceneFocus = { scene: id, action: focus, until: Date.now() + 2000 };
      await move();
      const place = scenes.placeText(scenes.scenesOf(), id);
      if (place) this.announce(place);
    }

    /** Move a scene one step up or down. Where it can't go further nothing moves, and its place is read out again. */
    stepScene(id: string, by: -1 | 1, focus = "mdSceneFold") {
      guard(this.moveScene(id, () => scenes.nudgeScene(id, by), focus));
    }

    /** Move a whole group, or rename it to `as`, then say where it sits now. Focus follows its header. */
    async moveGroup(name: string, move: () => Promise<void>, focus = true, as = name) {
      if (focus) this.#sceneFocus = { group: groupKey(as), until: Date.now() + 2000 };
      await move();
      const place = scenes.groupPlaceText(scenes.scenesOf(), as);
      if (place) this.announce(place);
    }

    /** Move a group one step up or down, over its whole neighbour. */
    stepGroup(name: string, by: -1 | 1) {
      guard(this.moveGroup(name, () => scenes.nudgeGroup(name, by)));
    }

    /** Ask for a group's new name and give it. A folded group stays folded under its new name. */
    async renameGroup(name: string) {
      const to = await askRename(name);
      if (to === null) return;
      const folds = savedSectionFolds();
      const was = folds[sectionFold("groups", groupKey(name))];
      if (was !== undefined) saveSectionFolds({ ...folds, [sectionFold("groups", groupKey(to))]: was });
      await this.moveGroup(name, () => scenes.renameGroup(name, to), true, to);
    }

    /** Take a group away and leave its scenes where they are. Focus goes to the first of them. */
    async ungroup(name: string) {
      const key = groupKey(name);
      const members = scenes.scenesOf().filter(s => groupKey(s.group) === key);
      if (!members.length) return;
      this.#sceneFocus = { scene: members[0].id, action: "mdSceneFold", until: Date.now() + 2000 };
      await scenes.ungroup(name);
      forgetGroupFold(name);
      this.announce(`${name} ungrouped. Its ${members.length === 1 ? "scene stays where it is" : `${members.length} scenes stay where they are`}.`);
    }

    /** Read `text` out through the tab's polite live region. Cleared first, so the same words are read again. */
    announce(text: string) {
      const live = (this.element as HTMLElement | undefined)?.querySelector<HTMLElement>(".md-live");
      if (!live) return;
      live.textContent = "";
      setTimeout(() => { live.textContent = text; }, 50);
    }

    /** Update the fader, levels and progress in place: called on every mix change and once a second. */
    syncLive() {
      const el: HTMLElement | undefined = this.element;
      if (!this.rendered || !this.deckView || !el) return;
      const mix = getMix();
      // How much of each deck the fader lets through (1 = all of it), for the card's brightness.
      const presence = deckGains({ ...mix, musicVol: 1, muted: false });
      const setSlider = (name: string, value: number) => {
        const input = el.querySelector<HTMLInputElement>(`input[data-slider=${name}]`);
        if (input && !(this.#dragging && document.activeElement === input)) {
          input.value = String(Math.round(value * 100));
          input.style.setProperty("--md-fill", `${input.value}%`);
        }
        const label = el.querySelector(`[data-label=${name}]`);
        if (label) label.textContent = `${Math.round(value * 100)}%`;
      };
      setSlider("fader", mix.fader);
      setSlider("musicVol", mix.musicVol);
      setSlider("battleVol", mix.battleVol);
      setSlider("ambientVol", mix.ambientVol);
      setSlider("sfxVol", mix.sfxVol);
      // Each scene's level (v2.34): there are several, so they go by their scene.
      for (const input of el.querySelectorAll<HTMLInputElement>("input[data-slider=scene]")) {
        const value = Math.round((mix.sceneVols?.[sceneOf(input)] ?? 1) * 100);
        if (!(this.#dragging && document.activeElement === input)) {
          input.value = String(value);
          input.style.setProperty("--md-fill", `${value}%`);
        }
        const label = input.parentElement?.querySelector("[data-scene-label]");
        if (label) label.textContent = `${value}%`;
      }
      el.querySelector(".md-panic")?.classList.toggle("on", mix.panic);
      const panicLabel = el.querySelector(".md-panic-label");
      if (panicLabel) panicLabel.textContent = mix.panic ? "Bring back" : "Fade all";
      el.querySelector(".md-now")?.classList.toggle("is-panic", mix.panic);
      const panicNote = el.querySelector<HTMLElement>(".md-panic-note");
      if (panicNote) panicNote.hidden = !mix.panic;
      const battleSum = el.querySelector<HTMLElement>("[data-sum=battle]");
      if (battleSum) {
        const playing = playlistFor("battle")?.sounds.find((s: any) => s.playing);
        battleSum.textContent = battleSum.dataset.tooltip = battleSummary(inBattle(), playing?.name ?? null, playlistFor("battle")?.sounds.size ?? 0, mix.battleVol, mix.muted);
      }
      const volSum = el.querySelector<HTMLElement>("[data-sum=volumes]");
      if (volSum) volSum.textContent = volSum.dataset.tooltip = volumesSummary(mix);
      const fadeTo = el.querySelector(".md-fade-to");
      if (fadeTo) fadeTo.textContent = fadeTarget(mix.fader);
      for (const [action, muted] of [["mdMute", mix.muted], ["mdAmbMute", mix.ambientMuted], ["mdSfxMute", mix.sfxMuted]] as const) {
        const button = el.querySelector(`[data-action=${action}]`);
        button?.classList.toggle("on", muted);
        button?.setAttribute("aria-pressed", String(muted));
        button?.closest(".md-level")?.classList.toggle("is-muted", muted);
      }
      const battleIn = battleGain({ ...mix, battleVol: 1, muted: false });
      for (const deck of [...DECKS, "battle"] as const) {
        const card = el.querySelector<HTMLElement>(`.md-deck[data-deck=${deck}]`);
        if (!card) continue;
        const info = deckCard(deck);
        card.style.setProperty("--md-presence", String(0.4 + 0.6 * (deck === "battle" ? battleIn : presence[deck])));
        card.classList.toggle("off-air", !info.audible);
        card.dataset.state = info.state;
        card.querySelector(".md-state")!.className = `md-state fa-solid ${info.stateIcon}`;
        this.paintDeck(card, deck, info);
      }
      this.syncQueue(el);
      const deckSum = el.querySelector<HTMLElement>("[data-sum=decks]");
      if (deckSum) deckSum.textContent = deckSum.dataset.tooltip = decksSummary(DECKS.map(deckCard), mix.panic);
    }
  };
}

/**
 * ▶/⏸ on a deck card: a playing deck always pauses. A stopped deck plays if the fader has it on air, or fades
 * over to it if not. On air ignores the Music level, so at 0% the button still pauses and plays.
 */
async function deckPlay(deck: PlayDeck): Promise<void> {
  // The Battle deck comes in with combat or its own ▶, not the crossfader.
  if (deck === "battle") {
    if (!inBattle()) return startBattle();
    return deckCard(deck).playing ? decks.pause(deck) : decks.play(deck);
  }
  if (deckCard(deck).playing) return decks.pause(deck);
  const onAir = channelGains({ ...getMix(), musicVol: 1, muted: false, panic: false })[deck] > 0.001;
  if (!onAir) return mixer.fadeTo(deck);
  return decks.play(deck);
}

/** Play now: make it the deck's track and play it; if you can't hear that deck, fade over to it. */
async function playNow(deck: PlayDeck, soundId: string): Promise<void> {
  // The Battle deck: in a battle, switch track; outside one, bring it in on that track.
  if (deck === "battle") return startBattle({ pick: soundId });
  await decks.playTrack(deck, soundId);
  if (channelGains({ ...getMix(), muted: false, panic: false })[deck] <= 0.001) await mixer.fadeTo(deck);
}

/** The queue's Shuffle, Repeat and Repeat one toggles. Shuffle and Repeat one replace each other. */
async function toggleDeckMode(deck: PlayDeck, mode: string): Promise<void> {
  const play = playModeOf(deck);
  if (mode === "repeat") return decks.setEndMode(deck, endModeOf(deck) === "loop" ? "stop" : "loop");
  const target = mode === "shuffle" ? "shuffle" : "repeat";
  await decks.setPlayMode(deck, play === target ? "inOrder" : target);
}

async function libraryAdd(app: any, channel: string, path: string, name?: string, cue?: string): Promise<void> {
  if (channel === "combat") {
    // The Battle deck is a music list: as every edit to one, it's the active GM's to change.
    if (!activeGMOnly("change these lists")) return;
    const added = await addToBattle(path, name);
    if (added === "already") ui.notifications.info("Music Deck: that track is already on the Battle deck.");
    else if (added) {
      ui.notifications.info(battleIsDefault() ? "Music Deck: added to the Battle deck."
        : "Music Deck: added to the Battle deck. Your battle music is another folder, so the next shuffle drops it.");
    }
    return;
  }
  // ＋A and ＋B always fill the Calm queue; a Tense queue is filled from the right-click menu (tenseTrackMenu). As in
  // the Builder, Undo takes the track off again.
  if (channel === "A" || channel === "B") return addTracksTo(deckList(channel, "calm"), [{ path, name: name ?? trackName(path), ...(cue ? { cue } : {}) }]);
  if (channel === "ambient") return addLayer(app, path, name, cue);
  if (channel === "sfx") await layers.addToChannel(channel, path, name, undefined, cue);
  ui.notifications.info("Music Deck: added to SFX.");
}

/** Add tracks to the end of a list, undoably (list-actions.ts), and say so. */
async function addTracksTo(list: ListId, tracks: TrackIn[]): Promise<void> {
  if (!tracks.length) return void ui.notifications.warn("Music Deck: there are no tracks there to add.");
  const step = await addToList(list, tracks);
  if (step?.done) ui.notifications.info(noticeOf(step.done));
}

/** ＋Amb: a new ambient layer in the scene whose "Add a layer" was pressed, else the scene that's on, else General. */
async function addLayer(app: any, path: string, name?: string, cue?: string): Promise<void> {
  const target = ambientTargetOf(app.ui);
  const id = await layers.addToChannel("ambient", path, name, undefined, cue);
  if (!id) return;
  if (target) await scenes.adoptLayers(target.id, [id]);
  ui.notifications.info(`Music Deck: added to ${target ? `the ${target.name} scene` : "General ambience"}.`);
}

/** ＋A all and ＋B all on a folder or playlist (and its right-click menu for a Tense queue). */
function addAll(deck: DeckId, nodeId: string, queue: QueueId = "calm"): Promise<void> {
  return addTracksTo(deckList(deck, queue), tracksFor(nodeId).map(t => ({ path: t.path, name: t.name })));
}

/** Right-click on a Library track: add it to Deck A's or B's Tense queue. */
function tenseTrackMenu() {
  return (["A", "B"] as DeckId[]).map(deck => ({
    label: `Add to ${menuLabel(deckList(deck, "tense"))}`, icon: '<i class="fa-solid fa-eye"></i>',
    onClick: (_e: Event, t: HTMLElement) => addTracksTo(deckList(deck, "tense"), [{ path: pathOf(t), name: nameOf(t) ?? trackName(pathOf(t)) }]),
  }));
}

async function randomPad(nodeId: string): Promise<void> {
  const count = tracksFor(nodeId).length;
  if (!count) return void ui.notifications.warn("Music Deck: that folder has no sounds.");
  if (await layers.addRandomPad(nodeId)) ui.notifications.info(`Music Deck: added a random SFX pad (${count} sounds).`);
}

function battleMenu() {
  const isBattle = (t: HTMLElement) => battleSource() === nodeOf(t);
  const isGeneral = (t: HTMLElement) => generalSource() === nodeOf(t);
  return [
    ...(["A", "B"] as DeckId[]).map(deck => ({
      label: `Add all to ${menuLabel(deckList(deck, "tense"))}`, icon: '<i class="fa-solid fa-eye"></i>',
      onClick: (_e: Event, t: HTMLElement) => addAll(deck, nodeOf(t), "tense"),
    })),
    { label: "Use for general ambience", icon: '<i class="fa-solid fa-cloud-rain"></i>', visible: (t: HTMLElement) => !isGeneral(t), onClick: (_e: Event, t: HTMLElement) => setGeneralSource(nodeOf(t)) },
    { label: "Stop using for general ambience", icon: '<i class="fa-solid fa-xmark"></i>', visible: (t: HTMLElement) => isGeneral(t), onClick: () => setGeneralSource("") },
    { label: "Use for battle music", icon: '<i class="fa-solid fa-swords"></i>', visible: (t: HTMLElement) => !isBattle(t), onClick: (_e: Event, t: HTMLElement) => setBattleSource(nodeOf(t)) },
    { label: "Stop using for battle music", icon: '<i class="fa-solid fa-xmark"></i>', visible: (t: HTMLElement) => isBattle(t) && !battleIsDefault(), onClick: () => setBattleSource("") },
  ];
}

async function removeSound(app: unknown, target: HTMLElement): Promise<void> {
  const channel = target.closest<HTMLElement>("[data-channel]")!.dataset.channel as "ambient" | "sfx";
  await removeUndoably(app, channel, soundOf(target), channel === "sfx" ? "the SFX pads" : "Ambient");
}

/** Set by a remove, undo or redo: the tab whose Undo (or else Redo) should take focus over the next renders, if nothing else has it. */
let focusUndoIn: { app: unknown; until: number } | undefined;

/** Remove a track from a deck queue or the Battle deck, as the Builder does (list-actions.ts), so Undo can put it back. */
async function removeQueueRow(app: unknown, list: ListId, soundId: string): Promise<void> {
  if (await removeFromList(list, soundId)) keepFocus(app);
}

/**
 * Remove a sound from the ambient layers or the SFX pads, so Undo can put it back: same id (sound scenes and
 * Stream Deck keys keep pointing at it), same place in the list, and silent.
 */
async function removeUndoably(app: unknown, channel: "ambient" | "sfx", soundId: string, where: string): Promise<void> {
  const playlist = playlistFor(channel);
  const sound = playlist?.sounds.get(soundId);
  if (!sound) return;
  const data = { ...sound.toObject(), playing: false, pausedTime: null };
  const playlistId = playlist.id;
  await sound.delete();
  const playlistNow = () => {
    const p = game.playlists.get(playlistId);
    if (!p) throw new Error("its playlist is gone");
    return p;
  };
  history.push({
    label: `“${data.name}” from ${where}`,
    undo: () => playlistNow().createEmbeddedDocuments("PlaylistSound", [data], { keepId: true }),
    redo: async () => playlistNow().sounds.get(data._id)?.delete(),
  });
  // The remove button goes with its row. Once this tab's footer re-renders, focus its Undo so ⌘Z reaches
  // the tab rather than Foundry's own undo.
  keepFocus(app);
}

function keepFocus(app: unknown): void {
  focusUndoIn = { app, until: Date.now() + 2000 };
}

async function undoOrRedo(app: unknown, which: "undo" | "redo"): Promise<void> {
  if (!(which === "undo" ? history.nextUndo : history.nextRedo)) return;
  keepFocus(app);
  await undoOrRedoStep(which);
}

/** "Edit cues…", for any row or card that knows its sound or path. */
function editCuesItem() {
  return { label: "Edit cues…", icon: '<i class="fa-solid fa-scissors"></i>', onClick: (_e: Event, t: HTMLElement) => editCues(t) };
}

/** Right-click on a deck card's cue chip. */
function cueChipMenu() {
  return [
    { label: "Go now", icon: '<i class="fa-solid fa-bolt"></i>', onClick: (_e: Event, t: HTMLElement) => decks.goToCue(deckOf(t), cueIdOf(t), "now") },
    { label: "At the end of the loop", icon: '<i class="fa-solid fa-rotate"></i>', onClick: (_e: Event, t: HTMLElement) => decks.goToCue(deckOf(t), cueIdOf(t), "loopEnd") },
    { label: "Cue on the other deck and fade", icon: '<i class="fa-solid fa-right-left"></i>', onClick: (_e: Event, t: HTMLElement) => { const d = abDeckOf(t); return d && decks.cueOnOtherAndFade(d, cueIdOf(t)); } },
    editCuesItem(),
  ];
}

/** Right-click on a queue row: pick which cue it plays (built when the menu opens, from that track's cues). */
function queueMenu(row: HTMLElement, items: any[]): void {
  const deck = deckOf(row);
  // Either of the deck's queues: the Tense queue's rows have cues too.
  const sound = deckSound(deck, soundOf(row))?.sound;
  const sheet = getSheet(sound?.path);
  const current = sound && cueOf(sound);
  items.length = 0;
  for (const c of sheet?.cues ?? []) {
    items.push({
      label: `Cue: ${c.name}`, group: "cues",
      icon: `<i class="fa-solid ${c.id === current?.id ? "fa-circle-dot" : "fa-circle"}"></i>`,
      onClick: () => decks.setQueueCue(deck, sound.id, c.id),
    });
  }
  if (sheet?.cues.length) {
    items.push({ label: "Whole track", group: "cues", icon: `<i class="fa-solid ${current ? "fa-circle" : "fa-circle-dot"}"></i>`, onClick: () => decks.setQueueCue(deck, sound.id, null) });
  }
  items.push(editCuesItem());
}

/** Right-click on an ambient layer: edit its cues, or move it to another scene or out of its scene. */
function layerMenu(target: HTMLElement, items: any[]): void {
  items.length = 0;
  const id = soundOf(target);
  const owner = scenes.sceneOfLayer(id);
  // A General layer that follows the folder stays in General: a scene gets its own copy.
  const follows = followsFolder(playlistFor("ambient")?.sounds.get(id));
  for (const scene of scenes.scenesOf().filter(s => s.id !== owner?.id)) {
    items.push(follows
      ? { label: `Copy to ${scene.name}`, group: "move", icon: '<i class="fa-solid fa-copy"></i>', onClick: () => scenes.adoptLayers(scene.id, [id]) }
      : { label: `Move to ${scene.name}`, group: "move", icon: '<i class="fa-solid fa-arrow-right"></i>', onClick: () => scenes.moveLayer(id, scene.id) });
  }
  if (owner) items.push({ label: "Move to General", group: "move", icon: '<i class="fa-solid fa-cloud"></i>', onClick: () => scenes.moveLayer(id, null) });
  items.push(editCuesItem());
}

/** The scenes can be reordered and grouped where this header is: in My groups, and not in By location. */
const inOrder = (t: HTMLElement) => t.closest<HTMLElement>(".md-ambient")?.dataset.sceneView === "groups";

/**
 * Right-click on a sound scene's header. Move up and Move down show where there is somewhere to move to, and Remove
 * from group on a scene that is in one. By location shows none of the three: the locations decide its order.
 */
function sceneMenu(app: { stepScene(id: string, by: -1 | 1): void; moveScene(id: string, move: () => Promise<void>): Promise<void> }) {
  const scene = (t: HTMLElement) => scenes.scenesOf().find(s => s.id === sceneOf(t));
  const canStep = (t: HTMLElement, by: -1 | 1) => {
    const all = scenes.scenesOf();
    return inOrder(t) && stepped(all, sceneOf(t), by) !== all;
  };
  return [
    {
      label: "Edit…", icon: '<i class="fa-solid fa-pen"></i>',
      onClick: (_e: Event, t: HTMLElement) => editScene(sceneOf(t)),
    },
    {
      label: "Add the layers playing now", icon: '<i class="fa-solid fa-plus"></i>',
      onClick: (_e: Event, t: HTMLElement) => scenes.updateScene(sceneOf(t)),
    },
    {
      label: "Move up", icon: '<i class="fa-solid fa-arrow-up"></i>', visible: (t: HTMLElement) => canStep(t, -1),
      onClick: (_e: Event, t: HTMLElement) => app.stepScene(sceneOf(t), -1),
    },
    {
      label: "Move down", icon: '<i class="fa-solid fa-arrow-down"></i>', visible: (t: HTMLElement) => canStep(t, 1),
      onClick: (_e: Event, t: HTMLElement) => app.stepScene(sceneOf(t), 1),
    },
    {
      label: "Remove from group", icon: '<i class="fa-solid fa-arrow-right-from-bracket"></i>',
      visible: (t: HTMLElement) => inOrder(t) && !!scene(t)?.group,
      onClick: (_e: Event, t: HTMLElement) => { const id = sceneOf(t); guard(app.moveScene(id, () => scenes.setSceneGroup(id, null))); },
    },
    {
      label: "Delete", icon: '<i class="fa-solid fa-trash"></i>',
      onClick: async (_e: Event, t: HTMLElement) => {
        const s = scene(t);
        if (!s) return;
        const count = s.layers.filter(l => playlistFor("ambient")?.sounds.has(l.id)).length;
        const ok = await foundry.applications.api.DialogV2.confirm({
          window: { title: "Delete sound scene" },
          content: `<p>Delete <strong>${foundry.utils.escapeHTML(s.name)}</strong>${count ? ` and its ${count} layer${count === 1 ? "" : "s"}` : ""}? Stream Deck keys set to it will stop working.</p>`,
          rejectClose: false,
        });
        if (ok) await scenes.deleteScene(s.id);
      },
    },
  ];
}

/** Right-click on a group's header, in My groups. Move up and Move down show where there is somewhere to move to. */
function groupMenu(app: { renameGroup(name: string): Promise<void>; ungroup(name: string): Promise<void>; stepGroup(name: string, by: -1 | 1): void }) {
  // The group's name is free text. It is read from the page as data and never written into a label.
  const groupOf = (t: HTMLElement) => t.closest<HTMLElement>(".md-group[data-group]")!.dataset.groupName!;
  const canStep = (t: HTMLElement, by: -1 | 1) => {
    const all = scenes.scenesOf();
    return steppedGroup(all, groupOf(t), by) !== all;
  };
  return [
    { label: "Rename…", icon: '<i class="fa-solid fa-pen"></i>', onClick: (_e: Event, t: HTMLElement) => guard(app.renameGroup(groupOf(t))) },
    { label: "Ungroup", icon: '<i class="fa-solid fa-object-ungroup"></i>', onClick: (_e: Event, t: HTMLElement) => guard(app.ungroup(groupOf(t))) },
    {
      label: "Move up", icon: '<i class="fa-solid fa-arrow-up"></i>', visible: (t: HTMLElement) => canStep(t, -1),
      onClick: (_e: Event, t: HTMLElement) => app.stepGroup(groupOf(t), -1),
    },
    {
      label: "Move down", icon: '<i class="fa-solid fa-arrow-down"></i>', visible: (t: HTMLElement) => canStep(t, 1),
      onClick: (_e: Event, t: HTMLElement) => app.stepGroup(groupOf(t), 1),
    },
  ];
}

/** Right-click on a Score: edit it in the Builder, rename, duplicate, update from a deck, delete (score-actions.ts). */
function scoreMenu(popout: boolean) {
  const actionsFor = (id: string) => scoreActions(id, {
    edit: { label: "Edit in Builder", icon: `<i class="fa-solid ${BUILDER_ICON}"></i>`, run: () => openBuilder({ score: id }) },
    rename: () => renameDialog(id),
  });
  // ContextMenu takes its items once; each finds its action for the row it opened on. The big mixer has no Builder.
  return actionsFor("")
    .map((a, i) => ({ label: a.label, icon: a.icon, onClick: (_e: Event, t: HTMLElement) => actionsFor(scoreOf(t))[i].run() }))
    .filter((_item, i) => !(popout && i === 0));
}
