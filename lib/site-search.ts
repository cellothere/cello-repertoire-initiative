import { getDb } from './mongodb';
import { collectionFor, pieceHref } from './instruments';
import { DATABASE_PAGES } from './collections';
import { featuredDatabases } from './featured-databases';
import { getTechniqueKeywords } from './technique-keywords';
import { composerPath, databasePath, levelPath, lifeDates, PAGE_LEVELS } from './slugs';
import { hasComposerPage, listComposers, listLiterature, listPieces, listResources } from './repertoire';
import { NO_FILTERS, type FacetOption, type PieceFacets, type SearchFilters, type SearchSort } from './search-filters';
import {
  baseLevel,
  hostnameOf,
  instrumentationCategories,
  instrumentationOptions,
  LEVEL_ORDER,
  matchesInstrumentationOption,
  matchesSearchWord,
  normalizeForSearch,
  searchRank,
} from '@/utils/musicUtils';

// ---------------------------------------------------------------------------
// What the search page gets back
// ---------------------------------------------------------------------------

export type { FacetOption, PieceFacets, SearchFilters, SearchSort };

export interface PieceHit {
  id: number;
  href: string;
  title: string;
  composers: string;
  arrangers: string[];
  level: string;
  instrumentation: string[];
  year: string;
  /** A few words of the description around the match, when the match is in the description rather than the title. */
  snippet: string;
}

export interface ComposerHit {
  id: number;
  href: string;
  name: string;
  dates: string;
  nationality: string[];
  works: number;
}

/** A resource or a book: both link out to their own site. */
export interface LinkHit {
  id: string;
  url: string;
  title: string;
  /** Book authors, or '' for a resource. */
  byline: string;
  /** A book's topic (LITERATURE_TOPICS), or '' for a resource. */
  topic: string;
  host: string;
  snippet: string;
}

/** A place on the site itself: a Featured Database, a level page, a technique chip or one of the main pages. */
export interface PageHit {
  href: string;
  label: string;
  kind: 'Featured Database' | 'Level' | 'Technique' | 'Page';
}

export interface Group<T> {
  total: number;
  items: T[];
}

export interface SiteSearchResults {
  q: string;
  filters: SearchFilters;
  facets: PieceFacets;
  pages: PageHit[];
  composers: Group<ComposerHit>;
  pieces: Group<PieceHit>;
  resources: Group<LinkHit>;
  books: Group<LinkHit>;
}

/** Each group sends at most this many results; the page shows the first few and can expand to the rest. */
const MAX_ITEMS = { pieces: 300, composers: 60, resources: 120, books: 150, pages: 12 };

// ---------------------------------------------------------------------------
// The searchable copy of the catalogue, rebuilt every few minutes per server
// ---------------------------------------------------------------------------

interface Entry<T> {
  hit: T;
  /** Normalized words that count as a strong match (titles and names). */
  primary: string;
  /** Normalized technique chips: a match here beats one only in the description. */
  focus: string;
  /** Normalized description, instrumentation and the like: the weakest match. */
  extra: string;
  /** The original description, for snippets. */
  description: string;
  rankTitle: string;
}

/** A piece with what its filters need. */
interface PieceEntry extends Entry<PieceHit> {
  level: string;
  categories: ReturnType<typeof instrumentationCategories>;
  databases: string[];
  recording: boolean;
  year: number;
}

interface Corpus {
  pieces: PieceEntry[];
  composers: Entry<ComposerHit>[];
  resources: Entry<LinkHit>[];
  books: Entry<LinkHit>[];
  pages: { hit: PageHit; text: string }[];
}

const TTL_MS = 5 * 60 * 1000;
let corpusCache: { at: number; corpus: Promise<Corpus> } | undefined;

const stripCitations = (text: string) => text.replace(/\s*\[\d+\]/g, '').replace(/\s+/g, ' ').trim();

