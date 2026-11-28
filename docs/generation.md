# Generación — verticales, stacks, arquitectura, skeletons

## Verticales (skills de generación)

`src/verticals/<nombre>/index.js` exporta `{ name, buildPlan }`. Cada
vertical es un plan determinístico — **el planner NO llama a Devin** para
verticales conocidos, solo para `appType: 'custom'`. Agregar un vertical =
nueva carpeta + registro en `src/verticals/index.js`. Las descripciones de
pasos deben contener las keywords que espera `validator.js` (vite,
playwright, vitest, express, sqlite, "reglas de UI" y —con frontend—
"privacidad"/"consentimiento"). Los pasos `frontend`
appendan `legalBlock` (`src/verticals/legal.js`): página `/privacidad`,
checkbox de consentimiento en formularios con datos personales,
prohibición de trackers sin banner, sin `dangerouslySetInnerHTML` con
datos de usuario — reforzado por las "Reglas de privacidad y seguridad"
del `src/templates/AGENTS.md` y la sección legal del README generado.

- `landing`: frontend-only, página informativa (hero/features/menú/
  footer; contacto con formulario + botón flotante WhatsApp SOLO si se
  provisto `phone` — sin número, el plan no los incluye).
  Contenido no provisto → lorem ipsum + placeholders.
- `orders`: pedidos para casas de comida; soporta `fullstack`, `frontend`
  (datos mock) y `backend`. Envío por WhatsApp solo si hay `phone` — sin
  número el pedido confirma via `POST /api/orders` (con API) o con
  confirmación local. Con backend usa el overlay
  `src/verticals/orders/api/` (schema business/categories/products/
  orders/order_items + routes) sobre el api-skeleton; el paso backend
  es generativo-lite: Devin solo personaliza seed-data.js y endpoints
  extra de la idea.
- `blog`: posts con categorías, tags (N:M) y comentarios moderados;
  soporta los 3 scopes. Overlay `src/verticals/blog/api/`: routes
  posts (`?page&limit&q&category&tag` + `/:slug`), categories, tags y
  comments (POST → `pending`, GET solo aprobados). Mismo paso backend
  generativo-lite.

## Registry de stacks

`src/stacks/` declara cada stack como datos (un archivo por stack +
`index.js` con el registro): `id`, `kind` (frontend|backend|mobile), `label`,
`skeletonDir`, `buildDir` (dir de salida del build: `dist`/`out`),
`skeletonDesc`/`agentsStack`/`agentsDb` (texto para planes y AGENTS.md de la app),
`alwaysSkeleton` (copiar skeleton aun sin vertical — p.ej. expo-mobile,
cuyo scaffolding babel/metro/nativewind es demasiado frágil para
improvisarlo por prompt), `uiDoc` (fragmento AGENTS propio en
`templates/` que reemplaza `AGENTS.ui.md` — expo-mobile usa
`AGENTS.mobile.md` con reglas React Native), `pagesBaseEnv` (env var
para re-build con basePath en Pages; solo stacks que lo necesitan),
`requirements` (reglas declarativas de validatePlan con `error` +
`prompt` equivalente) y fragmentos `readme` — `stack`/`e2eSuffix`/`dev`/
`tests` (texto del README generado), `requires` (bullets de la sección
"Requisitos" — default `- Node.js >= 20`; un stack python o con DB
externa declara los suyos), `envVars` (bullets de "Variables de entorno"
— solo si el stack los declara; el `.env.example` del skeleton es la
fuente) y `nativeBuild` (sección opcional — solo expo-mobile: `build.sh`
+ dependencias del host JDK 17–21/Android SDK).
`resolveStacks(scope, overrides)` devuelve `{ frontend, backend }`;
`planRequirements` los mergea deduplicando; `finalCheckCommands` arma
la batería de verify; `stackRuleBullets(scope)` genera las reglas que
los prompts `planner.md`/`plan-repair.md` inyectan via `{{stackRules}}`
— el prompt nunca diverge del validador porque leen la misma fuente.
Agregar un stack = nuevo archivo + entrada en el `Map` de `index.js`.

