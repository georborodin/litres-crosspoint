import { createPrng } from './prng.mjs';

// Invented placeholder people only; nothing here comes from a real account.
const FIRST_NAMES = ['Anna', 'Boris', 'Vera', 'Gleb', 'Daria', 'Egor', 'Zoya', 'Ilya'];
const LAST_NAMES = ['Testova', 'Primerov', 'Obraztsova', 'Fiktivny', 'Shablonova', 'Makov'];

const isoDate = (date) => date.toISOString().slice(0, 10);

// The seeded user, as GET /users/me returns it under payload.data. The keys
// and value types follow production's response, as the contract check sees
// it. Where production answered null or an empty list, the fake does too:
// there was no type to copy.
function createUser(prng) {
  const id = prng.int(100000000, 999999999);
  const firstName = prng.pick(FIRST_NAMES);
  const lastName = prng.pick(LAST_NAMES);
  const email = 'test-user-' + id + '@example.invalid';
  const phone = '000' + prng.int(1000000, 9999999);
  const registeredAt = new Date(Date.UTC(2015 + prng.int(0, 9), prng.int(0, 11), prng.int(1, 28), prng.int(0, 23)));
  const birthday = new Date(Date.UTC(1960 + prng.int(0, 40), prng.int(0, 11), prng.int(1, 28)));
  const balance = prng.int(0, 500);
  const bonus = prng.int(0, 300);

  return {
    id,
    login: 'test-user-' + id,
    is_staff: false,
    is_tester: false,
    profile: {
      phone_number: phone,
      is_phone_confirmed: true,
      is_email_confirmed: true,
      email,
      first_name: firstName,
      middle_name: null,
      last_name: lastName,
      nickname: null,
      has_folder_arts: false,
      avatar_url: 'https://example.invalid/avatars/' + id + '.png',
      birthday: isoDate(birthday),
      registered_at: registeredAt.toISOString(),
      phone_country_code: '000',
    },
    account: { display: balance, real: balance, full: balance + bonus, bonus },
    settings: { profile_privacy: 'private', is_safemode_enabled: false },
    abonement: {
      id: null,
      is_active: false,
      purchase_origin: null,
      price: null,
      rebill_id: null,
      gift_arts_refresh_at: null,
      valid_till: null,
      grace_period_start: null,
      payment_system_id: null,
    },
    subscription: {
      id: null,
      is_active: false,
      purchase_origin: null,
      start_date: null,
      valid_till: null,
      grace_period_start: null,
      rebill_id: null,
      payment_system_id: null,
      is_freeze_period: false,
    },
    partner_subscriptions: { has_active: false, subscriptions: [] },
    ab_tests: [],
    socials: [{
      id: prng.int(1000, 9999),
      provider_user_id: 'example-' + prng.int(100000, 999999),
      provider_code: 'example',
      full_name: firstName + ' ' + lastName,
      email,
    }],
    phone: { number: phone, is_confirmed: true, country_code: '000' },
    loyalty: {
      is_loyalty_user: false,
      bonuses_info: {
        current_cashback_percent: 0,
        current_loyalty_level_range: { current_level_start: 0, next_level_threshold: 1000 },
        purchase_amount_for_next_level: 1000,
        current_available_bonuses: bonus,
        nearest_expiration_bonuses: { total: 0, expired_at: isoDate(new Date(Date.UTC(2030, 0, 1))) },
        discount_card_status: 'none',
      },
      need_show_welcome_bonuses: false,
    },
    library_info: {
      title: '',
      logo: { url: null, ratio: null },
      host: '',
      is_librarian: false,
      is_library_user: false,
      is_library_domain: false,
      is_school_domain: false,
      is_school_user: false,
    },
    is_wink_subscriber: false,
    country_code: 'XX',
  };
}

