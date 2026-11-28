import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { contractCheck, fiscalCheck } from '../src/tools/contract-check.js';
import { writeDataContract } from '../src/tools/data-contract.js';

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

  it('id literal numérico del front no falso-positiva contra :id', () => {
    contract([{ method: 'GET', path: '/api/items/42', calledFrom: [] }]);
    route('items', 'get', '/:id');
    expect(contractCheck(dir)).toEqual([]);
  });

  it('roundtrip: writeDataContract emite y contractCheck la valida', () => {
    write(
      'src/lib/api.js',
      "export const list = () => fetch('/api/items');\nexport const one = (id) => fetch(`/api/items/${id}`);\nexport const add = (p) => api.post('/api/items', { name: p });",
    );
    write('server/routes/items.js', "router.get('/', h);\nrouter.get('/:id', h);\nrouter.post('/', h);");
    const c = writeDataContract(dir);
    expect(c.endpoints).toHaveLength(3);
    // el archivo emitido es la spec que el check diff-ea — limpio acá…
    expect(contractCheck(dir)).toEqual([]);
    // …y flaggea si el backend pierde un endpoint
    write('server/routes/items.js', "router.get('/', h);");
    expect(contractCheck(dir)).toHaveLength(2);
  });
});

describe('fiscalCheck', () => {
  it('src sin marcadores fiscales → compliance-missing', () => {
    write('src/App.jsx', 'export default () => <div>hola</div>;');
    const findings = fiscalCheck(dir);
    expect(findings).toHaveLength(1);
    expect(findings[0].kind).toBe('compliance-missing');
  });

  it('footer custom con CUIT → cubierto', () => {
    write('src/components/Footer.jsx', 'export const F = () => <p>CUIT: 30-12345678-9</p>;');
    expect(fiscalCheck(dir)).toEqual([]);
  });

  it('montaje del overlay (FiscalFooter / LEGAL_INFO) → cubierto', () => {
    write('src/components/Footer.jsx', "import { FiscalFooter } from './LegalPages.jsx';");
    write('src/components/LegalPages.jsx', 'export const FiscalFooter = () => null;');
    write('src/legal.config.js', "export const LEGAL_INFO = { cuit: '' };");
    expect(fiscalCheck(dir)).toEqual([]);
  });

  it('overlay copiado pero NUNCA montado → sigue faltando', () => {
    // los archivos propios del overlay no cuentan como evidencia
    write('src/components/LegalPages.jsx', 'export const FiscalFooter = () => null;');
    write('src/legal.config.js', "export const LEGAL_INFO = { cuit: '' };");
    write('src/App.jsx', 'export default () => <div>hola</div>;');
    const findings = fiscalCheck(dir);
    expect(findings).toHaveLength(1);
    expect(findings[0].kind).toBe('compliance-missing');
  });

  it("'circuit' no es marcador de cuit", () => {
    write('src/App.jsx', 'const circuit = []; export default circuit;');
    expect(fiscalCheck(dir)).toHaveLength(1);
  });

  it('sin src/ → sin findings', () => {
    expect(fiscalCheck(dir)).toEqual([]);
  });
});
