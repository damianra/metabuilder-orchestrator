import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { config } from '../config.js';
import { runAgentPrompt } from '../tools/acp.js';
import { apiSurfaceFor, apiSurfaceKindOf } from '../tools/api-surface.js';
import { uiActionScan, actionScanBlock } from '../tools/ui-action-scan.js';
import { contractCheck, fiscalCheck } from '../tools/contract-check.js';
import { complianceFor } from '../compliance/index.js';
import { stacksFor } from '../stacks/index.js';
import { captureScreenshot } from '../tools/screenshot.js';
import { activity, log, loadPrompt, readPlan, runLogPath, textFeed } from './common.js';

// Marcadores fiscales (v16 #11): solo si el perfil 'fiscal' aplica —
// resuelto como en preflight (flag > plan.compliance > inferencia).
// Warn-only: un fallo de resolución no corta el review.
function fiscalFindings(state) {
  try {
    const ids = complianceFor({
      idea: state.idea,
      scope: state.scope,
      flag: state.compliance,
      plan: readPlan(state.projectDir),
    });
    return ids.includes('fiscal') ? fiscalCheck(state.projectDir) : [];
  } catch {
    return [];
  }
}

/**
 * Sub-agente QA: una sesión Devin revisa la app terminada contra
 * AGENTS.md + plan.json e idea. Devuelve APPROVED → finalize, o
 * ISSUES → el loop fix los corrige (consume finalRetries).
 */
export async function reviewerNode(state) {
  // Review scoped (v13 #15): en vez de que el agente explore el árbol
  // (ls -R + reads sueltos = tokens), le pasamos el inventario — los
  // archivos fuente a revisar y el api-surface del dominio. El walk es
  // filesystem-based: en este punto la app todavía no tiene `git init`
  // (corre en finalize, un nodo después).
  const fileList = sourceFiles(state.projectDir).join('\n') || '(sin inventario)';

  // Screenshot al review (v13 #14): el QA era ciego visual. La captura
  // es warn-only (sin playwright no frena nada) y reusa el static-serve
  // de finalize. SIEMPRE se recaptura: tras un fix-loop dist/ fue
  // rebuildeado y una imagen vieja sería evidencia pre-fix.
  let screenshot = '';
  const outDir = ['dist', 'out'].find((d) => existsSync(join(state.projectDir, d, 'index.html')));
  if (outDir) {
    try {
      const shot = await captureScreenshot({
        dir: join(state.projectDir, outDir),
        cwd: state.projectDir,
        outFile: join(state.projectDir, 'screenshot.png'),
      });
      if (shot.ok) screenshot = 'screenshot.png';
    } catch {
      // warn-only: sin playwright/chromium el review sigue sin imagen
    }
  } else if (existsSync(join(state.projectDir, 'screenshot.png'))) {
    screenshot = 'screenshot.png';
  }
  const backend = stacksFor(state).backend;
  const surfaceEntries = backend
    ? apiSurfaceFor(state.projectDir, { kind: apiSurfaceKindOf(backend.id) })
    : [];
  const surface = backend
    ? surfaceEntries.map((e) => `${e.method} ${e.path}`).join('\n') || '(sin endpoints)'
    : '(sin backend)';
  // Accionables no cableados (botones muertos, data mock, llamadas a
  // rutas que el backend no tiene) — el revisor verifica sospechosos
  // concretos en vez de buscarlos a ciegas. Warn-only: el regex puede
  // dar falsos positivos, el agente confirma antes de reportar.
  const stacks = stacksFor(state);
  const actionScan = stacks.frontend
    ? // Solo apps con front tienen accionables UI; sin backend no hay
      // surface — apiSurface: null salta el check de endpoints faltantes
      // y contractCheck no tiene con qué difear.
      actionScanBlock([
        ...(backend
          ? contractCheck(state.projectDir, {
              surface: surfaceEntries,
              kind: apiSurfaceKindOf(backend.id),
            })
          : []),
        ...uiActionScan(state.projectDir, { apiSurface: backend ? surfaceEntries : null }),
        ...fiscalFindings(state),
      ])
    : '';

  // Re-review scoped: si ya hubo una ronda con issues, verificar SOLO
  // que se corrigieron (+ bloqueantes nuevos) — no un review fresco que
  // genera issues nuevos por ronda hasta agotar el grafo.
  const prior = state.reviewIssues
    ? `## Re-review — verificá que se corrigieron estos issues reportados:\n\n${state.reviewIssues}\n\nReportá ISSUES solo si alguno SIGUE roto o encontrás un defecto BLOQUEANTE nuevo (crash, datos perdidos, seguridad). No reportes nits ni mejoras.\n\n`
    : '';
  const prompt = prior + loadPrompt('reviewer', {
    idea: state.idea,
    scope: state.scope,
    fileList,
    apiSurface: surface,
    actionScan,
    screenshot: screenshot
      ? 'Existe `screenshot.png` (captura del build servido). Si tu cliente puede leer imágenes, mirala: es evidencia visual real del diseño (hero, contraste, layout, estados vacíos).'
      : '(sin captura disponible — revisá solo código)',
  });

  const feed = textFeed();
  const res = await runAgentPrompt({
    agent: state.agent,
    prompt,
    cwd: state.projectDir,
    timeoutMs: config.devinTimeoutMs,
    logPath: runLogPath(state, 'review'),
    onActivity: activity,
    onText: feed.onText,
  });
  feed.flush();

  if (!res.ok) {
    return {
      status: 'failed',
      lastError: `reviewer falló: ${res.error}`,
      history: [log('review', `${res.engine ?? 'agente'} falló: ${res.error}`)],
    };
  }

  const result = parseReviewResult(res.text);
  if (result.approved) {
    return {
      lastError: null,
      status: 'reviewed',
      history: [log('review', 'QA aprobado — listo para finalizar')],
    };
  }

  return {
    lastError: 'QA encontró issues',
    lastOutput: result.issues.slice(-3000),
    reviewRounds: (state.reviewRounds ?? 0) + 1,
    reviewIssues: result.issues,
    // El cap del grafo (rondas >= 2) finaliza con estos pendientes.
    pendingIssues: (state.reviewRounds ?? 0) >= 1 ? result.issues : null,
    history: [log('review', `issues reportados: ${result.issues.slice(0, 200)}`)],
  };
}

// Inventario de archivos fuente — excluye deps, builds, vcs y media
// generada (no son reviewables y solo gastarían líneas de prompt).
const SKIP_DIRS = new Set([
  'node_modules', '.git', '.next', '.venv', 'venv', '__pycache__',
  'dist', 'dist-server', 'out', 'build', 'uploads', 'coverage',
]);

function sourceFiles(dir, base = dir) {
  const out = [];
  for (const f of readdirSync(dir).sort()) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) {
      if (!SKIP_DIRS.has(f) && !f.startsWith('.')) out.push(...sourceFiles(p, base));
    } else {
      out.push(relative(base, p));
    }
  }
  return out;
}

/**
 * Clasifica la respuesta del QA: 'RESULT: APPROVED' → aprobado;
 * 'RESULT: ISSUES' + detalle → issues (o el texto completo si el
 * agente no emitió el marcador).
 */
export function parseReviewResult(text) {
  if (/RESULT:\s*APPROVED/i.test(text)) return { approved: true };
  const issues = text.match(/RESULT:\s*ISSUES([\s\S]*)$/i)?.[1]?.trim() || text;
  return { approved: false, issues };
}
