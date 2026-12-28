import { afterEach, describe, expect, it, vi } from "vitest";
import { SOLID_CLASS, brightnessOf, dimFor, registerGlass, thumbUrl } from "../src/glass";

/** A picture of `n` pixels, each a grey from 0 to 255. */
const picture = (...greys: number[]) => new Uint8ClampedArray(greys.flatMap(g => [g, g, g, 255]));

describe("where a thumbnail is served", () => {
  it("routes a plain path and leaves a full address alone", () => {
    vi.stubGlobal("foundry", { utils: { getRoute: (path: string) => `/prefix/${path}` } });
    expect(thumbUrl("worlds/demo/thumb.webp")).toBe("/prefix/worlds/demo/thumb.webp");
    for (const full of ["https://files.example.com/thumb.webp", "//files.example.com/t.webp", "data:image/webp;base64,AA"]) expect(thumbUrl(full)).toBe(full);
    vi.unstubAllGlobals();
  });
});

describe("how dark the glass is", () => {
  it("darkens the glass as the scene gets brighter, between two limits", () => {
    expect(dimFor(1)).toBe(.34);
    expect(dimFor(.8)).toBe(.43);
    expect(dimFor(.5)).toBe(.68);
    expect(dimFor(.1)).toBe(.7);
    expect(dimFor(0)).toBe(.7);
    expect(dimFor(2)).toBe(.3);
  });
  it("goes by a scene's bright parts, not by its average", () => {
    expect(brightnessOf(picture(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0))).toBe(0);
    expect(brightnessOf(picture(...Array(7).fill(0), ...Array(4).fill(255)))).toBeCloseTo(1);
    // One white pixel in twenty is a highlight, not a bright scene.
    expect(brightnessOf(picture(...Array(19).fill(0), 255))).toBe(0);
  });
  it("counts a picture with no pixels as bright", () => expect(brightnessOf(new Uint8ClampedArray())).toBe(1));
});

describe("the Frosted glass setting", () => {
  afterEach(() => vi.unstubAllGlobals());
  const start = (on: boolean) => {
    const classes = new Set<string>();
    let config: any;
    vi.stubGlobal("document", { documentElement: { classList: { toggle: (c: string, force: boolean) => { force ? classes.add(c) : classes.delete(c); } } } });
    vi.stubGlobal("game", { settings: { register: (_id: string, key: string, c: any) => { config = { key, ...c }; }, get: () => on } });
    vi.stubGlobal("Hooks", { on: vi.fn() });
    registerGlass();
    return { classes, config };
  };
  it("is each browser's own, shown in the settings, and on by default", () => {
    const { classes, config } = start(true);
    expect(config).toMatchObject({ key: "glass", name: "Frosted glass", scope: "client", config: true, default: true });
    expect(classes.has(SOLID_CLASS)).toBe(false);
  });
  it("makes the panes solid when it's off, and changes at once", () => {
    const { classes, config } = start(false);
    expect(classes.has(SOLID_CLASS)).toBe(true);
    config.onChange(true);
    expect(classes.has(SOLID_CLASS)).toBe(false);
  });
});
