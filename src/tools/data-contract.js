import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildContract } from './front-api-scan.js';

// Emisión del contrato front→API como artefacto persistible:
// `data-contract.json` (máquina — spec que consume --extend, el
// dashboard y contract-check) + `data-contract.md` (humano — la doc
// de "objetos que el front usa" para quien implementa el backend).
// Un solo escritor: el scanner. El archivo se RE-DERIVA en cada
// emisión (archive/save/finalize) — nunca se edita a mano.
export const CONTRACT_JSON = 'data-contract.json';
export const CONTRACT_MD = 'data-contract.md';

const cell = (v) => (v ? v : '—');

const consumesCell = (consumes) =>
  consumes.length ? consumes.map((c) => `${c.name}:${c.type}`).join(', ') : '—';

/**
 * Versión humana del contrato — tabla por endpoint con la spec que el
 * backend debe cumplir.
 */
export function contractMarkdown(contract) {
  const lines = [
    '# Contrato de datos — front → API',
    '',
    `> ${contract._note}`,
    '',
    `Generado: ${contract.generatedAt} · frontend: \`${contract.frontend?.stack ?? 'vite-react'}\``,
    '',
    '| Método | Path | Query | Envía (body) | Consume (campos) | Origen |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const e of contract.endpoints) {
    lines.push(
      `| ${e.method} | \`${e.path}\` | ${cell(e.query.join(', '))} | ` +
        `${cell(e.sends.join(', '))} | ${cell(consumesCell(e.consumes))} | ` +
        `${(e.calledFrom ?? []).join(', ')} |`,
    );
  }
  if (!contract.endpoints.length) {
    lines.push('| — | — | — | — | — | — |');
    lines.push('', 'El front no declara llamadas `/api/*` todavía.');
  }
  return lines.join('\n') + '\n';
}

/**
 * Deriva y escribe `data-contract.{json,md}` en `dir` (raíz de la app
 * o de la entrada de biblioteca). `scanDir` permite escanear un
 * subdirectorio (el workspace archivado) escribiendo el artefacto en
 * la raíz — así el archivo no viaja en `restoreWorkspace` ni queda
 * commiteado stale si el front pierde sus `/api/*`: con 0 endpoints
 * se limpia en vez de dejar una spec vieja.
 * Devuelve el contrato o `null` si no hay endpoints.
 */
export function writeDataContract(dir, { stack = 'vite-react', scanDir = null } = {}) {
  const contract = buildContract(scanDir ?? dir, { stack });
  const jsonPath = join(dir, CONTRACT_JSON);
  const mdPath = join(dir, CONTRACT_MD);
  if (!contract.endpoints.length) {
    rmSync(jsonPath, { force: true });
    rmSync(mdPath, { force: true });
    return null;
  }
  writeFileSync(jsonPath, JSON.stringify(contract, null, 2) + '\n');
  writeFileSync(mdPath, contractMarkdown(contract));
  return contract;
}
