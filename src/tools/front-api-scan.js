import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// Scanner del contrato front→API: el frontend ya declara qué backend
// espera — sus llamadas fetch/api son la spec. Determinístico (regex,
// cero tokens): alimenta `{{frontContract}}` en --extend y emite
// `data-contract.json` (vía buildContract) en archive/save/finalize.
// Best-effort declarado en el contrato: `sends` solo ve bodies de
// objeto literal (`JSON.stringify(formData)` → [] — el backend
// implementa el body del dominio completo de todas formas) y
// `consumes[].type` es un hint por uso (`.map(`→array,
// `.toFixed`→number), no un schema formal.
const SKIP = new Set(['node_modules', 'dist', 'out', 'build', '.next', '.venv']);
const EXT = /\.(jsx?|tsx?)$/;
// Cliente único por convención (AGENTS.md de las apps) — se procesa
// primero para que sus llamadas encabecen la lista de endpoints.
const PRIMARY = 'src/lib/api.js';

const walk = (dir, base, out = []) => {
  for (const f of readdirSync(dir).sort()) {
    const p = join(dir, f);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue; // symlink roto o permiso — no tumbar el planner por eso
    }
    if (st.isDirectory()) {
      if (!SKIP.has(f) && !f.startsWith('.')) walk(p, base, out);
    } else if (EXT.test(f)) {
      out.push(relative(base, p));
    }
  }
  return out;
};

const normalizePath = (p) => p.split('?')[0].replace(/\$\{[^}]+\}/g, ':param');

// Keys del query string: `/api/x?category=${c}&limit=20` →
// ['category','limit']. Params enteros dinámicos (`?${q}`) no matchean
// el regex de key y se descartan — no hay forma honesta de saberlos.
const queryKeys = (rawUrl) => {
  const qs = rawUrl.split('?')[1];
  if (!qs) return [];
  return [
    ...new Set(
      qs
        .split('&')
        .map((p) => p.split('=')[0].trim())
        .filter((k) => /^[A-Za-z_][\w-]*$/.test(k)),
    ),
  ];
};

// Keys top-level de un objeto literal en `braceIdx` (src[braceIdx]
// === '{'): `{items, customerEmail, addr: {…}}` →
// ['items','customerEmail','addr']. Spreads y valores computados se
// descartan — best-effort.
function objectKeysAt(src, braceIdx) {
  if (src[braceIdx] !== '{') return [];
  let depth = 0;
  let end = -1;
  for (let i = braceIdx; i < src.length && i < braceIdx + 2000; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end < 0) return [];
  const inner = src.slice(braceIdx + 1, end);
  const keys = [];
  let d = 0;
  let cur = '';
  const flush = () => {
    const piece = cur.trim();
    cur = '';
    if (!piece || piece.startsWith('...')) return;
    const m = piece.match(/^([A-Za-z_$][\w$]*)\s*:/);
    if (m) keys.push(m[1]);
    else if (/^[A-Za-z_$][\w$]*$/.test(piece)) keys.push(piece);
  };
  for (const c of inner) {
    if (c === '{') d++;
    else if (c === '}') d--;
    if (c === ',' && d === 0) flush();
    else cur += c;
  }
  flush();
  return keys;
}

