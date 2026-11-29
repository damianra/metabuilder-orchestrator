import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  CalendarCheck,
  CircleCheckBig,
  ClipboardList,
  ExternalLink,
  Eye,
  LoaderCircle,
  Newspaper,
  Palette,
  Plus,
  Save,
  Send,
  ShoppingBag,
  Sparkles,
  Store,
} from 'lucide-react';
import { api } from '../api.js';

// Wizard PyME (v16 #13): alta guiada para usuarios de negocio —
// 7 pasos sobre los endpoints existentes: runs (options/enqueueRun/
// jobs) o la sesión de diseño embebida (design*/save con compliance).

// Misma lógica que src/tools/slug.js — POST /api/runs exige `name` ya
// slugificado (SLUG_RE) pero el nombre de negocio es texto libre.
const slugify = (text) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'app';
// Cada preset mapea un tipo de comercio a vertical + scope +
// compliance + idea base; el usuario solo completa sus datos.

const PRESETS = [
  {
    id: 'tienda',
    icon: ShoppingBag,
    label: 'Tienda / catálogo',
    desc: 'Vender productos con pedidos online',
    appType: 'orders',
    scope: 'fullstack',
    compliance: ['terminos', 'pagos'],
    idea: (n) =>
      `Tienda online "${n}": catálogo de productos con buscador y filtros, carrito y pedidos con confirmación.`,
  },
  {
    id: 'servicios',
    icon: Briefcase,
    label: 'Servicios / página web',
    desc: 'Presentar el negocio y captar consultas',
    appType: 'landing',
    scope: 'frontend',
    compliance: [],
    idea: (n) =>
      `Landing de servicios para "${n}": propuesta de valor, servicios, testimonios y contacto.`,
  },
  {
    id: 'reservas',
    icon: CalendarCheck,
    label: 'Reservas / turnos',
    desc: 'Agenda con solicitudes de turno',
    appType: 'custom',
    scope: 'fullstack',
    compliance: [],
    idea: (n) =>
      `App de reservas para "${n}": servicios con turnos disponibles, solicitud y confirmación.`,
  },
  {
    id: 'contenido',
    icon: Newspaper,
    label: 'Contenido / blog',
    desc: 'Publicar artículos y novedades',
    appType: 'blog',
    scope: 'fullstack',
    compliance: ['terminos'],
    idea: (n) => `Blog para "${n}": artículos con categorías, buscador y página de contacto.`,
  },
];

const STEP_LABELS = ['Tipo de negocio', 'Tus datos', 'Tu marca', 'Opciones', 'Confirmar', 'Diseño', 'Listo'];
const STYLES = ['Moderno', 'Cálido', 'Minimalista', 'Elegante', 'Divertido'];

// Ids del registry de compliance → lenguaje de negocio (los chips
// crudos 'terminos'/'pagos'/'fiscal' no le dicen nada a un comerciante).
const COMPLIANCE_LABELS = {
  cookies: 'Aviso de cookies',
  terminos: 'Términos y condiciones',
  pagos: 'Pagos online',
  auth: 'Login de usuarios',
  fiscal: 'Datos fiscales (CUIT, razón social)',
};
const complianceLabel = (id) => COMPLIANCE_LABELS[id] ?? id;

// Status del job en lenguaje llano — 'running'/'pending' son jerga.
const JOB_LABELS = {
  pending: 'en cola',
  running: 'generando',
  cancelling: 'cancelando',
  done: '¡lista!',
  failed: 'falló',
  cancelled: 'cancelada',
};

const input =
  'w-full rounded-lg bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500 ring-1 ring-accent-500/50 focus:ring-2 focus:ring-accent-500 outline-none';
const btn =
  'inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed';

