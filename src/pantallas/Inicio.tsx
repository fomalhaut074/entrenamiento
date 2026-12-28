import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { ir } from '../App';
import { Esperando } from '../componentes/Resguardo';
import { usarAtras, usarInstalar, usarPersistencia } from '../componentes/telefono';
import { CampoNumero, Hoja, Opciones, Paso } from '../componentes/ui';
import reglas from '../config/reglas.json';
import { cargarMemoria, cargarPlan, cargarTodas, descartarSesion, prepararEjercicios, saltarDia } from '../datos/consultas';
import { ajuste, cambiarPrueba, db, enPrueba } from '../datos/db';
import { apodoDia, diasEntre, fechaCorta, fechaISO, lista, mayuscula, minuscula, nombreDia, series as nSeries, sumarDias, uno } from '../motor/formato';
import { diasDe, faseDe, posicionActual, repartoDelDia, semanaAnterior, seriesDe, seriesDelDia } from '../motor/plan';
import { minutosEstimados } from '../motor/sesion';
import type { BloqueCompleto, MedidaCorporal } from '../motor/tipos';
import { Compartir } from './Compartir';

async function leerInicio() {
  const [plan, todas, catalogo, memoria, medidas, recs, gimnasios, gimnasioId, ultimoRespaldo] = await Promise.all([
    cargarPlan(), cargarTodas(), db.ejercicios.toArray(), cargarMemoria(), db.medidas.orderBy('fecha').toArray(), db.recomendaciones.toArray(),
    db.gimnasios.toArray(), ajuste<string>('gimnasioId'), ajuste<string>('ultimoRespaldo')
  ]);
  return { plan, todas, catalogo, memoria, medidas, recs, gimnasio: gimnasios.find((g) => g.id === gimnasioId) ?? gimnasios[0], ultimoRespaldo };
}

