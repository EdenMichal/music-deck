/**
 * The frosted glass behind Music Deck's panes: how dark it is, and the setting that turns it off.
 *
 * The stylesheet (styles/deck-look.css) blurs the scene behind a pane and multiplies its brightness by --md-dim.
 * A bright scene needs darker glass for the text to stay readable, so the number follows the scene on screen.
 */
import { MODULE_ID } from "./live-gain";

/** Set on <html> while the glass is off: every pane is a solid warm black. */
export const SOLID_CLASS = "md-solid";

/** What to multiply the blurred scene by, for a scene whose bright parts have this brightness (0 to 1). */
export const dimFor = (brightness: number): number =>
  Math.round(Math.min(.7, Math.max(.3, .34 / Math.max(brightness, .01))) * 100) / 100;

/** How bright a picture's bright parts are, 0 to 1: nine tenths of its pixels are darker. 1 when there are none. */
export function brightnessOf(pixels: Uint8ClampedArray): number {
  const light: number[] = [];
  for (let i = 0; i + 3 < pixels.length; i += 4) light.push((.2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2]) / 255);
  if (!light.length) return 1;
  light.sort((a, b) => a - b);
  return light[Math.floor((light.length - 1) * .9)];
}

/** Where a scene's thumbnail is served. A full web address or a data: one is used as it is. */
export const thumbUrl = (thumb: string): string => /^([a-z][a-z\d+.-]*:|\/\/)/i.test(thumb) ? thumb : foundry.utils.getRoute(thumb);

/** Foundry's own grey, for a scene with no background colour. */
const NO_COLOR = "#999999";

/** A thumbnail is see-through where the scene has no map, so the scene's colour goes under it. */
async function measure(src: string, color: string): Promise<number> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  const size = 24;
  const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = color;
  g.fillRect(0, 0, size, size);
  g.drawImage(img, 0, 0, size, size);
  return brightnessOf(g.getImageData(0, 0, size, size).data);
}

/** A scene with no thumbnail, or one that can't be read, counts as a bright one, so the text stays readable. */
const UNKNOWN = .8;
let latest = 0;

/** Measure the scene on screen by its thumbnail. A slow answer for a scene you have since left is dropped. */
async function followScene(): Promise<void> {
  const mine = ++latest;
  const scene = canvas.scene, thumb = scene?.thumb;
  const color = String(scene?.initialLevel?.background?.color ?? NO_COLOR);
  const brightness = thumb ? await measure(thumbUrl(thumb), color).catch(() => UNKNOWN) : UNKNOWN;
  if (mine === latest) document.documentElement.style.setProperty("--md-dim", String(dimFor(brightness)));
}

const show = (on: boolean) => document.documentElement.classList.toggle(SOLID_CLASS, !on);

export function registerGlass(): void {
  game.settings.register(MODULE_ID, "glass", {
    name: "Frosted glass",
    hint: "Music Deck's panels blur the scene behind them. Turn this off if Foundry feels slow with them open.",
    scope: "client", config: true, type: Boolean, default: true,
    onChange: show,
  });
  show(game.settings.get(MODULE_ID, "glass"));
  Hooks.on("canvasReady", () => void followScene());
}
