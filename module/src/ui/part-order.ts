/**
 * Keeping a render's parts in order. Foundry replaces a part that is already there in place and appends a new one
 * at the end. After a switch between the classic and deck views, a part both views have (the footer) keeps its
 * old place ahead of the new view's parts, and the old view's other parts linger.
 */

/**
 * What to fix after a render, given the parts present (in page order) and the parts of the current view (in
 * order). `remove`: parts of the other view. `order`: the parts to append, in this order, so they read in the
 * view's order; empty when they already do.
 *
 * With `onlyLast`, the other parts keep the places they have and only that part is made the last one. Foundry
 * places the classic view's parts itself (Currently Playing above or below the playlists, by its setting), so the
 * classic view only needs its footer put back at the end.
 */
export function partFix(
  present: readonly string[], wanted: readonly string[], onlyLast?: string,
): { remove: string[]; order: string[] } {
  const remove = present.filter(id => !wanted.includes(id));
  const kept = present.filter(id => wanted.includes(id));
  if (onlyLast !== undefined) {
    const misplaced = kept.includes(onlyLast) && kept.at(-1) !== onlyLast;
    return { remove, order: misplaced ? [onlyLast] : [] };
  }
  const inOrder = wanted.filter(id => kept.includes(id));
  const order = kept.every((id, i) => id === inOrder[i]) ? [] : inOrder;
  return { remove, order };
}

/** Make `el` the last thing in `box`. One that is there already isn't moved: moving it would take focus off it. */
export function keepLast(box: Element, el: Element): void {
  if (box.lastElementChild !== el) box.append(el);
}
