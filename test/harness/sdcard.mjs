// An in-memory SD card: absolute paths to Buffers. Directories exist
// implicitly wherever a file sits below them, or explicitly after mkdir.
export function createSdCard(files = {}) {
  const store = new Map();
  const dirs = new Set(['/']);

  const card = {
    files: store,
    mkdir(path) {
      const parts = path.split('/').filter(Boolean);
      for (let i = 1; i <= parts.length; i++) dirs.add('/' + parts.slice(0, i).join('/'));
    },
    write(path, data) {
      const slash = path.lastIndexOf('/');
      if (slash > 0) card.mkdir(path.slice(0, slash));
      store.set(path, Buffer.from(data));
    },
    append(path, data) {
      store.set(path, Buffer.concat([store.get(path) || Buffer.alloc(0), Buffer.from(data)]));
    },
    read(path) {
      return store.get(path);
    },
    readText(path) {
      const data = store.get(path);
      return data === undefined ? undefined : data.toString('utf8');
    },
    exists(path) {
      return store.has(path) || dirs.has(path);
    },
    isDirectory(path) {
      return dirs.has(path);
    },
    remove(path) {
      store.delete(path);
    },
    // An empty directory; the caller checks that it is empty.
    rmdir(path) {
      dirs.delete(path);
    },
    rename(from, to) {
      card.write(to, store.get(from));
      store.delete(from);
    },
    // Direct children of a directory, files and directories alike.
    list(dir) {
      const prefix = dir === '/' ? '/' : dir.replace(/\/+$/, '') + '/';
      const out = new Map();
      for (const path of [...store.keys(), ...dirs]) {
        if (!path.startsWith(prefix) || path === prefix) continue;
        const rest = path.slice(prefix.length);
        const name = rest.split('/')[0];
        const isDirectory = rest.includes('/') || dirs.has(prefix + name);
        if (!out.has(name) || isDirectory) out.set(name, { name, isDirectory, path: prefix + name });
      }
      return [...out.values()];
    },
  };
  for (const [path, data] of Object.entries(files)) card.write(path, data);
  return card;
}
