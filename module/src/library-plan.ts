/**
 * Organising the Library from the Builder: what a rename, a new folder or playlist, a move or a delete of one of
 * Foundry's playlists, playlist folders or tracks would do, and whether it may. Pure: library-edit.ts writes what
 * these decide, and ui/library-actions.ts asks, tells and records.
 *
 * The world here is every playlist folder and every playlist as Foundry has them, Music Deck's own included (the
 * decks, Ambient and SFX, which the Library hides), so a folder that only looks empty isn't taken for one.
 */

export interface LibSound { id: string; name: string; path: string; playing: boolean }
export interface LibPlaylist {
  id: string; name: string; folder: string | null; sounds: LibSound[];
  /** One of Music Deck's own: a deck's queue, Ambient or SFX. Never renamed, moved or deleted here. */
  own: boolean;
  /** The Combat playlist: it shows in the Library and takes tracks, but keeps its name and can't be deleted. */
  combat: boolean;
}
export interface LibDir { id: string; name: string; folder: string | null }
export interface LibWorld { folders: LibDir[]; playlists: LibPlaylist[] }

export type LibTarget =
  | { type: "folder"; id: string }
  | { type: "playlist"; id: string }
  | { type: "track"; playlist: string; id: string };

/** What points at the Library from outside it. Nodes are "folder:<id>" or "playlist:<id>", as in library-tree.ts. */
export interface LibUses {
  /** The node chosen for battle music, or "" (the Combat playlist). */
  battle: string;
  /** The node General follows now, or "". */
  general: string;
  /** No choice is stored for General: it follows whatever is named "Ambience". */
  generalFree: boolean;
  /** The General layers that follow that node. */
  generalLayers: { path: string; playing: boolean }[];
  /** Each random SFX pad's node. */
  randomPads: string[];
}

/** Foundry's limit on nested folders. Its server checks it when a folder is made, not when one is moved. */
export const FOLDER_MAX_DEPTH = 4;
/** Making a playlist from more files than this asks first. */
export const PLAYLIST_CONFIRM_OVER = 100;
export const TOP_LEVEL = "Top level";

export const LIB_GONE = "Music Deck: that has changed or gone since you opened the menu. Nothing was done.";
export const LIB_OWN = "Music Deck: that playlist is one of Music Deck's own, so it stays as it is.";
export const LIB_OWN_INSIDE = "Music Deck: Music Deck's own playlists are in this folder. Move them out in Foundry's sidebar first.";
export const LIB_COMBAT_INSIDE = "Music Deck: the Combat playlist is in this folder. Move it out first.";
export const LIB_COMBAT_RENAME = "Music Deck: the Combat playlist keeps its name.";
export const LIB_COMBAT_DELETE = "Music Deck: the Combat playlist can't be deleted. Music Deck would only make it again.";
export const LIB_DEPTH = `Music Deck: Foundry allows folders ${FOLDER_MAX_DEPTH} levels deep, and that would be deeper.`;
export const LIB_INSIDE_ITSELF = "Music Deck: a folder can't go inside itself.";
export const LIB_NO_NAME = "Music Deck: a name can't be empty.";
export const LIB_NO_FILES = "Music Deck: there are no files in that folder.";
export const libPlaying = (name: string): string => `Music Deck: “${name}” is playing. Stop it first.`;
export const libPlayingIn = (name: string): string => `Music Deck: a track in “${name}” is playing. Stop it first.`;

export const nodeOf = (target: LibTarget): string => (target.type === "track" ? `playlist:${target.playlist}` : `${target.type}:${target.id}`);
/** The folder or playlist a Library node id names; null for the top, a Files folder or anything else. */
export function targetOfNode(node: string): LibTarget | null {
  const at = node.indexOf(":");
  const type = node.slice(0, at), id = node.slice(at + 1);
  return (type === "folder" || type === "playlist") && id ? { type, id } : null;
}
/** One row of the Library, for which row is being renamed: a node's id, or a track's playlist and id. */
export const rowKey = (target: LibTarget): string => (target.type === "track" ? `track:${target.playlist}:${target.id}` : nodeOf(target));
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

