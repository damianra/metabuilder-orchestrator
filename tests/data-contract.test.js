import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CONTRACT_JSON,
  CONTRACT_MD,
  contractMarkdown,
  writeDataContract,
} from '../src/tools/data-contract.js';
import { buildContract } from '../src/tools/front-api-scan.js';

const app = (files) => {
  const dir = mkdtempSync(join(tmpdir(), 'mb-dc-'));
  for (const [p, content] of Object.entries(files)) {
    const full = join(dir, p);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  return dir;
};

describe('contractMarkdown', () => {
  it('tabla humana por endpoint con query/sends/consumes/origen', () => {
    const c = buildContract(
      app({
        'src/a.jsx': `fetch('/api/products?category=x').then(r=>r.json()).then(d => d.items.map(i=>i));`,
        'src/b.jsx': `fetch('/api/orders', { method: 'POST', body: JSON.stringify({ items }) });`,
      }),
      { generatedAt: 'T' },
    );
    const md = contractMarkdown(c);
    expect(md).toContain('# Contrato de datos');
    expect(md).toContain('best-effort');
    expect(md).toContain('| POST | `/api/orders`');
    expect(md).toContain('items');
    expect(md).toContain('src/b.jsx');
    expect(md).toContain('category');
  });

  it('sin endpoints → nota honesta', () => {
    const md = contractMarkdown(buildContract(app({ 'src/a.jsx': 'const x=1;' })));
    expect(md).toContain('no declara llamadas');
  });
});

describe('writeDataContract', () => {
  it('escribe json + md cuando hay endpoints', () => {
    const dir = app({ 'src/a.jsx': `fetch('/api/x');` });
    const c = writeDataContract(dir);
    expect(c.endpoints).toHaveLength(1);
    const json = JSON.parse(readFileSync(join(dir, CONTRACT_JSON), 'utf8'));
    expect(json.version).toBe(1);
    expect(json.endpoints[0].path).toBe('/api/x');
    expect(readFileSync(join(dir, CONTRACT_MD), 'utf8')).toContain('/api/x');
  });

  it('sin endpoints → null y no escribe archivos', () => {
    const dir = app({ 'src/a.jsx': 'const x = 1;' });
    expect(writeDataContract(dir)).toBeNull();
    expect(existsSync(join(dir, CONTRACT_JSON))).toBe(false);
    expect(existsSync(join(dir, CONTRACT_MD))).toBe(false);
  });

  it('scanDir separado: escanea subdir, escribe en raíz', () => {
    const dir = app({ 'workspace/src/a.jsx': `fetch('/api/x');` });
    const c = writeDataContract(dir, { scanDir: join(dir, 'workspace') });
    expect(c.endpoints).toHaveLength(1);
    expect(existsSync(join(dir, CONTRACT_JSON))).toBe(true);
    expect(existsSync(join(dir, 'workspace', CONTRACT_JSON))).toBe(false);
  });

  it('re-derivación con 0 endpoints limpia el artefacto stale', () => {
    const dir = app({ 'src/a.jsx': `fetch('/api/x');` });
    writeDataContract(dir);
    writeFileSync(join(dir, 'src/a.jsx'), 'const x = 1;');
    expect(writeDataContract(dir)).toBeNull();
    expect(existsSync(join(dir, CONTRACT_JSON))).toBe(false);
    expect(existsSync(join(dir, CONTRACT_MD))).toBe(false);
  });
});
