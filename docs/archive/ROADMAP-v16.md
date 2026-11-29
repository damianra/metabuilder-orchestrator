# MetaBuilder — Roadmap v16

## Estado

**v16 COMPLETA (13/13 mergeadas, PR #179–#191).** Post-roadmap:
tema/motif PyME (PR #192), smoke dual-stack IPv6 (PR #193), paso
Diseño embebido en el wizard (PR #194) y marca `origin` en sesiones
de diseño (PR #195).

v14–v15 completas: stack mobile `expo-mobile` (preview web headless +
Playwright), biblioteca de diseños archivados (`design-library/`),
robustez de procesos (kill de process groups, reapeo de port-holders)
y validación acotada de PRs por sub-agente. Registro histórico:
`docs/archive/` (ROADMAP-v1.md … ROADMAP-v14-v15.md).

## Visión v16

**Contrato front→backend como artefacto vivo + compliance fiscal AR.**
El contrato ya existe de forma implícita (`front-api-scan` +
`api-surface` + `contract-test` + `missing-endpoint` en
`ui-action-scan`); v16 lo materializa como `data-contract.json`
persistido — documentación de los objetos que el front consume,
fuente de verdad para `--extend`, visible en el dashboard — y suma
cumplimiento fiscal argentino (datos fiscales en footer, botón de
arrepentimiento, IVA) para apps vendibles a negocios.

Principio rector sin cambios: **verificación determinística por sobre
amplitud** — el contrato se *deriva* del código con escáneres regex,
nunca lo escribe un agente (cero tokens, testeable, sin alucinación).

Contexto para implementadores — lo que YA existe y no se reinventa:

| Pieza | Estado actual |
| --- | --- |
| `src/tools/front-api-scan.js` | Extrae `[{method, path, query, calledFrom, sends, consumes[{name,type}]}]` de `fetch`/`api.*` del front; `buildContract()` lo envuelve en `data-contract.json` |
| `src/tools/api-surface.js` | Endpoints registrados en el backend; el dashboard los muestra (tabla "API") |
| `src/tools/contract-test.js` | Test estático por endpoint que viaja con la app |
| `src/tools/ui-action-scan.js` | `missing-endpoint` (front llama `/api/*` inexistente) → findings del `review` → `fixer` |
| `--extend` / `add-backend` | Planner corre `frontApiScan` → `{{frontContract}}` en `src/prompts/extend-backend.md` (o fast-path de plan fijo) |
| `src/compliance/` | Registry de perfiles (privacidad/notfound base + cookies/terminos/pagos/auth/menores) con `promptBlock` + `requirements` + `infer` |
| `src/templates/AGENTS.ui.md` | Ya cubre las 6 "reglas de oro": no mock, fail-safe, estados vacíos, URLs vacías, botones disabled hasta cambios, conteo X de Y (v16 #6) |
| `src/design/` | `archiveWorkspace()` → `design-library/<slug>/`; `saveDesign()` → `generated-apps/<slug>/` con plan.json sintético |
| Nodos del grafo | `src/agents/*.js` (NO existe `src/orchestrator/nodes/`) |

## Backlog v16

| # | Tarea | Esfuerzo |
| --- | --- | --- |
| 1 | **Enriquecer `front-api-scan.js`** — salida `{version, generatedAt, _note, frontend.stack, endpoints[]}` (vía `buildContract`) con `endpoints[] = {method, path, query[], calledFrom[], sends[], consumes[{name,type}]}`. `query`: keys del query string antes del `split('?')`. `sends`: keys de objeto literal en `JSON.stringify({...})` / `api.post(path, {...})` (bodies por variable → `[]`, limitación documentada en `_note`). `consumes`: `fields` actual + type-hints por uso (`.toFixed`→number, `.map`/`.filter`→array, `.length`→array, `String(`/`.toUpperCase`→string, default `unknown`). `calledFrom`: merge de archivos por endpoint. Fuente primaria: `src/lib/api.js` primero (cliente único por convención), resto de `src/` como red de seguridad. Mobile (expo): sin `src/` → `[]` silencioso. | M — **mergeado PR #179** |
| 2 | **Emitir contrato en archive + saveDesign** — `archiveWorkspace()` escribe `design-library/<slug>/data-contract.{json,md}` (solo `kind:'web'` con endpoints > 0); `saveDesign()` (normal y `saveDesignAttach`) escribe `generated-apps/<slug>/data-contract.{json,md}` — commiteado con la app. El `.md` es la tabla humana method/path/query/campos: la doc de "objetos que el front consume" para quien implementa el backend. | S — **mergeado PR #180** |
| 3 | **Regenerar contrato en finalize** — `finalizer`/`finalVerify` re-deriva `data-contract.{json,md}` post-build en TODA app con front (incluidas las del pipeline que no pasaron por Design Studio). Artefacto derivado, un solo escritor (el scanner), nunca stale. | S — **mergeado PR #181** |
| 4 | **Dashboard: ver y exportar el contrato** — `GET /api/design-library/:slug` y `GET /api/projects/:slug` incluyen `contract` si el archivo existe (sección oculta si no); `LibraryDetail.jsx`/`ProjectDetail.jsx` con sección "Contrato de datos" (tabla + badges por método), "Copiar JSON" y "Exportar OpenAPI" (YAML al vuelo, `info.description` declara spec inferida). | M — **mergeado PR #182** |
| 5 | **`--extend` consume el contrato** — re-escanear en vivo (verdad fresca: el front pudo mutar post-save), reescribir `data-contract.json`, e inyectar `{{frontContract}}` con method+path+query+sends+consumes. `extend-backend.md`: la API sirve EXACTAMENTE estos endpoints, los `consumes` DEBEN estar en la respuesta con esos nombres, `sends`/`query` indican qué aceptar (body real = el del dominio), no inventar endpoints. El paso backend cita `data-contract.json` como spec. | S — **mergeado PR #183** |
| 6 | **Regla "conteo X de Y"** — `src/templates/AGENTS.ui.md`: en vistas de catálogo/listado/carrito con paginación o filtro, mostrar el conteo real ("Mostrando X de Y productos"). Es la única de las 6 reglas que falta. | XS — **mergeado PR #184** |
| 7 | **Perfil compliance `fiscal`** — `src/compliance/fiscal.js` siguiendo el patrón existente: `infer` por regex sobre la idea (tienda\|venta\|comercio\|factura\|pedido\|catálogo), `promptBlock` con footer de datos fiscales leídos de `src/legal.config.js` (campos vacíos no renderizan; todos vacíos → "Datos fiscales a confirmar"), `requirements` `check:'some'`/`type:'frontend'` con keywords que el propio promptBlock fuerce en la descripción del paso (`mentions()` exige match literal — p.ej. keyword `cuit` ↔ texto "CUIT"). | S — **mergeado PR #185** |
| 8 | **`legal.config.js` + páginas legales JSX** — el promptBlock hace crear `src/legal.config.js` (`LEGAL_INFO = {razonSocial, cuit, domicilio, email, telefono}` — el cliente edita UN archivo) y `/privacidad` + `/terminos` como páginas JSX que interpolan `LEGAL_INFO`. Sin `react-markdown` ni `.md` fetheado, sin `dangerouslySetInnerHTML`. Incluye botón/sección "Derecho de arrepentimiento — 10 días hábiles" (Ley 24.240 art. 34) + canal de contacto real cuando hay venta online, y "Precios finales IVA incluido" en catálogo/checkout. | M — **mergeado PR #186** |
| 9 | **`legalBlock` referencia `legal.config.js`** — ajustar `src/verticals/legal.js` para que las páginas lean `LEGAL_INFO` en vez de datos hardcodeados inline. | XS — **mergeado PR #187** |
| 10 | **`src/tools/contract-check.js`** — diff `data-contract.json` vs `apiSurfaceFor(dir)` → hallazgo `contract-missing`. **Normalización obligatoria**: `:[^/]+` → wildcard en ambos lados (`:param` del front ≡ `:id`/`:slug` de Express) antes de comparar método+path; campos NO se comparan estáticamente. Orden en pipeline: regenerar contrato (#3) → contract-check → findings al nodo `review` junto a `uiActionScan` (warn-only). | S — **mergeado PR #188** |
| 11 | **Marcadores fiscales en review** — solo si el perfil `fiscal` aplica: grep `cuit\|arrepentimiento` en `src/` del front → `compliance-missing` → reviewer→fixer. El shape de respuesta (`consumes` vs rutas reales) lo verifica el agente reviewer leyendo `data-contract.json`. | XS — **mergeado PR #189** |
| 12 | **Tests vitest** — `front-api-scan` extendido en tmpdir (query keys, sends literal vs variable → `[]`, type-hints, dedup/merge, `lib/api.js` primero, mobile → `[]`); `contract-check` (`:param`↔`:id` sin falso positivo, missing real flaggea, método distinto flaggea). Patrón: escáneres puros en tmpdir como los tests existentes. | S — **mergeado PR #190** |
| 13 | **Wizard PyME (opcional, último)** — `dashboard/src/components/PymeWizard.jsx`: 5 pasos sobre endpoints existentes (tipo de negocio → preset idea+scope+stacks+compliance → `POST /api/runs`, link a DesignTab, acción `add-backend`, status). Navegación a tabs existentes, no iframe. | L — **mergeado PR #191** (luego extendido a 7 pasos con paso Diseño embebido en PR #194/#195) |

## Validación E2E (manual, al cerrar)

1. `npm run doctor` + `npm test` verdes.
2. Diseño web con llamadas `/api/*` → archivar →
   `design-library/<slug>/data-contract.{json,md}` correcto.
3. `saveDesign`/`--extend <slug>` → contrato regenerado en la app;
   backend implementa TODOS los endpoints; `contract-check` limpio;
   parametrizados sin falsos positivos.
4. Idea "tienda online" → `fiscal` inferido → footer con
   `LEGAL_INFO` + arrepentimiento; campos vacíos no renderizan.
5. `--app-type orders --scope fullstack -y` completo: contrato en
   finalize, reviewer sin `contract-missing`, `npm run report` ok.

## Límites conocidos (documentados — aceptados)

- **`sends` no ve bodies por variable** — `JSON.stringify(formData)`
  → `[]`; se documenta en `_note` y el backend implementa el body
  del dominio completo de todos modos.
- **`consumes` son hints, no schema** — sin tipos profundos ni
  objetos anidados; el shape real lo verifica el agente reviewer,
  no la verificación estática.
- **Contrato web-only** — el scanner asume `src/`; diseños mobile
  (expo) devuelven `[]` silencioso y no emiten contrato.
- **`fiscal` inferido por regex** — falsos positivos posibles
  ("negocio", "emprendimiento" genérico); mitigable con `--compliance`
  explícito que siempre gana.
- **Diseño archivado ≠ app** — el contrato de `design-library/` es
  un snapshot informativo; el vigente es el regenerado en la app.

## Decisiones tomadas (v16)

- **Contrato = artefacto derivado** — se regenera con el scanner en
  archive, saveDesign y finalize; un solo escritor, nunca editado a
  mano ni producido por un agente LLM. Un archivo viejo es peor que
  ninguno: documentaría endpoints que ya no se llaman.
- **`--extend` re-escanea en vivo** — el archivo persistido es doc y
  vista en dashboard, no cache del scan; el projectDir es la verdad.
- **Legal en JSX + `legal.config.js`** — no `.md` en `public/`
  fetheado: evita agregar `react-markdown` al skeleton y mantiene la
  regla "sin `dangerouslySetInnerHTML`"; el cliente edita un solo
  archivo de config y los campos vacíos no renderizan (fail-safe).
- **`fiscal` inferido, no `BASE_FRONTEND`** — apps no comerciales no
  arrastran footer fiscal; Ley de Lealtad Comercial se cubre cuando
  la idea indica actividad comercial.
- **contract-check compara método+path normalizado** — `:[^/]+` →
  wildcard; comparar campos estáticamente daría falsos positivos
  (los `consumes` son inferidos, no contractuales a nivel type).
- **Wizard de-scoped** — UI pura sobre endpoints existentes; va
  último y es opt-in de scope.
- **Workflow del repo** — cada fase en su branch
  (`feat/data-contract`, `feat/fiscal-compliance`), conventional
  commits, PR vía `createPullRequest`, merge solo tras `validate:pr`
  con "✅ APROBADO PARA MERGE", docs en el mismo PR.