const dirOf = (world: LibWorld, id: string | null) => (id ? world.folders.find(f => f.id === id) : undefined);
const listOf = (world: LibWorld, id: string) => world.playlists.find(p => p.id === id);

/** How deep a folder sits: 1 at the top level, 0 for the top level itself. A broken chain ends where it breaks. */
export function depthOf(world: LibWorld, id: string | null): number {
  let depth = 0;
  const seen = new Set<string>();
  for (let f = dirOf(world, id); f && !seen.has(f.id); f = dirOf(world, f.folder)) { seen.add(f.id); depth++; }
  return depth;
}

/** A folder and every folder under it, top down. */
export function foldersUnder(world: LibWorld, id: string): LibDir[] {
  const top = dirOf(world, id);
  if (!top) return [];
  const out = [top];
  for (let i = 0; i < out.length; i++) for (const f of world.folders) if (f.folder === out[i].id && !out.includes(f)) out.push(f);
  return out;
}

/** How many levels a folder takes up: 1 with no folders in it. */
export function heightOf(world: LibWorld, id: string): number {
  const base = depthOf(world, id);
  return Math.max(1, ...foldersUnder(world, id).map(f => depthOf(world, f.id) - base + 1));
}

/** The playlists in a folder or anywhere under it. */
export function playlistsUnder(world: LibWorld, id: string): LibPlaylist[] {
  const ids = new Set(foldersUnder(world, id).map(f => f.id));
  return world.playlists.filter(p => p.folder !== null && ids.has(p.folder));
}

/** A folder's place as words: "Campaign / Taverns". */
export function pathLabel(world: LibWorld, id: string | null): string {
  const names: string[] = [];
  const seen = new Set<string>();
  for (let f = dirOf(world, id); f && !seen.has(f.id); f = dirOf(world, f.folder)) { seen.add(f.id); names.unshift(f.name); }
  return names.join(" / ");
}

/** What a target is called, or undefined when it's gone. */
export function nameOf(world: LibWorld, target: LibTarget): string | undefined {
  if (target.type === "folder") return dirOf(world, target.id)?.name;
  if (target.type === "playlist") return listOf(world, target.id)?.name;
  return listOf(world, target.playlist)?.sounds.find(s => s.id === target.id)?.name;
}

/** The nodes a target takes with it: itself and, for a folder, every folder and playlist under it. */
function nodesIn(world: LibWorld, target: LibTarget): Set<string> {
  if (target.type === "track") return new Set();
  if (target.type === "playlist") return new Set([`playlist:${target.id}`]);
  return new Set([...foldersUnder(world, target.id).map(f => `folder:${f.id}`), ...playlistsUnder(world, target.id).map(p => `playlist:${p.id}`)]);
}

/** The tracks a target takes with it. */
function soundsIn(world: LibWorld, target: LibTarget): LibSound[] {
  if (target.type === "track") return listOf(world, target.playlist)?.sounds.filter(s => s.id === target.id) ?? [];
  if (target.type === "playlist") return listOf(world, target.id)?.sounds ?? [];
  return playlistsUnder(world, target.id).flatMap(p => p.sounds);
}

/** True when a playlist is the node, or sits anywhere under it. */
function playlistWithin(world: LibWorld, playlist: LibPlaylist, node: string): boolean {
  if (node === `playlist:${playlist.id}`) return true;
  if (!node.startsWith("folder:") || playlist.folder === null) return false;
  return foldersUnder(world, node.slice("folder:".length)).some(f => f.id === playlist.folder);
}

/* -------------------------------------------- */
/*  Rename                                      */
/* -------------------------------------------- */

export type RenamePlan =
  | { kind: "none" }
  | { kind: "refuse"; reason: string }
  | {
    kind: "rename"; target: LibTarget; from: string; to: string;
    /** General follows this node only by its name "Ambience": store the choice first, so the rename doesn't lose it. */
    pinGeneral: boolean;
    /** Something the GM should know as it's done. */
    note?: string;
  };

