// Biblioteca de diseños archivados (v15) — design-library/<slug>/.
// Antes "descartar" borraba todo; ahora "archivar" mueve el workspace
// de diseño (web o mobile) a la biblioteca con su state (el historial
// de chat = prompt de reconstrucción), un spec.md de estilos y, si hay
// preview corriendo + Playwright instalado, un screenshot de referencia.
//
// Estructura por entrada:
//   meta.json      {slug, kind:'web'|'mobile', name, description, created}
//   state.json     snapshot del design-state/mobile-state.json
//   workspace/     código (mismo exclude que save + .reference/dist/.expo)
//   spec.md        resumen heurístico de estilos/animaciones/archivos
//   prompt.md      spec de diseño copiable generado por el agente (opcional)
//   screenshot.png captura del preview (opcional — Playwright del workspace)
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, extname, join } from 'node:path';
import { config } from '../config.js';
import { writeDataContract } from '../tools/data-contract.js';

export const LIBRARY_DIR = join(config.rootDir, 'design-library');
export const LIB_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,60}$/;

const ARCHIVE_EXCLUDE = new Set([
  'node_modules',
  'design-state.json',
  'mobile-state.json',
  'dev-run.json',
  'dev-run.log',
  '.env',
  '.reference', // referencias copiadas dentro del workspace — no anidar
  'dist',
  '.expo',
  '.next',
  '.git',
]);

// "Mi Diseño de Hábitos!" → "mi-diseno-de-habitos" (sin acentos,
// colapsando separadores) — base para slugs automáticos.
export const slugify = (text = '') =>
  String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '') || 'diseno';

const entryDir = (slug, libDir = LIBRARY_DIR) => join(libDir, slug);

export function getEntry(slug, libDir = LIBRARY_DIR) {
  if (!LIB_SLUG_RE.test(slug ?? '')) return null;
  const metaPath = join(entryDir(slug, libDir), 'meta.json');
  if (!existsSync(metaPath)) return null;
  try {
    return { ...JSON.parse(readFileSync(metaPath, 'utf8')), slug };
  } catch {
    return null;
  }
}

// Lista de entradas (más recientes primero) + flags para la UI.
export function listLibrary(libDir = LIBRARY_DIR) {
  if (!existsSync(libDir)) return [];
  return readdirSync(libDir)
    .filter((d) => {
      try {
        return statSync(join(libDir, d)).isDirectory();
      } catch {
        return false;
      }
    })
    .map((slug) => getEntry(slug, libDir))
    .filter(Boolean)
    .map((m) => ({
      ...m,
      hasSpec: existsSync(join(entryDir(m.slug, libDir), 'spec.md')),
      hasShot: existsSync(join(entryDir(m.slug, libDir), 'screenshot.png')),
    }))
    .sort((a, b) => String(b.created ?? '').localeCompare(String(a.created ?? '')));
}

// Nombre genérico al archivar sin nombre: "Diseño NNN" — secuencia
// global web+mobile (nunca dos entradas con el mismo nombre; el chip
// kind ya las distingue en la UI). Reemplaza el viejo fallback al
// primer mensaje del chat, que dejaba nombres ilegibles.
export function nextDesignName(libDir = LIBRARY_DIR) {
  const max = listLibrary(libDir).reduce((n, m) => {
    const match = String(m.name ?? '').match(/^diseño\s+(\d+)$/i);
    return match ? Math.max(n, Number(match[1])) : n;
  }, 0);
  return `Diseño ${String(max + 1).padStart(3, '0')}`;
}

// Dedup: el sufijo -N debe seguir dentro de LIB_SLUG_RE (61 chars
// max) — sin el truncate un base largo quedaría ilegible para
// getEntry y la entrada archivada sería invisible.
const uniqueSlug = (base, libDir = LIBRARY_DIR) => {
  let slug = base;
  for (let i = 2; existsSync(entryDir(slug, libDir)); i++) {
    slug = `${base.slice(0, 61 - String(i).length - 1)}-${i}`;
  }
  return slug;
};

