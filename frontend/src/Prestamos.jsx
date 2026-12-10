import { useEffect, useState } from 'react';
import { api, formatoFecha } from './api.js';

const FILTROS = [['', 'Todos'], ['pendiente', 'Pendientes'], ['devuelto', 'Devueltos']];

export default function Prestamos({ version, accion }) {
  const [prestamos, setPrestamos] = useState(null);
  const [filtro, setFiltro] = useState('');

  useEffect(() => {
    let activo = true;
    api('GET', '/prestamos' + (filtro ? `?estado=${filtro}` : '')).then((r) => activo && setPrestamos(r)).catch(() => {});
    return () => { activo = false; };
  }, [filtro, version]);

  return (
    <section className="panel">
      <div className="toolbar">
        <div className="seg">
          {FILTROS.map(([v, t]) => (
            <button key={t} aria-pressed={filtro === v} onClick={() => setFiltro(v)}>{t}</button>
          ))}
        </div>
      </div>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Libro</th><th>Usuario</th><th>Prestado</th><th>Devuelto</th><th></th></tr></thead>
          <tbody>
            {prestamos && !prestamos.length && <tr><td colSpan={5} className="empty">Aún no hay préstamos.</td></tr>}
            {prestamos?.map((p) => (
              <tr key={p.id}>
                <td>{p.libro.titulo}</td>
                <td>{p.usuario.nombre} ({p.usuario.dni})</td>
                <td>{formatoFecha(p.fechaPrestamo)}</td>
                <td>{p.fechaDevolucion ? formatoFecha(p.fechaDevolucion) : <span className="badge warn">Pendiente</span>}</td>
                <td className="num">
                  {p.estado === 'pendiente' && (
                    <button className="btn primary" onClick={() => accion(() => api('POST', `/prestamos/${p.id}/devolver`), `"${p.libro.titulo}" devuelto.`)}>Devolver</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
