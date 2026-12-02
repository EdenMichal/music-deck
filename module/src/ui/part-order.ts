/**
 * Keeping a render's parts in order. Foundry replaces a part that is already there in place and appends a new one
 * at the end. After a switch between the classic and deck views, a part both views have (the footer) keeps its
 * old place ahead of the new view's parts, and the old view's other parts linger.
 */

/**
 * What to fix after a render, given the parts present (in page order) and the parts of the current view (in
 * order). `remove`: parts of the other view. `order`: the parts to append, in this order, so they read in the
 * view's order; empty when they already do.
 */
export function partFix(present: readonly string[], wanted: readonly string[]): { remove: string[]; order: string[] } {
  const remove = present.filter(id => !wanted.includes(id));
  const kept = present.filter(id => wanted.includes(id));
  const inOrder = wanted.filter(id => kept.includes(id));
  const order = kept.every((id, i) => id === inOrder[i]) ? [] : inOrder;
  return { remove, order };
}
