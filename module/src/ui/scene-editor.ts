/**
 * The sound scene editor (Phase 4): a scene's name, its layers and each one's level, set without anything
 * having to play. A new scene starts empty. "Add a sound" searches the other ambient layers and the Library,
 * cues included (track editor T5): a General layer moves into the scene (one that follows the General folder is
 * copied), another scene's is copied, and a
 * Library file or cue becomes a new layer when you save. Since v2.29 the scene owns its layers, so removing
 * one here deletes it.
 *
 * Each layer's C, T and B are the tension levels it plays at (tension-level.ts). All three is the default, and is
 * stored as nothing; at least one stays on.
 *
 * The scene's colour is one of the scene colours (scene-colors.ts) or none: a radio group of numbered swatches.
 *
 * Its location and time of day join it to the other scenes of one place (time-of-day.ts). Under the location field
 * are the locations already in use, as chips, and the choice of Any time, Day or Night waits for a location. A
 * location is free text: everything here that shows one escapes it.
 *
 * Its group is the group it sits in, in the Ambient tab's My groups (scene-groups.ts). The Group field works as the
 * Location field does, with the groups in use as chips under it. A name no scene has yet starts a group, and an empty
 * field takes the scene out of its group. A group's name is free text too.
 */
import { playlistFor, queueOf } from "../channels";
import { addToChannel } from "../layers";
import { libraryTracks, scanLibrary } from "../library";
import * as scenes from "../scenes";
import { getSheet } from "../cue-sheets";
import { MODULE_ID } from "../live-gain";
import { followsFolder } from "../general";
import { LEVELS, LEVEL_NAMES, normalizeAt, type TensionLevel } from "../tension-level";
import { SCENE_COLORS } from "../scene-colors";
import { TIMES, TIME_NAMES, clashOf, cleanLocation, isTime, locationKey, locationsOf, type TimeOfDay } from "../time-of-day";
import { GROUP_MAX, cleanGroup, groupKey, groupsOf } from "../scene-groups";
import { forgetGroupFold } from "./view-model";

const pct = (volume: number) => Math.round(volume * 100);
const esc = (s: string) => foundry.utils.escapeHTML(s);
const NEW_LEVEL = 0.8;

/** One sound in the editor: an existing layer (`id`) or a Library file to add (`path`, maybe on a `cue`). */
interface Row { id?: string; path?: string; cue?: string; name: string; level: number; at?: TensionLevel[] }

/** The C, T and B toggles: pressed for each level the layer plays at (every level when it has none). */
function levelsHtml(r: Row): string {
  return `<span class="md-ed-at" role="group" aria-label="${esc(r.name)} plays at">${LEVELS.map(level => {
    const on = !r.at || r.at.includes(level);
    const name = LEVEL_NAMES[level];
    return `<button type="button" class="md-ed-lv ${level}" data-level="${level}" aria-pressed="${on}"
      aria-label="Plays at ${name}" data-tooltip="Plays at ${name}">${name[0]}</button>`;
  }).join("")}</span>`;
}

function rowHtml(r: Row): string {
  const key = r.id ? `data-id="${esc(r.id)}"` : `data-path="${esc(r.path!)}"${r.cue ? ` data-cue="${esc(r.cue)}"` : ""}`;
  const icon = r.id ? "fa-cloud-rain" : r.cue ? "fa-scissors" : "fa-file-audio";
  return `<li class="md-ed-row" ${key} data-name="${esc(r.name)}">
    <span class="md-ed-sound" data-tooltip="${esc(r.name)}"><i class="fa-solid ${icon}" aria-hidden="true"></i> ${esc(r.name)}</span>
    ${levelsHtml(r)}
    <input type="range" min="0" max="100" value="${r.level}" aria-label="${esc(r.name)} level">
    <output>${r.level}%</output>
    <button type="button" class="md-ed-remove" data-tooltip="Remove from this scene" aria-label="Remove ${esc(r.name)}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
  </li>`;
}

/**
 * The colour swatches: None, then each scene colour with its number, and its name for the tooltip and a screen
 * reader. One is checked, and only that one is a tab stop; the arrow keys move between them (wire). A colour set
 * some other way (a macro) that isn't one of ours gets a swatch of its own, so saving keeps it.
 */
