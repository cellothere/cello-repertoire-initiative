import { DATABASE_SLUGS } from './featured-databases';
import { instrumentationOptions, LEVEL_ORDER } from '@/utils/musicUtils';

/*
 * The filters on the Search page (pages/search.tsx), kept apart from lib/site-search.ts so the page can use them
 * without pulling the server's database code into the browser.
 */

export const SEARCH_SORTS = [
  { value: 'best', label: 'Best match' },
  { value: 'level-asc', label: 'Level (easiest first)' },
  { value: 'level-desc', label: 'Level (hardest first)' },
  { value: 'title-asc', label: 'Title (A–Z)' },
  { value: 'year-desc', label: 'Year (newest first)' },
  { value: 'year-asc', label: 'Year (oldest first)' },
] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number]['value'];

export interface SearchFilters {
  level: string[];
  /** Instrumentation options as the Cello Music page names them ("Cello and Piano", "Cello Duet"…). */
  instrumentation: string[];
  /** Featured Database slugs ("women", "free"…). */
  database: string[];
  /** Only pieces with a recording. */
  recording: boolean;
  sort: SearchSort;
}

export const NO_FILTERS: SearchFilters = { level: [], instrumentation: [], database: [], recording: false, sort: 'best' };

const listParam = (value: string | string[] | undefined): string[] =>
  (Array.isArray(value) ? value : value ? [value] : []).flatMap((v) => v.split(',')).map((v) => v.trim()).filter(Boolean);

/** Read the filters from a URL query (?level=Beginner&instrumentation=Cello%20Duet&database=women&show=recording&sort=title-asc). */
export function parseSearchFilters(query: Record<string, string | string[] | undefined>): SearchFilters {
  const options = instrumentationOptions('cello');
  const sort = listParam(query.sort)[0];
  return {
    level: listParam(query.level).filter((v) => LEVEL_ORDER.includes(v)),
    instrumentation: listParam(query.instrumentation).filter((v) => options.includes(v)),
    database: listParam(query.database).filter((v) => (DATABASE_SLUGS as string[]).includes(v)),
    recording: listParam(query.show).includes('recording'),
    sort: SEARCH_SORTS.some((s) => s.value === sort) ? (sort as SearchSort) : 'best',
  };
}

/** One choice in a filter, with how many results it would leave given the other filters. */
export interface FacetOption {
  value: string;
  label: string;
  count: number;
}

export interface PieceFacets {
  level: FacetOption[];
  instrumentation: FacetOption[];
  database: FacetOption[];
  recording: number;
}

