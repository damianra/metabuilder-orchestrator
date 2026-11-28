import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contractCheck } from '../src/tools/contract-check.js';

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mb-contract-check-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const write = (rel, content) => {
  mkdirSync(join(dir, rel.split('/').slice(0, -1).join('/')), { recursive: true });
  writeFileSync(join(dir, rel), content);
};

const contract = (endpoints) =>
  write('data-contract.json', JSON.stringify({ version: 1, endpoints }));

// Surface express-style: server/routes/<mount>.js con router.<m>('<p>')
const route = (mount, method, path) =>
  write(`server/routes/${mount}.js`, `router.${method}('${path}', h);`);

describe('contractCheck', () => {
  it('sin contrato ni calls del front → sin findings', () => {
    expect(contractCheck(dir)).toEqual([]);
  });

  it('normaliza :param del front contra :id/:slug del backend (no falso positivo)', () => {
    contract([
      { method: 'GET', path: '/api/products/:param', calledFrom: ['src/x.jsx'] },
      { method: 'POST', path: '/api/orders', calledFrom: ['src/x.jsx'] },
    ]);
    route('products', 'get', '/:id');
    route('orders', 'post', '/');
    expect(contractCheck(dir)).toEqual([]);
  });

  it('endpoint del contrato no implementado → contract-missing', () => {
    contract([
      { method: 'GET', path: '/api/products', calledFrom: ['src/pages/List.jsx'] },
      { method: 'DELETE', path: '/api/products/:param', calledFrom: ['src/pages/List.jsx'] },
    ]);
    route('products', 'get', '/');
    const findings = contractCheck(dir);
    expect(findings).toEqual([
      {
        kind: 'contract-missing',
        file: 'src/pages/List.jsx',
        line: 0,
        detail: 'DELETE /api/products/:param',
      },
    ]);
  });

  it('mismo path pero método distinto → flaggea', () => {
    contract([{ method: 'POST', path: '/api/products', calledFrom: [] }]);
    route('products', 'get', '/');
    const findings = contractCheck(dir);
    expect(findings).toHaveLength(1);
    expect(findings[0].detail).toBe('POST /api/products');
  });

  it('sin data-contract.json re-escanea el front (rescan fallback)', () => {
    write('src/lib/api.js', "export const list = () => fetch('/api/items');");
    route('items', 'get', '/');
    expect(contractCheck(dir)).toEqual([]);
    // y con surface vacía flaggea lo que el front llama
    rmSync(join(dir, 'server'), { recursive: true, force: true });
    const findings = contractCheck(dir);
    expect(findings).toHaveLength(1);
    expect(findings[0].kind).toBe('contract-missing');
  });

  it('rescan:false sin archivo → sin findings', () => {
    write('src/lib/api.js', "export const list = () => fetch('/api/items');");
    expect(contractCheck(dir, { rescan: false })).toEqual([]);
  });

  it('surface pasada por el caller se usa (kind irrelevante)', () => {
    contract([{ method: 'GET', path: '/api/x/:param', calledFrom: [] }]);
    expect(contractCheck(dir, { surface: [{ method: 'GET', path: '/api/x/:slug' }] })).toEqual([]);
  });
});
