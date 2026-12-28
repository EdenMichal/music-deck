/**
 * Organising the Library from the Builder: rename, make, move and delete Foundry's own playlists, playlist folders
 * and tracks, and make a playlist from a Files folder. library-plan.ts decides and library-edit.ts writes; this
 * gates on the active GM, asks before a delete that takes something with it, tells the GM what was refused, and
 * records each change in the shared history, as list-actions.ts does for the lists.
 */
import { battleSource } from "../combat";
import { followsFolder, generalChoice, generalLayers, generalSource } from "../general";
import { StepDropped, StepRefused, type Undoable } from "../history";
import { randomPadSources } from "../layers";
import { deleteNode, makeNode, makePlaylist, moveNode, readWorld, renameNode } from "../library-edit";
import {
  LIB_GONE, createPlan, deletePlan, deleteQuestion, movePlan, nameOf, playlistFromFolderPlan, plural, renamePlan, type LibTarget, type LibUses,
} from "../library-plan";
import { nodeFor } from "../library-sources";
import { tracksUnder } from "../library-tree";
import { activeGMOnly, history } from "./shared";
import { confirmDialog } from "./look";

const GM_ONLY = "change the Library";
const KIND = { folder: "the folder ", playlist: "the playlist ", track: "" } as const;
const quoted = (name: string): string => `“${name}”`;
const escape = (text: string): string => foundry.utils.escapeHTML(text);

/** What points at the Library now: the battle music, what General follows, and the random pads. */
export function libraryUses(): LibUses {
  const general = generalSource();
  return {
    battle: battleSource(),
    general,
    generalFree: generalChoice() === "",
    generalLayers: general ? generalLayers().filter(followsFolder).map((s: any) => ({ path: s.path as string, playing: !!s.playing })) : [],
    randomPads: randomPadSources(),
  };
}

/** A write the writer refused or found changed: say why, in the words that follow "couldn't …:". */
function told(what: string, err: unknown): null {
  if (!(err instanceof StepRefused || err instanceof StepDropped)) throw err;
  ui.notifications.warn(`Music Deck couldn't ${what}: ${err.message}`);
  return null;
}

function record(label: string, done: string, undone: string, edit: Undoable): true {
  history.push({ label, done, undone, ...edit });
  return true;
}

/** Rename a folder, a playlist or a track. True when it was renamed. */
export async function renameInLibrary(target: LibTarget, name: string): Promise<boolean> {
  if (!activeGMOnly(GM_ONLY)) return false;
  const plan = renamePlan(readWorld(), target, name, libraryUses());
  if (plan.kind === "none") return false;
  if (plan.kind === "refuse") return void ui.notifications.warn(plan.reason), false;
  const edit = await renameNode(target, plan.to, plan.pinGeneral);
  if (!edit) return void ui.notifications.warn(LIB_GONE), false;
  if (plan.note) ui.notifications.info(`Music Deck: ${plan.note}`);
  return record(quoted(plan.to), `Renamed ${quoted(plan.from)} to ${quoted(plan.to)}`, `Renamed ${quoted(plan.to)} back to ${quoted(plan.from)}`, edit);
}

/** Make a folder or a playlist inside the folder `parent` (null: the top level). Returns the new one, to rename. */
export async function newInLibrary(what: "folder" | "playlist", parent: string | null): Promise<LibTarget | null> {
  if (!activeGMOnly(GM_ONLY)) return null;
  const plan = createPlan(readWorld(), what, parent);
  if (plan.kind === "refuse") return void ui.notifications.warn(plan.reason), null;
  const made = await makeNode(what, plan.parent, plan.name);
  if (!made) return null;
  record(quoted(plan.name), `Made ${KIND[what]}${quoted(plan.name)}`, `Took ${KIND[what]}${quoted(plan.name)} away`, made.edit);
  return { type: what, id: made.id };
}