export default function PymeWizard({ onEnqueued }) {
  const [step, setStep] = useState(0);
  const [preset, setPreset] = useState(null);
  const [options, setOptions] = useState(null);
  const [form, setForm] = useState({
    name: '', phone: '', scope: '', compliance: [], github: false,
    color: '#d97706', style: 'Moderno', notes: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [job, setJob] = useState(null); // {id, projectSlug?}
  const [backendBusy, setBackendBusy] = useState(false);
  const [backendQueued, setBackendQueued] = useState(false);
  // Sesión de diseño embebida (paso 'Diseño'): transcript + inflight
  // del turno en curso + preview + conflicto con sesión viva ajena.
  const [design, setDesign] = useState(null);
  const [inflight, setInflight] = useState(null);
  const [activity, setActivity] = useState('');
  const [designBusy, setDesignBusy] = useState('');
  const [conflict, setConflict] = useState(false);
  const [savedSlug, setSavedSlug] = useState(null);
  const [designInput, setDesignInput] = useState('');
  const [published, setPublished] = useState(false);
  const startedRef = useRef(false);

  useEffect(() => {
    api.options().then(setOptions).catch(() => setOptions({ compliance: [] }));
  }, []);

  // Poll del job hasta status terminal — el slug se deriva de los args
  // (existe antes de que el dir se cree) pero 'ver el proyecto' y
  // 'agregar backend' se gatean a status 'done'. Tope ~15 min (un run
  // tarda varios minutos); después queda el link a Proyectos.
  useEffect(() => {
    if (!job?.id || ['done', 'failed', 'cancelled'].includes(job.status)) return;
    const t = setInterval(async () => {
      try {
        const { jobs } = await api.jobs();
        const mine = (jobs ?? []).find((j) => j.id === job.id);
        if (mine) {
          setJob((j) =>
            mine.projectSlug === j.projectSlug && mine.status === j.status
              ? j
              : { ...j, projectSlug: mine.projectSlug ?? j.projectSlug, status: mine.status },
          );
        }
      } catch { /* poll best-effort */ }
    }, 3000);
    const stop = setTimeout(() => clearInterval(t), 15 * 60_000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [job?.id, job?.status]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const pick = (p) => {
    setPreset(p);
    setForm((f) => ({ ...f, scope: p.scope, compliance: [...p.compliance] }));
    setStep(1);
  };

  const canNext =
    step === 1 ? form.name.trim().length >= 2 : step === 3 ? Boolean(form.scope) : true;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = {
        idea: preset.idea(form.name.trim()),
        scope: form.scope || preset.scope,
        name: slugify(form.name.trim()),
      };
      if (preset.appType !== 'custom' || form.scope !== 'frontend') body.appType = preset.appType;
      if (form.phone.trim()) body.phone = form.phone.trim();
      if (form.compliance.length) body.compliance = form.compliance.join(',');
      if (form.github) body.github = true;
      const { job: j } = await api.enqueueRun(body);
      setJob(j);
      setStep(6);
      onEnqueued?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // Brief semilla: idea del preset + specs de marca — el agente
  // diseña con los datos del negocio, nada genérico.
  const brief = () =>
    [
      preset.idea(form.name.trim()),
      `Identidad visual de la marca: color principal ${form.color}, estilo ${form.style}.`,
      form.phone.trim() &&
        `El contacto/pedido se confirma por WhatsApp al ${form.phone.trim()} (link wa.me con el mensaje ya armado).`,
      form.notes.trim(),
    ]
      .filter(Boolean)
      .join('\n');

  const refreshDesign = () => api.designStatus().then(setDesign).catch(() => {});

  const sendDesign = async (text) => {
    const t = text.trim();
    // Solo bloquea un chat en curso — createAndSend la llama con
    // designBusy='create' para mandar el brief como primer mensaje.
    if (!t || designBusy === 'chat' || inflight) return;
    setDesignBusy('chat');
    const pending = { user: t, reply: '' };
    setInflight(pending);
    setActivity('');
    try {
      const r = await api.designChat(t, {
        onChunk: (c) => {
          pending.reply += c;
          setInflight({ ...pending });
        },
        onActivity: setActivity,
      });
      if (!r.ok) setError(r.error);
    } catch (e) {
      setError(e.message);
    } finally {
      setDesignBusy('');
      setInflight(null);
      setActivity('');
      refreshDesign();
    }
  };

  const createAndSend = async () => {
    setDesignBusy('create');
    setError(null);
    try {
      await api.createDesign(undefined, undefined, undefined, {
        kind: 'pyme',
        name: form.name.trim(),
      });
      setConflict(false);
      await sendDesign(brief());
      await refreshDesign();
    } catch (e) {
      setError(e.message);
    } finally {
      setDesignBusy('');
    }
  };

  // Al entrar al paso Diseño: si hay una sesión viva (de Diseñar app o
  // una corrida anterior) → conflicto; si no, se crea y se manda el
  // brief con las specs como primer mensaje.
  useEffect(() => {
    if (step !== 5 || startedRef.current) return;
    startedRef.current = true;
    (async () => {
      try {
        const st = await api.designStatus();
        setDesign(st);
        if (st?.exists) setConflict(true);
        else await createAndSend();
      } catch (e) {
        setError(e.message);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  useEffect(() => {
    if (step !== 5) return;
    const t = setInterval(refreshDesign, 3000);
    return () => clearInterval(t);
  }, [step]);

  const discardAndCreate = async () => {
    setDesignBusy('discard');
    try {
      await api.discardDesign();
      await createAndSend();
    } catch (e) {
      setError(e.message);
    } finally {
      setDesignBusy('');
    }
  };

  const startPreview = async () => {
    setDesignBusy('dev');
    try {
      await api.designDev();
      await refreshDesign();
    } catch (e) {
      setError(e.message);
    } finally {
      setDesignBusy('');
    }
  };

  // Guardar materializa el workspace en generated-apps/<slug> — los
  // ids de compliance viajan para que saveDesign aplique los overlays
  // (footer fiscal, LegalPages, banner cookies) igual que en un run.
  const saveDesignApp = async () => {
    setDesignBusy('save');
    setError(null);
    try {
      const base = slugify(form.name.trim());
      let lastErr = 'no se pudo guardar el diseño';
      for (const cand of [base, `${base}-2`, `${base}-3`]) {
        try {
          const r = await api.designSave(cand, form.compliance.join(','));
          if (r?.ok) {
            setSavedSlug(r.slug ?? cand);
            setStep(6);
            return;
          }
          lastErr = r?.error ?? lastErr;
        } catch (e) {
          lastErr = e.message;
        }
        if (!/ya existe/.test(lastErr)) break;
      }
      setError(lastErr);
    } finally {
      setDesignBusy('');
    }
  };

  const publish = async () => {
    setBackendBusy(true);
    setError(null);
    try {
      await api.action(savedSlug, { action: 'publish', ghpages: true });
      setPublished(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBackendBusy(false);
    }
  };

  const addBackend = async () => {
    setBackendBusy(true);
    setError(null);
    try {
      const r = await api.action(savedSlug ?? job.projectSlug, { action: 'add-backend' });
      if (r?.job) setBackendQueued(true);
      else setError('no se pudo encolar add-backend');
    } catch (e) {
      setError(e.message);
    } finally {
      setBackendBusy(false);
    }
  };

  const availableCompliance = (options?.compliance ?? []).filter(
    (id) => !['privacidad', 'notfound', 'menores'].includes(id),
  );

  return (
    <section className="mx-auto max-w-2xl">
      <header className="flex items-center gap-2">
        <Store size={18} className="text-accent-600" />
        <h2 className="font-display text-lg text-slate-100">Creá la app de tu negocio</h2>
      </header>
      <ol className="mt-3 flex gap-1">
        {STEP_LABELS.map((l, i) => (
          <li
            key={l}
            className={`flex-1 rounded px-1.5 py-1 text-center text-[10px] font-semibold uppercase tracking-wider ${
              i === step ? 'bg-accent-500/20 text-accent-300' : i < step ? 'bg-slate-800 text-slate-400' : 'bg-slate-900 text-slate-600'
            }`}
          >
            {l}
          </li>
        ))}
      </ol>

      <div className="mt-4 rounded-lg bg-slate-950 p-4 ring-1 ring-accent-500/30">
        {step === 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => pick(p)}
                className="flex items-start gap-3 rounded-lg bg-slate-900 p-4 text-left ring-1 ring-slate-700 hover:ring-accent-500"
              >
                <p.icon size={20} className="mt-0.5 shrink-0 text-accent-400" />
                <span>
                  <span className="block text-sm font-semibold text-slate-100">{p.label}</span>
                  <span className="mt-0.5 block text-xs text-slate-400">{p.desc}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <p className="text-xs text-slate-400">
              {preset.label} — {preset.desc}
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-400" htmlFor="pyme-name">
                Nombre del negocio *
              </label>
              <input
                id="pyme-name"
                className={input}
                placeholder="Ej. Panadería La Espiga"
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                autoFocus
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-400" htmlFor="pyme-phone">
                WhatsApp de contacto (opcional)
              </label>
              <input
                id="pyme-phone"
                className={input}
                placeholder="5491155500000"
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
              />
            </div>
          </div>
        )}


        {step === 2 && (
          <div className="space-y-4">
            <p className="flex items-center gap-2 text-xs text-slate-400">
              <Palette size={14} className="text-accent-400" />
              Estas specs van al agente de diseño — tu web sale con tu identidad, no genérica.
            </p>
            <div className="flex items-center gap-3">
              <label htmlFor="pyme-color" className="text-xs font-semibold text-slate-400">
                Color de marca
              </label>
              <input
                id="pyme-color"
                type="color"
                value={form.color}
                onChange={(e) => set('color', e.target.value)}
                className="h-9 w-14 cursor-pointer rounded bg-slate-900 ring-1 ring-slate-600"
              />
              <span className="font-mono text-xs text-slate-400">{form.color}</span>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-400">Estilo</p>
              <div className="flex flex-wrap gap-1.5">
                {STYLES.map((st) => (
                  <button
                    key={st}
                    onClick={() => set('style', st)}
                    className={`rounded px-2.5 py-1 text-xs font-semibold ring-1 ${
                      form.style === st
                        ? 'bg-accent-500/20 text-accent-300 ring-accent-500'
                        : 'text-slate-400 ring-slate-600 hover:ring-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-400" htmlFor="pyme-notes">
                Algo más que quieras contarle (opcional)
              </label>
              <textarea
                id="pyme-notes"
                rows={2}
                className={input}
                placeholder="Ej. fotos reales de mis productos, algo rústico, tipografía grande"
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-400">¿Qué incluye?</p>
              <div className="flex gap-2">
                {[
                  ['frontend', 'Solo la web', 'ideal para empezar — el backend se agrega después'],
                  ['fullstack', 'Web + sistema', 'con base de datos y API propias'],
                ].map(([v, label, hint]) => (
                  <button
                    key={v}
                    onClick={() => set('scope', v)}
                    className={`flex-1 rounded-lg p-3 text-left ring-1 ${
                      form.scope === v ? 'bg-accent-500/15 ring-accent-500' : 'bg-slate-900 ring-slate-700 hover:ring-slate-500'
                    }`}
                  >
                    <span className="block text-sm font-semibold text-slate-100">{label}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">{hint}</span>
                  </button>
                ))}
              </div>
            </div>
            {availableCompliance.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-400">Extras legales</p>
                <div className="flex flex-wrap gap-1.5">
                  {availableCompliance.map((id) => (
                    <button
                      key={id}
                      onClick={() =>
                        set(
                          'compliance',
                          form.compliance.includes(id)
                            ? form.compliance.filter((c) => c !== id)
                            : [...form.compliance, id],
                        )
                      }
                      title={id}
                      className={`rounded px-2.5 py-1 text-xs font-semibold ring-1 ${
                        form.compliance.includes(id)
                          ? 'bg-accent-500/20 text-accent-300 ring-accent-500'
                          : 'text-slate-400 ring-slate-600 hover:ring-slate-400'
                      }`}
                    >
                      {complianceLabel(id)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {options?.github && (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={form.github}
                  onChange={(e) => set('github', e.target.checked)}
                  className="accent-accent-500"
                />
                Crear repo en GitHub al terminar
              </label>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3 text-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Resumen — <ClipboardList size={12} className="inline" /> revisá antes de crear
            </h3>
            <dl className="space-y-1.5 text-xs">
              <div className="flex gap-2"><dt className="w-24 shrink-0 text-slate-500">Negocio</dt><dd className="text-slate-200">{form.name}</dd></div>
              <div className="flex gap-2"><dt className="w-24 shrink-0 text-slate-500">Tipo</dt><dd className="text-slate-200">{preset.label}</dd></div>
              <div className="flex gap-2"><dt className="w-24 shrink-0 text-slate-500">Alcance</dt><dd className="text-slate-200">{form.scope === 'frontend' ? 'Solo la web' : 'Web + sistema'}</dd></div>
              {form.phone && <div className="flex gap-2"><dt className="w-24 shrink-0 text-slate-500">WhatsApp</dt><dd className="text-slate-200">{form.phone}</dd></div>}
              {form.compliance.length > 0 && <div className="flex gap-2"><dt className="w-24 shrink-0 text-slate-500">Extras</dt><dd className="text-slate-200">{form.compliance.map(complianceLabel).join(', ')}</dd></div>}
              <div className="flex gap-2"><dt className="w-24 shrink-0 text-slate-500">Marca</dt><dd className="flex items-center gap-1.5 text-slate-200"><span className="inline-block h-3 w-3 rounded-sm ring-1 ring-slate-500" style={{ background: form.color }} />{form.style}</dd></div>
              {form.notes.trim() && <div className="flex gap-2"><dt className="w-24 shrink-0 text-slate-500">Notas</dt><dd className="text-slate-200">{form.notes}</dd></div>}
              <div className="flex gap-2"><dt className="w-24 shrink-0 text-slate-500">Idea</dt><dd className="text-slate-400 italic">{preset.idea(form.name.trim())}</dd></div>
            </dl>
            {error && <p className="rounded bg-red-500/10 px-3 py-2 text-xs text-red-300 ring-1 ring-red-500/40">{error}</p>}
          </div>
        )}

        {step === 5 && (
          <div className="space-y-3">
            <p className="flex items-center gap-2 rounded-lg bg-accent-500/10 px-3 py-2 text-xs text-accent-200 ring-1 ring-accent-500/40">
              <span
                className="inline-block h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-white/30"
                style={{ background: form.color }}
              />
              <span>
                Estás diseñando la web de <span className="font-semibold">{form.name}</span> — los
                cambios del chat se aplican sobre TU app, con tus specs de marca.
              </span>
            </p>
            {conflict ? (
              <div className="space-y-3">
                <p className="text-sm text-amber-300">Ya hay un diseño en progreso en el estudio (de otra sesión).</p>
                <p className="text-xs text-slate-400">
                  Descartarlo crea el diseño de <span className="font-semibold">{form.name || 'tu negocio'}</span> con tus
                  specs de marca como primer mensaje. El diseño actual podés seguirlo desde el tab Diseñar app.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button onClick={discardAndCreate} disabled={Boolean(designBusy)} className={`${btn} bg-accent-600 text-white hover:bg-accent-700`}>
                    {designBusy === 'discard' ? <LoaderCircle size={13} className="animate-spin" /> : <Sparkles size={13} />} descartar y empezar el mío
                  </button>
                  <a href="#/" className={`${btn} text-accent-300 ring-1 ring-accent-400/50 hover:bg-accent-500/10`}>
                    seguir el diseño actual
                  </a>
                </div>
              </div>
            ) : (
              <>
                <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg bg-slate-900 p-3 ring-1 ring-slate-700">
                  {(design?.messages ?? [])
                    .filter(
                      (m, i, ms) =>
                        !(i === ms.length - 1 && m.role === 'user' && m.text === inflight?.user),
                    )
                    .map((m, i) => (
                      <p key={i} className="text-xs">
                        <span className={`font-semibold ${m.role === 'user' ? 'text-accent-300' : 'text-emerald-300'}`}>
                          {m.role === 'user' ? 'Vos: ' : 'Diseñador: '}
                        </span>
                        <span className="text-slate-300">{m.text.length > 600 ? `${m.text.slice(0, 600)}…` : m.text}</span>
                      </p>
                    ))}
                  {inflight && (
                    <>
                      <p className="text-xs">
                        <span className="font-semibold text-accent-300">Vos: </span>
                        <span className="text-slate-300">{inflight.user}</span>
                      </p>
                      <p className="text-xs">
                        <span className="font-semibold text-emerald-300">Diseñador: </span>
                        <span className="text-slate-300">{inflight.reply || '…'}</span>
                      </p>
                    </>
                  )}
                  {activity && <p className="text-[11px] text-slate-500">▸ {activity}</p>}
                  {designBusy === 'create' && (
                    <p className="text-xs text-slate-500">creando tu estudio de diseño…</p>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    className={input}
                    placeholder="Pedí un cambio — ej. 'hero más oscuro', 'botones más redondeados'"
                    value={designInput}
                    onChange={(e) => setDesignInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && designInput.trim()) {
                        sendDesign(designInput);
                        setDesignInput('');
                      }
                    }}
                    disabled={Boolean(designBusy)}
                  />
                  <button
                    onClick={() => {
                      sendDesign(designInput);
                      setDesignInput('');
                    }}
                    disabled={Boolean(designBusy) || !designInput.trim()}
                    className={`${btn} bg-accent-600 text-white hover:bg-accent-700`}
                    aria-label="enviar"
                  >
                    <Send size={13} />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!design?.urls?.[0] ? (
                    <button onClick={startPreview} disabled={Boolean(designBusy)} className={`${btn} text-slate-300 ring-1 ring-slate-500/50 hover:bg-slate-800`}>
                      {designBusy === 'dev' ? <LoaderCircle size={13} className="animate-spin" /> : <Eye size={13} />} vista previa
                    </button>
                  ) : (
                    <a href={design.urls[0]} target="_blank" rel="noreferrer" className={`${btn} text-accent-300 ring-1 ring-accent-400/50 hover:bg-accent-500/10`}>
                      <ExternalLink size={13} /> {design.urls[0]}
                    </a>
                  )}
                  <button onClick={saveDesignApp} disabled={Boolean(designBusy)} className={`${btn} bg-accent-600 text-white hover:bg-accent-700`}>
                    {designBusy === 'save' ? <LoaderCircle size={13} className="animate-spin" /> : <Save size={13} />} guardar y continuar
                  </button>
                </div>
                {design?.urls?.[0] && (
                  <iframe
                    title="vista previa del diseño"
                    src={design.urls[0]}
                    className="h-[420px] w-full rounded-lg bg-white ring-1 ring-slate-700"
                  />
                )}
              </>
            )}
            {error && <p className="rounded bg-red-500/10 px-3 py-2 text-xs text-red-300 ring-1 ring-red-500/40">{error}</p>}
          </div>
        )}

        {step === 6 && (
          <div className="space-y-3">
            {savedSlug ? (
              <p className="flex items-center gap-2 text-sm text-emerald-300">
                <CircleCheckBig size={16} /> ¡Lista! Tu app <span className="font-mono">{savedSlug}</span> ya está en Proyectos.
              </p>
            ) : (
              <p className="flex items-center gap-2 text-sm text-emerald-300">
                <CircleCheckBig size={16} /> Pedido #{job?.id} recibido
                {job?.status === 'done'
                  ? ' — ¡tu app está lista!'
                  : job?.status === 'failed'
                    ? ' — la generación falló'
                    : job?.status === 'cancelled'
                      ? ' — cancelada'
                      : ' — tu app se está generando…'}
                {job?.status && JOB_LABELS[job.status] && job.status !== 'done' && (
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {JOB_LABELS[job.status]}
                  </span>
                )}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {savedSlug || (job?.projectSlug && job?.status === 'done') ? (
                <a href={`#/p/${savedSlug ?? job.projectSlug}`} className={`${btn} bg-accent-600 text-white hover:bg-accent-700`}>
                  ver el proyecto
                </a>
              ) : (
                <a href="#/proyectos" className={`${btn} bg-accent-600 text-white hover:bg-accent-700`}>
                  ver en Proyectos
                </a>
              )}
              <a href="#/" className={`${btn} text-accent-300 ring-1 ring-accent-400/50 hover:bg-accent-500/10`}>
                diseñar otra app
              </a>
              {(savedSlug ? form.scope === 'fullstack' : form.scope === 'frontend' && job?.projectSlug && job?.status === 'done') &&
                !backendQueued && (
                <button
                  onClick={addBackend}
                  disabled={backendBusy}
                  className={`${btn} text-slate-300 ring-1 ring-slate-500/50 hover:bg-slate-800`}
                >
                  {backendBusy ? <LoaderCircle size={13} className="animate-spin" /> : <Plus size={13} />}
                  agregar backend
                </button>
              )}
              {savedSlug && form.github && !published && (
                <button
                  onClick={publish}
                  disabled={backendBusy}
                  className={`${btn} text-slate-300 ring-1 ring-slate-500/50 hover:bg-slate-800`}
                >
                  {backendBusy ? <LoaderCircle size={13} className="animate-spin" /> : <ExternalLink size={13} />}
                  publicar en GitHub
                </button>
              )}
              {published && (
                <span className="flex items-center gap-1.5 text-xs text-emerald-300">
                  <CircleCheckBig size={13} /> publicación en curso — el repo queda en tu cuenta de GitHub.
                </span>
              )}
              {backendQueued && (
                <span className="flex items-center gap-1.5 text-xs text-emerald-300">
                  <CircleCheckBig size={13} /> backend encolado — se agrega cuando el worker lo tome.
                </span>
              )}
            </div>
            {!savedSlug && form.scope === 'frontend' && job?.status !== 'done' && (
              <p className="text-xs text-slate-500">
                Cuando termine la generación vas a poder agregarle el backend desde aquí o desde su detalle en Proyectos.
              </p>
            )}
            {error && <p className="rounded bg-red-500/10 px-3 py-2 text-xs text-red-300 ring-1 ring-red-500/40">{error}</p>}
          </div>
        )}
      </div>

      {step > 0 && step <= 4 && (
        <div className="mt-3 flex justify-between">
          <button onClick={() => setStep(step - 1)} className={`${btn} text-slate-400 ring-1 ring-slate-600 hover:bg-slate-800`}>
            <ArrowLeft size={14} /> atrás
          </button>
          {step <= 3 ? (
            <button
              onClick={() => setStep(step + 1)}
              disabled={!canNext}
              className={`${btn} bg-accent-600 text-white hover:bg-accent-700`}
            >
              siguiente <ArrowRight size={14} />
            </button>
          ) : (
            <div className="flex items-center gap-3">
              <button onClick={submit} disabled={busy} className={`${btn} text-slate-400 ring-1 ring-slate-600 hover:bg-slate-800`}>
                {busy ? <LoaderCircle size={14} className="animate-spin" /> : null}
                generar sin diseño
              </button>
              <button onClick={() => setStep(5)} className={`${btn} bg-accent-600 text-white hover:bg-accent-700`}>
                <Sparkles size={14} /> diseñar mi web
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
