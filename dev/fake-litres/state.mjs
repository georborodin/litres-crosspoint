import { createPrng } from './prng.mjs';

// Invented placeholder people only; nothing here comes from a real account.
const FIRST_NAMES = ['Anna', 'Boris', 'Vera', 'Gleb', 'Daria', 'Egor', 'Zoya', 'Ilya'];
const LAST_NAMES = ['Testova', 'Primerov', 'Obraztsova', 'Fiktivny', 'Shablonova', 'Makov'];

export function createState(seed) {
  const prng = createPrng(seed);
  const firstName = prng.pick(FIRST_NAMES);
  const lastName = prng.pick(LAST_NAMES);
  const id = prng.int(100000000, 999999999);
  const user = {
    id,
    login: 'test-user-' + id,
    email: 'test-user-' + id + '@example.invalid',
    first_name: firstName,
    last_name: lastName,
    created_at: new Date(Date.UTC(2015 + prng.int(0, 9), prng.int(0, 11), prng.int(1, 28))).toISOString(),
  };
  return { seed, users: [user], user };
}