// `sends`: keys del body del call. fetch: solo `JSON.stringify({…})`
// (el literal de opciones `{method, body}` NO es body — no se mira).
// api.*: el segundo arg literal `api.post(path, {…})` también es body.
function sendsAfter(tail, { apiCall = false } = {}) {
  const si = tail.search(/JSON\.stringify\s*\(/);
  if (si >= 0) {
    const open = tail.indexOf('(', si);
    const rel = tail.slice(open + 1).search(/\S/);
    const bi = rel >= 0 ? open + 1 + rel : -1;
    return bi >= 0 && tail[bi] === '{' ? objectKeysAt(tail, bi) : [];
  }
  if (apiCall) {
    const comma = tail.search(/,\s*\{/);
    if (comma >= 0) return objectKeysAt(tail, tail.indexOf('{', comma));
  }
  return [];
}

// Campos que el front consume de la respuesta: tras el call, un acceso
// `x.campo` / `x?.campo` indica la shape esperada. Heurística con
// ruido filtrado — no es AST, alcanza para que el backend extienda el
// DTO correcto.
const FIELD_NOISE = new Set([
  'data', 'json', 'then', 'map', 'filter', 'forEach', 'length', 'ok',
  'status', 'statusText', 'message', 'error', 'push', 'slice', 'find',
  'findIndex', 'includes', 'indexOf', 'toUpperCase', 'toLowerCase',
  'toFixed', 'toString', 'join', 'split', 'trim', 'reduce', 'some',
  'every', 'keys', 'values', 'entries', 'has', 'get', 'set', 'catch',
  'finally', 'sort', 'reverse', 'concat', 'flatMap', 'flat', 'fill',
  'preventDefault', 'stopPropagation', 'target', 'value', 'checked',
  'name', 'id', 'key', 'type', 'href', 'src', 'alt', 'className',
  'style', 'children', 'props', 'state', 'setState', 'current',
  // Métodos HTTP del cliente y serialización — la ventana post-call
  // también ve `api.post(` hermanos y `JSON.stringify(` del call-site.
  'post', 'put', 'patch', 'delete', 'request', 'stringify', 'parse',
  'headers', 'body', 'method', 'url', 'options', 'params', 'query',
  'isArray', 'from', 'assign',
]);
// Métodos que tipan el campo sobre el que se llaman — solo los
// inequívocos (slice/includes/at... son ambiguos array|string).
const ARRAY_HIT =
  /^(?:map|filter|forEach|flatMap|find|findIndex|some|every|reduce|join|concat|length)$/;
const NUMBER_HIT = /^(?:toFixed|toPrecision)$/;
const STRING_HIT =
  /^(?:toUpperCase|toLowerCase|trim|trimStart|trimEnd|replace|replaceAll|split|startsWith|endsWith|charAt|padStart|padEnd)$/;

const typeOfField = (window, name) => {
  const m = window.match(new RegExp(`\\b${name}\\s*\\??\\.\\s*(\\w+)`));
  const t = m?.[1];
  if (t) {
    if (ARRAY_HIT.test(t)) return 'array';
    if (NUMBER_HIT.test(t)) return 'number';
    if (STRING_HIT.test(t)) return 'string';
  } else if (new RegExp(`\\b${name}[?.]*\\[`).test(window)) {
    // Acceso por índice: items[0] / items?.[0] → array.
    return 'array';
  }
  // Coerciones sobre el campo: String(x.f), Number(x.f), Array.isArray(x.f).
  const coerced = `\\s*\\(\\s*(?:\\w+\\.)?${name}\\b`;
  if (new RegExp(`\\bString${coerced}`).test(window)) return 'string';
  if (new RegExp(`\\bNumber${coerced}`).test(window)) return 'number';
  if (new RegExp(`\\bArray\\.isArray${coerced}`).test(window)) return 'array';
  return 'unknown';
};

function consumesAfter(src, index) {
  const window = src.slice(index, index + 700);
  const names = new Set();
  for (const m of window.matchAll(/\b\w+[?]?\.(\w+)/g)) {
    if (!FIELD_NOISE.has(m[1]) && m[1].length > 2) names.add(m[1]);
  }
  return [...names].slice(0, 12).map((name) => ({
    name,
    type: typeOfField(window, name),
  }));
}

const mergeConsumes = (base, extra) => {
  const byName = new Map(base.map((c) => [c.name, c]));
  for (const c of extra) {
    const ex = byName.get(c.name);
    if (!ex) byName.set(c.name, c);
    else if (ex.type === 'unknown' && c.type !== 'unknown') ex.type = c.type;
  }
  return [...byName.values()];
};

function push(out, seen, method, path, file, { sends = [], consumes = [], query = [] } = {}) {
  const key = `${method} ${path}`;
  if (seen.has(key)) {
    const entry = out.find((e) => e.method === method && e.path === path);
    if (entry) {
      entry.calledFrom = [...new Set([...entry.calledFrom, file])];
      entry.sends = [...new Set([...entry.sends, ...sends])];
      entry.query = [...new Set([...entry.query, ...query])];
      entry.consumes = mergeConsumes(entry.consumes, consumes);
    }
    return;
  }
  seen.add(key);
  out.push({
    method,
    path,
    query: [...new Set(query)],
    calledFrom: [file],
    sends: [...new Set(sends)],
    consumes: mergeConsumes([], consumes),
  });
}

// El call completo (parens balanceados): `fetch('/api/x', {body:
// JSON.stringify({phone: String(phone)})})` — cortar en el primer
// `)` trunca el literal si el body tiene llamadas anidadas.
const tailOf = (src, m) => {
  const open = src.indexOf('(', m.index);
  if (open < 0) return src.slice(m.index, m.index + 300);
  let depth = 0;
  let end = -1;
  for (let i = open; i < src.length && i < open + 2000; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  return src.slice(m.index, end > 0 ? end : open + 300);
};

/**
 * Extrae los endpoints que el front llama: fetch('/api/x'[, opts]),
 * api.get|post|...('/api/x'), axios-style .get('/api/x').
 * Parametrizados quedan `/api/x/:param` colapsando ${vars}.
 * `src/lib/api.js` se procesa primero (cliente único por convención).
 * @returns [{method, path, query[], calledFrom[], sends[], consumes[{name,type}]}]
 */
export function frontApiScan(dir) {
  const srcRoot = join(dir, 'src');
  if (!existsSync(srcRoot)) return [];
  const out = [];
  const seen = new Set();
  const files = walk(srcRoot, dir).sort((a, b) =>
    a === PRIMARY ? -1 : b === PRIMARY ? 1 : 0,
  );
  for (const rel of files) {
    let src;
    try {
      src = readFileSync(join(dir, rel), 'utf8');
    } catch {
      continue;
    }
    // fetch('/api/...'[, opts]) — el method se busca dentro del propio
    // call (segundo arg); el body literal → sends.
    for (const m of src.matchAll(/fetch\(\s*['"`](\/api\/[^'"`]*)['"`]/g)) {
      const tail = tailOf(src, m);
      const method = tail.match(/method:\s*['"`](\w+)['"`]/)?.[1]?.toUpperCase() ?? 'GET';
      push(out, seen, method, normalizePath(m[1]), rel, {
        query: queryKeys(m[1]),
        sends: sendsAfter(tail),
        consumes: consumesAfter(src, m.index + m[0].length),
      });
    }
    // api.<method>('/api/...'[, {body}]) — cliente lib/api.js
    for (const m of src.matchAll(
      /\b(?:api|client|http)\.(get|post|put|patch|delete)\s*\(\s*['"`](\/api\/[^'"`]*)['"`]/g,
    )) {
      const tail = tailOf(src, m);
      const method = m[1].toUpperCase();
      push(out, seen, method, normalizePath(m[2]), rel, {
        query: queryKeys(m[2]),
        // En GET el segundo arg literal es config (axios `{params:{q}}`),
        // no body — solo POST/PUT/PATCH/DELETE lo tratan como sends.
        sends: sendsAfter(tail, { apiCall: method !== 'GET' }),
        consumes: consumesAfter(src, m.index + m[0].length),
      });
    }
  }
  return out;
}

/**
 * El contrato como documento persistible (`data-contract.json`).
 * `_note` declara la honestidad de la spec — es inferida, no formal.
 * Los consumidores deciden si persistir un endpoints:[] vacío.
 */
export function buildContract(dir, { stack = 'vite-react', generatedAt = null } = {}) {
  return {
    version: 1,
    generatedAt: generatedAt ?? new Date().toISOString(),
    _note:
      'Spec inferida por escaneo estático del front (best-effort): ' +
      'sends solo ve bodies literales; consumes[].type son hints por uso; ' +
      'no es un schema formal.',
    frontend: { stack },
    endpoints: frontApiScan(dir),
  };
}
