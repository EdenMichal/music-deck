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

describe("measuring the scene on screen", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** The --md-dim set for a scene whose thumbnail is see-through, except for `drawn` grey pixels out of 576. */
  const dimOver = async (color: unknown, drawn: number[] = []) => {
    const pixels = new Uint8ClampedArray(24 * 24 * 4), dims: string[] = [];
    const paint = (i: number, rgb: number[]) => pixels.set([...rgb, 255], i * 4);
    const g = {
      fillStyle: "",
      fillRect: () => { const n = parseInt(g.fillStyle.slice(1), 16); for (let i = 0; i < 576; i++) paint(i, [n >> 16, n >> 8 & 255, n & 255]); },
      drawImage: () => drawn.forEach((grey, i) => paint(i, [grey, grey, grey])),
      getImageData: () => ({ data: pixels }),
    };
    let ready!: () => void;
    vi.stubGlobal("Image", class { decode = async () => {}; });
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => g }),
      documentElement: { classList: { toggle: vi.fn() }, style: { setProperty: (_: string, v: string) => dims.push(v) } },
    });
    vi.stubGlobal("foundry", { utils: { getRoute: (path: string) => path } });
    vi.stubGlobal("game", { settings: { register: vi.fn(), get: () => true } });
    vi.stubGlobal("Hooks", { on: (_: string, fn: () => void) => { ready = fn; } });
    vi.stubGlobal("canvas", { scene: { thumb: "thumb.webp", initialLevel: { background: { color } } } });
    registerGlass();
    ready();
    await vi.waitFor(() => expect(dims).toHaveLength(1));
    return Number(dims[0]);
  };
  it("sees the background colour through a scene without a map", async () => {
    expect(await dimOver("#ffffff")).toBe(.34);
    expect(await dimOver("#000000")).toBe(.7);
    // Foundry hands over a Color, which is a number that prints as a hex colour.
    expect(await dimOver({ toString: () => "#ffffff" })).toBe(.34);
  });
  it("uses Foundry's own grey when the scene has no colour", async () => expect(await dimOver(null)).toBe(.57));
  it("goes by the map where it covers the colour", async () => expect(await dimOver("#ffffff", Array(576).fill(0))).toBe(.7));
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
