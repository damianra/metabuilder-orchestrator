## Reglas de UI obligatorias (React + Tailwind)

1. No agregar propiedades a componentes no utilizados; confiar solo en los datos disponibles del backend.
2. Los componentes no soportados no deben renderizar y no deben romper el flujo de la aplicación (fallback silencioso o controlado).
3. Si una URL está vacía, no se debe mostrar ningún icono ni intentar abrirse ninguna ventana.
4. Los botones de acción (ej. "Guardar", "Enviar") deben estar deshabilitados (`disabled`) por defecto y solo habilitarse cuando se detecten cambios reales en los campos del formulario.
5. Si una consulta a la API no devuelve resultados, la UI debe mostrar un estado de fallback informativo (nunca una pantalla en blanco o un error crudo).
6. Todo elemento accionable debe estar cableado: cada `<button>`/link/form tiene handler real que llama a la API, navega o muta estado — prohibido handler vacío (`() => {}`), `console.log`/`alert` como acción, y datos mock/hardcodeados renderizados en lugar de fetch (un chart o tabla se alimenta del backend; si el endpoint no existe, el componente no se renderiza — regla 2).
7. En vistas de catálogo/listado/carrito con paginación o filtro, mostrar el conteo real de ítems (ej. "Mostrando X de Y productos"). Sin paginación ni filtro no es obligatorio.

## Guía de diseño (obligatoria — el resultado debe verse moderno y limpio)

- **Íconos**: usar `lucide-react` (ya instalado). NUNCA cuadrados/círculos de color como placeholder de ícono — si un dato no tiene ícono propio, usar uno genérico (`Sparkles`) o nada. La data puede llevar un campo `icon` con nombre en kebab-case mapeado a componentes.
- **Paleta**: neutra (slate/stone/zinc) + 1 color de acento — máximo 2 colores de marca en toda la página.
- **Tipografía**: system-ui/Inter; headings `font-bold tracking-tight` (`text-3xl`–`text-5xl`), body `text-sm/base`, contraste alto.
- **Layout**: contenedores `max-w-6xl mx-auto px-6`; secciones `py-16` o `py-24`; grids `gap-6`/`gap-8`.
- **Cards**: `rounded-2xl bg-white ring-1 ring-<neutro>-200 shadow-sm hover:shadow-md transition`.
- **Botones**: `rounded-full` o `rounded-lg`, `px-6 py-3 font-semibold`; primario sólido + `hover:` visible; secundario outline.
- **Hero**: gradiente sutil (`bg-gradient-to-b`) o fondo sólido oscuro + badge/logo con ícono Lucide real; nunca un div vacío de color.
- **Navbar** simple con nombre/logo + links de ancla a las secciones.
- Contenido no provisto por el usuario → lorem ipsum breve; bloque con ícono Lucide si no hay imagen.
- **Imágenes (licencias)**: la app puede venderse — SOLO imágenes con licencia que permita **uso comercial + redistribución**: {{imageSources}}. **Prohibido** hotlink (la request expone la IP del visitante y la URL puede rotar): la imagen se **descarga a `public/images/`** y se referencia local; registrar fuente+licencia en `public/images/LICENSES.txt`. Nunca Google images ni fuentes arbitrarias (licencia no verificable); si ninguna fuente libre aplica (o el usuario exige una imagen que no puede verificarse), usar el `public/images/placeholder.svg` del skeleton (bloque dashed "Seleccionar imagen" — el usuario reemplaza el archivo; es asset propio, sin licencia) — nunca imagen remota ni `<img>` vacío.


## Kit de componentes (`src/components/ui.jsx`)

El skeleton trae bloques pre-styled — **componerlos/parametrizarlos,
no reescribirlos**: `Section`, `Navbar`, `Hero`, `Card`, `StatCard`,
`EmptyState`, `ErrorState`, `FormShell` (submit gateado por `disabled`),
`CTA`. Acento configurable: `accent="indigo|emerald|amber"` (mapa de
clases literales — Tailwind no genera clases dinámicas). Si un bloque
necesita variante, extenderlo con `className` antes que duplicar markup.
