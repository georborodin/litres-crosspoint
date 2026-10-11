import { createPrng } from './prng.mjs';

// Invented placeholder people only; nothing here comes from a real account.
const FIRST_NAMES = ['Anna', 'Boris', 'Vera', 'Gleb', 'Daria', 'Egor', 'Zoya', 'Ilya'];
const LAST_NAMES = ['Testova', 'Primerov', 'Obraztsova', 'Fiktivny', 'Shablonova', 'Makov'];

const isoDate = (date) => date.toISOString().slice(0, 10);

// The seeded user, as GET /users/me returns it under payload.data. The keys
// and value types follow production's response, as the contract check sees
// it. Where production answered null or an empty list, the fake does too:
// there was no type to copy.
function createUser(prng) {
  const id = prng.int(100000000, 999999999);
  const firstName = prng.pick(FIRST_NAMES);
  const lastName = prng.pick(LAST_NAMES);
  const email = 'test-user-' + id + '@example.invalid';
  const phone = '000' + prng.int(1000000, 9999999);
  const registeredAt = new Date(Date.UTC(2015 + prng.int(0, 9), prng.int(0, 11), prng.int(1, 28), prng.int(0, 23)));
  const birthday = new Date(Date.UTC(1960 + prng.int(0, 40), prng.int(0, 11), prng.int(1, 28)));
  const balance = prng.int(0, 500);
  const bonus = prng.int(0, 300);

  return {
    id,
    login: 'test-user-' + id,
    is_staff: false,
    is_tester: false,
    profile: {
      phone_number: phone,
      is_phone_confirmed: true,
      is_email_confirmed: true,
      email,
      first_name: firstName,
      middle_name: null,
      last_name: lastName,
      nickname: null,
      has_folder_arts: false,
      avatar_url: 'https://example.invalid/avatars/' + id + '.png',
      birthday: isoDate(birthday),
      registered_at: registeredAt.toISOString(),
      phone_country_code: '000',
    },
    account: { display: balance, real: balance, full: balance + bonus, bonus },
    settings: { profile_privacy: 'private', is_safemode_enabled: false },
    abonement: {
      id: null,
      is_active: false,
      purchase_origin: null,
      price: null,
      rebill_id: null,
      gift_arts_refresh_at: null,
      valid_till: null,
      grace_period_start: null,
      payment_system_id: null,
    },
    subscription: {
      id: null,
      is_active: false,
      purchase_origin: null,
      start_date: null,
      valid_till: null,
      grace_period_start: null,
      rebill_id: null,
      payment_system_id: null,
      is_freeze_period: false,
    },
    partner_subscriptions: { has_active: false, subscriptions: [] },
    ab_tests: [],
    socials: [{
      id: prng.int(1000, 9999),
      provider_user_id: 'example-' + prng.int(100000, 999999),
      provider_code: 'example',
      full_name: firstName + ' ' + lastName,
      email,
    }],
    phone: { number: phone, is_confirmed: true, country_code: '000' },
    loyalty: {
      is_loyalty_user: false,
      bonuses_info: {
        current_cashback_percent: 0,
        current_loyalty_level_range: { current_level_start: 0, next_level_threshold: 1000 },
        purchase_amount_for_next_level: 1000,
        current_available_bonuses: bonus,
        nearest_expiration_bonuses: { total: 0, expired_at: isoDate(new Date(Date.UTC(2030, 0, 1))) },
        discount_card_status: 'none',
      },
      need_show_welcome_bonuses: false,
    },
    library_info: {
      title: '',
      logo: { url: null, ratio: null },
      host: '',
      is_librarian: false,
      is_library_user: false,
      is_library_domain: false,
      is_school_domain: false,
      is_school_user: false,
    },
    is_wink_subscriber: false,
    country_code: 'XX',
    following_content: { unwatched_content_count: 0 },
  };
}

export function createState(seed) {
  const user = createUser(createPrng(seed));
  return { seed, users: [user], user };
}
