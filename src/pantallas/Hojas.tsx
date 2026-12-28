// Las ventanas que se abren encima de la sesión.
import { useState } from 'react';
import { ir } from '../App';
import { HastaCuando, restoDe } from '../componentes/HastaCuando';
import { trasCerrar } from '../componentes/telefono';
import { Hoja, Motivos, Opciones, Paso, PasoFila } from '../componentes/ui';
import reglas from '../config/reglas.json';
import { descartarSesion, itemLibre, itemParaSustituto, nuevoId, objetivosPara } from '../datos/consultas';
import { alTerminarDeGuardar } from '../datos/usarSesion';
import { bajar, pesosPosibles, subir } from '../motor/discos';
import { lista, mayuscula, minuscula, num, salto, series as nSeries } from '../motor/formato';
import { ejerciciosDelDia } from '../motor/plan';
import { ejercicio, faltan, hechas, huecoParaAlternar, sinMas, sugerencia, totalHoy } from '../motor/sesion';
import { proponerSustitutos } from '../motor/sustitutos';
import { comoPlan } from '../motor/variantes';
import type { Ejercicio, EjercicioDeSesion, EjercicioPlaneado, MasDatos as Mas } from '../motor/tipos';
import type { Contexto } from './Sesion';

const MAS_SERIES = ['Quiero más volumen', 'Me sentí bien'];
const MENOS = ['Estoy cansado', 'No tengo tiempo', 'Me molesta algo'];
const CAMBIO = ['Está ocupado', 'Falta equipo', 'Me molesta algo', 'Prefiero otro'];
const RIR = [0, 1, 2, 3, 4].map((v) => ({ valor: v, texto: v, aria: `RIR ${v}` }));
const esAlta = (c: Contexto, musculo: string) => c.bloque.prioridades[musculo] === 'alta';

export function ListaEjercicios({ c }: { c: Contexto }) {
  const { s, hacer, abrir, cerrar } = c;
  const { nav } = s.sesion;
  const vistos = new Set<string>();
  const grupos: EjercicioDeSesion[][] = [];
  for (const e of s.ejercicios) {
    if (vistos.has(e.id)) continue;
    const p = ejercicio(s, e.parejaId);
    const g = p ? [e, p] : [e];
    g.forEach((x) => vistos.add(x.id));
    grupos.push(g);
  }
  const libres = s.ejercicios.filter((e) => faltan(s, e.id) > 0 && !e.hecho.pesado && !e.parejaId);
  return (
    <Hoja arriba titulo={`Tu sesión, ${s.series.length} de ${totalHoy(s)}`} cerrar={cerrar}>
      <div className="grupos">{grupos.map((g) => (
        <div key={g[0].id} className={g.length > 1 ? 'pareja' : undefined}>
          {g.length > 1 && <div className="entre pareja-titulo"><span>Se alternan</span><button className="texto" onClick={() => hacer({ tipo: 'separar', ejId: g[0].id })}>Separar</button></div>}
          {g.map((e) => {
            const d = hechas(s, e.id), n = e.seriesHoy, aqui = nav.modo === 'registrar' && nav.ejId === e.id;
            const detalle = n === 0 ? `Omitido hoy${e.motivo ? `, ${minuscula(e.motivo)}` : ''}` : `${d} de ${n}${!e.planeadoId ? ', agregado hoy' : !comoPlan(e) ? `, en vez de ${minuscula(e.planeadoNombre!)}` : ''}`;
            return (
              <button key={e.id} className={aqui ? 'fila aqui' : 'fila'} onClick={() => { hacer({ tipo: 'ir', ejId: e.id, ahora: Date.now() }); cerrar(); }}>
                <span><b className={d >= n && !aqui ? 'lista' : ''}>{e.hecho.nombre}</b><small>{detalle}</small></span>
                <span className="puntos">{Array.from({ length: n }, (_, k) => <i key={k} className={k < d ? 'hecha' : ''} />)}</span>
                <span className="accion">{aqui ? 'Aquí vas' : n === 0 ? 'Retomar' : d >= n ? 'Una más' : 'Ir'}</span>
              </button>
            );
          })}
        </div>))}
      </div>
      {libres.length > 1 && <button className="borde" onClick={() => abrir('pareja')}>Alternar dos ejercicios</button>}
      <button className="borde verde" onClick={() => abrir('agregar')}>Agregar ejercicio</button>
    </Hoja>
  );
}

