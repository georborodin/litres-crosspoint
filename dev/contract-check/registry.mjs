// Requests the contract check sends to production and to the fake. Each later
// change registers the endpoints it introduces.
//   session      sent with a session id: the developer's to production, the
//                seeded user's to the fake
//   sideEffects  changes something on the account (a file link, a purchase),
//                so it is sent only when named on the command line
//   body         optional request body, sent as is to both servers
//   headers      optional request headers, such as the body's Content-Type
//
// Sign-out with a session is never registered: it would end the developer's
// own Litres session.
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };

// One of the reader's book lists (litres/device.json, browse.url and
// browse.lists), with a session and without one.
const list = (name, path) => [
  { name, method: 'GET', path, session: true, sideEffects: false },
  { name: name + '.signed-out', method: 'GET', path, session: false, sideEffects: false },
];

export const REQUESTS = [
  { name: 'users.me.signed-out', method: 'GET', path: '/users/me', session: false, sideEffects: false },
  { name: 'users.me', method: 'GET', path: '/users/me', session: true, sideEffects: false },
  ...list('users.me.arts', '/users/me/arts?art_groups=1&limit=16'),
  ...list('users.me.arts.in-progress', '/users/me/arts/in-progress?art_groups=1&limit=16'),
  ...list('users.me.arts.finished', '/users/me/arts/finished?art_groups=1&limit=16'),
  ...list('users.me.arts.archive', '/users/me/arts/archive?art_groups=1&limit=16'),
  // The reader's file-link request (litres/device.json, download.url) for a
  // file id beyond any production has, and without a session, so it can't
  // count a download even if the id exists.
  {
    name: 'arts.files.link.unknown-file',
    method: 'GET',
    path: '/arts/files/2147483647/link?extension=epub',
    session: false,
    sideEffects: false,
  },
  { name: 'auth.logout.signed-out', method: 'POST', path: '/auth/logout', session: false, sideEffects: false },
  // A client_id neither server registers, so the device-code error shape is
  // checked before the plugin has a real client.
  {
    name: 'oauth.authorize-device.unknown-client',
    method: 'POST',
    path: '/oauth/authorize-device',
    body: 'client_id=1',
    headers: FORM,
    session: false,
    sideEffects: false,
  },
];

// With no names, every side-effect-free request; otherwise exactly the named
// ones, each once.
export function selectRequests(registry, names = []) {
  if (names.length === 0) return { selected: registry.filter((r) => !r.sideEffects) };
  const unknown = names.filter((name) => !registry.some((r) => r.name === name));
  if (unknown.length) {
    return { error: `Unknown request: ${unknown.join(', ')}. Registered: ${registry.map((r) => r.name).join(', ')}` };
  }
  return { selected: registry.filter((r) => names.includes(r.name)) };
}