function swatchesHtml(color?: string): string {
  const swatch = (value: string, label: string, text: string, cls = "", tip = label) => {
    const on = value === (color ?? "");
    return `<button type="button" role="radio" class="md-ed-sw ${cls}" data-color="${esc(value)}" aria-checked="${on}" tabindex="${on ? 0 : -1}"
      aria-label="${esc(label)}" data-tooltip="${esc(tip)}"${value ? ` style="--sw:${esc(value)}"` : ""}>${text}</button>`;
  };
  const own = color && !SCENE_COLORS.some(c => c.hex === color)
    ? swatch(color, "Its own colour", `<i class="fa-solid fa-droplet" aria-hidden="true"></i>`, "md-ed-sw-own") : "";
  return `<div class="md-ed-color"><span aria-hidden="true">Colour</span>
    <span class="md-ed-swatches" role="radiogroup" aria-label="Colour">${swatch("", "No colour", "None", "md-ed-sw-none")}${
      SCENE_COLORS.map((c, i) => swatch(c.hex, `${i + 1}, ${c.name}`, String(i + 1), "", c.name)).join("")}${own}</span></div>`;
}

/** A sun for Day and a moon for Night, as the tab's switch has them. */
const TIME_ICONS: Record<TimeOfDay, string> = { day: "fa-sun", night: "fa-moon" };

/**
 * The Location field, with the locations already in use as chips under it (a press fills the field), and the choice
 * of Any time, Day or Night, which is off until a location is typed. All of it is the editor's own: the browser's
 * suggestion list and its select open their own pop-ups, which Foundry can't style or place. The warning under them
 * is filled in by wirePlace.
 */
export function placeHtml(location: string | undefined, time: TimeOfDay | undefined, suggestions: readonly string[]): string {
  const choice = (value: string, label: string, icon?: string) => {
    const on = value === (time ?? "");
    return `<button type="button" role="radio" class="md-ed-tm" data-time="${value}" aria-checked="${on}" tabindex="${on ? 0 : -1}"${location ? "" : " disabled"}>${
      icon ? `<i class="fa-solid ${icon}" aria-hidden="true"></i> ` : ""}${label}</button>`;
  };
  return `<div class="md-ed-place">
      <label class="md-ed-loc">Location <input name="location" type="text" maxlength="40" autocomplete="off"
        value="${esc(location ?? "")}" placeholder="e.g. Forest"></label>
      <div class="md-ed-locs" role="group" aria-label="Locations in use">${
        suggestions.map(s => `<button type="button" class="md-ed-locchip" data-location="${esc(s)}">${esc(s)}</button>`).join("")}</div>
    </div>
    <div class="md-ed-when"><span aria-hidden="true">Time of day</span>
      <span class="md-ed-times" role="radiogroup" aria-label="Time of day"
        data-tooltip="Day and Night scenes at one location swap when the Time of day changes. Any time never swaps. Type a location first.">${
        choice("", "Any time")}${TIMES.map(t => choice(t, TIME_NAMES[t], TIME_ICONS[t])).join("")}</span></div>
    <p class="md-ed-warn" role="status" hidden><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> <span></span></p>`;
}

/**
 * The Group field, with the groups already in use as chips under it (a press fills the field). It is built as the
 * Location field is, and for the same reason uses no pop-up of the browser's.
 */
export function groupHtml(group: string | undefined, suggestions: readonly string[]): string {
  return `<div class="md-ed-place md-ed-group">
      <label class="md-ed-loc">Group <input name="group" type="text" maxlength="${GROUP_MAX}" autocomplete="off"
        value="${esc(group ?? "")}" placeholder="e.g. Travel"
        data-tooltip="The group this scene sits in, in the Ambient tab's My groups. A new name starts a group. Empty takes it out of its group."></label>
      <div class="md-ed-locs" role="group" aria-label="Groups in use">${
        suggestions.map(s => `<button type="button" class="md-ed-locchip" data-group="${esc(s)}">${esc(s)}</button>`).join("")}</div>
    </div>`;
}

/**
 * Which location chips to offer for what is typed: every location in use while the field is empty, then the ones
 * that contain the typed text. The location already in the field isn't offered to itself. Group chips are offered
 * the same way.
 */
export function offeredLocations(suggestions: readonly string[], typed: string): string[] {
  const key = locationKey(typed);
  if (!key) return [...suggestions];
  return suggestions.filter(s => locationKey(s) !== key && locationKey(s).includes(key));
}

/**
 * The editor's warning when the location already has a scene at that time. It doesn't stop the save: the first of
 * the two in the list is the one that swaps in. "" when the place is free. Plain text, for `textContent`.
 */
