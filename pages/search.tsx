import { useState, type ReactNode } from 'react';
import { NextPage } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/router';
import type { ParsedUrlQuery } from 'querystring';
import { FaBook, FaBookOpen, FaFilter, FaMusic, FaSearch, FaUser } from 'react-icons/fa';
import { FiExternalLink } from 'react-icons/fi';
import Seo from '@/components/seo';
import PageHeader from '@/components/page-header';
import LevelBadge from '@/components/level-badge';
import { EmptyState, ErrorState } from '@/components/state-messages';
import { useJson } from '@/lib/use-json';
import { LITERATURE_TOPICS } from '@/lib/types';
import { NO_FILTERS, SEARCH_SORTS, parseSearchFilters, type FacetOption, type SearchFilters } from '@/lib/search-filters';
import type { ComposerHit, Group, LinkHit, PageHit, PieceHit, SiteSearchResults } from '@/lib/site-search';

/** How many results each section shows at first ("All" tab), and how many more each "Show more" adds. */
const STEP = 20;
const FIRST = { pieces: 8, composers: 6, resources: 4, books: 4 };

const TABS = ['all', 'pieces', 'composers', 'resources', 'books'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABELS: Record<Tab, string> = { all: 'All', pieces: 'Pieces', composers: 'Composers', resources: 'Resources', books: 'Books' };

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

// ---------------------------------------------------------------------------
// The address holds the whole search: /search?q=lullaby&type=pieces&level=Beginner&database=women&sort=title-asc
// ---------------------------------------------------------------------------

interface PageState {
  q: string;
  tab: Tab;
  filters: SearchFilters;
  /** Book topics (filtered here on the page; there are only about a hundred books). */
  topic: string[];
}

function readState(query: ParsedUrlQuery): PageState {
  const tab = first(query.type) as Tab;
  return {
    q: first(query.q).trim(),
    tab: TABS.includes(tab) ? tab : 'all',
    filters: parseSearchFilters(query),
    topic: (Array.isArray(query.topic) ? query.topic : query.topic ? [query.topic] : []).filter((t) => (LITERATURE_TOPICS as readonly string[]).includes(t)),
  };
}

function toQuery(state: PageState): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};
  if (state.q) query.q = state.q;
  if (state.tab !== 'all') query.type = state.tab;
  const f = state.filters;
  if (f.level.length) query.level = f.level;
  if (f.instrumentation.length) query.instrumentation = f.instrumentation;
  if (f.database.length) query.database = f.database;
  if (f.recording) query.show = 'recording';
  if (f.sort !== 'best') query.sort = f.sort;
  if (state.topic.length) query.topic = state.topic;
  return query;
}

/** The API address for a search: only what changes the server's answer (not the tab or the book topic). */
function apiUrl(state: PageState): string | null {
  if (!state.q) return null;
  const params = new URLSearchParams();
  const query = toQuery({ ...state, tab: 'all', topic: [] });
  for (const [key, value] of Object.entries(query)) for (const v of Array.isArray(value) ? value : [value]) params.append(key, v);
  return `/api/search?${params.toString()}`;
}

const activeFilterCount = (f: SearchFilters) => f.level.length + f.instrumentation.length + f.database.length + (f.recording ? 1 : 0);

// ---------------------------------------------------------------------------
// Result rows
// ---------------------------------------------------------------------------

function PieceRow({ piece }: { piece: PieceHit }) {
  const credit = [piece.composers, piece.arrangers.length ? `arr. ${piece.arrangers.join(', ')}` : ''].filter(Boolean).join(' · ');
  return (
    <Link href={piece.href} className="group block px-4 py-3 transition-colors hover:bg-teal-50/60 focus:bg-teal-50/60 focus:outline-none sm:px-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-semibold text-gray-900 group-hover:underline">{piece.title}</span>
        {piece.level && <LevelBadge level={piece.level} />}
      </div>
      <p className="mt-0.5 text-sm text-gray-700">
        {credit}
        {piece.year && <span className="text-gray-500"> · {piece.year}</span>}
        {piece.instrumentation.length > 0 && <span className="text-gray-500"> · {piece.instrumentation.join(', ')}</span>}
      </p>
      {piece.snippet && <p className="mt-1 line-clamp-2 text-sm text-gray-500">{piece.snippet}</p>}
    </Link>
  );
}

