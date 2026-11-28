// Datos fiscales del responsable — UN solo archivo que el cliente
// edita. Los campos vacíos NO se renderizan (footer y páginas legales
// los omiten); si están TODOS vacíos el footer muestra
// "Datos fiscales a confirmar".
export const LEGAL_INFO = {
  razonSocial: '',
  cuit: '',
  domicilio: '',
  email: '',
  telefono: '',
};

// Días hábiles para el derecho de arrepentimiento (Ley 24.240 art. 34).
export const ARREPENTIMIENTO_DIAS = 10;
