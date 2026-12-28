// Editar un bloque. Todo es un borrador hasta que guardas en "Antes y después".
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ir } from '../App';
import { AntesDespues, type Propuesta } from '../componentes/AntesDespues';
import { Esperando } from '../componentes/Resguardo';
import { trasCerrar, usarAtras } from '../componentes/telefono';
import { Hoja, Opciones, PasoFila } from '../componentes/ui';
import catalogoJSON from '../config/catalogo.json';
import reglas from '../config/reglas.json';
import { itemLibre, itemParaSustituto } from '../datos/consultas';
import { mayuscula, nombreDia, receta, salto } from '../motor/formato';
import { posicionActual } from '../motor/plan';
import { aplicarEdicion, cambiaDesde, edicionDe, errorDe, LETRAS, rangoSemanas, repartoDe, TEXTO_NIVEL, type Edicion } from '../motor/planear';
import type { Ejercicio, EjercicioPlaneado, Nivel, TipoBloque } from '../motor/tipos';
import { leerPlan } from './Plan';

const TIPOS: { valor: TipoBloque; texto: string }[] = [{ valor: 'hipertrofia', texto: 'Hipertrofia' }, { valor: 'fuerza', texto: 'Fuerza' }, { valor: 'mantenimiento', texto: 'Mantener' }];
const NIVELES: Nivel[] = ['alta', 'media', 'mantener', 'ninguno'];
// Sobrevive si sales de la pantalla sin querer; se borra al guardar o descartar.
// `base` son los días sobre los que se hizo: si cambian (otro reparto, deshacer), el borrador ya no sirve.
interface Borrador { base: string; ed: Edicion }
const borradores = new Map<string, Borrador>();