// art_type values: Litres' own format, audiobooks, PDF books and EPUB books.
export const TEXT_BOOK = 0;
export const AUDIOBOOK = 1;
export const PDF_BOOK = 4;
export const EPUB_BOOK = 24;
// The art_type values Litres lists as text books (art_groups=1).
export const TEXT_BOOK_TYPES = [TEXT_BOOK, PDF_BOOK, EPUB_BOOK];
// Every art_type number production knows, the values art_types takes. The
// fake's books have only the four above.
export const ART_TYPES = [0, 1, 4, 10, 11, 12, 16, 17, 18, 19, 22, 23, 24, 25, 26, 27, 28];

// Reading states. In the fake, an archived book is neither being read nor
// finished.
export const NOT_STARTED = 'not-started';
export const READING = 'reading';
export const FINISHED = 'finished';
export const ARCHIVED = 'archived';

// Public-domain Russian classics with the year each was written, for the
// seeded library. English titles keep them readable in the reader's built-in
// font. Titles and authors are real; everything else about a book is invented.
const TEXT_BOOKS = [
  ['War and Peace', 'Leo Tolstoy', 1869],
  ['Anna Karenina', 'Leo Tolstoy', 1878],
  ['The Death of Ivan Ilyich', 'Leo Tolstoy', 1886],
  ['Crime and Punishment', 'Fyodor Dostoevsky', 1866],
  ['The Idiot', 'Fyodor Dostoevsky', 1869],
  ['The Brothers Karamazov', 'Fyodor Dostoevsky', 1880],
  ['Notes from Underground', 'Fyodor Dostoevsky', 1864],
  ['Demons', 'Fyodor Dostoevsky', 1872],
  ['Eugene Onegin', 'Alexander Pushkin', 1833],
  ['The Captain\'s Daughter', 'Alexander Pushkin', 1836],
  ['The Queen of Spades', 'Alexander Pushkin', 1834],
  ['Dead Souls', 'Nikolai Gogol', 1842],
  ['The Overcoat', 'Nikolai Gogol', 1842],
  ['Taras Bulba', 'Nikolai Gogol', 1835],
  ['A Hero of Our Time', 'Mikhail Lermontov', 1840],
  ['Fathers and Sons', 'Ivan Turgenev', 1862],
  ['A Nest of the Gentry', 'Ivan Turgenev', 1859],
  ['Oblomov', 'Ivan Goncharov', 1859],
  ['Woe from Wit', 'Alexander Griboyedov', 1825],
  ['The Cherry Orchard', 'Anton Chekhov', 1904],
  ['The Seagull', 'Anton Chekhov', 1896],
  ['Ward No. 6', 'Anton Chekhov', 1892],
  ['What Is to Be Done?', 'Nikolai Chernyshevsky', 1863],
  ['The Golovlyov Family', 'Mikhail Saltykov-Shchedrin', 1880],
];
const AUDIOBOOKS = [
  ['The Inspector General', 'Nikolai Gogol', 1836],
  ['Boris Godunov', 'Alexander Pushkin', 1825],
  ['Uncle Vanya', 'Anton Chekhov', 1898],
  ['Poor Folk', 'Fyodor Dostoevsky', 1846],
];
// Invented narrators for the audiobooks.
const NARRATORS = ['Pavel Golosov', 'Irina Chtetsova', 'Oleg Diktorov'];

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function shuffle(prng, list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = prng.int(0, i);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function uuid(prng) {
  const hex = Array.from({ length: 16 }, () => prng.int(0, 255).toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const timestamp = (date) => date.toISOString().slice(0, 19);

// The time the seeded library is as of: just after the latest acquisition.
const NOW = Date.UTC(2026, 8, 30, 12);
const MINUTE = 60 * 1000;

// Who reads what: an audiobook in each state, and among the text books six
// being read, six finished and five archived, so more than 16 text books stay
// out of the archive.
function pickReadingStates(prng) {
  const states = new Map();
  const audio = shuffle(prng, AUDIOBOOKS);
  [NOT_STARTED, READING, FINISHED, ARCHIVED].forEach((state, i) => states.set(audio[i][0], state));
  const text = shuffle(prng, TEXT_BOOKS);
  text.forEach(([title], i) => states.set(title, i < 6 ? READING : i < 12 ? FINISHED : i < 17 ? ARCHIVED : NOT_STARTED));
  return states;
}

// The seeded user's books, most recently acquired first, as GET
// /users/me/arts returns them under payload.data, and each book's reading
// state. The keys and value types follow production's response, as the
// contract check sees it. Where production answered null or an empty list,
// the fake does too: there was no type to copy. `readingPrng` draws the
// reading states, apart from the rest of the library.
//
// The reading state shows in the item fields as it does in production:
// read_percent is how far the user has read, read_at when they last read the
// book, and is_finished their mark that they finished it. purchased_at is
// when the book was acquired, and interacted_at when it was archived, or
// acquired if it wasn't.
function createLibrary(prng, readingPrng) {
  const order = shuffle(prng, TEXT_BOOKS).map((book) => [...book, TEXT_BOOK]);
  // Audiobooks land among the 16 most recent books, so a list that forgot the
  // text-only filter would show them on the reader's one page.
  for (const book of shuffle(prng, AUDIOBOOKS)) order.splice(prng.int(0, 15), 0, [...book, AUDIOBOOK]);
  const states = pickReadingStates(readingPrng);
  // book id -> {state, at}: `at` is when the book was last read (reading,
  // finished) or archived, some time after it was acquired; null when not
  // started. No two books share a time, so every list has one order.
  const readingStates = new Map();
  const times = new Set();
  const timeAfter = (acquired) => {
    let at;
    do at = timestamp(new Date(acquired + readingPrng.int(1, (NOW - acquired) / MINUTE) * MINUTE)); while (times.has(at));
    times.add(at);
    return at;
  };

  const people = new Map();
  const person = (fullName, role) => {
    if (!people.has(fullName)) people.set(fullName, { id: prng.int(1000000, 9999999), uuid: uuid(prng) });
    const { id, uuid: personUuid } = people.get(fullName);
    return { id, uuid: personUuid, full_name: fullName, full_rodit: fullName, url: '/author/' + slug(fullName) + '/', role };
  };
  const ids = new Set();
  const newId = () => {
    let id;
    do id = prng.int(10000000, 99999999); while (ids.has(id));
    ids.add(id);
    return id;
  };
  let acquired = NOW;

  // An invented publisher series holding about a third of the text books.
  const members = new Set(order.filter(([, , , artType]) => artType === TEXT_BOOK && prng.int(0, 2) === 0)
    .map(([title]) => title));
  const seriesId = prng.int(10000, 99999);
  const series = {
    id: seriesId,
    uuid: uuid(prng),
    name: 'Russian Classics',
    url: '/series/russian-classics-' + seriesId + '/',
    arts_count: members.size,
  };
  let position = 0;

  const library = order.map(([title, author, year, artType]) => {
    const id = newId();
    // Some text books have a synced audio version, which the user needn't own.
    const synced = artType === TEXT_BOOK && prng.int(0, 3) === 0 ? newId() : null;
    acquired -= prng.int(1, 20) * 24 * 60 * 60 * 1000;
    const updated = new Date(acquired - prng.int(1, 400) * 24 * 60 * 60 * 1000);
    const state = states.get(title);
    const at = state === NOT_STARTED ? null : timeAfter(acquired);
    readingStates.set(id, { state, at });
    const persons = [person(author, 'author')];
    if (artType === AUDIOBOOK) persons.push(person(prng.pick(NARRATORS), 'reader'));
    const votes = Array.from({ length: 5 }, () => prng.int(0, 400));
    const total = votes.reduce((a, b) => a + b, 0);
    return {
      id,
      uuid: uuid(prng),
      cover_url: '/pub/c/cover/' + id + '.jpg',
      url: '/book/' + slug(author) + '/' + slug(title) + '-' + id + '/',
      title,
      cover_ratio: 1.5,
      is_draft: false,
      art_type: artType,
      prices: {
        final_price: 0,
        inapp_price: null,
        inapp_base_price: null,
        full_price: 0,
        discount_price: null,
        litcoin_count: 0,
        inapp_name: null,
        inapp_base_name: null,
        currency: 'RUB',
        discount_percent: null,
        cost_with_bonus: 0,
        bonus_money: 0,
        account_money: 0,
        can_be_paid_by_account_money: false,
        promotions: null,
      },
      is_auto_speech_gift: false,
      subtitle: '',
      min_age: prng.pick([0, 12, 16]),
      is_adult_content: false,
      adult_content_type: 'none',
      cover_height: 1500,
      cover_width: 1000,
      foreign_publisher_id: null,
      language_code: 'en',
      symbols_count: prng.int(20000, 3000000),
      expected_symbols_count: null,
      podcast_serial_number: null,
      last_updated_at: timestamp(updated),
      last_released_at: timestamp(updated),
      read_percent: state === READING ? readingPrng.int(1, 99) : state === FINISHED ? 100 : 0,
      is_finished: state === FINISHED,
      is_free: false,
      is_promo: false,
      is_advertising: false,
      advertising_marking: null,
      event_data: null,
      my_art_status: 1,
      is_subscription_art: false,
      is_available_with_subscription: false,
      is_available_with_litres_subscription: false,
      availability_with_partner_subscriptions: [],
      art_subscription_status_for_user: 'no_subscription',
      is_abonement_art: false,
      is_available_with_abonement: false,
      is_subscription_token_art: false,
      is_available_with_subscription_token: false,
      can_be_preordered: false,
      is_preorder_notified_for_user: false,
      is_exclusive_abonement: false,
      is_drm: false,
      in_gifts: 0,
      is_fourth_art_gift: false,
      podcast_left_to_buy: null,
      availability: 1,
      available_from: timestamp(updated),
      library_information: null,
      persons,
      is_liked: false,
      rating: {
        user_rating: null,
        rated_1_count: votes[0],
        rated_2_count: votes[1],
        rated_3_count: votes[2],
        rated_4_count: votes[3],
        rated_5_count: votes[4],
        rated_avg: total ? Math.round((votes.reduce((sum, n, i) => sum + n * (i + 1), 0) / total) * 10) / 10 : 0,
        rated_total_count: total,
      },
      linked_arts: [],
      series: members.has(title) ? [{ ...series, top_arts: [], unique_arts_count: members.size, art_order: ++position }] : [],
      date_written_at: year + '-01-01',
      release_file_id: prng.int(100000000, 999999999),
      preview_file_id: null,
      labels: { is_bestseller: false, is_litres_exclusive: false, is_new: false, is_sales_hit: false, is_audio_series: false },
      in_folders: null,
      is_archived: state === ARCHIVED,
      interacted_at: state === ARCHIVED ? at : timestamp(new Date(acquired)),
      read_at: state === READING || state === FINISHED ? at : null,
      purchased_at: timestamp(new Date(acquired)),
      is_hidden: false,
      synchronized_arts: synced ? [{ id: synced }] : [],
      synchronizations: synced ? [{ id: prng.int(100000, 999999), text_art_id: id, audio_art_id: synced }] : [],
      alternative_version: synced ? { id: synced, link_type: 'SYNCED' } : null,
      alternative_versions: synced ? [{ id: synced, link_type: 'SYNCED', art_type: AUDIOBOOK }] : [],
      in_user_cart_status: 'not_in_cart',
      is_draft_full_free: false,
      webtoon_chapters_count: null,
      webtoon_last_read_chapter_id: null,
      webtoon_last_read_chapter_number: null,
      last_read_chapter_id: null,
      last_read_chapter_number: null,
      current_chapters_count: null,
      is_audio_serial_completed: false,
    };
  });
  // The most recently finished text book was marked finished before its end,
  // drawn last so every other draw stays as it was.
  const finished = library.filter((book) => book.art_type === TEXT_BOOK && readingStates.get(book.id).state === FINISHED);
  const latest = finished.reduce((a, b) => (readingStates.get(b.id).at > readingStates.get(a.id).at ? b : a));
  latest.read_percent = readingPrng.int(70, 95);
  return { library, readingStates };
}

// Invented volume titles for the generated books, numbered per author. The
// Cyrillic ones exercise search and file names on the web UI card; the long
// one makes a file name over the reader's 100 bytes.
const ENGLISH_TITLES = ['Collected Works, Volume %d', 'Selected Writings, Volume %d', 'Letters and Diaries, Volume %d'];
const CYRILLIC_TITLES = ['Собрание сочинений. Том %d', 'Избранные произведения. Том %d',
  'Полное собрание сочинений в двадцати томах. Том %d'];

// The first generated books: one of each kind the web UI card can't send,
// all in "my books", the card's library, then an EPUB book, which it can.
// Then three more it can send: a book without a cover, a book whose cover the
// fake doesn't serve, and a book in a series that gives it no number.
const FIRST_KINDS = [
  { artType: PDF_BOOK },
  { artType: TEXT_BOOK, drm: true },
  { artType: TEXT_BOOK, noFile: true },
  { artType: TEXT_BOOK, notOwn: true },
  { artType: EPUB_BOOK },
  { artType: TEXT_BOOK, noCover: true },
  { artType: TEXT_BOOK, unservedCover: true },
  { artType: TEXT_BOOK, unnumbered: true },
];

// `count` books after the seeded ones in every list, drawn from `prng` alone,
// so the seeded library is the same with or without them. They are acquired
// before the oldest seeded book, and the archived ones are archived before
// every seeded archived book. None is being read or finished. Each starts as a
// copy of a seeded book, so it has the same keys and value types. Adds their
// reading states to `readingStates`, and the book whose cover the fake doesn't
// serve to `unservedCovers`.
function generateBooks(prng, library, readingStates, unservedCovers, count) {
  const textTemplate = library.find((b) => b.art_type === TEXT_BOOK);
  const audioTemplate = library.find((b) => b.art_type === AUDIOBOOK);
  const distinct = (people) => [...new Map(people.map((p) => [p.full_name, p])).values()];
  const authors = distinct(library.map((b) => b.persons[0]));
  const narrators = distinct(library.filter((b) => b.art_type === AUDIOBOOK).map((b) => b.persons[1]));

  const ids = new Set(library.flatMap((b) => [b.id, ...b.synchronized_arts.map((s) => s.id)]));
  const fileIds = new Set(library.map((b) => b.release_file_id));
  const unique = (used, min, max) => {
    let id;
    do id = prng.int(min, max); while (used.has(id));
    used.add(id);
    return id;
  };
  const volumes = new Map();
  const title = (author, patterns) => {
    const pattern = prng.pick(patterns);
    const key = author.full_name + '|' + pattern;
    volumes.set(key, (volumes.get(key) || 0) + 1);
    return pattern.replace('%d', String(volumes.get(key)));
  };

  const DAY = 24 * 60 * 60 * 1000;
  let acquired = Math.min(...library.map((b) => Date.parse(b.available_from + 'Z')));
  const archivedTimes = library.map((b) => readingStates.get(b.id)).filter((s) => s.state === ARCHIVED).map((s) => s.at);
  let archivedAt = archivedTimes.length ? Math.min(...archivedTimes.map((at) => Date.parse(at + 'Z'))) : NOW;

  const books = [];
  for (let i = 0; i < count; i++) {
    const kind = FIRST_KINDS[i] || {
      artType: prng.int(0, 9) === 0 ? AUDIOBOOK : TEXT_BOOK,
      archived: prng.int(0, 9) === 0,
    };
    const author = prng.pick(authors);
    // Archived ones stay in English. They did so for the reader's Archive
    // list, whose menus have no Cyrillic letters; the reader has no such list
    // any more, but drawing a script for them would change every later book.
    const cyrillic = !kind.archived && prng.int(0, 1) === 1;
    const book = structuredClone(kind.artType === AUDIOBOOK ? audioTemplate : textTemplate);
    const id = unique(ids, 10000000, 99999999);
    acquired -= prng.int(1, 20) * DAY;
    const updated = new Date(acquired - prng.int(1, 400) * DAY);
    const votes = Array.from({ length: 5 }, () => prng.int(0, 400));
    const total = votes.reduce((a, b) => a + b, 0);
    Object.assign(book, {
      id,
      uuid: uuid(prng),
      cover_url: '/pub/c/cover/' + id + '.jpg',
      title: title(author, cyrillic ? CYRILLIC_TITLES : ENGLISH_TITLES),
      art_type: kind.artType,
      min_age: prng.pick([0, 12, 16]),
      language_code: cyrillic ? 'ru' : 'en',
      symbols_count: prng.int(20000, 3000000),
      last_updated_at: timestamp(updated),
      last_released_at: timestamp(updated),
      read_percent: 0,
      is_finished: false,
      my_art_status: kind.notOwn ? 0 : 1,
      is_drm: !!kind.drm,
      available_from: timestamp(updated),
      persons: kind.artType === AUDIOBOOK ? [{ ...author }, { ...prng.pick(narrators) }] : [{ ...author }],
      rating: {
        user_rating: null,
        rated_1_count: votes[0],
        rated_2_count: votes[1],
        rated_3_count: votes[2],
        rated_4_count: votes[3],
        rated_5_count: votes[4],
        rated_avg: total ? Math.round((votes.reduce((sum, n, k) => sum + n * (k + 1), 0) / total) * 10) / 10 : 0,
        rated_total_count: total,
      },
      series: [],
      date_written_at: prng.int(1830, 1905) + '-01-01',
      release_file_id: kind.noFile ? null : unique(fileIds, 100000000, 999999999),
      is_archived: !!kind.archived,
      read_at: null,
      purchased_at: timestamp(new Date(acquired)),
      synchronized_arts: [],
      synchronizations: [],
      alternative_version: null,
      alternative_versions: [],
    });
    book.url = '/book/' + slug(author.full_name) + '/' + (slug(book.title) || 'book') + '-' + id + '/';
    // Production showed no book without a cover to copy, so every cover field
    // is null.
    if (kind.noCover) Object.assign(book, { cover_url: null, cover_ratio: null, cover_width: null, cover_height: null });
    if (kind.unservedCover) unservedCovers.add(id);
    if (kind.unnumbered) {
      const seriesId = prng.int(10000, 99999);
      book.series = [{
        id: seriesId,
        uuid: uuid(prng),
        name: 'Pocket Classics',
        url: '/series/pocket-classics-' + seriesId + '/',
        arts_count: 4,
        top_arts: [],
        unique_arts_count: 4,
        art_order: null,
      }];
    }
    if (kind.archived) archivedAt -= prng.int(1, 24 * 60) * MINUTE;
    readingStates.set(id, kind.archived ? { state: ARCHIVED, at: timestamp(new Date(archivedAt)) } : { state: NOT_STARTED, at: null });
    book.interacted_at = kind.archived ? readingStates.get(id).at : book.purchased_at;
    books.push(book);
  }
  return books;
}

// `library` belongs to the seeded user; every other user owns no books.
// `readingStates` maps each of its book ids to the book's {state, at}, and
// `unservedCovers` holds the ids of books whose cover the fake answers with
// 404. Options: generatedBooks, how many generated books follow the seeded
// ones.
export function createState(seed, { generatedBooks = 0 } = {}) {
  const user = createUser(createPrng(seed));
  const { library, readingStates } = createLibrary(createPrng('library:' + seed), createPrng('reading:' + seed));
  const unservedCovers = new Set();
  library.push(...generateBooks(createPrng('generated:' + seed), library, readingStates, unservedCovers, generatedBooks));
  return { seed, users: [user], user, library, readingStates, unservedCovers };
}

// A book's reading state as {state, at}. A book without one, such as one a
// test added to the library, isn't started.
export function readingState(state, book) {
  return state.readingStates.get(book.id) || { state: NOT_STARTED, at: null };
}
