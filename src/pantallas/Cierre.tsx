import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ir } from '../App';
import { Esperando } from '../componentes/Resguardo';
import { usarAtras } from '../componentes/telefono';
import { HastaCuando, type DatosResto } from '../componentes/HastaCuando';
import { CampoNumero, Opciones } from '../componentes/ui';
import { cargarPlan, cargarTodas, descartarSesion } from '../datos/consultas';
import { db } from '../datos/db';
import { alTerminarDeGuardar, usarSesion } from '../datos/usarSesion';
import { fechaCorta, fechaISO, lista, mayuscula, minuscula, nombreDia, num, palabra, series as nSeries, textoSerie } from '../motor/formato';
import { volumenHecho, volumenSemana } from '../motor/semana';
import { estadoEj, seriesDeEj } from '../motor/sesion';
import { variantesDe } from '../motor/variantes';
import type { EjercicioDeSesion, EstadoSesion } from '../motor/tipos';
import { excesos } from '../motor/volumen';
import { Compartir } from './Compartir';

/** Qué cambió frente al plan, en una línea. */
function diferencia(s: EstadoSesion, e: EjercicioDeSesion): string {
  const n = seriesDeEj(s, e.id).length, dif = n - e.seriesPlan, estado = estadoEj(s, e);
  const con = (t: string) => t + (e.motivo ? `: ${minuscula(e.motivo)}` : '');
  if (estado === 'agregado') return e.motivo;
  if (estado === 'omitido') return con('Omitido');
  if (estado === 'sustituido') return con(`En vez de ${minuscula(e.planeadoNombre!)}`);
  if (dif > 0) return con(`${dif === 1 ? 'Una' : dif} más que el plan`);
  if (dif < 0) return con(`${dif === -1 ? 'Una' : -dif} menos que el plan`);
  return e.dividido ? con('El resto se sustituyó') : '';
}