export function Pareja({ c: { s, hacer, abrir } }: { c: Contexto }) {
  const [elegidos, setElegidos] = useState<string[]>([]);
  const libres = s.ejercicios.filter((e) => faltan(s, e.id) > 0 && !e.hecho.pesado && !e.parejaId);
  const [a, b] = elegidos;
  return (
    <Hoja titulo="Alternar dos ejercicios" cerrar={() => abrir('lista')} accion="Cancelar">
      <p>Haces una serie de cada uno, con unos {reglas.descanso.pareja} s entre ellos. Los básicos pesados no aparecen porque necesitan su descanso completo.</p>
      <div className="lista-opciones">{libres.map((e) => (
        <button key={e.id} className="opcion larga" aria-pressed={elegidos.includes(e.id)} onClick={() => setElegidos((x) => (x.includes(e.id) ? x.filter((i) => i !== e.id) : [...x, e.id].slice(-2)))}>{e.hecho.nombre}</button>
      ))}</div>
      <button className="principal" disabled={!b} onClick={() => { hacer({ tipo: 'emparejar', a, b }); abrir('lista'); }}>Alternar estos dos</button>
    </Hoja>
  );
}

function SelectorEjercicio({ catalogo, valor, elegir, primero, sinElegir }: { catalogo: Ejercicio[]; valor: string; elegir: (e: Ejercicio) => void; primero?: Ejercicio[]; sinElegir?: string }) {
  const orden = [...catalogo].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return (
    <select className="campo" aria-label={sinElegir ?? 'Ejercicio'} value={valor} onChange={(ev) => { const e = catalogo.find((x) => x.id === ev.target.value); if (e) elegir(e); }}>
      {sinElegir && <option value="">{sinElegir}</option>}
      {!!primero?.length && <optgroup label="Los que más haces">{primero.map((e) => <option key={'p' + e.id} value={e.id}>{e.nombre}</option>)}</optgroup>}
      <optgroup label="Todos">{orden.filter((e) => !primero?.includes(e)).map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</optgroup>
    </select>
  );
}

export function Agregar({ c }: { c: Contexto }) {
  const { s, hacer, catalogo, memoria, bloque, abrir, cerrar } = c;
  const fin = s.sesion.nav.modo === 'fin';
  const frecuentes = [...memoria.historial].sort((a, b) => b[1].series.length - a[1].series.length).slice(0, 3).flatMap(([id]) => catalogo.find((e) => e.id === id) ?? []);
  const inicial = (e: Ejercicio) => {
    const { objetivos } = objetivosPara(e, itemLibre(e), e.base[0], bloque, s.sesion.semana, s.sesion.equipo, memoria);
    return { e, series: e.base[0], reps: objetivos[0].reps, peso: objetivos[0].peso, rir: 2 };
  };
  const [f, setF] = useState(() => inicial(frecuentes[0] ?? catalogo.find((e) => e.id === 'elevaciones-laterales') ?? catalogo[0]));
  const [hecho, setHecho] = useState(fin);
  const hueco = fin || f.e.pesado ? null : huecoParaAlternar(s);
  const [cuando, setCuando] = useState<'pareja' | 'final'>('pareja');
  const pesos = pesosPosibles(f.e.carga, s.sesion.equipo);
  const paso = salto[f.e.medida];
  const poner = (x: Partial<typeof f>) => setF((y) => ({ ...y, ...x }));
  const suma = lista([`${nSeries(f.series)} a ${f.e.musculo}`, ...f.e.indirectos.map((m) => `${num(f.series * reglas.volumen.indirecta)} a ${m}`)]);
  const agregar = () => {
    hacer({
      tipo: 'agregar', id: nuevoId(), ids: Array.from({ length: f.series }, nuevoId), ejercicio: f.e, series: f.series, reps: f.reps, peso: f.peso, rir: f.rir, hecho,
      alternarCon: !hecho && hueco && cuando === 'pareja' ? hueco.id : null, antes: memoria.historial.get(f.e.id)?.antes ?? 'sin registro', pesoCorporal: memoria.pesoCorporal, ahora: Date.now()
    });
    if (fin) cerrar(); else abrir('lista');
  };
  return (
    <Hoja titulo="Agregar ejercicio" cerrar={() => (fin ? cerrar() : abrir('lista'))} accion="Cancelar">
      <label className="grupo chico"><b>Ejercicio</b><SelectorEjercicio catalogo={catalogo} primero={frecuentes} valor={f.e.id} elegir={(e) => setF(inicial(e))} /></label>
      <Opciones etiqueta="¿Ya lo hiciste?" columnas={2} valor={hecho} elegir={setHecho} opciones={[{ valor: true, texto: 'Ya lo hice' }, { valor: false, texto: 'Lo voy a hacer' }]} />
      <div className="bloque-pasos">
        <PasoFila nombre="Series" valor={f.series} menos={() => setF((y) => ({ ...y, series: Math.max(1, y.series - 1) }))} mas={() => setF((y) => ({ ...y, series: Math.min(reglas.sesion.maximoSeries, y.series + 1) }))} />
        <PasoFila nombre={{ reps: 'Repeticiones', metros: 'Metros', segundos: 'Segundos' }[f.e.medida]} valor={f.reps} menos={() => setF((y) => ({ ...y, reps: Math.max(paso, y.reps - paso) }))} mas={() => setF((y) => ({ ...y, reps: y.reps + paso }))} />
        <PasoFila nombre={f.e.carga === 'mancuerna' ? 'Kilos por mancuerna' : f.e.carga === 'lastre' ? 'Kilos de lastre' : 'Kilos'} valor={num(f.peso)} min={f.e.carga === 'lastre' ? 0 : 0.5} escribir={(peso) => poner({ peso })} menos={() => setF((y) => ({ ...y, peso: bajar(y.peso, pesos) }))} mas={() => setF((y) => ({ ...y, peso: subir(y.peso, pesos) }))} />
      </div>
      {hecho && <div className="grupo chico"><div className="pregunta">RIR de esas series</div><Opciones etiqueta="RIR" columnas={5} valor={f.rir} elegir={(rir) => poner({ rir })} opciones={RIR} /></div>}
      {!hecho && hueco && <div className="grupo chico"><div className="pregunta">¿Cuándo?</div><Opciones etiqueta="Cuándo" valor={cuando} elegir={setCuando} opciones={[{ valor: 'pareja', texto: `Alternar con ${minuscula(hueco.hecho.nombre)}` }, { valor: 'final', texto: 'Al final' }]} /></div>}
      <p className="fuerte">Suma {suma}.</p>
      <button className="principal" onClick={agregar}>{hecho ? `Guardar ${nSeries(f.series)}` : fin ? 'Empezar' : 'Agregar a hoy'}</button>
    </Hoja>
  );
}

/** "Bíceps: 14.5 series esta semana en vez de 13.5." */
function efecto({ semana }: Contexto, musculo: string, cambio = 0) {
  const plan = semana.plan[musculo] ?? 0, queda = (semana.proyectado[musculo] ?? 0) + cambio;
  return `${mayuscula(musculo)}: ${nSeries(queda)} esta semana${queda === plan ? ', como el plan' : ` en vez de ${num(plan)}`}.`;
}

export function CambiarSeries({ c }: { c: Contexto }) {
  const { s, hacer, cerrar } = c;
  const e = ejercicio(s, s.sesion.nav.ejId)!;
  const d = hechas(s, e.id), n = e.seriesHoy, dif = n - e.seriesPlan;
  const fijar = (x: number) => hacer({ tipo: 'fijarSeries', ejId: e.id, n: x });
  return (
    <Hoja titulo="¿Cuántas series haces hoy?" cerrar={cerrar}>
      <Paso clase="alto" nombre="series" valor={n} extra={!e.planeadoId ? 'Agregado hoy' : dif > 0 ? `${nSeries(dif)} más que el plan` : dif < 0 ? `${nSeries(-dif)} menos que el plan` : 'Igual que el plan'}
        menos={() => fijar(Math.max(d + 1, n - 1))} mas={() => fijar(n + 1)} sinMenos={n <= d + 1} sinMas={n >= reglas.sesion.maximoSeries} />
      <p className="fuerte">{efecto(c, e.hecho.musculo)}</p>
      {dif !== 0 && e.planeadoId && <Motivos lista={dif > 0 ? MAS_SERIES : MENOS} valor={e.motivo} elegir={(motivo) => hacer({ tipo: 'motivo', ejId: e.id, motivo })} />}
      <HastaCuando e={e} n={n} d={c.datosResto} elegir={(resto) => hacer({ tipo: 'resto', ejId: e.id, resto })} />
      {e.resto && restoDe(e, n, c.datosResto) ? <p className="nota">El plan cambia cuando guardes la sesión. Ahí todavía puedes elegir "Solo hoy".</p> : <p className="nota">Solo cambia hoy. El plan queda igual.</p>}
      {d > 0 && <button className="borde" onClick={() => { hacer({ tipo: 'cortar', ejId: e.id, motivo: MENOS.includes(e.motivo) ? e.motivo : '', ahora: Date.now(), avanzar: true }); cerrar(); }}>Terminar aquí con {nSeries(d)}</button>}
      <button className="principal" onClick={cerrar}>Listo</button>
    </Hoja>
  );
}

/** Hace otro ejercicio en lugar de este, con el objetivo del plan y su propio historial. Sirve para sustituir y para cambiar de variante. */
export function cambiarEjercicio({ s, hacer, catalogo, memoria, bloque }: Contexto, e: EjercicioDeSesion, nuevo: Ejercicio, motivo: string) {
  const original = catalogo.find((x) => x.id === e.planeadoId), base = original ?? e.hecho;
  const deHoy = ejerciciosDelDia(bloque, s.sesion.dia, s.sesion.semana).find((x) => x.ejercicioId === e.planeadoId);
  const item: EjercicioPlaneado = deHoy ?? itemLibre(base);
  const usado = nuevo.id === base.id ? item : itemParaSustituto(item, base, nuevo);
  const r = objetivosPara(nuevo, usado, Math.max(1, e.seriesHoy - hechas(s, e.id)), bloque, s.sesion.semana, s.sesion.equipo, memoria);
  hacer({ tipo: 'sustituir', ejId: e.id, nuevoId: nuevoId(), ejercicio: nuevo, ...r, motivo, ahora: Date.now(), familia: original?.familia });
}

export function Sustituir({ c }: { c: Contexto }) {
  const { s, cerrar, catalogo } = c;
  const [motivo, setMotivo] = useState('');
  const e = ejercicio(s, s.sesion.nav.ejId)!;
  const original = catalogo.find((x) => x.id === e.planeadoId);
  const base = original ?? e.hecho;
  const alternativas = proponerSustitutos(base, catalogo, s.sesion.equipo.equipos, s.ejercicios.map((x) => x.hecho.id)).filter((x) => x.id !== e.hecho.id).slice(0, 4);
  const opciones = original && !comoPlan(e) ? [original, ...alternativas] : alternativas;
  const cambiar = (nuevo: Ejercicio) => {
    cambiarEjercicio(c, e, nuevo, motivo);
    cerrar();
  };
  return (
    <Hoja titulo={`Hoy en vez de ${minuscula(e.hecho.nombre)}`} cerrar={cerrar} accion="Cancelar">
      <Motivos lista={CAMBIO} valor={motivo} elegir={setMotivo} />
      <p>{alternativas.length ? `Trabajan ${base.musculo} y usan equipo que tienes.` : 'No hay otro parecido con tu equipo.'}</p>
      <div className="lista-opciones">{opciones.map((x) => <button key={x.id} className="opcion larga" onClick={() => cambiar(x)}>{x.nombre}{x === original ? ' (el del plan)' : ''}</button>)}</div>
      <label className="grupo chico"><b>O cualquier otro</b><SelectorEjercicio catalogo={catalogo.filter((x) => x.id !== e.hecho.id)} valor="" elegir={cambiar} sinElegir="Ver todos los ejercicios" /></label>
      <p className="nota">Solo cambia hoy. Cada ejercicio guarda su propio historial, así no se mezclan los pesos.</p>
    </Hoja>
  );
}

export function Omitir({ c }: { c: Contexto }) {
  const { s, hacer, cerrar } = c;
  const [motivo, setMotivo] = useState('');
  const e = ejercicio(s, s.sesion.nav.ejId)!;
  const d = hechas(s, e.id), f = faltan(s, e.id);
  return (
    <Hoja titulo={d ? `Omitir ${f === 1 ? 'la que falta' : `las ${f} que faltan`}` : `Omitir ${minuscula(e.hecho.nombre)}`} cerrar={cerrar}>
      <p className="fuerte">{efecto(c, e.hecho.musculo, -f)} {esAlta(c, e.hecho.musculo) ? 'Es prioridad de este bloque.' : 'No tienes que recuperarlas después.'}</p>
      <Motivos lista={MENOS} valor={motivo} elegir={setMotivo} />
      <p className="nota">Puedes retomarlo desde la lista mientras la sesión siga abierta.</p>
      <button className="borde" onClick={cerrar}>Mejor sí lo hago</button>
      <button className="principal" onClick={() => { hacer({ tipo: 'cortar', ejId: e.id, motivo, ahora: Date.now(), avanzar: true }); cerrar(); }}>Omitir hoy</button>
    </Hoja>
  );
}

export function Terminar({ c }: { c: Contexto }) {
  const { s, hacer, cerrar } = c;
  const [motivo, setMotivo] = useState('');
  const pend = s.ejercicios.filter((e) => faltan(s, e.id) > 0);
  const altos = [...new Set(pend.map((e) => e.hecho.musculo).filter((m) => esAlta(c, m)))];
  const descartar = async () => {
    cerrar();
    await alTerminarDeGuardar();
    await descartarSesion(s.sesion.id);
    trasCerrar(() => ir('', true));
  };
  return (
    <Hoja titulo="¿Terminas aquí?" cerrar={cerrar}>
      <div><div className="pregunta">Se quedan sin hacer</div>{pend.map((e) => <div key={e.id} className="renglon"><b>{e.hecho.nombre}</b><span>{hechas(s, e.id) ? 'faltan ' : ''}{nSeries(faltan(s, e.id))}</span></div>)}</div>
      <p>Lo que ya hiciste se guarda. Lo que falta queda como omitido y no tienes que recuperarlo.{altos.length ? ` Incluye ${lista(altos)}, prioridad de este bloque.` : ''}</p>
      <Motivos lista={MENOS} valor={motivo} elegir={setMotivo} />
      <button className="borde" onClick={cerrar}>Seguir entrenando</button>
      {s.series.length === 0
        ? <button className="principal" onClick={() => void descartar()}>Descartar: no hice ninguna serie</button>
        : <button className="principal" onClick={() => { hacer({ tipo: 'terminar', motivo, ahora: Date.now() }); cerrar(); }}>Terminar</button>}
    </Hoja>
  );
}

export function MasDatos({ c }: { c: Contexto }) {
  const { s, hacer, cerrar, discos } = c;
  const e = ejercicio(s, s.sesion.nav.ejId)!;
  const b = sugerencia(s, e.id);
  const mas = b.mas ?? sinMas;
  const poner = (x: Partial<Mas>, rir = b.rir) => hacer({ tipo: 'borrador', cambio: { mas: { ...mas, ...x }, rir } });
  const { equipo } = s.sesion;
  const hayUno = equipo.discos.some((d) => d.kg === 1);
  return (
    <Hoja titulo="Más datos de esta serie" cerrar={cerrar}>
      <div className="grupo chico"><div className="pregunta">Tipo de serie</div>
        <Opciones etiqueta="Tipo de serie" columnas={2} valor={mas.fallo} elegir={(fallo) => poner({ fallo }, fallo ? 0 : b.rir)} opciones={[{ valor: false, texto: 'Normal' }, { valor: true, texto: 'Al fallo' }]} /></div>
      <div className="grupo chico"><div className="pregunta">¿Algo te molestó?</div>
        <Opciones etiqueta="Molestia" columnas={3} valor={mas.articulacion} elegir={(articulacion) => poner({ articulacion, dolor: articulacion ? mas.dolor ?? 3 : null })}
          opciones={['', 'Codo', 'Hombro', 'Muñeca', 'Espalda', 'Rodilla'].map((v) => ({ valor: v, texto: v || 'No' }))} />
        {mas.articulacion && <label className="fuerte">Dolor: {mas.dolor} de 10<input type="range" min="1" max="10" value={mas.dolor ?? 3} onChange={(ev) => poner({ dolor: Number(ev.target.value) })} /></label>}</div>
      <label className="casilla"><input type="checkbox" checked={hayUno} onChange={() => hacer({ tipo: 'equipo', cambio: { discos: hayUno ? equipo.discos.filter((d) => d.kg !== 1) : [...equipo.discos, ...discos.filter((d) => d.kg === 1)] } })} />Hay discos de 1 kg</label>
      <label className="grupo chico"><b>Nota</b><input className="campo" value={mas.nota} maxLength={300} placeholder="Agarre, técnica, sensación" onChange={(ev) => poner({ nota: ev.target.value })} /></label>
      <button className="oscuro" onClick={cerrar}>Listo</button>
    </Hoja>
  );
}
