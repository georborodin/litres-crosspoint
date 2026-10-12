// The Litres sites the fake knows, and what a site changes in its answers.
// As in production, a request's site comes from its Client-Host header, and a
// request without one, or with a host Litres doesn't have, gets litres.ru's
// answer. A site gives authors' names in its own language where Litres has
// them translated; the fake has other names for litres.pl only. Titles, and
// everything else about a book, are the same on every site.

// Each site's domain and its host, the Client-Host value Litres expects, as
// production's /domains gives them.
export const SITES = [
  { domain: 'litres.ru', host: 'www.litres.ru' },
  { domain: 'litres.com', host: 'litres.com' },
  { domain: 'litres.pl', host: 'litres.pl' },
  { domain: 'litres.az', host: 'litres.az' },
  { domain: 'litres.uz', host: 'litres.uz' },
  { domain: 'litres-tr.com', host: 'litres-tr.com' },
];
export const DEFAULT_SITE = 'www.litres.ru';

// The site a Client-Host header names: its host, without an http:// or
// https:// prefix, when the fake knows it, and www.litres.ru otherwise.
export function siteOf(clientHost) {
  const host = typeof clientHost === 'string' ? clientHost.replace(/^https?:\/\//, '') : '';
  return SITES.some((site) => site.host === host) ? host : DEFAULT_SITE;
}

// The seeded authors' names on a site, where they differ from the English
// ones the fake gives everywhere else. Narrators keep theirs.
const NAMES = {
  'litres.pl': {
    'Leo Tolstoy': 'Lew Tołstoj',
    'Fyodor Dostoevsky': 'Fiodor Dostojewski',
    'Alexander Pushkin': 'Aleksander Puszkin',
    'Nikolai Gogol': 'Mikołaj Gogol',
    'Mikhail Lermontov': 'Michaił Lermontow',
    'Ivan Turgenev': 'Iwan Turgieniew',
    'Ivan Goncharov': 'Iwan Gonczarow',
    'Alexander Griboyedov': 'Aleksander Gribojedow',
    'Anton Chekhov': 'Anton Czechow',
    'Nikolai Chernyshevsky': 'Mikołaj Czernyszewski',
    'Mikhail Saltykov-Shchedrin': 'Michaił Sałtykow-Szczedrin',
  },
};

// A book's persons as `site` names them: full_name and full_rodit in the
// site's language, for the people it has a name for.
export function personsOn(site, persons) {
  const names = NAMES[site];
  if (!names || !Array.isArray(persons)) return persons;
  return persons.map((person) => (person && Object.hasOwn(names, person.full_name)
    ? { ...person, full_name: names[person.full_name], full_rodit: names[person.full_name] }
    : person));
}

// A book's record as `site` lists it: the same record, with its persons named
// for the site.
export function onSite(site, book) {
  return NAMES[site] ? { ...book, persons: personsOn(site, book.persons) } : book;
}