export function renamePlan(world: LibWorld, target: LibTarget, name: string, uses: LibUses): RenamePlan {
  const from = nameOf(world, target);
  if (from === undefined) return { kind: "refuse", reason: LIB_GONE };
  const list = target.type === "folder" ? undefined : listOf(world, target.type === "track" ? target.playlist : target.id);
  if (list?.own) return { kind: "refuse", reason: LIB_OWN };
  if (target.type === "playlist" && list?.combat) return { kind: "refuse", reason: LIB_COMBAT_RENAME };
  const to = name.trim();
  if (!to) return { kind: "refuse", reason: LIB_NO_NAME };
  if (to === from) return { kind: "none" };
  const node = nodeOf(target);
  const pinGeneral = target.type !== "track" && uses.generalFree && uses.general === node;
  let note: string | undefined;
  // With nothing chosen, General follows the playlist named "Ambience", or else the folder: a new one by that name
  // takes it, and so does a playlist from a folder.
  const takes = !uses.general || (target.type === "playlist" && uses.general.startsWith("folder:"));
  if (target.type !== "track" && uses.generalFree && takes && uses.general !== node && to.toLowerCase() === "ambience") {
    note = `General follows whatever is named “Ambience”, so it follows this now: ${plural(soundsIn(world, target).length, "track")}.`;
  }
  return { kind: "rename", target, from, to, pinGeneral, ...(note ? { note } : {}) };
}

/* -------------------------------------------- */
/*  New folder, new playlist                    */
/* -------------------------------------------- */

export type CreatePlan =
  | { kind: "refuse"; reason: string }
  | { kind: "create"; what: "folder" | "playlist"; parent: string | null; name: string };

/** A new folder or playlist inside `parent` (null: the top level). */
export function createPlan(world: LibWorld, what: "folder" | "playlist", parent: string | null): CreatePlan {
  if (parent !== null && !dirOf(world, parent)) return { kind: "refuse", reason: LIB_GONE };
  if (what === "folder" && depthOf(world, parent) + 1 > FOLDER_MAX_DEPTH) return { kind: "refuse", reason: LIB_DEPTH };
  return { kind: "create", what, parent, name: what === "folder" ? "New folder" : "New playlist" };
}

/* -------------------------------------------- */
/*  Move                                        */
/* -------------------------------------------- */

export interface MoveTarget { id: string | null; label: string }

/**
 * Where a target can go: a track to another playlist of yours, a playlist into a folder or to the top level, a
 * folder into a folder that isn't itself or under it and leaves room for its own levels, or to the top level.
 */
export function moveTargets(world: LibWorld, target: LibTarget): MoveTarget[] {
  const byLabel = (a: MoveTarget, b: MoveTarget) => a.label.localeCompare(b.label);
  if (target.type === "track") {
    return world.playlists.filter(p => !p.own && p.id !== target.playlist)
      .map(p => ({ id: p.id, label: [pathLabel(world, p.folder), p.name].filter(Boolean).join(" / ") })).sort(byLabel);
  }
  const here = target.type === "folder" ? dirOf(world, target.id)?.folder ?? null : listOf(world, target.id)?.folder ?? null;
  const inside = target.type === "folder" ? new Set(foldersUnder(world, target.id).map(f => f.id)) : new Set<string>();
  const height = target.type === "folder" ? heightOf(world, target.id) : 0;
  const folders = world.folders
    .filter(f => f.id !== here && !inside.has(f.id) && depthOf(world, f.id) + height <= FOLDER_MAX_DEPTH)
    .map(f => ({ id: f.id as string | null, label: pathLabel(world, f.id) })).sort(byLabel);
  return [...(here === null ? [] : [{ id: null, label: TOP_LEVEL }]), ...folders];
}

export type MovePlan =
  | { kind: "none" }
  | { kind: "refuse"; reason: string }
  | { kind: "move"; target: LibTarget; name: string; from: string | null; to: string | null; fromLabel: string; toLabel: string; note?: string };

