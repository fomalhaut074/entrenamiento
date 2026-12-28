// Catálogo: ver, corregir y agregar ejercicios.
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ir } from '../App';
import { Esperando, vigilar } from '../componentes/Resguardo';
import { Opciones, PasoFila } from '../componentes/ui';
import catalogo from '../config/catalogo.json';
import { nuevoId } from '../datos/consultas';
import { db } from '../datos/db';
import { lista, mayuscula, salto } from '../motor/formato';
import type { Ejercicio, Medida, TipoCarga } from '../motor/tipos';

const CARGAS: { valor: TipoCarga; texto: string }[] = [
  { valor: 'barra', texto: 'Barra recta' }, { valor: 'barraz', texto: 'Barra Z' }, { valor: 'mancuerna', texto: 'Mancuernas' },
  { valor: 'polea', texto: 'Polea' }, { valor: 'maquina', texto: 'Máquina' }, { valor: 'lastre', texto: 'Peso corporal' }
];
const MEDIDAS: { valor: Medida; texto: string }[] = [{ valor: 'reps', texto: 'Repeticiones' }, { valor: 'segundos', texto: 'Segundos' }, { valor: 'metros', texto: 'Metros' }];

export function Ejercicios() {
  const todos = useLiveQuery(() => db.ejercicios.toArray());
  if (!todos) return <Esperando />;
  return (
    <main className="pantalla">
      <header className="cabecera">
        <div className="sobre entre"><span>{todos.length} ejercicios</span><button className="subrayado" onClick={() => ir('', true)}>Volver</button></div>
        <h1>Ejercicios</h1><p>Toca uno para corregirlo. Lo que ya registraste no cambia.</p>
      </header>
      <div className="cuerpo">
        <button className="principal" onClick={() => ir('ejercicio/nuevo')}>Agregar un ejercicio mío</button>
        {catalogo.musculos.map((m) => {
          const mios = todos.filter((e) => e.musculo === m).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
          return mios.length > 0 && <section key={m}><h2>{mayuscula(m)}</h2>{mios.map((e) => (
            <button key={e.id} className="renglon" onClick={() => ir('ejercicio/' + e.id)}><b>{e.nombre}</b><span>{e.propio ? 'mío' : e.indirectos.length ? `y ${lista(e.indirectos)}` : ''}</span></button>
          ))}</section>;
        })}
      </div>
    </main>
  );
}

const VACIO: Ejercicio = { id: '', nombre: '', musculo: 'pecho', indirectos: [], equipo: [], carga: 'mancuerna', medida: 'reps', patron: '', basico: false, pesado: false, base: [3, 8, 12], propio: true };

