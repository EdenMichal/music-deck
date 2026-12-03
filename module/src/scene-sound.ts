/**
 * A Foundry map scene can name a sound scene (Phase 5). Activating that map for the players recalls it,
 * as if its Sound Scene key were pressed. The field sits in the scene's Misc tab, under Foundry's own Audio.
 *
 * A map can also say that the time of day follows its darkness (day-night.ts), with a checkbox beside that field.
 * Activating such a map sets the time from its darkness and plays its sound scene for that time, and from then on
 * the time changes when its darkness crosses halfway.
 */
import { FOLLOW_FLAG, followsDarkness, mapUpdated, rememberSides, sideFor } from "./day-night";
import { MODULE_ID } from "./live-gain";
import { recallAtTime, recallScene, scenesOf } from "./scenes";

const FLAG = "soundScene";
const isActiveGM = () => !!game.users.activeGM?.isSelf;

function addField(app: any, html: HTMLElement): void {
  if (!game.user.isGM) return;
  const audio = html.querySelector('select[name="playlist"]')?.closest("fieldset");
  if (!audio || audio.querySelector(".md-scene-sound")) return;
  const current = app.document.getFlag(MODULE_ID, FLAG) ?? "";
  const esc = foundry.utils.escapeHTML;
  const options = [{ id: "", name: "None" }, ...scenesOf()]
    .map(s => `<option value="${esc(s.id)}" ${s.id === current ? "selected" : ""}>${esc(s.name)}</option>`).join("");
  const followId = `${esc(String(app.id ?? "scene-config"))}-md-follow-darkness`;
  audio.insertAdjacentHTML("beforeend", `<div class="form-group md-scene-sound">
    <label>Music Deck sound scene</label>
    <div class="form-fields"><select name="flags.${MODULE_ID}.${FLAG}">${options}</select></div>
    <p class="hint">Activating this scene for the players fades in this sound scene.</p>
  </div>
  <div class="form-group md-scene-follow">
    <label for="${followId}">Time of day follows this map's darkness</label>
    <div class="form-fields"><input type="checkbox" id="${followId}" name="flags.${MODULE_ID}.${FOLLOW_FLAG}" ${followsDarkness(app.document) ? "checked" : ""}></div>
    <p class="hint">While this is the active scene, Music Deck's Time of day turns to Night when its darkness passes halfway, and back to Day when it drops below. Activating it plays the Day or Night sound scene to match. Leave it off for a place that is dark at noon, such as a dungeon. The Follow map button beside Music Deck's Time of day switch ticks this box for the active scene.</p>
  </div>`);
}

/**
 * Init: watch the map from its own document class, on every client. Foundry's client backend calls Scene#_onUpdate
 * for every update on every client, and Scene#_onActivate after it for an activation, whichever map you're viewing.
 */
export function registerSceneSound(): void {
  const BaseScene = CONFIG.Scene.documentClass;
  CONFIG.Scene.documentClass = class MusicDeckScene extends BaseScene {
    _onUpdate(changed: any, options: any, userId: string) {
      super._onUpdate(changed, options, userId);
      // The darkness watcher. Foundry is in the middle of an update here: nothing of ours may throw into it.
      try {
        mapUpdated(this, changed);
      } catch (e) {
        console.error("Music Deck | couldn't follow the map's darkness", e);
      }
    }

    _onActivate(active: boolean, operation: any) {
      super._onActivate(active, operation);
      if (!active) return;
      try {
        recallFor(this);
      } catch (e) {
        console.error("Music Deck | couldn't play the map's sound scene", e);
      }
    }
  };
}

/**
 * A map became the active one. One that follows its darkness sets the time of day from it and plays its sound scene
 * for that time, in one command (scenes.recallAtTime). Any other map plays the sound scene it names, as before.
 */
export function recallFor(scene: any): void {
  // Every client notes the side the map is on, so its next change counts from here.
  rememberSides([scene]);
  if (!isActiveGM()) return;
  const flag = scene.getFlag(MODULE_ID, FLAG);
  const id = flag && scenesOf().some(s => s.id === flag) ? flag : null;
  // Queued with the other scene commands (scenes.ts), so a key pressed as the map activates can't race it.
  const done = followsDarkness(scene) ? recallAtTime(sideFor(scene), id) : id ? recallScene(id) : null;
  done?.catch(e => console.error("Music Deck | couldn't recall the map's sound scene", e));
}

export function startSceneSound(): void {
  rememberSides(game.scenes ?? []);
  Hooks.on("renderSceneConfig", (app: any, html: HTMLElement) => addField(app, html));
}