/** The site's own main pages, with the words a visitor might type to find them. */
const SITE_PAGES: { href: string; label: string; words: string }[] = [
  { href: '/cello-music', label: 'Cello Music', words: 'cello music catalogue catalog browse pieces repertoire sheet music' },
  { href: '/composers', label: 'Composers', words: 'composers directory' },
  { href: '/featured-databases', label: 'Featured Databases', words: 'featured databases collections' },
  { href: '/recently-added', label: 'Recently Added', words: 'recently added new additions latest' },
  { href: '/resources', label: 'Resource Catalog', words: 'resources resource catalog links organizations teaching' },
  { href: '/literature', label: 'Literature', words: 'literature books reading pedagogy' },
  { href: '/contribute', label: 'Contribute', words: 'contribute submit suggest add a piece suggestion' },
  { href: '/about-us', label: 'About Us', words: 'about us mission who we are' },
  { href: '/contact', label: 'Contact', words: 'contact email message get in touch' },
];

async function buildCorpus(): Promise<Corpus> {
  const db = await getDb();
  const [pieces, descriptions, composers, resources, books, chips] = await Promise.all([
    listPieces('cello'),
    db
      .collection(collectionFor('cello'))
      .find({ disabled: false }, { projection: { _id: 0, id: 1, description: 1 } })
      .toArray(),
    listComposers(),
    listResources(),
    listLiterature(),
    getTechniqueKeywords().catch(() => [] as string[]),
  ]);
  const descriptionById = new Map(descriptions.map((doc) => [Number(doc.id), typeof doc.description === 'string' ? stripCitations(doc.description) : '']));

  const databases = featuredDatabases(null);
  const pieceEntries: PieceEntry[] = pieces.map((piece) => {
    const composerNames = piece.composers.map((c) => c.full_name).join(', ');
    const description = descriptionById.get(piece.id) ?? '';
    return {
      hit: {
        id: piece.id,
        href: pieceHref(piece.instrument, piece.id),
        title: piece.title,
        composers: composerNames,
        arrangers: piece.arrangers,
        level: piece.level,
        instrumentation: piece.instrumentation,
        year: /^\d{4}$/.test(piece.composition_year) && piece.composition_year !== '0000' ? piece.composition_year : '',
        snippet: '',
      },
      primary: normalizeForSearch(`${piece.title} ${composerNames} ${piece.arrangers.join(' ')}`),
      focus: normalizeForSearch(piece.technique_focus.join(' ')),
      extra: normalizeForSearch(`${description} ${piece.instrumentation.join(' ')}`),
      description,
      rankTitle: piece.title,
      level: baseLevel(piece.level),
      categories: instrumentationCategories(piece.instrumentation, 'cello'),
      databases: databases.filter((d) => d.matches(piece)).map((d) => d.slug),
      recording: piece.has_recording,
      year: Number(piece.composition_year) || 0,
    };
  });

  const composerEntries: Entry<ComposerHit>[] = composers
    .filter((c) => c.slug && c.cello_works > 0 && hasComposerPage({ id: c.id, full_name: c.composer_full_name }))
    .map((c) => ({
      hit: {
        id: c.id,
        href: composerPath(c.slug),
        name: c.composer_full_name,
        dates: lifeDates(c),
        nationality: c.nationality,
        works: c.cello_works,
      },
      primary: normalizeForSearch(c.composer_full_name),
      focus: '',
      extra: normalizeForSearch(c.nationality.join(' ')),
      description: '',
      rankTitle: c.composer_full_name,
    }));

  const linkEntry = (item: { _id: string; url: string; title: string; description: string }, byline: string, topic = ''): Entry<LinkHit> => {
    const description = stripCitations(item.description);
    return {
      hit: { id: item._id, url: item.url, title: item.title, byline, topic, host: hostnameOf(item.url) ?? '', snippet: '' },
      primary: normalizeForSearch(`${item.title} ${byline}`),
      focus: '',
      extra: normalizeForSearch(description),
      description,
      rankTitle: item.title,
    };
  };

  const pages: Corpus['pages'] = [
    ...featuredDatabases(null).map((d) => ({
      hit: { href: databasePath(d.slug), label: d.label, kind: 'Featured Database' as const },
      text: normalizeForSearch(`${d.label} ${DATABASE_PAGES[d.slug]?.title ?? ''} database`),
    })),
    ...PAGE_LEVELS.map((level) => ({
      hit: { href: levelPath(level), label: `${level} cello music`, kind: 'Level' as const },
      text: normalizeForSearch(`${level} level`),
    })),
    ...chips.map((chip) => ({
      hit: { href: `/cello-music?focus=${encodeURIComponent(chip)}`, label: `Pieces featuring ${chip}`, kind: 'Technique' as const },
      text: normalizeForSearch(`${chip} technique`),
    })),
    ...SITE_PAGES.map((page) => ({ hit: { href: page.href, label: page.label, kind: 'Page' as const }, text: normalizeForSearch(`${page.label} ${page.words}`) })),
  ];

  return {
    pieces: pieceEntries,
    composers: composerEntries,
    resources: resources.map((r) => linkEntry(r, '')),
    books: books.map((b) => linkEntry(b, b.authors.join(', '), b.topic)),
    pages,
  };
}

