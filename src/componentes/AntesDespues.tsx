// Muestra qué cambia en el plan antes de guardarlo.
import { useState } from 'react';
import { deISO, fechaCorta, fechaISO, mayuscula } from '../motor/formato';
import { fechasEstimadas } from '../motor/plan';
import { comparar } from '../motor/planear';
import type { BloqueCompleto, Ejercicio, Sesion } from '../motor/tipos';
import { guardarPlan } from '../datos/consultas';
import { vigilar } from './Resguardo';
import { Hoja } from './ui';

export interface Propuesta { titulo: string; boton: string; plan: BloqueCompleto[]; nota?: string }
const conAnio = (f: string) => `${fechaCorta(f)} de ${deISO(f).getFullYear()}`;

export function AntesDespues({ antes, propuesta, sesiones, catalogo, inicio, cerrar, alGuardar }: {
  antes: BloqueCompleto[]; propuesta: Propuesta; sesiones: Sesion[]; catalogo: Map<string, Ejercicio>; inicio: string; cerrar: () => void; alGuardar: () => void;
}) {
  const [error, setError] = useState('');
  const { plan } = propuesta;
  const c = comparar(antes, plan, catalogo);
  const fin = (p: BloqueCompleto[]) => fechasEstimadas(p, sesiones, fechaISO(Date.now()), inicio).at(-1)!.fin;
  const [f1, f2] = [fin(antes), fin(plan)];
  const guardar = async () => {
    try {
      await vigilar(guardarPlan(antes, plan, propuesta.titulo), (hay) => setError(hay ? 'Todavía no se guarda. Cierra otras ventanas de la app.' : ''));
      alGuardar();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar.'); }
  };
  return (
    <Hoja titulo="Antes y después" cerrar={cerrar} accion="Cancelar">
      <p className="fuerte">{propuesta.titulo}</p>
      {c.orden && <div className="dos orden">
        {([['Antes', c.orden.antes, c.orden.ahora], ['Después', c.orden.ahora, c.orden.antes]] as const).map(([t, l, otra]) => (
          <div key={t}><h3>{t}</h3><ol>{l.map((x, i) => <li key={i} className={otra[i] === x ? '' : 'distinto'}>{x}</li>)}</ol></div>))}
      </div>}
      {c.bloques.map((b) => (
        <section key={b.id}>
          {b.lineas.map((t) => <p key={t}>{t}</p>)}
          {b.volumen.length > 0 && <table><thead><tr><th>Series por semana</th><th>Antes</th><th>Después</th></tr></thead>
            <tbody>{b.volumen.map((v) => <tr key={v.musculo}><th scope="row">{mayuscula(v.musculo)}</th><td>{v.antes}</td><td><b>{v.ahora}</b></td></tr>)}</tbody></table>}
          {b.avisos.map((t) => <p key={t} className="nota alerta">{t}</p>)}
        </section>
      ))}
      <p>{c.semanas[0] === c.semanas[1] ? `Tu plan sigue en ${c.semanas[0]} semanas` : `Tu plan pasa de ${c.semanas[0]} a ${c.semanas[1]} semanas`}{f1 === f2 ? ` y termina cerca del ${conAnio(f2)}.` : `. Terminaría cerca del ${conAnio(f2)} en vez del ${conAnio(f1)}.`}</p>
      <p className="nota">{propuesta.nota && `${propuesta.nota} `}Lo que ya entrenaste no cambia. Puedes deshacerlo en Plan antes de tu siguiente sesión.</p>
      <p role="alert" className="fuerte">{error}</p>
      <button className="principal" onClick={() => void guardar()}>{propuesta.boton}</button>
    </Hoja>
  );
}