export function EditarEjercicio({ id }: { id: string }) {
  const nuevo = id === 'nuevo';
  const d = useLiveQuery(async () => ({
    e: nuevo ? null : (await db.ejercicios.get(id)) ?? null, otros: await db.ejercicios.toArray(), equipos: await db.equipos.toArray(),
    usado: !nuevo && (await db.series.where('ejercicioId').equals(id).count()) > 0,
    enPlan: !nuevo && (await db.sesionesPlaneadas.toArray()).some((s) => [s, ...(s.previas ?? [])].some((v) => v.ejercicios.some((x) => x.ejercicioId === id)))
  }));
  const [cambios, setCambios] = useState<Partial<Ejercicio>>({});
  const [error, setError] = useState('');
  if (!d) return <Esperando />;
  const inicial = nuevo ? VACIO : d.e;
  if (!inicial) return <main className="pantalla"><div className="cuerpo"><p>No encontré ese ejercicio.</p><button className="principal" onClick={() => ir('ejercicios', true)}>Ver ejercicios</button></div></main>;
  const e = { ...inicial, ...cambios };
  const poner = (c: Partial<Ejercicio>) => { setCambios((x) => ({ ...x, ...c })); setError(''); };
  const paso = salto[e.medida];
  const rango = (min: number, max: number) => poner({ base: [e.base[0], Math.max(paso, Math.min(min, max)), Math.max(paso, min, max)] });
  const alternar = (l: string[], x: string) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
  const guardar = async () => {
    const nombre = e.nombre.trim();
    if (!nombre) return setError('Escribe el nombre.');
    if (d.otros.some((x) => x.id !== e.id && x.nombre.toLowerCase() === nombre.toLowerCase())) return setError('Ya hay un ejercicio con ese nombre.');
    // Un ejercicio mío sin patrón se compara por su músculo.
    const fila = { ...e, nombre, id: nuevo ? nuevoId() : e.id, patron: e.patron || (e.basico ? `básico de ${e.musculo}` : `aislamiento de ${e.musculo}`), indirectos: e.indirectos.filter((m) => m !== e.musculo) };
    try {
      await vigilar(db.ejercicios.put(fila), (hay) => setError(hay ? 'Todavía no se guarda. Cierra otras ventanas de la app.' : ''));
      ir('ejercicios', true);
    } catch { /* el aviso ya está en pantalla */ }
  };
  return (
    <main className="pantalla">
      <header className="cabecera">
        <div className="sobre entre"><span>{nuevo ? 'Ejercicio mío' : mayuscula(e.musculo)}</span><button className="subrayado" onClick={() => ir('ejercicios', true)}>Cancelar</button></div>
        <h1>{nuevo ? 'Agregar ejercicio' : inicial.nombre}</h1>
      </header>
      <div className="cuerpo">
        <label className="grupo chico"><b>Nombre</b><input className="campo" value={e.nombre} maxLength={60} onChange={(ev) => poner({ nombre: ev.target.value })} /></label>
        <label className="grupo chico"><b>Músculo directo</b><select className="campo" value={e.musculo} onChange={(ev) => poner({ musculo: ev.target.value })}>{catalogo.musculos.map((m) => <option key={m} value={m}>{mayuscula(m)}</option>)}</select>
          <span className="nota">Cada serie le cuenta completa.</span></label>
        <div className="grupo"><b>Músculos indirectos</b><div className="opciones">{catalogo.musculos.filter((m) => m !== e.musculo).map((m) => <button key={m} className="opcion" aria-pressed={e.indirectos.includes(m)} onClick={() => poner({ indirectos: alternar(e.indirectos, m) })}>{mayuscula(m)}</button>)}</div>
          <span className="nota">Cada serie les cuenta media.</span></div>
        <div className="grupo"><b>Con qué se hace</b>{e.familia ? <p className="nota">{e.variante}. Para hacerlo con otra cosa, elígela durante la sesión, bajo el nombre.</p> : d.usado ? <p className="nota">{CARGAS.find((c) => c.valor === e.carga)!.texto}. No se puede cambiar porque ya tiene registros; crea otro ejercicio.</p>
          : <Opciones etiqueta="Con qué se hace" columnas={3} valor={e.carga} elegir={(carga) => poner({ carga })} opciones={CARGAS} />}</div>
        {!d.usado && <div className="grupo"><b>Cómo se mide</b><Opciones etiqueta="Cómo se mide" columnas={3} valor={e.medida} elegir={(medida) => poner({ medida, base: medida === 'reps' ? [3, 8, 12] : [3, 30, 60] })} opciones={MEDIDAS} /></div>}
        <div className="grupo"><b>Equipo que necesita</b><div className="opciones">{d.equipos.map((q) => <button key={q.id} className="opcion" aria-pressed={e.equipo.includes(q.id)} onClick={() => poner({ equipo: alternar(e.equipo, q.id) })}>{q.nombre}</button>)}</div>
          <span className="nota">Si un día no lo hay, la app no te lo propone.</span></div>
        <div className="grupo"><b>Series y rango</b><div className="bloque-pasos">
          <PasoFila nombre="Series" valor={e.base[0]} menos={() => poner({ base: [Math.max(1, e.base[0] - 1), e.base[1], e.base[2]] })} mas={() => poner({ base: [Math.min(8, e.base[0] + 1), e.base[1], e.base[2]] })} />
          <PasoFila nombre="Desde" valor={e.base[1]} menos={() => rango(e.base[1] - paso, e.base[2])} mas={() => rango(Math.min(e.base[1] + paso, e.base[2]), e.base[2])} />
          <PasoFila nombre="Hasta" valor={e.base[2]} menos={() => rango(e.base[1], Math.max(e.base[1], e.base[2] - paso))} mas={() => rango(e.base[1], e.base[2] + paso)} /></div>
          <span className="nota">Se usan cuando lo agregas o lo pones de sustituto.</span></div>
        <div className="grupo"><b>Tipo</b><Opciones etiqueta="Tipo" valor={e.pesado ? 'pesado' : e.basico ? 'basico' : 'aislamiento'} elegir={(v) => poner({ basico: v !== 'aislamiento', pesado: v === 'pesado' })}
          opciones={[{ valor: 'aislamiento', texto: 'Aislamiento' }, { valor: 'basico', texto: 'Básico ligero' }, { valor: 'pesado', texto: 'Básico pesado' }]} />
          <span className="nota">Define el descanso. Los básicos pesados no se proponen para alternar.</span></div>
        <div className="grupo al-fondo">
          <p role="alert" className="fuerte">{error}</p>
          <button className="principal" onClick={() => void guardar()}>Guardar ejercicio</button>
          {e.propio && !nuevo && !d.enPlan && <button className="texto" onClick={() => { if (confirm(`¿Borrar ${inicial.nombre}? Tus registros de este ejercicio se conservan.`)) void db.ejercicios.delete(id).then(() => ir('ejercicios', true)); }}>Borrar ejercicio</button>}
        </div>
      </div>
    </main>
  );
}
