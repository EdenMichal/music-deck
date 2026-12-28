/** The Play button on a deck's card, and Play now on a track of its queue. Active GM only. */
import { currentSound } from "./channels";
import { endBattle, inBattle, startBattle } from "./combat";
import { channelGains, type PlayDeck } from "./crossfader";
import * as decks from "./decks";
import { getMix } from "./live-gain";
import * as mixer from "./mixer";

/**
 * Whether the crossfader has this deck on air. That ignores the Music level, so at 0% the button still pauses and
 * plays. It also ignores a battle, which silences A and B wherever the fader is: a fade to the deck can't undo that.
 */
export const onAir = (deck: PlayDeck): boolean =>
  channelGains({ ...getMix(), musicVol: 1, muted: false, panic: false, battle: 0 })[deck] > 0.001;

/**
 * ▶/⏸ on a deck card: a playing deck always pauses. A stopped deck plays if the fader has it on air, or fades
 * over to it if not. During a battle, ▶ on A or B ends the battle as Back to A/B does, and brings that deck back.
 */
export async function pressPlay(deck: PlayDeck): Promise<void> {
  const playing = !!currentSound(deck)?.playing;
  // The Battle deck comes in with combat or its own ▶, not the crossfader.
  if (deck === "battle") {
    if (!inBattle()) return startBattle();
    return playing ? decks.pause(deck) : decks.play(deck);
  }
  if (playing) return decks.pause(deck);
  if (inBattle()) return endBattle({ play: { deck } });
  if (onAir(deck)) return decks.play(deck);
  // While a battle blends out, the fader doesn't start the deck it brings in (mixer.ts), so start it here.
  if (getMix().battle > 0) await decks.play(deck);
  return mixer.fadeTo(deck);
}

/** Play now: make it the deck's track and play it; if you can't hear that deck, fade over to it. */
export async function playNow(deck: PlayDeck, soundId: string): Promise<void> {
  // The Battle deck: in a battle, switch track; outside one, bring it in on that track.
  if (deck === "battle") return startBattle({ pick: soundId });
  // On A or B during a battle, it ends the battle, as the deck's ▶ does.
  if (inBattle()) return endBattle({ play: { deck, sound: soundId } });
  await decks.playTrack(deck, soundId);
  if (channelGains({ ...getMix(), muted: false, panic: false, battle: 0 })[deck] <= 0.001) await mixer.fadeTo(deck);
}
