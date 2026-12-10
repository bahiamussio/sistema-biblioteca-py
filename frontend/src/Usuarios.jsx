import { useEffect, useState } from 'react';
import { api } from './api.js';

export default function Usuarios({ version, accion }) {
  const [usuarios, setUsuarios] = useState([]);
  const [form, setForm] = useState({ nombre: '', dni: '' });

  useEffect(() => {
    let activo = true;
    api('GET', '/usuarios').then((r) => activo && setUsuarios(r)).catch(() => {});
    return () => { activo = false; };
  }, [version]);

  async function registrar(e) {
    e.preventDefault();
    const r = await accion(() => api('POST', '/usuarios', form), (u) => `Usuario ${u.nombre} registrado.`);
    if (r) setForm({ nombre: '', dni: '' });
  }

  return (
    <section className="panel">
      <form className="card form-row" onSubmit={registrar}>
        <h2>Registrar usuario</h2>
        <input placeholder="Nombre completo" required maxLength={120} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
        <input placeholder="DNI (solo números)" required inputMode="numeric" pattern="\d{6,12}" title="Entre 6 y 12 dígitos" value={form.dni} onChange={(e) => setForm({ ...form, dni: e.target.value })} />
        <button className="btn primary">Registrar</button>
      </form>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Nombre</th><th>DNI</th><th className="num">Préstamos activos</th><th className="num">Total histórico</th></tr></thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id}><td>{u.nombre}</td><td>{u.dni}</td><td className="num">{u.prestamosPendientes}</td><td className="num">{u.totalPrestamos}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
