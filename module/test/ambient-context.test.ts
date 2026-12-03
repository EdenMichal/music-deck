import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/** The Ambient tab's rows: a scene's colour has to reach the page, and only a valid one may. */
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

import { ambientContext } from "../src/ui/view-model";

function ambientPlaylist(scenes: unknown[], layerIds: string[]) {
  const sounds = layerIds.map(id => ({ id, name: id, playing: false, volume: 0.5, getFlag: () => undefined }));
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
