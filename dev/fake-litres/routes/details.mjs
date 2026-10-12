// A book's details and its files, as Litres' catalog serves them:
// GET /arts/{art id} and GET /arts/{art id}/files/grouped. Both are built from
// the book's record in the library, in production's key paths and value
// types, with an invented annotation and genres. As in production, neither
// needs a session, and neither counts a download. The book's persons are
// named as the request's site names them.
import { createHash } from 'node:crypto';

import { epub } from '../epub.mjs';
import { artNotFound } from '../errors.mjs';
import { createPrng } from '../prng.mjs';
import { personsOn } from '../sites.mjs';
import { AUDIOBOOK, EPUB_BOOK, PDF_BOOK, TEXT_BOOK } from '../state.mjs';

// A uuid that depends only on `text`.
function uuidOf(text) {
  const hex = createHash('sha256').update(text).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const slugOf = (name) => name.toLowerCase().replace(/[^a-z]+/g, '-');

// Invented genres and tags, each with production's keys.
const GENRES = ['Classic novels', 'Russian classics', 'Short stories', 'Plays', 'Letters and diaries', 'Essays']
  .map((name, i) => ({ id: 90001 + i, uuid: uuidOf('genre:' + name), name, is_root: false, url: `/genre/${slugOf(name)}-${90001 + i}/`, is_main: false }));
const TAGS = ['family saga', 'nineteenth century', 'test library']
  .map((name, i) => ({ id: 80001 + i, uuid: uuidOf('tag:' + name), name, is_root: false, url: `/tags/${slugOf(name)}/` }));

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const authorOf = (book) => (book.persons.find((p) => p.role === 'author') || { full_name: '' }).full_name;

// The invented annotation: a few sentences about the test library, in
// paragraphs, as production's html_annotation.
export function annotation(book) {
  return `<p>${escapeHtml(book.title)} by ${escapeHtml(authorOf(book))} is one of the books in the fake Litres API's ` +
    'test library.</p><p>This description, its genres and its files are invented for testing.</p>';
}

// An invented other edition of the book, as production links re-releases
// and audio versions in a book's details, and not in the lists. Its persons
// are the book's, as `site` names them.
function linkedArt(book, site) {
  const id = book.id + 900000000;
  const url = book.url.replace(/-\d+\/$/, '-' + id + '/');
  return {
    id,
    uuid: uuidOf('linked:' + book.id),
    cover_url: '/pub/c/cover/' + id + '.jpg',
    url,
    title: book.title,
    cover_ratio: 1.5,
    is_draft: false,
    art_type: book.art_type,
    prices: { ...book.prices },
    is_auto_speech_gift: false,
    availability: 1,
    is_free: false,
    persons: personsOn(site, book.persons).map((person) => ({ ...person })),
    my_art_status: 0,
    is_subscription_art: false,
    is_available_with_subscription: false,
    library_information: null,
    release_file_id: id + 1,
    preview_file_id: id + 2,
    first_time_sale_at: book.available_from,
    linked_art_group: 're_releases',
    is_auto_speech: false,
    can_be_preordered: false,
    is_hidden: false,
    available_from: book.available_from,
    alternate_urls: [{ url: 'https://example.invalid' + url, language: 'en' }],
    language_code: book.language_code,
    is_draft_full_free: false,
    is_adult_content: false,
    adult_content_type: 'none',
    cover_height: 1500,
    cover_width: 1000,
  };
}

// The book's details under payload.data: its record from the lists, with the
// keys only the details have, and its persons as `site` names them. `html`
// replaces the annotation.
function details(book, seed, html, site) {
  const prng = createPrng('details:' + seed + ':' + book.id);
  const pool = [...GENRES];
  const genres = Array.from({ length: prng.int(1, 3) }, (_, i) => ({ ...pool.splice(prng.int(0, pool.length - 1), 1)[0], is_main: i === 0 }));
  const date = book.available_from.slice(0, 10);
  const publisher = { id: 70001, name: 'Fake Classics Press', url: 'publisher/fake-classics-press/' };
  const about = { title: book.title + ' by ' + authorOf(book), description: null, rel_canonical_url: null, seo_robots: null,
    open_graph_title: null, open_graph_description: null, text: null, annotation: null };
  const reviews = prng.int(0, 40);
  return {
    ...book,
    prices: { ...book.prices, price_with_bonus: null, earned_bonuses_amount: null, can_earned_bonuses_amount_after_sign_up_loyalty: 0 },
    persons: personsOn(site, book.persons).map((person) => ({ ...person, image_url: null, metric_counters: [], is_subscribed: false })),
    linked_arts: [linkedArt(book, site)],
    is_subscribed_to_podcast: false,
    is_subscribed_to_audio_draft: false,
    is_trusted_cover: false,
    art_refresh_in_days: 0,
    images_count: 0,
    is_files_pending_for_download: false,
    is_epub_pending_for_download: false,
    is_available_with_litres_subscription_plans: [1],
    is_abonement_forbidden: false,
    html_annotation: html,
    html_annotation_litres: html,
    original_html_annotation: html,
    original_html_annotation_litres: html,
    moderation_marks: null,
    first_time_sale_at: book.available_from,
    is_azimyt_trial: false,
    is_pdw_trial: false,
    is_discount_forbidden: false,
    is_preorder_show_fragment: false,
    reviews_count: reviews,
    livelib_rated_count: 0,
    livelib_rated_avg: 0,
    livelib_ratings: { rating_1_count: 0, rating_2_count: 0, rating_3_count: 0, rating_4_count: 0, rating_5_count: 0 },
    parent_podcast_name: null,
    parent_podcast_id: null,
    parent_podcast_url: null,
    podcast_episodes_count: null,
    podcast_last_episode_publication_date: null,
    is_podcast_complete: false,
    is_podcast_last_episode: false,
    is_webtoon_complete: false,
    genres,
    tags: TAGS.slice(0, 1 + (book.id % TAGS.length)),
    paper_book: null,
    paper_books: [],
    additional_covers: [],
    isbn: '000-0-00000-000-0',
    publication_date: book.date_written_at || date,
    quotes_count: 0,
    is_auto_speech: false,
    youtube_videos: [],
    contents_url: `pub/c/cover/${book.id}.xml`,
    is_prohibited_for_sale: false,
    additional_info: {
      registered_at: book.available_from,
      translated_at: null,
      current_pages_or_seconds: Math.ceil(book.symbols_count / 2000),
      expected_pages_or_seconds: null,
    },
    publisher,
    copyrighter: publisher,
    rightholders: [publisher],
    is_referrable: false,
    min_review_length: 50,
    is_delete_review_available: false,
    referral: null,
    alisa_url: null,
    update_events: [],
    prequels: [],
    alternate_urls: [{ url: 'https://example.invalid' + book.url, language: 'en' }],
    is_art_online_readable: book.art_type !== AUDIOBOOK,
    webtoon_chapter_number: null,
    webtoon_parent_id: null,
    next_webtoon_chapter_id: null,
    expected_chapters_count: null,
    is_audio_serial_finished: false,
    has_chapters: false,
    chapters_total_reviews_count: 0,
    meta_title: null,
    meta_tags: { root: about, readonline: null, reviews: null, quotes: null },
  };
}

// One file in a group, with production's keys.
function file(book, { id = book.release_file_id, name, mime, extension = null, size, pages = null, seconds = null, pdf = false }) {
  return {
    id,
    filename: name,
    mime,
    extension,
    is_additional: false,
    release_date: book.last_released_at.slice(0, 10),
    pages,
    size,
    seconds,
    pdf_page_size_width: pdf ? 595 : null,
    pdf_page_size_height: pdf ? 842 : null,
  };
}

// The book's files, grouped as production groups them. The EPUB a send
// saves is the size of the one the fake serves through a link: for a book in
// Litres' own format, a conversion whose extension is "epub"; for an EPUB
// book, the file in the epub_book group. A book without a file has none.
function files(book) {
  if (book.release_file_id === null) return [];
  const base = (book.url.split('/').filter(Boolean).pop() || 'book').replace(/-\d+$/, '');
  const pages = Math.ceil(book.symbols_count / 2000);
  const prng = createPrng('files:' + book.id);
  const size = (min, max) => prng.int(min, max);
  const fragment = book.release_file_id + 1;
  const bytes = epub(book).length;
  switch (book.art_type) {
    case TEXT_BOOK:
      return [{
        file_type: 'unknown',
        files: [
          ['fb2.zip', size(200000, 2000000)],
          ['epub', bytes],
          ['fb3', size(200000, 2000000)],
          ['txt.zip', size(100000, 1000000)],
        ].map(([extension, n]) => file(book, { name: base + '.zip', mime: 'application/zip', extension, size: n, pages })),
      }];
    case EPUB_BOOK:
      return [
        { file_type: 'epub_book', files: [file(book, { name: base + '.epub', mime: 'application/epub+zip', size: bytes, pages })] },
        {
          file_type: 'introductory_fragment_epub',
          files: [file(book, { id: fragment, name: base + '-fragment.epub', mime: 'application/epub+zip', size: size(5000, 50000), pages: 10 })],
        },
      ];
    case PDF_BOOK:
      return [
        { file_type: 'pdf_book', files: [file(book, { name: base + '.pdf', mime: 'application/pdf', size: size(1000000, 9000000), pages, pdf: true })] },
        {
          file_type: 'introductory_fragment_pdf',
          files: [file(book, { id: fragment, name: base + '-fragment.pdf', mime: 'application/pdf', size: size(50000, 500000), pages: 10, pdf: true })],
        },
      ];
    case AUDIOBOOK:
      return [
        {
          file_type: 'standard_quality_mp3',
          files: [1, 2, 3].map((part) => file(book, { id: book.release_file_id + 1 + part, name: `${base}-${part}.mp3`, mime: 'audio/mpeg',
            size: size(5000000, 20000000), seconds: size(600, 2400) })),
        },
        {
          file_type: 'introductory_fragment_mp3',
          files: [file(book, { id: fragment, name: base + '-fragment.mp3', mime: 'audio/mpeg', size: size(500000, 2000000), seconds: 300 })],
        },
      ];
    default:
      return [];
  }
}

// Returns the test controls, which become fake.details: `annotations`, a
// Map from a book id to the html_annotation to serve instead of the invented
// one.
export function register(router, { state }) {
  const annotations = new Map();
  const find = (ctx) => {
    const book = state.library.find((b) => String(b.id) === ctx.params.artId);
    if (!book) throw artNotFound(ctx.params.artId);
    return book;
  };
  router.add('GET', '/arts/:artId', (ctx) => {
    const book = find(ctx);
    return { data: details(book, state.seed, annotations.has(book.id) ? annotations.get(book.id) : annotation(book), ctx.site) };
  });
  router.add('GET', '/arts/:artId/files/grouped', (ctx) => ({ data: files(find(ctx)) }));
  return { details: { annotations, annotation } };
}
