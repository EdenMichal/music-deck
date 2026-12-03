import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCENE_COLORS } from "../src/scene-colors";
import { contrast, distance, mix } from "./color-math";

/**
 * The scene colours, measured. The tab's real text and background are Foundry's variables over a see-through
 * sidebar, so these are the numbers DESIGN.md gives for them, copied here. This proves the palette; how the page
 * looks is checked by eye.
 */
const NIGHT = "#0b0a13"; // the sidebar in the dark theme (Foundry's --color-cool-5)
const PARCHMENT = "#dad8cd"; // the sidebar in the light theme
const LAMP_TEXT = { dark: "#efe6d8", light: "#222222" }; // the scene's name
const READOUT_TEXT = { dark: "#e7d1b1", light: "#333333" }; // a located scene's label, and its sun or moon
const INK_DARK = "#0b0a13"; // a swatch's number in the scene editor
const DARKEST_GREY = "#111111"; // Foundry's --color-dark-1

/** The least gap from a colour that already means something: OKLab distance times 100, as DESIGN.md measures Calm Cyan. */
const GAP = 8;
/** The dot against the header behind it (WCAG, a graphic). */
const DOT = 3;
/** The scene's name over the wash, and a swatch's number on its swatch (WCAG AA text). */
const TEXT = 4.5;
/** The Time of day switch's pressed fill: Seam, which is Lamp Text at this much over the sidebar. */
const SEAM = 0.18;
/** The wash at its strongest, at the header's left edge. */
const WASH = 0.2;
/** The light theme's mark: this much of the colour, the rest Foundry's darkest grey. */
const MARK = 0.45;

/**
 * The eleven colours that already mean something in the tab. `light` lists every value it takes in the light theme:
 * the accent is a deep line there and still the orange fill.
 */
const RESERVED: { name: string; token: string; dark: string; light: string[] }[] = [
  { name: "Deck A Blue", token: "--md-a", dark: "#6fb1e8", light: ["#1b5a9a"] },
  { name: "Deck B Violet", token: "--md-b", dark: "#c58be8", light: ["#6f3ea8"] },
  { name: "Ambient Green", token: "--md-amb", dark: "#7cc79a", light: ["#1b6638"] },
  { name: "SFX Coral", token: "--md-sfx", dark: "#e8846f", light: ["#963a24"] },
  { name: "Table Rose", token: "--md-table", dark: "#ec8db6", light: ["#992f63"] },
  { name: "Online Teal", token: "--md-online", dark: "#45c9cf", light: ["#0a626b"] },
  { name: "Danger Red", token: "--md-danger", dark: "#f5625f", light: ["#a3222e"] },
  { name: "Calm Cyan", token: "--md-calm", dark: "#7fe7f0", light: ["#004d66"] },
  { name: "Tense Gold", token: "--md-tense", dark: "#f0c75e", light: ["#6b5600"] },
  { name: "Battle Red", token: "--md-battle", dark: "#f5625f", light: ["#9e2b1f"] },
  { name: "Booth Amber", token: "--md-accent-line", dark: "#ee9b3a", light: ["#7d4500", "#ee9b3a"] },
];

/** A scene colour as each theme shows it: the saved colour in the dark theme, the mark in the light one. */
const mark = (hex: string) => mix(hex, DARKEST_GREY, MARK);
/** The header's left edge under the wash. */
const washed = { dark: (hex: string) => mix(hex, NIGHT, WASH), light: (hex: string) => mix(mark(hex), PARCHMENT, WASH) };

const least = (values: number[]) => Math.min(...values);
const each = (measure: (hex: string) => number) => SCENE_COLORS.map(c => ({ name: c.name, value: measure(c.hex) }));
/** Every swatch must reach `floor`; a failure names the swatches that don't. */
const expectAll = (rows: { name: string; value: number }[], floor: number) =>
  expect(rows.filter(r => r.value < floor).map(r => `${r.name} ${r.value.toFixed(2)}`)).toEqual([]);

