import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { apiSurfaceFor } from './api-surface.js';
import { frontApiScan } from './front-api-scan.js';

// Diff del contrato front→API contra la surface real del backend
// (v16 #10): los endpoints que el front llama y el backend no
// implementa → findings `contract-missing` para el nodo review
// (mismo formato warn-only que uiActionScan).
// Normalización obligatoria: el front emite `:param` genérico;
// Express/Nest registran `:id`/`:slug`, FastAPI `{id}` — se colapsa
// cualquier segmento dinámico a `{param}` antes de comparar, si no
// TODO endpoint parametrizado sería falso positivo. Campos NO se
// comparan estáticamente (la respuesta la verifica el reviewer agente).
const norm = (p) =>
  p
    .replace(/<[^>]+>|\{[^}]+\}|:[^/]+/g, '{param}')
    .replace(/\/\d+(?=\/|$)/g, '/{param}')
    .replace(/\/[0-9a-f-]{8,}(?=\/|$)/gi, '/{param}')
    .replace(/\/$/, '');

const readContract = (dir) => {
  try {
    return JSON.parse(readFileSync(join(dir, 'data-contract.json'), 'utf8'))?.endpoints ?? null;
  } catch {
    return null;
  }
};

/**
 * Diff contrato vs surface del backend.
 * - Spec: `data-contract.json` si existe; si no, re-scan en vivo del
 *   front (apps viejas sin el artefacto — misma fuente de verdad).
 * - `surface`: [{method,path}] ya calculada por el caller (opcional);
 *   si no se pasa se deriva con `apiSurfaceFor(dir, {kind})`.
 * - Devuelve [{kind:'contract-missing', file, line, detail}] — sin throws.
 */
export function contractCheck(dir, { surface = null, kind = 'express-routes', rescan = true } = {}) {
  let endpoints = readContract(dir);
  if (!endpoints && rescan) endpoints = frontApiScan(dir);
  if (!endpoints?.length) return [];

  const entries = surface ?? apiSurfaceFor(dir, { kind });
  const served = new Set(entries.map((e) => `${e.method} ${norm(e.path)}`));

  return endpoints
    .filter((e) => !served.has(`${e.method} ${norm(e.path)}`))
    .map((e) => ({
      kind: 'contract-missing',
      file: (e.calledFrom ?? [])[0] ?? 'data-contract.json',
      line: 0,
      detail: `${e.method} ${e.path}`,
    }));
}

// ---- Marcadores fiscales (v16 #11) ----
// Solo corre cuando el perfil 'fiscal' aplica (lo decide el caller
// via complianceFor). Busca evidencia de que el footer/páginas
// fiscales se MONTARON: 'cuit' (footer custom), 'arrepentimiento',
// o uso de los componentes del overlay ('FiscalFooter', 'LEGAL_INFO').
// Los archivos propios del overlay no cuentan: existen aunque el
// agente nunca los integre. \b en 'cuit' — 'circuit'/'biscuit' no
// son marcadores.
const SKIP = new Set(['node_modules', 'dist', 'out', 'build', '.next', '.venv', 'coverage']);
const EXT = /\.(jsx?|tsx?)$/;
const OVERLAY_OWN = /(?:^|[/\\])(?:legal\.config\.js|LegalPages\.jsx)$/;
const FISCAL_MARKER_RE = /\bcuit\b|arrepentimiento|fiscalfooter|legal_info/i;

export function fiscalCheck(dir) {
  const srcDir = join(dir, 'src');
  if (!existsSync(srcDir)) return [];
  const stack = [srcDir];
  while (stack.length) {
    const d = stack.pop();
    let ents;
    try {
      ents = readdirSync(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of ents) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        if (!SKIP.has(e.name) && !e.name.startsWith('.')) stack.push(p);
      } else if (EXT.test(e.name) && !OVERLAY_OWN.test(p)) {
        try {
          if (FISCAL_MARKER_RE.test(readFileSync(p, 'utf8'))) return [];
        } catch {
          // archivo ilegible — no cuenta como marcador
        }
      }
    }
  }
  return [
    {
      kind: 'compliance-missing',
      file: 'src/',
      line: 0,
      detail:
        'perfil fiscal activo sin marcadores — falta footer con CUIT, arrepentimiento o montaje de FiscalFooter/LEGAL_INFO',
    },
  ];
}
