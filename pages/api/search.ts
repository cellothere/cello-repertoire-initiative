import { publicJsonHandler } from '@/lib/api';
import { parseSearchFilters } from '@/lib/search-filters';
import { searchSite } from '@/lib/site-search';

/**
 * Site-wide search: /api/search?q=lullaby returns matching pieces, composers, resources, books and site pages. The
 * pieces take the Cello Music filters too: &level=Beginner&instrumentation=Cello%20Duet&database=women&show=recording&sort=title-asc.
 */
export default publicJsonHandler('search results', (req) =>
  searchSite(typeof req.query.q === 'string' ? req.query.q : '', parseSearchFilters(req.query))
);