describe("the scene colours", () => {
  it("are eight, each a name and a colour as a scene stores it", () => {
    expect(SCENE_COLORS).toHaveLength(8);
    for (const c of SCENE_COLORS) expect(c.hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set(SCENE_COLORS.map(c => c.hex)).size).toBe(SCENE_COLORS.length);
    expect(new Set(SCENE_COLORS.map(c => c.name)).size).toBe(SCENE_COLORS.length);
  });

  it("are measured against the stylesheet's own values for the reserved colours", () => {
    const css = readFileSync(new URL("../styles/music-deck.css", import.meta.url), "utf8");
    expect(RESERVED).toHaveLength(11);
    for (const r of RESERVED.slice(0, 10)) {
      expect(css, r.name).toContain(`${r.token}: ${r.dark};`);
      expect(css, r.name).toContain(`${r.token}: light-dark(${r.light[0]}, ${r.dark});`);
    }
    // The accent is Foundry's --color-warm-1 (#ee9b3a) as a fill in both themes, and a deep line in the light one.
    expect(css).toContain("--md-accent-line: light-dark(#7d4500, var(--color-warm-1));");
  });

  it("are drawn by the stylesheet with the mark and the wash measured here", () => {
    const css = readFileSync(new URL("../styles/music-deck.css", import.meta.url), "utf8");
    expect(css).toContain(`light-dark(color-mix(in srgb, var(--md-scene) ${MARK * 100}%, var(--color-dark-1)), var(--md-scene))`);
    // The wash fades out: its strongest is the left edge, and it is never a flat tint.
    expect(css).toContain(`linear-gradient(90deg, color-mix(in srgb, var(--md-scene-mark) ${WASH * 100}%, transparent), transparent 45%)`);
  });

  it("each sit 8 or more from every reserved colour in the dark theme", () => {
    expectAll(each(hex => least(RESERVED.map(r => distance(hex, r.dark)))), GAP);
  });

  it("each sit 8 or more from every reserved colour in the light theme, as the mark and as the editor's swatch", () => {
    const light = RESERVED.flatMap(r => r.light);
    expectAll(each(hex => least(light.map(r => distance(mark(hex), r)))), GAP);
    expectAll(each(hex => least(light.map(r => distance(hex, r)))), GAP);
  });

  it("are 8 or more apart from each other as saved", () => {
    expectAll(each(hex => least(SCENE_COLORS.filter(c => c.hex !== hex).map(c => distance(hex, c.hex)))), GAP);
  });

  it("show a dot at 3:1 or better against the header, plain and under the wash, in both themes", () => {
    expectAll(each(hex => least([contrast(hex, NIGHT), contrast(hex, washed.dark(hex))])), DOT);
    expectAll(each(hex => least([contrast(mark(hex), PARCHMENT), contrast(mark(hex), washed.light(hex))])), DOT);
  });

  it("leave the scene's name readable over the wash at its strongest, in both themes", () => {
    expectAll(each(hex => contrast(LAMP_TEXT.dark, washed.dark(hex))), TEXT);
    expectAll(each(hex => contrast(LAMP_TEXT.light, washed.light(hex))), TEXT);
  });

  it("leave a located scene's label and its sun or moon readable over the wash, in both themes", () => {
    // The label is text (4.5:1). Its icon is drawn in the same colour, so it clears a graphic's 3:1 with it.
    expectAll(each(hex => contrast(READOUT_TEXT.dark, washed.dark(hex))), TEXT);
    expectAll(each(hex => contrast(READOUT_TEXT.light, washed.light(hex))), TEXT);
  });

  it("take a swatch's number in Ink Dark", () => {
    expectAll(each(hex => contrast(INK_DARK, hex)), TEXT);
  });

  it("have these tightest figures, which DESIGN.md quotes", () => {
    const light = RESERVED.flatMap(r => r.light);
    const tightest = (measure: (hex: string) => number) => {
      const worst = each(measure).sort((a, b) => a.value - b.value)[0];
      return `${worst.name} ${worst.value.toFixed(1)}`;
    };
    expect({
      gapDark: tightest(hex => least(RESERVED.map(r => distance(hex, r.dark)))),
      gapLight: tightest(hex => least(light.map(r => distance(mark(hex), r)))),
      apart: tightest(hex => least(SCENE_COLORS.filter(c => c.hex !== hex).map(c => distance(hex, c.hex)))),
      marksApart: tightest(hex => least(SCENE_COLORS.filter(c => c.hex !== hex).map(c => distance(mark(hex), mark(c.hex))))),
      dotDark: tightest(hex => least([contrast(hex, NIGHT), contrast(hex, washed.dark(hex))])),
      dotLight: tightest(hex => least([contrast(mark(hex), PARCHMENT), contrast(mark(hex), washed.light(hex))])),
      nameDark: tightest(hex => contrast(LAMP_TEXT.dark, washed.dark(hex))),
      nameLight: tightest(hex => contrast(LAMP_TEXT.light, washed.light(hex))),
      labelDark: tightest(hex => contrast(READOUT_TEXT.dark, washed.dark(hex))),
      labelLight: tightest(hex => contrast(READOUT_TEXT.light, washed.light(hex))),
      number: tightest(hex => contrast(INK_DARK, hex)),
    }).toEqual({
      gapDark: "Slate 8.3", // from Calm Cyan
      gapLight: "Ash 8.2", // its mark, from Online Teal
      apart: "Sand 8.2", // from Slate
      marksApart: "Sand 4.3", // the mix with grey halves every gap, so the name carries it
      dotDark: "Clay 3.8",
      dotLight: "Sand 3.1", // under the wash; 3.9 on plain parchment
      nameDark: "Sand 10.3",
      nameLight: "Clay 8.1",
      labelDark: "Sand 8.6",
      labelLight: "Clay 6.4",
      number: "Clay 4.7",
    });
  });

  it("are held to a gap that two of the cue colours would fail", () => {
    // Cue colours 1 and 2 sit almost on Online Teal and Table Rose, which is why scenes have a palette of their own.
    expect(distance("#4cc3cf", "#45c9cf")).toBeLessThan(GAP);
    expect(distance("#e57ab7", "#ec8db6")).toBeLessThan(GAP);
  });
});