function getCorpus(): Promise<Corpus> {
  if (!corpusCache || Date.now() - corpusCache.at > TTL_MS) {
    const corpus = buildCorpus();
    corpus.catch(() => (corpusCache = undefined));
    corpusCache = { at: Date.now(), corpus };
  }
  return corpusCache.corpus;
}

// ---------------------------------------------------------------------------
// Matching and ranking
// ---------------------------------------------------------------------------

/** About `width` characters of `text` around the first place one of the words appears, with ellipses. */
export function snippetAround(text: string, words: string[], width = 160): string {
  if (!text) return '';
  // Fold one character at a time, each to exactly one character, so a position in the folded text is the same
  // position in the original.
  const chars = Array.from(text);
  const folded = chars.map((ch) => (normalizeForSearch(ch) || ' ')[0]).join('');
  const hits = words.map((w) => folded.indexOf(w)).filter((i) => i >= 0);
  if (!hits.length) return chars.length > width ? `${chars.slice(0, width).join('').replace(/\s+\S*$/, '')}…` : text;
  const at = Math.min(...hits);
  const from = Math.max(0, at - Math.floor(width / 3));
  const to = Math.min(chars.length, from + width);
  let piece = chars.slice(from, to).join('');
  if (from > 0) piece = `…${piece.replace(/^\S*\s/, '')}`;
  if (to < chars.length) piece = `${piece.replace(/\s+\S*$/, '')}…`;
  return piece;
}

function rankEntries<E extends Entry<unknown>>(entries: E[], q: string, words: string[]) {
  const ranked: { entry: E; rank: number }[] = [];
  for (const entry of entries) {
    if (words.every((w) => matchesSearchWord(entry.primary, w))) {
      ranked.push({ entry, rank: searchRank(q, entry.rankTitle, entry.primary) });
    } else if (words.every((w) => matchesSearchWord(entry.primary, w) || matchesSearchWord(entry.focus, w))) {
      ranked.push({ entry, rank: 5 }); // a featured technique (from the chips): below every name match
    } else if (words.every((w) => matchesSearchWord(entry.primary, w) || matchesSearchWord(entry.focus, w) || matchesSearchWord(entry.extra, w))) {
      ranked.push({ entry, rank: 6 }); // only mentioned in the description
    }
  }
  ranked.sort((a, b) => a.rank - b.rank || a.entry.rankTitle.localeCompare(b.entry.rankTitle));
  return ranked;
}

function group<T extends object>(ranked: { entry: Entry<T> }[], words: string[], max: number): Group<T> {
  return {
    total: ranked.length,
    // A few words of the description go with each result: around the match when that's where it matched.
    items: ranked.slice(0, max).map(({ entry }) => ('snippet' in entry.hit ? ({ ...entry.hit, snippet: snippetAround(entry.description, words) } as T) : entry.hit)),
  };
}

type FacetKey = 'level' | 'instrumentation' | 'database' | 'recording';

/** Does a piece pass the filters? `except` leaves one filter out, to count that filter's own options. */
function passes(e: PieceEntry, f: SearchFilters, except?: FacetKey): boolean {
  return (
    (except === 'level' || !f.level.length || f.level.includes(e.level)) &&
    (except === 'instrumentation' || !f.instrumentation.length || f.instrumentation.some((o) => matchesInstrumentationOption(e.categories, o))) &&
    (except === 'database' || !f.database.length || f.database.some((d) => e.databases.includes(d))) &&
    (except === 'recording' || !f.recording || e.recording)
  );
}