**Toolchain** (`toolchain` en cada def) — los comandos del stack que
los nodos y el dashboard ejecutan, para que nada quede acoplado a npm:

- `manifest` — archivo que delata deps a instalar (`package.json`;
  `requirements.txt`/`pyproject.toml` en un stack python).
- `installCmd` — install de deps en background (`install.js`, disparado
  por preflight con `installCommands(dir, stacks)` — corre por manifest
  presente, dedup por comando).
- `buildCmd`/`testCmd`/`e2eCmd` — batería de `finalVerify`
  (`finalCheckCommands`), en ese orden. `testCmd` también alimenta la
  acción `test` del dashboard, el README generado y el `verify`
  sintético de `saveBackend`.
- `devCmd`/`devPort` — "Correr en dev" del dashboard (`devTargets`):
  `npm run dev` :5173/:3000 en front, `npm run api` :4000 en back.
- `agentsNotes` — bullets de la sección "Notas" del AGENTS.md
  generado ({{backendNotes}}) — convenciones del stack para el
  agente que retome la app.
- `dockerfile` — variante `Dockerfile.<variant>` backend-only que
  `writeDockerFiles` copia (`backend` express, `backend-ts` nest).
- `markers` — paths (o RegExp) que delatan el backend dir
  (`hasBackendDir`): `server/` express, `nest-cli.json` nest.

**Detección** (`detect`, `detectPriority` en cada def) — identificación
de stack en un dir existente, usada por `detectStackId`/
`detectBackendStackId`/`detectOutDir`/`detectFrontend`
(`tools/docker.js`) para resume, apps sin `plan.stacks` y workspaces.
Menor `detectPriority` se evalúa primero: expo-mobile (5) antes que
todos (app.json + dep `expo` es marcador inequívoco), nest (10) antes
que express-mongo (30) porque su skeleton trae `mongodb` como dep;
nextjs (10) antes que vite-react (20) si hay ambos configs; mysql (40)
antes que postgres (50) — se desempatan por `DB_DRIVER` en `.env`.
`detectFrontendStack` evalúa kinds `frontend`+`mobile` (una app mobile
ES el frontend del proyecto). Helpers compartidos en
`src/stacks/helpers.js` (`pkgDeps`, `envValue`, `hasMarker`).

**Framework × DB**: cada def backend declara `framework` (`express`|
`nest`|`fastapi`) y `dbs` cubiertas — `resolveBackendStackId(fw, db)
→ stackId` (combo inválido → null; fastapi+mongo queda fase 2) y
`backendMatrix()` arma la matriz para los pickers. El form Fullstack
y el Backend tab muestran **2 selects** (framework + db filtrada por
compat) y la API resuelve el stackId (`backendFramework`/`backendDb`
en POST /api/runs y POST /api/backend — `stackBackend`/`stackId`
directos siguen aceptándose por back-compat).

**Mobile (kind `mobile`)**: `expo-mobile` ocupa el slot *frontend* del
plan — `--stack-frontend expo-mobile`, `plan.stacks.frontend`,
`scope:'frontend'` en POST /api/runs y `detectFrontendStack` lo tratan
como frontend (preview web vía `react-native-web` en :8081 + Playwright
headless sobre ese render; `buildCmd` es solo un smoke de bundle web,
el APK nativo es fase opt-in fuera del toolchain — la firma para
Play Store está documentada en `src/templates/AGENTS.mobile.md`:
EAS Build como vía recomendada (keystore auto-gestionado en la
cuenta Expo) o build local con `keytool` + keystore en `keys/`
gitignored y passwords por env vars). Tres cortes
determinísticos: los **verticales web no aplican** (appType queda
`custom` — vertical explícito = error 400/exit 2), los **perfiles de
compliance web se ignoran** (validator + planner los filtran) y su
skeleton se copia siempre (`alwaysSkeleton`) con `AGENTS.mobile.md`
como fragmento UI. Además `stackRuleBullets` emite un bloque de
traducción web→mobile cuando el frontend es `kind:'mobile'`
(componentes RN vs DOM, `appType` siempre custom, verifies que no
cuelgan — `npx tsc`/`test -f`, nunca `npm run web`): sin esas reglas
el planner genera patrones DOM en un plan de React Native.