export function clashWarning(all: readonly scenes.SoundScene[], sceneId: string | undefined, location: string, time: string): string {
  const clash = clashOf(all, sceneId, location, time);
  if (!clash || !isTime(time)) return "";
  return `${cleanLocation(location)} already has a ${TIME_NAMES[time]} scene, ${clash.name}. The first of the two in the list is the one that swaps in.`;
}

/** Open the editor for a scene, or for a new one when `id` is undefined. */
export async function editScene(id?: string): Promise<void> {
  const p = playlistFor("ambient");
  if (!p) return;
  const layers = queueOf(p);
  const existing = id ? scenes.scenesOf(p).find(s => s.id === id) : undefined;
  if (id && !existing) return;
  if (!libraryTracks().length) await scanLibrary();

  const byId = new Map(layers.map((s: any) => [s.id, s]));
  const start: Row[] = (existing?.layers ?? [])
    .map(l => byId.get(l.id))
    .filter(Boolean)
    .map((s: any) => ({ id: s.id, name: s.name, level: pct(s.volume), at: existing?.layers.find(l => l.id === s.id)?.at }));

  const result = await foundry.applications.api.DialogV2.prompt({
    window: { title: existing ? "Edit sound scene" : "New sound scene", icon: "fa-solid fa-layer-group" },
    position: { width: 440 },
    classes: ["md-scene-editor"],
    content: `<label class="md-ed-name">Name <input name="name" type="text" maxlength="40" autocomplete="off" autofocus
        value="${esc(existing?.name ?? "")}" placeholder="e.g. Night Camp"></label>
      ${swatchesHtml(existing?.color)}
      ${placeHtml(existing?.location, existing?.time, locationsOf(scenes.scenesOf(p)))}
      ${groupHtml(existing?.group, groupsOf(scenes.scenesOf(p)))}
      <p class="md-ed-hint">Playing this scene fades these layers in and every other layer out.
        Removing a layer here deletes it. A layer you add from another scene is copied, so that scene keeps its own.
        C, T and B are the tension levels a layer plays at: Calm, Tense and Battle.
        Scenes with the same location are one place. Its Day scene and its Night scene swap when the Time of day changes.
        A group only sets where the scene sits in the Ambient tab.</p>
      <ul class="md-ed-list">${start.map(rowHtml).join("")}</ul>
      <p class="md-ed-empty" ${start.length ? "hidden" : ""}>No sounds yet. A scene with none means quiet.</p>
      <div class="md-ed-add">
        <i class="fa-solid fa-magnifying-glass md-ed-search-icon" aria-hidden="true"></i>
        <input type="search" class="md-ed-search" autocomplete="off" placeholder="Add a sound: search layers or Library…"
          aria-label="Add a sound">
        <ul class="md-ed-results" role="listbox"></ul>
      </div>`,
    ok: {
      label: "Save",
      callback: (_event: Event, button: any) => {
        const form = button.form as HTMLFormElement;
        return {
          name: String(new FormData(form).get("name") ?? ""),
          // The checked swatch: a colour, or "" for None.
          color: form.querySelector<HTMLElement>(".md-ed-sw[aria-checked=true]")?.dataset.color,
          // The location as typed, and the checked choice of time: empty for Any time.
          location: form.querySelector<HTMLInputElement>("input[name=location]")?.value ?? "",
          time: form.querySelector<HTMLElement>(".md-ed-tm[aria-checked=true]")?.dataset.time ?? "",
          // The group as typed: empty for none.
          group: form.querySelector<HTMLInputElement>("input[name=group]")?.value ?? "",
          rows: [...form.querySelectorAll<HTMLElement>(".md-ed-row")].map(row => ({
            id: row.dataset.id,
            path: row.dataset.path,
            cue: row.dataset.cue,
            name: row.dataset.name ?? "",
            level: Number(row.querySelector<HTMLInputElement>("input[type=range]")!.value),
            at: normalizeAt([...row.querySelectorAll<HTMLElement>(".md-ed-lv[aria-pressed=true]")].map(b => b.dataset.level)),
          })),
        };
      },
    },
    render: (_event: Event, dialog: any) => wire(dialog.element, layers, existing?.id),
    rejectClose: false,
  });
  if (!result) return;

  const sceneLayers: scenes.SceneLayer[] = [];
  for (const row of result.rows as Row[]) {
    const volume = scenes.roundLevel(row.level / 100);
    const layerId = row.id ?? await addToChannel("ambient", row.path!, row.name, volume, row.cue);
    if (layerId) sceneLayers.push({ id: layerId, volume, ...(row.at ? { at: row.at } : {}) });
  }
  const name = result.name.trim() || scenes.nameFor((result.rows as Row[]).map(r => r.name));
  // None clears the colour. With no swatch checked (it can't happen), the colour is left as it is.
  const color: string | null | undefined = result.color === undefined ? undefined : result.color || null;
  // An empty location clears it, and the time with it. Any time clears the time.
  const location = cleanLocation(result.location) ?? null;
  const time = location && isTime(result.time) ? result.time : null;
  const group = savedGroup(result.group);
  // A group made here under a name no scene has opens, whatever an old group of that name was.
  if (group && !scenes.scenesOf().some(s => groupKey(s.group) === groupKey(group))) forgetGroupFold(group);
  await scenes.setScene({ id: existing?.id ?? foundry.utils.randomID(), name, color, location, time, group, layers: sceneLayers });
}