/** Move a track to the playlist `dest`, or a playlist or folder into the folder `dest` (null: the top level). */
export function movePlan(world: LibWorld, target: LibTarget, dest: string | null, uses: LibUses): MovePlan {
  const name = nameOf(world, target);
  if (name === undefined) return { kind: "refuse", reason: LIB_GONE };
  const general = (before: boolean, after: boolean, tracks: number): string | undefined =>
    before === after || !tracks ? undefined
      : after ? `General follows where it went: ${plural(tracks, "track")} become${tracks === 1 ? "s a" : ""} General layer${tracks === 1 ? "" : "s"}.`
        : `General followed where it was: ${plural(tracks, "General layer")} that ${tracks === 1 ? "isn't" : "aren't"} playing will go.`;

  if (target.type === "track") {
    const from = listOf(world, target.playlist)!;
    const to = dest === null ? undefined : listOf(world, dest);
    if (!to) return { kind: "refuse", reason: LIB_GONE };
    if (from.own || to.own) return { kind: "refuse", reason: LIB_OWN };
    if (to.id === from.id) return { kind: "none" };
    if (from.sounds.find(s => s.id === target.id)!.playing) return { kind: "refuse", reason: libPlaying(name) };
    const note = uses.general ? general(playlistWithin(world, from, uses.general), playlistWithin(world, to, uses.general), 1) : undefined;
    return { kind: "move", target, name, from: from.id, to: to.id, fromLabel: from.name, toLabel: to.name, ...(note ? { note } : {}) };
  }

  if (dest !== null && !dirOf(world, dest)) return { kind: "refuse", reason: LIB_GONE };
  const toLabel = dest === null ? TOP_LEVEL : pathLabel(world, dest);
  const label = (id: string | null) => (id === null ? TOP_LEVEL : pathLabel(world, id) || TOP_LEVEL);
  // What General follows, after the move: the same node, wherever its folders now sit.
  const moved = (): LibWorld => (target.type === "playlist"
    ? { ...world, playlists: world.playlists.map(p => (p.id === target.id ? { ...p, folder: dest } : p)) }
    : { ...world, folders: world.folders.map(f => (f.id === target.id ? { ...f, folder: dest } : f)) });

  if (target.type === "playlist") {
    const list = listOf(world, target.id)!;
    if (list.own) return { kind: "refuse", reason: LIB_OWN };
    if (list.folder === dest) return { kind: "none" };
    const after = moved();
    const note = uses.general
      ? general(playlistWithin(world, list, uses.general), playlistWithin(after, listOf(after, list.id)!, uses.general), list.sounds.length) : undefined;
    return { kind: "move", target, name, from: list.folder, to: dest, fromLabel: label(list.folder), toLabel, ...(note ? { note } : {}) };
  }

  const dir = dirOf(world, target.id)!;
  if (dest !== null && foldersUnder(world, target.id).some(f => f.id === dest)) return { kind: "refuse", reason: LIB_INSIDE_ITSELF };
  if (dir.folder === dest) return { kind: "none" };
  if (depthOf(world, dest) + heightOf(world, target.id) > FOLDER_MAX_DEPTH) return { kind: "refuse", reason: LIB_DEPTH };
  const after = moved();
  let note: string | undefined;
  if (uses.general) {
    const lists = playlistsUnder(world, target.id);
    const was = lists.filter(p => playlistWithin(world, p, uses.general)).reduce((n, p) => n + p.sounds.length, 0);
    const now = lists.filter(p => playlistWithin(after, p, uses.general)).reduce((n, p) => n + p.sounds.length, 0);
    note = general(was > 0, now > 0, Math.max(was, now));
  }
  return { kind: "move", target, name, from: dir.folder, to: dest, fromLabel: label(dir.folder), toLabel, ...(note ? { note } : {}) };
}

/* -------------------------------------------- */
/*  Delete                                      */
/* -------------------------------------------- */

export type DeletePlan =
  | { kind: "refuse"; reason: string }
  | {
    kind: "delete"; target: LibTarget; name: string;
    /** What goes with it: folders under it, playlists and tracks. */
    counts: { folders: number; playlists: number; tracks: number };
    /** What else stops working, for the confirm. */
    warnings: string[];
    /** Ask first: a playlist or a folder always does. A single track never asks. */
    confirm: boolean;
  };

