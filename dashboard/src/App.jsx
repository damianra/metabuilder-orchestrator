import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, Bell, BellOff, Boxes, Cpu, DraftingCompass, LayoutList, Palette, ServerCog, Smartphone, Store } from 'lucide-react';
import { api } from './api.js';
import { diffFinished, notifyFinished, snapshotStatuses } from './notifications.js';
import NewAppForm from './components/NewAppForm.jsx';
import ProjectList from './components/ProjectList.jsx';
import ProjectDetail from './components/ProjectDetail.jsx';
import QueuePanel from './components/QueuePanel.jsx';
import SetupGate from './components/SetupGate.jsx';
import DesignTab from './components/DesignTab.jsx';
import BackendTab from './components/BackendTab.jsx';
import MobileTab from './components/MobileTab.jsx';
import LibraryTab from './components/LibraryTab.jsx';
import LibraryDetail from './components/LibraryDetail.jsx';
import PymeWizard from './components/PymeWizard.jsx';

const parseHash = () => {
  const m = window.location.hash.match(/^#\/p\/([a-z0-9-]+)/);
  if (m) return { view: 'detail', slug: m[1] };
  const l = window.location.hash.match(/^#\/lib\/([a-z0-9-]+)/);
  if (l) return { view: 'libDetail', slug: l[1] };
  const c = window.location.hash.match(/[?&]clone=([a-z0-9-]+)/)?.[1] ?? null;
  // ?attach=<slug> viene del detalle de un proyecto backend → diseño
  // con el backend destino ya seleccionado (attach front).
  const a = window.location.hash.match(/[?&]attach=([a-z0-9-]+)/)?.[1] ?? null;
  if (window.location.hash.startsWith('#/backend')) return { view: 'list', clone: c };
  if (window.location.hash.startsWith('#/mobile')) return { view: 'mobile', clone: c };
  if (window.location.hash.startsWith('#/fullstack')) return { view: 'fullstack', clone: c };
  if (window.location.hash.startsWith('#/pyme')) return { view: 'pyme' };
  if (window.location.hash.startsWith('#/proyectos')) return { view: 'projects', clone: c };
  if (window.location.hash.startsWith('#/archivados')) return { view: 'archivados', clone: c };
  return { view: 'design', attach: a }; // landing = Diseñar app (#/ y #/design)
};

export default function App() {
  const [route, setRoute] = useState(parseHash);
  const [projects, setProjects] = useState([]);
  const [jobs, setJobs] = useState([]);
  // Ids de stacks kind mobile — el clone de una app mobile enruta
  // al tab Mobile (membership, no id hardcodeado).
  const [mobileIds, setMobileIds] = useState([]);
  const [worker, setWorker] = useState(null);
  const [apiDown, setApiDown] = useState(false);
  // undefined = cargando, null = sin motor configurado → setup gate
  const [engine, setEngine] = useState(undefined);
  const [gateOpen, setGateOpen] = useState(false);
  // null = aún no hubo poll de jobs → sin notificaciones en la 1ra carga
  const prevJobs = useRef(null);
  const [notifPerm, setNotifPerm] = useState(() =>
    'Notification' in window ? Notification.permission : 'unsupported',
  );

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Clone: enruta al tab según el scope del proyecto origen —
  // backend → tab Backend (#/), resto → tab Fullstack (#/fullstack).
  useEffect(() => {
    if (!route.clone) return;
    api
      .project(route.clone)
      .then((p) => {
        // Mobile es scope frontend pero vive en su propio tab — un
        // stack frontend de kind mobile enruta ahí. El param ?clone se
        // descarta a propósito: MobileTab es un chat de sesión (no un
        // formulario con prefill) — el clone solo fija el tab correcto.
        const want = mobileIds.includes(p?.stacks?.frontend)
          ? '#/mobile'
          : p?.scope === 'fullstack'
            ? '#/fullstack'
            : '#/backend';
        if (!window.location.hash.startsWith(want)) {
          window.location.hash = `${want}?clone=${route.clone}`;
        }
      })
      .catch(() => {});
    // mobileIds entra a deps: si options resolvió después del
    // redirect por scope (mobileIds aún vacío), el segundo intento
    // con la lista cargada enruta al tab correcto.
  }, [route.clone, mobileIds]);

  const refresh = useCallback(async () => {
    try {
      const [p, j, o] = await Promise.all([api.projects(), api.jobs(), api.options()]);
      setProjects(p);
      setJobs(j.jobs ?? []);
      setWorker(j.worker ?? null);
      setEngine(o.engine ?? null);
      setMobileIds(o.stacks?.mobile ?? []);
      setApiDown(false);
    } catch {
      setApiDown(true);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [refresh]);

  // Cada poll compara con el snapshot anterior: el que pasó a terminal
  // dispara un Notification del OS (solo si el permiso está y la pestaña
  // está en background — si la mirás, ya ves el chip cambiar).
  useEffect(() => {
    for (const j of diffFinished(prevJobs.current, jobs)) notifyFinished(j);
    prevJobs.current = snapshotStatuses(jobs);
  }, [jobs]);

  const running = jobs.filter((j) => j.status === 'running').length;
  const queued = jobs.filter((j) => j.status === 'pending').length;

  // Tema + motif por área — cada tab se siente en su territorio:
  // diseño = estudio azul, backend = ciudad nocturna gold, mobile =
  // taller emerald, fullstack = arquitectura amber, pyme = vidriera
  // violet, detalle = neutro, archivados = estilo Parrot OS (dark +
  // cyan geométrico/terminal).
  const theme = {
    design: 'theme-design motif-studio',
    list: 'theme-backend motif-gotham',
    fullstack: 'theme-fullstack motif-stack',
    mobile: 'theme-mobile motif-mobile',
    pyme: 'theme-pyme motif-shop',
    detail: 'theme-neutral',
    projects: 'theme-neutral',
    archivados: 'theme-parrot motif-parrot',
    libDetail: 'theme-parrot motif-parrot',
  }[route.view];

  return (
    <div className={`min-h-screen ${theme}`}>
      <header className="border-b border-accent-500/40 bg-slate-900">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <a href="#/" className="flex items-center gap-2 font-bold tracking-tight text-slate-100">
            <Boxes size={20} className="text-accent-600" /> MetaBuilder
            <span className="font-glyph text-[10px] font-normal text-slate-400">//orchestrator</span>
          </a>
          <div className="flex items-center gap-3 text-xs text-slate-400">
            {notifPerm === 'default' && (
              <button
                title="Notificaciones del browser al terminar un run"
                onClick={async () => setNotifPerm(await Notification.requestPermission())}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-slate-400 ring-1 ring-accent-500/50 hover:bg-slate-950"
              >
                <Bell size={13} /> avisar al terminar
              </button>
            )}
            {notifPerm === 'granted' && (
              <span title="Notificaciones activas — avisa al terminar un run con la pestaña en background" className="inline-flex items-center gap-1 text-slate-400">
                <Bell size={13} className="text-emerald-400" /> avisos on
              </span>
            )}
            {notifPerm === 'denied' && (
              <span title="Notificaciones bloqueadas por el navegador" className="inline-flex items-center gap-1 text-slate-400">
                <BellOff size={13} />
              </span>
            )}
            {engine && (
              <button
                title="Cambiar motor de agente"
                onClick={() => setGateOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-slate-400 ring-1 ring-accent-500/50 hover:bg-slate-950"
              >
                <Cpu size={13} /> motor: {engine}
              </button>
            )}
            {running > 0 && <span className="text-accent-300 font-semibold">{running} corriendo</span>}
            {queued > 0 && <span>{queued} en cola</span>}
            <span className={`inline-flex items-center gap-1.5 ${apiDown ? 'text-red-400' : 'text-emerald-400'}`}>
              <span className={`h-2 w-2 rounded-full ${apiDown ? 'bg-red-500' : 'bg-emerald-500'}`} />
              api {apiDown ? 'caída' : 'ok'}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-6 py-6">
        {!apiDown && (engine === null || gateOpen) && engine !== undefined && (
          <SetupGate
            current={engine}
            onDone={(e) => {
              setEngine(e);
              setGateOpen(false);
              refresh();
            }}
          />
        )}
        {apiDown && (
          <p className="rounded-lg bg-amber-500/10 px-4 py-2 text-sm text-amber-300 ring-1 ring-amber-500/40">
            La API no responde — levantala con <code className="font-mono">npm run dashboard</code>.
          </p>
        )}
        {engine !== null && !gateOpen && !['detail', 'libDetail'].includes(route.view) && (
          <nav className="flex gap-1 rounded-lg bg-slate-900 p-1 ring-1 ring-accent-500/40 glow-card">
            {[
              ['pyme', 'PyME', '#/pyme', Store],
              ['design', 'Diseñar app', '#/', Palette],
              ['list', 'Backend', '#/backend', ServerCog],
              ['fullstack', 'Fullstack', '#/fullstack', DraftingCompass],
              ['mobile', 'Mobile', '#/mobile', Smartphone],
            ].map(([v, label, href, Icon]) => (
              <a
                key={v}
                href={href}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${
                  route.view === v
                    ? 'bg-accent-500 text-slate-950 glow-card font-bold'
                    : 'text-slate-400 hover:bg-slate-800'
                }`}
              >
                <Icon size={14} /> {label}
              </a>
            ))}
            {/* Proyectos/Archivados: separados a la derecha — son
                inventario, no una tarea como los otros tabs */}
            <a
              href="#/archivados"
              className={`ml-auto flex items-center gap-1.5 rounded-lg border-l border-accent-500/40 px-3 py-1.5 pl-4 text-sm font-semibold ${
                route.view === 'archivados'
                  ? 'bg-accent-500 text-slate-950 glow-card font-bold'
                  : 'text-slate-400 hover:bg-slate-800'
              }`}
            >
              <Archive size={14} /> Archivados
            </a>
            <a
              href="#/proyectos"
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${
                route.view === 'projects'
                  ? 'bg-accent-500 text-slate-950 glow-card font-bold'
                  : 'text-slate-400 hover:bg-slate-800'
              }`}
            >
              <LayoutList size={14} /> Proyectos
            </a>
          </nav>
        )}
        {engine !== null && !gateOpen && (
          <div key={route.view} className="animate-view-enter space-y-5">
          {route.view === 'detail' ? (
            <ProjectDetail slug={route.slug} onChanged={refresh} />
          ) : route.view === 'libDetail' ? (
            <LibraryDetail slug={route.slug} />
          ) : route.view === 'archivados' ? (
            <LibraryTab />
          ) : route.view === 'design' ? (
            <DesignTab
              attachSlug={route.attach}
              onSaved={(slug) => {
                // Guardado → detalle del proyecto: ahí vive "agregar
                // backend" para completar el flujo diseño→fullstack.
                window.location.hash = `#/p/${slug}`;
                refresh();
              }}
            />
          ) : route.view === 'fullstack' ? (
            // Tab "Fullstack": el formulario existente, scope fijo —
            // genera front+back en un solo run (la vía rápida).
            <NewAppForm fixedScope="fullstack" onEnqueued={refresh} cloneSlug={route.clone} />
          ) : route.view === 'pyme' ? (
            // Tab "PyME": wizard guiado de 5 pasos para usuarios de
            // negocio — presets por tipo de comercio sobre
            // enqueueRun/options/jobs (sin iframe del Design Studio).
            <PymeWizard onEnqueued={refresh} />
          ) : route.view === 'mobile' ? (
            // Tab "Mobile": chat diseñador mobile sobre mobile-work/
            // (espejo de Diseñar app) con preview Expo Web en marco.
            <MobileTab
              onSaved={(slug) => {
                window.location.hash = `#/p/${slug}`;
                refresh();
              }}
            />
          ) : route.view === 'projects' ? (
            <>
              <QueuePanel jobs={jobs} worker={worker} onChanged={refresh} />
              <ProjectList projects={projects} />
            </>
          ) : (
            <BackendTab
              onSaved={(slug) => {
                window.location.hash = `#/p/${slug}`;
                refresh();
              }}
            />
          )}
          </div>
        )}
      </main>
    </div>
  );
}