function ComposerRow({ composer }: { composer: ComposerHit }) {
  return (
    <Link href={composer.href} className="group flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-teal-50/60 focus:bg-teal-50/60 focus:outline-none sm:px-5">
      <span>
        <span className="font-semibold text-gray-900 group-hover:underline">{composer.name}</span>
        <span className="block text-sm text-gray-600">{[composer.dates, composer.nationality.join(', ')].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="shrink-0 text-sm text-gray-500">{plural(composer.works, 'piece')}</span>
    </Link>
  );
}

function LinkRow({ item }: { item: LinkHit }) {
  return (
    <a href={item.url} target="_blank" rel="noopener noreferrer" className="group block px-4 py-3 transition-colors hover:bg-teal-50/60 focus:bg-teal-50/60 focus:outline-none sm:px-5">
      {item.topic && <span className="block text-xs font-semibold uppercase tracking-wide text-teal-700">{item.topic}</span>}
      <span className="block font-semibold text-gray-900 group-hover:underline">{item.title}</span>
      {item.byline && <span className="block text-sm font-medium text-gray-700">{item.byline}</span>}
      {item.host && (
        <span className="mt-0.5 flex w-fit items-center gap-1 text-sm text-teal-700">
          {item.host} <FiExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      )}
      {item.snippet && <p className="mt-1 line-clamp-2 text-sm text-gray-500">{item.snippet}</p>}
    </a>
  );
}

// ---------------------------------------------------------------------------
// Sections, tabs and filters
// ---------------------------------------------------------------------------

/** A heading, the first results, and a button that shows more of what the server sent. */
function Section<T>({
  id,
  title,
  icon,
  group,
  firstCount,
  action,
  render,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  group: Group<T>;
  firstCount: number;
  /** A link or button beside the heading (e.g. "Filter pieces"). */
  action?: ReactNode;
  render: (item: T) => ReactNode;
}) {
  const [count, setCount] = useState(firstCount);
  if (!group.total) return null;
  const shown = group.items.slice(0, count);
  const allShown = shown.length >= group.items.length;
  return (
    <section aria-labelledby={`${id}-heading`} className="mt-8 first:mt-0 md:mt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={`${id}-heading`} className="flex items-center gap-2 text-lg font-bold text-gray-900 md:text-xl">
          <span className="text-teal-700" aria-hidden="true">
            {icon}
          </span>
          {title}
          <span className="text-base font-medium text-gray-500">({group.total.toLocaleString()})</span>
        </h2>
        {action}
      </div>
      <ul className="mt-3 divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        {shown.map((item, index) => (
          <li key={index}>{render(item)}</li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        {!allShown && (
          <button
            type="button"
            onClick={() => setCount((n) => n + STEP)}
            className="font-semibold text-teal-700 underline decoration-teal-200 underline-offset-2 hover:decoration-teal-600"
          >
            Show more ({(group.items.length - shown.length).toLocaleString()} more)
          </button>
        )}
        {allShown && group.total > group.items.length && (
          <span className="text-gray-600">Showing the {group.items.length.toLocaleString()} closest matches. Add a word or a filter to narrow it down.</span>
        )}
      </div>
    </section>
  );
}

const chipClass = (active: boolean) =>
  `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
    active ? 'border-teal-600 bg-teal-600 text-white' : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400'
  }`;

function Tabs({ tab, counts, onChange }: { tab: Tab; counts: Record<Tab, number>; onChange: (tab: Tab) => void }) {
  return (
    <div role="tablist" aria-label="Kind of result" className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:mb-6 md:flex-wrap md:px-0">
      {TABS.filter((t) => t === 'all' || counts[t] > 0 || t === tab).map((t) => (
        <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => onChange(t)} className={`${chipClass(tab === t)} shrink-0`}>
          {TAB_LABELS[t]}
          <span className={tab === t ? 'text-white/80' : 'text-gray-500'}>{counts[t].toLocaleString()}</span>
        </button>
      ))}
    </div>
  );
}

