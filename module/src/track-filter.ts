/**
 * The Library's filter: moods, artists and tags to narrow the list by, beside its search. Two values of one kind mean
 * either; two kinds must both match. Pure, so it can be unit-tested.
 */
import { same, type TrackInfo } from "./track-info";

export const FILTER_KINDS = ["moods", "artists", "tags"] as const;
export type FilterKind = (typeof FILTER_KINDS)[number];
export type TrackFilter = Record<FilterKind, string[]>;
export const FILTER_NAMES: Record<FilterKind, string> = { moods: "Mood", artists: "Artist", tags: "Tags" };

export const noFilter = (): TrackFilter => ({ moods: [], artists: [], tags: [] });
export const isFilterKind = (v: unknown): v is FilterKind => FILTER_KINDS.includes(v as FilterKind);
export const isFiltering = (f: TrackFilter): boolean => FILTER_KINDS.some(kind => f[kind].length > 0);

/** What a track has of one kind. */
export function valuesOf(info: TrackInfo | undefined, kind: FilterKind): string[] {
  if (kind === "artists") return info?.artist ? [info.artist] : [];
  return info?.[kind] ?? [];
}

const has = (values: readonly string[], value: string) => values.some(v => same(v, value));

/** The filter with a value put in, or taken out if it was there. */
export function toggleFilter(f: TrackFilter, kind: FilterKind, value: string): TrackFilter {
  return { ...f, [kind]: has(f[kind], value) ? f[kind].filter(v => !same(v, value)) : [...f[kind], value] };
}

/** The filter with a value put in (a click on a row's artist or mood never takes it out). */
export const addFilter = (f: TrackFilter, kind: FilterKind, value: string): TrackFilter => (has(f[kind], value) ? f : toggleFilter(f, kind, value));

export function matchesFilter(info: TrackInfo | undefined, f: TrackFilter): boolean {
  return FILTER_KINDS.every(kind => !f[kind].length || valuesOf(info, kind).some(v => has(f[kind], v)));
}

/** What search looks in, besides a track's name and place. */
export const searchText = (info: TrackInfo | undefined): string =>
  [info?.artist, info?.source, ...(info?.moods ?? []), ...(info?.tags ?? [])].filter(Boolean).join(" ");

export interface FilterOption { kind: FilterKind; value: string; count: number; on: boolean }

/**
 * The values these tracks have, with how many tracks have each, by kind. A value the filter has on is listed even
 * when no track here has it, so it can be turned off. Moods come in `moods`' order, the others by name.
 */
export function filterOptions(infos: readonly (TrackInfo | undefined)[], f: TrackFilter, moods: readonly string[]): { kind: FilterKind; name: string; options: FilterOption[] }[] {
  const order = new Map(moods.map((m, i) => [m.toLowerCase(), i]));
  const at = (v: string) => order.get(v.toLowerCase()) ?? moods.length;
  return FILTER_KINDS.map(kind => {
    // One pass over the tracks: a big library has thousands of them, and this runs on every click in the filter.
    const found = new Map<string, FilterOption>();
    const add = (value: string, more: number) => {
      const key = value.toLowerCase(), hit = found.get(key);
      if (hit) hit.count += more;
      else found.set(key, { kind, value, count: more, on: has(f[kind], value) });
    };
    for (const info of infos) for (const value of valuesOf(info, kind)) add(value, 1);
    for (const value of f[kind]) add(value, 0);
    const options = [...found.values()].sort((a, b) => (kind === "moods" ? at(a.value) - at(b.value) : 0) || a.value.localeCompare(b.value));
    return { kind, name: FILTER_NAMES[kind], options };
  }).filter(section => section.options.length);
}
