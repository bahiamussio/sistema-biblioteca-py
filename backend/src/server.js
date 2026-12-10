const { crearPool, iniciarBD } = require('./db');
const { crearServicio } = require('./servicio');
const { crearApp } = require('./app');

const PUERTO = Number(process.env.PORT) || 3000;
const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error('Falta la variable de entorno DATABASE_URL (ej: postgres://usuario:clave@host:5432/biblioteca)');
  process.exit(1);
}

async function main() {
  const pool = crearPool(DATABASE_URL);
  await iniciarBD(pool, { seed: process.env.SEED !== 'false' });

  const servidor = crearApp(crearServicio(pool), () => pool.query('SELECT 1')).listen(PUERTO, '0.0.0.0', () =>
    console.log(`API de la Biblioteca de Haku escuchando en el puerto ${PUERTO}`)
  );

  const cerrar = () => servidor.close(async () => { await pool.end(); process.exit(0); });
  process.on('SIGTERM', cerrar);
  process.on('SIGINT', cerrar);
}

main().catch((e) => {
  console.error('No se pudo iniciar el servidor:', e);
  process.exit(1);
});
