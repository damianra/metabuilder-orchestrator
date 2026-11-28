// Perfil de cumplimiento fiscal argentino — INFERIDO por la idea
// (apps comerciales: tienda/venta/pedidos/facturación). Ley de Lealtad
// Comercial 22.802: todo sitio comercial debe identificar al
// responsable. Los datos se leen de `src/legal.config.js` (un solo
// archivo que el cliente edita); campos vacíos no se renderizan.
export default {
  id: 'fiscal',
  label: 'Fiscal / identificación del comercio (AR)',
  promptBlock: `
Cumplimiento fiscal OBLIGATORIO en esta app (Ley de Lealtad Comercial 22.802 / Ley 24.240):
- Footer en TODAS las páginas con los datos del responsable leídos de \`src/legal.config.js\` (\`LEGAL_INFO\`: razonSocial, cuit, domicilio, email, telefono) — renderizar SOLO los campos no vacíos (nunca etiquetas vacías); si están TODOS vacíos → texto "Datos fiscales a confirmar". Si \`src/legal.config.js\` no existe → crearlo con esos campos vacíos para que el cliente los complete.
- La razón social y el CUIT son los datos mínimos identificatorios: cuando el cliente los complete, siempre visibles en el footer.`,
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
