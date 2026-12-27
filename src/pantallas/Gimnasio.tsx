import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ir } from '../App';
import { Esperando, vigilar } from '../componentes/Resguardo';
import { CampoNumero, PasoFila } from '../componentes/ui';
import { cambiarGimnasio, nuevoId } from '../datos/consultas';
import { db, guardarAjuste } from '../datos/db';
import { pesosPosibles } from '../motor/discos';
import { num } from '../motor/formato';
import type { Disco, EquipoDisponible, Gimnasio as Gym, Saltos } from '../motor/tipos';

const SALTOS: [keyof Saltos, string][] = [['mancuerna', 'Mancuernas'], ['barraz', 'Barra Z'], ['polea', 'Poleas'], ['maquina', 'Máquinas'], ['lastre', 'Lastre']];

export function Gimnasio({ id }: { id: string }) {
  const d = useLiveQuery(async () => ({
    gimnasios: await db.gimnasios.toArray(), equipos: await db.equipos.toArray(), discos: await db.discos.toArray(), abierta: await db.sesiones.where('estado').equals('abierta').first()
  }));
  // Lo que tocas se ve de inmediato; si el teléfono tarda en guardarlo, lo dice.
  const [local, setLocal] = useState<Gym | null>(null);
  const [error, setError] = useState(false);
  if (!d) return <Esperando />;
  const g = local ?? d.gimnasios.find((x) => x.id === id) ?? d.gimnasios[0];
  /** Aplica el mismo cambio en pantalla, en la base y en la sesión abierta. */
  const cambiar = (f: (e: EquipoDisponible) => Partial<EquipoDisponible>) => {
    setLocal((x) => { const y = x ?? g; return { ...y, ...f(y) }; });
    void vigilar(cambiarGimnasio(g.id, f), setError).catch(() => {});
  };
  const renombrar = (nombre: string) => {
    if (!nombre) return;
    setLocal((x) => ({ ...(x ?? g), nombre }));
    void vigilar(db.gimnasios.update(g.id, { nombre }), setError).catch(() => {});
  };
  const mover = (k: keyof Saltos, x: number) => cambiar((e) => ({ saltos: { ...e.saltos, [k]: Math.min(20, Math.max(0.5, e.saltos[k] + x)) } }));
  const pares = (l: Disco[], kg: number) => l.find((x) => x.kg === kg)?.pares ?? 0;
  const moverDisco = (kg: number, x: number) => cambiar((e) => {
    const n = Math.min(10, Math.max(0, pares(e.discos, kg) + x));
    const otros = e.discos.filter((q) => q.kg !== kg);
    return { discos: n ? [...otros, { kg, pares: n }].sort((a, b) => b.kg - a.kg) : otros };
  });
  const elegir = (x: string) => { void guardarAjuste('gimnasioId', x); ir('gimnasio/' + x, true); };
  const nuevo = async () => {
    const x = nuevoId();
    await vigilar(db.gimnasios.add({ ...g, id: x, nombre: 'Gimnasio nuevo' }), setError);
    elegir(x);
  };
  const borrar = async () => {
    if (!confirm(`¿Borrar ${g.nombre}? Tus sesiones se conservan.`)) return;
    await vigilar(db.gimnasios.delete(g.id), setError);
    elegir(d.gimnasios.find((x) => x.id !== g.id)!.id);
  };
  const barra = pesosPosibles('barra', g);
  const salto = Math.min(...barra.slice(1).map((p, i) => p - barra[i]));
  return (
    <main className="pantalla">
      {error && <div className="error" role="alert">El último cambio todavía no se guarda. Cierra otras ventanas de la app y revisa el espacio de tu teléfono.</div>}
      <header className="cabecera">
        <div className="sobre entre"><span>Equipo y pesos</span><button className="subrayado" onClick={() => ir('', true)}>Volver</button></div>
        <h1>Tu gimnasio</h1><p>Lo que marques aquí queda guardado. Para quitar algo solo un día, hazlo antes de empezar.{d.abierta && d.abierta.gimnasio === g.nombre ? ' También cambia los pesos de la sesión que tienes abierta.' : ''}</p>
      </header>
      <div className="cuerpo">
        <label className="grupo chico"><b>Gimnasio</b><select className="campo" value={g.id} onChange={(e) => elegir(e.target.value)}>{d.gimnasios.map((x) => <option key={x.id} value={x.id}>{x.id === g.id ? g.nombre : x.nombre}</option>)}</select></label>
        <label className="grupo chico"><b>Nombre</b><input className="campo" defaultValue={g.nombre} maxLength={40} onChange={(e) => renombrar(e.target.value.trim())} /></label>
        <div className="grupo"><b>De cuánto en cuánto sube</b><div className="bloque-pasos">
          {SALTOS.filter(([k]) => k !== 'barraz' || g.barraZKg === null).map(([k, nombre]) => <PasoFila key={k} nombre={nombre} valor={`${num(g.saltos[k])} kg`} menos={() => mover(k, -0.5)} mas={() => mover(k, 0.5)} />)}</div></div>
        <div className="grupo"><b>Discos que hay, en pares</b><div className="bloque-pasos">
          {[...d.discos].reverse().map(({ kg }) => <PasoFila key={kg} nombre={`Discos de ${num(kg)} kg`} valor={pares(g.discos, kg)} menos={() => moverDisco(kg, -1)} mas={() => moverDisco(kg, 1)} />)}</div>
          <p className="nota">{barra.length > 1 ? `Con estos discos la barra va de ${num(barra[0])} a ${num(barra.at(-1)!)} kg y el salto más chico es de ${num(salto)} kg.` : 'Sin discos solo queda la barra.'}</p></div>
        <label className="grupo chico"><b>Peso de la barra Z</b><CampoNumero vacio valor={g.barraZKg} etiqueta="Peso de la barra Z en kilos" placeholder="Todavía no lo sé" min={1} max={30} cambiar={(n) => cambiar(() => ({ barraZKg: n }))} />
          <span className="nota">{g.barraZKg === null ? 'Cuando lo escribas, la app te dirá qué discos ponerle. Mientras tanto, anota el peso total.' : 'Sus pesos ahora salen de los discos que hay.'}</span></label>
        <div className="grupo"><b>Equipo que hay</b><div className="opciones">{d.equipos.map((e) => {
          const on = g.equipos.includes(e.id);
          return <button key={e.id} className="equipo" aria-pressed={on} onClick={() => cambiar((x) => ({ equipos: on ? x.equipos.filter((q) => q !== e.id) : [...x.equipos.filter((q) => q !== e.id), e.id] }))}>{e.nombre}</button>;
        })}</div></div>
        <button className="borde verde" onClick={() => void nuevo().catch(() => {})}>Agregar otro gimnasio</button>
        {d.gimnasios.length > 1 && <button className="texto" onClick={() => void borrar().catch(() => {})}>Borrar este gimnasio</button>}
      </div>
    </main>
  );
}
