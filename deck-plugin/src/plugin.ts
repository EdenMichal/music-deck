import streamDeck from "@elgato/streamdeck";
import { AmbientDial, MusicDial, SceneMixDial, SfxDial } from "./actions/dials";
import { AmbientLayer, AutoFade, DeckNext, GoToCue, NextPhase, Panic, SceneCombo, Score, SetTrack, SfxPad, SoundScene, Tension } from "./actions/keys";
import { link } from "./plugin-link";

streamDeck.logger.setLevel("info");

for (const action of [new MusicDial(), new AmbientDial(), new SfxDial(), new SceneMixDial(), new SfxPad(), new AutoFade(), new Panic(), new DeckNext(), new SetTrack(), new AmbientLayer(), new SoundScene(), new SceneCombo(), new GoToCue(), new NextPhase(), new Tension(), new Score()]) {
  streamDeck.actions.registerAction(action);
}

await streamDeck.connect();
await link.start();