describe("a located scene's label, and the Time of day switch", () => {
  const css = readFileSync(new URL("../styles/music-deck.css", import.meta.url), "utf8");
  /** Every rule whose selector names one of these classes. */
  const rulesFor = (...classes: string[]) => css.split("\n").filter(line => classes.some(c => line.includes(c)) && line.includes("{"));
  /** The colours that already mean something, and any colour written out by hand. */
  const HUE = /--md-(a|b|amb|sfx|table|online|danger|calm|tense|battle|accent|scene)\b|#[0-9a-f]{3,8}\b|rgb|hsl/i;

  it("draw the label and its sun or moon in Readout Text", () => {
    expect(css).toContain(".md-deck-view .md-scene-loc { min-width: 0; display: flex; align-items: center; gap: 4px; color: var(--md-text-2);");
    // The icon has no colour of its own: it takes the label's.
    expect(rulesFor(".md-scene-loc i").join("\n")).not.toContain("color");
  });

  it("read on the plain header at 4.5:1 or better, in both themes", () => {
    expect(contrast(READOUT_TEXT.dark, NIGHT)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(READOUT_TEXT.light, PARCHMENT)).toBeGreaterThanOrEqual(TEXT);
  });

  it("use no hue: not a new one, and none that already means something", () => {
    const rules = rulesFor(".md-scene-loc", ".md-scene-id", ".md-time");
    expect(rules.length).toBeGreaterThanOrEqual(7);
    expect(rules.filter(rule => HUE.test(rule))).toEqual([]);
  });

  it("give the pressed half of the switch the neutral look: a Seam fill and Lamp Text", () => {
    expect(css).toContain(".md-deck-view .md-time-btn.on, .md-deck-view .md-time-btn.on:hover { background: var(--md-line); border-color: transparent; color: var(--md-text); }");
    expect(css).toContain("--md-line: color-mix(in srgb, var(--color-text-primary) 18%, transparent);");
  });

  it("read the pressed sun or moon and its word at 4.5:1 or better, and the other half too", () => {
    const pressed = { dark: mix(LAMP_TEXT.dark, NIGHT, SEAM), light: mix(LAMP_TEXT.light, PARCHMENT, SEAM) };
    expect({
      pressedDark: contrast(LAMP_TEXT.dark, pressed.dark).toFixed(1),
      pressedLight: contrast(LAMP_TEXT.light, pressed.light).toFixed(1),
      restDark: contrast(READOUT_TEXT.dark, NIGHT).toFixed(1),
      restLight: contrast(READOUT_TEXT.light, PARCHMENT).toFixed(1),
    }).toEqual({ pressedDark: "10.3", pressedLight: "7.9", restDark: "13.3", restLight: "8.8" });
    for (const theme of ["dark", "light"] as const) expect(contrast(LAMP_TEXT[theme], pressed[theme])).toBeGreaterThanOrEqual(TEXT);
  });
});

describe("the colour sums", () => {
  it("give DESIGN.md's own figures for Calm Cyan", () => {
    expect(distance("#7fe7f0", "#45c9cf")).toBeCloseTo(10.2, 1);
    expect(distance("#7fe7f0", "#6fb1e8")).toBeCloseTo(15.0, 1);
    expect(distance("#004d66", "#0a626b")).toBeCloseTo(6.8, 1);
    expect(contrast("#efe6d8", NIGHT)).toBeCloseTo(15.9, 1);
    expect(contrast("#222222", PARCHMENT)).toBeCloseTo(11.1, 1);
  });

  it("mix as the stylesheet does", () => {
    expect(mix("#ffffff", "#000000", 0.2)).toBe("#333333");
    expect(mix("#a86c5e", DARKEST_GREY, 1)).toBe("#a86c5e");
  });
});