/** What the Group field saves: the name as it's kept, or `null`, which takes the scene out of its group. */
export const savedGroup = (typed: unknown): string | null => cleanGroup(typed) ?? null;

/** The Group field's chips follow what is typed, and fill the field when pressed. */
function wireGroup(root: HTMLElement): void {
  const group = root.querySelector<HTMLInputElement>("input[name=group]");
  const chips = root.querySelector<HTMLElement>(".md-ed-group .md-ed-locs");
  if (!group || !chips) return;
  const chipList = [...chips.querySelectorAll<HTMLButtonElement>(".md-ed-locchip")];
  const suggestions = chipList.map(c => c.dataset.group ?? "");
  const refresh = () => {
    const offered = new Set(offeredLocations(suggestions, group.value));
    for (const chip of chipList) chip.hidden = !offered.has(chip.dataset.group ?? "");
    chips.hidden = !offered.size;
  };
  group.addEventListener("input", refresh);
  chips.addEventListener("click", e => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>(".md-ed-locchip");
    if (!chip) return;
    group.value = chip.dataset.group ?? "";
    refresh();
    group.focus();
  });
  refresh();
}

/**
 * The location and the time: the chips follow what is typed and fill the field when pressed, the choice is off until
 * a location is typed, and a warning shows when the location already has a scene at that time.
 */
function wirePlace(root: HTMLElement, sceneId?: string): void {
  const location = root.querySelector<HTMLInputElement>("input[name=location]");
  const chips = root.querySelector<HTMLElement>(".md-ed-place:not(.md-ed-group) .md-ed-locs");
  const times = root.querySelector<HTMLElement>(".md-ed-times");
  const warn = root.querySelector<HTMLElement>(".md-ed-warn");
  if (!location || !chips || !times || !warn) return;
  const all = scenes.scenesOf();
  const chipList = [...chips.querySelectorAll<HTMLButtonElement>(".md-ed-locchip")];
  const suggestions = chipList.map(c => c.dataset.location ?? "");
  const refresh = () => {
    const offered = new Set(offeredLocations(suggestions, location.value));
    for (const chip of chipList) chip.hidden = !offered.has(chip.dataset.location ?? "");
    chips.hidden = !offered.size;
    const off = !cleanLocation(location.value);
    for (const choice of times.querySelectorAll<HTMLButtonElement>(".md-ed-tm")) choice.disabled = off;
    const time = times.querySelector<HTMLElement>("[aria-checked=true]")?.dataset.time ?? "";
    const text = off ? "" : clashWarning(all, sceneId, location.value, time);
    warn.querySelector("span")!.textContent = text;
    warn.hidden = !text;
  };
  location.addEventListener("input", refresh);
  chips.addEventListener("click", e => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>(".md-ed-locchip");
    if (!chip) return;
    location.value = chip.dataset.location ?? "";
    refresh();
    location.focus();
  });
  // The three choices are radio buttons, as the colour swatches are. These run after that wiring has checked one.
  wireSwatches(times);
  times.addEventListener("click", refresh);
  times.addEventListener("keydown", refresh);
  refresh();
}

