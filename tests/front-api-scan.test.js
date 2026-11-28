import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildContract, frontApiScan } from '../src/tools/front-api-scan.js';

const app = (files) => {
  const dir = mkdtempSync(join(tmpdir(), 'mb-fas-'));
  for (const [p, content] of Object.entries(files)) {
    const full = join(dir, p);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  return dir;
};

describe('frontApiScan', () => {
  it('extrae fetch GET/POST y api.* de src/', () => {
    const dir = app({
      'src/App.jsx': `fetch('/api/gastos');
fetch('/api/gastos', { method: 'POST' });
api.delete('/api/gastos/' + id);`,
      'src/lib/api.js': `const api = { get: (p) => fetch(p) }; api.get('/api/health');`,
    });
    const eps = frontApiScan(dir);
    const paths = eps.map((e) => `${e.method} ${e.path}`);
    expect(paths).toContain('GET /api/gastos');
    expect(paths).toContain('GET /api/health');
  });

  it('colapsa template params y dedupes', () => {
    const dir = app({
      'src/x.jsx': `fetch(\`/api/gastos/\${id}\`); fetch('/api/gastos/1');`,
    });
    expect(frontApiScan(dir).some((e) => e.path === '/api/gastos/:param')).toBe(true);
  });

  it('sin src/ o sin llamadas → []', () => {
    expect(frontApiScan(app({ 'README.md': 'x' }))).toEqual([]);
    expect(frontApiScan(app({ 'src/a.jsx': 'const x = 1;' }))).toEqual([]);
  });

  it('captura keys del query string (y descarta dinámicas)', () => {
    const dir = app({
      'src/a.jsx': "fetch('/api/products?category=${cat}&limit=20&${dyn}');",
    });
    const e = frontApiScan(dir).find((x) => x.path === '/api/products');
    expect(e.query).toEqual(['category', 'limit']);
  });

  it('sends: keys de body literal; variable → []', () => {
    const dir = app({
      'src/a.jsx': `fetch('/api/orders', { method: 'POST', body: JSON.stringify({ items, customerEmail, addr: { calle } }) });
fetch('/api/leads', { method: 'POST', body: JSON.stringify(formData) });`,
    });
    const orders = frontApiScan(dir).find((e) => e.path === '/api/orders');
    expect(orders.sends).toEqual(['items', 'customerEmail', 'addr']);
    expect(frontApiScan(dir).find((e) => e.path === '/api/leads').sends).toEqual([]);
  });

  it('sends: bodies con llamadas anidadas no se truncan', () => {
    const dir = app({
      'src/a.jsx': `fetch('/api/orders', { method: 'POST', body: JSON.stringify({ items, total: Number(total), phone: String(phone) }) });`,
    });
    expect(frontApiScan(dir)[0].sends).toEqual(['items', 'total', 'phone']);
  });

  it('api.get con config axios ({params:{q}}) no cuenta como body', () => {
    const dir = app({
      'src/lib/api.js': `api.get('/api/search', { params: { q } });`,
    });
    expect(frontApiScan(dir)[0].sends).toEqual([]);
  });

  it('sends: segundo arg literal de api.post es body', () => {
    const dir = app({
      'src/lib/api.js': `api.post('/api/orders', { items, total });`,
    });
    const e = frontApiScan(dir)[0];
    expect(e.sends).toEqual(['items', 'total']);
  });

  it('consumes: type-hints por uso (array/number/string/unknown)', () => {
    const dir = app({
      'src/a.jsx': `fetch('/api/products').then(r => r.json()).then(d => {
  d.products.map(p => p);
  d.total.toFixed(2);
  d.nombre.toUpperCase();
  d.extra.foo;
});`,
    });
    const c = Object.fromEntries(
      frontApiScan(dir)[0].consumes.map((x) => [x.name, x.type]),
    );
    expect(c.products).toBe('array');
    expect(c.total).toBe('number');
    expect(c.nombre).toBe('string');
    expect(c.extra).toBe('unknown');
  });

  it('dedup mergea calledFrom/sends/consumes entre call-sites', () => {
    const dir = app({
      'src/a.jsx': `fetch('/api/g').then(r => r.json()).then(d => d.alpha);`,
      'src/b.jsx': `fetch('/api/g').then(r => r.json()).then(d => d.beta);`,
    });
    const e = frontApiScan(dir).find((x) => x.path === '/api/g');
    expect(e.calledFrom).toEqual(['src/a.jsx', 'src/b.jsx']);
    expect(e.consumes.map((c) => c.name)).toEqual(['alpha', 'beta']);
  });

  it('sin ruido del call-site: api.<método> y JSON.stringify no son consumes', () => {
    const dir = app({
      'src/lib/api.js': `api.get('/api/orders');
api.post('/api/orders', { items });
api.delete('/api/orders');`,
    });
    const all = frontApiScan(dir);
    expect(all.every((e) => e.consumes.every((c) => !['post', 'put', 'patch', 'delete', 'stringify'].includes(c.name)))).toBe(true);
  });

  it('type-hints por coerción: String()/Number()/Array.isArray()', () => {
    const dir = app({
      'src/a.jsx': `fetch('/api/x').then(r => r.json()).then(d => {
  String(d.slug);
  Number(d.precio);
  Array.isArray(d.items);
});`,
    });
    const c = Object.fromEntries(frontApiScan(dir)[0].consumes.map((x) => [x.name, x.type]));
    expect(c.slug).toBe('string');
    expect(c.precio).toBe('number');
    expect(c.items).toBe('array');
  });

  it('src/lib/api.js encabeza la lista', () => {
    const dir = app({
      'src/zzz.jsx': `fetch('/api/zzz');`,
      'src/lib/api.js': `api.get('/api/health');`,
    });
    expect(frontApiScan(dir)[0].path).toBe('/api/health');
  });
});

describe('buildContract', () => {
  it('envuelve el scan en el documento versionado', () => {
    const dir = app({ 'src/a.jsx': `fetch('/api/x');` });
    const c = buildContract(dir, { stack: 'vite-react', generatedAt: 'T' });
    expect(c.version).toBe(1);
    expect(c.generatedAt).toBe('T');
    expect(c._note).toContain('best-effort');
    expect(c.frontend).toEqual({ stack: 'vite-react' });
    expect(c.endpoints[0].path).toBe('/api/x');
    expect(c.endpoints[0].calledFrom).toEqual(['src/a.jsx']);
  });

  it('sin endpoints → endpoints: []', () => {
    expect(buildContract(app({ 'src/a.jsx': 'const x = 1;' })).endpoints).toEqual([]);
  });
});
