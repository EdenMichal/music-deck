import { describe, expect, it, vi } from "vitest";
import { keepLast, partFix } from "../src/ui/part-order";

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

  it("deck view to classic: drops the deck parts and puts only the footer last", () => {
    const present = [...DECK, ...CLASSIC.filter(id => id !== "footer")];
    expect(partFix(present, CLASSIC, "footer")).toEqual({ remove: DECK.filter(id => id !== "footer"), order: ["footer"] });
  });

  it("classic view: leaves Foundry's placement of Currently Playing alone, at the top or the bottom", () => {
    const top = ["header", "controls", "playing", "directory", "footer"];
    const bottom = ["header", "controls", "directory", "playing", "footer"];
    expect(partFix(top, bottom, "footer")).toEqual({ remove: [], order: [] });
    expect(partFix(bottom, top, "footer")).toEqual({ remove: [], order: [] });
    expect(partFix(["header", "footer", "controls", "playing", "directory"], bottom, "footer")).toEqual({ remove: [], order: ["footer"] });
  });

  it("orders only the parts that are there", () => {
    expect(partFix(["footer", "now"], DECK)).toEqual({ remove: [], order: ["now", "footer"] });
    expect(partFix(["now", "footer"], DECK)).toEqual({ remove: [], order: [] });
  });
});

describe("keepLast", () => {
  const box = (...children: string[]) => ({
    children, append: vi.fn(function (this: any, el: any) { this.children = [...this.children.filter((c: any) => c !== el), el]; }),
    get lastElementChild() { return this.children.at(-1) ?? null; },
  }) as any;

  it("puts the way back to the deck view under everything, wherever it was", () => {
    for (const content of [box("back", "header", "footer"), box("header", "back", "footer"), box("header", "footer")]) {
      keepLast(content, "back" as any);
      expect(content.children).toEqual(["header", "footer", "back"]);
    }
  });

  it("leaves it alone when it's there already, so it keeps focus", () => {
    const content = box("header", "footer", "back");
    keepLast(content, "back" as any);
    expect(content.append).not.toHaveBeenCalled();
  });
});