export function EditarBloque({ id }: { id: string }) {
  const d = useLiveQuery(leerPlan);
  const [borrador, setBorrador] = useState<Borrador | null>(() => borradores.get(id) ?? null);
  const [abierto, setAbierto] = useState<{ dia: string; k: number } | null>(null);
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null);
  const [error, setError] = useState('');
  usarAtras(abierto !== null || propuesta !== null, () => { setAbierto(null); setPropuesta(null); });
  if (!d) return <Esperando />;
  const b = d.plan.find((x) => x.id === id);
  const p = posicionActual(d.plan, d.sesiones);
  if (!b || !p || b.orden < p.bloque.orden) return <main className="pantalla"><div className="cuerpo"><p>Ese bloque ya no se puede editar.</p><button className="principal" onClick={() => ir('plan', true)}>Ver el plan</button></div></main>;
  const ej = new Map<string, Ejercicio>(d.ejercicios.map((e) => [e.id, e]));
  const base = JSON.stringify(b.dias);
  const ed = borrador?.base === base ? borrador.ed : edicionDe(b);
  const poner = (c: Partial<Edicion>) => { const n = { base, ed: { ...ed, ...c } }; borradores.set(id, n); setBorrador(n); setError(''); };
  const ponerDia = (dia: string, ejercicios: EjercicioPlaneado[]) => poner({ dias: ed.dias.map((x) => (x.dia === dia ? { ...x, ejercicios } : x)) });
  const actual = p.bloque.id === b.id ? p.semana : 1;
  const empezado = d.sesiones.some((s) => s.bloqueId === b.id);
  const [min, max] = rangoSemanas(b, d.sesiones);
  const nuevo = aplicarEdicion(b, ed, d.sesiones, actual);
  const hayCambios = JSON.stringify(nuevo) !== JSON.stringify(b);
  const letra = [...LETRAS].find((l) => !ed.dias.some((x) => x.dia === l));
  const sinSubida = d.recs.some((r) => r.id === `subida:${id}` && r.decision === 'rechazada');
  const salir = () => { borradores.delete(id); ir('plan', true); };
  const revisar = () => {
    const e = errorDe(ed);
    if (e) return setError(e);
    setPropuesta({ titulo: `Cambios en ${nuevo.nombre}`, boton: 'Guardar cambios', plan: d.plan.map((x) => (x.id === id ? nuevo : x)) });
  };
  return (
    <main className="pantalla">
      <header className="cabecera">
        <div className="sobre entre"><span>Bloque {b.orden}{empezado ? `, vas en la semana ${actual}` : ''}</span><button className="subrayado" onClick={() => { if (!hayCambios || confirm('¿Descartar los cambios?')) salir(); }}>Cancelar</button></div>
        <h1>{b.nombre}</h1>
        <p>{empezado ? 'Cada cambio vale desde la siguiente vez que toque ese día.' : 'Todavía no lo empiezas: puedes cambiar todo.'}</p>
      </header>
      <div className="cuerpo">
        <section><h2>Días y ejercicios</h2>
          {ed.dias.map((x) => {
            const f = cambiaDesde(b, d.sesiones, x.dia);
            return (
              <div key={x.dia}>
                <div className="entre"><h3>Día {nombreDia(x.dia, repartoDe(b))}</h3>{ed.dias.length > 1 && <button className="texto" onClick={() => poner({ dias: ed.dias.filter((q) => q !== x) })}>Quitar día {x.dia}</button>}</div>
                {f > 1 && f <= b.semanas && <p className="nota">Lo que cambies vale desde la semana {f}.</p>}
                {x.ejercicios.map((e, k) => <button key={e.ejercicioId} className="renglon" onClick={() => setAbierto({ dia: x.dia, k })}><span>{ej.get(e.ejercicioId)?.nombre ?? 'Ejercicio borrado'}</span><b>{receta(e, ej.get(e.ejercicioId)?.medida ?? 'reps')}</b></button>)}
                <Agregar catalogo={d.ejercicios} usados={x.ejercicios} dia={x.dia} elegir={(e) => { ponerDia(x.dia, [...x.ejercicios, itemLibre(e)]); setAbierto({ dia: x.dia, k: x.ejercicios.length }); }} />
              </div>);
          })}
          {letra && <button className="borde verde" onClick={() => poner({ dias: [...ed.dias, { dia: letra, ejercicios: [] }].sort((q, r) => (q.dia < r.dia ? -1 : 1)) })}>Agregar día {letra}</button>}
          <p className="nota">"3→4" son las series al inicio y al final del bloque: suben de una en una desde la semana {reglas.progresion.semanaSubida}.{sinSubida ? ' En este bloque elegiste no subirlas, así que solo cuentan las del inicio.' : ''}</p>
        </section>
        <section><h2>Duración y objetivo</h2>
          <PasoFila nombre="Semanas" valor={ed.semanas} menos={() => poner({ semanas: Math.max(min, ed.semanas - 1) })} mas={() => poner({ semanas: Math.min(max, ed.semanas + 1) })} />
          <p className="nota">{min === max ? 'Ya vas en su última semana, así que la duración no cambia.' : `${empezado ? `Por lo que llevas, el mínimo es ${min}. ` : ''}Desde ${reglas.descarga.semanasMinimas} semanas, la última es de descarga.`}</p>
          <Opciones etiqueta="Objetivo" columnas={3} valor={ed.tipo} elegir={(tipo) => poner({ tipo })} opciones={TIPOS} />
          <p className="nota">El objetivo cambia qué tan cerca del fallo trabajas. No cambia tus series ni repeticiones.</p>
          <label className="grupo chico"><b>Comida</b><input className="campo" value={ed.comida} maxLength={60} onChange={(e) => poner({ comida: e.target.value })} /></label>
          <label className="grupo chico"><b>Nombre</b><input className="campo" value={ed.nombre} maxLength={40} onChange={(e) => poner({ nombre: e.target.value })} /></label>
        </section>
        <details className="tabla"><summary>Prioridades por músculo</summary>
          {catalogoJSON.musculos.map((m) => (
            <label key={m} className="prioridad"><span>{mayuscula(m)}</span>
              <select className="campo" aria-label={`Prioridad de ${m}`} value={ed.prioridades[m] ?? 'ninguno'} onChange={(e) => poner({ prioridades: { ...ed.prioridades, [m]: e.target.value as Nivel } })}>{NIVELES.map((n) => <option key={n} value={n}>{mayuscula(TEXTO_NIVEL[n])}</option>)}</select></label>))}
          <p className="nota">Señalan qué cuidar primero. Para dar más volumen, cambia las series.</p>
        </details>
        <div className="grupo al-fondo">
          <p role="alert" className="fuerte">{error}</p>
          <button className="principal" disabled={!hayCambios} onClick={revisar}>{hayCambios ? 'Ver antes y después' : 'Sin cambios todavía'}</button>
        </div>
      </div>
      {abierto && ed.dias.find((x) => x.dia === abierto.dia)?.ejercicios[abierto.k] && <EditarItem key={`${abierto.dia}${abierto.k}`} ed={ed} dia={abierto.dia} k={abierto.k} ej={ej} escalera={b.escaleraPesada} poner={poner} irA={setAbierto} />}
      {propuesta && <AntesDespues antes={d.plan} propuesta={propuesta} sesiones={d.sesiones} catalogo={ej} inicio={d.inicio} cerrar={() => setPropuesta(null)} alGuardar={() => { setPropuesta(null); trasCerrar(salir); }} />}
    </main>
  );
}

