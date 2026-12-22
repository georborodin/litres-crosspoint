import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The developer's own Litres session id lives in a file outside the
// repository, readable by its owner only.
export const DEFAULT_SID_FILE = path.join('.config', 'litres-crosspoint', 'sid');

export class SidFileError extends Error {}

// --sid-file, then LITRES_SID_FILE, then ~/.config/litres-crosspoint/sid.
export function sidFilePath({ option, env = process.env, home = os.homedir() } = {}) {
  return path.resolve(option || env.LITRES_SID_FILE || path.join(home, DEFAULT_SID_FILE));
}

function inside(dir, file) {
  const rel = path.relative(dir, file);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

function realpath(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
}

export function missingHelp(file) {
  return [
    `No Litres session file at ${file}.`,
    'Create it with your own session id (it is not echoed and stays out of your shell history):',
    `  mkdir -p ${path.dirname(file)}`,
    `  (umask 077; read -rs sid && printf '%s' "$sid" > ${file})`,
    `  chmod 600 ${file}`,
    'Or point --sid-file or LITRES_SID_FILE at another file outside the repository.',
  ].join('\n');
}

// Reads the session id, refusing a file inside the repository (by its path or
// where it resolves to) and one its group or other users can read or write.
export function readSid(file, { repoRoot }) {
  const roots = [path.resolve(repoRoot), realpath(repoRoot)];
  const candidates = [path.resolve(file), realpath(file)];
  if (roots.some((root) => candidates.some((candidate) => inside(root, candidate)))) {
    throw new SidFileError(`Refusing ${file}: the session file must live outside the repository.`);
  }
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    throw new SidFileError(missingHelp(file));
  }
  if (!stat.isFile()) throw new SidFileError(`Refusing ${file}: it is not a regular file.`);
  if (stat.mode & 0o077) {
    throw new SidFileError(`Refusing ${file}: its group or other users can read or write it. Run: chmod 600 ${file}`);
  }
  const sid = fs.readFileSync(file, 'utf8').trim();
  if (!sid) throw new SidFileError(`${file} is empty.\n` + missingHelp(file));
  return sid;
}
