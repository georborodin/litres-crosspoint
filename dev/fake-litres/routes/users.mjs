// The current user. Its keys and value types follow production's response;
// the contract check keeps them aligned.
export function register(router) {
  router.add('GET', '/users/me', (ctx) => ({ data: ctx.user.profile }), { session: true });
}
