import { randomBytes } from 'node:crypto';

// Sign-out. Production ends the session and answers with a new anonymous
// session id, which no user endpoint accepts.
export function register(router, { sessions }) {
  router.add('POST', '/auth/logout', (ctx) => {
    sessions.revoke(ctx.sessionId);
    return { data: { sid: randomBytes(16).toString('hex') } };
  }, { session: true });
}
