import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/**
 * The Ambient tab's rows: a scene's colour has to reach the page, and only a valid one may. Its location reaches the
 * page as typed, so the template has to escape it everywhere it goes.
 */
const fake = vi.hoisted(() => ({ playlist: null as any }));

// Only what the scene rows read. Taking the rest from the real module would load scenes.ts against the real one.
vi.mock("../src/channels", () => ({
  playlistFor: (channel: string) => (channel === "ambient" ? fake.playlist : undefined),
  queueOf: (p: any) => (p ? [...p.sounds] : []),
}));

vi.mock("../src/general", async original => ({
  ...(await original<typeof import("../src/general")>()),
  followsFolder: () => false,
  generalSourceName: () => "",
}));

import { ambientContext, followButton, placeTag, timeSwitch, waitTag } from "../src/ui/view-model";

function ambientPlaylist(scenes: unknown[], layerIds: string[], playing: string[] = []) {
  const sounds = layerIds.map(id => ({ id, name: id, playing: playing.includes(id), volume: 0.5, getFlag: () => undefined }));
  const flags: Record<string, unknown> = { scenes };
  return { sounds, getFlag: (_scope: string, key: string) => flags[key] };
}

describe("the Ambient tab's scene rows", () => {
  it("carry a scene's colour, and nothing for a scene without one", () => {
    fake.playlist = ambientPlaylist([
      { id: "s1", name: "Forest", color: "#a86c5e", layers: [{ id: "a" }] },
      { id: "s2", name: "Cave", layers: [{ id: "b" }] },
    ], ["a", "b"]);
    const rows = ambientContext().scenes;
    expect(rows.map(r => r.id)).toEqual(["s1", "s2"]);
    expect(rows[0].color).toBe("#a86c5e");
    expect(rows[1].color).toBeUndefined();
  });

  it("never carry a stored colour that isn't a plain hex, since the template puts it in a style attribute", () => {
    fake.playlist = ambientPlaylist([
      { id: "s1", name: "Forest", color: "red; background: url(x)", layers: [{ id: "a" }] },
      { id: "s2", name: "Cave", color: "#fff", layers: [{ id: "b" }] },
    ], ["a", "b"]);
    expect(ambientContext().scenes.map(r => r.color)).toEqual([undefined, undefined]);
  });

  it("are drawn with the colour by the template", () => {
    const template = readFileSync(new URL("../templates/ambient.hbs", import.meta.url), "utf8");
    expect(template).toContain("{{#if color}}has-color{{/if}}");
    expect(template).toContain('{{#if color}} style="--md-scene: {{color}}"{{/if}}');
  });
});

