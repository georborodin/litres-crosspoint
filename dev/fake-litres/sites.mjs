// The Litres sites the fake knows. As in production, a request's site comes
// from its Client-Host header, and a request without one, or with a host
// Litres doesn't have, gets litres.ru's answer.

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