/** One filter: a row of choices with counts; several choices widen the results (any of them). */
function FacetGroup({ legend, options, chosen, onToggle }: { legend: string; options: FacetOption[]; chosen: string[]; onToggle: (value: string) => void }) {
  if (!options.length) return null;
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-gray-900">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const active = chosen.includes(o.value);
          return (
            <button key={o.value} type="button" aria-pressed={active} onClick={() => onToggle(o.value)} className={chipClass(active)} disabled={!active && o.count === 0}>
              {o.label}
              <span className={active ? 'text-white/80' : 'text-gray-500'}>{o.count.toLocaleString()}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function PieceFilters({
  data,
  filters,
  onChange,
}: {
  data: SiteSearchResults;
  filters: SearchFilters;
  onChange: (filters: SearchFilters) => void;
}) {
  const [open, setOpen] = useState(false);
  const active = activeFilterCount(filters);
  // An answer cached from before filters existed has no facets; show none rather than fail.
  const facets = data.facets ?? { level: [], instrumentation: [], database: [], recording: 0 };
  const toggle = (key: 'level' | 'instrumentation' | 'database') => (value: string) =>
    onChange({ ...filters, [key]: filters[key].includes(value) ? filters[key].filter((v) => v !== value) : [...filters[key], value] });

  return (
    <div className="mb-6 rounded-xl border border-gray-200 bg-white p-4 shadow-sm md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="piece-filters"
          className="inline-flex items-center gap-2 font-semibold text-gray-900 md:pointer-events-none"
        >
          <FaFilter className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
          Filter pieces
          {active > 0 && <span className="rounded-full bg-teal-600 px-2 py-0.5 text-xs text-white">{active}</span>}
          <span className="text-sm font-normal text-teal-700 md:hidden">{open ? 'Hide' : 'Show'}</span>
        </button>
        <div className="flex items-center gap-3">
          {active > 0 && (
            <button type="button" onClick={() => onChange({ ...NO_FILTERS, sort: filters.sort })} className="text-sm font-semibold text-teal-700 underline underline-offset-2">
              Clear filters
            </button>
          )}
          <label htmlFor="search-sort" className="sr-only">
            Sort pieces
          </label>
          <select
            id="search-sort"
            value={filters.sort}
            onChange={(e) => onChange({ ...filters, sort: e.target.value as SearchFilters['sort'] })}
            className="rounded-lg border border-gray-300 bg-white py-1.5 pl-3 pr-8 text-sm font-medium focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            {SEARCH_SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div id="piece-filters" className={`${open ? 'mt-4 grid' : 'hidden'} gap-5 md:mt-4 md:grid`}>
        <FacetGroup legend="Level" options={facets.level} chosen={filters.level} onToggle={toggle('level')} />
        <FacetGroup legend="Instrumentation" options={facets.instrumentation} chosen={filters.instrumentation} onToggle={toggle('instrumentation')} />
        <FacetGroup legend="Featured Databases" options={facets.database} chosen={filters.database} onToggle={toggle('database')} />
        {(facets.recording > 0 || filters.recording) && (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-gray-900">Show only</legend>
            <button type="button" aria-pressed={filters.recording} onClick={() => onChange({ ...filters, recording: !filters.recording })} className={chipClass(filters.recording)}>
              Has a recording
              <span className={filters.recording ? 'text-white/80' : 'text-gray-500'}>{facets.recording.toLocaleString()}</span>
            </button>
          </fieldset>
        )}
      </div>
    </div>
  );
}

function PageLinks({ pages }: { pages: PageHit[] }) {
  if (!pages.length) return null;
  return (
    <nav aria-label="Pages on this site" className="mb-8 md:mb-10">
      <ul className="flex flex-wrap gap-2">
        {pages.map((page) => (
          <li key={page.href}>
            <Link
              href={page.href}
              className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3.5 py-1.5 text-sm font-medium text-teal-800 transition-colors hover:border-teal-400 hover:bg-teal-100"
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-teal-600">{page.kind}</span>
              {page.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function ResultsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Searching" className="space-y-3">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="card space-y-2 p-4">
          <div className="skeleton h-5 w-1/2 rounded" />
          <div className="skeleton h-4 w-1/3 rounded" />
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------

/**
 * Search everything on the site at once: pieces (titles, composers, arrangers, descriptions and technique), composers,
 * the Resource Catalog, Literature, and the site's own collection pages. The search box in the header and the one on
 * the home page both come here. Results can be narrowed to one kind, and the pieces filtered like the Cello Music page.
 */
const SearchPage: NextPage = () => {
  const router = useRouter();
  const state = router.isReady ? readState(router.query) : { q: '', tab: 'all' as Tab, filters: NO_FILTERS, topic: [] };

  // The box shows the search in the address until the visitor types; a new search in the address (from the header's
  // search box, or Back) puts it back in the box.
  const [typed, setTyped] = useState<string | null>(null);
  const [shownQuery, setShownQuery] = useState(state.q);
  if (shownQuery !== state.q) {
    setShownQuery(state.q);
    setTyped(null);
  }
  const boxValue = typed ?? state.q;

  const { data: fresh, error, retry } = useJson<SiteSearchResults>(apiUrl(state));
  // While new filters load, keep showing the last results (dimmed) rather than flashing a skeleton.
  const [lastData, setLastData] = useState<SiteSearchResults | undefined>(undefined);
  if (fresh && fresh !== lastData) setLastData(fresh);
  const data = fresh ?? (lastData && lastData.q === state.q ? lastData : undefined);
  const stale = !fresh && Boolean(data);

  const go = (next: PageState) => router.replace({ pathname: '/search', query: toQuery(next) }, undefined, { shallow: true, scroll: false });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.blur();
    // A new search keeps the tab but starts with no filters.
    go({ ...state, q: boxValue.trim(), filters: { ...NO_FILTERS, sort: state.filters.sort }, topic: [] });
  };

  const topicFilteredBooks: Group<LinkHit> | undefined = data
    ? state.topic.length
      ? (() => {
          const items = data.books.items.filter((b) => state.topic.includes(b.topic));
          return { total: items.length, items };
        })()
      : data.books
    : undefined;
  const counts: Record<Tab, number> = data
    ? {
        all: data.pieces.total + data.composers.total + data.resources.total + data.books.total,
        pieces: data.pieces.total,
        composers: data.composers.total,
        resources: data.resources.total,
        books: topicFilteredBooks?.total ?? 0,
      }
    : { all: 0, pieces: 0, composers: 0, resources: 0, books: 0 };
  const nothing = data && counts.all + data.pages.length === 0 && activeFilterCount(state.filters) === 0 && !state.topic.length;
  const show = (t: Tab) => state.tab === 'all' || state.tab === t;
  const firstCount = (t: Exclude<Tab, 'all'>) => (state.tab === 'all' ? FIRST[t] : STEP);
  const bookTopics = data ? LITERATURE_TOPICS.filter((t) => data.books.items.some((b) => b.topic === t)) : [];

  return (
    <>
      <Seo title={state.q ? `Search: ${state.q}` : 'Search'} path="/search" noindex description="Search the whole Cello Repertoire Initiative: pieces, composers, resources and books." />
      <PageHeader size="compact" title="Search" subtitle="Pieces, composers, resources and books, all in one place." background={<div className="header-glow" aria-hidden="true" />} />

      <div className="container mx-auto max-w-4xl px-4 py-5 md:py-10">
        <form onSubmit={submit} role="search" className="relative">
          <FaSearch className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <input
            type="search"
            value={boxValue}
            onChange={(e) => setTyped(e.target.value)}
            enterKeyHint="search"
            placeholder="Search everything…"
            aria-label="Search everything"
            className="input pl-11 pr-24 shadow-sm"
          />
          <button type="submit" className="btn-primary absolute right-1.5 top-1/2 -translate-y-1/2 px-4 py-2 text-sm">
            Search
          </button>
        </form>

        <div className="mt-6 md:mt-8" aria-live="polite">
          {!state.q ? (
            <p className="text-gray-600">
              Type a title, a composer, a technique (like <em>pizzicato</em>), a topic (like <em>lullaby</em> or <em>autism</em>) or a level (like{' '}
              <em>beginner</em>), and we&apos;ll look through every part of the site.
            </p>
          ) : error && !data ? (
            <ErrorState message="We couldn't search just now. Please try again." onRetry={retry} />
          ) : !data ? (
            <ResultsSkeleton />
          ) : nothing ? (
            <EmptyState icon={<FaSearch className="h-8 w-8" />} title={`Nothing found for “${data.q}”`}>
              <p>Check the spelling, or try fewer or shorter words.</p>
            </EmptyState>
          ) : (
            // Keyed by the search and its filters, so a change starts each section from the top again.
            <div key={apiUrl(state)} className={`transition-opacity ${stale ? 'opacity-60' : ''}`}>
              {state.tab === 'all' && <PageLinks pages={data.pages} />}
              <Tabs tab={state.tab} counts={counts} onChange={(tab) => go({ ...state, tab })} />

              {state.tab === 'pieces' && <PieceFilters data={data} filters={state.filters} onChange={(filters) => go({ ...state, filters })} />}
              {state.tab === 'books' && bookTopics.length > 1 && (
                <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Filter books by topic">
                  {bookTopics.map((t) => {
                    const active = state.topic.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={active}
                        onClick={() => go({ ...state, topic: active ? state.topic.filter((x) => x !== t) : [...state.topic, t] })}
                        className={chipClass(active)}
                      >
                        {t}
                        <span className={active ? 'text-white/80' : 'text-gray-500'}>{data.books.items.filter((b) => b.topic === t).length}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {state.tab !== 'all' && counts[state.tab] === 0 && (
                <EmptyState icon={<FaFilter className="h-7 w-7" />} title="No results with these filters">
                  <p>Try removing a filter.</p>
                </EmptyState>
              )}

              {show('composers') && (
                <Section id="composers" title="Composers" icon={<FaUser />} group={data.composers} firstCount={firstCount('composers')} render={(c) => <ComposerRow composer={c} />} />
              )}
              {show('pieces') && (
                <Section
                  id="pieces"
                  title="Pieces"
                  icon={<FaMusic />}
                  group={data.pieces}
                  firstCount={firstCount('pieces')}
                  action={
                    state.tab === 'all' && (
                      <button type="button" onClick={() => go({ ...state, tab: 'pieces' })} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline">
                        <FaFilter className="h-3 w-3" aria-hidden="true" />
                        Filter and sort pieces
                      </button>
                    )
                  }
                  render={(p) => <PieceRow piece={p} />}
                />
              )}
              {show('resources') && (
                <Section id="resources" title="Resources" icon={<FaBookOpen />} group={data.resources} firstCount={firstCount('resources')} render={(r) => <LinkRow item={r} />} />
              )}
              {show('books') && topicFilteredBooks && (
                <Section id="books" title="Books" icon={<FaBook />} group={topicFilteredBooks} firstCount={firstCount('books')} render={(b) => <LinkRow item={b} />} />
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
};

export default SearchPage;
