import { ObjectId, type Document } from 'mongodb';
import { deathYear } from './copyright';
import { getDb } from './mongodb';
import { INSTRUMENTS, collectionFor, type Instrument } from './instruments';
import type { ComposerRef, ComposerSummary, LiteratureBook, PieceDetail, PieceSummary, Resource } from './types';
import { composerSlugMap } from './slugs';

// ---------------------------------------------------------------------------
// Normalisers: the collections were filled by hand, so be lenient about types.
// ---------------------------------------------------------------------------

const str = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : value == null ? '' : String(value);

const strArray = (value: unknown): string[] => {
  const items = Array.isArray(value) ? value : value == null ? [] : [value];
  return items.map(str).filter(Boolean);
};

const firstUrl = (value: unknown): string | null => strArray(value).find((v) => /^https?:\/\//.test(v)) ?? null;

// Pieces list their composers in `composer_ids` (lead first); documents written before co-written
// works were supported have only `composer_id`.
const composerIdsField: Document = {
  $addFields: {
    composerIds: {
      $cond: [{ $gt: [{ $size: { $ifNull: ['$composer_ids', []] } }, 0] }, '$composer_ids', ['$composer_id']],
    },
  },
};

// With an array localField, $lookup matches every composer whose id is in the list.
const composerLookup: Document[] = [
  composerIdsField,
  { $lookup: { from: 'composers', localField: 'composerIds', foreignField: 'id', as: 'composerDetails' } },
];

// Arranger credits are names; this finds the ones that match a composer record, so an arranger's identity tags
// can count (e.g. an arrangement by a woman joins the Women database). Names that match no record add nothing.
const arrangerLookup: Document = {
  $lookup: { from: 'composers', localField: 'arrangers', foreignField: 'composer_full_name', as: 'arrangerDetails' },
};

/** At least one of the piece's composers is enabled. */
const enabledComposerMatch: Document = { $match: { 'composerDetails.disabled': false } };

const summaryProjection = {
  _id: 1,
  id: 1,
  title: 1,
  level: 1,
  instrumentation: 1,
  arrangers: 1,
  composition_year: 1,
  duration: 1,
  technique_focus: 1,
  tags: 1,
  instrument: 1,
  free_download: 1,
  first_published: 1,
  cover_image: 1,
  audio_link: 1,
  composerIds: 1,
  'composerDetails.id': 1,
  'composerDetails.composer_full_name': 1,
  'composerDetails.composer_first_name': 1,
  'composerDetails.composer_last_name': 1,
  'composerDetails.nationality': 1,
  'composerDetails.tags': 1,
  'composerDetails.bio_link': 1,
  'composerDetails.died': 1,
  'composerDetails.disabled': 1,
  'arrangerDetails.tags': 1,
  'arrangerDetails.disabled': 1,
};

/** The looked-up composer documents in the piece's own order (lead first); the lookup doesn't keep it. */
function composerDocs(doc: Document, { enabledOnly }: { enabledOnly: boolean }): Document[] {
  const ids: number[] = (Array.isArray(doc.composerIds) ? doc.composerIds : []).map(Number);
  const details: Document[] = Array.isArray(doc.composerDetails) ? doc.composerDetails : [];
  const byId = new Map(details.map((c) => [Number(c.id), c]));
  const ordered = Array.from(new Set(ids), (id) => byId.get(id)).filter((c): c is Document => Boolean(c));
  return enabledOnly ? ordered.filter((c) => c.disabled !== true) : ordered;
}

const union = (lists: string[][]): string[] => Array.from(new Set(lists.flat()));

function toSummary(doc: Document, instrument: Instrument): PieceSummary {
  const composers = composerDocs(doc, { enabledOnly: true });
  const refs: ComposerRef[] = composers.map((c) => ({
    id: Number(c.id),
    full_name: str(c.composer_full_name),
    first_name: str(c.composer_first_name),
    last_name: str(c.composer_last_name),
  }));
  const lead = refs[0];
  return {
    id: Number(doc.id),
    instrument,
    title: str(doc.title),
    composers: refs,
    composer: lead?.full_name ?? '',
    composer_first_name: lead?.first_name ?? '',
    composer_last_name: lead?.last_name ?? '',
    level: str(doc.level) || 'Unknown',
    instrumentation: strArray(doc.instrumentation),
    arrangers: strArray(doc.arrangers),
    nationality: union(composers.map((c) => strArray(c.nationality))),
    composition_year: str(doc.composition_year),
    duration: str(doc.duration),
    technique_focus: strArray(doc.technique_focus),
    tags: strArray(doc.tags),
    composer_tags: union(composers.map((c) => strArray(c.tags))),
    arranger_tags: union(
      (Array.isArray(doc.arrangerDetails) ? doc.arrangerDetails : [])
        .filter((c: Document) => c.disabled !== true)
        .map((c: Document) => strArray(c.tags))
    ),
    free_download: str(doc.free_download),
    first_published: str(doc.first_published),
    // "Traditional" (id 0) has no death year and doesn't hold a copyright.
    composer_died: composers.filter((c) => Number(c.id) !== 0).map((c) => deathYear(c.died)),
    cover_image: str(doc.cover_image),
    has_recording: strArray(doc.audio_link).length > 0,
  };
}

function dedupeById<T extends { id: number }>(items: T[]): T[] {
  const seen = new Set<number>();
  return items.filter((item) => !seen.has(item.id) && seen.add(item.id));
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** All enabled pieces for an instrument that have at least one enabled composer. */
export async function listPieces(instrument: Instrument): Promise<PieceSummary[]> {
  const db = await getDb();
  const docs = await db
    .collection(collectionFor(instrument))
    .aggregate([
      { $match: { disabled: false } },
      ...composerLookup,
      enabledComposerMatch,
      arrangerLookup,
      { $project: summaryProjection },
    ])
    .toArray();
  return dedupeById(docs.map((doc) => toSummary(doc, instrument)));
}

/** A composer's enabled cello pieces (including co-written ones). */
export async function listComposerPieces(composerId: number): Promise<PieceSummary[]> {
  const db = await getDb();
  const docs = await db
    .collection(collectionFor('cello'))
    .aggregate([
      { $match: { disabled: false } },
      composerIdsField,
      { $match: { composerIds: composerId } },
      { $lookup: { from: 'composers', localField: 'composerIds', foreignField: 'id', as: 'composerDetails' } },
      arrangerLookup,
      { $project: summaryProjection },
    ])
    .toArray();
  return dedupeById(docs.map((doc) => toSummary(doc, 'cello')));
}

/** Everything added in the last `days` days, newest first, up to `limit` pieces. */
export async function listRecentlyAdded(days = 30, limit = 1500): Promise<PieceSummary[]> {
  const db = await getDb();
  // An ObjectId starts with its creation time, so this finds documents added since the cutoff.
  const since = ObjectId.createFromTime(Math.floor(Date.now() / 1000) - days * 24 * 60 * 60);
  const branch = (instrument: Instrument): Document[] => [
    { $match: { disabled: false, _id: { $gte: since } } },
    { $addFields: { instrument } },
  ];
  const [first, ...rest] = INSTRUMENTS;

  // Sort and limit on the raw collections first so the composer lookup only runs on `limit` docs.
  const docs = await db
    .collection(collectionFor(first))
    .aggregate([
      ...branch(first),
      ...rest.map((instrument) => ({
        $unionWith: { coll: collectionFor(instrument), pipeline: branch(instrument) },
      })),
      { $sort: { _id: -1 } },
      { $limit: limit * 2 },
      ...composerLookup,
      enabledComposerMatch,
      { $limit: limit },
      arrangerLookup,
      { $project: summaryProjection },
    ])
    .toArray();

  return docs.map((doc) => ({
    ...toSummary(doc, doc.instrument as Instrument),
    added_at: doc._id?.getTimestamp?.().toISOString(),
  }));
}

/** Specific pieces, used for a user's saved list. Results keep the order of `refs`. */
export async function getPiecesByRefs(
  refs: { pieceId: number; instrument: Instrument }[]
): Promise<PieceSummary[]> {
  const db = await getDb();
  const byInstrument = new Map<Instrument, number[]>();
  for (const { pieceId, instrument } of refs) {
    byInstrument.set(instrument, [...(byInstrument.get(instrument) ?? []), pieceId]);
  }

  const results = await Promise.all(
    Array.from(byInstrument, async ([instrument, ids]) => {
      const docs = await db
        .collection(collectionFor(instrument))
        .aggregate([
          { $match: { id: { $in: ids }, disabled: false } },
          ...composerLookup,
          arrangerLookup,
          { $project: summaryProjection },
        ])
        .toArray();
      return docs.map((doc) => toSummary(doc, instrument));
    })
  );

  const lookup = new Map(results.flat().map((piece) => [`${piece.instrument}:${piece.id}`, piece]));
  return refs
    .map(({ pieceId, instrument }) => lookup.get(`${instrument}:${pieceId}`))
    .filter((piece): piece is PieceSummary => Boolean(piece));
}

/** Composers who get their own page: real people (not Traditional, id 0, or "Various") with a visible record. */
export const hasComposerPage = (composer: { id: number; full_name: string }) =>
  composer.id !== 0 && composer.full_name.trim() !== '' && composer.full_name.trim() !== 'Various';

const visibleComposerFilter = { composer_full_name: { $nin: [null, ''] }, disabled: false };

let slugCache: { at: number; slugs: Promise<Map<number, string>> } | undefined;

/** Every visible composer's page slug, cached for a few minutes per server. */
export function getComposerSlugs(): Promise<Map<number, string>> {
  if (!slugCache || Date.now() - slugCache.at > 5 * 60 * 1000) {
    const slugs = getDb()
      .then((db) =>
        db
          .collection('composers')
          .find(visibleComposerFilter, { projection: { _id: 0, id: 1, composer_full_name: 1 } })
          .toArray()
      )
      .then((docs) => composerSlugMap(docs.map((doc) => ({ id: Number(doc.id), name: str(doc.composer_full_name) }))));
    slugs.catch(() => (slugCache = undefined));
    slugCache = { at: Date.now(), slugs };
  }
  return slugCache.slugs;
}

export async function getPieceDetail(instrument: Instrument, id: number): Promise<PieceDetail | null> {
  const db = await getDb();
  const doc = await db
    .collection(collectionFor(instrument))
    .aggregate([
      { $match: { id, disabled: { $ne: true } } },
      { $limit: 1 },
      ...composerLookup,
    ])
    .next();

  if (!doc) return null;
  const slugs = await getComposerSlugs();

  return {
    id: Number(doc.id),
    instrument,
    title: str(doc.title) || 'Untitled',
    composition_year: str(doc.composition_year),
    level: str(doc.level) || 'Unknown',
    instrumentation: strArray(doc.instrumentation),
    publisher_info: str(doc.publisher_info),
    description: str(doc.description),
    description_sources: strArray(doc.description_sources),
    technical_overview: str(doc.technical_overview),
    technique_focus: strArray(doc.technique_focus),
    where_to_buy_or_download: strArray(doc.where_to_buy_or_download),
    audio_link: strArray(doc.audio_link),
    duration: str(doc.duration),
    arrangers: strArray(doc.arrangers),
    cover_image: str(doc.cover_image),
    cover_credit: str(doc.cover_credit),
    composers: composerDocs(doc, { enabledOnly: false }).map((c) => {
      const ref = { id: Number(c.id), full_name: str(c.composer_full_name) || 'Unknown Composer' };
      return {
        ...ref,
        bio_link: firstUrl(c.bio_link),
        slug: hasComposerPage(ref) && c.disabled !== true ? (slugs.get(ref.id) ?? null) : null,
      };
    }),
  };
}

export async function listComposers(): Promise<ComposerSummary[]> {
  const db = await getDb();
  const [composers, counts] = await Promise.all([
    db
      .collection('composers')
      .find(
        visibleComposerFilter,
        {
          projection: {
            _id: 0,
            id: 1,
            composer_full_name: 1,
            composer_first_name: 1,
            composer_last_name: 1,
            born: 1,
            died: 1,
            nationality: 1,
            tags: 1,
            bio_link: 1,
          },
        }
      )
      .toArray(),
    db
      .collection(collectionFor('cello'))
      .aggregate<{ _id: number; count: number }>([
        { $match: { disabled: false } },
        composerIdsField,
        { $unwind: '$composerIds' },
        { $group: { _id: '$composerIds', count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  const worksByComposer = new Map(counts.map(({ _id, count }) => [_id, count]));
  const slugs = composerSlugMap(composers.map((doc) => ({ id: Number(doc.id), name: str(doc.composer_full_name) })));

  return dedupeById(
    composers.map((doc) => ({
      id: Number(doc.id),
      composer_full_name: str(doc.composer_full_name),
      composer_first_name: str(doc.composer_first_name),
      composer_last_name: str(doc.composer_last_name),
      born: str(doc.born),
      died: str(doc.died),
      nationality: strArray(doc.nationality),
      tags: strArray(doc.tags),
      bio_link: firstUrl(doc.bio_link),
      cello_works: worksByComposer.get(doc.id) ?? 0,
      slug: slugs.get(Number(doc.id)) ?? '',
    }))
  );
}

// The data-entry tool records `added_at`; resources inserted with an ObjectId carry their creation time in it.
// Older resources with numeric ids have neither, so they never count as new.
/** When a resource or book was added: its added_at date, or else the time inside its ObjectId. */
function addedAt(doc: Document): string | undefined {
  if (doc.added_at instanceof Date) return doc.added_at.toISOString();
  if (doc._id instanceof ObjectId) return doc._id.getTimestamp().toISOString();
  return undefined;
}

/** A literature document as the Literature page shows it. */
export function toBook(doc: Document): LiteratureBook {
  return {
    _id: String(doc._id),
    title: str(doc.title),
    authors: strArray(doc.authors),
    publisher: str(doc.publisher),
    year: str(doc.year),
    original_year: str(doc.original_year),
    isbn: str(doc.isbn),
    topic: str(doc.topic),
    url: str(doc.url),
    extra_links: strArray(doc.extra_links).filter((v) => /^https?:\/\//.test(v)),
    description: str(doc.description),
    description_sources: strArray(doc.description_sources),
    added_at: addedAt(doc),
  };
}

/** Books for the Literature page, alphabetical by title. */
export async function listLiterature(): Promise<LiteratureBook[]> {
  const db = await getDb();
  const docs = await db.collection('literature').find({ disabled: false }).sort({ title: 1 }).toArray();
  return docs.map(toBook);
}

/** A resource document as the Resource Catalog shows it. */
export function toResource(doc: Document): Resource {
  return {
    _id: String(doc._id),
    title: str(doc.title),
    description: str(doc.description),
    url: str(doc.url),
    extra_links: strArray(doc.extra_links).filter((v) => /^https?:\/\//.test(v)),
    description_sources: strArray(doc.description_sources),
    added_at: addedAt(doc),
  };
}

export async function listResources(): Promise<Resource[]> {
  const db = await getDb();
  const docs = await db.collection('resources').find({ disabled: false }).sort({ title: 1 }).toArray();
  return docs.map(toResource);
}

/** The composer whose page is /composers/<slug>, with their cello pieces; null when there is no such page. */
export async function getComposerPage(slug: string): Promise<{ composer: ComposerSummary; pieces: PieceSummary[] } | null> {
  const slugs = await getComposerSlugs();
  const id = Array.from(slugs).find(([, value]) => value === slug)?.[0];
  if (id === undefined) return null;

  const db = await getDb();
  const doc = await db.collection('composers').findOne({ id, ...visibleComposerFilter });
  if (!doc) return null;
  const composer: ComposerSummary = {
    id,
    composer_full_name: str(doc.composer_full_name),
    composer_first_name: str(doc.composer_first_name),
    composer_last_name: str(doc.composer_last_name),
    born: str(doc.born),
    died: str(doc.died),
    nationality: strArray(doc.nationality),
    tags: strArray(doc.tags),
    bio_link: firstUrl(doc.bio_link),
    cello_works: 0,
    slug,
  };
  if (!hasComposerPage({ id, full_name: composer.composer_full_name })) return null;

  const pieces = await listComposerPieces(id);
  if (pieces.length === 0) return null;
  return { composer: { ...composer, cello_works: pieces.length }, pieces };
}
