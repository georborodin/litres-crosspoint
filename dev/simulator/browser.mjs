// Headless Chrome over the DevTools protocol, with Node built-ins only: just
// enough to drive the plugin's card on the simulator's web UI.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const CANDIDATES = {
  darwin: [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    path.join(os.homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
  ],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'],
};

// $CHROME, or the first Chrome or Chromium found in the usual places.
export function findChrome(env = process.env, platform = process.platform, exists = existsSync) {
  if (env.CHROME) return exists(env.CHROME) ? env.CHROME : null;
  return (CANDIDATES[platform] || []).find((candidate) => exists(candidate)) || null;
}

async function devtoolsPort(profile, child) {
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw new Error('Chrome exited during startup');
    try {
      return readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    } catch {
      await sleep(100);
    }
  }
  throw new Error('Chrome did not start within 15 seconds');
}

// Chrome's arguments, with the languages its pages see in
// `navigator.languages`. Without them Chrome takes the computer's.
export function browserArguments(profile, languages = 'en-US,en') {
  return [
    '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--accept-lang=' + languages,
    '--no-first-run', '--no-default-browser-check', '--window-size=900,1400', 'about:blank',
  ];
}

// Starts headless Chrome with a throwaway profile, in English or in the
// languages given, such as 'ru-RU,ru', and returns its one page.
export async function launchBrowser(chrome, languages) {
  const profile = mkdtempSync(path.join(os.tmpdir(), 'litres-sim-chrome-'));
  const child = spawn(chrome, browserArguments(profile, languages), { stdio: 'ignore' });
  const close = async () => {
    child.kill();
    await new Promise((resolve) => (child.exitCode !== null ? resolve() : child.once('exit', resolve)));
    rmSync(profile, { recursive: true, force: true });
  };
  try {
    const port = await devtoolsPort(profile, child);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = await connect(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    return { page, close: async () => { page.socket.close(); await close(); } };
  } catch (err) {
    await close();
    throw err;
  }
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('cannot connect to Chrome')), { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, (message) => (message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result)));
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error('page script failed: ' + (exceptionDetails.exception?.description || exceptionDetails.text));
    return result.value;
  };
  const byId = (id) => `document.getElementById(${JSON.stringify(id)})`;

  return {
    socket,
    evaluate,
    async goto(url, timeout = 20000) {
      await send('Page.enable');
      await send('Page.navigate', { url });
      const start = Date.now();
      while ((await evaluate('document.readyState')) !== 'complete') {
        if (Date.now() - start > timeout) throw new Error('timed out loading ' + url);
        await sleep(100);
      }
    },
    // The element's visible text, or '' while it doesn't exist.
    text: (id) => evaluate(`${byId(id)} ? ${byId(id)}.innerText : ''`),
    async click(id) {
      if (!(await evaluate(`!!${byId(id)}`))) throw new Error(`no element #${id} to click`);
      await evaluate(`${byId(id)}.click()`);
    },
    // Clicks the first element that matches a CSS selector, such as a row's button.
    async clickSelector(selector) {
      const found = `document.querySelector(${JSON.stringify(selector)})`;
      if (!(await evaluate(`!!${found}`))) throw new Error(`nothing matches ${selector} to click`);
      await evaluate(`${found}.click()`);
    },
    // Chooses an option of a select as the user would: the value, then the
    // change event the page listens for.
    async choose(id, value) {
      const chosen = await evaluate(`(() => {
        const select = ${byId(id)};
        if (!select) return null;
        select.value = ${JSON.stringify(value)};
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return select.value;
      })()`);
      if (chosen === null) throw new Error(`no select #${id} to choose from`);
      if (chosen !== value) throw new Error(`#${id} has no option ${value}`);
    },
    // Types into a field as the keyboard would, replacing what it held, so the
    // page gets its input events.
    async type(id, text) {
      if (!(await evaluate(`!!${byId(id)}`))) throw new Error(`no field #${id} to type into`);
      await evaluate(`(() => { const field = ${byId(id)}; field.focus(); field.select(); })()`);
      // Inserting nothing would leave the selection in place, so clearing
      // empties the field directly.
      if (text === '') await evaluate(`(() => { const field = ${byId(id)}; field.value = ''; field.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      else await send('Input.insertText', { text });
    },
    // Waits until the element's text passes `check`, and returns the text.
    async waitForText(id, check, what, timeout = 30000) {
      const start = Date.now();
      for (;;) {
        const text = await this.text(id);
        if (check(text)) return text;
        if (Date.now() - start > timeout) throw new Error(`timed out waiting for ${what}; #${id} shows: ${text.replace(/\s+/g, ' ').trim()}`);
        await sleep(250);
      }
    },
    async screenshot(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      writeFileSync(file, Buffer.from(data, 'base64'));
    },
  };
}
