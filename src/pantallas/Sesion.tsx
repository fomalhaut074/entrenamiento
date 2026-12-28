import { useEffect, useRef, useState } from 'react';
import { ir } from '../App';
import { Esperando } from '../componentes/Resguardo';
import { avisar, prepararSonido, usarAhora, usarAtras, usarPantallaEncendida } from '../componentes/telefono';
import type { DatosResto } from '../componentes/HastaCuando';
import { Opciones, Paso } from '../componentes/ui';
import reglas from '../config/reglas.json';
import { cargarMemoria, cargarPlan, cargarTodas, nuevoId } from '../datos/consultas';
import { db } from '../datos/db';
import { alTerminarDeGuardar, usarSesion } from '../datos/usarSesion';
import { bajar, discosPorLado, pesosPosibles, subir } from '../motor/discos';
import { minuscula, nombreDia, num, palabra, reloj, salto, series as nSeries, textoCarga, textoObjetivo, textoSerie } from '../motor/formato';
import { PRIMERA_VEZ } from '../motor/objetivos';
import { volumenSemana } from '../motor/semana';
import { ejercicio, estadoEj, faltan, hechas, objetivoDe, parejaActiva, restante, seriesDeEj, siguienteEj, sinMas, sugerencia, totalHoy, type Accion } from '../motor/sesion';
import type { BloqueCompleto, Disco, Ejercicio, EstadoSesion } from '../motor/tipos';
import type { Memoria } from '../datos/consultas';
import { variantesDe } from '../motor/variantes';
import { Agregar, cambiarEjercicio, CambiarSeries, ListaEjercicios, MasDatos, Omitir, Pareja, Sustituir, Terminar } from './Hojas';

export interface Contexto {
  s: EstadoSesion;
  hacer: (a: Accion) => void;
  catalogo: Ejercicio[];
  memoria: Memoria;
  bloque: BloqueCompleto;
  discos: Disco[];
  /** Lo necesario para pasar un cambio de series al resto del bloque. */
  datosResto: DatosResto;
  /** Series de la semana de un músculo: previstas y con los cambios de hoy. */
  semana: { plan: Record<string, number>; proyectado: Record<string, number> };
  abrir: (h: NombreHoja) => void;
  cerrar: () => void;
}
export type NombreHoja = '' | 'lista' | 'agregar' | 'series' | 'sustituir' | 'omitir' | 'terminar' | 'mas' | 'pareja';

async function leerContexto() {
  const [abierta, plan, todas, catalogo, memoria, recs, discos] = await Promise.all([
    db.sesiones.where('estado').equals('abierta').first(), cargarPlan(), cargarTodas(), db.ejercicios.toArray(), cargarMemoria(), db.recomendaciones.toArray(), db.discos.toArray()
  ]);
  return { id: abierta?.id ?? null, plan, todas, catalogo, memoria, recs, discos };
}

