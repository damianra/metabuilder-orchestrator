# Pipeline — grafo LangGraph

`src/orchestrator/graph.js` (LangGraph `StateGraph`):

```
preflight → planner → validate ─┬─→ confirm → builder → verify ─┬─→ builder (siguiente paso)
                                │                               ├─→ finalVerify → smoke ─┬─→ review → finalize → END
                                └─→ repairPlan                  └─→ fixer → verify        └─→ fixer
```

Fail terminal: fallos de transporte/timeout del planner y reintentos
agotados van al nodo `fail` (status: failed), no a repairPlan.

`review` es el sub-agente QA (prompts/reviewer.md): sesión del engine
de agente que inspecciona la app contra AGENTS.md + idea. El prompt
lleva scope — inventario de archivos fuente + api-surface + captura
`screenshot.png` del build como evidencia visual (warn-only; se
REcaptura en cada pasada porque el fix-loop rebuildea `dist/`) +
los findings del `uiActionScan` (botones sin handler, handlers vacíos,
datos mock, llamadas a endpoints inexistentes — warn-only, el agente
verifica cada sospechoso antes de reportarlo) y los
`contract-missing` de `contractCheck` (v16: diff de
`data-contract.json` — o re-scan en vivo si no existe — contra
`apiSurfaceFor`, normalizando segmentos dinámicos `:param`/`{id}`/`<id>`
a `{param}` + numéricos/uuid; solo corre con
backend) y `compliance-missing` de `fiscalCheck` (v16: solo si el
perfil `fiscal` resuelve vía complianceFor — grep de marcadores
`cuit`/`arrepentimiento`/`FiscalFooter`/`LEGAL_INFO` en `src/`
excluyendo los archivos propios del overlay, que existen aunque
nunca se monten).
Responde `RESULT: APPROVED`
(→ finalize) o `RESULT: ISSUES` (→ fixer corrige, consume finalRetries,
vuelve a finalVerify). El repo remoto se crea recién en finalize: evita
repos vacíos si el pipeline falla antes.

## Nodos y estado

- Estado: `src/orchestrator/state.js` (`Annotation.Root`).
- Nodos: `src/agents/*.js` (un archivo por nodo). Helpers compartidos
  (log, readPlan/writePlan, loadPrompt): `src/agents/common.js`.
- **LangGraph prohíbe que un nodo se llame igual que un canal de estado.**
  Por eso el nodo se llama `planner` (el canal `plan` guarda el plan.json).
- `verifying` en el estado distingue verificación por paso (`'step'`) de la
  final (`'final'`) — `fix` vuelve a `verify` o a `finalVerify` según eso.
- Todo fallo terminal va al nodo `fail` (setea `status: 'failed'`), nunca
  directo a END sin marcar estado.
- Tools: `src/tools/` (`acp.js` cliente ACP compartido, `shell.js` execa, `slug.js`,
  `install.js` install lazy por toolchain, `github.js` REST).
- Prompts versionables: `src/prompts/*.md`.
- `src/templates/AGENTS.md` se **copia a cada app generada** con las reglas
  de UI obligatorias — no confundir con el AGENTS.md de la raíz, que
  documenta el orquestador.
- `runs/<runId>/` guarda logs JSON-RPC de cada sesión ACP.
  `npm run report -- <runId|slug>` los resume en `report.md` (pasos,
  intentos, duración por sesión); sin args lista runs recientes.

## Install lazy

El install corre **lazy en background** (`src/tools/install.js`:
`startInstall`/`awaitInstall`/`isInstalling`, registry por (dir,
comando)) — overlap con planner + confirmación humana. Qué comando
corre y sobre qué manifest lo decide el `toolchain` de cada stack
activo (`installCommands(dir, stacks)` en `tools/docker.js` — hoy todo
es `npm install` sobre `package.json`; un stack python declara el
suyo). `builder`, `verifier` y `finalVerify` los awaitan antes de
tocar las deps. Si el scope tiene frontend también se pre-calienta
`npx playwright install chromium` en background (nunca se awaita; el
paso e2e lo reintenta si hace falta).

