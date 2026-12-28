/**
 * SFX pads fade in when pressed and fade out when pressed again. Every client does it from Foundry's own synced
 * `playing` state, through our PlaylistSound subclass (main.ts), so everyone hears the same fades.
 *
 * It isn't the playlist's own Foundry fade, for two reasons: that one also fades the end of every sound, and its cap
 * for short sounds rounds up to a whole second, which would swallow a half-second click.
 */
import { cueEnd, type Cue } from "./cues";
import { MODULE_ID, channelOf } from "./live-gain";

const PAD_FADE = "sfxFade";

export function registerPadFadeSettings(): void {
  game.settings.register(MODULE_ID, PAD_FADE, {
    name: "SFX fade (seconds)",
    hint: "An SFX pad fades in over this long when you press it, and fades out when you press it again. A short sound fades in faster. 0 starts and stops it straight away.",
    scope: "world", config: true, type: Number, range: { min: 0, max: 5, step: 0.25 }, default: 1,
  });
}

/** The fade-in for a sound this long: never more than its first quarter, so a short sound is still heard. */
export const fadeInMs = (fade: number, seconds: number | undefined): number =>
  (Number.isFinite(seconds) ? Math.min(fade, Math.round(seconds! * 250)) : fade);

export const isPad = (ps: any): boolean => channelOf(ps?.parent) === "sfx";

/** What a pad plays, in seconds: its cue, or the whole file. Undefined until the file has loaded. */
function padLength(sound: any): number | undefined {
  const cue: Cue | null | undefined = sound?.cue;
  return cue ? cueEnd(cue, sound.fileDuration) - cue.start : sound?.duration;
}

/** A pad's fade: in while it's meant to play, out once it isn't. */
export function padFade(ps: any): number {
  const fade = (Number(game.settings.get(MODULE_ID, PAD_FADE)) || 0) * 1000;
  return ps.playing ? fadeInMs(fade, padLength(ps.sound)) : fade;
}

/**
 * A pad pressed again while it still fades out: Foundry would start it only once the fade is over. Give it a fresh
 * Sound, so it starts now while the old one fades out by itself.
 */
export function restartFadingPad(ps: any): void {
  if (ps.playing && ps.sound?._state === foundry.audio.Sound.STATES.STOPPING) ps.sound = ps._createSound();
}
