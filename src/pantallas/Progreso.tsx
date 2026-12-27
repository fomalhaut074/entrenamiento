import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ir } from '../App';
import { Columnas, Linea, Tabla } from '../componentes/Grafica';
import { Esperando } from '../componentes/Resguardo';
import { Opciones } from '../componentes/ui';
import reglas from '../config/reglas.json';
import { cargarPlan, cargarTodas } from '../datos/consultas';
import { cambiarPrueba, db, enPrueba } from '../datos/db';
import { abreviatura, fechaCorta, mayuscula, num, palabra, textoCarga, uno } from '../motor/formato';
import { cambio, cambioReps, ejerciciosHechos, historialVolumen, media7, puntos1RM, puntosMedida, repsPorPeso, type Punto } from '../motor/progreso';
import type { Ejercicio, EstadoSesion, MedidaCorporal } from '../motor/tipos';

type Parte = 'ejercicios' | 'volumen' | 'medidas';
const PARTES: { valor: Parte; texto: string }[] = [{ valor: 'ejercicios', texto: 'Ejercicios' }, { valor: 'volumen', texto: 'Volumen' }, { valor: 'medidas', texto: 'Medidas' }];

export function Progreso() {
  const [parte, setParte] = useState<Parte>('ejercicios');
  const d = useLiveQuery(async () => ({
    plan: await cargarPlan(), todas: await cargarTodas(), catalogo: await db.ejercicios.toArray(), medidas: await db.medidas.toArray(), recs: await db.recomendaciones.toArray()
  }));
  if (!d) return <Esperando />;
  const sinSubida = new Set(d.recs.filter((r) => r.id.startsWith('subida:') && r.decision === 'rechazada').map((r) => r.id.slice(7)));
  return (
    <main className="pantalla">
      <header className="cabecera">
        <div className="sobre entre"><span>Lo que dicen tus registros</span><button className="subrayado" onClick={() => ir('', true)}>Volver</button></div>
        <h1>Progreso</h1>
      </header>
      <div className="cuerpo">
        <Opciones etiqueta="Qué ver" columnas={3} valor={parte} elegir={setParte} opciones={PARTES} />
        {parte === 'ejercicios' && <PorEjercicio todas={d.todas} />}
        {parte === 'volumen' && <PorMusculo semanas={historialVolumen(d.plan, d.todas, new Map(d.catalogo.map((e) => [e.id, e])), sinSubida)} />}
        {parte === 'medidas' && <PorMedida medidas={d.medidas} />}
        {!enPrueba && (
          <section className="al-fondo">
            <button className="borde" onClick={() => cambiarPrueba(true)}>Ver un ejemplo con datos inventados</button>
            <p className="nota">Se guardan aparte y no tocan tus registros. Al salir se borran.</p>
          </section>
        )}
      </div>
    </main>
  );
}

function Resumen({ puntos }: { puntos: Punto[] }) {
  const c = cambio(puntos);
  if (!c) return <p>Con otra sesión podrás comparar.</p>;
  const pct = `${signo(c.parte)}${uno(Math.abs(c.parte * 100))} %`;
  return <p><b>{pct}</b> desde el {fechaCorta(puntos[0].fecha)}. {c.ruido ? `Menos de ${reglas.progresion.ruido * 100} % puede ser solo un día bueno o malo.` : c.parte > 0 ? 'Es más de lo que varía un día normal.' : 'Es una baja mayor a la de un día normal.'}</p>;
}

const signo = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '');

function ResumenReps({ puntos, e }: { puntos: Punto[]; e: Ejercicio }) {
  const c = cambioReps(puntos);
  if (!c) return <p>Con otra sesión podrás comparar.</p>;
  const n = Math.abs(c.diferencia), unidad = n === 1 ? { reps: 'repetición', segundos: 'segundo', metros: 'metro' }[e.medida] : palabra[e.medida];
  return <p><b>{signo(c.diferencia)}{n} {unidad}</b> desde el {fechaCorta(puntos[0].fecha)}.{e.medida !== 'reps' ? '' : c.ruido ? ' Puede ser solo un día bueno o malo.' : c.diferencia > 0 ? ' Es más de lo que varía un día normal.' : ' Es una baja mayor a la de un día normal.'}</p>;
}

function PorEjercicio({ todas }: { todas: EstadoSesion[] }) {
  const lista = ejerciciosHechos(todas);
  const [id, setId] = useState('');
  const e = lista.find((x) => x.ejercicio.id === id)?.ejercicio ?? lista[0]?.ejercicio;
  if (!e) return <p>Aquí verás tu fuerza y tus repeticiones por ejercicio cuando cierres tu primera sesión.</p>;
  return <>
    <label className="grupo chico"><b>Ejercicio</b>
      <select className="campo" value={e.id} onChange={(ev) => setId(ev.target.value)}>{lista.map(({ ejercicio: x, sesiones: n }) => <option key={x.id} value={x.id}>{x.nombre} ({n === 1 ? '1 sesión' : `${n} sesiones`})</option>)}</select></label>
    <UnEjercicio key={e.id} e={e} todas={todas} />
  </>;
}

