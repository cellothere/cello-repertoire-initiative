import type { Instrument } from './instruments';

/** A composer as attached to a piece. Co-written works list several, lead composer first. */
export interface ComposerRef {
  id: number;
  full_name: string;
  first_name: string;
  last_name: string;
}

/** The fields needed to list, filter and sort a piece. Shared by the API and the UI. */
export interface PieceSummary {
  id: number;
  instrument: Instrument;
  title: string;
  /** Every composer of the piece, lead first. */
  composers: ComposerRef[];
  /** The lead composer, used for sorting. */
  composer: string;
  composer_first_name: string;
  composer_last_name: string;
  level: string;
  instrumentation: string[];
  /** Arranger credits, so a search for the arranger's name finds the piece. */
  arrangers: string[];
  /** Combined across all of the piece's composers. */
  nationality: string[];
  composition_year: string;
  duration: string;
  technique_focus: string[];
  tags: string[];
  /** Combined across all of the piece's composers. */
  composer_tags: string[];
  /** Tags of arrangers whose credited name matches a composer record. */
  arranger_tags: string[];
  /** "public-domain", "from-composer" or ''; see lib/copyright.ts. */
  free_download: string;
  /** Four-digit year of first publication, or '' if unpublished or unknown. */
  first_published: string;
  /** Each composer's death year (null if living or unknown), for the public-domain check. */
  composer_died: (number | null)[];
  /** Site path of the edition's cover (e.g. "/covers/charvey/CHP113.jpg"), or '' to use the level illustration. */
  cover_image: string;
  /** The piece has at least one recording link, for the "Has a recording" filter. */
  has_recording: boolean;
  /** ISO date derived from the document's ObjectId; only set by the recently-added endpoint. */
  added_at?: string;
}

export interface PieceDetail {
  id: number;
  instrument: Instrument;
  title: string;
  composition_year: string;
  level: string;
  instrumentation: string[];
  publisher_info: string;
  description: string;
  /** Source URLs for the description's [1], [2]… citation markers, in order (item 0 is [1]). */
  description_sources: string[];
  technical_overview: string;
  technique_focus: string[];
  where_to_buy_or_download: string[];
  audio_link: string[];
  duration: string;
  /** Who arranged it, when the piece is an arrangement; shown under the composer line. */
  arrangers: string[];
  /** Site path of the edition's cover, or '' if there is none. */
  cover_image: string;
  /** Who supplied the cover, credited under it (e.g. "C. Harvey Publications"). */
  cover_credit: string;
  /** Lead composer first. Empty when the composer record is missing. */
  composers: {
    id: number;
    full_name: string;
    bio_link: string | null;
    /** The composer's page (/composers/<slug>), or null for Traditional, Various or a hidden composer. */
    slug: string | null;
  }[];
}

export interface ComposerSummary {
  id: number;
  composer_full_name: string;
  composer_first_name: string;
  composer_last_name: string;
  born: string;
  died: string;
  nationality: string[];
  tags: string[];
  bio_link: string | null;
  cello_works: number;
  /** Address of the composer's page (/composers/<slug>); see lib/slugs.ts. */
  slug: string;
}

export interface Resource {
  _id: string;
  title: string;
  description: string;
  url: string;
  /** Further links shown under the description, e.g. a teacher's website beside their YouTube channel. */
  extra_links: string[];
  /** URLs for the description's [1], [2]… citation markers (item 0 is [1]), as on pieces. */
  description_sources: string[];
  /** When the resource was added (ISO date), if known; resources from before dates were recorded have none. */
  added_at?: string;
}

/** Topics a Literature book is filed under, in the order the page offers them. */
export const LITERATURE_TOPICS = ['Technique', 'Pedagogy', 'Repertoire', 'History', 'Teaching Students with Disabilities'] as const;
export type LiteratureTopic = (typeof LITERATURE_TOPICS)[number];

/** A book about playing, teaching or learning the cello (the Literature page), as opposed to music to play. */
export interface LiteratureBook {
  _id: string;
  title: string;
  /** Authors, editors and translators in credit order; roles are written into the name, e.g. "Jane Doe (translator)". */
  authors: string[];
  publisher: string;
  /** Year of the edition linked to. */
  year: string;
  /** Year of first publication when the linked edition is a reprint or translation; empty otherwise. */
  original_year: string;
  isbn: string;
  topic: LiteratureTopic | string;
  /** The publisher's (or self-publishing author's) page for the book. */
  url: string;
  extra_links: string[];
  description: string;
  /** URLs for the description's [1], [2]… citation markers. */
  description_sources: string[];
  /** When the book was added to the Literature page (ISO date), for Recently Added. */
  added_at?: string;
}

export type SortKey =
  | 'level-asc'
  | 'level-desc'
  | 'title-asc'
  | 'title-desc'
  | 'composer-asc'
  | 'composer-desc'
  | 'year-asc'
  | 'year-desc'
  | 'duration-asc'
  | 'duration-desc';

export type ViewMode = 'grid' | 'list';
