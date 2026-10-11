// A small EPUB 3 for a book, built in memory: a ZIP of stored entries,
// `mimetype` first, then the container, the package document, a navigation
// document and one page with the title, the author and an invented sentence.
// Fixed timestamps make the bytes depend only on the book.

// CRC-32 as ZIP uses it. zlib.crc32 needs Node 22.2.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// 2026-01-01 00:00 in MS-DOS date format; the time is 0.
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

// A ZIP archive of stored entries, in the order given: [name, text] pairs.
function zip(entries) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const [name, text] of entries) {
    const nameBytes = Buffer.from(name);
    const data = Buffer.from(text);
    const crc = crc32(data);
    // The local file header; fields left out stay 0 (stored, no flags).
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(10, 4);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    parts.push(local, nameBytes, data);
    // Its central directory entry.
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(10, 6);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    directory.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...directory, end]);
}

const escapeXml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const xhtml = (title, language, body) => [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<!DOCTYPE html>',
  `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${language}" xml:lang="${language}">`,
  `<head><title>${title}</title></head>`,
  `<body>${body}</body>`,
  '</html>',
].join('\n');

// The EPUB the fake serves for a seeded book.
export function epub(book) {
  const title = escapeXml(book.title);
  const author = escapeXml((book.persons.find((p) => p.role === 'author') || { full_name: '' }).full_name);
  const language = escapeXml(book.language_code);
  return zip([
    ['mimetype', 'application/epub+zip'],
    ['META-INF/container.xml', [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">',
      '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>',
      '</container>',
    ].join('\n')],
    ['OEBPS/content.opf', [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id">',
      '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">',
      `<dc:identifier id="book-id">urn:uuid:${escapeXml(book.uuid)}</dc:identifier>`,
      `<dc:title>${title}</dc:title>`,
      `<dc:creator>${author}</dc:creator>`,
      `<dc:language>${language}</dc:language>`,
      '<meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>',
      '</metadata>',
      '<manifest>',
      '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
      '<item id="text" href="text.xhtml" media-type="application/xhtml+xml"/>',
      '</manifest>',
      '<spine><itemref idref="text"/></spine>',
      '</package>',
    ].join('\n')],
    ['OEBPS/nav.xhtml', xhtml(title, language,
      `<nav epub:type="toc"><ol><li><a href="text.xhtml">${title}</a></li></ol></nav>`)],
    ['OEBPS/text.xhtml', xhtml(title, language,
      `<h1>${title}</h1><p>${author}</p><p>This stand-in for the book comes from the fake Litres API.</p>`)],
  ]);
}