const porNombre = (l: Ejercicio[]) => [...l].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

function Agregar({ catalogo, usados, dia, elegir }: { catalogo: Ejercicio[]; usados: EjercicioPlaneado[]; dia: string; elegir: (e: Ejercicio) => void }) {
  return (
    <select className="campo agregar" aria-label={`Agregar ejercicio al día ${dia}`} value="" onChange={(ev) => { const e = catalogo.find((x) => x.id === ev.target.value); if (e) elegir(e); }}>
      <option value="">Agregar ejercicio</option>
      {porNombre(catalogo).filter((e) => !usados.some((u) => u.ejercicioId === e.id)).map((e) => <option key={e.id} value={e.id}>{e.nombre} ({e.musculo})</option>)}
    </select>
  );
}

function EditarItem({ ed, dia, k, ej, escalera, poner, irA }: {
  ed: Edicion; dia: string; k: number; ej: Map<string, Ejercicio>; escalera: boolean; poner: (c: Partial<Edicion>) => void; irA: (x: { dia: string; k: number } | null) => void;
}) {
  const l = ed.dias.find((x) => x.dia === dia)!.ejercicios, item = l[k], e = ej.get(item.ejercicioId);
  const guardar = (n: EjercicioPlaneado[], d = dia) => poner({ dias: ed.dias.map((x) => (x.dia === d ? { ...x, ejercicios: n } : x)) });
  const sin = (id: string) => l.filter((x) => x.ejercicioId !== id).map((x) => (x.alternaCon === id ? { ...x, alternaCon: null } : x));
  const poner1 = (c: Partial<EjercicioPlaneado>) => guardar(l.map((x, i) => (i === k ? { ...x, ...c } : x)));
  // Al mover las series a mano, la descarga vuelve a ser la mitad.
  const series = (a: number, z: number) => { const { descarga: _, ...x } = item; guardar(l.map((y, i) => (i === k ? { ...x, seriesInicio: a, seriesFin: z } : y))); };
  const tope = reglas.sesion.maximoSeries, paso = salto[e?.medida ?? 'reps'];
  const alternar = (id: string) => guardar(l.map((x) => {
    if (x.ejercicioId === item.ejercicioId) return { ...x, alternaCon: id || null };
    if (x.ejercicioId === id) return { ...x, alternaCon: item.ejercicioId };
    return x.alternaCon === item.ejercicioId || x.alternaCon === id ? { ...x, alternaCon: null } : x;
  }));
  const cambiar = (nuevo: Ejercicio) => guardar(l.map((x, i) => (i === k ? { ...(e ? itemParaSustituto(item, e, nuevo) : itemLibre(nuevo)), alternaCon: null } : x.alternaCon === item.ejercicioId ? { ...x, alternaCon: null } : x)));
  const mover = (j: number) => { const n = [...l]; [n[k], n[j]] = [n[j], n[k]]; guardar(n); irA({ dia, k: j }); };
  const pasarA = (otro: string) => {
    const destino = ed.dias.find((x) => x.dia === otro)!.ejercicios;
    poner({ dias: ed.dias.map((x) => (x.dia === dia ? { ...x, ejercicios: sin(item.ejercicioId) } : x.dia === otro ? { ...x, ejercicios: [...destino, { ...item, alternaCon: null }] } : x)) });
    irA({ dia: otro, k: destino.length });
  };
  const otros = ed.dias.filter((x) => x.dia !== dia && !x.ejercicios.some((y) => y.ejercicioId === item.ejercicioId));
  const parejas = l.filter((x) => x !== item && ej.get(x.ejercicioId) && !ej.get(x.ejercicioId)!.pesado);
  const [a, z] = [item.seriesInicio, item.seriesFin];
  return (
    <Hoja titulo={`Día ${dia}`} cerrar={() => irA(null)} accion="Listo">
      <label className="grupo chico"><b>Ejercicio</b><select className="campo" value={item.ejercicioId} onChange={(ev) => cambiar(ej.get(ev.target.value)!)}>
        {porNombre([...ej.values()]).filter((x) => x.id === item.ejercicioId || !l.some((y) => y.ejercicioId === x.id)).map((x) => <option key={x.id} value={x.id}>{x.nombre} ({x.musculo})</option>)}</select></label>
      <div className="bloque-pasos">
        <PasoFila nombre="Series al inicio" valor={a} menos={() => series(Math.max(1, a - 1), z)} mas={() => series(Math.min(tope, a + 1), Math.max(z, Math.min(tope, a + 1)))} />
        <PasoFila nombre="Series al final" valor={z} menos={() => series(Math.min(a, Math.max(1, z - 1)), Math.max(1, z - 1))} mas={() => series(a, Math.min(tope, z + 1))} />
      </div>
      {e?.pesado && <label className="casilla"><input type="checkbox" checked={!!item.pesada} onChange={() => poner1({ pesada: item.pesada ? null : [3, 5] })} />La primera serie es pesada</label>}
      {item.pesada && (escalera ? <p className="nota">En este bloque la serie pesada baja sola de 5 a 4 y a 3 repeticiones.</p> : <div className="bloque-pasos">
        <PasoFila nombre="Pesada, desde" valor={item.pesada[0]} menos={() => poner1({ pesada: [Math.max(1, item.pesada![0] - 1), item.pesada![1]] })} mas={() => poner1({ pesada: [Math.min(item.pesada![1], item.pesada![0] + 1), item.pesada![1]] })} />
        <PasoFila nombre="Pesada, hasta" valor={item.pesada[1]} menos={() => poner1({ pesada: [item.pesada![0], Math.max(item.pesada![0], item.pesada![1] - 1)] })} mas={() => poner1({ pesada: [item.pesada![0], Math.min(10, item.pesada![1] + 1)] })} /></div>)}
      <div className="bloque-pasos">
        <PasoFila nombre={`${{ reps: 'Repeticiones', metros: 'Metros', segundos: 'Segundos' }[e?.medida ?? 'reps']}, desde`} valor={item.repsMin} menos={() => poner1({ repsMin: Math.max(paso, item.repsMin - paso) })} mas={() => poner1({ repsMin: item.repsMin + paso, repsMax: Math.max(item.repsMax, item.repsMin + paso) })} />
        <PasoFila nombre="Hasta" valor={item.repsMax} menos={() => poner1({ repsMax: Math.max(paso, item.repsMax - paso), repsMin: Math.min(item.repsMin, Math.max(paso, item.repsMax - paso)) })} mas={() => poner1({ repsMax: item.repsMax + paso })} />
      </div>
      {e && !e.pesado && parejas.length > 0 && <label className="grupo chico"><b>Alternar con</b><select className="campo" value={item.alternaCon ?? ''} onChange={(ev) => alternar(ev.target.value)}><option value="">Ninguno</option>{parejas.map((x) => <option key={x.ejercicioId} value={x.ejercicioId}>{ej.get(x.ejercicioId)!.nombre}</option>)}</select></label>}
      <div className="dos"><button className="borde" disabled={k === 0} onClick={() => mover(k - 1)}>Hacerlo antes</button><button className="borde" disabled={k === l.length - 1} onClick={() => mover(k + 1)}>Hacerlo después</button></div>
      {otros.length > 0 && <div className="dos">{otros.map((x) => <button key={x.dia} className="borde" onClick={() => pasarA(x.dia)}>Pasar al día {x.dia}</button>)}</div>}
      <button className="borde" onClick={() => { guardar(sin(item.ejercicioId)); irA(null); }}>Quitar del día {dia}</button>
      <button className="principal" onClick={() => irA(null)}>Listo</button>
    </Hoja>
  );
}