**APK local incluido**: el skeleton shippea `build.sh` +
`scripts/fix-signing.py` (vía `cpSync` — llega tanto al run del
pipeline como al guardado de la pestaña Mobile) y el README generado
lleva la sección "Build nativo (APK/AAB)" (`readme.nativeBuild` del
stack → `{{nativeBuild}}`). `build.sh` hace preflight propio:
auto-detecta `ANDROID_HOME` (`~/Android/Sdk`), suma `platform-tools`
al PATH si falta `adb` y **exige Java 17–21** (respeta `JAVA_HOME`,
rechaza el 25 del sistema con hint de export). `bash build.sh
test --no-install` → APK debug sin keystore; `staging`/`production`
generan keystore en `keys/<env>/` + `credentials.json` y firman vía
`MYAPP_UPLOAD_*` en `android/gradle.properties` (todo gitignored).

### Entorno Android del host (`build.sh` / emulador)

El toolchain nativo vive en el host (sin sudo para el SDK; el JDK
entra por apt). Estado instalado en el host de referencia:

- **JDK 17** por apt en `/usr/lib/jvm/java-17-openjdk-amd64` —
  AGP/Gradle exigen Java 17–21 y `build.sh` **rechaza 25** (el
  `java` default del sistema). No hace falta cambiar el default:
  Gradle obedece `JAVA_HOME`, alcanza
  `export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64` antes de
  correr el build (o en `~/.bashrc`).
- **Android SDK** en `~/Android/Sdk`: cmdline-tools
  (`dl.google.com/android/repository/commandlinetools-linux-*_latest.zip`
  → `cmdline-tools/latest/`), más `sdkmanager "platform-tools"
  "platforms;android-36" "build-tools;35.0.0"` (API 36 es el
  compileSdk de Expo SDK 54) y `yes | sdkmanager --licenses`.
- Env opcional en `~/.bashrc`: `ANDROID_HOME=~/Android/Sdk` (+
  `ANDROID_SDK_ROOT`), `PATH` += `platform-tools` — `build.sh`
  auto-detecta el SDK y suma adb solo si no están exportados.

**Emulador** (opcional — el gate del pipeline es preview web, no lo
usa): sin Android Studio no hay AVD Manager gráfico; se maneja por
CLI. Requiere `/dev/kvm` accesible (aceleración hardware).

```bash
sdkmanager --list | grep system-images   # imágenes descargables
# variantes: default (AOSP), google_apis (Play Services),
# google_apis_playstore (Play Store) — la más útil para probar apps
sdkmanager "emulator" "system-images;android-35;google_apis_playstore;x86_64"
avdmanager create avd -n pixel7 \
  -k "system-images;android-35;google_apis_playstore;x86_64" -d "pixel_7"
emulator -list-avds          # AVDs creados (`avdmanager list avd` = detalle)
emulator -avd pixel7         # lanzar
```

**Teclado virtual en el AVD**: si al tocar un `TextInput` el teclado
no abre, no es bug de la app — el AVD está reportando teclado físico
(`hw.keyboard = yes` en `~/.android/avd/<avd>.avd/config.ini`, o
"Extended Controls → Settings → Enable on-screen keyboard" apagado)
y Android oculta el IME permanentemente, inclusive en pantallas
`presentation: 'modal'`. Diagnóstico:
`adb shell dumpsys input_method | grep mInputShown` tras tocar el
campo (`false` con `mServedView=DecorView` = IME suprimido). Fix en
caliente, sin reboot:
`adb shell settings put secure show_ime_with_hard_keyboard 1`; fix
persistente: `hw.keyboard = no` + cold boot.