export function deletePlan(world: LibWorld, target: LibTarget, uses: LibUses): DeletePlan {
  const name = nameOf(world, target);
  if (name === undefined) return { kind: "refuse", reason: LIB_GONE };
  const sounds = soundsIn(world, target);
  if (target.type === "track") {
    if (listOf(world, target.playlist)!.own) return { kind: "refuse", reason: LIB_OWN };
    if (sounds[0].playing) return { kind: "refuse", reason: libPlaying(name) };
    return { kind: "delete", target, name, counts: { folders: 0, playlists: 0, tracks: 1 }, warnings: [], confirm: false };
  }
  const lists = target.type === "playlist" ? [listOf(world, target.id)!] : playlistsUnder(world, target.id);
  if (target.type === "playlist") {
    if (lists[0].own) return { kind: "refuse", reason: LIB_OWN };
    if (lists[0].combat) return { kind: "refuse", reason: LIB_COMBAT_DELETE };
  } else {
    if (lists.some(p => p.own)) return { kind: "refuse", reason: LIB_OWN_INSIDE };
    if (lists.some(p => p.combat)) return { kind: "refuse", reason: LIB_COMBAT_INSIDE };
  }
  if (sounds.some(s => s.playing)) return { kind: "refuse", reason: libPlayingIn(name) };

  const nodes = nodesIn(world, target);
  const warnings: string[] = [];
  if (uses.battle && nodes.has(uses.battle)) warnings.push("This holds your battle music. Battle goes back to the Combat playlist.");
  if (uses.general) {
    const idle = uses.generalLayers.filter(l => !l.playing);
    const paths = new Set(sounds.map(s => s.path));
    const going = nodes.has(uses.general) ? idle.length : lists.some(p => playlistWithin(world, p, uses.general)) ? idle.filter(l => paths.has(l.path)).length : -1;
    if (going >= 0) {
      const what = `General follows ${nodes.has(uses.general) ? "this" : "the folder this is in"}.`;
      warnings.push(going ? `${what} ${plural(going, "layer")} that ${going === 1 ? "isn't" : "aren't"} playing will go.` : what);
    }
  }
  const pads = uses.randomPads.filter(id => nodes.has(id)).length;
  if (pads) warnings.push(`${plural(pads, "random pad")} pick${pads === 1 ? "s" : ""} from this and will have nothing to play.`);
  const counts = {
    folders: target.type === "folder" ? foldersUnder(world, target.id).length - 1 : 0,
    playlists: target.type === "folder" ? lists.length : 0,
    tracks: sounds.length,
  };
  return { kind: "delete", target, name, counts, warnings, confirm: true };
}

/** The confirm's question: "Delete the folder “Old” with 1 folder, 3 playlists and 41 tracks?" */
export function deleteQuestion(plan: Extract<DeletePlan, { kind: "delete" }>): string {
  const { folders, playlists, tracks } = plan.counts;
  const parts = [folders && plural(folders, "folder"), playlists && plural(playlists, "playlist"), tracks && plural(tracks, "track")].filter(Boolean) as string[];
  const holds = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  const what = plan.target.type === "folder" ? "the folder " : plan.target.type === "playlist" ? "the playlist " : "";
  return `Delete ${what}“${plan.name}”${holds ? ` with ${plan.target.type === "playlist" ? "its " : ""}${holds}` : ""}?`;
}

/* -------------------------------------------- */
/*  A playlist from a Files folder              */
/* -------------------------------------------- */

export type FromFolderPlan =
  | { kind: "refuse"; reason: string }
  | { kind: "make"; name: string; tracks: { name: string; path: string }[]; confirm: boolean };

/** A Foundry playlist from a Files folder's tracks, each file once, in the Library's order. */
export function playlistFromFolderPlan(name: string, tracks: readonly { name: string; path: string }[]): FromFolderPlan {
  const seen = new Set<string>();
  const unique = tracks.filter(t => t.path && !seen.has(t.path) && seen.add(t.path)).map(t => ({ name: t.name, path: t.path }));
  if (!unique.length) return { kind: "refuse", reason: LIB_NO_FILES };
  return { kind: "make", name: name.trim() || "New playlist", tracks: unique, confirm: unique.length > PLAYLIST_CONFIRM_OVER };
}
