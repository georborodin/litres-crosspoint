// The sites, as production lists them: GET /domains answers, without a
// session, with each site's domain, its hosts and the main one among them.
import { SITES } from '../sites.mjs';

// Returns the test controls, which become fake.domains: the list the endpoint
// serves, which a test may change.
export function register(router) {
  const domains = SITES.map(({ domain, host }) => ({ domain, subdomains: [host], default: host }));
  router.add('GET', '/domains', () => ({ data: domains }));
  return { domains };
}