function UnEjercicio({ e, todas }: { e: Ejercicio; todas: EstadoSesion[] }) {
  const [forma, setForma] = useState<boolean | null>(null);
  const [carga, setCarga] = useState<number | null>(null);
  const rm = puntos1RM(todas, e), pesos = repsPorPeso(todas, e);
  // Alternar cansa distinto: si hay de las dos formas, se comparan por separado.
  const todos = pesos.flatMap((p) => p.puntos);
  const alternados = todos.filter((p) => p.alternado).length;
  const mezcla = alternados > 0 && alternados < todos.length;
  const alternado = forma ?? alternados > todos.length / 2;
  const mios = (p: Punto[]) => (mezcla ? p.filter((x) => x.alternado === alternado) : p);
  const fuerza = mios(rm);
  const comparables = pesos.map((p) => ({ ...p, puntos: mios(p.puntos) })).filter((p) => p.puntos.length > 0).sort((a, b) => b.puntos.length - a.puntos.length || b.carga - a.carga);
  const elegido = comparables.find((p) => p.carga === carga) ?? comparables[0];
  const dato = (p: Punto) => `${textoCarga(p.serie.carga, p.serie.cantidad, e.carga, e.medida)}, RIR ${p.serie.rir}`;
  const nombrePeso = (c: number) => (e.carga === 'lastre' ? (c ? `+${num(c)} kg` : 'Sin lastre') : `${num(c)} kg`);
  const conRir = e.medida === 'reps';
  return <>
    {mezcla && <div className="grupo chico"><div className="pregunta">Comparar sesiones hechas</div><Opciones etiqueta="Forma" columnas={2} valor={alternado} elegir={setForma} opciones={[{ valor: false, texto: 'Solo' }, { valor: true, texto: 'Alternado' }]} /></div>}
    {conRir && <section>
      <h2>Fuerza estimada</h2>
      {fuerza.length ? <>
        <Resumen puntos={fuerza} />
        <Linea titulo={`1RM estimado, en kg${e.carga === 'lastre' ? ', con tu peso corporal' : ''}`} puntos={fuerza.map((p) => ({ fecha: p.fecha, valor: p.valor, texto: `${uno(p.valor)} kg`, detalle: dato(p) }))} />
        <Tabla columnas={['Fecha', 'Mejor serie', '1RM']} filas={fuerza.map((p) => [fechaCorta(p.fecha), dato(p), `${uno(p.valor)} kg`]).reverse()} />
        <p className="nota">Es lo que podrías levantar una sola vez, calculado con la mejor serie de cada sesión. No es un máximo probado.</p>
      </> : <p className="nota">Solo se calcula con series de {reglas.unRM.repsMax} repeticiones o menos y RIR de {reglas.unRM.rirMax} o menos. Para este ejercicio, usa la comparación de abajo.</p>}
    </section>}
    {elegido && <section>
      <h2>{mayuscula(palabra[e.medida])} con el mismo peso</h2>
      <div className="desliza"><Opciones etiqueta="Peso" valor={elegido.carga} elegir={setCarga} opciones={comparables.slice(0, 8).sort((a, b) => a.carga - b.carga).map((p) => ({ valor: p.carga, texto: nombrePeso(p.carga) }))} /></div>
      <ResumenReps puntos={elegido.puntos} e={e} />
      <Linea key={elegido.carga} titulo={conRir ? `Repeticiones que podías hacer con ${nombrePeso(elegido.carga).toLowerCase()}: hechas más RIR` : `${mayuscula(palabra[e.medida])} con ${nombrePeso(elegido.carga).toLowerCase()}`}
        puntos={elegido.puntos.map((p) => ({ fecha: p.fecha, valor: p.valor, texto: `${p.valor}${conRir ? ' posibles' : abreviatura[e.medida]}`, detalle: dato(p) }))} />
      <Tabla columnas={['Fecha', 'Mejor serie', conRir ? 'Posibles' : mayuscula(palabra[e.medida])]} filas={elegido.puntos.map((p) => [fechaCorta(p.fecha), dato(p), p.valor]).reverse()} />
      {conRir && <p className="nota">Sumo el RIR porque el plan te acerca al fallo con las semanas. Sin eso, más esfuerzo parecería más fuerza.</p>}
    </section>}
    <p className="nota">Las semanas de descarga no aparecen: ahí el peso baja a propósito.</p>
  </>;
}

