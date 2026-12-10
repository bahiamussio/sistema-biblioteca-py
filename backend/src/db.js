// Capa de datos: PostgreSQL con el driver oficial "pg" (pool de conexiones).
const { Pool } = require('pg');

// Datos iniciales (los mismos que tenía el sistema en Python)
const LIBROS_INICIALES = [
  ['1984', 'George Orwell'],
  ['Cien años de soledad', 'Gabriel García Márquez'],
  ['Don Quijote de la Mancha', 'Miguel de Cervantes'],
  ['La casa de los espíritus', 'Isabel Allende'],
  ['Crimen y castigo', 'Fyodor Dostoevsky'],
  ['El gran Gatsby', 'F. Scott Fitzgerald'],
  ['Orgullo y prejuicio', 'Jane Austen'],
  ['El principito', 'Antoine de Saint-Exupéry'],
  ['Matar a un ruiseñor', 'Harper Lee'],
  ['Ulises', 'James Joyce'],
];
const USUARIOS_INICIALES = [
  ['Juan Pérez', '12345678'],
  ['Ana Gómez', '23456789'],
];

const ESQUEMA = `
  CREATE TABLE IF NOT EXISTS libros (
    id         SERIAL PRIMARY KEY,
    titulo     TEXT NOT NULL,
    autor      TEXT NOT NULL,
    disponible BOOLEAN NOT NULL DEFAULT TRUE
  );
  CREATE TABLE IF NOT EXISTS usuarios (
    id     SERIAL PRIMARY KEY,
    nombre TEXT NOT NULL,
    dni    TEXT NOT NULL UNIQUE
  );
  CREATE TABLE IF NOT EXISTS prestamos (
    id               SERIAL PRIMARY KEY,
    usuario_id       INTEGER NOT NULL REFERENCES usuarios(id),
    libro_id         INTEGER NOT NULL REFERENCES libros(id),
    fecha_prestamo   TIMESTAMPTZ NOT NULL DEFAULT now(),
    fecha_devolucion TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_prestamos_libro   ON prestamos(libro_id);
  CREATE INDEX IF NOT EXISTS idx_prestamos_usuario ON prestamos(usuario_id);
  -- Un libro solo puede tener un préstamo pendiente a la vez
  CREATE UNIQUE INDEX IF NOT EXISTS uq_prestamo_pendiente
    ON prestamos(libro_id) WHERE fecha_devolucion IS NULL;
`;

function crearPool(url) {
  return new Pool({ connectionString: url, max: 10 });
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Espera a que Postgres acepte conexiones (en Docker/Render puede tardar unos segundos),
// crea las tablas si no existen y carga los datos iniciales la primera vez.
async function iniciarBD(pool, { seed = true, reintentos = 30 } = {}) {
  for (let i = 1; ; i++) {
    try {
      await pool.query('SELECT 1');
      break;
    } catch (e) {
      if (i >= reintentos) throw e;
      console.log(`Esperando a PostgreSQL (${i}/${reintentos}): ${e.message}`);
      await esperar(2000);
    }
  }
  await pool.query(ESQUEMA);
  if (!seed) return;

  const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM libros');
  if (n === 0) for (const [t, a] of LIBROS_INICIALES) await pool.query('INSERT INTO libros (titulo, autor) VALUES ($1, $2)', [t, a]);
  const { rows: [{ n: u }] } = await pool.query('SELECT COUNT(*)::int AS n FROM usuarios');
  if (u === 0) for (const [nom, dni] of USUARIOS_INICIALES) await pool.query('INSERT INTO usuarios (nombre, dni) VALUES ($1, $2)', [nom, dni]);
}

module.exports = { crearPool, iniciarBD };
