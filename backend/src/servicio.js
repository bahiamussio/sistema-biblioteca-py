// Lógica de negocio de la biblioteca (equivalente a la clase Biblioteca de Python).
// Cada función lanza ErrorApp con el código HTTP adecuado cuando una regla no se cumple.

class ErrorApp extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

const limpiar = (v) => (typeof v === 'string' ? v.trim() : '');
const idValido = (v) => Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 2147483647;

const SQL_PRESTAMO = `
  SELECT p.id, p.fecha_prestamo AS "fechaPrestamo", p.fecha_devolucion AS "fechaDevolucion",
         u.id AS "usuarioId", u.nombre AS "usuarioNombre", u.dni AS "usuarioDni",
         l.id AS "libroId", l.titulo AS "libroTitulo", l.autor AS "libroAutor"
  FROM prestamos p
  JOIN usuarios u ON u.id = p.usuario_id
  JOIN libros   l ON l.id = p.libro_id`;

const mapPrestamo = (p) => ({
  id: p.id,
  fechaPrestamo: p.fechaPrestamo,
  fechaDevolucion: p.fechaDevolucion,
  estado: p.fechaDevolucion ? 'devuelto' : 'pendiente',
  usuario: { id: p.usuarioId, nombre: p.usuarioNombre, dni: p.usuarioDni },
  libro: { id: p.libroId, titulo: p.libroTitulo, autor: p.libroAutor },
});

