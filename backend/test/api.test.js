const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { crearPool, iniciarBD } = require('../src/db');
const { crearServicio } = require('../src/servicio');
const { crearApp } = require('../src/app');

// Usa una base de datos SOLO para pruebas: se BORRAN sus tablas al empezar.
//   TEST_DATABASE_URL=postgres://biblioteca:biblioteca@localhost:5432/biblioteca_test npm test
const URL_PRUEBAS = process.env.TEST_DATABASE_URL;
const opciones = { skip: URL_PRUEBAS ? false : 'defina TEST_DATABASE_URL para ejecutar estas pruebas' };

let servidor, base, pool;

before(async () => {
  if (!URL_PRUEBAS) return;
  pool = crearPool(URL_PRUEBAS);
  await pool.query('DROP TABLE IF EXISTS prestamos, libros, usuarios CASCADE');
  await iniciarBD(pool, { seed: true });
  servidor = crearApp(crearServicio(pool), () => pool.query('SELECT 1'));
  await new Promise((r) => servidor.listen(0, r));
  base = `http://127.0.0.1:${servidor.address().port}/api`;
});
after(async () => { if (servidor) servidor.close(); if (pool) await pool.end(); });

const api = async (metodo, ruta, body) => {
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json() };
};

test('datos iniciales: 10 libros y 2 usuarios', opciones, async () => {
  assert.equal((await api('GET', '/libros')).data.length, 10);
  assert.equal((await api('GET', '/usuarios')).data.length, 2);
});

test('crear libro: disponible por defecto', opciones, async () => {
  const { status, data } = await api('POST', '/libros', { titulo: 'El Aleph', autor: 'Jorge Luis Borges' });
  assert.equal(status, 201);
  assert.equal(data.disponible, true);
});

test('crear libro sin autor devuelve 400', opciones, async () => {
  assert.equal((await api('POST', '/libros', { titulo: 'Sin autor' })).status, 400);
});

test('crear usuario y rechazar DNI duplicado (409)', opciones, async () => {
  const ok = await api('POST', '/usuarios', { nombre: 'Ana Torres', dni: '87654321' });
  assert.equal(ok.status, 201);
  assert.equal((await api('POST', '/usuarios', { nombre: 'Otra', dni: '87654321' })).status, 409);
});

test('DNI no numérico devuelve 400', opciones, async () => {
  assert.equal((await api('POST', '/usuarios', { nombre: 'X', dni: 'abc' })).status, 400);
});

test('ciclo prestar -> pendiente -> devolver', opciones, async () => {
  const libro = (await api('GET', '/libros?q=principito')).data[0];
  const p = await api('POST', '/prestamos', { dni: '12345678', libroId: libro.id });
  assert.equal(p.status, 201);
  assert.equal(p.data.estado, 'pendiente');
  assert.equal(p.data.fechaDevolucion, null);

  // El libro ya no está disponible y no se puede prestar dos veces
  assert.equal((await api('GET', '/libros?disponible=true&q=principito')).data.length, 0);
  assert.equal((await api('POST', '/prestamos', { dni: '23456789', libroId: libro.id })).status, 409);

  const d = await api('POST', `/prestamos/${p.data.id}/devolver`);
  assert.equal(d.status, 200);
  assert.equal(d.data.estado, 'devuelto');
  assert.ok(d.data.fechaDevolucion);
  assert.equal((await api('GET', '/libros?disponible=true&q=principito')).data.length, 1);

  // No se puede devolver dos veces
  assert.equal((await api('POST', `/prestamos/${p.data.id}/devolver`)).status, 409);
});

test('prestar con usuario inexistente devuelve 404', opciones, async () => {
  const libro = (await api('GET', '/libros')).data[0];
  assert.equal((await api('POST', '/prestamos', { dni: '99999999', libroId: libro.id })).status, 404);
});

test('no se puede eliminar un libro prestado, y sí uno disponible', opciones, async () => {
  const libro = (await api('GET', '/libros?q=ulises')).data[0];
  const p = await api('POST', '/prestamos', { dni: '12345678', libroId: libro.id });
  assert.equal((await api('DELETE', `/libros/${libro.id}`)).status, 409);
  await api('POST', `/prestamos/${p.data.id}/devolver`);
  assert.equal((await api('DELETE', `/libros/${libro.id}`)).status, 200);
  assert.equal((await api('DELETE', `/libros/${libro.id}`)).status, 404);
});

test('contadores de usuarios y resumen', opciones, async () => {
  const libro = (await api('GET', '/libros?q=1984')).data[0];
  await api('POST', '/prestamos', { dni: '23456789', libroId: libro.id });
  const ana = (await api('GET', '/usuarios')).data.find((u) => u.dni === '23456789');
  assert.equal(ana.prestamosPendientes, 1);
  const r = (await api('GET', '/resumen')).data;
  assert.equal(r.prestamosPendientes, 1);
});

test('filtro de préstamos por estado', opciones, async () => {
  const pend = (await api('GET', '/prestamos?estado=pendiente')).data;
  const dev = (await api('GET', '/prestamos?estado=devuelto')).data;
  assert.ok(pend.every((p) => p.estado === 'pendiente'));
  assert.ok(dev.every((p) => p.estado === 'devuelto'));
});

test('rutas inexistentes y JSON inválido', opciones, async () => {
  assert.equal((await api('GET', '/nada')).status, 404);
  const r = await fetch(base + '/libros', { method: 'POST', body: '{malo' });
  assert.equal(r.status, 400);
});

test('la BD impide dos préstamos pendientes del mismo libro (concurrencia)', opciones, async () => {
  const libro = (await api('GET', '/libros?q=quijote')).data[0];
  const resultados = await Promise.all([
    api('POST', '/prestamos', { dni: '12345678', libroId: libro.id }),
    api('POST', '/prestamos', { dni: '23456789', libroId: libro.id }),
  ]);
  const estados = resultados.map((r) => r.status).sort();
  assert.deepEqual(estados, [201, 409]);
});

test('/api/health comprueba la conexión a la BD', opciones, async () => {
  assert.deepEqual((await api('GET', '/health')).data, { ok: true });
});