## Confirmación de plan

El nodo `confirm` usa `interrupt()` (LangGraph + `MemorySaver`): el grafo
suspende tras validar, el CLI muestra el plan y espera `[S/n]`; resume via
`Command({ resume })`. Se activa solo si stdin es TTY y no se pasó `--yes`.
Rechazar → `fail` sin ejecutar builds.

## plan.json (checkpoint dentro de cada app generada)

```json
{
  "projectName": "task-app",
  "scope": "fullstack|frontend|backend",
  "appType": "landing|orders|blog|custom",
  "idea": "...",   // restaurada por --resume (planner la persiste al crear el plan)
  "arch": "flat",  // patrón backend (--arch); resume lo restaura
  "stacks": { "frontend": "vite-react", "backend": "express-sqlite" }, // idem
  "agent": "devin",  // engine ACP que lo generó (--agent); resume lo restaura
  "deploy": { "github": true, "pages": true },  // --github/--ghpages del run; resume lo restaura
  "compliance": ["privacidad","notfound"],  // perfiles activos; resume los restaura (o los infiere si falta)
  "validated": false,
  "steps": [
    { "id": 1, "description": "...", "type": "frontend|backend|test|e2e|infra",
      "verify": "npm run build", "status": "pending", "attempts": 0 }
  ]
}
```

`verify` es un comando ejecutable en el dir del proyecto — el nodo
`verifier` lo corre con `tools/shell.run` (nunca lanza; `{ok, stderr,
timedOut}`).

En resume, `preflight` además copia los overlays de compliance que
falten (apps pre-v7 o `--compliance` nuevo) — solo archivos ausentes,
nunca pisa lo que el builder pudo personalizar.

## `--extend <slug>` — frontend → fullstack

Resume + inyección de pasos backend sobre un proyecto frontend
existente (p.ej. un diseño guardado desde la pestaña Diseñar app):

1. **CLI** (`src/index.js`): resuelve el dir como `--resume`, error si
   ya tiene `server/`, `state.extend=true`. `--idea` opcional describe
   el dominio de la API (fallback: `plan.idea`).
2. **preflight**: si `extend` y falta `server/` → `copyApiSkeleton`
   (mergea `package.partial.json` sobre el package.json existente,
   copia `server/`, appenda `.gitignore` — nunca pisa). AGENTS.md y
   Dockerfile se re-escriben por detección (`server/` → sección
   backend + `Dockerfile.fullstack`), como en cualquier resume.
3. **planner** (rama `state.extend`): re-escanea el front en vivo
   (verdad fresca: pudo mutar desde el save) y re-deriva
   `data-contract.{json,md}` en el repo de la app — el paso backend
   del plan fijo la cita como spec. Si `frontApiScan` devolvió
   endpoints, **plan fijo de 3 pasos** (backend→integración→tests)
   sin sesión del agente; si no, sesión de agente con
   `prompts/extend-backend.md` — recibe `{{frontContract}}`: los
   `/api/*` que el front YA llama (extraídos por `src/tools/front-api-scan.js`
   — fetch/api.* en `src/`; la API se implementa contra esa spec, no
   inferida) con `query`/`body`/`consume` por endpoint. Además lee `src/` para conocer los datos
   mock de la UI y appendea pasos `backend` (schema/seed/routes sobre
   el api-skeleton) + paso `frontend` de **integración** (reemplazar
   mocks por `fetch` a `/api/*`) + `test` + `e2e`. Del archivo que
   escribe el agente solo se toma la cola de steps (los `done`
   originales quedan verbatim). Después `normalizeExtendedPlan`
   (`src/tools/extend-plan.js`) aplica lo determinístico:
   `scope→fullstack`, `validated=false` (re-valida el plan fusionado),
   `stacks.backend/frontend`, sufijo canónico de keywords en pasos
   frontend (cubre requirements 'each'/`some` y el step legacy de
   saveDesign), renumeración de ids. Luego el resume común:
   `applyArch`/`applyCompliance` parchean lo que falte (misma red de
   seguridad que `repairPlan`) → validate → builder → verify → resto
   del pipeline sin cambios.
