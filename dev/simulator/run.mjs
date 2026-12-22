// npm run simulator -- [--approve] [--port <n>] [--generated-books <n>]
// npm run simulator -- --production [--client-id <id>]
// Opens the simulator in a window with the plugin's current files on its SD
// card: against a fake API it starts (the default), optionally with n
// generated books in its library, or against production with a client id you
// supply (--client-id or LITRES_CLIENT_ID). See docs/development.md, "Running
// in the simulator".
import { spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { parseArgs } from 'node:util';

import { CONNECT_PATH, PLACEHOLDER_CLIENT_ID } from '../fake-litres/routes/oauth.mjs';
import { createFakeLitres } from '../fake-litres/server.mjs';
import { PRODUCTION_API, SESSION_FILE, cacheDir, enablePlugins, installPlugin, layout } from './lib.mjs';

const { values } = parseArgs({
  options: {
    production: { type: 'boolean', default: false },
    'client-id': { type: 'string' },
    approve: { type: 'boolean', default: false },
    port: { type: 'string', default: '8787' },
    'generated-books': { type: 'string' },
  },
});

const paths = layout(cacheDir());
if (!existsSync(paths.binary)) {
  console.error('The simulator isn\'t built yet. Run: npm run simulator:setup');
  process.exit(2);
}

const generatedBooks = Number(values['generated-books'] || 0);
if (!Number.isInteger(generatedBooks) || generatedBooks < 0) {
  console.error('--generated-books must be a whole number from 0 up');
  process.exit(2);
}
if (values.production && values['generated-books'] !== undefined) {
  console.error('--generated-books is for the fake API; production has your own library.');
  process.exit(2);
}

let target;
let fake = null;
if (values.production) {
  const clientId = values['client-id'] || process.env.LITRES_CLIENT_ID;
  if (!clientId) {
    console.error('Production needs an OAuth client id that Litres accepts for the device-code grant.');
    console.error('Pass it as --client-id <id> or in LITRES_CLIENT_ID. It is written only to the simulated SD card.');
    process.exit(2);
  }
  target = { name: 'production', api: PRODUCTION_API, clientId };
} else {
  fake = createFakeLitres({ generatedBooks });
  const port = Number(values.port);
  await fake.listen(port, '127.0.0.1');
  target = { name: 'fake', api: fake.baseUrl, clientId: PLACEHOLDER_CLIENT_ID };
}

const sd = paths.sd(target.name);
installPlugin(sd, target);
enablePlugins(sd);
if (fake) {
  // A fresh fake doesn't know the session an earlier run signed in with;
  // give it the stored one, so the reader stays signed in across runs.
  try {
    const { sid } = JSON.parse(readFileSync(path.join(sd, SESSION_FILE), 'utf8'));
    if (typeof sid === 'string' && sid) fake.sessions.issue(fake.state.user, sid);
  } catch {
    // No session stored yet.
  }
}
const logFile = path.join(sd, 'simulator.log');
const log = openSync(logFile, 'w');
const simulator = spawn(paths.binary, [], { cwd: sd, stdio: ['ignore', log, log] });
closeSync(log);

const webPort = process.env.CROSSPOINT_SIM_HTTP_PORT || '8080';
console.log(`Simulator running against ${target.name === 'fake' ? 'the fake API at ' + target.api : 'production'}` +
  (generatedBooks ? `, with ${generatedBooks} generated books` : '') + '.');
console.log('  Keys: arrows move, Return selects, Escape goes back.');
console.log('  The plugin: Down, Down, Return for Plugins, then Return for Litres.');
console.log(`  Web UI: open File Transfer > Create Hotspot, then http://127.0.0.1:${webPort}/plugins`);
console.log(`  SD card: ${path.join(sd, 'fs_')}`);
console.log(`  Log: ${logFile}`);

let poll;
let input;
if (fake) {
  // Prints each new code; approves it now with --approve, or the newest
  // one on Enter.
  const seen = new Set();
  const approve = (userCode) => {
    try {
      fake.oauth.approve(userCode);
      console.log(`Approved ${userCode}.`);
    } catch {
      console.log(`${userCode} can no longer be approved.`);
    }
  };
  poll = setInterval(() => {
    for (const { userCode } of fake.oauth.pending()) {
      if (seen.has(userCode)) continue;
      seen.add(userCode);
      const link = `http://127.0.0.1:${fake.port}${CONNECT_PATH}?code=${userCode}`;
      if (values.approve) {
        console.log(`Sign-in code ${userCode}.`);
        approve(userCode);
      } else {
        console.log(`Sign-in code ${userCode}: press Enter here to approve it, or open ${link}`);
      }
    }
  }, 300);
  input = readline.createInterface({ input: process.stdin });
  input.on('line', () => {
    const newest = fake.oauth.pending().at(-1);
    if (newest) approve(newest.userCode);
    else console.log('No sign-in code is waiting for approval.');
  });
}

const stop = () => simulator.kill();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

simulator.on('exit', async (code) => {
  clearInterval(poll);
  if (input) input.close();
  if (fake) await fake.close();
  if (target.name === 'production' && existsSync(path.join(sd, SESSION_FILE))) {
    console.log('A Litres session may still be stored on the simulated SD card. To end it, sign out on the');
    console.log('plugin\'s card in the simulator\'s web UI, or revoke the device in your Litres account.');
  }
  process.exit(code ?? 0);
});
