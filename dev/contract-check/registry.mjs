// Requests the contract check sends to production and to the fake. Each later
// change registers the endpoints it introduces.
//   session      sent with a session id: the developer's to production, the
//                seeded user's to the fake
//   sideEffects  changes something on the account (a file link, a purchase),
//                so it is sent only when named on the command line
export const REQUESTS = [
  { name: 'users.me.signed-out', method: 'GET', path: '/users/me', session: false, sideEffects: false },
  { name: 'users.me', method: 'GET', path: '/users/me', session: true, sideEffects: false },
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