**Selección**: flags `--stack-frontend <id>` / `--stack-backend <id>`
(o pregunta interactiva) → `state.stackFrontend/stackBackend` →
`plan.stacks` (persistido por planner; resume lo restaura igual que
`plan.arch` — ídem `plan.deploy` con `--github`/`--ghpages`: un resume
sin flags de deploy reusa lo que el run original eligió; un
`--github`/`--no-push` explícito lo overridea). `stacksFor(state)` resuelve el stack efectivo en cada
nodo: plan.stacks > flags > defaults. Frontends: `vite-react`
(default), `nextjs`. Backend: `express-sqlite` (default),
`express-postgres`, `express-mysql`, `express-mongo`,
`nest-typeorm` (fullstack desde v13 #5 — el código backend vive en `server/` y tsc emite a `dist-server/` para no colisionar con `src/` ni `dist/` de vite; antes era backend-only porque dist/ colisionaba
y necesita `Dockerfile.backend-ts` con build stage tsc; `db.js`→
`server/database.module.ts` con TypeORM por `DB_TYPE`), `fastapi`
(**Python** — primer stack no-Node: el `installCmd` crea `.venv/` en el
proyecto (`python3 -m venv .venv` — pip del sistema es PEP 668) y los
bins se invocan por `.venv/bin/` — `devCmd` `.venv/bin/uvicorn`,
`testCmd` `.venv/bin/python -m pytest` — sobre `requirements.txt`,
ver abajo) — los express sql comparten
`api-skeleton-sql` (pool + `q()` con `?`→`$n` normalizado + schema por
driver + `.env.example` con `DB_*`); mongo usa `api-skeleton-mongo`
(`col(name)` del driver nativo + `MONGO_URI`/`MONGO_DB`, schemaless).
Los verticales `orders`/`blog` solo aplican a `express-sqlite` — con
otro stack el app-type queda `custom` (gate en enqueue/CLI/form).

## Patrones de arquitectura de backend

`src/arch/` declara cada patrón como datos (`flat`, `mvc`, `layers`,
`feature` + `index.js` con `resolveArch`/`applyArch`/`archRuleBullet`/
`archInstructionsFor`/`archAgentsRulesFor` — estos dos últimos eligen
la variante `*Fastapi` del texto cuando el stack destino es python).
Cada def puede declarar `instructionsFastapi`/`agentsRulesFastapi`
(layout `app/`); sin ellos se usa el texto Node (`server/`).
Flag `--arch <id>` (o pregunta interactiva cuando el scope tiene
backend — también picker en la pestaña Backend, que lo persiste en
`backend-state.json` y lo inyecta al prompt del experto como
convención); `state.arch` → `plan.arch` persiste (resume lo restaura).
`applyArch(plan, arch)` garantiza que cada paso `backend` declare su
patrón: respeta descripciones que ya dicen "arquitectura <id>" y
appenda el bloque canónico a las que no — funciona igual para planes
de verticales y planes escritos por Devin (custom). El validator exige
la mención cuando `plan.arch` está declarado. Invariante:
`server/routes/<name>.js` siempre existe como punto de montaje — lo
que cambia es cuánta lógica vive ahí (flat = todo; mvc/layers/feature
= routes finos que delegan a controllers/models/services/modules).
Preflight appenda `agentsRules` del patrón al AGENTS.md de la app
generada — es el contrato que builder/fixer/reviewer leen.

## Registry de cumplimiento

`src/compliance/` declara cada perfil legal/de seguridad como datos
(`privacidad`, `notfound`, `cookies`, `terminos`, `pagos`, `auth`,
`menores`, `fiscal`):
`promptBlock` (bloque canónico inyectado en la descripción de un paso),
`requirements` (misma forma que los de stacks — `check`/`type`/`keywords`/
`error` + `prompt` equivalente), `infer` opcional (regex de detección
sobre la idea) y `overlayDir` opcional (`src/compliance/overlays/<id>/`
— archivos que preflight copia al proyecto cuando el perfil está
activo, p.ej. `CookieBanner.jsx`/`AgeGate.jsx`/`LegalPages.jsx` en
`src/components/` y `legal.config.js` en `src/` (fiscal): componentes
listos para integrar, no prompt-only). `resolveCompliance` arma la lista de perfiles activos:
**base siempre** (`privacidad`+`notfound` cuando el scope tiene
frontend — el usuario no tiene que pedirlos) + inferidos por la idea +
explícitos del flag `--compliance a,b,c` (aditivo — nunca quita la
base; id inválido → exit 2). El scope filtra: `auth` solo si hay
backend; `privacidad`/`notfound`/`cookies`/`terminos`/`menores`/`fiscal` solo
si hay frontend. `fiscal` se infiere por la idea (tienda/venta/pedidos/
facturación — Ley 22.802): su overlay copia `src/legal.config.js`
(`LEGAL_INFO` — un solo archivo que el cliente edita) +
`LegalPages.jsx` (`FiscalFooter`, `PrivacidadPage`, `TerminosPage`,
`ArrepentimientoSection` — interpolan LEGAL_INFO, campos vacíos no
renderizan, sin react-markdown ni dangerouslySetInnerHTML); el
promptBlock ordena montar footer en todas las páginas + páginas
/privacidad /terminos + arrepentimiento (Ley 24.240, 10 días) e
"IVA incluido" cuando hay venta online.