export function Inicio() {
  const datos = useLiveQuery(leerInicio);
  const [elegido, setElegido] = useState('');
  const [hoja, setHoja] = useState<'' | 'compartir' | 'medir' | 'saltar' | 'saltado'>('');
  const [recuperar, setRecuperar] = useState('');
  const [verTodo, setVerTodo] = useState(false);
  usarAtras(hoja !== '', () => setHoja(''));
  if (!datos) return <Esperando />;

  const { plan, todas, catalogo, memoria, medidas, recs, gimnasio, ultimoRespaldo } = datos;
  const hoy = fechaISO(Date.now());
  const sesiones = todas.map((t) => t.sesion);
  const abierta = todas.find((t) => t.sesion.estado === 'abierta');
  const p = posicionActual(plan, sesiones);
  const sinSubida = p ? recs.some((r) => r.id === `subida:${p.bloque.id}` && r.decision === 'rechazada') : false;
  const dia = p ? (p.pendientes.includes(elegido) ? elegido : p.pendientes[0]) : '';
  const reparto = p ? repartoDelDia(p.bloque, dia, p.semana) : undefined;
  const anterior = p && semanaAnterior(plan, sesiones, p);
  const cerradas = todas.filter((t) => t.sesion.estado !== 'abierta').reverse();
  const pendientes = cerradas.filter((t) => t.sesion.estado === 'cerrada' && !t.sesion.respaldada).length;
  const diasSin = ultimoRespaldo ? diasEntre(ultimoRespaldo, hoy) : cerradas.length ? diasEntre(fechaISO(cerradas.at(-1)!.sesion.inicio), hoy) : 0;

  const hoyToca = p && prepararEjercicios({ bloque: p.bloque, semana: p.semana, dia, equipo: gimnasio, catalogo, memoria, sinSubida, sesionId: '' });
  const resumen = hoyToca && `${mayuscula(lista(hoyToca.map((e) => minuscula(e.hecho.nombre))))}. Unos ${minutosEstimados(hoyToca)} minutos.`;

  return (
    <main className="pantalla">
      <header className="cabecera">
        {abierta ? <>
          <div className="sobre">{abierta.sesion.bloque}, semana {abierta.sesion.semana}</div>
          <h1>Dejaste a medias el día {nombreDia(abierta.sesion.dia, abierta.sesion.reparto)}</h1>
          <p>Llevas {abierta.series.length === 1 ? '1 serie guardada' : `${abierta.series.length} series guardadas`}. Todo está como lo dejaste.</p>
          <button className="oscuro" onClick={() => ir('sesion')}>Seguir día {abierta.sesion.dia}</button>
        </> : p ? <>
          <div className="sobre">{p.bloque.nombre}, semana {p.semana} de {p.bloque.semanas}{faseDe(p.bloque, p.semana) === 'descarga' ? ', descarga' : ''}</div>
          <h1>{dia === p.pendientes[0] ? `Hoy toca el día ${nombreDia(dia, reparto)}` : `Hoy harás el día ${nombreDia(dia, reparto)}`}</h1>
          <p>{resumen}</p>
          {enPrueba ? <button className="oscuro" onClick={() => cambiarPrueba(false)}>Volver a mis datos para entrenar</button>
            : <button className="oscuro" onClick={() => ir('antes/' + dia)}>Empezar día {dia}</button>}
        </> : <><h1>Terminaste el plan</h1><p>Completaste todos los bloques. Para seguir, abre Plan y duplica el que quieras repetir.</p></>}
      </header>
      <div className="cuerpo">
        <Avisos bloque={p?.bloque ?? null} semana={p?.semana ?? 0} decidido={recs.some((r) => r.id === `subida:${p?.bloque.id}`)} nombres={new Map(catalogo.map((e) => [e.id, e.nombre]))} abierta={!!abierta} />
        {p && (
          <section>
            <h2>Esta semana</h2>
            <div className="dias">
              {diasDe(p.bloque, p.semana).map(({ dia: k, reparto: r }) => {
                const listo = p.listos[k];
                const aMedias = abierta?.sesion.dia === k;
                return (
                  <button key={k} className="opcion dia" aria-pressed={!listo && !abierta && k === dia} disabled={!!abierta || listo?.estado === 'saltada'}
                    onClick={() => (listo ? ir('cierre/' + listo.id) : setElegido(k))}>
                    <b>Día {k}</b>{apodoDia(k, r) && <span className="apodo">{apodoDia(k, r)}</span>}<span>{listo ? (listo.estado === 'saltada' ? 'Saltado' : 'Hecho') : aMedias ? 'A medias' : nSeries(seriesDelDia(p.bloque, k, p.semana, sinSubida))}</span>
                  </button>
                );
              })}
            </div>
            <p className="nota">{abierta ? 'Termina o descarta la sesión abierta para elegir otro día.' : `${p.pendientes.length > 1 ? 'Toca otro día si hoy prefieres hacer ese. ' : ''}${anterior ? `La semana pasada cumpliste ${anterior.hechos} de ${anterior.total}.` : 'Si faltas, el plan te espera: nada se pierde.'}`}</p>
            {!abierta && <button className="texto izquierda" onClick={() => setHoja('saltar')}>Saltar el día {dia}</button>}
          </section>
        )}
        <Peso medidas={medidas} hoy={hoy} />
        <Medidas medidas={medidas} hoy={hoy} abrir={() => setHoja('medir')} />
        <section>
          <h2>Tus registros</h2>
          {cerradas.length === 0 && <p className="nota">Aquí aparecerán tus sesiones. Tócalas para verlas o corregirlas.</p>}
          {(verTodo ? cerradas : cerradas.slice(0, 3)).map(({ sesion: s, series }) => (
            <button key={s.id} className="renglon" onClick={() => { if (s.estado === 'saltada') { setRecuperar(s.id); setHoja('saltado'); } else ir('cierre/' + s.id); }}>
              <b>Día {nombreDia(s.dia, s.reparto)}, semana {s.semana}</b><span>{fechaCorta(fechaISO(s.inicio))}, {s.estado === 'saltada' ? 'saltado' : nSeries(series.length)}</span>
            </button>
          ))}
          {cerradas.length > 3 && <button className="texto izquierda" onClick={() => setVerTodo(!verTodo)}>{verTodo ? 'Ver menos' : `Ver las ${cerradas.length}`}</button>}
          <button className="borde verde" onClick={() => setHoja('compartir')}>Compartir CSV</button>
          <p className={pendientes && diasSin > reglas.respaldo.dias ? 'nota alerta' : 'nota'}>
            {pendientes === 0 ? (cerradas.length ? 'Todo respaldado.' : 'Todavía no hay nada que respaldar.')
              : `${pendientes === 1 ? 'Hay 1 sesión' : `Hay ${pendientes} sesiones`} sin respaldar.${diasSin > reglas.respaldo.dias ? ` Llevas ${diasSin} días sin respaldo: compártelo hoy.` : ''}`}
          </p>
        </section>
        <section className="accesos">
          <button className="borde" onClick={() => ir('progreso')}>Progreso</button>
          <button className="borde" onClick={() => ir('plan')}>Plan</button>
          <button className="borde" onClick={() => ir('ejercicios')}>Ejercicios</button>
          <button className="borde" onClick={() => ir('gimnasio/' + gimnasio.id)}>Gimnasio</button>
        </section>
      </div>
      {hoja === 'compartir' && <Compartir cerrar={() => setHoja('')} />}
      {hoja === 'medir' && <Medir medidas={medidas} hoy={hoy} cerrar={() => setHoja('')} />}
      {hoja === 'saltar' && p && (
        <Hoja titulo={`¿Saltar el día ${dia}?`} cerrar={() => setHoja('')} accion="Cancelar">
          <p>Cuenta como no hecho y el plan sigue con lo que falta. No tienes que recuperarlo. Si te arrepientes, tócalo en Tus registros.</p>
          <button className="principal" onClick={() => { void saltarDia(p.bloque, p.semana, dia, seriesDelDia(p.bloque, dia, p.semana, sinSubida)); setHoja(''); }}>Saltar el día {dia}</button>
        </Hoja>
      )}
      {hoja === 'saltado' && (
        <Hoja titulo="Día saltado" cerrar={() => setHoja('')}>
          <p>Si lo recuperas, vuelve a quedar pendiente y será lo siguiente en tu plan.</p>
          <button className="principal" onClick={() => { void descartarSesion(recuperar); setHoja(''); }}>Recuperar este día</button>
        </Hoja>
      )}
    </main>
  );
}

