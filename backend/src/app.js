// Servidor HTTP + rutas de la API REST (solo módulos nativos de Node).
const http = require('node:http');
const { ErrorApp } = require('./servicio');

function leerJson(req) {
  return new Promise((resolve, reject) => {
    let cuerpo = '';
    req.on('data', (c) => {
      cuerpo += c;
      if (cuerpo.length > 1e6) {
        reject(new ErrorApp(413, 'Cuerpo de la petición demasiado grande.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!cuerpo) return resolve({});
      try {
        resolve(JSON.parse(cuerpo));
      } catch {
        reject(new ErrorApp(400, 'El cuerpo debe ser JSON válido.'));
      }
    });
    req.on('error', reject);
  });
}

function crearApp(servicio, verificarBD = async () => {}) {
  // [método, patrón, manejador, código de éxito]
  const rutas = [
    ['GET', /^\/api\/health$/, async () => { await verificarBD(); return { ok: true }; }],
    ['GET', /^\/api\/resumen$/, () => servicio.resumen()],

    ['GET', /^\/api\/libros$/, (c) => servicio.listarLibros({ q: c.query.get('q') || '', disponible: c.query.get('disponible') })],
    ['POST', /^\/api\/libros$/, (c) => servicio.registrarLibro(c.body), 201],
    ['DELETE', /^\/api\/libros\/(\d{1,9})$/, (c) => servicio.eliminarLibro(Number(c.params[0]))],

    ['GET', /^\/api\/usuarios$/, () => servicio.listarUsuarios()],
    ['POST', /^\/api\/usuarios$/, (c) => servicio.registrarUsuario(c.body), 201],

    ['GET', /^\/api\/prestamos$/, (c) => servicio.listarPrestamos({ estado: c.query.get('estado'), usuarioId: c.query.get('usuarioId') })],
    ['POST', /^\/api\/prestamos$/, (c) => servicio.prestarLibro(c.body), 201],
    ['POST', /^\/api\/prestamos\/(\d{1,9})\/devolver$/, (c) => servicio.devolverLibro(Number(c.params[0]))],
  ];

  return http.createServer(async (req, res) => {
    const enviar = (status, datos) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(datos));
    };
    try {
      const url = new URL(req.url, 'http://localhost');
      const coincidencias = rutas.filter(([, rx]) => rx.test(url.pathname));
      if (!coincidencias.length) throw new ErrorApp(404, 'Ruta no encontrada.');
      const ruta = coincidencias.find(([m]) => m === req.method);
      if (!ruta) throw new ErrorApp(405, 'Método no permitido.');

      const [, rx, manejador, exito = 200] = ruta;
      const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await leerJson(req) : {};
      const resultado = await manejador({ params: url.pathname.match(rx).slice(1), query: url.searchParams, body });
      enviar(exito, resultado);
    } catch (e) {
      if (e instanceof ErrorApp) return enviar(e.status, { error: e.message });
      console.error(e);
      enviar(500, { error: 'Error interno del servidor.' });
    }
  });
}

module.exports = { crearApp };
