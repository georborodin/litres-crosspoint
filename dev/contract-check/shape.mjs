// Reduces a response to its shape: the HTTP status and, for a JSON body, each
// key path with the set of value types found there. Values are dropped here,
// so nothing downstream can print them.

// Object keys that carry data rather than names (ids, hashes, uuids) collapse
// to `*`, so the key paths hold no account data either.
const DYNAMIC_KEY = /^(\d+|[0-9a-f]{16,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

const child = (path, key) => (path ? path + '.' + key : key);

// The path one level up: 'a.b[].c' -> 'a.b[]' -> 'a.b' -> 'a' -> ''.
function parent(path) {
  if (path.endsWith('[]')) return path.slice(0, -2);
  const dot = path.lastIndexOf('.');
  return dot < 0 ? '' : path.slice(0, dot);
}

// Arrays collapse to `path[]`, with the shapes of all their elements merged.
// The body itself is the path ''; a non-JSON body has the type 'empty' or 'text'.
export function extractShape(status, text) {
  const paths = new Map();
  const add = (path, type) => {
    if (!paths.has(path)) paths.set(path, new Set());
    paths.get(path).add(type);
  };
  const walk = (value, path) => {
    const type = typeOf(value);
    add(path, type);
    if (type === 'array') for (const element of value) walk(element, path + '[]');
    else if (type === 'object') {
      for (const [key, inner] of Object.entries(value)) walk(inner, child(path, DYNAMIC_KEY.test(key) ? '*' : key));
    }
  };
  if (text === '') add('', 'empty');
  else {
    let doc;
    try {
      doc = JSON.parse(text);
    } catch {
      add('', 'text');
      return { status, paths };
    }
    walk(doc, '');
  }
  return { status, paths };
}

const nonNull = (types) => [...types].filter((t) => t !== 'null').sort();

// The nearest ancestor (or the path itself) that is only ever null in `shape`:
// below it, that response has no structure to compare with.
function nullAt(shape, path) {
  for (let p = path; ; p = parent(p)) {
    const types = shape.paths.get(p);
    if (types && nonNull(types).length === 0) return p;
    if (p === '') return undefined;
  }
}

// True when the path sits in a list that `shape` has only ever seen empty, so
// that response had no element shape to compare with.
function emptyListAbove(shape, path) {
  for (let p = path; p !== ''; p = parent(p)) {
    if (p.endsWith('[]') && !shape.paths.has(p) && shape.paths.get(p.slice(0, -2))?.has('array')) return true;
  }
  return false;
}

// Compares production's shape with the fake's:
//   - different statuses fail, and the bodies aren't compared;
//   - a key path only the fake has fails, unless it sits below a list that
//     production returned empty: those aren't compared;
//   - a path whose non-null types in the fake aren't all among production's fails;
//   - null on either side is compatible, including everything below it;
//   - key paths only production has are listed for information, except those
//     below a list that the fake returned empty, which are only counted.
export function compareShapes(production, fake) {
  const result = {
    match: true, status: null, fakeOnly: [], conflicts: [], productionOnly: [], notCompared: [], notComparedFake: [], compared: 0,
  };
  if (production.status !== fake.status) {
    result.match = false;
    result.status = { production: production.status, fake: fake.status };
    return result;
  }
  for (const [path, types] of fake.paths) {
    const productionTypes = production.paths.get(path);
    if (!productionTypes) {
      if (nullAt(production, path) !== undefined) continue;
      (emptyListAbove(production, path) ? result.notCompared : result.fakeOnly).push({ path, types: nonNullOrNull(types) });
      continue;
    }
    result.compared++;
    const p = nonNull(productionTypes);
    const f = nonNull(types);
    if (p.length && f.length && f.some((t) => !p.includes(t))) result.conflicts.push({ path, production: p, fake: f });
  }
  for (const [path, types] of production.paths) {
    if (fake.paths.has(path) || nullAt(fake, path) !== undefined) continue;
    (emptyListAbove(fake, path) ? result.notComparedFake : result.productionOnly).push({ path, types: nonNullOrNull(types) });
  }
  result.match = result.fakeOnly.length === 0 && result.conflicts.length === 0;
  return result;
}

function nonNullOrNull(types) {
  const list = nonNull(types);
  return list.length ? list : ['null'];
}
