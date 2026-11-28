// Perfil de cumplimiento fiscal argentino — INFERIDO por la idea
// (apps comerciales: tienda/venta/pedidos/facturación). Ley de Lealtad
// Comercial 22.802: todo sitio comercial debe identificar al
// responsable. Los datos se leen de `src/legal.config.js` (un solo
// archivo que el cliente edita — copiado por el overlay); campos
// vacíos no se renderizan.
export default {
  id: 'fiscal',
  label: 'Fiscal / identificación del comercio (AR)',
  overlayDir: 'fiscal',
  promptBlock: `
Cumplimiento fiscal OBLIGATORIO en esta app (Ley de Lealtad Comercial 22.802 / Ley 24.240):
- Footer en TODAS las páginas con los datos del responsable — montar el componente \`FiscalFooter\` de \`src/components/LegalPages.jsx\` (ya copiado por el overlay; lee \`LEGAL_INFO\` de \`src/legal.config.js\`: razonSocial, cuit, domicilio, email, telefono — los campos vacíos no se renderizan; si están todos vacíos muestra "Datos fiscales a confirmar"). Si el archivo no existe, crear el footer equivalente leyendo \`src/legal.config.js\`.
- Montar las páginas legales del overlay: \`PrivacidadPage\` → /privacidad y \`TerminosPage\` → /terminos (ambas interpolan LEGAL_INFO; sin react-markdown ni dangerouslySetInnerHTML).
- La razón social y el CUIT son los datos mínimos identificatorios: cuando el cliente los complete, siempre visibles en el footer.
- Si hay venta online: sección/botón visible "Derecho de arrepentimiento" (\`ArrepentimientoSection\` — 10 días hábiles, Ley 24.240 art. 34) con canal de contacto real, y el texto "Precios finales IVA incluido" visible en catálogo/checkout.`,
  requirements: [
    {
      check: 'some',
      type: 'frontend',
      keywords: ['cuit'],
      error:
        'algún paso frontend debe declarar el footer con datos fiscales del responsable (razón social y CUIT)',
      prompt:
        'Algún paso `frontend` debe declarar el footer con datos fiscales del responsable (razón social, CUIT) leídos de `src/legal.config.js` (Ley de Lealtad Comercial 22.802).',
    },
  ],
  // \b a ambos lados: "ventana"/"ventanilla" no es venta, "impedido"
  // no es pedido; 'factura\w*' cubre factura/facturación.
  infer: /\b(tienda|ventas?|comercio|factura\w*|pedidos?|cat[áa]logo|carrito|checkout|e-?commerce|mercado)\b/,
};
