import { createHash, randomBytes } from 'node:crypto';

import { permissionMissing } from './errors.mjs';

// Session ids are 32 lowercase hex characters. The seeded user's id is derived
// from the seed, so every instance with that seed accepts the same id.
export function seededSessionId(seed) {
  return createHash('sha256').update('session:' + seed).digest('hex').slice(0, 32);
}

export function createSessionStore() {
  const sessions = new Map();

  return {
    issue(user, id = randomBytes(16).toString('hex')) {
      sessions.set(id, user);
      return id;
    },
    lookup(id) {
      return (typeof id === 'string' && sessions.get(id)) || null;
    },
    revoke(id) {
      return sessions.delete(id);
    },
    rejection: permissionMissing,
  };
}