function crearServicio(pool) {
  // Ejecuta fn(client) dentro de una transacción
  async function transaccion(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const r = await fn(client);
      await client.query('COMMIT');
      return r;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  };

  const prestamoPorId = async (db, id) => {
    const { rows } = await db.query(`${SQL_PRESTAMO} WHERE p.id = $1`, [id]);
    return rows[0] ? mapPrestamo(rows[0]) : null;
  };

  return {
    // ---------- Libros ----------
    async listarLibros({ q, disponible } = {}) {
      const where = [];
      const params = [];
      if (q) {
        params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
        where.push(`(titulo ILIKE $${params.length} OR autor ILIKE $${params.length})`);
      }
      if (disponible === 'true' || disponible === 'false') {
        params.push(disponible === 'true');
        where.push(`disponible = $${params.length}`);
      }
      const { rows } = await pool.query(
        `SELECT id, titulo, autor, disponible FROM libros ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY LOWER(titulo), id`,
        params
      );
      return rows;
    },

    async registrarLibro({ titulo, autor }) {
      titulo = limpiar(titulo);
      autor = limpiar(autor);
      if (!titulo || !autor) throw new ErrorApp(400, 'El título y el autor son obligatorios.');
      const { rows } = await pool.query(
        'INSERT INTO libros (titulo, autor) VALUES ($1, $2) RETURNING id, titulo, autor, disponible',
        [titulo, autor]
      );
      return rows[0];
    },

    eliminarLibro(id) {
      return transaccion(async (db) => {
        const { rows } = await db.query('SELECT id, titulo, autor, disponible FROM libros WHERE id = $1 FOR UPDATE', [id]);
        const libro = rows[0];
        if (!libro) throw new ErrorApp(404, 'No se encontró el libro en la biblioteca.');
        // Regla original: no se puede eliminar un libro que está prestado
        if (!libro.disponible)
          throw new ErrorApp(409, `No se puede eliminar '${libro.titulo}' porque actualmente está prestado.`);
        // El historial de préstamos devueltos se elimina junto con el libro
        await db.query('DELETE FROM prestamos WHERE libro_id = $1', [id]);
        await db.query('DELETE FROM libros WHERE id = $1', [id]);
        return libro;
      });
    },

    // ---------- Usuarios ----------
    async listarUsuarios() {
      const { rows } = await pool.query(
        `SELECT u.id, u.nombre, u.dni,
                COUNT(p.id)::int AS "totalPrestamos",
                (COUNT(p.id) FILTER (WHERE p.fecha_devolucion IS NULL))::int AS "prestamosPendientes"
         FROM usuarios u LEFT JOIN prestamos p ON p.usuario_id = u.id
         GROUP BY u.id ORDER BY LOWER(u.nombre), u.id`
      );
      return rows;
    },

    async registrarUsuario({ nombre, dni }) {
      nombre = limpiar(nombre);
      dni = limpiar(String(dni ?? ''));
      if (!nombre || !dni) throw new ErrorApp(400, 'El nombre y el DNI son obligatorios.');
      if (!/^\d{6,12}$/.test(dni)) throw new ErrorApp(400, 'El DNI debe contener solo números (6 a 12 dígitos).');
      // ON CONFLICT hace la comprobación de DNI duplicado de forma atómica
      const { rows } = await pool.query(
        'INSERT INTO usuarios (nombre, dni) VALUES ($1, $2) ON CONFLICT (dni) DO NOTHING RETURNING id, nombre, dni',
        [nombre, dni]
      );
      if (!rows[0]) throw new ErrorApp(409, `El usuario con DNI ${dni} ya está registrado.`);
      return rows[0];
    },

    // ---------- Préstamos ----------
    async listarPrestamos({ estado, usuarioId } = {}) {
      const where = [];
      const params = [];
      if (estado === 'pendiente') where.push('p.fecha_devolucion IS NULL');
      if (estado === 'devuelto') where.push('p.fecha_devolucion IS NOT NULL');
      if (usuarioId) {
        if (!idValido(usuarioId)) return [];
        params.push(Number(usuarioId));
        where.push(`p.usuario_id = $${params.length}`);
      }
      const { rows } = await pool.query(
        `${SQL_PRESTAMO} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.id DESC`,
        params
      );
      return rows.map(mapPrestamo);
    },

    prestarLibro({ usuarioId, dni, libroId }) {
      return transaccion(async (db) => {
        let usuario;
        if (usuarioId) {
          if (idValido(usuarioId))
            usuario = (await db.query('SELECT id FROM usuarios WHERE id = $1', [Number(usuarioId)])).rows[0];
        } else {
          usuario = (await db.query('SELECT id FROM usuarios WHERE dni = $1', [limpiar(String(dni ?? ''))])).rows[0];
        }
        if (!usuario) throw new ErrorApp(404, 'El usuario no está registrado.');
        if (!idValido(libroId)) throw new ErrorApp(404, 'El libro no existe en el catálogo.');

        // FOR UPDATE bloquea la fila: dos préstamos simultáneos del mismo libro no pueden coincidir
        const libro = (await db.query('SELECT id, titulo, disponible FROM libros WHERE id = $1 FOR UPDATE', [Number(libroId)])).rows[0];
        if (!libro) throw new ErrorApp(404, 'El libro no existe en el catálogo.');
        if (!libro.disponible) throw new ErrorApp(409, `El libro '${libro.titulo}' no está disponible.`);

        await db.query('UPDATE libros SET disponible = FALSE WHERE id = $1', [libro.id]);
        const { rows } = await db.query(
          'INSERT INTO prestamos (usuario_id, libro_id) VALUES ($1, $2) RETURNING id',
          [usuario.id, libro.id]
        );
        return prestamoPorId(db, rows[0].id);
      });
    },

    devolverLibro(prestamoId) {
      return transaccion(async (db) => {
        const p = (await db.query('SELECT id, libro_id, fecha_devolucion FROM prestamos WHERE id = $1 FOR UPDATE', [prestamoId])).rows[0];
        if (!p) throw new ErrorApp(404, 'No se encontró el préstamo.');
        if (p.fecha_devolucion) throw new ErrorApp(409, 'Este libro ya fue devuelto.');
        await db.query('UPDATE prestamos SET fecha_devolucion = now() WHERE id = $1', [p.id]);
        await db.query('UPDATE libros SET disponible = TRUE WHERE id = $1', [p.libro_id]);
        return prestamoPorId(db, p.id);
      });
    },

    async resumen() {
      const { rows } = await pool.query(
        `SELECT (SELECT COUNT(*) FROM libros)::int AS libros,
                (SELECT COUNT(*) FROM libros WHERE disponible)::int AS disponibles,
                (SELECT COUNT(*) FROM usuarios)::int AS usuarios,
                (SELECT COUNT(*) FROM prestamos WHERE fecha_devolucion IS NULL)::int AS "prestamosPendientes"`
      );
      return rows[0];
    },
  };
}

module.exports = { crearServicio, ErrorApp };
