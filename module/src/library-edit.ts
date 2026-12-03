/**
 * The writes behind organising the Library (library-plan.ts decides, this writes): rename, make, move and delete
 * Foundry's own playlists, playlist folders and tracks. Each returns an Undoable for the shared history, as
 * builder-lists.ts does. Music Deck's own playlists are refused here as well as in the plan.
 *
 * An undo or redo first checks that what it wrote is still as it left it. If it was changed since, here or in
 * Foundry's sidebar, the step is dropped (StepDropped) and nothing is overwritten. A write that fails part-way
 * refuses (StepRefused), so the step and its copy stay and a second try makes only what is still missing.
 */
import { generalChoice, setGeneralChoice } from "./general";
import { StepDropped, StepRefused, type Undoable, type Which } from "./history";
import { FOLDER_MAX_DEPTH, depthOf, foldersUnder, heightOf, nodeOf, type LibTarget, type LibWorld } from "./library-plan";
import { MODULE_ID, channelOf } from "./live-gain";

const SORT_STEP = 100_000;
const CHANGED = "it was changed or deleted since.";
const FAILED = "Foundry didn't take the whole change. Try again.";

const folders = (): any[] => game.folders.filter((f: any) => f.type === "Playlist");
const folderDoc = (id: string | null): any => (id ? folders().find(f => f.id === id) : undefined);
const listDoc = (id: string): any => game.playlists.get(id);
const isCombat = (p: any): boolean => !!p?.getFlag?.(MODULE_ID, "combat");
const folderOf = (doc: any): string | null => doc.folder?.id ?? doc.folder ?? null;

/** Every playlist folder and playlist as Foundry has them, Music Deck's own included, for the plan functions. */
export function readWorld(): LibWorld {
  return {
    folders: folders().map(f => ({ id: f.id, name: f.name, folder: folderOf(f) })),
    playlists: game.playlists.map((p: any) => ({
      id: p.id, name: p.name, folder: folderOf(p), own: !!channelOf(p), combat: isCombat(p),
      sounds: p.sounds.map((s: any) => ({ id: s.id, name: s.name, path: s.path, playing: !!s.playing })),
    })),
  };
}

function docOf(target: LibTarget): any {
  if (target.type === "folder") return folderDoc(target.id);
  const list = listDoc(target.type === "track" ? target.playlist : target.id);
  if (!list || channelOf(list)) return undefined;
  return target.type === "track" ? list.sounds.get(target.id) : list;
}

/** Run a write; if Foundry refuses it, the step stays so it can be tried again. A refusal or a drop of our own passes through. */
async function written<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (err instanceof StepRefused || err instanceof StepDropped) throw err;
    console.error("Music Deck | a Library change didn't go through", err);
    throw new StepRefused(FAILED);
  }
}

/* -------------------------------------------- */
/*  Rename                                      */
/* -------------------------------------------- */

/**
 * Rename a folder, a playlist or a track. `pinGeneral`: General follows this node only because it's named
 * "Ambience", so the choice is stored first and General keeps following it. Undo renames back, then clears the
 * choice again, unless it was changed since.
 */
export async function renameNode(target: LibTarget, to: string, pinGeneral = false): Promise<Undoable | null> {
  const doc = docOf(target);
  if (!doc) return null;
  const from: string = doc.name;
  const node = nodeOf(target);
  const pin = pinGeneral && generalChoice() === "";
  if (pin) await setGeneralChoice(node);
  await doc.update({ name: to });
  const ready = (which: Which) => {
    if (docOf(target)?.name !== (which === "undo" ? to : from)) throw new StepDropped(CHANGED);
  };
  return {
    ready,
    undo: async () => {
      await written(() => docOf(target).update({ name: from }));
      if (pin && generalChoice() === node) await setGeneralChoice("");
    },
    redo: async () => {
      if (pin && generalChoice() === "") await setGeneralChoice(node);
      await written(() => docOf(target).update({ name: to }));
    },
  };
}

/* -------------------------------------------- */
/*  New folder, new playlist                    */
/* -------------------------------------------- */

const isEmpty = (kind: "folder" | "playlist", doc: any): boolean => (kind === "playlist"
  ? doc.sounds.size === 0
  : !folders().some(f => folderOf(f) === doc.id) && !game.playlists.some((p: any) => folderOf(p) === doc.id));