/** Move a track to the playlist `dest`, or a playlist or folder into the folder `dest` (null: the top level). */
export async function moveInLibrary(target: LibTarget, dest: string | null): Promise<boolean> {
  if (!activeGMOnly(GM_ONLY)) return false;
  const plan = movePlan(readWorld(), target, dest, libraryUses());
  if (plan.kind === "none") return false;
  if (plan.kind === "refuse") return void ui.notifications.warn(plan.reason), false;
  let edit: Undoable | null;
  try {
    edit = await moveNode(target, dest);
  } catch (err) {
    return !!told(`move ${quoted(plan.name)}`, err);
  }
  if (!edit) return void ui.notifications.warn(LIB_GONE), false;
  if (plan.note) ui.notifications.info(`Music Deck: ${plan.note}`);
  const to = target.type === "track" ? quoted(plan.toLabel) : plan.to === null ? "the top level" : quoted(plan.toLabel);
  const from = target.type === "track" ? quoted(plan.fromLabel) : plan.from === null ? "the top level" : quoted(plan.fromLabel);
  return record(quoted(plan.name), `Moved ${quoted(plan.name)} to ${to}`, `Moved ${quoted(plan.name)} back to ${from}`, edit);
}

/**
 * Delete a track, a playlist with its tracks, or a folder with all that's in it. A track goes at once; the others
 * ask first, with what goes too and what depends on it. Undo puts it back, until Foundry reloads.
 */
export async function deleteFromLibrary(target: LibTarget): Promise<boolean> {
  if (!activeGMOnly(GM_ONLY)) return false;
  const world = readWorld();
  const plan = deletePlan(world, target, libraryUses());
  if (plan.kind === "refuse") return void ui.notifications.warn(plan.reason), false;
  if (plan.confirm) {
    const lines = [deleteQuestion(plan), ...plan.warnings, "Undo puts it back, until you reload Foundry or make 25 more changes."];
    const title = target.type === "folder" ? "Delete folder" : "Delete playlist";
    const ok = await confirmDialog({
      title, yes: title, no: "Keep it", risky: true,
      content: lines.map(line => `<p>${escape(line)}</p>`).join(""),
    });
    if (!ok) return false;
  }
  let edit: Undoable;
  try {
    edit = await deleteNode(target);
  } catch (err) {
    return !!told(`delete ${quoted(plan.name)}`, err);
  }
  const what = `${KIND[target.type]}${quoted(plan.name)}`;
  const list = target.type === "track" ? nameOf(world, { type: "playlist", id: target.playlist }) : undefined;
  return list === undefined
    ? record(what, `Deleted ${what}`, `Put ${what} back`, edit)
    : record(what, `Deleted ${what} from ${quoted(list)}`, `Put ${what} back in ${quoted(list)}`, edit);
}

/**
 * Make a Foundry playlist from a Files folder: every file in it and under it, each once, in the Library's order.
 * It lands at the top level of Playlists. Returns the new playlist.
 */
export async function playlistFromFolder(node: string): Promise<LibTarget | null> {
  if (!activeGMOnly(GM_ONLY)) return null;
  const folder = node.startsWith("files:") ? nodeFor(node) : undefined;
  if (!folder) return void ui.notifications.warn(LIB_GONE), null;
  const plan = playlistFromFolderPlan(folder.name, tracksUnder(folder));
  if (plan.kind === "refuse") return void ui.notifications.warn(plan.reason), null;
  const files = plural(plan.tracks.length, "file");
  if (plan.confirm) {
    const ok = await confirmDialog({
      title: "Make a playlist", yes: "Make playlist", no: "Cancel",
      content: `<p>${escape(`Make the playlist ${quoted(plan.name)} from all ${files}?`)}</p>`,
    });
    if (!ok) return null;
  }
  const made = await makePlaylist(plan.name, plan.tracks);
  if (!made) return null;
  record(quoted(plan.name), `Made the playlist ${quoted(plan.name)} from ${files}`, `Took the playlist ${quoted(plan.name)} away`, made.edit);
  ui.notifications.info(`Music Deck: made the playlist ${quoted(plan.name)} from ${files}. It's at the top level of Playlists.`);
  return { type: "playlist", id: made.id };
}