`applyCompliance(plan, ids)` corre en el planner junto a `applyArch`:
si algún paso del tipo requerido ya cubre las keywords del perfil lo
respeta; si no, appenda el `promptBlock` canónico al paso relevante.
Funciona igual para planes de verticales (donde `legalBlock` ya cubre
`privacidad` — no se duplica) y planes `custom` escritos por Devin.
`plan.compliance` persiste; `complianceFor` resuelve la precedencia
flag > plan > inferencia — el resume restaura como `plan.stacks`. Los
bullets llegan a `planner.md`/`plan-repair.md` merged en `stackRules`:
una sola fuente para validator y prompts. El `reviewer.md` incluye el
check "perfiles declarados en `plan.compliance` implementados". El
dashboard expone `compliance` en `GET /api/options` y lo acepta en
`POST /api/runs`. Agregar un perfil = nuevo archivo + entrada en el
`Map` de `index.js`.

## Skeleton de app

`src/templates/app-skeleton/` es un proyecto Vite+React+Tailwind+Vitest+
Playwright **funcional** que `preflight` copia a la app generada cuando el
vertical tiene frontend (scope ≠ backend) y reemplaza `__APP_NAME__`.
El builder nunca hace scaffolding desde cero.
Nota: `vite.config.js` excluye `e2e/**` de Vitest — sin eso Vitest intenta
correr los specs de Playwright y falla. Además proxea `/api` y `/uploads`
a :4000 (config muerta si el scope no tiene backend).

`src/templates/app-skeleton-next/` es la variante Next.js 15 + React 19
(App Router, `output: 'export'` → `out/`): mismo contrato de scripts
(`build`/`test`/`test:e2e`), `vitest.config.mjs` excluye `e2e/**`, y el
proxy de dev a :4000 vive en los `rewrites` de `next.config.mjs` (solo
`NODE_ENV=development` — el export no los soporta). `basePath:
process.env.PAGES_BASE` permite el re-build para GitHub Pages.

`src/templates/api-skeleton/` es el equivalente de backend: Express 5 +
better-sqlite3 + multer, auto-mount de `server/routes/<name>.js` en
`/api/<name>`, `schema.sql` + `seed-data.js` (seed solo si la tabla está
vacía), `POST /api/uploads` → `/uploads/<file>` (whitelist por
extensión — SVG fuera, XSS same-origin), request logging propio
(`server/log.js` — línea `método url status ms` por request, así los
logs del container/dev-run muestran tráfico real) y `server/security.js`
(headers nosniff/X-Frame-Options/Referrer-Policy + rate limit in-memory
20/min por IP solo en métodos de escritura + `capString` para campos
libres; error handler: 500s responden genérico). `preflight` lo copia
cuando el scope tiene backend (standalone si scope=backend — el
`package.partial.json` pasa a `package.json`; overlay sobre app-skeleton
si fullstack — mergea deps/scripts). `package.partial.json` y
`gitignore.partial` son **opcionales**: un skeleton no-Node no los trae
y `copyApiSkeleton` igual aplica la copia. Si el vertical tiene
`src/verticals/<v>/api/` (schema.sql, seed-data.js, routes/) se copia
encima de `server/`. También aplica a `appType: 'custom'` con backend.
Secretos: `.env` (gitignored) leído via `dotenv/config` en
`server/index.js`; `.env.example` commiteado declara las variables.
`app.js` además sirve `<proyecto>/dist/` u `<proyecto>/out/` estático +
SPA fallback GET cuando `index.html` existe en alguno (deploy
single-server y Docker).

