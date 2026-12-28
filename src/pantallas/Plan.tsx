import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ir } from '../App';
import { AntesDespues, type Propuesta } from '../componentes/AntesDespues';
import { Esperando } from '../componentes/Resguardo';
import { usarAtras } from '../componentes/telefono';
import { cambioPorDeshacer, cargarPlan, deshacerPlan, nuevoId } from '../datos/consultas';
import { Opciones } from '../componentes/ui';
import { ajuste, db } from '../datos/db';
import { recetaReparto } from '../datos/semilla';
import { fechaCorta, fechaISO, idsReparto, lista, mayuscula, minuscula, nombreDia, nombreReparto, num, receta } from '../motor/formato';
import { faseDe, fechasEstimadas, posicionActual } from '../motor/plan';
import { borrar, cambiarReparto, duplicar, edicionDe, inicioReparto, metasDe, mover, primeroLibre, repartoDe, semanaDeCambio } from '../motor/planear';
import type { BloqueCompleto, Ejercicio, Sesion } from '../motor/tipos';

export const leerPlan = async () => ({
  plan: await cargarPlan(), sesiones: await db.sesiones.toArray(), ejercicios: await db.ejercicios.toArray(), inicio: (await ajuste<string>('inicioPlan'))!,
  recs: await db.recomendaciones.toArray(), deshacer: await cambioPorDeshacer()
});

/** Un cuadro por semana: hecha, en curso o por hacer. La descarga es más baja. */
const Semanas = ({ b, actual, terminado }: { b: BloqueCompleto; actual: number; terminado: boolean }) => (
  <span className="semanas" aria-hidden="true">{Array.from({ length: b.semanas }, (_, i) => (
    <i key={i} className={`${terminado || i + 1 < actual ? 'hecha' : i + 1 === actual ? 'actual' : ''} ${faseDe(b, i + 1) === 'descarga' ? 'descarga' : ''}`} />))}</span>
);

/** Full body o torso, pierna, full. Solo sale en los bloques que tienen los dos planeados. */
function Reparto({ b, sesiones, proponer }: { b: BloqueCompleto; sesiones: Sesion[]; proponer: (id: string, nuevo: BloqueCompleto) => void }) {
  const actual = repartoDe(b), f = semanaDeCambio(b, sesiones), inicio = inicioReparto(b);
  const ids = idsReparto.filter((id) => id === actual || b.guardados?.[id] || recetaReparto(b.id, id));
  if (ids.length < 2 || f > b.semanas) return null;
  return <div className="reparto">
    <h3>Reparto</h3>
    <Opciones etiqueta="Reparto" columnas={2} valor={actual} opciones={ids.map((id) => ({ valor: id, texto: nombreReparto(id) }))}
      elegir={(id) => { if (id !== actual) proponer(id, cambiarReparto(b, id, sesiones, recetaReparto(b.id, id))); }} />
    <p className="nota">{inicio > 1 && inicio >= f ? `Este empieza en la semana ${inicio}; lo que falta de la ${inicio - 1} sigue como estaba. ` : f > 1 ? `Si lo cambias, empieza en la semana ${f}. ` : ''}Cada reparto guarda tus ajustes y puedes regresar cuando quieras.</p>
  </div>;
}

