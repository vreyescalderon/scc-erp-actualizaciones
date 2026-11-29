// Datos del negocio de la app (los cambia la dueña de la app, no cada cafetería).
export const config = {
  diasPrueba: 30,
  // Link de pago de Mercado Pago para activar la versión final (pegar entre las comillas).
  linkPago: 'https://mpago.la/2ssuefx',
  precioTexto: '',
  // Correo con el que la dueña de la app entra al Panel de dueña. Debe ser el mismo que en firestore.rules.
  correoDuena: 'coachcontabilidad@gmail.com',
  // Dirección web de Comanda, para compartir accesos desde la app instalada.
  urlWeb: 'https://effortless-custard-84d843.netlify.app/instalar/',
  // Versión de esta app y archivo donde se publica la última (aviso de actualización del APK).
  version: '1.2',
  versionCodigo: 3,
  urlVersion: 'https://effortless-custard-84d843.netlify.app/version.json',
  contabilidad: { nombre: 'Tania López · Coach Contabilidad', whatsapp: '56963403531' }
};