`src/templates/fastapi-skeleton-mongo/` es la variante MongoDB del
skeleton anterior (stack `fastapi-mongo`, `framework:'fastapi' +
dbs:['mongo']` — última celda de la matriz): ODMantic sobre Motor
(async — `app/db.py` arma `AsyncIOMotorClient`/`AIOEngine` por
`MONGO_URI`/`MONGO_DB`), los `app/models.py` son `odmantic.Model`
(pydantic — van directo como `response_model`, sin `schemas.py`),
routers async (`await engine.find/save/delete`, ids `ObjectId`), y
los tests usan `mongomock-motor` (self-contained — mongomock no
soporta sessions, así que el test reimplementa las writes de
ODMantic directo sobre la collection). Comparte `main.py`
(auto-mount, CORS, SPA fallback, `/api/health`), toolchain python y
`Dockerfile.python`/`fullstack-python` con `fastapi`; `detect` gana
por `odmantic|motor` en requirements (prioridad mayor que `fastapi`
— mismo patrón nest-vs-mongo).

`src/templates/fastapi-skeleton/` es el skeleton del stack no-Node:
FastAPI + SQLAlchemy sobre `app/` — `main.py` con auto-mount de
`app/routers/<name>.py` (exporta `router` → `/api/<name>`, igual que
express), `/api/health`, CORS, request log + security headers + rate
limit por IP en escritura (espejo de `security.js`/`log.js`), `/api/*`
404 JSON, y `dist/` u `out/` estático + SPA fallback si existe el
build del front. `app/db.py` arma engine/session/Base por
`DATABASE_URL` en `.env` (sqlite local default; postgres/mysql por
URL — el driver pip se declara comentado en `requirements.txt`),
`app/models.py` entities, `app/schemas.py` Pydantic, `app/seed.py`
seed idempotente.

Migraciones con **Alembic** incluidas de fábrica: `alembic.ini` +
`alembic/` (`env.py` resuelve la URL por `config.attributes['engine']`
→ `DATABASE_URL` → `sqlalchemy.url` del ini; `versions/` arranca
vacía con `.gitkeep`). `init_db()` corre `run_migrations()` al
arrancar: con revisiones aplica `upgrade head`; sin revisiones cae a
`create_all` (skeleton recién copiado); y una DB legacy con tablas
pero sin `alembic_version` se completa con `create_all` + `stamp
head`. El requirement `alembic` del stack exige un paso del plan que
genere la baseline autogenerada contra DB limpia — `validatePlan`
rechaza planes fastapi sin paso que mencione alembic.

Tests pytest + TestClient en `tests/`
(`conftest.py` raíz para que `import app` resuelva). No trae
`package.partial.json` — `copyApiSkeleton` lo tolera desde v12 #1.

Los 4 skeletons incluyen `.github/workflows/ci.yml` (node o python
según stack — `npm ci` + audit + test / pip + pip-audit + pytest; el
de fastapi corre el lado npm solo si hay `package.json`) — la app
generada nace con CI de seguridad propia si se pushea a GitHub.

## Component kit pre-styled (v13)

El `app-skeleton` trae `src/components/ui.jsx` — bloques genéricos
(`Section`, `Navbar`, `Hero`, `Card`, `StatCard`, `EmptyState`,
`ErrorState`, `FormShell` con submit gateado, `CTA`) que el agente
compone y parametriza en vez de escribir Tailwind desde cero: piso de
calidad consistente y menos retrabajos del fixer. `AGENTS.ui.md`
documenta el kit; `ui-kit.test.jsx` lo smokea dentro del `npm test`
de cada app.

## Prompt pruning por relevancia (v13)

El `AGENTS.md` que recibe cada agente se arma por secciones según el
run real: `AGENTS.ui.md` (reglas UI + guía de diseño) solo con
frontend; `AGENTS.whatsapp.md` solo si `appType === 'orders'` o la
idea menciona WhatsApp — ~30% menos texto inyectado por llamada.

