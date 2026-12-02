import { describe, expect, it } from "vitest";
import { partFix } from "../src/ui/part-order";

const DECK = ["now", "tabs", "music", "ambient", "sfx", "library", "libraryList", "footer"];
const CLASSIC = ["header", "controls", "playing", "directory", "footer"];

describe("partFix", () => {
  it("changes nothing when the parts are in order", () => {
    expect(partFix(DECK, DECK)).toEqual({ remove: [], order: [] });
  });

  it("classic view and back: drops the classic parts and puts the shared footer last", () => {
    const present = ["header", "controls", "playing", "directory", "footer", "now", "tabs", "music", "ambient", "sfx", "library", "libraryList"];
    expect(partFix(present, DECK)).toEqual({ remove: ["header", "controls", "playing", "directory"], order: DECK });
  });

  it("deck view to classic: the footer goes after the classic parts", () => {
    const present = [...DECK, ...CLASSIC.filter(id => id !== "footer")];
    expect(partFix(present, CLASSIC)).toEqual({ remove: DECK.filter(id => id !== "footer"), order: CLASSIC });
  });

  it("orders only the parts that are there", () => {
    expect(partFix(["footer", "now"], DECK)).toEqual({ remove: [], order: ["now", "footer"] });
    expect(partFix(["now", "footer"], DECK)).toEqual({ remove: [], order: [] });
  });
});