function PorMusculo({ semanas }: { semanas: ReturnType<typeof historialVolumen> }) {
  const actual = semanas.at(-1);
  const musculos = [...new Set(semanas.flatMap((s) => [...Object.keys(s.plan), ...Object.keys(s.hecho)]))].sort((a, b) => a.localeCompare(b, 'es'));
  const alta = actual && musculos.find((m) => actual.bloque.prioridades[m] === 'alta');
  const [musculo, setMusculo] = useState('');
  const m = musculos.includes(musculo) ? musculo : alta ?? musculos[0];
  const ver = semanas.slice(-16);
  const [i, setI] = useState<number | null>(null);
  if (!actual || !m) return <p>Aquí verás las series por músculo de cada semana.</p>;
  const k = Math.min(i ?? ver.length - 1, ver.length - 1), s = ver[k];
  const largo = (x: typeof s) => `${x.bloque.nombre}, semana ${x.semana}${x.enCurso ? ' (en curso)' : ''}`;
  const filas = [...new Set([...Object.keys(s.plan), ...Object.keys(s.hecho)])].sort((a, b) => (s.plan[b] ?? 0) - (s.plan[a] ?? 0));
  return <>
    <label className="grupo chico"><b>Músculo</b><select className="campo" value={m} onChange={(e) => setMusculo(e.target.value)}>{musculos.map((x) => <option key={x} value={x}>{mayuscula(x)}</option>)}</select></label>
    <Columnas titulo={`Series por semana de ${m}`} elegida={k} elegir={setI} columnas={ver.map((x) => ({ nombre: `${x.bloque.orden}.${x.semana}`, largo: largo(x), hecho: x.hecho[m] ?? 0, plan: x.plan[m] ?? 0 }))} />
    <p className="nota">Toca una semana para ver su detalle. "2.3" es el bloque 2, semana 3.</p>
    <section>
      <h2>{largo(s)}</h2>
      <table className="detalle"><thead><tr><th>Músculo</th>{s.dias.map((x) => <th key={x.dia}>{x.dia}</th>)}<th>Hechas</th><th>Plan</th></tr></thead>
        <tbody>{filas.map((x) => <tr key={x} className={x === m ? 'marcada' : ''}><th scope="row">{mayuscula(x)}</th>{s.dias.map((q) => <td key={q.dia}>{q.hecho[x] ? num(q.hecho[x]) : '–'}</td>)}<td><b>{num(s.hecho[x] ?? 0)}</b></td><td>{num(s.plan[x] ?? 0)}</td></tr>)}</tbody></table>
      <p className="nota">Cada serie directa cuenta {num(reglas.volumen.directa)} y cada indirecta {num(reglas.volumen.indirecta)}.</p>
    </section>
  </>;
}

function PorMedida({ medidas }: { medidas: MedidaCorporal[] }) {
  const peso = puntosMedida(medidas, 'peso'), media = media7(peso);
  const cinta = (k: 'cintura' | 'brazo', nombre: string) => {
    const p = puntosMedida(medidas, k);
    if (!p.length) return null;
    const dif = p.length > 1 ? Math.round((p.at(-1)!.valor - p[0].valor) * 10) / 10 : null;
    return (
      <section key={k}><h2>{nombre}</h2>
        {dif !== null && <p><b>{signo(dif)}{uno(Math.abs(dif))} cm</b> desde el {fechaCorta(p[0].fecha)}. {p.length < 3 ? 'Con otra medición se verá mejor la tendencia.' : Math.abs(dif) <= reglas.medidas.cambioMinimo ? 'Todavía cabe en el error de la cinta.' : ''}</p>}
        <Linea titulo={`${nombre}, en cm`} puntos={p.map((x) => ({ ...x, texto: `${uno(x.valor)} cm` }))} />
        <Tabla columnas={['Fecha', nombre]} filas={p.map((x) => [fechaCorta(x.fecha), `${uno(x.valor)} cm`]).reverse()} /></section>
    );
  };
  if (!medidas.length) return <p>Aquí verás tu peso, cintura y brazo cuando los registres en Inicio.</p>;
  return <>
    {peso.length > 0 && <section><h2>Peso</h2>
      <Linea titulo="Peso corporal, en kg" leyenda={{ linea: 'Media de 7 días', suelto: 'Registro del día' }} puntos={media.map((x, i) => ({ fecha: x.fecha, valor: x.valor, suelto: peso[i].valor, texto: `${uno(x.valor)} kg de media`, detalle: `Ese día: ${uno(peso[i].valor)} kg` }))} />
      <Tabla columnas={['Fecha', 'Ese día', 'Media']} filas={media.map((x, i) => [fechaCorta(x.fecha), `${uno(peso[i].valor)} kg`, `${uno(x.valor)} kg`]).reverse()} />
      <p className="nota">Guíate por la línea: el peso de un día cambia por agua y comida.</p></section>}
    {cinta('cintura', 'Cintura')}{cinta('brazo', 'Brazo')}
  </>;
}
