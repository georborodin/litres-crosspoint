// OAuth device-code sign-in (RFC 8628 in production's envelope): the device
// authorization and token endpoints, the approval page standing in for
// Litres' device-connect page, and test controls that approve or deny a code.
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import {
  accessDenied,
  authorizationPending,
  expiredToken,
  fieldRequired,
  invalidAuthCode,
  invalidClientId,
  tooManyRequests,
  unauthorizedClient,
  unsupportedGrantType,
} from '../errors.mjs';
import { raw } from '../router.mjs';

export const DEVICE_CODE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
// The client_id the plugin ships, the client Litres registered for it, read
// from the plugin's config.json so the fake signs in with the plugin's
// defaults. The fake registers it with the device-code grant.
export const PLUGIN_CLIENT_ID = JSON.parse(
  readFileSync(new URL('../../../litres.crosspoint-plugin/config.json', import.meta.url), 'utf8'),
).client_id;
// client_id -> the grant types that client may use.
export const DEFAULT_CLIENTS = { [PLUGIN_CLIENT_ID]: [DEVICE_CODE_GRANT] };
// Production's poll interval and code lifetime, in seconds.
export const DEVICE_INTERVAL = 5;
export const DEVICE_LIFETIME = 15 * 60;
// Served outside the API base path, like production's short link.
export const CONNECT_PATH = '/connect';

// Like production's: six characters, capital letters and digits without the
// look-alikes 0, 1, G, I, L and O.
const USER_CODE_ALPHABET = 'ABCDEFHJKMNPQRSTUVWXYZ23456789';
const USER_CODE_LENGTH = 6;
const ACCESS_TOKEN_LIFETIME = 24 * 60 * 60;

