// Book covers, at the paths Litres' cover host serves: the one in a book's
// cover_url, /pub/c/cover/{id}.jpg, and each size of it,
// /pub/c/cover_{size}/{id}.jpg or .webp. They are served outside the API base
// path, with no session, on the fake's own origin. Each cover is an SVG with
// the book's title and author on a colour drawn from its id, so the fake needs
// nothing beyond Node and screenshots show which row has which cover.
import { raw } from '../router.mjs';

// The widths and heights (h...) the cover host serves. Any other size gets 404.
export const COVER_SIZES = [
  '30', '37', '89', '95', '100', '120', '123', '185', '200', '250', '330', '415',
  'h70', 'h120', 'h140', 'h190', 'h270', 'h400',
];

const escapeXml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// The words of `text` in lines of at most `width` characters, where they fit.
function wrap(text, width) {
  const lines = [];
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const last = lines.length ? lines[lines.length - 1] : null;
    if (last !== null && last.length + 1 + word.length <= width) lines[lines.length - 1] = last + ' ' + word;
    else lines.push(word);
  }
  return lines;
}

// The cover the fake serves for a book, 1000 x 1500.
export function cover(book) {
  const author = (book.persons.find((p) => p.role === 'author') || { full_name: '' }).full_name;
  const line = (text, y, size, weight) => `<text x="500" y="${y}" font-family="sans-serif" font-size="${size}" ` +
    `font-weight="${weight}" fill="#ffffff" text-anchor="middle">${escapeXml(text)}</text>`;
  const title = wrap(book.title, 12).slice(0, 7).map((text, i) => line(text, 360 + i * 130, 110, 'bold'));
  const by = wrap(author, 18).slice(0, 2).map((text, i) => line(text, 1220 + i * 90, 70, 'normal'));
  return Buffer.from([
    '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1500" viewBox="0 0 1000 1500">',
    `<rect width="1000" height="1500" fill="hsl(${book.id % 360}, 45%, 38%)"/>`,
    '<rect x="50" y="50" width="900" height="1400" fill="none" stroke="#ffffff" stroke-width="10"/>',
    ...title,
    ...by,
    '</svg>',
  ].join('\n'));
}

export function register(router, { state, pages }) {
  const svg = (book) => raw({ headers: { 'content-type': 'image/svg+xml' }, body: cover(book) });
  const served = (book) => book && typeof book.cover_url === 'string' && !state.unservedCovers.has(book.id);

  // The path in a book's cover_url.
  pages.add('GET', '/pub/c/cover/:file', (ctx) => {
    const book = state.library.find((b) => b.cover_url === ctx.path);
    return served(book) ? svg(book) : raw({ status: 404 });
  });

  // One of its sizes, as JPEG or WebP.
  pages.add('GET', '/pub/c/cover_:size/:file', (ctx) => {
    const name = /^(\d+)\.(jpg|webp)$/.exec(ctx.params.file);
    const book = name && COVER_SIZES.includes(ctx.params.size) ? state.library.find((b) => String(b.id) === name[1]) : null;
    return served(book) ? svg(book) : raw({ status: 404 });
  });
}