/** The colour swatches behave as radio buttons: a click or an arrow key checks one, and focus goes with it. */
function wireSwatches(group: HTMLElement): void {
  const all = () => [...group.querySelectorAll<HTMLElement>("[role=radio]")];
  const check = (swatch: HTMLElement, focus = false) => {
    for (const b of all()) {
      b.setAttribute("aria-checked", String(b === swatch));
      b.tabIndex = b === swatch ? 0 : -1;
    }
    if (focus) swatch.focus();
  };
  group.addEventListener("click", e => {
    const swatch = (e.target as HTMLElement).closest<HTMLElement>("[role=radio]");
    if (swatch) check(swatch);
  });
  group.addEventListener("keydown", e => {
    const swatches = all();
    const at = swatches.indexOf(e.target as HTMLElement);
    if (at < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    const to = ({ ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: swatches.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault();
    check(swatches[(to + swatches.length) % swatches.length], true);
  });
}

/** Sliders, × remove, the colour swatches, the location and time, the group, and the "Add a sound" search. */
function wire(root: HTMLElement, layers: any[], sceneId?: string): void {
  wireSwatches(root.querySelector<HTMLElement>(".md-ed-swatches")!);
  wirePlace(root, sceneId);
  wireGroup(root);
  const list = root.querySelector<HTMLElement>(".md-ed-list")!;
  const empty = root.querySelector<HTMLElement>(".md-ed-empty")!;
  const search = root.querySelector<HTMLInputElement>(".md-ed-search")!;
  const results = root.querySelector<HTMLElement>(".md-ed-results")!;
  const all = scenes.scenesOf();
  const ownerName = (id: string) => all.find(s => s.layers.some(l => l.id === id))?.name;
  // Offer every layer but this scene's own; say where each one is now.
  const layerInfo = layers
    .filter((s: any) => !sceneId || scenes.sceneOfLayer(s.id)?.id !== sceneId)
    .map((s: any) => {
      const owner = ownerName(s.id);
      const where = owner ? `In ${owner}: copied` : followsFolder(s) ? "General: copied" : "General: moves in";
      return { id: s.id, name: s.name, path: s.path, cue: s.getFlag(MODULE_ID, "cue") ?? null, where };
    });
  const cuesOf = (path: string) => getSheet(path)?.cues ?? [];
  let offered: scenes.SceneCandidate[] = [];

  const inScene = () => new Set([...list.querySelectorAll<HTMLElement>(".md-ed-row")].map(r => r.dataset.id ?? scenes.soundKey(r.dataset.path!, r.dataset.cue)));
  const refresh = () => {
    empty.hidden = !!list.querySelector(".md-ed-row");
    offered = document.activeElement === search || search.value
      ? scenes.sceneCandidates(layerInfo, inScene(), libraryTracks(), search.value, 8, cuesOf)
      : [];
    results.innerHTML = offered.map((c, i) => `<li role="option" data-index="${i}">
        <span>${esc(c.name)}</span><small>${esc(c.where)}</small></li>`).join("")
      || (search.value ? `<li class="md-ed-none">No matches in Ambient or the Library.</li>` : "");
  };
  const add = (c: scenes.SceneCandidate) => {
    const layer = c.id ? layers.find((s: any) => s.id === c.id) : undefined;
    list.insertAdjacentHTML("beforeend", rowHtml({ id: c.id, path: c.path, cue: c.cue, name: c.name, level: pct(layer?.volume ?? NEW_LEVEL) }));
    list.lastElementChild?.scrollIntoView({ block: "nearest" });
    search.value = "";
    refresh();
    search.focus();
  };

  list.addEventListener("input", e => {
    const range = e.target as HTMLInputElement;
    if (range.type === "range") range.nextElementSibling!.textContent = `${range.value}%`;
  });
  list.addEventListener("click", e => {
    const lv = (e.target as HTMLElement).closest<HTMLElement>(".md-ed-lv");
    if (lv) {
      // A layer plays at one level at least: the last one on stays on.
      const pressed = lv.getAttribute("aria-pressed") === "true";
      const others = lv.parentElement!.querySelectorAll(".md-ed-lv[aria-pressed=true]").length - (pressed ? 1 : 0);
      if (pressed && !others) return void ui.notifications.info("A layer plays at one level at least. Turn on another level first.");
      lv.setAttribute("aria-pressed", String(!pressed));
      return;
    }
    const remove = (e.target as HTMLElement).closest(".md-ed-remove");
    if (!remove) return;
    remove.closest(".md-ed-row")!.remove();
    refresh();
  });
  search.addEventListener("input", refresh);
  search.addEventListener("focus", refresh);
  search.addEventListener("blur", () => setTimeout(refresh, 150));
  search.addEventListener("keydown", e => {
    if (e.key !== "Enter") return;
    // Enter adds the top match instead of saving the dialog.
    e.preventDefault();
    if (offered[0]) add(offered[0]);
  });
  results.addEventListener("mousedown", e => {
    const item = (e.target as HTMLElement).closest<HTMLElement>("[data-index]");
    if (!item) return;
    e.preventDefault();
    add(offered[Number(item.dataset.index)]);
  });
}
