/**
 * The Track info window: a file's artist, source, moods and tags, for one track or for every track of a playlist or
 * folder at once. Opened from the ⋯ menu in the Builder's Library. A save is one step in the shared history.
 *
 * With many tracks, a field nobody touched changes nothing. A mood or tag that only some have says so until it's
 * pressed. Everything here is free text and is escaped. The window stays open, with what was typed, if a save fails.
 */
import { MODULE_ID } from "../live-gain";
import { PREVIEW_HOOK, previewingPath, togglePreview } from "../library";
import { SOURCE_MAX, TEXT_MAX, cleanText, infoKey, isNoEdit, same, summarize, type InfoEdit, type Share, type Summary, type Vocabulary } from "../track-info";
import { InfoError, infoFor, infoVocabulary, loadInfo, saveInfo } from "../track-info-store";
import { activeGMOnly, guard, history } from "./shared";

/** `sound` is its id when it's a playlist's: the same file can be in two. */
export interface InfoTrack { path: string; name: string; sound?: string }
type Pick = "moods" | "tags";
type Text = "artist" | "source";

const esc = (s: string) => foundry.utils.escapeHTML(s);
const PRESSED: Record<Share, string> = { all: "true", some: "mixed", none: "false" };
/** The most suggestions shown under a field. */
const SUGGESTIONS = 8;

