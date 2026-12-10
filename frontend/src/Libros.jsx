import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const FILTROS = [['', 'Todos'], ['true', 'Disponibles'], ['false', 'Prestados']];

export default function Libros({ version, accion }) {
  const [libros, setLibros] = useState(null);
  const [q, setQ] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState('');
  const [form, setForm] = useState({ titulo: '', autor: '' });
  const [aPrestar, setAPrestar] = useState(null); // libro seleccionado para prestar

  // Búsqueda con retardo para no llamar a la API en cada tecla
  useEffect(() => {
    const t = setTimeout(() => setBusqueda(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const p = new URLSearchParams();
    if (busqueda) p.set('q', busqueda);
    if (filtro) p.set('disponible', filtro);
    let activo = true;
    api('GET', '/libros?' + p).then((r) => activo && setLibros(r)).catch(() => {});
    return () => { activo = false; };
  }, [busqueda, filtro, version]);

  async function agregar(e) {
    e.preventDefault();
    const r = await accion(() => api('POST', '/libros', form), (l) => `Libro "${l.titulo}" registrado.`);
    if (r) setForm({ titulo: '', autor: '' });
  }

  return (
    <section className="panel">
      <div className="toolbar">
        <input id="buscar" type="search" placeholder="Buscar por título o autor…" aria-label="Buscar libros" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {FILTROS.map(([v, t]) => (
            <button key={t} aria-pressed={filtro === v} onClick={() => setFiltro(v)}>{t}</button>
          ))}
        </div>
      </div>

      <form className="card form-row" onSubmit={agregar}>
        <h2>Registrar libro</h2>
        <input placeholder="Título" required maxLength={200} value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} />
        <input placeholder="Autor" required maxLength={120} value={form.autor} onChange={(e) => setForm({ ...form, autor: e.target.value })} />
        <button className="btn primary">Agregar</button>
      </form>

      <div className="grid">
        {libros && !libros.length && <p className="empty card" style={{ gridColumn: '1/-1' }}>No hay libros que coincidan.</p>}
        {libros?.map((l) => (
          <article className="card book" key={l.id}>
            <h3>{l.titulo}</h3>
            <p className="autor">{l.autor}</p>
            <div className="row">
              <span className={'badge ' + (l.disponible ? 'ok' : 'warn')}>{l.disponible ? 'Disponible' : 'Prestado'}</span>
              <span>
                <button className="btn" disabled={!l.disponible} onClick={() => setAPrestar(l)}>Prestar</button>{' '}
                <button
                  className="btn danger"
                  disabled={!l.disponible}
                  title={l.disponible ? 'Eliminar del catálogo' : 'No se puede eliminar un libro prestado'}
                  onClick={() => confirm(`¿Eliminar "${l.titulo}" del catálogo?`) && accion(() => api('DELETE', `/libros/${l.id}`), `Libro "${l.titulo}" eliminado.`)}
                >Eliminar</button>
              </span>
            </div>
          </article>
        ))}
      </div>

      {aPrestar && <DialogoPrestar libro={aPrestar} onCerrar={() => setAPrestar(null)} accion={accion} />}
    </section>
  );
}

function DialogoPrestar({ libro, onCerrar, accion }) {
  const ref = useRef(null);
  const [usuarios, setUsuarios] = useState([]);
  const [usuarioId, setUsuarioId] = useState('');

  useEffect(() => {
    ref.current?.showModal();
    api('GET', '/usuarios').then((u) => { setUsuarios(u); setUsuarioId(u[0]?.id ?? ''); });
  }, []);

  async function confirmar(e) {
    e.preventDefault();
    const u = usuarios.find((x) => x.id === Number(usuarioId));
    onCerrar();
    await accion(() => api('POST', '/prestamos', { usuarioId: Number(usuarioId), libroId: libro.id }), `"${libro.titulo}" prestado a ${u?.nombre}.`);
  }

  return (
    <dialog ref={ref} onClose={onCerrar}>
      <form onSubmit={confirmar}>
        <h2>Prestar libro</h2>
        <p className="muted">“{libro.titulo}” — {libro.autor}</p>
        <label>Usuario
          <select required value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
            {usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre} ({u.dni})</option>)}
          </select>
        </label>
        <div className="actions">
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button className="btn primary" disabled={!usuarioId}>Confirmar préstamo</button>
        </div>
      </form>
    </dialog>
  );
}