export function Sesion() {
  usarPantallaEncendida();
  // El contexto se lee una vez: durante la sesión lo que cambia es la sesión misma.
  const [ctx, setCtx] = useState<Awaited<ReturnType<typeof leerContexto>> | null>(null);
  useEffect(() => { void alTerminarDeGuardar().then(leerContexto).then(setCtx); }, []);
  const { estado: s, hacer, error } = usarSesion(ctx?.id ?? null);
  const [hoja, setHoja] = useState<NombreHoja>('');
  usarAtras(hoja !== '', () => setHoja(''));
  if (!ctx || s === undefined || (ctx.id && s === null)) return <Esperando />;
  const bloque = ctx.plan.find((b) => b.id === s?.sesion.bloqueId);
  if (!s || !bloque || s.sesion.estado !== 'abierta') {
    return <main className="pantalla"><div className="cuerpo"><p>No hay una sesión abierta.</p><button className="principal" onClick={() => ir('', true)}>Ir al inicio</button></div></main>;
  }
  const sinSubida = ctx.recs.some((r) => r.id === `subida:${bloque.id}` && r.decision === 'rechazada');
  const porId = new Map(ctx.catalogo.map((e) => [e.id, e]));
  const semana = volumenSemana(bloque, s.sesion.semana, [...ctx.todas.filter((t) => t.sesion.id !== s.sesion.id), s], porId, sinSubida);
  const datosResto: DatosResto = { bloque, dia: s.sesion.dia, sesiones: ctx.todas.map((t) => t.sesion), catalogo: porId, sinSubida };
  const c: Contexto = { s, hacer, catalogo: ctx.catalogo, memoria: ctx.memoria, bloque, discos: ctx.discos, datosResto, semana, abrir: setHoja, cerrar: () => setHoja('') };
  const { modo } = s.sesion.nav;
  return (
    <main className="pantalla sesion">
      {error && <div className="error" role="alert">El último cambio todavía no se guarda. Cierra otras ventanas de la app y revisa el espacio de tu teléfono antes de seguir.</div>}
      <Cabecera c={c} />
      {modo === 'registrar' && <Registrar c={c} />}
      {modo === 'descanso' && <Descanso c={c} />}
      {modo === 'fin' && <Fin c={c} />}
      {hoja === 'lista' && <ListaEjercicios c={c} />}
      {hoja === 'agregar' && <Agregar c={c} />}
      {hoja === 'series' && <CambiarSeries c={c} />}
      {hoja === 'sustituir' && <Sustituir c={c} />}
      {hoja === 'omitir' && <Omitir c={c} />}
      {hoja === 'terminar' && <Terminar c={c} />}
      {hoja === 'mas' && <MasDatos c={c} />}
      {hoja === 'pareja' && <Pareja c={c} />}
    </main>
  );
}

/** Barra, mancuernas o máquina. Solo sale si hoy hay más de una opción. */
function Variantes({ c }: { c: Contexto }) {
  const { s, catalogo } = c;
  const e = ejercicio(s, s.sesion.nav.ejId)!;
  const otros = s.ejercicios.filter((x) => x.id !== e.id && !(e.partido && x.partido === e.partido)).map((x) => x.hecho.id);
  const opciones = variantesDe(e.hecho, catalogo, s.sesion.equipo.equipos, otros);
  if (opciones.length < 2) return null;
  return <Opciones etiqueta="Con qué lo haces" columnas={opciones.length} valor={e.hecho.id} opciones={opciones.map((x) => ({ valor: x.id, texto: x.variante }))}
    elegir={(id) => { if (id !== e.hecho.id) cambiarEjercicio(c, e, opciones.find((x) => x.id === id)!, ''); }} />;
}