function Avisos({ bloque, semana, decidido, nombres, abierta }: { bloque: BloqueCompleto | null; semana: number; decidido: boolean; nombres: Map<string, string>; abierta: boolean }) {
  const { needRefresh: [hayNueva], updateServiceWorker } = useRegisterSW();
  const instalar = usarInstalar();
  const persistente = usarPersistencia();
  const suben = bloque && !decidido && !abierta && semana >= reglas.progresion.semanaSubida && faseDe(bloque, semana) === 'normal'
    ? diasDe(bloque, semana).flatMap((d) => d.ejercicios.filter((e) => e.seriesFin > e.seriesInicio)
      .map((e) => `${minuscula(nombres.get(e.ejercicioId) ?? '')} (${e.seriesInicio} a ${seriesDe(e, bloque, semana)})`)) : [];
  const decidir = (decision: 'aceptada' | 'rechazada') => void db.recomendaciones.put({
    id: `subida:${bloque!.id}`, fecha: fechaISO(Date.now()), regla: `Las series suben desde la semana ${reglas.progresion.semanaSubida}, como dice el plan`,
    datos: `Semana ${semana} de ${bloque!.nombre}`, propuesta: suben.join('; '), decision, fechaDecision: fechaISO(Date.now())
  });
  return <>
    {hayNueva && !abierta && <div className="aviso"><b>Hay una versión nueva</b><p>Tus datos no cambian.</p><button className="borde verde" onClick={() => void updateServiceWorker(true)}>Actualizar</button></div>}
    {suben.length > 0 && (
      <div className="aviso">
        <b>Desde esta semana suben las series</b>
        <p>Tu plan pasa a más volumen en {lista(suben)}.</p>
        <Opciones etiqueta="Subir series" columnas={2} valor={null} opciones={[{ valor: 'aceptada', texto: 'De acuerdo' }, { valor: 'rechazada', texto: 'Quedarme igual' }]} elegir={(v) => decidir(v as 'aceptada' | 'rechazada')} />
      </div>
    )}
    {instalar && <div className="aviso"><b>Instálala en tu teléfono</b><p>Así abre sin internet y Android cuida mejor tus datos.</p><button className="borde verde" onClick={instalar}>Instalar</button></div>}
    {persistente === false && !instalar && <div className="aviso"><b>Android todavía no protege tus datos</b><p>Si falta espacio, podría borrarlos. Instala la app y comparte tus CSV cada semana.</p></div>}
  </>;
}

const previo = (l: MedidaCorporal[], k: 'peso' | 'cintura' | 'brazo') => l.filter((m) => m[k] !== null);
async function guardarMedida(fecha: string, cambio: Partial<MedidaCorporal>) {
  await db.transaction('rw', db.medidas, async () => {
    const m = (await db.medidas.get(fecha)) ?? { fecha, peso: null, cintura: null, brazo: null };
    await db.medidas.put({ ...m, ...cambio });
  });
}

