import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCENE_COLORS } from "../src/scene-colors";
import { contrast, distance, mix } from "./color-math";

/**
 * The scene colours, measured. The look is always dark, but its glass lets the scene through, so everything that sits
 * on the glass is measured twice: over a black scene and over a white one. The glass is worked out from the
 * stylesheet's own numbers (deck-look.css); how the page looks is checked in Foundry.
 */
const LAMP_TEXT = "#f3eadb"; // the scene's name (--md-text)
const STRONG = "#fff6e6"; // the pressed half of a strip of choices (--md-strong)
const READOUT_TEXT = "#dccdb7"; // a located scene's label, and its sun or moon (--md-soft)
const INK = "#0f0a05"; // a swatch's number in the scene editor (--md-ink)
/** The pane: its tint over the blurred scene, with the faint warm light that lies on its middle. */
const TINT = { color: "#140f12", share: 0xb8 / 255 };
const LIGHT = { color: "#ffe2b8", share: 0x08 / 255 };
/** How bright a white scene is left behind the glass: glass.ts darkens it to .34. */
const WHITE_BEHIND = "#575757";
const pane = (scene: string) => mix(LIGHT.color, mix(TINT.color, scene, TINT.share), LIGHT.share);
const GLASS = { "a black scene": pane("#000000"), "a white scene": pane(WHITE_BEHIND) };
/** A scene's header is sunk into the pane: --md-sink. */
const SINK = 0x4d / 255;
const HEADERS = Object.values(GLASS).map(g => mix("#000000", g, SINK));

/** The least gap from a colour that already means something: OKLab distance times 100, as DESIGN.md measures Calm Cyan. */
const GAP = 8;
/** The dot against the header behind it (WCAG, a graphic). */
const DOT = 3;
/** The scene's name over the wash, and a swatch's number on its swatch (WCAG AA text). */
const TEXT = 4.5;
/** The Time of day switch: a sunken strip, and the pressed fill in it (--md-fill-on). */
const STRIP = 0x47 / 255;
const PRESSED = 0x2e / 255;
/** The wash at its strongest, at the header's left edge. */
const WASH = 0.2;

/** The eleven colours that already mean something in the tab. */
const RESERVED: { name: string; token: string; hex: string }[] = [
  { name: "Deck A Blue", token: "--md-a", hex: "#6fb1e8" },
  { name: "Deck B Violet", token: "--md-b", hex: "#c58be8" },
  { name: "Ambient Green", token: "--md-amb", hex: "#7cc79a" },
  { name: "SFX Coral", token: "--md-sfx", hex: "#e8846f" },
  { name: "Table Rose", token: "--md-table", hex: "#ec8db6" },
  { name: "Online Teal", token: "--md-online", hex: "#45c9cf" },
  { name: "Danger Red", token: "--md-danger", hex: "#f5625f" },
  { name: "Calm Cyan", token: "--md-calm", hex: "#7fe7f0" },
  { name: "Tense Gold", token: "--md-tense", hex: "#f0c75e" },
  { name: "Battle Red", token: "--md-battle", hex: "#f5625f" },
  { name: "Amber", token: "--md-amber", hex: "#ee9b3a" },
];

/** The header's left edge, under the wash. */
const washed = (hex: string) => HEADERS.map(h => mix(hex, h, WASH));