// Production reads form fields only from a form-encoded body; any other body
// counts as having no fields at all.
function formFields(ctx) {
  const type = String(ctx.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  return new URLSearchParams(type === 'application/x-www-form-urlencoded' ? ctx.body : '');
}

function required(form, field) {
  const value = form.get(field);
  if (value === null) throw fieldRequired(field);
  return value;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// Options: clients, deviceInterval and deviceLifetime, as createFakeLitres
// takes them. Returns the test controls, which become fake.oauth.
export function register(router, { state, sessions, pages, options }) {
  const { clients, deviceInterval: interval, deviceLifetime: lifetime } = options;
  // device code -> { clientId, userCode, scope, expiresAt, status, user }
  const codes = new Map();
  // device code -> time of the last poll let through
  const polls = new Map();

  const live = (entry) => Date.now() < entry.expiresAt;
  const pending = (userCode) =>
    [...codes.values()].find((e) => e.userCode === userCode && e.status === 'pending' && live(e));

  function newUserCode() {
    for (;;) {
      let code = '';
      for (let i = 0; i < USER_CODE_LENGTH; i++) code += USER_CODE_ALPHABET[randomInt(USER_CODE_ALPHABET.length)];
      if (![...codes.values()].some((e) => e.userCode === code && live(e))) return code;
    }
  }

  function grantsOf(clientId) {
    if (!Object.hasOwn(clients, clientId)) throw invalidClientId(clientId);
    return clients[clientId];
  }

  // One poll per device code per interval, as production allows. Production
  // checks this first, keyed by the device code alone, and counts only the
  // polls it lets through.
  function throttle(deviceCode) {
    const now = Date.now();
    const last = polls.get(deviceCode);
    if (last !== undefined && now - last < interval * 1000) {
      throw tooManyRequests(Math.ceil((last + interval * 1000 - now) / 1000));
    }
    polls.set(deviceCode, now);
  }

  router.add('POST', '/oauth/authorize-device', (ctx) => {
    const form = formFields(ctx);
    const clientId = required(form, 'client_id');
    if (!grantsOf(clientId).includes(DEVICE_CODE_GRANT)) throw unauthorizedClient(DEVICE_CODE_GRANT);
    const deviceCode = randomUUID();
    const userCode = newUserCode();
    codes.set(deviceCode, {
      clientId,
      userCode,
      scope: (form.get('scope') || '').split(' ').filter(Boolean),
      expiresAt: Date.now() + lifetime * 1000,
      status: 'pending',
      user: null,
    });
    // The Host the request came in on, so a reader on the LAN gets a link a
    // phone on the same network can open.
    const link = 'http://' + ctx.headers.host + CONNECT_PATH;
    return {
      data: {
        device_code: deviceCode,
        user_code: userCode,
        verification_uri: link,
        verification_uri_complete: link + '?code=' + userCode,
        expires_in: lifetime,
        interval,
      },
    };
  });

  router.add('POST', '/oauth/token', (ctx) => {
    const form = formFields(ctx);
    const grantType = required(form, 'grant_type');
    const clientId = required(form, 'client_id');
    if (grantType !== DEVICE_CODE_GRANT) throw unsupportedGrantType(grantType);
    const deviceCode = required(form, 'device_code');
    throttle(deviceCode);
    grantsOf(clientId);
    const entry = codes.get(deviceCode);
    if (!entry || entry.clientId !== clientId) throw invalidAuthCode();
    if (!live(entry)) throw expiredToken();
    if (entry.status === 'pending') throw authorizationPending();
    if (entry.status === 'denied') throw accessDenied();
    // Each poll of an approved code issues a new session; the code stays
    // usable until it expires, as in production. The plugin's client has
    // refresh tokens off, so production sends none.
    return {
      data: {
        access_token: randomBytes(32).toString('hex'),
        token_type: 'bearer',
        expires_in: ACCESS_TOKEN_LIFETIME,
        refresh_token: null,
        scope: entry.scope,
        sid: sessions.issue(entry.user),
      },
    };
  });

  // The approval page. It approves as the seeded user without a password: it
  // stands in for a page the user is already signed in to on Litres.
  const page = (code, message = '') => raw({
    headers: { 'content-type': 'text/html; charset=utf-8' },
    body: [
      '<!doctype html>',
      '<html lang="en"><head><meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<title>Fake Litres: connect a device</title></head><body>',
      '<h1>Connect a device</h1>',
      `<p>Fake Litres API. Approving signs the device in as the test user ${escapeHtml(state.user.login)}.</p>`,
      `<form method="post" action="${CONNECT_PATH}">`,
      `<p><label>Code <input name="code" value="${escapeHtml(code)}" autocomplete="off" autocapitalize="characters"></label></p>`,
      '<p><button name="action" value="approve">Approve</button> <button name="action" value="deny">Deny</button></p>',
      '</form>',
      message ? `<p id="message">${escapeHtml(message)}</p>` : '',
      '</body></html>',
    ].join('\n'),
  });

  pages.add('GET', CONNECT_PATH, (ctx) => page(ctx.query.get('code') || ''));
  pages.add('POST', CONNECT_PATH, (ctx) => {
    const form = formFields(ctx);
    const userCode = (form.get('code') || '').trim().toUpperCase();
    const entry = pending(userCode);
    if (!entry) return page(userCode, 'This code is invalid or has expired.');
    if (form.get('action') === 'approve') {
      entry.status = 'approved';
      entry.user = state.user;
      return page('', 'Approved. You can return to your device.');
    }
    if (form.get('action') === 'deny') {
      entry.status = 'denied';
      return page('', 'Denied. The device will not be signed in.');
    }
    return page(userCode, 'Choose Approve or Deny.');
  });

  function decide(userCode, status, user) {
    const entry = pending(userCode);
    if (!entry) throw new Error('no pending device code with user code ' + userCode);
    entry.status = status;
    entry.user = user;
  }

  return {
    oauth: {
      approve: (userCode, user = state.user) => decide(userCode, 'approved', user),
      deny: (userCode) => decide(userCode, 'denied', null),
      // The codes awaiting approval, newest last.
      pending: () => [...codes.values()]
        .filter((e) => e.status === 'pending' && live(e))
        .map((e) => ({ userCode: e.userCode, expiresAt: e.expiresAt })),
    },
  };
}
