import { ARREPENTIMIENTO_DIAS, LEGAL_INFO } from '../legal.config.js';

// Páginas y bloques legales argentinos — interpolan LEGAL_INFO de
// src/legal.config.js (un solo archivo que el cliente edita; los
// campos vacíos no se renderizan). Sin dependencias ni
// dangerouslySetInnerHTML.
// Integración:
//   1. <FiscalFooter /> en el footer de TODAS las páginas
//      (Ley 22.802 — identificación del responsable).
//   2. Rutas/secciones /privacidad → <PrivacidadPage /> y
//      /terminos → <TerminosPage />.
//   3. Si hay venta online: <ArrepentimientoSection /> accesible
//      (botón/link visible "Derecho de arrepentimiento").

const campos = () =>
  [
    ['Razón social', LEGAL_INFO.razonSocial],
    ['CUIT', LEGAL_INFO.cuit],
    ['Domicilio legal', LEGAL_INFO.domicilio],
    ['Email', LEGAL_INFO.email],
    ['Teléfono', LEGAL_INFO.telefono],
  ].filter(([, v]) => v && String(v).trim());

export function FiscalFooter() {
  const data = campos();
  if (!data.length) {
    return <p className="text-xs text-slate-500">Datos fiscales a confirmar</p>;
  }
  return (
    <address className="text-xs not-italic text-slate-500">
      {data.map(([label, v]) => (
        <p key={label}>
          <span className="font-semibold">{label}:</span> {v}
        </p>
      ))}
    </address>
  );
}

export function PrivacidadPage() {
  const contacto = LEGAL_INFO.email || LEGAL_INFO.telefono || 'el canal de contacto del sitio';
  return (
    <section className="mx-auto max-w-3xl px-6 py-12 text-sm text-slate-600">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Política de privacidad</h1>
      <p className="mt-4">
        Responsable del tratamiento: {LEGAL_INFO.razonSocial || 'Datos a confirmar'}
        {LEGAL_INFO.cuit ? ` — CUIT ${LEGAL_INFO.cuit}` : ''}.
      </p>
      <p className="mt-3">
        Los datos personales que el visitante proporciona a través de los formularios del sitio se
        utilizan únicamente para responder consultas, procesar pedidos y gestionar la relación
        comercial. No se ceden a terceros salvo obligación legal o proveedores estrictamente
        necesarios para prestar el servicio.
      </p>
      <p className="mt-3">
        El titular puede ejercer sus derechos de acceso, rectificación y supresión (ARCO — Ley
        25.326) escribiendo a {contacto}.
      </p>
    </section>
  );
}

export function TerminosPage() {
  return (
    <section className="mx-auto max-w-3xl px-6 py-12 text-sm text-slate-600">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Términos y condiciones</h1>
      <p className="mt-4">
        El uso de este sitio implica la aceptación de estos términos. Los precios publicados son
        finales e incluyen IVA, salvo indicación expresa en contrario. Las imágenes son ilustrativas.
      </p>
      <p className="mt-3">
        Las compras están regidas por la Ley de Defensa del Consumidor 24.240. El consumidor tiene
        derecho a revocar la aceptación dentro de los {ARREPENTIMIENTO_DIAS} días hábiles
        (derecho de arrepentimiento, art. 34).
      </p>
      {LEGAL_INFO.domicilio ? (
        <p className="mt-3">Domicilio legal: {LEGAL_INFO.domicilio}.</p>
      ) : null}
    </section>
  );
}

export function ArrepentimientoSection() {
  const contacto = LEGAL_INFO.email;
  return (
    <section className="mx-auto max-w-3xl px-6 py-12 text-sm text-slate-600">
      <h2 className="text-xl font-bold tracking-tight text-slate-900">Derecho de arrepentimiento</h2>
      <p className="mt-4">
        Tenés {ARREPENTIMIENTO_DIAS} días hábiles desde la entrega del producto o la contratación
        del servicio para arrepentirte de la compra (Ley 24.240, art. 34). La devolución es sin
        costo y no admite condicionamiento.
      </p>
      <p className="mt-3">
        Para ejercerlo, escribinos a{' '}
        {contacto ? (
          <a className="font-semibold underline" href={`mailto:${contacto}`}>
            {contacto}
          </a>
        ) : (
          'el canal de contacto del sitio'
        )}{' '}
        indicando el número de pedido.
      </p>
    </section>
  );
}