/**
 * Make a folder or a playlist. Undo deletes it, and is refused while something has been put in it since (a playlist
 * made full, from a Files folder, goes with the tracks it was made with but not with ones added later). Redo makes
 * it again with the same id.
 */
async function makeDoc(kind: "folder" | "playlist", data: Record<string, unknown>, madeFull = false): Promise<{ id: string; edit: Undoable } | null> {
  const cls = kind === "folder" ? foundry.documents.Folder : foundry.documents.Playlist;
  const doc = await cls.create(kind === "folder" ? { ...data, type: "Playlist" } : data);
  if (!doc) return null;
  const id: string = doc.id;
  const now = () => (kind === "folder" ? folderDoc(id) : listDoc(id));
  let copy: any = doc.toObject();
  // What it was made with. Anything else in it arrived since, and an undo would take that too.
  const made = new Set<string>(kind === "playlist" ? doc.sounds.map((s: any) => s.id) : []);
  const added = (live: any): boolean => (kind === "playlist" ? live.sounds.some((s: any) => !made.has(s.id)) : !isEmpty(kind, live));
  return {
    id,
    edit: {
      ready: which => {
        const live = now();
        if (which === "redo") {
          if (live) throw new StepDropped("it's back already.");
          return;
        }
        if (!live) throw new StepDropped("it's already gone.");
        if (kind === "playlist" && live.sounds.some((s: any) => s.playing)) throw new StepRefused("a track in it is playing. Stop it first.");
        if (madeFull ? added(live) : !isEmpty(kind, live)) throw new StepRefused("it has something in it now. Move or delete that first.");
      },
      undo: async () => {
        const live = now();
        copy = live.toObject();
        await written(() => live.delete());
      },
      redo: async () => {
        // The folder it sat in may have gone meanwhile: then it comes back at the top level.
        const folder = folderDoc(copy.folder) ? copy.folder : null;
        await written(() => cls.create({ ...copy, folder }, { keepId: true }));
      },
    },
  };
}

export const makeNode = (kind: "folder" | "playlist", parent: string | null, name: string) => makeDoc(kind, { name, folder: parent });

/** A playlist holding these files, in this order. */
export function makePlaylist(name: string, tracks: readonly { name: string; path: string }[], folder: string | null = null) {
  return makeDoc("playlist", { name, folder, sounds: tracks.map((t, i) => ({ name: t.name, path: t.path, sort: (i + 1) * SORT_STEP })) }, true);
}

/* -------------------------------------------- */
/*  Move                                        */
/* -------------------------------------------- */

/**
 * Move one sound to another playlist: made there first, then deleted here, so a failure never loses it. It keeps
 * its id (or takes `wantId`, the one it had there before) unless the playlist already holds that id (duplicated
 * playlists do), where Foundry's server would throw. Returns the id it has there.
 */
async function moveSound(from: any, soundId: string, to: any, sort?: number, wantId?: string): Promise<string> {
  const data = from.sounds.get(soundId).toObject();
  if (wantId) data._id = wantId;
  const keepId = !to.sounds.has(data._id);
  if (!keepId) delete data._id;
  data.sort = sort ?? Math.max(0, ...to.sounds.map((s: any) => s.sort ?? 0)) + SORT_STEP;
  const [made] = await to.createEmbeddedDocuments("PlaylistSound", [data], { keepId });
  // Foundry can resolve with nothing made (another module's hook said no). Then it stays where it is.
  if (!made) throw new Error("Foundry didn't make the moved track");
  try {
    await from.deleteEmbeddedDocuments("PlaylistSound", [soundId]);
  } catch (err) {
    // It stays where it was: take the copy back off.
    await to.deleteEmbeddedDocuments("PlaylistSound", [made.id]).catch(() => {});
    throw err;
  }
  return made.id;
}

/**
 * Move a track to the playlist `dest`, or a playlist or folder into the folder `dest` (null: the top level). The
 * plan has checked it may. Null when what was to move, or where to, has gone.
 */