function Cabecera({ c: { s, hacer, abrir } }: { c: Contexto }) {
  const { nav } = s.sesion;
  const fin = nav.modo === 'fin', registrar = nav.modo === 'registrar';
  const e = ejercicio(s, nav.ejId);
  const aparte = registrar ? ejercicio(s, nav.regresoId) : undefined;
  const ahora = usarAhora(!!aparte && nav.descansoFin !== null);
  const n = e ? hechas(s, e.id) : 0;
  const k = registrar ? n : Math.max(0, n - 1);
  const o = e && objetivoDe(e, k);
  const pareja = e && ejercicio(s, e.parejaId);
  const queda = restante(nav, ahora);
  return (
    <header className="cabecera">
      <div className="sobre entre">
        {aparte ? <button className="subrayado grande" onClick={() => hacer({ tipo: 'volver', ahora: Date.now() })}>Volver a {minuscula(aparte.hecho.nombre)}{queda ? `, ${reloj(queda)}` : ''}</button>
          : <button className="subrayado sin-linea" aria-label="Ir al inicio sin terminar" onClick={() => ir('')}>‹ Día {nombreDia(s.sesion.dia, s.sesion.reparto)}, semana {s.sesion.semana}</button>}
        {!fin && <button className="subrayado" onClick={() => (s.ejercicios.some((x) => faltan(s, x.id) > 0) ? abrir('terminar') : hacer({ tipo: 'siguiente', ahora: Date.now() }))}>Terminar</button>}
      </div>
      <button className="avance" aria-label={`Ver los ejercicios. ${s.series.length} de ${totalHoy(s)} series hechas`} onClick={() => abrir('lista')}>
        <span className="barras">{s.ejercicios.filter((x) => x.seriesHoy > 0).map((x) => (
          <span key={x.id} style={{ flex: x.seriesHoy }}>{Array.from({ length: x.seriesHoy }, (_, i) => (
            <i key={i} className={i < hechas(s, x.id) ? 'hecha' : registrar && x.id === e?.id && i === n ? 'actual' : ''} />))}</span>))}</span>
        <b>{s.series.length} de {totalHoy(s)}</b>
        <svg width="14" height="9" viewBox="0 0 14 9" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M1.5 1.5 7 7l5.5-5.5" /></svg>
      </button>
      <h1>{fin ? `Día ${s.sesion.dia} terminado` : e?.hecho.nombre}</h1>
      {!fin && e && o && <>
        <div className="entre">
          <div className="serie-n">Serie {k + 1} de {e.seriesHoy}{o.pesada ? ', la pesada' : ''}{e.planeadoId && e.seriesHoy !== e.seriesPlan ? <small>Plan: {e.seriesPlan}</small> : null}</div>
          {registrar && <button className="contorno" onClick={() => abrir('series')}>Cambiar series</button>}
        </div>
        <div className="objetivo"><span>Objetivo: {textoObjetivo(o, e.hecho.medida)}</span><span>Antes: {e.antes}</span></div>
        {pareja && pareja.seriesHoy > 0 && <div className="fuerte">Se alterna con {minuscula(pareja.hecho.nombre)}</div>}
      </>}
    </header>
  );
}

const AYUDA: Record<string, string> = {
  mancuerna: 'Anota el peso de una sola mancuerna.', polea: 'Anota el peso que marca la polea.', maquina: 'Anota el peso que marca la máquina o la suma de sus discos.',
  lastre: 'Anota solo el lastre. Déjalo en 0 si usas tu peso.', barraz: 'Anota el total, con la barra incluida.'
};

function Discos({ peso, carga, variante, equipo }: { peso: number; carga: Ejercicio['carga']; variante?: string; equipo: EstadoSesion['sesion']['equipo'] }) {
  const lado = discosPorLado(peso, carga, equipo);
  if (!lado) return <div className="discos"><p>{variante === 'Smith' ? 'Anota solo los discos, sin contar la barra del Smith.' : equipo.barraKg && (carga === 'barra' || (carga === 'barraz' && equipo.barraZKg !== null)) ? 'Con tus discos de kilos no se arma justo. Se guarda como lo escribiste.' : AYUDA[carga]}</p></div>;
  const barra = carga === 'barra' ? equipo.barraKg : equipo.barraZKg!;
  const texto = lado.length ? `Por lado: ${lado.map(num).join(' + ')} kg. Barra de ${num(barra)}.` : `Solo la barra de ${num(barra)} kg.`;
  return (
    <div className="discos">
      <div className="barra" role="img" aria-label={texto}><i className="manga" /><i className="tope" />{lado.map((kg, i) => <b key={i} data-kg={kg}>{num(kg)}</b>)}<i className="resto" /></div>
      <p>{texto}</p>
    </div>
  );
}

