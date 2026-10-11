// Litres card for the CrossPoint web UI: device-code sign-in, sign-out and
// the API address setting. The reader's side of the plugin is device.json.
// Both sides read the settings from config.json in the plugin folder and the
// session from /.crosspoint/litres-session.json, so signing in or out on
// either side applies to both.
(() => {
  'use strict';

  const DEFAULTS = { api: 'https://api.litres.ru/foundation/api', client_id: '0' };
  const SESSION_FILE = '/.crosspoint/litres-session.json';
  const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
  const DEVICE_CODE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
  const MAY_STAY_ACTIVE = 'The session may stay active on Litres until you revoke it from your Litres account.';

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  }

  // Base64 of UTF-8 text, for api.writeFile (btoa alone breaks on non-Latin1).
  function b64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function parse(res) {
    try {
      return JSON.parse(res.body);
    } catch (e) {
      return null;
    }
  }

  // payload.data of a Litres response, or null.
  function dataOf(res) {
    const doc = parse(res);
    return doc && doc.payload ? doc.payload.data || null : null;
  }

  // error.type of a Litres error response, or ''.
  function errorType(res) {
    const doc = parse(res);
    return doc && doc.error && typeof doc.error.type === 'string' ? doc.error.type : '';
  }

  function header(res, name) {
    const found = (res.headers || []).find((pair) => String(pair[0]).toLowerCase() === name);
    return found ? found[1] : null;
  }

  const seconds = (value, fallback) => (typeof value === 'number' && value >= 0 ? value : fallback);

  // An absolute http(s) URL without a query, fragment or trailing slash, or ''.
  function normalizeApi(value) {
    const text = String(value || '').trim().replace(/\/+$/, '');
    let url;
    try {
      url = new URL(text);
    } catch (e) {
      return '';
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (!url.hostname || url.search || url.hash || url.username || url.password) return '';
    return text;
  }

  CrossPoint.registerPlugin(async (container, api) => {
    const configFile = api.dir + '/config.json';
    let settings = Object.assign({}, DEFAULTS);
    // Bumped to stop a sign-in in progress: its loop checks it before each poll.
    let attempt = 0;

    container.innerHTML = [
      '<h2>Litres</h2>',
      '<div id="litres-account"></div>',
      '<h3>API address</h3>',
      '<p>Where the plugin sends its Litres requests, on this page and on the reader. Changing it signs you out.</p>',
      '<p><input id="litres-api" type="url" size="40" spellcheck="false"></p>',
      '<p><button id="litres-save">Save</button> <button id="litres-restore">Restore default</button></p>',
      '<p id="litres-settings-msg"></p>',
    ].join('');
    const el = (id) => document.getElementById(id);
    const showAccountHtml = (html) => {
      el('litres-account').innerHTML = html;
    };
    const writeJson = (path, value) => api.writeFile(path, b64(JSON.stringify(value)));

    async function readJsonFile(path) {
      try {
        const res = await fetch('/download?path=' + encodeURIComponent(path));
        return res.ok ? await res.json() : null;
      } catch (e) {
        return null;
      }
    }

    // The settings file, over the defaults; the defaults alone if it can't be read.
    async function readSettings() {
      const doc = await readJsonFile(configFile);
      const merged = Object.assign({}, DEFAULTS, doc && typeof doc === 'object' && !Array.isArray(doc) ? doc : {});
      merged.api = normalizeApi(merged.api) || DEFAULTS.api;
      return merged;
    }

    async function readSid() {
      const doc = await readJsonFile(SESSION_FILE);
      return doc && typeof doc.sid === 'string' ? doc.sid : '';
    }

    // --- Account states -----------------------------------------------------

    function showSignedOut(message, button) {
      showAccountHtml((message ? '<p>' + escapeHtml(message) + '</p>' : '') +
        '<p>Not signed in to Litres.</p>' +
        '<p><button id="litres-signin">' + escapeHtml(button || 'Sign in') + '</button></p>');
      el('litres-signin').onclick = signIn;
    }

    function showSignedIn(sid, name) {
      showAccountHtml('<p>Signed in as <strong>' + escapeHtml(name) + '</strong>.</p>' +
        '<p><button id="litres-signout">Sign out</button></p>');
      el('litres-signout').onclick = () => signOut(sid);
    }

    // Signed in as far as the SD card knows, but Litres couldn't confirm it.
    function showUnchecked(sid, reason) {
      showAccountHtml('<p>Could not check your Litres session: ' + escapeHtml(reason) + '</p>' +
        '<p><button id="litres-retry">Try again</button> <button id="litres-signout">Sign out</button></p>');
      el('litres-retry').onclick = showAccount;
      el('litres-signout').onclick = () => signOut(sid);
    }

    function showCode(userCode, link) {
      // Only an http(s) link becomes clickable.
      const page = /^https?:\/\//i.test(link)
        ? 'Open <a href="' + escapeHtml(link) + '" target="_blank" rel="noopener">' + escapeHtml(link) + '</a>'
        : 'Go to Litres';
      showAccountHtml('<p>' + page + ' on a device where you are signed in to Litres, and approve the code ' +
        '<strong id="litres-code">' + escapeHtml(userCode) + '</strong>.</p>' +
        '<p>This card signs in by itself once you approve.</p>' +
        '<p><button id="litres-cancel">Cancel</button></p>');
      el('litres-cancel').onclick = () => {
        attempt++;
        showSignedOut();
      };
    }

    async function showAccount() {
      attempt++;
      const sid = await readSid();
      if (!sid) return showSignedOut();
      showAccountHtml('<p>Checking your Litres session...</p>');
      let res;
      try {
        res = await api.relay('GET', settings.api + '/users/me', { 'Session-Id': sid }, '');
      } catch (e) {
        return showUnchecked(sid, 'Litres could not be reached.');
      }
      if (res.status === 401 || res.status === 403) return showSignedOut();
      const user = res.status === 200 ? dataOf(res) : null;
      if (!user) return showUnchecked(sid, 'Litres answered with HTTP ' + res.status + '.');
      const profile = user.profile || {};
      showSignedIn(sid, profile.first_name || profile.nickname || user.login || 'your Litres account');
    }

    // --- Sign-in ------------------------------------------------------------

    async function finishSignIn(token) {
      const sid = token && typeof token.sid === 'string' ? token.sid : '';
      if (!sid) return showSignedOut('Sign-in failed: Litres sent no session.', 'Start again');
      try {
        await writeJson(SESSION_FILE, { sid });
      } catch (e) {
        return showSignedOut('Signed in, but the session could not be saved to the SD card.', 'Start again');
      }
      return showAccount();
    }

    async function signIn() {
      const mine = ++attempt;
      showAccountHtml('<p>Asking Litres for a sign-in code...</p>');
      const clientId = encodeURIComponent(String(settings.client_id));
      let res;
      try {
        res = await api.relay('POST', settings.api + '/oauth/authorize-device', FORM, 'client_id=' + clientId);
      } catch (e) {
        res = null;
      }
      if (mine !== attempt) return;
      if (!res) return showSignedOut('Sign-in failed: Litres could not be reached.');
      const code = res.status === 200 ? dataOf(res) : null;
      if (!code || !code.device_code || !code.user_code) {
        return showSignedOut('Sign-in failed: Litres refused the request (HTTP ' + res.status + ').');
      }
      showCode(String(code.user_code), String(code.verification_uri_complete || code.verification_uri || ''));

      const interval = seconds(code.interval, 5);
      const deadline = Date.now() + seconds(code.expires_in, 900) * 1000;
      const body = 'grant_type=' + encodeURIComponent(DEVICE_CODE_GRANT) +
        '&device_code=' + encodeURIComponent(String(code.device_code)) + '&client_id=' + clientId;
      // A second more than the interval keeps polls clear of Litres' limit of
      // one poll per interval.
      let wait = interval + 1;
      for (;;) {
        await sleep(wait * 1000);
        // Cancelled, replaced by another sign-in, or the card left the page.
        if (mine !== attempt || container.isConnected === false) return;
        if (Date.now() >= deadline) return showSignedOut('The code expired before it was approved.', 'Start again');
        wait = interval + 1;
        let poll;
        try {
          poll = await api.relay('POST', settings.api + '/oauth/token', FORM, body);
        } catch (e) {
          continue;  // A dropped connection: try again after the interval.
        }
        if (mine !== attempt) return;
        if (poll.status === 200) return finishSignIn(dataOf(poll));
        if (poll.status === 429) {
          wait = Math.max(Number(header(poll, 'retry-after')) || 0, interval + 1);
          continue;
        }
        const type = errorType(poll);
        if (type === 'AuthorizationPendingError' || poll.status >= 500) continue;
        if (type === 'AccessDeniedError') return showSignedOut('Sign-in was denied on Litres.');
        if (type === 'ExpiredTokenError') return showSignedOut('The code expired before it was approved.', 'Start again');
        if (type === 'InvalidAuthCodeError') return showSignedOut('Litres no longer accepts this code.', 'Start again');
        return showSignedOut('Sign-in failed: Litres answered with HTTP ' + poll.status + '.', 'Start again');
      }
    }

    // --- Sign-out -----------------------------------------------------------

    async function signOut(sid) {
      attempt++;
      showAccountHtml('<p>Signing out...</p>');
      let ended = false;
      try {
        const res = await api.relay('POST', settings.api + '/auth/logout', { 'Session-Id': sid }, '');
        // 401 or 403: Litres no longer knows the session, so nothing stays active.
        ended = (res.status >= 200 && res.status < 300) || res.status === 401 || res.status === 403;
      } catch (e) {
        ended = false;
      }
      // An empty object reads as signed out on both sides. Rewriting the file
      // avoids /delete, which may refuse paths under /.crosspoint.
      try {
        await writeJson(SESSION_FILE, {});
      } catch (e) {
        showAccountHtml('<p>Sign-out failed: the session could not be removed from the SD card.</p>' +
          '<p><button id="litres-signout">Try again</button></p>');
        el('litres-signout').onclick = () => signOut(sid);
        return;
      }
      showSignedOut(ended ? 'Signed out.' : 'Signed out on this reader. ' + MAY_STAY_ACTIVE);
    }

    // --- Settings -----------------------------------------------------------

    function showSettings(message) {
      el('litres-api').value = settings.api;
      el('litres-settings-msg').textContent = message || '';
    }

    async function saveApi(value) {
      const next = normalizeApi(value);
      if (!next) {
        el('litres-settings-msg').textContent = 'Enter an absolute address that starts with http:// or https://.';
        return;
      }
      if (next === settings.api) return showSettings('Saved.');
      const updated = Object.assign({}, settings, { api: next });
      try {
        await writeJson(configFile, updated);
        // A session from one server means nothing on another.
        await writeJson(SESSION_FILE, {});
      } catch (e) {
        el('litres-settings-msg').textContent = 'Could not save the address: ' + e.message;
        return;
      }
      settings = updated;
      showSettings('Saved. Sign in again to use the new address.');
      attempt++;
      showSignedOut();
    }

    el('litres-save').onclick = () => saveApi(el('litres-api').value);
    el('litres-restore').onclick = () => saveApi(DEFAULTS.api);

    try {
      settings = await readSettings();
      showSettings();
      await showAccount();
    } catch (e) {
      showAccountHtml('<p>Something went wrong: ' + escapeHtml(e && e.message) + '</p>');
    }
  });
})();