export function Cierre({ id }: { id: string }) {
  const { estado: s, hacer, error } = usarSesion(id);
  const d = useLiveQuery(async () => ({ plan: await cargarPlan(), todas: await cargarTodas(), catalogo: await db.ejercicios.toArray(), recs: await db.recomendaciones.toArray() }));
  const [abierto, setAbierto] = useState('');
  const [compartir, setCompartir] = useState(false);
  usarAtras(compartir, () => setCompartir(false));
  if (s === undefined || !d) return <Esperando />;
  if (!s) return <main className="pantalla"><div className="cuerpo"><p>No encontré esa sesión.</p><button className="principal" onClick={() => ir('', true)}>Ir al inicio</button></div></main>;
  const { sesion } = s;
  const enCurso = sesion.estado === 'abierta';
  const bloque = d.plan.find((b) => b.id === sesion.bloqueId);
  const sinSubida = d.recs.some((r) => r.id === `subida:${sesion.bloqueId}` && r.decision === 'rechazada');
  const v = bloque && volumenSemana(bloque, sesion.semana, [...d.todas.filter((t) => t.sesion.id !== id), s], new Map(d.catalogo.map((e) => [e.id, e])), sinSubida);
  const datosResto: DatosResto | null = bloque && enCurso ? { bloque, dia: sesion.dia, sesiones: d.todas.map((t) => t.sesion), catalogo: new Map(d.catalogo.map((e) => [e.id, e])), sinSubida } : null;
  const orden = { alta: 0, media: 1, mantener: 2, ninguno: 3 };
  const nivel = (m: string) => bloque?.prioridades[m] ?? 'ninguno';
  const musculos = v ? [...new Set([...Object.keys(v.plan), ...Object.keys(v.hecho)])].sort((a, b) => orden[nivel(a)] - orden[nivel(b)] || (v.plan[b] ?? 0) - (v.plan[a] ?? 0)) : [];
  const pasados = excesos(volumenHecho(s));
  const fin = sesion.fin ?? sesion.nav.finEn ?? s.series.at(-1)?.creada ?? sesion.inicio;
  const minutos = Math.max(1, Math.round((fin - sesion.inicio) / 60000));
  const guardar = async () => {
    hacer({ tipo: 'cerrar', ahora: Date.now() });
    await alTerminarDeGuardar();
  };
  const borrar = async () => {
    if (!confirm(`¿Borrar esta sesión con sus ${s.series.length} series? No se puede deshacer. El día ${sesion.dia} vuelve a quedar pendiente.`)) return;
    await alTerminarDeGuardar();
    await descartarSesion(id);
    ir('', true);
  };
  return (
    <main className="pantalla">
      {error && <div className="error" role="alert">El último cambio todavía no se guarda. Cierra otras ventanas de la app y revisa el espacio de tu teléfono.</div>}
      <header className="cabecera">
        <div className="sobre entre"><span>Día {nombreDia(sesion.dia, sesion.reparto)}, semana {sesion.semana}{enCurso ? '' : `, ${fechaCorta(fechaISO(sesion.inicio))}`}</span>
          <button className="subrayado" onClick={() => ir(enCurso ? 'sesion' : '', true)}>Volver</button></div>
        <h1>{nSeries(s.series.length)} {s.series.length === 1 ? 'hecha' : 'hechas'}</h1>
        <p>El plan pedía {sesion.seriesPlaneadas}. {enCurso ? 'Tardaste' : 'Duró'} {minutos === 1 ? '1 minuto' : `${minutos} minutos`}.</p>
      </header>
      <div className="cuerpo">
        {v && <section>
          <h2>Tu volumen de la semana</h2>
          {musculos.map((m) => {
            const hecho = v.hecho[m] ?? 0, plan = v.plan[m] ?? 0;
            return <div key={m} className="volumen"><span>{mayuscula(m)}</span><div><i className={nivel(m) === 'alta' ? 'alta' : ''} style={{ width: `${Math.min(100, plan ? (hecho / plan) * 100 : 100)}%` }} /></div><span>{num(hecho)} de {num(plan)}</span></div>;
          })}
          <p className="nota">En verde, tus prioridades. Cuenta media serie de bíceps por cada remo, jalón o dominada, y media de tríceps por cada press.</p>
          {pasados.length > 0 && <p className="nota alerta">Hoy pasaste de 11 series de {lista(pasados)}: lo que sigue de ahí aporta poco en un solo día.</p>}
        </section>}
        <section>
          <h2>Lo que registraste</h2>
          {s.ejercicios.map((e) => {
            const variantes = variantesDe(e.hecho, d.catalogo, null, s.ejercicios.filter((x) => x.id !== e.id).map((x) => x.hecho.id));
            const mias = seriesDeEj(s, e.id), ver = abierto === e.id, dif = diferencia(s, e);
            return (
              <div key={e.id} className="registrado">
                <button disabled={!mias.length} aria-expanded={ver} onClick={() => setAbierto(ver ? '' : e.id)}>
                  <span><b>{e.hecho.nombre}</b>{mias.length > 0 && <small>{mias.map((x) => textoSerie(x, e)).join(', ')}</small>}{dif && <small className="dif">{dif}</small>}</span>
                  {mias.length > 0 && <span className="accion">{ver ? 'Cerrar' : 'Editar'}</span>}
                </button>
                {datosResto && mias.length > 0 && dif && <HastaCuando e={e} n={mias.length} d={datosResto} elegir={(resto) => hacer({ tipo: 'resto', ejId: e.id, resto })} />}
                {ver && variantes.length > 1 && <div className="grupo chico corregir">
                  <div className="pregunta">¿Con qué lo hiciste?</div>
                  <Opciones etiqueta={`Con qué hiciste ${minuscula(e.hecho.nombre)}`} valor={e.hecho.id} opciones={variantes.map((x) => ({ valor: x.id, texto: x.variante }))}
                    elegir={(x) => { if (x !== e.hecho.id) hacer({ tipo: 'corregirVariante', ejId: e.id, ejercicio: variantes.find((v) => v.id === x)!, familia: d.catalogo.find((q) => q.id === e.planeadoId)?.familia }); }} />
                  <span className="nota">Si lo cambias, revisa los kilos: con mancuernas se anota el peso de una sola.</span></div>}
                {ver && <div className="editar">
                  <span /><span>{e.hecho.carga === 'lastre' ? 'Lastre' : 'Kilos'}</span><span>{mayuscula(palabra[e.hecho.medida])}</span><span>RIR</span><span />
                  {mias.map((x, k) => (
                    <div key={x.id} className="contenido"><b>{k + 1}</b>
                      <CampoNumero valor={x.carga} etiqueta={`Kilos, serie ${k + 1}`} cambiar={(n) => hacer({ tipo: 'editarSerie', id: x.id, cambio: { carga: n! } })} />
                      <CampoNumero entero min={1} valor={x.cantidad} etiqueta={`${mayuscula(palabra[e.hecho.medida])}, serie ${k + 1}`} cambiar={(n) => hacer({ tipo: 'editarSerie', id: x.id, cambio: { cantidad: n! } })} />
                      <CampoNumero entero max={10} valor={x.rir} etiqueta={`RIR, serie ${k + 1}`} cambiar={(n) => hacer({ tipo: 'editarSerie', id: x.id, cambio: { rir: n! } })} />
                      <button className="borrar" aria-label={`Borrar serie ${k + 1}`} onClick={() => { if (confirm(`¿Borrar la serie ${k + 1} de ${minuscula(e.hecho.nombre)}?`)) hacer({ tipo: 'borrarSerie', id: x.id }); }}>×</button>
                    </div>))}
                </div>}
              </div>
            );
          })}
        </section>
        <section>
          <b>¿Qué tan pesada se sintió en la cabeza?</b>
          <Opciones etiqueta="Pesadez mental" columnas={5} valor={sesion.pesadez} elegir={(x) => hacer({ tipo: 'cierre', pesadez: x === sesion.pesadez ? null : x })} opciones={[1, 2, 3, 4, 5].map((n) => ({ valor: n, texto: n, aria: `Pesadez mental ${n} de 5` }))} />
          <div className="entre nota"><span>Ligera</span><span>Me costó empezar cada serie</span></div>
        </section>
        <label className="grupo chico"><b>Nota de la sesión</b><textarea className="campo" maxLength={1000} placeholder="Algo que quieras recordar" value={sesion.nota} onChange={(ev) => hacer({ tipo: 'cierre', nota: ev.target.value })} /></label>
        <div className="al-fondo grupo">
          <button className="principal" onClick={() => void guardar().then(() => ir('', true))}>{enCurso ? 'Guardar sesión' : 'Listo'}</button>
          <button className="borde" onClick={() => void guardar().then(() => setCompartir(true))}>{enCurso ? 'Guardar y compartir CSV' : 'Compartir CSV'}</button>
          <button className="texto" onClick={() => void borrar()}>Borrar esta sesión</button>
        </div>
      </div>
      {compartir && <Compartir cerrar={() => setCompartir(false)} />}
    </main>
  );
}