4. **Semántica de `plan.validated`**: el validator saltea los
   requirements de completitud cuando `validated === true` (lo escribe
   el validator al pasar y `saveDesign` al emitir el plan sintético) —
   el chequeo estructural corre siempre. Así un `--resume` de un
   diseño guardado no cae en `repairPlan` solo por keywords.

`finalVerify` corre la batería que arma `finalCheckCommands` desde el
`toolchain` de cada stack (build → test → e2e, dedup por comando):
hoy `npm run build` + `npx vitest run` + `npm run test:e2e` (solo si
hay frontend; backend solo vitest). Falla → loop `fix`
(finalRetries) → `fail`.

Antes de la batería emite dos artefactos post-pasos (v16): el
contract test estático por endpoint del backend (`contract-test`,
corre dentro del `npm test` de la app) y `data-contract.{json,md}`
re-derivado del código final vía `writeDataContract` cuando hay
frontend — la spec vigente es siempre la del código post-build,
nunca una copia vieja. Ambos quedan commiteados por `finalize`.

`smoke` (v13) es verificación **runtime** del artifact final, entre
`finalVerify` OK y `review`: levanta el `devCmd` del toolchain del stack
(spawn detached, kill del process group al terminar — nunca huérfano),
espera el puerto (~30s) y verifica el contrato HTTP — `GET /api/health`
→ 200, cada `GET` del `apiSurface` del stack → no-404, `/api/*`
desconocida → 404 JSON, y si existe `dist/`/`out/` → `GET /` 200 +
deep route → `index.html` (SPA fallback). Severidad por DB: **embebida
(sqlite) → estricto** — cualquier check falla → `fail`; **externa
(postgres/mysql/mongo) → warn-only en la capa de datos** — un endpoint
5xx es warn y un boot que no levanta es skip+warn, porque la regla del
workflow es que la validación nunca depende de servicios/credenciales
reales (wiring sí sigue fallando: 404s y SPA roto siempre fallan).
Frontend-only → `GET /` 200 sobre el dev server. El probe prueba
**ambos loopbacks** (`127.0.0.1` y `[::1]`): vite bindea `localhost`
y en hosts donde resuelve a `::1` (Node ≥20) escucha solo IPv6 —
un probe IPv4 puro producía boot-fail espurio con el server arriba.
Si el puerto ya está
ocupado por otro proceso → skip seguro (imposible distinguir server
propio de ajeno). Opt-out: `--no-smoke` (canal `smokeEnabled`) o
`plan.smoke === false`. El resultado queda en el canal `smokeResult`
+ history del run. Implementación: `src/tools/smoke.js` (deps
inyectables) + `src/agents/smoke.js`.

`finalize`:
1. `git init -b main` + config user + `add -A` + commit en la app.
2. `--no-push` → termina ahí.
3. `GITHUB_REPO_URL` → remote + push (repo pre-creado, SSH).
4. `--github` + `GITHUB_TOKEN` (PAT scope `repo` en .env) →
   `POST /user/repos` crea el repo, push con `http.extraHeader`
   (el token NO queda en el remote ni en logs — `sanitize()`);
   si GitHub rechaza el ref por scope `workflow` (PAT sin ese scope +
   commits que tocan `.github/workflows/`), `pushMainWithFallback`
   repunta `origin` al URL SSH del mismo repo y reintenta — la llave
   SSH del host no tiene esa limitación;
   `<buildDir>/` del stack → rama `gh-pages` (repo git propio dentro
   del dir) + `POST /repos/{o}/{r}/pages` →
   `https://<user>.github.io/<repo>/`. Solo scopes con frontend.
   Vite usa `base: './'`; stacks con `pagesBaseEnv` (Next) se
   re-buildean con `PAGES_BASE=/<repo>` antes de publicar.
