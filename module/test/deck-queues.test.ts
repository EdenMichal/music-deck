import { describe, expect, it } from "vitest";
import { activeQueueOf, deckLevel, levelChangePlan, resumeTarget, wantedQueue, type QueueFacts } from "../src/deck-queues";
import type { TensionState } from "../src/tension-level";

const calm: TensionState = { level: "calm", back: null };
const tense: TensionState = { level: "tense", back: null };
const battleFromCalm: TensionState = { level: "battle", back: "calm" };
const battleFromTense: TensionState = { level: "battle", back: "tense" };

const facts = (over: Partial<QueueFacts> = {}): QueueFacts => ({ calmTracks: 3, tenseTracks: 2, calmPlaying: false, tensePlaying: false, ...over });

describe("deckLevel: the level A and B play at", () => {
  it("is the level, and during a battle the level it goes back to", () => {
    expect(deckLevel(calm)).toBe("calm");
    expect(deckLevel(tense)).toBe("tense");
    expect(deckLevel(battleFromCalm)).toBe("calm");
    expect(deckLevel(battleFromTense)).toBe("tense");
    expect(deckLevel({ level: "battle", back: null })).toBe("calm");
  });
});

describe("wantedQueue: which queue the level asks for", () => {
  it("is Tense at Tense when the deck has Tense tracks", () => {
    expect(wantedQueue(tense, 2)).toBe("tense");
    expect(wantedQueue(battleFromTense, 2)).toBe("tense");
  });

  it("is Calm at Calm, and at every level for a deck with an empty Tense queue", () => {
    expect(wantedQueue(calm, 2)).toBe("calm");
    expect(wantedQueue(battleFromCalm, 2)).toBe("calm");
    for (const state of [calm, tense, battleFromCalm, battleFromTense]) expect(wantedQueue(state, 0)).toBe("calm");
  });
});

describe("activeQueueOf: the queue a deck plays from", () => {
  it("follows the level while the deck is silent, so it flips at once", () => {
    expect(activeQueueOf(calm, facts())).toBe("calm");
    expect(activeQueueOf(tense, facts())).toBe("tense");
  });

  it("is the queue that's playing, whatever the level", () => {
    expect(activeQueueOf(tense, facts({ calmPlaying: true }))).toBe("calm");
    expect(activeQueueOf(calm, facts({ tensePlaying: true }))).toBe("tense");
  });

  it("follows the level for the moment both play, during a switch", () => {
    expect(activeQueueOf(tense, facts({ calmPlaying: true, tensePlaying: true }))).toBe("tense");
    expect(activeQueueOf(calm, facts({ calmPlaying: true, tensePlaying: true }))).toBe("calm");
  });

  it("is always Calm on a deck whose Tense queue is empty, as before", () => {
    expect(activeQueueOf(tense, facts({ tenseTracks: 0 }))).toBe("calm");
    expect(activeQueueOf(tense, facts({ tenseTracks: 0, calmPlaying: true }))).toBe("calm");
  });

  it("waits on the queue of the level a battle goes back to", () => {
    expect(activeQueueOf(battleFromTense, facts())).toBe("tense");
    expect(activeQueueOf(battleFromCalm, facts())).toBe("calm");
  });
});

describe("levelChangePlan: what a level change does to a deck", () => {
  it("fades a playing deck to the other queue", () => {
    expect(levelChangePlan(tense, facts({ calmPlaying: true }))).toEqual({ from: "calm", to: "tense" });
    expect(levelChangePlan(calm, facts({ tensePlaying: true }))).toEqual({ from: "tense", to: "calm" });
  });

  it("does nothing to a cued, paused or silent deck: its queue follows the level by itself", () => {
    expect(levelChangePlan(tense, facts())).toBeNull();
    expect(levelChangePlan(calm, facts())).toBeNull();
  });

  it("does nothing to a deck with an empty Tense queue", () => {
    expect(levelChangePlan(tense, facts({ tenseTracks: 0, calmPlaying: true }))).toBeNull();
  });

  it("leaves a deck playing where the level wants it", () => {
    expect(levelChangePlan(tense, facts({ tensePlaying: true }))).toBeNull();
    expect(levelChangePlan(calm, facts({ calmPlaying: true }))).toBeNull();
  });

  it("doesn't fade to a queue with nothing on it", () => {
    expect(levelChangePlan(calm, facts({ calmTracks: 0, tensePlaying: true }))).toBeNull();
  });

  it("doesn't move A or B when a battle begins: they wait on the queue they were playing", () => {
    expect(levelChangePlan(battleFromCalm, facts({ calmPlaying: true }))).toBeNull();
    expect(levelChangePlan(battleFromTense, facts({ tensePlaying: true }))).toBeNull();
  });
});

describe("resumeTarget: what the end of a battle resumes", () => {
  it("resumes the held track when the deck comes back to the queue it was on", () => {
    expect(resumeTarget("tense", "tense", true)).toBe("held");
    expect(resumeTarget("calm", "calm", true)).toBe("held");
  });

  it("plays the other queue's own track when the level came back elsewhere", () => {
    expect(resumeTarget("tense", "calm", true)).toBe("deck");
    expect(resumeTarget("calm", "tense", false)).toBe("deck");
  });

  it("resumes nothing when the held track was taken off its queue, as before", () => {
    expect(resumeTarget("calm", "calm", false)).toBeNull();
  });
});