export function Plan() {
  const d = useLiveQuery(leerPlan);
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null);
  usarAtras(propuesta !== null, () => setPropuesta(null));
  if (!d) return <Esperando />;
  const { plan, sesiones } = d;
  const p = posicionActual(plan, sesiones);
  const fechas = fechasEstimadas(plan, sesiones, fechaISO(Date.now()), d.inicio);
  const ej = new Map<string, Ejercicio>(d.ejercicios.map((e) => [e.id, e]));
  const libre = primeroLibre(plan, sesiones);
  const proponer = (titulo: string, boton: string, nuevo: BloqueCompleto[]) => setPropuesta({ titulo, boton, plan: nuevo });
  return (
    <main className="pantalla">
      <header className="cabecera">
        <div className="sobre entre"><span>{plan.reduce((n, b) => n + b.semanas, 0)} semanas</span><button className="subrayado" onClick={() => ir('', true)}>Volver</button></div>
        <h1>Tu plan</h1>
        <p>Avanza con las sesiones que haces. Si te atrasas, las fechas se recorren solas.</p>
      </header>
      <div className="cuerpo">
        {d.deshacer && <div className="aviso"><b>Cambiaste tu plan</b><p>{d.deshacer.descripcion}.</p><button className="borde verde" onClick={() => void deshacerPlan()}>Deshacer el cambio</button></div>}
        <div className="leyenda semanas-leyenda"><span><i className="hecha" />Hecha</span><span><i className="actual" />En curso</span><span><i />Por hacer</span><span><i className="descarga" />Descarga</span></div>
        {plan.map((b, i) => {
          const aqui = p?.bloque.id === b.id, f = fechas[i];
          const de = (n: string) => Object.entries(b.prioridades).filter(([, x]) => x === n).map(([m]) => m);
          const alta = de('alta'), media = de('media');
          return (
            <details key={b.id} className={aqui ? 'bloque aqui' : 'bloque'} open={aqui}>
              <summary>
                <span className="entre"><b>{b.orden}. {b.nombre}</b><span>{fechaCorta(f.inicio)} a {fechaCorta(f.fin)}</span></span>
                <small>{mayuscula(b.tipo)}, {b.semanas === 1 ? '1 semana' : `${b.semanas} semanas`}{f.terminado ? '; terminado' : aqui ? `; vas en la ${p.semana}` : ''}</small>
                <Semanas b={b} actual={aqui ? p.semana : 0} terminado={f.terminado} />
              </summary>
              {!f.terminado && <button className="principal chico" onClick={() => ir('bloque/' + b.id)}>Editar este bloque</button>}
              {!f.terminado && <Reparto b={b} sesiones={sesiones} proponer={(id, nuevo) => setPropuesta({
                titulo: `${b.nombre} pasa a ${minuscula(nombreReparto(id))}`, boton: 'Cambiar reparto', plan: plan.map((x) => (x.id === b.id ? nuevo : x)),
                nota: `Tu reparto de ${minuscula(nombreReparto(repartoDe(b)))} se queda guardado y puedes regresar a él cuando quieras.`
              })} />}
              <div className="dos acciones">
                {i >= libre && <>
                  <button className="borde" disabled={i === libre} onClick={() => proponer(`${b.nombre} se adelanta un lugar`, 'Mover', mover(plan, b.id, -1, sesiones))}>Mover antes</button>
                  <button className="borde" disabled={i === plan.length - 1} onClick={() => proponer(`${b.nombre} se atrasa un lugar`, 'Mover', mover(plan, b.id, 1, sesiones))}>Mover después</button>
                </>}
                <button className="borde" onClick={() => proponer(`Una copia de ${b.nombre}`, 'Duplicar', duplicar(plan, b.id, nuevoId(), sesiones))}>Duplicar</button>
                {i >= libre && plan.length > 1 && <button className="borde" onClick={() => proponer(`Se borra ${b.nombre}`, 'Borrar', borrar(plan, b.id, sesiones))}>Borrar</button>}
              </div>
              {alta.length > 0 && <p><b>Prioridad alta:</b> {lista(alta)}.</p>}
              {media.length > 0 && <p><b>Media:</b> {lista(media)}.</p>}
              {b.comida && <p><b>Comida:</b> {b.comida}.</p>}
              {edicionDe(b).dias.map((x) => <div key={x.dia}><h3>Día {nombreDia(x.dia, repartoDe(b))}</h3>{x.ejercicios.map((e) => <div key={e.ejercicioId} className="renglon"><span>{ej.get(e.ejercicioId)?.nombre ?? 'Ejercicio borrado'}</span><b>{receta(e, ej.get(e.ejercicioId)?.medida ?? 'reps')}</b></div>)}</div>)}
              <h3>Series por semana</h3>
              <p>{Object.entries(metasDe(b, ej)).map(([m, [x, y]]) => `${m} ${num(x)}${x === y ? '' : `→${num(y)}`}`).join(', ')}.</p>
            </details>
          );
        })}
        <p className="nota">Los bloques terminados no se editan, pero puedes duplicarlos. En el que estás haciendo solo cambian las semanas que faltan.</p>
      </div>
      {propuesta && <AntesDespues antes={plan} propuesta={propuesta} sesiones={sesiones} catalogo={ej} inicio={d.inicio} cerrar={() => setPropuesta(null)} alGuardar={() => setPropuesta(null)} />}
    </main>
  );
}