function Peso({ medidas, hoy }: { medidas: MedidaCorporal[]; hoy: string }) {
  const pesos = previo(medidas, 'peso');
  const ultimo = pesos.at(-1);
  const deHoy = ultimo?.fecha === hoy;
  const [kg, setKg] = useState<number | null>(null);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const valor = kg ?? ultimo?.peso ?? null;
  const semana = pesos.filter((m) => m.fecha > sumarDias(hoy, -7) && m.fecha <= hoy);
  const media = semana.reduce((n, m) => n + m.peso!, 0) / (semana.length || 1);
  const mover = (d: number) => () => setKg(Math.min(300, Math.max(30, Math.round((valor! + d) * 10) / 10)));
  const guardado = deHoy && !corrigiendo;
  return (
    <section>
      <h2>Peso de hoy</h2>
      {guardado ? <div className="guardado">Guardado: {uno(ultimo.peso!)} kg</div>
        : ultimo ? <Paso nombre="peso corporal" valor={uno(valor!)} unidad="kg" menos={mover(-0.1)} mas={mover(0.1)} />
          : <CampoNumero vacio valor={null} etiqueta="Tu peso en kilos" placeholder="Escribe tu peso en kg" min={30} max={300} cambiar={setKg} />}
      <button className="borde verde" disabled={!guardado && valor === null} onClick={() => {
        if (guardado) { setKg(ultimo.peso); setCorrigiendo(true); return; }
        void guardarMedida(hoy, { peso: valor });
        setKg(null); setCorrigiendo(false);
      }}>{guardado ? 'Corregir' : 'Guardar peso'}</button>
      <p className="nota">{semana.length ? `Media de 7 días: ${uno(media)} kg, con ${semana.length === 1 ? '1 registro' : `${semana.length} registros`}. ` : ''}Bastan 2 o 3 mañanas por semana.</p>
    </section>
  );
}

function Medidas({ medidas, hoy, abrir }: { medidas: MedidaCorporal[]; hoy: string; abrir: () => void }) {
  const l = medidas.filter((m) => m.cintura !== null || m.brazo !== null);
  const ultima = l.at(-1)?.fecha;
  const toca = ultima && sumarDias(ultima, reglas.medidas.semanas * 7);
  const vencida = !!toca && toca <= hoy;
  let chico = false;
  const fila = (nombre: string, k: 'cintura' | 'brazo') => {
    const [antes, ahora] = [previo(medidas, k).at(-2)?.[k], previo(medidas, k).at(-1)?.[k]];
    const d = antes != null && ahora != null ? Math.round((ahora - antes) * 10) / 10 : null;
    if (d !== null && d !== 0 && Math.abs(d) <= reglas.medidas.cambioMinimo) chico = true;
    return <div className="renglon"><b>{nombre}</b><span>{ahora == null ? 'sin medir' : `${uno(ahora)} cm${d === null ? '' : d === 0 ? ', igual' : `, ${d > 0 ? '+' : '−'}${uno(Math.abs(d))}`}`}</span></div>;
  };
  const filas = [fila('Cintura', 'cintura'), fila('Brazo', 'brazo')];
  return (
    <section>
      <h2>Cintura y brazo</h2>
      {filas[0]}{filas[1]}
      <button className="borde verde" onClick={abrir}>Medir cintura y brazo</button>
      <p className={vencida ? 'nota alerta' : 'nota'}>
        {!ultima ? 'Mide en la mañana, antes de entrenar. Después, cada 4 semanas.' : `Última vez: ${fechaCorta(ultima)}. ${vencida ? 'Ya toca medir otra vez.' : `Tocan otra vez el ${fechaCorta(toca!)}.`}`}
        {chico && ' Un cambio de 0.5 cm o menos puede ser de la cinta: espera otra medición.'}
      </p>
    </section>
  );
}

function Medir({ medidas, hoy, cerrar }: { medidas: MedidaCorporal[]; hoy: string; cerrar: () => void }) {
  const ultimo = (k: 'cintura' | 'brazo') => previo(medidas, k).at(-1)?.[k] ?? null;
  const [v, setV] = useState({ cintura: ultimo('cintura'), brazo: ultimo('brazo') });
  const campo = (k: 'cintura' | 'brazo', nombre: string, detalle: string) => (
    <div className="grupo">
      <div className="pregunta"><b>{nombre}</b> <span>{detalle}</span></div>
      {ultimo(k) === null
        ? <CampoNumero vacio valor={null} etiqueta={`${nombre} en centímetros`} placeholder="Escribe los centímetros" min={10} max={200} cambiar={(n) => setV((x) => ({ ...x, [k]: n }))} />
        : <Paso nombre={k} valor={uno(v[k]!)} unidad="cm" menos={() => setV((x) => ({ ...x, [k]: Math.max(10, Math.round((x[k]! - 0.1) * 10) / 10) }))} mas={() => setV((x) => ({ ...x, [k]: Math.min(200, Math.round((x[k]! + 0.1) * 10) / 10) }))} />}
    </div>
  );
  return (
    <Hoja titulo="Cintura y brazo" cerrar={cerrar} accion="Cancelar">
      <p>En la mañana y sin haber entrenado. Mide 3 veces y anota la de en medio.</p>
      {campo('cintura', 'Cintura', 'a la altura del ombligo, sin meter la panza')}
      {campo('brazo', 'Brazo', 'siempre el mismo, flexionado')}
      <button className="principal" disabled={v.cintura === null && v.brazo === null} onClick={() => { void guardarMedida(hoy, v); cerrar(); }}>Guardar medidas</button>
    </Hoja>
  );
}
