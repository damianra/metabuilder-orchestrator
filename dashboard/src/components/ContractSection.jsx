import { useState } from 'react';
import { Clipboard, ClipboardCheck, Download, FileJson } from 'lucide-react';

// Sección "Contrato de datos" — renderiza data-contract.json (v16) en
// LibraryDetail y ProjectDetail. Spec inferida por escaneo estático
// del front (best-effort: sends solo ve bodies literales, tipos son
// hints por uso) — el componente lo declara, no lo esconde.

const METHOD_STYLE = {
  GET: 'bg-emerald-500/15 text-emerald-300',
  POST: 'bg-accent-500/20 text-accent-300',
  PUT: 'bg-amber-500/15 text-amber-300',
  PATCH: 'bg-amber-500/15 text-amber-300',
  DELETE: 'bg-red-500/15 text-red-300',
};

const methodBadge = (m) =>
  `w-16 shrink-0 rounded px-1.5 py-0.5 text-center text-xs font-semibold ${METHOD_STYLE[m] ?? 'bg-slate-700/40 text-slate-300'}`;

const fieldList = (fields) =>
  (fields ?? []).map((f) => (typeof f === 'string' ? f : `${f.name}${f.type && f.type !== 'unknown' ? `: ${f.type}` : ''}`)).join(', ');

// OpenAPI YAML al vuelo — paths + params genéricos desde el contrato.
// info.description declara que es spec inferida (nunca schema formal).
export const openapiYaml = (c) => {
  const q = (s) => JSON.stringify(String(s));
  const out = [
    'openapi: 3.0.3',
    'info:',
    `  title: ${q('data-contract (inferido)')}`,
    `  version: ${q(c.version ?? 1)}`,
    '  description: >-',
    '    Spec inferida por escaneo estático del frontend (best-effort):',
    '    los tipos son hints por uso, no un schema formal.',
    'paths:',
  ];
  for (const e of c.endpoints ?? []) {
    const oasPath = e.path.replace(/:([^/]+)/g, '{$1}');
    out.push(`  ${q(oasPath)}:`);
    out.push(`    ${e.method.toLowerCase()}:`);
    const params = [
      ...[...e.path.matchAll(/:([^/]+)/g)].map((m) => ({ name: m[1], in: 'path' })),
      ...(e.query ?? []).map((name) => ({ name, in: 'query' })),
    ];
    if (params.length) {
      out.push('      parameters:');
      for (const p of params) {
        out.push(`        - name: ${q(p.name)}`);
        out.push(`          in: ${p.in}`);
        out.push(`          required: ${p.in === 'path'}`);
        out.push('          schema: { type: string }');
      }
    }
    if (e.sends?.length && !['GET', 'DELETE'].includes(e.method)) {
      out.push('      requestBody:');
      out.push('        content:');
      out.push('          application/json:');
      out.push('            schema:');
      out.push('              type: object');
      out.push('              properties:');
      for (const s of e.sends) out.push(`                ${q(s)}: { type: string }`);
    }
    out.push('      responses:');
    if (e.consumes?.length) {
      out.push("        '200':");
      out.push('          description: OK');
      out.push('          content:');
      out.push('            application/json:');
      out.push('              schema:');
      out.push('                type: object');
      out.push('                properties:');
      for (const f of e.consumes) {
        if (f.type === 'array') {
          out.push(`                  ${q(f.name)}:`);
          out.push('                    type: array');
          out.push('                    items: { type: string }');
        } else {
          const t = ['string', 'number', 'boolean'].includes(f.type) ? f.type : 'string';
          out.push(`                  ${q(f.name)}: { type: ${t} }`);
        }
      }
    } else {
      out.push("        '200': { description: OK }");
    }
  }
  return out.join('\n') + '\n';
};

export default function ContractSection({ contract, slug = 'data-contract' }) {
  const [copied, setCopied] = useState(false);
  if (!contract?.endpoints?.length) return null;

  const copyJson = async () => {
    await navigator.clipboard.writeText(JSON.stringify(contract, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const exportOpenApi = () => {
    const blob = new Blob([openapiYaml(contract)], { type: 'text/yaml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.openapi.yaml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mt-4 rounded-lg bg-slate-950 p-3 ring-1 ring-accent-500/30">
      <h3 className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
        <FileJson size={13} /> Contrato de datos
        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] normal-case text-slate-400">
          spec inferida por escaneo estático
        </span>
        <span className="ml-auto flex gap-1.5 normal-case">
          <button
            onClick={copyJson}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-slate-300 ring-1 ring-slate-500/50 hover:bg-slate-800"
          >
            {copied ? <ClipboardCheck size={11} className="text-emerald-400" /> : <Clipboard size={11} />}
            {copied ? '¡copiado!' : 'copiar JSON'}
          </button>
          <button
            onClick={exportOpenApi}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-accent-300 ring-1 ring-accent-400/50 hover:bg-accent-500/10"
          >
            <Download size={11} /> exportar OpenAPI
          </button>
        </span>
      </h3>
      {contract._note && <p className="mt-1 text-[11px] italic text-slate-500">{contract._note}</p>}
      <ul className="mt-2 space-y-1.5 text-sm">
        {contract.endpoints.map((e, i) => (
          <li key={i} className="flex flex-wrap items-baseline gap-2">
            <span className={methodBadge(e.method)}>{e.method}</span>
            <code className="text-slate-300">{e.path}</code>
            {e.query?.length > 0 && (
              <span className="text-[11px] text-slate-500">?{e.query.join(', ')}</span>
            )}
            {e.sends?.length > 0 && (
              <span className="text-[11px] text-slate-500">→ {e.sends.join(', ')}</span>
            )}
            {e.consumes?.length > 0 && (
              <span className="text-[11px] text-slate-400">← {fieldList(e.consumes)}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