/** Each file once, in order. A sound saved without a file has nothing to describe. */
export function uniqueTracks(tracks: readonly InfoTrack[]): InfoTrack[] {
  const seen = new Set<string>();
  return tracks.filter(t => {
    const key = infoKey(t.path);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** For Save and next: where the next other file is in the list, after the row at `at`. -1 when there is none. */
export function nextIn(list: readonly InfoTrack[], at: number): number {
  const key = infoKey(list[at]?.path);
  return key ? list.findIndex((t, i) => i > at && !!infoKey(t.path) && infoKey(t.path) !== key) : -1;
}

/** A mood or tag to switch on and off. `start` is how many of the tracks had it when the window opened. */
export function pickHtml(kind: Pick, value: string, share: Share, pressed = PRESSED[share]): string {
  return `<button type="button" class="md-ed-locchip md-info-pick" data-kind="${kind}" data-value="${esc(value)}" data-start="${share}" aria-pressed="${pressed}">${esc(value)}${
    share === "some" ? `<span class="md-info-some"> (some)</span>` : ""}</button>`;
}

function textHtml(field: Text, label: string, now: { value: string; varies: boolean }, id: string, focus: boolean): string {
  return `<div class="md-info-field"><label for="${id}-${field}">${label}</label>
    <div class="md-info-text"><input id="${id}-${field}" name="${field}" type="text" spellcheck="false" value="${esc(now.value)}"
      data-start="${esc(now.value)}"${now.varies ? ` placeholder="Varies"` : ""}${focus ? " autofocus" : ""}>${
      now.varies ? `<button type="button" class="md-info-clear" data-clear="${field}" aria-label="Clear the ${label.toLowerCase()} of all of them">Clear</button>` : ""}</div>
    ${field === "artist" ? `<div class="md-ed-locs" data-suggest="artist" role="group" aria-label="Artists in use" hidden></div>` : ""}</div>`;
}

function picksHtml(kind: Pick, label: string, add: string, picks: Summary[Pick]): string {
  return `<div class="md-info-field" role="group" aria-label="${label}"><span class="md-info-label" aria-hidden="true">${label}</span>
    <div class="md-ed-locs" data-picks="${kind}">${picks.map(p => pickHtml(kind, p.value, p.share)).join("")}</div>
    <input type="text" class="md-info-add" data-add="${kind}" placeholder="${add}, then Enter" aria-label="${add}">
    ${kind === "tags" ? `<div class="md-ed-locs" data-suggest="tags" role="group" aria-label="Tags in use" hidden></div>` : ""}</div>`;
}

/** `id` starts the ids of the fields: several windows can be open at once. */
export function infoHtml(title: string, count: number, now: Summary, id = "md-info"): string {
  return `<div class="md-info-head"><strong>${esc(title)}</strong>${count > 1 ? `<span>${count} tracks</span>`
      : `<button type="button" class="md-info-hear" aria-pressed="false"><i class="fa-solid fa-headphones" aria-hidden="true"></i> <span>Preview</span></button>`}</div>
    ${picksHtml("moods", "Mood", "Add a mood", now.moods)}
    ${textHtml("artist", "Artist", now.artist, id, true)}
    ${picksHtml("tags", "Tags", "Add a tag", now.tags)}
    ${textHtml("source", "Source", now.source, id, false)}
    <p class="hint">Source is a channel's name or a link. Anyone who can open your Foundry address can read track info, so keep private notes out of it.</p>`;
}

/** What the window's controls say, as readForm takes it from them. */
export interface InfoForm {
  artist: { start: string; value: string; cleared: boolean };
  source: { start: string; value: string; cleared: boolean };
  picks: { kind: Pick; value: string; start: Share; pressed: string }[];
}

/** The change to save. Only what differs from when the window opened is in it. */
export function editFrom(form: InfoForm): InfoEdit {
  const text = ({ start, value, cleared }: InfoForm[Text]): string | null | undefined => {
    const typed = cleanText(value) ?? "";
    if (typed !== start) return typed || null;
    return cleared && !typed ? null : undefined;
  };
  const picked = (kind: Pick, pressed: string) => form.picks.filter(p => p.kind === kind && p.pressed === pressed && PRESSED[p.start] !== pressed).map(p => p.value);
  const artist = text(form.artist), source = text(form.source);
  return {
    ...(artist !== undefined ? { artist } : {}), ...(source !== undefined ? { source } : {}),
    addMoods: picked("moods", "true"), removeMoods: picked("moods", "false"),
    addTags: picked("tags", "true"), removeTags: picked("tags", "false"),
  };
}

/** The values in use that go with what is typed: not what's typed in full, nor what's listed already. */
export function suggestionsFor(typed: string, known: readonly string[], listed: readonly string[] = []): string[] {
  const text = typed.trim().toLowerCase();
  if (!text) return [];
  return known.filter(v => v.toLowerCase().includes(text) && !same(v, text) && !listed.some(l => same(l, v))).slice(0, SUGGESTIONS);
}

const picksIn = (root: HTMLElement, kind?: Pick) => [...root.querySelectorAll<HTMLElement>(`.md-info-pick${kind ? `[data-kind=${kind}]` : ""}`)];

/**
 * Press the mood or tag typed in `input`: the one listed, or a new one beside them. One the tracks have that was
 * switched off and is typed again in other capitals is new too: that's how a spelling is corrected.
 */
function addTyped(root: HTMLElement, input: HTMLInputElement, value = input.value): void {
  const kind = input.dataset.add as Pick, text = cleanText(value);
  input.value = "";
  if (!text) return;
  const alike = picksIn(root, kind).filter(p => same(p.dataset.value!, text));
  const there = alike.find(p => p.dataset.value === text) ?? alike[0];
  const respelled = alike.length === 1 && there.dataset.value !== text && there.dataset.start !== "none" && there.getAttribute("aria-pressed") === "false";
  if (there && !respelled) there.setAttribute("aria-pressed", "true");
  else root.querySelector(`[data-picks=${kind}]`)!.insertAdjacentHTML("beforeend", pickHtml(kind, text, "none", "true"));
}

function readForm(root: HTMLElement): InfoForm {
  // A mood or tag typed but not entered counts: Save shouldn't lose it.
  for (const input of root.querySelectorAll<HTMLInputElement>("[data-add]")) addTyped(root, input);
  const text = (field: Text) => {
    const input = root.querySelector<HTMLInputElement>(`input[name=${field}]`)!;
    return { start: input.dataset.start ?? "", value: input.value, cleared: input.dataset.cleared === "true" };
  };
  return {
    artist: text("artist"), source: text("source"),
    picks: picksIn(root).map(p => ({ kind: p.dataset.kind as Pick, value: p.dataset.value!, start: p.dataset.start as Share, pressed: p.getAttribute("aria-pressed")! })),
  };
}

function wire(root: HTMLElement, known: Vocabulary): void {
  const artist = root.querySelector<HTMLInputElement>("input[name=artist]")!;
  const tag = root.querySelector<HTMLInputElement>("[data-add=tags]")!;
  // Set here because Foundry takes maxlength out of a dialog's HTML.
  for (const input of root.querySelectorAll<HTMLInputElement>("input")) input.maxLength = input.name === "source" ? SOURCE_MAX : TEXT_MAX;
  const suggest = (what: "artist" | "tags", values: string[]) => {
    const box = root.querySelector<HTMLElement>(`[data-suggest=${what}]`)!;
    box.innerHTML = values.map(v => `<button type="button" class="md-ed-locchip" data-use="${esc(v)}">${esc(v)}</button>`).join("");
    box.hidden = !values.length;
  };
  const refresh = () => {
    suggest("artist", artist.value === artist.dataset.start ? [] : suggestionsFor(artist.value, known.artists));
    suggest("tags", suggestionsFor(tag.value, known.tags, picksIn(root, "tags").map(p => p.dataset.value!)));
  };
  root.addEventListener("input", refresh);
  root.addEventListener("keydown", e => {
    const input = e.target as HTMLInputElement;
    if (e.key !== "Enter" || e.isComposing || !input.dataset?.add) return;
    // Enter here adds the mood or tag; it doesn't save the window.
    e.preventDefault();
    addTyped(root, input);
    refresh();
  });
  root.addEventListener("click", e => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!button) return;
    if (button.matches(".md-info-pick")) button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true"));
    else if (button.dataset.clear) {
      const input = root.querySelector<HTMLInputElement>(`input[name=${button.dataset.clear}]`)!;
      input.value = "";
      input.dataset.cleared = "true";
      input.placeholder = "Will be cleared";
      input.focus();
      refresh();
    } else if (button.dataset.use !== undefined) {
      const forArtist = button.parentElement!.dataset.suggest === "artist";
      if (forArtist) artist.value = button.dataset.use;
      else addTyped(root, tag, button.dataset.use);
      refresh();
      (forArtist ? artist : tag).focus();
    }
  });
}

/** The Preview button, which follows the preview wherever it's started or ends. Returns what to do when the window closes. */
function wirePreview(root: HTMLElement, path: string): () => void {
  const button = root.querySelector<HTMLElement>(".md-info-hear")!;
  let ours = false;
  const show = () => {
    const on = previewingPath() === path;
    button.setAttribute("aria-pressed", String(on));
    button.querySelector("span")!.textContent = on ? "Stop preview" : "Preview";
    button.querySelector("i")!.className = `fa-solid ${on ? "fa-stop" : "fa-headphones"}`;
  };
  button.addEventListener("click", () => { ours = previewingPath() !== path; guard(togglePreview(path)); });
  const hook = Hooks.on(PREVIEW_HOOK, show);
  show();
  return () => {
    Hooks.off(PREVIEW_HOOK, hook);
    // A preview started from the window ends with it.
    if (ours && previewingPath() === path) guard(togglePreview(path));
  };
}

/** Tell the GM why the info couldn't be read or saved. */
function tell(what: "read" | "save", err: unknown): void {
  if (!(err instanceof InfoError)) console.error("Music Deck |", err);
  ui.notifications.error(`Music Deck couldn't ${what} the track info: ${err instanceof InfoError ? err.message : "the browser console has the details."}`);
}

/** Save the window's change as one step in the history. False when it couldn't be saved: the GM has been told. */
async function save(tracks: readonly InfoTrack[], title: string, edit: InfoEdit): Promise<boolean> {
  if (isNoEdit(edit)) return true;
  try {
    const step = await saveInfo(tracks.map(t => t.path), edit);
    const what = `the info of “${title}”${tracks.length > 1 ? ` (${tracks.length} tracks)` : ""}`;
    if (step) history.push({ label: what, done: `Changed ${what}`, undone: `Put back ${what}`, ...step });
    return true;
  } catch (err) {
    tell("save", err);
    return false;
  }
}

interface OpenOptions {
  /** What many tracks are called together: their playlist's or folder's name. */
  title?: string;
  /** The list a single track was opened from, and its place there: Save and next goes on to the one after it. */
  list?: readonly InfoTrack[];
  at?: number;
  /** Where the window goes: the next one opens where the last one was. */
  position?: { left?: number; top?: number };
  /** Called with the (first) track when the window has closed and no next one follows, to give focus back. */
  back?: (track: InfoTrack) => void;
}

let opened = 0;

/** Reading usually takes no time. After this long, in ms, the GM is told what they're waiting for. */
const SLOW = 500;
let asked = 0;

/** Open the window for these tracks, once the file has been read again: a save must never replace what the GM wasn't shown. */
export async function openTrackInfo(all: readonly InfoTrack[], options: OpenOptions = {}): Promise<void> {
  if (!activeGMOnly("change track info")) return;
  const tracks = uniqueTracks(all);
  if (!tracks.length) return;
  const mine = ++asked;
  const slow = setTimeout(() => ui.notifications.info("Music Deck is reading the track info…"), SLOW);
  try {
    await loadInfo();
  } catch (err) {
    return tell("read", err);
  } finally {
    clearTimeout(slow);
  }
  // Asked again while this waited: only the last one opens.
  if (mine === asked) openWindow(tracks, options);
}

function openWindow(tracks: readonly InfoTrack[], { title, list = [], at = -1, position = {}, back }: OpenOptions): void {
  const one = tracks.length === 1 ? tracks[0] : null;
  const name = one ? one.name : title ?? tracks[0].name;
  const known = infoVocabulary();
  const next = one ? nextIn(list, at) : -1;
  let goingOn = false, closed = () => {};
  const dialog = new foundry.applications.api.DialogV2({
    window: { title: "Track info", icon: "fa-solid fa-tags" },
    position: { width: 440, ...position },
    classes: ["md-scene-editor", "md-info-editor", MODULE_ID],
    content: infoHtml(name, tracks.length, summarize(tracks.map(t => infoFor(t.path)), known), `md-info-${++opened}`),
    buttons: [
      { action: "save", label: one ? "Save" : `Save ${tracks.length} tracks`, icon: "fa-solid fa-check", default: true },
      ...(next >= 0 ? [{ action: "next", label: "Save and next", icon: "fa-solid fa-forward-step" }] : []),
    ],
    // The window closes itself, once the save has gone through.
    form: { closeOnSubmit: false },
    submit: async (action: string) => {
      const fields = body(), focused = document.activeElement as HTMLElement | null;
      const edit = editFrom(readForm(fields));
      // What's typed from here on wouldn't be saved.
      fields.inert = true;
      const saved = await save(tracks, name, edit);
      // Closed while it was saving: no next one either.
      if (!dialog.rendered) return;
      if (!saved) {
        fields.inert = false;
        // Once Foundry has given the buttons back, as focus may have been on one. Not if the GM is somewhere else by now.
        setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) focused?.focus(); });
        return;
      }
      goingOn = action === "next" && next >= 0;
      const { left, top } = dialog.position;
      await dialog.close();
      if (goingOn) openWindow([list[next]], { list, at: next, position: { left, top }, back });
    },
  });
  const body = (): HTMLElement => dialog.element.querySelector(".dialog-content") ?? dialog.element;
  dialog.addEventListener("render", () => {
    wire(body(), known);
    if (one) closed = wirePreview(body(), one.path);
  }, { once: true });
  dialog.addEventListener("close", () => {
    closed();
    if (!goingOn) back?.(tracks[0]);
  }, { once: true });
  // The GM may be typing somewhere else by now: the window opens, but what they type stays there.
  const active = document.activeElement as HTMLElement | null;
  const typing = active?.matches?.("input, textarea, [contenteditable]") ? active : null;
  guard(dialog.render({ force: true }).then(() => typing?.focus()));
}
