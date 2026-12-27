import { useLiveQuery } from 'dexie-react-hooks';
import { ir } from '../App';
import { Esperando } from '../componentes/Resguardo';
import { cargarPlan } from '../datos/consultas';
import { ajuste, db } from '../datos/db';
import { fechaCorta, fechaISO, lista, mayuscula, num } from '../motor/formato';
import { fechasEstimadas, posicionActual } from '../motor/plan';
import type { EjercicioPlaneado, Medida } from '../motor/tipos';

function receta(e: EjercicioPlaneado, medida: Medida) {
  const r = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);
  const series = e.seriesInicio === e.seriesFin ? e.seriesInicio : `${e.seriesInicio}→${e.seriesFin}`;
  return `${series} × ${e.pesada ? `${r(...e.pesada)} y ` : ''}${r(e.repsMin, e.repsMax)}${medida === 'metros' ? ' m' : ''}`;
}

export function Plan() {
  const d = useLiveQuery(async () => ({ plan: await cargarPlan(), sesiones: await db.sesiones.toArray(), ejercicios: await db.ejercicios.toArray(), inicio: (await ajuste<string>('inicioPlan'))! }));
  if (!d) return <Esperando />;
  const p = posicionActual(d.plan, d.sesiones);
  const fechas = fechasEstimadas(d.plan, d.sesiones, fechaISO(Date.now()), d.inicio);
  const ej = new Map(d.ejercicios.map((e) => [e.id, e]));
  return (
    <main className="pantalla">
      <header className="cabecera">
        <div className="sobre entre"><span>{d.plan.reduce((n, b) => n + b.semanas, 0)} semanas</span><button className="subrayado" onClick={() => ir('', true)}>Volver</button></div>
        <h1>Tu plan</h1>
        <p>Avanza con las sesiones que haces. Si te atrasas, las fechas se recorren solas. Podrás editarlo en la fase 3.</p>
      </header>
      <div className="cuerpo">
        {d.plan.map((b, i) => {
          const aqui = p?.bloque.id === b.id, f = fechas[i];
          const de = (n: string) => Object.entries(b.prioridades).filter(([, x]) => x === n).map(([m]) => m);
          return (
            <details key={b.id} className={aqui ? 'bloque aqui' : 'bloque'} open={aqui}>
              <summary><span><b>{b.orden}. {b.nombre}</b><small>{mayuscula(b.tipo)}, {b.semanas} semanas{aqui ? `; vas en la ${p.semana}` : ''}</small></span><span>{fechaCorta(f.inicio)} a {fechaCorta(f.fin)}</span></summary>
              {de('alta').length > 0 && <p><b>Prioridad alta:</b> {lista(de('alta'))}.</p>}
              {de('media').length > 0 && <p><b>Media:</b> {lista(de('media'))}.</p>}
              <p><b>Comida:</b> {b.comida}.</p>
              {b.dias.map((x) => <div key={x.id}><h3>Día {x.dia}</h3>{x.ejercicios.map((e) => <div key={e.ejercicioId} className="renglon"><span>{ej.get(e.ejercicioId)?.nombre}</span><b>{receta(e, ej.get(e.ejercicioId)?.medida ?? 'reps')}</b></div>)}</div>)}
              <h3>Series por semana</h3>
              <p>{Object.entries(b.metas).map(([m, [x, y]]) => `${m} ${num(x)}${x === y ? '' : `→${num(y)}`}`).join(', ')}.</p>
            </details>
          );
        })}
      </div>
    </main>
  );
}
