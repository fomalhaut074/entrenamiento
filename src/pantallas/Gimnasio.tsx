import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ir } from '../App';
import { Esperando, vigilar } from '../componentes/Resguardo';
import { CampoNumero, PasoFila } from '../componentes/ui';
import { nuevoId } from '../datos/consultas';
import { db, guardarAjuste } from '../datos/db';
import { num } from '../motor/formato';
import type { Gimnasio as Gym, Saltos } from '../motor/tipos';

const SALTOS: [keyof Saltos, string][] = [['mancuerna', 'Mancuernas'], ['barraz', 'Barra Z'], ['polea', 'Poleas'], ['maquina', 'Máquinas'], ['lastre', 'Lastre']];

export function Gimnasio({ id }: { id: string }) {
  const d = useLiveQuery(async () => ({ gimnasios: await db.gimnasios.toArray(), equipos: await db.equipos.toArray(), discos: await db.discos.toArray() }));
  // Lo que tocas se ve de inmediato; si el teléfono tarda en guardarlo, lo dice.
  const [local, setLocal] = useState<Gym | null>(null);
  const [error, setError] = useState(false);
  const ultimo = useRef<Gym | null>(null);
  if (!d) return <Esperando />;
  const g = local ?? d.gimnasios.find((x) => x.id === id) ?? d.gimnasios[0];
  const poner = (cambio: Partial<Gym>) => {
    const nuevo = { ...(ultimo.current ?? g), ...cambio };
    ultimo.current = nuevo;
    setLocal(nuevo);
    void vigilar(db.gimnasios.put(nuevo), setError).catch(() => {});
  };
  const elegir = (x: string) => { void guardarAjuste('gimnasioId', x); ir('gimnasio/' + x, true); };
  const nuevo = async () => {
    const x = nuevoId();
    await db.gimnasios.add({ ...g, id: x, nombre: 'Gimnasio nuevo' });
    elegir(x);
  };
  return (
    <main className="pantalla">
      {error && <div className="error" role="alert">El último cambio todavía no se guarda. Cierra otras ventanas de la app y revisa el espacio de tu teléfono.</div>}
      <header className="cabecera">
        <div className="sobre entre"><span>Equipo y pesos</span><button className="subrayado" onClick={() => ir('', true)}>Volver</button></div>
        <h1>Tu gimnasio</h1><p>Lo que marques aquí queda guardado. Para quitar algo solo un día, hazlo antes de empezar.</p>
      </header>
      <div className="cuerpo">
        <label className="grupo chico"><b>Gimnasio</b><select className="campo" value={g.id} onChange={(e) => elegir(e.target.value)}>{d.gimnasios.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
        <label className="grupo chico"><b>Nombre</b><input key={g.id} className="campo" defaultValue={g.nombre} maxLength={40} onChange={(e) => { if (e.target.value.trim()) poner({ nombre: e.target.value.trim() }); }} /></label>
        <div className="grupo"><b>Equipo que hay</b><div className="opciones">{d.equipos.map((e) => {
          const on = g.equipos.includes(e.id);
          return <button key={e.id} className="equipo" aria-pressed={on} onClick={() => poner({ equipos: on ? g.equipos.filter((x) => x !== e.id) : [...g.equipos, e.id] })}>{e.nombre}</button>;
        })}</div></div>
        <div className="grupo"><b>Discos que hay</b><div className="opciones">{[...d.discos].reverse().map((x) => {
          const on = g.discos.some((y) => y.kg === x.kg);
          return <button key={x.kg} className="equipo" aria-pressed={on} onClick={() => poner({ discos: on ? g.discos.filter((y) => y.kg !== x.kg) : [...g.discos, x] })}>{num(x.kg)} kg</button>;
        })}</div></div>
        <label className="grupo chico"><b>Peso de la barra Z</b><CampoNumero key={g.id} vacio valor={g.barraZKg} etiqueta="Peso de la barra Z en kilos" placeholder="Todavía no lo sé" min={1} max={30} cambiar={(n) => poner({ barraZKg: n })} />
          <span className="nota">Cuando lo escribas, la app te dirá qué discos ponerle. Mientras tanto, anota el peso total.</span></label>
        <div className="grupo"><b>De cuánto en cuánto sube</b><div className="bloque-pasos">{SALTOS.map(([k, nombre]) => (
          <PasoFila key={k} nombre={nombre} valor={`${num(g.saltos[k])} kg`} menos={() => poner({ saltos: { ...g.saltos, [k]: Math.max(0.5, g.saltos[k] - 0.5) } })} mas={() => poner({ saltos: { ...g.saltos, [k]: Math.min(20, g.saltos[k] + 0.5) } })} />))}</div></div>
        <button className="borde verde" onClick={() => void nuevo()}>Agregar otro gimnasio</button>
      </div>
    </main>
  );
}
