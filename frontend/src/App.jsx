import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Libros from './Libros.jsx';
import Usuarios from './Usuarios.jsx';
import Prestamos from './Prestamos.jsx';

const TABS = [
  ['libros', '📚 Libros'],
  ['usuarios', '👤 Usuarios'],
  ['prestamos', '📝 Préstamos'],
];

export default function App() {
  const [tab, setTab] = useState('libros');
  const [version, setVersion] = useState(0); // al cambiar, todas las vistas recargan sus datos
  const [resumen, setResumen] = useState(null);
  const [avisos, setAvisos] = useState([]);

  const avisar = useCallback((texto, error = false) => {
    const id = Math.random();
    setAvisos((a) => [...a, { id, texto, error }]);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), 4500);
  }, []);

  // Ejecuta una acción de la API, avisa del resultado y recarga los datos
  const accion = useCallback(
    async (fn, mensajeOk) => {
      try {
        const r = await fn();
        if (mensajeOk) avisar(typeof mensajeOk === 'function' ? mensajeOk(r) : mensajeOk);
        setVersion((v) => v + 1);
        return r;
      } catch (e) {
        avisar(e.message, true);
        return null;
      }
    },
    [avisar]
  );

  useEffect(() => {
    api('GET', '/resumen').then(setResumen).catch((e) => avisar('No se pudo conectar con el servidor: ' + e.message, true));
  }, [version, avisar]);

  const stats = resumen && [
    [resumen.libros, 'Libros en catálogo'],
    [resumen.disponibles, 'Disponibles'],
    [resumen.prestamosPendientes, 'Préstamos pendientes'],
    [resumen.usuarios, 'Usuarios'],
  ];

  const props = { version, accion, avisar };

  return (
    <>
      <header className="top">
        <div className="wrap top-in">
          <div className="brand">
            <span className="paw" aria-hidden="true">🐾</span>
            <div><h1>Biblioteca de Haku</h1><p>Sistema de gestión de préstamos</p></div>
          </div>
          <nav className="tabs" role="tablist">
            {TABS.map(([id, texto]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{texto}</button>
            ))}
          </nav>
        </div>
      </header>

      <main className="wrap">
        <section className="stats" aria-label="Resumen">
          {stats?.map(([n, t]) => (
            <div className="stat" key={t}><b>{n}</b><span>{t}</span></div>
          ))}
        </section>

        {tab === 'libros' && <Libros {...props} />}
        {tab === 'usuarios' && <Usuarios {...props} />}
        {tab === 'prestamos' && <Prestamos {...props} />}
      </main>

      <div id="toasts" aria-live="polite">
        {avisos.map((a) => (
          <div key={a.id} className={'toast' + (a.error ? ' error' : '')} role={a.error ? 'alert' : 'status'}>{a.texto}</div>
        ))}
      </div>
    </>
  );
}