function Registrar({ c }: { c: Contexto }) {
  const { s, hacer, abrir, memoria } = c;
  const e = ejercicio(s, s.sesion.nav.ejId)!;
  const b = sugerencia(s, e.id);
  const mas = b.mas ?? sinMas;
  const { medida, carga } = e.hecho;
  const pesos = pesosPosibles(carga, s.sesion.equipo);
  // Lee siempre el último valor, para que mantener presionado no se salte pasos.
  const ultimo = useRef(b);
  ultimo.current = b;
  const poner = (cambio: Partial<typeof b>) => hacer({ tipo: 'borrador', cambio });
  const extras = [mas.fallo && 'al fallo', mas.articulacion && `${minuscula(mas.articulacion)} ${mas.dolor}/10`, mas.nota && 'con nota'].filter(Boolean).join(', ');
  const mias = seriesDeEj(s, e.id).map((x) => `${textoSerie(x, e)}, RIR ${x.rir}`).join('; ');
  return (
    <div className="cuerpo registrar">
      <Variantes c={c} />
      <Discos peso={b.peso} carga={carga} variante={e.hecho.variante} equipo={s.sesion.equipo} />
      <Paso nombre="peso" valor={num(b.peso)} unidad={carga === 'lastre' ? 'kg de lastre' : 'kg'} min={carga === 'lastre' ? 0 : 0.5} escribir={(peso) => poner({ peso })} menos={() => poner({ peso: bajar(ultimo.current.peso, pesos) })} mas={() => poner({ peso: subir(ultimo.current.peso, pesos) })} />
      <Paso nombre={palabra[medida]} valor={b.reps} unidad={palabra[medida]} menos={() => poner({ reps: Math.max(salto[medida], ultimo.current.reps - salto[medida]) })} mas={() => poner({ reps: Math.min(999, ultimo.current.reps + salto[medida]) })} />
      <div className="grupo chico">
        <div className="pregunta">¿Cuántas más podías hacer? (RIR)</div>
        <Opciones etiqueta="RIR" columnas={5} valor={b.rir} elegir={(rir) => poner({ rir })} opciones={[0, 1, 2, 3, 4].map((v) => ({ valor: v, texto: v, aria: `RIR ${v}` }))} />
      </div>
      <div className="tres"><button className="borde verde" onClick={() => abrir('mas')}>Más datos</button><button className="borde verde" onClick={() => abrir('sustituir')}>Sustituir</button><button className="borde verde" onClick={() => abrir('omitir')}>Omitir</button></div>
      <p className="info">{extras ? <><b>Se guardará:</b> {extras}</> : mias ? <><b>Ya hiciste:</b> {mias}</> : e.aviso}</p>
      <button className="principal al-fondo" disabled={b.rir === null} onClick={() => {
        prepararSonido();
        hacer({ tipo: 'guardar', id: nuevoId(), ahora: Date.now(), pesoCorporal: memoria.pesoCorporal });
      }}>{b.rir === null ? 'Elige el RIR para guardar' : 'Guardar serie'}</button>
    </div>
  );
}