export async function moveNode(target: LibTarget, dest: string | null): Promise<Undoable | null> {
  if (target.type === "track") {
    const from = listDoc(target.playlist), to = dest ? listDoc(dest) : undefined;
    const sound = from?.sounds.get(target.id);
    if (!sound || !to || channelOf(from) || channelOf(to)) return null;
    if (sound.playing) throw new StepRefused("it's playing. Stop it first.");
    const home = { playlist: target.playlist, id: target.id, sort: sound.sort as number };
    const away = { playlist: to.id as string, id: await moveSound(from, target.id, to) };
    const first = away.id;
    const ready = (which: Which) => {
      const [here, there] = which === "undo" ? [away, home] : [home, away];
      const holds = listDoc(here.playlist), takes = listDoc(there.playlist);
      const live = holds?.sounds.get(here.id);
      if (!live || !takes) throw new StepDropped(CHANGED);
      if (live.playing) throw new StepRefused("it's playing. Stop it first.");
    };
    return {
      ready,
      // Each way it asks for the id it first had there, so a link to it works again where it can.
      undo: async () => { home.id = await written(() => moveSound(listDoc(away.playlist), away.id, listDoc(home.playlist), home.sort, target.id)); },
      redo: async () => { away.id = await written(() => moveSound(listDoc(home.playlist), home.id, listDoc(away.playlist), undefined, first)); },
    };
  }

  const doc = docOf(target);
  if (!doc || (dest !== null && !folderDoc(dest))) return null;
  const from = folderOf(doc);
  await doc.update({ folder: dest });
  const ready = (which: Which) => {
    const live = docOf(target);
    const [at, back] = which === "undo" ? [dest, from] : [from, dest];
    if (!live || folderOf(live) !== at) throw new StepDropped(CHANGED);
    if (back !== null && !folderDoc(back)) throw new StepDropped("the folder it was in has gone.");
    if (target.type !== "folder" || back === null) return;
    // Foundry's server checks neither when a folder is moved: where it goes back to may now be inside it, or too deep.
    const world = readWorld();
    if (foldersUnder(world, target.id).some(f => f.id === back)) throw new StepDropped("the folder it was in is now inside it.");
    if (depthOf(world, back) + heightOf(world, target.id) > FOLDER_MAX_DEPTH) throw new StepDropped("it would sit deeper than Foundry allows now.");
  };
  return {
    ready,
    undo: () => written(() => docOf(target).update({ folder: from })),
    redo: () => written(() => docOf(target).update({ folder: dest })),
  };
}

/* -------------------------------------------- */
/*  Delete                                      */
/* -------------------------------------------- */

/** What a delete took: full copies, folders top down. */
interface Removed { folders: any[]; playlists: any[]; sound?: { playlist: string; data: any } }

/** A folder and every folder under it, top down, from the real documents. */
function subfolders(id: string): any[] {
  const top = folderDoc(id);
  if (!top) return [];
  const out = [top];
  for (let i = 0; i < out.length; i++) for (const f of folders()) if (folderOf(f) === out[i].id && !out.includes(f)) out.push(f);
  return out;
}

/**
 * Delete now, and return the copy. Everything is read from Foundry's documents, not the Library's tree, which hides
 * Music Deck's own playlists: a folder holding one of those, or the Combat playlist, is refused, and so is anything
 * with a track playing.
 */
async function remove(target: LibTarget): Promise<Removed> {
  if (target.type === "track") {
    const list = listDoc(target.playlist);
    const sound = list && !channelOf(list) ? list.sounds.get(target.id) : undefined;
    if (!sound) throw new StepDropped(CHANGED);
    if (sound.playing) throw new StepRefused("it's playing. Stop it first.");
    const data = sound.toObject();
    await list.deleteEmbeddedDocuments("PlaylistSound", [target.id]);
    return { folders: [], playlists: [], sound: { playlist: target.playlist, data } };
  }
  const dirs = target.type === "folder" ? subfolders(target.id) : [];
  const lists: any[] = target.type === "playlist" ? [listDoc(target.id)].filter(Boolean)
    : game.playlists.filter((p: any) => dirs.some(f => f.id === folderOf(p)));
  if (target.type === "folder" ? !dirs.length : !lists.length) throw new StepDropped(CHANGED);
  if (lists.some(p => channelOf(p) || isCombat(p))) throw new StepRefused("one of Music Deck's own playlists is in it.");
  if (lists.some(p => p.sounds.some((s: any) => s.playing))) throw new StepRefused("a track in it is playing. Stop it first.");
  const removed: Removed = { folders: dirs.map(f => f.toObject()), playlists: lists.map(p => p.toObject()) };
  // By the copy's ids, and never with Foundry's deleteContents: that would take every playlist under the folder on
  // the server, ones that arrived since the copy too. Anything not listed moves up a level instead.
  if (lists.length) await foundry.documents.Playlist.deleteDocuments(lists.map(p => p.id));
  try {
    if (dirs.length) await dirs[0].delete({ deleteSubfolders: true });
  } catch (err) {
    // Its playlists are gone already and this copy is all that's left of them, so the step is kept: undo brings
    // them back into the folder that stayed.
    console.error("Music Deck | the folder's playlists were deleted, but the folder itself wasn't", err);
  }
  return removed;
}

