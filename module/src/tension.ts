/**
 * Setting the table's tension level from the tab's switch, a keybinding or a Tension key (tension-level.ts).
 * Calm and Tense change the ambience. Battle brings in the Battle deck exactly as its ▶ does, and that sets the
 * level. Calm or Tense during a battle ends it by hand, as Back to A/B does, at that level. Active GM only.
 *
 * Decks A and B follow it between their Calm and Tense queues (deck-queues.ts, decks.followLevel). Other code can
 * listen for TENSION_HOOK ("musicDeck.tension", called with the level and the one before) on the active GM's client.
 */
import { endBattle, inBattle, startBattle } from "./combat";
import { TENSION_HOOK, changeTension, tensionOf } from "./scenes";
import { battleEnds, stepLevel, type TensionLevel } from "./tension-level";

export { TENSION_HOOK };

/** The level now: Calm until it's first set. */
export const tensionLevel = (): TensionLevel => tensionOf().level;

/** Set the level, or "step": Calm and Tense flip, and from Battle it goes back to the level before the battle. */
export async function setTension(choice: TensionLevel | "step"): Promise<void> {
  if (!game.users.activeGM?.isSelf) return;
  const level = choice === "step" ? stepLevel(tensionOf()) : choice;
  if (level === "battle") {
    // The Battle deck sets the level when it comes in; with no battle music it doesn't, and neither does this.
    if (!inBattle()) await startBattle();
    return;
  }
  if (inBattle()) return endBattle({ to: level });
  await changeTension(state => battleEnds(state, level));
}