// --- Spec heurístico: escanea el código y resume lo reutilizable ---
const SRC_EXT = new Set(['.jsx', '.tsx', '.js', '.ts', '.css', '.html']);
const SRC_DIRS = ['src', 'app', 'components', 'index.html', 'global.css', 'tailwind.config.js', 'app.json'];
const MAX_SCAN_FILES = 40;

function sourceFiles(workDir) {
  const out = [];
  const walk = (dir, depth = 0) => {
    if (depth > 4 || out.length >= MAX_SCAN_FILES) return;
    for (const name of readdirSync(dir)) {
      if (ARCHIVE_EXCLUDE.has(name) || name.startsWith('.git')) continue;
      const p = join(dir, name);
      try {
        const st = statSync(p);
        if (st.isDirectory()) walk(p, depth + 1);
        else if (SRC_EXT.has(extname(name)) && st.size < 200_000) out.push(p);
      } catch { /* permisos/symlinks rotos — ignorar */ }
    }
  };
  for (const top of SRC_DIRS) {
    const p = join(workDir, top);
    if (!existsSync(p)) continue;
    try {
      statSync(p).isDirectory() ? walk(p) : out.push(p);
    } catch { /* ignorar */ }
  }
  return out;
}

const topCounts = (map, n = 12) =>
  [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);

