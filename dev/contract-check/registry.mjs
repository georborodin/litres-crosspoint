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

export const REQUESTS = [
  { name: 'users.me.signed-out', method: 'GET', path: '/users/me', session: false, sideEffects: false },
  { name: 'users.me', method: 'GET', path: '/users/me', session: true, sideEffects: false },
  // The reader's catalog request (litres/device.json, browse.url).
  { name: 'users.me.arts', method: 'GET', path: '/users/me/arts?art_groups=1&limit=16', session: true, sideEffects: false },
  { name: 'users.me.arts.signed-out', method: 'GET', path: '/users/me/arts?art_groups=1&limit=16', session: false, sideEffects: false },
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