/** Each filter's options with their counts. An option that's chosen always shows, even at zero. */
function pieceFacets(matched: PieceEntry[], f: SearchFilters): PieceFacets {
  const count = (except: FacetKey, test: (e: PieceEntry) => boolean) => matched.filter((e) => passes(e, f, except) && test(e)).length;
  const keep = (chosen: string[]) => (o: FacetOption) => o.count > 0 || chosen.includes(o.value);
  return {
    level: LEVEL_ORDER.map((l) => ({ value: l, label: l, count: count('level', (e) => e.level === l) })).filter(keep(f.level)),
    instrumentation: instrumentationOptions('cello')
      .map((o) => ({ value: o, label: o, count: count('instrumentation', (e) => matchesInstrumentationOption(e.categories, o)) }))
      .filter(keep(f.instrumentation)),
    database: featuredDatabases(null)
      .map((d) => ({ value: d.slug, label: d.label, count: count('database', (e) => e.databases.includes(d.slug)) }))
      .filter(keep(f.database)),
    recording: count('recording', (e) => e.recording),
  };
}

const SORTABLE_LEVELS = LEVEL_ORDER.filter((level) => level !== 'Various');
const levelIndex = (level: string) => {
  const i = SORTABLE_LEVELS.indexOf(level);
  return i === -1 ? SORTABLE_LEVELS.length : i;
};
const hardFirst = (level: string) => {
  const i = SORTABLE_LEVELS.indexOf(level);
  return i === -1 ? SORTABLE_LEVELS.length : SORTABLE_LEVELS.length - 1 - i;
};

function sortPieces(ranked: { entry: PieceEntry; rank: number }[], sort: SearchSort) {
  const byTitle = (a: { entry: PieceEntry }, b: { entry: PieceEntry }) => a.entry.rankTitle.localeCompare(b.entry.rankTitle);
  // Unknown years go last either way.
  const year = (e: PieceEntry, dir: 1 | -1) => (e.year ? e.year * dir : Number.MAX_SAFE_INTEGER);
  const compare: Record<SearchSort, (a: { entry: PieceEntry; rank: number }, b: { entry: PieceEntry; rank: number }) => number> = {
    best: (a, b) => a.rank - b.rank || byTitle(a, b),
    'level-asc': (a, b) => levelIndex(a.entry.level) - levelIndex(b.entry.level) || a.rank - b.rank || byTitle(a, b),
    // "Various" and unknown levels go last in both directions.
    'level-desc': (a, b) => hardFirst(a.entry.level) - hardFirst(b.entry.level) || a.rank - b.rank || byTitle(a, b),
    'title-asc': byTitle,
    'year-desc': (a, b) => year(a.entry, -1) - year(b.entry, -1) || byTitle(a, b),
    'year-asc': (a, b) => year(a.entry, 1) - year(b.entry, 1) || byTitle(a, b),
  };
  return [...ranked].sort(compare[sort]);
}

/**
 * Search the whole site: pieces, composers, resources, books, and the site's own collection pages. The filters narrow
 * the pieces only; every other kind of result is filtered on the page.
 */
export async function searchSite(rawQuery: string, filters: SearchFilters = NO_FILTERS): Promise<SiteSearchResults> {
  const q = rawQuery.replace(/\s+/g, ' ').trim().slice(0, 200);
  const words = normalizeForSearch(q).split(' ').filter(Boolean);
  const empty = { total: 0, items: [] };
  if (!words.length) {
    return { q, filters, facets: { level: [], instrumentation: [], database: [], recording: 0 }, pages: [], composers: empty, pieces: empty, resources: empty, books: empty };
  }

  const corpus = await getCorpus();
  const matchedPieces = rankEntries(corpus.pieces, q, words);
  const filteredPieces = sortPieces(matchedPieces.filter(({ entry }) => passes(entry, filters)), filters.sort);
  return {
    q,
    filters,
    facets: pieceFacets(matchedPieces.map(({ entry }) => entry), filters),
    pages: corpus.pages.filter((page) => words.every((w) => matchesSearchWord(page.text, w))).slice(0, MAX_ITEMS.pages).map((page) => page.hit),
    composers: group(rankEntries(corpus.composers, q, words), words, MAX_ITEMS.composers),
    pieces: group(filteredPieces, words, MAX_ITEMS.pieces),
    resources: group(rankEntries(corpus.resources, q, words), words, MAX_ITEMS.resources),
    books: group(rankEntries(corpus.books, q, words), words, MAX_ITEMS.books),
  };
}