5. Sin URL ni --github → commit local + aviso.

## Troubleshooting conocido

- **Playwright browsers**: en la app generada `npx playwright install
  chromium` (sin `--with-deps`, requiere sudo). Si faltan libs del SO:
  `sudo npx playwright install-deps chromium`.
- **Timeout de paso**: `DEVIN_TIMEOUT_MS` (default 15 min).
- **Chromium de Playwright**: browsers en `~/.cache/ms-playwright`
  (compartido entre apps) — una sola descarga. Si falta:
  `npx playwright install chromium` dentro de la app generada.
- **Push HTTPS a GitHub**: `http.extraHeader` con `Bearer` NO funciona —
  usar `git -c http.https://github.com.extraHeader="Authorization: Basic
  base64(x-access-token:$GITHUB_TOKEN)"` (ver `ghAuthArgs` en
  `agents/finalizer.js`). El token nunca entra al remote ni a los logs.
- **Push rechazado "without `workflow` scope"**: un PAT sin ese scope no
  puede crear/actualizar `.github/workflows/` y GitHub rechaza el ref
  entero (los skeletons traen `ci.yml` → caso frecuente).
  `pushMainWithFallback` reintenta por SSH (`git@github.com:`) — si el
  host no tiene llave SSH el error combinado queda en `lastError`;
  alternativa: agregar scope `workflow` al PAT.
- **Pages**: pushear la rama `gh-pages` suele auto-habilitar Pages; el
  POST a `/repos/{o}/{r}/pages` puede devolver 500 transitorio o 409
  "already enabled" — `enablePagesWithRetry` reintenta los 5xx (3×4s),
  un 409 o fallo persistente cae al GET de confirmación.
- **Commit en re-runs**: si la app ya tiene todo commiteado, el finalize
  salta el commit vía `git diff --cached --quiet`.

### Cap de rondas review↔fix (v13)

El loop `review → fix → finalVerify → smoke → review` tiene tope: `reviewRounds >= 2`
con issues → `finalize` (no `fix`) — cada ronda consume ~8 super-steps del grafo
(sin cap reventaba `GraphRecursionError: 25` en crash uncaught). Las re-reviews
van **scoped**: el prompt incluye los issues de la ronda anterior y pide verificar
solo esos (+ bloqueantes nuevos), no un review fresco. Los issues no corregidos
quedan en `status.json.pendingIssues` — la app shippea documentada, no colgada.
`GraphRecursionError` además se atrapa en el runner → `status: failed` limpio.
El límite de super-steps es configurable: `GRAPH_RECURSION_LIMIT` (default 150) —
el default de LangGraph (25) se agota con planes de ~8 pasos (16 super-steps
build↔verify + nodos fijos + rondas review↔fix) y el run moría con
"loop review/fix agotó el límite" aunque todo iba verde.

### Seed y DB levantable en E2E (v13)

El AGENTS.md generado exige `npm run seed` (o `seedCmd` del toolchain): el
backend puebla la DB con datos realistas de dominio — el front consume
datos reales de la API, no mocks. El nodo `smoke` intenta `docker compose
up -d` si el proyecto trae compose con servicio de DB (postgres/mysql/mongo)
antes de bootear la API — con fallback a `podman compose` en hosts sin
docker (mismo probe docker→podman que el engine de containers); sin
ninguno o con driver embebido (sqljs/sqlite) continúa tolerante.

- `--extend`: el prompt nuevo se **appendea** a `plan.idea` bajo la sección `BACKEND` — el plan conserva el prompt original del front + el del backend (`original\n\nBACKEND\n<nuevo>`).