## Contract test por endpoint (v13)

En `finalVerify` (post-pasos, sobre el dominio real) se emite un test
estático por endpoint del `apiSurfaceFor` — `test/api-contract.test.js`
(vitest) o `test_api_contract.py` (pytest): cada ruta debe existir y
seguir registrada. Corre dentro del `npm test`/`pytest` de la app y
viaja con ella — el agente solo escribe tests de dominio.

## Dockerfile por app

Preflight escribe `Dockerfile` + `.dockerignore` en cada app generada
(`src/tools/docker.js` + templates en `src/templates/docker/`):
variante `backend` (node slim, solo `server/`), `backend-ts` (nest,
stage tsc → `dist/`), `python` (fastapi slim, uvicorn :4000),
`fullstack` (build del frontend → `dist|out/` servido por el mismo
Express), `fullstack-python` (build node → `dist|out/` servido por
FastAPI — lo elige `toolchain.dockerfileFullstack`), `frontend`
(build → nginx:alpine + `nginx.conf` con SPA fallback). El dir de
salida viene de `stack.buildDir` (placeholder `@OUT_DIR@` en los
templates); `@ALEMBIC@` (línea propia de los templates python)
despliega los `COPY alembic.ini + alembic/` solo si el proyecto trae
`alembic.ini` — el template es compartido con `fastapi-mongo`, que
no tiene migraciones. El Dockerfile se escribe DESPUÉS de copiar el
skeleton para ver los archivos reales. En `--resume` la variante y
el outDir se detectan por el
filesystem (`vite.config.js`/`next.config.*`/`server/`). Los `FROM`
usan nombres fully-qualified (`docker.io/library/...`) — podman sin
unqualified-search registries rechaza short-names (docker los
resuelve igual, no cambia nada).
`--verify-docker` corre `docker build` en `finalVerify` con el engine
detectado (docker → podman; ausente → omite sin fallar).

## Stack de las apps generadas

Frontend: React+Vite+Tailwind (`vite-react`, default) o Next.js+React+
Tailwind (`nextjs`, static export). Backend: Express (sqlite/postgres/
mysql/mongo), NestJS+TypeORM o FastAPI+SQLAlchemy (Python). Testing:
Vitest/pytest / Playwright (e2e solo si hay frontend). Ver
`src/templates/AGENTS.md` para las reglas de UI que el código
generado debe cumplir y que Playwright verifica.

### Imágenes en apps generadas (v13)

Solo fuentes con licencia de uso comercial + redistribución (Unsplash/Pexels/Pixabay); el agente **descarga** a `public/images/` (no hotlink — la request de terceros filtraría IP del visitante y el URL podría rotar) y registra fuente+licencia en `public/images/LICENSES.txt`. Regla inyectada vía `AGENTS.ui.md` cuando hay frontend — la whitelist de dominios vive en `src/tools/image-policy.js` (`IMAGE_SOURCES`), agregar una fuente = una línea. Si ninguna
fuente libre aplica → `public/images/placeholder.svg` (asset propio del
skeleton, dashed "Seleccionar imagen" — el usuario lo reemplaza).

`frontApiScan` además captura por endpoint los campos que el front consume (`consumes[{name,type}]` — hint por uso: `.map(`→array, `.toFixed`→number), keys del body literal (`sends` — una variable → `[]`), keys del query string (`query`) y archivos que llaman (`calledFrom`). El extend contract muestra `GET /api/x → consume: a, b` para que el backend extienda con el DTO exacto. `buildContract(dir,{stack})` envuelve el scan en el documento versionado `data-contract.json` (`{version, generatedAt, _note, frontend, endpoints[]}` — best-effort declarado, no schema formal).

**Emisión del contrato** (`src/tools/data-contract.js::writeDataContract` — escribe `data-contract.json` + `data-contract.md`, solo si hay endpoints > 0): al **archivar** un diseño web → `design-library/<slug>/`; al **guardar como app** (`saveDesign`/`saveDesignAttach`) → `generated-apps/<slug>/` commiteado con la app. Es artefacto derivado — se re-deriva del código en cada emisión, nunca se edita a mano.