/** The look and the module's own styles, as Foundry loads them: the first is imported by the second. */
const css = ["deck-look.css", "music-deck.css"].map(f => readFileSync(new URL(`../styles/${f}`, import.meta.url), "utf8")).join("\n");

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

  it("are measured against the stylesheet's own values for the reserved colours, the text and the glass", () => {
    expect(RESERVED).toHaveLength(11);
    for (const r of RESERVED) expect(css, r.name).toContain(`${r.token}: ${r.hex};`);
    expect(css).toContain("--md-accent-line: var(--md-amber);");
    for (const line of [`--md-text: ${LAMP_TEXT};`, `--md-strong: ${STRONG};`, `--md-soft: ${READOUT_TEXT};`, "--md-text-2: var(--md-soft);", `--md-ink: ${INK};`, "--md-sink: #0000004d;"]) expect(css).toContain(line);
    expect(css).toContain("--md-glass: linear-gradient(160deg, #ffe2b824, #ffe2b808 36%, #ffe2b805 70%, #ffe2b817), #140f12b8;");
    // One look, whatever Foundry's theme is.
    expect(css).not.toContain("light-dark(");
    expect(css).not.toContain("theme-light");
  });

  it("are drawn by the stylesheet as saved, with the wash and the sunken header measured here", () => {
    expect(css).toContain(".md-deck-view .md-scene-group.has-color { --md-scene-mark: var(--md-scene); }");
    // The wash fades out: its strongest is the left edge, and it is never a flat tint.
    expect(css).toContain(`linear-gradient(90deg, color-mix(in srgb, var(--md-scene-mark) ${WASH * 100}%, transparent), transparent 45%), var(--md-sink)`);
  });

  it("each sit 8 or more from every reserved colour", () => {
    expectAll(each(hex => least(RESERVED.map(r => distance(hex, r.hex)))), GAP);
  });

  it("are 8 or more apart from each other as saved", () => {
    expectAll(each(hex => least(SCENE_COLORS.filter(c => c.hex !== hex).map(c => distance(hex, c.hex)))), GAP);
  });

  it("show a dot at 3:1 or better against the header, plain and under the wash, over any scene", () => {
    expectAll(each(hex => least([...HEADERS, ...washed(hex)].map(bg => contrast(hex, bg)))), DOT);
  });

  it("leave the scene's name readable over the wash at its strongest, over any scene", () => {
    expectAll(each(hex => least(washed(hex).map(bg => contrast(LAMP_TEXT, bg)))), TEXT);
  });

  it("leave a located scene's label and its sun or moon readable over the wash, over any scene", () => {
    // The label is text (4.5:1). Its icon is drawn in the same colour, so it clears a graphic's 3:1 with it.
    expectAll(each(hex => least(washed(hex).map(bg => contrast(READOUT_TEXT, bg)))), TEXT);
  });

  it("take a swatch's number in ink", () => {
    expectAll(each(hex => contrast(INK, hex)), TEXT);
  });

  it("have these tightest figures, which DESIGN.md quotes", () => {
    const tightest = (measure: (hex: string) => number) => {
      const worst = each(measure).sort((a, b) => a.value - b.value)[0];
      return `${worst.name} ${worst.value.toFixed(1)}`;
    };
    expect({
      gap: tightest(hex => least(RESERVED.map(r => distance(hex, r.hex)))),
      apart: tightest(hex => least(SCENE_COLORS.filter(c => c.hex !== hex).map(c => distance(hex, c.hex)))),
      dot: tightest(hex => least([...HEADERS, ...washed(hex)].map(bg => contrast(hex, bg)))),
      name: tightest(hex => least(washed(hex).map(bg => contrast(LAMP_TEXT, bg)))),
      label: tightest(hex => least(washed(hex).map(bg => contrast(READOUT_TEXT, bg)))),
      number: tightest(hex => contrast(INK, hex)),
    }).toEqual({
      gap: "Slate 8.3", // from Calm Cyan
      apart: "Sand 8.2", // from Slate
      dot: "Clay 3.1", // under the wash, over a white scene
      name: "Sand 8.4",
      label: "Sand 6.5",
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
  /** Every rule whose selector names one of these classes. */
  const rulesFor = (...classes: string[]) => css.split("\n").filter(line => classes.some(c => line.includes(c)) && line.includes("{"));
  /** The colours that already mean something, and any colour written out by hand but the warm
   *  white every neutral fill is made of. */
  const HUE = /--md-(a|b|amb|sfx|table|online|danger|calm|tense|battle|accent|scene)\b|#(?!ffe9c6)[0-9a-f]{3,8}\b|rgb|hsl/i;

  it("draw the label and its sun or moon in Readout Text", () => {
    expect(css).toContain(".md-deck-view .md-scene-loc { min-width: 0; display: flex; align-items: center; gap: 4px; color: var(--md-text-2);");
    // The icon has no colour of its own: it takes the label's.
    expect(rulesFor(".md-scene-loc i").join("\n")).not.toContain("color");
  });

  it("read on the plain header at 4.5:1 or better, over any scene", () => {
    for (const h of HEADERS) expect(contrast(READOUT_TEXT, h)).toBeGreaterThanOrEqual(TEXT);
  });

  it("use no hue: not a new one, and none that already means something", () => {
    const rules = rulesFor(".md-scene-loc", ".md-scene-id", ".md-time");
    expect(rules.length).toBeGreaterThanOrEqual(7);
    expect(rules.filter(rule => HUE.test(rule))).toEqual([]);
  });

  it("give the pressed half of the switch the neutral look: raised, in the strongest text", () => {
    expect(css).toContain(".md-deck-view .md-time-btn.on, .md-deck-view .md-time-btn.on:hover { background: var(--md-fill-on); box-shadow: inset 0 1px 0 #ffe9c680; color: var(--md-strong); }");
    expect(css).toContain("--md-fill-on: #ffe9c62e;");
  });

  it("read the pressed sun or moon and its word at 4.5:1 or better, and the other half too", () => {
    const strips = Object.values(GLASS).map(g => mix("#000000", g, STRIP));
    const pressed = least(strips.map(s => contrast(STRONG, mix("#ffe9c6", s, PRESSED))));
    const rest = least(strips.map(s => contrast(READOUT_TEXT, s)));
    expect({ pressed: pressed.toFixed(1), rest: rest.toFixed(1) }).toEqual({ pressed: "9.1", rest: "10.6" });
    expect(pressed).toBeGreaterThanOrEqual(TEXT);
    expect(rest).toBeGreaterThanOrEqual(TEXT);
  });
});

describe("the colour sums", () => {
  it("give DESIGN.md's own figures for Calm Cyan", () => {
    expect(distance("#7fe7f0", "#45c9cf")).toBeCloseTo(10.2, 1);
    expect(distance("#7fe7f0", "#6fb1e8")).toBeCloseTo(15.0, 1);
    // The text on the pane, over a white scene: the least it gets.
    expect(contrast(READOUT_TEXT, GLASS["a white scene"])).toBeCloseTo(9.2, 1);
  });

  it("mix as the stylesheet does", () => {
    expect(mix("#ffffff", "#000000", 0.2)).toBe("#333333");
    expect(mix("#a86c5e", "#111111", 1)).toBe("#a86c5e");
  });
});