function Descanso({ c: { s, hacer } }: { c: Contexto }) {
  const { nav } = s.sesion;
  const ahora = usarAhora(true);
  const queda = restante(nav, ahora);
  // Avisa una vez, solo si el descanso termina mientras miras la app.
  const avisado = useRef(queda === 0);
  useEffect(() => {
    if (queda > 0) avisado.current = false;
    else if (!avisado.current) {
      avisado.current = true;
      if (nav.descansoFin && Date.now() - nav.descansoFin < 3000) avisar();
    }
  }, [queda, nav.descansoFin]);

  const u = s.series.at(-1)!;
  const e = ejercicio(s, nav.ejId)!;
  const deU = ejercicio(s, u.ejercicioSesionId)!;
  const sigueId = siguienteEj(s);
  const sigue = ejercicio(s, sigueId);
  const pareja = parejaActiva(s, e.id);
  const pend = faltan(s, e.id);
  const aparte = nav.regresoId !== null && nav.regresoId !== e.id;
  const regresa = aparte && sigueId === nav.regresoId;
  const prox = sigue && sugerencia(s, sigue.id);
  const sinPeso = !!sigue && sigue.aviso === PRIMERA_VEZ && hechas(s, sigue.id) === 0 && !nav.borradores[sigue.id];
  const t = () => Date.now();
  return (
    <div className="cuerpo descanso">
      <div className="guardada"><span>Guardada: {u.deUnaVez ? `${deU.hecho.nombre}, ${hechas(s, deU.id)} × ${u.cantidad}` : `${textoSerie(u, deU, true)}, RIR ${u.rir}`}</span><button onClick={() => hacer({ tipo: 'deshacer' })}>Deshacer</button></div>
      <div className="cronometro"><span>{queda ? 'Descansa' : 'Listo, cuando quieras'}</span><div role="timer">{reloj(queda)}</div>
        {pareja && sigueId === pareja.id && <p className="fuerte">{e.hecho.musculo[0].toUpperCase() + e.hecho.musculo.slice(1)} descansa mientras trabajas {pareja.hecho.musculo}.</p>}</div>
      <div className="progreso"><i style={{ width: `${Math.min(100, (queda / nav.descansoTotal) * 100)}%` }} /></div>
      <div className="dos"><button className="borde" onClick={() => hacer({ tipo: 'descanso', segundos: -15, ahora: t() })}>− 15 s</button><button className="borde" onClick={() => hacer({ tipo: 'descanso', segundos: 30, ahora: t() })}>+ 30 s</button></div>
      {aparte && pend > 0 && <button className="borde verde" onClick={() => hacer({ tipo: 'ir', ejId: e.id, ahora: t() })}>Otra de {minuscula(e.hecho.nombre)}</button>}
      {pend <= 0 && e.seriesHoy < reglas.sesion.maximoSeries && <button className="borde verde" onClick={() => hacer({ tipo: 'unaMas', ejId: e.id, motivo: 'Me sentí bien', ahora: t() })}>Hacer una más de {minuscula(e.hecho.nombre)}</button>}
      {pend > 0 && !aparte && <button className="borde" onClick={() => hacer({ tipo: 'cortar', ejId: e.id, ahora: t(), avanzar: false })}>Ya no hacer {pend === 1 ? 'la que falta' : `las ${pend} que faltan`}</button>}
      <div className="sigue al-fondo"><span>{regresa ? 'Regresas a' : 'Sigue'}</span><b>{sigue ? sigue.hecho.nombre : 'Cerrar la sesión'}</b>
        <p>{sigue && prox ? `Serie ${hechas(s, sigue.id) + 1} de ${sigue.seriesHoy}: ${sinPeso ? 'primera vez, tú eliges el peso' : textoCarga(prox.peso, prox.reps, sigue.hecho.carga, sigue.hecho.medida)}` : 'Terminaste todas las series de hoy.'}</p></div>
      <button className="principal" onClick={() => hacer({ tipo: 'siguiente', ahora: t() })}>{!sigue ? 'Ver el resumen' : regresa ? 'Regresar' : 'Empezar la siguiente'}</button>
    </div>
  );
}

function Fin({ c: { s, hacer, abrir } }: { c: Contexto }) {
  const n = s.series.length, plan = s.sesion.seriesPlaneadas;
  return (
    <div className="cuerpo">
      <div><h2 className="enorme">{nSeries(n)} {n === 1 ? 'hecha' : 'hechas'}</h2><p>{n === plan ? 'Justo lo que pedía el plan.' : `El plan pedía ${plan}.`}</p></div>
      <div>{s.ejercicios.map((e) => {
        const estado = estadoEj(s, e), h = hechas(s, e.id);
        return <div key={e.id} className="renglon"><b>{e.hecho.nombre}</b><span>{estado === 'omitido' ? `omitido${e.motivo ? `, ${minuscula(e.motivo)}` : ''}` : estado === 'agregado' ? `${nSeries(h)}, agregado` : `${h} de ${e.seriesPlan}`}</span></div>;
      })}</div>
      <div className="al-fondo grupo">
        <button className="borde verde" onClick={() => abrir('agregar')}>Agregar ejercicio</button>
        {n > 0 && <button className="borde" onClick={() => hacer({ tipo: 'deshacer' })}>Deshacer la última</button>}
        <button className="principal" onClick={() => ir('cierre/' + s.sesion.id, true)}>Cerrar la sesión</button>
      </div>
    </div>
  );
}
