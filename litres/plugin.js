// Litres card for the CrossPoint web UI: device-code sign-in, sign-out, the
// Litres site setting, the API address for developers, and the user's whole
// library of text books, with covers, reading progress, shelves and details,
// to search, sort, and send books from to the reader. The reader's side of
// the plugin is device.json. Both sides read the settings from config.json in
// the plugin folder and the session from /.crosspoint/litres-session.json, so
// signing in or out on either side applies to both, and so does the site
// chosen on the card.
(() => {
  'use strict';

  const DEFAULTS = { api: 'https://api.litres.ru/foundation/api', client_id: '0', site: 'www.litres.ru' };
  // The Litres sites the card offers, in its order, as [host, label, API
  // address]. The host is what Litres expects in Client-Host, as its /domains
  // gives it, and the label the site's name in a browser. The six addresses
  // are production's; any other is a test server's. The contract check keeps
  // a copy (dev/contract-check/registry.mjs), which a test holds to this one.
  const SITES = [
    ['www.litres.ru', 'litres.ru', 'https://api.litres.ru/foundation/api'],
    ['litres.com', 'litres.com', 'https://api.litres.com/foundation/api'],
    ['litres.pl', 'litres.pl', 'https://api.litres.pl/foundation/api'],
    ['litres.az', 'litres.az', 'https://api.litres.az/foundation/api'],
    ['litres.uz', 'litres.uz', 'https://api.litres.uz/foundation/api'],
    ['litres-tr.com', 'litres-tr.com', 'https://api.litres-tr.com/foundation/api'],
  ];
  const SESSION_FILE = '/.crosspoint/litres-session.json';
  // Where the card also keeps the chosen site, outside the plugin folder: a
  // plugin update installs config.json again, and leaves this file alone.
  const SITE_FILE = '/.crosspoint/litres-site.json';
  // The Settings page's hash that shows the API address editor, for
  // developers: /settings#litres-dev.
  const DEV_HASH = '#litres-dev';
  const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
  const DEVICE_CODE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
  const MAY_STAY_ACTIVE = 'The session may stay active on Litres until you revoke it from your Litres account.';

  // The library: "my books", then the archive, which "my books" leaves out.
  // 100 is the largest page Litres serves; a list stops after MAX_PAGES pages
  // even if its server never ends it.
  const LISTS = [
    { path: '/users/me/arts', archived: false },
    { path: '/users/me/arts/archive', archived: true },
  ];
  // Then Litres' Reading now and Finished lists, each the most recently read
  // first. They only mark books already in the library, by id: the list
  // items don't say which books are finished.
  const READING_LISTS = [
    { path: '/users/me/arts/in-progress', rank: 'readingRank' },
    { path: '/users/me/arts/finished', rank: 'finishedRank' },
  ];
  const PAGE_SIZE = 100;
  const MAX_PAGES = 100;
  // The reader's download folder and file name (device.json, download.dest_dir
  // and download.filename), so a book sent from here is the same file.
  const DEST_DIR = '/Litres';
  const FILENAME = '{author} - {title}.epub';
  // The firmware's mark that Library's index is stale (LibraryBuilder.cpp):
  // Library rebuilds the index on entry while it exists, and so lists the
  // books sent since. The firmware doesn't create it after /api/fetch, so each
  // send does, as device.json's download.sidecar does after a download.
  // Nothing reads what it holds, but the device refuses an empty file.
  const LIBRARY_MARKER = '/.crosspoint/library.dirty';
  // The art_type values the file link gives as EPUB: Litres' own format, and
  // EPUB books.
  const EPUB_TYPES = [0, 24];
  // Search results shown at a time.
  const SHOWN = 50;
  // Where the browser loads covers from, by the API address's origin: every
  // site's cover paths are served by Litres' cover host, the only one that
  // has them. Any other address serves its own, so a test server never sends
  // the browser to Litres. The contract check keeps a copy
  // (dev/contract-check/registry.mjs), which a test holds to this one.
  const COVER_HOSTS = {
    'https://api.litres.ru': 'https://cdn.litres.ru',
    'https://api.litres.com': 'https://cdn.litres.ru',
    'https://api.litres.pl': 'https://cdn.litres.ru',
    'https://api.litres.az': 'https://cdn.litres.ru',
    'https://api.litres.uz': 'https://cdn.litres.ru',
    'https://api.litres-tr.com': 'https://cdn.litres.ru',
  };
  // A row: the cover, 48 px wide, beside the text, which wraps rather than
  // widening the page on a phone.
  const ROW_STYLE = 'display:flex;gap:10px;align-items:flex-start;margin:0 0 14px';
  const COVER_STYLE = 'width:48px;height:auto;flex:none';
  const TEXT_STYLE = 'flex:1;min-width:0;overflow-wrap:anywhere';
  // The pause before a failed transfer is tried once more, in milliseconds.
  const RETRY_WAIT = 2000;
  // A file on the SD card is read, or the Library marker written, this many
  // times before the card gives up, this many milliseconds apart: the
  // device's web server can drop a request.
  const READ_TRIES = 3;
  const READ_WAIT = 1000;
  // The named character references an annotation may hold, besides numeric
  // ones.
  const ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', shy: '', laquo: '\u00ab', raquo: '\u00bb',
    ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c',
    rdquo: '\u201d', bdquo: '\u201e', copy: '\u00a9',
  };

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  }

  // Base64 of UTF-8 text, for api.writeFile (btoa alone breaks on non-Latin1).
  function b64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function parse(res) {
    try {
      return JSON.parse(res.body);
    } catch (e) {
      return null;
    }
  }

  // payload.data of a Litres response, or null.
  function dataOf(res) {
    const doc = parse(res);
    return doc && doc.payload ? doc.payload.data || null : null;
  }

  // error.type of a Litres error response, or ''.
  function errorType(res) {
    const doc = parse(res);
    return doc && doc.error && typeof doc.error.type === 'string' ? doc.error.type : '';
  }

  // error.code of a Litres error response, or ''.
  function errorCode(res) {
    const doc = parse(res);
    return doc && doc.error && typeof doc.error.code === 'string' ? doc.error.code : '';
  }

  function header(res, name) {
    const found = (res.headers || []).find((pair) => String(pair[0]).toLowerCase() === name);
    return found ? found[1] : null;
  }

  const seconds = (value, fallback) => (typeof value === 'number' && value >= 0 ? value : fallback);

  // The entry in SITES for a host, or undefined for one the card doesn't
  // offer.
  const siteEntry = (host) => SITES.find(([known]) => known === host);

  // Whether an API address is one of production's, rather than a test
  // server's.
  const isProduction = (api) => SITES.some(([, , address]) => address === api);

  // An absolute http(s) URL without a query, fragment or trailing slash, or ''.
  function normalizeApi(value) {
    const text = String(value || '').trim().replace(/\/+$/, '');
    let url;
    try {
      url = new URL(text);
    } catch (e) {
      return '';
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (!url.hostname || url.search || url.hash || url.username || url.password) return '';
    return text;
  }

  // --- File names, as the reader gives them ---------------------------------

  const ILLEGAL = '/\\:*?"<>|';
  const utf8Length = (text) => new TextEncoder().encode(text).length;

  // The firmware's StringUtils::sanitizeFilenameRange: characters a file name
  // can't hold become '_', control characters go, leading spaces and dots are
  // skipped, trailing ones trimmed, and the name stops at a whole character
  // within maxBytes.
  function sanitizeRange(name, maxBytes) {
    let result = '';
    let bytes = 0;
    for (const ch of name.replace(/^[ .]+/, '')) {
      const cp = ch.codePointAt(0);
      if (ILLEGAL.includes(ch)) {
        if (bytes + 1 > maxBytes) break;
        result += '_';
        bytes += 1;
      } else if (cp >= 128 || (cp >= 32 && cp < 127)) {
        const size = utf8Length(ch);
        if (bytes + size > maxBytes) break;
        result += ch;
        bytes += size;
      }
    }
    result = result.replace(/[ .]+$/, '');
    return result || 'book';
  }

  // StringUtils::sanitizeFilenamePreservingExtension with its 100 bytes.
  function sanitizeFilename(name, maxBytes = 100) {
    const dot = name.lastIndexOf('.');
    const extension = dot < 0 ? '' : name.slice(dot);
    const conventional = dot > 0 && extension.length >= 2 && extension.length <= 16 &&
      /^\.[A-Za-z0-9]+$/.test(extension);
    if (!conventional || extension.length >= maxBytes) return sanitizeRange(name, maxBytes);
    return sanitizeRange(name.slice(0, dot), maxBytes - extension.length) + extension;
  }

  // The book's file in DEST_DIR. FILENAME is rendered the way the firmware
  // renders a list item's fields, one after another, so text one field
  // inserts is left alone by its own replacement but not by the later ones.
  // The firmware refuses a name holding '..', after the reader's link has
  // already used a download, so such a name gets '_' for each run of dots:
  // only the card can send that book.
  function bookFile(fields) {
    let name = FILENAME;
    for (const key of ['id', 'title', 'author', 'url']) name = name.split('{' + key + '}').join(fields[key] || '');
    return sanitizeFilename(name).replace(/\.{2,}/g, '_');
  }

  // --- Details ---------------------------------------------------------------

  // An annotation's text, in paragraphs. Litres gives HTML: closing p, div
  // and li tags and br end a paragraph, every other tag goes, character
  // references become their characters, and runs of white space collapse.
  // The card escapes the text it shows, so no markup from Litres reaches the
  // page.
  function annotationParagraphs(html) {
    return String(html)
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<\/(?:p|div|li)\s*>|<br\b[^>]*>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (reference, name) => {
        if (name[0] !== '#') {
          const key = name.toLowerCase();
          return Object.prototype.hasOwnProperty.call(ENTITIES, key) ? ENTITIES[key] : reference;
        }
        const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : '\ufffd';
      })
      .split('\n')
      .map((text) => text.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  }

  // The size in bytes of the EPUB a send saves, from a book's grouped files,
  // or null when it has none: for a book in Litres' own format the
  // conversion whose extension is "epub", and for an EPUB book the file in
  // the epub_book group. A free fragment never counts.
  function epubSize(artType, groups) {
    const whole = groups.filter((group) => group && Array.isArray(group.files) &&
      !String(group.file_type || '').startsWith('introductory_fragment'));
    let file = null;
    if (artType === 0) file = whole.flatMap((group) => group.files).find((f) => f && f.extension === 'epub');
    else if (artType === 24) file = (whole.find((group) => group.file_type === 'epub_book') || { files: [] }).files[0];
    return file && typeof file.size === 'number' && file.size > 0 ? file.size : null;
  }

  // A file's size: in KB below 1 MB, and in MB with one decimal from there.
  function sizeText(bytes) {
    const MB = 1024 * 1024;
    return bytes < MB ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / MB).toFixed(1) + ' MB';
  }

  // --- Books -------------------------------------------------------------------

  // The address the browser loads a book's cover from, or '' for none: an
  // absolute http(s) URL as it is, or a path on the cover host for the API
  // address. A cover path becomes its 100 px WebP, the smallest size at least
  // twice the thumbnail's width.
  function coverAddress(coverUrl, api) {
    if (typeof coverUrl !== 'string' || !coverUrl) return '';
    let url;
    try {
      if (/^https?:\/\//i.test(coverUrl)) url = new URL(coverUrl);
      else if (coverUrl.startsWith('/') && !coverUrl.startsWith('//')) {
        const origin = new URL(api).origin;
        url = new URL(coverUrl.replace(/^\/pub\/c\/cover\/([^/]+?)\.\w+$/, '/pub/c/cover_100/$1.webp'),
          COVER_HOSTS[origin] || origin);
      }
    } catch (e) {
      return '';
    }
    return url && (url.protocol === 'http:' || url.protocol === 'https:') ? url.href : '';
  }

  // Search text and what it is matched against: lowercase, with yo as ye.
  const fold = (text) => String(text).toLowerCase().replace(/\u0451/g, '\u0435');

  const hasFile = (item) => (typeof item.release_file_id === 'number' && Number.isFinite(item.release_file_id)) ||
    (typeof item.release_file_id === 'string' && item.release_file_id !== '');

  // Why the card can't send a book, or '' when it can. The first check that
  // fails gives the reason.
  function cantSend(item) {
    if (!EPUB_TYPES.includes(item.art_type)) return 'Not available as EPUB';
    if (item.is_drm === true) return 'DRM-protected';
    if (!hasFile(item)) return 'No file yet';
    if (item.my_art_status !== 1) return 'Not your own book';
    return '';
  }

  // A list item as the card keeps it. `state` is '' or one of 'confirm',
  // 'queued', 'sending', 'sent' and 'failed', with `message` for the last.
  // `readingRank` and `finishedRank` are the book's place in Litres' Reading
  // now and Finished lists, or -1. `cover` is where its cover loads from on
  // the API address `api`, or ''. `series` names the first series Litres
  // lists for the book, with its number there when it has one, or is ''.
  // `details` holds what Litres said about the book once asked, and `open`
  // whether they are shown.
  function toBook(item, archived, api) {
    const person = Array.isArray(item.persons) ? item.persons[0] : null;
    const entry = Array.isArray(item.series) ? item.series[0] : null;
    const name = entry && typeof entry.name === 'string' ? entry.name.trim() : '';
    const order = entry && Number.isInteger(entry.art_order) && entry.art_order > 0 ? ', book ' + entry.art_order : '';
    const author = person && typeof person.full_name === 'string' ? person.full_name : '';
    const title = typeof item.title === 'string' ? item.title : '';
    const fileId = hasFile(item) ? String(item.release_file_id) : '';
    return {
      id: String(item.id),
      title,
      author,
      archived,
      fileId,
      reason: cantSend(item),
      file: bookFile({ id: fileId, title, author }),
      cover: coverAddress(item.cover_url, api),
      series: name ? name + order : '',
      percent: typeof item.read_percent === 'number' && Number.isFinite(item.read_percent) ? item.read_percent : 0,
      year: typeof item.date_written_at === 'string' && /^\d{4}/.test(item.date_written_at) ? item.date_written_at.slice(0, 4) : '',
      artType: item.art_type,
      details: null,
      open: false,
      text: fold(title) + '\n' + fold(author),
      readingRank: -1,
      finishedRank: -1,
      state: '',
      message: '',
    };
  }

  // The `after` cursor in a page's next_page link, or ''. The link is a path
  // relative to /foundation; taking only its cursor keeps the card off that
  // layout.
  function nextCursor(payload) {
    const link = payload.pagination && payload.pagination.next_page;
    if (typeof link !== 'string' || !link) return '';
    try {
      return new URL(link, 'https://next-page.invalid').searchParams.get('after') || '';
    } catch (e) {
      return '';
    }
  }

  const countText = (n) => n + (n === 1 ? ' book' : ' books');

  // The shelves the card offers, All first. Every book is on All and on one
  // of the others.
  const SHELVES = [
    ['all', 'All'],
    ['reading', 'Reading now'],
    ['unread', 'Not started'],
    ['finished', 'Finished'],
    ['archive', 'Archive'],
  ];

  // The sort orders the card offers, Recently acquired first.
  const SORTS = [
    ['acquired', 'Recently acquired'],
    ['read', 'Recently read'],
    ['title', 'Title'],
    ['author', 'Author'],
  ];

  // The library in each sort order, worked out once per load:
  // - acquired: the library's order, "my books" then the archive;
  // - read: Reading now, then Finished, each in Litres' order, the most
  //   recently read first, then the rest;
  // - title, and author then title: folded, with numbers by value, and books
  //   without one last.
  // Sorting is stable, so books with equal keys keep the library's order.
  function sortOrders(books) {
    const collator = new Intl.Collator('ru', { sensitivity: 'base', numeric: true });
    const compare = (x, y) => (x && y ? collator.compare(x, y) : Number(!x) - Number(!y));
    const keys = new Map(books.map((book) => [book, { title: fold(book.title), author: fold(book.author) }]));
    const by = (...fields) => [...books].sort((a, b) => {
      for (const field of fields) {
        const order = compare(keys.get(a)[field], keys.get(b)[field]);
        if (order) return order;
      }
      return 0;
    });
    const group = (book) => (book.shelf === 'reading' ? 0 : book.shelf === 'finished' ? 1 : 2);
    const rank = (book) => (book.shelf === 'reading' ? book.readingRank : book.shelf === 'finished' ? book.finishedRank : 0);
    return {
      acquired: books,
      read: [...books].sort((a, b) => group(a) - group(b) || rank(a) - rank(b)),
      title: by('title'),
      author: by('author', 'title'),
    };
  }

  // A book's shelf: an archived book stays with the archive, as on the
  // reader, whatever its reading state. Otherwise Litres' Finished list puts
  // it on Finished, and its Reading now list on Reading now.
  function shelfOf(book) {
    if (book.archived) return 'archive';
    if (book.finishedRank >= 0) return 'finished';
    return book.readingRank >= 0 ? 'reading' : 'unread';
  }

  // How far the user has read a book: "Finished" for one in Litres' Finished
  // list, a whole percent from 1 to 99 for any other they have started, or ''.
  function progressText(book) {
    if (book.finishedRank >= 0) return 'Finished';
    return book.percent > 0 ? Math.min(99, Math.max(1, Math.floor(book.percent))) + '% read' : '';
  }

  CrossPoint.registerPlugin(async (container, api) => {
    const configFile = api.dir + '/config.json';
    // Where the device puts each page of a list for the card to read back,
    // and a book's details.
    const pageFile = api.dir + '/library-page.json';
    const detailsFile = api.dir + '/book-details.json';
    // The settings file over the defaults once read; null until then, or when
    // it couldn't be read.
    let settings = null;
    // Bumped to stop a sign-in in progress: its loop checks it before each poll.
    let attempt = 0;
    // The loaded library, {books, byId, files} with the names of the files in
    // DEST_DIR, or null. Bumping libraryRun stops a load or a send queue that
    // belongs to a library dropped since.
    let library = null;
    let libraryRun = 0;
    // The session Litres confirmed, which the library's requests carry; ''
    // while the card shows any other account state than signed in.
    let session = '';
    // Book ids waiting to be sent, in order, and the promise of the queue
    // being worked through.
    const queue = [];
    let draining = null;
    // Details load one book at a time, since they share the details file.
    let detailsLoads = Promise.resolve();
    let query = '';
    let shelf = 'all';
    let sort = 'acquired';
    let shown = SHOWN;

    const siteOptions = SITES.map(([host, label]) => '<option value="' + host + '">' + label + '</option>').join('');
    container.innerHTML = [
      '<h2>Litres</h2>',
      '<div id="litres-account"></div>',
      '<div id="litres-library"></div>',
      '<h3>Litres site</h3>',
      '<p>The Litres site you use. It decides the catalog and the language of authors\' names, on this page and ' +
        'on the reader, and so the names of the books you download. Choose it before you download.</p>',
      '<p><select id="litres-site">' + siteOptions + '</select></p>',
      '<p id="litres-site-msg"></p>',
      '<div id="litres-address"></div>',
      '<p id="litres-settings-msg"></p>',
    ].join('');
    const el = (id) => document.getElementById(id);
    const showLibraryHtml = (html) => {
      el('litres-library').innerHTML = html;
    };
    // Any other account state than signed in hides the library and drops it.
    const showAccountHtml = (html) => {
      el('litres-account').innerHTML = html;
      session = '';
      dropLibrary();
    };
    const writeJson = (path, value) => api.writeFile(path, b64(JSON.stringify(value)));

    // One read of a JSON file on the SD card: {doc}; {missing: true} when the
    // device has no such file; {broken: true} when its body isn't JSON; or
    // {failed: true} when the device didn't answer or answered with an error.
    async function readOnce(path) {
      let text;
      try {
        const res = await fetch('/download?path=' + encodeURIComponent(path));
        if (res.status === 404) return { missing: true };
        if (!res.ok) return { failed: true };
        text = await res.text();
      } catch (e) {
        return { failed: true };
      }
      try {
        return { doc: JSON.parse(text) };
      } catch (e) {
        return { broken: true };
      }
    }

    // A JSON file on the SD card, as readOnce gives it. A broken or failed read
    // is tried READ_TRIES times in all.
    async function readJsonFile(path) {
      for (let tries = 1; ; tries++) {
        const read = await readOnce(path);
        if (read.doc !== undefined || read.missing || tries >= READ_TRIES) return read;
        await sleep(READ_WAIT);
      }
    }

    // The settings file over the defaults, but with only the address the file
    // holds: '' when it is missing, broken or names no valid one. A site the
    // card doesn't offer, or none, is litres.ru, as Litres counts it. Null
    // when the file couldn't be read.
    async function readSettings() {
      const read = await readJsonFile(configFile);
      if (read.failed) return null;
      const doc = read.doc && typeof read.doc === 'object' && !Array.isArray(read.doc) ? read.doc : {};
      return Object.assign({}, DEFAULTS, doc, {
        api: normalizeApi(doc.api),
        site: siteEntry(doc.site) ? doc.site : DEFAULTS.site,
      });
    }

    // The site SITE_FILE keeps: '' when it keeps none, as when the file is
    // missing, broken or names a site the card doesn't offer. Null when the
    // file couldn't be read.
    async function readKeptSite() {
      const read = await readJsonFile(SITE_FILE);
      if (read.failed) return null;
      const site = read.doc && typeof read.doc === 'object' ? read.doc.site : undefined;
      return siteEntry(site) ? site : '';
    }

    // A request's headers for Litres: `extra`, with the card's site in
    // Client-Host, as the reader sends it.
    const litresHeaders = (extra) => Object.assign({}, extra, { 'Client-Host': settings.site });

    // The stored session id: '' when there is none, null when the session
    // file couldn't be read.
    async function readSid() {
      const read = await readJsonFile(SESSION_FILE);
      if (read.failed) return null;
      return read.doc && typeof read.doc.sid === 'string' ? read.doc.sid : '';
    }

    // --- Account states -----------------------------------------------------

    function showSignedOut(message, button) {
      showAccountHtml((message ? '<p>' + escapeHtml(message) + '</p>' : '') +
        '<p>Not signed in to Litres.</p>' +
        '<p><button id="litres-signin">' + escapeHtml(button || 'Sign in') + '</button></p>');
      el('litres-signin').onclick = signIn;
    }

    function showSignedIn(sid, name) {
      showAccountHtml('<p>Signed in as <strong>' + escapeHtml(name) + '</strong>.</p>' +
        '<p><button id="litres-signout">Sign out</button></p>');
      el('litres-signout').onclick = () => signOut(sid);
      offerLibrary(sid);
    }

    // The SD card couldn't be read: nothing goes to Litres until it can.
    function showCantRead(message, retry) {
      showAccountHtml('<p>' + escapeHtml(message) + '</p><p><button id="litres-retry">Try again</button></p>');
      el('litres-retry').onclick = retry;
    }

    // The settings name no address: nothing goes to any server until one is
    // saved. Only the editor, under DEV_HASH, saves one.
    function showNoAddress() {
      showAccountHtml('<p>The plugin\'s settings hold no valid API address. ' + (location.hash === DEV_HASH
        ? 'Save one below, or press Restore default to use Litres\' own.</p>'
        : 'Press Restore default below to use Litres\' own.</p>'));
    }

    // Signed in as far as the SD card knows, but Litres couldn't confirm it.
    function showUnchecked(sid, reason) {
      showAccountHtml('<p>Could not check your Litres session: ' + escapeHtml(reason) + '</p>' +
        '<p><button id="litres-retry">Try again</button> <button id="litres-signout">Sign out</button></p>');
      el('litres-retry').onclick = showAccount;
      el('litres-signout').onclick = () => signOut(sid);
    }

    function showCode(userCode, link) {
      // Only an http(s) link becomes clickable.
      const page = /^https?:\/\//i.test(link)
        ? 'Open <a href="' + escapeHtml(link) + '" target="_blank" rel="noopener">' + escapeHtml(link) + '</a>'
        : 'Go to Litres';
      showAccountHtml('<p>' + page + ' on a device where you are signed in to Litres, and approve the code ' +
        '<strong id="litres-code">' + escapeHtml(userCode) + '</strong>.</p>' +
        '<p>This card signs in by itself once you approve.</p>' +
        '<p><button id="litres-cancel">Cancel</button></p>');
      el('litres-cancel').onclick = () => {
        attempt++;
        showSignedOut();
      };
    }

    async function showAccount() {
      attempt++;
      const sid = await readSid();
      if (sid === null) return showCantRead('Could not read your Litres session from the SD card.', showAccount);
      if (!sid) return showSignedOut();
      showAccountHtml('<p>Checking your Litres session...</p>');
      let res;
      try {
        res = await api.relay('GET', settings.api + '/users/me', litresHeaders({ 'Session-Id': sid }), '');
      } catch (e) {
        return showUnchecked(sid, 'Litres could not be reached.');
      }
      if (res.status === 401 || res.status === 403) return showSignedOut();
      const user = res.status === 200 ? dataOf(res) : null;
      if (!user) return showUnchecked(sid, 'Litres answered with HTTP ' + res.status + '.');
      const profile = user.profile || {};
      showSignedIn(sid, profile.first_name || profile.nickname || user.login || 'your Litres account');
    }

    // --- Sign-in ------------------------------------------------------------

    async function finishSignIn(token) {
      const sid = token && typeof token.sid === 'string' ? token.sid : '';
      if (!sid) return showSignedOut('Sign-in failed: Litres sent no session.', 'Start again');
      try {
        await writeJson(SESSION_FILE, { sid });
      } catch (e) {
        return showSignedOut('Signed in, but the session could not be saved to the SD card.', 'Start again');
      }
      return showAccount();
    }

    async function signIn() {
      const mine = ++attempt;
      showAccountHtml('<p>Asking Litres for a sign-in code...</p>');
      const clientId = encodeURIComponent(String(settings.client_id));
      let res;
      try {
        res = await api.relay('POST', settings.api + '/oauth/authorize-device', litresHeaders(FORM), 'client_id=' + clientId);
      } catch (e) {
        res = null;
      }
      if (mine !== attempt) return;
      if (!res) return showSignedOut('Sign-in failed: Litres could not be reached.');
      const code = res.status === 200 ? dataOf(res) : null;
      if (!code || !code.device_code || !code.user_code) {
        return showSignedOut('Sign-in failed: Litres refused the request (HTTP ' + res.status + ').');
      }
      showCode(String(code.user_code), String(code.verification_uri_complete || code.verification_uri || ''));

      const interval = seconds(code.interval, 5);
      const deadline = Date.now() + seconds(code.expires_in, 900) * 1000;
      const body = 'grant_type=' + encodeURIComponent(DEVICE_CODE_GRANT) +
        '&device_code=' + encodeURIComponent(String(code.device_code)) + '&client_id=' + clientId;
      // A second more than the interval keeps polls clear of Litres' limit of
      // one poll per interval.
      let wait = interval + 1;
      for (;;) {
        await sleep(wait * 1000);
        // Cancelled, replaced by another sign-in, or the card left the page.
        if (mine !== attempt || container.isConnected === false) return;
        if (Date.now() >= deadline) return showSignedOut('The code expired before it was approved.', 'Start again');
        wait = interval + 1;
        let poll;
        try {
          poll = await api.relay('POST', settings.api + '/oauth/token', litresHeaders(FORM), body);
        } catch (e) {
          continue;  // A dropped connection: try again after the interval.
        }
        if (mine !== attempt) return;
        if (poll.status === 200) return finishSignIn(dataOf(poll));
        if (poll.status === 429) {
          wait = Math.max(Number(header(poll, 'retry-after')) || 0, interval + 1);
          continue;
        }
        const type = errorType(poll);
        if (type === 'AuthorizationPendingError' || poll.status >= 500) continue;
        if (type === 'AccessDeniedError') return showSignedOut('Sign-in was denied on Litres.');
        if (type === 'ExpiredTokenError') return showSignedOut('The code expired before it was approved.', 'Start again');
        if (type === 'InvalidAuthCodeError') return showSignedOut('Litres no longer accepts this code.', 'Start again');
        return showSignedOut('Sign-in failed: Litres answered with HTTP ' + poll.status + '.', 'Start again');
      }
    }

    // --- Sign-out -----------------------------------------------------------

    async function signOut(sid) {
      attempt++;
      showAccountHtml('<p>Signing out...</p>');
      let ended = false;
      try {
        const res = await api.relay('POST', settings.api + '/auth/logout', litresHeaders({ 'Session-Id': sid }), '');
        // 401 or 403: Litres no longer knows the session, so nothing stays active.
        ended = (res.status >= 200 && res.status < 300) || res.status === 401 || res.status === 403;
      } catch (e) {
        ended = false;
      }
      // An empty object reads as signed out on both sides. Rewriting the file
      // avoids /delete, which may refuse paths under /.crosspoint.
      try {
        await writeJson(SESSION_FILE, {});
      } catch (e) {
        showAccountHtml('<p>Sign-out failed: the session could not be removed from the SD card.</p>' +
          '<p><button id="litres-signout">Try again</button></p>');
        el('litres-signout').onclick = () => signOut(sid);
        return;
      }
      showSignedOut(ended ? 'Signed out.' : 'Signed out on this reader. ' + MAY_STAY_ACTIVE);
    }

    // --- The library --------------------------------------------------------

    function dropLibrary() {
      libraryRun++;
      library = null;
      queue.length = 0;
      draining = null;
      showLibraryHtml('');
    }

    // Nothing loads until asked: a large library takes many device requests.
    function offerLibrary(sid) {
      session = sid;
      showLibraryHtml('<h3>Your books</h3>' +
        '<p>Every text book in your Litres library, to search and to send to this reader.</p>' +
        '<p><button id="litres-books-load">Show my books</button></p>');
      el('litres-books-load').onclick = loadLibrary;
    }

    // A Litres answer the device fetches into `dest` with the session and the
    // site, since it can be far over the relay's 32 KB, and the card reads
    // back. Its payload, or null when the request or the read failed.
    async function fetchPayload(url, dest) {
      try {
        await api.fetchToSd(url, dest, litresHeaders({ 'Session-Id': session }));
      } catch (e) {
        return null;
      }
      const read = await readJsonFile(dest);
      return read.doc && read.doc.payload ? read.doc.payload : null;
    }

    // A page of a list, or null when the page failed.
    async function fetchPage(url) {
      const payload = await fetchPayload(url, pageFile);
      return payload && Array.isArray(payload.data) ? payload : null;
    }

    // The page file and the details file go as soon as the card has read
    // them, so the user's library doesn't stay on the SD card.
    async function deleteFile(path) {
      try {
        await fetch('/delete', { method: 'POST', headers: FORM, body: 'path=' + encodeURIComponent(path) });
      } catch (e) {
        // The next load replaces the file, and removing the plugin removes it.
      }
    }

    // One list, page by page, handing each page's items to `take`: until a
    // page has no next page or no books, a cursor repeats, or MAX_PAGES. False
    // when a page failed.
    async function loadPages(path, run, take) {
      let after = '';
      const cursors = new Set();
      for (let page = 0; page < MAX_PAGES; page++) {
        const params = '?art_groups=1&limit=' + PAGE_SIZE + (after ? '&after=' + encodeURIComponent(after) : '');
        const payload = await fetchPage(settings.api + path + params);
        if (run !== libraryRun) return true;
        if (!payload) return false;
        take(payload.data);
        after = nextCursor(payload);
        if (!payload.data.length || !after || cursors.has(after)) return true;
        cursors.add(after);
      }
      return true;
    }

    const hasId = (item) => item && (typeof item.id === 'number' || typeof item.id === 'string');

    // A list of the library into `books`, each book once.
    function loadList(list, run, books, byId) {
      return loadPages(list.path, run, (items) => {
        for (const item of items) {
          if (!hasId(item) || byId.has(String(item.id))) continue;
          const book = toBook(item, list.archived, settings.api);
          byId.set(book.id, book);
          books.push(book);
        }
        el('litres-books-status').textContent = 'Loading your books: ' + books.length + ' so far...';
      });
    }

    // One of Litres' reading lists, which marks each book of the library in it
    // with its place there. A book outside the library is skipped.
    function loadReadingList(list, run, byId) {
      let place = 0;
      return loadPages(list.path, run, (items) => {
        for (const item of items) {
          const book = hasId(item) ? byId.get(String(item.id)) : null;
          if (book && book[list.rank] < 0) book[list.rank] = place;
          place++;
        }
      });
    }

    // The names of the files in DEST_DIR, listed once per load. A missing
    // folder lists as empty.
    async function readerFiles() {
      try {
        const res = await fetch('/api/files?path=' + encodeURIComponent(DEST_DIR));
        const entries = res.ok ? await res.json() : [];
        return new Set((Array.isArray(entries) ? entries : [])
          .filter((entry) => entry && !entry.isDirectory && typeof entry.name === 'string')
          .map((entry) => entry.name));
      } catch (e) {
        return new Set();
      }
    }

    async function loadLibrary() {
      dropLibrary();
      const run = libraryRun;
      showLibraryHtml('<h3>Your books</h3><p id="litres-books-status">Loading your books...</p>');
      const books = [];
      const byId = new Map();
      let loaded = true;
      try {
        for (const list of LISTS) {
          loaded = await loadList(list, run, books, byId);
          if (!loaded || run !== libraryRun) break;
        }
        if (loaded && run === libraryRun) el('litres-books-status').textContent = 'Loading what you\'ve read...';
        for (const list of READING_LISTS) {
          if (!loaded || run !== libraryRun) break;
          loaded = await loadReadingList(list, run, byId);
        }
      } finally {
        await deleteFile(pageFile);
      }
      if (run !== libraryRun) return;
      if (!loaded) return libraryFailed(run);
      const files = await readerFiles();
      if (run !== libraryRun) return;
      for (const book of books) book.shelf = shelfOf(book);
      library = { books, byId, files, orders: sortOrders(books) };
      showLibrary();
    }

    // A failed page doesn't say why, so Litres is asked whether the session
    // still holds.
    async function libraryFailed(run) {
      let res;
      try {
        res = await api.relay('GET', settings.api + '/users/me', litresHeaders({ 'Session-Id': session }), '');
      } catch (e) {
        res = null;
      }
      if (run !== libraryRun) return;
      if (res && (res.status === 401 || res.status === 403)) return showSignedOut();
      showLibraryHtml('<h3>Your books</h3><p>Your books could not be loaded from Litres.</p>' +
        '<p><button id="litres-books-load">Try again</button></p>');
      el('litres-books-load').onclick = loadLibrary;
    }

    function showLibrary() {
      if (!library.books.length) {
        showLibraryHtml('<h3>Your books</h3><p>Your Litres library has no text books yet.</p>' +
          '<p><button id="litres-books-refresh">Refresh</button></p>');
        el('litres-books-refresh').onclick = loadLibrary;
        return;
      }
      query = '';
      shelf = 'all';
      sort = 'acquired';
      shown = SHOWN;
      const count = (id) => (id === 'all' ? library.books : library.books.filter((book) => book.shelf === id)).length;
      const shelves = SHELVES.map(([id, label]) => '<option value="' + id + '">' + label + ' (' + count(id) + ')</option>');
      const sorts = SORTS.map(([id, label]) => '<option value="' + id + '">' + label + '</option>');
      showLibraryHtml('<h3>Your books</h3>' +
        '<p>Each send uses one of the book\'s downloads on Litres.</p>' +
        '<p><input id="litres-books-search" type="search" size="40" placeholder="Search by title or author"></p>' +
        '<p><label>Shelf: <select id="litres-books-shelf">' + shelves.join('') + '</select></label> ' +
        '<label>Sort: <select id="litres-books-sort">' + sorts.join('') + '</select></label></p>' +
        '<p id="litres-books-count"></p>' +
        '<div id="litres-books-list"></div>' +
        '<p><button id="litres-books-more">Show more</button> <button id="litres-books-refresh">Refresh</button></p>');
      el('litres-books-search').value = '';
      el('litres-books-search').oninput = () => {
        query = el('litres-books-search').value;
        shown = SHOWN;
        renderBooks();
      };
      el('litres-books-shelf').value = shelf;
      el('litres-books-shelf').onchange = () => {
        shelf = el('litres-books-shelf').value;
        shown = SHOWN;
        renderBooks();
      };
      el('litres-books-sort').value = sort;
      el('litres-books-sort').onchange = () => {
        sort = el('litres-books-sort').value;
        shown = SHOWN;
        renderBooks();
      };
      el('litres-books-more').onclick = () => {
        shown += SHOWN;
        renderBooks();
      };
      el('litres-books-refresh').onclick = loadLibrary;
      el('litres-books-list').onclick = onListClick;
      // An image's error doesn't bubble, so this catches it on its way down.
      el('litres-books-list').addEventListener('error', hideFailedCover, true);
      renderBooks();
    }

    // A cover that fails to load, such as without internet access, goes with
    // no broken-image sign, and isn't asked for again while the library stays.
    function hideFailedCover(event) {
      const image = event && event.target;
      if (!image || image.tagName !== 'IMG') return;
      image.style.display = 'none';
      const book = library && library.byId.get(image.getAttribute('data-id'));
      if (book) book.cover = '';
    }

    function rowHtml(book) {
      const id = escapeHtml(book.id);
      const button = (action, label) => '<button data-action="' + action + '" data-id="' + id + '">' + label + '</button>';
      const mark = library.files.has(book.file) ? '<strong>On the reader.</strong> ' : '';
      let status;
      if (book.reason) status = mark + '<em>' + escapeHtml(book.reason) + '</em>';
      else if (book.state === 'confirm') {
        status = 'Already on the reader. Sending it again uses another download. ' +
          button('again', 'Send again') + ' ' + button('cancel', 'Cancel');
      } else if (book.state === 'queued') status = 'Waiting to send...';
      else if (book.state === 'sending') status = 'Sending to the reader...';
      else status = mark + (book.state === 'failed' ? escapeHtml(book.message) + ' ' : '') + button('send', 'Send');
      status += ' ' + button('details', book.open ? 'Hide details' : 'Details');
      // The browser loads the cover itself, sending no referrer; lazily, so
      // covers below the screen wait until the user scrolls to them.
      const cover = book.cover ? '<img src="' + escapeHtml(book.cover) + '" data-id="' + id + '" alt="" width="48" ' +
        'loading="lazy" decoding="async" referrerpolicy="no-referrer" style="' + COVER_STYLE + '">' : '';
      // The series and the progress, each when the book has it.
      const about = [book.series, progressText(book)].filter(Boolean).join(' \u00b7 ');
      return '<div data-book="' + id + '" style="' + ROW_STYLE + '">' + cover + '<div style="' + TEXT_STYLE + '">' +
        '<strong>' + escapeHtml(book.title || 'Untitled') + '</strong>' +
        (book.author ? ' \u2014 ' + escapeHtml(book.author) : '') +
        (book.archived ? ' <em>(archived)</em>' : '') + '<br>' +
        (about ? '<span data-about>' + escapeHtml(about) + '</span><br>' : '') +
        '<span data-status>' + status + '</span>' + (book.open ? detailsHtml(book) : '') + '</div></div>';
    }

    // A book's details under its row: the annotation, the genres, the year it
    // was written and its EPUB file's size, or where loading them stands.
    function detailsHtml(book) {
      const id = escapeHtml(book.id);
      const details = book.details || { loading: true };
      let html;
      if (details.loading) html = '<p>Loading details...</p>';
      else if (details.failed) {
        html = '<p>Couldn\'t load the details from Litres.</p>' +
          '<p><button data-action="details-again" data-id="' + id + '">Try again</button></p>';
      } else {
        html = details.paragraphs.map((text) => '<p>' + escapeHtml(text) + '</p>').join('') +
          (details.genres.length ? '<p>Genres: ' + escapeHtml(details.genres.join(', ')) + '</p>' : '') +
          (book.year ? '<p>Written: ' + escapeHtml(book.year) + '</p>' : '') +
          '<p>' + (details.size ? 'EPUB file: ' + sizeText(details.size) : 'No EPUB file') + '</p>';
      }
      return '<div data-details="' + id + '">' + html + '</div>';
    }

    // The books on the chosen shelf that match the search, in the chosen
    // order, SHOWN more at a time. Choosing a shelf or an order and searching
    // send no request.
    function renderBooks() {
      if (!library || container.isConnected === false) return;
      const text = fold(query.trim());
      const ordered = library.orders[sort] || library.books;
      const onShelf = shelf === 'all' ? ordered : ordered.filter((book) => book.shelf === shelf);
      const found = text ? onShelf.filter((book) => book.text.includes(text)) : onShelf;
      const total = countText(onShelf.length);
      el('litres-books-count').textContent = !onShelf.length ? 'No books on this shelf.' : !text ? total + '.'
        : found.length ? found.length + ' of ' + total + ' match.' : 'No book matches your search.';
      el('litres-books-list').innerHTML = found.slice(0, shown).map(rowHtml).join('');
      el('litres-books-more').hidden = found.length <= shown;
      el('litres-books-refresh').hidden = !!draining;
    }

    // One handler for the rows' buttons, which say what to do in data-action
    // and for which book in data-id.
    function onListClick(event) {
      const target = event && event.target;
      const button = target && typeof target.closest === 'function' ? target.closest('button[data-action]') : null;
      const book = button && library ? library.byId.get(button.getAttribute('data-id')) : null;
      if (!book) return null;
      const action = button.getAttribute('data-action');
      if (action === 'send') return send(book, false);
      if (action === 'again') return send(book, true);
      if (action === 'details') return toggleDetails(book);
      if (action === 'details-again') return loadDetails(book);
      if (action === 'cancel' && book.state === 'confirm') {
        book.state = '';
        renderBooks();
      }
      return null;
    }

    // Shows or hides a book's details. Litres is asked only the first time:
    // the details stay on the book while the library does.
    function toggleDetails(book) {
      book.open = !book.open;
      if (book.open && !book.details) return loadDetails(book);
      renderBooks();
      return null;
    }

    // Loads a book's details, after any other book's. Returns the promise of
    // the load.
    function loadDetails(book) {
      const run = libraryRun;
      book.details = { loading: true };
      book.open = true;
      renderBooks();
      const load = detailsLoads.then(() => fetchDetails(book, run)).catch(() => ({ failed: true })).then((details) => {
        if (run !== libraryRun) return;
        book.details = details;
        renderBooks();
      });
      detailsLoads = load.catch(() => {});
      return load;
    }

    // What Litres says about a book, through the details file: the book, then
    // its files, neither of which issues a file link. {failed: true} when
    // either request fails. Unlike a library load, a failure doesn't check
    // the session: the next load or send does that.
    async function fetchDetails(book, run) {
      if (run !== libraryRun) return { failed: true };
      const path = settings.api + '/arts/' + encodeURIComponent(book.id);
      try {
        const art = await fetchPayload(path, detailsFile);
        const data = art && art.data && typeof art.data === 'object' ? art.data : null;
        const files = data && run === libraryRun ? await fetchPayload(path + '/files/grouped', detailsFile) : null;
        if (!data || !files || !Array.isArray(files.data)) return { failed: true };
        return {
          paragraphs: typeof data.html_annotation === 'string' ? annotationParagraphs(data.html_annotation) : [],
          genres: (Array.isArray(data.genres) ? data.genres : [])
            .map((genre) => (genre && typeof genre.name === 'string' ? genre.name.trim() : '')).filter(Boolean),
          size: epubSize(book.artType, files.data),
        };
      } finally {
        await deleteFile(detailsFile);
      }
    }

    // Queues a book, after asking first when it is on the reader already.
    // Returns the promise of the queue being worked through.
    function send(book, again) {
      if (book.reason || ['queued', 'sending'].includes(book.state)) return draining;
      if (!again && library.files.has(book.file)) {
        book.state = 'confirm';
        renderBooks();
        return null;
      }
      book.state = 'queued';
      queue.push(book.id);
      if (!draining) draining = drain(libraryRun);
      renderBooks();
      return draining;
    }

    // Sends the queued books one at a time. Leaving the page, or dropping the
    // library, stops the books still waiting.
    async function drain(run) {
      while (queue.length && run === libraryRun && container.isConnected !== false) {
        const book = library.byId.get(queue.shift());
        book.state = 'sending';
        renderBooks();
        await sendBook(book, run);
        if (run === libraryRun) renderBooks();
      }
      if (run === libraryRun) {
        draining = null;
        renderBooks();
      }
    }

    // Marks Library's index stale, so Library lists the book just saved the
    // next time it opens. A write the device refuses or doesn't answer is
    // tried READ_TRIES times in all. One that never lands is left at that: the
    // book is on the reader all the same, and Refresh library lists it.
    async function markLibrary() {
      for (let tries = 1; ; tries++) {
        try {
          await api.writeFile(LIBRARY_MARKER, b64('litres'));
          return;
        } catch (e) {
          if (tries >= READ_TRIES) return;
        }
        await sleep(READ_WAIT);
      }
    }

    // One link, requested right before its file since links expire, then the
    // file itself without the session or the site, which never reach the
    // file's host.
    // The device replaces a copy already there only once the new file is
    // complete.
    async function sendBook(book, run) {
      const failed = (why) => {
        book.state = 'failed';
        book.message = 'Sending failed: ' + why;
      };
      let res;
      try {
        res = await api.relay('GET', settings.api + '/arts/files/' + encodeURIComponent(book.fileId) +
          '/link?extension=epub', litresHeaders({ 'Session-Id': session }), '');
      } catch (e) {
        return failed('Litres could not be reached.');
      }
      // A refused link keeps the session, as on the reader.
      if (res.status !== 200) {
        if (errorCode(res) === 'DOWNLOAD_LIMIT_EXCEEDED') return failed('the book\'s downloads on Litres are used up.');
        return failed('Litres refused the download (HTTP ' + res.status + ').');
      }
      const data = dataOf(res);
      const link = data && typeof data.link === 'string' ? data.link : '';
      if (!link) return failed('Litres sent no link to the file.');
      const save = () => api.fetchToSd(link, DEST_DIR + '/' + book.file, {}).then(() => true, () => false);
      const current = () => run === libraryRun && container.isConnected !== false;
      // A failed transfer is tried once more with the same link: Litres counts
      // the links it issues, so the second try costs no download.
      let saved = await save();
      if (!saved && current()) {
        await sleep(RETRY_WAIT);
        if (current()) saved = await save();
      }
      if (!saved) return failed('the file could not be saved. A copy already on the reader stays as it was.');
      // The file is on the card even when the library was dropped meanwhile.
      await markLibrary();
      if (run !== libraryRun) return;
      library.files.add(book.file);
      book.state = 'sent';
    }

    // --- Settings -----------------------------------------------------------

    // Settings that couldn't be read are null, and stay locked: saving could
    // overwrite what the file holds, such as the client id.
    function showSettings(message) {
      el('litres-site').value = settings ? settings.site : DEFAULTS.site;
      el('litres-site').disabled = !settings;
      showAddress();
      el('litres-settings-msg').textContent = message || '';
    }

    // The API address part of the card. Under DEV_HASH it is the editor, for
    // developers. Otherwise an address other than production's shows with
    // Restore default, so nobody stays on a test server without knowing, and
    // production's addresses show nothing.
    function showAddress() {
      const restore = '<button id="litres-restore">Restore default</button>';
      if (location.hash === DEV_HASH) {
        el('litres-address').innerHTML = '<h3>API address</h3>' +
          '<p>Where the plugin sends its Litres requests, on this page and on the reader. Moving to or from a test ' +
          'server signs you out.</p>' +
          '<p><input id="litres-api" type="url" size="40" spellcheck="false"></p>' +
          '<p><button id="litres-save">Save</button> ' + restore + '</p>';
        el('litres-api').value = settings ? settings.api : '';
        el('litres-save').onclick = () => saveApi(el('litres-api').value);
        for (const id of ['litres-api', 'litres-save']) el(id).disabled = !settings;
      } else if (settings && !isProduction(settings.api)) {
        // Without any address, the account part says so, and only Restore
        // default shows here.
        el('litres-address').innerHTML = (settings.api
          ? '<p>This plugin is using a test server at ' + escapeHtml(settings.api) + ', not Litres.</p>' : '') +
          '<p>' + restore + '</p>';
      } else {
        el('litres-address').innerHTML = '';
        return;
      }
      // The chosen site's own API address.
      el('litres-restore').onclick = () => saveApi(settings ? siteEntry(settings.site)[2] : DEFAULTS.api);
      el('litres-restore').disabled = !settings;
    }

    // Adding or removing DEV_HASH shows or hides the editor without reloading
    // the page, and words the missing address for what is at hand.
    window.addEventListener('hashchange', () => {
      showAddress();
      if (settings && !settings.api) showNoAddress();
    });

    // Saves a site chosen on the card: first in SITE_FILE, then in the
    // settings file, which the reader reads. The card copies SITE_FILE into
    // the settings file as it opens, so the latest choice wins even when the
    // second write fails. While the settings hold one of production's
    // addresses, the site's own goes in with it; a test address stays. The
    // session stays, and the library goes, so it never shows another site's
    // names.
    async function chooseSite(host) {
      const entry = siteEntry(host);
      if (!settings || !entry || host === settings.site) {
        el('litres-site').value = settings ? settings.site : DEFAULTS.site;
        return;
      }
      const [, label, address] = entry;
      const before = siteEntry(settings.site)[1];
      const failed = (message) => {
        el('litres-site').value = settings.site;
        el('litres-site-msg').textContent = message;
      };
      try {
        await writeJson(SITE_FILE, { site: host });
      } catch (e) {
        return failed('Could not save your Litres site: ' + e.message);
      }
      const updated = Object.assign({}, settings, { site: host }, isProduction(settings.api) ? { api: address } : {});
      try {
        await writeJson(configFile, updated);
      } catch (e) {
        return failed('Could not save ' + label + ' in the plugin\'s settings: ' + e.message +
          '. This page tries again the next time it opens.');
      }
      settings = updated;
      showSettings();
      dropLibrary();
      if (session) offerLibrary(session);
      el('litres-site-msg').textContent = 'Books already on the reader keep the names they got on ' + before + ', so this ' +
        'page won\'t mark them as on the reader, and sending one again makes a second copy and uses another download.';
    }

    el('litres-site').onchange = () => chooseSite(el('litres-site').value);

    async function saveApi(value) {
      if (!settings) return;
      const next = normalizeApi(value);
      if (!next) {
        el('litres-settings-msg').textContent = 'Enter an absolute address that starts with http:// or https://.';
        return;
      }
      if (next === settings.api) return showSettings('Saved.');
      const updated = Object.assign({}, settings, { api: next });
      // A session from one server means nothing on another, but production's
      // addresses all lead to the same Litres.
      const keepSession = isProduction(settings.api) && isProduction(next);
      try {
        await writeJson(configFile, updated);
        if (!keepSession) await writeJson(SESSION_FILE, {});
      } catch (e) {
        el('litres-settings-msg').textContent = 'Could not save the address: ' + e.message;
        return;
      }
      settings = updated;
      if (keepSession) return showSettings('Saved.');
      showSettings('Saved. Sign in again to use the new address.');
      attempt++;
      showSignedOut();
    }

    // Puts the kept site back into the settings file, which a plugin update
    // replaced, keeping the file's other values: with the site's API address
    // while the file holds one of production's, and a test address as it is.
    // Returns what the card says about it. Without a valid address, the site
    // changes only on the card, and Restore default writes it with its address.
    async function restoreSite(kept) {
      const [, label, address] = siteEntry(kept);
      const was = 'your Litres site, ' + label + ', after a plugin update set it back to ' + siteEntry(settings.site)[1];
      if (!settings.api) {
        settings = Object.assign({}, settings, { site: kept });
        return '';
      }
      const updated = Object.assign({}, settings, { site: kept }, isProduction(settings.api) ? { api: address } : {});
      try {
        await writeJson(configFile, updated);
      } catch (e) {
        // The card goes on with the file's site and address, as the reader does.
        return 'Could not restore ' + was + ': ' + e.message;
      }
      settings = updated;
      return 'Restored ' + was + '.';
    }

    // Reads the settings, then the site the card keeps, and puts that site
    // back into the settings when they differ. Then it shows the account at
    // the address the settings hold. Nothing goes to Litres until both files
    // are read.
    async function start() {
      settings = null;
      const read = await readSettings();
      const kept = read ? await readKeptSite() : null;
      if (!read || kept === null) {
        showSettings();
        return showCantRead('Could not read the plugin\'s settings from the SD card.', start);
      }
      settings = read;
      const restored = kept && kept !== settings.site ? await restoreSite(kept) : '';
      showSettings();
      el('litres-site-msg').textContent = restored;
      if (!settings.api) return showNoAddress();
      return showAccount();
    }

    try {
      showSettings();
      await start();
    } catch (e) {
      showAccountHtml('<p>Something went wrong: ' + escapeHtml(e && e.message) + '</p>');
    }
  });
})();
