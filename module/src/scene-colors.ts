/**
 * Scene colours: the fixed set a sound scene's colour is picked from in the scene editor. Pure, no Foundry.
 *
 * They are earth and stone tones, greyer than the colours that already mean something in the tab (the decks, Ambient,
 * SFX, the play modes, danger, the tension levels and the accent), and each is measured against all of those, over a
 * dark scene and a white one (test/scene-colors.test.ts). A scene stores the hex value, not the swatch's number, so the set can change
 * without touching saved scenes. Always shown beside the scene's name (DESIGN.md "Scene colours", the Letter Rule).
 */
export interface SceneColor {
  /** The name read out for the swatch, with its number. */
  name: string;
  /** As stored on the scene: `#` and six hex digits, lower case. */
  hex: string;
}

export const SCENE_COLORS: readonly SceneColor[] = [
  { name: "Clay", hex: "#a86c5e" },
  { name: "Ochre", hex: "#9e8a53" },
  { name: "Sand", hex: "#e4cfae" },
  { name: "Moss", hex: "#5c875d" },
  { name: "Slate", hex: "#bdcedf" },
  { name: "Heather", hex: "#9e7aa0" },
  { name: "Quartz", hex: "#dfafb8" },
  { name: "Ash", hex: "#9c99a0" },
];
