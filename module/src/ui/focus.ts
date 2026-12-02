/**
 * Where focus goes after a mouse action. ⌘Z / Ctrl+Z reaches the tab's (and the Builder's) undo only while focus is
 * inside it; a click on plain text or a drop that re-renders the list leaves focus on the page, where the key means
 * Foundry's own undo. The app's own element takes focus on a click (tabindex -1), and a drop puts it back inside.
 */

/** The parts of an element this needs; a DOM element has them all. */
export interface FocusTarget { tagName: string; type?: string; isContentEditable?: boolean; isConnected?: boolean }

/** Input types that take no typing. */
const NO_TYPING = new Set(["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"]);

/** True for a control that takes typing: a text input, a textarea, or editable text. */
export function takesTyping(el: FocusTarget | null): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName.toLowerCase();
  return tag === "textarea" || (tag === "input" && !NO_TYPING.has((el.type || "text").toLowerCase()));
}

/** After a drop: may focus move into the app? Yes, unless a field being typed in has it. */
export function mayTakeFocus(active: FocusTarget | null): boolean {
  if (!active || active.isConnected === false || active.tagName.toLowerCase() === "body") return true;
  return !takesTyping(active);
}