describe("a located scene's row", () => {
  const scenes = () => [
    { id: "fd", name: "Forest Day", location: "Forest", time: "day", layers: [{ id: "birds" }, { id: "wind", at: ["tense"] }] },
    { id: "fn", name: "Forest Night", location: " forest", time: "night", layers: [{ id: "owls" }] },
    { id: "fr", name: "Forest River", location: "Forest", layers: [{ id: "water" }] },
    { id: "cave", name: "Cave", layers: [{ id: "drips", at: ["tense"] }] },
    { id: "dock", name: "Harbour Night", location: "Harbour", time: "night", layers: [{ id: "gulls", at: ["tense"] }] },
  ];
  const layerIds = ["birds", "wind", "owls", "water", "drips", "gulls"];

  it("carries its location, a sun or a moon, and the word for a screen reader", () => {
    fake.playlist = ambientPlaylist(scenes(), layerIds);
    const rows = ambientContext().scenes;
    expect(rows[0].place).toMatchObject({ location: "Forest", icon: "fa-sun", word: "Day" });
    expect(rows[1].place).toMatchObject({ location: "forest", icon: "fa-moon", word: "Night" });
    expect(rows[2].place).toMatchObject({ location: "Forest", icon: null, word: "Any time" });
  });

  it("carries nothing for a scene with no location, so it looks as it always did", () => {
    fake.playlist = ambientPlaylist(scenes(), layerIds);
    expect(ambientContext().scenes[3].place).toBeNull();
  });

  it("says in its tooltip which scene it swaps with, or that it has none", () => {
    fake.playlist = ambientPlaylist(scenes(), layerIds);
    const tips = ambientContext().scenes.map(r => r.place?.tip);
    expect(tips[0]).toBe("Forest, Day. It fades to Forest Night when the time of day turns to Night.");
    expect(tips[1]).toBe("forest, Night. It fades to Forest Day when the time of day turns to Day.");
    expect(tips[2]).toBe("Forest, any time. This scene never swaps.");
    expect(tips[4]).toBe("Harbour, Night. It has no Day scene with layers to swap with.");
  });

  it("tells a hand-played waiting layer it also stops when its scene swaps, only in a scene with a partner", () => {
    // Each scene's Tense layer was turned on by hand at Calm.
    fake.playlist = ambientPlaylist(scenes(), layerIds, ["wind", "drips", "gulls"]);
    const tip = (scene: number, layer: number) => ambientContext().scenes[scene].layers[layer].wait?.tip;
    expect(tip(0, 1)).toBe("Plays at Tense. Turned on by hand: it goes back to waiting at the next tension change, or when its scene swaps.");
    // No location, and a location with no partner: as before.
    expect(tip(3, 0)).toBe("Plays at Tense. Turned on by hand: it goes back to waiting at the next tension change.");
    expect(tip(4, 0)).toBe("Plays at Tense. Turned on by hand: it goes back to waiting at the next tension change.");
  });

  it("keeps a waiting layer that isn't on to its own tooltip", () => {
    expect(waitTag(["tense"], "calm", false, false, true)?.tip).toBe("Plays at Tense. It comes in when the tension is Tense.");
    expect(waitTag(["tense"], "calm", false, true)?.tip).not.toContain("swaps");
  });

  it("carries the location as typed, for the template to escape", () => {
    const nasty = '<img src=x onerror="alert(1)">';
    fake.playlist = ambientPlaylist([{ id: "s1", name: "Trap", location: nasty, time: "day", layers: [{ id: "birds" }] }], ["birds"]);
    expect(ambientContext().scenes[0].place?.location).toBe(nasty);
  });

  it("is drawn by the template with every part of the label escaped, and its tooltip as plain text", () => {
    const template = readFileSync(new URL("../templates/ambient.hbs", import.meta.url), "utf8");
    // Double braces escape. Triple braces would write the text as markup.
    expect(template).not.toMatch(/\{\{\{/);
    expect(template).toContain('<span class="md-scene-loc-name">{{place.location}}</span>');
    expect(template).toContain('<span class="md-sr">{{place.word}}, </span>');
    // Foundry reads data-tooltip as markup and data-tooltip-text as text. The location goes only in the second.
    expect(template).toContain('data-tooltip-text="{{place.tip}}"');
    expect(template).not.toMatch(/data-tooltip="[^"]*place\./);
    expect(template).not.toMatch(/aria-label="[^"]*\{\{\{/);
  });
});

describe("the Time of day switch", () => {
  it("has Day and Night, each with its icon and word, the current one pressed", () => {
    expect(timeSwitch("day").map(t => [t.id, t.name, t.icon, t.on])).toEqual([["day", "Day", "fa-sun", true], ["night", "Night", "fa-moon", false]]);
    expect(timeSwitch("night").map(t => t.on)).toEqual([false, true]);
  });

  it("says a press on the current one still acts", () => {
    const [day, night] = timeSwitch("day");
    expect(day.tip).toBe("Time of day is Day. Press again to swap a Night scene you started by hand");
    expect(night.tip).toBe("Night: each playing scene that has a Night scene at its location fades to it");
  });

  it("sits under Tension in the tab, and sets the time with its own action", () => {
    const template = readFileSync(new URL("../templates/now.hbs", import.meta.url), "utf8");
    const tension = template.indexOf('aria-label="Tension"');
    const time = template.indexOf('aria-label="Time of day"');
    expect(tension).toBeGreaterThan(-1);
    expect(time).toBeGreaterThan(tension);
    expect(template.indexOf("md-fold-sec")).toBeGreaterThan(time);
    expect(template).toContain('data-action="mdTime" data-time="{{id}}"');
    expect(template).toMatch(/\{\{#each timeOfDay\}\}<button type="button" class="md-tension-btn md-time-btn/);
  });

  it("has a Follow map button beside it, pressed while the active map sets the time", () => {
    const off = followButton({ name: "Glade" }, false);
    expect([off.on, off.off]).toEqual([false, false]);
    expect(off.tip).toBe("Follow the darkness of Glade, the active map. Night when it is more than half dark, Day when it is lighter");
    const on = followButton({ name: "Glade" }, true);
    expect([on.on, on.off]).toEqual([true, false]);
    expect(on.tip).toBe("Time of day follows the darkness of Glade, the active map. Night when it is more than half dark, Day when it is lighter. Press to stop following");
  });

  it("turns the Follow map button off, and says why, when no map is active", () => {
    expect(followButton(null, true)).toEqual({ on: false, off: true, tip: "Follow map: no map is active, so there is no darkness to follow" });
  });

  it("draws the Follow map button in the switch's row, with its own action", () => {
    const template = readFileSync(new URL("../templates/now.hbs", import.meta.url), "utf8");
    const row = template.slice(template.indexOf('aria-label="Time of day"'), template.indexOf("md-fold-sec"));
    expect(row).toContain('data-action="mdFollowMap"');
    expect(row).toContain('aria-pressed="{{#if timeFollow.on}}true{{else}}false{{/if}}"');
    expect(row).toContain('{{#if timeFollow.off}} aria-disabled="true"{{/if}}');
    // The tip names the map, which the GM typed: plain text, never markup.
    expect(row).toContain('data-tooltip-text="{{timeFollow.tip}}"');
    expect(row).toContain("<span>Follow map</span>");
  });

  it("has no label for a scene with no location", () => {
    expect(placeTag(undefined, undefined)).toBeNull();
    expect(placeTag(undefined, "night")).toBeNull();
  });
});