// Extrae colores, animaciones, tipografías, iconos y estructura — lo
// suficiente para que el agente "use los estilos de esta app" sin
// adivinar, y para que el humano recuerde qué era el diseño.
export function makeSpec({ workDir, kind, state = {}, name = '', description = '' }) {
  const colors = new Map();
  const anims = new Map();
  const fonts = new Map();
  const icons = new Map();
  const files = [];
  for (const file of sourceFiles(workDir)) {
    files.push(file.slice(workDir.length + 1));
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const m of text.matchAll(/#[0-9a-fA-F]{6}\b/g)) colors.set(m[0].toLowerCase(), (colors.get(m[0].toLowerCase()) ?? 0) + 1);
    for (const m of text.matchAll(/\b(?:animate|transition|duration|ease|delay)-[a-z0-9[\]-]+/g)) anims.set(m[0], (anims.get(m[0]) ?? 0) + 1);
    for (const m of text.matchAll(/@keyframes\s+([\w-]+)/g)) anims.set(`keyframes:${m[1]}`, (anims.get(`keyframes:${m[1]}`) ?? 0) + 1);
    for (const m of text.matchAll(/\b(?:MotiView|MotiText|AnimatePresence|motion\.[a-z]+|Animated\.[A-Za-z]+)/g)) anims.set(m[0], (anims.get(m[0]) ?? 0) + 1);
    for (const m of text.matchAll(/font-?(?:family|Family)?['"]?\s*[:=]\s*['"]([^'";}]+)['"]/g)) fonts.set(m[1], (fonts.get(m[1]) ?? 0) + 1);
    for (const m of text.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]lucide[^'"]*['"]/g)) {
      for (const icon of m[1].split(',')) icons.set(icon.trim(), 1);
    }
  }
  const firstPrompt = (state.messages ?? []).find((m) => m.role === 'user')?.text ?? '';
  return `# Spec de diseño — ${name || 'sin nombre'} (\`${kind}\`)

- **kind**: ${kind}
- **archivado**: ${new Date().toISOString()}
${description ? `- **descripción**: ${description}` : ''}

## Prompt original (primer mensaje del usuario)

${firstPrompt || '(vacío)'}

## Paleta (hex detectados, por frecuencia)

${topCounts(colors).map((c) => `- \`${c}\``).join('\n') || '- (ninguno)'}

## Animaciones / transiciones

${topCounts(anims, 18).map((a) => `- \`${a}\``).join('\n') || '- (ninguna detectada)'}

## Tipografías

${topCounts(fonts, 8).map((f) => `- ${f}`).join('\n') || '- (default del stack)'}

## Iconos lucide usados

${[...icons.keys()].slice(0, 20).join(', ') || '(ninguno)'}

## Estructura de archivos

${files.slice(0, 40).map((f) => `- \`${f}\``).join('\n')}
`;
}

// Playwright se resuelve del PROPIO workspace (los skeletons traen
// @playwright/test para e2e) — el orquestador no necesita la dep.
// Fallback al import local por si el root la instala algún día.
import { createRequire } from 'node:module';
const loadPlaywright = async (workDir) => {
  if (workDir) {
    const req = createRequire(join(workDir, 'package.json'));
    for (const mod of ['playwright', '@playwright/test']) {
      try {
        const p = req(mod);
        if (p?.chromium) return p;
      } catch {
        /* no instalado en el workspace */
      }
    }
  }
  try {
    return await import('playwright');
  } catch {
    return null;
  }
};

// Screenshot del preview — Playwright es dep OPCIONAL: si no está
// instalado (o falla el launch), devuelve skipped y el archive sigue
// sin imagen. El iframe del dashboard no sirve (cross-origin).
export async function captureScreenshot(url, dest, { mobile = false, workDir = null } = {}) {
  const pw = await loadPlaywright(workDir);
  if (!pw?.chromium) return { ok: false, skipped: 'playwright no instalado' };
  const { chromium } = pw;
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    });
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(2000); // animaciones de entrada / HMR
    await page.screenshot({ path: dest });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  } finally {
    await browser?.close().catch(() => {});
  }
}

// Archiva una sesión de diseño: copia el workspace a
// design-library/<slug>/workspace/ + meta/state/spec + screenshot si
// hay preview vivo. El CALLER borra el workspace original tras ok.
export async function archiveWorkspace({
  kind,
  workDir,
  statePath,
  slug = '',
  name = '',
  description = '',
  previewUrl = null,
  libDir = LIBRARY_DIR,
} = {}) {
  if (!existsSync(join(workDir, 'package.json'))) {
    return { ok: false, error: 'no hay diseño para archivar' };
  }
  let state = { messages: [] };
  try {
    state = JSON.parse(readFileSync(statePath, 'utf8'));
  } catch { /* sesión sin state — igual archiva */ }
  const finalName = name || nextDesignName(libDir);
  const finalSlug = slug && LIB_SLUG_RE.test(slug)
    ? uniqueSlug(slug, libDir)
    : uniqueSlug(slugify(finalName), libDir);
  const dir = entryDir(finalSlug, libDir);
  mkdirSync(join(dir, 'workspace'), { recursive: true });
  cpSync(workDir, join(dir, 'workspace'), {
    recursive: true,
    filter: (src) => !ARCHIVE_EXCLUDE.has(basename(src)),
  });
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state, null, 2));
  const meta = {
    slug: finalSlug,
    kind,
    name: finalName,
    description: description || '',
    created: new Date().toISOString(),
  };
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
  writeFileSync(
    join(dir, 'spec.md'),
    makeSpec({ workDir, kind, state, name: meta.name, description }),
  );
  // Contrato front→API del diseño archivado (v16): los endpoints que
  // el workspace ya llama, como spec persistida — base para generar
  // el backend después (--extend la re-deriva en vivo igual).
  let contract = 0;
  if (kind === 'web') {
    try {
      contract =
        writeDataContract(dir, {
          stack: state.frontendStackId ?? 'vite-react',
          scanDir: join(dir, 'workspace'),
        })?.endpoints.length ?? 0;
    } catch (e) {
      console.warn(`data-contract falló en archive(${finalSlug}):`, e?.message);
    }
  }
  let shot = { ok: false };
  if (previewUrl) {
    shot = await captureScreenshot(previewUrl, join(dir, 'screenshot.png'), {
      mobile: kind === 'mobile',
      workDir,
    });
  }
  return { ok: true, slug: finalSlug, dir, contract, screenshot: shot.ok ? 'captured' : (shot.skipped ?? 'no-preview') };
}

// Restaura una entrada a su workspace de sesión (same-kind). El
// caller valida que el workDir esté libre y dispara startInstall.
export function restoreWorkspace({ slug, kind, workDir, statePath, libDir = LIBRARY_DIR } = {}) {
  const meta = getEntry(slug, libDir);
  if (!meta) return { ok: false, error: `no existe el diseño ${slug}` };
  if (meta.kind !== kind) {
    return {
      ok: false,
      error: `${slug} es un diseño ${meta.kind === 'mobile' ? 'mobile' : 'web'} — restauralo desde su tab`,
    };
  }
  const src = join(entryDir(slug, libDir), 'workspace');
  if (!existsSync(src)) return { ok: false, error: `${slug} no tiene workspace archivado` };
  mkdirSync(workDir, { recursive: true });
  cpSync(src, workDir, { recursive: true });
  try {
    const st = readFileSync(join(entryDir(slug, libDir), 'state.json'), 'utf8');
    writeFileSync(statePath, st);
    // Re-hidratar .reference/: el archive lo excluye del workspace
    // copiado pero state.reference sigue seteado — sin esto
    // referenceBlock apuntaría a un dir inexistente tras restaurar.
    const ref = JSON.parse(st)?.reference;
    if (ref && getEntry(ref, libDir)) copyReference(ref, workDir, libDir);
  } catch {
    writeFileSync(statePath, JSON.stringify({ messages: [], created: new Date().toISOString() }));
  }
  return { ok: true, slug };
}

// Prompt copiable del sistema de diseño — prompt.md (generado por
// el agente al archivar) con fallback a spec.md (heurístico, que
// siempre existe). source indica qué versión se sirvió.
export function readPrompt(slug, libDir = LIBRARY_DIR) {
  if (!LIB_SLUG_RE.test(slug ?? '')) return null;
  const dir = entryDir(slug, libDir);
  const p = join(dir, 'prompt.md');
  if (existsSync(p)) return { text: readFileSync(p, 'utf8'), source: 'agent' };
  const s = join(dir, 'spec.md');
  if (existsSync(s)) return { text: readFileSync(s, 'utf8'), source: 'spec' };
  return null;
}

// Espera a que el dev server del workspace esté listo — las sesiones
// lo usan al archivar para la captura cuando el preview no corría.
// Devuelve la primera URL o null si agotó el timeout.
export const waitForUrl = async (statusFn, ms = 45_000) => {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const st = statusFn();
    if (st?.devRunning && st.urls?.[0]) return st.urls[0];
    await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
};

// Copia la entrada como .reference/<slug>/ dentro de un workspace
// nuevo — el agente lee estilos/animaciones/componentes exactos.
// Cross-kind permitido: la referencia es lectura, no restore.
export function copyReference(slug, workDir, libDir = LIBRARY_DIR) {
  const dir = entryDir(slug, libDir);
  const src = join(dir, 'workspace');
  if (!existsSync(src)) return { ok: false, error: `${slug} no tiene workspace` };
  const dest = join(workDir, '.reference', slug);
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
  const spec = join(dir, 'spec.md');
  if (existsSync(spec)) cpSync(spec, join(dest, 'SPEC.md'));
  return { ok: true, path: `.reference/${slug}` };
}

// Bloque de contexto para el prompt del agente — mismo patrón que
// apiContextBlock: spec + dónde leer el código original.
export function referenceBlock(slug, libDir = LIBRARY_DIR) {
  const meta = getEntry(slug, libDir);
  if (!meta) return '';
  let spec = '';
  try {
    spec = readFileSync(join(entryDir(slug, libDir), 'spec.md'), 'utf8');
  } catch { /* sin spec — igual apunta al código */ }
  return (
    `\n\n## Diseño de referencia archivado: ${meta.name} (${slug}, kind: ${meta.kind})\n` +
    `El usuario quiere reutilizar estilos/animaciones/componentes de este diseño.\n` +
    `El código original completo está en \`.reference/${slug}/\` dentro de tu workspace — ` +
    `leé los archivos que necesites para copiar estilos, animaciones o componentes exactos.\n\n` +
    (spec ? `${spec}\n` : '')
  );
}

export function deleteEntry(slug, libDir = LIBRARY_DIR) {
  const dir = entryDir(slug, libDir);
  if (!LIB_SLUG_RE.test(slug ?? '') || !existsSync(dir)) {
    return { ok: false, error: `no existe el diseño ${slug}` };
  }
  rmSync(dir, { recursive: true, force: true });
  return { ok: true };
}