/** Put a delete back, with the ids it had. Only what is missing is made, so a second try finishes a failed first. */
async function restore(removed: Removed): Promise<void> {
  if (removed.sound) {
    const list = listDoc(removed.sound.playlist);
    if (!list.sounds.has(removed.sound.data._id)) await list.createEmbeddedDocuments("PlaylistSound", [removed.sound.data], { keepId: true });
    return;
  }
  const world = readWorld();
  for (const [i, data] of removed.folders.entries()) {
    if (folderDoc(data._id)) continue;
    let folder: string | null = folderDoc(data.folder) ? data.folder : null;
    // Its old place is gone, or is now too deep for it: back at the top level. Only the first can be out of place.
    if (i === 0 && folder !== null) {
      const height = heightOf({ ...world, folders: removed.folders.map(f => ({ id: f._id, name: f.name, folder: f.folder ?? null })) }, data._id);
      if (depthOf(world, folder) + height > FOLDER_MAX_DEPTH) folder = null;
    }
    await foundry.documents.Folder.create({ ...data, folder }, { keepId: true });
  }
  const missing = removed.playlists.filter(p => !listDoc(p._id)).map(p => ({ ...p, folder: folderDoc(p.folder) ? p.folder : null }));
  if (missing.length) await foundry.documents.Playlist.createDocuments(missing, { keepId: true });
}

/**
 * Delete a track, a playlist with its tracks, or a folder with every folder and playlist under it. Undo puts it
 * all back with the same ids, so a journal link to one of its tracks works again. Throws StepRefused or
 * StepDropped (with the reason) when it can't.
 */
export async function deleteNode(target: LibTarget): Promise<Undoable> {
  let removed = await remove(target);
  const back = () => (removed.sound
    ? !!listDoc(removed.sound.playlist)?.sounds.has(removed.sound.data._id)
    : removed.folders.every(f => folderDoc(f._id)) && removed.playlists.every(p => listDoc(p._id)));
  // What it holds now, as ids: its folders, its playlists and their tracks. A redo deletes only what the undo put back.
  const same = (ids: Iterable<string>, copy: any[]) => { const now = [...ids]; return now.length === copy.length && copy.every(c => now.includes(c._id)); };
  const unchanged = (): boolean => {
    if (removed.sound) return true;
    const dirs = target.type === "folder" ? subfolders(target.id) : [];
    const lists: any[] = target.type === "folder" ? game.playlists.filter((p: any) => dirs.some(f => f.id === folderOf(p))) : removed.playlists.map(p => listDoc(p._id));
    return same(dirs.map(f => f.id), removed.folders) && same(lists.map(p => p.id), removed.playlists)
      && removed.playlists.every(p => same(listDoc(p._id).sounds.map((s: any) => s.id), p.sounds ?? []));
  };
  return {
    ready: which => {
      if (which === "undo") {
        // A track needs its playlist. A playlist or folder whose place has gone comes back at the top level.
        if (removed.sound && !listDoc(removed.sound.playlist)) throw new StepDropped("its playlist has gone.");
        if (back()) throw new StepDropped("it's back already.");
        return;
      }
      if (!back() || !unchanged()) throw new StepDropped(CHANGED);
    },
    undo: () => written(async () => {
      await restore(removed);
      // Foundry can resolve with less made than asked. The copy stays for another try.
      if (!back()) throw new StepRefused(FAILED);
    }),
    // Checked again as it goes: nothing in it may be playing.
    redo: async () => { removed = await written(() => remove(target)); },
  };
}
