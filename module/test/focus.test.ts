import { describe, expect, it } from "vitest";
import { mayTakeFocus, takesTyping } from "../src/ui/focus";

describe("takesTyping", () => {
  it("is true for text fields", () => {
    expect(takesTyping({ tagName: "INPUT", type: "text" })).toBe(true);
    expect(takesTyping({ tagName: "INPUT", type: "search" })).toBe(true);
    expect(takesTyping({ tagName: "INPUT" })).toBe(true);
    expect(takesTyping({ tagName: "TEXTAREA" })).toBe(true);
    expect(takesTyping({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });

  it("is false for sliders, buttons, lists and nothing", () => {
    expect(takesTyping({ tagName: "INPUT", type: "range" })).toBe(false);
    expect(takesTyping({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(takesTyping({ tagName: "BUTTON" })).toBe(false);
    expect(takesTyping({ tagName: "OL" })).toBe(false);
    expect(takesTyping(null)).toBe(false);
  });
});

describe("mayTakeFocus", () => {
  it("takes focus left on the page, or on an element a render took away", () => {
    expect(mayTakeFocus(null)).toBe(true);
    expect(mayTakeFocus({ tagName: "BODY" })).toBe(true);
    expect(mayTakeFocus({ tagName: "INPUT", type: "text", isConnected: false })).toBe(true);
  });

  it("takes it from a button or a row, not from a field being typed in", () => {
    expect(mayTakeFocus({ tagName: "BUTTON", isConnected: true })).toBe(true);
    expect(mayTakeFocus({ tagName: "LI", isConnected: true })).toBe(true);
    expect(mayTakeFocus({ tagName: "INPUT", type: "search", isConnected: true })).toBe(false);
    expect(mayTakeFocus({ tagName: "TEXTAREA", isConnected: true })).toBe(false);
  });
});
